// Minimal Chrome DevTools Protocol client and browser launcher. No dependencies (Node 22+ has WebSocket).
// Used by scripts/record-sim.mjs and scripts/shoot-sim.mjs to drive the local Chrome headlessly.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

export function findChrome(explicit = process.env.CHROME) {
  const path_ = explicit ?? CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!path_ || !existsSync(path_)) throw new Error('找不到 Chrome。請用環境變數 CHROME 指定路徑。');
  return path_;
}

/** WebGL backend flags. Headless Chrome may have no GPU: swiftshader is the software fallback. */
export const GL_FLAGS = {
  default: [],
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  metal: ['--use-angle=metal', '--ignore-gpu-blocklist'],
  gl: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist'],
};

/** A DevTools WebSocket connection: send() commands, on() events. */
export class Cdp {
  #ws;
  #nextId = 1;
  #pending = new Map();
  #listeners = new Map();

  static connect(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      const cdp = new Cdp(ws);
      ws.addEventListener('open', () => resolve(cdp), { once: true });
      ws.addEventListener('error', () => reject(new Error(`DevTools connection failed: ${url}`)), { once: true });
    });
  }

  constructor(ws) {
    this.#ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id) {
        const p = this.#pending.get(msg.id);
        if (!p) return;
        this.#pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
        else p.resolve(msg.result);
      } else {
        for (const fn of this.#listeners.get(msg.method) ?? []) fn(msg.params, msg.sessionId);
      }
    });
    ws.addEventListener('close', () => {
      for (const p of this.#pending.values()) p.reject(new Error('DevTools connection closed'));
      this.#pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, method });
      this.#ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }

  on(method, fn) {
    if (!this.#listeners.has(method)) this.#listeners.set(method, []);
    this.#listeners.get(method).push(fn);
  }

  close() {
    this.#ws.close();
  }
}

/** Start Chrome with remote debugging and connect to it. */
export async function launchBrowser({ chrome, headless = true, gl = 'default', extraArgs = [] } = {}) {
  const exe = findChrome(chrome);
  const profile = await mkdtemp(path.join(tmpdir(), 'taipei-sim-chrome-'));
  const args = [
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--mute-audio',
    '--hide-scrollbars',
    '--force-color-profile=srgb',
    ...(headless ? ['--headless=new'] : []),
    ...(GL_FLAGS[gl] ?? (() => { throw new Error(`Unknown --gl ${gl}. Use ${Object.keys(GL_FLAGS).join(', ')}`); })()),
    ...extraArgs,
    'about:blank',
  ];
  const proc = spawn(exe, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => reject(new Error('Chrome did not report a DevTools address in 20 s')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once('exit', (code) => reject(new Error(`Chrome exited early (code ${code})`)));
  });
  const cdp = await Cdp.connect(wsUrl);
  const close = async () => {
    try {
      cdp.close();
    } catch { /* already closed */ }
    proc.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  };
  return { cdp, close, proc };
}

/** One browser tab with console, exception and network collectors. */
export class Page {
  #cdp;
  #session;
  console = [];
  exceptions = [];
  requests = new Map(); // requestId -> { url, status, failed }

  static async open(cdp, { width, height, deviceScaleFactor = 1, mobile = false } = {}) {
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(cdp, sessionId, targetId);
    await Promise.all(['Page', 'Runtime', 'Network', 'Log'].map((d) => cdp.send(`${d}.enable`, {}, sessionId)));
    await page.setViewport({ width, height, deviceScaleFactor, mobile });
    return page;
  }

  constructor(cdp, session, targetId) {
    this.#cdp = cdp;
    this.#session = session;
    this.targetId = targetId;
    const mine = (fn) => (params, sid) => sid === session && fn(params);
    cdp.on('Runtime.consoleAPICalled', mine((p) => this.console.push({ type: p.type, text: p.args.map((a) => a.value ?? a.description ?? '').join(' ') })));
    cdp.on('Runtime.exceptionThrown', mine((p) => this.exceptions.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text)));
    cdp.on('Log.entryAdded', mine((p) => this.console.push({ type: p.entry.level, text: `${p.entry.text} ${p.entry.url ?? ''}`.trim(), source: p.entry.source })));
    cdp.on('Network.requestWillBeSent', mine((p) => this.requests.set(p.requestId, { url: p.request.url })));
    cdp.on('Network.responseReceived', mine((p) => {
      const r = this.requests.get(p.requestId);
      if (r) r.status = p.response.status;
    }));
    cdp.on('Network.loadingFailed', mine((p) => {
      const r = this.requests.get(p.requestId);
      if (r) r.failed = p.errorText;
    }));
  }

  send(method, params) {
    return this.#cdp.send(method, params, this.#session);
  }

  setViewport({ width, height, deviceScaleFactor = 1, mobile = false }) {
    return this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
  }

  async goto(url, timeoutMs = 60000) {
    const loaded = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Page load timed out: ${url}`)), timeoutMs);
      this.#cdp.on('Page.loadEventFired', (_p, sid) => {
        if (sid === this.#session) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const nav = await this.send('Page.navigate', { url });
    if (nav.errorText) throw new Error(`Navigation failed: ${nav.errorText}`);
    await loaded;
  }

  /** Evaluate an expression (promises are awaited); returns the JSON value. */
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    }
    return r.result.value;
  }

  /**
   * @param {{ format?: 'png'|'jpeg', quality?: number, clip?: { x: number, y: number, width: number, height: number, scale: number } }} [opts]
   *   clip: only this rectangle of the page, in CSS pixels
   * @returns {Promise<Buffer>}
   */
  async screenshot({ format = 'png', quality = 92, clip } = {}) {
    const { data } = await this.send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality } : {}), ...(clip ? { clip } : {}), fromSurface: true });
    return Buffer.from(data, 'base64');
  }

  /** Console errors and uncaught exceptions seen so far. */
  errors() {
    return [
      ...this.console.filter((m) => m.type === 'error').map((m) => `console.error: ${m.text}`),
      ...this.exceptions.map((e) => `exception: ${e}`),
    ];
  }

  /** Requests whose URL matches a pattern: counts by outcome. */
  requestStats(pattern) {
    const hit = [...this.requests.values()].filter((r) => pattern.test(r.url));
    return {
      total: hit.length,
      ok: hit.filter((r) => r.status >= 200 && r.status < 400).length,
      failed: hit.filter((r) => r.failed || r.status >= 400).map((r) => ({ url: r.url, status: r.status, failed: r.failed })),
    };
  }

  async close() {
    await this.#cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {});
  }
}
