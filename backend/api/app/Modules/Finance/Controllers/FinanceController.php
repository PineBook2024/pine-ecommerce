<?php

namespace App\Modules\Finance\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Commissions\Services\CommissionService;
use App\Modules\FinancialLedger\Services\FinancePolicyService;
use App\Modules\Ledger\Services\LedgerService;
use App\Modules\Payouts\Jobs\ExecutePayout;
use App\Modules\Payouts\Services\PayoutService;
use App\Modules\Reconciliation\Services\ReconciliationService;
use App\Modules\SellerBalances\Services\BalanceService;
use App\Shared\Audit;
use App\Shared\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class FinanceController extends Controller
{
    private function seller(Request $r): int
    {
        return $r->attributes->get('seller')->id;
    }

    private function filters(Request $r): array
    {
        return $r->validate(['currency' => 'sometimes|in:USD,CAD', 'from' => 'sometimes|date_format:Y-m-d', 'to' => 'sometimes|date_format:Y-m-d|after_or_equal:from', 'page' => 'sometimes|integer|min:1', 'q' => 'sometimes|nullable|string|max:120', 'status' => 'sometimes|nullable|string|max:50', 'seller_id' => 'sometimes|integer|min:1']);
    }

    public function summary(Request $r): array
    {
        $d = $this->filters($r);
        $seller = $this->seller($r);
        $from = $d['from'] ?? today()->startOfMonth()->toDateString();
        $to = $d['to'] ?? today()->toDateString();
        $rows = DB::table('commission_calculations as c')->join('order_items as i', 'i.id', '=', 'c.order_item_id')->where('i.seller_id', $seller)->when(isset($d['currency']), fn ($q) => $q->where('c.currency', $d['currency']))->whereBetween('c.created_at', [$from.' 00:00:00', $to.' 23:59:59'])->get(['c.*']);
        $out = [];
        foreach (isset($d['currency']) ? [$d['currency']] : ['USD', 'CAD'] as $currency) {
            $slice = $rows->where('currency', $currency);
            $books = [];
            $gross = 0;
            $comm = 0;
            $net = 0;
            foreach ($slice as $c) {
                $s = json_decode($c->snapshot_json, true);
                $gross += Money::minor($s['gross_amount']);
                $comm += Money::minor((string) $c->commission_amount);
                $net += Money::minor((string) $c->seller_proceeds);
                $k = $s['title'].':'.$s['book_format'];
                $books[$k] ??= ['title' => $s['title'], 'format' => $s['book_format'], 'gross_minor' => 0, 'commission_minor' => 0, 'proceeds_minor' => 0];
                $books[$k]['gross_minor'] += Money::minor($s['gross_amount']);
                $books[$k]['commission_minor'] += Money::minor((string) $c->commission_amount);
                $books[$k]['proceeds_minor'] += Money::minor((string) $c->seller_proceeds);
            }
            $costs = DB::table('finance_cost_facts as f')->join('order_items as i', 'i.id', '=', 'f.order_item_id')->where('i.seller_id', $seller)->where('f.currency', $currency)->whereBetween('f.created_at', [$from.' 00:00:00', $to.' 23:59:59'])->get(['f.amount', 'f.payer'])->sum(fn ($f) => $f->payer === 'seller' ? Money::minor((string) $f->amount) : 0);
            $refund = DB::table('refund_finance_allocations as a')->join('refund_items as ri', 'ri.id', '=', 'a.refund_item_id')->join('refunds as r', 'r.id', '=', 'ri.refund_id')->join('order_items as i', 'i.id', '=', 'ri.order_item_id')->where('i.seller_id', $seller)->where('r.currency', $currency)->whereBetween('r.completed_at', [$from.' 00:00:00', $to.' 23:59:59'])->get(['a.seller_amount'])->sum(fn ($a) => Money::minor((string) $a->seller_amount));
            $out[] = ['currency' => $currency, 'gross' => Money::decimal($gross), 'commission' => Money::decimal($comm), 'proceeds_before_actual_costs' => Money::decimal($net), 'seller_costs' => Money::decimal($costs), 'seller_refunds' => Money::decimal($refund), 'books' => array_values($books), 'balances' => app(BalanceService::class)->rebuild($seller, $currency)];
        }

        return ['data' => ['seller_id' => $seller, 'period_start' => $from, 'period_end' => $to, 'currencies' => $out, 'mode' => 'sandbox', 'live_status' => config('finance.live_gate')]];
    }

    public function balances(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => collect(isset($d['currency']) ? [$d['currency']] : ['USD', 'CAD'])->map(fn ($c) => app(BalanceService::class)->rebuild($this->seller($r), $c))];
    }

    public function transactions(Request $r): array
    {
        $d = $this->filters($r);
        $p = DB::table('commission_calculations as c')->join('order_items as i', 'i.id', '=', 'c.order_item_id')->join('orders as o', 'o.id', '=', 'i.order_id')->where('i.seller_id', $this->seller($r))->when(isset($d['currency']), fn ($q) => $q->where('c.currency', $d['currency']))->when(isset($d['from']), fn ($q) => $q->whereDate('c.created_at', '>=', $d['from']))->when(isset($d['to']), fn ($q) => $q->whereDate('c.created_at', '<=', $d['to']))->orderByDesc('c.id')->paginate(20, ['c.*', 'o.order_number', 'o.id as order_id']);
        $p->setCollection($p->getCollection()->map(function ($c) {
            $s = json_decode($c->snapshot_json, true);

            return ['id' => $c->id, 'order_item_id' => $c->order_item_id, 'order_id' => $c->order_id, 'order_number' => $c->order_number, 'title' => $s['title'], 'format' => $s['book_format'], 'currency' => $c->currency, 'gross' => $s['gross_amount'], 'basis_amount' => Money::decimal(Money::minor((string) $c->basis_amount)), 'commission_amount' => Money::decimal(Money::minor((string) $c->commission_amount)), 'seller_proceeds' => Money::decimal(Money::minor((string) $c->seller_proceeds)), 'rule_version_id' => $c->rule_version_id, 'policy_version_id' => $c->policy_version_id, 'created_at' => $c->created_at];
        }));

        return ['data' => $p];
    }

    public function payouts(Request $r): array
    {
        $d = $this->filters($r);
        $seller = $r->attributes->get('seller')?->id;

        return ['data' => DB::table('payouts')->when($seller !== null, fn ($q) => $q->where('seller_id', $seller))->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->when(! empty($d['status']), fn ($q) => $q->where('status', $d['status']))->orderByDesc('id')->paginate(20, ['id', 'seller_id', 'batch_id', 'currency', 'amount', 'status', 'provider', 'provider_transfer_id', 'provider_payout_id', 'transfer_state', 'payout_state', 'attempt_count', 'failure_code', 'requested_at', 'settled_at'])];
    }

    public function payout(Request $r, int $id): array
    {
        $p = DB::table('payouts')->where('id', $id)->where('seller_id', $this->seller($r))->first() ?? abort(404);

        return ['data' => ['id' => $p->id, 'currency' => $p->currency, 'amount' => Money::decimal(Money::minor((string) $p->amount)), 'status' => $p->status, 'transfer_state' => $p->transfer_state, 'payout_state' => $p->payout_state, 'failure_code' => $p->failure_code, 'events' => DB::table('payout_events')->where('payout_id', $id)->orderBy('id')->get(['type', 'recorded_at']), 'notice' => 'Mock provider status is not a live bank payout. No settlement date is promised.']];
    }

    public function onboarding(Request $r): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD']);

        return ['data' => app(PayoutService::class)->onboard($this->seller($r), $d['currency'])];
    }

    public function account(Request $r): array
    {
        $d = $this->filters($r);
        $c = $d['currency'] ?? 'USD';
        $a = null;
        try {
            $a = app(PayoutService::class)->account($this->seller($r), $c);
        } catch (HttpExceptionInterface) {
        }

        return ['data' => ['currency' => $c, 'onboarding_status' => $a?->onboarding_status ?? 'not_started', 'verification_status' => $a?->verification_status ?? 'pending', 'capability_status' => $a?->capability_status ?? 'unverified', 'country' => $a?->country, 'mode' => 'mock', 'live_status' => config('finance.live_gate')]];
    }

    public function eligibility(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => app(PayoutService::class)->eligibility($this->seller($r), $d['currency'] ?? 'USD')];
    }

    public function statements(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => DB::table('seller_statements')->where('seller_id', $this->seller($r))->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->orderByDesc('id')->paginate(20, ['id', 'currency', 'period_start', 'period_end', 'ledger_checkpoint', 'generated_at', 'status', 'checksum'])];
    }

    public function generateStatement(Request $r): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'from' => 'required|date_format:Y-m-d', 'to' => 'required|date_format:Y-m-d|after_or_equal:from|before_or_equal:today']);
        abort_if(Carbon::parse($d['from'])->diffInDays($d['to']) > 366, 422, 'Statements are limited to a year per request.');
        $s = app(ReconciliationService::class)->statement($this->seller($r), $d['currency'], $d['from'], $d['to']);

        return ['data' => ['id' => $s->id, 'currency' => $s->currency, 'period_start' => $s->period_start, 'period_end' => $s->period_end, 'status' => $s->status]];
    }

    public function downloadStatement(Request $r, int $id): StreamedResponse
    {
        $s = DB::table('seller_statements')->where('id', $id)->where('seller_id', $this->seller($r))->first() ?? abort(404);
        Audit::record('finance.statement_downloaded', 'statement:'.$id);

        return Storage::disk(config('marketplace.private_disk'))->download($s->storage_key, 'statement-'.$s->currency.'-'.$s->period_start.'.csv', ['Content-Type' => 'text/csv', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function export(Request $r): StreamedResponse
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'from' => 'required|date_format:Y-m-d', 'to' => 'required|date_format:Y-m-d|after_or_equal:from|before_or_equal:today']);
        abort_if(Carbon::parse($d['from'])->diffInDays($d['to']) > 366, 422, 'Exports are limited to one year.');
        $checkpoint = (int) DB::table('ledger_transactions')->whereNotNull('event_key')->max('id');
        Audit::record('finance.platform_export', 'ledger_checkpoint:'.$checkpoint, ['currency' => $d['currency'], 'from' => $d['from'], 'to' => $d['to']]);

        return response()->streamDownload(function () use ($d, $checkpoint) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Checkpoint', 'Date', 'Journal', 'Source', 'Account', 'Seller', 'Order item', 'Debit '.$d['currency'], 'Credit '.$d['currency']], ',', '"', '');
            foreach (DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->join('ledger_transactions as t', 't.id', '=', 'e.transaction_id')->where('t.id', '<=', $checkpoint)->whereNotNull('t.event_key')->where('t.sealed', true)->where('t.currency', $d['currency'])->whereBetween('t.posted_at', [$d['from'].' 00:00:00', $d['to'].' 23:59:59'])->orderBy('e.id')->cursor(['t.posted_at', 't.event_key', 't.source_type', 'a.type', 'a.seller_id', 'e.order_item_id', 'e.debit', 'e.credit']) as $e) {
                fputcsv($out, [$checkpoint, $e->posted_at, $e->event_key, $e->source_type, $e->type, $e->seller_id, $e->order_item_id, $e->debit, $e->credit], ',', '"', '');
            }fclose($out);
        }, 'platform-finance-'.$d['currency'].'-'.$d['from'].'.csv', ['Content-Type' => 'text/csv', 'Cache-Control' => 'private, no-store', 'X-Content-Type-Options' => 'nosniff']);
    }

    public function overview(Request $r): array
    {
        $d = $this->filters($r);
        $currencies = [];
        foreach (isset($d['currency']) ? [$d['currency']] : ['USD', 'CAD'] as $c) {
            $sellers = DB::table('ledger_accounts')->where('account_key', 'like', 'finance:%')->where('currency', $c)->whereNotNull('seller_id')->distinct()->pluck('seller_id');
            $sums = ['pending_amount' => 0, 'held_amount' => 0, 'available_amount' => 0, 'in_transit_amount' => 0, 'debt_amount' => 0];
            foreach ($sellers as $seller) {
                $b = app(BalanceService::class)->summary($seller, $c);
                foreach ($sums as $k => $n) {
                    $sums[$k] += Money::signedMinor($b[$k]);
                }
            }$currencies[] = ['currency' => $c, ...array_map(fn ($n) => Money::decimal($n), $sums), 'open_reconciliations' => DB::table('reconciliation_runs')->where('currency', $c)->where('state', '<>', 'closed')->count(), 'open_exceptions' => DB::table('finance_exceptions')->where('currency', $c)->where('status', 'open')->count()];
        }

        return ['data' => ['currencies' => $currencies, 'mode' => 'sandbox', 'enabled' => (bool) config('finance.enabled'), 'kill_switch' => (bool) config('finance.kill_switch'), 'live_enabled' => false, 'live_status' => config('finance.live_gate')]];
    }

    public function policies(Request $r): array
    {
        return ['data' => DB::table('finance_policy_versions')->orderByDesc('id')->paginate(20)];
    }

    public function createPolicy(Request $r): array
    {
        return ['data' => app(FinancePolicyService::class)->create($r)];
    }

    public function approvePolicy(Request $r, int $id): array
    {
        return ['data' => app(FinancePolicyService::class)->approve($id, $r->user()->id)];
    }

    public function commissions(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => DB::table('commission_rule_versions')->when(isset($d['seller_id']), fn ($q) => $q->where('seller_id', $d['seller_id']))->when(! empty($d['status']), fn ($q) => $q->where('state', $d['status']))->orderByDesc('id')->paginate(20)];
    }

    public function createCommission(Request $r): array
    {
        return ['data' => app(CommissionService::class)->create($r)];
    }

    public function approveCommission(Request $r, int $id): array
    {
        return ['data' => app(CommissionService::class)->approve($id, $r->user()->id)];
    }

    public function ledger(Request $r): array
    {
        $d = $this->filters($r);
        $p = DB::table('ledger_transactions')->whereNotNull('event_key')->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->when(! empty($d['q']), fn ($q) => $q->where('event_key', 'like', '%'.$d['q'].'%'))->orderByDesc('id')->paginate(20);
        $p->setCollection($p->getCollection()->map(function ($t) {
            $entries = DB::table('ledger_entries as e')->join('ledger_accounts as a', 'a.id', '=', 'e.account_id')->where('e.transaction_id', $t->id)->get(['a.code', 'a.seller_id', 'a.type', 'e.debit', 'e.credit', 'e.currency', 'e.order_item_id']);

            return ['id' => $t->id, 'event_key' => $t->event_key, 'source_type' => $t->source_type, 'source_id' => $t->source_id, 'currency' => $t->currency, 'posted_at' => $t->posted_at, 'sealed' => (bool) $t->sealed, 'balanced' => $entries->sum(fn ($e) => Money::minor((string) $e->debit) - Money::minor((string) $e->credit)) === 0, 'entries' => $entries];
        }));

        return ['data' => $p];
    }

    public function batches(Request $r): array
    {
        $this->filters($r);

        return ['data' => DB::table('payout_batches')->orderByDesc('id')->paginate(20)];
    }

    public function createBatch(Request $r): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'seller_ids' => 'required|array|min:1|max:100', 'seller_ids.*' => 'required|integer|distinct|exists:sellers,id', 'scheduled_at' => 'nullable|date']);
        $key = $this->key($r);

        return ['data' => app(PayoutService::class)->batch($d['currency'], $d['seller_ids'], $key, $r->user()->id, $d['scheduled_at'] ?? null)];
    }

    public function approveBatch(Request $r, int $id): array
    {
        return ['data' => app(PayoutService::class)->approve($id, $r->user()->id)];
    }

    public function executeBatch(Request $r, int $id): array
    {
        app(PayoutService::class)->executeBatch($id);

        return ['data' => ['queued' => true, 'mode' => 'mock']];
    }

    public function retryPayout(Request $r, int $id): array
    {
        $r->validate(['reason' => 'required|string|min:8|max:500']);
        $p = DB::table('payouts')->find($id) ?? abort(404);
        abort_unless($p->provider === 'mock_payout' && in_array($p->status, ['transferring', 'requested'], true), 409, 'Only unresolved existing provider requests may be retried.');
        ExecutePayout::dispatch($id);
        Audit::record('payout.retry_requested', 'payout:'.$id, ['reason' => $r->input('reason')]);

        return ['data' => ['queued' => true]];
    }

    public function holds(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => DB::table('balance_holds')->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->when(isset($d['seller_id']), fn ($q) => $q->where('seller_id', $d['seller_id']))->orderByDesc('id')->paginate(20)];
    }

    public function createHold(Request $r): array
    {
        $d = $r->validate(['seller_id' => 'required|integer|exists:sellers,id', 'currency' => 'required|in:USD,CAD', 'amount' => 'required|regex:/^\d{1,6}(\.\d{1,2})?$/', 'reason' => 'required|string|min:8|max:500']);
        abort_if(DB::table('balance_holds')->where('seller_id', $d['seller_id'])->where('status', 'active')->where('reason', 'manual_risk')->exists(), 409, 'Resolve the existing manual risk hold first.');
        $id = app(BalanceService::class)->hold($d['seller_id'], $d['currency'], Money::minor($d['amount']), 'manual_risk', 'manual:'.$this->key($r), null, null, $r->user()->id);
        Audit::record('finance.manual_hold_reason', 'balance_hold:'.$id, ['reason' => $d['reason']]);

        return ['data' => ['id' => $id]];
    }

    public function releaseHold(Request $r, int $id): array
    {
        $d = $r->validate(['reason' => 'required|string|min:8|max:500']);
        app(BalanceService::class)->releaseHold($id, $d['reason']);

        return ['data' => ['released' => true]];
    }

    private function key(Request $r): string
    {
        $k = $r->header('Idempotency-Key', '');
        abort_unless(preg_match('/^[a-zA-Z0-9_-]{16,100}$/D', $k), 422, 'A stable Idempotency-Key is required.');

        return $k;
    }

    public function adjustments(Request $r): array
    {
        return ['data' => DB::table('financial_adjustments')->orderByDesc('id')->paginate(20)];
    }

    public function createAdjustment(Request $r): array
    {
        $d = $r->validate(['seller_id' => 'required|integer|exists:sellers,id', 'currency' => 'required|in:USD,CAD', 'amount' => 'required|regex:/^-?\d{1,6}(\.\d{1,2})?$/', 'reason_code' => 'required|in:seller_credit,seller_debit,cash_variance', 'reason' => 'required|string|min:10|max:500']);
        abort_if(Money::signedMinor($d['amount']) === 0, 422, 'Adjustment must be nonzero.');
        $key = $this->key($r);
        $old = DB::table('financial_adjustments')->where('idempotency_key', $key)->first();
        if ($old) {
            abort_unless($old->created_by === $r->user()->id && $old->seller_id === $d['seller_id'] && $old->currency === $d['currency'] && Money::signedMinor((string) $old->amount) === Money::signedMinor($d['amount']) && $old->reason_code === $d['reason_code'] && $old->reason === $d['reason'], 409, 'Adjustment idempotency conflict.');

            return ['data' => $old];
        }$id = DB::table('financial_adjustments')->insertGetId([...$d, 'created_by' => $r->user()->id, 'idempotency_key' => $key, 'created_at' => now(), 'updated_at' => now()]);
        Audit::record('finance.adjustment_drafted', 'adjustment:'.$id);

        return ['data' => DB::table('financial_adjustments')->find($id)];
    }

    public function approveAdjustment(Request $r, int $id): array
    {
        return DB::transaction(function () use ($r, $id) {
            app(FinancePolicyService::class)->sandbox();
            app(FinancePolicyService::class)->lock();
            $a = DB::table('financial_adjustments')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($a->status === 'posted') {
                return ['data' => $a];
            }abort_if($a->created_by === $r->user()->id, 403, 'A separate adjustment approver is required.');
            $signed = Money::signedMinor((string) $a->amount);
            $n = abs($signed);
            $j = app(LedgerService::class);
            $b = app(BalanceService::class);
            if ($a->reason_code === 'cash_variance') {
                $lines = $signed > 0 ? [$j->line('cash', $n, 0), $j->line('adjustment_expense', 0, $n)] : [$j->line('adjustment_expense', $n, 0), $j->line('cash', 0, $n)];
            } elseif ($a->reason_code === 'seller_credit') {
                abort_if($signed < 0, 422);
                $lines = [$j->line('adjustment_expense', $n, 0), $j->line('seller_pending', 0, $n, $a->seller_id)];
            } else {
                abort_if($signed < 0, 422);
                $lines = [...$b->deduct($a->seller_id, $a->currency, $n), $j->line('adjustment_expense', 0, $n)];
            }$tx = $j->journal('adjustment:'.$id, $a->currency, $lines, 'adjustment', (string) $id);
            DB::table('financial_adjustments')->where('id', $id)->update(['approved_by' => $r->user()->id, 'approval_ref' => 'staff:'.$r->user()->id, 'status' => 'posted', 'resulting_transaction_id' => $tx, 'updated_at' => now()]);
            $b->recoverDebt($a->seller_id, $a->currency, 'adjustment:'.$id);
            $b->rebuild($a->seller_id, $a->currency);
            Audit::record('finance.adjustment_approved', 'adjustment:'.$id, ['reason' => $a->reason]);

            return ['data' => DB::table('financial_adjustments')->find($id)];
        });
    }

    public function disputes(Request $r): array
    {
        $d = $this->filters($r);
        $seller = $r->attributes->get('seller')?->id;
        $q = DB::table('disputes')->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->when(! empty($d['status']), fn ($q) => $q->where('stage', $d['status']));
        if ($seller) {
            $q->whereExists(fn ($q) => $q->selectRaw('1')->from('dispute_allocations as da')->join('order_items as i', 'i.id', '=', 'da.order_item_id')->whereColumn('da.dispute_id', 'disputes.id')->where('i.seller_id', $seller));
        }$p = $q->orderByDesc('id')->paginate(20);
        if ($seller) {
            $p->setCollection($p->getCollection()->map(function ($d) use ($seller) {
                return ['id' => $d->id, 'currency' => $d->currency, 'stage' => $d->stage, 'reason' => $d->reason, 'deadline' => $d->deadline, 'final_outcome' => $d->final_outcome, 'allocations' => DB::table('dispute_allocations as a')->join('order_items as i', 'i.id', '=', 'a.order_item_id')->where('a.dispute_id', $d->id)->where('i.seller_id', $seller)->get(['a.order_item_id', 'a.liability_amount', 'a.held_amount', 'a.lost_amount'])];
            }));
        }

        return ['data' => $p];
    }

    public function evidence(Request $r, int $id): array
    {
        $d = $r->validate(['note' => 'required|string|min:10|max:3000']);
        DB::table('disputes')->where('id', $id)->whereNull('final_outcome')->first() ?? abort(409, 'Dispute is closed or absent.');
        DB::table('disputes')->where('id', $id)->update(['evidence_note' => trim(strip_tags($d['note'])), 'updated_at' => now()]);
        Audit::record('finance.dispute_evidence_note', 'dispute:'.$id);

        return ['data' => ['recorded' => true, 'provider_submission' => 'not_submitted_mock_only']];
    }

    public function reconciliations(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => DB::table('reconciliation_runs')->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->orderByDesc('id')->paginate(20)];
    }

    public function reconciliation(Request $r, int $id): array
    {
        $run = DB::table('reconciliation_runs')->find($id) ?? abort(404);

        return ['data' => ['run' => $run, 'items' => DB::table('reconciliation_items')->where('run_id', $id)->orderBy('id')->paginate(20)]];
    }

    public function createReconciliation(Request $r): array
    {
        $d = $r->validate(['currency' => 'required|in:USD,CAD', 'period_start' => 'required|date_format:Y-m-d', 'period_end' => 'required|date_format:Y-m-d|after_or_equal:period_start', 'source_statement_ref' => 'required|string|max:150', 'records' => 'sometimes|array|max:1000', 'records.*.external_reference' => 'required|string|max:150', 'records.*.kind' => 'required|in:capture,refund,dispute,payment_fee,payout,transfer,return,pod_print,pod_shipping', 'records.*.currency' => 'required|in:USD,CAD', 'records.*.amount' => 'required|regex:/^\d{1,6}(\.\d{1,2})?$/', 'records.*.order_item_id' => 'sometimes|integer']);

        return ['data' => app(ReconciliationService::class)->run($d, $r->user()->id, $r->header('X-Statement-Signature'))];
    }

    public function resolveReconciliation(Request $r, int $id): array
    {
        $d = $r->validate(['reason' => 'required|string|min:10|max:500', 'adjustment_id' => 'nullable|integer|exists:financial_adjustments,id']);

        return DB::transaction(function () use ($r, $d, $id) {
            $i = DB::table('reconciliation_items')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $run = DB::table('reconciliation_runs')->find($i->run_id);
            abort_if($run->state === 'closed', 409, 'Period already closed.');
            if (Money::signedMinor((string) $i->variance) !== 0) {
                $a = DB::table('financial_adjustments')->where('id', $d['adjustment_id'] ?? 0)->where('status', 'posted')->where('reason_code', 'cash_variance')->where('currency', $run->currency)->first() ?? abort(422, 'A separately approved cash variance journal is required.');
                abort_unless(Money::signedMinor((string) $a->amount) === Money::signedMinor((string) $i->variance), 422, 'Compensation amount must match signed variance.');
                abort_if(DB::table('reconciliation_items')->where('resolution_reason', 'like', 'adjustment:'.$a->id.' %')->where('id', '<>', $id)->exists(), 409, 'Adjustment already resolves another variance.');
            }$reason = (isset($a) ? 'adjustment:'.$a->id.' ' : '').trim(strip_tags($d['reason']));
            DB::table('reconciliation_items')->where('id', $id)->update(['match_status' => 'resolved', 'resolution_reason' => $reason, 'resolved_by' => $r->user()->id, 'resolved_at' => now()]);
            Audit::record('finance.reconciliation_item_resolved', 'reconciliation_item:'.$id, ['reason' => $reason]);

            return ['data' => ['resolved' => true]];
        });
    }

    public function reviewReconciliation(Request $r, int $id): array
    {
        return DB::transaction(function () use ($r, $id) {
            $run = DB::table('reconciliation_runs')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_if($run->created_by === $r->user()->id, 403, 'A separate period reviewer is required.');
            abort_if(DB::table('reconciliation_items')->where('run_id', $id)->whereNotIn('match_status', ['matched', 'resolved'])->exists(), 409, 'Resolve unmatched items before period close.');
            DB::table('reconciliation_runs')->where('id', $id)->update(['state' => 'closed', 'reviewed_by' => $r->user()->id, 'reviewed_at' => now(), 'updated_at' => now()]);
            Audit::record('finance.period_closed', 'reconciliation_run:'.$id);

            return ['data' => ['closed' => true]];
        });
    }

    public function resolveException(Request $r, int $id): array
    {
        $d = $r->validate(['reason' => 'required|string|min:10|max:500', 'reconciliation_run_id' => 'required|integer|exists:reconciliation_runs,id']);

        return DB::transaction(function () use ($r, $d, $id) {
            $e = DB::table('finance_exceptions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $run = DB::table('reconciliation_runs')->where('id', $d['reconciliation_run_id'])->where('currency', $e->currency)->where('state', 'closed')->first() ?? abort(422, 'A reviewed closed reconciliation in the same currency is required.');
            DB::table('finance_exceptions')->where('id', $id)->update(['status' => 'resolved', 'assigned_to' => $r->user()->id, 'resolution_reason' => 'reconciliation:'.$run->id.' '.trim(strip_tags($d['reason'])), 'resolved_at' => now(), 'updated_at' => now()]);
            Audit::record('finance.exception_resolved', 'finance_exception:'.$id, ['reconciliation_run' => $run->id, 'reason' => $d['reason']]);

            return ['data' => ['resolved' => true]];
        });
    }

    public function exceptions(Request $r): array
    {
        $d = $this->filters($r);

        return ['data' => DB::table('finance_exceptions')->when(isset($d['currency']), fn ($q) => $q->where('currency', $d['currency']))->when(! empty($d['status']), fn ($q) => $q->where('status', $d['status']))->orderByDesc('id')->paginate(20)];
    }
}
