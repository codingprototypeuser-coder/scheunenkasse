-- ---------------------------------------------------------------------------
-- Pfand am Getraenk (Spezifikation 3.79, F-20, F-23).
--
-- ANLASS: Nutzerwunsch vom 07.12.2026, vom Inhaber beauftragt ("Pfand am
-- Getraenk + Berichte"). Es gibt vier Pfandarten: Flasche 0,08 / 0,15 /
-- 0,25 EUR und der leere Kasten 1,50 EUR. Bisher stand Pfand nur als Betrag je
-- Einkaufszeile (Spez 3.31), von Hand oder vom Kassenzettel. Am Getraenk
-- eingetragen, kann "Einkauf erfassen" es vorrechnen, und die Berichte koennen
-- erklaeren, warum das bezahlte Geld nicht der Warenwert ist.
--
-- ZWEI SPALTEN STATT EINER TABELLE pfandart: Es sind vier feste Betraege
-- ohne eigene Pflegeseite, jeder Einkauf friert sein pfand_cent ohnehin ein
-- (wareneingang_position.pfand_cent), und die Stueckelungen der Kasse
-- (20260903050000_kasse.sql:174-176) sind dasselbe Muster.
--   artikel.pfand_flasche_cent  Pfand je Flasche: 0, 8, 15 oder 25
--   artikel.pfand_kasten_cent   Pfand je leerem Kasten: 0 oder 150 (ein Karton
--                               oder eine Steige hat keins)
-- Beide gesetzt oder beide NULL. NULL heisst "nicht eingetragen" (alle
-- bestehenden Getraenke), 0/0 heisst "kein Pfand" (Schnaps, Sekt, Kaffee).
-- Erfunden wird nichts: Eine Vorgabe 0 behauptete fuer jedes Bier "kein
-- Pfand", und die Vorrechnung zeigte still 0 statt "noch nicht eingetragen".
--
-- Pfand rechnet in FLASCHEN, nie in Stueck: Ein eingeschenktes Getraenk
-- (Spez 3.78) hat 16 Glaeser, aber eine Flasche Pfand. Die Rechnung steht im
-- Browser (src/einkauf/pfand.ts), nicht hier: Sie ist ein Vorschlag fuer das
-- Pfandfeld der Einkaufszeile, gebucht wird weiter der Betrag der Zeile.
--
-- artikel_speichern bekommt p_pfand_flasche_cent und p_pfand_kasten_cent,
-- beide Vorgabe NULL = "nicht anfassen", wie p_preis_cent und
-- p_glaeser_je_flasche. Drop und Create mit voller alter Signatur (zwei
-- Fassungen nebeneinander beantwortete PostgREST mit 300 Multiple Choices).
-- Rumpf wortgleich aus 20261207100100_glaeser_je_flasche_funktionen.sql:37-219;
-- geaendert sind die Signatur, die Abfrage im Bearbeitungsmodus (liest das
-- gespeicherte Pfand mit) und das insert mit seinem do update.
--
-- ADD COLUMN feuert keinen Zeilentrigger. Die Bedingungen halten fuer jede
-- bestehende Zeile, weil beide Spalten NULL beginnen.
--
-- Waechter: supabase/tests/430_pfand_am_getraenk.sql, 140_rpc_stammdaten.sql,
-- 420_glaeser_je_flasche.sql.
-- ---------------------------------------------------------------------------

alter table public.artikel
  add column pfand_flasche_cent integer,
  add column pfand_kasten_cent  integer,
  add constraint artikel_pfand_flasche_betrag
    check (pfand_flasche_cent in (0, 8, 15, 25)),
  add constraint artikel_pfand_kasten_betrag
    check (pfand_kasten_cent in (0, 150)),
  add constraint artikel_pfand_beide
    check ((pfand_flasche_cent is null) = (pfand_kasten_cent is null));

comment on column public.artikel.pfand_flasche_cent is
  'Pfand je Flasche in Cent (Spez 3.79): 0, 8, 15 oder 25. NULL = nicht eingetragen '
  '(dann auch pfand_kasten_cent). Gilt je Flasche, auch bei einem eingeschenkten Getraenk.';
comment on column public.artikel.pfand_kasten_cent is
  'Pfand je leerem Kasten in Cent (Spez 3.79): 0 oder 150. NULL = nicht eingetragen '
  '(dann auch pfand_flasche_cent).';

-- Spaltenweise wie jede Spalte von artikel (20260903010000_stammdaten.sql:218).
-- Pfand ist nicht schutzbeduerftig wie der Einkaufspreis: "Einkauf erfassen"
-- und die Getraenkeliste brauchen es.
grant select (pfand_flasche_cent, pfand_kasten_cent) on table public.artikel to authenticated;

drop function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer);

create function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_bearbeitung        boolean,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null,
  p_glaeser_je_flasche integer default null,
  p_pfand_flasche_cent integer default null,
  p_pfand_kasten_cent  integer default null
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
  v_glaeser_alt integer;
  v_pfand_flasche_alt integer;
  v_pfand_kasten_alt  integer;
  v_pfand_flasche     integer;
  v_pfand_kasten      integer;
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
    raise exception 'Für das Pflegen von Getränken fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null then
    raise exception 'Das Getränk hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- NULL ZUERST, wie bei jedem Guard dieses Projekts (Ruling R81). `if
  -- p_bearbeitung then` allein naehme ein ausdrueckliches SQL-NULL still als
  -- false und waehlte den Anlegepfad — genau den, den dieser Parameter
  -- schliessen soll. Dass der TypeScript-Client das nicht senden kann (das
  -- Feld ist dort Pflicht ohne Vorgabe), traegt nicht: Es gibt keinen
  -- vertrauenswuerdigen Code ausserhalb der Datenbank.
  --
  -- SK070 und nicht SK071: Es geht nicht um einen unbekannten Artikel,
  -- sondern um einen unbrauchbaren Auftrag — dieselbe Gruppe wie die fehlende
  -- Kennung darueber und wie bestand_korrigieren (Ruling R44).
  if p_bearbeitung is null then
    raise exception 'Der Auftrag sagt nicht, ob das Getränk angelegt oder geändert werden soll. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- DER BEARBEITUNGSMODUS. Er steht NACH der Kennungspruefung, weil ohne
  -- Kennung gar nichts zu sperren ist, und VOR dem insert, weil die Antwort
  -- sonst zu spaet kaeme.
  if p_bearbeitung then
    select a.glaeser_je_flasche, a.pfand_flasche_cent, a.pfand_kasten_cent
      into v_glaeser_alt, v_pfand_flasche_alt, v_pfand_kasten_alt
      from public.artikel a where a.id = p_artikel_id for no key update;

    if not found then
      raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;
  end if;

  -- GLAESER JE FLASCHE (Spez 3.78), mit eigenem Satz statt eines rohen
  -- 23514: Die Tabellenbedingungen artikel_glaeser_je_flasche_bereich und
  -- artikel_eingeschenkt_ohne_kasten bleiben das Netz fuer jeden anderen
  -- Schreibweg, aber der Tresen bekommt einen Satz, den der Client unveraendert
  -- zeigt (der Client verzweigt nur ueber den Code, nie ueber Meldungstext).
  --
  -- Massgeblich ist der Wert NACH dem Speichern: Ein NULL laesst den
  -- gespeicherten stehen. Eine Pflegemaske, die vor 3.78 geladen wurde und den
  -- Parameter nicht kennt, darf deshalb bei einem eingeschenkten Getraenk keine
  -- Kastengroesse ueber 1 setzen. p_gebinde_groesse = NULL faellt hier durch
  -- und laeuft wie bisher in die not-null-Bedingung (siehe unten).
  if p_glaeser_je_flasche is not null
     and (p_glaeser_je_flasche < 1 or p_glaeser_je_flasche > 1000) then
    raise exception 'Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.'
      using errcode = 'SK158';
  end if;

  if coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1) > 1 and p_gebinde_groesse > 1 then
    raise exception 'Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.'
      using errcode = 'SK158';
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
  --
  -- GLAESER JE FLASCHE (Spez 3.78): NULL heisst "nicht anfassen" — beim
  -- Anlegen 1, beim Aendern bleibt der gespeicherte Wert. Bereich und
  -- "eingeschenkt ohne Kasten" sind oben mit SK158 geprueft.
  --
  -- PFAND AM GETRAENK (Spez 3.79): NULL heisst ebenso "nicht anfassen" —
  -- beim Anlegen bleibt es NULL ("nicht eingetragen"), beim Aendern der
  -- gespeicherte Wert, und zwar je Angabe: Wer nur das Flaschenpfand
  -- schickt, behaelt das Kastenpfand. Ein eingetragenes Pfand laesst sich so
  -- aendern, aber nicht wieder leeren; "kein Pfand" ist 0, nicht NULL.
  --
  -- Die wirksamen Werte stehen VOR dem insert fest, aus dem oben unter der
  -- Sperre gelesenen Stand: Postgres prueft die Tabellenbedingungen schon an
  -- der vorgeschlagenen Einfuegezeile, auch wenn sie danach als do update
  -- endet. Ein (15, NULL) in values scheiterte an artikel_pfand_beide, obwohl
  -- das Update mit dem gespeicherten Kastenpfand ein gueltiges Paar ergaebe.
  --
  -- Kein eigener Satz fuer unzulaessige Betraege oder ein halb gesetztes Paar
  -- beim Anlegen: Das Formular bietet nur die vier Betraege und verlangt beide
  -- Angaben, eine aeltere Maske schickt keine. Was trotzdem ankommt, weisen
  -- die Tabellenbedingungen artikel_pfand_flasche_betrag,
  -- artikel_pfand_kasten_betrag und artikel_pfand_beide mit 23514 ab
  -- (430_pfand_am_getraenk.sql).
  v_pfand_flasche := coalesce(p_pfand_flasche_cent, v_pfand_flasche_alt);
  v_pfand_kasten  := coalesce(p_pfand_kasten_cent, v_pfand_kasten_alt);

  insert into public.artikel as a
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv, glaeser_je_flasche,
     pfand_flasche_cent, pfand_kasten_cent)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, p_einkaufspreis_cent,
          p_mindestbestand, p_zielbestand, p_aktiv,
          coalesce(p_glaeser_je_flasche, 1),
          v_pfand_flasche, v_pfand_kasten)
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv,
         glaeser_je_flasche = coalesce(p_glaeser_je_flasche, a.glaeser_je_flasche),
         -- coalesce auch hier: Beim Anlegen mit einer schon vergebenen Kennung
         -- (Wiederholung) gibt es keinen gelesenen Stand, und NULL leert nie.
         pfand_flasche_cent = coalesce(excluded.pfand_flasche_cent, a.pfand_flasche_cent),
         pfand_kasten_cent  = coalesce(excluded.pfand_kasten_cent, a.pfand_kasten_cent);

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
      raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann kein Preis gesetzt werden.'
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

comment on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) is
  'Getraenk anlegen oder aendern (F-10, F-21, F-42; Spez 3.78 Glaeser je Flasche, '
  'Spez 3.79 Pfand am Getraenk). p_preis_cent, p_glaeser_je_flasche, '
  'p_pfand_flasche_cent und p_pfand_kasten_cent: NULL = nicht anfassen.';

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer)
  to authenticated;
