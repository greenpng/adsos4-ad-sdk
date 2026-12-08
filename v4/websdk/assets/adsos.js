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
      css: 'position:fixed;inset:0;z-index:2147483400;display:flex;justify-content:center;align-items:center;background:rgba(0,0,0,.85);',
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
      css: 'position:fixed;inset:0;z-index:2147483500;display:flex;justify-content:center;align-items:center;background:rgba(15,23,42,.82);',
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
      body =
        '<div data-adsos-native="1">' +
        '<div style="font-size:11px;color:#6b7280">Sponsored</div>' +
        '<div style="font-weight:600">' + escapeAttr(decision.title || '') + '</div>' +
        '<div style="font-size:13px">' + escapeAttr(decision.body || '') + '</div>' +
        '<span style="font-weight:600">' + escapeAttr(decision.cta || 'Learn more') + '</span>' +
        '</div>';
    }
    var closeBtn = tpl.dismissible
      ? '<button type="button" data-adsos-close="1" aria-label="Close ad" style="position:absolute;top:6px;right:8px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;border:0;background:rgba(0,0,0,.6);color:#fff;border-radius:12px;padding:2px 8px;font-size:12px">&times;</button>'
      : '';
    return {
      format: key,
      role: tpl.role,
      aspectRatio: aspect,
      style: tpl.css + 'aspect-ratio:' + aspect + ';',
      html: '<div data-adsos-format="' + escapeAttr(key) + '" role="' + tpl.role + '" style="' + tpl.css + 'aspect-ratio:' + aspect + ';">' + closeBtn + body + '</div>',
    };
  }

  function buildSandboxFrameUrl(sandboxOrigin, decision, parentOrigin) {
    if (!sandboxOrigin || !decision || !decision.trackers || !decision.trackers.impression) {
      return '';
    }
    var proof = parseProofFromUrl(decision.trackers.impression);
    if (!proof.rid || !proof.exp || !proof.sig) return '';
    var u = new URL(SDK_PATHS.sandboxFrame, String(sandboxOrigin).replace(/\/$/, ''));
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
    if (d.type !== 'adsos-sandbox-click' && d.type !== 'adsos-sandbox-pong' && d.type !== 'adsos-sandbox-resize') {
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
        var resolved = new URL(val || '/', endpoint);
        if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
        return resolved.toString();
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
      '<script>(function(){document.addEventListener("click",function(ev){' +
      'var a=ev.target&&ev.target.closest?ev.target.closest("a"):null;if(!a)return;' +
      'ev.preventDefault();ev.stopPropagation();' +
      'try{parent.postMessage({schema:"' + SANDBOX_MSG_SCHEMA + '",type:"adsos-sandbox-click",requestId:' + ridLit + ',href:a.getAttribute("href")||"",ts:Date.now()},"' +
      bridgeOrigin +
      '");}catch(e){}},true);})();<\/script>';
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
    var base = String(endpoint).replace(/\/$/, '');
    var fetchImpl = (options && options.fetchImpl) || (typeof fetch === 'function' ? fetch : null);
    var keepalive = Boolean(!options || options.keepalive !== false);
    var defaultTimeoutMs = options && typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;

    return async function send(path, payload, method, reqOptions) {
      if (!fetchImpl) return { ok: false, error: 'fetch_unavailable' };
      var url = path.indexOf('http') === 0 ? path : base + path;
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

  function renderComplianceChrome(container, decision) {
    if (!container || !decision || !decision.compliance || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    var c = decision.compliance;
    var safeWhyUrl = c.why_this_ad_required ? sanitizeSafeHref(c.why_this_ad_url) : '';
    var dnsIsBool = c.do_not_sell_link === true;
    var safeDnsUrl = typeof c.do_not_sell_link === 'string' ? sanitizeSafeHref(c.do_not_sell_link) : '';
    var showDns = dnsIsBool || Boolean(safeDnsUrl);
    if (!c.ad_label_required && !c.one_click_close_required && !safeWhyUrl && !c.ai_generated && !showDns) {
      return null;
    }
    var bar = document.createElement('div');
    bar.setAttribute('data-adsos-compliance', '1');
    bar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;font:11px/1.3 system-ui,sans-serif;color:#334155;background:#f8fafc;padding:2px 6px;border-bottom:1px solid #e2e8f0;';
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
    right.style.cssText = 'display:inline-flex;align-items:center;gap:8px;';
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
    if (c.one_click_close_required) {
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', 'Close ad');
      closeBtn.style.cssText = 'background:#e2e8f0;border:1px solid #94a3b8;border-radius:4px;color:#0f172a;cursor:pointer;font-size:13px;line-height:1;padding:2px 6px;min-width:24px;min-height:24px;display:inline-flex;align-items:center;justify-content:center;';
      closeBtn.onclick = function () {
        container.innerHTML = '';
        container.style.display = 'none';
      };
      right.appendChild(closeBtn);
    }
    bar.appendChild(right);
    container.appendChild(bar);
    return bar;
  }

  function renderAd(container, decision, endpoint, options) {
    var width = decision.width && decision.width > 0 ? decision.width : 300;
    var height = decision.height && decision.height > 0 ? decision.height : 250;
    var opts = options || {};
    container.innerHTML = '';
    // CLS protection: lock explicit aspect-ratio and minimum dimensions before render.
    if (container.style) {
      container.style.aspectRatio = width + ' / ' + height;
      container.style.minHeight = height + 'px';
    }
    var mount = container;
    renderComplianceChrome(container, decision);
    var fmtTpl = buildFormatTemplate(decision.presentation, decision, '');
    if (fmtTpl && typeof document !== 'undefined') {
      var wrapper = document.createElement('div');
      wrapper.setAttribute('data-adsos-format', fmtTpl.format);
      wrapper.setAttribute('role', fmtTpl.role);
      wrapper.style.cssText = fmtTpl.style;
      container.append(wrapper);
      mount = wrapper;
    }
    var useSandbox = opts.sandbox === true || decision.sandbox !== false;
    if (!useSandbox) {
      var box = document.createElement('div');
      box.setAttribute('data-testid', 'adsos-inline-creative');
      box.setAttribute('data-isolation', 'inline');
      box.style.cssText = 'width:' + width + 'px;height:' + height + 'px;aspect-ratio:' + width + '/' + height + ';overflow:hidden';
      box.innerHTML = stripInlineScripts(decision.html || '');
      mount.append(box);
      wireRichMediaControls(box, decision, endpoint);
      if (!opts.deferVerification) {
        attachParentVerification(mount, decision, endpoint);
      }
      return box;
    }
    var iframe = document.createElement('iframe');
    iframe.width = String(width);
    iframe.height = String(height);
    iframe.style.cssText = 'border:0;display:block;width:' + width + 'px;height:' + height + 'px;aspect-ratio:' + width + '/' + height + ';';
    iframe.setAttribute('sandbox', 'allow-scripts allow-popups');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('data-testid', 'adsos-sandbox-frame');

    var expectedMsgOrigin = '*';
    var isolatedOrigin = opts.sandboxOrigin || decision.sandboxOrigin || '';
    var remoteFrameUrl = isolatedOrigin
      ? buildSandboxFrameUrl(isolatedOrigin, decision, typeof location !== 'undefined' ? location.origin : '')
      : (opts.useRemoteSandboxFrame && endpoint ? buildSandboxFrameUrl(endpoint, decision, typeof location !== 'undefined' ? location.origin : '') : '');

    if (decision.bundleUrl) {
      if (!endpoint) throw new Error('adsos: bundle creative requires endpoint');
      var bundleParsed = new URL(String(decision.bundleUrl).replace(/\/+$/, '') + '/index.html', endpoint);
      if (bundleParsed.protocol !== 'http:' && bundleParsed.protocol !== 'https:') {
        throw new Error('adsos: unsafe bundleUrl scheme');
      }
      iframe.src = bundleParsed.toString();
      mount.append(iframe);
      if (!opts.deferVerification) {
        attachParentVerification(mount, decision, endpoint);
      }
      return iframe;
    }
    if (remoteFrameUrl) {
      iframe.setAttribute('data-isolation', 'isolated-origin');
      iframe.src = remoteFrameUrl;
      expectedMsgOrigin = new URL(remoteFrameUrl).origin;
    } else {
      iframe.setAttribute('data-isolation', 'srcdoc');
      iframe.srcdoc = wrapSandboxDocument(decision.html || '', width, height, decision.requestId || '');
      expectedMsgOrigin = 'null';
    }
    mount.append(iframe);

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && endpoint) {
      var epOrigin = new URL(endpoint, location.href).origin;
      var bridgeKey = '__adsosSandboxBridge__';
      if (typeof container[bridgeKey] === 'function') {
        window.removeEventListener('message', container[bridgeKey]);
      }
      var handler = function (ev) {
        var check = verifySandboxMessage(ev, iframe.contentWindow, expectedMsgOrigin, decision.requestId || '');
        if (!check.ok || check.data.type !== 'adsos-sandbox-click') return;
        var href = String(check.data.href || '');
        if (!href) return;
        try {
          var target = new URL(href, location.href);
          if (target.protocol !== 'https:' && target.protocol !== 'http:') return;
          if (target.origin !== epOrigin) return;
          if (target.pathname !== '/v1/click' && target.pathname !== '/v1/track/click') return;
          window.location.href = target.toString();
        } catch (_) {
          // ignore malformed href
        }
      };
      window.addEventListener('message', handler);
      container[bridgeKey] = handler;
    }
    if (!opts.deferVerification) {
      attachParentVerification(mount, decision, endpoint);
    }
    return iframe;
  }

  function emitInteractionBeacon(endpoint, beaconUrl, proof, interactionName) {
    if (!beaconUrl && !endpoint) return;
    if (typeof fetch !== 'function') return;
    var url = beaconUrl || (String(endpoint).replace(/\/$/, '') + SDK_PATHS.events);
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
    var done = false;
    var lastRatio = 0;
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
      if (lastRatio >= threshold && pageVisible()) {
        if (continuousStart === null) {
          continuousStart = Date.now();
          if (!anchored) {
            anchored = true;
            if (callbacks && typeof callbacks.onFirstViewable === 'function') {
              var anchorRes = callbacks.onFirstViewable(Math.round(lastRatio * 10000));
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
              if (callbacks && typeof callbacks.onViewable === 'function') {
                callbacks.onViewable(Math.round(lastRatio * 10000), elapsed);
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
      observeContinuousViewability: observeContinuousViewability,
      renderAd: function (el, decision, opts) {
        return renderAd(el, decision || session.decision, config.endpoint, opts);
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
        if (!res.ok || !res.data || !res.data.decision) {
          slot.setAttribute('data-filled', '0');
          return res;
        }
        var d = res.data.decision;
        var renderOpts = Object.assign({}, config.renderOptions || {}, { deferVerification: true });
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
            observeContinuousViewability(slot, {
              onFirstViewable: function (ratioBps) {
                return sdk.trackViewability(ratioBps, 0);
              },
              onViewable: function (ratioBps, elapsedMs) {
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
    renderComplianceChrome: renderComplianceChrome,
    wrapSandboxDocument: wrapSandboxDocument,
    stripExternalScripts: stripExternalScripts,
    extractVerificationFromHtml: extractVerificationFromHtml,
    resolveVerificationConfig: resolveVerificationConfig,
    buildFormatTemplate: buildFormatTemplate,
    buildSandboxFrameUrl: buildSandboxFrameUrl,
    verifySandboxMessage: verifySandboxMessage,
    collectContextualSignals: collectContextualSignals,
  };
});
