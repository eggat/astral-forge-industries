'use strict';

(function (createVerifier) {
  if (typeof module === 'object' && module.exports) module.exports = createVerifier;
  else globalThis.ForgeOrderVerifier = createVerifier({ priceList, armorTrims, vanillaEnchantments, enchantmentStats, enchantmentText });
})(function createVerifier(data) {
  const prices = JSON.parse(JSON.stringify(data.priceList));
  const trims = JSON.parse(JSON.stringify(data.armorTrims));
  const roman = ['', 'I', 'II', 'III', 'IV', 'V'];
  const categories = { weapon: '近戰武器', armor: '防具', bow: '遠程武器', tool: '工具', fishing: '釣魚' };
  const types = [
    ['sword', '劍', 'weapon'], ['trident', '三叉戟', 'weapon'], ['mace', '重錘', 'weapon'], ['spear', '矛', 'weapon'],
    ['helmet', '頭盔', 'armor'], ['chestplate', '胸甲', 'armor'], ['leggings', '護腿', 'armor'], ['boots', '靴子', 'armor'],
    ['elytra', '鞘翅', 'armor'], ['shield', '盾牌', 'armor'], ['bow', '弓', 'bow'], ['crossbow', '弩', 'bow'],
    ['pickaxe', '鎬', 'tool'], ['axe', '斧', 'tool'], ['shovel', '鏟', 'tool'], ['hoe', '鋤', 'tool'],
    ['shears', '剪刀', 'tool'], ['fishing-rod', '釣竿', 'fishing'],
  ];
  const equipment = new Map(types.map(([id, name, category]) => [id, { name, category }]));
  const printedItems = new Map();
  for (const [id, { name }] of equipment) {
    const value = prices.equipment[id];
    if (value && typeof value === 'object') {
      for (const material of Object.keys(value)) printedItems.set(prices.materials[material] + name, { item: id, material });
    } else printedItems.set(name, { item: id, material: null });
  }
  const catalog = [
    ...data.vanillaEnchantments.map((entry) => ({ ...entry, collection: 'vanilla' })),
    ...data.enchantmentStats.map((entry) => ({ ...entry, title: data.enchantmentText[entry.id][0], collection: 'excellent' })),
  ].filter((entry) => Object.hasOwn(prices.enchantments, entry.id)).map((entry) => JSON.parse(JSON.stringify(entry)));
  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const printedChoices = new Map();
  const printedTrims = new Map();
  const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  const fail = (message) => { throw new Error(message); };
  function cents(value) {
    if (!['string', 'number'].includes(typeof value)) return null;
    const match = String(value).match(/^(\d{1,30})(?:\.(\d{1,2}))?$/);
    return match ? BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0')) : null;
  }
  function money(value) {
    const fraction = value % 100n;
    return (value / 100n).toLocaleString('zh-TW') + (fraction ? '.' + String(fraction).padStart(2, '0') : '') + ' ' + prices.currency;
  }
  function choicePrice(choice) {
    const value = prices.enchantments[choice.id];
    return cents(record(value) ? (Object.hasOwn(value, choice.level) ? value[choice.level] : null) : value);
  }
  for (const entry of catalog) {
    for (let level = 1; level <= entry.maxLevel; level++) {
      if (choicePrice({ id: entry.id, level }) !== null && (record(prices.enchantments[entry.id]) || level === entry.maxLevel)) {
        printedChoices.set(entry.title + ' ' + roman[level] + '（' + entry.name + '）', { id: entry.id, level });
      }
    }
  }
  for (const pattern of trims.patterns) for (const material of trims.materials) {
    printedTrims.set(pattern.name + ' · ' + material.name, { pattern: pattern.id, material: material.id });
  }
  const drawback = (entry) => entry.name.startsWith('Curse of ') || entry.id === 'kamikadze';
  function calculate(order) {
    if (!record(order) || !Array.isArray(order.items) || !order.items.length || order.items.length > 100) fail('清單需包含 1～100 件不同配置。');
    const name = typeof order.name === 'string' && order.name.trim() ? order.name.trim() : '寰宇星鍛重工裝備清單';
    if (name.length > 60 || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/.test(name)) fail('清單名稱含有不支援的字元。');
    const items = order.items.map((item, index) => {
      const label = '第 ' + (index + 1) + ' 件物品：';
      if (!record(item) || !equipment.has(item.item)) fail(label + '物品不存在。');
      if (!Number.isSafeInteger(item.quantity) || item.quantity <= 0) fail(label + '數量需為正整數。');
      const info = equipment.get(item.item), value = prices.equipment[item.item];
      const equipmentFee = cents(record(value) ? (Object.hasOwn(value, item.material) ? value[item.material] : null) : value);
      if (equipmentFee === null || !record(value) && item.material != null) fail(label + '裝備材質或價格無效。');
      const name = (record(value) ? prices.materials[item.material] : '') + info.name;
      let trim = null, trimText = '', trimFee = 0n;
      if (item.trim != null) {
        if (!trims.armorParts.includes(item.item) || !record(item.trim)) fail(label + '此物品不能使用盔甲紋樣。');
        const pattern = trims.patterns.find(({ id }) => id === item.trim.pattern), material = trims.materials.find(({ id }) => id === item.trim.material);
        if (!pattern || !material) fail(label + '紋樣或紋樣材質不存在。');
        const price = prices.trims?.[pattern.id] ?? prices.trims?.default;
        trimFee = cents(record(price) ? price[material.id] : price);
        if (trimFee === null) fail(label + '模板加工費未列價。');
        trim = { pattern: pattern.id, material: material.id }; trimText = pattern.name + ' · ' + material.name;
      }
      if (!Array.isArray(item.choices) || item.choices.length > catalog.length) fail(label + '附魔清單格式無效。');
      const chosen = new Set(), selected = []; let special = 0;
      const choices = item.choices.map((choice) => {
        const entry = record(choice) && byId.get(choice.id);
        if (!entry || chosen.has(entry.id)) fail(label + '附魔不存在或重複。');
        if (![...entry.primary, ...entry.secondary].includes(item.item)) fail(label + entry.title + '不適用此物品。');
        if (!Number.isInteger(choice.level) || choice.level < 1 || choice.level > entry.maxLevel || choicePrice(choice) === null ||
            !record(prices.enchantments[entry.id]) && choice.level !== entry.maxLevel) fail(label + entry.title + '的等級未列價。');
        if (selected.some((other) => entry.conflicts.includes(other.name) || other.conflicts.includes(entry.name))) fail(label + '包含互斥附魔。');
        chosen.add(entry.id); selected.push(entry); if (entry.collection === 'excellent') special++;
        return { id: entry.id, level: choice.level, title: entry.title, english: entry.name, collection: entry.collection, price: choicePrice(choice) };
      });
      if (special > 5) fail(label + '特殊附魔超過 5 個。');
      const enchantmentFee = choices.reduce((sum, choice) => sum + choice.price, 0n), unit = equipmentFee + trimFee + enchantmentFee;
      return { item: item.item, material: record(value) ? item.material : null, name, category: info.category, quantity: item.quantity,
        choices, trim, trimText, equipmentFee, trimFee, enchantmentFee, unit, subtotal: unit * BigInt(item.quantity) };
    });
    const totals = { equipment: 0n, enchantments: 0n, trims: 0n, total: 0n };
    for (const item of items) {
      const quantity = BigInt(item.quantity); totals.equipment += item.equipmentFee * quantity;
      totals.enchantments += item.enchantmentFee * quantity; totals.trims += item.trimFee * quantity; totals.total += item.subtotal;
    }
    return { name, items, totals };
  }
  function formatCalculated(order) {
    const lines = [order.name, '計價單位：' + prices.currency]; let number = 0;
    for (const [category, title] of Object.entries(categories)) {
      const items = order.items.filter((item) => item.category === category); if (!items.length) continue;
      lines.push('', '【' + title + '】');
      for (const item of items) {
        const base = money(item.equipmentFee);
        lines.push('', ++number + '. ' + item.name + ' × ' + item.quantity, '   裝備單價：' + (prices.suppliedEquipment.includes(item.item) ? '需自行準備（' + base + '）' : base));
        if (item.trim) lines.push('   紋樣模板：' + item.trimText, '   模板加工費：' + money(item.trimFee));
        for (const [collection, title] of [['vanilla', '原版附魔'], ['excellent', '特殊附魔']]) {
          const choices = item.choices.filter((choice) => choice.collection === collection).sort((a, b) => Number(drawback(byId.get(a.id))) - Number(drawback(byId.get(b.id))));
          if (choices.length) lines.push('   ' + title);
          for (const choice of choices) lines.push('   - ' + choice.title + ' ' + roman[choice.level] + '（' + choice.english + '）：' + money(choice.price));
        }
        lines.push('   附魔單價合計：' + money(item.enchantmentFee), '   單件小計：' + money(item.unit), '   數量：' + item.quantity, '   本項小計：' + money(item.subtotal));
      }
      lines.push(title + '小計：' + money(items.reduce((sum, item) => sum + item.subtotal, 0n)));
    }
    lines.push('', '──────────', '裝備費合計：' + money(order.totals.equipment), '附魔費合計：' + money(order.totals.enchantments));
    if (order.items.some((item) => item.trim)) lines.push('模板加工費合計：' + money(order.totals.trims));
    lines.push('總額：' + money(order.totals.total)); return lines.join('\r\n') + '\r\n';
  }
  function normalized(text) {
    if (typeof text !== 'string' || text.length > 512 * 1024) fail('TXT 內容過大或格式無效。');
    text = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
    if (/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/.test(text)) fail('TXT 含有隱藏控制字元，請重新匯出。');
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length > 15000 || lines.some((line) => line.length > 400)) fail('TXT 內容超出可處理範圍。');
    return lines;
  }
  function parse(text) {
    const lines = normalized(text); let cursor = 0, number = 0, previousCategory = -1;
    const take = (prefix) => {
      const line = lines[cursor++]; if (typeof line !== 'string' || !line.startsWith(prefix)) fail('TXT 欄位缺漏或順序錯誤：' + prefix);
      return line.slice(prefix.length);
    };
    const name = lines[cursor++]; if (!name || take('計價單位：') !== prices.currency) fail('TXT 計價單位無效。');
    const items = [], categoryEntries = Object.entries(categories);
    while (lines[cursor]?.startsWith('【')) {
      const categoryIndex = categoryEntries.findIndex(([, title]) => lines[cursor] === '【' + title + '】');
      if (categoryIndex <= previousCategory) fail('TXT 分類重複、順序錯誤或無法辨識。');
      previousCategory = categoryIndex; const [category, title] = categoryEntries[categoryIndex]; cursor++;
      const start = items.length;
      while (/^\d+\. /.test(lines[cursor] || '')) {
        const match = lines[cursor++].match(/^(\d{1,3})\. (.+) × ([1-9]\d{0,15})$/);
        if (!match || Number(match[1]) !== ++number || items.length >= 100) fail('TXT 物品序號或數量無效。');
        const type = printedItems.get(match[2]); if (!type || equipment.get(type.item).category !== category) fail('TXT 物品名稱、材質或分類無法辨識。');
        const item = { ...type, quantity: Number(match[3]), choices: [], trim: null }; take('裝備單價：');
        if (lines[cursor]?.startsWith('紋樣模板：')) {
          const trim = printedTrims.get(take('紋樣模板：')); if (!trim) fail('TXT 紋樣或紋樣材質無法辨識。');
          item.trim = { ...trim }; take('模板加工費：');
        }
        for (const [collection, heading] of [['vanilla', '原版附魔'], ['excellent', '特殊附魔']]) {
          if (lines[cursor] !== heading) continue; cursor++; let count = 0;
          while (lines[cursor]?.startsWith('- ')) {
            const line = lines[cursor++], separator = line.lastIndexOf('：'), choice = printedChoices.get(line.slice(2, separator));
            if (separator < 2 || !choice || byId.get(choice.id).collection !== collection) fail('TXT 附魔名稱、來源或等級無法辨識。');
            item.choices.push({ ...choice }); if (++count > catalog.length) fail('TXT 附魔清單過長。');
          }
          if (!count) fail('TXT 附魔分類沒有內容。');
        }
        take('附魔單價合計：'); take('單件小計：');
        if (take('數量：') !== match[3]) fail('同一物品的兩處數量不一致。');
        take('本項小計：'); items.push(item);
      }
      if (items.length === start) fail('TXT 分類沒有物品。'); take(title + '小計：');
    }
    if (lines[cursor++] !== '──────────') fail('TXT 合計欄位缺漏。');
    take('裝備費合計：'); take('附魔費合計：');
    if (lines[cursor]?.startsWith('模板加工費合計：')) take('模板加工費合計：');
    const claimedTotal = take('總額：'); if (cursor !== lines.length) fail('TXT 含有額外或重複的訂單內容。');
    return { order: { name, items }, lines, claimedTotal };
  }
  function verify(text) {
    try {
      const parsed = parse(text), order = calculate(parsed.order), canonicalText = formatCalculated(order), expected = normalized(canonicalText);
      const differences = []; let differenceCount = 0;
      for (let i = 0; i < Math.max(expected.length, parsed.lines.length); i++) if (expected[i] !== parsed.lines[i]) {
        differenceCount++; if (differences.length < 30) differences.push({ line: i + 1, actual: parsed.lines[i] || '（缺漏）', expected: expected[i] || '（不應有此行）' });
      }
      return { ok: differenceCount === 0, status: differenceCount ? 'mismatch' : 'valid', order, canonicalText, claimedTotal: parsed.claimedTotal, differences, differenceCount };
    } catch (error) { return { ok: false, status: 'invalid', error: error.message }; }
  }
  return Object.freeze({ verify, calculate, format: (order) => formatCalculated(calculate(order)), money, maxTextLength: 512 * 1024 });
});
