-- ---------------------------------------------------------------------------
-- Einfache Woerter in den Saetzen der Datenbank (Spezifikation 3.0).
--
-- Gegenstueck zu scripts/text-woerter.mjs: Jede raise exception, jeder
-- format(...)-Satz und die hinweise des Monatsberichts erscheinen am Tresen
-- unveraendert. Ein altes Wort dort ist genauso ein Befund wie eines im
-- Client. Gemessen wird der AKTUELLE Rumpf in pg_proc, nicht die
-- Migrationsdateien: Eine spaetere create-or-replace-Migration, die einen
-- alten Satz zurueckbringt, faellt hier auf.
--
-- WIE GELESEN WIRD:
--   1. Rumpf jeder Funktion in public und private (nur plpgsql und sql;
--      C-Funktionen haben keinen Satz).
--   2. Kommentare entfernen. Ein Apostroph im Kommentar ("geht's") wuerde
--      sonst das Literal-Paaren verschieben, und ein Kommentar ist kein
--      Bildschirmtext.
--   3. Alle Literale '...' ziehen, '' wird zu '.
--   4. Nur Literale mit Grossbuchstaben behalten: Ein Satz beginnt gross oder
--      traegt Nomen. 'entnahme' oder 'probelauf' sind Typwerte.
--   5. "Früher: ... ." entfernen (wie im Client erlaubt).
--   6. Dieselben Muster wie VERBOTEN in scripts/text-woerter.mjs. Wer dort
--      eines ergaenzt, ergaenzt es hier.
--
-- Eine Zusicherung je Muster; die Fundstellen stehen als "funktion: satz"
-- im Fehltext (is() zeigt das Array, das es bekommen hat).
--
-- collate "C": Reihenfolge unabhaengig von der Datenbankkollation.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table funktionssatz as
with rumpf as (
  select n.nspname || '.' || p.proname as funktion,
         regexp_replace(
           regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'),
           '--[^\n]*', ' ', 'g') as quelltext
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
   where n.nspname in ('public', 'private')
     and l.lanname in ('plpgsql', 'sql')
), literal as (
  select r.funktion, replace(m[1], '''''', '''') as satz
    from rumpf r,
         regexp_matches(r.quelltext, '''((?:[^'']|'''')*)''', 'g') as m
)
select distinct funktion,
       satz,
       regexp_replace(satz, 'Früher: [^.]*\.', ' ', 'g') as bereinigt
  from literal
 where satz ~ '[A-ZÄÖÜ]';

create temporary table muster (nr serial primary key, wort text, muster text);
insert into muster (wort, muster) values
  ('Abschluss',          'Abschluss|abschluss|Abschlüss|abschlüss'),
  ('abschließen',        'abschließ|Abschließ'),
  ('Bargeldvorgang',     'Bargeldvorgang|Bargeldvorgäng'),
  ('Sollbestand',        'Sollbestand'),
  ('Differenz',          'Differenz'),
  ('Wechselgeldrest',    'Wechselgeldrest'),
  ('Gebinde',            'Gebinde|gebinde'),
  ('Einstandspreis',     'Einstandspreis'),
  ('Mindestbestand',     'Mindestbestand'),
  ('Zielbestand',        'Zielbestand'),
  ('Bestellvorschlag',   'Bestellvorschlag'),
  ('Sonderliste',        'Sonderliste'),
  ('Auswertung',         'Auswertung'),
  ('Stammdaten',         'Stammdaten'),
  ('Artikel',            'Artikel'),
  ('Kategorie',          'Kategorie'),
  ('Wareneingang',       'Wareneingang|Wareneingäng'),
  ('Standardpreis',      'Standardpreis|Standardliste'),
  ('Storno',             'Storn|storn'),
  ('Gegenbon',           'Gegenbon'),
  ('Rohertrag',          'Rohertrag'),
  ('Fassung',            'Fassung'),
  ('Verspätet',          'Verspätet|verspätet'),
  ('Gegenzeichnung',     'Gegenzeichn|gegenzeichn|gegengezeichnet'),
  ('Übergabe',           'Übergabe|übergabe'),
  ('Kasseneröffnung',    'Kasseneröffnung'),
  ('Einlage',            'Einlage'),
  ('Entnahme',           'Entnahme'),
  ('Anlass',             'Anlass'),
  ('Periode',            'Periode'),
  ('Laufender Zeitraum', 'Laufender Zeitraum'),
  ('Negativ',            'Negativ'),
  ('Ist-Menge',          'Ist-Menge'),
  ('Kasten',             'Kasten(?! oder Karton)'),
  ('Kästen',             '(?<!volle )Kästen(?! oder Kartons)'),
  -- Nur "Lieferant" (N2-4): Lieferdatum, Lieferschein und Lieferung fehlen
  -- hier mit Absicht. Die uebrigen Saetze von wareneingang_buchen behalten sie;
  -- der Hinweissatz der Monatsabrechnung spricht seit 20261128110000 neu
  -- (Positivprobe unten).
  ('Lieferant',          'Lieferant');

-- Gegenprobe der Leseweise: Ohne gefundene Saetze waere jede Zusicherung
-- unten gruen, auch wenn regexp_matches oder der Filter versagen.
insert into tap (zeile) select ok(
  (select count(*) from funktionssatz) > 100,
  'die Probe liest Sätze aus den Funktionsrümpfen');

-- Der Veto-Satz steht in Stuecken im Rumpf ('Bei ' || namen || ' hat sich
-- ...'); gesucht wird das Stueck mit dem neuen Wort.
insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.bestand_korrigieren'
             and satz = ' hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.'),
  'die Probe findet den Veto-Satz mit „Getränk“ in bestand_korrigieren');

-- Die Saetze zum Geschaeft (SK044) und zum Einkaufsdatum (SK045) stehen im Rumpf.
insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.wareneingang_buchen'
             and satz = 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'),
  'die Probe findet SK044 mit „Geschäft“ in wareneingang_buchen');

insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.kassenzettel_zuordnungen_speichern'
             and satz = 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'),
  'die Probe findet SK044 mit „Geschäft“ in kassenzettel_zuordnungen_speichern');

insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.wareneingang_buchen'
             and satz = 'Das Einkaufsdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'),
  'die Probe findet SK045 mit „Einkaufsdatum“ in wareneingang_buchen');

-- Der Hinweissatz neuer Monatsabrechnungen (I1): der neue Satz steht im Rumpf,
-- die alten Woerter nicht mehr.
insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.monatsabschluss_buchen'
             and satz = 'Mindestens ein Einkauf wurde in einem anderen Kalendermonat erfasst, als sein Einkaufsdatum liegt.'),
  'die Probe findet den Hinweissatz mit „Einkaufsdatum“ in monatsabschluss_buchen');

insert into tap (zeile) select ok(
  not exists (select 1 from funktionssatz
               where funktion = 'public.monatsabschluss_buchen'
                 and satz ~ 'Lieferung|Lieferdatum'),
  'kein „Lieferung“ und kein „Lieferdatum“ mehr in einem Satz von monatsabschluss_buchen');

insert into tap (zeile)
select is(
  coalesce((select array_agg(f.funktion || ': ' || f.satz
                             order by f.funktion collate "C", f.satz collate "C")
              from funktionssatz f
             where f.bereinigt ~ m.muster),
           '{}'::text[]),
  '{}'::text[],
  'kein „' || m.wort || '“ in einem Funktionssatz')
  from muster m
 order by m.nr;

-- "Zaehlung" prueft der Waechter nicht (zu allgemein, siehe text-woerter.mjs).
-- bestand_korrigieren ist aber die Funktion hinter der Seite "Nachzaehlen";
-- dort spraeche "Die Zählung ..." eine zweite Sprache. Inventur behaelt das
-- Wort (siehe 20261124090200_woerter_lager.sql).
insert into tap (zeile) select is(
  coalesce((select array_agg(f.satz order by f.satz collate "C")
              from funktionssatz f
             where f.funktion = 'public.bestand_korrigieren'
               and f.bereinigt ~ 'Zählung'),
           '{}'::text[]),
  '{}'::text[],
  'kein „Zählung“ in den Sätzen von bestand_korrigieren');

insert into tap (zeile) select ok(
  exists (select 1 from funktionssatz
           where funktion = 'public.bestand_korrigieren'
             and satz = 'Das Nachzählen hat keine Kennung. Bitte den Vorgang wiederholen.'),
  'bestand_korrigieren spricht vom „Nachzählen“');

-- Die Standardpreisliste ist eine Einstellung und traegt ihren Namen als
-- Zeile; am Bildschirm steht er unveraendert.
insert into tap (zeile) select is(
  (select bezeichnung from public.preisliste where ist_standard),
  'Normale Preise',
  'die Standardliste heißt „Normale Preise“');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
