// Printable roster for parkrun /futureroster/ pages.
// Scrapes the roster table and builds a single A4 page of roles and names
// that a Run Director can tick off on the day.

const PREFS_KEY = 'pes-roster-prefs';
const NO_EVENT = /^no event$/i;

const DEFAULT_PREFS = {
  mode: 'sheet', // 'sheet' = one-week print, 'needed' = still needed, 'grid' = all weeks
  roleStyle: 'full', // 'full' | 'short' | 'initials'
  layout: 'vertical', // 'vertical' = title above names, 'horizontal' = title beside names
  groupRoles: true,
  checkboxes: true,
};

// Initials for the standard parkrun role vocabulary. Anything not listed here
// falls back to generated initials.
const ROLE_INITIALS = {
  'Run Director': 'RD',
  'Volunteer Co-ordinator': 'VC',
  'Results Processor': 'RP',
  'Pre-event Setup': 'SET',
  'Event Day Course Check': 'CC',
  'Car Park Marshal': 'CPM',
  'First Timers Welcome': 'FTW',
  'Timekeeper': 'TK',
  'Finish Tokens': 'FT',
  'Finish Token Support': 'FTS',
  'Funnel Manager': 'FM',
  'Barcode Scanning': 'BS',
  'Marshal': 'M',
  'parkwalker': 'PW',
  'Tail Walker': 'TW',
  'Token Sorting': 'TS',
  'Post-event Close Down': 'CD',
  'Photographer': 'PH',
  'Report Writer': 'RW',
  'Sign Language Support': 'SLS',
  'Number Checker': 'NC',
  'Communications Person': 'CP',
  'Equipment Storage and Delivery': 'ESD',
  'Other': 'OTH',
};


// Short names for the standard parkrun role vocabulary, chosen to stay
// readable on a tick sheet. Anything not listed falls back to initials.
const ROLE_SHORT_NAMES = {
  'Run Director': 'RD',
  'Volunteer Co-ordinator': 'Volley Co',
  'Results Processor': 'Results',
  'Pre-event Setup': 'Setup',
  'Event Day Course Check': 'CCheck',
  'Car Park Marshal': 'Car Park',
  'First Timers Welcome': 'FirstTW',
  'Timekeeper': 'Timer',
  'Finish Tokens': 'Tokens',
  'Finish Token Support': 'Token Support',
  'Funnel Manager': 'FunMgr',
  'Barcode Scanning': 'Scanner',
  'Marshal': 'Marshal',
  'parkwalker': 'PWalk',
  'Tail Walker': 'TWalk',
  'Token Sorting': 'Sort',
  'Post-event Close Down': 'Closers',
  'Photographer': 'Photos',
  'Report Writer': 'Scribe',
  'Sign Language Support': 'Signing',
  'Number Checker': 'Numbers',
  'Communications Person': 'Comms',
  'Equipment Storage and Delivery': 'Equipment',
  'Other': 'Other',
};


function toInitials(role) {
  const initials = role
    .split(/[\s-]+/)
    .filter((word) => !/^(and|the|of|a|for)$/i.test(word))
    .map((word) => word[0])
    .join('')
    .toUpperCase();
  return initials || role;
}


// 'full' | 'short' | 'initials'
function displayRole(role, roleStyle) {
  if (roleStyle === 'initials') return ROLE_INITIALS[role] ?? toInitials(role);
  if (roleStyle === 'short') return ROLE_SHORT_NAMES[role] ?? role;
  return role;
}


// Up to v2.2.0 these preferences sat in the page's own localStorage, which
// parkrun's scripts can read and "Forget everything" cannot clear. Takes any
// such value out of the page and returns it.
function takeLegacyPrefs() {
  try {
    const old = localStorage.getItem(PREFS_KEY);
    localStorage.removeItem(PREFS_KEY);
    return JSON.parse(old);
  } catch {
    return null;
  }
}


async function loadPrefs() {
  const legacy = takeLegacyPrefs();
  const saved = await PES.prefs.get(PREFS_KEY, null);
  const stored = saved ?? legacy;

  const prefs = { ...DEFAULT_PREFS, ...stored };

  // Migrate the earlier boolean 'abbreviate' preference to roleStyle.
  if (stored && !stored.roleStyle && stored.abbreviate) prefs.roleStyle = 'short';
  delete prefs.abbreviate;

  if (legacy && !saved) savePrefs(prefs);
  return prefs;
}


function savePrefs(prefs) {
  // dateIndex is intentionally excluded: it refers to this week's columns and
  // would point at the wrong event once the roster rolls on.
  const persistent = { ...prefs };
  delete persistent.dateIndex;
  PES.prefs.set(PREFS_KEY, persistent);
}


// Reads the roster table into { dates: [...], roles: [{ role, names: [] }] }
// where names is index-aligned with dates and '' means an unfilled slot.
function scrapeRoster() {
  const table = document.querySelector('#rosterTable');
  if (!table) return null;

  const dates = [...table.querySelectorAll('thead th')]
    .slice(1) // first header cell is the empty corner above the role column
    .map((th) => th.textContent.trim());

  const roles = [...table.querySelectorAll('tbody tr')].map((row) => {
    const heading = row.querySelector('th');
    return {
      role: heading ? heading.textContent.trim() : '',
      core: Boolean(heading?.classList.contains('corerole')),
      names: [...row.querySelectorAll('td')].map((td) => td.textContent.trim()),
    };
  }).filter((entry) => entry.role);

  // A cancelled week reads "No event" in its cells. That is not a volunteer:
  // mark the date cancelled and leave its slots empty.
  const cancelled = dates.map((_, i) => roles.some((r) => NO_EVENT.test(r.names[i] ?? '')));
  for (const r of roles) {
    r.names = r.names.map((name) => (NO_EVENT.test(name) ? '' : name));
  }

  return { dates, roles, cancelled };
}


// Unfilled slots for one date, counted per role: core roles first, then the
// page's own order. Counts only -- never names -- so it is safe to share.
function stillNeeded(roster, dateIndex) {
  const byRole = new Map();
  roster.roles.forEach(({ role, core, names }, order) => {
    const entry = byRole.get(role) ?? { role, core, order, needed: 0, slots: 0 };
    entry.slots += 1;
    if (!names[dateIndex]) entry.needed += 1;
    entry.core = entry.core || core;
    byRole.set(role, entry);
  });
  return [...byRole.values()]
    .filter((e) => e.needed > 0)
    .sort((a, b) => (b.core - a.core) || (a.order - b.order))
    .map(({ role, core, needed }) => ({ role, core, needed }));
}


function stillNeededText(eventName, date, needed, url) {
  if (needed.length === 0) return `${eventName} – ${date}\nEvery role is filled. Thank you, everyone!`;
  const lines = [`${eventName} – ${date}`, 'We still need volunteers for:'];
  for (const { role, needed: count } of needed) {
    lines.push(`• ${role}${count > 1 ? ` ×${count}` : ''}`);
  }
  lines.push('', `Can you help? ${url}`);
  return lines.join('\n');
}


// Words for the "still needed" image: roles and counts, never names.
function stillNeededAltText(eventName, date, needed, cancelled) {
  const about = `Card for ${eventName}, ${date}.`;
  if (cancelled) return `${about} No event this week.`;
  if (needed.length === 0) return `${about} Every role is filled.`;
  const roles = needed.map(({ role, needed: count }) => (count > 1 ? `${role} (${count})` : role));
  return `${about} Volunteers still needed for: ${roles.join(', ')}.`;
}


function getEventName() {
  const heading = document.querySelector('h1');
  if (heading) {
    return heading.textContent.replace(/future volunteer roster/i, '').trim();
  }
  return document.title.split('|').pop().trim();
}


// Collapses consecutive rows sharing a role into one entry holding every name
// for that role, so "Marshal" isn't repeated ten times.
function groupByRole(rows) {
  const grouped = [];
  for (const { role, name } of rows) {
    const last = grouped[grouped.length - 1];
    if (last && last.role === role) {
      last.names.push(name);
    } else {
      grouped.push({ role, names: [name] });
    }
  }
  return grouped;
}


// Builds the list of { role, names } entries for one date column.
function entriesForDate(roster, dateIndex, prefs) {
  const rows = roster.roles.map(({ role, names }) => ({
    role,
    name: names[dateIndex] ?? '',
  }));

  return prefs.groupRoles ? groupByRole(rows) : rows.map((r) => ({ role: r.role, names: [r.name] }));
}


// True for a word parkrun has written as part of a surname, i.e. all caps.
// Single letters are excluded so a middle initial ("Andrew M SEDGMOND")
// doesn't get mistaken for the start of the surname.
function isSurnameWord(word) {
  const letters = word.replace(/[^\p{L}]/gu, '');
  return letters.length > 1 && letters === letters.toLocaleUpperCase();
}


// parkrun writes names as "Rich BOAKES", so the surname is the trailing run of
// capitalised words. This keeps compound surnames together ("Petru VAN DER
// WALT", "Catelin LE FRANC") and copes with multi-word forenames.
function splitName(name) {
  const words = name.split(/\s+/).filter(Boolean);

  let start = words.length;
  while (start > 0 && isSurnameWord(words[start - 1])) start -= 1;

  // No capitalised surname found; treat the last word as the surname.
  if (start === words.length) start = Math.max(0, words.length - 1);

  return {
    forenames: words.slice(0, start).join(' '),
    surname: words.slice(start).join(' '),
  };
}


// "BOAKES" -> "Boakes", preserving the separators inside compound surnames
// such as "CORNEWALL-WALKER" and "O'BRIEN".
function toTitleCase(text) {
  return text.toLocaleLowerCase().replace(
    /\p{L}+/gu,
    (word, offset) => {
      // Lowercase the "s" in forms like "O'Brien"/"D'Angelo" rather than
      // capitalising it into "O'Brien" -> "O'BrienS".
      const preceding = text[offset - 1];
      if (preceding === "'" && word.length === 1) return word;
      return word[0].toLocaleUpperCase() + word.slice(1);
    },
  );
}


function createSlot(name, prefs) {
  const slot = document.createElement('li');
  slot.className = 'pr-slot';

  if (prefs.checkboxes) {
    const box = document.createElement('span');
    box.className = 'pr-box';
    slot.append(box);
  }

  const label = document.createElement('span');
  label.className = 'pr-name';
  if (name) {
    const { forenames, surname } = splitName(name);
    if (forenames) {
      const first = document.createElement('span');
      first.className = 'pr-forename';
      first.textContent = `${toTitleCase(forenames)} `;
      label.append(first);
    }
    const last = document.createElement('span');
    last.className = 'pr-surname';
    last.textContent = toTitleCase(surname);
    label.append(last);
  } else {
    label.classList.add('pr-empty');
  }
  slot.append(label);
  return slot;
}


function createEntry({ role, names }, prefs) {
  const entry = document.createElement('div');
  entry.className = `pr-entry pr-${prefs.layout}`;

  const title = document.createElement('h3');
  title.className = 'pr-role';
  title.textContent = displayRole(role, prefs.roleStyle);
  title.title = role;

  const list = document.createElement('ul');
  list.className = 'pr-slots';
  for (const name of names) {
    list.append(createSlot(name, prefs));
  }

  entry.append(title, list);
  return entry;
}


function buildSheet(roster, dateIndex, prefs) {
  const sheet = document.createElement('div');
  sheet.id = 'pr-sheet';

  const header = document.createElement('header');
  header.className = 'pr-sheet-header';
  const heading = document.createElement('h2');
  heading.textContent = getEventName();
  const date = document.createElement('p');
  date.className = 'pr-date';
  date.textContent = roster.dates[dateIndex] ?? '';
  header.append(heading, date);

  const body = document.createElement('div');
  body.className = 'pr-columns';
  for (const entry of entriesForDate(roster, dateIndex, prefs)) {
    body.append(createEntry(entry, prefs));
  }

  sheet.append(header, body);
  return sheet;
}


// Sets the horizontal-layout gutter to the widest title actually present, so
// short role names hand their spare width to the names beside them.
function sizeRoleGutter(sheet, body) {
  sheet.style.removeProperty('--pr-gutter');
  const roles = [...body.querySelectorAll('.pr-horizontal .pr-role')];
  if (roles.length === 0) return;

  // Measure each title's intrinsic width with the gutter constraint lifted --
  // reading scrollWidth while the box is fixed just echoes the current gutter.
  // min-content is the longest single word: titles may wrap onto a second line,
  // so the gutter only needs to be word-wide, leaving the rest for names.
  for (const role of roles) role.style.width = 'min-content';

  let widest = 0;
  for (const role of roles) {
    widest = Math.max(widest, role.getBoundingClientRect().width);
  }

  for (const role of roles) role.style.removeProperty('width');

  if (widest > 0) sheet.style.setProperty('--pr-gutter', `${Math.ceil(widest)}px`);
}


// Shrinks any name that still wraps until it sits on one line. Applied per
// name so one long entry doesn't shrink the whole sheet.
function fitNamesToOneLine(body) {
  const MIN_SCALE = 0.55;

  for (const name of body.querySelectorAll('.pr-name')) {
    name.style.removeProperty('font-size');
    if (name.classList.contains('pr-empty')) continue;

    // One line's height at the current size; wrapping makes the box taller.
    const lineHeight = parseFloat(getComputedStyle(name).lineHeight);
    if (!lineHeight || name.getBoundingClientRect().height <= lineHeight + 1) continue;

    // Shrink stepwise until it fits on one line or we hit the floor.
    for (let scale = 0.95; scale >= MIN_SCALE; scale -= 0.05) {
      name.style.fontSize = `${scale * 1.05}em`;
      const line = parseFloat(getComputedStyle(name).lineHeight);
      if (name.getBoundingClientRect().height <= line + 1) break;
    }
  }
}


// True when every entry sits inside the container's box. A multi-column
// container absorbs extra content by creating further columns off to the side
// rather than growing taller, so scrollHeight never reports the overflow --
// the reliable signal is an entry escaping the container's right or bottom edge.
function contentFits(body) {
  const bounds = body.getBoundingClientRect();
  const TOLERANCE = 1;

  // Check the leaf elements (role titles and names), not just the entries:
  // an entry's own box can sit within bounds while its text spills out of it.
  for (const node of body.querySelectorAll('.pr-role, .pr-slot')) {
    const box = node.getBoundingClientRect();
    if (box.bottom > bounds.bottom + TOLERANCE) return false;
    if (box.right > bounds.right + TOLERANCE) return false;
  }

  // A role title too wide for its column overflows its own box rather than
  // breaking mid-word, which stays inside the container but looks broken.
  for (const role of body.querySelectorAll('.pr-role')) {
    if (role.scrollWidth > role.clientWidth + TOLERANCE) return false;
  }
  return true;
}


// Finds the largest font size (and column count) that keeps the sheet on one
// page. Larger text is preferred, so columns are only added when they let the
// content grow. Runs against the live layout, hence the forced reflows.
function fitToPage(sheet) {
  const body = sheet.querySelector('.pr-columns');
  let best = { size: 0, columns: 1 };

  // Measure with names at their natural size, so a name that needs shrinking
  // doesn't make the whole sheet look bigger than it is.
  for (const name of body.querySelectorAll('.pr-name')) {
    name.style.removeProperty('font-size');
  }

  for (let columns = 1; columns <= 5; columns += 1) {
    body.style.columnCount = columns;

    let low = 5;
    let high = 40;
    let fits = 0;

    // Binary search the largest size that still fits at this column count.
    while (high - low > 0.2) {
      const mid = (low + high) / 2;
      sheet.style.fontSize = `${mid}px`;
      // The gutter is measured in px, so it must be re-sized at each trial.
      sizeRoleGutter(sheet, body);
      if (contentFits(body)) {
        fits = mid;
        low = mid;
      } else {
        high = mid;
      }
    }

    if (fits > best.size) best = { size: fits, columns };
  }

  // Nothing fit even at the minimum; use the smallest size across most columns.
  if (best.size === 0) best = { size: 5, columns: 5 };

  body.style.columnCount = best.columns;
  sheet.style.fontSize = `${best.size}px`;
  sizeRoleGutter(sheet, body);
  fitNamesToOneLine(body);
}


// ---- "Still needed": a name-free card to post in a volunteers' group -----------

function buildNeededCard(roster, dateIndex) {
  const card = PES.createCard('pr-needed', 'Volunteers still needed');
  const dateText = roster.dates[dateIndex] ?? '';
  const needed = roster.cancelled[dateIndex] ? [] : stillNeeded(roster, dateIndex);
  const totalSlots = needed.reduce((sum, item) => sum + item.needed, 0);

  card.append(PES.ui.banner(getEventName(), {
    badge: dateText || null,
    tag: totalSlots ? `${totalSlots} ${totalSlots === 1 ? 'role' : 'roles'} open` : null,
  }));

  const panel = PES.ui.el('div', 'pr-needed-panel');
  if (roster.cancelled[dateIndex]) {
    panel.append(PES.ui.el('p', 'pr-needed-empty', 'No event this week.'));
    card.append(panel);
    return { card, needed: [] };
  }

  if (needed.length === 0) {
    panel.append(PES.ui.el('p', 'pr-needed-empty', 'Every role is filled. Thank you!'));
    card.append(panel);
    return { card, needed };
  }

  panel.append(PES.ui.el('p', 'pr-needed-lead', 'We still need volunteers for'));
  const list = document.createElement('ul');
  list.className = 'pr-needed-list';
  for (const { role, needed: count, core } of needed) {
    const li = document.createElement('li');
    if (core) li.classList.add('pr-needed-core');
    const name = document.createElement('span');
    name.textContent = role;
    const n = document.createElement('strong');
    n.textContent = count > 1 ? `×${count}` : '×1';
    li.append(name, n);
    list.append(li);
  }
  panel.append(list, PES.ui.el('p', 'pr-needed-ask', 'Can you help?'));
  card.append(panel);
  return { card, needed };
}


function renderNeeded(page, roster, prefs) {
  const { card, needed } = buildNeededCard(roster, prefs.dateIndex);
  page.append(card);
  const url = window.location.href.split(/[?#]/)[0];
  PES.addShareToolbar(card, {
    filename: () => `still-needed-${(roster.dates[prefs.dateIndex] ?? '').replace(/\W+/g, '-')}.png`,
    getText: () => stillNeededText(getEventName(), roster.dates[prefs.dateIndex] ?? '', needed, url),
    getAltText: () => stillNeededAltText(
      getEventName(), roster.dates[prefs.dateIndex] ?? '', needed, roster.cancelled[prefs.dateIndex],
    ),
  });
}


// ---- All weeks on one landscape page ----------------------------------------------

function renderGrid(page, roster, prefs) {
  const sheet = document.createElement('div');
  sheet.id = 'pr-grid';

  const header = document.createElement('header');
  header.className = 'pr-sheet-header';
  const heading = document.createElement('h2');
  heading.textContent = getEventName();
  header.append(heading);

  const table = document.createElement('table');
  table.className = 'pr-grid-table';
  const headRow = document.createElement('tr');
  headRow.append(document.createElement('td')); // the empty corner
  roster.dates.forEach((date, i) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = roster.cancelled[i] ? `${date} (no event)` : date;
    headRow.append(th);
  });
  const thead = document.createElement('thead');
  thead.append(headRow);

  const tbody = document.createElement('tbody');
  for (const { role, core, names } of roster.roles) {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = displayRole(role, prefs.roleStyle);
    th.title = role;
    if (core) th.classList.add('pr-core');
    tr.append(th);
    names.forEach((name, i) => {
      const td = document.createElement('td');
      if (roster.cancelled[i]) td.classList.add('pr-cancelled');
      else if (name) {
        const { forenames, surname } = splitName(name);
        td.textContent = `${toTitleCase(forenames)} ${toTitleCase(surname)}`.trim();
      } else {
        td.classList.add('pr-unfilled');
        td.append(PES.ui.el('span', 'pes-sr', 'Unfilled'));
      }
      tr.append(td);
    });
    tbody.append(tr);
  }
  table.append(thead, tbody);
  sheet.append(header, table);
  page.append(sheet);
}


// Built once per overlay. Rebuilding these on every change would drop the
// keyboard focus of whoever is using them, so later changes only call sync().
function createControls(roster, prefs, rerender) {
  const controls = document.createElement('div');
  controls.className = 'pr-controls';

  const dateWrap = document.createElement('label');
  dateWrap.className = 'pr-control pr-date-picker';
  dateWrap.append('Event date ');
  const dateSelect = document.createElement('select');
  roster.dates.forEach((date, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = date;
    dateSelect.append(option);
  });
  dateSelect.value = prefs.dateIndex;
  dateSelect.addEventListener('change', () => {
    // Deliberately not saved: next week's roster has different dates, so the
    // picker should always open on the next event rather than a stale choice.
    prefs.dateIndex = Number(dateSelect.value);
    rerender();
  });
  dateWrap.append(dateSelect);

  const options = [
    { key: 'groupRoles', label: 'Group repeated roles' },
    { key: 'checkboxes', label: 'Tick boxes' },
  ].map(({ key, label }) => {
    const wrap = document.createElement('label');
    wrap.className = 'pr-control';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = prefs[key];
    input.addEventListener('change', () => {
      prefs[key] = input.checked;
      savePrefs(prefs);
      rerender();
    });
    wrap.append(input, label);
    return wrap;
  });

  function createSelect(className, labelText, key, choices) {
    const wrap = document.createElement('label');
    wrap.className = `pr-control ${className}`;
    wrap.append(`${labelText} `);
    const select = document.createElement('select');
    for (const [value, label] of choices) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      select.append(option);
    }
    select.value = prefs[key];
    select.addEventListener('change', () => {
      prefs[key] = select.value;
      savePrefs(prefs);
      rerender();
    });
    wrap.append(select);
    return wrap;
  }

  const modeWrap = createSelect('pr-mode-picker', 'Show', 'mode', [
    ['sheet', 'Print sheet (one week)'],
    ['needed', 'Still needed (to share)'],
    ['grid', 'All weeks (landscape)'],
  ]);

  const rolesWrap = createSelect('pr-role-picker', 'Roles', 'roleStyle', [
    ['full', 'Full titles'],
    ['short', 'Short names'],
    ['initials', 'Initials'],
  ]);

  const layoutWrap = createSelect('pr-layout-picker', 'Layout', 'layout', [
    ['vertical', 'Titles above names'],
    ['horizontal', 'Titles beside names'],
  ]);

  const print = document.createElement('button');
  print.type = 'button';
  print.className = 'pr-print';
  print.textContent = 'Print';
  print.addEventListener('click', () => window.print());

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'pr-close';
  close.textContent = 'Close';
  close.addEventListener('click', closeOverlay);

  // Options that don't apply to the current view are hidden, not removed.
  const show = (el, modes) => { el.style.display = modes.includes(prefs.mode) ? '' : 'none'; };
  function sync() {
    show(dateWrap, ['sheet', 'needed']);
    show(rolesWrap, ['sheet', 'grid']);
    show(layoutWrap, ['sheet']);
    options.forEach((el) => show(el, ['sheet']));
    show(print, ['sheet', 'grid']);
  }

  controls.append(modeWrap, dateWrap, rolesWrap, layoutWrap, ...options, print, close);
  return { controls, sync };
}


// @page can't be scoped by a class, so the orientation rule is swapped in.
function setPageOrientation(orientation) {
  let style = document.querySelector('#pr-page-orientation');
  if (!style) {
    style = document.createElement('style');
    style.id = 'pr-page-orientation';
    document.head.append(style);
  }
  style.textContent = `@media print { @page { size: A4 ${orientation}; margin: 10mm; } }`;
}


// The page behind the overlay is out of reach until it closes. Remembers only
// what we changed, so anything parkrun itself made inert stays that way.
let madeInert = [];
let returnFocusTo = null;

function closeOverlay() {
  const overlay = document.querySelector('#pr-overlay');
  overlay?.remove();
  for (const node of madeInert) node.removeAttribute('inert');
  madeInert = [];
  document.body.classList.remove('pr-printing', 'pr-landscape');
  document.querySelector('#pr-page-orientation')?.remove();
  document.removeEventListener('keydown', onKeydown);
  if (overlay) returnFocusTo?.focus();
}


function onKeydown(event) {
  if (event.key === 'Escape') closeOverlay();
}


async function openOverlay(event) {
  const roster = scrapeRoster();
  if (!roster || roster.dates.length === 0) return;

  const opener = event?.currentTarget ?? null;
  const prefs = await loadPrefs();
  closeOverlay();
  returnFocusTo = opener;

  if (typeof prefs.dateIndex !== 'number' || !roster.dates[prefs.dateIndex]) {
    // Open on the next week that is actually happening.
    prefs.dateIndex = Math.max(0, roster.cancelled.findIndex((c) => !c));
  }

  const overlay = document.createElement('div');
  overlay.id = 'pr-overlay';
  overlay.lang = 'en-GB';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Volunteer roster tools');

  const page = document.createElement('div');
  page.className = 'pr-page';

  const { controls, sync } = createControls(roster, prefs, rerender);
  function rerender() {
    sync();

    page.replaceChildren();
    page.className = `pr-page pr-mode-${prefs.mode}`;
    document.body.classList.toggle('pr-landscape', prefs.mode === 'grid');
    setPageOrientation(prefs.mode === 'grid' ? 'landscape' : 'portrait');
    if (prefs.mode === 'needed') {
      renderNeeded(page, roster, prefs);
    } else if (prefs.mode === 'grid') {
      renderGrid(page, roster, prefs);
    } else {
      const sheet = buildSheet(roster, prefs.dateIndex, prefs);
      page.append(sheet);
      fitToPage(sheet);
    }
  }

  overlay.append(controls, page);
  madeInert = [...document.body.children].filter((node) => !node.hasAttribute('inert'));
  for (const node of madeInert) node.setAttribute('inert', '');
  document.body.append(overlay);
  document.body.classList.add('pr-printing');
  document.addEventListener('keydown', onKeydown);

  rerender();
  controls.querySelector('select').focus();
  // Re-fit if fonts finish loading after the first measurement.
  document.fonts?.ready.then(() => {
    const sheet = page.querySelector('#pr-sheet');
    if (sheet) fitToPage(sheet);
  });
}


function addBanner() {
  if (!document.querySelector('#rosterTable')) return;

  const banner = document.createElement('div');
  banner.id = 'pr-banner';
  banner.lang = 'en-GB';

  const text = document.createElement('span');
  text.textContent = 'Print this roster, see which roles still need volunteers, or print every week at once. ';

  const link = document.createElement('button');
  link.type = 'button';
  link.id = 'pr-banner-link';
  link.textContent = 'Open roster tools';
  link.addEventListener('click', openOverlay);

  banner.append(text, link);
  document.body.prepend(banner);
  loadPrefs(); // moves any old preferences out of the page straight away
}


addBanner();
