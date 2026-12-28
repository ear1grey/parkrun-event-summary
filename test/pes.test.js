import { describe, expect, it } from 'vitest';
import { CORE, load, openPage, read, setToday } from './load.js';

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
    expect(stats.volunteers).toEqual({ count: 4, roles: 4, firstTime: 1, ranToday: 1, parkwalkers: 0 });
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
    const { w, stats } = results('results-en.html', 'https://www.parkrun.org.uk/testville-juniors/results/2026-12-13/');
    expect(Object.keys(stats.runMilestones)).toEqual(['10', '25', '50', '75', '100', '150', '200', '250', '300']);
    expect(stats.runMilestones[10]).toBe(2);
    expect(stats.runMilestones[100]).toBe(1);
    expect(stats.distanceKm).toBe(14);
    expect(w.PES.nextMilestone(24, { juniors: true })).toBe(25);
    expect(w.PES.nextMilestone(70, { juniors: true })).toBe(75);
    expect(w.PES.nextMilestone(149, { juniors: true })).toBe(150);
    expect(w.PES.nextMilestone(299, { juniors: true })).toBe(300);
  });

  it('uses junior milestones in athleteYearStats when all runs are junior parkruns', () => {
    const { PES } = load(null, RESULTS_URL);
    const runs = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-${String(1 + Math.floor(i / 2)).padStart(2, '0')}-${String(1 + (i % 2) * 7).padStart(2, '0')}`,
      event: 'Testville juniors',
      slug: 'testville-juniors',
      time: 600,
      juniors: true,
      ageGrade: null,
    }));
    expect(PES.athleteYearStats(runs, 2026).milestones).toEqual([10]);
  });
});

describe('every-100 milestones and volunteer progress', () => {
  it('steps through the new 5k run and volunteer milestones', () => {
    const { PES } = load(null, RESULTS_URL);
    expect(PES.nextMilestone(199)).toBe(200);
    expect(PES.nextMilestone(200)).toBe(250);
    expect(PES.nextMilestone(299)).toBe(300);
    expect(PES.nextMilestone(599)).toBe(600);
    expect(PES.nextMilestone(899)).toBe(900);
    expect(PES.nextMilestone(24, { volunteer: true })).toBe(25);
    expect(PES.nextMilestone(199, { volunteer: true })).toBe(200);
    expect(PES.nextMilestone(899, { volunteer: true })).toBe(900);
    expect(PES.nextMilestone(1000, { volunteer: true })).toBeNull();
  });

  it('counts new run/volunteer milestones, volunteers one away, and parkwalkers', () => {
    const { PES } = load(null, RESULTS_URL);
    const stats = PES.resultsStats({
      event: { name: 'Testville parkrun', number: '#500', date: '19/12/2026', juniors: false },
      finishers: [
        { athleteId: '1', hasName: true, position: 1, gender: 'male', ageGroup: 'VM35-39', runs: 200, vols: 0, ageGrade: 70, time: 1200, pbTime: null, firstTimer: false, newPB: false },
        { athleteId: '2', hasName: true, position: 2, gender: 'female', ageGroup: 'VW40-44', runs: 299, vols: 0, ageGrade: 65, time: 1400, pbTime: null, firstTimer: false, newPB: false },
        { athleteId: '3', hasName: true, position: 3, gender: 'male', ageGroup: 'VM50-54', runs: 700, vols: 0, ageGrade: 60, time: 1500, pbTime: null, firstTimer: false, newPB: false },
      ],
      volunteers: [
        { roles: ['Run Director'], credits: 300, ranToday: false },
        { roles: ['parkwalker'], credits: 199, ranToday: true },
        { roles: ['Marshal'], credits: 600, ranToday: false },
      ],
      volunteerCount: 3,
    });
    expect(stats.runMilestones[200]).toBe(1);
    expect(stats.runMilestones[700]).toBe(1);
    expect(stats.volunteerMilestones[300]).toBe(1);
    expect(stats.volunteerMilestones[600]).toBe(1);
    expect(stats.milestones).toMatchObject({ run: 2, volunteer: 2, total: 4, nextWeek: 1, volunteerNextWeek: 1 });
    expect(stats.volunteers.parkwalkers).toBe(1);
  });
});

describe('personal card', () => {
  const { w, data } = results('results-en.html');
  it('describes one runner by ID, without their name', () => {
    const p = w.PES.personalStats(data, '1003');
    expect(p).toMatchObject({ position: 3, genderPosition: 2, genderTotal: 3, ageGroupTotal: 1, runsToNext: 15, nextMilestone: 25, vols: 0, nextVolunteerMilestone: null, volsToNext: null });
    expect(p.pb).toEqual({ kind: 'gap', seconds: 48, pbTime: 1142 });
    expect(JSON.stringify(p)).not.toMatch(/Charlie|THREE/);
    expect(w.PES.personalStats(data, '1005')).toMatchObject({ vols: 40, nextVolunteerMilestone: 50, volsToNext: 10 });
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
    expect(text).toContain('One away from a milestone: 1 parkrunner – see you next week!');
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

describe('distances in the copied summaries', () => {
  it('compares the total with something known, at 5 km or 2 km each', () => {
    const { PES } = load(null, 'https://www.parkrun.org.uk/testville/results/eventhistory/');
    const events = [{ number: 1, date: '2026-01-03', finishers: 400, volunteers: 20 }];
    const text = (juniors) => PES.historyText(PES.historyStats({ name: 'T', juniors, events }, 2026));
    expect(text(false)).toContain('Together that’s 2,000 km, or 10 laps of the M25.');
    expect(text(true)).toContain('Together that’s 800 km, or 4 laps of the M25.');
    const runs = Array.from({ length: 40 }, (_, i) => ({ date: `2026-0${1 + (i % 9)}-0${1 + (i % 7)}`, event: 'T', slug: 't', time: 1500, juniors: false, ageGrade: null }));
    expect(PES.yearText(PES.athleteYearStats(runs, 2026))).toContain('200 km, or more than a lap of the M25.');
  });
});

describe('record weeks in the event history bars', () => {
  const crowds = { 1: 200, 2: 150, 10: 210, 11: 215, 60: 190, 70: 300, 120: 299 };
  const url = 'https://www.parkrun.org.uk/testville/results/eventhistory/';
  const openHistory = () => openPage('eventhistory.html', url, {
    before(w) {
      const row = w.document.querySelector('tr[data-parkrun]');
      const rows = Array.from({ length: 150 }, (_, i) => {
        const next = row.cloneNode(true);
        const date = new Date(Date.parse('2024-01-06') + i * 7 * 86400000).toISOString().slice(0, 10);
        Object.assign(next.dataset, { parkrun: i + 1, date, finishers: crowds[i + 1] ?? 100 });
        return next;
      });
      row.parentElement.replaceChildren(...rows);
      setToday(w, 2026, 11, 20);
    },
  });
  const bars = (w) => [w.document.querySelector('#pes-history-chart').chart.config.data.datasets[0].backgroundColor].flat();
  const chooseYear = (w, value) => {
    const select = [...w.document.querySelectorAll('#pes-history ~ .pes-toolbar select')].find((s) => s.querySelector(`[value="${value}"]`));
    select.value = value;
    select.dispatchEvent(new w.Event('change'));
  };

  it('picks out each week that broke the record, but not the first event', async () => {
    const w = await openHistory();
    const { highlight } = w.PES.charts.COLOURS;
    const lit = () => bars(w).flatMap((c, i) => (c === highlight ? [i] : []));

    expect(lit()).toEqual([]); // 2026 has a 299, one short of the record
    chooseYear(w, '2025');
    expect(lit()).toEqual([17]); // event 70 is the 18th of 2025
    chooseYear(w, '2024');
    expect(lit()).toEqual([9, 10]);
    chooseYear(w, 'all');
    expect(bars(w)).not.toContain(highlight); // those bars are averages
  });

  it('says so in words too', async () => {
    const w = await openHistory();
    chooseYear(w, '2025');
    const card = w.document.querySelector('#pes-history');
    expect(card.textContent).toContain('new record highlighted');
    const figure = card.querySelector('#pes-history-chart');
    expect(figure.querySelector('canvas').getAttribute('aria-label')).toContain('Record: 300 at #70.');
    expect(figure.numbers.rows.filter((r) => /record/.test(r[1]))).toEqual([['#70', '300, a new record']]);
    const history = w.PES.extractEventHistory(w.document, url);
    expect(w.PES.historyAltText(w.PES.historyStats(history, 2024))).toContain('It highlights 2 new attendance records.');
    expect(w.PES.historyAltText(w.PES.historyStats(history, 2025))).toContain('It highlights 1 new attendance record.');
    expect(w.PES.historyAltText(w.PES.historyStats(history, 2026))).not.toContain('highlights');
    expect(w.PES.historyAltText(w.PES.historyStats(history, null))).not.toContain('highlights');
    chooseYear(w, '2024');
    expect(card.querySelector('canvas').getAttribute('aria-label')).toContain('New record: 215 at #11.');
    chooseYear(w, '2026');
    expect(card.textContent).not.toContain('highlighted');
  });
});

describe('how a parkrun is spoken of', () => {
  it('is "our" or "the", never "its"', () => {
    const url = 'https://www.parkrun.org.uk/testville/results/eventhistory/';
    const { PES, document } = load('eventhistory.html', url);
    const history = PES.extractEventHistory(document, url);
    for (const year of [2025, 2026, null]) {
      const h = PES.historyStats(history, year);
      expect(`${PES.historyText(h)} ${PES.historyAltText(h)}`).not.toMatch(/\bits\b/i);
    }
    const settings = (read('src/settings/settings.html') + read('src/settings/settings.js')).replace(/^\s*\/\/.*$/gm, '');
    expect(settings).not.toMatch(/\bits (name|address|results)\b/i);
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
