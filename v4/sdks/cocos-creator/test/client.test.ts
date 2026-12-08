import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { AdsosClient, COMPLIANCE_I18N_LABELS } from '../src/AdsosClient.ts';
import { AdsosBannerView } from '../src/AdsosBannerView.ts';

test('Cocos Creator SDK multi-brand, compliance, attestation & round-trip', async () => {
  const seen: Array<{ url: string; brand: string; body: Record<string, unknown> }> = [];
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const parsed = raw ? JSON.parse(raw) : {};
      seen.push({ url: req.url || '', brand: String(req.headers['x-adsos-brand-id'] || ''), body: parsed });
      if (req.url === '/v1/ad/request') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: true,
          decision: {
            requestId: parsed.requestId,
            compliance: {
              matched_packs: ['EU_GDPR_DSA'],
              matched_pack_versions: ['2026.1'],
              party_countries: ['DE'],
              privacy_mode: 'contextual_only',
              ad_label_required: true,
              ad_label_text: 'Anzeige',
              one_click_close_required: true,
              why_this_ad_required: true,
              why_this_ad_url: 'https://dsa.example/v1/why-this-ad?request_id=' + parsed.requestId,
              ai_generated: false,
              do_not_sell_link: false,
              cross_border_consent_required: false,
            },
            trackers: {
              impression: `https://ads.example/v1/imp?rid=${parsed.requestId}&exp=1999999999&sig=imp`,
              viewability: `https://ads.example/v1/view?rid=${parsed.requestId}&exp=1999999999&sig=view`,
              click: `https://ads.example/v1/click?rid=${parsed.requestId}&exp=1999999999&sig=clk`,
            },
          },
        }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });

  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    const port = (srv.address() as { port: number }).port;
    const client = new AdsosClient({ endpoint: `http://127.0.0.1:${port}`, brandId: 'br_games' });
    const banner = new AdsosBannerView(client);
    const dec = await banner.load({
      siteId: 's_cc',
      zoneId: 'z_cc',
      geo: { country: 'DE' },
      device: { language: 'de', attestation: { kind: 'play_integrity', token: 'pi_cc_1' } },
      consent: { region: 'NONE', visitorAge: 22 },
    });
    assert.ok(dec);
    assert.equal(seen[0].brand, 'br_games');
    assert.equal((seen[0].body.device as { attestation: { token: string } }).attestation.token, 'pi_cc_1');
    assert.equal(banner.complianceLabels('de').adLabel, 'Anzeige');
    assert.equal(Object.keys(COMPLIANCE_I18N_LABELS).length, 10);
    const visFired = await banner.onTickVisibility(0, 0, 300, 250, 400, 800, 1000);
    assert.equal(visFired, false);
    const visFired2 = await banner.onTickVisibility(0, 0, 300, 250, 400, 800, 2100);
    assert.equal(visFired2, true);
  } finally {
    srv.close();
  }
});
