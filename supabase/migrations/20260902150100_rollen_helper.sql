-- ---------------------------------------------------------------------------
-- Der Rollen-Nachschlag. An dieser Funktion haengt die gesamte
-- Sicherheitsgrenze der Anwendung — jede Policy und jeder RPC-Guard fragt sie.
--
-- Sie beantwortet genau eine Frage: Welche fachliche Rolle hat der gerade
-- Aufrufende? Vier Eigenschaften muessen dafuer stimmen, jede ist ein
-- bekannter Fallstrick:
--
-- 1. SCHEMA private. PostgREST liefert nur die konfigurierten Schemata aus
--    (public, graphql_public). Was in private liegt, hat keinen REST-Endpunkt
--    und kann nicht von aussen aufgerufen werden — unabhaengig davon, welche
--    Rechte darauf liegen. Die Kapselung leistet das Schema.
--
-- 2. SECURITY DEFINER. Der Rumpf laeuft als Eigentuemer (postgres, mit
--    BYPASSRLS). Auf das SELECT wird deshalb GAR KEINE Policy angewendet.
--    Genau das macht den Nachschlag rekursionsfrei: Die Lesepolicy auf
--    nutzer_profil darf diese Funktion rufen, ohne sich selbst auszuloesen.
--    KEHRSEITE: force row level security auf nutzer_profil ist dauerhaft
--    verboten. Es wuerde RLS auch gegen den Eigentuemer erzwingen und die
--    Rekursion (SQLSTATE 42P17) augenblicklich zurueckholen.
--
-- 3. STABLE, nicht VOLATILE. Das ERLAUBT dem Planer, die Funktion einmal je
--    Anweisung auszuwerten — erzwungen ist damit nichts. In einem gewoehnlichen
--    Filterknoten ruft Postgres eine parameterlose stable-Funktion weiterhin je
--    Zeile auf. Erzwungen wird die einmalige Auswertung erst durch die
--    Schreibweise (select private.aktuelle_rolle()) im Policy-Ausdruck, genau
--    wie bei (select auth.uid()). Wer die Klammern weglaesst, holt sich bei
--    zehntausend Bons zehntausend Rollennachschlaege.
--
--    Die Klammern allein taeten es sogar mit VOLATILE — ein unkorrelierter
--    Sublink wird als InitPlan einmal je Anweisung ausgewertet, unabhaengig
--    von der Volatilitaet. STABLE steht hier also nicht als Ersatz fuer die
--    Klammern, sondern weil es die Wahrheit ueber die Funktion sagt: Sie
--    liest die Datenbank, aendert sie nicht und liefert innerhalb einer
--    Anweisung denselben Wert. VOLATILE waere eine Falschaussage und naehme
--    dem Planer ueberall sonst jede Freiheit.
--
-- 4. SET search_path = '' mit vollqualifizierten Namen. Ohne das koennte ein
--    Aufrufer eine eigene pg_temp.nutzer_profil anlegen, die ihn als Admin
--    ausweist — und die Funktion wuerde sie lesen. Das ist keine Theorie,
--    sondern der klassische Angriff gegen SECURITY DEFINER.
--
-- Rueckgabe NULL bedeutet: kein Profil ODER deaktiviert. Beides faellt
-- zusammen, und beides laesst jede Policy und jeden Guard fail-closed
-- scheitern (F-03). Kein Sonderfall, keine zweite Abfrage.
--
-- Bewusst KEIN JWT-Custom-Claim: Der haette bis zum naechsten Token-Refresh
-- bis zu eine Stunde Nachlauf. Wer um 20:00 gesperrt wird, duerfte bis 21:00
-- weiterkassieren. Bei einer Bargeldkasse nicht vertretbar (Spezifikation §6).
-- ---------------------------------------------------------------------------

create schema if not exists private;

comment on schema private is
  'Nicht von PostgREST ausgeliefert. Hier liegen Helfer und Triggerfunktionen, '
  'die es nie als REST-Endpunkt geben darf.';

-- Postgres vergibt auf ein neues Schema kein USAGE an PUBLIC — das REVOKE ist
-- trotzdem da, damit die Absicht in der Datei steht und ein spaeteres
-- versehentliches GRANT auffaellt.
revoke all on schema private from public, anon;

-- USAGE fuer authenticated ist PFLICHT, kein Versehen: Policy-Ausdruecke
-- laufen mit den Rechten des AUFRUFERS, nicht des Tabelleneigentuemers. Ohne
-- USAGE auf das Schema und EXECUTE auf die Funktion schluege jede Policy mit
-- "permission denied for schema private" fehl.
grant usage on schema private to authenticated;

create or replace function private.aktuelle_rolle()
returns public.rolle
language sql
stable
security definer
set search_path = ''
as $$
  select np.rolle
    from public.nutzer_profil np
   where np.auth_user_id = (select auth.uid())
     and np.aktiv
$$;

comment on function private.aktuelle_rolle() is
  'Fachliche Rolle des Aufrufers, oder NULL bei fehlendem Profil und bei '
  'Deaktivierung (F-03). Grundlage jeder Policy und jedes RPC-Guards. '
  'Setzt voraus, dass nutzer_profil KEIN force row level security traegt.';

revoke all on function private.aktuelle_rolle() from public, anon;
grant execute on function private.aktuelle_rolle() to authenticated;
