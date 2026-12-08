// AdsOS 4.0 Cocos Creator 3.x Host SDK — MIT License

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
  device?: { type?: string; os?: string; language?: string; width?: number; height?: number; attestation?: DeviceAttestation };
  geo?: { country?: string };
  consent: ConsentSignal;
  keywords?: string[];
  presentation?: string;
}

export interface Decision {
  requestId: string;
  auctionId?: string;
  campaignId?: string;
  creativeId?: string;
  format?: string;
  width?: number;
  height?: number;
  kind?: string;
  html?: string;
  imageUrl?: string;
  videoUrl?: string;
  landingUrl?: string;
  deepLinkUrl?: string;
  compliance?: ComplianceDecision;
  trackers: { impression: string; viewability: string; click: string };
}

export interface CocosClientConfig {
  endpoint: string;
  brandId?: string;
  fetchImpl?: typeof fetch;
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

export function computeRectVisibilityBps(
  x: number, y: number, w: number, h: number, winW: number, winH: number,
): number {
  if (w <= 0 || h <= 0 || winW <= 0 || winH <= 0) return 0;
  const ix0 = Math.max(0, x);
  const iy0 = Math.max(0, y);
  const ix1 = Math.min(winW, x + w);
  const iy1 = Math.min(winH, y + h);
  if (ix1 <= ix0 || iy1 <= iy0) return 0;
  return Math.max(0, Math.min(10000, Math.round((((ix1 - ix0) * (iy1 - iy0)) / (w * h)) * 10000)));
}

export function resolveSafeLanding(decision: Decision): string | null {
  const cand = (decision.deepLinkUrl || decision.landingUrl || '').trim();
  const low = cand.toLowerCase();
  if (low.startsWith('javascript:') || low.startsWith('data:') || low.startsWith('vbscript:') || low.startsWith('//')) {
    const fb = (decision.landingUrl || '').trim();
    return fb.startsWith('https://') || fb.startsWith('http://') ? fb : null;
  }
  return cand || null;
}

export class AdsosClient {
  readonly endpoint: string;
  readonly brandId: string;
  readonly fetchImpl: typeof fetch;
  readonly requestIdPrefix: string;
  readonly now: () => number;

  constructor(cfg: CocosClientConfig) {
    this.endpoint = cfg.endpoint.replace(/\/$/, '');
    this.brandId = cfg.brandId || 'br_default';
    this.fetchImpl = cfg.fetchImpl || globalThis.fetch;
    this.requestIdPrefix = cfg.requestIdPrefix || 'cc';
    this.now = cfg.now || Date.now;
  }

  async requestAd(input: AdRequestInput): Promise<{ filled: boolean; decision?: Decision; noFillReason?: string }> {
    const nowMs = this.now();
    const requestId = `${this.requestIdPrefix}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const brand = input.brandId || this.brandId;
    const gppSid = Array.isArray(input.consent.gppSid) ? input.consent.gppSid.join(',') : input.consent.gppSid;
    const resp = await this.fetchImpl(`${this.endpoint}/v1/ad/request`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-AdsOS-Brand-ID': brand,
      },
      body: JSON.stringify({
        requestId,
        brand_id: brand,
        siteId: input.siteId,
        zoneId: input.zoneId,
        publisherId: input.publisherId,
        userKey: input.userKey,
        sessionId: input.sessionId,
        presentation: input.presentation,
        device: { type: 'mobile', os: 'cocos-creator', ...(input.device || {}) },
        geo: { country: input.geo?.country },
        consent: { ...input.consent, gppSid },
        keywords: input.keywords,
      }),
    });
    if (resp.status === 204) {
      return { filled: false, noFillReason: resp.headers.get('X-AdsOS-No-Fill-Reason') || 'no_fill' };
    }
    if (resp.status !== 200) throw new Error(`ad request failed: HTTP ${resp.status}`);
    const parsed = (await resp.json()) as { decision?: Decision };
    if (!parsed.decision || !parsed.decision.trackers?.click) throw new Error('malformed decision');
    return { filled: true, decision: parsed.decision };
  }

  async trackImpression(decision: Decision, rendered = true): Promise<number> {
    const proof = parseTrackerProof(decision.trackers.impression);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [{ request_id: proof.rid, event_type: 'impression', exp: proof.exp, sig: proof.sig, rendered }],
      }),
    });
    return resp.status;
  }

  async trackViewability(decision: Decision, visibleRatioBps: number, continuousVisibleMs: number, pageVisible = true): Promise<number> {
    const proof = parseTrackerProof(decision.trackers.viewability);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [{
          request_id: proof.rid,
          event_type: 'viewability',
          exp: proof.exp,
          sig: proof.sig,
          publisher_type: 'in_game',
          visible_ratio_bps: visibleRatioBps,
          continuous_visible_ms: continuousVisibleMs,
          page_visible: pageVisible,
          occluded: false,
        }],
      }),
    });
    return resp.status;
  }

  async trackClick(decision: Decision): Promise<number> {
    const proof = parseTrackerProof(decision.trackers.click);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [{ request_id: proof.rid, event_type: 'click', exp: proof.exp, sig: proof.sig }],
      }),
    });
    return resp.status;
  }

  async releaseOnNoRender(decision: Decision, reason = 'no_render'): Promise<number> {
    const proof = parseTrackerProof(decision.trackers.impression);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/reservations/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: proof.rid, exp: proof.exp, sig: proof.sig, reason }),
    });
    return resp.status;
  }

  buildVastUrl(siteId: string, zoneId: string, placement = 'rewarded', extra?: Record<string, string>): string {
    const u = new URL(`${this.endpoint}/v1/vast`);
    u.searchParams.set('site', siteId);
    u.searchParams.set('zone', zoneId);
    u.searchParams.set('placement', placement);
    u.searchParams.set('brand_id', this.brandId);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    }
    return u.toString();
  }
}
