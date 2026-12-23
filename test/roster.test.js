import { describe, expect, it } from 'vitest';
import { load } from './load.js';

const URL = 'https://www.parkrun.org.uk/testville/futureroster/';
const SCRIPTS = ['src/pes/core.js', 'src/pes/share.js', 'src/roster.js'];

describe('future roster', () => {
  const w = load('futureroster.html', URL, SCRIPTS);
  const roster = w.scrapeRoster();

  it('marks core roles and cancelled weeks', () => {
    expect(roster.dates).toHaveLength(3);
    expect(roster.cancelled).toEqual([false, true, false]);
    expect(roster.roles[0]).toMatchObject({ role: 'Run Director', core: true });
    expect(roster.roles.every((r) => r.names[1] === '')).toBe(true);
  });

  it('counts unfilled slots per role, core roles first', () => {
    expect(w.stillNeeded(roster, 0)).toEqual([
      { role: 'Timekeeper', core: true, needed: 1 },
      { role: 'Marshal', core: false, needed: 2 },
    ]);
    expect(w.stillNeeded(roster, 2)[0]).toEqual({ role: 'Run Director', core: true, needed: 1 });
  });

  it('writes a shareable message with no names in it', () => {
    const text = w.stillNeededText('Testville parkrun', '19 December 2026', w.stillNeeded(roster, 0), URL);
    expect(text).toContain('• Marshal ×2');
    expect(text).toContain(URL);
    expect(text).not.toMatch(/LOVELACE|Ada|NEILL|JONES/);
  });

  it('adds the banner', () => {
    expect(w.document.querySelector('#pr-banner')).not.toBeNull();
  });
});
