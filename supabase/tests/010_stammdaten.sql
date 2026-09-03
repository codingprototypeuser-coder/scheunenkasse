-- ---------------------------------------------------------------------------
-- Stammdaten: Tabellen, Privilegien, RLS und Bedingungen.
--
-- Die wichtigsten Zusicherungen hier sind die NEGATIVEN: dass authenticated
-- auf keiner Stammdatentabelle schreiben darf und dass ein gesperrter Nutzer
-- gar nichts sieht. Eine Suite, die nur prueft, was funktioniert, uebersieht
-- genau die Loecher, wegen derer es sie gibt.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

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

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.artikel', 'INSERT'),
  'authenticated darf artikel NICHT anlegen (Schreibrechte kommen in E4 per Policy)');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.artikel', 'UPDATE'),
  'authenticated darf artikel NICHT aendern');

insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.artikel', 'DELETE'),
  'authenticated darf artikel NICHT loeschen');

-- TRUNCATE unterliegt KEINER Policy. Waere das Recht da, koennte ein
-- Angemeldeter die Stammdaten leeren, ohne dass RLS es bemerkt.
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.artikel', 'TRUNCATE'),
  'authenticated darf artikel NICHT leeren — truncate geht an RLS vorbei');

insert into tap (zeile) select ok(
  not has_any_column_privilege('anon', 'public.artikel', 'SELECT'),
  'anon sieht die Artikel gar nicht');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.kategorie', 'INSERT'),
  'authenticated darf kategorie NICHT anlegen');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.lieferant', 'INSERT'),
  'authenticated darf lieferant NICHT anlegen');

-- ---------------------------------------------------------------------------
-- RLS als zweite Schicht
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.artikel'::regclass),
  'RLS ist auf artikel eingeschaltet');

insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.kategorie'::regclass),
  'RLS ist auf kategorie eingeschaltet');

insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.lieferant'::regclass),
  'RLS ist auf lieferant eingeschaltet');

-- ---------------------------------------------------------------------------
-- Bedingungen: was die Datenbank ablehnen muss
-- ---------------------------------------------------------------------------

insert into tap (zeile)
select lives_ok(
  $$insert into public.kategorie (id, bezeichnung, sortierung)
    values ('11111111-1111-4111-8111-000000000001', 'Bier', 10)$$,
  'eine Kategorie laesst sich anlegen');

insert into tap (zeile)
select lives_ok(
  $$insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse, einkaufspreis_cent)
    values ('22222222-2222-4222-8222-000000000001', 'Pils', '0,5 l',
            '11111111-1111-4111-8111-000000000001', 20, 80)$$,
  'ein Artikel laesst sich anlegen');

insert into tap (zeile)
select throws_ok(
  $$insert into public.artikel (bezeichnung, groesse, kategorie_id)
    values ('  pils  ', ' 0,5 L ', '11111111-1111-4111-8111-000000000001')$$,
  '23505',
  null,
  'derselbe Artikel ein zweites Mal wird abgewiesen — auch mit anderer Schreibweise');

insert into tap (zeile)
select throws_ok(
  $$insert into public.artikel (bezeichnung, kategorie_id)
    values ('   ', '11111111-1111-4111-8111-000000000001')$$,
  '23514',
  null,
  'ein leerer Artikelname wird abgewiesen — er waere eine unsichtbare Kachel');

insert into tap (zeile)
select throws_ok(
  $$insert into public.artikel (bezeichnung, kategorie_id, gebinde_groesse)
    values ('Cola', '11111111-1111-4111-8111-000000000001', 0)$$,
  '23514',
  null,
  'Gebindegroesse 0 wird abgewiesen — der Bestellvorschlag teilte durch null');

insert into tap (zeile)
select throws_ok(
  $$insert into public.artikel (bezeichnung, kategorie_id, einkaufspreis_cent)
    values ('Wasser', '11111111-1111-4111-8111-000000000001', -1)$$,
  '23514',
  null,
  'ein negativer Einkaufspreis wird abgewiesen');

insert into tap (zeile)
select throws_ok(
  $$delete from public.kategorie where id = '11111111-1111-4111-8111-000000000001'$$,
  '23503',
  null,
  'eine Kategorie mit Artikeln laesst sich nicht loeschen');

-- ---------------------------------------------------------------------------
-- Was ein angemeldeter Nutzer wirklich sieht.
--
-- Das ist die Zusicherung, die die Policy prueft statt nur ihre Existenz.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
create temporary table sicht_anna as select count(*) as n from public.artikel;
reset role;

insert into tap (zeile) select is(
  (select n from sicht_anna), 1::bigint,
  'Anna sieht den angelegten Artikel');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
create temporary table sicht_bernd as select count(*) as n from public.artikel;
reset role;

insert into tap (zeile) select is(
  (select n from sicht_bernd), 0::bigint,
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
