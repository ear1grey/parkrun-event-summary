// Page -> plain data. Reads only the document it is given and never keeps
// names: where a name matters (matching a volunteer to a finisher) it is used
// on the spot and reduced to a yes/no.
(function (global) {
  'use strict';

  const PES = global.PES;

  // Fallback word lists, used only when the page lacks the locale-free classes
  // (Results-table--M/--W for gender, --green/--red on the time cell for first
  // timer and new PB). Kept because older results pages may predate them.
  const GENDER_WORDS = {
    female: ['Female', 'Kvinna', 'Kvinde', 'Kobieta', 'Femme', 'Frau', 'Weiblich', 'Naiset', 'Vrouw', 'Nainen', 'Donna', '女子', 'Kvinne', 'Moteris'],
    male: ['Male', 'Man', 'Mann', 'Mand', 'Männlich', 'Homme', 'Miehet', 'Mężczyzna', '男子', 'Vyras'],
  };
  const FIRST_TIMER_WORDS = ['First Timer!', 'Første gang!', 'Erstteilnahme!', "Première perf' !", 'Erstläufer!', 'Nieuwe loper!', 'Ensikertalainen!', 'Prima volta!', '初参加!', 'Debiutant', 'Debut!', 'Naujokas!'];
  const NEW_PB_WORDS = ['New PB!', 'Neue PB!', "Meilleure perf' !", 'Nieuw PR!', 'Ny PB!', 'Oma ennätys!', 'Nuovo PB!', '自己ベスト!', 'Nowy PB!', 'Nytt PB!', 'Naujas geriausias asmeninis rezultatas!'];

  function text(node) {
    return node ? node.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function athleteIdFrom(node) {
    const link = node?.querySelector('a[href*="/parkrunner/"]');
    const match = link?.getAttribute('href').match(/\/parkrunner\/(\d+)/);
    return match ? match[1] : null;
  }

  function finisherGender(row, hasName) {
    if (!hasName) return 'unknown';
    if (row.querySelector('.Results-table--M')) return 'male';
    if (row.querySelector('.Results-table--W')) return 'female';
    const word = row.dataset.gender ?? '';
    if (GENDER_WORDS.male.includes(word)) return 'male';
    if (GENDER_WORDS.female.includes(word)) return 'female';
    // A named runner with no recorded gender.
    return 'other';
  }

  function extractFinisher(row) {
    const d = row.dataset;
    const name = (d.name ?? '').trim();
    const hasName = name !== '' && name.toLowerCase() !== 'unknown';
    const timeCell = row.querySelector('.Results-table-td--time');
    const detail = timeCell?.querySelector('.detailed');
    const achievement = d.achievement ?? '';

    let pbTime = null;
    if (detail?.querySelector('.Results-table--normal')) {
      const times = text(detail).match(/\d{1,2}:\d{2}(?::\d{2})?/g);
      pbTime = times ? PES.parseTime(times.at(-1)) : null;
    }

    return {
      hasName,
      athleteId: athleteIdFrom(row),
      position: PES.toInt(d.position),
      gender: finisherGender(row, hasName),
      ageGroup: d.agegroup ?? '',
      runs: PES.toInt(d.runs),
      vols: PES.toInt(d.vols),
      ageGrade: d.agegrade ? parseFloat(d.agegrade) : null,
      time: PES.parseTime(text(timeCell?.querySelector('.compact') ?? timeCell)),
      pbTime,
      firstTimer: Boolean(detail?.querySelector('.Results-table--green')) || FIRST_TIMER_WORDS.includes(achievement),
      newPB: Boolean(detail?.querySelector('.Results-table--red')) || NEW_PB_WORDS.includes(achievement),
    };
  }

  // A single event's results page.
  PES.extractResults = function extractResults(doc, url) {
    const header = doc.querySelector('.Results-header');
    const spans = [...(header?.querySelectorAll('span') ?? [])];

    const rows = [...doc.querySelectorAll('table.Results-table .Results-table-row')];
    const finishers = rows.map(extractFinisher);

    const finisherNames = new Set(rows.map((r) => (r.dataset.name ?? '').trim()).filter(Boolean));
    const volunteerRows = [...doc.querySelectorAll('.Volunteers-table-row')];
    const volunteers = volunteerRows.map((r) => ({
      roles: (r.dataset.role ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      credits: PES.toInt(r.dataset.volunteercredits),
      ranToday: finisherNames.has((r.dataset.name ?? '').trim()),
    }));

    // Older markup listed volunteers as links in a paragraph; count those.
    const volunteerCount = volunteers.length ||
      global.parkrunResultsPage?.countVolunteers(doc) ||
      0;

    return {
      event: {
        name: text(header?.querySelector('h1')),
        number: spans.length ? text(spans.at(-1)) : '',
        date: text(doc.querySelector('span.format-date')),
        juniors: PES.isJuniorsUrl(url),
      },
      finishers,
      volunteers,
      volunteerCount,
    };
  };

  // The /results/eventhistory/ page: one row per event ever held.
  PES.extractEventHistory = function extractEventHistory(doc, url) {
    const rows = [...doc.querySelectorAll('tr[data-parkrun]')].map((r) => ({
      number: PES.toInt(r.dataset.parkrun),
      date: r.dataset.date ?? '',
      finishers: PES.toInt(r.dataset.finishers) ?? 0,
      volunteers: PES.toInt(r.dataset.volunteers) ?? 0,
      maleTime: PES.parseCompactTime(r.dataset.maletime),
      femaleTime: PES.parseCompactTime(r.dataset.femaletime),
    })).sort((a, b) => a.number - b.number);

    // The page title reads "<section> | <Event> parkrun" in every language.
    const name = doc.title.split('|').pop().trim();
    return { name, juniors: PES.isJuniorsUrl(url), events: rows };
  };

  // Finishers the reader can pick as themselves in "Find me". Names are used
  // only for the suggestions on screen; just the chosen ID is ever kept.
  PES.runnerChoices = function runnerChoices(doc) {
    return [...doc.querySelectorAll('.Results-table-row')].map((row) => {
      const id = athleteIdFrom(row);
      const name = (row.dataset.name ?? '').trim();
      if (!id || !name) return null;
      return {
        id,
        name,
        position: PES.toInt(row.dataset.position),
        time: text(row.querySelector('.Results-table-td--time .compact')) || null,
      };
    }).filter(Boolean);
  };

  // Lower case, accents dropped: "Zoë" matches "zoe".
  const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

  // A name's searchable word starts. "O'Brien" gives "obrien" and "brien".
  function nameParts(name) {
    return fold(name).split(/[\s-]+/).flatMap((w) => [w.replace(/['’]/g, ''), ...w.split(/['’]/).slice(1)]);
  }

  // Choices whose name has a word starting with each word typed, in any
  // order ("boa rich" finds "Rich BOAKES"). Kept in finishing order.
  PES.matchRunners = function matchRunners(choices, query, limit = 8) {
    const words = fold(query).replace(/['’]/g, '').split(/[\s-]+/).filter(Boolean);
    if (words.length === 0) return [];
    return choices.filter((c) => {
      const parts = nameParts(c.name);
      return words.every((w) => parts.some((p) => p.startsWith(w)));
    }).slice(0, limit);
  };

  // Dates on athlete pages are written d/m/y or m/d/y depending on the site.
  // Decide once for the whole column: any first part above 12 means d/m/y,
  // any second part above 12 means m/d/y; d/m/y if nothing tells them apart.
  function dateParser(samples) {
    const parts = samples.map((s) => s.match(/(\d{1,2})\D(\d{1,2})\D(\d{4})/)).filter(Boolean);
    const monthFirst = !parts.some((p) => Number(p[1]) > 12) && parts.some((p) => Number(p[2]) > 12);
    return (s) => {
      const iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
      const p = s.match(/(\d{1,2})\D(\d{1,2})\D(\d{4})/);
      if (!p) return '';
      const [day, month] = monthFirst ? [p[2], p[1]] : [p[1], p[2]];
      return `${p[3]}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    };
  }

  // A parkrunner's /all/ page. The full history is the table whose rows link
  // to individual event results; the summary tables above it don't.
  PES.extractAthleteRuns = function extractAthleteRuns(doc) {
    const table = [...doc.querySelectorAll('table')].find((t) =>
      t.querySelector('tbody tr td a[href*="/results/"]') && t.querySelectorAll('thead th').length >= 6);
    if (!table) return [];

    const rows = [...table.querySelectorAll('tbody tr')];
    const parseDate = dateParser(rows.map((r) => text(r.cells[1])));

    return rows.map((r) => {
      const cells = r.cells;
      const href = cells[0].querySelector('a')?.getAttribute('href') ?? '';
      const slug = href.replace(/^[a-z]+:\/\/[^/]+/i, '').split('/').filter(Boolean)[0] ?? '';
      return {
        event: text(cells[0]),
        slug,
        juniors: slug.endsWith('-juniors'),
        date: parseDate(text(cells[1])),
        runNumber: PES.toInt(text(cells[2])),
        position: PES.toInt(text(cells[3])),
        time: PES.parseTime(text(cells[4])),
        ageGrade: parseFloat(text(cells[5])) || null,
      };
    }).filter((run) => run.date && run.time !== null)
      .sort((a, b) => a.date.localeCompare(b.date));
  };

  // A parkrunner's page at one event (/<event>/parkrunner/<id>/). Its "All
  // Results" table has no Event column: date, run number, position, time, age
  // grade, PB. Of the three tables it is the one whose rows link to results.
  // The PB column is not read: it is translated, and course PBs can be worked
  // out from the times (see eventRunnerStats).
  PES.extractEventRuns = function extractEventRuns(doc) {
    const table = [...doc.querySelectorAll('table')]
      .map((t) => ({ t, links: t.querySelectorAll('tbody tr td a[href*="/results/"]').length }))
      .filter(({ links }) => links > 0)
      .sort((a, b) => b.links - a.links)[0]?.t;
    if (!table) return [];

    const rows = [...table.querySelectorAll('tbody tr')].filter((r) => r.cells.length >= 5);
    const parseDate = dateParser(rows.map((r) => text(r.cells[0])));

    return rows.map((r) => ({
      date: parseDate(text(r.cells[0])),
      runNumber: PES.toInt(text(r.cells[1])),
      position: PES.toInt(text(r.cells[2])),
      time: PES.parseTime(text(r.cells[3])),
      ageGrade: parseFloat(text(r.cells[4])) || null,
    })).filter((run) => run.date && run.time !== null)
      .sort((a, b) => a.date.localeCompare(b.date));
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
