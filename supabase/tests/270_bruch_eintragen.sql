-- ---------------------------------------------------------------------------
-- public.bruch_eintragen und public.bruch_liste: Bruch als Schwund-Bewegung
-- (Spezifikation 3.2, Entwurf docs/superpowers/specs/2026-11-24-bruch-eintragen-design.md).
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT:
--
--   DELTA. Bestand 24, die Kasse verkauft 5, dann Bruch 2: Der Bestand ist
--   17, nicht 22. Ein Bruch zieht ab und setzt nie neu (Review Focus 1).
--
--   IDEMPOTENZ. Derselbe Aufruf zweimal bucht genau einmal; dieselbe Kennung
--   fuer ein anderes Getraenk oder fuer eine fremde Bewegung ist SK121 und
--   kein "schon gebucht" (Review Focus 2).
--
--   UNTER NULL. Bestand 1, Bruch 3: Bestand -2, kein Veto (Review Focus 3).
--
--   JEDE ROLLE (E1). Benutzer, Verwalter und Admin buchen je einen Bruch.
--
--   BERICHTE (Review Focus 5). v_bestand_kontrolle zeigt nach einem Bruch
--   keine Abweichung, die Absatz- und Umsatzauswertung zaehlt ihn nicht als
--   Verkauf, und ein Getraenk mit Bruch ist nicht mehr loeschbar.
--
-- ROLLEN. In dev gibt es Anna (benutzer) und Bernd (gesperrt). Anna wird fuer
-- den Verwalterfall in dieser Transaktion angehoben und danach zurueckgesetzt;
-- Bernd wird fuer den Adminfall freigeschaltet und am Ende wieder gesperrt
-- (SK001 bei beiden Funktionen). Sein Bruch ist der "fremde" Eintrag, den
-- Anna in der Liste sehen muss.
--
-- DIE PRUEFUNGEN MIT throws_ok LAUFEN ALS LOGIN-ROLLE mit Annas Anspruechen.
-- Der Guard haengt an auth.uid() aus den Anspruechen, nicht an der
-- Datenbankrolle; unter `set local role authenticated` scheiterte das
-- `insert into tap` mit 42501. So vergleicht throws_ok den Satz woertlich.
-- Alle Buchungen, die eine Rolle beweisen sollen, stehen dagegen unter
-- `set local role authenticated` in DO-Bloecken mit exception-Zweig: Ein
-- nackter Aufruf, der wirft, braeche die Transaktion der ganzen Datei ab.
--
-- ZEITEN. Bruch stempelt mit clock_timestamp(). Die Reihenfolge der Liste wird
-- deshalb nur zwischen den Bruechen dieser Datei zugesichert (in
-- Buchungsfolge), nie gegen now(). Die Masse fuer die Grenze 200 liegt
-- ausdruecklich einen Tag zurueck und damit sicher hinter allen Bruechen
-- dieser Datei. Echte Bruch-Zeilen in dev stoeren nicht: Gezaehlt wird nur
-- dort, wo die Masse allein schon ueber der Grenze liegt.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Getraenk 22222222-2222-4222-8222-0000002700..
--     01 Haupt (Delta, Preis 350, Groesse 0,5 l)   Startbestand 24
--     02 Rollen                                    Startbestand 30
--     03 Unter null                                Startbestand  1
--     04 Inaktiv (aktiv = false)                   Startbestand  5
--     05 Grenzen (nur Bruch, kein Startbestand)
--     06 Masse (205 Schwund-Zeilen direkt)
--     07 Idempotenz                                Startbestand 10
--     ff existiert NICHT
--
--   Bruch    cccccccc-cccc-4ccc-8ccc-0000002700..
--     01 Anna benutzer   02 Anna verwalter   03 Bernd admin
--     10 Delta           11 Idempotenz       14 Unter null    15 Inaktiv
--     16 Stueck 999      17 Grund mit Rand   18 500 Zeichen mit Rand
--     2x Pruefungen (nie gebucht)            30 Bernd gesperrt
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, anzeigename text);
insert into profil
select 'anna', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- Die Liste, wie bruch_liste sie liefert, je Aufruf mit ihrer Position.
create temporary table liste (
  aufruf text, pos bigint, id uuid, artikel_id uuid, artikel_name text,
  stueck integer, grund text, eingetragen_von text, eingetragen_am timestamptz);
grant insert, select on liste to authenticated;

-- Was Bernd als Admin in den Berichten sieht.
create temporary table kontrolle (artikel_id uuid, abweichung bigint);
grant insert, select on kontrolle to authenticated;
create temporary table auswertung (artikel_id uuid, menge bigint, umsatz_cent bigint);
grant insert, select on auswertung to authenticated;

-- Der Kalendertag in Berlin, in dem diese Transaktion laeuft.
create temporary table anker (name text primary key, zeit timestamptz);
insert into anker values
  ('tag_von', ((now() at time zone 'Europe/Berlin')::date)::timestamp at time zone 'Europe/Berlin'),
  ('tag_bis', ((now() at time zone 'Europe/Berlin')::date + 1)::timestamp at time zone 'Europe/Berlin');
grant select on anker to authenticated;

-- Wie 261: Keine Sonderliste und keine Anordnung aus dev darf den Preis des
-- Verkaufs verdecken. Beides rollt mit der Transaktion zurueck.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000270001', 'zzz-test-270-Getraenke');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values ('22222222-2222-4222-8222-000000270001', 'zzz-test-270-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000270001', 80, true),
       ('22222222-2222-4222-8222-000000270002', 'zzz-test-270-Rollen', null,
        '11111111-1111-4111-8111-000000270001', null, true),
       ('22222222-2222-4222-8222-000000270003', 'zzz-test-270-Unter-null', null,
        '11111111-1111-4111-8111-000000270001', null, true),
       ('22222222-2222-4222-8222-000000270004', 'zzz-test-270-Inaktiv', null,
        '11111111-1111-4111-8111-000000270001', null, false),
       ('22222222-2222-4222-8222-000000270005', 'zzz-test-270-Grenzen', null,
        '11111111-1111-4111-8111-000000270001', null, true),
       ('22222222-2222-4222-8222-000000270006', 'zzz-test-270-Masse', null,
        '11111111-1111-4111-8111-000000270001', null, true),
       ('22222222-2222-4222-8222-000000270007', 'zzz-test-270-Idempotenz', null,
        '11111111-1111-4111-8111-000000270001', null, true);

-- Preis fuer den Verkauf, gueltig seit drei Tagen (mit der Vorgabe now() laege
-- er nicht vor dem Verkaufszeitpunkt).
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ('44444444-4444-4444-8444-000000000001',
        '22222222-2222-4222-8222-000000270001', 350, now() - interval '3 days');

-- Startbestaende ueber EINEN vorbereitenden Zaehlvorgang (Form wie 150),
-- nicht ueber die zu pruefende Funktion.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-000000270001',
        (select id from profil where name = 'anna'),
        'zzz-test-270 Startbestaende fuer den Testaufbau');

insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select m.artikel_id, m.menge, 'korrektur', '55555555-5555-4555-8555-000000270001',
       (select id from profil where name = 'anna')
  from (values ('22222222-2222-4222-8222-000000270001'::uuid, 24),
               ('22222222-2222-4222-8222-000000270002'::uuid, 30),
               ('22222222-2222-4222-8222-000000270003'::uuid,  1),
               ('22222222-2222-4222-8222-000000270004'::uuid,  5),
               ('22222222-2222-4222-8222-000000270007'::uuid, 10)) as m(artikel_id, menge);

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bruch_eintragen',
  array['uuid', 'uuid', 'integer', 'text'],
  'public.bruch_eintragen existiert mit der geplanten Signatur');

insert into tap (zeile) select has_function('public', 'bruch_liste',
  array['integer'],
  'public.bruch_liste existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'bruch_eintragen',
  array['uuid', 'uuid', 'integer', 'text'],
  'bruch_eintragen ist security definer -- authenticated hat kein insert auf bestand_bewegung');

insert into tap (zeile) select is_definer('public', 'bruch_liste',
  array['integer'],
  'bruch_liste ist security definer -- die Policy oeffnet Bewegungen erst ab Verwalter');

insert into tap (zeile) select ok(
  (select bool_and(p.proconfig @> array['search_path=""']) from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('bruch_eintragen', 'bruch_liste')
   having count(*) = 2),
  'beide setzen search_path = '''' -- bei security definer ist das nicht optional');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bruch_eintragen'), 'v',
  'bruch_eintragen ist volatile');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bruch_liste'), 's',
  'bruch_liste ist stable');

insert into tap (zeile) select function_privs_are('public', 'bruch_eintragen',
  array['uuid', 'uuid', 'integer', 'text'], 'anon', array[]::text[],
  'anon darf bruch_eintragen nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bruch_eintragen',
  array['uuid', 'uuid', 'integer', 'text'], 'authenticated', array['EXECUTE'],
  'authenticated darf bruch_eintragen aufrufen -- jede Rolle (E1)');

insert into tap (zeile) select function_privs_are('public', 'bruch_liste',
  array['integer'], 'anon', array[]::text[],
  'anon darf bruch_liste nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bruch_liste',
  array['integer'], 'authenticated', array['EXECUTE'],
  'authenticated darf bruch_liste aufrufen');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.bestand_bewegung', 'INSERT'),
  'authenticated hat weiterhin kein insert auf bestand_bewegung');

-- ---------------------------------------------------------------------------
-- Die Pruefungen, jede mit ihrem Satz. Als Login-Rolle mit Annas Anspruechen
-- (siehe Kopf).
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen(null, '22222222-2222-4222-8222-000000270005', 1, 'Kasten gekippt')$$,
  'SK121', 'Der Bruch hat keine Kennung. Bitte den Vorgang wiederholen.',
  'ohne Kennung gibt es SK121 -- die Idempotenz haengt an ihr (N-04)');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270020', null, 1, 'Kasten gekippt')$$,
  'SK122', 'Bitte ein Getränk wählen.',
  'ohne Getraenk gibt es SK122');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270021',
      '22222222-2222-4222-8222-0000002700ff', 1, 'Kasten gekippt')$$,
  'SK122', 'Dieses Getränk gibt es nicht mehr. Bitte die Seite neu laden.',
  'ein unbekanntes Getraenk gibt SK122 mit dem zweiten Satz');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270022',
      '22222222-2222-4222-8222-000000270005', null, 'Kasten gekippt')$$,
  'SK123', 'Bitte angeben, wie viele Stück kaputt sind.',
  'ohne Stueckzahl gibt es SK123');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270023',
      '22222222-2222-4222-8222-000000270005', 0, 'Kasten gekippt')$$,
  'SK123', 'Die Stückzahl muss größer als null sein.',
  'Stueckzahl 0 gibt SK123 mit dem zweiten Satz');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270024',
      '22222222-2222-4222-8222-000000270005', -1, 'Kasten gekippt')$$,
  'SK123', 'Die Stückzahl muss größer als null sein.',
  'Stueckzahl -1 ebenso -- ein Bruch erhoeht den Bestand nie');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270025',
      '22222222-2222-4222-8222-000000270005', 1000, 'Kasten gekippt')$$,
  'SK123', 'Die Stückzahl ist unplausibel hoch. Bitte höchstens 999 Stück eintragen.',
  'Stueckzahl 1000 gibt SK123 mit dem dritten Satz');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270026',
      '22222222-2222-4222-8222-000000270005', 1, null)$$,
  'SK124', 'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.',
  'ohne Grund gibt es SK124');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270027',
      '22222222-2222-4222-8222-000000270005', 1, '  ')$$,
  'SK124', 'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.',
  'ein Grund nur aus Leerzeichen ebenso (Review Focus 4)');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270028',
      '22222222-2222-4222-8222-000000270005', 1, 'ab')$$,
  'SK124', 'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.',
  'zwei Zeichen sind kein Grund');

insert into tap (zeile) select throws_ok(
  format($$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270029',
      '22222222-2222-4222-8222-000000270005', 1, %L)$$, repeat('x', 501)),
  'SK125', 'Der Grund ist zu lang. Bitte höchstens 500 Zeichen angeben.',
  'ein Grund mit 501 Zeichen gibt SK125 statt eines englischen 23514');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where id::text like 'cccccccc-cccc-4ccc-8ccc-0000002700%'), 0::bigint,
  'keine der abgelehnten Pruefungen hat eine Bewegung hinterlassen');

-- ---------------------------------------------------------------------------
-- Anna als Tresenkraft (benutzer): ihr Rollenbruch, der Verkauf, das Delta,
-- die Idempotenz, unter null, inaktiv und die Grenzfaelle.
-- ---------------------------------------------------------------------------

do $anna$
declare v_antwort jsonb;
begin
  set local role authenticated;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270001',
      '22222222-2222-4222-8222-000000270002', 2, '  Kasten gekippt  ');
    insert into ergebnis values ('benutzer', v_antwort);
  exception when others then
    insert into befund values ('benutzer', sqlstate || ' ' || sqlerrm);
  end;

  -- Der Verkauf zwischen "Dialog zeigt 24" und "Bruch buchen".
  begin
    v_antwort := public.kassieren('88888888-8888-4888-8888-000000270001',
      '[{"artikel_id":"22222222-2222-4222-8222-000000270001","menge":5}]'::jsonb, now());
    insert into ergebnis values ('verkauf', v_antwort);
  exception when others then
    insert into befund values ('verkauf', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270010',
      '22222222-2222-4222-8222-000000270001', 2, 'Flaschen beim Aufbau zerbrochen');
    insert into ergebnis values ('delta', v_antwort);
  exception when others then
    insert into befund values ('delta', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270011',
      '22222222-2222-4222-8222-000000270007', 3, 'Doppeltippen am Tresen');
    insert into ergebnis values ('idem_erst', v_antwort);
  exception when others then
    insert into befund values ('idem_erst', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270011',
      '22222222-2222-4222-8222-000000270007', 3, 'Doppeltippen am Tresen');
    insert into ergebnis values ('idem_wieder', v_antwort);
  exception when others then
    insert into befund values ('idem_wieder', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270014',
      '22222222-2222-4222-8222-000000270003', 3, 'Mehr kaputt als gebucht');
    insert into ergebnis values ('unter_null', v_antwort);
  exception when others then
    insert into befund values ('unter_null', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270015',
      '22222222-2222-4222-8222-000000270004', 1, 'Restbestand im Lager zerbrochen');
    insert into ergebnis values ('inaktiv', v_antwort);
  exception when others then
    insert into befund values ('inaktiv', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270016',
      '22222222-2222-4222-8222-000000270005', 999, 'Palette umgefallen');
    insert into ergebnis values ('stueck_999', v_antwort);
  exception when others then
    insert into befund values ('stueck_999', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270017',
      '22222222-2222-4222-8222-000000270005', 1, '  abc  ');
    insert into ergebnis values ('grund_rand', v_antwort);
  exception when others then
    insert into befund values ('grund_rand', sqlstate || ' ' || sqlerrm);
  end;

  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270018',
      '22222222-2222-4222-8222-000000270005', 1, '  ' || repeat('y', 500) || '  ');
    insert into ergebnis values ('grund_500', v_antwort);
  exception when others then
    insert into befund values ('grund_500', sqlstate || ' ' || sqlerrm);
  end;

  -- Kein Weg am Guard vorbei: der direkte insert.
  begin
    insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
    values ('22222222-2222-4222-8222-000000270005', -1, 'schwund',
            private.aktuelles_profil_id(), 'Heimlich am Guard vorbei');
    insert into befund values ('direkt', 'kein Fehler');
  exception when others then
    insert into befund values ('direkt', sqlstate);
  end;

  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer'), null,
  'die Tresenkraft (benutzer) bucht ohne Fehler -- jede Rolle darf (E1)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verkauf'), null,
  'der Verkauf von 5 Stueck geht durch');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt'), '42501',
  'ein direkter insert in bestand_bewegung als benutzer gibt 42501');

-- Delta (Review Focus 1)
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270001'), 17,
  'Bestand 24, Verkauf 5, Bruch 2: Bestand 17, nicht 22 -- Bruch zieht ab, er setzt nie neu');

insert into tap (zeile) select is(
  (select (wert ->> 'bestand_danach')::integer from ergebnis where schluessel = 'delta'), 17,
  'und die Antwort meldet bestand_danach = 17');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'delta'), 'false',
  'ein neuer Bruch meldet bereits_gebucht = false');

insert into tap (zeile) select is(
  (select wert ->> 'bewegung_id' from ergebnis where schluessel = 'delta'),
  'cccccccc-cccc-4ccc-8ccc-000000270010',
  'die Antwort nennt die Kennung der Bewegung');

-- Idempotenz (Review Focus 2)
insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270011'),
  1::bigint,
  'derselbe Aufruf zweimal legt genau eine Bewegung an');

insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270007'), 7,
  'und zieht genau einmal ab: 10 - 3 = 7');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'idem_wieder'), 'true',
  'der zweite Aufruf meldet bereits_gebucht = true');

insert into tap (zeile) select is(
  (select wert -> 'bestand_danach' from ergebnis where schluessel = 'idem_wieder'), 'null'::jsonb,
  'und behauptet keinen Bestand (bestand_danach ist null)');

insert into tap (zeile) select is(
  (select wert ->> 'bewegung_id' from ergebnis where schluessel = 'idem_wieder'),
  'cccccccc-cccc-4ccc-8ccc-000000270011',
  'aber nennt die Kennung');

insert into tap (zeile) select throws_ok(
  $$select public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270011',
      '22222222-2222-4222-8222-000000270005', 3, 'Doppeltippen am Tresen')$$,
  'SK121', 'Diese Kennung gehört schon zu einer anderen Buchung. Bitte den Vorgang wiederholen.',
  'dieselbe Kennung fuer ein anderes Getraenk gibt SK121 mit dem zweiten Satz');

insert into tap (zeile) select throws_ok(
  format($$select public.bruch_eintragen(%L, '22222222-2222-4222-8222-000000270001', 1, 'Kennung geraten')$$,
         (select bb.id from public.bestand_bewegung bb
           where bb.bon_id = '88888888-8888-4888-8888-000000270001')),
  'SK121', 'Diese Kennung gehört schon zu einer anderen Buchung. Bitte den Vorgang wiederholen.',
  'die Kennung einer Verkaufsbewegung desselben Getraenks gibt SK121 -- eine fremde Bewegung ist kein "schon gebucht"');

insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270001'), 17,
  'und keiner der beiden Versuche hat den Bestand bewegt');

-- Unter null (Review Focus 3)
insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270003'), -2,
  'Bestand 1, Bruch 3: Bestand -2, kein Veto (F-18, F-35)');

insert into tap (zeile) select is(
  (select (wert ->> 'bestand_danach')::integer from ergebnis where schluessel = 'unter_null'), -2,
  'und die Antwort meldet -2');

-- Inaktiv
insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'inaktiv'), 'false',
  'ein deaktiviertes Getraenk nimmt Bruch an -- im Lager kann noch Ware liegen');

insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270004'), 4,
  'und sein Bestand sinkt von 5 auf 4');

-- Grenzfaelle (Review Focus 4)
insert into tap (zeile) select is(
  (select menge from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270016'), -999,
  'Stueckzahl 999 geht durch');

insert into tap (zeile) select is(
  (select kommentar from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270017'), 'abc',
  'der Grund "  abc  " wird als "abc" gespeichert');

insert into tap (zeile) select is(
  (select kommentar from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270018'),
  repeat('y', 500),
  '500 Zeichen mit zwei Leerzeichen Rand passen und werden getrimmt gespeichert');

-- ---------------------------------------------------------------------------
-- Anna als Verwalterin, danach zurueck zur Tresenkraft.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter' where id = (select id from profil where name = 'anna');

do $verwalter$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270002',
      '22222222-2222-4222-8222-000000270002', 1, 'Beim Einraeumen fallen gelassen');
    insert into ergebnis values ('verwalter', v_antwort);
  exception when others then
    insert into befund values ('verwalter', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$verwalter$;

update public.nutzer_profil set rolle = 'benutzer' where id = (select id from profil where name = 'anna');

-- ---------------------------------------------------------------------------
-- Bernd als Admin: der fremde Eintrag, und die Berichte.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin', aktiv = true where id = (select id from profil where name = 'bernd');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $admin$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270003',
      '22222222-2222-4222-8222-000000270002', 4, 'Kiste vom Wagen gerutscht');
    insert into ergebnis values ('admin', v_antwort);
  exception when others then
    insert into befund values ('admin', sqlstate || ' ' || sqlerrm);
  end;

  begin
    insert into kontrolle
    select k.artikel_id, k.abweichung from public.v_bestand_kontrolle k
     where k.artikel_id::text like '22222222-2222-4222-8222-0000002700%';
  exception when others then
    insert into befund values ('kontrolle', sqlstate || ' ' || sqlerrm);
  end;

  begin
    insert into auswertung
    select z.artikel_id, z.menge, z.umsatz_cent
      from public.auswertung_artikel_je_artikel(
             (select zeit from anker where name = 'tag_von'),
             (select zeit from anker where name = 'tag_bis')) z
     where z.artikel_id::text like '22222222-2222-4222-8222-0000002700%';
  exception when others then
    insert into befund values ('auswertung', sqlstate || ' ' || sqlerrm);
  end;

  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000270005');
    insert into befund values ('loeschen', 'kein Fehler');
  exception when others then
    insert into befund values ('loeschen', sqlstate);
  end;
  reset role;
end
$admin$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verwalter'), null,
  'die Verwalterin bucht ohne Fehler');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'admin'), null,
  'der Admin bucht ohne Fehler');

-- Jede Rolle bucht: je eine Zeile in der erwarteten Form.
insert into tap (zeile) select results_eq(
  $$select bb.id, bb.typ::text, bb.menge, bb.nutzer_id, bb.kommentar,
           bb.bon_id is null and bb.wareneingang_id is null
             and bb.inventur_id is null and bb.bestandskorrektur_id is null
      from public.bestand_bewegung bb
     where bb.id in ('cccccccc-cccc-4ccc-8ccc-000000270001',
                     'cccccccc-cccc-4ccc-8ccc-000000270002',
                     'cccccccc-cccc-4ccc-8ccc-000000270003')
     order by bb.id$$,
  format($$values ('cccccccc-cccc-4ccc-8ccc-000000270001'::uuid, 'schwund', -2, %L::uuid, 'Kasten gekippt', true),
                  ('cccccccc-cccc-4ccc-8ccc-000000270002'::uuid, 'schwund', -1, %L::uuid, 'Beim Einraeumen fallen gelassen', true),
                  ('cccccccc-cccc-4ccc-8ccc-000000270003'::uuid, 'schwund', -4, %L::uuid, 'Kiste vom Wagen gerutscht', true)$$,
         (select id from profil where name = 'anna'),
         (select id from profil where name = 'anna'),
         (select id from profil where name = 'bernd')),
  'benutzer, verwalter und admin buchen je eine Schwund-Zeile: menge = -stueck, eigenes Profil, getrimmter Grund, kein Beleg');

insert into tap (zeile) select is(
  (select menge from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000270002'), 23,
  'der Rollen-Bestand sinkt um 2 + 1 + 4: 30 auf 23');

-- Berichte (Review Focus 5)
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kontrolle'), null,
  'v_bestand_kontrolle ist fuer den Admin lesbar');

insert into tap (zeile) select is(
  (select count(*) from kontrolle where artikel_id in (
     '22222222-2222-4222-8222-000000270001', '22222222-2222-4222-8222-000000270002',
     '22222222-2222-4222-8222-000000270003', '22222222-2222-4222-8222-000000270004',
     '22222222-2222-4222-8222-000000270005', '22222222-2222-4222-8222-000000270007')),
  6::bigint,
  'und zeigt alle Getraenke mit Bruch');

insert into tap (zeile) select is(
  (select count(*) from kontrolle where abweichung <> 0), 0::bigint,
  'v_bestand_kontrolle zeigt nach Bruch keine Abweichung -- der Zaehler stimmt mit der Summe der Bewegungen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'auswertung'), null,
  'die Auswertung des Tages ist fuer den Admin lesbar');

insert into tap (zeile) select is(
  (select menge from auswertung where artikel_id = '22222222-2222-4222-8222-000000270001'), 5::bigint,
  'die Absatzauswertung des Tages zaehlt 5 verkaufte Stueck, nicht 7 -- Bruch ist kein Verkauf');

insert into tap (zeile) select is(
  (select umsatz_cent from auswertung where artikel_id = '22222222-2222-4222-8222-000000270001'), 1750::bigint,
  'und der Umsatz ist 5 x 350 = 1750 Cent');

insert into tap (zeile) select is(
  (select count(*) from auswertung where artikel_id <> '22222222-2222-4222-8222-000000270001'), 0::bigint,
  'ein Getraenk mit nur Bruch erscheint in der Auswertung gar nicht');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'loeschen'), 'SK072',
  'ein Getraenk mit Bruch ist nicht mehr loeschbar (SK072) -- der Bruch ist eine Buchung');

-- ---------------------------------------------------------------------------
-- bruch_liste als Tresenkraft. Vorher die Masse fuer die Grenze: 205
-- Schwund-Zeilen, einen Tag alt, direkt als Login-Rolle.
-- ---------------------------------------------------------------------------

insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar, erstellt_am)
select '22222222-2222-4222-8222-000000270006', -1, 'schwund',
       (select id from profil where name = 'anna'),
       'zzz-test-270 Masse ' || g, now() - interval '1 day' - g * interval '1 second'
  from generate_series(1, 205) g;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $liste$
begin
  set local role authenticated;
  begin
    insert into liste
    select 'k200', l.pos, l.id, l.artikel_id, l.artikel_name, l.stueck, l.grund,
           l.eingetragen_von, l.eingetragen_am
      from public.bruch_liste(200) with ordinality
           as l(id, artikel_id, artikel_name, stueck, grund, eingetragen_von, eingetragen_am, pos);
    insert into liste (aufruf, pos, id)
    select 'k1', l.pos, l.id from public.bruch_liste(1) with ordinality as l(id, a, b, c, d, e, f, pos);
    insert into liste (aufruf, pos, id)
    select 'k0', l.pos, l.id from public.bruch_liste(0) with ordinality as l(id, a, b, c, d, e, f, pos);
    insert into liste (aufruf, pos, id)
    select 'k500', l.pos, l.id from public.bruch_liste(500) with ordinality as l(id, a, b, c, d, e, f, pos);
    insert into liste (aufruf, pos, id)
    select 'vorgabe', l.pos, l.id from public.bruch_liste() with ordinality as l(id, a, b, c, d, e, f, pos);
    insert into liste (aufruf, pos, id)
    select 'null', l.pos, l.id from public.bruch_liste(null) with ordinality as l(id, a, b, c, d, e, f, pos);
  exception when others then
    insert into befund values ('liste', sqlstate || ' ' || sqlerrm);
  end;
  reset role;
end
$liste$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'liste'), null,
  'die Tresenkraft darf die Liste lesen -- jede Rolle');

-- Neueste zuerst, in Buchungsfolge dieser Datei: 03 (Bernd), 02, 18, 17, 16,
-- 15, 14, 11, 10, 01. Bruch stempelt mit clock_timestamp(), also nach allem,
-- was vor dieser Transaktion committet wurde.
insert into tap (zeile) select results_eq(
  $$select id from liste where aufruf = 'k200' and pos <= 10 order by pos$$,
  $$values ('cccccccc-cccc-4ccc-8ccc-000000270003'::uuid), ('cccccccc-cccc-4ccc-8ccc-000000270002'::uuid),
           ('cccccccc-cccc-4ccc-8ccc-000000270018'::uuid), ('cccccccc-cccc-4ccc-8ccc-000000270017'::uuid),
           ('cccccccc-cccc-4ccc-8ccc-000000270016'::uuid), ('cccccccc-cccc-4ccc-8ccc-000000270015'::uuid),
           ('cccccccc-cccc-4ccc-8ccc-000000270014'::uuid), ('cccccccc-cccc-4ccc-8ccc-000000270011'::uuid),
           ('cccccccc-cccc-4ccc-8ccc-000000270010'::uuid), ('cccccccc-cccc-4ccc-8ccc-000000270001'::uuid)$$,
  'die Liste steht neueste zuerst und enthaelt jeden Bruch dieser Datei genau einmal');

insert into tap (zeile) select is(
  (select eingetragen_von from liste
    where aufruf = 'k200' and id = 'cccccccc-cccc-4ccc-8ccc-000000270003'),
  (select anzeigename from profil where name = 'bernd'),
  'die Tresenkraft sieht den Bruch eines anderen Kontos mit dessen Anzeigenamen');

insert into tap (zeile) select is(
  (select eingetragen_von from liste
    where aufruf = 'k200' and id = 'cccccccc-cccc-4ccc-8ccc-000000270001'),
  (select anzeigename from profil where name = 'anna'),
  'und ihren eigenen mit ihrem');

insert into tap (zeile) select results_eq(
  $$select artikel_id, artikel_name, stueck, grund from liste
     where aufruf = 'k200' and id = 'cccccccc-cccc-4ccc-8ccc-000000270010'$$,
  $$values ('22222222-2222-4222-8222-000000270001'::uuid, 'zzz-test-270-Pils 0,5 l',
            2, 'Flaschen beim Aufbau zerbrochen')$$,
  'eine Zeile traegt Getraenk mit Groesse, Stueck positiv und den Grund');

insert into tap (zeile) select is(
  (select artikel_name from liste
    where aufruf = 'k200' and id = 'cccccccc-cccc-4ccc-8ccc-000000270001'),
  'zzz-test-270-Rollen',
  'ohne Groesse steht der Name ohne Leerzeichen am Ende');

insert into tap (zeile) select ok(
  (select eingetragen_am = bb.erstellt_am from liste l
     join public.bestand_bewegung bb on bb.id = l.id
    where l.aufruf = 'k200' and l.id = 'cccccccc-cccc-4ccc-8ccc-000000270010'),
  'eingetragen_am ist der Buchungszeitpunkt der Bewegung');

insert into tap (zeile) select is(
  (select count(*) from liste l join public.bestand_bewegung bb on bb.id = l.id
    where l.aufruf = 'k200' and bb.typ <> 'schwund'), 0::bigint,
  'die Liste enthaelt keine Verkaufs- oder Korrekturzeilen');

-- Verkauf und Korrektur dieser Datei stehen mit now() und damit vor jeder
-- Masse-Zeile; fehlte der Filter, staenden sie in den ersten 200.
insert into tap (zeile) select is(
  (select count(*) from liste l
    where l.aufruf = 'k200'
      and l.id in (select bb.id from public.bestand_bewegung bb
                    where bb.bon_id = '88888888-8888-4888-8888-000000270001'
                       or bb.bestandskorrektur_id = '55555555-5555-4555-8555-000000270001')),
  0::bigint,
  'insbesondere weder der Verkauf noch die Startkorrektur dieser Datei');

insert into tap (zeile) select is(
  (select count(*) from liste where aufruf = 'k200'), 200::bigint,
  'p_grenze = 200 liefert 200 Zeilen');

insert into tap (zeile) select results_eq(
  $$select id from liste where aufruf = 'k1'$$,
  $$values ('cccccccc-cccc-4ccc-8ccc-000000270003'::uuid)$$,
  'p_grenze = 1 liefert genau die neueste Zeile');

insert into tap (zeile) select is(
  (select count(*) from liste where aufruf = 'k0'), 1::bigint,
  'p_grenze = 0 wird auf 1 geklemmt');

insert into tap (zeile) select is(
  (select count(*) from liste where aufruf = 'k500'), 200::bigint,
  'p_grenze = 500 wird auf 200 geklemmt');

insert into tap (zeile) select is(
  (select count(*) from liste where aufruf = 'vorgabe'), 50::bigint,
  'ohne p_grenze gilt die Vorgabe 50');

insert into tap (zeile) select is(
  (select count(*) from liste where aufruf = 'null'), 50::bigint,
  'p_grenze = null faellt auf die Vorgabe 50 zurueck statt unbegrenzt zu liefern');

-- ---------------------------------------------------------------------------
-- Unveraenderlichkeit: auch ein Bruch ist eine Buchung.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  $$update public.bestand_bewegung set kommentar = 'umgeschrieben'
     where id = 'cccccccc-cccc-4ccc-8ccc-000000270001'$$,
  'SK090', null,
  'ein Bruch laesst sich nicht aendern (SK090)');

insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270001'$$,
  'SK090', null,
  'und nicht loeschen (SK090)');

-- ---------------------------------------------------------------------------
-- Bernd wird wieder gesperrt und traegt den SK001-Fall bei beiden Funktionen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set aktiv = false where id = (select id from profil where name = 'bernd');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bruch_eintragen('cccccccc-cccc-4ccc-8ccc-000000270030',
      '22222222-2222-4222-8222-000000270005', 1, 'Gesperrt und trotzdem');
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bernd_eintragen', code);

  begin
    perform * from public.bruch_liste(10);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('bernd_liste', code);
  reset role;
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_eintragen'), 'SK001',
  'ein gesperrtes Konto bekommt bei bruch_eintragen SK001');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_liste'), 'SK001',
  'und bei bruch_liste ebenso');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung where id = 'cccccccc-cccc-4ccc-8ccc-000000270030'),
  0::bigint,
  'und hat nichts gebucht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
