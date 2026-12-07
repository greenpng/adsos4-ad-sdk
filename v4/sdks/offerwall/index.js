'use strict';

function buildOfferwallAdRequest(opts) {
  return {
    requestId: opts.requestId || 'ow_' + Date.now(),
    siteId: opts.siteId,
    zoneId: opts.zoneId,
    publisherId: opts.publisherId,
    presentation: opts.presentation || 'rewarded_card',
    userKey: opts.userId || opts.userKey || '',
    consent: opts.consent || { region: 'NONE', withdrawn: false, denied: false },
    device: { type: opts.deviceType || 'mobile', language: opts.language || 'en' }
  };
}

class AdsosOfferwallClient {
  constructor(endpoint) {
    this.endpoint = String(endpoint || '').replace(/\/+$/, '');
  }

  async _post(path, payload) {
    const res = await fetch(this.endpoint + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    return { status: res.status, body };
  }

  requestOffer(opts) {
    return this._post('/v1/ad/request', buildOfferwallAdRequest(opts));
  }

  submitTaskCallback(opts) {
    return this._post('/v1/offerwall/callback', {
      brand_id: opts.brandId || '',
      publisher_id: opts.publisherId,
      site_id: opts.siteId || '',
      zone_id: opts.zoneId || '',
      campaign_id: opts.campaignId || '',
      task_id: opts.taskId,
      user_id: opts.userId,
      nonce: opts.nonce,
      payout_micros: opts.payoutMicros || 0,
      currency: opts.currency || 'USD',
      signature: opts.signature || '',
    });
  }
}

module.exports = { AdsosOfferwallClient, buildOfferwallAdRequest };
