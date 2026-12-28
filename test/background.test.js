// Which layout people start on: Crowd for new installs, and the Bento boxes they
// already know for anyone updating from a version that had nothing else.
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { openPage, stubChrome, wait } from './load.js';

const source = readFileSync(new URL('../src/background.js', import.meta.url), 'utf8');
const RESULTS = 'https://www.parkrun.org.uk/testville/results/2026-12-12/';
const LAYOUT = 'pes-layout';

// Runs the background script, then tells it what the browser says happened.
async function happened(details, store = {}, change = () => {}) {
  const installed = [];
  const event = { addListener: () => {} };
  const chrome = stubChrome(store);
  Object.assign(chrome.runtime, { onInstalled: { addListener: (fn) => installed.push(fn) }, onStartup: event });
  Object.assign(chrome.permissions, { onAdded: event, onRemoved: event });
  chrome.scripting = { getRegisteredContentScripts: () => Promise.resolve([]) };
  change(chrome);
  runInNewContext(source, { chrome, console });
  for (const listener of installed) listener(details);
  await wait(5);
  return store;
}
const opensIn = async (store) => {
  const w = await openPage('results-en.html', RESULTS, { store });
  return w.document.querySelector('#infographic').poster ? 'crowd' : 'bento';
};

describe('the layout people start on', () => {
  it('is Crowd for a new install', async () => {
    const store = await happened({ reason: 'install' });
    expect(await opensIn(store)).toBe('crowd');
  });

  it.each(['1.2.1', '2.0.0', '2.1.0', '2.2.0'])('is still Bento for someone updating from %s', async (previousVersion) => {
    const store = await happened({ reason: 'update', previousVersion });
    expect(store[LAYOUT]).toBe('bento');
    expect(await opensIn(store)).toBe('bento');
  });

  it.each(['2.2.1', '2.3.0', '2.10.0', '3.0'])('stays Crowd when someone who started on it updates from %s', async (previousVersion) => {
    const store = await happened({ reason: 'install' });
    await happened({ reason: 'update', previousVersion }, store);
    expect(await opensIn(store)).toBe('crowd');
  });

  it('stays Bento through later updates', async () => {
    const store = await happened({ reason: 'update', previousVersion: '2.2.0' });
    await happened({ reason: 'update', previousVersion: '2.3.0' }, store);
    expect(await opensIn(store)).toBe('bento');
  });

  it('never overrides a choice already made', async () => {
    const store = await happened({ reason: 'update', previousVersion: '2.2.0' }, { [LAYOUT]: 'crowd' });
    expect(store[LAYOUT]).toBe('crowd');
  });

  it('takes no notice when it is only the browser that was updated', async () => {
    expect(await happened({ reason: 'chrome_update' })).toEqual({});
  });

  it('carries on if storage cannot be reached', async () => {
    const broken = (chrome) => { chrome.storage.local.get = () => Promise.reject(new Error('no storage')); };
    await expect(happened({ reason: 'update', previousVersion: '2.2.0' }, {}, broken)).resolves.toEqual({});
  });
});
