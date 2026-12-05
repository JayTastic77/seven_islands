// Anmeldung: Passwort prüfen, Formular senden, Startnummer anzeigen.
// Das Passwort prüft die Datenbank (Funktion pruefe_anmeldepasswort). Im Code steht es nirgends.
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let passwort = '';
  let inhalte = {};

  const FEHLER = {
    PASSWORT: 'Das Passwort stimmt nicht.',
    GESCHLOSSEN: 'Die Anmeldung ist gerade geschlossen.',
    AUSGEBUCHT: 'Leider sind alle Startplätze vergeben.',
    DOPPELT: 'Mit dieser E-Mail-Adresse hat sich schon jemand angemeldet.',
    UNGUELTIG: 'Bitte prüfe deine Angaben. Ein Feld ist leer oder ungültig.'
  };

  function fehlerText(error) {
    const msg = (error && (error.message || error.details)) || '';
    const code = Object.keys(FEHLER).find((k) => msg.indexOf(k) !== -1);
    return code ? FEHLER[code] : 'Das hat nicht geklappt. Bitte versuch es in ein paar Minuten noch einmal.';
  }

  function zeigen(id) {
    ['gesperrt', 'passwort-form', 'anmelde-form', 'erfolg'].forEach((x) => { $(x).hidden = x !== id; });
  }

  function gesperrt(text) {
    $('gesperrt-text').textContent = text;
    zeigen('gesperrt');
  }

  async function start() {
    inhalte = await SI.inhalte();
    SI.einsetzen(inhalte);

    if (!SI.verbunden) return gesperrt('Die Anmeldung ist noch nicht freigeschaltet. Schau bald wieder vorbei.');

    const schluss = inhalte.anmeldeschluss && new Date(inhalte.anmeldeschluss + 'T23:59:59');
    if (schluss && schluss < new Date()) return gesperrt('Der Anmeldeschluss ist vorbei.');

    const status = await SI.status();
    if (!status) return gesperrt('Die Anmeldung ist gerade nicht erreichbar. Bitte versuch es später noch einmal.');
    if (!status.offen) return gesperrt(FEHLER.GESCHLOSSEN);
    const frei = status.startplaetze - status.belegt;
    if (frei <= 0) return gesperrt(FEHLER.AUSGEBUCHT);

    $('plaetze-info').textContent = 'Noch ' + frei + ' von ' + status.startplaetze + ' Startplätzen frei.';
    $('plaetze-info').hidden = false;
    zeigen('passwort-form');
    $('passwort').focus();
  }

  $('passwort-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const eingabe = $('passwort').value.trim();
    const fehler = $('passwort-fehler');
    fehler.hidden = true;
    if (!eingabe) { fehler.textContent = 'Bitte gib das Passwort ein.'; fehler.hidden = false; return; }
    const knopf = e.submitter || e.target.querySelector('button');
    knopf.disabled = true;
    const { data, error } = await SI.db().rpc('pruefe_anmeldepasswort', { p_passwort: eingabe });
    knopf.disabled = false;
    if (error) { fehler.textContent = fehlerText(error); fehler.hidden = false; return; }
    if (!data) { fehler.textContent = FEHLER.PASSWORT; fehler.hidden = false; $('passwort').select(); return; }
    passwort = eingabe;
    zeigen('anmelde-form');
    $('vorname').focus();
  });

  function pruefen(form) {
    const f = form.elements;
    const leer = ['vorname', 'nachname', 'alter', 'strasse', 'plz', 'ort', 'email'].find((n) => !f[n].value.trim());
    if (leer) { f[leer].focus(); return 'Bitte fülle alle Felder aus.'; }
    const alter = Number(f.alter.value);
    if (!Number.isInteger(alter) || alter < 18 || alter > 99) { f.alter.focus(); return 'Am Renntag musst du mindestens 18 Jahre alt sein.'; }
    if (!form.querySelector('input[name="geschlecht"]:checked')) return 'Bitte wähle ein Geschlecht aus.';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.value.trim())) { f.email.focus(); return 'Die E-Mail-Adresse sieht nicht richtig aus.'; }
    if (!/^[0-9A-Za-z -]{3,10}$/.test(f.plz.value.trim())) { f.plz.focus(); return 'Die PLZ sieht nicht richtig aus.'; }
    if (!$('datenschutz').checked) return 'Bitte bestätige die Datenschutzerklärung.';
    if (!$('eigene-gefahr').checked) return 'Bitte bestätige, dass du auf eigene Gefahr startest.';
    return null;
  }

  $('anmelde-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const fehler = $('anmelde-fehler');
    fehler.hidden = true;
    const problem = pruefen(form);
    if (problem) { fehler.textContent = problem; fehler.hidden = false; return; }

    const f = form.elements;
    const werte = {
      p_passwort: passwort,
      p_vorname: f.vorname.value.trim(),
      p_nachname: f.nachname.value.trim(),
      p_alter: Number(f.alter.value),
      p_geschlecht: form.querySelector('input[name="geschlecht"]:checked').value,
      p_strasse: f.strasse.value.trim(),
      p_plz: f.plz.value.trim(),
      p_ort: f.ort.value.trim(),
      p_email: f.email.value.trim()
    };

    const knopf = $('anmelde-knopf');
    knopf.disabled = true;
    knopf.textContent = 'Wird gespeichert ...';
    const { data, error } = await SI.db().rpc('anmelden', werte);
    knopf.disabled = false;
    knopf.textContent = 'Verbindlich anmelden';
    if (error || !data) { fehler.textContent = fehlerText(error); fehler.hidden = false; return; }

    $('erfolg-nummer').textContent = data.startnummer;
    const zeilen = [
      ['Name', werte.p_vorname + ' ' + werte.p_nachname],
      ['Alter', werte.p_alter + ' Jahre'],
      ['Geschlecht', werte.p_geschlecht],
      ['Adresse', werte.p_strasse + ', ' + werte.p_plz + ' ' + werte.p_ort],
      ['E-Mail', werte.p_email],
      ['Renntag', SI.datumLang(inhalte.datum)]
    ];
    $('erfolg-daten').innerHTML = zeilen.map((z) => '<dt>' + SI.text(z[0]) + '</dt><dd>' + SI.text(z[1]) + '</dd>').join('');
    zeigen('erfolg');
    $('erfolg').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  start();
})();
