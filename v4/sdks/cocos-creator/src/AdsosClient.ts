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

export const COMPLIANCE_I18N_LABELS: Record<string, {
  adLabel: string;
  whyThisAd: string;
  doNotSell: string;
  aiLabel: string;
  reportOrMute: string;
  feedbackSubmitted: string;
  closeAd: string;
}> = {
  'zh-CN': { adLabel: '广告', whyThisAd: '为什么看到此广告', doNotSell: '请勿出售个人信息', aiLabel: '由AI生成', reportOrMute: '举报 / 屏蔽', feedbackSubmitted: '已提交反馈', closeAd: '关闭' },
  'zh-TW': { adLabel: '廣告', whyThisAd: '為什麼看到此廣告', doNotSell: '請勿出售個人資訊', aiLabel: '由AI生成', reportOrMute: '檢舉 / 屏蔽', feedbackSubmitted: '已提交回饋', closeAd: '關閉' },
  'en': { adLabel: 'Sponsored', whyThisAd: 'Why this ad', doNotSell: 'Do Not Sell My Info', aiLabel: 'AI-generated', reportOrMute: 'Report / Mute', feedbackSubmitted: 'Feedback submitted', closeAd: 'Close' },
  'ja': { adLabel: '広告', whyThisAd: 'この広告について', doNotSell: '個人情報の販売を拒否', aiLabel: 'AI生成', reportOrMute: '報告 / 非表示', feedbackSubmitted: '送信しました', closeAd: '閉じる' },
  'ko': { adLabel: '광고', whyThisAd: '이 광고 정보', doNotSell: '개인정보 판매 거부', aiLabel: 'AI 생성', reportOrMute: '신고 / 숨기기', feedbackSubmitted: '제출됨', closeAd: '닫기' },
  'es': { adLabel: 'Publicidad', whyThisAd: 'Por qué este anuncio', doNotSell: 'No vender mi información', aiLabel: 'Generado por IA', reportOrMute: 'Reportar / Silenciar', feedbackSubmitted: 'Enviado', closeAd: 'Cerrar' },
  'pt': { adLabel: 'Publicidade', whyThisAd: 'Por que este anúncio', doNotSell: 'Não vender minhas informações', aiLabel: 'Gerado por IA', reportOrMute: 'Denunciar / Silenciar', feedbackSubmitted: 'Enviado', closeAd: 'Fechar' },
  'ru': { adLabel: 'Реклама', whyThisAd: 'Почему эта реклама', doNotSell: 'Не продавать данные', aiLabel: 'Создано ИИ', reportOrMute: 'Пожаловаться / Скрыть', feedbackSubmitted: 'Отправлено', closeAd: 'Закрыть' },
  'de': { adLabel: 'Anzeige', whyThisAd: 'Warum diese Anzeige', doNotSell: 'Daten nicht verkaufen', aiLabel: 'KI-generiert', reportOrMute: 'Melden / Stummschalten', feedbackSubmitted: 'Gesendet', closeAd: 'Schließen' },
  'fr': { adLabel: 'Publicité', whyThisAd: 'Pourquoi cette publicité', doNotSell: 'Ne pas vendre mes infos', aiLabel: 'Généré par IA', reportOrMute: 'Signaler / Masquer', feedbackSubmitted: 'Envoyé', closeAd: 'Fermer' },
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
  durationSec?: number;
  kind?: string;
  html?: string;
  imageUrl?: string;
  videoUrl?: string;
  landingUrl?: string;
  deepLinkUrl?: string;
  passback?: boolean;
  passbackHtml?: string;
  passback_html?: string;
  reason?: string;
  compliance?: ComplianceDecision;
  trackers: { impression: string; viewability: string; click: string; progress?: string; complete?: string };
}

export interface CocosClientConfig {
  endpoint: string;
  brandId?: string;
  fetchImpl?: typeof fetch;
  requestIdPrefix?: string;
  now?: () => number;
}

export function sanitizePassbackHtml(html: string): string {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(javascript|vbscript)\s*:/gi, 'about:blank#');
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
    this.brandId = String(cfg.brandId || '').trim();
    this.fetchImpl = cfg.fetchImpl || globalThis.fetch;
    this.requestIdPrefix = cfg.requestIdPrefix || 'cc';
    this.now = cfg.now || Date.now;
  }

  private resolveBrand(override?: string): string {
    return String(override ?? this.brandId ?? '').trim();
  }

  private buildHeaders(overrideBrand?: string): Record<string, string> {
    const hdr: Record<string, string> = { 'Content-Type': 'application/json' };
    const brand = this.resolveBrand(overrideBrand);
    if (brand) hdr['X-AdsOS-Brand-ID'] = brand;
    return hdr;
  }

  async requestAd(input: AdRequestInput): Promise<{
    filled: boolean;
    passback?: boolean;
    passbackHtml?: string;
    decision?: Decision;
    noFillReason?: string;
  }> {
    const nowMs = this.now();
    const requestId = `${this.requestIdPrefix}_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const brand = this.resolveBrand(input.brandId);
    const gppSid = Array.isArray(input.consent.gppSid) ? input.consent.gppSid.join(',') : input.consent.gppSid;
    const headers = this.buildHeaders(brand);
    headers['Cache-Control'] = 'no-store';
    const payload: Record<string, unknown> = {
      requestId,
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
    };
    if (brand) payload.brand_id = brand;
    const resp = await this.fetchImpl(`${this.endpoint}/v1/ad/request`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (resp.status === 204) {
      return { filled: false, noFillReason: resp.headers.get('X-AdsOS-No-Fill-Reason') || 'no_fill' };
    }
    if (resp.status !== 200) throw new Error(`ad request failed: HTTP ${resp.status}`);
    const parsed = (await resp.json()) as {
      fill?: boolean;
      passback?: boolean;
      passback_html?: string;
      reason?: string;
      decision?: Decision;
    };
    const rawPb = parsed.passback_html || parsed.decision?.passbackHtml || parsed.decision?.passback_html || '';
    const isPassback = Boolean(parsed.passback || parsed.decision?.passback || (parsed.fill === false && rawPb));
    if (isPassback) {
      return {
        filled: false,
        passback: true,
        passbackHtml: sanitizePassbackHtml(rawPb),
        noFillReason: parsed.reason || parsed.decision?.reason || 'no_fill',
        decision: parsed.decision,
      };
    }
    if (!parsed.decision || !parsed.decision.trackers?.click) throw new Error('malformed decision');
    return { filled: true, decision: parsed.decision };
  }

  async trackImpression(decision: Decision, rendered = true): Promise<number> {
    if (decision.passback) return 204;
    const proof = parseTrackerProof(decision.trackers.impression);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        events: [{ request_id: proof.rid, event_type: 'impression', exp: proof.exp, sig: proof.sig, rendered }],
      }),
    });
    return resp.status;
  }

  async trackViewability(
    decision: Decision,
    visibleRatioBps: number,
    continuousVisibleMs: number,
    pageVisible = true,
  ): Promise<number> {
    if (decision.passback) return 204;
    const proof = parseTrackerProof(decision.trackers.viewability);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: this.buildHeaders(),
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

  async trackVastComplete(decision: Decision, completionPctBps = 10000): Promise<number> {
    if (decision.passback) return 204;
    const proof = parseTrackerProof(
      decision.trackers.progress || decision.trackers.complete || decision.trackers.viewability || decision.trackers.impression,
    );
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        events: [{
          request_id: proof.rid,
          event_type: 'vast_complete',
          exp: proof.exp,
          sig: proof.sig,
          publisher_type: 'in_game',
          completion_pct_bps: completionPctBps,
          visible_ratio_bps: 10000,
          page_visible: true,
        }],
      }),
    });
    return resp.status;
  }

  async trackClick(
    decision: Decision,
    opts?: { timeToClickMs?: number; visibleRatioBps?: number; pageVisible?: boolean },
  ): Promise<number> {
    if (decision.passback) return 204;
    const proof = parseTrackerProof(decision.trackers.click);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({
        events: [{
          request_id: proof.rid,
          event_type: 'click',
          exp: proof.exp,
          sig: proof.sig,
          time_to_click_ms: opts?.timeToClickMs,
          visible_ratio_bps: opts?.visibleRatioBps,
          page_visible: opts?.pageVisible ?? true,
        }],
      }),
    });
    return resp.status;
  }

  async reportAd(
    decision: Decision | null,
    opts?: {
      brandId?: string;
      reasonCode?: 'offensive' | 'misleading' | 'irrelevant' | 'repetitive' | 'malware' | 'illegal' | 'other';
      action?: 'report' | 'mute';
      comment?: string;
      pageUrl?: string;
      userKey?: string;
      siteId?: string;
      zoneId?: string;
      publisherId?: string;
    },
  ): Promise<{ status: number; body: Record<string, unknown> | null }> {
    const brand = this.resolveBrand(opts?.brandId);
    const payload: Record<string, unknown> = {
      request_id: decision?.requestId || '',
      campaign_id: decision?.campaignId || '',
      creative_id: decision?.creativeId || '',
      site_id: opts?.siteId || '',
      zone_id: opts?.zoneId || '',
      publisher_id: opts?.publisherId || '',
      reason_code: opts?.reasonCode || 'misleading',
      action: opts?.action || 'report',
      comment: opts?.comment || '',
      page_url: opts?.pageUrl || '',
      user_key: opts?.userKey || '',
    };
    if (brand) payload.brand_id = brand;
    const resp = await this.fetchImpl(`${this.endpoint}/v1/public/ad-feedback`, {
      method: 'POST',
      headers: this.buildHeaders(brand),
      body: JSON.stringify(payload),
    });
    const body = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: resp.status, body };
  }

  async reportAdFeedback(
    decision: Decision | null,
    opts?: Parameters<AdsosClient['reportAd']>[1],
  ): Promise<{ status: number; body: Record<string, unknown> | null }> {
    return this.reportAd(decision, opts);
  }

  async submitCmpReceipt(input: {
    brandId?: string;
    receiptId?: string;
    siteId: string;
    zoneId?: string;
    userKey?: string;
    cmpVendor?: string;
    consentMode: string;
    region?: string;
    gdprApplies?: boolean;
    tcfString?: string;
    usPrivacy?: string;
    gppString?: string;
    purposes?: Record<string, unknown>;
  }): Promise<{ status: number; body: Record<string, unknown> | null }> {
    const brand = this.resolveBrand(input.brandId);
    const payload: Record<string, unknown> = {
      receipt_id: input.receiptId || '',
      site_id: input.siteId,
      zone_id: input.zoneId || '',
      user_key: input.userKey || '',
      cmp_vendor: input.cmpVendor || '',
      consent_mode: input.consentMode,
      region: input.region || 'NONE',
      gdpr_applies: Boolean(input.gdprApplies),
      tcf_string: input.tcfString || '',
      us_privacy: input.usPrivacy || '',
      gpp_string: input.gppString || '',
      purposes: input.purposes || {},
    };
    if (brand) payload.brand_id = brand;
    const resp = await this.fetchImpl(`${this.endpoint}/v1/public/cmp/receipt`, {
      method: 'POST',
      headers: this.buildHeaders(brand),
      body: JSON.stringify(payload),
    });
    const body = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: resp.status, body };
  }

  async releaseOnNoRender(decision: Decision, reason = 'no_render'): Promise<number> {
    if (decision.passback) return 204;
    const proof = parseTrackerProof(decision.trackers.impression);
    const resp = await this.fetchImpl(`${this.endpoint}/v1/reservations/release`, {
      method: 'POST',
      headers: this.buildHeaders(),
      body: JSON.stringify({ request_id: proof.rid, exp: proof.exp, sig: proof.sig, reason }),
    });
    return resp.status;
  }

  buildVastUrl(siteId: string, zoneId: string, placement = 'rewarded', extra?: Record<string, string>): string {
    const u = new URL(`${this.endpoint}/v1/vast`);
    u.searchParams.set('site', siteId);
    u.searchParams.set('zone', zoneId);
    u.searchParams.set('placement', placement);
    if (this.brandId) u.searchParams.set('brand_id', this.brandId);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
    }
    return u.toString();
  }
}
