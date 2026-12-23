// "Where we ran": a card for parkrun's consolidated club report
// (www.parkrun.com/results/consolidatedclub/?clubNum=N). That page lists, for
// one Saturday, every member of a club who ran, grouped by parkrun. The card
// keeps only parkrun names, counts and times; runners' names are never read.
//
// Only runs if the user has switched club pages on in the extension's settings
// (an optional permission), because parkrun.com is not one of the country sites
// the extension otherwise works on.
(function (global) {
  'use strict';

  const PES = global.PES;
  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');
  const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

  function text(node) {
    return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  // "2026-12-12" -> "12 Dec 2026"
  function prettyDate(iso) {
    const m = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso ?? '';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`;
  }

  // The parkrun a "View full results" link points at.
  function eventFromLink(href) {
    const m = String(href ?? '').match(/^https?:\/\/(?:www\.)?([^/]+)\/([^/]+)\/results\/(\d+)/);
    return m ? { host: m[1], slug: m[2], number: Number(m[3]) } : { host: null, slug: null, number: null };
  }

  // Page -> plain data. Rows from other clubs (parkrun includes the first man
  // and woman home "regardless of club") are dropped; only times and finishing
  // positions are kept for members.
  PES.extractClubReport = function extractClubReport(doc) {
    const intro = [...doc.querySelectorAll('h1')].find((h) => /Consolidated club report/i.test(h.textContent));
    if (!intro) return null;
    const para = text(intro.nextElementSibling);
    const head = para.match(/members of (.+?) who participated at a parkrun on (\d{4}-\d{2}-\d{2})\.\s*Of a total ([\d,]+) members?, ([\d,]+) took part/i);
    if (!head) return null;
    const club = head[1].trim();
    const sameClub = (name) => name.trim().toLowerCase() === club.toLowerCase();

    const events = [];
    for (const table of doc.querySelectorAll('table.sortable')) {
      let heading = table.previousElementSibling;
      let resultsLink = null;
      while (heading && heading.tagName !== 'H2') {
        resultsLink = resultsLink || heading.querySelector?.('a[href*="/results/"]');
        heading = heading.previousElementSibling;
      }
      if (!heading) continue;
      const totalMatch = text(heading.nextElementSibling).match(/total of ([\d,]+)/i);
      const where = eventFromLink(resultsLink?.getAttribute('href'));

      const finishers = [];
      for (const row of [...table.rows].slice(1)) {
        const cells = row.cells;
        if (cells.length < 5 || !sameClub(text(cells[3]))) continue;
        finishers.push({
          position: PES.toInt(text(cells[0])),
          genderPosition: PES.toInt(text(cells[1])),
          time: PES.parseTime(text(cells[4])),
        });
      }
      if (!finishers.length) continue;
      events.push({
        name: text(heading),
        ...where,
        url: resultsLink?.getAttribute('href') ?? null,
        total: totalMatch ? PES.toInt(totalMatch[1]) : null,
        finishers,
      });
    }

    return {
      club,
      date: head[2],
      members: PES.toInt(head[3]),
      tookPart: PES.toInt(head[4]),
      events,
    };
  };

  PES.clubStats = function clubStats(report, { homeSlug = null } = {}) {
    const all = report.events.flatMap((e) => e.finishers);
    const events = report.events
      .map((e) => ({
        name: e.name.replace(/\s+parkrun$/i, ''),
        fullName: e.name,
        slug: e.slug,
        count: e.finishers.length,
        total: e.total,
        home: Boolean(homeSlug && e.slug === homeSlug),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    return {
      club: report.club,
      date: report.date,
      prettyDate: prettyDate(report.date),
      members: report.members,
      finishers: all.length,
      parkruns: events.length,
      firstHome: all.filter((f) => f.genderPosition === 1).length,
      times: PES.timesSummary(all),
      events,
      top: events[0] ?? null,
    };
  };

  PES.clubText = function clubText(s) {
    const lines = [`${s.club} – where we ran, ${s.prettyDate}`];
    lines.push(`${plural(s.finishers, 'member')} ran at ${plural(s.parkruns, 'parkrun')}.`);
    const listed = s.events.slice(0, 6).map((e) => `${e.name} (${n(e.count)})`);
    if (listed.length) lines.push(`${s.events.length > 6 ? 'Most at' : 'At'} ${listed.join(', ')}${s.events.length > 6 ? ` and ${plural(s.events.length - 6, 'other')}` : ''}.`);
    if (s.firstHome) lines.push(`${plural(s.firstHome, 'first finisher')} for their gender.`);
    if (s.times.median !== null) lines.push(`Times from ${PES.formatTime(s.times.fastest)} to ${PES.formatTime(s.times.slowest)}, with a median of ${PES.formatTime(s.times.median)}.`);
    return lines.join('\n');
  };

  PES.clubAltText = function clubAltText(s) {
    const where = s.events.map((e) => `${e.name} ${n(e.count)}`).join(', ');
    return `Summary card for ${s.club} on ${s.prettyDate}: ${plural(s.finishers, 'member')} ran at ${plural(s.parkruns, 'parkrun')}. Members per parkrun: ${where}.` +
      (s.times.median !== null ? ` Median time ${PES.formatTime(s.times.median)}, fastest ${PES.formatTime(s.times.fastest)}.` : '');
  };

  function whereList(s) {
    const list = PES.ui.el('ol', 'pes-where-list');
    list.setAttribute('role', 'list'); // Safari drops list semantics with list-style: none
    const max = s.events[0]?.count || 1;
    for (const e of s.events) {
      const li = PES.ui.el('li', `pes-where-row${e.home ? ' pes-where-home' : ''}`);
      const name = PES.ui.el('span', 'pes-where-name', e.name);
      if (e.home) name.append(PES.ui.el('span', 'pes-where-tag', 'home'));
      const track = PES.ui.el('span', 'pes-where-track');
      const bar = PES.ui.el('span', 'pes-where-bar');
      bar.style.width = `${Math.max(4, Math.round((e.count / max) * 100))}%`;
      track.append(bar);
      li.append(name, track, PES.ui.el('span', 'pes-where-count', n(e.count)));
      list.append(li);
    }
    return list;
  }

  function build(card, s) {
    card.replaceChildren();
    card.append(PES.ui.banner(s.club, { badge: 'Where we ran', meta: s.prettyDate }));

    const kpi = PES.ui.el('section', 'pes-band pes-band-kpi');
    kpi.append(
      PES.ui.kpiTile({
        label: 'Members ran',
        value: n(s.finishers),
        sub: s.members ? `of ${n(s.members)} members` : null,
      }),
      PES.ui.kpiTile({
        label: 'parkruns',
        value: n(s.parkruns),
        sub: s.top ? `Most at ${s.top.name} (${n(s.top.count)})` : null,
      }),
      PES.ui.kpiTile({
        label: 'Median time',
        value: s.times.median === null ? '–' : PES.formatTime(s.times.median),
        sub: s.times.fastest === null ? null : `Fastest ${PES.formatTime(s.times.fastest)}`,
      }),
      PES.ui.kpiTile({
        label: 'First home',
        value: n(s.firstHome),
        sub: s.firstHome === 1 ? 'first finisher for their gender' : 'first finishers for their gender',
      }),
    );
    card.append(kpi);

    const band = PES.ui.el('section', 'pes-band');
    const panel = PES.ui.chartPanel({ title: 'Where we ran', sub: 'Members at each parkrun', className: 'pes-panel-where' });
    panel.append(whereList(s));
    band.append(panel);
    card.append(band);

    if (s.times.profile.length > 1) {
      const timesBand = PES.ui.el('section', 'pes-band');
      const timesPanel = PES.ui.chartPanel({
        title: 'Finish times',
        sub: 'Members per minute',
        stats: [
          { label: 'First', value: PES.formatTime(s.times.fastest) },
          { label: 'Median', value: PES.formatTime(s.times.median), accent: true },
          { label: 'Tail', value: PES.formatTime(s.times.slowest) },
        ],
      });
      PES.charts.finishTimes(timesPanel, s.times.profile, {
        id: 'pes-club-times',
        unit: 'Members',
        peak: s.times.peak,
        median: s.times.median,
        height: 190,
      });
      timesBand.append(timesPanel);
      card.append(timesBand);
    }
  }

  PES.renderClub = async function renderClub() {
    const report = PES.extractClubReport(document);
    if (!report || report.events.length === 0) return;
    const intro = [...document.querySelectorAll('h1')].find((h) => /Consolidated club report/i.test(h.textContent));
    const anchor = intro.nextElementSibling ?? intro;

    // A club saved in settings by number alone gets its name from its own report.
    const mine = await PES.prefs.get(PES.CLUB_KEY, null);
    const num = PES.parseClubNumber(String(global.location?.search));
    if (mine && num === mine.num && !mine.name) PES.prefs.set(PES.CLUB_KEY, { ...mine, name: report.club });

    const home = await PES.prefs.get(PES.HOME_KEY, null);
    const stats = PES.clubStats(report, { homeSlug: home?.slug ?? null });

    PES.charts.setUp();
    const card = PES.createCard('pes-club', 'Where we ran');
    anchor.after(card);
    build(card, stats);

    const toolbar = PES.addShareToolbar(card, {
      filename: `where-we-ran-${report.date}.png`,
      getText: () => PES.clubText(stats),
      getAltText: () => PES.clubAltText(stats),
    });
    toolbar.after(PES.creditLine());
  };

  if (global.document && /\/results\/consolidatedclub\//.test(String(global.location?.pathname))) {
    if (document.readyState === 'complete') PES.renderClub();
    else global.addEventListener('load', () => PES.renderClub());
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
