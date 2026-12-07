'use strict';

function buildMiniAppAdRequest(opts) {
  return {
    requestId: opts.requestId || 'tt_' + Date.now(),
    siteId: opts.siteId,
    zoneId: opts.zoneId,
    publisherId: opts.publisherId,
    userKey: opts.openId || opts.userKey || '',
    consent: opts.consent || { region: 'NONE', withdrawn: false, denied: false },
    device: { type: 'mobile', os: 'douyin_miniapp', language: opts.language || 'zh-CN' }
  };
}

function parseTrackerProof(trackerUrl) {
  if (!trackerUrl || typeof trackerUrl !== 'string') return { rid: '', exp: '', sig: '' };
  const idx = trackerUrl.indexOf('?');
  if (idx < 0) return { rid: '', exp: '', sig: '' };
  const params = new URLSearchParams(trackerUrl.slice(idx + 1).split('#')[0]);
  return { rid: params.get('rid') || '', exp: params.get('exp') || '', sig: params.get('sig') || '' };
}

class AdsosDouyinClient {
  constructor(endpoint, transport) {
    this.endpoint = String(endpoint || '').replace(/\/+$/, '');
    this.transport = transport || (typeof tt !== 'undefined' ? tt.request.bind(tt) : null);
  }

  _post(path, data) {
    if (typeof fetch === 'function') {
      return fetch(this.endpoint + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }).then(async (res) => ({ status: res.status, body: res.status === 204 ? null : await res.json().catch(() => null) }));
    }
    return new Promise((resolve, reject) => {
      if (!this.transport) return reject(new Error('douyin_transport_unavailable'));
      this.transport({
        url: this.endpoint + path,
        method: 'POST',
        header: { 'Content-Type': 'application/json' },
        data,
        success: (res) => resolve({ status: res.statusCode, body: res.data }),
        fail: reject,
      });
    });
  }

  async verifyMiniAppSession(publisherId, appId, codeOrToken) {
    const ch = await this._post('/v1/attestation/challenge', {
      platform: 'douyin',
      publisher_id: publisherId,
      app_id: appId,
    });
    const nonceId = ch && ch.body && ch.body.nonce_id ? ch.body.nonce_id : '';
    return this._post('/v1/attestation/verify', {
      platform: 'douyin',
      publisher_id: publisherId,
      app_id: appId,
      nonce_id: nonceId,
      token: codeOrToken,
    });
  }

  requestAd(opts) {
    return this._post('/v1/ad/request', buildMiniAppAdRequest(opts));
  }

  trackImpression(decision, appId, sessionVerified = true) {
    const proof = parseTrackerProof(decision && decision.trackers ? decision.trackers.impression : '');
    return this._post('/v1/events/batch', {
      events: [{
        request_id: proof.rid,
        event_type: 'impression',
        exp: proof.exp,
        sig: proof.sig,
        rendered: true,
        publisher_type: 'mini_app',
        type_signals: {
          miniapp_session: {
            platform: 'douyin',
            app_id: appId,
            openid_present: true,
            session_verified: Boolean(sessionVerified),
          },
        },
      }],
    });
  }

  releaseOnNoRender(decision, reason = 'no_render') {
    const proof = parseTrackerProof(decision && decision.trackers ? decision.trackers.impression : '');
    return this._post('/v1/reservations/release', {
      request_id: proof.rid,
      exp: proof.exp,
      sig: proof.sig,
      reason,
    });
  }
}

module.exports = { AdsosDouyinClient, buildMiniAppAdRequest, parseTrackerProof };
