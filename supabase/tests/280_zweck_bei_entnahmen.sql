-- ---------------------------------------------------------------------------
-- Der Zweck bei Geld, das aus der Kasse entnommen wird (F-17, Spezifikation
-- 3.3, Entwurf 2026-11-24-zweck-bei-entnahmen).
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Siehe README.md.
--
-- WAS DIESE DATEI HAELT:
--   1. Typ, Spalte und Spaltenrecht: vier Werte in fester Reihenfolge,
--      nullbar, authenticated darf lesen und nicht schreiben.
--   2. Die drei Tabellenbedingungen direkt als postgres. Jede abgewiesene
--      Zeile verletzt GENAU EINE Bedingung, damit der zugesicherte Name nicht
--      davon abhaengt, in welcher Reihenfolge Postgres sie prueft. Seit 3.51
--      (bargeld_bewegung_kommentar_pflicht) tragen die Zeilen deshalb einen
--      Kommentar, wo sie an etwas anderem scheitern sollen. Ausgenommen ist
--      04 (sonstiges ohne Kommentar): Sie verletzt seither auch die neue
--      Bedingung, und Postgres meldet nach Namen sortiert zuerst
--      entnahme_begruendet.
--   3. Die alte Zeile (E6): Eine Check-Bedingung laesst sich nicht per
--      Trigger-Schalter umgehen. Der Vorzustand wird deshalb nachgestellt:
--      zweck_pflicht fallen lassen, eine Entnahme ohne Zweck mit Kommentar
--      einfuegen, die Bedingung wortgleich und `not valid` wieder anlegen. Das
--      ist genau der Zustand in prod nach der Migration. Die Definition wird
--      VOR dem drop festgehalten und danach verglichen; der rollback am Ende
--      raeumt ohnehin auf.
--   4. bargeld_buchen: jede Rolle, SK126, SK127, SK088 mit Satz, das alte
--      Bundle mit sechs benannten Argumenten, die Idempotenz, die Signatur,
--      und der Neuversuch ueber die Auslieferung hinweg (Anker, 6a).
--   5. Beide Leser liefern zweck, mit Wert und mit null.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal):
--
--   dddddddd-dddd-4ddd-8ddd-0000000028..
--     Direkt als postgres
--       01 Kassen-Entnahme ohne Zweck      02 Einlage mit Zweck
--       03 Tresor mit Zweck                04 sonstiges ohne Kommentar
--       05 feier ohne Kommentar (seit 3.51 abgewiesen)
--       06 sonstiges mit Kommentar (gueltig)
--       10 alte Entnahme, laufende Periode 11 alte Entnahme, alter Zeitraum
--       12 feier im alten Zeitraum
--     bargeld_buchen als Anna
--       20 feier (und Wiederholung)        21 sonstiges mit "Kerzen"
--       22 ohne Zweck                      23 Einlage mit Zweck
--       24 Trinkgeld mit Zweck             25 Tresor mit Zweck
--       26 sonstiges mit "ab"              27 sonstiges ohne Kommentar
--       28 ohne Zweck, Betrag 0            29 Tresor mit Zweck, Betrag null
--     altes Bundle (sechs benannte Argumente)
--       30 Kassen-Entnahme                 31 Einlage
--       32 Tresor                          36 Einlage ohne Kommentar (SK088)
--     Neuversuch ueber die Auslieferung (6a)
--       33 Kassen-Entnahme, frueher gebucht  34 Einlage, frueher gebucht
--       35 frische Kennung ohne Zweck
--     Rollen
--       40 Verwalterin                     41 Admin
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

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table meldung (schluessel text primary key, wert text);
grant insert, select on meldung to authenticated;

create temporary table messung (schluessel text primary key, wert bigint);

-- ---------------------------------------------------------------------------
-- 1. Typ, Spalte, Spaltenrecht
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_type('public', 'entnahme_zweck',
  'die Aufzaehlung entnahme_zweck existiert (E7: feste Liste in der Datenbank)');

insert into tap (zeile) select enum_has_labels('public', 'entnahme_zweck',
  array['feier', 'baumaterial', 'einkauf', 'sonstiges'],
  'und traegt genau die vier Werte in der Reihenfolge des Bildschirms (E2)');

insert into tap (zeile) select has_column('public', 'bargeld_bewegung', 'zweck',
  'bargeld_bewegung traegt zweck');

insert into tap (zeile) select col_type_is('public', 'bargeld_bewegung', 'zweck',
  'public', 'entnahme_zweck',
  'vom Typ public.entnahme_zweck');

insert into tap (zeile) select col_is_null('public', 'bargeld_bewegung', 'zweck',
  'zweck ist nullbar — alte Entnahmen, Einlagen, Trinkgeld und Tresor tragen keinen (E3, E6)');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.bargeld_bewegung', 'zweck', 'SELECT'),
  'authenticated darf zweck lesen — die Rechte sind spaltenweise vergeben');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.bargeld_bewegung', 'zweck', 'INSERT')
  and not has_column_privilege('authenticated', 'public.bargeld_bewegung', 'zweck', 'UPDATE'),
  'und weder einfuegen noch aendern — Buchungstabellen bekommen nie Schreibrechte');

insert into tap (zeile) select ok(
  not has_column_privilege('anon', 'public.bargeld_bewegung', 'zweck', 'SELECT'),
  'anon darf zweck nicht lesen');

-- ---------------------------------------------------------------------------
-- 2. Die Bedingungen, direkt als postgres
-- ---------------------------------------------------------------------------

-- Gemessen am Zustand NACH DER MIGRATION, bevor diese Datei die Bedingung
-- selbst anfasst.
create temporary table bedingung as
  select c.conname::text as name, pg_get_constraintdef(c.oid) as def, c.convalidated
    from pg_constraint c
   where c.conrelid = 'public.bargeld_bewegung'::regclass
     and c.conname = 'bargeld_bewegung_zweck_pflicht';

insert into tap (zeile) select is(
  (select convalidated from bedingung), false,
  'bargeld_bewegung_zweck_pflicht ist not valid — alte Entnahmen ohne Zweck bleiben gueltig (E6)');

insert into tap (zeile) select ok(
  (select c.convalidated from pg_constraint c
    where c.conrelid = 'public.bargeld_bewegung'::regclass
      and c.conname = 'bargeld_bewegung_zweck_passt'),
  'bargeld_bewegung_zweck_passt gilt fuer alle Zeilen — alte haben null');

-- ---------------------------------------------------------------------------
-- 3. Die alte Zeile (E6). Vorzustand nachstellen: ohne zweck_pflicht einfuegen,
-- dann die Bedingung wortgleich wieder anlegen.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

-- Ein abgeschlossener Zeitraum [-4 h, -3 h) fuer abschluss_bargeld und eine
-- laufende Periode ab -1 h. Die Eroeffnung ist juenger als der Abschluss und
-- bestimmt damit den Periodenbeginn.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000280',
        (select id from profil where name = 'anna'),
        now() - interval '4 hours', now() - interval '3 hours',
        10000, 10000, 2000, 2000, 8000);

insert into public.kasseneroeffnung (id, nutzer_id, eroeffnet_am, wechselgeld_cent)
values ('eeeeeeee-eeee-4eee-8eee-000000000280',
        (select id from profil where name = 'anna'),
        now() - interval '1 hour', 5000);

-- Der Sollbestand VOR der alten Zeile, ueber dasselbe Fenster wie danach. Die
-- Differenz misst nur diese Zeile, gleich, was sonst in dev liegt.
insert into messung
select 'soll_vorher',
       private.abschluss_soll(now() - interval '1 hour', now() + interval '1 hour', 0);

alter table public.bargeld_bewegung drop constraint bargeld_bewegung_zweck_pflicht;

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
values ('dddddddd-dddd-4ddd-8ddd-000000002810', 'entnahme', 1234,
        (select id from profil where name = 'anna'), 'Brot fuer Grillabend', now()),
       ('dddddddd-dddd-4ddd-8ddd-000000002811', 'entnahme', 800,
        (select id from profil where name = 'anna'), 'Kerzen fuer die Feier',
        now() - interval '200 minutes');

-- WORTGLEICH mit der Migration. Weicht dieser Text ab, wird der Vergleich
-- unten rot.
alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_zweck_pflicht
    check (typ <> 'entnahme'
           or uebergeben_am is not null
           or zweck is not null)
    not valid;

insert into tap (zeile) select is(
  (select pg_get_constraintdef(c.oid) from pg_constraint c
    where c.conrelid = 'public.bargeld_bewegung'::regclass
      and c.conname = 'bargeld_bewegung_zweck_pflicht'),
  (select def from bedingung),
  'die nachgestellte Bedingung ist wortgleich mit der aus der Migration');

insert into tap (zeile) select ok(
  (select not c.convalidated from pg_constraint c
    where c.conrelid = 'public.bargeld_bewegung'::regclass
      and c.conname = 'bargeld_bewegung_zweck_pflicht'),
  'und ebenfalls not valid — genau der Zustand in prod nach der Migration');

insert into tap (zeile) select is(
  private.abschluss_soll(now() - interval '1 hour', now() + interval '1 hour', 0)
    - (select wert from messung where schluessel = 'soll_vorher'),
  -1234::bigint,
  'die alte Entnahme ohne Zweck zaehlt im Sollbestand — der Zweck aendert kein Vorzeichen');

-- Eine Entnahme mit Zweck im abgeschlossenen Zeitraum, direkt eingefuegt. Ihr
-- Gegenstueck mit null ist die alte Zeile 11 von oben.
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, zweck)
values ('dddddddd-dddd-4ddd-8ddd-000000002812', 'entnahme', 2500,
        (select id from profil where name = 'anna'), 'Grillabend',
        now() - interval '210 minutes', 'feier');

-- Jede Zeile verletzt genau eine Bedingung. Abgefragt wird der Name ueber
-- get stacked diagnostics, nicht ueber den Meldungstext.
do $bedingungen$
declare
  v_code text;
  v_name text;
  v_anna uuid := (select id from profil where name = 'anna');
begin
  -- 01: Kassen-Entnahme ohne Zweck, MIT Kommentar. Nur zweck_pflicht greift;
  -- dass sie abgewiesen wird, zeigt auch, dass die Bedingung wieder steht.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am)
    values ('dddddddd-dddd-4ddd-8ddd-000000002801', 'entnahme', 1000, v_anna,
            'Kerzen', now() - interval '2 days');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_ohne_zweck', v_code || ' ' || coalesce(v_name, '-'));

  -- 02: Einlage mit Zweck.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, zweck)
    values ('dddddddd-dddd-4ddd-8ddd-000000002802', 'einlage', 1000, v_anna,
            'Wechselgeld', now() - interval '2 days', 'feier');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_einlage_zweck', v_code || ' ' || coalesce(v_name, '-'));

  -- 03: Tresoruebergabe mit Zweck. uebergeben_am liegt vor gebucht_am, damit
  -- bargeld_bewegung_uebergabe_vor_buchung nicht mitspricht.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am,
                                         uebergeben_am, zweck)
    values ('dddddddd-dddd-4ddd-8ddd-000000002803', 'entnahme', 1000, v_anna,
            'Abendkasse', now() - interval '2 days', now() - interval '2 days 1 hour', 'baumaterial');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_tresor_zweck', v_code || ' ' || coalesce(v_name, '-'));

  -- 04: sonstiges ohne Kommentar. Der Zweck ist da, zweck_pflicht schweigt;
  -- es greifen die alte Kommentarregel und seit 3.51 auch kommentar_pflicht.
  -- Postgres prueft nach Namen sortiert, entnahme_begruendet kommt zuerst.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, zweck)
    values ('dddddddd-dddd-4ddd-8ddd-000000002804', 'entnahme', 1000, v_anna,
            now() - interval '2 days', 'sonstiges');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_sonstiges_ohne', v_code || ' ' || coalesce(v_name, '-'));

  -- 05: feier ohne Kommentar. Bis 3.51 gueltig (E4), seither abgewiesen von
  -- bargeld_bewegung_kommentar_pflicht.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, gebucht_am, zweck)
    values ('dddddddd-dddd-4ddd-8ddd-000000002805', 'entnahme', 1000, v_anna,
            now() - interval '2 days', 'feier');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_feier_ohne', v_code || ' ' || coalesce(v_name, '-'));

  -- 06: sonstiges mit Kommentar. Gueltig.
  begin
    insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                         gebucht_am, zweck)
    values ('dddddddd-dddd-4ddd-8ddd-000000002806', 'entnahme', 1000, v_anna,
            'Kerzen', now() - interval '2 days', 'sonstiges');
    v_code := 'kein Fehler'; v_name := '-';
  exception when others then
    get stacked diagnostics v_code = returned_sqlstate, v_name = constraint_name;
  end;
  insert into befund values ('direkt_sonstiges_mit', v_code || ' ' || coalesce(v_name, '-'));
end
$bedingungen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_ohne_zweck'),
  '23514 bargeld_bewegung_zweck_pflicht',
  'eine Kassen-Entnahme ohne Zweck wird abgewiesen, auch mit Kommentar (E3)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_einlage_zweck'),
  '23514 bargeld_bewegung_zweck_passt',
  'eine Einlage mit Zweck wird abgewiesen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_tresor_zweck'),
  '23514 bargeld_bewegung_zweck_passt',
  'eine Tresoruebergabe mit Zweck ebenso — kein Zweck am Tresor (E1)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_sonstiges_ohne'),
  '23514 bargeld_bewegung_entnahme_begruendet',
  '„sonstiges“ ohne Kommentar verletzt die alte Kommentarregel (E4), sie wirkt weiter');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_feier_ohne'),
  '23514 bargeld_bewegung_kommentar_pflicht',
  '„feier“ ohne Kommentar wird seit 3.51 abgewiesen: der Kommentar ist Pflicht');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkt_sonstiges_mit'), 'kein Fehler -',
  '„sonstiges“ mit Kommentar ist gueltig');

-- ---------------------------------------------------------------------------
-- 4. bargeld_buchen — Signatur und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone',
        'entnahme_zweck', 'timestamp with time zone'],
  'public.bargeld_buchen existiert mit acht Parametern (seit 3.52 p_feier_am, der Zweck bleibt der siebte)');

-- GELOESCHT, NICHT UEBERLADEN. Zwei Fassungen mit denselben sechs benannten
-- Argumenten machten den Aufruf eines alten Geraets mehrdeutig (PostgREST
-- PGRST203 bzw. Postgres 42725). db:abgleich faende die Waise nicht.
insert into tap (zeile) select hasnt_function('public', 'bargeld_buchen',
  array['uuid', 'bargeld_typ', 'integer', 'text', 'boolean', 'timestamp with time zone'],
  'und die Sechs-Parameter-Fassung ist fort — kein zweiter Kandidat');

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

-- ---------------------------------------------------------------------------
-- 5. bargeld_buchen als Anna (benutzer)
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna$
declare
  v_antwort jsonb;
  v_code    text;
begin
  set local role authenticated;

  -- 20: feier mit Kommentar, zweimal mit derselben Kennung (N-04). Die
  -- Wiederholung kommt ohne Kommentar; der Anker steht vor SK088.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002820'::uuid, 'entnahme', 5000, 'Grillabend', false, null,
      p_zweck => 'feier');
    insert into ergebnis values ('feier', v_antwort);
  exception when others then
    insert into befund values ('feier', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002820'::uuid, 'entnahme', 5000, null, false, null,
      p_zweck => 'feier');
    insert into ergebnis values ('feier_wiederholt', v_antwort);
  exception when others then
    insert into befund values ('feier_wiederholt', sqlstate);
  end;

  -- 21: sonstiges mit Kommentar.
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002821'::uuid, 'entnahme', 1200, '  Kerzen  ', false, null,
      p_zweck => 'sonstiges');
    insert into ergebnis values ('sonstiges', v_antwort);
  exception when others then
    insert into befund values ('sonstiges', sqlstate);
  end;

  -- 22: ohne Zweck, mit Kommentar — der Kommentar ersetzt den Zweck nicht.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002822'::uuid, 'entnahme', 1000, 'Kerzen', false, null);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    insert into meldung values ('ohne_zweck', sqlerrm);
  end;
  insert into befund values ('ohne_zweck', v_code);

  -- 23: Einlage mit Zweck.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002823'::uuid, 'einlage', 1000, null, false, null,
      p_zweck => 'feier');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    insert into meldung values ('einlage_zweck', sqlerrm);
  end;
  insert into befund values ('einlage_zweck', v_code);

  -- 24: Trinkgeld mit Zweck.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002824'::uuid, 'trinkgeld', 250, null, false, null,
      p_zweck => 'einkauf');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('trinkgeld_zweck', v_code);

  -- 25: Tresor mit Zweck und OHNE Kommentar. SK127 und kein Kommentarfehler.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002825'::uuid, 'entnahme', 3000, null, true, null,
      p_zweck => 'baumaterial');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('tresor_zweck', v_code);

  -- 26: sonstiges mit zwei Zeichen zwischen Leerzeichen.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002826'::uuid, 'entnahme', 1000, '  ab  ', false, null,
      p_zweck => 'sonstiges');
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    insert into meldung values ('sonstiges_kurz', sqlerrm);
  end;
  insert into befund values ('sonstiges_kurz', v_code);

  -- 27: sonstiges ganz ohne Kommentar.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002827'::uuid, 'entnahme', 1000, null, false, null,
      p_zweck => 'sonstiges');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('sonstiges_ohne', v_code);

  -- 28: die Reihenfolge. Ohne Zweck UND mit Betrag 0: der Zweck kommt vor dem
  -- Betrag.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002828'::uuid, 'entnahme', 0, null, false, null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('reihenfolge_sk126', v_code);

  -- 29: Tresor mit Zweck UND ohne Betrag: SK127 vor SK087.
  begin
    perform public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002829'::uuid, 'entnahme', null::integer, null, true, null,
      p_zweck => 'feier');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('reihenfolge_sk127', v_code);

  reset role;
end
$anna$;

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'feier'), 'false',
  'eine Entnahme mit Zweck „feier“ und Kommentar wird gebucht (benutzer)');

insert into tap (zeile) select ok(
  (select zweck = 'feier' and kommentar = 'Grillabend' from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002820'),
  'und die Zeile traegt zweck = feier und ihren Kommentar');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'feier_wiederholt'), 'true',
  'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht (N-04)');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002820'), 1::bigint,
  'und legt keine zweite Zeile an');

insert into tap (zeile) select ok(
  (select zweck = 'sonstiges' and kommentar = 'Kerzen' from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002821'),
  '„sonstiges“ mit „Kerzen“ wird gebucht, der Kommentar getrimmt');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_zweck'), 'SK126',
  'eine Kassen-Entnahme ohne Zweck gibt SK126, auch mit Kommentar');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'ohne_zweck'),
  'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
  'mit dem Satz aus der Spezifikation, wörtlich');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einlage_zweck'), 'SK127',
  'ein Zweck bei einer Einlage gibt SK127');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'einlage_zweck'),
  'Ein Zweck gehört nur zu Geld, das aus der Kasse entnommen wird.',
  'mit dem Satz aus der Spezifikation, wörtlich');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'trinkgeld_zweck'), 'SK127',
  'ein Zweck beim Trinkgeld ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'tresor_zweck'), 'SK127',
  'ein Zweck am Tresor ebenso, und nicht ein Kommentarfehler (E1)');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sonstiges_kurz'), 'SK088',
  '„sonstiges“ mit „ab“ gibt SK088');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'sonstiges_kurz'),
  'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'mit dem Satz aus 3.51, wörtlich');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sonstiges_ohne'), 'SK088',
  '„sonstiges“ ganz ohne Kommentar ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'reihenfolge_sk126'), 'SK126',
  'der fehlende Zweck wird vor dem Betrag geprueft');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'reihenfolge_sk127'), 'SK127',
  'ein Zweck am Tresor wird vor dem Betrag geprueft');

-- ---------------------------------------------------------------------------
-- 6. Das alte Bundle: genau die sechs benannten Argumente, wie PostgREST sie
-- von einem Geraet mit altem App-Stand weiterreicht. Es landet in der neuen
-- Fassung mit p_zweck = null.
-- ---------------------------------------------------------------------------

do $altes_bundle$
declare
  v_antwort jsonb;
  v_code    text;
begin
  set local role authenticated;

  begin
    perform public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002830'::uuid,
      p_typ           => 'entnahme',
      p_betrag_cent   => 1000,
      p_kommentar     => 'Brot fuer Grillabend',
      p_an_tresor     => false,
      p_uebergeben_am => null);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    insert into meldung values ('alt_entnahme', sqlerrm);
  end;
  insert into befund values ('alt_entnahme', v_code);

  begin
    v_antwort := public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002831'::uuid,
      p_typ           => 'einlage',
      p_betrag_cent   => 2000,
      p_kommentar     => 'Wechselgeld',
      p_an_tresor     => false,
      p_uebergeben_am => null);
    insert into ergebnis values ('alt_einlage', v_antwort);
  exception when others then
    insert into befund values ('alt_einlage', sqlstate);
  end;

  begin
    v_antwort := public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002832'::uuid,
      p_typ           => 'entnahme',
      p_betrag_cent   => 3000,
      p_kommentar     => 'Abendkasse',
      p_an_tresor     => true,
      p_uebergeben_am => null);
    insert into ergebnis values ('alt_tresor', v_antwort);
  exception when others then
    insert into befund values ('alt_tresor', sqlstate);
  end;

  -- 36: ein altes Geraet bucht ohne Kommentar (zwischen db push und Deploy).
  -- Es bekommt SK088 mit dem Satz aus 3.51, der weder Art noch Feld nennt.
  begin
    perform public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002836'::uuid,
      p_typ           => 'einlage',
      p_betrag_cent   => 2000,
      p_kommentar     => null,
      p_an_tresor     => false,
      p_uebergeben_am => null);
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
    insert into meldung values ('alt_ohne_kommentar', sqlerrm);
  end;
  insert into befund values ('alt_ohne_kommentar', v_code);

  reset role;
end
$altes_bundle$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'alt_entnahme'), 'SK126',
  'ein altes Geraet bucht keine Kassen-Entnahme ohne Zweck — es bekommt SK126');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'alt_entnahme'),
  'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.',
  'mit dem Satz, der zum Neuladen auffordert');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'alt_einlage'), 'false',
  'eine Einlage vom alten Geraet wird gebucht');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'alt_tresor'), 'false',
  'eine Tresoruebergabe vom alten Geraet ebenso');

insert into tap (zeile) select ok(
  (select zweck is null and uebergeben_am is not null from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002832'),
  'und traegt keinen Zweck');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'alt_ohne_kommentar'), 'SK088',
  'ein altes Geraet ohne Kommentar bekommt SK088 (seit 3.51)');

insert into tap (zeile) select is(
  (select wert from meldung where schluessel = 'alt_ohne_kommentar'),
  'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.',
  'mit dem Satz aus 3.51, der auch auf dem alten Stand passt');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id in ('dddddddd-dddd-4ddd-8ddd-000000002801',
                 'dddddddd-dddd-4ddd-8ddd-000000002802',
                 'dddddddd-dddd-4ddd-8ddd-000000002803',
                 'dddddddd-dddd-4ddd-8ddd-000000002804',
                 'dddddddd-dddd-4ddd-8ddd-000000002822',
                 'dddddddd-dddd-4ddd-8ddd-000000002823',
                 'dddddddd-dddd-4ddd-8ddd-000000002824',
                 'dddddddd-dddd-4ddd-8ddd-000000002825',
                 'dddddddd-dddd-4ddd-8ddd-000000002826',
                 'dddddddd-dddd-4ddd-8ddd-000000002827',
                 'dddddddd-dddd-4ddd-8ddd-000000002828',
                 'dddddddd-dddd-4ddd-8ddd-000000002829',
                 'dddddddd-dddd-4ddd-8ddd-000000002830',
                 'dddddddd-dddd-4ddd-8ddd-000000002836')), 0::bigint,
  'keiner der abgewiesenen Versuche hat eine Zeile hinterlassen');

-- ---------------------------------------------------------------------------
-- 6a. Der Neuversuch ueber die Auslieferung hinweg (Anker vor jeder Pruefung,
-- 20261124140100). Ein Geraet mit altem App-Stand hat VOR der Migration
-- gebucht, die Antwort verloren und wiederholt DANACH mit derselben Kennung
-- und den sechs alten Argumenten. Die Zeile von damals wird direkt als
-- postgres eingefuegt, mit dem Zweck, den sie in prod nicht haette; fuer den
-- Anker zaehlt nur ihre Kennung.
-- ---------------------------------------------------------------------------

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, zweck)
values ('dddddddd-dddd-4ddd-8ddd-000000002833', 'entnahme', 1500,
        (select id from profil where name = 'anna'), 'Brot fuer Grillabend',
        now() - interval '30 minutes', 'feier'),
       ('dddddddd-dddd-4ddd-8ddd-000000002834', 'einlage', 2500,
        (select id from profil where name = 'anna'), 'Wechselgeld',
        now() - interval '30 minutes', null);

do $neuversuch$
declare
  v_antwort jsonb;
  v_code    text;
begin
  set local role authenticated;

  -- 33: die Kassen-Entnahme, ohne p_zweck wiederholt.
  begin
    v_antwort := public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002833'::uuid,
      p_typ           => 'entnahme',
      p_betrag_cent   => 1500,
      p_kommentar     => 'Brot fuer Grillabend',
      p_an_tresor     => false,
      p_uebergeben_am => null);
    insert into ergebnis values ('neuversuch_entnahme', v_antwort);
  exception when others then
    insert into befund values ('neuversuch_entnahme', sqlstate);
  end;

  -- 34: die Einlage, ebenso, und ohne Kommentar: der Anker steht auch vor
  -- SK088 (seit 3.51).
  begin
    v_antwort := public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002834'::uuid,
      p_typ           => 'einlage',
      p_betrag_cent   => 2500,
      p_kommentar     => null,
      p_an_tresor     => false,
      p_uebergeben_am => null);
    insert into ergebnis values ('neuversuch_einlage', v_antwort);
  exception when others then
    insert into befund values ('neuversuch_einlage', sqlstate);
  end;

  -- 35: eine frische Kennung ohne Zweck. Der Anker oeffnet keine Hintertuer.
  begin
    perform public.bargeld_buchen(
      p_bewegung_id   => 'dddddddd-dddd-4ddd-8ddd-000000002835'::uuid,
      p_typ           => 'entnahme',
      p_betrag_cent   => 1500,
      p_kommentar     => 'Brot fuer Grillabend',
      p_an_tresor     => false,
      p_uebergeben_am => null);
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('neuversuch_frisch', v_code);

  reset role;
end
$neuversuch$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'neuversuch_entnahme'), null,
  'ein Neuversuch einer frueher gebuchten Kassen-Entnahme ohne Zweck bekommt kein SK126');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'neuversuch_entnahme'), 'true',
  'sondern bereits_gebucht — der Anker steht vor der Zweckpruefung');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'neuversuch_entnahme'),
  jsonb_build_object('bewegung_id', 'dddddddd-dddd-4ddd-8ddd-000000002833',
                     'bereits_gebucht', true, 'uebergeben_am', null,
                     'nachtraeglich', null, 'feier_am', null, 'warnung', null),
  'in derselben Antwortform wie der Wiederholungsweg hinter dem insert (seit 3.52 mit feier_am)');

insert into tap (zeile) select ok(
  (select count(*) = 1 and bool_and(zweck = 'feier') from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002833'),
  'und es bleibt bei einer Zeile mit ihrem Zweck');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'neuversuch_einlage'), 'true',
  'ein Neuversuch einer Einlage ohne Kommentar meldet ebenso bereits_gebucht, kein SK088');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002834'), 1::bigint,
  'und legt keine zweite Zeile an');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'neuversuch_frisch'), 'SK126',
  'eine frische Kennung ohne Zweck bekommt weiter SK126');

insert into tap (zeile) select is(
  (select count(*) from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002835'), 0::bigint,
  'und hinterlaesst keine Zeile');

-- ---------------------------------------------------------------------------
-- 7. Die Leser liefern zweck, mit Wert und mit null
-- ---------------------------------------------------------------------------

do $leser$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_periode();
    insert into ergebnis values ('periode', v_antwort);
  exception when others then
    insert into befund values ('periode', sqlstate);
  end;

  begin
    v_antwort := public.abschluss_bargeld('88888888-8888-4888-8888-000000000280'::uuid);
    insert into ergebnis values ('abschluss', v_antwort);
  exception when others then
    insert into befund values ('abschluss', sqlstate);
  end;
  reset role;
end
$leser$;

-- Nach Kennung und nicht nach Stellung oder Laenge: In dev kann liegen, was
-- eine Handabnahme hinterlassen hat.
create temporary view periode as
  select z from ergebnis e, jsonb_array_elements(e.wert) z where e.schluessel = 'periode';

create temporary view abschluss as
  select z from ergebnis e, jsonb_array_elements(e.wert) z where e.schluessel = 'abschluss';

insert into tap (zeile) select is(
  (select z ->> 'zweck' from periode where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000002820'),
  'feier',
  'bargeld_periode liefert den Zweck einer neuen Entnahme');

insert into tap (zeile) select ok(
  (select z -> 'zweck' = 'null'::jsonb and z ->> 'kommentar' = 'Brot fuer Grillabend'
     from periode where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000002810'),
  'und die alte Entnahme mit zweck null und ihrem Kommentar — der Schluessel fehlt nie (E6)');

insert into tap (zeile) select ok(
  (select z -> 'zweck' = 'null'::jsonb
     from periode where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000002831'),
  'eine Einlage traegt zweck null');

insert into tap (zeile) select is(
  (select z ->> 'zweck' from abschluss where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000002812'),
  'feier',
  'abschluss_bargeld liefert den Zweck');

insert into tap (zeile) select ok(
  (select z -> 'zweck' = 'null'::jsonb and z ->> 'kommentar' = 'Kerzen fuer die Feier'
     from abschluss where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-000000002811'),
  'und die alte Entnahme mit zweck null und ihrem Kommentar');

-- ---------------------------------------------------------------------------
-- 8. Jede Rolle bucht. Am Dateiende, weil Annas Rolle danach gehoben bleibt
-- (Muster aus 120_bestandskorrektur.sql).
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $verwalterin$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002840'::uuid, 'entnahme', 4000, 'Grillabend', false, null,
      p_zweck => 'feier');
    insert into ergebnis values ('verwalterin', v_antwort);
  exception when others then
    insert into befund values ('verwalterin', sqlstate);
  end;
  reset role;
end
$verwalterin$;

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $admin$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.bargeld_buchen(
      'dddddddd-dddd-4ddd-8ddd-000000002841'::uuid, 'entnahme', 4500, 'Grillabend', false, null,
      p_zweck => 'feier');
    insert into ergebnis values ('admin', v_antwort);
  exception when others then
    insert into befund values ('admin', sqlstate);
  end;
  reset role;
end
$admin$;

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'verwalterin'), 'false',
  'eine Verwalterin bucht eine Entnahme mit Zweck „feier“');

insert into tap (zeile) select ok(
  (select zweck = 'feier' and kommentar = 'Grillabend' from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002840'),
  'und die Zeile traegt zweck = feier und ihren Kommentar');

insert into tap (zeile) select is(
  (select wert ->> 'bereits_gebucht' from ergebnis where schluessel = 'admin'), 'false',
  'eine Admin bucht eine Entnahme mit Zweck „feier“');

insert into tap (zeile) select ok(
  (select zweck = 'feier' and kommentar = 'Grillabend' from public.bargeld_bewegung
    where id = 'dddddddd-dddd-4ddd-8ddd-000000002841'),
  'und die Zeile traegt zweck = feier und ihren Kommentar');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
