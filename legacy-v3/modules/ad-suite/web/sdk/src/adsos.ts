import { normalizeConsent } from './consent.js';
import { createCryptoVM, type CryptoSessionClient, type CryptoVM } from './crypto-vm.js';
import { createBrowserTransport, createBufferedTransport } from './transport.js';
import type {
  AdRequestContext,
  PublisherConfig,
  PublisherSdk,
  TrackEventContext,
  TransportFn,
  TransportResult,
  ViewabilityOptions,
  ViewabilityPayload,
  ViewProof,
} from './types.js';
import { SDK_PATHS } from './types.js';
import { observeViewability, startViewSession } from './viewability.js';
import { bindVideoProgress, sealVideoProgress, type VideoProgressProof } from './video.js';
import { renderAd as renderAdImpl } from './render.js';

function randomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  // cryptography-014: prefer real CSPRNG bytes over Math.random() when
  // randomUUID is unavailable (older browsers); Math.random stays as the last
  // resort for non-secure contexts without Web Crypto.
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(16);
    crypto.getRandomValues(buf);
    let hex = '';
    for (let i = 0; i < buf.length; i++) hex += buf[i].toString(16).padStart(2, '0');
    return `${prefix}_${hex}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2)}`;
}

/** Last auction tokens for Phase A track signing (docsv3/06). */
type SessionTokens = {
  requestId?: string;
  auctionId?: string;
  campaignId?: string;
  creativeId?: string;
  impToken?: string;
  viewToken?: string;
  clickToken?: string;
  /** Epoch ms when MRC-style viewability first fired (docsv6 timeToClick). */
  firstViewableAt?: number;
  /** Epoch ms when ad was rendered / request returned. */
  tRender?: number;
};

export function createPublisherSdk(config: PublisherConfig, transport?: TransportFn): PublisherSdk {
  if (!config?.siteId || !config?.zoneId) throw new Error('siteId and zoneId are required');
  const send = transport ?? createBrowserTransport(config.endpoint, { preferBeacon: true, keepalive: true });
  let session: SessionTokens = {};
  let cryptoVM: CryptoVM | null = null;
  const preferSealed = config.preferSealedViewability !== false;
  const endpointBase = (config.endpoint || '').replace(/\/$/, '');

  function basePayload(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      siteId: config.siteId,
      zoneId: config.zoneId,
      publisherId: config.publisherId,
      ts: Date.now(),
      consent: normalizeConsent(config.consent ?? { region: 'NONE' }),
      sdkVersion: config.sdkVersion ?? '0.2.0',
      ...extra,
    };
  }

  function extractTokens(data: unknown, requestId: string): void {
    if (!data || typeof data !== 'object') return;
    const root = data as Record<string, unknown>;
    const decision = (root.decision ?? root) as Record<string, unknown>;
    if (!decision || typeof decision !== 'object') return;
    session = {
      requestId,
      auctionId: typeof decision.auctionId === 'string' ? decision.auctionId : undefined,
      campaignId: typeof decision.campaignId === 'string' ? decision.campaignId : undefined,
      creativeId: typeof decision.creativeId === 'string' ? decision.creativeId : undefined,
      impToken: typeof decision.impToken === 'string' ? decision.impToken : undefined,
      viewToken: typeof decision.viewToken === 'string' ? decision.viewToken : undefined,
      clickToken: typeof decision.clickToken === 'string' ? decision.clickToken : undefined,
    };
    const cs = root.cryptoSession as CryptoSessionClient | undefined;
    // adsos-v2 的 WASM 封装是没有源码构建步骤的二进制文件，没有随 SDK 复制；只用 Web Crypto 的实现，
    // 不再去请求 /sdk/crypto-wasm/（MB-14）。
    cryptoVM = createCryptoVM(cs ?? null, { baseUrl: endpointBase, preferWasm: false });
  }

  async function requestAd(context: AdRequestContext = {}): Promise<TransportResult> {
    const requestId = context.requestId ?? randomId('req');
    const result = await send(
      SDK_PATHS.adRequest,
      basePayload({
        requestId,
        pageUrl: context.pageUrl ?? (typeof location !== 'undefined' ? location.href : null),
        userAgent: context.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : 'browser'),
        device: context.device ?? {},
        geo: context.geo ?? {},
        keywords: context.keywords ?? [],
        fingerprint: context.fingerprint ?? {},
        userKey: context.userKey ?? null,
      }),
    );
    if (result.ok && result.data) {
      extractTokens(result.data, requestId);
      session.tRender = Date.now();
      // reset viewable clock for new auction
      session.firstViewableAt = undefined;
    }
    return result;
  }

  async function track(path: string, type: string, event: TrackEventContext = {}): Promise<TransportResult> {
    const metadata: Record<string, unknown> = { ...(event.metadata ?? {}) };
    if (!metadata.trackToken) {
      if (type === 'impression' && session.impToken) {
        metadata.trackToken = session.impToken;
        metadata.impToken = session.impToken;
      }
      if (type === 'viewability' && (session.viewToken || session.impToken)) {
        metadata.trackToken = session.viewToken || session.impToken;
        metadata.viewToken = session.viewToken || session.impToken;
        if (session.impToken) metadata.impToken = session.impToken;
      }
      if (type === 'click' && session.clickToken) {
        metadata.trackToken = session.clickToken;
        metadata.clickToken = session.clickToken;
      }
    }
    if (typeof navigator !== 'undefined' && !metadata.user_agent) {
      metadata.user_agent = navigator.userAgent;
    }
    // docsv6: platform minViewBeforeClickMs uses time_to_click_ms / firstViewableAt
    if (type === 'click') {
      const clickAt = Date.now();
      if (metadata.time_to_click_ms == null && metadata.timeToClickMs == null) {
        const anchor = session.firstViewableAt ?? session.tRender;
        if (anchor != null) {
          const ttc = Math.max(0, clickAt - anchor);
          metadata.time_to_click_ms = ttc;
          metadata.timeToClickMs = ttc;
        }
      }
      if (session.firstViewableAt != null && metadata.firstViewableAt == null) {
        metadata.firstViewableAt = session.firstViewableAt;
      }
      if (metadata.clickAt == null) {
        metadata.clickAt = clickAt;
      }
    }
    if (type === 'viewability' && session.firstViewableAt == null) {
      session.firstViewableAt = Date.now();
    }
    return send(
      path,
      basePayload({
        eventId: event.eventId ?? randomId(type),
        type,
        requestId: event.requestId ?? session.requestId,
        auctionId: event.auctionId ?? session.auctionId,
        campaignId: event.campaignId ?? session.campaignId,
        creativeId: event.creativeId ?? session.creativeId,
        metadata,
      }),
    );
  }

  async function trackViewabilityProof(proof: ViewProof, event: TrackEventContext = {}): Promise<TransportResult> {
    const enriched: ViewProof = {
      ...proof,
      requestId: event.requestId ?? session.requestId ?? proof.requestId,
      auctionId: (event.auctionId ?? session.auctionId ?? proof.auctionId) as string | undefined,
      campaignId: (event.campaignId ?? session.campaignId ?? proof.campaignId) as string | undefined,
      creativeId: (event.creativeId ?? session.creativeId ?? proof.creativeId) as string | undefined,
      siteId: config.siteId,
      zoneId: config.zoneId,
      viewToken: session.viewToken || session.impToken,
      impToken: session.impToken,
    };

    const metadata: Record<string, unknown> = {
      ...(event.metadata ?? {}),
      // flat helpers for server gate without unseal
      maxRatio: enriched.geometry.maxRatio,
      continuousVisibleMs: enriched.geometry.continuousVisibleMs,
      visibleMs: enriched.geometry.continuousVisibleMs,
      visibilityState: enriched.page.visibilityStateAtViewable,
      envRiskScore: enriched.env.riskScore,
      billableCandidate: enriched.billableCandidate,
      geometry: enriched.geometry,
      page: enriched.page,
      occlusion: enriched.occlusion,
      env: enriched.env,
      timing: enriched.timing,
      trackToken: session.viewToken || session.impToken,
      viewToken: session.viewToken || session.impToken,
      impToken: session.impToken,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    };

    if (preferSealed && cryptoVM) {
      try {
        const env = await cryptoVM.seal(enriched as unknown as Record<string, unknown>);
        metadata.crypto = env;
        // strip large plaintext when sealed (server unseals)
        delete metadata.geometry;
        delete metadata.page;
        delete metadata.occlusion;
        delete metadata.env;
        delete metadata.timing;
        delete metadata.maxRatio;
        delete metadata.continuousVisibleMs;
        delete metadata.visibleMs;
        metadata.sealed = true;
      } catch {
        // web-client-js-017: fail closed on seal failure — a plaintext proof
        // is client-asserted and forgeable, so it must not downgrade the
        // integrity envelope. Send the non-billable marker without the proof.
        metadata.sealError = true;
        delete metadata.geometry;
        delete metadata.page;
        delete metadata.occlusion;
        delete metadata.env;
        delete metadata.timing;
        delete metadata.maxRatio;
        delete metadata.continuousVisibleMs;
        delete metadata.visibleMs;
        metadata.billableCandidate = false;
      }
    }

    if (session.firstViewableAt == null) {
      session.firstViewableAt = Date.now();
    }
    metadata.firstViewableAt = session.firstViewableAt;

    return send(
      SDK_PATHS.trackViewability,
      basePayload({
        eventId: event.eventId ?? randomId('viewability'),
        type: 'viewability',
        requestId: enriched.requestId,
        auctionId: enriched.auctionId,
        campaignId: enriched.campaignId,
        creativeId: enriched.creativeId,
        metadata,
      }),
    );
  }

  function startViewSessionBound(element: Element, options: ViewabilityOptions & { autoTrack?: boolean } = {}) {
    const autoTrack = options.autoTrack !== false;
    if (session.tRender == null) {
      session.tRender = Date.now();
    }
    return startViewSession(
      element,
      (proof) => {
        if (session.firstViewableAt == null) {
          session.firstViewableAt = proof.ts ?? Date.now();
        }
        if (autoTrack) {
          void trackViewabilityProof(proof);
        }
      },
      options,
    );
  }

  async function trackVideoProgressProof(
    proof: VideoProgressProof,
    event: TrackEventContext = {},
  ): Promise<TransportResult> {
    const enriched: VideoProgressProof = {
      ...proof,
      requestId: event.requestId ?? session.requestId ?? proof.requestId,
      auctionId: (event.auctionId ?? session.auctionId ?? proof.auctionId) as string | undefined,
      campaignId: (event.campaignId ?? session.campaignId ?? proof.campaignId) as string | undefined,
      creativeId: (event.creativeId ?? session.creativeId ?? proof.creativeId) as string | undefined,
      siteId: config.siteId,
      zoneId: config.zoneId,
      viewToken: session.viewToken || session.impToken,
      impToken: session.impToken,
    };
    const metadata: Record<string, unknown> = {
      ...(event.metadata ?? {}),
      kind: 'video_progress',
      progress: enriched.progress,
      quartile: enriched.quartile,
      trackToken: session.viewToken || session.impToken,
      viewToken: session.viewToken || session.impToken,
      impToken: session.impToken,
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
    };
    if (preferSealed && cryptoVM) {
      const sealed = await sealVideoProgress(cryptoVM, enriched);
      if (sealed.sealed && sealed.crypto) {
        metadata.crypto = sealed.crypto;
        metadata.sealed = true;
        // do not send plaintext progress fields when sealed (server unseals)
        delete metadata.progress;
        delete metadata.quartile;
      } else {
        // web-client-js-017: fail closed — do not downgrade to the plaintext
        // progress claim when the seal failed.
        metadata.sealError = true;
        delete metadata.progress;
        delete metadata.quartile;
      }
    }
    return send(
      SDK_PATHS.trackProgress,
      basePayload({
        eventId: event.eventId ?? randomId('progress'),
        type: 'progress',
        requestId: enriched.requestId,
        auctionId: enriched.auctionId,
        campaignId: enriched.campaignId,
        creativeId: enriched.creativeId,
        metadata,
      }),
    );
  }

  function bindVideoProgressBound(
    video: HTMLVideoElement,
    options: import('./video.js').VideoProgressOptions & { autoTrack?: boolean } = {},
  ) {
    const autoTrack = options.autoTrack !== false;
    return bindVideoProgress(
      video,
      (proof) => {
        if (autoTrack) void trackVideoProgressProof(proof);
      },
      options,
    );
  }

  return {
    requestAd,
    trackImpression: (event) => track(SDK_PATHS.trackImpression, 'impression', event),
    trackViewability: (event) => track(SDK_PATHS.trackViewability, 'viewability', event),
    trackViewabilityProof,
    trackVideoProgressProof,
    bindVideoProgress: bindVideoProgressBound,
    trackClick: (event) => track(SDK_PATHS.trackClick, 'click', event),
    trackConversion: (event) => track(SDK_PATHS.trackConversion, 'conversion', event),
    reportFraudSignal: (event) => track(SDK_PATHS.fraudSignal, 'fraud_signal', event),
    trackBatch: (events) =>
      send(SDK_PATHS.trackBatch, {
        events: events.map((event) => {
          const metadata: Record<string, unknown> = { ...(event.metadata ?? {}) };
          if (!metadata.trackToken && session.impToken) {
            metadata.trackToken = session.impToken;
          }
          return basePayload({
            ...event,
            eventId: event.eventId ?? randomId(event.type),
            requestId: event.requestId ?? session.requestId,
            auctionId: event.auctionId ?? session.auctionId,
            campaignId: event.campaignId ?? session.campaignId,
            creativeId: event.creativeId ?? session.creativeId,
            metadata,
          });
        }),
      }),
    observeViewability: (element, onViewable, options) => observeViewability(element, onViewable, options),
    startViewSession: startViewSessionBound,
    renderAd: (container, decision) => renderAdImpl(container, decision),
  };
}

export { createBrowserTransport, createBufferedTransport, observeViewability, startViewSession, createCryptoVM };
export type { ViewabilityPayload, ViewabilityOptions, ViewProof, CryptoSessionClient };
export * from './consent.js';
export * from './types.js';
