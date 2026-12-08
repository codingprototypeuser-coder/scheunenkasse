-- ---------------------------------------------------------------------------
-- public.artikel_speichern und public.einkaufspreise — die ERSTE
-- rollengebundene RPC des Projekts.
--
-- Zwei Dinge werden hier zugesichert, und beide gibt es sonst nirgends:
--
--   DER ZWEISTUFIGE GUARD. Jeder bisherige >= 'verwalter'-Vergleich steht in
--   einem Policy-`using`, wo NULL fail-closed ist. Im plpgsql-Rumpf dreht sich
--   das um: `if not (rolle >= 'verwalter')` ergibt fuer NULL wieder NULL, das
--   if feuert nicht, und ein gesperrter Nutzer kommt durch. Die Zusicherung,
--   die das faengt, ist die zu BERND: Er hat die Rolle verwalter und ist
--   gesperrt — er muss SK001 bekommen und NICHT SK002. Eine fail-open-Fassung
--   liesse ihn ganz durch; die naheliegende Reparatur davon — die
--   fail-closed-EINZEILERFORM `if (rolle >= 'verwalter') is not true` — gaebe
--   ihm SK002 und damit den falschen Satz am Tresen (Spezifikation 7.2).
--
--   DIE GESPERRTE SPALTE. artikel.einkaufspreis_cent traegt kein Privileg,
--   fuer niemanden — Privilegien haengen an der Postgres-Rolle authenticated,
--   und das sind alle drei App-Rollen zugleich. Dass sich der Wert ueber die
--   RPC trotzdem setzen und lesen laesst, ist die Zusicherung, wegen der es
--   diese beiden Funktionen ueberhaupt gibt.
--
-- JEDER RPC-AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG, auch die
-- Erfolgsfaelle. Ein nackter Aufruf, der irgendwann wirft, braeche die
-- Transaktion der ganzen Datei ab: keine einzige TAP-Zeile, alle
-- Zusicherungen auf einmal weg. Die Begruendung steht ausfuehrlich im Kopf
-- von 100_rpc_kassieren.sql.
--
-- In den DO-Bloecken stehen LITERALE Kennungen und keine Nachschlaege in
-- `kennung`: Die temporaere Tabelle gehoert der Login-Rolle, und unter
-- `set local role authenticated` gaebe ein select darauf 42501 auf pg_temp —
-- ein Fehlschlag an etwas anderem als der geprueften Sache.
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
--
-- Aufgabe 5 haengt public.artikel_loeschen an dieselbe Datei an (eigener
-- Abschnitt am Ende, nach dem Admin-Fall von artikel_speichern/einkaufspreise)
-- und nicht an eine eigene Datei — dieselbe rollengebundene RPC-Form, derselbe
-- zweistufige Guard, dieselben zwei Testkonten.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000051'),
  ('unbekannt',     '11111111-1111-4111-8111-0000000000ff'),
  ('pils',          '22222222-2222-4222-8222-000000000051'),
  ('cola',          '22222222-2222-4222-8222-000000000052'),
  ('benutzer',      '22222222-2222-4222-8222-000000000053'),
  ('bernd',         '22222222-2222-4222-8222-000000000054'),
  ('ohne_kategorie','22222222-2222-4222-8222-000000000055'),
  ('ohne_liste',    '22222222-2222-4222-8222-000000000056'),
  ('vom_admin',     '22222222-2222-4222-8222-000000000057'),
  ('standardliste', '44444444-4444-4444-8444-000000000001');

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Bier');

-- zzz-test-Cola entsteht NICHT ueber die RPC, sondern direkt — und sein erster
-- Preisstand ausdruecklich ZURUECKDATIERT.
--
-- Der Grund ist der eindeutige Index (preisliste_id, artikel_id, gueltig_ab):
-- preisliste_position.gueltig_ab steht auf default now(), und now() ist die
-- TRANSAKTIONSZEIT. Eine pgTAP-Datei ist EINE Transaktion. Zwei Aufrufe von
-- artikel_speichern mit verschiedenen Preisen bekaemen darin dasselbe
-- gueltig_ab und kollidierten mit 23505.
--
-- Das ist KEIN Fehler der Funktion. In Produktion ist jeder Aufruf eine eigene
-- Transaktion; und innerhalb eines Augenblicks sind zwei verschiedene Preise
-- fuer denselben Artikel tatsaechlich nicht aufloesbar — der Index tut genau
-- seine Arbeit. Ein Wechsel auf clock_timestamp() naehme gueltig_ab seine
-- Bedeutung als Transaktionszeitpunkt, um einen Testaufbau zu retten. Der Test
-- datiert deshalb seinen Ausgangsstand zurueck, wie es 020_preislisten.sql und
-- 090_preisaufloesung.sql vormachen.
insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'cola'), 'zzz-test-Cola',
        (select id from kennung where name = 'kategorie'));

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'cola'), 300,
        now() - interval '1 day');

-- Ergebnisse und Fehlercodes wandern ueber temporaere Tabellen mit Grant: Was
-- unter `set local role authenticated` entsteht, laesst sich sonst nicht nach
-- `tap` schreiben — tap gehoert der Login-Rolle.
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

create temporary table einstand (artikel_id uuid primary key, einkaufspreis_cent integer);
grant insert, select on einstand to authenticated;

-- Zweite Tabelle fuer denselben Zweck unter der Rolle admin. Nicht dieselbe:
-- Der Admin-Lauf legt vorher einen Artikel an, die Zeilenzahl unterscheidet
-- sich also, und ein gemeinsamer Primaerschluessel liefe auf 23505.
create temporary table einstand_admin (artikel_id uuid primary key, einkaufspreis_cent integer);
grant insert, select on einstand_admin to authenticated;

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'artikel_speichern',
  array['uuid', 'text', 'uuid', 'boolean', 'text', 'integer', 'integer',
        'integer', 'integer', 'boolean', 'integer', 'integer', 'integer', 'integer'],
  'public.artikel_speichern existiert mit der geplanten Signatur — vierzehn Parameter (seit 3.78 p_glaeser_je_flasche, seit 3.79 p_pfand_flasche_cent und p_pfand_kasten_cent), p_bearbeitung an vierter Stelle');

insert into tap (zeile) select has_function('public', 'einkaufspreise',
  array[]::text[],
  'public.einkaufspreise existiert ohne Parameter');

-- GENAU EINE FUNKTION DIESES NAMENS — die Ueberladungsfalle.
--
-- 20260904090000 haengt artikel_speichern einen elften Parameter an. Ein
-- `create or replace` haette dafuer NICHT die vorhandene Funktion ersetzt,
-- sondern eine ZWEITE angelegt: Postgres unterscheidet Funktionen an ihrer
-- Parameterliste. PostgREST loest RPC-Aufrufe ueber die BENANNTEN Parameter
-- auf; weil beide Fassungen lauter Vorgabewerte tragen, passten dann beide
-- auf denselben Aufruf, und die Antwort waere 300 Multiple Choices — die
-- Pflegemaske spraeche mit gar keiner Funktion mehr. Deshalb steht in der
-- Migration `drop function` mit der vollen alten Signatur.
--
-- EHRLICH GESAGT: Diese Zeile ist auch VOR der Migration gruen. Rot wird sie
-- genau bei der falschen Umsetzung — das ist ihr ganzer Zweck.
--
-- Sie steht VOR den drei Zusicherungen darunter, und zwar als LESEREIHENFOLGE
-- und nicht als Laufzeitwirkung. matches, prosecdef und proconfig sind
-- Skalar-Subqueries auf proname allein; bei zwei Ueberladungen braechen sie
-- mit 21000 ("more than one row returned by a subquery") ab und rissen die
-- ganze Datei mit — auch diese Zeile hier, denn die TAP-Ausgabe wird erst am
-- Ende in einem Rutsch geschrieben (scripts/db-test.mjs). Was in dem Fall
-- spricht, ist die FEHLER-Zeile des Laeufers mit ihrem 21000. Diese
-- Zusicherung ist trotzdem die einzige Stelle, an der die Falle beim NAMEN
-- genannt ist, und sie steht deshalb vor den Zeilen, die an ihr scheitern:
-- Wer den 21000 liest und die Datei aufschlaegt, trifft zuerst auf die
-- Erklaerung.
insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  1::bigint,
  'es gibt GENAU EINE Funktion public.artikel_speichern — eine Ueberladung beantwortete PostgREST mit 300 Multiple Choices');

-- OHNE VORGABE: Wer den Modus weglaesst, trifft keine Funktion (Ruling R98).
-- pg_get_function_arguments schreibt DEFAULT gross; p_bearbeitung steht ohne
-- DEFAULT, und der Parameter dahinter ist der erste mit Vorgabe.
--
-- Steht seit Ruling R115 HINTER der Zaehlung darueber und nicht mehr davor:
-- Diese Subquery liest proname allein wie die beiden unter ihr und braeche bei
-- einer Ueberladung mit demselben 21000 ab. Vorne stehend riss sie damit die
-- Datei ab, BEVOR die Zaehlung sprechen konnte — und der Absatz darueber, der
-- genau das erklaert, kam zu spaet.
insert into tap (zeile) select matches(
  (select pg_get_function_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'p_bearbeitung boolean, p_groesse text DEFAULT',
  'p_bearbeitung traegt keine Vorgabe — ein Aufruf ohne Modus ist kein Anlegen, sondern kein Aufruf (R98)');

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'artikel_speichern ist security definer — sonst kaeme sie an einkaufspreis_cent nicht heran');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'einkaufspreise'),
  'einkaufspreise ist security definer — sie ist der einzige Leseweg auf die gesperrte Spalte');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'einkaufspreise'),
  'und setzt search_path = '''' ebenfalls');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE'),
  'authenticated darf artikel_speichern aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon',
    'public.artikel_speichern(uuid,text,uuid,boolean,text,integer,integer,integer,integer,boolean,integer,integer,integer,integer)',
    'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.einkaufspreise()', 'EXECUTE'),
  'authenticated darf einkaufspreise aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.einkaufspreise()', 'EXECUTE'),
  'anon nicht — dasselbe revoke, dieselbe Begruendung');

-- Die verneinende, spaltengenaue Form: Sie prueft die Privilegienschicht
-- unabhaengig von jeder Policy und faengt genau den Fehler, den eine
-- policy-orientierte Suite uebersieht — ein spaeteres
-- `grant select (einkaufspreis_cent)`, das die Spalte allen drei App-Rollen
-- zugleich gaebe. Steht hier und nicht nur in 010_stammdaten.sql, weil ab
-- dieser Migration eine Funktion existiert, die die Spalte anfasst.
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'einkaufspreis_cent', 'SELECT'),
  'authenticated darf artikel.einkaufspreis_cent NICHT lesen — RLS filtert Zeilen, keine Spalten');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'einkaufspreis_cent', 'INSERT'),
  'und nicht schreiben');

insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.artikel', 'einkaufspreis_cent', 'UPDATE'),
  'und nicht aendern');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.artikel', 'INSERT'),
  'artikel traegt ueberhaupt kein insert-Privileg — Artikel entstehen nur ueber die RPC');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.artikel', 'UPDATE'),
  'und kein update-Privileg — anders als kategorie und lieferant');

-- ---------------------------------------------------------------------------
-- Was ein BENUTZER darf: nichts. Anna traegt im Seed die Rolle benutzer.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer_speichern$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000053',
      p_bezeichnung  => 'zzz-test-Heimlich',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 100);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_speichern', code);
end
$benutzer_speichern$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_speichern'), 'SK002',
  'ein Benutzer ruft artikel_speichern und wird mit SK002 abgewiesen — die Rolle reicht nicht');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000053'),
  0::bigint,
  'und es entsteht kein Artikel — nachgezaehlt, nicht erschlossen');

do $benutzer_einstand$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.einkaufspreise();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_einstand', code);
end
$benutzer_einstand$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_einstand'), 'SK002',
  'und einkaufspreise ebenso — beide Funktionen tragen denselben Guard');

-- ---------------------------------------------------------------------------
-- F-03 und die REIHENFOLGE des Guards: der gesperrte Verwalter
--
-- Bernd bekommt die Rolle verwalter UND bleibt deaktiviert. Beides ist noetig:
-- Die Rolle WAERE ausreichend, gesperrt ist er trotzdem — private.aktuelle_rolle()
-- liefert NULL. Damit steht SK002 gar nicht zur Debatte, und die Zusicherung
-- prueft genau das, was Fall 3 nicht prueft:
--
--   sie wird rot bei einer FAIL-OPEN-Fassung (`if not (rolle >= 'verwalter')`),
--   denn NULL >= 'verwalter' ist NULL, not NULL ist NULL, das if feuert nicht
--   und der Artikel entsteht — 'kein Fehler' statt SK001;
--   und sie wird ebenso rot bei der naheliegenden Reparatur davon, der
--   FAIL-CLOSED-EINZEILERFORM `if (rolle >= 'verwalter') is not true`: Die
--   schliesst zwar richtig, wirft aber SK002, und Bernd laese "die Rolle
--   reicht nicht" — einen falschen Satz am Tresen (Spezifikation 7.2).
--
--   Was sie NICHT unterscheidet, und das gehoert dazu: die Reihenfolge der
--   beiden ausdruecklichen Schritte untereinander. `NULL < 'verwalter'` faellt
--   genauso zu wie `NULL >= 'verwalter'`; stuende die Rollenpruefung zuerst,
--   bekaeme Bernd trotzdem SK001. Tragend ist ZWEI SCHRITTE STATT EINEM, nicht
--   ihre Folge.
--
-- Sie ist deshalb KEINE Doppelung von Fall 3. Wer sie streicht, nimmt der
-- Suite die einzige Probe auf die Konstruktion des Guards.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter', aktiv = false
 where auth_user_id = (select id from auth.users where email = 'bernd.gesperrt@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd_speichern$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000054',
      p_bezeichnung  => 'zzz-test-Gesperrt',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 100);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_speichern', code);
end
$bernd_speichern$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_speichern'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 — die NULL-Pruefung ist ein eigener Schritt (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000054'),
  0::bigint,
  'und es entsteht auch fuer ihn kein Artikel');

do $bernd_einstand$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.einkaufspreise();
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_einstand', code);
end
$bernd_einstand$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_einstand'), 'SK001',
  'einkaufspreise weist ihn ebenso mit SK001 ab — derselbe zweistufige Guard, dieselben zwei Schritte');

-- ---------------------------------------------------------------------------
-- Was eine VERWALTERIN darf
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- Anlegen mit Preis: Artikel und Preisstand entstehen gemeinsam.
do $anlegen$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('anlegen', public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000000051',
      p_bezeichnung        => 'zzz-test-Pils',
      p_kategorie_id       => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung        => false,
      p_groesse            => '0,5 l',
      p_gebinde_groesse    => 24,
      p_einkaufspreis_cent => 80,
      p_zielbestand        => 48,
      p_preis_cent         => 350));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anlegen', code);
end
$anlegen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anlegen'), 'ok',
  'die Verwalterin legt einen Artikel mit Preis an');

insert into tap (zeile) select is(
  (select (wert ->> 'preis_angehaengt')::boolean from ergebnis where schluessel = 'anlegen'),
  true,
  'die Antwort meldet preis_angehaengt = true');

insert into tap (zeile) select is(
  (select a.bezeichnung from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  'zzz-test-Pils',
  'der Artikel steht da, unter der vom Client vergebenen Kennung');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000051'
      and pp.preisliste_id = '44444444-4444-4444-8444-000000000001'),
  1::bigint,
  'und genau EIN Preisstand in der Standardliste');

insert into tap (zeile) select is(
  (select pp.preis_cent from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000051'),
  350,
  'mit dem uebergebenen Preis');

-- DIE ZUSICHERUNG, WEGEN DER ES DIESE RPC GIBT: Der Wert steht in einer
-- Spalte, auf die authenticated kein einziges Privileg hat (oben verneinend
-- geprueft). Gesetzt hat ihn ein Aufruf unter authenticated — moeglich nur,
-- weil die Funktion security definer ist und ihren eigenen Rollen-Guard traegt.
insert into tap (zeile) select is(
  (select a.einkaufspreis_cent from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  80,
  'einkaufspreis_cent ist gesetzt — obwohl authenticated auf der Spalte kein Privileg hat');

-- DIE UEBRIGEN GESCHRIEBENEN SPALTEN, ZURUECKGELESEN. Ohne diese vier
-- Zusicherungen prueft die Datei den Kontrollfluss vollstaendig und die
-- geschriebenen Werte gar nicht: Ein vertauschtes Spaltenpaar in der
-- values-Liste oder eine im do update vergessene Spalte fiele nirgends auf.
insert into tap (zeile) select is(
  (select a.groesse from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  '0,5 l',
  'groesse steht so da, wie sie kam — Freitext, keine Normierung auf Milliliter');

insert into tap (zeile) select is(
  (select a.gebinde_groesse from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  24,
  'gebinde_groesse ebenso — sie traegt spaeter den Bestellvorschlag (F-24)');

insert into tap (zeile) select is(
  (select a.zielbestand from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  48,
  'und zielbestand');

insert into tap (zeile) select is(
  (select a.aktiv from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  true,
  'aktiv steht auf true — der Aufruf hat sie nicht genannt, die Vorgabe des Parameters traegt durch');

-- Zweiter Aufruf, unveraenderter Preis.
--
-- WELCHE DIESER DREI ZUSICHERUNGEN TRAEGT WAS — das gehoert hierher, weil der
-- naheliegende Schluss falsch ist. Der Mutant, um den es geht, ist die
-- entfernte Bedingung `if not v_gefunden or v_letzter is distinct from
-- p_preis_cent`, also: IMMER anhaengen.
--
--   Die Zaehlung "weiterhin genau EIN Preisstand" faengt ihn NICHT. Beide
--   Aufrufe liegen in derselben Transaktion, gueltig_ab kommt aus now() und
--   ist damit konstant, der eindeutige Index preisliste_position_eindeutig
--   weist die zweite Einfuegung mit 23505 ab, und der exception-Zweig des
--   DO-Blocks rollt sie zurueck. Danach steht ein Stand da — nicht, weil die
--   Funktion keinen angehaengt haette, sondern weil Postgres es verweigert hat.
--
--   Was ihn faengt, sind die beiden ANDEREN: 'derselbe Aufruf geht durch'
--   (der Mutant liefert 23505 statt ok) und 'preis_angehaengt = false' (der
--   Mutant meldet true). Wer die zweite spaeter als Doppelung der Zaehlung
--   streicht, nimmt der Suite ihre einzige direkte Probe auf diesen Zweig.
--
-- Derselbe Umstand ist der Grund, warum der geaenderte Preis weiter unten
-- einen zurueckdatierten Ausgangsstand braucht: In einer Transaktion sind zwei
-- Staende zu derselben Zeit gar nicht herstellbar.
do $unveraendert$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('unveraendert', public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000000051',
      p_bezeichnung        => 'zzz-test-Pils',
      p_kategorie_id       => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung        => false,
      p_groesse            => '0,5 l',
      p_gebinde_groesse    => 24,
      p_einkaufspreis_cent => 80,
      p_zielbestand        => 48,
      p_preis_cent         => 350));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('unveraendert', code);
end
$unveraendert$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unveraendert'), 'ok',
  'derselbe Aufruf ein zweites Mal geht durch');

insert into tap (zeile) select is(
  (select (wert ->> 'preis_angehaengt')::boolean from ergebnis where schluessel = 'unveraendert'),
  false,
  'und meldet preis_angehaengt = false — ein unveraenderter Preis haengt nicht an');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000051'),
  1::bigint,
  'es steht weiterhin genau EIN Preisstand da — sonst waere jedes Speichern ein Preiswechsel');

-- p_preis_cent => null heisst "Preis nicht anfassen", nicht "Preis entfernen".
-- Der Aufruf aendert zugleich FUENF Spalten und belegt damit den
-- do-update-Zweig: Er hat den Artikel wirklich angefasst und nur den Preis in
-- Ruhe gelassen. Ein do update, das eine Spalte auslaesst, faellt hier auf —
-- vorher fiel es nirgends auf.
--
-- p_groesse ist dabei WEISSRAUM und kein Wert: Die Funktion normiert mit
-- nullif(btrim(coalesce(p_groesse, '')), ''), aus "   " wird also NULL und
-- nicht der Leerstring. Das ist der Ausdruck, bei dem ein vertauschtes
-- nullif/coalesce sonst unbemerkt bliebe — und der Unterschied ist nicht
-- kosmetisch: Der eindeutige Index artikel_bezeichnung_groesse_eindeutig
-- faengt NULL ueber coalesce(..., '') ab, ein echter Leerstring saehe fuer die
-- Pflegemaske dagegen wie eine gefuellte Groesse aus.
do $ohne_preis$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('ohne_preis', public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000000051',
      p_bezeichnung        => 'zzz-test-Pils',
      p_kategorie_id       => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung        => true,
      p_groesse            => '   ',
      p_gebinde_groesse    => 20,
      p_einkaufspreis_cent => 80,
      p_mindestbestand     => 12,
      p_zielbestand        => 60,
      p_aktiv              => false,
      p_preis_cent         => null));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_preis', code);
end
$ohne_preis$;

insert into tap (zeile) select is(
  (select (wert ->> 'preis_angehaengt')::boolean from ergebnis where schluessel = 'ohne_preis'),
  false,
  'ein Aufruf ohne Preis meldet preis_angehaengt = false');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000051'),
  1::bigint,
  'er legt keinen Preisstand an — NULL heisst "nicht anfassen", nicht "entfernen"');

insert into tap (zeile) select is(
  (select pp.preis_cent from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000051'),
  350,
  'und der bestehende Stand bleibt unveraendert bei 350');

insert into tap (zeile) select is(
  (select a.mindestbestand from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  12,
  'der Artikel selbst wurde trotzdem geaendert — der do-update-Zweig greift');

insert into tap (zeile) select is(
  (select a.gebinde_groesse from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  20,
  'und zwar in jeder genannten Spalte: gebinde_groesse steht jetzt auf 20');

insert into tap (zeile) select is(
  (select a.zielbestand from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  60,
  'zielbestand auf 60');

insert into tap (zeile) select is(
  (select a.aktiv from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  false,
  'und aktiv auf false — ein Artikel wird deaktiviert, nicht geloescht (F-34)');

insert into tap (zeile) select ok(
  (select a.groesse is null from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000051'),
  'aus reinem Weissraum wird NULL und nicht der Leerstring — nullif(btrim(coalesce(...)), '''')');

-- ---------------------------------------------------------------------------
-- Ein GEAENDERTER Preis haengt an, statt zu ueberschreiben (F-44)
--
-- zzz-test-Cola traegt seinen ersten Stand zurueckdatiert (siehe Kopf der
-- Datei). Erst dadurch ist dieser Fall in EINER Transaktion pruefbar.
-- ---------------------------------------------------------------------------

do $geaendert$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('geaendert', public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000052',
      p_bezeichnung  => 'zzz-test-Cola',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => true,
      p_preis_cent   => 380));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('geaendert', code);
end
$geaendert$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'geaendert'), 'ok',
  'ein geaenderter Preis geht durch');

insert into tap (zeile) select is(
  (select (wert ->> 'preis_angehaengt')::boolean from ergebnis where schluessel = 'geaendert'),
  true,
  'und meldet preis_angehaengt = true');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000052'),
  2::bigint,
  'es stehen ZWEI Staende da — angehaengt, nicht ueberschrieben (F-44)');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000052'
      and pp.preis_cent = 300),
  1::bigint,
  'der aeltere Stand steht unveraendert bei 300');

insert into tap (zeile) select is(
  (select pp.gueltig_ab from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000052'
      and pp.preis_cent = 300),
  now() - interval '1 day',
  'und traegt weiterhin sein zurueckdatiertes gueltig_ab');

insert into tap (zeile) select is(
  (select pp.gueltig_ab from public.preisliste_position pp
    where pp.artikel_id = '22222222-2222-4222-8222-000000000052'
      and pp.preis_cent = 380),
  now(),
  'der neue Stand traegt die Transaktionszeit — gueltig_ab kommt aus der Vorgabe now()');

-- ---------------------------------------------------------------------------
-- SK070: die Kennung fehlt
--
-- SK070 und NICHT SK014 (Ruling R44): Die Zehnergruppen sind nach Sachgebiet
-- vergeben (Spezifikation 7.2). SK01x gehoert dem Bon — "fehlende Bonkennung"
-- —, SK07x den Stammdaten und der Zaehlung, und public.bestand_korrigieren
-- wirft fuer denselben Sachverhalt bereits SK070 (150_rpc_bestand_korrigieren
-- .sql). Diese Zusicherung ist die einzige Stelle, an der ein Rueckfall auf
-- SK014 auffiele.
-- ---------------------------------------------------------------------------

do $ohne_kennung$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => null,
      p_bezeichnung  => 'zzz-test-Ohne Kennung',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 200);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_kennung', code);
end
$ohne_kennung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK070',
  'ein Aufruf ohne Artikelkennung wird mit SK070 abgewiesen — nicht als 23502 aus dem Insert und nicht aus der Bon-Gruppe SK01x');

-- ---------------------------------------------------------------------------
-- Was ein ausdrueckliches NULL in den UEBRIGEN Pflichtparametern ergibt
--
-- Festgehalten, wie es ist, und nicht, wie es sein sollte — dasselbe Muster
-- wie fuer p_kommentar in 150_rpc_bestand_korrigieren.sql. p_artikel_id hat
-- oben einen eigenen Guard, weil die Kennung die Idempotenz traegt; die drei
-- hier haben keinen und laufen in die not-null-Bedingung der Tabelle. Der
-- Wert dieser Zusicherungen ist nicht, dass 23502 richtig WAERE, sondern dass
-- eine kuenftige Aenderung daran sichtbar wird statt still zu geschehen:
-- Wer hier einen deutschen Satz nachruestet, sieht drei rote Zeilen und
-- schreibt sie um.
-- ---------------------------------------------------------------------------

do $pflichtparameter_null$
declare code text;
begin
  set local role authenticated;

  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000058',
      p_bezeichnung  => null,
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('bezeichnung_null', code);

  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000059',
      p_bezeichnung  => 'zzz-test-Ohne Kategorie NULL',
      p_kategorie_id => null,
      p_bearbeitung  => false);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('kategorie_null', code);

  begin
    perform public.artikel_speichern(
      p_artikel_id      => '22222222-2222-4222-8222-00000000005a',
      p_bezeichnung     => 'zzz-test-Ohne Gebinde NULL',
      p_kategorie_id    => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung     => false,
      p_gebinde_groesse => null);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('gebinde_groesse_null', code);

  reset role;
end
$pflichtparameter_null$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bezeichnung_null'), '23502',
  'p_bezeichnung => null ergibt heute 23502 — festgehalten, wie es ist, nicht wie es sein sollte');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kategorie_null'), '23502',
  'p_kategorie_id => null ebenso');

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gebinde_groesse_null'), '23502',
  'und p_gebinde_groesse => null ebenso — die Vorgabe 1 greift nur, wenn der Parameter WEGGELASSEN wird');

-- ---------------------------------------------------------------------------
-- SK020: keine Standardpreisliste
--
-- Der Zweig ist im normalen Lauf UNERREICHBAR, weil 20260903020000_preislisten.sql
-- die Standardliste als Migrationszeile anlegt. In einer pgTAP-Datei ist er
-- trotzdem billig erreichbar, weil alles zurueckgerollt wird — und ohne diese
-- Zusicherung waere er toter Code mit einer Meldung, die nie jemand liest.
--
-- Der partielle eindeutige Index `on public.preisliste (ist_standard) where
-- ist_standard` stoert nicht: Er zaehlt nur die wahren Werte.
-- ---------------------------------------------------------------------------

update public.preisliste set ist_standard = false where ist_standard;

do $ohne_liste$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000056',
      p_bezeichnung  => 'zzz-test-Ohne Liste',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 400);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_liste', code);
end
$ohne_liste$;

update public.preisliste set ist_standard = true
 where id = '44444444-4444-4444-8444-000000000001';

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_liste'), 'SK020',
  'ohne Standardpreisliste wird der Aufruf mit SK020 abgewiesen (F-40)');

-- ZWEI TABELLEN, GEMEINSAM ODER GAR NICHT. Der Artikel wird im Rumpf VOR dem
-- Preisstand geschrieben; SK020 faellt danach. Bliebe die Artikelzeile stehen,
-- staende ein Artikel ohne Preis in der Kasse — SK021 mitten im Betrieb, genau
-- der Schaden, wegen dessen Anlegen und Preis nicht ueber zwei
-- PostgREST-Anfragen laufen.
insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000056'),
  0::bigint,
  'und der gescheiterte Aufruf hinterlaesst KEINEN Artikel — zwei Tabellen, gemeinsam oder gar nicht');

-- ---------------------------------------------------------------------------
-- Eine unbekannte Kategorie bleibt Sache des Fremdschluessels
-- ---------------------------------------------------------------------------

do $ohne_kategorie$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000055',
      p_bezeichnung  => 'zzz-test-Ohne Kategorie',
      p_kategorie_id => '11111111-1111-4111-8111-0000000000ff',
      p_bearbeitung  => false,
      p_preis_cent   => 250);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_kategorie', code);
end
$ohne_kategorie$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_kategorie'), '23503',
  'eine unbekannte Kategorie weist der Fremdschluessel ab — die RPC baut ihn nicht nach');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000055'),
  0::bigint,
  'und danach existiert kein Artikel');

-- ---------------------------------------------------------------------------
-- einkaufspreise fuer die Verwalterin — der privilegierte Leseweg
-- ---------------------------------------------------------------------------

do $einstand_verwalter$
declare code text;
begin
  set local role authenticated;
  begin
    insert into einstand select * from public.einkaufspreise();
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('einstand_verwalter', code);
end
$einstand_verwalter$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'einstand_verwalter'), 'ok',
  'die Verwalterin darf einkaufspreise aufrufen');

insert into tap (zeile) select is(
  (select count(*) from einstand),
  (select count(*) from public.artikel),
  'sie bekommt eine Zeile je Artikel — die Funktion ist schmal, aber vollstaendig');

insert into tap (zeile) select is(
  (select e.einkaufspreis_cent from einstand e
    where e.artikel_id = '22222222-2222-4222-8222-000000000051'),
  80,
  'und darunter den Einstandspreis, den authenticated auf der Spalte selbst nicht lesen darf');

-- ---------------------------------------------------------------------------
-- Die Rolle ADMIN — warum ueberall >= und < steht und nicht Gleichheit
--
-- public.rolle ist aufsteigend nach Befugnis angelegt: benutzer < verwalter <
-- admin. Genau darauf beruht `v_rolle < 'verwalter'` in beiden Guards, und
-- genau das war ohne diesen Abschnitt UNBELEGT: Ein Guard mit
-- `v_rolle <> 'verwalter'` oder `v_rolle = 'benutzer'` bliebe in jeder
-- anderen Zusicherung dieser Datei gruen — und in Produktion bekaeme jede
-- Adminnutzerin SK002 beim Pflegen eines Artikels und beim Lesen der
-- Einstandspreise, obwohl Abschnitt 3 der Spezifikation ihr beides erlaubt.
--
-- Der Kommentar auf einkaufspreise sagt "fuer Verwalter UND Admin". Das ist
-- eine Behauptung, und hier wird sie bezahlt.
--
-- Dieser Abschnitt stand bis Aufgabe 5 ABSICHTLICH am Dateiende: Er hebt
-- Annas Rolle, und keine Zusicherung danach baute noch auf ihr. Der Block zu
-- artikel_loeschen weiter unten haengt sich an dieselbe Regel: Er setzt Annas
-- Rolle selbst zurueck (erst auf benutzer, dann verwalter, zuletzt wieder auf
-- admin fuer seinen eigenen M7-Fall), statt sich auf den hier hinterlassenen
-- Stand zu verlassen. Wer HIER etwas einfuegt, muss die Rolle ebenso
-- zuruecksetzen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $admin$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('admin', public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000057',
      p_bezeichnung  => 'zzz-test-Vom Admin',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 420));
    insert into einstand_admin select * from public.einkaufspreise();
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
  'eine Adminnutzerin darf artikel_speichern und einkaufspreise — der Guard vergleicht Rang, nicht Gleichheit');

insert into tap (zeile) select is(
  (select a.bezeichnung from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000057'),
  'zzz-test-Vom Admin',
  'ihr Artikel steht da');

insert into tap (zeile) select is(
  (select (wert ->> 'preis_angehaengt')::boolean from ergebnis where schluessel = 'admin'),
  true,
  'und sein Preisstand haengt an');

insert into tap (zeile) select is(
  (select count(*) from einstand_admin),
  (select count(*) from public.artikel),
  'einkaufspreise liefert ihr ebenfalls eine Zeile je Artikel — nicht SK002');

-- ---------------------------------------------------------------------------
-- public.artikel_loeschen (F-34, Aufgabe 5)
--
-- Steht ABSICHTLICH nach dem Admin-Abschnitt oben, der Annas Rolle bereits auf
-- admin gehoben hat — dieser Block setzt sie deshalb selbst zurueck, statt
-- sich auf eine Rolle zu verlassen, die weiter oben zufaellig noch gilt.
--
-- VIER TABELLEN, VIER ARTIKEL, JE EINER MIT NUR EINER SPUR. Der Kopfkommentar
-- der Migration behauptet "VIER Tabellen, nicht die naheliegenden zwei" — ein
-- Artikel je Zweig der or-Kette ist die einzige Art, diese Behauptung
-- einzuloesen (M1, M4): Wer eine der vier exists-Bedingungen streicht, faellt
-- nur an GENAU DEM Artikel auf, der ausschliesslich diese eine Spur traegt.
-- 130_artikel_loeschbar.sql macht denselben Aufbau fuer den Trigger vor.
--
-- Bernd braucht keine erneute Vorbereitung: Er steht seit dem F-03-Abschnitt
-- weiter oben bereits als verwalter UND gesperrt da.
-- ---------------------------------------------------------------------------

insert into kennung values
  ('loeschen_frei',      '22222222-2222-4222-8222-000000000060'),
  ('loeschen_bon',       '22222222-2222-4222-8222-000000000061'),
  ('loeschen_bewegung',  '22222222-2222-4222-8222-000000000062'),
  ('loeschen_eingang',   '22222222-2222-4222-8222-000000000063'),
  ('loeschen_inventur',  '22222222-2222-4222-8222-000000000064'),
  ('loeschen_admin',     '22222222-2222-4222-8222-000000000065'),
  ('bearbeitung_weg',    '22222222-2222-4222-8222-000000000066'),
  ('bearbeitung_null',   '22222222-2222-4222-8222-000000000067'),
  ('loeschen_unbekannt', '22222222-2222-4222-8222-0000000000fe'),
  ('lieferant_loeschen', '33333333-3333-4333-8333-000000000070'),
  ('bon_loeschen',       '88888888-8888-4888-8888-000000000070'),
  ('eingang_loeschen',   '99999999-9999-4999-8999-000000000070'),
  ('inventur_loeschen',  'eeeeeeee-eeee-4eee-8eee-000000000070');

create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';

insert into public.artikel (id, bezeichnung, kategorie_id)
values ((select id from kennung where name = 'loeschen_frei'), 'zzz-test-Loeschen Frei',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'loeschen_bon'), 'zzz-test-Loeschen Bon',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'loeschen_bewegung'), 'zzz-test-Loeschen Bewegung',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'loeschen_eingang'), 'zzz-test-Loeschen Eingang',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'loeschen_inventur'), 'zzz-test-Loeschen Inventur',
        (select id from kennung where name = 'kategorie')),
       ((select id from kennung where name = 'loeschen_admin'), 'zzz-test-Loeschen Admin',
        (select id from kennung where name = 'kategorie'));

-- Preise nur dort, wo eine Zusicherung sie braucht: beim spaeter erfolgreich
-- geloeschten Artikel (Kaskade auf null) und beim Bonpositions-Zweig (Preis
-- bleibt stehen). Die beiden Zusatzzweige aus dem Nachtrag bekommen KEINEN
-- Preis — billig bleibt billig, ihre Zusicherung braucht ihn nicht.
insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
values ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'loeschen_frei'), 300),
       ((select id from kennung where name = 'standardliste'),
        (select id from kennung where name = 'loeschen_bon'), 300);

-- bon_position: der naheliegende Zweig.
insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent, kassiert_am)
values ((select id from kennung where name = 'bon_loeschen'), 9601,
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'), 300,
        now() - interval '2 hours');
insert into public.bon_position (bon_id, artikel_id, menge, einzelpreis_cent)
values ((select id from kennung where name = 'bon_loeschen'),
        (select id from kennung where name = 'loeschen_bon'), 1, 300);

-- bestand_bewegung: der Nachtrag nennt schwund den billigsten Fall — keine
-- Vorbereitung, kein Beleg, nur die Begruendungspflicht der Handbuchung.
insert into public.bestand_bewegung (artikel_id, menge, typ, kommentar, nutzer_id)
values ((select id from kennung where name = 'loeschen_bewegung'), -1, 'schwund',
        'zzz-test-Bruch beim Testaufbau',
        (select id from profil where name = 'anna'));

-- wareneingang_position: Aufbau abgeschrieben aus 040_einkauf.sql, wie der
-- Nachtrag es verlangt.
insert into public.lieferant (id, name)
values ((select id from kennung where name = 'lieferant_loeschen'), 'zzz-test-Loeschen Brauerei');
insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
values ((select id from kennung where name = 'eingang_loeschen'),
        (select id from kennung where name = 'lieferant_loeschen'),
        (select id from profil where name = 'anna'),
        (now() - interval '2 hours')::date, 2000);
insert into public.wareneingang_position
  (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
values ((select id from kennung where name = 'eingang_loeschen'),
        (select id from kennung where name = 'loeschen_eingang'), 1, 20, 2000);

-- inventur_position mit soll_menge = ist_menge: die Zaehlung stimmte, also
-- entstand KEINE Bestandsbewegung. Nur inventur_position haelt diesen Artikel
-- fest (F-65) — dieselbe Konstruktion wie in 130_artikel_loeschbar.sql.
insert into public.inventur (id, nutzer_id, gezaehlt_am)
values ((select id from kennung where name = 'inventur_loeschen'),
        (select id from profil where name = 'anna'), now() - interval '2 hours');
insert into public.inventur_position (inventur_id, artikel_id, soll_menge, ist_menge)
values ((select id from kennung where name = 'inventur_loeschen'),
        (select id from kennung where name = 'loeschen_inventur'), 0, 0);

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'artikel_loeschen',
  array['uuid'], 'public.artikel_loeschen existiert mit der geplanten Signatur');

insert into tap (zeile) select ok(
  (select p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_loeschen'),
  'artikel_loeschen ist security definer — der Guard traegt die Berechtigungspruefung selbst');

insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_loeschen'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.artikel_loeschen(uuid)', 'EXECUTE'),
  'authenticated darf artikel_loeschen aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.artikel_loeschen(uuid)', 'EXECUTE'),
  'anon nicht — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

-- ---------------------------------------------------------------------------
-- DIE SPERRE AUF DER ARTIKELZEILE — als STRUKTUR zugesichert (M4)
--
-- Nebenlaeufigkeit ist in einer db query-Sitzung NICHT NACHSTELLBAR: Es gibt
-- genau eine Verbindung, und eine zweite Transaktion, die im selben Augenblick
-- kassiert, laesst sich von hier aus nicht oeffnen. Die Behauptung des
-- Migrationskommentars — gesperrt wird, BEVOR geprueft wird — bliebe damit
-- unbelegt. Die beiden Zusicherungen unten belegen sie am RUMPF der Funktion.
--
-- Was sie NICHT belegen: dass die Sperre im Ernstfall wirkt. Das folgt aus der
-- Semantik von for update gegen das for key share, das ein Fremdschluessel-
-- Insert nimmt, und nicht aus einer Messung.
--
-- Gemessen wird auf dem Rumpf OHNE --Kommentare: Der Kommentar der Migration
-- nennt "for update" und "bon_position" selbst; ungefiltert belegte die
-- Zusicherung den Kommentar statt der Reihenfolge.
-- ---------------------------------------------------------------------------

create temporary table rumpf (name text primary key, def text);

insert into rumpf
select p.proname, regexp_replace(pg_get_functiondef(p.oid), '--.*', '', 'gn')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'artikel_loeschen';

insert into tap (zeile) select ok(
  (select def from rumpf where name = 'artikel_loeschen')
    ~ 'from public\.artikel a\s+where a\.id = p_artikel_id\s+for update',
  'artikel_loeschen sperrt die Artikelzeile mit for update');

insert into tap (zeile) select ok(
  (select strpos(def, 'for update') from rumpf where name = 'artikel_loeschen') > 0
  and (select strpos(def, 'public.bon_position') from rumpf where name = 'artikel_loeschen') > 0
  and (select strpos(def, 'for update') from rumpf where name = 'artikel_loeschen')
    < (select strpos(def, 'public.bon_position') from rumpf where name = 'artikel_loeschen'),
  'und zwar VOR der ersten exists-Pruefung auf bon_position — ein gleichzeitiger Verkauf ist danach entweder sichtbar oder wartet');

-- ---------------------------------------------------------------------------
-- Was ein BENUTZER und der gesperrte VERWALTER duerfen: nichts (F-03)
--
-- Beide greifen denselben Artikel an, der spaeter — als Verwalterin — wirklich
-- geloescht wird. So belegt dieselbe Kennung alle drei Stufen: abgewiesen,
-- abgewiesen, geloescht.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'benutzer'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000060');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer_loeschen', code);
end
$benutzer_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer_loeschen'), 'SK002',
  'ein Benutzer ruft artikel_loeschen und wird mit SK002 abgewiesen');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000060'),
  1::bigint,
  'und der Artikel bleibt stehen — nachgezaehlt, nicht erschlossen');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'bernd.gesperrt@example.org'),
                    'role', 'authenticated')::text, true);

do $bernd_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000060');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bernd_loeschen', code);
end
$bernd_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bernd_loeschen'), 'SK001',
  'der gesperrte Verwalter bekommt SK001 und NICHT SK002 — derselbe zweistufige Guard (F-03)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000060'),
  1::bigint,
  'und der Artikel bleibt auch fuer ihn stehen');

-- ---------------------------------------------------------------------------
-- Was eine VERWALTERIN darf und was ihr auch dann verwehrt bleibt
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

-- SK071 (Ruling R3): eine unbekannte Kennung ist NICHT SK072 — der Satz darf
-- keine Buchung unterstellen, die es nie gab. Dass der Meldungstext das auch
-- wirklich einhaelt, ist per LESEN der Migration geprueft und nicht durch eine
-- eigene Zusicherung: Eigene Fehlercodes werden ueber sqlstate verglichen, nie
-- ueber den Meldungstext (README.md), sonst bricht die Probe bei der ersten
-- Umformulierung.
--
-- p_artikel_id is null nimmt denselben Weg und bekommt trotzdem eine eigene
-- Zusicherung (unten, gleich nach dieser hier). Bis Migration 070 hatte der
-- Fall einen eigenen Ast im Rumpf; seit sie ihn entfernt hat, faellt NULL in
-- den not-found-Zweig des sperrenden select (a.id = NULL ist nie wahr). Genau
-- deshalb wird er gemessen und nicht erschlossen: "faellt ohnehin mit" ist
-- eine Behauptung ueber den Rumpf, und Behauptungen dieser Datei tragen eine
-- Zusicherung (M4). Ein Test, zwei Wege, derselbe Ausgang — aber beide Wege
-- gezeigt.
do $unbekannt_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-0000000000fe');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('unbekannt_loeschen', code);
end
$unbekannt_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'unbekannt_loeschen'), 'SK071',
  'eine unbekannte Kennung wird mit SK071 abgewiesen (Ruling R3) — nicht SK072, das eine Buchung unterstellte');

do $null_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen(null::uuid);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('null_loeschen', code);
end
$null_loeschen$;

-- null::uuid und nicht nacktes null: artikel_loeschen hat heute nur diese eine
-- Signatur, ein untypisiertes NULL waere hier trotzdem eine Vorlage fuer
-- 42725 (ambiguous_function), sobald jemand eine zweite anlegt.
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'null_loeschen'), 'SK071',
  'eine FEHLENDE Kennung ebenso — seit 070 ohne eigenen Ast, ueber denselben not-found-Zweig des sperrenden select');

-- Zweig 1 von 4: bon_position.
do $bon_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000061');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bon_loeschen', code);
end
$bon_loeschen$;

-- WER FAENGT HIER WELCHEN MUTANTEN (M6). Die SK072-Zusicherung direkt darunter
-- ist die einzige der drei, die eine entfernte bon_position-Bedingung faengt:
-- Ohne sie liefe delete from public.artikel bis zum Fremdschluessel von
-- bon_position durch und schluege dort mit 23503 fehl (oder, ueber die
-- Preis-Kaskade, mit SK090 — welcher zuerst spricht, ist OID-Reihenfolge,
-- siehe 130_artikel_loeschbar.sql) statt mit SK072 — der sqlstate-Vergleich
-- unten haelt genau diesen Unterschied fest. Die drei Zaehlungen danach
-- pruefen NICHT dieselbe Bedingung ein zweites Mal: Sie stehen so oder so bei
-- 1, ob die RPC selbst ablehnt oder ob restrict/SK090 die Loeschung erst nach
-- einem Fehlversuch zurueckrollt. Sie belegen die schwaechere, aber ebenfalls
-- noetige Aussage aus 130: keine Kaskade lief zur Haelfte.
insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_loeschen'), 'SK072',
  'ein Artikel mit Bonposition laesst sich nicht loeschen');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000061'),
  1::bigint, 'der Artikel steht danach noch da');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position
    where artikel_id = '22222222-2222-4222-8222-000000000061'),
  1::bigint, 'sein Preisstand ebenso — keine Kaskade lief zur Haelfte');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000061'),
  1::bigint, 'und seine Bestandszeile');

-- Zweig 2 von 4: bestand_bewegung (Nachtrag — der billigste der beiden
-- fehlenden Zweige).
do $bewegung_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000062');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bewegung_loeschen', code);
end
$bewegung_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bewegung_loeschen'), 'SK072',
  'ein Artikel mit einer Bestandsbewegung (Schwund) laesst sich ebenfalls nicht loeschen — zweiter von vier Zweigen');

-- Faengt hier NICHT den entfernten bestand_bewegung-Zweig — der restrict-FK
-- liesse den Artikel ebenso stehen (M6, ausfuehrlich beim Bon-Zweig oben).
-- Traegt die Aussage, dass gar nichts halb gelaufen ist; den Zweig selbst
-- traegt die SK072-Zusicherung darueber.
insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000062'),
  1::bigint, 'der Artikel steht danach noch da');

-- Zweig 3 von 4: wareneingang_position (Nachtrag).
do $eingang_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000063');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('eingang_loeschen', code);
end
$eingang_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'eingang_loeschen'), 'SK072',
  'ein Artikel mit Wareneingangsposition laesst sich ebenfalls nicht loeschen — dritter von vier Zweigen');

-- Dieselbe Einschraenkung wie beim bestand_bewegung-Zweig: die Zaehlung ist
-- FK-gedeckt (M6), nicht durch diesen Zweig allein. Die SK072-Zusicherung
-- oben ist die, die eine entfernte wareneingang_position-Bedingung faengt.
insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000063'),
  1::bigint, 'der Artikel steht danach noch da');

-- Zweig 4 von 4: inventur_position OHNE Bewegung (F-65) — der Zweig, den der
-- Kopfkommentar besonders hervorhebt.
insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung
    where artikel_id = '22222222-2222-4222-8222-000000000064'), 0::bigint,
  'die stimmige Zaehlung erzeugte KEINE Bestandsbewegung — die Sperre kann nur von inventur_position kommen');

do $inventur_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000064');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('inventur_loeschen', code);
end
$inventur_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'inventur_loeschen'), 'SK072',
  'ein Artikel mit inventur_position aber ohne Bewegung ebenfalls SK072 (F-65)');

-- Auch hier gilt M6: inventur_position steht auf restrict wie die anderen
-- drei, die Zaehlung allein unterschiede eine entfernte Bedingung nicht von
-- einer intakten. Was den Zweig traegt, ist die SK072-Zusicherung darueber
-- UND die vorangehende Zusicherung, dass bestand_bewegung fuer diesen Artikel
-- leer ist — sonst bliebe offen, ob nicht doch die zweite Bedingung (nicht die
-- vierte) den Ausschlag gab.
insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000064'),
  1::bigint, 'der Artikel steht danach noch da');

-- --------------------------------------------------------------------------
-- Der Erfolgsfall, samt Kaskaden (Zusicherung 1 des Auftrags)
-- --------------------------------------------------------------------------

do $frei_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('frei_loeschen',
      public.artikel_loeschen('22222222-2222-4222-8222-000000000060'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('frei_loeschen', code);
end
$frei_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'frei_loeschen'), 'ok',
  'ein Artikel ohne jede Buchung laesst sich loeschen (F-34) — derselbe, der Benutzer und Bernd verwehrt blieb');

insert into tap (zeile) select is(
  (select (wert ->> 'geloescht')::boolean from ergebnis where schluessel = 'frei_loeschen'),
  true, 'die Antwort meldet geloescht = true');

insert into tap (zeile) select is(
  (select (wert ->> 'artikel_id')::uuid from ergebnis where schluessel = 'frei_loeschen'),
  '22222222-2222-4222-8222-000000000060'::uuid,
  'und nennt die geloeschte Kennung');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000060'),
  0::bigint, 'der Artikel ist weg — nachgezaehlt');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position
    where artikel_id = '22222222-2222-4222-8222-000000000060'),
  0::bigint, 'sein Preisstand faellt per Kaskade mit');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand
    where artikel_id = '22222222-2222-4222-8222-000000000060'),
  0::bigint, 'und seine Bestandszeile ebenso');

-- ---------------------------------------------------------------------------
-- artikel_speichern unterscheidet ANLEGEN und BEARBEITEN (Nachlese zu
-- Etappe 4, Befund N1, Ruling R58)
--
-- DER SCHADEN, UM DEN ES GEHT: Der Rumpf ist ein insert ... on conflict (id)
-- do update. Fuers ANLEGEN ist das richtig — dieselbe Client-Kennung zweimal
-- ergibt eine Zeile, und genau daran haengt die Idempotenz des
-- Wiederholungsversuchs. Beim BEARBEITEN eines Artikels, den ein zweites
-- Geraet inzwischen geloescht hat, nimmt derselbe Aufruf jedoch den
-- Einfuegepfad: Der geloeschte Artikel entstuende still neu, mit frischer
-- Bestandszeile 0 und neuem Preisstand. Der Parameter p_bearbeitung trennt
-- die beiden Faelle.
--
-- WARUM DIESER ABSCHNITT HIER STEHT und nicht oben bei den uebrigen
-- artikel_speichern-Faellen: Er braucht artikel_loeschen, um den Wettlauf
-- ueberhaupt herzustellen — der Artikel entsteht ueber die RPC und faellt
-- ueber artikel_loeschen samt seinen Kaskaden wieder weg. Anna steht an
-- dieser Stelle als verwalter da; der ADMIN-Block darunter hebt ihre Rolle
-- erst danach.
--
-- Und weil die Kaskade Preisstand UND Bestandszeile mitgenommen hat, ist das
-- Wiederanlegen im dritten Fall auch innerhalb dieser EINEN Transaktion
-- moeglich: Der alte Stand mit gueltig_ab = now() ist mit weggefallen, der
-- eindeutige Index preisliste_position_eindeutig steht dem neuen nicht im Weg.
--
-- EINE VORGABE GIBT ES NICHT MEHR (Ruling R98, Migration 20260905010000). Der
-- Modus steht seither als VIERTER Parameter ohne Vorgabewert; jeder
-- artikel_speichern-Aufruf dieser Datei nennt ihn deshalb ausdruecklich. Dass
-- ein WEGGELASSENER Modus kein stilles Anlegen mehr ist, misst der Fall
-- ohne_modus am Ende dieses Abschnitts (42883 und keine Zeile), und dass die
-- Signatur die Vorgabe wirklich verloren hat, die matches-Zusicherung im
-- Abschnitt "Form und Rechte" oben.
--
-- WAS HIER NICHT GEMESSEN WIRD, und das gehoert ausdruecklich hierher: dass
-- die Sperre im Bearbeitungsmodus eine GLEICHZEITIGE Loeschung wirklich
-- anhaelt. Nebenlaeufigkeit ist in einer db query-Sitzung nicht nachstellbar —
-- es gibt genau eine Verbindung, und eine zweite Transaktion, die im selben
-- Augenblick loescht, laesst sich von hier aus nicht oeffnen. Der Fall unten
-- stellt den Wettlauf deshalb NACHEINANDER her: erst loeschen, dann
-- bearbeiten.
--
-- Dass die Sperre auch im echten Wettlauf traegt, folgt aus dem SPERRPAAR DER
-- BEIDEN FUNKTIONEN und nicht aus einer Messung: for no key update hier
-- (20260904090000) gegen das for update, das artikel_loeschen nimmt
-- (20260904070000) — die beiden konfligieren. Das ANDERE Paar, for update
-- gegen das for key share eines Fremdschluessel-Inserts, gehoert zum Wettlauf
-- mit kassieren und steht weiter oben bei den Strukturzusicherungen zu
-- artikel_loeschen; hier waere es das falsche Argument.
--
-- Und anders als bei artikel_loeschen steht hier KEINE Strukturzusicherung
-- auf dem Rumpf. Dort belegt der Positionsvergleich eine REIHENFOLGE zwischen
-- zwei Anweisungen, die sich sonst nirgends zeigt; hier waere nur die
-- Anwesenheit eines `for no key update` zu belegen, und dafuer ist der
-- Verhaltensfall unten — SK071 auf einen geloeschten Artikel — die staerkere
-- Probe: Er faellt auch bei einer Fassung, die zwar sperrt, aber das Ergebnis
-- nicht auswertet.
-- ---------------------------------------------------------------------------

do $bearbeitung_anlegen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000066',
      p_bezeichnung  => 'zzz-test-Bearbeitung Weg',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 500);
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_anlegen', code);
end
$bearbeitung_anlegen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_anlegen'), 'ok',
  'der Artikel des Bearbeitungsfalls entsteht zunaechst ganz gewoehnlich');

do $bearbeitung_wegloeschen$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_loeschen('22222222-2222-4222-8222-000000000066');
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_wegloeschen', code);
end
$bearbeitung_wegloeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_wegloeschen'), 'ok',
  'und faellt dann weg — das zweite Geraet, das dem offenen Formular zuvorkommt');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000066'),
  0::bigint,
  'er ist wirklich weg, bevor der Bearbeitungsfall beginnt — sonst pruefte der Fall nichts');

do $bearbeitung_geloescht$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000066',
      p_bezeichnung  => 'zzz-test-Bearbeitung Weg',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => true,
      p_preis_cent   => 500);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_geloescht', code);
end
$bearbeitung_geloescht$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_geloescht'), 'SK071',
  'das Bearbeitungsformular auf einen geloeschten Artikel wird mit SK071 abgewiesen — derselbe Code und derselbe Satz wie in artikel_loeschen');

-- DIE DREI ZAEHLUNGEN GEHOEREN ZUM BEFUND N1, und zwar als ENDZUSTAND. Ohne
-- p_bearbeitung stuende hier ueberall 1: der Artikel still wieder da, seine
-- Bestandszeile frisch auf 0, sein Preisstand neu. Was sie zusichern, ist
-- also: Der Aufruf hat nichts hinterlassen, und die Funktion hat den Fehler
-- nicht verschluckt.
--
-- WAS SIE NICHT ZUSICHERN, obwohl es naheliegt: die Reihenfolge IM RUMPF. Eine
-- Fassung, die erst einfuegt und dann wirft, faengt keine der drei — der
-- DO-Block mit exception-Zweig oeffnet eine eigene Untertransaktion (siehe
-- README.md in diesem Ordner) und nimmt jede Einfuegung zusammen mit der
-- Ausnahme zurueck; in Produktion tut die Ausnahme dasselbe mit dem ganzen
-- Aufruf. Der Endzustand waere derselbe. Fuer die Reihenfolge gaebe es nur
-- eine Strukturzusicherung auf dem Rumpf, und warum hier keine steht, sagt
-- der Kopfkommentar dieses Abschnitts.
insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000066'),
  0::bigint,
  'es gibt danach keinen Artikel mit dieser Kennung — er ist NICHT still neu entstanden');

insert into tap (zeile) select is(
  (select count(*) from public.artikel_bestand where artikel_id = '22222222-2222-4222-8222-000000000066'),
  0::bigint,
  'keine Bestandszeile');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position where artikel_id = '22222222-2222-4222-8222-000000000066'),
  0::bigint,
  'und keinen Preisstand');

-- DER HEUTIGE VERTRAG BLEIBT. p_bearbeitung => false ist das Anlegen, und
-- Anlegen heisst weiterhin: Die Zeile muss nicht schon dastehen.
do $bearbeitung_falsch$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000066',
      p_bezeichnung  => 'zzz-test-Bearbeitung Weg',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => false,
      p_preis_cent   => 500);
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_falsch', code);
end
$bearbeitung_falsch$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_falsch'), 'ok',
  'derselbe Aufruf mit p_bearbeitung => false legt an — der heutige Vertrag des Anlegens bleibt unangetastet');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000066'),
  1::bigint,
  'und der Artikel steht wieder da');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position where artikel_id = '22222222-2222-4222-8222-000000000066'),
  1::bigint,
  'mit genau einem Preisstand — die Kaskade des Loeschens hatte den alten weggeraeumt');

-- UND p_bearbeitung => true AUF EINER VORHANDENEN ZEILE GEHT DURCH. Ohne
-- diese Zusicherung bliebe eine Fassung gruen, die im Bearbeitungsmodus IMMER
-- SK071 wirft — jedes Speichern aus dem Bearbeitungsformular waere kaputt,
-- und keine Zeile oben faellt darauf.
--
-- Derselbe Preis wie eben, also haengt kein zweiter Stand an: Das ist der
-- Zweig `v_letzter is distinct from p_preis_cent` weiter oben, hier nur
-- mitgenommen, damit die Zaehlung darunter eindeutig bleibt.
do $bearbeitung_vorhanden$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id     => '22222222-2222-4222-8222-000000000066',
      p_bezeichnung    => 'zzz-test-Bearbeitung Weg',
      p_kategorie_id   => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung    => true,
      p_mindestbestand => 7,
      p_preis_cent     => 500);
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_vorhanden', code);
end
$bearbeitung_vorhanden$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_vorhanden'), 'ok',
  'p_bearbeitung => true auf einer vorhandenen Zeile geht durch — der Regelfall des Bearbeitungsformulars');

insert into tap (zeile) select is(
  (select a.mindestbestand from public.artikel a
    where a.id = '22222222-2222-4222-8222-000000000066'),
  7,
  'und aendert den Artikel wirklich — der do-update-Zweig greift auch im Bearbeitungsmodus');

insert into tap (zeile) select is(
  (select count(*) from public.preisliste_position where artikel_id = '22222222-2222-4222-8222-000000000066'),
  1::bigint,
  'der unveraenderte Preis haengt dabei keinen zweiten Stand an');

-- NULL IST FAIL-CLOSED (Ruling R81). `if p_bearbeitung then` allein naehme ein
-- ausdrueckliches SQL-NULL still als false und waehlte den Anlegepfad — genau
-- den, den dieser Parameter schliessen soll. Der TypeScript-Client kann das
-- nicht senden (Pflichtfeld ohne Vorgabe), aber die einzige
-- vertrauenswuerdige Schicht ist die Datenbank, und die Guard-Doktrin dieses
-- Projekts heisst NULL zuerst. SK070 und nicht SK071: Der Auftrag ist
-- unbrauchbar, es geht nicht um einen unbekannten Artikel (dieselbe Gruppe
-- wie die fehlende Kennung oben und wie bestand_korrigieren, Ruling R44).
--
-- Eigene Kennung, damit die Zaehlung darunter etwas aussagt: ...66 steht seit
-- dem Fall darueber wieder da.
do $bearbeitung_null$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000067',
      p_bezeichnung  => 'zzz-test-Bearbeitung NULL',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_bearbeitung  => null::boolean,
      p_preis_cent   => 500);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bearbeitung_null', code);
end
$bearbeitung_null$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bearbeitung_null'), 'SK070',
  'p_bearbeitung => null wird mit SK070 abgewiesen — ein unbekannter Modus faellt nicht still auf Anlegen zurueck (R81)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000067'),
  0::bigint,
  'und es entsteht kein Artikel — genau der Pfad, den ein stilles false geoeffnet haette');

-- OHNE MODUS GIBT ES DIE FUNKTION NICHT (Ruling R98). 20260904090000 gab
-- p_bearbeitung die Vorgabe false — wer den Parameter wegliess (psql, ein
-- Skript, eine spaetere Maske, curl), bekam still den Anlegepfad und damit
-- Befund N1 zurueck. Die Vorgabe ist seit 20260905010000 weg, der Parameter
-- steht an vierter Stelle bei den uebrigen Pflichtparametern. Ein Aufruf ohne
-- Modus trifft deshalb keine Funktion mehr: 42883 in Postgres, PGRST202 ueber
-- PostgREST. Das ist der Unterschied zu NULL darueber — NULL ist ein
-- unbrauchbarer Auftrag (SK070), ein fehlender Modus ist gar kein Auftrag.
--
-- Eigene Kennung ...68, damit die Zaehlung darunter etwas aussagt.
do $ohne_modus$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id   => '22222222-2222-4222-8222-000000000068',
      p_bezeichnung  => 'zzz-test-Ohne Modus',
      p_kategorie_id => '11111111-1111-4111-8111-000000000051',
      p_preis_cent   => 500);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_modus', code);
end
$ohne_modus$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ohne_modus'), '42883',
  'ohne p_bearbeitung gibt es die Funktion nicht — 42883 statt eines stillen Anlegens (R98)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000068'),
  0::bigint,
  'und es ist kein Artikel entstanden');

-- ---------------------------------------------------------------------------
-- Die Rolle ADMIN (M7) — derselbe Rang-statt-Gleichheit-Guard wie oben
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $admin_loeschen$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('admin_loeschen',
      public.artikel_loeschen('22222222-2222-4222-8222-000000000065'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('admin_loeschen', code);
end
$admin_loeschen$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'admin_loeschen'), 'ok',
  'eine Adminnutzerin darf ebenso loeschen — der Guard vergleicht Rang, nicht Gleichheit (M7)');

insert into tap (zeile) select is(
  (select count(*) from public.artikel where id = '22222222-2222-4222-8222-000000000065'),
  0::bigint, 'ihr Artikel ist weg');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
