-- ---------------------------------------------------------------------------
-- public.bargeld_periode und public.gegenzeichner_auswahl — die beiden
-- Lesefunktionen, die es nur wegen nutzer_profil_eigenes_lesen gibt
-- (F-17, F-52; Etappe 7).
--
-- DIE DATEI LEERT DIE KASSENTABELLEN in ihrer eigenen Transaktion und legt die
-- Eroeffnung auf now() - 1 Mikrosekunde. Beide Funktionen bestimmen die Periode
-- selbst; ohne Leeren haenge das Ergebnis daran, was eine Handabnahme in dev
-- hinterlassen hat, und der Unveraenderlichkeitstrigger laesst kein Aufraeumen
-- hinterher zu.
--
-- DER NAME IST DER PUNKT. Eine Einbettung nutzer_profil(anzeigename) lieferte
-- fuer die Zeile der Kollegin still null. Der Fall unten bucht deshalb einen
-- Vorgang auf ein FREMDES Profil und liest ihn als Anna — ohne diese Trennung
-- waere die Zusicherung tautologisch.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000193', 'zzz-test-Kollegin Aktiv',   'benutzer', true),
       ('77777777-7777-4777-8777-000000000194', 'zzz-test-Kollege Gesperrt', 'benutzer', false);

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bargeld_periode',
  array[]::text[], 'public.bargeld_periode existiert');

insert into tap (zeile) select is_definer('public', 'bargeld_periode',
  array[]::text[],
  'sie laeuft als security definer — sonst blieben fremde Namen leer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_periode'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'bargeld_periode',
  array[]::text[], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bargeld_periode',
  array[]::text[], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Die Liste
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ohne Eroeffnung: leere Liste, kein Fehler.
do $ohne$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_periode();
    insert into ergebnis values ('ohne_periode', v_antwort);
  exception when others then
    insert into befund values ('ohne_periode', sqlstate);
  end;
  reset role;
end
$ohne$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'ohne_periode'), 0,
  'ohne Periode ist die Liste leer und kein Fehler — die Maske zeigt dort die Eroeffnung');

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000193',
        (select id from profil where name = 'anna'), now() - interval '1 microsecond', 5000);

-- Ein Vorgang der Kollegin (FREMDES Profil) und einer vor der Periode.
-- Die Entnahme traegt einen Zweck: Seit 20261124140000 ist er bei einer
-- Kassen-Entnahme Pflicht (bargeld_bewegung_zweck_pflicht).
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, zweck)
values ('dddddddd-dddd-4ddd-8ddd-000000000194', 'einlage', 2000,
        '77777777-7777-4777-8777-000000000193', 'Wechselgeld geholt', now() - interval '1 microsecond',
        null),
       ('dddddddd-dddd-4ddd-8ddd-000000000196', 'entnahme', 900,
        (select id from profil where name = 'anna'), 'vor der Periode', now() - interval '2 hours',
        'sonstiges');

-- Ein Trinkgeld OHNE Kommentar: der Altbestand von vor 3.51. Seither verlangt
-- bargeld_bewegung_kommentar_pflicht (not valid) von jeder neuen Zeile einen
-- Kommentar; die alten bleiben stehen und muessen lesbar bleiben. Vorzustand
-- wie in 280 nachstellen: die Bedingung fallen lassen, einfuegen, sie
-- wortgleich und not valid wieder anlegen.
alter table public.bargeld_bewegung drop constraint bargeld_bewegung_kommentar_pflicht;

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
values ('dddddddd-dddd-4ddd-8ddd-000000000195', 'trinkgeld', 350,
        (select id from profil where name = 'anna'), null, now() - interval '1 microsecond');

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_kommentar_pflicht
    check (kommentar is not null and length(btrim(kommentar)) >= 3)
    not valid;

-- Eine NACHGETRAGENE Tresoruebergabe: gebucht in dieser Periode, uebergeben
-- davor. Sie gehoert in die Liste, obwohl sie den Soll dieser Periode nicht
-- senkt — sonst waere der Nachtrag ein unsichtbarer Vorgang, und am Tresen
-- stuende eine Zahl ohne Erklaerung daneben (F-57).
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                     gebucht_am, uebergeben_am, nachtraeglich)
values ('dddddddd-dddd-4ddd-8ddd-000000000197', 'entnahme', 4000,
        (select id from profil where name = 'anna'), 'Abendkasse',
        now(), now() - interval '3 hours', true);

do $liste$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_periode();
    insert into ergebnis values ('liste', v_antwort);
  exception when others then
    insert into befund values ('liste', sqlstate);
  end;

  begin
    v_antwort := public.gegenzeichner_auswahl();
    insert into ergebnis values ('auswahl', v_antwort);
  exception when others then
    insert into befund values ('auswahl', sqlstate);
  end;
  reset role;
end
$liste$;

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'liste'), 3,
  'die Liste zeigt die drei Vorgaenge der Periode und nicht den davor');

-- NACH KENNUNG UND NICHT NACH STELLUNG. Zwei der Zeilen tragen denselben
-- gebucht_am; unter "order by gebucht_am desc" ist ihre Reihenfolge damit
-- offen, und eine Zusicherung auf wert -> 0 haenge daran, wie Postgres gerade
-- sortiert. Mit der dritten Zeile waere das zur Falle geworden.
create temporary view liste as
  select z from ergebnis e, jsonb_array_elements(e.wert) z where e.schluessel = 'liste';

insert into tap (zeile) select is(
  (select z ->> 'person' from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000194'),
  'zzz-test-Kollegin Aktiv',
  'und den Namen einer FREMDEN Person — genau das, was eine Einbettung still zu null machte');

insert into tap (zeile) select is(
  (select z ->> 'typ' from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000194'),
  'einlage',
  'mit Typ');

insert into tap (zeile) select is(
  (select (z ->> 'betrag_cent')::integer from liste
    where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000194'), 2000,
  'Betrag in Cent');

insert into tap (zeile) select is(
  (select z ->> 'kommentar' from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000194'),
  'Wechselgeld geholt',
  'und Kommentar');

insert into tap (zeile) select ok(
  (select z -> 'kommentar' = 'null'::jsonb from liste
    where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000195'),
  'ein Vorgang ohne Kommentar (Altbestand vor 3.51) erscheint weiter und traegt null');

-- ---------------------------------------------------------------------------
-- Die Tresoruebergabe in der Liste (F-57)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  (select (z ->> 'nachtraeglich')::boolean from liste
    where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000197'),
  'die nachgetragene Uebergabe steht in der Liste — sie fenstert auf gebucht_am, nicht auf coalesce');

insert into tap (zeile) select ok(
  (select (z ->> 'uebergeben_am')::timestamptz < (z ->> 'gebucht_am')::timestamptz from liste
    where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000197'),
  'und traegt beide Zeitpunkte, damit die Maske "uebergeben am" schreiben kann');

insert into tap (zeile) select ok(
  (select z -> 'uebergeben_am' = 'null'::jsonb and (z ->> 'nachtraeglich')::boolean = false
     from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000195'),
  'ein gewoehnlicher Bargeldvorgang traegt null und false — die Schluessel fehlen nie');

-- ---------------------------------------------------------------------------
-- Die Gegenzeichner-Auswahl
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  (select wert @> '[{"anzeigename": "zzz-test-Kollegin Aktiv"}]'::jsonb
     from ergebnis where schluessel = 'auswahl'),
  'die Auswahl nennt eine aktive fremde Person');

insert into tap (zeile) select ok(
  (select not (wert @> '[{"anzeigename": "zzz-test-Kollege Gesperrt"}]'::jsonb)
     from ergebnis where schluessel = 'auswahl'),
  'aber keine gesperrte — sie koennte nicht gegenzeichnen (SK085)');

insert into tap (zeile) select ok(
  (select not (wert @> '[{"anzeigename": "anna.tresen"}]'::jsonb)
     from ergebnis where schluessel = 'auswahl'),
  'und nicht einen selbst (F-52)');

insert into tap (zeile) select ok(
  (select not (wert -> 0 ? 'rolle' or wert -> 0 ? 'auth_user_id')
     from ergebnis where schluessel = 'auswahl'),
  'sie gibt nur Kennung und Anzeigename her, nicht Rolle oder Anmeldekonto');

-- ---------------------------------------------------------------------------
-- Bernd traegt den SK001-Fall fuer beide Funktionen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bargeld_periode();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bernd_bargeld', code);

  begin
    perform public.gegenzeichner_auswahl();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bernd_auswahl', code);
  reset role;
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_bargeld'), 'SK001',
  'bargeld_periode hat einen Guard');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_auswahl'), 'SK001',
  'gegenzeichner_auswahl auch — sonst waere die Namensliste fuer jedes Token lesbar');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
