-- ---------------------------------------------------------------------------
-- Mails aus der App (Spezifikation 3.23): Postausgang, Trigger, Abholen,
-- Quittieren, Angleich des Schalters, Vault-Helfer und Zeitplan.
--
-- Gemessen wird hier, was die Datenbank allein entscheidet: wer eine Mail
-- bekommt (Empfaenger zum Zeitpunkt der Buchung, ohne die abrechnende
-- Person), dass eine Buchung nie am Mailversand scheitert, wann eine Zeile
-- faellig ist, wie sie ohne Versand geschlossen wird und dass nur
-- service_role abholt und quittiert. Die Funktion mail-versand entscheidet
-- nichts; ihre Tests stehen in supabase/functions/mail-versand/.
--
-- AUSGANGSLAGE LEEREN: Gleich nach begin werden der Postausgang geleert und
-- alle Schalter ausgeschaltet. Sonst zaehlten echte dev-Zeilen mit (etwa aus
-- der Probe in Task 6), und die Faelle ueber die ganze Tabelle wuerden rot,
-- ohne dass sich Code aendert.
--
-- DAS ZIEL WIRD AUSGETAUSCHT: private.mail_versand_ziel liefert in dieser
-- Transaktion eine Test-URL und den Schluessel 'pgtap'. Kein Fall haengt an
-- echten Vault-Eintraegen. pg_net sendet erst nach dem Commit (Doku
-- database/extensions/pg_net: "HTTP requests are not started until the
-- transaction is committed"), der rollback verwirft die Warteschlange.
--
-- DIE ROLLEN WERDEN NUR IN DIESER TRANSAKTION GESETZT (Memory "Rolle anheben
-- macht pgTAP rot"). Fixturen im April 2024, vor dem Projektbeginn.
--
-- WER net UND cron ERREICHT (F15, gemessen am 27.11.2026): cron ist fuer anon
-- und authenticated zu, weil sie kein USAGE auf dem Schema haben; das prueft
-- diese Datei mit einem echten select. net dagegen ist per Supabase-Vorgabe
-- offen: USAGE auf dem Schema fuer anon/authenticated, volle Rechte fuer
-- PUBLIC auf net.http_request_queue und net._http_response, EXECUTE auf
-- net.http_post, alles vergeben von supabase_admin. postgres kann das nicht
-- entziehen (ein revoke laeuft ohne Fehler und aendert nichts). Der Waechter
-- ist, dass anon und authenticated keinen SQL-Weg dorthin haben: PostgREST
-- bedient nur db_schema = public,graphql_public (PGRST106 fuer net und cron),
-- und pg_graphql ist nicht eingeschaltet. Diese Einstellung liegt in der
-- Management-API und nicht in der Datenbank; aus SQL gibt es kein
-- verlaessliches Signal dafuer. Geprueft wird sie von scripts/mail-konfig.mjs
-- (Task 6). Die diag-Zeile unten haelt den gemessenen Stand fest.
-- ---------------------------------------------------------------------------

begin;

delete from private.mail_ausgang;
update public.nutzer_profil set mails_empfangen = false;

create or replace function private.mail_versand_ziel(out url text, out schluessel text)
language sql
stable
security definer
set search_path = ''
as $$
  select 'https://mail-versand.test.invalid/functions/v1/mail-versand'::text, 'pgtap'::text
$$;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- ---------------------------------------------------------------------------
-- Fixturen: Kassentabellen leeren (Hausform aus 195/330), Profile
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
  (select count(*)::integer from public.monatsabschluss where monat = '2024-04'),
  0,
  'fuer 2024-04 liegt noch kein Monatsbericht, sonst kollidierte T7 mit einer echten Fassung');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Eine Person OHNE Anmeldekonto rechnet ab (wie 330).
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000340', 'zzz-test-Kollegin Rechnet Ab', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000340');

-- Anna Admin, Bernd Verwalter, beide Empfaenger. NUR IN DIESER TRANSAKTION.
update public.nutzer_profil
   set rolle = 'admin', aktiv = true, email = 'anna.mail@example.org', mails_empfangen = true
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set rolle = 'verwalter', aktiv = true, email = 'bernd.mail@example.org', mails_empfangen = true
 where id = (select id from profil where name = 'bernd');

create temporary table befund (schluessel text primary key, wert text, satz text);
grant insert, select on befund to authenticated, service_role, anon;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated, service_role, anon;

-- Ein Aufruf als die gerade gesetzte Rolle (Form aus 240); Code, Satz und
-- Antwort landen in befund/ergebnis.
create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare code text; antwort jsonb; satz text;
begin
  begin
    execute 'select ' || p_aufruf into antwort;
    insert into ergebnis values (p_schluessel, antwort);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    satz := sqlerrm;
  end;
  insert into befund values (p_schluessel, code, satz);
end
$f$;
grant execute on function pg_temp.rufe(text, text) to authenticated, service_role, anon;

-- Wie viele Anfragen an die Test-URL in der Warteschlange von pg_net stehen.
create or replace function pg_temp.warteschlange()
returns integer language sql as $f$
  select count(*)::integer from net.http_request_queue
   where url = 'https://mail-versand.test.invalid/functions/v1/mail-versand'
$f$;

create temporary table rumpf (name text primary key, def text);

-- ---------------------------------------------------------------------------
-- Form: Erweiterungen, Spalte, Tabelle, Funktionen, Zeitplan
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_extension('pg_net', 'pg_net ist eingerichtet');
insert into tap (zeile) select has_extension('pg_cron', 'pg_cron ist eingerichtet');

insert into tap (zeile) select has_column('public', 'nutzer_profil', 'mails_empfangen',
  'nutzer_profil traegt mails_empfangen');
insert into tap (zeile) select col_not_null('public', 'nutzer_profil', 'mails_empfangen',
  'mails_empfangen ist nie null');
insert into tap (zeile) select col_default_is('public', 'nutzer_profil', 'mails_empfangen',
  'false'::text, 'die Vorgabe ist false: ohne Admin geht keine Mail raus');
insert into tap (zeile) select ok(
  exists (select 1 from pg_catalog.pg_constraint c
           where c.conrelid = 'public.nutzer_profil'::regclass
             and c.conname = 'nutzer_profil_mails_nur_mit_adresse'),
  'die Bedingung nutzer_profil_mails_nur_mit_adresse besteht');
insert into tap (zeile) select is(
  (select count(*)::integer from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'nutzer_profil'
      and column_name = 'mails_empfangen' and grantee = 'authenticated'),
  0,
  'authenticated hat kein Spaltenrecht auf mails_empfangen, wie bei email');
insert into tap (zeile) select ok(
  exists (select 1 from pg_catalog.pg_trigger t
           where t.tgrelid = 'public.nutzer_profil'::regclass
             and t.tgname = 'nutzer_profil_mails_angleichen' and not t.tgisinternal),
  'der Angleich-Trigger nutzer_profil_mails_angleichen besteht');

insert into tap (zeile) select has_table('private', 'mail_ausgang', 'private.mail_ausgang existiert');
insert into tap (zeile) select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'mail_ausgang'),
  'RLS ist auf dem Postausgang eingeschaltet');
insert into tap (zeile) select table_privs_are('private', 'mail_ausgang', 'anon', array[]::text[],
  'anon hat keine Rechte auf dem Postausgang');
insert into tap (zeile) select table_privs_are('private', 'mail_ausgang', 'authenticated', array[]::text[],
  'authenticated hat keine Rechte auf dem Postausgang');
insert into tap (zeile) select is(
  (select array_agg(c.conname::text order by c.conname::text)
     from pg_catalog.pg_constraint c
    where c.conrelid = 'private.mail_ausgang'::regclass and c.contype in ('c', 'u')),
  array['mail_ausgang_anlass_bekannt', 'mail_ausgang_ein_ende', 'mail_ausgang_eindeutig',
        'mail_ausgang_fehler_laenge', 'mail_ausgang_versuche_bereich'],
  'der Postausgang traegt genau die fuenf benannten Bedingungen');
insert into tap (zeile) select has_index('private', 'mail_ausgang', 'mail_ausgang_offen_idx',
  'der Index der offenen Zeilen besteht');
insert into tap (zeile) select has_index('private', 'mail_ausgang', 'mail_ausgang_empfaenger_idx',
  'der Index auf empfaenger_id besteht');

-- Der letzte Lauf (20261127120200_mail_versand_lauf.sql): wie der Postausgang
-- ohne jedes Recht fuer die Rollen der API.
insert into tap (zeile) select has_table('private', 'mail_lauf', 'private.mail_lauf existiert');
insert into tap (zeile) select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'mail_lauf'),
  'RLS ist auf mail_lauf eingeschaltet');
insert into tap (zeile) select table_privs_are('private', 'mail_lauf', 'anon', array[]::text[],
  'anon hat keine Rechte auf mail_lauf');
insert into tap (zeile) select table_privs_are('private', 'mail_lauf', 'authenticated', array[]::text[],
  'authenticated hat keine Rechte auf mail_lauf');
insert into tap (zeile) select table_privs_are('private', 'mail_lauf', 'public', array[]::text[],
  'PUBLIC hat keine Rechte auf mail_lauf');

insert into tap (zeile) select is_definer('public', 'mail_abholen', array['integer'],
  'mail_abholen laeuft als security definer');
insert into tap (zeile) select is_definer('public', 'mail_quittieren', array['uuid', 'text', 'text'],
  'mail_quittieren laeuft als security definer');
insert into tap (zeile) select ok(
  (select bool_and(p.proconfig @> array['search_path=""']) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('mail_abholen', 'mail_quittieren')),
  'beide setzen search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'mail_abholen', array['integer'],
  'public', array[]::text[], 'PUBLIC ruft mail_abholen nicht');
insert into tap (zeile) select function_privs_are('public', 'mail_abholen', array['integer'],
  'anon', array[]::text[], 'anon ruft mail_abholen nicht');
insert into tap (zeile) select function_privs_are('public', 'mail_abholen', array['integer'],
  'authenticated', array[]::text[], 'authenticated ruft mail_abholen nicht, auch kein Admin');
insert into tap (zeile) select function_privs_are('public', 'mail_abholen', array['integer'],
  'service_role', array['EXECUTE'],
  'nur service_role ruft mail_abholen (das Abbild zeigt service_role nicht, nur diese Probe)');
insert into tap (zeile) select function_privs_are('public', 'mail_quittieren', array['uuid', 'text', 'text'],
  'public', array[]::text[], 'PUBLIC ruft mail_quittieren nicht');
insert into tap (zeile) select function_privs_are('public', 'mail_quittieren', array['uuid', 'text', 'text'],
  'anon', array[]::text[], 'anon ruft mail_quittieren nicht');
insert into tap (zeile) select function_privs_are('public', 'mail_quittieren', array['uuid', 'text', 'text'],
  'authenticated', array[]::text[], 'authenticated ruft mail_quittieren nicht');
insert into tap (zeile) select function_privs_are('public', 'mail_quittieren', array['uuid', 'text', 'text'],
  'service_role', array['EXECUTE'], 'nur service_role ruft mail_quittieren');

-- Jede private Funktion dieses Vorhabens: weder anon noch authenticated.
create temporary table privat_fn as
select p.oid, p.oid::regprocedure::text as signatur
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'private'
   and (p.proname like 'mail%' or p.proname in ('ist_mail_empfaenger', 'mails_schalter_angleichen',
                                                'abschluss_bargeld_liste'));

insert into tap (zeile) select is(
  (select array_agg(signatur order by signatur collate "C") from privat_fn),
  array['private.abschluss_bargeld_liste(uuid)',
        'private.ist_mail_empfaenger(nutzer_profil)',
        'private.mail_bei_abrechnung()',
        'private.mail_bei_monatsabrechnung()',
        'private.mail_daten(private.mail_ausgang)',
        'private.mail_einreihen(text,uuid,uuid)',
        'private.mail_faellig(private.mail_ausgang,timestamp with time zone)',
        'private.mail_vault_einrichten(text)',
        'private.mail_versand_anstossen()',
        'private.mail_versand_ziel()',
        'private.mail_zustand(private.mail_ausgang)',
        'private.mails_schalter_angleichen()'],
  'die privaten Funktionen des Postausgangs sind genau diese zwoelf');

insert into tap (zeile) select is(
  coalesce((select array_agg(signatur order by signatur collate "C") from privat_fn
             where has_function_privilege('anon', oid, 'EXECUTE')
                or has_function_privilege('authenticated', oid, 'EXECUTE')), '{}'::text[]),
  '{}'::text[],
  'keine davon ist fuer anon oder authenticated aufrufbar');

insert into tap (zeile) select is(
  (select count(*)::integer from cron.job where jobname = 'mail-versand-netz'),
  1, 'es gibt genau einen Zeitplan mail-versand-netz');
insert into tap (zeile) select is(
  (select schedule from cron.job where jobname = 'mail-versand-netz'),
  '*/10 * * * *', 'er laeuft alle zehn Minuten');
insert into tap (zeile) select ok(
  (select command like '%private.mail_versand_anstossen()%' from cron.job where jobname = 'mail-versand-netz'),
  'er ruft private.mail_versand_anstossen()');
-- ok() und nicht is(): ein Fehltext druckte sonst den Schluessel aus (F5).
insert into tap (zeile) select ok(
  (select j.command not ilike '%schluessel%' and j.command not ilike '%http%'
     from cron.job j where j.jobname = 'mail-versand-netz')
  and not exists (select 1 from cron.job j, vault.decrypted_secrets s
                   where j.jobname = 'mail-versand-netz'
                     and s.name in ('mail_versand_schluessel', 'mail_versand_url')
                     and pg_catalog.length(s.decrypted_secret) > 0
                     and pg_catalog.strpos(j.command, s.decrypted_secret) > 0),
  'der Befehl traegt weder URL noch Schluessel; beides liest er zur Laufzeit aus Vault');

-- ---------------------------------------------------------------------------
-- F15: Wer net und cron erreicht
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  not has_schema_privilege('anon', 'cron', 'USAGE')
  and not has_schema_privilege('authenticated', 'cron', 'USAGE'),
  'anon und authenticated haben kein USAGE auf dem Schema cron');

do $cron$
declare v_rolle text; v_code text;
begin
  foreach v_rolle in array array['anon', 'authenticated'] loop
    execute 'set local role ' || v_rolle;
    begin
      perform count(*) from cron.job;
      v_code := 'gelesen';
    exception when others then v_code := sqlstate;
    end;
    insert into befund values ('cron_job_' || v_rolle, v_code, null);
    begin
      perform count(*) from cron.job_run_details;
      v_code := 'gelesen';
    exception when others then v_code := sqlstate;
    end;
    insert into befund values ('cron_lauf_' || v_rolle, v_code, null);
    reset role;
  end loop;
end
$cron$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'cron_job_anon'), '42501',
  'anon liest cron.job nicht');
insert into tap (zeile) select is((select wert from befund where schluessel = 'cron_job_authenticated'), '42501',
  'authenticated liest cron.job nicht');
insert into tap (zeile) select is((select wert from befund where schluessel = 'cron_lauf_anon'), '42501',
  'anon liest cron.job_run_details nicht');
insert into tap (zeile) select is((select wert from befund where schluessel = 'cron_lauf_authenticated'), '42501',
  'authenticated liest cron.job_run_details nicht');

-- Kein Assert, sondern der gemessene Stand (siehe Kopf): net ist per Recht
-- offen, der Waechter ist die Schemaliste von PostgREST.
insert into tap (zeile) select diag(
  'net per Recht (anon/authenticated): Schema-USAGE '
  || has_schema_privilege('anon', 'net', 'USAGE')::text || '/'
  || has_schema_privilege('authenticated', 'net', 'USAGE')::text
  || ', select http_request_queue '
  || has_table_privilege('anon', 'net.http_request_queue', 'SELECT')::text || '/'
  || has_table_privilege('authenticated', 'net.http_request_queue', 'SELECT')::text
  || ', execute http_post '
  || has_function_privilege('anon', 'net.http_post(text,jsonb,jsonb,jsonb,integer)', 'EXECUTE')::text || '/'
  || has_function_privilege('authenticated', 'net.http_post(text,jsonb,jsonb,jsonb,integer)', 'EXECUTE')::text
  || '. Waechter: PostgREST db_schema, geprueft von scripts/mail-konfig.mjs.');

-- ---------------------------------------------------------------------------
-- T1: kollegin rechnet ab, anna und bernd sind Empfaenger.
-- ---------------------------------------------------------------------------

insert into befund values ('ws_vor_t1', pg_temp.warteschlange()::text, null);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ('88888888-8888-4888-8888-000000003401', (select id from profil where name = 'kollegin'),
        '2024-04-06 18:00+02', '2024-04-06 23:00+02', 12000, 11850, 5000, 5000, 6850,
        '2024-04-06 23:05+02');

insert into tap (zeile) select is(
  (select array_agg(m.empfaenger_id::text || '|' || m.adresse order by m.adresse)
     from private.mail_ausgang m
    where m.anlass = 'abrechnung_wartet' and m.bezug_id = '88888888-8888-4888-8888-000000003401'),
  array[(select id::text from profil where name = 'anna') || '|anna.mail@example.org',
        (select id::text from profil where name = 'bernd') || '|bernd.mail@example.org'],
  'T1: zwei Zeilen abrechnung_wartet, je Empfaenger mit der Adresse des Profils');

insert into tap (zeile) select is(
  pg_temp.warteschlange() - (select wert::integer from befund where schluessel = 'ws_vor_t1'),
  1, 'T1: genau ein Anstoss steht in der Warteschlange von pg_net');

insert into tap (zeile) select ok(
  (select q.headers ->> 'x-mail-schluessel' = 'pgtap'
          and q.headers ->> 'Content-Type' = 'application/json'
          and q.method = 'POST'
     from net.http_request_queue q
    where q.url = 'https://mail-versand.test.invalid/functions/v1/mail-versand'
    order by q.id desc limit 1),
  'T1: der Anstoss geht per POST an die Test-URL und traegt den Kopf x-mail-schluessel');

-- ---------------------------------------------------------------------------
-- T2: anna rechnet selbst ab: nur bernd bekommt eine Zeile.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ('88888888-8888-4888-8888-000000003402', (select id from profil where name = 'anna'),
        '2024-04-07 18:00+02', '2024-04-07 23:00+02', 0, 0, 0, 0, 0, '2024-04-07 23:05+02');

insert into tap (zeile) select is(
  (select array_agg(m.empfaenger_id) from private.mail_ausgang m
    where m.bezug_id = '88888888-8888-4888-8888-000000003402'),
  array[(select id from profil where name = 'bernd')],
  'T2: wer abrechnet, bekommt keine Mail zur eigenen Abrechnung');

-- ---------------------------------------------------------------------------
-- T3: nicht pflichtig: keine Zeile, kein Anstoss.
-- ---------------------------------------------------------------------------

insert into befund values ('ws_vor_t3', pg_temp.warteschlange()::text, null);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ('88888888-8888-4888-8888-000000003403', (select id from profil where name = 'kollegin'),
        '2024-04-08 18:00+02', '2024-04-08 23:00+02', 0, 0, 0, 0, 0, '2024-04-08 23:05+02', false);

insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003403'),
  0, 'T3: eine Abrechnung ohne Pflicht erzeugt keine Zeile');
insert into tap (zeile) select is(
  pg_temp.warteschlange() - (select wert::integer from befund where schluessel = 'ws_vor_t3'),
  0, 'T3: und keinen Anstoss');

-- ---------------------------------------------------------------------------
-- T4: niemand ist Empfaenger (so sieht prod nach der Migration aus). Die
-- Zeilen aus T1 sind noch faellig: Ein Anstoss ohne Pruefung auf eingereihte
-- Zeilen fiele hier auf.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set mails_empfangen = false
 where id in (select id from profil where name in ('anna', 'bernd'));

insert into befund values ('ws_vor_t4', pg_temp.warteschlange()::text, null);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ('88888888-8888-4888-8888-000000003404', (select id from profil where name = 'kollegin'),
        '2024-04-09 18:00+02', '2024-04-09 23:00+02', 0, 0, 0, 0, 0, '2024-04-09 23:05+02');

insert into tap (zeile) select ok(
  exists (select 1 from public.kassenabschluss where id = '88888888-8888-4888-8888-000000003404'),
  'T4: die Abrechnung steht');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003404'),
  0, 'T4: ohne Empfaenger entsteht keine Zeile');
insert into tap (zeile) select is(
  pg_temp.warteschlange() - (select wert::integer from befund where schluessel = 'ws_vor_t4'),
  0, 'T4: und kein Anstoss, obwohl andere Zeilen faellig sind');

update public.nutzer_profil set mails_empfangen = true
 where id in (select id from profil where name in ('anna', 'bernd'));

-- ---------------------------------------------------------------------------
-- T5, Mutante: Vault fehlt (url null). Die Zeilen stehen, kein Anstoss.
-- ---------------------------------------------------------------------------

insert into rumpf values ('ziel', pg_get_functiondef('private.mail_versand_ziel()'::regprocedure));

create or replace function private.mail_versand_ziel(out url text, out schluessel text)
language sql stable security definer set search_path = ''
as $$ select null::text, null::text $$;

insert into befund values ('ws_vor_t5', pg_temp.warteschlange()::text, null);
insert into befund values ('alle_vor_t5', (select count(*) from net.http_request_queue)::text, null);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ('88888888-8888-4888-8888-000000003405', (select id from profil where name = 'kollegin'),
        '2024-04-10 18:00+02', '2024-04-10 23:00+02', 0, 0, 0, 0, 0, '2024-04-10 23:05+02');

insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003405'),
  2, 'T5: ohne Vault-Eintrag stehen die Zeilen trotzdem');
insert into tap (zeile) select is(
  (select count(*)::integer from net.http_request_queue)
    - (select wert::integer from befund where schluessel = 'alle_vor_t5'),
  0, 'T5: und es geht keine Anfrage in die Warteschlange');

do $zurueck$ begin execute (select def from rumpf where name = 'ziel'); end $zurueck$;

-- ---------------------------------------------------------------------------
-- T6, Mutante: das Einreihen wirft. Die Buchung gelingt trotzdem.
-- ---------------------------------------------------------------------------

insert into rumpf values ('einreihen',
  pg_get_functiondef('private.mail_einreihen(text,uuid,uuid)'::regprocedure));

create or replace function private.mail_einreihen(p_anlass text, p_bezug uuid, p_ohne uuid)
returns integer language plpgsql security definer set search_path = ''
as $$ begin raise exception 'kaputt'; end $$;

insert into tap (zeile) select lives_ok(
  $$insert into public.kassenabschluss
      (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
       wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
    values ('88888888-8888-4888-8888-000000003406', '77777777-7777-4777-8777-000000000340',
            '2024-04-11 18:00+02', '2024-04-11 23:00+02', 0, 0, 0, 0, 0, '2024-04-11 23:05+02')$$,
  'T6: scheitert das Einreihen, gelingt die Buchung trotzdem');
insert into tap (zeile) select ok(
  exists (select 1 from public.kassenabschluss where id = '88888888-8888-4888-8888-000000003406'),
  'T6: die Abrechnung steht');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003406'),
  0, 'T6: und es gibt keine Zeile');

do $zurueck$ begin execute (select def from rumpf where name = 'einreihen'); end $zurueck$;

-- ---------------------------------------------------------------------------
-- T7: Monatsabrechnung, Fassung 1 und 2: an alle Empfaenger, auch an die
-- erzeugende Person.
-- ---------------------------------------------------------------------------

insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
values ('88888888-8888-4888-8888-000000003471', '2024-04', 1,
        (select id from profil where name = 'anna'), '{"schema_version": 3}'::jsonb);

insert into tap (zeile) select is(
  (select array_agg(m.empfaenger_id order by m.adresse) from private.mail_ausgang m
    where m.anlass = 'monatsabrechnung' and m.bezug_id = '88888888-8888-4888-8888-000000003471'),
  array[(select id from profil where name = 'anna'), (select id from profil where name = 'bernd')],
  'T7: Fassung 1 geht an alle Empfaenger, auch an die erzeugende Person');

insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
values ('88888888-8888-4888-8888-000000003472', '2024-04', 2,
        (select id from profil where name = 'anna'), '{"schema_version": 3}'::jsonb,
        'Neu erzeugt fuer den Test.');

insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang m
    where m.anlass = 'monatsabrechnung' and m.bezug_id = '88888888-8888-4888-8888-000000003472'),
  2, 'T7: Fassung 2 erzeugt eigene Zeilen mit eigener bezug_id');

-- ---------------------------------------------------------------------------
-- T6b, T6c, Mutante: der Anstoss wirft (mail_versand_ziel wirft). Block 2
-- jedes Triggers faengt das: Die Buchung gelingt, die Zeilen aus Block 1
-- bleiben, und es geht keine Anfrage in die Warteschlange. T5 deckt das
-- nicht (dort gibt das Ziel nur null zurueck), T6 auch nicht (dort laeuft
-- Block 2 gar nicht).
-- ---------------------------------------------------------------------------

create or replace function private.mail_versand_ziel(out url text, out schluessel text)
language plpgsql stable security definer set search_path = ''
as $$ begin raise exception 'kaputt im Anstoss'; end $$;

insert into befund values ('alle_vor_t6b', (select count(*) from net.http_request_queue)::text, null);

insert into tap (zeile) select lives_ok(
  $$insert into public.kassenabschluss
      (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
       wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
    values ('88888888-8888-4888-8888-000000003407', '77777777-7777-4777-8777-000000000340',
            '2024-04-12 18:00+02', '2024-04-12 23:00+02', 0, 0, 0, 0, 0, '2024-04-12 23:05+02')$$,
  'T6b: wirft der Anstoss, gelingt die Abrechnung trotzdem');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003407'),
  2, 'T6b: die eingereihten Zeilen bleiben stehen');

insert into tap (zeile) select lives_ok(
  $$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
    values ('88888888-8888-4888-8888-000000003473', '2024-04', 3,
            (select id from profil where name = 'anna'), '{"schema_version": 3}'::jsonb,
            'Neu erzeugt fuer den Test.')$$,
  'T6c: wirft der Anstoss, gelingt die Monatsabrechnung trotzdem');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003473'),
  2, 'T6c: die eingereihten Zeilen bleiben stehen');

insert into tap (zeile) select is(
  (select count(*)::integer from net.http_request_queue)
    - (select wert::integer from befund where schluessel = 'alle_vor_t6b'),
  0, 'T6b/T6c: und es geht keine Anfrage in die Warteschlange');

do $zurueck$ begin execute (select def from rumpf where name = 'ziel'); end $zurueck$;

-- ---------------------------------------------------------------------------
-- T6d, Mutante: das Einreihen wirft, beim Monatsabschluss (T6 haelt es fuer
-- die Abrechnung fest).
-- ---------------------------------------------------------------------------

create or replace function private.mail_einreihen(p_anlass text, p_bezug uuid, p_ohne uuid)
returns integer language plpgsql security definer set search_path = ''
as $$ begin raise exception 'kaputt'; end $$;

insert into tap (zeile) select lives_ok(
  $$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
    values ('88888888-8888-4888-8888-000000003474', '2024-04', 4,
            (select id from profil where name = 'anna'), '{"schema_version": 3}'::jsonb,
            'Neu erzeugt fuer den Test.')$$,
  'T6d: scheitert das Einreihen, gelingt die Monatsabrechnung trotzdem');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where bezug_id = '88888888-8888-4888-8888-000000003474'),
  0, 'T6d: und es gibt keine Zeile');

do $zurueck$ begin execute (select def from rumpf where name = 'einreihen'); end $zurueck$;

-- ---------------------------------------------------------------------------
-- T8: zweimal dieselben Werte: die Eindeutigkeit greift.
-- ---------------------------------------------------------------------------

insert into befund values ('t8_erst',
  private.mail_einreihen('test', '88888888-8888-4888-8888-000000003481', null)::text, null);
insert into befund values ('t8_zweit',
  private.mail_einreihen('test', '88888888-8888-4888-8888-000000003481', null)::text, null);

insert into tap (zeile) select is((select wert from befund where schluessel = 't8_erst'), '2',
  'T8: der erste Aufruf reiht zwei Zeilen ein');
insert into tap (zeile) select is((select wert from befund where schluessel = 't8_zweit'), '0',
  'T8: der zweite liefert 0');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang where bezug_id = '88888888-8888-4888-8888-000000003481'),
  2, 'T8: die Zeilenzahl bleibt');

-- ---------------------------------------------------------------------------
-- Abholen und Quittieren. Ab hier stehen nur die Zeilen aus T1 im Postausgang.
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang where bezug_id <> '88888888-8888-4888-8888-000000003401';

-- Ein Geldeintrag im Zeitraum von T1, fuer A2.
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
values ('88888888-8888-4888-8888-000000003491', 'einlage', 500,
        (select id from profil where name = 'kollegin'), 'Wechselgeld aufgefuellt',
        '2024-04-06 19:00+02');

do $a1$
begin
  set local role service_role;
  perform pg_temp.rufe('a1', 'public.mail_abholen(10)');
  perform pg_temp.rufe('a3', 'public.mail_abholen(10)');
  reset role;
end
$a1$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'a1'), 'kein Fehler',
  'A1: service_role holt ab');
insert into tap (zeile) select is(
  (select array_agg(e ->> 'adresse' order by e ->> 'adresse')
     from ergebnis r, jsonb_array_elements(r.wert) e where r.schluessel = 'a1'),
  array['anna.mail@example.org', 'bernd.mail@example.org'],
  'A1: geliefert werden genau die Zeilen aus T1');
insert into tap (zeile) select is(
  (select count(*)::integer from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'a1'
      and (select array_agg(k order by k) from jsonb_object_keys(e) k)
          = array['adresse', 'anlass', 'daten', 'id', 'versuch']),
  2, 'A1: jedes Element traegt genau die Schluessel adresse, anlass, daten, id, versuch');
insert into tap (zeile) select ok(
  (select bool_and((e ->> 'versuch')::integer = 1 and e ->> 'anlass' = 'abrechnung_wartet')
     from ergebnis r, jsonb_array_elements(r.wert) e where r.schluessel = 'a1'),
  'A1: es ist jeweils der erste Versuch');
insert into tap (zeile) select ok(
  (select bool_and(m.letzter_fehler = 'Versand begonnen, keine Rückmeldung.'
                   and m.versuche = 1 and m.letzter_versuch_am is not null)
     from private.mail_ausgang m where m.bezug_id = '88888888-8888-4888-8888-000000003401'),
  'A1: in der Zeile steht der Versuch und der Satz fuer eine fehlende Rueckmeldung');

-- A2: die Daten der Abrechnung.
create temporary table a2 as
select e -> 'daten' as d from ergebnis r, jsonb_array_elements(r.wert) e
 where r.schluessel = 'a1' order by e ->> 'adresse' limit 1;

insert into tap (zeile) select is(
  (select array_agg(k order by k) from a2, jsonb_object_keys(d) k),
  array['abrechnung', 'geldeintraege'], 'A2: daten traegt abrechnung und geldeintraege');
insert into tap (zeile) select is(
  (select array_agg(k order by k) from a2, jsonb_object_keys(d -> 'abrechnung') k),
  array['abgerechnet_von', 'abgeschlossen_am', 'anlass_art', 'anlass_notiz', 'differenz_cent', 'id',
        'ist_cent', 'korrigiert', 'mitgezaehlt_von', 'soll_cent', 'uebergabe_cent',
        'wechselgeld_rest_cent', 'zeitraum_bis', 'zeitraum_von'],
  'A2: die Abrechnung traegt genau die vierzehn Felder');
insert into tap (zeile) select is(
  (select d -> 'abrechnung' ->> 'differenz_cent' || '|' || (d -> 'abrechnung' ->> 'abgerechnet_von')
          || '|' || coalesce(d -> 'abrechnung' ->> 'mitgezaehlt_von', 'null') from a2),
  '-150|zzz-test-Kollegin Rechnet Ab|null',
  'A2: Unterschied als Rohwert, der Name der abrechnenden Person, niemand hat mitgezaehlt');
insert into tap (zeile) select is(
  (select jsonb_array_length(d -> 'geldeintraege') from a2), 1,
  'A2: ein Geldeintrag im Zeitraum');
insert into tap (zeile) select is(
  (select d -> 'geldeintraege' -> 0 ->> 'person' || '|' || (d -> 'geldeintraege' -> 0 ->> 'betrag_cent')
          || '|' || (d -> 'geldeintraege' -> 0 ->> 'typ') from a2),
  'zzz-test-Kollegin Rechnet Ab|500|einlage',
  'A2: der Geldeintrag nennt die Person');

-- A3: direkt danach ist nichts faellig.
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'a3'), '[]'::jsonb,
  'A3: ein zweites Abholen direkt danach liefert []');

-- ---------------------------------------------------------------------------
-- A4 und A9: die Abstaende und das Ende nach fuenf Versuchen
-- ---------------------------------------------------------------------------

insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am)
values
  ('88888888-8888-4888-8888-0000000034a1', 'test', '88888888-8888-4888-8888-0000000034b1',
   (select id from profil where name = 'anna'), 'alt@example.org', now() - interval '1 hour',
   1, now() - interval '6 minutes'),
  ('88888888-8888-4888-8888-0000000034a2', 'test', '88888888-8888-4888-8888-0000000034b2',
   (select id from profil where name = 'anna'), 'alt@example.org', now() - interval '1 hour',
   1, now() - interval '4 minutes'),
  ('88888888-8888-4888-8888-0000000034a3', 'test', '88888888-8888-4888-8888-0000000034b3',
   (select id from profil where name = 'anna'), 'alt@example.org', now() - interval '1 hour',
   2, now() - interval '16 minutes'),
  ('88888888-8888-4888-8888-0000000034a4', 'test', '88888888-8888-4888-8888-0000000034b4',
   (select id from profil where name = 'anna'), 'alt@example.org', now() - interval '1 hour',
   2, now() - interval '14 minutes'),
  ('88888888-8888-4888-8888-0000000034a9', 'test', '88888888-8888-4888-8888-0000000034b9',
   (select id from profil where name = 'anna'), 'alt@example.org', now() - interval '2 hours',
   5, now() - interval '1 day');

do $a4$
begin
  set local role service_role;
  perform pg_temp.rufe('a4', 'public.mail_abholen(20)');
  reset role;
end
$a4$;

insert into tap (zeile) select is(
  (select array_agg(e ->> 'id' order by e ->> 'id')
     from ergebnis r, jsonb_array_elements(r.wert) e where r.schluessel = 'a4'),
  array['88888888-8888-4888-8888-0000000034a1', '88888888-8888-4888-8888-0000000034a3'],
  'A4: faellig nach 6 Minuten beim ersten und 16 beim zweiten Versuch, nicht nach 4 und 14');
insert into tap (zeile) select is(
  (select e ->> 'versuch' from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'a4' and e ->> 'id' = '88888888-8888-4888-8888-0000000034a3'),
  '3', 'A4: der Versuch zaehlt weiter');
insert into tap (zeile) select is(
  (select e ->> 'adresse' from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'a4' and e ->> 'id' = '88888888-8888-4888-8888-0000000034a1'),
  'anna.mail@example.org', 'A4: die Adresse kommt beim Abholen aus dem Profil');
insert into tap (zeile) select is(
  (select e -> 'daten' -> 'test' ? 'angelegt_am' from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'a4' and e ->> 'id' = '88888888-8888-4888-8888-0000000034a1'),
  true, 'A4: eine Testmail traegt daten.test.angelegt_am');

-- A9
insert into tap (zeile) select ok(
  (select m.versuche = 5 and m.verworfen_am is null and m.letzter_versuch_am < now() - interval '23 hours'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034a9'),
  'A9: eine Zeile mit fuenf Versuchen wird nie geliefert und nicht angefasst');
insert into tap (zeile) select is(
  (select private.mail_zustand(m) from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034a9'),
  'gescheitert', 'A9: ihr Zustand ist gescheitert');
insert into tap (zeile) select is(
  (select private.mail_zustand(m) from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034a2'),
  'wiederholt', 'mail_zustand: ein bis vier Versuche ergeben wiederholt');

-- ---------------------------------------------------------------------------
-- A10, A11, A13: Quittieren
-- ---------------------------------------------------------------------------

create temporary table zeile_t1 as
select m.id, m.empfaenger_id from private.mail_ausgang m
 where m.bezug_id = '88888888-8888-4888-8888-000000003401';
grant select on zeile_t1 to service_role;

do $a10$
declare v_anna uuid;
begin
  select z.id into v_anna from zeile_t1 z
   where z.empfaenger_id = (select id from profil where name = 'anna');
  insert into befund values ('a10_id', v_anna::text, null);
  set local role service_role;
  perform pg_temp.rufe('a10', format('public.mail_quittieren(%L, %L, null)', v_anna, 'versendet'));
  perform pg_temp.rufe('a10_wieder', format('public.mail_quittieren(%L, %L, null)', v_anna, 'versendet'));
  perform pg_temp.rufe('a10_unbekannt', format('public.mail_quittieren(%L, %L, null)',
                                              '88888888-8888-4888-8888-0000000034ff', 'versendet'));
  perform pg_temp.rufe('a10_ergebnis', format('public.mail_quittieren(%L, %L, null)', v_anna, 'gesendet'));
  perform pg_temp.rufe('a11', format('public.mail_quittieren(%L, %L, %L)',
                                     '88888888-8888-4888-8888-0000000034a2', 'fehler', '  '));
  perform pg_temp.rufe('a11_lang', format('public.mail_quittieren(%L, %L, %L)',
                                          '88888888-8888-4888-8888-0000000034a4', 'fehler',
                                          pg_catalog.repeat('x', 600)));
  perform pg_temp.rufe('a13', format('public.mail_quittieren(%L, %L, %L)',
                                     '88888888-8888-4888-8888-0000000034a1', 'verworfen',
                                     'In dev nicht freigegeben'));
  perform pg_temp.rufe('a13_wieder', format('public.mail_quittieren(%L, %L, %L)',
                                            '88888888-8888-4888-8888-0000000034a1', 'fehler', 'spaet'));
  reset role;
end
$a10$;

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'a10'),
  '{"bereits_erledigt": false}'::jsonb, 'A10: das erste Quittieren erledigt die Zeile');
insert into tap (zeile) select ok(
  (select m.versendet_am is not null and m.letzter_fehler is null and m.verworfen_am is null
     from private.mail_ausgang m where m.id = (select wert::uuid from befund where schluessel = 'a10_id')),
  'A10: versendet_am ist gesetzt, letzter_fehler ist leer');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'a10_wieder'),
  '{"bereits_erledigt": true}'::jsonb, 'A10: ein zweites Mal meldet bereits_erledigt');
insert into tap (zeile) select is((select wert from befund where schluessel = 'a10_unbekannt'), 'SK135',
  'A10: eine unbekannte Kennung gibt SK135');
insert into tap (zeile) select is((select satz from befund where schluessel = 'a10_unbekannt'),
  'Diese Mail gibt es im Postausgang nicht.', 'A10: mit dem Satz zu SK135');
insert into tap (zeile) select is((select wert from befund where schluessel = 'a10_ergebnis'), 'SK113',
  'A10: ein unbekanntes Ergebnis gibt SK113');

insert into tap (zeile) select is(
  (select m.letzter_fehler from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034a2'),
  'Versand gescheitert.', 'A11: ein leerer Fehler wird zu „Versand gescheitert.“');
insert into tap (zeile) select ok(
  (select m.versendet_am is null and m.verworfen_am is null
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034a2'),
  'A11: ein Fehler schliesst die Zeile nicht');
insert into tap (zeile) select is(
  (select pg_catalog.length(m.letzter_fehler) from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034a4'),
  500, 'A11: 600 Zeichen werden auf 500 gekuerzt');

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'a13'),
  '{"bereits_erledigt": false}'::jsonb, 'A13: verworfen quittiert die Zeile');
insert into tap (zeile) select ok(
  (select m.verworfen_am is not null and m.versendet_am is null
          and m.letzter_fehler = 'In dev nicht freigegeben' and private.mail_zustand(m) = 'verworfen'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034a1'),
  'A13: verworfen_am gesetzt, Fehlertext uebernommen, Zustand verworfen');
insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'a13_wieder'),
  '{"bereits_erledigt": true}'::jsonb, 'A13: danach meldet jedes Quittieren bereits_erledigt');

-- ---------------------------------------------------------------------------
-- A12: ein Admin ruft mail_abholen nicht.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $a12$
begin
  set local role authenticated;
  perform pg_temp.rufe('a12', 'public.mail_abholen(1)');
  perform pg_temp.rufe('a12_quittieren', format('public.mail_quittieren(%L, %L, null)',
                                               '88888888-8888-4888-8888-0000000034a2', 'versendet'));
  reset role;
end
$a12$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'a12'), '42501',
  'A12: als authenticated (Admin) gibt mail_abholen 42501');
insert into tap (zeile) select is((select wert from befund where schluessel = 'a12_quittieren'), '42501',
  'A12: und mail_quittieren ebenso');

-- ---------------------------------------------------------------------------
-- A8: Die Abrechnung aus T1 wird bestaetigt (als bernd, wie 330 Fall 4).
-- Bernds Zeile aus T1 ist noch offen und wird beim Abholen verworfen.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $a8$
begin
  set local role authenticated;
  perform pg_temp.rufe('a8_bestaetigen',
    'public.kassenabschluss_gegenzeichnen(''88888888-8888-4888-8888-000000003401'')');
  reset role;
  set local role service_role;
  perform pg_temp.rufe('a8', 'public.mail_abholen(20)');
  reset role;
end
$a8$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'a8_bestaetigen'), 'kein Fehler',
  'A8: bernd bestaetigt die Abrechnung aus T1');
insert into tap (zeile) select ok(
  (select m.verworfen_am is not null and m.letzter_fehler = 'Inzwischen bestätigt'
     from private.mail_ausgang m
    where m.bezug_id = '88888888-8888-4888-8888-000000003401'
      and m.empfaenger_id = (select id from profil where name = 'bernd')),
  'A8: die verbleibende Zeile wird verworfen mit „Inzwischen bestätigt“');

-- ---------------------------------------------------------------------------
-- A5, A6, A7: Empfaenger beim Abholen neu geprueft, Adresse neu gelesen,
-- alte Zeilen verworfen.
-- ---------------------------------------------------------------------------

insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values
  ('88888888-8888-4888-8888-0000000034c5', 'test', '88888888-8888-4888-8888-0000000034d5',
   (select id from profil where name = 'bernd'), 'bernd.mail@example.org', now() - interval '10 minutes'),
  ('88888888-8888-4888-8888-0000000034c6', 'test', '88888888-8888-4888-8888-0000000034d6',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '10 minutes'),
  ('88888888-8888-4888-8888-0000000034c7', 'test', '88888888-8888-4888-8888-0000000034d7',
   (select id from profil where name = 'anna'), 'anna.mail@example.org', now() - interval '8 days');

update public.nutzer_profil set aktiv = false where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set email = 'neu@example.org' where id = (select id from profil where name = 'anna');

do $a5$
begin
  set local role service_role;
  perform pg_temp.rufe('a5', 'public.mail_abholen(20)');
  reset role;
end
$a5$;

insert into tap (zeile) select ok(
  (select m.verworfen_am is not null and m.letzter_fehler = 'Nicht mehr als Empfänger eingetragen'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034c5'),
  'A5: die Zeile der deaktivierten Person wird verworfen mit „Nicht mehr als Empfänger eingetragen“');
insert into tap (zeile) select is(
  (select array_agg(e ->> 'id' order by e ->> 'id')
     from ergebnis r, jsonb_array_elements(r.wert) e where r.schluessel = 'a5'),
  array['88888888-8888-4888-8888-0000000034c6'],
  'A5/A7: geliefert wird nur annas junge Zeile');
insert into tap (zeile) select is(
  (select e ->> 'adresse' from ergebnis r, jsonb_array_elements(r.wert) e where r.schluessel = 'a5'),
  'neu@example.org', 'A6: im Ergebnis steht die neue Adresse');
insert into tap (zeile) select is(
  (select m.adresse from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034c6'),
  'neu@example.org', 'A6: und in der Zeile auch');
insert into tap (zeile) select ok(
  (select m.verworfen_am is not null and m.letzter_fehler = 'Veraltet, nicht mehr verschickt'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034c7'),
  'A7: eine acht Tage alte Zeile wird verworfen mit „Veraltet, nicht mehr verschickt“');
insert into tap (zeile) select is(
  (select private.mail_zustand(m) from private.mail_ausgang m
    where m.id = '88888888-8888-4888-8888-0000000034c6'),
  'wiederholt', 'mail_zustand: eine abgeholte, nicht quittierte Zeile ist wiederholt');

-- ---------------------------------------------------------------------------
-- A14: Eine gescheiterte Zeile ueber 7 Tage wird beim Abholen als veraltet
-- geschlossen (Schliessregel 1 gilt fuer jede offene Zeile,
-- 20261127120100_mail_veraltet_schliessen.sql). Eine junge gescheiterte Zeile
-- mit gueltigem Empfaenger bleibt gescheitert.
-- ---------------------------------------------------------------------------

insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am, letzter_fehler)
values
  ('88888888-8888-4888-8888-0000000034c8', 'test', '88888888-8888-4888-8888-0000000034d8',
   (select id from profil where name = 'anna'), 'neu@example.org', now() - interval '8 days',
   5, now() - interval '7 days', 'Das Postfach ist noch nicht eingerichtet.'),
  ('88888888-8888-4888-8888-0000000034c9', 'test', '88888888-8888-4888-8888-0000000034d9',
   (select id from profil where name = 'anna'), 'neu@example.org', now() - interval '1 day',
   5, now() - interval '20 hours', 'Das Postfach ist noch nicht eingerichtet.');

do $a14$
begin
  set local role service_role;
  perform pg_temp.rufe('a14', 'public.mail_abholen(20)');
  reset role;
end
$a14$;

insert into tap (zeile) select ok(
  (select m.verworfen_am is not null and m.letzter_fehler = 'Veraltet, nicht mehr verschickt'
          and private.mail_zustand(m) = 'verworfen'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034c8'),
  'A14: eine gescheiterte Zeile von vor acht Tagen wird verworfen mit „Veraltet, nicht mehr verschickt“');
insert into tap (zeile) select ok(
  (select m.verworfen_am is null and m.versuche = 5 and private.mail_zustand(m) = 'gescheitert'
     from private.mail_ausgang m where m.id = '88888888-8888-4888-8888-0000000034c9'),
  'A14: eine junge gescheiterte Zeile mit gueltigem Empfaenger bleibt gescheitert');
insert into tap (zeile) select ok(
  not exists (select 1 from ergebnis r, jsonb_array_elements(r.wert) e
               where r.schluessel = 'a14'
                 and e ->> 'id' in ('88888888-8888-4888-8888-0000000034c8',
                                    '88888888-8888-4888-8888-0000000034c9')),
  'A14: keine der beiden wird geliefert');

-- ---------------------------------------------------------------------------
-- L1, L2: mail_abholen vermerkt jeden Lauf in private.mail_lauf, auch ohne
-- faellige Zeile, und haelt die Tabelle einzeilig
-- (20261127120200_mail_versand_lauf.sql, Signal versand_steht in 341, E3).
-- ---------------------------------------------------------------------------

delete from private.mail_lauf;
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang m where private.mail_faellig(m, clock_timestamp())),
  0, 'L1: Vorbedingung, nichts ist faellig');

do $l1$
begin
  set local role service_role;
  perform pg_temp.rufe('l1', 'public.mail_abholen(20)');
  reset role;
end
$l1$;

insert into tap (zeile) select is((select wert from ergebnis where schluessel = 'l1'), '[]'::jsonb,
  'L1: der Lauf liefert nichts');
insert into tap (zeile) select ok(
  (select l.letzter_lauf_am > clock_timestamp() - interval '1 minute' from private.mail_lauf l),
  'L1: und ist trotzdem vermerkt, mit der Uhr des Laufs');

update private.mail_lauf set letzter_lauf_am = now() - interval '2 hours';

do $l2$
begin
  set local role service_role;
  perform pg_temp.rufe('l2', 'public.mail_abholen(20)');
  reset role;
end
$l2$;

insert into tap (zeile) select ok(
  (select count(*) = 1 and bool_and(l.letzter_lauf_am > clock_timestamp() - interval '1 minute')
     from private.mail_lauf l),
  'L2: ein zweiter Lauf ueberschreibt den alten Vermerk, die Tabelle bleibt einzeilig');
insert into tap (zeile) select throws_ok(
  $$insert into private.mail_lauf (id, letzter_lauf_am) values (false, now())$$,
  '23514', null, 'L2: eine zweite Zeile verhindert die Bedingung mail_lauf_einzeilig');

-- ---------------------------------------------------------------------------
-- V1 bis V3: der Angleich-Trigger
-- ---------------------------------------------------------------------------

update public.nutzer_profil set aktiv = true, rolle = 'verwalter', email = 'bernd.mail@example.org',
                                mails_empfangen = true
 where id = (select id from profil where name = 'bernd');

insert into tap (zeile) select lives_ok(
  $$update public.nutzer_profil set email = null
     where id = (select id from profil where name = 'bernd')$$,
  'V1: die Adresse leeren endet nicht in 23514');
insert into tap (zeile) select is(
  (select mails_empfangen from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  false, 'V1: der Schalter ist danach aus');

update public.nutzer_profil set email = 'bernd.mail@example.org', mails_empfangen = true
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'bernd');
insert into tap (zeile) select is(
  (select mails_empfangen from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  false, 'V2: herabgestuft auf benutzer ist der Schalter aus');

update public.nutzer_profil set rolle = 'verwalter', mails_empfangen = true
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set aktiv = false where id = (select id from profil where name = 'bernd');
insert into tap (zeile) select is(
  (select mails_empfangen from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  false, 'V2: deaktiviert ist der Schalter aus');

update public.nutzer_profil set aktiv = true, mails_empfangen = true
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set anzeigename = 'zzz-test-Bernd umbenannt'
 where id = (select id from profil where name = 'bernd');
insert into tap (zeile) select is(
  (select mails_empfangen from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  true, 'V3: eine Aenderung nur des Anzeigenamens laesst den Schalter stehen');

-- ---------------------------------------------------------------------------
-- W1: der Vault-Helfer, zweimal
-- ---------------------------------------------------------------------------

insert into tap (zeile) select diag(
  case when exists (select 1 from vault.secrets where name = 'mail_versand_schluessel')
       then 'W1: Der Schluessel besteht in dev schon (nach Task 6); gemessen wird nur, dass er unveraendert bleibt.'
       else 'W1: Der Schluessel besteht in dev noch nicht; W1 legt ihn in dieser Transaktion an.' end);

select private.mail_vault_einrichten('https://x.invalid/f');
create temporary table w1 as
select (select decrypted_secret from vault.decrypted_secrets where name = 'mail_versand_schluessel') as k1;
select private.mail_vault_einrichten('https://x.invalid/f');

insert into tap (zeile) select is(
  (select count(*)::integer from vault.secrets where name = 'mail_versand_schluessel'), 1,
  'W1: genau ein Eintrag mail_versand_schluessel');
insert into tap (zeile) select is(
  (select count(*)::integer from vault.secrets where name = 'mail_versand_url'), 1,
  'W1: genau ein Eintrag mail_versand_url');
-- ok() und nicht is(): kein Schluessel im Testprotokoll (F5).
insert into tap (zeile) select ok(
  (select w1.k1 = s.decrypted_secret from w1, vault.decrypted_secrets s
    where s.name = 'mail_versand_schluessel'),
  'W1: der Schluessel bleibt zwischen beiden Aufrufen gleich');
insert into tap (zeile) select ok(
  (select s.decrypted_secret ~ '^[0-9a-f]{64}$' from vault.decrypted_secrets s
    where s.name = 'mail_versand_schluessel'),
  'W1: der Schluessel ist 64 Hex-Zeichen lang');
insert into tap (zeile) select is(
  (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'mail_versand_url'),
  'https://x.invalid/f', 'W1: die URL ist die uebergebene');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
