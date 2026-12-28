// The results page as one picture. There is no real drawing here, so these check
// what is written and where: nothing lost, nothing overlapping, nothing too small.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import axe from 'axe-core';
import { CORE, load, openPage, stubCanvas, wait } from './load.js';

const w = load(null, 'https://www.parkrun.org.uk/testville/results/476/', [...CORE, 'src/pes/charts.js', 'src/pes/share.js', 'src/pes/arrange.js', 'src/pes/posters.js']);
stubCanvas(w);
w.eval(readFileSync(new URL('../src/pes/picture.js', import.meta.url), 'utf8'));
const { PES } = w;
PES.siteHost = () => 'www.parkrun.org.uk';

const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const GROUPS = ['JM10', 'JW11-14', 'SM20-24', 'SW25-29', 'SM30-34', 'VW35-39', 'VM40-44', 'VW45-49', 'VM50-54', 'VW55-59', 'VM60-64', 'VW70-74', 'VM80-84'];

// A made-up morning: `count` finishers, bunched around half an hour.
function morning(count, { seed = 7, volunteers = 23, date = '19/12/2026', name = 'Testville parkrun', runs = [3, 24, 25, 49, 50, 99, 100, 250, 7, 8, 9] } = {}) {
  const r = seeded(seed);
  const people = Array.from({ length: count }, () => 1080 + (r() + r() + r()) * 700 + (r() < 0.05 ? 900 : 0)).sort((a, b) => a - b);
  const finishers = people.map((time, i) => {
    const unknown = r() < 0.05 && i > 0;
    const first = r() < 0.15;
    return {
      athleteId: String(i),
      position: i + 1,
      hasName: !unknown,
      time: unknown ? null : Math.round(time),
      gender: unknown ? 'unknown' : r() < 0.02 ? 'other' : r() < 0.5 ? 'male' : 'female',
      ageGroup: unknown ? '' : GROUPS[Math.floor(r() * GROUPS.length)],
      runs: unknown ? null : first && r() < 0.3 ? 1 : runs[Math.floor(r() * runs.length)],
      vols: 0,
      ageGrade: 40 + r() * 40,
      pbTime: null,
      firstTimer: !unknown && first,
      newPB: !unknown && !first && r() < 0.1,
    };
  });
  const roles = ['Run Director', 'Timekeeper', 'Marshal', 'Barcode Scanning', 'parkwalker', 'Marshal', 'Tail Walker'];
  return {
    event: { name, number: '#476', date, juniors: false },
    finishers,
    volunteers: Array.from({ length: volunteers }, (_, i) => ({ roles: [roles[i < roles.length ? i : 2]], credits: [25, 3, 1, 60, 100][i % 5], ranToday: i % 4 === 0 })),
    volunteerCount: volunteers,
  };
}
const picture = (data, hidden) => PES.resultsPicture(PES.resultsStats(data), PES.crowdStats(data), hidden);

// Draws it, noting every piece of text's box and every lozenge.
function recorder() {
  const texts = [];
  const marks = [];
  const rings = [];
  const lines = [];
  const blocks = [];
  let from = null;
  let last = null;
  const pen = { font: '' };
  const sizeOf = () => Number(/([\d.]+)px/.exec(pen.font)[1]);
  const wide = (t) => String(t).length * sizeOf() * 0.52; // as stubCanvas has it
  const tools = {
    measureText: (t) => ({ width: wide(t) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    roundRect: (x, y, bw, bh) => { last = { x, y, w: bw, h: bh }; marks.push(last); },
    stroke: () => { if (last && pen.strokeStyle === '#FFFFFF') rings.push(last); last = null; },
    fill: () => { last = null; },
    beginPath: () => { last = null; },
    moveTo: (x, y) => { from = [x, y]; },
    lineTo: (x, y) => { if (from) lines.push({ x: (from[0] + x) / 2, y: (from[1] + y) / 2, w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) }); from = [x, y]; },
    fillRect: (x, y, bw, bh) => { blocks.push({ x, y, w: bw, h: bh, fill: pen.fillStyle }); },
    fillText: (t, x, y, max = Infinity) => {
      const tw = Math.min(wide(t), max);
      const left = pen.textAlign === 'right' ? x - tw : pen.textAlign === 'center' ? x - tw / 2 : x;
      texts.push({ t: String(t), size: sizeOf(), left, right: left + tw, top: y - sizeOf() * 0.74, bottom: y + sizeOf() * 0.1 });
    },
  };
  const ctx = new Proxy(pen, { get: (o, name) => tools[name] ?? o[name] ?? (() => {}) });
  return { ctx, texts, marks, rings, lines, blocks };
}

function drawn(poster, size, room = 1100) {
  const [width, height] = poster.shape(size, room);
  const { ctx, ...seen } = recorder();
  const wordsAt = poster.paint(ctx, height, {}, width);
  return { ...seen, width, height, wordsAt, layout: poster.layout(width, height) };
}

const SIZES = [['square', 1100], ['portrait', 1100], ['story', 1100], ['original', 1100], ['original', 375]];

// Every word at every size: big enough, inside the frame and clear of the rest.
function expectReadable(poster, about) {
  for (const [size, room] of SIZES) {
    const seen = drawn(poster, size, room);
    expectClear(seen, `${about}, ${size} ${seen.width}x${seen.height}`);
  }
}

function expectClear({ texts, lines, width, height }, where) {
  texts.forEach((a, i) => {
    expect(a.size, `${a.t}: ${where}`).toBeGreaterThanOrEqual(34);
    expect(a.left >= -0.5 && a.right <= width + 0.5 && a.top >= -0.5 && a.bottom <= height + 0.5, `"${a.t}" leaves the frame: ${where}`).toBe(true);
    for (const b of texts.slice(i + 1)) {
      const clash = a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      expect(clash, `"${a.t}" on "${b.t}": ${where}`).toBe(false);
    }
    const struck = lines.some((l) => l.x + l.w / 2 > a.left && l.x - l.w / 2 < a.right && l.y + l.h / 2 > a.top && l.y - l.h / 2 < a.bottom);
    expect(struck, `a line through "${a.t}": ${where}`).toBe(false);
  });
}

const FIELDS = [1, 2, 5, 24, 90, 306, 700, 1250, 2600];

describe('the results picture', () => {
  it.each(FIELDS)('%i finishers: every word is readable and clear of every other, at every size', (count) => {
    for (const seed of [7, 19]) expectReadable(picture(morning(count, { seed, volunteers: Math.max(1, Math.round(count / 14)) })), `${count} finishers`);
  }, 60000);

  it('draws everyone once, and says who is where', () => {
    const data = morning(306);
    const { marks, wordsAt, layout, height } = drawn(picture(data), 'portrait');
    const head = height - 60 - Math.max(layout.chart.y + layout.chart.h, ...Object.values(layout.places).map((p) => p.y + p.h));
    const people = marks.filter((m) => m.h < 72 && m.w < 110 && m.y >= head + layout.chart.y && m.y + m.h <= head + layout.chart.y + layout.chart.h);
    expect(people).toHaveLength(306);
    if (layout.places.milestones) expect(layout.places.milestones.y + layout.places.milestones.h).toBeLessThanOrEqual(layout.chart.y);
    const words = people.map((m) => wordsAt(m.x + m.w / 2, m.y + m.h / 2));
    expect(words.every((t) => /^#\d+ · /.test(t))).toBe(true);
  });

  it('marks the peak and the median, and counts what the colours mean', () => {
    const data = morning(306);
    const c = PES.crowdStats(data);
    const said = drawn(picture(data), 'portrait').texts.map((t) => t.t);
    expect(said).toContain(`Peak: ${c.peak.total}`);
    expect(said).toContain(`at ${c.peak.minute} minutes`);
    expect(said).toContain(`Median ${PES.formatTime(c.median)}`);
    expect(said).toContain(`${c.pbs}× PB`);
    expect(said).toContain(`${c.firstTimers}× First timer`);
    expect(said).toContain(`${c.noBarcode}× No barcode`);
    expect(said).not.toContain(`${c.pbs} PBs`);
    expect(said).not.toContain(`${c.milestones} milestones`);
    expect(said).not.toContain(`${c.noBarcode} no barcode`);
    expect(said.filter((t) => t === '306')).toHaveLength(1); // no number is given twice
    expect(said.filter((t) => t.startsWith('23'))).toEqual(['23 volunteers']);
  });

  it('agrees with the boxes on the peak, counting people with no barcode in both', () => {
    for (const count of [24, 306, 1250]) {
      const data = morning(count);
      const { times } = PES.resultsStats(data);
      expect(times.peak).toEqual(PES.crowdStats(data).peak);
      expect(times.profile.reduce((sum, b) => sum + b.total, 0)).toBe(count);
      expect(times.median).toBe(PES.crowdStats(data).median); // real times only
    }
  });

  it('makes the chart the biggest thing in the picture', () => {
    for (const count of [24, 306, 1250]) {
      for (const [size, room] of SIZES) {
        const { layout } = drawn(picture(morning(count)), size, room);
        const area = ({ w: a, h: b }) => a * b;
        for (const place of Object.values(layout.places)) expect(area(layout.chart), `${count} ${size}`).toBeGreaterThan(area(place));
      }
    }
  });

  // The tallest of the ages' stacked bars, and of the chart's columns.
  function tallest({ blocks, marks, layout: { chart, places } }, head) {
    const inside = (b, p) => b.x >= p.x + 60 && b.x + b.w <= p.x + 60 + p.w && b.y >= p.y + head && b.y + b.h <= p.y + head + p.h;
    const ages = blocks.filter((b) => Object.values(PES.charts.COLOURS.gender).includes(b.fill) && inside(b, places['age-profile']));
    const people = marks.filter((m) => m.h < 72 && inside(m, chart));
    const reach = (list) => Math.max(...list.map((b) => b.y + b.h)) - Math.min(...list.map((b) => b.y));
    return { ages: reach(ages), column: reach(people) };
  }

  it.each([12, 24, 90, 306, 1250, 2600])('%i finishers at Page width: the tallest age stands about as tall as the busiest column', (count) => {
    for (const room of [1100, 375]) {
      for (const seed of [7, 19]) {
        const seen = drawn(picture(morning(count, { seed })), 'original', room);
        const { ages, column } = tallest(seen, seen.height - 60 - Math.max(...Object.values(seen.layout.places).map((p) => p.y + p.h)));
        const where = `${room}px, seed ${seed}: ages ${Math.round(ages)}, column ${Math.round(column)}`;
        // A box has a most it can use, and the chart must stay the biggest thing.
        expect(ages, where).toBeGreaterThan(Math.min(column, 298) * 0.75);
        expect(seen.height, where).toBeLessThan(room > 740 ? 1700 : 2200);
      }
    }
  });

  it.each([12, 24, 90, 306, 1250])('%i finishers at Page width: taller ages cost no other box its details', (count) => {
    const DETAILS = /one (parkrun|credit) (away|from)|\d roles?\b|also took part|first ever|top age grade/;
    for (const room of [1100, 375]) {
      for (const seed of [7, 19]) {
        const { shape, layout, paint } = picture(morning(count, { seed, volunteers: Math.max(6, Math.round(count / 14)) }));
        const [width, height] = shape('original', room);
        const details = (tall, found) => {
          const { ctx, texts } = recorder();
          paint(ctx, tall, {}, width);
          return { found, said: texts.map((t) => t.t).filter((t) => DETAILS.test(t)).flatMap((t) => t.split(' · ')) };
        };
        const now = details(height, layout(width, height));
        // The nearest of the heights it used to choose from has the same chart, or none does.
        const heights = Array.from({ length: 19 }, (_, i) => 900 + i * 50);
        const old = heights.map((tall) => [tall, layout(width, tall)]).find(([, l]) => l?.chart && Math.abs(l.chart.h - now.found.chart.h) < 0.5 && Math.abs(l.chart.w - now.found.chart.w) < 0.5);
        expect(old, `${room}px, seed ${seed}: the chart changed size`).toBeDefined();
        const before = details(old[0], old[1]).said;
        expect(now.said.length, `${room}px, seed ${seed}: ${before.join(', ')} became ${now.said.join(', ')}`).toBeGreaterThanOrEqual(before.length);
      }
    }
  });

  it('arranges a quiet week and a busy one differently', () => {
    const quiet = drawn(picture(morning(306, { runs: [3, 7] })), 'original', 1100).layout.places;
    const busy = drawn(picture(morning(306)), 'original', 1100).layout.places;
    const heights = (places) => Object.fromEntries(Object.entries(places).map(([k, p]) => [k, Math.round(p.h)]));
    expect(heights(quiet)).not.toEqual(heights(busy));
  });

  it('is wide where there is room, and tall on a phone', () => {
    const poster = picture(morning(306));
    const [wideW, wideH] = poster.shape('original', 1100);
    expect(wideW).toBeGreaterThan(wideH);
    const [tallW, tallH] = poster.shape('original', 375);
    expect(tallH).toBeGreaterThan(tallW);
    expect(poster.shape('square', 375)).toEqual([1080, 1080]);
  });

  it('never drops how many of us there were, and shortens milestones before dropping them', () => {
    for (const count of [24, 306, 1250, 2600]) {
      for (const [size, room] of SIZES) {
        const { texts } = drawn(picture(morning(count, { volunteers: 60 })), size, room);
        expect(texts.map((t) => t.t), `${count} ${size}`).toContain(count.toLocaleString('en-GB'));
      }
    }
    const tight = drawn(picture(morning(1250, { volunteers: 60 })), 'portrait').texts.map((t) => t.t);
    expect(tight.some((t) => / new milestones(\b|$)/.test(t))).toBe(true);
  });

  it('leaves out any section, and gives its room to the rest', () => {
    const data = morning(306, { runs: [3, 25] });
    const all = drawn(picture(data), 'portrait').layout;
    const keys = ['age-profile', 'headlines', 'milestones', 'volunteers'];
    expect(Object.keys(all.places).sort()).toEqual(keys);
    for (const key of keys) {
      const { layout, texts } = drawn(picture(data, [key]), 'portrait');
      expect(layout.places[key]).toBeUndefined();
      expect(layout.chart.h).toBeGreaterThanOrEqual(all.chart.h - 1);
      if (key === 'milestones') {
        expect(layout.chart.y).toBe(0);
        expect(texts.map((t) => t.t)).toContain('PBs');
      }
    }
    const plain = drawn(picture(data, ['finish-times']), 'portrait');
    expect(plain.layout.chart).toBeNull();
    expect(plain.texts.map((t) => t.t)).toContain('PBs'); // its key has gone, so they join the totals
    expect(() => drawn(picture(data, [...keys, 'finish-times']), 'portrait')).not.toThrow();
  });

  it('suits juniors: 2 km each, wristbands, and no chart of one age', () => {
    const data = morning(60, { runs: [10, 25, 75, 150, 3], name: 'Testville junior parkrun' });
    data.event.juniors = true;
    for (const f of data.finishers) if (f.ageGroup) f.ageGroup = f.position % 2 ? 'JM11-14' : 'JW10';
    const { texts, layout } = drawn(picture(data), 'portrait');
    const all = texts.map((t) => t.t);
    expect(layout.places['age-profile']).toBeUndefined();
    expect(all).toContain('120 km');
    expect(all.some((t) => /× 10$/.test(t))).toBe(true);
  });

  it.each([24, 300, 1250])('%i finishers with many new milestones: every word is readable and clear of every other', (count) => {
    const data = morning(count, {
      runs: [10, 25, 50, 100, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 199],
      volunteers: Math.max(12, Math.round(count / 14)),
    });
    const volCredits = [25, 50, 100, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000, 199];
    data.volunteers.forEach((v, i) => { v.credits = volCredits[i % volCredits.length]; });
    expectReadable(picture(data), `${count} finishers, heavy milestones`);
  }, 60000);

  it('manages a page with no times, no volunteers and no milestones', () => {
    const data = morning(12, { volunteers: 0, runs: [3] });
    for (const f of data.finishers) f.time = null;
    const { layout } = drawn(picture(data), 'portrait');
    expect(layout.chart).toBeNull();
    expect(layout.places.volunteers).toBeUndefined();
  });

  it('keeps what no longer fits in the tables, and names nobody', () => {
    const poster = picture(morning(306));
    const all = poster.numbers.flatMap((t) => t.rows.map((r) => r[0]));
    for (const row of ['PBs, female', 'First time here', 'Top age grade', 'Volunteer roles', 'Took part and volunteered']) expect(all).toContain(row);
    expect(poster.altText).toMatch(/one mark for each finisher.*median of.*busiest minute/s);
    expect(JSON.stringify(poster.numbers) + poster.altText).not.toMatch(/Marshal|Timekeeper/);
  });
});

describe('the histogram in a box', () => {
  // On a page there is no telling how wide the box will be.
  it.each([250, 295, 360, 480, 646, 850, 1020])('%ipx wide: every word is clear of every other, and of the lines', (width) => {
    const proto = w.HTMLElement.prototype;
    const canvas = w.HTMLCanvasElement.prototype;
    const { getContext } = canvas;
    for (const height of [190, 300, 420]) {
      Object.defineProperty(proto, 'clientWidth', { configurable: true, get: () => width });
      Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => height });
      try {
        for (const count of [3, 24, 306, 1250]) {
          for (const [who, tail] of [[null, 0], [null, 2400], [null, 4800], [0, 0], [0.45, 2400], [0.55, 0], [1, 2400]]) {
            const data = morning(count);
            // A last finisher long after the rest pushes everyone else to the left.
            data.finishers.findLast((f) => f.time !== null).time += tail;
            const known = data.finishers.filter((f) => f.hasName);
            const c = PES.crowdStats(data, who === null ? null : known[Math.round((known.length - 1) * who)].athleteId);
            // The chart is measured with the pen it is given.
            const seen = recorder();
            canvas.getContext = () => seen.ctx;
            const target = w.document.createElement('div');
            PES.crowdFigure(target, c, height);
            const { width: across, height: down } = target.querySelector('canvas');
            expectClear({ ...seen, width: across, height: down }, `${count} finishers, me at ${who}, tail ${tail}, ${width}x${height}px`);
            expect(seen.texts.some((t) => t.t.startsWith('Median'))).toBe(true);
          }
        }
      } finally {
        canvas.getContext = getContext;
        delete proto.clientWidth;
        delete proto.clientHeight;
      }
    }
  });
});

describe('my run as a picture', () => {
  // `place` is where I came, from 0 for first to 1 for last.
  function mine(count, place = 0.5, extra = {}, options = {}) {
    const data = morning(count, options);
    const known = data.finishers.filter((f) => f.hasName);
    const me = known[Math.round((known.length - 1) * place)];
    Object.assign(me, { gender: 'male', ageGroup: 'VM40-44', runs: 34, ageGrade: 61.23, firstTimer: false, newPB: false, pbTime: me.time - 60 }, extra);
    const c = PES.crowdStats(data, me.athleteId);
    return { me, c, poster: PES.myPicture(c) };
  }

  it.each(FIELDS)('%i finishers: every word is readable, wherever I came', (count) => {
    for (const place of [0, 0.46, 0.5, 0.54, 0.97, 1]) expectReadable(mine(count, place).poster, `${count} finishers, me at ${place}`);
  }, 60000);

  it('rings me once, on top of my column, and says so', () => {
    for (const [size, room] of SIZES) {
      const { poster } = mine(306, 0.3);
      const { texts, wordsAt, rings } = drawn(poster, size, room);
      expect(rings).toHaveLength(1);
      const [at] = rings;
      expect(wordsAt(at.x + at.w / 2, at.y + at.h / 2)).toMatch(/ · Me(\b|$)/);
      expect(texts.filter((t) => t.t === 'Me')).toHaveLength(1);
      expect(Math.min(at.w, at.h)).toBeGreaterThanOrEqual(18); // easy to spot in a crowd of any size
    }
    expect(mine(306).poster.altText).toContain('mine is ringed');
    expect(drawn(picture(morning(306)), 'portrait').rings).toEqual([]);
  });

  it('gives my own numbers', () => {
    const { c, me, poster } = mine(306, 0.4);
    const p = c.me;
    const said = drawn(poster, 'portrait').texts.map((t) => t.t);
    expect(said).toEqual(expect.arrayContaining([
      'My run at Testville parkrun', PES.formatTime(me.time), `1:00 off my PB of ${PES.formatTime(me.time - 60)}`,
      `${p.position}`, 'of 306 finishers', `${p.genderPosition}`, `of ${p.genderTotal} men`, `${p.ageGroupPosition}`, `of ${p.ageGroupTotal} in VM40-44`,
      '61.2%', 'age grade', '16', 'parkruns to my 50 club',
    ]));
    expect(said.some((t) => t.startsWith('Peak'))).toBe(false); // this one is about me
  });

  it.each([
    ['a new PB', { newPB: true }, 'my new PB'],
    ['my first time here', { firstTimer: true, pbTime: null }, 'my first time here'],
    ['matching my PB', { pbTime: 5, time: 5 }, 'matching my PB'],
    ['no PB on the page', { pbTime: null }, 'my time'],
  ])('words my time for %s', (_, extra, expected) => {
    const { me } = mine(90);
    const fixed = 'time' in extra ? { pbTime: me.time } : extra;
    expect(drawn(mine(90, 0.5, fixed).poster, 'portrait').texts.map((t) => t.t)).toContain(expected);
  });

  it('counts one parkrun to go in the singular, and speaks to juniors of wristbands', () => {
    expect(drawn(mine(90, 0.5, { runs: 49 }).poster, 'story').texts.map((t) => t.t)).toContain('parkrun to my 50 club');
    const data = morning(40);
    data.event.juniors = true;
    Object.assign(data.finishers[5], { hasName: true, time: 900, runs: 8, ageGroup: 'JM10' });
    expect(drawn(PES.myPicture(PES.crowdStats(data, '5')), 'portrait').texts.map((t) => t.t)).toContain('parkruns to my next wristband');
  });

  it('still rings me if I have no time, and manages when nobody has', () => {
    const { poster } = mine(90, 0.5, { time: null, pbTime: null });
    const { rings, texts } = drawn(poster, 'portrait');
    expect(rings).toHaveLength(1);
    expect(texts.map((t) => t.t)).not.toContain('my time');
    const data = morning(12);
    for (const f of data.finishers) f.time = null;
    const bare = drawn(PES.myPicture(PES.crowdStats(data, '0')), 'original');
    expect(bare.layout.chart).toBeNull();
    expect(bare.height).toBeLessThan(900); // no tall blank where a chart would be
  });

  it('names nobody, and lists my numbers in a table', () => {
    const { poster } = mine(306);
    const [table] = poster.numbers.filter((t) => t.caption === 'My run');
    expect(table.rows.map((row) => row[0])).toEqual(expect.arrayContaining(['Time', 'Position', 'Position among men', 'Position in VM40-44', 'Age grade', 'Runs']));
    expect(poster.numbers[1].rows.filter((row) => row[0].endsWith('(me)'))).toHaveLength(1);
    expect(poster.filename).toBe('my-parkrun-476.png');
  });
});

describe('the results picture on its page', () => {
  const RESULTS = 'https://www.parkrun.org.uk/testville/results/2026-12-12/';
  const HIDDEN = 'pes-hidden-tiles';
  const said = (page) => page.document.querySelector('#infographic canvas').written.map((t) => t.text);
  const box = (page, name) => [...page.document.querySelectorAll('.pes-tiles-menu label')].find((l) => l.textContent.trim() === name).querySelector('input');

  it('is the only picture of the event, with one toolbar', async () => {
    const page = await openPage('results-en.html', RESULTS);
    const card = page.document.querySelector('#infographic');
    expect(card.children).toHaveLength(1);
    expect(card.querySelector('canvas').getAttribute('aria-label')).toMatch(/^Infographic summarising/);
    expect(page.document.querySelector('#pes-crowd')).toBeNull();
    expect(page.document.querySelectorAll('.pes-toolbar:not(.pes-toolbar-small)')).toHaveLength(1);
    expect(said(page).some((t) => t.startsWith('Median '))).toBe(true);
  });

  it('redraws when a section is switched off or on, keeping focus on the menu', async () => {
    const page = await openPage('results-en.html', RESULTS, { store: { [HIDDEN]: ['volunteers'] } });
    const volunteers = () => said(page).some((t) => /volunteers?$/.test(t));
    expect(volunteers()).toBe(false);
    const input = box(page, 'Volunteers');
    expect(input.checked).toBe(false);
    input.focus();
    input.click();
    await wait(30);
    expect(volunteers()).toBe(true);
    expect(page.document.activeElement).toBe(input);
    box(page, 'Finish times').click();
    await wait(30);
    expect(said(page).some((t) => t.startsWith('Median '))).toBe(false);
  });

  it('still switches sections when nothing can be remembered', async () => {
    const page = await openPage('results-en.html', RESULTS, { before: (win) => { win.chrome.storage.local.get = win.chrome.storage.local.set = () => Promise.reject(new Error('no storage')); } });
    box(page, 'Volunteers').click();
    await wait(30);
    box(page, 'Milestones').click();
    await wait(30);
    expect(said(page).some((t) => /volunteers?$|milestones?$/.test(t))).toBe(false);
  });

  it('lists every number outside the picture, and has no axe violations', async () => {
    const page = await openPage('results-en.html', RESULTS);
    const details = page.document.querySelector('.pes-numbers');
    details.open = true;
    await wait(20);
    expect([...details.querySelectorAll('caption')].map((n) => n.textContent.split('.')[0]))
      .toEqual(expect.arrayContaining(['Finishers per minute of finish time', 'Finishers by age', 'Everything else']));
    page.eval(axe.source);
    const { violations } = await page.axe.run({ include: ['#infographic', '.pes-toolbar'] }, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  it('has one picture for My run too, with one toolbar', async () => {
    const page = await openPage('results-en.html', RESULTS, { store: { 'pes-my-parkrunner-id': '1001' } });
    const wrap = page.document.querySelector('#pes-me-wrap');
    expect(wrap.querySelectorAll('canvas')).toHaveLength(1);
    expect(wrap.querySelectorAll('.pes-toolbar')).toHaveLength(1);
    expect(page.document.querySelector('#pes-me-crowd')).toBeNull();
    const written = wrap.querySelector('canvas').written.map((t) => t.text);
    expect(written).toContain('Me');
    const buttons = [...wrap.querySelectorAll('.pes-toolbar button, .pes-toolbar a')].map((b) => b.textContent);
    expect(buttons).toEqual(expect.arrayContaining(['Copy image', 'Download', 'Copy summary', 'Copy alt text', 'My parkrun year →', 'Not me – forget']));
    const said = `${written.join(' ')} ${wrap.querySelector('canvas').getAttribute('aria-label')} ${JSON.stringify(wrap.querySelector('figure').numbers)}`;
    expect(said).not.toMatch(/Alpha|Bravo|Charlie|Delta|Golf|Hotel|India/);
    page.eval(axe.source);
    const { violations } = await page.axe.run({ include: ['#pes-me-wrap'] }, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);
  });

  describe('going from a histogram blob to that finisher', () => {
    const start = async (store = {}) => {
      const page = await openPage('results-en.html', RESULTS, { store });
      const went = [];
      page.Element.prototype.scrollIntoView = function scrollIntoView() { went.push(this.dataset.position); };
      page.HTMLElement.prototype.scrollIntoView = page.Element.prototype.scrollIntoView;
      const findBlob = (canvas, prefix) => {
        canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height });
        for (let y = canvas.height - 60; y > 40; y -= 10) {
          for (let x = 0; x < canvas.width; x += 8) {
            const ev = new page.MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true });
            Object.defineProperty(ev, 'pointerType', { value: 'mouse' });
            canvas.dispatchEvent(ev);
            if (canvas.written.at(-1)?.text.startsWith(prefix)) return [x, y];
          }
        }
        return null;
      };
      const point = (canvas, type, [x, y], pointerType = 'mouse') => {
        const ev = new page.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
        Object.defineProperty(ev, 'pointerType', { value: pointerType });
        canvas.dispatchEvent(ev);
      };
      return { page, went, findBlob, point };
    };

    it('highlights the hovered individual, describes what is special, and scrolls to their exact row', async () => {
      const { page, went, findBlob, point } = await start();
      const canvas = page.document.querySelector('#infographic canvas');
      const second = findBlob(canvas, '#2 · ');
      expect(second).not.toBeNull();
      expect(canvas.written.at(-1).text).toBe('#2 · 19:16 · 10 club · New PB! · Top age grade (81.9%)');
      expect(canvas.style.cursor).toBe('pointer');

      const third = findBlob(canvas, '#3 · ');
      expect(third).not.toBeNull();
      point(canvas, 'pointerdown', third);
      point(canvas, 'click', third);
      expect(went).toEqual(['3']);
      const row3 = page.document.querySelector('.Results-table-row[data-position="3"]');
      expect(row3.classList.contains('pes-found')).toBe(true);
      expect(page.document.activeElement).toBe(row3);

      point(canvas, 'pointermove', second);
      point(canvas, 'pointerdown', second);
      point(canvas, 'click', second);
      expect(went).toEqual(['3', '2']);
      const row2 = page.document.querySelector('.Results-table-row[data-position="2"]');
      expect(row2.classList.contains('pes-found')).toBe(true);
      row2.blur();
      expect(row2.classList.contains('pes-found')).toBe(false);

      point(canvas, 'pointermove', [5, 5]);
      expect(canvas.style.cursor).toBe('');
    });

    it('lets a finger read the label first on touch: one tap shows it, the next goes', async () => {
      const { page, went, findBlob, point } = await start();
      const canvas = page.document.querySelector('#infographic canvas');
      const at = findBlob(canvas, '#2 · ');
      point(canvas, 'pointerleave', at);
      const tap = () => ['pointerdown', 'pointerleave', 'click'].forEach((t) => point(canvas, t, at, 'touch'));
      tap();
      expect(went).toEqual([]);
      tap();
      expect(went).toEqual(['2']);
    });

    it('shows ×1 on single milestone chips, clearer one-away wording, and milestone tooltips in the histogram', () => {
      const data = morning(40, { runs: [3], volunteers: 2 });
      data.finishers[4].runs = 100;
      data.finishers[5].runs = 200;
      data.finishers[6].runs = 300;
      data.finishers[7].runs = 400;
      data.finishers[8].runs = 49;
      data.volunteers = [
        { roles: ['Run Director'], credits: 25, ranToday: false },
        { roles: ['Marshal'], credits: 24, ranToday: false },
      ];
      const seen = drawn(picture(data), 'story');
      const said = seen.texts.map((t) => t.t);
      const c = PES.crowdStats(data);
      expect(said).toContain('5 new milestones · Key');
      expect(said).toContain('1× 200');
      expect(said).toContain('1× V25');
      expect(said).toContain(`${c.pbs}× PB`);
      expect(said).toContain(`${c.firstTimers}× First timer`);
      expect(said).toContain(`${c.noBarcode}× No barcode`);
      expect(said.indexOf('1× 200')).toBeLessThan(said.indexOf(`${c.pbs}× PB`));
      expect(said.indexOf('1× V25')).toBeLessThan(said.indexOf(`${c.pbs}× PB`));
      expect(drawn(picture(data), 'original', 1100).texts.map((t) => t.t)).toContain('One away: 1 parkrunner, 1 volunteer');
      expect(said).not.toContain('4 milestones');
      expect(said.some((t) => /\b\d+ one /.test(t))).toBe(false);

      const noNew = morning(40, { runs: [3], volunteers: 2 });
      noNew.finishers[6].runs = 49;
      noNew.volunteers = [{ roles: ['Marshal'], credits: 24, ranToday: false }, { roles: ['Marshal'], credits: 3, ranToday: false }];
      expect(drawn(picture(noNew), 'portrait').texts.map((t) => t.t)).toContain('One from a milestone: 1 parkrunner, 1 volunteer');

      const [milestoneTable] = picture(data).numbers;
      expect(milestoneTable.head).toContain('Milestones');
      expect(milestoneTable.rows.some((r) => r[3] === 1)).toBe(true);

      const colMarks = seen.marks.filter((m) => m.h < 72 && m.w < 110);
      const tips = colMarks.map((m) => seen.wordsAt(m.x + m.w / 2, m.y + m.h / 2)).filter(Boolean);
      expect(tips.some((t) => t.includes('200 club'))).toBe(true);
    });

    it('has the same way there for a keyboard in Show the numbers, and works on My run', async () => {
      const { page, went, findBlob, point } = await start({ 'pes-my-parkrunner-id': '1001' });
      const details = page.document.querySelector('#infographic ~ .pes-toolbar .pes-numbers');
      details.open = true;
      await wait(20);
      const table = [...details.querySelectorAll('table')].find((t) => t.caption.textContent.startsWith('Finishers per minute'));
      const min24 = [...table.querySelectorAll('button.pes-go')].find((b) => b.textContent.startsWith('24:00'));
      expect(min24.getAttribute('aria-label')).toBe('Go to first result in 24:00 to 24:59');
      min24.click();
      expect(went).toEqual(['4']);

      const meCanvas = page.document.querySelector('#pes-me canvas');
      const at = findBlob(meCanvas, '#2 · ');
      point(meCanvas, 'pointerdown', at);
      point(meCanvas, 'click', at);
      expect(went).toEqual(['4', '2']);
    });
  });
});
