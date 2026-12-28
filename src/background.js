// Background script (a service worker in Chrome, an event page in Firefox).
// It has two jobs. One is to keep the "Where we ran" card registered for
// parkrun.com club reports exactly while the user has granted that optional
// permission. Firefox drops registered scripts on update, so this re-checks on
// every start. The other is to leave people who update with the layout they know.
'use strict';

const CLUB_SCRIPT = {
  id: 'pes-club-report',
  matches: ['*://www.parkrun.com/results/consolidatedclub/*'],
  js: ['src/lib/chart.js', 'src/lib/labels.js', 'src/lib/html2canvas.min.js', 'src/pes/core.js', 'src/pes/stats.js',
    'src/pes/charts.js', 'src/pes/share.js', 'src/club.js'],
  css: ['src/pes/pes.css', 'src/style.css'],
  runAt: 'document_end',
};

async function syncClubScript() {
  try {
    const granted = await chrome.permissions.contains({ origins: CLUB_SCRIPT.matches });
    const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [CLUB_SCRIPT.id] });
    // A registration left by an older version may list different files.
    const stale = registered && JSON.stringify([registered.js, registered.css]) !== JSON.stringify([CLUB_SCRIPT.js, CLUB_SCRIPT.css]);
    if (registered && (!granted || stale)) await chrome.scripting.unregisterContentScripts({ ids: [CLUB_SCRIPT.id] });
    if (granted && (!registered || stale)) await chrome.scripting.registerContentScripts([CLUB_SCRIPT]);
  } catch (error) {
    console.warn('parkrun Event Summary: could not update the club report script', error);
  }
}

// Results pages open in the Crowd layout unless another is saved (script.js).
// Anyone coming from this version or earlier has only ever seen the Bento boxes,
// so theirs is saved for them. Never raise this number: people who started on
// Crowd have nothing saved, and would be switched.
const LAST_WITH_BENTO_ONLY = '2.2.0';
const LAYOUT_KEY = 'pes-layout';

function isLater(version, than) {
  const [a, b] = [version, than].map((v) => v.split('.').map(Number));
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const gap = (a[i] ?? 0) - (b[i] ?? 0);
    if (gap !== 0) return gap > 0;
  }
  return false;
}

async function keepFamiliarLayout({ reason, previousVersion = '0' }) {
  if (reason !== 'update' || isLater(previousVersion, LAST_WITH_BENTO_ONLY)) return;
  try {
    const saved = await chrome.storage.local.get(LAYOUT_KEY);
    if (!saved[LAYOUT_KEY]) await chrome.storage.local.set({ [LAYOUT_KEY]: 'bento' });
  } catch (error) {
    console.warn('parkrun Event Summary: could not save the layout', error);
  }
}

chrome.runtime.onInstalled.addListener(syncClubScript);
chrome.runtime.onInstalled.addListener(keepFamiliarLayout);
chrome.runtime.onStartup.addListener(syncClubScript);
chrome.permissions.onAdded.addListener(syncClubScript);
chrome.permissions.onRemoved.addListener(syncClubScript);
