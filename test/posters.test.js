// Tree rings, My Saturdays and the crowd: the numbers behind them, and how they
// sit in a card. The drawing itself can only be judged by eye, in the harness.
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { CORE, load, openPage, setToday, wait } from './load.js';

const SITE = 'https://www.parkrun.org.uk/testville';
const HISTORY = `${SITE}/results/eventhistory/`;
const RESULTS = `${SITE}/results/2026-12-12/`;
const MINE = 'https://www.parkrun.org.uk/parkrunner/1001/all/';
const { PES } = load(null, RESULTS, [...CORE, 'src/pes/posters.js']);

const iso = (t) => new Date(t).toISOString().slice(0, 10);
// One event a week from `from` to `to`; `crowd(date, number)` says how many came.
function weekly(from, to, crowd = () => 100) {
  const events = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 7 * 86400000) {
    events.push({ number: events.length + 1, date: iso(t), finishers: crowd(iso(t), events.length + 1), volunteers: 10 });
  }
  return { name: 'Testville parkrun', events };
}

const written = (card) => card.querySelector('canvas').written.map((t) => t.text);

describe('tree rings', () => {
  it('needs about two years of events', () => {
    expect(PES.hasRings(weekly('2025-01-04', '2026-06-27'))).toBe(false);
    expect(PES.hasRings(weekly('2025-01-04', '2026-12-26'))).toBe(true);
    expect(PES.hasRings({ name: 'New parkrun', events: [] })).toBe(false);
  });

  it('counts each year, up to the one chosen', () => {
    const history = weekly('2023-01-07', '2026-12-26');
    const r = PES.ringStats(history, 2025);
    expect(r.perYear.map((y) => [y.year, y.events, y.finishes])).toEqual([['2023', 52, 5200], ['2024', 52, 5200], ['2025', 52, 5200]]);
    expect(r).toMatchObject({ year: '2025', latest: false, finishes: 15600, gaps: [] });
    expect(PES.ringStats(history).year).toBe('2026');
  });

  // A history with these breaks: [last event before, first event after], ...
  const broken = (...breaks) => {
    const all = weekly('2018-01-06', '2026-12-26').events;
    return { name: 'T', events: all.filter((e) => !breaks.some(([from, to]) => e.date > from && e.date < to)) };
  };

  it('notes every break of 8 weeks or more, and nothing shorter', () => {
    const covid = ['2020-03-14', '2021-07-24'];
    const eight = ['2023-01-07', '2023-03-04'];
    const seven = ['2025-01-04', '2025-02-22'];
    const r = PES.ringStats(broken(covid, eight, seven));
    expect(r.gaps.map((g) => [g.from, g.to, g.weeks])).toEqual([[...covid, 71], [...eight, 8]]);
    expect(PES.ringsAltText(r)).toContain('There were no events from Mar 2020 to Jul 2021, or from Jan 2023 to Mar 2023.');
    expect(PES.ringsPoster(r).numbers.at(-1)).toMatchObject({
      caption: 'Breaks of 8 weeks or more',
      rows: [['14 Mar 2020', '24 Jul 2021', '71'], ['7 Jan 2023', '4 Mar 2023', '8']],
    });
    expect(PES.ringStats(broken(seven)).gaps).toEqual([]);
    expect(PES.ringsAltText(PES.ringStats(broken(seven)))).not.toContain('no events');
  });

  it.each([
    ['three records in one year', (d) => (d.startsWith('2026-0') ? 300 + Number(d.slice(5, 7)) * 10 + Number(d.slice(8)) / 100 : 100), 'Our three biggest crowds ever all came in 2026'],
    ['one record', (d) => (d === '2026-06-06' ? 1234 : d === '2024-06-08' ? 900 : 100), '2026 brought our biggest crowd ever: 1,234'],
    ['a first event never beaten', (d, i) => (i === 1 ? 500 : 100), 'Event #1 is still our busiest'],
    ['a busy year with no record', (d) => (d.startsWith('2026') ? 110 : d === '2024-06-08' ? 400 : 100), 'Our busiest year yet: 2026'],
    ['nothing special', (d) => (d.startsWith('2026') ? 90 : 100), '208 events since Jan 2023'],
  ])('leads with the news: %s', (_, crowd, expected) => {
    expect(PES.ringStats(weekly('2023-01-07', '2026-12-26', crowd), 2026).headline).toBe(expected);
  });

  it('finds no news in a first year beating itself', () => {
    const history = weekly('2023-01-07', '2026-12-26', (_, i) => 100 + i);
    expect(PES.ringStats(history, 2023).headline).toBe('52 events since Jan 2023');
    expect(PES.ringStats(history, 2024).headline).toBe('Our three biggest crowds to that point came in 2024');
  });

  it('tells a different story for all time: how far everyone went together', () => {
    const history = weekly('2016-04-30', '2026-12-19', () => 260);
    expect(PES.ringStats(history).headline).toBe('Together, to the Moon and over halfway back');
    expect(PES.ringStats(history).headline).not.toBe(PES.ringStats(history, 2026).headline);
    expect(PES.ringStats({ ...history, juniors: true }).headline).toBe('Together, 7 times round the world');
  });

  it('keeps every time the attendance record was broken, but not the first event', () => {
    const crowds = { 1: 100, 2: 90, 3: 120, 4: 120, 60: 150, 200: 140, 201: 151 };
    const history = weekly('2023-01-07', '2026-12-26', (_, i) => crowds[i] ?? 80);
    expect(PES.ringStats(history, 2026).records.map((e) => e.finishers)).toEqual([120, 150, 151]);
    expect(PES.ringStats(history, 2025).records.map((e) => e.finishers)).toEqual([120, 150]);
    expect(PES.ringStats(history, 2025).record).toMatchObject({ finishers: 150 });
  });

  // What the hover label calls the outermost wood on a given day of the year.
  function outermost(poster, monthDay) {
    const pen = new Proxy({}, {
      get: (_, name) => ({ measureText: () => ({ width: 100 }), createLinearGradient: () => ({ addColorStop() {} }) })[name] ?? (() => {}),
      set: () => true,
    });
    const wordsAt = poster.paint(pen, 1350);
    const angle = (((Date.parse(`2025-${monthDay}`) - Date.parse('2025-01-01')) / 86400000 + 0.5) / 365) * Math.PI * 2 - Math.PI / 2;
    let found = null;
    for (let d = 0; d < 430; d += 1) found = wordsAt(540 + Math.cos(angle) * d, 644 + Math.sin(angle) * d)?.slice(0, 4) ?? found;
    return found;
  }

  it('stops an unfinished year\'s ring at its latest event', () => {
    const march = PES.ringStats(weekly('2022-01-01', '2026-03-14'), 2026);
    expect(march.stopsAt).toBe('2026-03-14');
    const poster = PES.ringsPoster(march);
    for (const day of ['01-02', '02-10', '03-12']) expect(outermost(poster, day), day).toBe('2026');
    for (const day of ['03-25', '04-10', '07-01', '11-28', '12-30']) expect(outermost(poster, day), day).toBe('2025');
    expect(PES.ringsAltText(march)).toContain('The 2026 ring stops at the latest event, on 14 Mar 2026.');
  });

  it('says how much of an unfinished year it counts, so the image stays true', () => {
    const history = weekly('2022-01-01', '2026-03-14');
    const pen = (words) => new Proxy({}, {
      get: (_, name) => ({ fillText: (t) => words.push(t), measureText: () => ({ width: 100 }), createLinearGradient: () => ({ addColorStop() {} }) })[name] ?? (() => {}),
      set: () => true,
    });
    const said = (year) => { const words = []; PES.ringsPoster(PES.ringStats(history, year)).paint(pen(words), 1350); return words; };
    expect(said(2026)).toContain('in 2026, by 14 Mar');
    expect(said(2025)).toContain('finishes in 2025');
  });

  it('keeps each year name readable on whatever is behind it, however far back it is wound', () => {
    const light = (c) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
    };
    // Grows for years, with quiet summers and a few busy weeks, so rings vary.
    const history = weekly('2016-04-30', '2026-12-19', (d, i) => 100 + i + (d.slice(5, 7) === '08' ? -60 : 0) + (i % 37 === 0 ? 120 : 0));
    const full = PES.ringStats(history);
    let names = 0;
    for (let i = 40; i <= history.events.length; i += 15) {
      for (const fit of [0, 1]) {
        const drawn = [];
        const pen = {};
        const ctx = new Proxy(pen, {
          get: (_, name) => ({
            fillText: (t, x, y) => { if (/^20\d\d$/.test(t)) drawn.push([t, x, y, pen.fillStyle.match(/\d+/g).map(Number)]); },
            measureText: () => ({ width: 80 }),
            createLinearGradient: () => ({ addColorStop() {} }),
          })[name] ?? (() => {}),
        });
        const r = PES.ringStats(history, history.events[i - 1]);
        const wordsAt = PES.ringsPoster(r, full).paint(ctx, 1350, { fit });
        for (const [year, x, y, ink] of drawn) {
          const clash = drawn.find(([other, ox, oy]) => other !== year && Math.abs(ox - x) < 80 && Math.abs(oy - y) < 26);
          expect(clash, `${year} at event ${i}, fit ${fit}`).toBeUndefined();
          for (const [dx, dy] of [[-38, 0], [38, 0], [-38, -24], [38, -24]]) {
            const words = wordsAt(x + dx, y + dy);
            const on = r.perYear.findIndex((p) => words?.startsWith(`${p.year}:`));
            if (words && on < 0) continue; // a record or a break, which have their own rules
            const behind = on < 0 ? [35, 28, 66] : on === r.perYear.length - 1 ? [255, 163, 0] : PES.ringColours(on / (r.perYear.length - 1)).wood;
            const [low, high] = [light(ink), light(behind)].sort((a, b) => a - b);
            expect(high / low, `${year} at event ${i}, fit ${fit}, on ${words}`).toBeGreaterThanOrEqual(4.5);
          }
          names += 1;
        }
      }
    }
    expect(names).toBeGreaterThan(60);
  });

  it('closes the ring of a finished year', () => {
    const history = weekly('2022-01-01', '2026-03-14');
    const whole = PES.ringStats(history, 2025);
    expect(whole.stopsAt).toBeNull();
    for (const day of ['01-02', '04-10', '12-30']) expect(outermost(PES.ringsPoster(whole), day), day).toBe('2025');
    expect(PES.ringsAltText(whole)).not.toContain('ring stops');
  });

  it('names the biggest crowd even when it was years ago', () => {
    const r = PES.ringStats(weekly('2022-01-01', '2026-12-26', (d) => (d === '2023-06-10' ? 500 : 100)), 2026);
    expect(r.record).toMatchObject({ date: '2023-06-10', finishers: 500 });
    expect(PES.ringsAltText(r)).toContain('The biggest crowd was 500 on 10 Jun 2023');
    expect(PES.ringsAltText(r)).toContain('A white dot marks the one time the attendance record was broken');
  });

  const light = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);

  it('draws breaks half see-through, dark on pale wood so they still show', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const { wood, scar } = PES.ringColours(t);
      const half = wood.map((v, i) => (v + scar[i]) / 2);
      const [a, b] = [light(wood), light(half)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), `t=${t}`).toBeGreaterThanOrEqual(2);
    }
    expect(PES.ringColours(0.4).scar).toEqual([255, 255, 255]);
    expect(PES.ringColours(0.9).scar).toEqual([0, 0, 0]);
  });

  it('writes years in an ink that shows on any ring', () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const { wood, ink } = PES.ringColours(t);
      const [a, b] = [light(wood), light(ink)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('never claims an old record still stands', () => {
    const history = weekly('2022-01-01', '2026-12-26', (d) => (d === '2024-06-08' ? 500 : d === '2026-06-06' ? 900 : 100));
    const r = PES.ringStats(history, 2024);
    expect(r.headline).toBe('2024 brought our biggest crowd to that point');
    expect(PES.ringsAltText(r)).not.toMatch(/ever|yet|still/);
  });
});

describe('my Saturdays', () => {
  const run = (date, event, time, juniors = false) => ({ date, event, slug: event.toLowerCase() + (juniors ? '-juniors' : ''), time, juniors, ageGrade: null });
  const runs = [
    run('2025-12-20', 'Home', 1500), run('2026-01-01', 'Home', 1510), run('2026-01-03', 'Home', 1490),
    run('2026-01-10', 'Away', 1600), run('2026-01-17', 'Home', 1495), run('2026-02-07', 'Away', 1590),
  ];
  const s = PES.saturdayStats(runs, 2026, new Date(2026, 1, 20));

  it('sorts runs into home, new and been before', () => {
    expect(s).toMatchObject({ runs: 5, places: 2, home: 'Home', atHome: 3, awayDays: 2, coursePBs: 2, totalTime: 7685 });
    expect(s.kinds).toEqual({ home: 3, new: 1, before: 1 });
  });

  it('draws one mark for every run, plus the Saturdays without one, and none still to come', () => {
    expect(s.months[0].map((d) => [d.date, Boolean(d.run)])).toEqual([
      ['2026-01-01', true], ['2026-01-03', true], ['2026-01-10', true], ['2026-01-17', true], ['2026-01-24', false], ['2026-01-31', false],
    ]);
    expect(s.months[1].map((d) => d.date)).toEqual(['2026-02-07', '2026-02-14']);
    expect(s.months.flat().filter((d) => d.run)).toHaveLength(s.runs);
    expect(s.months[2]).toEqual([]);
  });

  it('leaves out the weeks before a first ever run', () => {
    const late = PES.saturdayStats([run('2026-06-13', 'Home', 1500), run('2026-06-27', 'Home', 1480)], 2026, new Date(2026, 5, 30));
    expect(late.months.flat().map((d) => d.date)).toEqual(['2026-06-13', '2026-06-20', '2026-06-27']);
  });

  it('uses Sundays for someone who only did juniors', () => {
    const junior = PES.saturdayStats([run('2026-06-14', 'Home', 700, true), run('2026-06-28', 'Home', 690, true)], 2026, new Date(2026, 5, 30));
    expect(junior.juniorsOnly).toBe(true);
    expect(junior.months[5].map((d) => d.date)).toEqual(['2026-06-14', '2026-06-21', '2026-06-28']);
  });

  // `weeks` runs in a row from the first Saturday of 2026, at the events given in turn.
  const weeks = (count, events, time = () => 1500) => Array.from({ length: count }, (_, i) => run(iso(Date.parse('2026-01-03') + i * 7 * 86400000), events[i % events.length], time(i)));
  const old = (count) => Array.from({ length: count }, (_, i) => run(iso(Date.parse('2020-01-04') + i * 7 * 86400000), 'Home', 1400));
  const spaced = (list) => list.map((r, i) => ({ ...r, date: iso(Date.parse('2026-01-03') + i * 14 * 86400000) }));
  const news = (list) => PES.saturdayStats(list, 2026, new Date(2026, 11, 31)).headline;

  it.each([
    ['a milestone', () => [...old(95), ...weeks(20, ['Home'])], 'The year I reached 100 parkruns'],
    ['a long streak', () => weeks(12, ['Home']), '12 weeks in a row'],
    ['new places', () => spaced(weeks(6, ['A', 'B', 'C', 'D', 'E', 'A'])), '5 places for the first time'],
    ['course PBs', () => spaced(weeks(7, ['Home'], (i) => 1500 - i)), '6 course PBs'],
    ['a home parkrun', () => spaced(weeks(6, ['Home', 'Home', 'Away'])), 'Mostly at Home, with 2 away days'],
    ['one place', () => spaced(weeks(3, ['Home'])), 'All 3 were at Home'],
    ['one run', () => weeks(1, ['Home']), 'My one parkrun was at Home'],
    ['never the same place', () => spaced(weeks(3, ['A', 'B', 'C'])), '3 parkruns, never the same place twice'],
  ])('leads with the news: %s', (_, list, expected) => {
    expect(news(list())).toBe(expected);
  });

  it('never calls a Saturday missed, as they may have volunteered', () => {
    expect(PES.saturdaysAltText(s)).not.toMatch(/miss/i);
  });
});

describe('the crowd', () => {
  const vests = (...roles) => PES.vestCounts({ volunteers: roles.map((r) => ({ roles: r })), volunteerCount: roles.length });

  it('gives everyone one vest, the Run Director\'s first', () => {
    expect(vests(['Run Director', 'Results Processor'], ['Marshal'], ['Tail Walker', 'Marshal'], ['parkwalker'], ['Marshal', 'Run Director']))
      .toEqual({ rd: 2, volunteer: 1, parkwalker: 1, tail: 1 });
  });

  const person = (extra = {}) => ({ athleteId: '1', hasName: true, position: 1, gender: 'male', ageGroup: 'VM40-44', runs: 30, ageGrade: 60, time: 1500, pbTime: 1490, firstTimer: false, newPB: false, ...extra });
  const morning = (people, event = {}) => PES.crowdStats({
    event: { name: 'Testville parkrun', number: '#476', date: '19/12/2026', juniors: false, ...event },
    finishers: people.map((p, i) => ({ ...p, position: i + 1 })),
    volunteers: [],
    volunteerCount: 12,
  });
  const many = (count, extra) => Array.from({ length: count }, () => person(extra));

  it('stands people with no barcode beside whoever finished just ahead', () => {
    // parkrun lists them in finishing order, but gives them no time.
    const unknown = { hasName: false, time: null, ageGroup: '', runs: null };
    const c = morning([person(unknown), person({ time: 1200 }), person({ time: 1510 }), person(unknown), person(unknown), person({ time: 1530 }), person({ time: 1900 })]);
    expect(c.crowd.map((f) => f.time)).toEqual([1200, 1200, 1510, 1510, 1510, 1530, 1900]);
    expect(c.noBarcode).toBe(3);
    expect(c.median).toBe(1520); // only from the four real times
    expect(c.peak).toEqual({ minute: 25, total: 4 });
    const [table] = PES.posterKit.crowdTables(c);
    expect(table.caption).toBe('Finishers per minute of finish time. No barcode means no time, so those are placed by finishing position');
    expect(table.rows.map((r) => r[1])).toEqual([2, 4, 1]);
    expect(morning([person(unknown)]).crowd).toEqual([]);
  });

  it.each([
    ['Christmas Day', () => morning(many(40), { date: '25/12/2026' }), '40 of us on Christmas Day'],
    ['Christmas Day, month first', () => morning(many(40), { date: '12/25/2026' }), '40 of us on Christmas Day'],
    ['New Year\'s Day', () => morning(many(40), { date: '01/01/2027' }), '40 of us on New Year’s Day'],
    ['a round number', () => morning(many(40), { number: '#1,000' }), 'Our 1,000th event'],
    ['the biggest milestone', () => morning([...many(2, { runs: 250 }), ...many(5, { runs: 100 }), ...many(30)]), '2 people reached 250 parkruns'],
    ['one milestone', () => morning([...many(1, { runs: 500 }), ...many(30)]), 'Someone reached 500 parkruns'],
    ['a higher volunteer milestone', () => PES.crowdStats({ event: { name: 'T', number: '#1', date: '', juniors: false }, finishers: [...many(1, { runs: 100 }), ...many(20)].map((p, i) => ({ ...p, position: i + 1 })), volunteers: [{ roles: ['Marshal'], credits: 300, ranToday: false }], volunteerCount: 1 }), 'Someone reached 300 volunteer credits'],
    ['first evers', () => morning([...many(10, { runs: 1, firstTimer: true }), ...many(50)]), '10 people completed their first ever parkrun'],
    ['PBs', () => morning([...many(10, { newPB: true }), ...many(60)]), 'About 1 in 7 achieved a personal best'],
    ['the volunteers', () => morning(many(40)), '12 volunteers made it happen'],
  ])('leads with the news: %s', (_, stats, expected) => {
    expect(stats().headline).toBe(expected);
  });

  it.each([
    ['a PB at a milestone', { newPB: true, runs: 100 }, 'A new PB, at my 100th parkrun'],
    ['a PB', { newPB: true }, 'A new PB'],
    ['a milestone', { runs: 250 }, 'My 250th parkrun'],
    ['a first ever run', { firstTimer: true, runs: 1 }, 'My first ever parkrun'],
    ['somewhere new', { firstTimer: true, runs: 30 }, 'My first time here'],
    ['nearly there', { runs: 49 }, 'One parkrun from my 50 club'],
    ['an ordinary week', {}, 'One of 41 on the day'],
  ])('leads My run with my news: %s', (_, extra, expected) => {
    const people = [person({ athleteId: '7', ...extra }), ...many(40, { athleteId: '9' })];
    const data = { event: { name: 'T', number: '#1', date: '', juniors: false }, finishers: people.map((p, i) => ({ ...p, position: i + 1 })), volunteers: [], volunteerCount: 5 };
    expect(PES.crowdStats(data, '7').headline).toBe(expected);
  });

  it('talks to juniors about wristbands, not clubs', () => {
    const people = [person({ athleteId: '7', runs: 24, ageGroup: 'JM10' }), person({ athleteId: '9' })];
    const data = { event: { name: 'T', number: '#1', date: '', juniors: true }, finishers: people.map((p, i) => ({ ...p, position: i + 1 })), volunteers: [], volunteerCount: 5 };
    expect(PES.crowdStats(data, '7').headline).toBe('One parkrun from my next wristband');
  });

  it('counts finishers with no barcode once, apart from everyone else', () => {
    const c = morning([...many(20), ...many(3, { hasName: false, athleteId: null, runs: null }), ...many(2, { newPB: true }), ...many(1, { runs: 200 })]);
    expect(c).toMatchObject({ finishers: 26, pbs: 2, milestones: 1, noBarcode: 3 });
    expect(c.crowd.filter((f) => f.kind === 'unknown')).toHaveLength(3);
    expect(c.crowd.filter((f) => f.milestone === 200)).toHaveLength(1);
    const [table] = PES.posterKit.crowdTables(c);
    expect(table.head).toEqual(['Minute', 'Finishers', 'PBs', 'First timers', 'Milestones', 'No barcode']);
    expect(table.rows[0].at(-1)).toBe(3);
    expect(table.rows[0].at(-2)).toBe(1);
  });

  it('shows ordinary vests when the page gives only a head count', () => {
    expect(PES.vestCounts({ volunteers: [], volunteerCount: 12 })).toEqual({ rd: 0, volunteer: 12, parkwalker: 0, tail: 0 });
  });
});

describe('my runs at one event', () => {
  // Runs a fortnight apart, with the times given.
  const at = (times) => PES.eventRunnerStats(times.map((time, i) => ({ date: iso(Date.parse('2023-05-13') + i * 14 * 86400000), time, ageGrade: 60, runNumber: i + 1, position: 1 })));
  const flat = (count, time = 1500) => Array(count).fill(time);

  it.each([
    ['the latest run was the fastest', [...flat(12), 1400], 'My latest run here was my fastest'],
    ['a round number', [1400, ...flat(49)], 'My 50th run here'],
    ['getting faster', [...flat(10, 1700), 1490, ...flat(12)], '3:20 faster than when I started'],
    ['course PBs', [1505, 1504, 1503, 1502, 1501, 1500, ...flat(8, 1510)], '5 course PBs'],
    ['simply turning up', [1400, ...flat(13)], '14 runs since May 2023'],
  ])('leads with the news: %s', (_, times, expected) => {
    expect(at(times).headline).toBe(expected);
  });

  it('never says a slower spell out loud', () => {
    expect(at([...flat(10, 1400), ...flat(12, 1600)]).headline).toBe('22 runs since May 2023');
  });

  it('prints its scale, because the lines do not start from zero', () => {
    const s = at([1700, 1290, 1620, 1580, 1450, 1380, 1640, 1350, 1500, 1400]);
    const scale = PES.runScale(s);
    expect(scale.marks.length).toBeGreaterThanOrEqual(2);
    expect(scale.marks.length).toBeLessThanOrEqual(5);
    for (const mark of scale.marks) expect(mark % 15).toBe(0);
    expect(scale.reach(1290)).toBe(1);
    expect(scale.reach(s.timeLimit)).toBeCloseTo(0);
    expect(scale.reach(9999)).toBe(0);
  });

  it('does not make a few seconds look like a lot', () => {
    const { reach } = PES.runScale(at(flat(12).map((t, i) => t + (i % 3))));
    expect(reach(1500) - reach(1502)).toBeLessThan(0.05);
  });
});

describe('posters in a card', () => {
  const open = {
    rings: (crowd) => openPage('eventhistory.html', HISTORY, {
      before(w) {
        const row = w.document.querySelector('tr[data-parkrun]');
        const rows = weekly('2022-01-01', '2026-12-12', crowd).events.map((e) => {
          const next = row.cloneNode(true);
          Object.assign(next.dataset, { parkrun: e.number, date: e.date, finishers: e.finishers });
          return next;
        });
        row.parentElement.replaceChildren(...rows);
        setToday(w, 2026, 12, 19);
      },
    }),
    saturdays: () => openPage('athlete-all.html', MINE, { before: (w) => setToday(w, 2026, 12, 26) }),
    runs: () => openPage('athlete-event.html', `${SITE}/parkrunner/1001/`, {
      before(w) {
        const rows = [...w.document.querySelectorAll('tr')].filter((r) => r.querySelector('a[href*="/results/"]'));
        for (let i = rows.length; i < 14; i += 1) rows.at(-1).after(rows[i % rows.length].cloneNode(true));
      },
    }),
  };
  const POSTERS = { rings: '#pes-rings', saturdays: '#pes-saturdays', runs: '#pes-runs' };
  const CARDS = { rings: '#pes-history', saturdays: '#pes-year', runs: '#pes-runner' };
  const toolbarOf = (card) => card.parentElement.querySelector('.pes-toolbar');
  const selectWith = (root, value) => [...root.querySelectorAll('select')].find((s) => s.querySelector(`[value="${value}"]`));
  const choose = (w, select, value) => {
    select.value = value;
    select.dispatchEvent(new w.Event('change'));
  };

  it.each(Object.keys(open))('%s: is there from the start beside its card, each with its own buttons', async (name) => {
    const w = await open[name]();
    const poster = w.document.querySelector(POSTERS[name]);
    const card = w.document.querySelector(CARDS[name]);
    expect(poster.closest('.pes-pair')).toBe(card.closest('.pes-pair'));
    expect(poster.closest('.pes-pair')).not.toBeNull();
    for (const each of [card, poster]) {
      const names = [...toolbarOf(each).querySelectorAll('button')].map((b) => b.textContent);
      expect(names).toEqual(expect.arrayContaining(['Copy image', 'Download', 'Copy alt text']));
      expect(toolbarOf(each).getAttribute('role')).toBe('group');
      expect(toolbarOf(each).getAttribute('aria-label')).toBe(`${each.getAttribute('aria-label')}: copy and options`);
    }
    expect(w.document.querySelector('.pes-toolbar').textContent).not.toContain('Style');
    expect([...selectWith(toolbarOf(poster), 'story').options].map((o) => o.value)).toEqual(['portrait', 'square', 'story']);
  });

  it.each(Object.keys(open))('%s: describes itself and lists its numbers', async (name) => {
    const w = await open[name]();
    const card = w.document.querySelector(POSTERS[name]);
    const canvas = card.querySelector('canvas');
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toMatch(/^A chart of/);
    expect(card.getAttribute('aria-label')).toBeTruthy();

    w.eval(axe.source);
    const { violations } = await w.axe.run({ include: [card.closest('.pes-pair')] }, { resultTypes: ['violations'], rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map((v) => v.id)).toEqual([]);

    const details = card.parentElement.querySelector('.pes-numbers');
    details.open = true;
    details.dispatchEvent(new w.Event('toggle'));
    expect(details.hidden).toBe(false);
    expect(details.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
  });

  it.each(Object.keys(open))('%s: writes no names, and nothing too small for a phone', async (name) => {
    const w = await open[name]();
    const card = w.document.querySelector(POSTERS[name]);
    const words = card.querySelector('canvas').written;
    expect(words.length).toBeGreaterThan(5);
    expect(Math.min(...words.map((t) => t.size))).toBeGreaterThanOrEqual(34);
    const said = `${words.map((t) => t.text).join(' ')} ${card.poster.altText} ${JSON.stringify(card.querySelector('figure').numbers)}`;
    expect(said).not.toMatch(/Alpha|Bravo|Charlie|Delta|Golf|Hotel|India/);
    expect(said).not.toMatch(/\bits\b/i); // a parkrun is a community: "our" or "the"
  });

  it('names every month round the tree rings, and lists the records', async () => {
    const w = await open.rings();
    const card = w.document.querySelector('#pes-rings');
    for (const month of ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']) expect(written(card)).toContain(month);
    expect([...card.querySelector('figure').numbers].map((t) => t.caption)).toEqual(['Finishes by year', 'Biggest crowd']);
  });

  it('is copied at the size chosen, without html2canvas', async () => {
    const w = await open.rings();
    const card = w.document.querySelector('#pes-rings');
    w.html2canvas = () => { throw new Error('a poster must not need this'); };
    const size = async (name) => JSON.parse(await new Promise((resolve) => {
      w.PES.renderImage(card, name).then((blob) => {
        const reader = new w.FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsText(blob);
      });
    }));
    expect(await size('portrait')).toEqual({ width: 1080, height: 1350 });
    expect(await size('square')).toEqual({ width: 1080, height: 1080 });
    expect(await size('story')).toEqual({ width: 1080, height: 1920 });
    choose(w, selectWith(toolbarOf(card), 'story'), 'story');
    await wait(20);
    expect(card.querySelector('canvas').height).toBe(1920);
  });

  it('copies the poster\'s own alt text', async () => {
    const w = await open.rings();
    let copied = '';
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: (t) => { copied = t; return Promise.resolve(); } } });
    const press = (id) => [...toolbarOf(w.document.querySelector(id)).querySelectorAll('button')].find((b) => b.textContent === 'Copy alt text').click();
    press('#pes-rings');
    await wait(10);
    expect(copied).toContain('rings of a tree trunk');
    press('#pes-history');
    await wait(10);
    expect(copied).toContain('Infographic summarising');
  });

  it('changes both pictures from either year menu, and keeps focus where it was', async () => {
    const w = await open.saturdays();
    const [main, side] = ['#pes-year', '#pes-saturdays'].map((id) => selectWith(toolbarOf(w.document.querySelector(id)), '2025'));
    side.focus();
    choose(w, side, '2025');
    await wait(20);
    expect(main.value).toBe('2025');
    expect(w.document.querySelector('#pes-year').textContent).toContain('2025');
    expect(w.document.querySelector('#pes-saturdays').poster.altText).toContain("parkrunner's 2025");
    expect(w.document.activeElement).toBe(side);
    choose(w, main, '2026');
    await wait(20);
    expect(side.value).toBe('2026');
  });

  it('steps aside for a year with no runs, and comes back', async () => {
    const w = await openPage('athlete-all.html', MINE, { before: (win) => setToday(win, 2027, 2, 6) });
    const pane = w.document.querySelector('#pes-saturdays').parentElement;
    expect(pane.hidden).toBe(true);
    choose(w, selectWith(toolbarOf(w.document.querySelector('#pes-year')), '2026'), '2026');
    expect(pane.hidden).toBe(false);
  });

  describe('going from a record on the tree rings to that week', () => {
    // Everyone came on two days: 150 at event 100, then 200 at event 200.
    const start = async () => {
      const w = await open.rings((_, i) => ({ 100: 150, 200: 200 })[i] ?? 100);
      const went = [];
      w.Element.prototype.scrollIntoView = function scrollIntoView() { went.push(this.dataset.parkrun); };
      w.HTMLElement.prototype.scrollIntoView = w.Element.prototype.scrollIntoView;
      const canvas = w.document.querySelector('#pes-rings canvas');
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height });
      const point = (type, [x, y], pointerType = 'mouse') => {
        const event = new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
        Object.defineProperty(event, 'pointerType', { value: pointerType });
        canvas.dispatchEvent(event);
      };
      const label = () => canvas.written.at(-1).text;
      const record = canvas.arcs.find((at) => {
        point('pointermove', at);
        return label().startsWith('New record: 200');
      });
      point('pointerleave', record);
      return { w, went, canvas, point, label, record };
    };

    it('scrolls to the week, marks it and moves focus there', async () => {
      const { w, went, canvas, point, record } = await start();
      point('pointermove', record);
      expect(canvas.style.cursor).toBe('pointer');
      point('pointerdown', record);
      point('click', record);
      expect(went).toEqual(['200']);
      const row = w.document.querySelector('tr[data-parkrun="200"]');
      expect(row.classList.contains('pes-found')).toBe(true);
      expect(w.document.activeElement).toBe(row);
      row.blur();
      expect(row.classList.contains('pes-found')).toBe(false);
    });

    it('does nothing anywhere else', async () => {
      const { went, canvas, point } = await start();
      const middle = [540, 660];
      point('pointermove', middle);
      expect(canvas.style.cursor).toBe('');
      point('pointerdown', middle);
      point('click', middle);
      expect(went).toEqual([]);
    });

    it('lets a finger read the label first: one tap shows it, the next goes', async () => {
      const { went, canvas, point, label, record } = await start();
      const tap = () => ['pointerdown', 'pointerleave', 'click'].forEach((type) => point(type, record, 'touch'));
      const before = canvas.written.length;
      tap();
      expect(went).toEqual([]);
      expect(canvas.written.length).toBeGreaterThan(before);
      expect(label()).toMatch(/^New record: 200/);
      tap();
      expect(went).toEqual(['200']);
    });

    it('has the same way there for a keyboard, in Show the numbers', async () => {
      const { w, went } = await start();
      const details = w.document.querySelector('#pes-rings').parentElement.querySelector('.pes-numbers');
      details.open = true;
      await wait(20);
      const table = [...details.querySelectorAll('table')].find((t) => t.caption.textContent.startsWith('Times the attendance record'));
      const buttons = [...table.querySelectorAll('button')];
      expect(buttons).toHaveLength(table.tBodies[0].rows.length);
      expect(buttons.at(-1).getAttribute('aria-label')).toMatch(/^Go to event 200, /);
      buttons.at(-1).click();
      expect(went).toEqual(['200']);
      expect(w.document.activeElement.dataset.parkrun).toBe('200');
    });
  });

  describe('winding the tree rings back', () => {
    // 2022 to 12 December 2026.
    const start = async () => {
      const w = await open.rings();
      const rings = w.document.querySelector('#pes-rings');
      const slider = toolbarOf(rings).querySelector('input[type="range"]');
      const slide = async (value, { release = true } = {}) => {
        slider.value = String(value);
        slider.dispatchEvent(new w.Event('input'));
        if (release) slider.dispatchEvent(new w.Event('change'));
        await wait(60);
      };
      return { w, rings, slider, slide };
    };

    it('runs from the end of the first year to the latest event, and says where it is', async () => {
      const { slider, slide } = await start();
      expect(slider.labels).toHaveLength(1);
      expect([slider.min, slider.max, slider.value]).toEqual(['53', '259', '259']);
      expect(slider.getAttribute('aria-valuetext')).toBe('Event 259, 12 Dec 2026');
      await slide(53);
      expect(slider.getAttribute('aria-valuetext')).toBe('Event 53, 31 Dec 2022');
    });

    it('redraws live, on the same canvas, while it is still being dragged', async () => {
      const { w, rings, slide } = await start();
      const canvas = rings.querySelector('canvas');
      expect(written(rings)).toContain('259');
      await slide(150, { release: false });
      expect(rings.querySelector('canvas')).toBe(canvas);
      expect(written(rings)).toContain('150');
      expect(written(rings)).not.toContain('259');
      expect(w.document.querySelector('#pes-history').textContent).toContain('2026 in numbers'); // left alone
    });

    it('settles with words and numbers to match, and claims nothing since beaten', async () => {
      const { rings, slide } = await start();
      const details = rings.parentElement.querySelector('.pes-numbers');
      details.open = true;
      await slide(150);
      await wait(1300);
      expect(rings.poster.altText).toContain('from 2022 to 2024');
      expect(rings.poster.altText).toContain('The 2024 ring stops at the latest event, on 9 Nov 2024.');
      expect(rings.poster.altText).not.toMatch(/\b(ever|yet|still)\b/);
      expect(rings.querySelector('canvas').getAttribute('aria-label')).toContain('from 2022 to 2024');
      expect([...details.querySelectorAll('table')[0].tBodies[0].rows].map((row) => row.cells[0].textContent)).toEqual(['2022', '2023', '2024']);
    }, 10000);

    it('follows the year menu of the other picture', async () => {
      const { w, rings, slider } = await start();
      const year = selectWith(toolbarOf(w.document.querySelector('#pes-history')), '2023');
      choose(w, year, '2023');
      await wait(60);
      expect(slider.value).toBe('105');
      expect(rings.poster.altText).toContain('from 2022 to 2023');
      choose(w, year, 'all');
      await wait(60);
      expect(slider.value).toBe('259');
      expect(written(rings).join(' ')).toContain('Together, ');
    });
  });

  it('is left out for a handful of runs, or an event too young for rings', async () => {
    const few = await openPage('athlete-event.html', `${SITE}/parkrunner/1001/`);
    expect(few.document.querySelector('#pes-runs')).toBeNull();
    const young = await openPage('eventhistory.html', HISTORY);
    expect(young.document.querySelector('#pes-rings')).toBeNull();
    expect(young.document.querySelector('#pes-history')).not.toBeNull();
  });
});
