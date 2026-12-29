(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  // ?ack=0          -> reine Vorschau (meldet nicht "fertig", steuert die Warteschlange nicht)
  // ?local=1        -> keine Server-Verbindung, alles per postMessage (Vorschau in der Verwaltung)
  // /overlay        -> Overlay "standard";  /overlay/<name> -> Overlay <name> (Zusammenstellung aus Widgets)
  // ?widget=<id>    -> nur dieses eine Widget mit seinen Standard-Einstellungen (Einzelansicht), keine Alerts
  // ?layers=a,b     -> nur bestimmte Ebenen: background, persistent, alerts (Standard: alle)
  // ?debug          -> Statuszeile unten links
  // ?view=1         -> Alert-Ebene einer Webansicht: Alerts immer an, ?nur=a,b bzw. ?ohne=a,b filtern, ?ton=0 stumm
  const LOCAL = params.has('local');
  const ONLY = params.get('widget');
  const OVERLAY = ONLY ? null : decodeURIComponent((location.pathname.match(/^\/overlay\/([^/]+)/) || [])[1] || '') || 'standard';
  const LAYERS = (params.get('layers') || 'background,persistent,alerts').split(',').map((s) => s.trim());
  const SHOW_ALERTS = !ONLY && LAYERS.includes('alerts');
  const ACK = !LOCAL && SHOW_ALERTS && params.get('ack') !== '0';
  const DEBUG = params.has('debug');
  const VIEWMODE = params.has('view');
  const listParam = (k) => (params.get(k) === null ? null : new Set(params.get(k).split(',').map((x) => x.trim()).filter(Boolean)));
  const NUR = listParam('nur');
  const OHNE = listParam('ohne');
  const MUTE = params.get('ton') === '0';
  const alertAllowed = (name) => (NUR ? NUR.has(name || '') : OHNE ? !OHNE.has(name || '') : true);
  // Alert-Ziele: zeigt diese Seite einen Alert mit den Zielen t? (Webansicht: ?ziele=…, sonst Einstellung des Overlays)
  const ZIELE = params.get('ziele') === null ? null : (params.get('ziele') === 'alle' ? 'alle' : params.get('ziele').split(',').filter(Boolean));
  function targetShown(t) {
    const at = t === undefined ? ['standard'] : t;
    let dt = ZIELE;
    if (dt === null) {
      if (VIEWMODE) return true; // Auswahl nach Namen (nur=…) oder ältere Webansicht
      const def = overlayDefs[OVERLAY];
      dt = def ? (def.alertTargets !== undefined ? def.alertTargets : (def.alerts !== false ? ['standard'] : [])) : ['standard'];
    }
    if ((Array.isArray(dt) && !dt.length) || (Array.isArray(at) && !at.length)) return false;
    if (at === 'alle' || dt === 'alle') return true;
    return at.some((x) => dt.includes(x));
  }
  const LOAD_TIMEOUT_MS = 10000;

  const box = document.getElementById('alert');
  const mediaBox = document.getElementById('media');
  const textBox = document.getElementById('text');
  const mediaPos = document.getElementById('media-pos');
  const textPos = document.getElementById('text-pos');
  // Zusätzlicher Sound eines Alerts (läuft parallel zum Medium, unsichtbar, nicht Teil der Medium-Box)
  const soundBox = document.createElement('div');
  soundBox.hidden = true;
  box.appendChild(soundBox);
  const dbg = document.getElementById('debug');
  if (DEBUG) document.body.classList.add('debug');
  // Alerts: Overlay-Einstellung "alerts" (kommt per Server); Änderung -> Seite lädt neu (Server entscheidet bei der Verbindung)
  let alertsOn = SHOW_ALERTS;
  let alertsFlag = null;
  const setAlertsVisible = (on) => {
    alertsOn = SHOW_ALERTS && on;
    document.getElementById('layer-alerts').hidden = !alertsOn;
  };
  setAlertsVisible(true);

  const fadeMs = () => {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--alert-fade').trim();
    const n = parseFloat(v);
    if (!Number.isFinite(n)) return 400;
    return v.endsWith('ms') ? n : n * 1000;
  };
  const status = (msg) => {
    if (DEBUG) dbg.textContent = msg;
    console.log('[alerts]', msg);
  };
  const escapeHtml = (s) =>
    s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // **Text** = hervorgehoben, \* = echtes Sternchen, Zeilenumbrüche bleiben erhalten
  const renderText = (t) =>
    escapeHtml(t)
      .replace(/\\\*/g, '\u0001')
      .replace(/\\n/g, '\n')
      .replace(/\*\*(.+?)\*\*/gs, '<span class="hl">$1</span>')
      .replace(/\u0001/g, '*')
      .replace(/\n/g, '<br>');

  // ================================================================ Position (Leinwand, Standard 1920x1080)
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  // Leinwand dieses Overlays und der Alerts (aus den Overlay-Daten; in der Vorschau von der Verwaltung)
  let canvas = { w: 1920, h: 1080 };
  let alertCanvas = { w: 1920, h: 1080 };
  let localCanvas = null; // Vorschau: von der Verwaltung gesetzt
  const pctX = (v) => `${((v / canvas.w) * 100).toFixed(4)}vw`;
  const pctY = (v) => `${((v / canvas.h) * 100).toFixed(4)}vh`;
  /** Alerts: Leinwand der Alerts mittig in 1:1, bei Bedarf verkleinert (nie vergrößert) */
  function applyAlertStage() {
    const st = document.getElementById('stage');
    const fit = Math.min(1, canvas.w / alertCanvas.w, canvas.h / alertCanvas.h);
    st.style.setProperty('--cw', alertCanvas.w);
    st.style.setProperty('--ch', alertCanvas.h);
    if (alertCanvas.w === canvas.w && alertCanvas.h === canvas.h) {
      st.style.cssText = `--cw:${alertCanvas.w};--ch:${alertCanvas.h}`;
      return;
    }
    st.style.inset = 'auto';
    st.style.width = pctX(alertCanvas.w);
    st.style.height = pctY(alertCanvas.h);
    st.style.left = pctX((canvas.w - alertCanvas.w) / 2);
    st.style.top = pctY((canvas.h - alertCanvas.h) / 2);
    st.style.transform = fit < 1 ? `scale(${fit})` : '';
    st.style.transformOrigin = '50% 50%';
  }
  function setCanvas(c, ac) {
    const nc = c && c.w && c.h ? { w: Number(c.w), h: Number(c.h) } : canvas;
    const na = ac && ac.w && ac.h ? { w: Number(ac.w), h: Number(ac.h) } : alertCanvas;
    if (nc.w === canvas.w && nc.h === canvas.h && na.w === alertCanvas.w && na.h === alertCanvas.h) return;
    canvas = nc;
    alertCanvas = na;
    applyAlertStage();
    // eingebettet (Webansicht): Größe der Leinwand an die Seite drumherum
    if (window.parent !== window) { try { window.parent.postMessage({ type: 'overlay-canvas', canvas }, location.origin); } catch (_) { /* egal */ } }
    mounted.forEach((m) => placeFrame(m.frame, m.item.layout, m.w.canvas));
    mediaMounted.forEach((m) => placeMedia(m));
  }
  function setPos(el, p) {
    if (!p) {
      ['--x', '--y', '--s'].forEach((k) => el.style.removeProperty(k));
      return;
    }
    el.style.setProperty('--x', num(p.x, 960));
    el.style.setProperty('--y', num(p.y, 540));
    el.style.setProperty('--s', num(p.scale, 100) / 100);
    // Text: feste Breite (Höhe ergibt sich) bzw. Feld mit Breite und Höhe – dann passt sich die Schrift an
    if (el === textPos) {
      el.style.width = p.w ? `${((p.w / alertCanvas.w) * 100).toFixed(4)}%` : '';
      el.style.height = p.w && p.h ? `${((p.h / alertCanvas.h) * 100).toFixed(4)}%` : '';
      el.classList.toggle('fit', !!(p.w && p.h));
      fitText();
    }
  }
  /**
   * Textfeld mit fester Größe: größte Schrift bis zur Maximalgröße (Alert bzw. Aussehen), bei der der Text
   * (Umbruch an Wortgrenzen) in Breite und Höhe passt – keine Untergrenze
   */
  let fitMax = null; // max. Schriftgröße des laufenden Alerts (px) oder null = wie Aussehen
  function fitText() {
    const tb = document.getElementById('text');
    if (!tb) return;
    tb.style.fontSize = '';
    if (!textPos.classList.contains('fit') || !tb.textContent.trim()) return;
    const run = () => {
      tb.style.fontSize = '';
      const base = parseFloat(getComputedStyle(tb).fontSize) || 56;
      const max = fitMax || base;
      const fits = (px) => { tb.style.fontSize = `${px}px`; return tb.scrollHeight <= textPos.clientHeight + 1 && tb.scrollWidth <= textPos.clientWidth + 1; };
      if (fits(max)) return;
      let lo = 0;
      let hi = max;
      for (let i = 0; i < 18 && hi - lo > 0.25; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
      tb.style.fontSize = `${Math.max(lo, 0.5).toFixed(2)}px`;
    };
    run();
    if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(run);
  }
  window.addEventListener('resize', () => fitText());
  function applyAlertLayout(layout) {
    setPos(mediaPos, layout && layout.media);
    setPos(textPos, layout && layout.text);
  }
  /**
   * Widget-Rahmen: so groß wie die Leinwand des Widgets (Standard = zentrale Leinwand), Mittelpunkt bei layout.x/y
   * auf der Leinwand des Overlays, Zoom = layout.scale
   */
  function placeFrame(frame, l, wc) {
    const c = wc && wc.w ? wc : canvas;
    const x = num(l && l.x, c.w / 2), y = num(l && l.y, c.h / 2), s = num(l && l.scale, 100) / 100;
    frame.style.inset = 'auto';
    frame.style.width = pctX(c.w);
    frame.style.height = pctY(c.h);
    frame.style.left = pctX(x - c.w / 2);
    frame.style.top = pctY(y - c.h / 2);
    frame.style.transform = s === 1 ? '' : `scale(${s})`;
  }

  function reloadCss() {
    const link = document.querySelector('link[href^="/custom.css"]');
    if (link) link.href = '/custom.css?t=' + Date.now();
  }

  // ================================================================ Widgets
  const mounted = new Map(); // id -> { w, frame, preview }

  // ================================================================ Vorschau-Steuerung (nur ?local=1)
  // Pause/Weiter und Ton aus/an für alles in der Vorschau: Alert-Medium, HTML-Alert und Widgets (gleiche Herkunft)
  const pv = { muted: false, paused: false, pausedMedia: [], pausedAnims: [] };
  function frameDocs() {
    const list = [];
    const add = (f) => { try { if (f && f.contentDocument) list.push(f.contentDocument); } catch (_) { /* fremd */ } };
    if (current) add(current.frame);
    mounted.forEach((m) => add(m.frame));
    return list;
  }
  function allMedia() {
    const els = [...mediaBox.querySelectorAll('video,audio'), ...soundBox.querySelectorAll('audio')];
    if (typeof mediaMounted !== 'undefined') mediaMounted.forEach((m) => { if (m.el.tagName !== 'IMG') els.push(m.el); });
    frameDocs().forEach((d) => els.push(...d.querySelectorAll('video,audio')));
    return els;
  }
  function allAnims() {
    const list = [];
    frameDocs().forEach((d) => { try { list.push(...d.getAnimations()); } catch (_) { /* alt */ } });
    return list;
  }
  /** Pause/Ton an das SDK im Rahmen melden (hält auch JS-Animationen, new Audio() und Web Audio an) */
  function sendPv(frame) {
    if (!LOCAL || !frame) return;
    try { frame.contentWindow.postMessage({ __alertServer: true, type: 'preview', paused: pv.paused, muted: pv.muted }, location.origin); } catch (_) { /* egal */ }
  }
  function sendPvAll() {
    if (current && current.frame) sendPv(current.frame);
    mounted.forEach((m) => sendPv(m.frame));
  }
  function previewState() {
    if (!LOCAL || window.parent === window) return;
    window.parent.postMessage({ __previewState: true, paused: pv.paused, muted: pv.muted, active: !!current || mounted.size > 0 || (typeof mediaMounted !== 'undefined' && mediaMounted.size > 0) }, location.origin);
  }
  function setMuted(m) {
    pv.muted = !!m;
    allMedia().forEach((el) => { el.muted = pv.muted || el.dataset.silent === '1'; });
    sendPvAll();
    previewState();
  }
  function pausePreview() {
    if (pv.paused) return;
    pv.paused = true;
    pv.pausedMedia = allMedia().filter((el) => !el.paused);
    pv.pausedMedia.forEach((el) => el.pause());
    pv.pausedAnims = allAnims().filter((a) => a.playState === 'running');
    pv.pausedAnims.forEach((a) => a.pause());
    sendPvAll();
    status('Vorschau pausiert');
    previewState();
  }
  function resumePreview() {
    if (!pv.paused) return;
    pv.paused = false;
    pv.pausedMedia.forEach((el) => el.play().catch(() => {}));
    pv.pausedAnims.forEach((a) => { try { a.play(); } catch (_) { /* beendet */ } });
    pv.pausedMedia = [];
    pv.pausedAnims = [];
    sendPvAll();
    status('Vorschau läuft');
    previewState();
  }
  function resetPreview(muted) {
    pv.paused = false;
    pv.pausedMedia = [];
    pv.pausedAnims = [];
    pv.muted = !!muted;
    sendPvAll();
  }
  /** Medien in einem Rahmen (HTML-Alert, Widget) folgen Ton- und Pause-Status der Vorschau */
  function watchDoc(doc) {
    if (!LOCAL || !doc) return;
    doc.addEventListener('play', (e) => {
      const el = e.target;
      if (!el || !el.tagName || !/^(VIDEO|AUDIO)$/.test(el.tagName)) return;
      el.muted = pv.muted || el.dataset.silent === '1';
      if (pv.paused) {
        el.pause();
        if (!pv.pausedMedia.includes(el)) pv.pausedMedia.push(el);
      }
    }, true);
    doc.querySelectorAll('video,audio').forEach((el) => { el.muted = pv.muted || el.dataset.silent === '1'; });
  }
  const msg = (frame, data) => {
    try { frame.contentWindow.postMessage({ __alertServer: true, ...data }, location.origin); } catch (_) { /* egal */ }
  };
  const broadcastToWidgets = (data) => mounted.forEach((m) => msg(m.frame, data));

  // Widgets (Metadaten, Status läuft/gestoppt) und Overlay-Definitionen vom Server
  let widgetsMeta = {};
  let overlayDefs = {};

  /**
   * Instanz einbinden. key = Instanz-ID im Overlay (oder Widget-ID in der Einzelansicht/Vorschau),
   * w = Widget (src, runId, fadeOut, startData), item = Instanz (settings, layout, layer, order)
   */
  function mountWidget(key, w, item, preview = false) {
    const layer = document.getElementById(`layer-${item.layer === 'persistent' ? 'persistent' : 'background'}`);
    const frame = document.createElement('iframe');
    frame.className = 'widget-frame';
    frame.dataset.widget = w.id;
    frame.dataset.key = key;
    frame.allow = 'autoplay';
    frame.style.zIndex = String(500 + (item.order || 0));
    placeFrame(frame, item.layout, w.canvas);
    frame.src = w.src + (w.src.includes('?') ? '&' : '?') + (preview ? 'preview=1' : `run=${w.runId}`) + (LOCAL ? '&pv=1' : '');
    if (LOCAL) frame.addEventListener('load', () => { try { watchDoc(frame.contentDocument); } catch (_) { /* fremd */ } sendPv(frame); previewState(); });
    layer.appendChild(frame);
    mounted.set(key, { key, w, item: { ...item }, frame, preview });
    status(`Widget ${w.id} (${key}) eingebunden`);
  }

  function unmountWidget(key) {
    const m = mounted.get(key);
    if (!m) return;
    mounted.delete(key);
    msg(m.frame, { type: 'stop' });
    setTimeout(() => { m.frame.remove(); previewState(); }, Math.max(0, (m.w.fadeOut ?? 0.5) * 1000));
    status(`Widget ${m.w.id} (${key}) entfernt`);
  }

  /** Instanz anpassen, ohne sie neu zu laden (Einstellungen, Position, Reihenfolge) */
  function updateMounted(m, item) {
    if (JSON.stringify(item.settings) !== JSON.stringify(m.item.settings)) msg(m.frame, { type: 'settings', settings: item.settings });
    m.frame.style.zIndex = String(500 + (item.order || 0));
    placeFrame(m.frame, item.layout, m.w.canvas);
    m.item = { ...item };
  }

  /** Was dieses Overlay zeigen soll: laufende Widgets seiner Instanzen (bzw. das eine Widget der Einzelansicht) */
  function desired() {
    const out = [];
    if (ONLY) {
      const w = widgetsMeta[ONLY];
      if (w && w.running) out.push({ key: `w-${w.id}`, w, item: { settings: w.settings, layout: w.layout, layer: w.layer, order: w.order } });
      return out;
    }
    const def = overlayDefs[OVERLAY];
    for (const it of (def && def.items) || []) {
      const w = widgetsMeta[it.widget];
      // Einstellungen: vom Widget geerbt, einzelne Felder überschrieben (Widget-Änderungen wirken sofort)
      if (w && w.running && LAYERS.includes(it.layer)) out.push({ key: it.iid, w, item: { ...it, settings: { ...(w.settings || {}), ...(it.overrides || {}) } } });
    }
    return out;
  }

  function syncWidgets() {
    const want = desired();
    for (const [key, m] of mounted) {
      if (m.preview) continue;
      const d = want.find((x) => x.key === key);
      if (!d || d.w.runId !== m.w.runId || d.item.layer !== m.item.layer || d.w.src !== m.w.src) unmountWidget(key);
      else {
        m.w = d.w;
        updateMounted(m, d.item);
      }
    }
    for (const d of want) if (!mounted.has(d.key)) mountWidget(d.key, d.w, d.item);
  }

  function applyOverlays(all) {
    overlayDefs = all || {};
    if (!localCanvas) {
      const def0 = overlayDefs[OVERLAY];
      if (ONLY && widgetsMeta[ONLY]) setCanvas(widgetsMeta[ONLY].canvas, (def0 && def0.alertCanvas) || null);
      else if (def0) setCanvas(def0.canvas, def0.alertCanvas);
    }
    if (!ONLY && !VIEWMODE) {
      const def = overlayDefs[OVERLAY];
      if (!def) status(`Overlay „${OVERLAY}“ gibt es (noch) nicht – in der Verwaltung unter „Overlays“ anlegen`);
      const flag = def ? def.alerts !== false : true;
      if (alertsFlag !== null && flag !== alertsFlag) {
        status('Alerts für dieses Overlay umgeschaltet – lade neu');
        setTimeout(() => location.reload(), 300);
        return;
      }
      alertsFlag = flag;
      setAlertsVisible(flag);
    }
    syncWidgets();
    syncMedia();
  }


  // ================================================================ Medien im Overlay (Bild, Video, Ton)
  // Direkt als <img>/<video>/<audio>, Position wie bei Widgets (Mittelpunkt auf 1920x1080, Größe in % der Originalgröße).
  // Abspiel-Modi: immer, endlos, endlos mit Pause, X-mal, X-mal mit Pause – Ein-/Ausblenden und Wartezeiten
  // halten bei Vorschau-Pause an.
  const mediaMounted = new Map(); // iid -> { it, wrap, el, preview, dead, key }
  let mediaRun = {}; // Name -> runId (Start „per Link“)
  const STOP = Symbol('stop');
  const mediaSrc = (file) => '/media/' + String(file).split('/').map(encodeURIComponent).join('/');
  const mediaRunKey = (it) => JSON.stringify([it.file, it.mkind, it.opts, it.opts && it.opts.start === 'link' ? mediaRun[it.name] || null : null]);
  function placeMedia(m) {
    const l = m.it.layout || {};
    m.wrap.style.left = pctX(num(l.x, canvas.w / 2));
    m.wrap.style.top = pctY(num(l.y, canvas.h / 2));
    // feste Größe (w/h, Pixel) oder Originalgröße × Zoom
    if (l.w && l.h) {
      m.el.style.width = pctX(l.w);
      m.el.style.height = pctY(l.h);
      m.el.style.objectFit = 'fill';
      m.wrap.style.transform = 'translate(-50%, -50%)';
    } else {
      m.el.style.height = '';
      const nw = m.el.naturalWidth || m.el.videoWidth;
      if (nw) m.el.style.width = pctX(nw);
      m.wrap.style.transform = `translate(-50%, -50%) scale(${num(l.scale, 100) / 100})`;
    }
    m.wrap.style.zIndex = String(500 + (m.it.order || 0));
    const layer = document.getElementById(`layer-${m.it.layer === 'background' ? 'background' : 'persistent'}`);
    if (m.wrap.parentElement !== layer) layer.appendChild(m.wrap);
  }
  function mediaLevel(m, f) {
    m.level = f;
    const o = m.it.opts || {};
    m.wrap.style.opacity = String(f * (o.opacity ?? 100) / 100);
    if (m.el.tagName !== 'IMG') m.el.volume = Math.max(0, Math.min(1, f * (o.volume ?? 100) / 100));
  }
  /** Warten in der Zeit des Mediums (steht bei Vorschau-Pause still); bricht ab, wenn das Medium entfernt wurde */
  function mwait(m, ms) {
    return new Promise((res, rej) => {
      let left = ms;
      let last = performance.now();
      const tick = () => {
        if (m.dead) return rej(STOP);
        const now = performance.now();
        if (!pv.paused) left -= now - last;
        last = now;
        if (left <= 0) return res();
        setTimeout(tick, Math.min(40, Math.max(5, left)));
      };
      tick();
    });
  }
  async function mfade(m, from, to, secs) {
    const total = Math.max(0, secs * 1000);
    if (!total) return mediaLevel(m, to);
    let t = 0;
    while (t < total) {
      await mwait(m, 40);
      t += 40;
      mediaLevel(m, from + (to - from) * Math.min(1, t / total));
    }
  }
  /** Einmal abspielen (Video/Ton bis zum Ende, Bild für die Anzeigedauer) */
  async function mplayOnce(m) {
    const o = m.it.opts || {};
    if (m.el.tagName === 'IMG') return mwait(m, (o.duration || 10) * 1000);
    m.el.loop = false;
    try { m.el.currentTime = 0; } catch (_) { /* egal */ }
    await new Promise((res, rej) => {
      const done = () => { clearInterval(watch); m.el.removeEventListener('ended', done); res(); };
      const watch = setInterval(() => { if (m.dead) { clearInterval(watch); m.el.removeEventListener('ended', done); rej(STOP); } }, 200);
      m.el.addEventListener('ended', done);
      if (!pv.paused) { const r = m.el.play(); if (r && r.catch) r.catch(() => {}); }
      else if (!pv.pausedMedia.includes(m.el)) pv.pausedMedia.push(m.el);
    });
  }
  async function runMedia(m) {
    const o = m.it.opts || {};
    const isImg = m.el.tagName === 'IMG';
    try {
      mediaLevel(m, 0);
      if (o.mode === 'immer' || (isImg && o.mode === 'endlos')) { await mfade(m, 0, 1, o.fadeIn); return; }
      if (o.mode === 'endlos') {
        m.el.loop = true;
        if (!pv.paused) { const r = m.el.play(); if (r && r.catch) r.catch(() => {}); } else pv.pausedMedia.push(m.el);
        await mfade(m, 0, 1, o.fadeIn);
        return;
      }
      const count = o.mode === 'anzahl' || o.mode === 'anzahl-pause' ? Math.max(1, o.count || 1) : Infinity;
      const withPause = o.mode === 'endlos-pause' || o.mode === 'anzahl-pause';
      for (let i = 0; i < count; i++) {
        if (i === 0 || withPause) await mfade(m, 0, 1, o.fadeIn);
        await mplayOnce(m);
        const last = i === count - 1;
        if (withPause && !last) {
          await mfade(m, 1, 0, o.fadeOut);
          if (!isImg) m.el.pause();
          await mwait(m, (o.pause || 0) * 1000);
        }
      }
      // Nach dem letzten Durchlauf: ausblenden oder letztes Bild stehen lassen
      if (o.end !== 'stehen') {
        await mfade(m, 1, 0, o.fadeOut);
        if (!isImg) m.el.pause();
      } else if (m.el.tagName === 'AUDIO') m.el.pause();
    } catch (e) {
      if (e !== STOP) console.warn('[overlay] Medium', e);
    }
  }
  function mountMedia(it, preview = false) {
    const wrap = document.createElement('div');
    wrap.className = `media-item media-${it.mkind}`;
    wrap.dataset.key = it.iid;
    let el;
    if (it.mkind === 'image') {
      el = new Image();
    } else {
      el = document.createElement(it.mkind === 'video' ? 'video' : 'audio');
      el.preload = 'auto';
      el.playsInline = true;
      // Video standardmäßig stumm; ton=0 (Webansicht) macht alles stumm
      if ((it.mkind === 'video' && !(it.opts && it.opts.sound)) || MUTE) el.dataset.silent = '1';
      el.muted = el.dataset.silent === '1' || (LOCAL && pv.muted);
    }
    const size = () => {
      const m0 = mediaMounted.get(it.iid);
      if (m0) placeMedia(m0);
    };
    el.addEventListener('load', size);
    el.addEventListener('loadedmetadata', size);
    el.src = mediaSrc(it.file);
    wrap.appendChild(el);
    const m = { it: { ...it }, wrap, el, preview, dead: false, key: mediaRunKey(it), level: 0 };
    mediaMounted.set(it.iid, m);
    placeMedia(m);
    runMedia(m);
    previewState();
  }
  function unmountMedia(key, fade = true) {
    const m = mediaMounted.get(key);
    if (!m) return;
    mediaMounted.delete(key);
    const out = (m.it.opts && m.it.opts.fadeOut) || 0;
    m.dead = true;
    if (fade && out && m.level > 0) {
      m.wrap.style.transition = `opacity ${out}s`;
      m.wrap.style.opacity = '0';
      setTimeout(() => { try { m.el.pause(); } catch (_) { /* egal */ } m.wrap.remove(); }, out * 1000);
    } else {
      try { m.el.pause(); } catch (_) { /* egal */ }
      m.wrap.remove();
    }
  }
  /** Medium geändert: Lage sofort, bei anderer Datei/Abspiel-Einstellung neu starten */
  function updateMedia(it, preview) {
    const m = mediaMounted.get(it.iid);
    if (!m) return mountMedia(it, preview);
    if (mediaRunKey(it) !== m.key) { unmountMedia(it.iid, false); return mountMedia(it, preview); }
    m.it = { ...it };
    placeMedia(m);
    mediaLevel(m, m.level);
  }
  function desiredMedia() {
    if (ONLY) return [];
    const def = overlayDefs[OVERLAY];
    return ((def && def.items) || []).filter((it) => it.kind === 'media' && (!it.opts || it.opts.start !== 'link' || mediaRun[it.name]));
  }
  function syncMedia() {
    const want = desiredMedia();
    for (const [key, m] of mediaMounted) {
      if (m.preview) continue;
      if (!want.some((x) => x.iid === key)) unmountMedia(key);
    }
    for (const it of want) {
      const m = mediaMounted.get(it.iid);
      if (m && m.preview) continue;
      updateMedia(it, false);
    }
  }

  // Nachrichten aus den Widget-Rahmen (SDK)
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data || {};
    // HTML-Alert mit Widget-SDK
    if (d.__alertServerWidget && current && current.frame && e.source === current.frame.contentWindow) {
      const a = current.alert;
      if (d.type === 'hello') {
        current.sdk = true;
        msg(current.frame, {
          type: 'init', id: '', kind: 'alert', runId: a.id, startData: a.vars || {}, vars: a.vars || {}, settings: {},
          preview: LOCAL, layer: 'alerts', alert: { id: a.id, name: a.name || null, text: a.text || '' },
        });
      } else if (d.type === 'done' && !current.hold) {
        current.mediaDone = true; // mit zusätzlichem Sound entscheidet die Ende-Regel
        checkEnd(current);
      }
      return;
    }
    if (d.__alertServerWidget) {
      const m = [...mounted.values()].find((x) => x.frame.contentWindow === e.source);
      if (!m) return;
      if (d.type === 'hello') {
        msg(m.frame, {
          type: 'init', id: m.w.id, runId: m.w.runId || null, startData: m.w.startData || {}, settings: m.item.settings || {},
          preview: m.preview, layer: m.item.layer, instance: m.key, overlay: OVERLAY,
        });
      } else if (d.type === 'done') {
        if (m.preview) unmountWidget(m.key);
        else {
          fetch(`/widget-api/${encodeURIComponent(m.w.id)}/done`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ runId: m.w.runId }),
          }).catch(() => {});
        }
      }
      return;
    }
    // Steuerung aus der Verwaltung (nur lokale Vorschau)
    if (!LOCAL) return;
    if (d.type === 'canvas') { localCanvas = d.canvas || null; setCanvas(d.canvas, d.alertCanvas); return; }
    if (d.type === 'play' && d.alert) {
      resetPreview(d.muted);
      show(d.alert, { hold: !!d.hold, autoPause: !!d.autoPause });
      previewState();
    } else if (d.type === 'stop' && current) finish(current, false);
    else if (d.type === 'pause') pausePreview();
    else if (d.type === 'resume') resumePreview();
    else if (d.type === 'mute') setMuted(d.muted);
    else if (d.type === 'alert-layout') {
      applyAlertLayout(d.layout);
      if (current) current.alert.layout = d.layout;
    } else if (d.type === 'widget-layout' && d.key && mediaMounted.has(d.key)) {
      const mm = mediaMounted.get(d.key);
      mm.it.layout = d.layout;
      placeMedia(mm);
    } else if (d.type === 'widget-layout' && mounted.has(d.key || d.id)) {
      const m = mounted.get(d.key || d.id);
      m.item.layout = d.layout;
      placeFrame(m.frame, d.layout, m.w.canvas);
    }
    else if (d.type === 'css') reloadCss();
    else if (d.type === 'widget-preview' && d.widget) {
      // Einzelnes Widget (Tab Widgets)
      resetPreview(d.muted);
      [...mounted.keys()].forEach(unmountWidget);
      [...mediaMounted.keys()].forEach((k) => unmountMedia(k, false));
      const w = d.widget;
      mountWidget(w.id, { ...w, runId: null }, { settings: w.settings, layout: w.layout, layer: w.layer, order: w.order }, true);
    } else if (d.type === 'overlay-preview' && Array.isArray(d.items)) {
      // Ganzes Overlay (Tab Overlays): alle Instanzen und Medien (auch „per Link“, damit man sie positionieren kann)
      resetPreview(d.muted);
      [...mounted.keys()].forEach(unmountWidget);
      [...mediaMounted.keys()].forEach((k) => unmountMedia(k, false));
      for (const it of d.items) {
        if (it.item && it.item.kind === 'media') mountMedia(it.item, true);
        else mountWidget(it.key, { ...it.w, runId: null }, it.item, true);
      }
    } else if (d.type === 'overlay-item' && d.key && d.item && d.item.kind === 'media') {
      updateMedia(d.item, true);
    } else if (d.type === 'overlay-media-restart' && d.key && mediaMounted.has(d.key)) {
      const it = mediaMounted.get(d.key).it;
      unmountMedia(d.key, false);
      mountMedia(it, true);
    } else if (d.type === 'overlay-item' && d.key) {
      // Instanz geändert (Ebene/Reihenfolge/Einstellungen) – bei anderer Ebene neu einbinden
      const m = mounted.get(d.key);
      if (m && d.item && d.item.layer !== m.item.layer) {
        unmountWidget(d.key);
        setTimeout(() => mountWidget(d.key, m.w, d.item, true), 50);
      } else if (m && d.item) updateMounted(m, d.item);
      else if (!m && d.item && d.w) mountWidget(d.key, { ...d.w, runId: null }, d.item, true);
    } else if (d.type === 'overlay-item-remove' && d.key) {
      unmountWidget(d.key);
      unmountMedia(d.key, false);
    } else if (d.type === 'widget-stop') {
      [...mounted.keys()].forEach(unmountWidget);
      [...mediaMounted.keys()].forEach((k) => unmountMedia(k, false));
    } else if (d.type === 'widget-event' && d.event) {
      broadcastToWidgets({ type: 'event', event: d.event });
    } else if (d.type === 'widget-settings' && mounted.has(d.key || d.id)) {
      const m = mounted.get(d.key || d.id);
      m.item.settings = d.settings || {};
      msg(m.frame, { type: 'settings', settings: m.item.settings });
    } else if (d.type === 'widget-chat' && d.message) {
      broadcastToWidgets({ type: 'chat', message: d.message });
    }
  });

  // ================================================================ Alerts
  let current = null;

  function cleanup(token) {
    token.timers.forEach(clearTimeout);
    token.timers = [];
    if (token.el) {
      try {
        token.el.pause();
        token.el.removeAttribute('src');
        token.el.load();
      } catch (_) { /* egal */ }
      token.el = null;
    }
    if (token.snd) {
      try {
        token.snd.pause();
        token.snd.removeAttribute('src');
        token.snd.load();
      } catch (_) { /* egal */ }
      token.snd = null;
    }
    if (token.frame) {
      try { token.frame.src = 'about:blank'; } catch (_) { /* egal */ }
      token.frame = null;
    }
    if (current === token) {
      mediaBox.innerHTML = '';
      textBox.innerHTML = '';
      soundBox.innerHTML = '';
      box.className = 'alert';
      current = null;
      previewState();
    }
  }

  /**
   * Ende bei zusätzlichem Sound: Sind Medium und Sound (fast) gleich lang (Toleranz endTolerance), zählt das Längere –
   * sonst die Einstellung endWith ('media' | 'sound', leer = das Längere). Ein Sound, der nicht lädt, zählt nicht.
   */
  function endRule(token) {
    if (!token.snd || token.soundFailed) return 'media';
    const a = token.alert;
    const md = token.mediaDur;
    const sd = token.soundDur;
    if (Number.isFinite(md) && Number.isFinite(sd) && Math.abs(md - sd) <= (a.endTolerance ?? 2)) return 'longer';
    return a.endWith === 'media' || a.endWith === 'sound' ? a.endWith : 'longer';
  }
  function checkEnd(token) {
    if (token.done || token.hold) return;
    const rule = endRule(token);
    if ((rule === 'media' && token.mediaDone) || (rule === 'sound' && token.soundDone) || (token.mediaDone && token.soundDone)) finish(token);
  }
  /** Zusätzlichen Sound vorbereiten; startet zusammen mit dem Einblenden des Alerts */
  function prepareSound(a, token, hold) {
    const el = document.createElement('audio');
    token.snd = el;
    el.preload = 'auto';
    el.loop = hold;
    el.muted = LOCAL && pv.muted;
    el.volume = Math.max(0, Math.min(1, (a.sound.volume ?? 100) / 100));
    const failed = (why) => {
      if (token.done || token.soundDone) return;
      status(why);
      token.soundFailed = true;
      token.soundDone = true;
      checkEnd(token);
    };
    el.addEventListener('loadedmetadata', () => { token.soundDur = el.duration; });
    el.addEventListener('ended', () => { token.soundDone = true; checkEnd(token); });
    el.addEventListener('error', () => failed(`Fehler beim Laden von ${a.sound.src}`));
    token.timers.push(setTimeout(() => { if (el.readyState < 2) failed('Zusätzlicher Sound lädt nicht – übersprungen'); }, LOAD_TIMEOUT_MS));
    el.src = a.sound.src;
    soundBox.appendChild(el);
    let started = false;
    return () => {
      if (started || token.done || token.snd !== el) return;
      started = true;
      if (pv.paused) {
        if (!pv.pausedMedia.includes(el)) pv.pausedMedia.push(el);
        return;
      }
      el.play().catch(() => {
        el.muted = true;
        el.play().catch(() => failed('Zusätzlicher Sound startet nicht – übersprungen'));
      });
    };
  }

  function finish(token, report = true) {
    if (token.done) return;
    token.done = true;
    box.classList.remove('visible');
    status(`Ende ${token.id}`);
    setTimeout(() => {
      cleanup(token);
      if (ACK && report) {
        fetch('/done', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: token.id }),
        }).catch(() => {});
      }
    }, fadeMs());
  }

  /**
   * HTML-Alert: eigene Seite (z.B. Video + Canvas) im Rahmen.
   * Ende: Video im HTML zu Ende, AlertServer.done() aus dem SDK – sonst nach der eingestellten Dauer.
   */
  function showHtml(a, token, end, reveal, hold, abort = end) {
    const frame = document.createElement('iframe');
    frame.allow = 'autoplay';
    frame.setAttribute('scrolling', 'no');
    token.frame = frame;
    let firstLoad = true;
    const reload = () => {
      if (token.done || token.frame !== frame) return;
      try { frame.contentWindow.location.reload(); } catch (_) { frame.src = a.src; }
    };
    frame.addEventListener('load', () => {
      if (token.done || token.frame !== frame) return;
      const first = firstLoad;
      firstLoad = false;
      reveal();
      let doc = null;
      try { doc = frame.contentDocument; } catch (_) { /* fremde Herkunft */ }
      watchDoc(doc);
      sendPv(frame);
      if (doc && a.mediaMuted) {
        // Originalton stumm: alle Videos/Töne im HTML-Alert
        const silence = (el) => { el.dataset.silent = '1'; el.muted = true; };
        doc.addEventListener('play', (e) => { if (e.target && /^(VIDEO|AUDIO)$/.test(e.target.tagName)) silence(e.target); }, true);
        doc.querySelectorAll('video,audio').forEach(silence);
      }
      if (doc) {
        // 'ended' blubbert nicht, wird aber in der Capture-Phase am Dokument gesehen
        doc.addEventListener('ended', (e) => {
          if (!e.target || e.target.tagName !== 'VIDEO' || e.target.loop) return;
          if (hold) reload(); // Positionieren: endlos wiederholen
          else end();
        }, true);
      }
      if (hold) {
        const hasVideo = !!(doc && doc.querySelector('video'));
        // Beim ersten Durchgang zur Hälfte anhalten (Positionieren)
        if (first && token.autoPause && !token.autoPaused) {
          if (hasVideo) {
            doc.addEventListener('timeupdate', (e) => {
              const v = e.target;
              if (token.autoPaused || !v || v.tagName !== 'VIDEO' || !(v.duration > 0)) return;
              if (v.currentTime >= v.duration / 2) {
                token.autoPaused = true;
                pausePreview();
              }
            }, true);
          } else {
            token.timers.push(setTimeout(() => {
              if (!token.autoPaused) { token.autoPaused = true; pausePreview(); }
            }, (a.duration || 6000) / 2));
          }
        }
        // Ohne Video: nach der Anzeigedauer neu laden (endlos)
        if (!hasVideo) {
          const loop = () => token.timers.push(setTimeout(() => (pv.paused ? loop() : reload()), a.duration || 6000));
          loop();
        }
        return;
      }
      if (!first) return;
      // Kein Video und kein SDK -> feste Dauer; sonst auf das Ende-Signal warten (mit Sicherheitsgrenze)
      token.timers.push(setTimeout(() => {
        const hasVideo = !!(doc && doc.querySelector('video'));
        let hasSdk = token.sdk;
        try { hasSdk = hasSdk || !!frame.contentWindow.AlertServer; } catch (_) { /* egal */ }
        const wait = hasVideo || hasSdk ? (a.maxDuration || 60000) : Math.max(0, (a.duration || 6000) - 500);
        token.timers.push(setTimeout(end, wait));
        // Video vorhanden, startet aber nie (z.B. Parameter fehlen) -> nicht die Warteschlange blockieren
        if (hasVideo && !hasSdk) {
          token.timers.push(setTimeout(() => {
            const vids = [...doc.querySelectorAll('video')];
            if (!pv.paused && !vids.some((v) => !v.paused || v.played.length > 0)) {
              status('HTML-Alert: Video startet nicht – beendet');
              end();
            }
          }, 8000));
        }
      }, 500));
    });
    token.timers.push(setTimeout(() => { if (!box.classList.contains('visible') && !hold) abort(); }, LOAD_TIMEOUT_MS));
    frame.src = LOCAL ? a.src + (a.src.includes('?') ? '&' : '?') + 'pv=1' : a.src;
    mediaBox.appendChild(frame);
  }

  function show(a, { hold = false, autoPause = false } = {}) {
    if (!alertsOn) return;
    if (current) {
      current.done = true;
      cleanup(current);
    }
    // hold = Positionieren in der Vorschau: Alert bleibt stehen, Videos laufen in Schleife
    // autoPause = beim ersten Durchgang zur Hälfte anhalten (nur Vorschau)
    const token = { id: a.id, alert: a, timers: [], el: null, snd: null, frame: null, done: false, hold, autoPause, autoPaused: false, sdk: false,
      mediaDone: false, soundDone: true, soundFailed: false, mediaDur: NaN, soundDur: NaN };
    current = token;
    const end = () => finish(token); // sofort beenden (Fehler)
    const mediaEnd = () => { token.mediaDone = true; checkEnd(token); }; // Medium regulär zu Ende
    soundBox.innerHTML = '';
    let startSound = () => {};
    if (a.sound && a.sound.src) {
      token.soundDone = false;
      startSound = prepareSound(a, token, hold);
    }
    const reveal = () => {
      if (current === token && !token.done) {
        box.classList.add('visible');
        startSound();
      }
    };

    box.className = `alert kind-${a.kind}` + (a.style ? ` style-${a.style}` : '');
    fitMax = Number(a.fontMax) > 0 ? Number(a.fontMax) : null;
    textBox.innerHTML = a.text ? renderText(a.text) : '';
    applyAlertLayout(a.layout);
    mediaBox.innerHTML = '';
    status(`Spiele ${a.id} (${a.kind})`);

    if (a.kind === 'video' || a.kind === 'audio') {
      const el = document.createElement(a.kind);
      token.el = el;
      el.preload = 'auto';
      el.playsInline = true;
      el.loop = hold;
      if (a.mediaMuted) el.dataset.silent = '1';
      el.muted = (LOCAL && pv.muted) || !!a.mediaMuted;
      el.volume = Math.max(0, Math.min(1, (a.volume ?? 100) / 100));
      el.addEventListener('loadedmetadata', () => { token.mediaDur = el.duration; });
      if (autoPause) {
        el.addEventListener('timeupdate', () => {
          if (!token.autoPaused && el.duration > 0 && el.currentTime >= el.duration / 2) {
            token.autoPaused = true;
            pausePreview();
          }
        });
      }
      el.addEventListener('ended', mediaEnd);
      el.addEventListener('error', () => {
        status(`Fehler beim Laden von ${a.src}`);
        end();
      });
      let started = false;
      const start = () => {
        if (started || token.done) return;
        started = true;
        reveal();
        el.play().catch(() => {
          // Normaler Browser blockiert evtl. Autoplay mit Ton -> stumm abspielen (OBS blockiert nicht)
          el.muted = true;
          if (LOCAL) { pv.muted = true; previewState(); }
          el.play().catch(end);
        });
      };
      el.addEventListener('canplay', start, { once: true });
      token.timers.push(setTimeout(() => { if (!started) end(); }, LOAD_TIMEOUT_MS));
      el.src = a.src;
      mediaBox.appendChild(el);
    } else if (a.kind === 'html') {
      showHtml(a, token, mediaEnd, reveal, hold, end);
    } else if (a.kind === 'image') {
      const img = new Image();
      token.mediaDur = a.duration / 1000;
      img.onload = () => {
        reveal();
        if (!hold) token.timers.push(setTimeout(mediaEnd, a.duration));
      };
      img.onerror = end;
      img.src = a.src;
      mediaBox.appendChild(img);
    } else {
      token.mediaDur = a.duration / 1000;
      requestAnimationFrame(reveal);
      if (!hold) token.timers.push(setTimeout(mediaEnd, a.duration));
    }
  }

  if (LOCAL) {
    status('Lokale Vorschau');
    return;
  }

  // ================================================================ Server-Verbindung
  const qs = new URLSearchParams();
  if (!ACK) qs.set('ack', '0');
  if (OVERLAY) qs.set('overlay', OVERLAY);
  // In einer Webansicht (?relay=1) kommen die Ereignisse von der Ansicht: eine Verbindung für alles,
  // denn Browser erlauben nur etwa 6 gleichzeitige Verbindungen pro Server
  const RELAY = params.has('relay') && window.parent !== window;
  const es = RELAY ? relaySource() : new EventSource('/events' + (qs.toString() ? `?${qs}` : ''));
  function relaySource() {
    const ls = {};
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || e.source !== window.parent || !e.data || !e.data.__relay) return;
      (ls[e.data.event] || []).forEach((fn) => fn({ data: e.data.data }));
    });
    window.parent.postMessage({ __relayReady: true }, location.origin);
    return { onerror: null, addEventListener(t, fn) { (ls[t] = ls[t] || []).push(fn); } };
  }
  // Nach einem Update des Servers (neue Version) lädt sich das Overlay selbst neu – sonst liefe in OBS weiter
  // das alte Script, weil sich die Verbindung automatisch wiederherstellt, die Seite aber nicht neu lädt.
  let serverVersion = null;
  es.addEventListener('hello', (e) => {
    let v = null;
    try { v = JSON.parse(e.data).version || null; } catch (_) { /* alt */ }
    if (serverVersion && v && v !== serverVersion) {
      status(`Neue Server-Version ${v} – lade neu`);
      setTimeout(() => location.reload(), 500);
      return;
    }
    serverVersion = serverVersion || v;
    status('Verbunden – warte auf Alerts');
  });
  es.addEventListener('alert', (e) => {
    let a = JSON.parse(e.data);
    if (VIEWMODE && !alertAllowed(a.name)) return; // Webansicht: dieser Alert ist nicht ausgewählt
    if (MUTE) a = { ...a, volume: 0, mediaMuted: true, sound: a.sound ? { ...a.sound, volume: 0 } : a.sound };
    // Nur Alerts der eigenen Ziele zeigen – Widgets bekommen trotzdem jeden Alert (eigene Einstellungen im Widget)
    if (targetShown(a.targets)) show(a);
    broadcastToWidgets({ type: 'alert-playing', alert: { id: a.id, name: a.name, text: a.text, kind: a.kind } });
  });
  es.addEventListener('end', (e) => {
    const { id } = JSON.parse(e.data);
    // Server hat den Alert beendet (Überspringen/Timeout oder ein anderes Overlay war schneller)
    if (current && current.id === id) finish(current, false);
    broadcastToWidgets({ type: 'alert-finished', alert: { id } });
  });
  es.addEventListener('widgets', (e) => {
    widgetsMeta = Object.fromEntries((JSON.parse(e.data).list || []).map((w) => [w.id, w]));
    if (ONLY && !localCanvas && widgetsMeta[ONLY]) setCanvas(widgetsMeta[ONLY].canvas, null);
    syncWidgets();
  });
  es.addEventListener('overlays', (e) => applyOverlays(JSON.parse(e.data).overlays || {}));
  es.addEventListener('media-state', (e) => { mediaRun = JSON.parse(e.data).running || {}; syncMedia(); });
  es.addEventListener('event', (e) => broadcastToWidgets({ type: 'event', event: JSON.parse(e.data) }));
  es.addEventListener('session-reset', () => broadcastToWidgets({ type: 'session-reset' }));
  es.addEventListener('chat', (e) => broadcastToWidgets({ type: 'chat', message: JSON.parse(e.data) }));
  es.addEventListener('chat-delete', (e) => broadcastToWidgets({ type: 'chat-delete', what: JSON.parse(e.data) }));
  // Streamer.bot-Ereignisse nur an Widgets, die diese Art angemeldet haben (widget.json "streamerbot")
  es.addEventListener('sbevent', (e) => {
    const ev = JSON.parse(e.data);
    mounted.forEach((m) => {
      const wants = (widgetsMeta[m.w.id] && widgetsMeta[m.w.id].streamerbot) || [];
      if (wants.includes(ev.type)) msg(m.frame, { type: 'streamerbot', event: ev });
    });
  });
  es.addEventListener('css', reloadCss);
  es.onerror = () => status('Verbindung verloren – verbinde neu…');
})();
