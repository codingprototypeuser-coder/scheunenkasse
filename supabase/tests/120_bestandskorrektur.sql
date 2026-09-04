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
  ('kategorie',     '11111111-1111-4111-8111-000000000042'),
  ('artikel',       '22222222-2222-4222-8222-000000000042'),
  -- Zweiter Artikel fuer die vier uebrigen Belegtypen weiter unten: Fuer den
  -- ersten gibt es dort bereits eine Korrekturzeile, und der partielle
  -- eindeutige Index (bestandskorrektur_id, artikel_id) meldete dann 23505
  -- statt der geprueften Belegbedingung.
  ('artikel_zwei',  '22222222-2222-4222-8222-000000000043'),
  ('lieferant',     '33333333-3333-4333-8333-000000000042'),
  -- Von der Migration 20260903020000 angelegt, nicht von diesem Test.
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('korrektur',     '55555555-5555-4555-8555-000000000042'),
  ('bon',           '88888888-8888-4888-8888-000000000042'),
  ('eingang',       '99999999-9999-4999-8999-000000000042'),
  ('inventur',      'aaaaaaaa-aaaa-4aaa-8aaa-000000000042');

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

-- --------------------------------------------------------------------------
-- Die Unveraenderlichkeit, verhaltensmaessig
--
-- Die Zusicherungen weiter oben pruefen das PRIVILEG. Das ist die falsche
-- Schicht fuer diese Frage: Der Kommentar der Migration (20260904020000:
-- "Sie ist eine Buchungstabelle und tritt damit der Menge aus Migration
-- 20260903080000 bei") verspricht die TRIGGER, und die greifen auch gegen den
-- Eigentuemer — gegen die eigenen security-definer-RPCs, gegen kuenftige
-- Migrationen und gegen den SQL-Editor des Dashboards. Deshalb hier ohne
-- Rollensimulation: Unter einer Rolle praefte man wieder nur die Privilegien,
-- und die Policy filterte die Zeile schon vorher weg.
--
-- Der truncate-Fall braucht CASCADE, und das ist keine Bequemlichkeit:
-- bestand_bewegung.bestandskorrektur_id verweist auf diese Tabelle, und
-- Postgres prueft die Fremdschluesselverweise VOR den Anweisungstriggern —
-- ein nacktes `truncate public.bestandskorrektur` endet mit 0A000 und saehe
-- den Trigger nie. Nachgemessen gegen dev. Der Preis ist, dass cascade
-- bestand_bewegung mitnimmt, deren Trigger denselben Code wirft: Dieser Fall
-- belegt das VERHALTEN, nicht welcher der beiden Trigger es traegt. Dass
-- bestandskorrektur einen EIGENEN truncate-Trigger hat, sichert
-- 080_unveraenderlichkeit.sql ueber pg_trigger.tgtype zu.
-- --------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$update public.bestandskorrektur set kommentar = 'zzz-test-umgeschrieben'
            where id = %L$$,
         (select id from kennung where name = 'korrektur')),
  'SK090', null,
  'ein Zaehlvorgang laesst sich nicht aendern — auch nicht vom Eigentuemer');

insert into tap (zeile) select throws_ok(
  format($$delete from public.bestandskorrektur where id = %L$$,
         (select id from kennung where name = 'korrektur')),
  'SK090', null,
  'und nicht loeschen — der Beleg einer Korrektur verschwindet nicht');

insert into tap (zeile) select throws_ok(
  'truncate public.bestandskorrektur cascade',
  'SK090', null,
  'und truncate ebenso wenig — es ginge an Zeilentriggern und an RLS vorbei');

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

-- "Verboten fuer alle anderen" heisst SECHS Typen, nicht zwei. Schwund allein
-- belegt nur den else-Zweig der Bedingung; die vier aufgezaehlten Zweige
-- blieben ungeprueft, und in jedem einzelnen koennte das
-- "and bestandskorrektur_id is null" fehlen.
--
-- Jede dieser vier Zeilen ist ANSONSTEN GUELTIG: echter Beleg des jeweiligen
-- Typs, Richtung passend zu bestand_bewegung_richtung (Verkauf senkt, Storno
-- und Wareneingang erhoehen, Inventur darf in beide Richtungen). Nur so ist
-- die Zusicherung mutationsempfindlich — mit einem fehlenden Beleg waere sie
-- aus dem falschen Grund gruen und bliebe es auch dann, wenn der Zweig die
-- Bedingung verloere. Nachgemessen: Faellt "and bestandskorrektur_id is null"
-- im verkauf-Zweig weg, laeuft genau diese Zeile durch.
--
-- Zweiter Artikel, damit der partielle eindeutige Index
-- (bestandskorrektur_id, artikel_id) nicht dazwischenfunkt: Fuer den ersten
-- gibt es die Korrekturzeile oben schon, und ein 23505 saehe wie ein Erfolg
-- der Belegbedingung aus.
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'artikel_zwei'), 'zzz-test-Helles',
        (select id from kennung where name = 'kategorie'));
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');

-- Zeitpunkte relativ zu now(): ein fest eingetragenes Datum laeuft irgendwann
-- in einen Guard, der ein Fenster gegen now() zieht (README, Zeitangaben).
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'), 9042,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 350,
        now() - interval '2 hours');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'artikel_zwei'), 1, 350);

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'),
        (now() - interval '2 days')::date, 24000);

insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ((select id from kennung where name = 'inventur'),
        (select id from profil where name = 'anna'), now() - interval '2 hours');

do $uebrige_typen$
declare v_fall record;
begin
  for v_fall in
    select * from (values
      ('verkauf',      -1, '88888888-8888-4888-8888-000000000042'::uuid, null::uuid, null::uuid),
      ('storno',        1, '88888888-8888-4888-8888-000000000042'::uuid, null::uuid, null::uuid),
      ('wareneingang',  5, null::uuid, '99999999-9999-4999-8999-000000000042'::uuid, null::uuid),
      ('inventur',      3, null::uuid, null::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000042'::uuid)
    ) as f(typ, menge, bon_id, wareneingang_id, inventur_id)
  loop
    insert into tap (zeile) select throws_ok(
      format($$insert into public.bestand_bewegung
                 (artikel_id, menge, typ, bon_id, wareneingang_id, inventur_id,
                  bestandskorrektur_id, nutzer_id)
               values (%L, %s, %L, %L, %L, %L, %L, %L)$$,
             '22222222-2222-4222-8222-000000000043', v_fall.menge, v_fall.typ,
             v_fall.bon_id, v_fall.wareneingang_id, v_fall.inventur_id,
             '55555555-5555-4555-8555-000000000042',
             (select id from profil where name = 'anna')),
      '23514', null,
      format('%s MIT Zaehlvorgang wird abgewiesen — der richtige Beleg des Typs macht die Zeile nicht gueltig', v_fall.typ));
  end loop;
end
$uebrige_typen$;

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

-- Die Rolle ADMIN (M7) — warum in der Policy `>=` steht und nicht Gleichheit.
--
-- public.rolle ist aufsteigend nach Befugnis angelegt: benutzer < verwalter <
-- admin. Ohne diesen Fall bliebe das UNBELEGT: Eine Policy mit
-- `= 'verwalter'` waere in jeder anderen Zusicherung dieser Datei gruen — und
-- in Produktion saehe die Administratorin die Zaehlvorgaenge nicht, obwohl
-- Abschnitt 3 sie ihr ausdruecklich erlaubt. Dasselbe Muster wie am Ende von
-- 150_rpc_bestand_korrigieren.sql.
--
-- Der Abschnitt steht am DATEIENDE, weil er Annas Rolle noch einmal hebt und
-- keine Zusicherung danach auf ihr aufbaut.
update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_admin', count(*) from public.bestandskorrektur
 where id = '55555555-5555-4555-8555-000000000042';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_admin'), 1::bigint,
  'eine Adminnutzerin sieht ihn ebenfalls — die Policy vergleicht Rang, nicht Gleichheit (M7)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
