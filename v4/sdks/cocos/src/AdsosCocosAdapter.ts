export interface CocosAdRequest {
  siteId: string;
  zoneId: string;
  publisherId?: string;
  userKey?: string;
  consent?: Record<string, unknown>;
}

export class AdsosCocosAdapter {
  private readonly endpoint: string;

  constructor(endpoint: string) {
    this.endpoint = String(endpoint || '').replace(/\/+$/, '');
  }

  async requestRewardedAd(req: CocosAdRequest): Promise<{ status: number; body: any }> {
    const res = await fetch(`${this.endpoint}/v1/ad/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: `cc_${Date.now()}`,
        siteId: req.siteId,
        zoneId: req.zoneId,
        publisherId: req.publisherId || '',
        userKey: req.userKey || '',
        presentation: 'rewarded',
        device: { type: 'mobile', os: 'cocos' },
        consent: req.consent || { region: 'NONE', withdrawn: false, denied: false },
      }),
    });
    const body = res.status === 204 ? null : await res.json().catch(() => null);
    return { status: res.status, body };
  }

  async sendGameHeartbeat(requestId: string, exp: string, sig: string): Promise<{ status: number; body: any }> {
    const res = await fetch(`${this.endpoint}/v1/events/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        events: [{
          request_id: requestId,
          event_type: 'viewability',
          exp,
          sig,
          publisher_type: 'in_game',
          visible_ratio_bps: 10000,
          continuous_visible_ms: 1000,
          page_visible: true,
        }],
      }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  async releaseOnNoRender(requestId: string, exp: string, sig: string, reason = 'no_render'): Promise<number> {
    const res = await fetch(`${this.endpoint}/v1/reservations/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: requestId, exp, sig, reason }),
    });
    return res.status;
  }
}
