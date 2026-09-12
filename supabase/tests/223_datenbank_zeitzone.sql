-- ---------------------------------------------------------------------------
-- Etappe 10, Task 6 Fix-Runde: Europe/Berlin als Vorgabe-Zeitzone der
-- Datenbank (Migration 20260912021819_datenbank_zeitzone.sql).
--
-- DER FEHLER, DEN DIESE DATEI SCHLIESST: Die datetime-local-Felder in
-- Preislisten.tsx (gueltig_von, gueltig_bis, gilt_bis) schicken eine
-- zonenlose Wanduhr-Zeichenkette ("2026-09-05 23:00") an eine
-- timestamptz-Spalte. Ohne eine Vorgabe von Europe/Berlin liest Postgres
-- diese Zeichenkette gegen UTC, und "23:00" (von einer Bedienerin als
-- Berliner Zeit gemeint) landete zwei Stunden zu frueh gespeichert.
--
-- DIE DREI ZUSICHERUNGEN:
--   1. Eine frische Sitzung traegt Europe/Berlin als Vorgabe — OHNE ein
--      eigenes `set` in dieser Datei. `db query --linked` legt sich je
--      Aufruf eine eigene Anmeldung an (supabase/tests/README.md), diese
--      Datei prueft also tatsaechlich die SITZUNGSVORGABE und nicht nur,
--      ob sich die Einstellung ueberhaupt setzen liesse.
--   2. Zwei Stichtage der Zeitumstellung, deren Orakelwerte NICHT erfunden
--      sind, sondern zweimal unabhaengig gegen das verknuepfte Dev-Projekt
--      nachgemessen wurden (einmal bei der Umsetzung dieser Aufgabe, einmal
--      im Review):
--        - Fruehjahr (CET->CEST, 2026-03-29): 02:30 Uhr existiert nicht.
--          Postgres schiebt sie auf 03:30 CEST vor, was 01:30 UTC entspricht.
--        - Herbst (CEST->CET, 2026-10-25): 02:30 Uhr existiert ZWEIMAL.
--          Postgres waehlt die SPAETERE (bereits winterliche) Belegung,
--          02:30 CET — ebenfalls 01:30 UTC, aber aus dem anderen Grund.
--   3. Der tatsaechliche Weg des Clients: eine offene preisliste-Zeile mit
--      genau der Zeichenkette anlegen, die das datetime-local-Feld schickt,
--      und den gespeicherten Wert gegen die korrekte Berlin->UTC-Umrechnung
--      pruefen (23:00 CEST = 21:00 UTC) — nicht nur, dass die GUC steht,
--      sondern dass der Fehler aus F-41/F-43 damit tatsaechlich behoben ist.
--
-- KEINE ROLLENSIMULATION NOETIG: Die Vorgabe ist datenbankweit und gilt vor
-- jedem `set role` — genau das begruendet die Migration selbst.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- 1) Frische Sitzung: die Vorgabe steht, ohne dass diese Datei sie setzt.
insert into tap (zeile) select is(
  current_setting('TimeZone'), 'Europe/Berlin',
  'die Sitzungsvorgabe der Zeitzone ist Europe/Berlin, nicht UTC');

-- 2) Die beiden Zeitumstellungs-Stichtage, Orakelwerte aus Postgres' eigener
-- tzdata und nicht erfunden (siehe Kopfkommentar).
insert into tap (zeile) select is(
  '2026-03-29 02:30'::timestamptz, '2026-03-29 01:30:00+00'::timestamptz,
  'Fruehjahr: die nicht existierende Wanduhrzeit 02:30 wird auf 03:30 CEST vorgeschoben (= 01:30 UTC)');
insert into tap (zeile) select is(
  '2026-10-25 02:30'::timestamptz, '2026-10-25 01:30:00+00'::timestamptz,
  'Herbst: die zweideutige Wanduhrzeit 02:30 wird als die spaetere, bereits winterliche Belegung gelesen (02:30 CET = 01:30 UTC)');

-- 3) Der tatsaechliche Client-Pfad: eine Sonderliste mit derselben
-- zonenlosen Zeichenkette, wie sie das datetime-local-Feld von
-- Preislisten.tsx sendet.
insert into public.preisliste (bezeichnung, gueltig_von, gueltig_bis)
values ('Zeitzonentest 223', '2026-09-05 23:00', '2026-09-06 02:00');

insert into tap (zeile) select is(
  (select gueltig_von from public.preisliste where bezeichnung = 'Zeitzonentest 223'),
  '2026-09-05 21:00:00+00'::timestamptz,
  'gueltig_von aus einer datetime-local-Zeichenkette (23:00) landet als 21:00 UTC — die korrekte Berlin->UTC-Umrechnung, nicht UTC-als-Berlin gelesen');
insert into tap (zeile) select is(
  (select gueltig_bis from public.preisliste where bezeichnung = 'Zeitzonentest 223'),
  '2026-09-06 00:00:00+00'::timestamptz,
  'gueltig_bis (02:00 Berliner Zeit) landet ebenso korrekt als 00:00 UTC desselben Kalendertags');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
