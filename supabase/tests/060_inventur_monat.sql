-- ---------------------------------------------------------------------------
-- Inventur und Monatsabschluss (F-33, F-64, F-65).
--
-- Zwei Eigenschaften werden hier gegen ihre naheliegende Falschform geprueft:
--
--   EINE POSITION OHNE DIFFERENZ IST EINE AUSSAGE. Der Unterschied zwischen
--   "gezaehlt, stimmt" und "nicht gezaehlt" ist der Zweck einer Inventur
--   (F-65). Liefen die Positionen ueber bestand_bewegung, fehlte der Artikel
--   ohne Differenz im Bericht — er erzeugt keine Bewegung.
--
--   EIN MONATSABSCHLUSS WIRD NICHT NEU BERECHNET, SONDERN DANEBEN GELEGT.
--   Fassung 2 entsteht mit Pflichtbegruendung neben Fassung 1, die
--   unveraendert lesbar bleibt (F-64).
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',  '11111111-1111-4111-8111-000000000001'),
  ('artikel',    '22222222-2222-4222-8222-000000000001'),
  ('artikel2',   '22222222-2222-4222-8222-000000000002'),
  ('inventur',   'eeeeeeee-eeee-4eee-8eee-000000000001'),
  ('monat_v1',   'ffffffff-ffff-4fff-8fff-000000000001'),
  ('monat_v2',   'ffffffff-ffff-4fff-8fff-000000000002');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');
insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Pils', '0,5 l',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'artikel2'), 'zzz-test-Cola', '0,33 l',
        (select id from kennung where name = 'kategorie'));

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- ---------------------------------------------------------------------------
-- Form, Privilegien, RLS
-- ---------------------------------------------------------------------------

do $rechte$
declare
  t text;
  r text;
begin
  foreach t in array array['inventur', 'inventur_position', 'monatsabschluss'] loop
    insert into tap (zeile) select has_table('public', t, format('%s existiert', t));
    insert into tap (zeile) select hasnt_column('public', t, 'geaendert_am',
      format('%s hat kein geaendert_am', t));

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

-- Der Monat ist eine Beschriftung des Berichtszeitraums, kein Zeitpunkt. Als
-- date verglichen ihn frueher oder spaeter jemand mit einem timestamptz und
-- verloere die Zeitzone (N-07).
insert into tap (zeile) select col_type_is(
  'public', 'monatsabschluss', 'monat', 'text',
  'monat ist text im Format 2026-09 — genau das, was der Client uebergibt');

-- ---------------------------------------------------------------------------
-- Eine Inventur mit einer Position ohne Differenz
-- ---------------------------------------------------------------------------

insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
values ((select id from kennung where name = 'inventur'),
        (select id from profil where name = 'anna'),
        '2026-09-01 10:00+02', 'zzz-test-Zaehlung nach dem Fest');

insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
values ((select id from kennung where name = 'inventur'),
        (select id from kennung where name = 'artikel'), 40, 40, 80),
       ((select id from kennung where name = 'inventur'),
        (select id from kennung where name = 'artikel2'), 12, 9, 60);

insert into tap (zeile) select lives_ok(
  'set constraints all immediate',
  'eine Inventur mit Positionen besteht die Vollstaendigkeitspruefung');
set constraints all deferred;

insert into tap (zeile) select is(
  (select ip.ist_menge - ip.soll_menge from public.inventur_position ip
    where ip.inventur_id = 'eeeeeeee-eeee-4eee-8eee-000000000001'
      and ip.artikel_id  = '22222222-2222-4222-8222-000000000001'),
  0,
  'ein Artikel ohne Differenz steht als gezaehlt in der Inventur — das ist ihr Zweck (F-65)');

-- ---------------------------------------------------------------------------
-- Was nicht durchkommt
-- ---------------------------------------------------------------------------

create temporary table befund (schluessel text, wert text);

do $leer$
declare code text;
begin
  begin
    insert into public.inventur (id, nutzer_id, gezaehlt_am)
    values ('eeeeeeee-eeee-4eee-8eee-000000000009',
            (select np.id from public.nutzer_profil np join auth.users u on u.id = np.auth_user_id
              where u.email = 'anna.tresen@example.org'),
            now());
    set constraints all immediate;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('inventur_ohne_positionen', code);
end
$leer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'inventur_ohne_positionen'), 'SK060',
  'eine Inventur ohne eine einzige gezaehlte Position kommt nicht durch');

insert into tap (zeile) select throws_ok(
  format($$insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
           values (%L, %L, 10, -1)$$,
         (select id from kennung where name = 'inventur'),
         (select id from kennung where name = 'artikel')),
  '23514', null,
  'eine negative Ist-Menge wird abgewiesen — man kann keine minus drei Flaschen zaehlen');

-- Der Soll darf sehr wohl negativ sein: Verkauf bei Nullbestand ist erlaubt
-- (F-18), und genau diese Inventur raeumt das auf.
insert into public.artikel (id, bezeichnung, kategorie_id)
values ('22222222-2222-4222-8222-000000000003', 'zzz-test-Wasser',
        (select id from kennung where name = 'kategorie'));

insert into tap (zeile) select lives_ok(
  format($$insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
           values (%L, '22222222-2222-4222-8222-000000000003', -5, 0)$$,
         (select id from kennung where name = 'inventur')),
  'ein negativer Soll wird angenommen — Verkauf bei Nullbestand ist erlaubt (F-18, F-35)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
           values (%L, %L, 40, 40)$$,
         (select id from kennung where name = 'inventur'),
         (select id from kennung where name = 'artikel')),
  '23505', null,
  'derselbe Artikel zweimal in einer Inventur wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Monatsabschluss (F-64)
--
-- Der Fixture-Monat ist 2024-08, ein Monat VOR dem Projektbeginn, den nie ein
-- echter Abschluss erreicht: Am 13.09.2026 hat die Handabnahme von Etappe 11
-- in dev die Fassungen 1 und 2 fuer 2026-08 erzeugt -- unloeschbar (SK090) --
-- und der bis dahin hier fest eingetragene Monat 2026-08 lief auf
-- monatsabschluss_monat_version_eindeutig (23505). Ein Monat, der in keiner
-- Umgebung je gebucht werden kann, macht die Datei gegen echte Daten immun
-- (dieselbe Haltung wie die 2025-Fixturen in 232).
-- ---------------------------------------------------------------------------

insert into tap (zeile) select lives_ok(
  format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
           values (%L, '2024-08', 1, %L, '{"umsatz_cent": 123400}')$$,
         (select id from kennung where name = 'monat_v1'),
         (select id from profil where name = 'anna')),
  'ein Monatsabschluss laesst sich erzeugen (F-64)');

insert into tap (zeile) select throws_ok(
  format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
           values (gen_random_uuid(), '2024-08', 1, %L, '{}')$$,
         (select id from profil where name = 'anna')),
  '23505', null,
  'dieselbe Fassung desselben Monats ein zweites Mal wird abgewiesen');

insert into tap (zeile) select throws_ok(
  format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
           values (gen_random_uuid(), '2024-08', 2, %L, '{}')$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'eine zweite Fassung ohne Begruendung wird abgewiesen (F-64)');

insert into tap (zeile) select lives_ok(
  format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
           values (%L, '2024-08', 2, %L, '{"umsatz_cent": 125900}',
                   'Ein nachtraeglich eingetroffener Bon war in Fassung 1 nicht enthalten.')$$,
         (select id from kennung where name = 'monat_v2'),
         (select id from profil where name = 'anna')),
  'mit Begruendung entsteht Fassung 2 NEBEN Fassung 1 (F-64)');

insert into tap (zeile) select is(
  (select bericht_daten ->> 'umsatz_cent' from public.monatsabschluss
    where id = 'ffffffff-ffff-4fff-8fff-000000000001'),
  '123400',
  'Fassung 1 bleibt dabei unveraendert lesbar — sie wird nicht neu berechnet');

do $monatsform$
declare
  fall record;
begin
  for fall in
    select * from (values
      ('2026-9',   'ein einstelliger Monat wird abgewiesen'),
      ('2026-13',  'der Monat 13 wird abgewiesen'),
      ('2026-00',  'der Monat 00 wird abgewiesen'),
      ('September 2026', 'ein ausgeschriebener Monat wird abgewiesen'),
      ('2026-09-01', 'ein vollstaendiges Datum wird abgewiesen — der Bericht gilt dem Monat')
    ) as f(monat, text)
  loop
    insert into tap (zeile) select throws_ok(
      format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
               values (gen_random_uuid(), %L, 1,
                       (select np.id from public.nutzer_profil np
                          join auth.users u on u.id = np.auth_user_id
                         where u.email = 'anna.tresen@example.org'), '{}')$$, fall.monat),
      '23514', null, fall.text);
  end loop;
end
$monatsform$;

insert into tap (zeile) select throws_ok(
  format($$insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten)
           values (gen_random_uuid(), '2026-07', 1, %L, '[]')$$,
         (select id from profil where name = 'anna')),
  '23514', null,
  'ein Feld statt eines Objekts als Berichtsdaten wird abgewiesen');

-- ---------------------------------------------------------------------------
-- Wer was sieht
-- ---------------------------------------------------------------------------

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'inventur',
  count(*) from public.inventur where id = 'eeeeeeee-eeee-4eee-8eee-000000000001';
insert into sicht select 'anna', 'position',
  count(*) from public.inventur_position where inventur_id = 'eeeeeeee-eeee-4eee-8eee-000000000001';
insert into sicht select 'anna', 'monat',
  count(*) from public.monatsabschluss where id = 'ffffffff-ffff-4fff-8fff-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'inventur'), 0::bigint,
  'Anna als benutzer sieht keine Inventur — Verwalter erfassen sie (F-33)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'position'), 0::bigint,
  'und keine Position — sie traegt den Einkaufspreis (F-65)');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'monat'), 0::bigint,
  'und keinen Monatsabschluss — er ist eine Auswertung (Abschnitt 3)');

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

set local role authenticated;
insert into sicht select 'anna_verwalter', 'inventur',
  count(*) from public.inventur where id = 'eeeeeeee-eeee-4eee-8eee-000000000001';
insert into sicht select 'anna_verwalter', 'monat',
  count(*) from public.monatsabschluss where id = 'ffffffff-ffff-4fff-8fff-000000000001';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'inventur'), 1::bigint,
  'als Verwalterin sieht sie die Inventur');
insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna_verwalter' and was = 'monat'), 1::bigint,
  'und den Monatsabschluss');

do $anon$
declare code text;
begin
  set local role anon;
  begin
    perform 1 from public.monatsabschluss limit 1;
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anon_monatsabschluss', code);
end
$anon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anon_monatsabschluss'), '42501',
  'anon prallt an der Privilegienschicht ab, nicht erst an RLS');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
