// Loads a fixture page into jsdom and evaluates the extension's plain scripts
// into it, in manifest order, so tests exercise the same code the browser runs.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const CORE = ['src/lib/results-page.js', 'src/pes/core.js', 'src/pes/extract.js', 'src/pes/stats.js', 'src/pes/text.js'];

export function load(fixture, url, scripts = CORE) {
  const html = fixture ? readFileSync(join(root, 'test/fixtures', fixture), 'utf8') : '<!DOCTYPE html><html><body></body></html>';
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' });
  for (const script of scripts) dom.window.eval(readFileSync(join(root, script), 'utf8'));
  return dom.window;
}
