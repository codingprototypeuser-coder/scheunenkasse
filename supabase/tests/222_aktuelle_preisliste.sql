-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste() und public.aktuelle_verkaufspreise() (Etappe 10).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

insert into tap (zeile) select has_function(
  'public', 'aktuelle_preisliste', array[]::text[], 'aktuelle_preisliste existiert');
insert into tap (zeile) select has_function(
  'public', 'aktuelle_verkaufspreise', array[]::text[], 'aktuelle_verkaufspreise existiert');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'authenticated darf aktuelle_preisliste ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'anon darf aktuelle_preisliste NICHT ausfuehren');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_verkaufspreise()', 'EXECUTE'),
  'authenticated darf aktuelle_verkaufspreise ausfuehren');

-- SK001 ohne Profil: ueber einen Login mit gueltigem auth.users-Eintrag, aber
-- OHNE nutzer_profil-Zeile laesst sich in diesem Haus nicht einfach simulieren
-- (jeder Testnutzer hat eins) — stattdessen wird bernd.gesperrt gegen das
-- Verhalten fuer ein GESPERRTES Profil geprueft, das denselben Zweig durchlaeuft
-- (private.aktuelle_rolle() liefert fuer beide Faelle NULL).
create temporary table befund (schluessel text, wert text);
do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.aktuelle_preisliste();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_aktuelle_preisliste', code);
end
$bernd$;

-- 'SK001' und nicht 'P0001': `raise exception ... using errcode = 'SK001'`
-- setzt das SQLSTATE direkt auf SK001. P0001 waere nur die Vorgabe OHNE
-- errcode-Klausel (siehe supabase/tests/README.md, Abschnitt "Die eigenen
-- Fehlercodes (SK…) werden ueber sqlstate verglichen, nie ueber den
-- Meldungstext") — und 140_rpc_stammdaten.sql prueft denselben Fall bei
-- Bernd bereits so.
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_aktuelle_preisliste'), 'SK001',
  'ein gesperrtes Profil bekommt SK001 direkt ueber sqlstate');

do $bernd2$
declare msg text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.aktuelle_preisliste();
    msg := 'kein Fehler';
  exception when others then
    get stacked diagnostics msg = message_text;
  end;
  reset role;
  insert into befund values ('bernd_satz', msg);
end
$bernd2$;

insert into tap (zeile) select ok(
  (select wert from befund where schluessel = 'bernd_satz') ~ 'nicht freigeschaltet',
  'der Fehlersatz ist der deutsche SK001-Satz');

-- Anna (aktiv, Rolle benutzer) bekommt eine Zeile zurueck: die Standardliste,
-- solange keine Sonderliste ueberschneidet.
create temporary table sicht as select null::uuid as id, null::text as bezeichnung, null::boolean as ist_standard where false;
grant insert, select on sicht to authenticated;

do $anna$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into sicht select * from public.aktuelle_preisliste();
  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select ist_standard from sicht limit 1), true,
  'Anna sieht ausserhalb jedes Fensters die Standardliste als aktive Liste');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
