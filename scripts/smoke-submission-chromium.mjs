import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

const profile = mkdtempSync(resolve(process.argv[2] || tmpdir(), 'chromium-hand-in-qa-'));
const chrome = spawn(process.env.CHROME_BINARY || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome'), [
  '--headless=new', '--disable-dev-shm-usage', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--user-data-dir=' + profile, '--disable-background-networking', '--no-first-run',
  '--no-default-browser-check', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', 'about:blank'
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
let diagnostics = '';
chrome.stderr.on('data', bytes => { diagnostics = (diagnostics + bytes.toString()).slice(-4000); });
let id = 0, pending = new Map(), buffer = '';
let events = () => {};
chrome.stdio[4].on('data', bytes => {
  buffer += bytes.toString();
  while (buffer.includes('\0')) {
    const pos = buffer.indexOf('\0');
    const line = buffer.slice(0, pos); buffer = buffer.slice(pos + 1);
    if (!line) continue;
    const message = JSON.parse(line);
    if (message.id) {
      const job = pending.get(message.id);
      if (job) {
        clearTimeout(job.timer); pending.delete(message.id);
        if (message.error) job.reject(new Error(message.error.message)); else job.resolve(message.result);
      }
    } else events(message);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const req = ++id;
    const timer = setTimeout(() => { pending.delete(req); reject(new Error('Timed out: ' + method + (diagnostics ? '\n' + diagnostics : ''))); }, method === 'Browser.getVersion' ? 20000 : 10000);
    pending.set(req, { resolve, reject, timer });
    chrome.stdio[3].write(JSON.stringify({ id: req, method, params, sessionId }) + '\0');
  });
}
function evaluate(session, expression) {
  return send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, session).then(r => {
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  });
}
async function wait(fn) {
  for (let i = 0; i < 30; i++) {
    const value = await fn();
    if (value) return value;
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Expected browser state not reached');
}
const school = '123';
const base = 'https://www.lectio.dk/lectio/' + school + '/';
const sent = new Map(), traffic = [];
const meta = '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=9">';
const receiptId = '9001';
function assignment(exercise, docId) {
  const action = base + 'ElevAflevering.aspx?elevid=9&amp;exerciseid=' + exercise;
  const row = docId ? '<tr><td>15/12-2026 10:00</td><td>Test</td><td><a href="' + base + 'dokumenthent.aspx?documentid=' + docId + '">demo.pdf</a></td></tr>' : '';
  return '<!doctype html><head>' + meta + '</head><body><form id="aspnetForm" action="' + action + '">' +
    '<input name="__VIEWSTATE" value="fresh">' +
    '<div class="ls-elevaflevering-page"><table class="ls-std-table-inputlist"><tr><th>Opgavetitel</th><td>Synthetic submission ' + exercise + '</td></tr>' +
    '<tr><th>Afleveringsfrist</th><td>15/12-2026 14:30</td></tr></table></div>' +
    '<div id="ElectronicHandInPanel"><textarea name="note"></textarea><input type="hidden" name="chooser$selectedDocumentId"></div>' +
    '<table id="RecipientGV"><tr><th>Tidspunkt</th><th>Bruger</th><th>Dokument</th></tr>' + row + '</table></form></body>';
}

try {
  console.log((await send('Browser.getVersion')).product);
  const loaded = await send('Extensions.loadUnpacked', { path: resolve('.output/chrome-mv3') });
  const ext = 'chrome-extension://' + loaded.id + '/';
  const target = await send('Target.createTarget', { url: ext + 'guest.html' });
  const sid = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await wait(() => evaluate(sid, 'Boolean(globalThis.chrome?.storage?.local)'));
  await evaluate(sid, 'chrome.storage.local.set({settings:{school:{id:"123",name:"QA only"},tour:"done",studienet:false,teacherVotes:false,roomVotes:false}})');
  events = ({ method, params, sessionId }) => {
    if (method !== 'Fetch.requestPaused') return;
    const url = new URL(params.request.url);
    const verb = params.request.method;
    const exercise = url.searchParams.get('exerciseid');
    const page = url.pathname.toLowerCase();
    let value = null;
    let mime = 'text/html';
    if (url.origin === new URL(base).origin && page.startsWith('/lectio/' + school + '/')) {
      traffic.push({ page: page.split('/').pop(), verb, exercise });
      if (page.endsWith('/forside.aspx')) value = '<!doctype html><head>' + meta + '</head><body>QA</body>';
      if (page.endsWith('/dokumentupload.aspx') && verb === 'POST') {
        value = JSON.stringify({ serializedId: 'DT' + receiptId });
        mime = 'application/json';
      }
      if (page.endsWith('/elevaflevering.aspx') && exercise) {
        if (verb === 'POST') sent.set(exercise, 1 + (sent.get(exercise) || 0));
        // POST looks successful in both cases. GET on 124 only has an older same-name file.
        const docId = verb === 'POST' || (exercise === '123' && sent.has(exercise)) ? receiptId : '42';
        value = assignment(exercise, docId);
      }
    }
    void send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: value === null ? 404 : 200,
      responseHeaders: [{ name: 'Content-Type', value: mime + '; charset=utf-8' }],
      body: Buffer.from(value ?? 'Not part of synthetic test').toString('base64') }, sessionId);
  };
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://*/*' }, { urlPattern: 'http://*/*' }] }, sid);
  await send('Page.navigate', { url: ext + 'app.html#/assignments/123?elevid=9' }, sid);
  await wait(() => evaluate(sid, '!!document.querySelector("input[type=file]")'));
  await wait(() => evaluate(sid, '!!document.querySelector(\'img[src="/icon/brand.svg"]\')?.naturalWidth'));
  assert.equal(await evaluate(sid, 'document.querySelector(\'link[rel="icon"][type="image/svg+xml"]\')?.href.endsWith("/icon/brand.svg")'), true);
  assert.equal(await evaluate(sid, 'chrome.runtime.getManifest().icons["32"]'), 'icon/32.png');
  const readTheme = () => evaluate(sid, `(() => {
    const styles = getComputedStyle(document.documentElement);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    const pixel = (name) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = styles.getPropertyValue(name).trim();
      ctx.fillRect(0, 0, 1, 1);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    };
    return { accent: pixel('--color-accent'), secondary: pixel('--color-secondary'), background: pixel('--color-bg') };
  })()`);
  const savedSettings = await evaluate(sid, 'chrome.storage.local.get("settings").then(x => x.settings)');
  const saveSettings = (settings) => evaluate(sid, `chrome.storage.local.set({settings:${JSON.stringify(settings)}})`);
  await saveSettings({ ...savedSettings, theme: 'light' });
  await wait(() => evaluate(sid, '!document.documentElement.classList.contains("dark")'));
  const light = await readTheme();
  assert(light.accent[2] > light.accent[1] && light.accent[1] > light.accent[0]);
  assert(light.secondary[1] > light.secondary[0] && light.secondary[2] > light.secondary[0]);
  await saveSettings({ ...savedSettings, theme: 'dark' });
  await wait(() => evaluate(sid, 'document.documentElement.classList.contains("dark")'));
  const dark = await readTheme();
  assert(dark.background[0] < light.background[0], JSON.stringify({ light, dark }));
  assert(dark.accent[2] > dark.accent[0] && dark.secondary[1] > dark.secondary[0]);
  await saveSettings({ ...savedSettings, theme: 'light', accent: 'green' });
  await wait(() => evaluate(sid, 'document.documentElement.dataset.accent === "teal"'));
  await saveSettings(savedSettings);
  await wait(() => evaluate(sid, '!document.documentElement.dataset.accent'));
  console.log('Blue and teal theme loaded in light and dark mode, with legacy palette migration.');
  console.log('The supplied blue logo loaded in the app, tab and extension icon.');
  const inject = '(()=>{const dt=new DataTransfer();dt.items.add(new File(["demo only"],"demo.pdf",{type:"application/pdf"}));const i=document.querySelector("input[type=file]");i.files=dt.files;i.dispatchEvent(new Event("change",{bubbles:true}));})()';
  const button = '[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Aflever dokument")';
  async function submit() {
    await evaluate(sid, inject);
    await wait(() => evaluate(sid, '!!(' + button + '&&!(' + button + ').disabled)'));
    await evaluate(sid, '(' + button + ').click()');
  }
  await submit();
  await wait(() => evaluate(sid, '!!document.querySelector("[role=status] a[href*=documentid]")'));
  assert.equal(await evaluate(sid, 'document.querySelector("[role=status] a[href*=documentid]").href'), base + 'dokumenthent.aspx?documentid=' + receiptId);
  assert.equal(sent.get('123'), 1);
  assert(traffic.slice(traffic.findIndex(x => x.verb === 'POST' && x.exercise === '123') + 1).some(x => x.verb === 'GET' && x.exercise === '123'));
  console.log('Confirmed only after a separate read returned the exact document ID.');
  await evaluate(sid, 'location.hash="/assignments/124?elevid=9"');
  await wait(() => evaluate(sid, 'document.querySelector("h1")?.textContent.includes("Synthetic submission 124") && !!document.querySelector("input[type=file]")'));
  await submit();
  await wait(() => evaluate(sid, '[...document.querySelectorAll("[role=alert]")].some(a=>a.textContent.includes("ikke bekr"))'));
  assert.equal(await evaluate(sid, '!!document.querySelector("[role=status] a[href*=documentid]")'), false);
  assert.equal(await evaluate(sid, '(' + button + ').disabled'), true);
  assert.equal(await evaluate(sid, '[...document.querySelectorAll("a[href]")].some(a=>a.href.includes("exerciseid=124") && a.href.includes("lectiomizer=fra"))'), true);
  assert.equal(sent.get('124'), 1);
  console.log('An older same-name file did not confirm delivery; the official link stayed available and retry was blocked.');
} finally {
  try { await send('Browser.close'); } catch { chrome.kill(); }
}
