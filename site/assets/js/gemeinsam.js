// Gemeinsame Helfer für alle Seiten.
(function () {
  'use strict';

  const cfg = window.SI_CONFIG || {};
  let client = null;

  const SI = {
    // true, sobald Supabase-URL und Key in config.js stehen.
    verbunden: Boolean(cfg.supabaseUrl && cfg.supabaseKey && window.supabase),

    db() {
      if (!SI.verbunden) return null;
      if (!client) client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
      return client;
    },

    // Basis-Pfad der Seite, damit admin/ und Unterseiten content/ finden.
    basis: document.currentScript ? new URL('../../', document.currentScript.src).href : './',

    // Inhalte aus content/inhalte.json, überschrieben von den Werten aus Supabase.
    async inhalte() {
      let daten = {};
      try {
        const antwort = await fetch(SI.basis + 'content/inhalte.json', { cache: 'no-cache' });
        if (antwort.ok) daten = await antwort.json();
      } catch (e) { /* Seite funktioniert auch ohne */ }
      const db = SI.db();
      if (db) {
        try {
          const { data } = await db.from('inhalte').select('daten').eq('id', 1).maybeSingle();
          if (data && data.daten) daten = Object.assign({}, daten, data.daten);
        } catch (e) { /* dann eben die Werte aus dem Repo */ }
      }
      return daten;
    },

    async status() {
      const db = SI.db();
      if (!db) return null;
      const { data, error } = await db.rpc('anmeldestatus');
      if (error || !data) return null;
      return data;
    },

    datumLang(iso) {
      if (!iso) return '';
      const d = new Date(iso + 'T12:00:00');
      if (isNaN(d)) return iso;
      return d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },

    datumKurz(iso) {
      if (!iso) return '';
      const d = new Date(iso + 'T12:00:00');
      if (isNaN(d)) return iso;
      return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
    },

    zahl(wert, stellen) {
      return wert.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen });
    },

    text(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },

    // Füllt alle Elemente mit data-inhalt="schluessel".
    einsetzen(daten) {
      const werte = Object.assign({}, daten, {
        'datum-lang': SI.datumLang(daten.datum),
        'anmeldeschluss-lang': SI.datumKurz(daten.anmeldeschluss)
      });
      document.querySelectorAll('[data-inhalt]').forEach((el) => {
        const w = werte[el.dataset.inhalt];
        if (w != null && w !== '') el.textContent = w;
      });
    }
  };

  // Menü auf kleinen Bildschirmen
  document.addEventListener('DOMContentLoaded', () => {
    const knopf = document.querySelector('.menue-knopf');
    const nav = document.querySelector('.navigation');
    if (!knopf || !nav) return;
    knopf.addEventListener('click', () => {
      const offen = nav.classList.toggle('offen');
      knopf.setAttribute('aria-expanded', String(offen));
    });
    nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        nav.classList.remove('offen');
        knopf.setAttribute('aria-expanded', 'false');
      }
    });
  });

  window.SI = SI;
})();
