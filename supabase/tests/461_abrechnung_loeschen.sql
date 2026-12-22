-- ---------------------------------------------------------------------------
-- Abrechnung loeschen (Spez 3.89, Migration
-- 20261220100100_loeschen_abrechnung.sql).
--
-- Geprueft werden die beiden oeffentlichen RPCs public.loeschen_vorschau und
-- public.eintrag_loeschen mit der Art 'abrechnung':
--   - Rechte (SK001, SK002) und unbekannte Art oder Kennung (SK160),
--   - die drei Regeln der Schranke mit ihren Saetzen,
--   - Begruendung (SK163), Schranke (SK161), stand (SK162),
--   - das Loeschen selbst: Kopf, Zaehlung, Korrekturen und nicht verschickte
--     Mails weg, Periode faellt zurueck, Protokollzeile steht,
--   - ein zweiter Aufruf (SK160) und das erneute Buchen der Kennung (SK164)
--     als angemeldeter Nutzer, nicht als Eigentuemer,
--   - die Absicherung SK165.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
-- Ein angemeldetes Konto ohne Profil: aktuelle_rolle() ist NULL.
insert into profil values ('niemand', null, gen_random_uuid());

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

-- Die Antwort als jsonb (die Uebersicht).
create or replace function pg_temp.j(p_schluessel text)
returns jsonb language sql as $f$
  select antwort::jsonb from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.pid(p_name text)
returns uuid language sql as $f$
  select id from profil where name = p_name
$f$;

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

-- Aufruf der Vorschau und des Loeschens als Text fuer rufe_als.
create or replace function pg_temp.vorschau(p_art text, p_id text)
returns text language sql as $f$
  select format('public.loeschen_vorschau(%L, %L::uuid)', p_art, p_id)
$f$;

create or replace function pg_temp.loeschen(p_id text, p_begruendung text, p_stand text)
returns text language sql as $f$
  select format('public.eintrag_loeschen(%L, %L::uuid, %L, %L)', 'abrechnung', p_id, p_begruendung, p_stand)
$f$;

update public.nutzer_profil set rolle = 'benutzer', aktiv = true
 where id = pg_temp.pid('anna');

-- Keine Mailzeilen aus den Abrechnungs- und Monatstriggern.
update public.nutzer_profil set mails_empfangen = false;

-- Die Abrechnungstabellen und die Monatsabrechnungen leeren wie
-- 190_rpc_kassenabschluss.sql und 180_rpc_bargeld.sql. Die Trigger sind vor
-- den Zusicherungen wieder an.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;
alter table public.monatsabschluss           disable trigger monatsabschluss_unveraenderlich;
alter table public.bon                       disable trigger bon_unveraenderlich;
alter table public.bargeld_bewegung          disable trigger bargeld_bewegung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;
delete from public.monatsabschluss;

-- Regel 3 liest alle Bons und Geldeintraege. Nachgetragene Zeilen aus dev
-- (etwa aus einer Handprobe) wuerden sonst A2, A3, A6 und A7 sperren, im
-- gleitenden Fenster ohne Codeaenderung. Die eigenen Zeilen fuer A4 und A5
-- entstehen danach und bleiben wirksam.
update public.bon set nachtraeglich = false where nachtraeglich;
update public.bargeld_bewegung set nachtraeglich = false where nachtraeglich;

alter table public.kassenabschluss_korrektur enable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  enable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           enable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          enable trigger kasseneroeffnung_unveraenderlich;
alter table public.monatsabschluss           enable trigger monatsabschluss_unveraenderlich;
alter table public.bon                       enable trigger bon_unveraenderlich;
alter table public.bargeld_bewegung          enable trigger bargeld_bewegung_unveraenderlich;

-- ---------------------------------------------------------------------------
-- Aufbau, alles direkt als Eigentuemer
--   E0  Anfangsgeld             now-10d             5000
--   A1  [now-10d, now-8d)       Start 5000 Rest 4000
--   A2  [now-8d,  now-6d)       Start 4000 Rest 3000, bestaetigt, Korrektur,
--                               drei Mailzeilen
-- ---------------------------------------------------------------------------

-- Drei verschiedene Empfaenger fuer die Mailzeilen (unique anlass, bezug,
-- empfaenger) und eine zweite Person, die bestaetigt.
create temporary table empfaenger as
select np.id, row_number() over (order by np.id) as nr
  from public.nutzer_profil np
 order by np.id
 limit 3;

insert into tap (zeile) select is((select count(*)::int from empfaenger), 3,
  'Gegenprobe: drei Profile fuer drei Mailzeilen');

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('eeeeeeee-eeee-4eee-8eee-000000004610', pg_temp.pid('anna'), now() - interval '10 days', 5000);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', pg_temp.pid('anna'),
        now() - interval '10 days', now() - interval '8 days',
        4000, 4000, 5000, 4000, 0, false);
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', 1000, 4);

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig,
   bestaetigt_von, bestaetigt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', pg_temp.pid('anna'),
        now() - interval '8 days', now() - interval '6 days',
        4500, 4500, 4000, 3000, 1500, true,
        (select id from public.nutzer_profil where id <> pg_temp.pid('anna') order by id limit 1),
        now() - interval '5 days');
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 500, 9);
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
values ('99999999-9999-4999-8999-000000004612', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612',
        pg_temp.pid('anna'), 'soll_cent', 4600, 'zzz-test Zahlendreher');

-- Drei Mailzeilen: wartend, gescheitert, verschickt.
insert into private.mail_ausgang (anlass, bezug_id, empfaenger_id, adresse, versuche, versendet_am)
select 'abrechnung_wartet', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612', e.id,
       'zzz-test-' || e.nr || '@example.org',
       case e.nr when 2 then 5 else 0 end,
       case e.nr when 3 then now() - interval '5 days' end
  from empfaenger e;

-- ---------------------------------------------------------------------------
-- Ohne die Funktionen sperrt der Trigger weiter. Sonst bewiese die Datei
-- nichts.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  $$delete from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004611'$$,
  'SK090', null, 'ohne Protokollzeile bleibt die Abrechnung gesperrt (Trigger an)');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.loeschen_vorschau(text, uuid)', 'execute'),
  'authenticated darf die Vorschau aufrufen');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.eintrag_loeschen(text, uuid, text, text)', 'execute'),
  'authenticated darf loeschen aufrufen (der Rumpf prueft)');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.loeschen_vorschau(text, uuid)', 'execute'),
  'anon ruft die Vorschau nicht auf');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.eintrag_loeschen(text, uuid, text, text)', 'execute'),
  'anon ruft loeschen nicht auf');
insert into tap (zeile)
select ok(not has_function_privilege(r.rolle, f.sig, 'execute'),
          r.rolle || ' ruft ' || f.sig || ' nicht auf')
  from (values ('authenticated'), ('anon')) r (rolle),
       (values ('private.loesch_monate(text[])'),
               ('private.loesch_sperren_abrechnung(uuid)'),
               ('private.loesch_uebersicht_abrechnung(uuid)'),
               ('private.loesch_ausfuehren_abrechnung(uuid)')) f (sig);
insert into tap (zeile) select ok(
  (select prosecdef from pg_proc where oid = 'public.eintrag_loeschen(text, uuid, text, text)'::regprocedure)
  and (select prosecdef from pg_proc where oid = 'public.loeschen_vorschau(text, uuid)'::regprocedure),
  'beide RPCs laufen als security definer');
insert into tap (zeile) select is(
  (select provolatile::text from pg_proc where oid = 'public.loeschen_vorschau(text, uuid)'::regprocedure),
  's', 'die Vorschau ist stable');

-- ---------------------------------------------------------------------------
-- Rollen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'benutzer_vorschau',
  pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'));
insert into tap (zeile) select is(pg_temp.wert('benutzer_vorschau'), 'SK002',
  'Anna als Benutzerin: Vorschau -> SK002');

update public.nutzer_profil set rolle = 'verwalter' where id = pg_temp.pid('anna');

select pg_temp.rufe_als('anna', 'verwalter_loeschen',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probe', ''));
insert into tap (zeile) select is(pg_temp.wert('verwalter_loeschen'), 'SK002',
  'Anna als Verwalterin: loeschen -> SK002');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612')),
  'Für das Löschen von Einträgen fehlt Ihnen die Berechtigung.',
  'SK002 sagt den Satz aus dem Vertrag');

select pg_temp.rufe_als('niemand', 'niemand_vorschau',
  pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'));
select pg_temp.rufe_als('niemand', 'niemand_loeschen',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probe', ''));
insert into tap (zeile) select is(pg_temp.wert('niemand_vorschau'), 'SK001',
  'Konto ohne Profil: Vorschau -> SK001');
insert into tap (zeile) select is(pg_temp.wert('niemand_loeschen'), 'SK001',
  'Konto ohne Profil: loeschen -> SK001');

-- Ab hier ist Anna Admin.
update public.nutzer_profil set rolle = 'admin' where id = pg_temp.pid('anna');

-- ---------------------------------------------------------------------------
-- Vorschau
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v_a1', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004611'));
select pg_temp.rufe_als('anna', 'v_a2', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'));

insert into tap (zeile) select is(pg_temp.wert('v_a1'), 'kein Fehler', 'Vorschau A1 ohne Fehler');
insert into tap (zeile) select is(pg_temp.j('v_a1') ->> 'loeschbar', 'false', 'A1 ist nicht die juengste: nicht loeschbar');
insert into tap (zeile) select is(pg_temp.j('v_a1') -> 'sperren' -> 0 ->> 'grund', 'neuere_abrechnung', 'Grund neuere_abrechnung');
insert into tap (zeile) select is(
  pg_temp.j('v_a1') -> 'sperren' -> 0 ->> 'satz',
  'Es gibt eine neuere Abrechnung vom '
    || to_char((now() - interval '6 days') at time zone 'Europe/Berlin', 'DD.MM.YYYY')
    || '. Zuerst diese löschen.',
  'der Satz nennt den Tag der juengsten Abrechnung');
insert into tap (zeile) select is(jsonb_array_length(pg_temp.j('v_a1') -> 'sperren'), 1, 'A1: genau ein Grund');

insert into tap (zeile) select is(pg_temp.wert('v_a2'), 'kein Fehler', 'Vorschau A2 ohne Fehler');
insert into tap (zeile) select is(pg_temp.j('v_a2') ->> 'art', 'abrechnung', 'art');
insert into tap (zeile) select is(pg_temp.j('v_a2') ->> 'id', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'id');
insert into tap (zeile) select is(
  pg_temp.j('v_a2') ->> 'bezeichnung',
  'Abrechnung vom ' || to_char((now() - interval '6 days') at time zone 'Europe/Berlin', 'DD.MM.YYYY, HH24:MI'),
  'bezeichnung nennt Tag und Uhrzeit von zeitraum_bis');
insert into tap (zeile) select is(pg_temp.j('v_a2') ->> 'loeschbar', 'true', 'A2 ist loeschbar');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'sperren', '[]'::jsonb, 'A2 ohne Sperren');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'monate', '[]'::jsonb, 'A2 in keiner Monatsabrechnung');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'getraenke', '[]'::jsonb, 'Abrechnung ohne Getraenke');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'ohne_aenderung', '0'::jsonb, 'ohne_aenderung 0');
insert into tap (zeile) select ok(pg_temp.j('v_a2') -> 'bezahlt_aus' = 'null'::jsonb
                                  and pg_temp.j('v_a2') -> 'betrag_cent' = 'null'::jsonb,
  'bezahlt_aus und betrag_cent leer');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'anfangsgeld_heute_cent')::int, 3000, 'Anfangsgeld heute 3000');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'anfangsgeld_danach_cent')::int, 4000, 'Anfangsgeld danach 4000');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'tresor_cent')::int, 1500, 'tresor_cent = uebergabe_cent, eine Korrektur eines anderen Felds aendert ihn nicht');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'abrechnung' ->> 'bestaetigt', 'true', 'bestaetigt');
insert into tap (zeile) select is(pg_temp.j('v_a2') -> 'abrechnung' ->> 'mitgezaehlt', 'false', 'nicht mitgezaehlt');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'korrekturen')::int, 1, 'eine Korrektur');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'mails')::int, 2,
  'zwei Mails: wartend und gescheitert, nicht die versendete');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'zeitraum_von')::timestamptz,
  now() - interval '8 days', 'zeitraum_von');
insert into tap (zeile) select is((pg_temp.j('v_a2') -> 'abrechnung' ->> 'zeitraum_bis')::timestamptz,
  now() - interval '6 days', 'zeitraum_bis');
insert into tap (zeile) select ok(
  (pg_temp.j('v_a2') -> 'abrechnung') ?& array['bons_im_zeitraum', 'geldeintraege_im_zeitraum'],
  'Bons und Geldeintraege im Zeitraum werden genannt');
insert into tap (zeile) select ok(length(pg_temp.j('v_a2') ->> 'stand') = 32, 'stand ist ein md5');

-- Unbekannte Kennung, unbekannte Art
select pg_temp.rufe_als('anna', 'v_unbekannt', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004619'));
select pg_temp.rufe_als('anna', 'v_quatsch', pg_temp.vorschau('quatsch', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'));
select pg_temp.rufe_als('anna', 'v_null', 'public.loeschen_vorschau(null, null)');
insert into tap (zeile) select is(pg_temp.wert('v_unbekannt'), 'SK160', 'unbekannte Kennung -> SK160');
insert into tap (zeile) select is(pg_temp.wert('v_quatsch'), 'SK160', 'unbekannte Art -> SK160');
insert into tap (zeile) select is(pg_temp.wert('v_null'), 'SK160', 'Art NULL -> SK160');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004619')),
  'Diesen Eintrag gibt es nicht mehr.', 'SK160 sagt den Satz aus dem Vertrag');

-- ---------------------------------------------------------------------------
-- Abweisungen beim Loeschen
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'l_kurz',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'ab', pg_temp.j('v_a2') ->> 'stand'));
select pg_temp.rufe_als('anna', 'l_leer',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', '     ', pg_temp.j('v_a2') ->> 'stand'));
select pg_temp.rufe_als('anna', 'l_lang',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', repeat('x', 501), pg_temp.j('v_a2') ->> 'stand'));
select pg_temp.rufe_als('anna', 'l_falsch',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probe', 'falsch'));
select pg_temp.rufe_als('anna', 'l_a1',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', 'Probe', pg_temp.j('v_a1') ->> 'stand'));

insert into tap (zeile) select is(pg_temp.wert('l_kurz'), 'SK163', 'Begruendung unter drei Zeichen -> SK163');
insert into tap (zeile) select is(pg_temp.wert('l_leer'), 'SK163', 'Begruendung nur Leerzeichen -> SK163');
insert into tap (zeile) select is(pg_temp.wert('l_lang'), 'SK163', 'Begruendung ueber 500 Zeichen -> SK163');
insert into tap (zeile) select is(pg_temp.wert('l_falsch'), 'SK162', 'falscher stand -> SK162');
insert into tap (zeile) select is(pg_temp.wert('l_a1'), 'SK161', 'nicht die juengste -> SK161');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'ab', 'x')),
  'Bitte kurz angeben, warum, mit mindestens drei Zeichen.', 'SK163 sagt den Satz aus dem Vertrag');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probe', 'falsch')),
  'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.', 'SK162 sagt den Satz aus dem Vertrag');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', 'Probe', pg_temp.j('v_a1') ->> 'stand')),
  'Dieser Eintrag lässt sich nicht löschen. Bitte die Übersicht neu ansehen.', 'SK161 sagt den Satz aus dem Vertrag');

-- Eine Korrektur zwischen Vorschau und Loeschen: Der alte stand passt nicht mehr.
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
values ('99999999-9999-4999-8999-000000004622', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612',
        pg_temp.pid('anna'), 'ist_cent', 4400, 'zzz-test zweite Korrektur');

select pg_temp.rufe_als('anna', 'l_alt',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probe', pg_temp.j('v_a2') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_alt'), 'SK162', 'Korrektur seit der Vorschau -> SK162');

insert into tap (zeile) select is(
  (select count(*)::int from public.loeschprotokoll
     where eintrag_id in ('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612')),
  0, 'nach allen Abweisungen steht keine Protokollzeile');

-- ---------------------------------------------------------------------------
-- Erfolg
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v_a2_neu', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'));
insert into tap (zeile) select is((pg_temp.j('v_a2_neu') -> 'abrechnung' ->> 'korrekturen')::int, 2, 'frische Vorschau zaehlt zwei Korrekturen');
insert into tap (zeile) select isnt(pg_temp.j('v_a2_neu') ->> 'stand', pg_temp.j('v_a2') ->> 'stand', 'und hat einen anderen stand');

select pg_temp.rufe_als('anna', 'l_a2',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', '  Probeabrechnung  ', pg_temp.j('v_a2_neu') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_a2'), 'kein Fehler', 'A2 laesst sich loeschen');
insert into tap (zeile) select is(pg_temp.j('l_a2'), pg_temp.j('v_a2_neu'), 'die Rueckgabe ist die Uebersicht');

insert into tap (zeile) select is(
  (select count(*)::int from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612')
  + (select count(*)::int from public.kassenabschluss_zaehlung where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612')
  + (select count(*)::int from public.kassenabschluss_korrektur where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'),
  0, 'A2, Zaehlung und Korrekturen sind weg');
insert into tap (zeile) select is(
  (select row(von, wechselgeld_start_cent)::text from private.abschluss_periode()),
  row(now() - interval '8 days', 4000)::text,
  'die offene Abrechnung beginnt wieder am Beginn von A2 mit 4000');
insert into tap (zeile) select is(
  (select array_agg(versendet_am is not null) from private.mail_ausgang
    where bezug_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'),
  array[true], 'nur die versendete Mailzeile bleibt');
insert into tap (zeile) select is(
  (select count(*)::int from public.loeschprotokoll where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'),
  1, 'genau eine Protokollzeile');
insert into tap (zeile) select is(
  (select row(art, eintrag_id, begruendung, geloescht_von, auswirkung ->> 'stand', bezeichnung)::text
     from public.loeschprotokoll
    where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'),
  row('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'::uuid, 'Probeabrechnung', pg_temp.pid('anna'),
      pg_temp.j('v_a2_neu') ->> 'stand', pg_temp.j('v_a2_neu') ->> 'bezeichnung')::text,
  'Protokollzeile: Art, Kennung, getrimmte Begruendung, Anna, stand, Bezeichnung');
insert into tap (zeile) select is(
  (select auswirkung from public.loeschprotokoll where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004612'),
  pg_temp.j('v_a2_neu'),
  'auswirkung ist die Uebersicht');

-- Review Focus 1: derselbe Aufruf noch einmal
select pg_temp.rufe_als('anna', 'l_a2_nochmal',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004612', 'Probeabrechnung', pg_temp.j('v_a2_neu') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_a2_nochmal'), 'SK160', 'zweites Loeschen -> SK160, kein 23505');

-- Erneut buchen als angemeldete Nutzerin, nicht als Eigentuemer: SK164 aus
-- dem Trigger, nicht SK051 (der Beginn stimmt ja wieder).
select pg_temp.rufe_als('anna', 'buchen_a2',
  format('public.kassenabschluss_buchen(%L::uuid, %L::timestamptz, %L::jsonb, 0, null::uuid, %L, null::text)',
         'aaaaaaaa-aaaa-4aaa-8aaa-000000004612', now() - interval '8 days',
         '[{"stueckelung_cent": 1000, "anzahl": 1}]', 'probelauf'));
insert into tap (zeile) select is(pg_temp.wert('buchen_a2'), 'SK164', 'die geloeschte Kennung bucht nicht erneut (SK164)');
-- Gegenprobe: Mit frischer Kennung geht derselbe Aufruf durch, der Weg bis
-- zum insert ist also offen.
select pg_temp.rufe_als('anna', 'buchen_frisch',
  format('public.kassenabschluss_buchen(%L::uuid, %L::timestamptz, %L::jsonb, 0, null::uuid, %L, null::text)',
         'aaaaaaaa-aaaa-4aaa-8aaa-000000004629', now() - interval '8 days',
         '[{"stueckelung_cent": 1000, "anzahl": 1}]', 'probelauf'));
insert into tap (zeile) select is(pg_temp.wert('buchen_frisch'), 'kein Fehler', 'Gegenprobe: frische Kennung bucht');

-- Die Gegenprobe hat eine Abrechnung angelegt; sie zuerst wieder loeschen,
-- damit A1 die juengste wird.
select pg_temp.rufe_als('anna', 'v_frisch', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004629'));
select pg_temp.rufe_als('anna', 'l_frisch',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004629', 'Gegenprobe', pg_temp.j('v_frisch') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_frisch'), 'kein Fehler', 'die Gegenprobe laesst sich loeschen');

-- ---------------------------------------------------------------------------
-- Review Focus 4: die allererste Abrechnung (davor nur Anfangsgeld)
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'v_a1b', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004611'));
insert into tap (zeile) select is(pg_temp.j('v_a1b') ->> 'loeschbar', 'true', 'jetzt ist A1 die juengste: loeschbar');
select pg_temp.rufe_als('anna', 'l_a1b',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004611', 'Erste Probe', pg_temp.j('v_a1b') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_a1b'), 'kein Fehler', 'A1 laesst sich loeschen');
insert into tap (zeile) select is(
  (select row(von, wechselgeld_start_cent)::text from private.abschluss_periode()),
  row(now() - interval '10 days', 5000)::text,
  'danach gilt wieder das Anfangsgeld E0');

-- ---------------------------------------------------------------------------
-- Spaeteres Anfangsgeld sperrt
--   A3  [now-5d, now-4d)   E1 Anfangsgeld bei now-4d (= A3.bis)
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004613', pg_temp.pid('anna'),
        now() - interval '5 days', now() - interval '4 days',
        5000, 5000, 5000, 5000, 0, false);
insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('eeeeeeee-eeee-4eee-8eee-000000004613', pg_temp.pid('anna'), now() - interval '4 days', 6000);

select pg_temp.rufe_als('anna', 'v_a3', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004613'));
insert into tap (zeile) select is(pg_temp.j('v_a3') ->> 'loeschbar', 'false', 'spaeteres Anfangsgeld: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v_a3') -> 'sperren',
  jsonb_build_array(jsonb_build_object(
    'grund', 'anfangsgeld',
    'satz', 'Nach dieser Abrechnung wurde Anfangsgeld neu eingetragen. Sie lässt sich nicht mehr löschen.')),
  'Grund anfangsgeld mit seinem Satz, allein');

-- ---------------------------------------------------------------------------
-- Nachgetragen sperrt
--   A4  [now-3d, now-2d)   Bon nachtraeglich im Zeitraum
--   A5  [now-2d, now-1d)   Tresor-Geldeintrag nachtraeglich im Zeitraum
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004614', pg_temp.pid('anna'),
        now() - interval '3 days', now() - interval '2 days',
        6000, 6000, 6000, 6000, 0, false);
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am, nachtraeglich)
values ('88888888-8888-4888-8888-000000004614', 94614, pg_temp.pid('anna'),
        '44444444-4444-4444-8444-000000000001', 0, now() - interval '3 days' + interval '1 hour', true);

select pg_temp.rufe_als('anna', 'v_a4', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004614'));
insert into tap (zeile) select is(pg_temp.j('v_a4') ->> 'loeschbar', 'false', 'nachgetragener Bon: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v_a4') -> 'sperren',
  jsonb_build_array(jsonb_build_object(
    'grund', 'nachgetragen',
    'satz', 'Für den Zeitraum dieser Abrechnung wurde später etwas nachgetragen. Sie lässt sich nicht mehr löschen.')),
  'Grund nachgetragen (Bon) mit seinem Satz, allein');
insert into tap (zeile) select is((pg_temp.j('v_a4') -> 'abrechnung' ->> 'bons_im_zeitraum')::int >= 1, true,
  'der Bon zaehlt in bons_im_zeitraum');

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004615', pg_temp.pid('anna'),
        now() - interval '2 days', now() - interval '1 day',
        6000, 6000, 6000, 5500, 500, false);
insert into public.bargeld_bewegung
  (id, typ, betrag_cent, nutzer_id, kommentar, uebergeben_am, nachtraeglich)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000004615', 'entnahme', 100, pg_temp.pid('anna'),
        'zzz-test Tresor', now() - interval '2 days' + interval '1 hour', true);

select pg_temp.rufe_als('anna', 'v_a5', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004615'));
insert into tap (zeile) select is(pg_temp.j('v_a5') ->> 'loeschbar', 'false', 'nachgetragener Geldeintrag: nicht loeschbar');
insert into tap (zeile) select is(
  pg_temp.j('v_a5') -> 'sperren' -> 0 ->> 'grund', 'nachgetragen', 'Grund nachgetragen (Geldeintrag)');
insert into tap (zeile) select is(jsonb_array_length(pg_temp.j('v_a5') -> 'sperren'), 1, 'A5: genau ein Grund');
insert into tap (zeile) select is((pg_temp.j('v_a5') -> 'abrechnung' ->> 'geldeintraege_im_zeitraum')::int >= 1, true,
  'der Geldeintrag zaehlt in geldeintraege_im_zeitraum');
-- A4 ist jetzt nicht mehr die juengste: zwei Gruende.
select pg_temp.rufe_als('anna', 'v_a4b', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004614'));
insert into tap (zeile) select is(
  (select jsonb_agg(s ->> 'grund' order by s ->> 'grund') from jsonb_array_elements(pg_temp.j('v_a4b') -> 'sperren') s),
  '["nachgetragen", "neuere_abrechnung"]'::jsonb, 'A4 nennt beide Gruende');

-- ---------------------------------------------------------------------------
-- Monate: eine Monatsabrechnung fuer den Monat von zeitraum_von
-- ---------------------------------------------------------------------------

insert into public.monatsabschluss (id, monat, nutzer_id, bericht_daten)
values ('cccccccc-cccc-4ccc-8ccc-000000004615',
        to_char((now() - interval '2 days') at time zone 'Europe/Berlin', 'YYYY-MM'),
        pg_temp.pid('anna'), '{}'::jsonb);

select pg_temp.rufe_als('anna', 'v_a5b', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004615'));
insert into tap (zeile) select is(
  pg_temp.j('v_a5b') -> 'monate',
  jsonb_build_array(to_char((now() - interval '2 days') at time zone 'Europe/Berlin', 'YYYY-MM')),
  'monate nennt die Monatsabrechnung des Monats von zeitraum_von');
insert into tap (zeile) select isnt(pg_temp.j('v_a5b') ->> 'stand', pg_temp.j('v_a5') ->> 'stand',
  'eine neue Monatsabrechnung aendert den stand');
insert into tap (zeile) select is(
  private.loesch_monate(array['2020-01',
                              to_char((now() - interval '2 days') at time zone 'Europe/Berlin', 'YYYY-MM'),
                              to_char((now() - interval '2 days') at time zone 'Europe/Berlin', 'YYYY-MM')]),
  jsonb_build_array(to_char((now() - interval '2 days') at time zone 'Europe/Berlin', 'YYYY-MM')),
  'loesch_monate nennt nur gespeicherte Monate, jeden einmal');

-- ---------------------------------------------------------------------------
-- Review Focus 4: ohne Bestaetigungspflicht und ohne Mailzeilen
--   A6  [now-1d, now-12h)  Start = Rest von A5
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004616', pg_temp.pid('anna'),
        now() - interval '1 day', now() - interval '12 hours',
        5500, 5500, 5500, 5500, 0, false);

select pg_temp.rufe_als('anna', 'v_a6', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004616'));
insert into tap (zeile) select is(pg_temp.j('v_a6') ->> 'loeschbar', 'true', 'ohne Pflicht und Mails: loeschbar');
insert into tap (zeile) select is((pg_temp.j('v_a6') -> 'abrechnung' ->> 'mails')::int, 0, 'mails 0');
insert into tap (zeile) select is(pg_temp.j('v_a6') -> 'abrechnung' ->> 'bestaetigt', 'false', 'nicht bestaetigt');
select pg_temp.rufe_als('anna', 'l_a6',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004616', 'Ohne Pflicht', pg_temp.j('v_a6') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_a6'), 'kein Fehler', 'A6 laesst sich loeschen, die Absicherung schweigt');

-- ---------------------------------------------------------------------------
-- Absicherung SK165: Regeln 1 bis 3 gelten, aber der Start der juengsten
-- weicht vom Rest der Vorgaengerin ab.
--   A7  [now-1d, now-12h)  Start 5600, Rest von A5 ist 5500
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004617', pg_temp.pid('anna'),
        now() - interval '1 day', now() - interval '12 hours',
        5600, 5600, 5600, 5600, 0, false);
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004617', 200, 28);

select pg_temp.rufe_als('anna', 'v_a7', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004617'));
insert into tap (zeile) select is(pg_temp.j('v_a7') ->> 'loeschbar', 'true', 'A7 sieht loeschbar aus');
select pg_temp.rufe_als('anna', 'l_a7',
  pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004617', 'Absicherung', pg_temp.j('v_a7') ->> 'stand'));
insert into tap (zeile) select is(pg_temp.wert('l_a7'), 'SK165', 'Periode faellt nicht sauber zurueck -> SK165');
insert into tap (zeile) select is(
  pg_temp.satz_als('anna', pg_temp.loeschen('aaaaaaaa-aaaa-4aaa-8aaa-000000004617', 'Absicherung', pg_temp.j('v_a7') ->> 'stand')),
  'Diese Abrechnung lässt sich nicht löschen, weil der Zeitraum danach nicht mehr stimmen würde.',
  'SK165 sagt den Satz aus dem Vertrag');
insert into tap (zeile) select is(
  (select count(*)::int from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004617')
  + (select count(*)::int from public.kassenabschluss_zaehlung where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004617'),
  2, 'nach SK165 ist nichts geloescht');
insert into tap (zeile) select is(
  (select count(*)::int from public.loeschprotokoll where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004617'),
  0, 'und keine Protokollzeile steht');

-- ---------------------------------------------------------------------------
-- Ergaenzung 3.90: tresor_cent ist der korrigierte Betrag wie in
-- v_kassenabschluss_stand.uebergabe_korrigiert_cent, also die juengste
-- Korrektur des Felds uebergabe_cent (erstellt_am, dann id), sonst
-- uebergabe_cent.
--   A8  [now-12h, now-6h)  uebergabe_cent 3000
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004618', pg_temp.pid('anna'),
        now() - interval '12 hours', now() - interval '6 hours',
        8600, 8600, 5600, 5600, 3000, false);

select pg_temp.rufe_als('anna', 'v_a8_ohne', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618'));
insert into tap (zeile) select is((pg_temp.j('v_a8_ohne') -> 'abrechnung' ->> 'tresor_cent')::int, 3000,
  'ohne Korrektur: tresor_cent = uebergabe_cent');

insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000004681', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'uebergabe_cent', 4500, 'zzz-test Tresor falsch gezählt', now() - interval '3 hours');

select pg_temp.rufe_als('anna', 'v_a8_eine', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618'));
insert into tap (zeile) select is((pg_temp.j('v_a8_eine') -> 'abrechnung' ->> 'tresor_cent')::int, 4500,
  'mit Korrektur: tresor_cent ist der korrigierte Betrag');

-- Eine spaetere Korrektur gewinnt; eine fruehere, die erst danach eingefuegt
-- wird, und eine spaetere eines anderen Felds aendern nichts.
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000004682', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'uebergabe_cent', 4200, 'zzz-test nochmals nachgezählt', now() - interval '2 hours'),
       ('99999999-9999-4999-8999-000000004680', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'uebergabe_cent', 9900, 'zzz-test ältere Korrektur', now() - interval '4 hours'),
       ('99999999-9999-4999-8999-000000004683', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'soll_cent', 7700, 'zzz-test anderes Feld später', now() - interval '1 hour');

select pg_temp.rufe_als('anna', 'v_a8_zwei', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618'));
insert into tap (zeile) select is((pg_temp.j('v_a8_zwei') -> 'abrechnung' ->> 'tresor_cent')::int, 4200,
  'mehrere Korrekturen: tresor_cent ist die juengste nach erstellt_am');

-- Gleicher Zeitpunkt: die groessere id gewinnt, wie in der View.
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('99999999-9999-4999-8999-000000004685', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'uebergabe_cent', 4300, 'zzz-test gleicher Zeitpunkt b', now() - interval '30 minutes'),
       ('99999999-9999-4999-8999-000000004684', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618',
        pg_temp.pid('anna'), 'uebergabe_cent', 4400, 'zzz-test gleicher Zeitpunkt a', now() - interval '30 minutes');

select pg_temp.rufe_als('anna', 'v_a8_gleich', pg_temp.vorschau('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618'));
insert into tap (zeile) select is((pg_temp.j('v_a8_gleich') -> 'abrechnung' ->> 'tresor_cent')::int, 4300,
  'gleicher Zeitpunkt: die Korrektur mit der groesseren id');
insert into tap (zeile) select is(
  (pg_temp.j('v_a8_gleich') -> 'abrechnung' ->> 'tresor_cent')::int,
  (select uebergabe_korrigiert_cent from public.v_kassenabschluss_stand
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004618'),
  'tresor_cent gleich uebergabe_korrigiert_cent der View');
-- tresor_cent gehoert nicht zum stand: Eine weitere Korrektur aendert ihn
-- nur ueber die Zahl der Korrekturen. Gegenprobe ueber die Kernfelder.
insert into tap (zeile) select is(
  (pg_temp.j('v_a8_gleich') ->> 'stand'),
  md5(jsonb_build_object(
    'loeschbar',               (pg_temp.j('v_a8_gleich') ->> 'loeschbar')::boolean,
    'gruende',                 '[]'::jsonb,
    'monate',                  pg_temp.j('v_a8_gleich') -> 'monate',
    'anfangsgeld_danach_cent', 5600,
    'bestaetigt',              false,
    'mitgezaehlt',             false,
    'korrekturen',             6,
    'mails',                   0)::text),
  'stand haengt nicht an tresor_cent');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
