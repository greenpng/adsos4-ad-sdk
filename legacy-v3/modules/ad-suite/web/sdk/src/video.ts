/**
 * Video progress measurement + sealed report (docsv3/11 video / CPV).
 * Local-disk media is standard; progress proof is sealed via crypto VM (same matrix as viewability).
 */

import type { CryptoVM } from './crypto-vm.js';

export type VideoProgressProof = {
  kind: 'video_progress';
  progress: number; // 0..1
  quartile: number; // 0..4
  currentTime: number;
  duration: number;
  visible: boolean;
  ts: number;
  requestId?: string;
  auctionId?: string;
  campaignId?: string;
  creativeId?: string;
  siteId?: string;
  zoneId?: string;
  viewToken?: string;
  impToken?: string;
};

export type VideoProgressOptions = {
  /** Report at these progress thresholds (default 0.25, 0.5, 0.75, 1). */
  thresholds?: number[];
  /** Require document visibility for billableCandidate (default true). */
  requireVisible?: boolean;
};

function quartileFromProgress(p: number): number {
  if (p >= 0.999) return 4;
  if (p >= 0.75) return 3;
  if (p >= 0.5) return 2;
  if (p >= 0.25) return 1;
  return 0;
}

function isVisible(): boolean {
  if (typeof document === 'undefined') return true;
  return document.visibilityState === 'visible';
}

/**
 * Bind HTMLVideoElement progress sampling; fires onProgress for each new quartile threshold.
 */
export function bindVideoProgress(
  video: HTMLVideoElement,
  onProgress: (proof: VideoProgressProof) => void,
  options: VideoProgressOptions = {},
): { disconnect(): void } {
  const thresholds = (options.thresholds ?? [0.25, 0.5, 0.75, 1]).slice().sort((a, b) => a - b);
  const requireVisible = options.requireVisible !== false;
  const fired = new Set<number>();

  const maybeFire = () => {
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const currentTime = video.currentTime;
    const progress = Math.min(1, Math.max(0, currentTime / duration));
    const visible = isVisible();
    for (const th of thresholds) {
      const key = Math.round(th * 100);
      if (fired.has(key)) continue;
      if (progress + 1e-6 < th) continue;
      fired.add(key);
      onProgress({
        kind: 'video_progress',
        progress: th === 1 ? progress : th,
        quartile: quartileFromProgress(th),
        currentTime,
        duration,
        visible: requireVisible ? visible : true,
        ts: Date.now(),
      });
    }
  };

  const onTime = () => maybeFire();
  const onEnd = () => {
    // force complete
    if (!fired.has(100)) {
      fired.add(100);
      const duration = video.duration || 0;
      onProgress({
        kind: 'video_progress',
        progress: 1,
        quartile: 4,
        currentTime: duration,
        duration,
        visible: requireVisible ? isVisible() : true,
        ts: Date.now(),
      });
    }
  };

  video.addEventListener('timeupdate', onTime);
  video.addEventListener('ended', onEnd);
  video.addEventListener('seeked', onTime);

  return {
    disconnect() {
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('ended', onEnd);
      video.removeEventListener('seeked', onTime);
    },
  };
}

/** Seal video progress proof with crypto VM (same algorithm matrix as viewability). */
export async function sealVideoProgress(
  cryptoVM: CryptoVM | null,
  proof: VideoProgressProof,
): Promise<{ crypto?: unknown; sealed: boolean; proof: VideoProgressProof }> {
  if (!cryptoVM) {
    return { sealed: false, proof };
  }
  try {
    const env = await cryptoVM.seal(proof as unknown as Record<string, unknown>);
    return { crypto: env, sealed: true, proof };
  } catch {
    return { sealed: false, proof };
  }
}
