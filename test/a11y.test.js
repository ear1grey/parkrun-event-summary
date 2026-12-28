// Guards for the accessibility faults recorded in docs/lessons.md.
import { readdirSync } from 'node:fs';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { openPage, openSettings, read, ROSTER_SCRIPTS, setToday, wait } from './load.js';

const SITE = 'https://www.parkrun.org.uk/testville';
const RESULTS = `${SITE}/results/2026-12-12/`;
const ROSTER = `${SITE}/futureroster/`;
const CLUB_SCRIPTS = ['src/pes/core.js', 'src/pes/stats.js', 'src/pes/charts.js', 'src/pes/share.js', 'src/club.js'];
const ME = 'pes-my-parkrunner-id';

const PAGES = {
  'results and Find me': () => openPage('results-en.html', RESULTS),
  'My run': () => openPage('results-en.html', RESULTS, { store: { [ME]: '1001' } }),
  'Bento layout': () => openPage('results-en.html', RESULTS, { store: { [ME]: '1001', 'pes-layout': 'bento' } }),
  'event history': () => openPage('eventhistory.html', `${SITE}/results/eventhistory/`),
  'My parkrun year': () => openPage('athlete-all.html', 'https://www.parkrun.org.uk/parkrunner/1001/all/', { before: (w) => setToday(w, 2026, 12, 26) }),
  'My runs at one event': () => openPage('athlete-event.html', `${SITE}/parkrunner/1001/`),
  'club at a parkrun': () => openPage('groups.html', `${SITE}/groups/1234/`),
  'club report': () => openPage('consolidatedclub.html', 'https://www.parkrun.com/results/consolidatedclub/?clubNum=1234', { scripts: CLUB_SCRIPTS }),
};

// Checks only what the extension added. jsdom has no layout, so axe cannot
// judge contrast here; the contrast tests below cover the palette instead.
async function violations(w, selector) {
  w.eval(axe.source);
  const include = [...w.document.querySelectorAll(selector)];
  expect(include.length).toBeGreaterThan(0);
  const { violations: found } = await w.axe.run({ include }, {
    resultTypes: ['violations'],
    rules: { 'color-contrast': { enabled: false }, 'link-in-text-block': { enabled: false } },
  });
  return found.map((v) => `${v.id}: ${v.nodes.map((node) => node.html.slice(0, 90)).join(' | ')}`);
}

const focused = (w) => w.document.activeElement;
const buttonNamed = (w, text) => [...w.document.querySelectorAll('button')].find((b) => b.textContent.trim() === text);

describe.each(Object.entries(PAGES))('%s card', (name, open) => {
  it('has no axe violations', async () => {
    expect(await violations(await open(), '.pes-card, .pes-toolbar, .pes-credit')).toEqual([]);
  });

  it('is a labelled English region that adds no h1', async () => {
    const w = await open();
    for (const card of w.document.querySelectorAll('.pes-card')) {
      expect(card.tagName).toBe('SECTION');
      expect(card.getAttribute('aria-label')).toBeTruthy();
      expect(card.lang).toBe('en-GB');
      expect(card.querySelector('h1')).toBeNull();
    }
    for (const node of w.document.querySelectorAll('.pes-toolbar, .pes-credit')) expect(node.lang).toBe('en-GB');
  });

  it('describes every chart and offers its numbers outside the card', async () => {
    const w = await open();
    const canvases = [...w.document.querySelectorAll('.pes-card canvas')];
    expect(canvases.length).toBeGreaterThan(0);
    for (const canvas of canvases) {
      expect(canvas.getAttribute('role')).toBe('img');
      expect(canvas.getAttribute('aria-label')).toMatch(/chart/i);
    }
    const all = [...w.document.querySelectorAll('.pes-numbers')];
    let tables = 0;
    for (const details of all) {
      expect(details.closest('.pes-card')).toBeNull();
      details.open = true;
      details.dispatchEvent(new w.Event('toggle'));
      tables += details.querySelectorAll('table caption').length;
      expect(details.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    }
    expect(tables).toBeGreaterThanOrEqual(canvases.length); // a poster can have several
  });

  it('names every picker visibly', async () => {
    const w = await open();
    for (const select of w.document.querySelectorAll('.pes-toolbar select')) {
      expect(select.labels).toHaveLength(1);
    }
  });
});

describe('My runs at one event, with no age grades one year', () => {
  it('says none in the numbers and alt text, never 0.0%', async () => {
    const w = await openPage('athlete-event.html', `${SITE}/parkrunner/1001/`, {
      before(win) {
        for (const row of win.document.querySelectorAll('tr')) {
          if (row.textContent.includes('01/03/2025')) row.cells[4].textContent = '';
        }
      },
    });
    let copied = '';
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } } });
    const picker = [...w.document.querySelectorAll('.pes-toolbar select')].find((s) => s.querySelector('[value="ageGrade"]'));
    picker.value = 'ageGrade';
    picker.dispatchEvent(new w.Event('change'));
    await wait(30);
    const details = w.document.querySelector('.pes-numbers');
    details.open = true;
    details.dispatchEvent(new w.Event('toggle'));
    const table = [...details.querySelectorAll('table')].find((t) => t.caption.textContent === 'Best age grade by year');
    const rows = [...table.tBodies[0].rows].map((r) => [...r.cells].map((c) => c.textContent));
    expect(rows.map((r) => r[1])).toEqual(['65.0%', '66.1%', 'none']);
    buttonNamed(w, 'Copy alt text').click();
    await wait(10);
    expect(copied).toContain('2025 none from 1 run');
    expect(copied).not.toContain('0.0%');
  });
});

describe('sharing', () => {
  it('offers alt text without names on My run and Still needed', async () => {
    const mine = await PAGES['My run']();
    expect(mine.document.querySelector('#pes-me-wrap .pes-toolbar').textContent).toContain('Copy alt text');
    const w = await openPage('futureroster.html', ROSTER, { scripts: ROSTER_SCRIPTS, store: { 'pes-roster-prefs': { mode: 'needed' } } });
    let copied = '';
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } } });
    w.document.querySelector('#pr-banner-link').click();
    await wait(30);
    buttonNamed(w, 'Copy alt text').click();
    await wait(10);
    expect(copied).toContain('Marshal');
    expect(copied).not.toMatch(/LOVELACE|Lovelace|NEILL|JONES/);
  });

  it('announces success, and says what to do after a failure', async () => {
    const w = await PAGES['event history']();
    const clipboard = { writeText: () => Promise.resolve() };
    Object.defineProperty(w.navigator, 'clipboard', { value: clipboard });
    const status = w.document.querySelector('.pes-toolbar [role="status"]');
    buttonNamed(w, 'Copy summary').click();
    await wait(80);
    expect(status.textContent).toMatch(/copied/i);

    w.html2canvas = () => Promise.reject(new Error('no'));
    buttonNamed(w, 'Copy image').click();
    await wait(150);
    expect(status.textContent).toMatch(/Try Download/);
    expect(status.classList.contains('pes-status-error')).toBe(true);
  });

  it('ignores a second click while an image is being made', async () => {
    const w = await PAGES['event history']();
    let calls = 0;
    w.html2canvas = () => { calls += 1; return new Promise(() => {}); };
    buttonNamed(w, 'Download').click();
    await wait(60);
    w.document.querySelector('.pes-toolbar .pes-button-primary').click();
    await wait(60);
    expect(calls).toBe(1);
  });
});

describe('Find me', () => {
  const type = (w, value) => {
    const input = w.document.querySelector('.pes-me-input');
    input.focus();
    input.value = value;
    input.dispatchEvent(new w.Event('input'));
    return input;
  };

  it('moves focus to the new card, and back to the box after forgetting', async () => {
    const w = await openPage('results-en.html', RESULTS);
    const input = type(w, 'alpha');
    input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await wait(40);
    expect(focused(w).id).toBe('pes-me');
    buttonNamed(w, 'Not me – forget').click();
    await wait(40);
    expect(focused(w).className).toBe('pes-me-input');
  });

  it('does not take focus when the card appears by itself', async () => {
    const w = await PAGES['My run']();
    expect(focused(w)).toBe(w.document.body);
  });

  it('announces no match, and that more matches exist', async () => {
    const w = await openPage('results-en.html', RESULTS, {
      before(win) {
        const row = win.document.querySelector('.Results-table-row');
        for (let i = 0; i < 12; i += 1) row.after(row.cloneNode(true));
      },
    });
    type(w, 'zzzz');
    const status = w.document.querySelector('.pes-me-finder [role="status"]');
    expect(status.textContent).toMatch(/No one by that name/);
    type(w, 'alpha');
    expect(status.textContent).toMatch(/Showing 8 of 13/);
    expect([...w.document.querySelectorAll('[role="listbox"] > *')].every((n) => n.getAttribute('role') === 'option')).toBe(true);
  });
});

describe('parkrun\'s own styles', () => {
  // Its pages pad every <p> by 16px, from a rule with an ID in it, which beats
  // any class of ours. So nothing we add to its pages is a <p>.
  const PAGES = {
    'results': ['results-en.html', RESULTS, { store: { 'pes-my-parkrunner-id': '1001' } }],
    'results before Find me': ['results-en.html', RESULTS],
    'Bento layout': ['results-en.html', RESULTS, { store: { 'pes-my-parkrunner-id': '1001', 'pes-layout': 'bento' } }],
    'history': ['eventhistory.html', `${SITE}/results/eventhistory/`],
    'my year': ['athlete-all.html', 'https://www.parkrun.org.uk/parkrunner/1001/all/'],
    'my runs here': ['athlete-event.html', `${SITE}/parkrunner/1001/`],
  };
  it.each(Object.keys(PAGES))('%s: cannot stretch our cards', async (name) => {
    const w = await openPage(...PAGES[name]);
    const ours = [...w.document.querySelectorAll('.pes-card, .pes-toolbar, .pes-credit')];
    expect(ours.length).toBeGreaterThan(1);
    expect(ours.flatMap((n) => [n, ...n.querySelectorAll('*')]).filter((n) => n.tagName === 'P').map((n) => n.className)).toEqual([]);
  });
});

describe('Sections menu', () => {
  it('closes on Escape, returning focus, and on a click outside', async () => {
    const w = await openPage('results-en.html', RESULTS);
    const menu = w.document.querySelector('.pes-tiles');
    menu.open = true;
    menu.querySelector('input').focus();
    menu.querySelector('input').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu.open).toBe(false);
    expect(focused(w).tagName).toBe('SUMMARY');
    menu.open = true;
    w.document.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true }));
    expect(menu.open).toBe(false);
  });
});

describe('roster overlay', () => {
  async function openRoster(options = {}) {
    const w = await openPage('futureroster.html', ROSTER, { scripts: ROSTER_SCRIPTS, ...options });
    const opener = w.document.querySelector('#pr-banner-link');
    opener.focus();
    opener.click();
    await wait(40);
    return { w, opener, overlay: w.document.querySelector('#pr-overlay') };
  }

  it.each(['sheet', 'needed', 'grid'])('has no axe violations in %s view', async (mode) => {
    const { w } = await openRoster({ store: { 'pes-roster-prefs': { mode } } });
    expect(await violations(w, '#pr-overlay, #pr-banner')).toEqual([]);
  });

  it('is a modal dialog that takes focus and gives it back', async () => {
    const { w, opener, overlay } = await openRoster();
    expect(overlay.getAttribute('role')).toBe('dialog');
    expect(overlay.getAttribute('aria-modal')).toBe('true');
    expect(overlay.contains(focused(w))).toBe(true);
    const others = [...w.document.body.children].filter((n) => n !== overlay);
    expect(others.every((n) => n.hasAttribute('inert'))).toBe(true);

    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    expect(w.document.querySelector('#pr-overlay')).toBeNull();
    expect(others.some((n) => n.hasAttribute('inert'))).toBe(false);
    expect(focused(w)).toBe(opener);
  });

  it('keeps focus on the control being changed', async () => {
    const { w, overlay } = await openRoster();
    for (const [picker, value] of [['.pr-date-picker', '2'], ['.pr-mode-picker', 'grid'], ['.pr-mode-picker', 'needed']]) {
      const select = overlay.querySelector(`${picker} select`);
      select.focus();
      select.value = value;
      select.dispatchEvent(new w.Event('change'));
      expect(focused(w)).toBe(select);
    }
    expect(overlay.querySelector('#pr-needed')).not.toBeNull();
    expect(overlay.querySelector('.pr-print').style.display).toBe('none');
  });

  it('moves old preferences out of the page and into extension storage', async () => {
    const store = {};
    const w = await openPage('futureroster.html', ROSTER, {
      scripts: ROSTER_SCRIPTS,
      store,
      before: (win) => win.localStorage.setItem('pes-roster-prefs', '{"mode":"grid","abbreviate":true}'),
    });
    expect(w.localStorage.getItem('pes-roster-prefs')).toBeNull();
    expect(store['pes-roster-prefs']).toMatchObject({ mode: 'grid', roleStyle: 'short' });
  });
});

describe('settings page', () => {
  it('has no axe violations', async () => {
    expect(await violations(await openSettings(), 'body')).toEqual([]);
  });

  it.each(['home', 'club'])('ties the %s error to its field', async (name) => {
    const w = await openSettings();
    const input = w.document.getElementById(`${name}-input`);
    // Hidden text still describes a field, so an unshown error must not be linked.
    const describedBy = () => input.getAttribute('aria-describedby') ?? '';
    expect(describedBy()).toBe(name === 'club' ? 'club-hint' : '');
    const submit = () => w.document.getElementById(`${name}-form`).dispatchEvent(new w.Event('submit', { cancelable: true }));
    input.value = 'example.com/nonsense';
    submit();
    await wait(10);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(describedBy()).toBe(name === 'club' ? 'club-hint club-error' : 'home-error');
    submit();
    expect(describedBy().match(/-error/g)).toHaveLength(1);
    expect(focused(w)).toBe(input);

    input.value = name === 'home' ? 'parkrun.org.uk/testville' : '1234';
    submit();
    await wait(30);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    expect(describedBy()).toBe(name === 'club' ? 'club-hint' : '');
    expect(focused(w).id).toBe(`${name}-clear`);
    w.document.getElementById(`${name}-clear`).click();
    await wait(30);
    expect(focused(w).id).toBe(`${name}-input`);
  });

  it('takes a home parkrun by name and shows the address it assumed', async () => {
    const store = {};
    const w = await openSettings({ store });
    const $ = (id) => w.document.getElementById(id);
    $('home-input').value = 'Testville Lakeside';
    $('home-form').dispatchEvent(new w.Event('submit', { cancelable: true }));
    await wait(30);
    expect(store[w.PES.HOME_KEY]).toEqual({ host: 'www.parkrun.org.uk', slug: 'testvillelakeside', name: null });
    expect($('home-host').textContent).toBe('parkrun.org.uk/testvillelakeside');
    expect($('status').textContent).toContain('parkrun.org.uk/testvillelakeside');
  });

  it('asks before forgetting everything', async () => {
    const store = { [ME]: '1001' };
    const w = await openSettings({ store });
    const $ = (id) => w.document.getElementById(id);
    $('forget-all').click();
    await wait(10);
    expect(store).toHaveProperty(ME);
    expect(focused(w).id).toBe('forget-no');
    $('forget-no').click();
    expect(store).toHaveProperty(ME);
    expect(focused(w).id).toBe('forget-all');
    $('forget-all').click();
    $('forget-yes').click();
    await wait(30);
    expect(store).toEqual({});
    expect($('status').textContent).toMatch(/forgotten/i);
  });
});

// ---- Things jsdom cannot see, checked from the source ---------------------------

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const over = (top, alpha, base) => top.map((v, i) => v * alpha + base[i] * (1 - alpha));
function luminance(colour) {
  const [r, g, b] = colour.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const rule = (css, selector) => css.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';

describe('palette', () => {
  it('gives a card\'s title box the spare width, so copying cannot wrap it', () => {
    expect(rule(read('src/style.css'), '.pes-card .pes-banner-title')).toMatch(/flex: 1 1 auto/);
  });

  it('keeps every milestone chip at 4.5:1, count badge included', async () => {
    const w = await openPage('results-en.html', RESULTS);
    for (const [set, clubs] of Object.entries(w.PES.CLUB_STYLES)) {
      for (const [club, { bg, fg }] of Object.entries(clubs)) {
        const badge = over([0, 0, 0], fg === '#FFFFFF' ? 0.24 : 0.12, rgb(bg));
        expect(contrast(rgb(fg), rgb(bg)), `${set} ${club}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rgb(fg), badge), `${set} ${club} count`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const [kind, { bg, fg, hollow }] of Object.entries(w.PES.CROWD_KEY_STYLES)) {
      const badge = hollow
        ? over([255, 255, 255], 0.14, rgb(bg))
        : over([0, 0, 0], fg === '#FFFFFF' ? 0.24 : 0.12, rgb(bg));
      expect(contrast(rgb(fg), rgb(bg)), `key ${kind}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rgb(fg), badge), `key ${kind} count`).toBeGreaterThanOrEqual(4.5);
    }
    expect(rule(read('src/style.css'), '.pes-card .pes-chip-sub')).not.toContain('opacity');
  });

  it('prints surnames in black', () => {
    expect(rule(read('src/roster.css'), '.pr-surname')).toMatch(/color: black/);
  });

  it('lets the all-weeks grid print on one sheet', () => {
    expect(rule(read('src/roster.css').replaceAll('\n    ', '\n'), 'body.pr-landscape .pr-page')).toMatch(/min-height: 0/);
  });

  it('draws settings fields with a 3:1 border in both themes', () => {
    const css = read('src/settings/settings.css');
    const value = (name) => [...css.matchAll(new RegExp(`--${name}: (#\\w{6})`, 'g'))].map((m) => rgb(m[1]));
    value('field').forEach((field, theme) => {
      expect(contrast(field, value('bg')[theme])).toBeGreaterThanOrEqual(3);
      expect(contrast(field, value('card')[theme])).toBeGreaterThanOrEqual(3);
    });
    expect(value('field')).toHaveLength(2);
  });
});

describe('source rules', () => {
  const files = readdirSync('src', { recursive: true }).map((f) => `src/${f}`).filter((f) => !f.startsWith('src/lib/'));

  it('never stores anything where the page can read it', () => {
    for (const file of files.filter((f) => f.endsWith('.js'))) {
      expect(read(file), file).not.toMatch(/(localStorage|sessionStorage)\.setItem/);
    }
  });

  it('keeps card text at 12px or more', () => {
    for (const file of ['src/style.css', 'src/pes/pes.css', 'src/roster.css', 'src/settings/settings.css']) {
      const sizes = [...read(file).matchAll(/font-size: ([\d.]+)px/g)].map((m) => Number(m[1]));
      expect(Math.min(...sizes, 99), file).toBeGreaterThanOrEqual(12);
    }
  });

  it('gives every stylesheet with controls a visible focus style', () => {
    for (const file of ['src/pes/pes.css', 'src/roster.css', 'src/settings/settings.css']) {
      expect(read(file), file).toContain(':focus-visible');
    }
  });
});
