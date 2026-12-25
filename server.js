'use strict';

const { createServer } = require('node:http');
const { readFile, realpath, stat } = require('node:fs/promises');
const { join, extname, relative, sep, isAbsolute } = require('node:path');
const { contentSecurityPolicy, publicFiles, publicAssets } = require('./scripts/site-config.cjs');

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function inside(root, file) {
  const path = relative(root, file);
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path);
}

async function createSiteServer({ root = __dirname, host = '127.0.0.1', allowedHosts = [] } = {}) {
  root = await realpath(root);
  const allowedFiles = new Set([...publicFiles, ...publicAssets]);
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', ...allowedHosts].map((value) => value.toLowerCase()));
  if (!['0.0.0.0', '::'].includes(host)) hosts.add(host.includes(':') ? '[' + host + ']' : host.toLowerCase());
  const server = createServer({ maxHeaderSize: 8192, requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000 }, async (request, response) => {
    const finish = (code, text = '') => {
      response.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Connection': 'close' });
      response.end(request.method === 'HEAD' ? undefined : text);
    };
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', contentSecurityPolicy + "; frame-ancestors 'none'");
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    response.setHeader('Cache-Control', 'no-store');

    try {
      const authority = request.headers.host;
      if (!authority || /[\s,\\]/.test(authority)) return finish(400, 'Bad request');
      let origin;
      try { origin = new URL('http://' + authority); } catch { return finish(400, 'Bad request'); }
      if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
          Number(origin.port || 80) !== server.address().port || !hosts.has(origin.hostname)) return finish(403, 'Forbidden');
      if (request.headers.origin && request.headers.origin !== origin.origin) return finish(403, 'Forbidden');
      if (request.headers['sec-fetch-site'] === 'cross-site' && request.headers['sec-fetch-mode'] !== 'navigate') return finish(403, 'Forbidden');
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.setHeader('Allow', 'GET, HEAD');
        return finish(405, 'Method not allowed');
      }
      if (request.headers['transfer-encoding'] || (request.headers['content-length'] && request.headers['content-length'] !== '0')) return finish(400, 'Bad request');
      if (!request.url || request.url.length > 4096) return finish(414, 'URI too long');
      if (!request.url.startsWith('/') || request.url.startsWith('//')) return finish(400, 'Bad request');
      let path;
      try { path = decodeURIComponent(request.url.split(/[?#]/, 1)[0]); } catch { return finish(400, 'Bad request'); }
      if (/[\u0000-\u001f\u007f\\]/.test(path) || path.split('/').some((part) => part === '.' || part === '..')) return finish(400, 'Bad request');
      const file = path === '/' ? 'index.html' : path.slice(1);
      if (!allowedFiles.has(file)) return finish(404, 'Not found');
      const resolved = await realpath(join(root, file));
      if (!inside(root, resolved) || relative(join(root, file), resolved)) return finish(404, 'Not found');
      const info = await stat(resolved);
      if (!info.isFile() || info.size > 20 * 1024 * 1024) return finish(404, 'Not found');
      const body = request.method === 'HEAD' ? undefined : await readFile(resolved);
      response.writeHead(200, { 'Content-Type': types[extname(file)], 'Content-Length': info.size, 'Cache-Control': 'no-cache' });
      response.end(body);
    } catch (error) {
      if (!response.headersSent) finish(['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code) ? 404 : 500, 'Request failed');
      else response.end();
    }
  });
  server.maxHeadersCount = 50;
  server.maxRequestsPerSocket = 100;
  return server;
}

async function start() {
  const port = Number(process.env.PORT || 4173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  const host = process.env.HOST || '127.0.0.1';
  const allowedHosts = (process.env.ALLOWED_HOSTS || '').split(',').filter(Boolean);
  const server = await createSiteServer({ host, allowedHosts });
  server.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
  server.listen(port, host, () => console.log('寰宇星鍛重工 http://' + host + ':' + port));
}

module.exports = { createSiteServer };
if (require.main === module) start().catch((error) => { console.error(error.message); process.exitCode = 1; });
