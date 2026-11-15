// Prebid.js 11.48.0 浏览器 HB 适配器（ADN-06，help 6.2.3）：把站长页面的
// Header Bidding 请求翻译为 OpenRTB 2.6 BidRequest 发给本联盟
// POST /v1/openrtb/bid，把应答翻译回 Prebid 出价对象。服务器契约唯一来源是
// modules/ad-suite/services/ad-server/internal/openrtb（imp.id=zoneId、
// USD 单币种、price 是 CPM 主单位、no-fill 应答 204 空体）。
//
// 用法（两种，同一条代码路径）：
//   1. 独立实例：页面先加载 prebid.js，再加载本产物（/sdk/adsos-prebid-adapter.js），
//      产物自动经 pbjs.registerBidAdapter 注册 code=adsos；
//   2. 打包进自定义 prebid bundle：import { adsosBidAdapter } from '…/prebid-adapter'。
//
// 出价请求映射（只做卖库存方向）：
//   adUnit 的 bidder params { endpoint, siteId, zoneId, publisherId?, bidFloor? }
//   → imp.id=zoneId（服务器按 zoneId 映射广告位；同 zone 的多个 adUnit 合并为
//     一个 imp，应答回填到每个 bidId）、banner w/h 取第一个尺寸、
//     site.page 取 refererInfo、device.ua/w/h/language 取浏览器、
//     regs.gdpr 取 gdprConsent.gdprApplies、cur=['USD']。
//   服务器侧门槛（封锁/预算/底价）在服务端执行，204 空体即 no-bid，
//   本适配器不得在浏览器端伪造填充。

export interface AdsosAdapterParams {
  /** 投放服务 OpenRTB 端点（如 https://delivery.example.com/v1/openrtb/bid）。 */
  endpoint: string;
  /** 站点 ID（与站长登记一致）。 */
  siteId: string;
  /** 广告位 ID：映射 OpenRTB imp.id，服务器按它选广告。 */
  zoneId: string;
  /** 站长 ID（可选，进 site.publisher.id 备档）。 */
  publisherId?: string;
  /** 底价 CPM USD（可选，进 imp.bidfloor；服务器低于底价不出价）。 */
  bidFloor?: number;
}

/** Prebid.js 传给 buildRequests 的单个合法出价请求（本适配器用到的字段）。 */
interface PrebidBidRequest {
  bidId: string;
  params: AdsosAdapterParams;
  sizes?: Array<[number, number]>;
  mediaTypes?: { banner?: { sizes?: Array<Array<number>> } };
}

/** Prebid.js bidderRequest（本适配器用到的字段）。 */
interface PrebidBidderRequest {
  gdprConsent?: { gdprApplies?: boolean | null; consentString?: string };
  refererInfo?: { page?: string; domain?: string };
}

/** 本适配器构造的服务器请求；_adsosCtx 携带回填所需上下文（Prebid 原样回传）。 */
export interface AdsosServerRequest {
  method: 'POST';
  url: string;
  data: string;
  options: { contentType: string; withCredentials: boolean };
  _adsosCtx: { impBids: Array<{ impId: string; bidId: string }> };
}

/** Prebid 出价对象（本适配器产出的字段）。 */
export interface AdsosPrebidBid {
  requestId: string;
  cpm: number;
  currency: string;
  width: number;
  height: number;
  ad: string;
  ttl: number;
  netRevenue: boolean;
  creativeId: string;
  meta: { advertiserId?: string };
}

/** OpenRTB 应答子集（仅本适配器读取的字段）。 */
interface OpenrtbBidResponse {
  id?: string;
  cur?: string;
  seatbid?: Array<{
    bid?: Array<{
      id?: string;
      impid?: string;
      price?: number;
      adid?: string;
      adm?: string;
      w?: number;
      h?: number;
    }>;
  }>;
}

function firstSize(bid: PrebidBidRequest): Array<number> {
  const fromMediaTypes = bid.mediaTypes?.banner?.sizes?.[0];
  if (Array.isArray(fromMediaTypes) && fromMediaTypes.length >= 2) {
    return [fromMediaTypes[0], fromMediaTypes[1]];
  }
  const fromSizes = bid.sizes?.[0];
  if (Array.isArray(fromSizes) && fromSizes.length >= 2) {
    return [fromSizes[0], fromSizes[1]];
  }
  return [0, 0];
}

function randomRequestId(): string {
  return 'pb-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** isBidRequestValid：三个必填参数缺一即拒绝（浏览器不请求，省一次 400）。 */
function isBidRequestValid(bid: PrebidBidRequest): boolean {
  const p = bid?.params;
  if (!p || typeof p !== 'object') return false;
  return (
    typeof p.endpoint === 'string' &&
    p.endpoint.startsWith('http') &&
    typeof p.siteId === 'string' &&
    p.siteId !== '' &&
    typeof p.zoneId === 'string' &&
    p.zoneId !== ''
  );
}

/** buildRequests：合法 adUnit 集合 → 单个 OpenRTB 2.6 BidRequest。 */
function buildRequests(
  validBidRequests: Array<PrebidBidRequest>,
  bidderRequest?: PrebidBidderRequest,
): AdsosServerRequest {
  // 同 zoneId 的多个 adUnit 共享一个 imp（服务器要求 imp.id 唯一且按 zone 选广告）。
  const impById = new Map<string, { imp: Record<string, unknown>; bids: Array<{ impId: string; bidId: string }> }>();
  let endpoint = '';
  for (const bid of validBidRequests) {
    endpoint = bid.params.endpoint;
    const zone = bid.params.zoneId;
    let entry = impById.get(zone);
    if (!entry) {
      const [w, h] = firstSize(bid);
      const imp: Record<string, unknown> = { id: zone, banner: { w, h } };
      if (typeof bid.params.bidFloor === 'number' && bid.params.bidFloor > 0) {
        imp.bidfloor = bid.params.bidFloor;
        imp.bidfloorcur = 'USD';
      }
      entry = { imp, bids: [] };
      impById.set(zone, entry);
    }
    entry.bids.push({ impId: zone, bidId: bid.bidId });
  }

  const imps: Array<Record<string, unknown>> = [];
  const impBids: Array<{ impId: string; bidId: string }> = [];
  for (const { imp, bids } of impById.values()) {
    imps.push(imp);
    impBids.push(...bids);
  }

  const site: Record<string, unknown> = {
    id: validBidRequests[0]?.params.siteId,
    page: bidderRequest?.refererInfo?.page ?? (typeof location !== 'undefined' ? location.href : undefined),
  };
  const publisherId = validBidRequests[0]?.params.publisherId;
  if (publisherId) site.publisher = { id: publisherId };

  const device: Record<string, unknown> = {};
  if (typeof navigator !== 'undefined') {
    device.ua = navigator.userAgent;
    if (navigator.language) device.language = navigator.language;
  }
  if (typeof window !== 'undefined' && window.innerWidth) {
    device.w = window.innerWidth;
    device.h = window.innerHeight;
  }

  const req: Record<string, unknown> = {
    id: randomRequestId(),
    imp: imps,
    site,
    device,
    cur: ['USD'],
    tmax: 500,
  };
  if (bidderRequest?.gdprConsent?.gdprApplies === true) {
    // 服务器侧 regs.gdpr=1 → GDPR 区策略（同意串不进 BidRequest；联盟不用跨站身份）。
    req.regs = { gdpr: 1 };
  }

  return {
    method: 'POST',
    url: endpoint,
    data: JSON.stringify(req),
    options: { contentType: 'application/json', withCredentials: false },
    _adsosCtx: { impBids },
  };
}

/** interpretResponse：BidResponse → Prebid 出价；204/空体/无席位 → []。 */
function interpretResponse(
  serverResponse: { body?: OpenrtbBidResponse | null },
  serverRequest: AdsosServerRequest,
): Array<AdsosPrebidBid> {
  const body = serverResponse?.body;
  const ctx = serverRequest?._adsosCtx;
  if (!body || !Array.isArray(body.seatbid) || !ctx) return [];
  const currency = typeof body.cur === 'string' ? body.cur : 'USD';
  const out: Array<AdsosPrebidBid> = [];
  for (const seatbid of body.seatbid) {
    for (const bid of seatbid.bid ?? []) {
      if (typeof bid.impid !== 'string' || typeof bid.price !== 'number') continue;
      // 底价过滤在服务器侧执行（含恰等边界）；这里只做形状映射。
      const matched = ctx.impBids.filter((b) => b.impId === bid.impid);
      for (const m of matched) {
        out.push({
          requestId: m.bidId,
          cpm: bid.price,
          currency,
          width: bid.w ?? 0,
          height: bid.h ?? 0,
          ad: typeof bid.adm === 'string' ? bid.adm : '',
          ttl: 60,
          netRevenue: true,
          creativeId: typeof bid.id === 'string' ? bid.id : '',
          meta: { advertiserId: typeof bid.adid === 'string' ? bid.adid : undefined },
        });
      }
    }
  }
  return out;
}

/** Prebid.js bid adapter 规约（code=adsos；只声明实际支持的 banner）。 */
export const adsosBidAdapter = {
  code: 'adsos',
  supportedMediaTypes: ['banner'],
  isBidRequestValid,
  buildRequests,
  interpretResponse,
};

/** registerAdsosPrebidAdapter 把适配器注册进一个 pbjs 实例（Prebid 11 的
 * registerBidAdapter 路径）。独立产物加载时对 window.pbjs 自动调用；测试
 * 传入桩实例核对注册名与对象同一性。 */
export function registerAdsosPrebidAdapter(pbjs: {
  registerBidAdapter?: (spec: unknown, code: string) => void;
}): boolean {
  if (!pbjs || typeof pbjs.registerBidAdapter !== 'function') return false;
  pbjs.registerBidAdapter(adsosBidAdapter, 'adsos');
  return true;
}

/** 浏览器自动注册：pbjs 已在 → 直接注册；pbjs.que 已在 → 入队；都没有 →
 * 挂 window.adsosPrebidAdapter 供手工接入（不静默丢失败）。 */
if (typeof window !== 'undefined') {
  const w = window as unknown as {
    pbjs?: { registerBidAdapter?: (s: unknown, c: string) => void; que?: Array<() => void> };
    adsosPrebidAdapter?: unknown;
  };
  const register = () => {
    if (w.pbjs?.registerBidAdapter) w.pbjs.registerBidAdapter(adsosBidAdapter, 'adsos');
  };
  if (w.pbjs?.registerBidAdapter) {
    register();
  } else if (Array.isArray(w.pbjs?.que)) {
    w.pbjs?.que?.push(register);
  } else {
    w.adsosPrebidAdapter = adsosBidAdapter;
  }
}
