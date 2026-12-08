// AdsOS 4.0 React Native host SDK client.
// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
// /v1/reservations/release with signed tracker proofs (rid, exp, sig), consent, lifecycle.

export interface ConsentSignal {
  region: 'GDPR' | 'GPP' | 'CCPA' | 'PIPL' | 'NONE';
  tcf?: string;
  gpp?: string;
  gppSid?: string | number[];
  ccpa?: string;
  gpc?: boolean;
  consentModeV2?: {
    ad_storage?: string;
    ad_user_data?: string;
    ad_personalization?: string;
    analytics_storage?: string;
  };
  piplConsent?: boolean;
  piplCrossBorderConsent?: boolean;
  coppaChildDirected?: boolean;
  visitorAge?: number;
  purposeConsents?: string[];
  withdrawn?: boolean;
  denied?: boolean;
}

export interface DeviceAttestation {
  kind: 'play_integrity' | 'app_attest' | 'wechat_session' | 'alipay_auth' | 'douyin_session';
  token: string;
  timestamp?: number;
  app_id?: string;
}

export interface ComplianceDecision {
  matched_packs: string[];
  matched_pack_versions: string[];
  party_countries: string[];
  privacy_mode: string;
  ad_label_required: boolean;
  ad_label_text?: string;
  one_click_close_required: boolean;
  why_this_ad_required: boolean;
  why_this_ad_url?: string;
  ai_generated: boolean;
  ai_disclosure_text?: string;
  algorithm_filing_id?: string;
  do_not_sell_link: boolean;
  data_residency_region?: string;
  cross_border_consent_required: boolean;
}

export const COMPLIANCE_I18N_LABELS: Record<string, { adLabel: string; whyThisAd: string; doNotSell: string; aiLabel: string }> = {
  'zh-CN': { adLabel: '广告', whyThisAd: '为什么看到此广告', doNotSell: '请勿出售个人信息', aiLabel: '由AI生成' },
  'zh-TW': { adLabel: '廣告', whyThisAd: '為什麼看到此廣告', doNotSell: '請勿出售個人資訊', aiLabel: '由AI生成' },
  'en': { adLabel: 'Sponsored', whyThisAd: 'Why this ad', doNotSell: 'Do Not Sell My Info', aiLabel: 'AI-generated' },
  'ja': { adLabel: '広告', whyThisAd: 'この広告について', doNotSell: '個人情報の販売を拒否', aiLabel: 'AI生成' },
  'ko': { adLabel: '광고', whyThisAd: '이 광고 정보', doNotSell: '개인정보 판매 거부', aiLabel: 'AI 생성' },
  'es': { adLabel: 'Publicidad', whyThisAd: 'Por qué este anuncio', doNotSell: 'No vender mi información', aiLabel: 'Generado por IA' },
  'pt': { adLabel: 'Publicidade', whyThisAd: 'Por que este anúncio', doNotSell: 'Não vender minhas informações', aiLabel: 'Gerado por IA' },
  'ru': { adLabel: 'Реклама', whyThisAd: 'Почему эта реклама', doNotSell: 'Не продавать данные', aiLabel: 'Создано ИИ' },
  'de': { adLabel: 'Anzeige', whyThisAd: 'Warum diese Anzeige', doNotSell: 'Daten nicht verkaufen', aiLabel: 'KI-generiert' },
  'fr': { adLabel: 'Publicité', whyThisAd: 'Pourquoi cette publicité', doNotSell: 'Ne pas vendre mes infos', aiLabel: 'Généré par IA' },
};

export interface AdRequestInput {
  brandId?: string;
  siteId: string;
  zoneId: string;
  publisherId?: string;
  userKey?: string;
  sessionId?: string;
  device: { type: 'mobile' | 'tablet'; os?: string; language?: string; width?: number; height?: number; attestation?: DeviceAttestation };
  geo?: { country?: string };
  consent: ConsentSignal;
  keywords?: string[];
}

export interface Decision {
  requestId: string;
  auctionId: string;
  campaignId: string;
  creativeId: string;
  billingModel: string;
  format: string;
  width: number;
  height: number;
  kind: string;
  html?: string;
  imageUrl?: string;
  title?: string;
  trackers: { impression: string; viewability: string; click: string };
  landingUrl?: string;
  deepLinkUrl?: string;
  compliance?: ComplianceDecision;
}

export function computeRectVisibilityBps(
  x: number,
  y: number,
  w: number,
  h: number,
  winW: number,
  winH: number,
): number {
  if (w <= 0 || h <= 0 || winW <= 0 || winH <= 0) return 0;
  const ix0 = Math.max(0, x);
  const iy0 = Math.max(0, y);
  const ix1 = Math.min(winW, x + w);
  const iy1 = Math.min(winH, y + h);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  const vis = (ix1 - ix0) * (iy1 - iy0);
  return Math.max(0, Math.min(10000, Math.round((vis / (w * h)) * 10000)));
}

export interface AdsosRnConfig {
  endpoint: string;
  brandId?: string;
  fetchImpl: typeof fetch;
  requestIdPrefix?: string;
  now?: () => number;
}

export function parseTrackerProof(trackerUrl: string): { rid: string; exp: string; sig: string } {
  const u = new URL(trackerUrl, 'https://adsos.invalid');
  return {
    rid: u.searchParams.get('rid') ?? '',
    exp: u.searchParams.get('exp') ?? '',
    sig: u.searchParams.get('sig') ?? '',
  };
}

export async function requestAd(cfg: AdsosRnConfig, input: AdRequestInput): Promise<{ filled: boolean; decision?: Decision }> {
  const now = (cfg.now ?? Date.now)();
  const base = cfg.endpoint.replace(/\/$/, '');
  const requestId = `${cfg.requestIdPrefix ?? 'rn'}_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const resp = await cfg.fetchImpl(`${base}/v1/ad/request`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-AdsOS-Brand-ID': input.brandId ?? cfg.brandId ?? 'br_default',
    },
    body: JSON.stringify({
      requestId,
      brand_id: input.brandId ?? cfg.brandId ?? 'br_default',
      siteId: input.siteId,
      zoneId: input.zoneId,
      publisherId: input.publisherId,
      userKey: input.userKey,
      sessionId: input.sessionId,
      device: { os: 'react-native', ...input.device },
      geo: input.geo ?? {},
      consent: {
        ...input.consent,
        gppSid: Array.isArray(input.consent.gppSid) ? input.consent.gppSid.join(',') : input.consent.gppSid,
      },
      keywords: input.keywords,
    }),
  });
  if (resp.status === 204) return { filled: false };
  if (resp.status !== 200) throw new Error(`ad request failed: HTTP ${resp.status}`);
  const body = (await resp.json()) as { decision?: Decision };
  if (!body.decision || !body.decision.trackers?.click) {
    throw new Error('malformed decision');
  }
  return { filled: true, decision: body.decision };
}

export async function postEventsBatch(cfg: AdsosRnConfig, events: Array<Record<string, unknown>>): Promise<number> {
  const base = cfg.endpoint.replace(/\/$/, '');
  const resp = await cfg.fetchImpl(`${base}/v1/events/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ events }),
  });
  return resp.status;
}

export function buildVastUrl(cfg: AdsosRnConfig, siteId: string, zoneId: string, placement = 'in_stream'): string {
  const base = cfg.endpoint.replace(/\/$/, '');
  const q = new URLSearchParams({ site: siteId, zone: zoneId, placement });
  return `${base}/v1/vast?${q.toString()}`;
}

export async function releaseOnNoRender(cfg: AdsosRnConfig, decision: Decision, reason = 'no_render'): Promise<number> {
  const base = cfg.endpoint.replace(/\/$/, '');
  const proof = parseTrackerProof(decision.trackers.impression);
  const resp = await cfg.fetchImpl(`${base}/v1/reservations/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_id: proof.rid, exp: proof.exp, sig: proof.sig, reason }),
  });
  return resp.status;
}

export async function trackImpression(cfg: AdsosRnConfig, decision: Decision, rendered = true): Promise<number> {
  const proof = parseTrackerProof(decision.trackers.impression);
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'impression',
      exp: proof.exp,
      sig: proof.sig,
      rendered,
    },
  ]);
}

export async function trackViewability(
  cfg: AdsosRnConfig,
  decision: Decision,
  visibleRatioBps: number,
  continuousVisibleMs: number,
  pageVisible = true,
): Promise<number> {
  const proof = parseTrackerProof(decision.trackers.viewability);
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'viewability',
      exp: proof.exp,
      sig: proof.sig,
      visible_ratio_bps: visibleRatioBps,
      continuous_visible_ms: continuousVisibleMs,
      page_visible: pageVisible,
      occluded: false,
    },
  ]);
}

export async function trackClick(
  cfg: AdsosRnConfig,
  decision: Decision,
  opts?: { visibleRatioBps?: number; timeToClickMs?: number; pageVisible?: boolean },
): Promise<number> {
  const proof = parseTrackerProof(decision.trackers.click);
  return postEventsBatch(cfg, [
    {
      request_id: proof.rid,
      event_type: 'click',
      exp: proof.exp,
      sig: proof.sig,
      visible_ratio_bps: opts?.visibleRatioBps,
      time_to_click_ms: opts?.timeToClickMs,
      page_visible: opts?.pageVisible ?? true,
    },
  ]);
}

export function resolveSafeLanding(decision: Decision): string | null {
  const target = (decision.deepLinkUrl || decision.landingUrl || '').trim();
  const low = target.toLowerCase();
  if (low.startsWith('javascript:') || low.startsWith('data:') || low.startsWith('vbscript:') || low.startsWith('//')) {
    if (decision.landingUrl && (decision.landingUrl.startsWith('https://') || decision.landingUrl.startsWith('http://'))) {
      return decision.landingUrl;
    }
    return null;
  }
  return target || null;
}
