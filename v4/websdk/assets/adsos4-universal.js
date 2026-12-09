/* AdsOS 4.0 Universal 1-Line Drop-In Snippet — MIT License
 * Usage:
 *   <script async src="https://{display_origin}/sdk/adsos4-universal.js"
 *     data-site="s1" data-zone="z1"
 *     data-cmp="auto" data-locale="auto"></script>
 */
(function (root) {
  'use strict';

  function inferOrigin(srcUrl) {
    try {
      if (srcUrl) return new URL(srcUrl, typeof location !== 'undefined' ? location.href : 'https://localhost').origin;
    } catch (_) {}
    return typeof location !== 'undefined' ? location.origin : '';
  }

  function parseQueryParams(srcUrl) {
    var out = {};
    try {
      if (!srcUrl) return out;
      var u = new URL(srcUrl, typeof location !== 'undefined' ? location.href : 'https://localhost');
      u.searchParams.forEach(function (v, k) {
        out[k] = v;
      });
    } catch (_) {}
    return out;
  }

  function loadScript(src, cb) {
    if (typeof document === 'undefined') return cb && cb();
    var s = document.createElement('script');
    s.async = true;
    s.src = src;
    s.onload = function () { cb && cb(); };
    s.onerror = function () { cb && cb(new Error('Failed to load ' + src)); };
    (document.head || document.documentElement).appendChild(s);
  }

  function mountConfig(cfg) {
    var origin = String(cfg.endpoint || inferOrigin(cfg.src) || '').replace(/\/+$/, '');
    var brandId = cfg.brandId || '';
    var siteId = cfg.siteId || '';
    var zoneId = cfg.zoneId || '';
    var cmpMode = cfg.cmp || 'auto';
    var locale = cfg.locale || 'auto';

    function startSDK() {
      var adsosApi = root.AdsOS || (root.AdsOSSdk && root.AdsOSSdk.AdsOS);
      if (!adsosApi || typeof adsosApi.init !== 'function') return;
      if (typeof document === 'undefined') return;

      var consent = typeof root.AdsosCMP !== 'undefined' ? root.AdsosCMP.getConsent() : cfg.consent;
      var targets = [];
      var seenEls = [];
      function pushTarget(el, z, s, b, loc) {
        if (!el || !z) return;
        for (var k = 0; k < seenEls.length; k++) {
          if (seenEls[k] === el) return;
        }
        seenEls.push(el);
        targets.push({ el: el, zone: z, site: s || siteId, brand: b || brandId, locale: loc || locale });
      }

      if (cfg.container) {
        var el = typeof cfg.container === 'string' ? document.querySelector(cfg.container) : cfg.container;
        if (el && zoneId) pushTarget(el, zoneId, siteId, brandId, locale);
      }
      if (typeof document.querySelectorAll === 'function') {
        var autoEls = document.querySelectorAll('[data-adsos-zone]');
        for (var i = 0; i < autoEls.length; i++) {
          var node = autoEls[i];
          pushTarget(
            node,
            node.getAttribute('data-adsos-zone'),
            node.getAttribute('data-adsos-site') || siteId,
            node.getAttribute('data-adsos-brand') || brandId,
            node.getAttribute('data-adsos-locale') || locale
          );
        }
      }
      if (targets.length === 0 && zoneId && cfg.scriptEl && cfg.scriptEl.parentNode) {
        var slot = document.createElement('div');
        slot.className = 'adsos4-universal-slot';
        slot.setAttribute('data-adsos-zone', zoneId);
        cfg.scriptEl.parentNode.insertBefore(slot, cfg.scriptEl.nextSibling);
        pushTarget(slot, zoneId, siteId, brandId, locale);
      }

      var promises = [];
      targets.forEach(function (t) {
        var initCfg = {
          endpoint: origin,
          siteId: t.site,
          zoneId: t.zone,
          locale: t.locale,
          consent: consent,
          slot: t.el
        };
        if (t.brand) initCfg.brandId = t.brand;
        promises.push(adsosApi.init(initCfg));
      });
      return promises;
    }

    function ensureCMPAndStart() {
      if (cmpMode !== 'off' && typeof root.AdsosCMP === 'undefined' && origin) {
        loadScript(origin + '/sdk/adsos-cmp.js', function () {
          if (typeof root.AdsosCMP !== 'undefined') {
            root.AdsosCMP.init({ locale: locale, autoOpen: cmpMode === 'modal' });
          }
          startSDK();
        });
        return;
      }
      if (cmpMode !== 'off' && typeof root.AdsosCMP !== 'undefined') {
        root.AdsosCMP.init({ locale: locale, autoOpen: cmpMode === 'modal' });
      }
      startSDK();
    }

    var hasAdsOS = Boolean(root.AdsOS || (root.AdsOSSdk && root.AdsOSSdk.AdsOS));
    if (!hasAdsOS && origin) {
      loadScript(origin + '/sdk/adsos.js', ensureCMPAndStart);
    } else {
      ensureCMPAndStart();
    }
  }

  function bootFromScript() {
    if (typeof document === 'undefined') return;
    var el = document.currentScript;
    if (!el) {
      var list = document.querySelectorAll('script[src*="adsos4-universal.js"]');
      el = list.length ? list[list.length - 1] : null;
    }
    if (!el) return;
    var src = el.getAttribute('src') || el.src || '';
    var qp = parseQueryParams(src);
    mountConfig({
      scriptEl: el,
      src: src,
      endpoint: el.getAttribute('data-endpoint') || qp.endpoint || '',
      brandId: el.getAttribute('data-brand') || el.getAttribute('data-brand-id') || qp.brand || qp.brand_id || '',
      siteId: el.getAttribute('data-site') || el.getAttribute('data-site-id') || qp.site || qp.site_id || '',
      zoneId: el.getAttribute('data-zone') || el.getAttribute('data-zone-id') || qp.zone || qp.zone_id || '',
      cmp: el.getAttribute('data-cmp') || qp.cmp || 'auto',
      locale: el.getAttribute('data-locale') || qp.locale || 'auto',
      container: el.getAttribute('data-container') || ''
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootFromScript);
    } else {
      bootFromScript();
    }
  }

  var universal = { mountConfig: mountConfig, inferOrigin: inferOrigin };
  if (typeof root !== 'undefined') root.AdsosUniversal = universal;
  if (typeof module !== 'undefined' && module.exports) module.exports = universal;
})(typeof window !== 'undefined' ? window : globalThis);
