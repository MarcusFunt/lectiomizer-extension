// Check shared motion and keyboard behavior against the synthetic local preview.
// Set CHROME_BINARY to a Chromium executable. CHROME_NO_SANDBOX is only for
// isolated environments where the browser's sandbox is unavailable.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const browser = process.env.CHROME_BINARY || (process.platform === 'win32'
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
const port = 5307;
const profile = mkdtempSync(resolve(tmpdir(), 'lectiomizer-motion-'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let diagnostics = '';
const log = (bytes) => { diagnostics = (diagnostics + bytes.toString()).slice(-4000); };
let preview, chrome;
let id = 0, buffer = '';
const pending = new Map();

function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const request = ++id;
    const timer = setTimeout(() => {
      pending.delete(request);
      reject(new Error('CDP timeout: ' + method + '\n' + diagnostics));
    }, 15000);
    pending.set(request, { resolve, reject, timer });
    chrome.stdio[3].write(JSON.stringify({ id: request, method, params, sessionId }) + '\0');
  });
}
async function evaluate(sessionId, expression) {
  const result = await send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true,
  }, sessionId);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(check, label) {
  for (let i = 0; i < 160; i++) {
    try { if (await check()) return; } catch {}
    await sleep(100);
  }
  throw new Error('Timed out waiting for ' + label + '\n' + diagnostics);
}
async function key(sessionId, key, code, windowsVirtualKeyCode) {
  for (const type of ['keyDown', 'keyUp']) {
    await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode }, sessionId);
  }
}
async function click(sessionId, selector) {
  const point = await evaluate(sessionId, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  })()`);
  assert(point?.w && point?.h, 'Missing visible control ' + selector);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x: point.x, y: point.y, button: 'left', clickCount: 1 }, sessionId);
  }
}

try {
  execFileSync(process.execPath, ['scripts/gen-fixtures.mjs', '--demo'], { stdio: 'pipe' });
  preview = spawn(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), '--config', 'vite.app.config.ts',
    '--host', '127.0.0.1', '--port', String(port), '--strictPort',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  preview.stdout.on('data', log);
  preview.stderr.on('data', log);
  await waitFor(async () => preview.exitCode === null && (await fetch('http://127.0.0.1:' + port)).ok, 'preview');

  chrome = spawn(browser, [
    '--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    ...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []), 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  chrome.stderr.on('data', log);
  chrome.on('error', (error) => { diagnostics += error.message; });
  chrome.stdio[4].on('data', (bytes) => {
    buffer += bytes.toString();
    while (buffer.includes('\0')) {
      const index = buffer.indexOf('\0');
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      if (!line) continue;
      const message = JSON.parse(line);
      const job = pending.get(message.id);
      if (!job) continue;
      clearTimeout(job.timer);
      pending.delete(message.id);
      if (message.error) job.reject(new Error(message.error.message)); else job.resolve(message.result);
    }
  });
  const target = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    if (location.hostname !== '127.0.0.1') return;
    const theme = new URLSearchParams(location.search).get('theme') || 'light';
    localStorage.setItem('lx:settings', JSON.stringify({
      school: { id: '123', name: 'Demo Gymnasium' }, theme, accent: 'blue',
      sidebarCollapsed: false, subjectColors: {}, messageSignature: true,
      tour: 'done', teacherVotes: false, roomVotes: false, studienet: false
    }));
  })()` }, sessionId);
  const viewport = (width, height) => send('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile: false,
  }, sessionId);
  const media = (value) => send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value }],
  }, sessionId);
  const navigate = (path) => send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/' + path }, sessionId);
  const check = (expression, label) => waitFor(() => evaluate(sessionId, expression), label);
  const animation = (selector) => evaluate(sessionId,
    `getComputedStyle(document.querySelector(${JSON.stringify(selector)})).animationName`);

  await viewport(1440, 900);
  await media('no-preference');
  await navigate('?theme=light#/');
  await check('!!document.querySelector("main .view-enter")', 'light overview');
  assert.equal(await animation('main .view-enter'), 'view-enter');
  await click(sessionId, 'a[href="#/schedule"]');
  await check('!!document.querySelector(".lx-print-grid.week-enter")', 'schedule');
  await click(sessionId, 'button[aria-label="Næste uge"]');
  await check('location.hash.includes("week=")', 'next week');
  await check('!!document.querySelector(".week-enter[data-direction=forward]")', 'next week grid');
  await click(sessionId, 'button[aria-label="Forrige uge"]');
  await check('!!document.querySelector(".lx-print-grid.week-enter[data-direction=back]")', 'previous week grid');

  await viewport(390, 844);
  await navigate('?theme=dark#/');
  await check(`document.documentElement.classList.contains("dark") && !!document.querySelector('button[aria-label="Åbn menu"]')`, 'dark narrow overview');
  await click(sessionId, 'button[aria-label="Åbn menu"]');
  await check('!!document.querySelector("[role=dialog].mobile-nav-panel[data-state=open]")', 'open menu');
  assert.equal(await animation('.mobile-nav-panel'), 'slide-in-left');
  await check('!!document.activeElement?.closest(".mobile-nav-panel")', 'focus in menu');
  await key(sessionId, 'Tab', 'Tab', 9);
  await check('!!document.activeElement?.closest(".mobile-nav-panel")', 'focus remains in menu');
  await key(sessionId, 'Escape', 'Escape', 27);
  await check('!document.querySelector(".mobile-nav-panel")', 'dismiss menu');
  await check('document.activeElement?.getAttribute("aria-label") === "Åbn menu"', 'restore menu focus');

  await click(sessionId, 'button[aria-label="Åbn menu"]');
  await check('!!document.querySelector(".mobile-nav-panel[data-state=open]")', 'reopen menu');
  await check('document.querySelector(".mobile-nav-panel").getBoundingClientRect().left >= -1', 'menu entrance');
  await click(sessionId, '.mobile-nav-panel a[href="#/schedule"]');
  await check('location.hash === "#/schedule"', 'menu navigation');
  await check('!document.querySelector(".mobile-nav-panel") && document.activeElement === document.querySelector("main")', 'focus after navigation');

  await media('reduce');
  assert.equal(await animation('main .view-enter'), 'none');
  await click(sessionId, 'button[aria-label="Åbn menu"]');
  await check('!!document.querySelector(".mobile-nav-panel")', 'reduced-motion menu');
  assert.equal(await animation('.mobile-nav-panel'), 'none');
  await key(sessionId, 'Escape', 'Escape', 27);
  await check('!document.querySelector(".mobile-nav-panel")', 'reduced-motion dismissal');
  console.log('Motion smoke passed for desktop, dark narrow layout, keyboard focus and reduced motion.');
} finally {
  for (const job of pending.values()) { clearTimeout(job.timer); job.reject(new Error('Browser stopped')); }
  chrome?.kill();
  preview?.kill();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch {}
}
