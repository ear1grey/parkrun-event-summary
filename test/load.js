// Loads a fixture page into jsdom and evaluates the extension's plain scripts
// into it, in manifest order, so tests exercise the same code the browser runs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const CORE = ['src/lib/results-page.js', 'src/pes/core.js', 'src/pes/distances.js', 'src/pes/extract.js', 'src/pes/stats.js', 'src/pes/text.js'];

export function load(fixture, url, scripts = CORE) {
  const html = fixture ? readFileSync(join(root, 'test/fixtures', fixture), 'utf8') : '<!DOCTYPE html><html><body></body></html>';
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  for (const script of scripts) dom.window.eval(readFileSync(join(root, script), 'utf8'));
  return dom.window;
}

export const read = (path) => readFileSync(join(root, path), 'utf8');
export const wait = (ms = 0) => new Promise((resolve) => { setTimeout(resolve, ms); });

const manifest = JSON.parse(read('manifest.json'));
const isLibrary = (path) => /chart\.js|labels\.js|html2canvas/.test(path) && path.startsWith('src/lib/');
export const PAGE_SCRIPTS = manifest.content_scripts[0].js.filter((p) => !isLibrary(p));
export const ROSTER_SCRIPTS = manifest.content_scripts[1].js.filter((p) => !isLibrary(p));

// Sets the page's clock, for cards that depend on today's date. Month is 1 to 12.
export function setToday(w, year, month, day) {
  const Real = w.Date;
  w.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args);
      else super(year, month - 1, day, 12);
    }
  };
}

// An in-memory chrome.* with just what the extension calls.
export function stubChrome(store = {}) {
  const listeners = [];
  const changed = () => listeners.forEach((fn) => fn());
  return {
    runtime: { getURL: (p) => `/${p}`, getManifest: () => ({ version: 'test' }), openOptionsPage() {} },
    tabs: { getCurrent: () => Promise.resolve({ id: 1 }), query: () => Promise.resolve([]) },
    permissions: { contains: () => Promise.resolve(false), request: () => Promise.resolve(true), remove: () => Promise.resolve(true) },
    storage: {
      onChanged: { addListener: (fn) => listeners.push(fn) },
      local: {
        get: (k) => Promise.resolve(k === null ? { ...store } : { [k]: store[k] }),
        set: (o) => { Object.assign(store, o); changed(); return Promise.resolve(); },
        remove: (k) => { delete store[k]; changed(); return Promise.resolve(); },
        clear: () => { for (const k of Object.keys(store)) delete store[k]; changed(); return Promise.resolve(); },
      },
    },
  };
}

// jsdom has no canvas, so charts are created but never drawn.
class ChartStub {
  constructor(canvas, config) { this.config = config; }

  destroy() { this.destroyed = true; }
}
ChartStub.Tooltip = { positioners: {} };
ChartStub.getChart = () => undefined;

// Posters do draw, onto a canvas that records what was written on it: each
// canvas lists its words as canvas.written = [{ text, size }].
export function stubCanvas(w) {
  const proto = w.HTMLCanvasElement.prototype;
  proto.getContext = function getContext() {
    const canvas = this;
    canvas.written = [];
    canvas.arcs = [];
    const size = () => Number(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 10);
    const ctx = {
      font: '',
      measureText: (text) => ({ width: String(text).length * size() * 0.52 }),
      fillText: (text) => canvas.written.push({ text: String(text), size: size() }),
      createLinearGradient: () => ({ addColorStop() {} }),
    };
    ctx.arc = (x, y) => canvas.arcs.push([x, y]);
    for (const name of ['beginPath', 'closePath', 'moveTo', 'lineTo', 'bezierCurveTo', 'roundRect', 'fill', 'stroke',
      'fillRect', 'clearRect', 'drawImage', 'setLineDash', 'clip', 'save', 'restore', 'translate', 'scale']) ctx[name] = () => {};
    return ctx;
  };
  proto.toBlob = function toBlob(done) { done(new w.Blob([JSON.stringify({ width: this.width, height: this.height })])); };
}

// Like load(), but runs the page's real entry point: fixture in, finished cards out.
// `before(window)` runs ahead of the extension's scripts.
export async function openPage(fixture, url, { scripts = PAGE_SCRIPTS, store = {}, before } = {}) {
  const dom = new JSDOM(read(`test/fixtures/${fixture}`), { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = stubChrome(store);
  w.Chart = ChartStub;
  stubCanvas(w);
  w.Element.prototype.scrollIntoView = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  before?.(w);
  for (const script of scripts) w.eval(read(script));
  await wait(60);
  return w;
}

export async function openSettings({ store = {} } = {}) {
  const dom = new JSDOM(read('src/settings/settings.html'), { url: 'https://extension.test/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = stubChrome(store);
  for (const script of ['src/pes/core.js', 'src/settings/settings.js']) w.eval(read(script));
  await wait(30);
  return w;
}
