<?php
/**
 * AdsOS 4.0 Z-BlogPHP Settings Entry & /ads.txt Sync (MIT License).
 */
declare(strict_types=1);

require_once __DIR__ . '/include.php';

if (isset($_GET['adsos_ads_txt']) && $_GET['adsos_ads_txt'] === '1') {
    header('Content-Type: text/plain; charset=utf-8');
    echo adsos4_zblog_sync_ads_txt();
    exit;
}

if (isset($_GET['adsos_proxy']) && $_GET['adsos_proxy'] === '1') {
    $cfg = adsos4_zblog_get_settings();
    if (empty($cfg['anti_adblock_proxy'])) {
        http_response_code(403);
        header('Content-Type: application/json');
        echo '{"ok":false,"error":"proxy_disabled"}';
        exit;
    }
    $path = (string) ($_GET['path'] ?? '');
    $method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
    $raw = $method === 'POST' ? (string) file_get_contents('php://input') : '';
    $out = adsos4_zblog_strict_proxy($cfg['display_origin'], $cfg['brand_id'], $method, $path, $raw);
    http_response_code((int) $out['status']);
    header('Content-Type: ' . (str_ends_with($path, '.js') ? 'application/javascript; charset=utf-8' : 'application/json'));
    echo $out['body'];
    exit;
}
