-- ---------------------------------------------------------------------------
-- Schreibrechte auf preisliste, preisliste_position, preisliste_uebersteuerung
-- (Etappe 10). Unabhaengig von jeder Policy, wie supabase/tests/README.md es
-- fuer Privilegien vorschreibt.
--
-- Danach die Rollensimulation: 'benutzer' (Anna) darf auf keiner der drei
-- Tabellen schreiben, 'verwalter' (Anna, fuer die Dauer eines Blocks
-- angehoben — in dev gibt es kein eigenes Verwalter-Testkonto, siehe
-- README.md "Die Testkonten in dev") auf preisliste und
-- preisliste_uebersteuerung schon, in preisliste_uebersteuerung aber NIE mit
-- einem fremden nutzer_id.
--
-- preisliste_position seit Spez 3.54 (Migration 20261201150000): Policy
-- preisliste_position_anlegen und Insert-Spaltenrecht sind fuer
-- authenticated entzogen. Festpreise schreibt nur noch
-- public.festpreise_speichern, die Normalen Preise public.artikel_speichern.
-- Die drei Direktinserts unten enden deshalb alle mit 42501, und zwar aus der
-- RECHTESCHICHT (kein Insert-Recht), nicht mehr aus der Policy. Dieselbe
-- Zahl 42501 hiess hier frueher "Policy lehnt ab" (Rolle benutzer,
-- Standardliste); sie belegt jetzt nur noch das fehlende Recht. Die
-- fachlichen Ablehnungen (SK002 fuer benutzer, SK142 fuer die Standardliste,
-- SK143 fuer eine ausgeblendete Liste) prueft 262 an festpreise_speichern.
-- ---------------------------------------------------------------------------

begin;
create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- Privilegienschicht.
insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste', 'INSERT'),
  'authenticated darf preisliste anlegen (Etappe 10)');
insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste', 'UPDATE'),
  'authenticated darf preisliste aendern (Etappe 10)');
insert into tap (zeile) select ok(
  has_table_privilege('authenticated', 'public.preisliste', 'DELETE'),
  'authenticated darf preisliste loeschen (Etappe 10, mit Sonderfall Standardliste unten)');

-- has_any_column_privilege prueft, ob IRGENDEINE Spalte das Privileg traegt,
-- und nimmt kein Spaltenargument entgegen — fuer eine bestimmte Spalte ist
-- has_column_privilege(user, table, column, privilege) das richtige Werkzeug.
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.preisliste', 'ist_standard', 'INSERT'),
  'ist_standard bleibt beim Anlegen ueber Spaltenrechte unschreibbar');
insert into tap (zeile) select ok(
  not has_column_privilege('authenticated', 'public.preisliste', 'ist_standard', 'UPDATE'),
  'ist_standard bleibt beim Aendern ueber Spaltenrechte unschreibbar');

insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_position', 'INSERT'),
  'authenticated darf preisliste_position NICHT direkt anlegen (Spez 3.54): Festpreise nur ueber '
  'festpreise_speichern, Normale Preise nur ueber artikel_speichern');
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_position', 'UPDATE'),
  'preisliste_position bleibt append-only: kein UPDATE');
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.preisliste_position', 'DELETE'),
  'preisliste_position bleibt append-only: kein DELETE');

insert into tap (zeile) select ok(
  has_any_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'INSERT'),
  'authenticated darf preisliste_uebersteuerung anlegen');
insert into tap (zeile) select ok(
  not has_any_column_privilege('authenticated', 'public.preisliste_uebersteuerung', 'UPDATE'),
  'preisliste_uebersteuerung bleibt append-only: kein UPDATE');
insert into tap (zeile) select ok(
  not has_table_privilege('authenticated', 'public.preisliste_uebersteuerung', 'DELETE'),
  'preisliste_uebersteuerung bleibt append-only: kein DELETE');

-- ---------------------------------------------------------------------------
-- Testdaten fuer die Rollensimulation: eine eigene Kategorie, ein eigener
-- Artikel und eine eigene, aktive Sonderliste. Direkt angelegt (also mit den
-- Rechten der Login-Rolle, nicht ueber die neuen Policies) — genau wie in
-- 020_preislisten.sql und 090_preisaufloesung.sql.
-- ---------------------------------------------------------------------------

create temporary table kennung (name text primary key, id uuid);
insert into kennung (name, id) values
  ('kategorie',   gen_random_uuid()),
  ('artikel',     gen_random_uuid()),
  ('sonderliste', gen_random_uuid());

insert into public.kategorie (id, bezeichnung)
values ((select id from kennung where name = 'kategorie'), 'zzz-test-Etappe10-Rechte-Kategorie');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id)
values ((select id from kennung where name = 'artikel'), 'zzz-test-Etappe10-Rechte-Artikel', '0,5 l',
        (select id from kennung where name = 'kategorie'));

insert into public.preisliste (id, bezeichnung)
values ((select id from kennung where name = 'sonderliste'), 'zzz-test-Etappe10-Rechte-Sonderliste');

-- Rollensimulation: 'benutzer' (Anna) darf nichts schreiben, 'verwalter' schon.
create temporary table sicht (wer text, was text, code text);
grant insert, select on sicht to authenticated;

do $anna$
declare
  v_sonderliste uuid := (select id from kennung where name = 'sonderliste');
  v_artikel     uuid := (select id from kennung where name = 'artikel');
  v_anna_profil uuid := (select id from public.nutzer_profil
                           where auth_user_id = (select id from auth.users
                                                   where email = 'anna.tresen@example.org'));
  code_preisliste     text;
  code_position       text;
  code_uebersteuerung text;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.preisliste (bezeichnung) values ('zzz-test-Anna darf nicht');
    code_preisliste := 'kein Fehler';
  exception when others then
    code_preisliste := sqlstate;
  end;

  begin
    insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
    values (v_sonderliste, v_artikel, 100);
    code_position := 'kein Fehler';
  exception when others then
    code_position := sqlstate;
  end;

  begin
    insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
    values (v_sonderliste, v_anna_profil, now(), now() + interval '30 minutes');
    code_uebersteuerung := 'kein Fehler';
  exception when others then
    code_uebersteuerung := sqlstate;
  end;

  reset role;
  insert into sicht values ('anna', 'preisliste_insert', code_preisliste);
  insert into sicht values ('anna', 'position_insert', code_position);
  insert into sicht values ('anna', 'uebersteuerung_insert', code_uebersteuerung);
end
$anna$;

insert into tap (zeile) select is(
  (select code from sicht where wer = 'anna' and was = 'preisliste_insert'), '42501',
  'die Rolle benutzer darf keine Sonderliste anlegen');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'anna' and was = 'position_insert'), '42501',
  'die Rolle benutzer darf keine Preisposition anlegen (seit Spez 3.54 fehlt authenticated das '
  'Insert-Recht ganz; die Rollenpruefung SK002 traegt festpreise_speichern, 262)');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'anna' and was = 'uebersteuerung_insert'), '42501',
  'die Rolle benutzer darf keine Uebersteuerung anlegen');

-- ---------------------------------------------------------------------------
-- Verwalter/Admin duerfen. In dev gibt es kein eigenes Verwalter-Testkonto
-- (README.md, Abschnitt "Die Testkonten in dev") — Annas Rolle wird deshalb
-- nur fuer die Dauer dieses Blocks angehoben und am Ende wieder
-- zurueckgenommen, beides innerhalb der Transaktion, die diese Datei ohnehin
-- zurueckrollt (ausserhalb einer Testtransaktion faerbt das Anheben die ganze
-- Suite rot — siehe die Projekt-Erinnerung
-- [[scheunenkasse-rolle-anheben-macht-pgtap-rot]]).
--
-- Adversarial mitgeprueft: in preisliste_uebersteuerung NIE mit einem
-- fremden nutzer_id (eine Anordnung im Namen einer anderen Person waere ein
-- falsches Protokoll). Auf preisliste_position schreibt seit Spez 3.54 auch
-- ein Verwalter nicht mehr direkt, weder auf die Standardliste noch auf eine
-- aktive Festpreisliste (Kopf dieser Datei).
-- ---------------------------------------------------------------------------

do $verwalter$
declare
  v_sonderliste   uuid := (select id from kennung where name = 'sonderliste');
  v_artikel       uuid := (select id from kennung where name = 'artikel');
  v_standardliste constant uuid := '44444444-4444-4444-8444-000000000001';
  v_anna_profil   uuid := (select id from public.nutzer_profil
                             where auth_user_id = (select id from auth.users
                                                     where email = 'anna.tresen@example.org'));
  v_bernd_profil  uuid := (select id from public.nutzer_profil
                             where auth_user_id = (select id from auth.users
                                                     where email = 'bernd.gesperrt@example.org'));
  code_anlegen               text;
  code_position_standard    text;
  code_position_sonder      text;
  code_uebersteuerung_fremd text;
  code_uebersteuerung_eigen text;
  n_standardliste_geloescht integer;
begin
  update public.nutzer_profil set rolle = 'verwalter' where id = v_anna_profil;

  perform set_config('request.jwt.claims',
    json_build_object('sub', (select id::text from auth.users where email = 'anna.tresen@example.org'),
                       'role', 'authenticated')::text, true);
  set local role authenticated;

  begin
    insert into public.preisliste (bezeichnung) values ('zzz-test-Anna als Verwalterin darf');
    code_anlegen := 'kein Fehler';
  exception when others then
    code_anlegen := sqlstate;
  end;

  begin
    insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
    values (v_standardliste, v_artikel, 111);
    code_position_standard := 'kein Fehler';
  exception when others then
    code_position_standard := sqlstate;
  end;

  begin
    insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
    values (v_sonderliste, v_artikel, 111);
    code_position_sonder := 'kein Fehler';
  exception when others then
    code_position_sonder := sqlstate;
  end;

  begin
    insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
    values (v_sonderliste, v_bernd_profil, now(), now() + interval '30 minutes');
    code_uebersteuerung_fremd := 'kein Fehler';
  exception when others then
    code_uebersteuerung_fremd := sqlstate;
  end;

  begin
    insert into public.preisliste_uebersteuerung (preisliste_id, nutzer_id, gilt_ab, gilt_bis)
    values (v_sonderliste, v_anna_profil, now(), now() + interval '30 minutes');
    code_uebersteuerung_eigen := 'kein Fehler';
  exception when others then
    code_uebersteuerung_eigen := sqlstate;
  end;

  -- Adversarial: NIE die Standardliste loeschen, auch nicht als Verwalter.
  -- Ein `using`-gefilterter DELETE wirft dabei NICHT (anders als ein
  -- misslungenes INSERT/UPDATE mit `with check`) — er trifft schlicht null
  -- Zeilen (Muster aus kategorie_loeschen, 20260904010000_stammdaten_schreiben.sql:
  -- "ein abgewiesenes update oder delete wirft NICHT, es trifft null Zeilen").
  -- Deshalb wird hier die Trefferzahl gezaehlt, nicht ein sqlstate verglichen.
  delete from public.preisliste where id = v_standardliste;
  get diagnostics n_standardliste_geloescht = row_count;

  reset role;
  update public.nutzer_profil set rolle = 'benutzer' where id = v_anna_profil;

  insert into sicht values ('verwalter', 'preisliste_insert', code_anlegen);
  insert into sicht values ('verwalter', 'position_standard', code_position_standard);
  insert into sicht values ('verwalter', 'position_sonder', code_position_sonder);
  insert into sicht values ('verwalter', 'uebersteuerung_fremd', code_uebersteuerung_fremd);
  insert into sicht values ('verwalter', 'uebersteuerung_eigen', code_uebersteuerung_eigen);
  insert into sicht values ('verwalter', 'standardliste_geloescht', n_standardliste_geloescht::text);
end
$verwalter$;

insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'preisliste_insert'), 'kein Fehler',
  'die Rolle verwalter darf eine Sonderliste anlegen');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'position_standard'), '42501',
  'auch ein Verwalter darf NIE ueber preisliste_position auf die Standardliste schreiben — '
  'deren Preise bleiben Sache von public.artikel_speichern (seit Spez 3.54 aus fehlendem '
  'Insert-Recht; SK142 an festpreise_speichern prueft 262)');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'position_sonder'), '42501',
  'auch auf eine aktive Festpreisliste schreibt ein Verwalter seit Spez 3.54 nicht mehr direkt '
  '(kein Insert-Recht); Festpreise setzt nur festpreise_speichern');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'uebersteuerung_fremd'), '42501',
  'nutzer_id muss das EIGENE Profil sein — eine Anordnung im Namen einer anderen Person wird abgewiesen');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'uebersteuerung_eigen'), 'kein Fehler',
  'mit dem eigenen Profil und einer aktiven Liste gelingt die Uebersteuerung');
insert into tap (zeile) select is(
  (select code from sicht where wer = 'verwalter' and was = 'standardliste_geloescht'), '0',
  'auch ein Verwalter loescht die Standardliste NICHT — preisliste_loeschen trifft dabei null Zeilen, '
  'statt zu werfen (F-40, SK020)');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
