// Background script (a service worker in Chrome, an event page in Firefox).
// Its only job: keep the "Where we ran" card registered for parkrun.com club
// reports exactly while the user has granted that optional permission. Firefox
// drops registered scripts on update, so this re-checks on every start.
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

chrome.runtime.onInstalled.addListener(syncClubScript);
chrome.runtime.onStartup.addListener(syncClubScript);
chrome.permissions.onAdded.addListener(syncClubScript);
chrome.permissions.onRemoved.addListener(syncClubScript);
