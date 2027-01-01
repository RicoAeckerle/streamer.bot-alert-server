/*
 * Credits-Widget für den Streamer.bot-Alert-Server (ab 0.6.3)
 * -----------------------------------------------------------
 * Datenquellen (alle über den Alert-Server, keine eigene Verbindung zu Streamer.bot):
 *   1. AlertServer.credits()             Namen aus den Streamer.bot-Credits (ohne Mengen)
 *   2. AlertServer.streamerbot.events()  Rohdaten: Mengen, Sub-Stufen
 *   3. AlertServer.chat.history()        Rollen und Badges der Chatter
 *   4. AlertServer.session.events()      Stream-Protokoll (Alerts und /event-Aufrufe)
 * Dieselbe Spende kann aus mehreren Quellen kommen und wird nur einmal gezählt (siehe spendenMischen).
 *
 * Start: /widget/credits/start?lied=outro.mp3&zeit=90 (beides optional)
 *   nur Lied: Laufzeit = Länge des Liedes      Zeit: Laufzeit = Zeit, Lied wird am Ende ausgeblendet
 *   kein Lied: Einstellung "musik", sonst das mitgelieferte musik/Credits.mp3
 */
(function () {
  'use strict';

  const AS = window.AlertServer;
  const RANGFOLGE = ['mod', 'vip', 't3', 't2', 't1', 'prime', 'follower'];   // bestimmt die Farbe
  const SPENDEN = ['gifts', 'bits', 'donos'];   // jede Spende ist ein eigener Eintrag
  const DOPPELT_MS = 120000;                // gleiche Spende aus zwei Quellen liegt höchstens so weit auseinander
  const STANDARD_LIED = 'Credits.mp3';
  const TEMPO_OHNE_LIED = 80;               // px/s bei 1920x1080, falls gar kein Lied geladen werden kann
  const STUFE_GUELTIG_MS = 32 * 86400000;   // gemerkte Sub-Stufen gelten gut einen Monat
  const STOP_MS = 1400;                     // passend zu fadeOut in widget.json

  const $ = (id) => document.getElementById(id);
  const el = $('credits');

  let S = {};               // Einstellungen
  let lauf = { runId: null, lied: '', zeit: 0 };
  let vorschau = false;
  let speicherKey = 'lauf';
  let daten = null;         // { kategorien: Map id -> Einträge, rollen: Map }
  let audio = null;
  let audioWert = null;
  let start = null;         // performance.now() bei Position 0
  let stopZeit = null;
  let fertig = false;
  let raf = 0;
  let hoehe = 0;
  let ladeNr = 0;
  let designNr = 0;

  const log = (...a) => console.log('[Credits]', ...a);
  const warn = (...a) => console.warn('[Credits]', ...a);

  /* ===================== Kleine Helfer ===================== */

  /** Zahl aus 5, "5,50", "1.234,50 €" oder "$5.50" */
  function num(v, ersatz) {
    if (typeof v === 'number') return isFinite(v) ? v : ersatz;
    let t = (String(v ?? '').match(/-?\d[\d.,]*/) || [''])[0];
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    const n = parseFloat(t.replace(',', '.'));
    return isFinite(n) ? n : ersatz;
  }
  /** 1 Pixel bei 1920x1080, umgerechnet auf die Leinwand (wie --e in style.css) */
  const einheit = () => Math.min(window.innerWidth, window.innerHeight) / 1080 || 1;
  const wahr = (v) => v === true || /^(true|1)$/i.test(String(v));
  const schluessel = (n) => String(n).trim().toLowerCase();
  const liste = (t) => String(t || '').split(/[,;\n]+/).map((x) => schluessel(x).replace(/^@/, '')).filter(Boolean);
  const versuch = (p, ersatz) => Promise.resolve().then(p).catch((e) => { warn('Quelle nicht lesbar:', e && e.message); return ersatz; });

  /** Ersten passenden Wert suchen, erst oben, dann in verschachtelten Objekten (Empfänger werden übersprungen) */
  function suche(obj, felder) {
    let ebene = [obj];
    for (let tiefe = 0; tiefe < 4 && ebene.length; tiefe++) {
      const naechste = [];
      for (const o of ebene) {
        if (!o || typeof o !== 'object') continue;
        for (const f of felder) {
          const v = o[f];
          if ((typeof v === 'string' && v.trim()) || typeof v === 'number') return v;
        }
        for (const k of Object.keys(o)) if (o[k] && typeof o[k] === 'object' && !/recipient|badges|emotes|^to_/i.test(k)) naechste.push(o[k]);
      }
      ebene = naechste;
    }
    return undefined;
  }
  /** Variable eines Ereignisses: "user.name" als Pfad oder als flacher Name aus vars */
  const variable = (ev, p) => String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), ev.data) ?? (ev.vars || {})[p];

  const NAMEN = ['displayName', 'display_name', 'userName', 'user_name', 'username', 'from_broadcaster_user_name', 'user', 'name', 'from', 'login', 'user_login'];
  function nameAus(d) {
    if (typeof d === 'string') return d.trim();
    if (wahr(suche(d, ['isAnonymous', 'anonymous'])) || (d && (d.isAnonymous === true || d.anonymous === true))) return 'Anonym';
    return String(suche(d, NAMEN) ?? '').trim();
  }

  /** Sub-Stufe aus "prime", "1000", "Tier 3", "tier2", 2 ... */
  function stufeAus(...werte) {
    for (const w of werte) {
      const t = String(w ?? '').toLowerCase();
      if (t.includes('prime')) return 'prime';
      const m = t.match(/[123]/);
      if (m) return 't' + m[0];
    }
    return '';
  }
  /** Empfänger verschenkter Subs, aus Rohdaten (recipient, recipients) oder Alert-Variablen (gift.recipientUser0 ...) */
  function empfaengerAus(d) {
    const alle = [d.recipient || d.recipientDisplayName || d.recipientUser || d.recipientUsername || d.recipientUserName].concat(d.recipients || []);
    for (let i = 0; d['gift.recipientUser' + i]; i++) alle.push(d['gift.recipientUser' + i]);
    return ohneDoppelte(alle.map((x) => String((x && typeof x === 'object' ? x.displayName || x.name || x.userName || x.login : x) || '').trim()));
  }
  const ohneDoppelte = (namen) => [...new Map(namen.filter(Boolean).map((n) => [schluessel(n), n])).values()];

  /** Einzelner Sub aus einer Subbombe? Echte Daten: fromCommunitySubGift, Streamer.bot-Doku: fromSubBomb, Alert-Variable: fromGiftBomb */
  const ausBombe = (d) => ['fromCommunitySubGift', 'fromSubBomb', 'fromGiftBomb'].some((f) => wahr(d[f]));

  const STUFENTEXT = { prime: 'Prime', t1: 'Stufe 1', t2: 'Stufe 2', t3: 'Stufe 3' };

  /* ===================== Einstellungen ===================== */

  const ablauf = () => (S.ablauf || []).filter((e) => e.enabled !== false);
  const eintragVon = (id) => (S.ablauf || []).find((e) => e.id === id);
  const eigene = () => (S.ablauf || []).filter((e) => e.type === 'eigene' && e.values.ereignis);
  const donoQuellen = () => { const v = (eintragVon('donos') || { values: {} }).values; return [v.ereignis, v.ereignis2].map((t) => String(t || '').trim().toLowerCase()).filter(Boolean); };
  const rolle = (id) => ((S.rollen || []).find((r) => r.id === id) || { values: {} }).values;

  /** Ältere Server kennen keine Listen: Standard aus widget.json nehmen, damit der Abspann trotzdem läuft */
  async function einstellungen(s) {
    s = Object.assign({}, s);
    if (Array.isArray(s.ablauf)) return s;
    const felder = (await (await fetch('widget.json')).json()).fields;
    for (const [k, f] of Object.entries(felder)) {
      if (f.type !== 'list') continue;
      s[k] = f.items.map((i) => {
        const std = Object.fromEntries(Object.entries(f.itemTypes[i.type].fields).map(([n, x]) => [n, x.default]));
        return { id: i.id, type: i.type, enabled: i.enabled !== false, values: Object.assign(std, i.values) };
      });
    }
    warn('Dieses Widget braucht Alert-Server 0.6.3 oder neuer, es gelten die Standard-Einstellungen.');
    if (vorschau && !$('hinweis')) {
      const h = mach('div', '', 'Dieses Widget braucht Alert-Server 0.6.3 oder neuer. Bitte den Server aktualisieren.');
      h.id = 'hinweis';
      document.body.appendChild(h);
    }
    return s;
  }

  /* ===================== Datenmodell ===================== */

  // Topf = Map kategorieId -> [{ name, menge, einheit, stufe, at, an }]; an = Empfänger verschenkter Subs; ohne Zeit (nur Name bekannt) steht der Eintrag am Ende
  function rein(topf, kat, name, extra) {
    name = String(name || '').trim();
    if (!name) return;
    if (!topf.has(kat)) topf.set(kat, []);
    topf.get(kat).push(Object.assign({ name, menge: 0, einheit: '', stufe: '', at: Infinity, an: [] }, extra));
  }

  /**
   * Twitch meldet eine Subbombe als Ganzes und zusätzlich jeden Sub daraus einzeln. Die einzelnen liefern nur die
   * Empfänger. Fehlt die Meldung der Bombe, wird sie aus den einzelnen Subs zusammengesetzt.
   */
  function bombenErgaenzen(topf, einzelne) {
    const bomben = (topf.get('gifts') || []).filter((e) => e.bombe);
    const ohne = new Map();
    for (const s of einzelne) {
      const b = (s.bombe && bomben.find((x) => x.bombe === s.bombe)) || bomben
        .filter((x) => (!s.bombe || x.bombe === true) && schluessel(x.name) === schluessel(s.name) && Math.abs(x.at - s.at) <= DOPPELT_MS)
        .sort((x, y) => Math.abs(x.at - s.at) - Math.abs(y.at - s.at))[0];
      if (b) { b.an = ohneDoppelte(b.an.concat(s.an)); continue; }
      const k = s.bombe || schluessel(s.name);
      if (!ohne.has(k)) ohne.set(k, []);
      ohne.get(k).push(s);
    }
    ohne.forEach((l) => rein(topf, 'gifts', l[0].name, { at: l[0].at, menge: Math.max(l.length, l[0].anzahl), an: ohneDoppelte(l.flatMap((s) => s.an)) }));
  }

  /** Je Person ein Eintrag: größte Menge, früheste Zeit */
  function personenMischen(listen) {
    const m = new Map();
    for (const e of listen.flat()) {
      const k = schluessel(e.name), alt = m.get(k);
      if (!alt) m.set(k, Object.assign({}, e));
      else { alt.menge = Math.max(alt.menge, e.menge); alt.at = Math.min(alt.at, e.at); alt.stufe = alt.stufe || e.stufe; }
    }
    return [...m.values()];
  }

  /**
   * Spenden: jede bleibt ein eigener Eintrag. Eine Spende aus einer weiteren Quelle ist dieselbe, wenn Person und
   * Menge passen und sie zeitlich nahe liegt; jeder Eintrag wird dabei nur einmal zugeordnet.
   */
  function spendenMischen(kat, listen) {
    const erg = [];
    for (const l of listen) {
      const vorher = erg.slice(), benutzt = new Set();
      for (const e of l) {
        const k = schluessel(e.name);
        if (e.at === Infinity) {   // nur der Name ist bekannt
          if (!erg.some((x) => schluessel(x.name) === k)) erg.push(Object.assign({}, e));
          continue;
        }
        const nahe = vorher.filter((x) => schluessel(x.name) === k && Math.abs(x.at - e.at) <= DOPPELT_MS);
        const gleich = nahe.filter((x) => !benutzt.has(x) && x.menge === e.menge && (x.einheit === e.einheit || !x.einheit || !e.einheit))
          .sort((a, b) => Math.abs(a.at - e.at) - Math.abs(b.at - e.at))[0];
        if (gleich) { benutzt.add(gleich); gleich.einheit = gleich.einheit || e.einheit; if (!gleich.an.length) gleich.an = e.an; continue; }
        // ohne Menge, oder Einzel-Alerts zu einer Gift-Bombe: gehört zur Spende daneben
        if (nahe.length && (!e.menge || (kat === 'gifts' && nahe.some((x) => x.menge > e.menge)))) continue;
        erg.push(Object.assign({}, e));
      }
    }
    return erg;
  }

  function neueRollen() {
    const map = new Map();   // schlüssel -> { rollen:Set, stufe, badges:{gruppe:url} }
    return {
      map,
      hole(name) {
        const k = schluessel(name);
        if (!map.has(k)) map.set(k, { rollen: new Set(), stufe: '', badges: {} });
        return map.get(k);
      }
    };
  }

  /* ===================== Quelle 1: Streamer.bot-Credits ===================== */

  function creditsKategorie(k) {
    k = k.toLowerCase().replace(/[^a-z]/g, '');
    if (/^gameupdate/.test(k)) return 'spiele';
    if (/raid/.test(k)) return 'raids';
    if (/gift/.test(k)) return 'gifts';
    if (/^resub/.test(k)) return 'resubs';
    if (/^sub/.test(k)) return 'subs';
    if (/^cheer|^bits/.test(k)) return 'bits';
    if (/donat|^tips?$/.test(k)) return 'donos';
    if (/^follow/.test(k)) return 'follower';
    if (/reward/.test(k)) return 'kanalpunkte';
    return '';
  }

  function ausCredits(c, rollen) {
    const topf = new Map();
    if (!c || typeof c !== 'object') return topf;
    const jede = (obj, fn) => Object.keys(obj || {}).forEach((k) => {
      let v = obj[k];
      if (v && typeof v === 'object' && !Array.isArray(v)) v = Object.keys(v).map((n) => ({ name: n }));
      if (Array.isArray(v) && v.length) fn(k, v);
    });
    const alle = (kat, werte) => werte.forEach((x) => rein(topf, kat, nameAus(x)));

    jede(c.events, (k, v) => alle(creditsKategorie(k) || 'weitere:' + k, v));
    jede(c.groups, (k, v) => alle('weitere:' + k, v));
    jede(c.custom, (k, v) => alle('weitere:' + k, v));

    // Alle, die im Chat waren; "subscribers" sind Chatter MIT Abo, keine neuen Subs
    jede(c.users, (k, v) => {
      alle('chatter', v);
      const r = /^mod/i.test(k) ? 'mod' : /^vip/i.test(k) ? 'vip' : /^sub/i.test(k) ? 'sub' : /^follow/i.test(k) ? 'follower' : '';
      if (r) v.forEach((x) => { const n = nameAus(x); if (n) rollen.hole(n).rollen.add(r); });
    });

    const h = c.hypeTrain || {};
    alle('hype', [].concat(h.conductors || [], h.contributors || []));
    alle('kanalpunkte', (c.top || {}).channelRewards || []);
    return topf;
  }

  /* ===================== Quelle 2: Rohdaten ===================== */

  const ROHDATEN = ['Twitch.Follow', 'Twitch.Raid', 'Twitch.Sub', 'Twitch.ReSub', 'Twitch.GiftSub', 'Twitch.GiftBomb', 'Twitch.Cheer', 'Twitch.ChatMessage'];

  /** Ein einzelner Sub aus einer Subbombe, für bombenErgaenzen */
  const bombenSub = (d, name, at) => ({ name, at, bombe: d.communityGiftId || '', anzahl: num(d.communitySubGiftCount ?? d.subBombCount, 0), an: empfaengerAus(d) });

  function ausRohdaten(events, rollen) {
    const topf = new Map(), einzelne = [];
    for (const ev of events) {
      const d = ev.data || {}, at = ev.at;
      const name = nameAus(d);
      if (!name) continue;
      const stufe = stufeAus(wahr(suche(d, ['isPrime'])) || d.isPrime === true ? 'prime' : '', suche(d, ['subTier']), suche(d, ['tier', 'sub_tier']));
      switch (ev.type) {
        case 'Twitch.Follow': rein(topf, 'follower', name, { at }); break;
        case 'Twitch.Raid': rein(topf, 'raids', name, { at, menge: num(suche(d, ['viewers', 'viewerCount']), 0) }); break;
        case 'Twitch.Sub': rein(topf, 'subs', name, { at, stufe }); if (stufe) rollen.hole(name).stufe = stufe; break;
        case 'Twitch.ReSub': rein(topf, 'resubs', name, { at, stufe }); if (stufe) rollen.hole(name).stufe = stufe; break;
        case 'Twitch.GiftSub':
          if (ausBombe(d)) einzelne.push(bombenSub(d, name, at));
          else rein(topf, 'gifts', name, { at, menge: 1, an: empfaengerAus(d) });
          break;
        case 'Twitch.GiftBomb': rein(topf, 'gifts', name, { at, menge: num(suche(d, ['gifts', 'gift', 'total', 'count']), 1), bombe: d.id || true, an: empfaengerAus(d) }); break;
        case 'Twitch.Cheer': rein(topf, 'bits', name, { at, menge: num(suche(d, ['bits']), 0) }); break;
        case 'Twitch.ChatMessage': {
          // Version des Sub-Badges verrät die Stufe: 2xxx = Stufe 2, 3xxx = Stufe 3
          const b = [].concat((d.message && d.message.badges) || d.badges || []).find((x) => x && /^(subscriber|founder)$/i.test(x.name));
          if (b) {
            const r = rollen.hole(name), v = num(b.version, 0);
            r.rollen.add('sub');
            r.badgeStufe = v >= 3000 ? 't3' : v >= 2000 ? 't2' : 't1';
          }
        }
      }
    }
    bombenErgaenzen(topf, einzelne);
    return topf;
  }

  /* ===================== Quelle 3: Chat ===================== */

  function ausChat(nachrichten, rollen) {
    const topf = new Map();
    for (const m of nachrichten) {
      const u = m && m.user;
      const name = u && (u.name || u.login);
      if (!name) continue;
      rein(topf, 'chatter', name, { at: m.at });
      const r = rollen.hole(name);
      const ro = u.roles || {};
      ['mod', 'vip', 'sub'].forEach((x) => { if (ro[x]) r.rollen.add(x); });
      (u.badges || []).forEach((b) => { if (b && b.url && b.group) r.badges[b.group] = b.url; });
      const bits = num(m.flags && m.flags.bits, 0);
      if (bits > 0) rein(topf, 'bits', name, { at: m.at, menge: bits });
    }
    return topf;
  }

  /* ===================== Quelle 4: Stream-Protokoll ===================== */

  // Auch Alert-Namen wie "sub-t2", "sub-prime", "gift-10" werden erkannt
  function protokollKategorie(t) {
    if (/^(first-words|chat|chat-message|message)$/.test(t)) return 'chatter';
    if (/^follow/.test(t)) return 'follower';
    if (/^raid/.test(t)) return 'raids';
    if (/gift/.test(t)) return 'gifts';
    if (/^resub/.test(t)) return 'resubs';
    if (/^sub|^prime-sub/.test(t)) return 'subs';
    if (/^(cheer|bits)/.test(t)) return 'bits';
    return '';
  }

  function ausProtokoll(events, rollen) {
    const topf = new Map(), donos = donoQuellen(), einzelne = [];
    for (const ev of events) {
      const typ = String(ev.type || '').toLowerCase();
      const kat = donos.includes(typ) ? '' : protokollKategorie(typ);
      const d = ev.data || {};
      const name = nameAus(d);
      if (!kat || !name) continue;
      const extra = { at: ev.at };
      if (kat === 'raids') extra.menge = num(d.viewers, 0);
      if (kat === 'bits') extra.menge = num(d.bits ?? d.amount, 0);
      if (kat === 'gifts') {
        if (ausBombe(d)) { einzelne.push(bombenSub(d, name, ev.at)); continue; }
        extra.menge = num(d.count ?? d.gifts ?? d.amount, 1);
        extra.an = empfaengerAus(d);
        if (extra.menge > 1) extra.bombe = true;
      }
      if (kat === 'subs' || kat === 'resubs') {
        extra.stufe = stufeAus(/prime|t[123]/.test(typ) ? typ : '', d.subTier, d.tier);
        if (extra.stufe) rollen.hole(name).stufe = extra.stufe;
      }
      rein(topf, kat, name, extra);
    }
    bombenErgaenzen(topf, einzelne);
    return topf;
  }

  /* ===================== Donations und eigene Kategorien (Ereignis frei wählbar) ===================== */

  /** Mit Punkt ("Twitch.WatchStreak") aus den Rohdaten, sonst ("ichbinda") aus dem Protokoll */
  const ereignisse = (typ, roh, protokoll) => (typ.includes('.') ? roh : protokoll).filter((e) => String(e.type).toLowerCase() === typ);

  const ZEICHEN = { '€': 'EUR', '$': 'USD', '£': 'GBP' };
  function donations(evs) {
    const topf = new Map(), v = (eintragVon('donos') || { values: {} }).values;
    for (const ev of evs) {
      const betrag = (v.feldBetrag && variable(ev, v.feldBetrag)) || suche(ev.data, ['amount', 'donationAmount', 'tipAmount', 'betrag', 'total']);
      const waehrung = (v.feldWaehrung && variable(ev, v.feldWaehrung)) || suche(ev.data, ['currency', 'currencyCode', 'currency_code', 'donationCurrency', 'tipCurrency', 'waehrung'])
        || (String(betrag ?? '').match(/[€$£]/) || [''])[0];
      rein(topf, 'donos', nameAus(ev.data) || 'Anonym', { at: ev.at, menge: num(betrag, 0), einheit: ZEICHEN[waehrung] || String(waehrung || '').toUpperCase() });
    }
    return topf.get('donos') || [];
  }

  function ausEigenen(roh, protokoll) {
    const topf = new Map();
    for (const k of eigene()) {
      const v = k.values, m = new Map();
      for (const ev of ereignisse(v.ereignis.trim().toLowerCase(), roh, protokoll)) {
        const name = nameAus(ev.data), key = schluessel(name);
        if (!name) continue;
        const wert = v.zahl === 'anzahl' ? 1 : v.feld ? num(variable(ev, v.feld.trim()), 0) : 0;
        const alt = m.get(key);
        if (!alt) m.set(key, { name, menge: wert, at: ev.at });
        else alt.menge = v.zahl === 'letzte' ? wert : alt.menge + wert;
      }
      m.forEach((e) => rein(topf, 'eigene:' + k.id, e.name, { at: e.at, menge: v.zahl === 'keine' ? 0 : e.menge }));
    }
    return topf;
  }

  /* ===================== Alles laden ===================== */

  const istTest = (d) => !!d && (wahr(d.isTest) || wahr(d.message && d.message.isTest));

  async function laden() {
    const nr = ++ladeNr;
    const rollen = neueRollen();
    const kategorien = new Map();

    if (vorschau) {
      beispiele(rollen).forEach((l, k) => kategorien.set(k, l));
    } else {
      // Artnamen in Original-Schreibweise abfragen
      const donoArten = ((v) => [v.ereignis, v.ereignis2])((eintragVon('donos') || { values: {} }).values);
      const arten = [...new Set([...ROHDATEN, ...[...eigene().map((k) => k.values.ereignis), ...donoArten].map((t) => String(t || '').trim()).filter((t) => t.includes('.'))])];
      const [c, chat, prot, online, ...rohListen] = await Promise.all([
        versuch(() => AS.credits(), {}),
        versuch(() => AS.chat.history(1000), []),
        versuch(() => AS.session.events({ limit: 5000 }), []),
        versuch(() => AS.streamerbot.events({ type: 'Twitch.StreamOnline', limit: 50 }), []),
        ...arten.map((type) => versuch(() => AS.streamerbot.events({ type, limit: 2000 }), []))
      ]);
      if (nr !== ladeNr) return false;

      // Nur dieser Stream: ab dem ersten "Stream Online" im Zeitfenster, sonst das ganze Zeitfenster
      let ab = Date.now() - num(S.stunden, 12) * 3600000;
      const starts = (online || []).map((e) => e.at).filter((t) => t >= ab);
      if (starts.length) ab = Math.min(...starts) - 10 * 60000;
      const gilt = (l) => (l || []).filter((e) => e && e.at >= ab && (S.testEreignisse || !istTest(e.data))).sort((a, b) => a.at - b.at);
      const roh = gilt(rohListen.flat()), protokoll = gilt(prot);
      const alerts = protokoll.filter((e) => e.kind === 'alert'), nurEvents = protokoll.filter((e) => e.kind !== 'alert');

      const tCredits = ausCredits(c && c.credits, rollen), tChat = ausChat(gilt(chat), rollen);
      const toepfe = [ausRohdaten(roh, rollen), ausProtokoll(alerts, rollen), ausProtokoll(nurEvents, rollen), tChat, tCredits, ausEigenen(roh, protokoll)];
      const donoListen = donoQuellen().flatMap((t) => (t.includes('.') ? [roh] : [alerts, nurEvents]).map((l) => donations(l.filter((e) => String(e.type).toLowerCase() === t))));
      new Set(['donos', ...toepfe.flatMap((t) => [...t.keys()])]).forEach((kat) => {
        const listen = [...(kat === 'donos' ? donoListen : []), ...toepfe.map((t) => t.get(kat) || [])];
        kategorien.set(kat, SPENDEN.includes(kat) ? spendenMischen(kat, listen) : personenMischen(listen));
      });

      // Schreibweise vereinheitlichen: Credits und Chat kennen den Anzeigenamen, Alerts oft nur den Login
      const schreib = new Map();
      [tCredits, tChat, toepfe[0]].forEach((t) => t.forEach((l) => l.forEach((e) => { const k = schluessel(e.name); if (!schreib.has(k)) schreib.set(k, e.name); })));
      const schoen = (n) => schreib.get(schluessel(n)) || n;
      kategorien.forEach((l) => l.forEach((e) => { e.name = schoen(e.name); e.an = e.an.map(schoen); }));

      await stufenMerken(rollen);
      if (nr !== ladeNr) return false;
    }

    // Bots und ausgeblendete Namen entfernen, alles in zeitliche Reihenfolge bringen
    const weg = liste(S.ausblenden);
    kategorien.forEach((l, id) => kategorien.set(id, l.filter((e) => id === 'spiele' || !weg.includes(schluessel(e.name))).sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))));
    (kategorien.get('gifts') || []).forEach((e) => { e.an = e.an.filter((n) => !weg.includes(schluessel(n))); });
    // Neue Follower und neue Subs bekommen ihre Rolle auch in der Chat-Liste
    (kategorien.get('follower') || []).forEach((e) => rollen.hole(e.name).rollen.add('follower'));
    ['subs', 'resubs'].forEach((k) => (kategorien.get(k) || []).forEach((e) => {
      const r = rollen.hole(e.name); r.rollen.add('sub'); if (e.stufe) r.stufe = e.stufe;
    }));

    daten = { kategorien, rollen: rollen.map };
    log('Geladen:', [...kategorien].filter(([, l]) => l.length).map(([k, l]) => k + ' ' + l.length).join(', ') || 'keine Einträge');
    return true;
  }

  /**
   * Prime ist nur beim (Re-)Sub-Ereignis erkennbar. Darum Stufen dauerhaft merken und in den
   * nächsten Streams wiederverwenden, bis das Abo abgelaufen sein müsste.
   */
  async function stufenMerken(rollen) {
    const alt = (await versuch(() => AS.storage.get('stufen'), null)) || {};
    const neu = {};
    Object.keys(alt).forEach((k) => { if (Date.now() - alt[k].at < STUFE_GUELTIG_MS) neu[k] = alt[k]; });
    rollen.map.forEach((r, k) => { if (r.stufe) neu[k] = { stufe: r.stufe, at: Date.now() }; });
    rollen.map.forEach((r, k) => { if (!r.stufe && neu[k]) r.stufe = neu[k].stufe; });
    if (JSON.stringify(alt) !== JSON.stringify(neu)) await versuch(() => AS.storage.set('stufen', neu));
  }

  function beispiele(rollen) {
    const t = new Map();
    let at = 0;
    const r = (kat, name, extra) => rein(t, kat, name, Object.assign({ at: ++at }, extra));
    r('spiele', 'ARC Raiders');
    r('raids', 'GamingGerd', { menge: 42 }); r('raids', 'NachtEule_TV', { menge: 12 });
    r('subs', 'Pixelpirat', { stufe: 'prime' }); r('subs', 'Lisa_Lacht', { stufe: 't1' });
    r('resubs', 'Zockerzwerg', { stufe: 't3' });
    r('gifts', 'GroßzügigerGustav', { menge: 5, an: ['Anna', 'Ben', 'Dennis', 'Elif', 'Finn'] }); r('gifts', 'SchenkSabine', { menge: 1, an: ['Jule'] });
    r('gifts', 'GroßzügigerGustav', { menge: 10, an: ['Clara', 'Hanna', 'Kaffeekatze', 'LevelLukas', 'MitternachtsMia', 'Nordlicht_88', 'PixelPaula', 'QuizQueen', 'RetroRobin', 'TurboTina'] });
    r('bits', 'Clara', { menge: 100 }); r('bits', 'BitBaron', { menge: 1000 }); r('bits', 'Clara', { menge: 250 });
    r('donos', 'KaffeeKalle', { menge: 5, einheit: 'EUR' });
    r('hype', 'GroßzügigerGustav'); r('hype', 'BitBaron');
    r('follower', 'Anna'); r('follower', 'Finn');
    r('kanalpunkte', 'Hydrate!');
    r('weitere:Besonderer Dank', 'TechnikTom');
    ['Anna', 'Ben', 'Clara', 'Dennis', 'Elif', 'Finn', 'Hanna', 'Jule', 'Lisa_Lacht', 'ModMarie', 'Pixelpirat', 'Stufe2Stefan', 'VipVanessa', 'Zockerzwerg'].forEach((n) => r('chatter', n));
    rollen.hole('ModMarie').rollen.add('mod').add('sub');
    rollen.hole('VipVanessa').rollen.add('vip');
    Object.assign(rollen.hole('Stufe2Stefan'), { stufe: 't2' }).rollen.add('sub');
    eigene().forEach((k) => r('eigene:' + k.id, 'Beispielname', { menge: k.values.zahl === 'keine' ? 0 : 7 }));
    return t;
  }

  /* ===================== Rollen ===================== */

  /** Rollen einer Person, höchste zuerst */
  function rollenVon(name) {
    const r = daten.rollen.get(schluessel(name));
    if (!r) return [];
    const hat = new Set(r.rollen);
    if (hat.delete('sub')) hat.add(r.stufe || r.badgeStufe || 't1');
    return RANGFOLGE.filter((x) => hat.has(x));
  }

  function badgeUrl(name, id) {
    const eigenes = 'badges/' + id + '.svg';
    if (S.badgeQuelle === 'symbole') return eigenes;
    const r = daten.rollen.get(schluessel(name));
    const gruppe = /^(t[123]|prime)$/.test(id) ? 'sub' : id;
    return (r && r.badges[gruppe]) || eigenes;
  }

  /* ===================== Darstellung ===================== */

  function mach(tag, klasse, text) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;   // Namen nie als HTML einsetzen
    return e;
  }

  function mengenText(eintrag, menge, einheit) {
    if (!(menge > 0)) return '';
    const z = menge.toLocaleString('de-DE', { maximumFractionDigits: 2 });
    if (eintrag.id === 'raids') return z + ' Zuschauer';
    if (eintrag.id === 'gifts') return z + (menge === 1 ? ' Sub' : ' Subs');
    if (eintrag.id === 'bits') return z + (menge === 1 ? ' Bit' : ' Bits');
    if (eintrag.id === 'donos') {
      try { if (einheit) return menge.toLocaleString('de-DE', { style: 'currency', currency: einheit }); } catch (x) { /* unbekannte Währung */ }
      return menge.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (einheit ? ' ' + einheit : '');
    }
    const text = String(eintrag.values.einheit || '').trim();
    return z + (text ? ' ' + text : '');
  }

  /** Zeilen einer Kategorie: [{ name, menge: Text, gesamt: Text, an: Empfänger }] in der eingestellten Reihenfolge */
  function zeilen(eintrag, l) {
    const v = eintrag.values;
    if (eintrag.id === 'chatter') {
      const abc = (a, b) => a.name.localeCompare(b.name, 'de', { sensitivity: 'base' });
      const rang = (e) => { const i = RANGFOLGE.indexOf(rollenVon(e.name)[0]); return i < 0 ? 99 : i; };
      return [...l].sort(v.sortierung === 'rolle' ? (a, b) => rang(a) - rang(b) || abc(a, b) : abc).map((e) => ({ name: e.name }));
    }
    if (eintrag.id === 'subs' || eintrag.id === 'resubs') return l.map((e) => ({ name: e.name, menge: v.menge ? STUFENTEXT[e.stufe] : '' }));
    if (!SPENDEN.includes(eintrag.id)) return l.map((e) => ({ name: e.name, menge: v.menge === false ? '' : mengenText(eintrag, e.menge, e.einheit) }));

    // Spenden: Summe je Person (und Währung); hinter "Anonym" stecken verschiedene Personen
    const summen = new Map();
    const key = (e) => schluessel(e.name) + '|' + e.einheit;
    for (const e of l) {
      const s = summen.get(key(e));
      if (s) { s.menge += e.menge; s.zahl++; s.at = Math.max(s.at, e.at); s.an = ohneDoppelte(s.an.concat(e.an)); } else summen.set(key(e), Object.assign({}, e, { zahl: 1 }));
    }
    // Ohne Menge wären einzelne Einträge nur wiederholte Namen, darum dann ebenfalls zusammenfassen
    const einzeln = v.anzeige !== 'person' && v.menge;
    const zeigen = einzeln ? [...l] : [...summen.values()];
    if (v.folge === 'neu') zeigen.sort((a, b) => (a.at === b.at ? 0 : a.at === Infinity ? 1 : b.at === Infinity ? -1 : b.at - a.at));
    if (v.folge === 'gross') zeigen.sort((a, b) => b.menge - a.menge);
    return zeigen.map((e) => {
      const s = summen.get(key(e));
      const mitSumme = einzeln && v.gesamt && s.zahl > 1 && e.name !== 'Anonym';
      return { name: e.name, menge: v.menge ? mengenText(eintrag, e.menge, e.einheit) : '', gesamt: mitSumme ? summenText(eintrag, s) : '', an: v.empfaenger ? e.an : [] };
    });
  }
  // Bei Bits und Subs steht die Einheit schon davor: "(gesamt: 350)"
  const summenText = (eintrag, s) => (eintrag.id === 'donos' ? mengenText(eintrag, s.menge, s.einheit) : s.menge.toLocaleString('de-DE'));

  function zeileBauen(eintrag, e) {
    const zeile = mach('div', 'eintrag');
    if (eintrag.id === 'chatter' || (S.rollenUeberall && !['spiele', 'kanalpunkte'].includes(eintrag.id))) {
      const rollen = rollenVon(e.name);
      rollen.forEach((r) => zeile.classList.add('rolle-' + r));
      // Farbe und Effekt der höchsten Rolle, deren Hervorhebung nicht aus ist
      const zeigen = rollen.map(rolle).find((r) => r.effekt && r.effekt !== 'aus');
      if (zeigen) { zeile.classList.add('effekt-' + zeigen.effekt); zeile.style.setProperty('--rolle', zeigen.farbe); }
      rollen.filter((r) => rolle(r).badge).forEach((r) => {
        const img = mach('img', 'badge');
        img.alt = '';
        img.onerror = () => { const eigenes = 'badges/' + r + '.svg'; if (img.getAttribute('src') !== eigenes) img.src = eigenes; else img.remove(); };
        img.src = badgeUrl(e.name, r);
        zeile.appendChild(img);
      });
    }
    zeile.appendChild(mach('span', 'name', e.name));
    if (e.menge) zeile.appendChild(mach('span', 'menge', ' ' + e.menge));
    if (e.gesamt) zeile.appendChild(mach('span', 'gesamt', ` (gesamt: ${e.gesamt})`));
    if (e.an && e.an.length) zeile.appendChild(mach('div', 'empfaenger', e.an.join(', ')));
    return zeile;
  }

  const beobachter = 'IntersectionObserver' in window
    ? new IntersectionObserver((l) => l.forEach((x) => x.target.classList.toggle('sichtbar', x.isIntersecting))) : null;

  /** Lange Listen in Spalten, so viele wie in den Credits-Bereich passen */
  function spaltenSetzen(box) {
    const platz = Math.floor((window.innerWidth * bereich().breite) / 100 / (440 * einheit()));
    const n = Math.min(platz, box.dataset.spalten);
    [2, 3].forEach((x) => box.classList.toggle('spalten-' + x, x === n));
  }

  function abschnitt(eintrag, titel, l) {
    if (!l || !l.length) return null;
    const sek = mach('section', 'kategorie');
    sek.dataset.kategorie = eintrag.type === 'eigene' ? 'eigene' : eintrag.id;
    if (String(titel || '').trim()) sek.appendChild(mach('h2', '', titel));
    const z = zeilen(eintrag, l);
    const box = mach('div', 'namen');
    box.dataset.spalten = z.some((e) => e.menge || (e.an && e.an.length)) ? 1 : z.length > 20 ? 3 : z.length > 8 ? 2 : 1;
    spaltenSetzen(box);
    z.forEach((e) => box.appendChild(zeileBauen(eintrag, e)));
    sek.appendChild(box);
    if (beobachter) beobachter.observe(sek);
    return sek;
  }

  function trennerBauen() {
    if (!S.trenner || S.trenner === 'keiner') return null;
    if (S.trenner === 'datei') return S.trennerDatei ? medium(S.trennerDatei, 'trenner trenner-datei') : null;
    const t = mach('div', 'trenner trenner-' + S.trenner);
    if (S.trenner === 'ornament') t.appendChild(mach('i'));
    return t;
  }

  function aufbauen() {
    if (!daten) return;
    if (beobachter) beobachter.disconnect();
    el.textContent = '';
    let vorige = null;   // letzte Kategorie, falls seitdem nichts anderes kam (nur dann gibt es einen Trenner)
    const kategorie = (eintrag, titel, l) => {
      const sek = abschnitt(eintrag, titel, l);
      if (!sek) return;
      const t = vorige && vorige.values.trenner && trennerBauen();
      if (t) el.appendChild(t);
      el.appendChild(sek);
      vorige = eintrag;
    };
    for (const e of ablauf()) {
      const v = e.values;
      if (e.type === 'text') {
        if (String(v.text || '').trim()) { el.appendChild(e.id === 'titel' ? mach('h1', 'titel', v.text) : mach('p', 'schluss', v.text)); vorige = null; }
      } else if (e.type === 'bild') {
        if (v.datei) { const b = medium(v.datei, 'bild'); b.style.width = `calc(${num(v.breite, 600)} * var(--e))`; el.appendChild(b); vorige = null; }
      } else if (e.id === 'weitere') {
        daten.kategorien.forEach((l, id) => { if (id.startsWith('weitere:')) kategorie(e, id.slice(8), l); });
      } else kategorie(e, v.titel, daten.kategorien.get(e.type === 'eigene' ? 'eigene:' + e.id : e.id));
    }
    hoehe = el.offsetHeight;
  }
  new ResizeObserver(() => { hoehe = el.offsetHeight; }).observe(el);
  // Andere Leinwandgröße: Maße rechnet das CSS um, Spalten und Vorschau-Hinweis hier
  window.addEventListener('resize', () => {
    el.querySelectorAll('.namen').forEach(spaltenSetzen);
    freiZeigen(bereich());
    hoehe = el.offsetHeight;
  });

  /** Warten, bis mitlaufende Bilder ihre Größe kennen, sonst springt der Abspann */
  const bilderAbwarten = () => Promise.race([
    new Promise((ok) => setTimeout(ok, 4000)),
    Promise.all([...el.querySelectorAll('.bild, .trenner-datei')].map((m) => (m.complete || m.readyState > 0 ? null
      : new Promise((ok) => ['load', 'loadedmetadata', 'error'].forEach((n) => m.addEventListener(n, ok, { once: true }))))))
  ]);

  /* ===================== Design ===================== */

  /** Credits-Bereich in Prozent des Bildes */
  function bereich() {
    const breite = Math.min(100, Math.max(50, num(S.breite, 100))), rest = 100 - breite;
    return { breite, links: S.andocken === 'rechts' ? rest : S.andocken === 'mitte' ? rest / 2 : 0 };
  }

  function farbeMitDeckkraft(hex, prozent) {
    const n = parseInt(String(hex).slice(1), 16);
    return /^#[0-9a-f]{6}$/i.test(hex) ? `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${num(prozent, 100) / 100})` : 'transparent';
  }

  /** Dateinamen ohne Pfad liegen in den Medien */
  const medienAdresse = (u) => (/^(data:|blob:|https?:|\/|#)/i.test(u.trim()) ? u : AS.media(u.trim()));
  const urlsAnpassen = (css) => css.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")]*))\s*\)/g, (_, a, b, c) => `url("${medienAdresse(a ?? b ?? c)}")`);

  function medium(name, klasse) {
    const video = /\.(webm|mp4|m4v|mov|ogv)$/i.test(name);
    const m = mach(video ? 'video' : 'img', klasse);
    if (video) { m.muted = true; m.loop = true; m.autoplay = true; m.playsInline = true; } else m.alt = '';
    m.addEventListener('error', () => { warn('Medium nicht ladbar:', name); m.remove(); });
    m.src = AS.media(name);
    return m;
  }

  async function mediumText(name) {
    if (!name) return '';
    try {
      const r = await fetch(AS.media(name), { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { warn('Design-Datei nicht ladbar:', name, e && e.message); return ''; }
  }

  /** Dekoration aus <template id="..."> der HTML-Datei, ohne Skripte */
  function vorlage(doc, id) {
    const t = doc.querySelector('template#' + id);
    if (!t) return [];
    t.content.querySelectorAll('script, iframe, object, embed, link, style, base, meta').forEach((x) => x.remove());
    t.content.querySelectorAll('*').forEach((x) => [...x.attributes].forEach((at) => {
      if (/^on/i.test(at.name) || /^\s*javascript:/i.test(at.value)) x.removeAttribute(at.name);
      else if (/^(src|poster)$/i.test(at.name)) x.setAttribute(at.name, medienAdresse(at.value));
      else if (/^style$/i.test(at.name)) x.setAttribute('style', urlsAnpassen(at.value));
    }));
    return [...document.importNode(t.content, true).childNodes];
  }

  async function designAnwenden() {
    const nr = ++designNr;
    const b = bereich();
    const st = document.documentElement.style;
    st.setProperty('--schrift', `calc(${num(S.schrift, 38)} * var(--e))`);
    st.setProperty('--schriftart', `"${String(S.schriftart || 'Segoe UI').replace(/["\\;{}]/g, '')}", "Segoe UI", Roboto, Arial, sans-serif`);
    st.setProperty('--titel', S.farbeTitel || '#ffffff');
    st.setProperty('--kopf', S.farbeKopf || '#b18cff');
    st.setProperty('--namen', S.farbeNamen || '#ffffff');
    st.setProperty('--akzent', S.farbeAkzent || '#9146ff');
    st.setProperty('--links', b.links + '%');
    st.setProperty('--breite', b.breite + '%');
    st.setProperty('--trenner-breite', num(S.trennerBreite, 40) + '%');
    st.setProperty('--flaeche', S.hintergrund === 'bereich' || S.hintergrund === 'ganz' ? farbeMitDeckkraft(S.hintergrundFarbe, S.hintergrundDeckkraft) : 'transparent');
    $('flaeche').className = S.hintergrund === 'bereich' ? 'bereich' : '';

    festeBilder();
    freiZeigen(b);

    let css = '', hinten = [], vorne = [];
    if (S.designModus === 'erweitert') {
      const [c, h] = await Promise.all([mediumText(S.designCss), mediumText(S.designHtml)]);
      if (nr !== designNr) return;
      const doc = new DOMParser().parseFromString(h, 'text/html');
      css = urlsAnpassen([c, ...[...doc.querySelectorAll('style')].map((s) => s.textContent)].join('\n'));
      hinten = vorlage(doc, 'hintergrund');
      vorne = vorlage(doc, 'vordergrund');
    }
    $('eigenes-design').textContent = css;
    $('hintergrund').replaceChildren(...hinten);
    $('vordergrund').replaceChildren(...vorne);
    hoehe = el.offsetHeight;
  }

  let festeWert = '';
  function festeBilder() {
    const l = (S.festeBilder || []).filter((b) => b.enabled !== false && b.values.datei);
    const box = $('bilder'), dateien = JSON.stringify(l.map((b) => b.values.datei));
    // Beim Verschieben in der Vorschau Videos nicht jedes Mal neu laden
    if (dateien !== festeWert || box.children.length !== l.length) box.replaceChildren(...l.map((b) => medium(b.values.datei, 'festbild')));
    festeWert = dateien;
    [...box.children].forEach((m, i) => {
      const v = l[i].values;
      Object.assign(m.style, { left: v.x / 19.2 + '%', top: v.y / 10.8 + '%', width: v.breite / 19.2 + '%', opacity: v.deckkraft / 100 });
    });
  }

  /** Vorschau: freien Platz neben den Credits mit Pixelbreite markieren */
  function freiZeigen(b) {
    const box = $('frei');
    box.textContent = '';
    if (!vorschau) return;
    [[0, b.links], [b.links + b.breite, 100 - b.links - b.breite]].filter(([, w]) => w > 0).forEach(([links, w]) => {
      const d = mach('div', '', Math.round((w * window.innerWidth) / 100) + ' px frei');
      d.style.left = links + '%';
      d.style.width = w + '%';
      box.appendChild(d);
    });
  }

  /* ===================== Lied ===================== */

  function startdaten(sd) {
    sd = sd && typeof sd === 'object' ? sd : {};
    // nicht ersetzte Streamer.bot-Variablen wie %rawInput% zählen als leer
    const text = (...k) => { for (const x of k) { const v = String(sd[x] ?? '').trim(); if (v && !/^%.*%$/.test(v)) return v; } return ''; };
    return { lied: text('lied', 'song'), zeit: Math.max(0, num(text('zeit', 'dauer', 'sekunden'), 0)) };
  }

  function audioLaden(url) {
    return new Promise((ok) => {
      const a = document.createElement('audio');
      let t = 0;
      const ende = (gut) => { clearTimeout(t); a.onloadedmetadata = a.onerror = null; if (!gut) a.removeAttribute('src'); ok(gut ? a : null); };
      t = setTimeout(() => ende(false), 8000);
      a.preload = 'auto';
      a.volume = 0;
      a.onloadedmetadata = () => ende(isFinite(a.duration) && a.duration > 0);
      a.onerror = () => ende(false);
      a.src = url;
    });
  }

  function liedAdressen() {
    const ausMedien = (n) => (/\.[a-z0-9]{2,4}$/i.test(n) ? [n] : [n + '.mp3', n + '.ogg', n + '.wav', n + '.m4a']).map((x) => AS.media(x));
    return [
      ...(lauf.lied ? ausMedien(lauf.lied) : []),
      ...(S.musik ? ausMedien(S.musik) : []),
      'musik/' + STANDARD_LIED,
      AS.media(STANDARD_LIED)
    ];
  }

  let audioNr = 0;
  /** Lied laden, falls es sich geändert hat; true = neues Lied bereit */
  async function liedLaden() {
    const adressen = liedAdressen();
    if (adressen.join() === audioWert) return false;
    audioWert = adressen.join();
    const nr = ++audioNr;
    let neu = null;
    for (const u of adressen) {
      neu = await audioLaden(u);
      if (nr !== audioNr) return false;
      if (neu) { log('Lied:', decodeURIComponent(u), Math.round(neu.duration) + ' s'); break; }
      warn('Lied nicht abspielbar:', decodeURIComponent(u));
    }
    liedAus();
    audio = neu;
    if (audio) document.body.appendChild(audio);   // im Dokument, damit Stumm und Pause der Vorschau auch auf älteren Servern wirken
    return !!neu;
  }

  function liedAus() {
    if (!audio) return;
    audio.pause();
    audio.removeAttribute('src');
    audio.remove();
    audio = null;
  }

  function liedStarten() {
    if (!audio || fertig || start == null) return;
    const a = audio, v = (performance.now() - start) / 1000;
    a.loop = lauf.zeit > 0 || vorschau;
    a.currentTime = Math.max(0, a.loop ? v % a.duration : Math.min(v, a.duration));
    a.play().catch(() => {
      log('Ton startet nach einem Klick (Autoplay-Sperre des Browsers, in OBS nicht nötig).');
      // Das Overlay leitet Klicks nicht ans Widget weiter, darum auch dort zuhören
      const seiten = [document];
      try { if (window.parent !== window) seiten.push(window.parent.document); } catch (e) { /* fremde Seite */ }
      const klick = () => {
        seiten.forEach((d) => d.removeEventListener('pointerdown', klick));
        if (audio === a) liedStarten();   // an der Stelle einsteigen, an der die Credits gerade sind
      };
      seiten.forEach((d) => d.addEventListener('pointerdown', klick));
    });
  }

  /* ===================== Laufzeit und Bewegung ===================== */

  const strecke = () => window.innerHeight + hoehe;
  const laufzeit = () => lauf.zeit || (audio ? audio.duration : strecke() / (TEMPO_OHNE_LIED * einheit()));

  const startSpeichern = () => vorschau || versuch(() => AS.storage.set(speicherKey, { runId: lauf.runId, start: Date.now() - (performance.now() - start) }));

  function bild(jetzt) {
    raf = requestAnimationFrame(bild);
    if (start == null) return;
    const gesamt = laufzeit();
    let t = Math.max(0, (jetzt - start) / 1000);
    if (t >= gesamt) {
      if (!vorschau) return zuEnde();
      t %= gesamt;
    }
    el.style.transform = `translate3d(0, ${(window.innerHeight - (t / gesamt) * strecke()).toFixed(2)}px, 0)`;

    if (audio) {
      let f = 1;
      // Mit Zeitvorgabe Lied am Ende ausblenden; ohne endet es zusammen mit den Credits
      const aus = num(S.ausblendzeit, 5);
      if (lauf.zeit && !vorschau && aus > 0) f = Math.min(1, (gesamt - t) / aus);
      if (stopZeit != null) f *= Math.max(0, 1 - (jetzt - stopZeit) / STOP_MS);
      audio.volume = Math.max(0, Math.min(1, (num(S.lautstaerke, 40) / 100) * f));
    }
  }

  function zuEnde() {
    if (fertig) return;
    fertig = true;
    cancelAnimationFrame(raf);
    el.style.transform = `translate3d(0, -${hoehe + 10}px, 0)`;
    liedAus();
    log('Fertig.');
    AS.done();
  }

  /* ===================== Ablauf ===================== */

  async function los(ctx) {
    cancelAnimationFrame(raf);
    document.body.classList.remove('ausblenden');
    vorschau = !!ctx.preview;
    S = await einstellungen(ctx.settings);
    speicherKey = 'lauf-' + (ctx.instance || 'einzeln');
    lauf = Object.assign({ runId: ctx.runId }, startdaten(ctx.startData));
    fertig = false; stopZeit = null; start = null;

    await Promise.all([designAnwenden(), laden(), liedLaden()]);
    aufbauen();
    await bilderAbwarten();

    // Nach einem Neuladen in OBS an derselben Stelle weiterlaufen
    const alt = vorschau ? null : await versuch(() => AS.storage.get(speicherKey), null);
    const weiter = alt && alt.runId && alt.runId === lauf.runId;
    start = performance.now() - (weiter ? Date.now() - alt.start : 0);
    if (!weiter) startSpeichern();
    raf = requestAnimationFrame(bild);
    liedStarten();
    log('Laufzeit:', laufzeit().toFixed(1) + ' s', lauf.zeit ? '(Zeitvorgabe)' : audio ? '(Liedlänge)' : '(ohne Lied)');
  }

  // Diese Einstellungen ändern, welche Daten gebraucht werden
  const datenWert = () => JSON.stringify([S.ausblenden, S.stunden, S.testEreignisse, eigene(), (eintragVon('donos') || {}).values]);

  async function geaendert(neu) {
    const vorher = datenWert();
    S = await einstellungen(neu);
    const anteil = start == null ? 0 : (performance.now() - start) / 1000 / laufzeit();
    const [, , lied] = await Promise.all([designAnwenden(), datenWert() !== vorher ? laden() : true, liedLaden()]);
    aufbauen();
    if (start == null || fertig) return;
    if (lied) {   // andere Liedlänge: an derselben Stelle weiterlaufen statt springen
      start = performance.now() - anteil * laufzeit() * 1000;
      startSpeichern();
      liedStarten();
    }
  }

  // Verdeckte Quellen zeichnen keine Bilder: das Ende trotzdem pünktlich erkennen
  setInterval(() => { if (!vorschau && !fertig && start != null && (performance.now() - start) / 1000 >= laufzeit()) zuEnde(); }, 1000);

  if (!AS) { warn('SDK des Alert-Servers fehlt.'); return; }
  AS.ready((ctx) => los(ctx).catch((e) => warn('Start fehlgeschlagen:', e)));
  AS.on('settings', (s) => geaendert(s).catch((e) => warn('Einstellungen nicht übernommen:', e)));
  AS.on('stop', () => {
    if (stopZeit != null) return;
    stopZeit = performance.now();
    document.body.classList.add('ausblenden');
    setTimeout(liedAus, STOP_MS + 50);
  });
})();
