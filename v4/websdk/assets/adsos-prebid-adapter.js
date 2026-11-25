/* AdsOS 4.0 Prebid.js Banner Bid Adapter — targets POST /v1/prebid/bid (or /v1/openrtb2/bid). */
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
    if (Array.isArray(bid.sizes)) {
      return bid.sizes;
    }
    return [];
  }

  function buildRequests(validBidRequests, bidderRequest) {
    if (!Array.isArray(validBidRequests) || validBidRequests.length === 0) return null;
    var first = validBidRequests[0].params;
    var base = String(first.endpoint).replace(/\/$/, '');
    var url = base.indexOf('/v1/prebid/bid') >= 0 ? base : base + '/v1/prebid/bid';
    var payload = {
      siteId: first.siteId,
      publisherId: first.publisherId || '',
      pageUrl: (bidderRequest && bidderRequest.refererInfo && bidderRequest.refererInfo.page) || (typeof location !== 'undefined' ? location.href : ''),
      bids: validBidRequests.map(function (b) {
        return {
          bidId: b.bidId,
          zoneId: b.params.zoneId,
          sizes: extractSizes(b),
          bidFloor: typeof b.params.bidFloor === 'number' ? b.params.bidFloor : 0,
          mediaType: 'banner',
        };
      }),
    };
    if (bidderRequest && bidderRequest.gdprConsent && bidderRequest.gdprConsent.gdprApplies === true) {
      payload.gdprConsent = {
        gdprApplies: true,
        consentString: bidderRequest.gdprConsent.consentString || '',
      };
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
      return {
        requestId: b.requestId,
        cpm: b.cpm,
        currency: b.currency || 'USD',
        width: b.width || 0,
        height: b.height || 0,
        ad: b.ad || '',
        ttl: b.ttl || 60,
        netRevenue: b.netRevenue !== false,
        creativeId: b.creativeId || '',
        meta: b.meta || {},
      };
    });
  }

  var adsosBidAdapter = {
    code: 'adsos',
    supportedMediaTypes: ['banner'],
    isBidRequestValid: isBidRequestValid,
    buildRequests: buildRequests,
    interpretResponse: interpretResponse,
  };

  return { adsosBidAdapter: adsosBidAdapter };
});
