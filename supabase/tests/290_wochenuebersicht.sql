-- ---------------------------------------------------------------------------
-- Die Wochenuebersicht (Vorhaben 5, Entwurf docs/superpowers/specs/
-- 2026-11-24-wochenuebersicht-design.md): public.wochenuebersicht.
--
-- FESTE ZEITPUNKTE IN 2024, nicht relativ zu now(). Die Funktion zieht fuer
-- Abende, Geld und Einkaeufe kein Fenster gegen now(); die Wochen liegen vor
-- allen Daten in dev (README, "Zweitens"). Nur laufend_offen haengt an now(),
-- und nur diese Faelle stehen relativ dazu (Abschnitt 9).
--
-- DER STAND DER ABRECHNUNGEN WIRD GELEERT, wie in 280: Trigger aus, alle
-- Abrechnungen, Zaehlungen, Korrekturen und Eroeffnungen weg. Erst dann ist
-- der juengste Anker der laufenden Periode der, den diese Datei setzt, und die
-- Zeitraeume der 2024-Abende stossen an keinen Zeitraum aus dev
-- (kassenabschluss_zeitraeume_ueberlappen_nicht). Der rollback am Ende stellt
-- alles wieder her.
--
-- VOR DEN 2024-BONS WERDEN AUCH BONS UND GELD GELEERT, und zwar ab dem Beginn
-- des ersten Ankers (now() - 10 Tage - 1 h) samt Positionen, Bestands-
-- bewegungen und Gegenbons. Sonst kippte jeder echte Bon einer Handabnahme in
-- dev den Abendtag des laufenden Zeitraums (Abschlusspruefung I1). Eine
-- Zusicherung haelt fest, dass danach nur noch die Zeilen dieser Datei dort
-- liegen.
--
-- WAS DIESE DATEI HAELT:
--   1. Katalog: security definer, search_path = '', stable, jsonb, Rechte.
--   2. Guard: SK002 fuer den Benutzer, SK001 fuer den gesperrten Verwalter
--      und fuer eine Anmeldung ohne Profil, beide Saetze woertlich.
--   3. Zeitraum: SK100 bei null, bei 'infinity' und '-infinity' und bei Bis
--      vor Von, SK128 ab 367 Tagen, 366 Tage und ein einzelner Tag gueltig.
--   4. Der Abendtag (Wochen 26.02. bis 07.04.2024): letzter Bon vor 6:00 Uhr
--      zaehlt zum Vortag, ohne Bon zaehlt abgeschlossen_am, zeitraum_von zaehlt
--      nicht, ein Bon auf der Grenze gehoert zur spaeteren Abrechnung, ein
--      Gegenbon zaehlt als Bon. Reihenfolge Abendtag, dann abgeschlossen_am.
--      Die Korrektur.
--   5. Geld nach dem Tag, an dem es bewegt wurde (Woche 18. bis 24.03.2024).
--   6. Ende der Sommerzeit (Woche 21. bis 27.10.2024, Review Focus 1).
--   7. Einkaeufe nach Liefertag, nie im Geld.
--   8. Leerer Zeitraum: die ganze Antwort, Summen 0 und nicht null.
--   9. laufend_offen nach dem voraussichtlichen Abendtag des laufenden
--      Zeitraums, relativ zu now(); Geld von heute zaehlt im Geld von heute.
--  10. Verwalter und Admin bekommen eine Antwort.
--
-- DIE ZEITLEISTE DER ABRECHNUNGEN (alle Zeiten Berlin; ueberlappen nicht):
--
--   88888888-8888-4888-8888-0000000290..
--     00  Fr 01.03. 20:00 bis Sa 02.03. 0:40, ohne Bon        -> Fr 01.03.
--     13  Sa 02.03. 0:40 bis Di 05.03. 10:00, letzter Bon
--         Mo 04.03. 21:00 (zeitraum_von in der Vorwoche)      -> Mo 04.03.
--     11  Di 05.03. 10:00 bis Sa 09.03. 15:00, letzter Bon
--         Fr 08.03. 23:00, gezaehlt von Bernd, korrigiert      -> Fr 08.03.
--     12  Sa 09.03. 15:00 bis Mo 11.03. 3:00, letzter Bon
--         Mo 11.03. 1:30; ein Bon genau auf Sa 15:00, der Grenze
--         zu 11 (gehoerte er zu 11, waere 11 ein Samstag)      -> So 10.03.
--     22  Mo 11.03. 3:00 bis 8:00, letzter Bon Mo 6:00         -> Mo 11.03.
--     21  Mo 11.03. 8:00 bis 23:00, letzter Bon 21:00          -> Mo 11.03.
--         (gleicher Abendtag wie 22, spaeter abgerechnet; die Kennung
--         sortiert absichtlich vor 22)
--     40  Mo 18.03. 12:00 bis Di 26.03. 3:00, letzter Bon
--         Mo 25.03. 22:00 (enthaelt die Entnahme vom Dienstag) -> Mo 25.03.
--     30  Sa 26.10. 18:00 bis So 27.10. 4:00 (Winterzeit),
--         letzter Bon '2024-10-27 02:30:00+01'                 -> Sa 26.10.
--     60  Fr 05.04. 18:00 bis So 07.04. 12:00 (Sommerzeit), Bon
--         Fr 21:00, der juengste ist sein Gegenbon Sa 20:00    -> Sa 06.04.
--     50  now() - 10 Tage - 1 h bis now() - 10 Tage, der Anker fuer
--         laufend_offen; danach ein Bon vor neun Tagen um 2:00
--     51  now() - 10 Tage bis now(), der zweite Anker; danach nur Geld
--
-- DIE UEBRIGEN KENNUNGEN:
--   33333333-3333-4333-8333-0000000290..  Bons (Abend, dann laufende Ziffer)
--   dddddddd-dddd-4ddd-8ddd-0000000290..  Geld
--     01 Einlage Mo 18.03.        02 feier Di 19.03.      03 baumaterial
--     04 einkauf                  05 sonstiges            06 alt, ohne Zweck
--     07 Zwischenuebergabe        08 nachgetragene Uebergabe (Vorwoche)
--     09 Trinkgeld                10 Einlage So 27.10. 23:30
--     11 Einlage Mo 28.10. 0:10   50 Einlage now()
--   cccccccc-cccc-4ccc-8ccc-0000000290..  Einkaeufe
--     01 Lieferung 10.03.         02 Lieferung 11.03.
--     03 Lieferung 06.03.         04 Lieferung 10.03., spaeter erfasst
--   bbbbbbbb-bbbb-4bbb-8bbb-0000000290..  Lieferanten 01, 02
--   abababab-abab-4bab-8bab-000000002901  die Korrektur an 11
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, anzeigename text);
insert into profil
select split_part(u.email, '.', 1), np.id, np.anzeigename
  from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email in ('anna.tresen@example.org', 'bernd.gesperrt@example.org');

-- Die Aufrufe dieser Datei: jede Zeile ein Zeitraum. pg_temp.rufe_offene()
-- fuehrt alle aus, die noch keine Antwort und keinen Fehler haben, als die
-- Rolle authenticated mit den gerade gesetzten Anspruechen.
create temporary table aufruf (schluessel text primary key, von date, bis date);
grant select on aufruf to authenticated;

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

-- Jeder Aufruf mit eigenem exception-Zweig: Ein Fehler, der entkaeme, braeche
-- die Transaktion der ganzen Datei ab (README). Eine Funktion statt eines
-- DO-Blocks, weil derselbe Rumpf fuenfmal gebraucht wird.
create function pg_temp.rufe_offene() returns void
language plpgsql
as $rufe$
declare
  r record;
  v jsonb;
begin
  set local role authenticated;
  for r in select a.schluessel, a.von, a.bis
             from aufruf a
            where not exists (select 1 from ergebnis e where e.schluessel = a.schluessel)
              and not exists (select 1 from befund b where b.schluessel = a.schluessel)
            order by a.schluessel
  loop
    begin
      v := public.wochenuebersicht(r.von, r.bis);
      insert into ergebnis values (r.schluessel, v);
    exception when others then
      insert into befund values (r.schluessel, sqlstate);
      insert into meldung values (r.schluessel, sqlerrm);
    end;
  end loop;
  reset role;
end
$rufe$;

-- Die Abende einer Antwort in ihrer Reihenfolge, die Kennung gekuerzt auf
-- die letzten zwei Ziffern.
create temporary view abend as
  select e.schluessel, t.nr, right(t.z ->> 'id', 2) as kurz, t.z
    from ergebnis e,
         jsonb_array_elements(e.wert -> 'abende') with ordinality t(z, nr);

create temporary view einkauf as
  select e.schluessel, t.nr, right(t.z ->> 'id', 2) as kurz, t.z
    from ergebnis e,
         jsonb_array_elements(e.wert -> 'einkaeufe') with ordinality t(z, nr);

-- ---------------------------------------------------------------------------
-- 1. Katalog
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'wochenuebersicht', array['date', 'date'],
  'public.wochenuebersicht(date, date) existiert');

insert into tap (zeile) select function_returns('public', 'wochenuebersicht', array['date', 'date'],
  'jsonb', 'und liefert jsonb');

insert into tap (zeile) select is_definer('public', 'wochenuebersicht', array['date', 'date'],
  'sie laeuft als security definer (fremde Anzeigenamen, Lieferanten)');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wochenuebersicht'),
  'und setzt search_path = ''''');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'wochenuebersicht'),
  's',
  'und ist stable — sie schreibt nichts');

insert into tap (zeile) select function_privs_are('public', 'wochenuebersicht', array['date', 'date'],
  'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'wochenuebersicht', array['date', 'date'],
  'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Den Stand der Abrechnungen leeren (siehe Kopf).
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

-- ---------------------------------------------------------------------------
-- 2. Guard. Anna traegt im Seed die Rolle benutzer: SK002 zuerst. Dann Bernd,
-- verwalter, aber gesperrt: SK001 vor jeder Rollenpruefung (F-03). Dann eine
-- Anmeldung, zu der es gar kein Profil gibt.
-- ---------------------------------------------------------------------------

insert into aufruf values ('guard_benutzer', '2024-03-04', '2024-03-10');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
select pg_temp.rufe_offene();

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

insert into aufruf values ('guard_gesperrt', '2024-03-04', '2024-03-10');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
select pg_temp.rufe_offene();

insert into aufruf values ('guard_ohne_profil', '2024-03-04', '2024-03-10');

select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-8000-000000000290',
                    'role', 'authenticated')::text, true);
select pg_temp.rufe_offene();

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'guard_benutzer'), 'SK002',
  'ein Benutzer bekommt SK002');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'guard_benutzer'),
  'Für das Einsehen der Wochenübersicht fehlt Ihnen die Berechtigung.',
  'mit dem Satz der Berichte, woertlich');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'guard_gesperrt'), 'SK001',
  'ein gesperrter Verwalter bekommt SK001 und nicht SK002');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'guard_ohne_profil'), 'SK001',
  'eine Anmeldung ohne Profil bekommt SK001');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'guard_ohne_profil'),
  'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.',
  'mit dem Satz, woertlich');

-- Ab hier ist Anna Verwalterin.
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ohne Abrechnung und ohne Eroeffnung gibt es keine laufende Periode. Die Bons
-- aus dev aendern daran nichts.
insert into aufruf
select 'ohne_periode',
       (now() at time zone 'Europe/Berlin')::date - 6,
       (now() at time zone 'Europe/Berlin')::date;

-- Jetzt und nicht spaeter: Sobald die 2024-Abende unten liegen, ist der
-- juengste von ihnen der Anker, und die Bons aus dev fielen dahinter.
select pg_temp.rufe_offene();

-- DEN LAUFENDEN ZEITRAUM LEEREN (Abschlusspruefung I1). Die Funktion nimmt den
-- juengsten Bon ab dem Anker; jeder echte Bon in dev aus den letzten zehn
-- Tagen (Handabnahme, Vorschau) waere der juengste und verschoebe den
-- Abendtag. Deshalb weg damit, wie oben die Abrechnungen: Trigger aus,
-- loeschen, der rollback am Ende stellt alles wieder her.
--
-- HIER UND NICHT ERST VOR ABSCHNITT 9: Sobald die 2024-Bons unten liegen,
-- wartet fuer sie die aufgeschobene Pruefung bon_vollstaendig, und ein
-- alter table auf bon scheitert mit 55006 ("pending trigger events").
-- Nach dem Aufruf ohne_periode, damit der die Bons aus dev noch sieht.
--
-- DIE GRENZE IST DER BEGINN VON ABEND 50 (now() - 10 Tage - 1 h), nicht
-- enger als der Anker, ab dem abschluss_periode zaehlt (zeitraum_bis von 50).
-- Reihenfolge wegen der RESTRICT-Schluessel: Bestandsbewegungen, Positionen,
-- erst die Gegenbons (storniert_bon_id zeigt auf einen Bon der Menge), dann
-- die uebrigen Bons, dann das Geld.
--
-- In einem DO-Block mit exception-Zweig: Ein kuenftiger Schluessel auf bon,
-- den diese Liste nicht kennt, braeche sonst die ganze Datei ab (README). So
-- steht seine Meldung in der Zusicherung unten.
create temporary table bereinigung (code text, satz text);

do $leeren$
declare
  v_grenze constant timestamptz := now() - interval '10 days 1 hour';
begin
  begin
    alter table public.bestand_bewegung disable trigger bestand_bewegung_unveraenderlich;
    alter table public.bon_position     disable trigger bon_position_unveraenderlich;
    alter table public.bon              disable trigger bon_unveraenderlich;
    alter table public.bargeld_bewegung disable trigger bargeld_bewegung_unveraenderlich;

    create temporary table fremder_bon on commit drop as
      select b.id from public.bon b where b.kassiert_am >= v_grenze
      union
      select g.id from public.bon g
        join public.bon b on b.id = g.storniert_bon_id
       where b.kassiert_am >= v_grenze;

    delete from public.bestand_bewegung where bon_id in (select id from fremder_bon);
    delete from public.bon_position     where bon_id in (select id from fremder_bon);
    delete from public.bon
     where id in (select id from fremder_bon) and storniert_bon_id is not null;
    delete from public.bon where id in (select id from fremder_bon);
    delete from public.bargeld_bewegung where gebucht_am >= v_grenze;

    -- Ab hier gelten die Sperren wieder; der Rest der Datei loescht nichts.
    alter table public.bestand_bewegung enable trigger bestand_bewegung_unveraenderlich;
    alter table public.bon_position     enable trigger bon_position_unveraenderlich;
    alter table public.bon              enable trigger bon_unveraenderlich;
    alter table public.bargeld_bewegung enable trigger bargeld_bewegung_unveraenderlich;

    insert into bereinigung values ('ok', null);
  exception when others then
    insert into bereinigung values (sqlstate, sqlerrm);
  end;
end
$leeren$;

insert into tap (zeile) select is(
  (select code || coalesce(': ' || satz, '') from bereinigung),
  'ok',
  'der laufende Zeitraum ist von fremden Bons und fremdem Geld geleert');

-- ---------------------------------------------------------------------------
-- 3. Zeitraum
-- ---------------------------------------------------------------------------

insert into aufruf values
  ('zeitraum_von_null',   null,         '2024-03-10'),
  ('zeitraum_bis_null',   '2024-03-04', null),
  ('zeitraum_verkehrt',   '2024-03-10', '2024-03-04'),
  ('zeitraum_minus_unendlich', '-infinity', '2024-03-10'),
  ('zeitraum_unendlich',  '2024-03-04', 'infinity'),
  ('zeitraum_367',        '2024-01-01', '2025-01-01'),
  ('zeitraum_366',        '2024-01-01', '2024-12-31'),
  ('zeitraum_ein_tag',    '2024-03-08', '2024-03-08');

-- ---------------------------------------------------------------------------
-- 4. Abende. Jede Zeile setzt abgeschlossen_am ausdruecklich: Die Vorgabe
-- now() gaebe dem Abend ohne Bon den heutigen Abendtag.
-- uebergabe_cent = ist_cent - wechselgeld_rest_cent
-- (kassenabschluss_uebergabe_arithmetik). In umgekehrter Reihenfolge
-- eingefuegt, damit die Einfuegefolge die Sortierung nicht vortaeuscht.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, abgeschlossen_am,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
   anlass_art, anlass_notiz)
values
  ('88888888-8888-4888-8888-000000029060', (select id from profil where name = 'anna'),
   '2024-04-05 18:00+02', '2024-04-07 12:00+02', '2024-04-07 12:00+02',
   3000, 3000, 2500, 2500, 500, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029030', (select id from profil where name = 'anna'),
   '2024-10-26 18:00+02', '2024-10-27 04:00+01', '2024-10-27 04:00+01',
   7000, 7000, 2000, 2000, 5000, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029040', (select id from profil where name = 'anna'),
   '2024-03-18 12:00+01', '2024-03-26 03:00+01', '2024-03-26 03:00+01',
   30000, 30000, 5000, 5000, 25000, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029021', (select id from profil where name = 'anna'),
   '2024-03-11 08:00+01', '2024-03-11 23:00+01', '2024-03-11 23:00+01',
   2000, 2100, 0, 100, 2000, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029022', (select id from profil where name = 'anna'),
   '2024-03-11 03:00+01', '2024-03-11 08:00+01', '2024-03-11 08:00+01',
   1000, 1000, 0, 0, 1000, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029012', (select id from profil where name = 'anna'),
   '2024-03-09 15:00+01', '2024-03-11 03:00+01', '2024-03-11 03:00+01',
   20000, 19900, 5000, 3000, 16900, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029011', (select id from profil where name = 'bernd'),
   '2024-03-05 10:00+01', '2024-03-09 15:00+01', '2024-03-09 15:00+01',
   41200, 41050, 2000, 5000, 36050, 'probelauf', 'Probelauf mit Testdaten'),
  ('88888888-8888-4888-8888-000000029013', (select id from profil where name = 'anna'),
   '2024-03-02 00:40+01', '2024-03-05 10:00+01', '2024-03-05 10:00+01',
   10000, 10000, 2000, 2000, 8000, 'betrieb', null),
  ('88888888-8888-4888-8888-000000029000', (select id from profil where name = 'anna'),
   '2024-03-01 20:00+01', '2024-03-02 00:40+01', '2024-03-02 00:40+01',
   5000, 5000, 5000, 5000, 0, 'unbekannt', null);

-- Die Korrektur an 11: gezaehlt 410,50 Euro, korrigiert auf 412,00 Euro.
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('abababab-abab-4bab-8bab-000000002901', '88888888-8888-4888-8888-000000029011',
        (select id from profil where name = 'anna'), 'ist_cent', 41200,
        'Nachgezaehlt, ein Schein lag unter der Lade', '2024-03-12 10:00+01');

-- Die Bons. Nummer wie in 230 ueber private.naechste_bonnummer, als
-- Eigentuemer und vor jedem Rollenwechsel. Die Positionen fehlen; die
-- aufgeschobene Pruefung bon_vollstaendig faellt erst beim Commit, und den
-- gibt es nicht. Deshalb hier NIE set constraints immediate.
-- Kennung: 33333333-...-0000000290 + Abend + laufende Ziffer.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent, kassiert_am)
select k.id::uuid,
       private.naechste_bonnummer(private.bon_jahr(k.kassiert_am::timestamptz)),
       private.bon_jahr(k.kassiert_am::timestamptz),
       (select id from profil where name = 'anna'),
       (select p.id from public.preisliste p order by p.id limit 1),
       500,
       k.kassiert_am::timestamptz
  from (values
    -- 13: ein Bon am Samstag, der letzte am Montag
    ('33333333-3333-4333-8333-000000029131', '2024-03-02 21:00+01'),
    ('33333333-3333-4333-8333-000000029132', '2024-03-04 21:00+01'),
    -- 11: Mittwoch, dann der letzte Freitag 23:00
    ('33333333-3333-4333-8333-000000029111', '2024-03-06 20:00+01'),
    ('33333333-3333-4333-8333-000000029112', '2024-03-08 23:00+01'),
    -- 12: genau auf der Grenze zu 11 (Sa 15:00), Sonntag, dann der letzte
    -- Montag 1:30
    ('33333333-3333-4333-8333-000000029123', '2024-03-09 15:00+01'),
    ('33333333-3333-4333-8333-000000029121', '2024-03-10 20:00+01'),
    ('33333333-3333-4333-8333-000000029122', '2024-03-11 01:30+01'),
    -- 22: der letzte Montag 6:00, genau die Grenze
    ('33333333-3333-4333-8333-000000029221', '2024-03-11 06:00+01'),
    -- 21: Montag 21:00
    ('33333333-3333-4333-8333-000000029211', '2024-03-11 21:00+01'),
    -- 40: Dienstag, dann der letzte Montag der Folgewoche
    ('33333333-3333-4333-8333-000000029401', '2024-03-19 20:00+01'),
    ('33333333-3333-4333-8333-000000029402', '2024-03-25 22:00+01'),
    -- 30: Samstag Sommerzeit, dann Sonntag 2:30 zum zweiten Mal (Winterzeit)
    ('33333333-3333-4333-8333-000000029301', '2024-10-26 21:00+02'),
    ('33333333-3333-4333-8333-000000029302', '2024-10-27 02:30:00+01')
  ) as k(id, kassiert_am);

-- 60: ein Bon Fr 05.04. 21:00 und sein Gegenbon Sa 06.04. 20:00 (Geld zurueck).
-- Der Gegenbon ist der juengste Bon des Zeitraums und bestimmt den Abendtag.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ('33333333-3333-4333-8333-000000029601',
        private.naechste_bonnummer(2024), 2024,
        (select id from profil where name = 'anna'),
        (select p.id from public.preisliste p order by p.id limit 1),
        500, '2024-04-05 21:00+02');

insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am)
values ('33333333-3333-4333-8333-000000029602',
        private.naechste_bonnummer(2024), 2024,
        (select id from profil where name = 'anna'),
        (select p.id from public.preisliste p order by p.id limit 1),
        -500, '33333333-3333-4333-8333-000000029601', true, '2024-04-06 20:00+02');

insert into aufruf values
  ('w0226', '2024-02-26', '2024-03-03'),
  ('w0401', '2024-04-01', '2024-04-07'),
  ('grenze_samstag', '2024-03-09', '2024-03-09'),
  ('w0304', '2024-03-04', '2024-03-10'),
  ('w0311', '2024-03-11', '2024-03-17'),
  ('w0318', '2024-03-18', '2024-03-24'),
  ('w0325', '2024-03-25', '2024-03-31'),
  ('w1021', '2024-10-21', '2024-10-27'),
  ('w1028', '2024-10-28', '2024-11-03');

-- ---------------------------------------------------------------------------
-- 5. Geld, Woche 18. bis 24.03.2024 und die Vorwoche. Jede Zeile setzt
-- gebucht_am ausdruecklich: Die Vorgabe now() fiele in die laufende Periode
-- und verfaelschte laufend_offen.
-- ---------------------------------------------------------------------------

insert into public.bargeld_bewegung
  (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, uebergeben_am, nachtraeglich, zweck)
values
  ('dddddddd-dddd-4ddd-8ddd-000000029001', 'einlage', 5000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-18 18:00+01', null, false, null),
  ('dddddddd-dddd-4ddd-8ddd-000000029002', 'entnahme', 32000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-19 19:00+01', null, false, 'feier'),
  ('dddddddd-dddd-4ddd-8ddd-000000029003', 'entnahme', 8000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-20 19:00+01', null, false, 'baumaterial'),
  ('dddddddd-dddd-4ddd-8ddd-000000029004', 'entnahme', 2000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-21 19:00+01', null, false, 'einkauf'),
  ('dddddddd-dddd-4ddd-8ddd-000000029005', 'entnahme', 1500,
   (select id from profil where name = 'anna'), 'Kerzen', '2024-03-22 19:00+01', null, false, 'sonstiges'),
  -- Zwischenuebergabe: Entnahme mit uebergeben_am, ohne Zweck.
  ('dddddddd-dddd-4ddd-8ddd-000000029007', 'entnahme', 20000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-23 22:05+01', '2024-03-23 22:00+01', false, null),
  -- Nachgetragen: uebergeben So 17.03. (Vorwoche), gebucht Mo 18.03.
  ('dddddddd-dddd-4ddd-8ddd-000000029008', 'entnahme', 7000,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-18 10:00+01', '2024-03-17 23:00+01', true, null),
  ('dddddddd-dddd-4ddd-8ddd-000000029009', 'trinkgeld', 3500,
   (select id from profil where name = 'anna'), 'Notiz', '2024-03-24 21:00+01', null, false, null),
  -- 6. Ende der Sommerzeit: So 27.10. 23:30 und Mo 28.10. 0:10, Winterzeit.
  ('dddddddd-dddd-4ddd-8ddd-000000029010', 'einlage', 1111,
   (select id from profil where name = 'anna'), 'Notiz', '2024-10-27 23:30+01', null, false, null),
  ('dddddddd-dddd-4ddd-8ddd-000000029011', 'einlage', 2222,
   (select id from profil where name = 'anna'), 'Notiz', '2024-10-28 00:10+01', null, false, null);

-- Die alte Entnahme ohne Zweck (vor 3.3). Vorzustand wie in 280 nachstellen:
-- zweck_pflicht fallen lassen, einfuegen (mit Kommentar, den
-- entnahme_begruendet weiter verlangt), die Bedingung wortgleich und not valid
-- wieder anlegen.
alter table public.bargeld_bewegung drop constraint bargeld_bewegung_zweck_pflicht;

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
values ('dddddddd-dddd-4ddd-8ddd-000000029006', 'entnahme', 1234,
        (select id from profil where name = 'anna'), 'Brot fuer Grillabend', '2024-03-23 19:00+01');

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_zweck_pflicht
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or zweck is not null)
    not valid;

-- ---------------------------------------------------------------------------
-- 7. Einkaeufe. erstellt_am ausdruecklich und gegen die Liefertage verdreht:
-- 03 (06.03.) ist als letzter erfasst, 01 und 04 liegen auf demselben Tag.
-- ---------------------------------------------------------------------------

insert into public.lieferant (id, name) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-000000029001', 'Getränke Huber Test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-000000029002', 'Brauerei Test');

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, erstellt_am)
values
  ('cccccccc-cccc-4ccc-8ccc-000000029001', 'bbbbbbbb-bbbb-4bbb-8bbb-000000029001',
   (select id from profil where name = 'anna'), '2024-03-10', 1000, '2024-03-10 20:00+01'),
  ('cccccccc-cccc-4ccc-8ccc-000000029002', 'bbbbbbbb-bbbb-4bbb-8bbb-000000029001',
   (select id from profil where name = 'anna'), '2024-03-11', 2500, '2024-03-11 09:00+01'),
  ('cccccccc-cccc-4ccc-8ccc-000000029003', 'bbbbbbbb-bbbb-4bbb-8bbb-000000029002',
   (select id from profil where name = 'anna'), '2024-03-06', 61240, '2024-03-12 10:00+01'),
  ('cccccccc-cccc-4ccc-8ccc-000000029004', 'bbbbbbbb-bbbb-4bbb-8bbb-000000029001',
   (select id from profil where name = 'anna'), '2024-03-10', 500, '2024-03-11 08:00+01');

-- 8. Der leere Zeitraum.
insert into aufruf values ('leer', '2024-01-01', '2024-01-07');

select pg_temp.rufe_offene();

-- ---------------------------------------------------------------------------
-- Zusicherungen 3: Zeitraum
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_von_null'), 'SK100',
  'Von leer: SK100');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_bis_null'), 'SK100',
  'Bis leer: SK100');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_verkehrt'), 'SK100',
  'Bis vor Von: SK100');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_minus_unendlich'), 'SK100',
  'Von = ''-infinity'': SK100');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_unendlich'), 'SK100',
  'Bis = ''infinity'': SK100 und nicht 22008 aus der Laengenrechnung');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'zeitraum_unendlich'),
  'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.',
  'mit dem Satz der Berichte, woertlich');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'zeitraum_verkehrt'),
  'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.',
  'mit dem Satz der Berichte, woertlich');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeitraum_367'), 'SK128',
  '367 Tage: SK128');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'zeitraum_367'),
  'Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.',
  'mit dem Satz, woertlich');

insert into tap (zeile) select ok(
  (select wert from befund where schluessel = 'zeitraum_366') is null
  and (select wert #>> '{abend_summen,anzahl}' from ergebnis where schluessel = 'zeitraum_366') = '9',
  '366 Tage (das Schaltjahr 2024) sind gueltig und tragen alle neun Abende des Jahres');

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from abend where schluessel = 'zeitraum_ein_tag'),
  '11',
  'ein einzelner Tag (Von = Bis) ist gueltig: der Freitag 08.03. traegt Abend 11');

insert into tap (zeile) select is(
  (select wert -> 'zeitraum' from ergebnis where schluessel = 'zeitraum_ein_tag'),
  '{"von": "2024-03-08", "bis": "2024-03-08"}'::jsonb,
  'zeitraum nennt die Tage, wie gerechnet');

-- ---------------------------------------------------------------------------
-- Zusicherungen 4: der Abendtag
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from abend where schluessel = 'w0226'),
  '00',
  'Woche 26.02.: nur der Abend ohne Bon, abgerechnet Sa 0:40 — nicht 13, dessen zeitraum_von hier liegt');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w0226' and kurz = '00'),
  '2024-03-01',
  'ohne Bon zaehlt abgeschlossen_am: Sa 0:40 gehoert zum Freitag');

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from abend where schluessel = 'w0304'),
  '13,11,12',
  'Woche 04.03.: drei Abende, nach Abendtag geordnet');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w0304' and kurz = '13'),
  '2024-03-04',
  'ein Abend mit zeitraum_von in der Vorwoche steht in der Woche seines Abendtags');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w0304' and kurz = '11'),
  '2024-03-08',
  'letzter Bon Fr 23:00, abgerechnet Sa 15:00: der Freitag');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w0304' and kurz = '12'),
  '2024-03-10',
  'letzter Bon Mo 11.03. 1:30: Abendtag So 10.03., in der Woche bis 10.03.');

insert into tap (zeile) select ok(
  (select wert -> 'abende' from ergebnis where schluessel = 'grenze_samstag') = '[]'::jsonb
  and (select z ->> 'abendtag' from abend where schluessel = 'w0304' and kurz = '11') = '2024-03-08',
  'ein Bon genau auf Sa 15:00 (zeitraum_bis von 11 = zeitraum_von von 12) gehoert zu 12: kein Abend am Samstag');

insert into tap (zeile) select is(
  (select string_agg(kurz || ' ' || (z ->> 'abendtag'), ',' order by nr)
     from abend where schluessel = 'w0401'),
  '60 2024-04-06',
  'ein Gegenbon ist der juengste Bon des Zeitraums und bestimmt den Abendtag: Sa 06.04.');

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from abend where schluessel = 'w0311'),
  '22,21',
  'Woche 11.03.: 12 fehlt; 22 und 21 am selben Tag, frueher abgerechnet zuerst');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w0311' and kurz = '22'),
  '2024-03-11',
  'letzter Bon Mo 6:00: der Montag selbst');

insert into tap (zeile) select is(
  (select z - 'abgeschlossen_am' from abend where schluessel = 'w0304' and kurz = '11'),
  jsonb_build_object(
    'id',             '88888888-8888-4888-8888-000000029011',
    'abendtag',       '2024-03-08',
    'anlass_art',     'probelauf',
    'anlass_notiz',   'Probelauf mit Testdaten',
    'gezaehlt_von',   (select anzeigename from profil where name = 'bernd'),
    'soll_cent',      41200,
    'ist_cent',       41200,
    'differenz_cent', 0,
    'uebergabe_cent', 36050,
    'korrigiert',     true),
  'ein Abend traegt alle Schluessel; gezaehlt_von ist der fremde Anzeigename, die Werte korrigiert');

insert into tap (zeile) select ok(
  (select (z ->> 'abgeschlossen_am')::timestamptz = '2024-03-09 15:00+01'
     from abend where schluessel = 'w0304' and kurz = '11'),
  'und abgeschlossen_am als Zeitpunkt');

insert into tap (zeile) select ok(
  (select z -> 'korrigiert' = 'false'::jsonb
          and z -> 'anlass_notiz' = 'null'::jsonb
          and z ->> 'anlass_art' = 'betrieb'
          and z ->> 'gezaehlt_von' = (select anzeigename from profil where name = 'anna')
     from abend where schluessel = 'w0304' and kurz = '13'),
  'ein unkorrigierter Abend: korrigiert false, anlass_notiz null');

insert into tap (zeile) select is(
  (select wert -> 'abend_summen' from ergebnis where schluessel = 'w0304'),
  '{"anzahl": 3, "soll_cent": 71200, "ist_cent": 71100, "differenz_cent": -100, "uebergabe_cent": 60950}'::jsonb,
  'abend_summen rechnet mit den korrigierten Werten');

-- ---------------------------------------------------------------------------
-- Zusicherungen 5: Geld
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert -> 'geld' from ergebnis where schluessel = 'w0318'),
  jsonb_build_object(
    'einlage_cent',           5000,
    'pauschale_cent',         0,
    'entnahme_cent',          44734,
    'entnahme_je_zweck',      jsonb_build_object('feier', 32000, 'baumaterial', 8000,
                                                 'einkauf', 2000, 'sonstiges', 1500),
    'ohne_zweck_cent',        1234,
    'trinkgeld_cent',         3500,
    'zwischenuebergabe_cent', 20000),
  'Woche 18.03.: vier Zwecke plus die alte Entnahme ergeben entnahme_cent; Zwischenuebergabe, Einlage und Trinkgeld getrennt');

insert into tap (zeile) select is(
  (select wert -> 'abende' from ergebnis where schluessel = 'w0318'), '[]'::jsonb,
  'die Entnahme vom Dienstag zaehlt zum Dienstag, ihr Abend aber nicht zu dieser Woche');

insert into tap (zeile) select ok(
  (select string_agg(kurz, ',' order by nr) from abend where schluessel = 'w0325') = '40'
  and (select wert #>> '{geld,entnahme_je_zweck,feier}' from ergebnis where schluessel = 'w0325') = '0',
  'Woche 25.03.: der Abend mit der Dienstags-Entnahme steht hier, ihr Geld nicht');

insert into tap (zeile) select is(
  (select wert #>> '{geld,zwischenuebergabe_cent}' from ergebnis where schluessel = 'w0311'), '7000',
  'die nachgetragene Uebergabe zaehlt zur Woche von uebergeben_am, nicht von gebucht_am');

insert into tap (zeile) select is(
  (select wert #>> '{geld,entnahme_cent}' from ergebnis where schluessel = 'w0311'), '0',
  'und nicht als Entnahme');

-- ---------------------------------------------------------------------------
-- Zusicherungen 6: Ende der Sommerzeit (Review Focus 1)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert #>> '{geld,einlage_cent}' from ergebnis where schluessel = 'w1021'), '1111',
  'Woche 21.10.: So 27.10. 23:30 zaehlt dazu, Mo 28.10. 0:10 nicht — die Woche hat 169 Stunden');

insert into tap (zeile) select is(
  (select wert #>> '{geld,einlage_cent}' from ergebnis where schluessel = 'w1028'), '2222',
  'Mo 28.10. 0:10 zaehlt zur Folgewoche');

insert into tap (zeile) select is(
  (select z ->> 'abendtag' from abend where schluessel = 'w1021' and kurz = '30'),
  '2024-10-26',
  'letzter Bon ''2024-10-27 02:30:00+01'' (die zweite 2:30): der Samstag');

-- ---------------------------------------------------------------------------
-- Zusicherungen 7: Einkaeufe
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from einkauf where schluessel = 'w0304'),
  '03,01,04',
  'Woche 04.03.: Lieferung 10.03. drin, 11.03. nicht; nach Liefertag, dann erstellt_am');

insert into tap (zeile) select is(
  (select z from einkauf where schluessel = 'w0304' and kurz = '03'),
  '{"id": "cccccccc-cccc-4ccc-8ccc-000000029003", "lieferdatum": "2024-03-06",
    "lieferant": "Brauerei Test", "summe_cent": 61240,
    "pfand_cent": null, "pfand_unvollstaendig": false, "leergut_cent": null,
    "bezahlt_cent": null, "bezahlt_aus": null}'::jsonb,
  'ein Einkauf traegt Liefertag, Lieferantennamen und Summe, seit 3.79 dazu Pfand, Leergut, Bezahlt und Bezahlt aus (die Fixture hat keine Positionen und kein Leergut: Bezahlt unbekannt)');

insert into tap (zeile) select is(
  (select wert -> 'einkaeufe_summe_cent' from ergebnis where schluessel = 'w0304'),
  '62740'::jsonb,
  'einkaeufe_summe_cent');

insert into tap (zeile) select is(
  (select wert -> 'geld' from ergebnis where schluessel = 'w0304'),
  '{"einlage_cent": 0, "pauschale_cent": 0, "entnahme_cent": 0,
    "entnahme_je_zweck": {"feier": 0, "baumaterial": 0, "einkauf": 0, "sonstiges": 0},
    "ohne_zweck_cent": 0, "trinkgeld_cent": 0, "zwischenuebergabe_cent": 0}'::jsonb,
  'die Einkaufssumme erscheint in keiner Geldsumme');

insert into tap (zeile) select is(
  (select string_agg(kurz, ',' order by nr) from einkauf where schluessel = 'w0311'),
  '02',
  'die Lieferung vom 11.03. steht in der Folgewoche');

-- ---------------------------------------------------------------------------
-- Zusicherungen 8: der leere Zeitraum, als ganze Antwort. Ein null statt 0
-- oder [] fiele hier auf; ein Vergleich nach ::bigint verdeckte es.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'leer'),
  '{"zeitraum": {"von": "2024-01-01", "bis": "2024-01-07"},
    "abende": [],
    "abend_summen": {"anzahl": 0, "soll_cent": 0, "ist_cent": 0, "differenz_cent": 0, "uebergabe_cent": 0},
    "geld": {"einlage_cent": 0, "pauschale_cent": 0, "entnahme_cent": 0,
             "entnahme_je_zweck": {"feier": 0, "baumaterial": 0, "einkauf": 0, "sonstiges": 0},
             "ohne_zweck_cent": 0, "trinkgeld_cent": 0, "zwischenuebergabe_cent": 0},
    "einkaeufe": [],
    "einkaeufe_summe_cent": 0,
    "einkaeufe_summen": {"anzahl": 0, "ware_cent": 0, "pfand_cent": 0, "pfand_unvollstaendig": 0,
                         "leergut_cent": 0, "leergut_fehlt": 0, "bezahlt_cent": 0,
                         "bezahlt_unbekannt": 0, "bezahlt_kasse_cent": 0,
                         "bezahlt_tresor_cent": 0, "ohne_bezahlt_aus": 0},
    "laufend_offen": false}'::jsonb,
  'leerer Zeitraum: abende und einkaeufe [], jede Summe 0, laufend_offen false');

-- ---------------------------------------------------------------------------
-- 9. laufend_offen, relativ zu now(). Der Hinweis steht in der Woche, in der
-- der laufende Abend nach dem Abrechnen erscheinen wird: bei seinem
-- voraussichtlichen Abendtag (juengster Bon ab Beginn, vor 6:00 zum Vortag;
-- ohne Bon der Abendtag von jetzt).
--
-- DER BON LIEGT NEUN TAGE ZURUECK, um 2:00 Uhr Berliner Zeit, damit sein
-- Abendtag sicher in einer frueheren Woche liegt (der Abend vom Samstag, der
-- am Montag noch nicht abgerechnet ist) und die 6-Uhr-Regel ihn auf den
-- Vortag schiebt, gleich zu welcher Uhrzeit die Datei laeuft. Die Tage stehen
-- in der Tabelle tag.
--
-- DER FALL "NICHTS NACH DEM ANKER" STEHT HINTER EINEM ZWEITEN ANKER (51,
-- bis now()) und nicht vor dem Bon am ersten: So haengt er an keinem Bon und
-- keinem Geld, das eine Handabnahme in dev hinterlassen haben koennte. Fuer
-- die Faelle am ersten Anker hat die Bereinigung vor Abschnitt 3 den Zeitraum
-- geleert.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'ohne_periode'), 'false'::jsonb,
  'ohne Abrechnung und Eroeffnung: laufend_offen false, trotz der Bons in dev');

create temporary table tag (name text primary key, wert date);
insert into tag values
  ('heute',    (now() at time zone 'Europe/Berlin')::date),
  ('bon',      (now() at time zone 'Europe/Berlin')::date - 10),
  ('jetzt',    ((now() at time zone 'Europe/Berlin') - interval '6 hours')::date);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, abgeschlossen_am,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000029050', (select id from profil where name = 'anna'),
        now() - interval '10 days 1 hour', now() - interval '10 days', now() - interval '10 days',
        0, 0, 0, 0, 0);

insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent, kassiert_am)
select '33333333-3333-4333-8333-000000029501',
        private.naechste_bonnummer(private.bon_jahr(k.kassiert_am)),
        private.bon_jahr(k.kassiert_am),
        (select id from profil where name = 'anna'),
        (select p.id from public.preisliste p order by p.id limit 1),
        500, k.kassiert_am
  from (select (((now() at time zone 'Europe/Berlin')::date - 9) + time '02:00')
                 at time zone 'Europe/Berlin' as kassiert_am) k;

-- Die Vorbedingung aller Faelle unten, benannt: Faellt einer von ihnen, sagt
-- diese Zeile, ob ein fremder Bon oder fremdes Geld der Grund ist.
insert into tap (zeile) select is(
  (select coalesce(string_agg(right(b.id::text, 12), ',' order by b.id), '-')
     from public.bon b where b.kassiert_am >= now() - interval '10 days 1 hour')
  || ' / Geld ' ||
  (select count(*) from public.bargeld_bewegung g where g.gebucht_am >= now() - interval '10 days 1 hour'),
  '000000029501 / Geld 0',
  'im laufenden Zeitraum liegen nur der Bon dieser Datei und kein Geld');

insert into aufruf
select 'bon_jener_tag',   t.wert,     t.wert     from tag t where t.name = 'bon'
union all
select 'bon_bis_dahin',   t.wert - 6, t.wert     from tag t where t.name = 'bon'
union all
select 'bon_davor',       t.wert - 7, t.wert - 1 from tag t where t.name = 'bon'
union all
select 'bon_danach',      t.wert + 1, (select wert from tag where name = 'heute')
  from tag t where t.name = 'bon'
union all
select 'bon_diese_woche', t.wert - 6, t.wert     from tag t where t.name = 'heute';

select pg_temp.rufe_offene();

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, abgeschlossen_am,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000029051', (select id from profil where name = 'anna'),
        now() - interval '10 days', now(), now(),
        500, 500, 0, 0, 500);

insert into aufruf
select 'abgerechnet_jener_tag', t.wert, t.wert from tag t where t.name = 'bon'
union all
select 'abgerechnet_jetzt',     t.wert, t.wert from tag t where t.name = 'jetzt'
union all
select 'vorher_heute',          t.wert, t.wert from tag t where t.name = 'heute';

select pg_temp.rufe_offene();

-- Nur Geld nach dem Anker, kein Bon: zaehlt ebenso (wie anzahl_bargeld in
-- kassenabschluss_periode, auf gebucht_am), und zwar beim Abendtag von jetzt.
-- gebucht_am = now() liegt nicht vor dem Anker now().
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, kommentar)
values ('dddddddd-dddd-4ddd-8ddd-000000029050', 'einlage', 1000,
        (select id from profil where name = 'anna'), now(), 'Wechselgeld');

insert into aufruf
select 'geld_jetzt',   t.wert,     t.wert     from tag t where t.name = 'jetzt'
union all
select 'geld_davor',   t.wert - 7, t.wert - 1 from tag t where t.name = 'jetzt'
union all
select 'geld_danach',  t.wert + 1, t.wert + 7 from tag t where t.name = 'jetzt'
union all
select 'geld_heute',   t.wert,     t.wert     from tag t where t.name = 'heute';

select pg_temp.rufe_offene();

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'bon_jener_tag'), 'true'::jsonb,
  'Bon im laufenden Zeitraum, Bis = sein Abendtag (2:00 Uhr, also der Vortag): laufend_offen true');

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'bon_bis_dahin'), 'true'::jsonb,
  'eine Woche, die mit seinem Abendtag endet: true');

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'bon_davor'), 'false'::jsonb,
  'die Woche vor seinem Abendtag: false');

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'bon_danach'), 'false'::jsonb,
  'ein Zeitraum ganz nach seinem Abendtag, bis heute: false');

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'bon_diese_woche'), 'false'::jsonb,
  'und die sieben Tage bis heute: false, der Hinweis gehoert in die Woche des Abends');

insert into tap (zeile) select ok(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'abgerechnet_jener_tag') = 'false'::jsonb
  and (select wert -> 'laufend_offen' from ergebnis where schluessel = 'abgerechnet_jetzt') = 'false'::jsonb,
  'ohne Bon und Geld nach dem Anker: false, am Abendtag des Bons wie an dem von jetzt');

insert into tap (zeile) select is(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'geld_jetzt'), 'true'::jsonb,
  'nur ein Geldeintrag nach dem Anker: true am Abendtag von jetzt (now() minus 6 h)');

insert into tap (zeile) select ok(
  (select wert -> 'laufend_offen' from ergebnis where schluessel = 'geld_davor') = 'false'::jsonb
  and (select wert -> 'laufend_offen' from ergebnis where schluessel = 'geld_danach') = 'false'::jsonb,
  'und false in der Woche davor und in der Woche danach');

insert into tap (zeile) select is(
  (select (wert #>> '{geld,einlage_cent}')::bigint from ergebnis where schluessel = 'geld_heute')
    - (select (wert #>> '{geld,einlage_cent}')::bigint from ergebnis where schluessel = 'vorher_heute'),
  1000::bigint,
  'Geld im laufenden Zeitraum zaehlt im Geld von heute: einlage_cent steigt um genau diese Einlage');

-- ---------------------------------------------------------------------------
-- 10. Verwalterin (oben) und Admin bekommen eine Antwort.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert #>> '{abend_summen,anzahl}' from ergebnis where schluessel = 'w0304'), '3',
  'eine Verwalterin bekommt eine Antwort');

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

insert into aufruf values ('admin', '2024-03-04', '2024-03-10');

select pg_temp.rufe_offene();

insert into tap (zeile) select is(
  (select wert #>> '{abend_summen,anzahl}' from ergebnis where schluessel = 'admin'), '3',
  'eine Admin bekommt dieselbe Antwort');

insert into tap (zeile) select is(
  (select count(*) from befund
    where schluessel not in ('guard_benutzer', 'guard_gesperrt', 'guard_ohne_profil',
                             'zeitraum_von_null', 'zeitraum_bis_null', 'zeitraum_verkehrt',
                             'zeitraum_minus_unendlich', 'zeitraum_unendlich',
                             'zeitraum_367')),
  0::bigint,
  'kein anderer Aufruf ist gescheitert');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
