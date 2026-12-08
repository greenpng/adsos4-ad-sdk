<?php
/**
 * AdsOS 4.0 Discuz! X3.5 Publisher Plugin (MIT License).
 */
declare(strict_types=1);

if (!defined('IN_DISCUZ')) {
    exit('Access Denied');
}

class plugin_adsos4_publisher
{
    public const LICENSE = 'MIT';

    public static function getSettings(): array
    {
        global $_G;
        $vars = $_G['cache']['plugin']['adsos4_publisher'] ?? [];
        $defaultZone = (string) ($vars['default_zone_id'] ?? ($vars['zone_id'] ?? ''));
        $cmpEnabled = isset($vars['cmp_enabled']) ? ((string) $vars['cmp_enabled'] !== '0') : true;
        $antiAdblock = isset($vars['anti_adblock_proxy']) ? ((string) $vars['anti_adblock_proxy'] !== '0') : true;
        return [
            'brand_id'             => (string) ($vars['brand_id'] ?? 'br_default'),
            'site_id'              => (string) ($vars['site_id'] ?? ''),
            'default_zone_id'      => $defaultZone,
            'display_origin'       => rtrim((string) ($vars['display_origin'] ?? ''), '/'),
            'publisher_api_origin' => rtrim((string) ($vars['publisher_api_origin'] ?? ''), '/'),
            'locale'               => (string) ($vars['locale'] ?? 'auto'),
            'cmp_enabled'          => $cmpEnabled,
            'cmp_mode'             => $cmpEnabled ? (string) ($vars['cmp_mode'] ?? 'auto') : 'off',
            'anti_adblock_proxy'   => $antiAdblock,
        ];
    }

    public function global_header(): string
    {
        $cfg = self::getSettings();
        if ($cfg['display_origin'] === '' || $cfg['default_zone_id'] === '') {
            return '';
        }
        return sprintf(
            '<script async src="%s/sdk/adsos4-universal.js" data-brand="%s" data-site="%s" data-zone="%s" data-cmp="%s" data-locale="%s"></script>',
            htmlspecialchars($cfg['display_origin'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['brand_id'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['site_id'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['default_zone_id'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['cmp_mode'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['locale'], ENT_QUOTES, 'UTF-8')
        );
    }

    public static function syncAdsTxt(): string
    {
        $cfg = self::getSettings();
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
                'X-AdsOS-Brand-ID: ' . ($cfg['brand_id'] !== '' ? $cfg['brand_id'] : 'br_default'),
            ],
        ]);
        $resp = (string) curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return $code === 200 ? $resp : '';
    }

    public static function strictProxy(string $origin, string $brandId, string $method, string $path, string $body = ''): array
    {
        $allowed = ['/sdk/adsos.js', '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos4-universal.js', '/v1/ad/request', '/v1/events/batch'];
        $clean = '/' . ltrim((string) strtok($path, '?'), '/');
        if (!in_array($clean, $allowed, true) || $origin === '') {
            return ['status' => 403, 'body' => '{"ok":false,"error":"forbidden_proxy_path"}'];
        }
        $ch = curl_init(rtrim($origin, '/') . $clean);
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
}
