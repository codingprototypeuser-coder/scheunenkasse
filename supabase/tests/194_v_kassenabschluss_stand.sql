-- ---------------------------------------------------------------------------
-- public.v_kassenabschluss_stand — der korrigierte Stand eines
-- Kassenabschlusses (F-53, Etappe 8).
--
-- DIE DATEI LEERT DIE KASSENTABELLEN in ihrer eigenen Transaktion. Der
-- Unveraenderlichkeitstrigger laesst kein Aufraeumen hinterher zu, und in dev
-- liegen seit dem 09.09.2026 Handabnahme-Daten; ohne Leeren haenge jedes
-- Ergebnis daran, was jemand von Hand gebucht hat.
--
-- DER TRIGGER WIRD DAFUER ABGESCHALTET und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger
-- kassenabschluss_ist_stimmt und kassenabschluss_zaehlung_ist_stimmt ab, und
-- die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_view('public', 'v_kassenabschluss_stand',
  'public.v_kassenabschluss_stand existiert');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_kassenabschluss_stand'),
  'sie laeuft mit security_invoker — sonst umginge sie RLS still');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'authenticated', array['SELECT'],
  'authenticated darf lesen — eine Sicht erbt keine Rechte');

insert into tap (zeile) select table_privs_are('public', 'v_kassenabschluss_stand',
  'anon', array[]::text[], 'anon darf nicht lesen');

-- ---------------------------------------------------------------------------
-- Ein Abschluss ohne Korrektur: der Stand IST der Ursprung.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        10000, 9500, 2000, 2000, 7500);

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, ist_korrigiert_cent, uebergabe_korrigiert_cent,
           differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (10000, 9500, 7500, -500, false)$$,
  'ohne Korrektur traegt der Stand die Ursprungswerte und korrigiert ist falsch');

insert into tap (zeile) select is(
  (select differenz_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), -500,
  'die Ursprungsdifferenz rechnet die Sicht und nicht der Browser');

-- ---------------------------------------------------------------------------
-- Zwei Korrekturen am selben Feld: die JUENGSTE gilt.
--
-- Die AELTERE Korrektur (Erste Fassung, -20 Minuten) traegt hier absichtlich
-- die GROESSERE Kennung (...0002), die JUENGERE (Zweite Fassung, -10 Minuten)
-- die kleinere (...0001). Sortierte die Sicht nur nach id desc statt nach
-- erstellt_am desc, id desc, waehlte sie die Kennung ...0002 und damit den
-- Wert 9900 — die Zusicherung unten erwartet aber 9800 und faellt in diesem
-- Fall rot. Ohne diesen Dreh faellt id-Reihenfolge und Zeitreihenfolge
-- zusammen, und die Zusicherung haette den behaupteten Sortierschluessel nie
-- gesehen.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000002',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9900, 'Erste Fassung, Zahlendreher im Soll.',
        now() - interval '20 minutes'),
       ('99999999-9999-4999-8999-000000000001',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'soll_cent', 9800, 'Zweite Fassung, die erste war auch falsch.',
        now() - interval '10 minutes');

insert into tap (zeile) select results_eq(
  $$select soll_korrigiert_cent, differenz_korrigiert_cent, korrigiert
      from public.v_kassenabschluss_stand
     where id = '88888888-8888-4888-8888-000000000194'$$,
  $$values (9800, -300, true)$$,
  'zwei Korrekturen am selben Feld: die juengste gilt, und die Differenz folgt ihr');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'die Sicht liefert je Abschluss GENAU EINE Zeile, nicht eine je Korrektur');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9500,
  'ein nicht korrigiertes Feld behaelt seinen Ursprungswert');

-- ---------------------------------------------------------------------------
-- Gleicher Zeitstempel: die Sicht muss trotzdem EINE Antwort geben.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000000003',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9600, 'Gleichstand A, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02'),
       ('99999999-9999-4999-8999-000000000004',
        '88888888-8888-4888-8888-000000000194',
        (select id from profil where name = 'anna'),
        'ist_cent', 9700, 'Gleichstand B, Stueckelung nachgezaehlt.',
        '2026-09-11 20:00:00+02');

insert into tap (zeile) select is(
  (select count(*)::integer from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 1,
  'auch bei gleichem Zeitstempel bleibt es EINE Zeile — id desc entscheidet');

insert into tap (zeile) select is(
  (select ist_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'), 9700,
  'und zwar deterministisch die hoehere Kennung');

-- ---------------------------------------------------------------------------
-- Die Uebergabeformel darf im korrigierten Stand verletzt sein (F-53).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select isnt(
  (select ist_korrigiert_cent - wechselgeld_rest_cent
     from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = '88888888-8888-4888-8888-000000000194'),
  'ein korrigiertes Ist ohne passende Uebergabe laeuft auseinander — gezeigt, nicht verhindert');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
