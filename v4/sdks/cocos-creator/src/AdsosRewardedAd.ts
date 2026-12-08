// AdsOS 4.0 Cocos Creator Rewarded Video Ad — MIT License
import type { AdsosClient, Decision } from './AdsosClient.ts';

export class AdsosRewardedAd {
  private readonly client: AdsosClient;
  private decision: Decision | null = null;

  constructor(client: AdsosClient) {
    this.client = client;
  }

  vastTagUrl(siteId: string, zoneId: string, country?: string): string {
    return this.client.buildVastUrl(siteId, zoneId, 'rewarded', country ? { country } : undefined);
  }

  async load(siteId: string, zoneId: string, country = 'US'): Promise<Decision | null> {
    const res = await this.client.requestAd({
      siteId,
      zoneId,
      presentation: 'rewarded',
      geo: { country },
      consent: { region: 'NONE' },
    });
    this.decision = res.filled && res.decision ? res.decision : null;
    return this.decision;
  }

  async complete(): Promise<number> {
    if (!this.decision) return 0;
    return this.client.trackViewability(this.decision, 10000, 15000, true);
  }
}
