(() => {
  'use strict';

  // ================================================================ Helfer
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PH_RE = /\{([A-Za-z0-9_.-]+)(?:\|([^}]*))?\}/g;
  const placeholders = (t) => [...new Set([...String(t || '').matchAll(PH_RE)].map((m) => m[1]))];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const KIND_ICON = { video: '🎬', audio: '🔊', image: '🖼️', html: '🧩' };

  function fmtSize(b) {
    if (b > 1048576) return (b / 1048576).toFixed(1) + ' MB';
    if (b > 1024) return Math.round(b / 1024) + ' KB';
    return b + ' B';
  }
  function fmtAgo(ts) {
    if (!ts) return '';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'gerade eben';
    if (s < 3600) return `vor ${Math.round(s / 60)} min`;
    if (s < 86400) return `vor ${Math.round(s / 3600)} h`;
    return new Date(ts).toLocaleDateString('de-DE');
  }
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString('de-DE');
  // Text so darstellen, wie das Overlay ihn zeigt (ohne Formatierung)
  const plainText = (t) => String(t || '').replace(/\\\*/g, '\u0001').replace(/\*\*(.+?)\*\*/gs, '$1').replace(/\u0001/g, '*');

  function toast(msg, type = 'ok', ms = 3500) {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), ms);
  }

  async function api(method, url, body, { raw = false } = {}) {
    const opts = { method, headers: { 'X-Admin': '1' } };
    if (body !== undefined) {
      if (raw) {
        opts.body = body;
        opts.headers['Content-Type'] = 'text/plain; charset=utf-8';
      } else {
        opts.body = JSON.stringify(body);
        opts.headers['Content-Type'] = 'application/json';
      }
    }
    const r = await fetch(url, opts);
    if (r.status === 401) {
      location.href = '/login';
      throw new Error('Nicht angemeldet');
    }
    const data = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
    if (!r.ok || data.ok === false) {
      const err = new Error((data && data.error) || r.statusText);
      err.status = r.status;
      err.data = data;
      throw err;
    }
    return data;
  }
  const fail = (e) => toast(e.message, 'err', 6000);

  // ================================================================ Vorschau (skaliertes 1920x1080-Overlay)
  function scalePreviews() {
    $$('.preview-wrap').forEach((wrap) => {
      const f = $('iframe', wrap);
      f.style.transform = `scale(${wrap.clientWidth / 1920})`;
    });
  }
  window.addEventListener('resize', scalePreviews);
  // Höhe der fixierten Kopfleiste für die "klebenden" Spalten darunter
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--topbar-h', $('#topbar').offsetHeight + 'px');
  }).observe($('#topbar'));
  // Vorschau groß (über der Seite) – zum genauen Positionieren
  $$('.big-toggle').forEach((b) => (b.onclick = () => {
    const panel = b.closest('.preview-panel');
    const big = !panel.classList.contains('big');
    $$('.preview-panel.big').forEach((x) => x.classList.remove('big'));
    panel.classList.toggle('big', big);
    $$('.big-toggle').forEach((x) => (x.textContent = '⤢ Groß'));
    b.textContent = big ? '✕ Klein' : '⤢ Groß';
    requestAnimationFrame(scalePreviews);
  }));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $$('.preview-panel.big .big-toggle').forEach((b) => b.click());
  });
  new ResizeObserver(scalePreviews).observe(document.body);

  function visiblePreview() {
    return $$('.preview-frame').find((f) => f.offsetParent !== null) || $$('.preview-frame')[0];
  }
  /**
   * Alert in der Vorschau abspielen.
   *   normal:      einmal, mit Ton
   *   positionieren (hold): endlos, stumm, hält beim ersten Durchgang zur Hälfte an
   */
  function previewPlay(alert, { hold = false, muted = false, autoPause = false } = {}) {
    visiblePreview().contentWindow.postMessage({ type: 'play', alert, hold, muted, autoPause }, location.origin);
  }

  // Pause/Weiter und Ton – den Zustand meldet die Vorschau selbst zurück
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.__previewState) return;
    const frame = $$('.preview-frame').find((f) => f.contentWindow === e.source);
    if (!frame) return;
    const panel = frame.closest('.preview-panel');
    const pause = $('.pv-pause', panel);
    const mute = $('.pv-mute', panel);
    const d = e.data;
    if (pause) {
      pause.disabled = !d.active;
      pause.textContent = d.paused ? '▶ Weiter' : '⏸ Pause';
      pause.classList.toggle('on', !!d.paused);
    }
    if (mute) {
      mute.textContent = d.muted ? '🔇 Stumm' : '🔊 Ton an';
      mute.classList.toggle('on', !!d.muted);
    }
    panel.dataset.paused = d.paused ? '1' : '';
    panel.dataset.muted = d.muted ? '1' : '';
  });
  $$('.preview-panel').forEach((panel) => {
    const frame = $('.preview-frame', panel);
    const pause = $('.pv-pause', panel);
    const mute = $('.pv-mute', panel);
    if (pause) pause.onclick = () => frame.contentWindow.postMessage({ type: panel.dataset.paused ? 'resume' : 'pause' }, location.origin);
    if (mute) mute.onclick = () => frame.contentWindow.postMessage({ type: 'mute', muted: !panel.dataset.muted }, location.origin);
  });
  // ================================================================ Positionieren in der Vorschau
  // Rahmen über der skalierten Vorschau: ziehen = verschieben, Ecke = Größe. Koordinaten in Leinwand-Pixeln (1920x1080).
  const LAYOUT_DEFAULT = {
    media: { x: 960, y: 540, scale: 100 },
    text: { x: 960, y: 900, scale: 100 },
    widget: { x: 960, y: 540, scale: 100 },
  };
  const layoutEd = (() => {
    let cfg = null; // { frame, targets: [{ key, label, find(doc), get(), set(pos) }] }
    let layer = null;
    let raf = 0;
    let drag = null;

    function attach(c) {
      detach();
      cfg = c;
      const wrap = c.frame.parentElement;
      layer = document.createElement('div');
      layer.className = 'layout-layer';
      layer.innerHTML = c.targets.map((t) => `
        <div class="layout-handle t-${t.key}" data-key="${t.key}" hidden>
          <span class="lh-label"></span>${['nw', 'ne', 'sw', 'se'].map((c) => `<span class="lh-corner c-${c}" title="Größe ändern (oder Mausrad)"></span>`).join('')}
        </div>`).join('');
      wrap.appendChild(layer);
      layer.addEventListener('pointerdown', down);
      layer.addEventListener('wheel', wheel, { passive: false });
      loop();
    }
    function detach() {
      cancelAnimationFrame(raf);
      if (layer) layer.remove();
      layer = null;
      cfg = null;
      drag = null;
    }
    const scaleOf = () => cfg.frame.parentElement.clientWidth / 1920;

    function loop() {
      raf = requestAnimationFrame(loop);
      if (!cfg || !layer || cfg.frame.offsetParent === null) return;
      let doc = null;
      try { doc = cfg.frame.contentDocument; } catch (_) { return; }
      if (!doc) return;
      const sc = scaleOf();
      for (const t of cfg.targets) {
        const h = layer.querySelector(`[data-key="${t.key}"]`);
        let r = null;
        if (t.rect) r = t.rect(doc);
        else {
          const el = t.find(doc);
          r = el && el.getBoundingClientRect();
        }
        const visible = r && r.width > 2 && r.height > 2;
        h.hidden = !visible;
        if (!visible) continue;
        h.style.left = r.left * sc + 'px';
        h.style.top = r.top * sc + 'px';
        h.style.width = r.width * sc + 'px';
        h.style.height = r.height * sc + 'px';
        const p = t.get();
        h.querySelector('.lh-label').textContent = `${t.label} · ${Math.round(p.x)}, ${Math.round(p.y)} · ${Math.round(p.scale)} %`;
      }
    }

    function down(e) {
      const h = e.target.closest('.layout-handle');
      if (!h || !cfg) return;
      const t = cfg.targets.find((x) => x.key === h.dataset.key);
      if (!t) return;
      e.preventDefault();
      const box = h.getBoundingClientRect();
      drag = {
        t,
        mode: e.target.closest('.lh-corner') ? 'scale' : 'move',
        sx: e.clientX, sy: e.clientY,
        start: { ...t.get() },
        cx: box.left + box.width / 2, cy: box.top + box.height / 2,
      };
      drag.dist = Math.max(4, Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy));
      h.setPointerCapture(e.pointerId);
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up, { once: true });
      h.addEventListener('pointercancel', up, { once: true });
    }
    // Mausrad über einem Rahmen = Größe ändern (Shift = feiner)
    function wheel(e) {
      const h = e.target.closest('.layout-handle');
      if (!h || !cfg) return;
      const t = cfg.targets.find((x) => x.key === h.dataset.key);
      if (!t) return;
      e.preventDefault();
      const p = { ...t.get() };
      const step = e.shiftKey ? 1 : 5;
      p.scale = Math.min(400, Math.max(5, Math.round(p.scale + (e.deltaY < 0 ? step : -step))));
      t.set(p);
    }
    function move(e) {
      if (!drag) return;
      const sc = scaleOf();
      const p = { ...drag.start };
      if (drag.mode === 'move') {
        p.x = Math.round(drag.start.x + (e.clientX - drag.sx) / sc);
        p.y = Math.round(drag.start.y + (e.clientY - drag.sy) / sc);
        if (!e.shiftKey) { // an der Bildmitte einrasten (Shift = frei)
          if (Math.abs(p.x - 960) < 10) p.x = 960;
          if (Math.abs(p.y - 540) < 10) p.y = 540;
        }
      } else {
        const d = Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy);
        p.scale = Math.min(400, Math.max(5, Math.round(drag.start.scale * (d / drag.dist))));
      }
      drag.t.set(p);
    }
    function up(e) {
      e.currentTarget.removeEventListener('pointermove', move);
      drag = null;
    }
    return { attach, detach };
  })();

  /** Zahlenfelder einer Positionszeile <-> Werte */
  function fillLayoutRow(row, p) {
    $$('input[data-k]', row).forEach((i) => {
      if (document.activeElement !== i) i.value = Math.round(p[i.dataset.k] * 10) / 10;
    });
  }
  function readLayoutRow(row, fallback) {
    const p = { ...fallback };
    $$('input[data-k]', row).forEach((i) => {
      const n = parseFloat(i.value);
      if (Number.isFinite(n)) p[i.dataset.k] = n;
    });
    p.scale = Math.min(400, Math.max(5, p.scale));
    return p;
  }

  function previewStop() {
    $$('.preview-frame').forEach((f) => {
      f.contentWindow.postMessage({ type: 'stop' }, location.origin);
      f.contentWindow.postMessage({ type: 'widget-stop' }, location.origin);
    });
  }


  // ================================================================ Speicherleiste
  // Jede bearbeitbare Seite meldet ihre Änderungen (alt -> neu); ein Knopf speichert alles der aktuellen Seite.
  const saveTargets = {};
  let currentTab = 'alerts';
  const fmtVal = (v) => {
    if (v === undefined || v === null || v === '') return '–';
    if (typeof v === 'boolean') return v ? 'ja' : 'nein';
    if (Array.isArray(v)) return v.length ? v.join(', ') : '–';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 48 ? t.slice(0, 46) + '…' : t;
  };
  /** Vergleicht zwei Objekte anhand einer Liste [schlüssel, beschriftung] */
  function diffBy(spec, base, cur) {
    const out = [];
    for (const [k, label] of spec) {
      const a = base ? base[k] : undefined;
      const b = cur ? cur[k] : undefined;
      if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) out.push({ label, from: a, to: b });
    }
    return out;
  }
  function diffPos(prefix, a = {}, b = {}) {
    const out = [];
    if (a.x !== b.x || a.y !== b.y) out.push({ label: `${prefix}: Position`, from: `${Math.round(a.x)}, ${Math.round(a.y)}`, to: `${Math.round(b.x)}, ${Math.round(b.y)}` });
    if (a.scale !== b.scale) out.push({ label: `${prefix}: Größe`, from: `${Math.round(a.scale)} %`, to: `${Math.round(b.scale)} %` });
    return out;
  }
  const saveBar = (() => {
    const box = $('#saveBox');
    let busy = false;
    let raf = 0;
    function target() { return saveTargets[currentTab]; }
    function changes() {
      const t = target();
      if (!t || !t.active()) return null;
      try { return t.diff(); } catch (e) { console.error(e); return []; }
    }
    function place() {
      const t = target();
      if (!t) {
        box.hidden = true;
        document.body.classList.remove('save-floating');
        $('#toasts').style.bottom = '';
        return;
      }
      box.hidden = false;
      const panel = $(`#tab-${currentTab} .preview-panel`);
      const sticky = panel && panel.offsetParent !== null && ['sticky', 'fixed'].includes(getComputedStyle(panel).position);
      if (sticky) {
        if (box.parentElement !== panel) panel.appendChild(box);
        box.classList.remove('floating');
      } else {
        if (box.parentElement !== document.body) document.body.appendChild(box);
        box.classList.add('floating');
      }
      const floating = !box.hidden && box.classList.contains('floating');
      $('#toasts').style.bottom = floating ? `${box.offsetHeight + 32}px` : '';
      document.body.classList.toggle('save-floating', floating);
    }
    function render() {
      raf = 0;
      place();
      const t = target();
      if (!t) return;
      const list = changes();
      const n = list ? list.length : 0;
      box.classList.toggle('has-changes', n > 0);
      $('#saveTitle').textContent = list === null ? (t.empty || 'Nichts ausgewählt') : n ? `${n} ungespeicherte Änderung${n > 1 ? 'en' : ''}` : 'Keine Änderungen';
      $('#saveScope').textContent = t.scope ? t.scope() : '';
      $('#saveList').innerHTML = (list || []).slice(0, 40).map((c) => `<li><b>${esc(c.label)}</b>${c.from !== undefined || c.to !== undefined
        ? `: ${c.from !== undefined ? `<span class="from">${esc(fmtVal(c.from))}</span> → ` : ''}<span class="to">${esc(fmtVal(c.to))}</span>` : ''}</li>`).join('');
      $('#saveBtn').disabled = busy || !n;
      $('#discardBtn').disabled = busy || !n;
      place();
    }
    const refresh = () => { if (!raf) raf = requestAnimationFrame(render); };
    async function save() {
      const t = target();
      const list = changes();
      if (!t || !list || !list.length || busy) return;
      busy = true;
      render();
      try { await t.save(); } catch (e) { fail(e); }
      busy = false;
      render();
    }
    function discard() {
      const t = target();
      if (!t || !t.active()) return;
      t.discard();
      render();
    }
    /** Ungespeicherte Änderungen auf der aktuellen Seite? (fragt bei Bedarf nach) */
    function confirmLeave(what = 'Ungespeicherte Änderungen verwerfen?') {
      const list = changes();
      if (!list || !list.length) return true;
      if (!confirm(`${what}\n\n${list.slice(0, 8).map((c) => '• ' + c.label).join('\n')}`)) return false;
      target().discard();
      render();
      return true;
    }
    $('#saveBtn').onclick = save;
    $('#discardBtn').onclick = () => { if (confirm('Alle Änderungen auf dieser Seite verwerfen?')) discard(); };
    document.addEventListener('input', refresh, true);
    document.addEventListener('change', refresh, true);
    window.addEventListener('resize', refresh);
    setInterval(refresh, 700);
    return { refresh, save, discard, confirmLeave, hasChanges: () => { const l = changes(); return !!(l && l.length); } };
  })();

  // ================================================================ Tabs
  const TABS = ['alerts', 'media', 'widgets', 'chat', 'queue', 'style', 'mcp', 'setup'];
  function showTab(name) {
    if (!TABS.includes(name)) name = 'alerts';
    if (name !== currentTab && typeof saveBar !== 'undefined' && !saveBar.confirmLeave('Seite wechseln und ungespeicherte Änderungen verwerfen?')) {
      history.replaceState(null, '', '#' + currentTab);
      return;
    }
    currentTab = name;
    TABS.forEach((t) => ($(`#tab-${t}`).hidden = t !== name));
    $$('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
    previewStop();
    layoutEd.detach();
    if (name === 'alerts' && draft) attachAlertLayout();
    if (name === 'widgets') widgetFormFor = null;
    if (name === 'media') loadMedia();
    if (name === 'style') loadCss();
    if (name === 'mcp') loadMcp();
    if (name === 'chat') { chatFormFilled = false; loadChat(); }
    if (name === 'queue') { renderQueue(true); loadSession(); }
    if (name === 'widgets') loadWidgets();
    requestAnimationFrame(scalePreviews);
    if (typeof saveBar !== 'undefined') saveBar.refresh();
  }
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));

  // ================================================================ Daten
  let alerts = [];
  let mediaFiles = [];
  let selected = null; // Name des gewählten Alerts, '__new' für neu
  let draft = null;
  let srv = null;
  let info = { maxUploadMb: 500 };

  async function loadAlerts() {
    alerts = (await api('GET', '/api/alerts')).alerts;
    renderAlertList();
  }
  async function loadMedia() {
    const r = await api('GET', '/api/media');
    mediaFiles = r.files;
    renderMediaTable();
    if (draft) renderMediaPick();
  }

  // ================================================================ Alerts: Liste
  function renderAlertList() {
    const ul = $('#alertList');
    if (!alerts.length) {
      ul.innerHTML = '<li class="hint" style="cursor:default">Noch keine Alerts angelegt.</li>';
      return;
    }
    ul.innerHTML = alerts.map((a) => `
      <li data-name="${esc(a.name)}" class="${a.name === selected ? 'active' : ''}">
        <span class="dot ${a.enabled ? '' : 'off'}" title="${a.enabled ? 'aktiv' : 'deaktiviert'}"></span>
        <span class="nm">${esc(a.name)}</span>
        <span class="meta" title="Zuletzt ausgelöst">${esc(fmtAgo(a.lastTriggered))}</span>
      </li>`).join('');
  }
  $('#alertList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-name]');
    if (li) selectAlert(li.dataset.name);
  });

  let alertBase = null; // gespeicherter Stand des gewählten Alerts (für die Speicherleiste)
  function confirmDiscard() {
    return saveBar.confirmLeave('Ungespeicherte Änderungen an diesem Alert verwerfen?');
  }
  function setDirty() {
    saveBar.refresh();
  }
  const ALERT_SPEC = [['name', 'Name'], ['enabled', 'aktiv'], ['text', 'Text-Vorlage'], ['volume', 'Lautstärke'], ['duration', 'Dauer (s)'],
    ['media', 'Medien'], ['htmlParams', 'HTML-Parameter'], ['style', 'Style'], ['testVars', 'Testwerte']];
  saveTargets.alerts = {
    empty: 'Kein Alert ausgewählt',
    active: () => !!draft,
    scope: () => (selected === '__new' ? 'neuer Alert' : `Alert „${selected}“`),
    diff() {
      readEditor();
      if (selected === '__new') return [{ label: 'Neuer Alert', to: draft.name || '(noch ohne Namen)' }, ...diffBy(ALERT_SPEC.slice(1), {}, draft).filter((c) => c.to !== '' && c.to !== null && !(Array.isArray(c.to) && !c.to.length) && !(typeof c.to === 'object' && !Array.isArray(c.to) && !Object.keys(c.to).length))];
      const base = alertBase || {};
      const testVarsClean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== ''));
      return [
        ...diffBy(ALERT_SPEC, { ...base, testVars: testVarsClean(base.testVars) }, { ...draft, testVars: testVarsClean(draft.testVars) }),
        ...diffPos('Medium', (base.layout || LAYOUT_DEFAULT).media, draft.layout.media),
        ...diffPos('Text', (base.layout || LAYOUT_DEFAULT).text, draft.layout.text),
      ];
    },
    save: () => saveAlert(),
    discard() {
      if (selected === '__new') {
        selected = null;
        draft = null;
        previewStop();
        fillEditor();
        renderAlertList();
        return;
      }
      draft = clone(alertBase);
      fillEditor();
      postAlertLayout();
    },
  };

  function selectAlert(name) {
    if (name === selected || !confirmDiscard()) return;
    const a = alerts.find((x) => x.name === name);
    if (!a) return;
    selected = name;
    draft = clone(a);
    setDirty(false);
    fillEditor();
    renderAlertList();
  }

  function newAlert(prefill = {}, force = false) {
    if (!force && !confirmDiscard()) return;
    selected = '__new';
    draft = {
      name: '', enabled: true, media: [], text: '', volume: 100, duration: info.defaultDuration || 6,
      style: '', htmlParams: '', layout: { media: { ...LAYOUT_DEFAULT.media }, text: { ...LAYOUT_DEFAULT.text } },
      testVars: {}, lastVars: null, lastVarsAt: null, ...prefill,
    };
    setDirty(!!prefill.name);
    fillEditor();
    renderAlertList();
    $('#fName').focus();
  }
  $('#newAlertBtn').onclick = () => newAlert();

  // ================================================================ Alerts: Editor
  function fillEditor() {
    $('#editorEmpty').hidden = !!draft;
    $('#editor').hidden = !draft;
    if (!draft) return;
    $('#editorTitle').textContent = selected === '__new' ? 'Neuer Alert' : draft.name;
    $('#fName').value = draft.name;
    $('#fEnabled').checked = draft.enabled;
    $('#fStyle').value = draft.style || '';
    $('#fText').value = draft.text || '';
    $('#fVolume').value = draft.volume;
    $('#volVal').textContent = draft.volume + ' %';
    $('#fDuration').value = draft.duration;
    $('#fHtmlParams').value = draft.htmlParams || '';
    if (!draft.layout) draft.layout = { media: { ...LAYOUT_DEFAULT.media }, text: { ...LAYOUT_DEFAULT.text } };
    if (selected !== '__new') alertBase = clone(draft);
    fillLayoutRow($('#alertLayout [data-target=media]'), draft.layout.media);
    fillLayoutRow($('#alertLayout [data-target=text]'), draft.layout.text);
    $('#delBtn').hidden = selected === '__new';
    $('#dupBtn').hidden = selected === '__new';
    renderMediaPick();
    renderTestFields();
    renderLastVars();
    attachAlertLayout();
  }

  // ---------------- Position & Größe des Alerts
  const alertFrame = () => $('#tab-alerts .preview-frame');
  function postAlertLayout() {
    alertFrame().contentWindow.postMessage({ type: 'alert-layout', layout: draft.layout }, location.origin);
  }
  function setAlertPos(key, p) {
    draft.layout[key] = p;
    fillLayoutRow($(`#alertLayout [data-target=${key}]`), p);
    postAlertLayout();
    setDirty(true);
  }
  function attachAlertLayout() {
    if (!draft || $('#tab-alerts').hidden) return;
    const has = (doc, id) => { const el = doc.getElementById(id); return el && el.childNodes.length > 0; };
    layoutEd.attach({
      frame: alertFrame(),
      targets: [
        { key: 'media', label: 'Medium', find: (d) => (has(d, 'media') ? d.getElementById('media-pos') : null),
          get: () => draft.layout.media, set: (p) => setAlertPos('media', p) },
        { key: 'text', label: 'Text', find: (d) => (has(d, 'text') ? d.getElementById('text-pos') : null),
          get: () => draft.layout.text, set: (p) => setAlertPos('text', p) },
      ],
    });
  }
  $('#alertLayout').addEventListener('input', (e) => {
    const row = e.target.closest('.layout-row');
    if (!row || !draft) return;
    e.stopPropagation();
    const key = row.dataset.target;
    draft.layout[key] = readLayoutRow(row, draft.layout[key]);
    postAlertLayout();
    setDirty(true);
  });
  $('#alertLayout').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || !draft) return;
    const key = b.closest('.layout-row').dataset.target;
    if (b.dataset.act === 'hcenter') setAlertPos(key, { ...draft.layout[key], x: 960 });
    else setAlertPos(key, { ...LAYOUT_DEFAULT[key] });
  });
  $('#layoutEditBtn').onclick = async () => {
    try {
      const r = await api('POST', '/api/alerts/render', { alert: readEditor(), vars: testVars() });
      (r.warnings || []).forEach((w) => toast(w, 'warn'));
      previewPlay(r.alert, { hold: true, muted: true, autoPause: true });
      toast('Läuft endlos und stumm, hält beim ersten Durchgang zur Hälfte an. Rahmen ziehen oder an einer Ecke skalieren – „▶ Weiter“ setzt fort.');
    } catch (e) { fail(e); }
  };
  const htmlSelected = () => $$('#fMedia input:checked').some((i) => (mediaFiles.find((f) => f.name === i.value) || {}).kind === 'html');
  function updateHtmlRow() {
    $('#htmlParamsRow').hidden = !(htmlSelected() || (draft && draft.htmlParams));
  }
  $('#fMedia').addEventListener('change', updateHtmlRow);
  // Variablen-Klick fügt in das zuletzt benutzte Feld ein (Text-Vorlage oder HTML-Parameter)
  let insertTarget = 'fText';
  ['fText', 'fHtmlParams'].forEach((id) => $('#' + id).addEventListener('focus', () => (insertTarget = id)));
  const templateKeys = () => [...new Set([...placeholders(draft.text), ...placeholders(draft.htmlParams)])];

  function readEditor() {
    draft.name = $('#fName').value.trim();
    draft.enabled = $('#fEnabled').checked;
    draft.style = $('#fStyle').value.trim();
    draft.text = $('#fText').value;
    draft.volume = parseInt($('#fVolume').value, 10);
    draft.duration = parseFloat(String($('#fDuration').value).replace(',', '.')) || info.defaultDuration || 6;
    draft.htmlParams = $('#fHtmlParams').value.trim();
    draft.media = $$('#fMedia input:checked').map((i) => i.value);
    $$('#testFields input').forEach((i) => (draft.testVars[i.dataset.key] = i.value));
    return draft;
  }

  $('#editor').addEventListener('input', (e) => {
    if (!draft) return;
    setDirty(true);
    if (e.target.id === 'fVolume') $('#volVal').textContent = e.target.value + ' %';
    if (e.target.id === 'fText' || e.target.id === 'fHtmlParams') {
      readEditor();
      renderTestFields();
      markUsedVars();
    }
  });

  function renderMediaPick() {
    const box = $('#fMedia');
    const names = new Set(mediaFiles.map((f) => f.name));
    const missing = (draft.media || []).filter((m) => !names.has(m));
    if (!mediaFiles.length && !missing.length) {
      box.innerHTML = '<span class="hint">Noch keine Medien – im Tab <a href="#media">Medien</a> hochladen.</span>';
      return;
    }
    box.innerHTML = mediaFiles.map((f) => `
      <label>
        <input type="checkbox" value="${esc(f.name)}" ${draft.media.includes(f.name) ? 'checked' : ''}>
        <span class="kind">${KIND_ICON[f.kind] || ''}</span>
        <span class="nm">${esc(f.name)}</span>
        ${f.warning ? `<span class="warn-icon" title="${esc(f.warning)}">⚠️</span>` : ''}
        <button type="button" class="play" data-name="${esc(f.name)}" data-src="${esc(f.src)}" data-kind="${f.kind}" title="Datei in der Vorschau abspielen">▶</button>
      </label>`).join('') + missing.map((m) => `
      <label class="missing" title="Datei existiert nicht mehr">
        <input type="checkbox" value="${esc(m)}" checked>
        <span class="kind">?</span><span class="nm">${esc(m)} (fehlt)</span>
      </label>`).join('');
    updateHtmlRow();
  }
  $('#fMedia').addEventListener('click', (e) => {
    const b = e.target.closest('.play');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.kind === 'html') {
      // HTML braucht seine Parameter (Testwerte) – über den Server aufbauen, nur mit dieser Datei
      api('POST', '/api/alerts/render', { alert: { ...readEditor(), media: [b.dataset.name], text: '' }, vars: testVars() })
        .then((r) => previewPlay(r.alert)).catch(fail);
      return;
    }
    previewPlay({ id: 'datei-' + Date.now(), kind: b.dataset.kind, src: b.dataset.src, text: '', volume: draft.volume, duration: 4000, style: draft.style, layout: draft.layout });
  });

  function renderTestFields() {
    const keys = templateKeys();
    const box = $('#testFields');
    const last = draft.lastVars || {};
    box.innerHTML = keys.map((k) => {
      const v = draft.testVars[k] ?? last[k] ?? '';
      return `<label><code>{${esc(k)}}</code><input data-key="${esc(k)}" value="${esc(v)}"></label>`;
    }).join('');
    $('#testHint').textContent = keys.length
      ? 'Testwerte werden mit dem Alert gespeichert.'
      : 'Text-Vorlage und HTML-Parameter enthalten keine Variablen – füge z.B. {user} ein, dann erscheinen hier Testfelder.';
    $('#useLastBtn').hidden = !(keys.length && draft.lastVars && keys.some((k) => k in last));
  }

  function renderLastVars() {
    const lv = draft.lastVars;
    $('#lastVarsBox').hidden = !lv;
    if (!lv) return;
    $('#lastVarsAt').textContent = draft.lastVarsAt ? `(${fmtAgo(draft.lastVarsAt)})` : '';
    const f = $('#varFilter').value.trim().toLowerCase();
    $('#lastVarsTable').innerHTML = Object.keys(lv)
      .sort((a, b) => a.localeCompare(b))
      .filter((k) => !f || k.toLowerCase().includes(f) || String(lv[k]).toLowerCase().includes(f))
      .map((k) => `<tr data-key="${esc(k)}"><td><button type="button" class="var-btn">{${esc(k)}}</button></td><td>${esc(lv[k])}</td></tr>`)
      .join('');
    markUsedVars();
  }
  function markUsedVars() {
    const used = new Set([...placeholders($('#fText').value), ...placeholders($('#fHtmlParams').value)]);
    $$('#lastVarsTable tr').forEach((tr) => tr.classList.toggle('used', used.has(tr.dataset.key)));
  }
  $('#varFilter').addEventListener('input', renderLastVars);
  $('#lastVarsTable').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-key]');
    if (!tr || !e.target.closest('.var-btn')) return;
    const ta = $('#' + insertTarget);
    const ins = `{${tr.dataset.key}}`;
    const s = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(ta.selectionEnd ?? s);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + ins.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  });

  $('#useLastBtn').onclick = () => {
    readEditor();
    for (const k of templateKeys()) if (draft.lastVars && k in draft.lastVars) draft.testVars[k] = draft.lastVars[k];
    renderTestFields();
    setDirty(true);
  };

  function testVars() {
    readEditor();
    const vars = {};
    for (const k of templateKeys()) vars[k] = draft.testVars[k] ?? '';
    return { ...(draft.lastVars || {}), ...vars };
  }

  $('#previewBtn').onclick = async () => {
    try {
      const r = await api('POST', '/api/alerts/render', { alert: readEditor(), vars: testVars() });
      (r.warnings || []).forEach((w) => toast(w, 'warn'));
      previewPlay(r.alert);
    } catch (e) { fail(e); }
  };
  $('#liveBtn').onclick = async () => {
    try {
      const r = await api('POST', '/api/alerts/live', { alert: readEditor(), vars: testVars() });
      (r.warnings || []).forEach((w) => toast(w, 'warn'));
      if (r.paused) toast('Eingereiht – Alerts sind aber pausiert.', 'warn');
      else if (!r.overlays) toast('Eingereiht – aber kein OBS-Overlay verbunden!', 'warn');
      else toast(r.position > 1 ? `An OBS gesendet (Position ${r.position} in der Warteschlange)` : 'An OBS gesendet');
    } catch (e) { fail(e); }
  };
  $('#stopPreviewBtn').onclick = previewStop;

  $('#editor').addEventListener('submit', (e) => {
    e.preventDefault();
    saveBar.save();
  });
  async function saveAlert() {
    readEditor();
    const isNew = selected === '__new';
    if (!isNew && draft.name !== selected &&
        !confirm(`Alert von „${selected}“ in „${draft.name}“ umbenennen?\nStreamer.bot muss dann den neuen Namen senden.`)) return;
    try {
      const r = await api('POST', '/api/alerts/save', { originalName: isNew ? null : selected, alert: draft });
      setDirty(false);
      toast(`„${r.alert.name}“ gespeichert`);
      selected = r.alert.name;
      draft = clone(r.alert);
      await loadAlerts();
      fillEditor();
      refreshState();
    } catch (e2) { fail(e2); }
  }

  $('#delBtn').onclick = async () => {
    if (!confirm(`Alert „${selected}“ wirklich löschen?`)) return;
    try {
      await api('POST', '/api/alerts/delete', { name: selected });
      toast(`„${selected}“ gelöscht`);
      selected = null;
      draft = null;
      setDirty(false);
      fillEditor();
      await loadAlerts();
    } catch (e) { fail(e); }
  };

  $('#dupBtn').onclick = () => {
    readEditor();
    const copy = { ...clone(draft), name: `${draft.name}-kopie`, lastVars: draft.lastVars, lastVarsAt: draft.lastVarsAt };
    newAlert(copy, true);
  };

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      if (saveTargets[currentTab]) {
        e.preventDefault();
        saveBar.save();
      }
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (saveBar.hasChanges()) e.preventDefault();
  });

  // ---------------- Empfangen, aber nicht angelegt
  function renderUnknown(list) {
    $('#unknownBox').hidden = !list.length;
    $('#unknownList').innerHTML = list.map((u) => `
      <li data-name="${esc(u.name)}">
        <span class="nm"><b>${esc(u.name)}</b><br><small>${esc(fmtAgo(u.at))} · ${u.count}× · ${Object.keys(u.vars || {}).length} Variablen</small></span>
        <button class="btn small" data-act="create">Anlegen</button>
        <button class="btn small sec" data-act="dismiss" title="Ausblenden">✕</button>
      </li>`).join('');
  }
  $('#unknownList').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const name = b.closest('li').dataset.name;
    const u = (srv.unknown || []).find((x) => x.name === name);
    if (b.dataset.act === 'dismiss') {
      await api('POST', '/api/unknown/dismiss', { name }).catch(fail);
      return refreshState();
    }
    const vars = (u && u.vars) || {};
    const text = 'user' in vars ? '**{user}**' : '';
    location.hash = 'alerts';
    newAlert({ name, text, lastVars: vars, lastVarsAt: u ? u.at : null });
    const box = $('#lastVarsBox');
    if (!box.hidden) box.open = true;
  });

  // ================================================================ Medien
  function renderMediaTable() {
    $('#uploadLimit').textContent = `Video, Sound, Bild oder HTML · max. ${info.maxUploadMb} MB pro Datei · für Transparenz: WebM (VP9 mit Alpha)`;
    $('#mediaEmpty').hidden = mediaFiles.length > 0;
    $('#mediaTable').innerHTML = mediaFiles.map((f) => {
      let thumb;
      if (f.kind === 'video') thumb = `<video class="thumb checker" src="${esc(f.src)}#t=0.5" preload="metadata" muted></video>`;
      else if (f.kind === 'image') thumb = `<img class="thumb checker" src="${esc(f.src)}" loading="lazy" alt="">`;
      else thumb = `<div class="thumb audio">${f.kind === 'html' ? '🧩' : '🔊'}</div>`;
      return `<tr data-name="${esc(f.name)}">
        <td data-act="view">${thumb}</td>
        <td><b>${esc(f.name)}</b>${f.warning ? `<br><span class="warn-icon">⚠️ ${esc(f.warning)}</span>` : ''}</td>
        <td>${fmtSize(f.size)}</td>
        <td>${f.usedBy.length ? f.usedBy.map((n) => `<span class="chip">${esc(n)}</span>`).join(' ') : '<span class="hint">–</span>'}</td>
        <td class="actions">
          <button class="btn small sec" data-act="view">▶</button>
          <button class="btn small sec" data-act="rename">Umbenennen</button>
          <button class="btn small danger" data-act="delete">Löschen</button>
        </td>
      </tr>`;
    }).join('');
  }

  $('#mediaTable').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const name = el.closest('tr').dataset.name;
    const f = mediaFiles.find((x) => x.name === name);
    if (!f) return;
    const act = el.dataset.act;
    if (act === 'view') return openMediaDialog(f);
    try {
      if (act === 'rename') {
        const to = prompt('Neuer Dateiname:', f.name);
        if (!to || to === f.name) return;
        const r = await api('POST', '/api/media/rename', { from: f.name, to });
        toast(`Umbenannt in „${r.name}“${f.usedBy.length ? ' – Alerts wurden angepasst' : ''}`);
      } else if (act === 'delete') {
        const msg = f.usedBy.length
          ? `„${f.name}“ wird verwendet in: ${f.usedBy.join(', ')}.\nTrotzdem löschen? Die Datei wird aus diesen Alerts entfernt.`
          : `„${f.name}“ wirklich löschen?`;
        if (!confirm(msg)) return;
        await api('POST', '/api/media/delete', { name: f.name });
        toast(`„${f.name}“ gelöscht`);
      }
      await Promise.all([loadMedia(), loadAlerts()]);
      if (draft && selected !== '__new') {
        const fresh = alerts.find((a) => a.name === selected);
        if (fresh && !(saveTargets.alerts.active() && saveTargets.alerts.diff().length)) {
          draft = clone(fresh);
          fillEditor();
        }
      }
    } catch (err) { fail(err); }
  });

  function openMediaDialog(f) {
    const body = $('#mediaDialogBody');
    $('#mediaDialogTitle').textContent = f.name;
    if (f.kind === 'video') body.innerHTML = `<video src="${esc(f.src)}" controls autoplay></video>`;
    else if (f.kind === 'audio') body.innerHTML = `<audio src="${esc(f.src)}" controls autoplay></audio>`;
    else if (f.kind === 'html') {
      body.innerHTML = `<div class="dlg-html"><iframe src="${esc(f.src)}" allow="autoplay"></iframe></div>
        <p class="hint">HTML-Alert ohne Parameter – viele zeigen dann nichts an. Mit Testwerten ansehen: im Alert über ▶ neben der Datei.
        <a href="${esc(f.src)}" target="_blank" rel="noopener">In neuem Tab öffnen</a></p>`;
    }
    else body.innerHTML = `<img src="${esc(f.src)}" alt="">`;
    $('#mediaDialog').showModal();
  }
  const closeDialog = () => {
    $('#mediaDialogBody').innerHTML = '';
    $('#mediaDialog').close();
  };
  $('#mediaDialogClose').onclick = closeDialog;
  $('#mediaDialog').addEventListener('click', (e) => { if (e.target.id === 'mediaDialog') closeDialog(); });
  $('#mediaDialog').addEventListener('close', () => ($('#mediaDialogBody').innerHTML = ''));

  // ---------------- Upload
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
  dz.addEventListener('drop', (e) => uploadFiles([...e.dataTransfer.files]));
  $('#fileInput').addEventListener('change', (e) => {
    uploadFiles([...e.target.files]);
    e.target.value = '';
  });
  // Dateien versehentlich irgendwo anders fallen lassen -> nicht im Browser öffnen
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  function xhrUpload(file, name, overwrite, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', `/api/media/upload?name=${encodeURIComponent(name)}${overwrite ? '&overwrite=1' : ''}`);
      xhr.setRequestHeader('X-Admin', '1');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* egal */ }
        if (xhr.status === 401) location.href = '/login';
        if (xhr.status >= 200 && xhr.status < 300 && data.ok) resolve(data);
        else reject(new Error(data.error || `Fehler ${xhr.status}`));
      };
      xhr.onerror = () => reject(new Error('Netzwerkfehler'));
      xhr.send(file);
    });
  }

  async function uploadFiles(files) {
    const list = $('#uploadList');
    const uploaded = [];
    for (const file of files) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${esc(file.name)} <small>(${fmtSize(file.size)})</small></span><progress max="1" value="0"></progress><span class="st">wartet</span>`;
      list.prepend(li);
      const st = $('.st', li);
      const bar = $('progress', li);
      const setSt = (t, cls = '') => { st.textContent = t; st.className = `st ${cls}`; };
      try {
        if (file.size > info.maxUploadMb * 1048576) throw new Error(`zu groß (max. ${info.maxUploadMb} MB)`);
        const chk = await api('GET', `/api/media/check?name=${encodeURIComponent(file.name)}`);
        let overwrite = false;
        if (chk.exists) {
          if (!confirm(`„${chk.name}“ existiert bereits. Überschreiben?`)) {
            setSt('übersprungen');
            continue;
          }
          overwrite = true;
        }
        setSt('lädt…');
        const r = await xhrUpload(file, chk.name, overwrite, (p) => { bar.value = p; setSt(Math.round(p * 100) + ' %'); });
        bar.value = 1;
        uploaded.push(r.name);
        setSt(r.replaced ? 'ersetzt ✓' : 'fertig ✓', 'ok');
      } catch (e) {
        setSt(e.message, 'err');
        toast(`${file.name}: ${e.message}`, 'err', 6000);
      }
    }
    await loadMedia();
    const warned = mediaFiles.filter((f) => f.warning && uploaded.includes(f.name));
    warned.forEach((f) => toast(`${f.name}: ${f.warning}`, 'warn', 9000));
  }

  // ================================================================ Warteschlange & Status
  let lastQueueJson = '';
  let versionWarned = false;
  async function refreshState() {
    try {
      srv = await api('GET', '/api/state');
      // Server wurde aktualisiert: Seite neu laden (bei ungespeicherten Änderungen nur Hinweis)
      if (srv.version && info.version && srv.version !== info.version && !versionWarned) {
        versionWarned = true;
        if (!saveBar.hasChanges()) location.reload();
        else toast(`Der Server wurde auf ${srv.version} aktualisiert – bitte speichern und die Seite neu laden.`, 'warn', 15000);
      }
    } catch {
      $('#obsPill').className = 'pill bad';
      $('#obsPill').textContent = 'Server nicht erreichbar';
      return;
    }
    const obs = $('#obsPill');
    obs.className = 'pill ' + (srv.overlays ? 'ok' : 'bad');
    obs.textContent = srv.overlays ? `OBS verbunden${srv.overlays > 1 ? ` (${srv.overlays}×)` : ''}` : 'OBS nicht verbunden';
    $('#queuePill').textContent = `${srv.current ? '▶ ' + (srv.current.name || srv.current.source) : 'frei'} · ${srv.queue.length} wartend`;
    const pb = $('#pauseBtn');
    pb.textContent = srv.paused ? '▶ Fortsetzen' : '⏸ Pausieren';
    pb.classList.toggle('active', srv.paused);
    $('#pausedBanner').hidden = !srv.paused;
    renderUnknown(srv.unknown || []);
    if (!$('#tab-queue').hidden) { renderQueue(); loadSession(); }
    if (!$('#tab-widgets').hidden && Date.now() - (window.__wLast || 0) > 3000) { window.__wLast = Date.now(); loadWidgets(); }
    if (!$('#tab-chat').hidden && Date.now() - (window.__cLast || 0) > 3000) { window.__cLast = Date.now(); loadChat(); }
  }

  function renderQueue(force = false) {
    if (!srv) return;
    const json = JSON.stringify([srv.current, srv.queue, srv.history]);
    if (!force && json === lastQueueJson) return;
    lastQueueJson = json;

    const c = srv.current;
    $('#currentBox').innerHTML = c
      ? `<b>${esc(c.name || c.source)}</b> <span class="src-tag">${esc(c.source)}</span><br>${esc(plainText(c.text)) || '<span class="hint">(kein Text)</span>'}<br><small>${esc(c.media || '')}</small>`
      : '<span class="hint">Gerade läuft kein Alert.</span>';
    $('#queueCount').textContent = srv.queue.length ? `(${srv.queue.length})` : '';
    $('#queueList').innerHTML = srv.queue.length
      ? srv.queue.map((q, i) => `<li data-id="${esc(q.id)}"><b>${i + 1}.</b><span class="tx"><b>${esc(q.name || q.source)}</b> ${esc(plainText(q.text))}</span><button class="btn small sec" data-act="remove" title="Entfernen">✕</button></li>`).join('')
      : '<li class="hint">Leer</li>';
    $('#historyTable').innerHTML = srv.history.length
      ? srv.history.map((h) => `
        <tr data-id="${esc(h.id)}">
          <td>${fmtTime(h.at)}<br><small>${new Date(h.at).toLocaleDateString('de-DE')}</small></td>
          <td><b>${esc(h.name || '–')}</b><br><span class="src-tag">${esc(h.source)}</span></td>
          <td class="tx">${esc(plainText(h.text))}
            ${h.vars && Object.keys(h.vars).length ? `<details class="vars-detail"><summary>${Object.keys(h.vars).length} Variablen</summary><pre>${esc(JSON.stringify(h.vars, null, 1))}</pre></details>` : ''}</td>
          <td><small>${esc(h.media || '')}</small></td>
          <td><span class="status ${esc(h.status)}">${esc(h.status)}</span></td>
          <td class="actions"><button class="btn small sec" data-act="replay" title="Erneut abspielen (live)">↻</button></td>
        </tr>`).join('')
      : '<tr><td colspan="6" class="hint">Noch keine Alerts.</td></tr>';
  }

  $('#queueList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=remove]');
    if (!b) return;
    await api('POST', '/api/queue/remove', { id: b.closest('li').dataset.id }).catch(fail);
    refreshState();
  });
  $('#historyTable').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=replay]');
    if (!b) return;
    try {
      await api('POST', '/api/history/replay', { id: b.closest('tr').dataset.id });
      toast('Erneut an OBS gesendet');
    } catch (err) { fail(err); }
    refreshState();
  });
  const skip = async () => { await api('POST', '/api/queue/skip').catch(fail); refreshState(); };
  $('#skipBtn').onclick = skip;
  $('#skipBtn2').onclick = skip;
  $('#clearBtn').onclick = async () => {
    if (!confirm('Alle wartenden Alerts entfernen und den aktuellen abbrechen?')) return;
    await api('POST', '/api/queue/clear').catch(fail);
    refreshState();
  };
  $('#clearHistoryBtn').onclick = async () => {
    if (!confirm('Verlauf leeren?')) return;
    await api('POST', '/api/history/clear').catch(fail);
    refreshState();
  };
  $('#pauseBtn').onclick = async () => {
    await api('POST', '/api/queue/pause', { paused: !(srv && srv.paused) }).catch(fail);
    refreshState();
  };


  // ================================================================ Widgets
  let widgetsList = [];
  let selWidget = null; // id
  let widgetFormFor = null; // für welches Widget das Formular gefüllt ist
  let widgetLayout = { ...LAYOUT_DEFAULT.widget }; // Position im Formular (noch nicht gespeichert)
  let widgetProfile = null; // im Editor gewähltes Profil
  /** Rahmen eines Widgets: markierter Bereich (data-layout-box) im Widget, sonst die ganze Fläche */
  function widgetRect(doc, id) {
    const frame = doc.querySelector(`iframe.widget-frame[data-widget="${CSS.escape(id)}"]`);
    if (!frame) return null;
    const fr = frame.getBoundingClientRect();
    try {
      const inner = frame.contentDocument && frame.contentDocument.querySelector('[data-layout-box]');
      if (inner && frame.offsetWidth) {
        const k = fr.width / frame.offsetWidth;
        const ir = inner.getBoundingClientRect();
        return { left: fr.left + ir.left * k, top: fr.top + ir.top * k, width: ir.width * k, height: ir.height * k };
      }
    } catch (_) { /* fremd */ }
    return fr;
  }
  const widgetFrame = () => $('#tab-widgets .preview-frame');
  function setWidgetPos(p) {
    widgetLayout = p;
    fillLayoutRow($('#widgetLayout .layout-row'), p);
    saveBar.refresh();
    widgetFrame().contentWindow.postMessage({ type: 'widget-layout', id: selWidget, layout: p }, location.origin);
  }

  async function loadWidgets() {
    try {
      widgetsList = (await api('GET', '/api/widgets')).widgets;
    } catch (e) { return fail(e); }
    renderWidgetList();
    if (selWidget && !widgetsList.some((w) => w.id === selWidget)) selWidget = null;
    renderWidgetEditor();
  }

  function renderWidgetList() {
    const ul = $('#widgetList');
    if (!widgetsList.length) {
      ul.innerHTML = '<li class="hint" style="cursor:default">Noch keine Widgets installiert.</li>';
      return;
    }
    ul.innerHTML = widgetsList.map((w) => `
      <li data-id="${esc(w.id)}" class="${w.id === selWidget ? 'active' : ''}">
        <span class="dot ${w.running ? '' : 'off'}" title="${w.running ? 'läuft' : 'gestoppt'}"></span>
        <span class="nm">${esc(w.name)}</span>
        <span class="layer-tag">${w.builtin ? 'eingebaut · ' : ''}${w.layer === 'persistent' ? 'dauerhaft' : 'Hintergrund'}</span>
      </li>`).join('');
  }
  $('#widgetList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || li.dataset.id === selWidget) return;
    if (!saveBar.confirmLeave('Ungespeicherte Änderungen an diesem Widget verwerfen?')) return;
    selWidget = li.dataset.id;
    widgetFormFor = null;
    renderWidgetList();
    renderWidgetEditor();
  });

  function fieldInput(key, f, value) {
    const id = `wf-${key}`;
    const desc = f.description ? `<span class="field-desc">${esc(f.description)}</span>` : '';
    const label = (inner) => `<label for="${id}">${esc(f.label)}${inner}${desc}</label>`;
    switch (f.type) {
      case 'checkbox':
        return `<label class="switch-row"><input type="checkbox" id="${id}" data-key="${esc(key)}" ${value ? 'checked' : ''}> ${esc(f.label)}${desc}</label>`;
      case 'textarea':
        return label(`<textarea id="${id}" data-key="${esc(key)}" rows="3">${esc(value)}</textarea>`);
      case 'color':
        return label(`<input type="color" id="${id}" data-key="${esc(key)}" value="${esc(String(value).slice(0, 7))}">`);
      case 'number':
      case 'range': {
        const attrs = ['min', 'max', 'step'].filter((k) => f[k] !== undefined).map((k) => `${k}="${f[k]}"`).join(' ');
        if (f.type === 'range') {
          return label(` <b data-out="${esc(key)}">${esc(value)}</b><input type="range" id="${id}" data-key="${esc(key)}" ${attrs} value="${esc(value)}">`);
        }
        return label(`<input type="number" id="${id}" data-key="${esc(key)}" ${attrs} value="${esc(value)}">`);
      }
      case 'select':
        return label(`<select id="${id}" data-key="${esc(key)}">${(f.options || []).map((o) =>
          `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`);
      case 'media':
        return label(`<select id="${id}" data-key="${esc(key)}"><option value="">– keine –</option>${mediaFiles.map((m) =>
          `<option value="${esc(m.name)}" ${m.name === value ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select>`);
      default:
        return label(`<input id="${id}" data-key="${esc(key)}" value="${esc(value)}">`);
    }
  }

  function readWidgetFields() {
    const out = {};
    $$('#wFields [data-key]').forEach((el) => {
      const k = el.dataset.key;
      if (el.type === 'checkbox') out[k] = el.checked;
      else if (el.type === 'number' || el.type === 'range') out[k] = Number(el.value);
      else out[k] = el.value;
    });
    return out;
  }
  $('#wFields').addEventListener('input', (e) => {
    if (e.target.type === 'range') {
      const out = $(`[data-out="${e.target.dataset.key}"]`, $('#wFields'));
      if (out) out.textContent = e.target.value;
    }
    // Vorschau zeigt Änderungen sofort (gespeichert wird erst mit „Einstellungen speichern“)
    const w = widgetsList.find((x) => x.id === selWidget);
    if (w) {
      const prof = (w.profiles || {})[widgetProfile] || {};
      widgetFrame().contentWindow.postMessage({ type: 'widget-settings', id: w.id, settings: { ...(prof.settings || w.settings), ...readWidgetFields() } }, location.origin);
    }
  });
  $('#wFields').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') $('#wFields').dispatchEvent(new Event('input'));
  });

  function renderWidgetEditor() {
    const w = widgetsList.find((x) => x.id === selWidget);
    $('#widgetEmpty').hidden = !!w;
    $('#widgetEditor').hidden = !w;
    if (!w) return;
    // Status immer aktualisieren
    $('#wStatus').textContent = w.alwaysOn ? 'läuft immer' : w.running ? 'läuft' : 'gestoppt';
    $('#wStatus').className = 'status ' + (w.running ? 'gespielt' : 'entfernt');
    if (widgetFormFor === w.id) return; // Formular nicht beim Tippen überschreiben
    widgetFormFor = w.id;
    const names = Object.keys(w.profiles || {});
    if (!widgetProfile || !names.includes(widgetProfile)) widgetProfile = w.activeProfile || names[0];
    const prof = (w.profiles || {})[widgetProfile] || { settings: w.settings, layout: w.layout };
    $('#wProfile').innerHTML = names.map((n) => `<option value="${esc(n)}" ${n === widgetProfile ? 'selected' : ''}>${esc(n)}${n === w.activeProfile ? ' (Haupt-Overlay)' : ''}</option>`).join('');
    $('#wProfileDelete').disabled = names.length <= 1;
    $('#wProfileActivate').disabled = widgetProfile === w.activeProfile;
    $('#wProfileUrl').textContent = `${location.origin}/widget/${w.id}/view?profil=${encodeURIComponent(widgetProfile)}`;
    $('#wStart').hidden = !!w.alwaysOn;
    $('#wStop').hidden = !!w.alwaysOn;
    $('#wStartBox').hidden = !!w.alwaysOn;
    $('#wDelete').hidden = !!w.builtin;
    $('#wTitle').textContent = w.name;
    $('#wDesc').textContent = [w.description, w.version && `Version ${w.version}`, w.author && `von ${w.author}`, `Ordner: widgets/${w.id}`].filter(Boolean).join(' · ');
    $('#wStartData').value = JSON.stringify(w.lastStartData || w.startData || {}, null, 1);
    const sd = Object.entries(w.startData || {}).slice(0, 3).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    $('#wStartExample').textContent = `${location.origin}/widget/${w.id}/start${sd ? '?' + sd : ''}`;
    const keys = Object.keys(w.fields || {});
    $('#wFields').innerHTML = keys.map((k) => fieldInput(k, w.fields[k], prof.settings[k])).join('');
    $('#wNoFields').hidden = keys.length > 0;
    $('#wLayer').value = w.layer;
    $('#wOrder').value = w.order;
    $('#wShowInMain').checked = w.showInMain;
    widgetLayout = { ...LAYOUT_DEFAULT.widget, ...(prof.layout || {}) };
    fillLayoutRow($('#widgetLayout .layout-row'), widgetLayout);
    widgetBase = null;
    requestAnimationFrame(() => {
      widgetBase = { settings: readWidgetFields(), layer: w.layer, order: w.order, showInMain: w.showInMain, layout: { ...widgetLayout } };
      saveBar.refresh();
    });
    if (!$('#tab-widgets').hidden) {
      layoutEd.attach({
        frame: widgetFrame(),
        targets: [{
          key: 'widget', label: w.name,
          rect: (d) => widgetRect(d, w.id),
          get: () => widgetLayout, set: setWidgetPos,
        }],
      });
    }
    const o = location.origin;
    const urls = [
      ...(w.alwaysOn ? [] : [['start', 'starten'], ['stop', 'stoppen'], ['toggle', 'umschalten']].map(([a, t]) => [`${o}/widget/${w.id}/${a}`, t])),
      [`${o}/widget/${w.id}/view?profil=${encodeURIComponent(widgetProfile)}`, `eigene Browserquelle mit Profil „${widgetProfile}“`],
      [`${o}/widget/${w.id}/profil?name=${encodeURIComponent(widgetProfile)}`, 'Haupt-Overlay auf dieses Profil umschalten (z.B. per Streamer.bot)'],
    ];
    $('#wUrls').innerHTML = urls.map(([u, t], i) => `
      <div class="copy-row"><code id="wUrl${i}">${esc(u)}</code><button class="btn small sec" data-copy="wUrl${i}">Kopieren</button>
      <small>${esc(t)}</small></div>`).join('');
  }

  function parseJson(text, what) {
    const t = String(text || '').trim();
    if (!t) return {};
    try {
      const v = JSON.parse(t);
      if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('kein Objekt');
      return v;
    } catch (e) {
      throw new Error(`${what}: ungültiges JSON (${e.message})`);
    }
  }

  $('#wStart').onclick = async () => {
    try {
      await api('POST', '/api/widgets/start', { id: selWidget, startData: parseJson($('#wStartData').value, 'Startdaten') });
      toast('Widget live gestartet');
      await loadWidgets();
      refreshState();
    } catch (e) { fail(e); }
  };
  $('#wStop').onclick = async () => {
    try {
      await api('POST', '/api/widgets/stop', { id: selWidget });
      toast('Widget gestoppt');
      loadWidgets();
    } catch (e) { fail(e); }
  };
  function widgetPreview(muted = false) {
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w) return;
    try {
      const startData = parseJson($('#wStartData').value, 'Startdaten');
      widgetFrame().contentWindow.postMessage({
        type: 'widget-preview',
        muted,
        widget: {
          id: w.id, layer: w.layer, order: w.order, src: w.src, fadeOut: w.fadeOut, layout: widgetLayout,
          startData, settings: { ...w.settings, ...readWidgetFields() },
        },
      }, location.origin);
    } catch (e) { fail(e); }
  }
  $('#wPreview').onclick = () => widgetPreview(false);
  $('#wLayoutEdit').onclick = () => {
    widgetPreview(true);
    toast('Rahmen in der Vorschau ziehen oder an der Ecke skalieren, dann „Anzeige speichern“.');
  };
  $('#widgetLayout').addEventListener('input', (e) => {
    if (!e.target.dataset.k) return;
    setWidgetPos(readLayoutRow($('#widgetLayout .layout-row'), widgetLayout));
  });
  $('#widgetLayout').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.act === 'hcenter') setWidgetPos({ ...widgetLayout, x: 960 });
    else setWidgetPos({ ...LAYOUT_DEFAULT.widget });
  });
  $('#wStopPreview').onclick = () => visiblePreview().contentWindow.postMessage({ type: 'widget-stop' }, location.origin);
  // ---------------- Profile
  $('#wProfile').onchange = (e) => {
    if (!saveBar.confirmLeave('Profil wechseln und ungespeicherte Änderungen verwerfen?')) {
      e.target.value = widgetProfile;
      return;
    }
    widgetProfile = e.target.value;
    widgetFormFor = null;
    renderWidgetEditor();
    widgetPreview(false);
  };
  async function profileAction(body, msg) {
    if (!saveBar.confirmLeave('Vorher ungespeicherte Änderungen an diesem Profil verwerfen?')) return null;
    try {
      const r = await api('POST', '/api/widgets/profile', { id: selWidget, ...body });
      toast(msg);
      widgetFormFor = null;
      await loadWidgets();
      return r;
    } catch (e) { fail(e); return null; }
  }
  $('#wProfileNew').onclick = async () => {
    const name = prompt(`Name des neuen Profils (Kopie von „${widgetProfile}“), z.B. gross:`);
    if (!name) return;
    const before = Object.keys((widgetsList.find((x) => x.id === selWidget) || {}).profiles || {});
    const r = await profileAction({ action: 'create', name, copyFrom: widgetProfile }, 'Profil angelegt');
    if (r) { widgetProfile = Object.keys(r.widget.profiles).find((n) => !before.includes(n)) || widgetProfile; widgetFormFor = null; renderWidgetEditor(); }
  };
  $('#wProfileRename').onclick = async () => {
    const to = prompt('Neuer Name für das Profil:', widgetProfile);
    if (!to || to === widgetProfile) return;
    const before = Object.keys((widgetsList.find((x) => x.id === selWidget) || {}).profiles || {});
    const r = await profileAction({ action: 'rename', from: widgetProfile, to }, 'Profil umbenannt');
    if (r) { widgetProfile = Object.keys(r.widget.profiles).find((n) => !before.includes(n)) || widgetProfile; widgetFormFor = null; renderWidgetEditor(); }
  };
  $('#wProfileDelete').onclick = async () => {
    if (!confirm(`Profil „${widgetProfile}“ löschen? Browserquellen mit diesem Profil zeigen danach das Haupt-Profil.`)) return;
    widgetProfile = null;
    await profileAction({ action: 'delete', name: $('#wProfile').value }, 'Profil gelöscht');
  };
  $('#wProfileActivate').onclick = () => profileAction({ action: 'activate', name: widgetProfile }, `Haupt-Overlay nutzt jetzt „${widgetProfile}“`);
  $('#wSendChat').onclick = async () => {
    const samples = [
      ['Zuschauer42', 'Hallo zusammen! Kappa', ''], ['ModMaxi', 'Bitte nett bleiben im Chat', 'mod'],
      ['VipVera', 'Was für ein Play PogChamp PogChamp', 'vip'], ['SubSusi', 'Gerade resubbed, 12 Monate!', 'sub'],
      ['nightbot', '!discord → discord.gg/beispiel', ''], ['Zuschauer7', '!lurk', ''],
    ];
    const [user, text, role] = samples[Math.floor(Math.random() * samples.length)];
    try {
      const r = await api('POST', '/api/chat/test', { user, text, role, preview: true });
      widgetFrame().contentWindow.postMessage({ type: 'widget-chat', message: r.message }, location.origin);
    } catch (e) { fail(e); }
  };

  $('#wSendEvent').onclick = () => {
    try {
      const data = parseJson($('#wEvData').value, 'Daten');
      const type = $('#wEvType').value.trim() || 'test';
      visiblePreview().contentWindow.postMessage({
        type: 'widget-event',
        event: { id: 'test-' + Date.now(), at: Date.now(), kind: $('#wEvKind').value, type, data },
      }, location.origin);
      toast('Test-Ereignis an die Vorschau gesendet');
    } catch (e) { fail(e); }
  };
  // ---------------- Speichern über die Speicherleiste
  let widgetBase = null; // gespeicherter Stand im Formular
  const widgetCurrent = () => ({
    settings: readWidgetFields(), layer: $('#wLayer').value, order: parseInt($('#wOrder').value, 10) || 0,
    showInMain: $('#wShowInMain').checked, layout: { ...widgetLayout },
  });
  saveTargets.widgets = {
    empty: 'Kein Widget ausgewählt',
    active: () => !!(widgetBase && widgetsList.find((x) => x.id === selWidget)),
    scope: () => {
      const w = widgetsList.find((x) => x.id === selWidget);
      return w ? `${w.name} · Profil „${widgetProfile}“` : '';
    },
    diff() {
      const w = widgetsList.find((x) => x.id === selWidget);
      const cur = widgetCurrent();
      const fields = Object.entries(w.fields || {}).map(([k, f]) => [k, f.label]);
      return [
        ...diffBy(fields, widgetBase.settings, cur.settings),
        ...diffBy([['layer', 'Ebene'], ['order', 'Reihenfolge'], ['showInMain', 'im Haupt-Overlay']], widgetBase, cur),
        ...diffPos('Position', widgetBase.layout, cur.layout),
      ];
    },
    async save() {
      const cur = widgetCurrent();
      const settingsChanged = JSON.stringify(cur.settings) !== JSON.stringify(widgetBase.settings);
      const displayChanged = ['layer', 'order', 'showInMain', 'layout'].some((k) => JSON.stringify(cur[k]) !== JSON.stringify(widgetBase[k]));
      if (settingsChanged) await api('POST', '/api/widgets/settings', { id: selWidget, settings: cur.settings, profile: widgetProfile });
      if (displayChanged) {
        await api('POST', '/api/widgets/options', {
          id: selWidget, options: { layer: cur.layer, order: cur.order, showInMain: cur.showInMain, layout: cur.layout, profile: widgetProfile },
        });
      }
      toast('Gespeichert – gilt sofort, auch im laufenden Stream');
      widgetFormFor = null;
      await loadWidgets();
    },
    discard() {
      widgetFormFor = null;
      renderWidgetEditor();
      const w = widgetsList.find((x) => x.id === selWidget);
      if (w) {
        widgetFrame().contentWindow.postMessage({ type: 'widget-settings', id: w.id, settings: widgetBase.settings }, location.origin);
        widgetFrame().contentWindow.postMessage({ type: 'widget-layout', id: w.id, layout: widgetBase.layout }, location.origin);
      }
    },
  };
  $('#wDelete').onclick = async () => {
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w || !confirm(`Widget „${w.name}“ inkl. aller Dateien und gespeicherter Daten löschen?`)) return;
    try {
      await api('POST', '/api/widgets/delete', { id: w.id });
      toast('Widget gelöscht');
      selWidget = null;
      loadWidgets();
    } catch (e) { fail(e); }
  };

  async function uploadWidgetZip(file, overwrite = false) {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) return toast('Bitte eine ZIP-Datei wählen', 'err');
    try {
      const r = await fetch(`/api/widgets/upload${overwrite ? '?overwrite=1' : ''}`, {
        method: 'PUT', headers: { 'X-Admin': '1', 'Content-Type': 'application/zip' }, body: file,
      });
      const d = await r.json();
      if (r.status === 409 && d.exists) {
        if (confirm(`Widget „${d.id}“ existiert bereits. Ersetzen? (Einstellungen und gespeicherte Daten bleiben erhalten)`)) return uploadWidgetZip(file, true);
        return;
      }
      if (!d.ok) throw new Error(d.error || 'Upload fehlgeschlagen');
      toast(`Widget „${d.widget.name}“ installiert`);
      selWidget = d.widget.id;
      widgetFormFor = null;
      loadWidgets();
    } catch (e) { fail(e); }
  }
  $('#widgetZipInput').addEventListener('change', (e) => {
    uploadWidgetZip(e.target.files[0]);
    e.target.value = '';
  });
  const wdz = $('#widgetDrop');
  ['dragenter', 'dragover'].forEach((ev) => wdz.addEventListener(ev, (e) => { e.preventDefault(); wdz.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => wdz.addEventListener(ev, (e) => { e.preventDefault(); wdz.classList.remove('over'); }));
  wdz.addEventListener('drop', (e) => uploadWidgetZip(e.dataTransfer.files[0]));

  // ================================================================ Stream-Protokoll
  let lastSessionJson = '';
  async function loadSession() {
    let s;
    try { s = await api('GET', '/api/session'); } catch { return; }
    const json = JSON.stringify(s);
    if (json === lastSessionJson) return;
    lastSessionJson = json;
    $('#sessionSince').textContent = `seit ${new Date(s.startedAt).toLocaleString('de-DE')} · ${s.total} Einträge`;
    $('#sessionTypes').innerHTML = Object.entries(s.types).sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `<span class="chip">${esc(k)}: ${n}</span>`).join('') || '<span class="hint">Noch keine Einträge.</span>';
    $('#sessionTable').innerHTML = s.last.map((e) => `
      <tr><td>${fmtTime(e.at)}</td><td><span class="src-tag">${esc(e.kind)}</span></td><td><b>${esc(e.type)}</b></td>
      <td><details class="vars-detail"><summary>${Object.keys(e.data || {}).length} Werte${e.data && e.data.user ? ` · ${esc(e.data.user)}` : ''}</summary><pre>${esc(JSON.stringify(e.data, null, 1))}</pre></details></td></tr>`).join('');
  }
  $('#sessionResetBtn').onclick = async () => {
    if (!confirm('Stream-Protokoll leeren? (z.B. für einen neuen Stream)')) return;
    try {
      const r = await api('POST', '/api/session/reset');
      toast(`${r.removed} Einträge entfernt`);
      loadSession();
    } catch (e) { fail(e); }
  };

  // ================================================================ Aussehen
  let cssLoaded = false;
  let cssBase = null;
  async function loadCss(force = false) {
    if (cssLoaded && !force) return;
    try {
      $('#cssEditor').value = (await api('GET', '/api/css')).css;
      cssBase = $('#cssEditor').value;
      cssLoaded = true;
      saveBar.refresh();
    } catch (e) { fail(e); }
  }
  async function saveCss() {
    const css = $('#cssEditor').value;
    await api('PUT', '/api/css', css, { raw: true });
    cssBase = css;
    $$('.preview-frame').forEach((f) => f.contentWindow.postMessage({ type: 'css' }, location.origin));
    toast('Gespeichert – OBS-Overlays laden das CSS automatisch neu');
  }
  saveTargets.style = {
    empty: 'Lädt …',
    active: () => cssBase !== null,
    scope: () => 'custom.css',
    diff() {
      const a = cssBase.split('\n');
      const b = $('#cssEditor').value.split('\n');
      if (cssBase === $('#cssEditor').value) return [];
      let n = 0;
      for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) n++;
      return [{ label: 'custom.css', to: `${n} Zeile${n === 1 ? '' : 'n'} geändert` }];
    },
    save: saveCss,
    discard() { $('#cssEditor').value = cssBase; },
  };
  $('#cssEditor').addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.target;
      const s = ta.selectionStart;
      ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd);
      ta.selectionStart = ta.selectionEnd = s + 2;
    }
  });
  $('#cssSampleBtn').onclick = async () => {
    const a = alerts.find((x) => x.media.length) || alerts[0];
    const def = a ? { ...a } : { text: 'Danke für den Follow, **TestUser**!', media: mediaFiles.filter((f) => f.kind === 'video').slice(0, 1).map((f) => f.name) };
    const vars = a ? { ...(a.lastVars || {}), ...(a.testVars || {}) } : {};
    try {
      const r = await api('POST', '/api/alerts/render', { alert: def, vars });
      previewPlay(r.alert);
    } catch (e) { fail(e); }
  };

  // ================================================================ Einrichtung
  function fillSetup() {
    const o = location.origin;
    $('#overlayUrl').textContent = `${o}/overlay`;
    $('#alertUrl').textContent = `${o}/alert`;
    $('#getExample').textContent = `${o}/alert?alert=follow&user=%user%`;
    $('#skipUrl').textContent = `${o}/skip`;
    $('#clearUrl').textContent = `${o}/clear`;
    $('#sessionResetUrl').textContent = `${o}/session/reset`;
  }


  // ================================================================ Chat (Streamer.bot)
  let chatState = null;
  let chatFormFilled = false;
  const CHAT_STATE = { aus: 'aus', verbinde: 'verbinde …', verbunden: 'verbunden', getrennt: 'getrennt', fehler: 'Fehler' };
  async function loadChat() {
    try {
      chatState = await api('GET', '/api/chat');
    } catch (e) { return fail(e); }
    renderChat();
  }
  function renderChat() {
    const c = chatState;
    if (!c) return;
    const s = c.settings;
    const st = c.status;
    if (!chatFormFilled) {
      chatFormFilled = true;
      $('#chatEnabled').checked = !!s.enabled;
      $('#chatHost').value = s.host || '';
      $('#chatPort').value = s.port || 8080;
      $('#chatPassword').value = '';
      $('#chatPassword').placeholder = s.hasPassword ? '(gespeichert – leer lassen = unverändert)' : 'kein Passwort';
      $('#chatTwitchId').value = s.twitchUserId || '';
      $('#chat7tv').checked = s.emotes7tv !== false;
      $('#chatBttv').checked = s.emotesBttv !== false;
      $('#chatFfz').checked = s.emotesFfz !== false;
      chatBase = chatForm();
    }
    $('#chatStatus').textContent = CHAT_STATE[st.state] || st.state;
    $('#chatStatus').className = 'status ' + (st.state === 'verbunden' ? 'gespielt' : st.state === 'verbinde' ? 'wartet' : 'entfernt');
    const info = [];
    if (st.error) info.push(st.error);
    if (st.sb) info.push(`Streamer.bot ${st.sb.version || ''}${st.sb.name ? ` („${st.sb.name}“)` : ''}`);
    if (st.broadcaster) info.push(`Kanal: ${st.broadcaster.name || ''}${st.broadcaster.id ? ` (ID ${st.broadcaster.id})` : ''}`);
    if (st.subscribed && st.subscribed.length) info.push(`abonniert: ${st.subscribed.map((x) => x.replace('Twitch.', '')).join(', ')}`);
    if (st.lastMessageAt) info.push(`letzte Nachricht ${fmtAgo(st.lastMessageAt)} · ${st.messages} seit Start`);
    $('#chatStatusText').textContent = info.join(' · ') || 'Nicht verbunden.';
    const e = c.emotes || {};
    const errs = Object.entries(e.errors || {}).map(([k, v]) => `${k}: ${v}`);
    $('#chatEmoteInfo').textContent = e.loadedAt
      ? `Geladen ${fmtAgo(e.loadedAt)}: 7TV ${e.counts['7tv'] || 0}, BTTV ${e.counts.bttv || 0}, FFZ ${e.counts.ffz || 0}${e.channelId ? '' : ' (nur globale – Kanal-ID noch unbekannt)'}${errs.length ? ' · Fehler: ' + errs.join(', ') : ''}`
      : 'Noch nicht geladen (passiert nach dem Verbinden).';
    const o = location.origin;
    $('#chatViewUrl').textContent = `${o}/widget/chat/view?profil=standard`;
    $('#chatGifUrl').textContent = `${o}/widget/chat-gifs/view`;
    $('#chatRaw').innerHTML = (c.raw || []).length
      ? c.raw.map((r) => `<details><summary>${esc(fmtTime(r.at))} · <code>${esc(r.type)}</code></summary><pre class="mono code-block">${esc(prettyJson(r.json))}</pre></details>`).join('')
      : '<p class="hint">Noch keine Ereignisse empfangen.</p>';
  }
  function prettyJson(t) {
    try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return t; }
  }
  const chatForm = () => ({
    enabled: $('#chatEnabled').checked, host: $('#chatHost').value.trim(), port: parseInt($('#chatPort').value, 10) || 8080,
    twitchUserId: $('#chatTwitchId').value.trim(), emotes7tv: $('#chat7tv').checked, emotesBttv: $('#chatBttv').checked, emotesFfz: $('#chatFfz').checked,
  });
  let chatBase = null;
  saveTargets.chat = {
    empty: 'Lädt …',
    active: () => !!chatBase,
    scope: () => 'Verbindung zu Streamer.bot',
    diff() {
      const cur = chatForm();
      const out = diffBy([['enabled', 'Chat aus Streamer.bot holen'], ['host', 'Adresse'], ['port', 'Port'], ['twitchUserId', 'Twitch-Kanal-ID'],
        ['emotes7tv', '7TV'], ['emotesBttv', 'BTTV'], ['emotesFfz', 'FFZ']], chatBase, cur);
      if ($('#chatPassword').value) out.push({ label: 'Passwort', to: 'wird neu gesetzt' });
      return out;
    },
    async save() {
      const body = chatForm();
      if ($('#chatPassword').value) body.password = $('#chatPassword').value;
      chatState = await api('POST', '/api/chat/settings', body);
      chatFormFilled = false;
      toast(body.enabled ? 'Gespeichert – verbinde mit Streamer.bot …' : 'Gespeichert – Chat aus');
      renderChat();
      setTimeout(loadChat, 1500);
    },
    discard() {
      chatFormFilled = false;
      renderChat();
    },
  };
  $('#chatEmoteReload').onclick = async () => {
    try {
      chatState = await api('POST', '/api/chat/emotes/reload');
      renderChat();
      toast('Emotes neu geladen');
    } catch (e) { fail(e); }
  };
  $('#chatTestSend').onclick = async () => {
    try {
      await api('POST', '/api/chat/test', {
        user: $('#chatTestUser').value, text: $('#chatTestText').value, role: $('#chatTestRole').value, gif: $('#chatTestGif').value.trim(),
      });
      toast('Testnachricht gesendet');
    } catch (e) { fail(e); }
  };
  $('#chatClear').onclick = async () => {
    await api('POST', '/api/chat/clear').catch(fail);
    toast('Chat geleert');
  };
  $('#chatRawRefresh').onclick = loadChat;

  // ================================================================ KI-Zugriff (MCP)
  let mcpState = null;
  let mcpTokenVisible = false;
  const LEVEL_DESC = {
    off: 'Die Schnittstelle ist abgeschaltet.',
    read: 'Alerts, Medien, Widgets, Aussehen, Verlauf und Stream-Protokoll lesen.',
    create: 'Zusätzlich Neues anlegen: Alerts, HTML-Dateien, Uploads, Widgets. Bestehendes bleibt unangetastet.',
    edit: 'Zusätzlich Bestehendes ändern (Alerts, Dateien, Widgets, Einstellungen, Position, CSS) – ohne Löschen.',
    full: 'Zusätzlich löschen (Alerts, Dateien, Widgets).',
  };
  async function loadMcp() {
    try {
      mcpState = await api('GET', '/api/mcp');
    } catch (e) { return fail(e); }
    renderMcp();
  }
  let mcpDraft = null; // gewählte, noch nicht gespeicherte Stufe/Live
  function renderMcp() {
    const s = mcpState;
    if (!s) return;
    if (!mcpDraft) mcpDraft = { level: s.level, live: !!s.live };
    const d = mcpDraft;
    $('#mcpLevels').innerHTML = s.levels.map((l) => `
      <label class="mcp-level ${l.value === d.level ? 'active' : ''}">
        <input type="radio" name="mcpLevel" value="${l.value}" ${l.value === d.level ? 'checked' : ''}>
        <span><b>${esc(l.label)}</b><small>${esc(LEVEL_DESC[l.value] || '')}</small></span>
      </label>`).join('');
    $('#mcpLive').checked = !!d.live;
    $('#mcpLive').disabled = d.level === 'off';
    const label = (s.levels.find((l) => l.value === s.level) || {}).label;
    $('#mcpStatus').textContent = s.level === 'off' ? 'aus' : `aktiv: ${label}${s.live ? ' + Live' : ''}`;
    $('#mcpStatus').className = 'status ' + (s.level === 'off' ? 'entfernt' : 'gespielt');
    const url = `${location.origin}/mcp`;
    $('#mcpUrl').textContent = url;
    $('#mcpToken').textContent = s.token;
    $('#mcpTokenShown').textContent = mcpTokenVisible ? s.token : s.token.slice(0, 8) + '…' + '•'.repeat(12);
    $('#mcpTokenToggle').textContent = mcpTokenVisible ? '🙈 Verbergen' : '👁 Anzeigen';
    $('#mcpClaudeCode').textContent = `claude mcp add --transport http --scope user alert-server ${url} --header "Authorization: Bearer ${s.token}"`;
    $('#mcpDesktopJson').textContent = JSON.stringify({
      mcpServers: {
        'alert-server': {
          command: 'node',
          args: ['C:\\Tools\\alert-server-mcp-bridge.js'],
          env: { ALERT_SERVER_URL: url, ALERT_SERVER_TOKEN: s.token },
        },
      },
    }, null, 2);
    $('#mcpGenericJson').textContent = JSON.stringify({
      mcpServers: { 'alert-server': { type: 'http', url, headers: { Authorization: `Bearer ${s.token}` } } },
    }, null, 2);
    // Werkzeuge nach Stufe
    const rank = (l) => s.levels.findIndex((x) => x.value === l);
    const groups = [['read', 'Lesen'], ['create', 'Anlegen'], ['edit', 'Bearbeiten'], ['full', 'Löschen'], ['live', 'Live-Aktionen']];
    $('#mcpTools').innerHTML = groups.map(([g, title]) => {
      const tools = s.tools.filter((t) => (g === 'live' ? t.live : !t.live && t.level === g));
      const on = g === 'live' ? d.live && d.level !== 'off' : rank(d.level) >= rank(g);
      return `<div class="mcp-group ${on ? 'on' : 'off'}"><h4>${on ? '✅' : '⛔'} ${title}</h4>
        <ul>${tools.map((t) => `<li title="${esc(t.name)}">${esc(t.title)}</li>`).join('')}</ul></div>`;
    }).join('');
    // Sicherungen
    $('#mcpBackupsEmpty').hidden = s.backups.length > 0;
    $('#mcpBackups').innerHTML = s.backups.map((b) => `
      <tr data-id="${esc(b.id)}">
        <td>${esc(new Date(b.at).toLocaleString('de-DE'))}</td>
        <td>${esc(b.summary)}${b.items.some((i) => i.skipped) ? ' <span class="warn-icon" title="Große Datei nicht mitgesichert">⚠️</span>' : ''}</td>
        <td class="actions"><button class="btn small sec" data-act="restore">Wiederherstellen</button></td>
      </tr>`).join('');
    // Protokoll
    $('#mcpLogEmpty').hidden = s.activity.length > 0;
    $('#mcpLog').innerHTML = s.activity.map((a) => `
      <tr>
        <td>${esc(fmtTime(a.at))}</td>
        <td>${a.ok ? '✅' : '⛔'} <code>${esc(a.tool)}</code></td>
        <td><small>${esc(a.error || Object.entries(a.args || {}).map(([k, v]) => `${k}: ${v}`).join(' · '))}</small></td>
      </tr>`).join('');
  }
  $('#mcpLevels').addEventListener('change', (e) => {
    if (e.target.name !== 'mcpLevel') return;
    mcpDraft.level = e.target.value;
    renderMcp();
  });
  $('#mcpLive').addEventListener('change', (e) => {
    mcpDraft.live = e.target.checked;
    renderMcp();
  });
  const levelLabel = (v) => ((mcpState.levels.find((l) => l.value === v) || {}).label || v);
  saveTargets.mcp = {
    empty: 'Lädt …',
    active: () => !!(mcpState && mcpDraft),
    scope: () => 'KI-Zugriff',
    diff() {
      const out = [];
      if (mcpDraft.level !== mcpState.level) out.push({ label: 'Stufe', from: levelLabel(mcpState.level), to: levelLabel(mcpDraft.level) });
      if (!!mcpDraft.live !== !!mcpState.live) out.push({ label: 'Live-Aktionen', from: !!mcpState.live, to: !!mcpDraft.live });
      return out;
    },
    async save() {
      mcpState = await api('POST', '/api/mcp/settings', { level: mcpDraft.level, live: mcpDraft.live });
      mcpDraft = null;
      toast(mcpState.level === 'off' ? 'KI-Zugriff ausgeschaltet' : 'KI-Zugriff gespeichert');
      renderMcp();
    },
    discard() {
      mcpDraft = null;
      renderMcp();
    },
  };
  $('#mcpTokenToggle').onclick = () => { mcpTokenVisible = !mcpTokenVisible; renderMcp(); };
  $('#mcpTokenNew').onclick = async () => {
    if (!confirm('Neuen Zugangsschlüssel erzeugen? Alle verbundenen KI-Programme müssen danach neu eingerichtet werden.')) return;
    try {
      mcpState = await api('POST', '/api/mcp/token');
      mcpTokenVisible = true;
      toast('Neuer Zugangsschlüssel erzeugt');
      renderMcp();
    } catch (e) { fail(e); }
  };
  $('#mcpClearLog').onclick = async () => {
    await api('POST', '/api/mcp/activity/clear').catch(fail);
    loadMcp();
  };
  $('#mcpBackups').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=restore]');
    if (!b) return;
    const id = b.closest('tr').dataset.id;
    const item = mcpState.backups.find((x) => x.id === id);
    if (!confirm(`Stand VOR dieser Änderung wiederherstellen?\n\n${item ? item.summary : id}`)) return;
    try {
      const r = await api('POST', '/api/mcp/restore', { id });
      toast(r.skipped && r.skipped.length ? `Wiederhergestellt – nicht gesichert (zu groß): ${r.skipped.join(', ')}` : 'Wiederhergestellt');
      await Promise.all([loadMcp(), loadAlerts(), loadMedia()]);
    } catch (err) { fail(err); }
  });

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]');
    if (!b) return;
    const text = $('#' + b.dataset.copy).textContent;
    try {
      await navigator.clipboard.writeText(text);
      toast('Kopiert');
    } catch {
      prompt('Kopieren:', text);
    }
  });

  // ================================================================ Start
  (async () => {
    try {
      info = await api('GET', '/api/info');
      $('#version').textContent = 'v' + info.version;
    } catch (e) { fail(e); }
    fillSetup();
    await Promise.all([loadAlerts().catch(fail), loadMedia().catch(fail)]);
    await refreshState();
    setInterval(refreshState, 2000);
    setInterval(() => loadAlerts().catch(() => {}), 10000);
    showTab(location.hash.slice(1));
  })();
})();
