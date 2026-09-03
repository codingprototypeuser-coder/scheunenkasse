-- ---------------------------------------------------------------------------
-- Bestandsbewegung und mitlaufender Bestandszaehler (F-31, F-35, F-36, N-03).
--
-- Diese Datei prueft drei Dinge, die im Betrieb teuer sind, wenn sie fehlen:
--
--   DER ZAEHLER FOLGT DER BEWEGUNG. artikel_bestand ist eine Tabelle und keine
--   Sicht, weil Realtime den WAL liest und Sichten keinen haben (N-03). Der
--   after-insert-Trigger haelt beide im selben Commit zusammen.
--
--   DER BELEG PASST ZUM TYP. Drei nullbare Fremdschluessel plus Bedingung
--   statt einer typlosen referenz_id: Ein uuid ohne Fremdschluessel kann auf
--   nichts zeigen und ist nicht verknuepfbar.
--
--   DIE SELECT-POLICY AUF artikel_bestand IST DIE VORAUSSETZUNG VON REALTIME.
--   Ohne sie kommt kein einziges Ereignis an, und zwar geraeuschlos — Supabase
--   prueft jedes WAL-Ereignis gegen die RLS des Abonnenten und verwirft es
--   still. Das ist die haeufigste Ursache fuer "Realtime funktioniert nicht".
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000001'),
  ('artikel',       '22222222-2222-4222-8222-000000000001'),
  ('artikel_neu',   '22222222-2222-4222-8222-000000000007'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('bon',           '88888888-8888-4888-8888-000000000001'),
  ('lieferant',     '33333333-3333-4333-8333-000000000001'),
  ('eingang',       '99999999-9999-4999-8999-000000000001'),
  ('korrektur',     'cccccccc-cccc-4ccc-8ccc-000000000001');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form, Privilegien, RLS
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'bestand_bewegung', 'bestand_bewegung existiert');
insert into tap (zeile) select has_table('public', 'artikel_bestand', 'artikel_bestand existiert');
insert into tap (zeile) select has_type('public', 'bestand_typ', 'die Aufzaehlung bestand_typ existiert');
insert into tap (zeile) select has_view('public', 'v_bestand_kontrolle',
  'die Kontrollsicht existiert (F-36)');

do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['bestand_bewegung', 'artikel_bestand'] loop
    insert into tap (zeile) select ok(
      has_any_column_privilege('authenticated', 'public.' || t, 'SELECT'),
      format('authenticated darf %s lesen', t));

    foreach r in array array['INSERT', 'UPDATE'] loop
      insert into tap (zeile) select ok(
        not has_any_column_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;
    foreach r in array array['DELETE', 'TRUNCATE'] loop
      insert into tap (zeile) select ok(
        not has_table_privilege('authenticated', 'public.' || t, r),
        format('authenticated darf %s NICHT %s', t, lower(r)));
    end loop;

    insert into tap (zeile) select ok(
      not has_any_column_privilege('anon', 'public.' || t, 'SELECT'),
      format('anon sieht %s gar nicht', t));

    insert into tap (zeile) select ok(
      (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass),
      format('RLS ist auf %s eingeschaltet', t));
  end loop;
end
$rechte$;

-- Ohne security_invoker liefe die Sicht mit den Rechten ihres Eigentuemers und
-- umginge RLS still.
insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_bestand_kontrolle'),
  'v_bestand_kontrolle traegt security_invoker = true — sonst umginge sie RLS still');

-- ---------------------------------------------------------------------------
-- Realtime (N-03)
-- ---------------------------------------------------------------------------

do $realtime$
declare t text;
begin
  foreach t in array array['artikel_bestand', 'artikel', 'preisliste', 'preisliste_uebersteuerung'] loop
    insert into tap (zeile) select ok(
      exists (select 1 from pg_publication_tables
               where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t),
      format('%s wird ueber Realtime verteilt (N-03)', t));

    insert into tap (zeile) select is(
      (select c.relreplident::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = t),
      'f', format('%s traegt replica identity full — sonst fehlt dem Ereignis die alte Zeile', t));
  end loop;
end
$realtime$;

-- ---------------------------------------------------------------------------
-- Der Zaehler entsteht mit dem Artikel
-- ---------------------------------------------------------------------------

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie'), 20);

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), 0,
  'ein neuer Artikel bekommt sofort eine Bestandszeile mit 0 — die Ansicht braucht keinen Left Join');

-- ---------------------------------------------------------------------------
-- Der Zaehler folgt der Bewegung
-- ---------------------------------------------------------------------------

insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant'), 'zzz-test-Getraenke Mueller');
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'lieferant'),
        (select id from profil where name = 'anna'), '2026-09-01', 24000);
insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'eingang'),
        (select id from kennung where name = 'artikel'), 10, 20, 2400);

insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id)
values ((select id from kennung where name = 'artikel'), 200, 'wareneingang',
        (select id from kennung where name = 'eingang'),
        (select id from profil where name = 'anna'));

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), 200,
  'der Wareneingang erhoeht den Zaehler im selben Commit (F-31)');

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon'), 9001,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 350, '2026-09-01 20:00+02');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'artikel'), 1, 350);

insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ((select id from kennung where name = 'artikel'), -1, 'verkauf',
        (select id from kennung where name = 'bon'),
        (select id from profil where name = 'anna'));

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), 199,
  'der Verkauf senkt ihn — der Zaehler ist die Summe der Bewegungen');

-- Der Zaehler ist die Summe der Bewegungen. Die Kontrollsicht, die genau das
-- nachrechnet, wird weiter unten unter einer Verwalterrolle geprueft: Ihr
-- Rollen-Guard laesst sie ohne angemeldeten Nutzer absichtlich leer.
insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'),
  (select sum(bb.menge)::integer from public.bestand_bewegung bb
    where bb.artikel_id = '22222222-2222-4222-8222-000000000001'),
  'der Zaehler ist Zeichen fuer Zeichen die Summe der Bewegungen (F-31)');

insert into tap (zeile) select is(
  (select count(*) from public.v_bestand_kontrolle), 0::bigint,
  'die Kontrollsicht ist ohne angemeldeten Nutzer leer — ihr Guard laesst sie nicht falsch rechnen');

-- F-18 und F-35: Verkauf bei Nullbestand ist erlaubt, der Bestand wird negativ
-- und wird markiert — die Sperre waere am Tresen der teurere Fehler.
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'artikel_neu'), 'zzz-test-Wasser',
        (select id from kennung where name = 'kategorie'));
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon'),
        (select id from kennung where name = 'artikel_neu'), 1, 0);
insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ((select id from kennung where name = 'artikel_neu'), -3, 'verkauf',
        (select id from kennung where name = 'bon'),
        (select id from profil where name = 'anna'));

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000007'), -3,
  'ein negativer Bestand entsteht und wird nicht verhindert (F-18, F-35)');

-- ---------------------------------------------------------------------------
-- Beleg und Typ gehoeren zusammen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id)
           values (%L, -1, 'verkauf', %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Verkauf ohne Bon wird abgewiesen — die Bewegung braucht ihren Beleg (F-31)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, wareneingang_id, nutzer_id)
           values (%L, 10, 'wareneingang', %L, %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'eingang'),
         (select id from profil where name = 'anna')),
  '23505', null,
  'derselbe Artikel zweimal am selben Wareneingang wird abgewiesen — Doppelbuchungsschutz');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, wareneingang_id, nutzer_id)
           values (%L, -1, 'verkauf', %L, %L, %L)$$,
         (select id from kennung where name = 'artikel_neu'),
         (select id from kennung where name = 'bon'),
         (select id from kennung where name = 'eingang'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'zwei Belege an einer Bewegung werden abgewiesen — sie gehoert genau einem');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
           values (%L, 5, 'verkauf', %L, %L)$$,
         (select id from kennung where name = 'artikel_neu'),
         (select id from kennung where name = 'bon'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Verkauf mit positiver Menge wird abgewiesen — er erhoehte den Bestand');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id)
           values (%L, -5, 'schwund', %L)$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'Schwund ohne Kommentar wird abgewiesen — verschwundene Ware wird erklaert');

insert into tap (zeile) select lives_ok(
  format($$insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
           values (%L, -5, 'schwund', %L, 'Bruch beim Ausraeumen der Kiste')$$,
         (select id from kennung where name = 'artikel'),
         (select id from profil where name = 'anna')),
  'mit Kommentar geht er durch');

-- Kopfsatz NUR fuer den folgenden Test, keine Zierde: Seit Etappe 4 verlangt
-- bestand_bewegung_beleg_passt_zum_typ fuer 'korrektur' ein gesetztes
-- bestandskorrektur_id. Ohne diesen Kopf wuerde die Nullbewegung unten AN
-- ZWEI Bedingungen zugleich scheitern (Beleg UND Richtung), der Test bliebe
-- zwar gruen, aber nicht mehr aus dem hier behaupteten Grund — und eine
-- kuenftige Lockerung von "menge <> 0" faerbte nichts mehr rot. Mit dem Kopf
-- ist die Belegbedingung erfuellt, und NUR NOCH bestand_bewegung_richtung
-- kann die Zeile abweisen. Das ist die tragende Tatsache des ganzen
-- Bestandskorrektur-Entwurfs (siehe 20260904020000_bestandskorrektur.sql):
-- eine Differenz von 0 erzeugt keine Zeile, deshalb kann kein Index die
-- Idempotenz tragen, deshalb gibt es die Kopftabelle ueberhaupt.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ((select id from kennung where name = 'korrektur'),
        (select id from profil where name = 'anna'),
        'zzz-test-Nur fuer den Nullbewegungstest unten');

insert into tap (zeile) select throws_ok(
  format($$insert into public.bestand_bewegung
             (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, kommentar)
           values (%L, 0, 'korrektur', %L, %L, 'Eine Buchung ueber nichts.')$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'korrektur'),
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine Bewegung ueber 0 wird abgewiesen — sie beschriebe nichts (Beleg ist gueltig, nur die Richtung sticht)');

-- ---------------------------------------------------------------------------
-- Ein Artikel bleibt loeschbar, solange er keine Spur hinterlassen hat (F-34).
--
-- Der Bestandszaehler darf das NICHT verhindern: Zu jedem Artikel entsteht
-- sofort eine Zeile, auch zum vertippten, der nie verkauft wurde. Mit
-- on delete restrict am Zaehler waere kein einziger Artikel je loeschbar, und
-- die Pflegemaske aus Etappe 4 bekaeme ein rohes 23503 ueber eine Tabelle, von
-- der der Verwalter noch nie gehoert hat.
-- ---------------------------------------------------------------------------

insert into public.artikel (id, bezeichnung, kategorie_id)
values ('22222222-2222-4222-8222-00000000000e', 'zzz-test-Vertippt',
        (select id from kennung where name = 'kategorie'));

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-00000000000e'), 1::bigint,
  'auch der vertippte Artikel bekommt sofort eine Bestandszeile');

insert into tap (zeile) select lives_ok(
  $$delete from public.artikel where id = '22222222-2222-4222-8222-00000000000e'$$,
  'ein Artikel ohne Bewegung laesst sich loeschen — der Zaehler haelt ihn nicht fest (F-34)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-00000000000e'), 0::bigint,
  'und sein Zaehler verschwindet mit ihm — er ist abgeleitet, kein Beleg');

-- Sobald es eine Bewegung gibt, greift der Schutz — und zwar von der richtigen
-- Tabelle aus.
insert into tap (zeile) select throws_ok(
  format($$delete from public.artikel where id = %L$$,
         (select id from kennung where name = 'artikel')),
  '23503', null,
  'ein Artikel MIT Bewegung laesst sich nicht loeschen (F-34)');

-- ---------------------------------------------------------------------------
-- Wer was sieht
-- ---------------------------------------------------------------------------

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'bestand',
  count(*) from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000000001';
insert into sicht select 'anna', 'bewegung',
  count(*) from public.bestand_bewegung where artikel_id = '22222222-2222-4222-8222-000000000001';
insert into sicht select 'anna', 'kontrolle',
  count(*) from public.v_bestand_kontrolle where artikel_id = '22222222-2222-4222-8222-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'bestand'), 1::bigint,
  'Anna sieht den Bestand — ohne SELECT-Policy kaeme kein Realtime-Ereignis an (N-03)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'bewegung'), 0::bigint,
  'die einzelnen Bewegungen sieht sie nicht — sie verraten fremde Umsaetze');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'kontrolle'), 0::bigint,
  'die Kontrollsicht bleibt fuer sie LEER statt falsch — sie gehoert in die Verwaltung (F-36)');

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'bewegung',
  count(*) from public.bestand_bewegung where artikel_id = '22222222-2222-4222-8222-000000000001';
insert into sicht select 'anna_verwalter', 'kontrolle_abweichung',
  coalesce((select k.abweichung from public.v_bestand_kontrolle k
             where k.artikel_id = '22222222-2222-4222-8222-000000000001'), -999);
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'bewegung'), 3::bigint,
  'als Verwalterin sieht sie alle drei Bewegungen (F-31)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'kontrolle_abweichung'), 0::bigint,
  'und die Kontrollsicht rechnet fuer sie richtig nach');

create temporary table befund (schluessel text, wert text);
do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.artikel_bestand limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_bestand', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_bestand'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
