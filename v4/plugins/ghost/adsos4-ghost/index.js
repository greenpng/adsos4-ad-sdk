/* AdsOS 4.0 Ghost Integration & Strict-TLS First-Party Proxy — MIT License */
'use strict';

const https = require('https');
const { URL } = require('url');

const ALLOWED_PROXY_PATHS = new Set([
  '/sdk/adsos.js',
  '/sdk/adsos-rt.js',
  '/sdk/adsos-cmp.js',
  '/sdk/adsos4-universal.js',
  '/v1/ad/request',
  '/v1/events/batch'
]);

function normalizeConfig(cfg) {
  const raw = cfg || {};
  const displayOrigin = String(raw.display_origin || raw.displayOrigin || '').replace(/\/+$/, '');
  const publisherApiOrigin = String(raw.publisher_api_origin || raw.publisherApiOrigin || displayOrigin).replace(/\/+$/, '');
  const brandId = String(raw.brand_id || raw.brandId || 'br_default');
  const siteId = String(raw.site_id || raw.siteId || '');
  const defaultZoneId = String(raw.default_zone_id || raw.defaultZoneId || raw.zoneId || '');
  const locale = String(raw.locale || 'auto');
  const cmpEnabled = raw.cmp_enabled !== undefined ? Boolean(raw.cmp_enabled) : (raw.cmpEnabled !== undefined ? Boolean(raw.cmpEnabled) : raw.cmpMode !== 'off');
  const cmpMode = cmpEnabled ? String(raw.cmpMode || 'auto') : 'off';
  const antiAdblockProxy = raw.anti_adblock_proxy !== undefined ? Boolean(raw.anti_adblock_proxy) : (raw.antiAdblockProxy !== undefined ? Boolean(raw.antiAdblockProxy) : true);
  return {
    displayOrigin,
    publisherApiOrigin,
    brandId,
    siteId,
    defaultZoneId,
    zoneId: String(raw.zoneId || defaultZoneId),
    locale,
    cmpEnabled,
    cmpMode,
    antiAdblockProxy
  };
}

function renderHeadSnippet(cfg) {
  const norm = normalizeConfig(cfg);
  if (!norm.displayOrigin || !norm.zoneId) return '';
  const srcBase = norm.antiAdblockProxy ? '/adsos4-proxy' : norm.displayOrigin;
  return `<script async src="${srcBase}/sdk/adsos4-universal.js" data-brand="${norm.brandId}" data-site="${norm.siteId}" data-zone="${norm.zoneId}" data-cmp="${norm.cmpMode}" data-locale="${norm.locale}"></script>`;
}

function strictTLSProxyRequest(displayOrigin, brandId, method, path, body) {
  return new Promise((resolve, reject) => {
    const cleanPath = '/' + String(path || '').replace(/^\/+/, '').split('?')[0];
    if (!ALLOWED_PROXY_PATHS.has(cleanPath)) {
      return resolve({ status: 403, body: '{"ok":false,"error":"forbidden_proxy_path"}' });
    }
    const u = new URL(cleanPath, String(displayOrigin).replace(/\/+$/, '') + '/');
    if (u.protocol !== 'https:') {
      return reject(new Error('Strict TLS requires https:// display_origin'));
    }
    const req = https.request(
      u,
      {
        method: String(method || 'GET').toUpperCase(),
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        timeout: 5000,
        headers: {
          'Content-Type': 'application/json',
          'X-AdsOS-Brand-ID': brandId || 'br_default'
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode || 200, body: Buffer.concat(chunks).toString('utf8') }));
      }
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

function syncAdsTxt(cfg) {
  const norm = normalizeConfig(cfg);
  return new Promise((resolve, reject) => {
    if (!norm.siteId || !norm.publisherApiOrigin) {
      return resolve('');
    }
    const u = new URL('/v1/sites/' + encodeURIComponent(norm.siteId) + '/ads-txt', norm.publisherApiOrigin + '/');
    if (u.protocol !== 'https:') {
      return reject(new Error('Strict TLS requires https:// publisher_api_origin'));
    }
    const req = https.request(
      u,
      {
        method: 'GET',
        rejectUnauthorized: true,
        minVersion: 'TLSv1.2',
        timeout: 5000,
        headers: {
          'Accept': 'text/plain',
          'X-AdsOS-Brand-ID': norm.brandId
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(res.statusCode === 200 ? Buffer.concat(chunks).toString('utf8') : ''));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function createGhostMiddleware(cfg) {
  const norm = normalizeConfig(cfg);
  return async function adsos4GhostMiddleware(req, res, next) {
    const urlPath = String(req.url || '').split('?')[0];
    if (urlPath === '/ads.txt' && norm.siteId && norm.publisherApiOrigin) {
      try {
        const content = await syncAdsTxt(norm);
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(content);
      } catch (_) {
        next();
      }
      return;
    }
    if (norm.antiAdblockProxy && urlPath.startsWith('/adsos4-proxy/')) {
      const targetPath = '/' + urlPath.slice('/adsos4-proxy/'.length);
      try {
        const out = await strictTLSProxyRequest(norm.displayOrigin, norm.brandId, req.method, targetPath, req.rawBody || '');
        res.writeHead(out.status, { 'Content-Type': targetPath.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'application/json' });
        res.end(out.body);
      } catch (_) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end('{"ok":false,"error":"upstream_tls_error"}');
      }
      return;
    }
    if (typeof next === 'function') next();
  };
}

module.exports = {
  license: 'MIT',
  ALLOWED_PROXY_PATHS,
  normalizeConfig,
  renderHeadSnippet,
  strictTLSProxyRequest,
  syncAdsTxt,
  createGhostMiddleware
};
