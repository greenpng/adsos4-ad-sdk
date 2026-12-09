'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const adsos = require('../src/adsos.js');

test('uni-app SDK HTTP round-trip: requestAd, trackImpression, trackViewability, trackClick, releaseOnNoRender', async () => {
  const seen = [];
  let mode = 'fill';

  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      seen.push({ method: req.method, path: req.url, headers: req.headers, body });
      if (req.url === '/v1/ad/request') {
        if (mode === 'nofill') {
          res.writeHead(204);
          res.end();
          return;
        }
        if (mode === 'err') {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end('{"error":"fail"}');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: true,
          decision: {
            requestId: body.requestId,
            imageUrl: 'https://cdn.example/banner.png',
            landingUrl: 'https://advertiser.example/landing',
            trackers: {
              impression: `https://ads.example/v1/imp?rid=${body.requestId}&exp=1999999999&sig=sigimp`,
              viewability: `https://ads.example/v1/view?rid=${body.requestId}&exp=1999999999&sig=sigview`,
              click: `https://ads.example/v1/click?rid=${body.requestId}&exp=1999999999&sig=sigclk`,
            },
          },
        }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });

  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  try {
    const port = srv.address().port;
    const cfg = {
      endpoint: `http://127.0.0.1:${port}`,
      now: () => 1700000000000,
      request: async ({ url, method, header, body }) => {
        const resp = await fetch(url, {
          method,
          headers: Object.assign({ 'Content-Type': 'application/json' }, header || {}),
          body: JSON.stringify(body),
        });
        const text = await resp.text();
        return { status: resp.status, body: text ? JSON.parse(text) : null };
      },
    };

    const res = await adsos.requestAd(cfg, {
      siteId: 's1',
      zoneId: 'z1',
      consent: { region: 'GPP', gpp: 'DBABLA', gppSid: [2, 7], gpc: true, purposeConsents: ['1', '2'] },
    });
    assert.equal(res.filled, true);
    assert.equal(seen[0].body.brand_id, undefined);
    assert.equal(seen[0].headers['x-adsos-brand-id'], undefined);
    assert.equal(seen[0].body.device.os, 'uni-app');
    assert.equal(seen[0].body.consent.gppSid, '2,7');
    assert.equal(seen[0].body.consent.gpc, true);

    const impResp = await adsos.trackImpression(cfg, res.decision, true);
    assert.equal(impResp.status, 200);
    assert.equal(seen[1].body.events[0].event_type, 'impression');
    assert.equal(seen[1].body.events[0].rendered, true);

    const viewResp = await adsos.trackViewability(cfg, res.decision, 6000, 1100, true);
    assert.equal(viewResp.status, 200);
    assert.equal(seen[2].body.events[0].event_type, 'viewability');
    assert.equal(seen[2].body.events[0].visible_ratio_bps, 6000);
    assert.equal(seen[2].body.events[0].continuous_visible_ms, 1100);

    const clkResp = await adsos.trackClick(cfg, res.decision, { visibleRatioBps: 6000, timeToClickMs: 350 });
    assert.equal(clkResp.status, 200);
    assert.equal(seen[3].body.events[0].event_type, 'click');
    assert.equal(seen[3].body.events[0].time_to_click_ms, 350);

    const relResp = await adsos.releaseOnNoRender(cfg, res.decision, 'asset_load_error');
    assert.equal(relResp.status, 200);
    assert.equal(seen[4].path, '/v1/reservations/release');
    assert.equal(seen[4].body.reason, 'asset_load_error');

    const fbResp = await adsos.reportAdFeedback(cfg, { decision: res.decision, reasonCode: 'misleading', action: 'report' });
    assert.equal(fbResp.status, 200);
    assert.equal(seen[5].path, '/v1/public/ad-feedback');

    const cmpResp = await adsos.submitCmpReceipt(cfg, { siteId: 's1', consentMode: 'tcf_v2', region: 'GDPR', gdprApplies: true });
    assert.equal(cmpResp.status, 200);
    assert.equal(seen[6].path, '/v1/public/cmp/receipt');

    mode = 'nofill';
    const noFill = await adsos.requestAd(cfg, { siteId: 's1', zoneId: 'z1' });
    assert.equal(noFill.filled, false);

    mode = 'err';
    await assert.rejects(() => adsos.requestAd(cfg, { siteId: 's1', zoneId: 'z1' }), /HTTP 500/);
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('uni-app normalizeConsent, computeViewportRatioBps, resolveSafeLanding, and Vue banner checks', () => {
  const c = adsos.normalizeConsent({
    region: 'GPP',
    gpp: 'DBABLA',
    gpp_sid: [2, 7],
    gpc: 1,
    purposeConsents: ['1'],
  });
  assert.equal(c.gppSid, '2,7');
  assert.equal(c.gpc, true);
  assert.deepEqual(c.purposeConsents, ['1']);

  assert.equal(adsos.computeViewportRatioBps({ left: 0, top: 0, width: 300, height: 250 }, 375, 812), 10000);
  assert.equal(adsos.computeViewportRatioBps({ left: 225, top: 0, width: 300, height: 250 }, 375, 812), 5000);
  assert.equal(adsos.computeViewportRatioBps({ left: 400, top: 0, width: 300, height: 250 }, 375, 812), 0);

  assert.equal(
    adsos.resolveSafeLanding({ deepLinkUrl: 'javascript:alert(1)', landingUrl: 'https://safe.example/ok' }),
    'https://safe.example/ok',
  );
  assert.equal(
    adsos.resolveSafeLanding({ deepLinkUrl: 'data:text/html,xss', landingUrl: 'vbscript:bad' }),
    null,
  );
  assert.equal(
    adsos.buildVastUrl({ endpoint: 'https://ads.example/' }, 's1', 'z1', 'rewarded'),
    'https://ads.example/v1/vast?site=s1&zone=z1&placement=rewarded',
  );

  const vueSrc = fs.readFileSync(path.resolve(__dirname, '../src/adsos-banner.vue'), 'utf8');
  assert.match(vueSrc, /@load="onImageLoad"/);
  assert.match(vueSrc, /@error="onImageError"/);
  assert.match(vueSrc, /createIntersectionObserver/);
  assert.match(vueSrc, /onAppShow/);
  assert.match(vueSrc, /onAppHide/);
  assert.match(vueSrc, /releaseOnNoRender/);
});
