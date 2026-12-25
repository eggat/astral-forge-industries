"use strict";

const icons = {
  external: '<path d="M13 5h6v6M19 5l-9 9m8-1v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  search: '<circle cx="10.7" cy="10.7" r="6.2"/><path d="m16 16 4.2 4.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
};

function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
}

const categoryNames = {
  weapon: '近戰武器',
  armor: '防具',
  bow: '遠程武器',
  tool: '工具',
  fishing: '釣魚',
  universal: '通用',
};

const equipmentEntries = Object.entries({
  sword: '劍', trident: '三叉戟', mace: '重錘', spear: '矛',
  helmet: '頭盔', chestplate: '胸甲', leggings: '護腿', boots: '靴子', elytra: '鞘翅', shield: '盾牌',
  bow: '弓', crossbow: '弩',
  pickaxe: '鎬', axe: '斧', shovel: '鏟', hoe: '鋤', shears: '剪刀',
  'fishing-rod': '釣竿',
}).map(([type, name]) => {
  const category = Object.entries({
    weapon: ['sword', 'trident', 'mace', 'spear'],
    armor: ['helmet', 'chestplate', 'leggings', 'boots', 'elytra', 'shield'],
    bow: ['bow', 'crossbow'],
    tool: ['pickaxe', 'axe', 'shovel', 'hoe', 'shears'],
    fishing: ['fishing-rod'],
  }).find(([, items]) => items.includes(type))[0];
  return [type, { name, category }];
});
const equipment = Object.fromEntries(equipmentEntries);
const spritePositions = new Map(equipmentEntries.filter(([type]) => type !== 'spear').map(([type], index) => [
  type, `${(index % 5) * 25}% ${Math.floor(index / 5) * 100 / 3}%`,
]));
const collections = {
  vanilla: { name: '原版附魔', source: 'https://github.com/misode/mcmeta/tree/26.4.1-data/data/minecraft/enchantment' },
  excellent: { name: '特殊附魔', source: 'https://nightexpressdev.com/excellentenchants/enchantments/list/' },
};

const featured = ['thunder', 'dragon-heart', 'veinminer', 'dragonfire-arrows', 'soulbound', 'double-catch', 'vampire', 'flame-walker', 'treefeller'];
const excellentEnchantments = enchantmentStats.map((entry) => {
  const [title, description, aliases = []] = enchantmentText[entry.id];
  return { ...entry, title, description, aliases };
});
const excellentById = new Map(excellentEnchantments.map((entry) => [entry.id, entry]));
const hasDrawback = (entry) => entry.name.startsWith('Curse of ') || entry.id === 'kamikadze';
const catalog = [
  ...vanillaEnchantments.map((entry) => ({ ...entry, collection: 'vanilla' })),
  ...[...featured.map((id) => excellentById.get(id)), ...excellentEnchantments.filter((entry) => !featured.includes(entry.id))]
    .map((entry) => ({ ...entry, collection: 'excellent' })),
].filter((entry) => Object.hasOwn(priceList.enchantments, entry.id)).map((entry) => ({
  ...entry,
  searchText: `${entry.name} ${entry.title} ${entry.description} ${(entry.aliases || []).join(' ')} ${priceList.aliases?.[entry.id] || ''}`.toLowerCase(),
})).sort((a, b) => Number(hasDrawback(a)) - Number(hasDrawback(b)));
const byId = new Map(catalog.map((entry) => [entry.id, entry]));
const byName = new Map(catalog.map((entry) => [entry.name, entry]));
const roman = ['', 'I', 'II', 'III', 'IV', 'V'];
const specialEnchantmentLimit = 5;
const maxOrderItems = 100;
const maxDraftLength = 512 * 1024;
const maxSearchLength = 120;
const storageKey = 'astral-forge.order.v2';
const legacyStorageKey = 'astral-forge.recipe.v1';
const $ = (id) => document.getElementById(id);
const dialog = $('dialog');
const orderDialog = $('builder');
let selectedCollection = 'vanilla';
let toastTimer;
let conflictFeedback;
let dialogHandlers = {};
let storageAvailable = true;

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

document.querySelectorAll('[data-icon]').forEach((node) => {
  node.innerHTML = icon(node.dataset.icon);
});

function fits(entry, item) {
  return entry.primary.includes(item) || entry.secondary.includes(item);
}

function conflictingChoices(entry, choices) {
  return choices.filter(({ id }) => {
    const other = byId.get(id);
    return id !== entry.id && (entry.conflicts.includes(other.name) || other.conflicts.includes(entry.name));
  });
}

function specialCount(item) {
  return item.choices.filter(({ id }) => byId.get(id).collection === 'excellent').length;
}

function emptyRecipe() {
  return { id: null, item: null, quantity: 1, choices: [], trim: null };
}

function newItem(item) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const prices = priceList.equipment[item];
  const material = prices && typeof prices === 'object' ? Object.keys(prices)[0] : null;
  return { id, item, material, quantity: 1, choices: [], trim: null };
}

function readDraft() {
  const draft = { name: '', items: [], activeId: null, previewIds: {}, hiddenArmorParts: [] };
  try {
    const raw = localStorage.getItem(storageKey);
    const serialized = raw || localStorage.getItem(legacyStorageKey) || 'null';
    if (serialized.length > maxDraftLength) return draft;
    const saved = JSON.parse(serialized);
    if (!isRecord(saved)) return draft;
    if (typeof saved.name === 'string') draft.name = saved.name.slice(0, 240)
      .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/g, '').slice(0, 60);
    draft.hiddenArmorParts = armorTrims.armorParts.filter((part) => Array.isArray(saved.hiddenArmorParts) && saved.hiddenArmorParts.includes(part));
    const savedItems = raw ? saved.items : [saved];
    if (!Array.isArray(savedItems)) return draft;
    for (const value of savedItems.slice(0, maxOrderItems)) {
      if (!isRecord(value) || typeof value.item !== 'string' || !Object.hasOwn(equipment, value.item)) continue;
      const item = newItem(value.item);
      if (item.material && typeof value.material === 'string' && Object.hasOwn(priceList.equipment[item.item], value.material)) item.material = value.material;
      if (armorTrims.armorParts.includes(item.item) && isRecord(value.trim) &&
          armorTrims.patterns.some(({ id }) => id === value.trim.pattern)) {
        item.trim = { pattern: value.trim.pattern, material:
          armorTrims.materials.some(({ id }) => id === value.trim.material) ? value.trim.material : 'gold' };
      }
      if (typeof value.id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(value.id) &&
          !draft.items.some((existing) => existing.id === value.id)) item.id = value.id;
      if (Number.isSafeInteger(value.quantity) && value.quantity > 0) item.quantity = value.quantity;
      for (const choice of Array.isArray(value.choices) ? value.choices.slice(0, catalog.length) : []) {
        if (!isRecord(choice) || typeof choice.id !== 'string') continue;
        const entry = byId.get(choice.id);
        if (!entry || !fits(entry, item.item) || conflictingChoices(entry, item.choices).length ||
            item.choices.some(({ id }) => id === entry.id)) continue;
        const level = Number.isInteger(choice.level) ? Math.max(1, Math.min(entry.maxLevel, choice.level)) : 1;
        item.choices.push({ id: entry.id, level });
      }
      draft.items.push(item);
    }
    draft.activeId = draft.items.some(({ id }) => id === saved.activeId) ? saved.activeId : draft.items[0]?.id ?? null;
    for (const part of armorTrims.armorParts) {
      const displayed = draft.items.find((item) => item.item === part && item.id === saved.previewIds?.[part]);
      if (displayed) draft.previewIds[part] = displayed.id;
    }
    const active = draft.items.find(({ id }) => id === draft.activeId);
    if (active && armorTrims.armorParts.includes(active.item)) draft.previewIds[active.item] = active.id;
  } catch {
    storageAvailable = false;
  }
  return draft;
}

const order = readDraft();
let recipe = order.items.find(({ id }) => id === order.activeId) || emptyRecipe();

function saveDraft() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(order));
  } catch {
    storageAvailable = false;
  }
  showStorageStatus();
}

function moneyInCents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const match = String(value).trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  return match ? BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0')) : null;
}

function enchantmentPrice(choice) {
  const value = priceList.enchantments[choice.id];
  return moneyInCents(value && typeof value === 'object' ? value[choice.level] : value);
}

function saleLevels(id) {
  const entry = byId.get(id);
  const prices = priceList.enchantments[id];
  const levels = prices && typeof prices === 'object' ? Object.keys(prices).map(Number)
    .filter((level) => Number.isInteger(level) && level >= 1 && level <= entry.maxLevel && moneyInCents(prices[level]) !== null)
    .sort((a, b) => a - b) : [];
  return levels.length ? levels : [entry.maxLevel];
}

function equipmentPrice(item) {
  const value = priceList.equipment[item.item];
  return moneyInCents(value && typeof value === 'object' ? value[item.material] : value);
}

function itemName(item) {
  return (priceList.materials?.[item.material] || '') + equipment[item.item].name;
}

function equipmentPriceText(item) {
  const price = formatMoney(equipmentPrice(item));
  return priceList.suppliedEquipment?.includes(item.item) ? `需自行準備（${price}）` : price;
}

function trimPrice(item) {
  if (!item.trim) return 0n;
  const value = priceList.trims?.[item.trim.pattern] ?? priceList.trims?.default;
  return moneyInCents(value && typeof value === 'object' ? value[item.trim.material] : value);
}

function trimName(trim) {
  const pattern = armorTrims.patterns.find(({ id }) => id === trim.pattern).name;
  const material = armorTrims.materials.find(({ id }) => id === trim.material).name;
  return `${pattern} · ${material}`;
}

function itemCosts(item) {
  const equipmentFee = equipmentPrice(item);
  const trimFee = trimPrice(item);
  const prices = item.choices.map(enchantmentPrice);
  const enchantmentFee = prices.every((price) => price !== null) ? prices.reduce((sum, price) => sum + price, 0n) : null;
  const unit = equipmentFee !== null && enchantmentFee !== null && trimFee !== null ? equipmentFee + enchantmentFee + trimFee : null;
  const quantity = BigInt(item.quantity);
  return {
    equipmentFee, enchantmentFee, trimFee, unit,
    equipmentTotal: equipmentFee === null ? null : equipmentFee * quantity,
    enchantmentTotal: enchantmentFee === null ? null : enchantmentFee * quantity,
    trimTotal: trimFee === null ? null : trimFee * quantity,
    subtotal: unit === null ? null : unit * quantity,
  };
}

function sumCosts(values) {
  return values.every((value) => value !== null) ? values.reduce((sum, value) => sum + value, 0n) : null;
}

function orderCosts() {
  const costs = order.items.map(itemCosts);
  return {
    equipmentTotal: sumCosts(costs.map((cost) => cost.equipmentTotal)),
    enchantmentTotal: sumCosts(costs.map((cost) => cost.enchantmentTotal)),
    trimTotal: sumCosts(costs.map((cost) => cost.trimTotal)),
    total: sumCosts(costs.map((cost) => cost.subtotal)),
  };
}

function formatMoney(cents) {
  if (cents === null) return '未列價';
  const fraction = cents % 100n;
  const amount = (cents / 100n).toLocaleString('zh-TW') + (fraction ? '.' + String(fraction).padStart(2, '0') : '');
  return amount + ' ' + priceList.currency;
}

function sortedChoices(choices) {
  return [...choices].sort((a, b) => Number(hasDrawback(byId.get(a.id))) - Number(hasDrawback(byId.get(b.id))));
}

function showStorageStatus() {
  const note = $('draft-note');
  note.hidden = storageAvailable;
  note.textContent = storageAvailable ? '' : '目前無法儲存草稿，請匯出配方。';
}

function notify(message) {
  const toast = $('toast');
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3500);
}

function equipmentSprite(item) {
  if (item === 'spear') return '<span class="equipment-sprite spear-sprite" aria-hidden="true"></span>';
  return `<span class="equipment-sprite" data-sprite="${item}" aria-hidden="true"></span>`;
}

function styleEquipmentSprites(container) {
  container.querySelectorAll('[data-sprite]').forEach((node) => {
    const position = spritePositions.get(node.dataset.sprite);
    if (position) node.style.backgroundPosition = position;
  });
}

function renderEquipment() {
  $('equipment-grid').innerHTML = equipmentEntries.map(([item, { name }]) => {
    const added = order.items.some((entry) => entry.item === item);
    return `<button type="button" class="equipment-card" data-select-equipment="${item}"
      aria-pressed="${added}" aria-label="${name}，${added ? '已在清單，點選編輯附魔' : '加入清單並選擇附魔'}"${recipe.item === item ? ' aria-current="true"' : ''}>
      ${equipmentSprite(item)}<span>${name}</span>${added ? `<span class="equipment-added" aria-hidden="true">${icon('check')}</span>` : ''}
    </button>`;
  }).join('');
  styleEquipmentSprites($('equipment-grid'));
}

const bookImage = '<img class="book-sprite" src="assets/starforged-book.png" alt="" width="64" height="64">';

function renderCard(entry) {
  const selected = recipe.choices.find(({ id }) => id === entry.id);
  const added = Boolean(selected);
  const atLimit = entry.collection === 'excellent' && !added && specialCount(recipe) >= specialEnchantmentLimit;
  const displayedLevel = selected?.level ?? entry.maxLevel;
  const price = enchantmentPrice(selected || { id: entry.id, level: entry.maxLevel });
  const curse = entry.name.startsWith('Curse of ');
  return `<article class="enchant-entry" data-source="${entry.collection}">
    <button class="card" type="button" data-enchantment="${entry.id}" aria-pressed="${added}"
      aria-labelledby="name-${entry.id}" aria-describedby="effect-${entry.id}"${atLimit ? ` disabled title="已選滿 ${specialEnchantmentLimit} 個特殊附魔，取消一個即可繼續選"` : ''}>
      <span class="card-heading">
        <span class="book-slot">${bookImage}</span>
        <span class="card-names">
          <span id="name-${entry.id}" class="card-title${curse ? ' curse-title' : ''}">
            ${escapeHTML(entry.title)} <span class="enchant-level" title="等級上限 ${roman[entry.maxLevel]}">${roman[displayedLevel]}</span>
          </span>
          <span class="english-name" lang="en">${escapeHTML(entry.name)}</span>
        </span>
        ${added ? `<span class="selection-mark" aria-hidden="true">${icon('check')}</span>` : ''}
      </span>
      <span id="effect-${entry.id}" class="card-description">${escapeHTML(entry.description)}</span>
      <span class="card-price">${formatMoney(price)}</span>
    </button>
  </article>`;
}

function renderCatalog() {
  clearConflictFeedback();
  const item = recipe.item;
  const search = $('search').value.slice(0, maxSearchLength).trim().toLowerCase();
  const words = search.split(/\s+/).filter(Boolean);
  const description = $('catalog-description');
  description.hidden = !item;
  description.textContent = item ? itemName(recipe) : '';
  $('catalog-search').hidden = !item;
  $('result-count').hidden = !item;
  const count = specialCount(recipe);
  $('special-count').hidden = !item;
  $('special-count').textContent = `${count}/${specialEnchantmentLimit}`;
  $('special-count').classList.toggle('over-limit', count > specialEnchantmentLimit);
  for (const button of $('collections').querySelectorAll('[data-collection]')) {
    button.setAttribute('aria-pressed', String(button.dataset.collection === selectedCollection));
  }
  if (!item) {
    $('card-grid').innerHTML = '<p class="empty-results">選擇裝備後，這裡會顯示適用的附魔。</p>';
    return;
  }
  const results = catalog.filter((entry) => entry.collection === selectedCollection &&
    fits(entry, item) && words.every((word) => entry.searchText.includes(word)));
  $('result-count').textContent = search ? `找到 ${results.length} 種附魔` : `${results.length} 種附魔`;
  $('card-grid').innerHTML = results.length ? results.map(renderCard).join('') :
    '<p class="empty-results">' + (search ? '找不到符合搜尋的附魔。' : '這件裝備沒有此來源的附魔。') + '</p>';
}

function renderSelectedRow(choice, item) {
  const { id, level } = choice;
  const entry = byId.get(id);
  const offeredLevels = saleLevels(id);
  const levels = offeredLevels.includes(level) ? offeredLevels : [level, ...offeredLevels];
  const options = levels.map((value) =>
    `<option value="${value}"${value === level ? ' selected' : ''}${offeredLevels.includes(value) ? '' : ' disabled'}>${roman[value]}${offeredLevels.includes(value) ? '' : '（未提供）'}</option>`
  ).join('');
  return `<div class="selected-row" data-chosen="${id}" data-choice-owner="${item.id}">${bookImage}
    <div class="selected-name"><button type="button" class="text-button" data-details="${id}">${escapeHTML(entry.title)}</button>
      <span class="selected-english" lang="en">${escapeHTML(entry.name)}</span>
      <span data-choice-price="${id}">${formatMoney(enchantmentPrice(choice))}</span>
      <span class="selected-description">${escapeHTML(entry.description)}</span></div>
    <select data-level="${id}" aria-label="${escapeHTML(itemName(item))}的${escapeHTML(entry.title)}等級"${levels.length === 1 ? ' disabled' : ''}>${options}</select>
    <button type="button" class="icon-button" data-remove="${id}" aria-label="移除${escapeHTML(entry.title)}">${icon('close')}</button>
  </div>`;
}

function selectedSections(item) {
  const sections = Object.entries(collections).flatMap(([collection, info]) => {
    const choices = sortedChoices(item.choices.filter(({ id }) => byId.get(id).collection === collection));
    return choices.length ? `<section class="selected-section" data-source="${collection}">
      <h4>${info.name}${collection === 'excellent' ? ` <span class="special-count${choices.length > specialEnchantmentLimit ? ' over-limit' : ''}">${choices.length}/${specialEnchantmentLimit}</span>` : ''}</h4>${choices.map((choice) => renderSelectedRow(choice, item)).join('')}
    </section>` : [];
  });
  return sections.length ? `<div class="selected-list">${sections.join('')}</div>` :
    '<p class="builder-empty">尚未選擇附魔。</p>';
}

function selectedTrim(item) {
  if (!armorTrims.armorParts.includes(item.item)) return '<p class="item-trim">紋樣模板：不適用</p>';
  if (!item.trim) return '<p class="item-trim">紋樣模板：未套用</p>';
  const pattern = armorTrims.patterns.find(({ id }) => id === item.trim.pattern).name;
  const material = armorTrims.materials.find(({ id }) => id === item.trim.material).name;
  return `<div class="item-trim"><strong>紋樣模板：${escapeHTML(pattern)}</strong>
    <span>紋樣材質：${escapeHTML(material)}</span><span>模板加工費：${formatMoney(trimPrice(item))}</span></div>`;
}

function renderBuilder() {
  const container = $('order-items');
  const scrollTop = $('order-scroll').scrollTop;
  const expanded = new Map([...container.querySelectorAll('[data-config-item]')].map((node) => [node.dataset.configItem, node.open]));
  container.innerHTML = order.items.length ? order.items.map((item, index) => {
    const active = item.id === order.activeId;
    const name = escapeHTML(itemName(item));
    const cost = itemCosts(item);
    return `<section class="order-item${active ? ' active' : ''}" data-order-item="${item.id}">
      <div class="order-item-heading">
        <button type="button" class="order-item-select" data-edit-item="${item.id}" aria-label="編輯第${index + 1}件${name}" aria-pressed="${active}">
          ${equipmentSprite(item.item)}<strong>${name}</strong><span class="order-index">#${index + 1}</span>
        </button>
        <button type="button" class="icon-button" data-remove-item="${item.id}" aria-label="移除第${index + 1}件${name}">${icon('close')}</button>
      </div>
      <div class="item-base"><span>裝備單價</span><span data-item-base="${item.id}">${equipmentPriceText(item)}</span></div>
      <details class="item-configuration" data-config-item="${item.id}"${expanded.get(item.id) === false ? '' : ' open'}>
        <summary class="item-summary"><span>附魔與模板</span><span class="item-config-count">${item.choices.length} 項附魔</span>
          <span class="item-summary-action"><span class="summary-expand">展開</span><span class="summary-collapse">收合</span><span class="summary-arrow" aria-hidden="true">▾</span></span>
        </summary>
        <div class="item-body">
          ${selectedTrim(item)}
          ${selectedSections(item)}
          <button type="button" class="text-button duplicate-item" data-duplicate-item="${item.id}">${icon('plus')}新增同款</button>
        </div>
      </details>
      <div class="item-quantity">
        <label for="quantity-${item.id}">數量</label>
        <input id="quantity-${item.id}" data-quantity="${item.id}" type="number" min="1" max="9007199254740991" step="1" required value="${item.quantity}" inputmode="numeric">
        <span data-item-unit="${item.id}">${formatMoney(cost.unit)}／件</span>
      </div>
      <div class="item-subtotal"><span>小計</span><strong data-item-subtotal="${item.id}">${formatMoney(cost.subtotal)}</strong></div>
    </section>`;
  }).join('') : '<p class="builder-empty">選擇裝備加入清單。</p>';
  styleEquipmentSprites(container);
  $('order-scroll').scrollTop = scrollTop;
  $('clear-recipe').hidden = order.items.length === 0;
  $('expand-all-items').disabled = order.items.length === 0;
  $('collapse-all-items').disabled = order.items.length === 0;
  $('order-summary').hidden = order.items.length === 0;
  updateCosts();
  showStorageStatus();
  renderTrimEditor();
}

function previewItems() {
  return armorTrims.armorParts.flatMap((part) => {
    const item = order.items.find((entry) => entry.item === part && entry.id === order.previewIds[part]) ||
      order.items.find((entry) => entry.item === part);
    return item ? [item] : [];
  });
}

function renderTrimEditor() {
  const enabled = armorTrims.armorParts.includes(recipe.item);
  const equipped = previewItems();
  const worn = equipped.filter((item) => !order.hiddenArmorParts.includes(item.item));
  $('armor-parts').innerHTML = armorTrims.armorParts.map((part) => {
    const item = equipped.find((entry) => entry.item === part);
    const visible = Boolean(item) && !order.hiddenArmorParts.includes(part);
    return `<label class="armor-visibility${visible ? ' is-visible' : ''}${!item ? ' is-unavailable' : ''}"${!item ? ` title="請先從上方選擇${equipment[part].name}"` : ''}>
      <input type="checkbox" data-armor-part="${part}" aria-label="在盔甲座顯示${equipment[part].name}" aria-controls="armor-view"${visible ? ' checked' : ''}${!item ? ' disabled' : ''}><span>${equipment[part].name}</span></label>`;
  }).join('');
  $('trim-editor-title').textContent = enabled ? `盔甲紋樣 · ${equipment[recipe.item].name}` : '盔甲紋樣';
  $('trim-fields').disabled = !enabled;
  $('armor-material').innerHTML = enabled ? Object.keys(priceList.equipment[recipe.item]).map((material) =>
    `<option value="${material}"${recipe.material === material ? ' selected' : ''}>${priceList.materials[material]}</option>`
  ).join('') : '<option value="">—</option>';
  $('trim-message').hidden = enabled;
  $('trim-pattern').innerHTML = '<option value="">不套用紋樣</option>' + armorTrims.patterns.map((pattern) =>
    `<option value="${pattern.id}"${recipe.trim?.pattern === pattern.id ? ' selected' : ''}>${pattern.name}</option>`
  ).join('');
  $('trim-materials').innerHTML = armorTrims.materials.map((material) =>
    `<button type="button" class="trim-material" data-trim-material="${material.id}" aria-pressed="${recipe.trim?.material === material.id}"${!recipe.trim ? ' disabled' : ''}>
      <span data-trim-color="${material.id}" aria-hidden="true"></span>${material.name}</button>`
  ).join('');
  $('trim-materials').querySelectorAll('[data-trim-color]').forEach((node) => {
    const color = armorTrims.materials.find(({ id }) => id === node.dataset.trimColor)?.color;
    if (/^#[0-9a-f]{6}$/i.test(color)) node.style.setProperty('--trim-color', color);
  });
  $('trim-price').hidden = !recipe.trim;
  $('trim-price').textContent = recipe.trim ? (trimPrice(recipe) === 0n ? '模板免費（0 維幣）' :
    trimPrice(recipe) === null ? '模板加工費待提供，預覽與選擇已啟用。' : `模板加工費：${formatMoney(trimPrice(recipe))}／件`) : '';
  window.dispatchEvent(new CustomEvent('forge:preview', { detail: { pieces: worn.map((item) => ({
    item: item.item, material: item.material, trim: item.trim ? { ...item.trim } : null,
  })) } }));
}

function updateCosts() {
  const invalidQuantity = Boolean($('order-items').querySelector('input:invalid'));
  const overLimit = order.items.filter((item) => specialCount(item) > specialEnchantmentLimit);
  for (const item of order.items) {
    const cost = itemCosts(item);
    const subtotal = $('order-items').querySelector(`[data-item-subtotal="${item.id}"]`);
    if (subtotal) subtotal.textContent = formatMoney(cost.subtotal);
  }
  const costs = orderCosts();
  $('equipment-total').textContent = formatMoney(costs.equipmentTotal);
  $('enchantment-total').textContent = formatMoney(costs.enchantmentTotal);
  $('trim-total-row').hidden = !order.items.some((item) => item.trim);
  $('trim-total').textContent = formatMoney(costs.trimTotal);
  $('grand-total').textContent = invalidQuantity ? '待填數量' : formatMoney(costs.total);
  $('export-recipe').disabled = !order.items.length || costs.total === null || invalidQuantity || overLimit.length > 0;
  const note = $('price-status');
  note.hidden = !order.items.length || (costs.total !== null && !invalidQuantity && !overLimit.length);
  const unpriced = new Set();
  for (const item of order.items) {
    if (equipmentPrice(item) === null) unpriced.add(itemName(item));
    for (const choice of item.choices) {
      if (enchantmentPrice(choice) === null) unpriced.add(`${byId.get(choice.id).title} ${roman[choice.level]}`);
    }
  }
  if (overLimit.length) {
    note.textContent = `${overLimit.map(itemName).join('、')}超過特殊附魔上限，請減至每件 ${specialEnchantmentLimit} 個後匯出。`;
  } else if (invalidQuantity) {
    note.textContent = '數量請填正整數。';
  } else if (order.items.some((item) => item.trim && trimPrice(item) === null)) {
    note.textContent = '模板加工費待提供，價格確認後即可匯出完整報價。';
  } else {
    note.textContent = `未提供的等級：${[...unpriced].join('、')}。請調整為價目表提供的等級後匯出。`;
  }
  const count = order.items.reduce((sum, item) => sum + BigInt(item.quantity), 0n);
  $('nav-count').textContent = count.toLocaleString('zh-TW');
  $('nav-count').hidden = count === 0n;
}

function applyRecipeChange() {
  saveDraft();
  renderEquipment();
  renderBuilder();
  renderCatalog();
}

const guideStorageKey = 'astral-forge.guide.v1';
const guideSteps = [
  { target: '#equipment-picker', title: '選擇要製作的物品', description: '在上方「選擇裝備」點選武器、裝備或工具，即可加入清單。可以選擇多件物品；再次點選已加入的種類，就能繼續編輯。' },
  { target: '#catalog', title: '點選需要的附魔', description: '先選物品，再到「附魔」切換「原版附魔」或「特殊附魔」，也可用搜尋找名稱。點一下附魔卡片即可加入，再點一下就取消。' },
  { target: '#catalog', title: '每件物品最多 5 個特殊附魔', description: '特殊附魔上限是每件物品 5 個。選滿後，其他未選的特殊附魔會變灰；取消一個後，就能改選其他特殊附魔。原版附魔不計入這 5 個。' },
  { target: '#open-order', title: '匯出 TXT，傳到 Discord', description: '按右上方「裝備清單」，確認物品、附魔、數量及總額後，按「下載 TXT」。接著開啟 Discord，將 TXT 檔上傳到「寰宇星鍛重工」頻道送出。' },
];
let guideStep = 0;
let guidePreviousFocus;

function renderGuideStep() {
  const step = guideSteps[guideStep];
  document.querySelectorAll('.guide-highlight').forEach((node) => node.classList.remove('guide-highlight'));
  const target = document.querySelector(step.target);
  target.classList.add('guide-highlight');
  if (!target.closest('.site-header')) target.scrollIntoView({ block: 'start', behavior: 'instant' });
  $('guide-progress').textContent = `使用引導 · ${guideStep + 1} / ${guideSteps.length}`;
  $('guide-title').textContent = step.title;
  $('guide-description').textContent = step.description;
  $('previous-guide').disabled = guideStep === 0;
  $('next-guide').textContent = guideStep === guideSteps.length - 1 ? '完成引導' : '下一步';
}

function openGuide() {
  guidePreviousFocus = document.activeElement;
  guideStep = 0;
  $('site-guide').hidden = false;
  $('open-guide').setAttribute('aria-expanded', 'true');
  renderGuideStep();
  $('skip-guide').focus({ preventScroll: true });
}

function finishGuide(status) {
  if ($('site-guide').hidden) return;
  $('site-guide').hidden = true;
  $('open-guide').setAttribute('aria-expanded', 'false');
  document.querySelectorAll('.guide-highlight').forEach((node) => node.classList.remove('guide-highlight'));
  try { localStorage.setItem(guideStorageKey, status); } catch { /* The guide still closes when browser storage is unavailable. */ }
  const target = guidePreviousFocus?.isConnected && guidePreviousFocus !== document.body ?
    guidePreviousFocus : $('equipment-grid').querySelector('button');
  target?.focus({ preventScroll: true });
}

function openDialog(title, subtitle, body, handlers = {}) {
  dialog.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">${title}</h2>${subtitle ? `<p>${escapeHTML(subtitle)}</p>` : ''}</div>
    <button type="button" class="icon-button" data-dialog="close" aria-label="關閉" autofocus>${icon('close')}</button></div>
    <div class="dialog-body">${body}</div>`;
  dialogHandlers = handlers;
  if (!dialog.open) dialog.showModal();
  else dialog.querySelector('[autofocus]').focus();
}

function equipmentNames(items) {
  return items.length ? items.map((item) => equipment[item].name).join('、') : '—';
}

function details(id, ownerId = recipe.id) {
  const entry = byId.get(id);
  if (!entry) return;
  const item = order.items.find(({ id }) => id === ownerId);
  if (!item) return;
  const added = item.choices.some((choice) => choice.id === id);
  const conflicts = entry.conflicts.filter((name) => byName.has(name)).map((name) => byName.get(name).title);
  const subtitle = `${entry.name} · ${collections[entry.collection].name} · ${itemName(item)}`;
  openDialog(`${escapeHTML(entry.title)} <span class="enchant-level">${roman[entry.maxLevel]}</span>`, subtitle, `
    <p class="dialog-description">${escapeHTML(entry.description)}</p>
    <dl class="detail-properties">
      ${entry.category ? `<dt>分類</dt><dd>${categoryNames[entry.category]}</dd>` : ''}
      <dt>等級上限</dt><dd>${roman[entry.maxLevel]}</dd>
      <dt>權重</dt><dd>${entry.weight}</dd>
      <dt>適用裝備</dt><dd>${escapeHTML(equipmentNames([...new Set([...entry.primary, ...entry.secondary])]))}</dd>
      <dt>互斥附魔</dt><dd>${conflicts.length ? escapeHTML(conflicts.join('、')) : '—'}</dd>
    </dl>
    <div class="dialog-actions">
      <button type="button" class="button button-primary" data-dialog="toggle">${icon(added ? 'close' : 'plus')}${added ? '從配方移除' : '加入配方'}</button>
    </div>`, { toggle: () => toggleChoice(id, item) });
}

function closeDialog() {
  if (dialog.open) dialog.close();
}

function openOrder() {
  if (orderDialog.open) return;
  updateCosts();
  orderDialog.showModal();
  syncOrderState();
}

function closeOrder() {
  if (orderDialog.open) orderDialog.close();
  syncOrderState();
}

function syncOrderState() {
  document.body.classList.toggle('order-open', orderDialog.open);
  $('open-order').setAttribute('aria-expanded', String(orderDialog.open));
}

function focusChoice(id, ownerId = recipe.id) {
  const section = $('order-items').querySelector(`[data-order-item="${ownerId}"]`);
  const target = orderDialog.open ? (section?.querySelector(`[data-details="${id}"]`) || section?.querySelector('summary')) :
    $('card-grid').querySelector(`[data-enchantment="${id}"]`);
  (target || (orderDialog.open ? $('close-order') : null))?.focus({ preventScroll: true });
}

function addChoice(entry, item = recipe) {
  if (entry.collection === 'excellent' && specialCount(item) >= specialEnchantmentLimit) {
    notify(`每件裝備最多選 ${specialEnchantmentLimit} 個特殊附魔。`);
    return;
  }
  item.choices.push({ id: entry.id, level: saleLevels(entry.id).at(-1) });
  closeDialog();
  applyRecipeChange();
  focusChoice(entry.id, item.id);
}

function removeChoice(id, item = recipe) {
  item.choices = item.choices.filter((choice) => choice.id !== id);
  closeDialog();
  applyRecipeChange();
  focusChoice(id, item.id);
}

function clearConflictFeedback() {
  if (!conflictFeedback) return;
  const { timer, highlighted, previews, animations } = conflictFeedback;
  clearTimeout(timer);
  animations.forEach((animation) => animation.cancel());
  highlighted.forEach((node) => node.classList.remove('is-conflicting'));
  previews.forEach((node) => node.remove());
  $('conflict-status').textContent = '';
  conflictFeedback = null;
}

function isInView(node, scrollArea) {
  if (!node) return false;
  const rect = node.getBoundingClientRect();
  const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
  const clip = scrollArea?.getBoundingClientRect();
  return rect.bottom > Math.max(headerBottom, clip?.top ?? 0) &&
    rect.top < Math.min(window.innerHeight, clip?.bottom ?? window.innerHeight);
}

function showConflictFeedback(entry, conflicts, item = recipe) {
  clearConflictFeedback();
  const card = item.id === recipe.id ? $('card-grid').querySelector(`[data-enchantment="${entry.id}"]`) : null;
  const highlighted = card ? [card] : [];
  const previews = [];
  for (const { id, level } of conflicts) {
    const otherCard = item.id === recipe.id ? $('card-grid').querySelector(`[data-enchantment="${id}"]`) : null;
    const chosenRow = $('order-items').querySelector(`[data-order-item="${item.id}"] [data-chosen="${id}"]`);
    if (isInView(otherCard)) {
      highlighted.push(otherCard);
    } else if (isInView(chosenRow, $('order-scroll'))) {
      highlighted.push(chosenRow);
    } else if (card) {
      const peer = document.createElement('p');
      peer.className = 'conflict-peer';
      peer.setAttribute('aria-hidden', 'true');
      peer.textContent = `${byId.get(id).title} ${roman[level]}`;
      card.parentElement.append(peer);
      previews.push(peer);
      highlighted.push(peer);
    }
  }
  highlighted.forEach((node) => node.classList.add('is-conflicting'));

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const shake = [0, -5, 5, -4, 4, -2, 2, 0].map((distance) => ({
    transform: `translateX(${distance}px)`,
  }));
  const animations = reducedMotion ? [] : highlighted.map((node) => node.animate(shake, { duration: 380 }));
  const names = conflicts.map(({ id }) => byId.get(id).title).join('、');
  $('conflict-status').textContent = `${entry.title}與${names}互斥。`;
  const timer = setTimeout(clearConflictFeedback, 1700);
  conflictFeedback = { timer, highlighted, previews, animations };
}

function toggleChoice(id, item = recipe) {
  const entry = byId.get(id);
  if (!entry || !item.item || !fits(entry, item.item)) return;
  if (item.choices.some((choice) => choice.id === id)) {
    removeChoice(id, item);
    return;
  }

  const conflicts = conflictingChoices(entry, item.choices);
  if (conflicts.length) {
    showConflictFeedback(entry, conflicts, item);
    return;
  }
  addChoice(entry, item);
}

function openEditor() {
  const armor = armorTrims.armorParts.includes(recipe.item);
  const panel = armor ? document.querySelector('.trim-panel') : $('catalog');
  const { top } = panel.getBoundingClientRect();
  const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
  const visibleTop = headerBottom + (matchMedia('(max-width: 900px)').matches ?
    document.querySelector('.preview-panel').getBoundingClientRect().height : 0) + 12;
  (armor ? $('trim-editor-title') : $('catalog-title')).focus({ preventScroll: true });
  if (top < visibleTop || top > window.innerHeight - 80) {
    panel.scrollIntoView({ block: 'start' });
  }
}

function activateItem(id, scrollToCatalog = true) {
  const item = order.items.find((entry) => entry.id === id);
  if (!item) return;
  recipe = item;
  order.activeId = item.id;
  if (armorTrims.armorParts.includes(item.item)) order.previewIds[item.item] = item.id;
  $('search').value = '';
  if (!catalog.some((entry) => entry.collection === selectedCollection && fits(entry, item.item))) {
    selectedCollection = 'vanilla';
  }
  closeDialog();
  applyRecipeChange();
  if (scrollToCatalog) openEditor();
}

function selectEquipment(item) {
  if (!Object.hasOwn(equipment, item)) return;
  const existing = order.items.find((entry) => entry.item === item && entry.id === order.previewIds[item]) ||
    order.items.find((entry) => entry.item === item);
  if (recipe.item === item) {
    openEditor();
    return;
  }
  if (existing) return activateItem(existing.id);
  if (order.items.length >= maxOrderItems) return notify(`清單最多可加入 ${maxOrderItems} 件不同配置，同款物品請調整數量。`);
  const added = newItem(item);
  order.items.push(added);
  activateItem(added.id);
}

function removeItem(id) {
  const index = order.items.findIndex((item) => item.id === id);
  if (index === -1) return;
  order.items.splice(index, 1);
  for (const part of armorTrims.armorParts) {
    if (order.previewIds[part] === id) delete order.previewIds[part];
  }
  if (order.activeId === id) {
    recipe = order.items[Math.min(index, order.items.length - 1)] || emptyRecipe();
    order.activeId = recipe.id;
    if (armorTrims.armorParts.includes(recipe.item)) order.previewIds[recipe.item] = recipe.id;
    $('search').value = '';
  }
  closeDialog();
  applyRecipeChange();
}

function recipeText() {
  const lines = [order.name.trim() || '寰宇星鍛重工裝備清單', `計價單位：${priceList.currency}`];
  let number = 0;
  for (const category of ['weapon', 'armor', 'bow', 'tool', 'fishing']) {
    const items = order.items.filter((item) => equipment[item.item].category === category);
    if (!items.length) continue;
    lines.push('', `【${categoryNames[category]}】`);
    for (const item of items) {
      const cost = itemCosts(item);
      lines.push('', `${++number}. ${itemName(item)} × ${item.quantity}`,
        `   裝備單價：${equipmentPriceText(item)}`);
      if (item.trim) lines.push(`   紋樣模板：${trimName(item.trim)}`, `   模板加工費：${formatMoney(cost.trimFee)}`);
      for (const [collection, info] of Object.entries(collections)) {
        const choices = sortedChoices(item.choices.filter(({ id }) => byId.get(id).collection === collection));
        if (!choices.length) continue;
        lines.push(`   ${info.name}`);
        for (const choice of choices) {
          const entry = byId.get(choice.id);
          const reference = `（${entry.name}）`;
          lines.push(`   - ${entry.title} ${roman[choice.level]}${reference}：${formatMoney(enchantmentPrice(choice))}`);
        }
      }
      lines.push(`   附魔單價合計：${formatMoney(cost.enchantmentFee)}`,
        `   單件小計：${formatMoney(cost.unit)}`,
        `   數量：${item.quantity}`,
        `   本項小計：${formatMoney(cost.subtotal)}`);
    }
    lines.push(`${categoryNames[category]}小計：${formatMoney(sumCosts(items.map((item) => itemCosts(item).subtotal)))}`);
  }
  const costs = orderCosts();
  lines.push('', '──────────',
    `裝備費合計：${formatMoney(costs.equipmentTotal)}`,
    `附魔費合計：${formatMoney(costs.enchantmentTotal)}`,
    ...(order.items.some((item) => item.trim) ? [`模板加工費合計：${formatMoney(costs.trimTotal)}`] : []),
    `總額：${formatMoney(costs.total)}`);
  return lines.join('\r\n') + '\r\n';
}

function downloadRecipe() {
  if (!order.items.length || orderCosts().total === null || $('order-items').querySelector('input:invalid') ||
      order.items.some((item) => specialCount(item) > specialEnchantmentLimit)) return;
  const text = recipeText();
  if (typeof ForgeOrderVerifier === 'undefined' || !ForgeOrderVerifier.verify(text).ok) {
    notify('清單未通過驗價，請重新確認配置或重新整理後再試。');
    return;
  }
  const file = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = '寰宇星鍛重工-裝備清單.txt';
  (orderDialog.open ? orderDialog : document.body).append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  notify('TXT 配方已產生。');
}

$('equipment-grid').addEventListener('click', (event) => {
  const button = event.target.closest('[data-select-equipment]');
  if (button) selectEquipment(button.dataset.selectEquipment);
});

$('search').addEventListener('input', renderCatalog);
$('collections').addEventListener('click', (event) => {
  const button = event.target.closest('[data-collection]');
  if (!button) return;
  selectedCollection = button.dataset.collection;
  renderCatalog();
});

$('card-grid').addEventListener('click', (event) => {
  const card = event.target.closest('[data-enchantment]');
  if (card) toggleChoice(card.dataset.enchantment);
});

$('order-items').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.editItem) {
    closeOrder();
    activateItem(button.dataset.editItem);
  }
  if (button.dataset.removeItem) removeItem(button.dataset.removeItem);
  if (button.dataset.duplicateItem) {
    const original = order.items.find(({ id }) => id === button.dataset.duplicateItem);
    if (!original) return;
    if (order.items.length >= maxOrderItems) return notify(`清單最多可加入 ${maxOrderItems} 件不同配置，同款物品請調整數量。`);
    closeOrder();
    const copy = newItem(original.item);
    copy.material = original.material;
    copy.trim = original.trim ? { ...original.trim } : null;
    copy.choices = original.choices.map((choice) => ({ ...choice }));
    order.items.push(copy);
    activateItem(copy.id);
  }
  const ownerId = button.closest('[data-choice-owner]')?.dataset.choiceOwner;
  const owner = order.items.find(({ id }) => id === ownerId);
  if (button.dataset.details && owner) details(button.dataset.details, owner.id);
  if (button.dataset.remove && owner) removeChoice(button.dataset.remove, owner);
});

$('order-items').addEventListener('input', (event) => {
  const input = event.target;
  if (!input.dataset.quantity) return;
  const item = order.items.find(({ id }) => id === input.dataset.quantity);
  if (!item) return;
  const quantity = Number(input.value);
  const valid = Number.isSafeInteger(quantity) && quantity > 0;
  input.setCustomValidity(valid ? '' : '數量請填正整數');
  if (valid) {
    item.quantity = quantity;
    saveDraft();
  }
  updateCosts();
});

$('order-items').addEventListener('change', (event) => {
  const ownerId = event.target.closest('[data-choice-owner]')?.dataset.choiceOwner;
  const item = order.items.find(({ id }) => id === ownerId);
  const choice = item?.choices.find(({ id }) => id === event.target.dataset.level);
  if (!choice) return;
  const level = Number(event.target.value);
  if (!saleLevels(choice.id).includes(level)) {
    event.target.value = String(choice.level);
    return;
  }
  choice.level = level;
  applyRecipeChange();
  const select = $('order-items').querySelector(`[data-order-item="${item.id}"] [data-level="${choice.id}"]`);
  if (select && !select.disabled) select.focus({ preventScroll: true });
  else focusChoice(choice.id, item.id);
});

$('export-recipe').addEventListener('click', downloadRecipe);
$('open-guide').addEventListener('click', openGuide);
$('skip-guide').addEventListener('click', () => finishGuide('skipped'));
$('previous-guide').addEventListener('click', () => {
  if (guideStep > 0) {
    guideStep--;
    renderGuideStep();
    if (guideStep === 0) $('next-guide').focus({ preventScroll: true });
  }
});
$('next-guide').addEventListener('click', () => {
  if (guideStep === guideSteps.length - 1) finishGuide('completed');
  else {
    guideStep++;
    renderGuideStep();
  }
});
$('open-order').addEventListener('click', openOrder);
$('close-order').addEventListener('click', closeOrder);
function setAllItemsExpanded(expanded) {
  $('order-items').querySelectorAll('[data-config-item]').forEach((item) => { item.open = expanded; });
}
$('expand-all-items').addEventListener('click', () => setAllItemsExpanded(true));
$('collapse-all-items').addEventListener('click', () => setAllItemsExpanded(false));
orderDialog.addEventListener('close', syncOrderState);
orderDialog.addEventListener('click', (event) => {
  if (event.target !== orderDialog) return;
  const rect = orderDialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeOrder();
});
$('armor-parts').addEventListener('change', (event) => {
  const input = event.target;
  const part = input.dataset.armorPart;
  if (!part || !previewItems().some((item) => item.item === part)) return;
  order.hiddenArmorParts = order.hiddenArmorParts.filter((entry) => entry !== part);
  if (!input.checked) order.hiddenArmorParts.push(part);
  saveDraft();
  renderTrimEditor();
  $('armor-parts').querySelector(`[data-armor-part="${part}"]`)?.focus({ preventScroll: true });
});
$('armor-material').addEventListener('change', (event) => {
  if (!armorTrims.armorParts.includes(recipe.item) ||
      !Object.hasOwn(priceList.equipment[recipe.item], event.target.value)) return;
  recipe.material = event.target.value;
  applyRecipeChange();
});
$('trim-pattern').addEventListener('change', (event) => {
  if (!armorTrims.armorParts.includes(recipe.item)) return;
  if (event.target.value && !armorTrims.patterns.some(({ id }) => id === event.target.value)) return;
  recipe.trim = event.target.value ? { pattern: event.target.value, material: recipe.trim?.material || 'gold' } : null;
  applyRecipeChange();
});
$('trim-materials').addEventListener('click', (event) => {
  const button = event.target.closest('[data-trim-material]');
  if (!button || !recipe.trim || !armorTrims.materials.some(({ id }) => id === button.dataset.trimMaterial)) return;
  recipe.trim.material = button.dataset.trimMaterial;
  applyRecipeChange();
  $('trim-materials').querySelector(`[data-trim-material="${recipe.trim.material}"]`)?.focus({ preventScroll: true });
});
window.addEventListener('forge:preview-ready', renderTrimEditor);
$('clear-recipe').addEventListener('click', () => {
  order.items = [];
  order.activeId = null;
  order.previewIds = {};
  order.hiddenArmorParts = [];
  recipe = emptyRecipe();
  $('search').value = '';
  closeDialog();
  applyRecipeChange();
  (orderDialog.open ? $('close-order') : $('equipment-grid').querySelector('button')).focus({ preventScroll: true });
  notify('已清空裝備清單。');
});

dialog.addEventListener('click', (event) => {
  const action = event.target.closest('[data-dialog]')?.dataset.dialog;
  if (action === 'close' || event.target === dialog) closeDialog();
  else if (Object.hasOwn(dialogHandlers, action)) dialogHandlers[action]();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !$('site-guide').hidden && !dialog.open && !orderDialog.open) {
    finishGuide('skipped');
    return;
  }
  if (event.key === '/' && recipe.item && !dialog.open && !orderDialog.open && !event.target.matches('input, select, textarea, [contenteditable]')) {
    event.preventDefault();
    $('search').focus();
  }
});

new ResizeObserver(([entry]) => {
  document.documentElement.style.setProperty('--preview-height', `${Math.ceil(entry.target.getBoundingClientRect().height)}px`);
}).observe(document.querySelector('.preview-panel'));

document.addEventListener('focusin', ({ target }) => {
  if (!matchMedia('(max-width: 900px)').matches || !target.matches('button, input, select') ||
      !target.closest('.trim-panel, .catalog')) return;
  const preview = document.querySelector('.preview-panel').getBoundingClientRect();
  const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
  const control = target.getBoundingClientRect();
  if (preview.top <= headerBottom + 1 && control.top < preview.bottom + 8) {
    window.scrollBy({ top: control.top - preview.bottom - 12, behavior: 'instant' });
  }
});

renderEquipment();
renderBuilder();
renderCatalog();
let guideDismissed = false;
try { guideDismissed = ['skipped', 'completed'].includes(localStorage.getItem(guideStorageKey)); } catch { /* Browsing remains available without persistent storage. */ }
if (!guideDismissed) openGuide();
