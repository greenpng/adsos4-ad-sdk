/* AdsOS 4.0 VAST 4.2 / VMAP / OM SDK / SIMID Video Helper — supports in_stream, out_stream, in_banner, rewarded.
 * Supports VAST 4.2 <Wrapper> unrolling (bounded hops + SSRF/URL validation), VMAP break scheduling,
 * <AdVerifications> Open Measurement hooks, SIMID postMessage handshake, and signed /v1/vast/event beacons.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AdsOSVast = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var PLACEMENTS = ['in_stream', 'out_stream', 'in_banner', 'rewarded'];
  var MAX_WRAPPER_DEPTH = 3;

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

  function buildVastUrl(endpoint, params) {
    var placement = params && params.placement ? params.placement : 'in_stream';
    if (PLACEMENTS.indexOf(placement) < 0) {
      throw new Error('unsupported VAST placement: ' + placement);
    }
    var q = new URLSearchParams();
    if (params && params.brandId) q.set('brand_id', params.brandId);
    q.set('site', params.siteId || '');
    q.set('zone', params.zoneId || '');
    if (params.publisherId) q.set('pub', params.publisherId);
    q.set('placement', placement);
    if (params.userKey) q.set('user', params.userKey);
    if (params.consent && params.consent.region) q.set('consent_region', params.consent.region);
    if (params.consent && params.consent.tcf) q.set('tcf', params.consent.tcf);
    if (params.consent && params.consent.gpp) q.set('gpp', params.consent.gpp);
    if (params.consent && (params.consent.gppSid || params.consent.gpp_sid)) {
      var sid = params.consent.gppSid || params.consent.gpp_sid;
      q.set('gpp_sid', Array.isArray(sid) ? sid.join(',') : String(sid));
    }
    if (params.consent && params.consent.gpc) q.set('gpc', 'true');
    return buildEndpointUrl(endpoint, '/v1/vast?' + q.toString());
  }

  function buildVmapUrl(endpoint, params) {
    var p = params || {};
    var q = new URLSearchParams();
    if (p && p.brandId) q.set('brand_id', p.brandId);
    q.set('site', p.siteId || '');
    q.set('zone', p.zoneId || '');
    if (p.publisherId) q.set('pub', p.publisherId);
    if (p.midrollOffsets) q.set('midroll_offsets', String(p.midrollOffsets));
    if (p.consent && p.consent.region) q.set('consent_region', p.consent.region);
    if (p.consent && p.consent.tcf) q.set('tcf', p.consent.tcf);
    if (p.consent && p.consent.gpp) q.set('gpp', p.consent.gpp);
    if (p.consent && (p.consent.gppSid || p.consent.gpp_sid)) {
      var sid = p.consent.gppSid || p.consent.gpp_sid;
      q.set('gpp_sid', Array.isArray(sid) ? sid.join(',') : String(sid));
    }
    if (p.consent && p.consent.gpc) q.set('gpc', 'true');
    return buildEndpointUrl(endpoint, '/v1/vmap?' + q.toString());
  }

  function decodeXmlEntities(s) {
    return String(s || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .trim();
  }

  function extractTag(xml, tag) {
    var re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
    var m = String(xml || '').match(re);
    return m ? decodeXmlEntities(m[1]) : '';
  }

  function extractAllTags(xml, tag) {
    var out = [];
    var re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'gi');
    var m;
    while ((m = re.exec(String(xml || ''))) !== null) {
      var val = decodeXmlEntities(m[1]);
      if (val) out.push(val);
    }
    return out;
  }

  function extractTrackingUrls(xml) {
    var out = {};
    var re = /<Tracking\s+event="([^"]+)"[^>]*>([\s\S]*?)<\/Tracking>/gi;
    var m;
    while ((m = re.exec(String(xml || ''))) !== null) {
      out[m[1]] = decodeXmlEntities(m[2]);
    }
    return out;
  }

  function extractAdVerifications(xml) {
    var out = [];
    var vRe = /<Verification\b([^>]*)>([\s\S]*?)<\/Verification>/gi;
    var m;
    while ((m = vRe.exec(String(xml || ''))) !== null) {
      var attrs = m[1] || '';
      var body = m[2] || '';
      var vendorMatch = attrs.match(/vendor="([^"]+)"/i);
      var jsMatch = body.match(/<JavaScriptResource\b([^>]*)>([\s\S]*?)<\/JavaScriptResource>/i);
      var frameworkMatch = jsMatch ? (jsMatch[1] || '').match(/apiFramework="([^"]+)"/i) : null;
      var paramsMatch = body.match(/<VerificationParameters[^>]*>([\s\S]*?)<\/VerificationParameters>/i);
      out.push({
        vendor: vendorMatch ? decodeXmlEntities(vendorMatch[1]) : '',
        apiFramework: frameworkMatch ? decodeXmlEntities(frameworkMatch[1]) : 'omid',
        javaScriptResource: jsMatch ? decodeXmlEntities(jsMatch[2]) : '',
        verificationParameters: paramsMatch ? decodeXmlEntities(paramsMatch[1]) : '',
      });
    }
    return out;
  }

  function parseVastTimeSeconds(raw, totalDurationSec) {
    var s = String(raw || '').trim();
    if (!s) return null;
    if (s.endsWith('%')) {
      var pct = parseFloat(s.slice(0, -1));
      if (!isNaN(pct) && pct >= 0 && totalDurationSec > 0) {
        return Math.round(((pct / 100) * totalDurationSec) * 1000) / 1000;
      }
      return null;
    }
    if (/^\d+(?:\.\d+)?s$/i.test(s)) {
      var secVal = parseFloat(s.slice(0, -1));
      return isNaN(secVal) ? null : secVal;
    }
    if (/^\d+(?:\.\d+)?$/.test(s)) {
      var numVal = parseFloat(s);
      return isNaN(numVal) ? null : numVal;
    }
    var parts = s.split(':');
    if (parts.length === 3) {
      var hms = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
      return isNaN(hms) ? null : hms;
    }
    if (parts.length === 2) {
      var ms = Number(parts[0]) * 60 + Number(parts[1]);
      return isNaN(ms) ? null : ms;
    }
    return null;
  }

  function sanitizeVastHref(raw) {
    var s = String(raw || '').trim();
    if (!s || /[\u0000-\u001F\u007F]/.test(s)) return '';
    if (s.charAt(0) === '/' && s.charAt(1) !== '/' && s.charAt(1) !== '\\') return s;
    if (/^https?:\/\//i.test(s)) return s;
    return '';
  }

  function parseVastXml(xml) {
    var text = String(xml || '');
    var impressions = extractAllTags(text, 'Impression');
    var simidMatch = text.match(/<InteractiveCreativeFile\b[^>]*apiFramework="SIMID"[^>]*>([\s\S]*?)<\/InteractiveCreativeFile>/i);
    var linearMatch = text.match(/<Linear\b([^>]*)>/i);
    var skipAttrMatch = linearMatch ? (linearMatch[1] || '').match(/\bskipoffset\s*=\s*"([^"]+)"/i) : null;
    var durationStr = extractTag(text, 'Duration');
    var durationSec = parseVastTimeSeconds(durationStr, 0);
    var skipRaw = skipAttrMatch ? decodeXmlEntities(skipAttrMatch[1]) : '';
    var skipOffsetSec = skipRaw ? parseVastTimeSeconds(skipRaw, durationSec || 0) : null;
    return {
      isWrapper: /<Wrapper\b/i.test(text) && !/<InLine\b/i.test(text),
      wrapperUri: extractTag(text, 'VASTAdTagURI'),
      impression: impressions[0] || '',
      impressions: impressions,
      error: extractTag(text, 'Error'),
      duration: durationStr,
      durationSec: durationSec,
      skipOffset: skipRaw,
      skipOffsetSec: skipOffsetSec,
      skippable: skipOffsetSec !== null && skipOffsetSec >= 0,
      mediaUrl: extractTag(text, 'MediaFile'),
      clickThrough: extractTag(text, 'ClickThrough'),
      tracking: extractTrackingUrls(text),
      verifications: extractAdVerifications(text),
      simidUrl: simidMatch ? decodeXmlEntities(simidMatch[1]) : '',
    };
  }

  function isAllowedVastWrapperUrl(rawUrl, opts) {
    try {
      var u = new URL(String(rawUrl || ''));
      if (u.protocol !== 'https:' && !(opts && opts.allowHttp && u.protocol === 'http:')) {
        return false;
      }
      var host = String(u.hostname || '').toLowerCase();
      if (!host) return false;
      if (!(opts && opts.allowPrivate)) {
        if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0') return false;
        if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host)) return false;
        if (host.endsWith('.internal') || host.endsWith('.local')) return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  async function resolveVastXml(xmlOrUrl, opts) {
    var options = opts || {};
    var maxDepth = typeof options.maxDepth === 'number' && options.maxDepth > 0 ? options.maxDepth : MAX_WRAPPER_DEPTH;
    var send = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var visited = {};
    var wrapperImps = [];
    var wrapperErrors = [];
    var wrapperTracking = {};
    var wrapperVerifications = [];

    var currentXml = '';
    var input = String(xmlOrUrl || '').trim();
    if (input.indexOf('<') === 0) {
      currentXml = input;
    } else {
      if (!send) throw new Error('fetch unavailable for VAST URL');
      visited[input] = true;
      var initRes = await send(input, { method: 'GET' });
      if (!initRes || !initRes.ok) throw new Error('VAST fetch failed');
      currentXml = await initRes.text();
    }

    var parsed = parseVastXml(currentXml);
    var depth = 0;
    while (parsed.isWrapper) {
      if (depth >= maxDepth) {
        throw new Error('VAST wrapper max depth exceeded');
      }
      var nextUri = parsed.wrapperUri;
      if (!nextUri || !isAllowedVastWrapperUrl(nextUri, options)) {
        throw new Error('VAST wrapper URI invalid or blocked');
      }
      if (visited[nextUri]) {
        throw new Error('VAST wrapper cycle detected');
      }
      visited[nextUri] = true;
      wrapperImps = wrapperImps.concat(parsed.impressions || []);
      if (parsed.error) wrapperErrors.push(parsed.error);
      Object.keys(parsed.tracking || {}).forEach(function (k) {
        if (!wrapperTracking[k]) wrapperTracking[k] = [];
        wrapperTracking[k].push(parsed.tracking[k]);
      });
      wrapperVerifications = wrapperVerifications.concat(parsed.verifications || []);

      if (!send) throw new Error('fetch unavailable for VAST wrapper unrolling');
      var wRes = await send(nextUri, { method: 'GET' });
      if (!wRes || !wRes.ok) throw new Error('VAST wrapper fetch failed');
      currentXml = await wRes.text();
      parsed = parseVastXml(currentXml);
      depth++;
    }

    parsed.impressions = wrapperImps.concat(parsed.impressions || []);
    parsed.impression = parsed.impressions[0] || '';
    parsed.wrapperErrors = wrapperErrors;
    parsed.wrapperDepth = depth;
    parsed.verifications = wrapperVerifications.concat(parsed.verifications || []);
    parsed.wrapperTracking = wrapperTracking;
    return parsed;
  }

  function parseVmapOffsetSeconds(offsetStr, totalDurationSec) {
    var s = String(offsetStr || '').trim().toLowerCase();
    if (!s || s === 'start') return { type: 'preroll', seconds: 0 };
    if (s === 'end') return { type: 'postroll', seconds: Infinity };
    if (s.endsWith('%')) {
      var pct = parseFloat(s.slice(0, -1));
      if (!isNaN(pct) && totalDurationSec > 0) {
        return { type: 'midroll', seconds: (pct / 100) * totalDurationSec };
      }
    }
    var parts = s.split(':');
    if (parts.length === 3) {
      var secs = Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
      if (!isNaN(secs)) return { type: secs <= 0 ? 'preroll' : 'midroll', seconds: secs };
    }
    return { type: 'midroll', seconds: 0 };
  }

  function parseVmapXml(xml) {
    var breaks = [];
    var re = /<(?:vmap:)?AdBreak\b([^>]*)>([\s\S]*?)<\/(?:vmap:)?AdBreak>/gi;
    var m;
    while ((m = re.exec(String(xml || ''))) !== null) {
      var attrs = m[1] || '';
      var body = m[2] || '';
      var offMatch = attrs.match(/timeOffset="([^"]+)"/i);
      var idMatch = attrs.match(/breakId="([^"]+)"/i);
      var typeMatch = attrs.match(/breakType="([^"]+)"/i);
      var tagUri = extractTag(body, '(?:vmap:)?AdTagURI');
      breaks.push({
        breakId: idMatch ? decodeXmlEntities(idMatch[1]) : 'break_' + (breaks.length + 1),
        breakType: typeMatch ? decodeXmlEntities(typeMatch[1]) : 'linear',
        timeOffset: offMatch ? decodeXmlEntities(offMatch[1]) : 'start',
        adTagUri: tagUri,
      });
    }
    return breaks;
  }

  function createVmapScheduler(vmapXml, onBreak, opts) {
    var breaks = parseVmapXml(vmapXml);
    var fired = {};
    function trigger(b) {
      if (fired[b.breakId]) return;
      fired[b.breakId] = true;
      if (typeof onBreak === 'function') onBreak(b);
    }
    return {
      breaks: breaks,
      start: function (durationSec) {
        for (var i = 0; i < breaks.length; i++) {
          var p = parseVmapOffsetSeconds(breaks[i].timeOffset, durationSec || 0);
          if (p.type === 'preroll') trigger(breaks[i]);
        }
      },
      onTimeUpdate: function (currentTimeSec, durationSec) {
        for (var i = 0; i < breaks.length; i++) {
          if (fired[breaks[i].breakId]) continue;
          var p = parseVmapOffsetSeconds(breaks[i].timeOffset, durationSec || 0);
          if (p.type === 'midroll' && currentTimeSec >= p.seconds) {
            trigger(breaks[i]);
          }
        }
      },
      onEnded: function () {
        for (var i = 0; i < breaks.length; i++) {
          var p = parseVmapOffsetSeconds(breaks[i].timeOffset, 0);
          if (p.type === 'postroll') trigger(breaks[i]);
        }
      },
    };
  }

  function createSimidSession(targetWin, opts) {
    var options = opts || {};
    var sessionId = options.sessionId || ('simid_' + Date.now().toString(36));
    var ready = false;
    var expectedOrigin = options.expectedOrigin || '*';

    function post(type, args) {
      if (!targetWin || typeof targetWin.postMessage !== 'function') return;
      targetWin.postMessage({
        sessionId: sessionId,
        type: type,
        args: args || {},
        timestamp: Date.now(),
      }, expectedOrigin);
    }

    function handleMessage(ev) {
      if (!ev || !ev.data || typeof ev.data !== 'object') return;
      if (expectedOrigin !== '*' && ev.origin && ev.origin !== expectedOrigin) return;
      var msg = ev.data;
      if (!msg.type || String(msg.type).indexOf('SIMID:') !== 0) return;
      if (msg.type === 'SIMID:Session:createSession') {
        ready = true;
        post('SIMID:Player:init', { creativeData: options.creativeData || {}, environmentData: options.environmentData || {} });
      } else if (msg.type === 'SIMID:Creative:requestPause' && typeof options.onPause === 'function') {
        options.onPause();
      } else if (msg.type === 'SIMID:Creative:requestResume' && typeof options.onResume === 'function') {
        options.onResume();
      } else if (msg.type === 'SIMID:Creative:reportTracking' && typeof options.onTracking === 'function') {
        options.onTracking(msg.args || {});
      }
    }

    return {
      sessionId: sessionId,
      isReady: function () { return ready; },
      handleMessage: handleMessage,
      post: post,
    };
  }

  function bindVideoPlayer(videoEl, parsedVast, fetchImpl, opts) {
    var send = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var options = opts || {};
    var fired = {};
    var interrupted = false;

    function dispatchOm(evName) {
      var vers = (parsedVast && parsedVast.verifications) || [];
      if (vers.length === 0) return;
      if (typeof options.onOmEvent === 'function') {
        options.onOmEvent(evName, vers);
      }
      if (typeof globalThis !== 'undefined' && globalThis.OmidSessionClient && typeof globalThis.OmidSessionClient.recordEvent === 'function') {
        globalThis.OmidSessionClient.recordEvent(evName, vers);
      }
    }

    function fire(evName) {
      if (!send || fired[evName] || interrupted) return;
      var urls = [];
      if (evName === 'impression') {
        urls = (parsedVast.impressions && parsedVast.impressions.length > 0) ? parsedVast.impressions : (parsedVast.impression ? [parsedVast.impression] : []);
      } else {
        if (parsedVast.wrapperTracking && Array.isArray(parsedVast.wrapperTracking[evName])) {
          urls = urls.concat(parsedVast.wrapperTracking[evName]);
        }
        if (parsedVast.tracking && parsedVast.tracking[evName]) {
          urls.push(parsedVast.tracking[evName]);
        }
      }
      if (urls.length === 0) return;
      fired[evName] = true;
      dispatchOm(evName);
      for (var i = 0; i < urls.length; i++) {
        void send(urls[i], { method: 'GET', keepalive: true });
      }
    }

    function onPlay() {
      fire('impression');
      fire('start');
    }
    function onTimeUpdate() {
      if (!videoEl.duration || videoEl.duration <= 0) return;
      var pct = videoEl.currentTime / videoEl.duration;
      if (pct >= 0.25) fire('firstQuartile');
      if (pct >= 0.5) fire('midpoint');
      if (pct >= 0.75) fire('thirdQuartile');
    }
    function onEnded() {
      if (!interrupted) fire('complete');
    }
    // MB-AD-07: use server-signed interrupt/error URLs directly without mutating signed query parameters.
    function interrupt() {
      if (interrupted || fired.complete) return;
      interrupted = true;
      var interruptUrl = parsedVast && parsedVast.tracking && parsedVast.tracking.interrupt;
      if (send && interruptUrl) {
        fired.interrupt = true;
        void send(interruptUrl, { method: 'GET', keepalive: true });
      }
    }
    function onError() {
      if (interrupted || fired.complete) return;
      interrupted = true;
      var errorUrl = (parsedVast && parsedVast.tracking && parsedVast.tracking.error) || (parsedVast && parsedVast.error) || (parsedVast && parsedVast.tracking && parsedVast.tracking.interrupt);
      if (send && errorUrl) {
        fired.error = true;
        void send(errorUrl, { method: 'GET', keepalive: true });
      }
    }

    function skip() {
      if (interrupted || fired.complete) return false;
      interrupted = true;
      fire('skip');
      if (typeof options.onSkip === 'function') {
        options.onSkip();
      }
      return true;
    }

    var ctrlHandle = null;
    if (options.controlsContainer && typeof document !== 'undefined') {
      ctrlHandle = attachVideoControls(options.controlsContainer, videoEl, parsedVast, Object.assign({}, options, {
        onSkip: function () {
          skip();
        },
      }));
    }

    if (videoEl && typeof videoEl.addEventListener === 'function') {
      videoEl.addEventListener('play', onPlay);
      videoEl.addEventListener('timeupdate', onTimeUpdate);
      videoEl.addEventListener('ended', onEnded);
      videoEl.addEventListener('error', onError);
    }

    return {
      skip: skip,
      interrupt: interrupt,
      error: onError,
      disconnect: function () {
        if (ctrlHandle && typeof ctrlHandle.disconnect === 'function') {
          ctrlHandle.disconnect();
        }
        if (videoEl && typeof videoEl.removeEventListener === 'function') {
          videoEl.removeEventListener('play', onPlay);
          videoEl.removeEventListener('timeupdate', onTimeUpdate);
          videoEl.removeEventListener('ended', onEnded);
          videoEl.removeEventListener('error', onError);
        }
      },
    };
  }

  function attachVideoControls(container, videoEl, parsedVast, opts) {
    if (!container || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return { disconnect: function () {} };
    }
    var options = opts || {};
    var send = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var skipSec = parsedVast && typeof parsedVast.skipOffsetSec === 'number' && parsedVast.skipOffsetSec >= 0
      ? parsedVast.skipOffsetSec
      : (typeof options.minSkipSec === 'number' ? options.minSkipSec : null);

    var bar = document.createElement('div');
    bar.setAttribute('data-adsos-vast-controls', '1');
    bar.style.cssText = 'position:relative;z-index:2147483647;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:4px 8px;background:rgba(15,23,42,.82);color:#fff;font:12px/1.3 system-ui,sans-serif;';

    var left = document.createElement('span');
    left.style.cssText = 'display:inline-flex;align-items:center;gap:8px;';
    var adLabel = document.createElement('span');
    adLabel.textContent = (options.i18n && options.i18n.ad_label) || 'Ad';
    left.appendChild(adLabel);

    var safeWhy = sanitizeVastHref(options.whyThisAdUrl);
    if (safeWhy) {
      var why = document.createElement('a');
      why.href = safeWhy;
      why.target = '_blank';
      why.rel = 'noopener noreferrer';
      why.textContent = (options.i18n && options.i18n.why_this_ad) || 'Why this ad';
      why.style.cssText = 'color:#93c5fd;text-decoration:underline;min-height:24px;display:inline-flex;align-items:center;';
      left.appendChild(why);
    }

    var right = document.createElement('span');
    right.style.cssText = 'display:inline-flex;align-items:center;gap:8px;';

    var reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.setAttribute('data-adsos-vast-feedback', '1');
    reportBtn.textContent = (options.i18n && options.i18n.report_ad) || 'Report / Mute';
    reportBtn.style.cssText = 'background:transparent;border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:4px;padding:2px 8px;cursor:pointer;font-size:11px;min-height:24px;';
    reportBtn.onclick = function () {
      var ep = String(options.endpoint || '').trim();
      var brandId = options.brandId || options.brand_id || '';
      var payload = {
        request_id: options.requestId || '',
        campaign_id: options.campaignId || '',
        creative_id: options.creativeId || '',
        zone_id: options.zoneId || '',
        site_id: options.siteId || '',
        reason_code: 'repetitive',
        action: 'mute',
      };
      if (brandId) payload.brand_id = brandId;
      var headers = { 'Content-Type': 'application/json' };
      if (brandId) headers['X-AdsOS-Brand-ID'] = brandId;
      if (send && ep) {
        try {
          void send(buildEndpointUrl(ep, '/v1/public/ad-feedback'), { method: 'POST', headers: headers, keepalive: true, body: JSON.stringify(payload) });
        } catch (_) {}
      }
      if (videoEl && typeof videoEl.pause === 'function') videoEl.pause();
      if (typeof options.onFeedback === 'function') options.onFeedback(payload);
      container.innerHTML = '';
      var badge = document.createElement('div');
      badge.setAttribute('data-adsos-feedback-confirmed', '1');
      badge.textContent = (options.i18n && options.i18n.feedback_submitted) || 'Feedback received. Ad hidden.';
      container.appendChild(badge);
    };
    right.appendChild(reportBtn);

    var skipBtn = null;
    function updateSkipState() {
      if (!skipBtn || skipSec === null) return;
      var cur = videoEl && typeof videoEl.currentTime === 'number' ? videoEl.currentTime : 0;
      var rem = Math.max(0, Math.ceil(skipSec - cur));
      if (rem <= 0) {
        skipBtn.disabled = false;
        skipBtn.textContent = (options.i18n && options.i18n.skip_ad) || 'Skip Ad';
      } else {
        skipBtn.disabled = true;
        skipBtn.textContent = ((options.i18n && options.i18n.skip_ad) || 'Skip Ad') + ' (' + rem + 's)';
      }
    }

    if (skipSec !== null) {
      skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.setAttribute('data-adsos-vast-skip', '1');
      skipBtn.style.cssText = 'background:#f8fafc;color:#0f172a;border:0;border-radius:4px;padding:2px 10px;cursor:pointer;font-weight:600;min-width:24px;min-height:24px;';
      updateSkipState();
      skipBtn.onclick = function () {
        if (skipBtn.disabled) return;
        if (send && parsedVast) {
          var skipUrls = [];
          if (parsedVast.wrapperTracking && Array.isArray(parsedVast.wrapperTracking.skip)) {
            skipUrls = skipUrls.concat(parsedVast.wrapperTracking.skip);
          }
          if (parsedVast.tracking && parsedVast.tracking.skip) {
            skipUrls.push(parsedVast.tracking.skip);
          }
          for (var i = 0; i < skipUrls.length; i++) {
            void send(skipUrls[i], { method: 'GET', keepalive: true });
          }
        }
        if (videoEl && typeof videoEl.pause === 'function') videoEl.pause();
        if (typeof options.onSkip === 'function') options.onSkip();
        container.innerHTML = '';
        if (container.style) container.style.display = 'none';
      };
      right.appendChild(skipBtn);
      if (videoEl && typeof videoEl.addEventListener === 'function') {
        videoEl.addEventListener('timeupdate', updateSkipState);
      }
    }

    bar.appendChild(left);
    bar.appendChild(right);
    container.appendChild(bar);

    return {
      bar: bar,
      skipButton: skipBtn,
      reportButton: reportBtn,
      updateSkipState: updateSkipState,
      disconnect: function () {
        if (videoEl && typeof videoEl.removeEventListener === 'function') {
          videoEl.removeEventListener('timeupdate', updateSkipState);
        }
      },
    };
  }

  return {
    PLACEMENTS: PLACEMENTS,
    MAX_WRAPPER_DEPTH: MAX_WRAPPER_DEPTH,
    buildVastUrl: buildVastUrl,
    buildVmapUrl: buildVmapUrl,
    buildEndpointUrl: buildEndpointUrl,
    parseVastTimeSeconds: parseVastTimeSeconds,
    parseVastXml: parseVastXml,
    resolveVastXml: resolveVastXml,
    isAllowedVastWrapperUrl: isAllowedVastWrapperUrl,
    parseVmapXml: parseVmapXml,
    createVmapScheduler: createVmapScheduler,
    createSimidSession: createSimidSession,
    bindVideoPlayer: bindVideoPlayer,
    attachVideoControls: attachVideoControls,
  };
});
