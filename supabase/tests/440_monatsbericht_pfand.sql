-- ---------------------------------------------------------------------------
-- Monatsabrechnung mit Pfand, Leergut, Bezahlt und Bezahlt aus
-- (Spezifikation 3.80; 20261208110000_monatsbericht_pfand.sql).
--
-- Der Mai 2023: dev kann dort keine echte Zeile haben (Projekt ab 09.2026,
-- Einkaeufe hoechstens ein Jahr rueckwirkend). Einkaeufe und Bargeld stehen
-- direkt als postgres, mit erstellt_am bzw. gebucht_am IM jeweiligen Monat,
-- sonst feuerte Hinweis (b) und die Hinweiszahl stimmte nicht.
--
--   A ...4411  03.05.  Ware 2000 aus zwei Positionen (Pfand 300 und 0),
--                      Leergut 500, Kasse  -> Bezahlt 1800
--   B ...4412  10.05.  Ware 1000, Pfand 200 und eine Position ohne Angabe,
--                      Leergut 0, Tresor   -> Pfand unvollstaendig, Bezahlt NULL
--   C ...4413  20.05.  Ware 900, keine Pfandangabe, kein Leergut, ohne
--                      Bezahlt aus          -> alles unbekannt
--   D ...4414  31.05.  Ware 100, Pfand 0, Leergut 900, Tresor -> Bezahlt -800
--                      (der letzte Tag gehoert dazu)
--   G ...4417  01.06.  ausserhalb (der Erste des Folgemonats: v_bis_tag - 1)
--   H ...4418  30.04.  ausserhalb (der Vormonat)
--
-- Bargeld im Mai:
--   Entnahme Zweck Einkauf 1500 am 04.05.          zaehlt
--   Entnahme Zweck Feier 400 am 05.05.             zaehlt nicht (anderer Zweck)
--   Tresoruebergabe 1000 am 06.05.                 zaehlt nicht (uebergeben_am),
--                                                  aber in uebergabe_summe_cent
--   Entnahme Zweck Einkauf 300 am 01.06. 00:30     zaehlt nicht (Berliner Juni,
--                                                  in UTC noch der 31.05.)
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004411', 'zzz-test-M');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000004411', 'zzz-test-M-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004411', 20),
       ('22222222-2222-4222-8222-000000004412', 'zzz-test-M-Wasser', '0,7 l',
        '11111111-1111-4111-8111-000000004411', 12);

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004411', 'zzz-test-M-Getraenkehaus');

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent,
                                 bezahlt_aus, erstellt_am)
select v.id::uuid, '33333333-3333-4333-8333-000000004411',
       (select id from public.nutzer_profil
         where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
       v.tag::date, v.summe, v.leergut, v.aus, (v.tag || ' 12:00+02')::timestamptz
  from (values ('99999999-9999-4999-8999-000000004411', '2023-05-03', 2000,  500, 'kasse'),
               ('99999999-9999-4999-8999-000000004412', '2023-05-10', 1000,    0, 'tresor'),
               ('99999999-9999-4999-8999-000000004413', '2023-05-20',  900, null, null),
               ('99999999-9999-4999-8999-000000004414', '2023-05-31',  100,  900, 'tresor'),
               ('99999999-9999-4999-8999-000000004417', '2023-06-01', 7000,    0, 'kasse'),
               ('99999999-9999-4999-8999-000000004418', '2023-04-30', 8000,    0, 'kasse'))
       as v(id, tag, summe, leergut, aus);

insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent, pfand_cent)
values ('99999999-9999-4999-8999-000000004411', '22222222-2222-4222-8222-000000004411', 1, 20, 1200, 300),
       ('99999999-9999-4999-8999-000000004411', '22222222-2222-4222-8222-000000004412', 1, 12,  800,   0),
       ('99999999-9999-4999-8999-000000004412', '22222222-2222-4222-8222-000000004411', 1, 20,  600, 200),
       ('99999999-9999-4999-8999-000000004412', '22222222-2222-4222-8222-000000004412', 1, 12,  400, null),
       ('99999999-9999-4999-8999-000000004413', '22222222-2222-4222-8222-000000004411', 1, 20,  900, null),
       ('99999999-9999-4999-8999-000000004414', '22222222-2222-4222-8222-000000004411', 1, 20,  100,   0),
       ('99999999-9999-4999-8999-000000004417', '22222222-2222-4222-8222-000000004411', 1, 20, 7000,   0),
       ('99999999-9999-4999-8999-000000004418', '22222222-2222-4222-8222-000000004411', 1, 20, 8000,   0);

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, zweck,
                                     gebucht_am, uebergeben_am, nachtraeglich)
values ('dddddddd-dddd-4ddd-8ddd-000000004411', 'entnahme', 1500,
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        'Getraenke bar', 'einkauf', '2023-05-04 10:00+02', null, false),
       ('dddddddd-dddd-4ddd-8ddd-000000004412', 'entnahme', 400,
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        'Geburtstag', 'feier', '2023-05-05 10:00+02', null, false),
       ('dddddddd-dddd-4ddd-8ddd-000000004413', 'entnahme', 1000,
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        'Abendkasse', null, '2023-05-06 21:05+02', '2023-05-06 21:00+02', false),
       ('dddddddd-dddd-4ddd-8ddd-000000004414', 'entnahme', 300,
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        'Getraenke bar', 'einkauf', '2023-06-01 00:30+02', null, false);

-- Eine gespeicherte Fassung 4 des April, direkt eingefuegt: Sie bleibt, wie
-- sie ist, und der Idempotenzweg liefert sie unveraendert (F-64).
insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
values ('99999999-9999-4999-8999-000000004440', '2023-04', 1,
        (select id from public.nutzer_profil
          where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
        jsonb_build_object('schema_version', 4, 'monat', '2023-04',
          'wareneingaenge', jsonb_build_array(jsonb_build_object(
            'wareneingang_id', '99999999-9999-4999-8999-000000004418',
            'lieferant_bezeichnung', 'zzz-test-M-Getraenkehaus',
            'lieferdatum', '2023-04-30', 'summe_cent', 8000))));

-- ---------------------------------------------------------------------------
-- Den Mai als Verwalterin erzeugen, dazu die Wochenuebersicht ueber dieselben
-- Tage und den Idempotenzweg der Fassung 4.
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $erzeugen$
begin
  set local role authenticated;
  insert into ergebnis values ('mai', public.monatsabschluss_buchen(
    '99999999-9999-4999-8999-000000004441'::uuid, '2023-05'));
  insert into ergebnis values ('woche', public.wochenuebersicht('2023-05-01', '2023-05-31'));
  insert into ergebnis values ('april_wieder', public.monatsabschluss_buchen(
    '99999999-9999-4999-8999-000000004440'::uuid, '2023-04'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('erzeugen', sqlstate || ' ' || sqlerrm);
end;
$erzeugen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'erzeugen'), null,
  'Monatsabrechnung, Wochenuebersicht und Wiederholung laufen als Verwalterin ohne Fehler');

insert into tap (zeile) select is(
  (select (wert ->> 'schema_version')::integer from ergebnis where schluessel = 'mai'), 5,
  'der neue Bericht traegt schema_version 5');

insert into tap (zeile) select is(
  (select bericht_daten from public.monatsabschluss where id = '99999999-9999-4999-8999-000000004441'),
  (select wert - 'bereits_gebucht' from ergebnis where schluessel = 'mai'),
  'gespeichert ist genau, was die Antwort ohne bereits_gebucht traegt');

-- ---------------------------------------------------------------------------
-- wareneingaenge
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select array_agg(x ->> 'wareneingang_id' order by o)
     from ergebnis e, jsonb_array_elements(e.wert -> 'wareneingaenge') with ordinality as t(x, o)
    where e.schluessel = 'mai'),
  array['99999999-9999-4999-8999-000000004411', '99999999-9999-4999-8999-000000004412',
        '99999999-9999-4999-8999-000000004413', '99999999-9999-4999-8999-000000004414'],
  'genau die vier Einkaeufe des Mai nach Liefertag: der 31. gehoert dazu, der 1. Juni und der 30. April nicht');

insert into tap (zeile) select is(
  (select x
     from ergebnis e, jsonb_array_elements(e.wert -> 'wareneingaenge') as t(x)
    where e.schluessel = 'mai' and x ->> 'wareneingang_id' = '99999999-9999-4999-8999-000000004411'),
  jsonb_build_object(
    'wareneingang_id', '99999999-9999-4999-8999-000000004411',
    'lieferant_bezeichnung', 'zzz-test-M-Getraenkehaus', 'lieferdatum', '2023-05-03',
    'summe_cent', 2000, 'pfand_cent', 300, 'pfand_unvollstaendig', false,
    'leergut_cent', 500, 'bezahlt_cent', 1800, 'bezahlt_aus', 'kasse'),
  'ein Einkauf traegt die vier Schluessel bis Fassung 4 und die fuenf neuen; Ware aus zwei Positionen nicht verdoppelt');

insert into tap (zeile) select is(
  (select x
     from ergebnis e, jsonb_array_elements(e.wert -> 'wareneingaenge') as t(x)
    where e.schluessel = 'mai' and x ->> 'wareneingang_id' = '99999999-9999-4999-8999-000000004413'),
  jsonb_build_object(
    'wareneingang_id', '99999999-9999-4999-8999-000000004413',
    'lieferant_bezeichnung', 'zzz-test-M-Getraenkehaus', 'lieferdatum', '2023-05-20',
    'summe_cent', 900, 'pfand_cent', null, 'pfand_unvollstaendig', true,
    'leergut_cent', null, 'bezahlt_cent', null, 'bezahlt_aus', null),
  'ein alter Einkauf traegt jeden Schluessel mit null statt einer erfundenen 0');

insert into tap (zeile) select is(
  (select (x ->> 'bezahlt_cent')::integer
     from ergebnis e, jsonb_array_elements(e.wert -> 'wareneingaenge') as t(x)
    where e.schluessel = 'mai' and x ->> 'wareneingang_id' = '99999999-9999-4999-8999-000000004414'),
  -800,
  'mehr Leergut als Ware und Pfand ergibt ein negatives Bezahlt');

-- Dieselbe Rechnung wie die Woche: je Einkauf dieselben Werte.
insert into tap (zeile) select is(
  (select count(*)
     from ergebnis m, jsonb_array_elements(m.wert -> 'wareneingaenge') as tm(x),
          ergebnis w, jsonb_array_elements(w.wert -> 'einkaeufe') as tw(y)
    where m.schluessel = 'mai' and w.schluessel = 'woche'
      and x ->> 'wareneingang_id' = y ->> 'id'
      and x ->> 'lieferant_bezeichnung' = y ->> 'lieferant'
      and x -> 'summe_cent' = y -> 'summe_cent'
      and x -> 'pfand_cent' = y -> 'pfand_cent'
      and x -> 'pfand_unvollstaendig' = y -> 'pfand_unvollstaendig'
      and x -> 'leergut_cent' = y -> 'leergut_cent'
      and x -> 'bezahlt_cent' = y -> 'bezahlt_cent'
      and x -> 'bezahlt_aus' = y -> 'bezahlt_aus'),
  4::bigint,
  'Monat und Wochenuebersicht ueber dieselben Tage nennen fuer alle vier Einkaeufe dieselben Werte');

-- ---------------------------------------------------------------------------
-- einkaeufe_summen und entnahmen_einkauf_cent
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert -> 'einkaeufe_summen' from ergebnis where schluessel = 'mai'),
  jsonb_build_object(
    'anzahl', 4, 'ware_cent', 4000,
    'pfand_cent', null, 'pfand_unvollstaendig', 2,
    'leergut_cent', null, 'leergut_fehlt', 1,
    'bezahlt_cent', null, 'bezahlt_unbekannt', 2,
    'bezahlt_kasse_cent', 1800, 'bezahlt_tresor_cent', null,
    'ohne_bezahlt_aus', 1),
  'die Summen des Mai: jede Summe mit einer Luecke ist null, der Kassenanteil (nur A) ist bekannt');

insert into tap (zeile) select is(
  (select wert -> 'einkaeufe_summen' from ergebnis where schluessel = 'mai'),
  (select wert -> 'einkaeufe_summen' from ergebnis where schluessel = 'woche'),
  'einkaeufe_summen des Monats gleicht der Wochenuebersicht ueber dieselben Tage: eine Regel, ein Ort');

insert into tap (zeile) select is(
  (select (wert ->> 'entnahmen_einkauf_cent')::integer from ergebnis where schluessel = 'mai'),
  1500,
  'entnahmen_einkauf_cent zaehlt nur die Entnahme mit Zweck Einkauf im Berliner Mai: nicht Feier, nicht die Tresoruebergabe, nicht den 01.06. 00:30');

insert into tap (zeile) select is(
  (select (wert ->> 'entnahmen_einkauf_cent')::integer from ergebnis where schluessel = 'mai'),
  (select (wert -> 'geld' -> 'entnahme_je_zweck' ->> 'einkauf')::integer from ergebnis where schluessel = 'woche'),
  'und nennt dieselbe Zahl wie geld.entnahme_je_zweck.einkauf der Wochenuebersicht');

-- ---------------------------------------------------------------------------
-- Was unveraendert bleibt
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select array[(wert ->> 'uebergabe_zwischen_cent')::integer, (wert ->> 'uebergabe_summe_cent')::integer]
     from ergebnis where schluessel = 'mai'),
  array[1000, 1000],
  '„Insgesamt in den Tresor“ bleibt, was in den Tresor ging: aus dem Tresor Bezahltes wird weder abgezogen noch eingerechnet');

insert into tap (zeile) select is(
  (select jsonb_array_length(wert -> 'hinweise') from ergebnis where schluessel = 'mai'),
  0,
  'kein neuer gespeicherter Hinweis: Luecken und Abweichung bildet die Anzeige aus den Zaehlern');

insert into tap (zeile) select is(
  (select (wert ->> 'schema_version')::integer from ergebnis where schluessel = 'april_wieder'),
  4,
  'die Wiederholung einer gespeicherten Fassung 4 liefert sie unveraendert, ohne die neuen Schluessel');
insert into tap (zeile) select ok(
  (select not (wert ? 'einkaeufe_summen') and not (wert ? 'entnahmen_einkauf_cent')
          and not ((wert -> 'wareneingaenge' -> 0) ? 'pfand_cent')
     from ergebnis where schluessel = 'april_wieder'),
  'und erfindet fuer sie keine Werte');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
