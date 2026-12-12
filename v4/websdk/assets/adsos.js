/* AdsOS 4.0 Web SDK — Active browser transport, consent, sandboxed render,
 * two-phase MRC viewability, batch events, and SafeFrame click bridge.
 * Targets AdsOS 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/sdk/config,
 * /v1/vast, /v1/vast/event with server-signed tracker proofs (rid, exp, sig).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.AdsOS = api.AdsOS;
    root.AdsOSSdk = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var SDK_VERSION = '4.0.0';
  var SDK_PATHS = {
    adRequest: '/v1/ad/request',
    spc: '/v1/spc',
    eventsBatch: '/v1/events/batch',
    events: '/v1/events',
    sdkConfig: '/v1/sdk/config',
    vast: '/v1/vast',
    vmap: '/v1/vmap',
    vastEvent: '/v1/vast/event',
    sandboxFrame: '/v1/sandbox/frame',
    amp: '/v1/amp',
    ampRtc: '/v1/amp/rtc',
    openrtb2Prebid: '/v1/openrtb2/prebid',
    prebidBid: '/v1/prebid/bid',
    reservationRelease: '/v1/reservations/release',
    pushVapidKey: '/v1/push/vapid-public-key',
    pushSubscribe: '/v1/push/subscribe',
    pushUnsubscribe: '/v1/push/unsubscribe',
    pushEvent: '/v1/push/event',
    verificationEvents: '/v1/verification/events',
    iabCategories: '/v1/taxonomy/iab-categories',
    adFeedback: '/v1/public/ad-feedback',
    cmpReceipt: '/v1/public/cmp/receipt',
    sw: '/sdk/adsos-sw.js',
  };

  function collectContextualSignals() {
    var out = { pageTitle: '', metaKeywords: [], pageSnippet: '' };
    if (typeof document === 'undefined') return out;
    if (document.title) out.pageTitle = String(document.title).slice(0, 256);
    if (typeof document.querySelector === 'function') {
      var mk = document.querySelector('meta[name="keywords"]');
      if (mk && mk.getAttribute) {
        var raw = mk.getAttribute('content') || '';
        out.metaKeywords = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 20);
      }
      var desc = document.querySelector('meta[name="description"]');
      if (desc && desc.getAttribute) {
        out.pageSnippet = String(desc.getAttribute('content') || '').slice(0, 512);
      }
    }
    return out;
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var rawData = typeof atob === 'function' ? atob(base64) : Buffer.from(base64, 'base64').toString('binary');
    var outputArray = new Uint8Array(rawData.length);
    for (var i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  var SANDBOX_MSG_SCHEMA = 'adsos.sandbox.v1';

  var FORMAT_TEMPLATES = {
    sticky_bar: {
      role: 'region',
      position: 'fixed-bottom',
      dismissible: true,
      defaultAspect: '320/50',
      css: 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;justify-content:center;align-items:center;background:#fff;box-shadow:0 -2px 12px rgba(0,0,0,.15);',
    },
    interstitial: {
      role: 'dialog',
      position: 'overlay',
      dismissible: true,
      defaultAspect: '320/480',
      css: 'position:fixed;inset:0;z-index:2147483500;display:flex;flex-direction:column;justify-content:center;align-items:center;background:rgba(0,0,0,.78);',
    },
    interstitial_countdown: {
      role: 'dialog',
      position: 'overlay',
      dismissible: true,
      countdownSec: 5,
      defaultAspect: '320/480',
      css: 'position:fixed;inset:0;z-index:2147483500;display:flex;flex-direction:column;justify-content:center;align-items:center;background:rgba(0,0,0,.78);',
    },
    slider: {
      role: 'complementary',
      position: 'bottom-right',
      dismissible: true,
      defaultAspect: '300/250',
      css: 'position:fixed;right:16px;bottom:16px;z-index:2147483100;box-shadow:0 8px 24px rgba(0,0,0,.22);border-radius:8px;overflow:hidden;',
    },
    out_stream: {
      role: 'region',
      position: 'in-article',
      dismissible: false,
      defaultAspect: '16/9',
      css: 'position:relative;width:100%;max-width:640px;margin:16px auto;aspect-ratio:16/9;overflow:hidden;background:#000;',
    },
    takeover: {
      role: 'dialog',
      position: 'fullscreen',
      dismissible: true,
      defaultAspect: '970/250',
      css: 'position:fixed;inset:0;z-index:2147483400;display:flex;flex-direction:column;justify-content:center;align-items:center;background:rgba(0,0,0,.85);',
    },
    native_widget: {
      role: 'article',
      position: 'inline',
      dismissible: false,
      defaultAspect: '300/250',
      css: 'display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;font-family:system-ui,sans-serif;',
    },
    rewarded_card: {
      role: 'dialog',
      position: 'overlay',
      dismissible: true,
      countdownSec: 5,
      defaultAspect: '320/480',
      css: 'position:fixed;inset:0;z-index:2147483500;display:flex;flex-direction:column;justify-content:center;align-items:center;background:rgba(15,23,42,.82);',
    },
    popunder: {
      role: 'presentation',
      position: 'gesture-link',
      dismissible: false,
      defaultAspect: '1/1',
      css: 'position:relative;display:inline-block;',
    },
    in_page_push: {
      role: 'status',
      position: 'top-right',
      dismissible: true,
      defaultAspect: '320/100',
      css: 'position:fixed;top:16px;right:16px;z-index:2147483200;max-width:340px;padding:12px;border-radius:10px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,.2);',
    },
    parallax: {
      role: 'region',
      position: 'in-article',
      dismissible: false,
      defaultAspect: '300/250',
      css: 'position:relative;overflow:hidden;width:100%;',
    },
    interscroller: {
      role: 'region',
      position: 'in-article',
      dismissible: false,
      defaultAspect: '320/480',
      css: 'position:relative;clip-path:inset(0);width:100%;',
    },
    expandable: {
      role: 'region',
      position: 'inline',
      dismissible: true,
      defaultAspect: '320/50',
      css: 'position:relative;overflow:hidden;transition:height .25s ease;',
    },
    carousel: {
      role: 'region',
      position: 'inline',
      dismissible: false,
      defaultAspect: '300/250',
      css: 'position:relative;overflow:hidden;width:100%;',
    },
    skin_wallpaper: {
      role: 'presentation',
      position: 'wallpaper',
      dismissible: true,
      defaultAspect: '970/250',
      css: 'position:relative;width:100%;background-size:cover;background-position:center;',
    },
  };

  function escapeAttr(val) {
    return String(val || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function buildFormatTemplate(presentation, decision, innerHtml) {
    var key = String(presentation || (decision && decision.presentation) || '').toLowerCase();
    var tpl = FORMAT_TEMPLATES[key];
    if (!tpl) return null;
    var w = decision && decision.width > 0 ? decision.width : 300;
    var h = decision && decision.height > 0 ? decision.height : 250;
    var aspect = w > 0 && h > 0 ? w + '/' + h : tpl.defaultAspect;
    var body = String(innerHtml || (decision && decision.html) || '');
    if (key === 'native_widget' && !body && decision) {
      var nativeInner =
        '<div data-adsos-native="1">' +
        '<div style="font-size:11px;color:#6b7280">Sponsored</div>' +
        '<div style="font-weight:600">' + escapeAttr(decision.title || '') + '</div>' +
        '<div style="font-size:13px">' + escapeAttr(decision.body || '') + '</div>' +
        '<span style="font-weight:600">' + escapeAttr(decision.cta || 'Learn more') + '</span>' +
        '</div>';
      var nativeClick = decision.trackers && decision.trackers.click ? sanitizeSafeHref(decision.trackers.click) : '';
      if (nativeClick) {
        var navHref = nativeClick + (nativeClick.indexOf('redirect=1') === -1 ? (nativeClick.indexOf('?') === -1 ? '?redirect=1' : '&redirect=1') : '');
        body = '<a href="' + escapeAttr(navHref) + '" target="_blank" rel="noopener noreferrer" style="display:block;color:inherit;text-decoration:none">' + nativeInner + '</a>';
      } else {
        body = nativeInner;
      }
    }
    var closeBtn = tpl.dismissible
      ? '<button type="button" data-adsos-close="1" aria-label="Close ad" style="position:absolute;top:6px;right:8px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;border:0;background:rgba(0,0,0,.6);color:#fff;border-radius:12px;padding:2px 8px;font-size:12px">&times;</button>'
      : '';
    return {
      format: key,
      role: tpl.role,
      aspectRatio: aspect,
      countdownSec: tpl.countdownSec || 0,
      innerHtml: body,
      style: tpl.css + 'aspect-ratio:' + aspect + ';',
      html: '<div data-adsos-format="' + escapeAttr(key) + '" role="' + tpl.role + '" style="' + tpl.css + 'aspect-ratio:' + aspect + ';">' + closeBtn + body + '</div>',
    };
  }

  function buildEndpointUrl(endpoint, targetPath) {
    var tp = String(targetPath || '');
    if (/^https?:\/\//i.test(tp)) return tp;
    var normPath = tp.charAt(0) === '/' ? tp : ('/' + tp);
    var ep = String(endpoint || '').trim();
    if (!ep) return normPath;
    var qIdx = ep.indexOf('?');
    if (qIdx >= 0) {
      var basePart = ep.slice(0, qIdx);
      var queryPart = ep.slice(qIdx + 1);
      if (/(?:^|&)path(?:=|$|&)/.test(queryPart)) {
        var parts = queryPart.split('&').filter(function (p) {
          return p && p !== 'path' && p.indexOf('path=') !== 0;
        });
        parts.push('path=' + encodeURIComponent(normPath).replace(/%2F/g, '/'));
        return basePart + '?' + parts.join('&');
      }
    }
    return ep.replace(/\/+$/, '') + normPath;
  }

  function buildSandboxFrameUrl(sandboxOrigin, decision, parentOrigin) {
    if (!sandboxOrigin || !decision || !decision.trackers || !decision.trackers.impression) {
      return '';
    }
    var proof = parseProofFromUrl(decision.trackers.impression);
    if (!proof.rid || !proof.exp || !proof.sig) return '';
    var baseUrl = buildEndpointUrl(sandboxOrigin, SDK_PATHS.sandboxFrame);
    var u = new URL(baseUrl, typeof location !== 'undefined' && location.href ? location.href : 'https://adsos.invalid');
    if (u.searchParams && u.searchParams.has('path')) {
      var q = 'rid=' + encodeURIComponent(proof.rid) + '&exp=' + encodeURIComponent(proof.exp) + '&sig=' + encodeURIComponent(proof.sig);
      if (parentOrigin && parentOrigin !== 'null') {
        q += '&parent_origin=' + encodeURIComponent(parentOrigin);
      }
      return buildEndpointUrl(sandboxOrigin, SDK_PATHS.sandboxFrame + '?' + q);
    }
    u.searchParams.set('rid', proof.rid);
    u.searchParams.set('exp', proof.exp);
    u.searchParams.set('sig', proof.sig);
    if (parentOrigin && parentOrigin !== 'null') {
      u.searchParams.set('parent_origin', parentOrigin);
    }
    return u.toString();
  }

  function verifySandboxMessage(ev, expectedSource, expectedOrigin, expectedRequestId) {
    if (!ev || !ev.data || typeof ev.data !== 'object') return { ok: false, reason: 'invalid_payload' };
    if (expectedSource && ev.source !== expectedSource) return { ok: false, reason: 'source_mismatch' };
    if (expectedOrigin && expectedOrigin !== '*' && ev.origin !== expectedOrigin) {
      return { ok: false, reason: 'origin_mismatch' };
    }
    var d = ev.data;
    if (d.schema !== SANDBOX_MSG_SCHEMA) {
      return { ok: false, reason: 'schema_mismatch' };
    }
    if (expectedRequestId && d.requestId && d.requestId !== expectedRequestId) {
      return { ok: false, reason: 'request_id_mismatch' };
    }
    if (d.type !== 'adsos-sandbox-click' && d.type !== 'adsos-sandbox-pong' && d.type !== 'adsos-sandbox-resize' && d.type !== 'adsos-sandbox-interaction') {
      return { ok: false, reason: 'unknown_type' };
    }
    return { ok: true, data: d };
  }

  function randomId(prefix) {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return prefix + '_' + crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      var buf = new Uint8Array(16);
      crypto.getRandomValues(buf);
      var hex = '';
      for (var i = 0; i < buf.length; i++) {
        hex += buf[i].toString(16).padStart(2, '0');
      }
      return prefix + '_' + hex;
    }
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function normalizeConsent(input) {
    var c = input || { region: 'NONE' };
    var rawSid = c.gppSid !== undefined ? c.gppSid : c.gpp_sid;
    var gppSid = Array.isArray(rawSid)
      ? rawSid.join(',')
      : (rawSid !== undefined && rawSid !== null && String(rawSid) !== '' ? String(rawSid) : undefined);
    var navGpc = typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true;
    var gpc = Boolean(c.gpc || navGpc);
    var out = {
      region: (c.region || 'NONE').toUpperCase(),
      tcf: c.tcf || undefined,
      gpp: c.gpp || undefined,
      gppSid: gppSid,
      ccpa: c.ccpa || undefined,
      gpc: gpc || undefined,
      purposeConsents: Array.isArray(c.purposeConsents) ? c.purposeConsents.slice() : undefined,
      withdrawn: Boolean(c.withdrawn),
      denied: Boolean(c.denied)
    };
    if (c.consentModeV2 && typeof c.consentModeV2 === 'object') out.consentModeV2 = c.consentModeV2;
    if (c.piplConsent !== undefined) out.piplConsent = Boolean(c.piplConsent);
    if (c.piplCrossBorderConsent !== undefined) out.piplCrossBorderConsent = Boolean(c.piplCrossBorderConsent);
    if (c.coppaChildDirected !== undefined) out.coppaChildDirected = Boolean(c.coppaChildDirected);
    if (typeof c.visitorAge === 'number' && c.visitorAge > 0) out.visitorAge = Math.floor(c.visitorAge);
    return out;
  }

  var VERIFY_WRAPPER_PATH = '/sdk/adsos-verify-wrapper.js';

  function sanitizeSafeHref(raw) {
    if (raw === null || raw === undefined) return '';
    var s = String(raw).trim();
    if (!s) return '';
    if (/[\u0000-\u001F\u007F]/.test(s)) return '';
    if (s.charAt(0) === '/') {
      if (s.charAt(1) === '/' || s.charAt(1) === '\\') return '';
      return s;
    }
    if (!/^https?:\/\//i.test(s)) return '';
    if (typeof URL === 'function') {
      try {
        var parsed = new URL(s);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
        if (!parsed.host) return '';
        return parsed.toString();
      } catch (_) {
        return '';
      }
    }
    return s;
  }

  function stripInlineScripts(html) {
    return String(html || '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<script\b[^>]*\/?>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|action|formaction)\s*=\s*(?:"[\s\u0000-\u001F]*(?:javascript|data|vbscript)\s*:[^"]*"|'[\s\u0000-\u001F]*(?:javascript|data|vbscript)\s*:[^']*'|[\s\u0000-\u001F]*(?:javascript|data|vbscript)\s*:[^\s>]*)/gi, '$1="#"')
      .replace(/src\s*=\s*(?:"[\s\u0000-\u001F]*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:?[^"]*"|'[\s\u0000-\u001F]*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:?[^']*'|[\s\u0000-\u001F]*(?:javascript|vbscript)\s*:[^\s>]*)/gi, 'src="#"');
  }

  function stripExternalScripts(html) {
    return String(html || '')
      .replace(/<script\b(?=[^>]*\bsrc\s*=)[^>]*>(?:[\s\S]*?<\/script\s*>)?/gi, '');
  }

  function readHtmlAttr(tag, attrName) {
    var re = new RegExp('\\b' + attrName + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
    var m = re.exec(tag);
    if (!m) return '';
    return String(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : (m[3] || '')));
  }

  function extractVerificationFromHtml(html) {
    var raw = String(html || '');
    var re = /<script\b(?=[^>]*\bsrc\s*=[^>]*adsos-verify-wrapper\.js)[^>]*>(?:[\s\S]*?<\/script\s*>)?/i;
    var m = re.exec(raw);
    if (!m) return null;
    var tag = m[0];
    var src = readHtmlAttr(tag, 'src');
    var requestId = readHtmlAttr(tag, 'data-adsos-request');
    if (!requestId) return null;
    var vendorsRaw = readHtmlAttr(tag, 'data-adsos-vendors') || 'omid';
    var vendors = vendorsRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    return {
      enabled: true,
      brand_id: readHtmlAttr(tag, 'data-adsos-brand'),
      request_id: requestId,
      campaign_id: readHtmlAttr(tag, 'data-adsos-campaign'),
      creative_id: readHtmlAttr(tag, 'data-adsos-creative'),
      vendors: vendors.length ? vendors : ['omid'],
      script_url: src,
      endpoint: readHtmlAttr(tag, 'data-adsos-endpoint'),
    };
  }

  function resolveOriginUrl(pathOrUrl, endpoint) {
    var val = String(pathOrUrl || '').trim();
    if (/[\u0000-\u001F\u007F]/.test(val)) return '';
    if (val && /^https?:\/\//i.test(val)) {
      return sanitizeSafeHref(val);
    }
    if (val && val.charAt(0) !== '/') {
      if (/^[a-z][a-z0-9+.-]*:/i.test(val)) return '';
    }
    if (val && val.charAt(0) === '/' && (val.charAt(1) === '/' || val.charAt(1) === '\\')) {
      return '';
    }
    if (endpoint) {
      try {
        var built = buildEndpointUrl(endpoint, val || '/');
        if (/^https?:\/\//i.test(built)) {
          var resolved = new URL(built);
          if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
          return resolved.toString();
        }
        return sanitizeSafeHref(built);
      } catch (_) {}
    }
    return sanitizeSafeHref(val);
  }

  function resolveVerificationConfig(decision, endpoint, rawHtml) {
    var d = decision || {};
    var v = (d.verification && typeof d.verification === 'object' && d.verification.enabled !== false)
      ? d.verification
      : extractVerificationFromHtml(rawHtml !== undefined ? rawHtml : d.html);
    if (!v) return null;
    var requestId = v.request_id || v.requestId || d.requestId || '';
    if (!requestId) return null;
    var vendors = Array.isArray(v.vendors) && v.vendors.length ? v.vendors.slice() : ['omid'];
    var epFallback = v.endpoint || SDK_PATHS.verificationEvents;
    if (!v.endpoint && v.script_url && (v.script_url.indexOf('http://') === 0 || v.script_url.indexOf('https://') === 0)) {
      try {
        epFallback = new URL(v.script_url).origin + SDK_PATHS.verificationEvents;
      } catch (_) {}
    }
    return {
      brandId: v.brand_id || v.brandId || '',
      requestId: requestId,
      campaignId: v.campaign_id || v.campaignId || d.campaignId || '',
      creativeId: v.creative_id || v.creativeId || d.creativeId || '',
      vendors: vendors,
      scriptUrl: resolveOriginUrl(v.script_url || VERIFY_WRAPPER_PATH, endpoint),
      endpoint: resolveOriginUrl(epFallback, endpoint),
    };
  }

  function wrapSandboxDocument(html, width, height, requestId) {
    var csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; media-src https: data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'";
    var bridgeOrigin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
    var ridLit = JSON.stringify(String(requestId || ''));
    var sanitizedHtml = stripExternalScripts(html);
    var bridge =
      '<script>(function(){' +
      'function post(msg){try{parent.postMessage(Object.assign({schema:"' + SANDBOX_MSG_SCHEMA + '",requestId:' + ridLit + ',ts:Date.now()},msg),"' + bridgeOrigin + '");}catch(e){}}' +
      'document.addEventListener("click",function(ev){' +
      'var expBtn=ev.target&&ev.target.closest?ev.target.closest(".adsos-rm-expand-btn"):null;' +
      'if(expBtn){ev.preventDefault();ev.stopPropagation();var box=expBtn.closest("[data-adsos-template=expandable]");' +
      'if(box){var ch=parseInt(box.getAttribute("data-collapsed-height")||"90",10);var eh=parseInt(box.getAttribute("data-expanded-height")||"320",10);' +
      'var isExp=box.getAttribute("data-expanded")==="1";isExp=!isExp;box.setAttribute("data-expanded",isExp?"1":"0");' +
      'var nh=isExp?eh:ch;box.style.height=nh+"px";document.documentElement.style.height=nh+"px";document.body.style.height=nh+"px";' +
      'expBtn.textContent=isExp?"Collapse":"Expand";post({type:"adsos-sandbox-interaction",interaction:isExp?"expand":"collapse",height:nh});}return;}' +
      'var a=ev.target&&ev.target.closest?ev.target.closest("a"):null;if(!a)return;' +
      'ev.preventDefault();ev.stopPropagation();' +
      'post({type:"adsos-sandbox-click",href:a.getAttribute("href")||""});},true);' +
      'var carTrack=document.querySelector(".adsos-rm-carousel-track");' +
      'if(carTrack){var carSent=false;carTrack.addEventListener("scroll",function(){if(carSent)return;carSent=true;post({type:"adsos-sandbox-interaction",interaction:"carousel_slide"});},{passive:true});}' +
      'var skin=document.querySelector("[data-adsos-template=skin_wallpaper]");' +
      'if(skin){post({type:"adsos-sandbox-interaction",interaction:"skin_wallpaper_apply",wallpaperImage:skin.getAttribute("data-wallpaper-image")||"",wallpaperColor:skin.getAttribute("data-wallpaper-color")||""});}' +
      '})();<\/script>';
    return (
      '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
      csp +
      '"><base target="_blank"><style>html,body{margin:0;padding:0;width:' +
      width +
      'px;height:' +
      height +
      'px;aspect-ratio:' +
      width +
      '/' +
      height +
      ';overflow:hidden}</style></head><body>' +
      sanitizedHtml +
      bridge +
      '</body></html>'
    );
  }

  var DEFAULT_TIMEOUT_MS = 8000;

  var probeScriptPromises = {};

  function loadProbeScript(scriptUrl, timeoutMs) {
    if (!scriptUrl || typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') {
      return Promise.resolve(null);
    }
    var safeUrl = sanitizeSafeHref(scriptUrl);
    if (!safeUrl) return Promise.resolve(null);
    if (typeof globalThis !== 'undefined' && (globalThis.__gvDetect || globalThis.gvDetect || globalThis.AdsOSProbe)) {
      return Promise.resolve(globalThis.__gvDetect || globalThis.gvDetect || globalThis.AdsOSProbe);
    }
    if (probeScriptPromises[safeUrl]) return probeScriptPromises[safeUrl];
    var ms = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 1500;
    probeScriptPromises[safeUrl] = new Promise(function (resolve) {
      var settled = false;
      function done(val) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val || null);
      }
      var timer = setTimeout(function () { done(null); }, ms);
      try {
        var sc = document.createElement('script');
        sc.async = true;
        sc.src = safeUrl;
        sc.onload = function () {
          var b = typeof globalThis !== 'undefined' ? (globalThis.__gvDetect || globalThis.gvDetect || globalThis.AdsOSProbe || null) : null;
          done(b);
        };
        sc.onerror = function () { done(null); };
        document.head.appendChild(sc);
      } catch (_) {
        done(null);
      }
    });
    return probeScriptPromises[safeUrl];
  }

  async function collectProbeEvidence(config, ctx) {
    var c = ctx || {};
    var cfg = config || {};
    var probeSessionId = c.probeSessionId || c.probe_session_id || cfg.probeSessionId || '';
    var sealedEvidence = c.sealedEvidence || c.sealed_evidence || cfg.sealedEvidence || '';
    if (probeSessionId && sealedEvidence) {
      return { probe_session_id: String(probeSessionId), sealed_evidence: String(sealedEvidence) };
    }
    try {
      var supplied = null;
      if (typeof cfg.probeProvider === 'function') {
        supplied = await cfg.probeProvider(c);
      } else if (typeof globalThis !== 'undefined') {
        var bridge = globalThis.__gvDetect || globalThis.gvDetect || globalThis.AdsOSProbe || null;
        if (!bridge && cfg.probeScriptUrl) {
          bridge = await loadProbeScript(cfg.probeScriptUrl, cfg.probeTimeoutMs || 1500);
        }
        if (bridge && typeof bridge.getEvidence === 'function') {
          supplied = await bridge.getEvidence();
        } else if (bridge && typeof bridge.collect === 'function') {
          supplied = await bridge.collect();
        } else if (bridge && typeof bridge === 'object') {
          supplied = bridge;
        }
      }
      if (supplied && typeof supplied === 'object') {
        probeSessionId = probeSessionId || supplied.probe_session_id || supplied.probeSessionId || supplied.session_id || supplied.sessionId || '';
        sealedEvidence = sealedEvidence || supplied.sealed_evidence || supplied.sealedEvidence || supplied.evidence || '';
      }
    } catch (_) {
      // Probe bridge failure must never break ad request flow; server enforces antifraud policy.
    }
    return {
      probe_session_id: String(probeSessionId || ''),
      sealed_evidence: String(sealedEvidence || ''),
    };
  }

  function createBrowserTransport(endpoint, options) {
    if (!endpoint) throw new Error('endpoint is required');
    var fetchImpl = (options && options.fetchImpl) || (typeof fetch === 'function' ? fetch : null);
    var keepalive = Boolean(!options || options.keepalive !== false);
    var defaultTimeoutMs = options && typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

    return async function send(path, payload, method, reqOptions) {
      if (!fetchImpl) return { ok: false, error: 'fetch_unavailable' };
      var url = path.indexOf('http') === 0 ? path : buildEndpointUrl(endpoint, path);
      var httpMethod = method || (payload === undefined ? 'GET' : 'POST');
      var timeoutMs = reqOptions && typeof reqOptions.timeoutMs === 'number' && reqOptions.timeoutMs > 0
        ? reqOptions.timeoutMs
        : defaultTimeoutMs;
      var headers = Object.assign({}, (reqOptions && reqOptions.headers) || {});
      var init = {
        method: httpMethod,
        headers: headers,
        keepalive: keepalive,
      };
      if (payload !== undefined && httpMethod !== 'GET') {
        init.headers['content-type'] = 'application/json';
        init.body = JSON.stringify(payload);
      }

      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = null;
      if (controller && timeoutMs > 0) {
        init.signal = controller.signal;
        timer = setTimeout(function () {
          try {
            controller.abort();
          } catch (_) {
            // ignore abort error
          }
        }, timeoutMs);
      }

      try {
        var resp = await fetchImpl(url, init);
        if (resp.status === 204) {
          return { ok: true, status: 204, noFill: true, data: null };
        }
        var text = await resp.text();
        var data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (_) {
            data = text;
          }
        }
        return {
          ok: resp.ok,
          status: resp.status,
          data: data,
          error: resp.ok ? undefined : 'http_' + resp.status,
        };
      } catch (err) {
        var isAbort = err && (err.name === 'AbortError' || (controller && controller.signal && controller.signal.aborted));
        return {
          ok: false,
          status: 0,
          data: null,
          error: isAbort ? 'timeout' : 'network_error',
        };
      } finally {
        if (timer) clearTimeout(timer);
      }
    };
  }

  function parseProofFromUrl(trackerUrl) {
    try {
      var u = new URL(trackerUrl, 'https://adsos.invalid');
      return {
        rid: u.searchParams.get('rid') || '',
        exp: u.searchParams.get('exp') || '',
        sig: u.searchParams.get('sig') || '',
      };
    } catch (_) {
      return { rid: '', exp: '', sig: '' };
    }
  }

  var verifyScriptPromises = {};

  function loadVerifyWrapperScript(scriptUrl) {
    if (typeof globalThis !== 'undefined' && globalThis.AdsOSVerify && typeof globalThis.AdsOSVerify.observeElementVerification === 'function') {
      return Promise.resolve(globalThis.AdsOSVerify);
    }
    if (!scriptUrl || typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') {
      return Promise.resolve(null);
    }
    if (verifyScriptPromises[scriptUrl]) return verifyScriptPromises[scriptUrl];
    verifyScriptPromises[scriptUrl] = new Promise(function (resolve) {
      var sc = document.createElement('script');
      sc.async = true;
      sc.src = scriptUrl;
      sc.onload = function () {
        resolve((typeof globalThis !== 'undefined' && globalThis.AdsOSVerify) ? globalThis.AdsOSVerify : null);
      };
      sc.onerror = function () {
        resolve(null);
      };
      document.head.appendChild(sc);
    });
    return verifyScriptPromises[scriptUrl];
  }

  function observeVerificationFallback(targetEl, vcfg) {
    if (!targetEl || !vcfg || !vcfg.endpoint || !vcfg.requestId) return function () {};
    if (typeof fetch !== 'function') return function () {};
    var sent = false;
    function sendAll(viewTimeMs) {
      if (sent) return;
      sent = true;
      vcfg.vendors.forEach(function (vendor) {
        try {
          void fetch(vcfg.endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
              brand_id: vcfg.brandId || '',
              request_id: vcfg.requestId || '',
              campaign_id: vcfg.campaignId || '',
              creative_id: vcfg.creativeId || '',
              vendor: vendor,
              viewable: true,
              view_time_ms: Math.max(0, Math.round(viewTimeMs || 0)),
              brand_safe: true,
              invalid_traffic: Boolean(typeof navigator !== 'undefined' && navigator.webdriver),
            }),
          });
        } catch (_) {}
      });
    }
    if (typeof IntersectionObserver === 'undefined') {
      sendAll(1000);
      return function () {};
    }
    var obs = observeContinuousViewability(targetEl, {
      onViewable: function (_ratioBps, elapsedMs) {
        sendAll(elapsedMs);
      },
    }, { threshold: 0.5, minVisibleMs: 1000, clockMarginMs: 0 });
    return function () {
      if (obs && typeof obs.disconnect === 'function') obs.disconnect();
    };
  }

  function attachParentVerification(targetEl, decision, endpoint) {
    if (!targetEl || typeof document === 'undefined') return function () {};
    var vcfg = resolveVerificationConfig(decision, endpoint);
    if (!vcfg) return function () {};
    var cancelled = false;
    var cleanup = null;
    void loadVerifyWrapperScript(vcfg.scriptUrl).then(function (api) {
      if (cancelled) return;
      if (api && typeof api.observeElementVerification === 'function') {
        cleanup = api.observeElementVerification(targetEl, {
          endpoint: vcfg.endpoint,
          brandId: vcfg.brandId,
          requestId: vcfg.requestId,
          campaignId: vcfg.campaignId,
          creativeId: vcfg.creativeId,
          vendors: vcfg.vendors,
        });
      } else {
        cleanup = observeVerificationFallback(targetEl, vcfg);
      }
    });
    return function () {
      cancelled = true;
      if (typeof cleanup === 'function') cleanup();
    };
  }

  function isAllowedSandboxClickTarget(href, decision, endpoint, opts) {
    if (!href) return { ok: false, url: '' };
    try {
      var baseHref = (typeof location !== 'undefined' && location.href) ? location.href : (endpoint || 'https://adsos.invalid');
      var target = new URL(String(href), baseHref);
      if (target.protocol !== 'https:' && target.protocol !== 'http:') {
        return { ok: false, url: '' };
      }
      var p = target.pathname || '';
      var rawPathParam = target.searchParams ? (target.searchParams.get('path') || '') : '';
      var cleanPathParam = rawPathParam.split('?')[0];
      var pathAllowed = false;

      var clickTracker = decision && decision.trackers && decision.trackers.click ? String(decision.trackers.click) : '';
      if (clickTracker) {
        try {
          var ct = new URL(clickTracker, baseHref);
          if ((ct.protocol === 'https:' || ct.protocol === 'http:') && target.origin === ct.origin && p === ct.pathname) {
            if (ct.searchParams && ct.searchParams.has('path')) {
              var ctPath = (ct.searchParams.get('path') || '').split('?')[0];
              if (cleanPathParam === ctPath) pathAllowed = true;
            } else {
              pathAllowed = true;
            }
          }
        } catch (_) {}
      }

      if (!pathAllowed && endpoint) {
        try {
          var epUrl = new URL(String(endpoint), baseHref);
          if ((epUrl.protocol === 'https:' || epUrl.protocol === 'http:') && target.origin === epUrl.origin) {
            var epHasPathParam = epUrl.searchParams && epUrl.searchParams.has('path');
            if (epHasPathParam) {
              if (p === epUrl.pathname && (cleanPathParam === '/v1/click' || cleanPathParam === '/v1/track/click')) {
                var allMatch = true;
                epUrl.searchParams.forEach(function (val, key) {
                  if (key === 'path') return;
                  if (target.searchParams.get(key) !== val) allMatch = false;
                });
                if (allMatch) pathAllowed = true;
              }
            } else {
              var epBasePath = (epUrl.pathname || '').replace(/\/+$/, '');
              if (p === epBasePath + '/v1/click' || p === epBasePath + '/v1/track/click') {
                pathAllowed = true;
              } else if (p === (epUrl.pathname || '/') && target.searchParams.get('adsos_proxy') === '1' && (cleanPathParam === '/v1/click' || cleanPathParam === '/v1/track/click')) {
                pathAllowed = true;
              }
            }
          }
        } catch (_) {}
      }

      if (!pathAllowed) {
        var directOrigins = [];
        if (decision) {
          if (decision.displayOrigin || decision.display_origin) directOrigins.push(decision.displayOrigin || decision.display_origin);
          if (decision.sandboxOrigin || decision.sandbox_origin) directOrigins.push(decision.sandboxOrigin || decision.sandbox_origin);
        }
        if (opts && opts.sandboxOrigin) directOrigins.push(opts.sandboxOrigin);
        for (var di = 0; di < directOrigins.length; di++) {
          try {
            var doUrl = new URL(String(directOrigins[di]), baseHref);
            if ((doUrl.protocol === 'https:' || doUrl.protocol === 'http:') && doUrl.origin !== 'null' && target.origin === doUrl.origin) {
              var doBase = (doUrl.pathname || '').replace(/\/+$/, '');
              if (p === doBase + '/v1/click' || p === doBase + '/v1/track/click') {
                pathAllowed = true;
                break;
              }
            }
          } catch (_) {}
        }
      }

      if (!pathAllowed) {
        return { ok: false, url: '' };
      }
      return { ok: true, url: target.toString() };
    } catch (_) {
      return { ok: false, url: '' };
    }
  }

  function dispatchTrackedClick(targetHref, session, config, opts) {
    var sess = session || {};
    var cfg = config || {};
    var o = opts || {};
    var endpoint = o.endpoint || cfg.endpoint || '';
    var baseHref = (typeof location !== 'undefined' && location.href) ? location.href : (endpoint || 'https://adsos.invalid');
    var parsed = null;
    try {
      parsed = new URL(String(targetHref || ''), baseHref);
    } catch (_) {
      return { ok: false, url: '' };
    }
    var eid = parsed.searchParams.get('eid') || randomId('clk');
    parsed.searchParams.set('eid', eid);
    if (!parsed.searchParams.has('redirect')) {
      parsed.searchParams.set('redirect', '1');
    }
    var pageVis = typeof document === 'undefined' ? true : document.visibilityState === 'visible';
    if (!parsed.searchParams.has('page_visible')) {
      parsed.searchParams.set('page_visible', pageVis ? '1' : '0');
    }
    var visBps = typeof o.visibleRatioBps === 'number'
      ? o.visibleRatioBps
      : (typeof sess.lastVisibleRatioBps === 'number' ? sess.lastVisibleRatioBps : null);
    if (visBps !== null && visBps >= 0 && !parsed.searchParams.has('visible_ratio_bps')) {
      parsed.searchParams.set('visible_ratio_bps', String(Math.round(visBps)));
    }
    var ttcMs = typeof o.timeToClickMs === 'number'
      ? o.timeToClickMs
      : (sess.firstViewableClientMs > 0 ? Math.max(0, Date.now() - sess.firstViewableClientMs) : null);
    if (ttcMs !== null && ttcMs >= 0 && !parsed.searchParams.has('time_to_click_ms')) {
      parsed.searchParams.set('time_to_click_ms', String(Math.round(ttcMs)));
    }
    var probeSessionId = o.probeSessionId || sess.probeSessionId || cfg.probeSessionId || '';
    var sealedEvidence = o.sealedEvidence || sess.sealedEvidence || cfg.sealedEvidence || '';
    if (probeSessionId && !parsed.searchParams.has('probe_session_id')) {
      parsed.searchParams.set('probe_session_id', String(probeSessionId));
    }
    if (sealedEvidence && !parsed.searchParams.has('sealed_evidence')) {
      var encodedEv = encodeURIComponent(String(sealedEvidence));
      if (encodedEv.length > 1800) {
        var proof = sess.clickProof && sess.clickProof.sig ? sess.clickProof : parseProofFromUrl(parsed.toString());
        var batchUrl = endpoint ? buildEndpointUrl(endpoint, SDK_PATHS.eventsBatch) : (parsed.origin + SDK_PATHS.eventsBatch);
        var evObj = {
          request_id: proof.rid || sess.requestId || '',
          event_id: eid,
          event_type: 'click',
          exp: proof.exp || '',
          sig: proof.sig || '',
          page_visible: pageVis,
          probe_session_id: probeSessionId || undefined,
          sealed_evidence: String(sealedEvidence),
        };
        if (visBps !== null && visBps >= 0) evObj.visible_ratio_bps = Math.round(visBps);
        if (ttcMs !== null && ttcMs >= 0) evObj.time_to_click_ms = Math.round(ttcMs);
        var batchPayload = JSON.stringify({ events: [evObj] });
        var fetchFn = o.fetchImpl || cfg.fetchImpl || (typeof fetch === 'function' ? fetch : null);
        var batchSent = false;
        if (fetchFn && evObj.request_id && evObj.sig) {
          var reqHeaders = { 'content-type': 'application/json' };
          if (probeSessionId) reqHeaders['X-Adsos-Probe-Session'] = String(probeSessionId);
          reqHeaders['X-Adsos-Sealed-Evidence'] = String(sealedEvidence);
          try {
            void fetchFn(batchUrl, { method: 'POST', headers: reqHeaders, body: batchPayload, keepalive: true });
            batchSent = true;
          } catch (_) {}
        } else if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function' && evObj.request_id && evObj.sig) {
          try {
            batchSent = navigator.sendBeacon(batchUrl, new Blob([batchPayload], { type: 'application/json' })) === true;
          } catch (_) {}
        }
        // The batch event records this click; the navigation must only redirect,
        // otherwise both requests race to record the same eid.
        if (batchSent) parsed.searchParams.set('evidence_via', 'batch');
      } else {
        parsed.searchParams.set('sealed_evidence', String(sealedEvidence));
      }
    }
    var navUrl = parsed.toString();
    if (typeof o.onSandboxClick === 'function') {
      o.onSandboxClick(navUrl);
    } else if (typeof window !== 'undefined') {
      if (o.sameTabClick === true) {
        if (window.location) window.location.href = navUrl;
      } else {
        var opened = null;
        if (typeof window.open === 'function') {
          try {
            opened = window.open(navUrl, '_blank', 'noopener,noreferrer');
          } catch (_) {
            opened = null;
          }
        }
        if (!opened && window.location) {
          window.location.href = navUrl;
        }
      }
    }
    return { ok: true, url: navUrl, eid: eid };
  }

  function renderComplianceChrome(container, decision, endpoint, options) {
    if (!container || !decision || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    var opts = options || {};
    var c = decision.compliance;
    if (!c) {
      if (!opts.isOverlay) return null;
      c = { ad_label_required: true, one_click_close_required: true };
    } else if (opts.isOverlay) {
      c = Object.assign({}, c, { one_click_close_required: true });
    }
    var showClose = Boolean(c.one_click_close_required || opts.isOverlay);
    var safeWhyUrl = c.why_this_ad_required ? sanitizeSafeHref(c.why_this_ad_url) : '';
    var dnsIsBool = c.do_not_sell_link === true;
    var safeDnsUrl = typeof c.do_not_sell_link === 'string' ? sanitizeSafeHref(c.do_not_sell_link) : '';
    var showDns = dnsIsBool || Boolean(safeDnsUrl);
    var showReport = c.feedback_enabled !== false && Boolean(
      c.ad_label_required || showClose || safeWhyUrl || c.ai_generated || showDns || c.report_enabled || opts.enableFeedback || opts.isOverlay
    );
    if (!c.ad_label_required && !showClose && !safeWhyUrl && !c.ai_generated && !showDns && !c.report_enabled && !opts.enableFeedback) {
      return null;
    }
    var dismissTarget = opts.dismissTarget || container;
    function cleanupSandboxListener() {
      var bridgeKey = '__adsosSandboxBridge__';
      var targets = [dismissTarget, container];
      for (var ti = 0; ti < targets.length; ti++) {
        var t = targets[ti];
        if (t && typeof t[bridgeKey] === 'function') {
          if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('message', t[bridgeKey]);
          }
          t[bridgeKey] = null;
        }
      }
    }
    var bar = document.createElement('div');
    bar.setAttribute('data-adsos-compliance', '1');
    bar.style.cssText = 'position:relative;z-index:2147483647;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;font:11px/1.3 system-ui,sans-serif;color:#334155;background:#f8fafc;padding:2px 6px;border-bottom:1px solid #e2e8f0;width:100%;box-sizing:border-box;';
    var left = document.createElement('span');
    var labels = [];
    if (c.ad_label_required) {
      labels.push(String(c.ad_label_text || 'Ad'));
    }
    if (c.ai_generated && c.ai_disclosure_text) {
      labels.push(String(c.ai_disclosure_text));
    }
    if (c.algorithm_filing_id) {
      labels.push(String(c.algorithm_filing_id));
    }
    left.textContent = labels.join(' · ');
    bar.appendChild(left);
    var right = document.createElement('span');
    right.style.cssText = 'display:inline-flex;align-items:center;gap:8px;position:relative;z-index:2147483647;';
    if (safeWhyUrl) {
      var why = document.createElement('a');
      why.href = safeWhyUrl;
      why.target = '_blank';
      why.rel = 'noopener noreferrer';
      why.textContent = '?';
      why.setAttribute('aria-label', 'Why this ad');
      why.style.cssText = 'color:#1d4ed8;text-decoration:underline;font-weight:700;min-width:24px;min-height:24px;display:inline-flex;align-items:center;justify-content:center;';
      right.appendChild(why);
    }
    if (safeDnsUrl) {
      var dnsLink = document.createElement('a');
      dnsLink.href = safeDnsUrl;
      dnsLink.target = '_blank';
      dnsLink.rel = 'noopener noreferrer';
      dnsLink.textContent = 'Do Not Sell';
      dnsLink.setAttribute('aria-label', 'Do Not Sell or Share My Personal Information');
      dnsLink.style.cssText = 'color:#1d4ed8;text-decoration:underline;font-size:11px;min-height:24px;display:inline-flex;align-items:center;';
      right.appendChild(dnsLink);
    } else if (dnsIsBool) {
      var dns = document.createElement('button');
      dns.type = 'button';
      dns.textContent = 'Do Not Sell';
      dns.setAttribute('aria-label', 'Do Not Sell or Share My Personal Information');
      dns.style.cssText = 'background:none;border:0;color:#1d4ed8;text-decoration:underline;cursor:pointer;font-size:11px;padding:0;min-height:24px;';
      dns.onclick = function () {
        if (typeof root !== 'undefined' && root.AdsosCMP && typeof root.AdsosCMP.open === 'function') {
          root.AdsosCMP.open();
        }
      };
      right.appendChild(dns);
    }
    var panel = null;
    if (showReport) {
      var reportBtn = document.createElement('button');
      reportBtn.type = 'button';
      reportBtn.textContent = (opts.i18n && opts.i18n.report_ad) || 'Report / Mute';
      reportBtn.setAttribute('data-adsos-feedback', '1');
      reportBtn.setAttribute('aria-label', 'Report or mute ad');
      reportBtn.style.cssText = 'background:none;border:0;color:#475569;text-decoration:underline;cursor:pointer;font-size:11px;padding:0 4px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;';
      panel = document.createElement('div');
      panel.setAttribute('data-adsos-feedback-panel', '1');
      panel.style.cssText = 'display:none;width:100%;align-items:center;flex-wrap:wrap;gap:6px;padding:4px 0 2px;border-top:1px solid #e2e8f0;';
      function submitFeedback(action, reasonCode) {
        var ep = String(endpoint || opts.endpoint || decision.displayOrigin || '').trim();
        var brandId = opts.brandId || opts.brand_id || decision.brandId || decision.brand_id || '';
        var fetchImpl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
        var payload = {
          request_id: decision.requestId || decision.request_id || '',
          campaign_id: decision.campaignId || decision.campaign_id || '',
          creative_id: decision.creativeId || decision.creative_id || '',
          advertiser_id: decision.advertiserId || decision.advertiser_id || '',
          publisher_id: opts.publisherId || decision.publisherId || decision.publisher_id || '',
          zone_id: opts.zoneId || decision.zoneId || decision.zone_id || '',
          site_id: opts.siteId || decision.siteId || decision.site_id || '',
          reason_code: reasonCode || 'other',
          action: action || 'report',
          page_url: typeof location !== 'undefined' ? location.href : '',
        };
        if (brandId) payload.brand_id = brandId;
        var reqHeaders = { 'Content-Type': 'application/json' };
        if (brandId) reqHeaders['X-AdsOS-Brand-ID'] = brandId;
        if (fetchImpl && ep) {
          try {
            void fetchImpl(buildEndpointUrl(ep, SDK_PATHS.adFeedback), {
              method: 'POST',
              headers: reqHeaders,
              keepalive: true,
              body: JSON.stringify(payload),
            });
          } catch (_) {}
        }
        if (typeof opts.onFeedback === 'function') {
          opts.onFeedback(payload);
        }
        cleanupSandboxListener();
        if (dismissTarget) {
          dismissTarget.innerHTML = '';
          var badge = document.createElement('div');
          badge.setAttribute('data-adsos-feedback-confirmed', '1');
          badge.style.cssText = 'font:11px/1.4 system-ui,sans-serif;color:#475569;background:#f8fafc;border:1px solid #e2e8f0;padding:6px 10px;border-radius:4px;';
          badge.textContent = (opts.i18n && opts.i18n.feedback_submitted) || 'Feedback received. Ad hidden.';
          dismissTarget.appendChild(badge);
        }
      }
      var muteBtn = document.createElement('button');
      muteBtn.type = 'button';
      muteBtn.textContent = (opts.i18n && opts.i18n.mute_ad) || 'Mute ad';
      muteBtn.setAttribute('data-adsos-feedback-action', 'mute');
      muteBtn.setAttribute('data-reason', 'repetitive');
      muteBtn.style.cssText = 'background:#e2e8f0;border:1px solid #cbd5e1;border-radius:4px;color:#0f172a;cursor:pointer;font-size:11px;padding:2px 8px;min-height:24px;';
      muteBtn.onclick = function () { submitFeedback('mute', 'repetitive'); };
      panel.appendChild(muteBtn);
      var reasons = ['misleading', 'irrelevant', 'repetitive', 'offensive', 'other'];
      for (var ri = 0; ri < reasons.length; ri++) {
        (function (reason) {
          var rBtn = document.createElement('button');
          rBtn.type = 'button';
          rBtn.textContent = reason;
          rBtn.setAttribute('data-adsos-feedback-action', 'report');
          rBtn.setAttribute('data-adsos-feedback-reason', reason);
          rBtn.style.cssText = 'background:#fff;border:1px solid #cbd5e1;border-radius:4px;color:#334155;cursor:pointer;font-size:11px;padding:2px 6px;min-height:24px;';
          rBtn.onclick = function () { submitFeedback('report', reason); };
          panel.appendChild(rBtn);
        })(reasons[ri]);
      }
      reportBtn.onclick = function () {
        if (panel.style) {
          panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
        }
      };
      right.appendChild(reportBtn);
    }
    if (showClose) {
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('data-adsos-close', '1');
      closeBtn.setAttribute('aria-label', 'Close ad');
      closeBtn.style.cssText = 'position:relative;z-index:2147483647;background:#e2e8f0;border:1px solid #94a3b8;border-radius:4px;color:#0f172a;cursor:pointer;font-size:13px;line-height:1;padding:2px 6px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;justify-content:center;';
      closeBtn.onclick = function () {
        cleanupSandboxListener();
        if (dismissTarget) {
          dismissTarget.innerHTML = '';
          if (dismissTarget.style) dismissTarget.style.display = 'none';
        }
        if (typeof opts.onClose === 'function') opts.onClose();
      };
      right.appendChild(closeBtn);
    }
    bar.appendChild(right);
    if (panel) bar.appendChild(panel);
    container.appendChild(bar);
    return bar;
  }

  function renderPassbackHtml(container, passbackHtml, width, height) {
    var w = width && width > 0 ? width : 300;
    var h = height && height > 0 ? height : 250;
    var pbWrap = document.createElement('div');
    pbWrap.setAttribute('data-adsos-passback', '1');
    pbWrap.style.cssText = 'position:relative;width:' + w + 'px;height:' + h + 'px;aspect-ratio:' + w + '/' + h + ';overflow:hidden;';
    var iframe = document.createElement('iframe');
    iframe.width = String(w);
    iframe.height = String(h);
    iframe.setAttribute('sandbox', 'allow-popups');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('data-adsos-passback-frame', '1');
    iframe.style.cssText = 'border:0;display:block;width:' + w + 'px;height:' + h + 'px;';
    var safeHtml = stripInlineScripts(passbackHtml || '');
    iframe.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src https: data:; base-uri \'none\'; form-action \'none\'"><style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body>' + safeHtml + '</body></html>';
    pbWrap.appendChild(iframe);
    container.appendChild(pbWrap);
    return pbWrap;
  }

  function renderAd(container, decision, endpoint, options) {
    var d = decision || {};
    var width = d.width && d.width > 0 ? d.width : 300;
    var height = d.height && d.height > 0 ? d.height : 250;
    var opts = options || {};
    container.innerHTML = '';
    // CLS protection: lock explicit aspect-ratio and minimum dimensions before render.
    if (container.style) {
      container.style.aspectRatio = width + ' / ' + height;
      container.style.minHeight = height + 'px';
    }
    var passbackHtml = d.passbackHtml || d.passback_html || '';
    if ((d.passback === true || passbackHtml) && !d.html && !d.bundleUrl) {
      return renderPassbackHtml(container, passbackHtml, width, height);
    }
    var mount = container;
    var fmtTpl = buildFormatTemplate(d.presentation, d, '');
    var isOverlay = Boolean(fmtTpl && (fmtTpl.format === 'interstitial' || fmtTpl.format === 'interstitial_countdown' || fmtTpl.format === 'rewarded_card' || fmtTpl.format === 'takeover'));
    var countdownTimer = null;
    var parentScrollCleanup = null;
    function clearFormatTimers() {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      if (typeof parentScrollCleanup === 'function') {
        parentScrollCleanup();
        parentScrollCleanup = null;
      }
    }
    var wrappedOnClose = function () {
      clearFormatTimers();
      if (typeof opts.onClose === 'function') opts.onClose();
    };
    if (fmtTpl && typeof document !== 'undefined') {
      var wrapper = document.createElement('div');
      wrapper.setAttribute('data-adsos-format', fmtTpl.format);
      wrapper.setAttribute('role', fmtTpl.role);
      wrapper.style.cssText = fmtTpl.style;
      container.appendChild(wrapper);
      mount = wrapper;
      if (isOverlay) {
        renderComplianceChrome(wrapper, d, endpoint, Object.assign({}, opts, { isOverlay: true, dismissTarget: container, onClose: wrappedOnClose }));
      } else {
        renderComplianceChrome(container, d, endpoint, Object.assign({}, opts, { dismissTarget: container, onClose: wrappedOnClose }));
      }
      if ((fmtTpl.format === 'interstitial_countdown' || fmtTpl.format === 'rewarded_card') && typeof document.createElement === 'function') {
        var secLeft = typeof opts.countdownSec === 'number' ? Math.max(0, Math.floor(opts.countdownSec)) : (fmtTpl.countdownSec || 5);
        if (secLeft > 0) {
          var cdBadge = document.createElement('span');
          cdBadge.setAttribute('data-adsos-countdown', '1');
          cdBadge.setAttribute('data-adsos-countdown-remaining', String(secLeft));
          cdBadge.style.cssText = 'position:absolute;top:8px;left:10px;z-index:2147483646;padding:2px 8px;border-radius:10px;background:rgba(15,23,42,.85);color:#fff;font-size:11px;font-family:system-ui,sans-serif;';
          cdBadge.textContent = secLeft + 's';
          wrapper.appendChild(cdBadge);
          countdownTimer = setInterval(function () {
            secLeft -= 1;
            if (secLeft <= 0) {
              clearInterval(countdownTimer);
              countdownTimer = null;
              cdBadge.setAttribute('data-adsos-countdown-remaining', '0');
              cdBadge.textContent = '0s';
              if (typeof opts.onCountdownComplete === 'function') opts.onCountdownComplete();
            } else {
              cdBadge.setAttribute('data-adsos-countdown-remaining', String(secLeft));
              cdBadge.textContent = secLeft + 's';
            }
          }, 1000);
        }
      }
      if (fmtTpl.format === 'popunder' && typeof wrapper.addEventListener === 'function') {
        var popunderOpened = false;
        var popClickHref = d.trackers && d.trackers.click ? String(d.trackers.click) : '';
        if (popClickHref) {
          wrapper.addEventListener('click', function (ev) {
            if (popunderOpened) return;
            popunderOpened = true;
            if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
            dispatchTrackedClick(popClickHref, opts.session, opts.config, Object.assign({}, opts, { endpoint: endpoint, sameTabClick: false }));
          });
        }
      }
    } else {
      renderComplianceChrome(container, d, endpoint, Object.assign({}, opts, { dismissTarget: container, onClose: wrappedOnClose }));
    }
    var effectiveHtml = d.html || (fmtTpl && fmtTpl.format === 'native_widget' ? fmtTpl.innerHtml : '') || '';
    var useSandbox = opts.sandbox === true || d.sandbox !== false;
    if (!useSandbox) {
      var box = document.createElement('div');
      box.setAttribute('data-testid', 'adsos-inline-creative');
      box.setAttribute('data-isolation', 'inline');
      box.style.cssText = 'width:' + width + 'px;height:' + height + 'px;aspect-ratio:' + width + '/' + height + ';overflow:hidden';
      box.innerHTML = stripInlineScripts(effectiveHtml);
      mount.appendChild(box);
      if (typeof box.addEventListener === 'function') {
        box.addEventListener('click', function (ev) {
          var a = ev && ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('a') : null;
          if (!a) return;
          var href = a.getAttribute ? (a.getAttribute('href') || '') : '';
          var targetCheck = isAllowedSandboxClickTarget(href, d, endpoint, opts);
          if (!targetCheck.ok) return;
          ev.preventDefault();
          dispatchTrackedClick(targetCheck.url, opts.session, opts.config, Object.assign({}, opts, { endpoint: endpoint }));
        });
      }
      wireRichMediaControls(box, d, endpoint);
      if (!opts.deferVerification) {
        attachParentVerification(mount, d, endpoint);
      }
      return box;
    }
    var iframe = document.createElement('iframe');
    iframe.width = String(width);
    iframe.height = String(height);
    iframe.style.cssText = 'border:0;display:block;width:' + width + 'px;height:' + height + 'px;aspect-ratio:' + width + '/' + height + ';position:relative;z-index:1;';
    iframe.setAttribute('sandbox', 'allow-scripts allow-popups');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('data-testid', 'adsos-sandbox-frame');

    var expectedMsgOrigin = '*';
    var isolatedOrigin = opts.sandboxOrigin || d.sandboxOrigin || '';
    var remoteFrameUrl = isolatedOrigin
      ? buildSandboxFrameUrl(isolatedOrigin, d, typeof location !== 'undefined' ? location.origin : '')
      : (opts.useRemoteSandboxFrame && endpoint ? buildSandboxFrameUrl(endpoint, d, typeof location !== 'undefined' ? location.origin : '') : '');

    if (d.bundleUrl) {
      if (!endpoint) throw new Error('adsos: bundle creative requires endpoint');
      var bundleParsed = new URL(String(d.bundleUrl).replace(/\/+$/, '') + '/index.html', endpoint);
      if (bundleParsed.protocol !== 'http:' && bundleParsed.protocol !== 'https:') {
        throw new Error('adsos: unsafe bundleUrl scheme');
      }
      iframe.src = bundleParsed.toString();
      mount.appendChild(iframe);
      if (!opts.deferVerification) {
        attachParentVerification(mount, d, endpoint);
      }
      return iframe;
    }
    if (remoteFrameUrl) {
      iframe.setAttribute('data-isolation', 'isolated-origin');
      iframe.src = remoteFrameUrl;
      expectedMsgOrigin = new URL(remoteFrameUrl).origin;
    } else {
      iframe.setAttribute('data-isolation', 'srcdoc');
      iframe.srcdoc = wrapSandboxDocument(effectiveHtml, width, height, d.requestId || '');
      expectedMsgOrigin = 'null';
    }
    mount.appendChild(iframe);

    var rmProof = d && d.trackers && d.trackers.impression
      ? parseProofFromUrl(d.trackers.impression)
      : { rid: d && d.requestId ? d.requestId : '', exp: '', sig: '' };

    if (fmtTpl && (fmtTpl.format === 'parallax' || fmtTpl.format === 'interscroller') && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      var scrollSent = false;
      var onWinScroll = function () {
        if (scrollSent) return;
        scrollSent = true;
        emitInteractionBeacon(endpoint, '', rmProof, fmtTpl.format + '_scroll');
      };
      window.addEventListener('scroll', onWinScroll, { passive: true });
      parentScrollCleanup = function () {
        if (typeof window.removeEventListener === 'function') {
          window.removeEventListener('scroll', onWinScroll);
        }
      };
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && (endpoint || (d.trackers && d.trackers.click))) {
      var bridgeKey = '__adsosSandboxBridge__';
      if (typeof container[bridgeKey] === 'function') {
        window.removeEventListener('message', container[bridgeKey]);
      }
      var handler = function (ev) {
        var check = verifySandboxMessage(ev, iframe.contentWindow, expectedMsgOrigin, d.requestId || '');
        if (!check.ok) return;
        if (check.data.type === 'adsos-sandbox-interaction') {
          if (typeof check.data.height === 'number' && check.data.height > 0) {
            var nh = Math.min(2000, Math.max(20, Math.floor(check.data.height)));
            iframe.height = String(nh);
            if (iframe.style) iframe.style.height = nh + 'px';
            if (container.style) container.style.minHeight = nh + 'px';
          }
          if (check.data.interaction === 'skin_wallpaper_apply' && typeof document !== 'undefined' && document.body) {
            if (check.data.wallpaperColor) document.body.style.backgroundColor = String(check.data.wallpaperColor);
            var safeWp = sanitizeSafeHref(check.data.wallpaperImage);
            if (safeWp) {
              document.body.style.backgroundImage = 'url("' + safeWp + '")';
              document.body.style.backgroundRepeat = 'no-repeat';
              document.body.style.backgroundPosition = 'top center';
            }
          }
          emitInteractionBeacon(endpoint, '', rmProof, String(check.data.interaction || 'interaction'));
          return;
        }
        if (check.data.type !== 'adsos-sandbox-click') return;
        var targetCheck = isAllowedSandboxClickTarget(String(check.data.href || ''), d, endpoint, opts);
        if (!targetCheck.ok) return;
        dispatchTrackedClick(targetCheck.url, opts.session, opts.config, Object.assign({}, opts, { endpoint: endpoint }));
      };
      window.addEventListener('message', handler);
      container[bridgeKey] = handler;
    }
    if (!opts.deferVerification) {
      attachParentVerification(mount, d, endpoint);
    }
    return iframe;
  }

  function emitInteractionBeacon(endpoint, beaconUrl, proof, interactionName) {
    if (!beaconUrl && !endpoint) return;
    if (typeof fetch !== 'function') return;
    var url = beaconUrl || buildEndpointUrl(endpoint, SDK_PATHS.events);
    try {
      void fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          request_id: proof && proof.rid ? proof.rid : '',
          event_type: 'interaction',
          interaction: interactionName,
          exp: proof && proof.exp ? proof.exp : '',
          sig: proof && proof.sig ? proof.sig : '',
        }),
      });
    } catch (_) {
      // ignore beacon errors
    }
  }

  function wireRichMediaControls(rootNode, decision, endpoint) {
    if (!rootNode || typeof rootNode.querySelector !== 'function') return;
    var tplEl = rootNode.querySelector('[data-adsos-template]');
    if (!tplEl) return;
    var tpl = tplEl.getAttribute('data-adsos-template');
    var beaconUrl = tplEl.getAttribute('data-adsos-beacon') || '';
    var proof = decision && decision.trackers && decision.trackers.impression
      ? parseProofFromUrl(decision.trackers.impression)
      : { rid: decision && decision.requestId ? decision.requestId : '', exp: '', sig: '' };

    if (tpl === 'expandable') {
      var btn = tplEl.querySelector('.adsos-rm-expand-btn');
      var expanded = false;
      var ch = parseInt(tplEl.getAttribute('data-collapsed-height') || '90', 10);
      var eh = parseInt(tplEl.getAttribute('data-expanded-height') || '320', 10);
      if (btn) {
        btn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          expanded = !expanded;
          tplEl.style.height = (expanded ? eh : ch) + 'px';
          btn.textContent = expanded ? 'Collapse' : 'Expand';
          emitInteractionBeacon(endpoint, beaconUrl, proof, expanded ? 'expand' : 'collapse');
        });
      }
    } else if (tpl === 'carousel') {
      var track = tplEl.querySelector('.adsos-rm-carousel-track');
      if (track) {
        track.addEventListener('scroll', function () {
          emitInteractionBeacon(endpoint, beaconUrl, proof, 'carousel_slide');
        }, { passive: true });
      }
    } else if (tpl === 'parallax' || tpl === 'interscroller') {
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        var fired = false;
        window.addEventListener('scroll', function () {
          if (fired) return;
          fired = true;
          emitInteractionBeacon(endpoint, beaconUrl, proof, tpl + '_scroll');
        }, { passive: true });
      }
    } else if (tpl === 'skin_wallpaper' && typeof document !== 'undefined' && document.body) {
      var wpImg = tplEl.getAttribute('data-wallpaper-image');
      var wpColor = tplEl.getAttribute('data-wallpaper-color');
      if (wpColor) document.body.style.backgroundColor = wpColor;
      if (wpImg) {
        document.body.style.backgroundImage = 'url("' + wpImg + '")';
        document.body.style.backgroundRepeat = 'no-repeat';
        document.body.style.backgroundPosition = 'top center';
      }
      emitInteractionBeacon(endpoint, beaconUrl, proof, 'skin_wallpaper_apply');
    }
  }

  /**
   * Gate impression & viewability strictly on real DOM asset load (<img> / <iframe>)
   * so broken or timed-out creatives call releaseOnNoRender instead of emitting rendered.
   */
  function observeAdRender(renderedNode, callbacks, options) {
    var cb = callbacks || {};
    var opts = options || {};
    var timeoutMs = typeof opts.renderTimeoutMs === 'number' && opts.renderTimeoutMs > 0 ? opts.renderTimeoutMs : DEFAULT_TIMEOUT_MS;
    var settled = false;
    var timer = null;

    function finish(ok, reason) {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (ok) {
        if (typeof cb.onLoaded === 'function') cb.onLoaded();
      } else {
        if (typeof cb.onError === 'function') cb.onError(reason || 'asset_load_failed');
      }
    }

    if (!renderedNode) {
      finish(false, 'empty_render_node');
      return { cancel: function () { settled = true; } };
    }

    var targets = [];
    var tag = renderedNode.tagName ? String(renderedNode.tagName).toUpperCase() : '';
    if (tag === 'IFRAME' || tag === 'IMG') {
      targets.push(renderedNode);
    } else if (typeof renderedNode.querySelectorAll === 'function') {
      var list = renderedNode.querySelectorAll('img,iframe');
      for (var i = 0; i < list.length; i++) targets.push(list[i]);
    }

    if (targets.length === 0) {
      Promise.resolve().then(function () { finish(true); });
      return { cancel: function () { settled = true; } };
    }

    var remaining = targets.length;
    timer = setTimeout(function () {
      finish(false, 'asset_load_timeout');
    }, timeoutMs);

    function markOneLoaded() {
      remaining--;
      if (remaining <= 0) finish(true);
    }

    for (var j = 0; j < targets.length; j++) {
      (function (el) {
        var elTag = el.tagName ? String(el.tagName).toUpperCase() : '';
        if (elTag === 'IMG' && el.complete) {
          if (el.naturalWidth > 0) {
            markOneLoaded();
          } else {
            finish(false, 'asset_broken_image');
          }
          return;
        }
        if (typeof el.addEventListener !== 'function') {
          markOneLoaded();
          return;
        }
        el.addEventListener('load', function onLoad() {
          if (elTag === 'IMG' && typeof el.naturalWidth === 'number' && el.naturalWidth === 0) {
            finish(false, 'asset_broken_image');
            return;
          }
          markOneLoaded();
        }, { once: true });
        el.addEventListener('error', function onErr() {
          finish(false, 'asset_load_error');
        }, { once: true });
      })(targets[j]);
    }

    return {
      cancel: function () {
        settled = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
    };
  }

  /**
   * Two-phase real MRC viewability observer:
   *  - Phase 1: when visible ratio >= threshold while page is visible, fires onFirstViewable(ratioBps)
   *    so the server anchors server_first_viewable_at.
   *  - Phase 2: after continuous minVisibleMs >= threshold while visible, fires onViewable(ratioBps, continuousMs).
   */
  function observeContinuousViewability(element, callbacks, options) {
    if (!element || typeof IntersectionObserver === 'undefined') {
      return { disconnect: function () {} };
    }
    var opts = options || {};
    var threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.5;
    var minVisibleMs = typeof opts.minVisibleMs === 'number' ? opts.minVisibleMs : 1000;
    // Small safety margin absorbs setTimeout timer clamping and Phase-1/2 RTT skew
    // so server-anchored elapsedMs and client continuous_visible_ms both clear minVisibleMs.
    var marginMs = typeof opts.clockMarginMs === 'number' ? Math.max(0, opts.clockMarginMs) : (minVisibleMs >= 500 ? 50 : 0);
    var targetMs = minVisibleMs + marginMs;
    var continuousStart = null;
    var anchored = false;
    var anchorPending = false;
    var anchorAckAt = null;
    var firstViewableClientMs = 0;
    var done = false;
    var lastRatio = 0;
    var lastRatioBps = 0;
    var timer = null;

    function pageVisible() {
      return typeof document === 'undefined' ? true : document.visibilityState === 'visible';
    }

    function clearTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function onAnchorSettled() {
      anchorPending = false;
      anchorAckAt = Date.now();
      evaluate();
    }

    function evaluate() {
      if (done) return;
      lastRatioBps = Math.round(lastRatio * 10000);
      if (callbacks && typeof callbacks.onRatioChange === 'function') {
        callbacks.onRatioChange(lastRatioBps);
      }
      if (lastRatio >= threshold && pageVisible()) {
        if (continuousStart === null) {
          continuousStart = Date.now();
          if (!anchored) {
            anchored = true;
            firstViewableClientMs = continuousStart;
            if (callbacks && typeof callbacks.onFirstViewable === 'function') {
              var anchorRes = callbacks.onFirstViewable(lastRatioBps);
              if (anchorRes && typeof anchorRes.then === 'function') {
                anchorPending = true;
                anchorRes.then(onAnchorSettled, onAnchorSettled);
              } else {
                anchorAckAt = Date.now();
              }
            } else {
              anchorAckAt = Date.now();
            }
          }
        }
        if (anchorPending) return;
        if (!timer) {
          var baseStart = anchorAckAt !== null && anchorAckAt > continuousStart ? anchorAckAt : continuousStart;
          var remaining = Math.max(0, targetMs - (Date.now() - baseStart));
          timer = setTimeout(function () {
            timer = null;
            if (done || anchorPending) return;
            if (lastRatio >= threshold && pageVisible() && continuousStart !== null) {
              var now = Date.now();
              var curBase = anchorAckAt !== null && anchorAckAt > continuousStart ? anchorAckAt : continuousStart;
              if (now - curBase < targetMs) {
                evaluate();
                return;
              }
              done = true;
              observer.disconnect();
              var elapsed = now - continuousStart;
              lastRatioBps = Math.round(lastRatio * 10000);
              if (callbacks && typeof callbacks.onViewable === 'function') {
                callbacks.onViewable(lastRatioBps, elapsed);
              }
            }
          }, remaining);
        }
      } else {
        continuousStart = null;
        clearTimer();
      }
    }

    var observer = new IntersectionObserver(
      function (entries) {
        for (var i = 0; i < entries.length; i++) {
          lastRatio = entries[i].intersectionRatio;
          evaluate();
        }
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] }
    );
    observer.observe(element);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', evaluate);
    }

    return {
      getLastVisibleRatioBps: function () { return lastRatioBps; },
      getFirstViewableClientMs: function () { return firstViewableClientMs; },
      disconnect: function () {
        clearTimer();
        observer.disconnect();
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', evaluate);
        }
      },
    };
  }

  function createPublisherSdk(config, transport) {
    if (!config || !config.siteId || !config.zoneId) {
      throw new Error('siteId and zoneId are required');
    }
    var send = transport || createBrowserTransport(config.endpoint, { timeoutMs: config.timeoutMs, fetchImpl: config.fetchImpl });
    var session = {};

    async function fetchConfig() {
      return send(SDK_PATHS.sdkConfig, undefined, 'GET');
    }

    async function requestAd(ctx) {
      var c = ctx || {};
      var requestId = c.requestId || randomId('req');
      var probe = await collectProbeEvidence(config, c);
      var pageCtx = collectContextualSignals();
      var brandId = c.brandId || c.brand_id || config.brandId || config.brand_id || '';
      var dev = Object.assign({}, c.device || {});
      var cfgLocale = c.locale || config.locale || '';
      if (cfgLocale === 'auto' && typeof navigator !== 'undefined' && navigator.language) {
        cfgLocale = navigator.language;
      }
      if (!dev.language && cfgLocale && cfgLocale !== 'auto') {
        dev.language = cfgLocale;
      }
      var payload = {
        requestId: requestId,
        brand_id: brandId || undefined,
        siteId: config.siteId,
        zoneId: config.zoneId,
        publisherId: config.publisherId || '',
        pageUrl: c.pageUrl || (typeof location !== 'undefined' ? location.href : ''),
        userAgent: c.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        device: dev,
        geo: c.geo || {},
        keywords: c.keywords || [],
        pageTitle: c.pageTitle || pageCtx.pageTitle || undefined,
        metaKeywords: c.metaKeywords || (pageCtx.metaKeywords.length ? pageCtx.metaKeywords : undefined),
        pageSnippet: c.pageSnippet || pageCtx.pageSnippet || undefined,
        bcat: Array.isArray(c.bcat) ? c.bcat : undefined,
        badv: Array.isArray(c.badv) ? c.badv : undefined,
        bapp: Array.isArray(c.bapp) ? c.bapp : undefined,
        consent: normalizeConsent(c.consent || config.consent),
        userKey: c.userKey || '',
        sessionId: c.sessionId || '',
        probe_session_id: probe.probe_session_id || undefined,
        sealed_evidence: probe.sealed_evidence || undefined,
        presentation: c.presentation || '',
        format: c.format || '',
      };
      var reqHeaders = {};
      if (brandId) reqHeaders['X-AdsOS-Brand-ID'] = brandId;
      if (probe.probe_session_id) reqHeaders['X-Adsos-Probe-Session'] = probe.probe_session_id;
      if (probe.sealed_evidence) reqHeaders['X-Adsos-Sealed-Evidence'] = probe.sealed_evidence;
      var res = await send(SDK_PATHS.adRequest, payload, 'POST', { headers: reqHeaders });
      if (res.ok && res.data && res.data.decision) {
        var d = res.data.decision;
        var trk = d.trackers || {};
        session = {
          requestId: d.requestId || requestId,
          decision: d,
          probeSessionId: probe.probe_session_id || '',
          sealedEvidence: probe.sealed_evidence || '',
          impProof: parseProofFromUrl(trk.impression || ''),
          viewProof: parseProofFromUrl(trk.viewability || ''),
          clickProof: parseProofFromUrl(trk.click || ''),
          viewAnchorSig: '',
          firstViewableAt: '',
          lastVisibleRatioBps: null,
          firstViewableClientMs: 0,
        };
      }
      return res;
    }

    async function trackBatch(items) {
      var probe = await collectProbeEvidence(config, {
        probe_session_id: session.probeSessionId,
        sealed_evidence: session.sealedEvidence,
      });
      var events = (items || []).map(function (ev) {
        var proof =
          ev.event_type === 'viewability'
            ? session.viewProof
            : ev.event_type === 'click'
              ? session.clickProof
              : session.impProof;
        proof = proof || {};
        var merged = Object.assign(
          {
            request_id: ev.request_id || session.requestId || proof.rid || '',
            exp: ev.exp || proof.exp || '',
            sig: ev.sig || proof.sig || '',
          },
          ev
        );
        if (!merged.probe_session_id && probe.probe_session_id) {
          merged.probe_session_id = probe.probe_session_id;
        }
        if (!merged.sealed_evidence && probe.sealed_evidence) {
          merged.sealed_evidence = probe.sealed_evidence;
        }
        return merged;
      });
      var reqHeaders = {};
      if (probe.probe_session_id) reqHeaders['X-Adsos-Probe-Session'] = probe.probe_session_id;
      if (probe.sealed_evidence) reqHeaders['X-Adsos-Sealed-Evidence'] = probe.sealed_evidence;
      return send(SDK_PATHS.eventsBatch, { events: events }, 'POST', { headers: reqHeaders });
    }

    async function trackImpression(extra) {
      return trackBatch([Object.assign({ event_type: 'impression' }, extra || {})]);
    }

    async function trackViewability(visibleRatioBps, continuousVisibleMs, extra) {
      if (typeof visibleRatioBps === 'number' && visibleRatioBps >= 0) {
        session.lastVisibleRatioBps = visibleRatioBps;
        if (!session.firstViewableClientMs && visibleRatioBps > 0) {
          session.firstViewableClientMs = Date.now();
        }
      }
      var body = Object.assign(
        {
          event_type: 'viewability',
          visible_ratio_bps: visibleRatioBps,
          continuous_visible_ms: continuousVisibleMs || 0,
          page_visible: typeof document === 'undefined' ? true : document.visibilityState === 'visible',
          occluded: false,
        },
        extra || {}
      );
      if (session.viewAnchorSig) {
        body.view_anchor_sig = session.viewAnchorSig;
        body.first_viewable_at = session.firstViewableAt;
      }
      var res = await trackBatch([body]);
      if (res.ok && res.data && Array.isArray(res.data.results) && res.data.results[0]) {
        var first = res.data.results[0];
        if (first.view_anchor_sig) {
          session.viewAnchorSig = first.view_anchor_sig;
          session.firstViewableAt = first.first_viewable_at || '';
        }
      }
      return res;
    }

    async function releaseOnNoRender(reason) {
      if (!session.requestId || !session.impProof || !session.impProof.sig) {
        return { ok: false, error: 'no_active_session' };
      }
      return send(
        SDK_PATHS.reservationRelease,
        {
          request_id: session.requestId,
          exp: session.impProof.exp,
          sig: session.impProof.sig,
          reason: reason || 'no_render',
        },
        'POST'
      );
    }

    async function requestSpc(slots, ctx) {
      var c = ctx || {};
      var probe = await collectProbeEvidence(config, c);
      var brandId = c.brandId || c.brand_id || config.brandId || config.brand_id || '';
      var dev = Object.assign({}, c.device || {});
      var cfgLocale = c.locale || config.locale || '';
      if (cfgLocale === 'auto' && typeof navigator !== 'undefined' && navigator.language) {
        cfgLocale = navigator.language;
      }
      if (!dev.language && cfgLocale && cfgLocale !== 'auto') {
        dev.language = cfgLocale;
      }
      var payload = {
        brand_id: brandId || undefined,
        siteId: config.siteId,
        publisherId: config.publisherId || '',
        pageUrl: c.pageUrl || (typeof location !== 'undefined' ? location.href : ''),
        referrer: c.referrer || (typeof document !== 'undefined' ? document.referrer : ''),
        userAgent: c.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        device: dev,
        geo: c.geo || {},
        keywords: c.keywords || [],
        customKv: c.customKv || undefined,
        consent: normalizeConsent(c.consent || config.consent),
        userKey: c.userKey || '',
        sessionId: c.sessionId || '',
        probe_session_id: probe.probe_session_id || undefined,
        sealed_evidence: probe.sealed_evidence || undefined,
        slots: Array.isArray(slots) ? slots : [],
      };
      var reqHeaders = {};
      if (brandId) reqHeaders['X-AdsOS-Brand-ID'] = brandId;
      return send(SDK_PATHS.spc, payload, 'POST', { headers: reqHeaders });
    }

    async function subscribePush(opts) {
      var o = opts || {};
      if (!o.consentGranted) return { ok: false, error: 'consent_required' };
      var sub = o.subscription;
      if (!sub && typeof navigator !== 'undefined' && navigator.serviceWorker && typeof PushManager !== 'undefined') {
        var keyRes = await send(SDK_PATHS.pushVapidKey + (o.brandId ? '?brand_id=' + encodeURIComponent(o.brandId) : ''), undefined, 'GET');
        if (!keyRes.ok || !keyRes.data || !keyRes.data.public_key_b64url) return keyRes;
        var reg = await navigator.serviceWorker.register(o.swPath || SDK_PATHS.sw);
        var pmSub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyRes.data.public_key_b64url),
        });
        sub = pmSub.toJSON();
      }
      if (!sub || !sub.endpoint) return { ok: false, error: 'subscription_unavailable' };
      return send(SDK_PATHS.pushSubscribe, {
        brand_id: o.brandId || '',
        endpoint_url: sub.endpoint,
        keys: sub.keys || {},
        zone_id: config.zoneId || '',
        campaign_id: o.campaignId || '',
        consent_granted: true,
        topics: Array.isArray(o.topics) ? o.topics : undefined,
      }, 'POST');
    }

    async function unsubscribePush(opts) {
      var o = opts || {};
      return send(SDK_PATHS.pushUnsubscribe, {
        brand_id: o.brandId || '',
        subscription_id: o.subscriptionId || '',
        endpoint_url: o.endpointUrl || '',
      }, 'DELETE');
    }

    async function reportAdFeedback(feedback) {
      var fb = feedback || {};
      var d = session.decision || {};
      var brandId = fb.brandId || fb.brand_id || config.brandId || config.brand_id || d.brandId || d.brand_id || '';
      var payload = {
        request_id: fb.request_id || fb.requestId || session.requestId || d.requestId || '',
        campaign_id: fb.campaign_id || fb.campaignId || d.campaignId || '',
        creative_id: fb.creative_id || fb.creativeId || d.creativeId || '',
        advertiser_id: fb.advertiser_id || fb.advertiserId || d.advertiserId || '',
        publisher_id: fb.publisher_id || fb.publisherId || config.publisherId || '',
        zone_id: fb.zone_id || fb.zoneId || config.zoneId || '',
        site_id: fb.site_id || fb.siteId || config.siteId || '',
        reason_code: fb.reason_code || fb.reasonCode || (fb.action === 'mute' ? 'repetitive' : 'other'),
        action: fb.action || 'report',
        comment: fb.comment || '',
        page_url: fb.page_url || fb.pageUrl || (typeof location !== 'undefined' ? location.href : ''),
        user_key: fb.user_key || fb.userKey || '',
      };
      if (brandId) payload.brand_id = brandId;
      var reqHeaders = {};
      if (brandId) reqHeaders['X-AdsOS-Brand-ID'] = brandId;
      return send(SDK_PATHS.adFeedback, payload, 'POST', { headers: reqHeaders });
    }

    async function submitCmpReceipt(receipt) {
      var rc = receipt || {};
      var brandId = rc.brandId || rc.brand_id || config.brandId || config.brand_id || '';
      var payload = Object.assign({}, rc, {
        site_id: rc.site_id || rc.siteId || config.siteId || '',
        zone_id: rc.zone_id || rc.zoneId || config.zoneId || '',
      });
      delete payload.brandId;
      if (brandId) payload.brand_id = brandId;
      else delete payload.brand_id;
      var reqHeaders = {};
      if (brandId) reqHeaders['X-AdsOS-Brand-ID'] = brandId;
      return send(SDK_PATHS.cmpReceipt, payload, 'POST', { headers: reqHeaders });
    }

    return {
      version: SDK_VERSION,
      fetchConfig: fetchConfig,
      requestAd: requestAd,
      requestSpc: requestSpc,
      subscribePush: subscribePush,
      unsubscribePush: unsubscribePush,
      trackBatch: trackBatch,
      trackImpression: trackImpression,
      trackViewability: trackViewability,
      releaseOnNoRender: releaseOnNoRender,
      reportAdFeedback: reportAdFeedback,
      submitCmpReceipt: submitCmpReceipt,
      observeContinuousViewability: observeContinuousViewability,
      renderAd: function (el, decision, opts) {
        return renderAd(el, decision || session.decision, config.endpoint, Object.assign({ session: session, config: config }, opts || {}));
      },
      observeAdRender: observeAdRender,
      getSession: function () {
        return session;
      },
    };
  }

  var AdsOS = {
    version: SDK_VERSION,
    init: function (config) {
      var slot = null;
      if (config && config.slot && typeof config.slot === 'object') {
        slot = config.slot;
      } else if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
        slot = document.querySelector((config && config.slot) || '[data-adsos-zone="' + (config && config.zoneId) + '"], [data-zone="' + (config && config.zoneId) + '"]');
      }
      if (!slot) return Promise.resolve({ ok: false, error: 'slot_not_found' });
      var sdk = createPublisherSdk(config);
      return sdk.requestAd().then(function (res) {
        var topPassback = Boolean(res && res.ok && res.data && (res.data.passback === true || res.data.passback_html));
        var d = res && res.data && res.data.decision ? res.data.decision : null;
        var decPassback = Boolean(d && (d.passback === true || d.passbackHtml || d.passback_html));
        if (res && res.ok && (topPassback || decPassback) && !(d && d.html)) {
          var pbHtml = (res.data && (res.data.passback_html || res.data.passbackHtml)) || (d && (d.passbackHtml || d.passback_html)) || '';
          var pbDecision = Object.assign({}, d || {}, { passback: true, passbackHtml: pbHtml });
          sdk.renderAd(slot, pbDecision, config.renderOptions || {});
          slot.setAttribute('data-filled', '0');
          slot.setAttribute('data-passback', '1');
          return res;
        }
        if (!res.ok || !d) {
          slot.setAttribute('data-filled', '0');
          return res;
        }
        var renderOpts = Object.assign({
          brandId: config.brandId || config.brand_id || '',
          siteId: config.siteId || '',
          zoneId: config.zoneId || '',
          publisherId: config.publisherId || '',
          fetchImpl: config.fetchImpl,
          enableFeedback: true,
          session: sdk.getSession(),
          config: config,
        }, config.renderOptions || {}, { deferVerification: true });
        var node = sdk.renderAd(slot, d, renderOpts);
        slot.setAttribute('data-campaign-id', d.campaignId || '');
        observeAdRender(node, {
          onLoaded: function () {
            slot.setAttribute('data-filled', '1');
            slot.setAttribute('data-rendered', '1');
            void sdk.trackImpression({ rendered: true });
            attachParentVerification(slot, d, config.endpoint);
            var area = (d.width || 300) * (d.height || 250);
            var isVideo = d.kind === 'video';
            var activeSess = sdk.getSession();
            observeContinuousViewability(slot, {
              onRatioChange: function (ratioBps) {
                if (activeSess) activeSess.lastVisibleRatioBps = ratioBps;
              },
              onFirstViewable: function (ratioBps) {
                if (activeSess) {
                  activeSess.lastVisibleRatioBps = ratioBps;
                  if (!activeSess.firstViewableClientMs) activeSess.firstViewableClientMs = Date.now();
                }
                return sdk.trackViewability(ratioBps, 0);
              },
              onViewable: function (ratioBps, elapsedMs) {
                if (activeSess) activeSess.lastVisibleRatioBps = ratioBps;
                return sdk.trackViewability(ratioBps, elapsedMs);
              },
            }, {
              threshold: area >= 242500 ? 0.3 : 0.5,
              minVisibleMs: isVideo ? 2000 : 1000,
            });
          },
          onError: function (reason) {
            slot.setAttribute('data-filled', '0');
            slot.setAttribute('data-rendered', '0');
            void sdk.releaseOnNoRender(reason);
          },
        }, config);
        return res;
      });
    },
  };

  return {
    SDK_VERSION: SDK_VERSION,
    SDK_PATHS: SDK_PATHS,
    SANDBOX_MSG_SCHEMA: SANDBOX_MSG_SCHEMA,
    FORMAT_TEMPLATES: FORMAT_TEMPLATES,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
    AdsOS: AdsOS,
    createPublisherSdk: createPublisherSdk,
    createBrowserTransport: createBrowserTransport,
    collectProbeEvidence: collectProbeEvidence,
    parseProofFromUrl: parseProofFromUrl,
    normalizeConsent: normalizeConsent,
    observeContinuousViewability: observeContinuousViewability,
    observeAdRender: observeAdRender,
    renderAd: renderAd,
    renderPassbackHtml: renderPassbackHtml,
    renderComplianceChrome: renderComplianceChrome,
    isAllowedSandboxClickTarget: isAllowedSandboxClickTarget,
    dispatchTrackedClick: dispatchTrackedClick,
    wrapSandboxDocument: wrapSandboxDocument,
    stripExternalScripts: stripExternalScripts,
    extractVerificationFromHtml: extractVerificationFromHtml,
    resolveVerificationConfig: resolveVerificationConfig,
    buildFormatTemplate: buildFormatTemplate,
    buildEndpointUrl: buildEndpointUrl,
    buildSandboxFrameUrl: buildSandboxFrameUrl,
    verifySandboxMessage: verifySandboxMessage,
    collectContextualSignals: collectContextualSignals,
  };
});
