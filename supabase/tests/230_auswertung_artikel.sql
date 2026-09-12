-- ---------------------------------------------------------------------------
-- private.auswertung_artikel und die zwei oeffentlichen Lesehuellen
-- auswertung_artikel_je_preisliste / auswertung_artikel_je_artikel
-- (F-60, F-61, F-62, Etappe 11).
--
-- DEV-DATEN-UNABHAENGIGKEIT: Jede Zaehlung filtert ausdruecklich auf die
-- KENNUNGEN DIESER DATEI (pils/cola/wasser) statt auf eine absolute Zahl ueber
-- den ganzen Zeitraum — echte Bons aus dev duerften sonst mitzaehlen und die
-- Datei liesse sich nicht mehr gegen eine frische Datenbank UND gegen dev mit
-- Testdaten gleichermassen fuehren. Aus demselben Grund kommen die Bonnummern
-- aus private.naechste_bonnummer(private.bon_jahr(...)) und nicht aus
-- frei erfundenen Zahlen: bon_nummer_je_jahr ist ein echter eindeutiger Index
-- gegen die Bons in dev (Praezedenz 160_rpc_bon_stornieren.sql). Die Aufrufe
-- laufen dabei ALS EIGENTUEMER, vor jedem Rollenwechsel — private.naechste_bonnummer
-- bekommt in ihrer eigenen Migration ausdruecklich KEIN Grant.
--
-- DIE FENSTERKANTE (Wasser): Ein Gegenbon INNERHALB des Abfragefensters kann
-- ein Original AUSSERHALB davon stornieren — SK030 in bon_stornieren erlaubt
-- bis zu sieben Tage Abstand. private.auswertung_artikel sieht dann nur die
-- Haelfte des Vorgangs und zeigt die negative Menge als EIGENE Zeile, statt sie
-- zu verstecken. Das ist dokumentiertes Verhalten (siehe Designentwurf,
-- Entscheidung zur Fensterrand-Behandlung) und keine Luecke — ein eigener
-- dritter Artikel (wasser) haelt diesen Fall von den Pils/Standard-Zusicherungen
-- fern, die sonst mitrutschen wuerden.
--
-- REIHENFOLGE DER ROLLENSIMULATION: Anna traegt im Seed die Rolle benutzer.
-- Die SK002-Faelle (beide Huellen) laufen deshalb ZUERST, noch als benutzer.
-- Erst DANACH kommt Bernd (verwalter, aber aktiv = false) fuer SK001 auf
-- beiden Huellen — die Sperre schlaegt VOR jeder Rollenpruefung zu (F-03).
-- Annas Befoerderung zu verwalter steht bewusst NACH beiden Guard-Bloecken:
-- Die SK100-Faelle (ungueltiger Zeitraum) brauchen die Rolle verwalter, sonst
-- griffe SK002 zuerst und die Zusicherung pruefte den falschen Guard-Schritt.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch der Erfolgsfall der Verdichtung — ein nackter Aufruf, der wirft, braeche
-- die Transaktion der ganzen Datei ab und naehme jede TAP-Zeile mit. Verglichen
-- wird ausschliesslich ueber sqlstate, nie ueber den Meldungstext (README).
--
-- FIX ROUND 1 (Review): auswertung_artikel_je_preisliste stand vorher nur in
-- Fehlerfaellen im Test — kein Lauf sah je eine Zeile ihres Erfolgswegs.
-- $je_preisliste$ (nach der Verwalter-Befoerderung, vor $verdichtung$) holt
-- das nach. Cola/Sommerfest (bon_c/bon_d) ist die MISCHGRUPPE, die FILTER
-- (rohertrag_cent) von bool_or (rohertrag_unvollstaendig) trennt: eine
-- bekannte und eine unbekannte Position in derselben Gruppe. Cola/Standard
-- bleibt davon unberuehrt und behaelt seine eigene, unveraenderte Zusicherung.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- kennung bekommt bewusst KEIN grant an authenticated: kein Aufruf in dieser
-- Datei liest sie waehrend `set local role authenticated` aktiv ist — jeder
-- Aufruf unter Rollen-Guard nimmt nur Zeitliterale, jede Kennungsaufloesung
-- passiert ausserhalb der Rollensimulation, wo die Login-Rolle (Eigentuemerin
-- von kennung) ohnehin liest.
create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',        '11111111-1111-4111-8111-000000000001'),
  ('pils',             '22222222-2222-4222-8222-000000000001'),
  ('cola',             '22222222-2222-4222-8222-000000000002'),
  ('wasser',           '22222222-2222-4222-8222-000000000003'),
  ('standard',         '44444444-4444-4444-8444-000000000001'),
  ('sommerfest',       '55555555-5555-4555-8555-000000000010'),
  ('bon_a',            '88888888-8888-4888-8888-000000000010'),
  ('bon_b',            '88888888-8888-4888-8888-000000000011'),
  ('bon_storno',       '88888888-8888-4888-8888-000000000012'),
  ('bon_ausserhalb',   '88888888-8888-4888-8888-000000000013'),
  ('wasser_original',  '88888888-8888-4888-8888-000000000014'),
  ('wasser_gegenbon',  '88888888-8888-4888-8888-000000000015'),
  ('bon_c',            '88888888-8888-4888-8888-000000000016'),
  ('bon_d',            '88888888-8888-4888-8888-000000000017');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Getraenke');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'pils'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'cola'), 'zzz-test-Cola', '0,33 l',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'wasser'), 'zzz-test-Wasser', '0,5 l',
        (select id from kennung where name = 'kategorie'));

-- Eine Sonderliste "nur manuell" (kein Zeitfenster, keine Regel) reicht fuer
-- diese Datei: die Gruppierung braucht nur eine ZWEITE preisliste_id, nicht
-- eine echte Aufloesung ueber private.aktive_preisliste.
insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'sommerfest'), 'zzz-test-Sommerfest');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- bon_a (Standardliste, 20:00): Pils bekannt bepreist, Cola OHNE Einstandspreis.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_a'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 20:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        1030, '2026-09-05 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_a'), (select id from kennung where name = 'pils'),
        2, 350, 80),
       ((select id from kennung where name = 'bon_a'), (select id from kennung where name = 'cola'),
        1, 330, null);

-- bon_b (Sonderliste "Sommerfest", 21:00): Pils zum Sonderpreis, bekannt bepreist.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_b'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 21:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'sommerfest'),
        900, '2026-09-05 21:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_b'), (select id from kennung where name = 'pils'),
        3, 300, 80);

-- Storno EINER Pils-Position aus bon_a, noch innerhalb des Fensters (22:00) —
-- prueft die Netto-Menge ueber Storno hinweg.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values ((select id from kennung where name = 'bon_storno'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 22:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        -350, '2026-09-05 22:00:00+02',
        (select id from kennung where name = 'bon_a'), true);
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_storno'), (select id from kennung where name = 'pils'),
        -1, 350, 80);

-- Ausserhalb des Abfragefensters (07.09., zwei Tage spaeter) — darf in keiner
-- Zusicherung unten auftauchen.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_ausserhalb'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-07 20:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        350, '2026-09-07 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_ausserhalb'), (select id from kennung where name = 'pils'),
        1, 350, 80);

-- Wasser: das Original liegt VOR dem Fenster (03.09.), der Gegenbon DARIN
-- (05.09. 23:30) — die Fensterrand-Zusicherung unten.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'wasser_original'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-03 20:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        250, '2026-09-03 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'wasser_original'), (select id from kennung where name = 'wasser'),
        1, 250, 80);

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values ((select id from kennung where name = 'wasser_gegenbon'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 23:30:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        -250, '2026-09-05 23:30:00+02',
        (select id from kennung where name = 'wasser_original'), true);
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'wasser_gegenbon'), (select id from kennung where name = 'wasser'),
        -1, 250, 80);

-- Cola/Sommerfest: ZWEI Positionen in derselben Gruppe, EINE mit bekanntem,
-- EINE mit unbekanntem Einstandspreis — der einzige Fall, in dem FILTER
-- (rohertrag_cent) und bool_or (rohertrag_unvollstaendig) auseinanderlaufen
-- MUESSEN: die Summe bleibt ueber die bekannte Zeile berechnet, waehrend das
-- Flag trotzdem die Luecke meldet. Cola/Standard (bon_a, oben) bleibt dabei
-- unangetastet und behaelt seine eigene Zusicherung (einziger, unbekannter
-- Preis, Rohertrag NULL) — bewusst zwei verschiedene Gruppen desselben
-- Artikels mit unterschiedlichem Vollstaendigkeitsbild.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_c'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 21:10:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'sommerfest'),
        660, '2026-09-05 21:10:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_c'), (select id from kennung where name = 'cola'),
        2, 330, 60);

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_d'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 21:20:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'sommerfest'),
        330, '2026-09-05 21:20:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon_d'), (select id from kennung where name = 'cola'),
        1, 330, null);

-- ---------------------------------------------------------------------------
-- private.auswertung_artikel: fuenf Zeilen im Fenster [05.09. 00:00, 06.09. 00:00).
-- (Pils/Standard, Cola/Standard, Pils/Sommerfest, Wasser/Standard,
-- Cola/Sommerfest — die fuenfte kommt aus dem Fall oben.)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select count(*)::integer from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id in (select id from kennung where name in ('pils', 'cola', 'wasser'))),
  5, 'fuenf (Artikel, Preisliste)-Zeilen: Pils/Standard, Cola/Standard, Pils/Sommerfest, Wasser/Standard, Cola/Sommerfest');

insert into tap (zeile) select is(
  (select menge from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  1::bigint, 'Pils/Standard: 2 verkauft, 1 storniert -> Netto 1');

insert into tap (zeile) select is(
  (select umsatz_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  350::bigint, 'Pils/Standard: 2*350 - 1*350 = 350');

insert into tap (zeile) select is(
  (select rohertrag_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  270::bigint, 'Pils/Standard: 2*(350-80) - 1*(350-80) = 270');

-- Ab dieser Fix-Runde traegt Cola ZWEI Gruppen (Standard und Sommerfest,
-- siehe die Mischgruppe weiter unten) — beide folgenden Zusicherungen
-- filtern deshalb zusaetzlich auf preisliste_id, sonst liefert die scalare
-- Unterabfrage 21000 (mehr als eine Zeile).
insert into tap (zeile) select ok(
  (select rohertrag_cent is null from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')
      and preisliste_id = (select id from kennung where name = 'standard')),
  'Cola/Standard: einziger Einstandspreis ist NULL -> Rohertrag NULL, nicht 0');

insert into tap (zeile) select ok(
  (select rohertrag_unvollstaendig from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')
      and preisliste_id = (select id from kennung where name = 'standard')),
  'Cola/Standard traegt rohertrag_unvollstaendig = true');

insert into tap (zeile) select is(
  (select umsatz_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  900::bigint, 'Pils/Sommerfest bleibt eine eigene Zeile, getrennt von Pils/Standard');

insert into tap (zeile) select ok(
  (select preisliste_ist_standard from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  'Pils/Standard traegt preisliste_ist_standard = true');

insert into tap (zeile) select ok(
  not (select preisliste_ist_standard from private.auswertung_artikel(
     '2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  'Pils/Sommerfest traegt preisliste_ist_standard = false');

insert into tap (zeile) select is(
  (select count(*)::integer from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'wasser')),
  1, 'Wasser bildet GENAU eine Zeile — nur der Gegenbon faellt ins Fenster, das Original liegt davor');

insert into tap (zeile) select is(
  (select menge from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'wasser')),
  -1::bigint, 'Wasser/Standard zeigt die negative Menge des Gegenbons als EIGENE Zeile — das Original liegt ausserhalb des Fensters und netzt sich nicht heraus');

insert into tap (zeile) select ok(
  (select rohertrag_cent is not null and rohertrag_unvollstaendig
     from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  'Cola/Sommerfest: eine bekannte und eine unbekannte Position in derselben Gruppe — rohertrag_cent bleibt ueber die bekannte Zeile berechnet UND rohertrag_unvollstaendig meldet trotzdem die Luecke (FILTER und bool_or laufen hier bewusst auseinander)');

insert into tap (zeile) select is(
  (select rohertrag_cent from private.auswertung_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02')
    where artikel_id = (select id from kennung where name = 'cola')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  540::bigint, 'Cola/Sommerfest: FILTER zaehlt nur die bekannte Zeile, 2*(330-60) = 540');

-- ---------------------------------------------------------------------------
-- Form und Rechte der beiden oeffentlichen Huellen und der internen Funktion.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is_definer('public', 'auswertung_artikel_je_preisliste',
  array['timestamptz', 'timestamptz'],
  'sie ist security definer — bon_position.einstandspreis_cent ist authenticated sonst nicht zugaenglich');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'auswertung_artikel_je_preisliste'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.auswertung_artikel_je_preisliste(timestamptz,timestamptz)', 'EXECUTE'),
  'authenticated darf auswertung_artikel_je_preisliste aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_artikel_je_preisliste(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_artikel_je_preisliste NICHT ausfuehren');

insert into tap (zeile) select is_definer('public', 'auswertung_artikel_je_artikel',
  array['timestamptz', 'timestamptz'],
  'sie ist security definer — aus demselben Grund wie die andere Huelle');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'auswertung_artikel_je_artikel'),
  'und setzt search_path = '''' ebenso');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.auswertung_artikel_je_artikel(timestamptz,timestamptz)', 'EXECUTE'),
  'authenticated darf auswertung_artikel_je_artikel aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_artikel_je_artikel(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_artikel_je_artikel NICHT ausfuehren');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.auswertung_artikel(timestamptz,timestamptz)', 'EXECUTE'),
  'authenticated darf private.auswertung_artikel NICHT direkt ausfuehren — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'private.auswertung_artikel(timestamptz,timestamptz)', 'EXECUTE'),
  'anon ebensowenig');

-- ---------------------------------------------------------------------------
-- Ergebnistabellen fuer die Rollensimulation — mit Grant, sonst scheitert ein
-- Schreibzugriff unter authenticated an 42501 auf pg_temp (README).
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table verdichtet_ergebnis (
  artikel_id uuid, artikel_bezeichnung text, artikel_groesse text,
  menge bigint, umsatz_cent bigint, rohertrag_cent bigint, rohertrag_unvollstaendig boolean);
grant insert, select on verdichtet_ergebnis to authenticated;

create temporary table je_preisliste_ergebnis (
  artikel_id uuid, artikel_bezeichnung text, artikel_groesse text,
  preisliste_id uuid, preisliste_bezeichnung text, preisliste_ist_standard boolean,
  menge bigint, umsatz_cent bigint, rohertrag_cent bigint, rohertrag_unvollstaendig boolean);
grant insert, select on je_preisliste_ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- SK002: Anna traegt hier noch die Seed-Rolle benutzer. Beide Huellen, denn
-- der Brief testete urspruenglich nur eine davon.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_je_artikel_benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_je_artikel_benutzer', code);
end
$anna_je_artikel_benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_je_artikel_benutzer'), 'SK002',
  'Anna (Rolle benutzer) bekommt SK002 auf auswertung_artikel_je_artikel, keine Teilzahl');

do $anna_je_preisliste_benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_je_preisliste_benutzer', code);
end
$anna_je_preisliste_benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_je_preisliste_benutzer'), 'SK002',
  'und ebenso auf auswertung_artikel_je_preisliste');

-- ---------------------------------------------------------------------------
-- SK001: der gesperrte Verwalter. Bernd bekommt die Rolle verwalter UND
-- bleibt deaktiviert — beides ist noetig, siehe 150_/196_: die Rolle WAERE
-- ausreichend, gesperrt ist er trotzdem, private.aktuelle_rolle() liefert
-- NULL. Auf BEIDEN Huellen, in dieser Transaktion angehoben, faellt mit dem
-- rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd_je_preisliste$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_je_preisliste', code);
end
$bernd_je_preisliste$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_je_preisliste'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 auf auswertung_artikel_je_preisliste und NICHT SK002 (F-03)');

do $bernd_je_artikel$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_je_artikel', code);
end
$bernd_je_artikel$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_je_artikel'), 'SK001',
  'und ebenso auf auswertung_artikel_je_artikel');

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN. Erst jetzt, NACH den beiden Guard-Bloecken oben,
-- die ausdruecklich die Rolle benutzer bzw. den gesperrten Verwalter brauchen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- SK100: erst als Verwalterin pruefbar, sonst griffe SK002 zuerst.
-- ---------------------------------------------------------------------------

do $anna_von_bis$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste('2026-09-06 00:00+02', '2026-09-05 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_von_bis', code);
end
$anna_von_bis$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_von_bis'), 'SK100',
  'von >= bis meldet SK100');

do $anna_leer$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_preisliste(null, '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_leer', code);
end
$anna_leer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_leer'), 'SK100',
  'fehlendes von meldet ebenfalls SK100');

do $anna_von_bis_je_artikel$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_artikel_je_artikel('2026-09-06 00:00+02', '2026-09-05 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_von_bis_je_artikel', code);
end
$anna_von_bis_je_artikel$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_von_bis_je_artikel'), 'SK100',
  'von >= bis meldet SK100 auch auf auswertung_artikel_je_artikel — der Brief testete das nur auf der anderen Huelle');

-- ---------------------------------------------------------------------------
-- auswertung_artikel_je_preisliste auf dem ERFOLGSWEG: bislang stand die
-- Huelle nur in Fehlerfaellen im Test (SK001/SK002/SK100 oben). Die Migration
-- baut sie mit `return query select z.<jede Spalte einzeln> from
-- private.auswertung_artikel(...) z` zusammen, EXPLIZIT und nicht ueber
-- `select *` — zwei unabhaengig deklarierte returns-table-Listen, bei denen
-- ein spaeteres Vertauschen zweier text-Spalten in einer der beiden Listen
-- sonst still unter falschem Namen durchliefe, ohne dass eine Fehlermeldung
-- entstuende. Die Zusicherungen unten lesen deshalb NICHT die private
-- Funktion direkt, sondern die oeffentliche Huelle, und pruefen
-- preisliste_ist_standard, einen konkreten umsatz_cent-Wert und die
-- Zeilenzahl noch einmal an dieser Stelle.
-- ---------------------------------------------------------------------------

do $je_preisliste$
declare code text;
begin
  set local role authenticated;
  begin
    insert into je_preisliste_ergebnis
      select * from public.auswertung_artikel_je_preisliste('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('je_preisliste', code);
end
$je_preisliste$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'je_preisliste'), 'ok',
  'die Verwalterin ruft auswertung_artikel_je_preisliste erfolgreich auf');

insert into tap (zeile) select is(
  (select count(*)::integer from je_preisliste_ergebnis
    where artikel_id in (select id from kennung where name in ('pils', 'cola', 'wasser'))),
  5, 'die oeffentliche Huelle liefert dieselben fuenf Zeilen wie private.auswertung_artikel');

insert into tap (zeile) select ok(
  (select preisliste_ist_standard from je_preisliste_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'standard')),
  'ueber die Huelle: Pils/Standard traegt preisliste_ist_standard = true');

insert into tap (zeile) select ok(
  not (select preisliste_ist_standard from je_preisliste_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  'ueber die Huelle: Pils/Sommerfest traegt preisliste_ist_standard = false');

insert into tap (zeile) select is(
  (select umsatz_cent from je_preisliste_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')
      and preisliste_id = (select id from kennung where name = 'sommerfest')),
  900::bigint, 'ueber die Huelle: Pils/Sommerfest traegt umsatz_cent = 900 — keine Spalte ist beim Zusammenfuegen verrutscht');

-- ---------------------------------------------------------------------------
-- Artikelweise Verdichtung (F-61/F-62): Pils summiert ueber BEIDE Preislisten.
-- ---------------------------------------------------------------------------

do $verdichtung$
declare code text;
begin
  set local role authenticated;
  begin
    insert into verdichtet_ergebnis
      select * from public.auswertung_artikel_je_artikel('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('verdichtung', code);
end
$verdichtung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verdichtung'), 'ok',
  'die Verwalterin ruft auswertung_artikel_je_artikel erfolgreich auf');

insert into tap (zeile) select is(
  (select menge from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  4::bigint, 'Pils verdichtet: 1 (Standard) + 3 (Sommerfest) = 4');

insert into tap (zeile) select is(
  (select umsatz_cent from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  1250::bigint, 'Pils verdichtet: 350 (Standard) + 900 (Sommerfest) = 1250');

insert into tap (zeile) select is(
  (select rohertrag_cent from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  930::bigint, 'Pils verdichtet: 270 + 660 = 930');

insert into tap (zeile) select ok(
  not (select rohertrag_unvollstaendig from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'pils')),
  'Pils verdichtet: beide Zeilen hatten einen bekannten Einstandspreis -> vollstaendig');

insert into tap (zeile) select ok(
  (select rohertrag_unvollstaendig from verdichtet_ergebnis
    where artikel_id = (select id from kennung where name = 'cola')),
  'Cola verdichtet: bleibt unvollstaendig');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
