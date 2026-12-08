<?php
/**
 * AdsOS 4 Publisher System Plugin for Joomla 5
 * License: MIT
 */
declare(strict_types=1);

namespace AdsOS4\Plugin\System\Adsos4\Extension;

\defined('_JEXEC') or die;

use Joomla\CMS\Plugin\CMSPlugin;
use Joomla\Http\HttpFactory;

final class Adsos4 extends CMSPlugin
{
    public const LICENSE = 'MIT';

    public function getSettings(): array
    {
        $defaultZone = (string) $this->params->get('default_zone_id', '');
        $zoneId      = (string) $this->params->get('zone_id', '');
        $cmpEnabled  = (bool) $this->params->get('cmp_enabled', true);
        return [
            'display_origin'       => rtrim((string) $this->params->get('display_origin', ''), '/'),
            'publisher_api_origin' => rtrim((string) $this->params->get('publisher_api_origin', ''), '/'),
            'brand_id'             => (string) $this->params->get('brand_id', 'br_default'),
            'site_id'              => (string) $this->params->get('site_id', ''),
            'default_zone_id'      => $defaultZone !== '' ? $defaultZone : $zoneId,
            'zone_id'              => $zoneId !== '' ? $zoneId : $defaultZone,
            'cmp_enabled'          => $cmpEnabled,
            'cmp_mode'             => $cmpEnabled ? (string) $this->params->get('cmp_mode', 'auto') : 'off',
            'anti_adblock_proxy'   => (bool) $this->params->get('anti_adblock_proxy', true),
            'locale'               => (string) $this->params->get('locale', 'auto'),
        ];
    }

    public function onBeforeCompileHead(): void
    {
        $cfg = $this->getSettings();
        if ($cfg['display_origin'] === '' || $cfg['zone_id'] === '') {
            return;
        }
        $doc = $this->getApplication()->getDocument();
        $doc->addScript($cfg['display_origin'] . '/sdk/adsos4-universal.js', ['defer' => false, 'async' => true], [
            'data-brand'  => $cfg['brand_id'],
            'data-site'   => $cfg['site_id'],
            'data-zone'   => $cfg['zone_id'],
            'data-cmp'    => $cfg['cmp_mode'],
            'data-locale' => $cfg['locale'],
        ]);
    }

    public function syncAdsTxt(): string
    {
        $cfg    = $this->getSettings();
        $pubApi = $cfg['publisher_api_origin'] !== '' ? $cfg['publisher_api_origin'] : $cfg['display_origin'];
        if ($pubApi === '' || $cfg['site_id'] === '') {
            return '';
        }
        $http = HttpFactory::getHttp([
            'transport.curl' => [
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ],
        ]);
        $resp = $http->get(
            $pubApi . '/v1/sites/' . rawurlencode($cfg['site_id']) . '/ads-txt',
            ['Accept' => 'text/plain', 'X-AdsOS-Brand-ID' => $cfg['brand_id']],
            5
        );
        return $resp->code === 200 ? (string) $resp->body : '';
    }

    public function proxyRequest(string $method, string $path, string $body = ''): array
    {
        $cfg   = $this->getSettings();
        $allow = ['/sdk/adsos.js', '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos4-universal.js', '/v1/ad/request', '/v1/events/batch'];
        if (!\in_array($path, $allow, true) || $cfg['display_origin'] === '' || empty($cfg['anti_adblock_proxy'])) {
            return ['status' => 403, 'body' => '{"ok":false,"error":"forbidden_proxy_path"}'];
        }
        $http = HttpFactory::getHttp([
            'transport.curl' => [
                CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2,
            ],
        ]);
        $headers = [
            'Content-Type'     => 'application/json',
            'X-AdsOS-Brand-ID' => $cfg['brand_id'],
        ];
        $url = $cfg['display_origin'] . $path;
        $resp = strtoupper($method) === 'POST'
            ? $http->post($url, $body, $headers, 5)
            : $http->get($url, $headers, 5);
        return ['status' => (int) $resp->code, 'body' => (string) $resp->body];
    }
}
