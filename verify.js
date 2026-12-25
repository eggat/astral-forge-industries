'use strict';

(() => {
  const get = (id) => document.getElementById(id), service = ForgeOrderVerifier;
  const feedback = get('verify-feedback'), input = get('order-text');
  let canonicalText = '', revision = 0;
  function node(tag, text, className = '') {
    const element = document.createElement(tag); element.textContent = text;
    if (className) element.className = className; return element;
  }
  function clearResult() {
    revision++; canonicalText = ''; get('download-verified').disabled = true;
    get('verify-result').hidden = true; get('verified-items').replaceChildren();
    feedback.dataset.status = ''; feedback.textContent = '內容已變更，請重新核算。';
  }
  function showItems(items) {
    const fragment = document.createDocumentFragment();
    for (const [index, item] of items.entries()) {
      const detail = document.createElement('details'); detail.open = true; detail.className = 'verified-item';
      detail.append(node('summary', (index + 1) + '. ' + item.name + ' × ' + item.quantity));
      const supplied = priceList.suppliedEquipment.includes(item.item);
      detail.append(node('p', '裝備單價：' + (supplied ? '需自行準備（' + service.money(item.equipmentFee) + '）' : service.money(item.equipmentFee))));
      detail.append(node('p', '紋樣模板：' + (item.trimText || (armorTrims.armorParts.includes(item.item) ? '未套用' : '不適用'))));
      if (item.trim) detail.append(node('p', '模板加工費：' + service.money(item.trimFee)));
      for (const [collection, title] of [['vanilla', '原版附魔'], ['excellent', '特殊附魔']]) {
        const choices = item.choices.filter((choice) => choice.collection === collection); if (!choices.length) continue;
        detail.append(node('h4', title + (collection === 'excellent' ? ' ' + choices.length + '/5' : '')));
        const list = document.createElement('ul');
        for (const choice of choices) list.append(node('li', choice.title + ' ' + ['', 'I', 'II', 'III', 'IV', 'V'][choice.level] + '（' + choice.english + '）：' + service.money(choice.price)));
        detail.append(list);
      }
      if (!item.choices.length) detail.append(node('p', '尚未選擇附魔。'));
      detail.append(node('p', '附魔單價合計：' + service.money(item.enchantmentFee)), node('p', '單件小計：' + service.money(item.unit)), node('p', '本項小計：' + service.money(item.subtotal), 'verified-subtotal'));
      fragment.append(detail);
    }
    get('verified-items').replaceChildren(fragment);
  }
  function verify() {
    clearResult(); const result = service.verify(input.value); feedback.dataset.status = result.status;
    if (result.status === 'invalid') { feedback.textContent = '無法收單：' + result.error; return; }
    canonicalText = result.canonicalText; get('download-verified').disabled = false;
    get('verify-result').hidden = false; get('verify-result').dataset.status = result.status;
    get('verify-result-title').textContent = result.ok ? '金額一致' : '金額不符，請勿依原檔收單';
    feedback.textContent = result.ok ? '品項、附魔、等級、數量與每一個金額欄位都符合目前價目表。' : '清單金額與目前價目表不符，可能經過修改或使用舊價。請以下方重新核算的金額為準。';
    get('verify-result-note').textContent = '請核對下方實際物品與附魔內容，再依官方重新核算總額收單。';
    get('verify-claimed-total').textContent = result.claimedTotal;
    for (const [id, key] of [['verify-total', 'total'], ['verify-equipment', 'equipment'], ['verify-enchantments', 'enchantments'], ['verify-trims', 'trims']]) get(id).textContent = service.money(result.order.totals[key]);
    get('verify-differences').hidden = result.ok;
    const differences = document.createDocumentFragment();
    for (const difference of result.differences) {
      const item = node('li', '第 ' + difference.line + ' 行');
      item.append(node('span', '原檔：' + difference.actual.slice(0, 220)), node('span', '應為：' + difference.expected.slice(0, 220))); differences.append(item);
    }
    if (result.differenceCount > result.differences.length) differences.append(node('li', '共有 ' + result.differenceCount + ' 處不一致，僅列出前 30 處。'));
    get('verify-difference-list').replaceChildren(differences); showItems(result.order.items);
  }
  get('verify-form').addEventListener('submit', (event) => { event.preventDefault(); verify(); });
  input.addEventListener('input', () => {
    get('order-file').value = '';
    get('verify-file-name').textContent = '目前使用貼上的內容；檔案不會上傳。';
    clearResult();
  });
  get('order-file').addEventListener('change', async (event) => {
    clearResult(); input.value = ''; const file = event.target.files?.[0], current = revision;
    if (!file) return; feedback.textContent = '正在讀取 TXT…'; get('verify-file-name').textContent = file.name.slice(0, 180);
    try {
      if (!/\.txt$/i.test(file.name) || file.size > service.maxTextLength) throw new Error('Invalid file');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (current !== revision) return; input.value = text; verify();
    } catch {
      if (current !== revision) return; feedback.dataset.status = 'invalid'; feedback.textContent = '無法讀取檔案，請選擇 512 KB 以內、UTF-8 編碼的 TXT。';
    }
  });
  get('download-verified').addEventListener('click', () => {
    if (!canonicalText) return;
    const url = URL.createObjectURL(new Blob(['\uFEFF', canonicalText], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = '寰宇星鍛重工-重新核價.txt';
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
})();
