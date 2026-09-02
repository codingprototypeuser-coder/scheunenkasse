-- ---------------------------------------------------------------------------
-- Privilegien, Lesepolicy und die beiden Trigger auf nutzer_profil.
--
-- Reihenfolge ist Absicht: erst REVOKE, dann GRANT, dann Policy. Supabase
-- vergibt ueber ALTER DEFAULT PRIVILEGES an jede neue Tabelle in public
-- automatisch arwdDxtm fuer anon UND authenticated — nachgemessen am
-- 02.09.2026 in pg_default_acl. Ohne das REVOKE haette jeder Angemeldete
-- insert, update und delete auf die Rollentabelle, und die einzige Schranke
-- waere die Policy. Genau diesen Zustand schliesst Leitplanke 1 aus.
--
-- Die Lehre aus fruheren Projekten steht hier gleich mit: Ein
-- SPALTENBEZOGENES revoke gegen ein TABELLENWEITES grant ist ein No-Op.
-- Deshalb wird tabellenweit entzogen und ausschliesslich spaltenweise
-- vergeben. Kommt spaeter eine Spalte hinzu, ist sie nicht automatisch
-- lesbar — das ist der Sinn der Uebung.
-- ---------------------------------------------------------------------------

revoke all on table public.nutzer_profil from anon, authenticated;

-- Lesen ja, schreiben nein. Rolle und Aktivkennzeichen aendert in E13 ein RPC
-- mit eigenem Guard, nicht der Client. Ein update-Grant auf rolle waere die
-- Selbstrechteerhoehung in einer Zeile.
grant select (id, auth_user_id, anzeigename, rolle, aktiv, erstellt_am, geaendert_am)
  on table public.nutzer_profil to authenticated;

-- ---------------------------------------------------------------------------
-- Lesepolicy: das eigene Profil, sonst nichts.
--
-- Der Vergleich steht bewusst OHNE Bedingung auf aktiv. Ein deaktivierter
-- Nutzer muss sein Profil noch lesen koennen, sonst kann die Anwendung
-- "deaktiviert" nicht von "gar kein Profil" unterscheiden und zeigt dem
-- Gesperrten die falsche Meldung. Die Sperre wirkt im Rollen-Helper, der fuer
-- ihn NULL liefert — nicht hier. Wer das spaeter "haertet", bricht das
-- zweistufige Auth-Gate.
--
-- (select auth.uid()) statt auth.uid(): Der Planer wertet die Unterabfrage
-- einmal je Anweisung aus statt einmal je Zeile.
--
-- Verwalter- und Adminsicht auf fremde Profile kommt in E13 als zweite Policy,
-- und zwar als (select private.aktuelle_rolle()) — mit Klammern, aus demselben
-- Grund wie oben. In E2 braucht sie niemand.
-- ---------------------------------------------------------------------------

create policy nutzer_profil_eigenes_lesen
  on public.nutzer_profil
  for select
  to authenticated
  using (auth_user_id = (select auth.uid()));

comment on policy nutzer_profil_eigenes_lesen on public.nutzer_profil is
  'Eigenes Profil lesen. Filtert absichtlich NICHT auf aktiv — sonst waere '
  'deaktiviert nicht von kein_profil unterscheidbar.';

-- ---------------------------------------------------------------------------
-- geaendert_am fortschreiben.
--
-- SECURITY INVOKER: Die Funktion braucht keine fremden Rechte, sie fasst nur
-- das NEW-Tupel an. Jede SECURITY-DEFINER-Funktion ist eine, die spaeter
-- jemand auditieren muss.
-- ---------------------------------------------------------------------------

create or replace function private.setze_geaendert_am()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.geaendert_am := pg_catalog.now();
  return new;
end;
$$;

comment on function private.setze_geaendert_am() is
  'Allgemeine BEFORE-UPDATE-Triggerfunktion fuer die Spalte geaendert_am. '
  'Wird von weiteren Tabellen mitbenutzt.';

revoke all on function private.setze_geaendert_am() from public, anon, authenticated;

create trigger nutzer_profil_geaendert_am
  before update on public.nutzer_profil
  for each row
  execute function private.setze_geaendert_am();

-- ---------------------------------------------------------------------------
-- Profil zu jedem neuen Anmeldekonto (F-02).
--
-- Nutzer entstehen in v1 im Supabase-Dashboard, weil ein Einladungsablauf aus
-- der Anwendung heraus einen Dienstschluessel im Browser braeuchte. Ohne
-- diesen Trigger haette ein frisch angelegter Nutzer eine gueltige Sitzung,
-- aber kein Profil — und jede RPC braeche mit SK001 ab, waehrend im Dashboard
-- alles richtig aussieht. Das ist ein Fehlerbild, das man stundenlang an der
-- falschen Stelle sucht.
--
-- SECURITY DEFINER ist hier unvermeidlich: GoTrue schreibt als
-- supabase_auth_admin, und diese Rolle hat auf public.nutzer_profil keinerlei
-- Rechte — soll sie auch nicht bekommen.
--
-- Der Anzeigename kommt aus den Metadaten, sonst aus dem lokalen Teil der
-- E-Mail-Adresse, sonst aus einem Platzhalter (bei Telefonanmeldung ist email
-- NULL). left(..., 80) haelt den Check-Constraint der Tabelle ein: Eine lange
-- Adresse duerfte nicht dazu fuehren, dass das Anlegen im Dashboard mit
-- "Database error saving new user" scheitert.
--
-- ON CONFLICT DO NOTHING macht den Trigger idempotent — noetig, damit der
-- Nachtrag am Ende dieser Datei und der Trigger sich nicht in die Quere
-- kommen.
-- ---------------------------------------------------------------------------

create or replace function private.nutzer_profil_aus_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.nutzer_profil (auth_user_id, anzeigename)
  values (
    new.id,
    pg_catalog.left(
      coalesce(
        nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'anzeigename'), ''),
        nullif(pg_catalog.split_part(new.email, '@', 1), ''),
        'Unbenannt'
      ),
      80
    )
  )
  on conflict (auth_user_id) do nothing;

  return new;
end;
$$;

comment on function private.nutzer_profil_aus_auth_user() is
  'Legt zu jedem neuen Anmeldekonto ein Profil mit Rolle benutzer an (F-02). '
  'Das Hochstufen zum ersten Admin ist ein einmaliger Handgriff im '
  'SQL-Editor, ausdruecklich keine Migration — siehe Runbook 1.4.';

revoke all on function private.nutzer_profil_aus_auth_user() from public, anon, authenticated;

create trigger nutzer_profil_anlegen
  after insert on auth.users
  for each row
  execute function private.nutzer_profil_aus_auth_user();

-- ---------------------------------------------------------------------------
-- Nachtrag fuer bereits vorhandene Anmeldekonten.
--
-- In dev ist auth.users beim Anwenden leer. Dieselbe Datei laeuft spaeter
-- gegen prod, und dort kann bis dahin schon jemand im Dashboard angelegt
-- worden sein — ein Trigger sieht solche Konten nie. Der Nachtrag ist
-- idempotent und kostet in der Regel null Zeilen.
-- ---------------------------------------------------------------------------

insert into public.nutzer_profil (auth_user_id, anzeigename)
select u.id,
       pg_catalog.left(
         coalesce(
           nullif(pg_catalog.btrim(u.raw_user_meta_data ->> 'anzeigename'), ''),
           nullif(pg_catalog.split_part(u.email, '@', 1), ''),
           'Unbenannt'
         ),
         80
       )
  from auth.users u
 where not exists (
         select 1
           from public.nutzer_profil np
          where np.auth_user_id = u.id
       );
