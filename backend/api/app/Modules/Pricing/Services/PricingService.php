<?php

namespace App\Modules\Pricing\Services;

use App\Models\User;
use App\Modules\Catalog\Services\CatalogService;
use App\Modules\Pricing\Events\PricePublished;
use App\Modules\Pricing\Models\PriceRevision;
use App\Shared\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\ValidationException;

class PricingService
{
    public function ownedSku(Request $request, int $id, bool $lock = false): object
    {
        $query = DB::table('skus')->where('id', $id);
        if ($lock) {
            $query->lockForUpdate();
        }
        $sku = $query->first() ?? abort(404);
        app(CatalogService::class)->listing($request, $sku->listing_id);
        $listing = DB::table('seller_listings')->find($sku->listing_id);
        abort_unless($sku->active && ! in_array($listing->status, ['suspended', 'archived'], true), 422, 'Listing or SKU is not editable.');
        abort_unless(DB::table('editions')->where('id', $sku->edition_id)->whereNotIn('status', ['disabled'])->exists(), 422, 'Edition is disabled.');

        return $sku;
    }

    public function audit(string $event, array $payload, ?int $sku = null, ?int $actor = null): void
    {
        DB::table('pricing_audit_events')->insert(['sku_id' => $sku, 'actor_id' => $actor ?? request()->user()?->id, 'event_type' => $event, 'request_id' => request()->attributes->get('request_id'), 'payload_summary' => json_encode($payload), 'occurred_at' => now()]);
    }

    public function current(int $sku, string $currency): ?object
    {
        return DB::table('edition_prices')->where('sku_id', $sku)->where('currency', $currency)->where('active', true)->first();
    }

    public function guardrails(object $sku, string $currency, string $amount): array
    {
        $listing = DB::table('seller_listings')->find($sku->listing_id);
        $format = DB::table('editions')->where('id', $sku->edition_id)->value('edition_format');
        $policies = DB::table('pricing_policies')->where('currency', $currency)->where('effective_from', '<=', now())->where(fn ($q) => $q->whereNull('effective_to')->orWhere('effective_to', '>', now()))->where(fn ($q) => $q->whereNull('seller_id')->orWhere('seller_id', $listing->seller_id))->where(fn ($q) => $q->whereNull('format')->orWhere('format', $format))->get();
        $minor = Money::minor($amount);
        $issues = [];
        foreach ($policies as $p) {
            if (($p->min_price !== null && $minor < Money::minor((string) $p->min_price)) || ($p->max_price !== null && $minor > Money::minor((string) $p->max_price))) {
                $issues[] = 'Amount is outside pricing policy '.$p->id.'.';
            }
        }

        return $issues;
    }

    public function validateAmount(object $sku, array $data): array
    {
        $data['proposed_amount'] = Money::decimal(Money::minor($data['proposed_amount']));
        if (Money::minor($data['proposed_amount']) < 1) {
            throw ValidationException::withMessages(['proposed_amount' => ['Minimum price is 0.01.']]);
        }
        if (! empty($data['compare_at_amount'])) {
            $data['compare_at_amount'] = Money::decimal(Money::minor($data['compare_at_amount']));
            if (Money::minor($data['compare_at_amount']) < Money::minor($data['proposed_amount'])) {
                throw ValidationException::withMessages(['compare_at_amount' => ['Compare-at cannot be below the proposed price.']]);
            }
            // Compare-at claims are never displayed without a prior published price as evidence.
            $proven = DB::table('edition_prices')->where('sku_id', $sku->id)->where('currency', $data['currency'])->where('amount', $data['compare_at_amount'])->exists();
            if (! $proven) {
                throw ValidationException::withMessages(['compare_at_amount' => ['Compare-at must match a previously published price.']]);
            }
        }
        $issues = $this->guardrails($sku, $data['currency'], $data['proposed_amount']);
        if ($issues) {
            throw ValidationException::withMessages(['proposed_amount' => $issues]);
        }

        return $data;
    }

    public function create(Request $request, int $id, array $data): object
    {
        return DB::transaction(function () use ($request, $id, $data) {
            $sku = $this->ownedSku($request, $id, true);
            abort_unless($sku->price_version === (int) $data['version'], 409, 'Price state changed. Refresh before saving.');
            $data = $this->validateAmount($sku, $data);
            abort_if(DB::table('price_revisions')->where('sku_id', $id)->where('currency', $data['currency'])->whereIn('status', ['draft', 'submitted', 'scheduled'])->exists(), 409, 'An open revision already exists for this SKU and currency.');
            $old = $this->current($id, $data['currency']);
            $revision = DB::table('price_revisions')->insertGetId(['sku_id' => $id, 'seller_id' => $request->attributes->get('seller')->id, 'currency' => $data['currency'], 'old_amount' => $old?->amount, 'proposed_amount' => $data['proposed_amount'], 'compare_at_amount' => $data['compare_at_amount'] ?? null, 'justification' => trim(strip_tags($data['reason'])), 'base_version' => $old?->id ?? 0, 'submitted_by' => $request->user()->id, 'effective_at' => isset($data['effective_at']) ? CarbonImmutable::parse($data['effective_at'])->utc() : now(), 'change_source' => $data['change_source'] ?? 'web', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('skus')->where('id', $id)->increment('price_version');
            $this->audit('price.draft_created', ['revision_id' => $revision, 'currency' => $data['currency'], 'amount' => $data['proposed_amount']], $id);

            return DB::table('price_revisions')->find($revision);
        });
    }

    public function revision(Request $request, int $id, bool $lock = false): object
    {
        $q = DB::table('price_revisions')->where('id', $id)->where('seller_id', $request->attributes->get('seller')->id);
        if ($lock) {
            $q->lockForUpdate();
        }
        $r = $q->first() ?? abort(404);
        Gate::forUser($request->user())->authorize('update', PriceRevision::findOrFail($id));
        $this->ownedSku($request, $r->sku_id);

        return $r;
    }

    public function edit(Request $request, int $id, array $data): object
    {
        return DB::transaction(function () use ($request, $id, $data) {
            $r = $this->revision($request, $id, true);
            abort_unless($r->version === (int) $data['version'], 409, 'Revision is stale. Refresh.');
            abort_unless($r->status === 'draft', 422, 'Only a draft can be edited.');
            $sku = $this->ownedSku($request, $r->sku_id, true);
            abort_if(isset($data['currency']) && $data['currency'] !== $r->currency, 422, 'A revision currency cannot be changed.');
            $data['currency'] = $r->currency;
            $data = $this->validateAmount($sku, $data);
            DB::table('price_revisions')->where('id', $id)->update(['proposed_amount' => $data['proposed_amount'], 'compare_at_amount' => $data['compare_at_amount'] ?? null, 'justification' => trim(strip_tags($data['reason'])), 'effective_at' => isset($data['effective_at']) ? CarbonImmutable::parse($data['effective_at'])->utc() : $r->effective_at, 'version' => $r->version + 1, 'updated_at' => now()]);
            $this->audit('price.draft_updated', ['revision_id' => $id, 'before' => $r->proposed_amount, 'after' => $data['proposed_amount']], $r->sku_id);

            return DB::table('price_revisions')->find($id);
        });
    }

    public function submit(Request $request, int $id, int $version): object
    {
        return DB::transaction(function () use ($request, $id, $version) {
            $r = $this->revision($request, $id, true);
            if ($r->status === 'submitted' && in_array($version, [$r->version, $r->version - 1], true)) {
                return $r;
            }
            abort_unless($r->version === $version, 409, 'Revision is stale.');
            abort_unless($r->status === 'draft', 409, 'Revision cannot be submitted.');
            $sku = $this->ownedSku($request, $r->sku_id, true);
            $this->validateAmount($sku, ['currency' => $r->currency, 'proposed_amount' => $r->proposed_amount, 'compare_at_amount' => $r->compare_at_amount]);
            abort_unless(($this->current($r->sku_id, $r->currency)?->id ?? 0) === $r->base_version, 409, 'Published price changed. Create a new revision.');
            DB::table('price_revisions')->where('id', $id)->update(['status' => 'submitted', 'submitted_at' => now(), 'version' => $r->version + 1, 'updated_at' => now()]);
            $this->audit('price.submitted', ['revision_id' => $id], $r->sku_id);

            return DB::table('price_revisions')->find($id);
        });
    }

    public function decide(Request $request, int $id, string $decision, array $data): object
    {
        abort_unless($request->user()->can('pricing.review'), 403);

        return DB::transaction(function () use ($request, $id, $decision, $data) {
            $r = DB::table('price_revisions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($r->decided_at) {
                abort_unless($r->decided_by === $request->user()->id && $r->decision_reason === $data['reason'] && ($decision === 'reject' ? $r->status === 'rejected' : in_array($r->status, ['active', 'scheduled', 'superseded'], true)), 409, 'Revision already decided.');

                return $r;
            }
            abort_unless($r->version === (int) $data['version'] && $r->status === 'submitted', 409, 'Revision state changed.');
            abort_if($r->submitted_by === $request->user()->id || DB::table('seller_members')->where('seller_id', $r->seller_id)->where('user_id', $request->user()->id)->exists(), 403, 'Independent reviewer required.');
            $sku = DB::table('skus')->where('id', $r->sku_id)->lockForUpdate()->first();
            if ($decision === 'approve') {
                abort_unless(DB::table('sellers')->where('id', $r->seller_id)->where('status', 'approved')->exists(), 422, 'Seller is not approved.');
                $this->validateAmount($sku, ['currency' => $r->currency, 'proposed_amount' => $r->proposed_amount, 'compare_at_amount' => $r->compare_at_amount]);
                abort_unless(($this->current($r->sku_id, $r->currency)?->id ?? 0) === $r->base_version, 409, 'Published price changed.');
            }
            $status = $decision === 'reject' ? 'rejected' : (CarbonImmutable::parse($r->effective_at)->isFuture() ? 'scheduled' : 'approved');
            DB::table('price_revisions')->where('id', $id)->update(['status' => $status, 'decided_by' => $request->user()->id, 'decided_at' => now(), 'decision_reason' => $data['reason'], 'version' => $r->version + 1, 'updated_at' => now()]);
            $this->audit('price.'.$decision, ['revision_id' => $id, 'reason' => $data['reason']], $r->sku_id);
            if ($status === 'approved') {
                $this->activate($id);
            }

            return DB::table('price_revisions')->find($id);
        });
    }

    public function activate(int $id): bool
    {
        return DB::transaction(function () use ($id) {
            $r = DB::table('price_revisions')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if (! in_array($r->status, ['approved', 'scheduled'], true) || CarbonImmutable::parse($r->effective_at)->isFuture()) {
                return false;
            }
            $sku = DB::table('skus')->where('id', $r->sku_id)->lockForUpdate()->first();
            $listing = DB::table('seller_listings')->find($sku->listing_id);
            $old = $this->current($sku->id, $r->currency);
            $policyIssues = $this->guardrails($sku, $r->currency, $r->proposed_amount);
            $reviewer = User::find($r->decided_by);
            $reviewerEligible = $reviewer && $reviewer->status === 'active' && $reviewer->hasVerifiedEmail() && $reviewer->can('pricing.review') && $reviewer->two_factor_confirmed_at && ! DB::table('seller_members')->where('seller_id', $r->seller_id)->where('user_id', $r->decided_by)->exists();
            if (! $reviewerEligible || ($old?->id ?? 0) !== $r->base_version || ! $sku->active || in_array($listing->status, ['suspended', 'archived'], true) || ! DB::table('sellers')->where('id', $r->seller_id)->where('status', 'approved')->exists() || $policyIssues) {
                DB::table('price_revisions')->where('id', $id)->update(['status' => 'cancelled', 'version' => $r->version + 1, 'updated_at' => now()]);
                $this->audit('price.activation_cancelled', ['revision_id' => $id, 'reason' => 'Eligibility, policy or base version changed'], $sku->id, $r->decided_by);

                return false;
            }
            $effective = now();
            if ($old) {
                DB::table('edition_prices')->where('id', $old->id)->update(['active' => false, 'effective_until' => $effective, 'updated_at' => now()]);
                if ($old->source_revision_id) {
                    DB::table('price_revisions')->where('id', $old->source_revision_id)->update(['status' => 'superseded', 'updated_at' => now()]);
                }
            }
            $version = $sku->price_version + 1;
            DB::table('edition_prices')->insert(['sku_id' => $sku->id, 'currency' => $r->currency, 'amount' => $r->proposed_amount, 'compare_at' => $r->compare_at_amount, 'active' => true, 'effective_from' => $effective, 'version' => $version, 'source_revision_id' => $id, 'created_at' => now(), 'updated_at' => now()]);
            DB::table('skus')->where('id', $sku->id)->update(['price_version' => $version]);
            DB::table('price_revisions')->where('id', $id)->update(['status' => 'active', 'version' => $r->version + 1, 'updated_at' => now()]);
            DB::table('price_history')->insert(['sku_id' => $sku->id, 'currency' => $r->currency, 'previous_price' => $old?->amount, 'current_price' => $r->proposed_amount, 'changed_by' => $r->decided_by, 'changed_at' => $effective, 'revision_id' => $id, 'change_source' => $r->change_source, 'reason' => $r->justification, 'approved_at' => $r->decided_at, 'effective_at' => $effective]);
            $this->audit('price.activated', ['revision_id' => $id, 'old' => $old?->amount, 'new' => $r->proposed_amount, 'version' => $version], $sku->id, $r->decided_by);
            $event = new PricePublished($sku->id, $listing->book_id, $r->currency, $version, CarbonImmutable::parse($r->decided_at)->toIso8601String());
            app(PricingCacheInvalidator::class)->published($event);

            return true;
        });
    }
}
