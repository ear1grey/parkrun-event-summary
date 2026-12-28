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
    // Weeks that broke the attendance record, biggest first.
    const broke = h.year ? h.series.flatMap((e, index) => (e.record ? [{ ...e, index }] : [])).sort((a, b) => b.finishers - a.finishers) : [];
    const best = broke[0] && `${broke[0].number === h.allTimeBiggest.number ? 'Record' : 'New record'}: ${n(broke[0].finishers)}`;
    const baseSub = [
      h.year ? `Weekly turnout in ${h.year}` : 'Annual attendance trend',
      broke.length && `new ${broke.length === 1 ? 'record' : 'records'} highlighted`,
    ].filter(Boolean).join(' · ');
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
        marks: broke.map((e, i) => ({ index: e.index, text: i === 0 ? best : n(e.finishers), note: 'a new record' })),
        detail: best ? `${best} at #${broke[0].number}.` : '',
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

  // Winds the tree rings back, one event at a time, from the latest to the end
  // of the first year. While it moves, the rings that are left stay put, so they
  // look like layers coming off. When it stops, the picture grows to fill the
  // frame, as it will be copied. `show(poster, view)` draws one.
  function ringSlider(history, show) {
    const { events } = history;
    const full = PES.ringStats(history);
    const last = events.length;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(events.filter((e) => e.date.startsWith(events[0].date.slice(0, 4))).length);
    slider.max = String(last);
    slider.value = String(last);
    const where = PES.ui.el('span', 'pes-slider-where');
    where.setAttribute('aria-hidden', 'true'); // the slider says it itself
    const field = PES.labelled('Wind back', slider);
    field.classList.add('pes-slider');
    field.append(where);

    let poster;
    let fit = 1;
    let target = 1;
    let frame = 0;
    let then = 0;
    let timer = 0;
    const still = () => Boolean(global.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    // One loop draws every change, so fast dragging never queues up work.
    function tick(now) {
      const step = still() ? 1 : (now - then) / 280;
      then = now;
      fit = target > fit ? Math.min(target, fit + step) : Math.max(target, fit - step);
      const arrived = fit === target;
      show(poster, { fit: fit * fit * (3 - 2 * fit), settled: arrived && target === 1 });
      frame = arrived ? 0 : requestAnimationFrame(tick);
    }
    function redraw() {
      if (frame) return;
      then = performance.now();
      frame = requestAnimationFrame(tick);
    }

    function goTo(until) {
      const event = until?.date ? until : events.filter((e) => !until || e.date.slice(0, 4) <= String(until)).at(-1);
      slider.value = String(events.indexOf(event) + 1);
      const words = `Event ${n(event.number)}, ${PES.formatDate(event.date)}`;
      slider.setAttribute('aria-valuetext', words);
      where.textContent = words;
      poster = PES.ringsPoster(PES.ringStats(history, until), full);
    }

    slider.addEventListener('input', () => {
      clearTimeout(timer);
      goTo(events[Number(slider.value) - 1]);
      target = 0;
      redraw();
    });
    slider.addEventListener('change', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        target = 1;
        redraw();
      }, 700);
    });

    return {
      field,
      // Straight to a year, or all time, without the show.
      jump(year) {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        frame = 0;
        fit = 1;
        target = 1;
        goTo(year);
        show(poster);
      },
    };
  }

  // Takes the reader to an event's row in parkrun's own table, and marks it
  // until they move on.
  function goToEvent(number) {
    PES.goToRow(document.querySelector(`tr[data-parkrun="${number}"]`));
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
    picker.value = PES.openingYear(years, years.at(-1));

    const trendToggle = document.createElement('label');
    trendToggle.className = 'pes-button pes-button-subtle pes-toggle';
    const trendInput = document.createElement('input');
    trendInput.type = 'checkbox';
    trendToggle.append(trendInput, 'Trend line');

    // Tree rings need a couple of years behind them, so a young event has none.
    let rings = null;
    const windBack = PES.hasRings(history) ? ringSlider(history, (poster, view) => rings.show(poster, view)) : null;
    if (windBack) rings = PES.pairWithPoster(card, { id: 'pes-rings', label: 'Tree rings', lead: windBack.field });
    rings?.pair.addEventListener('pes-go', (event) => goToEvent(event.detail));

    let stats;
    const draw = () => {
      const year = picker.value === 'all' ? null : Number(picker.value);
      stats = PES.historyStats(history, year);
      build(card, stats, { showTrend: trendInput.checked });
    };
    const drawRings = () => windBack?.jump(picker.value === 'all' ? null : picker.value);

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

    picker.addEventListener('change', () => {
      draw();
      drawRings();
    });
    draw();
    drawRings();

    const toolbar = PES.addShareToolbar(card, {
      filename: () => `parkrun-history-${picker.value}.png`,
      getText: () => PES.historyText(stats),
      getAltText: () => PES.historyAltText(stats),
      extras: [
        trendToggle,
        PES.labelled('Year', picker),
      ],
    });
    (rings?.pair ?? toolbar).after(PES.creditLine());
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
