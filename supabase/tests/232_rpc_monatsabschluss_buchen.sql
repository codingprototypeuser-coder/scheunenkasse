-- ---------------------------------------------------------------------------
-- public.monatsabschluss_buchen (F-64), Etappe 11.
--
-- ALLE FIXTURDATEN STEHEN IN 2025, EIN JAHR VOR DER BRIEF-FASSUNG. Der
-- urspruengliche Testentwurf zielte auf August 2026 — ein Monat, der zur
-- Laufzeit dieser Datei durchaus schon reale dev-Zeilen tragen kann (ein Bon,
-- ein Wareneingang mit bis zu einem Jahr rueckwirkendem Lieferdatum nach
-- F-21, eine Handabnahme). Das haette umsatz_gesamt_cent, die Laenge von
-- wareneingaenge oder hinweise unvorhersagbar verschoben. In 2025 kann keine
-- einzige reale Zeile liegen (das Projekt begann am 01.09.2026), also bleibt
-- das Fenster [2025-08-01, 2025-09-01) so leer, wie diese Datei es braucht.
-- Aus demselben Grund kommt die Bonnummer aus
-- private.naechste_bonnummer(private.bon_jahr(...)) statt aus einer frei
-- erfundenen Zahl: bon_nummer_je_jahr ist ein echter eindeutiger Index gegen
-- die Bons in dev, und ein Bonjahr 2025 kann dort nicht kollidieren.
-- SK104 bleibt davon unberuehrt, weil der laufende-Monat-Fall relativ zu
-- now() gebildet wird (README, Abschnitt "Zeitangaben in Testdaten").
--
-- ZWEI KASSENABSCHLUESSE IM AUGUST-FENSTER, EINER DAVON GRENZUEBERSCHREITEND.
-- ka_august liegt vollstaendig im August und bekommt zusaetzlich eine
-- kassenabschluss_korrektur-Zeile (F-53): die Zusicherungen unten lesen damit
-- ausdruecklich den KORRIGIERTEN Stand aus v_kassenabschluss_stand, nicht die
-- rohe Tabelle. ka_grenze beginnt am letzten Julitag und endet erst im
-- August — sein zeitraum_von faellt aus dem Fenster, sein zeitraum_bis nicht.
-- Das ist genau die asymmetrische Lage, die den (a)-Hinweissatz ausloesen
-- MUSS (Entscheidung: hinweis (a) ist symmetrisch ueber zeitraum_von UND
-- zeitraum_bis, nicht nur ueber zeitraum_bis wie im ersten Entwurf) und
-- zugleich zeigt, dass "Zuordnung nach zeitraum_von" ka_grenze aus dem
-- kassenabschluesse-Array der Fassung 1 heraushaelt: genau ein Kassenabschluss
-- steht darin, nicht zwei.
--
-- BEIDE KASSENABSCHLUSS-FIXTUREN ERFUELLEN uebergabe_cent = ist_cent -
-- wechselgeld_rest_cent (kasse.sql:122-123) UND ueberlappen sich nicht (die
-- exclude-Bedingung auf tstzrange nimmt sonst jede zweite Buchung ab).
--
-- GUARD ZUERST, WAEHREND ANNA NOCH ROLLE benutzer TRAEGT (Seed) — siehe
-- scheunenkasse-rolle-anheben-macht-pgtap-rot: eine Anhebung vor diesem Test
-- faerbt ihn faelschlich gruen. Bernd (verwalter, aber deaktiviert) beweist
-- danach, dass F-03 vor jeder Rollenpruefung greift — derselbe Guard-Zweig,
-- den 230/231 schon fuer die Auswertungsfunktionen absichern; ohne einen
-- eigenen Fall waere er in dieser Datei ein ungetestetes Loch. Annas
-- Befoerderung zu VERWALTERIN (Praezedenz
-- 210_rpc_wareneingang_buchen.sql:153-156: die Rolle wird in derselben
-- Transaktion angehoben, der abschliessende rollback nimmt es zurueck — es
-- gibt hier keine Zwei-Personen-Regel wie SK084/SK085) steht danach, denn
-- monatsabschluss_buchen kennt keine Gegenzeichnung.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG —
-- ein nackter Aufruf, der wirft, braeche die Transaktion der ganzen Datei ab
-- und naehme jede TAP-Zeile mit. Verglichen wird ausschliesslich ueber
-- sqlstate, nie ueber den Meldungstext (README).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standard',       '44444444-4444-4444-8444-000000000001'),
  ('lieferant',      '33333333-3333-4333-8333-000000000001'),
  ('artikel',        '22222222-2222-4222-8222-000000000030'),
  ('kategorie',      '11111111-1111-4111-8111-000000000030'),
  ('m1',             'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'),
  ('m1_wieder',      'aaaaaaaa-aaaa-4aaa-8aaa-000000000002'),
  ('m1_v2',          'aaaaaaaa-aaaa-4aaa-8aaa-000000000003'),
  ('m_leer',         'aaaaaaaa-aaaa-4aaa-8aaa-000000000004'),
  ('ka_august',      '99999999-9999-4999-8999-000000000030'),
  ('ka_grenze',      '99999999-9999-4999-8999-000000000031'),
  ('korrektur_soll', '77777777-7777-4777-8777-000000000030'),
  ('bon_august',     '88888888-8888-4888-8888-000000000030'),
  ('weg_august',     '66666666-6666-4666-8666-000000000030');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Praeambel: monatsabschluss fuer die drei betroffenen Monate leeren, damit
-- die Versionszaehlung dieser Datei nicht auf liegengebliebenen Zeilen eines
-- frueheren Laufs aufsetzt (Technik 1 -- kein Fremdschluessel zeigt auf
-- monatsabschluss, der Trigger kommt mit dem abschliessenden rollback zurueck).
-- ---------------------------------------------------------------------------

alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss where monat in ('2025-06', '2025-07', '2025-08');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-August-Kategorie');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-August-Artikel', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20);
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-August-Lieferant');

-- Ein Bon im August. Die Bonnummer kommt aus private.naechste_bonnummer, ALS
-- EIGENTUEMERIN VOR jedem Rollenwechsel aufgerufen (Praezedenz
-- 230_auswertung_artikel.sql) -- die Funktion traegt in ihrer eigenen
-- Migration ausdruecklich kein Grant an authenticated.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_august'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-08-15 20:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        700, '2025-08-15 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_august'), (select id from kennung where name = 'artikel'),
        2, 350, 100);

-- ka_august: vollstaendig im August, uebergabe = ist - rest = 5700 - 5000 = 700.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'ka_august'),
        (select id from profil where name = 'anna'),
        '2025-08-15 18:00+02', '2025-08-15 23:00+02',
        5700, 5700, 5000, 5000, 700, '2025-08-15 23:05+02');

-- Eine Admin-Korrektur des Solls (F-53): der Bericht muss den KORRIGIERTEN
-- Stand zeigen, nicht 5700. Die Korrektur wird direkt eingefuegt, wie
-- ka_august selbst -- es gibt keine RPC-Buchung in dieser Datei zu pruefen,
-- nur die Sicht v_kassenabschluss_stand, die monatsabschluss_buchen liest.
insert into public.kassenabschluss_korrektur (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
values ((select id from kennung where name = 'korrektur_soll'),
        (select id from kennung where name = 'ka_august'),
        (select id from profil where name = 'anna'),
        'soll_cent', 5750, 'Zählfehler nachträglich festgestellt und korrigiert.');

-- ka_grenze: beginnt am letzten Julitag, endet erst im August -- zeitraum_von
-- faellt AUS dem Fenster, zeitraum_bis liegt DARIN. uebergabe = 5100 - 5000 = 100.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am)
values ((select id from kennung where name = 'ka_grenze'),
        (select id from profil where name = 'anna'),
        '2025-07-31 22:00+02', '2025-08-01 02:00+02',
        5100, 5100, 5000, 5000, 100, '2025-08-01 02:05+02');

-- Ein Wareneingang mit Lieferdatum im Juli, aber erst im August erfasst
-- (F-21 erlaubt bis zu ein Jahr rueckwirkend) -- loest den (b)-Hinweissatz aus.
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, erstellt_am)
values ((select id from kennung where name = 'weg_august'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        '2025-07-28', 2000, '2025-08-02 09:00+02');
insert into public.wareneingang_position (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'weg_august'), (select id from kennung where name = 'artikel'),
        1, 20, 2000);
insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'artikel'), 20, 'wareneingang',
        (select id from kennung where name = 'weg_august'), (select id from profil where name = 'anna'),
        '2025-08-02 09:00+02');

-- ---------------------------------------------------------------------------
-- Form und Rechte der Funktion.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.monatsabschluss_buchen(uuid,text,text)', 'EXECUTE'),
  'anon darf monatsabschluss_buchen NICHT ausfuehren');

insert into tap (zeile) select is_definer('public', 'monatsabschluss_buchen',
  array['uuid', 'text', 'text'],
  'sie ist security definer -- sie liest private.auswertung_artikel und v_kassenabschluss_stand mit erhoehten Rechten');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'monatsabschluss_buchen'),
  'und setzt search_path = '''' -- bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.monatsabschluss_buchen(uuid,text,text)', 'EXECUTE'),
  'authenticated darf monatsabschluss_buchen aufrufen');

-- kennung braucht ein Grant: die Kennungsargumente der Aufrufe unten werden
-- INNERHALB von set local role authenticated aufgeloest (README, Abschnitt
-- "Rollensimulation und Rechte an temporaeren Tabellen").
grant select on kennung to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table antwort (schluessel text primary key, wert jsonb);
grant insert, select on antwort to authenticated;

-- ---------------------------------------------------------------------------
-- SK002: Anna traegt hier noch die Seed-Rolle benutzer.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2025-08');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_benutzer', code);
end
$anna_benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_benutzer'), 'SK002',
  'Anna (Rolle benutzer) bekommt SK002 auf monatsabschluss_buchen');

-- ---------------------------------------------------------------------------
-- SK001: der gesperrte Verwalter. Er bleibt fuer den Rest der Datei so
-- stehen -- der abschliessende rollback nimmt es zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd_gesperrt$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2025-08');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_gesperrt', code);
end
$bernd_gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_gesperrt'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 (F-03)');

-- ---------------------------------------------------------------------------
-- Ab hier: Anna als VERWALTERIN.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $sk105$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(null, '2025-08');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk105', code);
end
$sk105$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk105'), 'SK105', 'fehlende Kennung meldet SK105');

do $sk101_null$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk101_null', code);
end
$sk101_null$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk101_null'), 'SK101', 'fehlender Monat meldet SK101');

do $sk101_format$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2026-13');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk101_format', code);
end
$sk101_format$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk101_format'), 'SK101', 'ein Monat 13 meldet ebenfalls SK101');

-- SK104, laufender Monat: relativ zu now() gebildet (README) -- ein fest
-- eingetragener Monat liefe irgendwann durch statt den Guard zu treffen.
do $sk104_laufend$
declare
  code text;
  v_laufender_monat text := to_char(pg_catalog.now() at time zone 'Europe/Berlin', 'YYYY-MM');
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), v_laufender_monat);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk104_laufend', code);
end
$sk104_laufend$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk104_laufend'), 'SK104',
  'der laufende Monat ist noch nicht vorbei -> SK104');

-- SK104, ein Monat in der Zukunft.
do $sk104_zukunft$
declare
  code text;
  v_zukuenftiger_monat text :=
    to_char((pg_catalog.now() at time zone 'Europe/Berlin') + interval '1 month', 'YYYY-MM');
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), v_zukuenftiger_monat);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk104_zukunft', code);
end
$sk104_zukunft$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk104_zukunft'), 'SK104',
  'ein zukuenftiger Monat meldet ebenfalls SK104');

-- ---------------------------------------------------------------------------
-- Fassung 1 (m1), ohne Begruendung -- alle Fixturen (Bon, beide
-- Kassenabschluesse, die Korrektur, der Wareneingang) stehen bereits.
-- ---------------------------------------------------------------------------

do $m1$
declare
  code text;
  v_antwort jsonb;
begin
  set local role authenticated;
  begin
    select public.monatsabschluss_buchen((select id from kennung where name = 'm1'), '2025-08')
      into v_antwort;
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('m1', code);
  if code = 'ok' then
    insert into antwort values ('m1', v_antwort);
  end if;
end
$m1$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'm1'), 'ok', 'die Verwalterin bucht Fassung 1 erfolgreich');

insert into tap (zeile) select is(
  (select version from public.monatsabschluss where id = (select id from kennung where name = 'm1')),
  1, 'erste Fassung bekommt version = 1');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'umsatz_gesamt_cent')::integer,
  700, 'umsatz_gesamt_cent stimmt mit dem einzigen August-Bon ueberein');

insert into tap (zeile) select is(
  (select sum((e ->> 'umsatz_cent')::bigint) from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel') e)::bigint,
  700::bigint,
  'die Summe von umsatz_artikel[].umsatz_cent stimmt mit umsatz_gesamt_cent ueberein');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel' -> 0 ->> 'artikel_groesse'),
  '0,5 l', 'umsatz_artikel traegt artikel_groesse');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel' -> 0 ->> 'preisliste_ist_standard'),
  'true', 'umsatz_artikel traegt preisliste_ist_standard');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'rangliste_artikel' -> 0 ->> 'artikel_groesse'),
  '0,5 l', 'rangliste_artikel traegt ebenfalls artikel_groesse');

-- weg_august hat lieferdatum 2025-07-28 (Juli), aber erstellt_am 2025-08-02
-- (August) -- genau der Fall, den R27 (v_von_tag/v_bis_tag aus p_monat statt
-- v_von::date/v_bis::date) trennen muss: der Bericht fuer 2025-08 filtert
-- wareneingaenge nach LIEFERDATUM, nicht nach erstellt_am, und muss die Zeile
-- deshalb HERAUSHALTEN -- waere ungefiltert v_von/v_bis (timestamptz)
-- verwendet worden, bliebe dieser Unterschied unbemerkt.
insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge'),
  0, 'wareneingaenge bleibt leer -- das Lieferdatum von weg_august liegt im Juli, ausserhalb des August-Fensters');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'bestandsveraenderung'),
  1, 'genau eine Bestandsveraenderung -- die Wareneingangsbuchung selbst faellt nach erstellt_am in den August');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'bestandsveraenderung' -> 0 ->> 'menge_veraendert')::integer,
  20, 'die Bestandsveraenderung zeigt +20 Einheiten aus dem Wareneingang');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'kassenabschluesse'),
  1, 'genau ein Kassenabschluss im Bericht -- ka_grenze faellt ueber zeitraum_von aus dem Fenster');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'kassenabschluesse' -> 0 ->> 'soll_cent')::integer,
  5750, 'die Kassenabschluss-Zeile traegt den KORRIGIERTEN Stand aus v_kassenabschluss_stand, nicht 5700');

insert into tap (zeile) select ok(
  (((select wert from antwort where schluessel = 'm1') -> 'kassenabschluesse' -> 0 ->> 'korrigiert')::boolean),
  'die Kassenabschluss-Zeile meldet korrigiert = true');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'uebergabe_summe_cent')::integer,
  700, 'uebergabe_summe_cent zaehlt nur ka_august -- die Korrektur betraf soll_cent, nicht uebergabe_cent');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'hinweise'),
  2, 'zwei Hinweissaetze: Wareneingang UND die Kassenabschluss-Monatsgrenze von ka_grenze');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'Wareneingang'),
  'ein Hinweissatz nennt den Wareneingang');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'Kassenabschluss'),
  'ein Hinweissatz nennt den grenzueberschreitenden Kassenabschluss -- die Reihenfolge der union all darf hier keine Rolle spielen');

-- ---------------------------------------------------------------------------
-- Wiederholung MIT DERSELBEN Kennung (verlorene Antwort simuliert): liefert
-- bereits_gebucht = true, verlangt KEINE Begruendung, legt KEINE Fassung 2 an.
--
-- DER FASSUNG-1-WETTLAUF SELBST (Fix-Runde 1: zwei GLEICHZEITIGE Sendungen
-- derselben Kennung, eine wartet auf den Advisory-Lock der anderen) laesst
-- sich in einer einzelnen, mit rollback endenden Transaktion NICHT
-- nachstellen -- derselbe Grund, aus dem SK055 (kassenabschluss_korrigieren)
-- und der SK103-Pfad weiter unten ohne eigenen Fall bleiben: pgTAP haette
-- dafuer eine ZWEITE Sitzung gebraucht, die zwischen dem Lock-Erwerb und dem
-- Commit dieser einen Sendung dazwischenfunkt. Was hier PRUEFBAR bleibt, ist
-- die sequentielle Wiederholung -- derselbe Nachschlag, der den Wettlauf
-- schliesst, traegt auch diesen Fall.
-- ---------------------------------------------------------------------------

do $wiederholung$
declare
  code text;
  v_antwort jsonb;
begin
  set local role authenticated;
  begin
    select public.monatsabschluss_buchen((select id from kennung where name = 'm1'), '2025-08')
      into v_antwort;
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('wiederholung', code);
  if code = 'ok' then
    insert into antwort values ('wiederholung', v_antwort);
  end if;
end
$wiederholung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung'), 'ok',
  'die Wiederholung selbst wirft keinen Fehler, wie $m1$ zuvor');

insert into tap (zeile) select ok(
  ((select wert from antwort where schluessel = 'wiederholung') ->> 'bereits_gebucht')::boolean,
  'die Wiederholung mit derselben Kennung meldet bereits_gebucht = true');

insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2025-08'),
  1, 'die Wiederholung hat KEINE zweite Fassung angelegt (die zentrale Regression)');

-- ---------------------------------------------------------------------------
-- Fassung 2: OHNE Begruendung, mit einer ueberwiegend-Leerzeichen-Begruendung
-- und mit einer zu langen Begruendung scheitern alle mit SK102; MIT
-- ausreichender Begruendung geht es durch. Dieselbe Kennung (m1_wieder) traegt
-- alle drei Fehlversuche -- keiner von ihnen legt eine Zeile an.
-- ---------------------------------------------------------------------------

do $sk102_fehlend$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen((select id from kennung where name = 'm1_wieder'), '2025-08');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk102_fehlend', code);
end
$sk102_fehlend$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk102_fehlend'), 'SK102', 'Fassung 2 ohne Begruendung meldet SK102');

do $sk102_leerzeichen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(
      (select id from kennung where name = 'm1_wieder'), '2025-08', '          ok');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk102_leerzeichen', code);
end
$sk102_leerzeichen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk102_leerzeichen'), 'SK102',
  'eine ueberwiegend aus Leerzeichen bestehende Begruendung meldet ebenfalls SK102 -- getrimmt bleiben zu wenig Zeichen');

do $sk102_lang$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(
      (select id from kennung where name = 'm1_wieder'), '2025-08', repeat('x', 1001));
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk102_lang', code);
end
$sk102_lang$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk102_lang'), 'SK102',
  'eine ueber tausend Zeichen lange Begruendung meldet ebenfalls SK102');

do $fassung2_mit$
declare
  code text;
  v_antwort jsonb;
begin
  set local role authenticated;
  begin
    select public.monatsabschluss_buchen(
      (select id from kennung where name = 'm1_v2'), '2025-08',
      'Nachtraeglicher Bon wurde gefunden und ergaenzt.')
      into v_antwort;
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fassung2_mit', code);
  if code = 'ok' then
    insert into antwort values ('fassung2_mit', v_antwort);
  end if;
end
$fassung2_mit$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fassung2_mit'), 'ok',
  'Fassung 2 mit ausreichender Begruendung geht durch');

insert into tap (zeile) select is(
  (select version from public.monatsabschluss where id = (select id from kennung where name = 'm1_v2')),
  2, 'Fassung 2 bekommt version = 2, neben Fassung 1');

insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2025-08'),
  2, 'zwei Fassungen stehen nebeneinander, keine ersetzt die andere');

-- ---------------------------------------------------------------------------
-- Ein Monat ohne jede Buchung: leere Arrays, keine NULL-Summen.
-- ---------------------------------------------------------------------------

do $leerer_monat$
declare
  code text;
  v_antwort jsonb;
begin
  set local role authenticated;
  begin
    select public.monatsabschluss_buchen((select id from kennung where name = 'm_leer'), '2025-06')
      into v_antwort;
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('leerer_monat', code);
  if code = 'ok' then
    insert into antwort values ('leerer_monat', v_antwort);
  end if;
end
$leerer_monat$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'leerer_monat'), 'ok',
  'ein Monat ganz ohne Buchungen wird trotzdem erfolgreich gebucht');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'leerer_monat') ->> 'uebergabe_summe_cent')::integer,
  0, 'uebergabe_summe_cent ist 0 und nicht NULL, wenn kein Kassenabschluss zugeordnet ist');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'leerer_monat') -> 'kassenabschluesse'),
  0, 'kassenabschluesse ist ein leeres Array, kein NULL');

insert into tap (zeile) select pass(
  'SK103-Pfad bleibt ohne eigenen pgTAP-Fall (dieselbe Begruendung wie SK055 '
  'bei kassenabschluss_korrigieren): eine (monat, version)-Kollision am RPC '
  'vorbei ist nur ausserhalb dieser Transaktion herstellbar, durch einen '
  'zweiten Schreiber, der zwischen Schnappschuss und insert festschreibt.');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
