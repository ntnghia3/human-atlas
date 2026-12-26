import {spawn, execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {fileURLToPath} from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(__dirname, '..');
const AUDIT_DIR = path.join(os.tmpdir(), 'human-atlas-ui-audit');
const CHROME_PROFILE = path.join(AUDIT_DIR, 'chrome-profile');
const PREVIEW_PORT = 4173;
const DEV_PORT = 4174;
const DEBUG_PORT = 9223;
const PREVIEW_URL = `http://127.0.0.1:${PREVIEW_PORT}`;
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`;

// Clean previous PNGs so only fresh screenshots exist
fs.mkdirSync(AUDIT_DIR, {recursive: true});
for (const entry of fs.readdirSync(AUDIT_DIR)) {
  if (entry.endsWith('.png') || entry === 'audit-report.json') {
    try { fs.rmSync(path.join(AUDIT_DIR, entry), {force: true}); } catch {}
  }
}
fs.mkdirSync(CHROME_PROFILE, {recursive: true});

const sleep = ms => new Promise(r => setTimeout(r, ms));

function findBrowserExecutable() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
        ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('Could not find Chrome/Chromium/Edge executable. Checked: ' + candidates.join(', '));
}

// ---------------------------------------------------------------------------
// Minimal PNG decoder for pixel verification (orbit/pan/explode/3D render)
// ---------------------------------------------------------------------------
function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c);
}

function decodePng(buf) {
  let offset = 8, width = 0, height = 0, colorType = 0;
  const idat = [];
  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + len);
    offset += 12 + len;
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); colorType = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(height * stride);
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const f = raw[pos++];
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[pos++];
      const a = x >= bpp ? out[row + x - bpp] : 0;
      const b = y > 0 ? out[row - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? out[row - stride + x - bpp] : 0;
      out[row + x] = f === 0 ? v : f === 1 ? (v + a) & 255 : f === 2 ? (v + b) & 255 : f === 3 ? (v + ((a + b) >> 1)) & 255 : (v + paeth(a, b, c)) & 255;
    }
  }
  return {width, height, bpp, data: out};
}

function diffPngRegion(pngA, pngB, rect) {
  const a = decodePng(pngA), b = decodePng(pngB);
  if (a.width !== b.width || a.height !== b.height) return 1;
  const sx = a.width / rect.vw, sy = a.height / rect.vh;
  const x0 = Math.max(0, Math.floor(rect.left * sx));
  const y0 = Math.max(0, Math.floor(rect.top * sy));
  const x1 = Math.min(a.width, Math.floor(rect.right * sx));
  const y1 = Math.min(a.height, Math.floor(rect.bottom * sy));
  const step = Math.max(1, Math.floor(2 * sx));
  let total = 0, changed = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const ia = (y * a.width + x) * a.bpp, ib = (y * b.width + x) * b.bpp;
      const d = Math.abs(a.data[ia] - b.data[ib]) + Math.abs(a.data[ia + 1] - b.data[ib + 1]) + Math.abs(a.data[ia + 2] - b.data[ib + 2]);
      total++;
      if (d > 24) changed++;
    }
  }
  return total ? +(changed / total).toFixed(4) : 0;
}

function analyzeCanvasCentroid(pngBuf, rect) {
  const img = decodePng(pngBuf);
  const sx = img.width / rect.vw, sy = img.height / rect.vh;
  const x0 = Math.max(0, Math.floor(rect.left * sx));
  const y0 = Math.max(0, Math.floor(rect.top * sy));
  const x1 = Math.min(img.width, Math.floor(rect.right * sx));
  const y1 = Math.min(img.height, Math.floor(rect.bottom * sy));
  const bi = (y0 * img.width + x0) * img.bpp;
  const br = img.data[bi], bg = img.data[bi + 1], bb = img.data[bi + 2];
  const step = Math.max(1, Math.floor(2 * sx));
  let total = 0, fg = 0, sumY = 0;
  const colors = new Set();
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * img.width + x) * img.bpp;
      const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
      total++;
      colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
      if (Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb) > 36) { fg++; sumY += y / sy; }
    }
  }
  return {uniqueColors: colors.size, nonBgRatio: total ? +(fg / total).toFixed(3) : 0, cy: fg ? +(sumY / fg).toFixed(1) : null};
}

function analyzeIsolatedTissueColor(pngBuf, rect) {
  const img = decodePng(pngBuf);
  const sx = img.width / rect.vw, sy = img.height / rect.vh;
  const x0 = Math.max(0, Math.floor(rect.left * sx));
  const y0 = Math.max(0, Math.floor(rect.top * sy));
  const x1 = Math.min(img.width - 1, Math.floor(rect.right * sx));
  const y1 = Math.min(img.height - 1, Math.floor(rect.bottom * sy));
  // Estimate background color from safe-area corners
  const corners = [
    [x0, y0], [x1, y0], [x0, y1], [x1, y1],
  ];
  let br = 0, bg = 0, bb = 0;
  for (const [cx, cy] of corners) {
    const idx = (cy * img.width + cx) * img.bpp;
    br += img.data[idx];
    bg += img.data[idx + 1];
    bb += img.data[idx + 2];
  }
  br /= corners.length; bg /= corners.length; bb /= corners.length;

  const step = Math.max(1, Math.floor(2 * sx));
  let fgCount = 0, sumR = 0, sumG = 0, sumB = 0, warmRed = 0;
  let sumL = 0, sumL2 = 0;
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const i = (y * img.width + x) * img.bpp;
      const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
      const diff = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb);
      if (diff <= 26) continue;
      fgCount++;
      sumR += r; sumG += g; sumB += b;
      if (r > g + 14 && r > b + 16) warmRed++;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sumL += l; sumL2 += l * l;
    }
  }
  const meanR = fgCount ? +(sumR / fgCount).toFixed(1) : 0;
  const meanG = fgCount ? +(sumG / fgCount).toFixed(1) : 0;
  const meanB = fgCount ? +(sumB / fgCount).toFixed(1) : 0;
  const warmRedRatio = fgCount ? +(warmRed / fgCount).toFixed(3) : 0;
  const meanL = fgCount ? sumL / fgCount : 0;
  const lumaStd = fgCount ? +Math.sqrt(Math.max(0, sumL2 / fgCount - meanL * meanL)).toFixed(1) : 0;
  return {fgCount, meanR, meanG, meanB, warmRedRatio, lumaStd, bg: [+br.toFixed(0), +bg.toFixed(0), +bb.toFixed(0)]};
}

// ---------------------------------------------------------------------------
// Process & CDP helpers
// ---------------------------------------------------------------------------
function killTree(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32' && proc.pid) {
      execFileSync('taskkill', ['/T', '/F', '/PID', String(proc.pid)], {stdio: 'ignore'});
    } else {
      proc.kill('SIGKILL');
    }
  } catch { try { proc.kill(); } catch {} }
}

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { const res = await fetch(url); if (res.ok) return; } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(wsUrl) { this.wsUrl = wsUrl; this.nextId = 1; this.pending = new Map(); this.listeners = new Map(); }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', resolve, {once: true});
      this.ws.addEventListener('error', reject, {once: true});
      this.ws.addEventListener('message', ev => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id) {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result);
        } else if (msg.method) {
          const list = this.listeners.get(msg.method);
          if (list) for (const fn of list) fn(msg.params);
        }
      });
    });
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, {method, resolve, reject});
      this.ws.send(JSON.stringify({id, method, params}));
    });
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', {expression: expr, returnByValue: true, awaitPromise: true});
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description ?? ''}`);
    }
    return res.result?.value;
  }
  close() { try { this.ws?.close(); } catch {} }
}

async function setViewport(cdp, width, height, mobile, touch, dpr) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: dpr, mobile, screenWidth: width, screenHeight: height});
  await cdp.send('Emulation.setTouchEmulationEnabled', touch ? {enabled: true, maxTouchPoints: 5} : {enabled: false});
}

async function capturePng(cdp, filename) {
  const {data} = await cdp.send('Page.captureScreenshot', {format: 'png'});
  const buf = Buffer.from(data, 'base64');
  if (filename) fs.writeFileSync(path.join(AUDIT_DIR, filename), buf);
  return buf;
}

async function mouseClick(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', {type: 'mouseMoved', x, y});
  await cdp.send('Input.dispatchMouseEvent', {type: 'mousePressed', x, y, button: 'left', clickCount: 1});
  await sleep(40);
  await cdp.send('Input.dispatchMouseEvent', {type: 'mouseReleased', x, y, button: 'left', clickCount: 1});
}

async function touchTap(cdp, x, y) {
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y, id: 1, radiusX: 4, radiusY: 4}]});
  await sleep(45);
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}

async function touchSwipe(cdp, x1, y1, x2, y2, steps = 12) {
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: x1, y: y1, id: 1, radiusX: 4, radiusY: 4}]});
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x1 + (x2 - x1) * t, y: y1 + (y2 - y1) * t, id: 1, radiusX: 4, radiusY: 4}]});
    await sleep(18);
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}

async function clickEl(cdp, selector, useTouch = false) {
  const rect = await cdp.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({block: 'nearest', inline: 'nearest'});
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0 || r.height === 0) return null;
    return {x: r.left + r.width / 2, y: r.top + r.height / 2};
  })()`);
  if (!rect) throw new Error(`Element not visible for click: ${selector}`);
  if (useTouch) await touchTap(cdp, rect.x, rect.y);
  else await mouseClick(cdp, rect.x, rect.y);
}

async function waitForAtlasLoaded(cdp, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const st = await cdp.eval(`(() => ({
      hasCanvas: !!document.querySelector('canvas'),
      hasLoading: !!document.querySelector('.loading:not(.error)'),
      hasError: !!document.querySelector('.loading.error'),
      errorText: document.querySelector('.loading.error')?.textContent?.trim() || '',
      hasHeader: !!document.querySelector('.studio-header'),
    }))()`);
    if (st?.hasError) throw new Error(`App error overlay: ${st.errorText}`);
    if (st?.hasCanvas && !st?.hasLoading && st?.hasHeader) {
      await sleep(750);
      return;
    }
    await sleep(300);
  }
  throw new Error('Timed out waiting for atlas to load');
}

async function loadApp(cdp, url, {language = 'vi', theme = 'studio-light', clearPro = true, clearSaved = true, baseOrigin = PREVIEW_URL} = {}) {
  await cdp.send('Page.navigate', {url: 'about:blank'});
  await sleep(120);
  await cdp.send('Page.navigate', {url: baseOrigin + '/'});
  await sleep(350);
  await cdp.eval(`(() => {
    localStorage.setItem('human-atlas.language', ${JSON.stringify(language)});
    localStorage.setItem('human-atlas.theme', ${JSON.stringify(theme)});
    ${clearSaved ? "localStorage.removeItem('human-atlas.saved-structures');" : ''}
    ${clearPro ? "localStorage.removeItem('human-atlas.dev-pro-preview'); localStorage.removeItem('human-atlas.pro-license');" : ''}
  })()`);
  await cdp.send('Page.navigate', {url});
  await waitForAtlasLoaded(cdp);
}

async function waitForRafs(cdp, count = 3) {
  await cdp.eval(`new Promise(resolve => {
    let n = ${count};
    const tick = () => { if (--n <= 0) resolve(true); else requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  })`);
}

async function openShareConcept(cdp, conceptId, {baseUrl = PREVIEW_URL, keepStorage = true, view = 'three-quarter', isolate = false, waitMs = 400} = {}) {
  const target = `${baseUrl}/#ha=1&c=${conceptId}&view=${view}&i=${isolate ? 1 : 0}`;
  if (!keepStorage) {
    await loadApp(cdp, target);
  } else {
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(100);
    await cdp.send('Page.navigate', {url: target});
    await waitForAtlasLoaded(cdp);
  }
  const start = Date.now();
  while (Date.now() - start < 15000) {
    const ready = await cdp.eval(`(() => ({
      hashOk: window.location.hash.includes('c=${conceptId}'),
      hasSheet: !!document.querySelector('.detail-sheet'),
      isIsolated: !!document.querySelector('.detail-sheet.is-isolated'),
    }))()`);
    if (ready?.hashOk && ready?.hasSheet && (!isolate || ready?.isIsolated)) break;
    await sleep(150);
  }
  await waitForRafs(cdp, 3);
  if (waitMs > 0) await sleep(waitMs);
}

async function searchAndSelect(cdp, query, useTouch = true) {
  await clickEl(cdp, 'button[aria-label="Tìm kiếm giải phẫu"], button[aria-label="Search anatomy"]', useTouch);
  await sleep(280);
  await clickEl(cdp, '.search-panel input', useTouch);
  await sleep(120);
  await cdp.eval(`(() => {
    const inp = document.querySelector('.search-panel input');
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '');
      inp.dispatchEvent(new Event('input', {bubbles: true}));
    }
  })()`);
  await sleep(80);
  await cdp.send('Input.insertText', {text: query});
  await sleep(450);
  const item = await cdp.eval(`(() => {
    const items = [...document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]')];
    const first = items[0];
    if (!first) return null;
    const r = first.getBoundingClientRect();
    return {text: first.textContent.trim().replace(/\\s+/g, ' '), count: items.length, x: r.left + r.width / 2, y: r.top + r.height / 2};
  })()`);
  if (!item) throw new Error(`No search result for query: ${query}`);
  if (useTouch) await touchTap(cdp, item.x, item.y);
  else await mouseClick(cdp, item.x, item.y);
  await sleep(750);
  return item;
}

// ---------------------------------------------------------------------------
// Autonomous DOM/CSS Invariant Auditor
// ---------------------------------------------------------------------------
async function runInvariants(cdp, stateName, opts = {}) {
  const res = await cdp.eval(`((opts) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const isMobilePortrait = vw < 768 && vh > vw;
    const isMobileLandscape = vh <= 600 && vw > vh;
    const violations = [];
    const vis = el => {
      if (!el) return false;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.01 && r.width > 0.5 && r.height > 0.5;
    };
    const isSrOnly = el => {
      let cur = el;
      while (cur && cur !== document.body) {
        if (cur.classList?.contains('sr-only')) return true;
        const cs = getComputedStyle(cur);
        if (cs.position === 'absolute' && (parseFloat(cs.width) <= 2 || parseFloat(cs.height) <= 2) && cs.overflow === 'hidden') return true;
        cur = cur.parentElement;
      }
      return false;
    };
    const visibleTextInfo = root => {
      let rawText = '';
      let visibleRectCount = 0;
      let visibleText = '';
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = node.nodeValue?.trim();
        if (!txt) continue;
        const parent = node.parentElement;
        if (!parent || isSrOnly(parent)) continue;
        rawText += (rawText ? ' ' : '') + txt;
        const cs = getComputedStyle(parent);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5);
        if (rects.length > 0) {
          visibleRectCount += rects.length;
          visibleText += (visibleText ? ' ' : '') + txt;
        }
      }
      return {rawText, visibleText, visibleRectCount};
    };

    // 1. Horizontal page overflow
    if (document.documentElement.scrollWidth > vw + 1) {
      violations.push({rule: 'no-horizontal-overflow', detail: {scrollWidth: document.documentElement.scrollWidth, vw}});
    }

    // 2. Viewport containment for open panels / sheets / popovers
    const containerSels = [
      '.mobile-options-popover', '.theme-popover', '.dock-popover',
      '.detail-sheet', '.about-sheet', '.layers-panel.mobile-open',
      '.search-panel', '.saved-panel', '.pro-inspect-panel',
      '.pro-inspect-toolbar', '.landmark-studio-panel', '.pro-orientation-popover',
      '.ospe-setup-card', '.ospe-hud-bar', '.ospe-stage-card', '.ospe-summary-card',
      '.ospe-challenge-card', '.pro-activation-modal', '.offline-banner',
    ];
    const openContainers = [];
    for (const sel of containerSels) {
      for (const el of document.querySelectorAll(sel)) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        openContainers.push({sel, el, r: {l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1)}});
        if (r.left < -1.5 || r.top < -1.5 || r.right > vw + 1.5 || r.bottom > vh + 1.5) {
          violations.push({rule: 'panel-in-viewport', sel, rect: {l: r.left, t: r.top, r: r.right, b: r.bottom}, vw, vh});
        }
      }
    }

    // 3. No squished / hidden-text buttons inside open popovers/modals/sheets
    const checkBtnContainers = [
      '.mobile-options-popover', '.theme-popover', '.dock-popover',
      '.detail-sheet', '.about-sheet', '.layers-panel.mobile-open',
      '.search-panel', '.saved-panel', '.anatomy-search-results',
      '.pro-inspect-panel', '.pro-inspect-toolbar', '.peel-pill',
      '.ospe-setup-card', '.ospe-hud-bar', '.ospe-stage-card', '.ospe-summary-card',
      '.ospe-challenge-card', '.pro-activation-modal',
    ];
    for (const csel of checkBtnContainers) {
      for (const container of document.querySelectorAll(csel)) {
        if (!vis(container)) continue;
        const cr = container.getBoundingClientRect();
        const buttons = container.querySelectorAll('button, [role="menuitem"], [role="menuitemradio"], [role="option"]');
        for (const btn of buttons) {
          if (!vis(btn)) continue;
          // Ignore buttons scrolled out of sight inside an overflow container
          const r = btn.getBoundingClientRect();
          const inScrollParent = (() => {
            let p = btn.parentElement;
            while (p && p !== document.body) {
              const pcs = getComputedStyle(p);
              if (pcs.overflowY === 'auto' || pcs.overflowY === 'scroll' || pcs.overflowX === 'auto' || pcs.overflowX === 'scroll') {
                return p;
              }
              p = p.parentElement;
            }
            return null;
          })();
          if (!inScrollParent) {
            if (r.left < -1.5 || r.top < -1.5 || r.right > vw + 1.5 || r.bottom > vh + 1.5) {
              violations.push({rule: 'button-in-viewport', container: csel, text: btn.textContent.trim().slice(0, 40), rect: {l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1)}, vw, vh});
            }
          }
          // Check text visibility
          const ti = visibleTextInfo(btn);
          if (ti.rawText.length > 0 && ti.visibleRectCount === 0) {
            violations.push({rule: 'button-hidden-text', container: csel, rawText: ti.rawText.slice(0, 50), rect: {w: +r.width.toFixed(1), h: +r.height.toFixed(1)}});
          }
          // Specifically check Options popover buttons are full-width and not squished squares
          if (csel === '.mobile-options-popover' && (btn.classList.contains('theme-option') || btn.classList.contains('mobile-options-action'))) {
            if (r.width < 200) {
              violations.push({rule: 'options-button-squished', text: ti.visibleText, w: +r.width.toFixed(1), h: +r.height.toFixed(1)});
            }
            if (btn.classList.contains('theme-option')) {
              const desc = btn.querySelector('.theme-option-desc');
              const swatch = btn.querySelector('.theme-swatch-dual');
              if (!swatch || !vis(swatch)) violations.push({rule: 'theme-swatch-hidden', text: ti.visibleText});
              if (!desc || !vis(desc)) violations.push({rule: 'theme-desc-hidden', text: ti.visibleText});
            }
          }
        }
      }
    }

    // 4. Scroll container height checks
    const detailSheet = document.querySelector('.detail-sheet');
    if (vis(detailSheet) && detailSheet.getAttribute('data-detent') === 'expanded' && isMobilePortrait) {
      const ds = detailSheet.querySelector('.detail-scroll');
      const da = detailSheet.querySelector('.detail-actions');
      if (ds) {
        if (ds.clientHeight < 180) {
          violations.push({rule: 'detail-scroll-squished', clientHeight: ds.clientHeight, scrollHeight: ds.scrollHeight, minExpected: 180});
        }
        if (ds.scrollHeight < ds.clientHeight) {
          violations.push({rule: 'detail-scroll-invalid', clientHeight: ds.clientHeight, scrollHeight: ds.scrollHeight});
        }
      }
      if (da && da.getBoundingClientRect().height > 116) {
        violations.push({rule: 'detail-actions-too-tall', height: +da.getBoundingClientRect().height.toFixed(1), maxExpected: 115});
      }
    }
    if (isMobilePortrait) {
      const layersOpen = document.querySelector('.layers-panel.mobile-open .system-list');
      if (vis(layersOpen) && layersOpen.clientHeight < 150) {
        violations.push({rule: 'layers-scroll-squished', clientHeight: layersOpen.clientHeight});
      }
      const searchList = document.querySelector('.anatomy-search-results');
      if (vis(searchList) && searchList.querySelectorAll('[data-slot="combobox-item"]').length >= 3 && searchList.scrollHeight > searchList.clientHeight + 2 && searchList.clientHeight < 150) {
        violations.push({rule: 'search-results-squished', clientHeight: searchList.clientHeight, scrollHeight: searchList.scrollHeight});
      }
      const proPanel = document.querySelector('.pro-inspect-panel[data-detent="expanded"] .pro-inspect-expandable');
      if (vis(proPanel) && proPanel.clientHeight < 150) {
        violations.push({rule: 'pro-expandable-squished', clientHeight: proPanel.clientHeight});
      }
    }

    // 5. Mobile Bottom Dock exclusivity & 3D clear viewport height
    const dock = document.querySelector('.bottom-dock');
    const header = document.querySelector('.studio-header');
    const anyOverlayOpen = openContainers.some(c => !c.sel.includes('dock-popover'));
    if ((isMobilePortrait || isMobileLandscape) && anyOverlayOpen && vis(dock)) {
      violations.push({rule: 'dock-not-hidden-during-overlay', overlays: openContainers.map(c => c.sel)});
    }
    let clear3DPct = null;
    if (isMobilePortrait && header && vis(header)) {
      const hb = header.getBoundingClientRect().bottom;
      let bottomTop = vh;
      if (vis(dock) && !opts.ignoreDockHeight) bottomTop = Math.min(bottomTop, dock.getBoundingClientRect().top);
      const peekSheet = document.querySelector('.detail-sheet[data-detent="peek"], .pro-inspect-panel[data-detent="peek"]');
      if (vis(peekSheet)) bottomTop = Math.min(bottomTop, peekSheet.getBoundingClientRect().top);
      if (opts.checkClear3D) {
        clear3DPct = +((bottomTop - hb) / vh * 100).toFixed(1);
        if (clear3DPct < 65) violations.push({rule: 'clear-3d-below-65', clear3DPct});
      }
    }

    // 6. Pairwise non-overlap across independent visible panels
    const indepPanels = [];
    const indepSels = ['.layers-panel', '.detail-sheet', '.pro-inspect-panel', '.landmark-studio-panel', '.search-panel:not(.saved-panel)', '.saved-panel', '.about-sheet', '.mobile-options-popover', '.theme-popover', '.view-controls', '.peel-pill', '.pro-hd-loading-pill', '.ospe-hud-bar', '.ospe-stage-card', '.ospe-summary-card'];
    for (const sel of indepSels) {
      if (sel === '.layers-panel' && (isMobilePortrait || isMobileLandscape)) {
        const el = document.querySelector('.layers-panel.mobile-open');
        if (vis(el)) indepPanels.push({sel, el, r: el.getBoundingClientRect()});
        continue;
      }
      for (const el of document.querySelectorAll(sel)) {
        if (!vis(el)) continue;
        // Skip mobile orientation pill when a full-width mobile panel/popover intentionally sits in the top band
        if (sel === '.view-controls' && (isMobilePortrait || isMobileLandscape) && document.querySelector('.mobile-options-popover, .search-panel, .saved-panel')) continue;
        indepPanels.push({sel, el, r: el.getBoundingClientRect()});
      }
    }
    for (let i = 0; i < indepPanels.length; i++) {
      for (let j = i + 1; j < indepPanels.length; j++) {
        const a = indepPanels[i], b = indepPanels[j];
        if (a.el === b.el) continue;
        if (a.sel === '.about-sheet' || b.sel === '.about-sheet') continue;
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ox > 1.5 && oy > 1.5) {
          violations.push({rule: 'panel-overlap', a: a.sel, b: b.sel, overlapPx: {x: +ox.toFixed(1), y: +oy.toFixed(1)}});
        }
      }
    }

    // 7. Localization integrity in VI mode
    const lang = document.documentElement.lang;
    const leaked = [];
    if (lang === 'vi' && !opts.skipViLeakCheck) {
      const badExact = new Set(['Close', 'Loading', 'Loading...', 'undefined', 'NaN', '[object Object]', 'Find a structure', 'Source & credits', 'Inspect details', 'Isolate structure', 'Save structure', 'Hide this part', 'Systems', 'Reset', 'Explode anatomy']);
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const txt = node.nodeValue?.trim();
        if (!txt) continue;
        const p = node.parentElement;
        if (!p || isSrOnly(p) || p.classList?.contains('original-english') || p.classList?.contains('search-result-english') || p.classList?.contains('pro-annotation-alt') || p.classList?.contains('pro-detail-row-sub')) continue;
        if (p.closest('.technical-grid, .about-copy a, .pro-annotation-latin, .pro-facts-value')) continue;
        const cs = getComputedStyle(p);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.01) continue;
        if (badExact.has(txt)) leaked.push(txt);
      }
      if (leaked.length) violations.push({rule: 'vi-localization-leak', leaked: [...new Set(leaked)]});
    }

    return {
      vw, vh, lang,
      theme: document.documentElement.getAttribute('data-theme'),
      clear3DPct,
      detailScrollH: detailSheet?.querySelector('.detail-scroll')?.clientHeight ?? null,
      detailActionsH: detailSheet?.querySelector('.detail-actions') ? +detailSheet.querySelector('.detail-actions').getBoundingClientRect().height.toFixed(1) : null,
      violations,
    };
  })(${JSON.stringify(opts)})`);

  return res;
}

// ---------------------------------------------------------------------------
// Main Autonomous Crawler
// ---------------------------------------------------------------------------
async function main() {
  const chromePath = findBrowserExecutable();
  console.log('Using browser:', chromePath);
  console.log('Audit output directory (outside Git):', AUDIT_DIR);

  const report = {
    startedAt: new Date().toISOString(),
    auditDir: AUDIT_DIR,
    statesChecked: 0,
    passedStates: 0,
    failedStates: 0,
    errors: {consoleErrors: [], pageErrors: [], logErrors: [], httpErrors: [], networkFailures: []},
    states: [],
    interactions: [],
  };

  let previewProc = null, devProc = null, chromeProc = null, cdp = null;
  let currentPhase = 'init';

  const checkState = async (name, screenshotFile = null, opts = {}) => {
    await sleep(opts.waitMs ?? 120);
    const inv = await runInvariants(cdp, name, opts);
    if (screenshotFile) await capturePng(cdp, screenshotFile);
    const pass = inv.violations.length === 0;
    report.statesChecked++;
    if (pass) report.passedStates++; else report.failedStates++;
    report.states.push({name, pass, screenshot: screenshotFile, ...inv});
    const extra = [
      inv.clear3DPct != null ? `3D=${inv.clear3DPct}%` : null,
      inv.detailScrollH != null && inv.detailScrollH > 0 ? `scrollH=${inv.detailScrollH}px` : null,
      inv.detailActionsH != null && inv.detailActionsH > 0 ? `actH=${inv.detailActionsH}px` : null,
    ].filter(Boolean).join(' ');
    console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}${extra ? ' (' + extra + ')' : ''}${pass ? '' : ' -> ' + JSON.stringify(inv.violations)}`);
    return inv;
  };

  const recordInteraction = (name, pass, details) => {
    report.interactions.push({name, pass, details});
    console.log(`[${pass ? 'PASS' : 'FAIL'}] interaction: ${name} -> ${JSON.stringify(details)}`);
    if (!pass) report.failedStates++;
  };

  try {
    console.log('Starting vite preview on', PREVIEW_URL);
    previewProc = spawn(
      process.execPath,
      [path.join(REPO_DIR, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'],
      {cwd: REPO_DIR, stdio: ['ignore', 'pipe', 'pipe']}
    );
    await waitForHttp(PREVIEW_URL, 20000);

    chromeProc = spawn(chromePath, [
      '--headless=new', '--no-sandbox', '--disable-gpu-sandbox',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist',
      '--disable-dev-shm-usage', '--disable-background-networking',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${CHROME_PROFILE}`,
      '--window-size=1440,900', 'about:blank',
    ], {stdio: ['ignore', 'pipe', 'pipe']});
    await waitForHttp(`http://127.0.0.1:${DEBUG_PORT}/json/list`, 15000);
    const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
    const pageTarget = targets.find(t => t.type === 'page') ?? targets[0];
    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');

    cdp.on('Runtime.consoleAPICalled', p => {
      const text = (p.args || []).map(a => a.value ?? a.description ?? '').join(' ');
      if (p.type === 'error') report.errors.consoleErrors.push({phase: currentPhase, text});
      else if (p.type === 'warning' && /THREE\.WebGLProgram|Shader Error|GL_INVALID|INVALID_OPERATION|WebGL/i.test(text)) {
        report.errors.consoleErrors.push({phase: currentPhase, severity: 'webgl-warning', text});
      }
    });
    cdp.on('Runtime.exceptionThrown', p => {
      report.errors.pageErrors.push({phase: currentPhase, text: p.exceptionDetails?.exception?.description || p.exceptionDetails?.text});
    });
    cdp.on('Log.entryAdded', p => {
      if (p.entry?.level === 'error') report.errors.logErrors.push({phase: currentPhase, source: p.entry.source, text: p.entry.text, url: p.entry.url});
    });
    const glbResponses = [];
    const loadedChunkIndices = new Set();
    cdp.on('Network.responseReceived', p => {
      const respUrl = p.response?.url || '';
      if (p.response?.status >= 400) report.errors.httpErrors.push({phase: currentPhase, status: p.response.status, url: respUrl});
      if (/\/models\/high-lod\/.*\.glb/i.test(respUrl)) {
        glbResponses.push({phase: currentPhase, status: p.response.status, url: respUrl});
      }
      const cm = respUrl.match(/\/models\/body-(\d+)\.bin(?:\.gz)?(?:\?|$)/i);
      if (cm && p.response?.status === 200) loadedChunkIndices.add(Number(cm[1]));
    });
    const waitForChunkLoaded = async (chunkIdx, timeoutMs = 15000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const netOk = loadedChunkIndices.has(chunkIdx);
        const domReady = await cdp.eval(`(() => {
          const loading = document.querySelector('.loading:not(.error)');
          if (loading) return false;
          const notes = [...document.querySelectorAll('.detail-sheet .context-note')].map(el => el.textContent || '');
          return !notes.some(t => /Đã tải|Loaded/i.test(t));
        })()`);
        if (netOk && domReady) return true;
        await sleep(120);
      }
      return false;
    };
    const waitForGlbResponse = async (filename, timeoutMs = 15000, fromIndex = 0) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        const hit = glbResponses.slice(fromIndex).find(g => g.url.endsWith('/' + filename));
        if (hit) return hit;
        await sleep(150);
      }
      return null;
    };
    cdp.on('Network.loadingFailed', p => {
      if (p.errorText === 'net::ERR_ABORTED' || p.canceled) return;
      report.errors.networkFailures.push({phase: currentPhase, errorText: p.errorText, type: p.type});
    });

    // =======================================================================
    // 1. MOBILE PORTRAIT 390x844 (touch: true)
    // =======================================================================
    await setViewport(cdp, 390, 844, true, true, 2);

    // 1.1 Default VI light + EN + VI dark
    currentPhase = '390-default-vi-light';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light'});
    const defLightPng = await capturePng(cdp);
    const cCheck = analyzeCanvasCentroid(defLightPng, {left: 0, top: 56, right: 390, bottom: 778, vw: 390, vh: 844});
    recordInteraction('390x844: real 3D WebGL render', cCheck.uniqueColors > 20 && cCheck.nonBgRatio > 0.02, cCheck);
    await checkState('390x844: Default VI (studio-light)', 'm390-01-default-light.png', {checkClear3D: true});

    // 1.2 Options popover light (check all 5 themes with swatch + name + desc + check + About button)
    currentPhase = '390-options-light';
    await clickEl(cdp, '.mobile-options-trigger', true);
    await checkState('390x844: Options popover (studio-light)', 'm390-02-options-light.png', {waitMs: 250});

    // Switch to EN inside Options popover & verify
    await clickEl(cdp, '.mobile-options-popover button[aria-label="English"]', true);
    await sleep(220);
    await checkState('390x844: Options popover (EN)', null);
    await clickEl(cdp, '.mobile-options-trigger', true);
    await checkState('390x844: Default EN (studio-light)', 'm390-03-default-en.png', {waitMs: 200});

    // Reopen Options -> switch back VI -> switch cinematic-dark
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.mobile-options-popover button[aria-label="Tiếng Việt"]', true);
    await sleep(180);
    await clickEl(cdp, '.mobile-options-popover .theme-option:nth-of-type(2)', true);
    await sleep(350);
    await checkState('390x844: Options popover (cinematic-dark)', 'm390-04-options-dark.png');
    await clickEl(cdp, '.mobile-options-trigger', true);
    await checkState('390x844: Default VI (cinematic-dark)', 'm390-05-default-dark.png', {checkClear3D: true, waitMs: 250});

    // About sheet in dark theme & light theme
    currentPhase = '390-about';
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.mobile-options-popover .mobile-options-action', true);
    await checkState('390x844: About sheet (cinematic-dark)', 'm390-06-about-dark.png', {waitMs: 400});
    await clickEl(cdp, '.about-sheet [data-slot="sheet-close"]', true);
    await sleep(300);

    // Switch back to studio-light
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.mobile-options-popover .theme-option:nth-of-type(1)', true);
    await sleep(250);
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(180);

    // 1.3 Layers sheet (presets + toggle + scroll 15 systems)
    currentPhase = '390-layers';
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await checkState('390x844: Layers sheet open', 'm390-07-layers.png', {waitMs: 320});
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(2)', true); // Skeleton
    await sleep(200);
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(3)', true); // Organs
    await sleep(200);
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(1)', true); // All
    await sleep(200);
    await clickEl(cdp, '.layers-panel .system-row:first-of-type [data-slot="switch"]', true);
    await sleep(150);
    await clickEl(cdp, '.layers-panel .system-row:first-of-type [data-slot="switch"]', true);
    await cdp.eval(`(() => { const s = document.querySelector('.layers-panel .system-list'); if (s) s.scrollTop = s.scrollHeight; })()`);
    await checkState('390x844: Layers scrolled to bottom', null, {waitMs: 200});
    await clickEl(cdp, 'button[aria-label="Đóng các hệ cơ quan"]', true);
    await sleep(220);

    // 1.4 Explode popover (40% + visible track)
    currentPhase = '390-explode';
    await clickEl(cdp, '.bottom-dock button[aria-label="Tách giải phẫu"]', true);
    await sleep(280);
    const sliderInfo = await cdp.eval(`(() => {
      const tr = document.querySelector('.dock-explode-popover [data-slot="slider-track"]')?.getBoundingClientRect();
      const th = document.querySelector('.dock-explode-popover [data-slot="slider-thumb"]')?.getBoundingClientRect();
      return tr ? {track: {l: tr.left, y: tr.top + tr.height / 2, w: tr.width, h: tr.height}, thumb: {x: (th?.left ?? tr.left) + (th?.width ?? 16) / 2, y: tr.top + tr.height / 2}} : null;
    })()`);
    await touchSwipe(cdp, sliderInfo.thumb.x, sliderInfo.thumb.y, sliderInfo.track.l + sliderInfo.track.w * 0.40, sliderInfo.track.y, 12);
    await sleep(700);
    const expPng = await capturePng(cdp);
    const expOut = await cdp.eval(`document.querySelector('.dock-explode-popover output')?.textContent?.trim()`);
    const expDiff = diffPngRegion(defLightPng, expPng, {left: 0, top: 60, right: 390, bottom: 580, vw: 390, vh: 844});
    recordInteraction('390x844: Explode 40% & visible track', sliderInfo.track.h >= 3 && parseInt(expOut, 10) >= 35 && parseInt(expOut, 10) <= 45 && expDiff > 0.02, {trackH: sliderInfo.track.h, out: expOut, diff: expDiff});
    await checkState('390x844: Explode popover ~40%', 'm390-08-explode.png');
    await touchSwipe(cdp, sliderInfo.track.l + sliderInfo.track.w * 0.40, sliderInfo.track.y, sliderInfo.track.l + 1, sliderInfo.track.y, 10);
    await sleep(350);
    await clickEl(cdp, '.dock-explode-popover .dock-popover-close', true);
    await sleep(200);

    // 1.5 Camera popover (5 presets + P·T flip + Pan + Reset)
    currentPhase = '390-camera';
    await clickEl(cdp, '.bottom-dock button[aria-label="Điều khiển góc nhìn"]', true);
    await checkState('390x844: Camera popover open', 'm390-09-camera.png', {waitMs: 250});
    await clickEl(cdp, '.dock-view-presets button[aria-label="Góc nhìn phía trước"]', true);
    await sleep(650);
    const orientAnt = await cdp.eval(`[...document.querySelectorAll('.orientation-indicator span')].map(s=>s.textContent.trim()).join('|')`);
    await clickEl(cdp, '.bottom-dock button[aria-label="Điều khiển góc nhìn"]', true);
    await sleep(250);
    await clickEl(cdp, '.dock-view-presets button[aria-label="Góc nhìn phía sau"]', true);
    let orientPost = '';
    for (let attempt = 0; attempt < 12; attempt++) {
      await sleep(200);
      orientPost = await cdp.eval(`[...document.querySelectorAll('.orientation-indicator span')].map(s=>s.textContent.trim()).join('|')`);
      if (orientPost === 'T|P') break;
    }
    recordInteraction('390x844: Orientation flips P|T -> T|P', orientAnt === 'P|T' && orientPost === 'T|P', {orientAnt, orientPost});
    await clickEl(cdp, '.bottom-dock button[aria-label="Điều khiển góc nhìn"]', true);
    await sleep(200);
    await clickEl(cdp, '.dock-mode-btn', true);
    await sleep(150);
    await clickEl(cdp, '.dock-popover-close', true);
    await sleep(180);
    const prePan = await capturePng(cdp);
    await touchSwipe(cdp, 195, 440, 195, 240, 10);
    await sleep(450);
    const postPan = await capturePng(cdp);
    recordInteraction('390x844: Pan moves 3D model', diffPngRegion(prePan, postPan, {left: 0, top: 80, right: 390, bottom: 740, vw: 390, vh: 844}) > 0.02, {diff: diffPngRegion(prePan, postPan, {left: 0, top: 80, right: 390, bottom: 740, vw: 390, vh: 844})});
    await clickEl(cdp, '.bottom-dock button[aria-label="Đặt lại góc nhìn và các lớp"]', true);
    await sleep(500);

    // 1.6 Saved empty -> Search VI & EN -> Detail Sheet Peek (single & multi)
    currentPhase = '390-saved-empty';
    await clickEl(cdp, 'button[aria-label="Cấu trúc đã lưu"]', true);
    await checkState('390x844: Saved panel (empty)', 'm390-10-saved-empty.png', {waitMs: 250});
    await clickEl(cdp, 'button[aria-label="Đóng bảng"]', true);
    await sleep(200);

    currentPhase = '390-search-vi';
    await clickEl(cdp, 'button[aria-label="Tìm kiếm giải phẫu"]', true);
    await sleep(250);
    await clickEl(cdp, '.search-panel input', true);
    await cdp.send('Input.insertText', {text: 'xương vai'});
    await sleep(450);
    await checkState('390x844: Search VI ("xương vai")', 'm390-11-search-vi.png');
    const pickedScap = await cdp.eval(`(() => { const el = document.querySelector('.anatomy-search-results [data-slot="combobox-item"]'); if (!el) return null; const r = el.getBoundingClientRect(); return {x: r.left + r.width/2, y: r.top + r.height/2, text: el.textContent.trim()}; })()`);
    await touchTap(cdp, pickedScap.x, pickedScap.y);
    await sleep(750);
    await checkState('390x844: Detail Sheet Peek (single part)', 'm390-12-detail-peek-single.png', {checkClear3D: true});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Lưu cấu trúc"]', true);
    await sleep(200);

    // Search EN "femur"
    currentPhase = '390-search-en';
    await searchAndSelect(cdp, 'femur', true);
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Lưu cấu trúc"]', true);
    await sleep(200);

    // Saved with >=2 entries -> open, remove 1, reopen 1
    currentPhase = '390-saved-filled';
    await clickEl(cdp, 'button[aria-label="Cấu trúc đã lưu"]', true);
    await checkState('390x844: Saved panel (2 entries)', 'm390-13-saved-filled.png', {waitMs: 280});
    await clickEl(cdp, '.saved-structure-row:last-of-type .saved-structure-remove', true);
    await sleep(200);
    await clickEl(cdp, '.saved-structure-row:first-of-type .saved-structure-open', true);
    await sleep(750);

    // Multi-part organ: Heart (FMA7088) Peek + Expanded Free + Pro lock card inside detail-scroll
    currentPhase = '390-heart-free';
    await openShareConcept(cdp, 'FMA7088');
    await checkState('390x844: Detail Sheet Peek (Heart multi-part)', 'm390-14-detail-peek-heart.png', {checkClear3D: true});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
    await sleep(350);
    await checkState('390x844: Detail Sheet Expanded (Free)', 'm390-15-detail-expanded-free.png');
    await clickEl(cdp, '.detail-primary-inspect', true);
    await sleep(350);
    const lockInsideScroll = await cdp.eval(`!!document.querySelector('.detail-scroll .pro-lock-card')`);
    recordInteraction('390x844: Pro upsell card sits inside .detail-scroll', lockInsideScroll, {lockInsideScroll});
    await checkState('390x844: Detail Sheet Expanded (Free + Pro notice)', 'm390-16-detail-expanded-upsell.png');
    // Test Isolate button
    await clickEl(cdp, '.detail-primary-isolate', true);
    await sleep(350);
    await checkState('390x844: Detail Sheet Expanded (Isolated)', 'm390-17-detail-isolated.png');
    await clickEl(cdp, '.detail-primary-isolate', true); // back to surrounding
    await sleep(250);
    // Open a member part of Heart to test Hide & Undo Hide
    await cdp.eval(`(() => { const s = document.querySelector('.detail-scroll'); const btn = s?.querySelector('.member-list button'); if (btn) btn.scrollIntoView({block:'center'}); })()`);
    await sleep(150);
    await clickEl(cdp, '.member-list button:first-of-type', true);
    await sleep(350);
    await clickEl(cdp, '.detail-actions button[aria-label="Ẩn mảnh này"]', true);
    await sleep(350);
    await checkState('390x844: After Hide part (Undo visible)', 'm390-18-detail-after-hide.png');
    await clickEl(cdp, '.detail-actions button[aria-label="Hoàn tác ẩn"]', true);
    await sleep(250);

    // 1.7 Production Pro Preview persistence (?pro=1 -> reload bare / -> Options shows "Tắt Pro preview")
    currentPhase = '390-pro-persistence';
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/`});
    await waitForAtlasLoaded(cdp);
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(250);
    const hasDisableBtn = await cdp.eval(`!!document.querySelector('.mobile-options-popover')?.textContent?.includes('Tắt Pro preview')`);
    recordInteraction('390x844: ?pro=1 persists across reload & Options shows Tắt Pro preview', hasDisableBtn, {hasDisableBtn});
    await checkState('390x844: Options popover (Pro preview active)', 'm390-19-options-pro.png');
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);

    // Detail Sheet Expanded in Pro mode (Heart with member list)
    await openShareConcept(cdp, 'FMA7088');
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
    await sleep(350);
    await checkState('390x844: Detail Sheet Expanded (Pro mode)', 'm390-20-detail-expanded-pro.png');

    // Pro Inspect 3 archetypes: FMA24474 (bone), FMA34677 (muscle), FMA7088 (multi-part organ)
    const archetypes = [
      {id: 'FMA24474', label: 'bone-femur'},
      {id: 'FMA34677', label: 'muscle-deltoid'},
      {id: 'FMA7088', label: 'organ-heart'},
    ];
    for (const arch of archetypes) {
      currentPhase = `390-pro-inspect-${arch.label}`;
      await openShareConcept(cdp, arch.id);
      await clickEl(cdp, '.detail-peek-primary', true);
      await sleep(1100);
      await checkState(`390x844: Pro Inspect Peek (${arch.id} ${arch.label})`, `m390-pro-${arch.label}-peek.png`, {checkClear3D: true});
      await clickEl(cdp, '.pro-mobile-head-actions button:first-child', true);
      await sleep(350);
      await checkState(`390x844: Pro Inspect Expanded (${arch.id} ${arch.label})`, `m390-pro-${arch.label}-expanded.png`);
      // Toggle pins & related ghosts if present
      await clickEl(cdp, '.pro-mobile-quick-bar button:first-child', true);
      await sleep(200);
      const hasGhostBtn = await cdp.eval(`!!document.querySelector('.pro-ghost-bones-btn')`);
      if (hasGhostBtn) {
        await clickEl(cdp, '.pro-ghost-bones-btn', true);
        await sleep(250);
      }
      // Select a row if present
      const hasRow = await cdp.eval(`!!document.querySelector('.pro-detail-row')`);
      if (hasRow) {
        await clickEl(cdp, '.pro-detail-row:first-of-type', true);
        await sleep(250);
      }
      await clickEl(cdp, '.pro-mobile-exit-btn', true);
      await sleep(350);
    }

    // Disable Pro preview via Options button & verify reverted to Free
    await loadApp(cdp, `${PREVIEW_URL}/`, {language: 'vi', theme: 'studio-light', clearPro: false});
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.mobile-options-popover .mobile-options-action.is-active', true);
    await sleep(200);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/`});
    await waitForAtlasLoaded(cdp);
    const proAfterDisable = await cdp.eval(`localStorage.getItem('human-atlas.dev-pro-preview')`);
    recordInteraction('390x844: Tắt Pro preview clears persistence', proAfterDisable === '0', {proAfterDisable});

    // Verify ?pro=1 then ?pro=0 clears persistence
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {clearPro: true});
    await loadApp(cdp, `${PREVIEW_URL}/?pro=0`, {clearPro: false});
    const proAfterZero = await cdp.eval(`localStorage.getItem('human-atlas.dev-pro-preview')`);
    recordInteraction('390x844: ?pro=0 turns Pro preview OFF', proAfterZero === '0', {proAfterZero});

    // =======================================================================
    // 2. MOBILE LANDSCAPE 844x390 (touch: true)
    // =======================================================================
    await setViewport(cdp, 844, 390, true, true, 2);
    currentPhase = '844-landscape';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light'});
    await checkState('844x390: Default VI (studio-light)', 'm844-01-default.png');
    await clickEl(cdp, '.mobile-options-trigger', true);
    await checkState('844x390: Options popover', 'm844-02-options.png', {waitMs: 250});
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await checkState('844x390: Layers right drawer', 'm844-03-layers.png', {waitMs: 280});
    await clickEl(cdp, 'button[aria-label="Đóng các hệ cơ quan"]', true);
    await sleep(200);
    await clickEl(cdp, 'button[aria-label="Tìm kiếm giải phẫu"]', true);
    await sleep(250);
    await checkState('844x390: Search right drawer', 'm844-04-search.png');
    await clickEl(cdp, 'button[aria-label="Đóng tìm kiếm"]', true);
    await sleep(200);
    await openShareConcept(cdp, 'FMA24474');
    await checkState('844x390: Detail Sheet drawer (Free)', 'm844-05-detail-free.png');
    await clickEl(cdp, '.detail-primary-inspect', true);
    await checkState('844x390: Detail Sheet drawer (Free + Pro notice)', 'm844-06-detail-upsell.png', {waitMs: 250});
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'cinematic-dark'});
    await openShareConcept(cdp, 'FMA24474', {keepStorage: true});
    await clickEl(cdp, '.detail-primary-inspect', true);
    await sleep(1000);
    await checkState('844x390: Pro Inspect dark (FMA24474)', 'm844-07-pro-dark.png');
    await clickEl(cdp, '.pro-mobile-exit-btn', true);
    await sleep(300);

    // =======================================================================
    // 3. COMPACT DESKTOP 1042x654
    // =======================================================================
    await setViewport(cdp, 1042, 654, false, false, 1);
    currentPhase = '1042-desktop';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light'});
    await checkState('1042x654: Default VI', 'd1042-01-default.png');
    await clickEl(cdp, '.theme-picker-trigger', false);
    await checkState('1042x654: Theme popover', 'd1042-02-theme-popover.png', {waitMs: 220});
    await clickEl(cdp, '.theme-picker-trigger', false);
    await sleep(180);
    await openShareConcept(cdp, 'FMA24474');
    await checkState('1042x654: Detail Sheet (Free)', 'd1042-03-detail-free.png');
    await clickEl(cdp, '.detail-primary-inspect', false);
    await checkState('1042x654: Detail Sheet (Free + Pro notice)', 'd1042-04-detail-upsell.png', {waitMs: 250});
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'cinematic-dark'});
    await openShareConcept(cdp, 'FMA34677', {keepStorage: true});
    await clickEl(cdp, '.detail-primary-inspect', false);
    await sleep(1000);
    await checkState('1042x654: Pro Inspect dark (FMA34677 muscle)', 'd1042-05-pro-muscle-dark.png');

    // =======================================================================
    // 4. STANDARD DESKTOP 1440x900 (+ LandmarkStudio ?studio=1 on dev server)
    // =======================================================================
    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = '1440-desktop';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light'});
    await checkState('1440x900: Default VI', 'd1440-01-default.png');
    await clickEl(cdp, 'button[aria-label="Giới thiệu atlas"]', false);
    await checkState('1440x900: About sheet', 'd1440-02-about.png', {waitMs: 700});
    await clickEl(cdp, '.about-sheet [data-slot="sheet-close"]', false);
    await sleep(250);
    await openShareConcept(cdp, 'FMA24474');
    await checkState('1440x900: Detail Sheet', 'd1440-03-detail.png');
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light'});
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true});
    await clickEl(cdp, '.detail-primary-inspect', false);
    await sleep(1000);
    await checkState('1440x900: Pro Inspect (FMA7088 heart)', 'd1440-04-pro-heart.png');

    // Isolate true-tissue-color & neck muscle close-up verification (light & dark themes)
    currentPhase = '1440-neck-isolate-light';
    // Crop strictly to the 3D viewport center, excluding Layers panel, Detail Sheet, and Bottom Dock
    const neckSampleRect = {left: 420, top: 160, right: 860, bottom: 630, vw: 1440, vh: 900};
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'FMA13408', {keepStorage: true, waitMs: 900});
    await capturePng(cdp, 'd1440-06-neck-before-isolate-light.png');
    await clickEl(cdp, '.detail-primary-isolate', false);
    await sleep(750);
    const neckIsoLightPng = await capturePng(cdp, 'd1440-07-neck-isolated-light.png');
    const neckIsoLightStats = analyzeIsolatedTissueColor(neckIsoLightPng, neckSampleRect);
    recordInteraction(
      '1440x900: Isolated neck muscle (studio-light) preserves true red-brown tissue color',
      neckIsoLightStats.fgCount > 200 && neckIsoLightStats.meanR > neckIsoLightStats.meanG + 18 && neckIsoLightStats.meanR > neckIsoLightStats.meanB + 20 && neckIsoLightStats.warmRedRatio > 0.55,
      neckIsoLightStats,
    );

    currentPhase = '1440-neck-isolate-dark';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await openShareConcept(cdp, 'FMA13408', {keepStorage: true, waitMs: 900});
    await capturePng(cdp, 'd1440-08-neck-before-isolate-dark.png');
    await clickEl(cdp, '.detail-primary-isolate', false);
    await sleep(750);
    const neckIsoDarkPng = await capturePng(cdp, 'd1440-09-neck-isolated-dark.png');
    const neckIsoDarkStats = analyzeIsolatedTissueColor(neckIsoDarkPng, neckSampleRect);
    recordInteraction(
      '1440x900: Isolated neck muscle (cinematic-dark) preserves true red-brown tissue color',
      neckIsoDarkStats.fgCount > 200 && neckIsoDarkStats.meanR > neckIsoDarkStats.meanG + 14 && neckIsoDarkStats.meanR > neckIsoDarkStats.meanB + 16 && neckIsoDarkStats.warmRedRatio > 0.50,
      neckIsoDarkStats,
    );
    // Exit isolate and confirm clean transition back
    await clickEl(cdp, '.detail-primary-isolate', false);
    await sleep(500);

    // Transition straight from Isolate into Pro Inspect (dark theme)
    currentPhase = '1440-neck-pro-inspect-dark';
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(100);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA13408&view=anterior&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(700);
    await clickEl(cdp, '.detail-primary-inspect', false);
    await sleep(1100);
    const neckProDarkPng = await capturePng(cdp, 'd1440-10-neck-pro-inspect-dark.png');
    const neckProDarkStats = analyzeIsolatedTissueColor(neckProDarkPng, neckSampleRect);
    recordInteraction(
      '1440x900: Pro Inspect from Isolate (cinematic-dark) preserves true red-brown muscle color',
      neckProDarkStats.fgCount > 200 && neckProDarkStats.meanR > neckProDarkStats.meanG + 14 && neckProDarkStats.meanR > neckProDarkStats.meanB + 16 && neckProDarkStats.warmRedRatio > 0.45,
      neckProDarkStats,
    );

    // =======================================================================
    // 4B. MULTI-REGION BIOLOGICAL PBR VISUAL AUDIT (6 anatomical regions)
    // =======================================================================
    const regionRect = {left: 360, top: 130, right: 1000, bottom: 720, vw: 1440, vh: 900};

    // Region 1: Skull (light & dark)
    currentPhase = 'region-01-skull-light';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA46565&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    const skullLightPng = await capturePng(cdp, 'region-01a-skull-light.png');
    const skullLightStats = analyzeIsolatedTissueColor(skullLightPng, regionRect);

    currentPhase = 'region-01-skull-dark';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA46565&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    await capturePng(cdp, 'region-01b-skull-dark.png');

    // Region 2: Thorax — Costal Cartilage vs Ribs (light) & Heart + Lungs (light)
    currentPhase = 'region-02a-thorax-cartilage';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7591&view=anterior&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(850);
    const cartIsoPng = await capturePng(cdp, 'region-02a-costal-cartilage-iso.png');
    const cartIsoStats = analyzeIsolatedTissueColor(cartIsoPng, regionRect);
    // Region 2B: ribs + costal cartilages together in Skeleton preset focused on costal cartilage
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7591&view=three-quarter&i=0`});
    await waitForAtlasLoaded(cdp);
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(2)', false); // Skeleton preset
    await sleep(300);
    await clickEl(cdp, 'button[aria-label="Đưa phần đang chọn vào giữa khung nhìn"]', false);
    await sleep(350);
    for (let k = 0; k < 6; k++) { await clickEl(cdp, 'button[aria-label="Phóng to"]', false); await sleep(60); }
    await sleep(450);
    await capturePng(cdp, 'region-02b-thorax-ribs-cartilage-light.png');

    // Region 2C: Thorax — Heart + Lungs (Organs preset, light)
    currentPhase = 'region-02c-thorax-heart-lungs';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7088&view=anterior&i=0`});
    await waitForAtlasLoaded(cdp);
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(3)', false); // Organs preset
    await sleep(300);
    await clickEl(cdp, 'button[aria-label="Đưa phần đang chọn vào giữa khung nhìn"]', false);
    await sleep(300);
    for (let k = 0; k < 6; k++) { await clickEl(cdp, 'button[aria-label="Phóng to"]', false); await sleep(60); }
    await sleep(450);
    await capturePng(cdp, 'region-02c-thorax-heart-lungs-light.png');

    // Region 3: Brain (light) & Nervous System (dark)
    currentPhase = 'region-03a-brain-light';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA50801&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    const brainLightPng = await capturePng(cdp, 'region-03a-brain-light.png');
    const brainLightStats = analyzeIsolatedTissueColor(brainLightPng, regionRect);

    currentPhase = 'region-03b-nervous-dark';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7157&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    await capturePng(cdp, 'region-03b-nervous-dark.png');

    // Region 4: Abdomen — Liver (light) & Stomach/Organs (dark)
    currentPhase = 'region-04a-liver-light';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7197&view=anterior&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    await capturePng(cdp, 'region-04a-abdomen-liver-light.png');

    currentPhase = 'region-04b-abdomen-dark';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7148&view=anterior&i=0`});
    await waitForAtlasLoaded(cdp);
    await sleep(500);
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(3)', false);
    await sleep(300);
    await clickEl(cdp, 'button[aria-label="Đưa phần đang chọn vào giữa khung nhìn"]', false);
    await sleep(300);
    for (let k = 0; k < 5; k++) { await clickEl(cdp, 'button[aria-label="Phóng to"]', false); await sleep(60); }
    await sleep(450);
    await capturePng(cdp, 'region-04b-abdomen-viscera-dark.png');

    // Region 5: Joint & Limb — Femur Pro Inspect (light) & Connective Tendon (light)
    currentPhase = 'region-05a-femur-pro-light';
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA24474&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(700);
    const femurIsoLightPng = await capturePng(cdp, 'region-05a-femur-iso-light.png');
    const femurIsoStats = analyzeIsolatedTissueColor(femurIsoLightPng, regionRect);
    await clickEl(cdp, '.detail-primary-inspect', false);
    await sleep(1050);
    await capturePng(cdp, 'region-05b-femur-pro-light.png');

    currentPhase = 'region-05c-connective-dark';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await cdp.send('Page.navigate', {url: 'about:blank'});
    await sleep(80);
    await cdp.send('Page.navigate', {url: `${PREVIEW_URL}/#ha=1&c=FMA7145&view=three-quarter&i=1`});
    await waitForAtlasLoaded(cdp);
    await sleep(900);
    await capturePng(cdp, 'region-05c-connective-dark.png');

    // Quantitative check: Costal cartilage must read cooler (higher B-R delta) than cortical bone (femur / skull)
    const cartCool = cartIsoStats.meanB - cartIsoStats.meanR;
    const boneCool = femurIsoStats.meanB - femurIsoStats.meanR;
    recordInteraction(
      '1440x900: PBR Cartilage separates cooler than cortical Bone',
      cartIsoStats.fgCount > 200 && femurIsoStats.fgCount > 200 && cartCool > boneCool + 12,
      {cartCool: +cartCool.toFixed(1), boneCool: +boneCool.toFixed(1), cartRgb: [cartIsoStats.meanR, cartIsoStats.meanG, cartIsoStats.meanB], boneRgb: [femurIsoStats.meanR, femurIsoStats.meanG, femurIsoStats.meanB], skullFg: skullLightStats.fgCount, brainFg: brainLightStats.fgCount},
    );

    // Quick RAF responsiveness check (10 frames)
    const rafCheck = await cdp.eval(`new Promise(resolve => {
      const ts = [];
      const step = now => { ts.push(now); if (ts.length >= 11) { const d = ts.slice(1).map((t, i) => t - ts[i]); resolve({frames: d.length, avgMs: +(d.reduce((a,b)=>a+b,0)/d.length).toFixed(1), maxMs: +Math.max(...d).toFixed(1)}); } else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    })`);
    recordInteraction('1440x900: RAF loop responsive (10 frames)', rafCheck.frames === 10 && rafCheck.maxMs < 2000, rafCheck);

    // =======================================================================
    // 4C. BATCH 2B DEEP VERIFICATION: Search (VI/EN), Save/Unsave, Layers 15,
    //     Long Vietnamese Names, Miniature Isolate, High-LOD GLB Pro Inspect,
    //     Theme/Language Live Switch & 6 Dedicated 3D Context Screenshots
    // =======================================================================
    const b2bSearches = [
      {lang: 'vi', query: 'dây thần kinh lang thang', expectMatch: /lang thang|vagus/i},
      {lang: 'en', query: 'vagus nerve', expectMatch: /vagus/i},
      {lang: 'vi', query: 'ốc tai', expectMatch: /ốc tai|cochlea/i},
      {lang: 'en', query: 'cochlea', expectMatch: /cochlea/i},
      {lang: 'vi', query: 'tuyến giáp', expectMatch: /tuyến giáp|thyroid/i},
      {lang: 'en', query: 'thyroid gland', expectMatch: /thyroid/i},
      {lang: 'vi', query: 'phế quản', expectMatch: /phế quản|bronch/i},
      {lang: 'en', query: 'bronchus', expectMatch: /bronch/i},
      {lang: 'vi', query: 'hạch bạch huyết', expectMatch: /hạch|lymph/i},
      {lang: 'en', query: 'lymph node', expectMatch: /lymph/i},
      {lang: 'vi', query: 'van hai lá', expectMatch: /van hai lá|mitral/i},
      {lang: 'en', query: 'mitral valve', expectMatch: /mitral/i},
    ];
    currentPhase = 'b2b-search-vi-en';
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearSaved: true, clearPro: true});
    for (const s of b2bSearches.filter(x => x.lang === 'vi')) {
      const picked = await searchAndSelect(cdp, s.query, true);
      const hasRawLeak = /\b(ZA|ZB)_?[A-Z0-9_]{2,}|undefined|NaN\b/.test(picked.text);
      recordInteraction(`B2B Search VI "${s.query}"`, s.expectMatch.test(picked.text) && !hasRawLeak, picked);
      await checkState(`390x844: B2B Search picked (${s.query})`, null, {checkClear3D: true});
    }
    // Save & Unsave badge check on last picked structure
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Lưu cấu trúc"]', true);
    await sleep(200);
    const savedBadge1 = await cdp.eval(`document.querySelector('button[aria-label="Cấu trúc đã lưu"] .action-badge')?.textContent?.trim() || ''`);
    await clickEl(cdp, 'button[aria-label="Cấu trúc đã lưu"]', true);
    await sleep(220);
    await clickEl(cdp, '.saved-structure-row:first-of-type .saved-structure-remove', true);
    await sleep(200);
    const savedBadgeAfter = await cdp.eval(`document.querySelector('button[aria-label="Cấu trúc đã lưu"] .action-badge')?.textContent?.trim() || ''`);
    recordInteraction('B2B Saved badge increments and removes cleanly', savedBadge1 === '1' && savedBadgeAfter === '', {savedBadge1, savedBadgeAfter});
    await clickEl(cdp, 'button[aria-label="Đóng bảng"]', true);
    await sleep(180);

    // Switch to EN and run EN searches
    await loadApp(cdp, PREVIEW_URL, {language: 'en', theme: 'studio-light', clearSaved: true, clearPro: true});
    for (const s of b2bSearches.filter(x => x.lang === 'en')) {
      const picked = await searchAndSelect(cdp, s.query, true);
      const hasRawLeak = /\b(ZA|ZB)_?[A-Z0-9_]{2,}|undefined|NaN\b/.test(picked.text);
      recordInteraction(`B2B Search EN "${s.query}"`, s.expectMatch.test(picked.text) && !hasRawLeak, picked);
    }

    // Long Vietnamese names + Peek/Expanded + Miniature Isolate on 390x844 & 844x390
    const b2bLongMobile = [
      {id: 'ZB_CN8_R', label: 'cn8-right'},
      {id: 'ZB_BRONCH_RU', label: 'bronch-ru'},
      {id: 'ZB_MALLEUS_L', label: 'malleus-left'},
    ];
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    for (const item of b2bLongMobile) {
      currentPhase = `b2b-390-${item.label}`;
      await openShareConcept(cdp, item.id, {keepStorage: true, waitMs: 750});
      await checkState(`390x844: B2B Peek (${item.id} ${item.label})`, `b2b-m390-peek-${item.label}.png`, {checkClear3D: true});
      await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
      await sleep(300);
      await checkState(`390x844: B2B Expanded (${item.id} ${item.label})`, null);
      await clickEl(cdp, '.detail-primary-isolate', true);
      await sleep(650);
      const isoPng = await capturePng(cdp, `b2b-m390-iso-${item.label}.png`);
      const isoStats = analyzeIsolatedTissueColor(isoPng, {left: 40, top: 80, right: 350, bottom: 320, vw: 390, vh: 844});
      recordInteraction(`390x844: B2B Isolate miniature ${item.id} visible in viewport`, isoStats.fgCount > 80, isoStats);
      await clickEl(cdp, '.detail-primary-isolate', true);
      await sleep(200);
    }

    // Live theme + language switch while isolating tiny cranial nerve on 390x844
    currentPhase = 'b2b-390-live-switch';
    await openShareConcept(cdp, 'ZB_CN8_R', {keepStorage: true, waitMs: 650});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Cô lập cấu trúc"]', true);
    await sleep(500);
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.mobile-options-popover .theme-option:nth-of-type(2)', true); // cinematic-dark
    await sleep(350);
    await clickEl(cdp, '.mobile-options-popover button[aria-label="English"]', true);
    await sleep(250);
    await clickEl(cdp, '.mobile-options-trigger', true);
    await checkState('390x844: B2B Isolated CN VIII live dark + EN', 'b2b-m390-cn8-dark-en.png', {checkClear3D: true});

    // Landscape 844x390 check with long Vietnamese name
    await setViewport(cdp, 844, 390, true, true, 2);
    currentPhase = 'b2b-844-cn8';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'ZB_CN8_R', {keepStorage: true, waitMs: 650});
    await checkState('844x390: B2B Detail drawer (ZB_CN8_R)', 'b2b-m844-cn8.png');

    // Layers Sheet counts & visual toggle test for the 6 Batch 2B upgraded systems (on 1440x900)
    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'b2b-layers-15';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await sleep(1000);
    const layerCounts = await cdp.eval(`(() => [...document.querySelectorAll('.layers-panel .system-row')].map(r => r.textContent.replace(/\\s+/g, ' ').trim()))()`);
    const expectedCounts = ['20', '146', '47', '188', '9', '23'];
    const allCountsMatch = expectedCounts.every(cnt => layerCounts.some(t => t.endsWith(' ' + cnt) || t.includes(cnt)));
    recordInteraction('1440x900: Layers Sheet shows updated Batch 2B system counts', allCountsMatch, {expectedCounts, countRows: layerCounts.length});
    const baseLayersPng = await capturePng(cdp);
    // Toggle muscular & skeletal off then check respiratory/nervous toggle changes render visibly
    const switchRows = await cdp.eval(`[...document.querySelectorAll('.layers-panel .system-row')].map((r,i)=>({i, txt:r.textContent.trim()}))`);
    const nervRow = switchRows.find(r => /Thần kinh|Nervous/i.test(r.txt));
    if (nervRow) {
      await clickEl(cdp, `.layers-panel .system-row:nth-of-type(${nervRow.i + 1}) [data-slot="switch"]`, false);
      await sleep(350);
      const afterNervPng = await capturePng(cdp);
      const nervDiff = diffPngRegion(baseLayersPng, afterNervPng, {left: 340, top: 80, right: 1120, bottom: 820, vw: 1440, vh: 900});
      recordInteraction('1440x900: Toggle Nervous system updates WebGL render', nervDiff > 0.001, {nervDiff});
      await clickEl(cdp, `.layers-panel .system-row:nth-of-type(${nervRow.i + 1}) [data-slot="switch"]`, false);
      await sleep(250);
    }

    // High-LOD GLB Pro Inspect tests on 3 Batch 2B concepts (Mobile 390x844 + Desktop 1440x900)
    const highLodTargets = [
      {id: 'FMA9603', file: 'FMA9603.glb', label: 'thyroid', chunk: null},
      {id: 'FMA52748', file: 'FMA52748.glb', label: 'mandible', chunk: 12},
      {id: 'ZB_COCHLEA_L', file: 'ZB_COCHLEA_L.glb', label: 'cochlea', chunk: null},
    ];
    // 1440x900 Desktop Pro Inspect High-LOD (deterministic per-navigation chunk + GLB network wait)
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    for (const t of highLodTargets) {
      currentPhase = `b2b-glb-1440-${t.label}`;
      loadedChunkIndices.clear();
      await openShareConcept(cdp, t.id, {keepStorage: true, waitMs: 300});
      if (t.chunk !== null) {
        const chunkOk = await waitForChunkLoaded(t.chunk, 15000);
        recordInteraction(`1440x900: Chunk ${t.chunk} loaded for ${t.id}`, chunkOk, {chunk: t.chunk, loadedCount: loadedChunkIndices.size});
      }
      const glbStartIdx = glbResponses.length;
      await clickEl(cdp, '.detail-primary-inspect', false);
      const hit = await waitForGlbResponse(t.file, 15000, glbStartIdx);
      await waitForRafs(cdp, 3);
      await sleep(400);
      recordInteraction(`1440x900: Pro Inspect loads ${t.file} (200 OK)`, Boolean(hit && hit.status === 200), hit ?? 'MISSING');
      const shot =
        t.id === 'FMA9603'
          ? 'b2c-d1440-pro-thyroid-light.png'
          : t.id === 'ZB_COCHLEA_L'
            ? 'b2c-d1440-pro-cochlea-glb.png'
            : 'b2c-d1440-pro-mandible-glb.png';
      const hasFacts = await cdp.eval(`!!document.querySelector('.pro-facts-card')`);
      recordInteraction(`1440x900: Pro Inspect ${t.id} displays structuredFacts card`, hasFacts, {hasFacts});
      if (t.id === 'FMA9603' || t.id === 'ZB_COCHLEA_L') {
        const noFakeHmu = await cdp.eval(`!/YHN 2025|HMU 2025/i.test(document.querySelector('.pro-inspect-panel')?.textContent || '')`);
        recordInteraction(`1440x900: Pro Inspect ${t.id} (TA2 textbook) shows NO fake HMU 2025 label`, noFakeHmu, {noFakeHmu});
      } else if (t.id === 'FMA52748') {
        const hasRealHmu = await cdp.eval(`/YHN 2025|HMU 2025/i.test(document.querySelector('.pro-inspect-panel')?.textContent || '')`);
        recordInteraction(`1440x900: Pro Inspect ${t.id} (real HMU 2025) displays HMU 2025 label`, hasRealHmu, {hasRealHmu});
      }
      await checkState(`1440x900: Pro Inspect High-LOD (${t.id} ${t.label})`, shot);
      // Toggle Pins / Related / Orientation buttons cleanly inside toolbar
      const toolbarBtns = await cdp.eval(`[...document.querySelectorAll('.pro-inspect-toolbar button:not(.exit-btn)')].map((_, i) => i)`);
      for (const bi of toolbarBtns) {
        await clickEl(cdp, `.pro-inspect-toolbar button:not(.exit-btn):nth-of-type(${bi + 2})`, false);
        await sleep(160);
      }
      await clickEl(cdp, '.pro-inspect-toolbar .exit-btn', false);
      await sleep(300);
    }
    // 390x844 Mobile Pro Inspect High-LOD + Batch 2C curated profiles (Peek + Expanded)
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    for (const t of highLodTargets) {
      currentPhase = `b2b-glb-390-${t.label}`;
      loadedChunkIndices.clear();
      await openShareConcept(cdp, t.id, {keepStorage: true, waitMs: 300});
      if (t.chunk !== null) await waitForChunkLoaded(t.chunk, 15000);
      const glbStartIdx = glbResponses.length;
      await clickEl(cdp, '.detail-peek-primary', true);
      const hit390 = await waitForGlbResponse(t.file, 15000, glbStartIdx);
      recordInteraction(`390x844: Pro Inspect loads ${t.file} (200 OK)`, Boolean(hit390 && hit390.status === 200), hit390 ?? 'MISSING');
      await waitForRafs(cdp, 3);
      await sleep(350);
      const peekShot = t.id === 'FMA9603' ? 'b2c-m390-pro-thyroid-peek.png' : null;
      await checkState(`390x844: Pro Inspect High-LOD Peek (${t.id} ${t.label})`, peekShot, {checkClear3D: true});
      if (t.id === 'FMA9603') {
        await clickEl(cdp, '.pro-mobile-head-actions button:first-child', true);
        await sleep(350);
        const factsVisible = await cdp.eval(`(() => { const el = document.querySelector('.pro-facts-card'); return el ? el.textContent.trim().length > 20 && !/\\b(undefined|NaN)\\b/.test(el.textContent) : false; })()`);
        recordInteraction('390x844: Pro Inspect Thyroid Expanded shows clean structuredFacts', factsVisible, {factsVisible});
        await checkState('390x844: Pro Inspect High-LOD Expanded (FMA9603 thyroid)', 'b2c-m390-pro-thyroid-expanded.png');
      }
      await clickEl(cdp, '.pro-mobile-exit-btn', true);
      await sleep(300);
    }

    // Batch 2C Pro Inspect: CN X (ZB_CN10_L) & ACL (ZA_44614_L) on Desktop & Mobile (light<->dark, VI<->EN)
    currentPhase = 'b2c-pro-cn10-desktop-dark';
    await setViewport(cdp, 1440, 900, false, false, 1);
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await openShareConcept(cdp, 'ZB_CN10_L', {keepStorage: true, waitMs: 400});
    await clickEl(cdp, '.detail-primary-inspect', false);
    await sleep(900);
    await waitForRafs(cdp, 3);
    const cn10Facts = await cdp.eval(`(() => { const el = document.querySelector('.pro-facts-card'); return el ? {ok: !/\\b(undefined|NaN)\\b/.test(el.textContent), len: el.textContent.trim().length, overflowX: el.scrollWidth > el.clientWidth + 2} : null; })()`);
    recordInteraction('1440x900: Pro Inspect ZB_CN10_L (cinematic-dark) clean structuredFacts', Boolean(cn10Facts?.ok && cn10Facts.len > 40 && !cn10Facts.overflowX), cn10Facts);
    await checkState('1440x900: Pro Inspect ZB_CN10_L (cinematic-dark)', 'b2c-d1440-pro-cn10-dark.png');
    await clickEl(cdp, '.pro-inspect-toolbar .exit-btn', false);
    await sleep(250);

    currentPhase = 'b2c-pro-acl-mobile-dark';
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await openShareConcept(cdp, 'ZA_44614_L', {keepStorage: true, waitMs: 400});
    await clickEl(cdp, '.detail-peek-primary', true);
    await sleep(800);
    await clickEl(cdp, '.pro-mobile-head-actions button:first-child', true);
    await sleep(350);
    const aclFactsVi = await cdp.eval(`(() => { const el = document.querySelector('.pro-facts-card'); return el ? {ok: !/\\b(undefined|NaN)\\b/.test(el.textContent), len: el.textContent.trim().length, overflowX: el.scrollWidth > el.clientWidth + 2} : null; })()`);
    recordInteraction('390x844: Pro Inspect ZA_44614_L Expanded VI (cinematic-dark) clean facts', Boolean(aclFactsVi?.ok && aclFactsVi.len > 40 && !aclFactsVi.overflowX), aclFactsVi);
    await checkState('390x844: Pro Inspect ZA_44614_L Expanded VI (dark)', 'b2c-m390-pro-acl-expanded-dark.png');
    await clickEl(cdp, '.pro-mobile-exit-btn', true);
    await sleep(250);

    // Batch 2C: Switch ACL to EN & light mode to confirm bilingual facts + no overflow
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'en', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'ZA_44614_L', {keepStorage: true, waitMs: 400});
    await clickEl(cdp, '.detail-peek-primary', true);
    await sleep(750);
    await clickEl(cdp, '.pro-mobile-head-actions button:first-child', true);
    await sleep(300);
    const aclFactsEn = await cdp.eval(`(() => { const el = document.querySelector('.pro-facts-card'); return el ? {ok: !/\\b(undefined|NaN)\\b/.test(el.textContent) && /femoral|tibial/i.test(el.textContent), len: el.textContent.trim().length} : null; })()`);
    recordInteraction('390x844: Pro Inspect ZA_44614_L Expanded EN (studio-light) clean English facts', Boolean(aclFactsEn?.ok && aclFactsEn.len > 40), aclFactsEn);
    await clickEl(cdp, '.pro-mobile-exit-btn', true);
    await sleep(250);

    // Batch 2C: Dynamic Counts in About Dialog (VI & EN)
    currentPhase = 'b2c-dynamic-counts-about';
    await setViewport(cdp, 1440, 900, false, false, 1);
    for (const cfg of [
      {lang: 'vi', expectParts: '2.455', expectConcepts: '3.686', shot: 'b2c-about-vi.png'},
      {lang: 'en', expectParts: '2,455', expectConcepts: '3,686', shot: 'b2c-about-en.png'},
    ]) {
      await loadApp(cdp, PREVIEW_URL, {language: cfg.lang, theme: 'studio-light', clearPro: true});
      const aria = cfg.lang === 'vi' ? 'button[aria-label="Giới thiệu atlas"]' : 'button[aria-label="About this atlas"]';
      await clickEl(cdp, aria, false);
      await sleep(350);
      const aboutText = await cdp.eval(`document.querySelector('.about-sheet')?.textContent || ''`);
      const hasDynamic = aboutText.includes(cfg.expectParts) && aboutText.includes(cfg.expectConcepts);
      const hasStale = /(2\.234|3\.432|2,234|3,432)/.test(aboutText);
      recordInteraction(`1440x900: About (${cfg.lang.toUpperCase()}) dynamic counts ${cfg.expectParts}/${cfg.expectConcepts}, no stale numbers`, hasDynamic && !hasStale, {hasDynamic, hasStale});
      await checkState(`1440x900: About dialog (${cfg.lang.toUpperCase()} dynamic counts)`, cfg.shot, {skipViLeakCheck: cfg.lang !== 'vi'});
      await clickEl(cdp, '.about-sheet [data-slot="sheet-close"]', false);
      await sleep(200);
    }

    // Batch 2C: Detail Sheet Expanded + Evidence Drawer for 4 VERIFIED concepts across upgraded systems
    const verifiedChecks = [
      {id: 'FMA7088', sys: 'cardiac', label: 'heart'},
      {id: 'FMA7148', sys: 'digestive', label: 'stomach'},
      {id: 'FMA13889', sys: 'endocrine', label: 'pituitary'},
      {id: 'FMA62004', sys: 'nervous', label: 'medulla'},
    ];
    await setViewport(cdp, 390, 844, true, true, 2);
    for (const vc of verifiedChecks) {
      currentPhase = `b2c-verified-390-${vc.label}`;
      const theme = vc.id === 'FMA7148' ? 'cinematic-dark' : 'studio-light';
      await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme, clearPro: true});
      await openShareConcept(cdp, vc.id, {keepStorage: true, waitMs: 350});
      await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
      await sleep(300);
      // Open evidence disclosure drawer and wait for lazy citation card
      const hasEv = await cdp.eval(`!!document.querySelector('.evidence-disclosure summary')`);
      if (hasEv) {
        await clickEl(cdp, '.evidence-disclosure summary', true);
        const startEv = Date.now();
        while (Date.now() - startEv < 8000) {
          const loaded = await cdp.eval(`!!document.querySelector('.evidence-disclosure .source-detail-card')`);
          if (loaded) break;
          await sleep(150);
        }
      }
      const evInfo = await cdp.eval(`(() => {
        const badge = document.querySelector('.evidence-status')?.textContent?.trim() || '';
        const hasCard = !!document.querySelector('.evidence-disclosure .source-detail-card');
        const badLeak = /\\b(VERIFIED|PROVISIONAL_SOURCED|PROVISIONAL_TRANSLATED|DIRECT_SOURCE|CONTROLLED_DERIVED)\\b/.test(badge);
        return {badge, hasCard, badLeak};
      })()`);
      recordInteraction(
        `390x844: Detail+Evidence ${vc.id} (${vc.sys}) shows clean verified badge & citation card`,
        /Đã xác minh/i.test(evInfo.badge) && evInfo.hasCard && !evInfo.badLeak,
        evInfo,
      );
      const shot =
        vc.id === 'FMA7088'
          ? 'b2c-m390-detail-evidence-light.png'
          : vc.id === 'FMA7148'
            ? 'b2c-m390-detail-evidence-dark.png'
            : null;
      await checkState(`390x844: Detail+Evidence (${vc.id} ${vc.sys} ${theme})`, shot);
    }
    // Check EN Detail Sheet Expanded on FMA7088 + Landscape 844x390 Evidence Drawer
    await loadApp(cdp, PREVIEW_URL, {language: 'en', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true, waitMs: 300});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Expand"]', true);
    await sleep(250);
    await checkState('390x844: Detail Expanded EN (FMA7088 heart)', null, {skipViLeakCheck: true});

    await setViewport(cdp, 844, 390, true, true, 2);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true, waitMs: 300});
    const hasEv844 = await cdp.eval(`!!document.querySelector('.evidence-disclosure summary')`);
    if (hasEv844) {
      await clickEl(cdp, '.evidence-disclosure summary', true);
      await sleep(500);
    }
    await checkState('844x390: Detail+Evidence (FMA7088 heart)', 'b2c-m844-detail-evidence.png');

    // 5 Dedicated Batch 2B/2C 3D Context Screenshots (1440x900) with stable hash-navigation wait
    await setViewport(cdp, 1440, 900, false, false, 1);
    const contextShots = [
      {file: 'b2b-01-respiratory-bronchi-larynx.png', concept: 'FMA7394', view: 'anterior', isolate: true, theme: 'studio-light'},
      {file: 'b2b-02-cranial-nerves-skull.png', concept: 'ZB_CN10_L', view: 'three-quarter', isolate: true, theme: 'cinematic-dark'},
      {file: 'b2b-03-ear-inner-middle-orbit.png', concept: 'ZB_VESTIBULE_L', view: 'left-lateral', isolate: true, theme: 'studio-light'},
      {file: 'b2b-04-lymphatic-nodes.png', concept: 'ZB_LN_MEDIASTINAL', view: 'anterior', isolate: true, theme: 'cinematic-dark'},
      {file: 'b2b-05-thyroid-cardiac-neck.png', concept: 'FMA9603', view: 'anterior', isolate: true, theme: 'studio-light'},
    ];
    for (const sc of contextShots) {
      currentPhase = `b2b-ctx-${sc.file}`;
      await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: sc.theme, clearPro: true});
      await openShareConcept(cdp, sc.concept, {keepStorage: true, view: sc.view, isolate: sc.isolate, waitMs: 550});
      await waitForRafs(cdp, 3);
      await sleep(350);
      await capturePng(cdp, sc.file);
    }

    // LandmarkStudio (?studio=1) on short-lived dev server (verify dynamic counts VI + EN!)
    currentPhase = '1440-landmark-studio';
    console.log('Starting short-lived vite dev server for LandmarkStudio (?studio=1) on', DEV_URL);
    devProc = spawn(
      process.execPath,
      [path.join(REPO_DIR, 'node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(DEV_PORT), '--strictPort'],
      {cwd: REPO_DIR, stdio: ['ignore', 'pipe', 'pipe']}
    );
    await waitForHttp(DEV_URL, 25000);
    await loadApp(cdp, `${DEV_URL}/?studio=1`, {language: 'vi', theme: 'studio-light', baseOrigin: DEV_URL});
    await sleep(1100);
    const studioPhVi = await cdp.eval(`document.querySelector('.landmark-studio-panel input[type="search"]')?.getAttribute('placeholder') || ''`);
    recordInteraction(
      '1440x900: LandmarkStudio (VI) dynamic placeholder 3.686 / 2.455',
      studioPhVi.includes('3.686') && studioPhVi.includes('2.455') && !/(3\.432|2\.234)/.test(studioPhVi),
      {placeholder: studioPhVi},
    );
    await checkState('1440x900: LandmarkStudio (?studio=1 VI)', 'b2c-studio-vi.png', {skipViLeakCheck: true});
    await loadApp(cdp, `${DEV_URL}/?studio=1`, {language: 'en', theme: 'studio-light', baseOrigin: DEV_URL});
    await sleep(900);
    const studioPhEn = await cdp.eval(`document.querySelector('.landmark-studio-panel input[type="search"]')?.getAttribute('placeholder') || ''`);
    recordInteraction(
      '1440x900: LandmarkStudio (EN) dynamic placeholder 3,686 / 2,455',
      studioPhEn.includes('3,686') && studioPhEn.includes('2,455') && !/(3,432|2,234)/.test(studioPhEn),
      {placeholder: studioPhEn},
    );

    // =======================================================================
    // 5. BATCH 3A DEEP E2E: X-Ray, Quick Peel + Undo, 6 Regions, Search Chips
    // =======================================================================

    // 5.1 X-Ray / Ghost Context on Desktop 1440x900 (Light + Dark: Heart & Thyroid)
    const g3aSampleRect = {left: 340, top: 100, right: 1020, bottom: 720, vw: 1440, vh: 900};
    await setViewport(cdp, 1440, 900, false, false, 1);

    for (const cfg of [
      {id: 'FMA7088', theme: 'studio-light', label: 'heart-light'},
      {id: 'FMA7088', theme: 'cinematic-dark', label: 'heart-dark'},
      {id: 'FMA9603', theme: 'studio-light', label: 'thyroid-light'},
    ]) {
      currentPhase = `g3a-xray-1440-${cfg.label}`;
      await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: cfg.theme, clearPro: true});
      await openShareConcept(cdp, cfg.id, {keepStorage: true, view: 'three-quarter', isolate: false, waitMs: 550});
      const normalPng = await capturePng(cdp);

      await clickEl(cdp, '.detail-primary-xray', false);
      await sleep(750);
      await waitForRafs(cdp, 3);
      const xrayPng = await capturePng(cdp, `g3a-xray-${cfg.label}-1440.png`);
      const xrayPressed = await cdp.eval(`document.querySelector('.detail-primary-xray')?.getAttribute('aria-pressed') === 'true'`);

      await clickEl(cdp, '.detail-primary-isolate', false);
      await sleep(650);
      await waitForRafs(cdp, 3);
      const isoPng = await capturePng(cdp);

      const diffNormalXray = diffPngRegion(normalPng, xrayPng, g3aSampleRect);
      const diffXrayIso = diffPngRegion(xrayPng, isoPng, g3aSampleRect);
      recordInteraction(
        `G3A X-Ray 1440x900 (${cfg.label}): distinct from Normal & Isolate`,
        xrayPressed && diffNormalXray > 0.03 && diffXrayIso > 0.01,
        {xrayPressed, diffNormalXray, diffXrayIso},
      );

      // Re-enter X-Ray and measure RAF smoothness on 10 frames
      if (cfg.label === 'heart-dark') {
        await clickEl(cdp, '.detail-primary-xray', false);
        await sleep(350);
        const xrayRaf = await cdp.eval(`new Promise(resolve => {
          const ts = [];
          const step = now => { ts.push(now); if (ts.length >= 11) { const d = ts.slice(1).map((t, i) => t - ts[i]); resolve({frames: d.length, avgMs: +(d.reduce((a,b)=>a+b,0)/d.length).toFixed(1), maxMs: +Math.max(...d).toFixed(1)}); } else requestAnimationFrame(step); };
          requestAnimationFrame(step);
        })`);
        recordInteraction('G3A X-Ray 1440x900 (heart-dark): RAF frames responsive', xrayRaf.frames === 10 && xrayRaf.maxMs < 2000, xrayRaf);
      }
      await checkState(`1440x900: G3A X-Ray (${cfg.label})`, null, {waitMs: 120});
    }

    // 5.2 X-Ray on Mobile 390x844 (Peek <= 185px & Expanded actions <= 115px)
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g3a-xray-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true, view: 'three-quarter', isolate: false, waitMs: 550});
    await clickEl(cdp, '.detail-peek-xray', true);
    await sleep(650);
    await waitForRafs(cdp, 3);
    const peekMetrics = await cdp.eval(`(() => {
      const sh = document.querySelector('.detail-sheet')?.getBoundingClientRect();
      const bar = document.querySelector('.detail-peek-bar');
      return {h: sh ? +sh.height.toFixed(1) : 0, overflowX: bar ? bar.scrollWidth > bar.clientWidth + 1 : true};
    })()`);
    recordInteraction('G3A X-Ray 390x844: Peek <= 185px & no button overflow', peekMetrics.h > 0 && peekMetrics.h <= 185.5 && !peekMetrics.overflowX, peekMetrics);
    await checkState('390x844: G3A X-Ray Heart Peek', 'g3a-xray-heart-390-peek.png', {checkClear3D: true});

    await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
    await sleep(320);
    await checkState('390x844: G3A X-Ray Heart Expanded', 'g3a-xray-heart-390-expanded.png');
    await clickEl(cdp, '.detail-primary-xray', true); // exit X-Ray
    await sleep(250);

    // 5.3 Quick Peel + LIFO Undo Stack on Mobile 390x844
    currentPhase = 'g3a-peel-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(300);
    await clickEl(cdp, '.peel-toggle-btn', true);
    await sleep(400);
    const peelPillInfo = await cdp.eval(`(() => ({text: document.querySelector('.peel-pill')?.textContent?.trim() || '', layersOpen: !!document.querySelector('.layers-panel.mobile-open')}))()`);
    recordInteraction('G3A Quick Peel 390x844: pill visible & Layers closed', peelPillInfo.text.includes('Đang bóc lớp') && !peelPillInfo.layersOpen, peelPillInfo);

    // Tap 3 distinct torso/chest/abdomen positions directly on the 3D body
    const peelPoints = [
      {x: 195, y: 290},
      {x: 195, y: 315},
      {x: 195, y: 345},
    ];
    let peelPrevPng = await capturePng(cdp);
    let peelDiffs = [];
    for (const pt of peelPoints) {
      await touchTap(cdp, pt.x, pt.y);
      await sleep(320);
      await waitForRafs(cdp, 2);
      const nextPng = await capturePng(cdp);
      peelDiffs.push(diffPngRegion(peelPrevPng, nextPng, {left: 80, top: 150, right: 310, bottom: 520, vw: 390, vh: 844}));
      peelPrevPng = nextPng;
    }
    const after3Peel = await cdp.eval(`(() => ({
      pillText: document.querySelector('.peel-pill')?.textContent?.trim() || '',
      hasDetailSheet: !!document.querySelector('.detail-sheet'),
      pillBottom: +(document.querySelector('.peel-pill')?.getBoundingClientRect().bottom ?? 0).toFixed(1),
      dockTop: +(document.querySelector('.bottom-dock')?.getBoundingClientRect().top ?? 999).toFixed(1),
    }))()`);
    const peelMatch3 = after3Peel.pillText.match(/\d+/);
    const peeledCount3 = peelMatch3 ? Number(peelMatch3[0]) : 0;
    recordInteraction(
      'G3A Quick Peel 390x844: taps hide without Detail Sheet & pill clears Dock',
      !after3Peel.hasDetailSheet && peeledCount3 >= 1 && after3Peel.pillBottom <= after3Peel.dockTop,
      {peeledCount3, peelDiffs, ...after3Peel},
    );
    await checkState('390x844: G3A Quick Peel active pill', 'g3a-peel-390.png');

    // Open Layers while Quick Peel active -> pill must hide cleanly (0 overlap)
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(250);
    const pillHiddenWhenLayers = await cdp.eval(`!document.querySelector('.peel-pill')`);
    recordInteraction('G3A Quick Peel 390x844: pill hides when Layers sheet opens', pillHiddenWhenLayers, {pillHiddenWhenLayers});
    await checkState('390x844: G3A Layers open while Peel active (no overlap)', null);
    await clickEl(cdp, 'button[aria-label="Đóng các hệ cơ quan"]', true);
    await sleep(250);

    // Undo 1 -> Show all -> Done -> normal tap opens Detail Sheet
    const beforeUndoCount = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
    if (beforeUndoCount > 0) {
      await clickEl(cdp, '.peel-pill button[aria-label="Hoàn tác ẩn"]', true);
      await sleep(260);
      const afterUndoCount = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
      recordInteraction('G3A Quick Peel Undo decrements hidden count by 1', afterUndoCount === beforeUndoCount - 1, {beforeUndoCount, afterUndoCount});
    }
    const beforeShowAll = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
    if (beforeShowAll > 0) {
      await clickEl(cdp, '.peel-pill button[aria-label="Hiện lại tất cả các mảnh đã ẩn"]', true);
      await sleep(260);
    }
    const afterShowAll = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
    recordInteraction('G3A Quick Peel Show all resets hidden count to 0', afterShowAll === 0, {afterShowAll});

    await clickEl(cdp, '.peel-pill-done', true);
    await sleep(250);
    await touchTap(cdp, 195, 290);
    await sleep(500);
    const sheetAfterDone = await cdp.eval(`!!document.querySelector('.detail-sheet')`);
    recordInteraction('G3A Quick Peel Done restores normal tap-to-inspect', sheetAfterDone, {sheetAfterDone});

    // Quick Peel on Mobile Landscape 844x390
    await setViewport(cdp, 844, 390, true, true, 2);
    currentPhase = 'g3a-peel-844';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(250);
    await clickEl(cdp, '.peel-toggle-btn', true);
    await sleep(300);
    await checkState('844x390: G3A Quick Peel pill (cinematic-dark)', 'g3a-peel-844.png');

    // Quick Peel + Ctrl+Z on Desktop 1440x900
    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'g3a-peel-1440';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.peel-toggle-btn', false);
    await sleep(250);
    for (const y of [320, 355, 390]) {
      await mouseClick(cdp, 720, y);
      await sleep(260);
    }
    const deskPeelBefore = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
    await checkState('1440x900: G3A Quick Peel pill', 'g3a-peel-1440.png');
    if (deskPeelBefore > 0) {
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'z', code: 'KeyZ', modifiers: 2});
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'z', code: 'KeyZ', modifiers: 2});
      await sleep(250);
      const deskPeelAfterCtrlZ = await cdp.eval(`Number((document.querySelector('.peel-pill')?.textContent || '').match(/\\d+/)?.[0] || 0)`);
      recordInteraction('G3A Quick Peel 1440x900: Ctrl+Z undoes last hidden part', deskPeelAfterCtrlZ === deskPeelBefore - 1, {deskPeelBefore, deskPeelAfterCtrlZ});
    }
    await clickEl(cdp, '.peel-pill-done', false);
    await sleep(200);

    // 5.4 6 Anatomical Regions (`Regional Study`) on 390x844, 1042x654 & 1440x900
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g3a-regions-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(320);
    const regionChipCount = await cdp.eval(`document.querySelectorAll('.region-chip').length`);
    recordInteraction('G3A Regions 390x844: 6 region chips rendered inside Layers sheet', regionChipCount === 6, {regionChipCount});
    await checkState('390x844: G3A Layers sheet with 6 Regions + Peel bar', 'g3a-layers-regions-390.png');
    await clickEl(cdp, 'button[aria-label="Đóng các hệ cơ quan"]', true);
    await sleep(200);

    await setViewport(cdp, 1042, 654, false, false, 1);
    currentPhase = 'g3a-regions-1042';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await checkState('1042x654: G3A Default with 6 Regions in Layers panel', 'g3a-layers-regions-1042.png');

    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'g3a-regions-1440';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await sleep(400);
    const fullBodyRegionPng = await capturePng(cdp);
    const regionShots = [
      {idx: 1, file: 'g3a-region-headneck-1440.png', label: 'Head & Neck'},
      {idx: 2, file: 'g3a-region-thorax-1440.png', label: 'Thorax'},
      {idx: 6, file: 'g3a-region-lowerlimb-1440.png', label: 'Lower Limb'},
    ];
    for (const rs of regionShots) {
      await clickEl(cdp, `.region-chip:nth-of-type(${rs.idx})`, false);
      await sleep(650);
      await waitForRafs(cdp, 3);
      const rPng = await capturePng(cdp, rs.file);
      const rDiff = diffPngRegion(fullBodyRegionPng, rPng, g3aSampleRect);
      const pieceText = await cdp.eval(`document.querySelector('.panel-foot span')?.textContent?.trim() || ''`);
      recordInteraction(`G3A Regions 1440x900 (${rs.label}): filters & reframes 3D`, rDiff > 0.04, {rDiff, pieceText});
      await checkState(`1440x900: G3A Region (${rs.label})`, null);
    }
    await clickEl(cdp, '.layers-panel .layer-presets button:nth-of-type(1)', false); // All resets region
    await sleep(550);
    const regionCleared = await cdp.eval(`!document.querySelector('.region-chip.active')`);
    recordInteraction('G3A Regions 1440x900: All preset clears active region', regionCleared, {regionCleared});

    // 5.5 Search System Filter Chips (390x844 VI & EN + 1440x900)
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g3a-search-chips-390-vi';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Tìm kiếm giải phẫu"]', true);
    await sleep(250);
    await clickEl(cdp, '.search-panel input', true);
    await cdp.send('Input.insertText', {text: 'cảnh'});
    await sleep(420);
    const chipCountAllVi = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    await checkState('390x844: G3A Search chips VI ("cảnh" - All)', 'g3a-search-chips-390-vi.png');
    await clickEl(cdp, '.search-filter-chip:nth-of-type(5)', true); // Mạch
    await sleep(300);
    const chipCountVesselVi = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    await clickEl(cdp, '.search-filter-chip:nth-of-type(6)', true); // Thần kinh
    await sleep(300);
    const chipCountNerveVi = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    recordInteraction(
      'G3A Search Chips 390x844 VI ("cảnh"): All > Vascular > Nerves (diacritic-insensitive includes "cánh")',
      chipCountAllVi >= 10 && chipCountVesselVi > 0 && chipCountVesselVi < chipCountAllVi && chipCountNerveVi < chipCountVesselVi,
      {chipCountAllVi, chipCountVesselVi, chipCountNerveVi},
    );
    await clickEl(cdp, 'button[aria-label="Đóng tìm kiếm"]', true);
    await sleep(200);

    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'g3a-search-chips-1440-en';
    await loadApp(cdp, PREVIEW_URL, {language: 'en', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Search anatomy"]', false);
    await sleep(250);
    await clickEl(cdp, '.search-panel input', false);
    await cdp.send('Input.insertText', {text: 'carotid'});
    await sleep(400);
    const chipEnAll = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    await clickEl(cdp, '.search-filter-chip:nth-of-type(5)', false); // Vessels
    await sleep(280);
    const chipEnVessel = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    await checkState('1440x900: G3A Search chips EN ("carotid" - Vessels)', 'g3a-search-chips-1440.png', {skipViLeakCheck: true});
    await clickEl(cdp, '.search-filter-chip:nth-of-type(2)', false); // Bones
    await sleep(250);
    const chipEnBone = await cdp.eval(`document.querySelectorAll('.anatomy-search-results [data-slot="combobox-item"]').length`);
    recordInteraction(
      'G3A Search Chips 1440x900 EN ("carotid"): All/Vessels match arteries, Bones empty',
      chipEnAll >= 8 && chipEnVessel >= 8 && chipEnBone <= 2,
      {chipEnAll, chipEnVessel, chipEnBone},
    );

    // 5.6 High-LOD Loading Pill clears cleanly once GLB completes
    currentPhase = 'g3a-hd-pill';
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await openShareConcept(cdp, 'FMA9603', {keepStorage: true, waitMs: 300});
    const hdGlbStart = glbResponses.length;
    await clickEl(cdp, '.detail-primary-inspect', false);
    await waitForGlbResponse('FMA9603.glb', 15000, hdGlbStart);
    await sleep(350);
    const hdPillCleared = await cdp.eval(`!document.querySelector('.pro-hd-loading-pill')`);
    recordInteraction('G3A High-LOD Pill: disappears cleanly after FMA9603.glb loads', hdPillCleared, {hdPillCleared});

    // =======================================================================
    // 6. BATCH 3B DEEP E2E: OSPE / 3D Spotter Quiz Mode
    // =======================================================================

    // 6.1 Top Bar Integrity (390x844 & 844x390) + Setup Sheet (Light & Dark)
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g3b-topbar-setup-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.removeItem('human-atlas.ospe-mistakes');`);
    const topBar390 = await cdp.eval(`(() => {
      const hdr = document.querySelector('.studio-header');
      const h1 = document.querySelector('.studio-header h1');
      const btn = document.querySelector('.ospe-trigger-btn');
      const hr = hdr?.getBoundingClientRect();
      const br = btn?.getBoundingClientRect();
      return {
        headerH: hr ? +hr.height.toFixed(1) : 999,
        h1ScrollW: h1 ? h1.scrollWidth : 999,
        h1ClientW: h1 ? h1.clientWidth : 0,
        h1Text: h1?.textContent?.trim() || '',
        btnW: br ? +br.width.toFixed(1) : 0,
        btnH: br ? +br.height.toFixed(1) : 0,
        overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    })()`);
    recordInteraction(
      'G3B Top Bar 390x844: height<=52, logo uncut, OSPE>=44x44, no overflow',
      topBar390.headerH <= 52 && topBar390.h1ScrollW <= topBar390.h1ClientW + 1 && topBar390.btnW >= 44 && topBar390.btnH >= 44 && !topBar390.overflowX,
      topBar390,
    );

    await clickEl(cdp, '.ospe-trigger-btn', true);
    await sleep(320);
    await checkState('390x844: G3B OSPE Setup (studio-light)', 'ospe-setup-390.png');

    // Close setup, switch dark, reopen Setup for dark screenshot
    await clickEl(cdp, '.ospe-icon-close', true);
    await sleep(200);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await clickEl(cdp, '.ospe-trigger-btn', true);
    await sleep(300);
    await checkState('390x844: G3B OSPE Setup (cinematic-dark)', 'ospe-setup-390-dark.png');

    // 6.2 MCQ 5-question flow on 390x844 (Region: Đầu & Cổ, studio-light)
    currentPhase = 'g3b-mcq-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.removeItem('human-atlas.ospe-mistakes');`);
    await clickEl(cdp, '.ospe-trigger-btn', true);
    await sleep(280);
    // Select Đầu & Cổ (2nd chip after Toàn thân) and 5 câu (1st pill button)
    await clickEl(cdp, '.ospe-chip-grid .ospe-chip:nth-of-type(2)', true);
    await sleep(120);
    await clickEl(cdp, '.ospe-options-row-2col .ospe-section:first-child .ospe-pill-btn:nth-of-type(1)', true);
    await sleep(120);
    await clickEl(cdp, '.ospe-start-btn', true);
    await sleep(900);
    await waitForRafs(cdp, 3);

    // Verify Anti-Spoiler, chrome suppression, clear 3D >= 52%, 4 distinct clean options
    const mcqInit = await cdp.eval(`(() => {
      const hud = document.querySelector('.ospe-hud-bar')?.getBoundingClientRect();
      const card = document.querySelector('.ospe-stage-card')?.getBoundingClientRect();
      const opts = [...document.querySelectorAll('.ospe-option-btn .ospe-option-label')].map(el => el.textContent.trim());
      const distinct = new Set(opts.map(s => s.toLowerCase())).size;
      const badCode = opts.some(s => /\\b(?:ZA_|ZB_|FMA\\d+)|\\b(?:undefined|NaN)\\b/.test(s));
      return {
        hasHeader: !!document.querySelector('.studio-header'),
        hasDock: !!document.querySelector('.bottom-dock'),
        hasCaption: !!document.querySelector('.scene-caption'),
        hasDetail: !!document.querySelector('.detail-sheet'),
        clear3DPct: (hud && card) ? +(((card.top - hud.bottom) / window.innerHeight) * 100).toFixed(1) : 0,
        optCount: opts.length,
        distinct,
        badCode,
      };
    })()`);
    // Tap canvas center -> detail sheet must NOT open during OSPE
    await touchTap(cdp, 195, 250);
    await sleep(220);
    const detailAfterTap = await cdp.eval(`!!document.querySelector('.detail-sheet')`);
    recordInteraction(
      'G3B OSPE MCQ 390x844: Anti-Spoiler, chrome hidden, 3D>=52%, 4 distinct clean opts',
      !mcqInit.hasHeader && !mcqInit.hasDock && !mcqInit.hasCaption && !mcqInit.hasDetail && !detailAfterTap
        && mcqInit.clear3DPct >= 52 && mcqInit.optCount === 4 && mcqInit.distinct === 4 && !mcqInit.badCode,
      {...mcqInit, detailAfterTap},
    );
    await checkState('390x844: G3B OSPE Active MCQ (before answer)', 'ospe-active-mcq-390-before.png');

    // Toggle X-Ray <-> Isolate and verify canvas visual change
    const beforeTogglePng = await capturePng(cdp);
    await clickEl(cdp, '.ospe-hud-view-btn', true);
    await sleep(550);
    await waitForRafs(cdp, 3);
    const afterTogglePng = await capturePng(cdp);
    const toggleDiff = diffPngRegion(beforeTogglePng, afterTogglePng, {left: 10, top: 60, right: 380, bottom: 480, vw: 390, vh: 844});
    recordInteraction('G3B OSPE 390x844: X-Ray <-> Isolate toggle updates 3D view', toggleDiff > 0.008, {toggleDiff});
    await clickEl(cdp, '.ospe-hud-view-btn', true);
    await sleep(350);

    // Answer all 5 questions (capture after-answer on Q1)
    let sawCorrect = false, sawWrong = false;
    for (let qi = 0; qi < 5; qi++) {
      await clickEl(cdp, '.ospe-option-btn:nth-of-type(1)', true);
      await sleep(280);
      const statusCls = await cdp.eval(`document.querySelector('.ospe-status-pill')?.className || ''`);
      if (statusCls.includes('is-correct')) sawCorrect = true;
      if (statusCls.includes('is-wrong')) sawWrong = true;
      if (qi === 0) {
        await checkState('390x844: G3B OSPE Active MCQ (after answer)', 'ospe-active-mcq-390-after.png');
      }
      await clickEl(cdp, '.ospe-next-btn', true);
      await sleep(520);
      await waitForRafs(cdp, 2);
    }
    const summaryLoaded = await cdp.eval(`!!document.querySelector('.ospe-summary-card')`);
    const summaryRows = await cdp.eval(`document.querySelectorAll('.ospe-summary-row').length`);
    recordInteraction('G3B OSPE 390x844: completed 5-Q flow into Summary', summaryLoaded && summaryRows === 5, {summaryLoaded, summaryRows, sawCorrect, sawWrong});
    await checkState('390x844: G3B OSPE Summary', 'ospe-summary-390.png');

    // Click another summary row and verify 3D camera changes
    if (summaryRows >= 2) {
      const sumBeforePng = await capturePng(cdp);
      await clickEl(cdp, '.ospe-summary-row:nth-of-type(2)', true);
      await sleep(550);
      await waitForRafs(cdp, 3);
      const sumAfterPng = await capturePng(cdp);
      const sumDiff = diffPngRegion(sumBeforePng, sumAfterPng, {left: 10, top: 60, right: 380, bottom: 390, vw: 390, vh: 844});
      recordInteraction('G3B OSPE Summary 390x844: tapping row focuses 3D structure', sumDiff > 0.005, {sumDiff});
    }

    const mistakesStored = await cdp.eval(`(() => { try { const d = JSON.parse(localStorage.getItem('human-atlas.ospe-mistakes') || '{}'); return Array.isArray(d.entries) ? d.entries.length : 0; } catch { return -1; } })()`);
    const hasRetryBtn = await cdp.eval(`!!document.querySelector('.ospe-summary-btn--retry')`);
    recordInteraction('G3B OSPE Mistakes persisted in localStorage', mistakesStored >= 0 && (!sawWrong || (mistakesStored >= 1 && hasRetryBtn)), {mistakesStored, hasRetryBtn, sawWrong});
    if (hasRetryBtn) {
      await clickEl(cdp, '.ospe-summary-btn--retry', true);
      await sleep(500);
      const retryActive = await cdp.eval(`!!document.querySelector('.ospe-stage-card')`);
      recordInteraction('G3B OSPE Retry missed launches review quiz', retryActive, {retryActive});
      await clickEl(cdp, '.ospe-hud-exit', true);
      await sleep(250);
    } else {
      await clickEl(cdp, '.ospe-summary-btn--primary', true);
      await sleep(250);
    }

    // 6.3 Active Recall on 390x844
    currentPhase = 'g3b-recall-390';
    await clickEl(cdp, '.ospe-trigger-btn', true);
    await sleep(280);
    await clickEl(cdp, '.ospe-mode-card:nth-of-type(2)', true); // Recall
    await sleep(120);
    await clickEl(cdp, '.ospe-options-row-2col .ospe-section:first-child .ospe-pill-btn:nth-of-type(1)', true); // 5 Qs
    await sleep(100);
    await clickEl(cdp, '.ospe-start-btn', true);
    await sleep(750);
    const noSpoilerRecall = await cdp.eval(`!document.querySelector('.ospe-answer-reveal')`);
    await clickEl(cdp, '.ospe-reveal-btn', true);
    await sleep(260);
    const recallRevealedOk = await cdp.eval(`(() => { const p = document.querySelector('.ospe-answer-primary')?.textContent?.trim() || ''; return p.length > 0 && !/undefined|NaN/.test(p); })()`);
    recordInteraction('G3B OSPE Recall 390x844: hidden before reveal, bilingual after reveal', noSpoilerRecall && recallRevealedOk, {noSpoilerRecall, recallRevealedOk});
    await checkState('390x844: G3B OSPE Active Recall (revealed)', 'ospe-active-recall-390.png');
    await clickEl(cdp, '.ospe-grade-known', true);
    await sleep(220);
    const recallScore1 = await cdp.eval(`document.querySelector('.ospe-hud-score')?.textContent?.trim() || ''`);
    recordInteraction('G3B OSPE Recall 390x844: self-grade Known increments score', recallScore1.includes('1'), {recallScore1});
    // Exit confirm check
    await clickEl(cdp, '.ospe-hud-exit', true);
    await sleep(160);
    const confirmShown = await cdp.eval(`!!document.querySelector('.ospe-exit-confirm')`);
    if (confirmShown) await clickEl(cdp, '.ospe-confirm-leave', true);
    await sleep(260);

    // 6.4 Theory (structuredFacts) on 1440x900 (VI) — verify Free lock card first, then full Pro flow via ?pro=1
    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'g3b-theory-1440';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.ospe-trigger-btn', false);
    await sleep(350);
    await clickEl(cdp, '.ospe-mode-card:nth-of-type(3)', false); // Theory
    await sleep(160);
    const theoryLockedOk = await cdp.eval(`!!document.querySelector('.ospe-pro-lock-card .ospe-pro-lock-btn')`);
    recordInteraction('G4B OSPE Free Gate 1440x900: Theory shows Pro lock card with Enter key button', theoryLockedOk, {theoryLockedOk});
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.ospe-trigger-btn', false);
    await sleep(450);
    await clickEl(cdp, '.ospe-mode-card:nth-of-type(3)', false); // Theory
    await sleep(160);
    await clickEl(cdp, '.ospe-source-tab:nth-of-type(2)', false); // System
    await sleep(140);
    await clickEl(cdp, '.ospe-chip-grid--systems .ospe-chip:nth-of-type(2)', false); // Muscular (rich structuredFacts)
    await sleep(160);
    await clickEl(cdp, '.ospe-options-row-2col .ospe-section:first-child .ospe-pill-btn:nth-of-type(1)', false); // 5 Qs
    await sleep(140);
    await clickEl(cdp, '.ospe-start-btn', false);
    const startT = Date.now();
    while (Date.now() - startT < 15000) {
      if (await cdp.eval(`!!document.querySelector('.ospe-stage-card--theory')`)) break;
      await sleep(200);
    }
    await sleep(600);
    await waitForRafs(cdp, 3);
    const theoryInfo = await cdp.eval(`(() => {
      const opts = [...document.querySelectorAll('.ospe-option-btn .ospe-option-label')].map(e => e.textContent.trim());
      return {
        prompt: document.querySelector('.ospe-question-prompt')?.textContent?.trim() || '',
        count: opts.length,
        distinct: new Set(opts.map(s => s.toLowerCase())).size,
        bad: opts.some(s => /\\b(?:ZA_|ZB_|FMA\\d+)|\\b(?:undefined|NaN)\\b/.test(s)),
      };
    })()`);
    recordInteraction(
      'G3B OSPE Theory 1440x900: 4 clean distinct structuredFacts options',
      theoryInfo.count === 4 && theoryInfo.distinct === 4 && !theoryInfo.bad && theoryInfo.prompt.length > 10,
      theoryInfo,
    );
    await checkState('1440x900: G3B OSPE Active Theory (VI)', 'ospe-active-theory-1440.png');
    // Keyboard shortcuts: '1' then 'Enter' across questions until summary
    for (let qi = 0; qi < 5; qi++) {
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: '1', code: 'Digit1'});
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: '1', code: 'Digit1'});
      await sleep(200);
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter'});
      await cdp.send('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter'});
      await sleep(360);
      if (await cdp.eval(`!!document.querySelector('.ospe-summary-card')`)) break;
    }
    const theorySummaryOk = await cdp.eval(`!!document.querySelector('.ospe-summary-card')`);
    recordInteraction('G3B OSPE Theory 1440x900: keyboard 1/Enter finishes quiz', theorySummaryOk, {theorySummaryOk});
    await checkState('1440x900: G3B OSPE Summary', 'ospe-summary-1440.png');

    // EN + cinematic-dark check on 1042x654
    const waitOspeStart = async (timeoutMs = 8000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (await cdp.eval(`!!document.querySelector('.ospe-start-btn')`)) return;
        await sleep(120);
      }
      throw new Error('Timed out waiting for .ospe-start-btn');
    };
    await setViewport(cdp, 1042, 654, false, false, 1);
    currentPhase = 'g3b-en-dark-1042';
    await loadApp(cdp, PREVIEW_URL, {language: 'en', theme: 'cinematic-dark', clearPro: true});
    await clickEl(cdp, '.ospe-trigger-btn', false);
    await waitOspeStart();
    await clickEl(cdp, '.ospe-start-btn', false);
    await sleep(650);
    await checkState('1042x654: G3B OSPE Active MCQ (EN cinematic-dark)', null, {skipViLeakCheck: true});

    // 6.5 Mobile Landscape 844x390 (>= 60% horizontal 3D canvas)
    await setViewport(cdp, 844, 390, true, true, 2);
    currentPhase = 'g3b-landscape-844';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    const topBar844 = await cdp.eval(`(() => {
      const hdr = document.querySelector('.studio-header')?.getBoundingClientRect();
      return {headerH: hdr ? +hdr.height.toFixed(1) : 999, overflowX: document.documentElement.scrollWidth > window.innerWidth + 1};
    })()`);
    recordInteraction('G3B Top Bar 844x390: height<=52, no overflow', topBar844.headerH <= 52 && !topBar844.overflowX, topBar844);
    await clickEl(cdp, '.ospe-trigger-btn', true);
    await waitOspeStart();
    await clickEl(cdp, '.ospe-start-btn', true);
    await sleep(650);
    const landMetrics = await cdp.eval(`(() => {
      const card = document.querySelector('.ospe-stage-card')?.getBoundingClientRect();
      return {cardW: card ? +card.width.toFixed(1) : 999, left3DPct: card ? +((card.left / window.innerWidth) * 100).toFixed(1) : 0};
    })()`);
    recordInteraction('G3B OSPE 844x390: drawer<=325px leaving >=60% 3D width', landMetrics.cardW <= 325 && landMetrics.left3DPct >= 60, landMetrics);
    await checkState('844x390: G3B OSPE Active MCQ (landscape)', 'ospe-active-844-landscape.png');

    // 6.6 Saved -> Quiz this list Entry (390x844) — verify Free lock card, then run full Pro flow via ?pro=1
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g3b-saved-entry-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.setItem('human-atlas.saved-structures', JSON.stringify({version: 1, entries: [{conceptId: 'FMA7088'}, {conceptId: 'FMA7148'}]}));`);
    await cdp.send('Page.navigate', {url: PREVIEW_URL});
    await waitForAtlasLoaded(cdp);
    await clickEl(cdp, '.saved-trigger-btn', true);
    await sleep(300);
    const hasSavedOspeBtn = await cdp.eval(`!!document.querySelector('.saved-ospe-btn')`);
    await checkState('390x844: G3B Saved panel with OSPE launch button', 'ospe-saved-entry-390.png');
    await clickEl(cdp, '.saved-ospe-btn', true);
    await sleep(280);
    const savedLockedOk = await cdp.eval(`!!document.querySelector('.ospe-pro-lock-card .ospe-pro-lock-btn')`);
    recordInteraction('G4B OSPE Free Gate 390x844: Saved quiz shows Pro lock card', savedLockedOk, {savedLockedOk});
    await loadApp(cdp, `${PREVIEW_URL}/?pro=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.setItem('human-atlas.saved-structures', JSON.stringify({version: 1, entries: [{conceptId: 'FMA7088'}, {conceptId: 'FMA7148'}]}));`);
    await cdp.send('Page.navigate', {url: PREVIEW_URL});
    await waitForAtlasLoaded(cdp);
    await clickEl(cdp, '.saved-trigger-btn', true);
    await sleep(280);
    await clickEl(cdp, '.saved-ospe-btn', true);
    await sleep(280);
    await clickEl(cdp, '.ospe-start-btn', true);
    await sleep(600);
    const savedProgress = await cdp.eval(`document.querySelector('.ospe-hud-progress')?.textContent?.trim() || ''`);
    recordInteraction('G3B OSPE Saved entry: launches exactly 2-Q quiz', hasSavedOspeBtn && savedProgress.includes('1/2'), {hasSavedOspeBtn, savedProgress});
    // Exit back to Atlas and verify full restoration
    await clickEl(cdp, '.ospe-hud-exit', true);
    await sleep(350);
    const restored = await cdp.eval(`!!document.querySelector('.studio-header') && !!document.querySelector('.bottom-dock') && !document.querySelector('.ospe-hud-bar')`);
    await touchTap(cdp, 195, 290);
    await sleep(450);
    const normalTapWorks = await cdp.eval(`!!document.querySelector('.detail-sheet')`);
    recordInteraction('G3B OSPE Exit: restores full Atlas chrome & tap-to-inspect', restored && normalTapWorks, {restored, normalTapWorks});

    // =======================================================================
    // 7. BATCH 4A DEEP E2E: Clipping Plane, Controls, 8 High-Yield Decks, Notes, OSPE Edge Cases
    // =======================================================================

    // 7.1 Explode / Clipping 2-tab popover on 390x844 + Axial cut & inner pick + flip + reset
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g4a-clip-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    const beforeClip390Png = await capturePng(cdp);
    await clickEl(cdp, '.mobile-dock-bar .dock-tab-btn:nth-of-type(2)', true); // Tách
    await sleep(250);
    await clickEl(cdp, '.dock-explode-popover .explode-clip-tab:nth-of-type(2)', true); // Mặt cắt
    await sleep(250);
    const clipPopoverInfo = await cdp.eval(`(() => {
      const pop = document.querySelector('.dock-explode-popover');
      const tabs = pop ? pop.querySelectorAll('.explode-clip-tab').length : 0;
      const axes = pop ? pop.querySelectorAll('.clip-axis-btn').length : 0;
      const dockBtns = document.querySelectorAll('.mobile-dock-bar .dock-tab-btn').length;
      const r = pop?.getBoundingClientRect();
      return {tabs, axes, dockBtns, overflowX: pop ? pop.scrollWidth > pop.clientWidth + 1 : true, right: r ? +r.right.toFixed(1) : 0, left: r ? +r.left.toFixed(1) : 999};
    })()`);
    recordInteraction(
      'G4A Clip Popover 390x844: 2 tabs, 4 axes, 4-button dock preserved, no overflow',
      clipPopoverInfo.tabs === 2 && clipPopoverInfo.axes === 4 && clipPopoverInfo.dockBtns === 4 && !clipPopoverInfo.overflowX && clipPopoverInfo.left >= -1 && clipPopoverInfo.right <= 391,
      clipPopoverInfo,
    );
    await checkState('390x844: G4A Explode/Clip 2-tab popover', 'g4a-explode-clip-popover-390.png');

    await clickEl(cdp, '.dock-explode-popover .clip-axis-btn:nth-of-type(2)', true); // Ngang (Axial)
    await sleep(450);
    await waitForRafs(cdp, 3);
    const axial390Png = await capturePng(cdp);
    const axial390Diff = diffPngRegion(beforeClip390Png, axial390Png, {left: 40, top: 80, right: 350, bottom: 520, vw: 390, vh: 844});
    const clipAxisAttr = await cdp.eval(`document.querySelector('canvas')?.dataset.clipAxis || 'off'`);
    recordInteraction('G4A Clip 390x844: Axial cut changes canvas significantly (pixelDiff>0.08)', axial390Diff > 0.08 && clipAxisAttr === 'axial', {axial390Diff, clipAxisAttr});

    await clickEl(cdp, '.dock-explode-popover .clip-action-btn:nth-of-type(1)', true); // Đảo chiều cắt
    await sleep(400);
    await waitForRafs(cdp, 3);
    const flipped390Png = await capturePng(cdp);
    const flipClipDiff = diffPngRegion(axial390Png, flipped390Png, {left: 40, top: 80, right: 350, bottom: 520, vw: 390, vh: 844});
    recordInteraction('G4A Clip 390x844: Flip side reverses clipped half', flipClipDiff > 0.05, {flipClipDiff});

    await clickEl(cdp, '.dock-explode-popover .clip-action-btn:nth-of-type(2)', true); // Đặt lại cắt
    await sleep(400);
    await waitForRafs(cdp, 3);
    const resetAxisAttr = await cdp.eval(`document.querySelector('canvas')?.dataset.clipAxis || 'off'`);
    recordInteraction('G4A Clip 390x844: Reset cut restores full body', resetAxisAttr === 'off', {resetAxisAttr});
    await clickEl(cdp, '.dock-explode-popover .dock-popover-close', true);
    await sleep(200);

    // 7.1b Axial Thorax Light & Sagittal Head Dark screenshots + live FPS on 1440x900
    await setViewport(cdp, 1440, 900, false, false, 1);
    currentPhase = 'g4a-clip-axial-light-1440';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.region-chip:nth-of-type(2)', false); // Ngực
    await sleep(600);
    await clickEl(cdp, '.desktop-dock-main .explode-clip-tab:nth-of-type(2)', false); // Mặt cắt
    await sleep(160);
    await clickEl(cdp, '.desktop-dock-main .clip-axis-btn:nth-of-type(2)', false); // Ngang (Axial)
    await sleep(500);
    await waitForRafs(cdp, 3);
    // Measure approximate live FPS while rendering with active clipping (SwiftShader budget >= 2 frames / 1500ms)
    const fpsStart = await cdp.eval(`new Promise(resolve => {
      let frames = 0; const t0 = performance.now();
      const step = () => { frames++; if (performance.now() - t0 >= 1500) resolve({frames, ms: Math.round(performance.now() - t0), fps: +(frames * 1000 / (performance.now() - t0)).toFixed(1)}); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    })`);
    recordInteraction('G4A Clip 1440x900: Live rAF smoothness check', fpsStart.frames >= 2, fpsStart);
    await checkState('1440x900: G4A Axial Thorax Clip (studio-light)', 'g4a-clip-axial-thorax-light.png');

    // Click inside clipped thorax to verify picking inner structure works
    await mouseClick(cdp, 720, 460);
    await sleep(450);
    const pickedInsideClip = await cdp.eval(`!!document.querySelector('.detail-sheet')`);
    recordInteraction('G4A Clip 1440x900: Picking inside clipped thorax selects structure', pickedInsideClip, {pickedInsideClip});

    currentPhase = 'g4a-clip-sagittal-dark-1440';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: true});
    await clickEl(cdp, '.region-chip:nth-of-type(1)', false); // Đầu & Cổ
    await sleep(600);
    const headBeforeClip = await capturePng(cdp);
    await clickEl(cdp, '.desktop-dock-main .explode-clip-tab:nth-of-type(2)', false); // Mặt cắt
    await sleep(160);
    await clickEl(cdp, '.desktop-dock-main .clip-axis-btn:nth-of-type(3)', false); // Đứng dọc (Sagittal)
    await sleep(550);
    await waitForRafs(cdp, 3);
    const headSagPng = await capturePng(cdp, 'g4a-clip-sagittal-head-dark.png');
    const headSagDiff = diffPngRegion(headBeforeClip, headSagPng, {left: 400, top: 80, right: 1120, bottom: 680, vw: 1440, vh: 900});
    recordInteraction('G4A Clip 1440x900 Dark: Sagittal head cut changes canvas', headSagDiff > 0.08, {headSagDiff});
    await checkState('1440x900: G4A Sagittal Head Clip (cinematic-dark)', null);

    // 7.2 180° Camera Flip & Double-tap / Double-click Smooth Focus
    await setViewport(cdp, 390, 844, true, true, 2);
    currentPhase = 'g4a-controls-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.mobile-dock-bar .dock-tab-btn:nth-of-type(3)', true); // Góc nhìn
    await sleep(220);
    const before180Png = await capturePng(cdp);
    await clickEl(cdp, '.dock-flip180-btn', true);
    await sleep(450);
    await waitForRafs(cdp, 3);
    const after180Png = await capturePng(cdp);
    const diff180 = diffPngRegion(before180Png, after180Png, {left: 60, top: 100, right: 330, bottom: 520, vw: 390, vh: 844});
    recordInteraction('G4A Controls 390x844: 180° flip rotates view to opposite side', diff180 > 0.06, {diff180});
    await clickEl(cdp, '.dock-view-popover .dock-popover-close', true);
    await sleep(200);

    // Double-tap smooth focus on 390x844 (dispatch two genuine PointerEvent tap pairs inside one eval to avoid SwiftShader's ~1.3s CDP commit gap between touchEnd #1 and touchStart #2)
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    const beforeDblPng = await capturePng(cdp);
    await cdp.eval(`(async () => {
      const c = document.querySelector('canvas');
      if (!c) return;
      const origSet = c.setPointerCapture.bind(c);
      const origRel = c.releasePointerCapture.bind(c);
      c.setPointerCapture = () => {};
      c.releasePointerCapture = () => {};
      try {
        const fire = (type, pointerId) => c.dispatchEvent(new PointerEvent(type, {
          bubbles: true, cancelable: true, pointerId, pointerType: 'touch', isPrimary: true, button: 0, clientX: 195, clientY: 290,
        }));
        fire('pointerdown', 101);
        fire('pointerup', 101);
        await new Promise(r => setTimeout(r, 30));
        fire('pointerdown', 102);
        fire('pointerup', 102);
      } finally {
        c.setPointerCapture = origSet;
        c.releasePointerCapture = origRel;
      }
    })()`);
    await waitForRafs(cdp, 14);
    await sleep(250);
    const afterDblPng = await capturePng(cdp);
    const dblDiff = diffPngRegion(beforeDblPng, afterDblPng, {left: 40, top: 80, right: 350, bottom: 520, vw: 390, vh: 844});
    const dblInfo = await cdp.eval(`({dblSheetOpen: !!document.querySelector('.detail-sheet'), doubleTapFocus: document.querySelector('canvas')?.dataset.doubleTapFocus || ''})`);
    recordInteraction('G4A Controls 390x844: Double-tap opens Detail Peek & glides camera closer', dblInfo.dblSheetOpen && dblInfo.doubleTapFocus.length > 0 && dblDiff > 0.04, {...dblInfo, dblDiff});

    // 7.3 8 High-Yield Decks in Layers Sheet + X-Ray 3D + 1-Tap OSPE Launch
    currentPhase = 'g4a-highyield-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(280);
    await clickEl(cdp, '.layers-mode-tabs .layers-mode-tab:nth-of-type(2)', true); // Chuyên đề thi
    await sleep(280);
    const hyCount = await cdp.eval(`document.querySelectorAll('.high-yield-card').length`);
    recordInteraction('G4A High-Yield 390x844: 8 deck cards rendered cleanly in Layers', hyCount === 8, {hyCount});
    await checkState('390x844: G4A Layers High-Yield 8 Decks', 'g4a-layers-highyield-390.png');

    // View 3D Heart & Coronaries (card #3)
    await clickEl(cdp, '.high-yield-card:nth-of-type(3) .high-yield-card-main', true);
    await sleep(750);
    await waitForRafs(cdp, 3);
    await checkState('390x844: G4A High-Yield Heart & Coronaries 3D', 'g4a-highyield-heart-3d.png');

    // View 3D Cranial Nerves (card #1)
    const heartDeckPng = await capturePng(cdp);
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(240);
    await clickEl(cdp, '.high-yield-card:nth-of-type(1) .high-yield-card-main', true);
    await sleep(750);
    await waitForRafs(cdp, 3);
    const cnDeckPng = await capturePng(cdp);
    const deckSwitchDiff = diffPngRegion(heartDeckPng, cnDeckPng, {left: 40, top: 80, right: 350, bottom: 520, vw: 390, vh: 844});
    recordInteraction('G4A High-Yield 390x844: Switching Heart -> Cranial Nerves reframes 3D', deckSwitchDiff > 0.04, {deckSwitchDiff});

    // 1-Tap Quiz button on Heart & Coronaries
    await clickEl(cdp, 'button[aria-label="Mở các lớp hệ cơ quan"]', true);
    await sleep(240);
    await clickEl(cdp, '.high-yield-card:nth-of-type(3) .high-yield-quiz-btn', true);
    await sleep(320);
    const deckOspeReady = await cdp.eval(`(() => ({
      setupOpen: !!document.querySelector('.ospe-setup-card'),
      activeDeckChip: document.querySelector('.ospe-chip--deck.is-active .ospe-chip-deck-title')?.textContent?.trim() || '',
    }))()`);
    recordInteraction('G4A High-Yield 390x844: 1-tap Quiz opens OSPE pre-selected on Heart deck', deckOspeReady.setupOpen && deckOspeReady.activeDeckChip.includes('Tim'), deckOspeReady);
    await clickEl(cdp, '.ospe-icon-close', true);
    await sleep(200);

    // 7.4 Personal Study Notes Persistence & 1-Tap Anatomy Issue Report (390x844)
    currentPhase = 'g4a-notes-390';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.removeItem('human-atlas.study-notes');`);
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true, waitMs: 300});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
    await sleep(320);
    await clickEl(cdp, '.study-note-trigger', true);
    await sleep(200);
    await clickEl(cdp, '.study-note-textarea', true);
    await cdp.send('Input.insertText', {text: 'Liệt TK quay -> bàn tay rũ'});
    await sleep(160);
    await clickEl(cdp, '.study-note-save-btn', true);
    await sleep(260);
    await clickEl(cdp, '.anatomy-report-trigger', true);
    await sleep(220);
    await checkState('390x844: G4A Detail Expanded with Study Note + Report box', 'g4a-detail-notes-390.png');

    // Reload and verify note persists in localStorage and renders inside Detail Sheet
    await openShareConcept(cdp, 'FMA7088', {keepStorage: true, waitMs: 300});
    await clickEl(cdp, '.detail-peek-bar button[aria-label="Mở rộng"]', true);
    await sleep(280);
    const persistedNote = await cdp.eval(`document.querySelector('.study-note-text')?.textContent?.trim() || ''`);
    recordInteraction('G4A Study Notes 390x844: persists across reload in localStorage', persistedNote === 'Liệt TK quay -> bàn tay rũ', {persistedNote});

    // Save Heart & verify has-note dot appears in Saved panel
    await clickEl(cdp, '.detail-actions button[aria-label="Lưu cấu trúc"]', true);
    await sleep(200);
    await clickEl(cdp, '.detail-sheet [data-slot="sheet-close"]', true);
    await sleep(200);
    await clickEl(cdp, '.saved-trigger-btn', true);
    await sleep(260);
    const hasNoteDotInSaved = await cdp.eval(`!!document.querySelector('.saved-structure-open .has-note-dot')`);
    recordInteraction('G4A Study Notes 390x844: dot indicator visible in Saved panel', hasNoteDotInSaved, {hasNoteDotInSaved});
    await clickEl(cdp, '.saved-panel button[aria-label="Đóng bảng"]', true);
    await sleep(180);

    // 7.5 OSPE Edge Cases: Timer = 0s Timeout & Mid-Quiz VI <-> EN Switch
    currentPhase = 'g4a-ospe-timeout-390';
    await loadApp(cdp, `${PREVIEW_URL}/?ospeQuickTimer=1`, {language: 'vi', theme: 'studio-light', clearPro: true});
    await cdp.eval(`localStorage.removeItem('human-atlas.ospe-mistakes');`);
    await clickEl(cdp, '.ospe-trigger-btn', true);
    await waitOspeStart();
    await clickEl(cdp, '.ospe-options-row-2col .ospe-section:nth-of-type(2) .ospe-pill-btn:nth-of-type(2)', true); // 30s (quickTimer=2s)
    await sleep(120);
    await clickEl(cdp, '.ospe-options-row-2col .ospe-section:first-child .ospe-pill-btn:nth-of-type(1)', true); // 5 Qs
    await sleep(120);
    await clickEl(cdp, '.ospe-start-btn', true);
    // Wait up to 6s for real 2s -> 1s -> 0s countdown to trigger timeout
    const timeoutStart = Date.now();
    let timedOut = false;
    while (Date.now() - timeoutStart < 6000) {
      timedOut = await cdp.eval(`!!document.querySelector('.ospe-status-pill.is-timeout')`);
      if (timedOut) break;
      await sleep(250);
    }
    const timeoutInfo = await cdp.eval(`(() => ({
      timedOut: !!document.querySelector('.ospe-status-pill.is-timeout'),
      statusText: document.querySelector('.ospe-status-pill')?.textContent?.trim() || '',
      disabledOpts: [...document.querySelectorAll('.ospe-option-btn')].filter(b => b.disabled).length,
      hasNext: !!document.querySelector('.ospe-next-btn'),
      mistakes: (() => { try { return JSON.parse(localStorage.getItem('human-atlas.ospe-mistakes') || '{}').entries?.length || 0; } catch { return -1; } })(),
    }))()`);
    recordInteraction(
      'G4A OSPE Timer 390x844: reaching 0s locks 4 options, shows timeout, logs mistake',
      timeoutInfo.timedOut && timeoutInfo.disabledOpts === 4 && timeoutInfo.hasNext && timeoutInfo.mistakes >= 1,
      timeoutInfo,
    );
    await checkState('390x844: G4A OSPE Timer Timeout', 'g4a-ospe-timeout-390.png');

    // Move to Q2 and test instant VI <-> EN language switch mid-quiz
    await clickEl(cdp, '.ospe-next-btn', true);
    await sleep(400);
    const q2Vi = await cdp.eval(`({
      progress: document.querySelector('.ospe-hud-progress')?.textContent?.trim() || '',
      opts: [...document.querySelectorAll('.ospe-option-label')].map(e => e.textContent.trim()),
    })`);
    await clickEl(cdp, '.ospe-hud-lang-btn', true); // VI -> EN
    await sleep(260);
    const q2En = await cdp.eval(`({
      progress: document.querySelector('.ospe-hud-progress')?.textContent?.trim() || '',
      opts: [...document.querySelectorAll('.ospe-option-label')].map(e => e.textContent.trim()),
    })`);
    const changedToEn = q2Vi.opts.length === 4 && q2En.opts.length === 4 && q2En.progress.includes('2/5') && q2Vi.opts.some((t, i) => t !== q2En.opts[i]);
    await clickEl(cdp, '.ospe-hud-lang-btn', true); // EN -> VI
    await sleep(220);
    const q2ViBack = await cdp.eval(`[...document.querySelectorAll('.ospe-option-label')].map(e => e.textContent.trim())`);
    recordInteraction(
      'G4A OSPE Mid-Quiz VI<->EN 390x844: updates all 4 options immediately without losing question',
      changedToEn && q2ViBack.join('|') === q2Vi.opts.join('|'),
      {q2Vi, q2En},
    );
    await clickEl(cdp, '.ospe-hud-exit', true);
    await sleep(160);
    const confirmLeave = await cdp.eval(`!!document.querySelector('.ospe-confirm-leave')`);
    if (confirmLeave) await clickEl(cdp, '.ospe-confirm-leave', true);
    await sleep(200);

    // 7.6 Responsive invariant spot checks on 844x390 & 1042x654 for new tabs/decks
    await setViewport(cdp, 844, 390, true, true, 2);
    currentPhase = 'g4a-landscape-844';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.mobile-dock-bar .dock-tab-btn:nth-of-type(2)', true);
    await sleep(220);
    await clickEl(cdp, '.dock-explode-popover .explode-clip-tab:nth-of-type(2)', true);
    await sleep(220);
    await checkState('844x390: G4A Explode/Clip popover (landscape)', null);
    await clickEl(cdp, '.dock-explode-popover .dock-popover-close', true);

    await setViewport(cdp, 1042, 654, false, false, 1);
    currentPhase = 'g4a-laptop-1042';
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.layers-mode-tabs .layers-mode-tab:nth-of-type(2)', false);
    await sleep(220);
    await checkState('1042x654: G4A High-Yield Decks in Layers panel', null);

    // =======================================================================
    // 8. BATCH 4B DEEP E2E: PWA & SW, Seeded OSPE Challenge, Pro Gate Modal
    // =======================================================================

    // 8.1 PWA Manifest, Icons, Service Worker & Offline Banner (390x844)
    currentPhase = 'g4b-pwa-390';
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    const manifestRes = await fetch(`${PREVIEW_URL}/manifest.webmanifest`);
    const manifestJson = manifestRes.ok ? await manifestRes.json() : null;
    const swRes = await fetch(`${PREVIEW_URL}/sw.js`);
    const icon192Res = await fetch(`${PREVIEW_URL}/icon-192.png`);
    const icon512Res = await fetch(`${PREVIEW_URL}/icon-512.png`);
    recordInteraction(
      'G4B PWA: manifest.webmanifest, sw.js & 192/512 PNG icons return 200 OK',
      manifestRes.status === 200 && manifestJson?.display === 'standalone' && swRes.status === 200 && icon192Res.status === 200 && icon512Res.status === 200,
      {manifestStatus: manifestRes.status, display: manifestJson?.display, swStatus: swRes.status, i192: icon192Res.status, i512: icon512Res.status},
    );

    const swState = await cdp.eval(`(async () => {
      if (!('serviceWorker' in navigator)) return {supported: false};
      try {
        const reg = await Promise.race([
          navigator.serviceWorker.ready,
          new Promise(res => setTimeout(() => res(null), 6000)),
        ]);
        return {supported: true, registered: Boolean(reg), active: Boolean(reg?.active), scope: reg?.scope || ''};
      } catch (e) {
        return {supported: true, error: String(e)};
      }
    })()`);
    recordInteraction('G4B PWA: Service Worker registers & activates cleanly', Boolean(swState?.registered && swState?.active), swState);

    // Settings popover shows PWA Offline status cleanly on 390x844
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(280);
    const pwaStatusText = await cdp.eval(`document.querySelector('.pwa-status-box')?.textContent?.trim() || ''`);
    recordInteraction('G4B PWA 390x844: Settings popover shows Offline status & chunk count', pwaStatusText.length > 5 && /offline|gói 3D/i.test(pwaStatusText), {pwaStatusText});
    await checkState('390x844: G4B Settings popover with PWA offline status', 'g4b-settings-pwa-390.png');
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(200);

    // Simulate offline/online event toggle for banner
    await cdp.eval(`window.dispatchEvent(new Event('offline'));`);
    await sleep(220);
    const offlineBannerCheck = await cdp.eval(`(() => {
      const b = document.querySelector('.offline-banner');
      if (!b) return {visible: false};
      const r = b.getBoundingClientRect();
      return {visible: r.height > 10 && r.width > 80, text: b.textContent.trim(), top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1)};
    })()`);
    // Note: navigator.onLine stays true unless overridden, so verify event wiring safely via CDP offline emulation
    await cdp.send('Network.emulateNetworkConditions', {offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0});
    await cdp.eval(`window.dispatchEvent(new Event('offline'));`);
    await sleep(220);
    const offlineBannerActive = await cdp.eval(`!!document.querySelector('.offline-banner')`);
    await cdp.send('Network.emulateNetworkConditions', {offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1});
    await cdp.eval(`window.dispatchEvent(new Event('online'));`);
    await sleep(220);
    const offlineBannerHidden = await cdp.eval(`!document.querySelector('.offline-banner')`);
    recordInteraction('G4B PWA 390x844: Offline banner shows offline & auto-hides online', offlineBannerActive && offlineBannerHidden, {offlineBannerActive, offlineBannerHidden, offlineBannerCheck});

    // 8.2 Seeded OSPE Challenge (#ospe=1&...): identical Q1 & 4 options across reload/device
    currentPhase = 'g4b-ospe-challenge';
    await setViewport(cdp, 1440, 900, false, false, 1);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.ospe-trigger-btn', false);
    await waitOspeStart();
    await clickEl(cdp, '.ospe-chip-grid .ospe-chip:nth-of-type(2)', false); // Đầu & Cổ
    await sleep(120);
    await clickEl(cdp, '.ospe-start-btn', false); // Free default: 5 Qs MCQ
    await sleep(800);
    await waitForRafs(cdp, 3);
    const firstRunQ1 = await cdp.eval(`[...document.querySelectorAll('.ospe-option-btn .ospe-option-label')].map(el => el.textContent.trim())`);
    for (let qi = 0; qi < 5; qi++) {
      await clickEl(cdp, '.ospe-option-btn:nth-of-type(1)', false);
      await sleep(180);
      await clickEl(cdp, '.ospe-next-btn', false);
      await sleep(260);
    }
    const shareUrl = await cdp.eval(`document.querySelector('.ospe-summary-btn--share')?.getAttribute('data-challenge-url') || ''`);
    await cdp.send('Browser.grantPermissions', {permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'], origin: PREVIEW_URL}).catch(() => {});
    await clickEl(cdp, '.ospe-summary-btn--share', false);
    await sleep(260);
    const shareBtnText = await cdp.eval(`document.querySelector('.ospe-summary-btn--share')?.textContent?.trim() || ''`);
    await checkState('1440x900: G4B OSPE Summary with Share Challenge button', 'g4b-ospe-challenge-summary-share-1440.png');
    recordInteraction(
      'G4B Seeded OSPE 1440x900: Summary exposes valid #ospe=1&... share URL',
      shareUrl.includes('#ospe=1&') && shareUrl.includes('seed=') && !shareUrl.includes('pro='),
      {shareUrl, shareBtnText, firstRunQ1},
    );

    // Open challenge link on mobile 390x844
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, shareUrl, {language: 'vi', theme: 'studio-light', clearPro: true});
    await sleep(450);
    const landingInfo = await cdp.eval(`(() => ({
      open: !!document.querySelector('.ospe-challenge-card'),
      title: document.querySelector('.ospe-challenge-card h2')?.textContent?.trim() || '',
      target: document.querySelector('.ospe-challenge-target-card')?.textContent?.trim() || '',
    }))()`);
    await checkState('390x844: G4B OSPE Challenge landing card', 'g4b-ospe-challenge-landing-390.png');
    await clickEl(cdp, '.ospe-challenge-start-btn', true);
    await sleep(750);
    await waitForRafs(cdp, 3);
    const secondRunQ1 = await cdp.eval(`[...document.querySelectorAll('.ospe-option-btn .ospe-option-label')].map(el => el.textContent.trim())`);
    const identicalQ1 = firstRunQ1.length === 4 && secondRunQ1.length === 4 && firstRunQ1.join('|') === secondRunQ1.join('|');
    recordInteraction(
      'G4B Seeded OSPE Challenge 390x844: Landing & 100% identical Q1 + 4 options',
      landingInfo.open && landingInfo.target.includes('/5') && identicalQ1,
      {landingInfo, firstRunQ1, secondRunQ1},
    );

    // 8.3 Free/Pro Gate & ProActivationModal (390x844 light/dark + 1440x900)
    currentPhase = 'g4b-pro-modal';
    await setViewport(cdp, 390, 844, true, true, 2);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(220);
    await clickEl(cdp, '.pro-settings-action', true);
    await sleep(280);
    await checkState('390x844: G4B ProActivationModal (studio-light, Free)', 'g4b-pro-modal-390-light.png');

    // Submit invalid key -> clear error, no break
    await clickEl(cdp, '#pro-license-key-input', true);
    await cdp.send('Input.insertText', {text: 'HA-PRO-TEST-ZZZZ'});
    await sleep(100);
    await clickEl(cdp, '.pro-activation-submit', true);
    await sleep(220);
    const invalidErr = await cdp.eval(`document.querySelector('.pro-activation-error')?.textContent?.trim() || ''`);
    recordInteraction('G4B Pro Modal 390x844: invalid key displays error cleanly', invalidErr.length > 5, {invalidErr});

    // Clear input and enter valid beta key
    await cdp.eval(`(() => {
      const inp = document.querySelector('#pro-license-key-input');
      if (inp) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(inp, '');
        inp.dispatchEvent(new Event('input', {bubbles: true}));
      }
    })()`);
    await cdp.send('Input.insertText', {text: 'HA-PRO-BETA-YHRW'});
    await sleep(100);
    await clickEl(cdp, '.pro-activation-submit', true);
    await sleep(260);
    const proUnlocked = await cdp.eval(`!!document.querySelector('.pro-active-status')`);
    recordInteraction('G4B Pro Modal 390x844: valid Beta Key unlocks Pro immediately', proUnlocked, {proUnlocked});

    // Reload and verify license persists + inspect Dark theme modal
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'cinematic-dark', clearPro: false});
    await clickEl(cdp, '.mobile-options-trigger', true);
    await sleep(220);
    await clickEl(cdp, '.pro-settings-action', true);
    await sleep(280);
    const persistedPro = await cdp.eval(`!!document.querySelector('.pro-active-status .pro-active-key')`);
    await checkState('390x844: G4B ProActivationModal (cinematic-dark, Active)', 'g4b-pro-modal-390-dark.png');

    // Deactivate cleanly back to Free
    await clickEl(cdp, '.pro-deactivate-btn', true);
    await sleep(240);
    const licAfterDeact = await cdp.eval(`localStorage.getItem('human-atlas.pro-license')`);
    recordInteraction('G4B Pro Modal 390x844: persists across reload & Deactivate clears cleanly', persistedPro && licAfterDeact === null, {persistedPro, licAfterDeact});

    // Desktop 1440x900 Settings -> ProActivationModal check
    await setViewport(cdp, 1440, 900, false, false, 1);
    await loadApp(cdp, PREVIEW_URL, {language: 'vi', theme: 'studio-light', clearPro: true});
    await clickEl(cdp, '.mobile-options-trigger', false);
    await sleep(220);
    await checkState('1440x900: G4B Desktop Settings popover', 'g4b-settings-desktop-1440.png');
    await clickEl(cdp, '.pro-settings-action', false);
    await sleep(260);
    await checkState('1440x900: G4B ProActivationModal (Free)', null);
    await clickEl(cdp, '.pro-activation-close', false);
    await sleep(180);

    // Final error tally
    const totalErrors =
      report.errors.consoleErrors.length +
      report.errors.pageErrors.length +
      report.errors.logErrors.length +
      report.errors.httpErrors.length +
      report.errors.networkFailures.length;
    recordInteraction('All viewports: 0 console/page/log/4xx-5xx errors', totalErrors === 0, report.errors);

  } finally {
    if (cdp) cdp.close();
    killTree(chromeProc);
    killTree(devProc);
    killTree(previewProc);
  }

  fs.writeFileSync(path.join(AUDIT_DIR, 'audit-report.json'), JSON.stringify(report, null, 2));
  console.log(`\n=== AUDIT SUMMARY: ${report.passedStates}/${report.statesChecked} states PASS, ${report.failedStates} FAIL ===`);
  console.log(`Screenshots saved in: ${AUDIT_DIR}`);
  if (report.failedStates > 0) process.exitCode = 1;
}

main().catch(err => {
  console.error('Audit fatal error:', err);
  process.exit(1);
});
