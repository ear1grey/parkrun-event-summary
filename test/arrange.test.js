// The automatic layout: every box placed, none touching, as little left blank
// as possible. Boxes here are invented; the real ones are tested with their picture.
import { describe, expect, it } from 'vitest';
import { load } from './load.js';

const { PES } = load(null, 'https://www.parkrun.org.uk/', ['src/pes/core.js', 'src/pes/arrange.js']);

// Holds a fixed amount of words: narrower means taller. It can't use extra height.
const words = (key, area, min = 200) => ({ key, sizes: (w) => (w < min ? null : { least: area / w, most: area / w + 10 }) });
// Bars, which can be stretched.
const bars = (key, least = 200, min = 400) => ({ key, sizes: (w) => (w < min ? null : { least, most: 900 }) });
const chart = { least: (w) => (w < 500 ? null : 300), most: () => 900, cost: (w, h, share) => Math.max(0, 0.4 - share) };

const areaOf = ({ w, h }) => w * h;
const inside = (p, w, h) => p.x >= -0.01 && p.y >= -0.01 && p.x + p.w <= w + 0.01 && p.y + p.h <= h + 0.01;
const touching = (a, b) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

function check(result, boxes, w, h) {
  const all = [...(result.chart ? [result.chart] : []), ...Object.values(result.places)];
  expect(Object.keys(result.places).sort()).toEqual(boxes.map((b) => b.key).sort());
  for (const [i, p] of all.entries()) {
    expect(inside(p, w, h), JSON.stringify(p)).toBe(true);
    for (const other of all.slice(i + 1)) expect(touching(p, other)).toBe(false);
  }
  for (const box of boxes) {
    const p = result.places[box.key];
    expect(p.h).toBeGreaterThanOrEqual(box.sizes(p.w).least - 0.01);
  }
}

describe('arranging boxes round a chart', () => {
  const some = [bars('ages'), words('clubs', 60000), words('team', 110000, 300), words('totals', 130000, 300)];

  it.each([['square', 960, 850], ['portrait', 960, 1100], ['story', 960, 1650], ['page', 1880, 900]])('places everything, touching nothing: %s', (_, w, h) => {
    for (let mask = 0; mask < 16; mask += 1) {
      const boxes = some.filter((__, i) => mask & (1 << i));
      const result = PES.arrange({ boxes, chart, width: w, height: h, gap: 20 });
      expect(result, `${mask}`).not.toBeNull();
      check(result, boxes, w, h);
    }
  });

  it('gives the chart whatever the boxes do not need', () => {
    const one = PES.arrange({ boxes: [words('clubs', 96000)], chart, width: 960, height: 1000, gap: 20 });
    expect(one.chart).toMatchObject({ x: 0, y: 0, w: 960 });
    expect(one.chart.h).toBeCloseTo(1000 - 100 - 20);
  });

  // One line that needs `need` across; any wider and the rest of it is blank.
  const line = (key, need) => ({ key, sizes: (w) => (w < need ? null : { least: 100, most: 110, waste: 1 - need / w }) });
  const lines = (a, b) => PES.arrange({ boxes: [line('a', a), line('b', b)], chart, width: 960, height: 700, gap: 20 }).places;

  it('shares what is left once the chart has plenty', () => {
    const frame = { boxes: [bars('ages')], width: 960, height: 1000, gap: 20 };
    const greedy = PES.arrange({ ...frame, chart });
    const fair = PES.arrange({ ...frame, chart: { ...chart, prefers: 0.4 } });
    expect(greedy.places.ages.h).toBe(200);
    expect(fair.places.ages.h).toBeGreaterThan(300);
    check(fair, frame.boxes, 960, 1000);
  });

  it('puts two short boxes side by side, sharing the width by what each needs', () => {
    const { a, b } = lines(600, 300);
    expect(a.y).toBe(b.y);
    expect(a.w).toBeGreaterThan(b.w * 1.7);
  });

  it('gives each its own row when they would not fit together', () => {
    const { a, b } = lines(700, 500);
    expect([a.w, b.w]).toEqual([960, 960]);
    expect(a.y).toBeLessThan(b.y);
  });

  it('stands boxes beside the chart rather than squash it into a letterbox', () => {
    const shaped = { ...chart, cost: (w, h) => Math.abs(Math.log(w / h / 2)) * 0.2 };
    const { chart: at, places } = PES.arrange({ boxes: [bars('ages'), line('clubs', 400)], chart: shaped, width: 1880, height: 700, gap: 20 });
    expect(Object.values(places).every((p) => p.x > at.x + at.w)).toBe(true);
    expect(at.h).toBe(700);
  });

  it('leaves less blank than simply stacking everything', () => {
    const [w, h] = [960, 1100];
    const blank = (r) => w * h - areaOf(r.chart) - some.reduce((sum, b) => {
      const p = r.places[b.key];
      return sum + p.w * Math.min(p.h, b.sizes(p.w).most);
    }, 0);
    const auto = PES.arrange({ boxes: some, chart, width: w, height: h, gap: 20 });
    expect(blank(auto) / (w * h)).toBeLessThan(0.1);
  });

  it('keeps the usual order when nothing else separates two layouts', () => {
    const same = ['a', 'b', 'c'].map((key) => words(key, 100000, 300));
    const { places } = PES.arrange({ boxes: same, chart, width: 960, height: 1000, gap: 20 });
    const seen = Object.entries(places).sort(([, p], [, q]) => p.y - q.y || p.x - q.x).map(([key]) => key);
    expect(seen).toEqual(['a', 'b', 'c']);
  });

  it('manages without a chart, stretching what can be stretched', () => {
    const boxes = [bars('ages'), words('clubs', 96000)];
    const result = PES.arrange({ boxes, chart: null, width: 960, height: 700, gap: 20 });
    check(result, boxes, 960, 700);
    expect(result.chart).toBeNull();
    expect(result.places.ages.h).toBeGreaterThan(500);
  });

  it('says so when there is no room, rather than drawing one box over another', () => {
    expect(PES.arrange({ boxes: some, chart, width: 960, height: 400, gap: 20 })).toBeNull();
  });

  it('places an above box full-width directly above the chart', () => {
    const boxes = [words('milestones', 90000), bars('ages'), words('volunteers', 120000)];
    const result = PES.arrange({ boxes, chart, width: 960, height: 1000, gap: 20, above: 'milestones' });
    check(result, boxes, 960, 1000);
    expect(result.places.milestones.y).toBe(0);
    expect(result.places.milestones.w).toBe(960);
    expect(result.chart.y).toBe(result.places.milestones.h + 20);
  });
});
