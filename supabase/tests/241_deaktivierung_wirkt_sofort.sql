-- ---------------------------------------------------------------------------
-- Das Abnahmekriterium von Etappe 13 (Umsetzungsplan, F-03, Abschnitt 6):
-- Ein angemeldeter Nutzer wird auf aktiv = false gesetzt — der NAECHSTE
-- Schreibversuch wird abgewiesen, nicht erst nach Ablauf des Tokens.
--
-- Bernd (in dev deaktiviert) wird in dieser Transaktion aktiviert und
-- kassiert erfolgreich. Anna (in dieser Transaktion admin) deaktiviert ihn
-- ueber nutzer_aktiv_setzen. Bernds naechstes kassieren mit DENSELBEN
-- JWT-Claims endet in SK001. Kein Token-Refresh, kein Neuladen — derselbe
-- Aufruf zweimal, anderes Ergebnis. Die Grundlage ist private.aktuelle_rolle(),
-- die je Aufruf liest (20260902150100).
--
-- Fixture wie 100_rpc_kassieren.sql: eigene Kategorie, ein Artikel mit Preis
-- auf der Standardliste, kassiert_am zwei Stunden in der Vergangenheit. Die
-- Bon-Nummer kommt aus private.bon_nummer_zaehler (Zaehlerzeile, keine
-- Sequenz) und rollt mit zurueck.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000241'),
  ('pils',          '22222222-2222-4222-8222-000000000241'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('bon_vorher',    '88888888-8888-4888-8888-000000000241'),
  ('bon_nachher',   '88888888-8888-4888-8888-000000000242');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Sofort');

insert into public.artikel (id, bezeichnung, kategorie_id, einkaufspreis_cent)
values ((select id from kennung where name = 'pils'), 'zzz-test-Sofort-Pils',
        (select id from kennung where name = 'kategorie'), 80);

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'pils'), 350, '2026-08-01 00:00+02');

create temporary table profil (name text primary key, id uuid, sub text);
insert into profil
select 'anna', np.id, u.id::text from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, u.id::text from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
grant select on profil to authenticated;

-- Bernd aktiv, Anna admin — nur in dieser Transaktion.
update public.nutzer_profil set aktiv = true where id = (select id from profil where name = 'bernd');
update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

create or replace function pg_temp.kassiere(p_schluessel text, p_bon uuid)
returns void language plpgsql as $f$
declare code text;
begin
  begin
    perform public.kassieren(p_bon,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'artikel_id', '22222222-2222-4222-8222-000000000241', 'menge', 1)),
      pg_catalog.now() - interval '2 hours');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values (p_schluessel, code);
end
$f$;
grant execute on function pg_temp.kassiere(text, uuid) to authenticated;

-- 1. Bernd kassiert: geht durch.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $vorher$
begin
  set local role authenticated;
  perform pg_temp.kassiere('vorher', '88888888-8888-4888-8888-000000000241');
  reset role;
end
$vorher$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'vorher'), 'kein Fehler', 'Bernd (aktiv) kassiert erfolgreich');
insert into tap (zeile) select ok(exists (select 1 from public.bon where id = '88888888-8888-4888-8888-000000000241'), '… der Bon steht');

-- 2. Anna deaktiviert Bernd ueber die RPC.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'anna'), 'role', 'authenticated')::text, true);
do $sperre$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.nutzer_aktiv_setzen((select id from profil where name = 'bernd'), false);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('sperre', code);
  reset role;
end
$sperre$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'sperre'), 'kein Fehler', 'Anna deaktiviert Bernd');

-- 3. Bernd kassiert mit DENSELBEN Claims noch einmal: SK001.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $nachher$
begin
  set local role authenticated;
  perform pg_temp.kassiere('nachher', '88888888-8888-4888-8888-000000000242');
  reset role;
end
$nachher$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'nachher'), 'SK001',
  'der NAECHSTE Schreibversuch nach der Deaktivierung wird abgewiesen — ohne Token-Ablauf (F-03)');
insert into tap (zeile) select ok(not exists (select 1 from public.bon where id = '88888888-8888-4888-8888-000000000242'), '… und kein Bon entstand');

-- 4. Reaktivieren wirkt ebenso sofort.
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'anna'), 'role', 'authenticated')::text, true);
do $frei$
begin
  set local role authenticated;
  perform public.nutzer_aktiv_setzen((select id from profil where name = 'bernd'), true);
  reset role;
end
$frei$;
select set_config('request.jwt.claims',
  json_build_object('sub', (select sub from profil where name = 'bernd'), 'role', 'authenticated')::text, true);
do $wieder$
begin
  set local role authenticated;
  perform pg_temp.kassiere('wieder', '88888888-8888-4888-8888-000000000242');
  reset role;
end
$wieder$;
insert into tap (zeile) select is((select wert from befund where schluessel = 'wieder'), 'kein Fehler', 'nach dem Reaktivieren kassiert Bernd wieder');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
