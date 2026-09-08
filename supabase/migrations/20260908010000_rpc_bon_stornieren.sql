-- ---------------------------------------------------------------------------
-- Etappe 6: der Storno (F-14).
--
-- Eine Funktion, ein Zweck: public.bon_stornieren nimmt einen gebuchten Bon
-- zurueck. Gegenbon, gespiegelte Positionen und Storno-Bestandsbewegungen
-- entstehen gemeinsam oder gar nicht (N-04).
--
-- WO STEHT DER GUARD: als erste Anweisung des Rumpfes, und er ist ZWEISTUFIG,
-- anders als bei kassieren — SK001 fuer ein fehlendes oder gesperrtes Profil,
-- SK002 fuer eine Rolle unterhalb verwalter. Abschnitt 3 der Spezifikation
-- stellt "Bon stornieren" fuer die Rolle benutzer auf nein.
--
-- Fehlercodes dieser Migration:
--   SK014  Auftrag unbrauchbar, ODER die Gegenbon-Kennung gehoert zu einem
--          anderen Vorgang
--   SK017  gleichzeitig entstanden, danach aber nicht lesbar
--   SK018  zu diesem Bon gibt es bereits einen Gegenbon
--   SK019  der Bon laesst sich nicht stornieren (unbekannt, oder selbst ein
--          Gegenbon)
--   SK030  der Stornozeitpunkt fehlt oder ist unplausibel
--
-- SPERRREIHENFOLGE — der Grund fuer die Anordnung der Schritte:
--   bon_stornieren:  Original-Bon -> Bonnummernzaehler -> Artikel -> Bestandszeile
--   kassieren:                       Bonnummernzaehler -> Artikel -> Bestandszeile
-- Keine Ueberkreuzung: kassieren fasst nie eine bestehende Bonzeile an, und
-- der Zaehler liegt in beiden Funktionen vor den Artikeln.
--
-- Der Zaehler wird ERST NACH der Sperre auf das Original gezogen, und das ist
-- keine Geschmacksfrage: Zoege man ihn vorher, hielte diese Funktion die
-- global serialisierende Zaehlerzeile ueber die ganze Wartezeit an einer
-- umkaempften Bonzeile. Verklemmen wuerde nichts; stehen bliebe der Tresen.
--
-- WARUM EINE SPERRE UND KEIN AUSNAHMEBLOCK: Zwei Verwalter stornieren
-- denselben Bon gleichzeitig, jeder mit eigener Kennung. Ohne Sperre sehen
-- beide "noch kein Gegenbon", beide schreiben, und der Verlierer scheitert am
-- Index bon_hoechstens_ein_storno mit einem ENGLISCHEN 23505. Abschnitt 7.2
-- sagt zu, dass jede Ausnahme dieser Datenbank einen deutschen Satz traegt.
-- `on conflict (id) do nothing` hilft dagegen nicht: Es unterdrueckt
-- ausschliesslich Konflikte an seinem abgeleiteten Ziel-Index.
-- ---------------------------------------------------------------------------

create or replace function public.bon_stornieren(
  p_gegenbon_id     uuid,
  p_bon_id          uuid,
  p_bargeld_zurueck boolean,
  p_storniert_am    timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle         public.rolle;
  v_profil_id     uuid;
  v_original      public.bon;
  v_gegenbon      public.bon;
  v_jahr          integer;
  v_nummer        bigint;
  v_nachtraeglich boolean;
  v_zeilen        integer;
  v_pos           record;
begin
  -- -------------------------------------------------------------------------
  -- 1. Der Guard, zweistufig, NULL zuerst. In einer Policy ist NULL
  --    fail-closed, im Funktionsrumpf kann dieselbe Bedingung fail-open sein.
  -- -------------------------------------------------------------------------
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Stornieren von Bons fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil_id := private.aktuelles_profil_id();

  -- -------------------------------------------------------------------------
  -- 2. Die drei Pflichtkennungen. Ohne diese Pruefung erreicht ein NULL den
  --    Insert und kommt als 23502 oder 23514 mit englischem Text an; das
  --    `on conflict do nothing` faengt es nicht, weil Postgres die
  --    NOT-NULL-Bedingung vor dem Konfliktpfad prueft.
  -- -------------------------------------------------------------------------
  if p_gegenbon_id is null or p_bon_id is null or p_bargeld_zurueck is null then
    raise exception 'Der Storno ist unvollständig. Bitte den Vorgang wiederholen.'
      using errcode = 'SK014';
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Der schnelle Idempotenzweg — und er prueft GEGEN DEN GEGENSTAND.
  --
  --    kassieren prueft in seinem schnellen Weg ausdruecklich nichts weiter,
  --    weil dort die Kennung denselben Gegenstand benennt, ueber den
  --    entschieden wird. Hier nicht: Diese Funktion bekommt ZWEI Kennungen,
  --    und p_bon_id ist eine aus der Liste GELESENE, also mit Sicherheit
  --    vorhandene Zeile. Ein p_gegenbon_id, das versehentlich p_bon_id
  --    traegt, findet damit garantiert einen Treffer — und ohne die
  --    Zusatzpruefung antwortete diese Funktion mit bereits_gebucht = true
  --    und den Werten des ORIGINALS: Summe positiv, storniert_bon_id NULL,
  --    bargeld_zurueck NULL. Am Tresen erschiene "Bon 47 storniert" ueber
  --    einem Bon, der nicht storniert wurde. bon_kein_selbststorno faengt das
  --    nicht, weil auf diesem Weg gar kein Insert stattfindet.
  --
  --    SK014 und nicht SK019: Eine Kennung, die nicht zu ihrem Ziel gehoert,
  --    ist ein Programmfehler und kein ueberholter Zustand. Ein Neuladen der
  --    LISTE behoebe nichts — die falsche Kennung laege danach unveraendert
  --    im Zustand der Seite.
  -- -------------------------------------------------------------------------
  select * into v_gegenbon from public.bon b where b.id = p_gegenbon_id;

  if found then
    if v_gegenbon.storniert_bon_id is distinct from p_bon_id then
      raise exception 'Die Kennung dieses Stornos gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
        using errcode = 'SK014';
    end if;

    return jsonb_build_object(
      'gegenbon_id',      v_gegenbon.id,
      'nummer',           v_gegenbon.nummer,
      'jahr',             v_gegenbon.jahr,
      'summe_cent',       v_gegenbon.summe_cent,
      'preisliste_id',    v_gegenbon.preisliste_id,
      'nachtraeglich',    v_gegenbon.nachtraeglich,
      'storniert_bon_id', v_gegenbon.storniert_bon_id,
      'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
      'bereits_gebucht',  true);
  end if;

  -- -------------------------------------------------------------------------
  -- 4. Der Stornozeitpunkt, DREITEILIG. Der NULL-Ast steht eigens da, weil er
  --    sonst durch jede Pruefung faellt: Beide Fenstervergleiche ergeben mit
  --    NULL selbst NULL und loesen nicht aus, private.bon_jahr ist nicht
  --    strict und liefert NULL, und der erste harte Halt waere erst
  --    private.naechste_bonnummer(NULL) — ein insert in eine Spalte, die
  --    Primaerschluessel ist. Heraus kaeme ein englisches 23502.
  -- -------------------------------------------------------------------------
  if p_storniert_am is null then
    raise exception 'Der Stornozeitpunkt fehlt. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am > pg_catalog.now() + interval '5 minutes' then
    raise exception 'Die Uhr dieses Geräts geht vor. Bitte die Uhrzeit prüfen; der Storno wurde nicht gebucht.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am < pg_catalog.now() - interval '7 days' then
    raise exception 'Der Stornozeitpunkt liegt mehr als sieben Tage zurück. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Die Sperre auf das Original — die ERSTE Sperre dieser Funktion.
  --    Unter READ COMMITTED nimmt jede Anweisung einen frischen Schnappschuss:
  --    Der Zweite kommt erst dran, wenn der Erste festgeschrieben hat, und
  --    liest in Schritt 7 die Wahrheit. artikel_loeschen sperrt seine
  --    Artikelzeile aus demselben Grund mit `for update` VOR der Pruefung.
  -- -------------------------------------------------------------------------
  select * into v_original from public.bon b where b.id = p_bon_id for update;

  if not found then
    raise exception 'Dieser Bon lässt sich nicht stornieren. Bitte die Liste neu laden.'
      using errcode = 'SK019';
  end if;

  -- -------------------------------------------------------------------------
  -- 6. Ein Gegenbon ist kein Ziel. Die Spiegelung eines negativen Bons ergaebe
  --    eine positive Summe an einer Zeile mit storniert_bon_id, und das
  --    verbietet bon_storno_richtung ohnehin — nur eben mit einem 23514 statt
  --    mit einem deutschen Satz.
  -- -------------------------------------------------------------------------
  if v_original.storniert_bon_id is not null then
    raise exception 'Ein Gegenbon lässt sich nicht stornieren. Bitte die Liste neu laden.'
      using errcode = 'SK019';
  end if;

  -- -------------------------------------------------------------------------
  -- 7. Gibt es schon einen Gegenbon zu diesem Original? Erreichbar ist dieser
  --    Zweig durch den eigenen Wiederholungsweg des Clients: Er schickt nach
  --    ausbleibender Antwort DIESELBE Kennung erneut. Laeuft der erste Aufruf
  --    da noch, sah der zweite in Schritt 3 nichts, wartet hier an der Sperre,
  --    und findet nach dem Commit des ersten einen Gegenbon, der unserer ist.
  --
  --    Die Antwort kommt aus der GEFUNDENEN Zeile. Hier ist noch keine
  --    Bonnummer gezogen, und wer sie wie im Erfolgsfall aus lokalen Variablen
  --    baute, lieferte nummer und jahr als NULL in einen Satz, der genau die
  --    Gegenbonnummer nennt.
  -- -------------------------------------------------------------------------
  select * into v_gegenbon from public.bon b where b.storniert_bon_id = p_bon_id;

  if found then
    if v_gegenbon.id = p_gegenbon_id then
      return jsonb_build_object(
        'gegenbon_id',      v_gegenbon.id,
        'nummer',           v_gegenbon.nummer,
        'jahr',             v_gegenbon.jahr,
        'summe_cent',       v_gegenbon.summe_cent,
        'preisliste_id',    v_gegenbon.preisliste_id,
        'nachtraeglich',    v_gegenbon.nachtraeglich,
        'storniert_bon_id', v_gegenbon.storniert_bon_id,
        'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
        'bereits_gebucht',  true);
    end if;

    raise exception 'Dieser Bon wurde bereits storniert. Bitte die Liste neu laden.'
      using errcode = 'SK018';
  end if;

  -- -------------------------------------------------------------------------
  -- 8. Die Bonnummer ziehen. NACH Schritt 5, siehe Kopfkommentar.
  -- -------------------------------------------------------------------------
  v_jahr   := private.bon_jahr(p_storniert_am);
  v_nummer := private.naechste_bonnummer(v_jahr);

  v_nachtraeglich := exists (
    select 1 from public.kassenabschluss k
     where tstzrange(k.zeitraum_von, k.zeitraum_bis, '[)') @> p_storniert_am);

  -- -------------------------------------------------------------------------
  -- 9. Der sichere Idempotenzweg. jahr wird NICHT mitgegeben: Der Trigger auf
  --    bon traegt es aus kassiert_am ein.
  -- -------------------------------------------------------------------------
  insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                          zahlart, storniert_bon_id, bargeld_zurueck,
                          kassiert_am, nachtraeglich)
  values (p_gegenbon_id, v_nummer, v_profil_id, v_original.preisliste_id,
          - v_original.summe_cent, v_original.zahlart, p_bon_id,
          p_bargeld_zurueck, p_storniert_am, v_nachtraeglich)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_gegenbon from public.bon b where b.id = p_gegenbon_id;

    if not found then
      raise exception 'Der Storno konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK017';
    end if;

    -- Dieselbe Pruefung wie in Schritt 3, und sie steht hier nicht doppelt aus
    -- Versehen: Zwischen Schritt 3 und hier kann eine fremde Transaktion diese
    -- Kennung festgeschrieben haben.
    if v_gegenbon.storniert_bon_id is distinct from p_bon_id then
      raise exception 'Die Kennung dieses Stornos gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
        using errcode = 'SK014';
    end if;

    return jsonb_build_object(
      'gegenbon_id',      v_gegenbon.id,
      'nummer',           v_gegenbon.nummer,
      'jahr',             v_gegenbon.jahr,
      'summe_cent',       v_gegenbon.summe_cent,
      'preisliste_id',    v_gegenbon.preisliste_id,
      'nachtraeglich',    v_gegenbon.nachtraeglich,
      'storniert_bon_id', v_gegenbon.storniert_bon_id,
      'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
      'bereits_gebucht',  true);
  end if;

  -- -------------------------------------------------------------------------
  -- 10. Positionen und Bewegungen, NACH artikel_id sortiert. Die Schleife ist
  --     der Punkt: Sie legt die Sperrreihenfolge unmissverstaendlich fest.
  --
  --     Das Vorzeichen kehrt sich an EINER Stelle um, und die Formel ist in
  --     beiden Buchungsfunktionen dieselbe:
  --         bestand_bewegung.menge = - bon_position.menge
  --     Beim Verkauf: Position +2, Bewegung -2. Beim Storno: Position -2,
  --     Bewegung +2.
  --
  --     nutzer_id ist der STORNIERENDE, nicht der urspruengliche Kassierer.
  --     F-31 macht diese Spalte zu der Angabe, ueber die sich zuordnen laesst,
  --     wer eine Bestandsaenderung veranlasst hat. Der andere Wert laege nach
  --     Schritt 5 zur Hand und waere still falsch.
  -- -------------------------------------------------------------------------
  for v_pos in
    select bp.artikel_id, bp.menge, bp.einzelpreis_cent, bp.einstandspreis_cent
      from public.bon_position bp
     where bp.bon_id = p_bon_id
     order by bp.artikel_id
  loop
    insert into public.bon_position
      (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
    values (p_gegenbon_id, v_pos.artikel_id, - v_pos.menge,
            v_pos.einzelpreis_cent, v_pos.einstandspreis_cent);

    insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
    values (v_pos.artikel_id, v_pos.menge, 'storno', p_gegenbon_id, v_profil_id);
  end loop;

  -- -------------------------------------------------------------------------
  -- 11. Die Antwort des Erfolgsfalls, aus lokalen Variablen — hier stehen sie
  --     alle fest.
  -- -------------------------------------------------------------------------
  return jsonb_build_object(
    'gegenbon_id',      p_gegenbon_id,
    'nummer',           v_nummer,
    'jahr',             v_jahr,
    'summe_cent',       - v_original.summe_cent,
    'preisliste_id',    v_original.preisliste_id,
    'nachtraeglich',    v_nachtraeglich,
    'storniert_bon_id', p_bon_id,
    'bargeld_zurueck',  p_bargeld_zurueck,
    'bereits_gebucht',  false);
end;
$$;

comment on function public.bon_stornieren(uuid, uuid, boolean, timestamptz) is
  'Nimmt einen gebuchten Bon zurueck (F-14): Gegenbon, gespiegelte Positionen '
  'und Storno-Bestandsbewegungen gemeinsam oder gar nicht (N-04). Idempotent '
  'ueber die vom Geraet erzeugte p_gegenbon_id, die GEGEN p_bon_id geprueft '
  'wird. p_bargeld_zurueck unterscheidet Rueckgabe von Fehlbuchung und '
  'entscheidet den Sollbestand des Abschlusses (F-50).';

-- Postgres vergibt execute per Vorgabe an PUBLIC, und die Vorgabenaenderung in
-- 20260902150300_grundrechte.sql kommt daran ausdruecklich NICHT vorbei. Ohne
-- dieses revoke koennte auch anon die Funktion aufrufen — sie wuerde am Guard
-- scheitern, aber sie waere erreichbar.
revoke all on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  from public, anon;

grant execute on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Mitreisende Reparatur (Runbook Abschnitt 7): Der SK021-Satz schliesst mit
-- einem GERADEN Anfuehrungszeichen und wird am Tresen gezeigt. CLAUDE.md
-- verlangt fuer Bildschirmsaetze das richtige Zeichen. Reine Textaenderung,
-- kein Verhalten.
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
  select pp.preis_cent into gefunden
    from public.preisliste_position pp
   where pp.preisliste_id = p_preisliste_id
     and pp.artikel_id    = p_artikel_id
     and pp.gueltig_ab   <= p_zeitpunkt
   order by pp.gueltig_ab desc
   limit 1;

  -- FOUND und nicht "gefunden is not null": Ein Preis von 0 ist ein PREIS —
  -- das Freigetraenk fuer die Helfer. Wer hier auf NULL prueft, wirft mitten
  -- im Betrieb ein SK021 fuer einen Artikel, dessen Preis sauber gepflegt ist.
  if found then
    return gefunden;
  end if;

  -- F-42: Eine Sonderliste muss nicht alle Artikel fuehren. Fuer die nicht
  -- enthaltenen gilt der Standardpreis — nicht "kein Preis". Ohne diesen
  -- Rueckfall muesste jede Sonderliste vollstaendig gepflegt werden, und ein
  -- neu angelegter Artikel waere waehrend jedes Fests unverkaeuflich.
  select p.id into standard
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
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

    if found then
      return gefunden;
    end if;
  end if;

  -- Der Satz muss am Tresen etwas taugen, und dazu gehoert der Artikelname:
  -- "kein Preis hinterlegt" ohne zu sagen wofuer, bei achtzig Kacheln, ist
  -- keine Hilfe.
  raise exception 'Für „%“ ist zum Verkaufszeitpunkt kein Preis hinterlegt. Bitte einen Preis in der Standardpreisliste eintragen.',
                  coalesce((select a.bezeichnung from public.artikel a where a.id = p_artikel_id),
                           'diesen Artikel')
    using errcode = 'SK021';
end;
$$;

comment on function private.preis_fuer(uuid, uuid, timestamptz) is
  'Einzelpreis eines Artikels in einer Liste ZUM ANGEGEBENEN ZEITPUNKT (F-44), '
  'mit Rueckfall auf die Standardliste (F-42). Nimmt einen Zeitpunkt und nicht '
  'now(), damit ein nachtraeglich uebertragener Bon den Preis seines '
  'Verkaufszeitpunkts bekommt. Wirft SK021, wenn es keinen gibt — ein Preis '
  'von 0 ist dabei ausdruecklich ein Preis.';

revoke all on function private.preis_fuer(uuid, uuid, timestamptz) from public, anon, authenticated;
