-- ---------------------------------------------------------------------------
-- private.abschluss_soll — die Sollformel (F-50, F-14; Etappe 7).
--
-- DIES IST DER KERN DER GANZEN ETAPPE. Die Fallabelle des Entwurfs steht hier
-- als vier einzelne Zusicherungen, und FALL 4 STEHT ZUERST: Die Faelle 1 bis 3
-- unterscheiden sich zwischen der richtigen und der falschen Lesart gar nicht.
-- Wer der Reihe nach vorgeht, sieht dreimal gruen, bevor der eine Fall kommt,
-- der etwas misst.
--
-- WARUM DIE FORMEL EINEN EIGENEN HELFER HAT. Der Umsetzungsplan rechnete sie
-- im Rumpf von kassenabschluss_buchen. Dort ist sie nur ueber einen echten
-- Abschluss pruefbar — und ein echter Abschluss verschiebt den Periodenbeginn
-- auf now(), sodass in derselben Transaktion kein zweiter mehr moeglich ist
-- (kassenabschluss_zeitraum_vorwaerts verlangt bis > von). Vier Faelle
-- brauchten also vier Transaktionen und vier Dateien. Als Funktion mit
-- Zeitfenster als Parameter ist jeder Fall einzeln messbar, und F-60 ff.
-- bekommen dieselbe Rechnung spaeter geschenkt. Dass kassenabschluss_buchen
-- sie wirklich benutzt, misst 192 am Ende zu Ende.
--
-- DIE FENSTER LIEGEN IN DER ZUKUNFT UND SIND PAARWEISE DISJUNKT. Der Helfer
-- bekommt sein Fenster als Parameter, ist also nicht an now() gebunden. In der
-- Zukunft kann kein echter Bon liegen: public.kassieren weist eine Geraetezeit
-- mehr als fuenf Minuten voraus mit SK030 ab. Diese Datei ist damit gegen
-- alles immun, was eine Handabnahme in dev hinterlaesst — zugesichert und
-- nicht bloss wahrscheinlich.
--
--   Fall 1  [+1 h, +2 h)   Rueckgabe,   Original IN der Periode
--   Fall 2  [+2 h, +3 h)   Fehlbuchung, Original IN der Periode
--   Fall 3  [+3 h, +4 h)   Rueckgabe,   Original FRUEHER
--   Fall 4  [+4 h, +5 h)   Fehlbuchung, Original FRUEHER
--   Fall 5  [+6 h, +7 h)   leer
--   Fall 6  [+7 h, +8 h)   nur Bargeldvorgaenge
--   Fall 7  [+8 h, +9 h)   ein gewoehnlicher Verkauf
--   Fall 8  [+10 h, +11 h) Tresoruebergabe, GEBUCHT danach
--   Fall 9  [+11 h, +12 h) Tresoruebergabe, UEBERGEBEN davor
--
-- Die Originale der Faelle 3 und 4 liegen auf now() und damit vor jedem
-- Fenster.
--
-- FALL 8 UND FALL 9 MESSEN DIE FENSTERUNG AUF coalesce(uebergeben_am,
-- gebucht_am). Sie ist die ganze Datenbankseite der Tresoruebergabe: Eine
-- Uebergabe IST eine Entnahme und senkt den Soll ueber das bestehende case
-- schon richtig, nur zaehlt sie zu dem Zeitpunkt, an dem das Geld den Kasten
-- verliess, und nicht zu dem, an dem jemand es eintrug.
--
-- Die beiden Zeilen liegen in den Luecken der Fenstertabelle, damit keine
-- die andere stoert: Fall 8 wird bei +12 h 30 gebucht, Fall 9 bei +9 h 30
-- uebergeben — beides ausserhalb JEDES Fensters dieser Datei, auch unter
-- einer falschen Lesart.
--
-- BEIDE ZEILEN TRAGEN EINEN KOMMENTAR. Bis 3.51 trugen sie keinen und
-- massen damit nebenbei die gelockerte Kommentarpflicht; seit 3.51 verlangt
-- bargeld_bewegung_kommentar_pflicht von jedem Geldeintrag einen Kommentar,
-- auch von der Tresoruebergabe (390_kommentar_pflicht.sql).
--
-- GEMESSEN AM 09.09.2026, dass jeder der vier Faelle etwas misst. Vier
-- Mutanten der Formel, jeder gegen alle vier Faelle gehalten:
--
--   Mutant                                 stirbt an   ueberlebt
--   Korrektur ganz weggelassen             Fall 4      1, 2, 3
--   Korrektur ohne bargeld_zurueck         Fall 3      1, 2, 4
--   Korrektur ohne "Original ausserhalb"   Fall 2      1, 3, 4
--   Rueckgabe zusaetzlich abgezogen (F-50) Fall 1, 3   2, 4
--
-- Jeder Mutant faellt an einem ANDEREN Fall; keiner der vier ist entbehrlich.
-- Und der erste bestaetigt die Warnung des Umsetzungsplans woertlich: Die
-- falsche Lesart besteht die Faelle 1 bis 3 klaglos.
--
-- GEMESSEN AM 20.09.2026 fuer die Fensterung, zwei weitere Mutanten. Beide
-- wurden wirklich gefahren: die Mutation stand als create or replace in der
-- Testtransaktion, der rollback nahm sie zurueck.
--
--   Mutant                                 stirbt an       ueberlebt
--   Fenster weiter auf gebucht_am          Fall 8, Fall 9  1 bis 7
--   Fenster nur auf uebergeben_am          Fall 6          alle uebrigen
--
-- DIE ERWARTUNG WAR FALSCH, und das ist der Ertrag der Messung: Fall 8 sollte
-- den ersten Mutanten ueberleben. Er tut es nicht — mit gebucht_am faellt die
-- Uebergabe aus dem Fenster heraus, statt darin zu bleiben. Beide neuen Faelle
-- messen also etwas, keiner ist entbehrlich.
--
-- Der zweite Mutant faellt allein an Fall 6, weil ein gewoehnlicher
-- Bargeldvorgang gar kein uebergeben_am hat und ohne coalesce vollstaendig aus
-- der Rechnung fiele.
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). Siehe README.md.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'abschluss_soll',
  array['timestamp with time zone', 'timestamp with time zone', 'integer'],
  'private.abschluss_soll existiert mit der geplanten Signatur');

insert into tap (zeile) select function_privs_are('private', 'abschluss_soll',
  array['timestamp with time zone', 'timestamp with time zone', 'integer'],
  'authenticated', array[]::text[],
  'authenticated darf den Helfer NICHT aufrufen — er saehe sonst den Soll vor dem Zaehlen');

insert into tap (zeile) select function_privs_are('private', 'abschluss_soll',
  array['timestamp with time zone', 'timestamp with time zone', 'integer'],
  'anon', array[]::text[],
  'anon erst recht nicht');

-- ---------------------------------------------------------------------------
-- Die Bons der vier Faelle. Jeder Gegenbon traegt seine Summe negativ; das ist
-- die Aussage, die bereits in der Bonsumme steckt.
-- ---------------------------------------------------------------------------

-- Die beiden Originale der Faelle 3 und 4: sie liegen auf now() und damit
-- ausserhalb JEDES Fensters.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
select k.id,
       private.naechste_bonnummer(private.bon_jahr(now())),
       private.bon_jahr(now()),
       (select id from profil where name = 'anna'),
       (select id from public.preisliste where ist_standard),
       1000, now(), now()
  from (values ('88888888-8888-4888-8888-000000000193'::uuid),
               ('88888888-8888-4888-8888-000000000194'::uuid)) as k(id);

-- Fall 1: Original UND Gegenbon im Fenster, Geld ist zurueckgeflossen.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-000000000191',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '90 minutes')),
        private.bon_jahr(now() + interval '90 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        1000, now() + interval '90 minutes', now());

insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-00000000019a',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '100 minutes')),
        private.bon_jahr(now() + interval '100 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        -1000, '88888888-8888-4888-8888-000000000191', true,
        now() + interval '100 minutes', now());

-- Fall 2: Original UND Gegenbon im Fenster, es lag nie Geld dafuer im Kasten.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-000000000192',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '150 minutes')),
        private.bon_jahr(now() + interval '150 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        1000, now() + interval '150 minutes', now());

insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-00000000019b',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '160 minutes')),
        private.bon_jahr(now() + interval '160 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        -1000, '88888888-8888-4888-8888-000000000192', false,
        now() + interval '160 minutes', now());

-- Fall 3: Gegenbon im Fenster, Original FRUEHER, Geld ist zurueckgeflossen.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-00000000019c',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '210 minutes')),
        private.bon_jahr(now() + interval '210 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        -1000, '88888888-8888-4888-8888-000000000193', true,
        now() + interval '210 minutes', now());

-- Fall 4: Gegenbon im Fenster, Original FRUEHER, es floss kein Geld zurueck.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        storniert_bon_id, bargeld_zurueck, kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-00000000019d',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '270 minutes')),
        private.bon_jahr(now() + interval '270 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        -1000, '88888888-8888-4888-8888-000000000194', false,
        now() + interval '270 minutes', now());

-- Fall 6: drei Bargeldvorgaenge.
-- Die Entnahme traegt einen Zweck: Seit 20261124140000 ist er bei einer
-- Kassen-Entnahme Pflicht (bargeld_bewegung_zweck_pflicht).
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar, gebucht_am, zweck)
values ('dddddddd-dddd-4ddd-8ddd-000000000191', 'einlage',   2000,
        (select id from profil where name = 'anna'), 'Wechselgeld', now() + interval '430 minutes', null),
       ('dddddddd-dddd-4ddd-8ddd-000000000192', 'trinkgeld',  500,
        (select id from profil where name = 'anna'), 'vom Stammtisch', now() + interval '440 minutes', null),
       ('dddddddd-dddd-4ddd-8ddd-000000000193', 'entnahme',   300,
        (select id from profil where name = 'anna'), 'in den Tresor', now() + interval '450 minutes',
        'sonstiges');

-- Fall 7: ein gewoehnlicher Verkauf.
insert into public.bon (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent,
                        kassiert_am, empfangen_am)
values ('88888888-8888-4888-8888-00000000019e',
        private.naechste_bonnummer(private.bon_jahr(now() + interval '500 minutes')),
        private.bon_jahr(now() + interval '500 minutes'),
        (select id from profil where name = 'anna'),
        (select id from public.preisliste where ist_standard),
        1500, now() + interval '500 minutes', now());

-- Fall 8: uebergeben um +10 h 30, gebucht erst um +12 h 30. Das Geld verliess
-- den Kasten IM Fenster, eingetragen wurde es lange danach.
--
-- Fall 9: uebergeben um +9 h 30 — vor dem Fenster und in der Luecke zwischen
-- Fall 7 und Fall 8 —, gebucht um +11 h 30 und damit mitten im Fenster. Das
-- ist der Nachtrag: Beim Zaehlen der frueheren Periode fehlte das Geld
-- bereits, ein zweiter Abzug waere eine Doppelzaehlung.
insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                     gebucht_am, uebergeben_am, nachtraeglich)
values ('dddddddd-dddd-4ddd-8ddd-000000000198', 'entnahme', 400,
        (select id from profil where name = 'anna'), 'Abendkasse',
        now() + interval '750 minutes', now() + interval '630 minutes', false),
       ('dddddddd-dddd-4ddd-8ddd-000000000199', 'entnahme', 700,
        (select id from profil where name = 'anna'), 'Abendkasse',
        now() + interval '690 minutes', now() + interval '570 minutes', true);

-- ---------------------------------------------------------------------------
-- FALL 4 ZUERST: der einzige, der die Korrektur ueberhaupt braucht.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '4 hours', now() + interval '5 hours', 5000),
  5000,
  'Fall 4: der Gegenbon einer Fehlbuchung aus frueherer Periode senkt den Soll NICHT — heute bewegt sich kein Geld');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '3 hours', now() + interval '4 hours', 5000),
  4000,
  'Fall 3: der Gegenbon einer Rueckgabe aus frueherer Periode senkt den Soll — das Geld hat den Kasten verlassen');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '1 hour', now() + interval '2 hours', 5000),
  5000,
  'Fall 1: Rueckgabe, deren Original in derselben Periode liegt — die Bonsumme traegt die Aussage schon');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '2 hours', now() + interval '3 hours', 5000),
  5000,
  'Fall 2: Fehlbuchung, deren Original in derselben Periode liegt — eine Korrektur waere eine Doppelzaehlung');

-- ---------------------------------------------------------------------------
-- Die uebrigen Summanden
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '6 hours', now() + interval '7 hours', 5000),
  5000,
  'eine Periode ohne einen einzigen Bon ist kein Fehler — der Soll ist das Anfangswechselgeld');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '7 hours', now() + interval '8 hours', 5000),
  7200,
  'Einlage und Trinkgeld erhoehen den Soll, die Entnahme senkt ihn (F-17)');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '8 hours', now() + interval '9 hours', 5000),
  6500,
  'ein gewoehnlicher Verkauf erhoeht den Soll um seine Bonsumme');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '6 hours', now() + interval '7 hours', 0),
  0,
  'ohne Anfangswechselgeld faengt die Rechnung bei null an');

-- Das Fenster ist halboffen: der Bon auf der oberen Grenze zaehlt NICHT mit.
-- Genau daran haengt, dass kein Bon in zwei Abschluesse faellt (Abschnitt 4.7).
insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '8 hours', now() + interval '500 minutes', 5000),
  5000,
  'der Zeitraum ist halboffen — ein Bon genau auf der oberen Grenze zaehlt in die naechste Periode');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '500 minutes', now() + interval '9 hours', 5000),
  6500,
  'und faellt dort auf die untere Grenze, die mitzaehlt');

-- ---------------------------------------------------------------------------
-- Die Fensterung auf den Uebergabezeitpunkt. FALL 9 ZUERST, hier aber aus einem
-- anderen Grund als oben bei Fall 4: Beide Faelle unterscheiden die Lesarten
-- (gemessen, siehe Kopf). Fall 9 steht zuerst, weil er den GEFAEHRLICHEN Teil
-- misst. Unter der alten Lesart zaehlt Fall 8 die Uebergabe nur im falschen
-- Zeitraum — einmal und irgendwo. Fall 9 dagegen zieht dasselbe Geld ein
-- ZWEITES Mal ab: Es fehlte beim Zaehlen der frueheren Periode bereits und
-- erschiene nun auch im laufenden Soll. Der Abend zeigte einen Ueberschuss,
-- den niemand erklaeren kann.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '11 hours', now() + interval '12 hours', 5000),
  5000,
  'Fall 9: eine nachgetragene Uebergabe senkt den laufenden Soll NICHT — das Geld fehlte schon beim letzten Zaehlen');

insert into tap (zeile) select is(
  private.abschluss_soll(now() + interval '10 hours', now() + interval '11 hours', 5000),
  4600,
  'Fall 8: eine spaet gebuchte Uebergabe zaehlt zu dem Zeitraum, in dem das Geld den Kasten verliess');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
