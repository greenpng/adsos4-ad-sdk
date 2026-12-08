/* AdsOS 4.0 Douyin/TikTok Mini-Program Native SDK (tt.request) — MIT License */
'use strict';

var COMPLIANCE_I18N_LABELS = {
  'zh-CN': { adLabel: '广告', whyThisAd: '为什么看到此广告', doNotSell: '请勿出售个人信息', aiLabel: '由AI生成' },
  'zh-TW': { adLabel: '廣告', whyThisAd: '為什麼看到此廣告', doNotSell: '請勿出售個人資訊', aiLabel: '由AI生成' },
  'en': { adLabel: 'Sponsored', whyThisAd: 'Why this ad', doNotSell: 'Do Not Sell My Info', aiLabel: 'AI-generated' },
  'ja': { adLabel: '広告', whyThisAd: 'この広告について', doNotSell: '個人情報の販売を拒否', aiLabel: 'AI生成' },
  'ko': { adLabel: '광고', whyThisAd: '이 광고 정보', doNotSell: '개인정보 판매 거부', aiLabel: 'AI 생성' },
  'es': { adLabel: 'Publicidad', whyThisAd: 'Por qué este anuncio', doNotSell: 'No vender mi información', aiLabel: 'Generado por IA' },
  'pt': { adLabel: 'Publicidade', whyThisAd: 'Por que este anúncio', doNotSell: 'Não vender minhas informações', aiLabel: 'Gerado por IA' },
  'ru': { adLabel: 'Реклама', whyThisAd: 'Почему эта реклама', doNotSell: 'Не продавать данные', aiLabel: 'Создано ИИ' },
  'de': { adLabel: 'Anzeige', whyThisAd: 'Warum diese Anzeige', doNotSell: 'Daten nicht verkaufen', aiLabel: 'KI-generiert' },
  'fr': { adLabel: 'Publicité', whyThisAd: 'Pourquoi cette publicité', doNotSell: 'Ne pas vendre mes infos', aiLabel: 'Généré par IA' }
};

function ttTransport(opts) {
  return new Promise(function (resolve, reject) {
    if (typeof tt !== 'undefined' && typeof tt.request === 'function') {
      tt.request({
        url: opts.url,
        method: opts.method || 'GET',
        header: opts.headers || {},
        data: opts.body,
        timeout: 5000,
        success: function (res) { resolve({ status: res.statusCode, body: res.data }); },
        fail: reject
      });
      return;
    }
    reject(new Error('tt.request unavailable; provide cfg.request'));
  });
}

function parseProof(trackerUrl) {
  var u = new URL(trackerUrl, 'https://adsos.invalid');
  return {
    rid: u.searchParams.get('rid') || '',
    exp: u.searchParams.get('exp') || '',
    sig: u.searchParams.get('sig') || ''
  };
}

function normalizeConsent(raw) {
  var c = raw || { region: 'PIPL' };
  var out = {
    region: c.region || 'NONE',
    tcf: c.tcf || undefined,
    gpp: c.gpp || undefined,
    gppSid: Array.isArray(c.gppSid) ? c.gppSid.join(',') : (c.gppSid || undefined),
    ccpa: c.ccpa || undefined,
    gpc: Boolean(c.gpc),
    withdrawn: Boolean(c.withdrawn),
    denied: Boolean(c.denied)
  };
  if (c.consentModeV2) out.consentModeV2 = c.consentModeV2;
  if (c.piplConsent !== undefined) out.piplConsent = Boolean(c.piplConsent);
  if (c.piplCrossBorderConsent !== undefined) out.piplCrossBorderConsent = Boolean(c.piplCrossBorderConsent);
  if (c.coppaChildDirected !== undefined) out.coppaChildDirected = Boolean(c.coppaChildDirected);
  if (typeof c.visitorAge === 'number' && c.visitorAge > 0) out.visitorAge = Math.floor(c.visitorAge);
  return out;
}

async function requestAd(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var brand = input.brandId || cfg.brandId || 'br_default';
  var now = (cfg.now || Date.now)();
  var requestId = 'dy_' + Number(now).toString(36) + '_' + Math.random().toString(36).slice(2, 10);
  var dev = {
    type: 'mobile',
    os: 'douyin_miniprogram',
    language: input.language || 'zh-CN'
  };
  if (input.ttSession || (input.attestation && input.attestation.token)) {
    dev.attestation = {
      kind: 'douyin_session',
      token: input.ttSession || input.attestation.token,
      app_id: input.appId || cfg.appId || ''
    };
  }
  var resp = await reqFn({
    url: base + '/v1/ad/request',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AdsOS-Brand-ID': brand },
    body: {
      requestId: requestId,
      brand_id: brand,
      siteId: input.siteId,
      zoneId: input.zoneId,
      publisherId: input.publisherId || '',
      userKey: input.userKey || '',
      device: dev,
      geo: { country: input.country || 'CN' },
      consent: normalizeConsent(input.consent)
    }
  });
  if (resp.status === 204) return { filled: false };
  if (resp.status !== 200) throw new Error('douyin requestAd HTTP ' + resp.status);
  var parsed = typeof resp.body === 'string' ? JSON.parse(resp.body) : resp.body;
  return { filled: true, decision: parsed.decision };
}

async function trackEvent(cfg, decision, eventType) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var url = eventType === 'click' ? decision.trackers.click : (eventType === 'viewability' ? decision.trackers.viewability : decision.trackers.impression);
  var proof = parseProof(url);
  var ev = {
    request_id: proof.rid,
    event_type: eventType,
    exp: proof.exp,
    sig: proof.sig,
    publisher_type: 'mini_program'
  };
  if (eventType === 'impression') ev.rendered = true;
  if (eventType === 'viewability') {
    ev.visible_ratio_bps = 10000;
    ev.continuous_visible_ms = 1000;
    ev.page_visible = true;
  }
  return reqFn({
    url: base + '/v1/events/batch',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AdsOS-Brand-ID': cfg.brandId || 'br_default' },
    body: { events: [ev] }
  });
}

async function requestVast(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var brand = (input && input.brandId) || cfg.brandId || 'br_default';
  var q = new URLSearchParams({
    site: (input && input.siteId) || '',
    zone: (input && input.zoneId) || '',
    placement: (input && input.placement) || 'in_stream',
    brand_id: brand
  });
  return reqFn({
    url: base + '/v1/vast?' + q.toString(),
    method: 'GET',
    headers: { 'Accept': 'application/xml', 'X-AdsOS-Brand-ID': brand }
  });
}

async function releaseReservation(cfg, decision, reason) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var brand = cfg.brandId || 'br_default';
  var proof = parseProof(decision && decision.trackers ? decision.trackers.impression : '');
  return reqFn({
    url: base + '/v1/reservations/release',
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-AdsOS-Brand-ID': brand },
    body: {
      request_id: proof.rid,
      exp: proof.exp,
      sig: proof.sig,
      reason: reason || 'no_render'
    }
  });
}

module.exports = {
  license: 'MIT',
  platform: 'douyin',
  COMPLIANCE_I18N_LABELS: COMPLIANCE_I18N_LABELS,
  normalizeConsent: normalizeConsent,
  parseProof: parseProof,
  requestAd: requestAd,
  trackEvent: trackEvent,
  requestVast: requestVast,
  releaseReservation: releaseReservation
};
