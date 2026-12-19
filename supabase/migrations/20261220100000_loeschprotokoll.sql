-- ---------------------------------------------------------------------------
-- Loeschprotokoll und Loeschsperre (Spezifikation 3.89).
--
-- Ein Admin darf kuenftig eine Abrechnung, eine Inventur oder einen Einkauf
-- loeschen. Diese Migration legt nur das Fundament; die Loeschfunktionen
-- folgen in eigenen Migrationen:
--
--   1. public.loeschprotokoll: je geloeschtem Eintrag genau eine Zeile mit
--      Art, Kennung, Person, Zeitpunkt, Begruendung, Bezeichnung, der
--      Uebersicht der Auswirkung und der Transaktion. Unveraenderlich wie die
--      Buchungstabellen, lesbar nur fuer Admins, schreibbar nur fuer den
--      Eigentuemer (die Loeschfunktionen laufen als security definer).
--   2. private.verweigere_aenderung bekommt Ausnahme 4: Ein delete auf einer
--      der acht betroffenen Buchungstabellen geht durch, wenn eine
--      Protokollzeile DERSELBEN Transaktion mit passender Art und Kennung
--      existiert.
--   3. private.geloeschte_kennung_abweisen: Eine geloeschte Kennung laesst
--      sich nicht erneut buchen (SK164). Sonst kaeme ein Geraet, das den
--      Eintrag offline noch einmal schickt, mit einem Eintrag zurueck, den es
--      laut Protokoll nicht mehr gibt.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Die Tabelle
-- ---------------------------------------------------------------------------

create table public.loeschprotokoll (
  id            uuid        primary key default gen_random_uuid(),
  art           text        not null,
  eintrag_id    uuid        not null,
  geloescht_von uuid        not null references public.nutzer_profil (id) on delete restrict,
  geloescht_am  timestamptz not null default clock_timestamp(),
  begruendung   text        not null,
  bezeichnung   text        not null,
  auswirkung    jsonb       not null,
  transaktion   xid8        not null default pg_catalog.pg_current_xact_id(),
  constraint loeschprotokoll_art_bekannt
    check (art in ('abrechnung', 'inventur', 'einkauf')),
  constraint loeschprotokoll_begruendung_brauchbar
    check (length(btrim(begruendung)) >= 3 and length(begruendung) <= 500),
  constraint loeschprotokoll_eintrag_einmal
    unique (art, eintrag_id)
);

comment on table public.loeschprotokoll is
  'Je geloeschter Abrechnung, Inventur oder Einkauf genau eine Zeile '
  '(Spezifikation 3.89). Unveraenderlich. Die Spalte transaktion bindet '
  'Ausnahme 4 von private.verweigere_aenderung an die Transaktion, die die '
  'Zeile geschrieben hat. Lesbar nur fuer Admins.';

-- RLS ist die zweite Schicht hinter den Privilegien. Gelesen wird ueber die
-- Policy; geschrieben wird nur vom Eigentuemer, also aus den Loeschfunktionen.
alter table public.loeschprotokoll enable row level security;

revoke all on table public.loeschprotokoll from public, anon, authenticated, service_role;
grant select on table public.loeschprotokoll to authenticated;

create policy loeschprotokoll_lesen on public.loeschprotokoll
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'admin');

-- Unveraenderlich wie die Buchungstabellen. Die Trigger einzeln, weil die
-- Schleife aus 20260903080000_unveraenderlichkeit.sql schon gelaufen ist; die
-- Menge prueft supabase/tests/080_unveraenderlichkeit.sql. Der
-- truncate-Trigger ist nicht optional: truncate geht an Zeilentriggern und an
-- RLS vorbei.
create trigger loeschprotokoll_unveraenderlich
  before update or delete on public.loeschprotokoll
  for each row execute function private.verweigere_aenderung();

create trigger loeschprotokoll_kein_truncate
  before truncate on public.loeschprotokoll
  for each statement execute function private.verweigere_aenderung();

-- ---------------------------------------------------------------------------
-- 2. Die Aenderungssperre bekommt ihre vierte Ausnahme
-- ---------------------------------------------------------------------------

-- private.verweigere_aenderung: juengste Fassung 20261127100000_pflichtbestaetigung.sql.
-- Woertlich kopiert, ergaenzt um Ausnahme 4; die Kommentare zaehlen vier.
-- Der delete-Satz ist gekuerzt: Seit 3.89 verschwindet ein Eintrag, wenn ein
-- Admin ihn loescht, und der zweite Satz stimmte nicht mehr.
create or replace function private.verweigere_aenderung()
returns trigger
language plpgsql
-- SECURITY DEFINER seit Etappe 4, vorher security invoker: Die Ausnahme unten
-- liest vier Tabellen, und sie muss die WAHRE Antwort bekommen. Liefe sie mit
-- den Rechten des Aufrufers, filterte dessen RLS die Zeilen weg, und ein
-- gebuchter Artikel saehe fuer einen Benutzer unberuehrt aus. Eine Ausnahme,
-- die an den Daten haengt, ist nur so gut wie ihr Blick auf die Daten.
security definer
set search_path = ''
as $$
begin
  -- ZUERST der TRUNCATE-Zweig, und in einer eigenen Anweisung: Bei einem
  -- Trigger auf Anweisungsebene gibt es weder old noch new, und jeder Zugriff
  -- darauf braeche ab. Die Reihenfolge ist also nicht Geschmack.
  if tg_op = 'TRUNCATE' then
    raise exception 'Die Tabelle % enthält Buchungen und kann nicht geleert werden.', tg_table_name
      using errcode = 'SK090';
  end if;

  -- Ausnahme 1 von vier: die nachtraegliche Gegenzeichnung eines
  -- Kassenabschlusses (F-52).
  --
  -- Die Weisse Liste ist ein jsonb-DIFFERENZVERGLEICH und keine aufgezaehlte
  -- Spaltenliste. Der Unterschied ist der Zweck: Eine Aufzaehlung prueft, was
  -- sie kennt — eine spaeter hinzugefuegte Spalte fiele still durchs Raster und
  -- waere ab dann aenderbar. Der Differenzvergleich schuetzt jede kuenftige
  -- Spalte automatisch mit, weil er verlangt, dass ALLES UEBRIGE gleich bleibt.
  --
  -- Nur von NULL aus, und nur beide Spalten zusammen: Ein zweites Gegenzeichnen
  -- waere eine Umschreibung der Geschichte, ein Zuruecknehmen erst recht, und
  -- ein Zeitpunkt ohne Unterzeichner ist eine halbe Aussage.
  -- GESCHACHTELT und nicht als eine and-Kette: plpgsql loest die Feldzugriffe
  -- eines Ausdrucks vollstaendig auf, bevor es ihn auswertet. Stuende
  -- old.gegenzeichner_id in derselben Bedingung wie die Tabellenpruefung,
  -- braeche jeder Trigger auf jeder ANDEREN Tabelle mit 42703 ab — die Zeile
  -- gaebe es dort nicht. Die innere Bedingung wird nur fuer kassenabschluss
  -- ueberhaupt vorbereitet.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.gegenzeichner_id is null
       and new.gegenzeichner_id is not null
       and new.gegengezeichnet_am is not null
       and to_jsonb(new) - 'gegenzeichner_id' - 'gegengezeichnet_am'
         = to_jsonb(old) - 'gegenzeichner_id' - 'gegengezeichnet_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 3 von vier, neu mit Spezifikation 3.22: die Bestaetigung einer
  -- Abrechnung durch einen anderen Verwalter oder Admin. Sie steht direkt
  -- neben Ausnahme 1, weil sie dieselbe Tabelle und dieselbe Form hat:
  -- derselbe jsonb-Differenzvergleich, nur von NULL aus, nur beide Spalten
  -- zusammen, und geschachtelt aus demselben Grund (old.bestaetigt_von gibt
  -- es nur auf kassenabschluss).
  --
  -- Jede der beiden Ausnahmen nimmt NUR IHR EIGENES PAAR aus dem Vergleich.
  -- Eine Anweisung, die Bestaetigung und Gegenzeichnung zugleich setzt, faellt
  -- deshalb durch beide und endet im allgemeinen Ast. Dass die bestaetigende
  -- Person nicht die abrechnende ist, prueft nicht diese Ausnahme, sondern
  -- die Bedingung kassenabschluss_bestaetiger_ist_zweiter danach.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.bestaetigt_von is null
       and new.bestaetigt_von is not null
       and new.bestaetigt_am is not null
       and to_jsonb(new) - 'bestaetigt_von' - 'bestaetigt_am'
         = to_jsonb(old) - 'bestaetigt_von' - 'bestaetigt_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 2, neu in Etappe 4: Ein Preisstand darf mit einem nie gebuchten
  -- Artikel verschwinden (F-34). Die Begruendung steht im Kopf dieser
  -- Migration; hier nur das Entscheidende: Die Bedingung fragt die DATEN, nicht
  -- den Aufrufer, und sie fragt ALLE VIER Tabellen, in denen ein Artikel Teil
  -- einer Buchung sein kann.
  --
  -- Ebenfalls geschachtelt, aus demselben Grund wie oben: old.artikel_id gibt
  -- es nur auf preisliste_position. Stuende der Zugriff in derselben Bedingung
  -- wie die Tabellenpruefung, braeche jedes delete auf jeder anderen
  -- Buchungstabelle mit 42703 ab.
  if tg_op = 'DELETE' and tg_table_name = 'preisliste_position' then
    if not exists (select 1 from public.bon_position bp
                    where bp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.bestand_bewegung bb
                        where bb.artikel_id = old.artikel_id)
       and not exists (select 1 from public.wareneingang_position wp
                        where wp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.inventur_position ip
                        where ip.artikel_id = old.artikel_id)
    then
      return old;
    end if;
  end if;

  -- Ausnahme 4 von vier, neu mit Spezifikation 3.89: das Loeschen einer
  -- Abrechnung, einer Inventur oder eines Einkaufs durch einen Admin. Anders
  -- als die drei anderen fragt sie NICHT den Zielzustand, sondern ein
  -- Ereignis: Ein delete geht nur durch, wenn in DERSELBEN Transaktion eine
  -- Zeile in public.loeschprotokoll mit passender Art und Kennung steht. Diese
  -- Zeile ist selbst unveraenderlich, und schreiben kann sie nur der
  -- Eigentuemer (die Loeschfunktionen aus 3.89). Eine Zeile aus einer anderen
  -- Transaktion oeffnet nichts; die Kennung allein reicht also nicht, und
  -- wer loescht, hinterlaesst zwingend die Zeile, die es belegt.
  --
  -- Nur delete. Ein update bleibt auch mit Protokollzeile gesperrt; es faellt
  -- unten in den allgemeinen Ast.
  --
  -- Geschachtelt aus demselben Grund wie oben: Jede Tabelle hat ihre eigene
  -- Spalte, und old.<spalte> darf erst vorbereitet werden, wenn feststeht,
  -- dass es sie gibt. Bei bestand_bewegung zaehlt nur eine Bewegung mit
  -- Inventur oder Einkauf; die Bewegung eines Bons bleibt gesperrt.
  if tg_op = 'DELETE' and tg_table_name = 'kassenabschluss' then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'abrechnung'
                  and lp.eintrag_id = old.id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE'
     and tg_table_name in ('kassenabschluss_zaehlung', 'kassenabschluss_korrektur') then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'abrechnung'
                  and lp.eintrag_id = old.kassenabschluss_id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'inventur' then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'inventur'
                  and lp.eintrag_id = old.id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'inventur_position' then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'inventur'
                  and lp.eintrag_id = old.inventur_id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'wareneingang' then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'einkauf'
                  and lp.eintrag_id = old.id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'wareneingang_position' then
    if exists (select 1 from public.loeschprotokoll lp
                where lp.art = 'einkauf'
                  and lp.eintrag_id = old.wareneingang_id
                  and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'DELETE' and tg_table_name = 'bestand_bewegung' then
    if old.inventur_id is not null
       and exists (select 1 from public.loeschprotokoll lp
                    where lp.art = 'inventur'
                      and lp.eintrag_id = old.inventur_id
                      and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
    if old.wareneingang_id is not null
       and exists (select 1 from public.loeschprotokoll lp
                    where lp.art = 'einkauf'
                      and lp.eintrag_id = old.wareneingang_id
                      and lp.transaktion = pg_catalog.pg_current_xact_id())
    then
      return old;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Diese Buchung ist abgeschlossen und kann nicht mehr geändert werden. Korrekturen entstehen als neuer Eintrag daneben.'
      using errcode = 'SK090';
  end if;

  raise exception 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden.'
    using errcode = 'SK090';
end;
$$;

revoke all on function private.verweigere_aenderung() from public, anon, authenticated;

comment on function private.verweigere_aenderung() is
  'Weist update, delete und truncate an Buchungstabellen mit SK090 ab, auch '
  'gegenueber dem Eigentuemer und damit gegenueber den eigenen '
  'security-definer-RPCs. Vier Ausnahmen, alle eng: die nachtraegliche '
  'Gegenzeichnung (F-52) und die Bestaetigung (Spez 3.22), beide als '
  'jsonb-Differenzvergleich formuliert, damit spaeter hinzugefuegte Spalten '
  'automatisch mitgeschuetzt sind; das Loeschen eines Preisstands, dessen '
  'Artikel nie gebucht wurde (F-34); und das Loeschen einer Abrechnung, '
  'Inventur oder eines Einkaufs samt Kindern (Spez 3.89), an eine '
  'unloeschbare Protokollzeile derselben Transaktion gebunden, nicht am '
  'Zielzustand geprueft.';

-- ---------------------------------------------------------------------------
-- 3. Eine geloeschte Kennung bucht nicht erneut (SK164)
-- ---------------------------------------------------------------------------

-- Ein Geraet, das einen Eintrag schon geschickt hat und ihn mit derselben
-- Kennung noch einmal schickt, bekaeme sonst nach dem Loeschen einen neuen
-- Eintrag, waehrend das Protokoll sagt, es gebe ihn nicht mehr. after insert
-- und nicht before: So greifen Primaerschluessel und Bedingungen zuerst, und
-- der Trigger sieht nur Zeilen, die sonst gespeichert wuerden.
--
-- security definer, weil authenticated das Protokoll nur als Admin sieht. Eine
-- Tresenkraft, die bucht, muss die WAHRE Antwort bekommen. Eine eigene
-- Zugriffspruefung braucht die Funktion nicht: Sie ist eine Triggerfunktion
-- ohne Freigabe und gibt nichts heraus ausser der Abweisung.
create or replace function private.geloeschte_kennung_abweisen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_art text;
begin
  v_art := case tg_table_name
             when 'kassenabschluss' then 'abrechnung'
             when 'inventur'        then 'inventur'
             when 'wareneingang'    then 'einkauf'
           end;
  if exists (select 1 from public.loeschprotokoll lp
              where lp.art = v_art
                and lp.eintrag_id = new.id)
  then
    raise exception 'Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.'
      using errcode = 'SK164';
  end if;
  return null;
end;
$$;

revoke all on function private.geloeschte_kennung_abweisen() from public, anon, authenticated;

create trigger kassenabschluss_geloeschte_kennung
  after insert on public.kassenabschluss
  for each row execute function private.geloeschte_kennung_abweisen();

create trigger inventur_geloeschte_kennung
  after insert on public.inventur
  for each row execute function private.geloeschte_kennung_abweisen();

create trigger wareneingang_geloeschte_kennung
  after insert on public.wareneingang
  for each row execute function private.geloeschte_kennung_abweisen();

-- ---------------------------------------------------------------------------
-- Der Bestandszaehler hat seit 3.89 einen zweiten Schreiber
-- ---------------------------------------------------------------------------

comment on table public.artikel_bestand is
  'Mitlaufender Bestandszaehler je Artikel (F-30). Tabelle und nicht Sicht, '
  'weil Realtime den WAL liest und Sichten keinen haben (N-03). Geschrieben '
  'vom Trigger auf bestand_bewegung und von den Loeschfunktionen aus '
  'Spezifikation 3.89.';
