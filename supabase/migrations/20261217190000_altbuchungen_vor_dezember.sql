-- ---------------------------------------------------------------------------
-- Buchungen vor dem 1.12.2026 entfernen (Spezifikation 3.85).
--
-- EINE EINMALIGE DATENBEREINIGUNG, KEINE NEUE REGEL. Der Projektinhaber hat am
-- 17.12.2026 entschieden, dass alles Bewegte vor dem 1.12.2026 aus prod
-- verschwindet: Bons, Bargeld, Kasseneroeffnungen und Abrechnungen,
-- Monatsabrechnungen, Einkaeufe, Inventuren und Bestandskorrekturen. Preise,
-- Getraenke und Nutzer bleiben. Ab dem naechsten Eintrag gilt wieder F-53/F-64:
-- Die Trigger stehen am Ende dieser Datei genau so da wie vorher.
--
-- WARUM HIER UND NICHT IM SQL-EDITOR: 20260903080000_unveraenderlichkeit.sql
-- verlangt es so. Wer eine Buchungszeile anfasst, entfernt den Trigger
-- sichtbar und legt ihn wieder an, in einer Migration, die im Review steht.
--
-- NUR PROD. Die Datei laeuft auch in dev (Abbild, test:db), dort liegen aber
-- bewusst behaltene Testdaten. Deshalb haengt alles an drei Kennungen, die es
-- nur in prod gibt: den drei Abrechnungen vor dem 1.12.2026, gemessen am
-- 17.12.2026 lesend in prod. Fehlen alle drei, endet der Block ohne eine
-- einzige Aenderung, auch an keinem Trigger. Fehlt nur ein Teil, bricht er ab.
--
-- WAS GENAU WEGFAELLT, je Kopfzeile nach ihrer eigenen Zeit:
--   bon                 kassiert_am  vor dem Stichtag (samt Positionen)
--   wareneingang        lieferdatum  vor dem 1.12. (samt Positionen); der
--                       Einkauf vom 27.11., erfasst am 1.12., faellt also weg
--   inventur            gezaehlt_am  (samt Positionen)
--   bestandskorrektur   erstellt_am
--   bestand_bewegung    ueber ihren Beleg, ohne Beleg nach erstellt_am
--   bargeld_bewegung    gebucht_am
--   kassenabschluss     zeitraum_bis (samt Zaehlungen und Korrekturen)
--   kasseneroeffnung    eroeffnet_am, AUSSER der Eroeffnung, mit der die
--                       laufende Kassenperiode beginnt (30.11.2026, 19:23):
--                       Die Bons ab dem 1.12. gehoeren zu ihr, und ohne sie
--                       begaenne die Periode mit dem Ende einer geloeschten
--                       Abrechnung
--   monatsabschluss     monat vor '2026-12'
--   private.mail_ausgang  jede Mail, deren bezug_id auf eine geloeschte
--                       Abrechnung zeigt (mail_daten faende sonst nichts)
-- Kinder folgen immer ihrer Kopfzeile, nie ihrem eigenen Zeitstempel.
--
-- DER BESTAND BLEIBT, WIE ER IST (Entscheidung des Inhabers). Die Inventuren
-- vom 17.12. speichern nur den Unterschied zum alten Bestand; rechnete der
-- Bestand nur aus Bewegungen ab dem 1.12., stuenden 7 von 14 Getraenken im
-- Minus (gemessen: zusammen -321 Stueck). Deshalb fasst eine Anfangsbuchung
-- je Getraenk die geloeschten Bewegungen zusammen: ein Kopf in
-- bestandskorrektur und je Getraenk eine Bewegung vom Typ korrektur, beide am
-- 30.11.2026 um 23:59:59. Sie zaehlt so in keinem Dezemberbericht.
--
-- DER ZAEHLER: bestand_bewegung_fortschreiben laeuft nur AFTER INSERT. Das
-- Loeschen laesst artikel_bestand also stehen, die Anfangsbuchung zaehlte ihn
-- dagegen ein zweites Mal hoch. Der Block setzt ihn danach zurueck und prueft
-- je Getraenk: gleich dem Stand vor der Migration und gleich der Summe der
-- Bewegungen (F-36).
--
-- GELD: Es gibt keinen ueber alle Zeit laufenden Tresorstand. Kasse, Woche
-- und Monat rechnen je Zeitraum. Die laufende Periode bleibt gleich, und der
-- Block prueft das.
--
-- Fehlercode dieser Migration:
--   SK090  wie in der Unveraenderlichkeit; hier nur fuer die Zusicherungen
-- ---------------------------------------------------------------------------

do $bereinigen$
declare
  c_stichtag   constant timestamptz := timestamptz '2026-12-01 00:00 Europe/Berlin';
  c_anfang_am  constant timestamptz := timestamptz '2026-11-30 23:59:59 Europe/Berlin';
  c_anfang_id  constant uuid := '00703a34-ee3e-4e4c-b6e9-473ffe3479f3';
  -- Die drei Abrechnungen vor dem Stichtag in prod (gelesen am 17.12.2026).
  c_anker      constant uuid[] := array[
    '8a6f496d-2e82-408f-935d-31b5789ecbe5',
    'de0edddf-e879-4ceb-81f0-61dd1d2d2665',
    'b7289b29-89c1-43bf-9451-6f555ebd50f4'
  ]::uuid[];
  -- Die Eroeffnung, mit der die laufende Periode beginnt; sie bleibt.
  c_eroeffnung constant uuid := 'bbc1fbe0-7986-475b-8408-e9e9e48f83c5';
  -- Zeilenzahlen, gemessen am 17.12.2026 lesend in prod. Weicht eine ab, ist
  -- seither etwas dazugekommen: dann abbrechen und neu messen.
  c_erwartet   constant jsonb := '{
    "mail_ausgang": 4,
    "bestand_bewegung": 49,
    "bon_position": 17,
    "bon": 15,
    "wareneingang_position": 2,
    "wareneingang": 2,
    "inventur_position": 22,
    "inventur": 2,
    "bestandskorrektur": 5,
    "kassenabschluss_zaehlung": 8,
    "kassenabschluss_korrektur": 0,
    "kassenabschluss": 3,
    "kasseneroeffnung": 1,
    "bargeld_bewegung": 5,
    "monatsabschluss": 2
  }';
  -- Tabellen, deren Unveraenderlichkeitstrigger fuer das Loeschen weichen.
  -- kassenabschluss_korrektur fehlt mit Absicht: Sie hat nichts zu loeschen,
  -- und ein Zeilentrigger feuert fuer null Zeilen nicht.
  c_tabellen   constant text[] := array[
    'bargeld_bewegung', 'bestand_bewegung', 'bestandskorrektur', 'bon',
    'bon_position', 'inventur', 'inventur_position', 'kasseneroeffnung',
    'kassenabschluss', 'kassenabschluss_zaehlung', 'monatsabschluss',
    'wareneingang', 'wareneingang_position'
  ];

  v_anker      integer;
  v_rest       integer;
  v_n          integer;
  v_tab        text;
  v_def        text;
  v_nutzer     uuid;
  v_von_vor    timestamptz;
  v_wg_vor     integer;
  v_von_nach   timestamptz;
  v_wg_nach    integer;
  v_trigger_vor  text[];
  v_trigger_nach text[];
begin
  -- Wartet ein Bon oder eine Zaehlung auf eine dieser Tabellen, lieber
  -- abbrechen als den Tresen haengen lassen. Gilt nur fuer diese Transaktion.
  perform pg_catalog.set_config('lock_timeout', '5s', true);

  select count(*) into v_anker
    from public.kassenabschluss where id = any (c_anker);

  if v_anker = 0 then
    raise notice 'Altbuchungen: Die Abrechnungen aus prod fehlen hier, es wird nichts gelöscht.';
    return;
  end if;
  if v_anker <> pg_catalog.array_length(c_anker, 1) then
    raise exception 'Nur % von % erwarteten Abrechnungen gefunden. Es wurde nichts gelöscht.',
      v_anker, pg_catalog.array_length(c_anker, 1)
      using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 1. Vorher festhalten: Periode, Bestand, Trigger.
  -- -------------------------------------------------------------------------

  -- Dieselbe Regel wie private.abschluss_periode(): die juengere von letzter
  -- Eroeffnung und letzter Abrechnung, bei Gleichstand die Eroeffnung.
  select b.zeitpunkt, b.wechselgeld into v_von_vor, v_wg_vor
    from (select e.eroeffnet_am as zeitpunkt, e.wechselgeld_cent as wechselgeld, 0 as rang
            from public.kasseneroeffnung e
          union all
          select a.zeitraum_bis, a.wechselgeld_rest_cent, 1
            from public.kassenabschluss a) b
   order by b.zeitpunkt desc, b.rang asc
   limit 1;

  if not exists (select 1 from public.kasseneroeffnung
                  where id = c_eroeffnung and eroeffnet_am = v_von_vor) then
    raise exception 'Die laufende Kassenperiode beginnt nicht mit der erwarteten Eröffnung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  create temporary table altbuchung_bestand_vor on commit drop as
    select artikel_id, menge from public.artikel_bestand;

  select pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(t.oid) order by t.tgname)
    into v_trigger_vor
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgrelid in (select pg_catalog.to_regclass('public.' || x) from pg_catalog.unnest(c_tabellen) x);

  -- -------------------------------------------------------------------------
  -- 2. Die Mengen bestimmen. Kinder folgen ihrer Kopfzeile.
  -- -------------------------------------------------------------------------

  create temporary table alt_bon on commit drop as
    select id from public.bon where kassiert_am < c_stichtag;
  create temporary table alt_wareneingang on commit drop as
    select id from public.wareneingang where lieferdatum < date '2026-12-01';
  create temporary table alt_inventur on commit drop as
    select id from public.inventur where gezaehlt_am < c_stichtag;
  create temporary table alt_bestandskorrektur on commit drop as
    select id from public.bestandskorrektur where erstellt_am < c_stichtag;
  create temporary table alt_kassenabschluss on commit drop as
    select id from public.kassenabschluss where zeitraum_bis < c_stichtag;
  create temporary table alt_monatsabschluss on commit drop as
    select id from public.monatsabschluss where monat < '2026-12';
  create temporary table alt_bewegung on commit drop as
    select id, artikel_id, menge
      from public.bestand_bewegung bb
     where bb.bon_id in (select id from alt_bon)
        or bb.wareneingang_id in (select id from alt_wareneingang)
        or bb.inventur_id in (select id from alt_inventur)
        or bb.bestandskorrektur_id in (select id from alt_bestandskorrektur)
        or (bb.bon_id is null and bb.wareneingang_id is null
            and bb.inventur_id is null and bb.bestandskorrektur_id is null
            and bb.erstellt_am < c_stichtag);

  -- Kein Bon ab dem Stichtag darf einen alten stornieren: Der Gegenbon bliebe
  -- ohne sein Gegenstueck.
  if exists (select 1 from public.bon
              where storniert_bon_id in (select id from alt_bon)
                and id not in (select id from alt_bon)) then
    raise exception 'Ein Bon ab dem 1.12. storniert einen älteren Bon. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- Wer die Anfangsbuchung traegt: die Person der letzten geloeschten
  -- Bestandskorrektur, also die, die zuletzt vor dem Stichtag gezaehlt hat.
  select bk.nutzer_id into v_nutzer
    from public.bestandskorrektur bk
   where bk.id in (select id from alt_bestandskorrektur)
   order by bk.erstellt_am desc
   limit 1;
  if v_nutzer is null then
    raise exception 'Vor dem 1.12. gibt es keine Bestandskorrektur, an die die Anfangsbuchung anschließen kann. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Trigger sichtbar entfernen.
  -- -------------------------------------------------------------------------

  foreach v_tab in array c_tabellen loop
    execute pg_catalog.format('drop trigger %I on public.%I', pg_catalog.concat(v_tab, '_unveraenderlich'), v_tab);
  end loop;

  -- -------------------------------------------------------------------------
  -- 4. Loeschen, Kinder vor Eltern, jede Zahl gegen die Messung.
  -- -------------------------------------------------------------------------

  delete from private.mail_ausgang m
   where m.bezug_id in (select id from alt_kassenabschluss union all select id from alt_monatsabschluss);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'mail_ausgang')::integer then
    raise exception 'mail_ausgang: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'mail_ausgang' using errcode = 'SK090';
  end if;

  delete from public.bestand_bewegung where id in (select id from alt_bewegung);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bestand_bewegung')::integer then
    raise exception 'bestand_bewegung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bestand_bewegung' using errcode = 'SK090';
  end if;

  delete from public.bon_position where bon_id in (select id from alt_bon);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bon_position')::integer then
    raise exception 'bon_position: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bon_position' using errcode = 'SK090';
  end if;

  -- Gegenbons zuerst: Sie zeigen per storniert_bon_id auf ihren Bon.
  delete from public.bon where id in (select id from alt_bon) and storniert_bon_id is not null;
  get diagnostics v_n = row_count;
  delete from public.bon where id in (select id from alt_bon);
  get diagnostics v_rest = row_count;
  v_n := v_n + v_rest;
  if v_n <> (c_erwartet ->> 'bon')::integer then
    raise exception 'bon: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bon' using errcode = 'SK090';
  end if;

  delete from public.wareneingang_position where wareneingang_id in (select id from alt_wareneingang);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'wareneingang_position')::integer then
    raise exception 'wareneingang_position: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'wareneingang_position' using errcode = 'SK090';
  end if;

  delete from public.wareneingang where id in (select id from alt_wareneingang);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'wareneingang')::integer then
    raise exception 'wareneingang: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'wareneingang' using errcode = 'SK090';
  end if;

  delete from public.inventur_position where inventur_id in (select id from alt_inventur);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'inventur_position')::integer then
    raise exception 'inventur_position: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'inventur_position' using errcode = 'SK090';
  end if;

  delete from public.inventur where id in (select id from alt_inventur);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'inventur')::integer then
    raise exception 'inventur: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'inventur' using errcode = 'SK090';
  end if;

  delete from public.bestandskorrektur where id in (select id from alt_bestandskorrektur);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bestandskorrektur')::integer then
    raise exception 'bestandskorrektur: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bestandskorrektur' using errcode = 'SK090';
  end if;

  delete from public.kassenabschluss_zaehlung where kassenabschluss_id in (select id from alt_kassenabschluss);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kassenabschluss_zaehlung')::integer then
    raise exception 'kassenabschluss_zaehlung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss_zaehlung' using errcode = 'SK090';
  end if;

  -- Korrekturen gibt es keine; trifft es doch eine, haelt sie der Trigger auf.
  select count(*) into v_n from public.kassenabschluss_korrektur
   where kassenabschluss_id in (select id from alt_kassenabschluss);
  if v_n <> (c_erwartet ->> 'kassenabschluss_korrektur')::integer then
    raise exception 'kassenabschluss_korrektur: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss_korrektur' using errcode = 'SK090';
  end if;

  delete from public.kassenabschluss where id in (select id from alt_kassenabschluss);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kassenabschluss')::integer then
    raise exception 'kassenabschluss: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss' using errcode = 'SK090';
  end if;

  delete from public.kasseneroeffnung where eroeffnet_am < c_stichtag and id <> c_eroeffnung;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kasseneroeffnung')::integer then
    raise exception 'kasseneroeffnung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kasseneroeffnung' using errcode = 'SK090';
  end if;

  delete from public.bargeld_bewegung where gebucht_am < c_stichtag;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bargeld_bewegung')::integer then
    raise exception 'bargeld_bewegung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bargeld_bewegung' using errcode = 'SK090';
  end if;

  delete from public.monatsabschluss where id in (select id from alt_monatsabschluss);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'monatsabschluss')::integer then
    raise exception 'monatsabschluss: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'monatsabschluss' using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Trigger wieder anlegen, wortgleich mit vorher.
  -- -------------------------------------------------------------------------

  foreach v_tab in array c_tabellen loop
    execute pg_catalog.format(
      'create trigger %I before update or delete on public.%I '
      'for each row execute function private.verweigere_aenderung()',
      pg_catalog.concat(v_tab, '_unveraenderlich'), v_tab);
  end loop;

  select pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(t.oid) order by t.tgname)
    into v_trigger_nach
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgrelid in (select pg_catalog.to_regclass('public.' || x) from pg_catalog.unnest(c_tabellen) x);

  if v_trigger_nach is distinct from v_trigger_vor then
    raise exception 'Die Trigger stehen nach dem Löschen nicht wie vorher da. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 6. Anfangsbestand zum 30.11.2026, dann den Zaehler zurueckstellen.
  -- -------------------------------------------------------------------------

  insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
  values (c_anfang_id, v_nutzer,
          'Anfangsbestand zum 1.12.2026. Die Buchungen davor wurden gelöscht.',
          c_anfang_am);

  insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
  select ab.artikel_id, ab.summe, 'korrektur'::public.bestand_typ, c_anfang_id, v_nutzer, c_anfang_am
    from (select artikel_id, sum(menge)::integer as summe
            from alt_bewegung
           group by artikel_id) ab
   where ab.summe <> 0;

  -- Der Fortschreibungstrigger hat die Anfangsbuchung eben auf den Zaehler
  -- addiert, das Loeschen davor aber nichts abgezogen.
  update public.artikel_bestand ab
     set menge = v.menge
    from altbuchung_bestand_vor v
   where v.artikel_id = ab.artikel_id
     and ab.menge <> v.menge;

  -- -------------------------------------------------------------------------
  -- 7. Zusicherungen. Faellt eine, rollt die ganze Migration zurueck.
  -- -------------------------------------------------------------------------

  if exists (select 1 from public.artikel_bestand ab
               full join altbuchung_bestand_vor v using (artikel_id)
              where ab.menge is distinct from v.menge) then
    raise exception 'Der Bestand eines Getränks hat sich verändert. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from public.artikel_bestand ab
              where ab.menge <> coalesce((select sum(bb.menge) from public.bestand_bewegung bb
                                           where bb.artikel_id = ab.artikel_id), 0)) then
    raise exception 'Bestand und Bewegungen passen nicht mehr zusammen. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  select b.zeitpunkt, b.wechselgeld into v_von_nach, v_wg_nach
    from (select e.eroeffnet_am as zeitpunkt, e.wechselgeld_cent as wechselgeld, 0 as rang
            from public.kasseneroeffnung e
          union all
          select a.zeitraum_bis, a.wechselgeld_rest_cent, 1
            from public.kassenabschluss a) b
   order by b.zeitpunkt desc, b.rang asc
   limit 1;
  if v_von_nach is distinct from v_von_vor or v_wg_nach is distinct from v_wg_vor then
    raise exception 'Die laufende Kassenperiode hätte sich verändert. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from public.bon where kassiert_am < c_stichtag)
     or exists (select 1 from public.wareneingang where lieferdatum < date '2026-12-01')
     or exists (select 1 from public.inventur where gezaehlt_am < c_stichtag)
     or exists (select 1 from public.kassenabschluss where zeitraum_bis < c_stichtag)
     or exists (select 1 from public.bargeld_bewegung where gebucht_am < c_stichtag)
     or exists (select 1 from public.monatsabschluss where monat < '2026-12')
     or exists (select 1 from public.kasseneroeffnung where eroeffnet_am < c_stichtag and id <> c_eroeffnung)
     or exists (select 1 from public.bestandskorrektur where erstellt_am < c_stichtag and id <> c_anfang_id)
     or exists (select 1 from public.bestand_bewegung where erstellt_am < c_stichtag
                   and bestandskorrektur_id is distinct from c_anfang_id) then
    raise exception 'Vor dem 1.12. steht noch eine Buchung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from private.mail_ausgang m
              where m.bezug_id in (select id from alt_kassenabschluss union all select id from alt_monatsabschluss)) then
    raise exception 'Eine Mail zeigt noch auf eine gelöschte Abrechnung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  raise notice 'Altbuchungen: vor dem 1.12.2026 entfernt, Anfangsbestand für % Getränke gebucht.',
    (select count(*) from public.bestand_bewegung where bestandskorrektur_id = c_anfang_id);
end
$bereinigen$;
