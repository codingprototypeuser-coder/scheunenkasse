-- ---------------------------------------------------------------------------
-- Die Kassenperiode — private.abschluss_periode und
-- public.kassenabschluss_periode (F-50, F-55; Etappe 7).
--
-- DIESE DATEI LEERT DIE DREI KASSENTABELLEN IN IHRER EIGENEN TRANSAKTION.
-- Der Periodenbeginn ist eine Funktion des GESAMTEN Tabelleninhalts: Sie liest
-- den juengsten Abschluss und die juengste Eroeffnung, gleich wie alt sie sind.
-- Solange dev leer ist, waere ein Test ohne Leeren gruen; sobald die erste
-- Handabnahme eine Eroeffnung hinterlaesst, waere er still falsch — und die
-- Zeile liesse sich nicht mehr wegraeumen, weil der Unveraenderlichkeitstrigger
-- delete abweist. Deshalb: Trigger abschalten, leeren, messen, zurueckrollen.
-- Das rollback nimmt beides zurueck, DDL ist in Postgres transaktional; am
-- 09.09.2026 nachgemessen (Trigger danach wieder tgenabled = 'O', Zeilen
-- unveraendert).
--
-- DIE ZAEHLFAELLE HAENGEN IHRE PERIODE IN DIE ZUKUNFT. anzahl_bons zaehlt
-- ohne obere Grenze alles ab dem Periodenbeginn — mit einem Beginn in der
-- Vergangenheit zaehlte die Zusicherung jeden Bon mit, den eine Handabnahme
-- spaeter anlegt. In der Zukunft kann kein echter Bon liegen: public.kassieren
-- weist eine Geraetezeit mehr als fuenf Minuten voraus mit SK030 ab. Die
-- Immunitaet ist damit zugesichert und nicht bloss wahrscheinlich.
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Siehe README.md.
--
-- DIE KENNUNGEN AUF EINEN BLICK:
--
--   Eroeffnung  aaaaaaaa-aaaa-4aaa-8aaa-0000000001..
--     90 die frueheste     91 die spaetere     92 die gleichstaendige
--     93 die kuenftige (Zaehlfaelle)
--   Abschluss   bbbbbbbb-bbbb-4bbb-8bbb-0000000001..
--     90 der erste         91 der gleichstaendige
--   Bon         88888888-8888-4888-8888-0000000001..
--     90 91 kuenftige Bons     Bargeld dddddddd-…-190
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'abschluss_periode',
  array[]::text[], 'private.abschluss_periode existiert');

insert into tap (zeile) select function_privs_are('private', 'abschluss_periode',
  array[]::text[], 'authenticated', array[]::text[],
  'authenticated darf den privaten Helfer NICHT aufrufen — er umgeht jede Zeilenpolicy');

insert into tap (zeile) select function_privs_are('private', 'abschluss_periode',
  array[]::text[], 'anon', array[]::text[],
  'anon erst recht nicht');

insert into tap (zeile) select has_function('public', 'kassenabschluss_periode',
  array[]::text[], 'public.kassenabschluss_periode existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_periode',
  array[]::text[],
  'sie laeuft als security definer — bon_lesen zeigt einem Benutzer sonst nur die eigenen Bons');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_periode'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_periode',
  array[]::text[], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_periode',
  array[]::text[], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen — abschliessen duerfen laut Abschnitt 3 auch Benutzer');

-- ---------------------------------------------------------------------------
-- Die Tabellen leeren. Ab hier ist der Periodenbeginn vollstaendig bestimmt
-- durch das, was diese Datei selbst anlegt.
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

-- Fall 0: weder Abschluss noch Eroeffnung.
do $leer$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('leer', v_antwort);
  exception when others then
    insert into befund values ('leer', sqlstate);
  end;
  reset role;
end
$leer$;

insert into tap (zeile) select is(
  (select wert ->> 'hat_vorgaenger' from ergebnis where schluessel = 'leer'), 'false',
  'ohne Abschluss und ohne Eroeffnung gibt es keinen Vorgaenger (F-55)');

insert into tap (zeile) select ok(
  (select wert -> 'zeitraum_von' from ergebnis where schluessel = 'leer') is null,
  'und keinen Zeitraumbeginn — ein Sollbestand waere hier erfunden');

-- Fall a: nur eine Eroeffnung.
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000190',
        (select id from profil where name = 'anna'), now() - interval '3 hours', 5000);

do $nur_eroeffnung$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('nur_eroeffnung', v_antwort);
  exception when others then
    insert into befund values ('nur_eroeffnung', sqlstate);
  end;
  reset role;
end
$nur_eroeffnung$;

insert into tap (zeile) select is(
  (select (wert ->> 'zeitraum_von')::timestamptz from ergebnis where schluessel = 'nur_eroeffnung'),
  now() - interval '3 hours',
  'ohne Abschluss beginnt die Periode an der Eroeffnung');

insert into tap (zeile) select is(
  (select (wert ->> 'wechselgeld_start_cent')::integer from ergebnis where schluessel = 'nur_eroeffnung'),
  5000,
  'und das Anfangswechselgeld kommt aus derselben Quelle — der Eroeffnung');

-- Fall b: ein Abschluss, der SPAETER endet als die Eroeffnung beginnt.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000190',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        5000, 5000, 5000, 4000, 1000);
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000190', 5000, 1);

do $abschluss_spaeter$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('abschluss_spaeter', v_antwort);
  exception when others then
    insert into befund values ('abschluss_spaeter', sqlstate);
  end;
  reset role;
end
$abschluss_spaeter$;

insert into tap (zeile) select is(
  (select (wert ->> 'zeitraum_von')::timestamptz from ergebnis where schluessel = 'abschluss_spaeter'),
  now() - interval '2 hours',
  'der spaetere von beiden gewinnt — hier der Abschluss');

insert into tap (zeile) select is(
  (select (wert ->> 'wechselgeld_start_cent')::integer from ergebnis where schluessel = 'abschluss_spaeter'),
  4000,
  'und das Wechselgeld kommt aus DERSELBEN Quelle: dem Restbetrag des Abschlusses');

-- Fall c: eine Eroeffnung NACH dem Abschluss.
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000191',
        (select id from profil where name = 'anna'), now() - interval '1 hour', 7000);

do $eroeffnung_spaeter$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('eroeffnung_spaeter', v_antwort);
  exception when others then
    insert into befund values ('eroeffnung_spaeter', sqlstate);
  end;
  reset role;
end
$eroeffnung_spaeter$;

insert into tap (zeile) select is(
  (select (wert ->> 'zeitraum_von')::timestamptz from ergebnis where schluessel = 'eroeffnung_spaeter'),
  now() - interval '1 hour',
  'und andersherum genauso — hier die Eroeffnung');

insert into tap (zeile) select is(
  (select (wert ->> 'wechselgeld_start_cent')::integer from ergebnis where schluessel = 'eroeffnung_spaeter'),
  7000,
  'mitsamt ihrem gezaehlten Wechselgeld');

-- Fall d: GLEICHSTAND. Eine frisch gezaehlte Kasse ist die staerkere Aussage
-- als ein fortgeschriebener Restbetrag — die Eroeffnung gewinnt.
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000192',
        (select id from profil where name = 'anna'), now() - interval '30 minutes', 9000);
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000191',
        (select id from profil where name = 'anna'),
        now() - interval '90 minutes', now() - interval '30 minutes',
        5000, 5000, 7000, 6000, -1000);
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000191', 5000, 1);

do $gleichstand$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('gleichstand', v_antwort);
  exception when others then
    insert into befund values ('gleichstand', sqlstate);
  end;
  reset role;
end
$gleichstand$;

insert into tap (zeile) select is(
  (select (wert ->> 'wechselgeld_start_cent')::integer from ergebnis where schluessel = 'gleichstand'),
  9000,
  'bei Gleichstand gewinnt die Eroeffnung — eine frisch gezaehlte Kasse sticht einen Restbetrag');

-- ---------------------------------------------------------------------------
-- Die Anzahlen, und dass der Soll NICHT genannt wird.
-- Die Periode liegt in der Zukunft: dort kann kein echter Bon liegen (SK030).
-- ---------------------------------------------------------------------------

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000193',
        (select id from profil where name = 'anna'), now() + interval '1 hour', 2500);

insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-000000000190',
        private.naechste_bonnummer(extract(year from now() + interval '2 hours')::integer),
        extract(year from now() + interval '2 hours')::integer,
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        1000, now() + interval '2 hours', now()),
       ('88888888-8888-4888-8888-000000000191',
        private.naechste_bonnummer(extract(year from now() + interval '2 hours')::integer),
        extract(year from now() + interval '2 hours')::integer,
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        2000, now() + interval '2 hours', now());

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, kommentar)
values ('dddddddd-dddd-4ddd-8ddd-000000000190', 'trinkgeld', 250,
        (select id from profil where name = 'anna'), now() + interval '2 hours', 'vom Stammtisch');

do $zaehlen$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_periode();
    insert into ergebnis values ('zaehlen', v_antwort);
  exception when others then
    insert into befund values ('zaehlen', sqlstate);
  end;
  reset role;
end
$zaehlen$;

insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_bons')::integer from ergebnis where schluessel = 'zaehlen'), 2,
  'die Anzahl der Bons der Periode steht im Kopf');

insert into tap (zeile) select is(
  (select (wert ->> 'anzahl_bargeld')::integer from ergebnis where schluessel = 'zaehlen'), 1,
  'die Anzahl der Bargeldvorgaenge auch');

insert into tap (zeile) select ok(
  (select wert -> 'soll_cent' from ergebnis where schluessel = 'zaehlen') is null,
  'die lesende Funktion nennt den Soll NICHT — wer ihn vor dem Zaehlen sieht, zaehlt auf ihn hin');

insert into tap (zeile) select ok(
  (select not (wert ? 'ist_cent' or wert ? 'differenz_cent')
     from ergebnis where schluessel = 'zaehlen'),
  'und auch sonst keine Zahl, aus der er sich zurueckrechnen liesse');

-- ---------------------------------------------------------------------------
-- Bernd ist deaktiviert und traegt den SK001-Fall.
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
    perform public.kassenabschluss_periode();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 — auch die lesende Funktion hat einen Guard');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
