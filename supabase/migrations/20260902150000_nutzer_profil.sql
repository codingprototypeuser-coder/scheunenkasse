-- ---------------------------------------------------------------------------
-- Nutzerprofil und Rollenaufzaehlung (F-01 bis F-04).
--
-- Supabase Auth verwaltet Anmeldedaten in auth.users. Was dort NICHT
-- hingehoert, sind fachliche Angaben: Rolle, Aktivkennzeichen, Anzeigename am
-- Tresen. Dafuer steht dieses Profil daneben.
--
-- auth_user_id ist NULLBAR und haengt mit ON DELETE SET NULL am Anmeldekonto
-- (N-09). Wird ein Konto im Dashboard geloescht, bleibt das Profil stehen und
-- alle spaeteren Fremdschluessel aus bon, kassenabschluss und
-- bargeld_bewegung bleiben gueltig. Ein Kassenbuch, das beim Loeschen eines
-- Mitarbeiterkontos Loecher bekommt, waere wertlos. Dass UNIQUE dabei nicht
-- stoert, liegt daran, dass Postgres in einem eindeutigen Index jedes NULL als
-- verschieden ansieht — beliebig viele verwaiste Profile duerfen nebeneinander
-- stehen.
--
-- Die Rolle ist ein Enum und kein Text: Ein Tippfehler wie 'admn' waere sonst
-- ein gueltiger Wert, der still zu weniger Rechten fuehrt statt zu einem
-- Fehler. Die Reihenfolge der Werte ist aufsteigend nach Befugnis gewaehlt,
-- damit spaetere Vergleiche (rolle >= 'verwalter') moeglich bleiben.
--
-- ROW LEVEL SECURITY wird eingeschaltet, FORCE ROW LEVEL SECURITY NIEMALS.
-- Der Rollen-Helper der naechsten Migration liest diese Tabelle als
-- SECURITY DEFINER, also als Eigentuemer. Nur weil auf den Eigentuemer keine
-- Policy angewendet wird, ist der Nachschlag rekursionsfrei. Mit FORCE liefe
-- die Lesepolicy auch gegen ihn — und die Policy ruft den Helper. Ergebnis
-- waere SQLSTATE 42P17 (Endlosrekursion) bei jeder einzelnen Abfrage der
-- Anwendung.
-- ---------------------------------------------------------------------------

create type public.rolle as enum ('benutzer', 'verwalter', 'admin');

comment on type public.rolle is
  'Fachliche Rolle eines Nutzers (F-03). Aufsteigend nach Befugnis geordnet. '
  'Nicht zu verwechseln mit den Postgres-Rollen anon/authenticated: Supabase '
  'bildet jeden Angemeldeten auf authenticated ab, die Unterscheidung hier '
  'trifft ausschliesslich handgeschriebener Code.';

create table public.nutzer_profil (
  id            uuid         primary key default gen_random_uuid(),
  auth_user_id  uuid         unique references auth.users (id) on delete set null,
  anzeigename   text         not null,
  rolle         public.rolle not null default 'benutzer',
  aktiv         boolean      not null default true,
  erstellt_am   timestamptz  not null default now(),
  geaendert_am  timestamptz  not null default now(),

  -- Leerer oder nur aus Leerzeichen bestehender Anzeigename waere in jeder
  -- Liste eine unsichtbare Zeile. 80 Zeichen, weil der Name auf dem Handy in
  -- eine Kopfzeile passen muss.
  constraint nutzer_profil_anzeigename_gefuellt
    check (btrim(anzeigename) <> '' and length(anzeigename) <= 80)
);

comment on table public.nutzer_profil is
  'Fachliche Erweiterung zu auth.users (F-02, F-03). Wird durch einen Trigger '
  'auf auth.users automatisch angelegt. NIEMALS force row level security — '
  'siehe Kopfkommentar dieser Migration und den Rollen-Helper.';

comment on column public.nutzer_profil.auth_user_id is
  'Anmeldekonto. NULL bedeutet: Konto geloescht, Profil und seine Buchungen '
  'bleiben erhalten (N-09). Ohne Konto ist keine Anmeldung moeglich.';

comment on column public.nutzer_profil.aktiv is
  'false sperrt den Nutzer beim NAECHSTEN Schreibversuch, nicht erst mit '
  'Ablauf seines Tokens (F-03). Durchgesetzt wird das im Rollen-Helper, der '
  'fuer inaktive Nutzer NULL liefert und damit jede Policy zu Fall bringt.';

-- Erste Schicht der Sicherheit ist der Entzug der Privilegien, nicht die
-- Policy — und der Entzug gehoert in dieselbe Migration wie das create table.
--
-- Supabase vergibt ueber ALTER DEFAULT PRIVILEGES an jede neue Tabelle in
-- public automatisch arwdDxtm fuer anon UND authenticated — nachgemessen am
-- 02.09.2026 in pg_default_acl.
--
-- Das eingeschaltete RLS weiter unten faengt davon select, insert, update und
-- delete ab, solange keine Policy existiert. Was es NICHT abfaengt, ist
-- TRUNCATE: Das grosse D in arwdDxtm unterliegt keiner Policy. Ein
-- Angemeldeter haette die Tabelle also leeren koennen, solange der Entzug
-- erst in der dritten Migration stand — beim Anwenden von Hand ein Fenster
-- von Minuten. Dasselbe gilt fuer TRIGGER und REFERENCES, die ebenfalls an
-- RLS vorbeigehen.
revoke all on table public.nutzer_profil from anon, authenticated;

-- RLS ist die zweite Schicht darunter. Die Policies folgen in der dritten
-- Migration; bis dahin gilt: RLS an und keine Policy, also faellt jede Zeile
-- durch. Genau richtig fuer einen Zwischenstand.
alter table public.nutzer_profil enable row level security;
