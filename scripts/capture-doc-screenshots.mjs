// Capture the current UI using only the local synthetic preview.
// Run from the repository root after npm ci. Set CHROME_BINARY if needed.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createServer } from 'node:net';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const browser = process.env.CHROME_BINARY || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);
if (!browser) throw new Error('Set CHROME_BINARY to a Chromium browser executable.');

async function checkPort(port) {
  const probe = createServer();
  await new Promise((done, fail) => {
    probe.once('error', fail);
    probe.listen(port, '127.0.0.1', done);
  });
  await new Promise((done) => probe.close(done));
}

const servers = [];
let chrome;
const profile = mkdtempSync(resolve(tmpdir(), 'lectiomizer-docs-'));
let diagnostics = '';
async function waitFor(fn, label) {
  for (let i = 0; i < 160; i++) {
    try { const result = await fn(); if (result) return result; } catch {}
    await sleep(250);
  }
  throw new Error('Timed out waiting for ' + label + '\n' + diagnostics);
}

async function startPreview(config, port) {
  await checkPort(port);
  const process = spawn(globalThis.process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), '--config', config,
    '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  servers.push(process);
  process.stdout.on('data', (data) => { diagnostics = (diagnostics + data).slice(-4000); });
  process.stderr.on('data', (data) => { diagnostics = (diagnostics + data).slice(-4000); });
  await waitFor(async () => process.exitCode === null && (await fetch('http://127.0.0.1:' + port + '/')).ok, config);
}

let nextId = 0;
const pending = new Map();
let buffer = '';
function send(method, params = {}, sessionId) {
  return new Promise((done, fail) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); fail(new Error('CDP timeout: ' + method + '\n' + diagnostics)); }, 20000);
    pending.set(id, { done, fail, timer });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}
async function evaluate(sessionId, expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}

try {
  execFileSync(process.execPath, ['scripts/gen-fixtures.mjs', '--demo'], { stdio: 'inherit' });
  await startPreview('vite.app.config.ts', 5299);
  await startPreview('vite.mobile.config.ts', 5298);
  chrome = spawn(browser, [
    '--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
  chrome.stderr.on('data', (data) => { diagnostics = (diagnostics + data).slice(-4000); });
  chrome.stdio[4].on('data', (data) => {
    buffer += data.toString();
    while (buffer.includes('\0')) {
      const end = buffer.indexOf('\0');
      const line = buffer.slice(0, end);
      buffer = buffer.slice(end + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const job = pending.get(message.id);
      if (!job) continue;
      clearTimeout(job.timer);
      pending.delete(message.id);
      if (message.error) job.fail(new Error(message.error.message)); else job.done(message.result);
    }
  });
  console.log((await send('Browser.getVersion')).product);
  const target = await send('Target.createTarget', { url: 'about:blank' });
  const sessionId = (await send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Copenhagen' }, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source:
    '(' + function () {
      if (location.hostname !== '127.0.0.1') return;
      const theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light';
      const settings = { school: { id: '123', name: 'Demo Gymnasium' }, theme, accent: 'blue',
        sidebarCollapsed: false, subjectColors: {}, messageSignature: true, tour: 'done',
        teacherVotes: false, roomVotes: false, studienet: false };
      localStorage.setItem('lx:settings', JSON.stringify(settings));
      const NativeDate = Date;
      const shot = new URLSearchParams(location.search).get('shot');
      const date = (shot?.includes('schedule') || shot === 'assignments' || shot === 'messages') ? '2026-10-06T08:35:00Z' : shot === 'homework' ? '2026-11-30T09:00:00Z' : '2026-12-17T09:00:00Z';
      const fixed = NativeDate.parse(date);
      globalThis.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
      };
    }.toString() + ')()'
  }, sessionId);

  mkdirSync(resolve('docs/screenshots'), { recursive: true });
  const shots = [
    ['overview', 5299, '/', 'light'], ['schedule', 5299, '/schedule', 'light'],
    ['messages', 5299, '/messages', 'light'], ['assignments', 5299, '/assignments', 'light'],
    ['grades', 5299, '/grades', 'light'], ['homework', 5299, '/homework', 'light'],
    ['overview-dark', 5299, '/', 'dark'], ['schedule-dark', 5299, '/schedule', 'dark'],
    ['search', 5299, '/', 'light'], ['mobile-overview', 5298, '/', 'light'],
    ['mobile-schedule', 5298, '/schedule', 'light'],
  ];
  for (const [name, port, route, theme] of shots) {
    const mobile = port === 5298;
    await send('Emulation.setDeviceMetricsOverride', {
      width: mobile ? 390 : 1440, height: mobile ? 844 : 900, deviceScaleFactor: 1, mobile,
    }, sessionId);
    await send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/?theme=' + theme + '&shot=' + name + '#' + route }, sessionId);
    await waitFor(() => evaluate(sessionId, '!!document.querySelector("main") && (document.querySelector("main").innerText || "").length > 45'), name);
    await evaluate(sessionId, 'document.fonts.ready.then(() => true)');
    await sleep(900);
    if (name === 'search') {
      await waitFor(() => evaluate(sessionId, '!!document.querySelector("button[aria-label=Søg]")'), 'search button');
      await evaluate(sessionId, 'document.querySelector("button[aria-label=Søg]").click()');
      await waitFor(() => evaluate(sessionId, '!!document.querySelector("[role=dialog]")'), 'search dialog');
      await sleep(350);
    }
    if (name === 'messages') {
      await waitFor(() => evaluate(sessionId, '!!document.querySelector(\'ul[aria-label="Tråde"] li button\')'), 'message list');
      await evaluate(sessionId, 'document.querySelector(\'ul[aria-label="Tråde"] li button\').click()');
      await waitFor(() => evaluate(sessionId, '!!document.querySelector(\'ul[aria-label="Tråde"] button[aria-current="true"]\')'), 'message thread');
      await waitFor(() => evaluate(sessionId, '!!document.querySelector(\'section[aria-label="Tråd"] h2\')'), 'loaded message thread');
      await sleep(300);
    }
    const summary = await evaluate(sessionId, '(document.querySelector("main")?.innerText || "").slice(0, 100)');
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true }, sessionId);
    writeFileSync(resolve('docs/screenshots', name + '.png'), Buffer.from(shot.data, 'base64'));
    console.log(name + ' — ' + summary.replace(/\n/g, ' '));
  }
} finally {
  if (chrome) {
    try { await send('Browser.close'); } catch { chrome.kill(); }
  }
  for (const server of servers) server.kill();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
}
