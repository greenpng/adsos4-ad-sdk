export type AuctionDecision = {
  html: string;
  width?: number;
  height?: number;
  format?: string;
  sandbox?: boolean;
  campaignId?: string;
  creativeId?: string;
  auctionId?: string;
  trackers?: { impression?: string; click?: string };
  /**
   * ADN-04: HTML5 bundle base path (`/bundle/<id>/`) from /v1/media/bundle upload.
   * When set, renderAd points the sandboxed iframe directly at the package's
   * root index.html resolved against the ad-serving endpoint — the package
   * document is served by the platform (own CSP sandbox header), so no srcdoc
   * injection happens. Entries outside the manifest 404 server-side.
   */
  bundleUrl?: string;
  /**
   * Ad-server endpoint base (ad-serving-bridge-001). The sandbox click bridge
   * only navigates the parent through THIS origin's /v1/track/click 中转 —
   * without it renderAd fails closed (no parent navigation at all), so a
   * crafted creative can never steer the host page to an arbitrary URL.
   */
  endpoint?: string;
};

export function wrapSandboxDocument(html: string, width: number, height: number): string {
  // media-src: video/audio creatives (CPV/outstream) — without it media falls
  // back to default-src 'none' and can never load inside the sandbox.
  const csp =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src https: data:; media-src https: data: blob:; connect-src 'none'; frame-ancestors 'none'";
  // Click bridge (SafeFrame-style): the sandbox has no allow-top-navigation,
  // so an in-frame click either dies inside the frame or (with a relative
  // tracker href) resolves against the PUBLISHER origin. preventDefault and
  // hand the href to the parent — the parent (unsandboxed) owns navigation
  // through the click 中转 (GET /v1/track/click → 302 → landing?cid=..&req=..).
  // content-security-cors-015: target the postMessage at the page's real
  // origin (never '*') when one exists. Inside a sandboxed srcdoc frame the
  // frame's own origin is opaque ("null"), so the fallback does apply here —
  // the payload is only the anchor href the embedding page already served;
  // the ACTION is gated parent-side (renderAd validates endpoint + tracker
  // path before navigating), so a hostile ancestor cannot weaponize this.
  const bridgeOrigin =
    typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
  const bridge =
    '<script>(function(){document.addEventListener("click",function(ev){' +
    'var a=ev.target&&ev.target.closest?ev.target.closest("a"):null;if(!a)return;' +
    'ev.preventDefault();ev.stopPropagation();' +
    'try{parent.postMessage({type:"adsos-sandbox-click",href:a.getAttribute("href")||"",ts:Date.now()},' +
    '"' +
    bridgeOrigin +
    '");}catch(e){}' +
    '},true);})();<\/script>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><base target="_blank"><style>html,body{margin:0;padding:0;width:${width}px;height:${height}px;overflow:hidden}</style></head><body>${html}${bridge}</body></html>`;
}

/**
 * Render an auction decision.
 *
 * decision.sandbox === false (trusted kinds: image/video/native per the
 * auction's kind matrix) renders INLINE so the host page can reach the media
 * element — IMA-like instream players must control the ad <video> from the
 * parent document, which is impossible through an opaque sandboxed frame.
 * Otherwise the creative is isolated in a sandboxed iframe (no
 * allow-same-origin).
 */
/**
 * Strip executable content from inline (sandbox === false) creatives
 * (plugin-system-007): the inline path intentionally renders into the host
 * document for instream video control, but inline kinds (image/video/native)
 * never need scripts. Removing <script> blocks, on* handlers and javascript:
 * URLs keeps a flag flip from becoming first-party script execution on
 * publisher pages.
 */
function stripInlineScripts(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(
      /(href|src|action|formaction)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]*)/gi,
      '$1="#"',
    );
}

export function renderAd(container: HTMLElement, decision: AuctionDecision): HTMLElement {
  const width = decision.width && decision.width > 0 ? decision.width : 300;
  const height = decision.height && decision.height > 0 ? decision.height : 250;
  container.innerHTML = '';
  if (decision.sandbox === false) {
    const box = document.createElement('div');
    box.setAttribute('data-testid', 'adsos-inline-creative');
    box.setAttribute('data-isolation', 'inline');
    box.style.cssText = `width:${width}px;height:${height}px;overflow:hidden`;
    box.innerHTML = stripInlineScripts(decision.html ?? '');
    container.append(box);
    return box;
  }
  const iframe = document.createElement('iframe');
  iframe.width = String(width);
  iframe.height = String(height);
  // web-client-js-014: no allow-popups-to-escape-sandbox — popups from
  // sandboxed creatives stay sandboxed (no popunders/phishing escape hatch).
  iframe.setAttribute('sandbox', 'allow-scripts allow-popups');
  iframe.setAttribute('referrerpolicy', 'no-referrer');
  iframe.setAttribute('data-testid', 'adsos-sandbox-frame');
  if (decision.bundleUrl) {
    // ADN-04（渲染注入包 index.html）：HTML5 展示包创意直接把沙箱 iframe 指到
    // 包根 index.html——srcdoc 会把相对路径解析到站长页面 origin（错误源头），
    // 包文档必须由投放域名供给。endpoint 缺失时 fail-closed：不渲染、不回退
    // srcdoc（回退会把包当站长 origin 的相对链接渲染成死链或旁路）。
    if (!decision.endpoint) {
      throw new Error('adsos: bundle creative requires endpoint to resolve /bundle/ base');
    }
    iframe.setAttribute('data-testid', 'adsos-sandbox-frame-bundle');
    iframe.src = new URL(
      decision.bundleUrl.replace(/\/+$/, '') + '/index.html',
      decision.endpoint,
    ).toString();
    container.append(iframe);
    return iframe;
  }
  iframe.srcdoc = wrapSandboxDocument(decision.html ?? '', width, height);
  container.append(iframe);
  // Sandbox click bridge: the in-frame click is prevented; navigate THIS page
  // (unsandboxed parent) through the (already endpoint-absolute) href so the
  // click 中转 records the click and 302s onto the landing with cid/req.
  // Browser-only (tests stub a minimal document without window/location).
  // ad-serving-bridge-001: validate the requested navigation against the
  // configured endpoint — origin must match and the path must be the click
  // 中转. A sandboxed creative (the untrusted party) otherwise gets a
  // postMessage primitive that steers the publisher page anywhere (open
  // redirect, off-network landing, publisher-origin CSRF).
  const BRIDGE_KEY = '__adsosSandboxBridgeHandler__';
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    // Re-render safety: drop the previous bridge listener for this container —
    // each renderAd call used to stack a permanent message handler.
    const prev = (container as unknown as Record<string, unknown>)[BRIDGE_KEY];
    if (typeof prev === 'function') {
      window.removeEventListener('message', prev as EventListener);
    }
  }
  const bridgeHandler = (ev: MessageEvent) => {
    if (!ev.data || ev.data.type !== 'adsos-sandbox-click') return;
    if (ev.source !== iframe.contentWindow) return;
    const href = String(ev.data.href || '');
    if (!href) return;
    try {
      const target = new URL(href, location.href);
      if (target.protocol !== 'https:' && target.protocol !== 'http:') return;
      if (!decision.endpoint) return; // fail closed without endpoint config
      const ep = new URL(decision.endpoint, location.href);
      if (target.origin !== ep.origin || target.pathname !== '/v1/track/click') return;
      window.removeEventListener('message', bridgeHandler);
      window.location.href = target.toString();
    } catch (e) {
      /* malformed href — ignore */
    }
  };
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('message', bridgeHandler);
    (container as unknown as Record<string, unknown>)[BRIDGE_KEY] = bridgeHandler;
  }
  return iframe;
}
