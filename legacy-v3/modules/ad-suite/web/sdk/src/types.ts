export type ConsentRegion = 'GDPR' | 'GPP' | 'CCPA' | 'PIPL' | 'NONE';

export interface ConsentSignal {
  region: ConsentRegion;
  tcf?: string | null;
  gpp?: string | null;
  ccpa?: string | null;
  purposeConsents?: string[];
}

export interface PublisherConfig {
  endpoint: string;
  siteId: string;
  zoneId: string;
  publisherId?: string;
  consent?: ConsentSignal;
  sdkVersion?: string;
  /** Prefer sealed viewability when cryptoSession present (default true). */
  preferSealedViewability?: boolean;
}

export interface TransportResult {
  ok: boolean;
  status?: number;
  beacon?: boolean;
  buffered?: boolean;
  queued?: boolean;
  error?: string;
  /** Parsed JSON body when available (ad/request decision, etc.). */
  data?: unknown;
}

export type TransportFn = (path: string, payload: unknown) => Promise<TransportResult>;

export interface AdRequestContext {
  requestId?: string;
  pageUrl?: string | null;
  userAgent?: string;
  device?: Record<string, unknown>;
  geo?: Record<string, unknown>;
  keywords?: string[];
  fingerprint?: Record<string, unknown>;
  userKey?: string | null;
}

export interface TrackEventContext {
  eventId?: string;
  requestId?: string;
  auctionId?: string;
  campaignId?: string;
  creativeId?: string;
  metadata?: Record<string, unknown>;
}

export interface ViewabilityOptions {
  threshold?: number;
  minVisibleMs?: number;
}

export interface ViewProof {
  v: number;
  kind: 'viewability';
  geometry: {
    maxRatio: number;
    continuousVisibleMs: number;
    threshold: number;
    viewport: { w: number; h: number };
    slot: { w: number; h: number };
    samples: Array<{ t: number; ratio: number }>;
  };
  page: {
    visibilityStateAtViewable: string;
    hiddenMsDuringSession: number;
    hadFocus: boolean;
  };
  occlusion: { centerHitSelf: boolean; opacity: number };
  env: { riskScore: number; reasons: string[]; signalHash: string };
  timing: { tRender: number; tViewStart: number; tViewable: number };
  billableCandidate: boolean;
  clientReasons: string[];
  ts: number;
  requestId?: string;
  auctionId?: string;
  campaignId?: string;
  creativeId?: string;
  siteId?: string;
  zoneId?: string;
  sessionId?: string;
  viewToken?: string;
  impToken?: string;
}

export interface ViewabilityPayload {
  threshold: number;
  visibleMs: number;
  maxRatio?: number;
  proof?: ViewProof;
}

export interface PublisherSdk {
  requestAd(context?: AdRequestContext): Promise<TransportResult>;
  trackImpression(event?: TrackEventContext): Promise<TransportResult>;
  trackViewability(event?: TrackEventContext): Promise<TransportResult>;
  /** Seal multi-signal proof and POST viewability (preferred billing path for CPM). */
  trackViewabilityProof(proof: ViewProof, event?: TrackEventContext): Promise<TransportResult>;
  trackClick(event?: TrackEventContext): Promise<TransportResult>;
  trackConversion(event?: TrackEventContext): Promise<TransportResult>;
  reportFraudSignal(event?: TrackEventContext): Promise<TransportResult>;
  trackBatch(events: Array<TrackEventContext & { type: string }>): Promise<TransportResult>;
  observeViewability(
    element: Element,
    onViewable: (payload: ViewabilityPayload) => void,
    options?: ViewabilityOptions,
  ): { disconnect(): void };
  /** Start multi-signal session and auto-report sealed/plain viewability when MRC met. */
  startViewSession(element: Element, options?: ViewabilityOptions & { autoTrack?: boolean }): { disconnect(): void };
  /** Seal + POST video progress (CPV); auto-bind HTMLVideoElement progress quartiles. */
  trackVideoProgressProof(
    proof: import('./video.js').VideoProgressProof,
    event?: TrackEventContext,
  ): Promise<TransportResult>;
  bindVideoProgress(
    video: HTMLVideoElement,
    options?: import('./video.js').VideoProgressOptions & { autoTrack?: boolean },
  ): { disconnect(): void };
  renderAd?(container: HTMLElement, decision: import('./render.js').AuctionDecision): HTMLElement;
}

export const SDK_PATHS = {
  adRequest: '/v1/ad/request',
  trackImpression: '/v1/track/impression',
  trackViewability: '/v1/track/viewability',
  trackProgress: '/v1/track/progress',
  trackClick: '/v1/track/click',
  trackConversion: '/v1/track/conversion',
  trackBatch: '/v1/events/batch',
  fraudSignal: '/v1/events',
} as const;
