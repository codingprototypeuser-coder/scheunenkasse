-- ---------------------------------------------------------------------------
-- Die Vorgaberechte in public abstellen.
--
-- Postgres selbst vergibt an neue Tabellen keine Rechte. Supabase tut es: In
-- pg_default_acl steht fuer Schema public ein Eintrag, der jeder neuen Tabelle
-- arwdDxtm an anon UND authenticated mitgibt, jeder neuen Funktion X und jeder
-- neuen Sequenz rwU — nachgemessen am 02.09.2026. Das ist fuer eine Anwendung
-- gedacht, die ihre Sicherheit vollstaendig aus RLS zieht.
--
-- Diese hier tut das ausdruecklich nicht (Leitplanke 1: Privilegien vor
-- Policies). Solange die Vorgabe steht, muss JEDE Migration, die eine Tabelle
-- anlegt, daran denken, sie zurueckzunehmen. E3 legt zwoelf Buchungstabellen
-- an. Eine Regel, die zwoelfmal eingehalten werden muss, wird einmal
-- vergessen — und dann traegt eine Buchungstabelle stillschweigend insert,
-- update, delete und truncate fuer jeden Angemeldeten.
--
-- Deshalb wird die Vorgabe hier abgestellt, statt sie zwoelfmal zu heilen. Ab
-- jetzt gilt fuer TABELLEN und SEQUENZEN in public: Wer Rechte haben soll,
-- bekommt sie ausdruecklich genannt. Das ist Supabases eigene Empfehlung zum
-- Haerten der Data API. Fuer FUNKTIONEN gilt es nicht — warum, steht unten an
-- der betreffenden Anweisung, und es ist wichtig.
--
-- WICHTIG fuer jeden, der spaeter eine Tabelle anlegt und sich wundert, dass
-- die Anwendung sie nicht sieht: Das ist kein Fehler, das ist diese Migration.
-- Es fehlt das grant.
--
-- Bestehende Objekte beruehrt das nicht — ALTER DEFAULT PRIVILEGES wirkt nur
-- auf kuenftige. nutzer_profil hat seinen Entzug bereits in der eigenen
-- Migration; der bleibt als zweite Sicherung stehen.
--
-- Nur Schema public. storage, realtime und graphql behalten ihre Vorgaben —
-- dort haengt Supabase-eigene Funktionalitaet daran, und wir legen dort nichts
-- an.
--
-- EINE LUECKE BLEIBT, und sie ist nicht vergessen worden: pg_default_acl
-- fuehrt fuer public einen ZWEITEN Eintrag, gesetzt von supabase_admin. Den
-- kann diese Migration nicht anfassen — postgres ist nicht Mitglied dieser
-- Rolle, der Versuch scheitert mit „permission denied to change default
-- privileges" (ausprobiert am 02.09.2026). Er greift nur fuer Objekte, die
-- supabase_admin selbst in public anlegt; Migrationen laufen als postgres und
-- sind damit abgedeckt. Wer eine Tabelle ueber den Table-Editor des
-- Dashboards anlegt, sollte ihre Rechte trotzdem nachsehen.
-- ---------------------------------------------------------------------------

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- Funktionen: Diese Zeile entfernt anon und authenticated aus der Vorgabe.
-- Sie ersetzt NICHT das "revoke all ... from public" in jeder einzelnen
-- Funktionsmigration — und dieser Unterschied ist der wichtigste Satz in
-- dieser Datei.
--
-- Gemessen am 02.09.2026: Eine frisch in public angelegte Funktion traegt
-- danach weiterhin =X, also EXECUTE fuer PUBLIC — und anon wie authenticated
-- sind Mitglieder von PUBLIC, duerfen sie also ausfuehren. Der Eintrag in
-- pg_default_acl lautet zu diesem Zeitpunkt {postgres=X,service_role=X} und
-- enthaelt PUBLIC ueberhaupt nicht; auch ein zusaetzliches
-- "revoke all on functions from public" aendert daran nichts, weder in
-- derselben Transaktion noch danach.
--
-- Der Grund: Was in pg_default_acl steht, wird auf den eingebauten Vorgabewert
-- (acldefault) OBENDRAUF gelegt und ersetzt ihn nicht. Ein dort vermerktes
-- revoke kann deshalb nur ein zuvor vermerktes grant zuruecknehmen — an den
-- eingebauten Rechten kommt es nicht vorbei. Bei Tabellen ist der eingebaute
-- Vorgabewert leer, es gibt also nur Supabases vermerktes grant, und genau
-- deshalb wirken die beiden Anweisungen oben. Bei Funktionen gehoert
-- EXECUTE fuer PUBLIC zum eingebauten Vorgabewert und bleibt.
--
-- Das steht hier, damit niemand es fuer einen Fehler dieser Migration haelt,
-- „repariert", den geaenderten pg_default_acl-Eintrag als Erfolg liest und
-- daraus schliesst, das revoke je Funktion sei nun ueberfluessig.
--
-- Fuer die Praxis heisst das: Bei Funktionen bleibt die Hauskonvention
-- zwingend. Erst "revoke all on function ... from public, anon", dann
-- gezieltes "grant execute". Wer sich stattdessen auf diese Migration
-- verlaesst, liefert eine RPC aus, die jeder Angemeldete aufrufen kann.
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
