// Posters: a second style for some cards, one bold picture instead of tiles.
//
// A poster is drawn straight onto a canvas in its own units, 1080 wide and as
// tall as the image size asks for. What you see is the image itself, so copying
// one never goes near html2canvas and the page's CSS cannot spoil it.
//
// Each poster is { altText, numbers, filename, paint(ctx, height, view, width) }.
// One that isn't always 1080 wide also has shape(size, room), giving its
// [width, height] when there are `room` screen pixels to show it in.
// `paint` returns a function giving the words for a point, used for the hover
// label; its `eventAt`, if it has one, gives the event a click there goes to.
// `view` is for pictures that move, and is left out for a copied image.
// Takes numbers from stats.js only; never names.
(function (global) {
  'use strict';

  const PES = global.PES;
  const W = 1080;
  const MARGIN = 64;
  const INNER = W - MARGIN * 2;
  const TAU = Math.PI * 2;
  const DAY = 86400000;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // 34 units is the smallest text allowed: a phone feed shows the image about
  // 390px wide, where 34 comes out at 12px.
  const SMALL = 34;
  const INK = '#F8FAFC';
  const SOFT = '#D5CDEE';
  const GROUND = '#2B234E';
  const APRICOT = '#FFA300';
  const GREEN = '#4ADE80';
  const VIOLET = '#A78BFA';

  const n = (v) => Number(v ?? 0).toLocaleString('en-GB');
  const plural = (count, one, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;
  const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);

  // ---- Drawing helpers -------------------------------------------------------

  // Writes text and returns its width. With `max`, shrinks to fit that width.
  function write(ctx, value, x, y, size, { weight = 400, fill = INK, align = 'left', max = Infinity, spacing = 0 } = {}) {
    const text = String(value);
    let fitted = size;
    const setFont = () => {
      ctx.font = `${weight} ${fitted}px ${FONT_FAMILY}`;
      ctx.letterSpacing = `${(spacing * fitted) / size}px`;
    };
    setFont();
    while (ctx.measureText(text).width > max && fitted > SMALL) {
      fitted -= 1;
      setFont();
    }
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = fill;
    // The last resort for a very long name: squeeze it rather than cut it off.
    if (Number.isFinite(max)) ctx.fillText(text, x, y, max);
    else ctx.fillText(text, x, y);
    return Math.min(ctx.measureText(text).width, max);
  }

  function dot(ctx, x, y, r, fill) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function ring(ctx, x, y, r, stroke, width) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function background(ctx, height, width = W) {
    const wash = ctx.createLinearGradient(0, 0, width * 0.25, height);
    wash.addColorStop(0, '#322A5C');
    wash.addColorStop(1, '#231C42');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);
  }

  // The poster's title, its news, and sometimes a small line for when it was.
  function heading(ctx, title, headline, when = '') {
    write(ctx, title, MARGIN, 116, 64, { weight: 800, fill: APRICOT, max: INNER, spacing: -1.5 });
    write(ctx, headline, MARGIN, 170, 38, { max: INNER });
    if (when) write(ctx, when, MARGIN, 218, SMALL, { fill: SOFT, max: INNER });
  }

  // The three big numbers along the bottom: [[value, label], ...]. A `note`
  // under them, right-aligned, belongs to the last.
  function figures(ctx, height, list, note = '') {
    const columns = [[64, 304], [392, 328], [744, 272]];
    const low = height - (note ? 84 : 42);
    list.forEach(([value, label], i) => {
      const [x, max] = columns[i];
      write(ctx, value, x, low - 46, 68, { weight: 800, fill: i === 0 ? APRICOT : INK, max, spacing: -2 });
      write(ctx, label, x, low, SMALL, { fill: SOFT, max });
    });
    if (note) write(ctx, note, W - MARGIN, height - 40, SMALL, { align: 'right', max: INNER });
  }

  function star(ctx, x, y, size, fill) {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 ? size * 0.45 : size;
      const a = (i / 10) * TAU - TAU / 4;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  // ---- Tree rings: an event's history ----------------------------------------
  // Angle is the week of the year, January at the top. Every finisher takes up
  // the same area of wood, so a ring's area is that year's finishes.

  const SLOTS = 52;
  const PITH = 16;

  function slotOf(iso) {
    const day = (utc(iso) - Date.UTC(Number(iso.slice(0, 4)), 0, 1)) / DAY;
    return Math.min(SLOTS - 1, Math.floor(day / 7));
  }

  // A bell-shaped average over nine weeks, so one wet Saturday leaves no notch.
  function smooth(values) {
    return values.map((_, i) => {
      let total = 0;
      let weight = 0;
      for (let j = -4; j <= 4; j += 1) {
        const w = Math.exp((-j * j) / 6);
        total += w * values[(i + j + SLOTS) % SLOTS];
        weight += w;
      }
      return total / weight;
    });
  }

  function woodOf(r) {
    const wood = (test) => {
      const slots = Array(SLOTS).fill(0);
      for (const e of r.events) if (test(e)) slots[slotOf(e.date)] += e.finishers;
      return smooth(slots);
    };
    // A year still being run is smoothed only over the weeks it has had, or its
    // ring would creep into weeks to come. Those take the value of the nearer
    // end, which is never seen but keeps both ends of the ring square.
    const latest = r.perYear.at(-1).year;
    const reached = r.stopsAt ? slotOf(r.stopsAt) : SLOTS - 1;
    const growing = () => {
      const weeks = Array(SLOTS).fill(0);
      for (const e of r.events) if (e.date.startsWith(latest)) weeks[slotOf(e.date)] += e.finishers;
      return wood((e) => e.date.slice(0, 4) < latest).map((before, i) => {
        const at = i <= reached ? i : (i - reached < SLOTS - i ? reached : 0);
        let total = 0;
        let weight = 0;
        for (let j = Math.max(0, at - 4); j <= Math.min(reached, at + 4); j += 1) {
          const w = Math.exp(-((j - at) ** 2) / 6);
          total += w * weeks[j];
          weight += w;
        }
        return before + total / weight;
      });
    };
    const whole = r.stopsAt ? growing() : wood(() => true);
    return { wood, whole, most: Math.max(...whole), latest, reached };
  }

  function trunk(r, cx, cy, radius) {
    const { wood, whole, most, latest, reached } = woodOf(r);
    const scale = (radius * radius - PITH * PITH) / most;
    const edgeOf = (values) => values.map((v) => Math.sqrt(PITH * PITH + scale * v));
    const edge = (test) => edgeOf(wood(test));
    const point = (radii, i) => {
      const a = ((i + 0.5) / SLOTS) * TAU - TAU / 4;
      const d = radii[(i + SLOTS) % SLOTS];
      return [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
    };
    // A smooth curve through the edge from one slot to another.
    const trace = (ctx, radii, from, to) => {
      ctx.beginPath();
      ctx.moveTo(...point(radii, from));
      for (let i = from; i < to; i += 1) {
        const [a, b, c, d] = [point(radii, i - 1), point(radii, i), point(radii, i + 1), point(radii, i + 2)];
        ctx.bezierCurveTo(
          b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6,
          c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6,
          c[0], c[1],
        );
      }
    };
    const rings = r.perYear.map((y) => (y.year === latest
      ? { ...y, radii: edgeOf(whole), until: reached + 1 }
      : { ...y, radii: edge((e) => e.date.slice(0, 4) <= y.year), until: SLOTS }));
    // Is this point within a year's edge? Slots sit half a step on from the top.
    const inside = (year, x, y) => {
      const week = (((Math.atan2(y - cy, x - cx) + TAU / 4 + TAU) % TAU) / TAU) * SLOTS;
      if (week > year.until) return false;
      const at = week - 0.5;
      const low = Math.floor(at);
      const a = year.radii[(low + SLOTS) % SLOTS];
      return Math.hypot(x - cx, y - cy) <= a + (year.radii[(low + 1) % SLOTS] - a) * (at - low);
    };
    return { edge, point, trace, inside, rings };
  }

  const OLD_WOOD = [84, 62, 138];
  const NEW_WOOD = [205, 190, 240];
  const LATEST_WOOD = [255, 163, 0]; // APRICOT
  const BACKGROUND = [50, 42, 92]; // the paler end of the wash
  const rgb = (parts) => `rgb(${parts.join(', ')})`;

  const lightness = (parts) => {
    const [r, g, b] = parts.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  const contrast = (a, b) => {
    const [dark, light] = [lightness(a), lightness(b)].sort((x, y) => x - y);
    return (light + 0.05) / (dark + 0.05);
  };

  // The wood `t` of the way from oldest (0) to newest (1). `ink` is for words on
  // it, at least 4.5:1. `scar` is for breaks, drawn half see-through: white,
  // until the wood is too pale for that to show at 2:1, then black.
  PES.ringColours = function ringColours(t) {
    const wood = OLD_WOOD.map((v, i) => Math.round(v + (NEW_WOOD[i] - v) * t));
    const light = lightness(wood);
    const halfWhite = lightness(wood.map((v) => (v + 255) / 2));
    return {
      wood,
      ink: light > 0.179 ? [0, 0, 0] : [255, 255, 255],
      scar: (halfWhite + 0.05) / (light + 0.05) >= 2 ? [255, 255, 255] : [0, 0, 0],
    };
  };

  // `full` is the same event's whole life, if this picture is being wound back
  // through it. Then `view.fit` runs from 0, drawn to the full trunk's scale so
  // that rings are taken away and the rest stay put, to 1, filling the frame.
  PES.ringsPoster = function ringsPoster(r, full = null) {
    const share = full ? woodOf(r).most / woodOf(full).most : 1;

    function paint(ctx, height, { fit = 1 } = {}) {
      background(ctx, height);
      heading(ctx, r.name, r.headline);

      // Month names ride just outside the bark, clear of the words above and below.
      const top = 214;
      const room = height - 175 - 14 - top;
      const nameRadius = Math.min(430, room / 2);
      const radius = nameRadius - 38;
      const cx = W / 2;
      const cy = top + nameRadius + Math.max(0, room - nameRadius * 2 - 90) / 2;
      const toScale = Math.sqrt(PITH * PITH + (radius * radius - PITH * PITH) * share);
      const { edge, point, trace, inside, rings } = trunk(r, cx, cy, toScale + (radius - toScale) * fit);
      const from = (angle, d) => [cx + Math.cos(angle) * d, cy + Math.sin(angle) * d];
      const line = (a, b, colour, width) => {
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.lineCap = 'butt';
        ctx.stroke();
      };

      // Newest first, so each older ring is drawn on top of it.
      const colours = rings.map((_, i) => PES.ringColours(i / Math.max(rings.length - 1, 1)));
      for (let i = rings.length - 1; i >= 0; i -= 1) {
        ctx.save();
        if (rings[i].until < SLOTS) {
          // Cut it off square at 1 January and at its latest week.
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, W, -TAU / 4, (rings[i].until / SLOTS) * TAU - TAU / 4);
          ctx.closePath();
          ctx.clip();
        }
        trace(ctx, rings[i].radii, 0, SLOTS);
        ctx.closePath();
        ctx.fillStyle = i === rings.length - 1 ? APRICOT : rgb(colours[i].wood);
        ctx.fill();
        ctx.strokeStyle = GROUND;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // The months: a faint ray through the wood where each one starts, as real
      // wood has, a mark outside it, and the name between them.
      const angleOf = (dayOfYear) => (dayOfYear / 365) * TAU - TAU / 4;
      const starts = [...MONTHS.keys(), 12].map((m) => (Date.UTC(2025, m, 1) - Date.UTC(2025, 0, 1)) / DAY);
      const names = MONTHS.map((name, m) => {
        line(from(angleOf(starts[m]), PITH * 2.5), from(angleOf(starts[m]), radius + 8), 'rgba(43, 35, 78, 0.38)', 2.5);
        line(from(angleOf(starts[m]), radius + 14), from(angleOf(starts[m]), radius + 34), 'rgba(255, 255, 255, 0.45)', 3);
        const [x, y] = from(angleOf((starts[m] + starts[m + 1]) / 2), nameRadius);
        write(ctx, name, x, y + 12, SMALL, { weight: 600, align: 'center', fill: SOFT });
        return [x, y];
      });

      const missesNames = (a, b) => [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].every((t) =>
        names.every(([x, y]) => Math.abs(a[0] + (b[0] - a[0]) * t - x) > 42 || Math.abs(a[1] + (b[1] - a[1]) * t - y) > 26));

      const spot = (iso) => [rings.find((y) => iso.startsWith(y.year)), slotOf(iso)];

      // Year names, on rings wide enough to hold one. They start in the part of
      // the year furthest from any record, then try further round, as a name
      // that spills off its ring has to be readable on what is there instead.
      const space = (slot) => Math.min(SLOTS, ...r.records.map((e) => {
        const apart = Math.abs(slotOf(e.date) - slot);
        return Math.min(apart, SLOTS - apart);
      }));
      const labelSlot = [50, 46, 42, 38, 34].reduce((a, b) => (space(b) > space(a) && space(a) < 4 ? b : a));
      const slots = Array.from({ length: SLOTS }, (_, i) => (labelSlot + (i % 2 ? -1 : 1) * Math.ceil(i / 2) + SLOTS) % SLOTS);
      const behind = (x, y) => {
        const i = rings.findIndex((ring) => inside(ring, x, y));
        if (i < 0) return BACKGROUND;
        return i === rings.length - 1 ? LATEST_WOOD : colours[i].wood;
      };
      const placed = [];
      rings.slice(0, -1).forEach((y, i) => {
        const { ink } = colours[i];
        for (const slot of slots) {
          const [inner, outer] = [rings[i - 1]?.radii[slot] ?? PITH, y.radii[slot]];
          const [x, yy] = from(((slot + 0.5) / SLOTS) * TAU - TAU / 4, (inner + outer) / 2);
          if (outer - inner <= 46 || (slot !== labelSlot && space(slot) < 3)) continue;
          if (placed.some(([px, py]) => Math.abs(px - x) < 92 && Math.abs(py - yy) < 34)) continue;
          if (![-42, 0, 42].every((dx) => [-14, 14].every((dy) => contrast(ink, behind(x + dx, yy + dy)) >= 4.5))) continue;
          placed.push([x, yy]);
          write(ctx, y.year, x, yy + 12, SMALL, { weight: 700, align: 'center', fill: rgb(ink) });
          break;
        }
      });

      const lowLabel = Math.min(height - 236, cy + nameRadius + 60);
      write(ctx, 'One ring a year', MARGIN, lowLabel, SMALL, { fill: SOFT });
      if (r.records.length) {
        dot(ctx, MARGIN + 8, lowLabel + 30, 8, '#FFFFFF');
        write(ctx, 'new record', MARGIN + 28, lowLabel + 42, SMALL, { fill: SOFT });
      }

      // A break leaves a scar where no wood grew. They are all drawn; there is
      // room to name the longest, and the hover label dates the rest.
      const scars = r.gaps.map((g) => {
        // Just inside the edge, so all of the line lies on that year's wood.
        const radii = edge((e) => e.date <= g.from).map((v) => Math.max(v - 5, 0));
        const { scar } = colours[rings.findIndex((y) => g.from.startsWith(y.year))];
        const begin = slotOf(g.from) + 1;
        let end = slotOf(g.to) - 1;
        if (end <= begin) end += SLOTS;
        trace(ctx, radii, begin, end);
        ctx.strokeStyle = `rgba(${scar.join(', ')}, 0.5)`;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.stroke();
        return { g, begin, end, radii };
      });
      if (scars.length) {
        const { g, begin, end, radii } = scars.reduce((a, b) => (b.g.weeks > a.g.weeks ? b : a));
        // Leave from wherever on the scar misses the months' names.
        const words = [W - 210, lowLabel - 38];
        const leave = [0.72, 0.6, 0.85, 0.45, 0.95, 0.3].map((t) => point(radii, Math.round(begin + (end - begin) * t)));
        line(leave.find((p) => missesNames(p, words)) ?? leave[0], words, 'rgba(255, 255, 255, 0.5)', 3);
        write(ctx, 'No events', W - MARGIN, lowLabel, SMALL, { weight: 700, align: 'right' });
        write(ctx, `${PES.formatDate(g.from, { month: true })} to ${PES.formatDate(g.to, { month: true })}`, W - MARGIN, lowLabel + 42, SMALL, { fill: SOFT, align: 'right' });
      }

      // A small dot on its own ring for each time the record was broken, and a
      // larger one, with its figures, for the record itself.
      const marker = ([x, y], size) => {
        dot(ctx, x, y, size, '#FFFFFF');
        ring(ctx, x, y, size, GROUND, size * 0.36);
      };
      const markOf = (e) => {
        const [year, slot] = spot(e.date);
        return point(year.radii, slot);
      };
      const spots = r.records.map((e) => ({ at: markOf(e), e }));
      // A long history can hold dozens, most of them near the middle.
      const small = Math.max(4, Math.min(7, 7 * Math.sqrt(25 / Math.max(spots.length, 1))));
      for (const { at } of spots) marker(at, small);

      const place = markOf(r.record);
      const right = place[0] >= cx;
      const side = right ? -1 : 1;
      const labelX = right ? W - MARGIN : MARGIN;
      const labelY = Math.max(254, cy - nameRadius - 20);
      const align = right ? 'right' : 'left';
      const width = write(ctx, `Record: ${n(r.record.finishers)}`, labelX, labelY, SMALL, { weight: 700, align });
      write(ctx, PES.formatDate(r.record.date), labelX, labelY + 42, SMALL, { fill: SOFT, align });
      // Join the words to the day, but never across the trunk or a month's name.
      // A record from summer or an older year is out of reach, so there a
      // matching dot beside the words does the job.
      const inWood = (x, y) => rings.some((year) => inside(year, x, y));
      const clear = (a) => missesNames(a, place) &&
        [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9].every((t) => !inWood(a[0] + (place[0] - a[0]) * t, a[1] + (place[1] - a[1]) * t));
      const start = [[labelX + side * (width + 14), labelY - 10], [labelX + side * 40, labelY + 60]].find(clear);
      if (start) line(start, place, '#FFFFFF', 3);
      else marker([labelX + side * (width + 22), labelY - 12], 11);
      marker(place, 11);

      const last = r.perYear.at(-1);
      figures(ctx, height, [
        [n(last.finishes), r.stopsAt ? `in ${last.year}, by ${PES.formatDate(r.stopsAt).replace(/ \d{4}$/, '')}` : `finishes in ${last.year}`],
        [n(r.finishes), 'finishes in all'],
        [n(r.events.length), r.events.length === 1 ? 'event' : 'events'],
      ]);

      const recordAt = (x, y) => spots.find(({ at }) => Math.hypot(at[0] - x, at[1] - y) <= 16);
      const wordsAt = (x, y) => {
        const record = recordAt(x, y);
        if (record) return `New record: ${n(record.e.finishers)} on ${PES.formatDate(record.e.date)}`;
        const near = (s) => Array.from({ length: (s.end - s.begin) * 4 + 1 }, (_, i) => s.begin + i / 4).some((slot) => {
          const low = Math.floor(slot);
          const [a, b] = [point(s.radii, low), point(s.radii, low + 1)];
          return Math.hypot(a[0] + (b[0] - a[0]) * (slot - low) - x, a[1] + (b[1] - a[1]) * (slot - low) - y) <= 12;
        });
        const scar = scars.find(near);
        if (scar) return `No events for ${plural(scar.g.weeks, 'week')}: ${PES.formatDate(scar.g.from)} to ${PES.formatDate(scar.g.to)}`;
        const hit = rings.find((year) => inside(year, x, y));
        return hit ? `${hit.year}: ${plural(hit.events, 'event')}, ${plural(hit.finishes, 'finish', 'finishes')}` : null;
      };
      return Object.assign(wordsAt, { eventAt: (x, y) => recordAt(x, y)?.e.number ?? null });
    }

    return {
      altText: PES.ringsAltText(r),
      filename: `parkrun-rings-${r.allTime ? 'all-time' : r.year}.png`,
      numbers: [{
        caption: 'Finishes by year',
        head: ['Year', 'Events', 'Finishes', 'Average', 'Biggest'],
        rows: r.perYear.map((y) => [y.year, n(y.events), n(y.finishes), n(y.average), n(y.biggest)]),
      }, {
        caption: r.records.length ? 'Times the attendance record was broken' : 'Biggest crowd',
        head: ['Date', 'Finishers'],
        rows: (r.records.length ? r.records : [r.record]).map((e) => [PES.formatDate(e.date), n(e.finishers)]),
        events: r.records.map((e) => e.number),
      }, ...(r.gaps.length
        ? [{
            caption: 'Breaks of 8 weeks or more',
            head: ['Last event', 'Next event', 'Weeks between'],
            rows: r.gaps.map((g) => [PES.formatDate(g.from), PES.formatDate(g.to), n(g.weeks)]),
          }]
        : [])],
      paint,
    };
  };

  // ---- My Saturdays: a runner's year, one circle for each parkrun -------------

  const KIND_COLOURS = { home: APRICOT, new: GREEN, before: VIOLET };
  const KIND_WORDS = { home: 'Home', new: 'New place', before: 'Been before' };

  PES.saturdaysPoster = function saturdaysPoster(s) {
    const runDays = s.months.flat().filter((d) => d.run);

    function paint(ctx, height) {
      background(ctx, height);
      heading(ctx, `My parkrun ${s.year}`, s.headline);

      const top = 268;
      const rowHeight = Math.min(100, (height - 246 - top) / 11);
      const startY = top + (height - 246 - top - rowHeight * 11) / 2;
      const widest = Math.max(5, ...s.months.map((days) => days.length));
      const pitch = Math.min(98, 520 / (widest - 1));
      const r = Math.min(31, rowHeight * 0.42, pitch * 0.42);
      const circles = [];

      s.months.forEach((days, m) => {
        const y = startY + m * rowHeight;
        write(ctx, MONTHS[m], MARGIN, y + 12, SMALL, { weight: 600, fill: SOFT });
        days.forEach((day, i) => {
          const x = 212 + i * pitch;
          circles.push({ x, y, day });
          if (!day.run) {
            ring(ctx, x, y, r * 0.3, '#8F80C9', 4);
            return;
          }
          dot(ctx, x, y, r, KIND_COLOURS[day.run.kind]);
          if (day.run.coursePB) star(ctx, x, y, r * 0.58, '#231C42');
        });
      });

      const key = Object.keys(KIND_WORDS).filter((kind) => s.kinds[kind] > 0)
        .map((kind) => ({ value: s.kinds[kind], label: KIND_WORDS[kind], mark: (x, y) => dot(ctx, x, y, 22, KIND_COLOURS[kind]) }));
      if (s.coursePBs) {
        key.push({ value: s.coursePBs, label: s.coursePBs === 1 ? 'Course PB' : 'Course PBs', mark: (x, y) => star(ctx, x, y, 24, '#FFFFFF') });
      }
      key.forEach(({ value, label, mark }, i) => {
        const y = startY + 32 + i * 124;
        mark(800, y);
        write(ctx, n(value), 838, y - 4, 52, { weight: 800 });
        write(ctx, label, 838, y + 38, SMALL, { fill: SOFT });
      });

      figures(ctx, height, [
        [n(s.runs), s.runs === 1 ? 'parkrun' : 'parkruns'],
        [n(s.places), s.places === 1 ? 'place' : 'places'],
        [PES.formatDuration(s.totalTime), 'on the course'],
      ]);

      return (x, y) => {
        const hit = circles.find((c) => Math.hypot(x - c.x, y - c.y) <= Math.min(pitch, rowHeight) / 2);
        if (!hit) return null;
        const date = PES.formatDate(hit.day.date);
        const { run } = hit.day;
        return run ? `${date}: ${run.event}, ${PES.formatTime(run.time)}${run.coursePB ? ', course PB' : ''}` : `${date}: no run`;
      };
    }

    return {
      altText: PES.saturdaysAltText(s),
      filename: `my-parkrun-${s.juniorsOnly ? 'sundays' : 'saturdays'}-${s.year}.png`,
      numbers: {
        caption: `My parkruns in ${s.year}`,
        head: ['Date', 'Parkrun', 'Time', 'Visit', 'Course PB'],
        rows: runDays.map(({ date, run }) => [PES.formatDate(date), run.event, PES.formatTime(run.time), KIND_WORDS[run.kind], run.coursePB ? 'Yes' : 'No']),
      },
      paint,
    };
  };

  // ---- The crowd's colours, vests and tables, for picture.js -------------------

  const CROWD_COLOURS = { pb: APRICOT, first: GREEN, rest: '#9C8DD6' };
  const CROWD_ORDER = { pb: 0, first: 1, rest: 2, unknown: 3 };

  // parkrun's own vest colours, in the order they stand: the Run Director at the
  // front, tail walkers last. There is no key, because parkrunners know them.
  const VESTS = [
    ['rd', '#2E6BFF', 'Run Director'],
    ['volunteer', '#FF5CA8', 'volunteer'],
    ['parkwalker', '#9ADFFF', 'parkwalker'],
    ['tail', '#FF6F1F', 'tail walker'],
  ];

  function vest(ctx, x, y, size, colour, isRD) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.beginPath();
    for (const [px, py] of [[-11, -21], [-5, -21], [0, -7], [5, -21], [11, -21], [8, -9], [11.5, -2], [11.5, 21], [-11.5, 21], [-11.5, -2], [-8, -9]]) ctx.lineTo(px, py);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    // Dark blue on purple is hard to see, so it gets a white edge and pale tape.
    if (isRD) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.fillStyle = isRD ? '#E9EDF5' : '#4A4460';
    ctx.fillRect(-11.5, 3, 23, 4.5);
    ctx.fillRect(-11.5, 12, 23, 4.5);
    ctx.restore();
  }

  // One row, `left` to `left + width`, with a wider gap where the colour changes.
  // `loose` is how far apart vests may stand, in vests, so a few stay together.
  function lineUp(vests, left = MARGIN, width = INNER, loose = Infinity) {
    const team = VESTS.flatMap(([role, colour, word]) => Array(vests[role]).fill({ role, colour, tip: plural(vests[role], word) }));
    if (team.length === 0) return [];
    const extra = 0.45;
    const changes = team.filter((v, i) => i > 0 && v.role !== team[i - 1].role).length;
    const units = team.length - 1 + extra * changes;
    const size = Math.min(1.6, width / (units + 1) / 27.5);
    const half = 12 * size;
    const step = units ? Math.min((width - 2 * half) / units, 27.5 * size * loose) : 0;
    let x = left + half;
    return team.map((v, i) => {
      if (i > 0) x += step * (v.role === team[i - 1].role ? 1 : 1 + extra);
      return { ...v, x, size };
    });
  }

  // A crowd as tables: finishers in whole minutes, however the picture is drawn,
  // and the volunteers by vest.
  function crowdTables(c, { milestones = true } = {}) {
    const showMilestones = milestones && c.milestones > 0;
    const byMinute = new Map();
    for (const f of c.crowd) {
      const minute = Math.floor(f.time / 60);
      const row = byMinute.get(minute) ?? { total: 0, pb: 0, first: 0, milestone: 0, unknown: 0, me: false };
      row.total += 1;
      if (f.kind !== 'rest') row[f.kind] += 1;
      if (f.milestone !== null) row.milestone += 1;
      row.me = row.me || f.me;
      byMinute.set(minute, row);
    }
    const tables = [{
      caption: `Finishers per minute of finish time${c.noBarcode ? '. No barcode means no time, so those are placed by finishing position' : ''}`,
      head: ['Minute', 'Finishers', 'PBs', 'First timers', ...(showMilestones ? ['Milestones'] : []), ...(c.noBarcode ? ['No barcode'] : [])],
      rows: [...byMinute].map(([m, row]) => [
        `${m}:00 to ${m}:59${row.me ? ' (me)' : ''}`, row.total, row.pb, row.first, ...(showMilestones ? [row.milestone] : []), ...(c.noBarcode ? [row.unknown] : []),
      ]),
      events: [...byMinute.keys()],
      goLabel: (_m, label) => `Go to first result in ${label.replace(/ \(me\)$/, '')}`,
    }];
    const present = VESTS.filter(([role]) => c.vests[role] > 0);
    if (present.length) {
      tables.push({
        caption: 'Volunteers by vest',
        head: ['Role', 'Volunteers'],
        rows: present.map(([role, , word]) => [word[0].toUpperCase() + word.slice(1), n(c.vests[role])]),
      });
    }
    return tables;
  }

  // Shared with picture.js, which draws the results page's own poster.
  PES.posterKit = { write, dot, ring, background, vest, lineUp, lively, crowdTables, n, plural, CROWD_COLOURS, CROWD_ORDER, SMALL, INK, SOFT, APRICOT };

  // ---- My runs at one event: a line for each run, clockwise, longer is faster --

  // How far out each time reaches: 1 for the fastest, 0 for the slowest worth
  // drawing. That doesn't start from zero, so `marks` gives round times to print
  // on the picture. At least four minutes are covered, or the few seconds
  // between someone's steady runs would look like a lot.
  PES.runScale = function runScale(s) {
    const fast = s.fastest.time;
    const slow = Math.max(s.timeLimit, fast + 240);
    const step = [15, 30, 60, 120, 300, 600].find((v) => (slow - fast) / v <= 5) ?? 1200;
    const marks = [];
    for (let t = Math.ceil(fast / step) * step; t < slow; t += step) marks.push(t);
    return { marks: marks.slice(0, 5), reach: (time) => Math.max(0, Math.min(1, (slow - time) / (slow - fast))) };
  };

  // Fewer lines than this don't make a picture.
  PES.MIN_RUN_LINES = 10;

  PES.runsPoster = function runsPoster(s, event) {
    const { marks, reach } = PES.runScale(s);

    function paint(ctx, height) {
      background(ctx, height);
      heading(ctx, `My runs at ${event}`, s.headline);

      const top = 215;
      const bottom = height - 200;
      const cx = W / 2;
      const cy = (top + bottom) / 2;
      const outer = Math.min(400, (bottom - top) / 2 - 50);
      const inner = outer * 0.36;
      const radiusOf = (time) => inner + 12 + reach(time) * (outer - inner - 12);
      // The first and last runs meet at the top, leaving a gap for the scale.
      const gap = TAU * 0.11;
      const angleOf = (i) => gap / 2 + ((i + 0.5) / s.runs) * (TAU - gap) - TAU / 4;
      const at = (a, d) => [cx + Math.cos(a) * d, cy + Math.sin(a) * d];

      for (const time of marks) ring(ctx, cx, cy, radiusOf(time), 'rgba(255, 255, 255, 0.2)', 2);

      ctx.lineCap = 'butt';
      ctx.lineWidth = Math.max(2, Math.min(16, ((TAU - gap) * inner * 1.25) / s.runs));
      s.series.forEach((run, i) => {
        ctx.beginPath();
        ctx.moveTo(...at(angleOf(i), inner));
        ctx.lineTo(...at(angleOf(i), radiusOf(run.time)));
        ctx.strokeStyle = run.coursePB ? APRICOT : CROWD_COLOURS.rest;
        ctx.stroke();
      });

      const best = s.series.findIndex((run) => run.time === s.fastest.time);
      dot(ctx, ...at(angleOf(best), outer), 11, '#FFFFFF');
      ring(ctx, ...at(angleOf(best), outer), 11, GROUND, 4);

      // Times up the gap, where their circles cross it.
      let above = cy;
      for (const time of [...marks].reverse()) {
        const y = cy - radiusOf(time) + 12;
        if (above - y < 40) continue;
        ctx.font = `600 ${SMALL}px ${FONT_FAMILY}`;
        const words = PES.formatTime(time);
        const width = ctx.measureText(words).width;
        ctx.fillStyle = '#2E2656';
        ctx.fillRect(cx - width / 2 - 8, y - 30, width + 16, 40);
        write(ctx, words, cx, y, SMALL, { weight: 600, align: 'center', fill: SOFT });
        above = y;
      }

      // Each year is named where it starts, unless that would touch the last.
      let previous = null;
      s.series.forEach((run, i) => {
        const year = run.date.slice(0, 4);
        if (i > 0 && s.series[i - 1].date.startsWith(year)) return;
        const [x, y] = at(angleOf(i), outer + 46);
        if (previous && Math.hypot(x - previous[0], y - previous[1]) < 96) return;
        write(ctx, year, x, y + 12, SMALL, { weight: 600, align: 'center', fill: SOFT });
        previous = [x, y];
      });

      write(ctx, n(s.runs), cx, cy + 14, 76, { weight: 800, align: 'center', max: inner * 1.6, spacing: -2 });
      write(ctx, s.runs === 1 ? 'run' : 'runs', cx, cy + 58, SMALL, { align: 'center', fill: SOFT });

      const low = Math.min(height - 236, cy + outer + 70);
      write(ctx, 'One line a run,', MARGIN, low, SMALL, { fill: SOFT });
      write(ctx, 'longer is faster', MARGIN, low + 42, SMALL, { fill: SOFT });
      if (s.coursePBs) {
        write(ctx, s.coursePBs === 1 ? 'Course PB' : 'Course PBs', W - MARGIN, low + 42, SMALL, { weight: 600, align: 'right', fill: APRICOT });
      }

      figures(ctx, height, [
        [PES.formatTime(s.fastest.time), 'fastest'],
        [PES.formatTime(s.medianTime), 'typical'],
        [n(s.coursePBs), s.coursePBs === 1 ? 'course PB' : 'course PBs'],
      ]);

      return (x, y) => {
        const d = Math.hypot(x - cx, y - cy);
        if (d < inner || d > outer + 12) return null;
        const turn = (Math.atan2(y - cy, x - cx) + TAU / 4 + TAU) % TAU;
        const run = s.series[Math.floor(((turn - gap / 2) / (TAU - gap)) * s.runs)];
        return run ? `${PES.formatDate(run.date)}: ${PES.formatTime(run.time)}${run.coursePB ? ', course PB' : ''}` : null;
      };
    }

    return {
      altText: PES.runsAltText(s, event),
      filename: `my-runs-${event.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`,
      numbers: {
        caption: 'Time of every run',
        head: ['Date', 'Time', 'Course PB'],
        rows: s.series.map((run) => [PES.formatDate(run.date), PES.formatTime(run.time), run.coursePB ? 'Yes' : 'No']),
      },
      paint,
    };
  };

  // ---- Showing a poster in a card --------------------------------------------

  // Drawn on the canvas, like the charts' own tooltips, so nothing extra sits in
  // the card. Copying draws a fresh canvas, so a label is never in the image.
  function hoverLabel(ctx, canvas, text, x, y) {
    const unit = canvas.width / (canvas.clientWidth || canvas.width); // one screen pixel, in poster units
    const size = 14 * unit;
    const pad = 10 * unit;
    ctx.font = `600 ${size}px ${FONT_FAMILY}`;
    ctx.letterSpacing = '0px';
    const width = Math.min(canvas.width, ctx.measureText(text).width + pad * 2);
    const height = size + pad * 2;
    const left = Math.max(0, Math.min(x + pad, canvas.width - width));
    const above = y - height - pad;
    const top = above > 0 ? above : y + pad * 2;
    ctx.beginPath();
    ctx.roundRect(left, top, width, height, 8 * unit);
    ctx.fillStyle = 'rgba(15, 11, 30, 0.96)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = unit;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(text, left + pad, top + height / 2, canvas.width - pad * 2);
  }

  function render(poster, size, canvas = document.createElement('canvas'), view = {}, room = 0) {
    [canvas.width, canvas.height] = poster.shape?.(size, room) ?? [W, PES.SIZES[size]?.h ?? 1350];
    const ctx = canvas.getContext('2d');
    return { canvas, ctx, wordsAt: ctx ? poster.paint(ctx, canvas.height, view, canvas.width) : () => null };
  }

  // Gives a canvas its hover labels. `paint(canvas)` draws the picture on a canvas
  // and returns { canvas, ctx, wordsAt }. Returns a function to draw it afresh.
  function lively(canvas, paint) {
    let drawn = null;
    let clean = null;
    let shown = null;
    const draw = () => {
      drawn = paint(canvas);
      clean = null;
      shown = null;
    };
    const pointAt = (event) => {
      const box = canvas.getBoundingClientRect();
      return [((event.clientX - box.left) / box.width) * canvas.width, ((event.clientY - box.top) / box.height) * canvas.height];
    };
    let armed = false; // was this label already showing when they pressed?
    const hover = (event) => {
      if (!drawn?.ctx) return;
      // Lifting a finger leaves the label up, to be read, and tapped again.
      if (event.type === 'pointerleave' && event.pointerType === 'touch') return;
      const [x, y] = pointAt(event);
      const words = event.type === 'pointerleave' ? null : drawn.wordsAt(x, y);
      if (event.type === 'pointerdown') armed = Boolean(words) && (event.pointerType !== 'touch' || words === shown);
      const target = words ? drawn.wordsAt.eventAt?.(x, y) : null;
      canvas.style.cursor = target !== null && target !== undefined ? 'pointer' : '';
      if (!words && !shown) return;
      if (!clean) clean = paint(document.createElement('canvas')).canvas;
      drawn.ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawn.ctx.drawImage(clean, 0, 0);
      if (words) {
        drawn.wordsAt.highlightAt?.(drawn.ctx, x, y);
        hoverLabel(drawn.ctx, canvas, words, x, y);
      }
      shown = words;
    };
    for (const type of ['pointermove', 'pointerdown', 'pointerleave']) canvas.addEventListener(type, hover);
    canvas.addEventListener('click', (event) => {
      const target = armed ? drawn.wordsAt.eventAt?.(...pointAt(event)) : null;
      if (target !== null && target !== undefined) canvas.dispatchEvent(new CustomEvent('pes-go', { bubbles: true, detail: target }));
    });
    return draw;
  }

  // Replaces a card's contents with a poster. share.js looks for `card.poster`
  // when it copies, resizes or describes the card.
  PES.showPoster = function showPoster(card, first) {
    const figure = document.createElement('figure');
    figure.className = 'pes-poster-figure';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    figure.append(canvas);

    let poster = first;
    let view = {};
    const room = () => card.parentElement?.clientWidth ?? 0;
    const redraw = lively(canvas, (on) => render(poster, card.dataset.size, on, view, room()));
    const draw = () => {
      redraw();
      card.classList.toggle('pes-poster-wide', canvas.width > W);
    };
    const describe = () => {
      canvas.setAttribute('aria-label', `${poster.altText} Values are under Show the numbers.`);
      figure.numbers = poster.numbers;
      card.dispatchEvent(new Event('pes-numbers'));
    };

    card.poster = {
      get altText() { return poster.altText; },
      get filename() { return poster.filename; },
      resize: draw,
      stop: () => watcher?.disconnect(),
      toCanvas: (size) => render(poster, size, undefined, {}, room()).canvas,
      // Another poster on the same canvas. While one is moving, `settled` is
      // false and the words and numbers wait until it stops.
      swap(next, { settled = true, ...nextView } = {}) {
        poster = next;
        view = nextView;
        draw();
        if (settled) describe();
      },
    };
    card.classList.add('pes-poster');
    // Turning a phone round, or widening the window, can call for another shape.
    let watcher = null;
    if (first.shape && global.ResizeObserver) {
      watcher = new ResizeObserver(() => {
        const [w, h] = poster.shape(card.dataset.size, room());
        if (w !== canvas.width || h !== canvas.height) draw();
      });
      watcher.observe(card.parentElement ?? card);
    }
    describe();
    card.replaceChildren(figure);
    PES.applySizePreview(card, card.dataset.size);
  };

  // Clears a poster away, leaving an ordinary card to be filled again.
  PES.hidePoster = function hidePoster(card) {
    card.poster?.stop();
    delete card.poster;
    card.classList.remove('pes-poster', 'pes-poster-wide');
  };

  // Puts a poster with a card that is already on the page: side by side where
  // the window has room, one above the other where it hasn't. Each has its own
  // toolbar, so it's always clear which picture a button copies. `show` takes a
  // poster, or null when there isn't one, such as for a year with no runs.
  // `lead` is a control that belongs to the picture, put first in the toolbar.
  PES.pairWithPoster = function pairWithPoster(card, { id, label, extras = [], lead = null }) {
    const pair = PES.ui.el('div', 'pes-pair');
    const main = PES.ui.el('div', 'pes-pane');
    const side = PES.ui.el('div', 'pes-pane pes-pane-poster');
    const poster = PES.createCard(id, label);
    card.before(pair);
    main.append(card);
    side.append(poster);
    pair.append(main, side);

    let toolbar = null;
    const reveal = (on) => {
      side.hidden = !on;
      pair.classList.toggle('pes-pair-alone', !on);
    };
    const show = (drawing, view) => {
      reveal(Boolean(drawing));
      if (!drawing) return;
      if (poster.poster) poster.poster.swap(drawing, view);
      else PES.showPoster(poster, drawing);
      if (toolbar) return;
      toolbar = PES.addShareToolbar(poster, { sizes: ['portrait', 'square', 'story'], getAltText: () => poster.poster.altText, extras });
      toolbar.classList.add('pes-toolbar-small');
      if (lead) toolbar.prepend(lead);
    };
    return { pair, show };
  };

  // A second copy of a menu, for the other picture's toolbar. Choosing in either
  // sets both. `allowed` says which choices this picture can show.
  PES.twinPicker = function twinPicker(picker, allowed) {
    const twin = picker.cloneNode(true);
    for (const option of twin.options) option.disabled = !allowed(option.value);
    const follow = () => { if (allowed(picker.value)) twin.value = picker.value; };
    picker.addEventListener('change', follow);
    follow();
    twin.addEventListener('change', () => {
      picker.value = twin.value;
      picker.dispatchEvent(new Event('change'));
    });
    return twin;
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
