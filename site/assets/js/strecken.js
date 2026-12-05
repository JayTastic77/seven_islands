// Strecken: liest die GPX-Dateien aus strecken/, berechnet Kennzahlen,
// zeichnet Karten (Leaflet + OpenStreetMap) und Höhenprofile.
// Neue Strecke? Einfach die GPX-Datei in strecken/ ersetzen und pushen.
(function () {
  'use strict';

  const STRECKEN = {
    schwimmen: { datei: 'strecken/schwimmen.gpx', farbe: '#1A84B8', komoot: '3416071080', inseln: 2, profil: false },
    rad:       { datei: 'strecken/rad.gpx',       farbe: '#2E7D4F', komoot: '1897517508', inseln: 7, profil: true },
    laufen:    { datei: 'strecken/laufen.gpx',    farbe: '#C8321F', komoot: '3416076303', inseln: 7, profil: true }
  };

  const R = 6371000;
  function abstand(a, b) {
    const rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad;
    const dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  function lesen(xmlText) {
    const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const punkte = [];
    let km = 0, hoch = 0, runter = 0;
    Array.from(doc.getElementsByTagNameNS('*', 'trkpt')).forEach((el, i) => {
      const eleEl = el.getElementsByTagNameNS('*', 'ele')[0];
      const p = { lat: parseFloat(el.getAttribute('lat')), lon: parseFloat(el.getAttribute('lon')), ele: eleEl ? parseFloat(eleEl.textContent) : 0 };
      if (i > 0) {
        const v = punkte[i - 1];
        km += abstand(v, p) / 1000;
        const d = p.ele - v.ele;
        if (d > 0) hoch += d; else runter -= d;
      }
      p.km = km;
      punkte.push(p);
    });
    const wegpunkte = Array.from(doc.getElementsByTagNameNS('*', 'wpt')).map((el) => {
      const nameEl = el.getElementsByTagNameNS('*', 'name')[0];
      const w = { lat: parseFloat(el.getAttribute('lat')), lon: parseFloat(el.getAttribute('lon')), name: nameEl ? nameEl.textContent.trim() : '' };
      let best = Infinity;
      punkte.forEach((p) => { const d = abstand(p, w); if (d < best) { best = d; w.km = p.km; } });
      return w;
    }).sort((a, b) => a.km - b.km);

    let hoechster = punkte[0], tiefster = punkte[0];
    punkte.forEach((p) => { if (p.ele > hoechster.ele) hoechster = p; if (p.ele < tiefster.ele) tiefster = p; });
    return { punkte, wegpunkte, km, hoch, runter, hoechster, tiefster };
  }

  function kmText(km) {
    if (km >= 100) return SI.zahl(Math.round(km), 0);
    return SI.zahl(Math.round(km * 10) / 10, 1);
  }

  const daten = {};
  const laden = Promise.all(Object.keys(STRECKEN).map(async (name) => {
    const antwort = await fetch(STRECKEN[name].datei);
    if (!antwort.ok) throw new Error(name + ': ' + antwort.status);
    daten[name] = lesen(await antwort.text());
  })).then(() => daten);

  // Kennzahlen im Einstieg (data-stat="rad-km" usw.)
  function kennzahlenEinsetzen() {
    Object.keys(daten).forEach((name) => {
      const d = daten[name];
      document.querySelectorAll('[data-stat="' + name + '-km"]').forEach((el) => { el.textContent = kmText(d.km); });
      document.querySelectorAll('[data-stat="' + name + '-hm"]').forEach((el) => { el.textContent = SI.zahl(Math.round(d.hoch / 10) * 10, 0); });
    });
  }

  // ---------------------------------------------------------------------
  // Karten
  // ---------------------------------------------------------------------
  const karten = {};
  let aktiv = 'schwimmen';

  function divIcon(klasse, inhalt, groesse) {
    return L.divIcon({ className: '', html: '<div class="' + klasse + '">' + (inhalt || '') + '</div>', iconSize: [groesse, groesse], iconAnchor: [groesse / 2, groesse / 2] });
  }

  function karteBauen(name) {
    if (karten[name] || !daten[name] || !window.L) return karten[name];
    const panel = document.querySelector('[data-strecke="' + name + '"]');
    const el = panel.querySelector('[data-karte]');
    const d = daten[name];
    const s = STRECKEN[name];

    const karte = L.map(el, { scrollWheelZoom: false, zoomControl: true });
    // Luftbild der Bayerischen Vermessungsverwaltung (40 cm, CC BY 4.0), dazu die OSM-Karte zum Umschalten.
    const luftbild = L.tileLayer.wms('https://geoservices.bayern.de/od/wms/dop/v1/dop40?', {
      layers: 'by_dop40c',
      format: 'image/jpeg',
      maxZoom: 19,
      attribution: 'Luftbild: <a href="https://geodaten.bayern.de">Bayerische Vermessungsverwaltung</a>, CC BY 4.0'
    });
    const strassenkarte = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende'
    });
    luftbild.addTo(karte);
    L.control.layers({ 'Luftbild': luftbild, 'Karte': strassenkarte }, null, { collapsed: false, position: 'topright' }).addTo(karte);

    const linie = d.punkte.map((p) => [p.lat, p.lon]);
    L.polyline(linie, { color: '#FFFFFF', weight: 8, opacity: 0.9 }).addTo(karte);
    const strecke = L.polyline(linie, { color: s.farbe, weight: 4.5, opacity: 1 }).addTo(karte);

    const start = d.punkte[0];
    const ziel = d.punkte[d.punkte.length - 1];
    if (abstand(start, ziel) < 300) {
      L.marker([start.lat, start.lon], { icon: divIcon('start-marke', 'S/Z', 26), keyboard: false }).bindTooltip('Start und Ziel').addTo(karte);
    } else {
      L.marker([start.lat, start.lon], { icon: divIcon('start-marke', 'S', 26), keyboard: false }).bindTooltip('Start').addTo(karte);
      L.marker([ziel.lat, ziel.lon], { icon: divIcon('start-marke', 'Z', 26), keyboard: false }).bindTooltip('Ziel').addTo(karte);
    }

    const marken = d.wegpunkte.map((w) => L.marker([w.lat, w.lon], { icon: divIcon('wegpunkt-marke', '', 14), keyboard: false })
      .bindTooltip(SI.text(w.name) + ' <small>(km ' + kmText(w.km) + ')</small>').addTo(karte));

    if (s.profil) {
      const h = d.hoechster;
      L.marker([h.lat, h.lon], { icon: divIcon('hoch-marke', '▲', 26), keyboard: false })
        .bindTooltip('Höchster Punkt: ' + SI.zahl(Math.round(h.ele), 0) + ' m bei km ' + kmText(h.km)).addTo(karte);
    }

    const zeiger = L.circleMarker([start.lat, start.lon], { radius: 7, color: '#FFFFFF', weight: 3, fillColor: '#10304A', fillOpacity: 1, opacity: 0 });
    zeiger.addTo(karte);
    zeiger.setStyle({ fillOpacity: 0 });

    karte.fitBounds(strecke.getBounds(), { padding: [24, 24] });
    karten[name] = { karte, zeiger, marken };
    return karten[name];
  }

  function knoepfeBauen(name) {
    const s = STRECKEN[name];
    const ziel = document.querySelector('[data-strecke="' + name + '"] [data-knoepfe]');
    if (!ziel || ziel.childElementCount) return;
    ziel.innerHTML =
      '<a class="knopf knopf--klein" href="' + s.datei + '" download>GPX herunterladen</a>' +
      '<a class="knopf knopf--klein knopf--rand" href="https://www.komoot.com/de-de/tour/' + s.komoot + '" target="_blank" rel="noopener">In komoot öffnen</a>';
  }

  function kachelnBauen(name) {
    const d = daten[name];
    const s = STRECKEN[name];
    const ziel = document.querySelector('[data-strecke="' + name + '"] [data-kennzahlen]');
    if (!ziel) return;
    const kacheln = [['Distanz', kmText(d.km) + ' km']];
    if (s.profil) {
      kacheln.push(['Höhenmeter bergauf', SI.zahl(Math.round(d.hoch), 0) + ' m']);
      kacheln.push(['Höchster Punkt', SI.zahl(Math.round(d.hoechster.ele), 0) + ' m']);
    } else {
      kacheln.push(['Runden', '1']);
    }
    kacheln.push(['Inseln', String(s.inseln)]);
    ziel.innerHTML = kacheln.map((k) => '<div class="kennzahl"><b>' + SI.text(k[1]) + '</b><span>' + SI.text(k[0]) + '</span></div>').join('');
  }

  // ---------------------------------------------------------------------
  // Höhenprofil
  // ---------------------------------------------------------------------
  const profilBox = document.getElementById('profil');
  const svg = document.getElementById('profil-svg');
  const tipp = document.getElementById('profil-zeiger');
  const NS = 'http://www.w3.org/2000/svg';
  let profilMass = null;

  function profilZeichnen(name) {
    const d = daten[name];
    const s = STRECKEN[name];
    if (!svg || !d) return;
    profilBox.hidden = !s.profil;
    if (!s.profil) { profilMass = null; return; }

    const B = svg.clientWidth || 800, H = 160;
    const links = 44, unten = 22, oben = 8, rechts = 8;
    svg.setAttribute('viewBox', '0 0 ' + B + ' ' + H);
    svg.innerHTML = '';

    const min = Math.floor(d.tiefster.ele / 50) * 50;
    const max = Math.ceil(d.hoechster.ele / 50) * 50 + 10;
    const x = (km) => links + (km / d.km) * (B - links - rechts);
    const y = (ele) => oben + (1 - (ele - min) / (max - min)) * (H - oben - unten);

    // Gitter und Beschriftung
    const schritt = (max - min) > 200 ? 100 : 50;
    for (let e = min; e <= max; e += schritt) {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', links); l.setAttribute('x2', B - rechts);
      l.setAttribute('y1', y(e)); l.setAttribute('y2', y(e));
      l.setAttribute('class', 'gitter');
      svg.appendChild(l);
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', links - 6); t.setAttribute('y', y(e) + 4); t.setAttribute('text-anchor', 'end');
      t.textContent = e;
      svg.appendChild(t);
    }
    const kmSchritt = d.km > 60 ? 20 : 5;
    for (let k = 0; k <= d.km; k += kmSchritt) {
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', x(k)); t.setAttribute('y', H - 4); t.setAttribute('text-anchor', 'middle');
      t.textContent = k + ' km';
      svg.appendChild(t);
    }

    // Fläche (höchstens etwa ein Punkt pro Pixel)
    const n = Math.max(1, Math.floor(d.punkte.length / (B - links - rechts)));
    const auswahl = d.punkte.filter((p, i) => i % n === 0 || i === d.punkte.length - 1);
    let pfad = 'M' + x(0) + ' ' + y(min);
    auswahl.forEach((p) => { pfad += 'L' + x(p.km).toFixed(1) + ' ' + y(p.ele).toFixed(1); });
    pfad += 'L' + x(d.km) + ' ' + y(min) + 'Z';
    const flaeche = document.createElementNS(NS, 'path');
    flaeche.setAttribute('d', pfad);
    flaeche.setAttribute('fill', s.farbe);
    flaeche.setAttribute('fill-opacity', '0.18');
    svg.appendChild(flaeche);
    const kante = document.createElementNS(NS, 'path');
    kante.setAttribute('d', 'M' + auswahl.map((p) => x(p.km).toFixed(1) + ' ' + y(p.ele).toFixed(1)).join('L'));
    kante.setAttribute('fill', 'none');
    kante.setAttribute('stroke', s.farbe);
    kante.setAttribute('stroke-width', '2');
    svg.appendChild(kante);

    // Höchster Punkt
    const h = d.hoechster;
    const kreis = document.createElementNS(NS, 'circle');
    kreis.setAttribute('cx', x(h.km)); kreis.setAttribute('cy', y(h.ele)); kreis.setAttribute('r', 4);
    kreis.setAttribute('fill', '#C8321F');
    svg.appendChild(kreis);

    const linie = document.createElementNS(NS, 'line');
    linie.setAttribute('y1', oben); linie.setAttribute('y2', H - unten);
    linie.setAttribute('stroke', '#10304A'); linie.setAttribute('stroke-width', '1');
    linie.style.display = 'none';
    svg.appendChild(linie);

    document.getElementById('profil-bereich').textContent =
      SI.zahl(Math.round(d.tiefster.ele), 0) + ' bis ' + SI.zahl(Math.round(d.hoechster.ele), 0) + ' m über dem Meer';

    profilMass = { name, x, y, links, rechts, B, linie };
  }

  function punktBei(d, km) {
    let lo = 0, hi = d.punkte.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (d.punkte[m].km < km) lo = m + 1; else hi = m; }
    return d.punkte[lo];
  }

  function profilZeigen(clientX) {
    if (!profilMass) return;
    const d = daten[profilMass.name];
    const rect = svg.getBoundingClientRect();
    const px = (clientX - rect.left) * (profilMass.B / rect.width);
    const anteil = Math.min(1, Math.max(0, (px - profilMass.links) / (profilMass.B - profilMass.links - profilMass.rechts)));
    const p = punktBei(d, anteil * d.km);
    const xp = profilMass.x(p.km);
    profilMass.linie.setAttribute('x1', xp); profilMass.linie.setAttribute('x2', xp);
    profilMass.linie.style.display = '';
    tipp.style.display = 'block';
    const box = profilBox.getBoundingClientRect();
    tipp.style.left = (rect.left - box.left + xp * rect.width / profilMass.B) + 'px';
    tipp.style.top = (rect.top - box.top + profilMass.y(p.ele) * rect.height / 160) + 'px';
    tipp.textContent = 'km ' + SI.zahl(p.km, 1) + ' | ' + SI.zahl(Math.round(p.ele), 0) + ' m';
    const k = karten[profilMass.name];
    if (k) { k.zeiger.setLatLng([p.lat, p.lon]); k.zeiger.setStyle({ opacity: 1, fillOpacity: 1 }); }
  }

  function profilVerstecken() {
    if (!profilMass) return;
    tipp.style.display = 'none';
    profilMass.linie.style.display = 'none';
    const k = karten[profilMass.name];
    if (k) k.zeiger.setStyle({ opacity: 0, fillOpacity: 0 });
  }

  if (svg) {
    svg.addEventListener('pointermove', (e) => profilZeigen(e.clientX));
    svg.addEventListener('pointerdown', (e) => profilZeigen(e.clientX));
    svg.addEventListener('pointerleave', profilVerstecken);
  }

  // ---------------------------------------------------------------------
  // Wegpunkte
  // ---------------------------------------------------------------------
  function wegpunkteZeigen(name) {
    const box = document.getElementById('wegpunkte');
    const liste = document.getElementById('wegpunkte-liste');
    if (!box) return;
    const d = daten[name];
    box.hidden = !d.wegpunkte.length;
    liste.innerHTML = d.wegpunkte.map((w, i) =>
      '<li tabindex="0" data-i="' + i + '"><span>km ' + kmText(w.km) + '</span>' + SI.text(w.name) + '</li>').join('');
  }

  document.getElementById('wegpunkte-liste')?.addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    const k = karten[aktiv];
    const w = daten[aktiv].wegpunkte[Number(li.dataset.i)];
    if (!k || !w) return;
    k.karte.flyTo([w.lat, w.lon], 14, { duration: 0.6 });
    k.marken[Number(li.dataset.i)].openTooltip();
    document.querySelector('[data-strecke="' + aktiv + '"] [data-karte]').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
  document.getElementById('wegpunkte-liste')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.closest('li')) e.target.click();
  });

  // ---------------------------------------------------------------------
  // Reiter
  // ---------------------------------------------------------------------
  const reiter = Array.from(document.querySelectorAll('.reiter [role="tab"]'));

  function zeigen(name) {
    aktiv = name;
    reiter.forEach((r) => {
      const an = r.id === 'reiter-' + name;
      r.setAttribute('aria-selected', String(an));
      r.tabIndex = an ? 0 : -1;
    });
    document.querySelectorAll('.strecke').forEach((p) => p.classList.toggle('aktiv', p.dataset.strecke === name));
    if (!daten[name]) return;
    const k = karteBauen(name);
    if (k) setTimeout(() => k.karte.invalidateSize(), 0);
    kachelnBauen(name);
    knoepfeBauen(name);
    profilZeichnen(name);
    wegpunkteZeigen(name);
  }

  reiter.forEach((r, i) => {
    r.addEventListener('click', () => zeigen(r.id.replace('reiter-', '')));
    r.addEventListener('keydown', (e) => {
      let j = null;
      if (e.key === 'ArrowRight') j = (i + 1) % reiter.length;
      if (e.key === 'ArrowLeft') j = (i - 1 + reiter.length) % reiter.length;
      if (j !== null) { reiter[j].focus(); reiter[j].click(); }
    });
  });

  let warten;
  window.addEventListener('resize', () => {
    clearTimeout(warten);
    warten = setTimeout(() => profilZeichnen(aktiv), 150);
  });

  laden.then(() => {
    kennzahlenEinsetzen();
    if (reiter.length) zeigen(aktiv);
  }).catch((e) => {
    console.error('Strecken konnten nicht geladen werden', e);
  });

  window.SI_STRECKEN = { laden, daten };
})();
