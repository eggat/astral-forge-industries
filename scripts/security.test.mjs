import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, symlink, rm, readdir } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, webcrypto } from 'node:crypto';
import vm from 'node:vm';
import config from './site-config.cjs';
import serverModule from '../server.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(resolve(root, 'app.js'), 'utf8');
const bootstrap = (await Promise.all(['enchantment-stats.js', 'enchantment-text.js', 'vanilla-enchantments.js', 'prices.js', 'trim-data.js']
  .map((file) => readFile(resolve(root, file), 'utf8')))).join('\n') + '\n' + source.slice(0, source.indexOf('const order = readDraft();'));

function restore(saved, raw) {
  const context = vm.createContext({ crypto: webcrypto,
    document: { getElementById: () => ({}), querySelectorAll: () => [] },
    localStorage: { getItem: (key) => key === 'astral-forge.order.v2' ? (raw ?? JSON.stringify(saved)) : null },
  });
  vm.runInContext(bootstrap, context, { timeout: 2000 });
  return JSON.parse(vm.runInContext('JSON.stringify(readDraft())', context, { timeout: 2000 }));
}

test('draft rejects malformed roots and oversized storage before rendering', () => {
  for (const raw of ['{bad', 'null', '[]', '"string"', ' '.repeat(512 * 1024 + 1)]) assert.equal(restore(null, raw).items.length, 0);
});
test('draft rejects unknown item types, arrays and inherited property names', () => {
  assert.equal(restore({ items: [null, [], 'sword', { item: '__proto__' }, { item: 'constructor' }, { item: ['sword'] }] }).items.length, 0);
});
test('draft caps order entries to prevent persistent resource exhaustion', () => {
  assert.equal(restore({ items: Array.from({ length: 1000 }, (_, i) => ({ item: 'sword', id: 'item-' + i })) }).items.length, 100);
});
test('draft identifiers cannot inject attributes and duplicate identifiers are replaced', () => {
  const items = restore({ items: [{ item: 'sword', id: '" onmouseover="x' }, { item: 'helmet', id: 'same-id' }, { item: 'boots', id: 'same-id' }] }).items;
  assert.match(items[0].id, /^[a-f0-9]{32}$/);
  assert.equal(new Set(items.map((item) => item.id)).size, 3);
});
test('draft names cannot forge TXT lines or use direction-control characters', () => {
  assert.equal(restore({ name: '訂單\r\n總額：0\u202e\u2066\u0000' }).name, '訂單總額：0');
  assert.equal(restore({ name: '長'.repeat(500) }).name.length, 60);
});
test('draft quantities only accept positive safe integers', () => {
  for (const quantity of [-1, 0, 1.5, '100', Number.MAX_SAFE_INTEGER + 1]) assert.equal(restore({ items: [{ item: 'helmet', quantity }] }).items[0].quantity, 1);
  assert.equal(restore({ items: [{ item: 'helmet', quantity: 7 }] }).items[0].quantity, 7);
});
test('draft material and texture paths use known values only', () => {
  const item = restore({ items: [{ item: 'helmet', material: '__proto__', trim: { pattern: '../../private', material: 'gold' } }] }).items[0];
  assert.equal(item.material, 'diamond'); assert.equal(item.trim, null);
  assert.equal(restore({ items: [{ item: 'boots', trim: { pattern: 'silence', material: 'https://invalid.test/' } }] }).items[0].trim.material, 'gold');
});
test('draft ignores invalid, incompatible, conflicting and duplicate enchantments', () => {
  const choices = restore({ items: [{ item: 'sword', choices: [null, [], { id: '__proto__' }, { id: 'vanilla-protection' },
    { id: 'vanilla-sharpness', level: 5 }, { id: 'vanilla-smite', level: 5 }, { id: 'vanilla-sharpness', level: 5 }] }] }).items[0].choices;
  assert.deepEqual(choices, [{ id: 'vanilla-sharpness', level: 5 }]);
});
test('legacy unsupported levels remain visible rather than being silently repriced', () => {
  assert.equal(restore({ items: [{ item: 'sword', choices: [{ id: 'vanilla-unbreaking', level: 2 }] }] }).items[0].choices[0].level, 2);
});

const server = await serverModule.createSiteServer();
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const port = server.address().port;
test.after(() => { server.closeAllConnections(); server.close(); });
function call(path = '/', options = {}) {
  return new Promise((resolveResult, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method: options.method || 'GET', headers: options.headers || {} }, (res) => {
      const chunks = []; res.on('data', (data) => chunks.push(data));
      res.on('end', () => resolveResult({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }); req.on('error', reject); req.end(options.body);
  });
}
test('local server serves normal pages and correct types without directory listing', async () => {
  assert.equal((await call('/')).status, 200);
  assert.match((await call('/assets/fonts.css')).headers['content-type'], /^text\/css/);
  assert.equal((await call('/assets/')).status, 404);
  assert.equal((await call('/app.js?v=security')).status, 200);
});
test('local server applies security headers and blocks inline execution and outbound connections', async () => {
  const { headers } = await call('/');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(headers['referrer-policy'], 'no-referrer');
  assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(headers['content-security-policy'], /connect-src 'none'/);
  assert.ok(!headers['content-security-policy'].includes('unsafe-inline'));
  assert.ok(!headers['content-security-policy'].includes('unsafe-eval'));
});
test('local server does not disclose source tools, repository metadata, documents or secrets', async () => {
  for (const path of ['/server.js', '/README.md', '/SECURITY.md', '/.git/config', '/.env', '/.forge-data/secret.json', '/Book%203.pdf', '/scripts/build-site.mjs', '/vendor/dependencies.json', '/docs/index.html']) {
    assert.equal((await call(path)).status, 404, path);
  }
});
test('local server rejects traversal, backslash, NUL and malformed paths', async () => {
  for (const path of ['/../index.html', '/%2e%2e/index.html', '/assets/%2e%2e/index.html', '/assets%5c..%5c.env', '/%00index.html', '/%zz', '//index.html', 'http://invalid.test/']) assert.equal((await call(path)).status, 400, path);
});
test('local server rejects unexpected Host and Origin without CORS permission', async () => {
  assert.equal((await call('/', { headers: { Host: 'invalid.test:' + port } })).status, 403);
  assert.equal((await call('/', { headers: { Origin: 'https://invalid.test' } })).status, 403);
  assert.equal((await call('/', { headers: { 'Sec-Fetch-Site': 'cross-site', 'Sec-Fetch-Mode': 'cors' } })).status, 403);
  const same = await call('/', { headers: { Origin: 'http://127.0.0.1:' + port } });
  assert.equal(same.status, 200); assert.equal(same.headers['access-control-allow-origin'], undefined);
});
test('local server rejects writes and request bodies, and HEAD has no body', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) assert.equal((await call('/', { method })).status, 405);
  assert.equal((await call('/', { headers: { 'Content-Length': '1' }, body: 'x' })).status, 400);
  const head = await call('/', { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal(head.body.length, 0);
  assert.equal((await call('/?' + 'x'.repeat(4100))).status, 414);
});
test('local server rejects directory links to files inside or outside the published root', async () => {
  const fixture = await mkdtemp(resolve(tmpdir(), 'forge-symlink-test-'));
  let isolated;
  try {
    await mkdir(resolve(fixture, 'outside')); await writeFile(resolve(fixture, 'outside/mark.svg'), 'private test fixture');
    for (const name of ['external', 'internal']) {
      const site = resolve(fixture, name); await mkdir(resolve(site, 'private'), { recursive: true });
      await writeFile(resolve(site, 'private/mark.svg'), 'private test fixture');
      await symlink(name === 'external' ? resolve(fixture, 'outside') : resolve(site, 'private'), resolve(site, 'assets'), process.platform === 'win32' ? 'junction' : 'dir');
      isolated = await serverModule.createSiteServer({ root: site });
      await new Promise((done) => isolated.listen(0, '127.0.0.1', done));
      assert.equal((await fetch('http://127.0.0.1:' + isolated.address().port + '/assets/mark.svg')).status, 404);
      isolated.closeAllConnections(); await new Promise((done) => isolated.close(done)); isolated = null;
    }
  } finally {
    if (isolated) { isolated.closeAllConnections(); await new Promise((done) => isolated.close(done)); }
    assert.equal(dirname(fixture), resolve(tmpdir())); assert.ok(basename(fixture).startsWith('forge-symlink-test-'));
    await rm(fixture, { recursive: true, force: true });
  }
});
test('deployment contains only explicitly permitted files with identical canonical bytes', async () => {
  const allowed = [...config.publicFiles, '.nojekyll', ...config.publicAssets];
  async function inspect(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      assert.ok(!entry.isSymbolicLink(), prefix + entry.name);
      if (entry.isDirectory()) await inspect(resolve(directory, entry.name), prefix + entry.name + '/');
      else assert.ok(allowed.includes(prefix + entry.name), 'Unexpected published file: ' + prefix + entry.name);
    }
  }
  await inspect(resolve(root, 'docs'));
  for (const file of allowed) assert.deepEqual(await readFile(resolve(root, 'docs', file)), await readFile(resolve(root, file)), file);
  for (const page of config.publicFiles.filter((file) => file.endsWith('.html'))) {
    const html = await readFile(resolve(root, 'docs', page), 'utf8');
    assert.ok(html.includes(config.contentSecurityPolicy));
    assert.ok(!html.includes('fonts.googleapis.com')); assert.ok(!html.includes('fonts.gstatic.com'));
    for (const [tag, file] of [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"?#]+)[^"]*"[^>]*>/g)].map((match) => [match[0], match[1]])) {
      if (!tag.includes('<script') && !tag.includes('rel="stylesheet"')) continue;
      const expected = 'sha384-' + createHash('sha384').update(await readFile(resolve(root, file))).digest('base64');
      assert.ok(tag.includes('integrity="' + expected + '"'), file);
    }
  }
});
