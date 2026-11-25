-- ---------------------------------------------------------------------------
-- Festpreise beenden (Spezifikation 3.1, Entwurf 2026-11-24): die Tabelle
-- public.preisliste_beendung und ihre Wirkung in der Preisermittlung
-- (private.festpreise_gruende, private.aktive_preisliste,
-- private.festpreise_ende).
--
-- Form wie 220_preisaufloesung_sonderlisten.sql: Zeilen direkt als postgres,
-- alle Zeitpunkte FEST. erstellt_am von Anordnungen und Beendungen steht
-- AUSDRUECKLICH da: now() steht in der Testtransaktion fest, und "spaeter
-- eingeschaltet als beendet" liesse sich mit der Vorgabe nicht darstellen.
--
-- Beendungen lassen sich nicht wegraeumen (SK090) und sammeln sich in dieser
-- Datei an. Jeder Fall hat deshalb eigene Listen oder einen eigenen Tag; eine
-- fruehere Beendung soll keinen spaeteren Fall still verdecken. Alle Tage
-- liegen im Dezember 2026 (MEZ, +01), weit weg von jeder Zeitumstellung:
--   02.12. (Mi)  Anordnungen A und B
--   07.12. (Mo)  vorausgeplante Anordnung E nach dem Beenden
--   14.12. (Mo)  Anordnung S, ausgeblendet um 21:00
--   15.12. (Di)  Wiederholung R dienstags, ausgeblendet um 21:00
--   09.12. (Mi)  Zeitfenster C
--   11.12. (Fr)  Wiederholung D, naechster Termin 18.12. (Fr)
--   16.12. (Mi)  Beendung von A, Zeitfenster von B
--   17.12. (Do)  Wiederholungen G und H, H beendet (naechster Termin 24.12.)
--   21.12. (Mo)  Zeitfenster J, ausgeblendet um 21:00
--   28.12. (Mo)  Zeitfenster N, ausgeblendet seit jeher (-infinity)
--   23.12. (Mi)  Gleichstand erstellt_am Anordnung = Beendung
--   30.12. (Mi)  festpreise_ende an Liste F
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Wie 222: Keine echte Liste aus dev darf einen Fall verdecken. Beides rollt
-- mit der Transaktion zurueck. ausgeblendet_am = -infinity (ausgeblendet seit
-- jeher), sonst gaelten die Listen fuer jeden Zeitpunkt vor dem Lauf weiter.
update public.preisliste set aktiv = false, ausgeblendet_am = '-infinity' where not ist_standard;
delete from public.preisliste_uebersteuerung;

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('a',             '66666666-6666-4666-8666-000000000001'),
  ('b',             '66666666-6666-4666-8666-000000000002'),
  ('c',             '66666666-6666-4666-8666-000000000003'),
  ('d',             '66666666-6666-4666-8666-000000000004'),
  ('f',             '66666666-6666-4666-8666-000000000006');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

-- A und F ohne eigene Zeit: Sie gelten nur ueber Anordnungen (F hat
-- zusaetzlich ein Zeitfenster, siehe unten). B traegt ein Zeitfenster am
-- 16.12., das den 02.12. nicht beruehrt.
insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'a'), 'zzz-test-260-A');
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'b'), 'zzz-test-260-B',
        '2026-12-16 18:00+01', '2026-12-16 23:00+01');
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'c'), 'zzz-test-260-C',
        '2026-12-09 18:00+01', '2026-12-10 02:00+01');
insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'd'), 'zzz-test-260-D',
        '{"wochentage":[5],"start":"18:00","dauer_minuten":420}');
insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis)
values ((select id from kennung where name = 'f'), 'zzz-test-260-F',
        '2026-12-30 18:00+01', '2026-12-31 02:00+01');

-- ---------------------------------------------------------------------------
-- Form, Bedingung, Unveraenderlichkeit, Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_table('public', 'preisliste_beendung',
  'public.preisliste_beendung existiert');

insert into tap (zeile) select columns_are('public', 'preisliste_beendung',
  array['id', 'preisliste_id', 'von', 'bis', 'nutzer_id', 'erstellt_am', 'bezeichnung'],
  'preisliste_beendung hat die sechs Spalten aus dem Entwurf und den festgehaltenen Namen (20261125100000)');

insert into tap (zeile) select col_is_pk('public', 'preisliste_beendung', 'id',
  'id ist der Primaerschluessel');

insert into tap (zeile) select is(
  (select array_agg(a.attname::text order by a.attname::text)
     from pg_attribute a
    where a.attrelid = 'public.preisliste_beendung'::regclass
      and a.attnum > 0 and not a.attisdropped and a.attnotnull),
  array['bezeichnung', 'bis', 'erstellt_am', 'id', 'nutzer_id', 'preisliste_id', 'von'],
  'jede Spalte ist not null');

insert into tap (zeile) select is(
  (select array_agg(c.confrelid::regclass::text || ':' || c.confdeltype::text
                    order by c.confrelid::regclass::text)
     from pg_constraint c
    where c.conrelid = 'public.preisliste_beendung'::regclass and c.contype = 'f'),
  array['nutzer_profil:r', 'preisliste:r'],
  'zwei Fremdschluessel, beide on delete restrict');

insert into tap (zeile) select ok(
  exists (select 1 from pg_index i
           where i.indrelid = 'public.preisliste_beendung'::regclass
             and (select array_agg(a.attname::text order by k.ord)
                    from unnest(i.indkey) with ordinality as k(attnum, ord)
                    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum)
                 = array['preisliste_id', 'von', 'bis']),
  'Index auf (preisliste_id, von, bis), der Zugriffspfad der Preisermittlung');

insert into tap (zeile) select throws_ok(
  format($$insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id)
           values (%L, '2026-12-01 21:00+01', '2026-12-01 21:00+01', %L)$$,
         (select id from kennung where name = 'a'), (select id from profil where name = 'anna')),
  '23514', null,
  'bis = von wird abgewiesen: eine Beendung ohne Dauer waere keine');

-- Eine Beendung fuer die Pruefungen unten: Liste A am 01.12., an dem sonst
-- nichts geschieht.
insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'a'),
        '2026-12-01 21:00+01', '2026-12-01 22:00+01',
        (select id from profil where name = 'anna'), '2026-12-01 21:00+01');

insert into tap (zeile) select throws_ok(
  $$update public.preisliste_beendung set bis = bis + interval '1 hour'
     where von = '2026-12-01 21:00+01'$$,
  'SK090', null,
  'eine Beendung laesst sich nicht aendern, auch nicht vom Eigentuemer');

insert into tap (zeile) select throws_ok(
  $$delete from public.preisliste_beendung where von = '2026-12-01 21:00+01'$$,
  'SK090', null,
  'und nicht loeschen, sonst verschwaende sie aus dem Verlauf');

insert into tap (zeile) select throws_ok(
  'truncate public.preisliste_beendung',
  'SK090', null,
  'und die Tabelle nicht leeren');

insert into tap (zeile) select ok(
  (select relrowsecurity from pg_class where oid = 'public.preisliste_beendung'::regclass),
  'RLS ist eingeschaltet');

insert into tap (zeile) select is(
  (select count(*)::integer from pg_policies
    where schemaname = 'public' and tablename = 'preisliste_beendung'),
  0,
  'und es gibt keine Policy: gelesen und geschrieben wird nur ueber Funktionen');

do $rechte$
declare
  r text;
  pr text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    foreach pr in array array['INSERT', 'SELECT', 'UPDATE', 'DELETE'] loop
      insert into tap (zeile) select ok(
        not has_table_privilege(r, 'public.preisliste_beendung', pr),
        format('%s hat kein %s-Privileg auf preisliste_beendung', r, pr));
    end loop;
  end loop;
end
$rechte$;

do $funktionen$
declare
  f text;
  r text;
begin
  foreach f in array array['private.festpreise_gruende(timestamptz)',
                           'private.festpreise_ende(uuid,timestamptz)'] loop
    insert into tap (zeile) select is(
      (select p.provolatile::text from pg_proc p where p.oid = f::regprocedure),
      's', format('%s ist stable', f));

    insert into tap (zeile) select ok(
      (select p.proconfig @> array['search_path=""'] from pg_proc p where p.oid = f::regprocedure),
      format('%s setzt search_path = ''''', f));

    foreach r in array array['anon', 'authenticated'] loop
      insert into tap (zeile) select ok(
        not has_function_privilege(r, f, 'EXECUTE'),
        format('%s darf %s NICHT ausfuehren', r, f));
    end loop;
  end loop;
end
$funktionen$;

-- ---------------------------------------------------------------------------
-- Stufe 1: Anordnung, 02.12.
--
-- Anordnung A 18:00 bis 23:00, beendet ab 21:00. Die Beendung ist NACH der
-- Anordnung angelegt (erstellt_am 21:00 gegen 18:00).
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'a'), (select id from profil where name = 'anna'),
        '2026-12-02 18:00+01', '2026-12-02 23:00+01', '2026-12-02 18:00+01');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'a'),
        '2026-12-02 21:00+01', '2026-12-02 23:00+01',
        (select id from profil where name = 'anna'), '2026-12-02 21:00+01');

-- Der Fall N-05 in der Preisermittlung: Ein Bon, der vor dem Beenden kassiert
-- wurde, fragt mit seiner Verkaufszeit und bekommt den Festpreis.
insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 20:59:59+01'),
  (select id from kennung where name = 'a'),
  'eine Sekunde vor dem Beenden gilt A noch (Beenden wirkt nur nach vorn)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 21:00:00+01'),
  (select id from kennung where name = 'standardliste'),
  'ab dem Beenden gilt die Standardliste (von gehoert zur Beendung)');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 22:59:59+01'),
  (select id from kennung where name = 'standardliste'),
  'bis zum geplanten Ende bleibt A beendet');

-- Rueckfall: eine aeltere, laenger laufende Anordnung einer ANDEREN Liste.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'b'), (select id from profil where name = 'anna'),
        '2026-12-02 17:00+01', '2026-12-03 01:00+01', '2026-12-02 17:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 20:00+01'),
  (select id from kennung where name = 'a'),
  'Gegenprobe: vor dem Beenden sticht die juengere Anordnung A die aeltere B');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 21:30+01'),
  (select id from kennung where name = 'b'),
  'nach dem Beenden von A faellt die Suche auf die aeltere, noch laufende Anordnung B zurueck');

-- Versehentlich beendet, sofort wieder eingeschaltet: Die neue Anordnung ist
-- NACH der Beendung angelegt und gilt sofort.
insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'a'), (select id from profil where name = 'anna'),
        '2026-12-02 21:10+01', '2026-12-02 22:00+01', '2026-12-02 21:10+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 21:30+01'),
  (select id from kennung where name = 'a'),
  'ein spaeteres Einschalten derselben Liste schlaegt die Beendung');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-02 22:30+01'),
  (select id from kennung where name = 'b'),
  'nach dem neuen Einschalten bleibt die alte Anordnung A beendet, B gilt wieder');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'a'), '2026-12-02 21:30+01'),
  '2026-12-02 22:00+01'::timestamptz,
  'festpreise_ende zaehlt nur die laufenden Gruende: die beendete Anordnung bis 23:00 nicht');

-- ---------------------------------------------------------------------------
-- Gleichstand: Anordnung und Beendung mit derselben erstellt_am (so entsteht
-- es, wenn beides in einer Transaktion liegt). u.erstellt_am <= b.erstellt_am:
-- die Beendung gewinnt. 23.12.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'a'), (select id from profil where name = 'anna'),
        '2026-12-23 18:00+01', '2026-12-23 23:00+01', '2026-12-23 20:00+01');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'a'),
        '2026-12-23 21:00+01', '2026-12-23 23:00+01',
        (select id from profil where name = 'anna'), '2026-12-23 20:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-23 21:30+01'),
  (select id from kennung where name = 'standardliste'),
  'bei gleicher erstellt_am gewinnt die Beendung');

-- ---------------------------------------------------------------------------
-- Stufe 2: Zeitfenster C 09.12. 18:00 bis 10.12. 02:00, beendet ab 21:00.
-- ---------------------------------------------------------------------------

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'c'),
        '2026-12-09 21:00+01', '2026-12-10 02:00+01',
        (select id from profil where name = 'anna'), '2026-12-09 21:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-09 20:00+01'),
  (select id from kennung where name = 'c'),
  'vor dem Beenden gilt das Zeitfenster C');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-09 21:30+01'),
  (select id from kennung where name = 'standardliste'),
  'nach dem Beenden gilt im Zeitfenster die Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-10 01:30+01'),
  (select id from kennung where name = 'standardliste'),
  'auch nach Mitternacht bis zum Fensterende');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'c'), '2026-12-09 21:30+01'),
  null::timestamptz,
  'ein beendetes Zeitfenster ist kein laufender Grund mehr');

-- ---------------------------------------------------------------------------
-- Stufe 3: Wiederholung D freitags 18:00 fuer 420 Minuten, beendet am
-- 11.12. ab 21:00 bis Samstag 01:00. Der naechste Freitag gilt wieder.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'd'), '2026-12-11 20:00+01'),
  '2026-12-12 01:00+01'::timestamptz,
  'festpreise_ende einer Wiederholung ist das Ende des laufenden Durchgangs');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'd'),
        '2026-12-11 21:00+01', '2026-12-12 01:00+01',
        (select id from profil where name = 'anna'), '2026-12-11 21:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-11 20:00+01'),
  (select id from kennung where name = 'd'),
  'vor dem Beenden gilt die Wiederholung D');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-11 22:00+01'),
  (select id from kennung where name = 'standardliste'),
  'Freitag 22:00 nach dem Beenden: Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-12 00:30+01'),
  (select id from kennung where name = 'standardliste'),
  'Samstag 00:30, noch im beendeten Durchgang: Standardliste');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-18 19:00+01'),
  (select id from kennung where name = 'd'),
  'am naechsten Freitag greift die Wiederholung wieder');

-- Die Fremdschluessel sind restrict: Eine Liste mit Beendung laesst sich
-- nicht loeschen (Entwurf "Loeschen": nur leere Listen). D hat ausser der
-- Beendung nichts, was auf sie zeigt.
insert into tap (zeile) select throws_ok(
  format($$delete from public.preisliste where id = %L$$, (select id from kennung where name = 'd')),
  '23503', null,
  'eine Liste mit Beendung laesst sich nicht loeschen');

-- ---------------------------------------------------------------------------
-- Eine Beendung von A beruehrt Liste B nicht. 16.12.: B gilt ueber ihr
-- Zeitfenster, A ist im selben Zeitraum beendet.
-- ---------------------------------------------------------------------------

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'a'),
        '2026-12-16 18:00+01', '2026-12-16 23:00+01',
        (select id from profil where name = 'anna'), '2026-12-16 18:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-16 19:00+01'),
  (select id from kennung where name = 'b'),
  'eine Beendung von A beruehrt die Liste B nicht');

-- ---------------------------------------------------------------------------
-- festpreise_ende: das spaeteste Ende aller laufenden Gruende einer Liste.
-- F: Anordnung 30.12. 19:00 bis 23:00, Zeitfenster 18:00 bis 31.12. 02:00.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'f'), (select id from profil where name = 'anna'),
        '2026-12-30 19:00+01', '2026-12-30 23:00+01', '2026-12-30 19:00+01');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'f'), '2026-12-30 20:00+01'),
  '2026-12-31 02:00+01'::timestamptz,
  'festpreise_ende nimmt das spaeteste Ende: Fenster 02:00 statt Anordnung 23:00');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'f'), '2026-12-30 12:00+01'),
  null::timestamptz,
  'ohne laufenden Grund liefert festpreise_ende null');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'standardliste'), '2026-12-30 20:00+01'),
  null::timestamptz,
  'die Standardliste hat keinen Festpreis-Grund');

-- ---------------------------------------------------------------------------
-- Nachtrag aus dem Review von Task 1 (M1.3): erstellt_am ist nicht gilt_ab.
-- 07.12. (Mo), Liste E. Eine laufende Anordnung 18:00 bis 23:00 wird um
-- 19:00 beendet. Eine zweite Anordnung war schon mittags VORAUSGEPLANT
-- (erstellt_am 12:00) und beginnt erst NACH dem Beenden (gilt_ab 20:00).
-- Sie ist nicht "spaeter eingeschaltet": Ihr erstellt_am liegt vor dem der
-- Beendung. Wer erstellt_am mit gilt_ab verwechselte, liesse sie aufleben.
-- ---------------------------------------------------------------------------

insert into kennung values
  ('e', '66666666-6666-4666-8666-000000000005'),
  ('g', '66666666-6666-4666-8666-000000000007'),
  ('h', '66666666-6666-4666-8666-000000000008');

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'e'), 'zzz-test-260-E');

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'e'), (select id from profil where name = 'anna'),
        '2026-12-07 18:00+01', '2026-12-07 23:00+01', '2026-12-07 18:00+01'),
       ((select id from kennung where name = 'e'), (select id from profil where name = 'anna'),
        '2026-12-07 20:00+01', '2026-12-07 22:00+01', '2026-12-07 12:00+01');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'e'),
        '2026-12-07 19:00+01', '2026-12-07 23:00+01',
        (select id from profil where name = 'anna'), '2026-12-07 19:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-07 18:30+01'),
  (select id from kennung where name = 'e'),
  'Gegenprobe: vor dem Beenden gilt E');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-07 21:00+01'),
  (select id from kennung where name = 'standardliste'),
  'eine vorausgeplante Anordnung, die nach dem Beenden beginnt, bleibt beendet: '
  'massgeblich ist erstellt_am, nicht gilt_ab');

-- ---------------------------------------------------------------------------
-- Nachtrag M1.4: Stufe 3 ueber zwei Listen. 17.12. (Do), G und H donnerstags,
-- G ab 18:00 fuer 300 Minuten, H ab 19:00 fuer 240 Minuten, beide bis 23:00.
-- Es gilt H (juengerer Beginn). Beendet wird H; G darf davon nicht beruehrt
-- werden. Donnerstags liegt keine andere Probe dieser Datei im Abend (die
-- vom 10.12. um 01:30 liegt vor jedem Donnerstagsdurchgang).
-- ---------------------------------------------------------------------------

insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'g'), 'zzz-test-260-G',
        '{"wochentage":[4],"start":"18:00","dauer_minuten":300}'),
       ((select id from kennung where name = 'h'), 'zzz-test-260-H',
        '{"wochentage":[4],"start":"19:00","dauer_minuten":240}');

insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
values ((select id from kennung where name = 'h'),
        '2026-12-17 20:30+01', '2026-12-17 23:00+01',
        (select id from profil where name = 'anna'), '2026-12-17 20:30+01');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-17 20:00+01'),
  (select id from kennung where name = 'h'),
  'Gegenprobe: vor dem Beenden sticht H (juengerer Beginn) die Wiederholung G');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-17 21:00+01'),
  (select id from kennung where name = 'g'),
  'eine Beendung der Wiederholung H beendet die Wiederholung G nicht');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'g'), '2026-12-17 21:00+01'),
  '2026-12-17 23:00+01'::timestamptz,
  'G laeuft bis zu ihrem eigenen Durchgangsende');

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-12-24 20:00+01'),
  (select id from kennung where name = 'h'),
  'am naechsten Donnerstag gilt H wieder');

-- ---------------------------------------------------------------------------
-- Ausblenden wirkt nur nach vorn (Review Task 2, I-1), auf jeder Stufe:
-- Eine Liste zaehlt fuer Zeitpunkte vor ausgeblendet_am weiter, danach
-- nicht. -infinity heisst: fuer keinen Zeitpunkt (Nachtrag der vorher
-- ausgeblendeten Listen, ausgeblendet angelegte Listen).
-- ---------------------------------------------------------------------------

insert into kennung values
  ('s',  '66666666-6666-4666-8666-000000000009'),
  ('r',  '66666666-6666-4666-8666-000000000010'),
  ('j',  '66666666-6666-4666-8666-000000000011'),
  ('n',  '66666666-6666-4666-8666-000000000012');

insert into public.preisliste (id, bezeichnung, aktiv, ausgeblendet_am)
values ((select id from kennung where name = 's'), 'zzz-test-260-S', false, '2026-12-14 21:00+01');

insert into public.preisliste (id, bezeichnung, wiederholungsregel, aktiv, ausgeblendet_am)
values ((select id from kennung where name = 'r'), 'zzz-test-260-R',
        '{"wochentage":[2],"start":"18:00","dauer_minuten":300}', false, '2026-12-15 21:00+01');

insert into public.preisliste (id, bezeichnung, gueltig_von, gueltig_bis, aktiv, ausgeblendet_am)
values ((select id from kennung where name = 'j'), 'zzz-test-260-J',
        '2026-12-21 18:00+01', '2026-12-21 23:00+01', false, '2026-12-21 21:00+01'),
       ((select id from kennung where name = 'n'), 'zzz-test-260-N',
        '2026-12-28 18:00+01', '2026-12-28 23:00+01', false, '-infinity');

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 's'), (select id from profil where name = 'anna'),
        '2026-12-14 18:00+01', '2026-12-14 23:00+01', '2026-12-14 18:00+01');

insert into tap (zeile) select is(
  private.aktive_preisliste(zeitpunkt), erwartet, satz)
  from (values
    ('2026-12-14 20:59:59+01'::timestamptz, (select id from kennung where name = 's'),
     'Stufe 1: eine Sekunde vor dem Ausblenden gilt die Anordnung von S noch'),
    ('2026-12-14 21:00:00+01'::timestamptz, (select id from kennung where name = 'standardliste'),
     'Stufe 1: ab dem Ausblenden nicht mehr (ausgeblendet_am gehoert dazu)'),
    ('2026-12-15 20:00+01'::timestamptz, (select id from kennung where name = 'r'),
     'Stufe 3: vor dem Ausblenden gilt der Durchgang von R'),
    ('2026-12-15 21:30+01'::timestamptz, (select id from kennung where name = 'standardliste'),
     'Stufe 3: danach nicht mehr'),
    ('2026-12-22 20:00+01'::timestamptz, (select id from kennung where name = 'standardliste'),
     'Stufe 3: auch der naechste Dienstag nicht'),
    ('2026-12-21 20:00+01'::timestamptz, (select id from kennung where name = 'j'),
     'Stufe 2: vor dem Ausblenden gilt das Zeitfenster J'),
    ('2026-12-21 21:30+01'::timestamptz, (select id from kennung where name = 'standardliste'),
     'Stufe 2: danach nicht mehr'),
    ('2026-12-28 20:00+01'::timestamptz, (select id from kennung where name = 'standardliste'),
     'ausgeblendet seit jeher (-infinity): N gilt auch mitten im eigenen Zeitfenster nicht')
  ) as f(zeitpunkt, erwartet, satz);

-- ---------------------------------------------------------------------------
-- Nachtrag M1.2: aktuelle_preisliste() bei einer Anordnung auf die
-- Standardliste. Der Zweig "case when ist_standard then null": Sie endet nie,
-- auch wenn sie ueber eine Anordnung eingeschaltet ist.
--
-- aktuelle_preisliste fragt now(), deshalb steht dieser Fall als einziger
-- relativ zur echten Zeit und am Ende der Datei: gilt_ab = now() sticht jede
-- feste Anordnung oben, auch wenn die Datei im Dezember 2026 laeuft, und
-- keine Probe oben sieht diese Anordnung.
-- ---------------------------------------------------------------------------

insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am)
values ((select id from kennung where name = 'standardliste'), (select id from profil where name = 'anna'),
        now(), now() + interval '1 hour', now());

create temporary table sicht (id uuid, ist_standard boolean, gilt_bis timestamptz);
grant insert, select on sicht to authenticated;

-- Mit Ausnahmezweig: Wuerfe aktuelle_preisliste, braeche sonst die ganze
-- Datei ab und keine Zusicherung kaeme zurueck.
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

do $aktuell$
declare
  v_code text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                      'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into sicht select a.id, a.ist_standard, a.gilt_bis from public.aktuelle_preisliste() a;
    v_code := 'kein Fehler';
  exception when others then
    v_code := sqlstate;
  end;
  reset role;
  insert into befund values ('aktuell', v_code);
end
$aktuell$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'aktuell'), 'kein Fehler',
  'aktuelle_preisliste gelingt fuer Anna');

insert into tap (zeile) select is(
  (select id from sicht),
  (select id from kennung where name = 'standardliste'),
  'aktuelle_preisliste meldet die eingeschaltete Standardliste');

insert into tap (zeile) select ok(
  (select count(*) = 1 and bool_and(gilt_bis is null) from sicht),
  'und gilt_bis ist null: die Standardliste endet nie');

insert into tap (zeile) select is(
  private.festpreise_ende((select id from kennung where name = 'standardliste'), now()),
  now() + interval '1 hour',
  'Gegenprobe: festpreise_ende saehe die Anordnung, null kommt aus dem case-Zweig');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
