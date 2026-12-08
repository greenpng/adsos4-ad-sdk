<?php
/**
 * Strict-TLS First-Party Proxy & /ads.txt Controller for Drupal (MIT License).
 */
declare(strict_types=1);

namespace Drupal\adsos4_publisher\Controller;

use Drupal\Core\Controller\ControllerBase;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;

class Adsos4ProxyController extends ControllerBase {
  public const LICENSE = 'MIT';

  public function proxy(Request $request, string $path): Response {
    $cfg = $this->config('adsos4_publisher.settings');
    $origin = rtrim((string) $cfg->get('display_origin'), '/');
    $brandId = (string) ($cfg->get('brand_id') ?: 'br_default');
    $antiAdblock = $cfg->get('anti_adblock_proxy') !== NULL ? (bool) $cfg->get('anti_adblock_proxy') : TRUE;
    $norm = '/' . ltrim($path, '/');
    $allowed = ['/sdk/adsos.js', '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos4-universal.js', '/v1/ad/request', '/v1/events/batch'];
    if (!$antiAdblock || $origin === '' || !\in_array($norm, $allowed, TRUE)) {
      return new Response('{"ok":false,"error":"forbidden_proxy_path"}', 403, ['Content-Type' => 'application/json']);
    }
    $client = \Drupal::httpClient();
    $resp = $client->request($request->getMethod(), $origin . $norm, [
      'verify' => TRUE,
      'timeout' => 5.0,
      'headers' => [
        'Content-Type' => 'application/json',
        'X-AdsOS-Brand-ID' => $brandId,
      ],
      'body' => (string) $request->getContent(),
    ]);
    return new Response((string) $resp->getBody(), $resp->getStatusCode());
  }

  public function adsTxt(): Response {
    $cfg = $this->config('adsos4_publisher.settings');
    $pubApi = rtrim((string) ($cfg->get('publisher_api_origin') ?: $cfg->get('display_origin')), '/');
    $siteId = (string) $cfg->get('site_id');
    $brandId = (string) ($cfg->get('brand_id') ?: 'br_default');
    if ($pubApi === '' || $siteId === '') {
      return new Response('', 200, ['Content-Type' => 'text/plain; charset=utf-8']);
    }
    $resp = \Drupal::httpClient()->request('GET', $pubApi . '/v1/sites/' . rawurlencode($siteId) . '/ads-txt', [
      'verify' => TRUE,
      'timeout' => 5.0,
      'headers' => ['Accept' => 'text/plain', 'X-AdsOS-Brand-ID' => $brandId],
    ]);
    return new Response((string) $resp->getBody(), $resp->getStatusCode(), ['Content-Type' => 'text/plain; charset=utf-8']);
  }
}
