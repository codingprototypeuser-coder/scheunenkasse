-- ---------------------------------------------------------------------------
-- public.bon_stornieren — der Storno (F-14).
--
-- WORAN DIESE DATEI SCHEITERN KOENNTE, OHNE ETWAS ZU MELDEN: Bucht dasselbe
-- Profil das Original, das spaeter storniert, sind die Faelle "nutzer_id ist
-- der Stornierende" (Bon und Bestandsbewegung) TAUTOLOGISCH wahr — beide Werte
-- waeren ohnehin dieselben, und eine Mutation, die den falschen Wert eintraegt,
-- bliebe gruen. Deshalb traegt das Original BERNDS Profil und storniert wird
-- unter ANNA. Das Original entsteht unmittelbar als Eigentuemer und nicht ueber
-- public.kassieren: Der Unveraenderlichkeitstrigger weist nur update, delete
-- und truncate ab, ein insert ist erlaubt — und Bernd bleibt so ueber die ganze
-- Datei gesperrt, was der SK001-Fall braucht.
--
-- ZWEI ORIGINALE, WEIL bon_hoechstens_ein_storno zu einem Original keinen
-- zweiten Gegenbon zulaesst: eines fuer den Verwalter-Storno, eines fuer den
-- Admin-Storno. Sie fuehren VERSCHIEDENE Artikel — das ist das
-- unterscheidende Merkmal, mit dem die Lesefaelle zur Bestandsbewegung ihre
-- Zeile ueber Artikel und Typ finden und NICHT ueber den Beleg. Ueber den
-- Beleg gesucht naehme die Mutation, die den Beleg verstellt, sie alle mit,
-- und der Fall "ihr Beleg ist der Gegenbon" isolierte nichts mehr.
--
-- DIE BONNUMMERN KOMMEN AUS private.naechste_bonnummer und sind niemals frei
-- gewaehlt: bon_nummer_je_jahr gilt gegen die echten Bons in dev. Gezogen
-- werden sie VERSCHRAENKT — fremder Bon, Original A, Gegenbon A (von der
-- Funktion), Original B, Gegenbon B (von der Funktion). Wer erst beide
-- Originale anlegt, bekommt A=n, B=n+1, Gegenbon A=n+2, und der Fall
-- "Original + 1" waere rot, ohne dass etwas kaputt waere.
--
-- ALLE ZEITPUNKTE SIND RELATIV ZU now(). bon_stornieren zieht ein
-- Sieben-Tage-Fenster gegen now(); ein absoluter Zeitstempel liesse diese Datei
-- sieben Tage nach dem Schreiben schlagartig scheitern. Siehe README.md,
-- "Zeitangaben in Testdaten".
--
-- JEDER ROLLENGEBUNDENE AUFRUF STEHT IN EINEM DO-BLOCK MIT exception-ZWEIG,
-- auch die Erfolgsfaelle, und die Zusicherung folgt danach ausserhalb der
-- Rolle. Kein throws_ok, kein lives_ok: Diese Faelle brauchen
-- `set local role authenticated`, und unter dieser Rolle scheiterte ein
-- `insert into tap` mit 42501 — tap gehoert der Login-Rolle und liegt in
-- pg_temp. In den DO-Bloecken stehen deshalb auch LITERALE Kennungen und keine
-- Nachschlaege in `kennung`.
--
-- DIE KENNUNGEN AUF EINEN BLICK (sie stehen unten literal in den DO-Bloecken):
--
--   Artikel  22222222-2222-4222-8222-0000000001..
--     61 Pils  Startbestand 40, Original A     62 Cola  Startbestand 10, Original A
--     63 Saft  Startbestand 12, Original B
--
--   Bon  88888888-8888-4888-8888-0000000001..
--     60 fremder, gewoehnlicher Bon            61 Original A    62 Gegenbon A
--     63 Original B                            64 Gegenbon B
--     65 zweite Kennung gegen Original A       70..79 nie gebuchte Kennungen
--     f0 existiert NICHT
--
-- Form und Rollensimulation: siehe README.md in diesem Ordner.
-- ---------------------------------------------------------------------------

begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table kennung (name text primary key, id uuid);
insert into kennung values
  ('kategorie',     '11111111-1111-4111-8111-000000000160'),
  ('pils',          '22222222-2222-4222-8222-000000000161'),
  ('cola',          '22222222-2222-4222-8222-000000000162'),
  ('saft',          '22222222-2222-4222-8222-000000000163'),
  ('standardliste', '44444444-4444-4444-8444-000000000001'),
  ('vorbereitung',  '55555555-5555-4555-8555-000000000160'),
  ('bon_fremd',     '88888888-8888-4888-8888-000000000160'),
  ('original_a',    '88888888-8888-4888-8888-000000000161'),
  ('gegenbon_a',    '88888888-8888-4888-8888-000000000162'),
  ('original_b',    '88888888-8888-4888-8888-000000000163'),
  ('gegenbon_b',    '88888888-8888-4888-8888-000000000164');

-- Anna kassiert nie in dieser Datei; sie storniert. Bernd bucht die Originale
-- und bleibt gesperrt.
create temporary table profil (name text primary key, id uuid);
insert into profil
select 'anna', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'anna.tresen@example.org';
insert into profil
select 'bernd', np.id from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'bernd.gesperrt@example.org';

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Storno');

-- einkaufspreis_cent ist gesetzt und von einzelpreis_cent VERSCHIEDEN: Ein
-- NULL-Einstandspreis machte den Fall "einstandspreis_cent unveraendert
-- uebernommen" zu einem Vergleich NULL gegen NULL, den pgTAP bestehen laesst.
insert into public.artikel (id, bezeichnung, kategorie_id, einkaufspreis_cent)
values ((select id from kennung where name = 'pils'), 'zzz-test-Storno Pils',
        (select id from kennung where name = 'kategorie'), 80),
       ((select id from kennung where name = 'cola'), 'zzz-test-Storno Cola',
        (select id from kennung where name = 'kategorie'), 60),
       ((select id from kennung where name = 'saft'), 'zzz-test-Storno Saft',
        (select id from kennung where name = 'kategorie'), 70);

insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent, gueltig_ab)
select (select id from kennung where name = 'standardliste'), k.id, p.preis,
       now() - interval '30 days'
  from (values ('pils', 350), ('cola', 330), ('saft', 300)) as p(name, preis)
  join kennung k on k.name = p.name;

-- Der Startbestand entsteht ueber EINEN vorbereitenden Korrekturvorgang und
-- nicht ueber einen Verkauf: Ohne ihn haette der Fall "Bestand wieder auf dem
-- Wert von vor dem Verkauf" gar keinen Wert, gegen den er vergleichen koennte.
insert into public.bestandskorrektur (id, nutzer_id, kommentar)
values ((select id from kennung where name = 'vorbereitung'),
        (select id from profil where name = 'anna'),
        'zzz-test-Startbestaende fuer den Storno-Testaufbau');

insert into public.bestand_bewegung
  (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
select k.id, m.menge, 'korrektur',
       (select id from kennung where name = 'vorbereitung'),
       (select id from profil where name = 'anna')
  from (values ('pils', 40), ('cola', 10), ('saft', 12)) as m(name, menge)
  join kennung k on k.name = m.name;

-- Ergebnisse und Fehlercodes wandern ueber temporaere Tabellen MIT Grant: Was
-- unter `set local role authenticated` entsteht, laesst sich sonst nicht nach
-- `tap` schreiben — tap gehoert der Login-Rolle.
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;

-- ---------------------------------------------------------------------------
-- Der dritte, gewoehnliche Bon. Er ist das Ziel der Mutation, die den Beleg
-- der Bestandsbewegung verstellt, und zugleich die "fremde Kennung" der
-- Faelle 18 und 19. Ohne Positionen ist er zulaessig: bon_vollstaendig ist
-- aufgeschoben und feuert vor dem rollback nie.
--
-- Er zieht seine Nummer ZUERST, damit Original A und sein Gegenbon
-- unmittelbar aufeinander folgen.
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                        zahlart, kassiert_am)
values ((select id from kennung where name = 'bon_fremd'),
        private.naechste_bonnummer(private.bon_jahr(now() - interval '2 hours')),
        (select id from profil where name = 'anna'),
        (select id from kennung where name = 'standardliste'),
        0, 'bargeld', now() - interval '2 hours');

-- ---------------------------------------------------------------------------
-- Original A: 2 Pils zu 350 und 1 Cola zu 330, gebucht von BERND.
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                        zahlart, kassiert_am)
values ((select id from kennung where name = 'original_a'),
        private.naechste_bonnummer(private.bon_jahr(now() - interval '2 hours')),
        (select id from profil where name = 'bernd'),
        (select id from kennung where name = 'standardliste'),
        1030, 'bargeld', now() - interval '2 hours');

insert into public.bon_position
  (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'original_a'),
        (select id from kennung where name = 'pils'), 2, 350, 80),
       ((select id from kennung where name = 'original_a'),
        (select id from kennung where name = 'cola'), 1, 330, 60);

insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ((select id from kennung where name = 'pils'), -2, 'verkauf',
        (select id from kennung where name = 'original_a'),
        (select id from profil where name = 'bernd')),
       ((select id from kennung where name = 'cola'), -1, 'verkauf',
        (select id from kennung where name = 'original_a'),
        (select id from profil where name = 'bernd'));

-- ---------------------------------------------------------------------------
-- Form und Rechte (Faelle 1 bis 4)
--
-- Die beiden Rechtefaelle stehen als function_privs_are und NICHT als
-- has_function_privilege: Letzteres wirft gegen eine noch nicht existierende
-- Funktion 42883, und roh abgesetzt risse das die Transaktion der ganzen Datei
-- ab — der rote Lauf, auf dem diese Aufgabe steht, waere verloren. pgTAP faengt
-- die fehlende Funktion in function_privs_are ab und liefert ein sauberes
-- not ok.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select has_function('public', 'bon_stornieren',
  array['uuid', 'uuid', 'boolean', 'timestamp with time zone'],
  'public.bon_stornieren existiert mit der geplanten Signatur');

insert into tap (zeile) select is_definer('public', 'bon_stornieren',
  array['uuid', 'uuid', 'boolean', 'timestamp with time zone'],
  'sie ist security definer — sonst kaeme sie an keine Buchungstabelle');

-- Die zweite Haelfte des Paares, in der Form der vier anderen RPC-Testdateien
-- (100, 130, 140, 150). is_definer allein sichert die GEFAEHRLICHE Haelfte zu:
-- Faellt `set search_path = ''` weg, bleibt die Funktion security definer und
-- jede andere Zusicherung dieser Datei gruen. ok() und nicht is(): proconfig
-- ist NULL, sobald gar keine set-Klausel dasteht, und `NULL @> array[...]`
-- ergibt NULL — was pgTAP in ok() als Fehlschlag zaehlt.
insert into tap (zeile) select ok(
  (select p.proconfig @> array['search_path=""'] from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'bon_stornieren'),
  'und setzt search_path = '''' — bei security definer ist das nicht optional');

insert into tap (zeile) select function_privs_are('public', 'bon_stornieren',
  array['uuid', 'uuid', 'boolean', 'timestamp with time zone'],
  'anon', array[]::text[],
  'anon darf sie nicht aufrufen — Postgres vergibt execute per Vorgabe an PUBLIC, das revoke ist Pflicht');

insert into tap (zeile) select function_privs_are('public', 'bon_stornieren',
  array['uuid', 'uuid', 'boolean', 'timestamp with time zone'],
  'authenticated', array['EXECUTE'],
  'authenticated darf sie aufrufen');

-- ---------------------------------------------------------------------------
-- Fall 5: der GESPERRTE VERWALTER bekommt SK001, nicht SK002.
--
-- Bernd bekommt die Rolle verwalter UND bleibt deaktiviert. Beide Haelften
-- sind noetig: Die Rolle WAERE ausreichend, gesperrt ist er trotzdem —
-- private.aktuelle_rolle() liefert NULL. Ohne `rolle = 'verwalter'`
-- unterschiede der Fall SK001 nicht von SK002 und belegte den zweistufigen
-- Guard nicht.
--
-- Er wird danach NICHT aktiviert: Er ist der Kassierer der Originale, und
-- gerade dass er das Kassenbuch nicht selbst bedient, macht die Faelle
-- "nutzer_id ist der Stornierende" pruefbar.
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
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000170'::uuid,
      '88888888-8888-4888-8888-000000000161'::uuid,
      true, now());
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

-- ---------------------------------------------------------------------------
-- Fall 6: die Rolle benutzer reicht nicht. Anna traegt im Seed benutzer.
-- ---------------------------------------------------------------------------

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000171'::uuid,
      '88888888-8888-4888-8888-000000000161'::uuid,
      true, now());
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
  'ein Benutzer ruft bon_stornieren und wird mit SK002 abgewiesen — die Rolle reicht nicht');

-- ---------------------------------------------------------------------------
-- Ab hier: die VERWALTERIN. Fall 7 ist zugleich die Buchung, aus der die
-- Lesefaelle 20 bis 33 ihre Zeilen holen.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $verwalter$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('storno_a', public.bon_stornieren(
      '88888888-8888-4888-8888-000000000162'::uuid,
      '88888888-8888-4888-8888-000000000161'::uuid,
      true, now()));
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('storno_a', code);
end
$verwalter$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'storno_a'), 'kein Fehler',
  'eine Verwalterin storniert einen Bon');

-- ---------------------------------------------------------------------------
-- Original B: 3 Saft zu 300, ebenfalls von BERND gebucht. Er entsteht ERST
-- JETZT, damit der Jahreszaehler verschraenkt gezogen wird und Gegenbon A die
-- Nummer von Original A plus eins traegt.
--
-- Er fuehrt einen ANDEREN Artikel als Original A. Das ist das unterscheidende
-- Merkmal, mit dem die Lesefaelle zur Bestandsbewegung ihre Zeile ueber
-- Artikel und Typ finden koennen, ohne den Beleg zu benutzen.
-- ---------------------------------------------------------------------------

insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                        zahlart, kassiert_am)
values ((select id from kennung where name = 'original_b'),
        private.naechste_bonnummer(private.bon_jahr(now() - interval '2 hours')),
        (select id from profil where name = 'bernd'),
        (select id from kennung where name = 'standardliste'),
        900, 'bargeld', now() - interval '2 hours');

insert into public.bon_position
  (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
values ((select id from kennung where name = 'original_b'),
        (select id from kennung where name = 'saft'), 3, 300, 70);

insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
values ((select id from kennung where name = 'saft'), -3, 'verkauf',
        (select id from kennung where name = 'original_b'),
        (select id from profil where name = 'bernd'));

-- ---------------------------------------------------------------------------
-- Faelle 9 bis 11: die drei Pflichtkennungen, jede einzeln.
--
-- Die NULLs sind TYPISIERT. Ein untypisiertes NULL ist die Vorlage fuer 42725,
-- sobald je eine zweite Ueberladung entsteht — im Projekt schon einmal
-- repariert.
-- ---------------------------------------------------------------------------

do $null_gegenbon$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      null::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('null_gegenbon', code);
end
$null_gegenbon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'null_gegenbon'), 'SK014',
  'ohne Gegenbonkennung SK014 — ein NULL erreichte sonst den Insert und kaeme als englisches 23502 an');

do $null_bon$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000173'::uuid,
      null::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('null_bon', code);
end
$null_bon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'null_bon'), 'SK014',
  'ohne Kennung des Originals ebenso SK014');

do $null_bargeld$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000174'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      null::boolean, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('null_bargeld', code);
end
$null_bargeld$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'null_bargeld'), 'SK014',
  'und ohne die Angabe "Geld zurueck" auch — bon_storno_angaben macht sie am Gegenbon zur Pflicht');

-- ---------------------------------------------------------------------------
-- Faelle 12 bis 14: der Stornozeitpunkt, dreiteilig.
-- ---------------------------------------------------------------------------

do $zeit_null$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000175'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      true, null::timestamptz);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('zeit_null', code);
end
$zeit_null$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeit_null'), 'SK030',
  'ein fehlender Stornozeitpunkt ergibt SK030 — er faellt sonst durch beide Fenstervergleiche hindurch');

do $zeit_voraus$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000176'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      true, now() + interval '10 minutes');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('zeit_voraus', code);
end
$zeit_voraus$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeit_voraus'), 'SK030',
  'ein Zeitpunkt zehn Minuten voraus ebenso — die Uhr des Geraets geht vor');

do $zeit_alt$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000177'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      true, now() - interval '8 days');
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('zeit_alt', code);
end
$zeit_alt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zeit_alt'), 'SK030',
  'und einer acht Tage zurueck auch — das Fenster ist sieben Tage breit');

-- ---------------------------------------------------------------------------
-- Faelle 15 bis 19: was sich nicht stornieren laesst, und die Kennung, die
-- zu einem anderen Vorgang gehoert.
-- ---------------------------------------------------------------------------

do $bon_unbekannt$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000178'::uuid,
      '88888888-8888-4888-8888-0000000001f0'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('bon_unbekannt', code);
end
$bon_unbekannt$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'bon_unbekannt'), 'SK019',
  'ein unbekannter Bon laesst sich nicht stornieren — SK019');

do $ziel_gegenbon$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000179'::uuid,
      '88888888-8888-4888-8888-000000000162'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('ziel_gegenbon', code);
end
$ziel_gegenbon$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'ziel_gegenbon'), 'SK019',
  'ein Gegenbon ist kein Ziel — sonst entstuende eine positive Summe an einer Zeile mit storniert_bon_id');

do $zweite_kennung$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000165'::uuid,
      '88888888-8888-4888-8888-000000000161'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('zweite_kennung', code);
end
$zweite_kennung$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'zweite_kennung'), 'SK018',
  'eine zweite Kennung gegen dasselbe Original ergibt SK018 mit deutschem Satz, nicht 23505 aus dem Index');

do $kennung_gleich$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000160'::uuid,
      '88888888-8888-4888-8888-000000000160'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('kennung_gleich', code);
end
$kennung_gleich$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kennung_gleich'), 'SK014',
  'traegt die Gegenbonkennung versehentlich die des Originals, kommt SK014 — nicht "bereits gebucht" mit den Werten des Originals');

do $kennung_fremd$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(
      '88888888-8888-4888-8888-000000000160'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      true, now());
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('kennung_fremd', code);
end
$kennung_fremd$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'kennung_fremd'), 'SK014',
  'eine Gegenbonkennung, die einen fremden gewoehnlichen Bon benennt, ergibt SK014');

-- ---------------------------------------------------------------------------
-- Faelle 20 bis 30: was der Storno geschrieben hat. Gelesen wird als
-- Eigentuemer, ausserhalb jeder Rolle.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select b.summe_cent from public.bon b
    where b.id = '88888888-8888-4888-8888-000000000162'), -1030,
  'der Gegenbon traegt die negative Summe des Originals');

-- ZWEI STUNDEN IM JAHR IST DIESER FALL ZU RECHT ROT, und dann liegt die
-- Funktion richtig und die Erwartung dieses Tests falsch: Das Original traegt
-- kassiert_am = now() - interval '2 hours', der Storno now(). Zwischen 0:00 und
-- 2:00 Uhr Berliner Zeit am 1. Januar fallen beide in VERSCHIEDENE
-- private.bon_jahr-Werte, der Gegenbon zieht aus dem Zaehler des neuen Jahres,
-- und "Original plus eins" stimmt nicht mehr. Wer das am Neujahrsmorgen sieht,
-- sucht bitte NICHT in public.bon_stornieren. Die Zeitpunkte bleiben relativ zu
-- now(), wie README.md ("Zeitangaben in Testdaten") es verlangt — ein
-- absoluter Zeitstempel braeche die Datei nicht zwei Stunden lang, sondern
-- dauerhaft.
insert into tap (zeile) select is(
  (select g.nummer from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162'),
  (select o.nummer + 1 from public.bon o
    where o.id = '88888888-8888-4888-8888-000000000161'),
  'seine Nummer stammt aus demselben Jahreszaehler — Original plus eins');

insert into tap (zeile) select is(
  (select g.preisliste_id::text || '/' || g.zahlart::text from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162'),
  (select o.preisliste_id::text || '/' || o.zahlart::text from public.bon o
    where o.id = '88888888-8888-4888-8888-000000000161'),
  'preisliste_id und zahlart kommen vom Original und sind nicht neu bestimmt');

insert into tap (zeile) select is(
  (select g.nutzer_id from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162'),
  (select id from profil where name = 'anna'),
  'nutzer_id ist die STORNIERENDE und nicht der Kassierer des Originals');

insert into tap (zeile) select is(
  (select g.storniert_bon_id::text || '/' || g.bargeld_zurueck::text from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162'),
  '88888888-8888-4888-8888-000000000161/true',
  'storniert_bon_id zeigt auf das Original, und bargeld_zurueck ist gesetzt');

-- kassiert_am ist der Zeitpunkt des STORNOS und nicht der des Originals. An
-- dieser Spalte zieht der Kassenabschluss seinen Zeitraum (bon_kassiert_am_idx,
-- 20260903030000_bon.sql:287-288); truege der Gegenbon den Zeitpunkt des
-- Originals, fiele er in dessen womoeglich bereits abgeschlossenen Zeitraum,
-- und die Zusage "der abgeschlossene Abschluss bleibt unberuehrt" braeche
-- still. Verglichen wird groesser-als und nicht auf Gleichheit: Der Aufruf
-- steht in einem DO-Block und uebergibt now(); der Vergleich trennt die beiden
-- Fixture-Zeitpunkte (zwei Stunden auseinander) zuverlaessig, ohne einen
-- absoluten Wert zu behaupten.
insert into tap (zeile) select ok(
  (select g.kassiert_am from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162')
  > (select o.kassiert_am from public.bon o
      where o.id = '88888888-8888-4888-8888-000000000161'),
  'sein kassiert_am ist der Zeitpunkt des STORNOS und nicht der des Originals — daran zieht der Abschluss seinen Zeitraum');

-- ---------------------------------------------------------------------------
-- Faelle 35 und 36: das ANTWORTOBJEKT des Erfolgsfalls.
--
-- Die Faelle 20 bis 24 lesen die geschriebene Zeile. Was der Client bekommt,
-- ist etwas anderes: ein jsonb, das die Funktion in Schritt 11 aus lokalen
-- Variablen baut. Ohne diese beiden Zusicherungen bestuende eine vertauschte
-- Bindung — 'nummer' an v_jahr statt an v_nummer — die ganze Datei, obwohl am
-- Tresen die falsche Bonnummer stuende.
--
-- Verglichen wird das GANZE Objekt gegen eines, das aus der geschriebenen
-- Gegenbon-Zeile gebaut ist: Genau das ist die Zusage der Funktion, und es
-- faengt jede Vertauschung, nicht nur die vorhergesehene. jsonb vergleicht
-- schluesselweise, die Reihenfolge spielt also keine Rolle.
--
-- bereits_gebucht bekommt seine EIGENE Zusicherung, obwohl es im Objekt schon
-- steckt: Auf dieses Feld verzweigt der Client, und ein rot gewordener
-- Objektvergleich sagt nicht, welches Feld es war.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select wert from ergebnis where schluessel = 'storno_a'),
  (select jsonb_build_object(
            'gegenbon_id',      g.id,
            'nummer',           g.nummer,
            'jahr',             g.jahr,
            'summe_cent',       g.summe_cent,
            'preisliste_id',    g.preisliste_id,
            'nachtraeglich',    g.nachtraeglich,
            'storniert_bon_id', g.storniert_bon_id,
            'bargeld_zurueck',  g.bargeld_zurueck,
            'bereits_gebucht',  false)
     from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000162'),
  'die Antwort des Erfolgsfalls beschreibt Feld fuer Feld die Zeile, die gerade geschrieben wurde');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'storno_a'), false,
  'und sie meldet bereits_gebucht = false — auf dieses Feld verzweigt der Client');

insert into tap (zeile) select results_eq(
  $q$select bp.artikel_id, bp.menge, bp.einzelpreis_cent
       from public.bon_position bp
      where bp.bon_id = '88888888-8888-4888-8888-000000000162'
      order by bp.artikel_id$q$,
  $q$values ('22222222-2222-4222-8222-000000000161'::uuid, -2, 350),
            ('22222222-2222-4222-8222-000000000162'::uuid, -1, 330)$q$,
  'die Positionen sind gespiegelt: menge negativ, einzelpreis_cent gleich');

insert into tap (zeile) select is(
  (select bp.einstandspreis_cent from public.bon_position bp
    where bp.bon_id = '88888888-8888-4888-8888-000000000162'
      and bp.artikel_id = '22222222-2222-4222-8222-000000000161'), 80,
  'einstandspreis_cent ist unveraendert uebernommen und nicht neu nachgeschlagen (F-62)');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000161'), 40,
  'der Bestand steht wieder auf dem Wert von vor dem Verkauf');

insert into tap (zeile) select results_eq(
  $q$select bb.artikel_id, bb.typ, bb.menge
       from public.bestand_bewegung bb
      where bb.typ = 'storno'
        and bb.artikel_id in ('22222222-2222-4222-8222-000000000161',
                              '22222222-2222-4222-8222-000000000162')
      order by bb.artikel_id$q$,
  $q$values ('22222222-2222-4222-8222-000000000161'::uuid, 'storno'::public.bestand_typ, 2),
            ('22222222-2222-4222-8222-000000000162'::uuid, 'storno'::public.bestand_typ, 1)$q$,
  'die Bewegungen tragen typ = storno und positive Menge — storno ist kein positiver verkauf (F-61)');

insert into tap (zeile) select is(
  (select bb.bon_id from public.bestand_bewegung bb
    where bb.artikel_id = '22222222-2222-4222-8222-000000000161'
      and bb.typ = 'storno'),
  '88888888-8888-4888-8888-000000000162'::uuid,
  'ihr Beleg ist der GEGENBON und nicht das Original');

insert into tap (zeile) select is(
  (select bb.nutzer_id from public.bestand_bewegung bb
    where bb.artikel_id = '22222222-2222-4222-8222-000000000161'
      and bb.typ = 'storno'),
  (select id from profil where name = 'anna'),
  'ihre nutzer_id ist die Stornierende — ueber sie laesst sich zuordnen, wer die Bestandsaenderung veranlasst hat (F-31)');

-- ---------------------------------------------------------------------------
-- Faelle 31 bis 33: der Wiederholungsweg. Der zweite Aufruf traegt dieselbe
-- Kennung und ABSICHTLICH das andere bargeld_zurueck: Ein Vergleich, der nur
-- bereits_gebucht prueft, saehe eine stillschweigend geaenderte Buchung nicht.
-- ---------------------------------------------------------------------------

do $wiederholung$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('wiederholung', public.bon_stornieren(
      '88888888-8888-4888-8888-000000000162'::uuid,
      '88888888-8888-4888-8888-000000000161'::uuid,
      false, now()));
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('wiederholung', code);
end
$wiederholung$;

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht') from ergebnis where schluessel = 'wiederholung')
    || '/' ||
  (select count(*)::text from public.bon
    where storniert_bon_id = '88888888-8888-4888-8888-000000000161'),
  'true/1',
  'der zweite Aufruf meldet bereits_gebucht = true, und es steht genau EIN Gegenbon da — nachgezaehlt, nicht erschlossen');

insert into tap (zeile) select is(
  (select count(*) from public.bestand_bewegung bb
    where bb.typ = 'storno'
      and bb.artikel_id = '22222222-2222-4222-8222-000000000161'), 1::bigint,
  'der Bestand hat sich dabei EINMAL bewegt und nicht zweimal');

insert into tap (zeile) select is(
  (select (wert ->> 'bargeld_zurueck')::boolean from ergebnis where schluessel = 'wiederholung'), true,
  'und der zweite Aufruf mit anderem bargeld_zurueck liefert den ALTEN Wert — die Wiederholung bucht nicht um');

-- ---------------------------------------------------------------------------
-- Fall 34: der Gegenbon ist ebenso unveraenderlich wie jede andere Buchung.
--
-- Eigener DO-Block, aber keine Rollensimulation: private.verweigere_aenderung
-- weist update auch dem Eigentuemer ab. Der Block steht da, damit der
-- geworfene SK090 nicht die Transaktion der ganzen Datei abbricht.
-- ---------------------------------------------------------------------------

do $gegenbon_update$
declare code text;
begin
  begin
    update public.bon set bargeld_zurueck = false
     where id = '88888888-8888-4888-8888-000000000162';
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  insert into befund values ('gegenbon_update', code);
end
$gegenbon_update$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'gegenbon_update'), 'SK090',
  'der Gegenbon laesst sich nicht nachtraeglich aendern — auch nicht vom Eigentuemer');

-- ---------------------------------------------------------------------------
-- Fall 8: die Rolle ADMIN (M7) — warum im Guard `<` steht und nicht
-- Ungleichheit. Ohne diesen Abschnitt bliebe ein Guard mit
-- `v_rolle <> 'verwalter'` in jeder anderen Zusicherung dieser Datei gruen —
-- und in Produktion bekaeme jede Adminnutzerin SK002 beim Stornieren.
--
-- Der Abschnitt steht am DATEIENDE, weil er Annas Rolle hebt und keine
-- Zusicherung danach noch auf ihr aufbaut.
-- ---------------------------------------------------------------------------

update public.nutzer_profil set rolle = 'admin'
 where auth_user_id = (select id from auth.users where email = 'anna.tresen@example.org');

do $admin$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('storno_b', public.bon_stornieren(
      '88888888-8888-4888-8888-000000000164'::uuid,
      '88888888-8888-4888-8888-000000000163'::uuid,
      false, now()));
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('storno_b', code);
end
$admin$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'storno_b'), 'kein Fehler',
  'eine Adminnutzerin darf ebenso stornieren — der Guard vergleicht Rang, nicht Gleichheit (M7)');

-- ---------------------------------------------------------------------------
-- Storno B ist der EINZIGE Aufruf der Datei mit bargeld_zurueck = false, und
-- ohne die naechsten zwei Faelle wird er ausser "kein Fehler" gar nicht
-- nachgelesen. Ein festverdrahtetes true ueberlebte dann jede andere
-- Zusicherung: Gegenbon A ist mit true gebucht, der Objektvergleich haelt
-- beide Seiten gegeneinander (und beide truegen das verdrahtete true), und der
-- Wiederholungsweg erwartet ausdruecklich true.
--
-- ZWEI Faelle, weil die Funktion den Wert an ZWEI Stellen fuehrt: einmal in
-- die Zeile (Schritt 9) und einmal in die Antwort des Erfolgsfalls
-- (Schritt 11, aus p_bargeld_zurueck und NICHT aus der geschriebenen Zeile).
-- Eine Verdrahtung an nur einer der beiden Stellen liesse die jeweils andere
-- Zusicherung gruen.
--
-- Was am Tresen daran haengt: bargeld_zurueck entscheidet, ob der Sollbestand
-- des Abends mitsinkt (F-50). Steht es faelschlich auf true, meldet der
-- Abschluss eine Kassendifferenz in Hoehe des Bons, die niemand erklaeren kann.
-- ---------------------------------------------------------------------------

insert into tap (zeile) select is(
  (select g.bargeld_zurueck from public.bon g
    where g.id = '88888888-8888-4888-8888-000000000164'), false,
  'der Storno als FEHLBUCHUNG traegt bargeld_zurueck = false — davon haengt der Sollbestand des Abschlusses ab (F-50)');

insert into tap (zeile) select is(
  (select (wert ->> 'bargeld_zurueck')::boolean from ergebnis where schluessel = 'storno_b'), false,
  'und seine Antwort meldet denselben Wert — sie baut aus dem Auftrag und darf ihn nicht durch einen festen ersetzen');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
