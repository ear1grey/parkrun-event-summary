// Chart.js drawing shared by every card. Takes numbers from stats.js only.
(function (global) {
  'use strict';

  const PES = global.PES;

  // Decoupled semantic palette: parkrun apricot (#FFA300) is reserved for
  // brand titles and primary highlights; gender series use distinct hues.
  const COLOURS = {
    gender: {
      male: '#38BDF8',
      female: '#FB7185',
      other: '#34D399',
      unknown: '#94A3B8',
    },
    first: {
      anywhere: '#A78BFA',
      here: '#4ADE80',
    },
    highlight: '#FFA300',
    bar: '#60A5FA',
    muted: 'rgba(255, 255, 255, 0.22)',
    gap: '#1C1634',
  };
  const GENDERS = ['male', 'female', 'other', 'unknown'];
  const GENDER_LABELS = { male: 'Male', female: 'Female', other: 'Other', unknown: 'No barcode' };
  const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // Tooltips sit where the pointer is, rather than at the top of the bar.
  function registerPositioner() {
    if (!Chart.Tooltip.positioners.followMouse) {
      Chart.Tooltip.positioners.followMouse = (elements, eventPosition) => ({ x: eventPosition.x, y: eventPosition.y });
    }
  }

  const TOOLTIP = {
    enabled: true,
    position: 'followMouse',
    titleFont: { size: 14, family: FONT_FAMILY, weight: 'bold' },
    bodyFont: { size: 13, family: FONT_FAMILY },
    padding: 10,
    backgroundColor: 'rgba(15, 11, 30, 0.96)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    titleColor: '#ffffff',
    bodyColor: '#e2e8f0',
    cornerRadius: 8,
    displayColors: true,
  };

  // `numbers` ({ caption, head, rows }) holds the same values for the toolbar's
  // "Show the numbers" tables; `describe` is read out in place of the picture.
  function figure(target, id, height, { heading = null, describe, numbers = null } = {}) {
    const fig = document.createElement('figure');
    fig.id = id;
    fig.classList.add('histogram');
    if (heading) {
      const caption = document.createElement('figcaption');
      caption.className = 'pes-chart-title';
      caption.textContent = heading;
      fig.append(caption);
    }
    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'pes-canvas-wrap';
    canvasWrap.style.height = `${height}px`;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `${describe}${numbers ? ' Values are under Show the numbers.' : ''}`);
    fig.numbers = numbers;
    canvasWrap.append(canvas);
    fig.append(canvasWrap);
    target.append(fig);
    return { fig, canvas };
  }

  // ---- Rounded bar drawing + clean direct annotations ----------------------

  function roundedTopRect(ctx, left, top, right, bottom, radius) {
    const width = right - left;
    const height = bottom - top;
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(left + r, top);
    ctx.lineTo(right - r, top);
    ctx.quadraticCurveTo(right, top, right, top + r);
    ctx.lineTo(right, bottom);
    ctx.lineTo(left, bottom);
    ctx.lineTo(left, top + r);
    ctx.quadraticCurveTo(left, top, left + r, top);
    ctx.closePath();
  }

  function stackBounds(chart, i) {
    let top = Infinity;
    let bottom = -Infinity;
    let left = null;
    let right = null;
    let total = 0;
    chart.data.datasets.forEach((dataset, d) => {
      const bar = chart.getDatasetMeta(d).data[i];
      if (!bar) return;
      const value = dataset.data[i] ?? 0;
      if (value > 0) {
        const { x, y, base, width } = bar;
        left = left === null ? x - width / 2 : Math.min(left, x - width / 2);
        right = right === null ? x + width / 2 : Math.max(right, x + width / 2);
        top = Math.min(top, y, base);
        bottom = Math.max(bottom, y, base);
      }
      total += value;
    });
    return { top, bottom, left, right, total, ok: left !== null && Number.isFinite(top) && Number.isFinite(bottom) };
  }

  function drawText(ctx, value, x, y, { size = 12, color = '#FFFFFF', align = 'center', baseline = 'bottom' } = {}) {
    ctx.save();
    ctx.font = `700 ${size}px ${FONT_FAMILY}`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillStyle = color;
    ctx.fillText(String(value), x, y);
    ctx.restore();
  }

  function drawCallout(chart, { index, text, color = COLOURS.highlight }) {
    if (index < 0) return null;
    const b = stackBounds(chart, index);
    if (!b.ok) return null;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.font = `700 12px ${FONT_FAMILY}`;
    const width = ctx.measureText(text).width;
    const half = width / 2;
    const centre = (b.left + b.right) / 2;
    const x = Math.min(Math.max(centre, chartArea.left + half + 2), chartArea.right - half - 2);
    const y = Math.max(b.top - 7, 15);
    drawText(ctx, text, x, y, { size: 12, color });
    ctx.restore();
    return { left: x - half, right: x + half, top: y - 13, bottom: y + 2 };
  }

  // Words above picked-out bars, most important first. One that would touch
  // words already there is left out; its bar still stands out by colour.
  function drawMarks(chart, marks) {
    const taken = [];
    for (const { index, text } of marks) {
      const b = stackBounds(chart, index);
      if (!b.ok) continue;
      chart.ctx.font = `700 12px ${FONT_FAMILY}`;
      const half = chart.ctx.measureText(text).width / 2 + 4;
      const middle = Math.min(Math.max((b.left + b.right) / 2, chart.chartArea.left + half), chart.chartArea.right - half);
      const y = Math.max(b.top - 7, 15);
      const box = { left: middle - half, right: middle + half, top: y - 14, bottom: y + 2 };
      if (taken.some((t) => box.left < t.right && box.right > t.left && box.top < t.bottom && box.bottom > t.top)) continue;
      drawText(chart.ctx, text, middle, y, { size: 12, color: COLOURS.highlight });
      taken.push(box);
    }
  }

  // Draws a subtle dashed vertical line at the median minute, placing its
  // pill clear of both chart edges and any peak callout box.
  function drawMedianLine(chart, { position, text }, calloutBox) {
    const meta = chart.getDatasetMeta(0);
    const count = meta.data.length;
    if (count < 2 || position < 0 || position > count - 1) return;

    const lo = Math.floor(position);
    const hi = Math.min(count - 1, lo + 1);
    const frac = position - lo;
    const x0 = meta.data[lo].x;
    const x1 = meta.data[hi].x;
    const x = x0 + (x1 - x0) * frac;

    const { ctx, chartArea } = chart;
    // Start under the callout's words if the line would run through them.
    const under = calloutBox && x > calloutBox.left - 4 && x < calloutBox.right + 4;
    const lineTop = under ? Math.max(chartArea.top, calloutBox.bottom) + 6 : chartArea.top + 6;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, lineTop);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `700 12px ${FONT_FAMILY}`;
    const labelW = ctx.measureText(text).width;
    const pillPadX = 6;
    const pillW = labelW + pillPadX * 2;
    const pillH = 17;

    const rightPill = { left: x + 5, right: x + 5 + pillW };
    const leftPill = { left: x - 5 - pillW, right: x - 5 };
    const hitsCallout = (box, yTop) => Boolean(
      calloutBox &&
      box.right + 6 > calloutBox.left &&
      box.left - 6 < calloutBox.right &&
      yTop < calloutBox.bottom + 4 &&
      yTop + pillH > calloutBox.top - 2,
    );

    let pillY = lineTop;
    const rightFits = rightPill.right <= chartArea.right - 2;
    const leftFits = leftPill.left >= chartArea.left + 2;

    let putLeft = false;
    if (rightFits && !hitsCallout(rightPill, pillY)) {
      putLeft = false;
    } else if (leftFits && !hitsCallout(leftPill, pillY)) {
      putLeft = true;
    } else {
      // Both sides overlap the callout at the top; drop the pill below it.
      pillY = calloutBox ? Math.min(calloutBox.bottom + 8, chartArea.bottom - pillH - 4) : lineTop + 20;
      putLeft = !rightFits && leftFits;
    }

    const pillX = putLeft ? leftPill.left : rightPill.left;
    ctx.fillStyle = 'rgba(15, 11, 30, 0.88)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 4);
    ctx.fill();
    drawText(ctx, text, pillX + pillPadX, pillY + pillH - 3, {
      size: 12,
      color: 'rgba(255, 255, 255, 0.94)',
      align: 'left',
      baseline: 'bottom',
    });
    ctx.restore();
  }

  // Draws a crisp linear trend line across the first-to-last bar centres,
  // backed by a subtle dark halo so it reads clearly across bright bars.
  function drawTrendLine(chart, trend) {
    const meta = chart.getDatasetMeta(0);
    const count = meta.data.length;
    if (!trend || count < 2) return;

    const { ctx, chartArea, scales } = chart;
    const yScale = scales.y;
    const clampY = (v) => Math.min(Math.max(yScale.getPixelForValue(v), chartArea.top + 4), chartArea.bottom - 3);

    const x0 = meta.data[0].x;
    const y0 = clampY(trend.start);
    const x1 = meta.data[count - 1].x;
    const y1 = clampY(trend.end);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(15, 11, 30, 0.74)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = COLOURS.highlight;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    for (const [cx, cy] of [[x0, y0], [x1, y1]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fillStyle = COLOURS.highlight;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(15, 11, 30, 0.85)';
      ctx.stroke();
    }
    ctx.restore();
  }

  function stackPlugins(opts) {
    return [
      {
        id: 'pesBars',
        beforeDatasetsDraw(chart) {
          const { ctx } = chart;
          const count = chart.getDatasetMeta(0).data.length;
          const radius = opts.radius ?? 4;
          for (let i = 0; i < count; i += 1) {
            const b = stackBounds(chart, i);
            if (!b.ok) continue;
            ctx.save();
            roundedTopRect(ctx, b.left, b.top, b.right, b.bottom, radius);
            ctx.clip();
            chart.data.datasets.forEach((dataset, d) => {
              const bar = chart.getDatasetMeta(d).data[i];
              if (bar?.draw && (dataset.data[i] ?? 0) > 0) bar.draw(ctx);
            });
            // A dark gap between stacked parts, whose colours are close in lightness.
            chart.data.datasets.forEach((dataset, d) => {
              const bar = chart.getDatasetMeta(d).data[i];
              const edge = bar ? Math.max(bar.y, bar.base) : b.bottom;
              if ((dataset.data[i] ?? 0) > 0 && edge < b.bottom - 1) {
                ctx.fillStyle = COLOURS.gap;
                ctx.fillRect(b.left, edge - 0.75, b.right - b.left, 1.5);
              }
            });
            ctx.restore();
            if (opts.totals && b.total > 0) {
              const x = chart.getDatasetMeta(0).data[i].x;
              const label = opts.totalFormat ? opts.totalFormat(b.total, i) : b.total;
              drawText(ctx, label, x, Math.max(b.top - 6, 14), { size: 12, color: '#FFFFFF' });
            }
          }
          if (opts.trend) drawTrendLine(chart, opts.trend);
          if (opts.marks) drawMarks(chart, opts.marks);
          const calloutBox = opts.callout ? drawCallout(chart, opts.callout) : null;
          if (opts.medianLine) drawMedianLine(chart, opts.medianLine, calloutBox);
          return false;
        },
      },
    ];
  }

  PES.charts = {};

  PES.charts.stackedBars = function stackedBars(target, opts) {
    registerPositioner();
    const { fig, canvas } = figure(target, opts.id, opts.height ?? 195, opts);
    if (opts.tile) fig.dataset.tile = opts.tile;

    const topPadding = opts.callout || opts.medianLine || opts.marks?.length ? 28 : opts.totals ? 24 : 8;
    const tooltip = opts.tooltipCallbacks
      ? { ...TOOLTIP, callbacks: opts.tooltipCallbacks }
      : TOOLTIP;

    fig.chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: opts.labels, datasets: opts.datasets },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: topPadding, left: 4, right: 4, bottom: 0 } },
        plugins: {
          legend: { display: false },
          title: { display: false },
          tooltip,
          datalabels: { display: false },
        },
        scales: {
          x: {
            stacked: true,
            border: { color: 'rgba(255, 255, 255, 0.16)' },
            ticks: {
              color: 'rgba(255, 255, 255, 0.78)',
              maxRotation: 0,
              minRotation: 0,
              autoSkip: opts.autoSkip ?? true,
              font: (ctx) => ({
                size: typeof opts.tickSize === 'function' ? opts.tickSize(ctx.chart) : (opts.tickSize ?? 12),
                weight: '600',
                family: FONT_FAMILY,
              }),
              ...(opts.tickCallback ? { callback: opts.tickCallback } : {}),
            },
            grid: { display: false },
          },
          y: {
            display: false,
            stacked: true,
            beginAtZero: true,
            grid: { display: false },
          },
        },
      },
      plugins: stackPlugins(opts),
    });
    return fig;
  };

  // ---- Specific charts ------------------------------------------------------

  // Decade buckets stacked by gender only (PB breakdown lives in the KPI band),
  // keeping the palette readable with crisp totals above every bar.
  PES.charts.ageProfile = function ageProfile(target, profile, { height = 195 } = {}) {
    const datasets = [];
    for (const gender of GENDERS) {
      const data = profile.map((b) => (b[gender]?.pb ?? 0) + (b[gender]?.noPB ?? 0));
      if (data.some((v) => v > 0)) {
        datasets.push({
          label: GENDER_LABELS[gender],
          data,
          backgroundColor: COLOURS.gender[gender],
          stack: 'all',
          barPercentage: 0.74,
          categoryPercentage: 0.82,
        });
      }
    }
    return PES.charts.stackedBars(target, {
      id: 'agegroup-histogram',
      describe: 'Bar chart of participants in each age group, by gender.',
      numbers: {
        caption: 'Participants by age group',
        head: ['Age', ...datasets.map((d) => d.label), 'Total'],
        rows: profile.map((b, i) => {
          const counts = datasets.map((d) => d.data[i]);
          return [b.label, ...counts, counts.reduce((a, c) => a + c, 0)];
        }),
      },
      labels: profile.map((b) => b.label),
      datasets,
      height,
      totals: true,
      autoSkip: false,
      tickSize: (chart) => (chart.width < 320 ? 10 : 12), // narrow phones only
      radius: 4,
    });
  };

  // Finishers per minute of finish time. Highlights either the reader's own
  // minute (on the personal card) or the busiest minute (on the event card),
  // with clean 5-minute x-axis ticks and an optional median reference line.
  PES.charts.finishTimes = function finishTimes(
    target,
    profile,
    {
      id = 'finish-times', height = 195, peak = null, median = null, heading = null,
      countLabel = null, unit = 'Finishers',
    } = {},
  ) {
    const labels = profile.map((b) => String(b.minute));
    const peakIndex = peak && peak.total > 0 ? profile.findIndex((b) => b.minute === peak.minute) : -1;
    const step = profile.length > 16 ? 5 : profile.length > 8 ? 2 : 1;

    const datasets = [{
      label: unit,
      data: profile.map((b) => b.total),
      backgroundColor: profile.map((b, i) => {
        return i === peakIndex ? COLOURS.highlight : 'rgba(96, 165, 250, 0.85)';
      }),
      stack: 'all',
      barPercentage: 0.86,
      categoryPercentage: 0.92,
    }];

    let callout = null;
    if (peakIndex >= 0) {
      callout = { index: peakIndex, text: `Peak: ${peak.total} at ${peak.minute} ${peak.minute === 1 ? 'min' : 'mins'}` };
    }

    let medianLine = null;
    if (median !== null && profile.length >= 2) {
      const firstMin = profile[0].minute;
      const position = (median / 60) - firstMin;
      medianLine = { position, text: `Median ${PES.formatTime(median)}`, peakIndex };
    }

    return PES.charts.stackedBars(target, {
      id,
      heading,
      describe: `Bar chart of ${unit.toLowerCase()} per minute of finish time.${callout ? ` ${callout.text}.` : ''}`,
      numbers: {
        caption: `${unit} per minute of finish time`,
        head: ['Minute', unit],
        rows: profile.map((b) => [`${b.minute}:00 to ${b.minute}:59`, b.total]),
      },
      labels,
      datasets,
      height,
      radius: 2,
      autoSkip: false,
      tickSize: 12,
      tickCallback(value) {
        const min = Number(labels[value]);
        return min % step === 0 ? `${min}m` : '';
      },
      callout,
      medianLine,
      tooltipCallbacks: {
        title: (items) => {
          const b = profile[items[0]?.dataIndex];
          return b ? `${b.minute}:00 – ${b.minute}:59` : '';
        },
        label: (item) => {
          const b = profile[item.dataIndex];
          if (!b) return '';
          if (countLabel) return countLabel(b.total);
          const parts = [
            b.male && `${b.male} M`,
            b.female && `${b.female} F`,
            b.other && `${b.other} Other`,
            b.unknown && `${b.unknown} No barcode`,
          ].filter(Boolean);
          return parts.length
            ? `${b.total} finishers (${parts.join(', ')})`
            : `${b.total} finishers`;
        },
      },
    });
  };

  // A plain single-series bar chart: event history, months of the year.
  // A null in `data` means no value: it has no bar, and the table says so.
  // `marks` picks bars out: [{ index, text, note }], most important first, with
  // `text` drawn above the bar and `note` added to the table and hover label.
  PES.charts.simpleBars = function simpleBars(
    target,
    {
      id, labels, data, title = null, label = null, height = 220, totals = false, tickSize = 12, colour = COLOURS.bar,
      trend = null, totalFormat = null, tooltipCallbacks = null, by = 'group', marks = [], detail = '',
    },
  ) {
    const name = label ?? title ?? 'Count';
    const format = totalFormat ?? ((v) => Number(v).toLocaleString('en-GB'));
    const noted = (i, words) => [words, marks.find((m) => m.index === i)?.note].filter(Boolean).join(', ');
    return PES.charts.stackedBars(target, {
      id,
      heading: title,
      describe: `Bar chart of ${name.toLowerCase()} by ${by}.${detail ? ` ${detail}` : ''}`,
      numbers: {
        caption: `${name} by ${by}`,
        head: [by[0].toUpperCase() + by.slice(1), name],
        rows: data.map((v, i) => [[labels[i]].flat().join(', '), v === null ? 'none' : noted(i, format(v, i))]),
      },
      labels,
      datasets: [{ label: name, data: data.map((v) => v ?? 0), backgroundColor: marks.length ? data.map((_, i) => (marks.some((m) => m.index === i) ? COLOURS.highlight : colour)) : colour, stack: 'all' }],
      height,
      totals,
      tickSize,
      radius: 3,
      trend,
      marks,
      totalFormat,
      tooltipCallbacks: tooltipCallbacks ?? (marks.length ? { label: (item) => noted(item.dataIndex, `${name}: ${format(item.raw, item.dataIndex)}`) } : null),
    });
  };

  // Every run over time as a dot, course PBs picked out, and a line through
  // the rolling median so the trend shows through week-to-week noise.
  // points: [{ x: epoch ms, y, highlight, clamped, run }]; line: [{ x, y }].
  // `limit` is where outliers are drawn (as triangles) instead of their value.
  PES.charts.timeline = function timeline(
    target,
    { id, points, line, height = 240, reverse = false, limit = null, format = String, tooltipLabel = null, lineLabel = 'Typical', label = 'Value', highlightLabel = '' },
  ) {
    registerPositioner();
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dayText = (x) => {
      const d = new Date(x);
      return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    };
    const { fig, canvas } = figure(target, id, height, {
      describe: `Scatter chart of ${label.toLowerCase()} for ${points.length} ${points.length === 1 ? 'run' : 'runs'}, with a line for the typical ${label.toLowerCase()}.`,
      numbers: {
        caption: `${label} of every run`,
        head: ['Date', label, ...(highlightLabel ? [highlightLabel] : [])],
        rows: points.map((p) => [dayText(p.x), format(p.y), ...(highlightLabel ? [p.highlight ? 'Yes' : 'No'] : [])]),
      },
    });

    const clamp = (v) => (limit === null ? v : reverse ? Math.min(v, limit) : Math.max(v, limit));
    const ys = points.map((p) => clamp(p.y));
    const pad = (Math.max(...ys) - Math.min(...ys) || 1) * 0.06;
    const lo = Math.min(...ys) - pad;
    const hi = Math.max(...ys) + pad;
    const shown = points.map((p) => ({ ...p, y: clamp(p.y), clamped: clamp(p.y) !== p.y }));

    const xs = points.map((p) => p.x);
    const day = 86400000;
    const xMin = Math.min(...xs) - 10 * day;
    const xMax = Math.max(...xs) + 10 * day;
    const multiYear = new Date(xMax).getUTCFullYear() > new Date(xMin).getUTCFullYear();

    const dot = (p) => (p.highlight ? COLOURS.highlight : 'rgba(96, 165, 250, 0.8)');
    fig.chart = new Chart(canvas, {
      type: 'scatter',
      data: {
        datasets: [
          {
            type: 'line',
            label: lineLabel,
            data: line.map((p) => ({ x: p.x, y: clamp(p.y) })),
            borderColor: 'rgba(255, 255, 255, 0.85)',
            borderWidth: 2,
            pointRadius: 0,
            pointHitRadius: 0,
            tension: 0.35,
            order: 0,
          },
          {
            label: 'Runs',
            data: shown,
            backgroundColor: shown.map(dot),
            borderColor: shown.map((p) => (p.highlight ? 'rgba(15, 11, 30, 0.85)' : 'transparent')),
            borderWidth: 1,
            pointRadius: shown.map((p) => (p.highlight ? 5 : 3.5)),
            pointHoverRadius: shown.map((p) => (p.highlight ? 7 : 5.5)),
            pointStyle: shown.map((p) => (p.clamped ? 'triangle' : 'circle')),
            rotation: reverse ? 180 : 0,
            order: 1,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 6, left: 0, right: 8, bottom: 0 } },
        plugins: {
          legend: { display: false },
          title: { display: false },
          datalabels: { display: false },
          tooltip: {
            ...TOOLTIP,
            filter: (item) => item.datasetIndex === 1,
            callbacks: {
              title: (items) => dayText(items[0]?.raw?.x),
              label: (item) => (tooltipLabel ? tooltipLabel(item.raw) : format(item.raw.y)),
            },
          },
        },
        scales: {
          x: {
            type: 'linear',
            min: xMin,
            max: xMax,
            border: { color: 'rgba(255, 255, 255, 0.16)' },
            grid: { color: 'rgba(255, 255, 255, 0.07)' },
            afterBuildTicks(axis) {
              // Year starts across several years; month starts within one.
              const ticks = [];
              const start = new Date(xMin);
              let y = start.getUTCFullYear();
              let m = multiYear ? 0 : start.getUTCMonth();
              for (;;) {
                const t = Date.UTC(y, m, 1);
                if (t > xMax) break;
                if (t >= xMin) ticks.push({ value: t });
                if (multiYear) y += 1;
                else if (++m > 11) { m = 0; y += 1; }
              }
              axis.ticks = ticks;
            },
            ticks: {
              color: 'rgba(255, 255, 255, 0.78)',
              maxRotation: 0,
              font: { size: 12, weight: '600', family: FONT_FAMILY },
              callback: (value) => {
                const d = new Date(value);
                return multiYear ? d.getUTCFullYear() : MONTHS[d.getUTCMonth()];
              },
            },
          },
          y: {
            reverse,
            min: lo,
            max: hi,
            border: { display: false },
            grid: { color: 'rgba(255, 255, 255, 0.07)' },
            ticks: {
              color: 'rgba(255, 255, 255, 0.62)',
              maxTicksLimit: 6,
              font: { size: 12, family: FONT_FAMILY },
              callback: (value) => format(value),
            },
          },
        },
      },
    });
    return fig;
  };

  // Once per page, before drawing: data labels are opt-in per chart.
  PES.charts.setUp = function setUp() {
    if (typeof ChartDataLabels !== 'undefined') {
      Chart.register(ChartDataLabels);
      Chart.defaults.set('plugins.datalabels', { display: false });
    }
  };

  PES.charts.COLOURS = COLOURS;
})(typeof globalThis !== 'undefined' ? globalThis : self);
