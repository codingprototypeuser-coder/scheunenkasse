-- ---------------------------------------------------------------------------
-- Nachtrag zu 20261209100000_glaspreis_aus_einkauf.sql (Spezifikation 3.82),
-- aus der Pruefung vor dem prod-Push.
--
-- 1. artikel_speichern liest den gespeicherten Stand jetzt auch im
--    Anlegepfad. Ohne ihn liess ein Aufruf mit p_bearbeitung = false auf eine
--    schon vergebene, eingeschenkte Kennung und ohne p_glaeser_je_flasche
--    p_einkaufspreis_cent auf das Getraenk schreiben (Zweig fuer ganze
--    Flaschen), obwohl der Preis je Glas allein aus dem Einkauf folgt
--    (Entscheidung 1). Einzelheiten am Lesen im Rumpf.
--    Rumpf sonst wortgleich aus 20261209100000:132-405.
-- 2. Der Katalogkommentar von glaspreis_herkunft nennt die Bedingung, unter
--    der sie eine Zeile liefert.
--
-- create or replace mit unveraenderter Signatur; Rechte bleiben erhalten.
-- Waechter: supabase/tests/450_glaspreis_aus_einkauf.sql (Abschnitt
-- "Anlegepfad auf eine schon vergebene Kennung"), dazu 140, 420, 430.
-- ---------------------------------------------------------------------------

create or replace function public.artikel_speichern(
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
  v_gebinde_alt       integer;
  v_einkaufspreis_alt integer;
  v_glaeser_neu       integer;
  v_einkaufspreis     integer;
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

  -- DER GESPEICHERTE STAND, in BEIDEN Modi gelesen. Er steht NACH der
  -- Kennungspruefung, weil ohne Kennung gar nichts zu sperren ist, und VOR
  -- dem insert, weil die Antwort sonst zu spaet kaeme.
  --
  -- Bis 20261209100000 las nur der Bearbeitungsmodus. Der Anlegepfad mit einer
  -- schon vergebenen Kennung (Wiederholungsversuch, oder ein Aufruf von Hand)
  -- endet aber ebenfalls im do update, und ohne gelesenen Stand galt dort ein
  -- fehlendes p_glaeser_je_flasche als 1: Der Zweig fuer ganze Flaschen schrieb
  -- p_einkaufspreis_cent, waehrend das do update die gespeicherten Glaeser
  -- behielt. So liess sich mit einem einzigen Aufruf ein Preis je Glas von Hand
  -- auf ein eingeschenktes Getraenk setzen, an Entscheidung 1 vorbei
  -- (Pruefbefund zu 3.82). Seitdem rechnen beide Modi mit demselben Stand; die
  -- SK158-Pruefung und das Pfand sehen ihn ebenso und decken sich so mit dem
  -- do update, das ihn ohnehin nimmt.
  --
  -- Nur der Bearbeitungsmodus verlangt, dass es die Zeile gibt (SK071). Beim
  -- Anlegen heisst "nicht gefunden" schlicht: neu. v_glaeser_alt ist danach
  -- genau dann NULL, wenn es keine Zeile gab (die Spalte ist not null).
  select a.glaeser_je_flasche, a.pfand_flasche_cent, a.pfand_kasten_cent,
         a.gebinde_groesse, a.einkaufspreis_cent
    into v_glaeser_alt, v_pfand_flasche_alt, v_pfand_kasten_alt,
         v_gebinde_alt, v_einkaufspreis_alt
    from public.artikel a where a.id = p_artikel_id for no key update;

  if not found and p_bearbeitung then
    raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
      using errcode = 'SK071';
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

  -- EINKAUFSPREIS JE GLAS (Spez 3.82). Bei einem eingeschenkten Getraenk
  -- folgt er allein aus dem Einkauf, p_einkaufspreis_cent wird IGNORIERT
  -- (Entscheidung 1, "nur anzeigen"). Massgeblich ist die Zahl Glaeser NACH
  -- dem Speichern, dieselbe wie in der SK158-Pruefung oben; aendert sie sich,
  -- rechnet glaspreis_aus_einkauf sofort mit ihr (Entscheidung 2).
  --
  -- Ohne Quelle (noch kein eingeschenkt gebuchter Einkauf, oder 0 Cent je
  -- Glas) gilt:
  --   - Neu angelegt (keine Zeile): NULL, "noch keiner" (Entscheidung 3).
  --   - Gibt es die Zeile schon, ob im Bearbeitungsmodus oder als
  --     Wiederholung des Anlegens, zaehlt der gelesene Stand:
  --   - Ein schon eingeschenktes Getraenk: Der gespeicherte Preis
  --     bleibt. Er stammt aus einem frueheren Einkauf oder von Hand aus der
  --     Zeit vor 3.82, und erst der naechste Einkauf ersetzt ihn
  --     (Entscheidung 4, "behalten bis Einkauf"). Das gilt auch, wenn sich
  --     dabei die Zahl Glaeser aendert; umgerechnet wird ohne Flaschenpreis
  --     nichts (450_glaspreis_aus_einkauf.sql haelt den Fall fest).
  --   - Umstellen von "Ganze Flasche": Der gespeicherte Preis bleibt nur,
  --     wenn die alte Kastengroesse die neue Zahl Glaeser ist. Das ist
  --     Goldkrone in prod: Kasten 16, also 16 "Flaschen" je 9,90 EUR, und der
  --     fortgeschriebene Preis 62 ist schon der Preis je Glas. Bei jeder
  --     anderen Kastengroesse war er ein Flaschenpreis und waere je Glas
  --     falsch, also NULL.
  --
  -- Bei einer ganzen Flasche bleibt alles wie bisher: p_einkaufspreis_cent
  -- wird geschrieben, auch als NULL (siehe unten, "zwei Preise").
  v_glaeser_neu := coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1);

  if v_glaeser_neu > 1 then
    v_einkaufspreis := private.glaspreis_aus_einkauf(p_artikel_id, v_glaeser_neu);

    if v_einkaufspreis is null and v_glaeser_alt is not null
       and (v_glaeser_alt > 1 or v_gebinde_alt = v_glaeser_neu) then
      v_einkaufspreis := v_einkaufspreis_alt;
    end if;
  else
    v_einkaufspreis := p_einkaufspreis_cent;
  end if;

  insert into public.artikel as a
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv, glaeser_je_flasche,
     pfand_flasche_cent, pfand_kasten_cent)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, v_einkaufspreis,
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
         -- coalesce auch hier, als Netz fuer den einen Fall, in dem der oben
         -- gelesene Stand nicht der des do update ist: Ein zweiter Aufruf legt
         -- dieselbe Kennung zwischen Lesen und insert an. NULL leert nie.
         pfand_flasche_cent = coalesce(excluded.pfand_flasche_cent, a.pfand_flasche_cent),
         pfand_kasten_cent  = coalesce(excluded.pfand_kasten_cent, a.pfand_kasten_cent);

  -- ZWEI PREISE, ZWEI BEDEUTUNGEN VON NULL — und sie sind gegenlaeufig.
  -- p_einkaufspreis_cent = null UEBERSCHREIBT den Einstandspreis mit
  -- "unbekannt": Er ist eine gewoehnliche Spalte des Artikelsatzes und steht
  -- oben im insert wie im do update. Das ist eine zulaessige Aussage (F-62,
  -- der Einstandspreis kann unbekannt sein, solange kein Wareneingang
  -- gebucht ist) und kein uebersehener Fall. Seit 3.82 gilt das nur noch fuer
  -- ganze Flaschen; bei einem eingeschenkten Getraenk steht dort
  -- v_einkaufspreis aus dem Einkauf (siehe oben).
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
  'Spez 3.79 Pfand am Getraenk, Spez 3.82 Preis je Glas aus dem Einkauf). p_preis_cent, '
  'p_glaeser_je_flasche, p_pfand_flasche_cent und p_pfand_kasten_cent: NULL = nicht '
  'anfassen. p_einkaufspreis_cent gilt nur fuer ganze Flaschen (NULL ueberschreibt); '
  'bei einem eingeschenkten Getraenk wird er ignoriert.';


comment on function public.glaspreis_herkunft() is
  'Spez 3.82: je Getraenk der Flaschenpreis (preis_je_gebinde_cent / gebinde_groesse, '
  'gerundet) und das Lieferdatum des letzten eingeschenkt gebuchten Einkaufs mit Preis, '
  'aus dem der Preis je Glas folgt; nur wenn daraus mit der aktuellen Zahl Glaeser ein '
  'Preis ueber 0 Cent folgt. Nur fuer Verwalter und Admin (SK001, SK002).';
