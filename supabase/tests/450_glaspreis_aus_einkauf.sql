-- ---------------------------------------------------------------------------
-- Einkaufspreis je Glas fest aus dem Einkauf (Spezifikation 3.82;
-- 20261209100000_glaspreis_aus_einkauf.sql, Nachtrag
-- 20261209100100_glaspreis_nachtrag.sql, Regel nach dem prod-Befund
-- 20261209100200_glaspreis_regel.sql).
--
-- Gebaut wie 420_glaeser_je_flasche.sql: literale Kennungen, Einkaufsdaten
-- relativ zum heutigen Tag in Berlin, jeder RPC-Aufruf im do-Block mit
-- exception-Zweig, Anna erst als Tresenkraft (Guard), dann nur innerhalb
-- dieser Transaktion Verwalterin.
--
-- Die Fixturen haengen nur an eigenen Kennungen (...45xx); kein Ergebnis
-- haengt am uebrigen Tabelleninhalt. Jeder Einkauf eines Getraenks hat ein
-- EIGENES Lieferdatum, ausser im Fall "gleicher Tag": erstellt_am ist die
-- Transaktionszeit und in dieser Datei fuer alle Einkaeufe gleich, die Wahl
-- faellt dann auf die Kennung des Einkaufs (w.id), und genau das misst der
-- Fall.
--
-- Die Getraenke:
--   ...4501 Goldkrone, eingeschenkt 16, von Hand 75 Cent (Stand vor 3.82)
--   ...4502 Korn, neu angelegt eingeschenkt, ohne Einkauf
--   ...4503 Kasten 16: ganze Flasche, Kasten 16, 62 Cent, ein Einkauf als
--           Kasten zu 9,90 (die bis 20261209100200 angenommene Goldkrone in
--           prod; gemessen steht sie dort schon eingeschenkt, ohne Einkauf)
--   ...4504 Likoer: ganze Flasche, Kasten 1, 9,90 von Hand, ohne Einkauf
--   ...4505 Pils: ganze Flasche, Kasten 20
--   ...4506 Karton: eingeschenkt 16, ein 6er Karton zu 59,94
--   ...4507 Wodka: eingeschenkt 16, 60 Cent ohne Einkauf
--   ...4508 Gleicher Tag: eingeschenkt 16, zwei Einkaeufe am selben Tag
--   ...4509 Klein: eingeschenkt 16, erst 9,90, dann eine Flasche zu 7 Cent
--   ...4510 Flasche: ganze Flasche, Kasten 1, eine Flasche zu 12,00
--   ...4511 Kasten 6: ganze Flasche, Kasten 6, ein Kasten zu 6,00
--   ...4512 Packung 6: ganze Flasche, Kasten 1, eine Packung mit 6 zu 59,94
--   ...4513 Einzeln: ganze Flasche, Kasten 6, eine einzelne Flasche zu 9,60
--   ...4514 Schatten: ganze Flasche, Kasten 6, erst eine Flasche zu 12,00,
--           dann ein Kasten zu 6,00
-- ---------------------------------------------------------------------------
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

create temporary table befund (schluessel text primary key, code text);
create temporary table herkunft (artikel_id uuid primary key, flaschenpreis_cent integer, lieferdatum date);
grant insert, select on befund   to authenticated;
grant insert, select, delete on herkunft to authenticated;

insert into public.kategorie (id, bezeichnung)
values ('11111111-1111-4111-8111-000000004501', 'zzz-test-GP');

insert into public.artikel (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
                            glaeser_je_flasche, einkaufspreis_cent)
values ('22222222-2222-4222-8222-000000004501', 'zzz-test-GP-Goldkrone', '4 cl',
        '11111111-1111-4111-8111-000000004501', 1, 16, 75),
       ('22222222-2222-4222-8222-000000004503', 'zzz-test-GP-Kasten16', '4 cl',
        '11111111-1111-4111-8111-000000004501', 16, 1, 62),
       ('22222222-2222-4222-8222-000000004504', 'zzz-test-GP-Likoer', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 1, 1, 990),
       ('22222222-2222-4222-8222-000000004505', 'zzz-test-GP-Pils', '0,5 l',
        '11111111-1111-4111-8111-000000004501', 20, 1, null),
       ('22222222-2222-4222-8222-000000004506', 'zzz-test-GP-Karton', '4 cl',
        '11111111-1111-4111-8111-000000004501', 1, 16, null),
       ('22222222-2222-4222-8222-000000004507', 'zzz-test-GP-Wodka', '4 cl',
        '11111111-1111-4111-8111-000000004501', 1, 16, 60),
       ('22222222-2222-4222-8222-000000004508', 'zzz-test-GP-Gleicher-Tag', '4 cl',
        '11111111-1111-4111-8111-000000004501', 1, 16, null),
       ('22222222-2222-4222-8222-000000004509', 'zzz-test-GP-Klein', '4 cl',
        '11111111-1111-4111-8111-000000004501', 1, 16, null),
       ('22222222-2222-4222-8222-000000004510', 'zzz-test-GP-Flasche', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 1, 1, null),
       ('22222222-2222-4222-8222-000000004511', 'zzz-test-GP-Kasten6', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 6, 1, null),
       ('22222222-2222-4222-8222-000000004512', 'zzz-test-GP-Packung6', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 1, 1, null),
       ('22222222-2222-4222-8222-000000004513', 'zzz-test-GP-Einzeln', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 6, 1, null),
       ('22222222-2222-4222-8222-000000004514', 'zzz-test-GP-Schatten', '0,7 l',
        '11111111-1111-4111-8111-000000004501', 6, 1, null);

insert into public.lieferant (id, name)
values ('33333333-3333-4333-8333-000000004501', 'zzz-test-GP-Getraenkehaus');

-- ---------------------------------------------------------------------------
-- Form und Rechte
-- ---------------------------------------------------------------------------

insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.glaspreis_quelle(uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.glaspreis_quelle(uuid)', 'EXECUTE'),
  'private.glaspreis_quelle: weder authenticated noch anon darf sie aufrufen');
insert into tap (zeile) select ok(
  not has_function_privilege('authenticated', 'private.glaspreis_aus_einkauf(uuid,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'private.glaspreis_aus_einkauf(uuid,integer)', 'EXECUTE'),
  'private.glaspreis_aus_einkauf ebenso nicht');
insert into tap (zeile) select ok(
  has_function_privilege('authenticated', 'public.glaspreis_herkunft()', 'EXECUTE'),
  'authenticated darf glaspreis_herkunft aufrufen; den Rest entscheidet ihr Guard');
insert into tap (zeile) select ok(
  not has_function_privilege('anon', 'public.glaspreis_herkunft()', 'EXECUTE'),
  'anon darf glaspreis_herkunft nicht aufrufen');

insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('private', 'glaspreis_quelle'),
                                     ('private', 'glaspreis_aus_einkauf'),
                                     ('public', 'glaspreis_herkunft'))
      and p.prosecdef
      and p.proconfig @> array['search_path=""']),
  3::bigint,
  'alle drei neuen Funktionen sind security definer mit leerem search_path');

insert into tap (zeile) select is(
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'artikel_speichern'),
  1::bigint,
  'es gibt weiter genau eine artikel_speichern');

-- ---------------------------------------------------------------------------
-- Der Guard von glaspreis_herkunft, BEVOR Anna Verwalterin wird.
-- ---------------------------------------------------------------------------

-- Ein Konto ohne Profil: private.aktuelle_rolle() ist NULL, also SK001.
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-8000-000000004599',
                    'role', 'authenticated')::text, true);

do $ohne_profil$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.glaspreis_herkunft();
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('ohne_profil', code);
end;
$ohne_profil$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'ohne_profil'), 'SK001',
  'ein Konto ohne freigeschaltetes Profil bekommt SK001');

select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users
                             where email = 'anna.tresen@example.org'),
                    'role', 'authenticated')::text, true);

do $tresen$
declare code text;
begin
  set local role authenticated;
  begin
    perform * from public.glaspreis_herkunft();
    code := 'kein Fehler';
  exception when others then code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('tresen', code);
end;
$tresen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'tresen'),
  'SK002 Einkaufspreise sind Verwaltersache.',
  'die Tresenkraft bekommt SK002 mit dem Satz von einkaufspreise');

-- ---------------------------------------------------------------------------
-- Ab hier ist Anna Verwalterin. Der rollback am Dateiende nimmt das zurueck.
-- ---------------------------------------------------------------------------
update public.nutzer_profil set rolle = 'verwalter'
 where auth_user_id = (select id from auth.users
                        where email = 'anna.tresen@example.org');

-- ---------------------------------------------------------------------------
-- ...4501 Goldkrone: von Hand 75 Cent, noch kein Einkauf.
-- ---------------------------------------------------------------------------

do $vor_einkauf$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 99,
    p_glaeser_je_flasche => 16);
  reset role;
exception when others then
  reset role;
  insert into befund values ('vor_einkauf', sqlstate || ' ' || sqlerrm);
end;
$vor_einkauf$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'vor_einkauf'), null,
  'ein eingeschenktes Getraenk ohne Einkauf laesst sich speichern');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 75,
  'p_einkaufspreis_cent wird ignoriert: ohne Einkauf bleiben die gespeicherten 75, die Maske sagt "Bisheriger Preis"');

-- Der Einkauf: eine Flasche zu 9,90 vor fuenf Tagen.
do $einkauf_990$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004501'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 5),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004501","anzahl_gebinde":1,"preis_je_gebinde_cent":990,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('einkauf_990', sqlstate || ' ' || sqlerrm);
end;
$einkauf_990$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'einkauf_990'), null,
  'der Einkauf zu 9,90 bucht');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 62,
  'der Einkauf schreibt den Preis je Glas fort: round(990 / 16) = round(61,875) = 62');

do $ignoriert$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 10,
    p_glaeser_je_flasche => 16);
  reset role;
exception when others then
  reset role;
  insert into befund values ('ignoriert', sqlstate || ' ' || sqlerrm);
end;
$ignoriert$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 62,
  'artikel_speichern ignoriert p_einkaufspreis_cent bei einem eingeschenkten Getraenk: 10 geschickt, 62 bleiben');

-- glaspreis_herkunft nennt Flaschenpreis und Einkaufstag.
do $herkunft_1$
begin
  set local role authenticated;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('herkunft_1', sqlstate || ' ' || sqlerrm);
end;
$herkunft_1$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'herkunft_1'), null,
  'die Verwalterin darf glaspreis_herkunft aufrufen');
insert into tap (zeile) select is(
  (select array[h.flaschenpreis_cent::text, h.lieferdatum::text] from herkunft h
    where h.artikel_id = '22222222-2222-4222-8222-000000004501'),
  array['990', ((now() at time zone 'Europe/Berlin')::date - 5)::text],
  'glaspreis_herkunft nennt den Flaschenpreis 990 und den Tag des Einkaufs');

-- Sofort neu rechnen: 16 -> 20 Glaeser.
do $zwanzig$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 20);
  reset role;
exception when others then
  reset role;
  insert into befund values ('zwanzig', sqlstate || ' ' || sqlerrm);
end;
$zwanzig$;

insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, einkaufspreis_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004501'), array[20, 50],
  'aus 16 werden 20 Glaeser, und der Preis je Glas wird sofort neu gerechnet: round(990 / 20) = round(49,5) = 50');

do $sechzehn$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 16);
  reset role;
exception when others then
  reset role;
  insert into befund values ('sechzehn', sqlstate || ' ' || sqlerrm);
end;
$sechzehn$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 62,
  'und zurueck auf 16: wieder 62');

-- Ein 0-EUR-Einkauf vor zwei Tagen zaehlt nicht.
do $null_euro$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004502'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 2),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004501","anzahl_gebinde":1,"preis_je_gebinde_cent":0,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('null_euro', sqlstate || ' ' || sqlerrm);
end;
$null_euro$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'null_euro'), null,
  'der 0-EUR-Einkauf bucht');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 62,
  'ein Einkauf zu 0 EUR ist keine Quelle: 62 bleiben');

-- Rueckdatiert UNTER den 0-EUR-Einkauf: vor drei Tagen, 11,00 je Flasche.
-- Bis 3.81 sperrte der juengere 0-EUR-Einkauf die Fortschreibung, das
-- naechste Speichern in der Pflege haette aber die Quelle genommen. Seit 3.82
-- rechnen beide gleich.
do $rueckdatiert$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004503'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 3),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004501","anzahl_gebinde":1,"preis_je_gebinde_cent":1100,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('rueckdatiert', sqlstate || ' ' || sqlerrm);
end;
$rueckdatiert$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 69,
  'ein rueckdatierter Einkauf unter einem juengeren 0-EUR-Einkauf schreibt fort: round(1100 / 16) = round(68,75) = 69');

do $nach_rueckdatiert$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 16);
  delete from herkunft;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('nach_rueckdatiert', sqlstate || ' ' || sqlerrm);
end;
$nach_rueckdatiert$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004501'), 69,
  'und das naechste Speichern in der Pflege rechnet dasselbe: Speichern und Einkauf laufen nicht auseinander');
insert into tap (zeile) select is(
  (select array[h.flaschenpreis_cent::text, h.lieferdatum::text] from herkunft h
    where h.artikel_id = '22222222-2222-4222-8222-000000004501'),
  array['1100', ((now() at time zone 'Europe/Berlin')::date - 3)::text],
  'glaspreis_herkunft nennt jetzt 11,00 vom rueckdatierten Einkauf');

-- ---------------------------------------------------------------------------
-- ...4502 Korn: neu angelegt eingeschenkt, ohne Einkauf.
-- ---------------------------------------------------------------------------

do $neu$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004502'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Korn',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '2 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 75,
    p_glaeser_je_flasche => 35);
  reset role;
exception when others then
  reset role;
  insert into befund values ('neu', sqlstate || ' ' || sqlerrm);
end;
$neu$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'neu'), null,
  'ein eingeschenktes Getraenk wird angelegt');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004502'), null,
  'ohne Einkauf ohne Preis: 75 geschickt, NULL gespeichert');

-- ---------------------------------------------------------------------------
-- ...4503 Kasten 16: Glaeser 1, 62 Cent. Ihr Einkauf als Kasten zu 9,90
-- traegt den Schnappschuss Glaeser 1 und Flaschen je Einheit 16 und ist
-- deshalb keine Quelle (kein eindeutiger Flaschenpreis). Umgestellt auf 16
-- Glaeser: Bis 20261209100200 blieben die 62, weil der alte Kasten die neue
-- Zahl Glaeser war (16 = 16). Die Ausnahme ist gestrichen (Entscheidung
-- "Streichen" vom 09.12.2026): NULL, der Preis kommt mit dem naechsten
-- Einkauf.
-- ---------------------------------------------------------------------------

do $prod_einkauf$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004504'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 6),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004503","anzahl_gebinde":1,"preis_je_gebinde_cent":990}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('prod_einkauf', sqlstate || ' ' || sqlerrm);
end;
$prod_einkauf$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004503'), 62,
  'der Einkauf als Kasten zu 16 schreibt wie bisher fort: round(990 / 16) = 62');

do $umstellung_16$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004503'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Kasten16',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 990,
    p_glaeser_je_flasche => 16);
  delete from herkunft;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('umstellung_16', sqlstate || ' ' || sqlerrm);
end;
$umstellung_16$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'umstellung_16'), null,
  'die Umstellung von Kasten 16 auf 16 Glaeser speichert');
insert into tap (zeile) select is(
  (select array[gebinde_groesse::text, glaeser_je_flasche::text, coalesce(einkaufspreis_cent::text, 'NULL')]
     from public.artikel where id = '22222222-2222-4222-8222-000000004503'),
  array['1', '16', 'NULL'],
  'alter Kasten 16, neue Glaeser 16, ohne Quelle: die 62 bleiben nicht mehr, NULL bis zum naechsten Einkauf');
insert into tap (zeile) select is(
  (select count(*) from herkunft where artikel_id = '22222222-2222-4222-8222-000000004503'), 0::bigint,
  'ein Einkauf als Kasten 16 bei Glaeser 1 ist keine Herkunft');

-- ---------------------------------------------------------------------------
-- ...4504 Likoer: Kasten 1, 9,90 von Hand, kein Einkauf. Umgestellt auf 16:
-- ohne Quelle NULL. Die 990 waren ein Flaschenpreis.
-- ---------------------------------------------------------------------------

do $umstellung_1$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004504'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Likoer',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '0,7 l',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 990,
    p_glaeser_je_flasche => 16);
  reset role;
exception when others then
  reset role;
  insert into befund values ('umstellung_1', sqlstate || ' ' || sqlerrm);
end;
$umstellung_1$;

insert into tap (zeile) select is(
  (select array[glaeser_je_flasche::text, coalesce(einkaufspreis_cent::text, 'NULL')] from public.artikel
    where id = '22222222-2222-4222-8222-000000004504'), array['16', 'NULL'],
  'ganze Flasche ohne Einkauf umgestellt: die 990 waren ein Flaschenpreis und werden NULL');

-- ---------------------------------------------------------------------------
-- Flascheneinkaeufe als Quelle (Entscheidung "Ja, mitzaehlen" vom
-- 09.12.2026, 20261209100200): Eine Position mit eindeutigem Flaschenpreis
-- zaehlt, auch aus der Zeit als ganze Flasche: Glaeser 1 und Flaschen je
-- Einheit 1. Ein Kasten oder eine Packung mit mehr als einer Flasche bei
-- Glaeser 1 zaehlt nicht. Alle Einkaeufe als ganze Flasche, jedes Getraenk
-- mit eigenen Daten; umgestellt wird danach in einem Block.
-- ---------------------------------------------------------------------------

do $flascheneinkauf$
begin
  set local role authenticated;
  -- ...4510 Flasche: eine Flasche zu 12,00 vor zehn Tagen.
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004512'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 10),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004510","anzahl_gebinde":1,"preis_je_gebinde_cent":1200,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  -- ...4511 Kasten 6: ein Kasten zu 6,00 (ohne Angabe gilt die Kastengroesse 6).
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004513'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 10),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004511","anzahl_gebinde":1,"preis_je_gebinde_cent":600}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  -- ...4512 Packung 6: eine Packung mit 6 Flaschen zu 59,94 an Kasten 1.
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004514'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 10),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004512","anzahl_gebinde":1,"preis_je_gebinde_cent":5994,"gebinde_groesse":6}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  -- ...4513 Einzeln: eine einzelne Flasche zu 9,60 von einem Getraenk mit Kasten 6.
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004515'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 10),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004513","anzahl_gebinde":1,"preis_je_gebinde_cent":960,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  -- ...4514 Schatten: erst eine Flasche zu 12,00 vor zehn Tagen, dann ein
  -- Kasten zu 6,00 vor fuenf Tagen. Der juengere Kasten ist keine Quelle und
  -- verdeckt die aeltere Flasche nicht.
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004516'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 10),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004514","anzahl_gebinde":1,"preis_je_gebinde_cent":1200,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004517'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 5),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004514","anzahl_gebinde":1,"preis_je_gebinde_cent":600}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  delete from herkunft;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('flascheneinkauf', sqlstate || ' ' || sqlerrm);
end;
$flascheneinkauf$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'flascheneinkauf'), null,
  'alle Einkaeufe als ganze Flasche buchen');
insert into tap (zeile) select is(
  (select array[h.flaschenpreis_cent::text, h.lieferdatum::text] from herkunft h
    where h.artikel_id = '22222222-2222-4222-8222-000000004510'),
  array['1200', ((now() at time zone 'Europe/Berlin')::date - 10)::text],
  'glaspreis_herkunft nennt auch fuer eine ganze Flasche mit Flascheneinkauf Preis und Tag');
insert into tap (zeile) select is(
  (select count(*) from herkunft
    where artikel_id in ('22222222-2222-4222-8222-000000004511',
                         '22222222-2222-4222-8222-000000004512')),
  0::bigint,
  'fuer Kasten 6 und Packung 6 bei Glaeser 1 gibt es keine Herkunft');

-- Umstellen auf 16 Glaeser, alle fuenf mit Kasten 1.
do $flaschen_umstellen$
declare
  v_id text;
begin
  set local role authenticated;
  foreach v_id in array array['4510', '4511', '4512', '4513', '4514'] loop
    perform public.artikel_speichern(
      p_artikel_id         => ('22222222-2222-4222-8222-00000000' || v_id)::uuid,
      p_bezeichnung        => 'zzz-test-GP-' || v_id,
      p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
      p_bearbeitung        => true,
      p_groesse            => '0,7 l',
      p_gebinde_groesse    => 1,
      p_einkaufspreis_cent => 999,
      p_glaeser_je_flasche => 16);
  end loop;
  reset role;
exception when others then
  reset role;
  insert into befund values ('flaschen_umstellen', sqlstate || ' ' || sqlerrm);
end;
$flaschen_umstellen$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'flaschen_umstellen'), null,
  'alle fuenf lassen sich auf 16 Glaeser umstellen');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004510'), 75,
  'eine Flasche zu 12,00 aus der Zeit als ganze Flasche ist Quelle: round(1200 / 16) = 75');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004511'), null,
  'ein Kasten mit 6 Flaschen bei Glaeser 1 ist keine Quelle: NULL, nicht round(600 / 96) = 6');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004512'), null,
  'eine Packung mit 6 Flaschen bei Glaeser 1 ist keine Quelle: NULL, nicht round(5994 / 96) = 62');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004513'), 60,
  'eine einzeln gekaufte Flasche eines Getraenks mit Kasten 6 ist Quelle (Schnappschuss 1): round(960 / 16) = 60');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004514'), 75,
  'ein juengerer Kasten verdeckt die aeltere Flasche nicht: round(1200 / 16) = 75');

-- Danach zaehlen eingeschenkte und Flascheneinkaeufe in EINER Reihe: Ein
-- eingeschenkt gebuchter Einkauf, rueckdatiert unter die Flasche zu 12,00,
-- verliert gegen sie.
do $flasche_rueckdatiert$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004518'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 12),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004510","anzahl_gebinde":1,"preis_je_gebinde_cent":1600,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('flasche_rueckdatiert', sqlstate || ' ' || sqlerrm);
end;
$flasche_rueckdatiert$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'flasche_rueckdatiert'), null,
  'der rueckdatierte eingeschenkte Einkauf bucht');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004510'), 75,
  'ein aelterer eingeschenkter Einkauf verliert gegen die juengere Flasche: 75 bleiben, nicht 100');

-- ---------------------------------------------------------------------------
-- ...4505 Pils, ganze Flasche: alles wie bisher.
-- ---------------------------------------------------------------------------

do $pils_80$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004505'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Pils',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '0,5 l',
    p_gebinde_groesse    => 20,
    p_einkaufspreis_cent => 80,
    p_glaeser_je_flasche => 1);
  reset role;
exception when others then
  reset role;
  insert into befund values ('pils_80', sqlstate || ' ' || sqlerrm);
end;
$pils_80$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004505'), 80,
  'bei einer ganzen Flasche schreibt p_einkaufspreis_cent wie bisher');

do $pils_null$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004505'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Pils',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '0,5 l',
    p_gebinde_groesse    => 20,
    p_einkaufspreis_cent => null);
  reset role;
exception when others then
  reset role;
  insert into befund values ('pils_null', sqlstate || ' ' || sqlerrm);
end;
$pils_null$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004505'), null,
  'und NULL ueberschreibt wie bisher (F-62)');

-- Die Fortschreibung fuer ganze Flaschen behaelt beide Sperren: Ein Kasten
-- zu 20,00 gestern setzt 100, ein rueckdatierter zu 30,00 nicht mehr.
do $pils_einkauf$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004505'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004505","anzahl_gebinde":1,"preis_je_gebinde_cent":2000}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004506'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 4),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004505","anzahl_gebinde":1,"preis_je_gebinde_cent":3000}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('pils_einkauf', sqlstate || ' ' || sqlerrm);
end;
$pils_einkauf$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'pils_einkauf'), null,
  'beide Einkaeufe Pils buchen');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004505'), 100,
  'ganze Flasche: der rueckdatierte Kasten schreibt nicht rueckwaerts fort, 2000 / 20 = 100 bleibt');

-- ---------------------------------------------------------------------------
-- ...4506 Karton: 6 Flaschen zu 59,94, eingeschenkt 16.
-- ---------------------------------------------------------------------------

do $karton$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004507'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004506","anzahl_gebinde":1,"preis_je_gebinde_cent":5994,"gebinde_groesse":6}]'::jsonb,
    p_bezahlt_aus     => 'kasse');
  delete from herkunft;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('karton', sqlstate || ' ' || sqlerrm);
end;
$karton$;

insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004506'), 62,
  'ein Karton mit 6 Flaschen zu 59,94 bei 16 Glaesern: round(5994 / 96) = 62');
insert into tap (zeile) select is(
  (select flaschenpreis_cent from herkunft where artikel_id = '22222222-2222-4222-8222-000000004506'), 999,
  'glaspreis_herkunft nennt den Preis je Flasche: 5994 / 6 = 999');

-- ---------------------------------------------------------------------------
-- ...4507 Wodka: 60 Cent ohne Einkauf, 16 -> 20 Glaeser. Ohne Flaschenpreis
-- rechnet nichts um; der Entwurf laesst den gespeicherten Preis stehen, bis
-- ein Einkauf ihn ersetzt.
-- ---------------------------------------------------------------------------

do $wodka$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004507'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Wodka',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => true,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_glaeser_je_flasche => 20);
  reset role;
exception when others then
  reset role;
  insert into befund values ('wodka', sqlstate || ' ' || sqlerrm);
end;
$wodka$;

insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, einkaufspreis_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004507'), array[20, 60],
  'eingeschenkt ohne Einkauf, 16 -> 20 Glaeser: der gespeicherte Preis bleibt (behalten bis Einkauf)');

-- ---------------------------------------------------------------------------
-- Der Anlegepfad auf eine schon vergebene Kennung (Wiederholungsversuch).
-- Bis zum Nachtrag 20261209100100 las artikel_speichern dort keinen Stand:
-- Ohne p_glaeser_je_flasche galt die Zahl Glaeser als 1, der Zweig fuer
-- ganze Flaschen schrieb p_einkaufspreis_cent, und das do update behielt die
-- gespeicherten Glaeser. So landete mit einem Aufruf ein Preis je Glas von
-- Hand auf einem eingeschenkten Getraenk. Gemessen an zwei Faellen: ohne
-- Quelle (Wodka, 60 bleiben) und mit Quelle (Goldkrone, 69 bleiben).
-- ---------------------------------------------------------------------------

do $wiederholung$
begin
  set local role authenticated;
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004507'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Wodka',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 123);
  perform public.artikel_speichern(
    p_artikel_id         => '22222222-2222-4222-8222-000000004501'::uuid,
    p_bezeichnung        => 'zzz-test-GP-Goldkrone',
    p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
    p_bearbeitung        => false,
    p_groesse            => '4 cl',
    p_gebinde_groesse    => 1,
    p_einkaufspreis_cent => 123);
  reset role;
exception when others then
  reset role;
  insert into befund values ('wiederholung', sqlstate || ' ' || sqlerrm);
end;
$wiederholung$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'wiederholung'), null,
  'der Anlegepfad auf eine vergebene Kennung speichert');
insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, einkaufspreis_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004507'), array[20, 60],
  'Anlegepfad ohne Glaeser auf ein eingeschenktes Getraenk ohne Quelle: 123 unbeachtet, 60 bleiben');
insert into tap (zeile) select is(
  (select array[glaeser_je_flasche, einkaufspreis_cent] from public.artikel
    where id = '22222222-2222-4222-8222-000000004501'), array[16, 69],
  'Anlegepfad ohne Glaeser auf ein eingeschenktes Getraenk mit Quelle: 123 unbeachtet, 69 aus dem Einkauf');

-- Derselbe Anlegepfad mit einem Kasten: Er bekommt jetzt den Satz SK158 statt
-- des rohen 23514 der Tabellenbedingung, weil die Pruefung den gespeicherten
-- Stand sieht.
do $wiederholung_kasten$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004507'::uuid,
      p_bezeichnung        => 'zzz-test-GP-Wodka',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
      p_bearbeitung        => false,
      p_groesse            => '4 cl',
      p_gebinde_groesse    => 6);
    code := 'kein Fehler';
  exception when others then code := sqlstate;
  end;
  reset role;
  insert into befund values ('wiederholung_kasten', code);
end;
$wiederholung_kasten$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'wiederholung_kasten'), 'SK158',
  'Anlegepfad mit Kasten 6 auf ein eingeschenktes Getraenk: SK158');

-- Derselbe Anlegepfad mit einem halben Pfandpaar. Seit dem Nachtrag sieht
-- auch das Pfand den gespeicherten Stand: (15, NULL) wird mit dem
-- gespeicherten Kastenpfand zu einem gueltigen Paar, wie im
-- Bearbeitungsmodus (430_pfand_am_getraenk.sql, "nur das Flaschenpfand").
-- Bis 20261209100000 scheiterte dieser Aufruf an artikel_pfand_beide (23514);
-- ein wirklich neues Getraenk mit halbem Paar scheitert dort weiter
-- (430, "halb"). Pils behaelt Kasten 20 und seine 100 Cent.
update public.artikel set pfand_flasche_cent = 8, pfand_kasten_cent = 150
 where id = '22222222-2222-4222-8222-000000004505';

do $wiederholung_pfand$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.artikel_speichern(
      p_artikel_id         => '22222222-2222-4222-8222-000000004505'::uuid,
      p_bezeichnung        => 'zzz-test-GP-Pils',
      p_kategorie_id       => '11111111-1111-4111-8111-000000004501'::uuid,
      p_bearbeitung        => false,
      p_groesse            => '0,5 l',
      p_gebinde_groesse    => 20,
      p_einkaufspreis_cent => 100,
      p_pfand_flasche_cent => 15);
    code := null;
  exception when others then
    code := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  insert into befund values ('wiederholung_pfand', code);
end;
$wiederholung_pfand$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'wiederholung_pfand'), null,
  'Anlegepfad mit halbem Pfandpaar auf eine vergebene Kennung speichert');
insert into tap (zeile) select is(
  (select array[pfand_flasche_cent, pfand_kasten_cent, gebinde_groesse, einkaufspreis_cent]
     from public.artikel where id = '22222222-2222-4222-8222-000000004505'),
  array[15, 150, 20, 100],
  'Anlegepfad mit (15, NULL): das gespeicherte Kastenpfand 150 ergaenzt das Paar');

-- ---------------------------------------------------------------------------
-- ...4509 Klein: Eine juengere Quelle, die auf 0 Cent rundet. 9,90 vor acht
-- Tagen ergibt 62; eine Flasche zu 7 Cent vor sieben Tagen ergaebe
-- round(7 / 16) = 0 und schreibt nicht fort. glaspreis_herkunft liefert dann
-- KEINE Zeile: Sie nennte sonst 0,07 als Flaschenpreis zu einem Preis von 62.
-- ---------------------------------------------------------------------------

do $klein$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004510'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 8),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004509","anzahl_gebinde":1,"preis_je_gebinde_cent":990,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004511'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 7),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004509","anzahl_gebinde":1,"preis_je_gebinde_cent":7,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  delete from herkunft;
  insert into herkunft select * from public.glaspreis_herkunft();
  reset role;
exception when others then
  reset role;
  insert into befund values ('klein', sqlstate || ' ' || sqlerrm);
end;
$klein$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'klein'), null,
  'beide Einkaeufe Klein buchen');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004509'), 62,
  'eine juengere Flasche zu 7 Cent rundet auf 0 und schreibt nicht fort: 62 bleiben');
insert into tap (zeile) select is(
  (select count(*) from herkunft where artikel_id = '22222222-2222-4222-8222-000000004509'), 0::bigint,
  'glaspreis_herkunft liefert dann keine Zeile, die Maske sagt "Bisheriger Preis"');

-- ---------------------------------------------------------------------------
-- ...4508 Gleicher Tag: zwei Einkaeufe am selben Lieferdatum in derselben
-- Transaktion. erstellt_am ist gleich, also entscheidet die Kennung des
-- Einkaufs: ...4509 (32,00) gewinnt gegen ...4508 (16,00), gleich in welcher
-- Reihenfolge gebucht wird. In der App liegen zwei Buchungen nie in einer
-- Transaktion; dort gewinnt die spaeter erfasste (erstellt_am).
-- ---------------------------------------------------------------------------

do $gleicher_tag$
begin
  set local role authenticated;
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004509'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004508","anzahl_gebinde":1,"preis_je_gebinde_cent":3200,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  perform public.wareneingang_buchen(
    p_wareneingang_id => '99999999-9999-4999-8999-000000004508'::uuid,
    p_lieferant_id    => '33333333-3333-4333-8333-000000004501'::uuid,
    p_lieferdatum     => ((now() at time zone 'Europe/Berlin')::date - 1),
    p_positionen      => '[{"artikel_id":"22222222-2222-4222-8222-000000004508","anzahl_gebinde":1,"preis_je_gebinde_cent":1600,"gebinde_groesse":1}]'::jsonb,
    p_bezahlt_aus     => 'tresor');
  reset role;
exception when others then
  reset role;
  insert into befund values ('gleicher_tag', sqlstate || ' ' || sqlerrm);
end;
$gleicher_tag$;

insert into tap (zeile) select is(
  (select code from befund where schluessel = 'gleicher_tag'), null,
  'beide Einkaeufe desselben Tages buchen');
insert into tap (zeile) select is(
  (select einkaufspreis_cent from public.artikel where id = '22222222-2222-4222-8222-000000004508'), 200,
  'gleicher Tag, gleiche erstellt_am: die groessere Kennung des Einkaufs entscheidet, 3200 / 16 = 200');

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;
rollback;
