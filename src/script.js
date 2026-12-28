// Entry point: decides what kind of page this is, then builds its card.
// Results pages get the event's picture (plus the reader's own card if they
// have told us which row is theirs); event history and parkrunner pages are
// handled by history.js, athlete.js and athlete-event.js.

// Sections a Run Director can switch off. The keys are older than the wording,
// and are kept so that nobody's choices are forgotten.
const TILES = [
  ['headlines', 'Headline numbers'],
  ['age-profile', 'Ages'],
  ['finish-times', 'Finish times'],
  ['milestones', 'Milestones'],
  ['volunteers', 'Volunteers'],
];
const HIDDEN_TILES_KEY = 'pes-hidden-tiles';
const LAYOUT_KEY = 'pes-layout';
// Crowd is one picture (picture.js); Bento is a box for each thing (bento.js).
// The first is where new installs start. background.js saves Bento for people
// updating from a version that had nothing else.
const LAYOUTS = [['crowd', 'Crowd'], ['bento', 'Bento']];
const ME_KEY = PES.ME_KEY;
const MAX_SUGGESTIONS = 8;

const fmt = (value) => Number(value ?? 0).toLocaleString('en-GB');


function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}


// The event's card and My run are always in the same layout, so a menu on either
// changes both. Each card on the page has its entry here: { picker, draw }.
let layout = LAYOUTS[0][0];
const faces = new Map();

function createLayoutPicker(id, draw) {
  const picker = document.createElement('select');
  for (const [value, label] of LAYOUTS) picker.append(new Option(label, value));
  picker.value = layout;
  faces.set(id, { picker, draw });
  picker.addEventListener('change', () => {
    layout = picker.value;
    PES.prefs.set(LAYOUT_KEY, layout);
    for (const face of faces.values()) {
      face.picker.value = layout;
      face.draw();
    }
  });
  return PES.labelled('Layout', picker);
}

// Fills a card in the chosen layout: `picture()` gives the Crowd's poster, and
// `boxes()` fills the card with Bento's.
function fillCard(card, picture, boxes) {
  if (layout === 'bento') {
    PES.hidePoster(card);
    boxes();
    PES.applySizePreview(card, card.dataset.size);
  } else if (card.poster) card.poster.swap(picture());
  else PES.showPoster(card, picture());
}


// The Sections menu. `redraw` is given the sections to leave out.
function createTilePicker(redraw) {
  const details = el('details', 'pes-tiles');
  const summary = el('summary', null, 'Sections ');
  const arrow = el('span', null, '▾');
  arrow.setAttribute('aria-hidden', 'true');
  summary.append(arrow);
  details.append(summary);

  const menu = el('div', 'pes-tiles-menu');
  menu.setAttribute('role', 'group');
  menu.setAttribute('aria-label', 'Sections to show');
  details.append(menu);

  details.addEventListener('toggle', () => {
    menu.classList.remove('pes-tiles-menu-right');
    // Hang from the button's right edge where the left would run off the page.
    if (details.open && menu.getBoundingClientRect().right > document.documentElement.clientWidth) {
      menu.classList.add('pes-tiles-menu-right');
    }
  });
  details.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !details.open) return;
    details.open = false;
    summary.focus();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!details.contains(event.target)) details.open = false;
  });

  PES.prefs.get(HIDDEN_TILES_KEY, []).then((hidden) => {
    const boxes = new Map();
    for (const [tile, label] of TILES) {
      const wrap = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !hidden.includes(tile);
      boxes.set(tile, input);
      input.addEventListener('change', () => {
        const off = [...boxes].filter(([, box]) => !box.checked).map(([key]) => key);
        PES.prefs.set(HIDDEN_TILES_KEY, off);
        redraw(off);
      });
      wrap.append(input, ` ${label}`);
      menu.append(wrap);
    }
  });
  return details;
}


// ---- "Find me": the reader's own card -----------------------------------------
// The reader picks their own row once; only their parkrunner ID is kept, in
// extension storage on this device. The card itself never shows a name.

// The club shown in the reader's own results row, kept so the settings page
// can link to the club's weekly report. Only the club's number and name.
function rememberMyClub(athleteId) {
  const link = [...document.querySelectorAll('.Results-table-row a[href*="/parkrunner/"]')]
    .find((a) => a.getAttribute('href').match(/\/parkrunner\/(\d+)/)?.[1] === String(athleteId));
  const club = link?.closest('.Results-table-row')?.querySelector('a[href*="/groups/"]');
  const num = PES.parseClubNumber(club?.getAttribute('href'));
  if (num) PES.prefs.set(PES.CLUB_KEY, { num, name: club.textContent.trim() });
}

// Takes the reader to `target` (either a specific `{ position }` or a `minute` bucket) in parkrun's table.
function goToResult(target) {
  if (target && typeof target === 'object' && target.position != null) {
    const row = document.querySelector(`table.Results-table .Results-table-row[data-position="${target.position}"]`);
    if (row) PES.goToRow(row);
    return;
  }
  const minute = typeof target === 'object' ? target?.minute : target;
  for (const row of document.querySelectorAll('table.Results-table .Results-table-row')) {
    const timeCell = row.querySelector('.Results-table-td--time');
    const time = PES.parseTime((timeCell?.querySelector('.compact') ?? timeCell)?.textContent);
    if (time !== null && Math.floor(time / 60) === minute) {
      PES.goToRow(row);
      return;
    }
  }
}

function personalCard(data, athleteId, anchor, { focus = false } = {}) {
  document.querySelector('#pes-me-wrap')?.remove();
  const p = PES.personalStats(data, athleteId);
  if (!p) return false;
  rememberMyClub(athleteId);

  const wrap = document.createElement('div');
  wrap.id = 'pes-me-wrap';
  const card = PES.createCard('pes-me', 'My run');
  wrap.append(card);
  anchor.after(wrap);

  const crowd = PES.crowdStats(data, athleteId);
  const draw = () => fillCard(card, () => PES.myPicture(crowd), () => PES.bento.mine(card, p, crowd));
  draw();

  const myYear = document.createElement('a');
  myYear.className = 'pes-button pes-button-accent';
  myYear.href = `/parkrunner/${athleteId}/all/`;
  myYear.textContent = 'My parkrun year →';

  const forget = PES.button('Not me – forget', async () => {
    faces.delete('me');
    await PES.prefs.remove(ME_KEY);
    await PES.prefs.remove(PES.CLUB_KEY);
    personalPrompt(data, anchor).querySelector('input').focus();
  });
  forget.classList.add('pes-button-subtle');

  const toolbar = PES.addShareToolbar(card, {
    filename: `my-parkrun-${(p.event.number || 'result').replace(/\D/g, '')}.png`,
    getText: () => PES.personalText(p),
    getAltText: () => PES.personalAltText(p, crowd),
    extras: [createLayoutPicker('me', draw), myYear, forget],
    // Without a chart it is just a few numbers; not worth an image.
    share: crowd.crowd.length > 0,
  });
  toolbar.classList.add('pes-toolbar-small');
  wrap.addEventListener('pes-go', (event) => goToResult(event.detail));

  // The box they were typing in has gone; take them to what replaced it.
  if (focus) {
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
  }
  return true;
}


// Compact collapsed "My run" section shown below the event infographic until
// the reader finds themselves: they type their name and pick from finishers
// on this page. Names stay on screen; only the chosen parkrunner ID is kept.
function personalPrompt(data, anchor) {
  document.querySelector('#pes-me-wrap')?.remove();

  const wrap = document.createElement('div');
  wrap.id = 'pes-me-wrap';
  const card = PES.createCard('pes-me', 'My run');
  card.classList.add('pes-me-prompt');
  wrap.append(card);
  anchor.after(wrap);

  const copy = el('div', 'pes-me-prompt-copy');
  copy.append(
    el('strong', 'pes-me-prompt-title', 'My run'),
    el('span', 'pes-me-prompt-text', 'Positions, age-group rank, PB gap and finish-time highlight. Only your parkrunner ID is kept, on this device.'),
  );

  const choices = PES.runnerChoices(document);
  const finder = el('div', 'pes-me-finder');
  const input = document.createElement('input');
  input.type = 'search';
  input.className = 'pes-me-input';
  input.placeholder = 'Find me: type your name';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-label', 'Your name, as in the results below');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', 'pes-me-options');

  const popup = el('div', 'pes-me-popup');
  popup.hidden = true;
  const list = el('ul', 'pes-me-options');
  list.id = 'pes-me-options';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Matching finishers');
  // The note is on screen in the popup, and read out from a region that is
  // always present: one that appears along with its text is often missed.
  const note = el('div', 'pes-me-note');
  note.setAttribute('aria-hidden', 'true');
  const status = el('div', 'pes-sr');
  status.setAttribute('role', 'status');
  popup.append(list, note);
  finder.append(input, popup, status);
  card.append(copy, finder);

  let matches = [];
  let active = -1;

  function close() {
    popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }

  function highlight(index) {
    active = index;
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === index)));
    if (index >= 0) {
      input.setAttribute('aria-activedescendant', list.children[index].id);
      list.children[index].scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  async function choose(choice) {
    close();
    await PES.prefs.set(ME_KEY, choice.id);
    personalCard(data, choice.id, anchor, { focus: true });
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('#pes-me')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  }

  function update() {
    const all = PES.matchRunners(choices, input.value, Infinity);
    matches = all.slice(0, MAX_SUGGESTIONS);
    list.replaceChildren();
    if (input.value.trim() === '') {
      status.textContent = '';
      close();
      return;
    }
    const more = all.length > matches.length;
    if (all.length === 0) note.textContent = 'No one by that name in these results';
    else note.textContent = more ? `Showing ${matches.length} of ${fmt(all.length)}, keep typing` : '';
    note.hidden = !note.textContent;
    status.textContent = note.textContent || `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
    matches.forEach((m, i) => {
      const li = el('li', 'pes-me-option');
      li.id = `pes-me-option-${i}`;
      li.setAttribute('role', 'option');
      li.append(
        el('span', 'pes-me-option-name', m.name),
        el('span', 'pes-me-option-meta', [m.position && `#${fmt(m.position)}`, m.time].filter(Boolean).join(' · ')),
      );
      // mousedown, not click, so the input's blur doesn't close the list first.
      li.addEventListener('mousedown', (event) => {
        event.preventDefault();
        choose(m);
      });
      li.addEventListener('mousemove', () => highlight(i));
      list.append(li);
    });
    list.hidden = matches.length === 0;
    popup.hidden = false;
    input.setAttribute('aria-expanded', String(matches.length > 0));
    highlight(matches.length ? 0 : -1);
  }

  input.addEventListener('input', update);
  input.addEventListener('focus', () => { if (input.value.trim()) update(); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (popup.hidden) update();
      if (!matches.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlight((active + step + matches.length) % matches.length);
    } else if (event.key === 'Enter' && !popup.hidden && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === 'Escape') {
      close();
    }
  });

  return wrap;
}


function createInfographicElement() {
  let infographic = document.querySelector('#infographic');
  if (infographic) return infographic;

  const header = document.querySelector('.Results-header');
  if (!header) return null;
  infographic = PES.createCard('infographic', 'Event summary');
  infographic.innerHTML = '<code>Preparing summary...</code>';
  header.before(infographic);
  return infographic;
}


async function renderResults() {
  const card = createInfographicElement();
  if (!card) return;

  const url = String(window.location.href);
  const data = PES.extractResults(document, url);
  if (data.finishers.length === 0) {
    card.remove();
    return;
  }
  const stats = PES.resultsStats(data);
  const crowd = PES.crowdStats(data);
  let hidden = await PES.prefs.get(HIDDEN_TILES_KEY, []);
  const saved = await PES.prefs.get(LAYOUT_KEY, layout);
  if (LAYOUTS.some(([value]) => value === saved)) layout = saved;
  const draw = () => fillCard(card, () => PES.resultsPicture(stats, crowd, hidden), () => PES.bento.results(card, stats, crowd, hidden));
  draw();

  const toolbar = PES.addShareToolbar(card, {
    getText: () => PES.resultsReportText(stats),
    filename: `parkrun-summary-${(stats.event.number || 'event').replace(/\D/g, '')}.png`,
    getAltText: () => PES.resultsAltText(stats, crowd),
    extras: [
      createLayoutPicker('event', draw),
      createTilePicker((off) => {
        hidden = off;
        draw();
      }),
    ],
  });
  const credit = PES.creditLine();
  toolbar.after(credit);
  for (const node of [card, toolbar]) node.addEventListener('pes-go', (event) => goToResult(event.detail));

  const me = await PES.prefs.get(ME_KEY, null);
  if (me) personalCard(data, me, credit);
  else personalPrompt(data, credit);
}


// If this is the reader's home parkrun, keep the proper name ("Portsmouth
// Lakeside") for the settings page, which otherwise only knows the address.
async function noteHomeName() {
  const home = await PES.prefs.get(PES.HOME_KEY, null);
  const here = PES.parseEventUrl(String(window.location.href));
  if (!home || !here || here.slug !== home.slug) return;
  const name = document.title.split('|').pop().trim();
  if (name && name !== home.name) PES.prefs.set(PES.HOME_KEY, { ...home, name });
}


function main() {
  const type = PES.pageType(String(window.location.href));
  if (!type) return;

  // parkrun sometimes serves a "are you human?" check first; wait it out.
  if (document.title.includes('Human')) {
    setTimeout(main, 100);
    return;
  }

  PES.charts.setUp();
  if (type === 'results' || type === 'eventhistory') noteHomeName();
  if (type === 'results') renderResults();
  if (type === 'eventhistory') PES.renderHistory();
  if (type === 'athlete') PES.renderYear();
  if (type === 'athleteEvent') PES.renderEventRunner();
  if (type === 'group') PES.renderGroup();
}


if (document.readyState === 'complete') main();
else window.addEventListener('load', main);
