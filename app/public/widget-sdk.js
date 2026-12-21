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
  params.forEach(function (v, k) { urlVars[k] = v; });
  var ctx = null;
  var readyCbs = [];
  var handlers = {};
  var previewStore = {};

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
    media: function (name) { return '/media/' + encodeURIComponent(name); },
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
