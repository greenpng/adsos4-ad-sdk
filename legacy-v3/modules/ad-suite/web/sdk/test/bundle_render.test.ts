// ADN-04（渲染注入包 index.html）：HTML5 展示包创意的 renderAd 分支金标。
// 沙箱 iframe 直接指向投放域名下的包根 index.html（bundleUrl 相对 endpoint
// 解析），不再用 srcdoc（srcdoc 会把包内相对路径解析到站长 origin）；
// endpoint 缺失 fail-closed 抛错不渲染。
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { renderAd } from '../src/render.ts';

test('renderAd injects bundle index.html from delivery endpoint origin', () => {
  type MockIframe = {
    width: string;
    height: string;
    src?: string;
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
      if (tag !== 'iframe') {
        throw new Error(`unexpected tag ${tag}`);
      }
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
      return el;
    },
  } as unknown as Document;
  try {
    renderAd(container as unknown as HTMLElement, {
      html: '',
      width: 300,
      height: 250,
      sandbox: true,
      endpoint: 'https://delivery.example.com',
      bundleUrl: '/bundle/bnd-2026-11-13-001/',
    });
  } finally {
    globalThis.document = originalDocument;
  }
  assert.ok(iframe);
  // 注入的是包根 index.html，且相对路径按投放域名（endpoint）解析。
  assert.equal(iframe!.src, 'https://delivery.example.com/bundle/bnd-2026-11-13-001/index.html');
  // 不走 srcdoc：包文档由投放服务供给（自带 CSP sandbox 头），不是注入正文。
  assert.equal(iframe!.srcdoc, '');
  // 隔离属性与普通沙箱帧一致。
  assert.match(iframe!.attrs.sandbox ?? '', /allow-scripts/);
  assert.doesNotMatch(iframe!.attrs.sandbox ?? '', /allow-same-origin/);
  assert.equal(iframe!.attrs.referrerpolicy, 'no-referrer');
  assert.equal(iframe!.attrs['data-testid'], 'adsos-sandbox-frame-bundle');
  assert.equal(iframe!.width, '300');
  assert.equal(iframe!.height, '250');
  // 尾斜杠归一：多余斜杠不产生 //index.html。
  const container2 = { innerHTML: '', append() {} };
  globalThis.document = {
    createElement(tag: string) {
      if (tag !== 'iframe') throw new Error(`unexpected tag ${tag}`);
      const attrs: Record<string, string> = {};
      return {
        width: '',
        height: '',
        srcdoc: '',
        attrs,
        setAttribute(key: string, value: string) {
          attrs[key] = value;
        },
      };
    },
  } as unknown as Document;
  try {
    let src = '';
    const c = {
      innerHTML: '',
      append(node: { src?: string }) {
        src = node.src ?? '';
      },
    };
    renderAd(c as unknown as HTMLElement, {
      html: '',
      sandbox: true,
      endpoint: 'https://delivery.example.com',
      bundleUrl: '/bundle/x//',
    });
    assert.equal(src, 'https://delivery.example.com/bundle/x/index.html');
  } finally {
    globalThis.document = originalDocument;
  }
  void container2;
});

test('renderAd fails closed for bundle creative without endpoint', () => {
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement(tag: string) {
      if (tag !== 'iframe') throw new Error(`unexpected tag ${tag}`);
      const attrs: Record<string, string> = {};
      return {
        width: '',
        height: '',
        srcdoc: '',
        attrs,
        setAttribute(key: string, value: string) {
          attrs[key] = value;
        },
      };
    },
  } as unknown as Document;
  let appended = false;
  const container = {
    innerHTML: '',
    append() {
      appended = true;
    },
  };
  try {
    assert.throws(() =>
      renderAd(container as unknown as HTMLElement, {
        html: '',
        sandbox: true,
        bundleUrl: '/bundle/bnd-1/',
      }),
    );
    // fail-closed：不回退 srcdoc、不挂载帧。
    assert.equal(appended, false);
  } finally {
    globalThis.document = originalDocument;
  }
});
