/* AdsOS 4.0 Prebid.js Multi-Format Bid Adapter — supports banner, native, video + GPP/CCPA/GPC + schain + currency. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.adsosPrebidAdapter = api.adsosBidAdapter;
    if (root.pbjs && typeof root.pbjs.registerBidAdapter === 'function') {
      root.pbjs.registerBidAdapter(api.adsosBidAdapter, 'adsos');
    } else if (root.pbjs && Array.isArray(root.pbjs.que)) {
      root.pbjs.que.push(function () {
        if (root.pbjs && typeof root.pbjs.registerBidAdapter === 'function') {
          root.pbjs.registerBidAdapter(api.adsosBidAdapter, 'adsos');
        }
      });
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  function isBidRequestValid(bid) {
    var p = bid && bid.params;
    return Boolean(
      p &&
        typeof p.endpoint === 'string' &&
        (p.endpoint.indexOf('https://') === 0 || p.endpoint.indexOf('http://') === 0) &&
        typeof p.siteId === 'string' &&
        p.siteId !== '' &&
        typeof p.zoneId === 'string' &&
        p.zoneId !== ''
    );
  }

  function extractSizes(bid) {
    if (bid.mediaTypes && bid.mediaTypes.banner && Array.isArray(bid.mediaTypes.banner.sizes)) {
      return bid.mediaTypes.banner.sizes;
    }
    if (bid.mediaTypes && bid.mediaTypes.video && Array.isArray(bid.mediaTypes.video.playerSize)) {
      var ps = bid.mediaTypes.video.playerSize;
      return Array.isArray(ps[0]) ? ps : [ps];
    }
    if (Array.isArray(bid.sizes)) {
      return bid.sizes;
    }
    return [];
  }

  function detectMediaType(bid) {
    if (bid.mediaTypes) {
      if (bid.mediaTypes.video) return 'video';
      if (bid.mediaTypes.native) return 'native';
      if (bid.mediaTypes.banner) return 'banner';
    }
    return 'banner';
  }

  function buildRequests(validBidRequests, bidderRequest) {
    if (!Array.isArray(validBidRequests) || validBidRequests.length === 0) return null;
    var first = validBidRequests[0].params;
    var base = String(first.endpoint).replace(/\/$/, '');
    var url = base.indexOf('/v1/prebid/bid') >= 0 ? base : base + '/v1/prebid/bid';
    var br = bidderRequest || {};
    var ortb2 = br.ortb2 || {};
    var currency =
      first.currency ||
      (Array.isArray(ortb2.cur) && ortb2.cur[0]) ||
      'USD';
    var schain =
      validBidRequests[0].schain ||
      (ortb2.source && ortb2.source.ext && ortb2.source.ext.schain) ||
      undefined;
    var navGpc = typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true;
    var ortbGpc = Boolean(ortb2.regs && ortb2.regs.ext && Number(ortb2.regs.ext.gpc) === 1);

    var payload = {
      siteId: first.siteId,
      publisherId: first.publisherId || '',
      pageUrl: (br.refererInfo && br.refererInfo.page) || (typeof location !== 'undefined' ? location.href : ''),
      currency: String(currency).toUpperCase(),
      bids: validBidRequests.map(function (b) {
        var mt = detectMediaType(b);
        return {
          bidId: b.bidId,
          zoneId: b.params.zoneId,
          sizes: extractSizes(b),
          bidFloor: typeof b.params.bidFloor === 'number' ? b.params.bidFloor : 0,
          bidFloorCurrency: (b.params.bidFloorCurrency || currency || 'USD').toUpperCase(),
          mediaType: mt,
          mediaTypes: b.mediaTypes || undefined,
        };
      }),
    };
    if (br.gdprConsent && (br.gdprConsent.gdprApplies === true || br.gdprConsent.consentString)) {
      payload.gdprConsent = {
        gdprApplies: Boolean(br.gdprConsent.gdprApplies),
        consentString: br.gdprConsent.consentString || '',
      };
    }
    if (br.uspConsent) {
      payload.uspConsent = String(br.uspConsent);
    }
    if (br.gppConsent && (br.gppConsent.gppString || Array.isArray(br.gppConsent.applicableSections))) {
      payload.gppString = br.gppConsent.gppString || '';
      if (Array.isArray(br.gppConsent.applicableSections)) {
        payload.gppSid = br.gppConsent.applicableSections.slice();
      }
    }
    if (navGpc || ortbGpc) {
      payload.gpc = true;
    }
    if (schain) {
      payload.schain = schain;
    }
    if (Array.isArray(ortb2.bcat) && ortb2.bcat.length > 0) {
      payload.bcat = ortb2.bcat.slice();
    } else if (Array.isArray(first.bcat) && first.bcat.length > 0) {
      payload.bcat = first.bcat.slice();
    }
    if (Array.isArray(ortb2.badv) && ortb2.badv.length > 0) {
      payload.badv = ortb2.badv.slice();
    } else if (Array.isArray(first.badv) && first.badv.length > 0) {
      payload.badv = first.badv.slice();
    }
    if (Array.isArray(ortb2.bapp) && ortb2.bapp.length > 0) {
      payload.bapp = ortb2.bapp.slice();
    } else if (Array.isArray(first.bapp) && first.bapp.length > 0) {
      payload.bapp = first.bapp.slice();
    }
    if (ortb2.site && Array.isArray(ortb2.site.cat) && ortb2.site.cat.length > 0) {
      payload.siteCategories = ortb2.site.cat.slice();
    }
    if (typeof document !== 'undefined' && document.title) {
      payload.pageTitle = String(document.title).slice(0, 256);
    }
    return {
      method: 'POST',
      url: url,
      data: JSON.stringify(payload),
      options: { contentType: 'application/json', withCredentials: false },
    };
  }

  function interpretResponse(serverResponse) {
    var body = serverResponse && serverResponse.body;
    if (!body || !Array.isArray(body.bids)) return [];
    return body.bids.map(function (b) {
      var mt = (b.meta && b.meta.mediaType) || (b.vastXml ? 'video' : b.native ? 'native' : 'banner');
      var item = {
        requestId: b.requestId,
        cpm: b.cpm,
        currency: b.currency || 'USD',
        width: b.width || 0,
        height: b.height || 0,
        ad: b.ad || '',
        ttl: b.ttl || 60,
        netRevenue: b.netRevenue !== false,
        creativeId: b.creativeId || '',
        mediaType: mt,
        meta: b.meta || {},
      };
      if (b.vastXml) item.vastXml = b.vastXml;
      if (b.native) item.native = b.native;
      if (b.nurl) item.nurl = b.nurl;
      if (b.trackers) item.trackers = b.trackers;
      return item;
    });
  }

  function hasSyncConsent(gdprConsent, uspConsent, gppConsent) {
    if (typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true) {
      return false;
    }
    if (gdprConsent && gdprConsent.gdprApplies === true) {
      if (!gdprConsent.consentString) return false;
      var pc = gdprConsent.vendorData && gdprConsent.vendorData.purpose && gdprConsent.vendorData.purpose.consents;
      if (pc && pc[1] === false) return false;
    }
    if (uspConsent && typeof uspConsent === 'string' && uspConsent.length >= 3 && uspConsent[2].toUpperCase() === 'Y') {
      return false;
    }
    if (gppConsent && gppConsent.gppString && Array.isArray(gppConsent.applicableSections) && gppConsent.applicableSections.length === 0) {
      return false;
    }
    return true;
  }

  function getUserSyncs(syncOptions, serverResponses, gdprConsent, uspConsent, gppConsent) {
    if (!hasSyncConsent(gdprConsent, uspConsent, gppConsent)) {
      return [];
    }
    var syncs = [];
    if (Array.isArray(serverResponses)) {
      for (var i = 0; i < serverResponses.length; i++) {
        var body = serverResponses[i] && serverResponses[i].body;
        if (body && Array.isArray(body.userSyncs)) {
          for (var j = 0; j < body.userSyncs.length; j++) {
            var s = body.userSyncs[j];
            if (!s || !s.url) continue;
            if (s.type === 'iframe' && syncOptions && syncOptions.iframeEnabled) {
              syncs.push({ type: 'iframe', url: s.url });
            } else if ((!s.type || s.type === 'image') && syncOptions && syncOptions.pixelEnabled) {
              syncs.push({ type: 'image', url: s.url });
            }
          }
        }
      }
    }
    return syncs;
  }

  function fireBeacon(url, body) {
    if (!url || typeof url !== 'string') return false;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        return navigator.sendBeacon(url, body ? JSON.stringify(body) : '');
      }
      if (typeof fetch === 'function') {
        var opts = body
          ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }
          : { method: 'GET', keepalive: true };
        fetch(url, opts).catch(function () {});
        return true;
      }
      if (!body && typeof Image !== 'undefined') {
        var img = new Image();
        img.src = url;
        return true;
      }
    } catch (_) {
      return false;
    }
    return false;
  }

  function onBidWon(bid) {
    if (!bid) return;
    var winUrl = bid.nurl || (bid.trackers && bid.trackers.impression) || (bid.meta && bid.meta.winNoticeUrl) || '';
    if (winUrl) {
      fireBeacon(winUrl);
    }
  }

  function onTimeout(timeoutData) {
    if (!timeoutData) return;
    var first = Array.isArray(timeoutData) ? timeoutData[0] : timeoutData;
    var telemetryUrl = first && first.params && first.params.telemetryUrl;
    if (telemetryUrl) {
      fireBeacon(telemetryUrl, { event: 'timeout', bidder: 'adsos', timeoutData: timeoutData });
    }
  }

  function onBidderError(errorData) {
    if (!errorData) return;
    var br = errorData.bidderRequest;
    var first = br && Array.isArray(br.bids) && br.bids[0];
    var telemetryUrl = (first && first.params && first.params.telemetryUrl) || (errorData.params && errorData.params.telemetryUrl);
    if (telemetryUrl) {
      fireBeacon(telemetryUrl, { event: 'bidder_error', bidder: 'adsos', status: errorData.error && errorData.error.status });
    }
  }

  var adsosBidAdapter = {
    code: 'adsos',
    gvlid: 755,
    supportedMediaTypes: ['banner', 'native', 'video'],
    isBidRequestValid: isBidRequestValid,
    buildRequests: buildRequests,
    interpretResponse: interpretResponse,
    getUserSyncs: getUserSyncs,
    onBidWon: onBidWon,
    onTimeout: onTimeout,
    onBidderError: onBidderError,
  };

  return { adsosBidAdapter: adsosBidAdapter };
});
