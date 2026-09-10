-- ---------------------------------------------------------------------------
-- Die nachtraegliche Gegenzeichnung (F-52, zweite Haelfte; Etappe 8).
--
-- WER NACHTRAEGLICH ZEICHNEN DARF, IST EINE ENTSCHEIDUNG UND KEINE LAUNE. Die
-- Policy kassenabschluss_lesen hat drei Zweige, und jeder schliesst einen
-- Benutzer aus: verwalter+ trifft ihn nicht; sein eigener Abschluss faellt
-- unter SK084; ein fremder wird ihm erst sichtbar, NACHDEM er ihn gezeichnet
-- hat. Jede Zeile, die er im Verlauf sieht, ist genau eine, die er nicht
-- zeichnen darf. Nachtraeglich zeichnen deshalb Verwalter und Admin; SOFORT
-- beim Buchen darf weiterhin jedes aktive Konto (gegenzeichner_auswahl).
-- Spezifikation 1.3 zieht F-52 nach.
--
-- KEIN p_gegenzeichner_id. Wer zeichnet, ist wer ruft. Beim Buchen ist der
-- Parameter richtig — beide Menschen stehen im selben Augenblick am Tresen.
-- Nachtraeglich handelt der Zeichner allein und an einem anderen Tag; ein
-- Parameter hiesse, dass jeder Berechtigte einem anderen eine Unterschrift
-- zuschreiben kann, die dieser nie geleistet hat. SK085 entfaellt damit fuer
-- diesen Weg ersatzlos.
--
-- KEINE PERIODENSPERRE. Alle drei schreibenden Funktionen aus Etappe 7 nehmen
-- pg_advisory_xact_lock(hashtext('kassenabschluss')). Diese hier nicht: Sie
-- beruehrt weder Zeitraum noch Bargeld noch Wechselgeld. Sie mitzunehmen
-- hiesse, dass ein Abschluss am Tresen wartet, waehrend jemand eine
-- Unterschrift von vorgestern nachtraegt.
--
-- Fehlercodes: SK001, SK002, SK052, SK084, SK086.
-- ---------------------------------------------------------------------------

create or replace function public.kassenabschluss_gegenzeichnen(p_abschluss_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_zeilen   integer;
  v_nutzer   uuid;
  v_zeichner uuid;
  v_wann     timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das nachträgliche Gegenzeichnen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_abschluss_id is null then
    raise exception 'Der Kassenabschluss hat keine Kennung. Bitte die Seite neu laden.'
      using errcode = 'SK086';
  end if;

  -- EINE ANWEISUNG, KEINE VORPRUEFUNG auf gegenzeichner_id. Unter read
  -- committed wartet ein zweiter Schreiber auf die Sperre der ersten
  -- Transaktion und wertet sein where danach an der frisch festgeschriebenen
  -- Zeilenfassung ERNEUT aus; die Zeile faellt heraus und row_count ist 0.
  -- Ein vorgeschaltetes "if gegenzeichner_id is null" waere genau das Fenster,
  -- in dem der zweite Zeichner die Unterschrift des ersten ueberschriebe.
  --
  -- DIE DRITTE where-ZEILE RETTET SK084. Ohne sie traefe das where auch beim
  -- eigenen Abschluss zu, die Trigger-Ausnahme liesse das update durch, und
  -- erst kassenabschluss_gegenzeichner_ist_zweiter wuerfe ein englisches 23514
  -- mitten aus der Anweisung — Transaktion abgebrochen, der Rueckfallweg
  -- unerreichbar. nutzer_id ist unveraenderlich; die Bedingung hat kein
  -- Zeitfenster zu fuerchten.
  --
  -- clock_timestamp() und nicht now(): gemeint ist der Augenblick der
  -- Unterschrift, nicht der Transaktionsstart. gegengezeichnet_am hat keine
  -- Vorgabe, und kassenabschluss_gegenzeichnung_vollstaendig verlangt beide
  -- Spalten gemeinsam.
  update public.kassenabschluss
     set gegenzeichner_id   = v_profil,
         gegengezeichnet_am = pg_catalog.clock_timestamp()
   where id = p_abschluss_id
     and gegenzeichner_id is null
     and nutzer_id is distinct from v_profil;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 1 then
    select a.gegengezeichnet_am into v_wann
      from public.kassenabschluss a
     where a.id = p_abschluss_id;

    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', false,
      'gegengezeichnet_am', v_wann);
  end if;

  -- Der Schreibversuch hat nichts getroffen. WARUM, entscheidet sich hier —
  -- und das ist keine Vorpruefung, sondern die Erklaerung eines Versuchs, der
  -- schon stattgefunden hat.
  select a.nutzer_id, a.gegenzeichner_id, a.gegengezeichnet_am
    into v_nutzer, v_zeichner, v_wann
    from public.kassenabschluss a
   where a.id = p_abschluss_id;

  if v_nutzer = v_profil then
    raise exception 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
      using errcode = 'SK084';
  end if;

  if v_zeichner = v_profil then
    return jsonb_build_object(
      'abschluss_id',       p_abschluss_id,
      'bereits_gezeichnet', true,
      'gegengezeichnet_am', v_wann);
  end if;

  -- UNBEKANNT, NICHT SICHTBAR UND BEREITS GEZEICHNET FALLEN ZU EINEM SATZ
  -- ZUSAMMEN, und der Satz nennt keine Person. Diese Funktion ist security
  -- definer und sieht alle Zeilen; eine genauere Auskunft liesse einen
  -- Verwalter durch Ausprobieren von Kennungen die Existenz fremder
  -- Abschluesse abtasten, die die Zeilenpolicy verbirgt. Dieselbe Figur wendet
  -- private.aktuelle_rolle() schon einmal an.
  raise exception 'Dieser Kassenabschluss lässt sich nicht gegenzeichnen.'
    using errcode = 'SK052';
end;
$$;

comment on function public.kassenabschluss_gegenzeichnen(uuid) is
  'Zeichnet einen abgeschlossenen Kassenabschluss nachtraeglich gegen (F-52). '
  'Verwalter und Admin; der Zeichner ist immer der Aufrufer. Idempotent (N-04).';

revoke all on function public.kassenabschluss_gegenzeichnen(uuid) from public, anon;
grant execute on function public.kassenabschluss_gegenzeichnen(uuid) to authenticated;
