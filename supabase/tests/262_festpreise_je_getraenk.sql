-- ---------------------------------------------------------------------------
-- Festpreise je Getraenk setzen und zuruecknehmen (Spezifikation 3.54,
-- Entwurf docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md,
-- Abschnitt 7).
--
-- Teile in der Reihenfolge der Datei:
--   A. Schema und Rechte                 (Migration A, 20261201150000)
--   F. Preisermittlung ueber die Zeit    (Migration A)
--   H. Unveraenderlichkeit und Loeschen  (Migration A)
--   Ab Migration B (20261201150100, festpreise_stand und
--   festpreise_speichern): Form und Rechte beider Funktionen, B. Guard,
--   C. Form, D. Liste und Getraenk, E. Bedeutung, festpreise_stand,
--   G. kassieren.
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

-- ===========================================================================
-- Ab hier Migration B (20261201150100): festpreise_stand und
-- festpreise_speichern. Teile B, C, D, E, dazu festpreise_stand (Teil F des
-- Entwurfs, dort ueber die Zeit) und G.
--
-- Jeder Aufruf laeuft ueber pg_temp.ruf: Rolle setzen, Aufruf, Code und
-- Antwort festhalten, Rolle zuruecknehmen, dann ALS postgres die Zahl aller
-- Zeilen in preisliste_position notieren. "Schreibt nichts" heisst unten:
-- dieselbe Zahl wie vor der Gruppe.
--
-- 'verwalterin' hebt Anna nur fuer den einen Aufruf an und nimmt es sofort
-- zurueck; am Ende steht eine eigene Zusicherung "wieder benutzer".
--
-- Die RPC schreibt mit clock_timestamp(), now() steht in dieser Transaktion
-- fest. festpreise_stand (zaehlt bis now()) wird deshalb nur mit
-- zurueckdatierten Inserts als postgres geprueft, die RPC ueber ihre Antwort
-- gueltig_ab und ueber preis_fuer(..., clock_timestamp()).
--
-- Mutanten, gemessen am 01.12.2026 vor dem Push: eine mutierte Kopie von
-- Migration B statt der echten, dann diese Datei, alles in einer
-- Rollback-Transaktion. Ergebnisse unten bei E.
-- ===========================================================================

insert into kennung values
  ('liste_s',            '66666666-6666-4666-8666-000000262011'),
  ('liste_aus',          '66666666-6666-4666-8666-000000262012'),
  ('liste_stand',        '66666666-6666-4666-8666-000000262013'),
  ('liste_unbekannt',    '66666666-6666-4666-8666-000000262099'),
  -- liste_s: normal 300, kein Festpreis
  ('s_a',                '22222222-2222-4222-8222-000000262011'),
  -- liste_s: normal 250, Festpreis 150 seit t-1h
  ('s_b',                '22222222-2222-4222-8222-000000262012'),
  -- deaktiviert, normal 200
  ('s_inaktiv',          '22222222-2222-4222-8222-000000262013'),
  -- liste_s: normal 300, nur eine vordatierte Zeile 180 ab t+1d
  ('s_zukunft',          '22222222-2222-4222-8222-000000262014'),
  -- liste_s: normal 300, kein Festpreis; bekommt 0
  ('s_null',             '22222222-2222-4222-8222-000000262015'),
  -- liste_stand (festpreise_stand)
  ('st_fest',            '22222222-2222-4222-8222-000000262021'),
  ('st_zurueck',         '22222222-2222-4222-8222-000000262022'),
  ('st_vordatiert',      '22222222-2222-4222-8222-000000262023'),
  ('st_inaktiv_mit',     '22222222-2222-4222-8222-000000262024'),
  ('st_inaktiv_ohne',    '22222222-2222-4222-8222-000000262025'),
  ('st_ohne_normal',     '22222222-2222-4222-8222-000000262026'),
  -- G: kassieren auf fest
  ('kasse',              '22222222-2222-4222-8222-000000262031'),
  ('kasse_rpc',          '22222222-2222-4222-8222-000000262032'),
  ('getraenk_unbekannt', '22222222-2222-4222-8222-000000262099'),
  ('bon_vor',            '88888888-8888-4888-8888-000000262001'),
  ('bon_jetzt_fest',     '88888888-8888-4888-8888-000000262002'),
  ('bon_jetzt_normal',   '88888888-8888-4888-8888-000000262003'),
  ('bon_rpc_vor',        '88888888-8888-4888-8888-000000262004'),
  ('bon_rpc_jetzt',      '88888888-8888-4888-8888-000000262005');

insert into public.artikel (id, bezeichnung, kategorie_id, aktiv)
select k.id, 'zzz-test-262-' || k.name, (select id from kennung where name = 'kategorie'),
       k.name not in ('s_inaktiv', 'st_inaktiv_mit', 'st_inaktiv_ohne')
  from kennung k
 where k.name ~ '^(s_|st_|kasse)';

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'liste_s'),     'zzz-test-262-Speichern'),
       ((select id from kennung where name = 'liste_aus'),   'zzz-test-262-Ausgeblendet'),
       ((select id from kennung where name = 'liste_stand'), 'zzz-test-262-Stand');

-- Normale Preise, zurueckdatiert (st_ohne_normal bekommt keinen).
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
select (select id from kennung where name = 'standardliste'), k.id, v.cent, now() - interval '1 day'
  from (values ('s_a', 300), ('s_b', 250), ('s_inaktiv', 200), ('s_zukunft', 300), ('s_null', 300),
               ('st_fest', 300), ('st_zurueck', 250), ('st_vordatiert', 300),
               ('st_inaktiv_mit', 200), ('st_inaktiv_ohne', 200),
               ('kasse', 300), ('kasse_rpc', 300)) v (name, cent)
  join kennung k on k.name = v.name;

-- Festpreise als postgres, zurueck- bzw. vordatiert.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
select (select id from kennung where name = v.liste), (select id from kennung where name = v.name),
       v.cent, now() + v.ab
  from (values ('liste_s',     's_b',             150,          interval '-1 hour'),
               ('liste_s',     's_zukunft',       180,          interval '1 day'),
               ('liste_stand', 'st_fest',         200,          interval '-2 hours'),
               ('liste_stand', 'st_zurueck',      150,          interval '-3 hours'),
               ('liste_stand', 'st_zurueck',      null::integer, interval '-1 hour'),
               ('liste_stand', 'st_vordatiert',   180,          interval '1 day'),
               ('liste_stand', 'st_inaktiv_mit',  100,          interval '-1 hour'),
               ('liste_stand', 'st_inaktiv_ohne', 100,          interval '-3 hours'),
               ('liste_stand', 'st_inaktiv_ohne', null,         interval '-1 hour'),
               ('fest',        'kasse',           200,          interval '-3 hours'),
               ('fest',        'kasse',           null,         interval '-1 hour')) v (liste, name, cent, ab);

create temporary table zaehler (name text primary key, zeilen integer);
create temporary table anker (name text primary key, zeit timestamptz);
create temporary table ruf (
  schluessel text primary key, code text, meldung text, antwort jsonb, zeilen integer);

create function pg_temp.k(p_name text) returns uuid
language sql stable as $k$ select id from kennung where name = p_name $k$;

-- Ein Element des Auftrags, immer mit allen drei Schluesseln.
create function pg_temp.e(p_name text, p_preis integer, p_bisher integer) returns jsonb
language sql stable as $e$
  select jsonb_build_object('artikel_id', pg_temp.k(p_name), 'preis_cent', p_preis, 'bisher_cent', p_bisher)
$e$;

create function pg_temp.speichern(p_liste uuid, p_preise jsonb) returns text
language sql immutable as $s$
  select format('select public.festpreise_speichern(%L, %L::jsonb)', p_liste, p_preise)
$s$;

create function pg_temp.stand(p_liste uuid) returns text
language sql immutable as $s$
  select format($f$select coalesce(jsonb_agg(to_jsonb(s) order by s.artikel_id), '[]'::jsonb)
                     from public.festpreise_stand(%L) s$f$, p_liste)
$s$;

create function pg_temp.kassieren(p_bon text, p_artikel text, p_am timestamptz, p_summe integer) returns text
language sql stable as $s$
  select format('select public.kassieren(%L, %L::jsonb, %L::timestamptz, %L, %s)',
                pg_temp.k(p_bon),
                jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k(p_artikel), 'menge', 1)),
                p_am, pg_temp.k('fest'), p_summe)
$s$;

create function pg_temp.ruf(p_schluessel text, p_wer text, p_sql text) returns void
language plpgsql as $ruf$
declare
  v_anna    uuid := (select id from profil where name = 'anna');
  v_sub     text;
  v_code    text;
  v_meldung text;
  v_antwort jsonb;
begin
  if p_wer = 'verwalterin' then
    update public.nutzer_profil set rolle = 'verwalter' where id = v_anna;
  end if;

  v_sub := case p_wer
             when 'ohne_profil' then '00000000-0000-4000-8000-000000262999'
             else (select u.id::text from auth.users u where u.email = 'anna.tresen@example.org')
           end;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_sub,
                      'role', case p_wer when 'anon' then 'anon' else 'authenticated' end)::text, true);

  if p_wer = 'anon' then
    set local role anon;
  else
    set local role authenticated;
  end if;

  begin
    execute p_sql into v_antwort;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    v_meldung := sqlerrm;
  end;

  reset role;

  if p_wer = 'verwalterin' then
    update public.nutzer_profil set rolle = 'benutzer' where id = v_anna;
  end if;

  insert into ruf values (p_schluessel, v_code, v_meldung, v_antwort,
                          (select count(*)::integer from public.preisliste_position));
end
$ruf$;

-- ---------------------------------------------------------------------------
-- Form und Rechte beider Funktionen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""'] and p.provolatile::text = x.art
     from pg_proc p where p.oid = to_regprocedure(x.f)),
  format('%s ist security definer, %s, mit search_path = ''''', x.f,
         case x.art when 's' then 'stable' else 'volatile' end))
  from (values ('public.festpreise_stand(uuid)', 's'),
               ('public.festpreise_speichern(uuid,jsonb)', 'v')) x (f, art);

insert into tap (zeile) select ok(
  not has_function_privilege('public', to_regprocedure(x.f), 'EXECUTE')
  and not has_function_privilege('anon', to_regprocedure(x.f), 'EXECUTE')
  and has_function_privilege('authenticated', to_regprocedure(x.f), 'EXECUTE'),
  format('%s: nur authenticated darf sie rufen, public und anon nicht', x.f))
  from (values ('public.festpreise_stand(uuid)'), ('public.festpreise_speichern(uuid,jsonb)')) x (f);

insert into tap (zeile) select is(
  (select pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('public.festpreise_stand(uuid)')),
  'TABLE(artikel_id uuid, normalpreis_cent integer, festpreis_cent integer)',
  'festpreise_stand liefert artikel_id, normalpreis_cent und festpreis_cent');

insert into tap (zeile) select is(
  (select pg_get_function_result(p.oid) from pg_proc p
    where p.oid = to_regprocedure('public.festpreise_speichern(uuid,jsonb)')),
  'jsonb',
  'festpreise_speichern liefert jsonb');

-- ---------------------------------------------------------------------------
-- B. Guard. Der Auftrag ist gueltig (s_a auf 200): Fehlte der Guard, kaeme
-- eine Zeile dazu.
-- ---------------------------------------------------------------------------

insert into zaehler values ('vor_B', (select count(*)::integer from public.preisliste_position));

select pg_temp.ruf('B:' || w || ':' || f, w,
       case f when 'stand' then pg_temp.stand(pg_temp.k('liste_s'))
              else pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', 200, null))) end)
  from unnest(array['anon', 'ohne_profil', 'anna']) with ordinality w (w, i),
       unnest(array['stand', 'speichern']) with ordinality f (f, j)
 order by i, j;

-- Guard vor Form (Spez 3.59): Wer angemeldet ist, aber nicht darf, bekommt
-- einen Auftrag, der die Form verletzt (kein Array). Kaeme die Formpruefung
-- zuerst, stuende hier SK141, und wer nicht darf, erfuehre etwas ueber die
-- erwartete Form. anon fehlt mit Absicht: Ihm fehlt das EXECUTE-Recht, die
-- 42501 kaeme vor jedem Rumpf und sagte nichts ueber die Reihenfolge.
select pg_temp.ruf('B:' || w || ':form', w,
       pg_temp.speichern(pg_temp.k('liste_s'), '{"kein": "array"}'::jsonb))
  from unnest(array['ohne_profil', 'anna']) w;

-- Der Direktinsert einer Verwalterin auf eine aktive Festpreisliste: Seit
-- Migration A fehlt das Recht ganz.
select pg_temp.ruf('B:direktinsert', 'verwalterin', format(
  $$with x as (insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
                values (%L, %L, 200, now()) returning 1)
    select null::jsonb from x$$,
  pg_temp.k('liste_s'), pg_temp.k('s_a')));

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'B:' || x.w || ':' || x.f), x.code,
  format('%s bekommt bei festpreise_%s %s', x.w, x.f, x.code))
  from (values ('anon', 'stand', '42501'), ('anon', 'speichern', '42501'),
               ('ohne_profil', 'stand', 'SK001'), ('ohne_profil', 'speichern', 'SK001'),
               ('anna', 'stand', 'SK002'), ('anna', 'speichern', 'SK002')) x (w, f, code);

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'B:' || x.w || ':form'), x.code,
  format('%s bekommt bei falscher Form %s und nicht SK141: der Guard steht vor der Form', x.w, x.code))
  from (values ('ohne_profil', 'SK001'), ('anna', 'SK002')) x (w, code);

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'B:direktinsert'), '42501',
  'der Direktinsert einer Verwalterin auf eine aktive Festpreisliste endet mit 42501 (kein Insert-Recht)');

insert into tap (zeile) select is(
  (select array_agg(distinct r.zeilen) from ruf r where r.schluessel like 'B:%'),
  array[(select zeilen from zaehler where name = 'vor_B')],
  'die abgewiesenen Aufrufe aus B haben keine Zeile angelegt');

-- ---------------------------------------------------------------------------
-- C. Form (SK141), jeder Verstoss einzeln, als Verwalterin.
--
-- ohne_preis_cent zielt auf s_b (Festpreis 150): Laese die Funktion den
-- fehlenden Schluessel als NULL, entstuende ein Rueckfall-Eintrag.
-- ohne_bisher_cent zielt auf s_a (kein Festpreis): Ein fehlendes bisher_cent
-- als NULL gelesen passte zum Stand, und 200 wuerde gesetzt.
-- ---------------------------------------------------------------------------

insert into zaehler values ('vor_C', (select count(*)::integer from public.preisliste_position));

select pg_temp.ruf('C:' || x.fall, 'verwalterin', pg_temp.speichern(x.liste, x.preise))
  from (values
    ('liste_null',         null::uuid,             jsonb_build_array(pg_temp.e('s_a', 200, null))),
    ('preise_null',        pg_temp.k('liste_s'),   null::jsonb),
    ('objekt',             pg_temp.k('liste_s'),   pg_temp.e('s_a', 200, null)),
    ('element_text',       pg_temp.k('liste_s'),   '["x"]'::jsonb),
    ('element_null',       pg_temp.k('liste_s'),   '[null]'::jsonb),
    ('ohne_artikel_id',    pg_temp.k('liste_s'),   '[{"preis_cent": 200, "bisher_cent": null}]'::jsonb),
    ('ohne_preis_cent',    pg_temp.k('liste_s'),
       jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k('s_b'), 'bisher_cent', 150))),
    ('ohne_bisher_cent',   pg_temp.k('liste_s'),
       jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k('s_a'), 'preis_cent', 200))),
    ('artikel_id_x',       pg_temp.k('liste_s'),   '[{"artikel_id": "x", "preis_cent": 200, "bisher_cent": null}]'::jsonb),
    ('artikel_id_zahl',    pg_temp.k('liste_s'),   '[{"artikel_id": 5, "preis_cent": 200, "bisher_cent": null}]'::jsonb),
    ('preis_text',         pg_temp.k('liste_s'),
       jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k('s_a'), 'preis_cent', '200', 'bisher_cent', null))),
    ('preis_negativ',      pg_temp.k('liste_s'),   jsonb_build_array(pg_temp.e('s_a', -1, null))),
    ('preis_bruch',        pg_temp.k('liste_s'),
       jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k('s_a'), 'preis_cent', 1.5, 'bisher_cent', null))),
    ('preis_gross',        pg_temp.k('liste_s'),   jsonb_build_array(pg_temp.e('s_a', 10000000, null))),
    ('bisher_negativ',     pg_temp.k('liste_s'),   jsonb_build_array(pg_temp.e('s_b', 120, -1))),
    ('bisher_bruch',       pg_temp.k('liste_s'),
       jsonb_build_array(jsonb_build_object('artikel_id', pg_temp.k('s_b'), 'preis_cent', 120, 'bisher_cent', 1.5))),
    ('zu_viele',           pg_temp.k('liste_s'),
       (select jsonb_agg(jsonb_build_object('artikel_id', gen_random_uuid(), 'preis_cent', 100, 'bisher_cent', null))
          from generate_series(1, 501))),
    ('doppelt',            pg_temp.k('liste_s'),
       jsonb_build_array(pg_temp.e('s_a', 200, null), pg_temp.e('s_a', 210, null))),
    ('doppelt_schreibweise', pg_temp.k('liste_s'),
       jsonb_build_array(pg_temp.e('s_a', 200, null),
                         jsonb_build_object('artikel_id', upper(pg_temp.k('s_a')::text),
                                            'preis_cent', 210, 'bisher_cent', null)))
  ) x (fall, liste, preise);

select pg_temp.ruf('C:leer', 'verwalterin', pg_temp.speichern(pg_temp.k('liste_s'), '[]'::jsonb));

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'C:' || x.fall), 'SK141',
  format('Form: %s ergibt SK141', x.fall))
  from unnest(array['liste_null', 'preise_null', 'objekt', 'element_text', 'element_null',
                    'ohne_artikel_id', 'ohne_preis_cent', 'ohne_bisher_cent', 'artikel_id_x',
                    'artikel_id_zahl', 'preis_text', 'preis_negativ', 'preis_bruch', 'preis_gross',
                    'bisher_negativ', 'bisher_bruch', 'zu_viele', 'doppelt',
                    'doppelt_schreibweise']) x (fall);

insert into tap (zeile) select is(
  (select array_agg(distinct r.zeilen) from ruf r where r.schluessel like 'C:%'),
  array[(select zeilen from zaehler where name = 'vor_C')],
  'kein Fall aus C hat eine Zeile angelegt, auch nicht der leere Auftrag');

insert into tap (zeile) select is(
  (select r.meldung from ruf r where r.schluessel = 'C:ohne_preis_cent'),
  'Der Auftrag für die Festpreise ist unvollständig. Bitte die Seite neu laden und noch einmal speichern.',
  'SK141 traegt den Satz aus dem Entwurf');

insert into tap (zeile) select is(
  (select r.code || ' ' || r.antwort::text from ruf r where r.schluessel = 'C:leer'),
  'kein Fehler {"gesetzt": 0, "gueltig_ab": null, "zurueckgenommen": 0}',
  'ein leerer Auftrag ergibt 0 gesetzt, 0 zurueckgenommen, gueltig_ab null');

-- ---------------------------------------------------------------------------
-- D. Liste und Getraenk
-- ---------------------------------------------------------------------------

insert into zaehler values ('vor_D', (select count(*)::integer from public.preisliste_position));

select pg_temp.ruf('D:unbekannt', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_unbekannt'), jsonb_build_array(pg_temp.e('s_a', 200, null))));
select pg_temp.ruf('D:standard', 'verwalterin',
  pg_temp.speichern(pg_temp.k('standardliste'), jsonb_build_array(pg_temp.e('s_a', 200, null))));
select pg_temp.ruf('D:stand_unbekannt', 'verwalterin', pg_temp.stand(pg_temp.k('liste_unbekannt')));
select pg_temp.ruf('D:stand_standard', 'verwalterin', pg_temp.stand(pg_temp.k('standardliste')));

-- SK143: erst ausblenden (dieselbe Transaktion), dann speichern. Lesen geht
-- weiter: Die Preisseite zeigt eine ausgeblendete Liste nur an.
select pg_temp.ruf('D:ausblenden', 'verwalterin',
  format('select null::jsonb from public.festpreise_ausblenden(%L) f', pg_temp.k('liste_aus')));
select pg_temp.ruf('D:ausgeblendet', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_aus'), jsonb_build_array(pg_temp.e('s_a', 200, null))));
select pg_temp.ruf('D:stand_ausgeblendet', 'verwalterin', pg_temp.stand(pg_temp.k('liste_aus')));

select pg_temp.ruf('D:getraenk_unbekannt', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('getraenk_unbekannt', 200, null))));
select pg_temp.ruf('D:getraenk_unbekannt_neben', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'),
    jsonb_build_array(pg_temp.e('s_a', 200, null), pg_temp.e('getraenk_unbekannt', 200, null))));

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'D:' || x.fall), x.code,
  format('%s ergibt %s', x.fall, x.code))
  from (values ('unbekannt', 'SK119'), ('standard', 'SK142'),
               ('stand_unbekannt', 'SK119'), ('stand_standard', 'SK142'),
               ('ausblenden', 'kein Fehler'), ('ausgeblendet', 'SK143'),
               ('stand_ausgeblendet', 'kein Fehler'),
               ('getraenk_unbekannt', 'SK071'), ('getraenk_unbekannt_neben', 'SK071')) x (fall, code);

insert into tap (zeile) select is(
  (select p.aktiv from public.preisliste p where p.id = pg_temp.k('liste_aus')),
  false,
  'Vorbedingung fuer SK143: liste_aus ist ausgeblendet');

insert into tap (zeile) select is(
  (select array_agg(distinct r.zeilen) from ruf r where r.schluessel like 'D:%'),
  array[(select zeilen from zaehler where name = 'vor_D')],
  'kein Fall aus D hat eine Zeile angelegt; SK071 neben einer gueltigen Zeile schreibt auch diese nicht (unteilbar)');

insert into tap (zeile) select is(
  (select r.meldung from ruf r where r.schluessel = 'D:' || x.fall), x.satz,
  format('%s traegt den Satz aus dem Entwurf', x.fall))
  from (values
    ('standard',           'Die Preise der Liste „Normale Preise“ werden bei den Getränken gepflegt, nicht hier.'),
    ('ausgeblendet',       'Diese Festpreise sind ausgeblendet. Zum Ändern der Preise die Liste bitte zuerst einblenden.'),
    ('getraenk_unbekannt', 'Ein Getränk aus dem Auftrag gibt es nicht mehr. Bitte die Seite neu laden.')) x (fall, satz);

-- ---------------------------------------------------------------------------
-- E. Bedeutung, auf liste_s, als Verwalterin, nacheinander.
--
-- Mutanten, gemessen am 01.12.2026 mit der mutierten Migration B in einer
-- Rollback-Transaktion vor dieser Datei:
--   - Veto vor der Idempotenz (Konflikt nur ueber bisher_cent, ohne den
--     Vergleich preis_cent mit dem Stand): 4 rot, "wiederholt" und
--     "zurueck_wieder" bekommen SK144 statt 0.
--   - now() statt clock_timestamp(): 25 rot. Es kommt SK144, nicht 23505:
--     Die eigene Zeile des vorigen Aufrufs steht auf now() und zaehlt damit
--     als vordatiert (gueltig_ab >= v_jetzt). Rot ab "wiederholt".
--   - ohne die Schluesselpruefung mit ?: 20 rot, ohne_preis_cent und
--     ohne_bisher_cent schreiben eine Zeile.
--   - ohne den Abgleich der gesperrten Getraenke: 3 rot, 23503 statt SK071.
--   - festpreise_stand mit "preis_cent is not null" vor distinct on: 3 rot,
--     st_zurueck zeigt den alten Festpreis 150, st_inaktiv_ohne erscheint.
-- ---------------------------------------------------------------------------

insert into zaehler values ('vor_E', (select count(*)::integer from public.preisliste_position));

select pg_temp.ruf('E:setzen', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', 200, null))));
select pg_temp.ruf('E:wiederholt', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', 200, null))));
select pg_temp.ruf('E:aendern1', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', 150, 200))));
select pg_temp.ruf('E:aendern2', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', 120, 150))));
insert into anker values ('nach_aendern2', clock_timestamp());
select pg_temp.ruf('E:zurueck', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', null, 120))));
insert into anker values ('nach_zurueck', clock_timestamp());
select pg_temp.ruf('E:zurueck_wieder', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_a', null, 120))));
select pg_temp.ruf('E:zurueck_ohne', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_null', null, null))));
select pg_temp.ruf('E:veraltet', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_b', 120, null))));
select pg_temp.ruf('E:veraltet_neben', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'),
    jsonb_build_array(pg_temp.e('s_null', 0, null), pg_temp.e('s_b', 120, null))));
select pg_temp.ruf('E:zukunft', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_zukunft', 100, null))));
select pg_temp.ruf('E:null', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_null', 0, null))));
insert into anker values ('nach_null', clock_timestamp());
select pg_temp.ruf('E:null_wieder', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_null', 0, 0))));
select pg_temp.ruf('E:inaktiv', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_inaktiv', 90, null))));
select pg_temp.ruf('E:gemischt', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'),
    jsonb_build_array(pg_temp.e('s_b', 100, 150), pg_temp.e('s_inaktiv', null, 90))));
-- Wie das SQL in Abschnitt 2 des Entwurfs: Das Zukunfts-Veto gilt fuer jede
-- Zeile des Auftrags, auch fuer eine unveraenderte (Nachtrag beim Bau).
select pg_temp.ruf('E:zukunft_unveraendert', 'verwalterin',
  pg_temp.speichern(pg_temp.k('liste_s'), jsonb_build_array(pg_temp.e('s_zukunft', null, null))));

-- Erwartung je Aufruf: Code, gesetzt, zurueckgenommen und die Zeilen, die er
-- angehaengt hat (Differenz zum vorigen Aufruf).
create temporary table e_erwartet (nr integer, fall text, code text, gesetzt integer, zurueck integer, neu integer);
insert into e_erwartet values
  ( 1, 'setzen',          'kein Fehler', 1, 0, 1),
  ( 2, 'wiederholt',      'kein Fehler', 0, 0, 0),
  ( 3, 'aendern1',        'kein Fehler', 1, 0, 1),
  ( 4, 'aendern2',        'kein Fehler', 1, 0, 1),
  ( 5, 'zurueck',         'kein Fehler', 0, 1, 1),
  ( 6, 'zurueck_wieder',  'kein Fehler', 0, 0, 0),
  ( 7, 'zurueck_ohne',    'kein Fehler', 0, 0, 0),
  ( 8, 'veraltet',        'SK144',       null, null, 0),
  ( 9, 'veraltet_neben',  'SK144',       null, null, 0),
  (10, 'zukunft',         'SK144',       null, null, 0),
  (11, 'null',            'kein Fehler', 1, 0, 1),
  (12, 'null_wieder',     'kein Fehler', 0, 0, 0),
  (13, 'inaktiv',         'kein Fehler', 1, 0, 1),
  (14, 'gemischt',        'kein Fehler', 1, 1, 2),
  (15, 'zukunft_unveraendert', 'SK144',  null, null, 0);

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'E:' || x.fall), x.code,
  format('E %s: %s', x.fall, x.code))
  from e_erwartet x order by x.nr;

insert into tap (zeile) select is(
  (select array[(r.antwort ->> 'gesetzt')::integer, (r.antwort ->> 'zurueckgenommen')::integer]
     from ruf r where r.schluessel = 'E:' || x.fall),
  array[x.gesetzt, x.zurueck],
  format('E %s: %s gesetzt, %s zurueckgenommen', x.fall, x.gesetzt, x.zurueck))
  from e_erwartet x where x.code = 'kein Fehler' order by x.nr;

insert into tap (zeile) select is(
  (select r.zeilen from ruf r where r.schluessel = 'E:' || x.fall)
  - coalesce((select r.zeilen from ruf r join e_erwartet v on r.schluessel = 'E:' || v.fall
               where v.nr = x.nr - 1),
             (select zeilen from zaehler where name = 'vor_E')),
  x.neu,
  format('E %s haengt %s Zeile(n) an', x.fall, x.neu))
  from e_erwartet x order by x.nr;

insert into tap (zeile) select ok(
  (select (r.antwort ->> 'gueltig_ab') is null from ruf r where r.schluessel = 'E:' || x.fall),
  format('E %s: gueltig_ab ist null, weil nichts angehaengt wurde', x.fall))
  from e_erwartet x where x.code = 'kein Fehler' and x.neu = 0 order by x.nr;

-- Die Zeile aus "setzen": gueltig_ab = erstellt_am = die Antwort.
insert into tap (zeile) select is(
  (select array[pp.gueltig_ab, pp.erstellt_am]
     from public.preisliste_position pp
    where pp.preisliste_id = pg_temp.k('liste_s') and pp.artikel_id = pg_temp.k('s_a')
      and pp.preis_cent = 200),
  (select array[(r.antwort ->> 'gueltig_ab')::timestamptz, (r.antwort ->> 'gueltig_ab')::timestamptz]
     from ruf r where r.schluessel = 'E:setzen'),
  'setzen: genau eine Zeile 200, gueltig_ab = erstellt_am = gueltig_ab der Antwort');

insert into tap (zeile) select ok(
  (select (r.antwort ->> 'gueltig_ab')::timestamptz > now() from ruf r where r.schluessel = 'E:setzen'),
  'setzen: gueltig_ab kommt aus clock_timestamp(), nicht aus dem Transaktionsbeginn now()');

insert into tap (zeile) select is(
  private.preis_fuer(pg_temp.k('s_a'), pg_temp.k('liste_s'), (select zeit from anker where name = 'nach_aendern2')),
  120,
  'nach zwei Aenderungen in einer Transaktion gilt 120 (kein 23505)');

insert into tap (zeile) select is(
  (select array[pp.preis_cent::text, (pp.gueltig_ab = (r.antwort ->> 'gueltig_ab')::timestamptz)::text]
     from public.preisliste_position pp, ruf r
    where r.schluessel = 'E:zurueck'
      and pp.preisliste_id = pg_temp.k('liste_s') and pp.artikel_id = pg_temp.k('s_a')
    order by pp.gueltig_ab desc limit 1),
  array[null, 'true'],
  'zurueck: die juengste Zeile von s_a ist ein Rueckfall-Eintrag (NULL) zum Zeitpunkt der Antwort');

insert into tap (zeile) select is(
  private.preis_fuer(pg_temp.k('s_a'), pg_temp.k('liste_s'), (select zeit from anker where name = 'nach_zurueck')),
  300,
  'nach dem Zuruecknehmen liefert preis_fuer den normalen Preis 300');

insert into tap (zeile) select ok(
  (select r.meldung like 'Inzwischen wurden diese Festpreise an einem anderen Gerät geändert: „zzz-test-262-s_b“. '
                         || 'Es wurde nichts gespeichert. Bitte die Seite neu laden.'
     from ruf r where r.schluessel = 'E:veraltet'),
  'SK144 nennt das Getraenk in typografischen Anfuehrungszeichen');

insert into tap (zeile) select ok(
  (select r.meldung like '%„zzz-test-262-s_b“%' and r.meldung not like '%s_null%'
     from ruf r where r.schluessel = 'E:veraltet_neben'),
  'SK144 neben einer gueltigen Zeile nennt nur das veraltete Getraenk, und auch die gueltige Zeile wurde nicht geschrieben');

insert into tap (zeile) select is(
  (select array_agg(pp.preis_cent order by pp.gueltig_ab)
     from public.preisliste_position pp
    where pp.preisliste_id = pg_temp.k('liste_s') and pp.artikel_id = pg_temp.k('s_null')),
  array[0],
  '0 bleibt 0: eine einzige Zeile mit 0, kein Rueckfall-Eintrag');

insert into tap (zeile) select is(
  private.preis_fuer(pg_temp.k('s_null'), pg_temp.k('liste_s'), (select zeit from anker where name = 'nach_null')),
  0,
  'und preis_fuer liefert 0 (kostenlos), nicht den normalen Preis');

insert into tap (zeile) select is(
  (select array_agg(pp.preis_cent order by pp.gueltig_ab)
     from public.preisliste_position pp
    where pp.preisliste_id = pg_temp.k('liste_s') and pp.artikel_id = pg_temp.k('s_inaktiv')),
  array[90, null],
  'ein deaktiviertes Getraenk nimmt einen Festpreis an und gibt ihn zurueck');

-- ---------------------------------------------------------------------------
-- festpreise_stand (Entwurf Teil F), auf liste_stand mit zurueckdatierten
-- Zeilen:
--   st_fest         normal 300, 200 seit t-2h            -> (300, 200)
--   st_zurueck      normal 250, 150 t-3h, NULL t-1h      -> (250, null)
--   st_vordatiert   normal 300, 180 erst ab t+1d         -> (300, null)
--   st_inaktiv_mit  deaktiviert, normal 200, 100 t-1h    -> (200, 100)
--   st_inaktiv_ohne deaktiviert, 100 t-3h, NULL t-1h     -> keine Zeile
--   st_ohne_normal  kein normaler Preis, kein Festpreis  -> (null, null)
-- ---------------------------------------------------------------------------

select pg_temp.ruf('S:stand', 'verwalterin', pg_temp.stand(pg_temp.k('liste_stand')));
select pg_temp.ruf('S:normal', 'verwalterin',
  $$select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) from public.standardlisten_verkaufspreise() s$$);

create temporary table stand_sicht (artikel_id uuid, normalpreis_cent integer, festpreis_cent integer);
insert into stand_sicht
select x.* from ruf r, jsonb_to_recordset(r.antwort) x (artikel_id uuid, normalpreis_cent integer, festpreis_cent integer)
 where r.schluessel = 'S:stand';

insert into tap (zeile) select is(
  (select r.code from ruf r where r.schluessel = 'S:stand'), 'kein Fehler',
  'festpreise_stand gelingt fuer die Verwalterin');

insert into tap (zeile) select is(
  (select array[s.normalpreis_cent, s.festpreis_cent] from stand_sicht s where s.artikel_id = pg_temp.k(x.name)),
  x.erwartet,
  format('festpreise_stand fuer %s: %s', x.name, x.erwartet::text))
  from (values ('st_fest',        array[300, 200]),
               ('st_zurueck',     array[250, null]),
               ('st_vordatiert',  array[300, null]),
               ('st_inaktiv_mit', array[200, 100]),
               ('st_ohne_normal', array[null, null]::integer[])) x (name, erwartet);

insert into tap (zeile) select is(
  (select count(*)::integer from stand_sicht s where s.artikel_id = pg_temp.k('st_inaktiv_ohne')),
  0,
  'festpreise_stand: ein deaktiviertes Getraenk ohne Festpreis (Rueckfall-Eintrag als juengster Satz) fehlt');

insert into tap (zeile) select is(
  (select count(*)::integer from (
     (select s.artikel_id from stand_sicht s
      except
      select a.id from public.artikel a where a.aktiv or a.id = pg_temp.k('st_inaktiv_mit'))
     union all
     (select a.id from public.artikel a where a.aktiv or a.id = pg_temp.k('st_inaktiv_mit')
      except
      select s.artikel_id from stand_sicht s)) d),
  0,
  'festpreise_stand: genau alle aktiven Getraenke und dazu das deaktivierte mit Festpreis');

insert into tap (zeile) select is(
  (select count(*)::integer from (
     (select s.artikel_id, s.normalpreis_cent from stand_sicht s where s.normalpreis_cent is not null
      except
      select x.artikel_id, x.preis_cent from ruf r,
             jsonb_to_recordset(r.antwort) x (artikel_id uuid, preis_cent integer)
       where r.schluessel = 'S:normal')
     union all
     (select x.artikel_id, x.preis_cent from ruf r,
             jsonb_to_recordset(r.antwort) x (artikel_id uuid, preis_cent integer)
       where r.schluessel = 'S:normal' and x.artikel_id in (select s.artikel_id from stand_sicht s)
      except
      select s.artikel_id, s.normalpreis_cent from stand_sicht s)) d),
  0,
  'Gleichlauf: normalpreis_cent ist standardlisten_verkaufspreise, in beiden Richtungen');

-- ---------------------------------------------------------------------------
-- G. kassieren mit Rueckfall-Eintrag (F-44). fest gilt ueber die Anordnung
-- aus F (t-5h bis t+1h). kasse: normal 300, auf fest 200 ab t-3h,
-- Rueckfall-Eintrag ab t-1h (zurueckdatiert als postgres).
-- kasse_rpc: dasselbe ueber festpreise_speichern, mit clock_timestamp().
-- kassieren laeuft unter Anna als benutzer (Verkauf darf jede Rolle).
-- ---------------------------------------------------------------------------

select pg_temp.ruf('G:vor', 'anna', pg_temp.kassieren('bon_vor', 'kasse', now() - interval '2 hours', 200));
select pg_temp.ruf('G:jetzt_fest', 'anna', pg_temp.kassieren('bon_jetzt_fest', 'kasse', now(), 200));
select pg_temp.ruf('G:jetzt_normal', 'anna', pg_temp.kassieren('bon_jetzt_normal', 'kasse', now(), 300));

select pg_temp.ruf('G:rpc_setzen', 'verwalterin',
  pg_temp.speichern(pg_temp.k('fest'), jsonb_build_array(pg_temp.e('kasse_rpc', 200, null))));
insert into anker values ('rpc_mitte', clock_timestamp());
select pg_temp.ruf('G:rpc_zurueck', 'verwalterin',
  pg_temp.speichern(pg_temp.k('fest'), jsonb_build_array(pg_temp.e('kasse_rpc', null, 200))));
select pg_temp.ruf('G:rpc_vor', 'anna',
  pg_temp.kassieren('bon_rpc_vor', 'kasse_rpc', (select zeit from anker where name = 'rpc_mitte'), 200));
select pg_temp.ruf('G:rpc_jetzt', 'anna',
  pg_temp.kassieren('bon_rpc_jetzt', 'kasse_rpc', clock_timestamp(), 200));

insert into tap (zeile) select is(
  (select r.code || coalesce(' ' || (r.antwort ->> 'summe_cent'), '') from ruf r where r.schluessel = 'G:' || x.fall),
  x.erwartet,
  format('kassieren %s: %s', x.fall, x.erwartet))
  from (values ('vor',          'kein Fehler 200'),
               ('jetzt_fest',   'SK012'),
               ('jetzt_normal', 'kein Fehler 300'),
               ('rpc_setzen',   'kein Fehler'),
               ('rpc_zurueck',  'kein Fehler'),
               ('rpc_vor',      'kein Fehler 200'),
               ('rpc_jetzt',    'SK012')) x (fall, erwartet);

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = pg_temp.k('bon_vor')),
  pg_temp.k('fest'),
  'der Bon von vor dem Rueckfall-Eintrag traegt die Festpreisliste und ihren Festpreis');

insert into tap (zeile) select is(
  (select rolle::text from public.nutzer_profil where id = (select id from profil where name = 'anna')),
  'benutzer',
  'Anna ist nach allen Aufrufen aus B bis G wieder benutzer');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
