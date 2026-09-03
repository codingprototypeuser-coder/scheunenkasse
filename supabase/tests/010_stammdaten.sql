-- ---------------------------------------------------------------------------
-- Stammdaten: Tabellen, Privilegien, RLS und Bedingungen.
--
-- Die wichtigsten Zusicherungen hier sind die NEGATIVEN: dass authenticated
-- auf artikel nicht schreiben darf, dass die Rolle benutzer weder
-- Einstandspreise noch Lieferanten sieht, und dass ein gesperrter Nutzer gar
-- nichts sieht. Eine Suite, die nur prueft, was funktioniert, uebersieht genau
-- die Loecher, wegen derer es sie gibt.
--
-- Seit Etappe 4 sind kategorie und lieferant fuer authenticated schreibbar,
-- gefiltert per Policy — geprueft in 110_stammdaten_schreiben.sql. artikel
-- bleibt hier verboten und wird es auch bleiben: Anlegen und Aendern gehen
-- dort ueber public.artikel_speichern, nie ueber ein direktes grant.
--
-- Die Testdaten tragen das Praefix "zzz-test-" und werden ueber ihre feste
-- Kennung wiedergefunden, nie ueber ein count(*) auf der ganzen Tabelle. Ab
-- Etappe 4 legt die Pflegemaske in dev echte Artikel an; ein Test, der alle
-- zaehlt, wuerde dann rot, ohne dass etwas kaputt ist.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Feste Kennungen, damit jede Zusicherung genau ihre eigene Zeile trifft.
create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie', '11111111-1111-4111-8111-000000000001'),
  ('artikel',   '22222222-2222-4222-8222-000000000001'),
  ('lieferant', '33333333-3333-4333-8333-000000000001');

-- ---------------------------------------------------------------------------
-- Die Tabellen und ihre Form
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'kategorie', 'kategorie existiert');
insert into tap (zeile) select has_table('public', 'artikel',   'artikel existiert');
insert into tap (zeile) select has_table('public', 'lieferant', 'lieferant existiert');

insert into tap (zeile) select col_is_pk('public', 'artikel', 'id', 'artikel.id ist Primaerschluessel');

insert into tap (zeile) select col_is_null(
  'public', 'artikel', 'einkaufspreis_cent',
  'einkaufspreis_cent ist nullbar — unbekannt ist nicht null (F-62)');

insert into tap (zeile) select col_not_null(
  'public', 'artikel', 'kategorie_id',
  'jeder Artikel gehoert zu einer Kategorie');

-- ---------------------------------------------------------------------------
-- Privilegienschicht. Unabhaengig von jeder Policy — und genau deshalb der
-- Teil, der die Loecher findet, die eine policy-orientierte Suite uebersieht.
--
-- has_any_column_privilege statt has_table_privilege: Die Grants dieses
-- Projekts sind spaltenweise, tabellenweit gibt es sie nicht.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.artikel', 'SELECT'),
  'authenticated darf artikel lesen');

-- Die schaerfste Zusicherung dieser Datei. Eine Policy koennte das nicht
-- leisten: RLS filtert Zeilen, keine Spalten, und alle drei App-Rollen sind
-- fuer Postgres dieselbe Rolle authenticated. Waere die Spalte vergeben,
-- laese jede Tresenkraft saemtliche Einstandspreise (Spezifikation Abschnitt 3
-- stellt "Auswertungen einsehen" fuer benutzer auf nein).
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'einkaufspreis_cent', 'SELECT'),
  'authenticated darf einkaufspreis_cent NICHT lesen — Rohertrag ist Verwaltersache (F-62)');

insert into tap (zeile) select ok(
  has_column_privilege('authenticated', 'public.artikel', 'bezeichnung', 'SELECT'),
  'die Bezeichnung dagegen schon — ohne sie gibt es keine Kachel');

-- Schreibrechte: fuer artikel und alle vier Wege durchgeprueft. Nur INSERT zu
-- pruefen liesse ein spaeter versehentlich vergebenes UPDATE gruen durchgehen,
-- und dann koennte jede Tresenkraft den Einstandspreis umschreiben. Die
-- positive Form fuer kategorie und lieferant steht in
-- 110_stammdaten_schreiben.sql.
do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['artikel', 'kategorie', 'lieferant'] loop
    -- Seit Etappe 4 hat authenticated Schreibrechte auf kategorie und
    -- lieferant; gefiltert wird per Policy, geprueft in
    -- 110_stammdaten_schreiben.sql.
    -- Fuer artikel gilt das Verbot weiter und wird nie fallen: Anlegen und
    -- Aendern gehen dort ueber public.artikel_speichern, und ein grant hier
    -- gaebe jeder Tresenkraft den Einstandspreis.
    if t = 'artikel' then
      foreach r in array array['INSERT', 'UPDATE'] loop
        insert into tap (zeile) select ok(
          not has_any_column_privilege('authenticated', 'public.' || t, r),
          format('authenticated darf %s NICHT %s', t, lower(r)));
      end loop;
      insert into tap (zeile) select ok(
        not has_table_privilege('authenticated', 'public.' || t, 'DELETE'),
        format('authenticated darf %s NICHT delete', t));
    end if;

    -- truncate und anon gelten unveraendert fuer alle drei: truncate ginge an
    -- RLS vorbei, und anon hat auf Stammdaten ueberhaupt nichts zu suchen.
    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.' || t, 'TRUNCATE'),
      format('authenticated darf %s NICHT truncate — truncate geht an RLS vorbei', t));
    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
      format('anon sieht %s gar nicht', t));
  end loop;
end
$rechte$;

-- ---------------------------------------------------------------------------
-- RLS als zweite Schicht
-- ---------------------------------------------------------------------------

do $rls$
declare t text;
begin
  foreach t in array array['artikel', 'kategorie', 'lieferant'] loop
    insert into tap (zeile) select ok(
      (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      format('RLS ist auf %s eingeschaltet', t));
  end loop;
end
$rls$;

-- ---------------------------------------------------------------------------
-- Bedingungen: was die Datenbank ablehnen muss
-- ---------------------------------------------------------------------------

insert into tap (zeile)
select lives_ok(
  format($$insert into public.kategorie (id, bezeichnung, sortierung)
           values (%L, 'zzz-test-Bier', 10)$$, (select id from kennung where name = 'kategorie')),
  'eine Kategorie laesst sich anlegen');

insert into tap (zeile)
select lives_ok(
  format($$insert into public.artikel (id, bezeichnung, groesse, kategorie_id,
                                       gebinde_groesse, einkaufspreis_cent)
           values (%L, 'zzz-test-Pils', '0,5 l', %L, 20, 80)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'kategorie')),
  'ein Artikel laesst sich anlegen');

insert into tap (zeile)
select throws_ok(
  format($$insert into public.artikel (bezeichnung, groesse, kategorie_id)
           values ('  zzz-TEST-pils  ', ' 0,5 L ', %L)$$,
         (select id from kennung where name = 'kategorie')),
  '23505', null,
  'derselbe Artikel ein zweites Mal wird abgewiesen — auch mit anderer Schreibweise');

insert into tap (zeile)
select throws_ok(
  format($$insert into public.artikel (bezeichnung, kategorie_id) values ('   ', %L)$$,
         (select id from kennung where name = 'kategorie')),
  '23514', null,
  'ein leerer Artikelname wird abgewiesen — er waere eine unsichtbare Kachel');

insert into tap (zeile)
select throws_ok(
  format($$insert into public.artikel (bezeichnung, kategorie_id, gebinde_groesse)
           values ('zzz-test-Cola', %L, 0)$$, (select id from kennung where name = 'kategorie')),
  '23514', null,
  'Gebindegroesse 0 wird abgewiesen — der Bestellvorschlag teilte durch null');

insert into tap (zeile)
select throws_ok(
  format($$insert into public.artikel (bezeichnung, kategorie_id, einkaufspreis_cent)
           values ('zzz-test-Wasser', %L, -1)$$, (select id from kennung where name = 'kategorie')),
  '23514', null,
  'ein negativer Einkaufspreis wird abgewiesen');

-- Ohne Laengengrenze meldete das nicht diese Bedingung, sondern 54000 aus dem
-- Btree-Index — eine Meldung, die die Pflegemaske unveraendert durchreichte.
insert into tap (zeile)
select throws_ok(
  format($$insert into public.artikel (bezeichnung, groesse, kategorie_id)
           values ('zzz-test-Lang', repeat('x', 500), %L)$$,
         (select id from kennung where name = 'kategorie')),
  '23514', null,
  'eine ueberlange Groesse wird als Bedingung abgewiesen, nicht als Btree-Fehler');

insert into tap (zeile)
select throws_ok(
  format($$delete from public.kategorie where id = %L$$,
         (select id from kennung where name = 'kategorie')),
  '23503', null,
  'eine Kategorie mit Artikeln laesst sich nicht loeschen');

-- ---------------------------------------------------------------------------
-- Was ein angemeldeter Nutzer wirklich sieht.
--
-- Das ist die Zusicherung, die die Policy prueft statt nur ihre Existenz.
-- Gezaehlt wird ueber die eigene Kennung, nicht ueber die ganze Tabelle.
-- ---------------------------------------------------------------------------

insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');

create temporary table sicht (wer text, was text, n bigint);
-- Die temporaere Tabelle gehoert der Login-Rolle. Ohne dieses grant kann
-- authenticated seine Sicht nicht hineinschreiben — der Test scheiterte dann
-- an 42501 auf pg_temp, nicht an der geprueften Sache.
grant insert, select on sicht to authenticated;

-- Anna: aktives Profil, Rolle benutzer
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'artikel',
  count(*) from public.artikel   where id = '22222222-2222-4222-8222-000000000001';
insert into sicht select 'anna', 'lieferant',
  count(*) from public.lieferant where id = '33333333-3333-4333-8333-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'artikel'), 1::bigint,
  'Anna sieht den angelegten Artikel');

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'lieferant'), 0::bigint,
  'Anna als benutzer sieht KEINEN Lieferanten — Einkauf ist Verwaltersache (Abschnitt 3)');

-- Dieselbe Anna, kurzzeitig zur Verwalterin gemacht. Die Aenderung faellt mit
-- dem rollback am Ende weg und beweist, dass die Policy an der Rolle haengt
-- und nicht am Nutzer.
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'lieferant',
  count(*) from public.lieferant where id = '33333333-3333-4333-8333-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'lieferant'), 1::bigint,
  'dieselbe Anna als Verwalterin sieht ihn — die Policy haengt an der Rolle');

-- Bernd: Profil vorhanden, aber deaktiviert
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'bernd', 'artikel',
  count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'bernd' and was = 'artikel'), 0::bigint,
  'der gesperrte Bernd sieht keinen Artikel — beim naechsten Zugriff, nicht erst nach Tokenablauf (F-03)');

-- anon kommt gar nicht erst bis zur Policy: Ohne Leseprivileg endet der
-- Versuch mit 42501. Das ist der Unterschied, den Leitplanke 1 meint —
-- Privilegien VOR Policies. Ein Test, der hier 0 Zeilen erwartet, wuerde
-- schweigend gruen bleiben, wenn jemand spaeter ein Leseprivileg vergibt und
-- sich allein auf die Policy verlaesst.
create temporary table befund (schluessel text, wert text);

do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.kategorie limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_kategorie', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_kategorie'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
