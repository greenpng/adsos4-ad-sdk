// AdsOS 4.0 Cocos Creator Banner View — MIT License
import type { AdsosClient, AdRequestInput, Decision } from './AdsosClient.ts';
import { computeRectVisibilityBps, COMPLIANCE_I18N_LABELS } from './AdsosClient.ts';

export class AdsosBannerView {
  private readonly client: AdsosClient;
  private decision: Decision | null = null;
  private visibleSinceMs = 0;

  constructor(client: AdsosClient) {
    this.client = client;
  }

  async load(input: AdRequestInput): Promise<Decision | null> {
    const res = await this.client.requestAd(input);
    this.decision = res.filled && res.decision ? res.decision : null;
    if (this.decision) {
      await this.client.trackImpression(this.decision, true);
    }
    return this.decision;
  }

  complianceLabels(locale = 'en') {
    const c = this.decision?.compliance;
    const base = COMPLIANCE_I18N_LABELS[locale] || COMPLIANCE_I18N_LABELS.en;
    return {
      adLabel: c?.ad_label_text || base.adLabel,
      whyThisAdUrl: c?.why_this_ad_url || '',
      oneClickCloseRequired: Boolean(c?.one_click_close_required),
      doNotSellLink: Boolean(c?.do_not_sell_link),
      aiDisclosureText: c?.ai_disclosure_text || (c?.ai_generated ? base.aiLabel : ''),
    };
  }

  async onTickVisibility(x: number, y: number, w: number, h: number, winW: number, winH: number, nowMs: number): Promise<boolean> {
    if (!this.decision) return false;
    const bps = computeRectVisibilityBps(x, y, w, h, winW, winH);
    if (bps < 5000) {
      this.visibleSinceMs = 0;
      return false;
    }
    if (this.visibleSinceMs === 0) this.visibleSinceMs = nowMs;
    const elapsed = nowMs - this.visibleSinceMs;
    if (elapsed >= 1000) {
      await this.client.trackViewability(this.decision, bps, elapsed, true);
      return true;
    }
    return false;
  }
}
