// Distances people know, so a big number of kilometres means something: a week
// at one parkrun might be "9 laps of the M25". The country comes from the site's
// address. Counts are always rounded down, so nothing here claims too much.
//
// `local`: lengths from each route's English Wikipedia page, read 25 December
// 2026. Where a page gave more than one, this is the longest.
//
// `lap`: right round the outside of the country. A coastline has no one length
// (two respected sources give Finland 1,250 km and 31,119 km), so this is the
// shortest line that encloses it: a spherical convex hull of Natural Earth's
// public-domain 1:50m map, rounded up. Mainland and near islands only; Ireland
// is the whole island, the USA is the lower 48 states. Australia has a lap of
// its own, Highway 1.
(function (global) {
  'use strict';

  const PES = global.PES;

  const lap = (place, km) => ({ one: `a lap of ${place}`, many: `laps of ${place}`, km });
  const COUNTRIES = {
    'parkrun.org.uk': { local: lap('the M25', 188), lap: lap('Great Britain', 2500) },
    'parkrun.ie': { local: lap('the Ring of Kerry', 179), lap: lap('Ireland', 1250) },
    'parkrun.com.au': {
      local: { one: 'a length of the Great Ocean Road', many: 'lengths of the Great Ocean Road', km: 240 },
      lap: lap('Australia', 14500),
    },
    'parkrun.co.nz': { local: lap('Lake Taupō', 160), lap: lap('New Zealand', 3650) },
    'parkrun.co.za': { local: { one: 'a Comrades Marathon', many: 'Comrades Marathons', km: 90 }, lap: lap('South Africa', 4750) },
    'parkrun.us': {
      local: { one: 'a length of the Grand Canyon', many: 'lengths of the Grand Canyon', km: 446 },
      lap: lap('the USA', 12800),
    },
    'parkrun.ca': { local: lap('the Cabot Trail', 298), lap: lap('Canada', 14900) },
    'parkrun.com.de': { local: lap('the Berliner Ring', 196), lap: lap('Germany', 2500) },
    'parkrun.co.nl': { local: { one: 'an Elfstedentocht', many: 'Elfstedentochten', km: 200 }, lap: lap('the Netherlands', 950) },
    'parkrun.se': { local: lap('Lake Vättern', 315), lap: lap('Sweden', 3500) },
    'parkrun.fr': { local: lap('the Paris Périphérique', 35.04), lap: lap('France', 3500) },
    'parkrun.it': { local: lap('Rome’s ring road', 68.2), lap: lap('Italy', 3350) },
    'parkrun.jp': { local: lap('the Yamanote Line', 34.5), lap: lap('Japan', 4800) },
    'parkrun.co.at': { local: lap('Vienna’s Ringstrasse', 5.3), lap: lap('Austria', 1400) },
    'parkrun.pl': { local: { one: 'a length of the Vistula', many: 'lengths of the Vistula', km: 1047 }, lap: lap('Poland', 2250) },
    'parkrun.fi': {
      local: { one: 'a trip from Helsinki to Utsjoki', many: 'trips from Helsinki to Utsjoki', km: 1295 },
      lap: lap('Finland', 2850),
    },
    'parkrun.lt': {
      local: { one: 'a trip from Vilnius to Klaipėda', many: 'trips from Vilnius to Klaipėda', km: 311.4 },
      lap: lap('Lithuania', 1050),
    },
    'parkrun.my': {
      local: { one: 'a length of Federal Route 1', many: 'lengths of Federal Route 1', km: 866 },
      lap: lap('Malaysia', 4950),
    },
    // Lindesnes to Nordkapp, the ends of the mainland, by the ski route.
    'parkrun.no': { local: { one: 'a length of Norway', many: 'lengths of Norway', km: 2533 }, lap: lap('Norway', 4000) },
    'parkrun.dk': { local: { one: 'a crossing of the Great Belt', many: 'crossings of the Great Belt', km: 18 }, lap: lap('Denmark', 1250) },
    'parkrun.sg': { lap: lap('Singapore', 100) },
  };

  const MOON = 384400; // average, from NASA
  const WORLD = 40075; // round the equator
  const MARATHON = 42.195;

  function moonWords(km) {
    const trips = km / MOON;
    if (trips < 1.1) return 'all the way to the Moon';
    if (trips < 1.5) return 'to the Moon and on the way back';
    if (trips < 2) return 'to the Moon and over halfway back';
    const returns = Math.floor(trips / 2);
    return `to the Moon and back${returns === 1 ? '' : returns === 2 ? ' twice' : ` ${returns.toLocaleString('en-GB')} times`}`;
  }

  // Up to 99 of something can be pictured; hundreds can't.
  function countOf(thing, km, least) {
    const count = thing ? Math.floor(km / thing.km) : 0;
    if (count < least || count > 99) return null;
    return count === 1 ? `more than ${thing.one}` : `${count} ${thing.many}`;
  }

  // "9 laps of the M25", or null if the distance is too short to compare.
  PES.distanceWords = function distanceWords(km, host = PES.siteHost()) {
    if (km >= MOON) return moonWords(km);
    const country = COUNTRIES[String(host).replace(/^www\./, '')];
    const near = countOf(country?.lap, km, 2) ?? countOf(country?.local, km, 1);
    if (near) return near;
    if (km >= WORLD) {
      const times = Math.floor(km / WORLD);
      return `${times === 1 ? 'once' : times === 2 ? 'twice' : `${times} times`} round the world`;
    }
    return countOf({ many: 'marathons', km: MARATHON }, km, 2);
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
