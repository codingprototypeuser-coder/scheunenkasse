-- ---------------------------------------------------------------------------
-- Wachhaltepunkt fuer den taeglichen Ping (N-12).
--
-- Supabase pausiert kostenlose Projekte nach 7 Tagen ohne DATENBANKaktivitaet.
-- Ein curl auf die nackte Projekt-URL genuegt dafuer NICHT: Es erreicht nur das
-- Gateway und liefert auch dann eine Antwort, wenn die Datenbank schlaeft. Der
-- Ping muss bis nach Postgres durchgehen — und genau das tut ein RPC-Aufruf
-- dieser Funktion.
--
-- Warum eine eigene Funktion und keine Abfrage auf eine Fachtabelle: Sie
-- exponiert keine Daten, sie bleibt unabhaengig davon, wie sich RLS auf den
-- Fachtabellen spaeter entwickelt, und sie ist im Postgres-Log eindeutig als
-- Ping erkennbar statt als raetselhafter naechtlicher Zugriff.
--
-- VOLATILE ist Absicht. Bei IMMUTABLE duerfte der Planer den Aufruf durch eine
-- Konstante ersetzen — dann liefe zwar noch eine Transaktion, aber die Absicht
-- waere untergraben. Der Rueckgabewert ist zugleich nuetzlich: Der
-- Workflow-Log zeigt die Serverzeit und damit, dass wirklich Postgres geantwortet
-- hat.
--
-- SECURITY INVOKER, nicht DEFINER: Die Funktion liest nichts, sie braucht keine
-- fremden Rechte. Jede SECURITY-DEFINER-Funktion ist eine, die spaeter jemand
-- auditieren muss — diese hier soll gar nicht erst auf der Liste stehen.
-- ---------------------------------------------------------------------------

create or replace function public.ping()
returns timestamptz
language sql
volatile
security invoker
set search_path = ''
as $$
  select pg_catalog.now()
$$;

comment on function public.ping() is
  'Wachhaltepunkt gegen die Free-Tier-Inaktivitaetspause (N-12). Liest nichts, '
  'schreibt nichts, gibt die Serverzeit zurueck.';

-- Postgres vergibt EXECUTE auf neue Funktionen per Vorgabe an PUBLIC. Deshalb
-- steht vor jedem gezielten GRANT ein REVOKE — Hauskonvention, hier wie ueberall.
revoke all on function public.ping() from public;

-- Bewusste Ausnahme von der Regel "anon bekommt nichts": Der GitHub-Actions-Job
-- ruft ohne Anmeldung auf und traegt damit die Rolle anon. Vertretbar, weil die
-- Funktion keinerlei Daten beruehrt. Sie ist die EINZIGE Funktion im Projekt
-- mit einem anon-Recht; kommt je eine zweite dazu, ist das ein Fehler.
grant execute on function public.ping() to anon, authenticated;
