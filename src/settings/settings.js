// Settings page, also used as the toolbar popup (shorter: no permission
// switches, no data list, because a permission prompt can close a popup).
// Reads and writes only chrome.storage.local; never fetches anything.
(async function () {
  'use strict';

  const PES = globalThis.PES;
  const $ = (id) => document.getElementById(id);
  const store = chrome.storage.local;
  const CLUB_REPORTS = ['*://www.parkrun.com/results/consolidatedclub/*'];

  const inPopup = !(await chrome.tabs.getCurrent().catch(() => null));
  document.body.classList.toggle('popup', inPopup);
  for (const el of document.querySelectorAll(inPopup ? '[data-full]' : '[data-popup]')) el.hidden = true;
  for (const el of document.querySelectorAll(inPopup ? '[data-popup]' : '[data-full]')) el.hidden = false;
  $('version').textContent = `Version ${chrome.runtime.getManifest().version}`;

  for (const link of document.querySelectorAll('.open-settings')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      chrome.runtime.openOptionsPage();
      if (inPopup) window.close();
    });
  }

  // Read out by screen readers; everyone else sees the page change.
  const announce = (message) => { $('status').textContent = message; };

  // Shows or clears a field's error, and takes the user back to the field. The
  // error describes the field only while it shows: hidden text is still read out.
  function setError(name, wrong) {
    const input = $(`${name}-input`);
    const errorId = `${name}-error`;
    $(errorId).hidden = !wrong;
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id && id !== errorId);
    if (wrong) ids.push(errorId);
    if (ids.length) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
    if (wrong) {
      input.setAttribute('aria-invalid', 'true');
      announce($(errorId).textContent);
      input.focus();
    } else {
      input.removeAttribute('aria-invalid');
    }
  }

  const get = async (key) => (await store.get(key))[key] ?? null;

  function link(text, href, note) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = href;
    a.target = '_blank';
    a.textContent = text;
    li.append(a);
    if (note) {
      const span = document.createElement('span');
      span.className = 'muted';
      span.textContent = ` · ${note}`;
      li.append(span);
    }
    return li;
  }

  // The parkrun event in the active tab, if it is one and the browser lets us
  // see its address (we only can on parkrun's own sites).
  async function eventInActiveTab() {
    if (!inPopup) return null;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
    const where = PES.parseEventUrl(tab?.url);
    if (!where) return null;
    const title = String(tab.title ?? '').split('|').pop().trim();
    return { ...where, name: /parkrun/i.test(title) && !/^parkrun\b/i.test(title) ? title : null };
  }

  function hasClubReports() {
    return chrome.permissions.contains({ origins: CLUB_REPORTS }).catch(() => false);
  }

  async function render() {
    const [home, me, club, clubOn] = await Promise.all([get(PES.HOME_KEY), get(PES.ME_KEY), get(PES.CLUB_KEY), hasClubReports()]);

    // Home parkrun
    $('home-set').hidden = !home;
    $('home-unset').hidden = Boolean(home);
    if (home) {
      const base = `https://${home.host}/${home.slug}`;
      $('home-name').textContent = home.name || home.slug;
      $('home-host').textContent = `${home.host.replace(/^www\./, '')}/${home.slug}`;
      $('home-links').replaceChildren(
        link('Latest results', `${base}/results/latestresults/`, 'with the event summary'),
        link('Event history', `${base}/results/eventhistory/`, 'year in numbers'),
        link('Future volunteer roster', `${base}/futureroster/`, 'print sheet and roles still needed'),
        link('Course and event page', `${base}/`),
      );
    } else {
      const here = await eventInActiveTab();
      $('home-here-wrap').hidden = !here;
      $('home-label').textContent = `${here ? 'Or type' : 'Type'} its name (outside the UK, paste its address)`;
      if (here) {
        $('home-here').textContent = `Make ${here.name || here.slug} my home parkrun`;
        $('home-here').onclick = async () => {
          await store.set({ [PES.HOME_KEY]: here });
          await render();
          homeSaved();
        };
      }
    }

    // You
    $('me-set').hidden = !me;
    $('me-unset').hidden = Boolean(me);
    if (me) $('me-year').href = `https://${home?.host ?? 'www.parkrun.org.uk'}/parkrunner/${me}/all/`;

    // Club
    $('club-set').hidden = !club;
    $('club-unset').hidden = Boolean(club);
    if (club) {
      $('club-name').textContent = club.name || `Club ${club.num}`;
      $('club-links').replaceChildren(
        link('Where we ran this week', `https://www.parkrun.com/results/consolidatedclub/?clubNum=${club.num}`, "parkrun's club report"),
        ...(home ? [link(`At ${home.name || home.slug}, all time`, `https://${home.host}/${home.slug}/groups/${club.num}/`, 'members, regulars and milestone clubs')] : []),
      );
    }
    if (inPopup) {
      $('club-optin-hint').hidden = clubOn;
    } else {
      $('club-on').hidden = clubOn;
      $('club-is-on').hidden = !clubOn;
      renderData({ home, me, club, clubOn });
    }
  }

  async function renderData({ home, me, club, clubOn }) {
    const all = await store.get(null);
    const known = new Set([PES.HOME_KEY, PES.ME_KEY, PES.CLUB_KEY]);
    const prefs = Object.keys(all).filter((k) => !known.has(k)).length;
    const items = [
      home && `Home parkrun: ${home.name || home.slug}`,
      me && `Your parkrunner ID (from Find me): ${me}`,
      club && `Your club: ${club.name || club.num}`,
      prefs && `${prefs} display ${prefs === 1 ? 'preference' : 'preferences'} (sections shown, image size, roster layout)`,
      clubOn && 'Permission to read parkrun.com club reports',
    ].filter(Boolean);
    $('data-list').replaceChildren(...(items.length ? items : ['Nothing stored yet.']).map((t) => {
      const li = document.createElement('li');
      li.textContent = t;
      return li;
    }));
  }

  // Saving hides the form being used and clearing hides the button, so each
  // moves focus to what took its place.
  function homeSaved() {
    announce(`Home parkrun saved: ${$('home-name').textContent}, ${$('home-host').textContent}.`);
    $('home-clear').focus();
  }

  $('home-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const where = PES.parseHome($('home-input').value);
    setError('home', !where);
    if (!where) return;
    await store.set({ [PES.HOME_KEY]: { ...where, name: null } });
    $('home-input').value = '';
    await render();
    homeSaved();
  });
  $('home-clear').addEventListener('click', async () => {
    await store.remove(PES.HOME_KEY);
    await render();
    announce('Home parkrun removed.');
    $('home-input').focus();
  });

  $('club-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const num = PES.parseClubNumber($('club-input').value);
    setError('club', !num);
    if (!num) return;
    await store.set({ [PES.CLUB_KEY]: { num, name: null } });
    $('club-input').value = '';
    await render();
    announce(`Club saved: ${$('club-name').textContent}.`);
    $('club-clear').focus();
  });
  $('club-clear').addEventListener('click', async () => {
    await store.remove(PES.CLUB_KEY);
    await render();
    announce('Club removed.');
    $('club-input').focus();
  });

  // The background script registers the club card when this is granted.
  $('club-on').addEventListener('click', async () => {
    await chrome.permissions.request({ origins: CLUB_REPORTS }).catch(() => false);
    await render();
    if (await hasClubReports()) {
      announce('Where we ran is on.');
      $('club-off').focus();
    }
  });
  $('club-off').addEventListener('click', async () => {
    await chrome.permissions.remove({ origins: CLUB_REPORTS }).catch(() => false);
    await render();
    if (!(await hasClubReports())) {
      announce('Where we ran is off.');
      $('club-on').focus();
    }
  });

  // Two steps, because there is no undo. Cancel takes focus, being the safe one.
  function askToForget(asking) {
    $('forget-confirm').hidden = !asking;
    $('forget-all').hidden = asking;
    $(asking ? 'forget-no' : 'forget-all').focus();
  }
  $('forget-all').addEventListener('click', () => {
    $('forgot').hidden = true;
    askToForget(true);
  });
  $('forget-no').addEventListener('click', () => askToForget(false));
  $('forget-yes').addEventListener('click', async () => {
    await store.clear();
    await render();
    askToForget(false);
    $('forgot').hidden = false;
    announce('Everything has been forgotten.');
  });

  chrome.storage.onChanged.addListener(render);
  render();
})();
