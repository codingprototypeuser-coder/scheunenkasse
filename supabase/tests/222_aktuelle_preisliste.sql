-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste(), public.aktuelle_verkaufspreise() (Etappe 10)
-- und public.standardlisten_verkaufspreise() (Etappe 10 Nachtrag,
-- Schlussdurchsicht-Fixrunde Teil 2 — siehe deren eigene Migration
-- 20260912040522_standardlisten_verkaufspreise.sql).
--
-- Den Rueckfall-Eintrag aus Spezifikation 3.54 (preis_cent NULL als juengste
-- Zeile einer Festpreisliste) prueft fuer aktuelle_verkaufspreise
-- 262_festpreise_je_getraenk.sql, Teile A und F; hier steht keine solche Zeile.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

insert into tap (zeile) select has_function(
  'public', 'aktuelle_preisliste', array[]::text[], 'aktuelle_preisliste existiert');
insert into tap (zeile) select has_function(
  'public', 'aktuelle_verkaufspreise', array[]::text[], 'aktuelle_verkaufspreise existiert');
insert into tap (zeile) select has_function(
  'public', 'standardlisten_verkaufspreise', array[]::text[], 'standardlisten_verkaufspreise existiert');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'authenticated darf aktuelle_preisliste ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.aktuelle_preisliste()', 'EXECUTE'),
  'anon darf aktuelle_preisliste NICHT ausfuehren');

-- Seit Spezifikation 3.1 (Festpreise beenden) traegt die Zeile das Ende der
-- laufenden Festpreise: private.festpreise_ende(id, now()), bei der
-- Standardliste null. Die Kasse zeigt es als "bis ...".
insert into tap (zeile) select is(
  pg_get_function_result('public.aktuelle_preisliste()'::regprocedure),
  'TABLE(id uuid, bezeichnung text, ist_standard boolean, gilt_bis timestamp with time zone)',
  'aktuelle_preisliste liefert id, bezeichnung, ist_standard und gilt_bis');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.aktuelle_verkaufspreise()', 'EXECUTE'),
  'authenticated darf aktuelle_verkaufspreise ausfuehren');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.standardlisten_verkaufspreise()', 'EXECUTE'),
  'authenticated darf standardlisten_verkaufspreise ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.standardlisten_verkaufspreise()', 'EXECUTE'),
  'anon darf standardlisten_verkaufspreise NICHT ausfuehren');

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

-- Derselbe Guard, fuer die DRITTE Funktion aus der Schlussdurchsicht-Fixrunde
-- (Teil 2): standardlisten_verkaufspreise() traegt denselben Wortlaut wie die
-- beiden anderen, aus demselben Grund (PL/pgSQL loest ihren Rumpf erst beim
-- ersten tatsaechlichen Aufruf auf).
do $bernd_standardpreise$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.standardlisten_verkaufspreise();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_standardlisten_verkaufspreise', code);
end
$bernd_standardpreise$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_standardlisten_verkaufspreise'), 'SK001',
  'standardlisten_verkaufspreise weist ein gesperrtes Profil ebenso mit SK001 ab');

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
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

create temporary table sicht as
  select null::uuid as id, null::text as bezeichnung, null::boolean as ist_standard,
         null::timestamptz as gilt_bis
   where false;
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

insert into tap (zeile) select ok(
  (select gilt_bis is null from sicht limit 1),
  'bei der Standardliste ist gilt_bis null: sie endet nie');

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

-- ---------------------------------------------------------------------------
-- Der substantielle Fall aus der Schlussdurchsicht-Fixrunde (Teil 2):
-- standardlisten_verkaufspreise() bleibt beim Standardpreis, WAEHREND eine
-- aktive Uebersteuerung aktuelle_verkaufspreise() einen anderen Preis fuer
-- denselben Artikel liefert. Ohne diese Zusicherung koennte die neue
-- Funktion zufaellig dieselbe (falsche) Zeile liefern wie die alte, ohne dass
-- ein Test das je bemerkt haette.
--
-- Ein ECHTER Artikel mit echtem Standardpreis aus dev (Etappe 4 traegt
-- Stammdaten), keine erfundene Kennung — ohne einen bekannten
-- Standard-Artikel liesse sich das Auseinanderlaufen der beiden Funktionen
-- nicht zeigen.
-- ---------------------------------------------------------------------------
create temporary table standardpreis as
  select pp.artikel_id, pp.preis_cent
    from public.preisliste_position pp
    join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
   where pp.gueltig_ab <= now()
   order by pp.gueltig_ab desc
   limit 1;
grant select on standardpreis to authenticated;

insert into public.preisliste (bezeichnung, aktiv)
values ('zzz-test-Sonderpreis-222', true);

-- Ein Sonderpreis fuer GENAU DEN Artikel aus standardpreis, deutlich
-- verschieden vom Standardpreis (+100000 Cent), damit ein Auseinanderlaufen
-- nicht zufaellig unbemerkt bliebe.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
select (select id from public.preisliste where bezeichnung = 'zzz-test-Sonderpreis-222'),
       artikel_id, preis_cent + 100000
  from standardpreis;

-- Die Uebersteuerung macht die Sonderliste JETZT aktiv — relativ zu now(),
-- nicht absolut (supabase/tests/README.md, "Zeitangaben in Testdaten").
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
values (
  (select id from public.preisliste where bezeichnung = 'zzz-test-Sonderpreis-222'),
  (select id from public.nutzer_profil
    where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org')),
  now() - interval '1 minute', now() + interval '1 hour'
);

-- Dieselbe Uebersteuerung traegt die Zusicherung zu gilt_bis: Die Liste hat
-- kein Zeitfenster und keine Wiederholung, ihr einziger laufender Grund ist
-- die Anordnung. now() steht in der Transaktion fest, der Vergleich ist exakt.
delete from sicht;

do $anna_eingeschaltet$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into sicht select * from public.aktuelle_preisliste();
  reset role;
end
$anna_eingeschaltet$;

insert into tap (zeile) select is(
  (select id from sicht limit 1),
  (select id from public.preisliste where bezeichnung = 'zzz-test-Sonderpreis-222'),
  'waehrend der Uebersteuerung ist die eingeschaltete Liste die aktive');
insert into tap (zeile) select is(
  (select gilt_bis from sicht limit 1),
  now() + interval '1 hour',
  'und gilt_bis ist das Ende der Anordnung');

create temporary table sonder_preis (artikel_id uuid, preis_cent integer);
grant insert, select on sonder_preis to authenticated;
create temporary table standard_preis_trotz_uebersteuerung (artikel_id uuid, preis_cent integer);
grant insert, select on standard_preis_trotz_uebersteuerung to authenticated;

do $vergleich$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into sonder_preis
    select * from public.aktuelle_verkaufspreise() v
     where v.artikel_id = (select artikel_id from standardpreis);
  insert into standard_preis_trotz_uebersteuerung
    select * from public.standardlisten_verkaufspreise() v
     where v.artikel_id = (select artikel_id from standardpreis);
  reset role;
end
$vergleich$;

insert into tap (zeile) select is(
  (select preis_cent from sonder_preis limit 1),
  (select preis_cent from standardpreis limit 1) + 100000,
  'Gegenprobe: aktuelle_verkaufspreise() sieht waehrend der Uebersteuerung tatsaechlich den Sonderlisten-Preis');
insert into tap (zeile) select is(
  (select preis_cent from standard_preis_trotz_uebersteuerung limit 1),
  (select preis_cent from standardpreis limit 1),
  'standardlisten_verkaufspreise() bleibt beim Standardpreis, unbeeinflusst von der aktiven Uebersteuerung');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
