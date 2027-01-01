/*
 * Alert-Server Widget-SDK
 * Einbinden im Widget:  <script src="/widget-sdk.js"></script>
 * Doku: docs/widgets.md
 */
(function () {
  'use strict';
  if (window.AlertServer) return;

  var m = /^\/widgets\/([^/]+)\//.exec(location.pathname);
  var ID = m ? decodeURIComponent(m[1]) : '';
  var params = new URLSearchParams(location.search);
  var inFrame = window.parent !== window;
  // Ohne Widget-Ordner im Pfad: HTML-Alert aus den Medien (/media/…)
  var IS_ALERT = !ID;
  var urlVars = {};
  params.forEach(function (v, k) { if (k !== 'pv') urlVars[k] = v; });
  var ctx = null;
  var readyCbs = [];
  var handlers = {};
  var previewStore = {};

  // ================================================================ Vorschau-Steuerung (Pause / Ton aus)
  // Nur in den Vorschauen der Verwaltung (Adresse enthält pv=1) – in OBS wird hier nichts verändert.
  // Hält auch Widgets an, die per requestAnimationFrame/Zeitrechnung animieren oder Musik mit new Audio() bzw.
  // Web Audio abspielen: Medien und AudioContexte werden gemerkt, die Zeit (performance.now, Date.now, rAF-Zeitstempel)
  // steht während der Pause still, fällige Timer laufen erst nach „Weiter“.
  var PV = params.get('pv') === '1';
  var pv = { paused: false, muted: false, offset: 0, pausedAt: 0 };
  var pvApply = function () {};
  if (PV) (function () {
    var media = [];        // WeakRefs auf alle Medien, die abgespielt wurden (auch ohne DOM)
    var ctxs = [];         // AudioContexte
    var heldMedia = [];    // während der Pause angehaltene Medien
    var queue = [];        // während der Pause fällige Timer/Frames
    var realPerfNow = performance.now.bind(performance);
    var realDateNow = Date.now;
    var realRAF = window.requestAnimationFrame.bind(window);
    var realCAF = window.cancelAnimationFrame.bind(window);
    var realST = window.setTimeout.bind(window);
    var realSI = window.setInterval.bind(window);
    var ref = function (o) { return typeof WeakRef === 'function' ? new WeakRef(o) : { deref: function () { return o; } }; };
    var alive = function (list) { return list.map(function (r) { return r.deref(); }).filter(Boolean); };
    var frozen = function () { return pv.paused ? pv.pausedAt : realPerfNow(); };
    // Zeit
    performance.now = function () { return frozen() - pv.offset; };
    var dateBase = realDateNow() - realPerfNow();
    Date.now = function () { return Math.round(dateBase + frozen() - pv.offset); };
    // requestAnimationFrame: während der Pause zurückhalten, Zeitstempel ohne Pausenzeit
    var rafSeq = 0;
    var rafMap = {};
    window.requestAnimationFrame = function (cb) {
      var id = ++rafSeq;
      var run = function (t) {
        if (!rafMap[id]) return;
        if (pv.paused) { queue.push(function () { rafMap[id] = realRAF(run); }); return; }
        delete rafMap[id];
        cb(t - pv.offset);
      };
      rafMap[id] = realRAF(run);
      return id;
    };
    window.cancelAnimationFrame = function (id) { if (rafMap[id]) { realCAF(rafMap[id]); delete rafMap[id]; } };
    // Timer: zählen in der Zeit des Widgets – während der Pause fällige laufen erst nach „Weiter“ (mit Restzeit)
    var realCT = window.clearTimeout.bind(window);
    var tSeq = 1e6;
    var tMap = {};
    window.setTimeout = function (fn, ms) {
      var args = Array.prototype.slice.call(arguments, 2);
      if (typeof fn !== 'function') return realST(fn, ms);
      var self = this;
      var id = ++tSeq;
      var due = performance.now() + Math.max(0, Number(ms) || 0);
      var check = function () {
        if (!tMap[id]) return;
        if (pv.paused) { queue.push(check); return; }
        var rest = due - performance.now();
        if (rest > 1) { tMap[id] = realST(check, rest); return; }
        delete tMap[id];
        fn.apply(self, args);
      };
      tMap[id] = realST(check, Math.max(0, Number(ms) || 0));
      return id;
    };
    window.clearTimeout = function (id) {
      if (tMap[id]) { realCT(tMap[id]); delete tMap[id]; } else realCT(id);
    };
    window.setInterval = function (fn, ms) {
      var args = Array.prototype.slice.call(arguments, 2);
      if (typeof fn !== 'function') return realSI(fn, ms);
      var self = this;
      var waiting = false;
      return realSI(function () {
        if (pv.paused) { if (!waiting) { waiting = true; queue.push(function () { waiting = false; fn.apply(self, args); }); } return; }
        fn.apply(self, args);
      }, ms);
    };
    // Medien (auch new Audio() ohne DOM) merken
    var realPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (media.every(function (r) { return r.deref() !== this; }, this)) media.push(ref(this));
      if (pv.muted && !this.__pvMuted) { this.__pvMuted = true; this.__pvWasMuted = this.muted; this.muted = true; }
      if (pv.paused) { if (heldMedia.indexOf(this) < 0) heldMedia.push(this); return Promise.resolve(); }
      return realPlay.apply(this, arguments);
    };
    // Web Audio
    ['AudioContext', 'webkitAudioContext'].forEach(function (name) {
      var AC = window[name];
      if (typeof AC !== 'function') return;
      var Wrapped = function (opts) {
        var c = opts !== undefined ? new AC(opts) : new AC();
        ctxs.push(ref(c));
        if (pv.paused || pv.muted) { try { c.suspend(); } catch (_) { /* egal */ } }
        return c;
      };
      Wrapped.prototype = AC.prototype;
      window[name] = Wrapped;
    });
    pvApply = function (paused, muted) {
      var wasPaused = pv.paused;
      var wasMuted = pv.muted;
      if (paused && !wasPaused) {
        pv.pausedAt = realPerfNow();
        pv.paused = true;
        alive(media).forEach(function (el) { if (!el.paused) { el.pause(); if (heldMedia.indexOf(el) < 0) heldMedia.push(el); } });
      } else if (!paused && wasPaused) {
        pv.offset += realPerfNow() - pv.pausedAt;
        pv.paused = false;
        heldMedia.splice(0).forEach(function (el) { try { var r = realPlay.call(el); if (r && r.catch) r.catch(function () {}); } catch (_) { /* egal */ } });
        queue.splice(0).forEach(function (fn) { try { fn(); } catch (e) { console.error('[widget]', e); } });
      }
      pv.muted = !!muted;
      if (pv.muted !== wasMuted) {
        alive(media).forEach(function (el) {
          if (pv.muted && !el.__pvMuted) { el.__pvMuted = true; el.__pvWasMuted = el.muted; el.muted = true; }
          if (!pv.muted && el.__pvMuted) { el.__pvMuted = false; el.muted = !!el.__pvWasMuted; }
        });
      }
      alive(ctxs).forEach(function (c) {
        try { if (pv.paused || pv.muted) c.suspend(); else c.resume(); } catch (_) { /* egal */ }
      });
      if (paused !== wasPaused || pv.muted !== wasMuted) emit('preview', { paused: pv.paused, muted: pv.muted });
    };
  })();

  function emit(ev, data) {
    (handlers[ev] || []).slice().forEach(function (fn) {
      try { fn(data); } catch (e) { console.error('[widget]', e); }
    });
  }

  function setContext(c) {
    var first = !ctx;
    ctx = c;
    if (first) {
      readyCbs.splice(0).forEach(function (cb) {
        try { cb(ctx); } catch (e) { console.error('[widget]', e); }
      });
      emit('start', ctx);
    }
  }

  function handle(msg) {
    if (!msg || msg.__alertServer !== true) return;
    switch (msg.type) {
      case 'init':
        setContext({
          id: msg.id, runId: msg.runId, startData: msg.startData || {}, settings: msg.settings || {}, preview: !!msg.preview,
          layer: msg.layer, kind: msg.kind || 'widget', vars: msg.vars || {}, alert: msg.alert || null,
          instance: msg.instance || null, overlay: msg.overlay || null,
        });
        break;
      case 'settings':
        if (ctx) ctx.settings = msg.settings || {};
        emit('settings', msg.settings || {});
        break;
      case 'event':
        emit('event', msg.event);
        if (msg.event && msg.event.kind === 'alert') emit('alert', msg.event);
        break;
      case 'alert-playing': emit('alert-playing', msg.alert); break;
      case 'alert-finished': emit('alert-finished', msg.alert); break;
      case 'session-reset': emit('session-reset', {}); break;
      case 'chat': emit('chat', msg.message); break;
      case 'chat-delete': emit('chat-delete', msg.what || {}); break;
      case 'streamerbot': emit('streamerbot', msg.event); break;
      case 'stop': emit('stop', {}); break;
      case 'preview': pvApply(!!msg.paused, !!msg.muted); break;
    }
  }

  function json(method, url, body) {
    return fetch(url, {
      method: method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) throw new Error(d.error || 'Fehler');
      return d;
    });
  }

  if (inFrame) {
    window.addEventListener('message', function (e) {
      if (e.origin === location.origin) handle(e.data);
    });
    window.parent.postMessage({ __alertServerWidget: true, type: 'hello', id: ID }, location.origin);
    if (IS_ALERT) {
      // Ohne Antwort (z.B. als eigene Browserquelle eingebettet): Variablen aus der Adresse
      setTimeout(function () {
        if (!ctx) setContext({ id: '', kind: 'alert', runId: null, startData: urlVars, vars: urlVars, settings: {}, preview: false, layer: 'alerts', alert: null });
      }, 1000);
    }
  } else if (IS_ALERT) {
    // HTML-Alert direkt im Browser geöffnet: Variablen aus der Adresse (?user=Test&count=3)
    setTimeout(function () {
      setContext({ id: '', kind: 'alert', runId: null, startData: urlVars, vars: urlVars, settings: {}, preview: true, layer: 'alerts', alert: null });
    }, 0);
  } else {
    // Direkt im Browser geöffnet (Entwicklung): eigene Verbindung zum Server
    json('GET', '/widget-api/' + encodeURIComponent(ID) + '/context').then(function (c) {
      setContext({ id: c.id, runId: c.runId, startData: c.startData, settings: c.settings, preview: params.has('preview'), layer: c.layer });
    }).catch(function (e) {
      console.warn('[widget] Kein Kontext vom Server:', e.message);
      setContext({ id: ID, runId: null, startData: {}, settings: {}, preview: true });
    });
    var es = new EventSource('/events?ack=0');
    es.addEventListener('event', function (e) { handle({ __alertServer: true, type: 'event', event: JSON.parse(e.data) }); });
    es.addEventListener('session-reset', function () { handle({ __alertServer: true, type: 'session-reset' }); });
    es.addEventListener('chat', function (e) { handle({ __alertServer: true, type: 'chat', message: JSON.parse(e.data) }); });
    es.addEventListener('chat-delete', function (e) { handle({ __alertServer: true, type: 'chat-delete', what: JSON.parse(e.data) }); });
    es.addEventListener('sbevent', function (e) { handle({ __alertServer: true, type: 'streamerbot', event: JSON.parse(e.data) }); });
    es.addEventListener('widgets', function (e) {
      var w = (JSON.parse(e.data).list || []).filter(function (x) { return x.id === ID; })[0];
      if (w && ctx && JSON.stringify(w.settings) !== JSON.stringify(ctx.settings)) handle({ __alertServer: true, type: 'settings', settings: w.settings });
    });
  }

  var isPreview = function () { return !ctx || ctx.preview; };
  // Speicher nur im Arbeitsspeicher: Vorschau und HTML-Alerts (haben keinen eigenen Speicher)
  var memOnly = function () { return isPreview() || IS_ALERT; };

  window.AlertServer = {
    /** Name (Ordner) des Widgets */
    id: ID,
    /** Kontext: { id, runId, startData, settings, preview, layer, instance, overlay } – instance/overlay: Instanz im Overlay */
    get context() { return ctx; },
    get settings() { return ctx ? ctx.settings : {}; },
    get startData() { return ctx ? ctx.startData : {}; },
    /** 'widget' oder 'alert' (HTML-Alert aus den Medien) */
    get kind() { return ctx ? ctx.kind || 'widget' : (IS_ALERT ? 'alert' : 'widget'); },
    /** HTML-Alert: Variablen aus Streamer.bot (z.B. vars.user) */
    get vars() { return ctx ? ctx.vars || {} : urlVars; },
    get preview() { return isPreview(); },
    /** Vorschau der Verwaltung: angehalten bzw. stumm (Ereignis 'preview' bei Änderung) */
    get paused() { return pv.paused; },
    get muted() { return pv.muted; },

    /** Aufruf, sobald das Widget seine Startdaten hat */
    ready: function (cb) { if (ctx) cb(ctx); else readyCbs.push(cb); },

    /**
     * Ereignisse: 'start', 'settings', 'event', 'alert', 'alert-playing', 'alert-finished', 'session-reset', 'stop',
     *            'chat' (neue Chatnachricht), 'chat-delete' ({ ids } | { user } | { all: true })
     * Gibt eine Funktion zum Abmelden zurück.
     */
    on: function (ev, fn) {
      (handlers[ev] = handlers[ev] || []).push(fn);
      return function () { handlers[ev] = (handlers[ev] || []).filter(function (f) { return f !== fn; }); };
    },

    /** Widget ist fertig (z.B. Abspann durchgelaufen) – der Server stoppt es */
    done: function () {
      if (inFrame) {
        window.parent.postMessage({ __alertServerWidget: true, type: 'done', id: ID, runId: ctx && ctx.runId }, location.origin);
      } else if (ctx && ctx.runId) {
        json('POST', '/widget-api/' + encodeURIComponent(ID) + '/done', { runId: ctx.runId }).catch(function () {});
      }
    },

    /** URL einer Datei aus dem Medien-Ordner bzw. aus dem eigenen Widget-Ordner */
    media: function (name) { return '/media/' + String(name || '').split('/').map(encodeURIComponent).join('/'); },
    asset: function (rel) { return '/widgets/' + encodeURIComponent(ID) + '/' + String(rel).replace(/^\/+/, ''); },

    /** Kleiner dauerhafter Speicher pro Widget (max. 1 MB JSON). In der Vorschau und in HTML-Alerts nur im Arbeitsspeicher. */
    storage: {
      get: function (key) {
        var p = memOnly() ? Promise.resolve(previewStore)
          : json('GET', '/widget-api/' + encodeURIComponent(ID) + '/storage').then(function (d) { return d.data; });
        return p.then(function (all) { return key === undefined ? all : all[key]; });
      },
      set: function (key, value) {
        if (memOnly()) { previewStore[key] = value; return Promise.resolve(); }
        return json('POST', '/widget-api/' + encodeURIComponent(ID) + '/storage', { key: key, value: value });
      },
      setAll: function (obj) {
        if (memOnly()) { previewStore = obj || {}; return Promise.resolve(); }
        return json('PUT', '/widget-api/' + encodeURIComponent(ID) + '/storage', obj || {});
      },
      clear: function () {
        if (memOnly()) { previewStore = {}; return Promise.resolve(); }
        return json('DELETE', '/widget-api/' + encodeURIComponent(ID) + '/storage');
      },
    },

    /** Chat (aus Streamer.bot): letzte Nachrichten; neue kommen über on('chat'), Löschungen über on('chat-delete') */
    chat: {
      history: function (limit) {
        return json('GET', '/chat/history?limit=' + (limit || 50)).then(function (d) { return d.messages; });
      },
    },

    /** Stream-Protokoll abfragen: { kind: 'alert'|'event', type: 'follow,first-words', since, limit } */
    session: {
      events: function (filter) {
        var q = new URLSearchParams();
        Object.keys(filter || {}).forEach(function (k) { if (filter[k] !== undefined && filter[k] !== null) q.set(k, filter[k]); });
        return json('GET', '/session/events?' + q.toString()).then(function (d) { return d.events; });
      },
    },

    /**
     * Credits von Streamer.bot (z.B. für einen Abspann):
     * { at, credits: { events: { follows: [...], subs: [...], cheers: [...], raided: [...] … }, users: { users, moderators, vips … },
     *   hypeTrain: { conductors, contributors }, top: { allBits, monthBits, weekBits, channelRewards } } }
     */
    credits: function () {
      return json('GET', '/widget-api/credits');
    },

    /**
     * Streamer.bot-Ereignisse. Live: AlertServer.on('streamerbot', function (e) { e.type, e.data, e.vars, e.at })
     * – nur Arten, die das Widget in widget.json unter "streamerbot" anmeldet. Rückblick aus dem Ereignisspeicher:
     */
    streamerbot: {
      events: function (filter) {
        var q = new URLSearchParams();
        Object.keys(filter || {}).forEach(function (k) { if (filter[k] !== undefined && filter[k] !== null) q.set(k, filter[k]); });
        return json('GET', '/widget-api/sbevents?' + q.toString()).then(function (d) { return d.events; });
      },
    },
  };
})();
