-- ---------------------------------------------------------------------------
-- artikel_speichern unterscheidet ANLEGEN und BEARBEITEN (Nachlese zu
-- Etappe 4, Befund N1, Ruling R58).
--
-- WAS BISHER FEHLTE: Der Rumpf ist ein insert ... on conflict (id) do update,
-- und mehr wusste die Funktion nicht. Fuers Anlegen ist das genau richtig —
-- dieselbe Client-Kennung zweimal ergibt eine Zeile, und daran haengt die
-- Idempotenz des Wiederholungsversuchs (N-04). Beim BEARBEITEN eines
-- Artikels, den ein zweites Geraet inzwischen geloescht hat, nimmt derselbe
-- Aufruf jedoch den Einfuegepfad: Der geloeschte Artikel entsteht still neu,
-- mit frischer Bestandszeile 0 und neuem Preisstand. Niemand erfaehrt, dass
-- eine Loeschung rueckgaengig gemacht wurde.
--
-- DER SCHNITT LIEGT NICHT IN DER DATENBANK, sondern in der Absicht des
-- Aufrufers: "Ich lege an" und "Ich aendere einen Artikel, den ich vorhin
-- gesehen habe" sind zwei verschiedene Auftraege, und die Zeile allein sagt
-- nicht, welcher gemeint war. Deshalb ein Parameter und keine Heuristik.
-- p_bearbeitung = false ist der bisherige Vertrag und die Vorgabe;
-- p_bearbeitung = true verlangt, dass die Zeile existiert, und antwortet
-- sonst mit SK071 — demselben Code und demselben Satz, mit dem
-- artikel_loeschen (20260904070000) einen verschwundenen Artikel abweist.
--
-- WARUM drop function UND NICHT create or replace: Postgres unterscheidet
-- Funktionen an ihrer Parameterliste. Ein create or replace mit einem
-- zusaetzlichen Parameter ersetzt die alte Fassung nicht, es legt eine ZWEITE
-- daneben (Ueberladung). PostgREST loest RPC-Aufrufe ueber die BENANNTEN
-- Parameter auf; weil beide Fassungen lauter Vorgabewerte tragen, passten
-- dann beide auf denselben Aufruf, und PostgREST antwortete mit
-- 300 Multiple Choices — die Pflegemaske spraeche mit gar keiner Funktion
-- mehr. Deshalb der ausdrueckliche drop mit der vollen alten Signatur, und
-- deshalb muessen comment, revoke und grant fuer die neue Signatur erneut
-- gesetzt werden: Sie haengen an der Funktion, nicht am Namen, und fielen mit
-- dem drop weg. 140_rpc_stammdaten.sql zaehlt nach, dass es hinterher GENAU
-- EINE Funktion dieses Namens gibt.
--
-- WARUM for update UND NICHT ein blosses exists: Die Sperre haelt eine
-- gleichzeitige Loeschung an. Ohne sie bliebe genau der Wettlauf offen, den
-- der Parameter schliessen soll — artikel_loeschen koennte zwischen unserer
-- Pruefung und unserem insert fertig werden, und der Artikel entstuende doch
-- wieder. Mit ihr gibt es zwei Ausgaenge: Die Loeschung ist committet, dann
-- findet das select nichts und die Antwort ist SK071; oder sie wartet auf
-- uns und scheitert nach unserem Commit an ihrer eigenen Pruefung.
--
-- SPERRREIHENFOLGE: Artikel zuerst, dann Bestandszeile (Ruling R59, siehe
-- 20260904070000 und 20260904080000). Diese Sperre ist die erste, die der
-- Rumpf nimmt, und der insert darunter fasst artikel_bestand nur ueber den
-- Trigger an — die Folge stimmt damit von selbst.
--
-- SONST UNVERAENDERT gegenueber 20260904040000_rpc_stammdaten.sql: der
-- zweistufige Guard, die SK070-Kennungspruefung, das insert ... on conflict,
-- der Preisstand samt seiner Aenderungsbedingung und die Antwort. Die beiden
-- gegenlaeufigen Bedeutungen von NULL bei den zwei Preisfeldern bleiben
-- ebenfalls, wie sie waren.
--
-- Fehlercodes: SK001 (kein oder gesperrtes Profil), SK002 (Rolle reicht
-- nicht), SK020 (keine Standardpreisliste), SK070 (Kennung fehlt), SK071
-- (der bearbeitete Artikel existiert nicht mehr).
-- ---------------------------------------------------------------------------

drop function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                       integer, integer, boolean, integer);

create function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null,
  p_bearbeitung        boolean default false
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

  -- DER BEARBEITUNGSMODUS. Er steht NACH der Kennungspruefung, weil ohne
  -- Kennung gar nichts zu sperren ist, und VOR dem insert, weil die Antwort
  -- sonst zu spaet kaeme.
  if p_bearbeitung then
    perform 1 from public.artikel a where a.id = p_artikel_id for update;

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

comment on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                             integer, integer, boolean, integer, boolean) is
  'Legt einen Artikel an oder aendert ihn und haengt einen Preisstand an die '
  'Standardliste, wenn er sich geaendert hat — in einer Transaktion. Darf '
  'einkaufspreis_cent anfassen, weil ihr Guard die Rolle prueft. '
  'p_bearbeitung = true verlangt die Artikelzeile (sperrend, for update) und '
  'antwortet sonst mit SK071 — sonst legte ein Bearbeitungsformular einen '
  'inzwischen geloeschten Artikel still neu an.';

revoke all on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                integer, integer, boolean, integer, boolean)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, text, integer, integer,
                                                   integer, integer, boolean, integer, boolean)
  to authenticated;
