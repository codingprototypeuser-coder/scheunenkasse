-- ---------------------------------------------------------------------------
-- Einkaeufe mit Pfand, Leergut und Bezahlt (Spezifikation 3.79;
-- 20261208100200_einkauf_betraege.sql).
--
-- Die Einkaeufe stehen direkt als postgres im Maerz 2020, einem Monat ohne
-- andere Daten: So sind Summen ueber einen Zeitraum exakt pruefbar, und auch
-- Faelle, die wareneingang_buchen heute nicht mehr anlegt (alt, ohne Angabe),
-- lassen sich bauen.
--
--   A ...4311  02.03.  Ware 2000 aus ZWEI Positionen (Pfand 300 und 0),
--                      Leergut 500, Kasse   -> Bezahlt 1800
--   D ...4314  03.03.  Ware 100, Pfand 0, Leergut 900, Tresor -> Bezahlt -800
--   F ...4316  04.03.  Ware 500, Pfand 0, Leergut 0, Kasse    -> Bezahlt 500
--   B ...4312  10.03.  Ware 1000, Pfand 200 und eine Position ohne Angabe,
--                      Leergut 0, Tresor   -> Pfand unvollstaendig, Bezahlt NULL
--   C ...4313  11.03.  Ware 900, keine Pfandangabe, kein Leergut, ohne
--                      Bezahlt aus (vor 3.79)  -> alles unbekannt
--   E ...4315  12.03.  Ware 3000, Pfand 600, Leergut fehlt, Kasse
--                      -> Bezahlt NULL, der Kassenanteil damit unbekannt
--   G ...4317  01.04.  ausserhalb des Maerz
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table ergebnis (schluessel text primary key, wert jsonb);
create temporary table befund (schluessel text primary key, code text);
grant insert, select on ergebnis to authenticated;
grant insert, select on befund   to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004311', 'zzz-test-E');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ('22222222-2222-4222-8222-000000004311', 'zzz-test-E-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004311', 20),
       ('22222222-2222-4222-8222-000000004312', 'zzz-test-E-Wasser', '0,7 l',
        '11111111-1111-4111-8111-000000004311', 12);

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004311', 'zzz-test-E-Getraenkehaus');

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent, bezahlt_aus)
select v.id::uuid, '33333333-3333-4333-8333-000000004311',
       (select id from public.nutzer_profil
         where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
       v.tag::date, v.summe, v.leergut, v.aus
  from (values ('99999999-9999-4999-8999-000000004311', '2020-03-02', 2000,  500, 'kasse'),
               ('99999999-9999-4999-8999-000000004314', '2020-03-03',  100,  900, 'tresor'),
               ('99999999-9999-4999-8999-000000004316', '2020-03-04',  500,    0, 'kasse'),
               ('99999999-9999-4999-8999-000000004312', '2020-03-10', 1000,    0, 'tresor'),
               ('99999999-9999-4999-8999-000000004313', '2020-03-11',  900, null, null),
               ('99999999-9999-4999-8999-000000004315', '2020-03-12', 3000, null, 'kasse'),
               ('99999999-9999-4999-8999-000000004317', '2020-04-01', 7000,    0, 'kasse'))
       as v(id, tag, summe, leergut, aus);

insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent, pfand_cent)
values ('99999999-9999-4999-8999-000000004311', '22222222-2222-4222-8222-000000004311', 1, 20, 1200, 300),
       ('99999999-9999-4999-8999-000000004311', '22222222-2222-4222-8222-000000004312', 1, 12,  800,   0),
       ('99999999-9999-4999-8999-000000004314', '22222222-2222-4222-8222-000000004311', 1, 20,  100,   0),
       ('99999999-9999-4999-8999-000000004316', '22222222-2222-4222-8222-000000004311', 1, 20,  500,   0),
       ('99999999-9999-4999-8999-000000004312', '22222222-2222-4222-8222-000000004311', 1, 20,  600, 200),
       ('99999999-9999-4999-8999-000000004312', '22222222-2222-4222-8222-000000004312', 1, 12,  400, null),
       ('99999999-9999-4999-8999-000000004313', '22222222-2222-4222-8222-000000004311', 1, 20,  900, null),
       ('99999999-9999-4999-8999-000000004315', '22222222-2222-4222-8222-000000004311', 1, 20, 3000, 600),
       ('99999999-9999-4999-8999-000000004317', '22222222-2222-4222-8222-000000004311', 1, 20, 7000,   0);

-- ---------------------------------------------------------------------------
-- Form und Rechte der beiden Helfer
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'einkauf_zeilen', array['date', 'date'],
  'private.einkauf_zeilen(date, date) gibt es');
insert into tap (zeile) select has_function('private', 'einkauf_summen', array['date', 'date'],
  'private.einkauf_summen(date, date) gibt es');
insert into tap (zeile) select ok(
  (select bool_and(not p.prosecdef and p.proconfig @> array['search_path=""'])
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('einkauf_zeilen', 'einkauf_summen')),
  'beide sind security invoker mit leerem search_path');
insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.einkauf_zeilen(date,date)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.einkauf_zeilen(date,date)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.einkauf_summen(date,date)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.einkauf_summen(date,date)', 'EXECUTE'),
  'weder authenticated noch anon duerfen sie aufrufen: Sie pruefen keine Rolle');

-- ---------------------------------------------------------------------------
-- private.einkauf_zeilen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select array_agg(z.wareneingang_id::text order by z.lieferdatum, z.erstellt_am, z.wareneingang_id)
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z),
  array['99999999-9999-4999-8999-000000004311', '99999999-9999-4999-8999-000000004314',
        '99999999-9999-4999-8999-000000004316', '99999999-9999-4999-8999-000000004312',
        '99999999-9999-4999-8999-000000004313', '99999999-9999-4999-8999-000000004315'],
  'genau die sechs Einkaeufe mit Liefertag im Maerz, der vom 1. April nicht');

insert into tap (zeile) select is(
  (select row(z.ware_cent, z.pfand_cent, z.pfand_unvollstaendig, z.leergut_cent, z.bezahlt_cent, z.bezahlt_aus)::text
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
    where z.wareneingang_id = '99999999-9999-4999-8999-000000004311'),
  row(2000, 300, false, 500, 1800, 'kasse')::text,
  'A: Ware 2000 aus zwei Positionen, nicht verdoppelt; Bezahlt = 2000 + 300 - 500');
insert into tap (zeile) select is(
  (select row(z.ware_cent, z.pfand_cent, z.pfand_unvollstaendig, z.leergut_cent, z.bezahlt_cent, z.bezahlt_aus)::text
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
    where z.wareneingang_id = '99999999-9999-4999-8999-000000004314'),
  row(100, 0, false, 900, -800, 'tresor')::text,
  'D: mehr Leergut als Ware und Pfand ergibt ein negatives Bezahlt');
insert into tap (zeile) select is(
  (select row(z.ware_cent, z.pfand_cent, z.pfand_unvollstaendig, z.leergut_cent, z.bezahlt_cent, z.bezahlt_aus)::text
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
    where z.wareneingang_id = '99999999-9999-4999-8999-000000004312'),
  row(1000, 200, true, 0, null::integer, 'tresor')::text,
  'B: eine Position ohne Pfandangabe macht das Pfand unvollstaendig und Bezahlt unbekannt');
insert into tap (zeile) select is(
  (select row(z.ware_cent, z.pfand_cent, z.pfand_unvollstaendig, z.leergut_cent, z.bezahlt_cent, z.bezahlt_aus)::text
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
    where z.wareneingang_id = '99999999-9999-4999-8999-000000004313'),
  row(900, null::integer, true, null::integer, null::integer, null::text)::text,
  'C: ein Einkauf von vor 3.31/3.79 bleibt unbekannt, nirgends eine erfundene 0');
insert into tap (zeile) select is(
  (select row(z.ware_cent, z.pfand_cent, z.pfand_unvollstaendig, z.leergut_cent, z.bezahlt_cent, z.bezahlt_aus)::text
     from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
    where z.wareneingang_id = '99999999-9999-4999-8999-000000004315'),
  row(3000, 600, false, null::integer, null::integer, 'kasse')::text,
  'E: fehlt das Leergut, ist Bezahlt unbekannt, auch wenn das Pfand vollstaendig ist');

-- ---------------------------------------------------------------------------
-- private.einkauf_summen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.einkauf_summen('2020-03-02', '2020-03-04'),
  jsonb_build_object(
    'anzahl', 3, 'ware_cent', 2600,
    'pfand_cent', 300, 'pfand_unvollstaendig', 0,
    'leergut_cent', 1400, 'leergut_fehlt', 0,
    'bezahlt_cent', 1500, 'bezahlt_unbekannt', 0,
    'bezahlt_kasse_cent', 2300, 'bezahlt_tresor_cent', -800,
    'ohne_bezahlt_aus', 0),
  'A, D, F vollstaendig: Bezahlt 1500, davon Kasse 2300 und Tresor -800');

insert into tap (zeile) select is(
  private.einkauf_summen('2020-03-01', '2020-03-31'),
  jsonb_build_object(
    'anzahl', 6, 'ware_cent', 7500,
    'pfand_cent', null, 'pfand_unvollstaendig', 2,
    'leergut_cent', null, 'leergut_fehlt', 2,
    'bezahlt_cent', null, 'bezahlt_unbekannt', 3,
    'bezahlt_kasse_cent', null, 'bezahlt_tresor_cent', null,
    'ohne_bezahlt_aus', 1),
  'der ganze Maerz: Ware ist bekannt, jede Summe mit einer Luecke ist null statt einer stillen Teilsumme');

insert into tap (zeile) select is(
  private.einkauf_summen('2020-03-12', '2020-03-12') ->> 'bezahlt_tresor_cent', '0',
  'ein Zeitraum ohne Tresor-Einkauf hat einen Tresoranteil von 0, nicht null');

insert into tap (zeile) select is(
  private.einkauf_summen('2020-02-01', '2020-02-29'),
  jsonb_build_object(
    'anzahl', 0, 'ware_cent', 0,
    'pfand_cent', 0, 'pfand_unvollstaendig', 0,
    'leergut_cent', 0, 'leergut_fehlt', 0,
    'bezahlt_cent', 0, 'bezahlt_unbekannt', 0,
    'bezahlt_kasse_cent', 0, 'bezahlt_tresor_cent', 0,
    'ohne_bezahlt_aus', 0),
  'ein Zeitraum ohne Einkauf: lauter 0, nichts unbekannt');

-- ---------------------------------------------------------------------------
-- Dieselbe Regel wie einkauf_beleg und die Wochenuebersicht (als Verwalterin)
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $lesen$
declare r record;
begin
  set local role authenticated;
  for r in select unnest(array['99999999-9999-4999-8999-000000004311', '99999999-9999-4999-8999-000000004312',
                               '99999999-9999-4999-8999-000000004313', '99999999-9999-4999-8999-000000004314',
                               '99999999-9999-4999-8999-000000004315', '99999999-9999-4999-8999-000000004316']) as id
  loop
    insert into ergebnis values ('beleg_' || r.id, public.einkauf_beleg(r.id::uuid));
  end loop;
  insert into ergebnis values ('woche', public.wochenuebersicht('2020-03-01', '2020-03-31'));
  reset role;
exception when others then
  reset role;
  insert into befund values ('lesen', sqlstate || ' ' || sqlerrm);
end;
$lesen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'lesen'), null,
  'einkauf_beleg und wochenuebersicht lesen als Verwalterin ohne Fehler');

insert into tap (zeile) select is(
  (select count(*) from private.einkauf_zeilen('2020-03-01', '2020-03-31') z
     join ergebnis e on e.schluessel = 'beleg_' || z.wareneingang_id
    where z.pfand_cent is not distinct from (e.wert ->> 'pfand_cent')::integer
      and z.pfand_unvollstaendig = (e.wert ->> 'pfand_unvollstaendig')::boolean
      and z.leergut_cent is not distinct from (e.wert ->> 'leergut_cent')::integer
      and z.ware_cent = (e.wert ->> 'ware_cent')::integer
      and z.bezahlt_aus is not distinct from (e.wert ->> 'bezahlt_aus')),
  6::bigint,
  'einkauf_zeilen und einkauf_beleg nennen fuer alle sechs Einkaeufe dasselbe Pfand, Leergut und Bezahlt aus');

insert into tap (zeile) select is(
  (select array_agg(x ->> 'id' order by o)
     from ergebnis e, jsonb_array_elements(e.wert -> 'einkaeufe') with ordinality as t(x, o)
    where e.schluessel = 'woche'),
  array['99999999-9999-4999-8999-000000004311', '99999999-9999-4999-8999-000000004314',
        '99999999-9999-4999-8999-000000004316', '99999999-9999-4999-8999-000000004312',
        '99999999-9999-4999-8999-000000004313', '99999999-9999-4999-8999-000000004315'],
  'die Wochenuebersicht listet dieselben Einkaeufe, aeltester Liefertag zuerst');

insert into tap (zeile) select is(
  (select x - 'lieferdatum'
     from ergebnis e, jsonb_array_elements(e.wert -> 'einkaeufe') as t(x)
    where e.schluessel = 'woche' and x ->> 'id' = '99999999-9999-4999-8999-000000004311'),
  jsonb_build_object(
    'id', '99999999-9999-4999-8999-000000004311', 'lieferant', 'zzz-test-E-Getraenkehaus',
    'summe_cent', 2000, 'pfand_cent', 300, 'pfand_unvollstaendig', false,
    'leergut_cent', 500, 'bezahlt_cent', 1800, 'bezahlt_aus', 'kasse'),
  'ein Einkauf der Wochenuebersicht traegt die alten Schluessel und Pfand, Leergut, Bezahlt, Bezahlt aus');

insert into tap (zeile) select is(
  (select x - 'lieferdatum'
     from ergebnis e, jsonb_array_elements(e.wert -> 'einkaeufe') as t(x)
    where e.schluessel = 'woche' and x ->> 'id' = '99999999-9999-4999-8999-000000004313'),
  jsonb_build_object(
    'id', '99999999-9999-4999-8999-000000004313', 'lieferant', 'zzz-test-E-Getraenkehaus',
    'summe_cent', 900, 'pfand_cent', null, 'pfand_unvollstaendig', true,
    'leergut_cent', null, 'bezahlt_cent', null, 'bezahlt_aus', null),
  'ein alter Einkauf traegt jeden Schluessel, mit null statt einer erfundenen 0');

insert into tap (zeile) select is(
  (select wert -> 'einkaeufe_summen' from ergebnis where schluessel = 'woche'),
  private.einkauf_summen('2020-03-01', '2020-03-31'),
  'einkaeufe_summen ist genau private.einkauf_summen: eine Regel, ein Ort');

insert into tap (zeile) select is(
  (select (wert ->> 'einkaeufe_summe_cent')::integer from ergebnis where schluessel = 'woche'),
  7500,
  'einkaeufe_summe_cent bleibt der Warenwert, wie eine aeltere Seite ihn liest');

insert into tap (zeile) select ok(
  (select wert -> 'geld' -> 'entnahme_je_zweck' ? 'einkauf' from ergebnis where schluessel = 'woche'),
  'die gebuchten Entnahmen mit Zweck Einkauf stehen weiter unter geld.entnahme_je_zweck');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
