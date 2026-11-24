-- ---------------------------------------------------------------------------
-- bargeld_buchen: der Idempotenz-Anker vor jeder Datenpruefung (Nachtrag zu
-- 20261124140000_zweck_bei_entnahmen.sql, Spezifikation 3.3, F-17).
--
-- WARUM. Ledgerentscheid R1 hatte einen Preis hingenommen: Ein Geraet mit
-- altem App-Stand bucht VOR der Migration eine Kassen-Entnahme, verliert die
-- Antwort und wiederholt DANACH mit derselben Kennung und den sechs alten
-- Argumenten. Die Zweckpruefung (SK126) stand vor dem insert, an dem die
-- Idempotenz haengt, also bekam die Wiederholung SK126 mit der Bitte, die
-- Seite neu zu laden. Das Neuladen verwirft Entwurf und Kennung; wer die
-- Entnahme danach noch einmal eintraegt, legt eine ZWEITE Zeile an, und
-- bargeld_bewegung ist unveraenderlich (SK090). Das Fenster ist auch nicht
-- eng: Zwischen dem Push nach prod und dem Netlify-Deploy ist JEDES Geraet
-- ein altes.
--
-- WAS. Gleich hinter Guard (SK001) und Kennungspruefung (SK086) fragt die
-- Funktion, ob es die Kennung in public.bargeld_bewegung schon gibt, und
-- antwortet dann mit der bereits_gebucht-Form, vor jeder anderen Pruefung.
-- Dieselbe Hausfigur wie inventur_buchen und bestand_korrigieren
-- ("Idempotenz-Anker vor jeder Datenpruefung", Spezifikation 2.9).
--
-- DAS SPAETERE "on conflict (id) do nothing" BLEIBT, als Wache gegen den
-- Wettlauf: Zwei gleichzeitige Aufrufe mit derselben Kennung sehen beide
-- noch keine Zeile, und erst der insert entscheidet, wer bucht.
--
-- Sonst ist der Rumpf Zeichen fuer Zeichen der aus 20261124140000, die
-- Signatur dieselbe; create or replace genuegt also, und der
-- Funktionskommentar bleibt am Objekt. 20261124140000 liegt schon in dev und
-- wird deshalb nicht umgeschrieben.
-- ---------------------------------------------------------------------------

create or replace function public.bargeld_buchen(
  p_bewegung_id   uuid,
  p_typ           public.bargeld_typ,
  p_betrag_cent   integer,
  p_kommentar     text,
  p_an_tresor     boolean,
  p_uebergeben_am timestamptz,
  p_zweck         public.entnahme_zweck default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle         public.rolle;
  v_profil        uuid;
  v_zeilen        integer;
  v_jetzt         timestamptz;
  v_uebergeben    timestamptz;
  v_periode_von   timestamptz;
  v_nachtraeglich boolean := false;
  v_warnung       text;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_bewegung_id is null then
    raise exception 'Der Geldeintrag hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK086';
  end if;

  -- DER ANKER, ERSTE SCHICHT: vor jeder Datenpruefung (Hausfigur wie
  -- inventur_buchen, Spezifikation 2.9). Gibt es die Kennung schon, ist der
  -- Vorgang gebucht, gleich, was dieser Aufruf sonst mitbringt. Die Antwort hat
  -- dieselbe Form wie der Wiederholungsweg hinter dem insert und behauptet
  -- ebenso wenig ueber die gespeicherte Zeile. Siehe den Kopf von
  -- 20261124140100.
  if exists (select 1 from public.bargeld_bewegung g where g.id = p_bewegung_id) then
    return jsonb_build_object(
      'bewegung_id',     p_bewegung_id,
      'bereits_gebucht', true,
      'uebergeben_am',   null,
      'nachtraeglich',   null,
      'warnung',         null);
  end if;

  if p_typ is null then
    raise exception 'Die Art des Geldeintrags fehlt. Bitte „Geld eingelegt“, „Geld entnommen“ oder „Trinkgeld“ wählen.'
      using errcode = 'SK089';
  end if;

  -- Pflicht ohne Vorgabe, wie p_modus bei artikel_speichern: Wer den Parameter
  -- weglaesst, trifft gar keine Funktion (42883), statt still das Falsche zu
  -- buchen. Eine Vorgabe false waere bequem und genau deshalb falsch.
  if p_an_tresor is null then
    raise exception 'Es fehlt die Angabe, ob das Geld in den Tresor geht. Bitte den Vorgang wiederholen.'
      using errcode = 'SK089';
  end if;

  if p_an_tresor and p_typ <> 'entnahme' then
    raise exception 'Nur entnommenes Geld kann in den Tresor gehen. Bitte „Geld entnommen“ wählen.'
      using errcode = 'SK089';
  end if;

  if p_uebergeben_am is not null and not p_an_tresor then
    raise exception 'Ein Zeitpunkt für den Tresor gehört nur zu Geld, das in den Tresor geht.'
      using errcode = 'SK089';
  end if;

  -- Der Zweck: zuerst, ob er hier ueberhaupt hingehoert, dann, ob er fehlt.
  -- Beide stehen VOR Betrag und Kommentar, damit ein Tresor mit Zweck SK127
  -- meldet und nicht einen Kommentarfehler. Dieselben Regeln tragen die
  -- Tabellenbedingungen bargeld_bewegung_zweck_passt und
  -- bargeld_bewegung_zweck_pflicht; die Funktion traegt die Saetze.
  if p_zweck is not null and (p_typ <> 'entnahme' or p_an_tresor) then
    raise exception 'Ein Zweck gehört nur zu Geld, das aus der Kasse entnommen wird.'
      using errcode = 'SK127';
  end if;

  -- Die Vorgabe null am Parameter ist Absicht: Ein Geraet mit altem App-Stand
  -- schickt p_zweck nicht und kommt hier an. Der Satz bittet um Neuladen, weil
  -- erst die neue Seite die Auswahl zeigt.
  if p_typ = 'entnahme' and not p_an_tresor and p_zweck is null then
    raise exception 'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
      using errcode = 'SK126';
  end if;

  if p_betrag_cent is null then
    raise exception 'Bitte einen Betrag angeben.'
      using errcode = 'SK087';
  end if;

  if p_betrag_cent <= 0 then
    raise exception 'Der Betrag muss größer als null sein.'
      using errcode = 'SK087';
  end if;

  if private.betrag_unplausibel(p_betrag_cent) then
    raise exception 'Der Betrag ist unplausibel hoch. Bitte den Betrag prüfen.'
      using errcode = 'SK087';
  end if;

  if length(p_kommentar) > 500 then
    raise exception 'Der Kommentar ist zu lang. Bitte höchstens 500 Zeichen angeben.'
      using errcode = 'SK089';
  end if;

  -- Die Kommentarpflicht gilt nur noch bei sonstiges (E4). Hier reicht der
  -- Zweck als Bedingung: Bis hierher kommt ein sonstiges nur an einer
  -- Kassen-Entnahme, SK127 hat alles andere abgewiesen. Dieselbe Regel traegt
  -- die Tabellenbedingung bargeld_bewegung_entnahme_begruendet; beide Stellen
  -- muessen zusammen wandern, sonst laesst die eine durch, was die andere
  -- abweist.
  if p_zweck = 'sonstiges'
     and (p_kommentar is null or length(btrim(p_kommentar)) < 3) then
    raise exception 'Bitte bei „Sonstiges“ kurz angeben, wofür das Geld entnommen wurde, mit mindestens drei Zeichen.'
      using errcode = 'SK088';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kassenabschluss'));

  -- clock_timestamp() UND NICHT now(): siehe den Kopf von 20260910080000.
  -- EINMAL gezogen und in v_jetzt gehalten, weil seit dieser Migration
  -- gebucht_am und uebergeben_am miteinander verglichen werden. Zwei Aufrufe
  -- lieferten zwei Werte, und bargeld_bewegung_uebergabe_vor_buchung braeche
  -- bei einer ganz gewoehnlichen Sofortuebergabe.
  v_jetzt := pg_catalog.clock_timestamp();

  if p_an_tresor then
    -- KEIN Zeitstempel vom Geraet fuer den Normalfall. "Jetzt" ist Serverzeit
    -- unter der Sperre; nur eine ausdruecklich nachgetragene Uebergabe nennt
    -- ihren eigenen.
    v_uebergeben := coalesce(p_uebergeben_am, v_jetzt);

    if v_uebergeben > v_jetzt then
      raise exception 'Der Zeitpunkt, zu dem das Geld in den Tresor ging, liegt in der Zukunft. Bitte ein Datum von heute oder früher wählen.'
        using errcode = 'SK057';
    end if;

    select p.von into v_periode_von from private.abschluss_periode() p;
    -- abschluss_periode liefert eine LEERE MENGE, wenn es weder Abschluss noch
    -- Eroeffnung gibt; v_periode_von bleibt dann null, und nachgetragen ist
    -- ohne Periode nichts.
    v_nachtraeglich := v_periode_von is not null and v_uebergeben < v_periode_von;

    -- KEINE FRIST NACH HINTEN, aber eine Warnung. Der Monatsbericht ist
    -- unveraenderlich und enthaelt diese Uebergabe dann dauerhaft nicht.
    -- Sperren waere falsch — das Geld ist wirklich in den Tresor gegangen —,
    -- stillschweigend durchlassen auch.
    if exists (select 1
                 from public.monatsabschluss m
                where m.monat = pg_catalog.to_char(
                        v_uebergeben at time zone 'Europe/Berlin', 'YYYY-MM')) then
      v_warnung := 'monat_bereits_abgeschlossen';
    end if;
  end if;

  insert into public.bargeld_bewegung (id, typ, betrag_cent, nutzer_id, kommentar,
                                       gebucht_am, uebergeben_am, nachtraeglich, zweck)
  values (p_bewegung_id, p_typ, p_betrag_cent, v_profil,
          nullif(btrim(p_kommentar), ''), v_jetzt, v_uebergeben, v_nachtraeglich, p_zweck)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  -- Auf dem Wiederholungsweg (N-04) sagt die Antwort nur, dass schon gebucht
  -- wurde. Die gespeicherte Zeile koennte andere Werte tragen als dieser
  -- Aufruf; sie hier zu behaupten waere eine Falschaussage. Die Maske laedt
  -- die Liste ohnehin neu. Dieselbe Form wie kasseneroeffnung_buchen.
  if v_zeilen = 0 then
    return jsonb_build_object(
      'bewegung_id',     p_bewegung_id,
      'bereits_gebucht', true,
      'uebergeben_am',   null,
      'nachtraeglich',   null,
      'warnung',         null);
  end if;

  return jsonb_build_object(
    'bewegung_id',     p_bewegung_id,
    'bereits_gebucht', false,
    'uebergeben_am',   v_uebergeben,
    'nachtraeglich',   v_nachtraeglich,
    'warnung',         v_warnung);
end;
$$;

revoke all on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck)
  from public, anon;
grant execute on function public.bargeld_buchen(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck)
  to authenticated;
