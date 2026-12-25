import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import createVerifier from '../order-verifier.js';

const files = ['prices.js', 'trim-data.js', 'vanilla-enchantments.js', 'enchantment-stats.js', 'enchantment-text.js'];
const dataSource = (await Promise.all(files.map((file) => readFile(new URL('../' + file, import.meta.url), 'utf8')))).join('\n');
const context = vm.createContext({ crypto: webcrypto, document: { querySelectorAll: () => [], getElementById: () => ({}) } });
vm.runInContext(dataSource, context);
const data = JSON.parse(vm.runInContext('JSON.stringify({priceList,armorTrims,vanillaEnchantments,enchantmentStats,enchantmentText})', context));
const service = createVerifier(data);
const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
vm.runInContext(app.slice(0, app.indexOf('const order = readDraft();')) + '\nlet order;\n' +
  app.slice(app.indexOf('function moneyInCents('), app.indexOf('function showStorageStatus(')) + '\n' +
  app.slice(app.indexOf('function recipeText('), app.indexOf('function downloadRecipe(')), context);
function applicationText(order) { context.fixture = { name: '', ...order }; return vm.runInContext('order=fixture;recipeText()', context); }
const fixture = { name: '測試訂單', items: [
  { item: 'sword', material: null, quantity: 2, trim: null, choices: [{ id: 'vanilla-sharpness', level: 5 }, { id: 'cutter', level: 3 }] },
  { item: 'helmet', material: 'diamond', quantity: 1, trim: { pattern: 'silence', material: 'gold' }, choices: [{ id: 'vanilla-protection', level: 4 }] },
] };
const original = applicationText(fixture);
test('existing TXT format is accepted and independently recalculated', () => {
  const result = service.verify(original); assert.equal(result.status, 'valid');
  assert.equal(result.order.totals.total, 8700000n); assert.equal(result.canonicalText, original);
  assert.equal(result.order.items[0].subtotal, 8560000n); assert.equal(result.order.items[1].subtotal, 140000n);
});
test('all equipment, materials and every priced enchantment agree with actual application exports', () => {
  const equipment = vm.runInContext('equipmentEntries.map(([id])=>id)', context);
  const catalog = vm.runInContext('catalog.map(e=>({id:e.id,maxLevel:e.maxLevel,primary:e.primary,secondary:e.secondary}))', context);
  const orders = [];
  for (const item of equipment) {
    const value = data.priceList.equipment[item], materials = value && typeof value === 'object' ? Object.keys(value) : [null];
    for (const material of materials) orders.push({ items: [{ item, material, quantity: 3, trim: null, choices: [] }] });
  }
  for (const entry of catalog) {
    const item = [...entry.primary, ...entry.secondary].find((id) => equipment.includes(id));
    const value = data.priceList.equipment[item], material = value && typeof value === 'object' ? Object.keys(value)[0] : null;
    for (const level of Object.keys(data.priceList.enchantments[entry.id]).map(Number)) orders.push({ items: [{ item, material, quantity: 2, trim: null, choices: [{ id: entry.id, level }] }] });
  }
  for (const order of orders) { const actual = applicationText({ name: '', ...order }); assert.equal(service.verify(actual).status, 'valid', actual); assert.equal(service.format(order), actual); }
});
test('every armor trim and material is recalculated as free', () => {
  for (const pattern of data.armorTrims.patterns) for (const material of data.armorTrims.materials) {
    const order = { items: [{ item: 'boots', material: 'netherite', quantity: 2, choices: [], trim: { pattern: pattern.id, material: material.id } }] };
    const result = service.verify(applicationText(order)); assert.equal(result.ok, true); assert.equal(result.order.totals.trims, 0n);
  }
});
test('lowered grand total is rejected with the official total retained', () => {
  const result = service.verify(original.replace('總額：87,000 維幣', '總額：1 維幣'));
  assert.equal(result.status, 'mismatch'); assert.equal(result.order.totals.total, 8700000n); assert.equal(result.claimedTotal, '1 維幣');
});
test('each equipment, enchantment, unit, category and subtotal price is checked individually', () => {
  const lines = original.split('\r\n'); let changes = 0;
  for (let i = 0; i < lines.length; i++) if (/：.*維幣/.test(lines[i]) && !lines[i].includes('計價單位')) {
    const modified = [...lines]; modified[i] = lines[i].replace(/[\d,]+(?:\.\d{1,2})? 維幣/g, '1 維幣');
    assert.equal(service.verify(modified.join('\r\n')).status, 'mismatch', modified[i]); changes++;
  }
  assert.ok(changes >= 15);
});
test('lowering all prices consistently still fails independent official calculation', () => {
  const result = service.verify(original.replace(/[\d,]+(?:\.\d{1,2})? 維幣/g, '1 維幣'));
  assert.equal(result.status, 'mismatch'); assert.equal(result.canonicalText, original);
});
test('inconsistent quantities are rejected, and reduced quantity cannot keep old subtotals', () => {
  assert.equal(service.verify(original.replace('數量：2', '數量：1')).status, 'invalid');
  assert.equal(service.verify(original.replace(' × 2', ' × 1').replace('數量：2', '數量：1')).status, 'mismatch');
});
test('legitimately different orders are validated as their actual contents', () => {
  const changed = structuredClone(fixture); changed.items[0].quantity = 1;
  const result = service.verify(applicationText(changed)); assert.equal(result.status, 'valid'); assert.equal(result.order.items[0].quantity, 1); assert.equal(result.order.totals.total, 4420000n);
});
test('duplicate totals, fake verification notes, JSON payloads and discounts are rejected', () => {
  for (const extra of ['總額：1 維幣', '已驗證：true', '{"total":1}', '折扣：-86,999 維幣']) assert.equal(service.verify(original + extra).status, 'invalid');
});
test('unknown names, English references, unsupported levels and currencies are rejected', () => {
  for (const text of [original.replace('鋒利 V', '鋒利 II'), original.replace('Sharpness', 'Fake'), original.replace('鑽石頭盔', '未知頭盔'), original.replace('計價單位：維幣', '計價單位：點數')]) assert.equal(service.verify(text).status, 'invalid');
});
test('duplicate, incompatible and conflicting enchantments are rejected', () => {
  const sharpness = '   - 鋒利 V（Sharpness）：1,000 維幣\r\n';
  assert.equal(service.verify(original.replace(sharpness, sharpness + sharpness)).status, 'invalid');
  const sword = { items: [{ item: 'sword', material: null, quantity: 1, trim: null, choices: [] }] };
  for (const lines of [sharpness + '   - 不死剋星 V（Smite）：1,000 維幣\r\n', '   - 保護 IV（Protection）：1,000 維幣\r\n']) {
    const text = applicationText(sword).replace('   附魔單價合計：', '   原版附魔\r\n' + lines + '   附魔單價合計：'); assert.equal(service.verify(text).status, 'invalid');
  }
});
test('six special enchantments cannot be accepted even when written into the file', () => {
  const candidates = data.enchantmentStats.filter((e) => Object.hasOwn(data.priceList.enchantments, e.id) && [...e.primary, ...e.secondary].includes('sword'));
  const chosen = []; for (const entry of candidates) if (!chosen.some((other) => entry.conflicts.includes(other.name) || other.conflicts.includes(entry.name))) { chosen.push(entry); if (chosen.length === 6) break; }
  assert.equal(chosen.length, 6);
  const lines = chosen.map((e) => '   - ' + data.enchantmentText[e.id][0] + ' ' + ['', 'I', 'II', 'III', 'IV', 'V'][Number(Object.keys(data.priceList.enchantments[e.id])[0])] + '（' + e.name + '）：1 維幣').join('\r\n');
  const text = applicationText({ items: [{ item: 'sword', material: null, quantity: 1, trim: null, choices: [] }] }).replace('   附魔單價合計：', '   特殊附魔\r\n' + lines + '\r\n   附魔單價合計：');
  const result = service.verify(text); assert.equal(result.status, 'invalid'); assert.ok(result.error.includes('5'));
});
test('BOM, LF and outside indentation are supported without ignoring content', () => {
  assert.equal(service.verify('\ufeff' + original).ok, true); assert.equal(service.verify(original.replace(/\r\n/g, '\n')).ok, true);
  assert.equal(service.verify(original.split('\r\n').map((line) => '  ' + line).join('\n')).ok, true);
});
test('hidden controls, direction overrides, oversized text and unsafe quantities are rejected', () => {
  for (const text of [original + '\u202e', original + '\u0000', original + '\u200b', 'x'.repeat(524289), original.replace(' × 2', ' × 9007199254740992').replace('數量：2', '數量：9007199254740992')]) assert.equal(service.verify(text).status, 'invalid');
});
test('maximum safe quantity uses exact integer arithmetic', () => {
  const order = { items: [{ item: 'sword', material: null, quantity: Number.MAX_SAFE_INTEGER, trim: null, choices: [] }] };
  const result = service.verify(service.format(order)); assert.equal(result.ok, true); assert.equal(result.order.totals.total, 180000n * BigInt(Number.MAX_SAFE_INTEGER));
});
test('HTML-like price text is a mismatch, never a trusted amount', () => {
  const result = service.verify(original.replace('總額：87,000 維幣', '總額：<img src=x onerror=alert(1)>'));
  assert.equal(result.status, 'mismatch'); assert.equal(result.order.totals.total, 8700000n);
});
