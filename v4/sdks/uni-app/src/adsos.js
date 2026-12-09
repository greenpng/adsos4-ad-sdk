// AdsOS 4.0 uni-app host SDK — dependency-free JS targeting /v1/ad/request,
// /v1/events/batch, /v1/vast, /v1/vast/event, /v1/reservations/release,
// /v1/public/ad-feedback, /v1/public/cmp/receipt.
'use strict';

function newRequestId(prefix, now) {
  var rand = Math.random().toString(36).slice(2, 10);
  return (prefix || 'uni') + '_' + now.toString(36) + '_' + rand;
}

function normalizeConsent(raw) {
  var c = raw || { region: 'NONE' };
  var gppSid = c.gppSid !== undefined ? c.gppSid : c.gpp_sid;
  var out = {
    region: c.region || 'NONE',
    tcf: c.tcf || undefined,
    gpp: c.gpp || undefined,
    gppSid: Array.isArray(gppSid) ? gppSid.join(',') : (gppSid || undefined),
    ccpa: c.ccpa || undefined,
    gpc: Boolean(c.gpc),
    purposeConsents: Array.isArray(c.purposeConsents) ? c.purposeConsents.slice() : undefined,
    withdrawn: Boolean(c.withdrawn),
    denied: Boolean(c.denied),
  };
  if (c.consentModeV2) out.consentModeV2 = c.consentModeV2;
  if (c.piplConsent !== undefined) out.piplConsent = Boolean(c.piplConsent);
  if (c.piplCrossBorderConsent !== undefined) out.piplCrossBorderConsent = Boolean(c.piplCrossBorderConsent);
  if (c.coppaChildDirected !== undefined) out.coppaChildDirected = Boolean(c.coppaChildDirected);
  if (typeof c.visitorAge === 'number' && c.visitorAge > 0) out.visitorAge = Math.floor(c.visitorAge);
  return out;
}

var COMPLIANCE_I18N_LABELS = {
  'zh-CN': { adLabel: '广告', whyThisAd: '为什么看到此广告', doNotSell: '请勿出售个人信息', aiLabel: '由AI生成', reportOrMute: '举报 / 屏蔽', feedbackSubmitted: '已提交反馈', closeAd: '关闭' },
  'zh-TW': { adLabel: '廣告', whyThisAd: '為什麼看到此廣告', doNotSell: '請勿出售個人資訊', aiLabel: '由AI生成', reportOrMute: '檢舉 / 屏蔽', feedbackSubmitted: '已提交回饋', closeAd: '關閉' },
  'en': { adLabel: 'Sponsored', whyThisAd: 'Why this ad', doNotSell: 'Do Not Sell My Info', aiLabel: 'AI-generated', reportOrMute: 'Report / Mute', feedbackSubmitted: 'Feedback submitted', closeAd: 'Close' },
  'ja': { adLabel: '広告', whyThisAd: 'この広告について', doNotSell: '個人情報の販売を拒否', aiLabel: 'AI生成', reportOrMute: '報告 / 非表示', feedbackSubmitted: '送信しました', closeAd: '閉じる' },
  'ko': { adLabel: '광고', whyThisAd: '이 광고 정보', doNotSell: '개인정보 판매 거부', aiLabel: 'AI 생성', reportOrMute: '신고 / 숨기기', feedbackSubmitted: '제출됨', closeAd: '닫기' },
  'es': { adLabel: 'Publicidad', whyThisAd: 'Por qué este anuncio', doNotSell: 'No vender mi información', aiLabel: 'Generado por IA', reportOrMute: 'Reportar / Silenciar', feedbackSubmitted: 'Enviado', closeAd: 'Cerrar' },
  'pt': { adLabel: 'Publicidade', whyThisAd: 'Por que este anúncio', doNotSell: 'Não vender minhas informações', aiLabel: 'Gerado por IA', reportOrMute: 'Denunciar / Silenciar', feedbackSubmitted: 'Enviado', closeAd: 'Fechar' },
  'ru': { adLabel: 'Реклама', whyThisAd: 'Почему эта реклама', doNotSell: 'Не продавать данные', aiLabel: 'Создано ИИ', reportOrMute: 'Пожаловаться / Скрыть', feedbackSubmitted: 'Отправлено', closeAd: 'Закрыть' },
  'de': { adLabel: 'Anzeige', whyThisAd: 'Warum diese Anzeige', doNotSell: 'Daten nicht verkaufen', aiLabel: 'KI-generiert', reportOrMute: 'Melden / Stummschalten', feedbackSubmitted: 'Gesendet', closeAd: 'Schließen' },
  'fr': { adLabel: 'Publicité', whyThisAd: 'Pourquoi cette publicité', doNotSell: 'Ne pas vendre mes infos', aiLabel: 'Généré par IA', reportOrMute: 'Signaler / Masquer', feedbackSubmitted: 'Envoyé', closeAd: 'Fermer' }
};

function sanitizePassbackHtml(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(javascript|vbscript)\s*:/gi, 'about:blank#');
}

function resolveBrandId(cfg, override) {
  var b = override !== undefined && override !== null ? override : (cfg && cfg.brandId);
  return String(b || '').trim();
}

function buildHeaders(cfg, overrideBrand) {
  var hdr = { 'Content-Type': 'application/json' };
  var brand = resolveBrandId(cfg, overrideBrand);
  if (brand) hdr['X-AdsOS-Brand-ID'] = brand;
  return hdr;
}

function buildPayload(cfg, input, now) {
  var dev = Object.assign({ type: 'mobile', os: 'uni-app' }, input.device || {});
  if (input.attestation && !dev.attestation) {
    dev.attestation = input.attestation;
  }
  var brand = resolveBrandId(cfg, input.brandId);
  var out = {
    requestId: newRequestId(cfg.requestIdPrefix || 'uni', now),
    siteId: input.siteId,
    zoneId: input.zoneId,
    publisherId: input.publisherId || '',
    userKey: input.userKey || '',
    sessionId: input.sessionId || '',
    device: dev,
    geo: input.geo || {},
    consent: normalizeConsent(input.consent),
    keywords: input.keywords || [],
  };
  if (brand) out.brand_id = brand;
  return out;
}

function computeViewportRatioBps(rect, winWidth, winHeight) {
  if (!rect || rect.width <= 0 || rect.height <= 0 || winWidth <= 0 || winHeight <= 0) return 0;
  var ix0 = Math.max(0, rect.left || 0);
  var iy0 = Math.max(0, rect.top || 0);
  var ix1 = Math.min(winWidth, (rect.left || 0) + rect.width);
  var iy1 = Math.min(winHeight, (rect.top || 0) + rect.height);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  var visArea = (ix1 - ix0) * (iy1 - iy0);
  var totArea = rect.width * rect.height;
  return Math.max(0, Math.min(10000, Math.round((visArea / totArea) * 10000)));
}

function parseProof(trackerUrl) {
  var u = new URL(trackerUrl, 'https://adsos.invalid');
  return {
    rid: u.searchParams.get('rid') || '',
    exp: u.searchParams.get('exp') || '',
    sig: u.searchParams.get('sig') || '',
  };
}

function parseDecision(status, body) {
  if (status === 204) return { filled: false };
  if (status !== 200) throw new Error('ad request failed: HTTP ' + status);
  var parsed = typeof body === 'string' ? JSON.parse(body) : body;
  var decision = parsed && parsed.decision;
  var rawPb = (parsed && parsed.passback_html) || (decision && (decision.passbackHtml || decision.passback_html)) || '';
  var isPassback = Boolean((parsed && parsed.passback) || (decision && decision.passback) || (parsed && parsed.fill === false && rawPb));
  if (isPassback) {
    return {
      filled: false,
      passback: true,
      passbackHtml: sanitizePassbackHtml(rawPb),
      reason: (parsed && parsed.reason) || (decision && decision.reason) || 'no_fill',
      decision: decision,
    };
  }
  if (!decision || !decision.trackers || !decision.trackers.click) {
    throw new Error('malformed decision');
  }
  return { filled: true, decision: decision };
}

async function requestAd(cfg, input) {
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var now = (cfg.now || Date.now)();
  var payload = buildPayload(cfg, input, now);
  var resp = await cfg.request({
    url: base + '/v1/ad/request',
    method: 'POST',
    header: buildHeaders(cfg, input.brandId),
    body: payload,
  });
  return parseDecision(resp.status, resp.body);
}

async function postEventsBatch(cfg, events) {
  var base = String(cfg.endpoint).replace(/\/$/, '');
  return cfg.request({
    url: base + '/v1/events/batch',
    method: 'POST',
    header: buildHeaders(cfg),
    body: { events: events },
  });
}

function buildVastUrl(cfg, siteId, zoneId, placement) {
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var q = new URLSearchParams({ site: siteId, zone: zoneId, placement: placement || 'in_stream' });
  var brand = resolveBrandId(cfg);
  if (brand) q.set('brand_id', brand);
  return base + '/v1/vast?' + q.toString();
}

async function releaseOnNoRender(cfg, decision, reason) {
  if (decision && decision.passback) return { status: 204 };
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var proof = parseProof(decision.trackers.impression);
  return cfg.request({
    url: base + '/v1/reservations/release',
    method: 'POST',
    header: buildHeaders(cfg),
    body: { request_id: proof.rid, exp: proof.exp, sig: proof.sig, reason: reason || 'no_render' },
  });
}

async function trackImpression(cfg, decision, rendered) {
  if (decision && decision.passback) return { status: 204 };
  var proof = parseProof(decision.trackers.impression);
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'impression',
      exp: proof.exp,
      sig: proof.sig,
      rendered: rendered !== false,
    },
  ]);
}

async function trackViewability(cfg, decision, visibleRatioBps, continuousVisibleMs, pageVisible) {
  if (decision && decision.passback) return { status: 204 };
  var proof = parseProof(decision.trackers.viewability);
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'viewability',
      exp: proof.exp,
      sig: proof.sig,
      visible_ratio_bps: visibleRatioBps,
      continuous_visible_ms: continuousVisibleMs || 0,
      page_visible: pageVisible !== false,
      occluded: false,
    },
  ]);
}

async function trackClick(cfg, decision, opts) {
  if (decision && decision.passback) return { status: 204 };
  var proof = parseProof(decision.trackers.click);
  var o = opts || {};
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'click',
      exp: proof.exp,
      sig: proof.sig,
      visible_ratio_bps: o.visibleRatioBps,
      time_to_click_ms: o.timeToClickMs,
      page_visible: o.pageVisible !== false,
    },
  ]);
}

async function reportAdFeedback(cfg, input) {
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var inp = input || {};
  var brand = resolveBrandId(cfg, inp.brandId);
  var d = inp.decision || {};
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
    user_key: inp.userKey || '',
  };
  if (brand) body.brand_id = brand;
  return cfg.request({
    url: base + '/v1/public/ad-feedback',
    method: 'POST',
    header: buildHeaders(cfg, inp.brandId),
    body: body,
  });
}

async function submitCmpReceipt(cfg, input) {
  var base = String(cfg.endpoint).replace(/\/$/, '');
  var inp = input || {};
  var brand = resolveBrandId(cfg, inp.brandId);
  var body = {
    receipt_id: inp.receiptId || '',
    site_id: inp.siteId || '',
    zone_id: inp.zoneId || '',
    user_key: inp.userKey || '',
    cmp_vendor: inp.cmpVendor || '',
    consent_mode: inp.consentMode || 'unknown',
    region: inp.region || 'NONE',
    gdpr_applies: Boolean(inp.gdprApplies),
    tcf_string: inp.tcfString || '',
    us_privacy: inp.usPrivacy || '',
    gpp_string: inp.gppString || '',
    purposes: inp.purposes || {},
  };
  if (brand) body.brand_id = brand;
  return cfg.request({
    url: base + '/v1/public/cmp/receipt',
    method: 'POST',
    header: buildHeaders(cfg, inp.brandId),
    body: body,
  });
}

function resolveSafeLanding(decision) {
  var candidate = String((decision && (decision.deepLinkUrl || decision.landingUrl)) || '').trim();
  var low = candidate.toLowerCase();
  if (low.indexOf('javascript:') === 0 || low.indexOf('data:') === 0 || low.indexOf('vbscript:') === 0 || low.indexOf('//') === 0) {
    var fb = String((decision && decision.landingUrl) || '').trim();
    return fb.indexOf('https://') === 0 || fb.indexOf('http://') === 0 ? fb : null;
  }
  return candidate || null;
}

module.exports = {
  COMPLIANCE_I18N_LABELS: COMPLIANCE_I18N_LABELS,
  sanitizePassbackHtml: sanitizePassbackHtml,
  normalizeConsent: normalizeConsent,
  buildPayload: buildPayload,
  computeViewportRatioBps: computeViewportRatioBps,
  parseProof: parseProof,
  parseDecision: parseDecision,
  requestAd: requestAd,
  postEventsBatch: postEventsBatch,
  buildVastUrl: buildVastUrl,
  releaseOnNoRender: releaseOnNoRender,
  trackImpression: trackImpression,
  trackViewability: trackViewability,
  trackClick: trackClick,
  reportAdFeedback: reportAdFeedback,
  submitCmpReceipt: submitCmpReceipt,
  resolveSafeLanding: resolveSafeLanding,
};
