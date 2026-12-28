// The results page as one picture, and my own run as another. Everyone who
// finished is a lozenge, stacked by finish time, with PBs, first timers and the
// median marked, and the peak or me. Everything else is a box, and arrange.js
// decides where the boxes go.
//
// A box is { key, sizes(width), draw(ctx, place) }. `sizes` says how much room
// it needs, as arrange.js explains, and `draw` returns its hover words. If it
// leaves things out where room is short, `says(w, h)` counts what it has kept.
(function (global) {
  'use strict';

  const PES = global.PES;
  const {
    write, dot, ring, background, vest, lineUp, lively, crowdTables, n, plural, CROWD_COLOURS, CROWD_ORDER, SMALL, INK, SOFT, APRICOT,
  } = PES.posterKit;

  const MARGIN = 60;
  const GAP = 20;
  const PAD = 28;
  const BIG = 62;
  const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

  // On a page 740px wide or more, 2000 units leaves small text at 12px or over.
  const NARROW = 1080;
  const WIDE = 2000;
  const ROOM_FOR_WIDE = 740;
  const NO_CHART = 400; // where to start looking for a height, without one
  const HEIGHTS = { [NARROW]: [1150, 1800], [WIDE]: [900, 1400] };

  // Shortening a box is better than leaving it out, which is a last resort.
  const SHORTENED = 0.08;
  const LEFT_OUT = 0.28;
  const STEP_ASIDE = 0.06;

  const BIGGEST_BOX = 0.9; // the most of the chart's area that the ages can have

  // The arranger asks the same questions thousands of times over.
  function remember(answer) {
    const known = new Map();
    return (...question) => {
      const id = question.join('|');
      if (!known.has(id)) known.set(id, answer(...question));
      return known.get(id);
    };
  }

  let gauge = null;
  const measure = remember((text, size = SMALL, weight = 400) => {
    if (!gauge) gauge = document.createElement('canvas').getContext('2d');
    if (!gauge) return 0;
    gauge.font = `${weight} ${size}px ${FONT_FAMILY}`;
    gauge.letterSpacing = '0px';
    return gauge.measureText(String(text)).width;
  });

  // Items with a `width`, in as few rows as fit across `room`.
  function flow(items, room, gap) {
    const rows = [];
    let used = Infinity;
    for (const item of items) {
      if (used + gap + item.width > room) {
        rows.push([]);
        used = -gap;
      }
      rows.at(-1).push(item);
      used += gap + item.width;
    }
    return rows;
  }
  const grade = (v) => `${Number(v).toFixed(1)}%`;
  const across = (row, gap) => row.reduce((sum, item) => sum + item.width, 0) + gap * (row.length - 1);

  function personLabel(f, { finishers, juniors, clubStyles, showMilestones }) {
    const award = juniors ? 'wristband' : 'club';
    const special = [
      f.me && 'Me',
      f.position === 1 && 'First finisher',
      f.position === finishers && finishers > 1 && 'Last finisher',
      f.kind === 'unknown' && 'No barcode',
      showMilestones && f.milestone !== null && `${clubStyles[f.milestone]?.label ?? f.milestone} ${award}`,
      f.kind === 'pb' && 'New PB!',
      f.firstEver && 'First ever parkrun',
      !f.firstEver && f.kind === 'first' && 'First time here',
      f.nextMilestone?.away === 1 && `1 away from ${f.nextMilestone.target} ${award}`,
      f.topAgeGrade && f.ageGrade !== null && `Top age grade (${grade(f.ageGrade)})`,
    ].filter(Boolean);
    const fallback = [];
    if (!special.length) {
      fallback.push(
        f.runs !== null && `${n(f.runs)} ${juniors ? 'junior parkruns' : 'parkruns'}`,
        f.ageGroup,
        f.ageGrade !== null && grade(f.ageGrade),
      );
    }
    return [
      f.position !== null ? `#${n(f.position)}` : null,
      PES.formatTime(f.time),
      ...special,
      ...fallback,
    ].filter(Boolean).join(' · ');
  }

  function panel(ctx, { x, y, w, h }) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 22);
    ctx.fillStyle = 'rgba(16, 12, 34, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // ---- Ages: stacked bars that grow into whatever height they are given -------

  const AGES = 'age-profile';
  const [ABOVE, BELOW] = [116, 66]; // room for the words over and under the bars
  const [LOWEST, HIGHEST] = [236, 480]; // how tall the box can be

  function agesBox(s) {
    if (s.ageProfile.length < 2) return null;
    const colours = PES.charts.COLOURS.gender;
    const count = (g) => g.pb + g.noPB;
    const bands = s.ageProfile.map((b) => {
      const parts = ['male', 'other', 'unknown', 'female'].map((g) => [g, count(b[g])]).filter(([, v]) => v > 0);
      return { name: b.label, label: b.label.replace(/^(\d+)-\d+$/, '$1s'), parts, all: parts.reduce((sum, [, v]) => sum + v, 0) };
    });
    const most = Math.max(...bands.map((b) => b.all));
    const key = [['male', 'M'], ['female', 'F'], ['other', 'other']].filter(([g]) => s.genders[g] > 0)
      .map(([g, word]) => ({ colour: colours[g], words: `${n(s.genders[g])} ${word}` }));
    const keyWidth = key.reduce((sum, k) => sum + measure(k.words, SMALL, 600) + 60, 0);
    const long = s.averageAge === null ? 'Ages' : `Ages, average ${s.averageAge}`;
    const titleFor = (inner) => (measure(long, SMALL, 800) + keyWidth <= inner ? long : 'Ages');

    return {
      key: AGES,
      // How tall the box must be for its tallest bar to be `bar` high.
      heightFor: (bar) => Math.min(HIGHEST, ABOVE + bar + BELOW),
      sizes(w) {
        const inner = w - PAD * 2;
        if (inner / bands.length < 74 || measure('Ages', SMALL, 800) + keyWidth > inner) return null;
        return { least: LOWEST, most: HIGHEST, waste: Math.max(0, 1 - (190 * bands.length) / inner) };
      },
      draw(ctx, place) {
        panel(ctx, place);
        const { x, y, w, h } = place;
        const inner = w - PAD * 2;
        write(ctx, titleFor(inner), x + PAD, y + 52, SMALL, { weight: 800 });
        let right = x + w - PAD;
        for (const { colour, words } of [...key].reverse()) {
          right -= write(ctx, words, right, y + 52, SMALL, { weight: 600, align: 'right' }) + 20;
          dot(ctx, right, y + 40, 10, colour);
          right -= 40;
        }
        const cell = inner / bands.length;
        const bar = Math.min(cell * 0.72, 130);
        const base = y + h - BELOW;
        const unit = (base - y - ABOVE) / most;
        bands.forEach((b, i) => {
          const middle = x + PAD + (i + 0.5) * cell;
          let top = base;
          for (const [g, v] of b.parts) {
            top -= v * unit;
            ctx.fillStyle = colours[g];
            ctx.fillRect(middle - bar / 2, top, bar, Math.max(v * unit - 2, 1));
          }
          write(ctx, n(b.all), middle, top - 12, SMALL, { weight: 700, align: 'center', max: cell - 4 });
          write(ctx, b.label, middle, base + 44, SMALL, { align: 'center', fill: SOFT, max: cell - 4 });
        });
        return (px, py) => {
          const b = py > y + 60 && bands[Math.floor((px - x - PAD) / cell)];
          const words = { male: 'male', female: 'female', other: 'other', unknown: 'not given' };
          return b ? `Aged ${b.name}: ${plural(b.all, 'finisher')}, ${b.parts.map(([g, v]) => `${n(v)} ${words[g]}`).join(', ')}` : null;
        };
      },
    };
  }

  // ---- Milestones: one line if they fit, otherwise rows of shirts --------------

  // `brief` gives just the count and who is close, for when there is no room.
  function clubsBox(s, c, { chart = false, brief = false } = {}) {
    const { total, nextWeek, volunteerNextWeek } = s.milestones;
    const chipPad = 32;
    const chipH = 46;
    const chipGap = 10;
    const rowStep = chipH + chipGap;
    const keyChips = chart && c
      ? [
          ['pb', c.pbs],
          ['first', c.firstTimers],
          ['unknown', c.noBarcode],
        ].filter(([, count]) => count > 0).map(([kind, count]) => {
          const style = PES.CROWD_KEY_STYLES[kind];
          const words = `${n(count)}× ${style.label}`;
          return { ...style, words, width: measure(words, SMALL, 800) + chipPad };
        })
      : [];
    const styles = PES.CLUB_STYLES;
    const runs = s.event.juniors ? [styles.junior, PES.JUNIOR_MILESTONES] : [styles.run, PES.RUN_MILESTONES];
    const milestoneChips = brief
      ? []
      : [[...runs, s.runMilestones, chart ? INK : null], [styles.volunteer, PES.VOLUNTEER_MILESTONES, s.volunteerMilestones, null]]
          .flatMap(([style, order, counts, outline]) => order.filter((club) => counts[club] > 0 && style[club]).map((club) => {
            const words = `${n(counts[club])}× ${style[club].label}`;
            return { ...style[club], ...(outline ? { border: outline } : {}), words, width: measure(words, SMALL, 800) + chipPad };
          }));
    const chips = [...milestoneChips, ...keyChips];
    if (!total && !nextWeek && !volunteerNextWeek && !chips.length) return null;
    let title = '';
    if (keyChips.length && total) title = `${plural(total, 'new milestone')} · Key`;
    else if (keyChips.length) title = 'Key';
    else if (total) title = plural(total, 'new milestone');
    const waiting = [
      nextWeek && plural(nextWeek, 'parkrunner'),
      volunteerNextWeek && plural(volunteerNextWeek, 'volunteer'),
    ].filter(Boolean);
    const note = waiting.length
      ? `${total ? 'One away' : 'One from a milestone'}: ${waiting.join(', ')}`
      : '';
    const titleWidth = title ? measure(title, SMALL, 800) : 0;
    const noteWidth = note ? measure(note) : 0;
    const bare = titleWidth + (chips.length ? 22 + across(chips, chipGap) : 0);
    // On one line, the note is the first thing to go. A box with no title is all note.
    const lineFor = (inner) => {
      const full = bare + (note && title ? 36 : 0) + noteWidth;
      if (full <= inner) return { width: full, noted: Boolean(note) };
      return title && bare <= inner && (total || !note) ? { width: bare, noted: false } : null;
    };
    const headerNote = (inner) => Boolean(title && note && titleWidth + 36 + noteWidth <= inner);
    const rowsHeight = (count) => (count ? count * chipH + (count - 1) * chipGap : 0);

    const chip = (ctx, item, x, y) => {
      ctx.beginPath();
      ctx.roundRect(x, y, item.width, chipH, chipH / 2);
      if (!item.hollow) {
        ctx.fillStyle = item.bg;
        ctx.fill();
      }
      if (item.border) {
        ctx.strokeStyle = item.border;
        ctx.lineWidth = item.hollow ? 3 : 2;
        ctx.stroke();
      }
      write(ctx, item.words, x + chipPad / 2, y + 34, SMALL, { weight: 800, fill: item.fg });
    };

    return {
      key: 'milestones',
      sizes(w) {
        const inner = w - PAD * 2;
        const line = lineFor(inner);
        if (line) return { least: 88, most: 104, waste: 1 - line.width / inner, cost: note && !line.noted ? 0.02 : 0 };
        if ((!total && note && noteWidth > inner) || Math.max(titleWidth, ...chips.map((item) => item.width)) > inner) return null;
        const rows = flow(chips, inner, chipGap);
        const onHeader = headerNote(inner);
        const below = !onHeader && Boolean(note) && noteWidth <= inner && rows.length < 3;
        const least = 60 + rowsHeight(rows.length) + (below ? 42 : 0) + 12;
        const headerW = onHeader ? titleWidth + 36 + noteWidth : titleWidth;
        const used = Math.max(headerW, below ? noteWidth : 0, ...rows.map((r) => across(r, chipGap)));
        return { least, most: least + 20, waste: 1 - used / inner, cost: note && !onHeader && !below ? 0.02 : 0 };
      },
      says(w) {
        const inner = w - PAD * 2;
        const line = lineFor(inner);
        if (line) return Number(line.noted);
        return Number(headerNote(inner) || (Boolean(note) && noteWidth <= inner && flow(chips, inner, chipGap).length < 3));
      },
      draw(ctx, place) {
        panel(ctx, place);
        const { x, y, w, h } = place;
        const inner = w - PAD * 2;
        const line = lineFor(inner);
        if (line) {
          const base = y + h / 2 + 12;
          let at = x + PAD + (title ? write(ctx, title, x + PAD, base, SMALL, { weight: 800 }) + 22 : 0);
          for (const item of chips) {
            chip(ctx, item, at, y + h / 2 - chipH / 2);
            at += item.width + chipGap;
          }
          if (line.noted && title) write(ctx, note, x + w - PAD, base, SMALL, { align: 'right', fill: SOFT });
          else if (line.noted) write(ctx, note, x + PAD, base, SMALL, { weight: 600 });
          return () => null;
        }
        write(ctx, title, x + PAD, y + 42, SMALL, { weight: 800 });
        const onHeader = headerNote(inner);
        if (onHeader) write(ctx, note, x + w - PAD, y + 42, SMALL, { align: 'right', fill: SOFT });
        const shirts = flow(chips, inner, chipGap);
        const below = !onHeader && Boolean(note) && noteWidth <= inner && shirts.length < 3;
        // In a box much taller than they need, the shirts and note stay together in the middle.
        const spare = h - (60 + rowsHeight(shirts.length) + (below ? 42 : 0) + 20);
        const inset = spare > 100 ? spare / 2 : 0;
        shirts.forEach((row, i) => {
          let at = x + PAD;
          for (const item of row) {
            chip(ctx, item, at, y + inset + 60 + i * rowStep);
            at += item.width + chipGap;
          }
        });
        if (below) write(ctx, note, x + PAD, y + h - inset - 20, SMALL, { fill: SOFT });
        return () => null;
      },
    };
  }

  // ---- Volunteers: one row of vests, however many there are --------------------

  function teamBox({ count, roles, firstTime, ranToday }, vests) {
    if (!count) return null;
    const title = plural(count, 'volunteer');
    const titleWidth = measure(title, SMALL, 800);
    const extras = [roles && plural(roles, 'role'), firstTime && `${n(firstTime)} first-time`, ranToday && `${n(ranToday)} also took part`].filter(Boolean);
    // As many of the details as fit beside the title.
    const detailFor = (inner) => {
      let words = '';
      for (const extra of extras) {
        const longer = words ? `${words} · ${extra}` : extra;
        if (titleWidth + 40 + measure(longer) > inner) break;
        words = longer;
      }
      return words;
    };

    const sizeIn = (inner) => lineUp(vests, 0, inner, 1.3)[0].size;
    // A big team needs the full width, or its vests become a dotted line.
    const smallest = Math.min(0.5, sizeIn(NARROW - MARGIN * 2 - PAD * 2) - 0.01);

    return {
      key: 'volunteers',
      sizes(w) {
        const inner = w - PAD * 2;
        if (titleWidth > inner || sizeIn(inner) < smallest) return null;
        const team = lineUp(vests, 0, inner, 1.3);
        const size = team[0].size;
        const detail = detailFor(inner);
        const used = Math.max(team.at(-1).x + 12 * size, titleWidth + (detail ? 40 + measure(detail) : 0));
        const least = 82 + 42 * size + 26;
        return { least, most: least + 24, waste: Math.max(0, 1 - used / inner), cost: Math.max(0, 0.8 - size) * 0.25 };
      },
      says: (w) => detailFor(w - PAD * 2).split(' · ').filter(Boolean).length,
      draw(ctx, place) {
        panel(ctx, place);
        const { x, y, w, h } = place;
        const inner = w - PAD * 2;
        write(ctx, title, x + PAD, y + 52, SMALL, { weight: 800 });
        write(ctx, detailFor(inner), x + w - PAD, y + 52, SMALL, { align: 'right', fill: SOFT });
        const team = lineUp(vests, x + PAD, inner, 1.3);
        const middle = (y + 66 + y + h - 12) / 2;
        for (const v of team) vest(ctx, v.x, middle, v.size, v.colour, v.role === 'rd');
        return (px, py) => team.find((v) => Math.abs(px - v.x) <= 14 * v.size && Math.abs(py - middle) <= 24 * v.size)?.tip ?? null;
      },
    };
  }

  // ---- Big numbers: some that must be there, and more wherever there is room ----

  // `facts` is a list of { value, label, must, accent }.
  function factsBox(key, list) {
    const facts = list.filter(Boolean).map((f) => ({ ...f, width: Math.max(measure(f.value, BIG, 800), measure(f.label)) }));
    const required = facts.filter((f) => f.must);
    if (required.length === 0) return null;
    const between = 46;
    const rowHeight = 122;
    const edges = 28;
    // Everything required, then whatever else fits in the same number of rows.
    const chosen = (inner, rows) => {
      let picked = required;
      for (const extra of facts.filter((f) => !f.must && f.width <= inner)) {
        const more = [...picked, extra];
        if (flow(more, inner, between).length <= rows) picked = more;
      }
      return flow(picked, inner, between);
    };
    const shown = (w, h) => chosen(w - PAD * 2, Math.floor((h - edges + 1) / rowHeight));

    return {
      key,
      says: (w, h) => shown(w, h).flat().length,
      sizes(w) {
        const inner = w - PAD * 2;
        if (required.some((f) => f.width > inner)) return null;
        const rows = chosen(inner, flow(required, inner, between).length);
        const used = rows.reduce((sum, row) => sum + across(row, between), 0) / rows.length;
        const fitting = facts.filter((f) => f.width <= inner);
        return { least: edges + rows.length * rowHeight, most: edges + flow(fitting, inner, between).length * rowHeight, waste: 1 - used / inner };
      },
      draw(ctx, place) {
        panel(ctx, place);
        const { x, y, w, h } = place;
        const inner = w - PAD * 2;
        const rows = shown(w, h);
        const top = y + (h - rows.length * rowHeight) / 2;
        rows.forEach((row, i) => {
          const spare = Math.min(90, (inner - across(row, between)) / row.length);
          let at = x + PAD;
          for (const f of row) {
            write(ctx, f.value, at, top + i * rowHeight + 62, BIG, { weight: 800, fill: f.accent ? APRICOT : INK });
            write(ctx, f.label, at, top + i * rowHeight + 104, SMALL, { fill: SOFT });
            at += f.width + between + spare;
          }
        });
        return () => null;
      },
    };
  }

  function totalsBox(s, { hasKey, ages }) {
    const distance = PES.distanceWords(s.distanceKm);
    return factsBox('headlines', [
      { value: n(s.participants), label: s.participants === 1 ? 'finisher' : 'finishers', must: true, accent: true },
      { value: `${n(s.distanceKm)} km`, label: distance ? `or ${distance}` : 'between us', must: true },
      // The chart's key gives these, if there is one.
      !hasKey && s.pb.total && { value: n(s.pb.total), label: s.pb.total === 1 ? 'PB' : 'PBs', must: true },
      !hasKey && s.first.total && { value: n(s.first.total), label: s.first.total === 1 ? 'first timer' : 'first timers', must: true },
      s.first.anywhere && { value: n(s.first.anywhere), label: s.first.anywhere === 1 ? 'first ever parkrun' : 'first ever parkruns' },
      !ages && s.averageAge !== null && { value: n(s.averageAge), label: 'average age' },
      s.topAgeGrade !== null && { value: grade(s.topAgeGrade), label: 'top age grade' },
    ]);
  }

  // ---- My own numbers ----------------------------------------------------------

  function myTimeBox(p) {
    if (p.time === null) return null;
    const gap = p.pb?.kind === 'gap' ? p.pb.seconds : null;
    const label = { new: 'my new PB', first: 'my first time here' }[p.pb?.kind] ??
      (gap === null ? 'my time' : gap > 0 ? `${PES.formatTime(gap)} off my PB of ${PES.formatTime(p.pb.pbTime)}` : 'matching my PB');
    return factsBox('my-time', [{ value: PES.formatTime(p.time), label, must: true, accent: true }]);
  }

  const GENDERS = { male: 'men', female: 'women' };

  function myPlacesBox(p) {
    return factsBox('my-places', [
      { value: n(p.position), label: `of ${plural(p.finishers, 'finisher')}`, must: true },
      GENDERS[p.gender] && { value: n(p.genderPosition), label: `of ${n(p.genderTotal)} ${GENDERS[p.gender]}`, must: true },
      p.ageGroup && p.ageGroupTotal && { value: n(p.ageGroupPosition), label: `of ${n(p.ageGroupTotal)} in ${p.ageGroup}`, must: true },
    ]);
  }

  function myRecordBox(p) {
    const goal = p.event.juniors ? 'next wristband' : `${n(p.nextMilestone)} club`;
    return factsBox('my-record', [
      p.ageGrade && { value: grade(p.ageGrade), label: 'age grade', must: true },
      p.runsToNext && { value: n(p.runsToNext), label: `${p.runsToNext === 1 ? 'parkrun' : 'parkruns'} to my ${goal}`, must: true, accent: p.runsToNext === 1 },
      p.runs && { value: n(p.runs), label: p.runs === 1 ? 'parkrun' : 'parkruns', must: !p.ageGrade && !p.runsToNext },
      p.vols > 0 && (p.volsToNext
        ? { value: n(p.volsToNext), label: `${p.volsToNext === 1 ? 'credit' : 'credits'} to my V${n(p.nextVolunteerMilestone)} club`, accent: p.volsToNext === 1 }
        : { value: n(p.vols), label: p.vols === 1 ? 'volunteer credit' : 'volunteer credits' }),
    ]);
  }

  // ---- The chart: a lozenge for everyone, stretching to fill the space ---------

  const ROOF = 104; // for the words above the tallest column
  const AXIS = 62;
  const KEY = 44;
  const TALLEST = 72; // the most height one person takes up

  // With `c.me`, I stand on top of my column with a ring round me, and the peak
  // makes way for me.
  function finishChart(c, { milestones: showMilestones = true, key: showKey = true } = {}) {
    if (c.crowd.length === 0) return null;
    const { crowd } = c;
    const clubStyles = c.event.juniors ? PES.CLUB_STYLES.junior : PES.CLUB_STYLES.run;
    const start = Math.floor(crowd[0].time / 60) * 60;
    const layouts = [60, 30, 15, 120].map((seconds) => {
      const columns = Array.from({ length: Math.floor((crowd.at(-1).time - start) / seconds) + 1 }, () => []);
      for (const f of crowd) columns[Math.floor((f.time - start) / seconds)].push(f);
      for (const column of columns) {
        column.sort((a, b) => a.me - b.me ||
          (showMilestones ? Number(a.milestone !== null) - Number(b.milestone !== null) : 0) ||
          CROWD_ORDER[a.kind] - CROWD_ORDER[b.kind]);
      }
      return { seconds, columns, tallest: Math.max(...columns.map((column) => column.length)) };
    });
    const topClub = Math.max(0, ...crowd.map((f) => f.milestone ?? 0));
    const key = showKey
      ? [
          [c.pbs, plural(c.pbs, 'PB'), (ctx, x, y) => dot(ctx, x, y, 14, CROWD_COLOURS.pb)],
          [c.firstTimers, plural(c.firstTimers, 'first timer'), (ctx, x, y) => dot(ctx, x, y, 14, CROWD_COLOURS.first)],
          [showMilestones ? c.milestones : 0, plural(c.milestones, 'milestone'), (ctx, x, y) => {
            dot(ctx, x, y, 12, clubStyles[topClub]?.bg ?? APRICOT);
            ring(ctx, x, y, 12, INK, 4);
          }],
          [c.noBarcode, `${n(c.noBarcode)} no barcode`, (ctx, x, y) => ring(ctx, x, y, 12, SOFT, 4)],
        ].filter(([count]) => count > 0).map(([, words, mark]) => ({ words, mark, width: measure(words, SMALL, 600) + 42 }))
      : [];
    const keyHeight = (w) => flow(key, w, 40).length * KEY;

    // Lozenges about half as wide again as they are tall are the easiest to
    // count. A minute to a column is the easiest to explain.
    const layoutFor = (w, h) => layouts.map((layout) => {
      const pw = Math.min(110, w / layout.columns.length);
      const ph = Math.min(TALLEST, (h - keyHeight(w) - ROOF - AXIS) / layout.tallest);
      const strain = Math.abs(Math.log(pw / ph / 1.5));
      return { ...layout, pw, ph, strain, score: strain + (layout.seconds === 60 ? 0 : 0.3) };
    }).reduce((a, b) => (b.score < a.score ? b : a));

    function draw(ctx, { x, y, w, h }) {
      flow(key, w, 40).forEach((row, i) => {
        let at = x;
        for (const k of row) {
          k.mark(ctx, at + 15, y + i * KEY + 23);
          write(ctx, k.words, at + 42, y + i * KEY + 35, SMALL, { weight: 600 });
          at += k.width + 40;
        }
      });

      const { seconds, columns, pw, ph } = layoutFor(w, h);
      const base = y + h - AXIS;
      const left = x + (w - pw * columns.length) / 2;
      const right = left + pw * columns.length;
      const gapX = Math.max(1.2, pw * 0.12);
      const gapY = Math.max(0.8, Math.min(ph * 0.16, 4));
      columns.forEach((column, i) => column.forEach((f, j) => {
        const [bw, bh] = [pw - gapX, ph - gapY];
        ctx.beginPath();
        ctx.roundRect(left + i * pw + gapX / 2, base - (j + 1) * ph + gapY / 2, bw, bh, Math.min(bw, bh) / 2);
        if (f.kind === 'unknown') {
          ctx.strokeStyle = SOFT;
          ctx.lineWidth = Math.max(1, Math.min(bw, bh) * 0.18);
          ctx.stroke();
        } else if (showMilestones && f.milestone !== null && clubStyles[f.milestone]) {
          ctx.fillStyle = clubStyles[f.milestone].bg;
          ctx.fill();
          ctx.strokeStyle = INK;
          ctx.lineWidth = Math.max(1.2, Math.min(bw, bh) * 0.2);
          ctx.stroke();
        } else {
          ctx.fillStyle = CROWD_COLOURS[f.kind];
          ctx.fill();
        }
      }));

      const at = (time) => left + ((time - start) / seconds) * pw;
      const topOver = (from, to) => base - Math.max(0, ...columns
        .filter((_, i) => left + (i + 1) * pw > from && left + i * pw < to)
        .map((column) => column.length)) * ph;

      // Words above the crowd. Each tries its places in turn, rising until it is
      // clear of the columns and of what is already written.
      const taken = [];
      const ceiling = y + keyHeight(w);
      const clear = (b) => b.top >= ceiling && !taken.some((t) => b.left < t.right && b.right > t.left && b.top < t.bottom && b.bottom > t.top);
      function label(lines, places, { rise = Infinity, beside = false } = {}) {
        const width = Math.max(...lines.map(([words, weight]) => measure(words, SMALL, weight)));
        const tall = lines.length * 38;
        for (const { x: from, align, low = Infinity } of places) {
          const wanted = align === 'left' ? from : from - width;
          const edge = Math.min(Math.max(wanted, x), x + w - width);
          // Beside a line, being pushed back from the edge would put it on the line.
          if (beside && Math.abs(edge - wanted) > 1) continue;
          const natural = Math.min(topOver(edge - 6, edge + width + 6) - 14, low);
          for (let bottom = natural; bottom >= natural - rise && bottom - tall >= ceiling; bottom -= 6) {
            const box = { left: edge - 10, right: edge + width + 10, top: bottom - tall, bottom: bottom + 8 };
            if (!clear(box)) continue;
            lines.forEach(([words, weight, fill], i) => write(ctx, words, align === 'left' ? edge : edge + width, bottom - (lines.length - 1 - i) * 38, SMALL, { weight, fill, align }));
            taken.push(box);
            return box;
          }
        }
        return null;
      }

      const medianX = at(c.median);

      // Me first, so nothing else takes my place: a ring that shows up however
      // small the lozenges are, and a line down to it.
      const mine = columns.findIndex((column) => column.at(-1)?.me);
      if (mine >= 0) {
        const middle = left + (mine + 0.5) * pw;
        const centre = base - (columns[mine].length - 0.5) * ph;
        const [rw, rh] = [Math.max(pw - gapX, 12) + 10, Math.max(ph - gapY, 12) + 10];
        const ringTop = centre - rh / 2;
        taken.push({ left: middle - rw / 2 - 4, right: middle + rw / 2 + 4, top: ringTop - 4, bottom: base });
        // Above me, or a step to one side if the median's line would cross it.
        const wide = measure('Me', SMALL, 800);
        const [gap, near] = [16, Math.abs(medianX - middle) < wide / 2 + 16];
        const from = !near ? middle - wide / 2 : middle <= medianX ? medianX - gap - wide : medianX + gap;
        const me = label([['Me', 800, INK]], [{ x: from, align: 'left', low: ringTop - 26 }]);
        ctx.strokeStyle = '#FFFFFF';
        if (me) {
          ctx.beginPath();
          ctx.moveTo(middle, me.bottom + 2);
          ctx.lineTo(middle, ringTop);
          ctx.lineWidth = 4;
          ctx.stroke();
          taken.push({ left: middle - 6, right: middle + 6, top: me.bottom, bottom: base });
        }
        ctx.beginPath();
        ctx.roundRect(middle - rw / 2, ringTop, rw, rh, Math.min(rw, rh) / 2);
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      const busy = !c.me && c.peak && c.peak.total > 2;
      const peakFrom = busy ? at(c.peak.minute * 60) : 0;
      const peakTo = busy ? at(c.peak.minute * 60 + 60) : 0;
      const peakTop = busy ? topOver(peakFrom + 1, peakTo - 1) - 14 : 0;
      if (busy) taken.push({ left: peakFrom - 4, right: peakTo + 4, top: peakTop - 6, bottom: base });

      const after = busy && c.peak.minute * 60 + 30 >= c.median; // is the peak to the right?
      const besideMedian = [{ x: medianX - 14, align: 'right' }, { x: medianX + 14, align: 'left' }];
      const low = topOver(medianX - 4, medianX + 4) - 14;
      const median = label([[`Median ${PES.formatTime(c.median)}`, 800, INK]], (after ? besideMedian : [...besideMedian].reverse()).map((p) => ({ ...p, low })), { beside: true });
      if (median) {
        ctx.beginPath();
        ctx.moveTo(medianX, median.top + 6);
        ctx.lineTo(medianX, base);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.setLineDash([4, 9]);
        ctx.stroke();
        ctx.setLineDash([]);
        taken.push({ left: medianX - 6, right: medianX + 6, top: median.top, bottom: base });
      }

      if (busy) {
        ctx.beginPath();
        ctx.moveTo(peakFrom, peakTop + 9);
        ctx.lineTo(peakFrom, peakTop);
        ctx.lineTo(peakTo, peakTop);
        ctx.lineTo(peakTo, peakTop + 9);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.stroke();
        const sides = [{ x: peakTo + 22, align: 'left', low: peakTop + 60 }, { x: peakFrom - 22, align: 'right', low: peakTop + 60 }];
        const lines = [[`Peak: ${n(c.peak.total)}`, 800, INK], [`at ${c.peak.minute} minutes`, 400, SOFT]];
        const places = after ? sides : [...sides].reverse();
        if (!label(lines, places)) label(lines.slice(0, 1), places);
      }

      const [first, last] = [crowd[0].time, crowd.at(-1).time];
      label([['First', 400, SOFT], [PES.formatTime(first), 800, INK]], [{ x: left, align: 'left' }], { rise: 90 });
      if (last > first) label([['Last', 400, SOFT], [PES.formatTime(last), 800, INK]], [{ x: right, align: 'right' }], { rise: 90 });

      const every = [1, 2, 5, 10, 20, 30].find((step) => ((step * 60) / seconds) * pw >= 160) ?? 60;
      let written = -Infinity;
      for (let m = Math.ceil(start / 60 / every) * every; m * 60 < start + columns.length * seconds; m += every) {
        const words = `${m} min`;
        const half = measure(words) / 2;
        const middle = Math.min(Math.max(at(m * 60) + (pw * Math.min(1, 60 / seconds)) / 2, x + half), x + w - half);
        if (middle - half < written + 20) continue;
        write(ctx, words, middle, base + 46, SMALL, { align: 'center', fill: SOFT });
        written = middle + half;
      }

      const blobAt = (px, py) => {
        const i = Math.floor((px - left) / pw);
        const column = columns[i];
        if (!column?.length) return null;
        const j = Math.floor((base - py) / ph);
        if (j < 0 || j >= column.length) return null;
        return { i, j, f: column[j] };
      };
      const wordsAt = (px, py) => {
        const hit = blobAt(px, py);
        return hit ? personLabel(hit.f, { finishers: crowd.length, juniors: c.event.juniors, clubStyles, showMilestones }) : null;
      };
      const eventAt = (px, py) => {
        const hit = blobAt(px, py);
        return hit?.f.position !== null && hit?.f.position !== undefined ? { position: hit.f.position } : null;
      };
      const highlightAt = (targetCtx, px, py) => {
        const hit = blobAt(px, py);
        if (!hit) return;
        const [bw, bh] = [pw - gapX, ph - gapY];
        const bx = left + hit.i * pw + gapX / 2;
        const by = base - (hit.j + 1) * ph + gapY / 2;
        const pad = 3;
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.roundRect(bx - pad, by - pad, bw + pad * 2, bh + pad * 2, Math.min(bw + pad * 2, bh + pad * 2) / 2);
        targetCtx.strokeStyle = 'rgba(15, 11, 30, 0.9)';
        targetCtx.lineWidth = 7;
        targetCtx.stroke();
        targetCtx.strokeStyle = APRICOT;
        targetCtx.lineWidth = 3.5;
        targetCtx.stroke();
        targetCtx.restore();
      };
      return Object.assign(wordsAt, { eventAt, highlightAt });
    }

    return {
      least: (w) => (w < 560 ? null : keyHeight(w) + ROOF + AXIS + 130),
      most: (w) => keyHeight(w) + ROOF + AXIS + Math.max(...layouts.map((l) => l.tallest)) * TALLEST,
      prefers: 0.35,
      // How high the busiest column stands: its people, times the height of each.
      reach(w, h) {
        const { tallest, ph } = layoutFor(w, h);
        return tallest * ph;
      },
      // It should be the biggest thing here, with lozenges that aren't squashed.
      cost(w, h, share) {
        const { strain, pw, columns } = layoutFor(w, h);
        return Math.max(0, 0.42 - share) * 1.2 + strain * 0.04 + (1 - (pw * columns.length) / w) * share * 0.5;
      },
      draw,
    };
  }

  // The chart on its own, for one of Bento's boxes: the same drawing, sized so its
  // small text is 13px. That leaves more than two dots to a pixel, so it is still
  // sharp in a copied image. `target` must be on the page, to know its width.
  const PER_PIXEL = SMALL / 13;

  PES.crowdFigure = function crowdFigure(target, c, height, { milestones = true, key = true } = {}) {
    const chart = finishChart(c, { milestones, key });
    if (!chart) return;
    const figure = PES.ui.el('figure', 'histogram pes-crowd-figure');
    const wrap = PES.ui.el('div', 'pes-canvas-wrap');
    const canvas = document.createElement('canvas');
    wrap.style.height = `${height}px`;
    wrap.append(canvas);
    figure.append(wrap);
    target.append(figure);

    const size = () => [wrap.clientWidth || 600, wrap.clientHeight || parseFloat(wrap.style.height)];
    const draw = lively(canvas, (on) => {
      const [w, h] = size();
      on.width = Math.round(w * PER_PIXEL);
      on.height = Math.round(h * PER_PIXEL);
      // Said outright, as html2canvas's copy may not have our styles.
      on.style.width = `${w}px`;
      on.style.height = `${h}px`;
      const ctx = on.getContext('2d');
      return { canvas: on, ctx, wordsAt: ctx ? chart.draw(ctx, { x: 0, y: 0, w: on.width, h: on.height }) : () => null };
    });
    canvas.redraw = draw; // share.js calls this when the card changes shape
    if (global.ResizeObserver) {
      new ResizeObserver(() => {
        const [w, h] = size();
        if (canvas.width !== Math.round(w * PER_PIXEL) || canvas.height !== Math.round(h * PER_PIXEL)) draw();
      }).observe(wrap);
    }

    const time = PES.formatTime;
    const picked = [
      c.pbs && plural(c.pbs, 'PB'),
      c.firstTimers && plural(c.firstTimers, 'first timer'),
      milestones && c.milestones && plural(c.milestones, 'milestone'),
      c.noBarcode && `${n(c.noBarcode)} with no barcode`,
    ].filter(Boolean);
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', [
      `Chart with one mark for each finisher, stacked by finish time, ${time(c.crowd[0].time)} to ${time(c.crowd.at(-1).time)}, with a median of ${time(c.median)}.`,
      picked.length && `Picked out: ${picked.join(', ')}.`,
      c.me ? 'Mine is ringed.' : `The peak is ${n(c.peak.total)} at ${c.peak.minute} minutes.`,
      'Values are under Show the numbers.',
    ].filter(Boolean).join(' '));
    figure.numbers = crowdTables(c, { milestones }).slice(0, 1);
    draw();
  };

  // ---- The frame: a heading, the chart and the boxes ----------------------------

  // `choices` has a list for each box: the versions of it to try, as [box, cost].
  // A null box is one left out.
  function compose({ title, headline, event, chart, choices, above = null, ...rest }) {
    const when = [event.number, event.date].filter(Boolean).join(' · ');
    // On a tall picture the date shares the headline's line, if there is room.
    const together = measure(headline, 38) + 40 + measure(when) <= NARROW - MARGIN * 2;
    const headOf = (width) => (width === WIDE || together ? 200 : 244);
    const versions = choices.reduce((sets, options) => sets.flatMap(([kept, cost]) => options
      .map(([box, more]) => [box ? [...kept, box] : kept, cost + more])), [[[], 0]]).sort((a, b) => a[1] - b[1]);

    // The best layout for a frame.
    const layout = remember((width, height) => {
      const frame = { chart, width: width - MARGIN * 2, height: height - headOf(width) - MARGIN, gap: GAP };
      let best = null;
      for (const [boxes, price] of versions) {
        if (best && price >= best.cost) break;
        const found = PES.arrange({ ...frame, boxes, above });
        if (found && (!best || found.cost + price < best.cost)) best = { ...found, cost: found.cost + price, boxes };
      }
      return best;
    });

    // For Page width, whichever height suits what there is to say.
    const page = remember((width) => {
      const [from, to] = HEIGHTS[width];
      let best = to;
      let least = Infinity;
      for (let height = chart ? from : NO_CHART; height <= to; height += 50) {
        const cost = layout(width, height)?.cost ?? Infinity;
        if (cost < least - 0.002) [best, least] = [height, cost];
      }
      return withTallerAges(width, best) ?? { height: best, found: layout(width, best) };
    });

    // The chart takes all the room the boxes can spare, which left the ages too low
    // to compare. A person can't be as tall there as on the chart, as ten years hold
    // far more people than a minute. So the tallest age is made as tall as the
    // busiest column, and the picture grows to fit. The chart stays as it was.
    function withTallerAges(width, height) {
      const first = layout(width, height);
      const ages = first?.boxes.find((b) => b.key === AGES);
      if (!ages || !first.chart) return null;
      const { w: across, h: down } = first.chart;
      const wanted = ages.heightFor(chart.reach(across, down));
      if (first.places[AGES].h >= wanted) return null;

      const held = { ...chart, least: (w) => (Math.abs(w - across) < 1 ? down : null), most: () => down, cost: () => 0 };
      const sizeOf = (b, w) => {
        const size = b.sizes(w);
        if (!size) return null;
        // However wide the box, the chart is still the biggest thing here.
        if (b === ages) return { ...size, least: Math.max(size.least, Math.min(wanted, (BIGGEST_BOX * across * down) / w)) };
        // The others may move, but not say any less than they did.
        const { w: wide, h: high } = first.places[b.key];
        let { least } = size;
        while (b.says && b.says(w, least) < b.says(wide, high)) {
          if (least >= size.most) return null;
          least = Math.min(size.most, least + GAP);
        }
        return { ...size, least };
      };
      const boxes = first.boxes.map((b) => ({ ...b, sizes: remember((w) => sizeOf(b, w)) }));
      const arranged = (tall) => PES.arrange({ boxes, chart: held, width: width - MARGIN * 2, height: tall - headOf(width) - MARGIN, gap: GAP, above });

      let best = null;
      const tried = new Set();
      for (let roomy = height; roomy <= height + HIGHEST; roomy += 40) {
        const loose = arranged(roomy);
        if (!loose) continue;
        // Height that no box can use would go to the chart, so trim it off.
        let snug = Math.ceil(roomy - (loose.chart.h - down));
        if (isPreset(width, snug)) snug += 1; // that shape has a layout of its own
        if (tried.has(snug)) continue;
        tried.add(snug);
        const found = arranged(snug);
        if (found && (!best || found.cost < best.found.cost - 0.002)) best = { height: snug, found: { ...found, chart: { ...found.chart, h: down }, boxes } };
      }
      return best;
    }

    const isPreset = (width, height) => Object.values(PES.SIZES).some((s) => s.w === width && s.h === height);

    function layoutOf(width, height) {
      if (HEIGHTS[width] && !isPreset(width, height) && page(width).height === height) return page(width).found;
      return layout(width, height);
    }

    function shape(size, room = 0) {
      const preset = PES.SIZES[size];
      if (preset?.w) return [preset.w, preset.h];
      const width = room >= ROOM_FOR_WIDE ? WIDE : NARROW;
      return [width, page(width).height];
    }

    function paint(ctx, height, view, width) {
      background(ctx, height, width);
      const inner = width - MARGIN * 2;
      if (width === WIDE) {
        const taken = write(ctx, when, width - MARGIN, 104, SMALL, { fill: SOFT, align: 'right' });
        write(ctx, title, MARGIN, 108, 64, { weight: 800, fill: APRICOT, max: inner - taken - 60, spacing: -1.5 });
        write(ctx, headline, MARGIN, 162, 38, { max: inner });
      } else {
        write(ctx, title, MARGIN, 108, 64, { weight: 800, fill: APRICOT, max: inner, spacing: -1.5 });
        write(ctx, headline, MARGIN, 160, 38, { max: inner });
        if (together) write(ctx, when, width - MARGIN, 160, SMALL, { fill: SOFT, align: 'right' });
        else write(ctx, when, MARGIN, 208, SMALL, { fill: SOFT, max: inner });
      }
      const found = layoutOf(width, height);
      if (!found) return () => null;
      const put = (place) => ({ ...place, x: place.x + MARGIN, y: place.y + headOf(width) });
      const areas = found.boxes.map((b) => ({ draw: b.draw, place: put(found.places[b.key]) }));
      if (found.chart) areas.push({ draw: chart.draw, place: put(found.chart) });
      const drawn = areas.map(({ draw, place }) => ({ place, words: draw(ctx, place) }));
      const areaAt = (x, y) => drawn.find(({ place: p }) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h);
      const wordsAt = (x, y) => areaAt(x, y)?.words(x, y) ?? null;
      return Object.assign(wordsAt, {
        eventAt: (x, y) => areaAt(x, y)?.words.eventAt?.(x, y) ?? null,
        highlightAt: (targetCtx, x, y) => areaAt(x, y)?.words.highlightAt?.(targetCtx, x, y),
      });
    }

    return { ...rest, shape, layout: layoutOf, paint };
  }

  // A box, and what it costs to do without it. No cost given means it stays.
  const choice = (box, without = null) => [
    [{ ...box, sizes: remember(box.sizes) }, 0],
    ...(without === null ? [] : [[null, without]]),
  ];
  const fileName = (start, event) => `${start}-${(event.number || '').replace(/\D/g, '') || 'event'}.png`;

  // ---- The two pictures ----------------------------------------------------------

  // `hidden` lists the sections switched off in the Sections menu.
  PES.resultsPicture = function resultsPicture(s, c, hidden = []) {
    const shows = (key) => !hidden.includes(key);
    const showMilestones = shows('milestones');
    const chart = shows('finish-times') ? finishChart(c, { milestones: showMilestones, key: false }) : null;
    const ages = shows('age-profile') ? agesBox(s) : null;
    const clubs = showMilestones ? clubsBox(s, c, { chart: Boolean(chart) }) : null;
    const team = shows('volunteers') ? teamBox(s.volunteers, c.vests) : null;
    return compose({
      title: s.event.name,
      headline: c.headline,
      event: s.event,
      chart,
      above: 'milestones',
      choices: [
        ages && choice(ages, LEFT_OUT),
        clubs && [...choice(clubs, LEFT_OUT), ...(s.milestones.total ? [[clubsBox(s, c, { chart: Boolean(chart), brief: true }), SHORTENED]] : [])],
        team && choice(team, LEFT_OUT),
        // How many of us there were is the point, so the totals always stay.
        shows('headlines') && choice(totalsBox(s, { hasKey: Boolean(chart && clubs), ages })),
      ].filter(Boolean),
      altText: PES.resultsAltText(s, c),
      filename: fileName('parkrun-summary', s.event),
      numbers: [...(c.crowd.length ? crowdTables(c, { milestones: showMilestones }) : []), ...summaryTables(s)],
    });
  };

  // One runner's morning, from crowdStats with their parkrunner ID. My numbers
  // always stay; the volunteers step aside if there isn't room for them.
  PES.myPicture = function myPicture(c) {
    const p = c.me;
    const team = teamBox({ count: c.volunteers }, c.vests);
    return compose({
      title: `My run at ${p.event.name}`,
      headline: c.headline,
      event: p.event,
      chart: finishChart(c),
      choices: [
        ...[myTimeBox(p), myPlacesBox(p), myRecordBox(p)].filter(Boolean).map((box) => choice(box)),
        ...(team ? [choice(team, STEP_ASIDE)] : []),
      ],
      altText: PES.personalAltText(p, c),
      filename: fileName('my-parkrun', p.event),
      numbers: [myTable(p), ...(c.crowd.length ? crowdTables(c) : [])],
    });
  };

  function myTable(p) {
    const of = (place, total) => `${n(place)} of ${n(total)}`;
    return {
      caption: 'My run',
      head: ['What', 'Mine'],
      rows: [
        p.time !== null && ['Time', PES.formatTime(p.time)],
        p.pb?.pbTime && ['PB here before', PES.formatTime(p.pb.pbTime)],
        ['Position', of(p.position, p.finishers)],
        GENDERS[p.gender] && [`Position among ${GENDERS[p.gender]}`, of(p.genderPosition, p.genderTotal)],
        p.ageGroup && p.ageGroupTotal && [`Position in ${p.ageGroup}`, of(p.ageGroupPosition, p.ageGroupTotal)],
        p.ageGrade && ['Age grade', grade(p.ageGrade)],
        p.runs && ['Runs', n(p.runs)],
        p.runsToNext && [`Parkruns to my ${p.event.juniors ? 'next wristband' : `${n(p.nextMilestone)} club`}`, n(p.runsToNext)],
        p.vols > 0 && ['Volunteer credits', n(p.vols)],
        p.vols > 0 && p.volsToNext && [`Credits to my V${n(p.nextVolunteerMilestone)} club`, n(p.volsToNext)],
      ].filter(Boolean),
    };
  }

  // What the boxes show, and the details that no longer have room in a picture.
  function summaryTables(s) {
    const count = (g) => g.pb + g.noPB;
    const rows = (list) => list.filter(([, value]) => value !== null && value !== undefined);
    const clubs = [
      ...Object.entries(s.runMilestones).map(([club, v]) => [`${n(club)} parkruns`, v]),
      ...Object.entries(s.volunteerMilestones).map(([club, v]) => [`Volunteered ${n(club)} times`, v]),
    ].filter(([, v]) => v > 0);
    return [
      s.ageProfile.length && {
        caption: 'Finishers by age',
        head: ['Age', 'Finishers', 'Male', 'Female', 'Other'],
        rows: s.ageProfile.map((b) => [b.label, ...[['male', 'female', 'other', 'unknown'], ['male'], ['female'], ['other', 'unknown']]
          .map((list) => n(list.reduce((sum, g) => sum + count(b[g]), 0)))]),
      },
      clubs.length && { caption: 'Milestones reached', head: ['Milestone', 'People'], rows: clubs.map(([club, v]) => [club, n(v)]) },
      {
        caption: 'Everything else',
        head: ['What', 'Number'],
        rows: rows([
          ['Finishers', n(s.participants)],
          ['Male', n(s.genders.male)],
          ['Female', n(s.genders.female)],
          ['Other', n(s.genders.other)],
          ['No barcode', n(s.genders.unknown)],
          ['PBs, male', n(s.pb.male)],
          ['PBs, female', n(s.pb.female)],
          ['PBs, other', n(s.pb.other)],
          ['First ever parkrun', n(s.first.anywhere)],
          ['First time here', n(s.first.here)],
          ['Fastest', s.times.fastest === null ? null : PES.formatTime(s.times.fastest)],
          ['Median', s.times.median === null ? null : PES.formatTime(s.times.median)],
          ['Slowest', s.times.slowest === null ? null : PES.formatTime(s.times.slowest)],
          ['Average age', s.averageAge === null ? null : n(s.averageAge)],
          ['Top age grade', s.topAgeGrade === null ? null : grade(s.topAgeGrade)],
          ['One parkrun from a milestone', n(s.milestones.nextWeek)],
          s.milestones.volunteerNextWeek > 0 && ['One credit from a volunteer milestone', n(s.milestones.volunteerNextWeek)],
          ['Volunteers', n(s.volunteers.count)],
          ['Volunteer roles', n(s.volunteers.roles)],
          ['First-time volunteers', n(s.volunteers.firstTime)],
          ['Took part and volunteered', n(s.volunteers.ranToday)],
          s.volunteers.parkwalkers > 0 && ['Parkwalkers', n(s.volunteers.parkwalkers)],
          ['Distance together', `${n(s.distanceKm)} km`],
        ].filter(Boolean)),
      },
    ].filter(Boolean);
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
