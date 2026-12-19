-- ---------------------------------------------------------------------------
-- Protokollliste (Spez 3.89, Migration 20261220100400_geloeschte_eintraege.sql).
--
-- public.geloeschte_eintraege(p_grenze): nur Admin (SK001, SK002), neueste
-- zuerst, geloescht_von ist der Anzeigename, p_grenze begrenzt die Zeilen.
-- Die Zusicherungen nennen die eigenen Kennungen, denn das Protokoll kann in
-- dev schon Zeilen haben.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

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

create or replace function pg_temp.j(p_schluessel text)
returns jsonb language sql as $f$
  select antwort::jsonb from befund where schluessel = p_schluessel
$f$;

-- Zwei Protokollzeilen mit verschiedenem Zeitpunkt, Anna als Person. Die neue
-- steht bei now(), dem Beginn dieser Transaktion: jede festgeschriebene echte
-- Zeile (auch aus einer Handprobe kurz davor) ist aelter.
insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, geloescht_am, begruendung, bezeichnung, auswirkung)
select 'einkauf', '00000000-0000-4000-8000-000000004641'::uuid, p.id,
       now() - interval '2 hours', 'Probe alt', 'zzz-test-464 alt', '{}'::jsonb
  from profil p where p.name = 'anna';
insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, geloescht_am, begruendung, bezeichnung, auswirkung)
select 'inventur', '00000000-0000-4000-8000-000000004642'::uuid, p.id,
       now(), 'Probe neu', 'zzz-test-464 neu', '{}'::jsonb
  from profil p where p.name = 'anna';

-- Als benutzer und verwalter (Anna wird in der Transaktion umgestellt).
update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'anna');
select pg_temp.rufe_als('anna', 'benutzer', '(select count(*) from public.geloeschte_eintraege())');
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');
select pg_temp.rufe_als('anna', 'verwalter', '(select count(*) from public.geloeschte_eintraege())');
update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

-- Admin: alle Zeilen, gefiltert auf die eigenen, in der Reihenfolge der Funktion.
select pg_temp.rufe_als('anna', 'admin',
  '(select jsonb_agg(to_jsonb(e)) from public.geloeschte_eintraege(1000000) e '
  || 'where e.bezeichnung like ''zzz-test-464%'')');
-- Grenze 1: die neueste Zeile ueberhaupt, also die eigene neue.
select pg_temp.rufe_als('anna', 'grenze',
  '(select jsonb_agg(to_jsonb(e)) from public.geloeschte_eintraege(1) e)');

insert into tap (zeile) select is(pg_temp.wert('benutzer'), 'SK002', 'benutzer: SK002');
insert into tap (zeile) select is(pg_temp.wert('verwalter'), 'SK002', 'verwalter: SK002');
insert into tap (zeile) select is(pg_temp.wert('admin'), 'kein Fehler', 'admin: kein Fehler');
insert into tap (zeile) select is(jsonb_array_length(pg_temp.j('admin')), 2, 'admin: zwei eigene Zeilen');
insert into tap (zeile) select is(pg_temp.j('admin') -> 0 ->> 'bezeichnung', 'zzz-test-464 neu', 'neueste zuerst');
insert into tap (zeile) select is(pg_temp.j('admin') -> 1 ->> 'bezeichnung', 'zzz-test-464 alt', 'aelteste zuletzt');
insert into tap (zeile) select is(pg_temp.j('admin') -> 0 ->> 'geloescht_von',
  (select anzeigename from public.nutzer_profil where id = (select id from profil where name = 'anna')),
  'geloescht_von ist der Anzeigename');
insert into tap (zeile) select is(pg_temp.j('admin') -> 0 ->> 'art', 'inventur', 'art');
insert into tap (zeile) select is(pg_temp.j('admin') -> 0 ->> 'begruendung', 'Probe neu', 'begruendung');
insert into tap (zeile) select is(jsonb_array_length(pg_temp.j('grenze')), 1, 'p_grenze 1: eine Zeile');
insert into tap (zeile) select is(pg_temp.j('grenze') -> 0 ->> 'bezeichnung', 'zzz-test-464 neu', 'p_grenze 1: die neueste');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
