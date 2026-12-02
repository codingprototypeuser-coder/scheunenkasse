-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil B: der
-- Hook reiht ein, der Trigger meldet "Passwort geaendert"
-- (20261202100100_ruecksetzung_hook.sql).
--
-- Gemessen wird:
--   H  der Hook legt den Code weiter immer ab und reiht nur ein, wenn alle
--      Bedingungen aus Entwurf 5.2 gelten (recovery, Profil aktiv mit
--      Adresse, bestaetigt oder offene Startcode-Freigabe);
--   S  der Startcode verbraucht die Freigabe genau einmal, nur fuer benutzer;
--   D  die Drossel: hoechstens 3 Ruecksetzmails je Profil und Stunde;
--   F  wirft der Mailzweig, antwortet der Hook trotzdem '{}' mit abgelegtem
--      Code (nie werfen, Entwurf 5.2);
--   T  der Trigger auf auth.users: erstes Passwort nein, Aenderung ja, und er
--      wirft nie;
--   M  mail_abholen schliesst "eingeloest" (recovery_token leer) erst, wenn
--      die Anforderung aelter als 2 Minuten ist;
--   R  Rechte und Form der beiden neuen Funktionen.
--
-- Ausgangslage wie 410: Postausgang leeren, das Ziel des Anstosses auf eine
-- Test-URL tauschen. Rollen, Adressen und Passwoerter gelten nur in dieser
-- Transaktion. Alle Zeiten relativ zu clock_timestamp().
-- ---------------------------------------------------------------------------

begin;

-- Die Warnungen des Mailzweigs (F, T) sind hier gewollt, nicht Rauschen.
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

-- anna: aktiv, bestaetigte Adresse, mit Passwort. bernd: aktiv, unbestaetigte
-- Adresse, mit Passwort.
-- 3.66 (Task 4): Adresse und Bestaetigung in zwei Anweisungen. Der Trigger
-- nutzer_profil_adresse_geaendert macht eine geaenderte Adresse unbestaetigt,
-- auch wenn dieselbe Anweisung den Stempel setzt.
update public.nutzer_profil
   set rolle = 'benutzer', aktiv = true, email = 'anna.code411@example.org',
       startcode_mail_bis = null
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set email_bestaetigt_am = clock_timestamp() - interval '1 day'
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set rolle = 'benutzer', aktiv = true, email = 'bernd.code411@example.org',
       email_bestaetigt_am = null, startcode_mail_bis = null
 where id = (select id from profil where name = 'bernd');

delete from public.passwort_ruecksetzung
 where auth_user_id in (select auth_id from profil);

-- Der Hook so gerufen, wie GoTrue ihn ruft (Muster aus 242).
create or replace function pg_temp.hook(p_auth uuid, p_typ text, p_code text)
returns jsonb language sql as $f$
  select private.auth_mail_abfangen(jsonb_build_object(
    'user', jsonb_build_object('id', p_auth),
    'email_data', jsonb_build_object('email_action_type', p_typ, 'token', p_code)))
$f$;

create or replace function pg_temp.zeilen(p_name text, p_anlass text)
returns integer language sql as $f$
  select count(*)::integer from private.mail_ausgang m
   where m.empfaenger_id = (select id from profil where name = p_name)
     and m.anlass = p_anlass
$f$;

create or replace function pg_temp.code(p_name text)
returns text language sql as $f$
  select pr.code from public.passwort_ruecksetzung pr
   where pr.auth_user_id = (select auth_id from profil where name = p_name)
$f$;

-- Haelt fest, ob ein Aufruf geworfen hat, statt die Datei abzubrechen.
create temporary table befund (schluessel text primary key, wert text, antwort jsonb);

create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare code text; antwort jsonb;
begin
  begin
    execute 'select ' || p_aufruf into antwort;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values (p_schluessel, code, antwort);
end
$f$;

-- ---------------------------------------------------------------------------
-- R: Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'ruecksetz_mail_pruefen', array['uuid', 'text'],
  'R1: private.ruecksetz_mail_pruefen(uuid, text) existiert');
insert into tap (zeile) select has_function('private', 'passwort_geaendert_melden', array[]::text[],
  'R1: private.passwort_geaendert_melden() existiert');
insert into tap (zeile) select has_trigger('auth', 'users', 'auth_users_passwort_geaendert',
  'R1: der Trigger auth_users_passwort_geaendert liegt auf auth.users');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('ruecksetz_mail_pruefen', 'passwort_geaendert_melden')
      and p.prosecdef
      and p.proconfig @> array['search_path=""', 'lock_timeout=200ms']),
  2,
  'R2: beide sind security definer mit search_path = '''' und lock_timeout = 200ms');

-- Ueber pg_proc statt ueber den Namen: So scheitert die Zusicherung, statt
-- die Datei abzubrechen, solange es eine der Funktionen nicht gibt.
insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('ruecksetz_mail_pruefen', 'passwort_geaendert_melden')
      and not has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  2,
  'R3: beide sind fuer supabase_auth_admin, anon und authenticated nicht ausfuehrbar');

-- ---------------------------------------------------------------------------
-- H: der Hook
-- ---------------------------------------------------------------------------

-- H1: bestaetigte Adresse, mit Passwort.
select pg_temp.rufe('h1', format('pg_temp.hook(%L, ''recovery'', ''41100001'')',
                                 (select auth_id from profil where name = 'anna')));

insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h1'),
  'kein Fehler|{}', 'H1: der Hook antwortet {}');
insert into tap (zeile) select is(pg_temp.code('anna'), '41100001', 'H1: der Code ist abgelegt');
insert into tap (zeile) select is(pg_temp.zeilen('anna', 'ruecksetzcode'), 1,
  'H1: bestaetigte Adresse mit Passwort: genau eine ruecksetzcode-Zeile');
insert into tap (zeile) select is(
  (select m.bezug_id from private.mail_ausgang m
    where m.empfaenger_id = (select id from profil where name = 'anna') and m.anlass = 'ruecksetzcode'),
  (select pr.anforderung_id from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'anna')),
  'H1: bezug_id ist die anforderung_id dieser Anforderung');
insert into tap (zeile) select is(
  (select m.adresse from private.mail_ausgang m
    where m.empfaenger_id = (select id from profil where name = 'anna') and m.anlass = 'ruecksetzcode'),
  'anna.code411@example.org', 'H1: an die Kontaktadresse des Profils');
insert into tap (zeile) select is(
  (select pr.zugestellt_an from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'anna')),
  null, 'H1: zugestellt_an ist bei einer neuen Anforderung leer');

-- H2: ein zweiter Upsert setzt eine neue anforderung_id und leert zugestellt_*.
update public.passwort_ruecksetzung
   set zugestellt_an = 'alt411@example.org', zugestellt_am = clock_timestamp()
 where auth_user_id = (select auth_id from profil where name = 'anna');
create temporary table alte_anforderung as
select pr.anforderung_id from public.passwort_ruecksetzung pr
 where pr.auth_user_id = (select auth_id from profil where name = 'anna');

select pg_temp.hook((select auth_id from profil where name = 'anna'), 'recovery', '41100002');

insert into tap (zeile) select ok(
  (select pr.anforderung_id <> (select anforderung_id from alte_anforderung)
          and pr.zugestellt_an is null and pr.zugestellt_am is null
     from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'anna')),
  'H2: jede Anforderung bekommt eine neue anforderung_id, zugestellt_an und zugestellt_am werden leer');
insert into tap (zeile) select is(pg_temp.zeilen('anna', 'ruecksetzcode'), 2,
  'H2: und eine eigene Mail');

-- Q: Die Mail der ersetzten Anforderung wird noch quittiert (sie war schon
-- unterwegs). zugestellt_an darf nicht am neuen, nie verschickten Code
-- landen (Review Focus 2).
select public.mail_quittieren(m.id, 'versendet', null)
  from private.mail_ausgang m
 where m.empfaenger_id = (select id from profil where name = 'anna')
   and m.bezug_id = (select anforderung_id from alte_anforderung);
insert into tap (zeile) select ok(
  (select pr.zugestellt_an is null and pr.zugestellt_am is null
     from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'anna')),
  'Q1: mail_quittieren mit der alten bezug_id setzt zugestellt_an am neuen Code nicht');

select public.mail_quittieren(m.id, 'versendet', null)
  from private.mail_ausgang m
  join public.passwort_ruecksetzung pr on pr.anforderung_id = m.bezug_id
 where m.empfaenger_id = (select id from profil where name = 'anna')
   and pr.auth_user_id = (select auth_id from profil where name = 'anna');
insert into tap (zeile) select is(
  (select pr.zugestellt_an from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'anna')),
  'anna.code411@example.org', 'Q2: die Mail der geltenden Anforderung setzt zugestellt_an');

-- H3: unbestaetigte Adresse, mit Passwort.
select pg_temp.rufe('h3', format('pg_temp.hook(%L, ''recovery'', ''41100003'')',
                                 (select auth_id from profil where name = 'bernd')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h3'),
  'kein Fehler|{}', 'H3: unbestaetigte Adresse: kein Fehler, Antwort {}');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  0, 'H3: unbestaetigte Adresse mit Passwort: keine Zeile');
insert into tap (zeile) select is(pg_temp.code('bernd'), '41100003', 'H3: der Code ist trotzdem abgelegt');

-- H4: inaktiv, auch mit bestaetigter Adresse.
update public.nutzer_profil set aktiv = false, email_bestaetigt_am = clock_timestamp()
 where id = (select id from profil where name = 'bernd');
select pg_temp.rufe('h4', format('pg_temp.hook(%L, ''recovery'', ''41100004'')',
                                 (select auth_id from profil where name = 'bernd')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h4'),
  'kein Fehler|{}', 'H4: inaktives Profil: kein Fehler, Antwort {}');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  0, 'H4: inaktives Profil: keine Zeile');
insert into tap (zeile) select is(pg_temp.code('bernd'), '41100004', 'H4: der Code ist trotzdem abgelegt');

-- H5: ohne Adresse.
-- 3.66 (Task 4): erst die Bestaetigung zuruecknehmen. Sonst meldete der
-- Trigger nutzer_profil_adresse_gemeldet das Leeren der bestaetigten Adresse
-- mit einer adresse_geaendert-Zeile an die alte, und H5 zaehlte sie mit.
update public.nutzer_profil set email_bestaetigt_am = null
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set aktiv = true, email = null
 where id = (select id from profil where name = 'bernd');
select pg_temp.rufe('h5', format('pg_temp.hook(%L, ''recovery'', ''41100005'')',
                                 (select auth_id from profil where name = 'bernd')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h5'),
  'kein Fehler|{}', 'H5: Profil ohne Adresse: kein Fehler, Antwort {}');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  0, 'H5: Profil ohne Adresse: keine Zeile');
insert into tap (zeile) select is(pg_temp.code('bernd'), '41100005', 'H5: der Code ist trotzdem abgelegt');

-- H6: Mailart email_change an die bestaetigte Adresse.
select pg_temp.rufe('h6', format('pg_temp.hook(%L, ''email_change'', ''41100006'')',
                                 (select auth_id from profil where name = 'anna')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h6'),
  'kein Fehler|{}', 'H6: email_change: kein Fehler, Antwort {}');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'anna')),
  2, 'H6: email_change: keine weitere Zeile');
insert into tap (zeile) select is(pg_temp.code('anna'), '41100006', 'H6: der Code ist trotzdem abgelegt');

-- H7: ein Anmeldekonto ohne Profil.
insert into auth.users (id, instance_id, aud, role, email)
values ('41100000-0000-4000-8000-0000000000ff', '00000000-0000-0000-0000-000000000000',
        'authenticated', 'authenticated', 'zzz-test-411@example.org');
delete from public.nutzer_profil where auth_user_id = '41100000-0000-4000-8000-0000000000ff';
select pg_temp.rufe('h7', 'pg_temp.hook(''41100000-0000-4000-8000-0000000000ff'', ''recovery'', ''41100007'')');
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'h7'),
  'kein Fehler|{}', 'H7: Konto ohne Profil: kein Fehler, Antwort {}');
insert into tap (zeile) select is(
  (select pr.code from public.passwort_ruecksetzung pr
    where pr.auth_user_id = '41100000-0000-4000-8000-0000000000ff'),
  '41100007', 'H7: der Code ist trotzdem abgelegt');
insert into tap (zeile) select is((select count(*)::integer from private.mail_ausgang), 2,
  'H7: und nichts eingereiht (weiter nur die zwei Zeilen von anna)');

-- ---------------------------------------------------------------------------
-- S: der Startcode
-- ---------------------------------------------------------------------------

-- bernd ohne Passwort, Rolle benutzer, unbestaetigte Adresse, Freigabe offen.
-- Das Leeren des Passworts geschieht bei unbestaetigter Adresse: Der Trigger
-- reiht dann nichts ein (T prueft ihn eigens).
update public.nutzer_profil
   set email = 'bernd.code411@example.org', email_bestaetigt_am = null,
       startcode_mail_bis = clock_timestamp() + interval '1 hour'
 where id = (select id from profil where name = 'bernd');
update auth.users set encrypted_password = '' where id = (select auth_id from profil where name = 'bernd');

select pg_temp.rufe('s1', format('pg_temp.hook(%L, ''recovery'', ''41100011'')',
                                 (select auth_id from profil where name = 'bernd')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 's1'),
  'kein Fehler|{}', 'S1: Startcode: kein Fehler, Antwort {}');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'startcode'), 1,
  'S1: ohne Passwort, benutzer, Freigabe offen: eine startcode-Zeile');
insert into tap (zeile) select is(
  (select m.bezug_id from private.mail_ausgang m
    where m.empfaenger_id = (select id from profil where name = 'bernd') and m.anlass = 'startcode'),
  (select pr.anforderung_id from public.passwort_ruecksetzung pr
    where pr.auth_user_id = (select auth_id from profil where name = 'bernd')),
  'S1: bezug_id ist die anforderung_id');
insert into tap (zeile) select is(
  (select startcode_mail_bis from public.nutzer_profil where id = (select id from profil where name = 'bernd')),
  null, 'S1: die Freigabe ist danach verbraucht');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'ruecksetzcode'), 0,
  'S1: und es geht kein Ruecksetzcode an die unbestaetigte Adresse');

-- S2: ein zweiter Aufruf ohne Freigabe.
select pg_temp.hook((select auth_id from profil where name = 'bernd'), 'recovery', '41100012');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  1, 'S2: zweiter Aufruf ohne Freigabe: keine weitere Zeile');
insert into tap (zeile) select is(pg_temp.code('bernd'), '41100012', 'S2: der Code ist trotzdem abgelegt');

-- S3: Rolle verwalter, Freigabe offen.
update public.nutzer_profil
   set rolle = 'verwalter', startcode_mail_bis = clock_timestamp() + interval '1 hour'
 where id = (select id from profil where name = 'bernd');
select pg_temp.hook((select auth_id from profil where name = 'bernd'), 'recovery', '41100013');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  1, 'S3: ohne Passwort, Rolle verwalter, Freigabe offen: keine Zeile');
insert into tap (zeile) select ok(
  (select startcode_mail_bis is not null from public.nutzer_profil
    where id = (select id from profil where name = 'bernd')),
  'S3: und die Freigabe bleibt unverbraucht');

-- S4: benutzer, Freigabe abgelaufen.
update public.nutzer_profil
   set rolle = 'benutzer', startcode_mail_bis = clock_timestamp() - interval '1 second'
 where id = (select id from profil where name = 'bernd');
select pg_temp.hook((select auth_id from profil where name = 'bernd'), 'recovery', '41100014');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  1, 'S4: abgelaufene Freigabe: keine Zeile');

-- ---------------------------------------------------------------------------
-- D: die Drossel
-- ---------------------------------------------------------------------------

-- anna hat aus H1 und H2 schon zwei ruecksetzcode-Zeilen in dieser Stunde.
select pg_temp.hook((select auth_id from profil where name = 'anna'), 'recovery', '41100021');
insert into tap (zeile) select is(pg_temp.zeilen('anna', 'ruecksetzcode'), 3,
  'D1: der dritte Aufruf binnen einer Stunde reiht noch ein');

select pg_temp.rufe('d2', format('pg_temp.hook(%L, ''recovery'', ''41100022'')',
                                 (select auth_id from profil where name = 'anna')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'd2'),
  'kein Fehler|{}', 'D2: gedrosselt: kein Fehler, Antwort {}');
insert into tap (zeile) select is(pg_temp.zeilen('anna', 'ruecksetzcode'), 3,
  'D2: der vierte Aufruf binnen einer Stunde reiht keine vierte Zeile ein');
insert into tap (zeile) select is(pg_temp.code('anna'), '41100022', 'D2: der Code ist trotzdem abgelegt');

-- D3: Zeilen, die aelter als eine Stunde sind, zaehlen nicht.
update private.mail_ausgang set angelegt_am = clock_timestamp() - interval '61 minutes'
 where empfaenger_id = (select id from profil where name = 'anna') and anlass = 'ruecksetzcode';
select pg_temp.hook((select auth_id from profil where name = 'anna'), 'recovery', '41100023');
insert into tap (zeile) select is(pg_temp.zeilen('anna', 'ruecksetzcode'), 4,
  'D3: nach einer Stunde reiht der Hook wieder ein');

-- ---------------------------------------------------------------------------
-- T: der Trigger "Passwort geaendert"
-- ---------------------------------------------------------------------------

-- bernd hat seit S kein Passwort. Jetzt mit bestaetigter Adresse.
update public.nutzer_profil set email_bestaetigt_am = clock_timestamp()
 where id = (select id from profil where name = 'bernd');

update auth.users set encrypted_password = 'zzz-hash-411-a'
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'passwort_geaendert'), 0,
  'T1: das erste Passwort (vorher leer) reiht nichts ein');

update auth.users set encrypted_password = 'zzz-hash-411-b'
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'passwort_geaendert'), 1,
  'T2: eine Aenderung von einem Passwort auf ein anderes reiht passwort_geaendert ein');
insert into tap (zeile) select is(
  (select m.adresse from private.mail_ausgang m
    where m.empfaenger_id = (select id from profil where name = 'bernd') and m.anlass = 'passwort_geaendert'),
  'bernd.code411@example.org', 'T2: an die bestaetigte Kontaktadresse');

-- T3: derselbe Wert noch einmal geschrieben ist keine Aenderung.
update auth.users set encrypted_password = 'zzz-hash-411-b'
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'passwort_geaendert'), 1,
  'T3: derselbe Hash noch einmal reiht nichts ein');

-- T4: unbestaetigte Adresse: keine Mail.
update public.nutzer_profil set email_bestaetigt_am = null
 where id = (select id from profil where name = 'bernd');
update auth.users set encrypted_password = 'zzz-hash-411-c'
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(pg_temp.zeilen('bernd', 'passwort_geaendert'), 1,
  'T4: bei unbestaetigter Adresse reiht der Trigger nichts ein');

-- T5: er wirft nie, auch wenn das Einreihen wirft. Die Ersatzfassung gilt
-- nur in dieser Transaktion.
update public.nutzer_profil set email_bestaetigt_am = clock_timestamp()
 where id = (select id from profil where name = 'bernd');
create or replace function private.code_mail_einreihen(
  p_anlass text, p_bezug uuid, p_profil public.nutzer_profil, p_adresse text)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception 'pgtap 411: Einreihen wirft';
end;
$$;

create or replace function pg_temp.passwort_setzen(p_auth uuid, p_hash text)
returns jsonb language plpgsql as $f$
begin
  update auth.users set encrypted_password = p_hash where id = p_auth;
  return '{}'::jsonb;
end
$f$;

select pg_temp.rufe('t5', format('pg_temp.passwort_setzen(%L, ''zzz-hash-411-d'')',
                                 (select auth_id from profil where name = 'bernd')));
insert into tap (zeile) select is((select wert from befund where schluessel = 't5'), 'kein Fehler',
  'T5: wirft das Einreihen, scheitert die Passwortaenderung trotzdem nicht');
insert into tap (zeile) select ok(
  (select encrypted_password = 'zzz-hash-411-d' from auth.users
    where id = (select auth_id from profil where name = 'bernd')),
  'T5: und das neue Passwort steht');

-- ---------------------------------------------------------------------------
-- F: wirft der Mailzweig, antwortet der Hook trotzdem
-- ---------------------------------------------------------------------------

create or replace function private.ruecksetz_mail_pruefen(p_user_id uuid, p_typ text)
returns void language plpgsql set search_path = '' as $$
begin
  raise exception 'pgtap 411: Mailzweig wirft';
end;
$$;

select pg_temp.rufe('f1', format('pg_temp.hook(%L, ''recovery'', ''41100031'')',
                                 (select auth_id from profil where name = 'anna')));
insert into tap (zeile) select is((select wert || '|' || antwort::text from befund where schluessel = 'f1'),
  'kein Fehler|{}', 'F1: wirft ruecksetz_mail_pruefen, antwortet der Hook trotzdem {}');
insert into tap (zeile) select is(pg_temp.code('anna'), '41100031', 'F1: und der Code ist abgelegt');

-- ---------------------------------------------------------------------------
-- M: mail_abholen schliesst "eingeloest" erst nach 2 Minuten
--
-- GoTrue schreibt recovery_token womoeglich erst nach der Transaktion des
-- Hooks, pg_net feuert aber schon rund 55 ms danach (Entwurf 8 Nr. 1). Ein
-- leerer recovery_token bei einer frischen Anforderung heisst also noch
-- nicht "eingeloest".
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang;
update auth.users set recovery_token = '' where id = (select auth_id from profil where name = 'anna');
update public.passwort_ruecksetzung
   set angefordert_am = clock_timestamp(), gueltig_bis = clock_timestamp() + interval '1 hour'
 where auth_user_id = (select auth_id from profil where name = 'anna');
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
select '41100000-0000-4000-8000-000000000101', 'ruecksetzcode', pr.anforderung_id,
       (select id from profil where name = 'anna'), 'anna.code411@example.org', clock_timestamp()
  from public.passwort_ruecksetzung pr
 where pr.auth_user_id = (select auth_id from profil where name = 'anna');

select public.mail_abholen(20);
insert into tap (zeile) select ok(
  (select verworfen_am is null and versuche = 1 from private.mail_ausgang
    where id = '41100000-0000-4000-8000-000000000101'),
  'M1: frische Anforderung mit leerem recovery_token: nicht geschlossen, sondern abgeholt');

update public.passwort_ruecksetzung set angefordert_am = clock_timestamp() - interval '3 minutes'
 where auth_user_id = (select auth_id from profil where name = 'anna');
select public.mail_abholen(20);
insert into tap (zeile) select is(
  (select letzter_fehler || '|' || (verworfen_am is not null)::text from private.mail_ausgang
    where id = '41100000-0000-4000-8000-000000000101'),
  'Code abgelaufen, ersetzt oder eingelöst|true',
  'M2: dieselbe Anforderung 3 Minuten alt mit leerem recovery_token: geschlossen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
