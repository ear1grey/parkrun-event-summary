import { describe, expect, it } from 'vitest';
import { CORE, load } from './load.js';

const RESULTS_URL = 'https://www.parkrun.org.uk/testville/results/2026-12-12/';

function results(fixture, url = RESULTS_URL) {
  const w = load(fixture, url);
  const data = w.PES.extractResults(w.document, url);
  return { w, data, stats: w.PES.resultsStats(data) };
}

describe('pageType', () => {
  const w = load(null, RESULTS_URL);
  it.each([
    ['https://www.parkrun.org.uk/testville/results/latestresults/', 'results'],
    ['https://www.parkrun.org.uk/testville/results/2026-12-12/', 'results'],
    ['https://www.parkrun.org.uk/testville/results/475/', 'results'],
    ['https://www.parkrun.org.uk/testville/results/eventhistory/', 'eventhistory'],
    ['https://www.parkrun.org.uk/parkrunner/1001/all/', 'athlete'],
    ['https://www.parkrun.org.uk/testville/results/clublist/', null],
    ['https://www.parkrun.org.uk/testville/results/courserecords/', null],
  ])('%s -> %s', (url, type) => {
    expect(w.PES.pageType(url)).toBe(type);
  });
});

describe('time helpers', () => {
  const { PES } = load(null, RESULTS_URL);
  it('parses and formats times', () => {
    expect(PES.parseTime('17:45')).toBe(1065);
    expect(PES.parseTime('00:16:16')).toBe(976);
    expect(PES.parseTime('1:02:03')).toBe(3723);
    expect(PES.parseCompactTime('1745')).toBe(1065);
    expect(PES.parseCompactTime('10203')).toBe(3723);
    expect(PES.formatTime(3723)).toBe('1:02:03');
    expect(PES.formatTime(65)).toBe('1:05');
  });
});

describe.each([
  ['results-en.html', 'English, locale-free classes'],
  ['results-de.html', 'German, locale-free classes'],
  ['results-de-legacy.html', 'German, word-list fallback only'],
])('results page: %s (%s)', (fixture) => {
  const { data, stats } = results(fixture);

  it('reads the event header', () => {
    expect(data.event.number).toBe('#475');
    expect(data.event.date).toBe('12/12/2026');
  });

  it('assigns genders, including other and unknown', () => {
    expect(stats.genders).toEqual({ male: 3, female: 2, other: 1, unknown: 1 });
  });

  it('splits first timers into first ever and first here', () => {
    expect(stats.first).toEqual({ anywhere: 1, here: 1, total: 2 });
  });

  it('counts new PBs', () => {
    expect(stats.pb.total).toBe(1);
    expect(stats.pb.female).toBe(1);
  });

  it('counts the 10 club for juniors only, and volunteer milestones (#9)', () => {
    expect(stats.runMilestones[10]).toBe(1);
    expect(stats.runMilestones[100]).toBe(1);
    expect(stats.volunteerMilestones[100]).toBe(1);
    expect(stats.volunteerMilestones[25]).toBe(1);
    expect(stats.milestones.total).toBe(4);
    expect(stats.milestones.nextWeek).toBe(1); // 49 runs -> 50
  });

  it('summarises volunteers without keeping names', () => {
    expect(stats.volunteers).toEqual({ count: 4, roles: 4, firstTime: 1, ranToday: 1 });
    expect(JSON.stringify(data)).not.toMatch(/ONE|TWO|SEVEN/);
  });

  it('reads finish times and the previous PB', () => {
    expect(stats.times.fastest).toBe(1065);
    expect(stats.times.slowest).toBe(3597);
    expect(stats.times.peak).toEqual({ minute: 19, total: 2 });
    expect(data.finishers[0].pbTime).toBe(1008);
  });
});

describe('juniors results', () => {
  it('uses wristband milestones and 2 km', () => {
    const { stats } = results('results-en.html', 'https://www.parkrun.org.uk/testville-juniors/results/2026-12-13/');
    expect(Object.keys(stats.runMilestones)).toEqual(['11', '21', '50', '100', '250']);
    expect(stats.runMilestones[100]).toBe(1);
    expect(stats.distanceKm).toBe(14);
  });
});

describe('personal card', () => {
  const { w, data } = results('results-en.html');
  it('describes one runner by ID, without their name', () => {
    const p = w.PES.personalStats(data, '1003');
    expect(p).toMatchObject({ position: 3, genderPosition: 2, genderTotal: 3, ageGroupTotal: 1, runsToNext: 15, nextMilestone: 25 });
    expect(p.pb).toEqual({ kind: 'gap', seconds: 48, pbTime: 1142 });
    expect(JSON.stringify(p)).not.toMatch(/Charlie|THREE/);
  });
  it('gives juniors the 10 club as their next milestone', () => {
    expect(w.PES.personalStats(data, '1002').pb).toEqual({ kind: 'new' });
  });
  it('returns null when the runner is not on the page', () => {
    expect(w.PES.personalStats(data, '999')).toBeNull();
  });
});

describe('report and alt text', () => {
  const { w, stats } = results('results-en.html');
  it('contains the numbers and no names', () => {
    const text = w.PES.resultsReportText(stats) + w.PES.resultsAltText(stats);
    expect(text).toContain('7 finishers and 4 volunteers');
    expect(text).toContain('4 milestones');
    expect(text).not.toMatch(/Alpha|Golf|ONE/);
  });
});

describe('event history', () => {
  const url = 'https://www.parkrun.org.uk/testville/results/eventhistory/';
  const w = load('eventhistory.html', url);
  const history = w.PES.extractEventHistory(w.document, url);

  it('reads every event in order, without names', () => {
    expect(history.name).toBe('Testville parkrun');
    expect(history.events.map((e) => e.number)).toEqual([1, 2, 3, 4]);
    expect(history.events[1].maleTime).toBe(3723);
    expect(JSON.stringify(history)).not.toMatch(/Alpha|Bravo/);
  });

  it('summarises a year', () => {
    const h = w.PES.historyStats(history, 2026);
    expect(h).toMatchObject({ events: 2, finishes: 637, volunteerSlots: 64, averageFinishers: 319 });
    expect(h.biggest.number).toBe(4);
    expect(h.allTimeBiggest.number).toBe(2);
    expect(h.fastestMale.maleTime).toBe(1022);
    expect(h.nextRound).toEqual({ number: 50, eventsAway: 46 });
  });

  it('summarises all time', () => {
    const h = w.PES.historyStats(history, null);
    expect(h.events).toBe(4);
    expect(h.perYear).toEqual([
      { year: '2025', events: 2, averageFinishers: 290 },
      { year: '2026', events: 2, averageFinishers: 319 },
    ]);
  });
});

describe('my parkrun year', () => {
  const url = 'https://www.parkrun.org.uk/parkrunner/1001/all/';
  const w = load('athlete-all.html', url);
  const runs = w.PES.extractAthleteRuns(w.document);

  it('reads the full results table only, in date order', () => {
    expect(runs).toHaveLength(5);
    expect(runs[0]).toMatchObject({ slug: 'testville', date: '2025-12-20', time: 1110 });
    expect(runs.at(-1).date).toBe('2026-12-25');
  });

  it('summarises the year', () => {
    const y = w.PES.athleteYearStats(runs, 2026);
    expect(y).toMatchObject({ runs: 4, events: 2, newEvents: 1, coursePBs: 2, km: 20, longestStreak: 3, previousYearRuns: 1 });
    expect(y.fastest).toMatchObject({ time: 1020, event: 'Testville' });
    expect(y.favourite).toEqual({ event: 'Testville', count: 3 });
    expect(y.months[11]).toBe(3);
  });

  it('reads month-first dates when the page uses them', () => {
    const doc = w.document;
    doc.querySelectorAll('span.format-date').forEach((s) => {
      const [d, m, y] = s.textContent.split('/');
      s.textContent = `${m}/${d}/${y}`;
    });
    expect(w.PES.extractAthleteRuns(doc).at(-1).date).toBe('2026-12-25');
  });
});

describe('age profile bucket labels', () => {
  it('labels under-20s as <20 and does not mislabel adult-only fields', () => {
    const { w, data, stats } = results('results-en.html');
    expect(stats.ageProfile.map((b) => b.label)).toEqual(['<20', '20-29', '30-39', '50-59', '60+']);

    const adultsOnly = { ...data, finishers: data.finishers.filter((f) => !/^J/.test(f.ageGroup)) };
    const adultStats = w.PES.resultsStats(adultsOnly);
    expect(adultStats.ageProfile[0].label).toBe('20-29');
  });
});

describe('reflow-aware social export', () => {
  it('defaults to Dynamic and applies live reflow classes when a fixed size is selected', async () => {
    const w = load(null, RESULTS_URL, [...CORE, 'src/pes/share.js']);
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    const card = w.PES.createCard('infographic');
    card.dataset.reflow = 'true';
    w.document.body.append(card);

    expect(w.PES.SIZES.original.label).toBe('Dynamic');
    const bar = w.PES.addShareToolbar(card, { filename: 'test.png' });
    const select = bar.querySelector('select.pes-size');

    select.value = 'story';
    select.dispatchEvent(new w.Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(card.classList.contains('pes-export-story')).toBe(true);

    select.value = 'portrait';
    select.dispatchEvent(new w.Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(card.classList.contains('pes-export-story')).toBe(false);
    expect(card.classList.contains('pes-export-portrait')).toBe(true);

    select.value = 'original';
    select.dispatchEvent(new w.Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(card.classList.contains('pes-export-portrait')).toBe(false);
  });

  it('applies and restores reflow classes around capture, even on failure', async () => {
    const w = load(null, RESULTS_URL, [...CORE, 'src/pes/share.js']);
    const card = w.PES.createCard('infographic');
    card.dataset.reflow = 'true';
    w.document.body.append(card);
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);

    const seen = [];
    w.html2canvas = (el) => {
      seen.push([...el.classList]);
      return Promise.reject(new Error('capture-boom'));
    };

    await expect(w.PES.renderImage(card, 'portrait')).rejects.toThrow('capture-boom');
    expect(seen).toEqual([['pes-card', 'pes-export-portrait', 'pes-export-capturing']]);
    expect(card.classList.contains('pes-export-portrait')).toBe(false);
    expect(card.classList.contains('pes-export-capturing')).toBe(false);
  });

  it('keeps an already-locked live preview class after capture finishes', async () => {
    const w = load(null, RESULTS_URL, [...CORE, 'src/pes/share.js']);
    const card = w.PES.createCard('infographic');
    card.dataset.reflow = 'true';
    card.classList.add('pes-export-story');
    w.document.body.append(card);
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);

    w.html2canvas = () => Promise.reject(new Error('stop'));

    await expect(w.PES.renderImage(card, 'story')).rejects.toThrow('stop');
    expect(card.classList.contains('pes-export-story')).toBe(true);
    expect(card.classList.contains('pes-export-capturing')).toBe(false);
  });

  it('does not reflow cards that have not opted in', async () => {
    const w = load(null, RESULTS_URL, [...CORE, 'src/pes/share.js']);
    const card = w.PES.createCard('pes-me');
    w.document.body.append(card);
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);

    await w.PES.applySizePreview(card, 'story');
    expect(card.classList.contains('pes-export-story')).toBe(false);

    const seen = [];
    w.html2canvas = (el) => {
      seen.push([...el.classList]);
      return Promise.reject(new Error('stop'));
    };

    await expect(w.PES.renderImage(card, 'story')).rejects.toThrow('stop');
    expect(seen).toEqual([['pes-card']]);
  });
});

describe('linearTrend', () => {
  const { PES } = load(null, RESULTS_URL);

  it('returns null when fewer than two points exist', () => {
    expect(PES.linearTrend([])).toBeNull();
    expect(PES.linearTrend([250])).toBeNull();
  });

  it('fits exact linear series and computes start, end, slope and delta', () => {
    const up = PES.linearTrend([100, 120, 140, 160]);
    expect(up.start).toBeCloseTo(100);
    expect(up.end).toBeCloseTo(160);
    expect(up.slope).toBeCloseTo(20);
    expect(up.delta).toBeCloseTo(60);

    const down = PES.linearTrend([300, 270, 240]);
    expect(down.start).toBeCloseTo(300);
    expect(down.end).toBeCloseTo(240);
    expect(down.delta).toBeCloseTo(-60);

    const flat = PES.linearTrend([200, 200, 200]);
    expect(flat.slope).toBeCloseTo(0);
    expect(flat.delta).toBeCloseTo(0);
  });
});
