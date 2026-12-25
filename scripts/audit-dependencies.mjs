import { readFile } from 'node:fs/promises';
const manifest = JSON.parse(await readFile(new URL('../vendor/dependencies.json', import.meta.url), 'utf8'));
const { name, ecosystem, version } = manifest.three;
const response = await fetch('https://api.osv.dev/v1/query', { method: 'POST', signal: AbortSignal.timeout(15000),
  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ package: { name, ecosystem }, version }) });
if (!response.ok) throw new Error('Vulnerability database request failed: ' + response.status);
const result = await response.json();
const vulnerabilities = (result.vulns || []).map(({ id, summary, aliases }) => ({ id, summary, aliases }));
console.log(JSON.stringify({ checkedAt: new Date().toISOString(), package: name, version, vulnerabilities }, null, 2));
if (vulnerabilities.length) process.exitCode = 1;
