/* AdsOS 4 Shopify Theme App Extension Embed Script — MIT License */
(function (root) {
  'use strict';

  function loadScript(src, onload) {
    if (typeof document === 'undefined' || !src) return;
    var s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = onload;
    document.head.appendChild(s);
  }

  function extractShopifyContext() {
    var analytics = root.ShopifyAnalytics && root.ShopifyAnalytics.meta ? root.ShopifyAnalytics.meta : {};
    var product = analytics.product || {};
    var page = analytics.page || {};
    var sku = '';
    if (Array.isArray(product.variants) && product.variants.length > 0) {
      sku = String(product.variants[0].sku || product.variants[0].id || '');
    } else if (product.id) {
      sku = String(product.id);
    }
    return {
      shopDomain: root.Shopify && root.Shopify.shop ? String(root.Shopify.shop) : (typeof location !== 'undefined' ? location.hostname : ''),
      currency: root.Shopify && root.Shopify.currency && root.Shopify.currency.active ? String(root.Shopify.currency.active) : 'USD',
      locale: root.Shopify && root.Shopify.locale ? String(root.Shopify.locale) : 'auto',
      pageType: page.pageType || 'page',
      productId: product.id ? String(product.id) : '',
      sku: sku,
      visitorId: root.AdsOS && root.AdsOS.visitorId ? String(root.AdsOS.visitorId) : '',
    };
  }

  function normalizeConfig(config) {
    var cfg = config || (root.__ADSOS4_SHOPIFY_CONFIG__ || {});
    var ctx = extractShopifyContext();
    var displayOrigin = String(cfg.display_origin || cfg.displayOrigin || cfg.endpoint || '').replace(/\/$/, '');
    var publisherApiOrigin = String(cfg.publisher_api_origin || cfg.publisherApiOrigin || displayOrigin).replace(/\/$/, '');
    var brandId = String(cfg.brand_id || cfg.brandId || 'br_default');
    var siteId = String(cfg.site_id || cfg.siteId || ctx.shopDomain || '');
    var defaultZoneId = String(cfg.default_zone_id || cfg.defaultZoneId || cfg.zoneId || '');
    var zoneId = String(cfg.zoneId || defaultZoneId);
    var locale = String(cfg.locale || ctx.locale || 'auto');
    var cmpEnabled = cfg.cmp_enabled !== undefined ? Boolean(cfg.cmp_enabled) : (cfg.cmpEnabled !== undefined ? Boolean(cfg.cmpEnabled) : cfg.cmpMode !== 'off');
    var cmpMode = cmpEnabled ? String(cfg.cmpMode || 'auto') : 'off';
    var antiAdblockProxy = cfg.anti_adblock_proxy !== undefined ? Boolean(cfg.anti_adblock_proxy) : Boolean(cfg.antiAdblockProxy);
    return {
      ctx: ctx,
      displayOrigin: displayOrigin,
      publisherApiOrigin: publisherApiOrigin,
      brandId: brandId,
      siteId: siteId,
      defaultZoneId: defaultZoneId,
      zoneId: zoneId,
      locale: locale,
      cmpEnabled: cmpEnabled,
      cmpMode: cmpMode,
      antiAdblockProxy: antiAdblockProxy,
      slot: cfg.slot,
      proxyBase: antiAdblockProxy ? String(cfg.proxyBase || '/apps/adsos4').replace(/\/$/, '') : displayOrigin
    };
  }

  function syncAdsTxt(config, fetchImpl) {
    var norm = normalizeConfig(config);
    var fn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fn || !norm.publisherApiOrigin || !norm.siteId) {
      return Promise.resolve('');
    }
    var url = norm.publisherApiOrigin + '/v1/sites/' + encodeURIComponent(norm.siteId) + '/ads-txt';
    return fn(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/plain',
        'X-AdsOS-Brand-ID': norm.brandId
      }
    }).then(function (resp) {
      if (!resp || !resp.ok) return '';
      return resp.text();
    });
  }

  function bootShopifyEmbed(config) {
    var norm = normalizeConfig(config);
    var endpoint = norm.displayOrigin;
    if (!endpoint) return;
    var sdkBase = norm.antiAdblockProxy && norm.proxyBase ? norm.proxyBase : endpoint;

    if (norm.cmpEnabled && norm.cmpMode !== 'off') {
      loadScript(sdkBase + '/sdk/adsos-cmp.js', function () {
        if (root.AdsosCMP) {
          root.AdsosCMP.init({ locale: norm.locale, autoOpen: norm.cmpMode === 'modal' });
        }
      });
    }

    loadScript(sdkBase + '/sdk/adsos-rt.js', function () {
      if (!root.AdsOSRT) return;
      var px = root.AdsOSRT.init({
        endpoint: sdkBase,
        brandId: norm.brandId,
        autoPageView: true,
      });
      if (norm.ctx.sku && (norm.ctx.pageType === 'product' || norm.ctx.productId)) {
        void px.trackProductView(norm.ctx.sku, { currency: norm.ctx.currency });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('submit', function (ev) {
          var form = ev.target;
          if (!form || !form.getAttribute) return;
          var action = String(form.getAttribute('action') || '');
          if (action.indexOf('/cart/add') !== -1) {
            void px.trackAddToCart(norm.ctx.sku || norm.ctx.productId || 'cart_item', { currency: norm.ctx.currency, beacon: true });
          }
        });
      }
    });

    if (norm.zoneId) {
      loadScript(sdkBase + '/sdk/adsos.js', function () {
        if (root.AdsOS && typeof root.AdsOS.init === 'function') {
          void root.AdsOS.init({
            endpoint: sdkBase,
            brandId: norm.brandId,
            publisherApiOrigin: norm.publisherApiOrigin,
            zoneId: norm.zoneId,
            siteId: norm.siteId,
            locale: norm.locale,
            slot: norm.slot || '[data-zone="' + norm.zoneId + '"],[data-adsos-zone="' + norm.zoneId + '"]',
            consent: root.AdsosCMP ? root.AdsosCMP.getConsent() : undefined
          });
        }
      });
    }
  }

  root.AdsOS4Shopify = {
    boot: bootShopifyEmbed,
    normalizeConfig: normalizeConfig,
    syncAdsTxt: syncAdsTxt,
    extractShopifyContext: extractShopifyContext,
  };

  if (root.__ADSOS4_SHOPIFY_CONFIG__) {
    if (typeof document !== 'undefined' && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { bootShopifyEmbed(); });
    } else {
      bootShopifyEmbed();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
