// Startseite: Inhalte einsetzen, Countdown, freie Startplätze, Inselkarte.
(function () {
  'use strict';

  function neuigkeiten(liste) {
    const box = document.getElementById('neuigkeiten');
    const ziel = document.getElementById('neu-liste');
    if (!Array.isArray(liste) || !liste.length) { box.hidden = true; return; }
    const sortiert = liste.slice().sort((a, b) => String(b.datum).localeCompare(String(a.datum)));
    ziel.innerHTML = sortiert.map((n) =>
      '<article class="neu__eintrag"><time datetime="' + SI.text(n.datum) + '">' + SI.text(SI.datumKurz(n.datum)) + '</time>' +
      '<div><h3>' + SI.text(n.titel) + '</h3><p>' + SI.text(n.text) + '</p></div></article>').join('');
    box.hidden = false;
  }

  function zeitplan(liste) {
    const ziel = document.getElementById('zeitplan');
    if (!Array.isArray(liste)) return;
    ziel.innerHTML = liste.map((z) =>
      '<li><time>' + SI.text(z.zeit) + '</time><span>' + SI.text(z.text) + '</span></li>').join('');
  }

  function fragen(liste) {
    const ziel = document.getElementById('fragen-liste');
    if (!Array.isArray(liste)) return;
    ziel.innerHTML = liste.map((f) =>
      '<details><summary>' + SI.text(f.frage) + '</summary><p>' + SI.text(f.antwort) + '</p></details>').join('');
  }

  function countdown(datum) {
    const el = document.getElementById('countdown');
    if (!datum || !el) return;
    const ziel = new Date(datum + 'T00:00:00');
    const heute = new Date(); heute.setHours(0, 0, 0, 0);
    const tage = Math.round((ziel - heute) / 86400000);
    if (isNaN(tage) || tage < 0) { el.hidden = true; return; }
    el.textContent = tage === 0 ? 'Heute ist Renntag' : tage === 1 ? 'Morgen ist Renntag' : 'Noch ' + tage + ' Tage bis zum Start';
    el.hidden = false;
  }

  function plaetze(gesamt, belegt, offen, schluss) {
    const frei = Math.max(0, gesamt - belegt);
    document.getElementById('plaetze-frei').textContent = frei;
    document.getElementById('plaetze-text').textContent = belegt == null ? 'Startplätze' : 'von ' + gesamt + ' Plätzen frei';
    document.getElementById('plaetze-balken').style.width = (belegt == null ? 0 : Math.min(100, belegt / gesamt * 100)) + '%';
    const knopf = document.getElementById('plaetze-knopf');
    const vorbei = schluss && new Date(schluss + 'T23:59:59') < new Date();
    if (offen === false || vorbei) { knopf.textContent = 'Anmeldung geschlossen'; knopf.setAttribute('aria-disabled', 'true'); }
    else if (belegt != null && frei === 0) { knopf.textContent = 'Ausgebucht'; knopf.setAttribute('aria-disabled', 'true'); }
  }

  // Inselkarte und Liste heben sich gegenseitig hervor.
  function inselnVerbinden() {
    const karte = document.querySelector('.inselkarte');
    const liste = document.querySelector('.inselliste');
    if (!karte || !liste) return;
    const setzen = (id) => {
      karte.querySelectorAll('.insel').forEach((el) => el.classList.toggle('aktiv', el.dataset.insel === id));
      liste.querySelectorAll('li').forEach((el) => el.classList.toggle('aktiv', el.dataset.insel === id));
    };
    [karte, liste].forEach((box) => {
      box.addEventListener('pointerover', (e) => { const t = e.target.closest('[data-insel]'); if (t) setzen(t.dataset.insel); });
      box.addEventListener('pointerleave', () => setzen(null));
    });
  }

  async function los() {
    inselnVerbinden();
    const daten = await SI.inhalte();
    SI.einsetzen(daten);
    neuigkeiten(daten.neuigkeiten);
    zeitplan(daten.zeitplan);
    fragen(daten.faq);
    countdown(daten.datum);
    plaetze(Number(daten.startplaetze) || 150, null, undefined, daten.anmeldeschluss);
    const status = await SI.status();
    if (status) plaetze(status.startplaetze, status.belegt, status.offen, daten.anmeldeschluss);
  }

  los();
})();
