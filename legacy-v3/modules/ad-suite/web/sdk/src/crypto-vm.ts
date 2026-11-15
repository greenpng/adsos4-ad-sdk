/**
 * Browser crypto VM (docsv3/11) — algorithm matrix seal.
 * Prefer Rust WASM (`packages/sdk-crypto/wasm`); fall back to Web Crypto JS seal.
 * Wire format matches packages/cryptomatrix (Go).
 */

export type CryptoSessionClient = {
  sessionId: string;
  keyId: string;
  exp: number;
  algMatrixVer?: string;
  matrixVer?: string;
  allowedAlgIds: string[];
  seed: string;
  sessionKey: string; // base64url
  wasmModule?: string;
};

export type SealEnvelope = {
  matrixVer: string;
  algId: string;
  keyId: string;
  sessionId: string;
  counter: number;
  blob: string;
};

type WasmSealFn = (
  sessionKeyB64: string,
  seed: string,
  sessionId: string,
  keyId: string,
  matrixVer: string,
  allowedJson: string,
  counter: number,
  proofJson: string,
) => string;

type WasmModule = {
  default?: (input?: RequestInfo | URL | BufferSource | WebAssembly.Module) => Promise<unknown>;
  seal?: WasmSealFn;
  version?: () => string;
};

let wasmReady: Promise<WasmSealFn | null> | null = null;
let wasmSealFn: WasmSealFn | null = null;
let wasmBackend = 'none';

const te = new TextEncoder();

function b64urlToBytes(s: string): Uint8Array {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const fixed = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(fixed);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64url(buf: ArrayBuffer | Uint8Array): string {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function webCryptoBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    webCryptoBytes(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, webCryptoBytes(data)));
}

/** Match Go SelectAlgId */
export async function selectAlgId(
  seed: string,
  sessionId: string,
  counter: number,
  allowed: string[],
): Promise<string> {
  const list = allowed?.length ? allowed : ['A01', 'A02', 'A03', 'A07'];
  const mac = await hmacSha256(te.encode(seed), concat(te.encode(sessionId), u32be(counter)));
  const idx = ((mac[0] << 24) | (mac[1] << 16) | (mac[2] << 8) | mac[3]) >>> 0;
  return list[idx % list.length];
}

function u32be(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0, false);
  return b;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function deriveKey(
  sessionKey: Uint8Array,
  algId: string,
  sessionId: string,
  matrixVer: string,
): Promise<Uint8Array> {
  const info = te.encode(`adsos-matrix|${matrixVer}|${algId}|${sessionId}`);
  return hmacSha256(sessionKey, info);
}

function resolveWasmUrls(hint?: string, base?: string): { js: string; wasm: string } {
  const root = (base || (typeof location !== 'undefined' ? location.origin : '')).replace(/\/$/, '');
  // Prefer ad-server static routes
  if (hint && hint.startsWith('http')) {
    const js = hint.endsWith('.js') ? hint : `${hint.replace(/\/$/, '')}/adsos_crypto_wasm.js`;
    return { js, wasm: js.replace(/\.js$/, '_bg.wasm').replace('adsos_crypto_wasm_bg_bg', 'adsos_crypto_wasm_bg') };
  }
  if (hint && hint.includes('/')) {
    const basePath = hint.replace(/\/[^/]*$/, '');
    return {
      js: `${root}${basePath.startsWith('/') ? '' : '/'}${basePath}/adsos_crypto_wasm.js`.replace(/([^:]\/)\/+/g, '$1'),
      wasm: `${root}${basePath.startsWith('/') ? '' : '/'}${basePath}/adsos_crypto_wasm_bg.wasm`.replace(
        /([^:]\/)\/+/g,
        '$1',
      ),
    };
  }
  return {
    js: `${root}/sdk/crypto-wasm/adsos_crypto_wasm.js`,
    wasm: `${root}/sdk/crypto-wasm/adsos_crypto_wasm_bg.wasm`,
  };
}

/** Load Rust WASM seal (once). Returns null if unavailable. */
export async function ensureWasmSeal(opts?: { moduleHint?: string; baseUrl?: string }): Promise<WasmSealFn | null> {
  if (wasmSealFn) return wasmSealFn;
  if (wasmReady) return wasmReady;
  wasmReady = (async () => {
    try {
      if (typeof WebAssembly === 'undefined') return null;
      const { js, wasm } = resolveWasmUrls(opts?.moduleHint, opts?.baseUrl);
      // Dynamic import of wasm-bindgen glue
      const mod = (await import(/* @vite-ignore */ js)) as WasmModule;
      if (typeof mod.default === 'function') {
        await mod.default(wasm);
      }
      if (typeof mod.seal !== 'function') return null;
      wasmSealFn = mod.seal.bind(mod);
      wasmBackend = typeof mod.version === 'function' ? mod.version() : 'adsos-crypto-wasm';
      return wasmSealFn;
    } catch {
      wasmBackend = 'js-fallback';
      return null;
    }
  })();
  return wasmReady;
}

export function getCryptoBackend(): string {
  return wasmBackend;
}

/** JS Web Crypto seal — fallback when WASM not loaded. */
async function sealJs(
  session: CryptoSessionClient,
  counter: number,
  proof: Record<string, unknown>,
): Promise<SealEnvelope> {
  const matrixVer = session.algMatrixVer || session.matrixVer || '2026.07.1';
  const algId = await selectAlgId(session.seed, session.sessionId, counter, session.allowedAlgIds);
  const sessionKey = b64urlToBytes(session.sessionKey);
  const keyBytes = await deriveKey(sessionKey, algId, session.sessionId, matrixVer);
  const aesKey = await crypto.subtle.importKey('raw', webCryptoBytes(keyBytes), { name: 'AES-GCM' }, false, [
    'encrypt',
  ]);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const aad = te.encode(`${matrixVer}|${algId}|${session.sessionId}|${counter}`);
  const pt = te.encode(JSON.stringify(proof));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad }, aesKey, pt),
  );
  return {
    matrixVer,
    algId,
    keyId: session.keyId,
    sessionId: session.sessionId,
    counter,
    blob: bytesToB64url(concat(nonce, ct)),
  };
}

export class CryptoVM {
  private session: CryptoSessionClient;
  private counter = 0;
  private matrixVer: string;
  private baseUrl?: string;
  private preferWasm: boolean;
  lastBackend = 'pending';

  constructor(session: CryptoSessionClient, opts?: { baseUrl?: string; preferWasm?: boolean }) {
    this.session = session;
    this.matrixVer = session.algMatrixVer || session.matrixVer || '2026.07.1';
    this.baseUrl = opts?.baseUrl;
    this.preferWasm = opts?.preferWasm !== false;
  }

  get sessionId(): string {
    return this.session.sessionId;
  }

  /** Seal proof; prefer WASM VM, fall back to JS. */
  async seal(proof: Record<string, unknown>): Promise<SealEnvelope> {
    this.counter += 1;
    const counter = this.counter;
    if (this.preferWasm) {
      const fn = await ensureWasmSeal({
        moduleHint: this.session.wasmModule,
        baseUrl: this.baseUrl,
      });
      if (fn) {
        try {
          const raw = fn(
            this.session.sessionKey,
            this.session.seed,
            this.session.sessionId,
            this.session.keyId,
            this.matrixVer,
            JSON.stringify(this.session.allowedAlgIds || []),
            counter,
            JSON.stringify(proof),
          );
          const env = JSON.parse(raw) as SealEnvelope;
          this.lastBackend = getCryptoBackend();
          return env;
        } catch {
          // fall through to JS
        }
      }
    }
    this.lastBackend = 'js-fallback';
    return sealJs(this.session, counter, proof);
  }
}

export function createCryptoVM(
  session: CryptoSessionClient | null | undefined,
  opts?: { baseUrl?: string; preferWasm?: boolean },
): CryptoVM | null {
  if (!session?.sessionId || !session?.sessionKey) return null;
  return new CryptoVM(session, opts);
}
