// Admin-Bereich: Login über Supabase Auth, Anmeldungen verwalten, Inhalte und Einstellungen ändern.
// Was ein Admin darf, entscheidet die Datenbank (Tabelle admins und Row Level Security).
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const db = SI.db();
  let anmeldungen = [];
  let sortierung = { feld: 'startnummer', auf: true };
  let inhalte = {};

  function meldung(el, text, art) {
    el.textContent = text;
    el.className = 'meldung meldung--' + art;
    el.hidden = false;
  }

  // ---------------------------------------------------------------------
  // Login
  // ---------------------------------------------------------------------
  function zeigeLogin() {
    $('login').hidden = false;
    $('admin-nav').hidden = true;
    document.querySelectorAll('.bereich').forEach((b) => { b.hidden = true; });
  }

  async function nachLogin() {
    const { data: istAdmin, error } = await db.rpc('admin_pruefen');
    if (error || !istAdmin) {
      await db.auth.signOut();
      zeigeLogin();
      meldung($('login-fehler'), 'Dieses Konto hat keine Admin-Rechte.', 'fehler');
      return;
    }
    $('login').hidden = true;
    $('admin-nav').hidden = false;
    bereich(location.hash.replace('#', '') || 'anmeldungen');
  }

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('login-fehler').hidden = true;
    const { error } = await db.auth.signInWithPassword({
      email: $('login-email').value.trim(),
      password: $('login-passwort').value
    });
    if (error) { meldung($('login-fehler'), 'E-Mail oder Passwort stimmen nicht.', 'fehler'); return; }
    $('login-passwort').value = '';
    nachLogin();
  });

  $('abmelden').addEventListener('click', async () => {
    await db.auth.signOut();
    anmeldungen = [];
    $('tabelle').innerHTML = '';
    zeigeLogin();
  });

  // ---------------------------------------------------------------------
  // Bereiche
  // ---------------------------------------------------------------------
  const geladen = {};
  function bereich(name) {
    if (!['anmeldungen', 'inhalte', 'einstellungen'].includes(name)) name = 'anmeldungen';
    document.querySelectorAll('.bereich').forEach((b) => { b.hidden = b.id !== 'bereich-' + name; });
    document.querySelectorAll('#admin-nav a').forEach((a) => a.setAttribute('aria-current', a.dataset.bereich === name ? 'page' : 'false'));
    if (!geladen[name]) {
      geladen[name] = true;
      if (name === 'anmeldungen') anmeldungenLaden();
      if (name === 'inhalte') inhalteLaden();
      if (name === 'einstellungen') einstellungenLaden();
    }
  }
  window.addEventListener('hashchange', () => { if ($('login').hidden) bereich(location.hash.replace('#', '')); });

  // ---------------------------------------------------------------------
  // Anmeldungen
  // ---------------------------------------------------------------------
  async function anmeldungenLaden() {
    $('tabelle-hinweis').textContent = 'Lade ...';
    const [liste, status] = await Promise.all([
      db.from('anmeldungen').select('*').order('startnummer'),
      SI.status()
    ]);
    if (liste.error) { $('tabelle-hinweis').textContent = 'Fehler beim Laden: ' + liste.error.message; return; }
    anmeldungen = liste.data || [];
    statistik(status);
    tabelle();
  }

  function statistik(status) {
    const n = anmeldungen.length;
    const gezahlt = anmeldungen.filter((a) => a.spende_eingegangen).length;
    const zaehlen = (g) => anmeldungen.filter((a) => a.geschlecht === g).length;
    const kacheln = [
      ['Anmeldungen', n],
      ['Freie Plätze', status ? Math.max(0, status.startplaetze - status.belegt) + ' von ' + status.startplaetze : 'unbekannt'],
      ['Spende eingegangen', gezahlt + ' von ' + n],
      ['w | m | d', zaehlen('weiblich') + ' | ' + zaehlen('männlich') + ' | ' + zaehlen('divers')]
    ];
    $('statistik').innerHTML = kacheln.map((k) => '<div class="kennzahl"><b>' + SI.text(k[1]) + '</b><span>' + SI.text(k[0]) + '</span></div>').join('');
  }

  function gefiltert() {
    const q = $('suche').value.trim().toLowerCase();
    let liste = anmeldungen;
    if (q) {
      liste = liste.filter((a) => [a.startnummer, a.vorname, a.nachname, a.ort, a.plz, a.strasse, a.email, a.notiz]
        .join(' ').toLowerCase().includes(q));
    }
    const f = sortierung.feld;
    return liste.slice().sort((a, b) => {
      const x = a[f], y = b[f];
      const r = typeof x === 'number' || typeof x === 'boolean' ? (x > y) - (x < y) : String(x || '').localeCompare(String(y || ''), 'de');
      return sortierung.auf ? r : -r;
    });
  }

  function tabelle() {
    const liste = gefiltert();
    $('tabelle').innerHTML = liste.map((a) =>
      '<tr data-id="' + a.id + '">' +
      '<td class="zahl-zelle">' + a.startnummer + '</td>' +
      '<td>' + SI.text(a.vorname + ' ' + a.nachname) + '</td>' +
      '<td class="zahl-zelle">' + a.alter_jahre + '</td>' +
      '<td>' + SI.text(a.geschlecht) + '</td>' +
      '<td>' + SI.text(a.strasse) + '<br>' + SI.text(a.plz + ' ' + a.ort) + '</td>' +
      '<td><a href="mailto:' + SI.text(a.email) + '">' + SI.text(a.email) + '</a></td>' +
      '<td>' + new Date(a.angemeldet_am).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' }) + '</td>' +
      '<td><input type="checkbox" data-aktion="spende" aria-label="Spende eingegangen"' + (a.spende_eingegangen ? ' checked' : '') + '></td>' +
      '<td><input type="text" data-aktion="notiz" value="' + SI.text(a.notiz || '') + '" maxlength="1000" style="font:inherit;font-size:13px;border:1px solid var(--linie);border-radius:6px;padding:4px 6px;width:160px" aria-label="Notiz"></td>' +
      '<td><button class="loeschen" type="button" data-aktion="loeschen">Löschen</button></td>' +
      '</tr>').join('');
    $('tabelle-hinweis').textContent = liste.length === anmeldungen.length
      ? anmeldungen.length + ' Anmeldungen'
      : liste.length + ' von ' + anmeldungen.length + ' Anmeldungen';
  }

  $('suche').addEventListener('input', tabelle);
  $('neu-laden').addEventListener('click', anmeldungenLaden);
  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const f = th.dataset.sort;
    sortierung = { feld: f, auf: sortierung.feld === f ? !sortierung.auf : true };
    tabelle();
  }));

  $('tabelle').addEventListener('change', async (e) => {
    const tr = e.target.closest('tr');
    const id = Number(tr.dataset.id);
    const a = anmeldungen.find((x) => x.id === id);
    let aenderung = null;
    if (e.target.dataset.aktion === 'spende') aenderung = { spende_eingegangen: e.target.checked };
    if (e.target.dataset.aktion === 'notiz') aenderung = { notiz: e.target.value.trim() || null };
    if (!aenderung) return;
    const { error } = await db.from('anmeldungen').update(aenderung).eq('id', id);
    if (error) { alert('Speichern hat nicht geklappt: ' + error.message); return; }
    Object.assign(a, aenderung);
    statistik(await SI.status());
  });

  $('tabelle').addEventListener('click', async (e) => {
    if (e.target.dataset.aktion !== 'loeschen') return;
    const id = Number(e.target.closest('tr').dataset.id);
    const a = anmeldungen.find((x) => x.id === id);
    if (!confirm('Anmeldung von ' + a.vorname + ' ' + a.nachname + ' (Nr. ' + a.startnummer + ') wirklich löschen?')) return;
    const { error } = await db.from('anmeldungen').delete().eq('id', id);
    if (error) { alert('Löschen hat nicht geklappt: ' + error.message); return; }
    anmeldungen = anmeldungen.filter((x) => x.id !== id);
    statistik(await SI.status());
    tabelle();
  });

  $('csv').addEventListener('click', () => {
    const spalten = ['startnummer', 'vorname', 'nachname', 'alter_jahre', 'geschlecht', 'strasse', 'plz', 'ort', 'email', 'angemeldet_am', 'spende_eingegangen', 'notiz'];
    const kopf = ['Startnummer', 'Vorname', 'Nachname', 'Alter', 'Geschlecht', 'Straße', 'PLZ', 'Ort', 'E-Mail', 'Angemeldet am', 'Spende eingegangen', 'Notiz'];
    const zelle = (v) => {
      if (v === true) v = 'ja';
      if (v === false) v = 'nein';
      let s = String(v == null ? '' : v);
      if (/^[=+\-@]/.test(s)) s = "'" + s; // keine Formeln in Excel
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const zeilen = [kopf.map(zelle).join(';')].concat(gefiltert().map((a) => spalten.map((s) => zelle(a[s])).join(';')));
    const blob = new Blob(['﻿' + zeilen.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'anmeldungen-seven-island-' + new Date().toISOString().slice(0, 10) + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  // ---------------------------------------------------------------------
  // Inhalte
  // ---------------------------------------------------------------------
  const zeilen = (liste, felder) => (Array.isArray(liste) ? liste : []).map((x) => felder.map((f) => x[f] || '').join(' | ')).join('\n');
  function lesenZeilen(text, felder) {
    return text.split('\n').map((z) => z.trim()).filter(Boolean).map((z) => {
      const teile = z.split('|').map((t) => t.trim());
      // Der letzte Teil darf selbst "|" enthalten.
      const rest = teile.splice(felder.length - 1).join(' | ');
      teile.push(rest);
      const o = {};
      felder.forEach((f, i) => { o[f] = teile[i] || ''; });
      return o;
    });
  }

  async function inhalteLaden() {
    inhalte = await SI.inhalte();
    $('i-datum').value = inhalte.datum || '';
    $('i-startzeit').value = inhalte.startzeit || '';
    $('i-ort').value = inhalte.ort || '';
    $('i-anmeldeschluss').value = inhalte.anmeldeschluss || '';
    $('i-spende').value = inhalte.spende || '';
    $('i-neuigkeiten').value = zeilen(inhalte.neuigkeiten, ['datum', 'titel', 'text']);
    $('i-zeitplan').value = zeilen(inhalte.zeitplan, ['zeit', 'text']);
    $('i-faq').value = zeilen(inhalte.faq, ['frage', 'antwort']);
  }

  $('inhalte-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const daten = {
      datum: $('i-datum').value,
      startzeit: $('i-startzeit').value,
      ort: $('i-ort').value.trim(),
      anmeldeschluss: $('i-anmeldeschluss').value,
      spende: $('i-spende').value.trim(),
      neuigkeiten: lesenZeilen($('i-neuigkeiten').value, ['datum', 'titel', 'text']),
      zeitplan: lesenZeilen($('i-zeitplan').value, ['zeit', 'text']),
      faq: lesenZeilen($('i-faq').value, ['frage', 'antwort'])
    };
    if (!daten.datum) { meldung($('inhalte-meldung'), 'Bitte gib den Renntag an.', 'fehler'); return; }
    const { error } = await db.from('inhalte').update({ daten, geaendert_am: new Date().toISOString() }).eq('id', 1);
    if (error) { meldung($('inhalte-meldung'), 'Speichern hat nicht geklappt: ' + error.message, 'fehler'); return; }
    meldung($('inhalte-meldung'), 'Gespeichert. Die Startseite zeigt die neuen Inhalte beim nächsten Laden.', 'ok');
  });

  // ---------------------------------------------------------------------
  // Einstellungen
  // ---------------------------------------------------------------------
  async function einstellungenLaden() {
    const status = await SI.status();
    if (!status) { meldung($('einstellungen-meldung'), 'Einstellungen konnten nicht geladen werden.', 'fehler'); return; }
    $('e-offen').checked = status.offen;
    $('e-startplaetze').value = status.startplaetze;
  }

  $('einstellungen-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const plaetze = Number($('e-startplaetze').value);
    if (!Number.isInteger(plaetze) || plaetze < 0 || plaetze > 5000) { meldung($('einstellungen-meldung'), 'Bitte eine Zahl zwischen 0 und 5000 eingeben.', 'fehler'); return; }
    const { error } = await db.rpc('admin_einstellungen_setzen', { p_offen: $('e-offen').checked, p_startplaetze: plaetze });
    if (error) { meldung($('einstellungen-meldung'), 'Speichern hat nicht geklappt: ' + error.message, 'fehler'); return; }
    meldung($('einstellungen-meldung'), 'Gespeichert.', 'ok');
    geladen.anmeldungen = false;
  });

  $('passwort-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const neu = $('e-passwort').value.trim();
    if (neu.length < 6) { meldung($('passwort-meldung'), 'Das Passwort braucht mindestens 6 Zeichen.', 'fehler'); return; }
    const { error } = await db.rpc('admin_passwort_setzen', { p_neu: neu });
    if (error) { meldung($('passwort-meldung'), 'Ändern hat nicht geklappt: ' + error.message, 'fehler'); return; }
    $('e-passwort').value = '';
    meldung($('passwort-meldung'), 'Das neue Passwort gilt ab sofort.', 'ok');
  });

  // ---------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------
  (async function () {
    if (!db) {
      zeigeLogin();
      $('nicht-verbunden').hidden = false;
      $('login-form').querySelectorAll('input, button').forEach((el) => { el.disabled = true; });
      return;
    }
    const { data } = await db.auth.getSession();
    if (data && data.session) nachLogin(); else zeigeLogin();
  })();
})();
