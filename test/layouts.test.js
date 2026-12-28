// The Layout menu: the same morning as Bento boxes or as one Crowd picture.
import { describe, expect, it } from 'vitest';
import { openPage, wait } from './load.js';

const RESULTS = 'https://www.parkrun.org.uk/testville/results/2026-12-12/';
const ME = 'pes-my-parkrunner-id';
const LAYOUT = 'pes-layout';

const open = (store = {}) => openPage('results-en.html', RESULTS, { store: { [ME]: '1001', ...store } });
const cards = (w) => ['#infographic', '#pes-me'].map((id) => w.document.querySelector(id));
const picker = (card) => [...card.nextElementSibling.querySelectorAll('select')].find((s) => s.querySelector('[value="bento"]'));
const isBento = (card) => Boolean(card.querySelector('.pes-band')) && !card.poster && !card.classList.contains('pes-poster');
const isCrowd = (card) => Boolean(card.poster) && card.children.length === 1 && !card.querySelector('.pes-band');
async function choose(w, card, value) {
  const select = picker(card);
  select.focus();
  select.value = value;
  select.dispatchEvent(new w.Event('change'));
  await wait(30);
}

describe('the Bento finish times', () => {
  it('never runs the median through the words above the peak', async () => {
    const w = await open({ [LAYOUT]: 'bento' });
    // Draws a chart 320 wide with its peak a few minutes after the median.
    const totals = Array.from({ length: 40 }, (_, i) => (i === 14 ? 31 : 10));
    for (const seconds of [27 * 60, 30 * 60 + 18, 32 * 60 + 30, 33 * 60 + 30, 36 * 60]) {
      const holder = w.document.createElement('div');
      w.PES.charts.finishTimes(holder, totals.map((total, i) => ({ minute: 19 + i, total })), { peak: { minute: 33, total: 31 }, median: seconds });
      const { config } = holder.querySelector('figure').chart;
      const words = [];
      const dashes = [];
      let from = null;
      const pen = {};
      const tools = {
        measureText: (t) => ({ width: String(t).length * 6.5 }),
        fillText: (t, x, y) => words.push({ t: String(t), left: x - String(t).length * 3.25, right: x + String(t).length * 3.25, top: y - 13, bottom: y }),
        setLineDash: (dash) => { pen.dash = dash; },
        moveTo: (x, y) => { from = { x, y }; },
        lineTo: (x, y) => { if (pen.dash?.length) dashes.push({ x, top: from.y, bottom: y }); },
        restore: () => { pen.dash = []; },
      };
      const ctx = new Proxy(pen, { get: (o, name) => tools[name] ?? o[name] ?? (() => {}) });
      const bars = totals.map((v, i) => ({ x: 10 + i * 8, y: 180 - v * 4, base: 180, width: 6 }));
      const chart = { ctx, chartArea: { left: 0, right: 330, top: 28, bottom: 180 }, data: config.data, getDatasetMeta: () => ({ data: bars }) };
      for (const plugin of config.plugins) plugin.beforeDatasetsDraw?.(chart);
      const peak = words.find((t) => t.t.startsWith('Peak'));
      expect(dashes).toHaveLength(1);
      const [line] = dashes;
      expect(line.x > peak.left && line.x < peak.right && line.top < peak.bottom, `median ${seconds}`).toBe(false);
    }
  });
});

describe('the histogram in Bento', () => {
  // With one minute busy enough to be worth calling the peak.
  const bento = () => openPage('results-en.html', RESULTS, {
    store: { [ME]: '1001', [LAYOUT]: 'bento' },
    before(w) {
      const rows = [...w.document.querySelectorAll('.Results-table-row')];
      const row = rows[Math.floor(rows.length / 2)];
      for (let i = 0; i < 4; i += 1) row.after(row.cloneNode(true));
    },
  });
  const chartIn = (root) => root.querySelector('.pes-crowd-figure canvas');
  const said = (canvas) => canvas.written.map((t) => t.text);

  it('is the Crowd\'s own, with everything marked', async () => {
    const w = await bento();
    const [event] = cards(w);
    const canvas = chartIn(event.querySelector('[data-tile="finish-times"]'));
    const words = said(canvas);
    for (const start of ['Median ', 'Peak: ', 'First', 'Last']) expect(words.some((t) => t.startsWith(start)), start).toBe(true);
    expect(words.some((t) => /^\d+ PBs?$/.test(t))).toBe(false);
    expect(words.some((t) => /^\d+ first timers?$/.test(t))).toBe(false);
    const milestones = event.querySelector('[data-tile="milestones"]');
    const chips = [...milestones.querySelectorAll('.pes-chip-label')].map((el) => el.textContent);
    expect(chips).toEqual(expect.arrayContaining(['PB', 'First timer', 'No barcode']));
    expect(chips.indexOf('10 U18')).toBeGreaterThanOrEqual(0);
    expect(chips.indexOf('10 U18')).toBeLessThan(chips.indexOf('PB'));
    expect(Boolean(milestones.compareDocumentPosition(event.querySelector('[data-tile="finish-times"]')) & w.Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const fullChips = [...milestones.querySelectorAll('.pes-chip')].map((el) => el.textContent);
    expect(fullChips.some((t) => /^\d[\d,]*×(PB|First timer|No barcode)/.test(t))).toBe(true);
    await choose(w, event, 'crowd');
    const crowd = event.querySelector('canvas').written.map((t) => t.text);
    for (const start of ['Median ', 'Peak: ']) expect(crowd).toContain(words.find((t) => t.startsWith(start)));
  });

  it('rings me on My run', async () => {
    const w = await bento();
    const [, me] = cards(w);
    expect(said(chartIn(me))).toContain('Me');
    expect(chartIn(me).getAttribute('aria-label')).toContain('Mine is ringed');
    expect(me.querySelectorAll('canvas')).toHaveLength(1); // and the old bars are gone
  });

  it('describes itself, lists its numbers and is 12px or more', async () => {
    const w = await bento();
    for (const card of cards(w)) {
      const canvas = chartIn(card);
      expect(canvas.getAttribute('role')).toBe('img');
      expect(canvas.getAttribute('aria-label')).toMatch(/median of \d+:\d\d.*Values are under Show the numbers/);
      expect(canvas.closest('figure').numbers[0].caption).toMatch(/^Finishers per minute/);
      const perPixel = canvas.width / parseFloat(canvas.style.width);
      expect(perPixel).toBeGreaterThanOrEqual(2); // sharp when copied
      expect(Math.min(...canvas.written.map((t) => t.size)) / perPixel).toBeGreaterThanOrEqual(12);
    }
  });

  it('answers a pointer, as it does in the Crowd', async () => {
    const w = await bento();
    const canvas = chartIn(cards(w)[0]);
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height });
    let label = null;
    for (let x = 0; x < canvas.width && !label; x += 5) {
      canvas.dispatchEvent(new w.MouseEvent('pointermove', { clientX: x, clientY: canvas.height - 70 }));
      label = said(canvas).find((t) => /^#\d+ · /.test(t));
    }
    expect(label).toBeTruthy();
  });

  it('scrolls to the clicked individual when a blob is clicked', async () => {
    const w = await bento();
    const went = [];
    w.Element.prototype.scrollIntoView = function scrollIntoView() { went.push(this.dataset.position); };
    w.HTMLElement.prototype.scrollIntoView = w.Element.prototype.scrollIntoView;
    for (const card of cards(w)) {
      const canvas = chartIn(card);
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height });
      let hit = null;
      for (let y = canvas.height - 60; y > 40 && !hit; y -= 10) {
        for (let x = 0; x < canvas.width && !hit; x += 5) {
          const move = new w.MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true });
          Object.defineProperty(move, 'pointerType', { value: 'mouse' });
          canvas.dispatchEvent(move);
          if (said(canvas).at(-1)?.startsWith('#3 · ')) hit = [x, y];
        }
      }
      expect(hit).not.toBeNull();
      const down = new w.MouseEvent('pointerdown', { clientX: hit[0], clientY: hit[1], bubbles: true });
      Object.defineProperty(down, 'pointerType', { value: 'mouse' });
      canvas.dispatchEvent(down);
      canvas.dispatchEvent(new w.MouseEvent('click', { clientX: hit[0], clientY: hit[1], bubbles: true }));
    }
    expect(went).toEqual(['3', '3']);
    expect(w.document.querySelector('.Results-table-row[data-position="3"]').classList.contains('pes-found')).toBe(true);
  });

  it('takes up the slack, so an image size is filled exactly', async () => {
    const w = await bento();
    const [event] = cards(w);
    const box = event.querySelector('.pes-crowd-figure .pes-canvas-wrap');
    const rest = 560; // everything else in the card
    Object.defineProperty(event, 'offsetWidth', { get: () => 720 });
    Object.defineProperty(event, 'offsetHeight', { get: () => rest + parseFloat(box.style.height) });
    const pick = async (size) => {
      const select = [...event.nextElementSibling.querySelectorAll('select')].find((s) => s.querySelector('[value="story"]'));
      select.value = size;
      select.dispatchEvent(new w.Event('change'));
      await wait(60);
    };
    await pick('portrait');
    // The image keeps a margin of 3% of its width all round.
    expect((event.offsetHeight / 720)).toBeCloseTo((1350 - 64) / (1080 - 64), 1);
    await pick('square');
    expect(parseFloat(box.style.height)).toBeGreaterThanOrEqual(180); // never squashed to fit
    await pick('original');
    expect(parseFloat(box.style.height)).toBe(300);
  });

  it('lets the Volunteers number step aside only while the team box says the same', async () => {
    const w = await bento();
    const repeats = () => cards(w)[0].querySelector('.pes-kpi-volunteers').classList.contains('pes-kpi-repeat');
    expect(repeats()).toBe(true);
    [...w.document.querySelectorAll('.pes-tiles-menu label')].find((l) => l.textContent.includes('Volunteers')).querySelector('input').click();
    await wait(20);
    expect(repeats()).toBe(false);
  });
});

describe('choosing a layout', () => {
  it('offers both, by name, on both cards', async () => {
    const w = await open();
    for (const card of cards(w)) {
      expect(picker(card).closest('label').textContent).toContain('Layout');
      expect([...picker(card).options].map((o) => o.textContent)).toEqual(['Crowd', 'Bento']);
    }
  });

  it('changes both cards together, both ways, and keeps focus on the menu', async () => {
    const w = await open();
    const [event, me] = cards(w);
    expect([event, me].every(isCrowd)).toBe(true);
    await choose(w, event, 'bento');
    expect([event, me].every(isBento)).toBe(true);
    expect(picker(me).value).toBe('bento');
    expect(w.document.activeElement).toBe(picker(event));
    await choose(w, me, 'crowd');
    expect([event, me].every(isCrowd)).toBe(true);
    expect(picker(event).value).toBe('crowd');
  });

  it('remembers the choice, and uses it for a card that appears later', async () => {
    const w = await openPage('results-en.html', RESULTS);
    await choose(w, cards(w)[0], 'bento');
    const saved = (await w.chrome.storage.local.get(LAYOUT))[LAYOUT];
    expect(saved).toBe('bento');
    const again = await openPage('results-en.html', RESULTS, { store: { [LAYOUT]: 'bento' } });
    expect(isBento(again.document.querySelector('#infographic'))).toBe(true);
    const input = again.document.querySelector('.pes-me-input');
    input.value = again.PES.runnerChoices(again.document)[0].name;
    input.dispatchEvent(new again.Event('input'));
    again.document.querySelector('.pes-me-option').dispatchEvent(new again.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    await wait(40);
    expect(isBento(again.document.querySelector('#pes-me'))).toBe(true);
  });

  it('ignores a saved layout it does not know', async () => {
    expect(cards(await open({ [LAYOUT]: 'mosaic' })).every(isCrowd)).toBe(true);
  });

  it('gives each layout its own words, numbers and way of being copied', async () => {
    const w = await open({ [LAYOUT]: 'bento' });
    const captured = [];
    w.html2canvas = (node) => { captured.push(node.id); return Promise.reject(new Error('stop here')); };
    let copied = '';
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } } });
    const [event, me] = cards(w);
    // Found once, as each says "Copied!" for a moment afterwards.
    const altButtons = new Map([event, me].map((card) => [card, [...card.nextElementSibling.querySelectorAll('button')].find((b) => b.textContent === 'Copy alt text')]));
    const alt = async (card) => {
      altButtons.get(card).click();
      await wait(10);
      return copied;
    };
    const captions = async (card) => {
      const details = card.nextElementSibling.querySelector('.pes-numbers');
      details.open = true;
      await wait(20);
      return [...details.querySelectorAll('caption')].map((c) => c.textContent);
    };
    await expect(w.PES.renderImage(event, 'original')).rejects.toThrow('stop here');
    expect(captured).toEqual(['infographic']);
    expect(await alt(event)).toContain('one mark for each finisher');
    expect(await alt(me)).toContain('mine is ringed');
    const boxes = await captions(event);
    await choose(w, event, 'crowd');
    await w.PES.renderImage(event, 'original');
    expect(captured).toHaveLength(1); // the picture never needs html2canvas
    expect(await alt(event)).toContain('one mark for each finisher');
    expect(await alt(me)).toContain('mine is ringed');
    expect(await captions(event)).not.toEqual(boxes);
  });

  it('follows the Sections menu in both layouts', async () => {
    const w = await open({ 'pes-hidden-tiles': ['volunteers'], [LAYOUT]: 'bento' });
    const [event] = cards(w);
    const shown = (tile) => event.querySelector(`[data-tile="${tile}"]`).style.display !== 'none';
    expect([shown('volunteers'), shown('milestones')]).toEqual([false, true]);
    const chartFigure = event.querySelector('.pes-crowd-figure');
    expect(chartFigure.numbers[0].head).toContain('Milestones');
    expect(chartFigure.querySelector('canvas').getAttribute('aria-label')).toContain('2 milestones');
    [...w.document.querySelectorAll('.pes-tiles-menu label')].find((l) => l.textContent.includes('Milestones')).querySelector('input').click();
    await wait(20);
    expect(shown('milestones')).toBe(false);
    const updatedFigure = event.querySelector('.pes-crowd-figure');
    expect(updatedFigure.numbers[0].head).not.toContain('Milestones');
    expect(updatedFigure.querySelector('canvas').getAttribute('aria-label')).not.toContain('2 milestones');
    await choose(w, event, 'crowd');
    const said = event.querySelector('canvas').written.map((t) => t.text).join('|');
    expect(said).not.toMatch(/volunteers?\b|milestones?\b/);
  });

  it('keeps the chosen image size when the layout changes', async () => {
    const w = await open({ 'pes-image-size': 'story' });
    const [event] = cards(w);
    expect(event.querySelector('canvas').height).toBe(1920);
    await choose(w, event, 'bento');
    expect(event.classList.contains('pes-export-story')).toBe(true);
    await choose(w, event, 'crowd');
    expect(event.classList.contains('pes-export-story')).toBe(false);
    expect(event.querySelector('canvas').height).toBe(1920);
  });
});
