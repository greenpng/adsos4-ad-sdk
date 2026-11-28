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
    eventsBatch: '/v1/events/batch',
    events: '/v1/events',
    sdkConfig: '/v1/sdk/config',
    vast: '/v1/vast',
    vastEvent: '/v1/vast/event',
    reservationRelease: '/v1/reservations/release',
  };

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
    return {
      region: (c.region || 'NONE').toUpperCase(),
      tcf: c.tcf || undefined,
      gpp: c.gpp || undefined,
      ccpa: c.ccpa || undefined,
      purposeConsents: Array.isArray(c.purposeConsents) ? c.purposeConsents.slice() : undefined,
      withdrawn: Boolean(c.withdrawn),
      denied: Boolean(c.denied),
    };
  }

  function stripInlineScripts(html) {
    return String(html || '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<script\b[^>]*\/?>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src|action|formaction)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]*)/gi, '$1="#"');
  }

  function wrapSandboxDocument(html, width, height) {
    var csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; media-src https: data: blob:; connect-src 'none'; frame-ancestors 'none'";
    var bridgeOrigin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
    var bridge =
      '<script>(function(){document.addEventListener("click",function(ev){' +
      'var a=ev.target&&ev.target.closest?ev.target.closest("a"):null;if(!a)return;' +
      'ev.preventDefault();ev.stopPropagation();' +
      'try{parent.postMessage({type:"adsos-sandbox-click",href:a.getAttribute("href")||"",ts:Date.now()},"' +
      bridgeOrigin +
      '");}catch(e){}},true);})();<\/script>';
    return (
      '<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
      csp +
      '"><base target="_blank"><style>html,body{margin:0;padding:0;width:' +
      width +
      'px;height:' +
      height +
      'px;overflow:hidden}</style></head><body>' +
      String(html || '') +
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

  function renderAd(container, decision, endpoint) {
    var width = decision.width && decision.width > 0 ? decision.width : 300;
    var height = decision.height && decision.height > 0 ? decision.height : 250;
    container.innerHTML = '';
    if (decision.sandbox === false) {
      var box = document.createElement('div');
      box.setAttribute('data-testid', 'adsos-inline-creative');
      box.setAttribute('data-isolation', 'inline');
      box.style.cssText = 'width:' + width + 'px;height:' + height + 'px;overflow:hidden';
      box.innerHTML = stripInlineScripts(decision.html || '');
      container.append(box);
      return box;
    }
    var iframe = document.createElement('iframe');
    iframe.width = String(width);
    iframe.height = String(height);
    iframe.setAttribute('sandbox', 'allow-scripts allow-popups');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.setAttribute('data-testid', 'adsos-sandbox-frame');
    if (decision.bundleUrl) {
      if (!endpoint) throw new Error('adsos: bundle creative requires endpoint');
      iframe.src = new URL(String(decision.bundleUrl).replace(/\/+$/, '') + '/index.html', endpoint).toString();
      container.append(iframe);
      return iframe;
    }
    iframe.srcdoc = wrapSandboxDocument(decision.html || '', width, height);
    container.append(iframe);

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && endpoint) {
      var epOrigin = new URL(endpoint, location.href).origin;
      var bridgeKey = '__adsosSandboxBridge__';
      if (typeof container[bridgeKey] === 'function') {
        window.removeEventListener('message', container[bridgeKey]);
      }
      var handler = function (ev) {
        if (!ev.data || ev.data.type !== 'adsos-sandbox-click') return;
        if (ev.source !== iframe.contentWindow) return;
        var href = String(ev.data.href || '');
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
    return iframe;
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
      var payload = {
        requestId: requestId,
        siteId: config.siteId,
        zoneId: config.zoneId,
        publisherId: config.publisherId || '',
        pageUrl: c.pageUrl || (typeof location !== 'undefined' ? location.href : ''),
        userAgent: c.userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
        device: c.device || {},
        geo: c.geo || {},
        keywords: c.keywords || [],
        consent: normalizeConsent(c.consent || config.consent),
        userKey: c.userKey || '',
        sessionId: c.sessionId || '',
        probe_session_id: probe.probe_session_id || undefined,
        sealed_evidence: probe.sealed_evidence || undefined,
        presentation: c.presentation || '',
        format: c.format || '',
      };
      var reqHeaders = {};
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

    return {
      version: SDK_VERSION,
      fetchConfig: fetchConfig,
      requestAd: requestAd,
      trackBatch: trackBatch,
      trackImpression: trackImpression,
      trackViewability: trackViewability,
      releaseOnNoRender: releaseOnNoRender,
      observeContinuousViewability: observeContinuousViewability,
      renderAd: function (el, decision) {
        return renderAd(el, decision || session.decision, config.endpoint);
      },
      getSession: function () {
        return session;
      },
    };
  }

  var AdsOS = {
    version: SDK_VERSION,
    init: function (config) {
      var sdk = createPublisherSdk(config);
      var slot = typeof document !== 'undefined' ? document.querySelector(config.slot || '[data-zone="' + config.zoneId + '"]') : null;
      if (!slot) return Promise.resolve({ ok: false, error: 'slot_not_found' });
      return sdk.requestAd().then(function (res) {
        if (!res.ok || !res.data || !res.data.decision) {
          slot.setAttribute('data-filled', '0');
          return res;
        }
        var d = res.data.decision;
        sdk.renderAd(slot, d);
        slot.setAttribute('data-filled', '1');
        slot.setAttribute('data-campaign-id', d.campaignId || '');
        void sdk.trackImpression();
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
        return res;
      });
    },
  };

  return {
    SDK_VERSION: SDK_VERSION,
    SDK_PATHS: SDK_PATHS,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS,
    AdsOS: AdsOS,
    createPublisherSdk: createPublisherSdk,
    createBrowserTransport: createBrowserTransport,
    collectProbeEvidence: collectProbeEvidence,
    parseProofFromUrl: parseProofFromUrl,
    normalizeConsent: normalizeConsent,
    observeContinuousViewability: observeContinuousViewability,
    renderAd: renderAd,
    wrapSandboxDocument: wrapSandboxDocument,
  };
});
