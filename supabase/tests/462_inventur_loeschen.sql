-- ---------------------------------------------------------------------------
-- Inventur loeschen (Spez 3.89, Migration
-- 20261220100200_loeschen_inventur.sql).
--
-- Geprueft werden die beiden oeffentlichen RPCs public.loeschen_vorschau und
-- public.eintrag_loeschen mit der Art 'inventur':
--   - die Uebersicht: Getraenke mit Abweichung, Bestand heute und danach,
--     unter null, Getraenke ohne Aenderung, Monate,
--   - die Schranke: eine spaetere Inventurzeile (neu_gezaehlt) und eine
--     spaetere Korrektur (berichtigt) sperren, ein Getraenk ohne Abweichung,
--     Bruch danach und die drei Sammelkorrekturen sperren nicht,
--   - stand: Bruch dazwischen loescht trotzdem, eine neue Sperre ergibt
--     SK161, ein Kippen unter null SK162,
--   - das Loeschen selbst: Bewegungen, Zeilen und Kopf weg, Zaehler zurueck,
--     v_bestand_kontrolle ohne Abweichung,
--   - eine Inventur ganz ohne Abweichung (Review Focus 2),
--   - das erneute Buchen der Kennung (SK164) als angemeldete Verwalterin.
--
-- Alle Getraenke gehoeren dieser Datei. Andere Zeilen in dev aendern keine
-- Zusicherung: Die Schranke fragt nur nach den Getraenken der Inventur, und
-- jede Zusicherung auf loeschprotokoll und v_bestand_kontrolle nennt die
-- eigenen Kennungen.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Ruft als p_name (authenticated) und haelt SQLSTATE und Antwort fest, statt
-- die Datei abzubrechen.
create temporary table befund (schluessel text primary key, wert text, antwort text);

create or replace function pg_temp.rufe_als(p_name text, p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare v_sub text; v_code text; v_antwort text;
begin
  select auth_id::text into v_sub from profil where name = p_name;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute 'select (' || p_aufruf || ')::text' into v_antwort;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  execute 'reset role';
  insert into befund values (p_schluessel, v_code, v_antwort);
end
$f$;

create or replace function pg_temp.wert(p_schluessel text)
returns text language sql as $f$
  select wert from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.j(p_schluessel text)
returns jsonb language sql as $f$
  select antwort::jsonb from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.antwort(p_schluessel text)
returns text language sql as $f$
  select antwort from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.pid(p_name text)
returns uuid language sql as $f$
  select id from profil where name = p_name
$f$;

create or replace function pg_temp.satz_als(p_name text, p_aufruf text)
returns text language plpgsql as $f$
declare v_sub text; v_satz text;
begin
  select auth_id::text into v_sub from profil where name = p_name;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute 'select (' || p_aufruf || ')::text';
    v_satz := 'kein Fehler';
  exception when others then
    v_satz := sqlerrm;
  end;
  execute 'reset role';
  return v_satz;
end
$f$;

create or replace function pg_temp.vorschau(p_id text)
returns text language sql as $f$
  select format('public.loeschen_vorschau(%L, %L::uuid)', 'inventur', p_id)
$f$;

create or replace function pg_temp.loeschen(p_id text, p_begruendung text, p_stand text)
returns text language sql as $f$
  select format('public.eintrag_loeschen(%L, %L::uuid, %L, %L)', 'inventur', p_id, p_begruendung, p_stand)
$f$;

-- Tag eines Zeitpunkts wie in den Saetzen.
create or replace function pg_temp.tag(p_zeit timestamptz)
returns text language sql as $f$
  select to_char(p_zeit at time zone 'Europe/Berlin', 'DD.MM.YYYY')
$f$;

-- Uhrzeit eines Zeitpunkts wie in den Saetzen (Ergaenzung 3.90).
create or replace function pg_temp.uhr(p_zeit timestamptz)
returns text language sql as $f$
  select to_char(p_zeit at time zone 'Europe/Berlin', 'HH24:MI')
$f$;

create or replace function pg_temp.monat(p_zeit timestamptz)
returns text language sql as $f$
  select to_char(p_zeit at time zone 'Europe/Berlin', 'YYYY-MM')
$f$;

create or replace function pg_temp.bestand(p_artikel uuid)
returns integer language sql as $f$
  select menge from public.artikel_bestand where artikel_id = p_artikel
$f$;

-- Ab hier ist Anna Admin (innerhalb der Testtransaktion).
update public.nutzer_profil set rolle = 'admin', aktiv = true
 where id = pg_temp.pid('anna');

-- Keine Mailzeilen aus dem Monatstrigger.
update public.nutzer_profil set mails_empfangen = false;

-- Die Monatsabrechnungen leeren wie 180_rpc_bargeld.sql; der Trigger ist vor
-- den Zusicherungen wieder an.
alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss;
alter table public.monatsabschluss enable trigger monatsabschluss_unveraenderlich;

-- ---------------------------------------------------------------------------
-- Aufbau, alles direkt als Eigentuemer
--   G1..G5  je Anfangsbestand 10 ueber eine Korrektur bei now-9d
--   I0      now-7d  G2 und G3 ohne Abweichung
--   I1      now-5d  G1 Soll 10 Ist 7 (Bewegung -3), G2 Soll 10 Ist 10
--   I4      now-5d  G4 Soll 10 Ist 8 (-2), G5 Soll 10 Ist 9 (-1)
--   Monatsabrechnungen fuer die Monate von I0 und I1
-- ---------------------------------------------------------------------------

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004621', 'zzz-test-LI');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ('22222222-2222-4222-8222-000000004621', 'zzz-test-LI-G1', '0,5 l', '11111111-1111-4111-8111-000000004621'),
       ('22222222-2222-4222-8222-000000004622', 'zzz-test-LI-G2', '0,5 l', '11111111-1111-4111-8111-000000004621'),
       ('22222222-2222-4222-8222-000000004623', 'zzz-test-LI-G3', null,    '11111111-1111-4111-8111-000000004621'),
       ('22222222-2222-4222-8222-000000004624', 'zzz-test-LI-G4', '0,33 l', '11111111-1111-4111-8111-000000004621'),
       ('22222222-2222-4222-8222-000000004625', 'zzz-test-LI-G5', null,    '11111111-1111-4111-8111-000000004621');

insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
values ('99999999-9999-4999-8999-000000004620', pg_temp.pid('anna'), 'zzz-test Anfangsbestand',
        now() - interval '9 days');
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
select a.id, 10, 'korrektur', '99999999-9999-4999-8999-000000004620', pg_temp.pid('anna'),
       now() - interval '9 days'
  from public.artikel a
 where a.kategorie_id = '11111111-1111-4111-8111-000000004621';

-- I0 ganz ohne Abweichung
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004620', pg_temp.pid('anna'), now() - interval '7 days');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004620', '22222222-2222-4222-8222-000000004622', 10, 10),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004620', '22222222-2222-4222-8222-000000004623', 10, 10);

-- I1
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', pg_temp.pid('anna'), now() - interval '5 days');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', '22222222-2222-4222-8222-000000004621', 10, 7),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', '22222222-2222-4222-8222-000000004622', 10, 10);
insert into public.bestand_bewegung (artikel_id, menge, typ, inventur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004621', -3, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004621', pg_temp.pid('anna'), now() - interval '5 days');

-- I4
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004624', pg_temp.pid('anna'), now() - interval '5 days');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004624', '22222222-2222-4222-8222-000000004624', 10, 8),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004624', '22222222-2222-4222-8222-000000004625', 10, 9);
insert into public.bestand_bewegung (artikel_id, menge, typ, inventur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004624', -2, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004624', pg_temp.pid('anna'), now() - interval '5 days'),
       ('22222222-2222-4222-8222-000000004625', -1, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004624', pg_temp.pid('anna'), now() - interval '5 days');

insert into public.monatsabschluss (id, monat, nutzer_id, bericht_daten)
values ('cccccccc-cccc-4ccc-8ccc-000000004621', pg_temp.monat(now() - interval '5 days'),
        pg_temp.pid('anna'), '{}'::jsonb);
insert into public.monatsabschluss (id, monat, nutzer_id, bericht_daten)
select 'cccccccc-cccc-4ccc-8ccc-000000004620', pg_temp.monat(now() - interval '7 days'),
       pg_temp.pid('anna'), '{}'::jsonb
 where pg_temp.monat(now() - interval '7 days') <> pg_temp.monat(now() - interval '5 days');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile)
select ok(not has_function_privilege(r.rolle, f.sig, 'execute'),
          r.rolle || ' ruft ' || f.sig || ' nicht auf')
  from (values ('authenticated'), ('anon')) r (rolle),
       (values ('private.loesch_spaetere_feststellung(uuid, timestamptz, uuid)'),
               ('private.loesch_sperren_inventur(uuid)'),
               ('private.loesch_uebersicht_inventur(uuid)'),
               ('private.loesch_ausfuehren_inventur(uuid)')) f (sig);
insert into tap (zeile) select is(
  (select provolatile::text from pg_proc
    where oid = 'private.loesch_uebersicht_inventur(uuid)'::regprocedure),
  's', 'die Uebersicht ist stable');

-- ---------------------------------------------------------------------------
-- Vorschau I1
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v1', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.wert('v1'), 'kein Fehler', 'Vorschau I1 ohne Fehler');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'art', 'inventur', 'art');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'id', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621', 'id');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'bezeichnung',
  'Inventur vom ' || pg_temp.tag(now() - interval '5 days') || ', ' || pg_temp.uhr(now() - interval '5 days'),
  'bezeichnung nennt Tag und Uhrzeit von gezaehlt_am');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'loeschbar', 'true', 'I1 ist loeschbar');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'sperren', '[]'::jsonb, 'I1 ohne Sperren');
insert into tap (zeile) select is(
  pg_temp.j('v1') -> 'getraenke',
  jsonb_build_array(jsonb_build_object(
    'artikel_id', '22222222-2222-4222-8222-000000004621',
    'bezeichnung', 'zzz-test-LI-G1', 'groesse', '0,5 l',
    'bestand_heute', 7, 'bestand_danach', 10, 'unter_null', false,
    'preis_heute_cent', null, 'preis_danach_cent', null, 'preis_bleibt', true)),
  'getraenke: nur G1, Bestand heute 7, danach 10');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'ohne_aenderung', '1'::jsonb, 'ohne_aenderung 1 (G2)');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'monate',
  jsonb_build_array(pg_temp.monat(now() - interval '5 days')),
  'monate nennt den Monat von gezaehlt_am');
insert into tap (zeile) select ok(
  pg_temp.j('v1') -> 'abrechnung' = 'null'::jsonb
  and pg_temp.j('v1') -> 'bezahlt_aus' = 'null'::jsonb
  and pg_temp.j('v1') -> 'betrag_cent' = 'null'::jsonb,
  'abrechnung, bezahlt_aus und betrag_cent leer');
insert into tap (zeile) select ok(length(pg_temp.j('v1') ->> 'stand') = 32, 'stand ist ein md5');

-- Unbekannte Kennung
select pg_temp.rufe_als('anna', 'v_unbekannt', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004628'));
insert into tap (zeile) select is(pg_temp.wert('v_unbekannt'), 'SK160', 'unbekannte Inventur -> SK160');

-- ---------------------------------------------------------------------------
-- Bruch danach sperrt nicht
-- ---------------------------------------------------------------------------

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am)
values ('22222222-2222-4222-8222-000000004621', -2, 'schwund', pg_temp.pid('anna'),
        'zzz-test Bruch', now() - interval '4 days');

select pg_temp.rufe_als('anna', 'v2', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v2') ->> 'loeschbar', 'true', 'Bruch danach: loeschbar');
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_heute')::int, (g ->> 'bestand_danach')::int)::text
     from jsonb_array_elements(pg_temp.j('v2') -> 'getraenke') g),
  row(5, 8)::text, 'Bestand heute 5, danach 8');

-- ---------------------------------------------------------------------------
-- Spaetere Inventur I2: erst nur G2 (ohne Abweichung in I1), dann auch G1
-- ---------------------------------------------------------------------------

insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004622', pg_temp.pid('anna'), now() - interval '3 days');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004622', '22222222-2222-4222-8222-000000004622', 10, 10);

select pg_temp.rufe_als('anna', 'v3', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v3') ->> 'loeschbar', 'true',
  'spaetere Zeile fuer G2 (ohne Abweichung in I1) sperrt nicht');

insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004622', '22222222-2222-4222-8222-000000004621', 5, 5);

select pg_temp.rufe_als('anna', 'v4', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v4') ->> 'loeschbar', 'false', 'spaetere Zeile fuer G1: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v4') -> 'sperren',
  jsonb_build_array(jsonb_build_object(
    'grund', 'neu_gezaehlt',
    'satz', 'zzz-test-LI-G1 0,5 l wurde am ' || pg_temp.tag(now() - interval '3 days')
            || ' um ' || pg_temp.uhr(now() - interval '3 days')
            || ' neu gezählt. Zuerst die Inventur vom ' || pg_temp.tag(now() - interval '3 days')
            || ', ' || pg_temp.uhr(now() - interval '3 days') || ' löschen.')),
  'Grund neu_gezaehlt mit seinem Satz, allein');

-- Die neue Sperre kam nach der Vorschau v3: SK161, nicht SK162.
select pg_temp.rufe_als('anna', 'l_neu_gesperrt',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', 'Probe', pg_temp.j('v3') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_neu_gesperrt'), 'SK161',
  'spaetere Inventurzeile seit der Vorschau -> SK161');

-- Zuerst die Inventur vom ... loeschen: I2 hat keine Abweichung.
select pg_temp.rufe_als('anna', 'v_i2', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004622'));
insert into tap (zeile) select is(pg_temp.j('v_i2') ->> 'loeschbar', 'true', 'I2 ist loeschbar');
insert into tap (zeile) select is(pg_temp.j('v_i2') -> 'getraenke', '[]'::jsonb, 'I2 ohne Getraenke mit Abweichung');
insert into tap (zeile) select is(pg_temp.j('v_i2') -> 'ohne_aenderung', '2'::jsonb, 'I2 ohne_aenderung 2');
select pg_temp.rufe_als('anna', 'l_i2',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004622', 'Doppelt gezählt', pg_temp.j('v_i2') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_i2'), 'kein Fehler', 'I2 laesst sich loeschen');

select pg_temp.rufe_als('anna', 'v5', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v5') ->> 'loeschbar', 'true', 'ohne I2 ist I1 wieder loeschbar');

-- ---------------------------------------------------------------------------
-- Eine Sammelkorrektur sperrt nicht
-- ---------------------------------------------------------------------------

insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
values ('09366a77-4bae-40b3-9e0e-efa34373ce70', pg_temp.pid('anna'), 'zzz-test Sammelkorrektur',
        now() - interval '2 days')
on conflict (id) do nothing;
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004621', 1, 'korrektur',
        '09366a77-4bae-40b3-9e0e-efa34373ce70', pg_temp.pid('anna'), now() - interval '2 days');

select pg_temp.rufe_als('anna', 'v6', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v6') ->> 'loeschbar', 'true', 'Sammelkorrektur danach: loeschbar');
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_heute')::int, (g ->> 'bestand_danach')::int)::text
     from jsonb_array_elements(pg_temp.j('v6') -> 'getraenke') g),
  row(6, 9)::text, 'Bestand heute 6, danach 9');

-- ---------------------------------------------------------------------------
-- stand: Bruch, der unter null kippt -> SK162
-- ---------------------------------------------------------------------------

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am)
values ('22222222-2222-4222-8222-000000004621', -10, 'schwund', pg_temp.pid('anna'),
        'zzz-test Bruch', now() - interval '1 day');

select pg_temp.rufe_als('anna', 'l_kippt',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', 'Probe', pg_temp.j('v6') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_kippt'), 'SK162', 'Bestand danach kippt unter null -> SK162');

select pg_temp.rufe_als('anna', 'v7', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004621'));
insert into tap (zeile) select is(pg_temp.j('v7') ->> 'loeschbar', 'true', 'unter null sperrt nicht');
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_heute')::int, (g ->> 'bestand_danach')::int, (g ->> 'unter_null')::boolean)::text
     from jsonb_array_elements(pg_temp.j('v7') -> 'getraenke') g),
  row(-4, -1, true)::text, 'Bestand heute -4, danach -1, unter_null');

-- ---------------------------------------------------------------------------
-- Erfolg, mit Bruch zwischen Vorschau und Loeschen, der unter_null nicht kippt
-- ---------------------------------------------------------------------------

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am)
values ('22222222-2222-4222-8222-000000004621', -1, 'schwund', pg_temp.pid('anna'),
        'zzz-test Bruch', now() - interval '12 hours');

create temporary table vorher as
select artikel_id, menge from public.artikel_bestand
 where artikel_id in ('22222222-2222-4222-8222-000000004621', '22222222-2222-4222-8222-000000004622');

select pg_temp.rufe_als('anna', 'l1',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', 'Probezaehlung', pg_temp.j('v7') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l1'), 'kein Fehler', 'I1 laesst sich trotz Bruch dazwischen loeschen');
insert into tap (zeile) select is((pg_temp.j('l1') -> 'getraenke' -> 0 ->> 'bestand_heute')::int, -5,
  'die Rueckgabe ist die Uebersicht unter der Sperre (heute -5)');

insert into tap (zeile) select is(
  (select count(*)::int from public.inventur where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621')
  + (select count(*)::int from public.inventur_position where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621')
  + (select count(*)::int from public.bestand_bewegung where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621'),
  0, 'Kopf, Zeilen und Bewegungen von I1 sind weg');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004621'),
  (select menge + 3 from vorher where artikel_id = '22222222-2222-4222-8222-000000004621'),
  'Bestand von G1 steigt um 3');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004622'),
  (select menge from vorher where artikel_id = '22222222-2222-4222-8222-000000004622'),
  'Bestand von G2 (ohne Abweichung) bleibt');
insert into tap (zeile) select is(
  (select row(art, begruendung, geloescht_von, bezeichnung)::text from public.loeschprotokoll
    where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621'),
  row('inventur', 'Probezaehlung', pg_temp.pid('anna'),
      'Inventur vom ' || pg_temp.tag(now() - interval '5 days') || ', '
      || pg_temp.uhr(now() - interval '5 days'))::text,
  'genau eine Protokollzeile fuer I1');

select pg_temp.rufe_als('anna', 'l1_nochmal',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004621', 'Probezaehlung', pg_temp.j('v7') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l1_nochmal'), 'SK160', 'zweites Loeschen -> SK160');

-- ---------------------------------------------------------------------------
-- Review Focus 2: I0 ganz ohne Abweichung
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v_i0', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004620'));
insert into tap (zeile) select is(pg_temp.j('v_i0') ->> 'loeschbar', 'true', 'I0 ist loeschbar');
insert into tap (zeile) select is(pg_temp.j('v_i0') -> 'getraenke', '[]'::jsonb, 'I0: getraenke leer');
insert into tap (zeile) select is(pg_temp.j('v_i0') -> 'ohne_aenderung', '2'::jsonb, 'I0: ohne_aenderung = Zahl der Zeilen');
insert into tap (zeile) select is(pg_temp.j('v_i0') -> 'monate', '[]'::jsonb,
  'I0 ohne Abweichung steht in keiner Monatsabrechnung');

create temporary table vorher_i0 as
select artikel_id, menge from public.artikel_bestand
 where artikel_id in ('22222222-2222-4222-8222-000000004622', '22222222-2222-4222-8222-000000004623');

select pg_temp.rufe_als('anna', 'l_i0',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004620', 'Leere Zählung', pg_temp.j('v_i0') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_i0'), 'kein Fehler', 'I0 laesst sich loeschen');
insert into tap (zeile) select is(
  (select count(*)::int from public.inventur where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004620')
  + (select count(*)::int from public.inventur_position where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004620'),
  0, 'Kopf und Zeilen von I0 sind weg');
insert into tap (zeile) select is(
  (select count(*)::int from vorher_i0 v
     join public.artikel_bestand ab on ab.artikel_id = v.artikel_id
    where ab.menge = v.menge),
  2, 'der Bestand von G2 und G3 bleibt');

-- ---------------------------------------------------------------------------
-- Spaetere Korrektur sperrt endgueltig (I4)
--   G4: Korrektur bei now-2d, G5: Korrektur genau bei gezaehlt_am (>=)
-- ---------------------------------------------------------------------------

insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
values ('99999999-9999-4999-8999-000000004624', pg_temp.pid('anna'), 'zzz-test Nachgezählt',
        now() - interval '2 days'),
       ('99999999-9999-4999-8999-000000004625', pg_temp.pid('anna'), 'zzz-test Nachgezählt',
        now() - interval '5 days');
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004624', 1, 'korrektur',
        '99999999-9999-4999-8999-000000004624', pg_temp.pid('anna'), now() - interval '2 days'),
       ('22222222-2222-4222-8222-000000004625', 1, 'korrektur',
        '99999999-9999-4999-8999-000000004625', pg_temp.pid('anna'), now() - interval '5 days');

select pg_temp.rufe_als('anna', 'v_i4', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004624'));
insert into tap (zeile) select is(pg_temp.j('v_i4') ->> 'loeschbar', 'false', 'spaetere Korrektur: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v_i4') -> 'sperren',
  jsonb_build_array(
    jsonb_build_object(
      'grund', 'berichtigt',
      'satz', 'Der Bestand von zzz-test-LI-G4 0,33 l wurde am ' || pg_temp.tag(now() - interval '2 days')
              || ' berichtigt. Diese Inventur lässt sich nicht mehr löschen.'),
    jsonb_build_object(
      'grund', 'berichtigt',
      'satz', 'Der Bestand von zzz-test-LI-G5 wurde am ' || pg_temp.tag(now() - interval '5 days')
              || ' berichtigt. Diese Inventur lässt sich nicht mehr löschen.')),
  'Grund berichtigt je Getraenk, auch bei gleichem Zeitpunkt, ohne Groesse kein Leerzeichen');
insert into tap (zeile) select is(
  private.loesch_spaetere_feststellung('22222222-2222-4222-8222-000000004624', now() - interval '5 days', null)::text,
  row('berichtigt', now() - interval '2 days', null::uuid)::text,
  'loesch_spaetere_feststellung nennt die Korrektur ohne Inventur');
insert into tap (zeile) select is(
  (select count(*)::int from private.loesch_spaetere_feststellung(
     '22222222-2222-4222-8222-000000004624', now() - interval '1 day', null)),
  0, 'nach der Korrektur keine spaetere Feststellung');

select pg_temp.rufe_als('anna', 'l_i4',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004624', 'Probe', pg_temp.j('v_i4') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_i4'), 'SK161', 'gesperrte Inventur -> SK161');

-- ---------------------------------------------------------------------------
-- Ergaenzung 3.90: zwei spaetere Inventuren am selben Tag. Der Satz nennt
-- die Uhrzeit, sonst waere nicht zu erkennen, welche zuerst zu loeschen ist.
--   I5  now-4d                 G2 Soll 10 Ist 9 (-1), G3 Soll 10 Ist 9 (-1)
--   I6  vorgestern 09:15 Uhr   G2 ohne Abweichung
--   I7  vorgestern 17:40 Uhr   G3 ohne Abweichung
-- Feste Ortszeiten am selben Kalendertag in Berlin, beide nach I5 und in
-- der Vergangenheit.
-- ---------------------------------------------------------------------------

create temporary table zeiten as
select (((now() at time zone 'Europe/Berlin')::date - 2) + time '09:15') at time zone 'Europe/Berlin' as frueh,
       (((now() at time zone 'Europe/Berlin')::date - 2) + time '17:40') at time zone 'Europe/Berlin' as spaet;

insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004625', pg_temp.pid('anna'), now() - interval '4 days');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004625', '22222222-2222-4222-8222-000000004622', 10, 9),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004625', '22222222-2222-4222-8222-000000004623', 10, 9);
insert into public.bestand_bewegung (artikel_id, menge, typ, inventur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004622', -1, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004625', pg_temp.pid('anna'), now() - interval '4 days'),
       ('22222222-2222-4222-8222-000000004623', -1, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004625', pg_temp.pid('anna'), now() - interval '4 days');

insert into public.inventur (id, nutzer_id, gezaehlt_am)
select 'aaaaaaaa-aaaa-4aaa-8aaa-000000004626'::uuid, pg_temp.pid('anna'), frueh from zeiten
union all
select 'aaaaaaaa-aaaa-4aaa-8aaa-000000004627'::uuid, pg_temp.pid('anna'), spaet from zeiten;
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004626', '22222222-2222-4222-8222-000000004622', 9, 9),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004627', '22222222-2222-4222-8222-000000004623', 9, 9);

insert into tap (zeile) select ok(
  (select pg_temp.tag(frueh) = pg_temp.tag(spaet) and frueh > now() - interval '4 days' and spaet < now()
     from zeiten),
  'Gegenprobe: I6 und I7 am selben Tag, nach I5, in der Vergangenheit');

select pg_temp.rufe_als('anna', 'v_i5', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004625'));
insert into tap (zeile) select is(
  pg_temp.j('v_i5') -> 'sperren',
  (select jsonb_build_array(
     jsonb_build_object(
       'grund', 'neu_gezaehlt',
       'satz', 'zzz-test-LI-G2 0,5 l wurde am ' || pg_temp.tag(frueh) || ' um 09:15'
               || ' neu gezählt. Zuerst die Inventur vom ' || pg_temp.tag(frueh) || ', 09:15 löschen.'),
     jsonb_build_object(
       'grund', 'neu_gezaehlt',
       'satz', 'zzz-test-LI-G3 wurde am ' || pg_temp.tag(spaet) || ' um 17:40'
               || ' neu gezählt. Zuerst die Inventur vom ' || pg_temp.tag(spaet) || ', 17:40 löschen.'))
     from zeiten),
  'zwei spaetere Inventuren am selben Tag: die Saetze unterscheiden sich in der Uhrzeit');

-- Ergaenzung 3.108: Auch die Bezeichnung, die ins Loeschprotokoll geht,
-- unterscheidet die beiden.
select pg_temp.rufe_als('anna', 'v_i6', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004626'));
select pg_temp.rufe_als('anna', 'v_i7', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004627'));
insert into tap (zeile) select is(
  jsonb_build_array(pg_temp.j('v_i6') -> 'bezeichnung', pg_temp.j('v_i7') -> 'bezeichnung'),
  (select jsonb_build_array('Inventur vom ' || pg_temp.tag(frueh) || ', 09:15',
                            'Inventur vom ' || pg_temp.tag(spaet) || ', 17:40') from zeiten),
  'zwei Inventuren am selben Tag: die Bezeichnungen unterscheiden sich in der Uhrzeit');

-- ---------------------------------------------------------------------------
-- v_bestand_kontrolle: Zaehler gleich Summe der Bewegungen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'kontrolle_n',
  $$(select count(*) from public.v_bestand_kontrolle
      where artikel_id in (select id from public.artikel
                            where kategorie_id = '11111111-1111-4111-8111-000000004621'))$$);
select pg_temp.rufe_als('anna', 'kontrolle_ab',
  $$(select count(*) from public.v_bestand_kontrolle
      where abweichung <> 0
        and artikel_id in (select id from public.artikel
                            where kategorie_id = '11111111-1111-4111-8111-000000004621'))$$);
insert into tap (zeile) select is(pg_temp.antwort('kontrolle_n'), '5', 'Gegenprobe: die Kontrolle sieht alle fuenf Testgetraenke');
insert into tap (zeile) select is(pg_temp.antwort('kontrolle_ab'), '0', 'kein Testgetraenk weicht ab');

-- ---------------------------------------------------------------------------
-- Erneut buchen als angemeldete Verwalterin, nicht als Eigentuemer
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter' where id = pg_temp.pid('anna');

select pg_temp.rufe_als('anna', 'verwalter_vorschau', pg_temp.vorschau('aaaaaaaa-aaaa-4aaa-8aaa-000000004624'));
insert into tap (zeile) select is(pg_temp.wert('verwalter_vorschau'), 'SK002', 'Verwalterin: Vorschau -> SK002');

select pg_temp.rufe_als('anna', 'buchen_i1',
  format('public.inventur_buchen(%L::uuid, %L::jsonb)', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621',
         jsonb_build_array(jsonb_build_object(
           'artikel_id', '22222222-2222-4222-8222-000000004621', 'ist_menge', 0,
           'soll_erwartet', pg_temp.bestand('22222222-2222-4222-8222-000000004621')))));
insert into tap (zeile) select is(pg_temp.wert('buchen_i1'), 'SK164', 'die geloeschte Kennung bucht nicht erneut (SK164)');

-- Gegenprobe: Mit frischer Kennung geht derselbe Aufruf durch.
select pg_temp.rufe_als('anna', 'buchen_frisch',
  format('public.inventur_buchen(%L::uuid, %L::jsonb)', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004629',
         jsonb_build_array(jsonb_build_object(
           'artikel_id', '22222222-2222-4222-8222-000000004621', 'ist_menge', 0,
           'soll_erwartet', pg_temp.bestand('22222222-2222-4222-8222-000000004621')))));
insert into tap (zeile) select is(pg_temp.wert('buchen_frisch'), 'kein Fehler', 'Gegenprobe: frische Kennung bucht');

insert into tap (zeile) select is(
  (select count(*)::int from public.loeschprotokoll
    where art = 'inventur'
      and eintrag_id in ('aaaaaaaa-aaaa-4aaa-8aaa-000000004620', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004621',
                         'aaaaaaaa-aaaa-4aaa-8aaa-000000004622', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004624')),
  3, 'drei Protokollzeilen: I0, I1, I2; I4 blieb gesperrt');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
