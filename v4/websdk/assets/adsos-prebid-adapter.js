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
      return item;
    });
  }

  var adsosBidAdapter = {
    code: 'adsos',
    supportedMediaTypes: ['banner', 'native', 'video'],
    isBidRequestValid: isBidRequestValid,
    buildRequests: buildRequests,
    interpretResponse: interpretResponse,
  };

  return { adsosBidAdapter: adsosBidAdapter };
});
