/* AdsOS 4 Shopify Theme App Extension Embed Script */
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
      pageType: page.pageType || 'page',
      productId: product.id ? String(product.id) : '',
      sku: sku,
      visitorId: root.AdsOS && root.AdsOS.visitorId ? String(root.AdsOS.visitorId) : '',
    };
  }

  function bootShopifyEmbed(config) {
    var cfg = config || (root.__ADSOS4_SHOPIFY_CONFIG__ || {});
    var endpoint = String(cfg.endpoint || cfg.displayOrigin || '').replace(/\/$/, '');
    if (!endpoint) return;
    var ctx = extractShopifyContext();
    var brandId = String(cfg.brandId || cfg.brand_id || '');

    loadScript(endpoint + '/sdk/adsos-rt.js', function () {
      if (!root.AdsOSRT) return;
      var px = root.AdsOSRT.init({
        endpoint: endpoint,
        brandId: brandId,
        autoPageView: true,
      });
      if (ctx.sku && (ctx.pageType === 'product' || ctx.productId)) {
        void px.trackProductView(ctx.sku, { currency: ctx.currency });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('submit', function (ev) {
          var form = ev.target;
          if (!form || !form.getAttribute) return;
          var action = String(form.getAttribute('action') || '');
          if (action.indexOf('/cart/add') !== -1) {
            void px.trackAddToCart(ctx.sku || ctx.productId || 'cart_item', { currency: ctx.currency, beacon: true });
          }
        });
      }
    });

    if (cfg.zoneId) {
      loadScript(endpoint + '/sdk/adsos.js', function () {
        if (root.AdsOS && typeof root.AdsOS.init === 'function') {
          void root.AdsOS.init({
            endpoint: endpoint,
            zoneId: String(cfg.zoneId),
            siteId: String(cfg.siteId || ctx.shopDomain),
            slot: cfg.slot || '[data-zone="' + cfg.zoneId + '"]',
          });
        }
      });
    }
  }

  root.AdsOS4Shopify = {
    boot: bootShopifyEmbed,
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
