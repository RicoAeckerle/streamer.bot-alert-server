(() => {
  'use strict';

  // ================================================================ Helfer
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PH_RE = /\{([A-Za-z0-9_.-]+)(?:\|([^}]*))?\}/g;
  const placeholders = (t) => [...new Set([...String(t || '').matchAll(PH_RE)].map((m) => m[1]))];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const KIND_ICON = { video: '🎬', audio: '🔊', image: '🖼️', html: '🧩', css: '🎨' };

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
      f.style.transform = `scale(${wrap.clientWidth / (Number(f.dataset.cw) || 1920)})`;
    });
  }
  /** Leinwand einer Vorschau (Größe des Rahmens, Seitenverhältnis) – und dem Overlay darin mitteilen */
  function setPreviewCanvas(frame, c, ac) {
    if (!frame || !c) return;
    frame.dataset.cw = c.w;
    frame.dataset.ch = c.h;
    frame.style.width = `${c.w}px`;
    frame.style.height = `${c.h}px`;
    frame.parentElement.style.aspectRatio = `${c.w} / ${c.h}`;
    const msg = { type: 'canvas', canvas: c, alertCanvas: ac || centralCanvas() };
    try { frame.contentWindow.postMessage(msg, location.origin); } catch (_) { /* lädt noch */ }
    if (!frame.dataset.cvHooked) {
      frame.dataset.cvHooked = '1';
      frame.addEventListener('load', () => { try { frame.contentWindow.postMessage({ type: 'canvas', canvas: { w: Number(frame.dataset.cw), h: Number(frame.dataset.ch) }, alertCanvas: centralCanvas() }, location.origin); } catch (_) { /* egal */ } });
    }
    requestAnimationFrame(scalePreviews);
  }
  const centralCanvas = () => (info && info.canvas ? { w: info.canvas.w, h: info.canvas.h } : { w: 1920, h: 1080 });
  const canvasIndividual = () => !!(info && info.canvas && info.canvas.individual);
  function canvasLabels() {
    const c = centralCanvas();
    $$('.canvas-label').forEach((el) => { el.textContent = `Leinwand ${c.w} × ${c.h}`; });
    $$('.canvas-size').forEach((el) => { el.textContent = `${c.w} × ${c.h}`; });
  }

  // ---------------- Größe/Lage in Pixeln (X/Y = linke obere Ecke) – Felder einer Zeile ↔ Positionier-Editor
  /** Zeile füllen: m = gemessenes Rechteck (Leinwand-Pixel), opts = { mode, locked, pct } */
  function geoFill(row, m, opts = {}) {
    if (!row) return;
    const has = !!m;
    $$('input[data-g]', row).forEach((i) => {
      i.disabled = !has;
      if (has && document.activeElement !== i) i.value = Math.round(m[i.dataset.g]);
      if (!has) i.value = '';
      i.title = has ? '' : 'Erst in der Vorschau anzeigen';
    });
    const lock = $('.geo-lock', row);
    if (lock) {
      lock.hidden = opts.mode === 'text' || opts.mode === undefined;
      lock.disabled = opts.mode === 'zoom';
      lock.textContent = opts.mode === 'zoom' || opts.locked ? '🔒' : '🔓';
      lock.title = opts.mode === 'zoom' ? 'Wird immer proportional skaliert' : opts.locked ? 'Seitenverhältnis bleibt (zum Lösen klicken)' : 'Frei – Breite und Höhe unabhängig (zum Sperren klicken)';
    }
    $('.geo-pct', row).textContent = has && opts.pct ? `${Math.round(opts.pct)} %` : '';
  }
  /** Eingabe in einer Zeile → neues Rechteck (bei Schloss passt sich der andere Wert an) */
  function geoRead(row, e, m, locked) {
    const g = {};
    $$('input[data-g]', row).forEach((i) => { const n = parseFloat(i.value); if (Number.isFinite(n)) g[i.dataset.g] = n; });
    if (!m) return null;
    const k = e.target.dataset.g;
    if (locked && (k === 'width' || k === 'height')) {
      const ar = m.width / m.height;
      if (k === 'width') g.height = g.width / ar; else g.width = g.height * ar;
      const other = $(`input[data-g="${k === 'width' ? 'height' : 'width'}"]`, row);
      if (other) other.value = Math.round(k === 'width' ? g.height : g.width);
    }
    return g;
  }
  /** Warnung „über 100 %“: Kasten (Ignorieren/Bestätigen) bzw. kleiner Punkt nach „Bestätigen“ */
  function sizeWarnUi(row, warnBox, over, note, force = false) {
    if (!row || !warnBox) return;
    warnBox.hidden = !(over && (force || !note));
    const dot = $('.size-dot', row);
    if (dot) dot.hidden = !(over && note === 'bestaetigt' && warnBox.hidden);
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
    // cfg = { frame, width?, height?, targets, select?, isSelected?, onMeasure? }
    // target = { key, label, cls?, find(doc)|rect(doc), get(), set(pos), mode, lock?(), setLock?(), setSize?(w, h), natural?(doc) }
    //   mode 'zoom'    pos = { x, y (Mittelpunkt), scale (%) } – nur proportional (Widgets ohne Größenfelder, Alert-Medium)
    //   mode 'dynamic' wie 'zoom', aber Ziehen ändert den Kasten über setSize(w, h) (Chat …), kein Zoom
    //   mode 'media'   pos = { x, y, w, h, lock } – feste Größe in Pixeln (Medien im Overlay), Schloss = Seitenverhältnis
    //   mode 'text'    wie 'zoom'; Seiten links/rechts ändern die Breite (pos.w), die Höhe ergibt sich
    //   mode 'view'    pos = { x, y (linke obere Ecke), w, h } (Webansichten)
    // Ziehen an Ecken/Seiten: die Gegenseite bleibt stehen; Alt = von der Mitte aus; Strg = ohne Einrasten;
    // Shift = Schloss vorübergehend umkehren. Beschriftung nur beim Größe ändern; Anzeige (X, Y, B × H) oben links.
    let cfg = null;
    let layer = null;
    let raf = 0;
    let drag = null;
    const measured = new Map(); // key -> { left, top, width, height } in Leinwand-Pixeln
    const HANDLES = { zoom: ['nw', 'ne', 'sw', 'se'], text: ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'], dynamic: ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'], media: ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'], view: ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] };
    const modeOf = (t) => t.mode || (t.box ? 'view' : 'zoom');

    function attach(c) {
      detach();
      cfg = c;
      const wrap = c.frame.parentElement;
      layer = document.createElement('div');
      layer.className = 'layout-layer';
      layer.innerHTML = c.targets.map((t) => `
        <div class="layout-handle ${t.cls || `t-${t.key}`}" data-key="${esc(t.key)}" title="${esc(t.label)}" hidden>
          <span class="lh-label"></span>${HANDLES[modeOf(t)].map((h) => `<span class="lh-corner c-${h}" data-h="${h}"></span>`).join('')}
        </div>`).join('') + '<div class="lh-readout" hidden></div>';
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
      measured.clear();
    }
    const W = () => cfg.width || Number(cfg.frame.dataset.cw) || 1920;
    const H = () => cfg.height || Number(cfg.frame.dataset.ch) || 1080;
    const scaleOf = () => cfg.frame.parentElement.clientWidth / W();
    const SNAP_PX = 8; // Bildschirm-Pixel
    function rectOf(t, doc) {
      if (t.rect) return t.rect(doc);
      const el = t.find(doc);
      return el ? el.getBoundingClientRect() : null;
    }
    const docOf = () => { try { return cfg.frame.contentDocument; } catch (_) { return null; } };
    /** Linien zum Einrasten: Leinwand (Rand, Mitte) + Kanten/Mitten aller anderen sichtbaren Rahmen */
    function snapLines(self, doc) {
      const xs = [0, W() / 2, W()];
      const ys = [0, H() / 2, H()];
      for (const t of cfg.targets) {
        if (t === self) continue;
        const r = rectOf(t, doc);
        if (!r || r.width < 2 || r.height < 2) continue;
        xs.push(r.left, r.left + r.width / 2, r.left + r.width);
        ys.push(r.top, r.top + r.height / 2, r.top + r.height);
      }
      return { xs, ys };
    }
    function snap1(vals, lines, thr) {
      let best = null;
      for (const v of vals) for (const l of lines) {
        const d = l - v;
        if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, l };
      }
      return best;
    }
    function showGuides(gx, gy) {
      if (!layer) return;
      layer.querySelectorAll('.snap-guide').forEach((g) => g.remove());
      const sc = scaleOf();
      const add = (cls, pos) => {
        const g = document.createElement('div');
        g.className = `snap-guide ${cls}`;
        g.style[cls === 'gx' ? 'left' : 'top'] = `${pos * sc}px`;
        layer.appendChild(g);
      };
      if (gx !== null && gx !== undefined) add('gx', gx);
      if (gy !== null && gy !== undefined) add('gy', gy);
    }
    const pctOf = (t, r, doc) => {
      if (!t.natural || !doc || !r) return null;
      const n = t.natural(doc);
      return n && n.w ? Math.max(r.width / n.w, r.height / n.h) * 100 : null;
    };

    function loop() {
      raf = requestAnimationFrame(loop);
      if (!cfg || !layer || cfg.frame.offsetParent === null) return;
      const doc = docOf();
      if (!doc) return;
      const sc = scaleOf();
      for (const t of cfg.targets) {
        const h = layer.querySelector(`.layout-handle[data-key="${CSS.escape(t.key)}"]`);
        const r = rectOf(t, doc);
        const visible = r && r.width > 2 && r.height > 2;
        h.hidden = !visible;
        if (!visible) { measured.delete(t.key); continue; }
        const m = { left: r.left, top: r.top, width: r.width, height: r.height };
        const prev = measured.get(t.key);
        measured.set(t.key, m);
        if (cfg.onMeasure && (!prev || prev.left !== m.left || prev.top !== m.top || prev.width !== m.width || prev.height !== m.height)) cfg.onMeasure(t.key, m, pctOf(t, m, doc));
        const sel = !!(cfg.isSelected && cfg.isSelected(t.key));
        h.classList.toggle('sel', sel);
        const wv = t.warn ? t.warn() : ''; // '' | 'offen' | 'bestaetigt' (über 100 %)
        h.classList.toggle('over', !!wv);
        h.classList.toggle('ack', wv === 'bestaetigt');
        // kleinere Rahmen liegen oben, damit sie innerhalb großer (z.B. Vollbild-Widgets) anklickbar bleiben
        h.style.zIndex = String((sel ? 2000000 : 1000000) - Math.min(999999, Math.round((r.width * r.height) / 4)));
        h.style.left = r.left * sc + 'px';
        h.style.top = r.top * sc + 'px';
        h.style.width = r.width * sc + 'px';
        h.style.height = r.height * sc + 'px';
        // Beschriftung nur beim Größe ändern
        const lab = h.querySelector('.lh-label');
        const resizing = drag && drag.t === t && drag.mode === 'resize';
        lab.hidden = !resizing;
        if (resizing) lab.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
      }
      const ro = layer.querySelector('.lh-readout');
      if (drag && measured.get(drag.t.key)) {
        const m = measured.get(drag.t.key);
        const pct = pctOf(drag.t, m, doc);
        ro.hidden = false;
        ro.textContent = `${drag.t.label} · X ${Math.round(m.left)} · Y ${Math.round(m.top)} · ${Math.round(m.width)} × ${Math.round(m.height)} px${pct ? ` · ${Math.round(pct)} %` : ''}`;
      } else ro.hidden = true;
    }

    /** Neues Rechteck (Leinwand-Pixel) auf das Element übertragen – je nach Art */
    function applyRect(t, r0, start, nr) {
      const mode = modeOf(t);
      const p = { ...start };
      const ncx = nr.left + nr.width / 2;
      const ncy = nr.top + nr.height / 2;
      if (mode === 'view') {
        Object.assign(p, { x: Math.round(nr.left), y: Math.round(nr.top), w: Math.round(nr.width), h: Math.round(nr.height) });
        return t.set(p);
      }
      if (mode === 'media') {
        Object.assign(p, { x: Math.round(ncx), y: Math.round(ncy), w: Math.round(nr.width), h: Math.round(nr.height) });
        return t.set(p);
      }
      // Abstand Rahmen-Mitte ↔ Bezugspunkt (layout x/y) bleibt beim Zoom proportional
      const dx0 = r0.left + r0.width / 2 - start.x;
      const dy0 = r0.top + r0.height / 2 - start.y;
      const z = (start.scale || 100) / 100;
      if (mode === 'dynamic') {
        t.setSize(Math.max(20, Math.round(nr.width / z)), Math.max(20, Math.round(nr.height / z)));
        Object.assign(p, { x: Math.round(ncx - dx0), y: Math.round(ncy - dy0) });
        return t.set(p);
      }
      if (mode === 'text') {
        // Textfeld: Breite und Höhe frei (Leinwand-Pixel, Zoom 100 %) – die Schrift passt sich im Overlay an
        Object.assign(p, { w: Math.max(20, Math.round(nr.width)), h: Math.max(10, Math.round(nr.height)), x: Math.round(ncx), y: Math.round(ncy), scale: 100 });
        return t.set(p);
      }
      const k = Math.max(0.01, nr.width / r0.width);
      Object.assign(p, {
        scale: Math.min(1000, Math.max(1, Math.round((start.scale || 100) * k * 10) / 10)),
        x: Math.round(ncx - dx0 * k), y: Math.round(ncy - dy0 * k),
      });
      return t.set(p);
    }

    function down(e) {
      const h = e.target.closest('.layout-handle');
      if (!h || !cfg) return;
      const t = cfg.targets.find((x) => x.key === h.dataset.key);
      if (!t) return;
      e.preventDefault();
      if (cfg.select) cfg.select(t.key);
      const handle = e.target.closest('.lh-corner');
      const doc = docOf();
      const r0 = doc && rectOf(t, doc);
      drag = {
        t,
        mode: handle ? 'resize' : 'move',
        h: handle ? handle.dataset.h : '',
        sx: e.clientX, sy: e.clientY,
        start: { ...t.get() },
        r0: r0 ? { left: r0.left, top: r0.top, width: r0.width, height: r0.height } : null,
        lines: doc ? snapLines(t, doc) : { xs: [], ys: [] },
      };
      h.setPointerCapture(e.pointerId);
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up, { once: true });
      h.addEventListener('pointercancel', up, { once: true });
    }
    // Mausrad über einem Rahmen = proportional größer/kleiner (Shift = feiner) – nicht bei Kästen/Webansichten
    function wheel(e) {
      const h = e.target.closest('.layout-handle');
      if (!h || !cfg) return;
      const t = cfg.targets.find((x) => x.key === h.dataset.key);
      const r0 = t && measured.get(t.key);
      if (!t || !r0 || ['view', 'dynamic', 'text'].includes(modeOf(t))) return;
      e.preventDefault();
      const f = 1 + (e.deltaY < 0 ? 1 : -1) * (e.shiftKey ? 0.01 : 0.05);
      const nw = r0.width * f;
      const nh = r0.height * f;
      applyRect(t, r0, { ...t.get() }, { left: r0.left + (r0.width - nw) / 2, top: r0.top + (r0.height - nh) / 2, width: nw, height: nh });
    }
    function lockedOf(t, e) {
      const mode = modeOf(t);
      if (mode === 'zoom') return true;
      let l = mode === 'media' ? (t.lock ? t.lock() : true) : (t.lock ? t.lock() : false);
      if (e && e.shiftKey) l = !l;
      return l;
    }
    function move(e) {
      if (!drag || !drag.r0) return;
      const sc = scaleOf();
      const dx = (e.clientX - drag.sx) / sc;
      const dy = (e.clientY - drag.sy) / sc;
      const thr = SNAP_PX / sc;
      const free = e.ctrlKey; // Strg = ohne Einrasten
      let gx = null;
      let gy = null;
      const r = drag.r0;
      if (drag.mode === 'move') {
        let mx = dx;
        let my = dy;
        if (!free) {
          const sx = snap1([r.left + dx, r.left + dx + r.width / 2, r.left + dx + r.width], drag.lines.xs, thr);
          const sy = snap1([r.top + dy, r.top + dy + r.height / 2, r.top + dy + r.height], drag.lines.ys, thr);
          if (sx) { mx += sx.d; gx = sx.l; }
          if (sy) { my += sy.d; gy = sy.l; }
        }
        drag.t.set({ ...drag.start, x: Math.round(drag.start.x + mx), y: Math.round(drag.start.y + my) });
        showGuides(gx, gy);
        return;
      }
      // Größe: gezogene Kanten folgen der Maus, die Gegenseite bleibt (Alt: beide Seiten, von der Mitte aus)
      const hd = drag.h;
      const center = e.altKey;
      let left = r.left;
      let top = r.top;
      let right = r.left + r.width;
      let bottom = r.top + r.height;
      const hx = hd.includes('w') ? -1 : hd.includes('e') ? 1 : 0;
      const hy = hd.includes('n') ? -1 : hd.includes('s') ? 1 : 0;
      if (hx < 0) left += dx; else if (hx > 0) right += dx;
      if (hy < 0) top += dy; else if (hy > 0) bottom += dy;
      if (center) {
        if (hx < 0) right -= dx; else if (hx > 0) right += 0, left -= dx;
        if (hy < 0) bottom -= dy; else if (hy > 0) top -= dy;
      }
      if (!free) {
        if (hx) {
          const sx = snap1([hx < 0 ? left : right], drag.lines.xs, thr);
          if (sx) { if (hx < 0) left += sx.d; else right += sx.d; gx = sx.l; }
        }
        if (hy) {
          const sy = snap1([hy < 0 ? top : bottom], drag.lines.ys, thr);
          if (sy) { if (hy < 0) top += sy.d; else bottom += sy.d; gy = sy.l; }
        }
      }
      const MIN = 10;
      let w = Math.max(MIN, right - left);
      let h = Math.max(MIN, bottom - top);
      // Schloss: Seitenverhältnis wie zu Beginn
      if (lockedOf(drag.t, e)) {
        const ar = r.width / r.height;
        if (!hy || (hx && Math.abs(w / r.width - 1) >= Math.abs(h / r.height - 1))) h = w / ar; else w = h * ar;
        gx = null; gy = null;
      }
      // Lage aus dem festen Punkt (Gegenseite bzw. Mitte)
      const ax = center ? r.left + r.width / 2 : hx < 0 ? r.left + r.width : hx > 0 ? r.left : r.left + r.width / 2;
      const ay = center ? r.top + r.height / 2 : hy < 0 ? r.top + r.height : hy > 0 ? r.top : r.top + r.height / 2;
      const nl = center || !hx ? ax - w / 2 : hx < 0 ? ax - w : ax;
      const nt = center || !hy ? ay - h / 2 : hy < 0 ? ay - h : ay;
      showGuides(gx, gy);
      applyRect(drag.t, r, drag.start, { left: nl, top: nt, width: w, height: h });
    }
    function up(e) {
      e.currentTarget.removeEventListener('pointermove', move);
      drag = null;
      showGuides(null, null);
    }
    /** Größe/Lage aus den Feldern (X/Y = linke obere Ecke, B/H in Pixeln) */
    function setGeom(key, g) {
      const t = cfg && cfg.targets.find((x) => x.key === key);
      const r0 = t && measured.get(key);
      if (!t || !r0) return false;
      const start = { ...t.get() };
      const nr = { left: g.left ?? r0.left, top: g.top ?? r0.top, width: g.width ?? r0.width, height: g.height ?? r0.height };
      if (nr.width === r0.width && nr.height === r0.height) {
        t.set({ ...start, x: Math.round(start.x + (nr.left - r0.left)), y: Math.round(start.y + (nr.top - r0.top)) });
      } else applyRect(t, r0, start, nr);
      return true;
    }
    return { attach, detach, setGeom, measured: (k) => measured.get(k), locked: (t) => lockedOf(t) };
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
    if (Array.isArray(v) && v.some((x) => x && typeof x === 'object')) return listSummary(v);
    if (Array.isArray(v)) return v.length ? v.join(', ') : '–';
    const t = typeof v === 'object' ? JSON.stringify(v) : String(v);
    return t.length > 48 ? t.slice(0, 46) + '…' : t;
  };
  /** Kurzform einer Liste (Feldtyp "list"): „12 Einträge, 9 an“ */
  function listSummary(v) {
    const arr = Array.isArray(v) ? v : [];
    const on = arr.filter((x) => x && x.enabled !== false).length;
    return `${arr.length} ${arr.length === 1 ? 'Eintrag' : 'Einträge'}${on !== arr.length ? `, ${on} an` : ''}`;
  }
  /** Vergleicht zwei Objekte anhand einer Liste [schlüssel, beschriftung] */
  const isBlank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
  function diffBy(spec, base, cur) {
    const out = [];
    for (const [k, label] of spec) {
      const a = base ? base[k] : undefined;
      const b = cur ? cur[k] : undefined;
      if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) continue;
      // „leer“ ist gleich „nicht vorhanden“ (ältere Daten ohne das Feld, z.B. HTML-Parameter)
      if (isBlank(a) && isBlank(b)) continue;
      const isList = (v) => Array.isArray(v) && v.some((x) => x && typeof x === 'object');
      if (isList(a) || isList(b)) {
        const fa = listSummary(a);
        const fb = listSummary(b);
        out.push({ label, from: fa, to: fa === fb ? `${fb} (Reihenfolge/Werte geändert)` : fb });
      } else out.push({ label, from: a, to: b });
    }
    return out;
  }
  function diffPos(prefix, a = {}, b = {}) {
    const out = [];
    if (a.x !== b.x || a.y !== b.y) out.push({ label: `${prefix}: Position`, from: `${Math.round(a.x)}, ${Math.round(a.y)}`, to: `${Math.round(b.x)}, ${Math.round(b.y)}` });
    if (a.scale !== b.scale) out.push({ label: `${prefix}: Größe`, from: `${Math.round(a.scale)} %`, to: `${Math.round(b.scale)} %` });
    if (a.w !== b.w || a.h !== b.h) out.push({ label: `${prefix}: Größe`, from: a.w ? `${Math.round(a.w)} × ${Math.round(a.h)}` : 'Original', to: b.w ? `${Math.round(b.w)} × ${Math.round(b.h)}` : 'Original' });
    if ((a.lock !== false) !== (b.lock !== false) && (a.lock !== undefined || b.lock !== undefined)) out.push({ label: `${prefix}: Seitenverhältnis`, from: a.lock ? 'fest' : 'frei', to: b.lock ? 'fest' : 'frei' });
    if (a.w === undefined && b.w === undefined) { /* nichts */ }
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
      const val = (c) => {
        if (c.from === undefined && c.to === undefined) return '';
        if (c.to === undefined) return `: <span class="from">${esc(fmtVal(c.from))}</span>`;
        return `: ${c.from !== undefined ? `<span class="from">${esc(fmtVal(c.from))}</span> → ` : ''}<span class="to">${esc(fmtVal(c.to))}</span>`;
      };
      $('#saveList').innerHTML = (list || []).slice(0, 40).map((c) => `<li><b>${esc(c.label)}</b>${val(c)}</li>`).join('');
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
  const TABS = ['alerts', 'media', 'overlays', 'widgets', 'streamerbot', 'chat', 'queue', 'views', 'style', 'mcp', 'senders', 'setup'];
  function showTab(name) {
    if (!TABS.includes(name)) name = 'alerts';
    if (name !== currentTab && typeof saveBar !== 'undefined' && !saveBar.confirmLeave('Seite wechseln und ungespeicherte Änderungen verwerfen?')) {
      history.replaceState(null, '', '#' + currentTab);
      return;
    }
    currentTab = name;
    TABS.forEach((t) => ($(`#tab-${t}`).hidden = t !== name));
    $$('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.tab === name));
    // Menüknopf zeigt den geöffneten Punkt („⚙ Chat“) und ist hervorgehoben
    $$('.tab-menu').forEach((m) => {
      const act = $(`a[data-tab="${name}"]`, m);
      const btn = $('.tab-menu-btn', m);
      btn.classList.toggle('active', !!act);
      btn.textContent = act ? `${btn.dataset.label.split(' ')[0]} ${act.textContent} ▾` : `${btn.dataset.label} ▾`;
    });
    closeTabMenus();
    previewStop();
    layoutEd.detach();
    if (name === 'alerts' && draft) attachAlertLayout();
    if (name === 'widgets') widgetFormFor = null;
    if (name === 'media') loadMedia();
    if (name === 'style') loadCss();
    if (name === 'mcp') loadMcp();
    if (name === 'overlays') loadOverlays(true);
    if (name === 'chat') { chatFormFilled = false; loadChat(); }
    if (name === 'queue') { renderQueue(true); loadSession(); }
    if (name === 'widgets') loadWidgets();
    if (name === 'widgets' || name === 'overlays') loadEventOptions();
    if (name === 'views') loadViews(true);
    if (name === 'streamerbot') { sbSelected = null; sbSources = null; sbEvSig = ''; renderSbSources.sig = ''; loadSb(); }
    if (name === 'senders') loadSenders();
    if (name === 'setup') { loadBackup(); loadVerlauf(); loadUpdate(); }
    if (name === 'queue' || name === 'streamerbot') loadVerlauf();
    requestAnimationFrame(scalePreviews);
    if (typeof saveBar !== 'undefined') saveBar.refresh();
  }
  window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
  // Aufklapp-Menüs der Reiterleiste (schließen bei Klick daneben und mit Esc)
  function closeTabMenus(except) {
    $$('.tab-menu').forEach((m) => {
      if (m === except) return;
      $('.tab-menu-list', m).hidden = true;
      m.classList.toggle('open', false);
    });
  }
  $$('.tab-menu-btn').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const m = b.closest('.tab-menu');
    const list = $('.tab-menu-list', m);
    closeTabMenus(m);
    list.hidden = !list.hidden;
    m.classList.toggle('open', !list.hidden);
    if (!list.hidden) {
      const r = b.getBoundingClientRect();
      list.style.left = `${Math.min(r.left, window.innerWidth - 260)}px`;
      list.style.top = `${r.bottom}px`;
    }
  }));
  $$('.tab-menu-list a').forEach((a) => a.addEventListener('click', () => closeTabMenus()));
  document.addEventListener('click', (e) => { if (!e.target.closest('.tab-menu')) closeTabMenus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTabMenus(); });

  // ================================================================ Daten
  let alerts = [];
  let mediaFiles = [];   // name = Pfad mit Ordner, folder = Ordner ('' = Hauptordner)
  let mediaFolders = []; // [{ name, usedBy }]
  let mediaExts = null;  // unterstützte Endungen
  let selected = null; // Name des gewählten Alerts, '__new' für neu
  let draft = null;
  let srv = null;
  let info = { maxUploadMb: 500 };
  /** Adresse für Links (Einrichtung → Adresse dieses Servers), sonst die Adresse im Browser */
  const pubBase = () => (info && info.publicUrl) || location.origin;

  async function loadAlerts() {
    alerts = (await api('GET', '/api/alerts')).alerts;
    renderAlertList();
  }
  async function loadMedia() {
    const r = await api('GET', '/api/media');
    mediaFiles = r.files;
    mediaFolders = r.folders || [];
    mediaExts = new Set(r.exts || []);
    renderMediaTable();
    if (draft) { renderMediaPick(); renderSoundPick(); }
    // Der Server hat Verweise auf anderswo verschobene Dateien nachgezogen
    if (r.healed) { await loadAlerts(); refreshDraft(); }
  }
  /** Gespeicherten Stand des offenen Alerts übernehmen, solange nichts Ungespeichertes da ist */
  function refreshDraft() {
    if (!draft || selected === '__new') return;
    const fresh = alerts.find((a) => a.name === selected);
    if (fresh && !(saveTargets.alerts.active() && saveTargets.alerts.diff().length)) {
      draft = clone(fresh);
      fillEditor();
    }
  }
  const mediaChanged = async () => { await Promise.all([loadMedia(), loadAlerts()]); refreshDraft(); };

  // ================================================================ Medien-Auswahl mit Ordnern
  const fileBase = (n) => String(n || '').split('/').pop();
  const fileDir = (n) => (String(n || '').includes('/') ? String(n).slice(0, String(n).lastIndexOf('/')) : '');
  /** Ordnerbaum: { path, name, dirs: Map, files, all } – all = Dateien inkl. Unterordner */
  function mediaTree(files, dirs = []) {
    const mk = (path, name) => ({ path, name, dirs: new Map(), files: [], all: [] });
    const root = mk('', '');
    const chain = (folder) => {
      const out = [root];
      for (const seg of folder ? folder.split('/') : []) {
        const cur = out[out.length - 1];
        if (!cur.dirs.has(seg)) cur.dirs.set(seg, mk(cur.path ? `${cur.path}/${seg}` : seg, seg));
        out.push(cur.dirs.get(seg));
      }
      return out;
    };
    const used = new Set(files.map((f) => f.folder));
    mediaFolders.filter((d) => dirs === 'alle' || [...used].some((u) => `${u}/`.startsWith(`${d.name}/`))).forEach((d) => chain(d.name));
    for (const f of files) {
      const c = chain(f.folder);
      c[c.length - 1].files.push(f);
      c.forEach((n) => n.all.push(f));
    }
    return root;
  }
  const nDateien = (n) => `${n} ${n === 1 ? 'Datei' : 'Dateien'}`;
  /** Ordner-Verweise („Raids/“) durch ihre Dateien ersetzen – gleiche Regel wie im Server */
  function expandMedia(names, audio = false) {
    return [...new Set(names.flatMap((n) => {
      if (!n.endsWith('/')) return [n];
      const all = mediaFiles.filter((f) => f.name.startsWith(n) && f.kind !== 'css');
      const see = audio ? all.filter((f) => f.kind === 'audio') : all.filter((f) => f.kind !== 'audio');
      return (see.length || audio ? see : all).map((f) => f.name);
    }))];
  }

  /** Häkchenliste mit Ordnern (Alerts: Medien und Sounds). Wert = Dateien und ganze Ordner („Raids/“) */
  function renderPick(box, files, chosen, empty) {
    if (box._for !== selected) { box._for = selected; box._open = new Set(); box._q = ''; }
    const sel = new Set(chosen);
    const names = new Set(files.map((f) => f.name));
    const root = mediaTree(files);
    const dirs = new Set();
    const collect = (n) => { for (const d of n.dirs.values()) { dirs.add(`${d.path}/`); collect(d); } };
    collect(root);
    const missing = chosen.filter((m) => !names.has(m) && !dirs.has(m));
    if (!files.length && !missing.length) { box.innerHTML = empty; return; }
    const file = (f) => `
      <label data-find="${esc(f.name.toLowerCase())}">
        <input type="checkbox" value="${esc(f.name)}" ${sel.has(f.name) ? 'checked' : ''}>
        <span class="kind">${KIND_ICON[f.kind] || ''}</span>
        <span class="nm">${esc(fileBase(f.name))}</span>
        ${f.warning ? `<span class="warn-icon" title="${esc(f.warning)}">⚠️</span>` : ''}
        <button type="button" class="play" data-name="${esc(f.name)}" data-src="${esc(f.src)}" data-kind="${f.kind}" title="In der Vorschau abspielen">▶</button>
      </label>`;
    const dir = (d) => `
      <details class="mp-dir" data-dir="${esc(d.path)}">
        <summary><span class="mp-tw"></span>📁 <span class="nm">${esc(d.name)}</span><small class="mp-n"></small>
          <label class="mp-whole" title="Bei jedem Alert eine zufällige Datei aus diesem Ordner und seinen Unterordnern – auch später hinzugefügte"><input type="checkbox" value="${esc(d.path)}/" ${sel.has(`${d.path}/`) ? 'checked' : ''}> ganzer Ordner</label></summary>
        <div class="mp-sub">${inner(d)}</div>
      </details>`;
    const inner = (n) => [...n.dirs.values()].map(dir).join('') + n.files.map(file).join('');
    box.innerHTML = `${files.length > 8 ? `<input type="search" class="mp-q" placeholder="Suchen …" value="${esc(box._q)}">` : ''}
      <div class="mp-list">${missing.map((m) => `
        <label class="missing" title="${m.endsWith('/') ? 'Ordner ist leer oder existiert nicht mehr' : 'Datei existiert nicht mehr'}">
          <input type="checkbox" value="${esc(m)}" checked>
          <span class="kind">?</span><span class="nm">${esc(m)} (fehlt)</span>
        </label>`).join('')}${inner(root)}</div>`;
    syncPick(box);
    filterPick(box);
  }
  /** Zähler je Ordner; ganzer Ordner gewählt = einzelne Dateien darin gesperrt */
  function syncPick(box) {
    $$('.mp-dir', box).forEach((d) => { // von außen nach innen
      const whole = $(':scope > summary .mp-whole input', d);
      const byParent = !!d.parentElement.closest('.mp-dir.whole');
      if (byParent) whole.checked = false;
      whole.disabled = byParent;
      d.classList.toggle('whole', whole.checked || byParent);
    });
    $$('.mp-list label:not(.mp-whole) input', box).forEach((i) => {
      const off = !!i.closest('.mp-dir.whole');
      if (off) i.checked = false;
      i.disabled = off;
      i.closest('label').classList.toggle('off', off);
    });
    $$('.mp-dir', box).forEach((d) => {
      const all = $$('.mp-sub label:not(.mp-whole) input', d);
      const n = all.filter((i) => i.checked).length;
      const sub = $$('.mp-sub .mp-whole input:checked', d).length;
      const whole = $(':scope > summary .mp-whole input', d).checked;
      const txt = $(':scope > summary .mp-n', d);
      txt.textContent = d.classList.contains('whole') ? `${whole ? 'zufällig aus ' : ''}${nDateien(all.length)}`
        : n || sub ? [n ? `${n} von ${all.length} gewählt` : '', sub ? `${sub} ${sub === 1 ? 'Unterordner' : 'Unterordner'} gewählt` : ''].filter(Boolean).join(' · ') : nDateien(all.length);
      txt.classList.toggle('has', !!(n || sub || whole));
      d._has = !!(n || sub || whole);
    });
  }
  /** Suche über alle Ordner; ohne Suche: offen ist, was etwas Gewähltes enthält oder aufgeklappt wurde */
  function filterPick(box, sel = 'label[data-find], .mp-row[data-find]') {
    const q = (box._q || '').trim().toLowerCase();
    $$(sel, box).forEach((l) => (l.hidden = !!q && !l.dataset.find.includes(q)));
    $$('.mp-dir', box).forEach((d) => {
      d.hidden = !!q && !$$(sel, d).some((l) => !l.hidden);
      d.open = q ? !d.hidden : d._has || box._open.has(d.dataset.dir);
    });
  }
  function wirePick(box) {
    box._open = new Set();
    box._q = '';
    box.addEventListener('input', (e) => {
      if (e.target.classList.contains('mp-q')) { e.stopPropagation(); box._q = e.target.value; filterPick(box); return; }
      syncPick(box);
    });
    box.addEventListener('change', (e) => { if (e.target.classList.contains('mp-q')) e.stopPropagation(); });
    box.addEventListener('click', (e) => {
      const w = e.target.closest('.mp-whole');
      if (w && e.target.tagName !== 'INPUT') { e.preventDefault(); $('input', w).click(); } // sonst klappt der Ordner um
    });
    box.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!d.classList || !d.classList.contains('mp-dir') || box._q) return;
      if (d.open) box._open.add(d.dataset.dir); else box._open.delete(d.dataset.dir);
    }, true);
  }
  /** Gewähltes; die bisherige Reihenfolge bleibt (sonst sähe eine Umsortierung wie eine Änderung aus) */
  function readPick(box, before = []) {
    const on = $$('.mp-list input:checked', box).map((i) => i.value);
    return [...before.filter((n) => on.includes(n)), ...on.filter((n) => !before.includes(n))];
  }

  /** Auswahlfenster für ein einzelnes Medium; liefert den Namen, '' für „keine“ oder null bei Abbruch */
  let pickDone = null;
  function pickMediaFile({ title = 'Medium auswählen', files, value = '', none = false }) {
    const box = $('#pickList');
    box._open = new Set();
    box._q = '';
    $('#pickTitle').textContent = title;
    $('#pickSearch').value = '';
    $('#pickSearch').hidden = files.length <= 8;
    const row = (f) => `<div class="mp-row${f.name === value ? ' active' : ''}" tabindex="0" role="button" data-pick="${esc(f.name)}" data-find="${esc(f.name.toLowerCase())}">
        ${f.kind === 'image' ? `<img class="mp-thumb" src="${esc(f.src)}" loading="lazy" alt="">` : `<span class="mp-thumb">${KIND_ICON[f.kind] || ''}</span>`}
        <span class="nm">${esc(fileBase(f.name))}</span><small>${fmtSize(f.size)}</small>
        <button type="button" class="btn small sec" data-look="${esc(f.name)}" title="Ansehen / anhören">▶</button></div>`;
    const inner = (n) => [...n.dirs.values()].map((d) => `<details class="mp-dir" data-dir="${esc(d.path)}"><summary><span class="mp-tw"></span>📁 <span class="nm">${esc(d.name)}</span><small class="mp-n">${nDateien(d.all.length)}</small></summary><div class="mp-sub">${inner(d)}</div></details>`).join('') + n.files.map(row).join('');
    box.innerHTML = (none ? `<div class="mp-row${value ? '' : ' active'}" tabindex="0" role="button" data-pick="" data-find="">– keine –</div>` : '')
      + (files.length ? inner(mediaTree(files)) : '<p class="hint">Keine passenden Dateien – im Tab Medien hochladen.</p>');
    $$('.mp-dir', box).forEach((d) => (d._has = `${value}`.startsWith(`${d.dataset.dir}/`)));
    filterPick(box);
    $('#pickDialog').showModal();
    const act = $('.mp-row.active', box);
    if (act) act.scrollIntoView({ block: 'center' });
    return new Promise((resolve) => { pickDone = resolve; });
  }
  const pickClose = (v) => { const f = pickDone; pickDone = null; if ($('#pickDialog').open) $('#pickDialog').close(); if (f) f(v); };
  $('#pickClose').onclick = () => pickClose(null);
  $('#pickDialog').addEventListener('close', () => pickClose(null));
  $('#pickDialog').addEventListener('click', (e) => { if (e.target.id === 'pickDialog') pickClose(null); });
  $('#pickSearch').addEventListener('input', (e) => { $('#pickList')._q = e.target.value; filterPick($('#pickList')); });
  $('#pickList').addEventListener('toggle', (e) => {
    const box = $('#pickList');
    if (box._q || !e.target.dataset) return;
    if (e.target.open) box._open.add(e.target.dataset.dir); else box._open.delete(e.target.dataset.dir);
  }, true);
  $('#pickList').addEventListener('click', (e) => {
    const look = e.target.closest('[data-look]');
    if (look) { const f = mediaFiles.find((x) => x.name === look.dataset.look); if (f) openMediaDialog(f); return; }
    const r = e.target.closest('[data-pick]');
    if (r) pickClose(r.dataset.pick);
  });
  $('#pickList').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-pick]')) { e.preventDefault(); pickClose(e.target.dataset.pick); }
  });
  /** Feld für ein einzelnes Medium: verstecktes Eingabefeld + Knopf, der das Auswahlfenster öffnet */
  const MEDIA_ALL = ['image', 'video', 'audio', 'html'];
  function mediaField(id, attrs, value, accept = null, none = true) {
    return `<span class="mp-one" data-accept="${(accept || MEDIA_ALL).join(',')}" ${none ? 'data-none="1"' : ''}><input type="hidden" id="${id}" ${attrs} value="${esc(value)}"><button type="button" class="mp-btn">${mediaFieldText(value, accept)}</button></span>`;
  }
  function mediaFieldText(value, accept) {
    if (!value) return '<span class="nm hint">– keine –</span><span>▾</span>';
    const f = mediaFiles.find((m) => m.name === value);
    const note = !f ? ' <b class="warn-text">(Datei fehlt)</b>' : !(accept || MEDIA_ALL).includes(f.kind) ? ' <b class="warn-text">(passt nicht)</b>' : '';
    return `<span>${f ? KIND_ICON[f.kind] || '' : '⚠️'}</span><span class="nm">${esc(fileBase(value))}${note}${fileDir(value) ? `<small>📁 ${esc(fileDir(value))}</small>` : ''}</span><span>▾</span>`;
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('.mp-btn');
    if (!b) return;
    e.preventDefault();
    const wrap = b.closest('.mp-one');
    const inp = $('input', wrap);
    const accept = wrap.dataset.accept.split(',');
    const v = await pickMediaFile({ files: mediaFiles.filter((f) => accept.includes(f.kind)), value: inp.value, none: !!wrap.dataset.none });
    if (v === null || v === inp.value) return;
    inp.value = v;
    b.innerHTML = mediaFieldText(v, accept);
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
  });

  /** Rückfrage mit eigenen Knöpfen; liefert { value, all } – value null = abgebrochen */
  function askDialog({ title, text, buttons, all = '' }) {
    const d = $('#askDialog');
    $('#askTitle').textContent = title;
    $('#askText').textContent = text;
    $('#askAllRow').hidden = !all;
    $('#askAllText').textContent = all;
    $('#askAll').checked = false;
    $('#askButtons').innerHTML = buttons.map(([v, l, cls]) => `<button type="button" class="btn ${cls || ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('');
    d.showModal();
    return new Promise((resolve) => {
      let value = null;
      $('#askButtons').onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { value = b.dataset.v; d.close(); } };
      d.onclose = () => resolve({ value, all: $('#askAll').checked });
    });
  }

  // ================================================================ Alert-Ziele
  let targetsList = [{ id: 'standard', name: 'Standard', fixed: true }];
  const targetName = (id) => (targetsList.find((t) => t.id === id) || {}).name || id;
  const targetsLabel = (v) => (v === 'alle' ? 'alle' : Array.isArray(v) && v.length ? v.map(targetName).join(', ') : '(keins)');
  /** Auswahl „alle“ + je Ziel ein Häkchen; value = 'alle' | [ids] */
  function renderTargetPick(box, value) {
    const all = value === 'alle';
    const sel = new Set(Array.isArray(value) ? value : []);
    box.innerHTML = `<label class="alle"><input type="checkbox" data-t="alle" ${all ? 'checked' : ''}><span>alle <small class="hint">(auch künftige)</small></span></label>`
      + targetsList.map((t) => `<label><input type="checkbox" data-t="${esc(t.id)}" ${all || sel.has(t.id) ? 'checked' : ''} ${all ? 'disabled' : ''}><span>${esc(t.name)}</span></label>`).join('');
  }
  function readTargetPick(box) {
    const all = $('input[data-t=alle]', box);
    if (!all) return box.id === 'fTargets' && draft ? (draft.targets ?? ['standard']) : ['standard']; // noch nicht aufgebaut
    if (all.checked) return 'alle';
    return $$('input[data-t]:not([data-t=alle]):checked', box).map((i) => i.dataset.t);
  }
  /** „alle“ an/aus: einzelne Häkchen sperren bzw. freigeben */
  function syncTargetPick(box, e) {
    if (e && e.target.dataset.t === 'alle') renderTargetPick(box, e.target.checked ? 'alle' : targetsList.map((t) => t.id));
  }
  function renderTargetList() {
    $('#targetList').innerHTML = targetsList.map((t) => {
      const n = (t.alerts || []).length;
      const m = (t.overlays || []).length + (t.views || []).length;
      return `<li data-id="${esc(t.id)}"><span class="nm">${esc(t.name)}</span>
        <span class="meta" title="Alerts · Overlays/Webansichten mit diesem Ziel (ohne „alle“)">${n} · ${m}</span>
        ${t.fixed ? '<span class="meta">fest</span>' : '<button type="button" class="btn small sec" data-act="rename" title="Umbenennen">✎</button><button type="button" class="btn small sec" data-act="delete" title="Löschen">✕</button>'}</li>`;
    }).join('');
  }
  async function loadTargets() {
    try { targetsList = (await api('GET', '/api/targets')).targets; } catch (_) { return; }
    renderTargetList();
  }
  async function targetAct(body, msg) {
    try {
      targetsList = (await api('POST', '/api/targets', body)).targets;
      renderTargetList();
      if (msg) toast(msg);
      await Promise.all([loadAlerts().catch(() => {}), loadOverlays().catch(() => {}), loadViews().catch(() => {})]);
      if (draft) { renderTargetPick($('#fTargets'), draft.targets ?? ['standard']); updateTargetHint(); }
    } catch (e) { fail(e); }
  }
  $('#targetAdd').onclick = () => {
    const name = $('#targetNew').value.trim();
    if (!name) return $('#targetNew').focus();
    $('#targetNew').value = '';
    targetAct({ act: 'add', name }, `Ziel „${name}“ angelegt`);
  };
  $('#targetNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#targetAdd').click(); } });
  $('#targetList').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const t = targetsList.find((x) => x.id === b.closest('li').dataset.id);
    if (!t) return;
    if (b.dataset.act === 'rename') {
      const name = prompt(`Neuer Name für das Ziel „${t.name}“:`, t.name);
      if (name && name.trim() && name.trim() !== t.name) targetAct({ act: 'rename', id: t.id, name: name.trim() }, 'Ziel umbenannt');
      return;
    }
    const uses = [
      ...(t.alerts || []).map((n) => `Alert „${n}“`), ...(t.overlays || []).map((n) => `Overlay „${n}“`), ...(t.views || []).map((n) => `Webansicht „${n}“`),
    ];
    const txt = uses.length ? `\n\nVerwendet in:\n${uses.slice(0, 15).join('\n')}${uses.length > 15 ? `\n… und ${uses.length - 15} weitere` : ''}\n\nDort wird das Ziel entfernt („alle“ bleibt).` : '\n\nDas Ziel wird nirgends verwendet.';
    if (confirm(`Ziel „${t.name}“ löschen?${txt}`)) targetAct({ act: 'delete', id: t.id }, `Ziel „${t.name}“ gelöscht`);
  });
  function updateTargetHint() {
    const v = readTargetPick($('#fTargets'));
    $('#fTargetsHint').hidden = v === 'alle' || v.length > 0;
  }
  $('#fTargets').addEventListener('change', (e) => { syncTargetPick($('#fTargets'), e); updateTargetHint(); });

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
  const ALERT_SPEC = [['name', 'Name'], ['linkName', 'Link-Name'], ['enabled', 'aktiv'], ['text', 'Text-Vorlage'], ['fontMax', 'max. Schriftgröße'], ['feedText', 'Text in der Ereignisliste'], ['money', 'Geld-Ereignis'], ['volume', 'Lautstärke'], ['duration', 'Dauer (s)'],
    ['media', 'Medien'], ['mediaMuted', 'Originalton stumm'], ['sounds', 'Zusätzlicher Sound'], ['soundVolume', 'Lautstärke Sound'],
    ['endWith', 'Ende (Medium/Sound)'], ['source', 'Auslöser'], ['wsEvent', 'Streamer.bot-Ereignis'], ['filter', 'Filter'],
    ['htmlParams', 'HTML-Parameter'], ['style', 'Style'], ['testVars', 'Testwerte']];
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
        ...(JSON.stringify(base.targets ?? ['standard']) !== JSON.stringify(draft.targets) ? [{ label: 'Ziele', from: targetsLabel(base.targets ?? ['standard']), to: targetsLabel(draft.targets) }] : []),
        ...(JSON.stringify(base.variables || { manual: [], sb: {} }) !== JSON.stringify(draft.variables || { manual: [], sb: {} }) ? [{ label: 'Variablen', from: (manualKeysOf(base).join(', ') || '–'), to: (manualKeysOf(draft).join(', ') || '–') + (Object.keys((draft.variables && draft.variables.sb) || {}).length ? ' · eigene Streamer.bot-Werte' : '') }] : []),
        ...diffPos('Medium', (base.layout || LAYOUT_DEFAULT).media, draft.layout.media),
        ...diffPos('Text', (base.layout || LAYOUT_DEFAULT).text, draft.layout.text),
      ];
    },
    save: () => saveAlert(),
    discard() {
      if (selected === '__new') {
        selected = null;
        draft = null;
        layoutEd.detach(); // Rahmen gehören zum verworfenen Alert
        previewStop();
        fillEditor();
        renderAlertList();
        return;
      }
      draft = clone(alertBase);
      fillEditor();
      showForPositioning(true);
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
    showForPositioning(true); // Vorschau zeigt sofort diesen Alert – sonst stellt man Werte am falschen ein
  }

  function newAlert(prefill = {}, force = false) {
    if (!force && !confirmDiscard()) return;
    selected = '__new';
    draft = {
      name: '', enabled: true, media: [], text: '', volume: 100, duration: info.defaultDuration || 6,
      sounds: [], soundVolume: 100, mediaMuted: false, endWith: '',
      source: 'link', wsEvent: '', filter: { mode: 'und', invert: false, conds: [] }, targets: ['standard'], variables: { manual: [], sb: {} },
      style: '', htmlParams: '', layout: { media: { ...LAYOUT_DEFAULT.media }, text: { ...LAYOUT_DEFAULT.text } },
      testVars: {}, lastVars: null, lastVarsAt: null, ...prefill,
    };
    newBase = clone(draft); // für „Vorlage: (keine)“
    setDirty(!!prefill.name);
    fillEditor();
    renderAlertList();
    showForPositioning(true); // leerer Alert -> Vorschau leer, Kopie -> sofort sichtbar
    $('#fName').focus();
  }
  $('#newAlertBtn').onclick = () => newAlert();
  // Vorlage: Aussehen und Ablauf eines anderen Alerts (Name, Variablen, Quelle und Trigger bleiben vom Ereignis)
  let newBase = null;
  const TEMPLATE_KEYS = ['media', 'sounds', 'soundVolume', 'mediaMuted', 'text', 'style', 'layout', 'duration', 'volume', 'endWith', 'htmlParams', 'targets', 'fontMax', 'feedText'];
  function fillTemplateSelect() {
    $('#fTemplateRow').hidden = selected !== '__new';
    if (selected !== '__new') return;
    const cur = $('#fTemplate').value;
    $('#fTemplate').innerHTML = '<option value="">(keine)</option>' + alerts.map((a) => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
    $('#fTemplate').value = alerts.some((a) => a.name === cur) ? cur : '';
  }
  $('#fTemplate').addEventListener('change', () => {
    readEditor();
    const t = alerts.find((a) => a.name === $('#fTemplate').value);
    const src = t ? clone(t) : newBase || {};
    for (const k of TEMPLATE_KEYS) if (k in src) draft[k] = clone(src[k]);
    fillEditor();
    $('#fTemplate').value = t ? t.name : '';
    setDirty(true);
    showForPositioning(true);
    toast(t ? `Vorlage „${t.name}“ übernommen – Name, Variablen und Auslöser bleiben` : 'Vorlage entfernt');
  });

  // ================================================================ Alerts: Editor
  let filling = false; // während ein Alert in den Editor geladen wird: nichts aus den Feldern zurücklesen
  function fillEditor() {
    filling = true;
    try { fillEditorInner(); } finally { filling = false; }
  }
  function fillEditorInner() {
    $('#editorEmpty').hidden = !!draft;
    $('#editor').hidden = !draft;
    if (!draft) return;
    $('#editorTitle').textContent = selected === '__new' ? 'Neuer Alert' : draft.name;
    fillTemplateSelect();
    $('#fName').value = draft.name;
    $('#fLinkName').value = draft.linkName && draft.linkName !== draft.name ? draft.linkName : (selected === '__new' ? '' : draft.linkName || '');
    $('#fEnabled').checked = draft.enabled;
    $('#fStyle').value = draft.style || '';
    $('#fText').value = draft.text || '';
    $('#fFontMax').value = draft.fontMax || '';
    $('#fFeedText').value = draft.feedText || '';
    $('#fMoney').value = draft.money || '';
    $('#fVolume').value = draft.volume;
    $('#volVal').textContent = draft.volume + ' %';
    $('#fDuration').value = draft.duration;
    $('#fHtmlParams').value = draft.htmlParams || '';
    if (!Array.isArray(draft.sounds)) draft.sounds = [];
    if (draft.soundVolume === undefined) draft.soundVolume = draft.volume;
    draft.mediaMuted = !!draft.mediaMuted;
    draft.endWith = draft.endWith || '';
    $('#fMediaMuted').checked = draft.mediaMuted;
    $('#fSoundVolume').value = draft.soundVolume;
    $('#sndVolVal').textContent = draft.soundVolume + ' %';
    $$('#endAsk input[name=endWith]').forEach((r) => (r.checked = r.value === draft.endWith));
    if (!draft.source) draft.source = 'link';
    if (!draft.filter) draft.filter = { mode: 'und', invert: false, conds: [] };
    $('#fSource').value = draft.source;
    $('#fWsEvent').value = draft.wsEvent || '';
    $('#fFilterMode').value = draft.filter.mode || 'und';
    $('#fFilterInvert').checked = !!draft.filter.invert;
    $('#fWsResult').textContent = '';
    renderConds();
    updateWsUi();
    if (!draft.layout) draft.layout = { media: { ...LAYOUT_DEFAULT.media }, text: { ...LAYOUT_DEFAULT.text } };
    if (selected !== '__new') alertBase = clone(draft);
    geoFill($('#alertLayout [data-target=media]'), layoutEd.measured('media'), { mode: 'zoom' });
    geoFill($('#alertLayout [data-target=text]'), layoutEd.measured('text'), { mode: 'text' });
    $$('#alertLayout .size-warn').forEach((b) => { b.hidden = true; });
    renderTargetPick($('#fTargets'), draft.targets ?? ['standard']);
    updateTargetHint();
    $('#delBtn').hidden = selected === '__new';
    $('#dupBtn').hidden = selected === '__new';
    renderMediaPick();
    renderSoundPick();
    renderTestFields();
    updateSbLink();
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
    postAlertLayout();
    setDirty(true);
  }
  const alertNatural = (d) => {
    const el = d.querySelector('#media video, #media img');
    return el && (el.naturalWidth || el.videoWidth) ? { w: el.naturalWidth || el.videoWidth, h: el.naturalHeight || el.videoHeight } : null;
  };
  let alertOver = false;
  function alertMeasure(key, m, pct) {
    if (!draft) return;
    const row = $(`#alertLayout [data-target=${key}]`);
    geoFill(row, m, { mode: key === 'media' ? 'zoom' : 'text', pct: key === 'media' ? pct : null });
    if (key === 'media') {
      const over = !!(pct && pct > 100.5);
      alertOver = over;
      sizeWarnUi(row, $('#alertLayout [data-warn=media]'), over, draft.sizeNote);
    }
  }
  function attachAlertLayout() {
    if (!draft || $('#tab-alerts').hidden) return;
    const has = (doc, id) => { const el = doc.getElementById(id); return el && el.childNodes.length > 0; };
    layoutEd.attach({
      frame: alertFrame(),
      targets: [
        { key: 'media', label: 'Medium', mode: 'zoom', natural: alertNatural, warn: () => (draft && alertOver && draft.sizeNote !== 'ignoriert' ? draft.sizeNote || 'offen' : ''), find: (d) => (has(d, 'media') ? d.getElementById('media-pos') : null),
          get: () => (draft ? draft.layout.media : LAYOUT_DEFAULT.media), set: (p) => draft && setAlertPos('media', p) },
        { key: 'text', label: 'Text', mode: 'text', find: (d) => (has(d, 'text') ? d.getElementById('text-pos') : null),
          get: () => (draft ? draft.layout.text : LAYOUT_DEFAULT.text), set: (p) => draft && setAlertPos('text', p) },
      ],
      onMeasure: alertMeasure,
    });
  }
  $('#alertLayout').addEventListener('change', (e) => {
    const row = e.target.closest('.geo-row');
    if (!row || !draft || !e.target.dataset.g) return;
    e.stopPropagation();
    const key = row.dataset.target;
    const m = layoutEd.measured(key);
    if (!m) return toast('Erst „In der Vorschau anzeigen & positionieren“', 'warn');
    layoutEd.setGeom(key, geoRead(row, e, m, key === 'media'));
  });
  $('#alertLayout').addEventListener('input', (e) => { if (e.target.dataset.g) e.stopPropagation(); });
  $('#alertLayout').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || !draft) return;
    const warn = b.closest('.size-warn');
    if (warn) {
      draft.sizeNote = b.dataset.act === 'ignore' ? 'ignoriert' : 'bestaetigt';
      setDirty(true);
      sizeWarnUi($('#alertLayout [data-target=media]'), warn, true, draft.sizeNote);
      return;
    }
    const row = b.closest('.geo-row');
    const key = row.dataset.target;
    const m = layoutEd.measured(key);
    if (b.dataset.act === 'showwarn') return sizeWarnUi(row, $('#alertLayout [data-warn=media]'), true, draft.sizeNote, true);
    if (b.dataset.act === 'hcenter') { if (m) layoutEd.setGeom(key, { left: (centralCanvas().w - m.width) / 2 }); else setAlertPos(key, { ...draft.layout[key], x: centralCanvas().w / 2 }); }
    else if (b.dataset.act === 'reset') setAlertPos(key, { ...LAYOUT_DEFAULT[key], x: centralCanvas().w / 2, y: key === 'text' ? centralCanvas().h * 0.833 : centralCanvas().h / 2 });
  });
  /**
   * „In der Vorschau anzeigen & positionieren“: endlos, stumm, hält beim ersten Durchgang zur Hälfte an.
   * auto = beim Auswählen eines Alerts (ohne Hinweise; ohne Medium/Text wird die Vorschau geleert)
   */
  let positionRun = 0;
  async function showForPositioning(auto = false) {
    if (!draft) return;
    const run = ++positionRun;
    try {
      await ensureLib();
      if (run !== positionRun || !draft) return;
      const r = await api('POST', '/api/alerts/render', { alert: readEditor(), vars: testVars() });
      if (run !== positionRun || !draft) return; // inzwischen anderer Alert gewählt
      if (!auto) (r.warnings || []).forEach((w) => toast(w, 'warn'));
      previewPlay(r.alert, { hold: true, muted: true, autoPause: true });
      if (!auto) toast('Läuft endlos und stumm, hält beim ersten Durchgang zur Hälfte an. Rahmen ziehen oder an Ecken und Seiten skalieren – „▶ Weiter“ setzt fort.');
    } catch (e) {
      if (run !== positionRun) return;
      if (auto) previewStop();
      else fail(e);
    }
  }
  $('#layoutEditBtn').onclick = () => showForPositioning(false);
  const htmlSelected = () => expandMedia(readPick($('#fMedia'))).some((n) => (mediaFiles.find((f) => f.name === n) || {}).kind === 'html');
  function updateHtmlRow() {
    $('#htmlParamsRow').hidden = !(htmlSelected() || (draft && draft.htmlParams));
  }
  $('#fMedia').addEventListener('change', updateHtmlRow);
  // Variablen-Klick fügt in das zuletzt benutzte Feld ein (Text-Vorlage oder HTML-Parameter)
  let insertTarget = 'fText';
  ['fText', 'fHtmlParams', 'fFeedText'].forEach((id) => $('#' + id).addEventListener('focus', () => (insertTarget = id)));
  // ---------------- Variablen: automatisch (Text, HTML-Parameter, Bedingungen) + von Hand
  const condKeys = (a) => ((a.filter && a.filter.conds) || []).map((c) => c.var).filter(Boolean);
  const autoKeysOf = (a) => [...new Set([...placeholders(a.text), ...placeholders(a.htmlParams), ...placeholders(a.feedText), ...condKeys(a)])];
  /** Ereignisliste: Alert-Text grau als Vorlage, Geld-Ereignis erklärt */
  function updateFeedBox() {
    if (!draft) return;
    $('#fFeedText').placeholder = $('#fText').value || '(kein Alert-Text)';
    const ws = $('#fSource').value !== 'link' && $('#fWsEvent').value.trim();
    const auto = !$('#fMoney').value;
    $('#fMoneyInfo').textContent = !auto ? '' : ws
      ? ((info.moneyEvents || []).includes(ws) ? `ja, weil ${ws} ein Geld-Ereignis ist` : `nein, ${ws} ist kein Geld-Ereignis`)
      : 'bei Link/C#-Alerts bitte selbst wählen – automatisch nur, wenn das zugehörige Ereignis bekannt ist';
  }
  $('#fFeedTake').onclick = () => {
    const t = $('#fFeedText');
    t.value = $('#fText').value;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
  };
  const manualKeysOf = (a) => ((a.variables && a.variables.manual) || []);
  const varKeysOf = (a) => [...new Set([...autoKeysOf(a), ...manualKeysOf(a)])];
  const defaultSb = (k) => `%${k === 'user' ? 'userName' : k}%`;
  const sbOf = (a, k) => (a.variables && a.variables.sb && a.variables.sb[k]) || defaultSb(k);
  const templateKeys = () => varKeysOf(draft);
  /** Bibliothek des WebSocket-Ereignisses laden (für die Werte des letzten Ereignisses) */
  async function ensureLib() {
    if (draft && draft.source !== 'link' && draft.wsEvent && !sbLibCache[draft.wsEvent]) { try { await libEntry(draft.wsEvent); } catch (_) { /* egal */ } }
  }
  /** Werte für Vorschau/Test: Testfeld (wenn ausgefüllt) → letzter Aufruf dieses Alerts → letztes Ereignis dieser Art → leer */
  function knownValues() {
    const en = draft.source !== 'link' && draft.wsEvent && sbLibCache[draft.wsEvent];
    const lib = en ? Object.fromEntries(en.vars.filter((v) => v.seen && v.example !== undefined).map((v) => [v.path, v.example])) : {};
    return { ...lib, ...(draft.lastVars || {}) };
  }
  function renderVars() {
    if (!draft) return;
    const auto = new Set(autoKeysOf(draft));
    const keys = varKeysOf(draft);
    const vals = knownValues();
    const link = draft.source !== 'ws';
    $('#fVars').innerHTML = keys.length ? keys.map((k) => `<tr data-key="${esc(k)}">
        <td class="k"><code>{${esc(k)}}</code>${auto.has(k) ? '<span class="tag">automatisch</span>' : '<span class="tag">von Hand</span>'}</td>
        <td class="val" title="${esc(vals[k] ?? '')}">${esc(vals[k] ?? '')}</td>
        <td>${link ? `<input data-sb="${esc(k)}" class="small-input" value="${esc((draft.variables && draft.variables.sb && draft.variables.sb[k]) || '')}" placeholder="${esc(defaultSb(k))}" title="Streamer.bot-Wert im Link">` : ''}</td>
        <td class="acts"><button type="button" class="btn small sec" data-act="insert" title="An der Cursorposition in den Text einfügen">in Text</button>
          <button type="button" class="btn small sec" data-act="copy" title="{${esc(k)}} kopieren">kopieren</button>
          ${auto.has(k) ? '' : '<button type="button" class="btn small sec" data-act="remove" title="Entfernen">✕</button>'}</td></tr>`).join('')
      : '<tr><td class="hint">Noch keine Variablen – unten auswählen oder im Text {name} schreiben.</td></tr>';
    // Auswahl: Variablen des Ereignisses (Bibliothek) bzw. zuletzt mitgeschickte Parameter
    const en = draft.source !== 'link' && draft.wsEvent && sbLibCache[draft.wsEvent];
    const opts = new Map();
    if (en) for (const v of en.vars) opts.set(v.path, v.example ?? '');
    for (const [k, v] of Object.entries(draft.lastVars || {})) if (!opts.has(k)) opts.set(k, v);
    $('#fVarPick').innerHTML = [...opts].filter(([k]) => !keys.includes(k)).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, v]) => `<option value="${esc(k)}">${esc(String(v).slice(0, 60))}</option>`).join('');
  }
  function insertVar(k) {
    const ta = $('#' + insertTarget);
    const ins = `{${k}}`;
    const s = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + ins + ta.value.slice(ta.selectionEnd ?? s);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = s + ins.length;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  $('#fVars').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || !draft) return;
    const k = b.closest('tr').dataset.key;
    if (b.dataset.act === 'insert') insertVar(k);
    else if (b.dataset.act === 'copy') {
      try { await navigator.clipboard.writeText(`{${k}}`); toast(`{${k}} kopiert`); } catch (_) { prompt('Kopieren:', `{${k}}`); }
    } else if (b.dataset.act === 'remove') {
      readEditor();
      draft.variables = { ...(draft.variables || {}), manual: manualKeysOf(draft).filter((x) => x !== k) };
      setDirty(true);
      renderVars(); renderTestFields(); updateSbLink();
    }
  });
  $('#fVars').addEventListener('input', (e) => {
    if (!e.target.dataset.sb || !draft) return;
    e.stopPropagation();
    const sb = { ...((draft.variables && draft.variables.sb) || {}) };
    const v = e.target.value.trim();
    if (v) sb[e.target.dataset.sb] = v; else delete sb[e.target.dataset.sb];
    draft.variables = { manual: manualKeysOf(draft), sb };
    setDirty(true);
    updateSbLink();
  });
  function addVar() {
    const k = $('#fVarNew').value.trim().replace(/^\{|\}$/g, '').replace(/[^A-Za-z0-9_.-]/g, '');
    if (!k || !draft) return;
    readEditor();
    if (!varKeysOf(draft).includes(k)) {
      draft.variables = { sb: (draft.variables && draft.variables.sb) || {}, manual: [...manualKeysOf(draft), k] };
      setDirty(true);
    }
    $('#fVarNew').value = '';
    renderVars(); renderTestFields(); updateSbLink();
  }
  $('#fVarAdd').onclick = addVar;
  $('#fVarNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addVar(); } });
  $('#fVarNew').addEventListener('change', () => { if (opts0().includes($('#fVarNew').value.trim())) addVar(); });
  const opts0 = () => [...$('#fVarPick').options].map((o) => o.value);

  /** Link für Streamer.bot (Fetch URL): Alert-Name + jeder Platzhalter als Variable; {user} -> %userName% */
  /** Andere Alerts mit demselben Link-Namen (für den Hinweis unter dem Feld) */
  function updateLinkInfo() {
    if (!draft) return;
    const own = selected === '__new' ? null : selected;
    const link = slugify($('#fLinkName').value) || slugify($('#fName').value);
    $('#fLinkList').innerHTML = [...new Set(alerts.map((a) => a.linkName || a.name))].sort().map((n) => `<option value="${esc(n)}"></option>`).join('');
    const others = alerts.filter((a) => a.name !== own && (a.linkName || a.name) === link && a.source !== 'ws');
    $('#fLinkInfo').textContent = others.length
      ? `Teilt den Link mit: ${others.map((a) => `${a.name}${(a.filter && a.filter.conds && a.filter.conds.length) ? '' : ' (sonst)'}`).join(', ')} – passende Bedingungen spielen, ohne Bedingung = „sonst“`
      : '';
  }
  function updateSbLink() {
    if (!draft) return;
    const name = slugify($('#fLinkName').value) || slugify($('#fName').value) || 'name';
    // Variablen dieses Alerts und aller anderen mit demselben Link-Namen – derselbe Aufruf muss alle liefern
    const cur = { ...draft, text: $('#fText').value, feedText: $('#fFeedText').value, htmlParams: $('#fHtmlParams').value, filter: draft.filter };
    const own = selected === '__new' ? null : selected;
    const group = [cur, ...alerts.filter((a) => a.name !== own && (a.linkName || a.name) === name && a.source !== 'ws')];
    const map = new Map();
    for (const a of group) for (const k of varKeysOf(a)) if (!map.has(k) || (a === cur && a.variables && a.variables.sb && a.variables.sb[k])) map.set(k, sbOf(a, k));
    const q = [...map].map(([k, v]) => `&${encodeURIComponent(k)}=${v}`).join('');
    const key = $('#fSbKey').value;
    $('#fSbLink').textContent = `${pubBase()}/alert?alert=${encodeURIComponent(name)}${q}${key ? `&key=${encodeURIComponent(key)}` : ''}`;
  }

  function readEditor() {
    draft.name = $('#fName').value.trim();
    draft.linkName = slugify($('#fLinkName').value) || slugify(draft.name);
    draft.enabled = $('#fEnabled').checked;
    draft.style = $('#fStyle').value.trim();
    draft.text = $('#fText').value;
    if ($('#fFeedText').value.trim()) draft.feedText = $('#fFeedText').value; else delete draft.feedText;
    if ($('#fMoney').value) draft.money = $('#fMoney').value; else delete draft.money;
    const fm = parseInt($('#fFontMax').value, 10);
    if (fm > 0) draft.fontMax = fm; else delete draft.fontMax; // leer = wie Aussehen (nicht gespeichert)
    draft.volume = parseInt($('#fVolume').value, 10);
    draft.duration = parseFloat(String($('#fDuration').value).replace(',', '.')) || info.defaultDuration || 6;
    draft.htmlParams = $('#fHtmlParams').value.trim();
    draft.media = readPick($('#fMedia'), draft.media);
    draft.mediaMuted = $('#fMediaMuted').checked;
    draft.sounds = readPick($('#fSounds'), draft.sounds);
    draft.soundVolume = parseInt($('#fSoundVolume').value, 10);
    draft.endWith = ($('#endAsk input[name=endWith]:checked') || {}).value || '';
    draft.source = $('#fSource').value;
    draft.targets = readTargetPick($('#fTargets'));
    draft.wsEvent = $('#fWsEvent').value.trim();
    draft.filter = {
      mode: $('#fFilterMode').value, invert: $('#fFilterInvert').checked,
      conds: $$('#fConds .cond-row').map((r) => ({ var: $('[data-c=var]', r).value.trim(), op: $('[data-c=op]', r).value, value: $('[data-c=value]', r).value })).filter((c) => c.var),
    };
    $$('#testFields input').forEach((i) => (draft.testVars[i.dataset.key] = i.value));
    return draft;
  }

  $('#editor').addEventListener('input', (e) => {
    if (!draft) return;
    setDirty(true);
    if (e.target.id === 'fVolume') $('#volVal').textContent = e.target.value + ' %';
    if (e.target.id === 'fSoundVolume') $('#sndVolVal').textContent = e.target.value + ' %';
    if (e.target.closest('#fMedia, #fSounds, #endAsk') || e.target.id === 'fDuration') updateSoundOpts();
    if (['fText', 'fHtmlParams', 'fFeedText', 'fName', 'fSbKey', 'fLinkName'].includes(e.target.id)) updateSbLink();
    if (['fText', 'fMoney', 'fWsEvent', 'fSource'].includes(e.target.id)) updateFeedBox();
    if (['fName', 'fLinkName'].includes(e.target.id)) updateLinkInfo();
    if (e.target.closest('#fConds')) { readEditor(); renderTestFields(); updateSbLink(); }
    if (['fText', 'fHtmlParams', 'fFeedText'].includes(e.target.id)) {
      readEditor();
      renderTestFields();
      markUsedVars();
    }
  });

  wirePick($('#fMedia'));
  wirePick($('#fSounds'));
  function renderMediaPick() {
    renderPick($('#fMedia'), mediaFiles.filter((f) => f.kind !== 'css'), draft.media || [],
      '<span class="hint">Noch keine Medien – im Tab <a href="#media">Medien</a> hochladen.</span>');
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

  // ---------------- Zusätzlicher Sound (parallel zum Medium) und Ende-Regel
  function renderSoundPick() {
    renderPick($('#fSounds'), mediaFiles.filter((f) => f.kind === 'audio'), draft.sounds || [],
      '<span class="hint">Noch keine Ton-Dateien (mp3, ogg, wav …) – im Tab <a href="#media">Medien</a> hochladen.</span>');
    updateSoundOpts();
  }
  $('#fSounds').addEventListener('click', (e) => {
    const b = e.target.closest('.play');
    if (!b) return;
    e.preventDefault();
    previewPlay({ id: 'datei-' + Date.now(), kind: 'audio', src: b.dataset.src, text: '', volume: parseInt($('#fSoundVolume').value, 10), duration: 4000, style: draft.style, layout: draft.layout });
  });

  // Länge von Ton/Video aus den Metadaten (zwischengespeichert pro Datei)
  const lengthCache = new Map();
  function mediaLength(f) {
    const key = `${f.src}|${f.size || ''}|${f.mtime || ''}`;
    if (!lengthCache.has(key)) {
      lengthCache.set(key, new Promise((resolve) => {
        const el = document.createElement(f.kind === 'video' ? 'video' : 'audio');
        el.preload = 'metadata';
        el.muted = true;
        const done = (v) => { el.removeAttribute('src'); el.load(); resolve(v); };
        el.onloadedmetadata = () => done(Number.isFinite(el.duration) ? el.duration : NaN);
        el.onerror = () => done(NaN);
        setTimeout(() => done(NaN), 8000);
        el.src = f.src;
      }));
    }
    return lengthCache.get(key);
  }
  const fmtSec = (v) => (Number.isFinite(v) ? `${(Math.round(v * 10) / 10).toLocaleString('de-DE')} s` : 'unbekannt');
  let lengthRun = 0;
  async function updateSoundOpts() {
    if (!draft) return;
    const LIM = 12; // bei ganzen Ordnern nicht jede Datei laden
    const allSounds = expandMedia(readPick($('#fSounds')), true);
    const picked = readPick($('#fMedia'));
    const allMedia = expandMedia(picked);
    const sounds = allSounds.slice(0, LIM);
    const media = allMedia.slice(0, LIM);
    const more = allSounds.length > LIM || allMedia.length > LIM;
    $('#soundOpts').hidden = !sounds.length;
    if (!sounds.length) return;
    const run = ++lengthRun;
    const dur = parseFloat(String($('#fDuration').value).replace(',', '.')) || info.defaultDuration || 6;
    const byName = (n) => mediaFiles.find((f) => f.name === n);
    // Länge des Mediums: Video/Ton = Datei, Bild/Text = eingestellte Dauer, HTML = unbekannt (endet per Video/SDK)
    const mediaLen = media.length
      ? await Promise.all(media.map(async (n) => {
        const f = byName(n);
        if (!f) return { n, v: NaN, note: 'fehlt' };
        if (f.kind === 'video' || f.kind === 'audio') return { n, v: await mediaLength(f) };
        if (f.kind === 'image') return { n, v: dur, note: 'Dauer' };
        return { n, v: NaN, note: 'HTML' };
      }))
      : [{ n: 'nur Text', v: dur, note: 'Dauer' }];
    const soundLen = await Promise.all(sounds.map(async (n) => {
      const f = byName(n);
      return { n, v: f ? await mediaLength(f) : NaN, note: f ? '' : 'fehlt' };
    }));
    if (run !== lengthRun || !draft) return;
    const tol = info.endTolerance || 2;
    let ask = more;
    for (const m of mediaLen) for (const so of soundLen) {
      if (!(Number.isFinite(m.v) && Number.isFinite(so.v)) || Math.abs(m.v - so.v) > tol) ask = true;
    }
    const chip = (x) => `<span class="len" title="${esc(x.n)}">${esc(fileBase(x.n))}: <b>${fmtSec(x.v)}</b>${x.note && x.note !== 'fehlt' ? ` <small>(${esc(x.note)})</small>` : ''}${x.note === 'fehlt' ? ' <small>(fehlt)</small>' : ''}</span>`;
    $('#endInfo').innerHTML = `
      <div class="row"><b>Medium</b>${mediaLen.map(chip).join('')}${allMedia.length > LIM ? `<small>und ${allMedia.length - LIM} weitere</small>` : ''}</div>
      <div class="row"><b>Sound</b>${soundLen.map(chip).join('')}${allSounds.length > LIM ? `<small>und ${allSounds.length - LIM} weitere</small>` : ''}</div>
      ${ask ? '' : `<div class="row same">✓ Gleich lang (± ${tol} s) – es zählt das Längere, keine Auswahl nötig.</div>`}`;
    const chosen = ($('#endAsk input[name=endWith]:checked') || {}).value || '';
    $('#endAsk').hidden = !ask;
    $('#endAsk').classList.toggle('need', ask && !chosen);
    $('#endWarn').hidden = !(ask && !chosen);
  }

  // ---------------- Auslöser: Link / WebSocket (Ereignis + Filter)
  const OP_LABEL = { gleich: '=', ungleich: '≠', enthaelt: 'enthält', beginnt: 'beginnt mit', groesser: '>', groessergleich: '≥', kleiner: '<', kleinergleich: '≤', leer: 'ist leer', nichtleer: 'ist nicht leer' };
  let wsTypes = null;
  async function loadWsTypes() {
    if (wsTypes) return;
    try {
      const r = await api('GET', '/api/streamerbot');
      const on = new Set([...(r.sources || []), ...Object.keys(r.requiredSources || {})]);
      wsTypes = Object.entries(r.docSources || {}).filter(([src]) => on.has(src)).flatMap(([src, l]) => l.map((e) => `${src}.${e}`)).sort();
      $('#fWsEventList').innerHTML = wsTypes.map((t) => `<option value="${esc(t)}">`).join('');
    } catch (_) { wsTypes = []; }
  }
  let keysForLink = null;
  async function loadLinkKeys() {
    if (keysForLink) return;
    try {
      const r = await api('GET', '/api/senders');
      keysForLink = r.approved.filter((a) => a.kind === 'key');
      const cur = $('#fSbKey').value;
      $('#fSbKey').innerHTML = '<option value="">ohne Schlüssel</option>' + keysForLink.map((k) => `<option value="${esc(k.key)}" ${k.key === cur ? 'selected' : ''}>🔑 ${esc(k.name)}</option>`).join('');
    } catch (_) { keysForLink = []; }
  }
  function renderConds() {
    const conds = (draft.filter && draft.filter.conds) || [];
    $('#fConds').innerHTML = conds.map((c, i) => `<div class="cond-row" data-i="${i}">
      <input class="small-input" data-c="var" list="fVarList" value="${esc(c.var)}" placeholder="Variable, z.B. bits">
      <select class="small-input" data-c="op">${Object.entries(OP_LABEL).map(([k, l]) => `<option value="${k}" ${k === c.op ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
      <input class="small-input" data-c="value" value="${esc(c.value)}" placeholder="Wert" ${['leer', 'nichtleer'].includes(c.op) ? 'hidden' : ''}>
      <button type="button" class="btn small sec" data-del>✕</button></div>`).join('');
  }
  async function updateWsUi() {
    const src = $('#fSource').value;
    const ws = src !== 'link';
    $('#fWsEventRow').hidden = !ws;
    $('#fWsTestRow').hidden = !ws;
    $('#fFilterBox').hidden = false; // Bedingungen gibt es für WebSocket und Link (ohne Bedingung = „sonst“)
    $('#fLinkNameRow').hidden = src === 'ws';
    updateFeedBox();
    updateLinkInfo();
    $('.sb-link').hidden = src === 'ws';
    loadLinkKeys();
    if (!ws) {
      // Bedingungen für Link-Alerts: Vorschläge aus den zuletzt mitgeschickten Parametern
      $('#fVarList').innerHTML = Object.keys((draft && draft.lastVars) || {}).map((k) => `<option value="${esc(k)}"></option>`).join('');
      renderLastVars();
      if (draft) { if (!filling) readEditor(); renderTestFields(); }
      return;
    }
    await loadWsTypes();
    const t = $('#fWsEvent').value.trim();
    if (t && (!wsTypes.length || wsTypes.includes(t))) {
      try {
        const en = await libEntry(t);
        $('#fVarList').innerHTML = en.vars.map((v) => `<option value="${esc(v.path)}">${esc(v.example || '')}</option>`).join('');
      } catch (_) { /* egal */ }
    }
    renderLastVars();
    if (draft) { if (!filling) readEditor(); renderTestFields(); }
  }
  /** Passendes Streamer.bot-Ereignis erraten: __source / triggerName aus den Variablen, sonst eindeutiger Alert-Name */
  async function guessWsEvent(d) {
    await loadWsTypes();
    const types = wsTypes || [];
    const lv = d.lastVars || {};
    const low = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (lv.__source) { const t = types.find((x) => low(x) === low(lv.__source)); if (t) return t; }
    if (lv.triggerName && lv.triggerCategory) {
      const want = low(`${String(lv.triggerCategory).split('/')[0]}${lv.triggerName}`);
      const t = types.find((x) => low(x) === want);
      if (t) return t;
    }
    const n = low(d.name);
    if (!n) return '';
    const hits = types.filter((x) => low(x.split('.')[1]) === n || low(x) === n);
    return hits.length === 1 ? hits[0] : '';
  }
  $('#fSource').addEventListener('change', async () => {
    readEditor();
    $('#fWsGuess').hidden = true;
    if (draft.source !== 'link' && !draft.wsEvent) {
      const t = await guessWsEvent(draft);
      if (t) { draft.wsEvent = t; $('#fWsEvent').value = t; $('#fWsGuess').hidden = false; }
    }
    updateWsUi();
    setDirty(true);
  });
  $('#fWsEvent').addEventListener('change', () => { $('#fWsGuess').hidden = true; readEditor(); updateWsUi(); setDirty(true); });
  $('#fCondAdd').onclick = () => {
    readEditor();
    draft.filter.conds.push({ var: '', op: 'gleich', value: '' });
    renderConds();
    $('#fConds .cond-row:last-child [data-c=var]').focus();
  };
  $('#fConds').addEventListener('click', (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    readEditor();
    draft.filter.conds.splice(Number(b.closest('.cond-row').dataset.i), 1);
    renderConds();
    setDirty(true);
  });
  /** Bedingung: nach der Wahl der Variable den Wert eintragen (letztes Ereignis, sonst Beispielwert) – nur bei leerem Wertfeld */
  function prefillCond(row) {
    const v = $('[data-c=var]', row).value.trim();
    const val = $('[data-c=value]', row);
    if (!v || val.value !== '') return;
    const en = draft && draft.wsEvent && sbLibCache[draft.wsEvent];
    const meta = en && en.vars.find((x) => x.path === v);
    const lv = draft && draft.lastVars && draft.lastVars[v];
    const ex = meta && meta.example !== undefined && meta.example !== '' ? meta.example : lv;
    if (ex !== undefined && ex !== null && ex !== '') { val.value = String(ex); readEditor(); }
  }
  $('#fConds').addEventListener('change', (e) => {
    if (e.target.dataset.c === 'op') $('[data-c=value]', e.target.closest('.cond-row')).hidden = ['leer', 'nichtleer'].includes(e.target.value);
    if (e.target.dataset.c === 'var') prefillCond(e.target.closest('.cond-row'));
    setDirty(true);
  });
  $('#fConds').addEventListener('input', (e) => {
    if (e.target.dataset.c !== 'var') return;
    const en = draft && draft.wsEvent && sbLibCache[draft.wsEvent];
    if (en && en.vars.some((x) => x.path === e.target.value.trim())) prefillCond(e.target.closest('.cond-row'));
  });
  $('#fWsTest').onclick = async () => {
    try {
      const r = await api('POST', '/api/alerts/ws-test', { alert: readEditor() });
      const why = r.results.length ? ` – ${r.results.map((x) => `${x.text}: ${x.value} ${x.ok ? '✓' : '✗'}`).join(' · ')}${r.invert ? ' (alles außer)' : ''}` : '';
      $('#fWsResult').innerHTML = `${r.from === 'ereignis' ? `Letztes echtes Ereignis (${fmtAgo(r.at)})` : 'Beispielwerte (noch kein echtes Ereignis gespeichert)'}: `
        + `<b class="${r.match ? 'ok-text' : 'bad-text'}">${r.match ? '✓ würde auslösen' : '✗ würde nicht auslösen'}</b>${esc(why)}`;
      (r.warnings || []).forEach((w) => toast(w, 'warn'));
      previewPlay(r.alert);
    } catch (e) { fail(e); }
  };

  function renderTestFields() {
    const keys = templateKeys();
    const box = $('#testFields');
    const last = draft.lastVars || {};
    const known = knownValues();
    // leer = echte Werte (letzter Aufruf bzw. letztes Ereignis) – grau als Platzhalter
    box.innerHTML = keys.map((k) => {
      const v = draft.testVars[k] ?? '';
      return `<label><code>{${esc(k)}}</code><input data-key="${esc(k)}" value="${esc(v)}" placeholder="${esc(known[k] ?? '')}"></label>`;
    }).join('');
    renderVars();
    $('#testHint').textContent = keys.length
      ? 'Testwerte werden mit dem Alert gespeichert.'
      : 'Text-Vorlage und HTML-Parameter enthalten keine Variablen – füge z.B. {user} ein, dann erscheinen hier Testfelder.';
    $('#useLastBtn').hidden = !(keys.length && draft.lastVars && keys.some((k) => k in last));
  }

  function renderLastVars() {
    const lv = draft.lastVars || {};
    const ws = draft.source !== 'link' && draft.wsEvent && sbLibCache[draft.wsEvent];
    const libVars = ws ? sbLibCache[draft.wsEvent].vars : [];
    $('#lastVarsBox').hidden = !draft.lastVars && !libVars.length;
    if ($('#lastVarsBox').hidden) return;
    $('#lastVarsAt').textContent = draft.lastVarsAt ? `(${fmtAgo(draft.lastVarsAt)})` : ws ? `(${draft.wsEvent})` : '';
    const f = $('#varFilter').value.trim().toLowerCase();
    const meta = Object.fromEntries(libVars.map((v) => [v.path, v]));
    const removed = new Set(draft.__removed || []);
    const added = new Set(draft.__added || []);
    const keys = [...new Set([...Object.keys(lv), ...libVars.map((v) => v.path), ...removed])].sort((a, b) => a.localeCompare(b));
    $('#lastVarsTable').innerHTML = keys
      .filter((k) => !f || k.toLowerCase().includes(f) || String(lv[k] ?? '').toLowerCase().includes(f))
      .map((k) => {
        const m = meta[k];
        const tags = `${m && m.doc ? '<span class="tag">Doku</span>' : ''}${m && m.seen ? '<span class="tag ok">gesehen</span>' : ''}${added.has(k) ? '<span class="tag new">neu</span>' : ''}${removed.has(k) ? '<span class="tag bad">weggefallen</span>' : ''}`;
        return `<tr data-key="${esc(k)}" class="${removed.has(k) ? 'removed' : ''}"><td><button type="button" class="var-btn">{${esc(k)}}</button> ${tags}</td><td>${esc(lv[k] ?? (m ? m.example : ''))}</td></tr>`;
      }).join('');
    markUsedVars();
  }
  function markUsedVars() {
    const used = new Set([...placeholders($('#fText').value), ...placeholders($('#fHtmlParams').value), ...placeholders($('#fFeedText').value)]);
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
    const vars = { ...knownValues() };
    for (const k of templateKeys()) {
      const t = draft.testVars[k];
      if (t !== undefined && t !== null && t !== '') vars[k] = t;
      else if (!(k in vars)) vars[k] = '';
    }
    return vars;
  }

  $('#previewBtn').onclick = async () => {
    try {
      await ensureLib();
      const r = await api('POST', '/api/alerts/render', { alert: readEditor(), vars: testVars() });
      (r.warnings || []).forEach((w) => toast(w, 'warn'));
      previewPlay(r.alert);
    } catch (e) { fail(e); }
  };
  $('#liveBtn').onclick = async () => {
    try {
      await ensureLib();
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
      const r = await api('POST', '/api/alerts/save', { originalName: isNew ? null : selected, alert: draft, infoId: draft.__infoId || null });
      setDirty(false);
      toast(`„${r.alert.name}“ gespeichert`);
      if (r.overlaps && r.overlaps.length) toast(`⚠ Kann gleichzeitig mit ${r.overlaps.map((o) => `„${o.name}“ (${o.filter})`).join(', ')} auslösen – siehe Warnungen`, 'warn', 9000);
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

  // ---------------- Neue Ereignisse: „Neu von Streamer.bot“ (WebSocket) und „Empfangen, aber nicht angelegt“ (Link/C#)
  let unkSig = '';
  function renderUnknown(u) {
    u = u && !Array.isArray(u) ? u : { link: [], ws: [], count: 0 };
    const sig = JSON.stringify([u.link.map((x) => [x.id, x.count]), u.ws.map((x) => [x.id, x.count])]);
    if (sig === unkSig) return;
    unkSig = sig;
    const row = (x, kind) => `<li data-kind="${kind}" data-id="${esc(x.id)}">
        <span class="nm"><b>${esc(x.id)}</b><br><small>${esc(fmtAgo(x.at))} · ${x.count}× · ${Object.keys(x.vars || {}).length} Variablen</small></span>
        <button class="btn small" data-act="create">${kind === 'ws' ? 'Alert anlegen' : 'Anlegen'}</button>
        <button class="btn small sec" data-act="confirm" title="Bestätigen – nicht mehr vorschlagen">✓</button>
      </li>`;
    $('#unknownWsBox').hidden = !u.ws.length;
    $('#unknownWsList').innerHTML = u.ws.map((x) => row(x, 'ws')).join('');
    $('#unknownBox').hidden = !u.link.length;
    $('#unknownList').innerHTML = u.link.map((x) => row(x, 'link')).join('');
  }
  /** Alert aus einem neuen Ereignis anlegen (WebSocket: Quelle, Trigger und Variablen; Link: Name und Variablen) */
  function createFromUnknown(kind, id, vars, at) {
    location.hash = 'alerts';
    if (kind === 'ws') {
      const [src, ev] = id.split('.');
      let name = slugify(ev);
      if (alerts.some((a) => a.name === name)) name = slugify(`${src}-${ev}`);
      newAlert({ name, text: '', source: 'ws', wsEvent: id, lastVars: vars || {}, lastVarsAt: at || null, __fromEvent: true });
    } else {
      newAlert({ name: id, text: vars && 'user' in vars ? '**{user}**' : '', lastVars: vars || {}, lastVarsAt: at || null, __fromEvent: true });
    }
    const box = $('#lastVarsBox');
    if (!box.hidden) box.open = true;
  }
  const CONFIRM_HINT = 'Kommt nicht wieder. Zu finden unter Verwaltung → Streamer.bot → Bestätigte Ereignisse – dort kannst du später doch noch einen Alert anlegen.';
  async function unknownAct(act, kind, id) {
    try {
      const r = await api('POST', '/api/unknown', { act, kind, id });
      unkSig = '';
      renderUnknown(r);
      renderConfirmed(r.confirmed);
      refreshState();
    } catch (e) { fail(e); }
  }
  $('#tab-alerts').addEventListener('click', (e) => {
    const b = e.target.closest('#unknownList button, #unknownWsList button');
    if (!b) return;
    const li = b.closest('li');
    const { kind, id } = li.dataset;
    const list = (srv.unknown && srv.unknown[kind]) || [];
    const x = list.find((y) => y.id === id) || {};
    if (b.dataset.act === 'confirm') {
      if (!confirm(`„${id}“ bestätigen?\n\n${CONFIRM_HINT}`)) return;
      return unknownAct('confirm', kind, id);
    }
    createFromUnknown(kind, id, x.vars, x.at);
  });
  // Bestätigte Ereignisse (Verwaltung → Streamer.bot)
  async function loadConfirmed() {
    try { renderConfirmed((await api('GET', '/api/unknown')).confirmed); } catch (_) { /* egal */ }
  }
  let confirmedData = [];
  function renderConfirmed(list) {
    confirmedData = list || [];
    if (!$('#sbConfirmed')) return;
    $('#sbConfirmed').innerHTML = confirmedData.length ? `<table class="dev-table"><tr><th>Ereignis</th><th>Weg</th><th>Bestätigt</th><th>Zuletzt empfangen</th><th></th></tr>${confirmedData.map((c) => `
      <tr data-kind="${c.kind}" data-id="${esc(c.id)}"><td><b>${esc(c.id)}</b> <small class="hint">${Object.keys(c.vars || {}).length} Variablen</small></td>
        <td>${c.kind === 'ws' ? 'WebSocket' : 'C#/Link'}</td><td>${esc(fmtAgo(c.confirmedAt))}</td><td>${c.lastAt ? esc(fmtAgo(c.lastAt)) + ` · ${c.count || 0}×` : '–'}</td>
        <td class="btn-row"><button class="btn small" data-act="create">Alert anlegen</button><button class="btn small sec" data-act="unconfirm" title="Beim nächsten Empfang wieder als neu melden">Entfernen</button></td></tr>`).join('')}</table>`
      : '<p class="hint">Noch nichts bestätigt.</p>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#sbConfirmed button[data-act]');
    if (!b) return;
    const tr = b.closest('tr');
    const c = confirmedData.find((x) => x.kind === tr.dataset.kind && x.id === tr.dataset.id) || {};
    if (b.dataset.act === 'unconfirm') return unknownAct('unconfirm', tr.dataset.kind, tr.dataset.id);
    createFromUnknown(tr.dataset.kind, tr.dataset.id, c.vars, c.lastAt);
  });

  // ================================================================ Medien
  const MOPEN_KEY = 'alertServer.mediaOpen';
  let mediaOpen = new Set();
  try { mediaOpen = new Set(JSON.parse(localStorage.getItem(MOPEN_KEY) || '[]')); } catch (_) { /* egal */ }
  const mediaSel = new Set(); // angehakte Dateien
  const keepOpen = () => { try { localStorage.setItem(MOPEN_KEY, JSON.stringify([...mediaOpen])); } catch (_) { /* egal */ } };
  const openPath = (folder) => { let acc = ''; for (const seg of folder ? folder.split('/') : []) { acc = acc ? `${acc}/${seg}` : seg; mediaOpen.add(acc); } keepOpen(); };
  const folderOptions = (extra = '') => `<option value="">📁 Hauptordner</option>${mediaFolders.map((d) => `<option value="${esc(d.name)}">${'\u00a0\u00a0'.repeat(d.name.split('/').length)}📁 ${esc(d.name)}</option>`).join('')}${extra}`;

  function renderMediaTable() {
    $('#uploadLimit').textContent = `Video, Sound, Bild, HTML oder CSS (für Widgets) · max. ${info.maxUploadMb} MB pro Datei · für Transparenz: WebM (VP9 mit Alpha)`;
    const names = new Set(mediaFiles.map((f) => f.name));
    [...mediaSel].forEach((n) => { if (!names.has(n)) mediaSel.delete(n); });
    const keep = (sel, extra) => { const v = sel.value; sel.innerHTML = folderOptions(extra); sel.value = v; if (sel.selectedIndex < 0) sel.value = ''; };
    keep($('#upTarget'));
    keep($('#mediaMoveTo'), '<option value="/neu">➕ Neuer Ordner …</option>');
    $('#mediaEmpty').hidden = mediaFiles.length + mediaFolders.length > 0;
    const chips = (f) => {
      const c = [
        ...f.usedBy.map((n) => `<span class="chip">${esc(n)}</span>`),
        ...(f.usedByFolder || []).map((n) => `<span class="chip" title="Der Alert nutzt den ganzen Ordner">📁 ${esc(n)}</span>`),
        ...(f.usedByWidgets || []).map((n) => `<span class="chip chip-w" title="Widget-Einstellung">🧩 ${esc(n)}</span>`),
        ...(f.usedByOverlays || []).map((n) => `<span class="chip chip-w" title="Medium im Overlay">🎞️ ${esc(n)}</span>`),
        ...(f.usedByViews || []).map((n) => `<span class="chip chip-w" title="Webansicht">📱 ${esc(n)}</span>`),
      ];
      return c.length ? c.join(' ') : '<span class="hint">–</span>';
    };
    const fileRow = (f, depth) => {
      let thumb;
      if (f.kind === 'video') thumb = `<video class="thumb checker" data-src="${esc(f.src)}#t=0.5" preload="metadata" muted></video>`;
      else if (f.kind === 'image') thumb = `<img class="thumb checker" data-src="${esc(f.src)}" alt="" draggable="false">`;
      else thumb = `<div class="thumb audio">${f.kind === 'html' ? '🧩' : f.kind === 'css' ? '🎨' : '🔊'}</div>`;
      return `<tr class="file" draggable="true" data-name="${esc(f.name)}" data-parent="${esc(f.folder)}" style="--d:${depth}">
        <td class="sel"><input type="checkbox" data-sel="${esc(f.name)}" ${mediaSel.has(f.name) ? 'checked' : ''} title="Auswählen"></td>
        <td class="ind" data-act="view">${thumb}</td>
        <td><b>${esc(fileBase(f.name))}</b>${f.folder ? `<br><small class="mp-path">📁 ${esc(f.folder)}</small>` : ''}${f.warning ? `<br><span class="warn-icon">⚠️ ${esc(f.warning)}</span>` : ''}</td>
        <td>${fmtSize(f.size)}</td>
        <td>${chips(f)}</td>
        <td class="actions">
          <button class="btn small sec" data-act="view">▶</button>
          <button class="btn small sec" data-act="rename">Umbenennen</button>
          <button class="btn small danger" data-act="delete">Löschen</button>
        </td>
      </tr>`;
    };
    const dirRow = (d, depth) => {
      const u = (mediaFolders.find((x) => x.name === d.path) || {}).usedBy || [];
      return `<tr class="dir" draggable="true" data-dir="${esc(d.path)}" data-parent="${esc(fileDir(d.path))}" style="--d:${depth}">
        <td class="sel"><input type="checkbox" data-seldir="${esc(d.path)}" ${d.all.length ? '' : 'disabled'} title="Alle Dateien in diesem Ordner auswählen"></td>
        <td class="ind" colspan="2" data-act="toggle"><span class="mp-tw"></span>📁 <b>${esc(d.name)}</b> <small>${d.all.length ? nDateien(d.all.length) : 'leer'}</small></td>
        <td>${d.all.length ? fmtSize(d.all.reduce((n, f) => n + f.size, 0)) : ''}</td>
        <td>${u.length ? u.map((n) => `<span class="chip" title="Der Alert nutzt den ganzen Ordner">${esc(n)}</span>`).join(' ') : ''}</td>
        <td class="actions">
          <button class="btn small sec" data-act="upload" title="Dateien in diesen Ordner hochladen">⬆</button>
          <button class="btn small sec" data-act="newdir" title="Unterordner anlegen">＋📁</button>
          <button class="btn small sec" data-act="renamedir">Umbenennen</button>
          <button class="btn small danger" data-act="deletedir" ${d.all.length ? 'disabled title="Nur leere Ordner lassen sich löschen"' : ''}>Löschen</button>
        </td>
      </tr>`;
    };
    const rows = (n, depth) => [...n.dirs.values()].map((d) => dirRow(d, depth) + rows(d, depth + 1)).join('') + n.files.map((f) => fileRow(f, depth)).join('');
    const root = mediaTree(mediaFiles, 'alle');
    $('#mediaTable').innerHTML = (mediaFolders.length ? `<tr class="dir root" data-dir=""><td></td><td colspan="5">📁 <b>Hauptordner</b> <small>Dateien oder Ordner hierher ziehen, um sie aus einem Ordner herauszuholen</small></td></tr>` : '') + rows(root, 0);
    mediaVisibility();
  }
  /** Zeilen nach aufgeklappten Ordnern bzw. Suche zeigen; Vorschaubilder erst laden, wenn sie zu sehen sind */
  function mediaVisibility() {
    const q = $('#mediaSearch').value.trim().toLowerCase();
    $('#mediaTable').classList.toggle('searching', !!q);
    const shown = (folder) => { let acc = ''; for (const seg of folder ? folder.split('/') : []) { acc = acc ? `${acc}/${seg}` : seg; if (!mediaOpen.has(acc)) return false; } return true; };
    let hits = 0;
    $$('#mediaTable tr').forEach((tr) => {
      const isDir = tr.classList.contains('dir');
      tr.hidden = q ? isDir || !tr.dataset.name.toLowerCase().includes(q) : !shown(tr.dataset.parent || '');
      if (isDir) tr.classList.toggle('open', mediaOpen.has(tr.dataset.dir));
      if (!tr.hidden) { hits++; $$('[data-src]', tr).forEach((m) => { m.src = m.dataset.src; m.removeAttribute('data-src'); }); }
    });
    $('#mediaNoHit').hidden = !q || hits > 0;
    mediaBulk();
  }
  function mediaBulk() {
    $('#mediaBulk').hidden = !mediaSel.size;
    $('#mediaBulkN').textContent = `${mediaSel.size} ausgewählt`;
    $$('#mediaTable [data-seldir]').forEach((i) => {
      const all = mediaFiles.filter((f) => f.name.startsWith(`${i.dataset.seldir}/`));
      const n = all.filter((f) => mediaSel.has(f.name)).length;
      i.checked = n > 0 && n === all.length;
      i.indeterminate = n > 0 && n < all.length;
    });
  }
  $('#mediaSearch').addEventListener('input', mediaVisibility);
  $('#mediaTable').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.sel !== undefined) { if (t.checked) mediaSel.add(t.dataset.sel); else mediaSel.delete(t.dataset.sel); }
    if (t.dataset.seldir !== undefined) {
      mediaFiles.filter((f) => f.name.startsWith(`${t.dataset.seldir}/`)).forEach((f) => { if (t.checked) mediaSel.add(f.name); else mediaSel.delete(f.name); });
      $$('#mediaTable [data-sel]').forEach((i) => (i.checked = mediaSel.has(i.dataset.sel)));
    }
    mediaBulk();
  });
  $('#mediaUnsel').onclick = () => { mediaSel.clear(); $$('#mediaTable [data-sel]').forEach((i) => (i.checked = false)); mediaBulk(); };

  /** Ordner anlegen (Name per Rückfrage); gibt den Pfad zurück oder null */
  async function newFolder(parent = '') {
    const n = prompt(parent ? `Neuer Unterordner in „${parent}“:` : 'Neuer Ordner (mit „/“ auch gleich Unterordner, z. B. Raids/Gross):');
    if (!n || !n.trim()) return null;
    const r = await api('POST', '/api/media/folder', { action: 'create', name: parent ? `${parent}/${n}` : n, strict: true });
    openPath(fileDir(r.name));
    return r.name;
  }
  async function moveMedia(names, folder) {
    names = names.filter((n) => fileDir(n) !== folder);
    if (!names.length) return;
    const r = await api('POST', '/api/media/move', { names, folder });
    openPath(folder);
    mediaSel.clear();
    await mediaChanged();
    if (r.moved.length) toast(`${nDateien(r.moved.length)} nach „${folder || 'Hauptordner'}“ verschoben – Verweise wurden angepasst`);
    r.failed.slice(0, 5).forEach((x) => toast(`${fileBase(x.name)}: ${x.error}`, 'err', 8000));
  }
  async function moveFolder(from, parent) {
    if (fileDir(from) === parent || from === parent) return;
    const r = await api('POST', '/api/media/folder', { action: 'rename', from, to: [parent, fileBase(from)].filter(Boolean).join('/') });
    openPath(parent);
    await mediaChanged();
    toast(`Ordner verschoben: ${r.name} – Verweise wurden angepasst`);
  }
  $('#mediaNewDir').onclick = async () => { try { if (await newFolder()) await loadMedia(); } catch (e) { fail(e); } };
  $('#mediaMove').onclick = async () => {
    try {
      let to = $('#mediaMoveTo').value;
      if (to === '/neu') { to = await newFolder(); if (!to) return; }
      const names = [...mediaSel];
      if (names.every((n) => fileDir(n) === to)) return toast('Die Auswahl liegt schon in diesem Ordner', 'warn');
      await moveMedia(names, to);
    } catch (e) { fail(e); }
  };

  $('#mediaTable').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const tr = el.closest('tr');
    const dir = tr.dataset.dir;
    try {
      if (dir !== undefined) {
        if (act === 'toggle') {
          if (mediaOpen.has(dir)) mediaOpen.delete(dir); else mediaOpen.add(dir);
          keepOpen();
          return mediaVisibility();
        }
        if (act === 'upload') { $('#upTarget').value = dir; return $('#fileInput').click(); }
        if (act === 'newdir') { const n = await newFolder(dir); if (!n) return; }
        if (act === 'renamedir') {
          const to = prompt('Neuer Name des Ordners:', fileBase(dir));
          if (!to || !to.trim() || to === fileBase(dir)) return;
          const r = await api('POST', '/api/media/folder', { action: 'rename', from: dir, to: [fileDir(dir), to].filter(Boolean).join('/') });
          mediaOpen = new Set([...mediaOpen].map((p) => (p === dir || p.startsWith(`${dir}/`) ? r.name + p.slice(dir.length) : p)));
          keepOpen();
          toast(`Ordner umbenannt in „${r.name}“ – Verweise wurden angepasst`);
        }
        if (act === 'deletedir') {
          const u = (mediaFolders.find((x) => x.name === dir) || {}).usedBy || [];
          if (!confirm(`Leeren Ordner „${dir}“ löschen?${u.length ? `\n\nEr ist als ganzer Ordner gewählt in: ${u.join(', ')} – wird dort entfernt.` : ''}`)) return;
          await api('POST', '/api/media/folder', { action: 'delete', name: dir });
          toast(`Ordner „${dir}“ gelöscht`);
        }
        return await mediaChanged();
      }
      const name = tr.dataset.name;
      const f = mediaFiles.find((x) => x.name === name);
      if (!f) return;
      if (act === 'view') return openMediaDialog(f);
      const wu = f.usedByWidgets || [];
      const ou = f.usedByOverlays || [];
      const vu = f.usedByViews || [];
      if (act === 'rename') {
        const to = prompt('Neuer Dateiname:', fileBase(f.name));
        if (!to || to === fileBase(f.name)) return;
        const r = await api('POST', '/api/media/rename', { from: f.name, to: [f.folder, to].filter(Boolean).join('/') });
        toast(`Umbenannt in „${r.name}“${f.usedBy.length || wu.length || ou.length || vu.length ? ' – Verweise wurden angepasst' : ''}`);
      } else if (act === 'delete') {
        let msg = `„${f.name}“ wirklich löschen?`;
        if (f.usedBy.length || wu.length || ou.length || vu.length) {
          msg = `„${f.name}“ wird verwendet:`;
          if (f.usedBy.length) msg += `\n• Alerts: ${f.usedBy.join(', ')} – die Datei wird dort entfernt`;
          if (ou.length) msg += `\n• Overlays: ${ou.join(', ')} – das Medium wird dort entfernt`;
          if (wu.length) msg += `\n• Widget-Einstellungen:\n  - ${wu.join('\n  - ')}\n  (der Name bleibt dort stehen, das Feld zeigt dann „Datei fehlt“)`;
          if (vu.length) msg += `\n• Webansichten:\n  - ${vu.join('\n  - ')}\n  (der Name bleibt dort stehen)`;
          msg += '\n\nTrotzdem löschen?';
        }
        if (!confirm(msg)) return;
        await api('POST', '/api/media/delete', { name: f.name });
        toast(`„${f.name}“ gelöscht`);
      }
      await mediaChanged();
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
    else if (f.kind === 'css') {
      body.innerHTML = '<pre class="dlg-css">…</pre><p class="hint">CSS-Datei für Widgets (Medien-Feld mit <code>accept: ["css"]</code>) – in Alerts nicht wählbar.</p>';
      fetch(f.src).then((r) => r.text()).then((t) => { const pre = $('.dlg-css', body); if (pre) pre.textContent = t.slice(0, 200000); }).catch(() => {});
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
  // Ziehen auf die Seite: Dateien/Ordner vom PC hochladen, Zeilen der Tabelle verschieben
  const DRAG = 'application/x-alert-media';
  const dz = $('#dropzone');
  const mtab = $('#tab-media');
  const dropDir = (e) => { const tr = e.target.closest('#mediaTable tr'); return tr ? tr.dataset.dir ?? tr.dataset.parent : null; };
  function markDrop(e) {
    const own = e && e.dataTransfer.types.includes(DRAG);
    const dir = e ? dropDir(e) : null;
    $$('#mediaTable tr.dir').forEach((tr) => tr.classList.toggle('over', dir !== null && tr.dataset.dir === dir));
    dz.classList.toggle('over', !!e && !own && dir === null);
  }
  mtab.addEventListener('dragstart', (e) => {
    const tr = e.target.closest && e.target.closest('#mediaTable tr');
    if (!tr) return;
    const names = tr.dataset.name ? (mediaSel.has(tr.dataset.name) ? [...mediaSel] : [tr.dataset.name]) : [];
    e.dataTransfer.setData(DRAG, JSON.stringify({ names, dir: tr.dataset.dir }));
    e.dataTransfer.effectAllowed = 'move';
  });
  mtab.addEventListener('dragover', (e) => { e.preventDefault(); markDrop(e); });
  mtab.addEventListener('dragleave', (e) => { if (!mtab.contains(e.relatedTarget)) markDrop(null); });
  mtab.addEventListener('dragend', () => markDrop(null));
  mtab.addEventListener('drop', async (e) => {
    e.preventDefault();
    const dir = dropDir(e);
    markDrop(null);
    try {
      const own = e.dataTransfer.getData(DRAG);
      if (own) {
        if (dir === null) return;
        const d = JSON.parse(own);
        if (d.dir) await moveFolder(d.dir, dir); else await moveMedia(d.names, dir);
        return;
      }
      const list = await dropEntries(e.dataTransfer);
      await uploadFiles(list, dir ?? $('#upTarget').value);
    } catch (err) { fail(err); }
  });
  /** Gezogene Dateien und Ordner (mit Unterordnern) als [{ file, rel }] – die Einträge müssen vor dem ersten await geholt werden */
  async function dropEntries(dt) {
    const plain = [...dt.files].map((file) => ({ file, rel: file.name }));
    const entries = [...(dt.items || [])].filter((i) => i.kind === 'file').map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
    if (!entries.length || entries.some((x) => !x)) return plain;
    const out = [];
    const walk = async (en, prefix) => {
      if (en.isFile) {
        const file = await new Promise((ok, no) => en.file(ok, no));
        out.push({ file, rel: prefix + file.name });
        return;
      }
      const reader = en.createReader();
      for (;;) { // liefert höchstens 100 Einträge auf einmal
        const part = await new Promise((ok, no) => reader.readEntries(ok, no));
        if (!part.length) break;
        for (const x of part) await walk(x, `${prefix}${en.name}/`);
      }
    };
    for (const en of entries) await walk(en, '');
    return out;
  }
  for (const id of ['#fileInput', '#dirInput']) {
    $(id).addEventListener('change', (e) => {
      const list = [...e.target.files].map((file) => ({ file, rel: file.webkitRelativePath || file.name }));
      e.target.value = '';
      uploadFiles(list, $('#upTarget').value).catch(fail);
    });
  }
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

  /** list = [{ file, rel }] (rel = Pfad im hochgeladenen Ordner), target = Zielordner */
  async function uploadFiles(list, target = '') {
    const ul = $('#uploadList');
    const line = (html) => { const li = document.createElement('li'); li.innerHTML = html; ul.prepend(li); return li; };
    list = list.filter((x) => !x.rel.split('/').some((seg) => seg.startsWith('.') || /^(thumbs\.db|desktop\.ini|__macosx)$/i.test(seg)));
    const extOk = (n) => !mediaExts || !mediaExts.size || mediaExts.has((/\.[^.]+$/.exec(n) || [''])[0].toLowerCase());
    const wrong = list.filter((x) => !extOk(x.rel));
    list = list.filter((x) => extOk(x.rel));
    const uploaded = [];
    let skipped = 0;
    let rule = null; // „für alle weiteren“: ersetzen | überspringen
    const jobs = list.map((x) => ({ ...x, li: line(`<span>${esc(x.rel)} <small>(${fmtSize(x.file.size)})</small></span><progress max="1" value="0"></progress><span class="st">wartet</span>`) }));
    for (const { file, rel, li } of jobs) {
      const st = $('.st', li);
      const bar = $('progress', li);
      const setSt = (t, cls = '') => { st.textContent = t; st.className = `st ${cls}`; };
      try {
        if (file.size > info.maxUploadMb * 1048576) throw new Error(`zu groß (max. ${info.maxUploadMb} MB)`);
        const chk = await api('GET', `/api/media/check?name=${encodeURIComponent([target, rel].filter(Boolean).join('/'))}`);
        let overwrite = false;
        if (chk.exists) {
          let what = rule;
          if (!what) {
            const a = await askDialog({
              title: 'Datei existiert bereits', text: `„${chk.name}“ gibt es schon. Was soll passieren?`,
              buttons: [['ersetzen', 'Überschreiben'], ['skip', 'Überspringen', 'sec']], all: jobs.length > 1 ? 'für alle weiteren ebenso' : '',
            });
            what = a.value || 'skip';
            if (a.all) rule = what;
          }
          if (what === 'skip') { skipped++; setSt('übersprungen'); continue; }
          overwrite = true;
        }
        setSt('lädt…');
        const r = await xhrUpload(file, chk.name, overwrite, (p) => { bar.value = p; setSt(Math.round(p * 100) + ' %'); });
        bar.value = 1;
        uploaded.push(r.name);
        setSt(r.replaced ? 'ersetzt ✓' : 'fertig ✓', 'ok');
      } catch (e) {
        setSt(e.message, 'err');
        toast(`${rel}: ${e.message}`, 'err', 6000);
      }
    }
    if (wrong.length) {
      line(`<span class="wrong">Nicht hochgeladen, Dateityp nicht unterstützt: ${wrong.map((x) => esc(x.rel)).join(', ')}</span>`);
      if (!jobs.length) toast('Dateityp nicht unterstützt', 'err', 6000);
    }
    uploaded.forEach((n) => openPath(fileDir(n)));
    await mediaChanged();
    if (jobs.length > 1 || wrong.length) toast(`${nDateien(uploaded.length)} hochgeladen${skipped ? `, ${skipped} übersprungen` : ''}${wrong.length ? `, ${wrong.length} nicht unterstützt` : ''}`);
    const warned = mediaFiles.filter((f) => f.warning && uploaded.includes(f.name));
    warned.slice(0, 5).forEach((f) => toast(`${f.name}: ${f.warning}`, 'warn', 9000));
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
    renderUnknown(srv.unknown);
    renderTopPills(srv);
    if (!$('#tab-streamerbot').hidden && Date.now() - (window.__sbLast || 0) > 4000) { window.__sbLast = Date.now(); loadSb(); }
    if (!$('#tab-senders').hidden && Date.now() - (window.__sdLast || 0) > 4000) { window.__sdLast = Date.now(); loadSenders(); }
    if (!$('#tab-queue').hidden) { renderQueue(); loadSession(); }
    if (!$('#tab-widgets').hidden && Date.now() - (window.__wLast || 0) > 3000) { window.__wLast = Date.now(); loadWidgets(); }
    if (!$('#tab-chat').hidden && Date.now() - (window.__cLast || 0) > 3000) { window.__cLast = Date.now(); loadChat(); }
    if (!$('#tab-overlays').hidden && Date.now() - (window.__oLast || 0) > 5000) { window.__oLast = Date.now(); loadOverlays(); }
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
    if (histSrc === 'aktuell') {
      const items = [...srv.history, ...histExtra.filter((x) => !srv.history.some((y) => y.id === x.id))];
      $('#historyTable').innerHTML = historyRows(items);
      const total = srv.historyTotal ?? srv.history.length;
      $('#historyMore').hidden = items.length >= total;
      $('#historyInfo').textContent = total > items.length ? `${items.length} von ${total}` : '';
    }
  }
  /** replay: true = ↻ (aktueller Verlauf), 'archiv' = ▶ erneut einspielen (geladenes Archiv) */
  function historyRows(items, replay = true) {
    return items.length
      ? items.map((h) => `
        <tr data-id="${esc(h.id)}">
          <td>${fmtTime(h.at)}<br><small>${new Date(h.at).toLocaleDateString('de-DE')}</small></td>
          <td><b>${esc(h.name || '–')}</b><br><span class="src-tag">${esc(h.source)}</span></td>
          <td class="tx">${esc(plainText(h.text))}
            ${h.vars && Object.keys(h.vars).length ? `<details class="vars-detail"><summary>${Object.keys(h.vars).length} Variablen</summary><pre>${esc(JSON.stringify(h.vars, null, 1))}</pre></details>` : ''}</td>
          <td><small>${esc(h.media || '')}</small></td>
          <td><span class="status ${esc(h.status)}">${esc(h.status)}</span>${h.replays ? `<br><span class="status replay" title="Wiederholt – zuletzt ${esc(new Date(h.lastReplay).toLocaleString('de-DE'))}">↻ ${h.replays}× wiederholt · ${fmtTime(h.lastReplay)}${['wartet', 'läuft'].includes(h.replayStatus) ? ` · ${esc(h.replayStatus)}` : ''}</span>` : ''}</td>
          <td class="actions">${replay === 'archiv' ? `<button class="btn small sec" data-act="reinject" title="Erneut einspielen: wie neu empfangen durch die heutigen Alerts (live, ohne Verlaufseintrag)">▶</button>` : replay ? '<button class="btn small sec" data-act="replay" title="Erneut abspielen (live)">↻</button>' : ''}</td>
        </tr>`).join('')
      : '<tr><td colspan="6" class="hint">Noch keine Alerts.</td></tr>';
  }
  // ---------------- Verlauf und Archiv: Umschalter „Aktuell | Geladen“ und „mehr laden“
  let histSrc = 'aktuell';
  let histExtra = [];
  let histLoaded = [];
  let vl = null; // Zustand von /api/verlauf
  async function loadVerlauf() {
    try { vl = await api('GET', '/api/verlauf'); } catch (_) { return; }
    for (const [id, list] of [['#sbStoreSrc', 'sbevents'], ['#historySrc', 'history'], ['#sessionSrc', 'session']]) {
      const has = !!(vl.loaded && vl.loaded.lists[list] !== undefined);
      const sel = $(id);
      sel.hidden = !has;
      $('option[value=geladen]', sel).textContent = has ? `Geladen: ${new Date(vl.loaded.createdAt || 0).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : 'Geladen';
      if (!has && sel.value === 'geladen') { sel.value = 'aktuell'; sel.dispatchEvent(new Event('change')); }
    }
    const l = vl.settings.limits;
    $('#sbStoreInfo').textContent = l.sbevents ? `Obergrenze ${l.sbevents}` : 'unbegrenzt';
    if (!$('#tab-setup').hidden) renderVerlauf();
  }
  const vlList = (list, source, offset, extra = '') => api('GET', `/api/verlauf/list?list=${list}&source=${source}&offset=${offset}&limit=500${extra}`);
  $('#historySrc').addEventListener('change', async () => {
    histSrc = $('#historySrc').value;
    histExtra = [];
    histLoaded = [];
    if (histSrc === 'aktuell') return renderQueue(true);
    try {
      const r = await vlList('history', 'geladen', 0);
      histLoaded = r.items;
      $('#historyTable').innerHTML = historyRows(histLoaded, 'archiv');
      $('#historyMore').hidden = histLoaded.length >= r.total;
      $('#historyInfo').textContent = `Archiv · ${r.total} Einträge`;
    } catch (e) { fail(e); }
  });
  $('#historyMore').onclick = async () => {
    try {
      if (histSrc === 'geladen') {
        const r = await vlList('history', 'geladen', histLoaded.length);
        histLoaded.push(...r.items);
        $('#historyTable').innerHTML = historyRows(histLoaded, 'archiv');
        $('#historyMore').hidden = histLoaded.length >= r.total;
      } else {
        const r = await vlList('history', 'aktuell', srv.history.length + histExtra.length);
        histExtra.push(...r.items);
        renderQueue(true);
      }
    } catch (e) { fail(e); }
  };

  $('#queueList').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=remove]');
    if (!b) return;
    await api('POST', '/api/queue/remove', { id: b.closest('li').dataset.id }).catch(fail);
    refreshState();
  });
  /** Ergebnis von „erneut einspielen“ anzeigen */
  function reinjectResult(r) {
    if (r.played.length) toast(`Live eingespielt (${r.via}): ${r.played.join(', ')}`);
    else toast(`${r.reason} (${r.via})${r.checks.length ? ' – ' + r.checks.map((c) => `${c.name}: ${c.sonst ? 'sonst' : `${c.filter} ${c.match ? '✓' : '✗'}`}`).join(' · ') : ''}`, 'warn', 8000);
  }
  $('#historyTable').addEventListener('click', async (e) => {
    const ri = e.target.closest('[data-act=reinject]');
    if (ri) {
      const h = histLoaded.find((x) => x.id === ri.closest('tr').dataset.id);
      if (!h) return;
      try { reinjectResult(await api('POST', '/api/reinject', { kind: 'alert', name: h.name, source: h.source, vars: h.vars || {} })); } catch (err) { fail(err); }
      refreshState();
      return;
    }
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
  /** Rahmen einer Widget-Instanz: markierter Bereich (data-layout-box) im Widget, sonst die ganze Fläche */
  function widgetRect(doc, key) {
    const frame = doc.querySelector(`iframe.widget-frame[data-key="${CSS.escape(key)}"]`);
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
  function mediaRect(doc, key) {
    const el = doc.querySelector(`.media-item[data-key="${CSS.escape(key)}"]`);
    return el ? el.getBoundingClientRect() : null;
  }
  function setWidgetPos(p) {
    widgetLayout = p;
    saveBar.refresh();
    widgetFrame().contentWindow.postMessage({ type: 'widget-layout', key: selWidget, layout: p }, location.origin);
  }
  /** Größenfelder eines dynamischen Widgets (z.B. Chat: breite/hoehe) im Formular setzen → Vorschau + Speicherleiste */
  function setWidgetSizeFields(w, bw, bh) {
    for (const [k, v] of [[w.size.w, bw], [w.size.h, bh]]) {
      const inp = $(`#wFields [data-key="${CSS.escape(k)}"]`);
      if (inp) inp.value = v;
    }
    $('#wFields').dispatchEvent(new Event('input'));
  }
  function widgetMeasure(key, m) {
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w) return;
    const row = $('#widgetLayout .geo-row');
    const dyn = !!w.size;
    const pct = dyn ? null : widgetLayout.scale;
    geoFill(row, m, { mode: dyn ? 'dynamic' : 'zoom', locked: !!widgetLayout.lock, pct });
    const over = !dyn && pct > 100.5;
    sizeWarnUi(row, $('#widgetLayout [data-warn=widget]'), over, w.sizeNote);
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
        <span class="nm">${esc(w.name)}${w.needsUpdate ? ` <span title="braucht Server ${esc(w.minServer)}">⚠️</span>` : ''}</span>
        <span class="layer-tag">${w.builtin ? 'eingebaut · ' : ''}${w.layer === 'persistent' ? 'dauerhaft' : 'Hintergrund'}</span>
      </li>`).join('');
  }
  $('#widgetList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li || li.dataset.id === selWidget) return;
    if (!saveBar.confirmLeave('Ungespeicherte Änderungen an diesem Widget verwerfen?')) return;
    stopWidgetPreview(); // die Vorschau gehört zum bisherigen Widget; das neue startet erst auf Klick
    selWidget = li.dataset.id;
    widgetFormFor = null;
    renderWidgetList();
    renderWidgetEditor();
  });

  // ---------------- Einstellungen in ausklappbaren Gruppen (Feld "group" im widget.json)
  const GROUPS_KEY = 'alertServer.openGroups';
  let openGroups = {};
  try { openGroups = JSON.parse(localStorage.getItem(GROUPS_KEY) || '{}') || {}; } catch (_) { /* egal */ }
  /** Felder ohne Gruppe oben, dann je Gruppe ein <details>; geöffnet bleibt, was zuletzt geöffnet war (Standard: erste Gruppe) */
  function groupedFields(scope, keys, fields, one, extra = () => '') {
    const blocks = [];
    for (const k of keys) {
      const g = (fields[k] && fields[k].group) || '';
      const last = blocks[blocks.length - 1];
      if (last && last.g === g) last.keys.push(k);
      else blocks.push({ g, keys: [k] });
    }
    let n = 0;
    return blocks.map((b) => {
      const inner = b.keys.map(one).join('');
      if (!b.g) return inner;
      const id = `${scope}|${b.g}`;
      const open = id in openGroups ? openGroups[id] : n === 0;
      n++;
      return `<details class="set-group" data-gid="${esc(id)}" ${open ? 'open' : ''}>
        <summary>${esc(b.g)} <small>${b.keys.length} ${b.keys.length === 1 ? 'Einstellung' : 'Einstellungen'}${extra(b.keys)}</small></summary>
        <div class="set-body">${inner}</div></details>`;
    }).join('');
  }
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (!d.classList || !d.classList.contains('set-group')) return;
    openGroups[d.dataset.gid] = d.open;
    try { localStorage.setItem(GROUPS_KEY, JSON.stringify(openGroups)); } catch (_) { /* egal */ }
  }, true);

  function fieldInput(key, f, value, prefix = 'wf', attr = 'key') {
    const id = `${prefix}-${key}`;
    const dk = `data-${attr}="${esc(key)}"`; // Felder in Listeneinträgen: data-lkey (werden nicht als oberste Felder gelesen)
    const desc = f.description ? `<span class="field-desc">${esc(f.description)}</span>` : '';
    const label = (inner) => `<label for="${id}">${esc(f.label)}${inner}${desc}</label>`;
    switch (f.type) {
      case 'checkbox':
        return `<label class="switch-row"><input type="checkbox" id="${id}" ${dk} ${value ? 'checked' : ''}> ${esc(f.label)}${desc}</label>`;
      case 'textarea':
        return label(`<textarea id="${id}" ${dk} rows="3">${esc(value)}</textarea>`);
      case 'color':
        return label(`<input type="color" id="${id}" ${dk} value="${esc(String(value).slice(0, 7))}">`);
      case 'number':
      case 'range': {
        const attrs = ['min', 'max', 'step'].filter((k) => f[k] !== undefined).map((k) => `${k}="${f[k]}"`).join(' ');
        if (f.type === 'range') {
          return label(` <b data-${attr === 'key' ? 'out' : 'lout'}="${esc(key)}">${esc(value)}</b><input type="range" id="${id}" ${dk} ${attrs} value="${esc(value)}">`);
        }
        return label(`<input type="number" id="${id}" ${dk} ${attrs} value="${esc(value)}">`);
      }
      case 'select':
        return label(`<select id="${id}" ${dk}>${(f.options || []).map((o) =>
          `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`);
      case 'media': {
        // accept filtert nach Art; ein gewählter Wert, der nicht (mehr) passt oder fehlt, bleibt sichtbar
        return label(mediaField(id, dk, value, Array.isArray(f.accept) && f.accept.length ? f.accept : null));
      }
      case 'event':
        return label(`<input id="${id}" ${dk} list="evOptions" value="${esc(value)}" placeholder="z.B. Twitch.Cheer oder follow" autocomplete="off" spellcheck="false">
          <span class="field-desc ev-hint" data-evhint>${esc(eventHint(value))}</span>`);
      case 'list':
        return listInput(key, f, value, id);
      default:
        return label(`<input id="${id}" ${dk} value="${esc(value)}">`);
    }
  }

  // ---------------- Feldtyp "event": Auswahl mit Suche + freie Eingabe (Datalist)
  let evOpts = null;
  async function loadEventOptions() {
    try { evOpts = await api('GET', '/api/widgets/event-options'); } catch (_) { return; }
    let dl = $('#evOptions');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'evOptions'; document.body.appendChild(dl); }
    const opts = [
      ...evOpts.sb.map((t) => [t, 'Streamer.bot']),
      ...evOpts.protocol.filter((t) => !evOpts.sb.includes(t)).map((t) => [t, 'Stream-Protokoll']),
      ...evOpts.alerts.filter((t) => !evOpts.protocol.includes(t)).map((t) => [t, 'Alert']),
    ];
    dl.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}" label="${esc(l)}"></option>`).join('');
    $$('[data-evhint]').forEach((h) => { const inp = h.parentElement.querySelector('input[list="evOptions"]'); if (inp) h.textContent = eventHint(inp.value); });
  }
  function eventHint(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!v.includes('.')) return 'Typ aus dem Stream-Protokoll / Alert – kein Abo nötig';
    if (evOpts && !evOpts.known.includes(v)) return '⚠️ Ereignis unbekannt – wird nicht abonniert';
    return 'Streamer.bot-Ereignis – wird nach dem Speichern abonniert';
  }
  document.addEventListener('input', (e) => {
    if (e.target.matches && e.target.matches('input[list="evOptions"]')) {
      const h = e.target.parentElement.querySelector('[data-evhint]');
      if (h) h.textContent = eventHint(e.target.value);
    }
  });

  // ---------------- showIf: Felder nur bei Bedarf (Wert bleibt erhalten); leere Gruppen verschwinden
  function showIfOk(fields, values, key, depth = 0) {
    const f = fields[key];
    if (!f || !f.showIf || depth > 10) return true;
    const ctl = f.showIf.field;
    if (!showIfOk(fields, values, ctl, depth + 1)) return false;
    const v = values[ctl];
    return f.showIf.is.some((x) => String(x) === String(v));
  }
  /** Oberste Ebene: Elemente mit data-field (Widget-Editor: Hülle .sif, Overlay: .ov-field) */
  function applyShowIf(container, fields, values) {
    const box = typeof container === 'string' ? $(container) : container;
    if (!box) return;
    for (const k of Object.keys(fields || {})) {
      if (!fields[k].showIf) continue;
      const el = box.querySelector(`[data-field="${CSS.escape(k)}"]`);
      if (el) el.hidden = !showIfOk(fields, values, k);
    }
    $$('.set-group', box).forEach((g) => {
      const kids = [...$('.set-body', g).children];
      g.hidden = kids.length > 0 && kids.every((c) => c.hidden);
    });
  }
  /** Hülle für Felder mit showIf (andere Felder bleiben unverändert wie bisher) */
  const sifWrap = (k, f, html) => (f && f.showIf ? `<div class="sif" data-field="${esc(k)}">${html}</div>` : html);

  // ---------------- Feldtyp "list": verschiebbare Liste ("rows") oder Kästen ("cards")
  const listPending = new Map(); // Element-ID -> { field, items }
  let listSeq = 0;
  function listInput(key, f, value, id) {
    const elId = `lst-${id}-${++listSeq}`;
    listPending.set(elId, { field: f, items: clone(Array.isArray(value) ? value : []) });
    const desc = f.description ? `<span class="field-desc">${esc(f.description)}</span>` : '';
    return `<div class="lst-field"><div class="lst-label">${esc(f.label)}${desc}</div>
      <div class="lst lst-${f.layout === 'cards' ? 'cards' : 'rows'}" id="${elId}" data-list="${esc(key)}"></div></div>`;
  }
  /** Nach dem Einfügen des HTML: Listen mit ihren Werten verbinden und zeichnen */
  function initLists(container) {
    const box = typeof container === 'string' ? $(container) : container;
    if (!box) return;
    $$('.lst[data-list]', box).forEach((el) => {
      const p = listPending.get(el.id);
      if (!p) return;
      listPending.delete(el.id);
      el._field = p.field;
      el._items = p.items;
      el._open = el._open || new Set();
      renderList(el);
    });
  }
  const newItemId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  function listItemTitle(f, it) {
    const t = f.itemTypes[it.type] || { label: it.type };
    const fixed = (f.items || []).find((x) => x.id === it.id);
    const tv = t.titleField && it.values ? String(it.values[t.titleField] ?? '').trim() : '';
    return tv || (fixed ? fixed.label : t.label);
  }
  function renderList(el) {
    const f = el._field;
    const items = el._items;
    const cards = f.layout === 'cards';
    const fixedIds = new Set((f.items || []).map((x) => x.id));
    const html = items.map((it, i) => {
      const t = f.itemTypes[it.type];
      if (!t) return '';
      const open = cards || el._open.has(it.id);
      const fixed = fixedIds.has(it.id);
      const typeLbl = Object.keys(f.itemTypes).length > 1 ? `<small>${esc(t.label)}</small>` : '';
      const body = Object.entries(t.fields).map(([fk, ff]) => {
        const inner = fieldInput(fk, ff, it.values ? it.values[fk] : ff.default, `${el.id}-${it.id}`, 'lkey');
        return ff.showIf ? `<div class="sif" data-lfield="${esc(fk)}">${inner}</div>` : `<div data-lfield="${esc(fk)}">${inner}</div>`;
      }).join('');
      return `<div class="lst-item${open ? ' open' : ''}${it.enabled === false ? ' off' : ''}" data-id="${esc(it.id)}">
        <div class="lst-bar">
          ${f.sortable ? `<span class="lst-grip" title="Ziehen zum Verschieben">⠿</span>
            <button type="button" class="lst-btn" data-lact="up" title="nach oben" ${i === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="lst-btn" data-lact="down" title="nach unten" ${i === items.length - 1 ? 'disabled' : ''}>▼</button>` : ''}
          ${cards ? `<span class="lst-name"><b>${esc(listItemTitle(f, it))}</b> ${typeLbl}</span>`
            : `<button type="button" class="lst-name" data-lact="open" aria-expanded="${open}"><span class="lst-caret">${open ? '▾' : '▸'}</span> <b>${esc(listItemTitle(f, it))}</b> ${typeLbl}</button>`}
          ${t.toggle ? `<label class="lst-tog" title="ein/aus"><input type="checkbox" data-lact="toggle" ${it.enabled !== false ? 'checked' : ''}></label>` : ''}
          ${!fixed && t.add ? `<button type="button" class="lst-btn" data-lact="dup" title="Verdoppeln" ${items.length >= f.max ? 'disabled' : ''}>⧉</button>
            <button type="button" class="lst-btn" data-lact="del" title="Löschen">🗑</button>` : ''}
        </div>
        ${open ? `<div class="lst-body">${body}</div>` : ''}
      </div>`;
    }).join('');
    const adds = Object.entries(f.itemTypes).filter(([, t]) => t.add);
    el.innerHTML = html + (adds.length ? `<div class="lst-add">${adds.map(([tk, t]) =>
      `<button type="button" class="btn small sec" data-lact="add" data-type="${esc(tk)}" ${items.length >= f.max ? 'disabled' : ''}>+ ${esc(t.label)}</button>`).join(' ')}
      ${items.length >= f.max ? `<small class="hint">höchstens ${f.max} Einträge</small>` : ''}</div>` : '')
      + (!items.length && !adds.length ? '<p class="hint">Keine Einträge.</p>' : '');
    $$('.lst-item', el).forEach((row) => applyItemShowIf(el, row));
    if (!el._wired) wireList(el);
  }
  function applyItemShowIf(el, row) {
    const it = el._items.find((x) => x.id === row.dataset.id);
    const t = it && el._field.itemTypes[it.type];
    if (!t) return;
    const cards = el._field.layout === 'cards';
    $$('.sif[data-lfield]', row).forEach((w) => {
      const ok = showIfOk(t.fields, it.values || {}, w.dataset.lfield);
      if (cards) { w.classList.toggle('sif-ghost', !ok); w.hidden = false; } else w.hidden = !ok; // Kästen: Felder behalten ihren Platz
    });
  }
  /** Änderung melden: Vorschau + Speicherleiste (wie ein normales Eingabefeld) */
  const listChanged = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));
  function readLField(inp) {
    if (inp.type === 'checkbox') return inp.checked;
    if (inp.type === 'number' || inp.type === 'range') return Number(inp.value);
    return inp.value;
  }
  function wireList(el) {
    el._wired = true;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-lact]');
      if (!b || b.closest('.lst') !== el || b.dataset.lact === 'toggle') return;
      e.preventDefault();
      const f = el._field;
      const items = el._items;
      const row = b.closest('.lst-item');
      const i = row ? items.findIndex((x) => x.id === row.dataset.id) : -1;
      const act = b.dataset.lact;
      if (act === 'open') { el._open.has(items[i].id) ? el._open.delete(items[i].id) : el._open.add(items[i].id); renderList(el); return; }
      if (act === 'up' && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
      else if (act === 'down' && i >= 0 && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
      else if (act === 'del' && i >= 0) items.splice(i, 1);
      else if (act === 'dup' && i >= 0 && items.length < f.max) {
        const copy = { ...clone(items[i]), id: newItemId() };
        items.splice(i + 1, 0, copy);
        el._open.add(copy.id);
      } else if (act === 'add' && items.length < f.max) {
        const t = f.itemTypes[b.dataset.type];
        if (!t) return;
        const values = {};
        for (const [fk, ff] of Object.entries(t.fields)) values[fk] = clone(ff.default);
        const it = { id: newItemId(), type: b.dataset.type, enabled: true, values };
        items.push(it);
        el._open.add(it.id);
      } else return;
      renderList(el);
      if (act === 'up' || act === 'down') { const btn = $(`.lst-item[data-id="${CSS.escape(items[act === 'up' ? i - 1 : i + 1].id)}"] [data-lact="${act}"]`, el); if (btn && !btn.disabled) btn.focus(); }
      listChanged(el);
    });
    el.addEventListener('change', (e) => {
      const tg = e.target.closest('[data-lact="toggle"]');
      if (!tg) return;
      const it = el._items.find((x) => x.id === tg.closest('.lst-item').dataset.id);
      if (!it) return;
      it.enabled = tg.checked;
      tg.closest('.lst-item').classList.toggle('off', !tg.checked);
      listChanged(el);
    });
    const onField = (e) => {
      const inp = e.target.closest('[data-lkey]');
      if (!inp) return;
      const row = inp.closest('.lst-item');
      const it = el._items.find((x) => x.id === row.dataset.id);
      if (!it) return;
      const k = inp.dataset.lkey;
      it.values = { ...(it.values || {}), [k]: readLField(inp) };
      if (inp.type === 'range') { const o = $(`[data-lout="${CSS.escape(k)}"]`, row); if (o) o.textContent = inp.value; }
      const t = el._field.itemTypes[it.type];
      if (t && t.titleField === k) { const nm = $('.lst-name b', row); if (nm) nm.textContent = listItemTitle(el._field, it); }
      applyItemShowIf(el, row);
    };
    el.addEventListener('input', onField);
    el.addEventListener('change', onField);
    // Verschieben mit Maus und Touch über den Griff
    el.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.lst-grip');
      if (!grip || grip.closest('.lst') !== el) return;
      e.preventDefault();
      const row = grip.closest('.lst-item');
      const cards = el._field.layout === 'cards';
      row.classList.add('dragging');
      const move = (ev) => {
        // am Fensterrand mitscrollen
        if (ev.clientY > window.innerHeight - 40) window.scrollBy(0, 18);
        else if (ev.clientY < 140) window.scrollBy(0, -18);
        row.style.pointerEvents = 'none';
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        row.style.pointerEvents = '';
        const target = under && under.closest('.lst-item');
        if (!target || target === row || target.parentElement !== el) return;
        const r = target.getBoundingClientRect();
        const before = cards ? ev.clientX < r.left + r.width / 2 : ev.clientY < r.top + r.height / 2;
        el.insertBefore(row, before ? target : target.nextSibling);
      };
      const up = () => {
        // am Fenster horchen: das Verschieben im DOM beendet sonst die Zeiger-Bindung
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        row.classList.remove('dragging');
        const order = $$(':scope > .lst-item', el).map((x) => x.dataset.id);
        const before = el._items.map((x) => x.id).join(',');
        el._items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
        renderList(el);
        if (before !== el._items.map((x) => x.id).join(',')) listChanged(el);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    });
  }

  function readWidgetFields(container = '#wFields') {
    const out = {};
    $$(`${container} [data-key]`).forEach((el) => {
      const k = el.dataset.key;
      if (el.type === 'checkbox') out[k] = el.checked;
      else if (el.type === 'number' || el.type === 'range') out[k] = Number(el.value);
      else out[k] = el.value;
    });
    // Listen (Feldtyp "list"): Wert ist das Array des Editors (Felder darin haben data-lkey)
    $$(`${container} .lst[data-list]`).forEach((el) => { if (el._items) out[el.dataset.list] = clone(el._items); });
    return out;
  }
  $('#wFields').addEventListener('input', (e) => {
    if (e.target.type === 'range') {
      const out = $(`[data-out="${e.target.dataset.key}"]`, $('#wFields'));
      if (out) out.textContent = e.target.value;
    }
    // Vorschau zeigt Änderungen sofort (gespeichert wird über die Speicherleiste)
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w) return;
    const vals = { ...w.settings, ...readWidgetFields() };
    applyShowIf('#wFields', w.fields, vals);
    widgetFrame().contentWindow.postMessage({ type: 'widget-settings', key: w.id, settings: vals }, location.origin);
  });
  $('#wFields').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') $('#wFields').dispatchEvent(new Event('input'));
  });

  function renderWidgetNotes(w) {
    $('#wNotes').innerHTML = [
      w.help ? `<a class="btn small sec" href="${esc(w.help)}" target="_blank" rel="noopener">ℹ️ Anleitung</a>` : '',
      w.needsUpdate ? `<span class="hint warn">⚠️ Dieses Widget braucht Server ${esc(w.minServer)} – du hast ${esc(info.version)}. Bitte den Server aktualisieren, sonst fehlen ihm Funktionen.</span>` : '',
      offerHtml(w.id),
    ].filter(Boolean).join(' ');
    $('#wNotes').hidden = !$('#wNotes').innerHTML;
  }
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
    const used = w.usedIn || [];
    $('#wUsedIn').innerHTML = used.length
      ? `In Overlays: ${used.map((u) => `<a href="#overlays" data-ov="${esc(u.name)}">${esc(u.name)}</a>${u.count > 1 ? ` (${u.count}×)` : ''}`).join(', ')}`
      : 'In keinem Overlay – im Tab <a href="#overlays">Overlays</a> hinzufügen oder einzeln über die Adresse unten einbinden.';
    $('#wStart').hidden = !!w.alwaysOn;
    $('#wStop').hidden = !!w.alwaysOn;
    $('#wStartBox').hidden = !!w.alwaysOn;
    $('#wDelete').hidden = !!w.builtin;
    $('#wTitle').textContent = w.name;
    $('#wDesc').textContent = [w.description, w.version && `Version ${w.version}`, w.author && `von ${w.author}`, `Ordner: widgets/${w.id}`].filter(Boolean).join(' · ');
    $('#wStartData').value = JSON.stringify(w.lastStartData || w.startData || {}, null, 1);
    const sd = Object.entries(w.startData || {}).slice(0, 3).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
    $('#wStartExample').textContent = `${pubBase()}/widget/${w.id}/start${sd ? '?' + sd : ''}`;
    const keys = Object.keys(w.fields || {});
    $('#wFields').innerHTML = groupedFields(w.id, keys, w.fields, (k) => sifWrap(k, w.fields[k], fieldInput(k, w.fields[k], w.settings[k])));
    initLists('#wFields');
    applyShowIf('#wFields', w.fields, w.settings);
    $('#wNoFields').hidden = keys.length > 0;
    // Anleitung (help) und Mindestversion (minServer)
    renderWidgetNotes(w);
    widgetLayout = { ...LAYOUT_DEFAULT.widget, ...(w.layout || {}) };
    widgetCanvas = canvasIndividual() && w.ownCanvas ? { ...w.ownCanvas } : null;
    setPreviewCanvas(widgetFrame(), widgetCanvas || centralCanvas());
    geoFill($('#widgetLayout .geo-row'), null, { mode: w.size ? 'dynamic' : 'zoom' });
    $('#widgetLayout .size-warn').hidden = true;
    // eigene Auflösung der Einzelansicht (nur mit „pro Overlay einstellbar“)
    $('#wCanvasRow').hidden = !canvasIndividual();
    $('#wCanvasCentral').checked = !w.ownCanvas;
    $('#wCanvasW').value = (w.ownCanvas || centralCanvas()).w;
    $('#wCanvasH').value = (w.ownCanvas || centralCanvas()).h;
    $('#wCanvasW').disabled = $('#wCanvasH').disabled = !w.ownCanvas;
    widgetBase = null;
    requestAnimationFrame(() => {
      widgetBase = { settings: readWidgetFields(), layout: { ...widgetLayout }, canvas: widgetCanvas };
      saveBar.refresh();
    });
    if (!$('#tab-widgets').hidden) {
      layoutEd.attach({
        frame: widgetFrame(),
        targets: [{
          key: 'widget', cls: 't-widget', label: w.name, mode: w.size ? 'dynamic' : 'zoom',
          rect: (d) => widgetRect(d, w.id),
          get: () => widgetLayout, set: setWidgetPos,
          lock: () => !!widgetLayout.lock,
          setSize: (bw, bh) => setWidgetSizeFields(w, bw, bh),
          warn: () => (!w.size && widgetLayout.scale > 100.5 && w.sizeNote !== 'ignoriert' ? w.sizeNote || 'offen' : ''),
        }],
        onMeasure: widgetMeasure,
      });
    }
    const o = pubBase();
    const urls = [
      ...(w.alwaysOn ? [] : [['start', 'starten'], ['stop', 'stoppen'], ['toggle', 'umschalten']].map(([a, t]) => [`${o}/widget/${w.id}/${a}`, t])),
      [`${o}/widget/${w.id}/view`, 'nur dieses Widget als eigene Browserquelle (Standard-Einstellungen)'],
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
    toast('Rahmen in der Vorschau ziehen oder an Ecken und Seiten skalieren, dann speichern (Speicherleiste).');
  };
  $('#widgetLayout').addEventListener('change', (e) => {
    if (!e.target.dataset.g) return;
    const m = layoutEd.measured('widget');
    if (!m) return toast('Erst „In der Vorschau positionieren“', 'warn');
    const w = widgetsList.find((x) => x.id === selWidget);
    layoutEd.setGeom('widget', geoRead($('#widgetLayout .geo-row'), e, m, !(w && w.size) || !!widgetLayout.lock));
  });
  $('#widgetLayout').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    e.preventDefault();
    const w = widgetsList.find((x) => x.id === selWidget);
    const m = layoutEd.measured('widget');
    const row = $('#widgetLayout .geo-row');
    if (b.closest('.size-warn') && w) {
      const note = b.dataset.act === 'ignore' ? 'ignoriert' : 'bestaetigt';
      try { await api('POST', '/api/widgets/options', { id: w.id, options: { sizeNote: note } }); w.sizeNote = note; } catch (err) { return fail(err); }
      sizeWarnUi(row, $('#widgetLayout [data-warn=widget]'), true, note);
      return;
    }
    if (b.dataset.act === 'showwarn' && w) return sizeWarnUi(row, $('#widgetLayout [data-warn=widget]'), true, w.sizeNote, true);
    if (b.dataset.act === 'lock') { setWidgetPos({ ...widgetLayout, lock: !widgetLayout.lock }); widgetMeasure('widget', m); return; }
    const wc = (w && w.canvas) || centralCanvas();
    if (b.dataset.act === 'hcenter') { if (m) layoutEd.setGeom('widget', { left: (wc.w - m.width) / 2 }); else setWidgetPos({ ...widgetLayout, x: wc.w / 2 }); }
    else if (b.dataset.act === 'reset') setWidgetPos({ ...LAYOUT_DEFAULT.widget, ...((w && w.defaultLayout) || { x: wc.w / 2, y: wc.h / 2 }) });
  });
  function stopWidgetPreview() { widgetFrame().contentWindow.postMessage({ type: 'widget-stop' }, location.origin); }
  $('#wStopPreview').onclick = stopWidgetPreview;
  $('#wSendChat').onclick = async (_e, target) => {
    const samples = [
      ['Zuschauer42', 'Hallo zusammen! Kappa', ''], ['ModMaxi', 'Bitte nett bleiben im Chat', 'mod'],
      ['VipVera', 'Was für ein Play PogChamp PogChamp', 'vip'], ['SubSusi', 'Gerade resubbed, 12 Monate!', 'sub'],
      ['nightbot', '!discord → discord.gg/beispiel', ''], ['Zuschauer7', '!lurk', ''],
      // Chat-Ereignisse (Kopfzeile aus den Einstellungen „Chat-Ereignisse“)
      ['Tommi3006', 'Bin wieder dabei!', '', 'serie'], ['SubSusi', 'Danke für den tollen Stream!', 'sub', 'resub'],
      ['ModMaxi', 'Heute um 20 Uhr Community-Abend!', 'mod', 'ankuendigung'], ['Zuschauer42', 'Spiel bitte was von Queen', '', 'belohnung'],
      ['Bitsy', 'Weiter so!', '', 'cheer'],
    ];
    const [user, text, role, event] = samples[Math.floor(Math.random() * samples.length)];
    try {
      const r = await api('POST', '/api/chat/test', { user, text, role, event: event || '', preview: true });
      (target || widgetFrame()).contentWindow.postMessage({ type: 'widget-chat', message: r.message }, location.origin);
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
  let widgetCanvas = null; // eigene Auflösung der Einzelansicht (null = zentral)
  const widgetCurrent = () => ({ settings: readWidgetFields(), layout: { ...widgetLayout }, canvas: widgetCanvas });
  function wCanvasInput() {
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w) return;
    if ($('#wCanvasCentral').checked) widgetCanvas = null;
    else widgetCanvas = { w: Math.min(7680, Math.max(160, parseInt($('#wCanvasW').value, 10) || centralCanvas().w)), h: Math.min(7680, Math.max(160, parseInt($('#wCanvasH').value, 10) || centralCanvas().h)) };
    $('#wCanvasW').disabled = $('#wCanvasH').disabled = !widgetCanvas;
    setPreviewCanvas(widgetFrame(), widgetCanvas || centralCanvas());
    saveBar.refresh();
  }
  $('#wCanvasCentral').addEventListener('change', wCanvasInput);
  $('#wCanvasW').addEventListener('change', wCanvasInput);
  $('#wCanvasH').addEventListener('change', wCanvasInput);
  saveTargets.widgets = {
    empty: 'Kein Widget ausgewählt',
    active: () => !!(widgetBase && widgetsList.find((x) => x.id === selWidget)),
    scope: () => {
      const w = widgetsList.find((x) => x.id === selWidget);
      return w ? `${w.name} · Standard` : '';
    },
    diff() {
      const w = widgetsList.find((x) => x.id === selWidget);
      const cur = widgetCurrent();
      const fields = Object.entries(w.fields || {}).map(([k, f]) => [k, f.label]);
      const cvT = (c) => (c ? `${c.w} × ${c.h}` : 'wie zentral');
      const cv = JSON.stringify(widgetBase.canvas || null) !== JSON.stringify(cur.canvas || null) ? [{ label: 'Auflösung (Einzelansicht)', from: cvT(widgetBase.canvas), to: cvT(cur.canvas) }] : [];
      return [...diffBy(fields, widgetBase.settings, cur.settings), ...diffPos('Position (Einzelansicht)', widgetBase.layout, cur.layout), ...cv];
    },
    async save() {
      const cur = widgetCurrent();
      if (JSON.stringify(cur.settings) !== JSON.stringify(widgetBase.settings)) await api('POST', '/api/widgets/settings', { id: selWidget, settings: cur.settings });
      if (JSON.stringify(cur.layout) !== JSON.stringify(widgetBase.layout)) await api('POST', '/api/widgets/options', { id: selWidget, options: { layout: cur.layout } });
      if (JSON.stringify(cur.canvas || null) !== JSON.stringify(widgetBase.canvas || null)) await api('POST', '/api/widgets/options', { id: selWidget, options: { canvas: cur.canvas || null } });
      toast('Gespeichert');
      widgetFormFor = null;
      await loadWidgets();
    },
    discard() {
      const base = widgetBase; // renderWidgetEditor setzt den Stand neu
      widgetFormFor = null;
      renderWidgetEditor();
      const w = widgetsList.find((x) => x.id === selWidget);
      if (w && base) {
        widgetFrame().contentWindow.postMessage({ type: 'widget-settings', key: w.id, settings: base.settings }, location.origin);
        widgetFrame().contentWindow.postMessage({ type: 'widget-layout', key: w.id, layout: base.layout }, location.origin);
      }
    },
  };
  $('#wDelete').onclick = async () => {
    const w = widgetsList.find((x) => x.id === selWidget);
    if (!w || !confirm(`Widget „${w.name}“ inkl. aller Dateien und gespeicherter Daten löschen?`)) return;
    try {
      await api('POST', '/api/widgets/delete', { id: w.id });
      toast('Widget gelöscht');
      stopWidgetPreview();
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
      if (d.widget.needsUpdate) toast(`Hinweis: „${d.widget.name}“ braucht Server ${d.widget.minServer} – du hast ${info.version}. Bitte den Server aktualisieren.`, 'warn', 12000);
      stopWidgetPreview();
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


  // ================================================================ Overlays (Zusammenstellungen)
  let ovList = [];
  let ovWidgets = [];
  let ovSel = null;    // Name des gewählten Overlays
  let ovBase = null;   // gespeicherter Stand
  let ovDraft = null;  // bearbeiteter Stand
  let ovItem = null;   // gewählte Instanz (iid)
  const ovFrame = () => $('#tab-overlays .preview-frame');
  const ovUrlOf = (n) => `${pubBase()}/overlay${n === 'standard' ? '' : `/${encodeURIComponent(n)}`}`;
  const ovW = (id) => ovWidgets.find((w) => w.id === id);
  /** Wirksame Einstellungen: vom Widget geerbt + überschriebene Felder */
  const ovEff = (it) => ({ ...((ovW(it.widget) || {}).settings || {}), ...(it.overrides || {}) });
  const withEff = (it) => ({ ...it, settings: ovEff(it) });
  /** Wert kompakt anzeigen (geerbte Felder) */
  function fmtField(f, v) {
    if (f.type === 'checkbox') return v ? 'ja' : 'nein';
    if (f.type === 'list') return esc(listSummary(v));
    if (f.type === 'color') return `<span class="swatch" style="background:${esc(v)}"></span>${esc(v)}`;
    if (f.type === 'select') {
      const o = (f.options || []).find((x) => String(x.value) === String(v));
      return esc(o ? o.label : v);
    }
    const t = String(v ?? '').split('\n')[0];
    if (!t) return '<span class="hint">–</span>';
    return esc(t.length > 40 ? t.slice(0, 38) + '…' : t) + (String(v).includes('\n') ? ' <span class="hint">…</span>' : '');
  }
  const newIid = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
  /** Anzeigename einer Instanz: Widget-Name, bei mehrfacher Verwendung mit Nummer */
  function itemName(it, items = (ovDraft ? ovDraft.items : [])) {
    if (it.kind === 'media') return `${KIND_ICON[it.mkind] || '🖼️'} ${it.name || it.file}`;
    const w = ovW(it.widget);
    const same = items.filter((x) => x.widget === it.widget);
    return `${w ? w.name : it.widget}${same.length > 1 ? ` #${same.indexOf(it) + 1}` : ''}`;
  }

  // ---------------- Medien im Overlay
  let mediaRunState = {}; // Name -> runId (Start per Link, live)
  const MEDIA_MODE_LABELS = {
    image: [['immer', 'dauerhaft sichtbar'], ['endlos-pause', 'wiederholt einblenden (mit Pause)'], ['anzahl', 'X-mal zeigen'], ['anzahl-pause', 'X-mal mit Pause']],
    av: [['endlos', 'endlos wiederholen'], ['endlos-pause', 'wiederholen mit Pause (aus-/einblenden)'], ['anzahl', 'X-mal ohne Pause'], ['anzahl-pause', 'X-mal mit Pause']],
  };
  const mediaChoices = () => mediaFiles.filter((f) => ['image', 'video', 'audio'].includes(f.kind));
  const mediaSlug = (t) => slugify(fileBase(t).replace(/\.[^.]+$/, '')) || 'medium';
  function defaultMediaOpts(kind) {
    return { start: 'immer', mode: kind === 'image' ? 'immer' : 'endlos', count: 3, pause: 10, fadeIn: 0.5, fadeOut: 0.5, duration: 10, end: 'ausblenden', sound: false, volume: 100, opacity: 100 };
  }
  function fillMediaBox(it) {
    const o = it.opts || {};
    $('#omFileBox').innerHTML = mediaField('omFile', '', it.file, ['image', 'video', 'audio'], false);
    $('#omName').value = it.name || '';
    $('#omStart').value = o.start || 'immer';
    $('#omMode').innerHTML = MEDIA_MODE_LABELS[it.mkind === 'image' ? 'image' : 'av'].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    $('#omMode').value = o.mode;
    $('#omCount').value = o.count;
    $('#omPause').value = o.pause;
    $('#omDuration').value = o.duration;
    $('#omFadeIn').value = o.fadeIn;
    $('#omFadeOut').value = o.fadeOut;
    $('#omEnd').value = o.end || 'ausblenden';
    $('#omSound').checked = !!o.sound;
    $('#omVolume').value = o.volume;
    $('#omOpacity').value = o.opacity;
    mediaBoxVis(it);
  }
  function mediaBoxVis(it) {
    const o = it.opts || {};
    const show = (k, on) => { $(`#ovMediaBox [data-om="${k}"]`).hidden = !on; };
    show('count', o.mode === 'anzahl' || o.mode === 'anzahl-pause');
    show('pause', o.mode === 'endlos-pause' || o.mode === 'anzahl-pause');
    show('duration', it.mkind === 'image' && o.mode !== 'immer');
    show('end', o.mode === 'anzahl' || o.mode === 'anzahl-pause');
    show('sound', it.mkind === 'video');
    show('volume', it.mkind === 'audio' || (it.mkind === 'video' && o.sound));
    $('#omVolOut').textContent = o.volume;
    $('#omOpOut').textContent = o.opacity;
    const link = o.start === 'link';
    const base = `${pubBase()}/medium/${encodeURIComponent(it.name)}`;
    $('#omLinks').innerHTML = link ? ['start', 'stop', 'toggle'].map((a, i) => `<div class="copy-row"><code id="omUrl${i}">${esc(base)}/${a}</code>
      <button class="btn small sec" data-copy="omUrl${i}">Kopieren</button><small>${{ start: 'starten (beginnt von vorn)', stop: 'stoppen', toggle: 'umschalten' }[a]}</small></div>`).join('')
      + '<p class="hint">Gleicher Name in mehreren Overlays = alle starten gemeinsam. Geschützt über die Freigaben.</p>' : '';
    $('#omLiveStart').hidden = !link;
    $('#omLiveStop').hidden = !link;
    $('#omLiveState').textContent = link ? (mediaRunState[it.name] ? 'läuft gerade live' : 'gestoppt') : '';
  }
  function readMediaBox(it) {
    const file = $('#omFile').value;
    if (file !== it.file) {
      const f = mediaFiles.find((x) => x.name === file);
      const kind = f ? f.kind : it.mkind;
      if (it.name === mediaSlug(it.file)) it.name = mediaSlug(file); // Name folgt der Datei, solange er nicht geändert wurde
      if (kind !== it.mkind) it.opts = { ...it.opts, mode: defaultMediaOpts(kind).mode };
      it.file = file;
      it.mkind = kind;
    } else it.name = mediaSlug($('#omName').value) || it.name;
    it.opts = {
      ...it.opts,
      start: $('#omStart').value, mode: $('#omMode').value, count: Math.max(1, parseInt($('#omCount').value, 10) || 1),
      pause: Math.max(0, Number($('#omPause').value) || 0), duration: Math.max(0.5, Number($('#omDuration').value) || 10),
      fadeIn: Math.max(0, Number($('#omFadeIn').value) || 0), fadeOut: Math.max(0, Number($('#omFadeOut').value) || 0),
      end: $('#omEnd').value, sound: $('#omSound').checked, volume: Number($('#omVolume').value), opacity: Number($('#omOpacity').value),
    };
    if (it.mkind === 'image' && it.opts.mode === 'endlos') it.opts.mode = 'immer';
    if (it.mkind !== 'image' && it.opts.mode === 'immer') it.opts.mode = 'endlos';
  }
  const onMediaBox = (e) => {
    const it = curItem();
    if (!it || it.kind !== 'media') return;
    const fileChanged = e.target.id === 'omFile';
    readMediaBox(it);
    if (fileChanged) fillMediaBox(it); else mediaBoxVis(it);
    if (e.target.id !== 'omName' || e.type === 'change') { $('#ovItemTitle').textContent = itemName(it); renderOvItems(); }
    pushItem(it);
    if (fileChanged) attachOvLayout();
    saveBar.refresh();
  };
  $('#ovMediaBox').addEventListener('change', onMediaBox);
  $('#ovMediaBox').addEventListener('input', (e) => { if (e.target.type === 'range' || e.target.type === 'number') onMediaBox(e); });
  $('#omRestart').onclick = () => { const it = curItem(); if (it) ovFrame().contentWindow.postMessage({ type: 'overlay-media-restart', key: it.iid }, location.origin); };
  async function mediaLive(action) {
    const it = curItem();
    if (!it) return;
    if (ovBase && !ovBase.items.some((x) => x.iid === it.iid && x.name === it.name)) return toast('Bitte zuerst speichern – erst dann kennt OBS dieses Medium.', 'warn');
    try {
      const r = await api('POST', '/api/overlay-media/control', { name: it.name, action });
      toast(r.running ? `„${it.name}“ live gestartet` : `„${it.name}“ gestoppt`);
      await loadMediaRun();
    } catch (e) { fail(e); }
  }
  $('#omLiveStart').onclick = () => mediaLive('start');
  $('#omLiveStop').onclick = () => mediaLive('stop');
  async function loadMediaRun() {
    try { mediaRunState = (await api('GET', '/api/overlay-media/state')).running || {}; } catch (_) { return; }
    renderOvItems();
    const it = curItem();
    if (it && it.kind === 'media') mediaBoxVis(it);
  }
  $('#ovAddMedia').onclick = async () => {
    if (!ovDraft) return;
    if (!mediaChoices().length) return toast('Erst eine Datei in den Medien hochladen (Bild, Video oder Ton)', 'warn');
    const picked = await pickMediaFile({ title: 'Medium ins Overlay einfügen', files: mediaChoices() });
    const f = picked && mediaFiles.find((x) => x.name === picked);
    if (!f || !ovDraft) return;
    let name = mediaSlug(f.name);
    const names = new Set(ovDraft.items.filter((x) => x.kind === 'media').map((x) => x.name));
    for (let i = 2; names.has(name); i++) name = `${mediaSlug(f.name)}-${i}`;
    const c = ovCanvas();
    const dims = await mediaDims(f);
    const fit = dims ? Math.min(1, c.w / dims.w, c.h / dims.h) : 1;
    const layout = dims ? { x: c.w / 2, y: c.h / 2, w: Math.round(dims.w * fit), h: Math.round(dims.h * fit), scale: 100, lock: true } : { x: c.w / 2, y: c.h / 2, scale: 100, lock: true };
    const it = { iid: newIid(), kind: 'media', file: f.name, mkind: f.kind, name, layout, layer: 'persistent', order: 0, opts: defaultMediaOpts(f.kind) };
    ovDraft.items.push(it);
    ovItem = it.iid;
    pushItem(it);
    renderOvItems();
    renderOvItem();
    attachOvLayout();
    saveBar.refresh();
  };

  async function loadOverlays(select = false) {
    let r;
    try { r = await api('GET', '/api/overlays'); } catch (e) { return fail(e); }
    ovList = r.overlays;
    ovWidgets = r.widgets;
    loadMediaRun();
    if (!ovSel || !ovList.some((o) => o.name === ovSel)) ovSel = ovList.length ? ovList[0].name : null;
    renderOvList();
    if (select || !ovDraft || ovDraft.name !== ovSel) selectOverlay(ovSel, true);
    else renderOvItems(); // nur Status (läuft/gestoppt) aktualisieren
  }
  function renderOvList() {
    $('#ovList').innerHTML = ovList.map((o) => `
      <li data-name="${esc(o.name)}" class="${o.name === ovSel ? 'active' : ''}">
        <span class="dot ${o.alerts ? '' : 'off'}" title="${o.alerts ? 'mit Alerts' : 'ohne Alerts'}"></span>
        <span class="nm">${esc(o.name)}</span>
        <span class="meta">${o.items.length} Widget${o.items.length === 1 ? '' : 's'}</span>
      </li>`).join('');
  }
  $('#ovList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-name]');
    if (!li || li.dataset.name === ovSel) return;
    if (!saveBar.confirmLeave('Ungespeicherte Änderungen an diesem Overlay verwerfen?')) return;
    selectOverlay(li.dataset.name);
  });
  function selectOverlay(name, keepItem = false) {
    const o = ovList.find((x) => x.name === name);
    ovSel = o ? o.name : null;
    ovBase = o ? clone(o) : null;
    ovDraft = o ? clone(o) : null;
    if (!keepItem || !ovDraft || !ovDraft.items.some((i) => i.iid === ovItem)) ovItem = ovDraft && ovDraft.items[0] ? ovDraft.items[0].iid : null;
    renderOvList();
    renderOvEditor();
    previewOverlay();
  }
  function renderOvEditor() {
    $('#ovEmpty').hidden = !!ovDraft;
    $('#ovEditor').hidden = !ovDraft;
    if (!ovDraft) return;
    const std = ovDraft.name === 'standard';
    $('#ovTitle').textContent = ovDraft.name;
    $('#ovUrl').textContent = ovUrlOf(ovDraft.name);
    $('#ovRename').hidden = std;
    $('#ovDelete').hidden = std;
    renderTargetPick($('#ovTargets'), ovDraft.alertTargets ?? (ovDraft.alerts !== false ? ['standard'] : []));
    const oc = ovCanvas();
    $('#ovCanvasText').textContent = `${oc.w} × ${oc.h}`;
    $('#ovCanvasRow').hidden = !canvasIndividual();
    $('#ovCanvasCentral').checked = !ovDraft.ownCanvas;
    $('#ovCanvasW').value = oc.w;
    $('#ovCanvasH').value = oc.h;
    $('#ovCanvasW').disabled = $('#ovCanvasH').disabled = !ovDraft.ownCanvas;
    $('#ovAddSel').innerHTML = ovWidgets.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}${w.builtin ? ' (eingebaut)' : ''}</option>`).join('');
    renderOvItems();
    renderOvItem();
  }
  function renderOvItems() {
    if (!ovDraft) return;
    $('#ovItemsEmpty').hidden = ovDraft.items.length > 0;
    $('#ovItems').innerHTML = ovDraft.items.map((it) => {
      if (it.kind === 'media') {
        const o = it.opts || {};
        const run = o.start !== 'link' || !!mediaRunState[it.name];
        return `<li data-iid="${esc(it.iid)}" class="${it.iid === ovItem ? 'active' : ''}">
        <span class="dot ${run ? '' : 'off'}" title="${run ? 'läuft' : 'wartet auf Start per Link'}"></span>
        <span class="nm">${esc(itemName(it))} <span class="media-tag">Medium${o.start === 'link' ? ' · per Link' : ''}</span>${ovOver[it.iid] && it.sizeNote !== 'ignoriert' ? '<span class="size-mark" title="Über 100 % der Originalgröße">⚠</span>' : ''}</span>
        <span class="layer-tag">${it.layer === 'persistent' ? 'dauerhaft' : 'Hintergrund'} · ${it.order}</span>
        <button class="btn small sec" data-act="remove" title="Aus diesem Overlay entfernen">✕</button>
      </li>`;
      }
      const w = ovW(it.widget);
      const run = w && w.running;
      return `<li data-iid="${esc(it.iid)}" class="${it.iid === ovItem ? 'active' : ''}">
        <span class="dot ${run ? '' : 'off'}" title="${run ? 'läuft' : 'gestoppt – erscheint erst nach dem Start'}"></span>
        <span class="nm">${esc(itemName(it))}${it.inheritLayout ? ' <span class="media-tag">wie im Widget</span>' : ''}${ovOver[it.iid] && it.sizeNote !== 'ignoriert' ? '<span class="size-mark" title="Über 100 % der Originalgröße">⚠</span>' : ''}</span>
        <span class="layer-tag">${it.layer === 'persistent' ? 'dauerhaft' : 'Hintergrund'} · ${it.order}${Object.keys(it.overrides || {}).length ? ` · ${Object.keys(it.overrides).length} überschrieben` : ''}</span>
        <button class="btn small sec" data-act="remove" title="Aus diesem Overlay entfernen">✕</button>
      </li>`;
    }).join('');
  }
  $('#ovItems').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-iid]');
    if (!li) return;
    if (e.target.closest('[data-act=remove]')) {
      const it = ovDraft.items.find((x) => x.iid === li.dataset.iid);
      ovDraft.items = ovDraft.items.filter((x) => x.iid !== li.dataset.iid);
      ovFrame().contentWindow.postMessage({ type: 'overlay-item-remove', key: li.dataset.iid }, location.origin);
      if (ovItem === li.dataset.iid) ovItem = ovDraft.items[0] ? ovDraft.items[0].iid : null;
      toast(`„${it ? itemName(it, [...ovDraft.items, it]) : 'Widget'}“ entfernt – speichern nicht vergessen`);
      renderOvItems();
      renderOvItem();
      attachOvLayout();
      saveBar.refresh();
      return;
    }
    selectOvItem(li.dataset.iid);
  });
  function selectOvItem(iid) {
    if (iid === ovItem) return;
    ovItem = iid;
    renderOvItems();
    renderOvItem();
  }
  function renderOvItem() {
    const it = ovDraft && ovDraft.items.find((x) => x.iid === ovItem);
    $('#ovItemBox').hidden = !it;
    if (!it) return;
    const isMedia = it.kind === 'media';
    $('#ovMediaBox').hidden = !isMedia;
    $('#ovSettings').hidden = isMedia;
    if (isMedia) {
      $('#ovNoFields').hidden = true;
      $('#ovItemTitle').textContent = itemName(it);
      $('#ovLayer').value = it.layer;
      $('#ovOrder').value = it.order;
      $('#ovItemState').textContent = it.mkind === 'audio' ? 'Ton – ohne Rahmen in der Vorschau' : 'Rahmen in der Vorschau ziehen, an Ecken und Seiten skalieren';
      $('#ovLayout').hidden = it.mkind === 'audio';
      $('#ovInheritRow').hidden = true;
      geoFill($('#ovLayout .geo-row'), layoutEd.measured(it.iid), { mode: 'media', locked: it.layout.lock !== false });
      $('#ovLayout .size-warn').hidden = true;
      requestAnimationFrame(() => { const m = layoutEd.measured(it.iid); if (m) ovMeasure(it.iid, m, null); });
      fillMediaBox(it);
      return;
    }
    $('#ovLayout').hidden = false;
    const w = ovW(it.widget) || { fields: {}, name: it.widget };
    $('#ovItemTitle').textContent = itemName(it);
    $('#ovLayer').value = it.layer;
    $('#ovOrder').value = it.order;
    $('#ovItemState').textContent = w.alwaysOn ? 'läuft immer' : w.running ? 'läuft gerade' : 'gestoppt – im Stream erst nach /widget/' + it.widget + '/start sichtbar';
    $('#ovInheritRow').hidden = false;
    $('#ovInherit').checked = !!it.inheritLayout;
    geoFill($('#ovLayout .geo-row'), layoutEd.measured(it.iid), { mode: w.size ? 'dynamic' : 'zoom', locked: !!it.layout.lock });
    $('#ovLayout .size-warn').hidden = true;
    requestAnimationFrame(() => { const m = layoutEd.measured(it.iid); if (m) ovMeasure(it.iid, m, null); });
    renderOvFields();
  }
  /** Einstellungsliste: geerbte Felder kompakt mit „Überschreiben“, überschriebene mit Eingabe und „↺ Widget-Wert“ */
  function renderOvFields() {
    const it = curItem();
    if (!it) return;
    const w = ovW(it.widget) || { fields: {}, settings: {} };
    const keys = Object.keys(w.fields || {});
    const ov = it.overrides || {};
    const n = Object.keys(ov).length;
    $('#ovNoFields').hidden = keys.length > 0;
    $('#ovSettings').hidden = !keys.length;
    $('#ovSettingsInfo').textContent = n ? `· ${n} überschrieben` : '· alle vom Widget';
    const overCount = (ks) => {
      const c = ks.filter((k) => k in ov).length;
      return c ? ` · <b class="over-n">${c} überschrieben</b>` : '';
    };
    $('#ovFields').innerHTML = groupedFields(it.widget, keys, w.fields, (k) => {
      const f = w.fields[k];
      if (k in ov) {
        return `<div class="ov-field over${f.type === 'list' ? ' ov-list' : ''}" data-field="${esc(k)}">${fieldInput(k, f, ov[k], `of-${it.iid}`)}
          <button class="btn small sec" data-inherit="${esc(k)}" title="Wieder den Wert des Widgets verwenden">↺ Widget-Wert</button></div>`;
      }
      return `<div class="ov-field inh" data-field="${esc(k)}"><span class="lbl">${esc(f.label)}</span>
        <span class="val">${fmtField(f, w.settings[k])}</span>
        <button class="btn small sec" data-override="${esc(k)}">Überschreiben</button></div>`;
    }, overCount);
    initLists('#ovFields');
    applyShowIf('#ovFields', w.fields, ovEff(it));
  }
  $('#ovFields').addEventListener('click', (e) => {
    const it = curItem();
    const bo = e.target.closest('[data-override]');
    const bi = e.target.closest('[data-inherit]');
    if (!it || (!bo && !bi)) return;
    e.preventDefault();
    const w = ovW(it.widget) || { settings: {} };
    it.overrides = { ...(it.overrides || {}) };
    if (bo) it.overrides[bo.dataset.override] = clone(w.settings[bo.dataset.override]);
    else delete it.overrides[bi.dataset.inherit];
    renderOvFields();
    renderOvItems();
    if (bo) {
      const inp = $(`#ovFields [data-field="${CSS.escape(bo.dataset.override)}"] [data-key]`);
      if (inp) inp.focus();
    }
    ovFrame().contentWindow.postMessage({ type: 'widget-settings', key: it.iid, settings: ovEff(it) }, location.origin);
    saveBar.refresh();
  });
  const curItem = () => ovDraft && ovDraft.items.find((x) => x.iid === ovItem);
  function pushItem(it) {
    if (it.kind === 'media') return ovFrame().contentWindow.postMessage({ type: 'overlay-item', key: it.iid, item: clone(it) }, location.origin);
    const w = ovW(it.widget);
    ovFrame().contentWindow.postMessage({ type: 'overlay-item', key: it.iid, item: withEff(it), w: w && { id: w.id, src: w.src, fadeOut: w.fadeOut, startData: w.startData } }, location.origin);
  }
  // Einstellungen der Instanz -> Entwurf + Vorschau
  $('#ovFields').addEventListener('input', (e) => {
    const it = curItem();
    if (!it) return;
    if (e.target.type === 'range') {
      const out = $(`[data-out="${e.target.dataset.key}"]`, $('#ovFields'));
      if (out) out.textContent = e.target.value;
    }
    it.overrides = { ...(it.overrides || {}), ...readWidgetFields('#ovFields') }; // nur überschriebene Felder haben Eingaben
    applyShowIf('#ovFields', (ovW(it.widget) || {}).fields || {}, ovEff(it));
    ovFrame().contentWindow.postMessage({ type: 'widget-settings', key: it.iid, settings: ovEff(it) }, location.origin);
  });
  $('#ovFields').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT') $('#ovFields').dispatchEvent(new Event('input'));
  });
  $('#ovLayer').addEventListener('change', () => {
    const it = curItem();
    if (!it) return;
    it.layer = $('#ovLayer').value;
    pushItem(it);
    renderOvItems();
  });
  $('#ovOrder').addEventListener('input', () => {
    const it = curItem();
    if (!it) return;
    it.order = parseInt($('#ovOrder').value, 10) || 0;
    pushItem(it);
    renderOvItems();
  });
  $('#ovTargets').addEventListener('change', (e) => {
    if (!ovDraft) return;
    syncTargetPick($('#ovTargets'), e);
    ovDraft.alertTargets = readTargetPick($('#ovTargets'));
    ovDraft.alerts = ovDraft.alertTargets === 'alle' || ovDraft.alertTargets.length > 0;
    saveBar.refresh();
  });
  function ovCanvasInput() {
    if (!ovDraft) return;
    if ($('#ovCanvasCentral').checked) ovDraft.ownCanvas = null;
    else {
      const w = parseInt($('#ovCanvasW').value, 10);
      const h = parseInt($('#ovCanvasH').value, 10);
      ovDraft.ownCanvas = { w: Math.min(7680, Math.max(160, w || centralCanvas().w)), h: Math.min(7680, Math.max(160, h || centralCanvas().h)) };
    }
    const oc = ovCanvas();
    $('#ovCanvasW').disabled = $('#ovCanvasH').disabled = !ovDraft.ownCanvas;
    $('#ovCanvasText').textContent = `${oc.w} × ${oc.h}`;
    setPreviewCanvas(ovFrame(), oc);
    saveBar.refresh();
  }
  $('#ovCanvasCentral').addEventListener('change', ovCanvasInput);
  $('#ovCanvasW').addEventListener('change', ovCanvasInput);
  $('#ovCanvasH').addEventListener('change', ovCanvasInput);
  function setItemPos(iid, p) {
    const it = ovDraft.items.find((x) => x.iid === iid);
    if (!it || it.inheritLayout) return;
    it.layout = p;
    ovFrame().contentWindow.postMessage({ type: 'widget-layout', key: iid, layout: p }, location.origin);
    saveBar.refresh();
  }
  const ovCanvas = () => (canvasIndividual() && ovDraft && ovDraft.ownCanvas ? ovDraft.ownCanvas : centralCanvas());
  const itemMode = (it) => (it.kind === 'media' ? 'media' : (ovW(it.widget) || {}).size ? 'dynamic' : 'zoom');
  /** Dynamisches Widget im Overlay: Größenfelder als Überschreibung der Instanz */
  let ovFieldsTimer = 0;
  function setItemSize(it, bw, bh) {
    const w = ovW(it.widget);
    if (!w || !w.size) return;
    it.overrides = { ...(it.overrides || {}), [w.size.w]: bw, [w.size.h]: bh };
    ovFrame().contentWindow.postMessage({ type: 'widget-settings', key: it.iid, settings: ovEff(it) }, location.origin);
    clearTimeout(ovFieldsTimer);
    ovFieldsTimer = setTimeout(() => { if (curItem() === it) renderOvFields(); renderOvItems(); }, 400);
    saveBar.refresh();
  }
  const ovNatural = (iid) => (d) => {
    const el = d.querySelector(`.media-item[data-key="${CSS.escape(iid)}"] > img, .media-item[data-key="${CSS.escape(iid)}"] > video`);
    return el && (el.naturalWidth || el.videoWidth) ? { w: el.naturalWidth || el.videoWidth, h: el.naturalHeight || el.videoHeight } : null;
  };
  const ovOver = {}; // iid -> über 100 %?
  function ovMeasure(key, m, pct) {
    const it = ovDraft && ovDraft.items.find((x) => x.iid === key);
    if (!it) return;
    const mode = itemMode(it);
    const p = mode === 'zoom' ? it.layout.scale : mode === 'media' ? pct : null;
    const over = !!(p && p > 100.5);
    if (ovOver[key] !== over) { ovOver[key] = over; renderOvItems(); }
    if (key !== ovItem) return;
    const row = $('#ovLayout .geo-row');
    geoFill(row, m, { mode, locked: mode === 'media' ? it.layout.lock !== false : !!it.layout.lock, pct: p });
    sizeWarnUi(row, $('#ovLayout [data-warn=item]'), over, it.sizeNote);
    $$('input[data-g]', row).forEach((i) => { if (it.inheritLayout) i.disabled = true; });
  }
  $('#ovLayout').addEventListener('change', (e) => {
    const it = curItem();
    if (!it || !e.target.dataset.g) return;
    const m = layoutEd.measured(it.iid);
    if (!m) return;
    const mode = itemMode(it);
    layoutEd.setGeom(it.iid, geoRead($('#ovLayout .geo-row'), e, m, mode === 'zoom' || (mode === 'media' ? it.layout.lock !== false : !!it.layout.lock)));
  });
  $('#ovLayout').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    const it = curItem();
    if (!b || !it) return;
    e.preventDefault();
    const row = $('#ovLayout .geo-row');
    if (b.closest('.size-warn')) {
      it.sizeNote = b.dataset.act === 'ignore' ? 'ignoriert' : 'bestaetigt';
      sizeWarnUi(row, $('#ovLayout [data-warn=item]'), true, it.sizeNote);
      renderOvItems();
      saveBar.refresh();
      return;
    }
    if (b.dataset.act === 'showwarn') return sizeWarnUi(row, $('#ovLayout [data-warn=item]'), true, it.sizeNote, true);
    if (it.inheritLayout) return toast('„Position und Größe wie im Widget“ ist an', 'warn');
    const mode = itemMode(it);
    const m = layoutEd.measured(it.iid);
    if (b.dataset.act === 'lock') {
      const cur = mode === 'media' ? it.layout.lock !== false : !!it.layout.lock;
      setItemPos(it.iid, { ...it.layout, lock: !cur });
      ovMeasure(it.iid, m, null);
      return;
    }
    const c = ovCanvas();
    if (b.dataset.act === 'hcenter') { if (m) layoutEd.setGeom(it.iid, { left: (c.w - m.width) / 2 }); else setItemPos(it.iid, { ...it.layout, x: c.w / 2 }); }
    else if (b.dataset.act === 'reset') {
      const w = it.kind === 'media' ? null : ovW(it.widget);
      setItemPos(it.iid, it.kind === 'media' ? { x: c.w / 2, y: c.h / 2, scale: 100, lock: true } : insertLayout(w));
    }
  });
  // „Position und Größe wie im Widget“
  $('#ovInherit').addEventListener('change', () => {
    const it = curItem();
    if (!it || it.kind === 'media') return;
    const w = ovW(it.widget);
    it.inheritLayout = $('#ovInherit').checked;
    if (it.inheritLayout && w) {
      it.layout = clone(w.layout);
      if (w.size) { const o = { ...(it.overrides || {}) }; delete o[w.size.w]; delete o[w.size.h]; it.overrides = o; }
      ovFrame().contentWindow.postMessage({ type: 'widget-layout', key: it.iid, layout: it.layout }, location.origin);
      ovFrame().contentWindow.postMessage({ type: 'widget-settings', key: it.iid, settings: ovEff(it) }, location.origin);
      renderOvFields();
    }
    renderOvItems();
    saveBar.refresh();
  });
  /** Einfügen: Originalgröße, mittig; ist die Leinwand des Widgets größer als das Overlay, verkleinert (nie vergrößert) */
  function insertLayout(w) {
    const c = ovCanvas();
    const wc = (w && w.canvas) || centralCanvas();
    if (w && wc.w === c.w && wc.h === c.h) return clone(w.layout);
    const fit = Math.min(1, c.w / wc.w, c.h / wc.h);
    return { x: c.w / 2, y: c.h / 2, scale: Math.round(fit * 1000) / 10 };
  }
  /** Natürliche Größe einer Bild-/Videodatei */
  function mediaDims(f) {
    return new Promise((resolve) => {
      if (!f || f.kind === 'audio') return resolve(null);
      const el = f.kind === 'video' ? document.createElement('video') : new Image();
      const done = () => resolve(el.naturalWidth || el.videoWidth ? { w: el.naturalWidth || el.videoWidth, h: el.naturalHeight || el.videoHeight } : null);
      el.onload = done;
      el.onloadedmetadata = done;
      el.onerror = () => resolve(null);
      el.src = f.src;
      setTimeout(() => resolve(null), 4000);
    });
  }
  $('#ovAdd').onclick = () => {
    const w = ovW($('#ovAddSel').value);
    if (!w || !ovDraft) return;
    const it = { iid: newIid(), widget: w.id, overrides: {}, layout: insertLayout(w), layer: w.layer, order: w.order };
    ovDraft.items.push(it);
    ovItem = it.iid;
    pushItem(it);
    renderOvItems();
    renderOvItem();
    attachOvLayout();
    saveBar.refresh();
  };
  /** Vorschau: alle Instanzen (auch gestoppte), Rahmen zum Verschieben/Auswählen */
  function previewOverlay() {
    if (!ovDraft) return;
    const items = ovDraft.items.map((it) => {
      if (it.kind === 'media') return { key: it.iid, item: clone(it) };
      const w = ovW(it.widget) || {};
      return { key: it.iid, w: { id: it.widget, src: w.src, fadeOut: w.fadeOut, startData: w.startData, canvas: w.canvas }, item: withEff(it) };
    }).filter((x) => x.item.kind === 'media' || x.w.src);
    setPreviewCanvas(ovFrame(), ovCanvas());
    ovFrame().contentWindow.postMessage({ type: 'overlay-preview', items, muted: false }, location.origin);
    attachOvLayout();
  }
  function attachOvLayout() {
    if ($('#tab-overlays').hidden || !ovDraft) return;
    layoutEd.attach({
      frame: ovFrame(),
      select: (key) => selectOvItem(key),
      isSelected: (key) => key === ovItem,
      targets: ovDraft.items.filter((it) => !(it.kind === 'media' && it.mkind === 'audio')).map((it) => ({
        key: it.iid, cls: 't-widget', label: itemName(it), mode: itemMode(it),
        rect: (d) => (it.kind === 'media' ? mediaRect(d, it.iid) : widgetRect(d, it.iid)),
        get: () => it.layout, set: (pos) => setItemPos(it.iid, pos),
        lock: () => (it.kind === 'media' ? it.layout.lock !== false : !!it.layout.lock),
        setSize: (bw, bh) => setItemSize(it, bw, bh),
        natural: it.kind === 'media' ? ovNatural(it.iid) : null,
        warn: () => (ovOver[it.iid] && it.sizeNote !== 'ignoriert' ? it.sizeNote || 'offen' : ''),
      })),
      onMeasure: ovMeasure,
    });
  }
  $('#ovReload').onclick = previewOverlay;
  // Overlay-Liste: anlegen, kopieren, umbenennen, löschen (sofort)
  async function ovAction(url, body, msg, selectName) {
    try {
      const r = await api('POST', url, body);
      toast(msg);
      if (selectName) ovSel = typeof selectName === 'function' ? selectName(r) : selectName;
      await loadOverlays(true);
    } catch (e) { fail(e); }
  }
  $('#ovNew').onclick = () => {
    if (!saveBar.confirmLeave()) return;
    const name = prompt('Name des neuen Overlays (wird Teil der Adresse, z.B. gameplay):');
    if (name) ovAction('/api/overlays/create', { name }, 'Overlay angelegt', (r) => r.overlay.name);
  };
  $('#ovCopy').onclick = () => {
    if (!saveBar.confirmLeave()) return;
    const name = prompt(`Name der Kopie von „${ovSel}“:`, `${ovSel}-kopie`);
    if (name) ovAction('/api/overlays/create', { name, copyFrom: ovSel }, 'Overlay kopiert', (r) => r.overlay.name);
  };
  $('#ovRename').onclick = () => {
    if (!saveBar.confirmLeave()) return;
    const to = prompt(`Neuer Name für „${ovSel}“ (die Adresse ändert sich – OBS-Quelle anpassen!):`, ovSel);
    if (to && to !== ovSel) ovAction('/api/overlays/rename', { from: ovSel, to }, 'Overlay umbenannt', (r) => r.overlay.name);
  };
  $('#ovDelete').onclick = () => {
    if (!confirm(`Overlay „${ovSel}“ löschen? Die OBS-Quelle ${ovUrlOf(ovSel)} zeigt danach nichts mehr.`)) return;
    ovDraft = null;
    ovAction('/api/overlays/delete', { name: ovSel }, 'Overlay gelöscht', 'standard');
  };
  // Tests an die Vorschau
  $('#ovSendChat').onclick = () => $('#wSendChat').onclick.call(null, null, ovFrame());
  $('#ovSendEvent').onclick = () => {
    ovFrame().contentWindow.postMessage({ type: 'widget-event', event: { id: 'test-' + Date.now(), at: Date.now(), kind: 'event', type: 'first-words', data: { user: 'TestUser' } } }, location.origin);
    toast('Ereignis an die Vorschau gesendet');
  };
  $('#ovSendAlert').onclick = async () => {
    if (!ovDraft.alerts) return toast('Alerts sind in diesem Overlay ausgeschaltet', 'warn');
    const a = alerts.find((x) => x.media.length) || alerts[0];
    if (!a) return toast('Noch kein Alert angelegt', 'warn');
    try {
      const r = await api('POST', '/api/alerts/render', { alert: a, vars: { ...(a.lastVars || {}), ...(a.testVars || {}) } });
      ovFrame().contentWindow.postMessage({ type: 'play', alert: r.alert }, location.origin);
    } catch (e) { fail(e); }
  };
  // Speicherleiste
  saveTargets.overlays = {
    empty: 'Kein Overlay ausgewählt',
    active: () => !!(ovDraft && ovBase),
    scope: () => `Overlay „${ovSel}“`,
    diff() {
      const out = [];
      if (JSON.stringify(ovBase.alertTargets ?? null) !== JSON.stringify(ovDraft.alertTargets ?? null)) out.push({ label: 'Zeigt Alerts für', from: targetsLabel(ovBase.alertTargets), to: targetsLabel(ovDraft.alertTargets) });
      const cvT = (c) => (c ? `${c.w} × ${c.h}` : 'wie zentral');
      if (JSON.stringify(ovBase.ownCanvas || null) !== JSON.stringify(ovDraft.ownCanvas || null)) out.push({ label: 'Auflösung', from: cvT(ovBase.ownCanvas), to: cvT(ovDraft.ownCanvas) });
      for (const it of ovDraft.items) {
        const b = ovBase.items.find((x) => x.iid === it.iid);
        const name = itemName(it);
        if (!b) { out.push({ label: it.kind === 'media' ? 'Medium hinzugefügt' : 'Widget hinzugefügt', to: name }); continue; }
        if (it.kind === 'media') {
          out.push(...diffBy([['file', `${name}: Datei`], ['name', `${name}: Name`], ['layer', `${name}: Ebene`], ['order', `${name}: Reihenfolge`]], b, it));
          out.push(...diffBy([['start', `${name}: Start`], ['mode', `${name}: Abspielen`], ['count', `${name}: Anzahl`], ['pause', `${name}: Pause`],
            ['duration', `${name}: Anzeigedauer`], ['fadeIn', `${name}: Einblenden`], ['fadeOut', `${name}: Ausblenden`], ['end', `${name}: Ende`],
            ['sound', `${name}: Ton`], ['volume', `${name}: Lautstärke`], ['opacity', `${name}: Deckkraft`]], b.opts || {}, it.opts || {}));
          out.push(...diffPos(name, b.layout, it.layout));
          if ((b.sizeNote || '') !== (it.sizeNote || '')) out.push({ label: `${name}: Größenwarnung`, from: b.sizeNote || 'offen', to: it.sizeNote || 'offen' });
          continue;
        }
        const w = ovW(it.widget) || { fields: {} };
        // Überschreibungen: neu, geändert oder wieder vom Widget
        const bo = b.overrides || {};
        const io = it.overrides || {};
        for (const [k, f] of Object.entries(w.fields || {})) {
          const inB = k in bo;
          const inI = k in io;
          if (!inB && inI) out.push({ label: `${name}: ${f.label} überschrieben`, from: (w.settings || {})[k], to: io[k] });
          else if (inB && !inI) out.push({ label: `${name}: ${f.label}`, from: bo[k], to: `vom Widget (${fmtVal((w.settings || {})[k])})` });
          else if (inB && inI && JSON.stringify(bo[k]) !== JSON.stringify(io[k])) out.push({ label: `${name}: ${f.label}`, from: bo[k], to: io[k] });
        }
        out.push(...diffBy([['layer', `${name}: Ebene`], ['order', `${name}: Reihenfolge`]], b, it));
        if (!!b.inheritLayout !== !!it.inheritLayout) out.push({ label: `${name}: Position und Größe wie im Widget`, from: !!b.inheritLayout, to: !!it.inheritLayout });
        else if (!it.inheritLayout) out.push(...diffPos(name, b.layout, it.layout));
        if ((b.sizeNote || '') !== (it.sizeNote || '')) out.push({ label: `${name}: Größenwarnung`, from: b.sizeNote || 'offen', to: it.sizeNote || 'offen' });
      }
      for (const b of ovBase.items) if (!ovDraft.items.some((x) => x.iid === b.iid)) out.push({ label: b.kind === 'media' ? 'Medium entfernt' : 'Widget entfernt', from: itemName(b, ovBase.items) });
      return out;
    },
    async save() {
      const r = await api('PUT', `/api/overlays/${encodeURIComponent(ovSel)}`, { alertTargets: ovDraft.alertTargets ?? ['standard'], items: ovDraft.items, canvas: ovDraft.ownCanvas || null });
      toast('Overlay gespeichert – gilt sofort in OBS');
      const i = ovList.findIndex((o) => o.name === ovSel);
      if (i >= 0) ovList[i] = r.overlay;
      ovBase = clone(r.overlay);
      ovDraft = clone(r.overlay);
      renderOvList();
      renderOvEditor();
      attachOvLayout();
    },
    discard() {
      ovDraft = clone(ovBase);
      if (!ovDraft.items.some((i) => i.iid === ovItem)) ovItem = ovDraft.items[0] ? ovDraft.items[0].iid : null;
      renderOvEditor();
      previewOverlay();
    },
  };
  // "In Overlays: …"-Links im Widgets-Tab
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-ov]');
    if (a) ovSel = a.dataset.ov;
  });

  // ================================================================ Stream-Protokoll
  let lastSessionJson = '';
  let sessSrc = 'aktuell';
  let sessItems = [];
  let sessTotal = 0;
  const sessionRows = (list) => list.map((e) => `
      <tr><td>${fmtTime(e.at)}<br><small>${new Date(e.at).toLocaleDateString('de-DE')}</small></td><td><span class="src-tag">${esc(e.kind)}</span></td><td><b>${esc(e.type)}</b></td>
      <td><details class="vars-detail"><summary>${Object.keys(e.data || {}).length} Werte${e.data && e.data.user ? ` · ${esc(e.data.user)}` : ''}</summary><pre>${esc(JSON.stringify(e.data, null, 1))}</pre></details></td></tr>`).join('');
  async function loadSession(force = false) {
    if (sessSrc === 'geladen') return;
    let s;
    try { s = await api('GET', `/api/session?offset=0&limit=${Math.max(500, sessItems.length)}`); } catch { return; }
    const json = JSON.stringify(s);
    if (json === lastSessionJson && !force) return;
    lastSessionJson = json;
    sessItems = s.last;
    sessTotal = s.total;
    $('#sessionSince').textContent = `seit ${new Date(s.startedAt).toLocaleString('de-DE')} · ${s.total} Einträge`;
    $('#sessionTypes').innerHTML = Object.entries(s.types).sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `<span class="chip">${esc(k)}: ${n}</span>`).join('') || '<span class="hint">Noch keine Einträge.</span>';
    $('#sessionTable').innerHTML = sessionRows(sessItems);
    $('#sessionMore').hidden = sessItems.length >= sessTotal;
  }
  $('#sessionSrc').addEventListener('change', async () => {
    sessSrc = $('#sessionSrc').value;
    sessItems = [];
    lastSessionJson = '';
    if (sessSrc === 'aktuell') return loadSession(true);
    try {
      const r = await vlList('session', 'geladen', 0);
      sessItems = r.items;
      sessTotal = r.total;
      $('#sessionSince').textContent = `Archiv · ${r.total} Einträge`;
      const types = {};
      for (const e of r.items) types[`${e.kind}:${e.type}`] = (types[`${e.kind}:${e.type}`] || 0) + 1;
      $('#sessionTypes').innerHTML = '';
      $('#sessionTable').innerHTML = sessionRows(sessItems);
      $('#sessionMore').hidden = sessItems.length >= sessTotal;
    } catch (e) { fail(e); }
  });
  $('#sessionMore').onclick = async () => {
    try {
      const r = await vlList('session', sessSrc, sessItems.length);
      sessItems.push(...r.items);
      $('#sessionTable').innerHTML = sessionRows(sessItems);
      $('#sessionMore').hidden = sessItems.length >= r.total;
    } catch (e) { fail(e); }
  };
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
    const o = pubBase();
    if (document.activeElement !== $('#setupPublicUrl')) $('#setupPublicUrl').value = info.publicUrl || '';
    $('#overlayUrl').textContent = `${o}/overlay`;
    $('#alertUrl').textContent = `${o}/alert`;
    $('#getExample').textContent = `${o}/alert?alert=follow&user=%userName%`;
    $('#skipUrl').textContent = `${o}/skip`;
    $('#clearUrl').textContent = `${o}/clear`;
    $('#sessionResetUrl').textContent = `${o}/session/reset`;
  }


  saveTargets.setup = {
    empty: '',
    active: () => true,
    scope: () => 'Einrichtung',
    diff() {
      const out = [];
      const now = $('#setupPublicUrl').value.trim().replace(/\/+$/, '');
      if (now !== (info.publicUrl || '')) out.push({ label: 'Adresse dieses Servers', from: info.publicUrl || '–', to: now || '(aus dem Browser)' });
      if (bk && bkAutoFilled && JSON.stringify(bkAutoForm()) !== JSON.stringify(bk.auto)) out.push({ label: 'Automatische Sicherung', from: bkAutoText(bk.auto), to: bkAutoText(bkAutoForm()) });
      if (vl && vlFilled) {
        const f = vlForm();
        for (const k of Object.keys(f.limits)) if (f.limits[k] !== vl.settings.limits[k]) out.push({ label: `Obergrenze ${vl.lists[k].label}`, from: vl.settings.limits[k] || 'unbegrenzt', to: f.limits[k] || 'unbegrenzt' });
        if (f.keep !== vl.settings.keep) out.push({ label: 'Archive behalten', from: vl.settings.keep, to: f.keep });
      }
      return out;
    },
    async save() {
      const now = $('#setupPublicUrl').value.trim().replace(/\/+$/, '');
      if (now !== (info.publicUrl || '')) {
        const r = await api('POST', '/api/settings/public-url', { url: $('#setupPublicUrl').value.trim() });
        info.publicUrl = r.publicUrl;
        fillSetup();
        toast('Adresse gespeichert – Links nutzen jetzt ' + pubBase());
      }
      if (bk && bkAutoFilled && JSON.stringify(bkAutoForm()) !== JSON.stringify(bk.auto)) {
        const r = await api('POST', '/api/backup/settings', { auto: bkAutoForm() });
        bk.auto = r.auto;
        bkFillAuto();
        toast('Automatische Sicherung: ' + bkAutoText(r.auto));
        loadBackup();
      }
      if (vl && vlFilled && JSON.stringify(vlForm()) !== JSON.stringify({ limits: vl.settings.limits, keep: vl.settings.keep })) {
        const r = await api('POST', '/api/verlauf/settings', vlForm());
        vl.settings = r.settings;
        toast('Verlauf: Obergrenzen gespeichert');
        vlFilled = false;
        loadVerlauf();
      }
    },
    discard() {
      $('#setupPublicUrl').value = info.publicUrl || '';
      if (bk) bkFillAuto();
      if (vl) { vlFilled = false; renderVerlauf(); }
    },
  };

  // ================================================================ Neu in dieser Version, mitgelieferte Widgets
  let newsData = null;
  const offerButtons = (o) => `<button type="button" class="btn small" data-offer="apply" data-id="${esc(o.id)}">Neue Fassung übernehmen</button> <button type="button" class="btn small sec" data-offer="dismiss" data-id="${esc(o.id)}">Meine behalten</button>`;
  /** Hinweis im Widget-Editor: geändertes Widget, zu dem es eine neuere mitgelieferte Fassung gibt */
  function offerHtml(id) {
    const o = newsData && newsData.offers.find((x) => x.id === id);
    return o ? `<span class="hint">🆕 Mitgelieferte Fassung ${esc(o.version)} verfügbar – dein Widget weicht davon ab.</span> ${offerButtons(o)}` : '';
  }
  function renderNews() {
    const n = newsData;
    $('#newsTitle').textContent = n.unseen ? `Aktualisiert auf ${n.version}` : `Neu in Version ${n.version}`;
    const many = n.entries.length > 1;
    const wl = (l) => l.map((w) => `<b>${esc(w.name)}</b>${w.version ? ` ${esc(w.version)}` : ''}`).join(', ');
    $('#newsBody').innerHTML = [
      ...n.entries.map((e) => `${many ? `<h3>${esc(e.version)}</h3>` : ''}<ul>${e.points.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`),
      n.entries.length ? '' : '<p>Kleinere Verbesserungen und Fehlerbehebungen.</p>',
      n.added.length ? `<p>➕ Neu im Tab Widgets: ${wl(n.added)} <span class="hint">– noch in keinem Overlay</span></p>` : '',
      n.updated.length ? `<p>🔄 Aktualisiert: ${wl(n.updated)} <span class="hint">– deine Einstellungen bleiben</span></p>` : '',
      ...n.offers.map((o) => `<div class="offer"><span>✋ <b>${esc(o.name)}</b> nicht aktualisiert, weil es von der mitgelieferten Fassung abweicht (neu: ${esc(o.version)})</span>${offerButtons(o)}</div>`),
    ].join('');
    $('#newsLink').href = n.releaseUrl;
  }
  async function loadNews(auto) {
    newsData = await api('GET', '/api/news');
    if (!auto || newsData.unseen) { renderNews(); $('#newsModal').hidden = false; }
  }
  $('#version').onclick = () => loadNews(false).catch(fail);
  $('#newsClose').onclick = async () => {
    $('#newsModal').hidden = true;
    if (newsData && newsData.unseen) { newsData.unseen = false; try { await api('POST', '/api/news', { act: 'seen' }); } catch (e) { fail(e); } }
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#newsModal').hidden) $('#newsClose').click(); });
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-offer]');
    if (!b) return;
    const o = newsData.offers.find((x) => x.id === b.dataset.id);
    if (!o) return;
    const act = b.dataset.offer;
    if (act === 'apply' && !confirm(`Mitgelieferte Fassung ${o.version} von „${o.name}“ übernehmen?\n\nDeine Änderungen an den Dateien des Widgets werden ersetzt, die Einstellungen bleiben. Der alte Stand wird vorher gesichert (Verwaltung → KI-Zugriff → Sicherungen).`)) return;
    const unseen = newsData.unseen;
    try {
      try { newsData = await api('POST', '/api/news', { act, id: o.id }); } catch (err) {
        if (act !== 'apply' || !err.data || !err.data.tooBig || !confirm('Der Widget-Ordner ist zu groß für eine Sicherung. Trotzdem ersetzen?')) throw err;
        newsData = await api('POST', '/api/news', { act, id: o.id, force: true });
      }
      newsData.unseen = unseen && newsData.unseen;
      renderNews();
      if (act === 'apply' && selWidget === o.id) widgetFormFor = null; // Felder können sich geändert haben
      await loadWidgets();
      const cur = widgetsList.find((x) => x.id === selWidget);
      if (cur) renderWidgetNotes(cur);
      toast(act === 'apply' ? `„${o.name}“ ist jetzt Fassung ${o.version}` : `„${o.name}“ bleibt, wie es ist`);
    } catch (err) { fail(err); }
  });

  // ================================================================ Updates
  let upState = {};
  let updAsked = false; // Abfrage einmal pro Seitenaufruf
  /** Windows: Programmteile (Node.js, Tray-Symbol …) kommen nur mit dem Setup */
  const upSetupHint = (u) => (u.setupUrl ? `<br><span class="warn-text">Es gibt ein neues Windows-Setup:</span> <a href="${esc(u.setupUrl)}" target="_blank" rel="noopener">AlertServer-Setup.exe herunterladen</a> und einmal ausführen – es ersetzt die Installation, Daten und Einstellungen bleiben.` : '');
  function openUpdate() {
    const u = upState;
    if (!u || !u.available) return;
    $('#updTitle').textContent = `Update auf ${u.latest} verfügbar`;
    $('#updText').innerHTML = u.canSelfUpdate
      ? `Installiert ist ${esc(u.current)} (Kanal ${esc(u.channel)}). Beim Aktualisieren startet der Server kurz neu – OBS-Overlays verbinden sich von selbst wieder. Startet die neue Version nicht, geht es automatisch zurück.${upSetupHint(u)}`
      : `Installiert ist ${esc(u.current)} – im Kanal ${esc(u.channel)} gibt es ${esc(u.latest)}. In Unraid: <b>Docker → Check for Updates → Update</b> (bzw. <code>docker compose pull && docker compose up -d</code>). Deine Daten bleiben erhalten.`;
    $('#updNow').hidden = !u.canSelfUpdate;
    $('#updLater').hidden = !u.canSelfUpdate;
    $('#updateModal').hidden = false;
  }
  $('#updatePill').onclick = openUpdate;
  $('#updClose').onclick = () => { $('#updateModal').hidden = true; };
  $('#updLater').onclick = async () => {
    try { await api('POST', '/api/update', { act: 'later' }); toast('Erinnerung in 24 Stunden bzw. nach dem nächsten Neustart'); } catch (e) { fail(e); }
    $('#updateModal').hidden = true;
  };
  $('#updNow').onclick = async () => {
    $('#updateModal').hidden = true;
    const before = upState.current;
    $('#restartOverlay').hidden = false;
    $('#restartText').textContent = `Update auf ${upState.latest} wird installiert – der Server startet gleich neu. Die Seite lädt danach von selbst neu.`;
    try { await api('POST', '/api/update', { act: 'install' }); } catch (e) { $('#restartOverlay').hidden = true; return fail(e); }
    const t0 = Date.now();
    const poll = async () => {
      try {
        const h = await (await fetch('/health', { cache: 'no-store' })).json();
        if (h.version && h.version !== before) { location.reload(); return; }
      } catch (_) { /* startet noch */ }
      if (Date.now() - t0 > 180000) { $('#restartText').textContent = 'Das dauert ungewöhnlich lange – bitte die Seite neu laden. Startet die neue Version nicht, geht der Starter automatisch auf die alte zurück.'; return; }
      setTimeout(poll, 1500);
    };
    setTimeout(poll, 3000);
  };
  async function loadUpdate() {
    let u;
    try { u = await api('GET', '/api/update'); } catch (_) { return; }
    upState = u;
    const win = u.mode === 'windows';
    $('#upModeRow').hidden = !win;
    $('#upHintRow').hidden = win;
    $('#upChannel').value = u.channel;
    $('#upMode').value = u.setting;
    $('#upHint').checked = !!u.hint;
    const parts = [`installiert ${u.current}`];
    if (u.latest) parts.push(`im Kanal ${u.usedChannel || u.channel}: ${u.latest}`);
    if (u.fallback) parts.push(`noch keine stabile Version (${u.channel}) – verwende ${u.usedChannel}, bis es eine Freigabe gibt`);
    if (u.error) parts.push(u.error);
    if (u.checkedAt) parts.push(`geprüft ${fmtAgo(u.checkedAt)}`);
    $('#upInfo').textContent = parts.join(' · ');
    $('#upExplain').innerHTML = win
      ? '„Automatisch“ aktualisiert nur, wenn der Stream nicht läuft, die Warteschlange leer ist und seit 30 Minuten kein Alert kam. Ist die Verwaltung offen, wird vorher gefragt. „Später“ erinnert nach 24 Stunden.'
        + (u.result && u.result.status === 'zurueck' ? `<br><span class="warn-text">⚠ Letztes Update auf ${esc(u.result.version)} ist nicht gestartet – zurück auf ${esc(u.result.active)}.</span>` : '')
        + upSetupHint(u)
        + (u.trayMissing ? '<br><span class="warn-text">⚠ Das Symbol neben der Uhr fehlt (AlertServerTray.exe) – vermutlich vom Virenscanner entfernt. Dort freigeben und das Setup erneut ausführen.</span>' : '')
      : 'Docker/Unraid: Der Server aktualisiert sich nicht selbst – bei einer neuen Version erscheint oben ein Hinweis. Kanal = das Tag deines Containers (Standard :latest; solange es noch keine Freigabe gibt, :beta eintragen).';
  }
  const upSave = async (body) => {
    try { await api('POST', '/api/update', { act: 'settings', ...body }); toast('Gespeichert'); loadUpdate(); refreshState(); } catch (e) { fail(e); }
  };
  $('#upChannel').onchange = () => upSave({ channel: $('#upChannel').value });
  $('#upMode').onchange = () => upSave({ mode: $('#upMode').value });
  $('#upHint').onchange = () => upSave({ hint: $('#upHint').checked });
  $('#upCheck').onclick = async () => {
    try { await api('POST', '/api/update', { act: 'check' }); loadUpdate(); refreshState(); } catch (e) { fail(e); }
  };

  // ================================================================ Verlauf und Archiv (Einrichtung)
  let vlFilled = false;
  function vlForm() {
    const limits = {};
    $$('[data-vl]').forEach((inp) => {
      const k = inp.dataset.vl;
      limits[k] = $(`[data-vlu="${k}"]`).checked ? 0 : Math.max(1, parseInt(inp.value, 10) || 1);
    });
    return { limits, keep: Math.min(21, Math.max(1, parseInt($('#vlKeep').value, 10) || 7)) };
  }
  function renderVerlauf() {
    if (!vl) return;
    if (!vlFilled) {
      for (const [k, v] of Object.entries(vl.settings.limits)) {
        $(`[data-vl="${k}"]`).value = v || '';
        $(`[data-vl="${k}"]`).disabled = !v;
        $(`[data-vlu="${k}"]`).checked = !v;
      }
      $('#vlKeep').value = vl.settings.keep;
      vlFilled = true;
    }
    for (const [k, n] of Object.entries(vl.counts)) $(`[data-vlc="${k}"]`).textContent = `jetzt ${n}`;
    const st = vl.status;
    const parts = [];
    parts.push(st.online ? '🔴 Stream ist online' : 'Stream offline');
    if (st.archiveAt) parts.push(`Archiv geplant um ${new Date(st.archiveAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`);
    if (vl.lastArchive) parts.push(`zuletzt archiviert: ${fmtWhen(vl.lastArchive.at)} (${vl.lastArchive.reason})`);
    $('#vlStatus').innerHTML = `${esc(parts.join(' · '))}<br>Ablage: <code>${esc(vl.dir)}</code>`;
    const ld = vl.loaded;
    $('#vlLoaded').innerHTML = ld ? `<div class="vl-loaded">📂 Geladen (nur ansehen): <b>${esc(ld.file)}</b> – ${esc(Object.entries(ld.lists).map(([k, n]) => `${vl.lists[k].label} (${n})`).join(', '))}.
      Umschalten bei Ereignisspeicher, Stream-Protokoll und Alert-Verlauf über „Aktuell | Geladen“. Bleibt bis zum nächsten automatischen Archiv.
      <button type="button" class="btn small sec" id="vlUnload">Leeren</button></div>` : '';
    const list = vl.archives || [];
    $('#vlList').innerHTML = list.length ? `<table class="dev-table"><tr><th>Archiv</th><th>Anlass</th><th>Inhalt</th><th>Größe</th><th></th></tr>${list.map((a) => `
      <tr data-file="${esc(a.file)}"><td>${esc(fmtWhen(a.at))}</td><td>${esc(a.reason || '')}</td>
        <td>${a.counts ? esc(Object.entries(a.counts).map(([k, n]) => `${vl.lists[k] ? vl.lists[k].label.split(' ')[0] : k} ${n}`).join(' · ')) : ''}</td>
        <td>${esc(fmtBytes(a.size))}</td>
        <td class="btn-row"><a class="btn small sec" href="/api/verlauf/file?name=${encodeURIComponent(a.file)}">⬇</a>
          <button class="btn small sec" data-act="load">Laden …</button><button class="btn small sec" data-act="delete" title="Löschen">🗑</button></td></tr>`).join('')}</table>`
      : '<p class="hint">Noch keine Archive.</p>';
  }
  $$('[data-vlu]').forEach((c) => c.addEventListener('change', () => {
    const inp = $(`[data-vl="${c.dataset.vlu}"]`);
    inp.disabled = c.checked;
    if (!c.checked && !inp.value) inp.value = 1000;
    saveBar.refresh();
  }));
  $('#vlArchiveNow').onclick = async () => {
    if (!confirm('Jetzt archivieren? Ereignisspeicher, Stream-Protokoll, Alert-Verlauf und die Ereignisliste der Webansichten werden in eine ZIP-Datei gespeichert und danach geleert (Chat-Verlauf wird geleert).')) return;
    try {
      const r = await api('POST', '/api/verlauf/archive');
      toast(`Archiviert: ${r.archive.file}`);
      loadVerlauf();
    } catch (e) { fail(e); }
  };
  $('#vlPanel').addEventListener('click', async (e) => {
    if (e.target.id === 'vlUnload') {
      try { await api('POST', '/api/verlauf/unload'); toast('Geladenes Archiv geschlossen'); loadVerlauf(); } catch (err) { fail(err); }
      return;
    }
    const b = e.target.closest('#vlList button[data-act]');
    if (!b) return;
    const file = b.closest('tr').dataset.file;
    if (b.dataset.act === 'delete') {
      if (!confirm(`Archiv „${file}“ löschen?`)) return;
      try { await api('POST', '/api/verlauf/delete', { file }); loadVerlauf(); } catch (err) { fail(err); }
      return;
    }
    const a = (vl.archives || []).find((x) => x.file === file) || {};
    const box = $('#vlLoadBox');
    box.hidden = false;
    box.innerHTML = `<b>Archiv laden: ${esc(fmtWhen(a.at))}</b> <span class="hint">– welche Listen sollen temporär angezeigt werden?</span>
      ${vl.viewable.map((k) => `<label class="check"><input type="checkbox" class="vl-pick" value="${k}" ${a.counts && !a.counts[k] ? '' : 'checked'}> ${esc(vl.lists[k].label)} <small>(${a.counts ? a.counts[k] : '?'} Einträge)</small></label>`).join('')}
      <p class="hint">Nur zum Ansehen – Widgets, Alerts und Webansichten bekommen davon nichts.</p>
      <div class="btn-row"><button type="button" class="btn small" id="vlDoLoad">Laden</button><button type="button" class="btn small sec" id="vlCancelLoad">Abbrechen</button></div>`;
    $('#vlCancelLoad').onclick = () => { box.hidden = true; };
    $('#vlDoLoad').onclick = async () => {
      const lists = $$('.vl-pick', box).filter((c) => c.checked).map((c) => c.value);
      try {
        await api('POST', '/api/verlauf/load', { file, lists });
        box.hidden = true;
        toast('Archiv geladen – bei den Listen „Geladen“ wählen');
        loadVerlauf();
      } catch (err) { fail(err); }
    };
  });

  // ================================================================ Sicherung
  let bk = null;
  let bkAutoFilled = false;
  let bkPending = null; // { upload } oder { file } + Beschreibung
  const BK_WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const fmtBytes = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((b || 0) / 1024))} KB`);
  const fmtWhen = (t) => new Date(t).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
  function bkAutoText(a) {
    if (!a.enabled) return 'aus';
    return `${a.interval === 'woechentlich' ? `wöchentlich (${BK_WD[a.weekday]})` : 'täglich'} um ${a.time}, ${a.keep} behalten${a.media ? ', mit Medien' : ''}`;
  }
  function bkAutoForm() {
    return {
      enabled: $('#bkAutoOn').checked,
      interval: $('#bkAutoInterval').value,
      weekday: parseInt($('#bkAutoWeekday').value, 10),
      time: $('#bkAutoTime').value || '04:00',
      keep: Math.min(Math.max(parseInt($('#bkAutoKeep').value, 10) || 1, 1), 100),
      media: $('#bkAutoMedia').checked,
    };
  }
  function bkFillAuto() {
    const a = bk.auto;
    $('#bkAutoOn').checked = a.enabled;
    $('#bkAutoInterval').value = a.interval;
    $('#bkAutoWeekday').value = String(a.weekday);
    $('#bkAutoTime').value = a.time;
    $('#bkAutoKeep').value = a.keep;
    $('#bkAutoMedia').checked = a.media;
    bkAutoFilled = true;
    bkAutoVis();
  }
  function bkAutoVis() {
    const on = $('#bkAutoOn').checked;
    $$('#bkAutoInterval, #bkAutoTime, #bkAutoKeep, #bkAutoMedia').forEach((el) => { el.disabled = !on; });
    $('#bkAutoWeekday').hidden = $('#bkAutoInterval').value !== 'woechentlich';
    $('#bkAutoWeekday').disabled = !on;
  }
  $$('#bkAutoOn, #bkAutoInterval, #bkAutoWeekday, #bkAutoTime, #bkAutoKeep, #bkAutoMedia').forEach((el) => {
    el.addEventListener('input', () => { bkAutoVis(); saveBar.refresh(); });
    el.addEventListener('change', () => { bkAutoVis(); saveBar.refresh(); });
  });
  /** Anzahlen eines Teils als Text */
  function bkPartText(part, c) {
    if (!c) return '';
    const t = [];
    if (part === 'settings') {
      if (c.alerts != null) t.push(`${c.alerts} Alerts`);
      if (c.overlays != null) t.push(`${c.overlays} Overlays`);
      if (c.views != null) t.push(`${c.views} Webansichten`);
    }
    if (part === 'media' && c.media != null) t.push(`${c.media} Dateien (${fmtBytes(c.mediaBytes || 0)})`);
    if (part === 'widgets' && c.widgets != null) t.push(`${c.widgets} Widgets`);
    if (part === 'events' && c.events != null) t.push(`${c.events} Ereignisse`);
    return t.join(', ');
  }
  const bkParts = () => $$('.bk-part').filter((c) => c.checked).map((c) => c.value);
  function bkUpdateLink() {
    const parts = bkParts();
    const noCreds = $('#bkNoCreds').checked;
    $('#bkDownload').href = parts.length ? `/api/backup/download?parts=${parts.join(',')}&credentials=${noCreds ? 0 : 1}` : '#';
    $('#bkDownload').classList.toggle('disabled', !parts.length);
    $('#bkSaveNow').disabled = !parts.length;
    $('#bkCredHint').hidden = noCreds || !parts.includes('settings');
  }
  $$('.bk-part, #bkNoCreds').forEach((el) => el.addEventListener('change', bkUpdateLink));
  $('#bkDownload').addEventListener('click', (e) => {
    if (!bkParts().length) { e.preventDefault(); toast('Bitte mindestens einen Teil auswählen', 'warn'); return; }
    toast('Sicherung wird erstellt – der Download startet gleich …');
  });
  $('#bkSaveNow').onclick = async () => {
    $('#bkSaveNow').disabled = true;
    try {
      const r = await api('POST', '/api/backup/save', { parts: bkParts(), credentials: !$('#bkNoCreds').checked });
      toast(`Auf dem Server abgelegt: ${r.file}`);
      loadBackup();
    } catch (e) { fail(e); }
    $('#bkSaveNow').disabled = false;
  };

  async function loadBackup() {
    try { bk = await api('GET', '/api/backup'); } catch (e) { return fail(e); }
    renderBackup();
  }
  function renderBackup() {
    if (!bk) return;
    for (const p of bk.parts) {
      const t = p === 'media' ? `${bk.sizes.media.files} Dateien` : bkPartText(p, bk.counts);
      $(`#bkSize-${p}`).textContent = `(${fmtBytes(bk.sizes[p].bytes)}${t ? ` – ${t}` : ''})`;
    }
    bkUpdateLink();
    if (!bkAutoFilled) bkFillAuto();
    const inf = [];
    inf.push(bk.lastAuto ? `Letzte automatische Sicherung: ${fmtWhen(bk.lastAuto)}` : 'Noch keine automatische Sicherung');
    if (bk.nextAuto) inf.push(`nächste: ${fmtWhen(bk.nextAuto)}`);
    $('#bkAutoInfo').innerHTML = `${esc(inf.join(' · '))}<br>Ablage auf dem Server: <code>${esc(bk.dir)}</code> – diesen Ordner kannst du in Unraid (z.B. Appdata-Backup) mitsichern.`;
    const r = bk.lastRestore;
    $('#bkUndo').hidden = !r;
    if (r) {
      $('#bkUndo').innerHTML = `<p class="hint">Zuletzt zurückgespielt am ${esc(fmtWhen(r.at))}: ${esc(r.summary)}</p>
        <button type="button" class="btn small sec" id="bkUndoBtn">↶ Zurückspielen rückgängig machen</button>`;
      $('#bkUndoBtn').onclick = async () => {
        if (!confirm(`Den Stand von vor dem Zurückspielen (${fmtWhen(r.at)}) wiederherstellen?\n\nDer jetzige Stand wird vorher gesichert. Der Server startet danach neu.`)) return;
        await bkRun(() => api('POST', '/api/backup/undo'));
      };
    }
    const list = bk.list || [];
    $('#bkList').innerHTML = list.length ? `<table class="dev-table"><tr><th>Datum</th><th>Art</th><th>Inhalt</th><th>Größe</th><th></th></tr>${list.map((b) => `<tr data-file="${esc(b.file)}">
        <td>${esc(fmtWhen(b.at))}</td>
        <td>${esc(b.kindLabel)}</td>
        <td>${b.manifest ? esc(b.manifest.parts.map((p) => bk.labels[p]).join(', ')) + (b.manifest.credentials ? '' : ' <small class="hint">(ohne Zugangsdaten)</small>') + ` <small class="hint">v${esc(b.manifest.version)}</small>` : '<span class="hint warn">beschädigt</span>'}</td>
        <td>${esc(fmtBytes(b.size))}</td>
        <td class="btn-row"><a class="btn small sec" href="/api/backup/file?name=${encodeURIComponent(b.file)}">⬇</a>
          ${b.manifest ? '<button class="btn small sec" data-act="restore">Zurückspielen …</button>' : ''}
          <button class="btn small sec" data-act="delete" title="Löschen">🗑</button></td></tr>`).join('')}</table>`
      : '<p class="hint">Auf dem Server liegen noch keine Sicherungen.</p>';
  }
  $('#bkList').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const file = btn.closest('tr').dataset.file;
    if (btn.dataset.act === 'delete') {
      if (!confirm(`Sicherung „${file}“ löschen?`)) return;
      try { await api('POST', '/api/backup/delete', { file }); toast('Sicherung gelöscht'); loadBackup(); } catch (err) { fail(err); }
    }
    if (btn.dataset.act === 'restore') {
      try { bkShowRestore({ file }, await api('POST', '/api/backup/inspect', { file })); } catch (err) { fail(err); }
    }
  });

  function bkUpload(file) {
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', '/api/backup/upload');
      x.setRequestHeader('X-Admin', '1');
      x.upload.onprogress = (e) => {
        if (!e.lengthComputable) return;
        const pc = Math.round((e.loaded / e.total) * 100);
        $('#bkProgress').textContent = pc < 100 ? `Hochladen … ${pc} % (${fmtBytes(e.loaded)} von ${fmtBytes(e.total)})` : 'Prüfe die Sicherung …';
      };
      x.onload = () => {
        if (x.status === 401) { location.href = '/login'; return; }
        let d;
        try { d = JSON.parse(x.responseText); } catch (_) { d = { ok: false, error: x.statusText || 'Fehler' }; }
        if (x.status >= 400 || d.ok === false) reject(new Error(d.error || x.statusText)); else resolve(d);
      };
      x.onerror = () => reject(new Error('Hochladen fehlgeschlagen'));
      x.send(file);
    });
  }
  $('#bkFile').addEventListener('change', async () => {
    const f = $('#bkFile').files[0];
    $('#bkFile').value = '';
    if (!f) return;
    $('#bkProgress').hidden = false;
    $('#bkProgress').textContent = 'Hochladen …';
    try {
      const d = await bkUpload(f);
      bkShowRestore({ upload: d.upload, name: f.name }, d);
    } catch (e) { fail(e); }
    $('#bkProgress').hidden = true;
  });

  function bkShowRestore(src, d) {
    bkPending = src;
    const m = d.manifest;
    const box = $('#bkRestoreBox');
    box.hidden = false;
    box.innerHTML = `<div class="panel-head"><h3>Sicherung zurückspielen</h3><button type="button" class="btn small sec" id="bkCancel">✕</button></div>
      <p>${esc(src.name || src.file)} – erstellt am <b>${esc(fmtWhen(m.createdAt))}</b> mit Version ${esc(m.version)} · ${esc(fmtBytes(d.size))}
        · Zugangsdaten: ${m.credentials ? 'enthalten' : 'nicht enthalten <small class="hint">(deine aktuellen bleiben erhalten)</small>'}</p>
      <table class="dev-table"><tr><th></th><th>Teil</th><th>In der Sicherung</th><th>Aktuell</th></tr>
      ${bk.parts.map((p) => {
        const has = m.parts.includes(p);
        return `<tr><td><input type="checkbox" class="bk-rpart" value="${p}" ${has ? 'checked' : 'disabled'}></td><td>${esc(bk.labels[p])}</td>
          <td>${has ? esc(bkPartText(p, m.counts) || 'enthalten') : '<span class="hint">nicht enthalten</span>'}</td><td class="hint">${esc(bkPartText(p, d.current))}</td></tr>`;
      }).join('')}</table>
      <label class="check"><input type="radio" name="bkMode" value="ersetzen" checked> <b>Ersetzen</b> <small>– die gewählten Teile sind danach genau wie in der Sicherung (was es nur jetzt gibt, wird entfernt)</small></label>
      <label class="check"><input type="radio" name="bkMode" value="ergaenzen"> <b>Ergänzen</b> <small>– Fehlendes kommt dazu, Gleichnamiges wird überschrieben, alles andere bleibt</small></label>
      <p class="hint">Vorher wird der komplette aktuelle Stand unter <code>${esc(bk.dir)}</code> gesichert – „Rückgängig machen“ holt ihn zurück. Danach startet der Server neu (wenige Sekunden; OBS-Overlays verbinden sich von selbst wieder).</p>
      <div class="btn-row"><button type="button" class="btn warn" id="bkDoRestore">Zurückspielen</button><button type="button" class="btn sec" id="bkCancel2">Abbrechen</button></div>`;
    const close = () => { box.hidden = true; box.innerHTML = ''; bkPending = null; };
    $('#bkCancel').onclick = close;
    $('#bkCancel2').onclick = close;
    $('#bkDoRestore').onclick = async () => {
      const parts = $$('.bk-rpart', box).filter((c) => c.checked).map((c) => c.value);
      const mode = $('input[name=bkMode]:checked', box).value;
      if (!parts.length) return toast('Bitte mindestens einen Teil auswählen', 'warn');
      if (!confirm(`${parts.map((p) => bk.labels[p]).join(', ')} ${mode === 'ersetzen' ? 'durch die Sicherung ERSETZEN' : 'mit der Sicherung ergänzen'}?\n\nDer aktuelle Stand wird vorher gesichert. Der Server startet danach neu.`)) return;
      await bkRun(() => api('POST', '/api/backup/restore', { ...(bkPending.upload ? { upload: bkPending.upload } : { file: bkPending.file }), parts, mode }));
    };
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /** Zurückspielen ausführen und auf den Neustart warten */
  async function bkRun(fn) {
    let before = null;
    try { before = (await (await fetch('/health')).json()).started; } catch (_) { /* egal */ }
    $('#restartOverlay').hidden = false;
    $('#restartText').textContent = 'Aktuellen Stand sichern und Sicherung einspielen …';
    let restart = false;
    try {
      await fn();
      restart = true;
    } catch (e) {
      restart = !!(e.data && e.data.restart);
      fail(e);
      if (!restart) { $('#restartOverlay').hidden = true; return; }
    }
    $('#restartText').textContent = 'Der Server startet neu und liest den zurückgespielten Stand ein. Die Seite lädt gleich von selbst neu.';
    const t0 = Date.now();
    const poll = async () => {
      try {
        const h = await (await fetch('/health', { cache: 'no-store' })).json();
        if (h.started && h.started !== before) { location.reload(); return; }
      } catch (_) { /* startet noch */ }
      if (Date.now() - t0 > 90000) {
        $('#restartText').textContent = 'Der Server antwortet nicht. Bitte das Container-Log prüfen und die Seite neu laden.';
        return;
      }
      setTimeout(poll, 1000);
    };
    setTimeout(poll, 1200);
  }

  $('#setupPublicUrl').addEventListener('input', () => saveBar.refresh());
  $('#setupUseBrowser').onclick = () => { $('#setupPublicUrl').value = location.origin; saveBar.refresh(); };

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
      $('#chatUse').checked = s.chatEnabled !== false;
      chatBase = chatForm();
    }
    for (const id of ['#chatStatus', '#sbStatus']) {
      $(id).textContent = CHAT_STATE[st.state] || st.state;
      $(id).className = 'status ' + (st.state === 'verbunden' ? 'gespielt' : st.state === 'verbinde' ? 'wartet' : 'entfernt');
    }
    const info = [];
    if (st.error) info.push(st.error);
    if (st.sb) info.push(`Streamer.bot ${st.sb.version || ''}${st.sb.name ? ` („${st.sb.name}“)` : ''}`);
    if (st.broadcaster) info.push(`Kanal: ${st.broadcaster.name || ''}${st.broadcaster.id ? ` (ID ${st.broadcaster.id})` : ''}`);
    if (st.subscribed && st.subscribed.length) info.push(`${st.subscribed.length} Ereignisse abonniert`);
    $('#sbStatusText').textContent = info.join(' · ') || 'Nicht verbunden.';
    $('#chatStatusText').textContent = st.state !== 'verbunden' ? 'Keine Verbindung zu Streamer.bot – unter Verwaltung → Streamer.bot einrichten.'
      : s.chatEnabled === false ? 'Chat ist aus.' : st.lastMessageAt ? `letzte Nachricht ${fmtAgo(st.lastMessageAt)} · ${st.messages} seit Start` : 'Verbunden – noch keine Nachricht.';
    const e = c.emotes || {};
    const errs = Object.entries(e.errors || {}).map(([k, v]) => `${k}: ${v}`);
    $('#chatEmoteInfo').textContent = e.loadedAt
      ? `Geladen ${fmtAgo(e.loadedAt)}: 7TV ${e.counts['7tv'] || 0}, BTTV ${e.counts.bttv || 0}, FFZ ${e.counts.ffz || 0}${e.channelId ? '' : ' (nur globale – Kanal-ID noch unbekannt)'}${errs.length ? ' · Fehler: ' + errs.join(', ') : ''}`
      : 'Noch nicht geladen (passiert nach dem Verbinden).';
    const o = pubBase();
    $('#chatViewUrl').textContent = `${o}/widget/chat/view?profil=standard`;
    $('#chatGifUrl').textContent = `${o}/widget/chat-gifs/view`;
    renderChatRaw(c.raw || []);
  }
  // Rohdaten nur neu zeichnen, wenn neue Ereignisse da sind – aufgeklappte Einträge bleiben offen
  let chatRawSig = '';
  function renderChatRaw(raw) {
    const keyOf = (r) => `${r.at}-${r.type}`;
    const sig = raw.map(keyOf).join('|');
    if (sig === chatRawSig) return;
    chatRawSig = sig;
    const box = $('#chatRaw');
    const open = new Set($$('details[open]', box).map((d) => d.dataset.key));
    box.innerHTML = raw.length
      ? raw.map((r) => `<details data-key="${esc(keyOf(r))}" ${open.has(keyOf(r)) ? 'open' : ''}><summary>${esc(fmtTime(r.at))} · <code>${esc(r.type)}</code></summary>`
        + `<pre class="mono code-block">${esc(prettyJson(r.json))}</pre></details>`).join('')
      : '<p class="hint">Noch keine Ereignisse empfangen.</p>';
  }
  function prettyJson(t) {
    try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return t; }
  }
  const chatForm = () => ({
    enabled: $('#chatEnabled').checked, host: $('#chatHost').value.trim(), port: parseInt($('#chatPort').value, 10) || 8080,
    twitchUserId: $('#chatTwitchId').value.trim(), emotes7tv: $('#chat7tv').checked, emotesBttv: $('#chatBttv').checked, emotesFfz: $('#chatFfz').checked,
    chatEnabled: $('#chatUse').checked,
  });
  let chatBase = null;
  const CHAT_SPEC = [['chatEnabled', 'Chat verwenden'], ['emotes7tv', '7TV'], ['emotesBttv', 'BTTV'], ['emotesFfz', 'FFZ']];
  const SB_SPEC = [['enabled', 'Mit Streamer.bot verbinden'], ['host', 'Adresse'], ['port', 'Port'], ['twitchUserId', 'Twitch-Kanal-ID']];
  async function saveChatSettings(body, msg) {
    chatState = await api('POST', '/api/chat/settings', body);
    chatFormFilled = false;
    toast(msg);
    renderChat();
    setTimeout(() => (currentTab === 'streamerbot' ? loadSb() : loadChat()), 1500);
  }
  saveTargets.chat = {
    empty: 'Lädt …',
    active: () => !!chatBase,
    scope: () => 'Chat',
    diff: () => diffBy(CHAT_SPEC, chatBase, chatForm()),
    async save() {
      const c = chatForm();
      await saveChatSettings(Object.fromEntries(CHAT_SPEC.map(([k]) => [k, c[k]])), 'Gespeichert');
    },
    discard() { chatFormFilled = false; renderChat(); },
  };
  saveTargets.streamerbot = {
    empty: 'Lädt …',
    active: () => !!chatBase && !!sbSelected,
    scope: () => 'Streamer.bot',
    diff() {
      const out = diffBy(SB_SPEC, chatBase, chatForm());
      if ($('#chatPassword').value) out.push({ label: 'Passwort', to: 'wird neu gesetzt' });
      const add = [...sbSelected].filter((t) => !sbSelectedBase.has(t));
      const del = [...sbSelectedBase].filter((t) => !sbSelected.has(t));
      if (add.length) out.push({ label: 'Ereignisse dazu', from: '', to: add.join(', ') });
      if (del.length) out.push({ label: 'Ereignisse weg', from: del.join(', '), to: '' });
      const sAdd = [...sbSources].filter((t) => !sbSourcesBase.has(t));
      const sDel = [...sbSourcesBase].filter((t) => !sbSources.has(t));
      if (sAdd.length) out.push({ label: 'Quellen dazu', from: '', to: sAdd.join(', ') });
      if (sDel.length) out.push({ label: 'Quellen weg (werden ignoriert)', from: sDel.join(', '), to: '' });
      return out;
    },
    async save() {
      const c = chatForm();
      const body = { ...Object.fromEntries(SB_SPEC.map(([k]) => [k, c[k]])), selected: [...sbSelected], sources: [...sbSources] };
      if ($('#chatPassword').value) body.password = $('#chatPassword').value;
      sbSelected = null;
      sbSources = null;
      wsTypes = null;
      sbEvSig = '';
      renderSbSources.sig = '';
      await saveChatSettings(body, body.enabled ? 'Gespeichert' : 'Gespeichert – Verbindung aus');
      loadSb();
    },
    discard() {
      chatFormFilled = false;
      sbSelected = new Set(sbSelectedBase);
      sbSources = new Set(sbSourcesBase);
      sbEvSig = '';
      renderSbSources.sig = '';
      renderChat(); renderSbSources(); renderSbEvents();
    },
  };
  $('#chatUse').addEventListener('change', () => saveBar.refresh());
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
        event: $('#chatTestEvent').value,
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

  // ================================================================ Webansichten (Monitoring)
  let vData = null; // Antwort von /api/views
  let vSel = null; // Link der gewählten Ansicht, '__new' = neu
  let vDraft = null;
  let vBase = null;
  let vElSel = null; // id des gewählten Elements
  let vSbActions = null;
  let vPoll = null;
  const vFrame = () => $('#tab-views .view-frame');
  const VTYPE_ICON = { chat: '💬', feed: '📋', queue: '⏳', stats: '📈', clock: '🕒', overlay: '🖼️', widget: '🧩', image: '🏞️', text: '🔤', background: '▭', button: '🔘' };

  async function loadViews(select = false) {
    try { vData = await api('GET', '/api/views'); } catch (e) { return fail(e); }
    $('#vEnabled').checked = vData.enabled;
    $('#vBody').classList.toggle('v-off', !vData.enabled);
    $('#vEnabledHint').innerHTML = vData.enabled
      ? `Eingeschaltet – Links funktionieren, Ereignisliste und Zähler laufen.${vData.sbState === 'verbunden' ? '' : ' <b class="warn-text">Streamer.bot ist nicht verbunden</b> (Verwaltung → Chat) – Chat, Ereignisse und Streamer.bot-Knöpfe brauchen die Verbindung.'}`
      : 'Ausgeschaltet – alle Links der Webansichten sind gesperrt, es läuft nichts mit. Zum Einrichten einschalten.';
    if (!$('#vAddType').options.length) {
      $('#vAddType').innerHTML = Object.entries(vData.types).map(([k, t]) => `<option value="${k}">${VTYPE_ICON[k] || ''} ${esc(t.label)}</option>`).join('');
    }
    if (vSel !== '__new' && (!vSel || !vData.views.some((v) => v.slug === vSel))) vSel = vData.views.length ? vData.views[0].slug : null;
    renderVList();
    renderVDevices();
    if (select || !vDraft) selectView(vSel, true);
    clearInterval(vPoll);
    vPoll = setInterval(() => { if (currentTab === 'views') refreshVDevices(); else clearInterval(vPoll); }, 3000);
  }
  async function refreshVDevices() {
    try {
      const r = await api('GET', '/api/views');
      vData.devices = r.devices;
      vData.requests = r.requests;
      vData.sbState = r.sbState;
      renderVDevices();
    } catch (_) { /* egal */ }
  }
  $('#vEnabled').addEventListener('change', async (e) => {
    const on = e.target.checked;
    if (!on && !confirm('Webansichten ausschalten? Alle Links werden gesperrt, Ereignisliste und Zähler stoppen.')) { e.target.checked = true; return; }
    try {
      await api('POST', '/api/views/enabled', { enabled: on });
      toast(on ? 'Webansichten eingeschaltet' : 'Webansichten ausgeschaltet');
      loadViews();
    } catch (err) { fail(err); e.target.checked = !on; }
  });

  function renderVList() {
    $('#vList').innerHTML = vData.views.map((v) => `
      <li data-slug="${esc(v.slug)}" class="${v.slug === vSel ? 'active' : ''}">
        <span class="dot ${v.access === 'geschuetzt' ? '' : 'off'}" title="${v.access === 'geschuetzt' ? 'geschützt' : 'frei'}"></span>
        <span class="nm">${esc(v.name)}</span><span class="meta">${v.access === 'geschuetzt' ? '🔒' : ''} ${v.elements.length} El.</span>
      </li>`).join('') + (vSel === '__new' ? '<li class="active"><span class="dot"></span><span class="nm">(neue Ansicht)</span></li>' : '')
      || '<li class="hint" style="cursor:default">Noch keine Webansicht</li>';
  }
  $('#vList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-slug]');
    if (!li || li.dataset.slug === vSel) return;
    if (!saveBar.confirmLeave('Ungespeicherte Änderungen an dieser Webansicht verwerfen?')) return;
    selectView(li.dataset.slug);
  });
  $('#vNew').onclick = () => {
    if (!saveBar.confirmLeave('Ungespeicherte Änderungen verwerfen?')) return;
    vSel = '__new';
    vBase = null;
    vDraft = { name: '', width: 1280, height: 800, heightMode: 'fest', background: '#0e0e10', access: 'geschuetzt', hasPassword: false, alerts: { mode: 'keine', list: [], sound: false }, elements: [] };
    vElSel = null;
    renderVList();
    fillVEditor();
    $('#vName').focus();
  };

  function selectView(slug, keepEl = false) {
    vSel = slug;
    const v = vData.views.find((x) => x.slug === slug);
    vBase = v ? clone(v) : null;
    vDraft = v ? clone(v) : null;
    if (!keepEl || !vDraft || !vDraft.elements.some((e) => e.id === vElSel)) vElSel = null;
    renderVList();
    fillVEditor();
  }
  const vLinkOf = (name) => `${pubBase()}/ansicht/${slugify(name) || '…'}`;
  function slugify(s) {
    return String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim().replace(/[^a-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  }

  function fillVEditor() {
    $('#vEmpty').hidden = !!vDraft;
    $('#vEditor').hidden = !vDraft;
    $('#vPreviewPanel').hidden = !vDraft;
    if (!vDraft) { layoutEd.detach(); return; }
    const d = vDraft;
    $('#vTitle').textContent = vSel === '__new' ? 'Neue Webansicht' : d.name;
    $('#vName').value = d.name;
    $('#vWidth').value = d.width;
    $('#vHeightMode').value = d.heightMode;
    $('#vHeight').value = d.height;
    $('#vHeight').disabled = d.heightMode === 'dynamisch';
    $('#vBg').value = String(d.background).slice(0, 7);
    $('#vAccess').value = d.access;
    $('#vPassword').value = '';
    $('#vAlertMode').value = d.alerts.mode;
    $('#vAlertSound').checked = !!d.alerts.sound;
    $('#vDelete').hidden = vSel === '__new';
    $('#vOpen').hidden = vSel === '__new';
    updateVAccess();
    renderVAlertList();
    renderVElements();
    sizeVPreview();
    postVPreview();
    attachVLayout();
  }
  function updateVAccess() {
    const prot = vDraft.access === 'geschuetzt';
    $('#vPwRow').hidden = !prot;
    $('#vPwState').textContent = vDraft.clearPassword ? '(wird entfernt)' : vDraft.password ? '(wird gesetzt)' : vDraft.hasPassword ? '(gesetzt – leer lassen = behalten)' : '(optional – zusätzlich zum Admin-Passwort)';
    $('#vAccessHint').innerHTML = prot
      ? 'Geschützt: Zugang mit dem Admin-Passwort, dem eigenen Passwort dieser Ansicht oder als freigegebenes Gerät. Die Anmeldung bleibt 30 Tage und öffnet nur Webansichten. Knöpfe funktionieren.'
        + (vDraft.hasPassword ? ' <button type="button" class="btn small sec" id="vPwClear">Eigenes Passwort entfernen</button>' : '')
      : 'Frei: jeder aus den erlaubten Netzen kann die Ansicht öffnen. <b>Knöpfe sind hier ausgegraut</b> – dafür „geschützt“ wählen.';
    const c = $('#vPwClear');
    if (c) c.onclick = () => { vDraft.clearPassword = true; vDraft.password = ''; updateVAccess(); saveBar.refresh(); };
    $('#vLink').textContent = vLinkOf(vDraft.name);
  }
  function renderVAlertList() {
    const mode = vDraft.alerts.mode;
    $('#vAlertTargetsRow').hidden = mode !== 'alle';
    if (mode === 'alle') renderTargetPick($('#vAlertTargets'), vDraft.alerts.targets ?? ['standard']);
    const box = $('#vAlertList');
    box.hidden = mode === 'keine';
    if (mode === 'keine') return;
    const names = [...new Set([...(vData.alerts || []), ...vDraft.alerts.list])];
    box.innerHTML = `<div class="hint" style="padding:2px 6px">${mode === 'alle' ? 'Angehakt = <b>ausgeschlossen</b> (alle anderen und später angelegte erscheinen)' : 'Angehakt = erscheint in dieser Ansicht'}</div>`
      + names.map((n) => `<label><input type="checkbox" value="${esc(n)}" ${vDraft.alerts.list.includes(n) ? 'checked' : ''}><span class="nm">${esc(n)}</span></label>`).join('');
  }
  $('#vAlertTargets').addEventListener('change', (e) => {
    syncTargetPick($('#vAlertTargets'), e);
    vDraft.alerts.targets = readTargetPick($('#vAlertTargets'));
    vChanged();
  });
  $('#vAlertList').addEventListener('change', () => {
    vDraft.alerts.list = $$('#vAlertList input:checked').map((i) => i.value);
    vChanged();
  });

  // Einstellungen der Ansicht
  $('#vEditor').addEventListener('input', (e) => {
    if (!vDraft || e.target.closest('#vElEditor') || e.target.closest('#vAlertList') || e.target.closest('#vAlertTargets')) return;
    const d = vDraft;
    d.name = $('#vName').value;
    d.width = Math.max(200, parseInt($('#vWidth').value, 10) || d.width);
    d.heightMode = $('#vHeightMode').value;
    d.height = Math.max(100, parseInt($('#vHeight').value, 10) || d.height);
    d.background = $('#vBg').value;
    d.access = $('#vAccess').value;
    if ($('#vPassword').value) { d.password = $('#vPassword').value; d.clearPassword = false; } else delete d.password;
    const mode = $('#vAlertMode').value;
    if (mode !== d.alerts.mode) { d.alerts.mode = mode; d.alerts.list = []; if (!d.alerts.targets) d.alerts.targets = ['standard']; renderVAlertList(); }
    d.alerts.sound = $('#vAlertSound').checked;
    $('#vHeight').disabled = d.heightMode === 'dynamisch';
    updateVAccess();
    if (['vWidth', 'vHeight', 'vHeightMode'].includes(e.target.id)) sizeVPreview();
    vChanged();
  });
  $('#vEditor').addEventListener('change', (e) => {
    if (['vHeightMode', 'vAccess', 'vAlertMode', 'vAlertSound', 'vBg'].includes(e.target.id)) $('#vEditor').dispatchEvent(new Event('input'));
  });

  // ---------------- Elemente
  const vType = (t) => vData.types[t] || { label: t, fields: {}, size: { w: 200, h: 100 } };
  const vElName = (el) => el.name || vType(el.type).label;
  function renderVElements() {
    $('#vElList').innerHTML = vDraft.elements.map((el, i) => `
      <li data-id="${el.id}" class="${el.id === vElSel ? 'active' : ''}">
        <span>${VTYPE_ICON[el.type] || ''}</span><span class="nm">${esc(vElName(el))}</span>
        <span class="meta">${el.w} × ${el.h}</span>
        <button class="btn small sec" data-act="up" title="Nach vorne (über andere)" ${i === vDraft.elements.length - 1 ? 'disabled' : ''}>▲</button>
        <button class="btn small sec" data-act="down" title="Nach hinten" ${i === 0 ? 'disabled' : ''}>▼</button>
        <button class="btn small sec" data-act="dup" title="Verdoppeln">⧉</button>
        <button class="btn small sec" data-act="del" title="Entfernen">✕</button>
      </li>`).join('') || '<li class="hint" style="cursor:default">Noch keine Elemente – oben Art wählen und „+ Hinzufügen“.</li>';
    renderVElEditor();
  }
  /**
   * Freie Stelle für ein neues Element (w×h): direkt angrenzend an vorhandene Elemente bzw. den Rand, möglichst nah an
   * oben links. Dynamische Höhe: notfalls unter allen Elementen. Kein Platz: null (dann wie bisher oben links)
   */
  function freeSpot(w, h) {
    const W = vDraft.width;
    const dyn = vDraft.heightMode === 'dynamisch';
    const H = dyn ? Infinity : vDraft.height;
    const els = vDraft.elements;
    const xs = [...new Set([0, ...els.map((e) => e.x + e.w)])];
    const ys = [...new Set([0, ...els.map((e) => e.y + e.h)])];
    const free = (x, y) => x >= 0 && y >= 0 && x + w <= W && y + h <= H
      && els.every((e) => x >= e.x + e.w || x + w <= e.x || y >= e.y + e.h || y + h <= e.y);
    let best = null;
    for (const x of xs) for (const y of ys) {
      if (!free(x, y)) continue;
      const d = Math.hypot(x, y);
      if (!best || d < best.d || (d === best.d && y < best.y)) best = { x, y, d };
    }
    if (!best && dyn) return { x: 0, y: Math.max(0, ...els.map((e) => e.y + e.h)) };
    return best;
  }
  $('#vReset').onclick = async () => {
    const body = { chat: $('#vResetChat').checked, entries: $('#vResetFeed').checked, counters: $('#vResetCounters').checked };
    if (!body.chat && !body.entries && !body.counters) return toast('Bitte auswählen, was geleert werden soll', 'warn');
    if (!confirm('Webansichten leeren? Gilt für alle Webansichten auf allen Geräten.')) return;
    try { await api('POST', '/api/views/reset', body); toast('Webansichten geleert'); } catch (e) { fail(e); }
  };
  $('#vAdd').onclick = () => {
    if (!vDraft) return;
    const type = $('#vAddType').value;
    const t = vType(type);
    const settings = Object.fromEntries(Object.entries(t.fields).map(([k, f]) => [k, clone(f.default)]));
    const w = Math.min(t.size.w, vDraft.width - 40);
    const spot = freeSpot(w, t.size.h) || { x: 20, y: 20 };
    const el = { id: Math.random().toString(16).slice(2, 10), type, name: '', x: spot.x, y: spot.y, w, h: t.size.h, settings };
    vDraft.elements.push(el);
    vElSel = el.id;
    renderVElements();
    vChanged(true);
  };
  $('#vElList').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    const i = vDraft.elements.findIndex((x) => x.id === li.dataset.id);
    const b = e.target.closest('button[data-act]');
    if (!b) { vElSel = li.dataset.id; renderVElements(); return; }
    e.stopPropagation();
    const els = vDraft.elements;
    if (b.dataset.act === 'del') { els.splice(i, 1); if (vElSel === li.dataset.id) vElSel = null; }
    if (b.dataset.act === 'up' && i < els.length - 1) [els[i], els[i + 1]] = [els[i + 1], els[i]];
    if (b.dataset.act === 'down' && i > 0) [els[i], els[i - 1]] = [els[i - 1], els[i]];
    if (b.dataset.act === 'dup') {
      const c = { ...clone(els[i]), id: Math.random().toString(16).slice(2, 10), x: els[i].x + 20, y: els[i].y + 20 };
      els.splice(i + 1, 0, c);
      vElSel = c.id;
    }
    renderVElements();
    vChanged(true);
  });
  /** Sondertypen (overlay, widget, sbaction) als Auswahl mit den aktuellen Möglichkeiten */
  function vFieldDef(f, value) {
    if (f.type === 'overlay') return { ...f, type: 'select', options: (vData.overlays || []).map((o) => ({ value: o, label: o })) };
    if (f.alertNames) {
      const names = (vData.alerts || []).slice().sort();
      return { ...f, description: `${f.description || ''}${names.length ? ` · vorhanden: ${names.join(', ')}` : ''}` };
    }
    if (f.type === 'widget') return { ...f, type: 'select', options: [{ value: '', label: '– keins –' }, ...(vData.widgets || []).map((w) => ({ value: w.id, label: w.name }))] };
    if (f.type === 'sbaction') {
      const opts = (vSbActions || []).map((a) => ({ value: a.id, label: `${a.group ? a.group + ' / ' : ''}${a.name}` }));
      if (value && !opts.some((o) => o.value === value)) opts.unshift({ value, label: `(gespeichert) ${value}` });
      return { ...f, type: 'select', options: [{ value: '', label: vSbActions ? '– Aktion wählen –' : '– lädt / Streamer.bot nicht verbunden –' }, ...opts] };
    }
    return f;
  }
  function renderVElEditor() {
    const el = vDraft && vDraft.elements.find((x) => x.id === vElSel);
    $('#vElEditor').hidden = !el;
    if (!el) return;
    $('#vElTitle').textContent = `${VTYPE_ICON[el.type] || ''} ${vType(el.type).label}`;
    fillVElGeo(el);
    const t = vType(el.type);
    const keys = Object.keys(t.fields);
    $('#vElFields').innerHTML = groupedFields(`view:${el.type}`, keys, t.fields, (k) => fieldInput(k, vFieldDef(t.fields[k], el.settings[k]), el.settings[k], `vf-${el.id}`));
    if (el.type === 'button' && !vSbActions) loadVSbActions();
  }
  function fillVElGeo(el) {
    $$('#vElGeo [data-g]').forEach((i) => { if (document.activeElement !== i) i.value = el[i.dataset.g] ?? ''; });
  }
  async function loadVSbActions() {
    try {
      vSbActions = (await api('GET', '/api/views/sb-actions')).actions;
      renderVElEditor();
    } catch (_) { vSbActions = null; }
  }
  $('#vElGeo').addEventListener('input', (e) => {
    const el = vDraft.elements.find((x) => x.id === vElSel);
    if (!el || !e.target.dataset.g) return;
    const k = e.target.dataset.g;
    if (k === 'name') el.name = e.target.value;
    else {
      const n = parseInt(e.target.value, 10);
      if (Number.isFinite(n)) el[k] = k === 'w' || k === 'h' ? Math.max(20, n) : n;
    }
    const li = $(`#vElList li[data-id="${el.id}"] .nm`);
    if (li) li.textContent = vElName(el);
    vChanged();
  });
  $('#vElFields').addEventListener('input', readVElFields);
  $('#vElFields').addEventListener('change', readVElFields);
  function readVElFields(e) {
    const el = vDraft.elements.find((x) => x.id === vElSel);
    if (!el) return;
    if (e && e.target.type === 'range') {
      const out = $(`[data-out="${e.target.dataset.key}"]`, $('#vElFields'));
      if (out) out.textContent = e.target.value;
    }
    Object.assign(el.settings, readWidgetFields('#vElFields'));
    if (el.type === 'button') {
      const sel = $('#vElFields [data-key="sbAktion"]');
      const a = (vSbActions || []).find((x) => x.id === el.settings.sbAktion);
      el.settings.sbAktionName = a ? a.name : (sel && el.settings.sbAktion ? el.settings.sbAktionName : '');
    }
    vChanged();
  }

  // ---------------- Vorschau (Originalgröße) + Positionieren
  function vStageH() {
    if (vDraft.heightMode !== 'dynamisch') return vDraft.height;
    return Math.max(100, ...vDraft.elements.map((e) => e.y + e.h)) + 10;
  }
  // „Vorschau einpassen“: nur diese Vorschau, pro Browser gemerkt (die Werte bleiben echte Pixel der Ansicht)
  const VFIT_KEY = 'alertServer.viewFit';
  try { $('#vFit').checked = localStorage.getItem(VFIT_KEY) === '1'; } catch (_) { /* egal */ }
  $('#vFit').addEventListener('change', () => {
    try { localStorage.setItem(VFIT_KEY, $('#vFit').checked ? '1' : '0'); } catch (_) { /* egal */ }
    if (vDraft) sizeVPreview();
  });
  window.addEventListener('resize', () => { if (vDraft && currentTab === 'views' && $('#vFit').checked) sizeVPreview(); });
  function sizeVPreview() {
    const wrap = $('#tab-views .view-preview-wrap');
    const scroll = wrap.parentElement;
    const h = vStageH();
    const w = vDraft.width;
    const apply = (s) => {
      wrap.style.width = `${Math.floor(w * s)}px`;
      wrap.style.height = `${Math.floor(h * s)}px`;
      vFrame().style.width = `${w}px`;
      vFrame().style.height = `${h}px`;
      vFrame().style.transform = s === 1 ? '' : `scale(${Math.floor(w * s) / w})`;
      $('#vScale').textContent = s === 1 ? 'Originalgröße' : `eingepasst: ${Math.round(s * 100)} %`;
    };
    if (!$('#vFit').checked || !scroll.clientWidth) return apply(1);
    // feste Höhe: ganz sichtbar; dynamische Höhe: nur die Breite. Nie vergrößern
    const fit = () => Math.min(1, scroll.clientWidth / w, vDraft.heightMode === 'dynamisch' ? 1 : (window.innerHeight * 0.85 - 4) / h);
    apply(fit());
    const again = fit(); // Scrollleiste kann Platz genommen haben
    if (again < 1) apply(again);
  }
  let vPostRaf = 0;
  function postVPreview() {
    cancelAnimationFrame(vPostRaf);
    vPostRaf = requestAnimationFrame(() => {
      const f = vFrame();
      if (!vDraft || !f.contentWindow) return;
      const view = { ...clone(vDraft), slug: slugify(vDraft.name) };
      f.contentWindow.postMessage({ type: 'view-config', config: { view, buttons: vDraft.access === 'geschuetzt', chatEventTexts: vData.chatEventTexts || {}, broadcaster: vData.broadcaster || '' } }, location.origin);
    });
  }
  window.addEventListener('message', (e) => {
    if (e.origin === location.origin && e.data && e.data.type === 'view-preview-ready') { postVPreview(); attachVLayout(); }
  });
  function attachVLayout() {
    if (!vDraft || currentTab !== 'views') return;
    if (!vFrame().src) vFrame().src = '/ansicht-vorschau';
    layoutEd.attach({
      frame: vFrame(),
      width: vDraft.width,
      height: vStageH(),
      targets: vDraft.elements.map((el) => ({
        key: el.id, box: true, cls: 't-view',
        label: vElName(el),
        find: (d) => d.querySelector(`[data-eid="${el.id}"]`),
        get: () => ({ x: el.x, y: el.y, w: el.w, h: el.h }),
        set: (p) => {
          Object.assign(el, { x: p.x, y: p.y, w: p.w ?? el.w, h: p.h ?? el.h });
          if (el.id === vElSel) fillVElGeo(el);
          const m = $(`#vElList li[data-id="${el.id}"] .meta`);
          if (m) m.textContent = `${el.w} × ${el.h}`;
          if (vDraft.heightMode === 'dynamisch') sizeVPreview();
          postVPreview();
          saveBar.refresh();
        },
      })),
      select: (key) => { if (vElSel !== key) { vElSel = key; renderVElements(); } },
      isSelected: (key) => key === vElSel,
    });
  }
  /** structural = Elemente hinzugefügt/entfernt/umsortiert (Rahmen neu aufbauen) */
  function vChanged(structural = false) {
    if (vDraft.heightMode === 'dynamisch') sizeVPreview();
    postVPreview();
    if (structural) attachVLayout();
    saveBar.refresh();
  }

  // ---------------- Speichern / Löschen
  const vStripped = (v) => {
    if (!v) return {};
    const { hasPassword, slug, password, clearPassword, ...rest } = v;
    return rest;
  };
  saveTargets.views = {
    empty: 'Keine Webansicht ausgewählt',
    active: () => !!vDraft,
    scope: () => (vSel === '__new' ? 'neue Webansicht' : `Webansicht „${vSel}“`),
    diff() {
      const a = vStripped(vBase);
      const b = vStripped(vDraft);
      const out = diffBy([['name', 'Name'], ['width', 'Breite'], ['height', 'Höhe'], ['heightMode', 'Höhe fest/dynamisch'], ['background', 'Hintergrund'], ['access', 'Zugriff']], a, b);
      if (vDraft.password) out.push({ label: 'Eigenes Passwort', from: vBase && vBase.hasPassword ? 'gesetzt' : '–', to: 'neu gesetzt' });
      if (vDraft.clearPassword) out.push({ label: 'Eigenes Passwort', from: 'gesetzt', to: 'entfernt' });
      if (JSON.stringify(a.alerts || null) !== JSON.stringify(b.alerts || null)) out.push({ label: 'Alerts', from: a.alerts ? `${a.alerts.mode}${a.alerts.mode === 'alle' ? ` · Ziele: ${targetsLabel(a.alerts.targets ?? ['standard'])}` : ''}` : '–', to: `${b.alerts.mode}${b.alerts.mode === 'alle' ? ` · Ziele: ${targetsLabel(b.alerts.targets ?? ['standard'])}` : ''}${b.alerts.list.length ? ` (${b.alerts.list.length})` : ''}${b.alerts.sound ? ', mit Ton' : ''}` });
      const ea = new Map((a.elements || []).map((e) => [e.id, e]));
      const eb = new Map((b.elements || []).map((e) => [e.id, e]));
      for (const [id, e] of eb) {
        const o = ea.get(id);
        if (!o) out.push({ label: `+ ${vElName(e)}`, from: '–', to: 'neu' });
        else if (JSON.stringify(o) !== JSON.stringify(e)) {
          const what = [];
          if (o.x !== e.x || o.y !== e.y) what.push('Position');
          if (o.w !== e.w || o.h !== e.h) what.push('Größe');
          if (JSON.stringify(o.settings) !== JSON.stringify(e.settings)) what.push('Einstellungen');
          if (o.name !== e.name) what.push('Name');
          out.push({ label: vElName(e), from: '', to: what.join(', ') || 'geändert' });
        }
      }
      for (const [id, e] of ea) if (!eb.has(id)) out.push({ label: `– ${vElName(e)}`, from: 'vorhanden', to: 'entfernt' });
      if ((a.elements || []).map((e) => e.id).join() !== (b.elements || []).map((e) => e.id).filter((id) => ea.has(id)).join() && out.every((c) => !c.label.startsWith('+') && !c.label.startsWith('–'))) {
        out.push({ label: 'Reihenfolge der Elemente', from: '', to: 'geändert' });
      }
      return vSel === '__new' ? [{ label: 'Neue Webansicht', to: vDraft.name || '(noch ohne Namen)' }, ...out] : out;
    },
    async save() {
      const payload = { ...vStripped(vDraft) };
      if (vDraft.password) payload.password = vDraft.password;
      if (vDraft.clearPassword) payload.clearPassword = true;
      const r = await api('POST', '/api/views/save', { originalSlug: vSel === '__new' ? null : vSel, view: payload });
      vSel = r.view.slug;
      await loadViews();
      selectView(vSel, true);
      toast(`Webansicht „${r.view.name}“ gespeichert`);
    },
    discard() {
      if (vSel === '__new') { vSel = null; vDraft = null; loadViews(true); return; }
      selectView(vSel, true);
    },
  };
  $('#vDelete').onclick = async () => {
    if (!vDraft || vSel === '__new' || !confirm(`Webansicht „${vDraft.name}“ löschen?`)) return;
    try {
      await api('POST', '/api/views/delete', { slug: vSel });
      vSel = null;
      vDraft = null;
      vBase = null;
      toast('Gelöscht');
      loadViews(true);
    } catch (e) { fail(e); }
  };
  $('#vOpen').onclick = () => window.open(`/ansicht/${encodeURIComponent(vSel)}`, '_blank');

  // ---------------- Geräte
  const vFmtTime = (t) => (t ? new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'noch nie');
  const shortUa = (ua) => {
    const m = String(ua || '').match(/(Android [\d.]+|iPhone OS [\d_]+|iPad|Windows NT [\d.]+|Mac OS X [\d_]+|Linux)/);
    const b = String(ua || '').match(/(Chrome|Firefox|Safari|Edg)\/[\d.]+/);
    return [m && m[1].replace(/_/g, '.'), b && b[0].split('.')[0]].filter(Boolean).join(' · ') || 'unbekanntes Gerät';
  };
  let vReqKey = '';
  function renderVDevices() {
    const reqs = vData.requests || [];
    const key = JSON.stringify(reqs.map((r) => r.pollId));
    if (key !== vReqKey) {
      vReqKey = key;
      $('#vReqs').innerHTML = reqs.length ? reqs.map((r) => `
        <div class="dev-req" data-poll="${esc(r.pollId)}">
          <div class="code">${esc(r.code)}</div>
          <div class="info"><b>Anfrage für „${esc(r.view)}“</b><br><small>${esc(shortUa(r.ua))} · ${esc(r.ip)} · ${vFmtTime(r.at)}</small></div>
          <input class="small-input" placeholder="Name, z.B. Tisch-Tablet" data-name>
          <button class="btn small" data-scope="eine">Nur diese Ansicht</button>
          <button class="btn small" data-scope="alle">Alle Ansichten</button>
          <button class="btn small sec" data-deny>Ablehnen</button>
        </div>`).join('') : '<p class="hint">Keine offenen Anfragen.</p>';
      if (reqs.length && currentTab === 'views') toast(`Gerät fragt Freigabe an (Code ${reqs[reqs.length - 1].code})`, 'warn');
    }
    const devs = vData.devices || [];
    $('#vDevs').innerHTML = devs.length ? `<table class="dev-table"><tr><th>Gerät</th><th>Darf</th><th>Zuletzt gesehen</th><th></th></tr>${devs.map((d) => `
      <tr data-id="${esc(d.id)}"><td><input class="small-input" value="${esc(d.name)}" data-rename><br><small class="hint">${esc(shortUa(d.ua))} · freigegeben ${vFmtTime(d.createdAt)}</small></td>
      <td>${d.views === '*' ? 'alle Ansichten' : esc((d.views || []).join(', ') || '–')}</td><td>${vFmtTime(d.lastSeen)}</td>
      <td><button class="btn small sec" data-revoke>Widerrufen</button></td></tr>`).join('')}</table>` : '<p class="hint">Noch keine freigegebenen Geräte.</p>';
  }
  $('#vReqs').addEventListener('click', async (e) => {
    const box = e.target.closest('.dev-req');
    if (!box) return;
    const b = e.target.closest('button');
    if (!b) return;
    try {
      const r = await api('POST', '/api/views/devices', b.dataset.deny !== undefined
        ? { act: 'deny', pollId: box.dataset.poll }
        : { act: 'approve', pollId: box.dataset.poll, scope: b.dataset.scope, name: $('[data-name]', box).value });
      Object.assign(vData, { devices: r.devices, requests: r.requests });
      vReqKey = '';
      renderVDevices();
      toast(b.dataset.deny !== undefined ? 'Abgelehnt' : 'Gerät freigegeben');
    } catch (err) { fail(err); }
  });
  $('#vDevs').addEventListener('click', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr || !e.target.closest('[data-revoke]')) return;
    if (!confirm('Freigabe für dieses Gerät widerrufen? Es muss danach neu angefragt werden.')) return;
    try {
      const r = await api('POST', '/api/views/devices', { act: 'revoke', id: tr.dataset.id });
      vData.devices = r.devices;
      renderVDevices();
    } catch (err) { fail(err); }
  });
  $('#vDevs').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr || e.target.dataset.rename === undefined) return;
    try { await api('POST', '/api/views/devices', { act: 'update', id: tr.dataset.id, name: e.target.value }); toast('Name gespeichert'); } catch (err) { fail(err); }
  });

  // ================================================================ Streamer.bot (zentral): Ereignisse, Speicher, Bibliothek, Konsole
  let sbState = null;
  let sbSelected = null; // Set der von Hand ausgewählten Ereignisse (Entwurf)
  let sbSelectedBase = null;
  let sbSources = null; // Set der erlaubten Quellen (Entwurf)
  let sbSourcesBase = null;
  let sbEvSig = '';
  let sbLibCache = {}; // Ereignisart -> Bibliothekseintrag (für den Alert-Editor)
  $('#sbSelectTypical').onclick = async () => {
    try {
      const r = await api('POST', '/api/streamerbot/select-typical');
      toast(r.added.length ? `${r.added.length} typische Alert-Ereignisse angehakt und abonniert` : 'Keine passenden Ereignisse in den erlaubten Quellen');
      sbSelected = null;
      loadSb();
    } catch (e) { fail(e); }
  };
  async function loadSb() {
    loadConfirmed();
    try { sbState = await api('GET', '/api/streamerbot'); } catch (e) { return fail(e); }
    chatState = sbState;
    if (!sbSelected) { sbSelected = new Set(sbState.settings.selected || []); sbSelectedBase = new Set(sbSelected); }
    if (!sbSources) { sbSources = new Set(sbState.sources || []); sbSourcesBase = new Set(sbSources); }
    renderChat();
    renderSbSources();
    renderSbEvents();
    const d = sbState.docs || {};
    $('#sbDocsInfo').textContent = `Variablen laut Doku: Streamer.bot-Doku + Client-Bibliothek ${d.clientVersion || '?'} (Stand ${d.generatedAt || '?'}, ${d.events || 0} Ereignisse mit Variablen) – dazu alles, was bei dir ankommt.`
      + (sbState.available ? '' : ' Liste aus der Doku – nach dem Verbinden zeigt sie genau, was dein Streamer.bot anbietet.');
    if (sbStoreItems.length <= 500) loadSbStore();
    try { noticeData = await api('GET', '/api/notices'); } catch (_) { /* egal */ }
    loadSbLib();
  }
  const sbSourceOn = (g) => sbSources.has(g) || !!(sbState.requiredSources || {})[g];
  function renderSbSources() {
    if (!sbState || !sbSources) return;
    const src = sbState.docSources || {};
    const req = sbState.requiredSources || {};
    const sig = JSON.stringify([Object.keys(src), req, [...sbSources]]);
    if (sig === renderSbSources.sig) return;
    renderSbSources.sig = sig;
    $('#sbSources').innerHTML = Object.keys(src).sort((a, b) => (a === 'Twitch' ? -1 : b === 'Twitch' ? 1 : a.localeCompare(b))).map((g) => {
      const by = req[g];
      return `<label class="check${by ? ' req' : ''}" title="${by ? `benötigt von: ${esc(by.join(', '))}` : ''}"><input type="checkbox" value="${esc(g)}" ${sbSources.has(g) || by ? 'checked' : ''} ${by ? 'disabled' : ''}> ${esc(g)} <small>(${(src[g] || []).length})</small></label>`;
    }).join('');
  }
  $('#sbSources').addEventListener('change', (e) => {
    const i = e.target.closest('input[type=checkbox]');
    if (!i) return;
    if (i.checked) sbSources.add(i.value); else sbSources.delete(i.value);
    renderSbEvents();
    saveBar.refresh();
  });
  function renderSbEvents() {
    if (!sbState || !sbSources) return;
    const src = sbState.docSources || {};
    const req = sbState.requiredBy || {};
    const f = $('#sbEvFilter').value.trim().toLowerCase();
    // nur neu aufbauen, wenn sich etwas geändert hat (sonst klappen Gruppen beim Aktualisieren wieder auf)
    const sig = JSON.stringify([src, req, [...sbSelected], [...sbSources], f]);
    if (sig === sbEvSig) return;
    sbEvSig = sig;
    const groups = Object.keys(src).filter(sbSourceOn).sort((a, b) => (a === 'Twitch' ? -1 : b === 'Twitch' ? 1 : a.localeCompare(b)));
    if (!groups.length) { $('#sbEvents').innerHTML = '<p class="hint">Keine Quelle angehakt.</p>'; return; }
    $('#sbEvents').innerHTML = groups.map((g) => {
      const evs = (src[g] || []).filter((e) => !f || `${g}.${e}`.toLowerCase().includes(f)).sort();
      if (!evs.length) return '';
      const n = evs.filter((e) => sbSelected.has(`${g}.${e}`) || req[`${g}.${e}`]).length;
      const gid = `sb|${g}`;
      const open = f || (gid in openGroups ? openGroups[gid] : g === 'Twitch');
      return `<details class="set-group" data-gid="${esc(gid)}" ${open ? 'open' : ''}><summary>${esc(g)} <small>${evs.length} Ereignisse${n ? ` · ${n} aktiv` : ''}</small></summary><div class="set-body sb-ev-grid">${evs.map((e) => {
        const t = `${g}.${e}`;
        const by = req[t];
        return `<label class="check${by ? ' req' : ''}" title="${by ? `benötigt von: ${esc(by.join(', '))}` : ''}"><input type="checkbox" value="${esc(t)}" ${sbSelected.has(t) || by ? 'checked' : ''} ${by ? 'disabled' : ''}> ${esc(e)}${by ? ` <small>(${esc(by.join(', '))})</small>` : ''}</label>`;
      }).join('')}</div></details>`;
    }).join('');
  }
  $('#sbEvFilter').addEventListener('input', renderSbEvents);
  $('#sbEvents').addEventListener('change', (e) => {
    const i = e.target.closest('input[type=checkbox]');
    if (!i) return;
    if (i.checked) sbSelected.add(i.value); else sbSelected.delete(i.value);
    sbEvSig = '';
    renderSbEvents();
    saveBar.refresh();
  });
  // Ereignisspeicher
  let sbStoreSig = '';
  let sbStoreItems = [];
  async function loadSbStore(more = false) {
    try {
      const src = $('#sbStoreSrc').value || 'aktuell';
      const type = $('#sbStoreType').value;
      const offset = more ? sbStoreItems.length : 0;
      const r = src === 'geladen'
        ? await vlList('sbevents', 'geladen', offset, `&type=${encodeURIComponent(type)}`).then((x) => ({ events: x.items, total: x.total }))
        : await api('GET', `/api/streamerbot/events?limit=500&offset=${offset}&type=${encodeURIComponent(type)}`);
      const items = more ? [...sbStoreItems, ...r.events] : r.events;
      const sig = src + items.map((e) => e.id).join();
      if (sig === sbStoreSig) return;
      sbStoreSig = sig;
      sbStoreItems = items;
      const box = $('#sbStore');
      const open = new Set($$('details[open]', box).map((d) => d.dataset.id));
      const arch = src === 'geladen';
      box.innerHTML = items.length ? items.map((e) => `<details data-id="${e.id}" ${open.has(e.id) ? 'open' : ''}><summary>${esc(fmtTime(e.at))} · <code>${esc(e.type)}</code>${arch ? ' <button type="button" class="btn small sec" data-act="reinject" title="Erneut einspielen: wie neu empfangen durch die heutigen Alerts (live, ohne Verlaufseintrag)">▶ erneut einspielen</button>' : ''}</summary><pre class="mono code-block">${esc(JSON.stringify(e.data, null, 2))}</pre></details>`).join('')
        : '<p class="hint">Noch keine Ereignisse gespeichert.</p>';
      // „mehr laden“, solange es weitere gibt (bei gefilterter Art: wenn die Seite voll war)
      $('#sbStoreMore').hidden = !(r.events.length >= 500 || (r.total && items.length < r.total && !type));
    } catch (e) { fail(e); }
  }
  $('#sbStoreMore').onclick = () => loadSbStore(true);
  $('#sbStore').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=reinject]');
    if (!b) return;
    e.preventDefault(); // <summary> nicht auf-/zuklappen
    const ev = sbStoreItems.find((x) => x.id === b.closest('details').dataset.id);
    if (!ev) return;
    try { reinjectResult(await api('POST', '/api/reinject', { kind: 'event', type: ev.type, data: ev.data })); } catch (err) { fail(err); }
    refreshState();
  });
  $('#sbStoreSrc').addEventListener('change', () => { sbStoreSig = ''; loadSbStore(); });
  $('#sbStoreType').addEventListener('change', () => { sbStoreSig = ''; loadSbStore(); });
  $('#sbStoreRefresh').onclick = () => { sbStoreSig = ''; loadSbStore(); };
  $('#sbStoreClear').onclick = async () => {
    if (!confirm('Ereignisspeicher leeren? Die Ereignisbibliothek bleibt erhalten.')) return;
    await api('POST', '/api/streamerbot/events/clear').catch(fail);
    sbStoreSig = '';
    loadSbStore();
  };
  // Ereignisbibliothek
  let sbLibList = [];
  async function loadSbLib() {
    try { sbLibList = (await api('GET', '/api/streamerbot/library')).library; } catch (e) { return fail(e); }
    const sel = $('#sbStoreType');
    const cur = sel.value;
    sel.innerHTML = '<option value="">alle Arten</option>' + sbLibList.filter((l) => l.count).map((l) => `<option ${l.type === cur ? 'selected' : ''}>${esc(l.type)}</option>`).join('');
    renderSbLib();
  }
  function renderSbLib(force = false) {
    const f = $('#sbLibFilter').value.trim().toLowerCase();
    const sig = JSON.stringify([sbLibList, f, (noticeData && noticeData.infos || []).filter((i) => !i.confirmed).map((i) => i.id)]);
    if (!force && sig === renderSbLib.sig) return;
    renderSbLib.sig = sig;
    const open = new Set($$('#sbLib details[open]').map((d) => d.dataset.type));
    const infos = (noticeData && noticeData.infos || []).filter((i) => !i.confirmed);
    const rows = sbLibList.filter((l) => (!f || l.type.toLowerCase().includes(f)) && (l.count || f || l.alerts.length));
    $('#sbLib').innerHTML = (rows.length ? rows : sbLibList.filter((l) => !f || l.type.toLowerCase().includes(f)).slice(0, 40)).map((l) => {
      const inf = infos.filter((i) => i.type === l.type);
      return `<details data-type="${esc(l.type)}" ${open.has(l.type) ? 'open' : ''}><summary><code>${esc(l.type)}</code>
        <small class="hint">${l.count ? `${l.count}× empfangen` : 'noch nicht empfangen'} · ${l.vars} Variablen${l.newVars ? ` · <span class="tag new">${l.newVars} neu</span>` : ''}${l.alerts.length ? ` · Alerts: ${esc(l.alerts.join(', '))}` : ''}</small>
        ${inf.length ? `<span class="pill pill-info">ℹ ${inf.length}</span>` : ''}</summary><div class="lib-body">lädt …</div></details>`;
    }).join('') + (f ? '' : '<p class="hint">Gezeigt: empfangene oder von Alerts genutzte Arten – zum Suchen oben tippen.</p>');
    $$('#sbLib details[open]').forEach(fillLibEntry);
  }
  $('#sbLibFilter').addEventListener('input', renderSbLib);
  $('#sbLib').addEventListener('toggle', (e) => { if (e.target.open) fillLibEntry(e.target); }, true);
  async function libEntry(type, fresh = false) {
    if (!sbLibCache[type] || fresh) sbLibCache[type] = (await api('GET', `/api/streamerbot/library?type=${encodeURIComponent(type)}`)).entry;
    return sbLibCache[type];
  }
  async function fillLibEntry(d) {
    try {
      const en = await libEntry(d.dataset.type, true);
      const infos = (noticeData && noticeData.infos || []).filter((i) => i.type === en.type && !i.confirmed);
      d.querySelector('.lib-body').innerHTML = `
        ${infos.map((i) => `<div class="notice-row info"><b>${i.kind === 'neu' ? 'Neues Ereignis' : 'Geändert'}</b> ${esc(noticeDetailText(i))}
          <button class="btn small sec" data-confirm="${i.id}">Bestätigen</button></div>`).join('')}
        <table class="vars lib-vars">${en.vars.map((v) => `<tr><td><code>{${esc(v.path)}}</code></td><td>${v.doc ? '<span class="tag">Doku</span>' : ''}${v.seen ? '<span class="tag ok">gesehen</span>' : ''}${v.isNew ? '<span class="tag new">neu</span>' : ''}</td><td class="hint">${esc(v.example)}</td><td class="hint" style="white-space:nowrap">${v.since ? `seit ${new Date(v.since).toLocaleDateString('de-DE')}` : ''}</td></tr>`).join('') || '<tr><td class="hint">Keine Variablen bekannt</td></tr>'}</table>
        <details><summary class="hint">Aufbau mit Variablen</summary><pre class="mono code-block">${esc(JSON.stringify(en.template, null, 2))}</pre></details>`;
    } catch (e) { fail(e); }
  }
  $('#sbLib').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-confirm]');
    if (!b) return;
    await confirmNotice(b.dataset.confirm);
    renderSbLib(true);
  });
  // Konsole
  let sbLast = null;
  function renderConsole(title, result, html) {
    sbLast = { title, result, html };
    $('#sbConsole').innerHTML = `<h3>${esc(title)}</h3>` + ($('#sbRawToggle').checked || !html ? `<pre class="mono code-block">${esc(JSON.stringify(result, null, 2))}</pre>` : html);
  }
  $('#sbRawToggle').addEventListener('change', () => { if (sbLast) renderConsole(sbLast.title, sbLast.result, sbLast.html); });
  async function sbReq(body) {
    $('#sbConsole').innerHTML = '<p class="hint">frage Streamer.bot …</p>';
    return (await api('POST', '/api/streamerbot/request', body)).result;
  }
  const kv = (o) => `<table class="vars">${Object.entries(o || {}).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</td></tr>`).join('')}</table>`;
  $('#sbStatusBtn').onclick = async () => {
    try {
      const r = await sbReq({ op: 'status' });
      renderConsole('Status', r, `<h4>Instanz</h4>${kv(r.info.info || r.info)}<h4>Plattformen</h4>${kv(r.broadcaster.platforms || r.broadcaster)}`);
    } catch (e) { renderConsole('Fehler', { fehler: e.message }); }
  };
  function renderActions() {
    const f = $('#sbActionFilter').value.trim().toLowerCase();
    const list = (sbLast && sbLast.result.actions) || [];
    const html = `<table class="vars">${list.filter((a) => !f || `${a.group} ${a.name}`.toLowerCase().includes(f)).map((a) => `<tr><td>${esc(a.group || '–')}</td><td><b>${esc(a.name)}</b>${a.enabled ? '' : ' <small class="hint">(aus)</small>'}<br><small class="hint mono">${esc(a.id)}</small></td>
      <td><button class="btn small warn" data-run="${esc(a.id)}" data-name="${esc(a.name)}">Auslösen</button></td></tr>`).join('')}</table>`;
    renderConsole(`Aktionen (${list.length})`, sbLast.result, html);
  }
  $('#sbActionsBtn').onclick = async () => {
    try {
      const r = await sbReq({ op: 'actions' });
      sbLast = { result: r };
      $('#sbActionFilter').hidden = false;
      renderActions();
    } catch (e) { renderConsole('Fehler', { fehler: e.message }); }
  };
  $('#sbActionFilter').addEventListener('input', () => { if (sbLast && sbLast.result.actions) renderActions(); });
  async function runAction(v, label, byId = false) {
    if (!v || !confirm(`Streamer.bot-Aktion „${label || v}“ jetzt auslösen?`)) return;
    try { await api('POST', '/api/streamerbot/request', { op: 'doAction', action: v, byId }); toast(`„${label || v}“ ausgelöst`); } catch (e) { fail(e); }
  }
  $('#sbConsole').addEventListener('click', (e) => {
    const b = e.target.closest('[data-run]');
    if (b) runAction(b.dataset.run, b.dataset.name, true);
  });
  $('#sbActionRun').onclick = () => runAction($('#sbActionName').value.trim());
  const creditsHtml = (c) => {
    const sec = (title, o) => {
      const parts = Object.entries(o || {}).filter(([, l]) => Array.isArray(l) && l.length);
      return parts.length ? `<h4>${title}</h4>${parts.map(([k, l]) => `<div class="credit-row"><b>${esc(k)}</b> <span>${esc(l.join(', '))}</span></div>`).join('')}` : '';
    };
    const html = sec('Ereignisse', c.events) + sec('Nutzer', c.users) + sec('Hype-Train', c.hypeTrain) + sec('Bestenliste', c.top);
    return html || '<p class="hint">Keine Credits gesammelt.</p>';
  };
  async function credits(mode) {
    try {
      const r = await sbReq({ op: 'credits', mode });
      renderConsole(mode === 'test' ? 'Credits (Testdaten)' : mode === 'clear' ? 'Credits zurückgesetzt' : 'Credits', r, creditsHtml(r.credits || {}));
    } catch (e) { renderConsole('Fehler', { fehler: e.message }); }
  }
  $('#sbCreditsBtn').onclick = () => credits('get');
  $('#sbCreditsTest').onclick = () => { if (confirm('Credits in Streamer.bot mit Testdaten füllen? Die bisher gesammelten Credits werden dabei überschrieben – nicht während des Streams!')) credits('test'); };
  $('#sbCreditsClear').onclick = () => { if (confirm('Credits in Streamer.bot zurücksetzen?')) credits('clear'); };

  // ================================================================ Freigaben
  let sndState = null;
  async function loadSenders() {
    try { sndState = await api('GET', '/api/senders'); } catch (e) { return fail(e); }
    renderSenders();
  }
  function renderSenders() {
    const s = sndState;
    $('#sndEnforce').checked = s.enforce;
    $('#sndHint').innerHTML = s.enforce
      ? `✅ Sperre an – nur freigegebene Absender. Deine IP: <code>${esc(s.yourIp)}</code>`
      : `⚠️ <b>Sperre aus</b> – jeder im Heimnetz darf Alerts auslösen. Absender werden schon gesammelt: freigeben, dann einschalten. Deine IP: <code>${esc(s.yourIp)}</code>`;
    $('#sndUnknown').innerHTML = s.unknown.length ? s.unknown.map((u) => `<div class="dev-req" data-id="${esc(u.id)}">
        <div class="info"><b>${esc(u.ip)}</b>${u.withKey ? ' <small>(mit unbekanntem Schlüssel)</small>' : ''}<br><small class="hint">${esc(u.what || '')} · ${u.count}× · zuletzt ${fmtAgo(u.last || u.first)}</small></div>
        ${u.withKey ? '' : '<input class="small-input" placeholder="Name, z.B. Gaming-PC" data-name><button class="btn small" data-act="approve">Dauerhaft freigeben</button>'}
        <button class="btn small sec" data-act="ignore">Ignorieren</button></div>`).join('')
      : '<p class="hint">Keine unbekannten Absender.</p>';
    $('#sndApproved').innerHTML = s.approved.length ? `<table class="dev-table"><tr><th>Name</th><th>Art</th><th>Zuletzt</th><th></th></tr>${s.approved.map((a) => `<tr data-id="${esc(a.id)}">
        <td><input class="small-input" value="${esc(a.name)}" data-rename></td>
        <td>${a.kind === 'ip' ? `System <code>${esc(a.ip)}</code>` : `Schlüssel <code class="key" data-key="${esc(a.key)}">••••••</code> <button class="btn small sec" data-act="show">zeigen</button> <button class="btn small sec" data-act="copy">kopieren</button> <button class="btn small sec" data-act="regenerate">neu</button>`}</td>
        <td>${a.lastSeen ? fmtAgo(a.lastSeen) : 'noch nie'}${a.count ? ` · ${a.count}×` : ''}</td>
        <td><button class="btn small sec" data-act="revoke">Widerrufen</button></td></tr>`).join('')}</table>`
      : '<p class="hint">Noch nichts freigegeben.</p>';
    if (s.ignored.length) $('#sndUnknown').innerHTML += `<p class="hint">Ignoriert: ${s.ignored.map((ip) => `<code>${esc(ip)}</code> <button class="btn small sec" data-unignore="${esc(ip)}">zurück</button>`).join(' ')}</p>`;
  }
  async function sndAct(body, msg) {
    try { sndState = { ...sndState, ...(await api('POST', '/api/senders', body)) }; renderSenders(); if (msg) toast(msg); refreshState(); } catch (e) { fail(e); }
    return sndState;
  }
  $('#sndEnforce').addEventListener('change', async (e) => {
    const on = e.target.checked;
    if (on && !sndState.approved.length && !confirm('Noch nichts freigegeben – danach kommen keine Alerts mehr an (auch nicht von Streamer.bot per Link). Trotzdem einschalten?')) { e.target.checked = false; return; }
    await sndAct({ act: 'enforce', on }, on ? 'Sperre an' : 'Sperre aus');
  });
  $('#sndUnknown').addEventListener('click', (e) => {
    const un = e.target.closest('[data-unignore]');
    if (un) return sndAct({ act: 'unignore', ip: un.dataset.unignore });
    const b = e.target.closest('button[data-act]');
    const box = e.target.closest('.dev-req');
    if (!b || !box) return;
    if (b.dataset.act === 'approve') sndAct({ act: 'approve', id: box.dataset.id, name: $('[data-name]', box).value }, 'Freigegeben');
    else sndAct({ act: 'ignore', id: box.dataset.id });
  });
  $('#sndApproved').addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    const tr = e.target.closest('tr[data-id]');
    if (!b || !tr) return;
    const code = $('code.key', tr);
    if (b.dataset.act === 'show') { code.textContent = code.textContent.startsWith('•') ? code.dataset.key : '••••••'; return; }
    if (b.dataset.act === 'copy') { try { await navigator.clipboard.writeText(code.dataset.key); toast('Schlüssel kopiert'); } catch { prompt('Schlüssel:', code.dataset.key); } return; }
    if (b.dataset.act === 'regenerate' && !confirm('Neuen Schlüssel erzeugen? Der alte gilt dann nicht mehr – überall ersetzen.')) return;
    if (b.dataset.act === 'revoke' && !confirm('Freigabe widerrufen?')) return;
    sndAct({ act: b.dataset.act, id: tr.dataset.id }, b.dataset.act === 'revoke' ? 'Widerrufen' : 'Neuer Schlüssel erzeugt');
  });
  $('#sndApproved').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (tr && e.target.dataset.rename !== undefined) sndAct({ act: 'rename', id: tr.dataset.id, name: e.target.value }, 'Name gespeichert');
  });
  $('#sndKeyCreate').onclick = async () => {
    const r = await sndAct({ act: 'createKey', name: $('#sndKeyName').value });
    $('#sndKeyName').value = '';
    if (r && r.created) prompt('Neuer Schlüssel – an Links als &key=… anhängen bzw. im C#-Skript bei AlertKey eintragen:', r.created.key);
    keysForLink = null;
  };
  $('#sndIpAdd').onclick = () => sndAct({ act: 'addIp', ip: $('#sndIp').value, name: $('#sndIpName').value }, 'System freigegeben');

  // ================================================================ Meldungen (Warnungen, Ereignis-Infos)
  let noticeData = null;
  let noticeTab = 'warnungen';
  async function loadNotices() {
    try { noticeData = await api('GET', '/api/notices'); } catch (e) { return fail(e); }
    renderNotices();
  }
  function noticeDetailText(i) {
    const d = i.details || {};
    const parts = [];
    if (d.source) parts.push(`Quelle: ${d.source}`);
    if (d.added && d.added.length) parts.push(`neu: ${d.added.join(', ')}`);
    if (d.removed && d.removed.length) parts.push(`weggefallen: ${d.removed.join(', ')}`);
    if (d.renamed && Object.keys(d.renamed).length) parts.push(`umbenannt: ${Object.entries(d.renamed).map(([a, b]) => `${a} → ${b}`).join(', ')}`);
    return parts.join(' · ');
  }
  function renderNotices() {
    const n = noticeData;
    $$('#noticeModal [data-nt]').forEach((b) => b.classList.toggle('sec', b.dataset.nt !== noticeTab));
    const list = noticeTab === 'infos' ? n.infos : n.warnings;
    $('#noticeList').innerHTML = list.length ? list.map((x) => {
      const affected = noticeTab === 'infos' ? x.alerts || [] : [];
      const actions = noticeTab === 'infos' && !x.confirmed
        ? (x.kind === 'quelle' ? '<a class="btn small" href="#streamerbot" data-close>Zu den Quellen</a>' : x.kind === 'neu' ? `<button class="btn small" data-new-alert="${esc(x.type)}" data-info="${x.id}">Alert dafür anlegen</button>`
          : affected.filter((a) => !(x.doneAlerts || []).includes(a)).map((a) => `<button class="btn small" data-open-alert="${esc(a)}" data-info="${x.id}">Alert „${esc(a)}“ anpassen</button>`).join(' '))
        : '';
      return `<div class="notice-row ${x.confirmed ? 'done' : ''} ${noticeTab === 'infos' ? 'info' : 'warn'}">
        <div class="nt-head"><b>${esc(noticeTab === 'infos' ? (x.kind === 'quelle' ? `Neue Quelle verfügbar: ${x.type} (${(x.details || {}).count || '?'} Ereignisse)` : `${x.kind === 'neu' ? 'Neues Ereignis' : 'Ereignis geändert'}: ${x.type}`) : x.title)}</b>
          <small class="hint">${fmtTime(x.at)}${x.count > 1 ? ` · ${x.count}×` : ''}${x.confirmed ? ' · bestätigt' : ''}</small></div>
        <div class="hint">${noticeTab === 'infos' ? esc(noticeDetailText(x)) : Object.entries(x.details || {}).map(([k, v]) => `${esc(k)}: ${esc(Array.isArray(v) ? v.join(' | ') : v)}`).join('<br>')}</div>
        <div class="btn-row">${actions}${x.confirmed ? '' : `<button class="btn small sec" data-confirm="${x.id}">Bestätigen</button>`}</div></div>`;
    }).join('') : `<p class="hint">Keine ${noticeTab === 'infos' ? 'Ereignis-Infos' : 'Warnungen'}.</p>`;
  }
  function openNotices(tab) {
    noticeTab = tab;
    $('#noticeModal').hidden = false;
    if (!sbLibList.length) loadSbLib();
    loadNotices();
  }
  async function confirmNotice(id) {
    try { const r = await api('POST', '/api/notices', { act: 'confirm', id }); noticeData = r; renderNotices(); refreshState(); } catch (e) { fail(e); }
  }
  $('#warnPill').onclick = () => openNotices('warnungen');
  $('#infoPill').onclick = () => openNotices('infos');
  $('#noticeClose').onclick = () => { $('#noticeModal').hidden = true; };
  $('#noticeModal').addEventListener('click', async (e) => {
    if (e.target.id === 'noticeModal') { $('#noticeModal').hidden = true; return; }
    const t = e.target.closest('[data-nt]');
    if (t) { noticeTab = t.dataset.nt; renderNotices(); return; }
    if (e.target.closest('[data-close]')) { $('#noticeModal').hidden = true; return; }
    const c = e.target.closest('[data-confirm]');
    if (c) return confirmNotice(c.dataset.confirm);
    const na = e.target.closest('[data-new-alert]');
    if (na) { $('#noticeModal').hidden = true; return openInfoNewAlert(na.dataset.newAlert, na.dataset.info); }
    const oa = e.target.closest('[data-open-alert]');
    if (oa) { $('#noticeModal').hidden = true; return openInfoAlert(oa.dataset.openAlert, oa.dataset.info); }
  });
  $('#noticeAll').onclick = async () => {
    if (!confirm(`Alle ${noticeTab === 'infos' ? 'Ereignis-Infos' : 'Warnungen'} bestätigen?`)) return;
    try { noticeData = await api('POST', '/api/notices', { act: 'confirmAll', kind: noticeTab === 'infos' ? 'info' : 'warnung' }); renderNotices(); refreshState(); } catch (e) { fail(e); }
  };
  function renderTopPills(s) {
    const n = s.notices || { warnings: 0, infos: 0 };
    const up = s.update || {};
    upState = up;
    $('#updatePill').hidden = !up.show;
    $('#updatePill').textContent = `⬆ Update ${up.latest || ''}`;
    if (up.ask && !updAsked && $('#newsModal').hidden) { updAsked = true; openUpdate(); }
    const uc = (s.unknown && s.unknown.count) || 0;
    $('#unknownPill').hidden = !uc;
    $('#unknownPill').textContent = `ℹ️ ${uc} ${uc === 1 ? 'neues Ereignis' : 'neue Ereignisse'}`;
    $('#warnPill').hidden = !n.warnings;
    $('#warnPill').textContent = `⚠ ${n.warnings} ${n.warnings === 1 ? 'Warnung' : 'Warnungen'}`;
    $('#infoPill').hidden = !n.infos;
    $('#infoPill').textContent = `ℹ ${n.infos} Ereignis-${n.infos === 1 ? 'Info' : 'Infos'}`;
    const sd = s.senders || {};
    $('#sendersPill').hidden = sd.enforce !== false;
    $('#sendersPill').textContent = `🔓 Freigaben: Sperre aus${sd.unknown ? ` · ${sd.unknown} Absender erkannt` : ''}`;
  }

  // ---------------- Info → Alert anlegen / anpassen
  function openInfoNewAlert(type, infoId) {
    location.hash = 'alerts';
    const base = type.split('.').map((x) => x.replace(/([a-z])([A-Z])/g, '$1-$2')).join('-').toLowerCase();
    newAlert({ name: slugify(base), text: '', source: 'ws', wsEvent: type, filter: { mode: 'und', invert: false, conds: [] }, __infoId: infoId }, true);
    toast('Neuer Alert für dieses Ereignis – Variablen stehen unten in der Liste. Speichern bestätigt die Info.');
  }
  function openInfoAlert(name, infoId) {
    const info = noticeData && noticeData.infos.find((i) => i.id === infoId);
    location.hash = 'alerts';
    setTimeout(() => {
      selectAlert(name);
      if (!draft || !info) return;
      const ren = info.details.renamed || {};
      const swap = (t) => Object.entries(ren).reduce((acc, [a, b]) => acc.split(`{${a}}`).join(`{${b}}`).split(`{${a}|`).join(`{${b}|`), t || '');
      draft.text = swap(draft.text);
      draft.htmlParams = swap(draft.htmlParams);
      if (draft.feedText) draft.feedText = swap(draft.feedText);
      draft.filter.conds = (draft.filter.conds || []).map((c) => ({ ...c, var: ren[c.var] || c.var }));
      draft.__infoId = infoId;
      draft.__removed = info.details.removed || [];
      draft.__added = info.details.added || [];
      const keep = alertBase;
      fillEditor();
      alertBase = keep; // Anpassungen erscheinen als Änderung in der Speicherleiste
      setDirty(true);
      toast(Object.keys(ren).length ? `Umbenannte Variablen ersetzt: ${Object.entries(ren).map(([a, b]) => `${a} → ${b}`).join(', ')}` : 'Neue/weggefallene Variablen sind in der Liste markiert – Speichern bestätigt die Info.', 'warn', 8000);
    }, 50);
  }

  // ================================================================ Leinwand (Einrichtung)
  function cvRender() {
    const c = info.canvas || { w: 1920, h: 1080, individual: false, presets: [] };
    const label = ([w, h]) => `${w} × ${h}${h > w ? ' (Hochformat)' : ''}`;
    const presets = c.presets || [];
    const isPreset = presets.some(([w, h]) => w === c.w && h === c.h);
    $('#cvPreset').innerHTML = presets.map((p) => `<option value="${p[0]}x${p[1]}">${label(p)}</option>`).join('') + '<option value="eigene">eigene …</option>';
    $('#cvPreset').value = isPreset ? `${c.w}x${c.h}` : 'eigene';
    $('#cvW').value = c.w;
    $('#cvH').value = c.h;
    $('#cvIndividual').checked = !!c.individual;
    canvasLabels();
    $$('.preview-frame').forEach((f) => { if (!f.dataset.cw || f === alertFrame()) setPreviewCanvas(f, centralCanvas()); });
  }
  $('#cvPreset').onchange = () => {
    const v = $('#cvPreset').value;
    if (v === 'eigene') return $('#cvW').focus();
    const [w, h] = v.split('x');
    $('#cvW').value = w;
    $('#cvH').value = h;
  };
  $('#cvSave').onclick = async () => {
    const w = parseInt($('#cvW').value, 10);
    const h = parseInt($('#cvH').value, 10);
    const c = centralCanvas();
    const changed = w !== c.w || h !== c.h;
    const convert = changed && confirm(`Leinwand von ${c.w} × ${c.h} auf ${w} × ${h} ändern.\n\nPositionen und Größen mit umrechnen? (empfohlen)\n\nOK = umrechnen · Abbrechen = Werte so lassen`);
    try {
      const r = await api('POST', '/api/canvas', { w, h, individual: $('#cvIndividual').checked, convert });
      info.canvas = { w: r.w, h: r.h, individual: r.individual, presets: r.presets };
      cvRender();
      toast(`Leinwand ${r.w} × ${r.h} gespeichert${r.converted ? ' – Positionen und Größen umgerechnet' : ''}. Die OBS-Browserquellen auf diese Größe stellen.`);
      await Promise.all([loadAlerts().catch(() => {}), loadWidgets().catch(() => {}), loadOverlays().catch(() => {})]);
    } catch (e) { fail(e); }
  };

  // ================================================================ Start
  (async () => {
    try {
      info = await api('GET', '/api/info');
      $('#version').textContent = 'v' + info.version;
      if (!info.publicUrl) {
        try { info.publicUrl = (await api('POST', '/api/settings/public-url', { url: location.origin, auto: true })).publicUrl; } catch (_) { /* egal */ }
      }
    } catch (e) { fail(e); }
    fillSetup();
    cvRender();
    if (info.targets) { targetsList = info.targets; }
    loadTargets();
    await Promise.all([loadAlerts().catch(fail), loadMedia().catch(fail)]);
    await loadNews(true).catch(() => {});
    await refreshState();
    setInterval(refreshState, 2000);
    setInterval(() => loadAlerts().catch(() => {}), 10000);
    showTab(location.hash.slice(1));
  })();
})();
