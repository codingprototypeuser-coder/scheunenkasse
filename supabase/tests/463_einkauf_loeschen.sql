-- ---------------------------------------------------------------------------
-- Einkauf loeschen (Spez 3.89, Migration 20261220100300_loeschen_einkauf.sql).
--
-- Geprueft werden die beiden oeffentlichen RPCs public.loeschen_vorschau und
-- public.eintrag_loeschen mit der Art 'einkauf':
--   - die Uebersicht: je Getraenk Bestand heute und danach, unter null,
--     Einkaufspreis heute und danach oder "bleibt"; Bezahlt aus und Betrag;
--     Monate von Lieferdatum und Erfassung,
--   - die Schranke: eine spaetere Inventurzeile, auch ohne Abweichung
--     (neu_gezaehlt), und eine spaetere Korrektur (berichtigt) sperren,
--     Bruch danach sperrt nicht,
--   - stand: ein neuer Einkauf dazwischen aendert den Preis danach (SK162),
--   - das Loeschen selbst: Bewegungen, Positionen und Kopf weg, Zaehler um
--     die Summe der Bewegungen zurueck, Preis je Glas neu aus den
--     verbleibenden Einkaeufen, ganze Flaschen behalten ihren Preis,
--     v_bestand_kontrolle ohne Abweichung,
--   - Review Focus 3: ein inzwischen ausgeblendetes Getraenk und ein Getraenk
--     mit umgestellten Glaesern je Flasche,
--   - das erneute Buchen der Kennung (SK164) als angemeldete Verwalterin.
--
-- Einkaeufe ueber public.wareneingang_buchen tragen erstellt_am = now(), und
-- now() steht in der Testtransaktion fest. "Spaeter" heisst hier deshalb
-- Zukunft: die Inventur bei now() + 1 Minute; eine Korrektur ohne eigenes
-- erstellt_am sperrt schon (Regel >=). Die Sperrproben laufen deshalb zuletzt.
--
-- Alle Getraenke und das Geschaeft gehoeren dieser Datei. Jede Zusicherung auf
-- loeschprotokoll und v_bestand_kontrolle nennt die eigenen Kennungen.
--
--   F  zzz-test-LE-F 0,5 l  ganze Flasche, Kasten 20, Einkaufspreis 60
--   S  zzz-test-LE-S        eingeschenkt, 16 Glaeser je Flasche
--   A  zzz-test-LE-A        ganze Flasche, wird nach dem Einkauf ausgeblendet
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

create or replace function pg_temp.vorschau(p_id text)
returns text language sql as $f$
  select format('public.loeschen_vorschau(%L, %L::uuid)', 'einkauf', p_id)
$f$;

create or replace function pg_temp.loeschen(p_id text, p_begruendung text, p_stand text)
returns text language sql as $f$
  select format('public.eintrag_loeschen(%L, %L::uuid, %L, %L)', 'einkauf', p_id, p_begruendung, p_stand)
$f$;

-- Ein Einkauf beim Testgeschaeft mit Lieferdatum p_lieferdatum.
create or replace function pg_temp.kauf(p_id text, p_lieferdatum date, p_positionen jsonb, p_bezahlt_aus text)
returns text language sql as $f$
  select format('public.wareneingang_buchen(p_wareneingang_id => %L::uuid, '
                'p_lieferant_id => %L::uuid, p_lieferdatum => %L::date, '
                'p_positionen => %L::jsonb, p_bezahlt_aus => %L)',
                p_id, '33333333-3333-4333-8333-000000004631', p_lieferdatum, p_positionen, p_bezahlt_aus)
$f$;

create or replace function pg_temp.heute()
returns date language sql as $f$
  select (now() at time zone 'Europe/Berlin')::date
$f$;

-- Uhrzeit eines Zeitpunkts wie in den Saetzen (Ergaenzung 3.90).
create or replace function pg_temp.uhr(p_zeit timestamptz)
returns text language sql as $f$
  select to_char(p_zeit at time zone 'Europe/Berlin', 'HH24:MI')
$f$;

-- Tag eines Zeitpunkts wie in den Saetzen.
create or replace function pg_temp.tag(p_zeit timestamptz)
returns text language sql as $f$
  select to_char(p_zeit at time zone 'Europe/Berlin', 'DD.MM.YYYY')
$f$;

create or replace function pg_temp.bestand(p_artikel uuid)
returns integer language sql as $f$
  select menge from public.artikel_bestand where artikel_id = p_artikel
$f$;

create or replace function pg_temp.preis(p_artikel uuid)
returns integer language sql as $f$
  select einkaufspreis_cent from public.artikel where id = p_artikel
$f$;

-- Das Getraenk p_artikel aus getraenke der Antwort p_schluessel.
create or replace function pg_temp.g(p_schluessel text, p_artikel text)
returns jsonb language sql as $f$
  select g from jsonb_array_elements(pg_temp.j(p_schluessel) -> 'getraenke') g
   where g ->> 'artikel_id' = p_artikel
$f$;

-- Zeilen eines Einkaufs in Kopf, Positionen und Bewegungen zusammen.
create or replace function pg_temp.zeilen(p_id uuid)
returns integer language sql as $f$
  select (select count(*)::int from public.wareneingang where id = p_id)
       + (select count(*)::int from public.wareneingang_position where wareneingang_id = p_id)
       + (select count(*)::int from public.bestand_bewegung where wareneingang_id = p_id)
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
-- Aufbau
-- ---------------------------------------------------------------------------

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004631', 'zzz-test-LE');
insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004631', 'zzz-test-LE-Laden');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
                            glaeser_je_flasche, einkaufspreis_cent)
values ('22222222-2222-4222-8222-000000004631', 'zzz-test-LE-F', '0,5 l',
        '11111111-1111-4111-8111-000000004631', 20, 1, 60),
       ('22222222-2222-4222-8222-000000004632', 'zzz-test-LE-S', null,
        '11111111-1111-4111-8111-000000004631', 1, 16, null),
       ('22222222-2222-4222-8222-000000004633', 'zzz-test-LE-A', null,
        '11111111-1111-4111-8111-000000004631', 1, 1, 100);

-- F bekommt einen Anfangsbestand von 10 vor allen Einkaeufen.
insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
values ('99999999-9999-4999-8999-000000004631', pg_temp.pid('anna'), 'zzz-test Anfangsbestand',
        now() - interval '9 days');
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-000000004631', 10, 'korrektur',
        '99999999-9999-4999-8999-000000004631', pg_temp.pid('anna'), now() - interval '9 days');

-- E1: F 1 Kasten zu 13,00, S 1 Flasche zu 9,90, aus der Kasse
select pg_temp.rufe_als('anna', 'e1', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004631',
  pg_temp.heute() - 3,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004631","anzahl_gebinde":1,"preis_je_gebinde_cent":1300},
    {"artikel_id":"22222222-2222-4222-8222-000000004632","anzahl_gebinde":1,"preis_je_gebinde_cent":990,"gebinde_groesse":1}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e1'), 'kein Fehler', 'E1 bucht');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile)
select ok(not has_function_privilege(r.rolle, f.sig, 'execute'),
          r.rolle || ' ruft ' || f.sig || ' nicht auf')
  from (values ('authenticated'), ('anon')) r (rolle),
       (values ('private.loesch_sperren_einkauf(uuid)'),
               ('private.loesch_uebersicht_einkauf(uuid)'),
               ('private.loesch_ausfuehren_einkauf(uuid)')) f (sig);
insert into tap (zeile) select is(
  (select provolatile::text from pg_proc
    where oid = 'private.loesch_uebersicht_einkauf(uuid)'::regprocedure),
  's', 'die Uebersicht ist stable');
insert into tap (zeile) select is(
  (select prosecdef from pg_proc
    where oid = 'private.loesch_spaetere_feststellung(uuid, timestamptz, uuid)'::regprocedure),
  false, 'loesch_spaetere_feststellung laeuft als Aufrufer (keine eigene Zugriffspruefung)');

-- ---------------------------------------------------------------------------
-- Vorschau E1
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v1', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004631'));
insert into tap (zeile) select is(pg_temp.wert('v1'), 'kein Fehler', 'Vorschau E1 ohne Fehler');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'art', 'einkauf', 'art');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'id', 'eeeeeeee-eeee-4eee-8eee-000000004631', 'id');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'bezeichnung',
  'Einkauf vom ' || to_char(pg_temp.heute() - 3, 'DD.MM.YYYY') || ', zzz-test-LE-Laden',
  'bezeichnung nennt Lieferdatum und Geschaeft');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'loeschbar', 'true', 'E1 ist loeschbar');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'sperren', '[]'::jsonb, 'E1 ohne Sperren');
insert into tap (zeile) select is(pg_temp.j('v1') ->> 'bezahlt_aus', 'kasse', 'bezahlt_aus kasse');
insert into tap (zeile) select is(
  (pg_temp.j('v1') ->> 'betrag_cent')::int,
  (select summe_cent from public.wareneingang where id = 'eeeeeeee-eeee-4eee-8eee-000000004631'),
  'betrag_cent ist summe_cent');
insert into tap (zeile) select is((pg_temp.j('v1') ->> 'betrag_cent')::int, 2290, 'betrag_cent 1300 + 990');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'monate', '[]'::jsonb, 'ohne Monatsabrechnung keine Monate');
insert into tap (zeile) select is(pg_temp.j('v1') -> 'ohne_aenderung', '0'::jsonb, 'ohne_aenderung 0');
insert into tap (zeile) select ok(pg_temp.j('v1') -> 'abrechnung' = 'null'::jsonb, 'abrechnung leer');
insert into tap (zeile) select ok(length(pg_temp.j('v1') ->> 'stand') = 32, 'stand ist ein md5');
insert into tap (zeile) select is(
  pg_temp.j('v1') -> 'getraenke' -> 0,
  jsonb_build_object(
    'artikel_id', '22222222-2222-4222-8222-000000004631',
    'bezeichnung', 'zzz-test-LE-F', 'groesse', '0,5 l',
    'bestand_heute', 30, 'bestand_danach', 10, 'unter_null', false,
    'preis_heute_cent', 65, 'preis_danach_cent', null, 'preis_bleibt', true),
  'F: Bestand heute 30, danach 30 - 20; ganze Flasche: Preis bleibt');
insert into tap (zeile) select is(
  pg_temp.j('v1') -> 'getraenke' -> 1,
  jsonb_build_object(
    'artikel_id', '22222222-2222-4222-8222-000000004632',
    'bezeichnung', 'zzz-test-LE-S', 'groesse', null,
    'bestand_heute', 16, 'bestand_danach', 0, 'unter_null', false,
    'preis_heute_cent', 62, 'preis_danach_cent', null, 'preis_bleibt', true),
  'S: Bestand heute 16, danach 16 - 16; ohne anderen Einkauf bleibt der Preis');
insert into tap (zeile) select is(jsonb_array_length(pg_temp.j('v1') -> 'getraenke'), 2, 'genau zwei Getraenke');

-- Unbekannte Kennung
select pg_temp.rufe_als('anna', 'v_unbekannt', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004639'));
insert into tap (zeile) select is(pg_temp.wert('v_unbekannt'), 'SK160', 'unbekannter Einkauf -> SK160');

-- ---------------------------------------------------------------------------
-- E2: S 1 Flasche zu 12,00, spaeter geliefert. Ohne E2 gilt wieder E1.
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'e2', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004632',
  pg_temp.heute() - 1,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004632","anzahl_gebinde":1,"preis_je_gebinde_cent":1200,"gebinde_groesse":1}]',
  'tresor'));
insert into tap (zeile) select is(pg_temp.wert('e2'), 'kein Fehler', 'E2 bucht');

select pg_temp.rufe_als('anna', 'v2', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004632'));
insert into tap (zeile) select is(pg_temp.j('v2') ->> 'bezahlt_aus', 'tresor', 'E2: bezahlt_aus tresor');
insert into tap (zeile) select is(
  pg_temp.j('v2') -> 'getraenke',
  jsonb_build_array(jsonb_build_object(
    'artikel_id', '22222222-2222-4222-8222-000000004632',
    'bezeichnung', 'zzz-test-LE-S', 'groesse', null,
    'bestand_heute', 32, 'bestand_danach', 16, 'unter_null', false,
    'preis_heute_cent', 75, 'preis_danach_cent', 62, 'preis_bleibt', false)),
  'E2: S heute 75 (1200/16), danach 62 (990/16 = 61,875)');

-- Erfolg E2
create temporary table vorher_e2 as
select artikel_id, menge from public.artikel_bestand
 where artikel_id = '22222222-2222-4222-8222-000000004632';

select pg_temp.rufe_als('anna', 'l2',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004632', 'Doppelt erfasst', pg_temp.j('v2') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l2'), 'kein Fehler', 'E2 laesst sich loeschen');
insert into tap (zeile) select is(pg_temp.zeilen('eeeeeeee-eeee-4eee-8eee-000000004632'), 0,
  'Kopf, Positionen und Bewegungen von E2 sind weg');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004632'),
  (select menge - 16 from vorher_e2), 'Bestand von S faellt um 16');
insert into tap (zeile) select is(pg_temp.preis('22222222-2222-4222-8222-000000004632'), 62,
  'S: Preis je Glas neu aus E1');
insert into tap (zeile) select is(
  pg_temp.preis('22222222-2222-4222-8222-000000004632'),
  (pg_temp.g('v2', '22222222-2222-4222-8222-000000004632') ->> 'preis_danach_cent')::int,
  'Uebersicht vor dem Loeschen und Ausfuehren danach ergeben denselben Preis');
insert into tap (zeile) select is(
  (select row(art, begruendung, geloescht_von, bezeichnung)::text from public.loeschprotokoll
    where eintrag_id = 'eeeeeeee-eeee-4eee-8eee-000000004632'),
  row('einkauf', 'Doppelt erfasst', pg_temp.pid('anna'),
      'Einkauf vom ' || to_char(pg_temp.heute() - 1, 'DD.MM.YYYY') || ', zzz-test-LE-Laden')::text,
  'genau eine Protokollzeile fuer E2');

select pg_temp.rufe_als('anna', 'l2_nochmal',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004632', 'Doppelt erfasst', pg_temp.j('v2') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l2_nochmal'), 'SK160', 'zweites Loeschen -> SK160');

-- ---------------------------------------------------------------------------
-- stand: ein neuer Einkauf fuer S zwischen Vorschau und Loeschen -> SK162
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v3', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004631'));
insert into tap (zeile) select is(
  pg_temp.g('v3', '22222222-2222-4222-8222-000000004632') ->> 'preis_bleibt', 'true',
  'vor E4: S ohne anderen Einkauf, Preis bleibt');

select pg_temp.rufe_als('anna', 'e4', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004634',
  pg_temp.heute() - 2,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004632","anzahl_gebinde":1,"preis_je_gebinde_cent":1600,"gebinde_groesse":1}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e4'), 'kein Fehler', 'E4 bucht');

select pg_temp.rufe_als('anna', 'l_stand',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004631', 'Probe', pg_temp.j('v3') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_stand'), 'SK162', 'neuer Einkauf aendert den Preis danach -> SK162');

-- ---------------------------------------------------------------------------
-- Bruch nach E1 sperrt nicht, auch wenn er unter null drueckt
-- ---------------------------------------------------------------------------

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
values ('22222222-2222-4222-8222-000000004631', -5, 'schwund', pg_temp.pid('anna'), 'zzz-test Bruch');

select pg_temp.rufe_als('anna', 'v4', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004631'));
insert into tap (zeile) select is(pg_temp.j('v4') ->> 'loeschbar', 'true', 'Bruch danach: loeschbar');
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_heute')::int, (g ->> 'bestand_danach')::int, (g ->> 'unter_null')::boolean)::text
     from pg_temp.g('v4', '22222222-2222-4222-8222-000000004631') g),
  row(25, 5, false)::text, 'F: heute 25, danach 5');

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
values ('22222222-2222-4222-8222-000000004631', -10, 'schwund', pg_temp.pid('anna'), 'zzz-test Bruch');

select pg_temp.rufe_als('anna', 'v5', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004631'));
insert into tap (zeile) select is(pg_temp.j('v5') ->> 'loeschbar', 'true', 'unter null sperrt nicht');
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_heute')::int, (g ->> 'bestand_danach')::int, (g ->> 'unter_null')::boolean)::text
     from pg_temp.g('v5', '22222222-2222-4222-8222-000000004631') g),
  row(15, -5, true)::text, 'F: heute 15, danach -5, unter_null');
insert into tap (zeile) select is(
  pg_temp.g('v5', '22222222-2222-4222-8222-000000004632')
    - 'bestand_heute' - 'bestand_danach' - 'bezeichnung' - 'groesse' - 'artikel_id' - 'unter_null',
  jsonb_build_object('preis_heute_cent', 100, 'preis_danach_cent', 100, 'preis_bleibt', false),
  'S: ohne E1 gilt E4 (1600/16 = 100)');

-- Erfolg E1
create temporary table vorher_e1 as
select a.id as artikel_id, ab.menge, a.einkaufspreis_cent
  from public.artikel a join public.artikel_bestand ab on ab.artikel_id = a.id
 where a.id in ('22222222-2222-4222-8222-000000004631', '22222222-2222-4222-8222-000000004632');

select pg_temp.rufe_als('anna', 'l1',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004631', 'Falsch erfasst', pg_temp.j('v5') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l1'), 'kein Fehler', 'E1 laesst sich loeschen');
insert into tap (zeile) select is(pg_temp.zeilen('eeeeeeee-eeee-4eee-8eee-000000004631'), 0,
  'Kopf, Positionen und Bewegungen von E1 sind weg');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004631'),
  (select menge - 20 from vorher_e1 where artikel_id = '22222222-2222-4222-8222-000000004631'),
  'Bestand von F faellt um 20 (unter null)');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004632'),
  (select menge - 16 from vorher_e1 where artikel_id = '22222222-2222-4222-8222-000000004632'),
  'Bestand von S faellt um 16');
insert into tap (zeile) select is(
  pg_temp.preis('22222222-2222-4222-8222-000000004631'),
  (select einkaufspreis_cent from vorher_e1 where artikel_id = '22222222-2222-4222-8222-000000004631'),
  'ganze Flasche: Einkaufspreis von F bleibt');
insert into tap (zeile) select is(pg_temp.preis('22222222-2222-4222-8222-000000004631'), 65,
  'F behaelt die 65 aus E1, nicht die 60 von vorher');
insert into tap (zeile) select is(pg_temp.preis('22222222-2222-4222-8222-000000004632'), 100,
  'S: Preis je Glas aus dem verbleibenden E4');

-- ---------------------------------------------------------------------------
-- Review Focus 3a: Getraenk nach dem Einkauf ausgeblendet
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'e5', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004635',
  pg_temp.heute(),
  '[{"artikel_id":"22222222-2222-4222-8222-000000004633","anzahl_gebinde":2,"preis_je_gebinde_cent":150}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e5'), 'kein Fehler', 'E5 bucht');

update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-000000004633';

select pg_temp.rufe_als('anna', 'v6', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004635'));
insert into tap (zeile) select is(pg_temp.j('v6') ->> 'loeschbar', 'true', 'ausgeblendetes Getraenk: loeschbar');
select pg_temp.rufe_als('anna', 'l5',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004635', 'Falsches Getränk', pg_temp.j('v6') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l5'), 'kein Fehler', 'E5 mit ausgeblendetem Getraenk laesst sich loeschen');
insert into tap (zeile) select is(pg_temp.zeilen('eeeeeeee-eeee-4eee-8eee-000000004635'), 0, 'E5 ist weg');
insert into tap (zeile) select is(pg_temp.bestand('22222222-2222-4222-8222-000000004633'), 0,
  'Bestand von A wieder 0');

-- ---------------------------------------------------------------------------
-- Review Focus 3b: Glaeser je Flasche nach dem Einkauf umgestellt
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'e6', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004636',
  pg_temp.heute(),
  '[{"artikel_id":"22222222-2222-4222-8222-000000004632","anzahl_gebinde":1,"preis_je_gebinde_cent":1200,"gebinde_groesse":1}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e6'), 'kein Fehler', 'E6 bucht');

update public.artikel set glaeser_je_flasche = 20 where id = '22222222-2222-4222-8222-000000004632';

create temporary table vorher_e6 as
select artikel_id, menge from public.artikel_bestand
 where artikel_id = '22222222-2222-4222-8222-000000004632';

select pg_temp.rufe_als('anna', 'v7', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004636'));
insert into tap (zeile) select is(
  (select row((g ->> 'bestand_danach')::int, (g ->> 'preis_danach_cent')::int)::text
     from pg_temp.g('v7', '22222222-2222-4222-8222-000000004632') g),
  row((select menge - 16 from vorher_e6), 80)::text,
  'umgestellt: danach 16 weniger, Preis aus E4 mit 20 Glaesern (1600/20)');
select pg_temp.rufe_als('anna', 'l6',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004636', 'Probe umgestellt', pg_temp.j('v7') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l6'), 'kein Fehler', 'E6 laesst sich nach dem Umstellen loeschen');
insert into tap (zeile) select is(
  pg_temp.bestand('22222222-2222-4222-8222-000000004632'),
  (select menge - 16 from vorher_e6),
  'Bestand faellt um die Summe der Bewegung (16), nicht um 20');
insert into tap (zeile) select is(pg_temp.preis('22222222-2222-4222-8222-000000004632'), 80,
  'S: Preis je Glas aus E4 mit den neuen 20 Glaesern');

-- ---------------------------------------------------------------------------
-- monate: Lieferdatum im Vormonat, erfasst in diesem Monat
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'e8', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004638',
  (date_trunc('month', pg_temp.heute()) - interval '1 day')::date,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004631","anzahl_gebinde":1,"preis_je_gebinde_cent":1300}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e8'), 'kein Fehler', 'E8 bucht');

select pg_temp.rufe_als('anna', 'v8_ohne', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004638'));
insert into tap (zeile) select is(pg_temp.j('v8_ohne') -> 'monate', '[]'::jsonb,
  'Gegenprobe: ohne gespeicherte Monatsabrechnung keine Monate');

insert into public.monatsabschluss (id, monat, nutzer_id, bericht_daten)
values ('cccccccc-cccc-4ccc-8ccc-000000004631',
        to_char(date_trunc('month', pg_temp.heute()) - interval '1 day', 'YYYY-MM'),
        pg_temp.pid('anna'), '{}'::jsonb),
       ('cccccccc-cccc-4ccc-8ccc-000000004632',
        to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM'),
        pg_temp.pid('anna'), '{}'::jsonb);

select pg_temp.rufe_als('anna', 'v8', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004638'));
insert into tap (zeile) select is(pg_temp.j('v8') -> 'monate',
  jsonb_build_array(to_char(date_trunc('month', pg_temp.heute()) - interval '1 day', 'YYYY-MM'),
                    to_char(now() at time zone 'Europe/Berlin', 'YYYY-MM')),
  'monate: Monat des Lieferdatums und Monat der Erfassung');

-- ---------------------------------------------------------------------------
-- Schranke (zuletzt, weil sie jeden Einkauf dieser Transaktion sperrt)
--   E7: F und S, dann eine Inventurzeile fuer F ohne Abweichung bei
--   now() + 1 Minute, dann eine Korrektur fuer S
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'e7', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004637',
  pg_temp.heute(),
  '[{"artikel_id":"22222222-2222-4222-8222-000000004631","anzahl_gebinde":1,"preis_je_gebinde_cent":1300},
    {"artikel_id":"22222222-2222-4222-8222-000000004632","anzahl_gebinde":1,"preis_je_gebinde_cent":990,"gebinde_groesse":1}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('e7'), 'kein Fehler', 'E7 bucht');

select pg_temp.rufe_als('anna', 'v9_frei', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004637'));
insert into tap (zeile) select is(pg_temp.j('v9_frei') ->> 'loeschbar', 'true', 'Gegenprobe: E7 vor der Schranke loeschbar');

insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004631', pg_temp.pid('anna'), now() + interval '1 minute');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004631', '22222222-2222-4222-8222-000000004631',
        pg_temp.bestand('22222222-2222-4222-8222-000000004631'),
        pg_temp.bestand('22222222-2222-4222-8222-000000004631'));

select pg_temp.rufe_als('anna', 'v9', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004637'));
insert into tap (zeile) select is(pg_temp.j('v9') ->> 'loeschbar', 'false',
  'spaetere Inventurzeile ohne Abweichung: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v9') -> 'sperren',
  jsonb_build_array(jsonb_build_object(
    'grund', 'neu_gezaehlt',
    'satz', 'zzz-test-LE-F 0,5 l wurde am ' || pg_temp.tag(now() + interval '1 minute')
            || ' um ' || pg_temp.uhr(now() + interval '1 minute')
            || ' neu gezählt. Zuerst die Inventur vom ' || pg_temp.tag(now() + interval '1 minute')
            || ', ' || pg_temp.uhr(now() + interval '1 minute') || ' löschen.')),
  'Grund neu_gezaehlt fuer F mit seinem Satz, allein');

insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('99999999-9999-4999-8999-000000004632', pg_temp.pid('anna'), 'zzz-test Nachgezählt');
insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
values ('22222222-2222-4222-8222-000000004632', 1, 'korrektur',
        '99999999-9999-4999-8999-000000004632', pg_temp.pid('anna'));

select pg_temp.rufe_als('anna', 'v10', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004637'));
insert into tap (zeile) select is(
  pg_temp.j('v10') -> 'sperren',
  jsonb_build_array(
    jsonb_build_object(
      'grund', 'neu_gezaehlt',
      'satz', 'zzz-test-LE-F 0,5 l wurde am ' || pg_temp.tag(now() + interval '1 minute')
              || ' um ' || pg_temp.uhr(now() + interval '1 minute')
              || ' neu gezählt. Zuerst die Inventur vom ' || pg_temp.tag(now() + interval '1 minute')
              || ', ' || pg_temp.uhr(now() + interval '1 minute') || ' löschen.'),
    jsonb_build_object(
      'grund', 'berichtigt',
      'satz', 'Der Bestand von zzz-test-LE-S wurde am ' || pg_temp.tag(now())
              || ' berichtigt. Dieser Einkauf lässt sich nicht mehr löschen.')),
  'dazu Grund berichtigt fuer S, ohne Groesse kein Leerzeichen');

select pg_temp.rufe_als('anna', 'l7',
  pg_temp.loeschen('eeeeeeee-eeee-4eee-8eee-000000004637', 'Probe', pg_temp.j('v10') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l7'), 'SK161', 'gesperrter Einkauf -> SK161');
insert into tap (zeile) select is(pg_temp.zeilen('eeeeeeee-eeee-4eee-8eee-000000004637'), 5,
  'E7 steht unveraendert (Kopf, zwei Positionen, zwei Bewegungen)');

-- ---------------------------------------------------------------------------
-- v_bestand_kontrolle: Zaehler gleich Summe der Bewegungen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'kontrolle_n',
  $$(select count(*) from public.v_bestand_kontrolle
      where artikel_id in (select id from public.artikel
                            where kategorie_id = '11111111-1111-4111-8111-000000004631'))$$);
select pg_temp.rufe_als('anna', 'kontrolle_ab',
  $$(select count(*) from public.v_bestand_kontrolle
      where abweichung <> 0
        and artikel_id in (select id from public.artikel
                            where kategorie_id = '11111111-1111-4111-8111-000000004631'))$$);
insert into tap (zeile) select is(pg_temp.antwort('kontrolle_n'), '3', 'Gegenprobe: die Kontrolle sieht alle drei Testgetraenke');
insert into tap (zeile) select is(pg_temp.antwort('kontrolle_ab'), '0', 'kein Testgetraenk weicht ab');

-- ---------------------------------------------------------------------------
-- Erneut buchen als angemeldete Verwalterin, nicht als Eigentuemer
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter' where id = pg_temp.pid('anna');

select pg_temp.rufe_als('anna', 'verwalter_vorschau', pg_temp.vorschau('eeeeeeee-eeee-4eee-8eee-000000004637'));
insert into tap (zeile) select is(pg_temp.wert('verwalter_vorschau'), 'SK002', 'Verwalterin: Vorschau -> SK002');

select pg_temp.rufe_als('anna', 'buchen_e2', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004632',
  pg_temp.heute() - 1,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004631","anzahl_gebinde":1,"preis_je_gebinde_cent":1300}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('buchen_e2'), 'SK164', 'die geloeschte Kennung bucht nicht erneut (SK164)');

-- Gegenprobe: Mit frischer Kennung geht derselbe Aufruf durch.
select pg_temp.rufe_als('anna', 'buchen_frisch', pg_temp.kauf('eeeeeeee-eeee-4eee-8eee-000000004630',
  pg_temp.heute() - 1,
  '[{"artikel_id":"22222222-2222-4222-8222-000000004631","anzahl_gebinde":1,"preis_je_gebinde_cent":1300}]',
  'kasse'));
insert into tap (zeile) select is(pg_temp.wert('buchen_frisch'), 'kein Fehler', 'Gegenprobe: frische Kennung bucht');

insert into tap (zeile) select is(
  (select count(*)::int from public.loeschprotokoll
    where art = 'einkauf'
      and eintrag_id in ('eeeeeeee-eeee-4eee-8eee-000000004631', 'eeeeeeee-eeee-4eee-8eee-000000004632',
                         'eeeeeeee-eeee-4eee-8eee-000000004635', 'eeeeeeee-eeee-4eee-8eee-000000004636',
                         'eeeeeeee-eeee-4eee-8eee-000000004637')),
  4, 'vier Protokollzeilen: E1, E2, E5, E6; E7 blieb gesperrt');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
