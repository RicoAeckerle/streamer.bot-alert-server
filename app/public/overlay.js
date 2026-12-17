(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  // ?ack=0   -> reine Vorschau (meldet nicht "fertig", steuert die Warteschlange nicht)
  // ?local=1 -> keine Server-Verbindung, Alerts kommen per postMessage (Vorschau in der Verwaltung)
  // ?debug   -> Statuszeile unten links
  const LOCAL = params.has('local');
  const ACK = !LOCAL && params.get('ack') !== '0';
  const DEBUG = params.has('debug');
  const LOAD_TIMEOUT_MS = 10000;

  const box = document.getElementById('alert');
  const mediaBox = document.getElementById('media');
  const textBox = document.getElementById('text');
  const dbg = document.getElementById('debug');
  if (DEBUG) document.body.classList.add('debug');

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

  function reloadCss() {
    const link = document.querySelector('link[href^="/custom.css"]');
    if (link) link.href = '/custom.css?t=' + Date.now();
  }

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

  function show(a) {
    if (current) {
      current.done = true;
      cleanup(current);
    }
    const token = { id: a.id, timers: [], el: null, done: false };
    current = token;
    const end = () => finish(token);
    const reveal = () => {
      if (current === token && !token.done) box.classList.add('visible');
    };

    box.className = `alert kind-${a.kind}` + (a.style ? ` style-${a.style}` : '');
    textBox.innerHTML = a.text ? renderText(a.text) : '';
    mediaBox.innerHTML = '';
    status(`Spiele ${a.id} (${a.kind})`);

    if (a.kind === 'video' || a.kind === 'audio') {
      const el = document.createElement(a.kind);
      token.el = el;
      el.preload = 'auto';
      el.playsInline = true;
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
    } else if (a.kind === 'image') {
      const img = new Image();
      img.onload = () => {
        reveal();
        token.timers.push(setTimeout(end, a.duration));
      };
      img.onerror = end;
      img.src = a.src;
      mediaBox.appendChild(img);
    } else {
      requestAnimationFrame(reveal);
      token.timers.push(setTimeout(end, a.duration));
    }
  }

  if (LOCAL) {
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin) return;
      const m = e.data || {};
      if (m.type === 'play' && m.alert) show(m.alert);
      else if (m.type === 'stop' && current) finish(current, false);
      else if (m.type === 'css') reloadCss();
    });
    status('Lokale Vorschau');
    return;
  }

  const es = new EventSource('/events' + (ACK ? '' : '?ack=0'));
  es.addEventListener('hello', () => status('Verbunden – warte auf Alerts'));
  es.addEventListener('alert', (e) => show(JSON.parse(e.data)));
  es.addEventListener('end', (e) => {
    const { id } = JSON.parse(e.data);
    // Server hat den Alert beendet (Überspringen/Timeout oder ein anderes Overlay war schneller)
    if (current && current.id === id) finish(current, false);
  });
  es.addEventListener('css', reloadCss);
  es.onerror = () => status('Verbindung verloren – verbinde neu…');
})();
