-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail, Kleinigkeiten (Spezifikation 3.67,
-- 20261202110000_ruecksetzung_kleinigkeiten.sql).
--
-- Gemessen wird:
--   R  Form und Rechte der neu angelegten Funktionen bleiben;
--   D1 ruecksetz_mail_pruefen sperrt mit for no key update, und ein 55P03
--      im Mailzweig laesst den Hook trotzdem {} antworten;
--   D2 Deaktivieren leert startcode_mail_bis und entwertet offene
--      Bestaetigungen, auch ohne offene Mail;
--   D3 mail_quittieren leert den Schluessel nach dem fuenften Fehlschlag,
--      nicht nach dem vierten;
--   D4 nutzer_startcode_schicken: SK157 ohne Anmeldekonto, der neue SK149-Satz;
--   D5 adresse_bestaetigung_senden: SK156 am deaktivierten Konto;
--   D6 Adressvergleich ohne Gross-/Kleinschreibung und Leerraum am Rand:
--      Trigger, adresse_bestaetigen, adresse_mit_code_bestaetigen und die
--      Schliessregel in mail_abholen.
--
-- Ausgangslage wie 412: Postausgang leeren, das Ziel des Anstosses auf eine
-- Test-URL tauschen. Anna ruft als Admin, Bernd ist das Ziel; beide haben in
-- dev ein Passwort. Alles gilt nur in dieser Transaktion.
-- ---------------------------------------------------------------------------

begin;

set local client_min_messages = error;

delete from private.mail_ausgang;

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

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

-- Ein Profil ohne Anmeldekonto (N-09), nur in dieser Transaktion.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv, email)
values ('41300000-0000-4000-8000-0000000000a1', 'Ohne Konto 413', 'benutzer', true, 'ohne413@example.org');
insert into profil values ('ohne', '41300000-0000-4000-8000-0000000000a1', null);

update public.nutzer_profil set rolle = 'admin', aktiv = true
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set rolle = 'benutzer', aktiv = true, email = 'bernd.code413@example.org', startcode_mail_bis = null
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set email_bestaetigt_am = null
 where id = (select id from profil where name = 'bernd');

delete from public.passwort_ruecksetzung
 where auth_user_id in (select auth_id from profil where auth_id is not null);
delete from private.adresse_bestaetigung
 where profil_id in (select id from profil);

-- Ruft als p_name (authenticated) und haelt SQLSTATE, Satz und Antwort fest,
-- statt die Datei abzubrechen.
create temporary table befund (schluessel text primary key, wert text, satz text, antwort text);

create or replace function pg_temp.rufe_als(p_name text, p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare v_sub text; v_code text; v_satz text; v_antwort text;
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
    v_satz := sqlerrm;
  end;
  execute 'reset role';
  insert into befund values (p_schluessel, v_code, v_satz, v_antwort);
end
$f$;

-- Dasselbe ohne Rollenwechsel (fuer den Hook und service_role-Wege).
create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare v_code text; v_satz text; v_antwort text;
begin
  begin
    execute 'select (' || p_aufruf || ')::text' into v_antwort;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    v_satz := sqlerrm;
  end;
  insert into befund values (p_schluessel, v_code, v_satz, v_antwort);
end
$f$;

create or replace function pg_temp.wert(p_schluessel text)
returns text language sql as $f$
  select wert from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.satz(p_schluessel text)
returns text language sql as $f$
  select satz from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.antwort(p_schluessel text)
returns text language sql as $f$
  select antwort from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.pid(p_name text)
returns uuid language sql as $f$
  select id from profil where name = p_name
$f$;

create or replace function pg_temp.aid(p_name text)
returns uuid language sql as $f$
  select auth_id from profil where name = p_name
$f$;

-- ---------------------------------------------------------------------------
-- R: Form und Rechte bleiben
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('private', 'ruecksetz_mail_pruefen'),
                                     ('private', 'nutzer_adresse_entwerten'),
                                     ('private', 'nutzer_adresse_aenderung_melden'),
                                     ('public', 'nutzer_aktiv_setzen'),
                                     ('public', 'mail_quittieren'),
                                     ('public', 'mail_abholen'),
                                     ('public', 'nutzer_startcode_schicken'),
                                     ('public', 'adresse_bestaetigung_senden'),
                                     ('public', 'adresse_bestaetigen'),
                                     ('public', 'adresse_mit_code_bestaetigen'))
      and p.prosecdef
      and p.proconfig @> array['search_path=""']),
  10,
  'R1: alle zehn Funktionen sind security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['lock_timeout=200ms'] from pg_proc p
    where p.oid = 'private.ruecksetz_mail_pruefen(uuid, text)'::regprocedure),
  'R2: ruecksetz_mail_pruefen behaelt lock_timeout = 200ms');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('mail_quittieren', 'mail_abholen')
      and has_function_privilege('service_role', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  2,
  'R3: mail_quittieren und mail_abholen: nur service_role');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('nutzer_aktiv_setzen', 'nutzer_startcode_schicken', 'adresse_bestaetigung_senden',
                        'adresse_bestaetigen', 'adresse_mit_code_bestaetigen')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  5,
  'R4: die fuenf Wege der Oberflaeche: authenticated ja, anon nein');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('ruecksetz_mail_pruefen', 'nutzer_adresse_entwerten', 'nutzer_adresse_aenderung_melden')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  3,
  'R5: die drei private-Funktionen sind fuer anon und authenticated nicht ausfuehrbar');

-- ---------------------------------------------------------------------------
-- D1: for no key update (der Mutant folgt ganz am Ende)
-- ---------------------------------------------------------------------------

-- Angeklammert an die where-Klausel, damit ein Kommentar allein nicht reicht.
insert into tap (zeile) select ok(
  pg_get_functiondef('private.ruecksetz_mail_pruefen(uuid, text)'::regprocedure)
    ~ 'where np\.auth_user_id = p_user_id\s+for no key update;',
  'D1: ruecksetz_mail_pruefen sperrt die Profilzeile mit for no key update');

-- ---------------------------------------------------------------------------
-- D4 und D5: die Codes und Saetze
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'd4_ohne', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('ohne')));
insert into tap (zeile) select is(pg_temp.wert('d4_ohne'), 'SK157', 'D4: Profil ohne Anmeldekonto → SK157');
insert into tap (zeile) select is(pg_temp.satz('d4_ohne'),
  'Dieses Profil hat kein Anmeldekonto. Ein Startcode geht nur an ein Konto.',
  'D4: der SK157-Satz woertlich');

select pg_temp.rufe_als('anna', 'd4_sk149', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d4_sk149'), 'SK149', 'D4: Konto mit Passwort → SK149');
insert into tap (zeile) select is(pg_temp.satz('d4_sk149'),
  'Dieses Konto hat inzwischen ein Passwort. Bitte noch einmal „Passwort zurücksetzen“ wählen.',
  'D4: der neue SK149-Satz woertlich');

-- Die anderen Wege der Verwaltung behalten SK109 (Gegenprobe).
select pg_temp.rufe_als('anna', 'd4_sk109', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('ohne')));
insert into tap (zeile) select is(pg_temp.wert('d4_sk109'), 'SK109',
  'D4: adresse_bestaetigung_senden ohne Anmeldekonto bleibt SK109');

update public.nutzer_profil set aktiv = false where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('anna', 'd5_aus', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('bernd')));
select pg_temp.rufe_als('anna', 'd5_start', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('bernd')));
update public.nutzer_profil set aktiv = true where id = pg_temp.pid('bernd');
insert into tap (zeile) select is(pg_temp.wert('d5_aus'), 'SK156', 'D5: deaktiviertes Konto → SK156');
insert into tap (zeile) select is(pg_temp.satz('d5_aus'),
  'Für ein deaktiviertes Konto lässt sich keine Bestätigung schicken.',
  'D5: der SK156-Satz woertlich');
insert into tap (zeile) select is(pg_temp.wert('d5_start'), 'SK114',
  'D5: nutzer_startcode_schicken am deaktivierten Konto bleibt SK114');

-- ---------------------------------------------------------------------------
-- D2: Deaktivieren
-- ---------------------------------------------------------------------------

-- Eine offene Bestaetigung OHNE offene Mail (die Mail ist schon versendet),
-- eine schon bestaetigte, und eine offene Startcode-Freigabe.
update public.nutzer_profil set startcode_mail_bis = clock_timestamp() + interval '5 minutes'
 where id = pg_temp.pid('bernd');
insert into private.adresse_bestaetigung (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values ('41300000-0000-4000-8000-0000000000d2', pg_temp.pid('bernd'), 'bernd.code413@example.org',
        sha256(convert_to('zzz413offen', 'UTF8')), 'zzz413offen', clock_timestamp() + interval '7 days');
insert into private.adresse_bestaetigung (id, profil_id, adresse, schluessel_hash, gueltig_bis, bestaetigt_am)
values ('41300000-0000-4000-8000-0000000000d3', pg_temp.pid('bernd'), 'bernd.code413@example.org',
        sha256(convert_to('zzz413fertig', 'UTF8')), clock_timestamp() + interval '6 days',
        clock_timestamp() - interval '1 hour');

select pg_temp.rufe_als('anna', 'd2_aus', format('public.nutzer_aktiv_setzen(%L, false)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d2_aus'), 'kein Fehler', 'D2: Deaktivieren laeuft durch');
insert into tap (zeile) select is(
  (select startcode_mail_bis from public.nutzer_profil where id = pg_temp.pid('bernd')),
  null, 'D2: startcode_mail_bis ist geleert');
insert into tap (zeile) select ok(
  (select gueltig_bis <= clock_timestamp() and schluessel is null
     from private.adresse_bestaetigung where id = '41300000-0000-4000-8000-0000000000d2'),
  'D2: die offene Bestaetigung ist abgelaufen und ohne Klartext-Schluessel');
insert into tap (zeile) select ok(
  (select gueltig_bis > clock_timestamp() + interval '5 days'
     from private.adresse_bestaetigung where id = '41300000-0000-4000-8000-0000000000d3'),
  'D2: eine schon bestaetigte bleibt, wie sie ist');

select pg_temp.rufe_als('anna', 'd2_an', format('public.nutzer_aktiv_setzen(%L, true)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d2_an'), 'kein Fehler', 'D2: Reaktivieren laeuft durch');

-- ---------------------------------------------------------------------------
-- D3: mail_quittieren nach dem fuenften Fehlschlag
-- ---------------------------------------------------------------------------

-- versuche zaehlt mail_abholen beim Abholen; quittiert wird danach. Der
-- vierte Fehlschlag steht also bei versuche = 4, der fuenfte bei 5.
insert into private.adresse_bestaetigung (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values ('41300000-0000-4000-8000-0000000000e1', pg_temp.pid('bernd'), 'bernd.code413@example.org',
        sha256(convert_to('zzz413fehler', 'UTF8')), 'zzz413fehler', clock_timestamp() + interval '7 days');
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am, versuche, letzter_versuch_am)
values ('41300000-0000-4000-8000-0000000000e2', 'adresse_bestaetigen', '41300000-0000-4000-8000-0000000000e1',
        pg_temp.pid('bernd'), 'bernd.code413@example.org', clock_timestamp(), 4, clock_timestamp());

select pg_temp.rufe('d3_vier', 'public.mail_quittieren(''41300000-0000-4000-8000-0000000000e2'', ''fehler'', ''SMTP 451'')');
insert into tap (zeile) select is(pg_temp.wert('d3_vier'), 'kein Fehler', 'D3: der vierte Fehlschlag wird quittiert');
insert into tap (zeile) select is(
  (select schluessel from private.adresse_bestaetigung where id = '41300000-0000-4000-8000-0000000000e1'),
  'zzz413fehler', 'D3: nach dem vierten Fehlschlag steht der Schluessel noch');

update private.mail_ausgang set versuche = 5, letzter_versuch_am = clock_timestamp()
 where id = '41300000-0000-4000-8000-0000000000e2';
select pg_temp.rufe('d3_fuenf', 'public.mail_quittieren(''41300000-0000-4000-8000-0000000000e2'', ''fehler'', ''SMTP 451'')');
insert into tap (zeile) select is(pg_temp.wert('d3_fuenf'), 'kein Fehler', 'D3: der fuenfte Fehlschlag wird quittiert');
insert into tap (zeile) select is(
  (select schluessel from private.adresse_bestaetigung where id = '41300000-0000-4000-8000-0000000000e1'),
  null, 'D3: nach dem fuenften Fehlschlag ist der Schluessel leer');

delete from private.mail_ausgang;
delete from private.adresse_bestaetigung where profil_id = pg_temp.pid('bernd');

-- ---------------------------------------------------------------------------
-- D6: Adressvergleich ohne Gross-/Kleinschreibung und Leerraum am Rand
-- ---------------------------------------------------------------------------

-- D6a: nur die Schreibweise aendert sich (ueber die Verwaltung).
update public.nutzer_profil
   set email = 'Bernd.Code413@Example.org'
 where id = pg_temp.pid('bernd');
update public.nutzer_profil set email_bestaetigt_am = clock_timestamp() - interval '1 day'
 where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('anna', 'd6_schreibweise',
  format('public.nutzer_kontakt_setzen(%L, %L, %L)', pg_temp.pid('bernd'), 'Bernd 413', 'bernd.code413@example.org'));
insert into tap (zeile) select is(pg_temp.wert('d6_schreibweise'), 'kein Fehler', 'D6: Aenderung nur der Schreibweise laeuft durch');
insert into tap (zeile) select ok(
  (select email = 'bernd.code413@example.org' and email_bestaetigt_am is not null
     from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'D6: die neue Schreibweise steht, die Bestaetigung bleibt');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang where anlass = 'adresse_geaendert'),
  0, 'D6: und es ist keine adresse_geaendert-Zeile eingereiht');

-- Gegenprobe: eine echte Aenderung setzt zurueck und meldet.
update public.nutzer_profil set email = 'bernd.anders413@example.org' where id = pg_temp.pid('bernd');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is null from public.nutzer_profil where id = pg_temp.pid('bernd'))
  and (select count(*) = 1 from private.mail_ausgang where anlass = 'adresse_geaendert'),
  'D6: eine echte Aenderung setzt die Bestaetigung zurueck und reiht adresse_geaendert ein (Gegenprobe)');

-- D6b: adresse_mit_code_bestaetigen, zugestellt_an nur in anderer Schreibweise.
delete from private.mail_ausgang;
update public.nutzer_profil set email = 'bernd.code413@example.org' where id = pg_temp.pid('bernd');
insert into public.passwort_ruecksetzung
  (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis, zugestellt_an, zugestellt_am)
values (pg_temp.aid('bernd'), 'recovery', '41300001',
        clock_timestamp() - interval '5 minutes', clock_timestamp() + interval '55 minutes',
        ' BERND.Code413@example.org', clock_timestamp() - interval '4 minutes');
update auth.users set recovery_token = '' where id = pg_temp.aid('bernd');
update public.nutzer_profil
   set email_bestaetigt_am = null, startcode_mail_bis = clock_timestamp() + interval '5 minutes'
 where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('bernd', 'd6_code', 'public.adresse_mit_code_bestaetigen(''41300001'')');
insert into tap (zeile) select is(pg_temp.wert('d6_code') || '|' || pg_temp.antwort('d6_code'),
  'kein Fehler|true', 'D6: adresse_mit_code_bestaetigen bestaetigt bei anderer Schreibweise von zugestellt_an');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is not null from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'D6: und die Adresse ist bestaetigt');

-- D6c: adresse_bestaetigen, Bestaetigung fuer eine andere Schreibweise.
update public.nutzer_profil set email_bestaetigt_am = null where id = pg_temp.pid('bernd');
insert into private.adresse_bestaetigung (profil_id, adresse, schluessel_hash, gueltig_bis)
values (pg_temp.pid('bernd'), 'Bernd.CODE413@example.org', sha256(convert_to('zzz413gross', 'UTF8')),
        clock_timestamp() + interval '7 days');
select pg_temp.rufe_als('bernd', 'd6_link', 'public.adresse_bestaetigen(''zzz413gross'')');
insert into tap (zeile) select is(pg_temp.wert('d6_link'), 'kein Fehler',
  'D6: adresse_bestaetigen bestaetigt bei anderer Schreibweise (kein SK155)');
select pg_temp.rufe_als('bernd', 'd6_link_zweimal', 'public.adresse_bestaetigen(''zzz413gross'')');
insert into tap (zeile) select is(pg_temp.wert('d6_link_zweimal'), 'kein Fehler',
  'D6: und zweimal getippt ist es beim zweiten Mal Erfolg');

-- D6d: mail_abholen schliesst eine Bestaetigung nicht, die sich nur in der
-- Schreibweise unterscheidet.
delete from private.mail_ausgang;
update public.nutzer_profil set email_bestaetigt_am = null where id = pg_temp.pid('bernd');
insert into private.adresse_bestaetigung (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values ('41300000-0000-4000-8000-0000000000f1', pg_temp.pid('bernd'), 'BERND.code413@example.org ',
        sha256(convert_to('zzz413abholen', 'UTF8')), 'zzz413abholen', clock_timestamp() + interval '7 days');
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values ('41300000-0000-4000-8000-0000000000f2', 'adresse_bestaetigen', '41300000-0000-4000-8000-0000000000f1',
        pg_temp.pid('bernd'), 'bernd.code413@example.org', clock_timestamp());
select public.mail_abholen(20);
insert into tap (zeile) select ok(
  (select verworfen_am is null and versuche = 1 from private.mail_ausgang
    where id = '41300000-0000-4000-8000-0000000000f2'),
  'D6: mail_abholen holt die Bestaetigung bei anderer Schreibweise ab, statt sie zu schliessen');

-- ---------------------------------------------------------------------------
-- D1: 55P03 im Mailzweig (Mutant, gilt nur in dieser Transaktion)
-- ---------------------------------------------------------------------------

delete from public.passwort_ruecksetzung where auth_user_id = pg_temp.aid('bernd');

create or replace function private.ruecksetz_mail_pruefen(p_user_id uuid, p_typ text)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception 'pgtap 413: Sperre nicht frei' using errcode = 'lock_not_available';
end;
$$;

create or replace function pg_temp.hook(p_auth uuid, p_typ text, p_code text)
returns jsonb language sql as $f$
  select private.auth_mail_abfangen(jsonb_build_object(
    'user', jsonb_build_object('id', p_auth),
    'email_data', jsonb_build_object('email_action_type', p_typ, 'token', p_code)))
$f$;

select pg_temp.rufe('d1_55p03', format('pg_temp.hook(%L, ''recovery'', ''41300031'')', pg_temp.aid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d1_55p03') || '|' || pg_temp.antwort('d1_55p03'),
  'kein Fehler|{}', 'D1: wirft der Mailzweig 55P03, antwortet der Hook trotzdem {}');
insert into tap (zeile) select is(
  (select code from public.passwort_ruecksetzung where auth_user_id = pg_temp.aid('bernd')),
  '41300031', 'D1: und der Code ist abgelegt');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
