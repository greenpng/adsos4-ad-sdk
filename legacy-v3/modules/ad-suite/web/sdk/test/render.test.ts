import { test } from 'vitest';
import assert from 'node:assert/strict';
import { renderAd, wrapSandboxDocument } from '../src/render.ts';

test('wrapSandboxDocument embeds CSP and dimensions', () => {
  const doc = wrapSandboxDocument('<a href="https://example.com">Ad</a>', 300, 250);
  assert.match(doc, /Content-Security-Policy/);
  assert.match(doc, /width:300px/);
  assert.match(doc, /height:250px/);
  assert.match(doc, /<a href="https:\/\/example.com">Ad<\/a>/);
});

test('renderAd uses sandbox iframe without allow-same-origin', () => {
  type MockIframe = {
    width: string;
    height: string;
    srcdoc: string;
    attrs: Record<string, string>;
    setAttribute(key: string, value: string): void;
  };

  let iframe = null as MockIframe | null;
  const container = {
    innerHTML: '',
    append(node: MockIframe) {
      iframe = node;
    },
  };

  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement(tag: string) {
      const attrs: Record<string, string> = {};
      const el: MockIframe = {
        width: '',
        height: '',
        srcdoc: '',
        attrs,
        setAttribute(key: string, value: string) {
          attrs[key] = value;
        },
      };
      if (tag !== 'iframe') {
        throw new Error(`unexpected tag ${tag}`);
      }
      return el;
    },
  } as unknown as Document;

  try {
    renderAd(container as unknown as HTMLElement, {
      html: '<a>Click</a>',
      width: 728,
      height: 90,
      sandbox: true,
    });
  } finally {
    globalThis.document = originalDocument;
  }

  assert.equal(container.innerHTML, '');
  assert.ok(iframe);
  const sandbox = iframe!.attrs.sandbox ?? '';
  assert.match(sandbox, /allow-scripts/);
  assert.match(sandbox, /allow-popups/);
  assert.doesNotMatch(sandbox, /allow-same-origin/);
  assert.match(iframe!.srcdoc, /Content-Security-Policy/);
});

/**
 * ad-serving-bridge-001: the parent-side bridge must only navigate through
 * the configured endpoint's /v1/track/click 中转. A sandboxed creative (the
 * untrusted party) must not be able to steer the publisher page elsewhere.
 */
test('renderAd bridge navigates only through endpoint tracker path', () => {
  const navigations: string[] = [];
  const listeners: Array<(ev: unknown) => void> = [];
  const originalWindow = globalThis.window;
  const originalLocation = globalThis.location;
  const originalDocument = globalThis.document;
  globalThis.window = {
    addEventListener(_t: string, fn: (ev: unknown) => void) {
      listeners.push(fn);
    },
    removeEventListener(_t: string, fn: (ev: unknown) => void) {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    location: {
      set href(v: string) {
        navigations.push(v);
      },
      get href() {
        return 'https://pub.example.com/article';
      },
    },
  } as unknown as Window & typeof globalThis;
  (globalThis as { location?: unknown }).location = {
    href: 'https://pub.example.com/article',
  };
  globalThis.document = {
    createElement(tag: string) {
      if (tag !== 'iframe') throw new Error(`unexpected tag ${tag}`);
      return {
        width: '',
        height: '',
        srcdoc: '',
        attrs: {} as Record<string, string>,
        setAttribute(key: string, value: string) {
          this.attrs[key] = value;
        },
      };
    },
  } as unknown as Document;

  try {
    const container = {
      innerHTML: '',
      append(node: unknown) {
        (container as { iframe?: unknown }).iframe = node;
      },
    } as unknown as HTMLElement;
    renderAd(container, {
      html: '<a href="/x">Ad</a>',
      sandbox: true,
      endpoint: 'https://ads.example',
    });
    assert.equal(listeners.length, 1, 'exactly one bridge listener registered');

    const iframe = (container as { iframe?: { contentWindow: unknown } }).iframe!;
    const handler = listeners[0] as (ev: MessageEvent) => void;
    const fire = (href: string) =>
      handler({ data: { type: 'adsos-sandbox-click', href }, source: iframe.contentWindow } as MessageEvent);

    // Tracker 中转 on the endpoint origin → navigate.
    fire('https://ads.example/v1/track/click?requestId=req-1');
    assert.equal(navigations.length, 1);
    assert.match(navigations[0], /ads\.example\/v1\/track\/click/);
    // Navigation consumed the listener.
    assert.equal(listeners.length, 0);

    // Off-endpoint origin (crafted creative) → dropped.
    fire('https://evil.example/v1/track/click?requestId=req-2');
    // Endpoint origin but wrong path (publisher-relative steering) → dropped.
    fire('https://ads.example/admin/panel');
    // Root-relative href resolved against the PUBLISHER origin → dropped.
    fire('/v1/track/click?requestId=req-3');
    // javascript: / non-http schemes → dropped.
    fire('javascript:alert(1)');
    assert.equal(navigations.length, 1, 'non-tracker navigations must be dropped');
  } finally {
    globalThis.window = originalWindow;
    (globalThis as { location?: unknown }).location = originalLocation;
    globalThis.document = originalDocument;
  }
});

test('renderAd bridge replaces previous listener on re-render (no leak)', () => {
  const listeners: Array<(ev: unknown) => void> = [];
  const originalWindow = globalThis.window;
  const originalLocation = globalThis.location;
  const originalDocument = globalThis.document;
  globalThis.window = {
    addEventListener(_t: string, fn: (ev: unknown) => void) {
      listeners.push(fn);
    },
    removeEventListener(_t: string, fn: (ev: unknown) => void) {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  } as unknown as Window & typeof globalThis;
  (globalThis as { location?: unknown }).location = { href: 'https://pub.example.com/' };
  globalThis.document = {
    createElement(tag: string) {
      if (tag !== 'iframe') throw new Error(`unexpected tag ${tag}`);
      return {
        width: '',
        height: '',
        srcdoc: '',
        attrs: {} as Record<string, string>,
        setAttribute(key: string, value: string) {
          this.attrs[key] = value;
        },
      };
    },
  } as unknown as Document;

  try {
    const container = {
      innerHTML: '',
      append(node: unknown) {
        (container as { iframe?: unknown }).iframe = node;
      },
    } as unknown as HTMLElement;
    renderAd(container, { html: '<a>A</a>', sandbox: true, endpoint: 'https://ads.example' });
    renderAd(container, { html: '<a>B</a>', sandbox: true, endpoint: 'https://ads.example' });
    assert.equal(listeners.length, 1, 're-render must not stack bridge listeners');
  } finally {
    globalThis.window = originalWindow;
    (globalThis as { location?: unknown }).location = originalLocation;
    globalThis.document = originalDocument;
  }
});
