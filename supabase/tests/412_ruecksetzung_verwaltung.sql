-- ---------------------------------------------------------------------------
-- Passwort selbst zuruecksetzen per Mail (Spezifikation 3.66), Teil C:
-- Verwaltung und Bestaetigung (20261202100200_ruecksetzung_verwaltung.sql).
--
-- Gemessen wird:
--   R  Form und Rechte der vier neuen Funktionen und der beiden Trigger;
--   G  die Guards (SK001, SK002, SK107) der neuen Funktionen;
--   A  nutzer_anlegen: Pflichtadresse (SK146), Startcode-Freigabe nur fuer
--      benutzer;
--   N  nutzer_startcode_schicken (SK114, SK131, SK149, SK150);
--   L  nutzer_rolle_setzen: ueber benutzer erst mit Passwort (SK148);
--   K  nutzer_kontakt_setzen: eine gesetzte Adresse nicht leeren (SK147);
--   E  die Adresstrigger: geaendert heisst unbestaetigt, und adresse_geaendert
--      geht an die ALTE, bestaetigte Adresse;
--   D  Deaktivieren entwertet offene Codes und schliesst offene Code-Mails;
--   S  adresse_bestaetigung_senden (SK114, SK131, SK151, SK152);
--   B  adresse_bestaetigen (SK153, SK154, SK155, idempotent);
--   C  adresse_mit_code_bestaetigen (true nur mit allen Bedingungen);
--   P  passwort_geaendert_melden: ein geleertes Passwort meldet nichts.
--
-- Ausgangslage wie 410 und 411: Postausgang leeren, das Ziel des Anstosses
-- auf eine Test-URL tauschen. Anna ruft als Admin, Bernd ist das Ziel; beide
-- haben in dev ein Passwort. Alles gilt nur in dieser Transaktion.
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

-- Zuerst die Guards: Bernd ist inaktiv, Anna Benutzerin.
update public.nutzer_profil set aktiv = false
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set rolle = 'benutzer', aktiv = true
 where id = (select id from profil where name = 'anna');

delete from public.passwort_ruecksetzung
 where auth_user_id in (select auth_id from profil);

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

create or replace function pg_temp.pid(p_name text)
returns uuid language sql as $f$
  select id from profil where name = p_name
$f$;

-- ---------------------------------------------------------------------------
-- R: Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'nutzer_startcode_schicken', array['uuid'],
  'R1: public.nutzer_startcode_schicken(uuid) existiert');
insert into tap (zeile) select has_function('public', 'adresse_bestaetigung_senden', array['uuid'],
  'R1: public.adresse_bestaetigung_senden(uuid) existiert');
insert into tap (zeile) select has_function('public', 'adresse_bestaetigen', array['text'],
  'R1: public.adresse_bestaetigen(text) existiert');
insert into tap (zeile) select has_function('public', 'adresse_mit_code_bestaetigen', array['text'],
  'R1: public.adresse_mit_code_bestaetigen(text) existiert');
insert into tap (zeile) select has_trigger('public', 'nutzer_profil', 'nutzer_profil_adresse_geaendert',
  'R1: der Trigger nutzer_profil_adresse_geaendert liegt auf nutzer_profil');
insert into tap (zeile) select has_trigger('public', 'nutzer_profil', 'nutzer_profil_adresse_gemeldet',
  'R1: der Trigger nutzer_profil_adresse_gemeldet liegt auf nutzer_profil');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public', 'nutzer_startcode_schicken'),
                                     ('public', 'adresse_bestaetigung_senden'),
                                     ('public', 'adresse_bestaetigen'),
                                     ('public', 'adresse_mit_code_bestaetigen'),
                                     ('private', 'nutzer_adresse_entwerten'),
                                     ('private', 'nutzer_adresse_aenderung_melden'))
      and p.prosecdef
      and p.proconfig @> array['search_path=""']),
  6,
  'R2: alle sechs neuen Funktionen sind security definer mit search_path = ''''');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('nutzer_startcode_schicken', 'adresse_bestaetigung_senden',
                        'adresse_bestaetigen', 'adresse_mit_code_bestaetigen')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  4,
  'R3: die vier public-Funktionen: authenticated ja, anon nein');

-- Ueber pg_proc statt ueber den Namen: So scheitert die Zusicherung, statt
-- die Datei abzubrechen, solange es eine der Funktionen nicht gibt.
insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('adresse_bestaetigen', 'adresse_mit_code_bestaetigen')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')),
  2,
  'R4: adresse_bestaetigen und adresse_mit_code_bestaetigen sind fuer anon nicht ausfuehrbar');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('nutzer_adresse_entwerten', 'nutzer_adresse_aenderung_melden')
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and not has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  2,
  'R5: die beiden Triggerfunktionen sind fuer anon und authenticated nicht ausfuehrbar');

-- ---------------------------------------------------------------------------
-- G: Guards
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('bernd', 'g_sk001_startcode', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('anna')));
select pg_temp.rufe_als('bernd', 'g_sk001_senden', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('anna')));
select pg_temp.rufe_als('bernd', 'g_sk001_bestaetigen', 'public.adresse_bestaetigen(''abc'')');
select pg_temp.rufe_als('bernd', 'g_sk001_code', 'public.adresse_mit_code_bestaetigen(''12345678'')');
select pg_temp.rufe_als('anna', 'g_sk002_startcode', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('bernd')));
select pg_temp.rufe_als('anna', 'g_sk002_senden', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('bernd')));

insert into tap (zeile) select is(pg_temp.wert('g_sk001_startcode'), 'SK001', 'G1: Bernd (inaktiv): nutzer_startcode_schicken → SK001');
insert into tap (zeile) select is(pg_temp.wert('g_sk001_senden'), 'SK001', 'G1: Bernd (inaktiv): adresse_bestaetigung_senden → SK001');
insert into tap (zeile) select is(pg_temp.wert('g_sk001_bestaetigen'), 'SK001', 'G1: Bernd (inaktiv): adresse_bestaetigen → SK001');
insert into tap (zeile) select is(pg_temp.wert('g_sk001_code'), 'SK001', 'G1: Bernd (inaktiv): adresse_mit_code_bestaetigen → SK001');
insert into tap (zeile) select is(pg_temp.wert('g_sk002_startcode'), 'SK002', 'G2: Anna als Benutzerin: nutzer_startcode_schicken → SK002');
insert into tap (zeile) select is(pg_temp.wert('g_sk002_senden'), 'SK002', 'G2: Anna als Benutzerin: adresse_bestaetigung_senden → SK002');

-- Ab hier: Anna Admin, Bernd aktiv, benutzer, unbestaetigte Adresse.
update public.nutzer_profil set rolle = 'admin'
 where id = (select id from profil where name = 'anna');
update public.nutzer_profil
   set aktiv = true, rolle = 'benutzer', email = 'bernd.code412@example.org', startcode_mail_bis = null
 where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set email_bestaetigt_am = null
 where id = (select id from profil where name = 'bernd');

select pg_temp.rufe_als('anna', 'g_sk107_startcode', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('anna')));
select pg_temp.rufe_als('anna', 'g_sk107_senden', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('anna')));

insert into tap (zeile) select is(pg_temp.wert('g_sk107_startcode'), 'SK107', 'G3: das eigene Konto: nutzer_startcode_schicken → SK107');
insert into tap (zeile) select is(pg_temp.wert('g_sk107_senden'), 'SK107', 'G3: das eigene Konto: adresse_bestaetigung_senden → SK107');

-- ---------------------------------------------------------------------------
-- A: nutzer_anlegen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'a_ohne', format('public.nutzer_anlegen(%L, %L, %L, null)', 'zzz-test-412-ohne', 'Ohne', 'benutzer'));
select pg_temp.rufe_als('anna', 'a_leer', format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-412-ohne', 'Ohne', 'benutzer', '   '));
select pg_temp.rufe_als('anna', 'a_benutzer', format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-412-neu', 'Neu 412', 'benutzer', 'neu412@example.org'));
select pg_temp.rufe_als('anna', 'a_admin', format('public.nutzer_anlegen(%L, %L, %L, %L)', 'zzz-test-412-admin', 'Admin 412', 'admin', 'admin412@example.org'));

insert into tap (zeile) select is(pg_temp.wert('a_ohne'), 'SK146', 'A1: ohne Adresse → SK146');
insert into tap (zeile) select is(pg_temp.wert('a_leer'), 'SK146', 'A1: nur Leerzeichen als Adresse → SK146');
insert into tap (zeile) select is(pg_temp.wert('a_benutzer'), 'kein Fehler', 'A2: als benutzer mit Adresse angelegt');
insert into tap (zeile) select is(pg_temp.wert('a_admin'), 'kein Fehler', 'A3: als admin mit Adresse angelegt');

insert into profil
select 'neu', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'zzz-test-412-neu@konto.scheunenkasse.invalid';
insert into profil
select 'neuadmin', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'zzz-test-412-admin@konto.scheunenkasse.invalid';

insert into tap (zeile) select ok(
  (select np.startcode_mail_bis > clock_timestamp() + interval '9 minutes'
          and np.startcode_mail_bis <= clock_timestamp() + interval '10 minutes'
     from public.nutzer_profil np where np.id = pg_temp.pid('neu')),
  'A2: als benutzer: startcode_mail_bis steht rund 10 Minuten in der Zukunft');
insert into tap (zeile) select is(
  (select np.startcode_mail_bis from public.nutzer_profil np where np.id = pg_temp.pid('neuadmin')),
  null, 'A3: als admin: keine Startcode-Freigabe');
insert into tap (zeile) select is(
  (select np.email_bestaetigt_am from public.nutzer_profil np where np.id = pg_temp.pid('neu')),
  null, 'A2: die Adresse eines neuen Kontos ist unbestaetigt');

-- ---------------------------------------------------------------------------
-- N: nutzer_startcode_schicken
-- ---------------------------------------------------------------------------

update public.nutzer_profil set startcode_mail_bis = null where id = pg_temp.pid('neu');
select pg_temp.rufe_als('anna', 'n_ok', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('neu')));
insert into tap (zeile) select is(pg_temp.wert('n_ok'), 'kein Fehler', 'N1: neues Konto ohne Passwort, benutzer: laeuft durch');
insert into tap (zeile) select ok(
  (select np.startcode_mail_bis > clock_timestamp() + interval '9 minutes'
          and np.startcode_mail_bis <= clock_timestamp() + interval '10 minutes'
     from public.nutzer_profil np where np.id = pg_temp.pid('neu')),
  'N1: die Freigabe steht wieder rund 10 Minuten offen');
insert into tap (zeile) select is(
  (select antwort::jsonb ->> 'id' from befund where schluessel = 'n_ok'),
  pg_temp.pid('neu')::text, 'N1: die Antwort ist die Zeile des Kontos');

select pg_temp.rufe_als('anna', 'n_sk149', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('bernd')));
select pg_temp.rufe_als('anna', 'n_sk150', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('neuadmin')));
insert into tap (zeile) select is(pg_temp.wert('n_sk149'), 'SK149', 'N2: Konto mit Passwort → SK149');
insert into tap (zeile) select is(pg_temp.wert('n_sk150'), 'SK150', 'N3: Rolle admin → SK150');

-- N2b (Nachtrag 20261202100300): Der SK149-Satz verweist nicht mehr auf den
-- Knopf, der ihn ausgeloest hat; die Oberflaeche laedt die Liste neu.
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
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('bernd'))),
  'Dieses Konto hat inzwischen ein Passwort. Die Liste ist neu geladen, bitte noch einmal zurücksetzen.',
  'N2b: der SK149-Satz nennt keinen Knopf');

update public.nutzer_profil set email = null where id = pg_temp.pid('neu');
select pg_temp.rufe_als('anna', 'n_sk131', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('neu')));
update public.nutzer_profil set email = 'neu412@example.org', aktiv = false where id = pg_temp.pid('neu');
select pg_temp.rufe_als('anna', 'n_sk114', format('public.nutzer_startcode_schicken(%L)', pg_temp.pid('neu')));
update public.nutzer_profil set aktiv = true where id = pg_temp.pid('neu');
insert into tap (zeile) select is(pg_temp.wert('n_sk131'), 'SK131', 'N4: ohne Adresse → SK131');
insert into tap (zeile) select is(pg_temp.wert('n_sk114'), 'SK114', 'N5: inaktiv → SK114');

-- ---------------------------------------------------------------------------
-- L: nutzer_rolle_setzen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'l_sk148', format('public.nutzer_rolle_setzen(%L, %L)', pg_temp.pid('neu'), 'verwalter'));
insert into tap (zeile) select is(pg_temp.wert('l_sk148'), 'SK148', 'L1: verwalter fuer ein Konto ohne Passwort → SK148');
insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = pg_temp.pid('neu')),
  'benutzer', 'L1: die Rolle bleibt benutzer');

update auth.users set encrypted_password = 'zzz-hash-412-neu' where id = (select auth_id from profil where name = 'neu');
select pg_temp.rufe_als('anna', 'l_ok', format('public.nutzer_rolle_setzen(%L, %L)', pg_temp.pid('neu'), 'verwalter'));
insert into tap (zeile) select is(pg_temp.wert('l_ok'), 'kein Fehler', 'L2: mit Passwort: verwalter erlaubt');
insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = pg_temp.pid('neu')),
  'verwalter', 'L2: die Rolle ist verwalter');

-- ---------------------------------------------------------------------------
-- K: nutzer_kontakt_setzen leert keine gesetzte Adresse
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'k_sk147', format('public.nutzer_kontakt_setzen(%L, %L, %L)', pg_temp.pid('bernd'), 'Bernd', ''));
insert into tap (zeile) select is(pg_temp.wert('k_sk147'), 'SK147', 'K1: gesetzte Adresse leeren → SK147');
insert into tap (zeile) select is(
  (select email from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'bernd.code412@example.org', 'K1: die Adresse bleibt');

-- ---------------------------------------------------------------------------
-- E: die Adresstrigger
-- ---------------------------------------------------------------------------

-- E1: nur der Name aendert sich, die Adresse wird mitgeschrieben: bleibt
-- bestaetigt, keine Mail.
update public.nutzer_profil set email_bestaetigt_am = clock_timestamp() - interval '1 day'
 where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('anna', 'e_name', format('public.nutzer_kontakt_setzen(%L, %L, %L)', pg_temp.pid('bernd'), 'Bernd 412', 'bernd.code412@example.org'));
insert into tap (zeile) select is(pg_temp.wert('e_name'), 'kein Fehler', 'E1: Namensaenderung laeuft durch');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is not null from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'E1: dieselbe Adresse bleibt bestaetigt');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang where anlass = 'adresse_geaendert'),
  0, 'E1: keine adresse_geaendert-Zeile');

-- E2: Der Hook schreibt startcode_mail_bis; das ist keine Adressaenderung.
update public.nutzer_profil set startcode_mail_bis = clock_timestamp() + interval '5 minutes'
 where id = pg_temp.pid('bernd');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is not null from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'E2: ein update nur von startcode_mail_bis laesst die Bestaetigung stehen');

-- E3: bestaetigte Adresse wird geaendert.
select pg_temp.rufe_als('anna', 'e_neu', format('public.nutzer_kontakt_setzen(%L, %L, %L)', pg_temp.pid('bernd'), 'Bernd 412', 'bernd.neu412@example.org'));
insert into tap (zeile) select is(pg_temp.wert('e_neu'), 'kein Fehler', 'E3: Adressaenderung laeuft durch');
insert into tap (zeile) select is(
  (select email_bestaetigt_am from public.nutzer_profil where id = pg_temp.pid('bernd')),
  null, 'E3: die neue Adresse ist unbestaetigt');
insert into tap (zeile) select is(
  (select string_agg(m.adresse, ',') from private.mail_ausgang m
    where m.anlass = 'adresse_geaendert' and m.empfaenger_id = pg_temp.pid('bernd')),
  'bernd.code412@example.org', 'E3: genau eine adresse_geaendert-Zeile, an die ALTE Adresse');
insert into tap (zeile) select ok(
  (select m.bezug_id is not null from private.mail_ausgang m
    where m.anlass = 'adresse_geaendert' and m.empfaenger_id = pg_temp.pid('bernd')),
  'E3: mit eigener bezug_id');

-- E4: unbestaetigte Adresse wird geaendert: keine Mail.
select pg_temp.rufe_als('anna', 'e_unbestaetigt', format('public.nutzer_kontakt_setzen(%L, %L, %L)', pg_temp.pid('bernd'), 'Bernd 412', 'bernd.dritte412@example.org'));
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang where anlass = 'adresse_geaendert'),
  1, 'E4: aus einer unbestaetigten Adresse wird keine weitere Zeile');

-- E5: Die Bestaetigung faellt auch, wenn dieselbe Anweisung sie setzt.
update public.nutzer_profil
   set email = 'bernd.code412@example.org', email_bestaetigt_am = clock_timestamp()
 where id = pg_temp.pid('bernd');
insert into tap (zeile) select is(
  (select email_bestaetigt_am from public.nutzer_profil where id = pg_temp.pid('bernd')),
  null, 'E5: andere Adresse heisst unbestaetigt, ohne Ausnahme');

-- ---------------------------------------------------------------------------
-- D: Deaktivieren entwertet offene Codes
-- ---------------------------------------------------------------------------

insert into public.passwort_ruecksetzung (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis)
values ((select auth_id from profil where name = 'bernd'), 'recovery', '41200099',
        clock_timestamp(), clock_timestamp() + interval '1 hour');
update auth.users set recovery_token = 'zzz-token-412-deaktiv'
 where id = (select auth_id from profil where name = 'bernd');
insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
select 'ruecksetzcode', pr.anforderung_id, pg_temp.pid('bernd'), 'bernd.code412@example.org', clock_timestamp()
  from public.passwort_ruecksetzung pr
 where pr.auth_user_id = (select auth_id from profil where name = 'bernd');
insert into private.adresse_bestaetigung (id, profil_id, adresse, schluessel_hash, schluessel, gueltig_bis)
values ('41200000-0000-4000-8000-0000000000d1', pg_temp.pid('bernd'), 'bernd.code412@example.org',
        sha256(convert_to('zzz412deaktiv', 'UTF8')), 'zzz412deaktiv', clock_timestamp() + interval '7 days');
insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, angelegt_am)
values ('adresse_bestaetigen', '41200000-0000-4000-8000-0000000000d1', pg_temp.pid('bernd'),
        'bernd.code412@example.org', clock_timestamp());

select pg_temp.rufe_als('anna', 'd_aus', format('public.nutzer_aktiv_setzen(%L, false)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d_aus'), 'kein Fehler', 'D1: Deaktivieren laeuft durch');
insert into tap (zeile) select is(
  (select recovery_token from auth.users where id = (select auth_id from profil where name = 'bernd')),
  '', 'D1: recovery_token ist leer');
insert into tap (zeile) select is(
  (select count(*)::integer from public.passwort_ruecksetzung
    where auth_user_id = (select auth_id from profil where name = 'bernd')),
  0, 'D1: der Code ist geloescht');
insert into tap (zeile) select is(
  (select string_agg(m.anlass || ':' || coalesce(m.letzter_fehler, '-') || ':' || (m.verworfen_am is not null)::text,
                     ',' order by m.anlass)
     from private.mail_ausgang m
    where m.empfaenger_id = pg_temp.pid('bernd') and m.anlass in ('ruecksetzcode', 'adresse_bestaetigen')),
  'adresse_bestaetigen:Konto deaktiviert:true,ruecksetzcode:Konto deaktiviert:true',
  'D1: die offenen Code-Mails sind verworfen mit „Konto deaktiviert“');
insert into tap (zeile) select is(
  (select schluessel from private.adresse_bestaetigung where id = '41200000-0000-4000-8000-0000000000d1'),
  null, 'D1: die geschlossene Bestaetigung verliert ihren Klartext-Schluessel');

select pg_temp.rufe_als('anna', 'd_an', format('public.nutzer_aktiv_setzen(%L, true)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('d_an'), 'kein Fehler', 'D2: Reaktivieren laeuft durch');

-- ---------------------------------------------------------------------------
-- S: adresse_bestaetigung_senden
-- ---------------------------------------------------------------------------

delete from private.adresse_bestaetigung where profil_id = pg_temp.pid('bernd');

select pg_temp.rufe_als('anna', 's_ok', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('s_ok'), 'kein Fehler', 'S1: Konto mit Passwort, unbestaetigt: laeuft durch');
insert into tap (zeile) select is(
  (select count(*)::integer from private.adresse_bestaetigung where profil_id = pg_temp.pid('bernd')),
  1, 'S1: genau eine Bestaetigung');
insert into tap (zeile) select ok(
  (select ab.adresse = 'bernd.code412@example.org'
          and ab.schluessel ~ '^[0-9a-f]{64}$'
          and ab.schluessel_hash = sha256(convert_to(ab.schluessel, 'UTF8'))
          and ab.angelegt_von = pg_temp.pid('anna')
          and ab.gueltig_bis > clock_timestamp() + interval '6 days 23 hours'
          and ab.gueltig_bis <= clock_timestamp() + interval '7 days'
          and ab.bestaetigt_am is null
     from private.adresse_bestaetigung ab where ab.profil_id = pg_temp.pid('bernd')),
  'S1: Adresse, 64 Hex-Zeichen, Hash, angelegt_von und 7 Tage Frist stimmen');
insert into tap (zeile) select is(
  (select m.bezug_id from private.mail_ausgang m
    where m.anlass = 'adresse_bestaetigen' and m.empfaenger_id = pg_temp.pid('bernd') and m.verworfen_am is null),
  (select ab.id from private.adresse_bestaetigung ab where ab.profil_id = pg_temp.pid('bernd')),
  'S1: adresse_bestaetigen ist eingereiht, bezug_id ist die Bestaetigung');

select pg_temp.rufe_als('anna', 's_sk151', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('s_sk151'), 'SK151', 'S2: binnen einer Minute erneut → SK151');

update private.adresse_bestaetigung set angelegt_am = clock_timestamp() - interval '2 minutes'
 where profil_id = pg_temp.pid('bernd');
select pg_temp.rufe_als('anna', 's_wieder', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('bernd')));
insert into tap (zeile) select is(pg_temp.wert('s_wieder'), 'kein Fehler', 'S2: nach der Minute wieder erlaubt');

select pg_temp.rufe_als('anna', 's_sk152', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('neuadmin')));
insert into tap (zeile) select is(pg_temp.wert('s_sk152'), 'SK152', 'S3: Konto ohne Passwort → SK152');

update public.nutzer_profil set email = null where id = pg_temp.pid('neuadmin');
select pg_temp.rufe_als('anna', 's_sk131', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('neuadmin')));
update public.nutzer_profil set email = 'admin412@example.org', aktiv = false where id = pg_temp.pid('neuadmin');
select pg_temp.rufe_als('anna', 's_sk114', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('neuadmin')));
update public.nutzer_profil set aktiv = true where id = pg_temp.pid('neuadmin');
insert into tap (zeile) select is(pg_temp.wert('s_sk131'), 'SK131', 'S4: ohne Adresse → SK131');
insert into tap (zeile) select is(pg_temp.wert('s_sk114'), 'SK114', 'S5: inaktiv → SK114');

-- S6: schon bestaetigt: unveraendert, kein Fehler, keine neue Bestaetigung.
update public.nutzer_profil set email_bestaetigt_am = clock_timestamp() where id = pg_temp.pid('neu');
select pg_temp.rufe_als('anna', 's_bestaetigt', format('public.adresse_bestaetigung_senden(%L)', pg_temp.pid('neu')));
insert into tap (zeile) select is(pg_temp.wert('s_bestaetigt'), 'kein Fehler', 'S6: schon bestaetigt: kein Fehler');
insert into tap (zeile) select is(
  (select count(*)::integer from private.adresse_bestaetigung where profil_id = pg_temp.pid('neu')),
  0, 'S6: und keine Bestaetigung angelegt');

-- ---------------------------------------------------------------------------
-- B: adresse_bestaetigen
-- ---------------------------------------------------------------------------

-- Der Klartext der juengsten Bestaetigung fuer Bernd, gelesen als postgres.
create temporary table schluessel as
select ab.schluessel from private.adresse_bestaetigung ab
 where ab.profil_id = pg_temp.pid('bernd')
 order by ab.angelegt_am desc
 limit 1;

select pg_temp.rufe_als('anna', 'b_fremd', format('public.adresse_bestaetigen(%L)', (select schluessel from schluessel)));
select pg_temp.rufe_als('bernd', 'b_unbekannt', format('public.adresse_bestaetigen(%L)', repeat('0', 64)));
insert into tap (zeile) select is(pg_temp.wert('b_fremd'), 'SK153', 'B1: als anderes Konto → SK153');
insert into tap (zeile) select is(pg_temp.wert('b_unbekannt'), 'SK153', 'B1: unbekannter Schluessel → SK153');
insert into tap (zeile) select is(
  (select email_bestaetigt_am from public.nutzer_profil where id = pg_temp.pid('bernd')),
  null, 'B1: und nichts ist bestaetigt');

select pg_temp.rufe_als('bernd', 'b_ok', format('public.adresse_bestaetigen(%L)', (select schluessel from schluessel)));
insert into tap (zeile) select is(pg_temp.wert('b_ok'), 'kein Fehler', 'B2: richtiger Schluessel, richtiges Konto: bestaetigt');
insert into tap (zeile) select is(
  (select antwort::jsonb from befund where schluessel = 'b_ok'),
  '{"email": "bernd.code412@example.org"}'::jsonb, 'B2: die Antwort nennt die Adresse');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is not null from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'B2: email_bestaetigt_am ist gesetzt');
insert into tap (zeile) select ok(
  (select ab.bestaetigt_am is not null and ab.schluessel is null
     from private.adresse_bestaetigung ab
    where ab.schluessel_hash = sha256(convert_to((select schluessel from schluessel), 'UTF8'))),
  'B2: die Bestaetigung ist verbraucht und ohne Klartext');

select pg_temp.rufe_als('bernd', 'b_zweimal', format('public.adresse_bestaetigen(%L)', (select schluessel from schluessel)));
insert into tap (zeile) select is(pg_temp.wert('b_zweimal'), 'kein Fehler', 'B3: zweimal: beim zweiten Mal Erfolg');

-- B4: abgelaufen.
insert into private.adresse_bestaetigung (profil_id, adresse, schluessel_hash, gueltig_bis)
values (pg_temp.pid('bernd'), 'bernd.code412@example.org', sha256(convert_to('zzz412alt', 'UTF8')),
        clock_timestamp() - interval '1 minute');
update public.nutzer_profil set email_bestaetigt_am = null where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('bernd', 'b_sk154_alt', 'public.adresse_bestaetigen(''zzz412alt'')');
insert into tap (zeile) select is(pg_temp.wert('b_sk154_alt'), 'SK154', 'B4: abgelaufen → SK154');

-- B5: nach Adressaenderung. Eine frische Bestaetigung fuer die alte Adresse.
insert into private.adresse_bestaetigung (profil_id, adresse, schluessel_hash, gueltig_bis)
values (pg_temp.pid('bernd'), 'bernd.code412@example.org', sha256(convert_to('zzz412frisch', 'UTF8')),
        clock_timestamp() + interval '7 days');
update public.nutzer_profil set email = 'bernd.anders412@example.org' where id = pg_temp.pid('bernd');
select pg_temp.rufe_als('bernd', 'b_sk155', 'public.adresse_bestaetigen(''zzz412frisch'')');
insert into tap (zeile) select is(pg_temp.wert('b_sk155'), 'SK155', 'B5: nach Adressaenderung → SK155');

-- B6: schon benutzt, und die Adresse ist nicht mehr die bestaetigte.
select pg_temp.rufe_als('bernd', 'b_sk154_benutzt', format('public.adresse_bestaetigen(%L)', (select schluessel from schluessel)));
insert into tap (zeile) select is(pg_temp.wert('b_sk154_benutzt'), 'SK154', 'B6: benutzt, Adresse inzwischen anders → SK154');
insert into tap (zeile) select is(
  (select email_bestaetigt_am from public.nutzer_profil where id = pg_temp.pid('bernd')),
  null, 'B6: und die neue Adresse bleibt unbestaetigt');

-- ---------------------------------------------------------------------------
-- C: adresse_mit_code_bestaetigen
-- ---------------------------------------------------------------------------

-- Ausgangslage je Fall: Bernds Code ist an seine heutige Adresse zugestellt,
-- ungelesen, frisch und eingeloest (recovery_token leer).
create or replace function pg_temp.code_lage()
returns void language sql as $f$
  delete from public.passwort_ruecksetzung
   where auth_user_id = (select auth_id from profil where name = 'bernd');
  insert into public.passwort_ruecksetzung
    (auth_user_id, aktionstyp, code, angefordert_am, gueltig_bis, zugestellt_an, zugestellt_am)
  values ((select auth_id from profil where name = 'bernd'), 'recovery', '41200001',
          clock_timestamp() - interval '5 minutes', clock_timestamp() + interval '55 minutes',
          'bernd.anders412@example.org', clock_timestamp() - interval '4 minutes');
  update auth.users set recovery_token = ''
   where id = (select auth_id from profil where name = 'bernd');
  update public.nutzer_profil
     set email_bestaetigt_am = null, startcode_mail_bis = clock_timestamp() + interval '5 minutes'
   where id = (select id from profil where name = 'bernd');
$f$;

select pg_temp.code_lage();
select pg_temp.rufe_als('bernd', 'c_falsch', 'public.adresse_mit_code_bestaetigen(''41200002'')');

select pg_temp.code_lage();
update public.passwort_ruecksetzung set gelesen_am = clock_timestamp(), gelesen_von = pg_temp.pid('anna')
 where auth_user_id = (select auth_id from profil where name = 'bernd');
select pg_temp.rufe_als('bernd', 'c_gelesen', 'public.adresse_mit_code_bestaetigen(''41200001'')');

select pg_temp.code_lage();
update public.passwort_ruecksetzung set zugestellt_an = 'bernd.code412@example.org'
 where auth_user_id = (select auth_id from profil where name = 'bernd');
select pg_temp.rufe_als('bernd', 'c_andere_adresse', 'public.adresse_mit_code_bestaetigen(''41200001'')');

select pg_temp.code_lage();
update auth.users set recovery_token = 'zzz-token-412-offen'
 where id = (select auth_id from profil where name = 'bernd');
select pg_temp.rufe_als('bernd', 'c_token', 'public.adresse_mit_code_bestaetigen(''41200001'')');

select pg_temp.code_lage();
update public.passwort_ruecksetzung set angefordert_am = clock_timestamp() - interval '3 hours'
 where auth_user_id = (select auth_id from profil where name = 'bernd');
select pg_temp.rufe_als('bernd', 'c_alt', 'public.adresse_mit_code_bestaetigen(''41200001'')');

insert into tap (zeile) select is(pg_temp.wert('c_falsch') || '|' || (select antwort from befund where schluessel = 'c_falsch'),
  'kein Fehler|false', 'C1: falscher Code → false, ohne Fehler');
insert into tap (zeile) select is(pg_temp.wert('c_gelesen') || '|' || (select antwort from befund where schluessel = 'c_gelesen'),
  'kein Fehler|false', 'C2: von einem Admin gelesen → false');
insert into tap (zeile) select is(pg_temp.wert('c_andere_adresse') || '|' || (select antwort from befund where schluessel = 'c_andere_adresse'),
  'kein Fehler|false', 'C3: an eine andere als die heutige Adresse zugestellt → false');
insert into tap (zeile) select is(pg_temp.wert('c_token') || '|' || (select antwort from befund where schluessel = 'c_token'),
  'kein Fehler|false', 'C4: recovery_token noch gesetzt (nicht eingeloest) → false');
insert into tap (zeile) select is(pg_temp.wert('c_alt') || '|' || (select antwort from befund where schluessel = 'c_alt'),
  'kein Fehler|false', 'C5: aelter als 2 Stunden → false');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is null and startcode_mail_bis is not null
     from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'C1 bis C5: nichts bestaetigt, die Freigabe steht noch');

select pg_temp.code_lage();
select pg_temp.rufe_als('bernd', 'c_ok', 'public.adresse_mit_code_bestaetigen(''41200001'')');
insert into tap (zeile) select is(pg_temp.wert('c_ok') || '|' || (select antwort from befund where schluessel = 'c_ok'),
  'kein Fehler|true', 'C6: im Normalfall → true');
insert into tap (zeile) select ok(
  (select email_bestaetigt_am is not null and startcode_mail_bis is null
     from public.nutzer_profil where id = pg_temp.pid('bernd')),
  'C6: email_bestaetigt_am gesetzt, startcode_mail_bis geleert');

-- ---------------------------------------------------------------------------
-- P: passwort_geaendert_melden
-- ---------------------------------------------------------------------------

-- Bernd: aktiv, bestaetigt (aus C6), mit Passwort. Gegenprobe zuerst: ein
-- anderes, nicht leeres Passwort meldet.
update auth.users set encrypted_password = 'zzz-hash-412-p1'
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where anlass = 'passwort_geaendert' and empfaenger_id = pg_temp.pid('bernd')),
  1, 'P1: ein anderes Passwort reiht passwort_geaendert ein (Gegenprobe)');

update auth.users set encrypted_password = ''
 where id = (select auth_id from profil where name = 'bernd');
insert into tap (zeile) select is(
  (select count(*)::integer from private.mail_ausgang
    where anlass = 'passwort_geaendert' and empfaenger_id = pg_temp.pid('bernd')),
  1, 'P2: ein geleertes Passwort reiht nichts ein');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
