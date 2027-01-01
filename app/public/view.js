(() => {
  'use strict';
  // Webansicht: /ansicht/<name>  (Vorschau im Editor: /ansicht-vorschau, Entwurf kommt per postMessage)
  const PREVIEW = location.pathname === '/ansicht-vorschau';
  const SLUG = PREVIEW ? '' : decodeURIComponent((location.pathname.match(/^\/ansicht\/([^/]+)/) || [])[1] || '');
  const $ = (s, r = document) => r.querySelector(s);
  const stage = $('#stage');
  const elsBox = $('#els');
  const alertBox = $('#alertBox');
  if (PREVIEW) document.body.classList.add('preview');

  let conf = null; // { view, buttons, chatEventTexts, broadcaster }
  const store = { chat: [], feed: [], stats: {}, queue: { current: null, queue: [], paused: false } };
  const mounted = new Map(); // id -> { key, root, api }
  let alertKey = '';

  // ---------------------------------------------------------------- Hilfen
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hhmm = (t, sec = false) => {
    const d = new Date(t);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}${sec ? `:${p(d.getSeconds())}` : ''}`;
  };
  const listOf = (t) => String(t || '').split(/[\n,;]+/).map((x) => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean);
  const hexA = (hex, pct) => {
    const h = String(hex || '#000').replace('#', '');
    const f = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6);
    const n = parseInt(f, 16) || 0;
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${Math.max(0, Math.min(100, pct ?? 100)) / 100})`;
  };
  const mediaUrl = (f) => (f ? `/media/${String(f).split('/').map(encodeURIComponent).join('/')}` : '');
  function toast(msg, ms = 2500) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => (t.hidden = true), ms);
  }
  async function getJson(u) {
    const r = await fetch(u, { cache: 'no-store', credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(j.error || r.statusText);
    return j;
  }
  async function postJson(u, body) {
    const r = await fetch(u, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-View': '1' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(j.error || r.statusText);
    return j;
  }

  // ---------------------------------------------------------------- Einpassen ins Fenster
  function stageSize() {
    const v = conf.view;
    let h = v.height;
    if (v.heightMode === 'dynamisch') {
      h = 100;
      for (const e of v.elements) h = Math.max(h, e.y + e.h);
      h += 10;
    }
    return { w: v.width, h };
  }
  function fit() {
    if (!conf) return;
    const { w, h } = stageSize();
    stage.style.width = `${w}px`;
    stage.style.height = `${h}px`;
    stage.style.background = conf.view.background || '#0e0e10';
    if (PREVIEW) return; // Editor: Originalgröße
    const dyn = conf.view.heightMode === 'dynamisch';
    document.body.classList.toggle('dyn', dyn);
    const W = window.innerWidth;
    const H = window.innerHeight;
    // Immer ganz einpassen (auch vergrößern); dynamische Höhe: nur Breite, dann scrollen
    const s = dyn ? W / w : Math.min(W / w, H / h);
    const ox = dyn ? 0 : (W - w * s) / 2;
    const oy = dyn ? 0 : (H - h * s) / 2;
    stage.style.transform = `translate(${ox}px, ${oy}px) scale(${s})`;
    $('#scroller').style.height = dyn ? `${h * s}px` : '100%';
  }
  window.addEventListener('resize', fit);

  /** Rahmen in Leinwandgröße (Standard 1920×1080, meldet das Overlay) in eine Fläche einpassen (Overlay, Widget, Alert-Ebene) */
  function fitFrame(frame, w, h) {
    frame._fit = [w, h];
    const cw = Number(frame.dataset.cw) || 1920;
    const ch = Number(frame.dataset.ch) || 1080;
    const s = Math.min(w / cw, h / ch);
    frame.style.transform = `translate(${(w - cw * s) / 2}px, ${(h - ch * s) / 2}px) scale(${s})`;
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'overlay-canvas' || !e.data.canvas) return;
    const f = [...document.querySelectorAll('iframe')].find((x) => x.contentWindow === e.source);
    if (!f) return;
    f.dataset.cw = e.data.canvas.w;
    f.dataset.ch = e.data.canvas.h;
    f.style.width = `${e.data.canvas.w}px`;
    f.style.height = `${e.data.canvas.h}px`;
    if (f._fit) fitFrame(f, f._fit[0], f._fit[1]);
  });

  // ---------------------------------------------------------------- Ton (Pings im Browser erzeugt)
  let actx = null;
  const soundWanted = () => !PREVIEW && conf && (conf.view.alerts.sound || conf.view.elements.some((e) => e.settings.ton && e.settings.ton !== 'aus'));
  function audioReady() { return actx && actx.state === 'running'; }
  function updateTapHint() { $('#tapSound').hidden = !(soundWanted() && !audioReady()); }
  function unlockAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state !== 'running') actx.resume().then(updateTapHint);
    } catch (_) { /* kein Ton */ }
    updateTapHint();
  }
  document.addEventListener('pointerdown', unlockAudio, true);
  function tone(freq, start, dur, vol, type = 'sine') {
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = actx.currentTime + start;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(actx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function playSound(s) {
    if (PREVIEW || !s.ton || s.ton === 'aus') return;
    const vol = Math.max(0, Math.min(1, (s.tonLautstaerke ?? 70) / 100));
    if (s.ton === 'datei') {
      if (!s.tonDatei) return;
      const a = new Audio(mediaUrl(s.tonDatei));
      a.volume = vol;
      a.play().catch(() => updateTapHint());
      return;
    }
    if (!audioReady()) return updateTapHint();
    const v = vol * 0.5;
    if (s.ton === 'ping1') tone(1320, 0, 0.35, v);
    else if (s.ton === 'ping2') { tone(660, 0, 0.18, v); tone(990, 0.13, 0.3, v); }
    else if (s.ton === 'ping3') { tone(1760, 0, 0.09, v, 'triangle'); tone(1760, 0.14, 0.09, v, 'triangle'); }
    else if (s.ton === 'ping4') { tone(523, 0, 1.4, v); tone(1046, 0, 0.9, v * 0.4); tone(1568, 0, 0.5, v * 0.2); }
  }

  // ---------------------------------------------------------------- Blinken
  function blink(item, s) {
    if (!s.blinken) return;
    const colors = String(s.blinkFarben || '#9146ff').split(/[,;\s]+/).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c));
    if (!colors.length) colors.push('#9146ff');
    const target = s.blinkZiel || 'rahmen';
    const host = target === 'ansicht' ? $('#viewBlink') : item.root;
    const cls = target === 'ansicht' ? 'on' : target === 'hintergrund' ? 'blink-bg-on' : 'blink-frame-on';
    const st = host._blink || (host._blink = { timer: null, until: 0, i: 0 });
    st.until = Date.now() + Math.max(0.5, s.blinkDauer || 3) * 1000;
    if (st.timer) return; // läuft schon: nur verlängern
    const step = Math.max(100, (s.blinkIntervall || 0.4) * 1000);
    const tick = () => {
      if (Date.now() >= st.until) {
        host.classList.remove(cls);
        clearInterval(st.timer);
        st.timer = null;
        return;
      }
      const on = st.i % 2 === 0;
      if (on) host.style.setProperty('--blink', colors[(st.i / 2) % colors.length]);
      host.classList.toggle(cls, on);
      st.i++;
    };
    st.i = 0;
    tick();
    st.timer = setInterval(tick, step);
  }
  function notify(item, s) {
    blink(item, s);
    playSound(s);
  }

  // ---------------------------------------------------------------- Chat-Ereignisse (Kopfzeile wie im Chat-Widget)
  const EV = { serie: 'evSerie', abo: 'evAbo', resub: 'evResub', ankuendigung: 'evAnkuendigung', bits: 'evBits', belohnung: 'evBelohnung', cheer: 'evCheer' };
  function evText(tpl, vars) {
    const val = (k) => String((vars || {})[k] ?? '');
    return String(tpl || '')
      .replace(/\[([^[\]]*)\]/g, (_, inner) => ([...inner.matchAll(/\{(\w+)\}/g)].some((x) => !val(x[1])) ? '' : inner))
      .replace(/\{(\w+)\}/g, (_, k) => val(k))
      .replace(/\s{2,}/g, ' ').trim();
  }
  function evHeader(m) {
    if (!m.event || !EV[m.event.type]) return '';
    const texts = (conf && conf.chatEventTexts) || {};
    const tpl = texts[`${EV[m.event.type]}Text`];
    return tpl ? evText(tpl, m.event.vars) : (m.event.system || '');
  }

  // ---------------------------------------------------------------- Elemente
  function baseStyle(root, s) {
    if (s.schrift) root.style.fontSize = `${s.schrift}px`;
    if (s.textFarbe) root.style.color = s.textFarbe;
    if (s.rundung !== undefined) root.style.borderRadius = `${s.rundung}px`;
    if (s.hintergrund) {
      const bg = document.createElement('div');
      bg.className = 'bgfill';
      bg.style.background = hexA(s.hintergrund, s.deckkraft);
      root.appendChild(bg);
    }
  }
  function scrollList(list, top) {
    // Neue Einträge: mitlaufen, außer man hat selbst gescrollt
    const atEdge = top ? list.scrollTop < 40 : list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    return () => {
      if (!atEdge) return false;
      list.scrollTop = top ? 0 : list.scrollHeight;
      return true;
    };
  }

  const RENDER = {
    chat(item, s) {
      const list = document.createElement('div');
      list.className = 'list';
      item.root.querySelector('.content').appendChild(list);
      const bots = new Set(listOf(s.botListe));
      const blocked = new Set(listOf(s.ohneNutzer));
      const hidden = new Set(listOf(s.ausNutzer));
      // Ausblenden: nur normale Nachrichten – Chat-Ereignisse (Resub, Serie …) bleiben sichtbar
      const hide = (m) => {
        if (m.event) return false;
        const login = (m.user.login || '').toLowerCase();
        const nm = (m.user.name || '').toLowerCase();
        if (s.ausBots && (bots.has(login) || bots.has(nm))) return true;
        if (hidden.has(login) || hidden.has(nm)) return true;
        return !!(s.ausBefehle && /^!\S/.test((m.text || '').trim()));
      };
      const row = (m) => {
        if (hide(m)) return null;
        const r = document.createElement('div');
        r.className = 'row';
        r.dataset.id = m.id;
        r.dataset.login = m.user.login || '';
        r.dataset.uid = m.user.id || '';
        const head = s.ereignisse ? evHeader(m) : '';
        if (m.event && !s.ereignisse && !(m.text || '').trim()) return null; // reines Ereignis ohne Text
        let html = '';
        if (head) { r.classList.add('ev'); html += `<span class="evhead">${esc(head)}</span>`; }
        if ((m.text || '').trim() || !head) {
          if (s.uhrzeit) html += `<span class="time">${hhmm(m.at)}</span>`;
          if (s.abzeichen) for (const b of m.user.badges || []) html += `<img class="badge" src="${esc(b.url)}" alt="" referrerpolicy="no-referrer">`;
          html += `<span class="name" style="color:${esc(m.user.color || '#bf94ff')}">${esc(m.user.name || m.user.login)}</span>: `;
          for (const p of m.parts || [{ t: 'text', v: m.text }]) {
            if (p.t === 'emote' && s.emotes) html += `<img class="emote" src="${esc(p.url)}" alt="${esc(p.name)}" title="${esc(p.name)}" referrerpolicy="no-referrer">`;
            else html += esc(p.t === 'emote' ? p.name : p.v);
          }
        }
        r.innerHTML = html;
        return r;
      };
      const add = (m, live) => {
        const r = row(m);
        if (!r) return;
        const keep = scrollList(list, s.neueOben);
        if (s.neueOben) list.prepend(r); else list.appendChild(r);
        while (list.children.length > (s.maxNachrichten || 300)) (s.neueOben ? list.lastElementChild : list.firstElementChild).remove();
        keep();
        if (!live) return;
        const login = (m.user.login || '').toLowerCase();
        const self = (m.user.roles && m.user.roles.broadcaster) || (conf.broadcaster && login === conf.broadcaster.toLowerCase());
        if (s.ohneBots && bots.has(login)) return;
        if (s.ohneEigene && self) return;
        if (s.ohneBefehle && /^!\S/.test((m.text || '').trim()) && !m.event) return;
        if (blocked.has(login)) return;
        notify(item, s);
      };
      store.chat.forEach((m) => add(m, false));
      list.scrollTop = s.neueOben ? 0 : list.scrollHeight;
      return {
        chat: (m) => add(m, true),
        del(what) {
          const rows = [...list.children].filter((r) => what.all
            || (what.ids && what.ids.includes(r.dataset.id))
            || (what.user && r.dataset.login === what.user)
            || (what.userId && r.dataset.uid === what.userId));
          rows.forEach((r) => (s.geloeschte === 'entfernen' ? r.remove() : r.classList.add('deleted')));
        },
      };
    },
    feed(item, s) {
      const list = document.createElement('div');
      list.className = 'list';
      item.root.querySelector('.content').appendChild(list);
      const alertSel = new Set(listOf(s.alertListe));
      const noBlink = new Set(listOf(s.blinkNichtAlerts));
      const modus = s.alertModus || 'alle';
      // Geld ausgegeben? (ältere Einträge ohne Kennzeichen: nach Ereignisart)
      const money = (e) => (e.money === undefined ? ['sub', 'gift', 'bits', 'dono'].includes(e.type) : !!e.money);
      /** Zeigt dieses Element den Eintrag? */
      const visible = (e) => {
        if (s[`zeige_${e.type}`] === false) return false;
        if (s.geldFilter === 'nur' && !money(e)) return false;
        if (s.geldFilter === 'ohne' && money(e)) return false;
        if (e.alert) {
          const inList = alertSel.has(String(e.alert).toLowerCase());
          return modus === 'auswahl' ? inList : !inList;
        }
        return s.ohneAlert !== false; // Ereignis ohne Alert
      };
      const textOf = (e) => {
        if (e.alert && (s.textArt || 'alert') === 'alert' && e.alertText) return `🔔 ${e.alertText}`;
        return e.sys || e.text;
      };
      const fill = (r, e) => {
        const gold = money(e) && s.geldHervorheben !== false;
        r.classList.toggle('noalert', !e.alert);
        r.classList.toggle('money', gold); // Geld geht vor „ohne Alert“
        r.style.background = gold ? (s.farbeGeld || '#7a5c00') : e.alert ? '' : (s.farbeOhneAlert || '#3a2f12');
        r.innerHTML = `${s.uhrzeit ? `<span class="time">${hhmm(e.at)}</span>` : ''}${esc(textOf(e))}${e.message ? `<span class="msg">${esc(e.message)}</span>` : ''}`;
      };
      const rows = new Map(); // id -> Zeile
      const blinks = (e) => s[`blink_${e.type}`] !== false && (e.alert ? !noBlink.has(String(e.alert).toLowerCase()) : s.blinkOhneAlert !== false);
      const add = (e, live) => {
        const old = rows.get(e.id);
        // Ergänzt (Alert + Ereignis zusammengeführt): Zeile ersetzen, nicht erneut blinken
        if (old) {
          if (!visible(e)) { old.remove(); rows.delete(e.id); return; }
          fill(old, e);
          return;
        }
        if (!visible(e)) return;
        const r = document.createElement('div');
        r.className = 'row';
        fill(r, e);
        rows.set(e.id, r);
        const keep = scrollList(list, s.neueOben);
        if (s.neueOben) list.prepend(r); else list.appendChild(r);
        while (list.children.length > (s.maxEintraege || 100)) {
          const gone = s.neueOben ? list.lastElementChild : list.firstElementChild;
          for (const [id, el] of rows) if (el === gone) rows.delete(id);
          gone.remove();
        }
        keep();
        if (live && blinks(e)) notify(item, s);
      };
      store.feed.forEach((e) => add(e, false));
      list.scrollTop = s.neueOben ? 0 : list.scrollHeight;
      return { feed: (e) => add(e, true) };
    },
    queue(item, s) {
      const c = item.root.querySelector('.content');
      let lastIds = new Set();
      const draw = (q, live) => {
        const ids = new Set([...(q.queue || []).map((x) => x.id), q.current && q.current.id].filter(Boolean));
        const fresh = [...ids].some((id) => !lastIds.has(id));
        lastIds = ids;
        const cur = q.current ? esc(q.current.name || q.current.source || 'Alert') : '';
        if (s.darstellung === 'liste') {
          c.innerHTML = `<div class="list">${q.paused ? '<div class="row">⏸ <b>pausiert</b></div>' : ''}
            <div class="row">▶ ${cur || '<i>frei</i>'}</div>
            ${(q.queue || []).map((x, i) => `<div class="row">${i + 1}. ${esc(x.name || x.source || 'Alert')}</div>`).join('') || '<div class="row" style="opacity:.6">nichts wartet</div>'}</div>`;
        } else {
          c.innerHTML = `<div class="big"><div class="num">${(q.queue || []).length}</div><div class="lbl">${q.paused ? '⏸ pausiert · ' : ''}wartend</div>
            <div class="cur">${cur ? `▶ ${cur}` : 'frei'}</div></div>`;
        }
        if (live && fresh) notify(item, s);
      };
      draw(store.queue, false);
      return { queue: (q) => draw(q, true) };
    },
    stats(item, s) {
      const c = item.root.querySelector('.content');
      const draw = () => {
        const st = store.stats || {};
        const run = st.live && st.onlineSince ? Math.floor((Date.now() - st.onlineSince) / 60000) : null;
        const rows = [];
        if (s.zuschauer) rows.push(['👀 Zuschauer', st.live && st.viewers !== null && st.viewers !== undefined ? Number(st.viewers).toLocaleString('de-DE') : '–']);
        if (s.laufzeit) rows.push(['⏱ Live seit', run === null ? 'offline' : `${Math.floor(run / 60)}:${String(run % 60).padStart(2, '0')} h`]);
        if (s.follower) rows.push(['💜 Neue Follower', (st.follows || 0).toLocaleString('de-DE')]);
        if (s.subs) rows.push(['⭐ Neue Subs', (st.subs || 0).toLocaleString('de-DE')]);
        if (s.bits) rows.push(['💎 Bits', (st.bits || 0).toLocaleString('de-DE')]);
        c.innerHTML = `<div class="stats">${rows.map(([l, v]) => `<div class="s"><span>${l}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
      };
      draw();
      const t = setInterval(draw, 30000);
      return { stats: draw, destroy: () => clearInterval(t) };
    },
    clock(item, s) {
      const c = item.root.querySelector('.content');
      const draw = () => {
        const d = new Date();
        c.innerHTML = `<div class="clock"><div>${hhmm(d, s.sekunden)}</div>${s.datum ? `<div class="date">${d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</div>` : ''}</div>`;
      };
      draw();
      const t = setInterval(draw, 1000);
      return { destroy: () => clearInterval(t) };
    },
    overlay(item, s, el) {
      const f = document.createElement('iframe');
      f.className = 'fit';
      f.dataset.relay = '1';
      f.src = `/overlay${s.overlay && s.overlay !== 'standard' ? `/${encodeURIComponent(s.overlay)}` : ''}?ack=0&relay=1${s.ohneAlerts ? '&layers=background,persistent' : ''}`;
      item.root.querySelector('.content').appendChild(f);
      fitFrame(f, el.w, el.h);
      return { resize: (w, h) => fitFrame(f, w, h) };
    },
    widget(item, s, el) {
      if (!s.widget) return {};
      const f = document.createElement('iframe');
      f.className = 'fit';
      f.dataset.relay = '1';
      f.src = `/overlay?widget=${encodeURIComponent(s.widget)}&relay=1`;
      item.root.querySelector('.content').appendChild(f);
      fitFrame(f, el.w, el.h);
      return { resize: (w, h) => fitFrame(f, w, h) };
    },
    image(item, s) {
      if (!s.bild) return {};
      item.root.style.borderRadius = `${s.rundung || 0}px`;
      item.root.querySelector('.content').innerHTML = `<img class="img" src="${esc(mediaUrl(s.bild))}" style="object-fit:${s.anpassen === 'fill' ? 'fill' : s.anpassen}" alt="">`;
      return {};
    },
    background(item, s) {
      const c = item.root.querySelector('.content');
      item.root.style.borderRadius = `${s.rundung || 0}px`;
      c.style.background = s.farbe;
      if (s.bild) {
        c.style.backgroundImage = `url("${mediaUrl(s.bild)}")`;
        c.style.backgroundSize = s.anpassen === 'fill' ? '100% 100%' : s.anpassen;
        c.style.backgroundPosition = 'center';
        c.style.backgroundRepeat = 'no-repeat';
      }
      return {};
    },
    text(item, s) {
      const c = item.root.querySelector('.content');
      c.innerHTML = `<div class="text" style="text-align:${{ links: 'left', mitte: 'center', rechts: 'right' }[s.ausrichtung] || 'left'};font-weight:${s.fett ? 700 : 400}">${esc(s.text)}</div>`;
      return {};
    },
    button(item, s, el) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.style.background = s.farbe;
      b.style.color = s.textFarbe;
      b.style.borderRadius = `${s.rundung}px`;
      b.style.fontSize = `${s.schrift}px`;
      b.innerHTML = `${s.bild ? `<img src="${esc(mediaUrl(s.bild))}" alt="">` : ''}<span>${esc(s.beschriftung)}</span>`;
      if (!conf.buttons) {
        b.disabled = true;
        b.title = 'Knöpfe funktionieren nur in geschützten Webansichten';
      }
      b.addEventListener('click', async () => {
        if (PREVIEW) return toast('Vorschau: Knöpfe lösen hier nichts aus');
        if (s.abfrage && !confirm(`„${s.beschriftung}“ wirklich auslösen?`)) return;
        b.classList.remove('ok', 'fail');
        try {
          const r = await postJson(`/ansicht/${encodeURIComponent(SLUG)}/knopf`, { id: el.id });
          b.classList.add('ok');
          toast(r.message || 'Erledigt');
        } catch (e) {
          b.classList.add('fail');
          toast(`Fehler: ${e.message}`, 4000);
        }
        setTimeout(() => b.classList.remove('ok', 'fail'), 1200);
      });
      item.root.querySelector('.content').appendChild(b);
      return {};
    },
  };

  function place(root, el, z) {
    root.style.left = `${el.x}px`;
    root.style.top = `${el.y}px`;
    root.style.width = `${el.w}px`;
    root.style.height = `${el.h}px`;
    root.style.zIndex = String(z + 1);
  }
  /** Elemente abgleichen: Position ändern ohne Neuaufbau, Inhalt nur bei geänderten Einstellungen neu */
  function render() {
    const els = conf.view.elements;
    const keep = new Set();
    els.forEach((el, i) => {
      keep.add(el.id);
      const key = `${el.type}|${JSON.stringify(el.settings)}|${conf.buttons}`;
      let item = mounted.get(el.id);
      if (item && item.key !== key) {
        if (item.api.destroy) item.api.destroy();
        item.root.remove();
        item = null;
      }
      if (!item) {
        const root = document.createElement('div');
        root.className = `el el-${el.type}`;
        root.dataset.eid = el.id;
        root.innerHTML = '<div class="content"></div><div class="blink-bg"></div>';
        item = { key, root, api: {}, w: el.w, h: el.h };
        const s = el.settings || {};
        if (['chat', 'feed', 'queue', 'stats', 'clock', 'text'].includes(el.type)) baseStyle(root, s);
        // Inhalt über dem Hintergrund
        root.appendChild(root.querySelector('.content'));
        root.appendChild(root.querySelector('.blink-bg'));
        elsBox.appendChild(root);
        try { item.api = (RENDER[el.type] || (() => ({})))(item, s, el) || {}; } catch (e) { console.error(e); }
        mounted.set(el.id, item);
      }
      place(item.root, el, i);
      if ((item.w !== el.w || item.h !== el.h) && item.api.resize) item.api.resize(el.w, el.h);
      item.w = el.w;
      item.h = el.h;
    });
    for (const [id, item] of mounted) {
      if (keep.has(id)) continue;
      if (item.api.destroy) item.api.destroy();
      item.root.remove();
      mounted.delete(id);
    }
    renderAlerts();
    fit();
    updateTapHint();
  }
  function renderAlerts() {
    const a = conf.view.alerts || { mode: 'keine' };
    const q = new URLSearchParams({ layers: 'alerts', ack: '0', view: '1', relay: '1' });
    if (a.mode === 'auswahl') q.set('nur', (a.list || []).join(','));
    if (a.mode === 'alle' && (a.list || []).length) q.set('ohne', a.list.join(','));
    if (a.mode === 'alle') q.set('ziele', a.targets === 'alle' ? 'alle' : (Array.isArray(a.targets) ? a.targets : ['standard']).join(','));
    if (!a.sound || PREVIEW) q.set('ton', '0');
    const key = a.mode === 'keine' ? '' : q.toString();
    const { w, h } = stageSize();
    if (key !== alertKey) {
      alertKey = key;
      alertBox.innerHTML = '';
      if (key) {
        const f = document.createElement('iframe');
        f.src = `/overlay?${key}`;
        f.dataset.relay = '1';
        f.allow = 'autoplay';
        alertBox.appendChild(f);
      }
    }
    const f = alertBox.querySelector('iframe');
    if (f) fitFrame(f, w, h);
  }
  const each = (fn) => mounted.forEach((item) => { try { fn(item.api); } catch (e) { console.error(e); } });

  // ---------------------------------------------------------------- Daten
  async function loadData() {
    try {
      const d = await getJson(PREVIEW ? '/api/views/daten' : `/ansicht/${encodeURIComponent(SLUG)}/daten`);
      store.chat = d.chat || [];
      store.feed = d.entries || [];
      store.stats = d.stats || {};
      store.queue = d.queue || store.queue;
    } catch (_) { /* später per SSE */ }
  }
  // Eingebettete Overlays/Widgets/Alert-Ebene bekommen die Ereignisse von hier (nur eine Verbindung zum Server)
  const RELAY_EVENTS = ['hello', 'alert', 'end', 'widgets', 'overlays', 'event', 'session-reset', 'chat', 'chat-delete', 'css', 'sbevent', 'media-state'];
  const relayCache = {};
  const relay = (event, data, target) => {
    const frames = target ? [target] : [...document.querySelectorAll('iframe[data-relay]')].map((f) => f.contentWindow);
    frames.forEach((w) => { try { w.postMessage({ __relay: true, event, data }, location.origin); } catch (_) { /* egal */ } });
  };
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.__relayReady) return;
    ['hello', 'widgets', 'overlays'].forEach((ev) => { if (relayCache[ev] !== undefined) relay(ev, relayCache[ev], e.source); });
  });
  function connectEvents() {
    const es = new EventSource('/events?ack=0');
    RELAY_EVENTS.forEach((ev) => es.addEventListener(ev, (e) => {
      if (ev === 'hello' || ev === 'widgets' || ev === 'overlays') relayCache[ev] = e.data;
      relay(ev, e.data);
    }));
    es.addEventListener('chat', (e) => {
      const m = JSON.parse(e.data);
      store.chat.push(m);
      if (store.chat.length > 1000) store.chat.shift();
      each((a) => a.chat && a.chat(m));
    });
    es.addEventListener('chat-delete', (e) => {
      const w = JSON.parse(e.data);
      each((a) => a.del && a.del(w));
    });
    es.addEventListener('feed', (e) => {
      const f = JSON.parse(e.data);
      // update = Alert und Ereignis wurden zusammengeführt: vorhandenen Eintrag ersetzen
      const i = f.update ? store.feed.findIndex((x) => x.id === f.id) : -1;
      if (i >= 0) store.feed[i] = f;
      else {
        store.feed.push(f);
        if (store.feed.length > 500) store.feed.shift();
      }
      each((a) => a.feed && a.feed(f));
    });
    es.addEventListener('stats', (e) => { store.stats = JSON.parse(e.data); each((a) => a.stats && a.stats()); });
    // Nach dem Archivieren (Stream vorbei): Ereignisliste leer neu aufbauen
    es.addEventListener('feed-clear', () => { store.feed.length = 0; loadConfig(true); });
    // „Webansichten leeren“: betroffene Listen leeren und alle Elemente neu aufbauen
    es.addEventListener('views-reset', (e) => {
      const w = JSON.parse(e.data);
      if (w.chat) store.chat.length = 0;
      if (w.entries) store.feed.length = 0;
      mounted.forEach((item) => { if (item.api.destroy) item.api.destroy(); });
      mounted.clear();
      elsBox.innerHTML = '';
      render();
    });
    es.addEventListener('queue-state', (e) => { store.queue = JSON.parse(e.data); each((a) => a.queue && a.queue(store.queue)); });
    if (!PREVIEW) es.addEventListener('views', () => loadConfig(true));
    // Warnungen des Servers (z.B. mehrere Alerts auf ein Ereignis) kurz einblenden
    es.addEventListener('notice', (e) => {
      const n = JSON.parse(e.data);
      if (n.kind === 'warnung' && !PREVIEW) toast(`⚠ ${n.title}`, 2000);
    });
    // Neue Ereignisse ohne Alert: beim ersten Empfang 5 s gut sichtbar, danach kleines Symbol mit Anzahl bis erledigt
    es.addEventListener('unknown', (e) => {
      if (PREVIEW) return;
      const u = JSON.parse(e.data);
      const icon = $('#unkIcon');
      $('b', icon).textContent = u.count || '';
      if (u.fresh) {
        toast(u.fresh.kind === 'ws' ? `ℹ️ Neues Ereignis ${u.fresh.id} – noch nicht verwendet` : `ℹ️ Alert „${u.fresh.id}“ empfangen, aber nicht angelegt`, 5000);
        $('#toast').classList.add('toast-big');
        clearTimeout(icon.timer);
        icon.hidden = true;
        icon.timer = setTimeout(() => { $('#toast').classList.remove('toast-big'); icon.hidden = !(Number($('b', icon).textContent) > 0); }, 5000);
      } else if (!$('#toast').classList.contains('toast-big')) icon.hidden = !(u.count > 0);
    });
    // Nach einer neuen Server-Version neu laden
    let ver = null;
    es.addEventListener('hello', (e) => {
      let v = null;
      try { v = JSON.parse(e.data).version || null; } catch (_) { /* alt */ }
      if (ver && v && v !== ver) setTimeout(() => location.reload(), 500);
      ver = v;
    });
  }

  // ---------------------------------------------------------------- Zugriff / Anmelden
  let polling = null;
  function showLock(info) {
    document.title = info.name || 'Webansicht';
    $('#lockName').textContent = info.name || 'Webansicht';
    $('#lockForm').hidden = !(info.adminLogin || info.hasPassword);
    $('#lock').hidden = false;
  }
  $('#lockForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#lockErr').hidden = true;
    try {
      await postJson(`/ansicht/${encodeURIComponent(SLUG)}/login`, { password: $('#lockPw').value });
      $('#lockPw').value = '';
      loadConfig(true);
    } catch (err) {
      $('#lockErr').textContent = err.message;
      $('#lockErr').hidden = false;
    }
  });
  $('#devBtn').addEventListener('click', async () => {
    try {
      const r = await postJson(`/ansicht/${encodeURIComponent(SLUG)}/geraet`, {});
      $('#devCode').textContent = r.code;
      $('#devWait').hidden = false;
      $('#devBtn').hidden = true;
      clearInterval(polling);
      polling = setInterval(async () => {
        try {
          const p = await getJson(`/ansicht/${encodeURIComponent(SLUG)}/geraet/${r.pollId}`);
          if (p.status === 'offen') return;
          clearInterval(polling);
          $('#devWait').hidden = true;
          $('#devBtn').hidden = false;
          if (p.status === 'freigegeben') loadConfig(true);
          else { $('#lockErr').textContent = p.status === 'abgelehnt' ? 'Freigabe abgelehnt' : 'Anfrage abgelaufen – bitte erneut anfragen'; $('#lockErr').hidden = false; }
        } catch (_) { /* weiter versuchen */ }
      }, 2000);
    } catch (err) {
      $('#lockErr').textContent = err.message;
      $('#lockErr').hidden = false;
    }
  });

  let started = false;
  async function loadConfig(again = false) {
    let c;
    try {
      c = await getJson(`/ansicht/${encodeURIComponent(SLUG)}/config`);
    } catch (e) {
      // Ausgeschaltet oder gelöscht: Seite neu laden zeigt den Hinweis des Servers
      if (again) setTimeout(() => location.reload(), 1000);
      return;
    }
    if (c.locked) {
      conf = null;
      mounted.forEach((item) => { if (item.api.destroy) item.api.destroy(); });
      mounted.clear();
      elsBox.innerHTML = '';
      alertBox.innerHTML = '';
      alertKey = '';
      return showLock(c);
    }
    $('#lock').hidden = true;
    const fresh = !conf;
    conf = c;
    document.title = c.view.name;
    if (fresh) {
      await loadData();
      mounted.clear();
      elsBox.innerHTML = '';
    }
    render();
    if (!started) { started = true; connectEvents(); }
  }

  if (PREVIEW) {
    // Entwurf aus dem Editor
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'view-config') return;
      const fresh = !conf;
      conf = e.data.config;
      if (fresh) loadData().then(() => { render(); connectEvents(); });
      else render();
    });
    if (window.parent !== window) window.parent.postMessage({ type: 'view-preview-ready' }, location.origin);
  } else {
    loadConfig();
  }
})();
