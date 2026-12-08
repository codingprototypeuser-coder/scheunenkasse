-- ---------------------------------------------------------------------------
-- Die Pauschale fuer eine Feier (Spezifikation 3.52,
-- 20261201130000_bargeld_typ_pauschale.sql und 20261201130100_pauschale.sql).
--
-- EIN VIERTER WERT IM AUFZAEHLUNGSTYP, mit Absicht. Die Pauschale ist Geld, das
-- in die Kasse kommt; private.abschluss_soll zaehlt alles ausser entnahme ins
-- Plus, und genau das ist hier gewollt (050 hielt bis 3.52 das Gegenteil fest).
--
-- feier_am IST NUR EINE ANGABE. Gesetzt nur und immer bei typ = 'pauschale'
-- (bargeld_bewegung_feier_nur_pauschale, in beiden Richtungen), frei in
-- Vergangenheit und Zukunft, ohne SK057, ohne nachtraeglich, ohne warnung.
-- Soll, Abrechnung, Wochenuebersicht und Monatsbericht zaehlen nach
-- gebucht_am. Diese Datei misst das an Fixturen, deren feier_am ausserhalb
-- des Fensters liegt, in dem sie gebucht sind (Review Focus 1).
--
-- ALTES BUNDLE (Review Focus 5): ein Aufruf mit sieben benannten Argumenten
-- trifft die 8er-Fassung; die 7er ist gedroppt, nicht ueberladen (PGRST203).
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- wie in 180 und 390.
--
-- DIE KASSENTABELLEN WERDEN GELEERT wie in 193: Trigger aus, alle
-- Abrechnungen, Zaehlungen, Korrekturen und Eroeffnungen weg, die Eroeffnung
-- auf now() - 1 Mikrosekunde. Sonst hinge bargeld_periode an dem, was eine
-- Handabnahme in dev hinterlassen hat. Der rollback stellt alles wieder her.
--
-- FESTE ZEITPUNKTE IM FEBRUAR BIS APRIL 2025, vor dem Projektbeginn
-- (01.09.2026): Dort liegt keine echte Zeile (Gedaechtnis
-- pgtap-determinismus). Die Monate 2025-03 und 2025-04 werden vor dem
-- Monatsbericht geleert wie in 310; 232 benutzt 2025-03 in seiner eigenen
-- Transaktion.
--
-- DIE KENNUNGEN:
--
--   dddddddd-dddd-4ddd-8ddd-0000000004..   ueber bargeld_buchen (als anna)
--     01 Pauschale ohne p_feier_am          02 Pauschale, Feier in 30 Tagen
--     03 Pauschale, Feier vor 400 Tagen     04 Einlage mit p_feier_am (SK089)
--     05 ohne Art (SK089)                   06 Pauschale mit Zweck (SK127)
--     07 Pauschale an den Tresor (SK089)    08 Pauschale mit Tresorzeitpunkt (SK089)
--     09 Pauschale ohne Kommentar (SK088)   10 altes Bundle, Einlage, sieben benannte Argumente
--   dddddddd-dddd-4ddd-8ddd-0000000004a.   als Eigentuemer eingefuegt
--     a1 Pauschale 50,00, gebucht Mo 10.02.2025 19:00, Feier Do 20.02.2025 18:00
--     a2 Pauschale 70,00, gebucht Do 20.03.2025 19:00, Feier Sa 05.04.2025 18:00
--     a3 Einlage 12,00, gebucht Di 18.03.2025 18:00
--   99999999-9999-4999-8999-000000000400   Abrechnung 01.02. bis 15.02.2025
--   aaaaaaaa-aaaa-4aaa-8aaa-000000000400   Eroeffnung now() - 1 Mikrosekunde
--   aaaaaaaa-aaaa-4aaa-8aaa-00000000040{1,2}  Monatsabrechnung 2025-03, 2025-04
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, anzeigename text);
insert into profil
select 'anna', np.id, np.anzeigename from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, code text, satz text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Form: Signatur, Rechte, Spalte, Bedingung
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'public.bargeld_buchen existiert mit acht Parametern (seit 3.52 p_feier_am)');

-- GELOESCHT, NICHT UEBERLADEN. Zwei Fassungen mit denselben sieben benannten
-- Argumenten machten den Aufruf eines alten Bundles mehrdeutig (PGRST203 bzw.
-- 42725), und db:abgleich saehe die Waise nicht.
insert into tap (zeile) select hasnt_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck'],
  'und die Sieben-Parameter-Fassung ist fort: kein zweiter Kandidat');

insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'), 1::bigint,
  'es gibt genau eine Fassung von bargeld_buchen');

insert into tap (zeile) select is_definer('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'sie laeuft als security definer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'anon', array[]::text[],
  'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

insert into tap (zeile) select ok(
  (select pg_catalog.obj_description(p.oid, 'pg_proc') like '%feier_am%'
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bargeld_buchen'),
  'der Funktionskommentar ist neu gesetzt und nennt feier_am');

insert into tap (zeile) select col_type_is('public', 'bargeld_bewegung', 'feier_am',
  'timestamp with time zone',
  'bargeld_bewegung.feier_am ist ein Zeitstempel mit Zeitzone (Datum und Uhrzeit)');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.bargeld_bewegung', 'feier_am', 'SELECT'),
  'authenticated darf feier_am lesen: die Rechte sind spaltenweise vergeben');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.bargeld_bewegung', 'feier_am', 'INSERT'),
  'aber nicht schreiben: Buchungstabellen bekommen nie Schreibrechte fuer authenticated');

insert into tap (zeile) select is(
  (select convalidated from pg_constraint
    where conname = 'bargeld_bewegung_feier_nur_pauschale'
      and conrelid = 'public.bargeld_bewegung'::regclass),
  true,
  'bargeld_bewegung_feier_nur_pauschale existiert und ist validiert');

-- ---------------------------------------------------------------------------
-- 2. Die Tabelle direkt (als Eigentuemer). Mit gueltigem Kommentar und ohne
--    Zweck, damit nur die neue Bedingung greifen kann; geprueft wird ihr Name.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
           values (gen_random_uuid(), 'pauschale', 500, %L, 'Feier ohne Datum')$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_feier_nur_pauschale"',
  'eine Pauschale ohne feier_am scheitert in der Tabelle an bargeld_bewegung_feier_nur_pauschale');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, feier_am)
           values (gen_random_uuid(), 'einlage', 500, %L, 'Wechselgeld', now())$$,
         (select id from profil where name = 'anna')),
  '23514',
  'new row for relation "bargeld_bewegung" violates check constraint "bargeld_bewegung_feier_nur_pauschale"',
  'eine Einlage mit feier_am scheitert ebenso: die Bedingung gilt in beiden Richtungen');

-- ---------------------------------------------------------------------------
-- 3. Die Kassentabellen leeren, Eroeffnung jetzt, eine Abrechnung im Februar
--    2025 und die festen Fixturen.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, abgeschlossen_am,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
   anlass_art, anlass_notiz)
values
  ('99999999-9999-4999-8999-000000000400', (select id from profil where name = 'anna'),
   '2025-02-01 00:00+01', '2025-02-15 00:00+01', '2025-02-15 00:00+01',
   5000, 5000, 0, 0, 5000, 'betrieb', null);

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000400',
        (select id from profil where name = 'anna'), now() - interval '1 microsecond', 5000);

insert into public.bargeld_bewegung
  (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, feier_am)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000004a1', 'pauschale', 5000,
   (select id from profil where name = 'anna'), 'Geburtstag im Februar',
   '2025-02-10 19:00+01', '2025-02-20 18:00+01'),
  ('dddddddd-dddd-4ddd-8ddd-0000000004a2', 'pauschale', 7000,
   (select id from profil where name = 'anna'), 'Scheunenfest im April',
   '2025-03-20 19:00+01', '2025-04-05 18:00+02'),
  ('dddddddd-dddd-4ddd-8ddd-0000000004a3', 'einlage', 1200,
   (select id from profil where name = 'anna'), 'Wechselgeld',
   '2025-03-18 18:00+01', null);

-- ---------------------------------------------------------------------------
-- 4. Buchen ueber bargeld_buchen, als anna
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna$
declare
  v_antwort jsonb;
begin
  set local role authenticated;

  -- Ohne p_feier_am: Die Funktion nimmt die Buchungszeit (Review Focus 2).
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000401'::uuid, 'pauschale', 5000, 'Geburtstag Jana', false, null);
    insert into ergebnis values ('ohne_datum', v_antwort);
  exception when others then insert into befund values ('ohne_datum', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000402'::uuid, 'pauschale', 3000, 'Im Voraus bezahlt', false, null,
      p_feier_am => now() + interval '30 days');
    insert into ergebnis values ('zukunft', v_antwort);
  exception when others then insert into befund values ('zukunft', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000403'::uuid, 'pauschale', 4000, 'Spaet nachgetragen', false, null,
      p_feier_am => now() - interval '400 days');
    insert into ergebnis values ('vergangenheit', v_antwort);
  exception when others then insert into befund values ('vergangenheit', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000404'::uuid, 'einlage', 1000, 'Wechselgeld', false, null,
      p_feier_am => now());
    insert into befund values ('einlage_mit_datum', 'kein Fehler', null);
  exception when others then insert into befund values ('einlage_mit_datum', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000405'::uuid, null, 1000, 'ohne Art', false, null);
    insert into befund values ('ohne_art', 'kein Fehler', null);
  exception when others then insert into befund values ('ohne_art', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000406'::uuid, 'pauschale', 1000, 'mit Zweck', false, null,
      p_zweck => 'feier');
    insert into befund values ('mit_zweck', 'kein Fehler', null);
  exception when others then insert into befund values ('mit_zweck', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000407'::uuid, 'pauschale', 1000, 'in den Tresor', true, null);
    insert into befund values ('tresor', 'kein Fehler', null);
  exception when others then insert into befund values ('tresor', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000408'::uuid, 'pauschale', 1000, 'mit Zeitpunkt', false,
      now() - interval '1 hour');
    insert into befund values ('tresorzeit', 'kein Fehler', null);
  exception when others then insert into befund values ('tresorzeit', sqlstate, sqlerrm);
  end;

  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000409'::uuid, 'pauschale', 1000, null, false, null);
    insert into befund values ('ohne_kommentar', 'kein Fehler', null);
  exception when others then insert into befund values ('ohne_kommentar', sqlstate, sqlerrm);
  end;

  -- Das alte Bundle: genau die sieben benannten Argumente, die es schickt.
  begin
    v_antwort := public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000000410'::uuid,
      p_typ           => 'einlage',
      p_betrag_cent   => 1000,
      p_kommentar     => 'abc',
      p_an_tresor     => false,
      p_uebergeben_am => null,
      p_zweck         => null);
    insert into ergebnis values ('altes_bundle', v_antwort);
  exception when others then insert into befund values ('altes_bundle', sqlstate, sqlerrm);
  end;

  -- Die Wiederholung einer gebuchten Pauschale: der Anker.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000000401'::uuid, 'pauschale', 5000, 'Geburtstag Jana', false, null);
    insert into ergebnis values ('wiederholt', v_antwort);
  exception when others then insert into befund values ('wiederholt', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.bargeld_periode();
    insert into ergebnis values ('periode', v_antwort);
  exception when others then insert into befund values ('periode', sqlstate, sqlerrm);
  end;

  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select count(*) from befund
    where schluessel in ('ohne_datum', 'zukunft', 'vergangenheit', 'altes_bundle', 'wiederholt', 'periode')),
  0::bigint,
  'die gueltigen Aufrufe liefen ohne Fehler durch');

-- Ohne p_feier_am
insert into tap (zeile) select ok(
  (select g.feier_am = g.gebucht_am and g.uebergeben_am is null and not g.nachtraeglich
     from public.bargeld_bewegung g where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000401'),
  'ohne p_feier_am gilt feier_am = gebucht_am, uebergeben_am bleibt null, nicht nachtraeglich');

insert into tap (zeile) select is(
  (select (e.wert ->> 'feier_am')::timestamptz from ergebnis e where e.schluessel = 'ohne_datum'),
  (select g.feier_am from public.bargeld_bewegung g where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000401'),
  'die Antwort traegt den gespeicherten feier_am');

insert into tap (zeile) select ok(
  (select (e.wert ? 'warnung') and jsonb_typeof(e.wert -> 'warnung') = 'null'
          and (e.wert ->> 'bereits_gebucht')::boolean = false
          and (e.wert ->> 'nachtraeglich')::boolean = false
          and jsonb_typeof(e.wert -> 'uebergeben_am') = 'null'
     from ergebnis e where e.schluessel = 'ohne_datum'),
  'und warnung null, bereits_gebucht false, nachtraeglich false, uebergeben_am null');

-- Zukunft und Vergangenheit
insert into tap (zeile) select is(
  (select g.feier_am from public.bargeld_bewegung g where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000402'),
  now() + interval '30 days',
  'eine Feier in 30 Tagen wird gebucht: im Voraus bezahlt ist erlaubt');

insert into tap (zeile) select ok(
  (select not g.nachtraeglich and g.uebergeben_am is null
          and jsonb_typeof(e.wert -> 'warnung') = 'null'
          and (e.wert ->> 'feier_am')::timestamptz = now() + interval '30 days'
     from public.bargeld_bewegung g, ergebnis e
    where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000402' and e.schluessel = 'zukunft'),
  'ohne SK057, ohne nachtraeglich und ohne warnung');

insert into tap (zeile) select is(
  (select g.feier_am from public.bargeld_bewegung g where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000403'),
  now() - interval '400 days',
  'eine Feier vor 400 Tagen wird ebenso gebucht: keine Frist nach hinten');

insert into tap (zeile) select ok(
  (select not g.nachtraeglich and g.uebergeben_am is null
          and jsonb_typeof(e.wert -> 'warnung') = 'null'
     from public.bargeld_bewegung g, ergebnis e
    where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000403' and e.schluessel = 'vergangenheit'),
  'auch sie ohne nachtraeglich und ohne warnung: feier_am ist nur eine Angabe');

-- Abweisungen
insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'einlage_mit_datum'),
  'SK089 Ein Datum der Feier gehört nur zu einer Pauschale für eine Feier.',
  'eine Einlage mit p_feier_am bekommt SK089 mit dem Satz zum Datum der Feier');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'ohne_art'),
  'SK089 Die Art des Geldeintrags fehlt. Bitte „Geld eingelegt“, „Geld entnommen“, „Trinkgeld“ oder „Pauschale für eine Feier“ wählen.',
  'ohne Art kommt SK089, und der Satz nennt alle vier Arten');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'mit_zweck'), 'SK127',
  'eine Pauschale mit Zweck bekommt SK127: ein Zweck gehoert nur zur Kassen-Entnahme');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'tresor'),
  'SK089 Nur entnommenes Geld kann in den Tresor gehen. Bitte „Geld entnommen“ wählen.',
  'eine Pauschale geht nicht in den Tresor (SK089)');

insert into tap (zeile) select is(
  (select code || ' ' || satz from befund where schluessel = 'tresorzeit'),
  'SK089 Ein Zeitpunkt für den Tresor gehört nur zu Geld, das in den Tresor geht.',
  'eine Pauschale mit Tresorzeitpunkt bekommt SK089: uebergeben_am bleibt bei ihr null');

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'ohne_kommentar'), 'SK088',
  'eine Pauschale ohne Kommentar bekommt SK088 wie jeder Geldeintrag');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id in ('dddddddd-dddd-4ddd-8ddd-000000000404', 'dddddddd-dddd-4ddd-8ddd-000000000405',
                 'dddddddd-dddd-4ddd-8ddd-000000000406', 'dddddddd-dddd-4ddd-8ddd-000000000407',
                 'dddddddd-dddd-4ddd-8ddd-000000000408', 'dddddddd-dddd-4ddd-8ddd-000000000409')),
  0::bigint,
  'und keiner der abgelehnten Versuche hat eine Zeile hinterlassen');

-- Altes Bundle
insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'altes_bundle'), 'false',
  'ein altes Bundle mit sieben benannten Argumenten trifft die 8er-Fassung und bucht');

insert into tap (zeile) select ok(
  (select g.feier_am is null from public.bargeld_bewegung g
    where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000410'),
  'seine Einlage traegt kein feier_am');

-- Wiederholung
insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'wiederholt'),
  jsonb_build_object('bewegung_id', 'dddddddd-dddd-4ddd-8ddd-000000000401',
                     'bereits_gebucht', true, 'uebergeben_am', null,
                     'nachtraeglich', null, 'feier_am', null, 'warnung', null),
  'die Wiederholung einer gebuchten Pauschale antwortet in der Form des Ankers, feier_am null');

-- ---------------------------------------------------------------------------
-- 5. Der Soll: nach gebucht_am, nicht nach feier_am (Review Focus 1)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.abschluss_soll('2025-02-10 00:00+01', '2025-02-11 00:00+01', 0),
  5000,
  'eine Pauschale zaehlt im Soll ins Plus, im Fenster ihres gebucht_am');

insert into tap (zeile) select is(
  private.abschluss_soll('2025-02-20 00:00+01', '2025-02-21 00:00+01', 0),
  0,
  'ein Fenster, das nur ihren feier_am enthaelt, zaehlt sie nicht');

-- ---------------------------------------------------------------------------
-- 6. Die Leser
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select (e ->> 'feier_am')::timestamptz
     from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'periode' and e ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000401'),
  (select g.feier_am from public.bargeld_bewegung g where g.id = 'dddddddd-dddd-4ddd-8ddd-000000000401'),
  'bargeld_periode liefert feier_am der Pauschale');

insert into tap (zeile) select ok(
  (select (e ? 'feier_am') and jsonb_typeof(e -> 'feier_am') = 'null'
     from ergebnis r, jsonb_array_elements(r.wert) e
    where r.schluessel = 'periode' and e ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000000410'),
  'und fuer eine Einlage feier_am als ausdrueckliches null');

insert into tap (zeile) select is(
  (select (e ->> 'feier_am')::timestamptz
     from jsonb_array_elements(private.abschluss_bargeld_liste('99999999-9999-4999-8999-000000000400')) e
    where e ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000004a1'),
  '2025-02-20 18:00+01'::timestamptz,
  'abschluss_bargeld_liste listet die Pauschale nach gebucht_am, mit feier_am ausserhalb des Zeitraums');

-- ---------------------------------------------------------------------------
-- 7. Wochenuebersicht und Monatsbericht, als Verwalterin
-- ---------------------------------------------------------------------------

alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss where monat in ('2025-03', '2025-04');

update public.nutzer_profil set rolle = 'verwalter'
 where id = (select id from profil where name = 'anna');

do $verwalter$
declare
  v_antwort jsonb;
begin
  set local role authenticated;

  begin
    insert into ergebnis values ('woche_buchung', public.wochenuebersicht('2025-03-17', '2025-03-23'));
  exception when others then insert into befund values ('woche_buchung', sqlstate, sqlerrm);
  end;

  begin
    insert into ergebnis values ('woche_danach', public.wochenuebersicht('2025-03-24', '2025-03-30'));
  exception when others then insert into befund values ('woche_danach', sqlstate, sqlerrm);
  end;

  begin
    insert into ergebnis values ('woche_feier', public.wochenuebersicht('2025-03-31', '2025-04-06'));
  exception when others then insert into befund values ('woche_feier', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.monatsabschluss_buchen('aaaaaaaa-aaaa-4aaa-8aaa-000000000401', '2025-03', null);
    insert into ergebnis values ('maerz', v_antwort);
  exception when others then insert into befund values ('maerz', sqlstate, sqlerrm);
  end;

  begin
    v_antwort := public.monatsabschluss_buchen('aaaaaaaa-aaaa-4aaa-8aaa-000000000402', '2025-04', null);
    insert into ergebnis values ('april', v_antwort);
  exception when others then insert into befund values ('april', sqlstate, sqlerrm);
  end;

  reset role;
end
$verwalter$;

insert into tap (zeile) select is(
  (select string_agg(schluessel || ': ' || code || ' ' || satz, '; ') from befund
    where schluessel in ('woche_buchung', 'woche_danach', 'woche_feier', 'maerz', 'april')),
  null,
  'Wochenuebersichten und Monatsberichte liefen ohne Fehler durch');

insert into tap (zeile) select is(
  (select (wert -> 'geld' ->> 'pauschale_cent')::integer from ergebnis where schluessel = 'woche_buchung'),
  7000,
  'die Woche, in der die Pauschale gebucht ist, zeigt pauschale_cent 7000');

insert into tap (zeile) select is(
  (select (wert -> 'geld' ->> 'einlage_cent')::integer from ergebnis where schluessel = 'woche_buchung'),
  1200,
  'und einlage_cent bleibt bei der echten Einlage: die Pauschale ist keine Einlage');

insert into tap (zeile) select is(
  (select (wert -> 'geld' ->> 'pauschale_cent')::integer from ergebnis where schluessel = 'woche_danach'),
  0,
  'die Folgewoche zeigt pauschale_cent 0, als Zahl und nicht als null');

insert into tap (zeile) select is(
  (select (wert -> 'geld' ->> 'pauschale_cent')::integer from ergebnis where schluessel = 'woche_feier'),
  0,
  'und die Woche der Feier ebenso: feier_am fenstert nicht');

-- Monatsbericht Maerz: gebucht am 20.03., Feier am 05.04.
insert into tap (zeile) select is(
  (select (wert ->> 'schema_version')::integer from ergebnis where schluessel = 'maerz'),
  5,
  'der Bericht traegt schema_version 5: seit 3.52 die Pauschalen, seit 3.80 Pfand, Leergut und Bezahlt (440)');

insert into tap (zeile) select is(
  (select (wert ->> 'pauschale_summe_cent')::integer from ergebnis where schluessel = 'maerz'),
  7000,
  'pauschale_summe_cent im Monat der Buchung ist 7000');

insert into tap (zeile) select is(
  (select jsonb_array_length(wert -> 'pauschalen') from ergebnis where schluessel = 'maerz'),
  1,
  'pauschalen hat genau einen Eintrag');

insert into tap (zeile) select is(
  (select array_agg(k order by k)
     from ergebnis r, jsonb_object_keys(r.wert -> 'pauschalen' -> 0) k
    where r.schluessel = 'maerz'),
  array['bargeld_bewegung_id', 'betrag_cent', 'feier_am', 'gebucht_am', 'kommentar', 'person'],
  'ein Eintrag hat genau die sechs Schluessel, bargeld_bewegung_id als Zeilenschluessel');

insert into tap (zeile) select ok(
  (select e ->> 'bargeld_bewegung_id' = 'dddddddd-dddd-4ddd-8ddd-0000000004a2'
          and (e ->> 'gebucht_am')::timestamptz = '2025-03-20 19:00+01'
          and (e ->> 'feier_am')::timestamptz = '2025-04-05 18:00+02'
          and (e ->> 'betrag_cent')::integer = 7000
          and e ->> 'person' = (select anzeigename from profil where name = 'anna')
          and e ->> 'kommentar' = 'Scheunenfest im April'
     from ergebnis r, jsonb_array_elements(r.wert -> 'pauschalen') e
    where r.schluessel = 'maerz'),
  'und traegt Kennung, Buchungszeit, Feierzeit, Betrag, Person und Kommentar');

insert into tap (zeile) select ok(
  (select (wert ->> 'umsatz_gesamt_cent')::integer = 0
          and (wert ->> 'uebergabe_zwischen_cent')::integer = 0
          and (wert ->> 'uebergabe_summe_cent')::integer = 0
          and wert -> 'zwischenuebergaben' = '[]'::jsonb
     from ergebnis where schluessel = 'maerz'),
  'sie steht weder im Umsatz noch in uebergabe_zwischen_cent, uebergabe_summe_cent oder zwischenuebergaben');

-- Monatsbericht April: der Monat der Feier
insert into tap (zeile) select ok(
  (select (wert ->> 'pauschale_summe_cent')::integer = 0
          and wert -> 'pauschalen' = '[]'::jsonb
     from ergebnis where schluessel = 'april'),
  'der Monat der Feier zeigt pauschale_summe_cent 0 und pauschalen []');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
