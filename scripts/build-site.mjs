import { readFile, writeFile, readdir, mkdir, copyFile, lstat, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, relative, dirname, extname, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import config from './site-config.cjs';

const root = await realpath(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const output = resolve(root, 'docs');
const digest = (data, algorithm = 'sha256') => createHash(algorithm).update(data).digest(algorithm === 'sha384' ? 'base64' : 'hex');
const manifest = JSON.parse(await readFile(resolve(root, 'vendor/dependencies.json'), 'utf8'));
const packageInfo = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const locked = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8')).packages['node_modules/three'];
if (packageInfo.dependencies.three !== manifest.three.version || locked.version !== manifest.three.version ||
    locked.integrity !== manifest.three.integrity || locked.resolved !== manifest.three.tarball) throw new Error('Dependency lock and vendor manifest do not match');
const allowed = new Set([...config.publicFiles, '.nojekyll', ...config.publicAssets]);
for (const file of allowed) {
  if (!/^[a-zA-Z0-9_./-]+$/.test(file) || file.split('/').includes('..')) throw new Error('Invalid public file');
  const source = resolve(root, file);
  if ((await realpath(source)) !== source || !(await lstat(source)).isFile()) throw new Error('Invalid public file: ' + file);
  if (['.html', '.js', '.css', '.svg', '.txt'].includes(extname(file))) {
    const original = await readFile(source, 'utf8');
    const canonical = original.replace(/\r\n/g, '\n');
    if (original !== canonical) await writeFile(source, canonical);
  }
}
for (const entry of [...manifest.three.files, manifest.fonts.css, ...manifest.fonts.files, ...manifest.fonts.licenses]) {
  if (digest(await readFile(resolve(root, entry.file))) !== entry.sha256) throw new Error('Dependency verification failed: ' + entry.file);
}
try {
  if (!(await lstat(output)).isDirectory() || (await realpath(output)) !== output) throw new Error('Invalid publication directory');
} catch (error) { if (error.code !== 'ENOENT') throw error; }
// Refuse unexpected published files instead of deleting files from the workspace.
async function checkOutput(directory = output) {
  try {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = resolve(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error('Published symbolic link found');
      if (entry.isDirectory()) await checkOutput(file);
      else if (!allowed.has(relative(output, file).split(sep).join('/'))) throw new Error('Unexpected published file: ' + relative(output, file));
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
await checkOutput();

for (const page of config.publicFiles.filter((file) => file.endsWith('.html'))) {
  let html = await readFile(resolve(root, page), 'utf8');
  const policyMeta = '<meta http-equiv="Content-Security-Policy" content="' + config.contentSecurityPolicy + '">';
  if (/<meta http-equiv="Content-Security-Policy"[^>]*>/.test(html)) html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, policyMeta);
  else html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  ' + policyMeta + '\n  <meta name="referrer" content="no-referrer">');
  const resources = [...html.matchAll(/<(script|link)\b[^>]*\b(?:src|href)="([^"?#]+)(?:[^"]*)"[^>]*>/g)];
  for (const [tag, type, file] of resources) {
    if (type === 'link' && !tag.includes('rel="stylesheet"')) continue;
    if (!allowed.has(file)) throw new Error('Unexpected executable resource: ' + file);
    const integrity = 'sha384-' + digest(await readFile(resolve(root, file)), 'sha384');
    const clean = tag.replace(/\s+(?:integrity|crossorigin)="[^"]*"/g, '');
    html = html.replace(tag, clean.slice(0, -1) + ' integrity="' + integrity + '" crossorigin="anonymous">');
  }
  await writeFile(resolve(root, page), html);
}
await mkdir(output, { recursive: true });
if ((await lstat(output)).isSymbolicLink() || (await realpath(output)) !== output) throw new Error('Invalid publication directory');
for (const file of allowed) {
  const destination = resolve(output, file);
  const within = relative(output, destination);
  if (within.startsWith('..') || isAbsolute(within)) throw new Error('Invalid output path');
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(resolve(root, file), destination);
}
console.log('Built docs/ with ' + allowed.size + ' verified public files.');
