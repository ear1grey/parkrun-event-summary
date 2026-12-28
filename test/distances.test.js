// Distances people know. Every claim is rounded down, so none is ever too big.
import { describe, expect, it } from 'vitest';
import { load, read } from './load.js';

const { PES } = load(null, 'https://www.parkrun.org.uk/testville/results/');
const say = (km, site = 'org.uk') => PES.distanceWords(km, `www.parkrun.${site}`);

describe('distances people know', () => {
  it.each([
    ['a week at Lakeside', 1735, 'org.uk', '9 laps of the M25'],
    ['its year', 102475, 'org.uk', '40 laps of Great Britain'],
    ['its whole history', 649125, 'org.uk', 'to the Moon and over halfway back'],
    ['a runner\'s year', 235, 'org.uk', 'more than a lap of the M25'],
    ['too short for the M25', 150, 'org.uk', '3 marathons'],
    ['Ireland', 1735, 'ie', '9 laps of the Ring of Kerry'],
    ['the Netherlands', 235, 'co.nl', 'more than an Elfstedentocht'],
    ['Finland', 1500, 'fi', 'more than a trip from Helsinki to Utsjoki'],
    ['Australia', 30000, 'com.au', '2 laps of Australia'],
  ])('%s: %i km on parkrun.%s is %s', (_, km, site, words) => {
    expect(say(km, site)).toBe(words);
  });

  it('changes at the threshold, never before it', () => {
    expect(say(187.9)).not.toContain('M25');
    expect(say(188)).toBe('more than a lap of the M25');
    expect(say(375.9)).toBe('more than a lap of the M25');
    expect(say(376)).toBe('2 laps of the M25');
    expect(say(384399)).toBe('9 times round the world');
    expect(say(384400)).toBe('all the way to the Moon');
    expect(say(768800)).toBe('to the Moon and back');
    expect(say(384400 * 4)).toBe('to the Moon and back twice');
    expect(say(384400 * 19)).toBe('to the Moon and back 9 times');
  });

  it('keeps counts small enough to picture', () => {
    for (const host of PES.PARKRUN_HOSTS) {
      for (let km = 100; km < 5000000; km *= 1.13) {
        const count = Number(/^[\d,]+/.exec(PES.distanceWords(km, `www.${host}`))?.[0].replace(/,/g, '') ?? 0);
        expect(count, `${km} km on ${host}`).toBeLessThan(100);
      }
    }
  });

  it('works on every parkrun site, and says nothing about a short distance', () => {
    const sites = new Set([...read('manifest.json').matchAll(/parkrun\.([a-z.]+)\//g)].map((m) => m[1]));
    expect(sites.size).toBeGreaterThan(20);
    for (const site of sites) expect(say(2000, site), site).toMatch(/\w/);
    expect(say(20)).toBeNull();
  });

  it('uses the site the page is on', () => {
    const au = load(null, 'https://www.parkrun.com.au/testville/results/').PES;
    expect(au.distanceWords(1735)).toBe('7 lengths of the Great Ocean Road');
    expect(PES.distanceWords(1735)).toBe('9 laps of the M25');
  });
});
