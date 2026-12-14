<?php

namespace App\Modules\Ledger\Services;

use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Shared\Money;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

class LedgerService
{
    public function journal(string $key, string $currency, array $lines, string $sourceType, string $sourceId, ?int $reversal = null): int
    {
        return DB::transaction(function () use ($key, $currency, $lines, $sourceType, $sourceId, $reversal) {
            app(FinancePolicyService::class)->lock();
            foreach ($lines as $line) {
                if (! is_int($line['debit'] ?? null) || ! is_int($line['credit'] ?? null) || min($line['debit'], $line['credit']) < 0) {
                    throw new InvalidArgumentException('Journal sides must be nonnegative integer minor units.');
                }
            }
            $lines = array_values(array_filter($lines, fn ($l) => ($l['debit'] ?? 0) > 0 || ($l['credit'] ?? 0) > 0));
            $hash = hash('sha256', json_encode([$currency, $lines, $sourceType, $sourceId, $reversal]));
            if ($old = DB::table('ledger_transactions')->where('event_key', $key)->first()) {
                abort_unless(hash_equals($old->request_hash, $hash), 409, 'Journal event key conflicts with immutable amounts.');

                return $old->id;
            }
            $chart = ['cash', 'commission', 'tax_liability', 'shipping_liability', 'payment_fee_expense', 'pod_expense', 'adjustment_expense', 'dispute_expense', 'financial_suspense', 'seller_pending', 'seller_held', 'seller_reserved', 'seller_available', 'seller_in_transit', 'seller_debt'];
            if (! in_array($currency, ['USD', 'CAD'], true) || count($lines) < 2 || array_sum(array_column($lines, 'debit')) !== array_sum(array_column($lines, 'credit'))) {
                throw new InvalidArgumentException('Journal must balance in one currency.');
            }
            $sellers = array_values(array_unique(array_filter(array_column($lines, 'seller_id'))));
            sort($sellers);
            foreach ($sellers as $seller) {
                DB::table('sellers')->where('id', $seller)->lockForUpdate()->first() ?? abort(404);
            }
            $id = DB::table('ledger_transactions')->insertGetId(['reference' => 'finance:'.$key, 'event_key' => $key, 'currency' => $currency, 'source_type' => $sourceType, 'source_id' => $sourceId, 'posting_status' => 'posted', 'posted_at' => now(), 'event_at' => now(), 'sealed' => false, 'request_hash' => $hash, 'reverses_transaction_id' => $reversal]);
            foreach ($lines as $l) {
                $type = $l['type'];
                $seller = $l['seller_id'] ?? null;
                if (! in_array($type, $chart, true) || (str_starts_with($type, 'seller_') !== ($seller !== null)) || ! is_int($l['debit']) || ! is_int($l['credit']) || min($l['debit'], $l['credit']) < 0 || (($l['debit'] > 0) === ($l['credit'] > 0))) {
                    throw new InvalidArgumentException('Invalid financial account, owner or journal side.');
                }
                $accountKey = 'finance:'.$type.':'.($seller ?? 'platform').':'.$currency;
                DB::table('ledger_accounts')->insertOrIgnore(['account_key' => $accountKey, 'code' => $accountKey, 'type' => $type, 'seller_id' => $seller, 'currency' => $currency, 'normal_side' => in_array($type, ['cash', 'seller_debt', 'payment_fee_expense', 'pod_expense', 'adjustment_expense', 'dispute_expense'], true) ? 'debit' : 'credit', 'status' => 'active']);
                $a = DB::table('ledger_accounts')->where('account_key', $accountKey)->first();
                abort_unless($a->currency === $currency && $a->status === 'active', 409, 'Account is not available for this journal.');
                DB::table('ledger_entries')->insert(['transaction_id' => $id, 'account_id' => $a->id, 'debit' => Money::decimal($l['debit']), 'credit' => Money::decimal($l['credit']), 'currency' => $currency, 'memo' => $l['memo'] ?? $sourceType, 'order_item_id' => $l['order_item_id'] ?? null]);
            }
            DB::table('ledger_transactions')->where('id', $id)->update(['sealed' => true]);

            return $id;
        });
    }

    public function line(string $type, int $debit, int $credit, ?int $seller = null, ?int $item = null): array
    {
        return ['type' => $type, 'debit' => $debit, 'credit' => $credit, 'seller_id' => $seller, 'order_item_id' => $item];
    }

    public function post(string $reference, string $currency, array $lines, ?int $reversalOf = null): int
    {
        return DB::transaction(function () use ($reference, $currency, $lines, $reversalOf) {
            $hash = hash('sha256', json_encode([$currency, $lines, $reversalOf], JSON_THROW_ON_ERROR));
            if ($existing = DB::table('ledger_transactions')->where('reference', $reference)->first()) {
                if ($existing->request_hash && ! hash_equals($existing->request_hash, $hash)) {
                    throw new InvalidArgumentException('Ledger reference already used with different amounts.');
                }

                return $existing->id;
            }
            if (! in_array($currency, ['USD', 'CAD'], true) || count($lines) < 2 || array_sum(array_column($lines, 'debit')) !== array_sum(array_column($lines, 'credit'))) {
                throw new InvalidArgumentException('Ledger transaction must balance in one supported currency.');
            }
            $transaction = DB::table('ledger_transactions')->insertGetId(['reference' => $reference, 'event_at' => now(), 'reversal_of' => $reversalOf, 'sealed' => false, 'request_hash' => $hash]);
            foreach ($lines as $line) {
                if ($line['debit'] < 0 || $line['credit'] < 0 || (($line['debit'] > 0) === ($line['credit'] > 0))) {
                    throw new InvalidArgumentException('Invalid debit or credit.');
                }
                $seller = $line['seller_id'] ?? null;
                if (($line['type'] === 'seller_payable') !== ($seller !== null)) {
                    throw new InvalidArgumentException('Invalid ledger account ownership.');
                }
                $key = $line['type'].':'.($seller ?? 'platform').':'.$currency;
                DB::table('ledger_accounts')->insertOrIgnore(['account_key' => $key, 'type' => $line['type'], 'seller_id' => $seller, 'currency' => $currency]);
                $account = DB::table('ledger_accounts')->where('account_key', $key)->first();
                DB::table('ledger_entries')->insert(['transaction_id' => $transaction, 'account_id' => $account->id, 'debit' => Money::decimal($line['debit']), 'credit' => Money::decimal($line['credit']), 'currency' => $currency]);
            }
            DB::table('ledger_transactions')->where('id', $transaction)->update(['sealed' => true]);
            foreach (array_unique(array_filter(array_column($lines, 'seller_id'))) as $sellerId) {
                DB::table('seller_balances')->updateOrInsert(['seller_id' => $sellerId, 'currency' => $currency], ['pending' => Money::decimal($this->balance($sellerId, $currency)), 'available' => '0.00', 'held' => '0.00', 'created_at' => now(), 'updated_at' => now()]);
            }

            return $transaction;
        });
    }

    public function balance(int $sellerId, string $currency): int
    {
        $entries = DB::table('ledger_entries')->join('ledger_accounts', 'ledger_accounts.id', '=', 'ledger_entries.account_id')->where('seller_id', $sellerId)->where('ledger_accounts.type', 'seller_payable')->where('ledger_entries.currency', $currency)->get(['debit', 'credit']);

        return $entries->sum(fn ($entry) => Money::minor((string) $entry->credit) - Money::minor((string) $entry->debit));
    }

    public function reverse(int $transactionId, string $reference): int
    {
        $lines = DB::table('ledger_entries')->join('ledger_accounts', 'ledger_accounts.id', '=', 'ledger_entries.account_id')->where('transaction_id', $transactionId)->get(['type', 'seller_id', 'debit', 'credit', 'ledger_entries.currency']);
        abort_if($lines->isEmpty(), 422, 'No accounting allocation exists.');

        return $this->post($reference, $lines->first()->currency, $lines->map(fn ($line) => ['type' => $line->type, 'seller_id' => $line->seller_id, 'debit' => Money::minor((string) $line->credit), 'credit' => Money::minor((string) $line->debit)])->all(), $transactionId);
    }
}
