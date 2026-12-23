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
    ['https://www.parkrun.org.uk/testville/parkrunner/1001/', 'athleteEvent'],
    ['https://www.parkrun.org.uk/testville/parkrunner/1001', 'athleteEvent'],
    ['https://www.parkrun.org.uk/parkrunner/1001/', null],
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

describe('find me suggestions', () => {
  const w = load('results-en.html', RESULTS_URL);
  const choices = w.PES.runnerChoices(w.document);

  it('offers each named finisher with their ID, position and time', () => {
    expect(choices.length).toBeGreaterThan(0);
    for (const c of choices) {
      expect(c.id).toMatch(/^\d+$/);
      expect(c.name).not.toBe('');
    }
    expect(choices[0].position).toBe(1);
    expect(choices[0].time).toMatch(/^\d+:\d{2}/);
  });

  const people = [
    { id: '1', name: 'Rich BOAKES' },
    { id: '2', name: 'Zoë O\'BRIEN' },
    { id: '3', name: 'Richard ROE' },
    { id: '4', name: 'Anne-Marie RICHMOND' },
  ];
  const ids = (q) => w.PES.matchRunners(people, q).map((p) => p.id);

  it('matches word starts, in any order, ignoring case', () => {
    expect(ids('rich')).toEqual(['1', '3', '4']);
    expect(ids('rich boa')).toEqual(['1']);
    expect(ids('boakes r')).toEqual(['1']);
    expect(ids('oak')).toEqual([]);
  });

  it('ignores accents, apostrophes and hyphens', () => {
    expect(ids('zoe')).toEqual(['2']);
    expect(ids('obrien')).toEqual(['2']);
    expect(ids("o'bri")).toEqual(['2']);
    expect(ids('brien')).toEqual(['2']);
    expect(ids('marie')).toEqual(['4']);
  });

  it('suggests nothing for an empty box, and at most the limit', () => {
    expect(ids('  ')).toEqual([]);
    expect(w.PES.matchRunners(people, 'r', 2)).toHaveLength(2);
  });
});

describe('my runs at one event', () => {
  const url = 'https://www.parkrun.org.uk/testville/parkrunner/1001/';
  const w = load('athlete-event.html', url);
  const runs = w.PES.extractEventRuns(w.document);
  const s = w.PES.eventRunnerStats(runs);

  it('reads only the All Results table, in date order', () => {
    expect(runs).toHaveLength(7);
    expect(runs[0]).toEqual({ date: '2023-05-13', runNumber: 1, position: 200, time: 2182, ageGrade: 40.56 });
    expect(runs.at(-1).date).toBe('2025-03-01');
  });

  it('works out course PBs from the times, as parkrun marks them', () => {
    expect(s.coursePBs).toBe(4);
    expect(s.series.map((r) => r.coursePB)).toEqual([false, true, true, false, true, false, true]);
    expect(s.latestPB).toBe('2025-03-01');
  });

  it('summarises the runs and each year', () => {
    expect(s).toMatchObject({ runs: 7, first: '2023-05-13', last: '2025-03-01', medianTime: 1370 });
    expect(s.fastest).toEqual({ time: 1310, date: '2025-03-01' });
    expect(s.bestAgeGrade).toEqual({ ageGrade: 67.2, date: '2025-03-01' });
    expect(s.years).toEqual([
      { year: '2023', runs: 4, bestTime: 1344, bestAgeGrade: 65 },
      { year: '2024', runs: 2, bestTime: 1330, bestAgeGrade: 66.1 },
      { year: '2025', runs: 1, bestTime: 1310, bestAgeGrade: 67.2 },
    ]);
  });

  it('keeps a walked first run from stretching the chart axis', () => {
    expect(s.timeLimit).toBeLessThan(2182);
    expect(s.timeLimit).toBeGreaterThan(1396);
    expect(s.ageGradeLimit).toBeGreaterThan(40.56);
  });

  it('rolls a median over the last few runs', () => {
    expect(s.series[0].rollingTime).toBeNull();
    expect(s.series[2].rollingTime).toBe(1396);
    expect(s.series[4].rollingTime).toBe(1370);
    expect(s.recentRuns).toBe(5);
    expect(s.recentMedianTime).toBe(1344);
  });

  it('bins finish times by minute, leaving out the walk', () => {
    expect(s.profile[0].minute).toBe(21);
    expect(s.profile.at(-1).minute).toBe(23);
    expect(s.profile.reduce((a, b) => a + b.total, 0)).toBe(6);
    expect(s.slowOutliers).toBe(1);
  });

  it('shares numbers and the event name, never the runner', () => {
    const text = w.PES.eventRunnerText(s, 'Testville parkrun');
    expect(text).toContain('My runs at Testville parkrun');
    expect(text).toContain('7 runs since May 2023');
    expect(text).toContain('Fastest: 21:50 (1 Mar 2025)');
    expect(text).toContain('4 course PBs');
    const alt = w.PES.eventRunnerAltText(s, 'Testville parkrun', 'time');
    for (const out of [text, alt]) expect(out).not.toMatch(/Test RUNNER|A1001/i);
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
  it('defaults to page width and applies live reflow classes when a fixed size is selected', async () => {
    const w = load(null, RESULTS_URL, [...CORE, 'src/pes/share.js']);
    w.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    const card = w.PES.createCard('infographic');
    card.dataset.reflow = 'true';
    w.document.body.append(card);

    expect(w.PES.SIZES.original.label).toBe('Page width');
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
