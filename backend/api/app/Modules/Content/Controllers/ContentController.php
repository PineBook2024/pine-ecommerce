<?php

namespace App\Modules\Content\Controllers;

use App\Http\Controllers\Controller;
use App\Http\Controllers\OperationsController;
use App\Modules\Content\Services\ContentService;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class ContentController extends Controller
{
    public function __construct(private ContentService $content) {}

    public function index(Request $r): array
    {
        $d = $r->validate(['q' => 'sometimes|nullable|string|max:100', 'page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('cms_pages')->when(! empty($d['q']), fn ($q) => $q->where('title', 'like', '%'.$d['q'].'%'))->orderByDesc('id')->paginate(20)];
    }

    public function show(int $id): array
    {
        return ['data' => ['page' => DB::table('cms_pages')->find($id) ?? abort(404), 'revisions' => DB::table('content_revisions')->where('page_id', $id)->orderByDesc('id')->limit(100)->get()]];
    }

    public function draft(Request $r, ?int $id = null): array
    {
        return ['data' => $this->content->draft($r, $id)];
    }

    public function publish(Request $r, int $id): array
    {
        return ['data' => $this->content->publish($r, $id)];
    }

    public function archive(Request $r, int $id): array
    {
        return ['data' => $this->content->archive($r, $id)];
    }

    public function legacy(Request $r): array
    {
        $r->validate(['status' => 'required|in:draft,published']);
        abort_if($r->input('status') === 'published' && ! $r->user()->can('cms.publish'), 403);
        $existing = DB::table('cms_pages')->where('slug', $r->input('slug'))->first();
        if ($existing) {
            $r->merge(['version' => $r->input('version', $existing->version)]);
        }$result = $this->content->draft($r, $existing?->id);
        if ($r->input('status') === 'published') {
            $r->merge(['version' => $result['page']->version]);
            $result = $this->content->publish($r, $result['revision']->id);
        }

        return ['data' => [...get_object_vars($result['page']), 'title' => $result['revision']->title, 'content' => $result['revision']->content]];
    }

    public function publicPage(string $slug): array
    {
        return ['data' => $this->content->page($slug)];
    }

    public function home(Request $r): array
    {
        $d = $r->validate(['market' => 'sometimes|in:US,CA', 'channel' => 'sometimes|in:web,mobile', 'currency' => 'sometimes|in:USD,CAD']);
        $legacy = app(OperationsController::class)->home()['data'];

        $legacy['banners'] = $legacy['banners']->filter(fn ($b) => preg_match('#^/(?!/)[a-zA-Z0-9/_-]*$#D', $b->href))->values();

        return ['data' => [...$legacy, 'campaigns' => $this->content->campaigns($d['market'] ?? 'US', $d['channel'] ?? 'web', $d['currency'] ?? null)]];
    }

    public function campaigns(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('marketing_campaigns')->orderByDesc('id')->paginate(20)];
    }

    public function campaign(Request $r, ?int $id = null): array
    {
        return ['data' => $this->content->campaign($r, $id)];
    }

    public function transition(Request $r, int $id, string $action): array
    {
        return ['data' => $this->content->transition($r, $id, $action)];
    }

    public function preferences(Request $r): array
    {
        if ($r->isMethod('PUT')) {
            $d = $r->validate(['opted_in' => 'required|boolean']);
            DB::table('marketing_preferences')->updateOrInsert(['user_id' => $r->user()->id], ['opted_in' => $d['opted_in'], 'consented_at' => $d['opted_in'] ? now() : null, 'withdrawn_at' => $d['opted_in'] ? null : now(), 'policy_version' => 'phase8-v1', 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('marketing.preference_changed', 'user:'.$r->user()->id, ['opted_in' => $d['opted_in']]);
        } $p = DB::table('marketing_preferences')->where('user_id', $r->user()->id)->first();

        return ['data' => ['opted_in' => (bool) ($p?->opted_in ?? false), 'policy_version' => $p?->policy_version ?? 'phase8-v1', 'delivery_status' => 'external_marketing_disabled']];
    }

    public function assets(Request $r, string $kind): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1']);
        $p = DB::table($kind === 'banners' ? 'banners' : 'featured_collections')->orderByDesc('id')->paginate(20);
        if ($kind === 'collections') {
            $p->setCollection($p->getCollection()->map(function ($c) {
                $c->book_ids = DB::table('collection_books')->where('collection_id', $c->id)->orderBy('sort_order')->pluck('book_id')->all();

                return $c;
            }));
        }

        return ['data' => $p];
    }

    public function asset(Request $r, string $kind, ?int $id = null): array
    {
        $table = $kind === 'banners' ? 'banners' : 'featured_collections';
        $rules = $kind === 'banners' ? ['title' => 'required|string|max:200', 'image_url' => 'required|url:https|max:500', 'href' => 'required|regex:#^/(?!/)[a-zA-Z0-9/_-]*$#', 'starts_at' => 'required|date', 'ends_at' => 'nullable|date|after:starts_at', 'status' => 'required|in:draft,published'] : ['slug' => 'required|alpha_dash|max:100', 'title' => 'required|string|max:200', 'description' => 'nullable|string|max:2000', 'published' => 'required|boolean', 'book_ids' => 'required|array|max:100', 'book_ids.*' => 'integer|distinct|exists:books,id'];
        $d = $r->validate([...$rules, 'version' => ($id ? 'required' : 'sometimes').'|integer|min:1']);
        $publishing = $kind === 'banners' ? $d['status'] === 'published' : $d['published'];
        abort_if($publishing && ! $r->user()->can('cms.publish'), 403);

        return DB::transaction(function () use ($d, $table, $id, $kind) {
            $books = $d['book_ids'] ?? [];
            unset($d['book_ids']);
            foreach (['starts_at', 'ends_at'] as $date) {
                if (! empty($d[$date])) {
                    $d[$date] = Carbon::parse($d[$date])->utc();
                }
            }if ($id) {
                $old = DB::table($table)->where('id', $id)->lockForUpdate()->first() ?? abort(404);
                abort_unless($old->version === (int) $d['version'], 409, 'Content changed.');
                $d['version'] = $old->version + 1;
                DB::table($table)->where('id', $id)->update($d);
            } else {
                $id = DB::table($table)->insertGetId($d);
            }if ($kind === 'collections') {
                DB::table('collection_books')->where('collection_id', $id)->delete();
                foreach ($books as $position => $book) {
                    DB::table('collection_books')->insert(['collection_id' => $id, 'book_id' => $book, 'sort_order' => $position]);
                }
            }Audit::record('content.asset_saved', $kind.':'.$id);

            return ['data' => DB::table($table)->find($id)];
        });
    }
}
