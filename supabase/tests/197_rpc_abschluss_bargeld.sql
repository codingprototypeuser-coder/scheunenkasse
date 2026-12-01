-- ---------------------------------------------------------------------------
-- public.abschluss_bargeld (F-57; Etappe 17) — die Bargeldvorgaenge im Zeitraum
-- eines gebuchten Kassenabschlusses.
--
-- SIE FENSTERT AUF coalesce(uebergeben_am, gebucht_am), halboffen
-- [zeitraum_von, zeitraum_bis) — DIESELBE Rechnung wie private.abschluss_soll.
-- Das ist ihr ganzer Zweck: Der Abschnitt in der Detailansicht erklaert den
-- Sollbestand, den dieselbe Ansicht gleich darueber nennt. Die beiden Faelle
-- unten trennen die Lesarten:
--
--   uebergeben IM Fenster, gebucht NACH dem Abschluss   gehoert dazu
--   uebergeben VOR dem Fenster, gebucht IM Fenster      gehoert NICHT dazu
--
-- Der zweite ist der Nachtrag. Er steht in der Liste der LAUFENDEN Periode
-- (bargeld_periode fenstert auf gebucht_am, 193) und darf genau deshalb nicht
-- auch noch hier erscheinen — sonst zaehlte dasselbe Geld zweimal.
--
-- DER GUARD STEHT AUF SK001 UND NICHT AUF SK002, anders als beim Nachbarn
-- abschluss_beteiligte (196). Der Unterschied ist gewollt und wird hier
-- gemessen: bargeld_periode liefert dieselben Zeilen samt fremder Anzeigenamen
-- bereits jedem aktiven Konto fuer die laufende Periode, und die Policy
-- bargeld_bewegung_lesen gibt jeder Rolle alle Zeilen frei. Die Nachschau legt
-- also nichts offen, was nicht schon offen ist — und die Kassenkraft, die das
-- Geld in den Tresor gebracht hat, findet es danach wieder.
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Siehe README.md.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Den Unveraenderlichkeitstrigger JE NAME abschalten, nicht ueber "disable
-- trigger user": Das schaltete auch die aufgeschobenen Bedingungstrigger ab,
-- und die Datei pruefte danach gegen eine schwaechere Datenbank als die echte.
-- Hausform aus 190, 192 und 196.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Eine FREMDE Person. Ihr Name ist der Grund, warum es diese Funktion
-- ueberhaupt gibt: nutzer_profil_eigenes_lesen machte ihn still zu null.
insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-000000000197', 'zzz-test-Kollegin Tresor', 'benutzer', true);
insert into profil values ('kollegin', '77777777-7777-4777-8777-000000000197');

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'abschluss_bargeld',
  array['uuid'], 'public.abschluss_bargeld existiert');

insert into tap (zeile) select is_definer('public', 'abschluss_bargeld',
  array['uuid'],
  'sie laeuft als security definer — sonst saehe sie den fremden Namen so wenig wie ihr Aufrufer');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'abschluss_bargeld'),
  'und setzt search_path = ''''');

insert into tap (zeile) select function_privs_are('public', 'abschluss_bargeld',
  array['uuid'], 'anon', array[]::text[], 'anon darf sie nicht aufrufen');

insert into tap (zeile) select function_privs_are('public', 'abschluss_bargeld',
  array['uuid'], 'authenticated', array['EXECUTE'], 'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Ein Abschluss ueber [-4 h, -3 h) und vier Bargeldvorgaenge darum herum
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('88888888-8888-4888-8888-000000000197',
        (select id from profil where name = 'anna'),
        now() - interval '4 hours', now() - interval '3 hours',
        10000, 10000, 2000, 2000, 8000);

-- Zeile b traegt KEINEN Kommentar: der Altbestand von vor 3.51. Seither
-- verlangt bargeld_bewegung_kommentar_pflicht (not valid) von jeder neuen
-- Zeile einen; die alten bleiben stehen und muessen lesbar bleiben.
-- Vorzustand wie in 280 nachstellen: die Bedingung fallen lassen, einfuegen,
-- sie wortgleich und not valid wieder anlegen.
alter table public.bargeld_bewegung drop constraint bargeld_bewegung_kommentar_pflicht;

insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                     gebucht_am, uebergeben_am, nachtraeglich)
values
  -- a: gewoehnliche Einlage der Kollegin, mitten im Zeitraum.
  ('dddddddd-dddd-4ddd-8ddd-0000000001b1', 'einlage', 2000,
   '77777777-7777-4777-8777-000000000197', 'Wechselgeld geholt',
   now() - interval '210 minutes', null, false),
  -- b: uebergeben IM Zeitraum, gebucht ERST NACH dem Abschluss. Sie gehoert
  --    dazu — das Geld verliess den Kasten waehrend dieser Periode.
  ('dddddddd-dddd-4ddd-8ddd-0000000001b2', 'entnahme', 6000,
   (select id from profil where name = 'anna'), null,
   now() - interval '1 hour', now() - interval '200 minutes', false),
  -- c: uebergeben VOR dem Zeitraum, gebucht darin. Der Nachtrag. Er gehoert
  --    NICHT dazu; unter einer Fensterung auf gebucht_am waere er hier.
  ('dddddddd-dddd-4ddd-8ddd-0000000001b3', 'entnahme', 4000,
   (select id from profil where name = 'anna'), 'Abendkasse',
   now() - interval '220 minutes', now() - interval '6 hours', true),
  -- d: weit ausserhalb, in beiden Lesarten.
  ('dddddddd-dddd-4ddd-8ddd-0000000001b4', 'trinkgeld', 300,
   (select id from profil where name = 'anna'), 'vom Stammtisch',
   now() - interval '10 hours', null, false);

alter table public.bargeld_bewegung
  add constraint bargeld_bewegung_kommentar_pflicht
    check (kommentar is not null and length(btrim(kommentar)) >= 3)
    not valid;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anna ist benutzer. Dass sie durchkommt, IST die Zusicherung.
do $liste$
declare v_antwort jsonb;
begin
  set local role authenticated;
  begin
    v_antwort := public.abschluss_bargeld('88888888-8888-4888-8888-000000000197');
    insert into ergebnis values ('liste', v_antwort);
  exception when others then
    insert into befund values ('liste', sqlstate);
  end;

  begin
    v_antwort := public.abschluss_bargeld('88888888-8888-4888-8888-000000000000');
    insert into ergebnis values ('unbekannt', v_antwort);
  exception when others then
    insert into befund values ('unbekannt', sqlstate);
  end;
  reset role;
end
$liste$;

insert into tap (zeile) select ok(
  (select count(*) = 0 from befund where schluessel = 'liste'),
  'ein BENUTZER bekommt die Liste — der Guard steht auf SK001 und nicht auf SK002 wie nebenan');

insert into tap (zeile) select is(
  (select jsonb_array_length(wert) from ergebnis where schluessel = 'liste'), 2,
  'zwei Vorgaenge gehoeren zum Zeitraum: die Einlage und die im Zeitraum uebergebene Entnahme');

create temporary view liste as
  select z from ergebnis e, jsonb_array_elements(e.wert) z where e.schluessel = 'liste';

insert into tap (zeile) select is(
  (select z ->> 'person' from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b1'),
  'zzz-test-Kollegin Tresor',
  'und der Name einer FREMDEN Person kommt mit — genau das, was eine Einbettung still zu null machte');

insert into tap (zeile) select ok(
  (select count(*) = 1 from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b2'),
  'die spaet gebuchte Uebergabe gehoert dazu — gefenstert wird auf uebergeben_am, nicht auf gebucht_am');

insert into tap (zeile) select ok(
  (select count(*) = 0 from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b3'),
  'der Nachtrag gehoert NICHT dazu — sein Geld fehlte schon in einer frueheren Periode');

insert into tap (zeile) select ok(
  (select count(*) = 0 from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b4'),
  'und ein Vorgang weit ausserhalb erst recht nicht');

insert into tap (zeile) select ok(
  (select (z ->> 'uebergeben_am') is not null and (z ->> 'nachtraeglich')::boolean = false
     from liste where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b2'),
  'die Zeile traegt uebergeben_am und nachtraeglich, damit die Maske "An den Tresor" schreiben kann');

insert into tap (zeile) select ok(
  (select z ->> 'kommentar' is null from liste
    where z ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001b2'),
  'eine Uebergabe ohne Bemerkung (Altbestand vor 3.51) erscheint weiter und traegt null');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'unbekannt'), '[]'::jsonb,
  'eine unbekannte Kennung gibt [] und nicht null — null saehe aus wie ein Fehlschlag');

-- ---------------------------------------------------------------------------
-- SK001: ein gesperrtes Konto kommt an der Funktion nicht vorbei. Die Rolle
-- admin zeigt, dass die Rolle allein nichts oeffnet — vor jeder Datenpruefung
-- steht die Sperre. Bernd faellt mit dem rollback zurueck.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $gesperrt$
declare v_code text;
begin
  set local role authenticated;
  begin
    perform public.abschluss_bargeld('88888888-8888-4888-8888-000000000197');
    v_code := 'kein Fehler';
  exception when others then v_code := sqlstate;
  end;
  insert into befund values ('gesperrt', v_code);
  reset role;
end
$gesperrt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gesperrt'), 'SK001',
  'ein gesperrtes Konto bekommt nichts — private.aktuelle_rolle() liefert null, auch mit der Rolle admin');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
