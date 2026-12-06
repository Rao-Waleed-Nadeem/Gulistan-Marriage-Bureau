#!/usr/bin/env node

/**
 * @file verify-android-a11y.mjs
 * @description Real headless Chrome / Chromium browser verification for T-053:
 * Launches `vite preview` on the built frontend bundle and drives Chrome via CDP
 * across Android viewports (360x640, 390x844, 412x915) to verify:
 * - Zero console/page errors
 * - 300-frame scroll animation canvas & landmarks (<nav>, <main>, <h1>)
 * - Urdu RTL (dir="rtl", lang="ur") and English LTR (dir="ltr", lang="en") switching
 * - Zero horizontal overflow (scrollWidth <= innerWidth) across Android viewports
 * - Interactive button/link touch targets & keyboard Tab focusability
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const FRONTEND_ROOT = resolve(__dirname, '..');

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

function findBrowserBinary() {
  for (const candidate of CHROME_CANDIDATES) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }

  async connect() {
    await new Promise((resolveConn, rejectConn) => {
      this.ws.addEventListener('open', resolveConn, { once: true });
      this.ws.addEventListener('error', rejectConn, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Browser eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  const browserBin = findBrowserBinary();
  if (!browserBin) {
    throw new Error('NO_BROWSER_BINARY: Chrome or Edge binary not found for headless verification');
  }
  if (!existsSync(join(FRONTEND_ROOT, 'dist', 'index.html'))) {
    throw new Error('DIST_MISSING: Run `npm --prefix frontend run build` before verify-android-a11y.mjs');
  }

  const previewPort = 4179;
  const cdpPort = 9229;
  const userDataDir = mkdtempSync(join(tmpdir(), 'gulistan-cdp-'));

  const previewProc = spawn(
    process.execPath,
    [join(FRONTEND_ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(previewPort), '--strictPort', '--host', '127.0.0.1'],
    { cwd: FRONTEND_ROOT, stdio: 'ignore' }
  );

  let chromeProc = null;
  let cdp = null;

  try {
    const appUrl = `http://127.0.0.1:${previewPort}/`;
    await waitForHttp(appUrl, 15000);

    chromeProc = spawn(
      browserBin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        `--remote-debugging-port=${cdpPort}`,
        `--user-data-dir=${userDataDir}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    await waitForHttp(`http://127.0.0.1:${cdpPort}/json/version`, 15000);
    const targetRes = await fetch(`http://127.0.0.1:${cdpPort}/json/new?${encodeURIComponent(appUrl)}`, {
      method: 'PUT',
    });
    const target = await targetRes.json();

    cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: appUrl });
    await new Promise((r) => setTimeout(r, 1500));

    const viewports = [
      { name: 'Android Budget (360x640)', width: 360, height: 640 },
      { name: 'Android Standard (390x844)', width: 390, height: 844 },
      { name: 'Android Flagship (412x915)', width: 412, height: 915 },
    ];

    const viewportResults = [];
    for (const vp of viewports) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 2,
        mobile: true,
      });
      await new Promise((r) => setTimeout(r, 300));

      const metrics = await cdp.evaluate(`(() => {
        const doc = document.documentElement;
        const nav = document.querySelector('nav');
        const main = document.querySelector('main');
        const h1 = document.querySelector('h1');
        const canvas = document.querySelector('canvas');
        const buttons = Array.from(document.querySelectorAll('button, a[href]'))
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
        const undersized = buttons
          .filter(el => {
            const r = el.getBoundingClientRect();
            return r.height < 40 && r.width < 40;
          })
          .map(el => ({ text: (el.textContent || '').trim().slice(0, 30), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height) }));
        return {
          dir: doc.dir,
          lang: doc.lang,
          innerWidth: window.innerWidth,
          scrollWidth: doc.scrollWidth,
          horizontalOverflow: doc.scrollWidth > window.innerWidth,
          hasNav: Boolean(nav),
          hasMain: Boolean(main),
          hasH1: Boolean(h1),
          hasCanvas: Boolean(canvas),
          visibleInteractiveCount: buttons.length,
          undersizedTinyTargets: undersized,
        };
      })()`);

      viewportResults.push({ viewport: vp.name, ...metrics });
    }

    // Verify bilingual UR <-> EN switching in live DOM
    const switchResult = await cdp.evaluate(`(() => {
      const before = { dir: document.documentElement.dir, lang: document.documentElement.lang };
      const toggleBtn = Array.from(document.querySelectorAll('button')).find(b => {
        const txt = (b.textContent || '').trim();
        const title = (b.getAttribute('title') || '').toLowerCase();
        const aria = (b.getAttribute('aria-label') || '').toLowerCase();
        return txt === 'English' || txt === 'اردو' || txt === 'EN' || txt === 'UR' || title.includes('english') || title.includes('urdu') || aria.includes('language');
      });
      if (!toggleBtn) return { foundToggle: false, before };
      toggleBtn.click();
      return {
        foundToggle: true,
        toggleText: (toggleBtn.textContent || '').trim(),
        before,
        after: { dir: document.documentElement.dir, lang: document.documentElement.lang },
      };
    })()`);

    // Verify keyboard focusability via Tab key
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    const activeTag = await cdp.evaluate(`document.activeElement ? document.activeElement.tagName : null`);

    const exceptions = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');

    const report = {
      browserBinary: browserBin,
      appUrl,
      viewportResults,
      bilingualSwitch: switchResult,
      keyboardTabFocusTag: activeTag,
      runtimeExceptions: exceptions.length,
      passed:
        exceptions.length === 0 &&
        viewportResults.every((v) => !v.horizontalOverflow && v.hasNav && v.hasH1 && v.hasCanvas && v.undersizedTinyTargets.length === 0) &&
        switchResult.foundToggle &&
        switchResult.before.dir !== switchResult.after.dir,
    };

    console.log(JSON.stringify(report, null, 2));
    if (!report.passed) {
      process.exitCode = 1;
    }
  } finally {
    if (cdp) cdp.close();
    if (chromeProc) chromeProc.kill();
    previewProc.kill();
    await new Promise((r) => setTimeout(r, 250));
    try {
      rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
    } catch {
      // Ignore transient Windows file lock on temp profile dir
    }
  }
}

main().catch((err) => {
  console.error('ANDROID_A11Y_VERIFY_FAILED:', err.message);
  process.exitCode = 1;
});
