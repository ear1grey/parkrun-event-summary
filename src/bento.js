// The Bento layout: the results page and My run as boxes, each with one thing to
// say. picture.js draws the same morning as one picture; the reader chooses.
(function (global) {
  'use strict';

  const PES = global.PES;
  const RUN_CLUBS = PES.CLUB_STYLES.run;
  const JUNIOR_CLUBS = PES.CLUB_STYLES.junior;
  const VOLUNTEER_CLUBS = PES.CLUB_STYLES.volunteer;
  const { el } = PES.ui;
  const fmt = (value) => Number(value ?? 0).toLocaleString('en-GB');
  const pct = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '0%');

  PES.bento = {};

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
    titleWrap.append(el('h2', 'pes-card-title', event.name));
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
      el('div', 'pes-kpi-label', 'Participants'),
      el('div', 'pes-kpi-value', fmt(s.participants)),
    );
    const pFoot = el('div', 'pes-kpi-foot');
    pFoot.append(propBar([
      { fraction: s.genders.male / s.participants, colour: C.gender.male },
      { fraction: s.genders.other / s.participants, colour: C.gender.other },
      { fraction: s.genders.female / s.participants, colour: C.gender.female },
      { fraction: s.genders.unknown / s.participants, colour: C.gender.unknown },
    ]));
    const pSub = el('div', 'pes-kpi-sub');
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
      el('div', 'pes-kpi-label', 'Personal Bests'),
      el('span', 'pes-kpi-pct pes-accent', pct(s.pb.total, s.participants)),
    );
    pbCard.append(pbHead, el('div', 'pes-kpi-value', fmt(s.pb.total)));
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
    pbFoot.append(el('div', 'pes-kpi-sub', pbParts.length ? pbParts.join(' · ') : 'of finishers'));
    pbCard.append(pbFoot);

    // 3. First Timers (same 0-100% of all participants scale as PBs).
    const ftCard = createKpiCard('pes-kpi-first');
    const ftHead = el('div', 'pes-kpi-head');
    const ftPct = el('span', 'pes-kpi-pct', pct(s.first.total, s.participants));
    ftPct.style.color = C.first.here;
    ftHead.append(el('div', 'pes-kpi-label', 'First Timers'), ftPct);
    ftCard.append(ftHead, el('div', 'pes-kpi-value', fmt(s.first.total)));
    const ftFoot = el('div', 'pes-kpi-foot');
    ftFoot.append(propBar([
      { fraction: s.first.anywhere / s.participants, colour: C.first.anywhere },
      { fraction: s.first.here / s.participants, colour: C.first.here },
    ]));
    const ftSub = el('div', 'pes-kpi-sub');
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
    vHead.append(el('div', 'pes-kpi-label', 'Volunteers'));
    const vest = PES.icon('hiviz', '');
    vest.className = 'pes-kpi-icon';
    vHead.append(vest);
    vCard.append(vHead, el('div', 'pes-kpi-value', fmt(s.volunteers.count)));
    const vSubParts = [
      s.volunteers.roles && `${fmt(s.volunteers.roles)} roles`,
      s.volunteers.firstTime && `${fmt(s.volunteers.firstTime)} first-time`,
    ].filter(Boolean);
    const vFoot = el('div', 'pes-kpi-foot');
    vFoot.append(el('div', 'pes-kpi-sub', vSubParts.length ? vSubParts.join(' · ') : 'hi-viz heroes'));
    vCard.append(vFoot);

    // 5. Combined Distance.
    const dCard = createKpiCard('pes-kpi-distance');
    dCard.append(el('div', 'pes-kpi-label', 'Combined Distance'));
    const dVal = el('div', 'pes-kpi-value');
    dVal.append(fmt(s.distanceKm), el('span', 'pes-kpi-unit', 'km'));
    dCard.append(dVal);
    const dFoot = el('div', 'pes-kpi-foot');
    dFoot.append(el('div', 'pes-kpi-sub', `${fmt(s.participants)} × ${s.event.juniors ? 2 : 5} km together`));
    dCard.append(dFoot);

    band.append(pCard, pbCard, ftCard, vCard, dCard);
    target.append(band);
  }


  // ---- Age profile, milestones and volunteers: one band ------------------------

  function miniStat(label, value, accent = false) {
    const wrap = el('div', 'pes-mini-stat');
    wrap.append(
      el('div', 'pes-mini-stat-label', label),
      el('div', `pes-mini-stat-value${accent ? ' pes-accent' : ''}`, value),
    );
    return wrap;
  }


  function agePanel(s) {
    if (!s.ageProfile.length) return null;
    const C = PES.charts.COLOURS;
    const panel = el('div', 'pes-panel pes-panel-age');
    panel.dataset.tile = 'age-profile';

    const head = el('div', 'pes-panel-head');
    const left = el('div');
    left.append(el('h3', 'pes-panel-title', 'Age Profile'));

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
    return panel;
  }


  const milestoneChip = (meta, count) => PES.ui.milestoneChip(meta, count);


  function createMilestonesBand(target, s, c, hasChart = false) {
    const band = el('section', 'pes-band pes-band-milestones');
    const mPanel = el('div', 'pes-panel pes-panel-milestones');
    mPanel.dataset.tile = 'milestones';

    const mHead = el('div', 'pes-panel-head-inline');
    const mLeft = el('div', 'pes-head-pair');
    mLeft.append(
      el('h3', 'pes-panel-title', hasChart ? 'Milestones & Key' : 'Milestones Achieved'),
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
      if (count > 0 && runMeta[club]) {
        runRow.append(milestoneChip(hasChart ? { ...runMeta[club], border: '#F8FAFC' } : runMeta[club], count));
      }
    }
    if (runRow.childElementCount) chipRows.append(runRow);

    const volRow = el('div', 'pes-milestone-chips');
    for (const club of PES.VOLUNTEER_MILESTONES) {
      const count = s.volunteerMilestones[club] ?? 0;
      if (count > 0) volRow.append(milestoneChip(VOLUNTEER_CLUBS[club], count));
    }
    if (volRow.childElementCount) chipRows.append(volRow);

    if (runRow.childElementCount === 0 && volRow.childElementCount === 0) {
      chipRows.append(el('div', 'pes-panel-sub', 'No milestone clubs reached today'));
    }

    if (hasChart && c) {
      const keyRow = el('div', 'pes-milestone-chips');
      for (const [kind, count] of [['pb', c.pbs], ['first', c.firstTimers], ['unknown', c.noBarcode]]) {
        if (count > 0) keyRow.append(milestoneChip(PES.CROWD_KEY_STYLES[kind], count));
      }
      if (keyRow.childElementCount) chipRows.append(keyRow);
    }
    mPanel.append(chipRows);

    if (s.milestones.nextWeek || s.milestones.volunteerNextWeek) {
      const note = el('div', 'pes-milestone-note');
      note.append('One away from a milestone: ');
      const parts = [];
      if (s.milestones.nextWeek) {
        parts.push([
          el('strong', 'pes-accent', fmt(s.milestones.nextWeek)),
          ` ${s.milestones.nextWeek === 1 ? 'parkrunner' : 'parkrunners'}`,
        ]);
      }
      if (s.milestones.volunteerNextWeek) {
        parts.push([
          el('strong', 'pes-accent', fmt(s.milestones.volunteerNextWeek)),
          ` ${s.milestones.volunteerNextWeek === 1 ? 'volunteer' : 'volunteers'}`,
        ]);
      }
      parts.forEach((nodes, i) => {
        if (i > 0) note.append(', ');
        note.append(...nodes);
      });
      mPanel.append(note);
    }

    band.append(mPanel);
    target.append(band);
  }


  function createDetailsBand(target, s) {
    const band = el('section', 'pes-band pes-band-details');

    // Unified Volunteer Team card.
    const vPanel = el('div', 'pes-panel pes-panel-volunteers');
    vPanel.dataset.tile = 'volunteers';

    const vHead = el('div', 'pes-panel-head-inline');
    const vLeft = el('div', 'pes-head-pair');
    const vest = PES.icon('hiviz', '');
    vest.className = 'pes-kpi-icon';
    vLeft.append(vest, el('h3', 'pes-panel-title', 'Volunteer Team'));
    vHead.append(vLeft, el('span', 'pes-head-total', fmt(s.volunteers.count)));
    vPanel.append(vHead);

    const hasDetails = s.volunteers.roles > 0 || s.volunteers.firstTime > 0 || s.volunteers.ranToday > 0 || s.milestones.volunteer > 0 || s.volunteers.parkwalkers > 0;
    if (hasDetails) {
      const grid = el('div', 'pes-vol-grid');
      const cells = [
        [s.volunteers.roles, 'Roles covered'],
        [s.volunteers.firstTime, 'First-time volunteers'],
        [s.volunteers.ranToday, 'Took part & volunteered'],
        [s.milestones.volunteer, 'Volunteer milestones'],
      ];
      for (const [value, label] of cells) {
        const cell = el('div', 'pes-vol-cell');
        cell.append(el('div', 'pes-vol-val', fmt(value)), el('div', 'pes-vol-lbl', label));
        grid.append(cell);
      }
      vPanel.append(grid);
      if (s.volunteers.parkwalkers > 0) {
        const pw = el('div', 'pes-milestone-note');
        pw.append(colourDot('#9ADFFF'), `${fmt(s.volunteers.parkwalkers)} ${s.volunteers.parkwalkers === 1 ? 'parkwalker' : 'parkwalkers'} on the course`);
        vPanel.append(pw);
      }
    } else {
      vPanel.append(el('div', 'pes-panel-sub', 'Thank you to everyone who made today possible!'));
    }

    band.append(...[agePanel(s), vPanel].filter(Boolean));
    target.append(band);
  }

  // ---- Finish times: the Crowd's histogram, in a box of its own -----------------

  const CHART_HEIGHT = 300;
  const [SHORTEST, TALLEST] = [190, 560];

  function timesPanel(target, c, { title, sub, tile, height = CHART_HEIGHT, milestones = true, key = true }) {
    if (!c.crowd.length) return;
    const band = el('section', 'pes-band pes-band-charts');
    const panel = PES.ui.chartPanel({ title, sub, tile, className: 'pes-panel-chart' });
    band.append(panel);
    target.append(band);
    PES.crowdFigure(panel, c, height, { milestones, key });
  }

  // Lets the histogram take up the slack, so the card fills an image size with no
  // blank strips. At Page width it has a height of its own.
  function refit(card) {
    const box = card.querySelector('.pes-crowd-figure .pes-canvas-wrap');
    if (!box) return;
    const full = PES.fullHeight(card);
    box.style.height = `${full === null ? CHART_HEIGHT : SHORTEST}px`;
    if (full === null) return;
    const spare = Math.max(0, full - card.offsetHeight);
    box.style.height = `${Math.min(TALLEST, SHORTEST + spare)}px`;
  }

  // Draws the event's boxes. `hidden` lists the sections switched off.
  PES.bento.results = function results(card, s, c, hidden = []) {
    card.replaceChildren();
    card.dataset.reflow = 'true';
    card.refit = () => refit(card);
    const shows = (tile) => !hidden.includes(tile);
    createHeader(card, s.event);
    createHeadlineBand(card, s);
    createMilestonesBand(card, s, c, shows('finish-times') && c.crowd.length > 0);
    if (shows('finish-times')) {
      timesPanel(card, c, { title: 'Finish Times', sub: 'One mark for each finisher', tile: 'finish-times', milestones: shows('milestones'), key: false });
    }
    createDetailsBand(card, s);
    for (const node of card.querySelectorAll('[data-tile]')) node.style.display = shows(node.dataset.tile) ? '' : 'none';
    card.querySelector('.pes-band-milestones').style.display = shows('milestones') ? '' : 'none';
    // A band with nothing left in it would leave a gap.
    const details = card.querySelector('.pes-band-details');
    const left = [...details.children].filter((n) => n.style.display !== 'none').length;
    details.style.display = left ? '' : 'none';
    details.dataset.boxes = String(left);
    // The Volunteer Team box says this too, so it can go where room is short.
    card.querySelector('.pes-kpi-volunteers').classList.toggle('pes-kpi-repeat', shows('volunteers'));
  };

  // ---- My run -----------------------------------------------------------------

  PES.bento.mine = function mine(card, p, c) {
    card.replaceChildren();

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
        sub: `Until ${p.nextMilestone} ${p.event.juniors ? 'wristband' : 'club'}`,
      }));
    }

    if (p.vols > 0) {
      kpiBand.append(PES.ui.kpiTile({
        label: 'Volunteering',
        value: fmt(p.vols),
        unit: p.vols === 1 ? 'credit' : 'credits',
        accent: p.volsToNext === 1,
        sub: p.volsToNext ? `${fmt(p.volsToNext)} to V${p.nextVolunteerMilestone} club` : 'Volunteer milestones',
      }));
    }
    card.append(kpiBand);

    timesPanel(card, c, { title: 'Where I finished', sub: 'One mark for each finisher' });
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
