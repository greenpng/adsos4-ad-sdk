import { createPublisherSdk, createBrowserTransport, observeViewability } from './adsos.js';
import { renderAd } from './render.js';
import type { AuctionDecision } from './render.js';
import type { PublisherConfig, TransportFn, TransportResult } from './types.js';
import { SDK_PATHS } from './types.js';

export type AdsOSInitConfig = PublisherConfig & {
  /** CSS selector for slot container (default `[data-zone="${zoneId}"]`). */
  slot?: string;
};

function resolveSlot(config: AdsOSInitConfig): HTMLElement | null {
  const sel = config.slot ?? `[data-zone="${config.zoneId}"]`;
  return document.querySelector(sel) as HTMLElement | null;
}

function extractDecision(data: unknown, endpoint?: string): AuctionDecision | null {
  if (!data || typeof data !== 'object') return null;
  const root = data as Record<string, unknown>;
  const decision = (root.decision ?? root) as Record<string, unknown>;
  if (!decision || typeof decision !== 'object') return null;
  const html = typeof decision.html === 'string' ? decision.html : '';
  const campaignId = typeof decision.campaignId === 'string' ? decision.campaignId : '';
  if (!html && !campaignId) return null;
  return {
    html,
    width: typeof decision.width === 'number' ? decision.width : undefined,
    height: typeof decision.height === 'number' ? decision.height : undefined,
    format: typeof decision.format === 'string' ? decision.format : undefined,
    sandbox: decision.sandbox !== false,
    campaignId: campaignId || undefined,
    creativeId: typeof decision.creativeId === 'string' ? decision.creativeId : undefined,
    auctionId: typeof decision.auctionId === 'string' ? decision.auctionId : undefined,
    // ad-serving-bridge-001: the sandbox click bridge only navigates the
    // parent through this endpoint's /v1/track/click 中转.
    endpoint,
  };
}

/**
 * Absolutize server-relative tracker hrefs against the configured endpoint.
 * The ad-server serves the click 中转 as a root-relative path (/v1/track/click?
 * ...); inside a sandboxed srcdoc frame a relative href would resolve against
 * the PUBLISHER origin and route the click to the wrong host.
 */
function absolutizeTrackerHrefs(html: string, endpoint: string): string {
  if (!html) return html;
  const base = endpoint.replace(/\/$/, '');
  // Quoted forms first (double/single), then the unquoted hand-written form —
  // a regex requiring quotes silently left bare href=/v1/... attributes
  // publisher-relative (the bridge's endpoint check now also fails them
  // closed, so a miss degrades to a dead link, never a wrong-host redirect).
  return html
    .replace(/(href|src)=(["'])(\/v1\/[^"']*)\2/g, (_m, attr: string, q: string, path: string) => {
      return `${attr}=${q}${base}${path}${q}`;
    })
    .replace(/(href|src)=(\/v1\/[^\s"'<>]+)/g, (_m, attr: string, path: string) => {
      return `${attr}=${base}${path}`;
    });
}

function createInitTransport(endpoint: string): TransportFn {
  const track = createBrowserTransport(endpoint, { preferBeacon: true, keepalive: true });
  return async (path, payload): Promise<TransportResult> => {
    if (path !== SDK_PATHS.adRequest) {
      return track(path, payload);
    }
    const url = `${endpoint.replace(/\/$/, '')}${path}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data: unknown;
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text) as unknown;
      } catch {
        data = text;
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      error: response.ok ? undefined : `http_${response.status}`,
    };
  };
}

async function runInit(config: AdsOSInitConfig): Promise<void> {
  const el = resolveSlot(config);
  if (!el) throw new Error(`AdsOS.init: slot not found (${config.slot ?? config.zoneId})`);

  const tagStart = Date.now();
  el.setAttribute('data-t-tag-start', String(tagStart));
  const tRequestStart = Date.now();
  el.setAttribute('data-t-request-start', String(tRequestStart));

  const sdk = createPublisherSdk(config, createInitTransport(config.endpoint));
  const result = await sdk.requestAd({
    geo: { country: 'US' },
    device: {
      type: typeof window !== 'undefined' && window.innerWidth < 768 ? 'mobile' : 'desktop',
      language: typeof navigator !== 'undefined' ? navigator.language || 'en' : 'en',
    },
  });

  const tRequestEnd = Date.now();
  el.setAttribute('data-t-request-end', String(tRequestEnd));
  el.setAttribute('data-t-request-ms', String(tRequestEnd - tRequestStart));

  const decision = result.ok ? extractDecision(result.data, config.endpoint) : null;
  if (!decision) {
    el.setAttribute('data-filled', '0');
    return;
  }
  decision.html = absolutizeTrackerHrefs(decision.html, config.endpoint);

  renderAd(el, decision);
  // CPV wiring: a rendered video creative needs the progress→quartile binding
  // (timeupdate → sealed /v1/track/progress) — without it user-initiated
  // playback never converts to a billable view.
  try {
    const vid = el.querySelector('video');
    if (vid) sdk.bindVideoProgress(vid as HTMLVideoElement);
  } catch (eBind) {
    /* non-fatal: video billing falls back to explicit publisher binding */
  }
  const tFilled = Date.now();
  el.setAttribute('data-filled', '1');
  el.setAttribute('data-t-filled', String(tFilled));
  el.setAttribute('data-t-total-ms', String(tFilled - tagStart));
  el.setAttribute('data-t-render-ms', String(tFilled - tRequestEnd));
  el.setAttribute('data-isolation', decision.sandbox !== false ? 'sandbox' : 'inline');
  if (decision.campaignId) el.setAttribute('data-campaign-id', decision.campaignId);

  void sdk.trackImpression({});
  observeViewability(el, () => {
    void sdk.trackViewability({});
  });
}

function init(config: AdsOSInitConfig): void {
  void runInit(config).catch((err) => {
    try {
      const el = resolveSlot(config);
      if (el) el.setAttribute('data-filled', '0');
    } catch {
      /* ignore */
    }
    if (typeof console !== 'undefined') {
      console.error('[AdsOS.init]', err);
    }
  });
}

export const AdsOS = { init };

declare global {
  interface Window {
    AdsOS?: typeof AdsOS;
  }
}

if (typeof globalThis !== 'undefined') {
  (globalThis as typeof globalThis & { AdsOS?: typeof AdsOS }).AdsOS = AdsOS;
}
