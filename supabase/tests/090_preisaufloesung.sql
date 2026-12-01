-- ---------------------------------------------------------------------------
-- Preisaufloesung (F-42, F-44, F-45).
--
-- Die wichtigste Zusicherung dieser Datei ist die HISTORISCHE: Zwei Preisstaende
-- desselben Artikels, ein Zeitpunkt dazwischen — es muss der AELTERE
-- herauskommen. Genau das ist F-44 und genau daran haengt der Offlinepuffer:
-- Ein um 19:00 kassierter, wegen Funkloch erst um 21:00 uebertragener Bon
-- bekommt den Preis von 19:00, obwohl um 20:00 ein neuer gilt.
--
-- Die zweite ist der Rueckfall aus F-42: Eine Sonderliste muss nicht alle
-- Artikel fuehren. Fehlt einer, gilt der Standardpreis — nicht "kein Preis".
--
-- Die dritte ist unscheinbar und teuer: Ein Preis von 0 ist ein PREIS. Wer die
-- Suche ueber "ist das Ergebnis null?" statt ueber FOUND abbricht, macht aus
-- dem Freigetraenk der Helfer einen Fehler SK021 mitten im Betrieb.
--
-- Seit Spezifikation 3.54 kann die juengste Zeile einer Sonderliste ein
-- Rueckfall-Eintrag sein (preis_cent NULL: ab dann gilt wieder der
-- Standardpreis). Diese Leseregel fuer preis_fuer prueft
-- 262_festpreise_je_getraenk.sql, Teil F; hier steht keine solche Zeile.
--
-- Form: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000001'),
  ('artikel',       '22222222-2222-4222-8222-000000000001'),
  ('nur_standard',  '22222222-2222-4222-8222-000000000002'),
  ('ohne_preis',    '22222222-2222-4222-8222-000000000003'),
  ('frei',          '22222222-2222-4222-8222-000000000004'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('sonderliste',   '44444444-4444-4444-8444-000000000002');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'artikel'),      'zzz-test-Pils',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'nur_standard'), 'zzz-test-Cola',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'ohne_preis'),   'zzz-test-Wasser',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'frei'),         'zzz-test-Helferbier',
        (select id from kennung where name = 'kategorie'));

insert into public.preisliste (id, bezeichnung, wiederholungsregel)
values ((select id from kennung where name = 'sonderliste'), 'zzz-test-Festpreise',
        '{"wochentage":[5],"start":"18:00","dauer_minuten":420}');

-- Standardliste: Pils steigt zum 02.09. von 3,50 auf 3,80.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'artikel'), 350, '2026-09-01 00:00+02'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'artikel'), 380, '2026-09-02 00:00+02'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'nur_standard'), 330, '2026-09-01 00:00+02'),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'frei'), 250, '2026-09-01 00:00+02');

-- Sonderliste: nur Pils und das Freigetraenk. Cola fehlt absichtlich (F-42).
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'sonderliste'),
        (select id from kennung where name = 'artikel'), 300, '2026-09-01 00:00+02'),
       ((select id from kennung where name = 'sonderliste'),
        (select id from kennung where name = 'frei'), 0, '2026-09-01 00:00+02');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('private', 'aktive_preisliste',
  array['timestamp with time zone'], 'private.aktive_preisliste existiert');
insert into tap (zeile) select has_function('private', 'preis_fuer',
  array['uuid', 'uuid', 'timestamp with time zone'], 'private.preis_fuer existiert');

do $eigenschaften$
declare f text;
begin
  foreach f in array array['aktive_preisliste', 'preis_fuer'] loop
    insert into tap (zeile) select is(
      (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = f),
      's', format('private.%s ist stable — sie liest, sie schreibt nicht', f));

    insert into tap (zeile) select ok(
      (select p.proconfig @> array['search_path=""'] from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = f),
      format('private.%s setzt search_path = ''''', f));

    insert into tap (zeile) select ok(
      not has_function_privilege('authenticated', 'private.' || f ||
        case f when 'preis_fuer' then '(uuid,uuid,timestamptz)' else '(timestamptz)' end,
        'EXECUTE'),
      format('authenticated darf private.%s NICHT ausfuehren — der Client fragt ab Etappe 10 ueber preise_jetzt()', f));
  end loop;
end
$eigenschaften$;

-- ---------------------------------------------------------------------------
-- Welche Liste gilt (F-45)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.aktive_preisliste('2026-09-01 20:00+02'),
  (select id from kennung where name = 'standardliste'),
  'in Etappe 3 loest jede Zeit auf die Standardliste auf — die weiteren Glieder kommen mit Etappe 10');

-- ---------------------------------------------------------------------------
-- Welcher Preis daraus folgt — und zwar der von damals (F-44)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'artikel'),
                     (select id from kennung where name = 'standardliste'),
                     '2026-09-01 19:00+02'),
  350,
  'ein Verkauf am 01.09. um 19:00 kostet 3,50 Euro');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'artikel'),
                     (select id from kennung where name = 'standardliste'),
                     '2026-09-02 19:00+02'),
  380,
  'derselbe Artikel am 02.09. kostet 3,80 — der neue Stand gilt ab seinem gueltig_ab');

-- Die Zusicherung, an der der Offlinepuffer haengt.
insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'artikel'),
                     (select id from kennung where name = 'standardliste'),
                     '2026-09-01 23:59:59+02'),
  350,
  'ein um 23:59 des Vortages kassierter, spaeter uebertragener Bon bekommt noch 3,50 (F-44)');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'artikel'),
                     (select id from kennung where name = 'standardliste'),
                     '2026-09-02 00:00:00+02'),
  380,
  'die Grenze selbst gehoert zum neuen Preis — gueltig_ab ist einschliessend');

-- ---------------------------------------------------------------------------
-- Sonderliste und Rueckfall (F-42)
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'artikel'),
                     (select id from kennung where name = 'sonderliste'),
                     '2026-09-02 19:00+02'),
  300,
  'die Sonderliste sticht die Standardliste, auch wenn diese den neueren Stand hat');

insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'nur_standard'),
                     (select id from kennung where name = 'sonderliste'),
                     '2026-09-02 19:00+02'),
  330,
  'ein Artikel, den die Sonderliste nicht fuehrt, faellt auf den Standardpreis zurueck (F-42)');

-- Ein Preis von 0 ist ein Preis. Wer ueber "Ergebnis ist null" abbricht statt
-- ueber FOUND, macht daraus mitten im Betrieb ein SK021.
insert into tap (zeile) select is(
  private.preis_fuer((select id from kennung where name = 'frei'),
                     (select id from kennung where name = 'sonderliste'),
                     '2026-09-02 19:00+02'),
  0,
  'ein Preis von 0 wird als 0 geliefert und nicht als "kein Preis" — das Freigetraenk der Helfer');

-- ---------------------------------------------------------------------------
-- Wenn es keinen Preis gibt
-- ---------------------------------------------------------------------------

insert into tap (zeile) select throws_ok(
  format($$select private.preis_fuer(%L, %L, '2026-09-02 19:00+02'::timestamptz)$$,
         (select id from kennung where name = 'ohne_preis'),
         (select id from kennung where name = 'standardliste')),
  'SK021', null,
  'ein Artikel ganz ohne Preis wird mit SK021 abgewiesen, nicht mit 0 gebucht');

insert into tap (zeile) select throws_ok(
  format($$select private.preis_fuer(%L, %L, '2026-08-01 19:00+02'::timestamptz)$$,
         (select id from kennung where name = 'artikel'),
         (select id from kennung where name = 'standardliste')),
  'SK021', null,
  'ein Zeitpunkt VOR dem ersten Preisstand ergibt SK021 — nicht den erstbesten spaeteren Preis');

-- Die Meldung muss am Tresen etwas taugen: Sie nennt den Artikel.
create temporary table befund (schluessel text, wert text);
do $meldung$
declare m text;
begin
  begin
    perform private.preis_fuer('22222222-2222-4222-8222-000000000003',
                               '44444444-4444-4444-8444-000000000001',
                               '2026-09-02 19:00+02'::timestamptz);
  exception when others then
    m := sqlerrm;
  end;
  insert into befund values ('meldung', m);
end
$meldung$;

insert into tap (zeile) select ok(
  (select wert from befund where schluessel = 'meldung') like '%zzz-test-Wasser%',
  'die Meldung nennt den Artikel — am Tresen ist "kein Preis" ohne Namen wertlos');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
