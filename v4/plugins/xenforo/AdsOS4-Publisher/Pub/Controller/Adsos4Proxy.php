<?php
/**
 * AdsOS 4.0 XenForo 2.x Proxy & /ads.txt Controller (MIT License).
 */
declare(strict_types=1);

namespace AdsOS4\Publisher\Pub\Controller;

use XF\Pub\Controller\AbstractController;

class Adsos4Proxy extends AbstractController
{
    public const LICENSE = 'MIT';

    public static function getSettings(): array
    {
        $opts = \XF::options();
        return [
            'brand_id'             => (string) ($opts->adsos4_brand_id ?? 'br_default'),
            'site_id'              => (string) ($opts->adsos4_site_id ?? ''),
            'default_zone_id'      => (string) ($opts->adsos4_default_zone_id ?? ($opts->adsos4_zone_id ?? '')),
            'display_origin'       => rtrim((string) ($opts->adsos4_display_origin ?? ''), '/'),
            'publisher_api_origin' => rtrim((string) ($opts->adsos4_publisher_api_origin ?? ''), '/'),
            'locale'               => (string) ($opts->adsos4_locale ?? 'auto'),
            'cmp_enabled'          => (bool) ($opts->adsos4_cmp_enabled ?? true),
            'anti_adblock_proxy'   => (bool) ($opts->adsos4_anti_adblock_proxy ?? true),
        ];
    }

    public function actionProxy()
    {
        $cfg = self::getSettings();
        $path = '/' . ltrim((string) $this->filter('path', 'str'), '/');
        $allowed = ['/sdk/adsos.js', '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos4-universal.js', '/v1/ad/request', '/v1/events/batch'];
        if (empty($cfg['anti_adblock_proxy']) || $cfg['display_origin'] === '' || !\in_array($path, $allowed, true)) {
            return $this->error('forbidden_proxy_path', 403);
        }
        $client = \XF::app()->http()->client();
        $resp = $client->request($this->request->getRequestMethod(), $cfg['display_origin'] . $path, [
            'verify' => true,
            'timeout' => 5.0,
            'headers' => [
                'Content-Type' => 'application/json',
                'X-AdsOS-Brand-ID' => $cfg['brand_id'] !== '' ? $cfg['brand_id'] : 'br_default',
            ],
            'body' => $this->request->getInputRaw(),
        ]);
        return $this->view('', '', ['body' => (string) $resp->getBody(), 'status' => $resp->getStatusCode()]);
    }

    public function actionAdsTxt()
    {
        $cfg = self::getSettings();
        $pubApi = $cfg['publisher_api_origin'] !== '' ? $cfg['publisher_api_origin'] : $cfg['display_origin'];
        if ($pubApi === '' || $cfg['site_id'] === '') {
            return $this->message('');
        }
        $resp = \XF::app()->http()->client()->get($pubApi . '/v1/sites/' . rawurlencode($cfg['site_id']) . '/ads-txt', [
            'verify' => true,
            'timeout' => 5.0,
            'headers' => [
                'Accept' => 'text/plain',
                'X-AdsOS-Brand-ID' => $cfg['brand_id'] !== '' ? $cfg['brand_id'] : 'br_default',
            ],
        ]);
        return $this->message((string) $resp->getBody());
    }
}
