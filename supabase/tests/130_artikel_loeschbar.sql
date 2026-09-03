-- ---------------------------------------------------------------------------
-- Ein Artikel ohne Buchungen laesst sich loeschen (F-34).
--
-- Die beiden tragenden Zusicherungen stehen nebeneinander: Was NIE gebucht
-- wurde, verschwindet; was gebucht wurde, nicht. Genau dazwischen liegt die
-- Ausnahme, die diese Etappe in private.verweigere_aenderung() einzieht.
--
-- DIESE DATEI LAEUFT ALS EIGENTUEMER, ohne Rollensimulation — das ist Absicht
-- und kein Versehen. Die Zusage des Unveraenderlichkeitstriggers lautet "auch
-- gegenueber dem Eigentuemer", und das schliesst den SQL-Editor des Dashboards
-- ein. Eine Rollensimulation praefte hier nur noch einmal die Privilegien und
-- liesse die Schicht ungeprueft, um die es geht.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000043'),
  ('unberuehrt',    '22222222-2222-4222-8222-000000000043'),
  ('verkauft',      '22222222-2222-4222-8222-000000000044'),
  ('bewegt',        '22222222-2222-4222-8222-000000000045'),
  ('geliefert',     '22222222-2222-4222-8222-000000000046'),
  ('gezaehlt',      '22222222-2222-4222-8222-000000000047'),
  ('nie_gebucht',   '22222222-2222-4222-8222-000000000048'),
  ('lieferant',     '33333333-3333-4333-8333-000000000043'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('bon',           '88888888-8888-4888-8888-000000000043'),
  ('eingang',       '99999999-9999-4999-8999-000000000043'),
  ('inventur',      'eeeeeeee-eeee-4eee-8eee-000000000043');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

-- Sechs Artikel: einer, der geloescht wird; je einer fuer JEDE der vier
-- Tabellen, die die Ausnahme abfragt; und ein sechster, der nie gebucht und
-- auch nie geloescht wird. Ohne die vier mittleren liesse sich in
-- private.verweigere_aenderung() jede der drei uebrigen not-exists-Bedingungen
-- streichen, ohne dass die Suite rot wuerde (M1); wozu der sechste da ist,
-- steht bei der update-Zusicherung ganz unten.
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'unberuehrt'), 'zzz-test-Vertippt',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'verkauft'), 'zzz-test-Pils',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'bewegt'), 'zzz-test-Schwund',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'geliefert'), 'zzz-test-Geliefert',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'gezaehlt'), 'zzz-test-Gezaehlt',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'nie_gebucht'), 'zzz-test-Nie gebucht',
        (select id from kennung where name = 'kategorie'));

-- Alle bekommen einen Preis. Genau der machte den Artikel bisher unloeschbar.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
select (select id from kennung where name = 'standardliste'), k.id, 350
  from kennung k
 where k.name in ('unberuehrt', 'verkauft', 'bewegt', 'geliefert', 'gezaehlt',
                  'nie_gebucht');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- Nur der zweite Artikel wird gebucht. Der Zeitpunkt liegt relativ zu now(),
-- nie absolut — die Begruendung steht in supabase/tests/README.md.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'), 9500,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 350,
        now() - interval '2 hours');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'verkauft'), 1, 350);

-- Je eine Buchung in den drei uebrigen Tabellen, jede fuer sich allein an
-- einem eigenen Artikel — so haelt jede Zusicherung unten genau EINE der vier
-- not-exists-Bedingungen fest und nicht zwei zugleich.

-- bestand_bewegung: schwund ist die einzige beleglose Bewegung und dafuer
-- begruendungspflichtig — die billigste Art, diese Tabelle allein zu treffen.
insert into public.bestand_bewegung (artikel_id, menge, typ, kommentar, nutzer_id)
values ((select id from kennung where name = 'bewegt'), -1, 'schwund',
        'zzz-test-Bruch beim Einraeumen',
        (select id from profil where name = 'anna'));

-- wareneingang_position
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Brauerei');
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        (now() - interval '2 hours')::date, 2000);
insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'geliefert'), 1, 20, 2000);

-- inventur_position, und zwar mit soll_menge = ist_menge. Der Fall, um den es
-- geht: Die Zaehlung stimmte, also entstand KEINE Bestandsbewegung. Nur
-- inventur_position haelt diesen Artikel fest (F-65).
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ((select id from kennung where name = 'inventur'),
        (select id from profil where name = 'anna'), now() - interval '2 hours');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ((select id from kennung where name = 'inventur'),
        (select id from kennung where name = 'gezaehlt'), 0, 0);

-- --------------------------------------------------------------------------
-- Der unberuehrte Artikel verschwindet, samt Preis und Bestandszeile
-- --------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$delete from public.artikel where id = %L$$,
         (select id from kennung where name = 'unberuehrt')),
  'ein Artikel ohne jede Buchung laesst sich loeschen (F-34)');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position
    where artikel_id = '22222222-2222-4222-8222-000000000043'), 0::bigint,
  'sein Preisstand faellt per Kaskade mit — durch den Trigger hindurch, nicht an ihm vorbei');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000043'), 0::bigint,
  'und seine Bestandszeile ebenso');

-- --------------------------------------------------------------------------
-- Der gebuchte Artikel bleibt — und sein Preis erst recht
-- --------------------------------------------------------------------------

-- KEIN Fehlercode zugesichert, und das ist Absicht. Zwei Waechter weisen diese
-- Loeschung unabhaengig voneinander ab: der Fremdschluessel von bon_position mit
-- 23503 und, ueber die neue Kaskade, der Unveraenderlichkeitstrigger auf
-- preisliste_position mit SK090. Welcher zuerst spricht, entscheidet die
-- Zuendreihenfolge der RI-Trigger — ihre Namen tragen OIDs und werden als
-- Zeichenketten sortiert. Beide Ausgaenge sind richtig; ein fest zugesicherter
-- Code waere eine Wette auf die Vergabe der naechsten OID.
insert into tap (zeile) select throws_ok(
  format($$delete from public.artikel where id = %L$$,
         (select id from kennung where name = 'verkauft')),
  null, null,
  'ein Artikel mit Bonposition laesst sich nicht loeschen — von welchem Waechter, ist offen');

-- Weil der Code offen bleibt, wird das ERGEBNIS geprueft. Das ist ohnehin die
-- schaerfere Aussage: Sie belegt, dass die Kaskade nicht zur Haelfte gelaufen
-- ist, bevor jemand abbrach.
insert into tap (zeile) select is(
  (select count(*) from public.artikel
    where id = '22222222-2222-4222-8222-000000000044'), 1::bigint,
  'der gebuchte Artikel steht danach noch da');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position
    where artikel_id = '22222222-2222-4222-8222-000000000044'), 1::bigint,
  'sein Preisstand auch — die Kaskade ist nicht zur Haelfte gelaufen');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000044'), 1::bigint,
  'und seine Bestandszeile ebenso');

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position where artikel_id = %L$$,
         (select id from kennung where name = 'verkauft')),
  'SK090', null,
  'und sein Preisstand auch einzeln nicht — die Ausnahme ist eng, nicht offen');

-- --------------------------------------------------------------------------
-- Dieselbe Sperre fuer die drei uebrigen Tabellen der Ausnahme (M1)
--
-- Die Migration behauptet "ALLE VIER Tabellen". Ohne diese Zusicherungen waere
-- das eine Behauptung ohne Pruefung (M4): Man koennte drei der vier
-- not-exists-Bedingungen aus private.verweigere_aenderung() streichen und die
-- Suite bliebe gruen.
--
-- Bewusst in der Form des DIREKTEN delete auf preisliste_position und nicht
-- ueber `delete from public.artikel`: So spricht nur der
-- Unveraenderlichkeitstrigger, SK090 ist damit bestimmt, und geprueft wird
-- genau der Zweig, den diese Aufgabe anfasst. Ueber den Artikel liefe die
-- Loeschung ohnehin schon am unveraenderten restrict-Fremdschluessel der
-- jeweiligen Tabelle auf — das sagte nichts ueber den Trigger.
-- --------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position where artikel_id = %L$$,
         (select id from kennung where name = 'bewegt')),
  'SK090', null,
  'ein Artikel mit Bestandsbewegung haelt seinen Preisstand ebenso fest');

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position where artikel_id = %L$$,
         (select id from kennung where name = 'geliefert')),
  'SK090', null,
  'ein Artikel mit Wareneingangsposition auch');

-- Der Grund, warum inventur_position ueberhaupt in der Bedingung steht: Die
-- Zaehlung stimmte, es entstand keine Bewegung — und trotzdem darf der Artikel
-- nicht verschwinden (F-65). Ohne diese Zeile pruefte niemand, dass die vierte
-- Bedingung nicht ueberfluessig ist.
insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where artikel_id = '22222222-2222-4222-8222-000000000047'), 0::bigint,
  'die stimmige Zaehlung erzeugte KEINE Bestandsbewegung — die Sperre kann nur von inventur_position kommen');

insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste_position where artikel_id = %L$$,
         (select id from kennung where name = 'gezaehlt')),
  'SK090', null,
  'und ein nur gezaehlter Artikel erst recht — inventur_position ist die vierte Tabelle (F-65)');

-- --------------------------------------------------------------------------
-- Die unbedingte Sperre bleibt unbedingt: update und truncate
--
-- ZWEI Artikel fuer das update, und der zweite ist der eigentliche Test.
--
-- Am GEBUCHTEN Artikel ist die Zusicherung schon durch die vier
-- not-exists-Bedingungen gruen — sie unterscheidet dort gar nicht, worum es
-- geht. Ein kuenftiger Patch, der die neue Ausnahme versehentlich auf update
-- ausweitete
--
--     if tg_op in ('DELETE', 'UPDATE') and tg_table_name = 'preisliste_position'
--       ... return coalesce(new, old);
--
-- wuerfe am gebuchten Artikel weiterhin SK090, weil die vier Bedingungen dort
-- falsch sind, und bliebe unbemerkt.
--
-- Erst am NIE GEBUCHTEN Artikel, wo alle vier Bedingungen WAHR sind und die
-- Ausnahme also greifen wuerde, haelt die Grenze "nur DELETE, nie UPDATE"
-- ueberhaupt etwas fest. Genau an ihr haengt F-44: nie ueberschrieben ist eine
-- ANDERE Aussage als nie geloescht.
--
-- Warum ein SECHSTER Artikel und nicht der unberuehrte: Der ist weiter oben
-- geloescht worden, an ihm laesst sich danach nichts mehr pruefen.
-- --------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$update public.preisliste_position set preis_cent = 999 where artikel_id = %L$$,
         (select id from kennung where name = 'verkauft')),
  'SK090', null,
  'ueberschrieben wird ein Preis NIE — F-44 verlangt das, unabhaengig von Buchungen');

insert into tap (zeile) select throws_ok(
  format($$update public.preisliste_position set preis_cent = 999 where artikel_id = %L$$,
         (select id from kennung where name = 'nie_gebucht')),
  'SK090', null,
  'auch beim NIE gebuchten Artikel nicht — die Ausnahme gilt dem delete, nicht dem update (F-44)');

insert into tap (zeile) select throws_ok(
  'truncate public.preisliste_position',
  'SK090', null,
  'und truncate erst recht nicht');

-- --------------------------------------------------------------------------
-- Die Eigenschaften der Funktion selbst
--
-- Diese drei sind KEINE Verhaltensproben, und genau deshalb stehen sie da: Die
-- Datei laeuft als Eigentuemer, auf den RLS ohnehin nicht angewandt wird — ein
-- Rueckfall auf security invoker bliebe hier verhaltensgleich und damit
-- unsichtbar. Erst im Betrieb, unter einem Benutzer, saehe die Ausnahme dann zu
-- wenige Zeilen und liesse einen gebuchten Artikel als unberuehrt durch.
-- supabase/tests/README.md macht die Metadatenpruefung fuer die Helfer in
-- private zur Regel; mit dieser Migration faellt verweigere_aenderung darunter.
-- --------------------------------------------------------------------------

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'verweigere_aenderung'),
  'verweigere_aenderung ist security definer — die Ausnahme braucht die ungefilterte Sicht auf alle vier Tabellen');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'verweigere_aenderung'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.verweigere_aenderung()', 'EXECUTE'),
  'authenticated darf sie NICHT ausfuehren — Postgres vergibt execute sonst an PUBLIC');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
