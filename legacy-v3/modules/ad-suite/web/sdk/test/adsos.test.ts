import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  createPublisherSdk,
  createBufferedTransport,
  evaluateConsent,
  normalizeConsent,
  parseGPPString,
  privacyMode,
} from '../src/adsos.ts';
import { SDK_PATHS } from '../src/types.ts';

test('publisher sdk uses canonical ad/track paths', async () => {
  const calls: Array<{ path: string; payload: Record<string, unknown> }> = [];
  const sdk = createPublisherSdk(
    { endpoint: 'https://ads.example', siteId: 'site-1', zoneId: 'banner-top', publisherId: 'pub-1' },
    async (path, payload) => {
      calls.push({ path, payload: payload as Record<string, unknown> });
      return { ok: true };
    },
  );
  await sdk.requestAd({ requestId: 'req-sdk' });
  await sdk.trackClick({ requestId: 'req-sdk', eventId: 'evt-sdk' });
  assert.deepEqual(
    calls.map((c) => c.path),
    [SDK_PATHS.adRequest, SDK_PATHS.trackClick],
  );
  assert.equal(calls[1].payload.type, 'click');
});

test('publisher sdk auto-attaches track tokens from ad response', async () => {
  const calls: Array<{ path: string; payload: Record<string, unknown> }> = [];
  const sdk = createPublisherSdk(
    { endpoint: 'https://ads.example', siteId: 'site-1', zoneId: 'banner-top' },
    async (path, payload) => {
      calls.push({ path, payload: payload as Record<string, unknown> });
      if (path === SDK_PATHS.adRequest) {
        return {
          ok: true,
          data: {
            decision: {
              auctionId: 'auc-1',
              campaignId: 'cmp-1',
              creativeId: 'cr-1',
              impToken: 'fake-imp-token',
              clickToken: 'fake-click-token',
            },
          },
        };
      }
      return { ok: true };
    },
  );
  await sdk.requestAd({ requestId: 'req-tok' });
  await sdk.trackImpression({ eventId: 'imp-1' });
  await sdk.trackClick({ eventId: 'clk-1' });
  const imp = calls.find((c) => c.path === SDK_PATHS.trackImpression)!;
  const clk = calls.find((c) => c.path === SDK_PATHS.trackClick)!;
  const impMeta = imp.payload.metadata as Record<string, unknown>;
  const clkMeta = clk.payload.metadata as Record<string, unknown>;
  assert.equal(impMeta.trackToken, 'fake-imp-token');
  assert.equal(clkMeta.trackToken, 'fake-click-token');
  assert.equal(imp.payload.campaignId, 'cmp-1');
  assert.equal(clk.payload.auctionId, 'auc-1');
});

test('buffered transport persists failed sends in memory buffer', async () => {
  let fail = true;
  const transport = createBufferedTransport(
    async () => {
      if (fail) throw new Error('network_down');
      return { ok: true };
    },
    { maxBufferSize: 2, storageKey: 'test-buffer-key' },
  );
  const failed = await transport('/v1/track/impression', { eventId: 'evt-buffered' });
  fail = false;
  const flushed = await transport.flush();
  assert.equal(failed.buffered, true);
  assert.deepEqual(flushed, [{ ok: true }]);
});

test('consent evaluation supports GDPR tcf and CCPA opt-out modes', () => {
  assert.equal(evaluateConsent({ region: 'GDPR', tcf: 'CPX', purposeConsents: ['ads'] }).allowed, true);
  assert.equal(privacyMode({ region: 'CCPA', ccpa: '1YYY' }).mode, 'contextual_only');
  assert.equal(privacyMode({ region: 'GDPR' }).mode, 'blocked');
});

test('normalizeConsent derives purposeConsents from tcf when absent', () => {
  const normalized = normalizeConsent({ region: 'GDPR', tcf: 'CPX' });
  assert.ok(Array.isArray(normalized.purposeConsents));
});

test('parseGPPString extracts section ids from DB header', () => {
  const parsed = parseGPPString('DB0102');
  assert.equal(parsed.valid, true);
  assert.deepEqual(parsed.sections, [1, 2]);
});
