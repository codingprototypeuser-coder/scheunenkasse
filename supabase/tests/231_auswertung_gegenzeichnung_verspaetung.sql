-- ---------------------------------------------------------------------------
-- auswertung_gegenzeichnung (F-68) und auswertung_verspaetete_bons (F-69),
-- Etappe 11.
--
-- DEV-DATEN-UNABHAENGIGKEIT (anzahl_gesamt): auswertung_gegenzeichnung liefert
-- eine Summe ueber ALLE kassenabschluss-Zeilen im Fenster, es gibt keine
-- Kennungsspalte, ueber die sich eine Zaehlung auf "nur die eigenen Zeilen"
-- eingrenzen liesse. Die Datei leert deshalb kassenabschluss und seine
-- Abhaengigen in ihrer eigenen Transaktion — Praezedenz
-- 196_rpc_abschluss_beteiligte.sql Zeilen 21-29 — und schaltet dafuer je Name
-- die Unveraenderlichkeitstrigger ab, nicht ueber "disable trigger user"
-- (das naehme auch die aufgeschobenen Bedingungstrigger mit, siehe dort).
-- auswertung_verspaetete_bons dagegen bindet ihre Zeilenzahl auf die eigenen
-- Kennungen dieser Datei (bon_id in (select id from kennung)) — echte Bons aus
-- dev duerften sonst mitzaehlen.
--
-- DIE BONNUMMERN kommen aus private.naechste_bonnummer(private.bon_jahr(...)),
-- als EIGENTUEMERIN VOR jedem Rollenwechsel aufgerufen — bon_nummer_je_jahr
-- ist ein echter eindeutiger Index gegen die Bons in dev, und die Funktion
-- traegt in ihrer eigenen Migration ausdruecklich KEIN Grant (Praezedenz
-- 230_auswertung_artikel.sql).
--
-- KEIN UPDATE AUF public.bon. Der Unveraenderlichkeitstrigger
-- (bon_unveraenderlich, SK090) weist jedes update ab, auch gegenueber der
-- Eigentuemerin. empfangen_am und nachtraeglich stehen deshalb direkt im
-- INSERT — fuer eine echte Buchung waere das unerreichbar (die Spalten sind
-- keine Klientenspalten, Vorgabe now() bzw. false), hier aber die einzige Art,
-- einen festen Testfall zu bauen.
--
-- DER FREMDE ANZEIGENAME (F-69 will ausdruecklich den Namen EINER ANDEREN
-- Person zeigen): bon_verspaetet ist auf die direkt angelegte
-- "zzz-test-Mitzeichnerin" gebucht, nicht auf Anna selbst — Anna liest sonst
-- nur ihren eigenen Namen, und die Zusicherung waere tautologisch. Ein drittes
-- ECHTES Testkonto ("clara...") gibt es nicht (supabase/tests/README.md fuehrt
-- nur anna.tresen und bernd.gesperrt); ein Admin-Konto existiert in dev zwar
-- seit dem 10.09.2026 (docs/runbook.md 1.5), wird hier aber nicht gebraucht,
-- weil kein Fall unten nach einem DRITTEN Beteiligten fragt.
--
-- REIHENFOLGE DER ROLLENSIMULATION: Anna traegt im Seed die Rolle benutzer.
-- Die SK002-Faelle (beide Funktionen) laufen deshalb ZUERST, noch als
-- benutzer. Danach kommt Bernd (verwalter, aber aktiv = false) fuer SK001 auf
-- beiden Funktionen — die Sperre schlaegt VOR jeder Rollenpruefung zu (F-03).
-- Annas Befoerderung zu verwalter steht bewusst NACH beiden Guard-Bloecken:
-- Die SK100-Faelle (ungueltiger Zeitraum) brauchen die Rolle verwalter, sonst
-- griffe SK002 zuerst und die Zusicherung pruefte den falschen Guard-Schritt.
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch der Erfolgsfall — ein nackter Aufruf, der wirft, braeche die
-- Transaktion der ganzen Datei ab und naehme jede TAP-Zeile mit. Verglichen
-- wird ausschliesslich ueber sqlstate, nie ueber den Meldungstext (README).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standard',          '44444444-4444-4444-8444-000000000001'),
  ('a_gezeichnet',      '99999999-9999-4999-8999-000000000001'),
  ('a_ungezeichnet',    '99999999-9999-4999-8999-000000000002'),
  ('bon_puenktlich',    '88888888-8888-4888-8888-000000000020'),
  ('bon_verspaetet',    '88888888-8888-4888-8888-000000000021'),
  ('bon_nachtraeglich', '88888888-8888-4888-8888-000000000022');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Der Mitzeichner braucht keine eigene Anmeldung, nur eine zweite Person —
-- ein Konto direkt anlegen, wie die "gegangen"/"Admin Korrigiert"-Profile in
-- 196_rpc_abschluss_beteiligte.sql. Sie traegt zugleich den FREMDEN Namen
-- fuer die Anzeigename-Zusicherung unten.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000231', 'zzz-test-Mitzeichnerin', 'verwalter', true);
insert into profil values ('mitzeichnerin', '77777777-7777-4777-8777-000000000231');

-- ---------------------------------------------------------------------------
-- kassenabschluss und seine Abhaengigen leeren, damit anzahl_gesamt im Fenster
-- unten unabhaengig von echten dev-Zeilen bleibt.
-- ---------------------------------------------------------------------------

alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

-- Zwei Kassenabschluesse im Fenster, einer gegengezeichnet.
insert into public.kassenabschluss
  (id, nutzer_id, gegenzeichner_id, gegengezeichnet_am, zeitraum_von, zeitraum_bis,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent,
   abgeschlossen_am)
values
  ((select id from kennung where name = 'a_gezeichnet'),
   (select id from profil where name = 'anna'),
   (select id from profil where name = 'mitzeichnerin'), '2026-09-05 23:00+02',
   '2026-09-05 18:00+02', '2026-09-05 23:00+02',
   10000, 10000, 5000, 5000, 5000, '2026-09-05 23:05+02'),
  ((select id from kennung where name = 'a_ungezeichnet'),
   (select id from profil where name = 'anna'), null, null,
   '2026-09-06 18:00+02', '2026-09-06 23:00+02',
   8000, 8000, 5000, 5000, 3000, '2026-09-06 23:05+02');

-- Drei Bons: puenktlich (Verzug genau 30 Minuten, Grenzfall, zaehlt NICHT),
-- verspaetet (Verzug 31 Minuten, auf die Mitzeichnerin gebucht) und
-- nachtraeglich (Verzug 45 Minuten, nachtraeglich = true). Alle Werte stehen
-- direkt im INSERT (kein update auf bon, siehe Kopfkommentar).
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am, empfangen_am)
values
  ((select id from kennung where name = 'bon_puenktlich'),
   private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 20:00:00+02')),
   (select id from profil where name = 'anna'),
   (select id from kennung where name = 'standard'),
   350, '2026-09-05 20:00:00+02', timestamptz '2026-09-05 20:00:00+02' + interval '30 minutes'),
  ((select id from kennung where name = 'bon_verspaetet'),
   private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 20:00:00+02')),
   (select id from profil where name = 'mitzeichnerin'),
   (select id from kennung where name = 'standard'),
   350, '2026-09-05 20:00:00+02', timestamptz '2026-09-05 20:00:00+02' + interval '31 minutes');

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am, empfangen_am, nachtraeglich)
values ((select id from kennung where name = 'bon_nachtraeglich'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2026-09-05 20:00:00+02')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standard'),
        350, '2026-09-05 20:00:00+02', timestamptz '2026-09-05 20:00:00+02' + interval '45 minutes', true);

-- ---------------------------------------------------------------------------
-- Form und Rechte der beiden oeffentlichen Funktionen.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_gegenzeichnung(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_gegenzeichnung NICHT ausfuehren');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.auswertung_verspaetete_bons(timestamptz,timestamptz)', 'EXECUTE'),
  'anon darf auswertung_verspaetete_bons NICHT ausfuehren');

insert into tap (zeile) select is_definer('public', 'auswertung_gegenzeichnung',
  array['timestamptz', 'timestamptz'],
  'sie ist security definer — die Hausform legt den Guard (SK001/SK002 ueber private.aktuelle_rolle) in die Funktion und nicht in die Oberflaeche; die Policy kassenabschluss_lesen oeffnet verwalter+ ohnehin alle Zeilen');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'auswertung_gegenzeichnung'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.auswertung_gegenzeichnung(timestamptz,timestamptz)', 'EXECUTE'),
  'authenticated darf auswertung_gegenzeichnung aufrufen');

insert into tap (zeile) select is_definer('public', 'auswertung_verspaetete_bons',
  array['timestamptz', 'timestamptz'],
  'sie ist security definer — sie holt Anzeigenamen fremder Personen, die authenticated sonst unter RLS nicht sieht');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'auswertung_verspaetete_bons'),
  'und setzt search_path = '''' ebenso');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.auswertung_verspaetete_bons(timestamptz,timestamptz)', 'EXECUTE'),
  'authenticated darf auswertung_verspaetete_bons aufrufen');

-- ---------------------------------------------------------------------------
-- Ergebnistabellen fuer die Rollensimulation — mit Grant, sonst scheitert ein
-- Schreibzugriff unter authenticated an 42501 auf pg_temp (README).
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table gegenzeichnung_ergebnis (
  von_bis text primary key, anzahl_gesamt bigint, anzahl_gegengezeichnet bigint);
grant insert, select on gegenzeichnung_ergebnis to authenticated;

create temporary table verspaetet_ergebnis (
  bon_id uuid, nummer bigint, jahr integer, kassiert_am timestamptz,
  empfangen_am timestamptz, verzug interval, nachtraeglich boolean,
  nutzer_id uuid, anzeigename text);
grant insert, select on verspaetet_ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- SK002: Anna traegt hier noch die Seed-Rolle benutzer. Beide Funktionen.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $anna_gegenzeichnung_benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_gegenzeichnung('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_gegenzeichnung_benutzer', code);
end
$anna_gegenzeichnung_benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_gegenzeichnung_benutzer'), 'SK002',
  'Anna (Rolle benutzer) bekommt SK002 auf auswertung_gegenzeichnung, keine Teilzahl');

do $anna_verspaetete_benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_verspaetete_bons('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_verspaetete_benutzer', code);
end
$anna_verspaetete_benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_verspaetete_benutzer'), 'SK002',
  'und ebenso auf auswertung_verspaetete_bons');

-- ---------------------------------------------------------------------------
-- SK001: der gesperrte Verwalter. Beide Funktionen, in dieser Transaktion
-- angehoben, faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd_gegenzeichnung$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_gegenzeichnung('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_gegenzeichnung', code);
end
$bernd_gegenzeichnung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_gegenzeichnung'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 auf auswertung_gegenzeichnung und NICHT SK002 (F-03)');

do $bernd_verspaetete$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_verspaetete_bons('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_verspaetete', code);
end
$bernd_verspaetete$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_verspaetete'), 'SK001',
  'und ebenso auf auswertung_verspaetete_bons');

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN. Erst jetzt, NACH beiden Guard-Bloecken oben, die
-- ausdruecklich die Rolle benutzer bzw. den gesperrten Verwalter brauchen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- SK100: erst als Verwalterin pruefbar, sonst griffe SK002 zuerst. Beide
-- Funktionen, beide Faelle (von >= bis, fehlendes von).
-- ---------------------------------------------------------------------------

do $anna_von_bis_gegenzeichnung$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_gegenzeichnung('2026-09-06 00:00+02', '2026-09-05 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_von_bis_gegenzeichnung', code);
end
$anna_von_bis_gegenzeichnung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_von_bis_gegenzeichnung'), 'SK100',
  'von >= bis meldet SK100 auf auswertung_gegenzeichnung');

do $anna_leer_gegenzeichnung$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_gegenzeichnung(null, '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_leer_gegenzeichnung', code);
end
$anna_leer_gegenzeichnung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_leer_gegenzeichnung'), 'SK100',
  'fehlendes von meldet ebenfalls SK100 auf auswertung_gegenzeichnung');

do $anna_von_bis_verspaetete$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_verspaetete_bons('2026-09-06 00:00+02', '2026-09-05 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_von_bis_verspaetete', code);
end
$anna_von_bis_verspaetete$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_von_bis_verspaetete'), 'SK100',
  'von >= bis meldet SK100 auch auf auswertung_verspaetete_bons — nicht nur auf der anderen Funktion');

do $anna_leer_verspaetete$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.auswertung_verspaetete_bons(null, '2026-09-06 00:00+02');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anna_leer_verspaetete', code);
end
$anna_leer_verspaetete$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anna_leer_verspaetete'), 'SK100',
  'fehlendes von meldet ebenfalls SK100 auf auswertung_verspaetete_bons');

-- ---------------------------------------------------------------------------
-- Der Erfolgsweg, jede Funktion in ihrem eigenen DO-Block.
-- ---------------------------------------------------------------------------

do $gegenzeichnung_erfolg$
declare code text;
begin
  set local role authenticated;
  begin
    insert into gegenzeichnung_ergebnis
      select 'fenster', * from public.auswertung_gegenzeichnung('2026-09-05 00:00+02', '2026-09-07 00:00+02');
    insert into gegenzeichnung_ergebnis
      select 'leer', * from public.auswertung_gegenzeichnung('2026-01-01 00:00+01', '2026-01-02 00:00+01');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('gegenzeichnung_erfolg', code);
end
$gegenzeichnung_erfolg$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gegenzeichnung_erfolg'), 'ok',
  'die Verwalterin ruft auswertung_gegenzeichnung erfolgreich auf (beide Fenster)');

do $verspaetete_erfolg$
declare code text;
begin
  set local role authenticated;
  begin
    insert into verspaetet_ergebnis
      select * from public.auswertung_verspaetete_bons('2026-09-05 00:00+02', '2026-09-06 00:00+02');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('verspaetete_erfolg', code);
end
$verspaetete_erfolg$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'verspaetete_erfolg'), 'ok',
  'die Verwalterin ruft auswertung_verspaetete_bons erfolgreich auf');

-- ---------------------------------------------------------------------------
-- Die Ergebnisse.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select anzahl_gesamt from gegenzeichnung_ergebnis where von_bis = 'fenster'),
  2::bigint, 'zwei Kassenabschluesse im Fenster');
insert into tap (zeile) select is(
  (select anzahl_gegengezeichnet from gegenzeichnung_ergebnis where von_bis = 'fenster'),
  1::bigint, 'davon einer gegengezeichnet');
insert into tap (zeile) select is(
  (select anzahl_gesamt from gegenzeichnung_ergebnis where von_bis = 'leer'),
  0::bigint, 'ein Zeitraum ohne Abschluesse liefert 0, keinen Fehler');
insert into tap (zeile) select is(
  (select anzahl_gegengezeichnet from gegenzeichnung_ergebnis where von_bis = 'leer'),
  0::bigint, 'und zwar in BEIDEN Spalten — ein count(*) filter (...) ohne Zeilen ist 0 und nicht NULL');

insert into tap (zeile) select is(
  (select count(*)::integer from verspaetet_ergebnis where bon_id in (select id from kennung)), 2,
  'genau die zwei Bons mit mehr als 30 Minuten Verzug (31 und 45 Minuten) — gebunden auf die eigenen Kennungen dieser Datei');
insert into tap (zeile) select ok(
  not exists (select 1 from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_puenktlich')),
  'der Grenzfall bei GENAU 30 Minuten zaehlt nicht mit');
-- DIE EINZIGE DB-SEITIGE BINDUNG DER interval-SPALTE. src/data/auswertung.ts
-- parst den PostgREST-Text mit einer eigenen Regex; welchen WERT die Funktion
-- ueberhaupt liefert, sagt sonst nichts zu. 31 Minuten ist der Bon direkt
-- ueber der Schwelle, und `verzug` ist empfangen_am - kassiert_am ohne jede
-- Rundung.
insert into tap (zeile) select is(
  (select verzug from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_verspaetet')),
  interval '31 minutes',
  'verzug ist die rohe Differenz empfangen_am - kassiert_am, hier genau 31 Minuten');

insert into tap (zeile) select is(
  (select anzeigename from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_verspaetet')),
  'zzz-test-Mitzeichnerin',
  'der Anzeigename einer FREMDEN Person kommt durch — die Mitzeichnerin, nicht Anna selbst, sonst waere die Zusicherung tautologisch');
insert into tap (zeile) select ok(
  (select nachtraeglich from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_nachtraeglich')),
  'das nachtraeglich-Flag wird unveraendert durchgereicht');
insert into tap (zeile) select ok(
  not (select nachtraeglich from verspaetet_ergebnis
    where bon_id = (select id from kennung where name = 'bon_verspaetet')),
  'ein bloss verspaetet uebertragener Bon ist nachtraeglich = false');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
