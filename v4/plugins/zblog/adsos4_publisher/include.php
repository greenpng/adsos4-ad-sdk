<?php
/**
 * AdsOS 4.0 Z-BlogPHP Plugin Core (MIT License).
 */
declare(strict_types=1);

const ADSOS4_ZBLOG_LICENSE = 'MIT';

function ActivePlugin_adsos4_publisher(): void
{
    Add_Filter_Plugin('Filter_Plugin_Zbp_MakeTemplatetags', 'adsos4_zblog_head_hook');
}

function adsos4_zblog_get_settings(): array
{
    global $zbp;
    $cfg = $zbp->Config('adsos4_publisher');
    $defaultZone = (string) ($cfg->default_zone_id ?: $cfg->zone_id ?: '');
    $cmpEnabled = $cfg->HasKey('cmp_enabled') ? (bool) $cfg->cmp_enabled : true;
    $antiAdblock = $cfg->HasKey('anti_adblock_proxy') ? (bool) $cfg->anti_adblock_proxy : true;
    return [
        'brand_id'             => (string) ($cfg->brand_id ?: 'br_default'),
        'site_id'              => (string) ($cfg->site_id ?: ''),
        'default_zone_id'      => $defaultZone,
        'display_origin'       => rtrim((string) ($cfg->display_origin ?: ''), '/'),
        'publisher_api_origin' => rtrim((string) ($cfg->publisher_api_origin ?: ''), '/'),
        'locale'               => (string) ($cfg->locale ?: 'auto'),
        'cmp_enabled'          => $cmpEnabled,
        'cmp_mode'             => $cmpEnabled ? (string) ($cfg->cmp_mode ?: 'auto') : 'off',
        'anti_adblock_proxy'   => $antiAdblock,
    ];
}

function adsos4_zblog_head_hook(array &$templatetags): void
{
    $cfg = adsos4_zblog_get_settings();
    if ($cfg['display_origin'] === '' || $cfg['default_zone_id'] === '') {
        return;
    }
    $script = sprintf(
        '<script async src="%s/sdk/adsos4-universal.js" data-brand="%s" data-site="%s" data-zone="%s" data-cmp="%s" data-locale="%s"></script>',
        htmlspecialchars($cfg['display_origin'], ENT_QUOTES, 'UTF-8'),
        htmlspecialchars($cfg['brand_id'], ENT_QUOTES, 'UTF-8'),
        htmlspecialchars($cfg['site_id'], ENT_QUOTES, 'UTF-8'),
        htmlspecialchars($cfg['default_zone_id'], ENT_QUOTES, 'UTF-8'),
        htmlspecialchars($cfg['cmp_mode'], ENT_QUOTES, 'UTF-8'),
        htmlspecialchars($cfg['locale'], ENT_QUOTES, 'UTF-8')
    );
    $templatetags['header'] = ($templatetags['header'] ?? '') . "\n" . $script;
}

function adsos4_zblog_sync_ads_txt(): string
{
    $cfg = adsos4_zblog_get_settings();
    $pubApi = $cfg['publisher_api_origin'] !== '' ? $cfg['publisher_api_origin'] : $cfg['display_origin'];
    if ($pubApi === '' || $cfg['site_id'] === '') {
        return '';
    }
    $ch = curl_init($pubApi . '/v1/sites/' . rawurlencode($cfg['site_id']) . '/ads-txt');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_HTTPHEADER => [
            'Accept: text/plain',
            'X-AdsOS-Brand-ID: ' . $cfg['brand_id'],
        ],
    ]);
    $resp = (string) curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $code === 200 ? $resp : '';
}

function adsos4_zblog_strict_proxy(string $displayOrigin, string $brandId, string $method, string $path, string $body = ''): array
{
    $allowed = ['/sdk/adsos.js', '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos4-universal.js', '/v1/ad/request', '/v1/events/batch'];
    $clean = '/' . ltrim((string) strtok($path, '?'), '/');
    if (!in_array($clean, $allowed, true) || $displayOrigin === '') {
        return ['status' => 403, 'body' => '{"ok":false,"error":"forbidden_proxy_path"}'];
    }
    $ch = curl_init(rtrim($displayOrigin, '/') . $clean);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'X-AdsOS-Brand-ID: ' . ($brandId !== '' ? $brandId : 'br_default'),
        ],
    ]);
    if (strtoupper($method) === 'POST') {
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    }
    $resp = (string) curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return ['status' => $code > 0 ? $code : 200, 'body' => $resp];
}
