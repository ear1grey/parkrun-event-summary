// "My parkrun year", on a parkrunner's own /parkrunner/<id>/all/ page. Built
// entirely from the results table on that page. The card shows numbers and
// event names only, never the runner's name.
(function (global) {
  'use strict';

  const PES = global.PES;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');

  function build(card, y) {
    card.replaceChildren();

    // Band 1: Banner matching the main results infographic.
    card.append(PES.ui.banner('My parkrun', {
      badge: y.year,
      meta: y.runs ? `${n(y.km)} km` : null,
      tag: y.milestones.length ? `Club ${y.milestones.join(', ')}` : null,
    }));

    if (y.runs === 0) {
      card.append(PES.ui.el('div', 'pes-panel pes-empty-panel', 'No parkruns this year – yet!'));
      return;
    }

    // Band 2: Balanced Bento KPI tiles.
    const kpiBand = PES.ui.el('section', 'pes-band pes-band-kpi');
    const diff = y.previousYearRuns ? y.runs - y.previousYearRuns : null;
    kpiBand.append(
      PES.ui.kpiTile({
        label: y.runs === 1 ? 'Parkrun' : 'Parkruns',
        value: n(y.runs),
        badge: diff !== null ? `${diff >= 0 ? '+' : ''}${diff} vs ${Number(y.year) - 1}` : null,
        badgeClass: diff !== null && diff >= 0 ? 'pes-positive' : '',
        sub: `${n(y.km)} km total`,
      }),
      PES.ui.kpiTile({
        label: y.events === 1 ? 'Event' : 'Events',
        value: n(y.events),
        sub: y.newEvents
          ? `${n(y.newEvents)} new this year`
          : (y.events === 1 ? 'Home event' : 'Events visited'),
      }),
    );

    if (y.coursePBs) {
      kpiBand.append(PES.ui.kpiTile({
        label: y.coursePBs === 1 ? 'Course PB' : 'Course PBs',
        value: n(y.coursePBs),
        sub: 'Personal course bests',
      }));
    }

    if (y.longestStreak > 1) {
      kpiBand.append(PES.ui.kpiTile({
        label: 'Longest Streak',
        value: n(y.longestStreak),
        unit: 'wks',
        sub: 'Weeks in a row',
      }));
    }

    if (y.favourite && y.events > 1) {
      kpiBand.append(PES.ui.kpiTile({
        label: 'Favourite Event',
        value: y.favourite.event,
        textValue: true,
        sub: `${n(y.favourite.count)} visits`,
      }));
    }
    card.append(kpiBand);

    // Band 3: Recessed Bento chart box inside the parent card.
    const chartBand = PES.ui.el('section', 'pes-band pes-band-charts');
    const panel = PES.ui.chartPanel({
      title: 'Runs per month',
      sub: y.fastest ? `Fastest at ${y.fastest.event}` : `Monthly activity in ${y.year}`,
      stats: [
        y.fastest && { label: 'Fastest', value: PES.formatTime(y.fastest.time) },
        y.medianTime !== null && { label: 'Typical', value: PES.formatTime(y.medianTime) },
        y.bestAgeGrade && { label: 'Best Grade', value: `${Number(y.bestAgeGrade.ageGrade).toFixed(1)}%`, accent: true },
      ],
    });

    PES.charts.simpleBars(panel, {
      id: 'pes-year-chart',
      labels: MONTHS,
      data: y.months,
      label: 'Runs',
      by: 'month',
      height: 215,
      totals: true,
      tickSize: 12,
    });

    chartBand.append(panel);
    card.append(chartBand);
  }

  PES.renderYear = function renderYear() {
    const runs = PES.extractAthleteRuns(document);
    if (runs.length === 0) return;

    const tables = [...document.querySelectorAll('table')];
    const anchor = tables[0];
    if (!anchor) return;

    const card = PES.createCard('pes-year', 'My parkrun year');
    anchor.before(card);

    const years = [...new Set(runs.map((r) => r.date.slice(0, 4)))].sort();
    const thisYear = String(new Date().getFullYear());
    const picker = document.createElement('select');
    picker.className = 'pes-size';
    for (const value of [...new Set([...years, thisYear])].sort().reverse()) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      picker.append(option);
    }
    picker.value = PES.openingYear(years, thisYear);

    // A year with no runs has nothing to put on a poster; the card says so.
    const saturdays = PES.pairWithPoster(card, {
      id: 'pes-saturdays',
      label: 'My Saturdays',
      extras: [PES.labelled('Year', PES.twinPicker(picker, (value) => years.includes(value)))],
    });

    let stats;
    const draw = () => {
      stats = PES.athleteYearStats(runs, picker.value);
      build(card, stats);
      saturdays.show(stats.runs > 0 ? PES.saturdaysPoster(PES.saturdayStats(runs, picker.value)) : null);
    };
    picker.addEventListener('change', draw);
    draw();

    PES.addShareToolbar(card, {
      filename: () => `my-parkrun-${picker.value}.png`,
      getText: () => PES.yearText(stats),
      getAltText: () => PES.yearAltText(stats),
      extras: [PES.labelled('Year', picker)],
    });
    saturdays.pair.after(PES.creditLine());
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
