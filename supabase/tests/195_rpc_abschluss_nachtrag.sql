-- ---------------------------------------------------------------------------
-- public.kassenabschluss_gegenzeichnen und public.kassenabschluss_korrigieren
-- (F-52 zweite Haelfte, F-53; Etappe 8).
--
-- DIE ROLLEN WERDEN IN DIESER TRANSAKTION GESETZT und fallen mit dem rollback
-- zurueck. Anna dauerhaft anzuheben ist der Griff, der die Suite rot macht.
--
-- DIE DATEI LEERT DIE KASSENTABELLEN, weil in dev seit dem 09.09.2026
-- Handabnahme-Daten liegen und der Unveraenderlichkeitstrigger kein
-- Aufraeumen hinterher zulaesst.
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

-- Eine zweite Person OHNE Anmeldekonto: sie zaehlt, damit Anna gegenzeichnen
-- kann, ohne dass Annas Fixture angefasst wird.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000195', 'zzz-test-Kollegin Zaehlt', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000195');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'public.kassenabschluss_gegenzeichnen existiert');

insert into tap (zeile) select is_definer('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie den fremden Abschluss nicht');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassenabschluss_gegenzeichnen'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'kassenabschluss_gegenzeichnen',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Zwei Abschluesse: einer von der Kollegin gezaehlt, einer von Anna selbst.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000195',
        (select id from profil where name = 'kollegin'),
        now() - interval '5 hours', now() - interval '4 hours',
        10000, 10000, 2000, 2000, 8000),
       ('88888888-8888-4888-8888-000000000196',
        (select id from profil where name = 'anna'),
        now() - interval '3 hours', now() - interval '2 hours',
        5000, 5000, 2000, 2000, 3000);

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke muss greifen.
do $benutzer$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('als_benutzer', v_code);
  reset role;
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'als_benutzer'), 'SK002',
  'ein Benutzer zeichnet nicht nachtraeglich gegen — die Lesepolicy laesst ihm ohnehin nur Zeilen durch, die er nicht zeichnen darf');

-- Ab hier ist Anna Verwalterin. NUR IN DIESER TRANSAKTION.
update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

-- Der EIGENE Abschluss: SK084 und nicht ein englisches 23514.
do $eigen$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000196');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('eigener', v_code);
  reset role;
end
$eigen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eigener'), 'SK084',
  'den eigenen Abschluss zeichnet niemand gegen — und es endet nicht in 23514');

-- Der fremde Abschluss: er wird gezeichnet.
do $fremd$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('erste', v_antwort);
  exception when others then insert into befund values ('erste', sqlstate);
  end;
  reset role;
end
$fremd$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'erste'),
  'false'::jsonb, 'die erste Unterschrift ist keine Wiederholung');

insert into tap (zeile) select is(
  (select gegenzeichner_id from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'),
  (select id from profil where name = 'anna'),
  'wer zeichnet, ist wer ruft — es gibt keinen Parameter dafuer');

insert into tap (zeile) select isnt(
  (select gegengezeichnet_am from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000195'), null,
  'Gegenzeichner und Zeitpunkt entstehen gemeinsam — die Bedingung verlangt es');

-- Dieselbe Person ein zweites Mal: idempotent, kein Fehler (N-04).
do $wieder$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    insert into ergebnis values ('zweite', v_antwort);
  exception when others then insert into befund values ('zweite', sqlstate);
  end;
  reset role;
end
$wieder$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'zweite'),
  'true'::jsonb, 'der zweite Tipp derselben Person meldet bereits gezeichnet statt zu scheitern');

insert into tap (zeile) select is(
  (select wert -> 'gegengezeichnet_am' from ergebnis where schluessel = 'zweite'),
  (select wert -> 'gegengezeichnet_am' from ergebnis where schluessel = 'erste'),
  'und liefert denselben Zeitpunkt — die Unterschrift wird nicht neu gestempelt');

-- ---------------------------------------------------------------------------
-- Eine ZWEITE Person auf denselben Abschluss: SK052, ohne Namen im Satz.
--
-- DAFUER MUSS DER AUFRUFER WIRKLICH WECHSELN, und das geht nur ueber ein
-- Profil MIT Anmeldekonto: private.aktuelle_rolle() und
-- private.aktuelles_profil_id() filtern beide auf
-- `np.auth_user_id = auth.uid()`. Ein frisch angelegtes zzz-test-Profil hat
-- keines und ist als Aufrufer unerreichbar — der Aufruf kaeme weiter von Anna,
-- die gerade selbst gezeichnet hat, und die Funktion antwortete regulaer mit
-- bereits_gezeichnet. Die Zusicherung wuerde rot, die darauf folgende
-- vakuum-gruen.
--
-- Es gibt genau ein zweites Anmeldekonto in dev: Bernd. Er ist bauartbedingt
-- gesperrt (er traegt den SK001-Fall); hier wird er IN DIESER TRANSAKTION
-- freigeschaltet und angehoben und faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = true
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $dritt$
declare v_code text; v_satz text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000195');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    get stacked diagnostics v_satz = message_text;
  end;
  insert into befund values ('dritte_code', v_code);
  insert into befund values ('dritte_satz', coalesce(v_satz, ''));
  reset role;
end
$dritt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'dritte_code'), 'SK052',
  'ein zweiter Zeichner wird abgelehnt — die Unterschrift des ersten bleibt stehen');

-- ZWEI ZUSICHERUNGEN UND NICHT EINE. Die zweite allein waere leer wahr, wenn
-- gar kein Fehler geflogen ist: coalesce(v_satz, '') schriebe '' in befund, und
-- '' enthaelt keinen Namen. Erst zusammen mit der ersten Zeile sagt sie etwas.
insert into tap (zeile) select isnt(
  (select wert from befund where schluessel = 'dritte_satz'), '',
  'und es kam ueberhaupt ein Satz an — sonst prueft die naechste Zeile nichts');

insert into tap (zeile) select ok(
  (select wert not like '%anna%' and wert not like '%zzz-test%'
     from befund where schluessel = 'dritte_satz'),
  'und der Satz nennt keine Person — sonst verriete er fremde Abschluesse');

-- ZURUECK AUF ANNA, BEVOR DER KORREKTURTEIL BEGINNT. Ohne diese Zeile wirkt
-- das spaetere "set rolle = 'admin' where id = (anna)" auf den falschen
-- Aufrufer, und jeder Korrekturfall meldete SK002 statt SK053, SK054 oder
-- seines Ergebnisses.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Ein Abschluss, den es nicht gibt: derselbe Satz, aus demselben Grund.
do $unbekannt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000999');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('unbekannt', v_code);
  reset role;
end
$unbekannt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK052',
  'unbekannt und bereits gezeichnet fallen zu einem Satz zusammen');

-- Ohne Kennung.
do $ohne$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen(null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('ohne_kennung', v_code);
  reset role;
end
$ohne$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK086',
  'ein Vorgang ohne Kennung ist SK086 (N-04)');

-- Der direkte Schreibversuch als authenticated (N-13).
do $direkt$
declare v_code text;
begin
  set local role authenticated;
  begin
    update public.kassenabschluss set gegenzeichner_id = (select id from profil where name = 'anna')
     where id = '88888888-8888-4888-8888-000000000196';
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('direkt', v_code);
  reset role;
end
$direkt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt'), '42501',
  'der direkte Schreibversuch scheitert am fehlenden Privileg, nicht an einer Pflichtspalte');
insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
