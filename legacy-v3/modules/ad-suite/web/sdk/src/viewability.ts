import type { ViewabilityOptions, ViewabilityPayload, ViewProof } from './types.js';

export type ViewSessionOptions = ViewabilityOptions & {
  onState?: (state: string, detail?: Record<string, unknown>) => void;
  /** When true, accumulate only while document.visibilityState === 'visible' */
  requirePageVisible?: boolean;
  collectEnv?: boolean;
};

/**
 * Multi-signal view session (docsv3/11): geometry + page visibility + occlusion + env cluster.
 * Fires onViewable once when MRC-like threshold is met under page-visible conditions.
 */
export function startViewSession(
  element: Element | null,
  onViewable: (proof: ViewProof) => void,
  options: ViewSessionOptions = {},
): { disconnect(): void; getProof(): ViewProof | null } {
  if (!element || typeof IntersectionObserver === 'undefined') {
    return { disconnect() {}, getProof: () => null };
  }

  const threshold = options.threshold ?? 0.5;
  const minVisibleMs = options.minVisibleMs ?? 1000;
  const requirePageVisible = options.requirePageVisible !== false;
  const tRender = Date.now();
  let tViewStart: number | null = null;
  let continuousStart: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let done = false;
  let lastRatio = 0;
  let maxRatio = 0;
  const samples: Array<{ t: number; ratio: number }> = [];
  let finalProof: ViewProof | null = null;

  const pageVisible = () => (typeof document === 'undefined' ? true : document.visibilityState === 'visible');

  const envSignals = () => {
    if (options.collectEnv === false || typeof navigator === 'undefined') {
      return { riskScore: 0, reasons: [] as string[], signalHash: '' };
    }
    const reasons: string[] = [];
    let risk = 0;
    const nav = navigator as Navigator & { webdriver?: boolean };
    if (nav.webdriver) {
      risk += 0.35;
      reasons.push('webdriver');
    }
    const ua = nav.userAgent || '';
    if (/HeadlessChrome|PhantomJS|Selenium/i.test(ua)) {
      risk += 0.45;
      reasons.push('headless_ua');
    }
    if (!ua) {
      risk += 0.25;
      reasons.push('empty_ua');
    }
    if (risk > 1) risk = 1;
    return {
      riskScore: Math.round(risk * 10000) / 10000,
      reasons,
      signalHash: simpleHash(ua + '|' + String(nav.webdriver) + '|' + (nav.language || '')),
    };
  };

  const occlusion = (): { centerHitSelf: boolean; opacity: number } => {
    try {
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(element) : null;
      const opacity = style ? parseFloat(style.opacity || '1') : 1;
      if (style && (style.display === 'none' || style.visibility === 'hidden' || opacity < 0.1)) {
        return { centerHitSelf: false, opacity };
      }
      const r = element.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (typeof document !== 'undefined' && document.elementFromPoint) {
        const hit = document.elementFromPoint(x, y);
        const centerHitSelf = !!(hit && (hit === element || element.contains(hit)));
        return { centerHitSelf, opacity };
      }
      return { centerHitSelf: true, opacity };
    } catch {
      return { centerHitSelf: true, opacity: 1 };
    }
  };

  const buildProof = (billableCandidate: boolean, clientReasons: string[]): ViewProof => {
    const env = envSignals();
    const occ = occlusion();
    const now = Date.now();
    const contMs = continuousStart != null ? Math.max(0, now - continuousStart) : minVisibleMs;
    if (env.riskScore >= 0.7) {
      billableCandidate = false;
      clientReasons = [...clientReasons, 'env_risk'];
    }
    if (!occ.centerHitSelf) {
      billableCandidate = false;
      clientReasons = [...clientReasons, 'occluded'];
    }
    if (requirePageVisible && !pageVisible()) {
      billableCandidate = false;
      clientReasons = [...clientReasons, 'page_hidden'];
    }
    return {
      v: 1,
      kind: 'viewability',
      geometry: {
        maxRatio,
        continuousVisibleMs: contMs,
        threshold,
        viewport: typeof window !== 'undefined' ? { w: window.innerWidth, h: window.innerHeight } : { w: 0, h: 0 },
        slot: (() => {
          const r = element.getBoundingClientRect();
          return { w: Math.round(r.width), h: Math.round(r.height) };
        })(),
        samples: samples.slice(-12),
      },
      page: {
        visibilityStateAtViewable: typeof document !== 'undefined' ? document.visibilityState : 'visible',
        hiddenMsDuringSession: 0,
        hadFocus: typeof document !== 'undefined' ? document.hasFocus() : true,
      },
      occlusion: occ,
      env,
      timing: {
        tRender,
        tViewStart: tViewStart ?? tRender,
        tViewable: now,
      },
      billableCandidate,
      clientReasons,
      ts: now,
    };
  };

  const clearTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const trySchedule = () => {
    if (done) return;
    const okPage = !requirePageVisible || pageVisible();
    const okGeo = lastRatio >= threshold;
    if (okGeo && okPage) {
      if (continuousStart == null) {
        continuousStart = Date.now();
        if (tViewStart == null) tViewStart = continuousStart;
        options.onState?.('measuring', { ratio: lastRatio });
      }
      if (!timer) {
        const remaining = Math.max(0, minVisibleMs - (Date.now() - continuousStart));
        timer = setTimeout(() => {
          if (done) return;
          if ((!requirePageVisible || pageVisible()) && lastRatio >= threshold) {
            done = true;
            observer.disconnect();
            const proof = buildProof(true, []);
            finalProof = proof;
            options.onState?.('viewable', { billableCandidate: proof.billableCandidate });
            onViewable(proof);
            // also legacy payload
          }
        }, remaining);
      }
    } else {
      continuousStart = null;
      clearTimer();
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        lastRatio = entry.intersectionRatio;
        if (lastRatio > maxRatio) maxRatio = lastRatio;
        samples.push({ t: Date.now(), ratio: lastRatio });
        trySchedule();
      }
    },
    { threshold: [0, 0.25, 0.5, 0.75, 1], root: null, rootMargin: '0px' },
  );
  observer.observe(element);

  const onVis = () => trySchedule();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVis);
  }

  // legacy simple API compatibility wrapper used by observeViewability
  return {
    disconnect() {
      clearTimer();
      observer.disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
    },
    getProof: () => finalProof,
  };
}

/** Backward-compatible MRC-style observer (fires ViewabilityPayload). */
export function observeViewability(
  element: Element | null,
  onViewable: (payload: ViewabilityPayload) => void,
  options: ViewabilityOptions = {},
): { disconnect(): void } {
  const session = startViewSession(
    element,
    (proof) => {
      onViewable({
        threshold: proof.geometry.threshold,
        visibleMs: proof.geometry.continuousVisibleMs,
        maxRatio: proof.geometry.maxRatio,
        proof,
      });
    },
    options,
  );
  return { disconnect: session.disconnect };
}

function simpleHash(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(16);
}
