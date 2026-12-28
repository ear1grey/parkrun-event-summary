// Shared namespace and small helpers. Loaded first; every other file adds to
// globalThis.PES. Plain script (not a module) so it runs as a content script
// and can be evaluated inside jsdom for tests.
//
// Ground rule for everything under PES: work only on the page the user already
// has open. Nothing is fetched and nothing leaves the browser except an image
// or text the user explicitly copies -- and that output never contains names.
(function (global) {
  'use strict';

  const PES = global.PES || {};

  // Which kind of parkrun page this is, or null if we have nothing for it.
  PES.pageType = function pageType(url) {
    if (typeof url !== 'string') return null;
    const path = url.replace(/^[a-z]+:\/\/[^/]+/i, '').split(/[?#]/)[0];
    if (/\/parkrunner\/\d+\/all\/?$/.test(path)) return 'athlete';
    if (/^\/[^/]+\/parkrunner\/\d+\/?$/.test(path)) return 'athleteEvent';
    if (/\/results\/eventhistory\/?$/.test(path)) return 'eventhistory';
    if (/^\/[^/]+\/groups\/\d+\/?$/.test(path)) return 'group';
    if (global.parkrunResultsPage?.isParkrunEventResultsPage(url)) return 'results';
    return null;
  };

  // Settings kept in storage.local. Shared with the settings page.
  PES.ME_KEY = 'pes-my-parkrunner-id';
  PES.HOME_KEY = 'pes-home-parkrun';
  PES.CLUB_KEY = 'pes-my-club';

  PES.PARKRUN_HOSTS = ['parkrun.ca', 'parkrun.co.at', 'parkrun.co.nl', 'parkrun.co.nz', 'parkrun.co.za',
    'parkrun.com.au', 'parkrun.com.de', 'parkrun.dk', 'parkrun.fi', 'parkrun.fr', 'parkrun.ie', 'parkrun.it',
    'parkrun.jp', 'parkrun.lt', 'parkrun.my', 'parkrun.no', 'parkrun.org.uk', 'parkrun.pl', 'parkrun.ru',
    'parkrun.se', 'parkrun.sg', 'parkrun.us'];
  const NOT_EVENTS = ['results', 'parkrunner', 'about', 'news', 'groups', 'special-events', 'volunteer',
    'events', 'cancellations', 'blog', 'wp-content', 'search', 'faqs', 'challenges'];

  // A parkrun event's own address -> { host, slug }, or null. Accepts anything
  // from "parkrun.org.uk/lakeside" to a full results-page URL.
  PES.parseEventUrl = function parseEventUrl(input) {
    const raw = String(input ?? '').trim();
    if (!raw) return null;
    let url;
    try {
      url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (!PES.PARKRUN_HOSTS.includes(host)) return null;
    const slug = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
    if (!slug || NOT_EVENTS.includes(slug) || !/^[a-z0-9-]+$/.test(slug)) return null;
    return { host: `www.${host}`, slug };
  };

  // What someone types for their home parkrun. With a slash or a dot inside it,
  // it's an address; otherwise it's a name, taken to be in the UK.
  PES.parseHome = function parseHome(input) {
    const raw = String(input ?? '').trim().replace(/^\/+|\/+$/g, '');
    if (/\/|\.\S/.test(raw)) return PES.parseEventUrl(raw);
    const slug = raw.toLowerCase()
      .replace(/\s*\bparkrun$/, '')
      .replace(/\s+juniors?$/, '-juniors')
      .replace(/[\s.'\u2019]/g, '');
    return slug ? PES.parseEventUrl(`parkrun.org.uk/${slug}`) : null;
  };

  // A club's number from a club link ("/groups/2793", "?clubNum=2793") or a bare number.
  PES.parseClubNumber = function parseClubNumber(input) {
    const raw = String(input ?? '').trim();
    const m = raw.match(/(?:\/groups\/|clubNum=)(\d+)/i) || raw.match(/^(\d+)$/);
    return m ? Number(m[1]) : null;
  };

  // Which parkrun site this is, such as "www.parkrun.org.uk".
  PES.siteHost = () => global.location?.hostname ?? '';

  PES.isJuniorsUrl = function isJuniorsUrl(url) {
    return /-juniors\//.test(String(url));
  };

  // "17:45", "1:02:03", "00:16:16" -> seconds. Returns null if unparseable.
  PES.parseTime = function parseTime(text) {
    const match = String(text ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (!match) return null;
    const [, a, b, c] = match;
    return c === undefined
      ? Number(a) * 60 + Number(b)
      : Number(a) * 3600 + Number(b) * 60 + Number(c);
  };

  // The event history page encodes times as digits only: "1745" or "10203".
  PES.parseCompactTime = function parseCompactTime(digits) {
    const s = String(digits ?? '').replace(/\D/g, '');
    if (!s) return null;
    const padded = s.padStart(6, '0');
    return Number(padded.slice(0, 2)) * 3600 + Number(padded.slice(2, 4)) * 60 + Number(padded.slice(4, 6));
  };

  PES.formatTime = function formatTime(seconds) {
    if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '';
    const s = Math.round(seconds);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };

  // The year a card opens on: `usual`, except that through January it is last
  // year, if there is one to show. That's the year people are looking back on,
  // and the new one holds little or nothing yet.
  PES.openingYear = function openingYear(years, usual, now = new Date()) {
    const lastYear = String(now.getFullYear() - 1);
    return now.getMonth() === 0 && years.includes(lastYear) ? lastYear : usual;
  };

  PES.median = function median(values) {
    if (values.length === 0) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };

  PES.toInt = function toInt(value) {
    const n = parseInt(String(value ?? '').replace(/[^\d]/g, ''), 10);
    return Number.isNaN(n) ? null : n;
  };

  // Run milestones (parkrun's official clubs) and the junior wristbands.
  PES.RUN_MILESTONES = [10, 25, 50, 100, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000];
  PES.JUNIOR_MILESTONES = [10, 25, 50, 75, 100, 150, 200, 250, 300];
  PES.VOLUNTEER_MILESTONES = [25, 50, 100, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000];

  // The next milestone above `count`, or null beyond the last one.
  // The 10 club is for under-18s only, so adults skip it.
  PES.nextMilestone = function nextMilestone(count, { juniors = false, junior = false, volunteer = false } = {}) {
    const list = volunteer
      ? PES.VOLUNTEER_MILESTONES
      : juniors
        ? PES.JUNIOR_MILESTONES
        : PES.RUN_MILESTONES.filter((m) => m !== 10 || junior);
    return list.find((m) => m > count) ?? null;
  };

  global.PES = PES;
})(typeof globalThis !== 'undefined' ? globalThis : self);
