import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { connect } from './cdp-test-helper.mjs';

const base = process.argv[2] || 'http://127.0.0.1:4175/';
const debuggerURL = 'http://127.0.0.1:' + (process.env.TEST_CDP_PORT || '9339');
const browser = await connect((await (await fetch(debuggerURL + '/json/version')).json()).webSocketDebuggerUrl);
const { browserContextId } = await browser.call('Target.createBrowserContext', { disposeOnDetach: true });
const folder = await fs.mkdtemp(resolve(tmpdir(), 'forge-order-check-')); let page;
try {
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank', browserContextId });
  const target = (await (await fetch(debuggerURL + '/json/list')).json()).find(({ id }) => id === targetId); page = await connect(target.webSocketDebuggerUrl);
  const errors = [], bad = [], requests = [], checks = [];
  page.listen(({ method, params }) => {
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map(({ value, description }) => value || description));
    if (method === 'Network.responseReceived' && params.response.status >= 400) bad.push(params.response.url);
    if (method === 'Network.requestWillBeSent') requests.push(params.request.url);
  });
  const ev = async (expression) => { const result = await page.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (result.exceptionDetails) throw Error(JSON.stringify(result.exceptionDetails)); return result.result.value; };
  const delay = (ms) => new Promise((done) => setTimeout(done, ms));
  async function until(expression) { for (let n = 0; n < 150; n++) { try { if (await ev(expression)) return; } catch {} await delay(80); } throw Error('Timed out: ' + expression + ' ' + JSON.stringify({ errors, bad })); }
  const check = async (name, expression) => { assert.ok(await ev(expression), name); checks.push(name); };
  const click = async (selector) => { await ev('document.querySelector(' + JSON.stringify(selector) + ').click()'); };
  const paste = async (text) => { await ev('(()=>{const e=document.getElementById("order-text");e.value=' + JSON.stringify(text) + ';e.dispatchEvent(new Event("input",{bubbles:true}));document.getElementById("verify-form").requestSubmit();})()'); };
  async function upload(file) {
    const { root } = await page.call('DOM.getDocument'); const { nodeId } = await page.call('DOM.querySelector', { nodeId: root.nodeId, selector: '#order-file' });
    await page.call('DOM.setFileInputFiles', { nodeId, files: [file] });
  }
  async function download(action) {
    const previous = new Set(await fs.readdir(folder)); await action();
    for (let n = 0; n < 80; n++) { const name = (await fs.readdir(folder)).find((file) => file.endsWith('.txt') && !previous.has(file)); if (name) return { path: resolve(folder, name), data: await fs.readFile(resolve(folder, name)) }; await delay(100); }
    throw Error('TXT did not download');
  }
  await page.call('Page.enable'); await page.call('Runtime.enable'); await page.call('Network.enable'); await page.call('DOM.enable');
  await page.call('Network.setCacheDisabled', { cacheDisabled: true });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: 'localStorage.setItem("astral-forge.guide.v1","skipped")' });
  await browser.call('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: folder });
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.call('Page.navigate', { url: base }); await until('typeof recipeText==="function" && typeof ForgeOrderVerifier!=="undefined" && document.getElementById("armor-view").dataset.ready==="true"');
  await ev('selectEquipment("sword");toggleChoice("vanilla-sharpness");toggleChoice("cutter");recipe.quantity=2;selectEquipment("helmet");toggleChoice("vanilla-protection");recipe.trim={pattern:"silence",material:"gold"};applyRecipeChange()');
  await until('document.getElementById("armor-view").dataset.ready==="true"');
  const originalText = await ev('recipeText()'); assert.ok(originalText.includes('總額：87,000 維幣'));
  await click('#open-order'); const original = await download(() => click('#export-recipe'));
  assert.equal(original.data.subarray(3).toString('utf8'), originalText); checks.push('actual configurator export passes the new mandatory price check');
  await page.call('Page.navigate', { url: new URL('verify.html', base).href }); await until('typeof ForgeOrderVerifier!=="undefined" && document.getElementById("verify-form")');
  await upload(original.path); await until('document.getElementById("verify-feedback").dataset.status==="valid"');
  await check('real TXT file imports and independently calculates every item', 'document.getElementById("verify-total").textContent==="87,000 維幣" && document.querySelectorAll(".verified-item").length===2 && document.getElementById("verified-items").textContent.includes("Cutter") && document.getElementById("verified-items").textContent.includes("寂靜盔甲紋樣")');
  const changed = originalText.replace('總額：87,000 維幣', '總額：1 維幣'), changedPath = resolve(folder, 'underpriced.txt'); await fs.writeFile(changedPath, '\ufeff' + changed);
  await upload(changedPath); await until('document.getElementById("verify-feedback").dataset.status==="mismatch"');
  await check('lowered total produces a red refusal with the official total and differences', 'document.getElementById("verify-result").dataset.status==="mismatch" && document.getElementById("verify-result-title").textContent.includes("請勿依原檔收單") && document.getElementById("verify-claimed-total").textContent==="1 維幣" && document.getElementById("verify-total").textContent==="87,000 維幣" && !document.getElementById("verify-differences").hidden');
  const corrected = await download(() => click('#download-verified')); assert.equal(corrected.data.subarray(3).toString('utf8'), originalText); checks.push('corrected TXT replaces forged prices with the complete official quote');
  await paste(originalText.replace(/[\d,]+ 維幣/g, '1 維幣')); await check('changing all money fields consistently cannot pass', 'document.getElementById("verify-feedback").dataset.status==="mismatch" && document.getElementById("verify-total").textContent==="87,000 維幣"');
  await paste(originalText.replace('鋒利 V', '鋒利 II')); await check('invalid level clears previous results and disables corrected export', 'document.getElementById("verify-feedback").dataset.status==="invalid" && document.getElementById("verify-result").hidden && document.getElementById("download-verified").disabled && !document.querySelector(".verified-item")');
  await paste(originalText); await ev('document.getElementById("order-text").value+="總額：0 維幣";document.getElementById("order-text").dispatchEvent(new Event("input",{bubbles:true}))');
  await check('editing text immediately invalidates a previously valid result', 'document.getElementById("verify-result").hidden && document.getElementById("download-verified").disabled');
  await paste(originalText.replace('總額：87,000 維幣', '總額：<img data-price-injection src=x onerror=alert(1)>'));
  await check('hostile price strings render only as text', 'document.getElementById("verify-feedback").dataset.status==="mismatch" && !document.querySelector("[data-price-injection]") && document.getElementById("verify-claimed-total").textContent.includes("<img")');
  await ev('(()=>{const input=document.getElementById("order-file"),d=new DataTransfer();d.items.add(new File([' + JSON.stringify(originalText) + '],"race.txt",{type:"text/plain"}));input.files=d.files;input.dispatchEvent(new Event("change"));const text=document.getElementById("order-text");text.value="replacement";text.dispatchEvent(new Event("input"));})()'); await delay(100);
  await check('slow file reads cannot restore stale verification after editing', 'document.getElementById("order-text").value==="replacement" && document.getElementById("verify-result").hidden && document.getElementById("download-verified").disabled');
  for (const [name, bytes] of [['invalid-encoding.txt', Buffer.from([255, 254, 0, 0])], ['wrong-type.html', Buffer.from(originalText)], ['too-large.txt', Buffer.alloc(524289, 120)]]) {
    const path = resolve(folder, name); await fs.writeFile(path, bytes); await upload(path); await until('document.getElementById("verify-feedback").dataset.status==="invalid"');
    await check('rejects bad upload '+name, 'document.getElementById("verify-result").hidden && document.getElementById("download-verified").disabled');
  }
  for (const [width, height] of [[1440,1000],[1024,768],[390,844],[280,568],[844,390]]) {
    await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 1000 }); await paste(changed); await ev('document.fonts.ready.then(()=>true)');
    await check('merchant verification fits viewport '+width, 'document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll(".verify-panel,.verified-item")].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})');
    if ([1440,390].includes(width)) {
      await ev(width===390 ? 'document.getElementById("verify-result").scrollIntoView({block:"start",behavior:"instant"});scrollBy(0,-80)' : 'scrollTo({top:0,behavior:"instant"})');
      const screenshot = await page.call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); await fs.writeFile(resolve(tmpdir(), 'forge-order-verifier-'+width+'.png'), Buffer.from(screenshot.data,'base64'));
    }
  }
  assert.deepEqual(errors, []); assert.deepEqual(bad, []); assert.ok(requests.every((url) => !url.startsWith('http') || new URL(url).origin === new URL(base).origin));
  checks.push('all file handling stays local with no runtime or HTTP errors'); console.log(JSON.stringify({ url: base, checks: checks.length, passed: checks }, null, 2));
} finally {
  page?.close(); await browser.call('Target.disposeBrowserContext', { browserContextId }); browser.close();
  assert.equal(dirname(folder), resolve(tmpdir())); await fs.rm(folder, { recursive: true, force: true });
}
