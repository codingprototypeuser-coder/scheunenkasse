-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil A: der
-- Postausgang lernt Code-Mails (20261202100000_ruecksetzung_mail_ausgang.sql).
--
-- Gemessen wird: die neuen Mailarten im Check, die Empfaengerregel je
-- Mailart, die kurzen Abstaende der Code-Mails, die Schliessregeln
-- "Code abgelaufen, ersetzt oder eingeloest" und "Bestaetigung nicht mehr
-- gueltig", die Daten der Code-Mails, die festgehaltene alte Adresse bei
-- adresse_geaendert, zugestellt_an beim Quittieren (nur bei passender
-- anforderung_id), die Zeilenform der Nutzerliste, mail_letzte,
-- mail_stoerungen und mails_erneut_versuchen ohne Code-Mails, und die Rechte.
--
-- Ausgangslage wie 340: Postausgang leeren, Schalter aus, das Ziel des
-- Anstosses auf eine Test-URL tauschen. Rollen und Adressen gelten nur in
-- dieser Transaktion: anna Admin mit bestaetigter Adresse, bernd Benutzer mit
-- unbestaetigter. Alle Zeiten relativ zu clock_timestamp() (Memory: now()
-- steht in der Testtransaktion fest).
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

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';
grant select on profil to authenticated, service_role;

-- 3.66 (Task 4): Adresse und Bestaetigung in zwei Anweisungen. Der Trigger
-- nutzer_profil_adresse_geaendert macht eine geaenderte Adresse unbestaetigt,
-- auch wenn dieselbe Anweisung den Stempel setzt.
update public.nutzer_profil
   set rolle = 'admin', aktiv = true, email = 'anna.code410@example.org'
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set email_bestaetigt_am = clock_timestamp() - interval '1 day'
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set rolle = 'benutzer', aktiv = true, email = 'bernd.code410@example.org',
       email_bestaetigt_am = null
 where id = (select id from profil where name = 'bernd');

-- Je ein offener Code. recovery_token traegt einen eindeutigen Index
-- (recovery_token_idx, siehe 242): je Konto ein eigener Text.
delete from public.passwort_ruecksetzung
 where auth_user_id in (select auth_id from profil);
insert into public.passwort_ruecksetzung
  (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis, anforderung_id)
values
  ((select auth_id from profil where name = 'anna'), 'recovery', '12345678',
   clock_timestamp(), clock_timestamp() + interval '1 hour',
   '41000000-0000-4000-8000-0000000000a1'),
  ((select auth_id from profil where name = 'bernd'), 'recovery', '87654321',
   clock_timestamp(), clock_timestamp() + interval '1 hour',
   '41000000-0000-4000-8000-0000000000b1');
update auth.users set recovery_token = 'zzz-test-offen-410-' || id::text
 where id in (select auth_id from profil);

create temporary table befund (schluessel text primary key, wert text, satz text);
grant insert, select on befund to authenticated, service_role, anon;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated, service_role, anon;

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

-- Das Element einer Antwort von mail_abholen zu einer Zeile.
create or replace function pg_temp.element(p_schluessel text, p_id uuid)
returns jsonb language sql as $f$
  select e from ergebnis r, jsonb_array_elements(r.wert) e
   where r.schluessel = p_schluessel and e ->> 'id' = p_id::text
$f$;

-- ---------------------------------------------------------------------------
-- Form: Spalten, Tabelle, Check
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_column('public', 'nutzer_profil', 'email_bestaetigt_am',
  'nutzer_profil traegt email_bestaetigt_am');
insert into tap (zeile) select has_column('public', 'nutzer_profil', 'startcode_mail_bis',
  'nutzer_profil traegt startcode_mail_bis');
insert into tap (zeile) select is(
  (select count(*)::integer from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'nutzer_profil'
      and column_name in ('email_bestaetigt_am', 'startcode_mail_bis')
      and grantee in ('authenticated', 'anon')),
  0,
  'authenticated und anon haben kein Spaltenrecht auf die beiden neuen Spalten, wie bei email');

insert into tap (zeile) select col_not_null('public', 'passwort_ruecksetzung', 'anforderung_id',
  'anforderung_id ist nie null');
insert into tap (zeile) select ok(
  exists (select 1 from pg_catalog.pg_constraint c
           where c.conrelid = 'public.passwort_ruecksetzung'::regclass
             and c.contype = 'u'
             and c.conkey = array[(select attnum from pg_attribute
                                    where attrelid = 'public.passwort_ruecksetzung'::regclass
                                      and attname = 'anforderung_id')]::smallint[]),
  'anforderung_id ist eindeutig');
insert into tap (zeile) select has_column('public', 'passwort_ruecksetzung', 'zugestellt_an',
  'passwort_ruecksetzung traegt zugestellt_an');
insert into tap (zeile) select has_column('public', 'passwort_ruecksetzung', 'zugestellt_am',
  'passwort_ruecksetzung traegt zugestellt_am');

insert into tap (zeile) select has_table('private', 'adresse_bestaetigung',
  'private.adresse_bestaetigung existiert');
insert into tap (zeile) select ok(
  (select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'adresse_bestaetigung'),
  'RLS ist auf adresse_bestaetigung eingeschaltet');
insert into tap (zeile) select table_privs_are('private', 'adresse_bestaetigung', 'anon', array[]::text[],
  'anon hat keine Rechte auf adresse_bestaetigung');
insert into tap (zeile) select table_privs_are('private', 'adresse_bestaetigung', 'authenticated', array[]::text[],
  'authenticated hat keine Rechte auf adresse_bestaetigung');
insert into tap (zeile) select table_privs_are('private', 'adresse_bestaetigung', 'public', array[]::text[],
  'PUBLIC hat keine Rechte auf adresse_bestaetigung');

insert into tap (zeile) select lives_ok(
  $$insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am, verworfen_am)
    values ('ruecksetzcode', '41000000-0000-4000-8000-0000000000c0',
            (select id from profil where name = 'anna'), 'x@example.org',
            clock_timestamp(), clock_timestamp())$$,
  'C1: der Check nimmt ruecksetzcode an');
insert into tap (zeile) select throws_ok(
  $$insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse)
    values ('xyz', '41000000-0000-4000-8000-0000000000c1',
            (select id from profil where name = 'anna'), 'x@example.org')$$,
  '23514', null,
  'C1: der Check lehnt xyz ab');
delete from private.mail_ausgang where bezug_id = '41000000-0000-4000-8000-0000000000c0';

-- ---------------------------------------------------------------------------
-- Rechte der neuen Funktionen
-- ---------------------------------------------------------------------------

create temporary table neue_fn (signatur text primary key);
insert into neue_fn values
  ('private.ist_code_mail(text)'),
  ('private.ist_code_empfaenger(public.nutzer_profil,text)'),
  ('private.empfaenger_passt(private.mail_ausgang,public.nutzer_profil)'),
  ('private.code_mail_einreihen(text,uuid,public.nutzer_profil,text)');

insert into tap (zeile) select is(
  (select count(*)::integer from neue_fn where to_regprocedure(signatur) is not null),
  4, 'R1: die vier neuen privaten Funktionen existieren');
insert into tap (zeile) select ok(
  (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
     from neue_fn f join pg_proc p on p.oid = to_regprocedure(f.signatur)),
  'R1: alle vier sind security definer mit search_path = ''''');
insert into tap (zeile) select is(
  coalesce((select array_agg(signatur order by signatur) from neue_fn
             where has_function_privilege('anon', to_regprocedure(signatur), 'EXECUTE')
                or has_function_privilege('authenticated', to_regprocedure(signatur), 'EXECUTE')
                or has_function_privilege('public', to_regprocedure(signatur), 'EXECUTE')), '{}'::text[]),
  '{}'::text[],
  'R1: keine davon ist fuer anon, authenticated oder PUBLIC aufrufbar');

-- ---------------------------------------------------------------------------
-- E1: die Empfaengerregel der Code-Mails
-- ---------------------------------------------------------------------------

create temporary table np_anna as
select np from public.nutzer_profil np where np.id = (select id from profil where name = 'anna');
create temporary table np_bernd as
select np from public.nutzer_profil np where np.id = (select id from profil where name = 'bernd');

insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(jsonb_populate_record(np, '{"aktiv": false}'::jsonb), 'adresse_geaendert')
     from np_anna),
  false, 'E1: ein inaktives Profil ist kein Empfaenger, auch nicht fuer adresse_geaendert');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(np, 'ruecksetzcode') from np_bernd),
  false, 'E1: ruecksetzcode nicht ohne email_bestaetigt_am');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(np, 'ruecksetzcode') from np_anna),
  true, 'E1: ruecksetzcode mit bestaetigter Adresse');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(np, 'startcode') from np_bernd),
  true, 'E1: startcode auch an eine unbestaetigte Adresse');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(jsonb_populate_record(np, '{"email": null}'::jsonb), 'startcode')
     from np_bernd),
  false, 'E1: startcode nicht ohne Adresse');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(jsonb_populate_record(np, '{"auth_user_id": null}'::jsonb), 'startcode')
     from np_bernd),
  false, 'E1: kein Empfaenger ohne Anmeldekonto');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(np, 'passwort_geaendert') from np_bernd),
  false, 'E1: passwort_geaendert nicht ohne bestaetigte Adresse');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(jsonb_populate_record(np, '{"email": null}'::jsonb), 'adresse_geaendert')
     from np_anna),
  true, 'E1: adresse_geaendert braucht nur aktiv und Anmeldekonto');
insert into tap (zeile) select is(
  (select private.ist_code_empfaenger(np, 'test') from np_anna),
  false, 'E1: eine Benachrichtigung ist keine Code-Mail');
insert into tap (zeile) select ok(
  (select private.empfaenger_passt(jsonb_populate_record(null::private.mail_ausgang,
                                     '{"anlass": "startcode"}'::jsonb), np) from np_bernd)
  and not (select private.empfaenger_passt(jsonb_populate_record(null::private.mail_ausgang,
                                     '{"anlass": "test"}'::jsonb), np) from np_bernd),
  'E1: empfaenger_passt nimmt fuer Code-Mails die neue Regel, sonst ist_mail_empfaenger');

-- ---------------------------------------------------------------------------
-- F1: die Abstaende der Code-Mails
-- ---------------------------------------------------------------------------

create or replace function pg_temp.zeile(p_anlass text, p_versuche integer, p_vor interval)
returns private.mail_ausgang language sql as $f$
  select jsonb_populate_record(null::private.mail_ausgang,
           jsonb_build_object('anlass', p_anlass, 'versuche', p_versuche,
                              'letzter_versuch_am', clock_timestamp() - p_vor))
$f$;

insert into tap (zeile) select is(
  private.mail_faellig(pg_temp.zeile('ruecksetzcode', 1, interval '2 minutes'), clock_timestamp()),
  false, 'F1: Code-Mail nach einem Versuch vor 2 Minuten ist nicht faellig');
insert into tap (zeile) select is(
  private.mail_faellig(pg_temp.zeile('ruecksetzcode', 1, interval '4 minutes'), clock_timestamp()),
  true, 'F1: Code-Mail nach einem Versuch vor 4 Minuten ist faellig');
insert into tap (zeile) select is(
  private.mail_faellig(pg_temp.zeile('startcode', 4, interval '11 minutes'), clock_timestamp())::text
  || '|' ||
  private.mail_faellig(pg_temp.zeile('startcode', 4, interval '13 minutes'), clock_timestamp())::text,
  'false|true', 'F1: vor dem fuenften Versuch 12 Minuten Abstand');
insert into tap (zeile) select is(
  private.mail_faellig(pg_temp.zeile('test', 1, interval '4 minutes'), clock_timestamp()),
  false, 'F1: eine Benachrichtigung wartet weiter 5 Minuten');

-- ---------------------------------------------------------------------------
-- A: Schliessen und Abholen
-- ---------------------------------------------------------------------------

-- Bestaetigungen fuer bernd: eine gueltige, eine abgelaufene.
insert into private.adresse_bestaetigung
  (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values
  ('41000000-0000-4000-8000-0000000000d1', (select id from profil where name = 'bernd'),
   'bernd.code410@example.org', sha256(convert_to('schluessel-410-gueltig', 'UTF8')),
   'schluessel-410-gueltig', clock_timestamp() + interval '7 days'),
  ('41000000-0000-4000-8000-0000000000d2', (select id from profil where name = 'bernd'),
   'bernd.code410@example.org', sha256(convert_to('schluessel-410-alt', 'UTF8')),
   'schluessel-410-alt', clock_timestamp() - interval '1 minute');

insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values
  -- A1: Code ersetzt (die bezug_id ist nicht mehr die anforderung_id).
  ('41000000-0000-4000-8000-0000000001a1', 'ruecksetzcode', '41000000-0000-4000-8000-00000000dead',
   (select id from profil where name = 'anna'), 'anna.code410@example.org', clock_timestamp()),
  -- A2: gueltig, mit veralteter Adresse in der Zeile.
  ('41000000-0000-4000-8000-0000000001a2', 'ruecksetzcode', '41000000-0000-4000-8000-0000000000a1',
   (select id from profil where name = 'anna'), 'veraltet410@example.org', clock_timestamp()),
  -- A3: der Startcode an die unbestaetigte Adresse.
  ('41000000-0000-4000-8000-0000000001a3', 'startcode', '41000000-0000-4000-8000-0000000000b1',
   (select id from profil where name = 'bernd'), 'bernd.code410@example.org', clock_timestamp()),
  -- A4: adresse_geaendert an die alte Adresse.
  ('41000000-0000-4000-8000-0000000001a4', 'adresse_geaendert', '41000000-0000-4000-8000-0000000000e1',
   (select id from profil where name = 'anna'), 'anna.alt410@example.org', clock_timestamp()),
  -- A5: gueltige Bestaetigung.
  ('41000000-0000-4000-8000-0000000001a5', 'adresse_bestaetigen', '41000000-0000-4000-8000-0000000000d1',
   (select id from profil where name = 'bernd'), 'bernd.code410@example.org', clock_timestamp()),
  -- A6: abgelaufene Bestaetigung.
  ('41000000-0000-4000-8000-0000000001a6', 'adresse_bestaetigen', '41000000-0000-4000-8000-0000000000d2',
   (select id from profil where name = 'bernd'), 'bernd.code410@example.org', clock_timestamp()),
  -- A7: ruecksetzcode an bernd (unbestaetigt): nicht mehr Empfaenger.
  ('41000000-0000-4000-8000-0000000001a7', 'ruecksetzcode', '41000000-0000-4000-8000-0000000000b1',
   (select id from profil where name = 'bernd'), 'bernd.code410@example.org', clock_timestamp());

do $a$
begin
  set local role service_role;
  perform pg_temp.rufe('a', 'public.mail_abholen(20)');
  reset role;
end
$a$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'a'), 'kein Fehler',
  'A: service_role holt ab');

insert into tap (zeile) select is(
  (select letzter_fehler || '|' || (verworfen_am is not null)::text
     from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001a1'),
  'Code abgelaufen, ersetzt oder eingelöst|true',
  'A1: ein ersetzter Code wird ohne Versand geschlossen');
insert into tap (zeile) select ok(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a1') is null,
  'A1: und nicht geliefert');

insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a2') -> 'daten' -> 'code' ->> 'code',
  '12345678', 'A2: geliefert wird der abgelegte Code');
insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a2') ->> 'adresse',
  (select email from public.nutzer_profil where id = (select id from profil where name = 'anna')),
  'A2: an die Adresse aus nutzer_profil.email, neu gelesen');
insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a2') -> 'daten' -> 'code' ->> 'anmeldename',
  'anna.tresen@example.org', 'A2: der Anmeldename ist die volle Anmeldeadresse (keine Kunstdomain)');
insert into tap (zeile) select is(
  (select array_agg(k order by k)
     from jsonb_object_keys(pg_temp.element('a', '41000000-0000-4000-8000-0000000001a2') -> 'daten' -> 'code') k),
  array['anmeldename', 'code', 'gueltig_bis'], 'A2: code traegt code, gueltig_bis und anmeldename');

insert into tap (zeile) select is(
  (select array_agg(k order by k)
     from jsonb_object_keys(pg_temp.element('a', '41000000-0000-4000-8000-0000000001a3') -> 'daten' -> 'code') k),
  array['code', 'gueltig_bis'], 'A3: der Startcode traegt keinen Anmeldenamen');
insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a3') -> 'daten' -> 'code' ->> 'code',
  '87654321', 'A3: der Startcode geht an die unbestaetigte Adresse');

insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a4') ->> 'adresse',
  'anna.alt410@example.org', 'A4: adresse_geaendert geht an die festgehaltene alte Adresse');
insert into tap (zeile) select is(
  (select array_agg(k order by k)
     from jsonb_object_keys(pg_temp.element('a', '41000000-0000-4000-8000-0000000001a4') -> 'daten' -> 'hinweis') k),
  array['am', 'anmeldename'], 'A4: hinweis traegt am und anmeldename');

insert into tap (zeile) select is(
  pg_temp.element('a', '41000000-0000-4000-8000-0000000001a5') -> 'daten' -> 'bestaetigung' ->> 'schluessel',
  'schluessel-410-gueltig', 'A5: die Bestaetigung liefert den Klartext-Schluessel');

insert into tap (zeile) select is(
  (select letzter_fehler from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001a6'),
  'Bestätigung nicht mehr gültig', 'A6: eine abgelaufene Bestaetigung schliesst ohne Versand');
insert into tap (zeile) select ok(
  (select schluessel is null from private.adresse_bestaetigung where id = '41000000-0000-4000-8000-0000000000d2'),
  'A6: und verliert ihren Klartext-Schluessel');

insert into tap (zeile) select is(
  (select letzter_fehler from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001a7'),
  'Nicht mehr als Empfänger eingetragen',
  'A7: ruecksetzcode an eine unbestaetigte Adresse schliesst als nicht mehr Empfaenger');

-- ---------------------------------------------------------------------------
-- Q: Quittieren
-- ---------------------------------------------------------------------------

do $q1$
begin
  set local role service_role;
  perform pg_temp.rufe('q1', 'public.mail_quittieren(''41000000-0000-4000-8000-0000000001a2'', ''versendet'', null)');
  perform pg_temp.rufe('q5', 'public.mail_quittieren(''41000000-0000-4000-8000-0000000001a5'', ''versendet'', null)');
  reset role;
end
$q1$;

insert into tap (zeile) select is(
  (select zugestellt_an from public.passwort_ruecksetzung
    where anforderung_id = '41000000-0000-4000-8000-0000000000a1'),
  'anna.code410@example.org', 'Q1: versendet setzt zugestellt_an auf die Adresse der Mail');
insert into tap (zeile) select ok(
  (select zugestellt_am is not null from public.passwort_ruecksetzung
    where anforderung_id = '41000000-0000-4000-8000-0000000000a1'),
  'Q1: und zugestellt_am');
insert into tap (zeile) select ok(
  (select schluessel is null from private.adresse_bestaetigung where id = '41000000-0000-4000-8000-0000000000d1'),
  'Q5: eine versendete Bestaetigung verliert ihren Klartext-Schluessel');

-- Q2: Die Mail wurde abgeholt, dann kam eine neue Anforderung (neue
-- anforderung_id). Ihr Quittieren darf den neuen Code nicht als zugestellt
-- markieren.
update public.passwort_ruecksetzung
   set zugestellt_an = null, zugestellt_am = null
 where anforderung_id = '41000000-0000-4000-8000-0000000000a1';
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am)
values ('41000000-0000-4000-8000-0000000001b2', 'ruecksetzcode', '41000000-0000-4000-8000-00000000beef',
        (select id from profil where name = 'anna'), 'anna.code410@example.org', clock_timestamp(),
        1, clock_timestamp());

do $q2$
begin
  set local role service_role;
  perform pg_temp.rufe('q2', 'public.mail_quittieren(''41000000-0000-4000-8000-0000000001b2'', ''versendet'', null)');
  reset role;
end
$q2$;

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'q2'), '{"bereits_erledigt": false}'::jsonb,
  'Q2: die Mail mit veralteter bezug_id wird quittiert');
insert into tap (zeile) select ok(
  (select zugestellt_an is null and zugestellt_am is null from public.passwort_ruecksetzung
    where anforderung_id = '41000000-0000-4000-8000-0000000000a1'),
  'Q2: und setzt am neuen Code nichts');

-- Q6: Auch eine verworfene Bestaetigung (etwa die Positivliste in dev)
-- verliert ihren Klartext-Schluessel; die Zeile wird nie wieder abgeholt.
insert into private.adresse_bestaetigung
  (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values ('41000000-0000-4000-8000-0000000000d3', (select id from profil where name = 'bernd'),
        'bernd.code410@example.org', sha256(convert_to('schluessel-410-verworfen', 'UTF8')),
        'schluessel-410-verworfen', clock_timestamp() + interval '7 days');
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am)
values ('41000000-0000-4000-8000-0000000001b6', 'adresse_bestaetigen', '41000000-0000-4000-8000-0000000000d3',
        (select id from profil where name = 'bernd'), 'bernd.code410@example.org', clock_timestamp(),
        1, clock_timestamp());

do $q6$
begin
  set local role service_role;
  perform pg_temp.rufe('q6', 'public.mail_quittieren(''41000000-0000-4000-8000-0000000001b6'', ''verworfen'', ''In dev nicht freigegeben'')');
  reset role;
end
$q6$;

insert into tap (zeile) select ok(
  (select schluessel is null from private.adresse_bestaetigung where id = '41000000-0000-4000-8000-0000000000d3'),
  'Q6: eine verworfene Bestaetigung verliert ihren Klartext-Schluessel');

-- A9: abgelaufen schliesst, auch bei passender Kennung. Die abgeholte,
-- noch offene Zeile A3 (startcode an bernd) schliesst im Lauf a8.
update public.passwort_ruecksetzung set gueltig_bis = clock_timestamp() - interval '1 second'
 where anforderung_id = '41000000-0000-4000-8000-0000000000b1';

-- A8: eingeloest (recovery_token leer) schliesst, auch bei passender Kennung.
-- Erst nach Q: Der Lauf schloesse sonst auch die abgeholte Zeile A2.
update auth.users set recovery_token = '' where id = (select auth_id from profil where name = 'anna');
-- Seit 20261202100100 gilt "eingeloest" erst 2 Minuten nach der Anforderung
-- (GoTrue schreibt recovery_token womoeglich nach dem Hook); 411 misst beide
-- Seiten der Grenze.
update public.passwort_ruecksetzung set angefordert_am = clock_timestamp() - interval '3 minutes'
 where anforderung_id = '41000000-0000-4000-8000-0000000000a1';
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values ('41000000-0000-4000-8000-0000000001a8', 'startcode', '41000000-0000-4000-8000-0000000000a1',
        (select id from profil where name = 'anna'), 'anna.code410@example.org', clock_timestamp());

do $a8$
begin
  set local role service_role;
  perform pg_temp.rufe('a8', 'public.mail_abholen(20)');
  reset role;
end
$a8$;

insert into tap (zeile) select is(
  (select letzter_fehler from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001a8'),
  'Code abgelaufen, ersetzt oder eingelöst', 'A8: ein eingeloester Code schliesst ohne Versand');
insert into tap (zeile) select is(
  (select letzter_fehler from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001a3'),
  'Code abgelaufen, ersetzt oder eingelöst', 'A9: ein abgelaufener Code schliesst ohne Versand');
update auth.users set recovery_token = 'zzz-test-offen-410-' || id::text
 where id = (select auth_id from profil where name = 'anna');

-- ---------------------------------------------------------------------------
-- N: die Zeilenform der Nutzerliste und mail_letzte
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang where empfaenger_id = (select id from profil where name = 'anna');
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  verworfen_am, letzter_fehler)
values
  ('41000000-0000-4000-8000-0000000001c1', 'test', '41000000-0000-4000-8000-0000000000f1',
   (select id from profil where name = 'anna'), 'anna.code410@example.org',
   clock_timestamp() - interval '1 hour', clock_timestamp() - interval '1 hour', 'Testmail 410 verworfen'),
  ('41000000-0000-4000-8000-0000000001c2', 'ruecksetzcode', '41000000-0000-4000-8000-0000000000f2',
   (select id from profil where name = 'anna'), 'anna.code410@example.org',
   clock_timestamp(), clock_timestamp(), 'Code abgelaufen, ersetzt oder eingelöst');

create temporary table zeile_anna as
select private.nutzer_zeile(np, null) as z
  from public.nutzer_profil np where np.id = (select id from profil where name = 'anna');

insert into tap (zeile) select ok(
  (select z ? 'email_bestaetigt' and z ? 'hat_passwort' from zeile_anna),
  'N1: nutzer_zeile traegt email_bestaetigt und hat_passwort');
insert into tap (zeile) select is(
  (select z -> 'email_bestaetigt' from zeile_anna), 'true'::jsonb,
  'N1: email_bestaetigt ist true bei gesetztem email_bestaetigt_am');
insert into tap (zeile) select is(
  (select (z ->> 'hat_passwort')::boolean from zeile_anna),
  (select coalesce(u.encrypted_password, '') <> '' from auth.users u
    where u.id = (select auth_id from profil where name = 'anna')),
  'N1: hat_passwort folgt auth.users.encrypted_password');
insert into tap (zeile) select is(
  (select z -> 'mail_letzte' ->> 'fehler' from zeile_anna), 'Testmail 410 verworfen',
  'N2: mail_letzte uebergeht die juengere ruecksetzcode-Zeile');

-- ---------------------------------------------------------------------------
-- S: mail_stoerungen und mails_erneut_versuchen ohne Code-Mails
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang;
delete from private.mail_lauf;
insert into private.mail_ausgang (id, anlass, bezug_id, empfaenger_id, adresse, angelegt_am,
                                  versuche, letzter_versuch_am)
values
  -- gescheiterte Benachrichtigung
  ('41000000-0000-4000-8000-0000000001d1', 'test', '41000000-0000-4000-8000-000000000101',
   (select id from profil where name = 'anna'), 'anna.code410@example.org',
   clock_timestamp() - interval '1 hour', 5, clock_timestamp() - interval '10 minutes'),
  -- gescheiterte Code-Mail
  ('41000000-0000-4000-8000-0000000001d2', 'ruecksetzcode', '41000000-0000-4000-8000-000000000102',
   (select id from profil where name = 'anna'), 'anna.code410@example.org',
   clock_timestamp() - interval '1 hour', 5, clock_timestamp() - interval '10 minutes'),
  -- seit ueber 30 Minuten faellige Code-Mail, kein Lauf
  ('41000000-0000-4000-8000-0000000001d3', 'startcode', '41000000-0000-4000-8000-000000000103',
   (select id from profil where name = 'anna'), 'anna.code410@example.org',
   clock_timestamp() - interval '40 minutes', 0, null);

select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_id::text from profil where name = 'anna'),
                    'role', 'authenticated')::text, true);

do $s$
begin
  set local role authenticated;
  perform pg_temp.rufe('s_stoerungen', 'public.mail_stoerungen()');
  perform pg_temp.rufe('s_erneut', 'to_jsonb(public.mails_erneut_versuchen())');
  reset role;
end
$s$;

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's_stoerungen'),
  '{"gescheitert": 1, "versand_steht": false}'::jsonb,
  'S1: mail_stoerungen zaehlt die gescheiterte Code-Mail nicht, und eine faellige Code-Mail meldet kein versand_steht');
insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 's_erneut'), '1'::jsonb,
  'S2: mails_erneut_versuchen macht nur die Benachrichtigung wieder faellig');
insert into tap (zeile) select is(
  (select versuche from private.mail_ausgang where id = '41000000-0000-4000-8000-0000000001d2'),
  5, 'S2: die gescheiterte Code-Mail bleibt gescheitert');

-- ---------------------------------------------------------------------------
-- K: code_mail_einreihen
-- ---------------------------------------------------------------------------

delete from private.mail_ausgang;
create temporary table k_vorher as
select count(*)::integer as n from net.http_request_queue
 where url = 'https://mail-versand.test.invalid/functions/v1/mail-versand';

select private.code_mail_einreihen('ruecksetzcode', '41000000-0000-4000-8000-0000000000a1',
                                   np, 'anna.code410@example.org')
  from public.nutzer_profil np where np.id = (select id from profil where name = 'anna');
select private.code_mail_einreihen('ruecksetzcode', '41000000-0000-4000-8000-0000000000a1',
                                   np, 'anna.code410@example.org')
  from public.nutzer_profil np where np.id = (select id from profil where name = 'anna');
select private.code_mail_einreihen('ruecksetzcode', '41000000-0000-4000-8000-0000000000b1',
                                   np, 'bernd.code410@example.org')
  from public.nutzer_profil np where np.id = (select id from profil where name = 'bernd');

insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where anlass = 'ruecksetzcode' and empfaenger_id = (select id from profil where name = 'anna')),
  1, 'K1: code_mail_einreihen legt eine Zeile an, eine Wiederholung keine zweite');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where empfaenger_id = (select id from profil where name = 'bernd')),
  0, 'K2: ohne bestaetigte Adresse reiht es keinen ruecksetzcode ein');
insert into tap (zeile) select is(
  (select count(*)::integer from net.http_request_queue
    where url = 'https://mail-versand.test.invalid/functions/v1/mail-versand') - (select n from k_vorher),
  1, 'K3: nur die neue Zeile stoesst den Versand an, einmal');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
