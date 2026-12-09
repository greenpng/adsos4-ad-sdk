/* AdsOS 4.0 Douyin/TikTok Mini-Program Native SDK (tt.request) — MIT License */
'use strict';

var COMPLIANCE_I18N_LABELS = {
  'zh-CN': { adLabel: '广告', whyThisAd: '为什么看到此广告', doNotSell: '请勿出售个人信息', aiLabel: '由AI生成', reportOrMute: '举报 / 屏蔽', reportAd: '举报广告', muteAd: '屏蔽此广告', feedbackSubmitted: '已提交反馈', closeAd: '关闭' },
  'zh-TW': { adLabel: '廣告', whyThisAd: '為什麼看到此廣告', doNotSell: '請勿出售個人資訊', aiLabel: '由AI生成', reportOrMute: '檢舉 / 屏蔽', reportAd: '檢舉廣告', muteAd: '屏蔽此廣告', feedbackSubmitted: '已提交回饋', closeAd: '關閉' },
  'en': { adLabel: 'Sponsored', whyThisAd: 'Why this ad', doNotSell: 'Do Not Sell My Info', aiLabel: 'AI-generated', reportOrMute: 'Report / Mute', reportAd: 'Report ad', muteAd: 'Mute this ad', feedbackSubmitted: 'Feedback submitted', closeAd: 'Close' },
  'ja': { adLabel: '広告', whyThisAd: 'この広告について', doNotSell: '個人情報の販売を拒否', aiLabel: 'AI生成', reportOrMute: '報告 / 非表示', reportAd: '広告を報告', muteAd: 'この広告を非表示', feedbackSubmitted: '送信しました', closeAd: '閉じる' },
  'ko': { adLabel: '광고', whyThisAd: '이 광고 정보', doNotSell: '개인정보 판매 거부', aiLabel: 'AI 생성', reportOrMute: '신고 / 숨기기', reportAd: '광고 신고', muteAd: '이 광고 숨기기', feedbackSubmitted: '제출됨', closeAd: '닫기' },
  'es': { adLabel: 'Publicidad', whyThisAd: 'Por qué este anuncio', doNotSell: 'No vender mi información', aiLabel: 'Generado por IA', reportOrMute: 'Reportar / Silenciar', reportAd: 'Reportar anuncio', muteAd: 'Silenciar anuncio', feedbackSubmitted: 'Enviado', closeAd: 'Cerrar' },
  'pt': { adLabel: 'Publicidade', whyThisAd: 'Por que este anúncio', doNotSell: 'Não vender minhas informações', aiLabel: 'Gerado por IA', reportOrMute: 'Denunciar / Silenciar', reportAd: 'Denunciar anúncio', muteAd: 'Silenciar anúncio', feedbackSubmitted: 'Enviado', closeAd: 'Fechar' },
  'ru': { adLabel: 'Реклама', whyThisAd: 'Почему эта реклама', doNotSell: 'Не продавать данные', aiLabel: 'Создано ИИ', reportOrMute: 'Пожаловаться / Скрыть', reportAd: 'Пожаловаться', muteAd: 'Скрыть рекламу', feedbackSubmitted: 'Отправлено', closeAd: 'Закрыть' },
  'de': { adLabel: 'Anzeige', whyThisAd: 'Warum diese Anzeige', doNotSell: 'Daten nicht verkaufen', aiLabel: 'KI-generiert', reportOrMute: 'Melden / Stummschalten', reportAd: 'Anzeige melden', muteAd: 'Anzeige ausblenden', feedbackSubmitted: 'Gesendet', closeAd: 'Schließen' },
  'fr': { adLabel: 'Publicité', whyThisAd: 'Pourquoi cette publicité', doNotSell: 'Ne pas vendre mes infos', aiLabel: 'Généré par IA', reportOrMute: 'Signaler / Masquer', reportAd: 'Signaler', muteAd: 'Masquer cette pub', feedbackSubmitted: 'Envoyé', closeAd: 'Fermer' }
};

function sanitizePassbackHtml(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(javascript|vbscript)\s*:/gi, 'about:blank#');
}

function resolveBrandId(cfg, input) {
  var b = (input && input.brandId !== undefined ? input.brandId : (cfg && cfg.brandId));
  return String(b || '').trim();
}

function buildHeaders(cfg, input, extra) {
  var hdr = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
  var brand = resolveBrandId(cfg, input);
  if (brand) hdr['X-AdsOS-Brand-ID'] = brand;
  return hdr;
}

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
    if (typeof fetch === 'function') {
      fetch(opts.url, {
        method: opts.method || 'GET',
        headers: opts.headers || {},
        body: opts.method === 'GET' ? undefined : JSON.stringify(opts.body)
      }).then(async function (res) {
        var text = await res.text();
        resolve({ status: res.status, body: text });
      }).catch(reject);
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

function resolveSafeLanding(decision) {
  var cand = String((decision && (decision.deepLinkUrl || decision.landingUrl)) || '').trim();
  var low = cand.toLowerCase();
  if (low.indexOf('javascript:') === 0 || low.indexOf('data:') === 0 || low.indexOf('vbscript:') === 0 || low.indexOf('//') === 0) {
    var fb = String((decision && decision.landingUrl) || '').trim();
    return fb.indexOf('https://') === 0 || fb.indexOf('http://') === 0 ? fb : null;
  }
  return cand || null;
}

async function requestAd(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var brand = resolveBrandId(cfg, input);
  var now = (cfg.now || Date.now)();
  var requestId = (input && input.requestId) || ('dy_' + Number(now).toString(36) + '_' + Math.random().toString(36).slice(2, 10));
  var dev = {
    type: 'mobile',
    os: 'douyin_miniprogram',
    language: (input && input.language) || 'zh-CN'
  };
  if (input && (input.ttSession || (input.attestation && input.attestation.token))) {
    dev.attestation = {
      kind: 'douyin_session',
      token: input.ttSession || input.attestation.token,
      app_id: input.appId || cfg.appId || ''
    };
  }
  var body = {
    requestId: requestId,
    siteId: input.siteId,
    zoneId: input.zoneId,
    publisherId: input.publisherId || '',
    userKey: input.openId || input.userKey || '',
    device: dev,
    geo: { country: input.country || 'CN' },
    consent: normalizeConsent(input.consent)
  };
  if (brand) body.brand_id = brand;
  var resp = await reqFn({
    url: base + '/v1/ad/request',
    method: 'POST',
    headers: buildHeaders(cfg, input),
    body: body
  });
  if (resp.status === 204) return { filled: false };
  if (resp.status !== 200) throw new Error('douyin requestAd HTTP ' + resp.status);
  var parsed = typeof resp.body === 'string' ? JSON.parse(resp.body) : resp.body;
  var dec = parsed && parsed.decision;
  var rawPb = (parsed && parsed.passback_html) || (dec && (dec.passbackHtml || dec.passback_html)) || '';
  if ((parsed && parsed.passback) || (dec && dec.passback) || (parsed && parsed.fill === false && rawPb)) {
    return {
      filled: false,
      passback: true,
      passbackHtml: sanitizePassbackHtml(rawPb),
      reason: (parsed && parsed.reason) || (dec && dec.reason) || 'no_fill',
      decision: dec
    };
  }
  return { filled: true, decision: dec };
}

async function trackEvent(cfg, decision, eventType, opts) {
  if (!decision || decision.passback) return { status: 204, body: null };
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var o = opts || {};
  var url = eventType === 'click'
    ? (decision.trackers && decision.trackers.click)
    : (eventType === 'viewability'
      ? (decision.trackers && decision.trackers.viewability)
      : (decision.trackers && decision.trackers.impression));
  var proof = parseProof(url || '');
  var ev = {
    request_id: proof.rid,
    event_type: eventType,
    exp: proof.exp,
    sig: proof.sig,
    publisher_type: o.publisherType || 'mini_program'
  };
  if (eventType === 'impression') ev.rendered = o.rendered !== false;
  if (eventType === 'viewability') {
    ev.visible_ratio_bps = typeof o.visibleRatioBps === 'number' ? o.visibleRatioBps : 10000;
    ev.continuous_visible_ms = typeof o.continuousVisibleMs === 'number' ? o.continuousVisibleMs : 1000;
    ev.page_visible = o.pageVisible !== false;
    ev.occluded = false;
  }
  if (eventType === 'click') {
    if (typeof o.timeToClickMs === 'number') ev.time_to_click_ms = o.timeToClickMs;
    if (typeof o.visibleRatioBps === 'number') ev.visible_ratio_bps = o.visibleRatioBps;
    ev.page_visible = o.pageVisible !== false;
  }
  if (o.typeSignals) ev.type_signals = o.typeSignals;
  return reqFn({
    url: base + '/v1/events/batch',
    method: 'POST',
    headers: buildHeaders(cfg),
    body: { events: [ev] }
  });
}

async function reportAd(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var inp = input || {};
  var d = inp.decision || {};
  var brand = resolveBrandId(cfg, inp);
  var body = {
    request_id: d.requestId || inp.requestId || '',
    campaign_id: d.campaignId || inp.campaignId || '',
    creative_id: d.creativeId || inp.creativeId || '',
    site_id: inp.siteId || '',
    zone_id: inp.zoneId || '',
    publisher_id: inp.publisherId || '',
    reason_code: inp.reasonCode || 'misleading',
    action: inp.action || 'report',
    comment: inp.comment || '',
    page_url: inp.pageUrl || '',
    user_key: inp.userKey || ''
  };
  if (brand) body.brand_id = brand;
  return reqFn({
    url: base + '/v1/public/ad-feedback',
    method: 'POST',
    headers: buildHeaders(cfg, inp),
    body: body
  });
}

async function submitCmpReceipt(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var inp = input || {};
  var brand = resolveBrandId(cfg, inp);
  var body = {
    receipt_id: inp.receiptId || '',
    site_id: inp.siteId || '',
    zone_id: inp.zoneId || '',
    user_key: inp.userKey || '',
    cmp_vendor: inp.cmpVendor || 'douyin_mp',
    consent_mode: inp.consentMode || 'pipl',
    region: inp.region || 'PIPL',
    gdpr_applies: Boolean(inp.gdprApplies),
    tcf_string: inp.tcfString || '',
    us_privacy: inp.usPrivacy || '',
    gpp_string: inp.gppString || '',
    purposes: inp.purposes || {}
  };
  if (brand) body.brand_id = brand;
  return reqFn({
    url: base + '/v1/public/cmp/receipt',
    method: 'POST',
    headers: buildHeaders(cfg, inp),
    body: body
  });
}

async function verifyMiniAppSession(cfg, publisherId, appId, codeOrToken) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var ch = await reqFn({
    url: base + '/v1/attestation/challenge',
    method: 'POST',
    headers: buildHeaders(cfg),
    body: { platform: 'douyin', publisher_id: publisherId, app_id: appId }
  });
  var chBody = typeof ch.body === 'string' ? JSON.parse(ch.body || '{}') : (ch.body || {});
  return reqFn({
    url: base + '/v1/attestation/verify',
    method: 'POST',
    headers: buildHeaders(cfg),
    body: {
      platform: 'douyin',
      publisher_id: publisherId,
      app_id: appId,
      nonce_id: chBody.nonce_id || '',
      token: codeOrToken
    }
  });
}

async function requestVast(cfg, input) {
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var brand = resolveBrandId(cfg, input);
  var q = new URLSearchParams({
    site: (input && input.siteId) || '',
    zone: (input && input.zoneId) || '',
    placement: (input && input.placement) || 'in_stream'
  });
  if (brand) q.set('brand_id', brand);
  return reqFn({
    url: base + '/v1/vast?' + q.toString(),
    method: 'GET',
    headers: buildHeaders(cfg, input, { 'Accept': 'application/xml' })
  });
}

async function releaseReservation(cfg, decision, reason) {
  if (!decision || decision.passback) return { status: 204 };
  var reqFn = cfg.request || ttTransport;
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var proof = parseProof(decision && decision.trackers ? decision.trackers.impression : '');
  return reqFn({
    url: base + '/v1/reservations/release',
    method: 'POST',
    headers: buildHeaders(cfg),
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
  sanitizePassbackHtml: sanitizePassbackHtml,
  normalizeConsent: normalizeConsent,
  parseProof: parseProof,
  resolveSafeLanding: resolveSafeLanding,
  requestAd: requestAd,
  trackEvent: trackEvent,
  reportAd: reportAd,
  reportAdFeedback: reportAd,
  submitCmpReceipt: submitCmpReceipt,
  verifyMiniAppSession: verifyMiniAppSession,
  requestVast: requestVast,
  releaseReservation: releaseReservation
};
