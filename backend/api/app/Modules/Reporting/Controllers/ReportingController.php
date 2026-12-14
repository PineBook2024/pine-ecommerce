<?php

namespace App\Modules\Reporting\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Reporting\Services\ReportingService;
use App\Shared\Audit;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportingController extends Controller
{
    public function show(Request $r, ReportingService $service): array
    {
        return ['data' => $service->report($r)];
    }

    public function export(Request $r, ReportingService $service): StreamedResponse
    {
        $report = $service->report($r);
        Audit::record('report.exported', 'seller:'.($report['seller_id'] ?? 'platform'), ['currency' => $report['currency'], 'from' => $report['from'], 'to' => $report['to']]);

        return response()->streamDownload(function () use ($report) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Dimension', 'Label', 'Units', 'Gross minor '.$report['currency'], 'Refund minor '.$report['currency'], 'Net retail minor '.$report['currency']], ',', '"', '');
            foreach (['daily', 'books', 'formats', 'sellers'] as $group) {
                foreach ($report[$group] as $row) {
                    $label = preg_match('/^\s*[=+@\-\t\r]/', $row['label']) ? "'".$row['label'] : $row['label'];
                    fputcsv($out, [$group, $label, $row['units'], $row['gross_minor'], $row['refund_minor'], $row['net_retail_minor']], ',', '"', '');
                }
            }fclose($out);
        }, 'sales-'.$report['currency'].'-'.$report['from'].'.csv', ['Content-Type' => 'text/csv', 'Cache-Control' => 'private, no-store']);
    }
}
