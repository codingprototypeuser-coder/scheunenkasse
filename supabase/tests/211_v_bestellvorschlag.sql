-- ---------------------------------------------------------------------------
-- public.v_bestellvorschlag (F-24; Etappe 9).
--
-- KEINE LEER-PRAEAMBEL, und hier aus einem zweiten Grund: Die Sicht liest
-- artikel und artikel_bestand, nicht die Kassentabellen. Geleert werden
-- muesste also etwas, das gar nicht im Weg steht. Alle Zusicherungen sind
-- ueber literale Artikelkennungen eingegrenzt; echte dev-Artikel stoeren
-- nicht, weil keine Zusicherung zaehlt, wie viele Zeilen die Sicht insgesamt
-- hat.
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table sicht (wer text, was text, n bigint);
grant insert, select on sicht to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000000911', 'zzz-test-E9V');

-- Mehrere Faelle, jeder mit mindestens einer Zusicherung. gebinde_groesse und
-- die beiden Bestandsgrenzen sind NICHT nullbar (Vorgaben 1 / 0 / 0).
insert into public.artikel
  (id, bezeichnung, kategorie_id, gebinde_groesse, mindestbestand, zielbestand)
values
  -- mit Rest: (100 - 13) / 24 = 3,625 -> 4 Gebinde
  ('22222222-2222-4222-8222-000000000911', 'zzz-test-V-Rest',
   '11111111-1111-4111-8111-000000000911', 24, 20, 100),
  -- ohne Rest: (60 - 12) / 12 = 4 Gebinde
  ('22222222-2222-4222-8222-000000000912', 'zzz-test-V-Glatt',
   '11111111-1111-4111-8111-000000000911', 12, 20, 60),
  -- gebinde_groesse 1: jede Einheit ein Gebinde
  ('22222222-2222-4222-8222-000000000913', 'zzz-test-V-Einzeln',
   '11111111-1111-4111-8111-000000000911', 1, 10, 30),
  -- ungepflegt: zielbestand KLEINER als mindestbestand
  ('22222222-2222-4222-8222-000000000914', 'zzz-test-V-Ungepflegt',
   '11111111-1111-4111-8111-000000000911', 24, 50, 0),
  -- Grenzfall: zielbestand GLEICH mindestbestand — gepflegt, ergibt eine Zahl
  ('22222222-2222-4222-8222-000000000915', 'zzz-test-V-Gleich',
   '11111111-1111-4111-8111-000000000911', 10, 40, 40),
  -- deaktiviert: faellt aus der Sicht
  ('22222222-2222-4222-8222-000000000916', 'zzz-test-V-Inaktiv',
   '11111111-1111-4111-8111-000000000911', 24, 50, 100),
  -- genau AUF dem Mindestbestand: faellt aus der Sicht, die Bedingung ist <
  ('22222222-2222-4222-8222-000000000917', 'zzz-test-V-Genau',
   '11111111-1111-4111-8111-000000000911', 24, 20, 100),
  -- mindestbestand UND zielbestand beide 0, Bestand NEGATIV (B5): ohne die
  -- zweite Bedingung `zielbestand > 0` erschiene der Artikel als gepflegt mit
  -- einer Bestellmenge, die allein aus dem negativen Bestand entsteht.
  ('22222222-2222-4222-8222-000000000918', 'zzz-test-V-BeideNull',
   '11111111-1111-4111-8111-000000000911', 24, 0, 0);

update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000916';

-- Bestand setzen. artikel_bestand entsteht ueber den Trigger bei 0 und wird
-- ausschliesslich aus bestand_bewegung fortgeschrieben — also buchen wir.
--
-- JEDE KORREKTUR BRAUCHT IHREN BELEG. bestand_bewegung_beleg_passt_zum_typ
-- verlangt fuer 'korrektur' ausdruecklich bestandskorrektur_id is not null
-- (20260904020000_bestandskorrektur.sql:83-84); ein blosser kommentar ergaebe
-- 23514 auf oberster Ebene und risse die Transaktion der ganzen Datei mit —
-- keine einzige TAP-Zeile kaeme heraus. Hausform: 150_rpc_bestand_korrigieren
-- .sql:108-121, erst der Kopfsatz, dann die Bewegungen.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ('55555555-5555-4555-8555-000000000911',
        (select np.id from public.nutzer_profil np
           join auth.users u on u.id = np.auth_user_id
          where u.email = 'anna.tresen@example.org'),
        'zzz-test-Startbestaende fuer den Bestellvorschlag');

insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select a.id, m.menge, 'korrektur', '55555555-5555-4555-8555-000000000911',
       (select np.id from public.nutzer_profil np
          join auth.users u on u.id = np.auth_user_id
         where u.email = 'anna.tresen@example.org')
  from (values ('22222222-2222-4222-8222-000000000911'::uuid, 13),
               ('22222222-2222-4222-8222-000000000912'::uuid, 12),
               ('22222222-2222-4222-8222-000000000913'::uuid,  4),
               ('22222222-2222-4222-8222-000000000914'::uuid, 10),
               ('22222222-2222-4222-8222-000000000915'::uuid, 25),
               ('22222222-2222-4222-8222-000000000916'::uuid,  5),
               ('22222222-2222-4222-8222-000000000917'::uuid, 20),
               -- Negativ und ohne weiteren Wareneingang: der Fall, den B5
               -- misst.
               ('22222222-2222-4222-8222-000000000918'::uuid, -5)) as m(id, menge)
  join public.artikel a on a.id = m.id;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_view(
  'public', 'v_bestellvorschlag', 'public.v_bestellvorschlag existiert');

insert into tap (zeile) select ok(
  (select c.reloptions @> array['security_invoker=true']
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'v_bestellvorschlag'),
  'sie laeuft mit security_invoker — ohne das umginge sie RLS still');

insert into tap (zeile) select ok(
  has_table_privilege('authenticated', 'public.v_bestellvorschlag', 'SELECT'),
  'authenticated darf sie lesen — eine Sicht erbt keine Rechte');

insert into tap (zeile) select ok(
  not has_table_privilege('anon', 'public.v_bestellvorschlag', 'SELECT'),
  'anon nicht');

-- ---------------------------------------------------------------------------
-- Die Rechnung
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000911'), 4,
  'mit Rest wird AUFGERUNDET: (100 - 13) / 24 = 3,625 ergibt 4 Gebinde');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000912'), 4,
  'ohne Rest bleibt es die glatte Zahl');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000913'), 26,
  'bei Gebindegroesse 1 ist jede Einheit ein Gebinde');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000914'), null,
  'zielbestand KLEINER als mindestbestand ergibt keine Zahl');

insert into tap (zeile) select is(
  (select v.stammdaten_gepflegt from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000914'), false,
  'und wird als ungepflegt gekennzeichnet — der Artikel bleibt trotzdem sichtbar');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000915'), 2,
  'zielbestand GLEICH mindestbestand ist gepflegt: (40 - 25) / 10 = 1,5 ergibt 2');

insert into tap (zeile) select is(
  (select v.stammdaten_gepflegt from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000915'), true,
  'und gilt als gepflegt — "halte vierzig vorraetig" ist eine klare Ansage');

insert into tap (zeile) select is(
  (select count(*) from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000916'), 0::bigint,
  'ein deaktivierter Artikel wird nicht nachbestellt');

insert into tap (zeile) select is(
  (select count(*) from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000917'), 0::bigint,
  'ein Artikel GENAU auf dem Mindestbestand fehlt — die Bedingung ist <, nicht <=');

insert into tap (zeile) select is(
  (select v.stammdaten_gepflegt from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000918'), false,
  'mindestbestand UND zielbestand beide 0 gilt NICHT als gepflegt (B5) — sonst erschiene eine erfundene Bestellmenge aus dem negativen Bestand allein');

insert into tap (zeile) select is(
  (select v.bestellmenge_gebinde from public.v_bestellvorschlag v
    where v.artikel_id = '22222222-2222-4222-8222-000000000918'), null,
  'und die Bestellmenge bleibt leer, obwohl der Bestand negativ ist');

-- Jeder Angemeldete darf lesen; die Sicht zeigt keine Preise.
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);
set local role authenticated;
insert into sicht select 'anna', 'zeilen',
  count(*) from public.v_bestellvorschlag
   where artikel_id = '22222222-2222-4222-8222-000000000911';
reset role;

insert into tap (zeile) select is(
  (select n from sicht where wer = 'anna' and was = 'zeilen'), 1::bigint,
  'auch eine Tresenkraft sieht die Zeile — die Sicht traegt keine Preise');

insert into tap (zeile) select ok(
  not exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'v_bestellvorschlag'
                 and column_name = 'einkaufspreis_cent'),
  'und einkaufspreis_cent kommt in ihr nicht vor — die Spalte traegt fuer niemanden ein Leserecht');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
