/* AdsOS 4 Shopify Theme App Extension Embed Script — MIT License */
(function (root) {
  'use strict';

  var ALLOWED_PROXY_PATHS = [
    '/v1/ad/request', '/v1/ad/url', '/v1/bid', '/v1/events', '/v1/events/batch',
    '/v1/imp', '/v1/view', '/v1/click', '/v1/track/click', '/v1/sdk/config',
    '/sdk/adsos.js', '/sdk/adsos-vast.js', '/sdk/adsos4-universal.js',
    '/sdk/adsos-rt.js', '/sdk/adsos-cmp.js', '/sdk/adsos-verify-wrapper.js',
    '/v1/vast', '/v1/ad/vast', '/v1/reservations/release', '/v1/verification/events',
    '/v1/spc', '/v1/why-this-ad', '/v1/public/ad-feedback', '/v1/public/cmp/receipt'
  ];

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
    var brandId = String(cfg.brand_id || cfg.brandId || '');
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
      format: String(cfg.format || 'banner'),
      sandbox: cfg.sandbox !== undefined ? Boolean(cfg.sandbox) : true,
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
    var headers = { 'Accept': 'text/plain' };
    if (norm.brandId) headers['X-AdsOS-Brand-ID'] = norm.brandId;
    return fn(url, {
      method: 'GET',
      headers: headers
    }).then(function (resp) {
      if (!resp || !resp.ok) return '';
      return resp.text();
    });
  }

  function reportAdFeedback(config, feedback, fetchImpl) {
    var norm = normalizeConfig(config);
    var fn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var base = norm.antiAdblockProxy && norm.proxyBase ? norm.proxyBase : norm.displayOrigin;
    if (!fn || !base) return Promise.resolve({ ok: false });
    var fb = feedback || {};
    var headers = { 'Content-Type': 'application/json' };
    if (norm.brandId) headers['X-AdsOS-Brand-ID'] = norm.brandId;
    var body = Object.assign({}, fb, {
      site_id: fb.site_id || norm.siteId,
      zone_id: fb.zone_id || norm.zoneId,
      action: fb.action || 'report',
      reason_code: fb.reason_code || 'other'
    });
    if (norm.brandId && !body.brand_id) body.brand_id = norm.brandId;
    return fn(base + '/v1/public/ad-feedback', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    }).then(function (r) { return r.json ? r.json() : { ok: Boolean(r && r.ok) }; });
  }

  function submitCmpReceipt(config, receipt, fetchImpl) {
    var norm = normalizeConfig(config);
    var fn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var base = norm.antiAdblockProxy && norm.proxyBase ? norm.proxyBase : norm.displayOrigin;
    if (!fn || !base) return Promise.resolve({ ok: false });
    var rc = receipt || {};
    var headers = { 'Content-Type': 'application/json' };
    if (norm.brandId) headers['X-AdsOS-Brand-ID'] = norm.brandId;
    var body = Object.assign({}, rc, { site_id: rc.site_id || norm.siteId });
    if (norm.brandId && !body.brand_id) body.brand_id = norm.brandId;
    return fn(base + '/v1/public/cmp/receipt', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(body)
    }).then(function (r) { return r.json ? r.json() : { ok: Boolean(r && r.ok) }; });
  }

  function initZones(norm, sdkBase) {
    if (!root.AdsOS || typeof root.AdsOS.init !== 'function') return;
    var consent = root.AdsosCMP ? root.AdsosCMP.getConsent() : undefined;
    var zoneNodes = typeof document !== 'undefined' && typeof document.querySelectorAll === 'function'
      ? document.querySelectorAll('[data-adsos-zone]')
      : [];
    var initialized = false;
    for (var i = 0; i < zoneNodes.length; i++) {
      var node = zoneNodes[i];
      var z = node.getAttribute('data-adsos-zone');
      if (!z) continue;
      initialized = true;
      var cfg = {
        endpoint: sdkBase,
        publisherApiOrigin: norm.publisherApiOrigin,
        zoneId: z,
        siteId: node.getAttribute('data-site') || norm.siteId,
        locale: norm.locale,
        format: node.getAttribute('data-adsos-format') || norm.format,
        renderOptions: { sandbox: norm.sandbox },
        slot: node,
        consent: consent
      };
      var b = node.getAttribute('data-brand') || norm.brandId;
      if (b) cfg.brandId = b;
      void root.AdsOS.init(cfg);
    }
    if (!initialized && norm.zoneId) {
      var singleCfg = {
        endpoint: sdkBase,
        publisherApiOrigin: norm.publisherApiOrigin,
        zoneId: norm.zoneId,
        siteId: norm.siteId,
        locale: norm.locale,
        format: norm.format,
        renderOptions: { sandbox: norm.sandbox },
        slot: norm.slot || '[data-zone="' + norm.zoneId + '"],[data-adsos-zone="' + norm.zoneId + '"]',
        consent: consent
      };
      if (norm.brandId) singleCfg.brandId = norm.brandId;
      void root.AdsOS.init(singleCfg);
    }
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
      var rtCfg = {
        endpoint: sdkBase,
        autoPageView: true,
      };
      if (norm.brandId) rtCfg.brandId = norm.brandId;
      var px = root.AdsOSRT.init(rtCfg);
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

    loadScript(sdkBase + '/sdk/adsos.js', function () {
      initZones(norm, sdkBase);
    });
  }

  root.AdsOS4Shopify = {
    ALLOWED_PROXY_PATHS: ALLOWED_PROXY_PATHS,
    boot: bootShopifyEmbed,
    normalizeConfig: normalizeConfig,
    syncAdsTxt: syncAdsTxt,
    reportAdFeedback: reportAdFeedback,
    submitCmpReceipt: submitCmpReceipt,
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
