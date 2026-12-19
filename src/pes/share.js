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
    if (!global.Chart?.getChart) return;
    for (const canvas of element.querySelectorAll('canvas')) {
      const chart = global.Chart.getChart(canvas);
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

  // Social-media friendly sizes. "Dynamic" fills the host page width; picking a
  // fixed preset immediately previews that reflowed layout on cards that opt in
  // (data-reflow="true") and locks it in until switched back to Dynamic.
  const SIZES = {
    original: { label: 'Dynamic' },
    square: { label: 'Square 1080×1080', w: 1080, h: 1080, captureWidth: 920, reflowClass: 'pes-export-square' },
    portrait: { label: 'Portrait 1080×1350', w: 1080, h: 1350, captureWidth: 720, reflowClass: 'pes-export-portrait' },
    story: { label: 'Story 1080×1920', w: 1080, h: 1920, captureWidth: 680, reflowClass: 'pes-export-story' },
  };
  const REFLOW_CLASSES = Object.values(SIZES).map((s) => s.reflowClass).filter(Boolean);

  async function applySizePreview(card, size) {
    if (card.dataset.reflow !== 'true') return;
    const preset = SIZES[size];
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
    const pad = Math.round(out.width * 0.03);
    const scale = Math.min((out.width - 2 * pad) / canvas.width, (out.height - 2 * pad) / canvas.height);
    const w = canvas.width * scale;
    const h = canvas.height * scale;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(canvas, (out.width - w) / 2, (out.height - h) / 2, w, h);
    return out;
  }

  async function renderImage(card, size) {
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
    const fitted = fitToSize(canvas, size, getComputedStyle(card).backgroundColor);
    return new Promise((resolve, reject) => {
      fitted.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No image'))), 'image/png');
    });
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

  // Adds Copy / Download / size / text buttons after `card`, grouped by intent
  // so every action stays scannable on a single row at desktop widths.
  // options: { filename, getText, getAltText, extras: [elements], share }
  // With share: false, only the extras are shown (nothing worth copying yet).
  PES.addShareToolbar = function addShareToolbar(card, options) {
    const bar = document.createElement('div');
    bar.className = 'pes-toolbar';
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
    sizeSelect.title = 'Image size';
    for (const [value, { label }] of Object.entries(SIZES)) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      sizeSelect.append(option);
    }
    let userChanged = false;
    PES.prefs.get('pes-image-size', 'original').then((size) => {
      if (userChanged) return;
      const valid = size in SIZES ? size : 'original';
      sizeSelect.value = valid;
      applySizePreview(card, valid);
    });
    sizeSelect.addEventListener('change', () => {
      userChanged = true;
      PES.prefs.set('pes-image-size', sizeSelect.value);
      applySizePreview(card, sizeSelect.value);
    });

    const copy = button('Copy image', async (b) => {
      try {
        const blob = await renderImage(card, sizeSelect.value);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        flash(b, 'Copied!');
      } catch {
        flash(b, 'Copy failed');
      }
    });
    copy.classList.add('pes-button-primary');

    const download = button('Download', async (b) => {
      try {
        const blob = await renderImage(card, sizeSelect.value);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = typeof options.filename === 'function' ? options.filename() : options.filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        flash(b, 'Download failed');
      }
    });

    const copyText = (getter) => async (b) => {
      try {
        await navigator.clipboard.writeText(getter());
        flash(b, 'Copied!');
      } catch {
        flash(b, 'Copy failed');
      }
    };

    const primaryGroup = document.createElement('div');
    primaryGroup.className = 'pes-toolbar-group';
    primaryGroup.append(copy, download, sizeSelect);

    if (options.getText || options.getAltText) {
      const sep = document.createElement('span');
      sep.className = 'pes-toolbar-sep';
      primaryGroup.append(sep);
      if (options.getText) {
        const summaryBtn = button('Copy summary', copyText(options.getText));
        summaryBtn.classList.add('pes-button-subtle');
        primaryGroup.append(summaryBtn);
      }
      if (options.getAltText) {
        const altBtn = button('Copy alt text', copyText(options.getAltText));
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

    card.after(bar);
    return bar;
  };

  PES.button = button;

  // A card container with the shared look.
  PES.createCard = function createCard(id) {
    const card = document.createElement('div');
    card.id = id;
    card.className = 'pes-card';
    return card;
  };

  PES.creditLine = function creditLine() {
    const p = document.createElement('p');
    p.className = 'pes-credit';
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
    titleWrap.append(uiEl('h1', null, title));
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
        uiEl('p', 'pes-kpi-label', label),
        uiEl('span', `pes-kpi-pct${badgeClass ? ` ${badgeClass}` : ''}`, badge),
      );
      tile.append(head);
    } else {
      tile.append(uiEl('p', 'pes-kpi-label', label));
    }

    const val = uiEl('p', `pes-kpi-value${textValue ? ' pes-kpi-value-text' : ''}${accent ? ' pes-accent' : ''}`);
    val.append(String(value));
    if (unit) val.append(uiEl('span', 'pes-kpi-unit', unit));
    tile.append(val);

    if (sub) {
      const foot = uiEl('div', 'pes-kpi-foot');
      foot.append(uiEl('p', `pes-kpi-sub${subClass ? ` ${subClass}` : ''}`, sub));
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
    left.append(uiEl('h2', 'pes-panel-title', title));
    if (sub) left.append(uiEl('p', 'pes-panel-sub', sub));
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
  PES.CLUB_STYLES = { run: RUN_CLUBS, junior: JUNIOR_CLUBS, volunteer: VOLUNTEER_CLUBS };

  // A milestone club "shirt" pill with a count, e.g. [100 ×53].
  function uiMilestoneChip(meta, count) {
    const chip = uiEl('span', 'pes-chip');
    chip.style.backgroundColor = meta.bg;
    chip.style.color = meta.fg;
    if (meta.border) chip.style.border = `1px solid ${meta.border}`;
    const lbl = uiEl('span', 'pes-chip-label', meta.label);
    if (meta.sub) lbl.append(' ', uiEl('span', 'pes-chip-sub', meta.sub));
    chip.append(lbl, uiEl('span', 'pes-chip-count', `×${Number(count).toLocaleString('en-GB')}`));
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
