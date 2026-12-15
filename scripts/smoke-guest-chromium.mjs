import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { homeworkPage } from './homework-fixture.mjs';

const profile = mkdtempSync(resolve(process.argv[2] || tmpdir(), 'chromium-guest-qa-'));
const chrome = spawn(process.env.CHROME_BINARY || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome'), [
  '--headless=new', '--disable-dev-shm-usage', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--user-data-dir=' + profile, '--disable-background-networking', '--no-first-run',
  '--no-default-browser-check', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', 'about:blank'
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
try {
  console.log((await send('Browser.getVersion')).product);
  const loaded = await send('Extensions.loadUnpacked', { path: resolve('.output/chrome-mv3'), enableInIncognito: true });
  const guestUrl = 'chrome-extension://' + loaded.id + '/guest.html';
  const regular = (await send('Target.createTarget', { url: guestUrl })).targetId;
  const reg = (await send('Target.attachToTarget', { targetId: regular, flatten: true })).sessionId;
  await wait(() => evaluate(reg, "document.body?.textContent.includes('Gæstevisning kræver inkognito')"));
  console.log('The guest entry refused data access in a regular browser tab.');
  const marker = { qaOwnerMarker: 'unchanged synthetic value' };
  await evaluate(reg, 'chrome.storage.local.set(' + JSON.stringify(marker) + ')');
  const permitted = await evaluate(reg, 'chrome.extension.isAllowedIncognitoAccess()');
  assert.equal(permitted, true, 'test browser must grant access only to the isolated extension');
  const snapshot = await evaluate(reg, 'chrome.storage.local.get(null)');
  await evaluate(reg, 'chrome.storage.sync.set({ qaGuestSyncMarker: "unchanged synthetic sync state" })');
  const syncSnapshot = await evaluate(reg, 'chrome.storage.sync.get(null)');
  const regularApp = (await send('Target.createTarget', { url: 'chrome-extension://' + loaded.id + '/app.html' })).targetId;
  const regApp = (await send('Target.attachToTarget', {targetId: regularApp, flatten:true})).sessionId;
  await wait(() => evaluate(regApp, "[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Fortsæt som gæst'))"));
  await evaluate(regApp, "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Fortsæt som gæst')).click()");
  const target = await wait(async () => (await send('Target.getTargets')).targetInfos.find(t => t.targetId !== regular && t.type === 'page' && t.url === guestUrl));
  const incog = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await wait(() => evaluate(incog, "document.body?.textContent.includes('Gæst: gem ikke mine data')"));
  assert.equal(await evaluate(incog, 'chrome.extension.inIncognitoContext'), true);
  assert.equal(await evaluate(incog, 'chrome.tabs.getCurrent().then(t=>t.incognito)'), true);
  console.log('The guest UI mounted only in the verified split incognito context.');
  const cookie = { name:'qa_partition', url:'https://www.lectio.dk/', secure:true };
  await send('Network.setCookie', {...cookie, value:'regular'}, reg);
  await send('Network.setCookie', {...cookie, value:'private'}, incog);
  const readCookie = async session => (await send('Network.getCookies', {urls:[cookie.url]}, session)).cookies.find(c => c.name === cookie.name)?.value;
  assert.equal(await readCookie(reg), 'regular');
  assert.equal(await readCookie(incog), 'private');

  const made = [];
  events = ({ method, params, sessionId }) => {
    if (method !== 'Fetch.requestPaused') return;
    const url = new URL(params.request.url);
    const meta = '<meta name="msapplication-starturl" content="SkemaNy.aspx?type=elev&elevid=42">';
    let content = null;
    if (url.pathname === '/lectio/123/forside.aspx') content = meta;
    if (url.pathname === '/lectio/123/material_lektieoversigt.aspx') content = homeworkPage('/lectio/123/').replace('<head>', '<head>' + meta);
    if (content !== null) made.push(url.pathname);
    void send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: content === null ? 404 : 200,
      responseHeaders: [{name:'Content-Type',value:'text/html; charset=utf-8'}],
      body: Buffer.from(content || 'not part of this test').toString('base64') }, sessionId);
  };
  await send('Fetch.enable', { patterns: [{ urlPattern: '*lectio.dk/*' }] }, incog);
  await evaluate(incog, "(()=>{const e=document.getElementById('guest-school'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'123'); e.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await wait(() => evaluate(incog, "[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Hent fra Lectio') && !b.disabled)"));
  await evaluate(incog, "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Hent fra Lectio')).click()");
  await wait(() => evaluate(incog, "document.querySelector('#guest-results')?.textContent.includes('Find tre citater')"));
  assert.deepEqual(made, ['/lectio/123/forside.aspx','/lectio/123/material_lektieoversigt.aspx','/lectio/123/forside.aspx']);
  await evaluate(incog, "[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Afslut gæstevisning')).click()");
  await wait(() => evaluate(incog, "!!document.body.textContent.includes('Gæstevisningen er ryddet') && !document.querySelector('#guest-results')"));
  assert.deepEqual(await evaluate(reg, 'chrome.storage.local.get(null)'), snapshot);
  assert.deepEqual(await evaluate(reg, 'chrome.storage.sync.get(null)'), syncSnapshot);
  assert.deepEqual(await evaluate(incog, '[localStorage.length,sessionStorage.length]'), [0,0]);
  const privateAppTab = await evaluate(incog, 'chrome.tabs.getCurrent().then(t=>chrome.tabs.create({windowId:t.windowId, url:chrome.runtime.getURL("app.html")})).then(t=>t.id)');
  await wait(async () => await evaluate(incog, 'chrome.tabs.get(' + privateAppTab + ').then(t=>t.url.endsWith("/guest.html"))'));
  assert.deepEqual(await evaluate(reg, "chrome.storage.local.get('qaOwnerMarker')"), marker);
  console.log('Synthetic guest homework loaded and cleared without changing local or sync storage in the saved profile.');
} finally {
  try { await send('Browser.close'); } catch { chrome.kill(); }
}
