-- ---------------------------------------------------------------------------
-- public.kassieren — und damit die Abnahme von Etappe 3.
--
-- Der Plan nennt drei Kriterien, die "wirklich etwas beweisen". Sie stehen
-- hier woertlich als Zusicherung:
--
--   1. Derselbe Aufruf mit derselben Kennung zweimal erzeugt GENAU EINEN Bon —
--      nachgezaehlt, nicht erschlossen.
--   2. Ein direkter insert in bon_position mit Benutzer-Token wird abgelehnt.
--   3. Ein absichtlich fehlerhafter Aufruf hinterlaesst KEINE halb geschriebene
--      Bewegung.
--
-- Deshalb laeuft fast alles hier unter `set local role authenticated` mit
-- Annas Anspruechen — nicht als Eigentuemer. Ein Test, der die RPC als
-- postgres aufruft, prueft die Guards ueberhaupt nicht: Sie haengen an
-- auth.uid().
--
-- ALLE VERKAUFSZEITPUNKTE SIND RELATIV ZU now(). Das ist keine Stilfrage:
-- kassieren weist mit SK030 ab, was mehr als sieben Tage zurueckliegt. Feste
-- Zeitpunkte wuerden also sieben Tage nach dem Schreiben dieser Datei
-- schlagartig SK030 werfen — und weil die Aufrufe ausserhalb der DO-Bloecke
-- roh dastehen, braeche die Transaktion der ganzen Datei ab: keine einzige
-- TAP-Zeile, alle Abnahmekriterien der Etappe auf einmal weg, ohne dass sich
-- am Code etwas geaendert haette. Worauf die Zusicherungen beruhen, ist
-- ausschliesslich die relative Lage der Zeitpunkte zueinander.
--
-- DIE DATEI LEERT DIE KASSENTABELLEN. Ihr Abschluss fuer den F-19-Test spannt
-- now() - 2 days bis now() - 1 day, und dieses Fenster GLEITET mit. Am
-- 10.09.2026 um 22:41 CEST wanderte es ueber den echten, gegengezeichneten
-- Abschluss, den die Handabnahme der Etappe 8 in dev hinterlassen hat: Die
-- Ausschlussbedingung kassenabschluss_zeitraeume_ueberlappen_nicht warf 23P01,
-- die Transaktion der ganzen Datei brach ab, und dreiundsechzig Zusicherungen
-- verschwanden, ohne dass sich am Code etwas geaendert haette. Wer relativ
-- baut, teilt sich den Schluesselraum mit echten Daten und muss ihn raeumen.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger ab,
-- und die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190 und 192 bis 196.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000001'),
  ('pils',          '22222222-2222-4222-8222-000000000001'),
  ('cola',          '22222222-2222-4222-8222-000000000002'),
  ('ohne_preis',    '22222222-2222-4222-8222-000000000003'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('sonderliste',   '44444444-4444-4444-8444-000000000002'),
  ('bon_eins',      '88888888-8888-4888-8888-000000000010'),
  ('bon_doppelt',   '88888888-8888-4888-8888-000000000011'),
  ('bon_summe',     '88888888-8888-4888-8888-000000000012'),
  ('bon_liste',     '88888888-8888-4888-8888-000000000013'),
  ('bon_zeit',      '88888888-8888-4888-8888-000000000014'),
  ('bon_kaputt',    '88888888-8888-4888-8888-000000000015'),
  ('bon_nachtr',    '88888888-8888-4888-8888-000000000016'),
  ('bon_bernd',     '88888888-8888-4888-8888-000000000017'),
  ('bon_leer',      '88888888-8888-4888-8888-000000000018'),
  ('bon_deaktiv',   '88888888-8888-4888-8888-000000000020'),
  ('abschluss',     'bbbbbbbb-bbbb-4bbb-8bbb-000000000010');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

insert into public.artikel (id, bezeichnung, kategorie_id, einkaufspreis_cent)
values ((select id from kennung where name = 'pils'), 'zzz-test-Pils',
        (select id from kennung where name = 'kategorie'), 80),
       ((select id from kennung where name = 'cola'), 'zzz-test-Cola',
        (select id from kennung where name = 'kategorie'), 60),
       -- Ohne Einkaufspreis: NULL bedeutet unbekannt, nicht 0 (F-62).
       ((select id from kennung where name = 'ohne_preis'), 'zzz-test-Wasser',
        (select id from kennung where name = 'kategorie'), null);

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'sonderliste'), 'zzz-test-Festpreise');

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'pils'), 350, '2026-08-01 00:00+02'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'cola'), 330, '2026-08-01 00:00+02');
-- zzz-test-Wasser bekommt absichtlich KEINEN Preis.

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'kassieren',
  array['uuid', 'jsonb', 'timestamp with time zone', 'uuid', 'integer'],
  'public.kassieren existiert mit der geplanten Signatur');

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassieren'),
  'kassieren ist security definer — sonst kaeme sie an keine Buchungstabelle');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'kassieren'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.kassieren(uuid,jsonb,timestamptz,uuid,integer)', 'EXECUTE'),
  'authenticated darf sie aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon',
    'public.kassieren(uuid,jsonb,timestamptz,uuid,integer)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

-- ---------------------------------------------------------------------------
-- Der Regelfall, unter Annas Token
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

set local role authenticated;
insert into ergebnis values ('eins', public.kassieren(
  '88888888-8888-4888-8888-000000000010',
  '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":2},
    {"artikel_id":"22222222-2222-4222-8222-000000000002","menge":1}]'::jsonb,
  now() - interval '2 hours'));
reset role;

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'eins'), 1030,
  'die Summe rechnet der Server: 2 x 350 + 1 x 330 = 1030 Cent');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'eins'), false,
  'der erste Aufruf meldet bereits_gebucht = false');

-- Gegen denselben Anker gerechnet, nicht gegen eine feste Jahreszahl: 2026
-- fest verdrahtet faellt am 01.01.2027 um. Dass Berlin und nicht UTC gerechnet
-- wird, unterscheidet ohnehin erst 030_bon.sql — dort liegt der Fall am
-- 31.12. um 23:30 UTC.
insert into tap (zeile) select is(
  (select (wert ->> 'jahr')::integer from ergebnis where schluessel = 'eins'),
  extract(year from ((now() - interval '2 hours') at time zone 'Europe/Berlin'))::integer,
  'das Bonjahr kommt aus kassiert_am in Europe/Berlin');

insert into tap (zeile) select ok(
  (select (wert ->> 'nummer')::bigint > 0 from ergebnis where schluessel = 'eins'),
  'und eine Bonnummer ist vergeben');

insert into tap (zeile) select is(
  (select b.preisliste_id from public.bon b where b.id = '88888888-8888-4888-8888-000000000010'),
  (select id from kennung where name = 'standardliste'),
  'gebucht wurde mit der Standardliste — die Aufloesung macht der Server (F-45)');

insert into tap (zeile) select is(
  (select bp.einstandspreis_cent from public.bon_position bp
    where bp.bon_id = '88888888-8888-4888-8888-000000000010'
      and bp.artikel_id = '22222222-2222-4222-8222-000000000001'),
  80,
  'der Einstandspreis ist am Bon eingefroren (F-13, F-62)');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), -2,
  'der Bestand ist um zwei gesunken und darf negativ werden (F-18, F-35)');

insert into tap (zeile) select is(
  (select bb.menge from public.bestand_bewegung bb
    where bb.bon_id = '88888888-8888-4888-8888-000000000010'
      and bb.artikel_id = '22222222-2222-4222-8222-000000000001'), -2,
  'die Bewegung traegt das umgekehrte Vorzeichen der Bonposition');

insert into tap (zeile) select is(
  (select bb.typ::text from public.bestand_bewegung bb
    where bb.bon_id = '88888888-8888-4888-8888-000000000010'
      and bb.artikel_id = '22222222-2222-4222-8222-000000000002'), 'verkauf',
  'und den Typ verkauf');

insert into tap (zeile) select is(
  (select b.nachtraeglich from public.bon b where b.id = '88888888-8888-4888-8888-000000000010'),
  false,
  'der Bon ist nicht nachtraeglich — sein Zeitpunkt liegt in keinem abgeschlossenen Zeitraum');

-- Die aufgeschobenen Pruefungen aus 030 und die Summenzusage aus N-04
-- bestaetigen den Vorgang gemeinsam.
insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'Bon, Positionen und Bewegungen bestehen zusammen die Vollstaendigkeitspruefung (N-04)');
set constraints all deferred;

-- ---------------------------------------------------------------------------
-- ABNAHMEKRITERIUM 1: dieselbe Kennung zweimal, genau ein Bon
-- ---------------------------------------------------------------------------

set local role authenticated;
insert into ergebnis values ('zwei', public.kassieren(
  '88888888-8888-4888-8888-000000000010',
  '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":2},
    {"artikel_id":"22222222-2222-4222-8222-000000000002","menge":1}]'::jsonb,
  now() - interval '2 hours'));
reset role;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'zwei'), true,
  'der zweite Aufruf mit derselben Kennung meldet bereits_gebucht = true und wirft NICHT');

insert into tap (zeile) select is(
  (select count(*) from public.bon where id = '88888888-8888-4888-8888-000000000010'), 1::bigint,
  'ABNAHME E3: derselbe Aufruf zweimal erzeugt genau EINEN Bon — nachgezaehlt');

insert into tap (zeile) select is(
  (select count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000010'),
  2::bigint,
  'und genau zwei Positionen');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung where bon_id = '88888888-8888-4888-8888-000000000010'),
  2::bigint,
  'und genau zwei Bestandsbewegungen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), -2,
  'der Bestand ist NICHT doppelt abgebucht — das ist der eigentliche Schaden einer Doppelbuchung');

insert into tap (zeile) select is(
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'zwei'),
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'eins'),
  'die Wiederholung liefert dieselbe Bonnummer zurueck, keine neue');

-- ---------------------------------------------------------------------------
-- ABNAHMEKRITERIUM 2: der direkte Schreibversuch mit Benutzer-Token
-- ---------------------------------------------------------------------------

do $direkt$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
    values ('88888888-8888-4888-8888-000000000010',
            '22222222-2222-4222-8222-000000000001', 99, 1);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('direkter_insert', code);
end
$direkt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkter_insert'), '42501',
  'ABNAHME E3: ein direkter insert in bon_position mit Benutzer-Token wird abgelehnt');

do $direkt2$
declare code text;
begin
  set local role authenticated;
  begin
    insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
    values (gen_random_uuid(), 1, (select np.id from public.nutzer_profil np
                                     join auth.users u on u.id = np.auth_user_id
                                    where u.email = 'anna.tresen@example.org'),
            '44444444-4444-4444-8444-000000000001', 1, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('direkter_bon', code);
end
$direkt2$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'direkter_bon'), '42501',
  'und ein direkter insert in bon ebenso — die Privilegienschicht, nicht die Oberflaeche');

-- ---------------------------------------------------------------------------
-- ABNAHMEKRITERIUM 3: der fehlerhafte Aufruf hinterlaesst nichts
-- ---------------------------------------------------------------------------

do $kaputt$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kassieren(
      '88888888-8888-4888-8888-000000000015',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000002","menge":1},
        {"artikel_id":"22222222-2222-4222-8222-000000000003","menge":1}]'::jsonb,
      now() - interval '2 hours');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_preis', code);
end
$kaputt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_preis'), 'SK021',
  'ein Artikel ohne Preis bricht den Aufruf mit SK021 ab, statt 0 zu buchen');

insert into tap (zeile) select is(
  (select count(*) from public.bon where id = '88888888-8888-4888-8888-000000000015'), 0::bigint,
  'ABNAHME E3: der gescheiterte Aufruf hinterlaesst keinen Bon');
insert into tap (zeile) select is(
  (select count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000015'),
  0::bigint, 'keine Position');
insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung where bon_id = '88888888-8888-4888-8888-000000000015'),
  0::bigint, 'und KEINE halb geschriebene Bestandsbewegung');
insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000002'), -1,
  'der Bestand der bereits abgearbeiteten Position ist ebenfalls unberuehrt');

-- ---------------------------------------------------------------------------
-- Was der Kassenclient (Etappe 5) voraussetzt, ausdruecklich zugesichert
-- ---------------------------------------------------------------------------

-- 1. Die Wiederholung mit ANDEREN Positionen liefert den ersten Bon. Der
--    Wiederholungsfall wird nicht erneut geprueft (7.3) — deshalb darf der
--    Client eine geaenderte Fassung nie unter einer Kennung schicken, unter
--    der ein Versuch ohne Antwort blieb. Hier: 5 x Pils statt 2 x Pils + 1 x Cola.

do $anders$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('anders', public.kassieren(
      '88888888-8888-4888-8888-000000000010',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":5}]'::jsonb,
      now() - interval '1 hour'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anders', code);
end
$anders$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anders'), 'ok',
  'die Wiederholung mit anderen Positionen wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'anders'), true,
  'sie meldet bereits_gebucht — der Wiederholungsfall wird nicht erneut geprueft (7.3)');

insert into tap (zeile) select is(
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'anders'),
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'eins'),
  'und liefert die Nummer des ERSTEN Bons');

insert into tap (zeile) select is(
  (select bp.menge from public.bon_position bp
    where bp.bon_id = '88888888-8888-4888-8888-000000000010'
      and bp.artikel_id = '22222222-2222-4222-8222-000000000001'), 2,
  'die Position traegt weiter die Menge des ersten Aufrufs, nicht die der Wiederholung');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), -2,
  'und der Bestand ist NICHT ein zweites Mal gesunken');

-- 2. Ein inzwischen DEAKTIVIERTER Artikel bucht (7.3: der Verkauf hat
--    stattgefunden). Deshalb entfernt der Kassenclient beim Abgleich nur
--    Positionen, deren Artikel es nicht mehr GIBT, nicht solche, die nur nicht
--    mehr angeboten werden. Deaktivieren und Zuruecksetzen laufen als
--    Eigentuemer: authenticated hat kein update auf artikel.
--    Der Totalverlust zwischen Existenzpruefung und Bepreisung (23502, Entwurf
--    Etappe 5) ist in einer db-query-Sitzung nicht nachstellbar — er braucht
--    eine zweite Transaktion, die zwischen zwei Anweisungen der RPC committet.
update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000002';

insert into tap (zeile) select is(
  (select aktiv from public.artikel where id = '22222222-2222-4222-8222-000000000002'),
  false,
  'Cola ist zum Zeitpunkt des Aufrufs deaktiviert');

do $deaktiv$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('deaktiv', public.kassieren(
      '88888888-8888-4888-8888-000000000020',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000002","menge":1}]'::jsonb,
      now() - interval '1 hour'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('deaktiv', code);
end
$deaktiv$;

update public.artikel set aktiv = true
 where id = '22222222-2222-4222-8222-000000000002';

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'deaktiv'), 'ok',
  'ein Bon mit einem inzwischen deaktivierten Artikel bucht durch (7.3)');

insert into tap (zeile) select is(
  (select count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000020'),
  1::bigint,
  'mit genau einer Position');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'deaktiv'), 330,
  'und zwar zum Preis des deaktivierten Artikels — deaktiviert heisst nicht preislos');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000002'), -2,
  'und der Bestand des deaktivierten Artikels faellt um eins (vorher -1 aus dem Regelfall)');

-- ---------------------------------------------------------------------------
-- Die Behauptungen des Clients sind Vetorechte, keine Eingaben
-- ---------------------------------------------------------------------------

do $summe$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kassieren(
      '88888888-8888-4888-8888-000000000012',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
      now() - interval '2 hours', null, 999);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('falsche_summe', code);
end
$summe$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'falsche_summe'), 'SK012',
  'eine erwartete Summe, die nicht stimmt, lehnt die Buchung ab (Vetorecht des Clients)');

insert into tap (zeile) select is(
  (select count(*) from public.bon where id = '88888888-8888-4888-8888-000000000012'), 0::bigint,
  'und hinterlaesst nichts');

do $liste$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.kassieren(
      '88888888-8888-4888-8888-000000000013',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
      now() - interval '2 hours', '44444444-4444-4444-8444-000000000002', null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('falsche_liste', code);
end
$liste$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'falsche_liste'), 'SK013',
  'eine erwartete Preisliste, die inzwischen nicht mehr gilt, lehnt die Buchung ab (F-15)');

-- Unter Annas Rolle und nicht als Eigentuemer. Als lives_ok lief diese eine
-- Zusicherung als Login-Rolle — sie waere gruen geblieben, auch wenn das
-- grant execute an authenticated fehlte, und praefte damit genau die Schicht
-- nicht, um derentwillen diese Datei existiert.
-- Im DO-Block mit Ausnahmezweig und nicht als nackte Anweisung: Wuerfe
-- kassieren hier kuenftig, braeche die Transaktion der GANZEN Datei ab, es
-- kaeme keine einzige TAP-Zeile zurueck, und alle Abnahmekriterien der Etappe
-- verschwaenden auf einmal — dieselbe Gefahr, die der Kopf dieser Datei
-- beschreibt. So ist der Fehlschlag eine rote Zusicherung und kein Blackout.
do $liste_ok$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('liste_ok', public.kassieren(
      '88888888-8888-4888-8888-000000000013',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
      now() - interval '2 hours',
      '44444444-4444-4444-8444-000000000001', 350));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('liste_ok', code);
end
$liste_ok$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'liste_ok'), 'ok',
  'mit richtiger Behauptung geht derselbe Bon durch — das Veto ist kein Hindernis');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'liste_ok'), 350,
  'und er traegt die serverseitig ermittelte Summe');

-- ---------------------------------------------------------------------------
-- Unbrauchbare Auftraege und unplausible Zeiten
-- ---------------------------------------------------------------------------

do $faelle$
declare
  fall record;
  code text;
begin
  for fall in
    select * from (values
      ('bon_zeit', '88888888-8888-4888-8888-000000000014',
       '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]',
       'ZUKUNFT', 'SK030',
       'eine Gerätezeit weit in der Zukunft wird abgewiesen'),
      ('bon_alt', '88888888-8888-4888-8888-000000000019',
       '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]',
       'URALT', 'SK030',
       'und eine weit in der Vergangenheit ebenso — die Uhr ist falsch gestellt'),
      ('bon_leer', '88888888-8888-4888-8888-000000000018', '[]',
       'JETZT', 'SK014',
       'ein Auftrag ohne Positionen wird abgewiesen'),
      ('bon_menge0', '88888888-8888-4888-8888-00000000001a',
       '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":0}]',
       'JETZT', 'SK014',
       'eine Position mit Menge 0 wird abgewiesen'),
      ('bon_negativ', '88888888-8888-4888-8888-00000000001b',
       '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":-1}]',
       'JETZT', 'SK014',
       'eine negative Menge wird abgewiesen — kassieren verkauft, es storniert nicht'),
      ('bon_text', '88888888-8888-4888-8888-00000000001c',
       '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":"zwei"}]',
       'JETZT', 'SK014',
       'eine Menge als Wort wird abgewiesen, ohne dass ein Umwandlungsfehler durchschlaegt'),
      ('bon_keinuuid', '88888888-8888-4888-8888-00000000001d',
       '[{"artikel_id":"nicht-uuid","menge":1}]',
       'JETZT', 'SK014',
       'eine Artikelkennung, die keine UUID ist, wird abgewiesen — nicht als 22P02'),
      ('bon_unbekannt', '88888888-8888-4888-8888-00000000001e',
       '[{"artikel_id":"22222222-2222-4222-8222-0000000000ff","menge":1}]',
       'JETZT', 'SK016',
       'ein unbekannter Artikel wird abgewiesen'),
      ('bon_objekt', '88888888-8888-4888-8888-00000000001f',
       '{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}',
       'JETZT', 'SK014',
       'ein Objekt statt eines Feldes wird abgewiesen')
    ) as f(name, bon, positionen, zeit, erwartet, text)
  loop
    set local role authenticated;
    begin
      perform public.kassieren(
        fall.bon::uuid, fall.positionen::jsonb,
        case fall.zeit
          when 'ZUKUNFT' then now() + interval '2 hours'
          when 'URALT'   then now() - interval '90 days'
          else now() - interval '1 minute'
        end);
      code := 'kein Fehler';
    exception when others then
      code := sqlstate;
    end;
    reset role;
    insert into befund values (fall.name, code);
    insert into tap (zeile) select is(code, fall.erwartet, fall.text);
  end loop;
end
$faelle$;

-- ---------------------------------------------------------------------------
-- Derselbe Artikel zweimal im Auftrag: Mengen werden addiert (F-11)
-- ---------------------------------------------------------------------------

set local role authenticated;
insert into ergebnis values ('doppelt', public.kassieren(
  '88888888-8888-4888-8888-000000000011',
  '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":2},
    {"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
  now() - interval '2 hours'));
reset role;

insert into tap (zeile) select is(
  (select count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000011'),
  1::bigint,
  'derselbe Artikel zweimal im Auftrag ergibt EINE Position — sonst schlaege der eindeutige Index zu');

insert into tap (zeile) select is(
  (select bp.menge from public.bon_position bp
    where bp.bon_id = '88888888-8888-4888-8888-000000000011'), 3,
  'mit addierter Menge 3 (F-11)');

insert into tap (zeile) select is(
  (select (wert ->> 'summe_cent')::integer from ergebnis where schluessel = 'doppelt'), 1050,
  'und der Summe 3 x 350');

-- ---------------------------------------------------------------------------
-- Nachtraeglich eintreffender Bon (F-19)
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ((select id from kennung where name = 'abschluss'),
        (select id from profil where name = 'anna'),
        now() - interval '2 days', now() - interval '1 day', 0, 0, 0, 0, 0);

set local role authenticated;
insert into ergebnis values ('nachtr', public.kassieren(
  '88888888-8888-4888-8888-000000000016',
  '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
  now() - interval '36 hours'));
reset role;

insert into tap (zeile) select is(
  (select (wert ->> 'nachtraeglich')::boolean from ergebnis where schluessel = 'nachtr'), true,
  'ein Bon in einem bereits abgeschlossenen Zeitraum wird ANGENOMMEN und gekennzeichnet (F-19)');

insert into tap (zeile) select is(
  (select b.summe_cent from public.bon b where b.id = '88888888-8888-4888-8888-000000000016'), 350,
  'er wird weder abgelehnt noch umdatiert — beides waere eine Falschaussage');

insert into tap (zeile) select is(
  (select k.ist_cent from public.kassenabschluss k
    where k.id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000010'), 0,
  'und der eingefrorene Abschluss bleibt unberuehrt');

-- ---------------------------------------------------------------------------
-- Der gesperrte Nutzer (F-03)
-- ---------------------------------------------------------------------------

do $bernd$
declare code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.kassieren(
      '88888888-8888-4888-8888-000000000017',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
      now() - interval '1 minute');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

do $ohne_kennung$
declare code text;
begin
  -- Annas Ansprueche ausdruecklich neu setzen: Der DO-Block davor hat sie auf
  -- Bernd gestellt, und set_config(..., true) gilt fuer die ganze Transaktion.
  -- Ohne diese Zeile praefte der Fall SK001 statt SK014 — gruen aus dem
  -- falschen Grund.
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users
                               where email = 'anna.tresen@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.kassieren(
      null,
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":1}]'::jsonb,
      now() - interval '1 minute');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_kennung', code);
end
$ohne_kennung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK014',
  'ein Aufruf ohne Bonkennung meldet SK014 und nicht ein rohes 23502 — die Kennung traegt die ganze Idempotenz');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Bernd kann nicht kassieren — beim NAECHSTEN Versuch, nicht erst nach Tokenablauf (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.bon where id = '88888888-8888-4888-8888-000000000017'), 0::bigint,
  'und hinterlaesst nichts');

-- Der Bon gehoert dem Profil des Aufrufers, nicht einem mitgeschickten Wert.
insert into tap (zeile) select is(
  (select b.nutzer_id from public.bon b where b.id = '88888888-8888-4888-8888-000000000010'),
  (select id from profil where name = 'anna'),
  'der Bon traegt das Profil des Aufrufers — der Client kann es nicht nennen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
