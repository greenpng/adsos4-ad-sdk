<?php
/**
 * AdsOS 4.0 Publisher Plugin for Typecho
 *
 * @package AdsOS4Publisher
 * @author AdsOS Operations
 * @version 4.10.0
 * @license MIT
 * @link https://adsos.example/plugins/typecho
 */
declare(strict_types=1);

namespace TypechoPlugin\Adsos4Publisher;

if (!defined('__TYPECHO_ROOT_DIR__')) {
    exit;
}

use Typecho\Plugin\PluginInterface;
use Typecho\Widget\Helper\Form;
use Typecho\Widget\Helper\Form\Element\Radio;
use Typecho\Widget\Helper\Form\Element\Text;
use Widget\Options;

class Plugin implements PluginInterface
{
    public const LICENSE = 'MIT';

    public static function activate(): void
    {
        \Typecho\Plugin::factory('Widget_Archive')->header = [__CLASS__, 'renderHeader'];
        \Helper::addRoute('adsos4_ads_txt', '/ads.txt', Action::class, 'adsTxt');
        \Helper::addRoute('adsos4_proxy', '/adsos4/proxy', Action::class, 'proxy');
    }

    public static function deactivate(): void
    {
        \Helper::removeRoute('adsos4_ads_txt');
        \Helper::removeRoute('adsos4_proxy');
    }

    public static function config(Form $form): void
    {
        $form->addInput(new Text('displayOrigin', null, '', _t('Display Origin URL')));
        $form->addInput(new Text('publisherApiOrigin', null, '', _t('Publisher API Origin URL')));
        $form->addInput(new Text('brandId', null, 'br_default', _t('Brand ID')));
        $form->addInput(new Text('siteId', null, '', _t('Site ID')));
        $form->addInput(new Text('defaultZoneId', null, '', _t('Default Zone ID')));
        $form->addInput(new Text('zoneId', null, '', _t('Zone ID')));
        $form->addInput(new Text('locale', null, 'auto', _t('Locale')));
        $form->addInput(new Radio('cmpEnabled', ['1' => _t('Enabled'), '0' => _t('Disabled')], '1', _t('CMP Enabled')));
        $form->addInput(new Radio('antiAdblockProxy', ['1' => _t('Enabled'), '0' => _t('Disabled')], '1', _t('Anti-Adblock First-Party Proxy')));
    }

    public static function personalConfig(Form $form): void
    {
    }

    public static function getSettings(): array
    {
        $cfg = Options::alloc()->plugin('Adsos4Publisher');
        $defaultZone = (string) ($cfg->defaultZoneId ?? ($cfg->zoneId ?? ''));
        $cmpEnabled = isset($cfg->cmpEnabled) ? ((string) $cfg->cmpEnabled !== '0') : true;
        $antiAdblock = isset($cfg->antiAdblockProxy) ? ((string) $cfg->antiAdblockProxy !== '0') : true;
        return [
            'brand_id'             => (string) ($cfg->brandId ?: 'br_default'),
            'site_id'              => (string) ($cfg->siteId ?? ''),
            'default_zone_id'      => $defaultZone,
            'display_origin'       => rtrim((string) ($cfg->displayOrigin ?? ''), '/'),
            'publisher_api_origin' => rtrim((string) ($cfg->publisherApiOrigin ?? ''), '/'),
            'locale'               => (string) ($cfg->locale ?: 'auto'),
            'cmp_enabled'          => $cmpEnabled,
            'cmp_mode'             => $cmpEnabled ? 'auto' : 'off',
            'anti_adblock_proxy'   => $antiAdblock,
        ];
    }

    public static function renderHeader(): void
    {
        $cfg = self::getSettings();
        $origin = $cfg['display_origin'];
        $zoneId = $cfg['default_zone_id'];
        if ($origin === '' || $zoneId === '') {
            return;
        }
        printf(
            '<script async src="%s/sdk/adsos4-universal.js" data-brand="%s" data-site="%s" data-zone="%s" data-cmp="%s" data-locale="%s"></script>' . "\n",
            htmlspecialchars($origin, ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['brand_id'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($cfg['site_id'], ENT_QUOTES, 'UTF-8'),
            htmlspecialchars($zoneId, ENT_QUOTES, 'UTF-8'),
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
                'X-AdsOS-Brand-ID: ' . $cfg['brand_id'],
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
