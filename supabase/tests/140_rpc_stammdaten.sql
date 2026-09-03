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
  array['uuid', 'text', 'uuid', 'text', 'integer', 'integer', 'integer',
        'integer', 'boolean', 'integer'],
  'public.artikel_speichern existiert mit der geplanten Signatur');

insert into tap (zeile) select has_function('public', 'einkaufspreise',
  array[]::text[],
  'public.einkaufspreise existiert ohne Parameter');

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
    'public.artikel_speichern(uuid,text,uuid,text,integer,integer,integer,integer,boolean,integer)',
    'EXECUTE'),
  'authenticated darf artikel_speichern aufrufen');

insert into tap (zeile) select ok(
  not has_function_privilege('anon',
    'public.artikel_speichern(uuid,text,uuid,text,integer,integer,integer,integer,boolean,integer)',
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
-- SK014: die Kennung fehlt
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
  (select wert from befund where schluessel = 'ohne_kennung'), 'SK014',
  'ein Aufruf ohne Artikelkennung wird mit SK014 abgewiesen — nicht als 23502 aus dem Insert');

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
-- Dieser Abschnitt steht ABSICHTLICH am Dateiende: Er hebt Annas Rolle, und
-- keine Zusicherung danach baut noch auf ihr. Wer hier etwas einfuegt, muss
-- die Rolle vorher zuruecksetzen.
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

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
