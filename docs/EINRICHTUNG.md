# Einrichtung

Die Seite liegt im Ordner `site/`. GitHub Pages veröffentlicht sie bei jedem Push auf `main`.
Anmeldungen, Admin-Login und die im Admin-Bereich änderbaren Inhalte liegen in Supabase.

## 1. GitHub Pages einschalten

1. Repo auf GitHub öffnen, dann **Settings → Pages**.
2. Unter **Build and deployment → Source** die Option **GitHub Actions** wählen.
3. Sobald die erste Veröffentlichung gelaufen ist, unten den Haken bei **Enforce HTTPS** setzen.

Die Seite ist dann unter https://jaytastic77.github.io/seven_islands/ erreichbar.

## 2. Supabase einrichten

Projekt-URL und Publishable Key stehen schon in `site/assets/js/config.js`.

### Datenbank anlegen

1. Im Supabase-Dashboard links **SQL Editor** öffnen, dann **New query**.
2. Den Inhalt von `supabase/setup.sql` einfügen.
3. Ganz unten im Skript zwei Platzhalter ersetzen:
   - `ADMIN_EMAIL` durch die E-Mail-Adresse, mit der du dich im Admin-Bereich anmeldest
   - `ANMELDEPASSWORT` durch das Passwort für Teilnehmer
4. Auf **Run** klicken. Unten muss "Success. No rows returned" stehen.

Die ersetzten Werte nicht ins Repo schreiben. Das Repo ist öffentlich.

### Admin-Konto anlegen

1. **Authentication → Users → Add user → Create new user**.
2. Dieselbe E-Mail wie `ADMIN_EMAIL` eintragen, ein eigenes Passwort vergeben und **Auto Confirm User** anhaken.

### Fremde Konten verhindern

**Authentication → Sign In / Providers**: den Schalter **Allow new users to sign up** ausschalten.
Ein fremdes Konto hätte zwar keine Rechte, weil nur Adressen aus der Tabelle `admins` etwas sehen. Ohne Registrierung gibt es aber gar keine fremden Konten.

### Weitere Admins

Im SQL Editor ausführen und danach unter Authentication ein Konto mit derselben Adresse anlegen:

```sql
insert into public.admins (email) values ('weitere.person@example.org');
```

## 3. Supabase wach halten

Kostenlose Supabase-Projekte schlafen nach sieben Tagen ohne Zugriff ein. Der Workflow
`.github/workflows/supabase-wach.yml` fragt die Datenbank deshalb alle drei Tage einmal an.
Dafür unter **Settings → Secrets and variables → Actions → Variables** zwei Variablen anlegen:

| Name | Wert |
|---|---|
| `SUPABASE_URL` | `https://fdlkvjvrkjzgyxuyhzvj.supabase.co` |
| `SUPABASE_KEY` | der Publishable Key aus `site/assets/js/config.js` |

GitHub schaltet zeitgesteuerte Workflows ab, wenn 60 Tage lang niemand ins Repo pusht. Dann unter **Actions** wieder einschalten.

## Was wo geändert wird

| Was | Wo |
|---|---|
| Datum, Startzeit, Ort, Anmeldeschluss, Spendentext, Neuigkeiten, Zeitplan, Fragen | Admin-Bereich → Inhalte |
| Anmeldung öffnen oder schließen, Zahl der Startplätze, Anmeldepasswort | Admin-Bereich → Einstellungen |
| Anmeldungen ansehen, Spende abhaken, löschen, als CSV exportieren | Admin-Bereich → Anmeldungen |
| Strecken | GPX-Datei in `site/strecken/` ersetzen. Karte, Höhenprofil und Kennzahlen rechnet die Seite selbst neu. |
| Texte zu Inseln und Strecken, Aufbau, Logo | `site/index.html`, `site/assets/img/` |
| Startwerte, wenn Supabase nicht erreichbar ist | `site/content/inhalte.json` |
