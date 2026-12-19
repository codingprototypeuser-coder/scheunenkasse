-- ---------------------------------------------------------------------------
-- Loeschprotokoll und Loeschsperre (Spez 3.89, Migration
-- 20261220100000_loeschprotokoll.sql).
--
-- Geprueft wird der Mechanismus selbst, als Eigentuemer und ohne die
-- Loeschfunktionen, die erst spaeter kommen:
--   - das Protokoll ist unveraenderlich und nur fuer Admins lesbar,
--   - die vierte Ausnahme der Aenderungssperre oeffnet ein delete NUR, wenn
--     eine Protokollzeile mit passender Art und Kennung in DIESER Transaktion
--     steht,
--   - eine protokollierte Kennung laesst sich nicht erneut buchen (SK164).
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid, auth_id uuid);
insert into profil
select 'anna', np.id, u.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Ruft als p_name (authenticated) und haelt SQLSTATE und Antwort fest, statt
-- die Datei abzubrechen.
create temporary table befund (schluessel text primary key, wert text, antwort text);

create or replace function pg_temp.rufe_als(p_name text, p_schluessel text, p_aufruf text)
returns void language plpgsql as $f$
declare v_sub text; v_code text; v_antwort text;
begin
  select auth_id::text into v_sub from profil where name = p_name;
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute 'select (' || p_aufruf || ')::text' into v_antwort;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  execute 'reset role';
  insert into befund values (p_schluessel, v_code, v_antwort);
end
$f$;

create or replace function pg_temp.wert(p_schluessel text)
returns text language sql as $f$
  select wert from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.antwort(p_schluessel text)
returns text language sql as $f$
  select antwort from befund where schluessel = p_schluessel
$f$;

create or replace function pg_temp.pid(p_name text)
returns uuid language sql as $f$
  select id from profil where name = p_name
$f$;

-- Der Fehlersatz einer Anweisung als Eigentuemer. Ein delete als
-- authenticated endete schon an den fehlenden Rechten (42501) und sagte ueber
-- den Satz des Triggers nichts.
create or replace function pg_temp.satz(p_sql text)
returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'kein Fehler';
exception when others then
  return sqlerrm;
end
$f$;

update public.nutzer_profil set rolle = 'benutzer', aktiv = true
 where id = pg_temp.pid('anna');

-- Keine Mailzeilen aus dem Abrechnungstrigger.
update public.nutzer_profil set mails_empfangen = false;

-- Die Abrechnungstabellen leeren wie 190_rpc_kassenabschluss.sql, damit die
-- Datei nur sieht, was sie selbst anlegt. Die Trigger sind vor den
-- Zusicherungen wieder an.
alter table public.kassenabschluss_korrektur disable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  disable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           disable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          disable trigger kasseneroeffnung_unveraenderlich;

delete from public.kassenabschluss_korrektur;
delete from public.kassenabschluss_zaehlung;
delete from public.kassenabschluss;
delete from public.kasseneroeffnung;

alter table public.kassenabschluss_korrektur enable trigger kassenabschluss_korrektur_unveraenderlich;
alter table public.kassenabschluss_zaehlung  enable trigger kassenabschluss_zaehlung_unveraenderlich;
alter table public.kassenabschluss           enable trigger kassenabschluss_unveraenderlich;
alter table public.kasseneroeffnung          enable trigger kasseneroeffnung_unveraenderlich;

-- ---------------------------------------------------------------------------
-- Aufbau: ein Getraenk, ein Geschaeft, zwei Einkaeufe, eine Inventur, eine
-- Abrechnung, ein Bon. Alle Koepfe direkt als Eigentuemer.
-- ---------------------------------------------------------------------------

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004601', 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ('22222222-2222-4222-8222-000000004601', 'zzz-test-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004601');
insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004601', 'zzz-test-Geschäft');

-- Einkauf 4601 (bekommt spaeter eine Protokollzeile FREMDER Transaktion)
-- und Einkauf 4602 (bekommt eine dieser Transaktion).
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004601', '33333333-3333-4333-8333-000000004601',
        pg_temp.pid('anna'), (now() - interval '3 days')::date, 2400),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004602', '33333333-3333-4333-8333-000000004601',
        pg_temp.pid('anna'), (now() - interval '2 days')::date, 2400);
insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004601', '22222222-2222-4222-8222-000000004601', 1, 20, 2400),
       ('aaaaaaaa-aaaa-4aaa-8aaa-000000004602', '22222222-2222-4222-8222-000000004601', 1, 20, 2400);
insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id)
values ('22222222-2222-4222-8222-000000004601', 20, 'wareneingang',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004601', pg_temp.pid('anna')),
       ('22222222-2222-4222-8222-000000004601', 20, 'wareneingang',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004602', pg_temp.pid('anna'));

-- Inventur 4603
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004603', pg_temp.pid('anna'), now() - interval '2 hours');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004603', '22222222-2222-4222-8222-000000004601', 40, 38);
insert into public.bestand_bewegung (artikel_id, menge, typ, inventur_id, nutzer_id)
values ('22222222-2222-4222-8222-000000004601', -2, 'inventur',
        'aaaaaaaa-aaaa-4aaa-8aaa-000000004603', pg_temp.pid('anna'));

-- Abrechnung 4604 mit Zaehlung und Korrektur
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004604', pg_temp.pid('anna'),
        now() - interval '5 hours', now() - interval '4 hours',
        2000, 2000, 2000, 2000, 0, false);
insert into public.kassenabschluss_zaehlung (kassenabschluss_id, stueckelung_cent, anzahl)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004604', 2000, 1);
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung)
values ('99999999-9999-4999-8999-000000004604', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604',
        pg_temp.pid('anna'), 'soll_cent', 2100, 'zzz-test Zahlendreher');

-- Ein Bon mit Verkaufsbewegung: Er hat mit keinem Protokoll etwas zu tun.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ('88888888-8888-4888-8888-000000004601', 94601, pg_temp.pid('anna'),
        '44444444-4444-4444-8444-000000000001', 350, now() - interval '1 hour');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ('88888888-8888-4888-8888-000000004601', '22222222-2222-4222-8222-000000004601', 1, 350);
insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ('22222222-2222-4222-8222-000000004601', -1, 'verkauf',
        '88888888-8888-4888-8888-000000004601', pg_temp.pid('anna'));

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(not has_table_privilege('service_role', 'public.loeschprotokoll', 'INSERT'),
  'service_role schreibt nicht ins Protokoll');
insert into tap (zeile) select ok(not has_table_privilege('authenticated', 'public.loeschprotokoll', 'INSERT'),
  'authenticated schreibt nicht ins Protokoll');
insert into tap (zeile) select ok(not has_table_privilege('authenticated', 'public.loeschprotokoll', 'UPDATE'),
  'authenticated aendert nicht im Protokoll');
insert into tap (zeile) select ok(not has_table_privilege('authenticated', 'public.loeschprotokoll', 'DELETE'),
  'authenticated loescht nicht im Protokoll');
insert into tap (zeile) select ok(not has_table_privilege('anon', 'public.loeschprotokoll', 'SELECT'),
  'anon liest das Protokoll nicht');
insert into tap (zeile) select ok(has_table_privilege('authenticated', 'public.loeschprotokoll', 'SELECT'),
  'authenticated darf lesen (RLS entscheidet)');
insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.loeschprotokoll'::regclass),
  'RLS ist auf dem Protokoll eingeschaltet');

-- ---------------------------------------------------------------------------
-- Loeschsperre ohne Protokollzeile, je Tabelle der acht
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  $$delete from public.wareneingang_position where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: wareneingang_position');
insert into tap (zeile) select throws_ok(
  $$delete from public.wareneingang where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: wareneingang');
insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: bestand_bewegung eines Einkaufs');
insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: bestand_bewegung einer Inventur');
insert into tap (zeile) select throws_ok(
  $$delete from public.inventur_position where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: inventur_position');
insert into tap (zeile) select throws_ok(
  $$delete from public.inventur where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: inventur');
insert into tap (zeile) select throws_ok(
  $$delete from public.kassenabschluss_zaehlung where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: kassenabschluss_zaehlung');
insert into tap (zeile) select throws_ok(
  $$delete from public.kassenabschluss_korrektur where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: kassenabschluss_korrektur');
insert into tap (zeile) select throws_ok(
  $$delete from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'SK090', null, 'ohne Protokollzeile bleibt SK090: kassenabschluss');

-- SK090-Satz des delete-Zweigs, gekuerzt um die Behauptung, nichts
-- verschwinde.
insert into tap (zeile) select is(
  pg_temp.satz($$delete from public.wareneingang where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$),
  'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden.',
  'neuer Wortlaut des delete-Zweigs');

-- ---------------------------------------------------------------------------
-- Protokollzeile FREMDER Transaktion: oeffnet nichts
-- ---------------------------------------------------------------------------

insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung, transaktion)
values ('einkauf', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601', pg_temp.pid('anna'),
        'Probe', 'zzz-test-Einkauf fremd', '{}', '1'::xid8);

insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$,
  'SK090', null, 'fremde Transaktion oeffnet nichts: Bewegung');
insert into tap (zeile) select throws_ok(
  $$delete from public.wareneingang_position where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$,
  'SK090', null, 'fremde Transaktion oeffnet nichts: Zeilen');

-- ---------------------------------------------------------------------------
-- Das Protokoll selbst ist unveraenderlich. Erst hier steht eine Zeile darin;
-- ohne sie feuerte kein Zeilentrigger und die Proben waeren grundlos gruen.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  $$update public.loeschprotokoll set begruendung = 'anders' where true$$,
  'SK090', null, 'Protokoll laesst sich nicht aendern');
insert into tap (zeile) select throws_ok(
  $$delete from public.loeschprotokoll where true$$,
  'SK090', null, 'Protokoll laesst sich nicht loeschen');
insert into tap (zeile) select throws_ok(
  $$truncate public.loeschprotokoll$$,
  'SK090', null, 'Protokoll laesst sich nicht leeren');

-- Bedingungen der Tabelle
insert into tap (zeile) select throws_ok(
  format($$insert into public.loeschprotokoll
             (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
           values ('bon', gen_random_uuid(), %L, 'Probe', 'zzz-test', '{}')$$, pg_temp.pid('anna')),
  '23514', null, 'eine unbekannte Art wird abgewiesen');
insert into tap (zeile) select throws_ok(
  format($$insert into public.loeschprotokoll
             (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
           values ('einkauf', gen_random_uuid(), %L, '  ab  ', 'zzz-test', '{}')$$, pg_temp.pid('anna')),
  '23514', null, 'eine Begruendung unter drei Zeichen wird abgewiesen');
insert into tap (zeile) select throws_ok(
  format($$insert into public.loeschprotokoll
             (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
           values ('einkauf', gen_random_uuid(), %L, repeat('x', 501), 'zzz-test', '{}')$$, pg_temp.pid('anna')),
  '23514', null, 'eine Begruendung ueber 500 Zeichen wird abgewiesen');
insert into tap (zeile) select throws_ok(
  format($$insert into public.loeschprotokoll
             (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
           values ('einkauf', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601', %L, 'Probe', 'zzz-test', '{}')$$,
         pg_temp.pid('anna')),
  '23505', null, 'je Art und Kennung genau eine Zeile');

-- ---------------------------------------------------------------------------
-- Protokollzeile DIESER Transaktion: Einkauf 4602, Kinder vor dem Kopf
-- ---------------------------------------------------------------------------

insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
values ('einkauf', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602', pg_temp.pid('anna'),
        'Probe', 'zzz-test-Einkauf', '{}');

insert into tap (zeile) select is(
  (select transaktion from public.loeschprotokoll
    where art = 'einkauf' and eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'),
  pg_current_xact_id(),
  'die Protokollzeile traegt ohne Angabe die eigene Transaktion');

insert into tap (zeile) select throws_ok(
  $$update public.wareneingang set summe_cent = 1 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'SK090', null, 'update bleibt SK090, auch mit Protokollzeile: Einkauf');
insert into tap (zeile) select lives_ok(
  $$delete from public.bestand_bewegung where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'Bewegung des protokollierten Einkaufs laesst sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.wareneingang_position where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'Zeilen des protokollierten Einkaufs lassen sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.wareneingang where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'$$,
  'der protokollierte Einkauf laesst sich loeschen');
insert into tap (zeile) select is(
  (select count(*)::int from public.wareneingang where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602')
  + (select count(*)::int from public.wareneingang_position where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602')
  + (select count(*)::int from public.bestand_bewegung where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602'),
  0, 'und danach ist vom Einkauf nichts mehr da');

-- Die Art muss passen: eine Protokollzeile 'inventur' dieser Transaktion mit
-- der Kennung des Einkaufs 4601 oeffnet den Einkauf nicht.
insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
values ('inventur', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601', pg_temp.pid('anna'),
        'Probe', 'zzz-test-falsche Art', '{}');

insert into tap (zeile) select throws_ok(
  $$delete from public.wareneingang_position where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$,
  'SK090', null, 'falsche Art oeffnet nichts: Zeilen');
insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where wareneingang_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$,
  'SK090', null, 'falsche Art oeffnet nichts: Bewegung');
insert into tap (zeile) select throws_ok(
  $$delete from public.wareneingang where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004601'$$,
  'SK090', null, 'falsche Art oeffnet nichts: Kopf');

-- ---------------------------------------------------------------------------
-- Inventur 4603
-- ---------------------------------------------------------------------------

insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
values ('inventur', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603', pg_temp.pid('anna'),
        'Probe', 'zzz-test-Inventur', '{}');

insert into tap (zeile) select throws_ok(
  $$update public.inventur set bemerkung = 'x' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'SK090', null, 'update bleibt SK090, auch mit Protokollzeile: Inventur');
insert into tap (zeile) select lives_ok(
  $$delete from public.bestand_bewegung where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'Bewegung der protokollierten Inventur laesst sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.inventur_position where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'Zeilen der protokollierten Inventur lassen sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.inventur where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'$$,
  'die protokollierte Inventur laesst sich loeschen');
insert into tap (zeile) select is(
  (select count(*)::int from public.inventur where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603')
  + (select count(*)::int from public.inventur_position where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603')
  + (select count(*)::int from public.bestand_bewegung where inventur_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004603'),
  0, 'und danach ist von der Inventur nichts mehr da');

-- ---------------------------------------------------------------------------
-- Abrechnung 4604
-- ---------------------------------------------------------------------------

insert into public.loeschprotokoll
  (art, eintrag_id, geloescht_von, begruendung, bezeichnung, auswirkung)
values ('abrechnung', 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604', pg_temp.pid('anna'),
        'Probe', 'zzz-test-Abrechnung', '{}');

insert into tap (zeile) select throws_ok(
  $$update public.kassenabschluss set ist_cent = 1 where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'SK090', null, 'update bleibt SK090, auch mit Protokollzeile: Abrechnung');
insert into tap (zeile) select lives_ok(
  $$delete from public.kassenabschluss_zaehlung where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'Zaehlung der protokollierten Abrechnung laesst sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.kassenabschluss_korrektur where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'Korrekturen der protokollierten Abrechnung lassen sich loeschen');
insert into tap (zeile) select lives_ok(
  $$delete from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'$$,
  'die protokollierte Abrechnung laesst sich loeschen');
insert into tap (zeile) select is(
  (select count(*)::int from public.kassenabschluss where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604')
  + (select count(*)::int from public.kassenabschluss_zaehlung where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604')
  + (select count(*)::int from public.kassenabschluss_korrektur where kassenabschluss_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004604'),
  0, 'und danach ist von der Abrechnung nichts mehr da');

-- ---------------------------------------------------------------------------
-- Bewegung eines Bons bleibt gesperrt, obwohl Protokollzeilen dieser
-- Transaktion existieren
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  $$delete from public.bestand_bewegung where bon_id = '88888888-8888-4888-8888-000000004601'$$,
  'SK090', null, 'die Bewegung eines Bons bleibt gesperrt');

-- ---------------------------------------------------------------------------
-- Erneutes Buchen einer geloeschten Kennung (SK164)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
           values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004602', '33333333-3333-4333-8333-000000004601',
                   %L, current_date, 2400)$$, pg_temp.pid('anna')),
  'SK164', null, 'geloeschte Kennung laesst sich nicht neu buchen: Einkauf');
insert into tap (zeile) select throws_ok(
  format($$insert into public.inventur (id, nutzer_id, gezaehlt_am)
           values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004603', %L, now() - interval '1 hour')$$,
         pg_temp.pid('anna')),
  'SK164', null, 'geloeschte Kennung laesst sich nicht neu buchen: Inventur');
insert into tap (zeile) select throws_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
           values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004604', %L,
                   now() - interval '5 hours', now() - interval '4 hours',
                   2000, 2000, 2000, 2000, 0, false)$$, pg_temp.pid('anna')),
  'SK164', null, 'geloeschte Kennung laesst sich nicht neu buchen: Abrechnung');
insert into tap (zeile) select is(
  pg_temp.satz(format($$insert into public.inventur (id, nutzer_id, gezaehlt_am)
                        values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004603', %L, now() - interval '1 hour')$$,
                      pg_temp.pid('anna'))),
  'Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.',
  'SK164 sagt den Satz aus dem Vertrag');

-- Gegenprobe: Die Sperre trifft nur protokollierte Kennungen, und die Art
-- zaehlt. Eine frische Kennung bucht wie bisher, und die Kennung des
-- geloeschten Einkaufs 4602 sperrt keine Abrechnung.
insert into tap (zeile) select lives_ok(
  format($$insert into public.inventur (id, nutzer_id, gezaehlt_am)
           values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004605', %L, now() - interval '1 hour')$$,
         pg_temp.pid('anna')),
  'eine nie protokollierte Kennung bucht wie bisher');
insert into tap (zeile) select lives_ok(
  format($$insert into public.kassenabschluss
             (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
              wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, bestaetigung_pflichtig)
           values ('aaaaaaaa-aaaa-4aaa-8aaa-000000004602', %L,
                   now() - interval '3 hours', now() - interval '2 hours',
                   2000, 2000, 2000, 2000, 0, false)$$, pg_temp.pid('anna')),
  'die Kennung eines geloeschten Einkaufs sperrt keine Abrechnung (die Art zaehlt)');

-- ---------------------------------------------------------------------------
-- Lesen: nur Admins sehen das Protokoll
-- ---------------------------------------------------------------------------

select pg_temp.rufe_als('anna', 'lesen_benutzer',
  $$(select count(*) from public.loeschprotokoll where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602')$$);

update public.nutzer_profil set rolle = 'admin' where id = pg_temp.pid('anna');

select pg_temp.rufe_als('anna', 'lesen_admin',
  $$(select count(*) from public.loeschprotokoll where eintrag_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000004602')$$);

insert into tap (zeile) select is(pg_temp.wert('lesen_benutzer'), 'kein Fehler', 'Anna als Benutzerin liest ohne Fehler');
insert into tap (zeile) select is(pg_temp.antwort('lesen_benutzer'), '0', 'aber keine Zeile');
insert into tap (zeile) select is(pg_temp.wert('lesen_admin'), 'kein Fehler', 'Anna als Admin liest ohne Fehler');
insert into tap (zeile) select is(pg_temp.antwort('lesen_admin'), '1', 'und sieht die Zeile');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
