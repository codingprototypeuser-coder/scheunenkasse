-- ---------------------------------------------------------------------------
-- Der Name einer Festpreisliste beim Einschalten und beim Beenden
-- (20261125100000_festpreise_name_festhalten.sql, Befund B-1 der
-- Handabnahme vom 25.11.2026).
--
-- Kern: Nach einem Umbenennen tragen fruehere Anordnungen und Beendungen
-- weiter den alten Namen, und den Namen setzt nur der Trigger, nie der
-- Aufrufer.
--
-- Rollen wie in 261: Anna ist in dev benutzer und wird in dieser Transaktion
-- zur Verwalterin angehoben; die Anhebung rollt mit ihr zurueck. Jeder Aufruf
-- als authenticated steht in einem DO-Block mit Ausnahmezweig.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Keine echte Liste und keine echte Anordnung aus dev darf den Fall
-- verdecken (wie 261). Rollt mit der Transaktion zurueck.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('liste',  '66666666-6666-4666-8666-000000300001'),
  ('zweite', '66666666-6666-4666-8666-000000300002');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table verlauf (preisliste_id uuid, bezeichnung text);
grant insert, select on verlauf to authenticated;

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'liste'),  'zzz-test-300-Sommerfest'),
       ((select id from kennung where name = 'zweite'), 'zzz-test-300-Zweite');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select col_not_null('public', 'preisliste_uebersteuerung', 'bezeichnung',
  'preisliste_uebersteuerung.bezeichnung ist Pflicht');
insert into tap (zeile) select col_not_null('public', 'preisliste_beendung', 'bezeichnung',
  'preisliste_beendung.bezeichnung ist Pflicht');

insert into tap (zeile) select ok(
  to_regprocedure('private.preisliste_name_festhalten()') is not null,
  'private.preisliste_name_festhalten() existiert');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
    where p.oid = to_regprocedure('private.preisliste_name_festhalten()')),
  'und setzt search_path = ''''');

-- to_regprocedure und ein Blick in den Katalog statt direkter Aufrufe: Fehlt
-- Funktion oder Spalte, wird daraus eine rote Zeile und kein Abbruch der
-- Datei (has_*_privilege wirft bei unbekannten Objekten).
do $rechte$
declare
  v_rolle  text;
  v_oid    regprocedure := to_regprocedure('private.preisliste_name_festhalten()');
  v_spalte boolean := exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'preisliste_uebersteuerung'
       and column_name = 'bezeichnung');
begin
  foreach v_rolle in array array['public', 'anon', 'authenticated'] loop
    insert into tap (zeile) select ok(
      v_oid is not null and not has_function_privilege(v_rolle, v_oid, 'EXECUTE'),
      format('%s darf private.preisliste_name_festhalten() NICHT ausfuehren', v_rolle));
  end loop;

  insert into tap (zeile) select ok(
    v_spalte and has_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'bezeichnung', 'SELECT'),
    'authenticated darf bezeichnung einer Anordnung lesen');
  insert into tap (zeile) select ok(
    v_spalte and not has_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'bezeichnung', 'INSERT'),
    'aber nicht selbst setzen');
  insert into tap (zeile) select ok(
    v_spalte and not has_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'bezeichnung', 'UPDATE'),
    'und nicht aendern');
end
$rechte$;
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.preisliste_beendung', 'SELECT'),
  'die Beendungen liest authenticated weiter nur ueber festpreise_beendungen');

-- ---------------------------------------------------------------------------
-- Der Trigger ueberschreibt einen mitgegebenen Namen (als Eigentuemer, der
-- die Spalte setzen duerfte).
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am, bezeichnung)
values ((select id from kennung where name = 'zweite'), (select id from profil where name = 'anna'),
        now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
        now() - interval '3 days', 'gefaelscht');

insert into tap (zeile) select is(
  (select u.bezeichnung from public.preisliste_uebersteuerung u
    where u.preisliste_id = (select id from kennung where name = 'zweite')),
  'zzz-test-300-Zweite',
  'ein mitgegebener Name wird durch den der Liste ersetzt');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Verwalterin.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Einschalten wie der Client: ohne bezeichnung, gilt_ab mit der Vorgabe.
-- Die Kennungen jeweils im declare, VOR set local role: Die temporaeren
-- Tabellen kennung und profil darf authenticated nicht lesen (42501).
do $einschalten$
declare
  v_liste uuid := (select id from kennung where name = 'liste');
  v_anna  uuid := (select id from profil where name = 'anna');
  v_code  text;
begin
  set local role authenticated;
  begin
    insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_bis)
    values (v_liste, v_anna, now() + interval '1 hour');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('einschalten', v_code);
end
$einschalten$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einschalten'), 'kein Fehler',
  'eine Verwalterin schaltet die Liste ein, ohne einen Namen mitzugeben');

-- Den Namen selbst mitgeben darf sie nicht (kein Spaltenrecht).
do $faelschen$
declare
  v_liste uuid := (select id from kennung where name = 'liste');
  v_anna  uuid := (select id from profil where name = 'anna');
  v_code  text;
begin
  set local role authenticated;
  begin
    insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_bis, bezeichnung)
    values (v_liste, v_anna, now() + interval '2 hours', 'gefaelscht');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('faelschen', v_code);
end
$faelschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'faelschen'), '42501',
  'einen eigenen Namen mitzugeben, weist die Datenbank ab: 42501');

-- Beenden ueber die RPC, noch unter dem alten Namen.
do $beenden$
declare
  v_liste uuid := (select id from kennung where name = 'liste');
  v_code  text;
begin
  set local role authenticated;
  begin
    perform public.festpreise_beenden(v_liste);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('beenden', v_code);
end
$beenden$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'beenden'), 'kein Fehler',
  'Vorbereitung: festpreise_beenden gelingt');

-- Jetzt umbenennen.
update public.preisliste set bezeichnung = 'zzz-test-300-Herbstfest'
 where id = (select id from kennung where name = 'liste');

insert into tap (zeile) select is(
  (select u.bezeichnung from public.preisliste_uebersteuerung u
    where u.preisliste_id = (select id from kennung where name = 'liste')),
  'zzz-test-300-Sommerfest',
  'nach dem Umbenennen traegt die Anordnung den Namen beim Einschalten');

insert into tap (zeile) select is(
  (select b.bezeichnung from public.preisliste_beendung b
    where b.preisliste_id = (select id from kennung where name = 'liste')),
  'zzz-test-300-Sommerfest',
  'und die Beendung den Namen beim Beenden');

do $lesen$
declare v_code text;
begin
  set local role authenticated;
  begin
    insert into verlauf (preisliste_id, bezeichnung)
    select r.preisliste_id, r.bezeichnung from public.festpreise_beendungen() r;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('lesen', v_code);
end
$lesen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'lesen'), 'kein Fehler',
  'festpreise_beendungen laesst sich lesen');

insert into tap (zeile) select is(
  (select v.bezeichnung from verlauf v where v.preisliste_id = (select id from kennung where name = 'liste')),
  'zzz-test-300-Sommerfest',
  'festpreise_beendungen liefert den Namen beim Beenden, nicht den von heute');

-- Eine neue Anordnung nach dem Umbenennen traegt den neuen Namen.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'liste'), (select id from profil where name = 'anna'),
        now() + interval '1 day', now() + interval '1 day 1 hour', now());

insert into tap (zeile) select is(
  (select u.bezeichnung from public.preisliste_uebersteuerung u
    where u.preisliste_id = (select id from kennung where name = 'liste')
    order by u.gilt_ab desc limit 1),
  'zzz-test-300-Herbstfest',
  'eine Anordnung nach dem Umbenennen traegt den neuen Namen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
