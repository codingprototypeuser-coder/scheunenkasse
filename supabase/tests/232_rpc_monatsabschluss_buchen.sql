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
-- ALLE KASSENABSCHLUSS-FIXTUREN ERFUELLEN uebergabe_cent = ist_cent -
-- wechselgeld_rest_cent (kasse.sql:122-123) UND ueberlappen sich nicht (die
-- exclude-Bedingung auf tstzrange nimmt sonst jede zweite Buchung ab).
--
-- DER UMSCHLIESSENDE KASSENABSCHLUSS STEHT IM MAERZ 2025, NICHT IM AUGUST.
-- Fassung 3 des Rumpfs laesst Hinweis (a) auch fuer einen Abschluss feuern,
-- der VOR dem Berichtsmonat beginnt und NACH ihm endet -- das fruehere
-- Entweder-oder ueber die beiden Grenzen schwieg dort, weil BEIDE Grenzen
-- draussen liegen. Ein solcher Abschluss RUND UM DEN AUGUST waere hier
-- unmoeglich: kassenabschluss_zeitraeume_ueberlappen_nicht naehme jeden
-- Zeitraum ab, der ka_august oder ka_grenze schneidet. Der Fall bekommt
-- deshalb einen eigenen, sonst leeren Monat (2025-03) -- und zeigt dort
-- zugleich, dass die Zuordnung nach zeitraum_von ihn aus dem
-- kassenabschluesse-Array heraushaelt: genau ein Hinweissatz, keine Zeile.
--
-- VIER STORNO-BONS (ZWEI PAARE) UEBER DIE MONATSGRENZE, IN BEIDEN RICHTUNGEN.
-- Die (c)-Erkennung ist symmetrisch: Sie feuert fuer einen Gegenbon IM
-- Berichtsmonat, dessen Original davor liegt, EBENSO wie fuer einen Verkauf
-- im Berichtsmonat, der erst danach storniert wurde. Beide Richtungen stehen
-- deshalb hier (Original 30.07. / Gegenbon 01.08. und Original 30.08. /
-- Gegenbon 01.09.), und beide Paare buchen DENSELBEN Artikel mit DERSELBEN
-- Menge zum selben Preis: Der August sieht genau eine negative und eine
-- positive Zeile, die sich restlos aufheben. Die Storno-Fixture veraendert
-- damit keine einzige Summe dieser Datei und ist trotzdem nicht folgenlos --
-- ohne sie stuende die Hinweiszahl bei zwei statt bei drei, und die
-- Regex-Zusicherung auf den Storno-Satz faende nichts.
--
-- SK103 HAT EINEN EIGENEN FALL (frueher ein select pass()). Die alte
-- Begruendung -- eine (monat, version)-Kollision am RPC vorbei sei nur
-- ausserhalb dieser Transaktion herstellbar -- war unzutreffend: Ein in
-- dieser Transaktion angelegter before-insert-Zeilentrigger pflanzt
-- unmittelbar vor dem Insert der Funktion eine Zeile mit gleichem
-- (monat, version) und anderer id; der Funktions-Insert laeuft dann auf
-- monatsabschluss_monat_version_eindeutig, und der Handler uebersetzt ihn in
-- SK103. Eine zweite Sitzung braucht allein der GLEICHZEITIGE
-- Fassung-1-Wettlauf, fuer den weiter unten die sequentielle Wiederholung
-- steht.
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
  ('standard',        '44444444-4444-4444-8444-000000000001'),
  ('lieferant',       '33333333-3333-4333-8333-000000000001'),
  ('artikel',         '22222222-2222-4222-8222-000000000030'),
  ('artikel2',        '22222222-2222-4222-8222-000000000031'),
  ('kategorie',       '11111111-1111-4111-8111-000000000030'),
  ('m1',              'aaaaaaaa-aaaa-4aaa-8aaa-000000000001'),
  ('m1_wieder',       'aaaaaaaa-aaaa-4aaa-8aaa-000000000002'),
  ('m1_v2',           'aaaaaaaa-aaaa-4aaa-8aaa-000000000003'),
  ('m1_v3',           'aaaaaaaa-aaaa-4aaa-8aaa-000000000006'),
  ('m_leer',          'aaaaaaaa-aaaa-4aaa-8aaa-000000000004'),
  ('m_umschliessend', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005'),
  ('ka_august',       '99999999-9999-4999-8999-000000000030'),
  ('ka_grenze',       '99999999-9999-4999-8999-000000000031'),
  ('ka_umschliessend','99999999-9999-4999-8999-000000000032'),
  ('korrektur_soll',  '77777777-7777-4777-8777-000000000030'),
  ('bon_august',      '88888888-8888-4888-8888-000000000030'),
  ('storno_o1',       '88888888-8888-4888-8888-000000000031'),
  ('storno_g1',       '88888888-8888-4888-8888-000000000032'),
  ('storno_o2',       '88888888-8888-4888-8888-000000000033'),
  ('storno_g2',       '88888888-8888-4888-8888-000000000034'),
  ('weg_august',      '66666666-6666-4666-8666-000000000030'),
  ('weg_august2',     '66666666-6666-4666-8666-000000000031');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Praeambel: monatsabschluss fuer die vier betroffenen Monate leeren, damit
-- die Versionszaehlung dieser Datei nicht auf liegengebliebenen Zeilen eines
-- frueheren Laufs aufsetzt (Technik 1 -- kein Fremdschluessel zeigt auf
-- monatsabschluss, der Trigger kommt mit dem abschliessenden rollback zurueck).
-- ---------------------------------------------------------------------------

alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss where monat in ('2025-03', '2025-06', '2025-07', '2025-08');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-August-Kategorie');
-- ZWEI ARTIKEL, damit die Rangliste eine Reihenfolge hat: mit einem einzigen
-- waere `order by rang.menge desc` unbeobachtbar.
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-August-Artikel', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20),
       ((select id from kennung where name = 'artikel2'), 'zzz-test-August-Artikel-2', '0,33 l',
        (select id from kennung where name = 'kategorie'), 12);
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
        900, '2025-08-15 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_august'), (select id from kennung where name = 'artikel'),
        2, 350, 100),
       ((select id from kennung where name = 'bon_august'), (select id from kennung where name = 'artikel2'),
        1, 200, 50);

-- ZWEI STORNO-PAARE UEBER DIE MONATSGRENZE, in beiden Richtungen (siehe
-- Kopfkommentar). Sie buchen denselben Artikel mit derselben Menge zum selben
-- Preis: Der Gegenbon vom 01.08. zieht im August eine Zeile ab, die das
-- Original vom 30.08. wieder hinzufuegt -- die Fixture veraendert also weder
-- umsatz_gesamt_cent noch rohertrag_gesamt_cent noch die Rangliste, loest aber
-- den (c)-Hinweis aus. Die Tabelle bon erzwingt keinen Abstand zwischen
-- Gegenbon und Original; die Sieben-Tage-Regel lebt allein in bon_stornieren,
-- und direkte Inserts tragen wie das Wasser-Paar in 230.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'storno_o1'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-07-30 20:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        350, '2025-07-30 20:00:00+02'),
       ((select id from kennung where name = 'storno_o2'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-08-30 20:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        350, '2025-08-30 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'storno_o1'), (select id from kennung where name = 'artikel'),
        1, 350, 100),
       ((select id from kennung where name = 'storno_o2'), (select id from kennung where name = 'artikel'),
        1, 350, 100);

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values ((select id from kennung where name = 'storno_g1'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-08-01 10:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        -350, '2025-08-01 10:00:00+02',
        (select id from kennung where name = 'storno_o1'), true),
       ((select id from kennung where name = 'storno_g2'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-09-01 10:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        -350, '2025-09-01 10:00:00+02',
        (select id from kennung where name = 'storno_o2'), true);
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'storno_g1'), (select id from kennung where name = 'artikel'),
        -1, 350, 100),
       ((select id from kennung where name = 'storno_g2'), (select id from kennung where name = 'artikel'),
        -1, 350, 100);

-- ka_august: vollstaendig im August, uebergabe = ist - rest = 5700 - 5000 = 700.
-- bestaetigung_pflichtig = false in jeder Abrechnung dieser Datei: vor der
-- Pflicht; die Pflicht misst 330.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ((select id from kennung where name = 'ka_august'),
        (select id from profil where name = 'anna'),
        '2025-08-15 18:00+02', '2025-08-15 23:00+02',
        5700, 5700, 5000, 5000, 700, '2025-08-15 23:05+02', false);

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
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ((select id from kennung where name = 'ka_grenze'),
        (select id from profil where name = 'anna'),
        '2025-07-31 22:00+02', '2025-08-01 02:00+02',
        5100, 5100, 5000, 5000, 100, '2025-08-01 02:05+02', false);

-- ka_umschliessend: beginnt VOR dem Maerz und endet NACH ihm -- beide Grenzen
-- liegen ausserhalb des Fensters, und genau daran schwieg das fruehere
-- Entweder-oder von Hinweis (a). uebergabe = 5300 - 5000 = 300.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ((select id from kennung where name = 'ka_umschliessend'),
        (select id from profil where name = 'anna'),
        '2025-02-28 22:00+01', '2025-04-01 02:00+02',
        5300, 5300, 5000, 5000, 300, '2025-04-01 02:05+02', false);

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

-- Der zweite Wareneingang liegt mit Lieferdatum UND Erfassung im August: Er
-- loest keinen Hinweis aus und ist der einzige, der im wareneingaenge-Array
-- des August-Berichts steht -- das Gegenstueck zu weg_august, dessen
-- Lieferdatum im Juli liegt. Erst mit ihm tragen lieferant_bezeichnung,
-- lieferdatum und summe_cent ueberhaupt jemals Daten.
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, erstellt_am)
values ((select id from kennung where name = 'weg_august2'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        '2025-08-10', 1200, '2025-08-10 09:00+02');
insert into public.wareneingang_position (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'weg_august2'), (select id from kennung where name = 'artikel2'),
        1, 12, 1200);
insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'artikel2'), 12, 'wareneingang',
        (select id from kennung where name = 'weg_august2'), (select id from profil where name = 'anna'),
        '2025-08-10 09:00+02');

-- ---------------------------------------------------------------------------
-- Die Zwischenuebergaben des August (F-57, schema_version 2). Vier Zeilen,
-- jede mit einer eigenen Aufgabe:
--
--   b1  ganz im August, gewoehnlich           zaehlt
--   b2  uebergeben 31.08., gebucht 01.09.     zaehlt, und loest Hinweis (d) aus
--   b3  nachgetragen, ganz im August          zaehlt, und loest Hinweis (e) aus
--   b4  Einlage OHNE uebergeben_am            zaehlt NICHT
--
-- b4 ist die Gegenprobe: Ohne sie bewiese die Summe nicht, dass sie wirklich
-- nur Uebergaben zaehlt und nicht jeden Bargeldvorgang des Monats.
-- ---------------------------------------------------------------------------

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                     gebucht_am, uebergeben_am, nachtraeglich)
values ('dddddddd-dddd-4ddd-8ddd-000000000232', 'entnahme', 4000,
        (select id from profil where name = 'anna'), 'Abendkasse',
        '2025-08-10 21:05+02', '2025-08-10 21:00+02', false),
       ('dddddddd-dddd-4ddd-8ddd-000000000233', 'entnahme', 1000,
        (select id from profil where name = 'anna'), 'Abendkasse',
        '2025-09-01 08:00+02', '2025-08-31 23:00+02', false),
       ('dddddddd-dddd-4ddd-8ddd-000000000234', 'entnahme', 500,
        (select id from profil where name = 'anna'), 'spaet bemerkt',
        '2025-08-25 10:00+02', '2025-08-20 19:00+02', true),
       ('dddddddd-dddd-4ddd-8ddd-000000000235', 'einlage', 9999,
        (select id from profil where name = 'anna'), 'Wechselgeld',
        '2025-08-12 18:00+02', null, false);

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
  900, 'umsatz_gesamt_cent stimmt mit dem August-Bon ueberein (2*350 + 1*200); die beiden Storno-Zeilen heben sich auf');

insert into tap (zeile) select is(
  (select sum((e ->> 'umsatz_cent')::bigint) from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel') e)::bigint,
  900::bigint,
  'die Summe von umsatz_artikel[].umsatz_cent stimmt mit umsatz_gesamt_cent ueberein');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'rohertrag_gesamt_cent')::integer,
  650, 'rohertrag_gesamt_cent = 2*(350-100) + 1*(200-50); die Storno-Zeilen heben sich auch hier auf');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'rohertrag_gesamt_unvollstaendig'),
  'false', 'rohertrag_gesamt_unvollstaendig ist false -- jede Position dieses Monats kennt ihren Einstandspreis');

-- Der Zugriff geht ueber die artikel_id und NICHT ueber den Index 0:
-- umsatz_artikel entsteht aus jsonb_agg OHNE order by, seine Reihenfolge ist
-- also nicht zugesichert, und seit dem zweiten Artikel waere ein Indexzugriff
-- eine Wette auf den Ausfuehrungsplan.
insert into tap (zeile) select is(
  (select e ->> 'artikel_groesse' from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel') e
    where e ->> 'artikel_id' = (select id::text from kennung where name = 'artikel')),
  '0,5 l', 'umsatz_artikel traegt artikel_groesse');

insert into tap (zeile) select is(
  (select e ->> 'preisliste_ist_standard' from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'umsatz_artikel') e
    where e ->> 'artikel_id' = (select id::text from kennung where name = 'artikel')),
  'true', 'umsatz_artikel traegt preisliste_ist_standard');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'rangliste_artikel' -> 0 ->> 'artikel_groesse'),
  '0,5 l', 'rangliste_artikel traegt ebenfalls artikel_groesse');

-- Hier IST der Index die Zusicherung: rangliste_artikel entsteht mit
-- `order by rang.menge desc`, und mit zwei Artikeln (Menge 2 und 1) wird die
-- Reihenfolge ueberhaupt erst beobachtbar.
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'rangliste_artikel' -> 0 ->> 'artikel_id'),
  (select id::text from kennung where name = 'artikel'),
  'die Rangliste beginnt mit dem Artikel der groesseren Menge (2)');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'rangliste_artikel' -> 1 ->> 'artikel_id'),
  (select id::text from kennung where name = 'artikel2'),
  'und der Artikel mit Menge 1 folgt dahinter -- order by menge desc, nicht die Einfuegereihenfolge');

-- weg_august hat lieferdatum 2025-07-28 (Juli), aber erstellt_am 2025-08-02
-- (August) -- genau der Fall, den R27 (v_von_tag/v_bis_tag aus p_monat statt
-- v_von::date/v_bis::date) trennen muss: der Bericht fuer 2025-08 filtert
-- wareneingaenge nach LIEFERDATUM, nicht nach erstellt_am, und muss die Zeile
-- deshalb HERAUSHALTEN -- waere ungefiltert v_von/v_bis (timestamptz)
-- verwendet worden, bliebe dieser Unterschied unbemerkt. Uebrig bleibt
-- weg_august2, das mit beiden Daten im August liegt.
insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge'),
  1, 'genau ein Wareneingang -- weg_august2 (Lieferdatum im August), nicht weg_august (Lieferdatum im Juli)');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge' -> 0 ->> 'wareneingang_id'),
  (select id::text from kennung where name = 'weg_august2'),
  'und es ist wirklich weg_august2 -- die Zeile mit dem Juli-Lieferdatum fehlt, nicht irgendeine');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge' -> 0 ->> 'lieferant_bezeichnung'),
  'zzz-test-August-Lieferant',
  'die Wareneingangszeile traegt den eingebetteten Lieferantennamen aus dem join (F-67, selbsttragend)');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge' -> 0 ->> 'lieferdatum'),
  '2025-08-10', 'sie traegt das Lieferdatum als Kalendertag');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') -> 'wareneingaenge' -> 0 ->> 'summe_cent')::integer,
  1200, 'und die Summe des Wareneingangs');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'bestandsveraenderung'),
  2, 'zwei Bestandsveraenderungen -- beide Wareneingangsbuchungen fallen nach erstellt_am in den August');

-- Wieder ueber die artikel_id statt ueber den Index: bestandsveraenderung
-- entsteht ebenfalls ohne `order by`.
insert into tap (zeile) select is(
  (select (e ->> 'menge_veraendert')::integer from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'bestandsveraenderung') e
    where e ->> 'artikel_id' = (select id::text from kennung where name = 'artikel')),
  20, 'die Bestandsveraenderung zeigt +20 Einheiten aus dem Juli-Wareneingang');

insert into tap (zeile) select is(
  (select (e ->> 'menge_veraendert')::integer from jsonb_array_elements(
     (select wert from antwort where schluessel = 'm1') -> 'bestandsveraenderung') e
    where e ->> 'artikel_id' = (select id::text from kennung where name = 'artikel2')),
  12, 'und +12 Einheiten aus dem August-Wareneingang');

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
  ((select wert from antwort where schluessel = 'm1') ->> 'schema_version')::integer,
  5, 'der Bericht traegt schema_version 5 -- seit F-57 zwei Teilsummen, seit 3.10 den Anlass je Abrechnung (310), seit 3.52 die Pauschalen (400), seit 3.80 Pfand, Leergut und Bezahlt der Einkaeufe (440)');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'uebergabe_abschluss_cent')::integer,
  700, 'uebergabe_abschluss_cent zaehlt nur ka_august -- die Korrektur betraf soll_cent, nicht uebergabe_cent');

-- 40,00 + 10,00 + 5,00. Die Einlage ueber 99,99 EUR ist NICHT dabei: Gezaehlt
-- wird, was in den Tresor ging, nicht was durch den Kasten lief.
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'uebergabe_zwischen_cent')::integer,
  5500, 'uebergabe_zwischen_cent zaehlt die drei Zwischenuebergaben und nicht die Einlage');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1') ->> 'uebergabe_summe_cent')::integer,
  6200, 'und uebergabe_summe_cent ist beides zusammen -- der Monat meldet jetzt ALLES, was in den Tresor ging (F-64)');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'zwischenuebergaben'),
  3, 'die Liste dazu nennt dieselben drei Vorgaenge');

-- Gegen die Profilzeile und nicht gegen einen literalen Namen: Der Testnutzer
-- heisst in dev, wie er heisst, und ein literaler Name waere eine zweite
-- Quelle, die beim ersten Umbenennen auseinanderliefe. Gemessen wird, dass
-- ueberhaupt ein Name mitkommt -- der Bericht ist selbsttragend (F-67), er
-- wird spaeter aus bericht_daten gedruckt und kann dann nicht mehr joinen.
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'm1')
     -> 'zwischenuebergaben' -> 0 ->> 'person'),
  (select anzeigename from public.nutzer_profil
    where id = (select id from profil where name = 'anna')),
  'mit dem Namen der uebergebenden Person');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'm1') -> 'hinweise'),
  5, 'fuenf Hinweissaetze: Wareneingang, Kassenabschluss-Monatsgrenze, Storno-Paare und die beiden zur Zwischenuebergabe');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'zwischendurch in den Tresor ging, in einem anderen Kalendermonat gebucht'),
  'ein Hinweissatz nennt die Uebergabe vom 31.08., die erst am 01.09. gebucht wurde');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'zwischendurch in den Tresor ging, nachgetragen; es zählt in keine Abrechnung'),
  'und einer den Nachtrag, der in keinem Kassenabschluss dieses Monats steckt');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'Mindestens ein Einkauf wurde in einem anderen Kalendermonat erfasst, als sein Einkaufsdatum liegt'),
  'ein Hinweissatz nennt den Einkauf (frueher Wareneingang) mit seinem Einkaufsdatum');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'Mindestens eine Abrechnung überschreitet'),
  'ein Hinweissatz nennt den grenzueberschreitenden Kassenabschluss -- die Reihenfolge der union all darf hier keine Rolle spielen');

-- Der Satz muss RICHTUNGSNEUTRAL sein: Beide Paare loesen ihn aus, einmal mit
-- dem Gegenbon im August und einmal mit dem Verkauf im August. Ein Satz, der
-- von einem "Storno dieses Zeitraums" spraeche, waere fuer das zweite Paar
-- falsch -- die Regex bindet deshalb an den neuen Wortlaut.
insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'm1') -> 'hinweise') h
           where h ~ 'Rücknahme und der Verkauf, den sie zurücknimmt, liegen in verschiedenen Kalendermonaten'),
  'ein Hinweissatz nennt das Storno-Paar ohne eine Richtung zu behaupten');

-- ---------------------------------------------------------------------------
-- Wiederholung MIT DERSELBEN Kennung (verlorene Antwort simuliert): liefert
-- bereits_gebucht = true, verlangt KEINE Begruendung, legt KEINE Fassung 2 an.
--
-- DER FASSUNG-1-WETTLAUF SELBST (Fix-Runde 1: zwei GLEICHZEITIGE Sendungen
-- derselben Kennung, eine wartet auf den Advisory-Lock der anderen) laesst
-- sich in einer einzelnen, mit rollback endenden Transaktion NICHT
-- nachstellen -- derselbe Grund, aus dem SK055
-- (kassenabschluss_korrigieren) ohne eigenen Fall bleibt: pgTAP braeuchte
-- dafuer eine ZWEITE Sitzung, die zwischen dem Lock-Erwerb und dem Commit
-- dieser einen Sendung dazwischenfunkt. Was hier PRUEFBAR bleibt, ist die
-- sequentielle Wiederholung -- derselbe Nachschlag, der den Wettlauf
-- schliesst, traegt auch diesen Fall. Der SK103-PFAD gehoert NICHT in diese
-- Aufzaehlung: Er braucht keine zweite Sitzung und hat weiter unten einen
-- eigenen Fall (siehe Kopfkommentar).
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

-- Fassung 3 des Rumpfs: DIE OBERGRENZE MISST DEN GETRIMMTEN WERT, wie die
-- Untergrenze es schon immer tat. Tausend Zeichen plus drei Leerzeichen sind
-- getrimmt genau tausend und damit gueltig; in Fassung 1 und 2 mass die
-- Obergrenze p_begruendung und wies dieselbe Begruendung mit SK102 ab,
-- obwohl der gespeicherte Wert gueltig gewesen waere.
do $fassung3_rand$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(
      (select id from kennung where name = 'm1_v3'), '2025-08', repeat('x', 1000) || '   ');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fassung3_rand', code);
end
$fassung3_rand$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fassung3_rand'), 'ok',
  'tausend Zeichen plus Leerraum sind getrimmt genau tausend und gehen durch');

insert into tap (zeile) select is(
  (select pg_catalog.length(begruendung) from public.monatsabschluss
    where id = (select id from kennung where name = 'm1_v3')),
  1000, 'gespeichert wird der getrimmte Wert — Pruefung und Speicherung messen dasselbe');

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

-- ---------------------------------------------------------------------------
-- Der umschliessende Kassenabschluss (Fassung 3 des Rumpfs): Maerz 2025 hat
-- keinen eigenen Abschluss und keine Buchung, wird aber von ka_umschliessend
-- ueberspannt. Genau hier schwieg das fruehere Entweder-oder.
-- ---------------------------------------------------------------------------

do $umschliessend$
declare
  code text;
  v_antwort jsonb;
begin
  set local role authenticated;
  begin
    select public.monatsabschluss_buchen((select id from kennung where name = 'm_umschliessend'), '2025-03')
      into v_antwort;
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('umschliessend', code);
  if code = 'ok' then
    insert into antwort values ('umschliessend', v_antwort);
  end if;
end
$umschliessend$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'umschliessend'), 'ok',
  'der Maerz-Bericht wird erzeugt, obwohl kein Abschluss in ihm beginnt');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'umschliessend') -> 'kassenabschluesse'),
  0, 'ka_umschliessend steht NICHT im Array -- zugeordnet wird nach zeitraum_von, und der liegt im Februar');

insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'umschliessend') -> 'hinweise'),
  1, 'genau ein Hinweissatz im Maerz -- der umschliessende Abschluss, sonst nichts');

insert into tap (zeile) select ok(
  exists (select 1 from jsonb_array_elements_text(
            (select wert from antwort where schluessel = 'umschliessend') -> 'hinweise') h
           where h ~ 'Abrechnung überschreitet die Monatsgrenze. Ihr erwarteter Betrag'),
  'und es ist der (a)-Satz: ein Abschluss, der VOR dem Monat beginnt und NACH ihm endet, wird jetzt benannt statt verschwiegen');

-- ---------------------------------------------------------------------------
-- SK103: die (monat, version)-Kollision am RPC vorbei. Ein before-insert-
-- Zeilentrigger pflanzt unmittelbar vor dem Insert der Funktion eine Zeile mit
-- gleichem (monat, version) und ANDERER id -- der Funktions-Insert laeuft dann
-- nicht in den id-Arbiter (on conflict (id) do nothing), sondern in den
-- eindeutigen Index monatsabschluss_monat_version_eindeutig, und der Handler
-- uebersetzt ihn in SK103. Die Wache pg_trigger_depth() > 1 verhindert, dass
-- die gepflanzte Zeile den Trigger erneut ausloest.
--
-- Trigger und Funktion entstehen und verschwinden INNERHALB dieser
-- Transaktion (der abschliessende rollback naehme sie ohnehin mit); der
-- Aufruf selbst laeuft als Anna, wie jeder andere in dieser Datei. 2025-07 ist
-- nach der Praeambel leer, die gepflanzte Zeile traegt also version 1 und
-- braucht keine Begruendung.
-- ---------------------------------------------------------------------------

create function public.zzz_test_kollision() returns trigger
language plpgsql
as $zzz$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
  values (gen_random_uuid(), new.monat, new.version, new.nutzer_id, '{}'::jsonb);
  return new;
end
$zzz$;

create trigger zzz_test_kollision before insert on public.monatsabschluss
  for each row execute function public.zzz_test_kollision();

do $sk103$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.monatsabschluss_buchen(gen_random_uuid(), '2025-07');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('sk103', code);
end
$sk103$;

drop trigger zzz_test_kollision on public.monatsabschluss;
drop function public.zzz_test_kollision();

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'sk103'), 'SK103',
  'eine (monat, version)-Kollision am RPC vorbei wird zu SK103 und nicht zu einem rohen englischen 23505');

insert into tap (zeile) select is(
  (select count(*)::integer from public.monatsabschluss where monat = '2025-07'),
  0, 'und die gepflanzte Zeile ist mit dem Re-Raise aus dem Handler-Block zurueckgenommen -- kein halber Schreibvorgang bleibt stehen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
