-- ---------------------------------------------------------------------------
-- N-13 fuer die Kassentabellen (Etappe 7).
--
-- OHNE DIESE DATEI GILT KEINE ANFORDERUNG DIESER ETAPPE ALS ERFUELLT. N-13
-- sagt es woertlich: Eine Anforderung ist erst dann erfuellt, wenn der direkte
-- Schreibversuch gegen die API abgelehnt wird. Das Bundle ist oeffentlich, der
-- Anon-Schluessel auch, und jeder Angemeldete kann die Datenbank mit eigenem
-- Token unmittelbar ansprechen.
--
-- SIE SOLLTE BEIM ERSTEN LAUF GRUEN SEIN. Die Rechte stehen seit Etappe 3.
-- Waere sie rot, waere das der wichtigste Befund der Etappe.
--
-- GEPRUEFT WIRD MIT `default values` UND NICHT MIT ECHTEN SPALTEN. Ein insert,
-- der schon an einer fehlenden Pflichtspalte scheitert, belegt nichts ueber
-- die Rechte — er muss am Privileg scheitern, und `default values` laesst
-- Postgres die Rechte zuerst pruefen. Erwartet wird deshalb 42501, nicht
-- irgendein Fehler.
--
-- DIE LESERECHTE STEHEN MIT DABEI, weil zwei Entscheidungen dieser Etappe
-- unmittelbar an ihnen haengen: kassenabschluss_periode muss security definer
-- sein, weil bon_lesen einem Benutzer nur die eigenen Bons zeigt, und
-- gegenzeichner_auswahl gibt es ueberhaupt nur, weil
-- nutzer_profil_eigenes_lesen jedem nur das eigene Profil zeigt. Waeren diese
-- Policies weiter, waeren beide Entscheidungen falsch — und niemand saehe es.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table versuche (tabelle text primary key, code text);
grant insert, select on versuche to authenticated;

create temporary table sicht (frage text primary key, wert text);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $schreiben$
declare v_t text; code text;
begin
  set local role authenticated;
  foreach v_t in array array['kassenabschluss', 'kassenabschluss_zaehlung',
                             'kassenabschluss_korrektur', 'kasseneroeffnung',
                             'bargeld_bewegung'] loop
    begin
      execute format('insert into public.%I default values', v_t);
      code := 'DURCHGELASSEN';
    exception when others then
      code := sqlstate;
    end;
    insert into versuche values (v_t, code);
  end loop;

  -- Aendern und Loeschen ebenfalls: Der Unveraenderlichkeitstrigger ist die
  -- zweite Schranke, das fehlende Privileg die erste.
  begin
    execute 'update public.kassenabschluss set soll_cent = 0';
    code := 'DURCHGELASSEN';
  exception when others then code := sqlstate;
  end;
  insert into versuche values ('kassenabschluss_update', code);

  begin
    execute 'delete from public.bargeld_bewegung';
    code := 'DURCHGELASSEN';
  exception when others then code := sqlstate;
  end;
  insert into versuche values ('bargeld_bewegung_delete', code);

  reset role;
end
$schreiben$;

insert into tap (zeile) select is(count(*), 0::bigint,
  'kein direkter Schreibversuch als authenticated kommt durch (N-13)')
  from versuche where code = 'DURCHGELASSEN';

insert into tap (zeile) select is(count(*), 7::bigint,
  'alle sieben Schreibwege wurden geprueft')
  from versuche;

insert into tap (zeile) select is(count(*), 7::bigint,
  'und jeder scheitert am fehlenden Privileg (42501), nicht an einer Pflichtspalte')
  from versuche where code = '42501';

-- ---------------------------------------------------------------------------
-- Die Lesepolicies, an denen zwei Entwurfsentscheidungen haengen
-- ---------------------------------------------------------------------------

do $lesen$
declare v_zahl bigint;
begin
  set local role authenticated;

  select count(*) into v_zahl from public.nutzer_profil;
  insert into sicht values ('profile_sichtbar', v_zahl::text);

  select count(*) into v_zahl from public.bon
   where nutzer_id is distinct from private.aktuelles_profil_id();
  insert into sicht values ('fremde_bons_sichtbar', v_zahl::text);

  reset role;
end
$lesen$;

insert into tap (zeile) select is(
  (select wert from sicht where frage = 'profile_sichtbar'), '1',
  'ein Benutzer sieht genau EIN Profil — deshalb braucht die Gegenzeichnung public.gegenzeichner_auswahl');

insert into tap (zeile) select is(
  (select wert from sicht where frage = 'fremde_bons_sichtbar'), '0',
  'und keinen fremden Bon — deshalb muss kassenabschluss_periode security definer sein');

-- ---------------------------------------------------------------------------
-- Form und Rechte von public.gegenzeichner_auswahl
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'gegenzeichner_auswahl',
  array[]::text[], 'public.gegenzeichner_auswahl existiert');

insert into tap (zeile) select is_definer('public', 'gegenzeichner_auswahl',
  array[]::text[],
  'sie laeuft als security definer — sonst saehe sie so wenig wie ihr Aufrufer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'gegenzeichner_auswahl'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'gegenzeichner_auswahl',
  array[]::text[], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen — sonst waere die Namensliste oeffentlich');

insert into tap (zeile) select function_privs_are('public', 'gegenzeichner_auswahl',
  array[]::text[], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- Die Anlassspalten sind lesbar (sonst liefe v_kassenabschluss_stand unter
-- security_invoker in 42501) und NICHT schreibbar.
insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenabschluss'
      and grantee = 'authenticated' and privilege_type = 'SELECT'
      and column_name in ('anlass_art', 'anlass_notiz')),
  2,
  'authenticated darf beide Anlassspalten lesen — sonst faellt die Sicht in 42501');

insert into tap (zeile) select is(
  (select pg_catalog.count(*)::integer
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'kassenabschluss'
      and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE')),
  0,
  'und auf keine Spalte schreiben — geschrieben wird nur ueber die RPC');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
