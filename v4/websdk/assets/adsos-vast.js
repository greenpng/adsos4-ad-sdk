/* AdsOS 4.0 VAST 3.0 Video Helper — supports in_stream, out_stream, in_banner, rewarded.
 * Requests GET /v1/vast and emits signed quartile/completion/interrupt beacons to /v1/vast/event.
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

  function buildVastUrl(endpoint, params) {
    var base = String(endpoint || '').replace(/\/$/, '');
    var placement = params && params.placement ? params.placement : 'in_stream';
    if (PLACEMENTS.indexOf(placement) < 0) {
      throw new Error('unsupported VAST placement: ' + placement);
    }
    var q = new URLSearchParams();
    q.set('site', params.siteId || '');
    q.set('zone', params.zoneId || '');
    if (params.publisherId) q.set('pub', params.publisherId);
    q.set('placement', placement);
    if (params.userKey) q.set('user', params.userKey);
    if (params.consent && params.consent.region) q.set('consent_region', params.consent.region);
    if (params.consent && params.consent.tcf) q.set('tcf', params.consent.tcf);
    if (params.consent && params.consent.gpp) q.set('gpp', params.consent.gpp);
    return base + '/v1/vast?' + q.toString();
  }

  function extractTag(xml, tag) {
    var re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
    var m = String(xml || '').match(re);
    return m ? m[1].trim().replace(/&amp;/g, '&') : '';
  }

  function extractTrackingUrls(xml) {
    var out = {};
    var re = /<Tracking\s+event="([^"]+)">([\s\S]*?)<\/Tracking>/gi;
    var m;
    while ((m = re.exec(String(xml || ''))) !== null) {
      out[m[1]] = m[2].trim().replace(/&amp;/g, '&');
    }
    return out;
  }

  function parseVastXml(xml) {
    return {
      impression: extractTag(xml, 'Impression'),
      error: extractTag(xml, 'Error'),
      duration: extractTag(xml, 'Duration'),
      mediaUrl: extractTag(xml, 'MediaFile'),
      clickThrough: extractTag(xml, 'ClickThrough'),
      tracking: extractTrackingUrls(xml),
    };
  }

  function bindVideoPlayer(videoEl, parsedVast, fetchImpl) {
    var send = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var fired = {};
    var interrupted = false;

    function fire(evName) {
      if (!send || fired[evName] || interrupted) return;
      var url = evName === 'impression' ? parsedVast.impression : parsedVast.tracking && parsedVast.tracking[evName];
      if (!url) return;
      fired[evName] = true;
      void send(url, { method: 'GET', keepalive: true });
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

    if (videoEl && typeof videoEl.addEventListener === 'function') {
      videoEl.addEventListener('play', onPlay);
      videoEl.addEventListener('timeupdate', onTimeUpdate);
      videoEl.addEventListener('ended', onEnded);
      videoEl.addEventListener('error', onError);
    }

    return {
      interrupt: interrupt,
      error: onError,
      disconnect: function () {
        if (videoEl && typeof videoEl.removeEventListener === 'function') {
          videoEl.removeEventListener('play', onPlay);
          videoEl.removeEventListener('timeupdate', onTimeUpdate);
          videoEl.removeEventListener('ended', onEnded);
          videoEl.removeEventListener('error', onError);
        }
      },
    };
  }

  return {
    PLACEMENTS: PLACEMENTS,
    buildVastUrl: buildVastUrl,
    parseVastXml: parseVastXml,
    bindVideoPlayer: bindVideoPlayer,
  };
});
