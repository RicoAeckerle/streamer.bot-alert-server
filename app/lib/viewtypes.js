'use strict';
/*
 * Elementtypen der Webansichten (Monitoring → Webansichten) und ihre Einstellungen.
 * Felder im selben Format wie widget.json (type, label, default, options, group, description) –
 * die Verwaltung baut daraus die Formulare. Sondertypen: overlay, widget, sbaction (Auswahllisten,
 * die die Verwaltung befüllt; gespeichert wird ein Text).
 */

const BOTS = 'nightbot, streamelements, streamlabs, moobot, fossabot, wizebot, sery_bot, soundalerts, streamerbot, botrix, kofistreambot';

const FONT = {
  schrift: { type: 'range', label: 'Schriftgröße (px)', min: 10, max: 60, step: 1, default: 18, group: 'Darstellung' },
  textFarbe: { type: 'color', label: 'Textfarbe', default: '#efeff1', group: 'Darstellung' },
  hintergrund: { type: 'color', label: 'Hintergrund', default: '#18181b', group: 'Darstellung' },
  deckkraft: { type: 'range', label: 'Deckkraft des Hintergrunds (%)', min: 0, max: 100, step: 5, default: 100, group: 'Darstellung' },
  rundung: { type: 'range', label: 'Ecken abrunden (px)', min: 0, max: 40, step: 1, default: 8, group: 'Darstellung' },
};

/** Blinken bei Neuem + optionaler Ton (Chat, Ereignisliste, Warteschlange) */
const blink = (on) => ({
  blinken: { type: 'checkbox', label: 'Bei Neuem blinken', default: on, group: 'Blinken & Ton' },
  blinkZiel: {
    type: 'select', label: 'Was blinkt', default: 'rahmen', group: 'Blinken & Ton',
    options: [{ value: 'rahmen', label: 'Rahmen des Elements' }, { value: 'hintergrund', label: 'Hintergrund des Elements' }, { value: 'ansicht', label: 'ganze Webansicht' }],
  },
  blinkFarben: { type: 'text', label: 'Farben (mehrere = im Wechsel)', default: '#9146ff, #ffcc00', group: 'Blinken & Ton', description: 'z.B. #ff0000, #ffcc00, #00c853 – durch Komma getrennt' },
  blinkIntervall: { type: 'range', label: 'Wechsel alle … Sekunden', min: 0.1, max: 2, step: 0.1, default: 0.4, group: 'Blinken & Ton' },
  blinkDauer: { type: 'number', label: 'Dauer (Sekunden)', min: 0.5, max: 60, step: 0.5, default: 3, group: 'Blinken & Ton' },
  ton: {
    type: 'select', label: 'Ton bei Neuem', default: 'aus', group: 'Blinken & Ton',
    options: [{ value: 'aus', label: 'aus' }, { value: 'ping1', label: 'Ping 1 (hell)' }, { value: 'ping2', label: 'Ping 2 (zwei Töne)' },
      { value: 'ping3', label: 'Ping 3 (doppelt kurz)' }, { value: 'ping4', label: 'Ping 4 (Glocke)' }, { value: 'datei', label: 'Datei aus Medien' }],
  },
  tonDatei: { type: 'media', accept: ['audio'], label: 'Ton-Datei (bei „Datei aus Medien“)', default: '', group: 'Blinken & Ton' },
  tonLautstaerke: { type: 'range', label: 'Lautstärke (%)', min: 0, max: 100, step: 5, default: 70, group: 'Blinken & Ton' },
});
/** Ausnahmen fürs Blinken/Ton bei Chat-Nachrichten */
const CHAT_EXCEPT = {
  ohneBots: { type: 'checkbox', label: 'Nicht bei Bots', default: true, group: 'Ausnahmen (Blinken & Ton)' },
  botListe: { type: 'textarea', label: 'Bot-Namen', default: BOTS, group: 'Ausnahmen (Blinken & Ton)' },
  ohneEigene: { type: 'checkbox', label: 'Nicht bei eigenen Nachrichten (Broadcaster)', default: true, group: 'Ausnahmen (Blinken & Ton)' },
  ohneBefehle: { type: 'checkbox', label: 'Nicht bei !Befehlen', default: true, group: 'Ausnahmen (Blinken & Ton)' },
  ohneNutzer: { type: 'textarea', label: 'Nicht bei diesen Nutzern', default: '', group: 'Ausnahmen (Blinken & Ton)', description: 'einer pro Zeile oder mit Komma' },
};

/** Ereignisarten der Ereignisliste */
const FEED_TYPES = [
  ['follow', 'Follow'], ['sub', 'Sub/Resub'], ['gift', 'Gift-Subs'], ['raid', 'Raid'], ['bits', 'Bits'], ['dono', 'Spenden, Super Chats'],
  ['first', 'First Words'], ['hype', 'Hype-Train'], ['alert', 'Alerts ohne Twitch-Ereignis (z. B. eigene Aktionen)'],
];
/** Ereignisliste nach Alerts: Auswahl, Text, Ereignisse ohne Alert */
const FEED_ALERTS = {
  alertModus: { type: 'select', label: 'Alerts in der Liste', default: 'alle', group: 'Alerts', options: [{ value: 'alle', label: 'alle außer …' }, { value: 'auswahl', label: 'nur gewählte' }] },
  alertListe: { type: 'textarea', label: 'Alerts (Namen)', default: '', group: 'Alerts', alertNames: true, description: 'einer pro Zeile oder mit Komma – bei „alle außer …“ ausgenommen, bei „nur gewählte“ angezeigt' },
  textArt: { type: 'select', label: 'Text bei Alerts', default: 'alert', group: 'Alerts', options: [{ value: 'alert', label: 'Text in der Ereignisliste (sonst Alert-Text)' }, { value: 'system', label: 'Twitch-Systemnachricht' }], description: 'den Text je Alert legst du im Alert fest: „Text in der Ereignisliste“' },
  ohneAlert: { type: 'checkbox', label: 'Ereignisse ohne Alert anzeigen (farblich hinterlegt, mit Systemnachricht)', default: true, group: 'Alerts' },
  farbeOhneAlert: { type: 'color', label: 'Hintergrund für Ereignisse ohne Alert', default: '#3a2f12', group: 'Alerts' },
};
/** Geld-Ereignisse (Sub, Gift, Bits, Spenden): hervorheben und filtern – z. B. zwei Listen „nur Geld“ und „ohne Geld“ */
const FEED_MONEY = {
  geldFilter: { type: 'select', label: 'Geld-Ereignisse in dieser Liste', default: 'alle', group: 'Geld-Ereignisse', options: [{ value: 'alle', label: 'alle Ereignisse zeigen' }, { value: 'nur', label: 'nur Geld-Ereignisse' }, { value: 'ohne', label: 'ohne Geld-Ereignisse' }], description: 'Geld = Sub, Resub, Gift-Subs, Bits, Spenden und Alerts mit „Geld-Ereignis: ja“' },
  geldHervorheben: { type: 'checkbox', label: 'Geld-Ereignisse hervorheben (farbig und fett)', default: true, group: 'Geld-Ereignisse' },
  farbeGeld: { type: 'color', label: 'Hintergrund für Geld-Ereignisse', default: '#7a5c00', group: 'Geld-Ereignisse' },
};
const FEED_BLINK_ALERTS = {
  blinkOhneAlert: { type: 'checkbox', label: 'Blinken/Ton bei Ereignissen ohne Alert', default: true, group: 'Ausnahmen (Blinken & Ton)' },
  blinkNichtAlerts: { type: 'textarea', label: 'Nicht blinken bei diesen Alerts', default: '', group: 'Ausnahmen (Blinken & Ton)', alertNames: true, description: 'Alert-Namen, einer pro Zeile oder mit Komma' },
};
/** Chat: Nachrichten ganz ausblenden (nur normale Nachrichten, Chat-Ereignisse bleiben) */
const CHAT_HIDE = {
  ausBots: { type: 'checkbox', label: 'Bots ausblenden (Bot-Namen unter „Ausnahmen“)', default: false, group: 'Ausblenden' },
  ausNutzer: { type: 'textarea', label: 'Diese Nutzer ausblenden', default: '', group: 'Ausblenden', description: 'einer pro Zeile oder mit Komma – nur normale Nachrichten, Chat-Ereignisse (Resub, Serie …) bleiben sichtbar' },
  ausBefehle: { type: 'checkbox', label: '!Befehle ausblenden', default: false, group: 'Ausblenden' },
};
const feedShow = Object.fromEntries(FEED_TYPES.map(([k, l]) => [`zeige_${k}`, { type: 'checkbox', label: `Zeigen: ${l}`, default: true, group: 'Inhalt' }]));
const feedBlink = Object.fromEntries(FEED_TYPES.map(([k, l]) => [`blink_${k}`, { type: 'checkbox', label: `Blinken/Ton bei: ${l}`, default: k !== 'alert', group: 'Ausnahmen (Blinken & Ton)' }]));

const ACTIONS = [
  { value: 'sb', label: 'Streamer.bot-Aktion' },
  { value: 'pause', label: 'Alerts pausieren' },
  { value: 'resume', label: 'Alerts fortsetzen' },
  { value: 'pausetoggle', label: 'Alerts pausieren/fortsetzen (umschalten)' },
  { value: 'skip', label: 'Aktuellen Alert überspringen' },
  { value: 'replay', label: 'Letzten Alert wiederholen' },
  { value: 'widgetStart', label: 'Widget starten' },
  { value: 'widgetStop', label: 'Widget stoppen' },
  { value: 'widgetToggle', label: 'Widget starten/stoppen (umschalten)' },
  { value: 'chatClear', label: 'Chat leeren (überall, auch OBS)' },
  { value: 'viewsClear', label: 'Webansichten leeren' },
];

const TYPES = {
  chat: {
    label: 'Chat', size: { w: 420, h: 520 },
    fields: {
      ...FONT,
      uhrzeit: { type: 'checkbox', label: 'Uhrzeit anzeigen', default: true, group: 'Inhalt' },
      ereignisse: { type: 'checkbox', label: 'Chat-Ereignisse (Serie, Resub, Ankündigung …) anzeigen', default: true, group: 'Inhalt' },
      abzeichen: { type: 'checkbox', label: 'Abzeichen anzeigen', default: true, group: 'Inhalt' },
      emotes: { type: 'checkbox', label: 'Emotes als Bild', default: true, group: 'Inhalt' },
      geloeschte: { type: 'select', label: 'Gelöschte Nachrichten', default: 'durchgestrichen', group: 'Inhalt', options: [{ value: 'durchgestrichen', label: 'durchgestrichen' }, { value: 'entfernen', label: 'entfernen' }] },
      neueOben: { type: 'checkbox', label: 'Neue Nachrichten oben', default: false, group: 'Inhalt' },
      maxNachrichten: { type: 'number', label: 'Maximale Anzahl', min: 10, max: 1000, step: 10, default: 300, group: 'Inhalt' },
      ...CHAT_HIDE,
      ...blink(true),
      ...CHAT_EXCEPT,
    },
  },
  feed: {
    label: 'Ereignisliste', size: { w: 420, h: 360 },
    fields: {
      ...FONT,
      uhrzeit: { type: 'checkbox', label: 'Uhrzeit anzeigen', default: true, group: 'Inhalt' },
      neueOben: { type: 'checkbox', label: 'Neue Ereignisse oben', default: true, group: 'Inhalt' },
      maxEintraege: { type: 'number', label: 'Maximale Anzahl', min: 10, max: 500, step: 10, default: 100, group: 'Inhalt' },
      ...FEED_MONEY,
      ...FEED_ALERTS,
      ...feedShow,
      ...blink(true),
      ...feedBlink,
      ...FEED_BLINK_ALERTS,
    },
  },
  queue: {
    label: 'Warteschlange', size: { w: 300, h: 160 },
    fields: {
      ...FONT,
      darstellung: { type: 'select', label: 'Darstellung', default: 'zahl', group: 'Inhalt', options: [{ value: 'zahl', label: 'Zahl (wartend)' }, { value: 'liste', label: 'Liste (läuft gerade / als Nächstes)' }] },
      ...blink(false),
    },
  },
  stats: {
    label: 'Twitch-Infos', size: { w: 300, h: 220 },
    fields: {
      ...FONT,
      zuschauer: { type: 'checkbox', label: 'Zuschauer live', default: true, group: 'Inhalt' },
      laufzeit: { type: 'checkbox', label: 'Stream läuft seit', default: true, group: 'Inhalt' },
      follower: { type: 'checkbox', label: 'Neue Follower (dieser Stream)', default: true, group: 'Inhalt' },
      subs: { type: 'checkbox', label: 'Neue Subs (dieser Stream)', default: true, group: 'Inhalt' },
      bits: { type: 'checkbox', label: 'Bits (dieser Stream)', default: true, group: 'Inhalt' },
    },
  },
  clock: {
    label: 'Uhr', size: { w: 240, h: 90 },
    fields: {
      ...FONT,
      schrift: { ...FONT.schrift, default: 44, max: 200 },
      sekunden: { type: 'checkbox', label: 'Sekunden anzeigen', default: false, group: 'Inhalt' },
      datum: { type: 'checkbox', label: 'Datum anzeigen', default: false, group: 'Inhalt' },
    },
  },
  overlay: {
    label: 'Overlay', size: { w: 480, h: 270 },
    fields: {
      overlay: { type: 'overlay', label: 'Overlay', default: 'standard', group: 'Inhalt' },
      ohneAlerts: { type: 'checkbox', label: 'Ohne Alerts (nur Widgets)', default: true, group: 'Inhalt' },
    },
  },
  widget: {
    label: 'Widget', size: { w: 480, h: 270 },
    fields: { widget: { type: 'widget', label: 'Widget', default: '', group: 'Inhalt' } },
  },
  image: {
    label: 'Bild', size: { w: 200, h: 200 },
    fields: {
      bild: { type: 'media', accept: ['image'], label: 'Bild aus Medien', default: '', group: 'Inhalt' },
      anpassen: { type: 'select', label: 'Einpassen', default: 'contain', group: 'Inhalt', options: [{ value: 'contain', label: 'ganz sichtbar' }, { value: 'cover', label: 'füllen (abschneiden)' }, { value: 'fill', label: 'strecken' }] },
      rundung: { ...FONT.rundung, default: 0, group: 'Inhalt' },
    },
  },
  text: {
    label: 'Text', size: { w: 300, h: 60 },
    fields: {
      text: { type: 'textarea', label: 'Text', default: 'Text', group: 'Inhalt' },
      ausrichtung: { type: 'select', label: 'Ausrichtung', default: 'links', group: 'Inhalt', options: [{ value: 'links', label: 'links' }, { value: 'mitte', label: 'Mitte' }, { value: 'rechts', label: 'rechts' }] },
      fett: { type: 'checkbox', label: 'fett', default: false, group: 'Inhalt' },
      ...FONT,
      schrift: { ...FONT.schrift, default: 24, max: 200 },
      deckkraft: { ...FONT.deckkraft, default: 0 },
    },
  },
  background: {
    label: 'Hintergrund', size: { w: 800, h: 480 },
    fields: {
      farbe: { type: 'color', label: 'Farbe', default: '#0e0e10', group: 'Inhalt' },
      bild: { type: 'media', accept: ['image'], label: 'Bild aus Medien (optional)', default: '', group: 'Inhalt' },
      anpassen: { type: 'select', label: 'Bild einpassen', default: 'cover', group: 'Inhalt', options: [{ value: 'cover', label: 'füllen (abschneiden)' }, { value: 'contain', label: 'ganz sichtbar' }, { value: 'fill', label: 'strecken' }] },
      rundung: { ...FONT.rundung, default: 0, group: 'Inhalt' },
    },
  },
  button: {
    label: 'Knopf', size: { w: 180, h: 80 },
    fields: {
      beschriftung: { type: 'text', label: 'Beschriftung', default: 'Knopf', group: 'Aktion' },
      aktion: { type: 'select', label: 'Aktion', default: 'sb', group: 'Aktion', options: ACTIONS },
      sbAktion: { type: 'sbaction', label: 'Streamer.bot-Aktion', default: '', group: 'Aktion', description: 'Liste kommt von Streamer.bot (Verbindung unter Verwaltung → Chat)' },
      widget: { type: 'widget', label: 'Widget (bei Widget-Aktionen)', default: '', group: 'Aktion' },
      leerenChat: { type: 'checkbox', label: 'Leeren: Chat (nur Webansichten, OBS bleibt)', default: true, group: 'Aktion', description: 'nur bei „Webansichten leeren“ – gilt für alle Webansichten' },
      leerenListe: { type: 'checkbox', label: 'Leeren: Ereignisliste', default: true, group: 'Aktion', description: 'nur bei „Webansichten leeren“' },
      leerenZaehler: { type: 'checkbox', label: 'Leeren: Zähler der Twitch-Infos (Follower, Subs, Bits)', default: false, group: 'Aktion', description: 'nur bei „Webansichten leeren“' },
      abfrage: { type: 'checkbox', label: 'Vor dem Auslösen nachfragen', default: false, group: 'Aktion' },
      farbe: { type: 'color', label: 'Farbe', default: '#9146ff', group: 'Darstellung' },
      textFarbe: { type: 'color', label: 'Textfarbe', default: '#ffffff', group: 'Darstellung' },
      bild: { type: 'media', accept: ['image'], label: 'Bild (optional)', default: '', group: 'Darstellung' },
      schrift: { ...FONT.schrift, default: 20, max: 80 },
      rundung: { ...FONT.rundung, default: 12 },
    },
  },
};

// ------------------------------------------------------------ Werte prüfen
function coerce(f, v) {
  if (v === undefined || v === null) v = f.default;
  switch (f.type) {
    case 'checkbox': return v === true || v === 'true' || v === 1;
    case 'number':
    case 'range': {
      let n = Number(v);
      if (!Number.isFinite(n)) n = Number(f.default) || 0;
      if (Number.isFinite(f.min)) n = Math.max(f.min, n);
      if (Number.isFinite(f.max)) n = Math.min(f.max, n);
      return n;
    }
    case 'color': return /^#[0-9a-fA-F]{3,8}$/.test(String(v)) ? String(v) : f.default;
    case 'select': return (f.options || []).some((o) => o.value === String(v)) ? String(v) : f.default;
    case 'textarea': return String(v).slice(0, 4000);
    default: return String(v).slice(0, 300);
  }
}
/** Einstellungen eines Elements: nur bekannte Felder, fehlende mit Standardwert */
function settingsFor(type, input = {}) {
  const t = TYPES[type];
  if (!t) return {};
  const out = {};
  for (const [k, f] of Object.entries(t.fields)) out[k] = coerce(f, input[k]);
  if (type === 'button') out.sbAktionName = String(input.sbAktionName || '').slice(0, 200); // Name zur Anzeige/als Ersatz
  return out;
}
/** Für die Verwaltung: Typen mit Feldern */
const describe = () => Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, { label: t.label, size: t.size, fields: t.fields }]));

module.exports = { TYPES, FEED_TYPES, settingsFor, describe };
