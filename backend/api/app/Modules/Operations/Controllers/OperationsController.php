<?php

namespace App\Modules\Operations\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Operations\Services\ReadinessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

class OperationsController extends Controller
{
    public function ready(ReadinessService $s): JsonResponse
    {
        $ready = ! in_array(false, $s->dependencies(), true);

        return response()->json(['data' => ['ready' => $ready]], $ready ? 200 : 503);
    }

    public function overview(ReadinessService $s): array
    {
        return ['data' => ['assessment' => $s->assessment(), 'metrics' => $s->metrics()]];
    }

    public function audit(Request $r): array
    {
        $d = $r->validate(['action' => 'sometimes|nullable|string|max:100', 'request_id' => 'sometimes|nullable|uuid', 'page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('audit_events')->when(! empty($d['action']), fn ($q) => $q->where('action', $d['action']))->when(! empty($d['request_id']), fn ($q) => $q->where('request_id', $d['request_id']))->orderByDesc('id')->paginate(30, ['id', 'actor_id', 'action', 'target', 'metadata', 'request_id', 'created_at'])];
    }

    public function events(Request $r): array
    {
        $r->validate(['page' => 'sometimes|integer|min:1']);

        return ['data' => DB::table('operational_events')->orderByDesc('id')->paginate(30)];
    }

    public function metrics(ReadinessService $s): Response
    {
        $text = '';
        foreach ($s->metrics() as $name => $value) {
            $text .= '# TYPE marketplace_'.$name." gauge\nmarketplace_".$name.' '.$value."\n";
        }

        return response($text, 200, ['Content-Type' => 'text/plain; version=0.0.4', 'Cache-Control' => 'private, no-store']);
    }
}
