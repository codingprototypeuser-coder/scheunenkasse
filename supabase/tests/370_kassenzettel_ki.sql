-- ---------------------------------------------------------------------------
-- Kassenzettel mit KI lesen (Spezifikation 3.41): Schalter, Limits und
-- Nutzungsprotokoll aus 20261201100000_kassenzettel_ki.sql.
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   RECHTE. Beide Tabellen ohne jedes Recht fuer PUBLIC, anon, authenticated
--   und service_role; RLS an, nicht erzwungen, keine Policy. verfuegbar und
--   beginnen nur fuer authenticated, abschliessen nur fuer service_role. Das
--   Abbild zeigt service_role nicht, nur diese Datei.
--
--   GUARD VOR SCHALTER VOR LIMITS. Die Ablehnungen kommen in der Reihenfolge
--   SK001, SK002, SK138, SK139, SK140; jede Stufe wird mit einer spaeteren,
--   die ebenfalls anschluege, gemessen.
--
--   ZAEHLREGEL. Jede Zeile zaehlt, gleich welches ergebnis (ok, fehler,
--   abgebrochen, offen). Gemessen je Ergebnis mit Tageslimit 1.
--
--   GRENZEN IN BERLIN. Kalendertag und Kalendermonat in Europe/Berlin, an
--   beiden Umstellungstagen 2026, unabhaengig von der Zeitzone der Sitzung;
--   die Grenze selbst zaehlt mit (>=), eine Mikrosekunde davor nicht.
--
--   EINMAL ABSCHLIESSEN. Ein zweiter Abschluss aendert die Zeile nicht.
--
-- WAS DIESE DATEI NICHT MESSEN KANN: die Sperre zwischen zwei gleichzeitigen
-- Aufrufen. Eine pgTAP-Datei ist eine Sitzung. Zugesichert wird nur am
-- Quelltext, dass beginnen die Einstellung mit for update liest und die Uhr
-- mit clock_timestamp; dazu misst B1, dass begonnen_am nach now() liegt.
--
-- AUSGANGSLAGE: Gleich nach begin wird das Nutzungsprotokoll geleert und die
-- Einstellung auf bekannte Werte gesetzt. In dev koennen echte Zeilen und ein
-- eingeschalteter Schalter liegen; zugesichert werden deshalb nur die
-- Vorgabewerte der Spalten, nie der aktuelle Wert von aktiv.
--
-- ZEITPUNKTE: Jede Fixtur haengt an private.kassenzettel_ki_tag_von bzw.
-- private.kassenzettel_ki_monat_von von clock_timestamp(), plus oder minus
-- eine Mikrosekunde, nie an now() - interval '1 day' (am Monatsersten laege
-- "gestern" im Vormonat). Grenze: Laeuft die Datei genau ueber Mitternacht in
-- Berlin, rechnet die Funktion mit einem anderen Tag als die Fixturen.
--
-- ROLLEN. In dev ist Anna benutzer und Bernd gesperrt. Beide tragen zuerst den
-- Guard (SK001, SK002); danach wird Anna in dieser Transaktion zur
-- Verwalterin (kurz zur Admin) und am Ende wieder zur Tresenkraft. Bernds
-- Profil traegt die Zeilen "einer anderen Person". Memory "Rolle anheben
-- macht pgTAP rot": nur in dieser Transaktion.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

delete from public.kassenzettel_ki_nutzung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

insert into tap (zeile) select is(
  (select count(*)::integer from profil where id is not null), 2,
  'die Testkonten Anna und Bernd haben ein Profil');

-- code: 'kein Fehler' oder sqlstate; wert: die Antwort als Text oder sqlerrm.
create temporary table befund (schluessel text primary key, code text, wert text);
grant insert, select on befund to authenticated, service_role, anon;

-- Ein Aufruf als die gerade gesetzte Rolle. Die Antwort wird als Text
-- gefangen, nicht als jsonb wie in 340: uuid und void hielten dort nicht.
create or replace function pg_temp.rufe(p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare v_wert text;
begin
  begin
    execute 'select (' || p_aufruf || ')::text' into v_wert;
    insert into befund values (p_schluessel, 'kein Fehler', v_wert);
  exception when others then
    insert into befund values (p_schluessel, sqlstate, sqlerrm);
  end;
end
$f$;
grant execute on function pg_temp.rufe(text, text) to authenticated, service_role, anon;

-- Die Zeilen des Protokolls, von der Login-Rolle gezaehlt.
create or replace function pg_temp.zeilen()
returns integer language sql as $f$
  select count(*)::integer from public.kassenzettel_ki_nutzung
$f$;

-- ---------------------------------------------------------------------------
-- Form: Tabellen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'kassenzettel_ki_einstellung',
  'kassenzettel_ki_einstellung existiert');
insert into tap (zeile) select has_table('public', 'kassenzettel_ki_nutzung',
  'kassenzettel_ki_nutzung existiert');

insert into tap (zeile) select ok(
  (select bool_and(c.relrowsecurity and not c.relforcerowsecurity) from pg_class c
    where c.oid in ('public.kassenzettel_ki_einstellung'::regclass,
                    'public.kassenzettel_ki_nutzung'::regclass)),
  'RLS ist auf beiden Tabellen an und nicht erzwungen');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_policies
    where schemaname = 'public'
      and tablename in ('kassenzettel_ki_einstellung', 'kassenzettel_ki_nutzung')),
  0, 'keine einzige Policy: gelesen und geschrieben wird nur ueber die Funktionen');

insert into tap (zeile) select table_privs_are('public', 'kassenzettel_ki_einstellung', r.rolle,
  array[]::text[], r.rolle || ' hat auf kassenzettel_ki_einstellung kein Recht')
  from (values (1, 'public'), (2, 'anon'), (3, 'authenticated'), (4, 'service_role')) as r(nr, rolle)
 order by r.nr;

insert into tap (zeile) select table_privs_are('public', 'kassenzettel_ki_nutzung', r.rolle,
  array[]::text[], r.rolle || ' hat auf kassenzettel_ki_nutzung kein Recht')
  from (values (1, 'public'), (2, 'anon'), (3, 'authenticated'), (4, 'service_role')) as r(nr, rolle)
 order by r.nr;

insert into tap (zeile) select is(
  (select count(*)::integer from information_schema.column_privileges
    where table_schema = 'public'
      and table_name in ('kassenzettel_ki_einstellung', 'kassenzettel_ki_nutzung')
      and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')),
  0, 'und auch kein Spaltenrecht');

-- name mit name vergleichen (Kollation, siehe 320).
insert into tap (zeile) select results_eq(
  $$select c.conname from pg_constraint c
     where c.conrelid = 'public.kassenzettel_ki_einstellung'::regclass and c.contype = 'c'
     order by c.conname$$,
  $$values ('kassenzettel_ki_einstellung_eine_zeile'::name),
           ('kassenzettel_ki_einstellung_monatslimit_positiv'),
           ('kassenzettel_ki_einstellung_tageslimit_positiv')$$,
  'die Einstellung traegt genau die drei benannten Pruefbedingungen');

insert into tap (zeile) select results_eq(
  $$select c.conname from pg_constraint c
     where c.conrelid = 'public.kassenzettel_ki_nutzung'::regclass and c.contype = 'c'
     order by c.conname$$,
  $$values ('kassenzettel_ki_nutzung_abschluss_mit_ergebnis'::name),
           ('kassenzettel_ki_nutzung_ergebnis_bekannt'),
           ('kassenzettel_ki_nutzung_modell_laenge'),
           ('kassenzettel_ki_nutzung_tokens_nicht_negativ')$$,
  'die Nutzung traegt genau die vier benannten Pruefbedingungen');

insert into tap (zeile) select results_eq(
  $$select n.nspname, r.relname, c.confdeltype from pg_constraint c
      join pg_class r on r.oid = c.confrelid
      join pg_namespace n on n.oid = r.relnamespace
     where c.conrelid = 'public.kassenzettel_ki_nutzung'::regclass and c.contype = 'f'$$,
  $$values ('public'::name, 'nutzer_profil'::name, 'r'::"char")$$,
  'nutzer_id zeigt auf nutzer_profil, on delete restrict');

insert into tap (zeile) select has_index('public', 'kassenzettel_ki_nutzung',
  'kassenzettel_ki_nutzung_nutzer_begonnen_idx', 'der Index der Tagesabfrage besteht');
insert into tap (zeile) select has_index('public', 'kassenzettel_ki_nutzung',
  'kassenzettel_ki_nutzung_begonnen_idx', 'der Index der Monatsabfrage besteht');

insert into tap (zeile) select col_default_is('public', 'kassenzettel_ki_einstellung', 'aktiv',
  'false'::text, 'Vorgabe aktiv = false: ohne Einschalten geht kein Foto an den Dienst');
insert into tap (zeile) select col_default_is('public', 'kassenzettel_ki_einstellung',
  'tageslimit_je_nutzer', '15'::text, 'Vorgabe Tageslimit 15');
insert into tap (zeile) select col_default_is('public', 'kassenzettel_ki_einstellung',
  'monatslimit_anfragen', '200'::text, 'Vorgabe Monatslimit 200');
insert into tap (zeile) select col_not_null('public', 'kassenzettel_ki_nutzung', 'begonnen_am',
  'begonnen_am ist nie null');
insert into tap (zeile) select col_hasnt_default('public', 'kassenzettel_ki_nutzung', 'begonnen_am',
  'begonnen_am hat keine Vorgabe: nur beginnen setzt es, mit clock_timestamp()');

insert into tap (zeile) select is(
  (select count(*)::integer from public.kassenzettel_ki_einstellung), 1,
  'die Einstellung hat genau eine Zeile');

-- Ab hier bekannte Werte; die Fixturen unten setzen sie je Fall.
update public.kassenzettel_ki_einstellung
   set aktiv = false, tageslimit_je_nutzer = 15, monatslimit_anfragen = 200;

-- Die Bedingungen der Einstellung, als Login-Rolle direkt.
do $einst$
declare v_name text; v_code text;
begin
  begin
    insert into public.kassenzettel_ki_einstellung default values;
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('e_zweite', v_code, null);

  begin
    insert into public.kassenzettel_ki_einstellung (id) values (false);
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('e_false', v_code, null);

  begin
    update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 0;
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('e_tag_0', v_code, null);

  begin
    update public.kassenzettel_ki_einstellung set monatslimit_anfragen = 0;
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('e_monat_0', v_code, null);
end
$einst$;

insert into tap (zeile) select is((select code from befund where schluessel = 'e_zweite'),
  '23505 kassenzettel_ki_einstellung_pkey', 'eine zweite Einstellungszeile scheitert am Schluessel');
insert into tap (zeile) select is((select code from befund where schluessel = 'e_false'),
  '23514 kassenzettel_ki_einstellung_eine_zeile', 'eine Zeile mit id false scheitert an eine_zeile');
insert into tap (zeile) select is((select code from befund where schluessel = 'e_tag_0'),
  '23514 kassenzettel_ki_einstellung_tageslimit_positiv', 'Tageslimit 0: 23514');
insert into tap (zeile) select is((select code from befund where schluessel = 'e_monat_0'),
  '23514 kassenzettel_ki_einstellung_monatslimit_positiv', 'Monatslimit 0: 23514');

-- Die Bedingungen der Nutzung.
do $nutz$
declare v_name text; v_code text; v_anna uuid;
begin
  select id into v_anna from profil where name = 'anna';

  begin
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
    values (v_anna, clock_timestamp(), clock_timestamp(), 'gut');
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('n_ergebnis', v_code, null);

  begin
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, ergebnis)
    values (v_anna, clock_timestamp(), 'ok');
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('n_ohne_abschluss', v_code, null);

  begin
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am)
    values (v_anna, clock_timestamp(), clock_timestamp());
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('n_ohne_ergebnis', v_code, null);

  begin
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, eingabe_tokens)
    values (v_anna, clock_timestamp(), -1);
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('n_tokens', v_code, null);

  begin
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, modell)
    values (v_anna, clock_timestamp(), '');
    v_code := 'kein Fehler';
  exception when others then
    get stacked diagnostics v_name = constraint_name;
    v_code := sqlstate || ' ' || v_name;
  end;
  insert into befund values ('n_modell', v_code, null);
end
$nutz$;

insert into tap (zeile) select is((select code from befund where schluessel = 'n_ergebnis'),
  '23514 kassenzettel_ki_nutzung_ergebnis_bekannt', 'ergebnis ''gut'' ist unbekannt: 23514');
insert into tap (zeile) select is((select code from befund where schluessel = 'n_ohne_abschluss'),
  '23514 kassenzettel_ki_nutzung_abschluss_mit_ergebnis', 'ein Ergebnis ohne abgeschlossen_am: 23514');
insert into tap (zeile) select is((select code from befund where schluessel = 'n_ohne_ergebnis'),
  '23514 kassenzettel_ki_nutzung_abschluss_mit_ergebnis', 'abgeschlossen_am ohne Ergebnis: 23514');
insert into tap (zeile) select is((select code from befund where schluessel = 'n_tokens'),
  '23514 kassenzettel_ki_nutzung_tokens_nicht_negativ', 'Tokens unter 0: 23514');
insert into tap (zeile) select is((select code from befund where schluessel = 'n_modell'),
  '23514 kassenzettel_ki_nutzung_modell_laenge', 'leerer Modellname: 23514');
insert into tap (zeile) select is(pg_temp.zeilen(), 0, 'keine der abgewiesenen Zeilen steht');

-- ---------------------------------------------------------------------------
-- Form: Funktionen (Form aus 341: to_regprocedure, auch fuer null Argumente)
-- ---------------------------------------------------------------------------

create temporary table ki_fn (signatur text primary key, definer boolean, volatil text, rueckgabe text);
insert into ki_fn values
  ('public.kassenzettel_ki_verfuegbar()', true, 's', 'boolean'),
  ('public.kassenzettel_ki_beginnen()', true, 'v', 'uuid'),
  ('public.kassenzettel_ki_abschliessen(uuid,text,integer,integer,text)', true, 'v', 'void'),
  ('private.kassenzettel_ki_tag_von(timestamp with time zone)', false, 's', 'timestamp with time zone'),
  ('private.kassenzettel_ki_monat_von(timestamp with time zone)', false, 's', 'timestamp with time zone');

insert into tap (zeile) select is(
  (select count(*)::integer from ki_fn where to_regprocedure(signatur) is not null), 5,
  'die fuenf Funktionen existieren mit den geplanten Signaturen');

insert into tap (zeile) select is(
  coalesce((select array_agg(f.signatur order by f.signatur collate "C") from ki_fn f
              join pg_proc p on p.oid = to_regprocedure(f.signatur)
             where p.prosecdef <> f.definer
                or p.provolatile::text <> f.volatil
                or pg_get_function_result(p.oid) <> f.rueckgabe
                or not coalesce(p.proconfig @> array['search_path=""'], false)), '{}'::text[]),
  '{}'::text[],
  'definer, Volatilitaet, Rueckgabe und search_path = '''' je Funktion wie geplant');

-- Rechte: je Funktion und Rolle genau die geplanten.
create temporary table ki_recht (signatur text, rolle text, darf boolean);
insert into ki_recht
select f.signatur, r.rolle,
       case
         when f.signatur like 'private.%' then false
         when f.signatur like 'public.kassenzettel_ki_abschliessen%' then r.rolle = 'service_role'
         else r.rolle = 'authenticated'
       end
  from ki_fn f
 cross join (values ('public'), ('anon'), ('authenticated'), ('service_role')) as r(rolle);

insert into tap (zeile) select is(
  has_function_privilege(k.rolle, to_regprocedure(k.signatur), 'EXECUTE'), k.darf,
  k.signatur || ': ' || k.rolle || case when k.darf then ' ruft sie' else ' ruft sie nicht' end)
  from ki_recht k
 order by k.signatur collate "C", k.rolle collate "C";

-- Die Sperre und die Uhr, am Quelltext (siehe Kopf: nicht als Wettlauf messbar).
insert into tap (zeile) select ok(
  (select p.prosrc ~* 'from\s+public\.kassenzettel_ki_einstellung\s+e\s+where\s+e\.id\s+for\s+update'
          and p.prosrc ~* 'v_jetzt\s*:=\s*pg_catalog\.clock_timestamp\(\)'
          and p.prosrc !~* 'now\(\)'
     from pg_proc p where p.oid = to_regprocedure('public.kassenzettel_ki_beginnen()')),
  'beginnen liest die Einstellung mit for update, die Uhr mit clock_timestamp und nie now()');

insert into tap (zeile) select ok(
  (select position('for update' in p.prosrc) < position('clock_timestamp' in p.prosrc)
     from pg_proc p where p.oid = to_regprocedure('public.kassenzettel_ki_beginnen()')),
  'die Uhr wird erst nach der Sperre gelesen');

-- ---------------------------------------------------------------------------
-- Grenzen in Berlin. Erwartet sind feste Zeitpunkte in UTC; im Kommentar die
-- Berliner Ortszeit.
-- ---------------------------------------------------------------------------

create temporary table grenzfall (nr integer primary key, name text,
                                  jetzt timestamptz, tag timestamptz, monat timestamptz);
insert into grenzfall values
  -- Sommerzeitbeginn 29.03.2026: 2:00 MEZ wird 3:00 MESZ.
  ( 1, '29.03. 01:30 MEZ, vor der Umstellung',
       '2026-03-29 01:30+01', '2026-03-28 23:00+00', '2026-02-28 23:00+00'),
  ( 2, '29.03. 03:30 MESZ, nach der Umstellung',
       '2026-03-29 03:30+02', '2026-03-28 23:00+00', '2026-02-28 23:00+00'),
  ( 3, '30.03. 00:30 MESZ, der Tag danach beginnt um 0:00 MESZ',
       '2026-03-30 00:30+02', '2026-03-29 22:00+00', '2026-02-28 23:00+00'),
  ( 4, '31.03. 23:30 MESZ, der Maerz begann in MEZ',
       '2026-03-31 23:30+02', '2026-03-30 22:00+00', '2026-02-28 23:00+00'),
  ( 5, '01.04. 00:30 MESZ, der April beginnt in MESZ',
       '2026-04-01 00:30+02', '2026-03-31 22:00+00', '2026-03-31 22:00+00'),
  -- Winterzeitbeginn 25.10.2026: 3:00 MESZ wird 2:00 MEZ, 2:30 gibt es zweimal.
  ( 6, '25.10. 02:30 MESZ, das erste 2:30',
       '2026-10-25 02:30+02', '2026-10-24 22:00+00', '2026-09-30 22:00+00'),
  ( 7, '25.10. 02:30 MEZ, das zweite 2:30',
       '2026-10-25 02:30+01', '2026-10-24 22:00+00', '2026-09-30 22:00+00'),
  ( 8, '26.10. 00:30 MEZ, der Tag danach beginnt um 0:00 MEZ',
       '2026-10-26 00:30+01', '2026-10-25 23:00+00', '2026-09-30 22:00+00'),
  ( 9, '31.10. 23:59:59.999999 MEZ, der Oktober begann in MESZ',
       '2026-10-31 23:59:59.999999+01', '2026-10-30 23:00+00', '2026-09-30 22:00+00'),
  -- Monatswechsel und ein UTC-Tag, der nicht der Berliner ist.
  (10, '01.12. 00:00 MEZ, die Grenze selbst',
       '2026-11-30 23:00+00', '2026-11-30 23:00+00', '2026-11-30 23:00+00'),
  (11, '30.11. 23:59:59.999999 MEZ, eine Mikrosekunde davor',
       '2026-11-30 22:59:59.999999+00', '2026-11-29 23:00+00', '2026-10-31 23:00+00'),
  (12, '15.07. 00:30 MESZ, in UTC noch der 14.',
       '2026-07-14 22:30+00', '2026-07-14 22:00+00', '2026-06-30 22:00+00');

insert into tap (zeile)
select is(private.kassenzettel_ki_tag_von(g.jetzt), g.tag, 'Tagesbeginn: ' || g.name)
  from grenzfall g order by g.nr;
insert into tap (zeile)
select is(private.kassenzettel_ki_monat_von(g.jetzt), g.monat, 'Monatsbeginn: ' || g.name)
  from grenzfall g order by g.nr;

-- Dieselben Faelle unter einer anderen Zeitzone der Sitzung. set local gilt
-- bis zum Ende der Transaktion; set_config stellt danach den alten Wert her.
create temporary table zone_vorher as select current_setting('TimeZone') as tz;
set local timezone to 'America/New_York';

insert into tap (zeile) select is(
  coalesce((select array_agg(g.nr order by g.nr) from grenzfall g
             where private.kassenzettel_ki_tag_von(g.jetzt) <> g.tag
                or private.kassenzettel_ki_monat_von(g.jetzt) <> g.monat), '{}'::integer[]),
  '{}'::integer[],
  'alle Grenzfaelle gelten auch unter der Sitzungszone America/New_York');

select set_config('TimeZone', (select tz from zone_vorher), true);

-- Die Grenzen von jetzt, fuer die Fixturen unten.
create temporary table grenze as
select private.kassenzettel_ki_tag_von(clock_timestamp())   as tag_von,
       private.kassenzettel_ki_monat_von(clock_timestamp()) as monat_von;

-- ---------------------------------------------------------------------------
-- Rechte im Aufruf: anon ruft keine, service_role ruft nur abschliessen.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- anon ohne pg_temp.rufe (Form aus 040): ob anon das temporaere Schema
-- erreicht, ist nicht gemessen, und ein Fehler dort braeche die Datei ab.
do $rollen$
declare v_verfuegbar text; v_beginnen text; v_abschliessen text;
begin
  set local role anon;
  begin
    perform public.kassenzettel_ki_verfuegbar();
    v_verfuegbar := 'kein Fehler';
  exception when others then
    v_verfuegbar := sqlstate;
  end;
  begin
    perform public.kassenzettel_ki_beginnen();
    v_beginnen := 'kein Fehler';
  exception when others then
    v_beginnen := sqlstate;
  end;
  begin
    perform public.kassenzettel_ki_abschliessen('99999999-9999-4999-8999-000000037098', null, null, null, 'ok');
    v_abschliessen := 'kein Fehler';
  exception when others then
    v_abschliessen := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_verfuegbar', v_verfuegbar, null),
                            ('anon_beginnen', v_beginnen, null),
                            ('anon_abschliessen', v_abschliessen, null);

  set local role service_role;
  perform pg_temp.rufe('dienst_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('dienst_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$rollen$;

insert into tap (zeile) select is(b.code, '42501', b.schluessel || ': 42501')
  from befund b
 where b.schluessel in ('anon_verfuegbar', 'anon_beginnen', 'anon_abschliessen',
                        'dienst_verfuegbar', 'dienst_beginnen')
 order by b.schluessel;

-- ---------------------------------------------------------------------------
-- Der Guard. Der Schalter ist AN und die Limits sind frei: Fehlte der Guard,
-- bekaemen Bernd und die Tresenkraft eine Reservierung.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set aktiv = true;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $g_bernd$
begin
  set local role authenticated;
  perform pg_temp.rufe('g_bernd_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('g_bernd_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$g_bernd$;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $g_anna$
begin
  set local role authenticated;
  perform pg_temp.rufe('g_anna_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('g_anna_beginnen', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('g_anna_abschliessen',
    'public.kassenzettel_ki_abschliessen(gen_random_uuid(), null, null, null, ''ok'')');
  reset role;
end
$g_anna$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_bernd_verfuegbar'),
  'kein Fehler false', 'G1: ein gesperrtes Konto bekommt verfuegbar = false, ohne Fehler');
insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_bernd_beginnen'),
  'SK001 Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.',
  'G1: und beim Beginnen SK001');
insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_anna_verfuegbar'),
  'kein Fehler false', 'G2: die Tresenkraft (benutzer) bekommt verfuegbar = false');
insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_anna_beginnen'),
  'SK002 Für das Lesen von Kassenzetteln per KI fehlt Ihnen die Berechtigung.',
  'G2: und beim Beginnen SK002');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'g_anna_abschliessen'), '42501',
  'G3: authenticated ruft abschliessen nicht');
insert into tap (zeile) select is(pg_temp.zeilen(), 0,
  'keiner der abgewiesenen Aufrufe hat eine Zeile hinterlassen');

-- Ab hier ist Anna Verwalterin, bis zum Ende der Datei.
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

-- ---------------------------------------------------------------------------
-- Der Schalter. S2: aus und Tageslimit erreicht ergibt SK138, nicht SK139.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set aktiv = false, tageslimit_je_nutzer = 1;

do $s1$
begin
  set local role authenticated;
  perform pg_temp.rufe('s1_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('s1_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$s1$;

insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am)
select (select id from profil where name = 'anna'), g.tag_von from grenze g;

do $s2$
begin
  set local role authenticated;
  perform pg_temp.rufe('s2_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$s2$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 's1_verfuegbar'),
  'kein Fehler false', 'S1: Schalter aus: die Verwalterin bekommt verfuegbar = false');
insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 's1_beginnen'),
  'SK138 Das Lesen von Kassenzetteln per KI ist ausgeschaltet.',
  'S1: und beim Beginnen SK138');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 's2_beginnen'), 'SK138',
  'S2: Schalter aus und Tageslimit erreicht: der Schalter kommt zuerst');
insert into tap (zeile) select is(pg_temp.zeilen(), 1,
  'S1/S2: es ist keine Zeile dazugekommen');

-- S3: ohne Einstellungszeile ist alles aus, ohne Fehler beim Fragen.
delete from public.kassenzettel_ki_nutzung;
delete from public.kassenzettel_ki_einstellung;

do $s3$
begin
  set local role authenticated;
  perform pg_temp.rufe('s3_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('s3_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$s3$;

insert into public.kassenzettel_ki_einstellung (aktiv, tageslimit_je_nutzer, monatslimit_anfragen)
values (true, 15, 200);

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 's3_verfuegbar'),
  'kein Fehler false', 'S3: ohne Einstellungszeile verfuegbar = false, ohne Fehler');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 's3_beginnen'), 'SK138',
  'S3: und beim Beginnen SK138');

-- ---------------------------------------------------------------------------
-- B: die Reservierung. Schalter an, Limits 15 und 200, Protokoll leer.
-- ---------------------------------------------------------------------------

do $b1$
begin
  set local role authenticated;
  perform pg_temp.rufe('b1_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('b1_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$b1$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'b1_verfuegbar'),
  'kein Fehler true', 'B1: Schalter an: die Verwalterin bekommt verfuegbar = true');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'b1_beginnen'), 'kein Fehler',
  'B1: die Verwalterin beginnt ohne Fehler');
insert into tap (zeile) select ok(
  (select n.nutzer_id = (select id from profil where name = 'anna')
          and n.abgeschlossen_am is null and n.ergebnis is null and n.modell is null
          and n.eingabe_tokens is null and n.ausgabe_tokens is null
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'b1_beginnen')),
  'B1: die Antwort ist die Kennung einer offenen Zeile von Anna');
insert into tap (zeile) select ok(
  (select n.begonnen_am > now() and n.begonnen_am <= clock_timestamp()
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'b1_beginnen')),
  'B1: begonnen_am ist clock_timestamp(), nicht die Transaktionszeit now()');
insert into tap (zeile) select is(pg_temp.zeilen(), 1, 'B1: genau eine Zeile');

-- B2: eine Admin darf ebenso.
update public.nutzer_profil set rolle = 'admin' where id = (select id from profil where name = 'anna');

do $b2$
begin
  set local role authenticated;
  perform pg_temp.rufe('b2_verfuegbar', 'public.kassenzettel_ki_verfuegbar()');
  perform pg_temp.rufe('b2_beginnen', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$b2$;

update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'b2_verfuegbar'),
  'kein Fehler true', 'B2: eine Admin bekommt verfuegbar = true');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'b2_beginnen'), 'kein Fehler',
  'B2: und beginnt ohne Fehler');
insert into tap (zeile) select is(pg_temp.zeilen(), 2, 'B2: jetzt zwei Zeilen');

-- ---------------------------------------------------------------------------
-- T: Tageslimit und Zaehlregel. Je Ergebnis eine Zeile von Anna genau am
-- Tagesbeginn, Tageslimit 1: Jede muss zaehlen.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 1, monatslimit_anfragen = 200;

do $t1$
declare v_ergebnis text;
begin
  foreach v_ergebnis in array array['ok', 'fehler', 'abgebrochen', 'offen'] loop
    delete from public.kassenzettel_ki_nutzung;
    insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
    select (select id from profil where name = 'anna'), g.tag_von,
           case when v_ergebnis = 'offen' then null else g.tag_von end,
           nullif(v_ergebnis, 'offen')
      from grenze g;
    set local role authenticated;
    perform pg_temp.rufe('t1_' || v_ergebnis, 'public.kassenzettel_ki_beginnen()');
    reset role;
  end loop;
end
$t1$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 't1_ok'),
  'SK139 Das Tageslimit für das Lesen per KI ist erreicht. Ab morgen geht es wieder.',
  'T1: eine ok-Zeile am Tagesbeginn zaehlt, Tageslimit 1 erreicht: SK139');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 't1_fehler'), 'SK139',
  'T1: eine fehler-Zeile zaehlt ebenso (Zaehlregel)');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 't1_abgebrochen'), 'SK139',
  'T1: eine abgebrochene Zeile zaehlt ebenso');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 't1_offen'), 'SK139',
  'T1: eine offene Zeile (ergebnis null) zaehlt ebenso');
insert into tap (zeile) select is(pg_temp.zeilen(), 1, 'T1: keine Ablehnung hat eine Zeile angelegt');

-- T2: eine Mikrosekunde vor Tagesbeginn ist gestern und zaehlt nicht.
-- T3: eine Zeile einer anderen Person heute zaehlt fuer Anna nicht.
do $t2$
begin
  delete from public.kassenzettel_ki_nutzung;
  insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
  select (select id from profil where name = 'anna'), g.tag_von - interval '1 microsecond',
         g.tag_von - interval '1 microsecond', 'ok'
    from grenze g;
  set local role authenticated;
  perform pg_temp.rufe('t2', 'public.kassenzettel_ki_beginnen()');
  reset role;

  delete from public.kassenzettel_ki_nutzung;
  insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
  select (select id from profil where name = 'bernd'), g.tag_von, g.tag_von, 'ok'
    from grenze g;
  set local role authenticated;
  perform pg_temp.rufe('t3', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$t2$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 't2'), 'kein Fehler',
  'T2: eine Zeile eine Mikrosekunde vor Tagesbeginn in Berlin zaehlt nicht');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 't3'), 'kein Fehler',
  'T3: die Zeile einer anderen Person zaehlt nicht fuer das Tageslimit');

-- T4: die eigenen Reservierungen zaehlen. Tageslimit 2, Protokoll leer:
-- zweimal ja, das dritte Mal SK139.
update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 2;

do $t4$
begin
  delete from public.kassenzettel_ki_nutzung;
  set local role authenticated;
  perform pg_temp.rufe('t4_1', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('t4_2', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('t4_3', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$t4$;

insert into tap (zeile) select is(
  (select array_agg(code order by schluessel) from befund where schluessel in ('t4_1', 't4_2', 't4_3')),
  array['kein Fehler', 'kein Fehler', 'SK139'],
  'T4: Tageslimit 2: zwei Reservierungen, die dritte SK139');
insert into tap (zeile) select is(pg_temp.zeilen(), 2, 'T4: zwei Zeilen');

-- ---------------------------------------------------------------------------
-- M: Monatslimit, ueber alle Personen. Tageslimit 15, Monatslimit 2.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 15, monatslimit_anfragen = 2;

do $m1$
begin
  -- M1: zwei Zeilen von Bernd genau am Monatsbeginn, eine fehler, eine offen.
  delete from public.kassenzettel_ki_nutzung;
  insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
  select (select id from profil where name = 'bernd'), g.monat_von, g.monat_von, 'fehler'
    from grenze g
  union all
  select (select id from profil where name = 'bernd'), g.monat_von, null, null
    from grenze g;
  set local role authenticated;
  perform pg_temp.rufe('m1', 'public.kassenzettel_ki_beginnen()');
  reset role;

  -- M2: die offene Zeile liegt eine Mikrosekunde im Vormonat: frei, und die
  -- neue Reservierung fuellt das Limit wieder (M3).
  update public.kassenzettel_ki_nutzung
     set begonnen_am = (select g.monat_von - interval '1 microsecond' from grenze g)
   where ergebnis is null;
  set local role authenticated;
  perform pg_temp.rufe('m2', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('m3', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$m1$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'm1'),
  'SK140 Das Monatslimit für das Lesen per KI ist erreicht. Ab dem nächsten Monat geht es wieder.',
  'M1: zwei Zeilen einer anderen Person am Monatsbeginn fuellen das Monatslimit 2: SK140');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'm2'), 'kein Fehler',
  'M2: eine Zeile eine Mikrosekunde vor Monatsbeginn zaehlt nicht');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'm3'), 'SK140',
  'M3: die eigene neue Reservierung zaehlt fuer den Monat');

-- M4: beide Limits erreicht: das Tageslimit kommt zuerst.
update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 1, monatslimit_anfragen = 1;

do $m4$
begin
  delete from public.kassenzettel_ki_nutzung;
  insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am)
  select (select id from profil where name = 'anna'), g.tag_von from grenze g;
  set local role authenticated;
  perform pg_temp.rufe('m4', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$m4$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'm4'), 'SK139',
  'M4: Tages- und Monatslimit erreicht: SK139 kommt vor SK140');

-- ---------------------------------------------------------------------------
-- A: abschliessen, als service_role.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 15, monatslimit_anfragen = 200;
delete from public.kassenzettel_ki_nutzung;

do $a0$
begin
  set local role authenticated;
  perform pg_temp.rufe('a_id1', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('a_id2', 'public.kassenzettel_ki_beginnen()');
  perform pg_temp.rufe('a_id3', 'public.kassenzettel_ki_beginnen()');
  reset role;
end
$a0$;

insert into tap (zeile) select is(
  (select count(*)::integer from befund where schluessel in ('a_id1', 'a_id2', 'a_id3')
                                          and code = 'kein Fehler'),
  3, 'A0: drei Reservierungen fuer die Abschluesse');

do $a1$
declare v_id1 text; v_id2 text; v_id3 text;
begin
  select wert into v_id1 from befund where schluessel = 'a_id1';
  select wert into v_id2 from befund where schluessel = 'a_id2';
  select wert into v_id3 from befund where schluessel = 'a_id3';

  set local role service_role;
  perform pg_temp.rufe('a1', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, %L, 1200, 300, %L)', v_id1, 'claude-sonnet-5-5', 'ok'));
  -- Zweiter Abschluss mit anderen Werten: darf nichts aendern.
  perform pg_temp.rufe('a1_wieder', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, %L, 1, 1, %L)', v_id1, 'claude-haiku-5-5', 'fehler'));
  perform pg_temp.rufe('a_unbekannt', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, null, null, null, %L)',
    '99999999-9999-4999-8999-000000037099', 'ok'));
  -- Tokens und Modell null sind erlaubt; ein Modellname aus Leerzeichen wird null.
  perform pg_temp.rufe('a2', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, %L, null, null, %L)', v_id2, '   ', 'abgebrochen'));
  -- Formfehler an Zeile 3: sie bleibt offen.
  perform pg_temp.rufe('a3_gut', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, null, null, null, %L)', v_id3, 'gut'));
  perform pg_temp.rufe('a3_null', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, null, null, null, null)', v_id3));
  perform pg_temp.rufe('a3_ohne_id',
    'public.kassenzettel_ki_abschliessen(null, null, null, null, ''ok'')');
  perform pg_temp.rufe('a3_tokens', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, null, -1, 0, %L)', v_id3, 'ok'));
  perform pg_temp.rufe('a3_tokens_aus', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, null, 0, -1, %L)', v_id3, 'ok'));
  -- Ein zu langer Modellname wird auf 100 Zeichen gekuerzt, nicht abgewiesen.
  perform pg_temp.rufe('a4', format(
    'public.kassenzettel_ki_abschliessen(%L::uuid, %L, 0, 0, %L)', v_id3, repeat('m', 150), 'fehler'));
  reset role;
end
$a1$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'a1'), 'kein Fehler', 'A1: service_role schliesst ab');
insert into tap (zeile) select ok(
  (select n.ergebnis = 'ok' and n.modell = 'claude-sonnet-5-5'
          and n.eingabe_tokens = 1200 and n.ausgabe_tokens = 300
          and n.abgeschlossen_am >= n.begonnen_am
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'a_id1')),
  'A1: Ergebnis, Modell, Tokens und abgeschlossen_am stehen in der Zeile');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'a1_wieder'), 'kein Fehler',
  'A1: ein zweiter Abschluss wirft nicht');
insert into tap (zeile) select ok(
  (select n.ergebnis = 'ok' and n.modell = 'claude-sonnet-5-5'
          and n.eingabe_tokens = 1200 and n.ausgabe_tokens = 300
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'a_id1')),
  'A1: und aendert nichts: die Werte des ersten Abschlusses bleiben');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'a_unbekannt'), 'kein Fehler',
  'A1: eine unbekannte Kennung wirft nicht (Warnung im Log)');
insert into tap (zeile) select is(pg_temp.zeilen(), 3,
  'A1: und legt keine Zeile an');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'a2'), 'kein Fehler',
  'A2: abgebrochen ohne Tokens und ohne Modell');
insert into tap (zeile) select ok(
  (select n.ergebnis = 'abgebrochen' and n.modell is null
          and n.eingabe_tokens is null and n.ausgabe_tokens is null and n.abgeschlossen_am is not null
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'a_id2')),
  'A2: die Zeile ist abgebrochen, ein Modellname aus Leerzeichen wird null');

insert into tap (zeile) select is(
  (select array_agg(code order by schluessel) from befund
    where schluessel in ('a3_gut', 'a3_null', 'a3_ohne_id', 'a3_tokens', 'a3_tokens_aus')),
  array['22023', '22023', '22023', '22023', '22023'],
  'A3: unbekanntes Ergebnis, Ergebnis null, Kennung null, Tokens unter 0: je 22023');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'a3_gut'),
  'Das Ergebnis ist unbekannt. Erlaubt sind ok, fehler und abgebrochen.',
  'A3: mit einem deutschen Satz');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'a4'), 'kein Fehler',
  'A4: ein Modellname mit 150 Zeichen wird angenommen');
insert into tap (zeile) select ok(
  (select n.ergebnis = 'fehler' and n.modell = repeat('m', 100)
     from public.kassenzettel_ki_nutzung n
    where n.id::text = (select wert from befund where schluessel = 'a_id3')),
  'A4: erst nach den Formfehlern geschlossen, der Name auf 100 Zeichen gekuerzt');

-- Anna ist wieder Tresenkraft.
update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'anna');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
