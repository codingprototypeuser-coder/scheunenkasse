-- ---------------------------------------------------------------------------
-- Die Inventur vom 18.12.2026, 11:59, entfernen (Spezifikation 3.86).
--
-- EINE EINMALIGE DATENBEREINIGUNG, KEINE NEUE REGEL. Der Projektinhaber hat am
-- 18.12.2026 entschieden, dass diese eine Inventur aus der Liste verschwindet
-- ("Lösch die Inventur von 11:59 auch aus der Liste"). Sie war Teil eines
-- Tests zu zweit: Um 11:56 stand eine Bestandskorrektur "Test mit
-- Martina" davor, um 11:59 die Inventur "Inventur am 18.12.26 mit Martina",
-- die genau den Stand nach dieser Korrektur bestaetigte. Die Korrektur ist um
-- 15:17 durch eine Gegenbuchung ueber bestand_korrigieren zurueckgenommen;
-- beide Korrekturen bleiben, nur die Inventur geht.
--
-- WARUM HIER UND NICHT IM SQL-EDITOR: wie in
-- 20261217190000_altbuchungen_vor_dezember.sql. Wer eine Buchungszeile
-- anfasst, entfernt den Trigger sichtbar und legt ihn wieder an, in einer
-- Migration, die im Review steht.
--
-- DER BESTAND BLEIBT UNBERUEHRT. Jede Position der Inventur hat gezaehlt
-- gleich Soll, deshalb gibt es zu ihr keine einzige Bestandsbewegung; der
-- Block prueft beides, bevor er loescht. Keine Mail und kein
-- Monatsbericht zeigt auf sie (gelesen am 18.12.2026 in prod).
--
-- NUR PROD. Die Datei laeuft auch in dev (Abbild, test:db). Sie haengt an der
-- Kennung der Inventur, die es nur in prod gibt. Fehlt sie, endet der Block
-- ohne eine einzige Aenderung, auch an keinem Trigger.
--
-- Fehlercode dieser Migration:
--   SK090  wie in der Unveraenderlichkeit; hier nur fuer die Zusicherungen
-- ---------------------------------------------------------------------------

do $entfernen$
declare
  c_inventur  constant uuid := '0ed6e3ff-eda6-4eab-8d99-c8b65982a954';
  -- Gemessen am 18.12.2026 lesend in prod.
  c_positionen constant integer := 9;
  -- Kinder vor Eltern.
  c_tabellen  constant text[] := array['inventur_position', 'inventur'];

  v_n            integer;
  v_tab          text;
  v_trigger_vor  text[];
  v_trigger_nach text[];
begin
  -- Lieber abbrechen, als den Tresen warten zu lassen. Gilt nur hier.
  perform pg_catalog.set_config('lock_timeout', '5s', true);

  if not exists (select 1 from public.inventur where id = c_inventur) then
    raise notice 'Testinventur: Die Inventur aus prod fehlt hier, es wird nichts gelöscht.';
    return;
  end if;

  -- -------------------------------------------------------------------------
  -- 1. Ist es wirklich diese Inventur, und hat sie keine Spur im Bestand?
  -- -------------------------------------------------------------------------

  if not exists (
    select 1 from public.inventur i
     where i.id = c_inventur
       and i.bemerkung = 'Inventur am 18.12.26 mit Martina'
       and (i.gezaehlt_am at time zone 'Europe/Berlin')::date = date '2026-12-18'
  ) then
    raise exception 'Die Inventur trägt nicht die erwartete Bemerkung oder nicht das erwartete Datum. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  select count(*) into v_n from public.inventur_position where inventur_id = c_inventur;
  if v_n <> c_positionen then
    raise exception 'Die Inventur hat % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_positionen
      using errcode = 'SK090';
  end if;

  if exists (select 1 from public.inventur_position
              where inventur_id = c_inventur and ist_menge <> soll_menge) then
    raise exception 'Die Inventur hat eine Differenz und damit den Bestand verändert. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from public.bestand_bewegung where inventur_id = c_inventur) then
    raise exception 'Zur Inventur gibt es eine Bestandsbewegung. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from private.mail_ausgang where bezug_id = c_inventur) then
    raise exception 'Eine Mail zeigt auf die Inventur. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  create temporary table testinventur_bestand_vor on commit drop as
    select artikel_id, menge from public.artikel_bestand;

  select pg_catalog.array_agg(pg_catalog.pg_get_triggerdef(t.oid) order by t.tgname)
    into v_trigger_vor
    from pg_catalog.pg_trigger t
   where not t.tgisinternal
     and t.tgrelid in (select pg_catalog.to_regclass('public.' || x) from pg_catalog.unnest(c_tabellen) x);

  -- -------------------------------------------------------------------------
  -- 2. Trigger sichtbar entfernen.
  -- -------------------------------------------------------------------------

  foreach v_tab in array c_tabellen loop
    execute pg_catalog.format('drop trigger %I on public.%I', pg_catalog.concat(v_tab, '_unveraenderlich'), v_tab);
  end loop;

  -- -------------------------------------------------------------------------
  -- 3. Loeschen, Kinder vor Eltern, jede Zahl gegen die Messung.
  -- -------------------------------------------------------------------------

  delete from public.inventur_position where inventur_id = c_inventur;
  get diagnostics v_n = row_count;
  if v_n <> c_positionen then
    raise exception 'inventur_position: % statt % Zeilen. Es wurde nichts gelöscht.', v_n, c_positionen
      using errcode = 'SK090';
  end if;

  delete from public.inventur where id = c_inventur;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'inventur: % statt 1 Zeile. Es wurde nichts gelöscht.', v_n
      using errcode = 'SK090';
  end if;

  -- -------------------------------------------------------------------------
  -- 4. Trigger wieder anlegen, wortgleich mit vorher.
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
  -- 5. Zusicherungen. Faellt eine, rollt die ganze Migration zurueck.
  -- -------------------------------------------------------------------------

  if exists (select 1 from public.inventur where id = c_inventur)
     or exists (select 1 from public.inventur_position where inventur_id = c_inventur) then
    raise exception 'Die Inventur steht noch da. Es wurde nichts gelöscht.'
      using errcode = 'SK090';
  end if;

  if exists (select 1 from public.artikel_bestand ab
               full join testinventur_bestand_vor v using (artikel_id)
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

  raise notice 'Testinventur: Die Inventur vom 18.12.2026, 11:59, ist entfernt.';
end
$entfernen$;
