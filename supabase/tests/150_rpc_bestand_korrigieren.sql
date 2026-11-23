-- ---------------------------------------------------------------------------
-- public.bestand_korrigieren — die Bestandskorrektur aus einer Zaehlung (F-31).
--
-- DIE ZUSICHERUNGEN, WEGEN DENEN ES DIESE DATEI GIBT, sind die drei
-- Idempotenzfaelle weiter unten. Ein NAIVER Idempotenztest waere hier gruen,
-- auch wenn die Funktion kaputt ist: Er zaehlt zweimal denselben bereits
-- korrigierten Artikel, und der hat nach dem ersten Lauf eine Differenz von 0 —
-- der zweite Lauf buchte also auch ohne jeden Anker nichts.
--
-- Die Idempotenz haengt am KOPFSATZ und nicht am eindeutigen Index. Der
-- Unterschied ist der ganze Grund fuer public.bestandskorrektur:
-- bestand_bewegung_richtung verlangt fuer korrektur ein menge <> 0, eine
-- Differenz von 0 erzeugt also GAR KEINE ZEILE. Ein korrekt gezaehlter Artikel
-- hinterlaesst damit nichts, woran ein Wiederholungsversuch scheitern koennte.
--
--   FALL (a): Der erste Lauf bucht fuer diesen Artikel nichts, danach
--   verschwindet eine Flasche. Ohne Kopfsatz rechnete der zweite Lauf eine
--   Differenz von +1 aus und buchte sie — der Schwund waere stillschweigend
--   weggerechnet. Die tragende Zusicherung ist der BESTAND VON 39, nicht 40.
--
--   FALL (b): Die ganze erste Zaehlung stimmte. Es entsteht keine einzige
--   Bewegung, und trotzdem muss der zweite Lauf bereits_gebucht = true melden.
--   Hier traegt die MELDUNG, nicht die Zaehlung der Bewegungen: Die stuende
--   auch bei einer ankerlosen Fassung auf 0.
--
--   FALL (c): Zwischen den Laeufen wird einer der gezaehlten Artikel
--   GELOESCHT — erlaubt, weil er nie gebucht wurde. Der Anker muss auch dann
--   sprechen, also VOR jeder Datenpruefung stehen und nicht erst vor der
--   ersten Bewegung. Sonst antwortet die Wiederholung SK071, und der Verwalter
--   tippt dieselbe Zaehlung unter neuer Kennung ein zweites Mal ein.
--
-- JEDER RPC-AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG, auch die
-- Erfolgsfaelle. Ein nackter Aufruf, der irgendwann wirft, braeche die
-- Transaktion der ganzen Datei ab: keine einzige TAP-Zeile, alle Zusicherungen
-- auf einmal weg. Ausfuehrlich im Kopf von 100_rpc_kassieren.sql.
--
-- In den DO-Bloecken stehen LITERALE Kennungen und keine Nachschlaege in
-- `kennung`: Die temporaere Tabelle gehoert der Login-Rolle, und unter
-- `set local role authenticated` gaebe ein select darauf 42501 auf pg_temp —
-- ein Fehlschlag an etwas anderem als der geprueften Sache. Wo eine Schleife
-- Faelle abarbeitet, traegt die dafuer angelegte Tabelle ein ausdrueckliches
-- `grant select`.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Artikel  22222222-2222-4222-8222-0000000000..
--     71 Abweichung        Startbestand 40      76 Verschwunden   Startbestand 40
--     72 Gleich            Startbestand 10      77 Stimmig        Startbestand 12
--     73 Mehr              Startbestand  5      78 Ohne Zeile     Bestandszeile geloescht
--     74 Weniger           Startbestand  7      79 Doppelt        Startbestand  3
--     75 Leerer Kasten     Startbestand  5      7a Form           Startbestand  0
--     7b Vom Admin         Startbestand  2      7c Mit Differenz  Startbestand 20
--     7d Nie gebucht       Startbestand  0      ff existiert NICHT
--
--   Vorgang  66666666-6666-4666-8666-0000000000..
--     01 Fall (a)   02 Fall (b)   03 Abweichung   04 Mehrere   05 Leerer Kasten
--     06 Ohne Bestandszeile       07 Benutzer     08 Bernd     09 Unbekannt
--     0a Admin      0b Fall (c)   10/11/12 Kommentar kurz/lang/null
--     21..2f die Formfehler (siehe Tabelle formfall)
--     30..34 das Veto (SK061) und der Satz fuer die veraltete Zaehlliste
--
-- SEIT 23.11.2026 traegt jede Zeile `soll_erwartet`, den Bestand, den die
-- Maske beim Laden gezeigt hat (20261123120000_rpc_bestand_korrigieren_veto.sql).
-- In den Wiederholungsfaellen (Abweichung, Fall (a), Fall (c)) steht dort mit
-- Absicht der Stand des ERSTEN Laufs: Der Bestand hat sich seither bewegt, und
-- dass die Wiederholung trotzdem bereits_gebucht meldet und nicht SK061, belegt,
-- dass der Anker vor dem Veto steht.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000071'),
  ('abweichung',    '22222222-2222-4222-8222-000000000071'),
  ('gleich',        '22222222-2222-4222-8222-000000000072'),
  ('mehr',          '22222222-2222-4222-8222-000000000073'),
  ('weniger',       '22222222-2222-4222-8222-000000000074'),
  ('leerer_kasten', '22222222-2222-4222-8222-000000000075'),
  ('verschwunden',  '22222222-2222-4222-8222-000000000076'),
  ('stimmig',       '22222222-2222-4222-8222-000000000077'),
  ('ohne_zeile',    '22222222-2222-4222-8222-000000000078'),
  ('doppelt',       '22222222-2222-4222-8222-000000000079'),
  ('form',          '22222222-2222-4222-8222-00000000007a'),
  ('vom_admin',     '22222222-2222-4222-8222-00000000007b'),
  ('mit_differenz', '22222222-2222-4222-8222-00000000007c'),
  ('nie_gebucht',   '22222222-2222-4222-8222-00000000007d'),
  ('vorbereitung',  '55555555-5555-4555-8555-000000000071');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Getraenke');

insert into public.artikel (id, bezeichnung, kategorie_id)
select k.id, 'zzz-test-Korrektur ' || k.name, (select id from kennung where name = 'kategorie')
  from kennung k
 where k.name in ('abweichung', 'gleich', 'mehr', 'weniger', 'leerer_kasten',
                  'verschwunden', 'stimmig', 'ohne_zeile', 'doppelt', 'form',
                  'vom_admin', 'mit_differenz', 'nie_gebucht');

-- Die Startbestaende entstehen ueber EINEN vorbereitenden Zaehlvorgang und
-- nicht ueber die zu pruefende Funktion selbst: Sonst haenge jeder Fall am
-- Erfolg eines anderen, und ein einziger Fehler faerbte die ganze Datei rot,
-- ohne zu sagen wo. Der eindeutige Index (bestandskorrektur_id, artikel_id)
-- stoert nicht — jeder Artikel kommt hier genau einmal vor.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ((select id from kennung where name = 'vorbereitung'),
        (select id from profil where name = 'anna'),
        'zzz-test-Startbestaende fuer den Testaufbau');

insert into public.bestand_bewegung
  (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select k.id, m.menge, 'korrektur',
       (select id from kennung where name = 'vorbereitung'),
       (select id from profil where name = 'anna')
  from (values ('abweichung', 40), ('gleich', 10), ('mehr', 5), ('weniger', 7),
               ('leerer_kasten', 5), ('verschwunden', 40), ('stimmig', 12),
               ('doppelt', 3), ('vom_admin', 2), ('mit_differenz', 20)) as m(name, menge)
  join kennung k on k.name = m.name;

-- Ergebnisse und Fehlercodes wandern ueber temporaere Tabellen MIT Grant: Was
-- unter `set local role authenticated` entsteht, laesst sich sonst nicht nach
-- `tap` schreiben — tap gehoert der Login-Rolle.
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bestand_korrigieren',
  array['uuid', 'jsonb', 'text'],
  'public.bestand_korrigieren existiert mit der geplanten Signatur');

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bestand_korrigieren'),
  'sie ist security definer — sie schreibt in zwei Buchungstabellen, auf die authenticated kein Privileg hat');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bestand_korrigieren'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.bestand_korrigieren(uuid,jsonb,text)', 'EXECUTE'),
  'authenticated darf bestand_korrigieren aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.bestand_korrigieren(uuid,jsonb,text)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

-- Die verneinende, spaltengenaue Form (M2). Sie steht bewusst auch hier und
-- nicht nur in 070_bestand.sql und 120_bestandskorrektur.sql: Diese Datei ist
-- die erste, in der es ueberhaupt einen SCHREIBWEG auf die beiden Tabellen
-- gibt. Waere er nicht der einzige, verloere der Guard der Funktion jeden Wert.
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.bestand_bewegung', 'INSERT'),
  'authenticated darf bestand_bewegung NICHT schreiben — Bewegungen entstehen nur ueber die RPC');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.bestandskorrektur', 'INSERT'),
  'und den Kopfsatz ebenso wenig — sonst waere der Anker von aussen faelschbar');

-- ---------------------------------------------------------------------------
-- Was ein BENUTZER darf: nichts. Anna traegt im Seed die Rolle benutzer.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000007',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000071","menge":99,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Heimliche Zaehlung');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer ruft bestand_korrigieren und wird mit SK002 abgewiesen — die Rolle reicht nicht');

insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000007'), 0::bigint,
  'und es entsteht kein Kopfsatz — nachgezaehlt, nicht erschlossen');

-- ---------------------------------------------------------------------------
-- F-03 und die REIHENFOLGE des Guards: der gesperrte Verwalter
--
-- Bernd bekommt die Rolle verwalter UND bleibt deaktiviert. Beides ist noetig:
-- Die Rolle WAERE ausreichend, gesperrt ist er trotzdem —
-- private.aktuelle_rolle() liefert NULL. Damit steht SK002 gar nicht zur
-- Debatte, und die Zusicherung prueft genau das, was der Benutzerfall nicht
-- prueft:
--
--   Sie wird rot bei einer FAIL-OPEN-Fassung (`if not (rolle >= 'verwalter')`),
--   denn NULL >= 'verwalter' ist NULL, not NULL ist NULL, das if feuert nicht
--   und die Korrektur laeuft durch — 'kein Fehler' statt SK001.
--   Und sie wird ebenso rot bei der naheliegenden Reparatur davon, der
--   fail-closed-EINZEILERFORM `if (rolle >= 'verwalter') is not true`: Die
--   schliesst zwar richtig, wirft aber SK002 und damit den falschen Satz am
--   Tresen (Spezifikation 7.2).
--
--   Was sie NICHT unterscheidet: die Reihenfolge der beiden ausdruecklichen
--   Schritte untereinander. `NULL < 'verwalter'` faellt genauso zu wie
--   `NULL >= 'verwalter'`. Tragend ist ZWEI SCHRITTE STATT EINEM.
--
-- Die Befoerderung steht in DIESER Datei, weil jede pgTAP-Datei ihre eigene
-- Transaktion ist: Was 140_rpc_stammdaten.sql an Bernd geaendert hat, ist mit
-- deren rollback verschwunden. Ohne sie waere Bernd bloss ein zweiter
-- Benutzer, und SK001 gegen SK002 unterschiede nichts.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000008',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000071","menge":99,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Zaehlung des Gesperrten');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd', code);
end
$bernd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 — die NULL-Pruefung ist ein eigener Schritt (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000008'), 0::bigint,
  'und auch fuer ihn entsteht kein Kopfsatz');

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- ---------------------------------------------------------------------------
-- Eine echte Abweichung: Bestand 40, gezaehlt 42
--
-- Die Zusicherung auf `menge = 2` ist die wichtigste dieses Blocks: Gebucht
-- wird die DIFFERENZ, nicht die gezaehlte Menge. Eine Fassung, die 42 buchte,
-- setzte den Bestand auf 82 — beide Zusicherungen faengen das, und beide
-- pruefen die Logik selbst und keinen Mechanismus daneben.
-- ---------------------------------------------------------------------------

do $abweichung$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('abweichung', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000003',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000071","menge":42,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Zaehlung am Montag'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('abweichung', code);
end
$abweichung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'abweichung'), 'ok',
  'die Verwalterin korrigiert einen Bestand');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'abweichung'), 1,
  'die Antwort meldet gebucht = 1');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'abweichung'), false,
  'und bereits_gebucht = false — es ist der erste Lauf dieses Vorgangs');

insert into tap (zeile) select is(
  (select (wert ->> 'vorgang_id')::uuid from ergebnis where schluessel = 'abweichung'),
  '66666666-6666-4666-8666-000000000003'::uuid,
  'sie nennt die Vorgangskennung, mit der sie gerufen wurde');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000071'), 42,
  'der Bestand steht danach auf dem GEZAEHLTEN Wert');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000003'), 1::bigint,
  'genau eine Bewegung haengt am Vorgang');

insert into tap (zeile) select is(
  (select bb.menge from public.bestand_bewegung bb
    where bb.bestandskorrektur_id = '66666666-6666-4666-8666-000000000003'), 2,
  'und sie traegt die DIFFERENZ 2, nicht die gezaehlten 42');

insert into tap (zeile) select is(
  (select bb.typ::text from public.bestand_bewegung bb
    where bb.bestandskorrektur_id = '66666666-6666-4666-8666-000000000003'), 'korrektur',
  'sie ist vom Typ korrektur');

insert into tap (zeile) select is(
  (select bb.nutzer_id from public.bestand_bewegung bb
    where bb.bestandskorrektur_id = '66666666-6666-4666-8666-000000000003'),
  (select id from profil where name = 'anna'),
  'und traegt das Profil der AUFRUFERIN — der Client kann es nicht nennen');

insert into tap (zeile) select is(
  (select bk.kommentar from public.bestandskorrektur bk
    where bk.id = '66666666-6666-4666-8666-000000000003'),
  'zzz-test-Zaehlung am Montag',
  'der Kopfsatz traegt den uebergebenen Kommentar — er gilt fuer alle Zeilen des Vorgangs');

insert into tap (zeile) select is(
  (select bk.nutzer_id from public.bestandskorrektur bk
    where bk.id = '66666666-6666-4666-8666-000000000003'),
  (select id from profil where name = 'anna'),
  'und ebenfalls das Profil der Aufruferin');

-- ---------------------------------------------------------------------------
-- Der Wiederholungsfall bei einem Vorgang, der GEBUCHT hat — die Rueckfallebene
--
-- Derselbe Vorgang ein zweites Mal, aber mit einer ANDEREN Menge: 45 statt 42.
-- Das ist Absicht. Bei identischer Nutzlast waere die Differenz nach dem ersten
-- Lauf 0, eine Fassung ohne die Rueckkehr bei row_count = 0 buchte also gar
-- nichts und bliebe hier gruen — genau die naive Probe, vor der der Auftrag
-- warnt.
--
-- Mit 45 belegt der Block zwei Dinge auf einmal:
--
--   DER WIEDERHOLUNGSFALL WIRD NICHT ERNEUT GEPRUEFT (Spezifikation 7.3): Der
--   erste Lauf ist massgeblich, auch wenn ein spaeterer Aufruf etwas anderes
--   mitschickt. Der Bestand bleibt bei 42 und nicht bei 45.
--
--   UND DIE RUECKFALLEBENE GREIFT: Eine Fassung ohne die fruehe Rueckkehr
--   rechnete 45 - 42 = +3 und liefe in den eindeutigen Index
--   bestand_bewegung_je_korrektur_und_artikel — 23505 statt ok. Sie stirbt hier
--   also am INDEX und nicht an der Logik (M6). Genau deshalb gibt es die Faelle
--   (a) und (b) weiter unten: Dort ist gar keine Bewegung da, an der ein Index
--   den zweiten Lauf aufhalten koennte. Der Index ist die Rueckfallebene, nicht
--   der Mechanismus.
--
-- Die Bestandszusicherung ganz unten faengt den Mutanten uebrigens NICHT: Sein
-- 23505 rollt die Untertransaktion des DO-Blocks zurueck, danach stehen wieder
-- 42 da. Rot wird der sqlstate-Vergleich, nicht die Zaehlung.
-- ---------------------------------------------------------------------------

do $wiederholung$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('wiederholung', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000003',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000071","menge":45,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Zaehlung am Montag'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('wiederholung', code);
end
$wiederholung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'wiederholung'), 'ok',
  'derselbe Vorgang ein zweites Mal wirft NICHT — der Client hat nur zwei Zustaende (N-04)');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'wiederholung'), true,
  'er meldet bereits_gebucht = true');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'wiederholung'), 0,
  'und gebucht = 0');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000071'), 42,
  'der Bestand bleibt bei 42 — die abweichende zweite Zaehlung wird gar nicht mehr angesehen (7.3)');

-- ---------------------------------------------------------------------------
-- Mehrere Artikel in einem Vorgang: nur die abweichenden werden gebucht
--
-- Die Positionen stehen ABSICHTLICH unsortiert in der Nutzlast (74, 72, 73).
-- Die Funktion sortiert sie nach artikel_id, bevor sie bucht — die
-- Sperrreihenfolge haengt daran. Belegen laesst sich das in einer einzigen
-- Sitzung nicht (dazu braeuchte es zwei gleichzeitige Transaktionen); die
-- unsortierte Nutzlast stellt wenigstens sicher, dass der Pfad ueberhaupt
-- durchlaufen wird.
-- ---------------------------------------------------------------------------

do $mehrere$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('mehrere', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000004',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000074","menge":4,"soll_erwartet":7},
        {"artikel_id":"22222222-2222-4222-8222-000000000072","menge":10,"soll_erwartet":10},
        {"artikel_id":"22222222-2222-4222-8222-000000000073","menge":8,"soll_erwartet":5}]'::jsonb,
      'zzz-test-Zaehlung des ganzen Regals'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('mehrere', code);
end
$mehrere$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'mehrere'), 'ok',
  'eine Zaehlung ueber drei Artikel geht durch');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'mehrere'), 2,
  'sie meldet gebucht = 2 — der dritte Artikel stimmte');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000004'), 2::bigint,
  'und es stehen zwei Bewegungen da, nicht drei');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000004'
      and artikel_id = '22222222-2222-4222-8222-000000000072'), 0::bigint,
  'der stimmige Artikel bekommt KEINE Bewegung — eine Buchung ueber nichts gibt es nicht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000072'), 10,
  'sein Bestand bleibt bei 10');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000073'), 8,
  'der zu niedrig gebuchte Artikel steht jetzt auf 8');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000074'), 4,
  'und der zu hoch gebuchte auf 4 — Korrekturen gehen in beide Richtungen');

-- ---------------------------------------------------------------------------
-- Die gezaehlte Menge 0 ist ZULAESSIG: der leere Kasten
--
-- Sie ist der einzige Wert, bei dem die Musterpruefung `^[0-9]{1,6}$` und die
-- fachliche Regel auseinanderlaufen koennten. Wer sie versehentlich auf
-- `^[1-9][0-9]{0,5}$` verschaerft, kann einen leergetrunkenen Kasten nicht mehr
-- zaehlen — der haeufigste Fall der ganzen Maske.
-- ---------------------------------------------------------------------------

do $leerer_kasten$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('leerer_kasten', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000005',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000075","menge":0,"soll_erwartet":5}]'::jsonb,
      'zzz-test-Kasten war leer'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('leerer_kasten', code);
end
$leerer_kasten$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'leerer_kasten'), 'ok',
  'die gezaehlte Menge 0 wird angenommen — der leere Kasten ist eine Zaehlung');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'leerer_kasten'), 1,
  'sie bucht');

insert into tap (zeile) select is(
  (select bb.menge from public.bestand_bewegung bb
    where bb.bestandskorrektur_id = '66666666-6666-4666-8666-000000000005'), -5,
  'und zwar -5 bei einem Bestand von 5');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000075'), 0,
  'der Bestand steht danach auf 0');

-- ---------------------------------------------------------------------------
-- FALL (a) — DIE TRAGENDE ZUSICHERUNG DIESER DATEI
--
-- Bestand 40, gezaehlt 40: Der erste Lauf bucht fuer diesen Artikel NICHTS.
-- Zwischen Zeitueberschreitung und Wiederholung verschwindet eine Flasche
-- (Schwund — er braucht keinen Beleg, nur eine Begruendung, und macht damit
-- exakt denselben Punkt wie ein Verkauf, ohne dessen Bonaufbau).
--
-- Der zweite Lauf mit DERSELBEN Vorgangskennung muss abbrechen, BEVOR eine
-- Bewegung entsteht. Ohne den Kopfsatz rechnete er 40 - 39 = +1 aus und buchte
-- es — der Schwund waere weggerechnet, und kein Index koennte ihn aufhalten,
-- denn zu diesem Vorgang steht fuer diesen Artikel noch keine Zeile.
-- ---------------------------------------------------------------------------

do $fall_a_erst$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_a_erst', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000001',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000076","menge":40,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Zaehlung mit Zeitueberschreitung'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_a_erst', code);
end
$fall_a_erst$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_a_erst'), 'ok',
  'Fall (a), erster Lauf: die stimmige Zaehlung geht durch');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_a_erst'), 0,
  'sie bucht nichts — die Differenz ist 0');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'fall_a_erst'), false,
  'und meldet bereits_gebucht = false');

-- DER ANKER STEHT TROTZDEM DA. Das ist die Zusicherung, die den Mutanten
-- "Kopfsatz nur schreiben, wenn auch gebucht wurde" allein toetet — ohne
-- zweiten Lauf und ohne Umweg ueber eine Bewegung, die es gar nicht gibt.
insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000001'), 1::bigint,
  'der Kopfsatz existiert, obwohl KEINE einzige Bewegung entstanden ist');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000001'), 0::bigint,
  'und es haengt nichts an ihm — genau der Zustand, an dem ein Index nichts ausrichten kann');

-- Zwischen Zeitueberschreitung und Wiederholung verschwindet eine Flasche.
insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
values ((select id from kennung where name = 'verschwunden'), -1, 'schwund',
        (select id from profil where name = 'anna'),
        'zzz-test-Flasche verschwunden, waehrend die Antwort ausblieb');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000076'), 39,
  'der Bestand steht dadurch auf 39');

do $fall_a_zweit$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_a_zweit', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000001',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000076","menge":40,"soll_erwartet":40}]'::jsonb,
      'zzz-test-Zaehlung mit Zeitueberschreitung'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_a_zweit', code);
end
$fall_a_zweit$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_a_zweit'), 'ok',
  'Fall (a), zweiter Lauf: die Wiederholung wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'fall_a_zweit'), true,
  'sie meldet bereits_gebucht = true, obwohl der erste Lauf nichts gebucht hatte');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_a_zweit'), 0,
  'und gebucht = 0');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000076'), 39,
  'DER BESTAND STEHT AUF 39 UND NICHT AUF 40 — ohne den Kopfsatz waere der Schwund weggerechnet');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000001'), 0::bigint,
  'zum Vorgang haengt weiterhin keine einzige Bewegung');

-- ---------------------------------------------------------------------------
-- FALL (b) — dieselbe Konstruktion ohne jede Abweichung
--
-- Hier aendert sich zwischen den Laeufen gar nichts. Die Zaehlung der
-- Bewegungen kann deshalb NICHTS unterscheiden: Sie stuende auch bei einer
-- ankerlosen Fassung auf 0. Was hier traegt, ist allein die MELDUNG
-- bereits_gebucht = true — sie ist ohne Kopfsatz nicht herstellbar.
-- ---------------------------------------------------------------------------

do $fall_b_erst$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_b_erst', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000002',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000077","menge":12,"soll_erwartet":12}]'::jsonb,
      'zzz-test-Alles stimmte'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_b_erst', code);
end
$fall_b_erst$;

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_b_erst'), 0,
  'Fall (b), erster Lauf: die vollstaendig stimmige Zaehlung bucht nichts');

insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000002'), 1::bigint,
  'und legt trotzdem ihren Kopfsatz an');

do $fall_b_zweit$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_b_zweit', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000002',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000077","menge":12,"soll_erwartet":12}]'::jsonb,
      'zzz-test-Alles stimmte'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_b_zweit', code);
end
$fall_b_zweit$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_b_zweit'), 'ok',
  'Fall (b), zweiter Lauf: die Wiederholung wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'fall_b_zweit'), true,
  'sie meldet bereits_gebucht = true — DIE Zusicherung, die ohne Kopfsatz nicht gruen werden kann');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_b_zweit'), 0,
  'und gebucht = 0');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000077'), 12,
  'der Bestand bleibt unveraendert bei 12');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000002'), 0::bigint,
  'und es entstand zu keinem Zeitpunkt eine Bewegung');

-- ---------------------------------------------------------------------------
-- FALL (c) — DIE WIEDERHOLUNG EINER ZAEHLUNG, AUS DER EIN ARTIKEL VERSCHWAND
--
-- Der Anker muss vor JEDER DATENPRUEFUNG sprechen und nicht erst vor der
-- ersten Bewegung. Der Fall dazu ist kein Sonderfall, sondern der Alltag der
-- Zaehlmaske:
--
--   Die Zaehlung nennt zwei Artikel. Der eine hat eine Differenz und wird
--   gebucht; der andere ist nie gebucht worden, steht auf 0 und wird zwischen
--   den beiden Laeufen GELOESCHT — was erlaubt ist, denn er traegt keine
--   Buchung (F-34). Steht die Existenzpruefung vor dem Anker, antwortet der
--   zweite Lauf SK071 statt bereits_gebucht. Der Verwalter laedt daraufhin
--   neu, tippt dieselbe Zaehlung unter NEUER Kennung ein und bucht die
--   Differenzen ein zweites Mal — genau die Gefahr, gegen die es den Anker
--   gibt.
--
-- DIE TRAGENDE ZUSICHERUNG IST DIE MELDUNG DES ZWEITEN LAUFS. Die Zaehlung
-- der Bewegungen allein unterschiede nichts: Der erste Lauf hat fuer den
-- gebuchten Artikel bereits ausgeglichen, ein zweiter Lauf rechnete auch ohne
-- Anker eine Differenz von 0 — er scheiterte vorher an SK071.
--
-- Die Loeschung laeuft ueber public.artikel_loeschen und nicht ueber ein
-- rohes delete: Sie ist der Weg, den die Oberflaeche wirklich nimmt, und ihr
-- Erfolg ist zugleich die Vorbedingung dieses Falls — ohne ihn belegte die
-- Meldung unten nichts.
-- ---------------------------------------------------------------------------

do $fall_c_erst$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_c_erst', public.bestand_korrigieren(
      '66666666-6666-4666-8666-00000000000b',
      '[{"artikel_id":"22222222-2222-4222-8222-00000000007c","menge":25,"soll_erwartet":20},
        {"artikel_id":"22222222-2222-4222-8222-00000000007d","menge":0,"soll_erwartet":0}]'::jsonb,
      'zzz-test-Zaehlung mit einem nie gebuchten Artikel'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_c_erst', code);
end
$fall_c_erst$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_c_erst'), 'ok',
  'Fall (c), erster Lauf: die Zaehlung ueber zwei Artikel geht durch');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_c_erst'), 1,
  'sie bucht genau eine Differenz — der leere Kasten mit 0 auf 0 ergibt keine');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-00000000007c'), 25,
  'der Bestand des gebuchten Artikels steht auf dem gezaehlten Wert');

-- Die Vorbedingung des Falls, ausdruecklich gemessen: Der zweite Artikel traegt
-- KEINE Bewegung — nur deshalb laesst er sich ueberhaupt loeschen.
insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where artikel_id = '22222222-2222-4222-8222-00000000007d'), 0::bigint,
  'der nie gebuchte Artikel traegt auch nach dem ersten Lauf keine Bewegung');

do $fall_c_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-00000000007d');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_c_loeschen', code);
end
$fall_c_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_c_loeschen'), 'ok',
  'die Verwalterin loescht den nie gebuchten Artikel zwischen den beiden Laeufen');

insert into tap (zeile) select is(
  (select count(*) from public.artikel
    where id = '22222222-2222-4222-8222-00000000007d'), 0::bigint,
  'er ist danach wirklich weg — die Vorbedingung des zweiten Laufs steht');

do $fall_c_zweit$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('fall_c_zweit', public.bestand_korrigieren(
      '66666666-6666-4666-8666-00000000000b',
      '[{"artikel_id":"22222222-2222-4222-8222-00000000007c","menge":25,"soll_erwartet":20},
        {"artikel_id":"22222222-2222-4222-8222-00000000007d","menge":0,"soll_erwartet":0}]'::jsonb,
      'zzz-test-Zaehlung mit einem nie gebuchten Artikel'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('fall_c_zweit', code);
end
$fall_c_zweit$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'fall_c_zweit'), 'ok',
  'Fall (c), zweiter Lauf: die Wiederholung wirft NICHT — sie antwortet, bevor ein Artikel geprueft wird');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'fall_c_zweit'), true,
  'sie meldet bereits_gebucht = true — DIE Zusicherung, die vor der Umstellung SK071 lieferte');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'fall_c_zweit'), 0,
  'und gebucht = 0');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-00000000007c'), 25,
  'der Bestand des gebuchten Artikels bleibt unveraendert bei 25');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-00000000000b'), 1::bigint,
  'und am Vorgang haengt weiterhin genau die eine Bewegung des ersten Laufs');

-- ---------------------------------------------------------------------------
-- SPERRE UND REIHENFOLGE — als STRUKTUR zugesichert (M4)
--
-- Nebenlaeufigkeit ist in einer db query-Sitzung NICHT NACHSTELLBAR: Es gibt
-- genau eine Verbindung, und eine zweite Transaktion, die im selben Augenblick
-- kassiert oder loescht, laesst sich von hier aus nicht oeffnen. Zwei
-- Behauptungen des Migrationskommentars blieben damit unbelegt — je Zeile
-- zuerst for key share auf der Artikelzeile und danach erst for update auf
-- artikel_bestand, und der Anker vor jeder Datenpruefung. Die drei
-- Zusicherungen unten belegen sie am RUMPF der Funktion.
--
-- Was sie NICHT belegen: dass die Sperren im Ernstfall greifen. Dass for key
-- share genau der Modus ist, den ein Fremdschluessel-Insert nimmt, und dass
-- ausschliesslich for update mit ihm in Konflikt steht, folgt aus der Semantik
-- von Postgres und nicht aus einer Messung.
--
-- Gemessen wird auf dem Rumpf OHNE --Kommentare: Der Kommentar der Migration
-- nennt "for key share", "for update" und "SK071" selbst; ungefiltert belegte
-- die Zusicherung den Kommentar statt der Reihenfolge.
-- ---------------------------------------------------------------------------

create temporary table rumpf (name text primary key, def text);

insert into rumpf
select p.proname, regexp_replace(pg_get_functiondef(p.oid), '--.*', '', 'gn')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'bestand_korrigieren';

insert into tap (zeile) select ok(
  (select def from rumpf where name = 'bestand_korrigieren')
    ~ 'from public\.artikel a\s+where a\.id = v_pos\.artikel_id\s+for key share',
  'bestand_korrigieren nimmt je Zeile for key share auf der Artikelzeile');

insert into tap (zeile) select ok(
  (select strpos(def, 'for key share') from rumpf where name = 'bestand_korrigieren') > 0
  and (select strpos(def, 'for update') from rumpf where name = 'bestand_korrigieren') > 0
  and (select strpos(def, 'for key share') from rumpf where name = 'bestand_korrigieren')
    < (select strpos(def, 'for update') from rumpf where name = 'bestand_korrigieren'),
  'und zwar VOR dem for update auf artikel_bestand — Artikel, dann Bestandszeile, dieselbe Folge wie in kassieren und artikel_loeschen');

insert into tap (zeile) select ok(
  (select strpos(def, 'insert into public.bestandskorrektur') from rumpf where name = 'bestand_korrigieren') > 0
  and (select strpos(def, 'SK071') from rumpf where name = 'bestand_korrigieren') > 0
  and (select strpos(def, 'insert into public.bestandskorrektur') from rumpf where name = 'bestand_korrigieren')
    < (select strpos(def, 'SK071') from rumpf where name = 'bestand_korrigieren'),
  'der Anker steht vor der SK071-Meldung — die Wiederholung antwortet, bevor ein Artikel geprueft wird');

-- ---------------------------------------------------------------------------
-- Der Zweig `if not found then v_bestand := 0`
--
-- Der Kopfkommentar der Migration nennt ihn "die Vorsorge fuer den Fall, dass
-- jemand die Bestandszeile von Hand entfernt hat". Ohne Zusicherung waere das
-- eine Behauptung ueber Code (M4). Erreichbar ist er billig: die Zeile
-- innerhalb der Transaktion loeschen und dann zaehlen. artikel_bestand traegt
-- als einzige Tabelle KEINEN Unveraenderlichkeitstrigger — ein Zaehler, der
-- sich nicht aendern darf, waere keiner.
--
-- Ohne den Zweig bliebe v_bestand nach dem erfolglosen `select into` auf NULL,
-- `7 <> NULL` ergaebe NULL, das if feuerte nicht: gebucht = 0 und gar keine
-- Bestandszeile. Beide Zusicherungen unterscheiden das.
-- ---------------------------------------------------------------------------

delete from public.artikel_bestand
 where artikel_id = '22222222-2222-4222-8222-000000000078';

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000078'), 0::bigint,
  'die Bestandszeile ist von Hand entfernt — der Ausgangszustand des Zweigs');

do $ohne_zeile$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('ohne_zeile', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000006',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000078","menge":7,"soll_erwartet":0}]'::jsonb,
      'zzz-test-Zaehlung ohne Bestandszeile'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_zeile', code);
end
$ohne_zeile$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_zeile'), 'ok',
  'ein Artikel ohne Bestandszeile laesst sich trotzdem zaehlen');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'ohne_zeile'), 1,
  'die fehlende Zeile gilt als Bestand 0, die Differenz ist also 7 und wird gebucht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000078'), 7,
  'und der Trigger legt die Zeile mit dem gezaehlten Wert neu an');

-- ---------------------------------------------------------------------------
-- Was eine unbrauchbare Zaehlung ist: SK070
--
-- Alle Faelle laufen ueber EINE Schleife, damit jeder seinen eigenen Satz
-- behaelt, ohne dass zwoelf fast gleiche DO-Bloecke entstehen. Die Tabelle
-- traegt ein ausdrueckliches `grant select`, sonst scheiterte die Schleife
-- unter `set local role authenticated` an 42501 auf pg_temp.
--
-- WARUM `kein_feld` (p_zaehlungen is null) DER GEFAEHRLICHSTE FALL IST: Ohne
-- diesen Zweig ergaeben saemtliche folgenden Pruefungen auf einem NULL-jsonb
-- wieder NULL, kein einziges `if` feuerte, der Kopfsatz entstuende, die
-- Schleife liefe ueber nichts — und der Aufruf meldete Erfolg mit gebucht = 0
-- und einem verwaisten Anker. Der zaehlt danach als "schon gebucht" und
-- BLOCKIERT jede echte Wiederholung desselben Vorgangs.
--
-- WARUM `zu_viele` SK070 UND NICHT SK071 ERGEBEN MUSS: Die 501 Kennungen
-- gehoeren zu keinem Artikel. Faellt die Laengenschranke weg, spricht als
-- naechstes die Artikelpruefung und liefert SK071. Der sqlstate-Vergleich
-- haelt genau diesen Unterschied fest — die Reihenfolge der Pruefungen sichert
-- die Zusicherung mit ab.
--
-- WARUM `doppelt` derselbe Code und nicht der eindeutige Index ist: Beide
-- Zeilen nennen dieselbe Menge wie der Bestand. Faellt die Pruefung weg, sind
-- beide Differenzen 0, es entsteht keine einzige Bewegung, und der Index kommt
-- nie zum Zug — der Aufruf meldete still Erfolg. Nur der Vergleich auf SK070
-- faengt das.
--
-- WARUM ES `doppelt_schreibweise` ZUSAETZLICH BRAUCHT (Ruling R12): Der Fall
-- darueber schickt zweimal DIESELBE kleingeschriebene Kennung — den faengt
-- schon ein Vergleich auf dem Rohtext. Die Musterpruefung ist aber
-- FALLUNABHAENGIG (!~*), also passieren …-0000007a und …-0000007A beide, und
-- als Text sind das zwei verschiedene Werte. Ein count(distinct) auf dem
-- Rohtext zaehlte 2 bei Laenge 2 und liesse die kaputte Liste durch; erst der
-- Vergleich auf dem GECASTETEN Wert faengt sie. Gemessen: roh 2, gecastet 1.
-- Ohne diese Zeile waere der Unterschied zwischen beiden Fassungen in der
-- ganzen Suite unsichtbar.
--
-- WARUM `element_kein_objekt_gemischt` NEBEN `element_kein_objekt` STEHT: Das
-- eine ist ein Feld, das NUR aus einem Nichtobjekt besteht, das andere eine
-- gueltige Zeile MIT einem Nichtobjekt daneben — die Form, in der ein kaputter
-- Client sie wirklich schickt. Beide belegen den Teilausdruck
-- `jsonb_typeof(e) <> 'object'` allerdings NICHT: `->>` liefert auf jedem
-- Nichtobjekt NULL statt eines Fehlers (gegen dev gemessen: Zahl, Feld,
-- Zeichenkette, JSON-null — alle vier), damit greift immer schon
-- `e ->> 'artikel_id' is null`. Der Teilausdruck ist semantisch UEBERFLUESSIG
-- und bleibt trotzdem stehen, weil er die Absicht festhaelt und nicht von der
-- Nachsicht eines Operators abhaengt.
--
-- DIESELBE LAGE, ANDERS GELOEST, in artikel_loeschen: Dort stand fuer
-- `p_artikel_id is null` bis Migration 20260904070000 ein eigener Ast; seither
-- faellt NULL implizit in den not-found-Zweig des sperrenden select, weil
-- a.id = NULL nie wahr ist. Beide Wege enden in SK071, und beide sind eigens
-- zugesichert (140_rpc_stammdaten.sql).
-- ---------------------------------------------------------------------------

create temporary table formfall (nr integer primary key, schluessel text,
                                 vorgang uuid, zaehlungen jsonb, satz text);
grant select on formfall to authenticated;

insert into formfall values
  (1, 'ohne_kennung', null,
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":0}]'::jsonb,
   'ein Aufruf ohne Vorgangskennung meldet SK070 und nicht ein rohes 23502 — sie traegt die ganze Idempotenz'),
  (2, 'kein_feld', '66666666-6666-4666-8666-000000000021', null,
   'p_zaehlungen = NULL meldet SK070 — sonst entstuende ein verwaister Kopfsatz, der jede Wiederholung blockiert'),
  (3, 'objekt_statt_feld', '66666666-6666-4666-8666-000000000022',
   '{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":0}'::jsonb,
   'ein Objekt statt eines Feldes meldet SK070 — jsonb_array_length darauf braeche mit 22023 ab'),
  (4, 'leeres_feld', '66666666-6666-4666-8666-000000000023', '[]'::jsonb,
   'ein leeres Feld meldet SK070 — es wurde nichts gezaehlt'),
  (5, 'element_kein_objekt', '66666666-6666-4666-8666-000000000024', '[5]'::jsonb,
   'eine Zeile, die gar kein Objekt ist, meldet SK070'),
  (6, 'artikel_fehlt', '66666666-6666-4666-8666-000000000025', '[{"menge":4}]'::jsonb,
   'eine Zeile ohne artikel_id meldet SK070'),
  (7, 'keine_uuid', '66666666-6666-4666-8666-000000000026',
   '[{"artikel_id":"kein-uuid","menge":4}]'::jsonb,
   'eine artikel_id, die keine UUID ist, meldet SK070 — als MUSTER geprueft, nicht per Umwandlung'),
  (8, 'menge_fehlt', '66666666-6666-4666-8666-000000000027',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a"}]'::jsonb,
   'eine Zeile ohne menge meldet SK070'),
  (9, 'menge_wort', '66666666-6666-4666-8666-000000000028',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":"zwanzig"}]'::jsonb,
   'eine Menge als Wort meldet SK070 — kein ::integer trifft je auf zwanzig'),
  (10, 'menge_negativ', '66666666-6666-4666-8666-000000000029',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":-3}]'::jsonb,
   'eine negative Menge meldet SK070 — man zaehlt keine minus drei Flaschen'),
  (11, 'doppelt', '66666666-6666-4666-8666-00000000002a',
   '[{"artikel_id":"22222222-2222-4222-8222-000000000079","menge":3,"soll_erwartet":3},
     {"artikel_id":"22222222-2222-4222-8222-000000000079","menge":3,"soll_erwartet":3}]'::jsonb,
   'ein Artikel zweimal im selben Vorgang meldet SK070 — abgewiesen, nicht zusammengefasst'),
  (12, 'zu_viele', '66666666-6666-4666-8666-00000000002b',
   (select jsonb_agg(jsonb_build_object('artikel_id', gen_random_uuid(), 'menge', 1))
      from generate_series(1, 501)),
   'eine Zaehlung ueber 501 Artikel meldet SK070 und nicht SK071 — die Laengenschranke spricht vor der Artikelpruefung'),
  (13, 'doppelt_schreibweise', '66666666-6666-4666-8666-00000000002c',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":0},
     {"artikel_id":"22222222-2222-4222-8222-00000000007A","menge":4,"soll_erwartet":0}]'::jsonb,
   'derselbe Artikel in ZWEI SCHREIBWEISEN meldet ebenso SK070 — gezaehlt wird auf dem gecasteten Wert, nicht auf dem Rohtext'),
  (14, 'element_kein_objekt_gemischt', '66666666-6666-4666-8666-00000000002d',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":0}, 42]'::jsonb,
   'eine gueltige Zeile mit einem Nichtobjekt daneben meldet SK070 — eine halb brauchbare Liste ist unbrauchbar'),
  (15, 'erwartet_fehlt', '66666666-6666-4666-8666-00000000002e',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4}]'::jsonb,
   'eine Zeile ohne soll_erwartet meldet SK070 — so ruft ein Geraet mit altem Bundle, und optional hiesse: Veto abschaltbar'),
  (16, 'erwartet_wort', '66666666-6666-4666-8666-00000000002f',
   '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":"viele"}]'::jsonb,
   'ein soll_erwartet, das keine ganze Zahl ist, meldet ebenso SK070');

do $formfehler$
declare
  v_fall record;
  code   text;
begin
  set local role authenticated;
  for v_fall in select * from formfall order by nr loop
    begin
      perform public.bestand_korrigieren(v_fall.vorgang, v_fall.zaehlungen,
                                         'zzz-test-Unbrauchbare Zaehlung');
      code := 'kein Fehler';
    exception when others then
      code := sqlstate;
    end;
    insert into befund values (v_fall.schluessel, code);
  end loop;
  reset role;
end
$formfehler$;

do $formfehler_zusicherungen$
declare v_fall record;
begin
  for v_fall in select * from formfall order by nr loop
    insert into tap (zeile) select is(
      (select wert from befund where schluessel = v_fall.schluessel), 'SK070', v_fall.satz);
  end loop;
end
$formfehler_zusicherungen$;

-- ---------------------------------------------------------------------------
-- Ein unbekannter Artikel: SK071
--
-- Die Kennung ist FORMAL EINWANDFREI (sie erfuellt das UUID-Muster) und
-- gehoert nur zu keinem Artikel. Anders bekaeme sie SK070 aus der
-- Formpruefung und belegte ueber den SK071-Zweig gar nichts.
--
-- Faellt die Artikelpruefung weg, entstuende der Kopfsatz und die Bewegung
-- liefe in den Fremdschluessel auf artikel — 23503, englisch und roh. Der
-- sqlstate-Vergleich haelt den Unterschied fest.
-- ---------------------------------------------------------------------------

do $unbekannt$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000009',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000071","menge":42,"soll_erwartet":42},
        {"artikel_id":"22222222-2222-4222-8222-0000000000ff","menge":4,"soll_erwartet":0}]'::jsonb,
      'zzz-test-Zaehlung mit einem Geist');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('unbekannt', code);
end
$unbekannt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt'), 'SK071',
  'ein unbekannter Artikel wird mit SK071 abgewiesen — nicht als rohes 23503 aus dem Fremdschluessel');

-- Zusicherung 11: der gescheiterte Aufruf hinterlaesst nichts. Sie prueft NICHT
-- die Reihenfolge der Anweisungen im Rumpf (der exception-Zweig des DO-Blocks
-- rollt seine Untertransaktion ohnehin zurueck), sondern die Zusage, dass ein
-- abgewiesener Vorgang keinen halben Zustand hinterlaesst — in Produktion
-- getragen davon, dass PostgREST jeden RPC-Aufruf in eine Transaktion legt.
insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000009'), 0::bigint,
  'und hinterlaesst KEINEN Kopfsatz');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000009'), 0::bigint,
  'und keine Bewegung — auch nicht fuer den Artikel, der vor dem Geist in der Liste stand');

-- ---------------------------------------------------------------------------
-- Der Kommentar am Kopfsatz
--
-- Die Funktion reicht p_kommentar unveraendert durch; abgewiesen wird von der
-- Bedingung bestandskorrektur_kommentar_gefuellt. Sie ist die EINZIGE
-- check-Bedingung dieser Tabelle, 23514 kann also von nichts anderem kommen
-- (M5).
--
-- p_kommentar => null ergibt heute 23502 und damit einen rohen Postgres-Fehler,
-- waehrend jede andere unbrauchbare Eingabe einen deutschen Satz mit SK-Code
-- bekommt. Die Zusicherung haelt das Verhalten fest, WIE ES IST — damit es
-- feststeht statt zufaellig zu sein und eine spaetere Etappe es bewusst aendern
-- kann. Auch 23502 ist eindeutig zuzuordnen: id ist vorher geprueft, nutzer_id
-- kommt aus dem Profil des Aufrufers und ist nach dem Guard nie NULL,
-- erstellt_am hat eine Vorgabe.
-- ---------------------------------------------------------------------------

do $kommentar$
declare
  v_fall record;
  code   text;
begin
  set local role authenticated;
  for v_fall in
    select * from (values
      ('kommentar_kurz', '66666666-6666-4666-8666-000000000010'::uuid, 'ok'),
      ('kommentar_lang', '66666666-6666-4666-8666-000000000011'::uuid, repeat('x', 501)),
      ('kommentar_null', '66666666-6666-4666-8666-000000000012'::uuid, null::text)
    ) as t(schluessel, vorgang, kommentar)
  loop
    begin
      perform public.bestand_korrigieren(
        v_fall.vorgang,
        '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4,"soll_erwartet":0}]'::jsonb,
        v_fall.kommentar);
      code := 'kein Fehler';
    exception when others then
      code := sqlstate;
    end;
    insert into befund values (v_fall.schluessel, code);
  end loop;
  reset role;
end
$kommentar$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kommentar_kurz'), '23514',
  'ein Kommentar unter drei Zeichen wird von der Bedingung am Kopfsatz abgewiesen');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kommentar_lang'), '23514',
  'einer ueber fuenfhundert Zeichen ebenso — die RPC kuerzt ihn nicht still zurecht');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kommentar_null'), '23502',
  'ein fehlender Kommentar ergibt heute 23502 — festgehalten, wie es ist, nicht wie es sein sollte');

-- ---------------------------------------------------------------------------
-- DAS VETO (SK061) — die Nachlese zur Nutzerrueckmeldung vom 19.11.2026
--
-- Der Befund: Die Maske zeigt beim Laden einen Bestand, im Regal wird gezaehlt,
-- dazwischen oder danach wird verkauft. Bisher buchte die Funktion
-- `gezaehlt - laufender Bestand` und rechnete den Verkauf damit weg. Jetzt
-- schickt die Maske je Zeile den gezeigten Stand mit, und weicht der laufende
-- davon ab, faellt die ganze Buchung.
--
-- Die Bestaende an dieser Stelle der Datei: 71 = 42, 72 = 10, 73 = 8, 74 = 4,
-- 75 = 0. Der Schwund unten steht fuer einen Verkauf — er macht denselben Punkt
-- ohne Bonaufbau (wie in Fall (a)).
-- ---------------------------------------------------------------------------

-- DIE TRAGENDE ZUSICHERUNG: Maske bei 10 geladen, 10 gezaehlt, eine Flasche
-- geht weg. Ohne Veto stuende der Bestand danach wieder auf 10.
insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
values ('22222222-2222-4222-8222-000000000072', -1, 'schwund',
        (select id from profil where name = 'anna'),
        'zzz-test-Flasche ging weg, waehrend gezaehlt wurde');

do $veto_verkauf$
declare code text; satz text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000030',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000072","menge":10,"soll_erwartet":10}]'::jsonb,
      'zzz-test-Zaehlung waehrend des Ausschanks');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    satz := sqlerrm;
  end;
  reset role;
  insert into befund values ('veto_verkauf', code);
  insert into befund values ('veto_verkauf_satz', satz);
end
$veto_verkauf$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_verkauf'), 'SK061',
  'eine Zaehlung, die ein Verkauf ueberholt hat, wird mit SK061 abgewiesen');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000072'), 9,
  'DER BESTAND BLEIBT BEI 9 UND STEHT NICHT WIEDER AUF 10 — der Verkauf ist nicht weggerechnet');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_verkauf_satz'),
  'Bei zzz-test-Korrektur gleich hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.',
  'der Satz nennt den Artikel und sagt, was zu tun ist — wortgleich mit inventur_buchen');

insert into tap (zeile) select is(
  (select count(*) from public.bestandskorrektur
    where id = '66666666-6666-4666-8666-000000000030'), 0::bigint,
  'und es bleibt kein Kopfsatz stehen — die Kennung ist fuer den Neuversuch frei');

-- Das Veto ist ALLES ODER NICHTS: Eine richtige Zeile neben einer ueberholten
-- wird nicht gebucht. 74 stimmt (4), 73 ist ueberholt (gezeigt 5, laufend 8).
do $veto_teil$
declare code text; satz text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000031',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000074","menge":6,"soll_erwartet":4},
        {"artikel_id":"22222222-2222-4222-8222-000000000073","menge":9,"soll_erwartet":5}]'::jsonb,
      'zzz-test-Zaehlung mit einer ueberholten Zeile');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    satz := sqlerrm;
  end;
  reset role;
  insert into befund values ('veto_teil', code);
  insert into befund values ('veto_teil_satz', satz);
end
$veto_teil$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_teil'), 'SK061',
  'eine Zaehlung mit einer ueberholten Zeile faellt ganz');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000074'), 4,
  'auch die stimmige Zeile daneben ist NICHT gebucht — kein Teilbuchen');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where bestandskorrektur_id = '66666666-6666-4666-8666-000000000031'), 0::bigint,
  'am Vorgang haengt keine Bewegung');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_teil_satz'),
  'Bei zzz-test-Korrektur mehr hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.',
  'der Satz nennt nur den ueberholten Artikel, nicht den stimmigen');

-- Vier ueberholte Zeilen: drei Namen nach Bezeichnung, der vierte gezaehlt.
do $veto_viele$
declare code text; satz text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000032',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000074","menge":1,"soll_erwartet":99},
        {"artikel_id":"22222222-2222-4222-8222-000000000073","menge":1,"soll_erwartet":99},
        {"artikel_id":"22222222-2222-4222-8222-000000000072","menge":1,"soll_erwartet":99},
        {"artikel_id":"22222222-2222-4222-8222-000000000071","menge":1,"soll_erwartet":99}]'::jsonb,
      'zzz-test-Zaehlung aus einer alten Maske');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
    satz := sqlerrm;
  end;
  reset role;
  insert into befund values ('veto_viele', code);
  insert into befund values ('veto_viele_satz', satz);
end
$veto_viele$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_viele_satz'),
  'Bei zzz-test-Korrektur abweichung, zzz-test-Korrektur gleich und zzz-test-Korrektur mehr und einem weiteren Getränk hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.',
  'bei vier ueberholten Artikeln nennt der Satz drei nach Bezeichnung und zaehlt den vierten');

-- Ein NEGATIVER gefuehrter Bestand ist regulaer (F-35) und muss als
-- soll_erwartet durchgehen — sonst liesse sich ausgerechnet ein negativer
-- Bestand nicht geradeziehen. 75 steht auf 0, drei Flaschen Schwund: -3.
insert into public.bestand_bewegung (artikel_id, menge, typ, nutzer_id, kommentar)
values ('22222222-2222-4222-8222-000000000075', -3, 'schwund',
        (select id from profil where name = 'anna'),
        'zzz-test-Verkauft ohne gebuchte Lieferung');

do $veto_negativ$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('veto_negativ', public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000033',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000075","menge":6,"soll_erwartet":-3}]'::jsonb,
      'zzz-test-Negativen Bestand geradeziehen'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('veto_negativ', code);
end
$veto_negativ$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veto_negativ'), 'ok',
  'ein negativer gezeigter Bestand geht als soll_erwartet durch');

insert into tap (zeile) select is(
  (select bb.menge from public.bestand_bewegung bb
    where bb.bestandskorrektur_id = '66666666-6666-4666-8666-000000000033'), 9,
  'gebucht wird die Differenz zum gemessenen Bestand: 6 - (-3) = 9');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000075'), 6,
  'und der Bestand steht auf dem gezaehlten Wert');

-- Der Satz fuer ein Geraet mit altem Bundle (Fall erwartet_fehlt oben) — der
-- Code allein unterschiede ihn nicht von jeder anderen Formmeldung.
do $veraltet$
declare satz text;
begin
  set local role authenticated;
  begin
    perform public.bestand_korrigieren(
      '66666666-6666-4666-8666-000000000034',
      '[{"artikel_id":"22222222-2222-4222-8222-00000000007a","menge":4}]'::jsonb,
      'zzz-test-Zaehlung vom alten Bundle');
    satz := 'kein Fehler';
  exception when others then
    satz := sqlerrm;
  end;
  reset role;
  insert into befund values ('veraltet_satz', satz);
end
$veraltet$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'veraltet_satz'),
  'Die Zählliste ist veraltet. Bitte die Seite neu laden.',
  'ohne soll_erwartet sagt der Satz, was hilft: neu laden');

-- WORTGLEICH MIT inventur_buchen, am Rumpf beider Funktionen gemessen. Der
-- Satz ist in beiden abgeschrieben statt geteilt (Begruendung in der
-- Migration); wer einen aendert, wird hier rot.
insert into tap (zeile) select ok(
  (select bool_and(strpos(pg_get_functiondef(p.oid),
            ' hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.') > 0
           and strpos(pg_get_functiondef(p.oid),
            ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.') > 0
           and strpos(pg_get_functiondef(p.oid), ' und einem weiteren Getränk') > 0
           and strpos(pg_get_functiondef(p.oid), ' weiteren Getränken') > 0)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('bestand_korrigieren', 'inventur_buchen'))
  and (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('bestand_korrigieren', 'inventur_buchen')) = 2,
  'bestand_korrigieren und inventur_buchen tragen denselben Veto-Satz');

-- ---------------------------------------------------------------------------
-- Die Rolle ADMIN (M7) — warum ueberall >= und < steht und nicht Gleichheit
--
-- public.rolle ist aufsteigend nach Befugnis angelegt: benutzer < verwalter <
-- admin. Genau darauf beruht `v_rolle < 'verwalter'` im Guard, und ohne diesen
-- Abschnitt waere es UNBELEGT: Ein Guard mit `v_rolle <> 'verwalter'` bliebe in
-- jeder anderen Zusicherung dieser Datei gruen — und in Produktion bekaeme jede
-- Adminnutzerin SK002 beim Zaehlen, obwohl Abschnitt 3 es ihr erlaubt.
--
-- Der Abschnitt steht am DATEIENDE, weil er Annas Rolle hebt und keine
-- Zusicherung danach noch auf ihr aufbaut. Wer hier etwas einfuegt, muss die
-- Rolle ebenso zuruecksetzen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $admin$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('admin', public.bestand_korrigieren(
      '66666666-6666-4666-8666-00000000000a',
      '[{"artikel_id":"22222222-2222-4222-8222-00000000007b","menge":9,"soll_erwartet":2}]'::jsonb,
      'zzz-test-Zaehlung der Administratorin'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('admin', code);
end
$admin$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'admin'), 'ok',
  'eine Adminnutzerin darf korrigieren — der Guard vergleicht Rang, nicht Gleichheit (M7)');

insert into tap (zeile) select is(
  (select (wert ->> 'gebucht')::integer from ergebnis where schluessel = 'admin'), 1,
  'ihre Korrektur wird gebucht');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-00000000007b'), 9,
  'und der Bestand steht auf dem von ihr gezaehlten Wert');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
