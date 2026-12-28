import { describe, expect, it } from 'vitest';
import { load } from './load.js';

const URL = 'https://www.parkrun.org.uk/testville/groups/1234/';
const SCRIPTS = ['src/lib/results-page.js', 'src/pes/core.js', 'src/group.js'];

function group(opts) {
  const w = load('groups.html', URL, SCRIPTS);
  const g = w.PES.extractGroup(w.document);
  return { w, g, stats: w.PES.groupStats(g, opts) };
}

describe('club page at one parkrun', () => {
  it('is recognised by its address', () => {
    const { PES } = load(null, URL, SCRIPTS);
    expect(PES.pageType(URL)).toBe('group');
    expect(PES.pageType('https://www.parkrun.org.uk/testville/groups/1234')).toBe('group');
    expect(PES.pageType('https://www.parkrun.org.uk/testville/groups/')).toBeNull();
  });

  it('reads the club, the event and two numbers per member, and no names', () => {
    const { g } = group();
    expect(g.club).toBe('Testville Harriers');
    expect(g.event).toBe('Testville parkrun');
    expect(g.members).toHaveLength(12);
    expect(g.members[0]).toEqual({ here: 1, total: 3 });
    expect(JSON.stringify(g)).not.toMatch(/Runner [A-Z]/);
  });

  it('adds up members, parkruns and regulars', () => {
    const { stats } = group();
    expect(stats).toMatchObject({ club: 'Testville Harriers', event: 'Testville', members: 12, here: 403, anywhere: 2211, regulars: 4, once: 2, fiftyPlus: 3 });
    expect(Math.round(stats.share * 100)).toBe(18);
  });

  it('buckets how often members run here', () => {
    const { stats } = group();
    expect(stats.howOften.map((b) => b.count)).toEqual([2, 1, 1, 2, 3, 2, 1, 0]);
  });

  it('puts each member under their highest milestone club', () => {
    const { stats } = group();
    expect(stats.clubs).toEqual({
      25: 2, 50: 2, 100: 2, 200: 0, 250: 1, 300: 0, 400: 0, 500: 1, 600: 0, 700: 0, 800: 0, 900: 0, 1000: 1,
    });
    expect(stats.inClubs).toBe(9);
  });

  it('buckets members into the new every-100 milestone clubs', () => {
    const { w } = group();
    const s = w.PES.groupStats({
      club: 'Harriers',
      event: 'Testville parkrun',
      members: [
        { here: 10, total: 220 },
        { here: 15, total: 350 },
        { here: 20, total: 750 },
      ],
    });
    expect(s.clubs[200]).toBe(1);
    expect(s.clubs[300]).toBe(1);
    expect(s.clubs[700]).toBe(1);
    expect(s.inClubs).toBe(3);
  });

  it('skips adult milestone clubs at junior events', () => {
    const { stats } = group({ juniors: true });
    expect(stats.inClubs).toBe(0);
  });

  it('writes a summary and alt text without names', () => {
    const { w, stats } = group();
    const out = `${w.PES.groupText(stats)}\n${w.PES.groupAltText(stats)}`;
    expect(out).toContain('12 members have run here, 403 times between them');
    expect(out).toContain('4 regulars');
    expect(out).toContain('1 in the 1000 club');
    expect(out).not.toMatch(/Runner [A-Z]/);
  });
});
