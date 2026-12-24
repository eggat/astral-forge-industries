'use strict';

const { createServer } = require('node:http');
const { readFile, readdir } = require('node:fs/promises');
const { join, extname, relative, sep } = require('node:path');

const publicFiles = new Set([
  'index.html', 'styles.css', 'app.js',
  'enchantment-stats.js', 'enchantment-text.js', 'vanilla-enchantments.js', 'prices.js',
  'trim-data.js', 'armor-preview.js',
]);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

async function start() {
  const assetFiles = new Set();
  for (const directory of ['assets', 'vendor']) {
    const files = await readdir(join(__dirname, directory), { withFileTypes: true, recursive: true });
    for (const file of files) {
      if (file.isFile() && ['.png', '.svg', '.js'].includes(extname(file.name))) {
        assetFiles.add(relative(__dirname, join(file.parentPath, file.name)).split(sep).join('/'));
      }
    }
  }

  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', [
      "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
    ].join('; '));

    try {
      if (!['GET', 'HEAD'].includes(request.method)) {
        response.writeHead(405, { Allow: 'GET, HEAD' });
        return response.end();
      }
      const path = new URL(request.url, 'http://localhost').pathname;
      const file = path === '/' ? 'index.html' : path.slice(1);
      if (!publicFiles.has(file) && !assetFiles.has(file)) {
        response.writeHead(404);
        return response.end('Not found');
      }
      const body = await readFile(join(__dirname, file));
      response.writeHead(200, {
        'Content-Type': types[extname(file)],
        'Cache-Control': 'no-cache',
      });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });

  server.on('error', (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  server.listen(port, host, () => {
    console.log('寰宇星鍛重工 http://' + host + ':' + port);
  });
}

start().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
