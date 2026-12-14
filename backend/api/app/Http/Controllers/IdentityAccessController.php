<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class IdentityAccessController extends Controller
{
    public function applications(Request $request): array
    {
        return ['data' => DB::table('seller_applications')->join('sellers', 'sellers.id', '=', 'seller_applications.seller_id')->where('applicant_user_id', $request->user()->id)->select('seller_applications.*', 'sellers.status as seller_status')->orderByDesc('seller_applications.id')->get()];
    }

    public function apply(Request $request): array
    {
        abort_unless($request->user()->status === 'active' && $request->user()->hasVerifiedEmail(), 403, 'Verify your email first.');
        $data = $request->validate(['proposed_name' => 'required|string|max:120', 'entity_type' => 'required|in:author,publisher', 'country' => 'required|in:US,CA', 'agreement_version' => 'required|in:development-v1']);

        return DB::transaction(function () use ($request, $data) {
            DB::table('users')->where('id', $request->user()->id)->lockForUpdate()->first();
            abort_if(DB::table('seller_applications')->where('applicant_user_id', $request->user()->id)->exists() || DB::table('sellers')->where('owner_user_id', $request->user()->id)->exists(), 409, 'An application already exists.');
            $seller = DB::table('sellers')->insertGetId(['owner_user_id' => $request->user()->id, 'display_name' => $data['proposed_name'], 'seller_type' => $data['entity_type'], 'legal_entity_type' => $data['entity_type'], 'country' => $data['country'], 'status' => 'pending', 'created_at' => now(), 'updated_at' => now()]);
            DB::table('seller_members')->insert(['seller_id' => $seller, 'user_id' => $request->user()->id, 'role' => 'owner', 'member_role' => 'owner', 'membership_status' => 'active', 'added_by' => $request->user()->id, 'created_at' => now(), 'updated_at' => now()]);
            $id = DB::table('seller_applications')->insertGetId(['seller_id' => $seller, 'applicant_user_id' => $request->user()->id, 'proposed_name' => $data['proposed_name'], 'entity_type' => $data['entity_type'], 'country' => $data['country'], 'status' => 'pending', 'review_status' => 'pending', 'rights_declaration' => 'Phase 2 identity application; commercial rights not reviewed.', 'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('seller_agreements')->insert(['seller_id' => $seller, 'version' => $data['agreement_version'], 'agreement_version' => $data['agreement_version'], 'accepted_by' => $request->user()->id, 'accepted_at' => now(), 'request_id' => $request->attributes->get('request_id'), 'created_at' => now(), 'updated_at' => now()]);
            Audit::record('seller.applied', 'seller:'.$seller);

            return ['data' => DB::table('seller_applications')->find($id)];
        });
    }

    public function context(Request $request): array
    {
        abort_unless($request->user()->status === 'active' && $request->user()->hasVerifiedEmail(), 403);
        $sellers = DB::table('sellers')->join('seller_members', 'sellers.id', '=', 'seller_members.seller_id')->where('seller_members.user_id', $request->user()->id)->where('seller_members.membership_status', 'active')->where('sellers.status', 'approved')->select('sellers.id', 'sellers.display_name', 'sellers.status', 'seller_members.membership_status')->selectRaw('COALESCE(seller_members.member_role, seller_members.role) as member_role')->orderBy('sellers.id')->get();
        abort_if($sellers->isEmpty(), 403, 'An approved seller membership is required.');

        return ['data' => $sellers];
    }

    public function select(Request $request): array
    {
        $data = $request->validate(['seller_id' => 'required|integer|min:1']);
        $sellers = $this->context($request)['data'];
        $seller = $sellers->firstWhere('id', $data['seller_id']) ?? abort(404);
        if ($request->hasSession()) {
            $request->session()->put('seller_id', $seller->id);
        }

        return ['data' => $seller, 'meta' => ['header' => 'X-Seller-ID']];
    }

    public function queue(Request $request): array
    {
        $data = $request->validate(['status' => 'sometimes|in:pending,approved,rejected,suspended', 'page' => 'sometimes|integer|min:1', 'per_page' => 'sometimes|integer|min:1|max:100']);
        $page = DB::table('seller_applications')->when(isset($data['status']), fn ($q) => $q->where('status', $data['status']))->orderBy('submitted_at')->orderBy('id')->paginate($data['per_page'] ?? 30);

        return ['data' => $page->items(), 'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()]];
    }

    public function approve(Request $request, int $id): array
    {
        return $this->decide($request, $id, 'approved');
    }

    public function reject(Request $request, int $id): array
    {
        $request->validate(['rejection_reason' => 'required|string|min:10|max:2000']);

        return $this->decide($request, $id, 'rejected');
    }

    private function decide(Request $request, int $id, string $status): array
    {
        return DB::transaction(function () use ($request, $id, $status) {
            $application = DB::table('seller_applications')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            $seller = DB::table('sellers')->where('id', $application->seller_id)->lockForUpdate()->first() ?? abort(404);
            if ($application->status === $status) {
                return ['data' => $application, 'meta' => ['idempotent' => true]];
            }
            abort_unless($application->status === 'pending', 409, 'Application has already been decided.');
            $reason = $status === 'rejected' ? $request->rejection_reason : null;
            DB::table('seller_applications')->where('id', $id)->update(['status' => $status, 'review_status' => $status, 'decision_at' => now(), 'decision_by' => $request->user()->id, 'reviewed_by' => $request->user()->id, 'rejection_reason' => $reason, 'feedback' => $reason, 'updated_at' => now()]);
            DB::table('sellers')->where('id', $seller->id)->update(['status' => $status, 'approved_at' => $status === 'approved' ? now() : null, 'updated_at' => now()]);
            if ($status === 'approved') {
                User::findOrFail($seller->owner_user_id)->assignRole('seller_owner');
                Audit::record('identity.role_granted', 'user:'.$seller->owner_user_id, ['role' => 'seller_owner']);
            }
            Audit::record('seller.'.$status, 'seller:'.$seller->id, ['application_id' => $id]);

            return ['data' => DB::table('seller_applications')->find($id)];
        });
    }

    public function suspend(Request $request, int $id): array
    {
        abort_unless($request->user()->hasRole('super_admin'), 403);
        $request->validate(['reason' => 'required|string|min:10|max:2000']);

        return DB::transaction(function () use ($id) {
            $seller = DB::table('sellers')->where('id', $id)->lockForUpdate()->first() ?? abort(404);
            if ($seller->status !== 'suspended') {
                abort_unless($seller->status === 'approved', 409);
                DB::table('sellers')->where('id', $id)->update(['status' => 'suspended', 'suspended_at' => now(), 'updated_at' => now()]);
                Audit::record('seller.suspended', 'seller:'.$id);
            }

            return ['data' => DB::table('sellers')->find($id)];
        });
    }
}
