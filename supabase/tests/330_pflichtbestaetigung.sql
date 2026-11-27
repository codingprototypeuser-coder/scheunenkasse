-- ---------------------------------------------------------------------------
-- Pflichtbestaetigung von Abrechnungen (Spezifikation 3.22).
--
-- Jede ab dem Einspielen gebuchte Abrechnung wartet auf die Bestaetigung
-- durch einen anderen Verwalter oder Admin. kassenabschluss_gegenzeichnen
-- schreibt dafuer bestaetigt_von/bestaetigt_am, private.wartende_abrechnungen
-- zaehlt, was wartet, und monatsabschluss_buchen lehnt einen Monat mit
-- wartenden Abrechnungen mit SK130 ab. Gemessen wird hier: Form und Rechte,
-- der Stichtag als Zeilenmerkmal, das Bestaetigen samt Idempotenz, der Zaehler,
-- die Sperre, der Bericht, der Anteil F-68, die Namen und die Korrektur.
--
-- DIE ROLLEN WERDEN IN DIESER TRANSAKTION GESETZT und fallen mit dem rollback
-- zurueck. Anna dauerhaft anzuheben ist der Griff, der die Suite rot macht.
--
-- DIE UEBERNAHME-INVARIANTE STEHT GANZ OBEN, vor dem Leeren der Tabellen: Sie
-- misst die echten dev-Zeilen, die die Migration uebernommen hat. Danach
-- leert die Datei die Kassentabellen wie 195 und schaltet den
-- Unveraenderlichkeitstrigger auf kassenabschluss WIEDER EIN, bevor die
-- Fixturen entstehen: Das Bestaetigen soll durch die echte Sperre laufen, und
-- ein alter table nach dem ersten insert scheiterte an den aufgeschobenen
-- Bedingungstriggern (pending trigger events).
--
-- ALLE FIXTURDATEN STEHEN IM FEBRUAR UND MAERZ 2024, vor dem Projektbeginn.
-- Dort liegt kein Monatsbericht; die Datei sichert das vorab zu.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- ---------------------------------------------------------------------------
-- Die Uebernahme, an den echten Zeilen in dev
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenabschluss
    where gegenzeichner_id is not null
      and gegengezeichnet_am <> abgeschlossen_am
      and (bestaetigt_von is distinct from gegenzeichner_id
           or bestaetigt_am is distinct from gegengezeichnet_am)),
  0,
  'jede nachtraegliche Gegenzeichnung des Bestands steht als Bestaetigung da, mit Person und Zeitpunkt');

insert into tap (zeile) select diag(
  'Zeilen, die die Uebernahme-Invariante getragen haben: '
  || (select count(*) from public.kassenabschluss
       where gegenzeichner_id is not null
         and gegengezeichnet_am <> abgeschlossen_am)::text);

-- ---------------------------------------------------------------------------
-- Fixturen. Trigger JE NAME abschalten (Hausform aus 195), leeren, und den
-- auf kassenabschluss sofort wieder einschalten.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

alter table public.kassenabschluss enable trigger kassenabschluss_unveraenderlich;

insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2024-02'),
  0,
  'fuer 2024-02 liegt noch kein Monatsbericht, sonst mass jede Erzeugung unten eine Fassung 2');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Eine zweite Person OHNE Anmeldekonto: Sie rechnet ab, damit Anna bestaetigen
-- kann, ohne dass Annas Fixture angefasst wird.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000330', 'zzz-test-Kollegin Rechnet Ab', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000330');

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('k1', '88888888-8888-4888-8888-000000000301'),
  ('k2', '88888888-8888-4888-8888-000000000302'),
  ('k3', '88888888-8888-4888-8888-000000000303'),
  ('k4', '88888888-8888-4888-8888-000000000304'),
  ('k5', '88888888-8888-4888-8888-000000000305'),
  ('k6', '88888888-8888-4888-8888-000000000306'),
  ('k7', '88888888-8888-4888-8888-000000000307'),
  ('k8', '88888888-8888-4888-8888-000000000308');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

-- k1: OHNE die Spalte bestaetigung_pflichtig. Die Vorgabe ist der Stichtag.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'k1'), (select id from profil where name = 'kollegin'),
        '2024-02-10 18:00+01', '2024-02-10 23:00+01', 0, 0, 0, 0, 0, '2024-02-10 23:05+01');

-- k2: beim Abrechnen von Anna mitgezaehlt (gegengezeichnet_am = abgeschlossen_am).
insert into public.kassenabschluss
  (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am, zeitraum_von, zeitraum_bis,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
   abgeschlossen_am)
values ((select id from kennung where name = 'k2'), (select id from profil where name = 'kollegin'),
        (select id from profil where name = 'anna'), '2024-02-17 23:05+01',
        '2024-02-17 18:00+01', '2024-02-17 23:00+01', 0, 0, 0, 0, 0, '2024-02-17 23:05+01');

-- k3 und k7: vor der Pflicht.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ((select id from kennung where name = 'k3'), (select id from profil where name = 'kollegin'),
        '2024-02-24 18:00+01', '2024-02-24 23:00+01', 0, 0, 0, 0, 0, '2024-02-24 23:05+01', false),
       ((select id from kennung where name = 'k7'), (select id from profil where name = 'kollegin'),
        '2024-02-03 18:00+01', '2024-02-03 23:00+01', 0, 0, 0, 0, 0, '2024-02-03 23:05+01', false);

-- k4 ueber die Monatsgrenze (zaehlt zum Februar, zeitraum_von), k5 im Maerz,
-- k6 Annas eigene im Maerz.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'k4'), (select id from profil where name = 'kollegin'),
        '2024-02-29 23:30+01', '2024-03-01 02:00+01', 0, 0, 0, 0, 0, '2024-03-01 02:05+01'),
       ((select id from kennung where name = 'k5'), (select id from profil where name = 'kollegin'),
        '2024-03-09 18:00+01', '2024-03-09 23:00+01', 0, 0, 0, 0, 0, '2024-03-09 23:05+01'),
       ((select id from kennung where name = 'k6'), (select id from profil where name = 'anna'),
        '2024-03-16 18:00+01', '2024-03-16 23:00+01', 0, 0, 0, 0, 0, '2024-03-16 23:05+01');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_column('public', 'kassenabschluss', 'bestaetigung_pflichtig',
  'kassenabschluss traegt bestaetigung_pflichtig');
insert into tap (zeile) select has_column('public', 'kassenabschluss', 'bestaetigt_von',
  'kassenabschluss traegt bestaetigt_von');
insert into tap (zeile) select has_column('public', 'kassenabschluss', 'bestaetigt_am',
  'kassenabschluss traegt bestaetigt_am');
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'bestaetigung_pflichtig',
  'die Sicht traegt bestaetigung_pflichtig');
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'bestaetigt_von',
  'die Sicht traegt bestaetigt_von');
insert into tap (zeile) select has_column('public', 'v_kassenabschluss_stand', 'bestaetigt_am',
  'die Sicht traegt bestaetigt_am');

-- Spaltenweise Rechte (Form wie 200): ohne grant select faellt die Sicht unter
-- security_invoker zur Laufzeit in 42501.
insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenabschluss'
      and grantee = 'authenticated' and privilege_type = 'SELECT'
      and column_name in ('bestaetigung_pflichtig', 'bestaetigt_von', 'bestaetigt_am')),
  3,
  'authenticated darf alle drei Bestaetigungsspalten lesen, sonst faellt die Sicht in 42501');

insert into tap (zeile) select col_not_null('public', 'kassenabschluss', 'bestaetigung_pflichtig',
  'bestaetigung_pflichtig ist nie null: eine Zeile ist pflichtig oder nicht');

insert into tap (zeile) select col_default_is('public', 'kassenabschluss', 'bestaetigung_pflichtig',
  'true'::text,
  'die Vorgabe ist true: jede kuenftige Abrechnung ist pflichtig, ohne dass ein Rumpf es sagen muss');

insert into tap (zeile) select ok(
  exists (select 1 from pg_catalog.pg_constraint c
           where c.conrelid = 'public.kassenabschluss'::regclass
             and c.conname = 'kassenabschluss_bestaetigung_vollstaendig'),
  'die Bedingung kassenabschluss_bestaetigung_vollstaendig besteht');

insert into tap (zeile) select ok(
  exists (select 1 from pg_catalog.pg_constraint c
           where c.conrelid = 'public.kassenabschluss'::regclass
             and c.conname = 'kassenabschluss_bestaetiger_ist_zweiter'),
  'die Bedingung kassenabschluss_bestaetiger_ist_zweiter besteht');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_kassenabschluss_stand'),
  'v_kassenabschluss_stand traegt security_invoker = true, sonst umginge sie RLS still');

insert into tap (zeile) select has_function('public', 'abrechnungen_wartend_im_monat',
  array['text'], 'public.abrechnungen_wartend_im_monat existiert');

insert into tap (zeile) select is_definer('public', 'abrechnungen_wartend_im_monat',
  array['text'], 'sie laeuft als security definer, sonst saehe sie fremde Abrechnungen nicht');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'abrechnungen_wartend_im_monat'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'abrechnungen_wartend_im_monat',
  array['text'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'abrechnungen_wartend_im_monat',
  array['text'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

insert into tap (zeile) select function_privs_are('private', 'wartende_abrechnungen',
  array['text'], 'anon', array[]::text[], 'anon ruft den privaten Zaehler nicht');

insert into tap (zeile) select function_privs_are('private', 'wartende_abrechnungen',
  array['text'], 'authenticated', array[]::text[],
  'authenticated ruft den privaten Zaehler nicht, nur die beiden definer-Funktionen tun es');

-- ---------------------------------------------------------------------------
-- Fall 1: Der Stichtag ist die Vorgabe.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select bestaetigung_pflichtig from public.kassenabschluss
    where id = (select id from kennung where name = 'k1')),
  true,
  'eine ohne die Spalte gebuchte Abrechnung ist pflichtig: die Vorgabe ist der Stichtag');

-- ---------------------------------------------------------------------------
-- Fall 2: Zaehler und Bestaetigen in der ersten Runde.
-- ---------------------------------------------------------------------------

-- Bernd ist bauartbedingt gesperrt.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $gesperrt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000301');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt', v_code);
  reset role;
end
$gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt'), 'SK001',
  'ein gesperrtes Konto bestaetigt nicht');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer: die Rollenschranke des Zaehlers.
do $benutzer$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abrechnungen_wartend_im_monat('2024-02');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('zaehler_benutzer', v_code);
  reset role;
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zaehler_benutzer'), 'SK002',
  'ein Benutzer fragt den Zaehler nicht ab, dieselbe Schranke wie beim Erzeugen');

-- Ab hier ist Anna Verwalterin. NUR IN DIESER TRANSAKTION.
update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

do $zaehler$
declare v_n integer;
begin
  set local role authenticated;
  begin
    v_n := public.abrechnungen_wartend_im_monat('2024-02');
    insert into befund values ('zaehler_feb', v_n::text);
  exception when others then insert into befund values ('zaehler_feb', sqlstate);
  end;
  begin
    v_n := public.abrechnungen_wartend_im_monat('2024-03');
    insert into befund values ('zaehler_maerz', v_n::text);
  exception when others then insert into befund values ('zaehler_maerz', sqlstate);
  end;
  reset role;
end
$zaehler$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zaehler_feb'), '3',
  'im Februar warten drei: k1, k2 (mitgezaehlt, aber unbestaetigt) und k4 ueber die Monatsgrenze');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zaehler_maerz'), '2',
  'im Maerz warten zwei: k5 und Annas eigene k6; k4 zaehlt nach zeitraum_von zum Februar');

do $form$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abrechnungen_wartend_im_monat('2024-13');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('zaehler_13', v_code);
  begin
    perform public.abrechnungen_wartend_im_monat(null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('zaehler_null', v_code);
  reset role;
end
$form$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zaehler_13'), 'SK101',
  'ein Monat 13 ist SK101, dieselbe Formpruefung wie beim Erzeugen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zaehler_null'), 'SK101',
  'ohne Monat ebenfalls SK101');

-- ---------------------------------------------------------------------------
-- Fall 3: Die Sperre der Monatsabrechnung.
-- ---------------------------------------------------------------------------

do $sperre$
declare v_code text; v_satz text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen('88888888-8888-4888-8888-0000000003a1', '2024-02');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    get stacked diagnostics v_satz = message_text;
  end;
  insert into befund values ('sperre_code', v_code);
  insert into befund values ('sperre_satz', coalesce(v_satz, ''));
  reset role;
end
$sperre$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sperre_code'), 'SK130',
  'ein Monat mit wartenden Abrechnungen wird nicht erzeugt: SK130');

insert into tap (zeile) select ok(
  (select wert like 'In diesem Monat warten noch 3 Abrechnungen auf Bestätigung.%'
     from befund where schluessel = 'sperre_satz'),
  'und der Satz nennt die Zahl in der Mehrzahl');

insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2024-02'), 0,
  'danach steht fuer 2024-02 keine Zeile da');

-- ---------------------------------------------------------------------------
-- Fall 4: Anna bestaetigt k1.
-- ---------------------------------------------------------------------------

do $erste$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000301');
    insert into ergebnis values ('erste', v_antwort);
  exception when others then insert into befund values ('erste', sqlstate);
  end;
  reset role;
end
$erste$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'erste'),
  'false'::jsonb, 'die erste Bestaetigung ist keine Wiederholung');

insert into tap (zeile) select is(
  (select array_agg(s order by s) from jsonb_object_keys(
     (select wert from ergebnis where schluessel = 'erste')) as s),
  array['abschluss_id', 'bereits_gezeichnet', 'bestaetigt_am'],
  'die Antwort traegt genau die drei zugesagten Schluessel, gegengezeichnet_am entfaellt');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000301'),
  (select id from profil where name = 'anna'),
  'wer bestaetigt, ist wer ruft');

insert into tap (zeile) select isnt(
  (select bestaetigt_am from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000301'), null,
  'Person und Zeitpunkt entstehen gemeinsam');

insert into tap (zeile) select ok(
  (select gegenzeichner_id is null and gegengezeichnet_am is null
     from public.kassenabschluss where id = '88888888-8888-4888-8888-000000000301'),
  'das Mitzaehlen bleibt unberuehrt: gegenzeichner_id und gegengezeichnet_am bleiben null');

-- ---------------------------------------------------------------------------
-- Fall 5: Anna bestaetigt k2, die sie selbst mitgezaehlt hat.
-- ---------------------------------------------------------------------------

do $mitgezaehlt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000302');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('mitgezaehlt', v_code);
  reset role;
end
$mitgezaehlt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'mitgezaehlt'), 'kein Fehler',
  'wer mitgezaehlt hat, darf als Verwalter bestaetigen (bisher SK052)');

insert into tap (zeile) select ok(
  (select gegenzeichner_id = (select id from profil where name = 'anna')
          and gegengezeichnet_am = '2024-02-17 23:05+01'::timestamptz
     from public.kassenabschluss where id = '88888888-8888-4888-8888-000000000302'),
  'das Mitzaehlen bleibt stehen, wie es war');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000302'),
  (select id from profil where name = 'anna'),
  'und die Bestaetigung steht daneben');

-- ---------------------------------------------------------------------------
-- Fall 6: k3 vor der Pflicht laesst sich trotzdem bestaetigen.
-- ---------------------------------------------------------------------------

do $vorher$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000303');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('vorher', v_code);
  reset role;
end
$vorher$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'vorher'), 'kein Fehler',
  'eine Abrechnung vor der Pflicht laesst sich bestaetigen, sie muss es nur nicht');

-- ---------------------------------------------------------------------------
-- Fall 7: die eigene Abrechnung.
-- ---------------------------------------------------------------------------

do $eigen$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000306');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('eigen', v_code);
  reset role;
end
$eigen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eigen'), 'SK084',
  'die eigene Abrechnung bestaetigt niemand selbst, und es endet nicht in 23514');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000306'),
  null::uuid, 'und bestaetigt_von bleibt leer');

-- ---------------------------------------------------------------------------
-- Fall 8: Wiederholung derselben Person.
-- ---------------------------------------------------------------------------

do $wieder$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000301');
    insert into ergebnis values ('wieder', v_antwort);
  exception when others then insert into befund values ('wieder', sqlstate);
  end;
  reset role;
end
$wieder$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gezeichnet' from ergebnis where schluessel = 'wieder'),
  'true'::jsonb, 'der zweite Tipp derselben Person meldet bereits bestaetigt');

insert into tap (zeile) select is(
  (select wert -> 'bestaetigt_am' from ergebnis where schluessel = 'wieder'),
  (select wert -> 'bestaetigt_am' from ergebnis where schluessel = 'erste'),
  'und liefert denselben Zeitpunkt, die Bestaetigung wird nicht neu gestempelt');

-- ---------------------------------------------------------------------------
-- Fall 9: Eine zweite Person auf dieselbe Abrechnung.
-- Bernd wird IN DIESER TRANSAKTION freigeschaltet und angehoben.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = true
 where id = (select id from profil where name = 'bernd');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $zweiter$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000301');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('zweiter', v_code);
  reset role;
end
$zweiter$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zweiter'), 'SK052',
  'eine zweite Bestaetigung durch eine andere Person wird abgelehnt');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = '88888888-8888-4888-8888-000000000301'),
  (select id from profil where name = 'anna'),
  'die Bestaetigung der ersten bleibt stehen');

-- Zurueck auf Anna (wie 195).
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Fall 10: Nur noch k4 wartet: der Satz in der Einzahl.
-- ---------------------------------------------------------------------------

do $einzahl$
declare v_code text; v_satz text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen('88888888-8888-4888-8888-0000000003a2', '2024-02');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    get stacked diagnostics v_satz = message_text;
  end;
  insert into befund values ('einzahl_code', v_code);
  insert into befund values ('einzahl_satz', coalesce(v_satz, ''));
  reset role;
end
$einzahl$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einzahl_code'), 'SK130',
  'eine einzige wartende Abrechnung sperrt den Monat ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einzahl_satz'),
  'In diesem Monat wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.',
  'und der Satz steht in der Einzahl, wortgleich');

-- ---------------------------------------------------------------------------
-- Fall 11: Bestaetigung, Bericht und Anteil.
-- ---------------------------------------------------------------------------

do $namen$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.abschluss_beteiligte('88888888-8888-4888-8888-000000000301');
    insert into ergebnis values ('namen', v_antwort);
  exception when others then insert into befund values ('namen', sqlstate);
  end;
  reset role;
end
$namen$;

-- An k1 haengt Anna nur ueber bestaetigt_von: kein Mitzaehlen, keine Korrektur.
insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements(
            (select wert from ergebnis where schluessel = 'namen')) e
           where (e ->> 'id')::uuid = (select id from profil where name = 'anna')),
  'die Namen an k1 nennen die bestaetigende Person');

do $sicht$
declare v_pflichtig boolean; v_von uuid; v_am timestamptz;
begin
  set local role authenticated;
  begin
    select s.bestaetigung_pflichtig, s.bestaetigt_von, s.bestaetigt_am
      into v_pflichtig, v_von, v_am
      from public.v_kassenabschluss_stand s
     where s.id = '88888888-8888-4888-8888-000000000301';
    insert into befund values ('sicht_code', 'kein Fehler');
    insert into befund values ('sicht_von', coalesce(v_von::text, ''));
    insert into befund values ('sicht_pflichtig', coalesce(v_pflichtig::text, ''));
  exception when others then insert into befund values ('sicht_code', sqlstate);
  end;
  reset role;
end
$sicht$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sicht_code'), 'kein Fehler',
  'authenticated liest die drei Spalten ueber die Sicht ohne 42501');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sicht_von'),
  (select id::text from profil where name = 'anna'),
  'die Sicht zeigt, wer bestaetigt hat');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sicht_pflichtig'), 'true',
  'und dass k1 pflichtig ist');

do $k4$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_gegenzeichnen('88888888-8888-4888-8888-000000000304');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('k4', v_code);
  reset role;
end
$k4$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'k4'), 'kein Fehler',
  'Anna bestaetigt k4 ueber die Monatsgrenze');

do $bericht$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.monatsabschluss_buchen('88888888-8888-4888-8888-0000000003a3', '2024-02');
    insert into ergebnis values ('bericht', v_antwort);
  exception when others then insert into befund values ('bericht', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$bericht$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gebucht' from ergebnis where schluessel = 'bericht'),
  'false'::jsonb, 'ist alles bestaetigt, entsteht der Bericht');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bericht'), null,
  'und ohne Fehler');

create temporary table merkmal as
select e ->> 'kassenabschluss_id' as id, (e ->> 'gegengezeichnet')::boolean as gegengezeichnet
  from ergebnis r, jsonb_array_elements(r.wert -> 'kassenabschluesse') e
 where r.schluessel = 'bericht';

insert into tap (zeile) select is(
  (select gegengezeichnet from merkmal where id = '88888888-8888-4888-8888-000000000301'), true,
  'k1, nur bestaetigt, zaehlt im Bericht als mit zweiter Person');
insert into tap (zeile) select is(
  (select gegengezeichnet from merkmal where id = '88888888-8888-4888-8888-000000000303'), true,
  'k3, vor der Pflicht und bestaetigt, ebenso');
insert into tap (zeile) select is(
  (select gegengezeichnet from merkmal where id = '88888888-8888-4888-8888-000000000304'), true,
  'k4, ueber die Monatsgrenze und bestaetigt, ebenso');
insert into tap (zeile) select is(
  (select gegengezeichnet from merkmal where id = '88888888-8888-4888-8888-000000000302'), true,
  'k2, mitgezaehlt, ebenso');
insert into tap (zeile) select is(
  (select gegengezeichnet from merkmal where id = '88888888-8888-4888-8888-000000000307'), false,
  'k7, vor der Pflicht und ohne zweite Person, nicht');

do $anteil$
declare v_gesamt bigint; v_zweite bigint;
begin
  set local role authenticated;
  begin
    select a.anzahl_gesamt, a.anzahl_gegengezeichnet into v_gesamt, v_zweite
      from public.auswertung_gegenzeichnung('2024-02-01 00:00+01', '2024-03-01 00:00+01') a;
    insert into befund values ('anteil', v_gesamt::text || '/' || v_zweite::text);
  exception when others then insert into befund values ('anteil', sqlstate);
  end;
  reset role;
end
$anteil$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anteil'), '5/4',
  'der Anteil F-68 zaehlt fuenf Abrechnungen im Februar, vier mit zweiter Person');

-- ---------------------------------------------------------------------------
-- Fall 12: spaete Ankunft und Neuerzeugung.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'k8'), (select id from profil where name = 'kollegin'),
        '2024-02-05 18:00+01', '2024-02-05 23:00+01', 0, 0, 0, 0, 0, '2024-02-05 23:05+01');

do $wiederholung$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.monatsabschluss_buchen('88888888-8888-4888-8888-0000000003a3', '2024-02');
    insert into ergebnis values ('wiederholung', v_antwort);
  exception when others then insert into befund values ('wiederholung', sqlstate);
  end;
  reset role;
end
$wiederholung$;

insert into tap (zeile) select is(
  (select wert -> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholung'),
  'true'::jsonb, 'dieselbe Kennung nach spaeter Ankunft meldet bereits gebucht und nicht SK130');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung'), null,
  'und ohne Fehler');

do $neu$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen('88888888-8888-4888-8888-0000000003a4', '2024-02');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('neu', v_code);
  reset role;
end
$neu$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'neu'), 'SK130',
  'eine Neuerzeugung ohne Begruendung bekommt SK130 vor SK102');

-- ---------------------------------------------------------------------------
-- Fall 13: Eine Admin-Korrektur aendert an der Bestaetigung nichts.
-- ---------------------------------------------------------------------------

insert into befund
select 'vor_korrektur', bestaetigt_von::text || '|' || bestaetigt_am::text
  from public.kassenabschluss where id = '88888888-8888-4888-8888-000000000301';

update public.nutzer_profil set rolle = 'admin'
 where id = (select id from profil where name = 'anna');

do $korrektur$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.kassenabschluss_korrigieren(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000330',
      '88888888-8888-4888-8888-000000000301',
      'soll_cent', 100, 'Die Bestätigung bleibt dabei stehen.');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('korrektur', v_code);
  reset role;
end
$korrektur$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'korrektur'), 'kein Fehler',
  'die Admin-Korrektur geht durch');

insert into tap (zeile) select is(
  (select bestaetigt_von::text || '|' || bestaetigt_am::text
     from public.kassenabschluss where id = '88888888-8888-4888-8888-000000000301'),
  (select wert from befund where schluessel = 'vor_korrektur'),
  'und bestaetigt_von und bestaetigt_am von k1 bleiben unveraendert');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
