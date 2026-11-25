// AdsOS 4.0 React Native host SDK client.
// Targets 4.0 endpoints: /v1/ad/request, /v1/events/batch, /v1/vast, /v1/vast/event,
// /v1/reservations/release with signed tracker proofs (rid, exp, sig), consent, lifecycle.

export interface ConsentSignal {
  region: 'GDPR' | 'GPP' | 'CCPA' | 'PIPL' | 'NONE';
  tcf?: string;
  gpp?: string;
  ccpa?: string;
  purposeConsents?: string[];
  withdrawn?: boolean;
  denied?: boolean;
}

export interface AdRequestInput {
  siteId: string;
  zoneId: string;
  publisherId?: string;
  userKey?: string;
  sessionId?: string;
  device: { type: 'mobile' | 'tablet'; language?: string; width?: number; height?: number };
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
  trackers: { impression: string; viewability: string; click: string };
  landingUrl?: string;
  deepLinkUrl?: string;
}

export interface AdsosRnConfig {
  endpoint: string;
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
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestId,
      siteId: input.siteId,
      zoneId: input.zoneId,
      publisherId: input.publisherId,
      userKey: input.userKey,
      sessionId: input.sessionId,
      device: input.device,
      geo: input.geo ?? {},
      consent: input.consent,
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
