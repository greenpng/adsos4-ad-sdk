'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const wxSdk = require('../index.js');

test('WeChat Mini-Program SDK sends X-AdsOS-Brand-ID, wechat_session attestation, and PIPL cross-border consent', async () => {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {};
      seen.push({ url: req.url, brand: req.headers['x-adsos-brand-id'], body });
      if (req.url === '/v1/ad/request') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: true,
          decision: {
            requestId: body.requestId,
            compliance: {
              matched_packs: ['CN_PIPL_ADLAW'],
              privacy_mode: 'contextual_only',
              cross_border_consent_required: true,
              ad_label_required: true,
              ad_label_text: '广告',
              one_click_close_required: true
            },
            trackers: {
              impression: `https://ads.example/v1/imp?rid=${body.requestId}&exp=1999999999&sig=i`,
              viewability: `https://ads.example/v1/view?rid=${body.requestId}&exp=1999999999&sig=v`,
              click: `https://ads.example/v1/click?rid=${body.requestId}&exp=1999999999&sig=c`
            }
          }
        }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"ok":true}');
    });
  });

  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const port = srv.address().port;
    const reqAdapter = async (opts) => {
      const r = await fetch(opts.url, { method: opts.method, headers: opts.headers, body: JSON.stringify(opts.body) });
      return { status: r.status, body: await r.text() };
    };
    const res = await wxSdk.requestAd(
      { endpoint: `http://127.0.0.1:${port}`, brandId: 'br_cn', request: reqAdapter },
      {
        siteId: 's_wx',
        zoneId: 'z_wx',
        code2session: 'wx_code_123',
        consent: { region: 'PIPL', piplConsent: true, piplCrossBorderConsent: false }
      }
    );
    assert.equal(res.filled, true);
    assert.equal(seen[0].brand, 'br_cn');
    assert.equal(seen[0].body.device.attestation.kind, 'wechat_session');
    assert.equal(seen[0].body.consent.piplCrossBorderConsent, false);
    const imp = await wxSdk.trackEvent({ endpoint: `http://127.0.0.1:${port}`, request: reqAdapter }, res.decision, 'impression');
    assert.equal(imp.status, 200);
    const vast = await wxSdk.requestVast({ endpoint: `http://127.0.0.1:${port}`, brandId: 'br_cn', request: reqAdapter }, { siteId: 's_wx', zoneId: 'z_wx' });
    assert.equal(vast.status, 200);
    assert.ok(seen.some((s) => s.url.startsWith('/v1/vast?')));
    const rel = await wxSdk.releaseReservation({ endpoint: `http://127.0.0.1:${port}`, brandId: 'br_cn', request: reqAdapter }, res.decision, 'no_render');
    assert.equal(rel.status, 200);
    assert.ok(seen.some((s) => s.url === '/v1/reservations/release' && s.body.reason === 'no_render'));

    // Default brandId "" omits X-AdsOS-Brand-ID and brand_id
    const lenBefore = seen.length;
    await wxSdk.requestAd({ endpoint: `http://127.0.0.1:${port}`, request: reqAdapter }, { siteId: 's_wx', zoneId: 'z_wx' });
    assert.equal(seen[lenBefore].brand, undefined);
    assert.equal(seen[lenBefore].body.brand_id, undefined);

    const fb = await wxSdk.reportAd({ endpoint: `http://127.0.0.1:${port}`, request: reqAdapter }, { decision: res.decision, reasonCode: 'misleading', action: 'report' });
    assert.equal(fb.status, 200);
    assert.ok(seen.some((s) => s.url === '/v1/public/ad-feedback'));

    const cmp = await wxSdk.submitCmpReceipt({ endpoint: `http://127.0.0.1:${port}`, request: reqAdapter }, { siteId: 's_wx', consentMode: 'pipl' });
    assert.equal(cmp.status, 200);
    assert.ok(seen.some((s) => s.url === '/v1/public/cmp/receipt'));
  } finally {
    srv.close();
  }
});
