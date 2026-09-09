-- ---------------------------------------------------------------------------
-- public.kasseneroeffnung_buchen — die Kasseneroeffnung (F-55, Etappe 7).
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Ein absoluter Zeitstempel liesse
-- diese Datei irgendwann schlagartig scheitern. Siehe README.md,
-- "Zeitangaben in Testdaten".
--
-- eroeffnet_am WIRD GEGEN DAS FENSTER (now(), clock_timestamp()] GEPRUEFT UND
-- NICHT NUR AUF "nicht leer". Seit 20260910080000 stempelt die Funktion mit
-- clock_timestamp() UNTER DER SPERRE; ein exaktes "= now()" waere seither rot.
-- Das Fenster beginnt am Transaktionsstart und endet in diesem Augenblick —
-- nur ein Zeitpunkt, der WAEHREND dieser Transaktion auf dem Server entstanden
-- ist, liegt darin. Ein Parameter vom Client gaebe es hier gar nicht, und genau
-- das haelt der Fall fest — er wuerde rot, sobald jemand einen einfuehrt.
--
-- DIE WARNUNG WIRD NUR IN IHREM POSITIVEN FALL ZUGESICHERT. "keine Warnung"
-- haengt am Zustand von dev: kasseneroeffnung traegt den
-- Unveraenderlichkeitstrigger, eine bei der Handabnahme entstandene Zeile
-- bleibt dort fuer immer liegen und waere ab dann eine Eroeffnung ohne
-- folgenden Abschluss. Ein Fall "warnung ist leer" waere also ab der ersten
-- Handabnahme rot, ohne dass etwas kaputt waere. Der positive Fall dagegen ist
-- deterministisch: Diese Datei legt ihre eigene erste Eroeffnung an.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch die Erfolgsfaelle, und die Zusicherung folgt danach ausserhalb der
-- Rolle. Kein throws_ok, kein lives_ok: Unter `set local role authenticated`
-- scheiterte ein `insert into tap` mit 42501 — tap gehoert der Login-Rolle.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Kasseneroeffnung  aaaaaaaa-aaaa-4aaa-8aaa-0000000001..
--     70 die erste Eroeffnung          71 die zweite, sie loest die Warnung aus
--     72 Wechselgeld leer              73 Wechselgeld negativ
--     74 Berndts Versuch (gesperrt)
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Ergebnisse und Fehlercodes wandern ueber temporaere Tabellen MIT Grant: Was
-- unter `set local role authenticated` entsteht, laesst sich sonst nicht nach
-- `tap` schreiben — tap gehoert der Login-Rolle.
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kasseneroeffnung_buchen',
  array['uuid', 'integer'],
  'public.kasseneroeffnung_buchen existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'kasseneroeffnung_buchen',
  array['uuid', 'integer'],
  'sie laeuft als security definer — die Tabelle hat fuer authenticated kein insert');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kasseneroeffnung_buchen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'kasseneroeffnung_buchen',
  array['uuid', 'integer'], 'anon', array[]::text[],
  'anon darf sie nicht aufrufen — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select function_privs_are('public', 'kasseneroeffnung_buchen',
  array['uuid', 'integer'], 'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Anna eroeffnet: der erste Aufruf bucht, der zweite mit derselben Kennung
-- meldet bereits_gebucht, der dritte mit einer anderen Kennung warnt.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'::uuid, 5000);
    insert into ergebnis values ('erste', v_antwort);
  exception when others then
    insert into befund values ('erste', sqlstate);
  end;

  begin
    v_antwort := public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'::uuid, 5000);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then
    insert into befund values ('wiederholt', sqlstate);
  end;

  begin
    v_antwort := public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000171'::uuid, 3000);
    insert into ergebnis values ('zweite', v_antwort);
  exception when others then
    insert into befund values ('zweite', sqlstate);
  end;
  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'erste'), 'false',
  'der erste Aufruf bucht');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'wiederholt'), 'true',
  'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht (N-04)');

insert into tap (zeile) select is(
  (select count(*) from public.kasseneroeffnung
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'), 1::bigint,
  'und legt keine zweite Zeile an');

insert into tap (zeile) select ok(
  (select eroeffnet_am > now() and eroeffnet_am <= clock_timestamp()
     from public.kasseneroeffnung
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'),
  'eroeffnet_am ist die Serverzeit — ein Client-Zeitstempel waere ein Hebel auf den Periodenbeginn');

insert into tap (zeile) select is(
  (select wechselgeld_cent from public.kasseneroeffnung
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'), 5000,
  'das gezaehlte Wechselgeld steht drin');

insert into tap (zeile) select is(
  (select nutzer_id from public.kasseneroeffnung
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000170'),
  (select id from profil where name = 'anna'),
  'und die eroeffnende Person kommt aus dem Profil, nicht aus dem Auftrag');

insert into tap (zeile) select is(
  (select wert ->> 'warnung' from ergebnis where schluessel = 'zweite'), 'zweite_eroeffnung',
  'eine zweite Eroeffnung ohne Abschluss dazwischen warnt (offener Punkt 5)');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'zweite'), 'false',
  'sie wird aber gebucht und nicht gesperrt — der Betrieb kennt beide Formen');

-- ---------------------------------------------------------------------------
-- Die Formfehler, jeder einzeln
-- ---------------------------------------------------------------------------

do $form$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kasseneroeffnung_buchen(null::uuid, 5000);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('kennung_fehlt', code);
end
$form$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kennung_fehlt'), 'SK086',
  'ohne Kennung gibt es SK086 — die Idempotenz haengt an ihr (N-04)');

do $leer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000172'::uuid, null::integer);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('wechselgeld_leer', code);
end
$leer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wechselgeld_leer'), 'SK087',
  'ohne Wechselgeldbetrag gibt es SK087 und keinen englischen NOT-NULL-Text');

do $negativ$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000173'::uuid, -1);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('wechselgeld_negativ', code);
end
$negativ$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wechselgeld_negativ'), 'SK087',
  'negatives Wechselgeld gibt SK087 — die Funktion prueft vor dem Constraint');

do $absurd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000175'::uuid, 2147483647);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('wechselgeld_absurd', code);
end
$absurd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wechselgeld_absurd'), 'SK087',
  'ein Wechselgeld von 21 Millionen Euro gibt SK087 — die Grenze steht in der Datenbank und nicht im Client (N-13)');

insert into tap (zeile) select is(
  (select count(*) from public.kasseneroeffnung
    where id in ('aaaaaaaa-aaaa-4aaa-8aaa-000000000172',
                 'aaaaaaaa-aaaa-4aaa-8aaa-000000000173',
                 'aaaaaaaa-aaaa-4aaa-8aaa-000000000175')), 0::bigint,
  'und keiner der abgelehnten Versuche hat eine Zeile hinterlassen');

-- ---------------------------------------------------------------------------
-- Bernd ist deaktiviert und traegt den SK001-Fall. Er wird danach NICHT
-- aktiviert. Die Rolle waere ausreichend — gesperrt ist er trotzdem; nur so
-- unterscheidet der Fall SK001 von SK002.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kasseneroeffnung_buchen(
      'aaaaaaaa-aaaa-4aaa-8aaa-000000000174'::uuid, 5000);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 — die Rolle kommt aus dem Profil, nicht aus dem Token (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.kasseneroeffnung
    where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000174'), 0::bigint,
  'und hat nichts gebucht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
