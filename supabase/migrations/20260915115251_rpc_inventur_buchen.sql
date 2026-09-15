-- ---------------------------------------------------------------------------
-- Inventur buchen (Etappe 12, F-33).
--
-- Die Erfassungsmaske schickt je GEZAEHLTER Zeile die Ist-Menge und den
-- Sollbestand, den sie beim Laden gesehen hat (R1/R2). Uebertragen wird nur,
-- was gefuellt ist; eine fehlende Zeile HEISST "nicht gezaehlt".
--
-- DAS VETO (R2, SK061). Je Zeile wird der laufende Bestand unter der Sperre
-- gegen soll_erwartet gehalten. Weicht auch nur eine Zeile ab, faellt die
-- ganze Transaktion, und der Satz nennt die Artikel namentlich: drei Namen
-- nach Bezeichnung sortiert, der Rest gezaehlt. Kein Teilbuchen — die Maske
-- behaelt ihre Zahlen und zaehlt nur die genannten Zeilen neu.
--
-- DER ZEITSTEMPEL ENTSTEHT UNTER DER SPERRE (R5). gezaehlt_am ist der
-- Buchungsmoment und kein Parameter, und er wird mit clock_timestamp() NACH
-- den Sperren und dem Veto genommen: now() steht fest, bevor die Sperre
-- ueberhaupt versucht wird, und eine Inventur, die "Bestand um 18:00:00" sagt,
-- muss diesen Moment auch unter der Sperre gemessen haben. Die Bewegungen
-- tragen denselben Wert in erstellt_am, damit Beleg und Buchung nicht
-- auseinanderlaufen.
--
-- IDEMPOTENZ IN ZWEI SCHICHTEN. Der schnelle select auf inventur.id steht
-- VOR jeder Datenpruefung (Abschnitt 6 der Spezifikation, Nachlese Etappe 4):
-- Eine Wiederholung meldet auch dann bereits_gebucht, wenn inzwischen ein
-- gezaehlter Artikel deaktiviert wurde oder sein Bestand sich bewegt hat.
-- Die zweite Schicht ist insert ... on conflict (id) do nothing mit row_count
-- fuer den gleichzeitigen Zwilling. Dazwischen — direkt nach dem Erwerb der
-- Sperren — wird die Existenz ein zweites Mal geprueft: Ein Zwilling, der auf
-- die Sperren gewartet hat, saehe sonst die Differenzen des ersten Laufs als
-- Drift und bekaeme SK061 statt bereits_gebucht.
--
-- SPERRREIHENFOLGE: Artikel, dann Bestandszeile, aufsteigend nach artikel_id —
-- wie kassieren, artikel_loeschen und bestand_korrigieren. Die Artikelzeile
-- nimmt for no key update (schuetzt gegen Loeschen und Deaktivieren, aber
-- nicht gegen das for key share jedes Fremdschluessel-Inserts beim
-- Kassieren) statt for update, sonst staende die Kasse fuer die Dauer der
-- Buchung (Praezedenz: wareneingang_buchen, 20260904080000). Die Sperre auf
-- artikel_bestand steht hier beim LESEN (for update), denn gebucht wird die
-- DIFFERENZ aus einem gelesenen Wert (Read-Modify-Write; Begruendung
-- ausfuehrlich in 20260904060000_rpc_bestand_korrigieren.sql).
--
-- Fehlercodes: SK001, SK002, SK060 (leere Zaehlung, wie der Trigger),
-- SK061 (Veto), SK062 (Artikel doppelt), SK063 (Artikel unbekannt oder
-- inaktiv), SK064 (Auftrag unbrauchbar: Kennung, Form, Menge).
-- ---------------------------------------------------------------------------

create or replace function public.inventur_buchen(
  p_inventur_id uuid,
  p_zaehlungen  jsonb,
  p_bemerkung   text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle       public.rolle;
  v_profil      uuid;
  v_zeilen      integer;
  v_pos         record;
  v_artikel     record;
  v_bestand     integer;
  v_jetzt       timestamptz;
  -- Je gezaehlter Zeile, in Schleifenreihenfolge: was unter der Sperre
  -- gemessen wurde. Aus diesen Feldern wird geschrieben, nicht aus dem
  -- Auftrag — ein Client behauptet nur, er bestimmt nichts.
  v_ids         uuid[]    := '{}';
  v_ist         integer[] := '{}';
  v_soll        integer[] := '{}';
  v_preis       integer[] := '{}';
  -- Die abweichenden Artikel fuer den Veto-Satz, als "Bezeichnung Groesse".
  v_drift       text[]    := '{}';
  v_drift_n     integer;
  v_namen       text[];
  v_satz        text;
  v_positionen  integer := 0;
  v_bewegungen  integer := 0;
  i             integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Buchen einer Inventur fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_inventur_id is null then
    raise exception 'Die Inventur hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK064';
  end if;

  -- DER ANKER, ERSTE SCHICHT: vor jeder Datenpruefung. Die Zaehler kommen aus
  -- den Tabellen, damit die Antwort dieselbe Form hat wie im Erfolgsfall.
  if exists (select 1 from public.inventur i where i.id = p_inventur_id) then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- Jede Formpruefung in EIGENER Anweisung (SQL garantiert fuer AND/OR keine
  -- Auswertungsreihenfolge; jsonb_array_length auf einem Objekt braeche mit
  -- 22023 ab).
  if p_zaehlungen is null or pg_catalog.jsonb_typeof(p_zaehlungen) <> 'array' then
    raise exception 'Die Zählung konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK064';
  end if;

  -- Leer ist SK060 — derselbe Code und derselbe Satz wie der aufgeschobene
  -- Trigger inventur_vollstaendig; der fruehe Guard spart nur den Umweg.
  if pg_catalog.jsonb_array_length(p_zaehlungen) = 0 then
    raise exception 'Die Inventur wurde ohne eine einzige gezählte Position gespeichert. Bitte die Zählung erneut übertragen.'
      using errcode = 'SK060';
  end if;

  if pg_catalog.jsonb_array_length(p_zaehlungen) > 500 then
    raise exception 'Die Zählung umfasst zu viele Artikel. Bitte in mehreren Schritten zählen.'
      using errcode = 'SK064';
  end if;

  -- Mengen als MUSTER geprueft, nicht umgewandelt-und-verglichen. ist_menge
  -- ist nie negativ (man zaehlt keine minus drei Flaschen); soll_erwartet
  -- DARF negativ sein — Verkauf bei Nullbestand (F-18) macht den Bestand
  -- negativ (F-35), und genau diese Inventur raeumt das auf.
  if exists (
    select 1 from pg_catalog.jsonb_array_elements(p_zaehlungen) e
     where pg_catalog.jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'ist_menge' is null
        or e ->> 'ist_menge' !~ '^[0-9]{1,6}$'
        or e ->> 'soll_erwartet' is null
        or e ->> 'soll_erwartet' !~ '^-?[0-9]{1,7}$'
  ) then
    raise exception 'Eine Zeile der Zählung ist unvollständig oder hat eine unzulässige Menge.'
      using errcode = 'SK064';
  end if;

  -- Doppelter Artikel: gezaehlt auf dem GECASTETEN Wert, nicht auf dem
  -- Rohtext — die Musterpruefung ist fallunabhaengig, ...e1 und ...E1 sind als
  -- Text zwei Werte und als uuid einer (Befund aus bestand_korrigieren).
  if (select pg_catalog.count(distinct (e ->> 'artikel_id')::uuid)
        from pg_catalog.jsonb_array_elements(p_zaehlungen) e)
     <> pg_catalog.jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Artikel steht zweimal in der Zählung. Bitte die Liste neu laden.'
      using errcode = 'SK062';
  end if;

  -- ERSTE SCHLEIFE: Sperren erwerben, Artikel pruefen, Bestand messen. Nichts
  -- wird geschrieben; das Veto entscheidet erst nach der Schleife.
  for v_pos in
    select (e ->> 'artikel_id')::uuid      as artikel_id,
           (e ->> 'ist_menge')::integer    as ist_menge,
           (e ->> 'soll_erwartet')::integer as soll_erwartet
      from pg_catalog.jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    -- Artikel zuerst (Hausreihenfolge), gesperrt gegen Loeschen und
    -- Deaktivieren waehrend der Buchung. for no key update statt for update:
    -- eine Inventur sperrt sonst so gut wie jeden aktiven Artikel und
    -- kollidiert mit dem for key share, das jedes Fremdschluessel-Insert beim
    -- Kassieren nimmt — die Kasse stuende fuer die Dauer der Buchung
    -- (Praezedenz: wareneingang_buchen, 20260904080000, Zeile 41-47).
    select a.bezeichnung, a.groesse, a.aktiv, a.einkaufspreis_cent
      into v_artikel
      from public.artikel a
     where a.id = v_pos.artikel_id
       for no key update;

    if not found or not v_artikel.aktiv then
      raise exception 'Die Zählung nennt einen Artikel, der unbekannt oder nicht mehr aktiv ist. Bitte die Liste neu laden.'
        using errcode = 'SK063';
    end if;

    -- Dann die Bestandszeile. FOR UPDATE beim Lesen: gebucht wird die
    -- Differenz aus diesem Wert.
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id
       for update;

    -- Vorsorge fuer eine von Hand entfernte Bestandszeile; per Trigger hat
    -- jeder Artikel eine (siehe bestand_korrigieren).
    if not found then
      v_bestand := 0;
    end if;

    if v_bestand <> v_pos.soll_erwartet then
      v_drift := v_drift || (v_artikel.bezeichnung
                             || coalesce(' ' || v_artikel.groesse, ''));
    end if;

    v_ids   := v_ids   || v_pos.artikel_id;
    v_ist   := v_ist   || v_pos.ist_menge;
    v_soll  := v_soll  || v_bestand;
    v_preis := v_preis || v_artikel.einkaufspreis_cent;
  end loop;

  -- ZWEITE PRUEFUNG DER EXISTENZ, jetzt unter den Sperren: Der Zwilling
  -- desselben Vorgangs, der auf die Sperren gewartet hat, meldet
  -- bereits_gebucht und nicht Drift.
  if exists (select 1 from public.inventur i where i.id = p_inventur_id) then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- DAS VETO (R2). Drei Namen nach Bezeichnung, der Rest gezaehlt.
  v_drift_n := coalesce(pg_catalog.array_length(v_drift, 1), 0);
  if v_drift_n > 0 then
    select pg_catalog.array_agg(n order by n) into v_namen
      from pg_catalog.unnest(v_drift) n;

    if v_drift_n = 1 then
      v_satz := 'Bei ' || v_namen[1]
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.';
    else
      v_satz := 'Bei '
             || case v_drift_n
                  when 2 then v_namen[1] || ' und ' || v_namen[2]
                  else v_namen[1] || ', ' || v_namen[2] || ' und ' || v_namen[3]
                end
             || case
                  when v_drift_n <= 3 then ''
                  when v_drift_n = 4  then ' und einem weiteren Artikel'
                  else ' und ' || (v_drift_n - 3)::text || ' weiteren Artikeln'
                end
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Artikel erneut zählen.';
    end if;

    raise exception '%', v_satz using errcode = 'SK061';
  end if;

  -- DER BUCHUNGSMOMENT, unter der Sperre und nach dem Veto (R5).
  v_jetzt := pg_catalog.clock_timestamp();

  -- DER ANKER, ZWEITE SCHICHT.
  insert into public.inventur (id, nutzer_id, gezaehlt_am, bemerkung)
  values (p_inventur_id, v_profil, v_jetzt, p_bemerkung)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return pg_catalog.jsonb_build_object(
      'bereits_gebucht', true,
      'positionen', (select pg_catalog.count(*)::integer from public.inventur_position ip
                      where ip.inventur_id = p_inventur_id),
      'bewegungen', (select pg_catalog.count(*)::integer from public.bestand_bewegung b
                      where b.inventur_id = p_inventur_id));
  end if;

  -- ZWEITE SCHLEIFE: schreiben, was gemessen wurde. AUCH Zeilen ohne
  -- Differenz bekommen eine Position — das ist der Zweck der Tabelle.
  for i in 1 .. pg_catalog.array_length(v_ids, 1) loop
    insert into public.inventur_position
      (inventur_id, artikel_id, soll_menge, ist_menge, einkaufspreis_cent)
    values (p_inventur_id, v_ids[i], v_soll[i], v_ist[i], v_preis[i]);
    v_positionen := v_positionen + 1;

    if v_ist[i] <> v_soll[i] then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, inventur_id, nutzer_id, erstellt_am)
      values (v_ids[i], v_ist[i] - v_soll[i], 'inventur', p_inventur_id, v_profil, v_jetzt);
      v_bewegungen := v_bewegungen + 1;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'bereits_gebucht', false,
    'positionen',      v_positionen,
    'bewegungen',      v_bewegungen);
end;
$$;

comment on function public.inventur_buchen(uuid, jsonb, text) is
  'Bucht eine Inventur (F-33): Kopf, je gezaehlter Zeile eine Position mit '
  'eingefrorenem Soll und Einkaufspreis, je Abweichung eine Bewegung vom Typ '
  'inventur. Veto SK061 je Zeile, wenn sich der Bestand seit dem Laden der '
  'Maske geaendert hat. Idempotent ueber die Client-Kennung, Anker vor jeder '
  'Datenpruefung. gezaehlt_am = clock_timestamp() unter der Sperre.';

revoke all on function public.inventur_buchen(uuid, jsonb, text) from public, anon;
grant execute on function public.inventur_buchen(uuid, jsonb, text) to authenticated;
