-- ---------------------------------------------------------------------------
-- Alle Bons und Kassenvorgaenge bis zum 19.12.2026 entfernen
-- (Spezifikation 3.88).
--
-- EINE EINMALIGE DATENBEREINIGUNG, KEINE NEUE REGEL. Der Projektinhaber hat am
-- 19.12.2026 entschieden ("Bitte lösche alle Kassenbewegungen und Bons aus der
-- Datenbank. Stammdaten müssen erhalten bleiben"), dass in prod alle Bons und
-- alle Kassenvorgaenge verschwinden. Auf Rueckfragen gewaehlt: nur prod, nur
-- Bons und Kasse, der Bestand bleibt, die Kasseneroeffnung vom 19.12.2026,
-- 18:35, und die Einlage von 18:34 bleiben, die Bonnummern beginnen neu bei 1.
-- Ab dem naechsten Eintrag gilt wieder F-53/F-64: Die Trigger stehen am Ende
-- dieser Datei genau so da wie vorher.
--
-- WARUM HIER UND NICHT IM SQL-EDITOR: wie in
-- 20261217190000_altbuchungen_vor_dezember.sql. Wer eine Buchungszeile
-- anfasst, entfernt den Trigger sichtbar und legt ihn wieder an, in einer
-- Migration, die im Review steht.
--
-- NUR PROD. Die Datei laeuft auch in dev (Abbild, test:db), dort liegen aber
-- bewusst behaltene Testdaten. Deshalb haengt alles an drei Kennungen, die es
-- nur in prod gibt: den beiden Abrechnungen und der Eroeffnung, die bleibt,
-- gemessen am 19.12.2026 lesend in prod. Fehlen alle drei, endet der Block
-- ohne eine einzige Aenderung, auch an keinem Trigger. Fehlt nur ein Teil,
-- bricht er ab.
--
-- WAS WEGFAELLT (gemessen am 19.12.2026, 19:35):
--   bon                  alle 10 (Nummern 16 bis 25) samt 19 Positionen
--   bestand_bewegung     die 19 Bewegungen dieser Bons (Verkauf und Storno)
--   kassenabschluss      beide Abrechnungen samt 8 Zaehlzeilen und
--                        6 Korrekturen
--   kasseneroeffnung     3 von 4; es bleibt die vom 19.12.2026, 18:35
--   bargeld_bewegung     2 von 3; es bleibt die Einlage vom 19.12.2026, 18:34
--   private.mail_ausgang die 8 Mails, deren bezug_id auf eine der beiden
--                        Abrechnungen zeigt (mail_daten faende sonst nichts)
-- Eine Monatsabrechnung gibt es nicht; der Block prueft das nur.
--
-- WAS BLEIBT: Einkaeufe, Inventuren, Bestandskorrekturen und ihre
-- Bewegungen, Preise, Getraenke, Geschaefte, Nutzer.
--
-- DIE LAUFENDE KASSENPERIODE BLEIBT. Sie beginnt mit der Eroeffnung von
-- 18:35 (private.abschluss_periode() nimmt die juengere von letzter
-- Eroeffnung und letzter Abrechnung). Steht seither ein Bon, eine weitere
-- Abrechnung oder ein weiterer Bargeldvorgang in der Datenbank, stimmt eine
-- der Zahlen unten nicht mehr, und der Block aendert nichts.
--
-- DER BESTAND BLEIBT, WIE ER IST (Entscheidung des Inhabers). Die Bons haben
-- zusammen 304 Stueck aus dem Bestand genommen. Sammelkorrekturen fassen ihre
-- Bewegungen je Getraenk zusammen: ein Kopf in bestandskorrektur und je
-- Getraenk eine Bewegung vom Typ korrektur. Sie tragen das Konto, das die
-- Eroeffnung gebucht hat, die bleibt.
--
-- DREI SAMMELKORREKTUREN, NICHT EINE. Die drei Inventuren bleiben (17.12.,
-- 18:34 und 18:37, und 18.12., 22:11), und jede haelt den Soll-Bestand ihres
-- Zaehlzeitpunkts fest. inventur_vergleich rechnet je Fenster zwischen zwei
-- Inventuren "Anfang plus Bewegungen"; laege die ganze Korrektur am 19.12.,
-- ginge kein Fenster mehr auf, auch nicht das bis zur naechsten Inventur.
-- Deshalb bleibt jede Menge in ihrem Abschnitt: je Abschnitt zwischen zwei
-- Inventuren ein Kopf, datiert auf die letzte geloeschte Bewegung dieses
-- Abschnitts. Gemessen am 19.12.2026: vor dem 17.12. 2 Stueck (2 Getraenke),
-- zwischen 17.12. und 18.12. abends 298 Stueck (8 Getraenke), danach
-- 4 Stueck (2 Getraenke). Mehr als ein Kopf je Abschnitt geht nicht
-- (bestand_bewegung_je_korrektur_und_artikel), weniger traegt nicht.
--
-- DER ZAEHLER: bestand_bewegung_fortschreiben laeuft nur AFTER INSERT. Das
-- Loeschen laesst artikel_bestand also stehen, die Sammelkorrektur zaehlte ihn
-- dagegen ein zweites Mal herunter. Der Block setzt ihn danach zurueck und
-- prueft je Getraenk: gleich dem Stand vor der Migration und gleich der Summe
-- der Bewegungen (F-36).
--
-- DIE BONNUMMERN: private.bon_nummer_zaehler traegt keinen Trigger (siehe
-- 20260903080000_unveraenderlichkeit.sql). Die Zeile des Jahres 2026 faellt
-- weg; private.naechste_bonnummer legt sie beim naechsten Bon mit 1 neu an.
-- Das geht nur, weil danach kein Bon des Jahres mehr steht (bon_nummer_je_jahr).
--
-- Fehlercode dieser Migration:
--   SK090  wie in der Unveraenderlichkeit; hier nur fuer die Zusicherungen
-- ---------------------------------------------------------------------------

do $leeren$
declare
  -- Die Eroeffnung und die Einlage, die bleiben (19.12.2026, 18:35 und 18:34).
  c_eroeffnung constant uuid := 'b79f1efa-23e1-4980-9bf1-51207bc5f7e4';
  c_einlage    constant uuid := '71efc147-2a7c-4d13-9388-f38758301f1f';
  -- Die beiden Abrechnungen in prod (gelesen am 19.12.2026).
  c_abrechnungen constant uuid[] := array[
    'e1c1fe7e-c6ac-4c56-a77c-8b188aeded98',
    'e61a8636-3167-4743-8318-f544cb11e804'
  ]::uuid[];
  -- Die Koepfe der Sammelkorrekturen, in der Reihenfolge der Abschnitte.
  c_sammel_ids constant uuid[] := array[
    '09366a77-4bae-40b3-9e0e-efa34373ce70',
    '72b1d4cd-5873-499d-b3ae-3ed76b318579',
    '2d93922f-30c8-4846-85e0-3dc6c394778b'
  ]::uuid[];
  c_jahr       constant integer := 2026;
  c_letzte_nummer constant bigint := 25;
  -- Zeilenzahlen, gemessen am 19.12.2026 lesend in prod. Weicht eine ab, ist
  -- seither etwas dazugekommen: dann abbrechen und neu messen.
  c_erwartet   constant jsonb := '{
    "mail_ausgang": 8,
    "bestand_bewegung": 19,
    "bon_position": 19,
    "bon": 10,
    "kassenabschluss_zaehlung": 8,
    "kassenabschluss_korrektur": 6,
    "kassenabschluss": 2,
    "kasseneroeffnung": 3,
    "bargeld_bewegung": 2,
    "monatsabschluss": 0,
    "sammelkoepfe": 3,
    "sammelkorrektur": 12
  }';
  -- Tabellen, deren Unveraenderlichkeitstrigger fuer das Loeschen weichen.
  -- monatsabschluss fehlt mit Absicht: Sie hat nichts zu loeschen.
  c_tabellen   constant text[] := array[
    'bargeld_bewegung', 'bestand_bewegung', 'bon', 'bon_position',
    'kasseneroeffnung', 'kassenabschluss', 'kassenabschluss_korrektur',
    'kassenabschluss_zaehlung'
  ];

  v_anker      integer;
  v_rest       integer;
  v_n          integer;
  v_tab        text;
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

  select (select count(*) from public.kassenabschluss where id = any (c_abrechnungen))
       + (select count(*) from public.kasseneroeffnung where id = c_eroeffnung)
    into v_anker;

  if v_anker = 0 then
    raise notice 'Bons und Kasse: Die Abrechnungen und die Eröffnung aus prod fehlen hier, es wird nichts gelöscht.';
    return;
  end if;
  if v_anker <> pg_catalog.array_length(c_abrechnungen, 1) + 1 then
    raise exception 'Nur % von % erwarteten Abrechnungen und Eröffnungen gefunden. Es wurde nichts gelöscht.',
      v_anker, pg_catalog.array_length(c_abrechnungen, 1) + 1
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

  select e.nutzer_id into v_nutzer
    from public.kasseneroeffnung e
   where e.id = c_eroeffnung and e.eroeffnet_am = v_von_vor;
  if v_nutzer is null then
    raise exception 'Die laufende Kassenperiode beginnt nicht mit der erwarteten Eröffnung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;
  if not exists (select 1 from public.bargeld_bewegung where id = c_einlage) then
    raise exception 'Die Einlage, die bleiben soll, fehlt. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- Seit der Eroeffnung, die bleibt, darf nichts kassiert worden sein: Ein
  -- solcher Bon gehoerte zur laufenden Periode und nicht zu den Probedaten.
  if exists (select 1 from public.bon where kassiert_am >= v_von_vor) then
    raise exception 'Seit der Eröffnung vom 19.12.2026, 18:35, ist ein Bon kassiert worden. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if not exists (select 1 from private.bon_nummer_zaehler
                  where jahr = c_jahr and letzte_nummer = c_letzte_nummer) then
    raise exception 'Der Zähler der Bonnummern steht nicht auf %. Es wurde nichts gelöscht.', c_letzte_nummer
      using errcode = 'SK090';
  end if;

  create temporary table leeren_bestand_vor on commit drop as
    select artikel_id, menge from public.artikel_bestand;

  select pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(t.oid) order by t.tgname)
    into v_trigger_vor
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgrelid in (select pg_catalog.to_regclass('public.' || x) from pg_catalog.unnest(c_tabellen) x);

  -- -------------------------------------------------------------------------
  -- 2. Die Mengen bestimmen. Kinder folgen ihrer Kopfzeile.
  -- -------------------------------------------------------------------------

  create temporary table leeren_kassenabschluss on commit drop as
    select id from public.kassenabschluss;
  -- Der Abschnitt einer Bewegung: wie viele Inventuren vor ihr liegen. Die
  -- Grenze ist gezaehlt_am, die Zeit der Bewegung erstellt_am, beides wie in
  -- inventur_vergleich.
  create temporary table leeren_bewegung on commit drop as
    select bb.id, bb.artikel_id, bb.menge, bb.erstellt_am,
           (select count(*) from public.inventur i
             where i.gezaehlt_am < bb.erstellt_am)::integer as abschnitt
      from public.bestand_bewegung bb
     where bb.bon_id is not null;

  -- inventur_vergleich nimmt das Fenster offen; eine Bewegung genau auf einer
  -- Grenze gehoerte zu keinem Abschnitt.
  if exists (select 1 from leeren_bewegung lb
               join public.inventur i on i.gezaehlt_am = lb.erstellt_am) then
    raise exception 'Eine Bewegung eines Bons liegt genau auf dem Zeitpunkt einer Inventur. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- Je Abschnitt ein Kopf, datiert auf seine letzte geloeschte Bewegung: Der
  -- Zeitpunkt liegt damit sicher im Abschnitt.
  create temporary table leeren_sammel on commit drop as
    select a.abschnitt,
           c_sammel_ids[row_number() over (order by a.abschnitt)] as id,
           a.am
      from (select abschnitt, max(erstellt_am) as am
              from leeren_bewegung
             group by abschnitt) a;

  select count(*) into v_n from leeren_sammel where id is not null;
  if v_n <> (c_erwartet ->> 'sammelkoepfe')::integer
     or exists (select 1 from leeren_sammel where id is null) then
    raise exception 'Sammelkorrekturen: % statt % Abschnitte. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'sammelkoepfe' using errcode = 'SK090';
  end if;
  if exists (select 1 from leeren_sammel where am >= v_von_vor) then
    raise exception 'Eine Sammelkorrektur läge nicht vor der Eröffnung, die bleibt. Es wurde nichts gelöscht.'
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
   where m.bezug_id in (select id from leeren_kassenabschluss);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'mail_ausgang')::integer then
    raise exception 'mail_ausgang: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'mail_ausgang' using errcode = 'SK090';
  end if;

  delete from public.bestand_bewegung where id in (select id from leeren_bewegung);
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bestand_bewegung')::integer then
    raise exception 'bestand_bewegung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bestand_bewegung' using errcode = 'SK090';
  end if;

  delete from public.bon_position;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bon_position')::integer then
    raise exception 'bon_position: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bon_position' using errcode = 'SK090';
  end if;

  -- Gegenbons zuerst: Sie zeigen per storniert_bon_id auf ihren Bon.
  delete from public.bon where storniert_bon_id is not null;
  get diagnostics v_n = row_count;
  delete from public.bon;
  get diagnostics v_rest = row_count;
  v_n := v_n + v_rest;
  if v_n <> (c_erwartet ->> 'bon')::integer then
    raise exception 'bon: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bon' using errcode = 'SK090';
  end if;

  delete from public.kassenabschluss_zaehlung;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kassenabschluss_zaehlung')::integer then
    raise exception 'kassenabschluss_zaehlung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss_zaehlung' using errcode = 'SK090';
  end if;

  delete from public.kassenabschluss_korrektur;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kassenabschluss_korrektur')::integer then
    raise exception 'kassenabschluss_korrektur: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss_korrektur' using errcode = 'SK090';
  end if;

  delete from public.kassenabschluss;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kassenabschluss')::integer then
    raise exception 'kassenabschluss: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kassenabschluss' using errcode = 'SK090';
  end if;

  delete from public.kasseneroeffnung where id <> c_eroeffnung;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'kasseneroeffnung')::integer then
    raise exception 'kasseneroeffnung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'kasseneroeffnung' using errcode = 'SK090';
  end if;

  delete from public.bargeld_bewegung where id <> c_einlage;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'bargeld_bewegung')::integer then
    raise exception 'bargeld_bewegung: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'bargeld_bewegung' using errcode = 'SK090';
  end if;

  -- Monatsabrechnungen gibt es keine; trifft es doch eine, bricht der Block
  -- hier ab, bevor ihr Trigger gefragt waere.
  select count(*) into v_n from public.monatsabschluss;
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
  -- 6. Sammelkorrekturen, dann den Zaehler des Bestands zurueckstellen.
  -- -------------------------------------------------------------------------

  insert into public.bestandskorrektur (id, nutzer_id, kommentar, erstellt_am)
  select s.id, v_nutzer,
         'Die Bons bis zum 19.12.2026 wurden gelöscht. Diese Buchung hält den Bestand, wie er war.',
         s.am
    from leeren_sammel s;

  insert into public.bestand_bewegung (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id, erstellt_am)
  select lb.artikel_id, sum(lb.menge)::integer, 'korrektur'::public.bestand_typ, s.id, v_nutzer, s.am
    from leeren_bewegung lb
    join leeren_sammel s on s.abschnitt = lb.abschnitt
   group by lb.artikel_id, s.id, s.am
  having sum(lb.menge) <> 0;
  get diagnostics v_n = row_count;
  if v_n <> (c_erwartet ->> 'sammelkorrektur')::integer then
    raise exception 'Sammelkorrekturen: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_erwartet ->> 'sammelkorrektur' using errcode = 'SK090';
  end if;
  -- Ein Kopf ohne Zeile staende als leere Korrektur in der Liste.
  if exists (select 1 from leeren_sammel s
              where not exists (select 1 from public.bestand_bewegung bb
                                 where bb.bestandskorrektur_id = s.id)) then
    raise exception 'Eine Sammelkorrektur hätte keine Zeile. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- Der Fortschreibungstrigger hat die Sammelkorrekturen eben vom Zaehler
  -- abgezogen, das Loeschen davor aber nichts zurueckgegeben.
  update public.artikel_bestand ab
     set menge = v.menge
    from leeren_bestand_vor v
   where v.artikel_id = ab.artikel_id
     and ab.menge <> v.menge;

  -- -------------------------------------------------------------------------
  -- 7. Bonnummern: Die Zeile des Jahres faellt weg, der naechste Bon ist Nr. 1.
  -- -------------------------------------------------------------------------

  delete from private.bon_nummer_zaehler where jahr = c_jahr;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'bon_nummer_zaehler: % statt 1 Zeile. Es wurde nichts gelöscht.', v_n using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 8. Zusicherungen. Faellt eine, rollt die ganze Migration zurueck.
  -- -------------------------------------------------------------------------

  if exists (select 1 from public.artikel_bestand ab
               full join leeren_bestand_vor v using (artikel_id)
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

  if exists (select 1 from public.bon)
     or exists (select 1 from public.bon_position)
     or exists (select 1 from public.bestand_bewegung where bon_id is not null)
     or exists (select 1 from public.kassenabschluss)
     or exists (select 1 from public.kassenabschluss_zaehlung)
     or exists (select 1 from public.kassenabschluss_korrektur)
     or exists (select 1 from public.monatsabschluss)
     or exists (select 1 from public.kasseneroeffnung where id <> c_eroeffnung)
     or exists (select 1 from public.bargeld_bewegung where id <> c_einlage)
     or exists (select 1 from private.bon_nummer_zaehler where jahr = c_jahr) then
    raise exception 'Es steht noch ein Bon oder ein Kassenvorgang da, der wegfallen sollte. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if (select count(*) from public.kasseneroeffnung) <> 1
     or (select count(*) from public.bargeld_bewegung) <> 1 then
    raise exception 'Die Eröffnung oder die Einlage, die bleiben soll, steht nicht mehr da. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from private.mail_ausgang m
              where m.bezug_id in (select id from leeren_kassenabschluss)) then
    raise exception 'Eine Mail zeigt noch auf eine gelöschte Abrechnung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  -- Je Inventur: Was vor ihr geloescht wurde, steht vor ihr als Korrektur.
  -- Daran haengt, dass jeder Inventurvergleich weiter aufgeht.
  if exists (
    select 1
      from public.inventur i
      cross join (select distinct artikel_id from leeren_bewegung) a
     where coalesce((select sum(lb.menge) from leeren_bewegung lb
                      where lb.artikel_id = a.artikel_id and lb.erstellt_am < i.gezaehlt_am), 0)
           <>
           coalesce((select sum(bb.menge) from public.bestand_bewegung bb
                      where bb.artikel_id = a.artikel_id
                        and bb.bestandskorrektur_id = any (c_sammel_ids)
                        and bb.erstellt_am < i.gezaehlt_am), 0)) then
    raise exception 'Eine Sammelkorrektur liegt nicht im Abschnitt ihrer Bons. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  raise notice 'Bons und Kasse: geleert, % Sammelkorrekturen mit % Zeilen gebucht.',
    (select count(*) from public.bestandskorrektur where id = any (c_sammel_ids)),
    (select count(*) from public.bestand_bewegung where bestandskorrektur_id = any (c_sammel_ids));
end
$leeren$;
