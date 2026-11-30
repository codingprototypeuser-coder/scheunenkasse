-- ---------------------------------------------------------------------------
-- Der Stand des Tages fuer das Lesen per KI (Spezifikation 3.46) aus
-- 20261201110000_kassenzettel_ki_stand.sql.
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   RECHTE. Nur authenticated ruft; PUBLIC, anon und service_role nicht.
--   security definer mit leerem search_path.
--
--   GUARD VOR SCHALTER. SK001 fuer das gesperrte Konto, SK002 fuer die
--   Tresenkraft, beide bei eingeschaltetem Schalter; SK138 erst danach.
--
--   DIESELBE ZAEHLREGEL WIE beginnen. Jede Zeile der Person ab Tagesbeginn
--   zaehlt, gleich welches ergebnis; eine Zeile eine Mikrosekunde vor
--   Mitternacht nicht, eine Zeile einer anderen Person nicht. Und am Ende:
--   Wo stand verbleibend = 0 sagt, lehnt beginnen ab, und wo es 1 sagt, nimmt
--   beginnen genau einmal an.
--
--   DAS KLEINERE LIMIT. Ist der Monatsrest kleiner als der Tagesrest, zaehlt
--   er; nie unter 0, auch wenn ein Limit unter den Stand gesenkt wurde.
--
--   MIT DEM LAUFENDEN. p_mit_laufendem = true zaehlt die bevorstehende Lesung
--   mit (gelesen + 1, verbleibend - 1), aber nur, solange eine frei ist; bei
--   verbleibend 0 bleibt der Stand, wie beginnen ohne Zeile ablehnt. NULL und
--   der Vorgabewert zaehlen wie false.
--
--   DER TAG IN BERLIN. tag ist der Kalendertag von now() in Europe/Berlin,
--   gleich in welcher Zeitzone die Sitzung steht.
--
-- AUSGANGSLAGE und ZEITPUNKTE wie in 370: Protokoll geleert, Einstellung auf
-- bekannte Werte, Fixturen an private.kassenzettel_ki_tag_von bzw.
-- private.kassenzettel_ki_monat_von. Grenze: Laeuft die Datei genau ueber
-- Mitternacht in Berlin, rechnet die Funktion mit einem anderen Tag als die
-- Fixturen. Am Monatsersten liegt "gestern" im Vormonat; die Datei legt
-- deshalb keine Zeile vor den Tagesbeginn, die zum Monat zaehlen soll.
--
-- ROLLEN wie in 370: Anna wird in dieser Transaktion Verwalterin und am Ende
-- wieder Tresenkraft; Bernd ist gesperrt und traegt die Zeilen "einer anderen
-- Person". Memory "Rolle anheben macht pgTAP rot": nur in dieser Transaktion.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

delete from public.kassenzettel_ki_nutzung;
update public.kassenzettel_ki_einstellung
   set aktiv = true, tageslimit_je_nutzer = 15, monatslimit_anfragen = 200;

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

create temporary table grenze as
select private.kassenzettel_ki_tag_von(clock_timestamp()) as tag_von;

-- code: 'kein Fehler' oder sqlstate; wert: die Antwort als Text oder sqlerrm.
create temporary table befund (schluessel text primary key, code text, wert text);
grant insert, select on befund to authenticated, service_role, anon;

-- Der Stand als 'tag gelesen verbleibend', als die gerade gesetzte Rolle.
create or replace function pg_temp.stand(p_schluessel text, p_mit_laufendem boolean default null, p_vorgabe boolean default true)
returns void language plpgsql as $f$
declare v_wert text;
begin
  begin
    if p_vorgabe then
      select s.tag::text || ' ' || s.gelesen::text || ' ' || s.verbleibend::text
        into v_wert
        from public.kassenzettel_ki_stand() s;
    else
      select s.tag::text || ' ' || s.gelesen::text || ' ' || s.verbleibend::text
        into v_wert
        from public.kassenzettel_ki_stand(p_mit_laufendem) s;
    end if;
    insert into befund values (p_schluessel, 'kein Fehler', v_wert);
  exception when others then
    insert into befund values (p_schluessel, sqlstate, sqlerrm);
  end;
end
$f$;
grant execute on function pg_temp.stand(text, boolean, boolean) to authenticated, service_role, anon;

-- Ein Beginnen als die gerade gesetzte Rolle; Antwort 'kein Fehler' oder sqlstate.
create or replace function pg_temp.beginne(p_schluessel text)
returns void language plpgsql as $f$
begin
  begin
    perform public.kassenzettel_ki_beginnen();
    insert into befund values (p_schluessel, 'kein Fehler', null);
  exception when others then
    insert into befund values (p_schluessel, sqlstate, sqlerrm);
  end;
end
$f$;
grant execute on function pg_temp.beginne(text) to authenticated, service_role, anon;

-- Was die Funktion fuer heute antworten muss, als Text wie pg_temp.stand.
create or replace function pg_temp.erwartet(p_gelesen integer, p_verbleibend integer)
returns text language sql as $f$
  select (now() at time zone 'Europe/Berlin')::date::text || ' '
         || p_gelesen::text || ' ' || p_verbleibend::text
$f$;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassenzettel_ki_stand', array['boolean'],
  'kassenzettel_ki_stand(boolean) existiert');
insert into tap (zeile) select is(
  (select count(*)::integer from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'kassenzettel_ki_stand'),
  1, 'genau eine Fassung, keine Ueberladung');

insert into tap (zeile) select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'public.kassenzettel_ki_stand(boolean)'::regprocedure),
  'security definer mit leerem search_path');

insert into tap (zeile) select is(
  has_function_privilege(r.rolle, 'public.kassenzettel_ki_stand(boolean)', 'execute'), r.darf,
  r.rolle || (case when r.darf then ' ruft' else ' ruft nicht' end))
  from (values (1, 'anon', false), (2, 'authenticated', true), (3, 'service_role', false)) as r(nr, rolle, darf)
 order by r.nr;

insert into tap (zeile) select is(
  (select count(*)::integer
     from pg_proc p, aclexplode(p.proacl) a
    where p.oid = 'public.kassenzettel_ki_stand(boolean)'::regprocedure
      and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  0, 'PUBLIC hat kein execute');

-- ---------------------------------------------------------------------------
-- Der Guard: Schalter an, Limits frei.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $g_bernd$
begin
  set local role authenticated;
  perform pg_temp.stand('g_bernd');
  reset role;
end
$g_bernd$;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $g_anna$
begin
  set local role authenticated;
  perform pg_temp.stand('g_anna');
  reset role;
end
$g_anna$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_bernd'),
  'SK001 Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.',
  'G1: ein gesperrtes Konto bekommt SK001');
insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 'g_anna'),
  'SK002 Für das Lesen von Kassenzetteln per KI fehlt Ihnen die Berechtigung.',
  'G2: die Tresenkraft bekommt SK002');

-- Ab hier ist Anna Verwalterin, bis kurz vor dem Ende der Datei.
update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

-- ---------------------------------------------------------------------------
-- Der Schalter.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set aktiv = false;

do $s1$
begin
  set local role authenticated;
  perform pg_temp.stand('s1');
  reset role;
end
$s1$;

insert into tap (zeile) select is(
  (select code || ' ' || wert from befund where schluessel = 's1'),
  'SK138 Das Lesen von Kassenzetteln per KI ist ausgeschaltet.',
  'S1: Schalter aus ergibt SK138');

update public.kassenzettel_ki_einstellung set aktiv = true;

-- ---------------------------------------------------------------------------
-- Die Zaehlregel.
-- ---------------------------------------------------------------------------

do $z0$
begin
  set local role authenticated;
  perform pg_temp.stand('z0');
  reset role;
end
$z0$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'z0'), pg_temp.erwartet(0, 15),
  'Z0: ohne Zeilen 0 gelesen, 15 gehen noch, der Tag in Berlin');

-- Vier eigene Zeilen heute, je ein Ergebnis; eine eigene eine Mikrosekunde vor
-- Mitternacht; zwei von Bernd heute.
insert into public.kassenzettel_ki_nutzung (nutzer_id, begonnen_am, abgeschlossen_am, ergebnis)
select (select id from profil where name = 'anna'), g.tag_von, g.tag_von, 'ok' from grenze g
union all
select (select id from profil where name = 'anna'), g.tag_von + interval '1 hour', g.tag_von, 'fehler' from grenze g
union all
select (select id from profil where name = 'anna'), g.tag_von + interval '2 hours', g.tag_von, 'abgebrochen' from grenze g
union all
select (select id from profil where name = 'anna'), g.tag_von + interval '3 hours', null, null from grenze g
union all
select (select id from profil where name = 'anna'), g.tag_von - interval '1 microsecond', null, null from grenze g
union all
select (select id from profil where name = 'bernd'), g.tag_von, null, null from grenze g
union all
select (select id from profil where name = 'bernd'), g.tag_von, null, null from grenze g;

do $z1$
begin
  set local role authenticated;
  perform pg_temp.stand('z1');
  reset role;
end
$z1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'z1'), pg_temp.erwartet(4, 11),
  'Z1: vier eigene Zeilen ab Mitternacht zaehlen, jedes Ergebnis; die davor und fremde nicht');

-- ---------------------------------------------------------------------------
-- Mit dem Laufenden: 4 Zeilen, Tageslimit 15.
-- ---------------------------------------------------------------------------

do $m1$
begin
  set local role authenticated;
  perform pg_temp.stand('m1_wahr', true, false);
  perform pg_temp.stand('m1_falsch', false, false);
  perform pg_temp.stand('m1_null', null, false);
  reset role;
end
$m1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'm1_wahr'), pg_temp.erwartet(5, 10),
  'M1: mit dem Laufenden 5 gelesen, noch 10');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'm1_falsch'), pg_temp.erwartet(4, 11),
  'M1: ohne ihn wie der Vorgabewert');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'm1_null'), pg_temp.erwartet(4, 11),
  'M1: NULL zaehlt wie false');

-- ---------------------------------------------------------------------------
-- Das kleinere Limit, nie unter 0.
-- ---------------------------------------------------------------------------

-- Im Monat liegen mindestens 6 Zeilen (4 + 2 heute; die vor Mitternacht nur,
-- wenn heute nicht der Erste ist). Monatslimit = Monatsstand + 2.
update public.kassenzettel_ki_einstellung
   set monatslimit_anfragen = 2 + (select count(*)::integer from public.kassenzettel_ki_nutzung n
                                    where n.begonnen_am >= private.kassenzettel_ki_monat_von(clock_timestamp()));

do $l1$
begin
  set local role authenticated;
  perform pg_temp.stand('l1');
  reset role;
end
$l1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'l1'), pg_temp.erwartet(4, 2),
  'L1: der Monatsrest 2 ist kleiner als der Tagesrest 11 und zaehlt');

update public.kassenzettel_ki_einstellung set monatslimit_anfragen = 200, tageslimit_je_nutzer = 3;

do $l2$
begin
  set local role authenticated;
  perform pg_temp.stand('l2');
  reset role;
end
$l2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'l2'), pg_temp.erwartet(4, 0),
  'L2: ein Tageslimit unter dem Stand ergibt 0, nie eine negative Zahl');

do $m2$
begin
  set local role authenticated;
  perform pg_temp.stand('m2', true, false);
  reset role;
end
$m2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'm2'), pg_temp.erwartet(4, 0),
  'M2: ist nichts frei, zaehlt der Laufende nicht mit (beginnen lehnt ohne Zeile ab)');

-- ---------------------------------------------------------------------------
-- Stand und beginnen sagen dasselbe: bei 1 genau ein Beginnen, dann 0 und SK139.
-- ---------------------------------------------------------------------------

update public.kassenzettel_ki_einstellung set tageslimit_je_nutzer = 5;

do $b1$
begin
  set local role authenticated;
  perform pg_temp.stand('b1_vorher');
  perform pg_temp.stand('b1_vorher_mit', true, false);
  perform pg_temp.beginne('b1_erstes');
  perform pg_temp.stand('b1_nachher');
  perform pg_temp.beginne('b1_zweites');
  reset role;
end
$b1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b1_vorher'), pg_temp.erwartet(4, 1),
  'B1: bei Tageslimit 5 und 4 Zeilen geht noch einer');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b1_vorher_mit'),
  (select wert from befund where schluessel = 'b1_nachher'),
  'B1: der Stand mit dem Laufenden vorher ist der Stand nach dem Beginnen');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'b1_erstes'), 'kein Fehler',
  'B1: und beginnen nimmt ihn an');
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'b1_nachher'), pg_temp.erwartet(5, 0),
  'B1: danach 5 gelesen, keiner mehr');
insert into tap (zeile) select is(
  (select code from befund where schluessel = 'b1_zweites'), 'SK139',
  'B1: und beginnen lehnt ab, wie der Stand sagt');

-- ---------------------------------------------------------------------------
-- Der Tag in Berlin, gleich welche Zeitzone die Sitzung hat.
-- ---------------------------------------------------------------------------

set local timezone = 'Pacific/Kiritimati';

do $t1$
begin
  set local role authenticated;
  perform pg_temp.stand('t1');
  reset role;
end
$t1$;

reset timezone;

insert into tap (zeile) select is(
  (select split_part(wert, ' ', 1) from befund where schluessel = 't1'),
  (now() at time zone 'Europe/Berlin')::date::text,
  'T1: tag ist der Kalendertag in Berlin, auch in UTC+14');

-- Anna ist wieder Tresenkraft.
update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'anna');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
