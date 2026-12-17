(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  // ?ack=0          -> reine Vorschau (meldet nicht "fertig", steuert die Warteschlange nicht)
  // ?local=1        -> keine Server-Verbindung, alles per postMessage (Vorschau in der Verwaltung)
  // ?widget=<id>    -> nur dieses eine Widget anzeigen (eigene Browserquelle), keine Alerts
  // ?layers=a,b     -> nur bestimmte Ebenen: background, persistent, alerts (Standard: alle)
  // ?debug          -> Statuszeile unten links
  const LOCAL = params.has('local');
  const ONLY = params.get('widget');
  const LAYERS = (params.get('layers') || 'background,persistent,alerts').split(',').map((s) => s.trim());
  const SHOW_ALERTS = !ONLY && LAYERS.includes('alerts');
  const ACK = !LOCAL && SHOW_ALERTS && params.get('ack') !== '0';
  const DEBUG = params.has('debug');
  const LOAD_TIMEOUT_MS = 10000;

  const box = document.getElementById('alert');
  const mediaBox = document.getElementById('media');
  const textBox = document.getElementById('text');
  const mediaPos = document.getElementById('media-pos');
  const textPos = document.getElementById('text-pos');
  const dbg = document.getElementById('debug');
  if (DEBUG) document.body.classList.add('debug');
  if (!SHOW_ALERTS) document.getElementById('layer-alerts').hidden = true;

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

  // ================================================================ Position (1920x1080-Leinwand)
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  function setPos(el, p) {
    if (!p) {
      ['--x', '--y', '--s'].forEach((k) => el.style.removeProperty(k));
      return;
    }
    el.style.setProperty('--x', num(p.x, 960));
    el.style.setProperty('--y', num(p.y, 540));
    el.style.setProperty('--s', num(p.scale, 100) / 100);
  }
  function applyAlertLayout(layout) {
    setPos(mediaPos, layout && layout.media);
    setPos(textPos, layout && layout.text);
  }
  // Widgets füllen die ganze Fläche; verschoben wird um den Abstand zur Bildmitte
  function widgetTransform(l) {
    if (!l) return '';
    const x = num(l.x, 960), y = num(l.y, 540), s = num(l.scale, 100) / 100;
    if (x === 960 && y === 540 && s === 1) return '';
    return `translate(${((x - 960) / 19.2).toFixed(4)}vw, ${((y - 540) / 10.8).toFixed(4)}vh) scale(${s})`;
  }

  function reloadCss() {
    const link = document.querySelector('link[href^="/custom.css"]');
    if (link) link.href = '/custom.css?t=' + Date.now();
  }

  // ================================================================ Widgets
  const mounted = new Map(); // id -> { w, frame, preview }
  const msg = (frame, data) => {
    try { frame.contentWindow.postMessage({ __alertServer: true, ...data }, location.origin); } catch (_) { /* egal */ }
  };
  const broadcastToWidgets = (data) => mounted.forEach((m) => msg(m.frame, data));

  function mountWidget(w, preview = false) {
    const layer = document.getElementById(`layer-${w.layer === 'persistent' ? 'persistent' : 'background'}`);
    const frame = document.createElement('iframe');
    frame.className = 'widget-frame';
    frame.dataset.widget = w.id;
    frame.allow = 'autoplay';
    frame.style.zIndex = String(500 + (w.order || 0));
    frame.style.transform = widgetTransform(w.layout);
    frame.src = w.src + (w.src.includes('?') ? '&' : '?') + (preview ? 'preview=1' : `run=${w.runId}`);
    layer.appendChild(frame);
    mounted.set(w.id, { w, frame, preview });
    status(`Widget ${w.id} gestartet`);
  }

  function unmountWidget(id) {
    const m = mounted.get(id);
    if (!m) return;
    mounted.delete(id);
    msg(m.frame, { type: 'stop' });
    setTimeout(() => m.frame.remove(), Math.max(0, (m.w.fadeOut ?? 0.5) * 1000));
    status(`Widget ${id} gestoppt`);
  }

  function applyWidgets(list) {
    const want = list.filter((w) => (ONLY ? w.id === ONLY : w.showInMain && LAYERS.includes(w.layer)));
    for (const [id, m] of mounted) {
      if (m.preview) continue;
      const w = want.find((x) => x.id === id);
      if (!w || w.runId !== m.w.runId || w.layer !== m.w.layer) {
        unmountWidget(id);
      } else {
        if (JSON.stringify(w.settings) !== JSON.stringify(m.w.settings)) msg(m.frame, { type: 'settings', settings: w.settings });
        if (w.order !== m.w.order) m.frame.style.zIndex = String(500 + (w.order || 0));
        m.frame.style.transform = widgetTransform(w.layout);
        m.w = w;
      }
    }
    for (const w of want) if (!mounted.has(w.id)) mountWidget(w);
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
        finish(current);
      }
      return;
    }
    if (d.__alertServerWidget) {
      const m = [...mounted.values()].find((x) => x.frame.contentWindow === e.source);
      if (!m) return;
      if (d.type === 'hello') {
        msg(m.frame, { type: 'init', id: m.w.id, runId: m.w.runId || null, startData: m.w.startData || {}, settings: m.w.settings || {}, preview: m.preview, layer: m.w.layer });
      } else if (d.type === 'done') {
        if (m.preview) unmountWidget(m.w.id);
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
    if (d.type === 'play' && d.alert) show(d.alert, { hold: !!d.hold });
    else if (d.type === 'stop' && current) finish(current, false);
    else if (d.type === 'alert-layout') {
      applyAlertLayout(d.layout);
      if (current) current.alert.layout = d.layout;
    } else if (d.type === 'widget-layout' && mounted.has(d.id)) {
      const m = mounted.get(d.id);
      m.w.layout = d.layout;
      m.frame.style.transform = widgetTransform(d.layout);
    }
    else if (d.type === 'css') reloadCss();
    else if (d.type === 'widget-preview' && d.widget) {
      [...mounted.keys()].forEach(unmountWidget);
      mountWidget({ ...d.widget, runId: null }, true);
    } else if (d.type === 'widget-stop') {
      [...mounted.keys()].forEach(unmountWidget);
    } else if (d.type === 'widget-event' && d.event) {
      broadcastToWidgets({ type: 'event', event: d.event });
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
    if (token.frame) {
      try { token.frame.src = 'about:blank'; } catch (_) { /* egal */ }
      token.frame = null;
    }
    if (current === token) {
      mediaBox.innerHTML = '';
      textBox.innerHTML = '';
      box.className = 'alert';
      current = null;
    }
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
  function showHtml(a, token, end, reveal, hold) {
    const frame = document.createElement('iframe');
    frame.allow = 'autoplay';
    frame.setAttribute('scrolling', 'no');
    token.frame = frame;
    frame.addEventListener('load', () => {
      if (token.done || token.frame !== frame) return;
      reveal();
      let doc = null;
      try { doc = frame.contentDocument; } catch (_) { /* fremde Herkunft */ }
      if (doc && !hold) {
        // 'ended' blubbert nicht, wird aber in der Capture-Phase am Dokument gesehen
        doc.addEventListener('ended', (e) => {
          if (e.target && e.target.tagName === 'VIDEO' && !e.target.loop) end();
        }, true);
      }
      if (hold) return;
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
            if (!vids.some((v) => !v.paused || v.played.length > 0)) {
              status('HTML-Alert: Video startet nicht – beendet');
              end();
            }
          }, 8000));
        }
      }, 500));
    }, { once: true });
    token.timers.push(setTimeout(() => { if (!box.classList.contains('visible') && !hold) end(); }, LOAD_TIMEOUT_MS));
    frame.src = a.src;
    mediaBox.appendChild(frame);
  }

  function show(a, { hold = false } = {}) {
    if (!SHOW_ALERTS) return;
    if (current) {
      current.done = true;
      cleanup(current);
    }
    // hold = Positionieren in der Vorschau: Alert bleibt stehen, Videos laufen in Schleife
    const token = { id: a.id, alert: a, timers: [], el: null, frame: null, done: false, hold, sdk: false };
    current = token;
    const end = () => finish(token);
    const reveal = () => {
      if (current === token && !token.done) box.classList.add('visible');
    };

    box.className = `alert kind-${a.kind}` + (a.style ? ` style-${a.style}` : '');
    applyAlertLayout(a.layout);
    textBox.innerHTML = a.text ? renderText(a.text) : '';
    mediaBox.innerHTML = '';
    status(`Spiele ${a.id} (${a.kind})`);

    if (a.kind === 'video' || a.kind === 'audio') {
      const el = document.createElement(a.kind);
      token.el = el;
      el.preload = 'auto';
      el.playsInline = true;
      el.loop = hold;
      el.volume = Math.max(0, Math.min(1, (a.volume ?? 100) / 100));
      el.addEventListener('ended', end);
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
          el.play().catch(end);
        });
      };
      el.addEventListener('canplay', start, { once: true });
      token.timers.push(setTimeout(() => { if (!started) end(); }, LOAD_TIMEOUT_MS));
      el.src = a.src;
      mediaBox.appendChild(el);
    } else if (a.kind === 'html') {
      showHtml(a, token, end, reveal, hold);
    } else if (a.kind === 'image') {
      const img = new Image();
      img.onload = () => {
        reveal();
        if (!hold) token.timers.push(setTimeout(end, a.duration));
      };
      img.onerror = end;
      img.src = a.src;
      mediaBox.appendChild(img);
    } else {
      requestAnimationFrame(reveal);
      if (!hold) token.timers.push(setTimeout(end, a.duration));
    }
  }

  if (LOCAL) {
    status('Lokale Vorschau');
    return;
  }

  // ================================================================ Server-Verbindung
  const es = new EventSource('/events' + (ACK ? '' : '?ack=0'));
  es.addEventListener('hello', () => status('Verbunden – warte auf Alerts'));
  es.addEventListener('alert', (e) => {
    const a = JSON.parse(e.data);
    show(a);
    broadcastToWidgets({ type: 'alert-playing', alert: { id: a.id, name: a.name, text: a.text, kind: a.kind } });
  });
  es.addEventListener('end', (e) => {
    const { id } = JSON.parse(e.data);
    // Server hat den Alert beendet (Überspringen/Timeout oder ein anderes Overlay war schneller)
    if (current && current.id === id) finish(current, false);
    broadcastToWidgets({ type: 'alert-finished', alert: { id } });
  });
  es.addEventListener('widgets', (e) => applyWidgets(JSON.parse(e.data).list || []));
  es.addEventListener('event', (e) => broadcastToWidgets({ type: 'event', event: JSON.parse(e.data) }));
  es.addEventListener('session-reset', () => broadcastToWidgets({ type: 'session-reset' }));
  es.addEventListener('css', reloadCss);
  es.onerror = () => status('Verbindung verloren – verbinde neu…');
})();
