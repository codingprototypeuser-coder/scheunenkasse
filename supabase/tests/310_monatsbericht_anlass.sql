-- ---------------------------------------------------------------------------
-- Der Anlass jeder Abrechnung im Monatsbericht (F-64, Ergaenzung 3.10).
--
-- Bis Fassung 2 von bericht_daten zaehlten Tests und Uebungen in der
-- Monatsabrechnung mit und waren dort nicht zu erkennen. schema_version 3
-- traegt je Eintrag in kassenabschluesse anlass_art und anlass_notiz, mehr
-- nicht: Rechenweg und Summen bleiben, wie sie waren. Diese Datei misst
-- beides -- die neuen Schluessel UND dass ein Test weiter mitzaehlt.
--
-- ALLE FIXTURDATEN STEHEN IM MAI 2025, vor dem Projektbeginn (01.09.2026)
-- und in keinem Monat, den 232 benutzt (2025-03, -06, -07, -08). Dort kann
-- keine echte Zeile liegen; das Fenster [2025-05-01, 2025-06-01) bleibt so
-- leer, wie diese Datei es braucht (Gedaechtnis pgtap-determinismus, Nachtrag
-- 13.09.2026).
--
-- VIER ABRECHNUNGEN, je eine Anlassart: betrieb ohne Notiz, probelauf MIT
-- Notiz, schulung ohne Notiz und eine ohne Angabe, die den Vorgabewert
-- 'unbekannt' traegt (wie die Zeilen aus der Zeit vor der Spalte). Gelesen
-- wird jeder Eintrag ueber seine kassenabschluss_id, nie ueber den Index:
-- jsonb_agg der kassenabschluesse hat kein order by.
--
-- DIE ALTE FASSUNG BLEIBT. Ein gespeicherter Bericht der schema_version 2
-- liegt als Fassung 1 fuer denselben Monat bereit; die neue entsteht als
-- Fassung 2 daneben (mit Begruendung), und die alte muss danach bitgleich
-- sein (F-64, Unveraenderlichkeit).
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standard',     '44444444-4444-4444-8444-000000000001'),
  ('kategorie',    '11111111-1111-4111-8111-000000000310'),
  ('artikel',      '22222222-2222-4222-8222-000000000310'),
  ('bon',          '88888888-8888-4888-8888-000000000310'),
  ('ka_betrieb',   '99999999-9999-4999-8999-000000000310'),
  ('ka_test',      '99999999-9999-4999-8999-000000000311'),
  ('ka_uebung',    '99999999-9999-4999-8999-000000000312'),
  ('ka_unbekannt', '99999999-9999-4999-8999-000000000313'),
  ('m_alt',        'aaaaaaaa-aaaa-4aaa-8aaa-000000000310'),
  ('m_neu',        'aaaaaaaa-aaaa-4aaa-8aaa-000000000311');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Praeambel (Technik 1): den Monat leeren, damit die Versionszaehlung nicht
-- auf einer liegengebliebenen Zeile aufsetzt. Der rollback stellt Trigger
-- und Zeilen wieder her.
alter table public.monatsabschluss disable trigger monatsabschluss_unveraenderlich;
delete from public.monatsabschluss where monat = '2025-05';

-- Ein Bon im Mai, damit umsatz_gesamt_cent etwas misst.
insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Anlass-Kategorie');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Anlass-Artikel', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20);
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'),
        private.naechste_bonnummer(private.bon_jahr(timestamptz '2025-05-10 20:00:00+02')),
        (select id from profil where name = 'anna'), (select id from kennung where name = 'standard'),
        700, '2025-05-10 20:00:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'bon'), (select id from kennung where name = 'artikel'),
        2, 350, 100);

-- Vier Abrechnungen, ueberlappungsfrei, jede uebergabe = ist - rest.
-- bestaetigung_pflichtig = false in jeder: vor der Pflicht; die Pflicht misst 330.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   anlass_art, anlass_notiz, bestaetigung_pflichtig)
values ((select id from kennung where name = 'ka_betrieb'), (select id from profil where name = 'anna'),
        '2025-05-03 18:00+02', '2025-05-03 23:00+02', 6000, 6000, 5000, 5000, 1000,
        '2025-05-03 23:05+02', 'betrieb', null, false),
       ((select id from kennung where name = 'ka_test'), (select id from profil where name = 'anna'),
        '2025-05-10 18:00+02', '2025-05-10 23:00+02', 5200, 5200, 5000, 5000, 200,
        '2025-05-10 23:05+02', 'probelauf', 'Kasse ausprobiert', false),
       ((select id from kennung where name = 'ka_uebung'), (select id from profil where name = 'anna'),
        '2025-05-17 18:00+02', '2025-05-17 23:00+02', 5030, 5030, 5000, 5000, 30,
        '2025-05-17 23:05+02', 'schulung', null, false);
-- Ohne Anlassangabe: der Vorgabewert der Spalte, 'unbekannt'.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, abgeschlossen_am,
   bestaetigung_pflichtig)
values ((select id from kennung where name = 'ka_unbekannt'), (select id from profil where name = 'anna'),
        '2025-05-24 18:00+02', '2025-05-24 23:00+02', 5004, 5004, 5000, 5000, 4,
        '2025-05-24 23:05+02', false);

-- Fassung 1 des Mai, gespeichert in schema_version 2 und ohne Anlass. Ihr
-- Inhalt ist nicht der echte Bericht, nur seine Form: gemessen wird allein,
-- dass sie unberuehrt bleibt.
insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
values ((select id from kennung where name = 'm_alt'), '2025-05', 1,
        (select id from profil where name = 'anna'),
        jsonb_build_object('schema_version', 2, 'monat', '2025-05',
          'kassenabschluesse', jsonb_build_array(jsonb_build_object(
            'kassenabschluss_id', (select id from kennung where name = 'ka_test'),
            'soll_cent', 5200, 'korrigiert', false, 'gegengezeichnet', false)),
          'hinweise', '[]'::jsonb));

create temporary table alt_vorher as
select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm_alt');

-- ---------------------------------------------------------------------------
-- Rechte nach dem create or replace: unveraendert.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.monatsabschluss_buchen(uuid,text,text)', 'EXECUTE'),
  'anon darf monatsabschluss_buchen weiterhin NICHT ausfuehren');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.monatsabschluss_buchen(uuid,text,text)', 'EXECUTE'),
  'authenticated darf sie weiterhin aufrufen');
insert into tap (zeile) select is_definer('public', 'monatsabschluss_buchen',
  array['uuid', 'text', 'text'], 'sie bleibt security definer');
insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'monatsabschluss_buchen'),
  'und setzt weiterhin search_path = ''''');

-- ---------------------------------------------------------------------------
-- Die neue Fassung, als Verwalterin gebucht.
-- ---------------------------------------------------------------------------
grant select on kennung to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
create temporary table antwort (schluessel text primary key, wert jsonb);
grant insert, select on antwort to authenticated;

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $neu$
declare
  code text;
  v jsonb;
begin
  set local role authenticated;
  begin
    v := public.monatsabschluss_buchen(
      (select id from kennung where name = 'm_neu'), '2025-05',
      'Neu erzeugt, damit der Anlass im Bericht steht.');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('neu', code);
  insert into antwort values ('neu', v);
end
$neu$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'neu'), 'kein Fehler',
  'die neue Fassung lief ohne Fehler durch');

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'neu') ->> 'schema_version')::integer,
  5, 'der Bericht traegt schema_version 5 -- seit 3.10 mit dem Anlass je Abrechnung, seit 3.52 die Pauschalen (400), seit 3.80 Pfand, Leergut und Bezahlt (440)');

insert into tap (zeile) select is(
  (select version from public.monatsabschluss where id = (select id from kennung where name = 'm_neu')),
  2, 'sie entsteht als Fassung 2 NEBEN der gespeicherten Fassung 1');

-- Je Abrechnung ueber die Kennung.
create temporary table eintrag as
select e ->> 'kassenabschluss_id' as ka, e
  from jsonb_array_elements((select wert from antwort where schluessel = 'neu') -> 'kassenabschluesse') e;

insert into tap (zeile) select is(
  (select count(*)::integer from eintrag), 4,
  'alle vier Abrechnungen des Mai stehen im Bericht, auch Test und Uebung');

insert into tap (zeile) select is(
  (select e ->> 'anlass_art' from eintrag where ka = (select id::text from kennung where name = 'ka_betrieb')),
  'betrieb', 'der echte Abend traegt anlass_art betrieb');
insert into tap (zeile) select ok(
  (select (e ? 'anlass_notiz') and jsonb_typeof(e -> 'anlass_notiz') = 'null'
     from eintrag where ka = (select id::text from kennung where name = 'ka_betrieb')),
  'und anlass_notiz als ausdrueckliches null');

insert into tap (zeile) select is(
  (select e ->> 'anlass_art' from eintrag where ka = (select id::text from kennung where name = 'ka_test')),
  'probelauf', 'der Test traegt anlass_art probelauf');
insert into tap (zeile) select is(
  (select e ->> 'anlass_notiz' from eintrag where ka = (select id::text from kennung where name = 'ka_test')),
  'Kasse ausprobiert', 'und seine Notiz');

insert into tap (zeile) select is(
  (select e ->> 'anlass_art' from eintrag where ka = (select id::text from kennung where name = 'ka_uebung')),
  'schulung', 'die Uebung traegt anlass_art schulung');
insert into tap (zeile) select ok(
  (select (e ? 'anlass_notiz') and jsonb_typeof(e -> 'anlass_notiz') = 'null'
     from eintrag where ka = (select id::text from kennung where name = 'ka_uebung')),
  'eine Uebung ohne Notiz traegt anlass_notiz null');

insert into tap (zeile) select is(
  (select e ->> 'anlass_art' from eintrag where ka = (select id::text from kennung where name = 'ka_unbekannt')),
  'unbekannt', 'eine Abrechnung ohne Angabe traegt anlass_art unbekannt, wie sie gespeichert ist');

-- Die uebrigen Schluessel des Eintrags sind dieselben geblieben.
insert into tap (zeile) select is(
  (select array_agg(k order by k) from eintrag, jsonb_object_keys(e) k
    where ka = (select id::text from kennung where name = 'ka_test')),
  array['anlass_art', 'anlass_notiz', 'differenz_cent', 'gegengezeichnet', 'ist_cent',
        'kassenabschluss_id', 'korrigiert', 'soll_cent', 'uebergabe_cent',
        'zeitraum_bis', 'zeitraum_von'],
  'ein Eintrag fuehrt genau die bisherigen neun Schluessel und die zwei neuen');

-- ---------------------------------------------------------------------------
-- Die Summen: Test und Uebung zaehlen weiter mit.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'neu') ->> 'uebergabe_abschluss_cent')::integer,
  1234, 'uebergabe_abschluss_cent = 1000 + 200 + 30 + 4: Test, Uebung und unbekannt zaehlen mit');
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'neu') ->> 'uebergabe_summe_cent')::integer,
  1234, 'uebergabe_summe_cent ebenso (keine Zwischenuebergabe im Mai)');
insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'neu') ->> 'umsatz_gesamt_cent')::integer,
  700, 'umsatz_gesamt_cent zaehlt den Bon vom Testabend mit');
insert into tap (zeile) select is(
  (select (e ->> 'uebergabe_cent')::integer from eintrag
    where ka = (select id::text from kennung where name = 'ka_test')),
  200, 'der Test traegt seinen Betrag unveraendert');
insert into tap (zeile) select is(
  jsonb_array_length((select wert from antwort where schluessel = 'neu') -> 'hinweise'),
  0, 'kein neuer Hinweissatz in bericht_daten: der Anlasssatz entsteht in der Anzeige');

-- ---------------------------------------------------------------------------
-- Die alte Fassung bleibt bitgleich -- und der Idempotenzweg liefert sie so.
-- ---------------------------------------------------------------------------
insert into tap (zeile) select is(
  (select bericht_daten from public.monatsabschluss where id = (select id from kennung where name = 'm_alt')),
  (select bericht_daten from alt_vorher),
  'die gespeicherte Fassung 1 (schema_version 2) ist nach der neuen bitgleich');

do $wieder$
declare v jsonb;
begin
  set local role authenticated;
  v := public.monatsabschluss_buchen((select id from kennung where name = 'm_alt'), '2025-05');
  reset role;
  insert into antwort values ('wieder', v);
exception when others then
  reset role;
  insert into befund values ('wieder', sqlstate);
end
$wieder$;

insert into tap (zeile) select is(
  ((select wert from antwort where schluessel = 'wieder') ->> 'schema_version')::integer,
  2, 'ein erneuter Aufruf mit der alten Kennung liefert die alte Fassung, schema_version 2');
insert into tap (zeile) select ok(
  not ((select wert from antwort where schluessel = 'wieder') -> 'kassenabschluesse' -> 0 ? 'anlass_art'),
  'und ohne anlass_art: nichts wird nachgetragen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
