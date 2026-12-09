-- ---------------------------------------------------------------------------
-- Die Regel fuer den Preis je Glas, nach dem prod-Befund (Spezifikation 3.82).
--
-- ANLASS: Gelesen in prod am 09.12.2026 steht Goldkrone schon eingeschenkt
-- (glaeser_je_flasche 16, gebinde_groesse 1) mit 60 Cent von Hand und OHNE
-- einen einzigen Einkauf; St. Hubertus ist eine ganze Flasche (0,02 l,
-- Kasten 144). Die Annahme, nach der 20261209100000 die Ausnahme 16 = 16
-- gebaut hat ("Goldkrone steht in prod noch als Kasten 16 mit
-- fortgeschriebenen 62"), war falsch. Der Inhaber hat daraufhin am selben Tag
-- gewaehlt (woertlich):
--   "Streichen":      Die Ausnahme "alter Kasten = neue Glaeser, der Preis
--                     bleibt" entfaellt. Wer von "Ganze Flasche" auf
--                     eingeschenkt umstellt und keine Quelle hat, bekommt
--                     NULL; der Preis kommt mit dem naechsten Einkauf.
--   "Ja, bis Einkauf": Ein schon eingeschenkt gespeichertes Getraenk ohne
--                     Quelle behaelt seinen Preis, auch bei einer anderen Zahl
--                     Glaeser (so schon gebaut). Goldkrone in prod behaelt so
--                     ihre 60 bis zum ersten Einkauf; eine Flasche zu 9,90
--                     macht daraus 62.
--   "Ja, mitzaehlen": Quelle ist jede Einkaufsposition mit eindeutigem
--                     Flaschenpreis: eingeschenkt gebucht ODER als ganze
--                     Flasche mit Flaschen je Einheit 1. Ein Kasten oder eine
--                     Packung mit mehr als einer Flasche bei Glaeser 1 bleibt
--                     ausgeschlossen.
--
-- GEAENDERT:
-- 1. private.glaspreis_quelle: die Bedingung (Entscheidung "Ja, mitzaehlen").
--    Signatur, Reihenfolge und Rechte unveraendert; das revoke steht trotzdem
--    noch einmal da.
-- 2. public.artikel_speichern: Rumpf wortgleich aus
--    20261209100100_glaspreis_nachtrag.sql:20-298 bis auf den Kommentar des
--    Blocks EINKAUFSPREIS JE GLAS und dessen Bedingung (Entscheidung
--    "Streichen"). v_gebinde_alt wird weiter gelesen, aber nicht mehr
--    gebraucht; die Abfrage bleibt so wortgleich.
-- 3. Katalogkommentare von glaspreis_quelle und glaspreis_herkunft: Sie
--    nannten "eingeschenkt gebuchte" Einkaeufe.
-- 4. Einmal nachrechnen wie in 20261209100000.
--
-- NICHT geaendert: private.glaspreis_aus_einkauf (rechnet nur aus der
-- Quelle), public.glaspreis_herkunft (liest nur die Quelle; liefert jetzt
-- auch fuer eine ganze Flasche mit Flascheneinkauf eine Zeile, die
-- Pflegemaske braucht sie beim Umstellen) und public.wareneingang_buchen.
-- In dessen Rumpf (20261209100000) sagt ein Kommentar noch "aus dem letzten
-- eingeschenkt gebuchten Einkauf mit Preis"; der Code ruft
-- private.glaspreis_aus_einkauf und folgt damit der neuen Regel. Sein
-- Katalogkommentar nennt die Regel nicht. Die Funktion nur fuer einen
-- Kommentar neu anzulegen, waere ein Umbau von 370 Zeilen ohne Wirkung.
--
-- create or replace mit unveraenderten Signaturen. Rechte bleiben erhalten
-- und werden unten trotzdem ausdruecklich wiederholt.
-- Waechter: supabase/tests/450_glaspreis_aus_einkauf.sql, dazu 140, 420,
-- 430, 432.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- private.glaspreis_quelle: der Einkauf, aus dem der Preis je Glas folgt.
--
-- Der letzte Einkauf des Getraenks mit EINDEUTIGEM FLASCHENPREIS und einem
-- Preis ueber 0. Eindeutig heisst, am Schnappschuss der Position gelesen:
--   - eingeschenkt gebucht (wp.glaeser_je_flasche > 1); Flaschen je Einheit
--     teilt die Rechnung heraus, auch bei einer Packung (6er Karton);
--   - ODER als ganze Flasche mit Flaschen je Einheit 1
--     (wp.glaeser_je_flasche = 1 and wp.gebinde_groesse = 1): Der Preis der
--     Position IST der Preis einer Flasche. Das gilt auch fuer eine einzeln
--     gekaufte Flasche eines Getraenks, das sonst im Kasten kommt, denn der
--     Schnappschuss ist die gelieferte Einheit (F-21, Ergaenzung 3.15).
-- Ausgeschlossen bleibt ein Kasten oder eine Packung mit mehr als einer
-- Flasche bei Glaeser 1 (Entscheidung "Ja, mitzaehlen"): Dort ist nicht
-- sicher, dass eine "Flasche" eine Flasche zum Einschenken war. Goldkrone
-- stand bis 3.78 als "Kasten 16", und 9,90 je "Kasten" waere geteilt durch
-- 16 mal 16 Glaeser ein Preis von 4 Cent je Glas.
--
-- Eine 0-EUR-Zeile (Gutschrift, Naturalrabatt) ist kein Preis; sie haette
-- auch frueher nicht fortgeschrieben (F-21, erste Sperre).
--
-- REIHENFOLGE wie bisher: lieferdatum, dann erstellt_am, dann w.id, jeweils
-- absteigend (Begruendung in 20261209100000). Eingeschenkte und
-- Flascheneinkaeufe stehen in EINER Reihe: Der juengere gewinnt, gleich
-- welcher Art.
--
-- Die Klammer um das "oder" ist Pflicht: and bindet staerker, und ohne sie
-- zaehlten eingeschenkte Positionen zu 0 EUR und die Flascheneinkaeufe JEDES
-- Getraenks, nicht nur die von p_artikel_id.
-- ---------------------------------------------------------------------------
create or replace function private.glaspreis_quelle(p_artikel_id uuid)
returns table (preis_je_gebinde_cent integer, gebinde_groesse integer, lieferdatum date)
language sql
stable
security definer
set search_path = ''
as $$
  select wp.preis_je_gebinde_cent, wp.gebinde_groesse, w.lieferdatum
    from public.wareneingang_position wp
    join public.wareneingang w on w.id = wp.wareneingang_id
   where wp.artikel_id = p_artikel_id
     and (wp.glaeser_je_flasche > 1
          or (wp.glaeser_je_flasche = 1 and wp.gebinde_groesse = 1))
     and wp.preis_je_gebinde_cent > 0
   order by w.lieferdatum desc, w.erstellt_am desc, w.id desc
   limit 1;
$$;

comment on function private.glaspreis_quelle(uuid) is
  'Spez 3.82: der letzte Einkauf eines Getraenks mit eindeutigem Flaschenpreis (eingeschenkt '
  'gebucht, oder ganze Flasche mit Flaschen je Einheit 1) und Preis > 0 (lieferdatum, '
  'erstellt_am, wareneingang.id absteigend). Kasten oder Packung ueber 1 Flasche bei '
  'Glaeser 1 zaehlt nicht. Keine Zeile = keine Quelle.';

revoke all on function private.glaspreis_quelle(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.artikel_speichern: Rumpf wortgleich aus
-- 20261209100100_glaspreis_nachtrag.sql:20-298; geaendert sind nur der
-- Kommentar des Blocks EINKAUFSPREIS JE GLAS und dessen Bedingung.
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
  -- rechnet glaspreis_aus_einkauf sofort mit ihr (Entscheidung 2). Quelle ist
  -- jeder Einkauf mit eindeutigem Flaschenpreis, auch einer aus der Zeit als
  -- ganze Flasche mit Flaschen je Einheit 1 (private.glaspreis_quelle,
  -- Entscheidung "Ja, mitzaehlen" vom 09.12.2026).
  --
  -- Ohne Quelle (kein solcher Einkauf, oder 0 Cent je Glas) gilt:
  --   - Ein schon eingeschenkt gespeichertes Getraenk (v_glaeser_alt > 1),
  --     ob im Bearbeitungsmodus oder als Wiederholung des Anlegens: Der
  --     gespeicherte Preis bleibt. Er stammt aus einem frueheren Einkauf oder
  --     von Hand aus der Zeit vor 3.82, und erst der naechste Einkauf ersetzt
  --     ihn (Entscheidung "Ja, bis Einkauf"). Das gilt auch, wenn sich dabei
  --     die Zahl Glaeser aendert; umgerechnet wird ohne Flaschenpreis nichts
  --     (450_glaspreis_aus_einkauf.sql haelt den Fall fest). So Goldkrone in
  --     prod: 60 Cent von Hand, kein Einkauf.
  --   - Sonst NULL, "noch keiner": neu angelegt (keine Zeile, Entscheidung 3)
  --     oder umgestellt von "Ganze Flasche". Dessen Preis galt je Flasche oder
  --     je Kasten, nie je Glas. Vor 20261209100200 blieb er, wenn die alte
  --     Kastengroesse die neue Zahl Glaeser war (16 = 16); das beruhte auf
  --     einer falschen Annahme ueber prod und ist gestrichen (Entscheidung
  --     "Streichen"). v_gebinde_alt wird seitdem nicht mehr gebraucht.
  --
  -- v_glaeser_alt ist genau dann NULL, wenn es keine Zeile gab; NULL > 1 ist
  -- NULL, und if nimmt NULL als falsch. Das ist hier die gewollte Richtung
  -- (kein Altpreis), der "is not null"-Teil steht trotzdem ausdruecklich da.
  --
  -- Bei einer ganzen Flasche bleibt alles wie bisher: p_einkaufspreis_cent
  -- wird geschrieben, auch als NULL (siehe unten, "zwei Preise").
  v_glaeser_neu := coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1);

  if v_glaeser_neu > 1 then
    v_einkaufspreis := private.glaspreis_aus_einkauf(p_artikel_id, v_glaeser_neu);

    if v_einkaufspreis is null and v_glaeser_alt is not null and v_glaeser_alt > 1 then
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

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
  integer, integer, integer, boolean, integer, integer, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- public.glaspreis_herkunft: nur der Katalogkommentar. Sie liest
-- private.glaspreis_quelle und liefert damit jetzt auch fuer eine ganze
-- Flasche mit einem Flascheneinkauf (Flaschen je Einheit 1) eine Zeile. Die
-- Pflegemaske braucht genau die: Stellt jemand eine solche Flasche auf
-- eingeschenkt um, sagt sie "Beim Speichern neu gerechnet" statt "Kommt mit
-- dem naechsten Einkauf".
-- ---------------------------------------------------------------------------
comment on function public.glaspreis_herkunft() is
  'Spez 3.82: je Getraenk der Flaschenpreis (preis_je_gebinde_cent / gebinde_groesse, '
  'gerundet) und das Lieferdatum des Einkaufs aus private.glaspreis_quelle (eindeutiger '
  'Flaschenpreis: eingeschenkt gebucht oder ganze Flasche mit Flaschen je Einheit 1), '
  'nur wenn daraus mit der aktuellen Zahl Glaeser ein Preis ueber 0 Cent folgt. Nur fuer '
  'Verwalter und Admin (SK001, SK002).';

revoke all on function public.glaspreis_herkunft() from public, anon;
grant execute on function public.glaspreis_herkunft() to authenticated;

-- ---------------------------------------------------------------------------
-- NACHRECHNEN wie in 20261209100000: Jedes eingeschenkte Getraenk mit Quelle
-- bekommt den Preis je Glas aus der Regel, jetzt auch aus einem
-- Flascheneinkauf mit Flaschen je Einheit 1. Ohne Quelle bleibt der
-- gespeicherte Preis ("Ja, bis Einkauf"). Nur Zeilen, deren Wert sich
-- aendert (Trigger artikel_geaendert_am).
--
-- Gemessen am 09.12.2026, lesend, mit der neuen Bedingung nachgebaut: in dev
-- keine Zeile (zzz Goldkrone 1120 / 16 = 70 steht schon, zzz Goldkrone alt
-- hat keine Quelle). In prod ist Goldkrone das einzige eingeschenkte
-- Getraenk und hat keinen Einkauf, ist also nicht betroffen.
-- ---------------------------------------------------------------------------
update public.artikel a
   set einkaufspreis_cent = private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche)
 where a.glaeser_je_flasche > 1
   and private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche) is not null
   and a.einkaufspreis_cent is distinct from private.glaspreis_aus_einkauf(a.id, a.glaeser_je_flasche);
