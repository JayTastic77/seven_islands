-- Seven Island Halbdistanz: Datenbank für Anmeldungen und Admin-Bereich
--
-- So benutzt du dieses Skript:
-- 1. Im Supabase-Dashboard den SQL Editor öffnen und das ganze Skript einfügen.
-- 2. Ganz unten die zwei Platzhalter ersetzen:
--      ADMIN_EMAIL       E-Mail-Adresse, mit der du dich im Admin-Bereich anmeldest
--      ANMELDEPASSWORT   Passwort, das Teilnehmer vor dem Formular eingeben
-- 3. Auf "Run" klicken.
--
-- Die ersetzten Werte nicht ins Repo zurückschreiben: Das Repo ist öffentlich.
-- Das Skript darf mehrfach laufen. Vorhandene Anmeldungen bleiben erhalten.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------

-- Wer im Admin-Bereich arbeiten darf. Der Login selbst läuft über Supabase Auth.
create table if not exists public.admins (
  email text primary key
);

-- Genau eine Zeile mit den Einstellungen der Anmeldung.
create table if not exists public.einstellungen (
  id              int primary key default 1 check (id = 1),
  passwort_hash   text not null,
  anmeldung_offen boolean not null default true,
  startplaetze    int not null default 150 check (startplaetze between 0 and 5000)
);

create table if not exists public.anmeldungen (
  id                 bigint generated always as identity primary key,
  startnummer        int not null unique,
  angemeldet_am      timestamptz not null default now(),
  vorname            text not null check (char_length(vorname) between 1 and 80),
  nachname           text not null check (char_length(nachname) between 1 and 80),
  alter_jahre        int  not null check (alter_jahre between 18 and 99),
  geschlecht         text not null check (geschlecht in ('weiblich', 'männlich', 'divers')),
  strasse            text not null check (char_length(strasse) between 3 and 120),
  plz                text not null check (plz ~ '^[0-9A-Za-z -]{3,10}$'),
  ort                text not null check (char_length(ort) between 2 and 80),
  email              text not null check (char_length(email) <= 200 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  spende_eingegangen boolean not null default false,
  notiz              text check (notiz is null or char_length(notiz) <= 1000)
);

create unique index if not exists anmeldungen_email_eindeutig
  on public.anmeldungen (lower(email));

-- Inhalte, die der Admin auf der Seite ändern kann (Datum, Zeitplan, Fragen ...).
-- Eine Zeile, die Werte liegen als JSON in "daten" und überschreiben content/inhalte.json.
create table if not exists public.inhalte (
  id           int primary key default 1 check (id = 1),
  daten        jsonb not null default '{}'::jsonb,
  geaendert_am timestamptz not null default now()
);

insert into public.inhalte (id) values (1) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Zugriffsschutz (Row Level Security)
-- ---------------------------------------------------------------------------

alter table public.admins        enable row level security;
alter table public.einstellungen enable row level security;
alter table public.anmeldungen   enable row level security;
alter table public.inhalte       enable row level security;

create or replace function public.ist_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- admins und einstellungen haben keine Policies: Von außen kommt niemand direkt heran,
-- nur über die Funktionen weiter unten.

drop policy if exists "Admins lesen Anmeldungen"   on public.anmeldungen;
drop policy if exists "Admins ändern Anmeldungen"  on public.anmeldungen;
drop policy if exists "Admins löschen Anmeldungen" on public.anmeldungen;
create policy "Admins lesen Anmeldungen"   on public.anmeldungen for select to authenticated using (public.ist_admin());
create policy "Admins ändern Anmeldungen"  on public.anmeldungen for update to authenticated using (public.ist_admin()) with check (public.ist_admin());
create policy "Admins löschen Anmeldungen" on public.anmeldungen for delete to authenticated using (public.ist_admin());

drop policy if exists "Alle lesen Inhalte"     on public.inhalte;
drop policy if exists "Admins ändern Inhalte"  on public.inhalte;
create policy "Alle lesen Inhalte"    on public.inhalte for select to anon, authenticated using (true);
create policy "Admins ändern Inhalte" on public.inhalte for update to authenticated using (public.ist_admin()) with check (public.ist_admin());

revoke all on public.admins        from anon, authenticated;
revoke all on public.einstellungen from anon, authenticated;
revoke all on public.anmeldungen   from anon, authenticated;
revoke all on public.inhalte       from anon, authenticated;
grant select                 on public.inhalte     to anon, authenticated;
grant update (daten, geaendert_am) on public.inhalte to authenticated;
grant select, delete         on public.anmeldungen to authenticated;
grant update (spende_eingegangen, notiz) on public.anmeldungen to authenticated;

-- ---------------------------------------------------------------------------
-- Funktionen für Besucher
-- ---------------------------------------------------------------------------

-- Prüft das Anmeldepasswort. Das Passwort steht nur als bcrypt-Hash in der Datenbank.
create or replace function public.pruefe_anmeldepasswort(p_passwort text)
returns boolean
language sql stable security definer
set search_path = public, extensions
as $$
  select coalesce(
    (select passwort_hash = extensions.crypt(coalesce(p_passwort, ''), passwort_hash)
       from public.einstellungen where id = 1),
    false);
$$;

-- Offen oder geschlossen, Zahl der Startplätze und der belegten Plätze.
create or replace function public.anmeldestatus()
returns json
language sql stable security definer
set search_path = public
as $$
  select json_build_object(
    'offen',        e.anmeldung_offen,
    'startplaetze', e.startplaetze,
    'belegt',       (select count(*) from public.anmeldungen)
  )
  from public.einstellungen e
  where e.id = 1;
$$;

-- Speichert eine Anmeldung und gibt die Startnummer zurück.
-- Fehlercodes für die Seite: PASSWORT, GESCHLOSSEN, AUSGEBUCHT, DOPPELT, UNGUELTIG.
create or replace function public.anmelden(
  p_passwort   text,
  p_vorname    text,
  p_nachname   text,
  p_alter      int,
  p_geschlecht text,
  p_strasse    text,
  p_plz        text,
  p_ort        text,
  p_email      text
)
returns json
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  e  public.einstellungen%rowtype;
  nr int;
begin
  select * into e from public.einstellungen where id = 1;
  if not found or e.passwort_hash <> extensions.crypt(coalesce(p_passwort, ''), e.passwort_hash) then
    raise exception 'PASSWORT';
  end if;
  if not e.anmeldung_offen then
    raise exception 'GESCHLOSSEN';
  end if;

  -- Immer nur eine Anmeldung gleichzeitig, damit Startnummern nicht doppelt vergeben werden.
  perform pg_advisory_xact_lock(7731);

  if (select count(*) from public.anmeldungen) >= e.startplaetze then
    raise exception 'AUSGEBUCHT';
  end if;
  if exists (select 1 from public.anmeldungen where lower(email) = lower(trim(p_email))) then
    raise exception 'DOPPELT';
  end if;

  select coalesce(max(startnummer), 0) + 1 into nr from public.anmeldungen;

  begin
    insert into public.anmeldungen
      (startnummer, vorname, nachname, alter_jahre, geschlecht, strasse, plz, ort, email)
    values
      (nr, trim(p_vorname), trim(p_nachname), p_alter, p_geschlecht,
       trim(p_strasse), trim(p_plz), trim(p_ort), lower(trim(p_email)));
  exception
    when check_violation or not_null_violation then
      raise exception 'UNGUELTIG';
  end;

  return json_build_object('startnummer', nr);
end;
$$;

-- ---------------------------------------------------------------------------
-- Funktionen für den Admin-Bereich
-- ---------------------------------------------------------------------------

create or replace function public.admin_einstellungen_setzen(p_offen boolean, p_startplaetze int)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.ist_admin() then
    raise exception 'KEIN_ADMIN';
  end if;
  update public.einstellungen
     set anmeldung_offen = p_offen,
         startplaetze    = p_startplaetze
   where id = 1;
end;
$$;

create or replace function public.admin_passwort_setzen(p_neu text)
returns void
language plpgsql security definer
set search_path = public, extensions
as $$
begin
  if not public.ist_admin() then
    raise exception 'KEIN_ADMIN';
  end if;
  if char_length(coalesce(p_neu, '')) < 6 then
    raise exception 'ZU_KURZ';
  end if;
  update public.einstellungen
     set passwort_hash = extensions.crypt(p_neu, extensions.gen_salt('bf'))
   where id = 1;
end;
$$;

create or replace function public.admin_pruefen()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.ist_admin();
$$;

revoke all on function public.ist_admin()                                  from public;
revoke all on function public.pruefe_anmeldepasswort(text)                 from public;
revoke all on function public.anmeldestatus()                              from public;
revoke all on function public.anmelden(text, text, text, int, text, text, text, text, text) from public;
revoke all on function public.admin_einstellungen_setzen(boolean, int)     from public;
revoke all on function public.admin_passwort_setzen(text)                  from public;
revoke all on function public.admin_pruefen()                              from public;

grant execute on function public.ist_admin()                               to anon, authenticated;
grant execute on function public.pruefe_anmeldepasswort(text)              to anon, authenticated;
grant execute on function public.anmeldestatus()                           to anon, authenticated;
grant execute on function public.anmelden(text, text, text, int, text, text, text, text, text) to anon, authenticated;
grant execute on function public.admin_einstellungen_setzen(boolean, int)  to authenticated;
grant execute on function public.admin_passwort_setzen(text)               to authenticated;
grant execute on function public.admin_pruefen()                           to authenticated;

-- ---------------------------------------------------------------------------
-- Startwerte: HIER die zwei Platzhalter ersetzen
-- ---------------------------------------------------------------------------

insert into public.admins (email)
values (lower('ADMIN_EMAIL'))
on conflict (email) do nothing;

insert into public.einstellungen (id, passwort_hash)
values (1, extensions.crypt('ANMELDEPASSWORT', extensions.gen_salt('bf')))
on conflict (id) do nothing;
