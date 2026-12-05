# Seven Island Halbdistanz

Webseite für den Triathlon am Staffelsee, ausgerichtet vom (fiktiven) Roten Stern Murnau.
1,9 km Schwimmen um zwei Inseln, 90,6 km Rad und 20,8 km Laufen um alle sieben.

- Seite: https://jaytastic77.github.io/seven_islands/
- Admin: https://jaytastic77.github.io/seven_islands/admin/

## Aufbau

| Ordner | Inhalt |
|---|---|
| `site/` | die Webseite, reines HTML, CSS und JavaScript ohne Build-Schritt |
| `site/strecken/` | GPX-Dateien der drei Strecken, daraus entstehen Karten und Höhenprofile |
| `site/content/inhalte.json` | Startwerte für Datum, Zeitplan, Fragen usw. |
| `supabase/setup.sql` | Datenbank für Anmeldungen, Admin und Inhalte |
| `docs/EINRICHTUNG.md` | Schritt für Schritt: GitHub Pages und Supabase einrichten |

## Lokal ansehen

```bash
cd site && python3 -m http.server 8000
```

Dann http://localhost:8000 öffnen.

## Fremde Bausteine

Leaflet 1.9.4 (BSD-2-Clause), supabase-js 2 (MIT), Schriften Inter und Space Grotesk (SIL Open Font License).
Kartendaten © OpenStreetMap-Mitwirkende.
