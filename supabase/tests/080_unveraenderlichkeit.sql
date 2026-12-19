-- ---------------------------------------------------------------------------
-- Unveraenderlichkeit der Buchungstabellen (F-53, F-64, Leitplanke 3).
--
-- Die fehlenden Privilegien sperren den Client aus. DIESER Trigger sperrt
-- zusaetzlich alles aus, was NICHT ueber den Client kommt: die
-- security-definer-RPCs selbst (die als Eigentuemer laufen und RLS umgehen),
-- kuenftige Migrationen und das versehentliche update im Dashboard-SQL-Editor.
-- Genau dagegen richtet eine Policy nichts aus — und das ist der
-- wahrscheinlichste Fall.
--
-- Die Tests hier laufen als Eigentuemer, also OHNE Rollensimulation. Das ist
-- Absicht: Sie pruefen genau die Schicht, die auch gegen den Eigentuemer
-- greift. Eine Rollensimulation praefte nur noch einmal die Privilegien.
--
-- Der wichtigste Test ist die Mengengleichheit: Es tragen GENAU diese Tabellen
-- den Trigger. Eine spaeter hinzugefuegte Buchungstabelle ohne ihn faerbt die
-- Suite rot, und eine faelschlich aufgenommene ebenso.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000001'),
  ('artikel',       '22222222-2222-4222-8222-000000000001'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('profil_fremd',  '77777777-7777-4777-8777-000000000001'),
  ('bon',           '88888888-8888-4888-8888-000000000001'),
  ('abschluss',     'bbbbbbbb-bbbb-4bbb-8bbb-000000000001');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie'));
insert into public.nutzer_profil (id, anzeigename, rolle)
values ((select id from kennung where name = 'profil_fremd'), 'zzz-test-Zweite Kraft', 'benutzer');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Wer traegt den Trigger — und wer ausdruecklich nicht
-- ---------------------------------------------------------------------------

-- Dieser Block ist seit dem 17.09.2026 zugleich die QUELLE von
-- scripts/vd-abgleich.mjs: Der Waechter liest ihn und haelt die Tabellenliste
-- in Kapitel 3.3 der Verfahrensdokumentation dagegen. Er greift ihn ueber
-- `insert into erwartet values ... ;` heraus und liest nur die Literale
-- DARIN. Ein dateiweiter Scan dieser Datei liefert 29 Namen statt 17: zwoelf
-- davon sind Kennungen, Profilnamen, Rollen und Bewegungstypen.
-- Wer die Form aendert (anderer Tabellenname, Werte ueber mehrere
-- insert-Anweisungen verteilt), nimmt dem Waechter die Quelle. Er endet dann
-- mit 2 und sagt es; still wird er nicht.
create temporary table erwartet (name text primary key);
insert into erwartet values
  ('bargeld_bewegung'), ('bestand_bewegung'), ('bestandskorrektur'), ('bon'),
  ('bon_position'), ('inventur'), ('inventur_position'), ('kasseneroeffnung'),
  ('kassenabschluss'), ('kassenabschluss_korrektur'), ('kassenabschluss_zaehlung'),
  ('loeschprotokoll'), ('monatsabschluss'), ('preisliste_beendung'), ('preisliste_position'),
  ('wareneingang'), ('wareneingang_position');

-- Drei Zusicherungen und nicht eine, weil es je Tabelle ZWEI Trigger sind und
-- eine Menge aus distinct relname das nicht auseinanderhaelt: Sie ist schon
-- erfuellt, wenn eine Tabelle IRGENDEINEN der beiden traegt. Ein fehlender
-- _kein_truncate-Trigger fiele fuer alle siebzehn durchs Raster — und genau
-- der ist der wichtigere, weil truncate an Zeilentriggern UND an RLS
-- vorbeigeht. Nachgemessen: Mit absichtlich entferntem truncate-Trigger auf
-- bestandskorrektur bleibt die erste Zusicherung gruen und nur die dritte
-- wird rot.
--
-- Die Bitmaske kommt aus pg_trigger.tgtype: 1 = je Zeile (sonst je
-- Anweisung), 2 = before, 8 = delete, 16 = update, 32 = truncate. 25 ist also
-- "Zeilentrigger fuer update UND delete", und 32 bei ausgeschaltetem Bit 1
-- ist "Anweisungstrigger fuer truncate".
insert into tap (zeile) select is(
  (select array_agg(distinct rel.relname::text order by rel.relname::text)
     from pg_trigger t
     join pg_class rel     on rel.oid = t.tgrelid
     join pg_proc p        on p.oid = t.tgfoid
     join pg_namespace pn  on pn.oid = p.pronamespace
    where pn.nspname = 'private' and p.proname = 'verweigere_aenderung'
      and not t.tgisinternal),
  (select array_agg(name order by name) from erwartet),
  'genau die siebzehn Buchungstabellen tragen ueberhaupt einen Unveraenderlichkeitstrigger');

insert into tap (zeile) select is(
  (select array_agg(distinct rel.relname::text order by rel.relname::text)
     from pg_trigger t
     join pg_class rel     on rel.oid = t.tgrelid
     join pg_proc p        on p.oid = t.tgfoid
     join pg_namespace pn  on pn.oid = p.pronamespace
    where pn.nspname = 'private' and p.proname = 'verweigere_aenderung'
      and not t.tgisinternal and (t.tgtype & 25) = 25),
  (select array_agg(name order by name) from erwartet),
  'und alle siebzehn den ZEILENTRIGGER fuer update und delete — nicht nur irgendeinen');

insert into tap (zeile) select is(
  (select array_agg(distinct rel.relname::text order by rel.relname::text)
     from pg_trigger t
     join pg_class rel     on rel.oid = t.tgrelid
     join pg_proc p        on p.oid = t.tgfoid
     join pg_namespace pn  on pn.oid = p.pronamespace
    where pn.nspname = 'private' and p.proname = 'verweigere_aenderung'
      and not t.tgisinternal and (t.tgtype & 33) = 32),
  (select array_agg(name order by name) from erwartet),
  'und alle siebzehn den ANWEISUNGSTRIGGER fuer truncate — der ohne diese Zeile fuer alle durchs Raster fiele');

-- artikel_bestand ist ausdruecklich NICHT dabei: Ein Zaehler, der sich nicht
-- aendern darf, waere keiner.
insert into tap (zeile) select lives_ok(
  $$update public.artikel_bestand set menge = menge
     where artikel_id = '22222222-2222-4222-8222-000000000001'$$,
  'artikel_bestand laesst sich aendern — es ist ein Zaehler, kein Beleg');

-- Stammdaten ebenso wenig: sie werden ab Etappe 4 gepflegt.
insert into tap (zeile) select lives_ok(
  $$update public.kategorie set sortierung = 20
     where id = '11111111-1111-4111-8111-000000000001'$$,
  'Stammdaten lassen sich aendern — der Trigger gilt Buchungen, nicht Kategorien');

-- ---------------------------------------------------------------------------
-- update, delete und truncate an einem Bon
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'), 9001,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 350, '2026-09-01 20:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'artikel'), 1, 350);

insert into tap (zeile) select throws_ok(
  format($$update public.bon set summe_cent = 1 where id = %L$$,
         (select id from kennung where name = 'bon')),
  'SK090', null,
  'ein gebuchter Bon laesst sich nicht aendern — auch nicht vom Eigentuemer');

insert into tap (zeile) select throws_ok(
  format($$delete from public.bon where id = %L$$,
         (select id from kennung where name = 'bon')),
  'SK090', null,
  'und nicht loeschen — Storno erzeugt einen Gegenbon, es verschwindet nichts (F-14)');

insert into tap (zeile) select throws_ok(
  format($$update public.bon_position set menge = 99 where bon_id = %L$$,
         (select id from kennung where name = 'bon')),
  'SK090', null,
  'seine Positionen ebenso wenig');

-- TRUNCATE geht an Zeilentriggern UND an RLS vorbei. Es braucht deshalb einen
-- eigenen Trigger auf Anweisungsebene; ohne ihn waere die ganze Tabelle mit
-- einer Zeile leerzuraeumen.
-- Fuer den truncate-Test eine Tabelle OHNE offene aufgeschobene Ereignisse:
-- Postgres lehnt truncate sonst schon mit 55006 ab, bevor der Trigger dran ist,
-- und der Test bewiese nichts ueber ihn.
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar)
values (gen_random_uuid(), 'trinkgeld', 500, (select id from profil where name = 'anna'),
        'vom Stammtisch');

insert into tap (zeile) select throws_ok(
  'truncate public.bargeld_bewegung',
  'SK090', null,
  'truncate wird abgewiesen — es ginge an Zeilentriggern und an RLS vorbei');

-- Erst die Bewegung anlegen. Ein update ohne getroffene Zeile loest keinen
-- Zeilentrigger aus und waere ein Test, der aus dem falschen Grund gruen wird.
insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ((select id from kennung where name = 'artikel'), -1, 'verkauf',
        (select id from kennung where name = 'bon'),
        (select id from profil where name = 'anna'));

insert into tap (zeile) select throws_ok(
  format($$update public.bestand_bewegung set menge = 0 where artikel_id = %L$$,
         (select id from kennung where name = 'artikel')),
  'SK090', null,
  'eine Bestandsbewegung laesst sich nicht aendern — sonst liefe der Zaehler auseinander (F-31)');

-- F-44 haengt daran: Ein ueberschriebener Preis naehme einem nachtraeglich
-- uebertragenen Bon seinen historischen Preis.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'artikel'), 350, '2026-09-01 00:00+02');

insert into tap (zeile) select throws_ok(
  format($$update public.preisliste_position set preis_cent = 400
            where preisliste_id = %L$$,
         (select id from kennung where name = 'standardliste')),
  'SK090', null,
  'ein Preis laesst sich nicht ueberschreiben — eine Aenderung haengt sich an (F-44)');

-- ---------------------------------------------------------------------------
-- Die einzige erlaubte Ausnahme: die nachtraegliche Gegenzeichnung (F-52).
--
-- Die Weisse Liste wird als jsonb-Differenzvergleich formuliert. Der
-- Unterschied ist wesentlich: Eine aufgezaehlte Spaltenliste liesse eine
-- SPAETER HINZUGEFUEGTE Spalte still durchs Raster fallen. Der Differenzvergleich
-- schuetzt sie automatisch mit.
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ((select id from kennung where name = 'abschluss'),
        (select id from profil where name = 'anna'),
        '2026-09-01 18:00+02', '2026-09-02 02:00+02',
        0, 0, 3000, 3000, -3000);

insert into tap (zeile) select lives_ok(
  format($$update public.kassenabschluss
              set gegenzeichner_id = %L, gegengezeichnet_am = now()
            where id = %L$$,
         (select id from kennung where name = 'profil_fremd'),
         (select id from kennung where name = 'abschluss')),
  'die nachtraegliche Gegenzeichnung geht durch — sie ist die einzige Ausnahme (F-52)');

insert into tap (zeile) select is(
  (select gegenzeichner_id from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001'),
  (select id from kennung where name = 'profil_fremd'),
  'und sie steht danach wirklich da');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss set gegenzeichner_id = %L
            where id = %L$$,
         (select id from profil where name = 'anna'),
         (select id from kennung where name = 'abschluss')),
  'SK090', null,
  'ein zweites Mal gegenzeichnen geht nicht — die Ausnahme gilt nur von NULL aus');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set gegenzeichner_id = null, gegengezeichnet_am = null
            where id = %L$$,
         (select id from kennung where name = 'abschluss')),
  'SK090', null,
  'und zuruecknehmen erst recht nicht');

-- Der schaerfste Fall: eine erlaubte Gegenzeichnung UND eine verbotene
-- Aenderung in derselben Anweisung. Wer nur "hat sich gegenzeichner_id
-- geaendert?" fragte, liesse sie durch.
insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000002',
        (select id from profil where name = 'anna'),
        '2026-09-02 18:00+02', '2026-09-03 02:00+02',
        0, 0, 0, 0, 0);

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set gegenzeichner_id = %L, gegengezeichnet_am = now(), ist_cent = 99999
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'$$,
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'Gegenzeichnung zusammen mit einer Betragsaenderung wird abgewiesen — die Weisse Liste vergleicht ALLE uebrigen Spalten');

-- Der Anlass gehoert NICHT auf die Weisse Liste — und DAS muss an einer noch
-- nicht gegengezeichneten Zeile gemessen werden. An einer bereits
-- gegengezeichneten scheitert JEDES update am allgemeinen Ast, weil die
-- Ausnahme `old.gegenzeichner_id is null` verlangt; die Probe waere dann
-- gruen, ohne ueber den Differenzvergleich etwas auszusagen.
insert into tap (zeile) select throws_ok(
  $$update public.kassenabschluss set anlass_art = 'probelauf'
     where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'$$,
  'SK090', null,
  'der Anlass laesst sich nicht nachtraeglich aendern — ein Probelauf bleibt einer');

-- Der schaerfste Fall fuer die neue Spalte: eine ERLAUBTE Gegenzeichnung und
-- eine Anlassaenderung in derselben Anweisung. Nur der Differenzvergleich
-- faengt das; eine Spaltenliste haette die neue Spalte nicht gekannt.
insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set gegenzeichner_id = %L, gegengezeichnet_am = now(),
                  anlass_art = 'probelauf'
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'$$,
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'Gegenzeichnung zusammen mit einer Anlassaenderung wird abgewiesen — der Differenzvergleich deckt auch die neue Spalte');

insert into tap (zeile) select throws_ok(
  $$update public.kassenabschluss set gegengezeichnet_am = now()
     where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'$$,
  'SK090', null,
  'ein Zeitpunkt ohne Gegenzeichner wird abgewiesen — beide gehoeren zusammen');

insert into tap (zeile) select throws_ok(
  $$delete from public.kassenabschluss where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000002'$$,
  'SK090', null,
  'ohne Protokollzeile wird eine Abrechnung nicht geloescht (Spez 3.89)');

-- ---------------------------------------------------------------------------
-- Die dritte Ausnahme: die Bestaetigung (Spez 3.22).
--
-- Eine eigene, noch UNBESTAETIGTE Zeile, und die Reihenfolge ist der Punkt:
-- Die Proben, die den Differenzvergleich messen, laufen, solange
-- bestaetigt_von noch null ist. An einer bestaetigten Zeile schluege jede
-- schon an "nur von null aus" an und sagte ueber den Vergleich nichts.
-- ---------------------------------------------------------------------------

insert into public.nutzer_profil (id, anzeigename, rolle)
values ('77777777-7777-4777-8777-000000000002', 'zzz-test-Dritte Kraft', 'benutzer');

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent,
   wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent)
values ('bbbbbbbb-bbbb-4bbb-8bbb-000000000003',
        (select id from profil where name = 'anna'),
        '2026-09-03 18:00+02', '2026-09-04 02:00+02',
        0, 0, 0, 0, 0);

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss set bestaetigt_von = %L
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'eine Person ohne Zeitpunkt wird abgewiesen — die Ausnahme verlangt beide Spalten');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set bestaetigt_von = %L, bestaetigt_am = now(), ist_cent = 99999
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'Bestaetigung zusammen mit einer Betragsaenderung wird abgewiesen — der Vergleich deckt alle uebrigen Spalten');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set bestaetigt_von = %L, bestaetigt_am = now(),
                  gegenzeichner_id = %L, gegengezeichnet_am = now()
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from kennung where name = 'profil_fremd'),
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'Bestaetigung und Gegenzeichnung in einer Anweisung werden abgewiesen — jede Ausnahme laesst nur ihr eigenes Paar durch');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set bestaetigt_von = %L, bestaetigt_am = now(),
                  bestaetigung_pflichtig = false
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from kennung where name = 'profil_fremd')),
  'SK090', null,
  'Bestaetigung zusammen mit dem Abschalten der Pflicht wird abgewiesen — der Stichtag ist unveraenderlich');

insert into tap (zeile) select throws_ok(
  format($$update public.kassenabschluss
              set bestaetigt_von = %L, bestaetigt_am = now()
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'die eigene Abrechnung bestaetigt niemand — die Bedingung faengt, was die Ausnahme durchlaesst');

insert into tap (zeile) select lives_ok(
  format($$update public.kassenabschluss
              set bestaetigt_von = %L, bestaetigt_am = now()
            where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
         (select id from kennung where name = 'profil_fremd')),
  'die Bestaetigung geht von null aus durch — sie ist die dritte Ausnahme (Spez 3.22)');

insert into tap (zeile) select is(
  (select bestaetigt_von from public.kassenabschluss
    where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'),
  (select id from kennung where name = 'profil_fremd'),
  'und sie steht danach wirklich da');

insert into tap (zeile) select throws_ok(
  $$update public.kassenabschluss
       set bestaetigt_von = '77777777-7777-4777-8777-000000000002', bestaetigt_am = now()
     where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
  'SK090', null,
  'ein zweites Bestaetigen durch eine andere Person geht nicht — die Ausnahme gilt nur von null aus');

insert into tap (zeile) select throws_ok(
  $$update public.kassenabschluss
       set bestaetigt_von = null, bestaetigt_am = null
     where id = 'bbbbbbbb-bbbb-4bbb-8bbb-000000000003'$$,
  'SK090', null,
  'und zuruecknehmen erst recht nicht');

-- Auch der Monatsabschluss: F-64 will, dass die Fassung von gestern die von
-- gestern bleibt.
insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
-- 2024-09: ein Monat vor dem Projektbeginn, den nie ein echter Abschluss
-- erreicht (siehe 060 -- die Handabnahme vom 13.09.2026 hat 2026-08 in dev belegt).
values ('ffffffff-ffff-4fff-8fff-000000000001', '2024-09', 1,
        (select id from profil where name = 'anna'), '{"umsatz_cent": 1}');

insert into tap (zeile) select throws_ok(
  $$update public.monatsabschluss set bericht_daten = '{"umsatz_cent": 2}'
     where id = 'ffffffff-ffff-4fff-8fff-000000000001'$$,
  'SK090', null,
  'ein Monatsabschluss wird nicht neu berechnet — Fassung 2 entsteht daneben (F-64)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
