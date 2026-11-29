-- ---------------------------------------------------------------------------
-- public.inventur_vergleich (Inventuren vergleichen, Entwurf vom 29.11.2026).
--
-- DIE ZUSICHERUNG, WEGEN DER ES DIESE DATEI GIBT: Die Bilanz schliesst je
-- Getraenk. Anfang + Bewegungen im Fenster + Zeitversatz = soll_menge von B,
-- und das mit Verkauf, Storno, Einkauf, Bruch, Nachzaehlen und einer
-- Zwischeninventur im Fenster. Dazu die beiden Raender des Fensters: die
-- Inventurbewegung von A liegt genau bei tA, die von B genau bei tB, und
-- beide gehoeren NICHT ins Fenster (sonst zaehlte A doppelt und B waere
-- zugleich Zwischeninventur und "fehlt bei B").
--
-- ZEITPUNKTE: alles relativ zu einem Anker zehn Jahre vor now(). Dort liegt
-- keine echte Inventur und keine echte Bewegung (das Projekt beginnt 2026),
-- also kann dev-Bestand weder die Spannenwahl noch "keine Inventur davor"
-- beeinflussen. Die vier Gruppen liegen je mindestens ein Jahr auseinander,
-- weil die Spannenwahl ueber die GANZE Tabelle inventur sucht:
--
--   Gruppe M (Monat, die aelteste):  M5 = Anker - 3 Jahre - 5 Tage, B3 = Anker - 3 Jahre
--   Gruppe W (Woche):                W9 = B2 - 9 Tage, W6 = B2 - 6 Tage, B2 = Anker - 2 Jahre
--   Gruppe G (Gleichstand):          X = Ziel - 1 Tag, Y = Ziel + 1 Tag, B4 = Anker - 1 Jahr
--   Gruppe 1 (Bilanz):               A1 = Anker - 240 h, I1 = Anker - 120 h, B1 = Anker
--
-- Fixtures direkt in die Tabellen (wie 234), nicht ueber inventur_buchen;
-- die aufgeschobenen Vollstaendigkeitstrigger feuern unter rollback nie.
-- dev haelt echte aktive Getraenke: Zeilenzahlen nur relativ, Werte nur an
-- den zzz-test-Getraenken.
--
-- Kennungen:
--   Kategorie 11111111-1111-4111-8111-0000000001a0
--   Getraenk  22222222-2222-4222-8222-0000000001a1 Pils (die Bilanz)
--             ...a2 In A nicht gezaehlt
--             ...a3 In B nicht gezaehlt
--             ...a4 Neu (erst zwischen A und B angelegt, in keiner Inventur
--                   gezaehlt, eingekauft und verkauft: Review Focus 1)
--             ...a5 Deaktiviert (in A gezaehlt, danach deaktiviert, Review Focus 2)
--             ...a6 Zeitversatz (Verkauf bei tA - 1 s, nicht im Soll von A)
--             ...a7 Inaktiv (nie gezaehlt, ohne Bewegung -> keine Zeile)
--             ...a8 Inaktiv mit Verkauf (nie gezaehlt, eine Bewegung im Fenster
--                   -> Zeile; die Bewegung ist der einzige Grund dafuer)
--             Teil 2 (Geld), Namen zzz-test-G-, damit die Sortierzusicherung
--             ueber zzz-test-V- unveraendert bleibt; alle aktiv:
--             ...a9 Ohne Preis (in A und B gezaehlt, kein Standardpreis)
--             ...aa Bruch ohne A (nicht in A, in B gezaehlt, Bruch im Fenster)
--             ...ab Rand (nie gezaehlt; die verspaeteten Bons und die
--                   nachgetragenen Einkaeufe an beiden Raendern)
--             ...ac Bruch ohne B (in A gezaehlt, nicht in I1 und B1, normaler
--                   Preis, Bruch zwischen A1 und I1: Ein fehlender EK ohne
--                   Zaehlung in B ist kein fehlender Preis)
--   Profil    77777777-7777-4777-8777-0000000001a0 zzz-test-Vergleicherin
--   Lieferant 33333333-3333-4333-8333-0000000001a0
--   Eingang   99999999-9999-4999-8999-0000000001a1 (vor A), ...a2 (im Fenster),
--             ...a3 (am Tag vor tA, nachgetragen an tA), ...a4 (am Tag von
--             tA, nach tA gebucht: zaehlt wie am Ende als nachgetragen),
--             ...a5 (nachgetragen an tB), ...a6 (am Tag nach tB, nicht
--             nachgetragen)
--   Korrektur cccccccc-cccc-4ccc-8ccc-0000000001a1 (Nachzaehlen im Fenster)
--   Bon       88888888-8888-4888-8888-0000000001a1 (vor A), ...a2, ...a3 (im
--             Fenster), ...a4 (Gegenbon zu a2), ...a5 (der verspaetete Verkauf),
--             ...a6 (in der Luecke zwischen zwei Abrechnungen), ...a7
--             (verspaetet an tA), ...a8 (verspaetet an tB)
--   Abrechnung dddddddd-dddd-4ddd-8ddd-0000000001a0 K0 (ganz vor A), a1 K1
--             (beginnt vor A, endet im Fenster), a2 K2 (im Fenster,
--             korrigiert), a3 K3 (ueber tB hinaus), a4 K4 (die zweite nach tB)
--   Inventur  66666666-6666-4666-8666-0000000001a1 A1, a2 I1, a3 B1,
--             a4 W9, a5 W6, a6 B2, a7 M5, a8 B3, a9 X, aa Y, ab B4
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table zeit (name text primary key, t timestamptz);
insert into zeit values ('anker', now() - interval '10 years');
insert into zeit select 'tA1', t - interval '240 hours' from zeit where name = 'anker';
insert into zeit select 'tI1', t - interval '120 hours' from zeit where name = 'anker';
insert into zeit select 'tB1', t from zeit where name = 'anker';
insert into zeit select 'tB2', t - interval '2 years' from zeit where name = 'anker';
insert into zeit select 'tW9', t - interval '9 days' from zeit where name = 'tB2';
insert into zeit select 'tW6', t - interval '6 days' from zeit where name = 'tB2';
insert into zeit select 'tB3', t - interval '3 years' from zeit where name = 'anker';
insert into zeit select 'tM5', t - interval '5 days' from zeit where name = 'tB3';
insert into zeit select 'tB4', t - interval '1 year' from zeit where name = 'anker';
-- Das Ziel der Woche von B4 genau so, wie die Funktion es rechnet: Der
-- Gleichstand haengt sonst an einer Sommerzeitumstellung im Fenster.
insert into zeit select 'ziel4', ((t at time zone 'Europe/Berlin') - interval '7 days') at time zone 'Europe/Berlin'
  from zeit where name = 'tB4';
insert into zeit select 'tX', t - interval '24 hours' from zeit where name = 'ziel4';
insert into zeit select 'tY', t + interval '24 hours' from zeit where name = 'ziel4';

create function pg_temp.z(p text) returns timestamptz language sql stable
  as $$ select t from zeit where name = p $$;

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.nutzer_profil (id, anzeigename, rolle, aktiv)
values ('77777777-7777-4777-8777-0000000001a0', 'zzz-test-Vergleicherin', 'verwalter', true);

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-0000000001a0', 'zzz-test-Inventur-Vergleich');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, einkaufspreis_cent, aktiv)
values
  ('22222222-2222-4222-8222-0000000001a1', 'zzz-test-V-Pils',          '0,5 l', '11111111-1111-4111-8111-0000000001a0', 34, true),
  ('22222222-2222-4222-8222-0000000001a2', 'zzz-test-V-Nicht in A',    null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001a3', 'zzz-test-V-Nicht in B',    null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001a4', 'zzz-test-V-Neu',           null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001a5', 'zzz-test-V-Deaktiviert',   null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001a6', 'zzz-test-V-Zeitversatz',   null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001a7', 'zzz-test-V-Inaktiv',       null,    '11111111-1111-4111-8111-0000000001a0', 50, false),
  ('22222222-2222-4222-8222-0000000001a8', 'zzz-test-V-Inaktiv mit Verkauf', null, '11111111-1111-4111-8111-0000000001a0', 50, false),
  ('22222222-2222-4222-8222-0000000001a9', 'zzz-test-G-Ohne Preis',    null,    '11111111-1111-4111-8111-0000000001a0', 40, true),
  ('22222222-2222-4222-8222-0000000001aa', 'zzz-test-G-Bruch ohne A',  null,    '11111111-1111-4111-8111-0000000001a0', 60, true),
  ('22222222-2222-4222-8222-0000000001ab', 'zzz-test-G-Rand',          null,    '11111111-1111-4111-8111-0000000001a0', 50, true),
  ('22222222-2222-4222-8222-0000000001ac', 'zzz-test-G-Bruch ohne B',  null,    '11111111-1111-4111-8111-0000000001a0', 70, true);

-- ---------------------------------------------------------------------------
-- Inventuren. Nur Gruppe 1 traegt Positionen; die uebrigen dienen der
-- Spannenwahl.
-- ---------------------------------------------------------------------------

insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
values
  ('66666666-6666-4666-8666-0000000001a1', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tA1'), 'zzz-test-A1'),
  ('66666666-6666-4666-8666-0000000001a2', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tI1'), 'zzz-test-I1'),
  ('66666666-6666-4666-8666-0000000001a3', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tB1'), 'zzz-test-B1'),
  ('66666666-6666-4666-8666-0000000001a4', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tW9'), 'zzz-test-W9'),
  ('66666666-6666-4666-8666-0000000001a5', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tW6'), 'zzz-test-W6'),
  ('66666666-6666-4666-8666-0000000001a6', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tB2'), 'zzz-test-B2'),
  ('66666666-6666-4666-8666-0000000001a7', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tM5'), 'zzz-test-M5'),
  ('66666666-6666-4666-8666-0000000001a8', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tB3'), 'zzz-test-B3'),
  ('66666666-6666-4666-8666-0000000001a9', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tX'),  'zzz-test-X'),
  ('66666666-6666-4666-8666-0000000001aa', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tY'),  'zzz-test-Y'),
  ('66666666-6666-4666-8666-0000000001ab', '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tB4'), 'zzz-test-B4');

insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
values
  -- A1
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001a1', 41, 40, 34),
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001a3',  5,  5, 50),
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001a5',  4,  4, 50),
  -- Zeitversatz: Der Verkauf bei tA - 1 s steckt NICHT im Soll von A (10 statt 9).
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001a6', 10, 10, 50),
  -- I1: die Zwischeninventur, nur Pils
  ('66666666-6666-4666-8666-0000000001a2', '22222222-2222-4222-8222-0000000001a1', 30, 29, 34),
  -- B1
  ('66666666-6666-4666-8666-0000000001a3', '22222222-2222-4222-8222-0000000001a1', 28, 25, 34),
  ('66666666-6666-4666-8666-0000000001a3', '22222222-2222-4222-8222-0000000001a2',  7,  7, 50),
  -- Zeitversatz: soll_menge von B ist der echte Stand 9, gezaehlt 8.
  ('66666666-6666-4666-8666-0000000001a3', '22222222-2222-4222-8222-0000000001a6',  9,  8, 50),
  -- Teil 2: Ohne Preis in A und B (verkauft 2, gezaehlt einer weniger),
  -- Bruch ohne A nur in B.
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001a9', 10, 10, 40),
  ('66666666-6666-4666-8666-0000000001a3', '22222222-2222-4222-8222-0000000001a9',  8,  7, 40),
  ('66666666-6666-4666-8666-0000000001a3', '22222222-2222-4222-8222-0000000001aa',  5,  5, 60),
  -- Bruch ohne B: nur in A gezaehlt.
  ('66666666-6666-4666-8666-0000000001a1', '22222222-2222-4222-8222-0000000001ac',  4,  4, 70);

-- ---------------------------------------------------------------------------
-- Standardpreise (Teil 2). gueltig_ab steht ausdruecklich; die Vorgabe now()
-- laege hinter tB, und der VK waere null. Pils hat drei Staende: vor A, im
-- Fenster (der gilt bei tB) und nach tB (der darf nicht gelten).
-- Ohne Preis, Neu, Deaktiviert, Inaktiv und Rand haben keinen.
-- ---------------------------------------------------------------------------

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
select '44444444-4444-4444-8444-000000000001', p.artikel_id::uuid, p.preis_cent, p.ab
  from (values
    ('22222222-2222-4222-8222-0000000001a1',  80, pg_temp.z('tA1') - interval '30 days'),
    ('22222222-2222-4222-8222-0000000001a1', 100, pg_temp.z('tA1') + interval '24 hours'),
    ('22222222-2222-4222-8222-0000000001a1', 150, pg_temp.z('tB1') + interval '1 hour'),
    ('22222222-2222-4222-8222-0000000001a2', 100, pg_temp.z('tA1') - interval '30 days'),
    ('22222222-2222-4222-8222-0000000001a3', 100, pg_temp.z('tA1') - interval '30 days'),
    ('22222222-2222-4222-8222-0000000001a6', 100, pg_temp.z('tA1') - interval '30 days'),
    ('22222222-2222-4222-8222-0000000001aa', 200, pg_temp.z('tA1') - interval '30 days'),
    ('22222222-2222-4222-8222-0000000001ac', 100, pg_temp.z('tA1') - interval '30 days')
  ) as p (artikel_id, preis_cent, ab);

-- Deaktiviert NACH der Zaehlung in A: Die Zeile muss bleiben.
update public.artikel set aktiv = false where id = '22222222-2222-4222-8222-0000000001a5';

-- ---------------------------------------------------------------------------
-- Belege und Bewegungen. erstellt_am steht an JEDER Bewegung ausdruecklich;
-- die Vorgabe waere now() und laege hinter allen Inventuren.
-- ---------------------------------------------------------------------------

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-0000000001a0', 'zzz-test-Vergleich-Lieferant');

insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values
  ('99999999-9999-4999-8999-0000000001a1', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tA1') - interval '240 hours')::date, 0),
  ('99999999-9999-4999-8999-0000000001a2', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tA1') + interval '48 hours')::date, 0);

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values
  ('88888888-8888-4888-8888-0000000001a1', 990001, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') - interval '120 hours', null, null),
  ('88888888-8888-4888-8888-0000000001a2', 990002, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') + interval '72 hours', null, null),
  ('88888888-8888-4888-8888-0000000001a3', 990003, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') + interval '73 hours', null, null),
  ('88888888-8888-4888-8888-0000000001a4', 990004, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') + interval '96 hours',
   '88888888-8888-4888-8888-0000000001a2', true),
  ('88888888-8888-4888-8888-0000000001a5', 990005, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') - interval '1 second', null, null);

insert into public.bestand_bewegung
  (artikel_id, menge, typ, bon_id, wareneingang_id, inventur_id, nutzer_id, kommentar, erstellt_am)
values
  -- Vor A (Eingang a1 bei tA - 240 h, Verkauf a1 bei tA - 120 h)
  ('22222222-2222-4222-8222-0000000001a1',  41, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a2',  12, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a3',   5, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a5',   4, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a6',  10, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a2',  -2, 'verkauf', '88888888-8888-4888-8888-0000000001a1', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '120 hours'),

  -- Genau bei tA: die Inventurbewegung von A (Pils 41 -> 40). Gehoert in den
  -- Anfang, nicht ins Fenster.
  ('22222222-2222-4222-8222-0000000001a1',  -1, 'inventur', null, null, '66666666-6666-4666-8666-0000000001a1',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1')),

  -- Der verspaetete Verkauf: erstellt_am eine Sekunde vor tA, aber nicht im
  -- Soll von A (die Transaktion begann vor der Inventur und schrieb danach).
  ('22222222-2222-4222-8222-0000000001a6',  -1, 'verkauf', '88888888-8888-4888-8888-0000000001a5', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '1 second'),

  -- Im Fenster
  ('22222222-2222-4222-8222-0000000001a1',  60, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a2', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '48 hours'),
  ('22222222-2222-4222-8222-0000000001a4',   6, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a2', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '48 hours'),
  ('22222222-2222-4222-8222-0000000001a1', -65, 'verkauf', '88888888-8888-4888-8888-0000000001a2', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '72 hours'),
  ('22222222-2222-4222-8222-0000000001a2',  -3, 'verkauf', '88888888-8888-4888-8888-0000000001a2', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '72 hours'),
  ('22222222-2222-4222-8222-0000000001a3',  -2, 'verkauf', '88888888-8888-4888-8888-0000000001a2', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '72 hours'),
  ('22222222-2222-4222-8222-0000000001a1',  -5, 'verkauf', '88888888-8888-4888-8888-0000000001a3', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '73 hours'),
  ('22222222-2222-4222-8222-0000000001a4',  -1, 'verkauf', '88888888-8888-4888-8888-0000000001a3', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '73 hours'),
  ('22222222-2222-4222-8222-0000000001a8',  -1, 'verkauf', '88888888-8888-4888-8888-0000000001a3', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '73 hours'),
  ('22222222-2222-4222-8222-0000000001a1',   2, 'storno', '88888888-8888-4888-8888-0000000001a4', null, null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '96 hours'),
  ('22222222-2222-4222-8222-0000000001a1',  -2, 'schwund', null, null, null,
   '77777777-7777-4777-8777-0000000001a0', 'zzz-test-Bruch', pg_temp.z('tA1') + interval '97 hours'),
  -- Genau bei tI1: die Zwischeninventur (Pils 30 -> 29)
  ('22222222-2222-4222-8222-0000000001a1',  -1, 'inventur', null, null, '66666666-6666-4666-8666-0000000001a2',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tI1')),

  -- Genau bei tB: die Inventurbewegungen von B. Sie sind "fehlt bei B",
  -- nicht Zwischeninventur.
  ('22222222-2222-4222-8222-0000000001a1',  -3, 'inventur', null, null, '66666666-6666-4666-8666-0000000001a3',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tB1')),
  ('22222222-2222-4222-8222-0000000001a6',  -1, 'inventur', null, null, '66666666-6666-4666-8666-0000000001a3',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tB1'));

-- Nachzaehlen: korrektur traegt seit 20260904020000 einen Kopfsatz.
insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
values ('cccccccc-cccc-4ccc-8ccc-0000000001a1', '77777777-7777-4777-8777-0000000001a0',
        'zzz-test-Nachgezaehlt', pg_temp.z('tI1') + interval '24 hours');
insert into public.bestand_bewegung
  (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
values ('22222222-2222-4222-8222-0000000001a1', -1, 'korrektur', 'cccccccc-cccc-4ccc-8ccc-0000000001a1',
        '77777777-7777-4777-8777-0000000001a0', pg_temp.z('tI1') + interval '24 hours');

-- ---------------------------------------------------------------------------
-- Teil 2: Geld. Die Bonpositionen zu den Bons oben, dazu die Bewegungen der
-- drei zzz-test-G-Getraenke.
--
-- Bon a2 traegt vier Getraenke und Eingang a2 zwei: Ein Join nur ueber den
-- Beleg (ohne artikel_id) vervielfachte die Betraege, und die Zusicherungen
-- unten saehen es.
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am,
                        storniert_bon_id, bargeld_zurueck)
values
  -- In der Luecke zwischen K1 und K2: noch nicht abgerechnet.
  ('88888888-8888-4888-8888-0000000001a6', 990006, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') + interval '85 hours', null, null),
  -- Verspaetet an tA: kassiert vor A, eingetroffen im Fenster.
  ('88888888-8888-4888-8888-0000000001a7', 990007, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tA1') - interval '30 minutes', null, null),
  -- Verspaetet an tB: kassiert vor B, eingetroffen nach B.
  ('88888888-8888-4888-8888-0000000001a8', 990008, '77777777-7777-4777-8777-0000000001a0',
   '44444444-4444-4444-8444-000000000001', 0, pg_temp.z('tB1') - interval '1 hour', null, null);

insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values
  -- Pils: 65 zu 100, 5 Freigetraenke zu 0, Storno 2 zu 100 -> 6300
  ('88888888-8888-4888-8888-0000000001a2', '22222222-2222-4222-8222-0000000001a1', 65, 100),
  ('88888888-8888-4888-8888-0000000001a3', '22222222-2222-4222-8222-0000000001a1',  5,   0),
  ('88888888-8888-4888-8888-0000000001a4', '22222222-2222-4222-8222-0000000001a1', -2, 100),
  ('88888888-8888-4888-8888-0000000001a2', '22222222-2222-4222-8222-0000000001a2',  3, 100),
  ('88888888-8888-4888-8888-0000000001a2', '22222222-2222-4222-8222-0000000001a3',  2, 100),
  ('88888888-8888-4888-8888-0000000001a2', '22222222-2222-4222-8222-0000000001a9',  2, 120),
  ('88888888-8888-4888-8888-0000000001a3', '22222222-2222-4222-8222-0000000001a4',  1,  50),
  ('88888888-8888-4888-8888-0000000001a3', '22222222-2222-4222-8222-0000000001a8',  1,  50),
  -- Bon a1 (vor A) und a5 (bei tA - 1 s): ihre Bewegungen liegen vor dem
  -- Fenster, ihr Geld zaehlt nicht.
  ('88888888-8888-4888-8888-0000000001a1', '22222222-2222-4222-8222-0000000001a2',  2, 100),
  ('88888888-8888-4888-8888-0000000001a5', '22222222-2222-4222-8222-0000000001a6',  1, 100),
  ('88888888-8888-4888-8888-0000000001a7', '22222222-2222-4222-8222-0000000001ab',  1, 150),
  ('88888888-8888-4888-8888-0000000001a8', '22222222-2222-4222-8222-0000000001ab',  1, 150);

-- lieferdatum als Berliner Tag, wie die Funktion ihn liest.
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values
  ('99999999-9999-4999-8999-0000000001a3', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tA1') at time zone 'Europe/Berlin')::date - 1, 0),
  ('99999999-9999-4999-8999-0000000001a4', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tA1') at time zone 'Europe/Berlin')::date, 0),
  ('99999999-9999-4999-8999-0000000001a5', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tB1') at time zone 'Europe/Berlin')::date, 0),
  ('99999999-9999-4999-8999-0000000001a6', '33333333-3333-4333-8333-0000000001a0',
   '77777777-7777-4777-8777-0000000001a0', (pg_temp.z('tB1') at time zone 'Europe/Berlin')::date + 1, 0);

insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values
  -- Pils 60 = 3 Kaesten zu 20 zu 680 -> 2040; Neu 6 = 1 zu 6 zu 300
  ('99999999-9999-4999-8999-0000000001a2', '22222222-2222-4222-8222-0000000001a1', 3, 20, 680),
  ('99999999-9999-4999-8999-0000000001a2', '22222222-2222-4222-8222-0000000001a4', 1,  6, 300),
  -- vor A: zaehlt nicht
  ('99999999-9999-4999-8999-0000000001a1', '22222222-2222-4222-8222-0000000001a1', 41, 1, 30),
  -- Rand: zwei im Fenster (je 100), zwei nach tB (zaehlen nicht)
  ('99999999-9999-4999-8999-0000000001a3', '22222222-2222-4222-8222-0000000001ab', 1, 2, 100),
  ('99999999-9999-4999-8999-0000000001a4', '22222222-2222-4222-8222-0000000001ab', 1, 2, 100),
  ('99999999-9999-4999-8999-0000000001a5', '22222222-2222-4222-8222-0000000001ab', 1, 3, 100),
  ('99999999-9999-4999-8999-0000000001a6', '22222222-2222-4222-8222-0000000001ab', 1, 3, 100);

insert into public.bestand_bewegung
  (artikel_id, menge, typ, bon_id, wareneingang_id, nutzer_id, kommentar, erstellt_am)
values
  -- Ohne Preis: 10 vor A, 2 verkauft im Fenster (Bon a2)
  ('22222222-2222-4222-8222-0000000001a9',  10, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001a9',  -2, 'verkauf', '88888888-8888-4888-8888-0000000001a2', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '72 hours'),
  -- Bruch ohne A: 6 vor A, 1 Bruch nach I1 (damit der Fall "zwischen"
  -- A1 -> I1 keinen Preis braucht)
  ('22222222-2222-4222-8222-0000000001aa',   6, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001aa',  -1, 'schwund', null, null,
   '77777777-7777-4777-8777-0000000001a0', 'zzz-test-Bruch', pg_temp.z('tI1') + interval '30 hours'),
  -- Rand: an tA ein verspaeteter Bon und zwei Eingaenge, an tB dasselbe
  ('22222222-2222-4222-8222-0000000001ab',  -1, 'verkauf', '88888888-8888-4888-8888-0000000001a7', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '1 hour'),
  ('22222222-2222-4222-8222-0000000001ab',   2, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a3',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '2 hours'),
  ('22222222-2222-4222-8222-0000000001ab',   2, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a4',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') + interval '3 hours'),
  -- Rand: ein Bruch nach I1, ohne EK (nicht in B) und ohne VK. Der einzige
  -- fehlende Preis im Paar I1 -> B1 (Fall "spaet").
  ('22222222-2222-4222-8222-0000000001ab',  -1, 'schwund', null, null,
   '77777777-7777-4777-8777-0000000001a0', 'zzz-test-Bruch', pg_temp.z('tI1') + interval '40 hours'),
  ('22222222-2222-4222-8222-0000000001ab',  -1, 'verkauf', '88888888-8888-4888-8888-0000000001a8', null,
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tB1') + interval '1 hour'),
  ('22222222-2222-4222-8222-0000000001ab',   3, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a5',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tB1') + interval '2 hours'),
  ('22222222-2222-4222-8222-0000000001ab',   3, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a6',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tB1') + interval '3 hours'),
  -- Bruch ohne B: 4 vor A, 1 Bruch zwischen A1 und I1
  ('22222222-2222-4222-8222-0000000001ac',   4, 'wareneingang', null, '99999999-9999-4999-8999-0000000001a1',
   '77777777-7777-4777-8777-0000000001a0', null, pg_temp.z('tA1') - interval '240 hours'),
  ('22222222-2222-4222-8222-0000000001ac',  -1, 'schwund', null, null,
   '77777777-7777-4777-8777-0000000001a0', 'zzz-test-Bruch', pg_temp.z('tA1') + interval '100 hours');

-- ---------------------------------------------------------------------------
-- Teil 2: Abrechnungen. uebergabe_cent = ist_cent - wechselgeld_rest_cent
-- (kassenabschluss_uebergabe_arithmetik); die aufgeschobene Pruefung des
-- Zaehlprotokolls faellt erst beim Commit, und den gibt es nicht.
--   K0 tA - 30 h .. tA - 2 h     ganz vor A: nicht dabei
--   K1 tA - 2 h  .. tA + 80 h    enthaelt Bon a5 (tA - 1 s) und a7: bons_vor_anfang
--   (Luecke tA + 80 h .. tA + 90 h mit Bon a6: noch nicht abgerechnet)
--   K2 tA + 90 h .. tA + 100 h   korrigiert, Unterschied +200
--   K3 tA + 100 h .. tB + 5 h    enthaelt Bon a8 (tB - 1 h): ueber_ende
--   K4 tB + 5 h  .. tB + 10 h    die zweite nach tB: nicht dabei
-- ---------------------------------------------------------------------------

insert into public.kassenabschluss
  (id, nutzer_id, zeitraum_von, zeitraum_bis, abgeschlossen_am,
   soll_cent, ist_cent, wechselgeld_start_cent, wechselgeld_rest_cent, uebergabe_cent, anlass_art)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000001a0', '77777777-7777-4777-8777-0000000001a0',
   pg_temp.z('tA1') - interval '30 hours', pg_temp.z('tA1') - interval '2 hours',
   pg_temp.z('tA1') - interval '2 hours', 1000, 1000, 0, 0, 1000, 'betrieb'),
  ('dddddddd-dddd-4ddd-8ddd-0000000001a1', '77777777-7777-4777-8777-0000000001a0',
   pg_temp.z('tA1') - interval '2 hours', pg_temp.z('tA1') + interval '80 hours',
   pg_temp.z('tA1') + interval '80 hours', 10000, 9900, 0, 0, 9900, 'betrieb'),
  ('dddddddd-dddd-4ddd-8ddd-0000000001a2', '77777777-7777-4777-8777-0000000001a0',
   pg_temp.z('tA1') + interval '90 hours', pg_temp.z('tA1') + interval '100 hours',
   pg_temp.z('tA1') + interval '100 hours', 5000, 5000, 0, 0, 5000, 'probelauf'),
  ('dddddddd-dddd-4ddd-8ddd-0000000001a3', '77777777-7777-4777-8777-0000000001a0',
   pg_temp.z('tA1') + interval '100 hours', pg_temp.z('tB1') + interval '5 hours',
   pg_temp.z('tB1') + interval '5 hours', 3000, 3050, 0, 0, 3050, 'betrieb'),
  ('dddddddd-dddd-4ddd-8ddd-0000000001a4', '77777777-7777-4777-8777-0000000001a0',
   pg_temp.z('tB1') + interval '5 hours', pg_temp.z('tB1') + interval '10 hours',
   pg_temp.z('tB1') + interval '10 hours', 2000, 1000, 0, 0, 1000, 'betrieb');

-- K2 nachgezaehlt: 50,00 Euro gezaehlt, korrigiert auf 52,00 Euro.
insert into public.kassenabschluss_korrektur
  (id, kassenabschluss_id, nutzer_id, feld, wert_cent, begruendung, erstellt_am)
values ('abababab-abab-4bab-8bab-0000000001a2', 'dddddddd-dddd-4ddd-8ddd-0000000001a2',
        '77777777-7777-4777-8777-0000000001a0', 'ist_cent', 5200,
        'zzz-test-Nachgezaehlt', pg_temp.z('tA1') + interval '110 hours');

create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;
create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
grant select on zeit to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'inventur_vergleich', array['uuid', 'uuid', 'text'],
  'public.inventur_vergleich(uuid, uuid, text) existiert');

insert into tap (zeile) select is_definer('public', 'inventur_vergleich', array['uuid', 'uuid', 'text'],
  'inventur_vergleich ist security definer (sie liest Positionen und fremde Anzeigenamen)');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_vergleich'),
  'inventur_vergleich setzt search_path = ''''');

insert into tap (zeile) select is(
  (select p.provolatile::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'inventur_vergleich'), 's',
  'inventur_vergleich ist stable');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.inventur_vergleich(uuid, uuid, text)', 'execute'),
  'anon darf inventur_vergleich nicht aufrufen');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.inventur_vergleich(uuid, uuid, text)', 'execute'),
  'authenticated darf inventur_vergleich aufrufen');

-- Die Helfer in private tragen keinen Guard; ausfuehren darf sie nur der
-- Eigentuemer (Kopf von 20261129120000).
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'private.inventur_vergleich_vk(uuid, timestamptz)', 'execute'),
  'anon darf private.inventur_vergleich_vk nicht aufrufen');
insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.inventur_vergleich_vk(uuid, timestamptz)', 'execute'),
  'authenticated darf private.inventur_vergleich_vk nicht aufrufen');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'private.inventur_vergleich_kasse(timestamptz, timestamptz)', 'execute'),
  'anon darf private.inventur_vergleich_kasse nicht aufrufen');
insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.inventur_vergleich_kasse(timestamptz, timestamptz)', 'execute'),
  'authenticated darf private.inventur_vergleich_kasse nicht aufrufen');

-- ---------------------------------------------------------------------------
-- Guard: ohne Profil SK001, Anna als benutzer (Seed) SK002
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);

do $ohne$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_vergleich('66666666-6666-4666-8666-0000000001a3',
                                      '66666666-6666-4666-8666-0000000001a1', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('ohne_profil', code);
  reset role;
end
$ohne$;

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $ben$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.inventur_vergleich('66666666-6666-4666-8666-0000000001a3',
                                      '66666666-6666-4666-8666-0000000001a1', null);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  insert into befund values ('benutzer', code);
  reset role;
end
$ben$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'ohne_profil'), 'SK001',
  'ohne freigeschaltetes Konto kein Vergleich (SK001)');
insert into tap (zeile) select is((select wert from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer bekommt keinen Vergleich (SK002)');

-- ---------------------------------------------------------------------------
-- Die Verwalterin (nur in dieser Transaktion; rollback nimmt es zurueck)
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $verw$
declare
  code text;
  satz text;
  fall record;
begin
  set local role authenticated;

  -- Die Faelle, die gelingen muessen. Jeder einzeln gefangen: Ein Fehler
  -- erscheint als Befund und nicht als Abbruch der ganzen Datei.
  for fall in
    select * from (values
      ('bilanz',      '66666666-6666-4666-8666-0000000001a3'::uuid, '66666666-6666-4666-8666-0000000001a1'::uuid, null::text),
      ('woche',       '66666666-6666-4666-8666-0000000001a6'::uuid, null::uuid, 'woche'),
      ('jahr',        '66666666-6666-4666-8666-0000000001a6'::uuid, null::uuid, 'jahr'),
      ('monat',       '66666666-6666-4666-8666-0000000001a8'::uuid, null::uuid, 'monat'),
      ('gleichstand', '66666666-6666-4666-8666-0000000001ab'::uuid, null::uuid, 'woche'),
      ('davor',       '66666666-6666-4666-8666-0000000001a7'::uuid, null::uuid, 'woche'),
      ('unbekannt',   gen_random_uuid(),                            null::uuid, 'woche'),
      ('von_unbekannt', '66666666-6666-4666-8666-0000000001a3'::uuid, gen_random_uuid(), null::text),
      -- Teil 2: A1 -> I1, ein Paar, in dem kein benoetigter Preis fehlt.
      ('zwischen',    '66666666-6666-4666-8666-0000000001a2'::uuid, '66666666-6666-4666-8666-0000000001a1'::uuid, null::text),
      -- I1 -> B1: unvollstaendig allein wegen des Bruchs von Rand.
      ('spaet',       '66666666-6666-4666-8666-0000000001a3'::uuid, '66666666-6666-4666-8666-0000000001a2'::uuid, null::text)
    ) as f (schluessel, bis, von, spanne)
  loop
    begin
      insert into ergebnis values (fall.schluessel,
        coalesce(public.inventur_vergleich(fall.bis, fall.von, fall.spanne), '"war null"'::jsonb));
      code := 'kein Fehler';
    exception when others then code := sqlstate || ': ' || sqlerrm;
    end;
    insert into befund values ('lauf_' || fall.schluessel, code);
  end loop;

  -- Die Faelle, die abgewiesen werden muessen.
  for fall in
    select * from (values
      ('gleich',       '66666666-6666-4666-8666-0000000001a3'::uuid, '66666666-6666-4666-8666-0000000001a3'::uuid, null::text),
      ('von_nach_bis', '66666666-6666-4666-8666-0000000001a1'::uuid, '66666666-6666-4666-8666-0000000001a3'::uuid, null::text),
      ('beide_null',   '66666666-6666-4666-8666-0000000001a3'::uuid, null::uuid, null::text),
      ('beide',        '66666666-6666-4666-8666-0000000001a3'::uuid, '66666666-6666-4666-8666-0000000001a1'::uuid, 'woche'),
      ('quartal',      '66666666-6666-4666-8666-0000000001a3'::uuid, null::uuid, 'quartal')
    ) as f (schluessel, bis, von, spanne)
  loop
    satz := null;
    begin
      perform public.inventur_vergleich(fall.bis, fall.von, fall.spanne);
      code := 'kein Fehler';
    exception when others then code := sqlstate; satz := sqlerrm;
    end;
    insert into befund values ('fehler_' || fall.schluessel, code);
    insert into befund values ('satz_' || fall.schluessel, satz);
  end loop;

  reset role;
end
$verw$;

-- Jede Zeile als eigene Zeile, damit die Zusicherungen lesbar bleiben.
create temporary table zeile as
select e.schluessel, z ->> 'artikel_id' as artikel_id, z
  from ergebnis e, pg_catalog.jsonb_array_elements(
         case when pg_catalog.jsonb_typeof(e.wert -> 'zeilen') = 'array' then e.wert -> 'zeilen'
              else '[]'::jsonb end) z;

create function pg_temp.mengen(p_schluessel text, p_artikel uuid) returns text language sql stable as $$
  select format('anfang=%s, gezaehlt_a=%s, eingekauft=%s, verkauft=%s, bruch=%s, nachgezaehlt=%s, '
                'zwischeninventuren=%s, soll_b=%s, gezaehlt_b=%s, ist_b=%s, fehlt_b=%s, zeitversatz=%s, '
                'ungeklaert=%s, verbrauch=%s',
                coalesce(z ->> 'anfang', 'null'), coalesce(z ->> 'gezaehlt_a', 'null'),
                coalesce(z ->> 'eingekauft', 'null'), coalesce(z ->> 'verkauft', 'null'),
                coalesce(z ->> 'bruch', 'null'), coalesce(z ->> 'nachgezaehlt', 'null'),
                coalesce(z ->> 'zwischeninventuren', 'null'), coalesce(z ->> 'soll_b', 'null'),
                coalesce(z ->> 'gezaehlt_b', 'null'), coalesce(z ->> 'ist_b', 'null'),
                coalesce(z ->> 'fehlt_b', 'null'), coalesce(z ->> 'zeitversatz', 'null'),
                coalesce(z ->> 'ungeklaert', 'null'), coalesce(z ->> 'verbrauch', 'null'))
    from zeile where schluessel = p_schluessel and artikel_id = p_artikel::text
$$;

do $laeufe$
declare s text;
begin
  foreach s in array array['bilanz', 'woche', 'jahr', 'monat', 'gleichstand', 'davor', 'unbekannt', 'von_unbekannt'] loop
    insert into tap (zeile) select is(
      (select wert from befund where schluessel = 'lauf_' || s), 'kein Fehler',
      format('Fall %s lief ohne Fehler durch', s));
  end loop;
end
$laeufe$;

-- ---------------------------------------------------------------------------
-- Bilanz schliesst
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a1'),
  'anfang=40, gezaehlt_a=true, eingekauft=60, verkauft=68, bruch=2, nachgezaehlt=-1, '
  'zwischeninventuren=-1, soll_b=28, gezaehlt_b=true, ist_b=25, fehlt_b=-3, zeitversatz=0, '
  'ungeklaert=-5, verbrauch=75',
  'Bilanz schliesst: Anfang aus A, Verkauf mit Storno, Bruch, Nachzaehlen, Zwischeninventur; '
  'die Inventurbewegungen genau bei tA und tB liegen nicht im Fenster');

-- Unabhaengige Bilanz, aus den Fixtures oben abgelesen und nicht aus den
-- Feldern der Antwort: gezaehlt in A 40, Einkauf +60, Verkauf -65 und -5,
-- Storno +2, Bruch -2, Nachzaehlen -1, Zwischeninventur I1 -1 = 28. Die
-- Inventurbewegungen genau bei tA und tB stehen nicht darin.
insert into tap (zeile) select is(
  (select (z ->> 'soll_b')::integer
     from zeile where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  40 + 60 - 65 - 5 + 2 - 2 - 1 - 1,
  'Selbstpruefung: das Soll bei B ist der Stand aus den Fixture-Bewegungen (28)');

insert into tap (zeile) select is(
  (select (z ->> 'zeitversatz')::integer
     from zeile where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  0,
  'Selbstpruefung: die saubere Pils-Zeile hat keinen Zeitversatz, die Bilanz schliesst ohne Rest');

-- Kopf
insert into tap (zeile) select is(
  (select format('%s/%s/%s/%s',
                 wert -> 'bis' ->> 'id', wert -> 'von' ->> 'id', wert -> 'bis' ->> 'person',
                 wert -> 'von' ->> 'person')
     from ergebnis where schluessel = 'bilanz'),
  '66666666-6666-4666-8666-0000000001a3/66666666-6666-4666-8666-0000000001a1/'
  'zzz-test-Vergleicherin/zzz-test-Vergleicherin',
  'der Kopf nennt beide Inventuren mit Anzeigenamen (mitgeliefert, nicht eingebettet)');

insert into tap (zeile) select is(
  (select (wert -> 'bis' ->> 'gezaehlt_am')::timestamptz from ergebnis where schluessel = 'bilanz'),
  pg_temp.z('tB1'), 'bis.gezaehlt_am ist der Zeitpunkt von B');

insert into tap (zeile) select is(
  -- -> statt ->>: ein JSON-null erscheint als 'null', ein fehlender Schluessel als ''.
  (select format('%s/%s/%s', wert -> 'spanne', wert -> 'spanne_verfehlt', wert -> 'dauer_minuten')
     from ergebnis where schluessel = 'bilanz'),
  'null/false/14400'::text,
  'mit ausdruecklichem von: spanne null, spanne_verfehlt false, Dauer 240 h = 14400 Minuten');

-- ---------------------------------------------------------------------------
-- Nicht gezaehlt in A, nicht gezaehlt in B
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a2'),
  'anfang=10, gezaehlt_a=false, eingekauft=0, verkauft=3, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=7, gezaehlt_b=true, ist_b=7, fehlt_b=0, zeitversatz=0, '
  'ungeklaert=0, verbrauch=3',
  'in A nicht gezaehlt: Anfang aus allen Bewegungen bis tA (12 - 2), gezaehlt_a = false, Mengen gefuellt');

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a3'),
  'anfang=5, gezaehlt_a=true, eingekauft=0, verkauft=2, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=3, gezaehlt_b=false, ist_b=null, fehlt_b=null, zeitversatz=null, '
  'ungeklaert=null, verbrauch=null',
  'in B nicht gezaehlt: soll_b errechnet, ist/fehlt/zeitversatz/ungeklaert/verbrauch null, nie 0 (F-65)');

insert into tap (zeile) select is(
  (select (wert -> 'summen' ->> 'anzahl_nicht_gezaehlt')::integer from ergebnis where schluessel = 'bilanz'),
  (select pg_catalog.jsonb_array_length(wert -> 'zeilen') from ergebnis where schluessel = 'bilanz')
    - (select count(*)::integer from public.inventur_position
        where inventur_id = '66666666-6666-4666-8666-0000000001a3'),
  'anzahl_nicht_gezaehlt = Zeilen ohne Position in B (relativ, dev haelt echte Getraenke)');

insert into tap (zeile) select is(
  (select (wert -> 'summen' ->> 'anzahl_nicht_gezaehlt')::integer from ergebnis where schluessel = 'bilanz'),
  (select count(*)::integer from zeile where schluessel = 'bilanz' and z ->> 'gezaehlt_b' = 'false'),
  'anzahl_nicht_gezaehlt zaehlt genau die Zeilen mit gezaehlt_b = false, darunter "Nicht in B"');

-- ---------------------------------------------------------------------------
-- Welche Getraenke eine Zeile bekommen
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a4'),
  'anfang=0, gezaehlt_a=false, eingekauft=6, verkauft=1, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=5, gezaehlt_b=false, ist_b=null, fehlt_b=null, zeitversatz=null, '
  'ungeklaert=null, verbrauch=null',
  'neu angelegt (Review Focus 1): in keiner Inventur gezaehlt, Zeile vorhanden, Anfang errechnet 0');

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a8'),
  'anfang=0, gezaehlt_a=false, eingekauft=0, verkauft=1, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=-1, gezaehlt_b=false, ist_b=null, fehlt_b=null, zeitversatz=null, '
  'ungeklaert=null, verbrauch=null',
  'ein inaktives, nie gezaehltes Getraenk mit Bewegung im Fenster bekommt eine Zeile');

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a5'),
  'anfang=4, gezaehlt_a=true, eingekauft=0, verkauft=0, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=4, gezaehlt_b=false, ist_b=null, fehlt_b=null, zeitversatz=null, '
  'ungeklaert=null, verbrauch=null',
  'deaktiviert (Review Focus 2): in A gezaehlt, danach deaktiviert, Zeile bleibt');

insert into tap (zeile) select is(
  (select count(*)::integer from zeile
    where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a7'), 0,
  'ein inaktives, nie gezaehltes Getraenk ohne Bewegung im Fenster bekommt keine Zeile');

insert into tap (zeile) select is(
  (select count(*)::integer from zeile where schluessel = 'bilanz'),
  (select count(*)::integer from public.artikel where aktiv) + 2,
  'Zeilen = alle aktiven Getraenke + das deaktivierte, in A gezaehlte + das inaktive mit Verkauf');

insert into tap (zeile) select is(
  (select z ->> 'kategorie' from zeile
    where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  'zzz-test-Inventur-Vergleich', 'jede Zeile traegt den Kategorienamen');

insert into tap (zeile) select is(
  (select string_agg(z ->> 'bezeichnung', ',' order by ord)
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'zeilen') with ordinality as e(z, ord)
    where schluessel = 'bilanz' and z ->> 'bezeichnung' like 'zzz-test-V-%'),
  'zzz-test-V-Deaktiviert,zzz-test-V-Inaktiv mit Verkauf,zzz-test-V-Neu,zzz-test-V-Nicht in A,'
  'zzz-test-V-Nicht in B,zzz-test-V-Pils,zzz-test-V-Zeitversatz',
  'die Zeilen sind nach Bezeichnung sortiert, wie im Inventurbericht');

-- ---------------------------------------------------------------------------
-- Zeitversatz
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  pg_temp.mengen('bilanz', '22222222-2222-4222-8222-0000000001a6'),
  'anfang=10, gezaehlt_a=true, eingekauft=0, verkauft=0, bruch=0, nachgezaehlt=0, '
  'zwischeninventuren=0, soll_b=9, gezaehlt_b=true, ist_b=8, fehlt_b=-1, zeitversatz=-1, '
  'ungeklaert=-1, verbrauch=2',
  'Zeitversatz: der Verkauf bei tA - 1 s fehlt im Soll von A und im Fenster; zeitversatz = -1, '
  'fehlt_b bleibt ist - soll_menge, ungeklaert ohne Zeitversatz');

-- ---------------------------------------------------------------------------
-- Spanne
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select format('%s/%s/%s', wert -> 'von' ->> 'id', wert ->> 'spanne', wert ->> 'spanne_verfehlt')
     from ergebnis where schluessel = 'woche'),
  '66666666-6666-4666-8666-0000000001a5/woche/false',
  'Woche: unter den Inventuren bei -6 und -9 Tagen waehlt sie die naechstgelegene (-6), nicht verfehlt');

insert into tap (zeile) select is(
  (select (wert ->> 'dauer_minuten')::integer from ergebnis where schluessel = 'woche'),
  (select (pg_catalog.floor(extract(epoch from pg_temp.z('tB2') - pg_temp.z('tW6')) / 60))::integer),
  'dauer_minuten ist der tatsaechliche Abstand, nicht die Spanne');

insert into tap (zeile) select is(
  (select format('%s/%s', wert -> 'von' ->> 'id', wert ->> 'spanne_verfehlt')
     from ergebnis where schluessel = 'jahr'),
  '66666666-6666-4666-8666-0000000001a8/false',
  'Jahr: von B2 aus die Inventur ein Jahr davor (B3)');

insert into tap (zeile) select is(
  (select format('%s/%s/%s', wert -> 'von' ->> 'id', wert ->> 'spanne', wert ->> 'spanne_verfehlt')
     from ergebnis where schluessel = 'monat'),
  '66666666-6666-4666-8666-0000000001a7/monat/true',
  'Monat mit nur einer aelteren Inventur bei -5 Tagen: diese, spanne_verfehlt = true');

insert into tap (zeile) select is(
  (select wert -> 'von' ->> 'id' from ergebnis where schluessel = 'gleichstand'),
  '66666666-6666-4666-8666-0000000001a9',
  'Gleichstand (je ein Tag vor und nach dem Ziel): die aeltere');

insert into tap (zeile) select is(
  (select format('%s/%s/%s/%s/%s/%s', wert -> 'von', wert -> 'zeilen', wert -> 'dauer_minuten',
                 wert -> 'summen' ->> 'anzahl_nicht_gezaehlt', wert -> 'summen' ->> 'anzahl_nicht_bewertet',
                 wert -> 'summen' ->> 'anzahl_zeitversatz')
     from ergebnis where schluessel = 'davor'),
  'null/[]/null/0/0/0'::text,
  'keine Inventur davor: von = null, zeilen = [], kein Fehler');

insert into tap (zeile) select is(
  (select wert -> 'bis' ->> 'id' from ergebnis where schluessel = 'davor'),
  '66666666-6666-4666-8666-0000000001a7',
  'auch ohne Vorgaengerin nennt der Kopf die bis-Inventur');

-- ---------------------------------------------------------------------------
-- Abweisungen und Unbekanntes
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is((select wert from befund where schluessel = 'fehler_gleich'), 'SK136',
  'von gleich bis: SK136');
insert into tap (zeile) select is((select wert from befund where schluessel = 'fehler_von_nach_bis'), 'SK136',
  'von nach bis: SK136');
insert into tap (zeile) select is((select wert from befund where schluessel = 'fehler_beide_null'), 'SK137',
  'weder von noch Spanne: SK137');
insert into tap (zeile) select is((select wert from befund where schluessel = 'fehler_beide'), 'SK137',
  'von und Spanne zugleich: SK137');
insert into tap (zeile) select is((select wert from befund where schluessel = 'fehler_quartal'), 'SK137',
  'unbekannte Spanne (quartal): SK137');

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'unbekannt'), '"war null"'::jsonb,
  'eine unbekannte bis-Kennung liefert null, keinen Fehler');
insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'von_unbekannt'), '"war null"'::jsonb,
  'eine unbekannte von-Kennung ebenso');

-- Die Saetze, wie der Client sie unveraendert anzeigt.
insert into tap (zeile) select is((select wert from befund where schluessel = 'satz_beide_null'),
  'Zum Vergleichen wird entweder eine frühere Inventur oder eine Spanne (Woche, Monat oder Jahr) gebraucht, genau eines davon.',
  'SK137 (weder von noch Spanne) mit seinem Satz');
insert into tap (zeile) select is((select wert from befund where schluessel = 'satz_quartal'),
  'Diese Spanne gibt es nicht. Bitte Woche, Monat oder Jahr wählen.',
  'SK137 (unbekannte Spanne) mit seinem Satz');
insert into tap (zeile) select is((select wert from befund where schluessel = 'satz_von_nach_bis'),
  'Die „Von“-Inventur muss vor der „Bis“-Inventur liegen.',
  'SK136 mit seinem Satz');

-- ---------------------------------------------------------------------------
-- Teil 2: Euro je Zeile. -> statt ->>: JSON-null erscheint als null, ein
-- fehlender Schluessel als leere Stelle.
-- ---------------------------------------------------------------------------

create function pg_temp.euro(p_schluessel text, p_artikel uuid) returns text language sql stable as $$
  select format('verkauft_cent=%s, eingekauft_cent=%s, ek_cent=%s, vk_cent=%s, bruch_ek_cent=%s, '
                'bruch_vk_cent=%s, ungeklaert_ek_cent=%s, ungeklaert_vk_cent=%s, verbrauch_vk_cent=%s',
                z -> 'verkauft_cent', z -> 'eingekauft_cent', z -> 'ek_cent', z -> 'vk_cent',
                z -> 'bruch_ek_cent', z -> 'bruch_vk_cent', z -> 'ungeklaert_ek_cent',
                z -> 'ungeklaert_vk_cent', z -> 'verbrauch_vk_cent')
    from zeile where schluessel = p_schluessel and artikel_id = p_artikel::text
$$;

insert into tap (zeile) select is((select wert from befund where schluessel = 'lauf_zwischen'), 'kein Fehler',
  'Fall zwischen (A1 -> I1) lief ohne Fehler durch');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a1'),
  'verkauft_cent=6300, eingekauft_cent=2040, ek_cent=34, vk_cent=100, bruch_ek_cent=68, '
  'bruch_vk_cent=200, ungeklaert_ek_cent=-170, ungeklaert_vk_cent=-500, verbrauch_vk_cent=7500',
  'Bilanz in Euro: Bonpreise mit Freigetraenk und Storno, Belegpreis, EK aus B, VK = Standardpreis '
  'bei tB (nicht der spaetere Stand)');

insert into tap (zeile) select is(
  (select (z ->> 'verbrauch_vk_cent')::integer - (z ->> 'verkauft_cent')::integer
     from zeile where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  1200, 'Pils: Verbrauch zum Standardpreis - verkauft = 1200 (Freigetraenk 500, Bruch 200, Ungeklaert 500)');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a9'),
  'verkauft_cent=240, eingekauft_cent=0, ek_cent=40, vk_cent=null, bruch_ek_cent=0, '
  'bruch_vk_cent=0, ungeklaert_ek_cent=-40, ungeklaert_vk_cent=null, verbrauch_vk_cent=null',
  'ohne Standardpreis (Review Focus 5): VK-Betraege null, kein Fehler; Bruch 0 bleibt 0');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001aa'),
  'verkauft_cent=0, eingekauft_cent=0, ek_cent=60, vk_cent=200, bruch_ek_cent=60, '
  'bruch_vk_cent=200, ungeklaert_ek_cent=null, ungeklaert_vk_cent=null, verbrauch_vk_cent=null',
  'in A nicht gezaehlt: Ungeklaert und Verbrauch ohne Euro, Bruch bewertet (EK aus B, VK)');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a3'),
  'verkauft_cent=200, eingekauft_cent=0, ek_cent=null, vk_cent=100, bruch_ek_cent=0, '
  'bruch_vk_cent=0, ungeklaert_ek_cent=null, ungeklaert_vk_cent=null, verbrauch_vk_cent=null',
  'in B nicht gezaehlt: kein EK, Ungeklaert und Verbrauch ohne Euro, verkauft in Euro gefuellt');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a6'),
  'verkauft_cent=0, eingekauft_cent=0, ek_cent=50, vk_cent=100, bruch_ek_cent=0, '
  'bruch_vk_cent=0, ungeklaert_ek_cent=null, ungeklaert_vk_cent=null, verbrauch_vk_cent=200',
  'zeitversatz <> 0: Ungeklaert ohne Euro; der Bon bei tA - 1 s zaehlt auch in Euro nicht');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a4'),
  'verkauft_cent=50, eingekauft_cent=300, ek_cent=null, vk_cent=null, bruch_ek_cent=0, '
  'bruch_vk_cent=0, ungeklaert_ek_cent=null, ungeklaert_vk_cent=null, verbrauch_vk_cent=null',
  'neu angelegt: verkauft und eingekauft in Euro, sonst nichts');

insert into tap (zeile) select is(
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001ab'),
  'verkauft_cent=150, eingekauft_cent=200, ek_cent=null, vk_cent=null, bruch_ek_cent=null, '
  'bruch_vk_cent=null, ungeklaert_ek_cent=null, ungeklaert_vk_cent=null, verbrauch_vk_cent=null',
  'Rand: nur was im Fenster ankam zaehlt in Euro (der Bon nach tB und die Eingaenge nach tB nicht); '
  'ein Bruch ohne Preis ist unbekannt, nicht 0');

-- ---------------------------------------------------------------------------
-- Teil 2: Summen. dev-Getraenke haben 10 Jahre vor now() keine Bewegung und
-- keine Position in B1; ihre Betraege sind 0 oder null, die Summen also
-- genau die der zzz-test-Getraenke.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select format('verkauft_cent=%s, eingekauft_cent=%s, verbrauch_vk_cent=%s, abstand_cent=%s, '
                 'bruch_ek_cent=%s, bruch_vk_cent=%s, ungeklaert_ek_cent=%s, ungeklaert_vk_cent=%s, '
                 'unvollstaendig=%s, anzahl_nicht_bewertet=%s, anzahl_zeitversatz=%s',
                 s -> 'verkauft_cent', s -> 'eingekauft_cent', s -> 'verbrauch_vk_cent', s -> 'abstand_cent',
                 s -> 'bruch_ek_cent', s -> 'bruch_vk_cent', s -> 'ungeklaert_ek_cent',
                 s -> 'ungeklaert_vk_cent', s -> 'unvollstaendig', s -> 'anzahl_nicht_bewertet',
                 s -> 'anzahl_zeitversatz')
     from (select wert -> 'summen' as s from ergebnis where schluessel = 'bilanz') x),
  'verkauft_cent=7290, eingekauft_cent=2540, verbrauch_vk_cent=7700, abstand_cent=1200, '
  'bruch_ek_cent=128, bruch_vk_cent=500, ungeklaert_ek_cent=-210, ungeklaert_vk_cent=-500, '
  'unvollstaendig=true, anzahl_nicht_bewertet=8, anzahl_zeitversatz=1',
  'Summen ueber die bekannten Betraege; Abstand = Pils 7500 - 6300 - 200 + Zeitversatz 200 - 0 - 0; '
  'unvollstaendig, weil Ohne Preis einen VK braeuchte; nicht bewertet: Nicht in A, Nicht in B, Neu, '
  'Deaktiviert, Inaktiv mit Verkauf, Bruch ohne A, Rand, Bruch ohne B; Zeitversatz: eine Zeile');

insert into tap (zeile) select is(
  (select (wert -> 'summen' ->> 'abstand_cent')::integer from ergebnis where schluessel = 'bilanz'),
  (select sum((z ->> 'verbrauch_vk_cent')::integer - (z ->> 'verkauft_cent')::integer
              - (z ->> 'bruch_vk_cent')::integer)::integer
     from zeile where schluessel = 'bilanz'
      and z ->> 'verbrauch_vk_cent' is not null and z ->> 'bruch_vk_cent' is not null),
  'abstand_cent = Summe (Verbrauch zum VK - verkauft - Bruch zum VK) ueber die Zeilen mit bekanntem Verbrauch');

insert into tap (zeile) select is(
  (select format('%s/%s', pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a1'),
                 (z ->> 'verbrauch_vk_cent')::integer - (z ->> 'verkauft_cent')::integer
                 - (z ->> 'bruch_vk_cent')::integer)
     from zeile where schluessel = 'bilanz' and artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  pg_temp.euro('bilanz', '22222222-2222-4222-8222-0000000001a1') || '/1000',
  'Pils: Abstand 7500 - 6300 - 2 x 100 = 1000, der Bruch steckt nicht mehr darin');

insert into tap (zeile) select is(
  (select format('%s/%s/%s', wert -> 'summen' -> 'unvollstaendig',
                 z -> 'ungeklaert_ek_cent', z -> 'vk_cent')
     from ergebnis, zeile
    where ergebnis.schluessel = 'zwischen' and zeile.schluessel = 'zwischen'
      and zeile.artikel_id = '22222222-2222-4222-8222-0000000001a1'),
  'false/-34/100',
  'A1 -> I1: kein benoetigter Preis fehlt (Getraenke ohne Preis haben dort Menge 0 oder kein Ist; '
  'Bruch ohne B hat keinen EK, weil I1 es nicht zaehlt, und das ist kein fehlender Preis), '
  'also nicht unvollstaendig');

insert into tap (zeile) select is(
  (select format('%s/%s/%s', z -> 'bruch', z -> 'bruch_ek_cent', z -> 'bruch_vk_cent')
     from zeile where schluessel = 'zwischen' and artikel_id = '22222222-2222-4222-8222-0000000001ac'),
  '1/null/100',
  'A1 -> I1, Bruch ohne B: Bruch zum normalen Preis bewertet, zum EK leer, weil nicht gezaehlt');

-- dev-Getraenke haben bei A1 keinen Bestand und im Fenster keine Bewegung;
-- sie zaehlen nicht. Von den zzz-Getraenken zaehlt I1 nur Pils, und alle
-- uebrigen ausser Inaktiv (keine Zeile) haben Bestand oder Bewegung: Nicht
-- in A, Nicht in B, Neu, Deaktiviert, Zeitversatz, Inaktiv mit Verkauf, Ohne
-- Preis, Bruch ohne A, Rand, Bruch ohne B = 10.
insert into tap (zeile) select is(
  (select format('%s/%s', wert -> 'summen' -> 'anzahl_nicht_bewertet', wert -> 'summen' -> 'anzahl_zeitversatz')
     from ergebnis where schluessel = 'zwischen'),
  '10/0',
  'A1 -> I1: nicht bewertet sind die Getraenke mit Bestand oder Bewegung, die nicht in beiden gezaehlt wurden');

insert into tap (zeile) select is(
  (select format('%s/%s', b.wert, e.wert -> 'summen' -> 'unvollstaendig')
     from befund b, ergebnis e
    where b.schluessel = 'lauf_spaet' and e.schluessel = 'spaet'),
  'kein Fehler/true',
  'I1 -> B1: der Bruch von Rand hat keinen normalen Preis, also unvollstaendig (der fehlende EK '
  'allein machte es nicht)');

-- ---------------------------------------------------------------------------
-- Teil 2: Kasse im selben Zeitraum
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select string_agg(right(a ->> 'id', 2), ',' order by ord)
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'kasse' -> 'abrechnungen') with ordinality as e(a, ord)
    where schluessel = 'zwischen' and a ->> 'id' like 'dddddddd-%'),
  'a1,a2',
  'A1 -> I1: K3 ist die erste nach I1, hat aber keinen Bon vor I1 und fehlt deshalb');

insert into tap (zeile) select is(
  (select string_agg(format('%s:%s:%s', right(a ->> 'id', 2), a -> 'in_summe', a -> 'markierung'), ', '
                     order by ord)
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'kasse' -> 'abrechnungen') with ordinality as e(a, ord)
    where schluessel = 'bilanz' and a ->> 'id' like 'dddddddd-%'),
  'a1:true:"bons_vor_anfang", a2:true:null, a3:false:"ueber_ende"',
  'Kasse: K1 (beginnt vor A) mitgezaehlt und markiert, K2 ohne Markierung, K3 ueber tB hinaus '
  'gezeigt und nicht mitgezaehlt; K0 und K4 fehlen');

insert into tap (zeile) select is(
  (select format('%s/%s', wert -> 'kasse' -> 'summe_differenz_cent', wert -> 'kasse' -> 'anzahl')
     from ergebnis where schluessel = 'bilanz'),
  '100/2',
  'summe_differenz_cent = -100 (K1) + 200 (K2, korrigiert), ohne K3; anzahl = die Abrechnungen in der Summe');

insert into tap (zeile) select is(
  (select format('%s/%s/%s/%s', a -> 'soll_cent', a -> 'ist_cent', a -> 'differenz_cent', a ->> 'anlass_art')
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'kasse' -> 'abrechnungen') a
    where schluessel = 'bilanz' and a ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001a2'),
  '5000/5200/200/probelauf',
  'K2: der korrigierte Stand aus v_kassenabschluss_stand; Probelaeufe zaehlen mit');

insert into tap (zeile) select is(
  (select (a ->> 'abendtag')::date
     from ergebnis, pg_catalog.jsonb_array_elements(wert -> 'kasse' -> 'abrechnungen') a
    where schluessel = 'bilanz' and a ->> 'id' = 'dddddddd-dddd-4ddd-8ddd-0000000001a1'),
  (((pg_temp.z('tA1') + interval '73 hours') at time zone 'Europe/Berlin') - interval '6 hours')::date,
  'Abendtag wie in der Wochenuebersicht: juengster Bon des Zeitraums minus 6 h, Berliner Tag');

-- ---------------------------------------------------------------------------
-- Teil 2: Hinweise an den Raendern
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select format('%s/%s/%s/%s/%s', h -> 'verspaetete_bons_anfang', h -> 'verspaetete_bons_ende',
                 h -> 'nachgetragene_einkaeufe_anfang', h -> 'nachgetragene_einkaeufe_ende',
                 h -> 'unabgerechnete_bons')
     from (select wert -> 'hinweise' as h from ergebnis where schluessel = 'bilanz') x),
  '1/1/2/1/1',
  'je ein verspaeteter Bon an beiden Raendern; an tA zwei nachgetragene Einkaeufe (am Tag davor '
  'und am Tag von tA, nach tA gebucht: spiegelbildlich zum Ende), an tB einer (der am Tag nach '
  'tB zaehlt nicht); ein Bon in der Luecke zwischen zwei Abrechnungen');

insert into tap (zeile) select is(
  (select format('%s/%s/%s', wert -> 'kasse', wert -> 'hinweise', wert -> 'summen' -> 'unvollstaendig')
     from ergebnis where schluessel = 'davor'),
  'null/null/false',
  'keine Inventur davor: kein Fenster, also weder Kasse noch Hinweise; die leere Summe ist vollstaendig');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
