import type { TransportFn, TransportResult } from './types.js';

export interface BrowserTransportOptions {
  preferBeacon?: boolean;
  keepalive?: boolean;
}

export function createBrowserTransport(endpoint: string, options: BrowserTransportOptions = {}): TransportFn {
  if (!endpoint) throw new Error('endpoint is required');
  return async (path: string, payload: unknown): Promise<TransportResult> => {
    const url = `${endpoint.replace(/\/$/, '')}${path}`;
    const body = JSON.stringify(payload);
    // NOTE: navigator.sendBeacon is intentionally NOT used for JSON payloads.
    // A Blob typed application/json makes the beacon a CORS-preflighted
    // request, and sendBeacon cannot run preflights — Chromium queues it
    // (returns true) and then silently drops it, so cross-origin tracks
    // never reach the server while the SDK reports success. fetch with
    // keepalive is the unload-safe replacement with correct CORS handling.
    if (typeof fetch !== 'function') return { ok: false, queued: true, error: 'fetch_unavailable' };
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      keepalive: Boolean(options.keepalive),
    });
    let data: unknown;
    if (response.ok) {
      const text = await response.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
    }
    return {
      ok: response.ok,
      status: response.status,
      data,
      error: response.ok ? undefined : `http_${response.status}`,
    };
  };
}

export interface BufferedTransportOptions {
  maxBufferSize?: number;
  storageKey?: string;
}

type BufferedItem = { path: string; payload: unknown; error?: string; ts: number };

export type BufferedTransport = TransportFn & {
  flush(): Promise<TransportResult[]>;
  buffer: BufferedItem[];
};

function loadStoredBuffer(key: string): BufferedItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as BufferedItem[]) : [];
  } catch {
    return [];
  }
}

function saveStoredBuffer(key: string, buffer: BufferedItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(buffer));
  } catch {
    // ignore quota errors
  }
}

export function createBufferedTransport(
  transport: TransportFn,
  options: BufferedTransportOptions = {},
): BufferedTransport {
  const maxBufferSize = options.maxBufferSize ?? 100;
  const storageKey = options.storageKey ?? 'adsos.sdk.buffer';
  const buffer: BufferedItem[] = loadStoredBuffer(storageKey);

  const persist = () => saveStoredBuffer(storageKey, buffer);

  async function send(path: string, payload: unknown): Promise<TransportResult> {
    try {
      const result = await transport(path, payload);
      if (!result.ok && !result.beacon) throw new Error(result.error || 'transport_failed');
      return result;
    } catch (error) {
      if (buffer.length >= maxBufferSize) buffer.shift();
      buffer.push({ path, payload, error: error instanceof Error ? error.message : String(error), ts: Date.now() });
      persist();
      return { ok: false, buffered: true, error: error instanceof Error ? error.message : String(error) };
    }
  }

  send.flush = async () => {
    const pending = buffer.splice(0, buffer.length);
    persist();
    const results: TransportResult[] = [];
    for (const item of pending) {
      try {
        results.push(await transport(item.path, item.payload));
      } catch (error) {
        buffer.push({ ...item, error: error instanceof Error ? error.message : String(error), ts: Date.now() });
        results.push({ ok: false, buffered: true, error: error instanceof Error ? error.message : String(error) });
      }
    }
    persist();
    return results;
  };

  send.buffer = buffer;
  return send;
}
