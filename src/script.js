// Entry point: decides what kind of page this is, then builds its card.
// Results pages get the event infographic (plus the reader's own card if they
// have told us which row is theirs); event history and parkrunner pages are
// handled by history.js and athlete.js.

// Parkrun club shirt / wristband colours with WCAG-checked foreground ink
// (no black text-stroke needed).
const RUN_CLUBS = {
  10: { label: '10', sub: 'U18', bg: '#0E7C7B', fg: '#FFFFFF' },
  25: { label: '25', bg: '#5B3FA6', fg: '#FFFFFF' },
  50: { label: '50', bg: '#DC2626', fg: '#FFFFFF' },
  100: { label: '100', bg: '#18181B', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
  250: { label: '250', bg: '#169C6F', fg: '#FFFFFF' },
  500: { label: '500', bg: '#2563EB', fg: '#FFFFFF' },
  1000: { label: '1K', bg: '#EAB308', fg: '#18181B' },
};

const JUNIOR_CLUBS = {
  11: { label: 'Half', sub: '11', bg: '#F9C846', fg: '#18181B' },
  21: { label: 'Marathon', sub: '21', bg: '#F97B22', fg: '#18181B' },
  50: { label: 'Ultra', sub: '50', bg: '#9333EA', fg: '#FFFFFF' },
  100: { label: '100', bg: '#18181B', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
  250: { label: '250', bg: '#169C6F', fg: '#FFFFFF' },
};

const VOLUNTEER_CLUBS = {
  25: { label: 'V25', bg: '#7E22CE', fg: '#FFFFFF' },
  50: { label: 'V50', bg: '#BE185D', fg: '#FFFFFF' },
  100: { label: 'V100', bg: '#0F766E', fg: '#FFFFFF' },
  250: { label: 'V250', bg: '#1D4ED8', fg: '#FFFFFF' },
  500: { label: 'V500', bg: '#92400E', fg: '#FFFFFF' },
  1000: { label: 'V1K', bg: '#EAB308', fg: '#18181B' },
};

// Simplified, modular sections a Run Director can switch off.
// Hiding either sibling in a 2-column band lets the other expand cleanly.
const TILES = [
  ['headlines', 'Headline numbers'],
  ['age-profile', 'Age profile'],
  ['finish-times', 'Finish times'],
  ['milestones', 'Milestones'],
  ['volunteers', 'Volunteer team'],
];
const HIDDEN_TILES_KEY = 'pes-hidden-tiles';
const ME_KEY = 'pes-my-parkrunner-id';

const fmt = (value) => Number(value ?? 0).toLocaleString('en-GB');
const pct = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '0%');


function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}


function colourDot(colour) {
  const dot = el('span', 'pes-dot');
  dot.style.backgroundColor = colour;
  return dot;
}


function propBar(segments) {
  const bar = el('div', 'pes-prop-bar');
  for (const { fraction, colour } of segments) {
    if (fraction <= 0) continue;
    const seg = el('div', 'pes-prop-seg');
    seg.style.width = `${Math.max(fraction * 100, 1.5).toFixed(2)}%`;
    seg.style.backgroundColor = colour;
    bar.append(seg);
  }
  return bar;
}


// ---- Band 1: Event Banner ---------------------------------------------------

function createHeader(target, event) {
  const banner = el('header', 'pes-banner');
  banner.id = 'ghead';

  const titleWrap = el('div', 'pes-banner-title');
  titleWrap.append(el('h1', null, event.name));
  if (event.number) titleWrap.append(el('span', 'pes-event-num', event.number));

  const meta = el('div', 'pes-banner-meta');
  if (event.date) meta.append(el('span', 'pes-event-date', event.date));
  meta.append(el('span', 'pes-event-tag', event.juniors ? '2K' : '5K'));

  banner.append(titleWrap, meta);
  target.append(banner);
}


// ---- Band 2: Headline KPI Strip ---------------------------------------------

function createKpiCard(extraClass) {
  return el('div', `pes-panel pes-kpi${extraClass ? ` ${extraClass}` : ''}`);
}


function createHeadlineBand(target, s) {
  const band = el('section', 'pes-band pes-band-kpi');
  band.dataset.tile = 'headlines';
  const C = PES.charts.COLOURS;

  // 1. Participants + horizontal gender proportion bar.
  // Fixed order: 'Other' stays between M and F, never adjacent to 'No barcode'.
  const pCard = createKpiCard('pes-kpi-participants');
  pCard.append(
    el('p', 'pes-kpi-label', 'Participants'),
    el('p', 'pes-kpi-value', fmt(s.participants)),
  );
  const pFoot = el('div', 'pes-kpi-foot');
  pFoot.append(propBar([
    { fraction: s.genders.male / s.participants, colour: C.gender.male },
    { fraction: s.genders.other / s.participants, colour: C.gender.other },
    { fraction: s.genders.female / s.participants, colour: C.gender.female },
    { fraction: s.genders.unknown / s.participants, colour: C.gender.unknown },
  ]));
  const pSub = el('p', 'pes-kpi-sub');
  const genderBits = [
    [s.genders.male, 'M', C.gender.male],
    [s.genders.other, 'Other', C.gender.other],
    [s.genders.female, 'F', C.gender.female],
    [s.genders.unknown, 'No barcode', C.gender.unknown],
  ];
  for (const [count, label, colour] of genderBits) {
    if (!count) continue;
    const span = el('span', 'pes-kpi-item');
    span.append(colourDot(colour), `${fmt(count)} ${label}`);
    pSub.append(span);
  }
  pFoot.append(pSub);
  pCard.append(pFoot);

  // 2. Personal Bests (on 0-100% of all participants scale).
  const pbCard = createKpiCard('pes-kpi-pb');
  const pbHead = el('div', 'pes-kpi-head');
  pbHead.append(
    el('p', 'pes-kpi-label', 'Personal Bests'),
    el('span', 'pes-kpi-pct pes-accent', pct(s.pb.total, s.participants)),
  );
  pbCard.append(pbHead, el('p', 'pes-kpi-value', fmt(s.pb.total)));
  const pbFoot = el('div', 'pes-kpi-foot');
  pbFoot.append(propBar([
    { fraction: s.pb.male / s.participants, colour: C.gender.male },
    { fraction: s.pb.other / s.participants, colour: C.gender.other },
    { fraction: s.pb.female / s.participants, colour: C.gender.female },
  ]));
  const pbParts = [
    s.pb.male && `${fmt(s.pb.male)} M`,
    s.pb.female && `${fmt(s.pb.female)} F`,
    s.pb.other && `${fmt(s.pb.other)} Other`,
  ].filter(Boolean);
  pbFoot.append(el('p', 'pes-kpi-sub', pbParts.length ? pbParts.join(' · ') : 'of finishers'));
  pbCard.append(pbFoot);

  // 3. First Timers (same 0-100% of all participants scale as PBs).
  const ftCard = createKpiCard('pes-kpi-first');
  const ftHead = el('div', 'pes-kpi-head');
  const ftPct = el('span', 'pes-kpi-pct', pct(s.first.total, s.participants));
  ftPct.style.color = C.first.here;
  ftHead.append(el('p', 'pes-kpi-label', 'First Timers'), ftPct);
  ftCard.append(ftHead, el('p', 'pes-kpi-value', fmt(s.first.total)));
  const ftFoot = el('div', 'pes-kpi-foot');
  ftFoot.append(propBar([
    { fraction: s.first.anywhere / s.participants, colour: C.first.anywhere },
    { fraction: s.first.here / s.participants, colour: C.first.here },
  ]));
  const ftSub = el('p', 'pes-kpi-sub');
  const ftBits = [
    [s.first.anywhere, 'first ever', C.first.anywhere],
    [s.first.here, 'first here', C.first.here],
  ];
  for (const [count, label, colour] of ftBits) {
    if (!count && s.first.total > 0) continue;
    const span = el('span', 'pes-kpi-item');
    span.append(colourDot(colour), `${fmt(count)} ${label}`);
    ftSub.append(span);
  }
  ftFoot.append(ftSub);
  ftCard.append(ftFoot);

  // 4. Volunteers.
  const vCard = createKpiCard('pes-kpi-volunteers');
  const vHead = el('div', 'pes-kpi-head');
  vHead.append(el('p', 'pes-kpi-label', 'Volunteers'));
  const vest = PES.icon('hiviz', 'Volunteer vest');
  vest.className = 'pes-kpi-icon';
  vHead.append(vest);
  vCard.append(vHead, el('p', 'pes-kpi-value', fmt(s.volunteers.count)));
  const vSubParts = [
    s.volunteers.roles && `${fmt(s.volunteers.roles)} roles`,
    s.volunteers.firstTime && `${fmt(s.volunteers.firstTime)} first-time`,
  ].filter(Boolean);
  const vFoot = el('div', 'pes-kpi-foot');
  vFoot.append(el('p', 'pes-kpi-sub', vSubParts.length ? vSubParts.join(' · ') : 'hi-viz heroes'));
  vCard.append(vFoot);

  // 5. Combined Distance.
  const dCard = createKpiCard('pes-kpi-distance');
  dCard.append(el('p', 'pes-kpi-label', 'Combined Distance'));
  const dVal = el('p', 'pes-kpi-value');
  dVal.append(fmt(s.distanceKm), el('span', 'pes-kpi-unit', 'km'));
  dCard.append(dVal);
  const dFoot = el('div', 'pes-kpi-foot');
  dFoot.append(el('p', 'pes-kpi-sub', `${fmt(s.participants)} × ${s.event.juniors ? 2 : 5} km together`));
  dCard.append(dFoot);

  band.append(pCard, pbCard, ftCard, vCard, dCard);
  target.append(band);
}


// ---- Band 3: Distributions (Age Profile + Finish Times) ---------------------

function miniStat(label, value, accent = false) {
  const wrap = el('div', 'pes-mini-stat');
  wrap.append(
    el('div', 'pes-mini-stat-label', label),
    el('div', `pes-mini-stat-value${accent ? ' pes-accent' : ''}`, value),
  );
  return wrap;
}


function createChartsBand(target, s) {
  if (!s.ageProfile.length && !s.times.profile.length) return;

  const band = el('section', 'pes-band pes-band-charts');
  const C = PES.charts.COLOURS;

  if (s.ageProfile.length) {
    const panel = el('div', 'pes-panel pes-panel-age');
    panel.dataset.tile = 'age-profile';

    const head = el('div', 'pes-panel-head');
    const left = el('div');
    left.append(el('h2', 'pes-panel-title', 'Age Profile'));

    const legend = el('div', 'pes-inline-legend');
    const present = [
      ['male', 'Male', C.gender.male],
      ['female', 'Female', C.gender.female],
      ['other', 'Other', C.gender.other],
      ['unknown', 'No barcode', C.gender.unknown],
    ];
    for (const [key, label, colour] of present) {
      if (!s.ageProfile.some((b) => (b[key]?.pb ?? 0) + (b[key]?.noPB ?? 0) > 0)) continue;
      const item = el('span', 'pes-legend-item');
      item.append(colourDot(colour), label);
      legend.append(item);
    }
    left.append(legend);
    head.append(left);

    const stats = el('div', 'pes-mini-stats');
    if (s.averageAge !== null) stats.append(miniStat('Avg Age', `${s.averageAge} yrs`));
    if (s.topAgeGrade !== null) stats.append(miniStat('Top Grade', `${Number(s.topAgeGrade).toFixed(1)}%`, true));
    if (stats.childElementCount) head.append(stats);

    panel.append(head);
    PES.charts.ageProfile(panel, s.ageProfile);
    band.append(panel);
  }

  if (s.times.profile.length) {
    const panel = el('div', 'pes-panel pes-panel-times');
    panel.dataset.tile = 'finish-times';

    const head = el('div', 'pes-panel-head');
    const left = el('div');
    left.append(
      el('h2', 'pes-panel-title', 'Finish Times'),
      el('p', 'pes-panel-sub', 'Finishers per minute'),
    );
    head.append(left);

    const stats = el('div', 'pes-mini-stats');
    if (s.times.fastest !== null) stats.append(miniStat('First', PES.formatTime(s.times.fastest)));
    if (s.times.median !== null) stats.append(miniStat('Median', PES.formatTime(s.times.median), true));
    if (s.times.slowest !== null) stats.append(miniStat('Tail', PES.formatTime(s.times.slowest)));
    if (stats.childElementCount) head.append(stats);

    panel.append(head);
    PES.charts.finishTimes(panel, s.times.profile, {
      peak: s.times.peak,
      median: s.times.median,
    });
    band.append(panel);
  }

  target.append(band);
}


// ---- Band 4: Milestones & Volunteer Team ------------------------------------

function milestoneChip(meta, count) {
  const chip = el('span', 'pes-chip');
  chip.style.backgroundColor = meta.bg;
  chip.style.color = meta.fg;
  if (meta.border) chip.style.border = `1px solid ${meta.border}`;

  const lbl = el('span', 'pes-chip-label', meta.label);
  if (meta.sub) lbl.append(' ', el('span', 'pes-chip-sub', meta.sub));
  const badge = el('span', 'pes-chip-count', `×${fmt(count)}`);
  chip.append(lbl, badge);
  return chip;
}


function createCommunityBand(target, s) {
  const band = el('section', 'pes-band pes-band-community');

  // Milestones card: official club shirt pills instead of a 13-slice donut.
  const mPanel = el('div', 'pes-panel pes-panel-milestones');
  mPanel.dataset.tile = 'milestones';

  const mHead = el('div', 'pes-panel-head-inline');
  const mLeft = el('div', 'pes-head-pair');
  mLeft.append(
    el('h2', 'pes-panel-title', 'Milestones Achieved'),
    el('span', 'pes-head-total', fmt(s.milestones.total)),
  );
  const mSplit = [
    s.milestones.run && `${fmt(s.milestones.run)} run`,
    s.milestones.volunteer && `${fmt(s.milestones.volunteer)} volunteer`,
  ].filter(Boolean);
  mHead.append(mLeft);
  if (mSplit.length) mHead.append(el('span', 'pes-panel-sub', mSplit.join(' · ')));
  mPanel.append(mHead);

  const chipRows = el('div', 'pes-milestone-rows');
  const runMeta = s.event.juniors ? JUNIOR_CLUBS : RUN_CLUBS;
  const runOrder = s.event.juniors ? PES.JUNIOR_MILESTONES : PES.RUN_MILESTONES;

  const runRow = el('div', 'pes-milestone-chips');
  for (const club of runOrder) {
    const count = s.runMilestones[club] ?? 0;
    if (count > 0 && runMeta[club]) runRow.append(milestoneChip(runMeta[club], count));
  }
  if (runRow.childElementCount) chipRows.append(runRow);

  const volRow = el('div', 'pes-milestone-chips');
  for (const club of PES.VOLUNTEER_MILESTONES) {
    const count = s.volunteerMilestones[club] ?? 0;
    if (count > 0) volRow.append(milestoneChip(VOLUNTEER_CLUBS[club], count));
  }
  if (volRow.childElementCount) chipRows.append(volRow);

  if (chipRows.childElementCount === 0) {
    chipRows.append(el('p', 'pes-panel-sub', 'No milestone clubs reached today'));
  }
  mPanel.append(chipRows);

  if (s.milestones.nextWeek) {
    const note = el('p', 'pes-milestone-note');
    note.append(
      el('strong', 'pes-accent', fmt(s.milestones.nextWeek)),
      ` ${s.milestones.nextWeek === 1 ? 'parkrunner is' : 'parkrunners are'} one run away from a milestone next week`,
    );
    mPanel.append(note);
  }

  // Unified Volunteer Team card.
  const vPanel = el('div', 'pes-panel pes-panel-volunteers');
  vPanel.dataset.tile = 'volunteers';

  const vHead = el('div', 'pes-panel-head-inline');
  const vLeft = el('div', 'pes-head-pair');
  const vest = PES.icon('hiviz', 'Volunteer vest');
  vest.className = 'pes-kpi-icon';
  vLeft.append(vest, el('h2', 'pes-panel-title', 'Volunteer Team'));
  vHead.append(vLeft, el('span', 'pes-head-total', fmt(s.volunteers.count)));
  vPanel.append(vHead);

  const hasDetails = s.volunteers.roles > 0 || s.volunteers.firstTime > 0 || s.volunteers.ranToday > 0 || s.milestones.volunteer > 0;
  if (hasDetails) {
    const grid = el('div', 'pes-vol-grid');
    const cells = [
      [s.volunteers.roles, 'Roles covered'],
      [s.volunteers.firstTime, 'First-time volunteers'],
      [s.volunteers.ranToday, 'Ran & volunteered'],
      [s.milestones.volunteer, 'Volunteer milestones'],
    ];
    for (const [value, label] of cells) {
      const cell = el('div', 'pes-vol-cell');
      cell.append(el('div', 'pes-vol-val', fmt(value)), el('div', 'pes-vol-lbl', label));
      grid.append(cell);
    }
    vPanel.append(grid);
  } else {
    vPanel.append(el('p', 'pes-panel-sub', 'Thank you to everyone who made today possible!'));
  }

  band.append(mPanel, vPanel);
  target.append(band);
}


function buildInfographic(card, s) {
  card.replaceChildren();
  card.dataset.reflow = 'true';
  createHeader(card, s.event);
  createHeadlineBand(card, s);
  createChartsBand(card, s);
  createCommunityBand(card, s);
}


async function applyHiddenTiles(card) {
  const hidden = await PES.prefs.get(HIDDEN_TILES_KEY, []);
  for (const node of card.querySelectorAll('[data-tile]')) {
    node.style.display = hidden.includes(node.dataset.tile) ? 'none' : '';
  }
  // Collapse any 2-column band whose panels are all hidden so no empty gap remains.
  for (const band of card.querySelectorAll('.pes-band')) {
    if (band.dataset.tile) continue;
    const panels = [...band.querySelectorAll('[data-tile]')];
    const anyVisible = panels.some((p) => p.style.display !== 'none');
    band.style.display = anyVisible ? '' : 'none';
  }
  // Resize charts so a remaining sibling fills 100% width immediately.
  requestAnimationFrame(() => {
    for (const canvas of card.querySelectorAll('canvas')) {
      const chart = globalThis.Chart?.getChart(canvas);
      if (chart) {
        chart.resize();
        chart.update('none');
      }
    }
  });
}


function createTilePicker(card) {
  const details = el('details', 'pes-tiles');
  const summary = el('summary', null, 'Sections ▾');
  details.append(summary);

  const menu = el('div', 'pes-tiles-menu');
  details.append(menu);

  PES.prefs.get(HIDDEN_TILES_KEY, []).then((hidden) => {
    for (const [tile, label] of TILES) {
      const wrap = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !hidden.includes(tile);
      input.addEventListener('change', async () => {
        const now = await PES.prefs.get(HIDDEN_TILES_KEY, []);
        const next = input.checked ? now.filter((t) => t !== tile) : [...new Set([...now, tile])];
        await PES.prefs.set(HIDDEN_TILES_KEY, next);
        applyHiddenTiles(card);
      });
      wrap.append(input, ` ${label}`);
      menu.append(wrap);
    }
  });
  return details;
}


// ---- "Find me": the reader's own card -----------------------------------------
// The reader picks their own row once; only their parkrunner ID is kept, in
// extension storage on this device. The card itself never shows a name.

function personalCard(data, athleteId, anchor) {
  document.querySelector('#pes-me-wrap')?.remove();
  const p = PES.personalStats(data, athleteId);
  if (!p) return false;

  const wrap = document.createElement('div');
  wrap.id = 'pes-me-wrap';
  const card = PES.createCard('pes-me');
  wrap.append(card);
  anchor.after(wrap);

  // Band 1: Banner matching #infographic.
  card.append(PES.ui.banner(`My run at ${p.event.name}`, {
    badge: p.event.number,
    meta: p.event.date,
    tag: p.event.juniors ? '2K' : '5K',
  }));

  // Band 2: Bento KPI strip.
  const kpiBand = el('section', 'pes-band pes-band-kpi');
  if (p.time !== null) {
    let pbSub = null;
    let pbClass = '';
    if (p.pb?.kind === 'new') {
      pbSub = 'New PB!';
      pbClass = 'pes-positive';
    } else if (p.pb?.kind === 'first') {
      pbSub = 'First time here!';
      pbClass = 'pes-first';
    } else if (p.pb?.kind === 'gap') {
      pbSub = p.pb.seconds > 0
        ? `+${PES.formatTime(p.pb.seconds)} vs PB ${PES.formatTime(p.pb.pbTime)}`
        : `Matched PB ${PES.formatTime(p.pb.pbTime)}`;
    }
    kpiBand.append(PES.ui.kpiTile({
      label: 'Finish Time',
      value: PES.formatTime(p.time),
      sub: pbSub,
      subClass: pbClass,
    }));
  }

  const genderSub = (p.gender === 'male' || p.gender === 'female')
    ? `${fmt(p.genderPosition)} / ${fmt(p.genderTotal)} ${p.gender === 'male' ? 'men' : 'women'}`
    : `of ${fmt(p.finishers)} finishers`;
  kpiBand.append(PES.ui.kpiTile({
    label: 'Overall',
    value: fmt(p.position),
    unit: `/ ${fmt(p.finishers)}`,
    sub: genderSub,
  }));

  if (p.ageGroup && p.ageGroupTotal) {
    kpiBand.append(PES.ui.kpiTile({
      label: 'Age Group',
      value: fmt(p.ageGroupPosition),
      unit: `/ ${fmt(p.ageGroupTotal)}`,
      sub: p.ageGroup,
    }));
  }

  if (p.ageGrade) {
    kpiBand.append(PES.ui.kpiTile({
      label: 'Age Grade',
      value: `${Number(p.ageGrade).toFixed(1)}%`,
      sub: p.runs ? `${fmt(p.runs)} parkruns` : 'Age-graded score',
    }));
  }

  if (p.runsToNext) {
    kpiBand.append(PES.ui.kpiTile({
      label: 'Next Milestone',
      value: fmt(p.runsToNext),
      unit: 'to go',
      accent: p.runsToNext === 1,
      sub: `Until ${p.nextMilestone} club`,
    }));
  }
  card.append(kpiBand);

  // Band 3: Recessed bento chart box inside the card.
  if (p.minute !== null) {
    const stats = PES.resultsStats(data);
    const chartBand = el('section', 'pes-band pes-band-charts');
    const panel = PES.ui.chartPanel({
      title: 'Where I finished',
      sub: 'Finishers per minute',
      stats: [
        stats.times.fastest !== null && { label: 'First', value: PES.formatTime(stats.times.fastest) },
        p.time !== null && { label: 'Me', value: PES.formatTime(p.time), accent: true },
        stats.times.median !== null && { label: 'Median', value: PES.formatTime(stats.times.median) },
        stats.times.slowest !== null && { label: 'Tail', value: PES.formatTime(stats.times.slowest) },
      ],
    });
    PES.charts.finishTimes(panel, stats.times.profile, {
      id: 'pes-me-times',
      highlightMinute: p.minute,
      height: 190,
    });
    chartBand.append(panel);
    card.append(chartBand);
  }

  const myYear = document.createElement('a');
  myYear.className = 'pes-button pes-button-accent';
  myYear.href = `/parkrunner/${athleteId}/all/`;
  myYear.textContent = 'My parkrun year →';

  const forget = PES.button('Not me – forget', async () => {
    await PES.prefs.remove(ME_KEY);
    wrap.remove();
    personalPrompt(data, anchor);
  });
  forget.classList.add('pes-button-subtle');

  const toolbar = PES.addShareToolbar(card, {
    filename: `my-parkrun-${(p.event.number || 'result').replace(/\D/g, '')}.png`,
    getText: () => PES.personalText(p),
    extras: [myYear, forget],
  });
  toolbar.classList.add('pes-toolbar-small');
  return true;
}


// Compact collapsed "My run" section shown below the event infographic until
// the reader picks themselves, making the personal card discoverable in place.
function personalPrompt(data, anchor) {
  document.querySelector('#pes-me-wrap')?.remove();

  const wrap = document.createElement('div');
  wrap.id = 'pes-me-wrap';
  const card = PES.createCard('pes-me');
  card.classList.add('pes-me-prompt');
  wrap.append(card);
  anchor.after(wrap);

  let activeListener = null;
  function stopPicking() {
    document.body.classList.remove('pes-picking-me');
    if (!activeListener) return;
    document.removeEventListener('click', activeListener, true);
    activeListener = null;
  }

  function showIdle() {
    stopPicking();
    card.classList.remove('pes-me-picking');
    card.replaceChildren();

    const copy = el('div', 'pes-me-prompt-copy');
    copy.append(
      el('strong', 'pes-me-prompt-title', 'My run'),
      el('span', 'pes-me-prompt-text', 'Positions, age-group rank, PB gap and finish-time highlight — stored on this device only.'),
    );

    const findMe = PES.button('Find me', showPicking);
    findMe.classList.add('pes-button-primary');

    card.append(copy, findMe);
  }

  function showPicking() {
    stopPicking();
    document.body.classList.add('pes-picking-me');
    card.classList.add('pes-me-picking');
    card.replaceChildren();

    const copy = el('div', 'pes-me-prompt-copy');
    copy.append(
      el('strong', 'pes-me-prompt-title', 'My run'),
      el('span', 'pes-me-prompt-text', 'Click a name in the results table below — only the parkrunner ID is kept, on this device.'),
    );

    const cancel = PES.button('Cancel', showIdle);
    cancel.classList.add('pes-button-subtle');

    card.append(copy, cancel);

    activeListener = async (event) => {
      const row = event.target.closest('.Results-table-row');
      if (!row) return;
      const link = row.querySelector('a[href*="/parkrunner/"]');
      const id = link?.getAttribute('href').match(/\/parkrunner\/(\d+)/)?.[1];
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      stopPicking();
      await PES.prefs.set(ME_KEY, id);
      personalCard(data, id, anchor);
      document.querySelector('#pes-me')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    document.addEventListener('click', activeListener, true);
  }

  showIdle();
  return wrap;
}


function createInfographicElement() {
  let infographic = document.querySelector('#infographic');
  if (infographic) return infographic;

  const header = document.querySelector('.Results-header');
  if (!header) return null;
  infographic = PES.createCard('infographic');
  infographic.innerHTML = '<code>Preparing summary...</code>';
  header.before(infographic);
  return infographic;
}


async function renderResults() {
  const card = createInfographicElement();
  if (!card) return;

  const url = String(window.location.href);
  const data = PES.extractResults(document, url);
  if (data.finishers.length === 0) {
    card.remove();
    return;
  }
  const stats = PES.resultsStats(data);
  buildInfographic(card, stats);
  await applyHiddenTiles(card);

  const toolbar = PES.addShareToolbar(card, {
    filename: `parkrun-summary-${(stats.event.number || 'event').replace(/\D/g, '')}.png`,
    getText: () => PES.resultsReportText(stats),
    getAltText: () => PES.resultsAltText(stats),
    extras: [createTilePicker(card)],
  });
  const credit = PES.creditLine();
  toolbar.after(credit);

  const me = await PES.prefs.get(ME_KEY, null);
  if (me) personalCard(data, me, credit);
  else personalPrompt(data, credit);
}


function setUpCharts() {
  if (typeof ChartDataLabels !== 'undefined') {
    Chart.register(ChartDataLabels);
    Chart.defaults.set('plugins.datalabels', { display: false });
  }
}


function main() {
  const type = PES.pageType(String(window.location.href));
  if (!type) return;

  // parkrun sometimes serves a "are you human?" check first; wait it out.
  if (document.title.includes('Human')) {
    setTimeout(main, 100);
    return;
  }

  setUpCharts();
  if (type === 'results') renderResults();
  if (type === 'eventhistory') PES.renderHistory();
  if (type === 'athlete') PES.renderYear();
}


if (document.readyState === 'complete') main();
else window.addEventListener('load', main);
