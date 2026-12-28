// Turning a card into an image or text the user copies themselves, and the
// toolbar that offers it. Nothing is uploaded anywhere: the image goes to the
// clipboard or a local download, and only when the user clicks.
(function (global) {
  'use strict';

  const PES = global.PES;

  // ---- Preferences (chrome.storage.local, so the page's own scripts can't read them)

  PES.prefs = {
    async get(key, fallback) {
      try {
        const stored = await chrome.storage.local.get(key);
        return stored[key] ?? fallback;
      } catch {
        return fallback;
      }
    },
    async set(key, value) {
      try {
        await chrome.storage.local.set({ [key]: value });
      } catch {
        // Storage unavailable; the choice just won't be remembered.
      }
    },
    async remove(key) {
      try {
        await chrome.storage.local.remove(key);
      } catch {
        // Nothing to do.
      }
    },
  };

  // ---- Capture ------------------------------------------------------------------

  // Properties that decide how a card looks. html2canvas renders into a
  // detached clone document, which does not reliably pick up styles injected by
  // the extension -- without these the capture comes out unstyled: no purple
  // background, black text and everything stacked in one narrow column.
  // Do not simplify this away.
  const CAPTURED_STYLE_PROPS = [
    'background-color', 'background-image', 'color', 'opacity', 'font-size',
    'font-family', 'font-weight', 'font-style', 'font-variant-numeric',
    'line-height', 'text-align', 'text-transform', 'letter-spacing',
    'display', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink',
    'flex-basis', 'align-items', 'align-self', 'justify-content',
    'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows',
    'grid-column', 'grid-row', 'width', 'height', 'min-width', 'max-width',
    'min-height', 'margin', 'padding', 'border', 'border-top', 'border-right',
    'border-bottom', 'border-left', 'border-radius', 'position', 'top', 'left',
    'right', 'bottom', 'box-sizing', 'vertical-align', 'white-space',
    'overflow', 'overflow-wrap',
  ];

  // Copies the live computed styles onto the cloned nodes as inline styles, so
  // the capture no longer depends on the stylesheet reaching the clone document.
  function inlineComputedStyles(source, target) {
    const sourceNodes = [source, ...source.querySelectorAll('*')];
    const targetNodes = [target, ...target.querySelectorAll('*')];

    for (let i = 0; i < sourceNodes.length && i < targetNodes.length; i += 1) {
      // Canvases are copied as pixels by html2canvas, so leave them alone.
      if (targetNodes[i].tagName === 'CANVAS') continue;

      const computed = getComputedStyle(sourceNodes[i]);
      for (const prop of CAPTURED_STYLE_PROPS) {
        const value = computed.getPropertyValue(prop);
        if (value) targetNodes[i].style.setProperty(prop, value);
      }
    }
  }

  function resizeCharts(element) {
    element.refit?.(); // Bento gives its histogram whatever height is spare
    for (const canvas of element.querySelectorAll('canvas')) {
      canvas.redraw?.();
      const chart = global.Chart?.getChart?.(canvas);
      if (chart) {
        chart.resize();
        chart.update('none');
      }
    }
  }

  function nextFrames() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }

  function captureElement(element) {
    return html2canvas(element, {
      // Match the on-screen background rather than leaving the capture
      // transparent, which reads as white when pasted into most apps.
      backgroundColor: getComputedStyle(element).backgroundColor,
      useCORS: true,
      scale: Math.max(window.devicePixelRatio || 2, 2),
      width: element.offsetWidth,
      windowWidth: Math.max(document.documentElement.clientWidth, element.offsetWidth),
      onclone: (doc, clone) => inlineComputedStyles(element, clone),
    });
  }

  // html2canvas measures each font's baseline with a hidden probe <div> that it
  // appends to the *live* page's <body>, so the probe inherits the host page's
  // line-height. parkrun.com sets body { line-height: 26px }, which skews the
  // baseline and draws every line of text low, clipped by its own box. While a
  // capture runs, give that probe (and only it) a normal line-height; changing
  // the body itself would visibly reflow the host page.
  async function captureWithNeutralMetrics(element) {
    const fix = document.createElement('style');
    fix.textContent = 'body > div[style*="visibility: hidden"][style*="white-space: nowrap"] { line-height: normal !important; }';
    document.head.append(fix);
    try {
      return await captureElement(element);
    } finally {
      fix.remove();
    }
  }

  // Social-media friendly sizes. "Page width" fills the host page width; picking a
  // fixed preset immediately previews that reflowed layout on cards that opt in
  // (data-reflow="true") and locks it in until switched back to Page width.
  const SIZES = {
    original: { label: 'Page width' },
    square: { label: 'Square 1080×1080', w: 1080, h: 1080, captureWidth: 920, reflowClass: 'pes-export-square' },
    portrait: { label: 'Portrait 1080×1350', w: 1080, h: 1350, captureWidth: 720, reflowClass: 'pes-export-portrait' },
    story: { label: 'Story 1080×1920', w: 1080, h: 1920, captureWidth: 680, reflowClass: 'pes-export-story' },
  };
  const REFLOW_CLASSES = Object.values(SIZES).map((s) => s.reflowClass).filter(Boolean);

  // How tall a card must be, at the width it has, to fill the image size chosen
  // for it exactly. Null at Page width, which can be any height.
  const EDGE = 0.03; // the margin round a card in an image, as a share of its width
  PES.fullHeight = function fullHeight(card) {
    const preset = Object.values(SIZES).find((s) => s.reflowClass && card.classList.contains(s.reflowClass));
    if (!preset) return null;
    const edges = 2 * Math.round(preset.w * EDGE);
    return card.offsetWidth * ((preset.h - edges) / (preset.w - edges));
  };

  async function applySizePreview(card, size = 'original') {
    card.dataset.size = size;
    const preset = SIZES[size];
    // A poster (posters.js) is redrawn at the new shape instead of reflowed.
    if (card.poster) {
      card.classList.remove(...REFLOW_CLASSES);
      card.poster.resize(size);
      return;
    }
    if (card.dataset.reflow !== 'true') return;
    card.classList.remove(...REFLOW_CLASSES);
    if (preset?.reflowClass) card.classList.add(preset.reflowClass);
    await nextFrames();
    resizeCharts(card);
  }

  function fitToSize(canvas, size, background) {
    const preset = SIZES[size];
    if (!preset?.w) return canvas;
    const out = document.createElement('canvas');
    out.width = preset.w;
    out.height = preset.h;
    const ctx = out.getContext('2d');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, out.width, out.height);
    const pad = Math.round(out.width * EDGE);
    const scale = Math.min((out.width - 2 * pad) / canvas.width, (out.height - 2 * pad) / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, (out.width - w) / 2, (out.height - h) / 2, w, h);
    return out;
  }

  function toPng(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png');
    });
  }

  async function renderImage(card, size) {
    if (card.poster) return toPng(card.poster.toCanvas(size));
    const preset = SIZES[size];
    const wantsReflow = Boolean(preset?.reflowClass && card.dataset.reflow === 'true');
    const prevClasses = wantsReflow ? REFLOW_CLASSES.filter((c) => card.classList.contains(c)) : [];
    const alreadyActive = wantsReflow && card.classList.contains(preset.reflowClass);
    const needsWidthLock = wantsReflow && card.offsetWidth < (preset.captureWidth ?? 0) - 2;
    const needsTempReflow = wantsReflow && (!alreadyActive || needsWidthLock);

    let canvas;
    try {
      if (needsTempReflow) {
        card.classList.remove(...REFLOW_CLASSES);
        card.classList.add(preset.reflowClass);
        if (needsWidthLock) card.classList.add('pes-export-capturing');
        await nextFrames();
        resizeCharts(card);
        await nextFrames();
      }
      canvas = await captureWithNeutralMetrics(card);
    } finally {
      if (needsTempReflow) {
        card.classList.remove(...REFLOW_CLASSES, 'pes-export-capturing');
        if (prevClasses.length) card.classList.add(...prevClasses);
        await nextFrames();
        resizeCharts(card);
      }
    }
    return toPng(fitToSize(canvas, size, getComputedStyle(card).backgroundColor));
  }

  PES.SIZES = SIZES;
  PES.applySizePreview = applySizePreview;
  PES.renderImage = renderImage;

  // ---- Toolbar ------------------------------------------------------------------

  function flash(button, message) {
    const original = button.dataset.label ?? button.textContent;
    button.dataset.label = original;
    button.textContent = message;
    setTimeout(() => { button.textContent = original; }, 2000);
  }

  function button(label, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pes-button';
    b.textContent = label;
    b.addEventListener('click', () => onClick(b));
    return b;
  }

  // A control with its name written beside it. A tooltip alone is no label.
  PES.labelled = function labelled(text, control) {
    const wrap = document.createElement('label');
    wrap.className = 'pes-field';
    const name = document.createElement('span');
    name.textContent = text;
    wrap.append(name, control);
    return wrap;
  };

  // Takes the reader to a row in parkrun's own table, and marks it until they move on.
  PES.goToRow = function goToRow(row) {
    if (!row) return;
    for (const prev of document.querySelectorAll('tr.pes-found')) prev.classList.remove('pes-found');
    const still = global.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    row.tabIndex = -1;
    row.classList.add('pes-found');
    row.addEventListener('blur', () => row.classList.remove('pes-found'), { once: true });
    row.focus({ preventScroll: true });
    row.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
  };

  // `events`, if given, has the target for each row, and makes the row's
  // name a button that goes to it: a way there without pointing at the picture.
  function numbersTable({ caption, head, rows, events = [], goLabel = null }) {
    const table = document.createElement('table');
    const title = document.createElement('caption');
    title.textContent = caption;
    const thead = document.createElement('thead');
    const tbody = document.createElement('tbody');
    const line = (cells, make) => {
      const tr = document.createElement('tr');
      tr.append(...cells.map(make));
      return tr;
    };
    const cell = (tag, value, scope) => {
      const node = document.createElement(tag);
      if (scope) node.scope = scope;
      node.textContent = String(value);
      return node;
    };
    thead.append(line(head, (h) => cell('th', h, 'col')));
    rows.forEach((row, at) => {
      const tr = line(row, (v, i) => (i === 0 ? cell('th', v, 'row') : cell('td', v)));
      if (events[at] !== undefined && events[at] !== null) {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'pes-go';
        go.textContent = String(row[0]);
        go.setAttribute('aria-label', goLabel ? goLabel(events[at], row[0]) : `Go to event ${events[at]}, ${row[0]}`);
        go.addEventListener('click', () => go.dispatchEvent(new CustomEvent('pes-go', { bubbles: true, detail: events[at] })));
        tr.firstChild.replaceChildren(go);
      }
      tbody.append(tr);
    });
    table.append(title, thead, tbody);
    return table;
  }

  // Every chart's values as real tables, for anyone who can't see the chart or
  // hover over it. This must stay outside the card: html2canvas leaves
  // "ignored" elements out of its clone, and inlineComputedStyles pairs nodes by
  // position, so extra content inside a card would spoil the copied image.
  function numbersPanel(card) {
    // A figure's `numbers` is one table, or a list of them.
    const tables = () => [...card.querySelectorAll('figure')].flatMap((fig) => fig.numbers ?? []);

    const details = document.createElement('details');
    details.className = 'pes-numbers';
    const summary = document.createElement('summary');
    summary.textContent = 'Show the numbers';
    const body = document.createElement('div');
    body.className = 'pes-numbers-body';
    // It scrolls, and Safari only lets the keyboard scroll what can take focus.
    body.tabIndex = 0;
    body.setAttribute('role', 'group');
    body.setAttribute('aria-label', 'Chart numbers');
    details.append(summary, body);

    const fill = () => { if (details.open) body.replaceChildren(...tables().map(numbersTable)); };
    details.addEventListener('toggle', fill);
    // Changing year or measure rebuilds the card. Keep an open panel in step,
    // and hide it only while there is nothing to list.
    const refresh = () => {
      details.hidden = tables().length === 0;
      fill();
    };
    new MutationObserver(refresh).observe(card, { childList: true });
    card.addEventListener('pes-numbers', refresh); // a poster redrawn in place
    refresh();
    return details;
  }

  // Adds Copy / Download / size / text buttons after `card`, grouped by intent
  // so every action stays scannable on a single row at desktop widths.
  // options: { filename, getText, getAltText, extras: [elements], share, sizes }
  // With share: false, only the extras are shown (nothing worth copying yet).
  PES.addShareToolbar = function addShareToolbar(card, options) {
    const bar = document.createElement('div');
    bar.className = 'pes-toolbar';
    bar.lang = 'en-GB';
    // A page can have several, each with a "Copy image". Say whose this one is.
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', `${card.getAttribute('aria-label')}: copy and options`);
    if (options.share === false) {
      const extraGroup = document.createElement('div');
      extraGroup.className = 'pes-toolbar-group pes-toolbar-extras';
      extraGroup.append(...(options.extras ?? []));
      bar.append(extraGroup);
      card.after(bar);
      return bar;
    }

    const sizeSelect = document.createElement('select');
    sizeSelect.className = 'pes-size';
    const sizes = options.sizes ?? Object.keys(SIZES);
    for (const value of sizes) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = SIZES[value].label;
      sizeSelect.append(option);
    }
    let userChanged = false;
    PES.prefs.get('pes-image-size', 'original').then((size) => {
      if (userChanged) return;
      const valid = sizes.includes(size) ? size : sizes[0];
      sizeSelect.value = valid;
      applySizePreview(card, valid);
    });
    sizeSelect.addEventListener('change', () => {
      userChanged = true;
      PES.prefs.set('pes-image-size', sizeSelect.value);
      applySizePreview(card, sizeSelect.value);
    });

    // Says how each action went, aloud always and on screen when it fails.
    const status = document.createElement('div');
    status.className = 'pes-status';
    status.setAttribute('role', 'status');
    function announce(message, failed = false) {
      status.classList.toggle('pes-status-error', failed);
      // Cleared first, so the same message twice running is announced twice.
      status.textContent = '';
      setTimeout(() => { status.textContent = message; }, 50);
    }
    function failed(b, short, message, error) {
      console.warn(`parkrun Event Summary: ${short}`, error);
      flash(b, short);
      announce(message, true);
    }

    // Making an image takes a moment; ignore further clicks until it is done.
    let busy = false;
    const imageAction = (action) => async (b) => {
      if (busy) return;
      busy = true;
      for (const other of [copy, download]) other.setAttribute('aria-disabled', 'true');
      announce('Preparing the image…');
      try {
        await action(b);
      } finally {
        busy = false;
        for (const other of [copy, download]) other.removeAttribute('aria-disabled');
      }
    };

    const copy = button('Copy image', imageAction(async (b) => {
      try {
        const blob = await renderImage(card, sizeSelect.value);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        flash(b, 'Copied!');
        announce('Image copied.');
      } catch (error) {
        failed(b, 'Copy failed', 'Couldn’t copy the image. Try Download.', error);
      }
    }));
    copy.classList.add('pes-button-primary');

    const download = button('Download', imageAction(async (b) => {
      try {
        const blob = await renderImage(card, sizeSelect.value);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = card.poster?.filename ?? (typeof options.filename === 'function' ? options.filename() : options.filename);
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        announce('Image downloaded.');
      } catch (error) {
        failed(b, 'Download failed', 'Couldn’t make the image. Reload the page and try again.', error);
      }
    }));

    const copyText = (what, getter) => async (b) => {
      try {
        await navigator.clipboard.writeText(getter());
        flash(b, 'Copied!');
        announce(`${what} copied.`);
      } catch (error) {
        failed(b, 'Copy failed', 'Couldn’t copy. Your browser may be blocking clipboard access here.', error);
      }
    };

    const primaryGroup = document.createElement('div');
    primaryGroup.className = 'pes-toolbar-group';
    primaryGroup.append(copy, download, PES.labelled('Image size', sizeSelect));

    if (options.getText || options.getAltText) {
      const sep = document.createElement('span');
      sep.className = 'pes-toolbar-sep';
      primaryGroup.append(sep);
      if (options.getText) {
        const summaryBtn = button('Copy summary', copyText('Summary', options.getText));
        summaryBtn.classList.add('pes-button-subtle');
        primaryGroup.append(summaryBtn);
      }
      if (options.getAltText) {
        const altBtn = button('Copy alt text', copyText('Alt text', () => card.poster?.altText ?? options.getAltText()));
        altBtn.classList.add('pes-button-subtle');
        primaryGroup.append(altBtn);
      }
    }

    bar.append(primaryGroup);

    const extras = options.extras ?? [];
    if (extras.length) {
      const extraGroup = document.createElement('div');
      extraGroup.className = 'pes-toolbar-group pes-toolbar-extras';
      for (const extra of extras) extraGroup.append(extra);
      bar.append(extraGroup);
    }

    bar.append(numbersPanel(card), status);

    card.after(bar);
    return bar;
  };

  PES.button = button;

  // A card container with the shared look. `label` names the region for screen
  // readers. The card's words are English whatever the parkrun site's language.
  PES.createCard = function createCard(id, label = 'parkrun Event Summary') {
    const card = document.createElement('section');
    card.id = id;
    card.lang = 'en-GB';
    card.setAttribute('aria-label', label);
    card.className = 'pes-card';
    return card;
  };

  PES.creditLine = function creditLine() {
    const p = document.createElement('div');
    p.className = 'pes-credit';
    p.lang = 'en-GB';
    p.innerHTML = 'Made with the <a href="https://boakes.org/apps/parkrun-event-summary/">parkrun Event Summary</a> extension. It only reads this page; nothing is collected or sent anywhere.';
    return p;
  };

  PES.icon = function icon(name, alt) {
    const img = document.createElement('img');
    img.alt = alt;
    img.src = chrome.runtime.getURL(`src/i/${name}.svg`);
    return img;
  };

  // ---- Shared Bento UI primitives -------------------------------------------
  // Keeps #infographic, #pes-me, #pes-history and #pes-year aligned to the
  // exact same typography, recessed panel borders and header norms.

  function uiEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function uiBanner(title, { badge, meta, tag, id } = {}) {
    const banner = uiEl('header', 'pes-banner');
    if (id) banner.id = id;

    const titleWrap = uiEl('div', 'pes-banner-title');
    titleWrap.append(uiEl('h2', 'pes-card-title', title)); // the page has its own h1
    if (badge) titleWrap.append(uiEl('span', 'pes-event-num', badge));
    banner.append(titleWrap);

    if (meta || tag) {
      const right = uiEl('div', 'pes-banner-meta');
      if (meta) right.append(uiEl('span', 'pes-event-date', meta));
      if (tag) right.append(uiEl('span', 'pes-event-tag', tag));
      banner.append(right);
    }
    return banner;
  }

  function uiKpiTile({ label, value, unit, badge, badgeClass, sub, subClass, accent = false, textValue = false, className = '' }) {
    const tile = uiEl('div', `pes-panel pes-kpi${className ? ` ${className}` : ''}`);
    if (badge) {
      const head = uiEl('div', 'pes-kpi-head');
      head.append(
        uiEl('div', 'pes-kpi-label', label),
        uiEl('span', `pes-kpi-pct${badgeClass ? ` ${badgeClass}` : ''}`, badge),
      );
      tile.append(head);
    } else {
      tile.append(uiEl('div', 'pes-kpi-label', label));
    }

    const val = uiEl('div', `pes-kpi-value${textValue ? ' pes-kpi-value-text' : ''}${accent ? ' pes-accent' : ''}`);
    val.append(String(value));
    if (unit) val.append(uiEl('span', 'pes-kpi-unit', unit));
    tile.append(val);

    if (sub) {
      const foot = uiEl('div', 'pes-kpi-foot');
      foot.append(uiEl('div', `pes-kpi-sub${subClass ? ` ${subClass}` : ''}`, sub));
      tile.append(foot);
    }
    return tile;
  }

  function uiMiniStat(label, value, accent = false) {
    const wrap = uiEl('div', 'pes-mini-stat');
    wrap.append(
      uiEl('div', 'pes-mini-stat-label', label),
      uiEl('div', `pes-mini-stat-value${accent ? ' pes-accent' : ''}`, value),
    );
    return wrap;
  }

  function uiChartPanel({ title, sub, stats = [], className = 'pes-panel-chart', tile } = {}) {
    const panel = uiEl('div', `pes-panel ${className}`);
    if (tile) panel.dataset.tile = tile;

    const head = uiEl('div', 'pes-panel-head');
    const left = uiEl('div');
    left.append(uiEl('h3', 'pes-panel-title', title));
    if (sub) left.append(uiEl('div', 'pes-panel-sub', sub));
    head.append(left);

    const visibleStats = stats.filter((s) => s && s.value !== null && s.value !== undefined && s.value !== '');
    if (visibleStats.length) {
      const strip = uiEl('div', 'pes-mini-stats');
      for (const s of visibleStats) strip.append(uiMiniStat(s.label, s.value, s.accent));
      head.append(strip);
    }

    panel.append(head);
    return panel;
  }

  // Parkrun club shirt / wristband colours with WCAG-checked foreground ink
  // (no black text-stroke needed).
  const RUN_CLUBS = {
    10: { label: '10', sub: 'U18', bg: '#F1F5F9', fg: '#18181B' },
    25: { label: '25', bg: '#5B3FA6', fg: '#FFFFFF' },
    50: { label: '50', bg: '#DC2626', fg: '#FFFFFF' },
    100: { label: '100', bg: '#18181B', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
    200: { label: '200', bg: '#38BDF8', fg: '#18181B' },
    250: { label: '250', bg: '#118060', fg: '#FFFFFF' },
    300: { label: '300', bg: '#F97316', fg: '#18181B' },
    400: { label: '400', bg: '#881337', fg: '#FFFFFF' },
    500: { label: '500', bg: '#2563EB', fg: '#FFFFFF' },
    600: { label: '600', bg: '#84CC16', fg: '#18181B' },
    700: { label: '700', bg: '#1E3A8A', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
    800: { label: '800', bg: '#A21CAF', fg: '#FFFFFF' },
    900: { label: '900', bg: '#14532D', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
    1000: { label: '1K', bg: '#EAB308', fg: '#18181B' },
  };

  const JUNIOR_CLUBS = {
    10: { label: '10', bg: '#0E7C7B', fg: '#FFFFFF' },
    25: { label: '25', bg: '#FDBA74', fg: '#18181B' },
    50: { label: '50', bg: '#1E3A8A', fg: '#FFFFFF', border: 'rgba(255, 255, 255, 0.32)' },
    75: { label: '75', bg: '#15803D', fg: '#FFFFFF' },
    100: { label: '100', bg: '#F97316', fg: '#18181B' },
    150: { label: '150', bg: '#F472B6', fg: '#18181B' },
    200: { label: '200', bg: '#EAB308', fg: '#18181B' },
    250: { label: '250', bg: '#93C5FD', fg: '#18181B' },
    300: { label: '300', bg: '#CBD5E1', fg: '#18181B' },
  };

  // Volunteer milestone shirts share parkrun's official run milestone colours.
  const VOLUNTEER_CLUBS = Object.fromEntries(
    PES.VOLUNTEER_MILESTONES.map((club) => [club, { ...RUN_CLUBS[club], label: `V${RUN_CLUBS[club].label}` }]),
  );
  PES.CLUB_STYLES = { run: RUN_CLUBS, junior: JUNIOR_CLUBS, volunteer: VOLUNTEER_CLUBS };

  PES.CROWD_KEY_STYLES = {
    pb: { label: 'PB', bg: '#FFA300', fg: '#18181B' },
    first: { label: 'First timer', bg: '#4ADE80', fg: '#18181B' },
    unknown: { label: 'No barcode', bg: '#231C42', fg: '#F8FAFC', border: '#D5CDEE', hollow: true },
  };

  // A milestone club "shirt" pill with a count, e.g. [53× 100].
  function uiMilestoneChip(meta, count) {
    const chip = uiEl('span', 'pes-chip');
    chip.style.backgroundColor = meta.bg;
    chip.style.color = meta.fg;
    if (meta.border) chip.style.border = `${meta.hollow || meta.border === '#F8FAFC' ? '1.5px' : '1px'} solid ${meta.border}`;
    const lbl = uiEl('span', 'pes-chip-label', meta.label);
    if (meta.sub) lbl.append(' ', uiEl('span', 'pes-chip-sub', meta.sub));
    const badge = uiEl('span', 'pes-chip-count', `${Number(count).toLocaleString('en-GB')}×`);
    // Darkening the badge helps white ink; a light dark tint keeps dark ink legible on pale chips too.
    if (meta.hollow) badge.style.backgroundColor = 'rgba(255, 255, 255, 0.14)';
    else if (meta.fg !== '#FFFFFF') badge.style.backgroundColor = 'rgba(0, 0, 0, 0.12)';
    chip.append(badge, lbl);
    return chip;
  }

  PES.ui = {
    el: uiEl,
    banner: uiBanner,
    kpiTile: uiKpiTile,
    miniStat: uiMiniStat,
    chartPanel: uiChartPanel,
    milestoneChip: uiMilestoneChip,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
