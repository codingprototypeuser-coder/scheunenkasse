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

-- Derselbe Guard, dieselbe Probe, fuer die zweite neue Funktion — ohne einen
-- tatsaechlichen Aufruf bliebe ihr Rumpf (die CTEs sonder/standard, der
-- full outer join, die Spaltenaufloesung) bis Etappe 4 ungeprueft: PL/pgSQL
-- loest Spalten- gegen OUT-Parameter-Namen erst BEIM ERSTEN AUSFUEHREN auf,
-- nicht beim `create function`.
do $bernd_preise$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.aktuelle_verkaufspreise();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_aktuelle_verkaufspreise', code);
end
$bernd_preise$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_aktuelle_verkaufspreise'), 'SK001',
  'aktuelle_verkaufspreise weist ein gesperrtes Profil ebenso mit SK001 ab');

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
--
-- DETERMINISTISCH GEMACHT (Schlussdurchsicht-Fixrunde, Teil 5): Die folgende
-- Zusicherung war bisher nur gruen, weil dev zufaellig keine Sonderliste
-- traegt, die sich mit now() ueberschneidet — sie wuerde beim ersten echten
-- Ueberschneidungsfall rot, ohne dass sich am Code etwas geaendert haette.
-- Die beiden Anweisungen unten raeumen INNERHALB der schon zurueckgerollten
-- Transaktion dieser Datei jede aktive Sonderliste und jede Uebersteuerung
-- weg — nur fuer diese eine Zusicherung, nicht am Dateianfang, damit keine
-- fruehere Zusicherung ihre eigenen Fixtures verliert.
update public.preisliste set aktiv = false where not ist_standard;
delete from public.preisliste_uebersteuerung;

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

-- Und der positive Fall fuer aktuelle_verkaufspreise(): laeuft die satzweise
-- Aufloesung gegen die echten Daten in dev fehlerfrei durch. Die Zeilenzahl
-- selbst ist keine feste Groesse (dev traegt echte Artikel seit Etappe 4) —
-- geprueft wird, dass der Aufruf durchlaeuft, nicht wie viele Zeilen er liefert.
create temporary table preise (artikel_id uuid, preis_cent integer);
grant insert, select on preise to authenticated;

do $anna_preise$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into preise select * from public.aktuelle_verkaufspreise();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_aktuelle_verkaufspreise', code);
end
$anna_preise$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_aktuelle_verkaufspreise'), 'kein Fehler',
  'Anna ruft aktuelle_verkaufspreise() fehlerfrei auf — die satzweise Aufloesung laeuft durch');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
