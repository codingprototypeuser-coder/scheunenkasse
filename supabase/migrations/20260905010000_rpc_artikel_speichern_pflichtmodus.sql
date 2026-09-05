-- ---------------------------------------------------------------------------
-- artikel_speichern verlangt den Modus OHNE VORGABE (Nachlese 2 zu Etappe 4,
-- Befund #5, Ruling R98).
--
-- WAS BISHER FEHLTE: 20260904090000 hat p_bearbeitung als ELFTEN Parameter
-- mit `default false` angehaengt. Ein ausdrueckliches NULL beantwortet die
-- Funktion seither mit SK070 — wer den Parameter aber WEGLAESST, bekam still
-- den Anlegepfad. Das ist genau Befund N1 zurueck: Ein Bearbeitungsformular
-- auf einen inzwischen geloeschten Artikel legte ihn neu an, mit frischer
-- Bestandszeile 0 und neuem Preisstand.
--
-- Dass der ausgelieferte Client den Parameter immer sendet (src/data/
-- artikel.ts: das Feld ist dort Pflicht ohne Vorgabe), traegt nicht. Es gibt
-- keinen vertrauenswuerdigen Code ausserhalb der Datenbank (CLAUDE.md), und
-- Aufrufer gibt es mehr als einen: psql, ein Wartungsskript, eine spaetere
-- Maske, ein curl von Hand. An der einzigen vertrauenswuerdigen Schicht war
-- der Fail-Open-Pfad die Vorgabe — und eine Vorgabe ist genau die Zusage, die
-- ein Aufrufer nicht liest.
--
-- WARUM DIE VIERTE STELLE: Postgres verlangt, dass auf einen Parameter mit
-- Vorgabewert nur noch Parameter mit Vorgabewert folgen. Ein p_bearbeitung
-- OHNE Vorgabe kann hinter `p_groesse text default null` also gar nicht
-- stehen; es rueckt zu den drei uebrigen Pflichtparametern nach vorn. Fuer den
-- Client ist die Position folgenlos: PostgREST loest RPC-Aufrufe ueber die
-- BENANNTEN Argumente auf, und src/data/artikel.ts ruft benannt auf.
--
-- WARUM drop function UND NICHT create or replace: Zwei Gruende, jeder fuer
-- sich ausreichend. Erstens laesst Postgres einen Vorgabewert per create or
-- replace nicht entfernen ("cannot remove parameter defaults from existing
-- function"). Zweitens unterscheidet Postgres Funktionen an ihrer
-- Parameterliste — eine geaenderte Reihenfolge ergibt eine ZWEITE Funktion
-- neben der alten, und in diese Ueberladungsfalle waere schon 20260904090000
-- gelaufen (dort steht die Begruendung ausfuehrlich). Deshalb der
-- ausdrueckliche drop mit der vollen Elf-Parameter-Signatur aus 090 und ein
-- create mit der neuen Reihenfolge; deshalb auch comment, revoke und grant
-- erneut: Sie haengen an der Funktion, nicht am Namen, und fielen mit dem drop
-- weg. Beides in EINER Transaktion — eine Migration ist eine.
-- 140_rpc_stammdaten.sql zaehlt nach, dass es hinterher GENAU EINE Funktion
-- dieses Namens gibt.
--
-- WAS EIN AUFRUFER OHNE MODUS AB HIER BEKOMMT: keine Funktion. Postgres
-- antwortet mit 42883 (undefined_function), PostgREST mit PGRST202
-- ("Could not find the function ... in the schema cache"). Das ist der
-- Unterschied zum NULL-Guard aus R81, der bleibt: NULL ist ein unbrauchbarer
-- AUFTRAG und bekommt SK070 mit einem deutschen Satz; ein fehlender Modus ist
-- gar kein Auftrag. Laut wird beides — still ist nichts mehr.
--
-- DER RUMPF IST BYTEIDENTISCH zu 20260904090000: von `declare` bis `end;`
-- unveraendert uebernommen. Diese Migration aendert die SIGNATUR, sonst
-- nichts — kein Guard, kein insert ... on conflict, kein Preisstand, keine
-- Antwort. Nachweis im Aufgabenbericht:
--   diff <(sed -n '/^declare/,/^end;/p' supabase/migrations/20260904090000_*.sql) \
--        <(sed -n '/^declare/,/^end;/p' supabase/migrations/20260905010000_*.sql)
--
-- WARUM DIE PROD-MIGRATION VOR DEM MERGE GEFAHRLOS IST: Das heute
-- ausgelieferte Bundle sendet p_bearbeitung bei jedem Aufruf. Alte Oberflaeche
-- gegen neue Funktion laeuft also durch, neue Oberflaeche gegen alte ebenso.
--
-- Fehlercodes unveraendert: SK001 (kein oder gesperrtes Profil), SK002 (Rolle
-- reicht nicht), SK020 (keine Standardpreisliste), SK070 (Kennung fehlt ODER
-- der Modus ist NULL), SK071 (der bearbeitete Artikel existiert nicht mehr).
-- ---------------------------------------------------------------------------

drop function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                       integer, integer, boolean, integer, boolean);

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
    raise exception 'Der Auftrag sagt nicht, ob der Artikel angelegt oder geändert werden soll. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- DER BEARBEITUNGSMODUS. Er steht NACH der Kennungspruefung, weil ohne
  -- Kennung gar nichts zu sperren ist, und VOR dem insert, weil die Antwort
  -- sonst zu spaet kaeme.
  if p_bearbeitung then
    perform 1 from public.artikel a where a.id = p_artikel_id for no key update;

    if not found then
      raise exception 'Diesen Artikel gibt es nicht mehr. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;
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

comment on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                             integer, integer, integer, boolean, integer) is
  'Legt einen Artikel an oder aendert ihn und haengt einen Preisstand an die '
  'Standardliste, wenn er sich geaendert hat — in einer Transaktion. Darf '
  'einkaufspreis_cent anfassen, weil ihr Guard die Rolle prueft. '
  'p_bearbeitung ist Pflicht ohne Vorgabe: true verlangt die Artikelzeile '
  '(sperrend, for no key update) und antwortet sonst mit SK071; NULL ist '
  'SK070; ohne den Parameter gibt es die Funktion nicht (42883). Sonst legte '
  'ein Bearbeitungsformular einen inzwischen geloeschten Artikel still neu an.';

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                integer, integer, integer, boolean, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                   integer, integer, integer, boolean, integer)
  to authenticated;
