<?php

namespace App\Modules\Content\Services;

use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ContentService
{
    public function page(string $slug): object
    {
        $p = DB::table('cms_pages')->where('slug', $slug)->first() ?? abort(404);
        abort_if($p->status === 'archived', 404);
        $revision = DB::table('content_revisions')->where('page_id', $p->id)->where('state', 'approved')->where('starts_at', '<=', now())->orderByDesc('starts_at')->orderByDesc('id')->first();
        if ($revision) {
            abort_if($revision->ends_at && now()->gte($revision->ends_at), 404);

            return (object) ['id' => $p->id, 'slug' => $p->slug, 'title' => $revision->title, 'content' => $revision->content, 'meta_title' => $revision->meta_title, 'meta_description' => $revision->meta_description, 'revision_id' => $revision->id, 'updated_at' => $revision->published_at];
        }
        abort_unless($p->status === 'published' && ! DB::table('content_revisions')->where('page_id', $p->id)->exists(), 404);

        return (object) ['id' => $p->id, 'slug' => $p->slug, 'title' => $p->title, 'content' => $p->content, 'meta_title' => null, 'meta_description' => null, 'revision_id' => null, 'updated_at' => $p->updated_at];
    }

    public function draft(Request $r, ?int $id = null): array
    {
        $d = $r->validate(['slug' => ($id ? 'sometimes' : 'required').'|alpha_dash|max:100', 'title' => 'required|string|max:200', 'content' => 'required|string|max:50000', 'meta_title' => 'nullable|string|max:160', 'meta_description' => 'nullable|string|max:320', 'version' => ($id ? 'required' : 'sometimes').'|integer|min:1']);

        return DB::transaction(function () use ($r, $d, $id) {
            if ($id) {
                $p = DB::table('cms_pages')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
                abort_unless($p->version === (int) $d['version'], 409, 'Page changed. Reload before editing.');
                abort_if(isset($d['slug']) && $d['slug'] !== $p->slug, 422, 'Published URLs are stable; create a new page for a new slug.');
                $version = $p->version + 1;
                DB::table('cms_pages')->where('id', $id)->update(['version' => $version, 'updated_at' => now()]);
            } else {
                $id = DB::table('cms_pages')->insertGetId(['slug' => $d['slug'], 'title' => $d['title'], 'content' => '', 'status' => 'draft', 'created_at' => now(), 'updated_at' => now()]);
                $version = 1;
            }
            $revision = DB::table('content_revisions')->insertGetId(['page_id' => $id, 'version' => $version, 'title' => $d['title'], 'content' => $d['content'], 'meta_title' => $d['meta_title'] ?? null, 'meta_description' => $d['meta_description'] ?? null, 'created_by' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('content.drafted', 'page:'.$id, ['revision_id' => $revision, 'version' => $version]);

            return ['page' => DB::table('cms_pages')->find($id), 'revision' => DB::table('content_revisions')->find($revision)];
        });
    }

    public function publish(Request $r, int $revision): array
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'starts_at' => 'nullable|date', 'ends_at' => 'nullable|date|after:starts_at']);

        return DB::transaction(function () use ($r, $d, $revision) {
            $v = DB::table('content_revisions')->find($revision) ?? abort(404);
            $p = DB::table('cms_pages')->where('id', $v->page_id)->lockForUpdate()->first();
            abort_unless($p->version === (int) $d['version'], 409, 'Page changed. Reload before publishing.');
            abort_unless($v->state === 'draft', 409, 'Revision already published.');
            $start = isset($d['starts_at']) ? Carbon::parse($d['starts_at'])->utc() : now();
            $end = isset($d['ends_at']) ? Carbon::parse($d['ends_at'])->utc() : null;
            abort_if($end && $end->lte($start), 422, 'End must follow publication.');
            DB::table('content_revisions')->where('id', $revision)->update(['state' => 'approved', 'starts_at' => $start, 'ends_at' => $end, 'published_by' => $r->user()->id, 'published_at' => now(), 'updated_at' => now()]);
            DB::table('cms_pages')->where('id', $p->id)->update(['status' => 'published', 'published_revision_id' => $revision, 'version' => $p->version + 1, 'updated_at' => now()]);
            Audit::record('content.published', 'page:'.$p->id, ['revision_id' => $revision, 'starts_at' => $start->toIso8601String()]);

            return ['page' => DB::table('cms_pages')->find($p->id), 'revision' => DB::table('content_revisions')->find($revision)];
        });
    }

    public function archive(Request $r, int $id): array
    {
        $d = $r->validate(['version' => 'required|integer|min:1', 'reason' => 'required|string|min:8|max:500']);

        return DB::transaction(function () use ($d, $id) {
            $p = DB::table('cms_pages')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($p->version === (int) $d['version'], 409, 'Page changed.');
            DB::table('cms_pages')->where('id', $id)->update(['status' => 'archived', 'version' => $p->version + 1, 'updated_at' => now()]);
            Audit::record('content.archived', 'page:'.$id, ['reason' => $d['reason']]);

            return ['archived' => true];
        });
    }

    public function campaign(Request $r, ?int $id = null): object
    {
        $d = $r->validate(['name' => 'required|string|max:160', 'headline' => 'required|string|max:200', 'body' => 'required|string|max:3000', 'href' => 'required|regex:#^/(?!/)[a-zA-Z0-9/_-]*$#|max:250', 'market' => 'required|in:all,US,CA', 'channel' => 'required|in:all,web,mobile', 'currency' => 'nullable|in:USD,CAD', 'promotion_id' => 'nullable|integer|exists:promotions,id', 'starts_at' => 'required|date', 'ends_at' => 'required|date|after:starts_at', 'sort_order' => 'sometimes|integer|min:0|max:1000', 'version' => ($id ? 'required' : 'sometimes').'|integer|min:1']);

        return DB::transaction(function () use ($r, $d, $id) {
            $d['starts_at'] = Carbon::parse($d['starts_at'])->utc();
            $d['ends_at'] = Carbon::parse($d['ends_at'])->utc();
            if ($id) {
                $p = DB::table('marketing_campaigns')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
                abort_unless($p->version === (int) $d['version'], 409, 'Campaign changed.');
                abort_unless(in_array($p->status, ['draft', 'paused'], true), 409, 'Pause a campaign before editing.');
                $d['version'] = $p->version + 1;
                DB::table('marketing_campaigns')->where('id', $id)->update([...$d, 'status' => 'draft', 'published_by' => null, 'updated_at' => now()]);
            } else {
                $id = DB::table('marketing_campaigns')->insertGetId([...$d, 'created_by' => $r->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            }Audit::record('marketing.drafted', 'campaign:'.$id);

            return DB::table('marketing_campaigns')->find($id);
        });
    }

    public function transition(Request $r, int $id, string $action): object
    {
        $d = $r->validate(['version' => 'required|integer|min:1']);

        return DB::transaction(function () use ($r, $id, $action, $d) {
            $c = DB::table('marketing_campaigns')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            abort_unless($c->version === (int) $d['version'], 409, 'Campaign changed.');
            if ($action === 'publish') {
                abort_if(now()->gte($c->ends_at), 422, 'Campaign already expired.');
                if ($c->promotion_id) {
                    $p = DB::table('promotions')->find($c->promotion_id);
                    abort_unless($p && $p->approved_at !== null && in_array($p->status, ['scheduled', 'active'], true) && (! $p->currency || $p->currency === $c->currency), 422, 'Linked pricing promotion must be approved, scheduled/active and currency compatible.');
                }$status = 'published';
            } else {
                $status = 'paused';
            }DB::table('marketing_campaigns')->where('id', $id)->update(['status' => $status, 'published_by' => $action === 'publish' ? $r->user()->id : $c->published_by, 'version' => $c->version + 1, 'updated_at' => now()]);
            Audit::record('marketing.'.$action, 'campaign:'.$id);

            return DB::table('marketing_campaigns')->find($id);
        });
    }

    public function campaigns(string $market, string $channel, ?string $currency): array
    {
        return DB::table('marketing_campaigns')->where('status', 'published')->where('starts_at', '<=', now())->where('ends_at', '>', now())->whereIn('market', ['all', $market])->whereIn('channel', ['all', $channel])->where(fn ($q) => $q->whereNull('currency')->when($currency, fn ($q) => $q->orWhere('currency', $currency)))->orderBy('sort_order')->orderByDesc('id')->limit(30)->get(['id', 'headline', 'body', 'href', 'currency', 'promotion_id', 'ends_at'])->filter(function ($c) {
            if (! $c->promotion_id) {
                return true;
            }$p = DB::table('promotions')->find($c->promotion_id);

            return $p && $p->approved_at !== null && in_array($p->status, ['active', 'scheduled'], true) && now()->gte($p->starts_at) && now()->lt($p->ends_at);
        })->values()->all();
    }
}
