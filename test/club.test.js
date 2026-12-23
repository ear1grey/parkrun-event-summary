import { describe, expect, it } from 'vitest';
import { load } from './load.js';

// Not a consolidatedclub path, so club.js loads without drawing the card.
const URL = 'https://www.parkrun.com/test/';
const SCRIPTS = ['src/pes/core.js', 'src/pes/stats.js', 'src/club.js'];

function club(homeSlug = null) {
  const w = load('consolidatedclub.html', URL, SCRIPTS);
  const report = w.PES.extractClubReport(w.document);
  return { w, report, stats: w.PES.clubStats(report, { homeSlug }) };
}

describe('extractClubReport', () => {
  const { report } = club();

  it('reads the club, date and membership from the intro', () => {
    expect(report.club).toBe('Testville Harriers');
    expect(report.date).toBe('2026-12-12');
    expect(report.members).toBe(120);
    expect(report.tookPart).toBe(13);
  });

  it('groups members by parkrun and drops other clubs\' first finishers', () => {
    expect(report.events.map((e) => [e.name, e.finishers.length])).toEqual([
      ['Testville parkrun', 6],
      ['Otherplace parkrun', 3],
      ['Hilltop parkrun', 1],
      ['Lakeside parkrun', 2],
    ]);
    expect(report.events[1].finishers.some((f) => f.time === 16 * 60 + 2)).toBe(false);
  });

  it('keeps where each parkrun is, from its results link', () => {
    expect(report.events[2]).toMatchObject({ host: 'parkrun.com.au', slug: 'hilltop', number: 12, total: 95 });
  });

  it('keeps no names', () => {
    expect(JSON.stringify(report)).not.toMatch(/Runner [A-Z]/);
  });

  it('returns null on other pages', () => {
    const w = load('results-en.html', URL, SCRIPTS);
    expect(w.PES.extractClubReport(w.document)).toBeNull();
  });
});

describe('clubStats', () => {
  it('counts members, parkruns, first finishers and times', () => {
    const { stats } = club();
    expect(stats).toMatchObject({ club: 'Testville Harriers', prettyDate: '12 Dec 2026', finishers: 12, parkruns: 4, firstHome: 2 });
    expect(stats.times.fastest).toBe(18 * 60 + 5);
    expect(stats.times.slowest).toBe(52 * 60 + 40);
    expect(stats.events.map((e) => [e.name, e.count])).toEqual([
      ['Testville', 6], ['Otherplace', 3], ['Lakeside', 2], ['Hilltop', 1],
    ]);
  });

  it('builds a per-minute times profile with no gender split', () => {
    const { stats } = club();
    const { profile, peak } = stats.times;
    expect(profile.reduce((sum, b) => sum + b.total, 0)).toBe(12);
    expect(profile[0].minute).toBe(18);
    expect(profile.at(-1).minute).toBe(52);
    expect(profile.every((b) => b.male === 0 && b.female === 0)).toBe(true);
    expect(peak.total).toBe(1);
  });

  it('marks the reader\'s home parkrun', () => {
    const { stats } = club('lakeside');
    expect(stats.events.filter((e) => e.home).map((e) => e.name)).toEqual(['Lakeside']);
  });

  it('writes a summary and alt text without names', () => {
    const { w, stats } = club();
    const textOut = w.PES.clubText(stats);
    expect(textOut).toContain('12 members ran at 4 parkruns.');
    expect(textOut).toContain('Testville (6), Otherplace (3), Lakeside (2), Hilltop (1)');
    expect(textOut).toContain('2 first finishers');
    const alt = w.PES.clubAltText(stats);
    expect(alt).toContain('Testville Harriers on 12 Dec 2026');
    expect(`${textOut} ${alt}`).not.toMatch(/Runner [A-Z]/);
  });
});

describe('settings helpers', () => {
  const { PES } = load(null, URL, ['src/pes/core.js']);

  it.each([
    ['parkrun.org.uk/portsmouthlakeside', { host: 'www.parkrun.org.uk', slug: 'portsmouthlakeside' }],
    ['https://www.parkrun.org.uk/portsmouthlakeside/results/latestresults/', { host: 'www.parkrun.org.uk', slug: 'portsmouthlakeside' }],
    ['https://www.parkrun.com.au/Hilltop-juniors/', { host: 'www.parkrun.com.au', slug: 'hilltop-juniors' }],
    ['https://www.parkrun.org.uk/parkrunner/1234/all/', null],
    ['https://www.parkrun.org.uk/', null],
    ['https://example.com/lakeside/', null],
    ['not a url', null],
  ])('parseEventUrl(%s)', (input, expected) => {
    expect(PES.parseEventUrl(input)).toEqual(expected);
  });

  const uk = (slug) => ({ host: 'www.parkrun.org.uk', slug });
  it.each([
    ['portsmouthlakeside', uk('portsmouthlakeside')],
    [' Portsmouth Lakeside ', uk('portsmouthlakeside')],
    ['Portsmouth Lakeside parkrun', uk('portsmouthlakeside')],
    ['/portsmouthlakeside/', uk('portsmouthlakeside')],
    ["Queen's Park", uk('queenspark')],
    ['St. Testville', uk('sttestville')],
    ['Testville juniors', uk('testville-juniors')],
    ['Testville junior parkrun', uk('testville-juniors')],
    ['Testville Juniors parkrun', uk('testville-juniors')],
    ['testville-juniors', uk('testville-juniors')],
    ['parkrun.ie/testville', { host: 'www.parkrun.ie', slug: 'testville' }],
    ['https://www.parkrun.com.au/testville/results/latestresults/', { host: 'www.parkrun.com.au', slug: 'testville' }],
    ['parkrun.org.uk', null],
    ['parkrun.org.uk/', null],
    ['example.com/testville', null],
    ['testville/results', null],
    ['results', null],
    ['parkrun', null],
    ['', null],
  ])('parseHome(%s)', (input, expected) => {
    expect(PES.parseHome(input)).toEqual(expected);
  });

  it('never takes a bare word for a page address', () => {
    expect(PES.parseEventUrl('testville')).toBeNull();
  });

  it.each([
    ['https://www.parkrun.org.uk/portsmouthlakeside/groups/2793', 2793],
    ['https://www.parkrun.com/results/consolidatedclub/?clubNum=2793', 2793],
    ['2793', 2793],
    ['Portsmouth Joggers', null],
  ])('parseClubNumber(%s)', (input, expected) => {
    expect(PES.parseClubNumber(input)).toBe(expected);
  });
});
