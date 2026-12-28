// A club's page at one parkrun (/<event>/groups/<clubNum>/): every member who
// has ever run there, with their parkruns at this event and in total. The card
// keeps only those two numbers per member; names are never read. There are no
// dates or times on the page, so everything here is "all time".
(function (global) {
  'use strict';

  const PES = global.PES;
  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');
  const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

  // How often members have run here, as bar-chart buckets.
  const HOW_OFTEN = [[1, 1, '1'], [2, 4, '2–4'], [5, 9, '5–9'], [10, 24, '10–24'], [25, 49, '25–49'],
    [50, 99, '50–99'], [100, 249, '100–249'], [250, Infinity, '250+']];
  // Adult milestone clubs (the 10 club is for under-18s, and juniors have their own).
  const CLUBS = PES.RUN_MILESTONES.filter((m) => m !== 10);

  function text(node) {
    return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  // Page -> { club, event, members: [{ here, total }] }, or null.
  PES.extractGroup = function extractGroup(doc) {
    const table = doc.querySelector('table#results') || doc.querySelector('table.sortable');
    if (!table) return null;

    const members = [];
    for (const row of table.querySelectorAll('tbody tr')) {
      if (!row.querySelector('a[href*="/parkrunner/"]')) continue;
      const here = PES.toInt(text(row.cells[2]));
      const total = PES.toInt(text(row.cells[3]));
      if (here === null) continue;
      members.push({ here, total: total === null ? here : Math.max(total, here) });
    }
    if (members.length === 0) return null;

    // The title says "results | Testville parkrun"; the heading's first line is
    // "<club> at <event>". Strip the event and the joining word from the heading.
    const event = String(doc.title ?? '').split('|').pop().trim();
    const heading = [...doc.querySelectorAll('h1, h2')].find((h) => event && h.textContent.includes(event));
    const firstLine = heading ? heading.innerHTML.split(/<br\s*\/?>/i)[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim() : '';
    let club = firstLine.includes(event) ? firstLine.slice(0, firstLine.lastIndexOf(event)).trim() : '';
    club = club.replace(/\s+\p{Ll}{1,4}$/u, '').trim();

    return { club: club || 'Club', event, members };
  };

  PES.groupStats = function groupStats(group, { juniors = false } = {}) {
    const m = group.members;
    const here = m.reduce((sum, x) => sum + x.here, 0);
    const anywhere = m.reduce((sum, x) => sum + x.total, 0);
    const howOften = HOW_OFTEN.map(([lo, hi, label]) => ({ label, count: m.filter((x) => x.here >= lo && x.here <= hi).length }));

    // Each member under the highest club their total reaches.
    const clubs = Object.fromEntries(CLUBS.map((c) => [c, 0]));
    if (!juniors) {
      for (const x of m) {
        const top = CLUBS.filter((c) => x.total >= c).at(-1);
        if (top) clubs[top] += 1;
      }
    }

    return {
      club: group.club,
      event: group.event.replace(/\s+parkrun$/i, ''),
      members: m.length,
      here,
      anywhere,
      average: m.length ? here / m.length : 0,
      share: anywhere ? here / anywhere : 0,
      regulars: m.filter((x) => x.total && x.here / x.total >= 0.5).length,
      howOften,
      once: howOften[0].count,
      fiftyPlus: m.filter((x) => x.here >= 50).length,
      clubs,
      inClubs: Object.values(clubs).reduce((a, b) => a + b, 0),
      juniors,
    };
  };

  PES.groupText = function groupText(s) {
    const lines = [`${s.club} at ${s.event} parkrun`];
    lines.push(`${plural(s.members, 'member has', 'members have')} run here, ${n(s.here)} times between them – ${Math.round(s.share * 100)}% of all their parkruns.`);
    lines.push(`${plural(s.regulars, 'regular')} (at least half their parkruns here), ${n(s.fiftyPlus)} with 50 or more here, and ${n(s.once)} who've been once.`);
    if (s.inClubs) {
      const bits = CLUBS.filter((c) => s.clubs[c]).map((c) => `${n(s.clubs[c])} in the ${c} club`);
      lines.push(`Milestone clubs: ${bits.join(', ')}.`);
    }
    return lines.join('\n');
  };

  PES.groupAltText = function groupAltText(s) {
    const often = s.howOften.map((b) => `${b.label}: ${n(b.count)}`).join(', ');
    return `Summary card for ${s.club} at ${s.event} parkrun, all time. ${plural(s.members, 'member')} have run here ${n(s.here)} times, ${Math.round(s.share * 100)}% of their parkruns; ${n(s.regulars)} are regulars. Members by parkruns here: ${often}.`;
  };

  function build(card, s) {
    card.replaceChildren();
    card.append(PES.ui.banner(s.club, { badge: `at ${s.event}`, meta: 'All time' }));

    const kpi = PES.ui.el('section', 'pes-band pes-band-kpi');
    kpi.append(
      PES.ui.kpiTile({ label: 'Members', value: n(s.members), sub: 'have run here' }),
      PES.ui.kpiTile({ label: 'parkruns here', value: n(s.here), sub: `${Math.round(s.average)} per member on average` }),
      PES.ui.kpiTile({ label: 'Share of their parkruns', value: `${Math.round(s.share * 100)}%`, sub: `${n(s.here)} of ${n(s.anywhere)} anywhere` }),
      PES.ui.kpiTile({ label: 'Regulars', value: n(s.regulars), sub: 'run at least half their parkruns here' }),
    );
    card.append(kpi);

    const band = PES.ui.el('section', 'pes-band pes-band-charts');
    const often = PES.ui.chartPanel({
      title: 'How often members run here',
      sub: 'Members by number of parkruns at this event',
      className: 'pes-panel-times',
      stats: [{ label: 'Once', value: n(s.once) }, { label: '50+', value: n(s.fiftyPlus), accent: true }],
    });
    PES.charts.simpleBars(often, {
      id: 'pes-group-often',
      labels: s.howOften.map((b) => b.label),
      data: s.howOften.map((b) => b.count),
      label: 'Members',
      by: 'parkruns here',
      height: 200,
      totals: true,
      tickSize: 12,
    });
    band.append(often);

    if (s.inClubs) {
      const ms = PES.ui.el('div', 'pes-panel pes-panel-milestones');
      const head = PES.ui.el('div', 'pes-panel-head-inline');
      const pair = PES.ui.el('div', 'pes-head-pair');
      pair.append(PES.ui.el('h3', 'pes-panel-title', 'Milestone clubs'), PES.ui.el('span', 'pes-head-total', n(s.inClubs)));
      head.append(pair, PES.ui.el('span', 'pes-panel-sub', 'Each member\'s highest milestone, counting parkruns anywhere'));
      ms.append(head);
      const chips = PES.ui.el('div', 'pes-milestone-chips');
      for (const c of CLUBS) if (s.clubs[c]) chips.append(PES.ui.milestoneChip(PES.CLUB_STYLES.run[c], s.clubs[c]));
      const rows = PES.ui.el('div', 'pes-milestone-rows');
      rows.append(chips);
      ms.append(rows);
      band.append(ms);
    }
    card.append(band);
  }

  PES.renderGroup = function renderGroup() {
    const group = PES.extractGroup(document);
    if (!group) return;
    const stats = PES.groupStats(group, { juniors: PES.isJuniorsUrl(String(global.location.href)) });
    const table = document.querySelector('table#results') || document.querySelector('table.sortable');

    const card = PES.createCard('pes-group', 'Club summary for this parkrun');
    table.before(card);
    build(card, stats);

    const toolbar = PES.addShareToolbar(card, {
      filename: `${stats.club}-at-${stats.event}.png`.toLowerCase().replace(/[^a-z0-9.]+/g, '-'),
      getText: () => PES.groupText(stats),
      getAltText: () => PES.groupAltText(stats),
    });
    toolbar.after(PES.creditLine());
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
