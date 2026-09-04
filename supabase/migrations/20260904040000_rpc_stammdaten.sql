-- ---------------------------------------------------------------------------
-- Artikelpflege (Etappe 4).
--
-- WARUM DER ARTIKEL EINE RPC BRAUCHT UND KATEGORIE UND LIEFERANT NICHT — die
-- Regel dieser Etappe: RLS-Policy, solange ein Speichern genau eine Zeile in
-- genau einer Tabelle ist; security-definer-RPC, sobald es mehr ist.
--
-- Beim Artikel ist es zweimal mehr:
--
--   ZWEI TABELLEN. Artikel und Preisstand entstehen gemeinsam. Ueber zwei
--   PostgREST-Anfragen koennte die zweite scheitern, und es staende ein
--   Artikel ohne Preis in der Kasse — SK021 mitten im Betrieb.
--
--   EINE GESPERRTE SPALTE. artikel.einkaufspreis_cent traegt KEIN Privileg,
--   fuer niemanden. RLS filtert Zeilen, keine Spalten, und Privilegien haengen
--   an der Postgres-Rolle authenticated — das sind alle drei App-Rollen
--   zugleich. Ein grant update auf diese Spalte gaebe der Tresenkraft den
--   Einstandspreis und braeche Abschnitt 3. Die Migration
--   20260903010000_stammdaten.sql hat genau diesen Weg vorgezeichnet.
--
-- Fehlercodes: SK001 (kein oder gesperrtes Profil), SK002 (Rolle reicht
-- nicht), SK020 (keine Standardpreisliste), SK070 (Kennung fehlt).
--
-- SK070 UND NICHT SK014, obwohl beide denselben Sachverhalt meinen: Die
-- Zehnergruppen sind nach Sachgebiet vergeben (Spezifikation 7.2). SK01x
-- gehoert dem Bon, SK07x den Stammdaten und der Zaehlung — und
-- public.bestand_korrigieren wirft fuer die fehlende Vorgangskennung bereits
-- SK070 (Ruling R44).
-- ---------------------------------------------------------------------------

create or replace function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_standard   uuid;
  v_letzter    integer;
  v_gefunden   boolean;
  v_angehaengt boolean := false;
begin
  -- Zweistufiger Guard, NULL zuerst. In einer Policy ist NULL fail-closed, im
  -- Funktionsrumpf kann dieselbe Bedingung fail-open sein — siehe den
  -- Kopfkommentar von 20260903100000_rpc_kassieren.sql zur selben Falle.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Pflegen von Artikeln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null then
    raise exception 'Der Artikel hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- Anlegen und Aendern in einer Anweisung. Die Kennung kommt vom Client,
  -- damit ein Wiederholungsversuch denselben Artikel trifft und keinen
  -- zweiten anlegt.
  --
  -- KEIN eigener Guard auf p_bezeichnung, p_kategorie_id und
  -- p_gebinde_groesse: Ein ausdrueckliches NULL laeuft in die
  -- not-null-Bedingung der Tabelle und ergibt ein rohes 23502 statt eines
  -- deutschen Satzes. Festgehalten, wie es ist, und nicht, wie es sein sollte
  -- (Zusicherungen in 140_rpc_stammdaten.sql) — die Pflegemaske fuellt alle
  -- drei, und je Spalte ein zweiter Guard waere eine zweite Fassung der
  -- Tabellenbedingung, die beim ersten Auseinanderlaufen luegt.
  insert into public.artikel
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, p_einkaufspreis_cent,
          p_mindestbestand, p_zielbestand, p_aktiv)
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv;

  -- ZWEI PREISE, ZWEI BEDEUTUNGEN VON NULL — und sie sind gegenlaeufig.
  -- p_einkaufspreis_cent = null UEBERSCHREIBT den Einstandspreis mit
  -- "unbekannt": Er ist eine gewoehnliche Spalte des Artikelsatzes und steht
  -- oben im insert wie im do update. Das ist eine zulaessige Aussage (F-62,
  -- der Einstandspreis kann unbekannt sein, solange kein Wareneingang
  -- gebucht ist) und kein uebersehener Fall.
  --
  -- p_preis_cent = null heisst dagegen "Preis nicht anfassen", nicht "Preis
  -- entfernen". Ein Entfernen gibt es nicht: Preise werden angehaengt (F-44),
  -- und ein Artikel ohne Preis ist an der Kasse SK021. Wer ihn aus dem
  -- Verkauf nehmen will, deaktiviert ihn.
  if p_preis_cent is not null then
    select p.id into v_standard from public.preisliste p where p.ist_standard;

    if not found then
      raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann kein Preis gesetzt werden.'
        using errcode = 'SK020';
    end if;

    select pp.preis_cent into v_letzter
      from public.preisliste_position pp
     where pp.preisliste_id = v_standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= pg_catalog.now()
     order by pp.gueltig_ab desc
     limit 1;
    v_gefunden := found;

    -- NUR bei Aenderung anhaengen. Das ist die Zeile, die den zweiten Aufruf
    -- desselben Formulars idempotent macht: Wer nur den Mindestbestand
    -- aendert und speichert, erzeugt keinen zweiten Preisstand.
    --
    -- gueltig_ab kommt aus der Vorgabe now() und damit aus der
    -- TRANSAKTIONSZEIT. Das ist Absicht und kein Versehen: Ein Aufruf ist eine
    -- Transaktion, und zwei verschiedene Preise im selben Augenblick waeren
    -- nicht aufloesbar — der eindeutige Index weist sie zu Recht ab. Wer hier
    -- auf clock_timestamp() wechselt, um einen Testaufbau zu retten, nimmt dem
    -- Feld seine Bedeutung. Der Test datiert stattdessen seinen Ausgangsstand
    -- zurueck; siehe 140_rpc_stammdaten.sql.
    if not v_gefunden or v_letzter is distinct from p_preis_cent then
      insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
      values (v_standard, p_artikel_id, p_preis_cent);
      v_angehaengt := true;
    end if;
  end if;

  return jsonb_build_object(
    'artikel_id',       p_artikel_id,
    'preis_angehaengt', v_angehaengt);
end;
$$;

comment on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                             integer, integer, boolean, integer) is
  'Legt einen Artikel an oder aendert ihn und haengt einen Preisstand an die '
  'Standardliste, wenn er sich geaendert hat — in einer Transaktion. Darf '
  'einkaufspreis_cent anfassen, weil ihr Guard die Rolle prueft.';

revoke all on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                integer, integer, boolean, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                   integer, integer, boolean, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Der privilegierte Leseweg fuer den Einstandspreis.
--
-- Bewusst SCHMAL: nur Kennung und Preis. Die Artikelliste selbst kommt weiter
-- ueber PostgREST, damit Filtern und Sortieren nicht zu Handarbeit werden —
-- nur die gesperrte Spalte nimmt diesen Weg.
--
-- Alle Spaltenverweise im Rumpf sind qualifiziert (a.id, a.einkaufspreis_cent):
-- Die Ausgabespalten dieser Funktion heissen genauso, und ein unqualifizierter
-- Verweis waere fuer plpgsql mehrdeutig.
-- ---------------------------------------------------------------------------

create or replace function public.einkaufspreise()
returns table (artikel_id uuid, einkaufspreis_cent integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Einstandspreise sind Verwaltersache.'
      using errcode = 'SK002';
  end if;

  return query select a.id, a.einkaufspreis_cent from public.artikel a;
end;
$$;

comment on function public.einkaufspreise() is
  'Einstandspreise fuer Verwalter und Admin. Der einzige Leseweg auf '
  'artikel.einkaufspreis_cent — die Spalte traegt kein Privileg, weil ein '
  'grant sie allen drei App-Rollen zugleich gaebe.';

revoke all on function public.einkaufspreise() from public, anon;
grant execute on function public.einkaufspreise() to authenticated;
