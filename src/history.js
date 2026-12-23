// Event history page (/results/eventhistory/): the whole life of the event
// is on this one page, so a year in numbers or an all-time summary needs
// nothing else. First-finisher names on the page are never read.
(function (global) {
  'use strict';

  const PES = global.PES;
  const TREND_KEY = 'pes-history-trend';
  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');

  function formatDelta(value) {
    const rounded = Math.round(value);
    if (rounded > 0) return `+${n(rounded)}`;
    if (rounded < 0) return `−${n(Math.abs(rounded))}`;
    return '0';
  }

  function build(card, h, { showTrend = false } = {}) {
    card.replaceChildren();

    // Band 1: Banner matching the main results infographic.
    card.append(PES.ui.banner(h.name, {
      badge: h.year ? `${h.year} in numbers` : 'All time',
      meta: `${n(h.events)} ${h.events === 1 ? 'event' : 'events'}`,
      tag: h.nextRound ? `#${h.nextRound.number} in ${n(h.nextRound.eventsAway)}` : null,
    }));

    // Band 2: Balanced Bento KPI tiles.
    const kpiBand = PES.ui.el('section', 'pes-band pes-band-kpi');
    kpiBand.append(
      PES.ui.kpiTile({
        label: 'Events',
        value: n(h.events),
        sub: h.nextRound
          ? `${n(h.nextRound.eventsAway)} to go until #${h.nextRound.number}`
          : (h.year ? `Held in ${h.year}` : 'Total events held'),
      }),
      PES.ui.kpiTile({
        label: 'Total Finishes',
        value: n(h.finishes),
        sub: `${n(h.averageFinishers)} avg per event`,
      }),
      PES.ui.kpiTile({
        label: 'Volunteer Slots',
        value: n(h.volunteerSlots),
        sub: `${n(h.averageVolunteers)} avg per event`,
      }),
    );

    if (h.biggest) {
      const recordExtra = h.year && h.allTimeBiggest && h.allTimeBiggest !== h.biggest
        ? ` · record ${n(h.allTimeBiggest.finishers)} (#${h.allTimeBiggest.number})`
        : '';
      kpiBand.append(PES.ui.kpiTile({
        label: 'Biggest Turnout',
        value: n(h.biggest.finishers),
        sub: `Event #${h.biggest.number}${recordExtra}`,
      }));
    }
    card.append(kpiBand);

    // Band 3: Recessed Bento chart box inside the parent card.
    const values = h.year ? h.series.map((e) => e.finishers) : h.perYear.map((y) => y.averageFinishers);
    const trend = showTrend ? PES.linearTrend(values) : null;
    const baseSub = h.year ? `Weekly turnout in ${h.year}` : 'Annual attendance trend';
    const chartSub = trend
      ? `${baseSub} · trend ${n(Math.round(trend.start))} → ${n(Math.round(trend.end))}`
      : baseSub;

    const chartBand = PES.ui.el('section', 'pes-band pes-band-charts');
    const panel = PES.ui.chartPanel({
      title: h.year ? 'Finishers per event' : 'Average finishers per year',
      sub: chartSub,
      stats: [
        h.fastestMale && { label: 'Fastest Male', value: PES.formatTime(h.fastestMale.maleTime) },
        h.fastestFemale && { label: 'Fastest Female', value: PES.formatTime(h.fastestFemale.femaleTime) },
        { label: 'Avg Turnout', value: n(h.averageFinishers), accent: !trend },
        trend && { label: 'Trend', value: formatDelta(trend.delta), accent: true },
      ],
    });

    if (h.year) {
      PES.charts.simpleBars(panel, {
        id: 'pes-history-chart',
        labels: h.series.map((e) => `#${e.number}`),
        data: values,
        label: 'Finishers',
        by: 'event',
        height: 220,
        tickSize: 12,
        trend,
      });
    } else {
      PES.charts.simpleBars(panel, {
        id: 'pes-history-chart',
        labels: h.perYear.map((y) => y.year),
        data: values,
        label: 'Average finishers',
        by: 'year',
        height: 220,
        totals: true,
        tickSize: 12,
        trend,
      });
    }

    chartBand.append(panel);
    card.append(chartBand);
  }

  PES.renderHistory = function renderHistory() {
    const header = document.querySelector('.Results-header');
    if (!header) return;
    const history = PES.extractEventHistory(document, String(window.location.href));
    if (history.events.length === 0) return;

    const card = PES.createCard('pes-history', 'Event history summary');
    header.after(card);

    const years = [...new Set(history.events.map((e) => e.date.slice(0, 4)))].sort();
    const picker = document.createElement('select');
    picker.className = 'pes-size';
    for (const value of [...years].reverse().concat('all')) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value === 'all' ? 'All time' : value;
      picker.append(option);
    }
    picker.value = years.at(-1);

    const trendToggle = document.createElement('label');
    trendToggle.className = 'pes-button pes-button-subtle pes-toggle';
    const trendInput = document.createElement('input');
    trendInput.type = 'checkbox';
    trendToggle.append(trendInput, 'Trend line');

    let stats;
    const draw = () => {
      stats = PES.historyStats(history, picker.value === 'all' ? null : Number(picker.value));
      build(card, stats, { showTrend: trendInput.checked });
    };

    let userToggledTrend = false;
    PES.prefs.get(TREND_KEY, false).then((saved) => {
      if (userToggledTrend) return;
      trendInput.checked = Boolean(saved);
      if (trendInput.checked) draw();
    });

    trendInput.addEventListener('change', () => {
      userToggledTrend = true;
      PES.prefs.set(TREND_KEY, trendInput.checked);
      draw();
    });

    picker.addEventListener('change', draw);
    draw();

    const toolbar = PES.addShareToolbar(card, {
      filename: () => `parkrun-history-${picker.value}.png`,
      getText: () => PES.historyText(stats),
      getAltText: () => PES.historyAltText(stats),
      extras: [trendToggle, PES.labelled('Year', picker)],
    });
    toolbar.after(PES.creditLine());
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
