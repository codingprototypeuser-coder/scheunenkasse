-- ---------------------------------------------------------------------------
-- Festpreise je Getraenk setzen und zuruecknehmen (Spezifikation 3.54,
-- Entwurf docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md,
-- Abschnitt 7).
--
-- Diese Datei waechst mit dem Bau:
--   A. Schema und Rechte                 (Migration A, 20261201150000)
--   F. Preisermittlung ueber die Zeit    (Migration A)
--   H. Unveraenderlichkeit und Loeschen  (Migration A)
--   B bis E und G (Guard, Form, Liste und Getraenk, Bedeutung, kassieren)
--   kommen mit Migration B dazu, die festpreise_stand und
--   festpreise_speichern anlegt.
--
-- Der Rueckfall-Eintrag ist eine Zeile mit preis_cent NULL: ab gueltig_ab
-- gilt fuer das Getraenk wieder der normale Preis. Leseregel fuer jeden
-- Leser: ERST die juengste Zeile nehmen, DANN NULL deuten.
--
-- FALLE now(): In der Testtransaktion steht now() auf dem Beginn der Datei.
-- Die Leser (preis_fuer, aktuelle_verkaufspreise) werden deshalb mit
-- ZURUECKDATIERTEN Inserts als postgres geprueft, nie mit Zeilen, die eine
-- RPC mit clock_timestamp() schreibt.
--
-- Rollen wie in 221 und 261: Anna ist in dev benutzer und wird nur in einem
-- DO-Block zur Verwalterin angehoben und darin wieder zurueckgenommen.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Wie 261: Keine echte Liste und keine echte Anordnung aus dev darf einen
-- Fall verdecken. Beides rollt mit der Transaktion zurueck.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('kategorie',     '11111111-1111-4111-8111-000000262001'),
  -- normal 300; Festpreis 200 bei t-3h, Rueckfall bei t-2h, 180 bei t-1h
  ('zeit',          '22222222-2222-4222-8222-000000262001'),
  -- kein normaler Preis; Festpreis 200 bei t-3h, Rueckfall bei t-1h
  ('ohne_normal',   '22222222-2222-4222-8222-000000262002'),
  -- normal 250; Festpreis 150 bei t-3h, Rueckfall bei t-1h
  ('zurueck',       '22222222-2222-4222-8222-000000262003'),
  -- gebucht (eine Bestandsbewegung), Rueckfall-Eintrag auf fest
  ('gebucht',       '22222222-2222-4222-8222-000000262004'),
  -- nie gebucht, Rueckfall-Eintrag auf fest, wird per artikel_loeschen geloescht
  ('nie_gebucht',   '22222222-2222-4222-8222-000000262005'),
  -- die Festpreisliste der Faelle, gilt ueber eine Anordnung
  ('fest',          '66666666-6666-4666-8666-000000262001'),
  -- traegt nur einen Rueckfall-Eintrag (festpreise_loeschbar)
  ('nur_rueckfall', '66666666-6666-4666-8666-000000262002'),
  -- traegt gar nichts (Gegenprobe zu nur_rueckfall)
  ('leer',          '66666666-6666-4666-8666-000000262003');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table vk_sicht (artikel_id uuid, preis_cent integer);
grant insert, select on vk_sicht to authenticated;
create temporary table loeschbar_sicht (preisliste_id uuid, loeschbar boolean);
grant insert, select on loeschbar_sicht to authenticated;

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-262-Kategorie');

insert into public.artikel (id, bezeichnung, kategorie_id)
select k.id, 'zzz-test-262-' || k.name, (select id from kennung where name = 'kategorie')
  from kennung k
 where k.name in ('zeit', 'ohne_normal', 'zurueck', 'gebucht', 'nie_gebucht');

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'fest'),          'zzz-test-262-Fest'),
       ((select id from kennung where name = 'nur_rueckfall'), 'zzz-test-262-Nur-Rueckfall'),
       ((select id from kennung where name = 'leer'),          'zzz-test-262-Leer');

-- Normale Preise, ausdruecklich vor allen Festpreisen (Vorgabe now() laege
-- NACH den Zeitpunkten, nach denen unten gefragt wird).
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'zeit'),    300, now() - interval '1 day'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'zurueck'), 250, now() - interval '1 day'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'gebucht'), 300, now() - interval '1 day'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'nie_gebucht'), 300, now() - interval '1 day');

-- ---------------------------------------------------------------------------
-- A. Schema und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select col_is_null(
  'public', 'preisliste_position', 'preis_cent',
  'preis_cent ist nullbar: NULL ist der Rueckfall-Eintrag (Spez 3.54)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, -1, now() - interval '5 hours')$$,
         (select id from kennung where name = 'fest'),
         (select id from kennung where name = 'zeit')),
  '23514', null,
  'ein negativer Preis wird weiter abgewiesen, auch auf einer Festpreisliste');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_position', 'INSERT'),
  'authenticated hat kein Insert-Recht mehr auf preisliste_position, auf keiner Spalte '
  '(Festpreise nur ueber festpreise_speichern, Normale Preise ueber artikel_speichern)');

insert into tap (zeile) select ok(
  not has_any_column_privilege('anon', 'public.preisliste_position', 'INSERT'),
  'anon hat ebenso kein Insert-Recht');

insert into tap (zeile) select is(
  (select array_agg(pol.policyname::text || ':' || pol.cmd order by pol.policyname)
     from pg_policies pol
    where pol.schemaname = 'public' and pol.tablename = 'preisliste_position'),
  array['preisliste_position_lesen:SELECT'],
  'die Policy preisliste_position_anlegen ist weg; es bleibt allein die Lese-Policy');

-- Der Trigger: vor insert, je Zeile, nur fuer NULL.
insert into tap (zeile) select is(
  (select count(*)::integer
     from pg_trigger t
    where t.tgrelid = 'public.preisliste_position'::regclass
      and t.tgname = 'preisliste_position_pruefen'
      and not t.tgisinternal
      and t.tgfoid = 'private.preisliste_position_pruefen()'::regprocedure
      and (t.tgtype & 7) = 7          -- je Zeile (1), before (2), insert (4)
      and (t.tgtype & 24) = 0         -- nicht fuer delete (8) oder update (16)
      and pg_get_triggerdef(t.oid) ~ 'WHEN \(\(new\.preis_cent IS NULL\)\)'),
  1,
  'der Trigger preisliste_position_pruefen laeuft vor jedem insert einer Zeile mit preis_cent NULL');

insert into tap (zeile) select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'private.preisliste_position_pruefen()'::regprocedure),
  'preisliste_position_pruefen ist security definer mit search_path = ''''');

insert into tap (zeile) select ok(
  not has_function_privilege('public', 'private.preisliste_position_pruefen()', 'EXECUTE')
  and not has_function_privilege('anon', 'private.preisliste_position_pruefen()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.preisliste_position_pruefen()', 'EXECUTE'),
  'preisliste_position_pruefen ist fuer public, anon und authenticated nicht ausfuehrbar');

-- preis_fuer bleibt, wie es war: kein security definer, fuer niemanden.
insert into tap (zeile) select ok(
  (select not p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'private.preis_fuer(uuid, uuid, timestamptz)'::regprocedure),
  'preis_fuer bleibt stable, ohne security definer, mit search_path = ''''');
insert into tap (zeile) select ok(
  not has_function_privilege('public', 'private.preis_fuer(uuid, uuid, timestamptz)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.preis_fuer(uuid, uuid, timestamptz)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'private.preis_fuer(uuid, uuid, timestamptz)', 'EXECUTE'),
  'preis_fuer bleibt fuer public, anon und authenticated unerreichbar');

insert into tap (zeile) select ok(
  (select p.prosecdef and p.provolatile = 's' and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'public.aktuelle_verkaufspreise()'::regprocedure),
  'aktuelle_verkaufspreise bleibt stable, security definer, search_path = ''''');
insert into tap (zeile) select ok(
  not has_function_privilege('public', 'public.aktuelle_verkaufspreise()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.aktuelle_verkaufspreise()', 'EXECUTE')
  and has_function_privilege('authenticated', 'public.aktuelle_verkaufspreise()', 'EXECUTE'),
  'aktuelle_verkaufspreise: nur authenticated darf sie rufen');

-- Der Trigger selbst, als postgres (an jedem Recht vorbei, er muss trotzdem
-- greifen).
insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, null, now() - interval '30 minutes')$$,
         (select id from kennung where name = 'standardliste'),
         (select id from kennung where name = 'zeit')),
  'SK145', null,
  'ein Rueckfall-Eintrag auf der Liste Normale Preise wird abgewiesen (SK145), auch als postgres');

insert into tap (zeile) select is(
  (select count(*)::integer from public.preisliste_position pp
    where pp.artikel_id = (select id from kennung where name = 'zeit')
      and pp.preis_cent is null),
  0,
  'und es ist keine NULL-Zeile entstanden');

-- Die Faelle fuer F und H. Jeder dieser Inserts ist zugleich die Probe, dass
-- NULL auf einer Festpreisliste geht.
insert into tap (zeile) select lives_ok(
  format($$insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
           values (%L, %L, 200,  now() - interval '3 hours'),
                  (%L, %L, null, now() - interval '2 hours'),
                  (%L, %L, 180,  now() - interval '1 hour')$$,
         (select id from kennung where name = 'fest'), (select id from kennung where name = 'zeit'),
         (select id from kennung where name = 'fest'), (select id from kennung where name = 'zeit'),
         (select id from kennung where name = 'fest'), (select id from kennung where name = 'zeit')),
  'ein Rueckfall-Eintrag auf einer Festpreisliste geht (zwischen zwei Festpreisen)');

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'ohne_normal'), 200,  now() - interval '3 hours'),
       ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'ohne_normal'), null, now() - interval '1 hour'),
       ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'zurueck'),     150,  now() - interval '3 hours'),
       ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'zurueck'),     null, now() - interval '1 hour'),
       ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'gebucht'),     null, now() - interval '1 hour'),
       ((select id from kennung where name = 'fest'),
        (select id from kennung where name = 'nie_gebucht'), null, now() - interval '1 hour'),
       ((select id from kennung where name = 'nur_rueckfall'),
        (select id from kennung where name = 'zeit'),        null, now() - interval '1 hour');

-- ---------------------------------------------------------------------------
-- F. Preisermittlung ueber die Zeit
--
-- zeit: normal 300; auf fest 200 bei t-3h, NULL bei t-2h, 180 bei t-1h.
-- Ein Filter "preis_cent is not null" vor limit 1 liesse t-90min auf 200
-- (den aelteren Festpreis) statt auf 300 fallen.
--
-- Gemessen am 01.12.2026 per create or replace in der Testtransaktion, je
-- Mutant fuenf bzw. drei rote Zusicherungen:
--   - preis_fuer mit "and pp.preis_cent is not null" vor limit 1: t-90min
--     ergibt 200, zurueck 150, ohne_normal 200 statt SK021, Gleichlauf rot;
--   - preis_fuer mit blossem "if found": dieselben fuenf (NULL statt Preis);
--   - aktuelle_verkaufspreise ohne das where: ohne_normal erscheint mit
--     NULL, Gleichlauf rot.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'zeit'),
                     (select id from kennung where name = 'fest'),
                     now() - interval '150 minutes'),
  200,
  'preis_fuer bei t-150min: der Festpreis 200');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'zeit'),
                     (select id from kennung where name = 'fest'),
                     now() - interval '90 minutes'),
  300,
  'preis_fuer bei t-90min: der Rueckfall-Eintrag ist die juengste Zeile, es gilt der normale Preis 300, '
  'nicht der aeltere Festpreis 200 und nicht NULL');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'zeit'),
                     (select id from kennung where name = 'fest'),
                     now()),
  180,
  'preis_fuer jetzt: der neue Festpreis 180 nach dem Rueckfall-Eintrag');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'zurueck'),
                     (select id from kennung where name = 'fest'),
                     now()),
  250,
  'preis_fuer jetzt fuer zurueck: Rueckfall-Eintrag als juengster Satz ergibt den normalen Preis 250');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'ohne_normal'),
                     (select id from kennung where name = 'fest'),
                     now() - interval '150 minutes'),
  200,
  'preis_fuer fuer ohne_normal vor dem Rueckfall: der Festpreis 200');

insert into tap (zeile) select throws_ok(
  format($$select private.preis_fuer(%L, %L, now())$$,
         (select id from kennung where name = 'ohne_normal'),
         (select id from kennung where name = 'fest')),
  'SK021', null,
  'Rueckfall-Eintrag ohne normalen Preis: preis_fuer wirft SK021, statt NULL oder den alten Festpreis zu liefern');

-- aktuelle_verkaufspreise: fest gilt ueber eine Anordnung (seit t-5h, bis
-- t+1h). Die Funktion hat einen Guard (SK001) und laeuft deshalb unter Anna.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'fest'), (select id from profil where name = 'anna'),
        now() - interval '5 hours', now() + interval '1 hour', now() - interval '5 hours');

insert into tap (zeile) select is(
  private.aktive_preisliste(now()),
  (select id from kennung where name = 'fest'),
  'Vorbedingung: fest ist gerade die aktive Liste');

do $vk$
declare
  v_code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into vk_sicht select * from public.aktuelle_verkaufspreise();
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('vk', v_code);
end
$vk$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'vk'), 'kein Fehler',
  'aktuelle_verkaufspreise gelingt fuer Anna');

insert into tap (zeile) select is(
  (select v.preis_cent from vk_sicht v where v.artikel_id = (select id from kennung where name = 'zeit')),
  180,
  'aktuelle_verkaufspreise fuer zeit: 180');

insert into tap (zeile) select is(
  (select v.preis_cent from vk_sicht v where v.artikel_id = (select id from kennung where name = 'zurueck')),
  250,
  'aktuelle_verkaufspreise fuer zurueck: der normale Preis 250, nicht der aeltere Festpreis 150');

insert into tap (zeile) select is(
  (select count(*)::integer from vk_sicht v
    where v.artikel_id = (select id from kennung where name = 'ohne_normal')),
  0,
  'aktuelle_verkaufspreise hat fuer ohne_normal KEINE Zeile (auch keine mit NULL): die Kachel bleibt gesperrt (F-10)');

insert into tap (zeile) select is(
  (select count(*)::integer from vk_sicht v where v.preis_cent is null),
  0,
  'aktuelle_verkaufspreise liefert nie einen NULL-Preis');

-- Gleichlauf: preis_fuer fuer JEDES Getraenk zur aktiven Liste, SK021 wird
-- zu "keine Zeile". Beide Richtungen muessen leer sein.
create temporary table pf_sicht (artikel_id uuid, preis_cent integer);

do $pf$
declare
  a record;
  v_liste uuid := private.aktive_preisliste(now());
begin
  for a in select ar.id from public.artikel ar loop
    begin
      insert into pf_sicht values (a.id, private.preis_fuer(a.id, v_liste, now()));
    exception when sqlstate 'SK021' then
      null;  -- kein Preis: in aktuelle_verkaufspreise ebenfalls keine Zeile
    end;
  end loop;
end
$pf$;

insert into tap (zeile) select is(
  (select count(*)::integer from (select * from vk_sicht except select * from pf_sicht) d),
  0,
  'Gleichlauf: aktuelle_verkaufspreise() except preis_fuer(..., aktive Liste, now()) ist leer');

insert into tap (zeile) select is(
  (select count(*)::integer from (select * from pf_sicht except select * from vk_sicht) d),
  0,
  'Gleichlauf: preis_fuer(..., aktive Liste, now()) except aktuelle_verkaufspreise() ist leer');

-- ---------------------------------------------------------------------------
-- H. Unveraenderlichkeit und Loeschen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$update public.preisliste_position set preis_cent = 190
            where preisliste_id = %L and artikel_id = %L and preis_cent is null$$,
         (select id from kennung where name = 'fest'),
         (select id from kennung where name = 'zeit')),
  'SK090', null,
  'ein Rueckfall-Eintrag laesst sich nicht aendern (SK090)');

-- gebucht: eine beleglose Bestandsbewegung genuegt (Muster 130).
insert into public.bestand_bewegung (artikel_id, menge, typ, kommentar, nutzer_id)
values ((select id from kennung where name = 'gebucht'), -1, 'schwund',
        'zzz-test-262 Bruch', (select id from profil where name = 'anna'));

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position
            where preisliste_id = %L and artikel_id = %L and preis_cent is null$$,
         (select id from kennung where name = 'fest'),
         (select id from kennung where name = 'gebucht')),
  'SK090', null,
  'der Rueckfall-Eintrag eines gebuchten Getraenks laesst sich nicht loeschen (SK090)');

do $verwalter$
declare
  v_anna   uuid := (select id from profil where name = 'anna');
  -- vor dem Rollenwechsel lesen: authenticated darf kennung (pg_temp) nicht lesen
  v_nie    uuid := (select id from kennung where name = 'nie_gebucht');
  v_code_l text;
  v_code_a text;
begin
  update public.nutzer_profil set rolle = 'verwalter' where id = v_anna;

  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into loeschbar_sicht select * from public.festpreise_loeschbar();
    v_code_l := 'kein Fehler';
  exception when others then
    v_code_l := sqlstate;
  end;

  begin
    perform public.artikel_loeschen(v_nie);
    v_code_a := 'kein Fehler';
  exception when others then
    v_code_a := sqlstate;
  end;

  reset role;
  update public.nutzer_profil set rolle = 'benutzer' where id = v_anna;

  insert into befund values ('loeschbar', v_code_l), ('artikel_loeschen', v_code_a);
end
$verwalter$;

insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = (select id from profil where name = 'anna')),
  'benutzer',
  'Anna ist nach dem Block wieder benutzer');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'loeschbar'), 'kein Fehler',
  'festpreise_loeschbar gelingt fuer die Verwalterin');

insert into tap (zeile) select is(
  (select l.loeschbar from loeschbar_sicht l
    where l.preisliste_id = (select id from kennung where name = 'nur_rueckfall')),
  false,
  'eine Liste mit nur einem Rueckfall-Eintrag ist nicht loeschbar: auch er ist eine Zeile (F-46)');

insert into tap (zeile) select is(
  (select l.loeschbar from loeschbar_sicht l
    where l.preisliste_id = (select id from kennung where name = 'leer')),
  true,
  'Gegenprobe: eine Liste ganz ohne Zeilen ist loeschbar');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'artikel_loeschen'), 'kein Fehler',
  'artikel_loeschen nimmt ein nie gebuchtes Getraenk mit Rueckfall-Eintrag mit');

insert into tap (zeile) select is(
  (select count(*)::integer from public.preisliste_position pp
    where pp.artikel_id = (select id from kennung where name = 'nie_gebucht')),
  0,
  'und dessen Preisstaende samt Rueckfall-Eintrag sind per Kaskade weg');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
