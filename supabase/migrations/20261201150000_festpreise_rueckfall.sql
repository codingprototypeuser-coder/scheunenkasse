-- ---------------------------------------------------------------------------
-- Festpreise je Getraenk setzen und zuruecknehmen, Migration A (Spez 3.54,
-- Entwurf docs/superpowers/specs/2026-12-01-festpreise-je-getraenk-design.md,
-- Abschnitte 1 und 3).
--
-- Der Rueckfall-Eintrag: preisliste_position.preis_cent = NULL heisst "ab
-- gueltig_ab gilt fuer dieses Getraenk kein Festpreis mehr, sondern die Liste
-- Normale Preise". Zuruecknehmen ist damit ein ANGEHAENGTER Satz wie jede
-- Preisaenderung (F-44); nichts wird geloescht oder ueberschrieben, die
-- Unveraenderlichkeit (SK090) bleibt unberuehrt. 0 bleibt ein Preis, das
-- Freigetraenk.
--
-- Was diese Migration tut:
--   1. preis_cent wird nullbar (nur Metadaten, kein Umschreiben der Tabelle;
--      alter table nimmt dafuer kurz ACCESS EXCLUSIVE).
--   2. Ein Trigger verbietet NULL auf der Standardliste (SK145).
--   3. Beide Preisermittler deuten NULL als Rueckfall: private.preis_fuer und
--      public.aktuelle_verkaufspreise. Leseregel fuer jeden Leser: ERST die
--      juengste Zeile nehmen, DANN NULL deuten. Ein Filter "preis_cent is not
--      null" vor limit 1 oder distinct on belebte den aelteren Festpreis
--      wieder.
--   4. Der Direktinsert fuer authenticated entfaellt (Policy und
--      Spaltenrecht). Festpreise schreibt danach nur noch
--      public.festpreise_speichern (Migration B), die Normalen Preise weiter
--      public.artikel_speichern.
--
-- WO DER GUARD STEHT: Diese Migration gibt niemandem ein neues Recht. Sie
-- nimmt authenticated das letzte Schreibrecht auf preisliste_position. Der
-- Trigger in private ist fuer niemanden ausfuehrbar und laeuft nur als
-- Trigger.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- 1. Die Spalte
-- ---------------------------------------------------------------------------

-- Der Check preisliste_position_preis_nicht_negativ (preis_cent >= 0) laesst
-- NULL durch und weist -1 weiter ab. Der eindeutige Index
-- (preisliste_id, artikel_id, gueltig_ab) enthaelt preis_cent nicht.
alter table public.preisliste_position alter column preis_cent drop not null;

comment on column public.preisliste_position.preis_cent is
  'Preis in Cent; 0 = Freigetraenk. NULL = Rueckfall-Eintrag: ab gueltig_ab '
  'kein Festpreis, es gilt die Standardliste (F-42, Spez 3.54). Nur auf '
  'Festpreislisten, nie NULL auf der Standardliste (Trigger '
  'preisliste_position_pruefen, SK145).';

-- ---------------------------------------------------------------------------
-- 2. Nie NULL auf der Standardliste
--
-- Ein Check kann ist_standard der Liste nicht lesen, deshalb ein Trigger.
-- Ohne ihn haette ein Getraenk mit NULL als juengstem Normalpreis keinen
-- Preis mehr, waehrend aeltere Saetze ihn noch behaupten.
--
-- security definer wie private.verweigere_aenderung
-- (20261127100000_pflichtbestaetigung.sql): Die Pruefung braucht die WAHRE
-- Antwort auf "ist das die Standardliste?", unabhaengig davon, was die RLS
-- des Aufrufers auf preisliste zeigt. Der Trigger feuert nur fuer NULL-Zeilen
-- (when-Bedingung), jeder normale Preisstand kostet also nichts.
-- ---------------------------------------------------------------------------

create function private.preisliste_position_pruefen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.preisliste p
              where p.id = new.preisliste_id and p.ist_standard) then
    raise exception 'Die Liste „Normale Preise“ braucht für jedes Getränk einen Preis. Ein Festpreis lässt sich nur in einer Festpreisliste zurücknehmen.'
      using errcode = 'SK145';
  end if;
  return new;
end;
$$;

comment on function private.preisliste_position_pruefen() is
  'Trigger vor insert auf preisliste_position, nur fuer preis_cent is null: '
  'Ein Rueckfall-Eintrag auf der Standardliste wirft SK145 (Spez 3.54).';

revoke all on function private.preisliste_position_pruefen() from public, anon, authenticated;

create trigger preisliste_position_pruefen
  before insert on public.preisliste_position
  for each row
  when (new.preis_cent is null)
  execute function private.preisliste_position_pruefen();

-- ---------------------------------------------------------------------------
-- 3a. private.preis_fuer
--
-- Juengste Fassung 20261124090300_woerter_preise.sql, woertlich kopiert;
-- geaendert sind nur die beiden "if found" (jetzt "if found and gefunden is
-- not null") und die Kommentare dazu. Gemessen vor dem Schreiben: Der Rumpf
-- dort war zeichengleich mit prosrc in dev.
--
-- Bewusst KEIN security definer, wie in der juengsten Fassung: preis_fuer
-- laeuft mit den Rechten des Aufrufers (kassieren, bon_stornieren,
-- inventur_vergleich_vk) und ist fuer niemanden sonst ausfuehrbar.
-- ---------------------------------------------------------------------------

create or replace function private.preis_fuer(
  p_artikel_id    uuid,
  p_preisliste_id uuid,
  p_zeitpunkt     timestamptz
)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden integer;
  standard uuid;
begin
  -- Der letzte Preisstand VOR dem Zeitpunkt, nicht der neueste ueberhaupt.
  -- Genau dafuer ist preisliste_position zeitlich gefuehrt (F-44), und genau
  -- diese Abfrage bedient der eindeutige Index
  -- (preisliste_id, artikel_id, gueltig_ab) ohne einen einzigen Sortierschritt.
  --
  -- KEIN "and pp.preis_cent is not null" in dieser Abfrage: Ein
  -- Rueckfall-Eintrag (NULL, Spez 3.54) muss die juengste Zeile SEIN, damit
  -- er den aelteren Festpreis beendet. Gefiltert vor limit 1, kaeme der
  -- aeltere Festpreis wieder zum Vorschein.
  select pp.preis_cent into gefunden
    from public.preisliste_position pp
   where pp.preisliste_id = p_preisliste_id
     and pp.artikel_id    = p_artikel_id
     and pp.gueltig_ab   <= p_zeitpunkt
   order by pp.gueltig_ab desc
   limit 1;

  -- FOUND, und nicht nur "gefunden is not null": Ein Preis von 0 ist ein
  -- PREIS, das Freigetraenk fuer die Helfer. Dazu "gefunden is not null":
  -- Die juengste Zeile ist ein Rueckfall-Eintrag, also gilt fuer dieses
  -- Getraenk die Standardliste darunter. Die NULL-Pruefung steht NACH
  -- limit 1, nie in der Abfrage oben.
  if found and gefunden is not null then
    return gefunden;
  end if;

  -- F-42: Eine Sonderliste muss nicht alle Artikel fuehren. Fuer die nicht
  -- enthaltenen gilt der Standardpreis — nicht "kein Preis". Ohne diesen
  -- Rueckfall muesste jede Sonderliste vollstaendig gepflegt werden, und ein
  -- neu angelegter Artikel waere waehrend jedes Fests unverkaeuflich.
  -- Seit Spez 3.54 landet hier auch ein Getraenk, dessen Festpreis mit einem
  -- Rueckfall-Eintrag zurueckgenommen ist.
  select p.id into standard
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  if standard is distinct from p_preisliste_id then
    select pp.preis_cent into gefunden
      from public.preisliste_position pp
     where pp.preisliste_id = standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= p_zeitpunkt
     order by pp.gueltig_ab desc
     limit 1;

    -- Dieselbe Regel wie oben. Auf der Standardliste verhindert der Trigger
    -- preisliste_position_pruefen jede NULL-Zeile (SK145); die Pruefung
    -- steht trotzdem da, damit eine NULL nie als Preis zurueckkommt. kassieren
    -- liesse eine solche Zeile sonst in sum() weg (SK012 bei jedem Versuch)
    -- oder schriebe NULL in bon_position (23502).
    if found and gefunden is not null then
      return gefunden;
    end if;
  end if;

  -- Der Satz muss am Tresen etwas taugen, und dazu gehoert der Artikelname:
  -- "kein Preis hinterlegt" ohne zu sagen wofuer, bei achtzig Kacheln, ist
  -- keine Hilfe.
  raise exception 'Für „%“ ist zum Verkaufszeitpunkt kein Preis hinterlegt. Bitte einen Preis in der Liste „Normale Preise“ eintragen.',
                  coalesce((select a.bezeichnung from public.artikel a where a.id = p_artikel_id),
                           'dieses Getränk')
    using errcode = 'SK021';
end;
$$;

comment on function private.preis_fuer(uuid, uuid, timestamptz) is
  'Einzelpreis eines Artikels in einer Liste ZUM ANGEGEBENEN ZEITPUNKT (F-44), '
  'mit Rueckfall auf die Standardliste (F-42), auch wenn der juengste Satz der '
  'Liste ein Rueckfall-Eintrag (preis_cent NULL, Spez 3.54) ist. Erst die '
  'juengste Zeile, dann NULL deuten. Nimmt einen Zeitpunkt und nicht now(), '
  'damit ein nachtraeglich uebertragener Bon den Preis seines '
  'Verkaufszeitpunkts bekommt. Wirft SK021, wenn es keinen gibt; ein Preis '
  'von 0 ist dabei ausdruecklich ein Preis.';

revoke all on function private.preis_fuer(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3b. public.aktuelle_verkaufspreise()
--
-- Einzige Fassung 20260912010000_sonderlisten_pflege.sql, woertlich kopiert;
-- neu ist nur das where nach dem full outer join. Gemessen vor dem Schreiben:
-- Der Rumpf dort war zeichengleich mit prosrc in dev.
--
-- Die CTE sonder nimmt per distinct on die JUENGSTE Zeile je Getraenk,
-- Rueckfall-Eintraege eingeschlossen, und erst danach faellt coalesce auf
-- standard zurueck. Ein Rueckfall-Eintrag ergibt so den Normalpreis, nie den
-- aelteren Festpreis. Das where verhindert die Zeile (artikel_id, NULL), wenn
-- es auch keinen Normalpreis gibt: Das Getraenk fehlt dann, und die Kachel
-- bleibt gesperrt (F-10), genau wie preis_fuer dort SK021 wirft.
-- ---------------------------------------------------------------------------

create or replace function public.aktuelle_verkaufspreise()
returns table (artikel_id uuid, preis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_liste uuid;
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_liste := private.aktive_preisliste(pg_catalog.now());

  return query
    with sonder as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
       where pp.preisliste_id = v_liste and pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    ),
    standard as (
      select distinct on (pp.artikel_id) pp.artikel_id, pp.preis_cent
        from public.preisliste_position pp
        join public.preisliste p on p.id = pp.preisliste_id and p.ist_standard
       where pp.gueltig_ab <= pg_catalog.now()
       order by pp.artikel_id, pp.gueltig_ab desc
    )
    select coalesce(sonder.artikel_id, standard.artikel_id) as artikel_id,
           coalesce(sonder.preis_cent, standard.preis_cent) as preis_cent
      from sonder
      full outer join standard on standard.artikel_id = sonder.artikel_id
     where coalesce(sonder.preis_cent, standard.preis_cent) is not null;
end;
$$;

comment on function public.aktuelle_verkaufspreise() is
  'Verkaufspreis je Artikel in der gerade aktiven Liste, mit Rueckfall auf '
  'die Standardliste (F-42, F-45) — die satzweise Entsprechung von '
  'private.preis_fuer, ohne dessen SK021-Wurf: ein Artikel ohne Preis fehlt '
  'hier einfach in der Ergebnismenge (F-10, gesperrte Kachel). Ein '
  'Rueckfall-Eintrag (preis_cent NULL, Spez 3.54) als juengster Satz der '
  'aktiven Liste ergibt den Normalpreis; ohne Normalpreis fehlt das Getraenk.';

revoke all on function public.aktuelle_verkaufspreise() from public, anon;
grant execute on function public.aktuelle_verkaufspreise() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Ein Schreibweg je Listenart
--
-- Bisher (20260912010000_sonderlisten_pflege.sql) durfte authenticated mit
-- der Rolle verwalter direkt in preisliste_position schreiben, auf jede
-- aktive Festpreisliste und mit frei gewaehltem gueltig_ab. Der Kommentar der
-- Policy nannte zwei Schreibwege selbst "zwei Wahrheiten fuer dieselbe
-- Sache". Nach dem Wegfall von not null liesse der Direktinsert zudem NULL
-- zu, an Sperre, Konfliktpruefung und Uhr der RPC vorbei.
--
-- Danach: Die Normalen Preise schreibt public.artikel_speichern, die
-- Festpreise public.festpreise_speichern (Migration B). Beide sind security
-- definer mit eigenem Guard. Lesen (Policy preisliste_position_lesen und das
-- select-Spaltenrecht) bleibt, wie es ist.
--
-- Altgeraete-Fenster: Zwischen dem Push nach prod und dem Merge scheitert
-- „Festpreis hinzufügen“ im alten Buendel mit 42501, laut und nicht still.
-- ---------------------------------------------------------------------------

drop policy preisliste_position_anlegen on public.preisliste_position;

revoke insert (preisliste_id, artikel_id, preis_cent, gueltig_ab)
  on table public.preisliste_position from authenticated;
