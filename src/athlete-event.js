// "My runs at <event>", on a parkrunner's page at one event
// (/<event>/parkrunner/<id>/). Built entirely from the results table on that
// page. The card shows times, dates and the event's name, never the runner's.
(function (global) {
  'use strict';

  const PES = global.PES;
  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');
  const pct = (v, places = 1) => `${Number(v).toFixed(places)}%`;
  const epoch = (iso) => Date.parse(`${iso}T00:00:00Z`);

  const MODES = {
    time: {
      label: 'Time',
      value: (r) => r.time,
      rolling: (r) => r.rollingTime,
      format: (v) => PES.formatTime(v),
      reverse: true,
      limit: (s) => s.timeLimit,
      sub: 'Every run, faster is higher',
    },
    ageGrade: {
      label: 'Age grade',
      value: (r) => r.ageGrade,
      rolling: (r) => r.rollingAgeGrade,
      format: (v) => pct(v),
      reverse: false,
      limit: (s) => s.ageGradeLimit,
      sub: 'Every run, allowing for age',
    },
  };

  function destroyCharts(card) {
    for (const fig of card.querySelectorAll('figure')) fig.chart?.destroy();
  }

  function kpis(s) {
    const band = PES.ui.el('section', 'pes-band pes-band-kpi');
    const recentDiff = s.recentMedianTime - s.medianTime;
    band.append(
      PES.ui.kpiTile({
        label: s.runs === 1 ? 'Run here' : 'Runs here',
        value: n(s.runs),
        sub: `Since ${PES.formatDate(s.first, { month: true })}`,
      }),
      PES.ui.kpiTile({
        label: 'Fastest',
        value: PES.formatTime(s.fastest.time),
        accent: true,
        sub: PES.formatDate(s.fastest.date),
      }),
      PES.ui.kpiTile({
        label: 'Typical',
        value: PES.formatTime(s.medianTime),
        badge: s.runs > s.recentRuns && Math.abs(recentDiff) >= 1
          ? `${recentDiff < 0 ? '−' : '+'}${PES.formatTime(Math.abs(recentDiff))} lately`
          : null,
        badgeClass: recentDiff < 0 ? 'pes-positive' : '',
        sub: s.runs > s.recentRuns ? `Last ${s.recentRuns}: ${PES.formatTime(s.recentMedianTime)}` : 'Median time',
      }),
    );
    if (s.coursePBs) {
      band.append(PES.ui.kpiTile({
        label: s.coursePBs === 1 ? 'Course PB' : 'Course PBs',
        value: n(s.coursePBs),
        sub: `Latest ${PES.formatDate(s.latestPB)}`,
      }));
    }
    if (s.bestAgeGrade) {
      band.append(PES.ui.kpiTile({
        label: 'Best Age Grade',
        value: pct(s.bestAgeGrade.ageGrade, 2),
        sub: PES.formatDate(s.bestAgeGrade.date),
      }));
    }
    return band;
  }

  function trendPanel(s, mode) {
    const m = MODES[mode];
    const series = s.series.filter((r) => m.value(r) !== null);
    const panel = PES.ui.chartPanel({
      title: `${m.label} trend`,
      sub: `${m.sub}. The line is the typical ${m.label.toLowerCase()} of the last ${PES.ROLLING_RUNS} runs.`,
      stats: [{ label: 'PBs', value: s.coursePBs ? n(s.coursePBs) : null, accent: true }],
    });
    if (series.length === 0) return panel;
    PES.charts.timeline(panel, {
      id: 'pes-runner-trend',
      label: m.label,
      highlightLabel: 'Course PB',
      reverse: m.reverse,
      limit: m.limit(s),
      format: m.format,
      height: 240,
      points: series.map((r) => ({ x: epoch(r.date), y: m.value(r), highlight: r.coursePB, run: r })),
      line: series.filter((r) => m.rolling(r) !== null).map((r) => ({ x: epoch(r.date), y: m.rolling(r) })),
      tooltipLabel: (p) => [
        `${PES.formatTime(p.run.time)}${p.run.ageGrade ? ` · ${pct(p.run.ageGrade, 2)}` : ''}`,
        p.run.coursePB ? 'Course PB' : null,
      ].filter(Boolean),
    });
    return panel;
  }

  function yearsPanel(s, mode) {
    const grade = mode === 'ageGrade';
    const values = s.years.map((y) => (grade ? y.bestAgeGrade : y.bestTime));
    const top = grade ? Math.max(...values) : Math.min(...values);
    const panel = PES.ui.chartPanel({
      title: 'Best each year',
      sub: grade ? 'Highest age grade, and runs that year' : 'Fastest time, and runs that year',
    });
    PES.charts.simpleBars(panel, {
      id: 'pes-runner-years',
      labels: s.years.map((y) => [y.year, `${n(y.runs)} ${y.runs === 1 ? 'run' : 'runs'}`]),
      data: values,
      label: grade ? 'Best age grade' : 'Best time',
      by: 'year',
      colour: values.map((v) => (v === top ? PES.charts.COLOURS.highlight : PES.charts.COLOURS.bar)),
      height: 200,
      totals: true,
      tickSize: 12,
      totalFormat: (v) => (grade ? pct(v) : PES.formatTime(v)),
      tooltipCallbacks: {
        title: (items) => s.years[items[0]?.dataIndex]?.year ?? '',
        label: (item) => {
          const y = s.years[item.dataIndex];
          if (grade && y.bestAgeGrade === null) return 'No age grade';
          return `${grade ? pct(y.bestAgeGrade, 2) : PES.formatTime(y.bestTime)} (best of ${n(y.runs)})`;
        },
      },
    });
    return panel;
  }

  function spreadPanel(s) {
    const peak = s.profile.reduce((a, b) => (b.total > (a?.total ?? 0) ? b : a), null);
    const panel = PES.ui.chartPanel({
      title: 'Finish times',
      sub: s.slowOutliers
        ? `Runs finished in each minute, leaving out ${n(s.slowOutliers)} much slower`
        : 'Runs finished in each minute',
    });
    PES.charts.finishTimes(panel, s.profile, {
      id: 'pes-runner-spread',
      unit: 'Runs',
      height: 200,
      peak: peak ? { minute: peak.minute, total: peak.total } : null,
      median: s.medianTime,
      countLabel: (count) => `${n(count)} ${count === 1 ? 'run' : 'runs'}`,
    });
    return panel;
  }

  function build(card, s, event, mode) {
    destroyCharts(card);
    card.replaceChildren();
    card.append(PES.ui.banner(event, {
      badge: 'Me',
      meta: `${PES.formatDate(s.first, { month: true })} – ${PES.formatDate(s.last, { month: true })}`,
    }));
    card.append(kpis(s));

    const trendBand = PES.ui.el('section', 'pes-band pes-band-charts');
    trendBand.append(trendPanel(s, mode));
    card.append(trendBand);

    const lowerBand = PES.ui.el('section', 'pes-band pes-band-charts');
    lowerBand.append(yearsPanel(s, mode), spreadPanel(s));
    card.append(lowerBand);
  }

  PES.renderEventRunner = function renderEventRunner() {
    const runs = PES.extractEventRuns(document);
    const stats = PES.eventRunnerStats(runs);
    if (!stats) return;

    const anchor = document.querySelector('table');
    if (!anchor) return;
    // The page title reads "<section> | <Event> parkrun" in every language.
    const event = document.title.split('|').pop().trim();

    const card = PES.createCard('pes-runner', 'My runs at this event');
    anchor.before(card);

    const picker = document.createElement('select');
    picker.className = 'pes-size';
    for (const [value, { label }] of Object.entries(MODES)) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      picker.append(option);
    }
    picker.disabled = stats.medianAgeGrade === null;

    const everyRun = stats.runs >= PES.MIN_RUN_LINES ? PES.pairWithPoster(card, { id: 'pes-runs', label: 'Every run' }) : null;
    everyRun?.show(PES.runsPoster(stats, event));

    const draw = () => build(card, stats, event, picker.value);
    picker.addEventListener('change', draw);
    draw();

    const toolbar = PES.addShareToolbar(card, {
      filename: () => `my-${event.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`,
      getText: () => PES.eventRunnerText(stats, event),
      getAltText: () => PES.eventRunnerAltText(stats, event, picker.value),
      extras: [PES.labelled('Chart', picker)],
    });
    (everyRun?.pair ?? toolbar).after(PES.creditLine());
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
