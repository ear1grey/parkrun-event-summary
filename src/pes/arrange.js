// Decides where the boxes in a picture go. It tries every arrangement and keeps
// the one that wastes least, so a quiet week and a busy one each get a layout
// that suits what there is to say.
//
// Nothing is drawn here. A box is { key, sizes(width) }, where `sizes` gives
// { least, most, waste, cost } for that width, or null if it is too narrow: the
// least height that holds its words, the most it can put to good use, how much
// of its width stays blank (0 to 1), and a penalty for a size that works but
// isn't its best. The chart is { least(w),
// most(w), cost(w, h, share), prefers }, where `least` is null if `w` is too narrow; it takes all the room that no box needs,
// until it has `prefers` of the frame. After that it goes halves with them.
(function (global) {
  'use strict';

  const PES = global.PES;
  const COLUMNS = 12;
  const SIDES = [0.26, 0.3, 0.34, 0.38, 0.42];
  const OUT_OF_ORDER = 0.004;

  // Every way of sharing keys out into rows, each in their usual order.
  function groupings(keys) {
    if (keys.length === 0) return [[]];
    const [first, ...rest] = keys;
    return groupings(rest).flatMap((rows) => [
      [[first], ...rows],
      ...rows.map((row, i) => [[first, ...row], ...rows.filter((_, j) => j !== i)]),
    ]);
  }

  // Every way of dividing twelve columns between `count` boxes, two at least.
  function splits(count, left = COLUMNS) {
    if (count === 1) return left >= 2 ? [[left]] : [];
    const found = [];
    for (let first = 2; first <= left - 2 * (count - 1); first += 1) {
      for (const rest of splits(count - 1, left - first)) found.push([first, ...rest]);
    }
    return found;
  }

  // Shares spare height between the rows that can use it. Returns what's left.
  function stretch(rows, spare) {
    let left = spare;
    let open = rows.filter((r) => r.most > r.h);
    while (left > 0.5 && open.length) {
      const each = left / open.length;
      for (const row of open) {
        const more = Math.min(each, row.most - row.h);
        row.h += more;
        left -= more;
      }
      open = open.filter((r) => r.most - r.h > 0.5);
    }
    return left;
  }

  // The part of a row that its boxes have nothing to put in.
  const blankIn = (cells, h) => cells.reduce((sum, { w, most, waste = 0 }) => sum + w * (h - Math.min(h, most) * (1 - waste)), 0);

  const total = (rows, gap) => rows.reduce((sum, r) => sum + r.h, 0) + gap * Math.max(0, rows.length - 1);

  PES.arrange = function arrange({ boxes, chart, width, height, gap, above = null }) {
    const order = boxes.map((b) => b.key);
    const byKey = new Map(boxes.map((b) => [b.key, b]));
    const area = width * height;

    // The best way to stand these boxes in one row of width `w`, or null.
    const known = new Map();
    function rowOf(keys, w) {
      const id = `${keys.join()}@${w}`;
      if (known.has(id)) return known.get(id);
      let best = null;
      for (const split of splits(keys.length)) {
        const room = w - gap * (keys.length - 1);
        const cells = keys.map((key, i) => {
          const cell = (room * split[i]) / COLUMNS;
          return { key, w: cell, ...byKey.get(key).sizes(cell) };
        });
        if (cells.some((c) => c.least === undefined)) continue;
        const h = Math.max(...cells.map((c) => c.least));
        const blank = blankIn(cells, h);
        const cost = cells.reduce((sum, c) => sum + (c.cost ?? 0), 0);
        // A lower row leaves more for the chart, so it counts for a little too.
        const score = blank + cost * area + h * w * 0.25;
        if (!best || score < best.score) best = { cells, h, most: Math.max(h, Math.min(...cells.map((c) => c.most))), cost, score };
      }
      known.set(id, best);
      return best;
    }

    // Fresh copies, as `stretch` changes them. Null if any row can't be made.
    const rowsOf = (groups, w) => {
      const rows = groups.map((keys) => rowOf(keys, w));
      return rows.includes(null) ? null : rows.map((r) => ({ ...r }));
    };

    let leadRow = null;
    let leadOffset = 0;
    let bodyOrder = order;
    if (chart && above && byKey.has(above)) {
      leadRow = rowOf([above], width);
      if (!leadRow) return null;
      leadOffset = leadRow.h + gap;
      if (leadOffset >= height) return null;
      bodyOrder = order.filter((k) => k !== above);
    }
    const bodyHeight = height - leadOffset;

    let best = null;
    // Scores one arrangement: `main` rows under the chart, `side` boxes stacked
    // beside it, down to the bottom if `full` or only as far as the chart goes.
    function consider(groups, side, sideWidth, full) {
      const mainWidth = side.length ? width - gap - sideWidth : width;
      const under = rowsOf(groups, full ? mainWidth : width);
      const beside = rowsOf(side.map((key) => [key]), sideWidth);
      if (!under || !beside) return;

      const lowest = chart ? chart.least(mainWidth) : 0;
      if (lowest === null) return;
      const below = total(under, gap) + (under.length && chart ? gap : 0);
      let band = bodyHeight - below;
      const reach = () => (full ? bodyHeight : band);
      if (band < lowest) return;
      if (total(beside, gap) > reach()) return;

      let blank = 0;
      const plenty = chart ? Math.max(lowest, ((chart.prefers ?? 1) * area) / mainWidth) : Infinity;
      if (band > plenty) band -= (band - plenty) / 2 - stretch(under, (band - plenty) / 2);
      const most = chart ? Math.max(lowest, chart.most(mainWidth)) : 0;
      if (band > most) {
        const needed = full || !side.length ? most : Math.max(most, total(beside, gap));
        const unused = stretch(under, band - needed);
        blank += Math.max(0, unused + needed - most) * mainWidth;
        band = needed + unused;
      }
      if (side.length) blank += stretch(beside, reach() - total(beside, gap)) * sideWidth;
      if (leadRow) blank += blankIn(leadRow.cells, leadRow.h);
      for (const row of [...under, ...beside]) blank += blankIn(row.cells, row.h);

      const seen = [...side, ...groups.flat()].map((key) => order.indexOf(key));
      const muddle = seen.reduce((sum, at, i) => sum + seen.slice(i + 1).filter((later) => later < at).length, 0);
      const cost = blank / area +
        (leadRow ? leadRow.cost : 0) +
        [...under, ...beside].reduce((sum, r) => sum + r.cost, 0) +
        (chart ? chart.cost(mainWidth, band, (mainWidth * band) / area) : 0) +
        muddle * OUT_OF_ORDER;
      if (best && cost >= best.cost - 1e-9) return;

      const places = {};
      const lay = (rows, x, from) => {
        let y = from;
        for (const row of rows) {
          let left = x;
          for (const c of row.cells) {
            places[c.key] = { x: left, y, w: c.w, h: row.h };
            left += c.w + gap;
          }
          y += row.h + gap;
        }
      };
      if (leadRow) lay([leadRow], 0, 0);
      lay(under, 0, leadOffset + (chart ? band + gap : 0));
      lay(beside, mainWidth + gap, leadOffset);
      best = { cost, blank: blank / area, chart: chart ? { x: 0, y: leadOffset, w: mainWidth, h: band } : null, places };
    }

    for (let mask = 0; mask < 2 ** bodyOrder.length; mask += 1) {
      const side = bodyOrder.filter((_, i) => mask & (1 << i));
      if (side.length && !chart) continue;
      const rest = bodyOrder.filter((key) => !side.includes(key));
      for (const groups of groupings(rest)) {
        if (!side.length) consider(groups, side, 0, false);
        else {
          for (const share of SIDES) {
            consider(groups, side, width * share, false);
            if (groups.length) consider(groups, side, width * share, true);
          }
        }
      }
    }
    return best;
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
