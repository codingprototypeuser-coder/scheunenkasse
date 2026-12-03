-- ---------------------------------------------------------------------------
-- private.aktive_preisliste: die vier Stufen aus F-45, Etappe 10.
--
-- Alle Zeitpunkte sind FEST, nicht relativ zu now() (anders als sonst im
-- Haus vorgeschrieben, supabase/tests/README.md "Zeitangaben in Testdaten"):
-- aktive_preisliste hat keinen now()-Guard, sie beantwortet nur "welche
-- Liste gilt zu GENAU DIESEM Zeitpunkt" — ein fester Zeitpunkt ist hier die
-- einzig sinnvolle Eingabe, gerade fuer den DST-Fall unten.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('fenster',       '55555555-5555-4555-8555-000000000001'),
  ('fenster2',      '55555555-5555-4555-8555-000000000002'),
  ('regel',         '55555555-5555-4555-8555-000000000003'),
  ('regel2',        '55555555-5555-4555-8555-000000000004'),
  ('regel_dst',     '55555555-5555-4555-8555-000000000005'),
  ('inaktiv',       '55555555-5555-4555-8555-000000000006');

-- Absolutes Zeitfenster: 05.09.2026 18:00 bis 23:00 (Samstag Fest), bewusst
-- INNERHALB des Samstags. Ein absolutes Fenster braucht — anders als die
-- Wiederholungsregel — keine Wochentagslogik; ein Ueberschneiden mit dem
-- DST-Sonntag weiter unten (regel_dst gilt jeden Sonntag 01:00-04:00) waere
-- hier nur ein vermeidbares Risiko.
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'fenster'), 'zzz-test-Fenster',
        '2026-09-05 18:00+02', '2026-09-05 23:00+02');

-- Ueberschneidendes zweites Fenster, JUENGER angelegt und mit spaeterem
-- gueltig_von — muss das erste stechen (Entscheidung 4).
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'fenster2'), 'zzz-test-Fenster2',
        '2026-09-05 19:00+02', '2026-09-05 21:00+02');

-- Wiederholungsregel: freitags ab 18:00 fuer 420 Minuten (bis 01:00 Samstag).
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel'), 'zzz-test-Freitagsregel',
        '{"wochentage":[5],"start":"18:00","dauer_minuten":420}');

-- Ueberschneidende zweite Regel, gleicher Wochentag, spaeterer Start —
-- muss die erste stechen, wenn beide zutreffen.
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel2'), 'zzz-test-Freitagsregel2',
        '{"wochentage":[5],"start":"20:00","dauer_minuten":60}');

-- DST-Fall: sonntags ab 01:00 fuer 180 Minuten. Die Umstellung faellt IMMER
-- auf den letzten Sonntag im Oktober und liegt damit lokal auch auf dessen
-- Kalendertag, nicht auf dem Samstag davor — 25.10.2026 01:00 UTC ist
-- bereits 02:00 MEZ (Winterzeit), nicht mehr 03:00 MESZ. wochentage:[7] ist
-- deshalb keine freie Wahl, sondern die Konsequenz aus extract(isodow from
-- ...): 7 = Sonntag. Mit [6] (Samstag) wuerde die Regel nur ueber den
-- "Gestern"-Blick der Aufloesung erreicht — und ein Fenster, das taeglich um
-- 04:00 endet, ueberschreitet nie Mitternacht und erreicht den Sonntag damit
-- gar nicht.
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'regel_dst'), 'zzz-test-DST-Regel',
        '{"wochentage":[7],"start":"01:00","dauer_minuten":180}');

-- Deaktivierte Sonderliste mit Zeitfenster — darf NIE gewinnen.
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis, aktiv)
values ((select id from kennung where name = 'inaktiv'), 'zzz-test-Inaktiv',
        '2026-09-05 18:00+02', '2026-09-06 02:00+02', false);

-- ---------------------------------------------------------------------------
-- Stufe 4: Standardliste, wenn nichts anderes zutrifft.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 10:00+02'),
  (select id from kennung where name = 'standardliste'),
  'ausserhalb jedes Fensters gilt die Standardliste');

-- ---------------------------------------------------------------------------
-- Stufe 2: absolutes Zeitfenster, jeweils mit Ueberschneidung.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 18:30+02'),
  (select id from kennung where name = 'fenster'),
  'im Fenster (vor der Ueberschneidung) gilt die Fensterliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 19:30+02'),
  (select id from kennung where name = 'fenster2'),
  'in der Ueberschneidung gewinnt das juengere Fenster (Entscheidung 4)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 22:00+02'),
  (select id from kennung where name = 'fenster'),
  'nach Ende des zweiten Fensters gilt wieder das erste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 23:00+02'),
  (select id from kennung where name = 'standardliste'),
  'das Fenster ist halboffen — am Ende selbst gilt es nicht mehr');

-- ---------------------------------------------------------------------------
-- Stufe 3: Wiederholungsregel, inklusive Mitternacht- und Ueberschneidungsfall.
-- 04.09.2026 ist ein Freitag.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 19:00+02'),
  (select id from kennung where name = 'regel'),
  'freitags 19:00 trifft die Freitagsregel');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 20:30+02'),
  (select id from kennung where name = 'regel2'),
  'in der Ueberschneidung ab 20:00 gewinnt die juengere Regel (Entscheidung 4)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 21:30+02'),
  (select id from kennung where name = 'regel'),
  'nach Ende der zweiten Regel gilt wieder die erste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 00:30+02'),
  (select id from kennung where name = 'regel'),
  'MITTERNACHT-FALL: Samstag 00:30 trifft noch die Freitagsregel (Blick auf den Vortag)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 01:00+02'),
  (select id from kennung where name = 'standardliste'),
  'um 01:00 ist das 420-Minuten-Fenster vorbei — wieder die Standardliste');

-- ---------------------------------------------------------------------------
-- Rangfolge zwischen den Stufen: Uebersteuerung schlaegt Fenster schlaegt Regel.
-- ---------------------------------------------------------------------------
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'regel'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 18:15+02', '2026-09-05 18:45+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 18:30+02'),
  (select id from kennung where name = 'regel'),
  'eine Uebersteuerung schlaegt das gleichzeitig gueltige Zeitfenster');

-- Uebersteuerung auf eine DEAKTIVIERTE Sonderliste faellt durch.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'inaktiv'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 10:00+02', '2026-09-05 10:30+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 10:15+02'),
  (select id from kennung where name = 'standardliste'),
  'eine Uebersteuerung auf eine deaktivierte Sonderliste faellt durch — Standardliste gilt');

-- ---------------------------------------------------------------------------
-- Spez 3.76: Eingeschaltete normale Preise (Anordnung auf die Standardliste)
-- stehen auf Stufe 1 und setzen Zeitfenster und Wiederholung aus. Eine
-- SPAETER eingeschaltete Festpreisliste schlaegt sie (Stufe 1, beginn desc);
-- das sagt die Seite deshalb nicht als "alle Festpreise".
-- ---------------------------------------------------------------------------
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'standardliste'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 20:00+02', '2026-09-05 22:00+02'),
       ((select id from kennung where name = 'standardliste'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-04 19:00+02', '2026-09-04 21:00+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 20:30+02'),
  (select id from kennung where name = 'standardliste'),
  'eingeschaltete normale Preise schlagen zwei gleichzeitig gueltige Zeitfenster');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 19:30+02'),
  (select id from kennung where name = 'standardliste'),
  'eingeschaltete normale Preise schlagen den laufenden Durchgang der Wiederholung');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-04 21:30+02'),
  (select id from kennung where name = 'regel'),
  'nach "Gilt bis" der normalen Preise gilt die Wiederholung wieder');

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values ((select id from kennung where name = 'fenster'),
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        '2026-09-05 20:45+02', '2026-09-05 21:15+02');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-05 20:50+02'),
  (select id from kennung where name = 'fenster'),
  'eine spaeter eingeschaltete Festpreisliste schlaegt die eingeschalteten normalen Preise');

-- ---------------------------------------------------------------------------
-- DST: Umstellung Sommerzeit -> Winterzeit, 25.10.2026 03:00 MESZ -> 02:00
-- MEZ. Das Fenster "sonntags 01:00 + 180 Minuten" bedeutet wall-clock bis
-- 04:00 lokal, unabhaengig davon, wie viele Realsekunden das in der
-- Umstellungsnacht sind.
--
-- Die eigentliche Unterscheidung traegt Zusicherung 'd', nicht 'c': Unter
-- einer (falschen) VERSTRICHENE-ZEIT-Rechnung begaenne das Fenster um
-- 2026-10-24 23:00 UTC (01:00 MESZ) und endete 180 Realminuten spaeter, also
-- 2026-10-25 02:00 UTC — 'd' (02:30 UTC) laege danach und faende die
-- Standardliste. Nur die wall-clock-Rechnung (Ende immer 04:00 lokal, egal
-- wie viele Realsekunden das sind — hier wegen der Umstellung 240 statt 180,
-- vier reale Stunden ueber die Umstellung hinweg: die Stunde von 02:00 bis
-- 03:00 laeuft beim Zurueckstellen ein zweites Mal)
-- laesst 'd' noch in der Regel liegen. 'c' allein wuerde beide Rechnungen
-- nicht auseinanderhalten.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-24 22:00 UTC'),  -- 25.10., 00:00 MESZ (+02)
  (select id from kennung where name = 'standardliste'),
  'DST: vor 01:00 lokal gilt noch die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 05:30 UTC'),  -- 25.10., 06:30 MEZ (+01) — weit nach dem wall-clock-Ende 04:00
  (select id from kennung where name = 'standardliste'),
  'DST: weit nach 04:00 lokal gilt wieder die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 01:00 UTC'),  -- 25.10., 02:00 MEZ — die ERSTE Sekunde der Winterzeit, nicht die letzte der Sommerzeit
  (select id from kennung where name = 'regel_dst'),
  'DST: kurz nach der Umstellung liegt der Zeitpunkt im wall-clock-Fenster 01:00-04:00');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-10-25 02:30 UTC'),  -- 25.10., 03:30 MEZ — noch innerhalb des wall-clock-Endes 04:00 lokal (Begruendung im Abschnittskopf oben)
  (select id from kennung where name = 'regel_dst'),
  'DST: nach der Umstellung, aber vor dem wall-clock-Ende 04:00, gilt die Regel weiter');

-- ---------------------------------------------------------------------------
-- Aufraeumen der Uebersteuerungen fuer die folgenden Tests dieser Datei
-- (keine weiteren hier, aber Hygiene fuer kuenftige Ergaenzungen).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
