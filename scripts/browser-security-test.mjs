import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';

const base = process.argv[2] || 'http://127.0.0.1:4174/';
const debuggerURL = 'http://127.0.0.1:' + (process.env.TEST_CDP_PORT || '9339');
async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done, reject) => { socket.addEventListener('open', done, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0; const pending = new Map(), listeners = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const job = pending.get(message.id); pending.delete(message.id); message.error ? job.reject(message.error) : job.resolve(message.result); }
    else for (const listener of listeners) listener(message);
  });
  return { call: (method, params = {}) => new Promise((resolveResult, reject) => {
    const current = ++id; pending.set(current, { resolve: resolveResult, reject }); socket.send(JSON.stringify({ id: current, method, params }));
  }), listen: (listener) => listeners.push(listener), close: () => socket.close() };
}
const browser = await connect((await (await fetch(debuggerURL + '/json/version')).json()).webSocketDebuggerUrl);
const { browserContextId } = await browser.call('Target.createBrowserContext', { disposeOnDetach: true });
let page, downloadDirectory;
try {
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank', browserContextId });
  const target = (await (await fetch(debuggerURL + '/json/list')).json()).find(({ id }) => id === targetId);
  page = await connect(target.webSocketDebuggerUrl);
  const requests = [], httpErrors = [], consoleErrors = [], exceptions = [], checks = [];
  page.listen(({ method, params }) => {
    if (method === 'Network.requestWillBeSent') requests.push(params.request.url);
    if (method === 'Network.responseReceived' && params.response.status >= 400) httpErrors.push(params.response.url);
    if (method === 'Runtime.exceptionThrown') exceptions.push(params.exceptionDetails);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') consoleErrors.push(params.args.map(({ value, description }) => value || description));
  });
  const ev = async (expression) => {
    const result = await page.call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const delay = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
  async function ready() {
    for (let n = 0; n < 150; n++) {
      try { if (await ev('typeof recipeText === "function" && document.getElementById("armor-view")?.dataset.ready === "true"')) return; } catch {}
      await delay(100);
    }
    throw new Error('Application did not become ready: ' + JSON.stringify({ exceptions, consoleErrors, httpErrors }));
  }
  const check = async (name, expression) => { assert.ok(await ev(expression), name); checks.push(name); };
  const click = async (selector) => { await ev('document.querySelector(' + JSON.stringify(selector) + ').click()'); await ready(); };
  await page.call('Page.enable'); await page.call('Runtime.enable'); await page.call('Network.enable');
  await page.call('Network.setCacheDisabled', { cacheDisabled: true });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__cspEvents=[];document.addEventListener("securitypolicyviolation",e=>window.__cspEvents.push({directive:e.effectiveDirective,blocked:e.blockedURI}));localStorage.setItem("astral-forge.guide.v1","skipped");' });
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.call('Page.navigate', { url: base }); await ready(); await ev('document.fonts.ready.then(()=>true)');
  await check('CSP and SRI are present in the delivered page', '!!document.querySelector(\'meta[http-equiv="Content-Security-Policy"]\') && [...document.querySelectorAll("script[src],link[rel=stylesheet]")].every(e=>e.integrity.startsWith("sha384-"))');
  await check('sprites and trim colors work under strict style policy', 'getComputedStyle(document.querySelector("[data-sprite=helmet]")).backgroundPosition!=="0% 0%" && getComputedStyle(document.querySelector("[data-trim-color=gold]")).getPropertyValue("--trim-color").trim()===armorTrims.materials.find(m=>m.id==="gold").color');
  await check('normal rendering has no CSP violations', 'window.__cspEvents.length===0');
  await ev('["helmet","chestplate","leggings","boots"].forEach((part,i)=>{selectEquipment(part);recipe.trim={pattern:["silence","tide","vex","spire"][i],material:["gold","emerald","amethyst","diamond"][i]};toggleChoice("vanilla-protection");});selectEquipment("sword");toggleChoice("cutter");applyRecipeChange()');
  await ready(); await ev('document.fonts.ready.then(()=>true)');
  await check('four-piece 3D preview renders with valid trims', 'document.querySelector("#armor-view canvas").dataset.parts.split(",").length===4');
  const selection = await ev('document.querySelector("#armor-view canvas").dataset.selection'), count = requests.length;
  await ev('window.dispatchEvent(new CustomEvent("forge:preview",{detail:{pieces:[{item:"helmet",material:"../../private",trim:null}]}}));window.dispatchEvent(new CustomEvent("forge:preview",{detail:{pieces:Array.from({length:5},()=>({item:"boots",material:"diamond",trim:null}))}}));window.dispatchEvent(new CustomEvent("forge:preview",{detail:null}));');
  await delay(80); assert.equal(await ev('document.querySelector("#armor-view canvas").dataset.selection'), selection); assert.equal(requests.length, count);
  checks.push('invalid preview inputs cannot change textures or trigger requests');
  await click('[data-collection=excellent]');
  const payload = '"><b data-audit-input>untrusted & text</b>';
  await ev('window.__auditOriginal={title:byId.get("cutter").title,name:byId.get("cutter").name,description:byId.get("cutter").description};Object.assign(byId.get("cutter"),{title:' + JSON.stringify(payload) + ',name:' + JSON.stringify(payload) + ',description:' + JSON.stringify(payload) + '});applyRecipeChange();details("cutter");');
  await check('catalog, selected rows, attributes and dialogs escape untrusted text', 'document.querySelectorAll("[data-audit-input]").length===0 && document.getElementById("dialog").textContent.includes(' + JSON.stringify(payload) + ')');
  await ev('closeDialog();Object.assign(byId.get("cutter"),window.__auditOriginal);delete window.__auditOriginal;applyRecipeChange()'); await ready();
  await ev('while(specialCount(recipe)<5){const e=catalog.find(e=>e.collection==="excellent"&&fits(e,recipe.item)&&!recipe.choices.some(c=>c.id===e.id)&&!conflictingChoices(e,recipe.choices).length);if(!e)break;toggleChoice(e.id);}');
  await check('five-special limit still disables unselected cards', 'specialCount(recipe)===5 && [...document.querySelectorAll("[data-enchantment]")].filter(c=>c.getAttribute("aria-pressed")==="false").every(c=>c.disabled)');
  const snapshot = await ev('JSON.stringify(order)'), expected = await ev('recipeText()');
  assert.ok(requests.every((url) => !url.startsWith('http') || new URL(url).origin === new URL(base).origin));
  assert.deepEqual(httpErrors, []); assert.deepEqual(consoleErrors, []);
  checks.push('normal use makes no third-party requests or HTTP/console errors');
  await ev('(()=>{const s=document.createElement("script");s.textContent="window.__inlineScriptRan=true";document.body.append(s);const b=document.createElement("button");b.setAttribute("onclick","window.__inlineEventRan=true");document.body.append(b);b.click();const d=document.createElement("div");d.id="audit-style";d.setAttribute("style","display:none");document.body.append(d);const style=document.createElement("style");style.textContent="#audit-style{display:none}";document.head.append(style);})()'); await delay(80);
  await check('CSP blocks injected scripts, inline events and inline styles', '!window.__inlineScriptRan&&!window.__inlineEventRan&&getComputedStyle(document.getElementById("audit-style")).display!=="none"&&window.__cspEvents.some(e=>e.directive==="script-src-elem")&&window.__cspEvents.some(e=>e.directive==="script-src-attr")&&window.__cspEvents.some(e=>e.directive==="style-src-attr")');
  await check('CSP blocks outbound connections', 'fetch("https://example.invalid/forge-audit",{method:"POST",body:"harmless audit marker"}).then(()=>false,()=>true)'); await delay(30);
  await check('connection blocking is enforced by connect-src', 'window.__cspEvents.some(e=>e.directive==="connect-src")');
  await click('#open-order'); await click('#collapse-all-items');
  await check('bulk order controls work under CSP', '[...document.querySelectorAll("[data-config-item]")].every(e=>!e.open)'); await click('#expand-all-items');
  downloadDirectory = await fs.mkdtemp(resolve(tmpdir(), 'forge-security-download-'));
  await browser.call('Browser.setDownloadBehavior', { browserContextId, behavior: 'allow', downloadPath: downloadDirectory }); await click('#export-recipe');
  let file;
  for (let n = 0; n < 80; n++) { const name = (await fs.readdir(downloadDirectory)).find((f) => f.endsWith('.txt')); if (name) { file = await fs.readFile(resolve(downloadDirectory, name)); break; } await delay(100); }
  assert.ok(file); assert.deepEqual([...file.subarray(0, 3)], [239, 187, 191]); assert.equal(file.subarray(3).toString('utf8'), expected);
  assert.ok(!expected.includes(await ev('byId.get("cutter").description'))); checks.push('real TXT download preserves the complete quote without enchantment descriptions');
  await click('#close-order'); assert.equal(await ev('JSON.stringify(order)'), snapshot);
  await ev('location.reload()'); await delay(150); await ready(); assert.equal(await ev('JSON.stringify(order)'), snapshot);
  checks.push('validated configurations and prices survive reload'); assert.deepEqual(exceptions, []);
  console.log(JSON.stringify({ url: base, checks: checks.length, passed: checks, runtimeExceptions: exceptions }, null, 2));
} finally {
  page?.close(); await browser.call('Target.disposeBrowserContext', { browserContextId }); browser.close();
  if (downloadDirectory) { assert.equal(dirname(downloadDirectory), resolve(tmpdir())); await fs.rm(downloadDirectory, { recursive: true, force: true }); }
}
