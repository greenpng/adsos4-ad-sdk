// ADN-06（help 6.2.3）：Prebid.js 11.48.0 浏览器 HB 适配器金标。与
// services/ad-server/internal/openrtb 的服务端金标成对：请求侧映射
// （imp.id=zoneId、同 zone 合并、site.page、regs.gdpr、USD 单币种）、
// 应答侧映射（price CPM 主单位、adm→ad、多 adUnit 回填、no-fill 空体→[]）、
// 注册路径（registerBidAdapter code=adsos）。浏览器不伪造填充：no-bid 就返回
// 空数组，门槛（封锁/预算/底价）都在服务端。

import { test } from 'vitest';
import assert from 'node:assert/strict';
import { adsosBidAdapter, registerAdsosPrebidAdapter, type AdsosServerRequest } from '../src/prebid-adapter.ts';

const params = {
  endpoint: 'https://delivery.example.com/v1/openrtb/bid',
  siteId: 'site-1',
  zoneId: 'banner-top',
  publisherId: 'pub-1',
};

test('isBidRequestValid 拒绝缺 endpoint/siteId/zoneId 的 adUnit', () => {
  const ok = { bidId: 'b1', params: { ...params } };
  assert.equal(adsosBidAdapter.isBidRequestValid(ok), true);
  assert.equal(adsosBidAdapter.isBidRequestValid({ bidId: 'b1', params: { ...params, endpoint: '' } }), false);
  assert.equal(adsosBidAdapter.isBidRequestValid({ bidId: 'b1', params: { ...params, siteId: '' } }), false);
  assert.equal(adsosBidAdapter.isBidRequestValid({ bidId: 'b1', params: { ...params, zoneId: '' } }), false);
  assert.equal(adsosBidAdapter.isBidRequestValid({ bidId: 'b1', params: null as never }), false);
});

test('buildRequests 映射 OpenRTB 契约：imp.id=zoneId、同 zone 合并、gdpr、USD', () => {
  const reqs = [
    {
      bidId: 'bid-1',
      params: { ...params },
      sizes: [[300, 250]] as Array<[number, number]>,
    },
    {
      // 同 zone 的第二个 adUnit：不得生成重复 imp.id（服务器会拒绝重复 imp）。
      bidId: 'bid-2',
      params: { ...params },
      sizes: [[300, 250]] as Array<[number, number]>,
    },
    {
      bidId: 'bid-3',
      params: { ...params, zoneId: 'mrec-1', bidFloor: 1.25 },
      mediaTypes: { banner: { sizes: [[300, 100]] } },
    },
  ];
  const bidderRequest = {
    gdprConsent: { gdprApplies: true, consentString: 'CQ1...' },
    refererInfo: { page: 'https://news.example/article/1', domain: 'news.example' },
  };
  const out = adsosBidAdapter.buildRequests(reqs, bidderRequest) as AdsosServerRequest;
  assert.equal(out.method, 'POST');
  assert.equal(out.url, params.endpoint);
  assert.equal(out.options.contentType, 'application/json');
  assert.equal(out.options.withCredentials, false);

  const body = JSON.parse(out.data) as {
    id: string;
    imp: Array<{ id: string; banner: { w: number; h: number }; bidfloor?: number; bidfloorcur?: string }>;
    site: { id: string; page: string; publisher?: { id: string } };
    device: { ua?: string; language?: string };
    regs?: { gdpr: number };
    cur: Array<string>;
  };
  // imp 唯一且 id=zoneId；两个 adUnit 共享一个 imp，回填上下文记两个 bidId。
  assert.deepEqual(
    body.imp.map((i) => i.id),
    ['banner-top', 'mrec-1'],
  );
  assert.deepEqual(body.imp[0].banner, { w: 300, h: 250 });
  // 尺寸优先取 mediaTypes.banner.sizes[0]。
  assert.deepEqual(body.imp[1].banner, { w: 300, h: 100 });
  assert.equal(body.imp[1].bidfloor, 1.25);
  assert.equal(body.imp[1].bidfloorcur, 'USD');
  assert.equal(body.imp[0].bidfloor, undefined);
  assert.equal(body.site.id, 'site-1');
  assert.equal(body.site.page, 'https://news.example/article/1');
  assert.deepEqual(body.site.publisher, { id: 'pub-1' });
  // 同意串不进请求（联盟不用跨站身份）；只有 gdpr 标记进 regs。
  assert.equal(JSON.stringify(out.data).includes('CQ1'), false);
  assert.deepEqual(body.regs, { gdpr: 1 });
  assert.deepEqual(body.cur, ['USD']);
  assert.deepEqual(out._adsosCtx.impBids, [
    { impId: 'banner-top', bidId: 'bid-1' },
    { impId: 'banner-top', bidId: 'bid-2' },
    { impId: 'mrec-1', bidId: 'bid-3' },
  ]);
});

test('buildRequests 无 GDPR 适用时不带 regs', () => {
  const out = adsosBidAdapter.buildRequests([{ bidId: 'b1', params: { ...params } }], {
    gdprConsent: { gdprApplies: false },
    refererInfo: {},
  }) as AdsosServerRequest;
  const body = JSON.parse(out.data) as { regs?: unknown };
  assert.equal(body.regs, undefined);
});

test('interpretResponse 映射出价：price→cpm（CPM 主单位）、adm→ad、同 zone 多 adUnit 回填', () => {
  const serverRequest = adsosBidAdapter.buildRequests(
    [
      { bidId: 'bid-1', params: { ...params } },
      { bidId: 'bid-2', params: { ...params } },
    ],
    {},
  ) as AdsosServerRequest;
  const bids = adsosBidAdapter.interpretResponse(
    {
      body: {
        id: 'pb-x',
        cur: 'USD',
        seatbid: [
          {
            bid: [
              {
                id: 'bid-pb-x-banner-top',
                impid: 'banner-top',
                price: 1.5,
                adid: 'cmp-300x250',
                adm: '<div>creative</div>',
                w: 300,
                h: 250,
              },
            ],
          },
        ],
      },
    },
    serverRequest,
  );
  assert.equal(bids.length, 2);
  for (const b of bids) {
    assert.equal(b.cpm, 1.5);
    assert.equal(b.currency, 'USD');
    assert.equal(b.ad, '<div>creative</div>');
    assert.equal(b.width, 300);
    assert.equal(b.height, 250);
    assert.equal(b.netRevenue, true);
    assert.equal(b.meta.advertiserId, 'cmp-300x250');
    assert.equal(b.creativeId, 'bid-pb-x-banner-top');
  }
  assert.deepEqual(
    bids.map((b) => b.requestId),
    ['bid-1', 'bid-2'],
  );
});

test('interpretResponse：204 空体/坏形状一律 []（浏览器不伪造填充）', () => {
  const serverRequest = adsosBidAdapter.buildRequests(
    [{ bidId: 'b1', params: { ...params } }],
    {},
  ) as AdsosServerRequest;
  assert.deepEqual(adsosBidAdapter.interpretResponse({ body: null }, serverRequest), []);
  assert.deepEqual(adsosBidAdapter.interpretResponse({ body: {} }, serverRequest), []);
  assert.deepEqual(adsosBidAdapter.interpretResponse({ body: { seatbid: [] } }, serverRequest), []);
  // 缺 price 的席位行跳过，不产出半成品出价。
  assert.deepEqual(
    adsosBidAdapter.interpretResponse({ body: { seatbid: [{ bid: [{ impid: 'banner-top' }] }] } }, serverRequest),
    [],
  );
});

test('registerAdsosPrebidAdapter 注册 code=adsos 且对象同一；无 registerBidAdapter 返回 false', () => {
  let registered: { spec: unknown; code: string } | null = null;
  const ok = registerAdsosPrebidAdapter({
    registerBidAdapter: (spec, code) => {
      registered = { spec, code };
    },
  });
  assert.equal(ok, true);
  assert.equal(registered!.code, 'adsos');
  assert.equal(registered!.spec, adsosBidAdapter);
  assert.equal(registerAdsosPrebidAdapter({}), false);
});
