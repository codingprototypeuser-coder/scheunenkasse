-- ---------------------------------------------------------------------------
-- Die Kopftabelle der Bestandskorrektur und ihre Belegbedingung.
--
-- Die schaerfste Zusicherung: Eine Korrektur OHNE Kopfsatz wird abgewiesen.
-- Ohne sie koennte eine Bestandsbewegung vom Typ korrektur ohne jeden Beleg
-- entstehen — genau der Zustand, den Etappe 3 fuer Verkauf, Wareneingang und
-- Inventur bereits ausgeschlossen hat.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie', '11111111-1111-4111-8111-000000000042'),
  ('artikel',   '22222222-2222-4222-8222-000000000042'),
  ('korrektur', '55555555-5555-4555-8555-000000000042');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils',
        (select id from kennung where name = 'kategorie'));

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into tap (zeile) select has_table('public', 'bestandskorrektur',
  'bestandskorrektur existiert');
insert into tap (zeile) select hasnt_column('public', 'bestandskorrektur', 'geaendert_am',
  'sie hat kein geaendert_am — sie wird nicht geaendert');
insert into tap (zeile) select has_column('public', 'bestand_bewegung', 'bestandskorrektur_id',
  'bestand_bewegung verweist auf den Zaehlvorgang');

-- Keine Vorgabe auf id: Die Kennung kommt vom Client und traegt die Idempotenz.
insert into tap (zeile) select col_hasnt_default('public', 'bestandskorrektur', 'id',
  'bestandskorrektur.id hat KEINE Vorgabe — die Kennung kommt vom Geraet (N-04)');

-- Auf den Umfang des Hausblocks aus 070_bestand.sql gezogen: DELETE, TRUNCATE
-- und die anon-Zeile fehlten. Ohne sie waere
-- `revoke all on table public.bestandskorrektur from anon, authenticated`
-- (Migration) eine Behauptung ohne Zusicherung.
do $rechte$
declare r text;
begin
  insert into tap (zeile) select ok(
    has_any_column_privilege('authenticated', 'public.bestandskorrektur', 'SELECT'),
    'authenticated darf den Zaehlvorgang lesen');
  foreach r in array array['INSERT', 'UPDATE'] loop
    insert into tap (zeile) select ok(
      not has_any_column_privilege('authenticated', 'public.bestandskorrektur', r),
      format('authenticated darf ihn NICHT %s — das macht die RPC', lower(r)));
  end loop;
  foreach r in array array['DELETE', 'TRUNCATE'] loop
    insert into tap (zeile) select ok(
      not has_table_privilege('authenticated', 'public.bestandskorrektur', r),
      format('authenticated darf ihn NICHT %s', lower(r)));
  end loop;
  insert into tap (zeile) select ok(
    not has_any_column_privilege('anon', 'public.bestandskorrektur', 'SELECT'),
    'anon sieht den Zaehlvorgang gar nicht');
  insert into tap (zeile) select ok(
    (select relrowsecurity from pg_class where oid = 'public.bestandskorrektur'::regclass),
    'RLS ist eingeschaltet');
end
$rechte$;

-- has_any_column_privilege oben bestaetigt nur, dass IRGENDEINE Spalte das
-- Recht traegt. Das spaltengenaue Netz fehlt sonst: ein spaeteres
-- `grant insert (id)` oder `grant update (kommentar)` liefe unbemerkt durch.
-- Dasselbe Muster wie in 110_stammdaten_schreiben.sql.
do $spalten$
declare s text;
begin
  foreach s in array array['id', 'nutzer_id', 'kommentar', 'erstellt_am'] loop
    insert into tap (zeile) select ok(
      not has_column_privilege('authenticated', 'public.bestandskorrektur', s, 'INSERT'),
      format('bestandskorrektur.%s traegt kein insert', s));
    insert into tap (zeile) select ok(
      not has_column_privilege('authenticated', 'public.bestandskorrektur', s, 'UPDATE'),
      format('bestandskorrektur.%s traegt kein update', s));
  end loop;
end
$spalten$;

-- Die vier Belegspalten an bestand_bewegung muessen alle gleich sichtbar sein
-- — bestand_bewegung_lesen verlangt fuer alle dieselbe Rolle (>= verwalter),
-- es gibt also kein Argument fuer ein Auseinanderlaufen. `alter table ...
-- add column` vergibt aber KEIN Select-Recht, waehrend Migration 20260903070000
-- die drei aelteren Belege einzeln aufgezaehlt hatte: bestandskorrektur_id
-- fiele aus dem Grant heraus statt hineinzuwachsen. Symmetrisch ueber alle
-- vier statt als Einzelfall, damit ein kuenftiger fuenfter Beleg denselben
-- Fehler nicht unbemerkt wiederholen kann.
do $belege$
declare s text;
begin
  foreach s in array array['bon_id', 'wareneingang_id', 'inventur_id', 'bestandskorrektur_id'] loop
    insert into tap (zeile) select ok(
      has_column_privilege('authenticated', 'public.bestand_bewegung', s, 'SELECT'),
      format('authenticated sieht den Beleg %s — alle vier, nicht drei von vier', s));
  end loop;
end
$belege$;

-- --------------------------------------------------------------------------
-- Die Belegbedingung
-- --------------------------------------------------------------------------

insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ((select id from kennung where name = 'korrektur'),
        (select id from profil where name = 'anna'),
        'zzz-test-Anfangsbestand nach der Einrichtung');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
           values (%L, 40, 'korrektur', %L, %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  'eine Korrektur MIT Zaehlvorgang wird angenommen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000042'), 40,
  'und schreibt den Zaehler fort wie jede andere Bewegung');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
           values (%L, 5, 'korrektur', %L, 'Von Hand, ohne Vorgang')$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine Korrektur OHNE Zaehlvorgang wird abgewiesen — jede Korrektur hat jetzt ihren Beleg');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
           values (%L, 40, 'korrektur', %L, %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  '23505', null,
  'derselbe Artikel zweimal im selben Zaehlvorgang wird abgewiesen — die Rueckfallebene');

-- Schwund traegt weiterhin keinen Beleg, dafuer aber seinen Kommentar.
insert into tap (zeile) select lives_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
           values (%L, -2, 'schwund', %L, 'Bruch beim Ausraeumen')$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  'Schwund bleibt beleglos und begruendungspflichtig');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id)
           values (%L, -2, 'schwund', %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'Schwund ohne Kommentar weiterhin abgewiesen');

-- Die Gegenrichtung: Der Spaltenkommentar der Migration sagt zu, dass
-- bestandskorrektur_id "verboten fuer alle anderen" Typen ist. Ohne diese
-- Zusicherung deckt kein Test das ab — ein versehentlich weggelassenes
-- "and bestandskorrektur_id is null" in einem der vier unberuehrten Zweige
-- der Belegbedingung bliebe unbemerkt. Schwund ist der billigste Fall: er
-- braucht keinen zusaetzlichen Beleg-Kopf.
insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, kommentar)
           values (%L, -2, 'schwund', %L, %L, 'Bruch, aber mit Zaehlvorgang verwechselt')$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'Schwund MIT Zaehlvorgang wird abgewiesen — bestandskorrektur_id ist fuer alle ausser korrektur verboten');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestandskorrektur (id, nutzer_id, kommentar)
           values (gen_random_uuid(), %L, 'ok')$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Kommentar unter drei Zeichen wird abgewiesen — er erklaert nichts');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestandskorrektur (id, nutzer_id, kommentar)
           values (gen_random_uuid(), %L, %L)$$,
         (select id from profil where name = 'anna'),
         repeat('x', 501)),
  '23514', null,
  'ein Kommentar ueber fuenfhundert Zeichen wird ebenso abgewiesen');

-- --------------------------------------------------------------------------
-- Wer den Zaehlvorgang sieht
-- --------------------------------------------------------------------------

create temporary table sicht (wer text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', count(*) from public.bestandskorrektur
 where id = '55555555-5555-4555-8555-000000000042';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna'), 0::bigint,
  'ein Benutzer sieht den Zaehlvorgang nicht — Bestandskorrekturen sind Verwaltersache');

-- Die zulassende Haelfte: Ohne sie waere die verneinende Zusicherung oben
-- nicht wasserdicht — sie koennte aus dem falschen Grund gruen sein, naemlich
-- weil private.aktuelle_rolle() NULL liefert (z. B. weil das JWT-Claim
-- danebentrifft), statt weil die Policy die Rolle 'benutzer' tatsaechlich
-- ausschliesst. Erst der Erfolgsfall zeigt, dass die Policy ueberhaupt
-- greift. Dieselbe Anna wird dafuer in der laufenden Transaktion befoerdert
-- (Muster aus 110_stammdaten_schreiben.sql:168-169).
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalterin', count(*) from public.bestandskorrektur
 where id = '55555555-5555-4555-8555-000000000042';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalterin'), 1::bigint,
  'eine Verwalterin sieht denselben Zaehlvorgang — die Policy laesst sie durch');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
