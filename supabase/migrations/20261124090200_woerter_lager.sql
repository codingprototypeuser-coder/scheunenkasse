-- ---------------------------------------------------------------------------
-- Einfache Woerter: Nachzaehlen und Inventur.
--
-- Spezifikation 3.0 (einfache Woerter): Die Saetze, die Postgres an den
-- Tresen schickt, sprechen die Woerter der Oberflaeche. Jede Funktion ist aus
-- ihrer JUENGSTEN Migrationsfassung kopiert (Dateiname je Funktion unten);
-- geaendert sind ausschliesslich Zeichenkettenliterale. Guard, security
-- definer, set search_path = '', Fehlercodes und Rechenweg bleiben, wie sie
-- waren; revoke/grant stehen wie in der juengsten Fassung erneut da.
-- Gemessen vor dem Push: Jeder kopierte Rumpf war zeichengleich mit prosrc
-- in dev. Waechter: supabase/tests/250_bildschirmwoerter.sql.
--
-- Der Veto-Satz bleibt in bestand_korrigieren und inventur_buchen
-- WORTGLEICH (Test "wortgleich" in 150_rpc_bestand_korrigieren.sql).
--
-- bestand_korrigieren ist die Funktion hinter der Seite "Nachzaehlen". Ihre
-- Saetze sagen deshalb "Nachzaehlen" statt "Zaehlung"; sonst spraeche die
-- Seite zwei Sprachen. "Zaehlliste" bleibt: So heisst auch das gedruckte
-- Blatt.
--
-- inventur_buchen und private.pruefe_inventur_vollstaendig gehoeren zur Seite
-- "Inventur" (Untertitel "Lager komplett zaehlen"). Dort meint "Zaehlung" den
-- Vorgang, den jemand gerade abgeschickt hat, und bleibt stehen.
-- pruefe_inventur_vollstaendig traegt damit kein altes Wort und wird nicht
-- neu angelegt (Abweichung von der Dateiliste des Plans).
-- ---------------------------------------------------------------------------

-- public.bestand_korrigieren: juengste Fassung 20261123120000_rpc_bestand_korrigieren_veto.sql.
create or replace function public.bestand_korrigieren(
  p_vorgang_id uuid,
  p_zaehlungen jsonb,
  p_kommentar  text
)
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
  v_bestand  integer;
  v_pos      record;
  v_artikel  record;
  v_gebucht  integer := 0;
  -- Je Zeile, in Schleifenreihenfolge: was unter der Sperre gemessen wurde.
  v_ids      uuid[]    := '{}';
  v_ist      integer[] := '{}';
  v_soll     integer[] := '{}';
  -- Die abweichenden Artikel fuer den Veto-Satz, als "Bezeichnung Groesse".
  v_drift    text[]    := '{}';
  v_drift_n  integer;
  v_namen    text[];
  v_satz     text;
  i          integer;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Korrigieren von Beständen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  if p_vorgang_id is null then
    raise exception 'Das Nachzählen hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- Jede Formpruefung in EIGENER Anweisung: SQL garantiert fuer AND und OR
  -- keine Auswertungsreihenfolge, jsonb_array_length auf einem Objekt braeche
  -- mit 22023 ab.
  if p_zaehlungen is null or jsonb_typeof(p_zaehlungen) <> 'array' then
    raise exception 'Das Nachzählen konnte nicht gelesen werden. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) = 0 then
    raise exception 'Es wurde nichts gezählt.'
      using errcode = 'SK070';
  end if;

  if jsonb_array_length(p_zaehlungen) > 500 then
    raise exception 'Das Nachzählen umfasst zu viele Getränke. Bitte in mehreren Schritten nachzählen.'
      using errcode = 'SK070';
  end if;

  -- Menge als MUSTER geprueft, nicht umgewandelt-und-verglichen. 0 ist
  -- zulaessig (der leere Kasten), negativ nicht.
  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where jsonb_typeof(e) <> 'object'
        or e ->> 'artikel_id' is null
        or e ->> 'artikel_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or e ->> 'menge' is null
        or e ->> 'menge' !~ '^[0-9]{1,6}$'
  ) then
    raise exception 'Eine Zeile beim Nachzählen ist unvollständig oder hat eine unzulässige Menge.'
      using errcode = 'SK070';
  end if;

  -- Der Stand, den die Maske gezeigt hat. Eine EIGENE Anweisung mit eigenem
  -- Satz: Fehlt er, ist das fast sicher ein Geraet mit altem Bundle, und dem
  -- hilft nur Neuladen. Minus erlaubt (F-35).
  if exists (
    select 1 from jsonb_array_elements(p_zaehlungen) e
     where e ->> 'soll_erwartet' is null
        or e ->> 'soll_erwartet' !~ '^-?[0-9]{1,6}$'
  ) then
    raise exception 'Die Zählliste ist veraltet. Bitte die Seite neu laden.'
      using errcode = 'SK070';
  end if;

  -- Doppelter Artikel, gezaehlt auf dem GECASTETEN Wert (Begruendung in
  -- 20260904080000_rpc_bestand_korrigieren_anker.sql).
  if (select count(distinct (e ->> 'artikel_id')::uuid) from jsonb_array_elements(p_zaehlungen) e)
     <> jsonb_array_length(p_zaehlungen) then
    raise exception 'Ein Getränk steht beim Nachzählen zweimal in der Liste.'
      using errcode = 'SK070';
  end if;

  -- DER ANKER, vor jeder Datenpruefung und damit auch vor dem Veto.
  insert into public.bestandskorrektur (id, nutzer_id, kommentar)
  values (p_vorgang_id, v_profil, p_kommentar)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    return jsonb_build_object(
      'vorgang_id',      p_vorgang_id,
      'gebucht',         0,
      'bereits_gebucht', true);
  end if;

  -- ERSTE SCHLEIFE: Sperren erwerben, Artikel pruefen, Bestand messen. Nichts
  -- wird geschrieben; das Veto entscheidet erst nach der Schleife.
  for v_pos in
    select (e ->> 'artikel_id')::uuid        as artikel_id,
           (e ->> 'menge')::integer          as gezaehlt,
           (e ->> 'soll_erwartet')::integer  as soll_erwartet
      from jsonb_array_elements(p_zaehlungen) e
     order by 1
  loop
    -- ERST DIE ARTIKELZEILE, DANN DIE BESTANDSZEILE, for key share — wie
    -- bisher; jetzt mit Bezeichnung und Groesse fuer den Veto-Satz.
    select a.bezeichnung, a.groesse into v_artikel
      from public.artikel a
     where a.id = v_pos.artikel_id
       for key share;

    if not found then
      raise exception 'Das Nachzählen nennt ein Getränk, das es nicht gibt. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;

    -- FOR UPDATE beim Lesen: gebucht wird eine Differenz aus diesem Wert
    -- (Read-Modify-Write, Begruendung in 20260904060000).
    select ab.menge into v_bestand
      from public.artikel_bestand ab
     where ab.artikel_id = v_pos.artikel_id
       for update;

    if not found then
      v_bestand := 0;
    end if;

    if v_bestand <> v_pos.soll_erwartet then
      v_drift := v_drift || (v_artikel.bezeichnung
                             || coalesce(' ' || v_artikel.groesse, ''));
    end if;

    v_ids  := v_ids  || v_pos.artikel_id;
    v_ist  := v_ist  || v_pos.gezaehlt;
    v_soll := v_soll || v_bestand;
  end loop;

  -- DAS VETO. Drei Namen nach Bezeichnung, der Rest gezaehlt — wortgleich mit
  -- inventur_buchen.
  v_drift_n := coalesce(pg_catalog.array_length(v_drift, 1), 0);
  if v_drift_n > 0 then
    select pg_catalog.array_agg(n order by n) into v_namen
      from pg_catalog.unnest(v_drift) n;

    if v_drift_n = 1 then
      v_satz := 'Bei ' || v_namen[1]
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.';
    else
      v_satz := 'Bei '
             || case v_drift_n
                  when 2 then v_namen[1] || ' und ' || v_namen[2]
                  else v_namen[1] || ', ' || v_namen[2] || ' und ' || v_namen[3]
                end
             || case
                  when v_drift_n <= 3 then ''
                  when v_drift_n = 4  then ' und einem weiteren Getränk'
                  else ' und ' || (v_drift_n - 3)::text || ' weiteren Getränken'
                end
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.';
    end if;

    raise exception '%', v_satz using errcode = 'SK061';
  end if;

  -- ZWEITE SCHLEIFE: buchen, was gemessen wurde. Nach dem Veto ist
  -- v_soll[i] = soll_erwartet; die Differenz rechnet trotzdem gegen den
  -- GEMESSENEN Wert, nicht gegen die Behauptung des Clients.
  for i in 1 .. pg_catalog.array_length(v_ids, 1) loop
    if v_ist[i] <> v_soll[i] then
      insert into public.bestand_bewegung
        (artikel_id, menge, typ, bestandskorrektur_id, nutzer_id)
      values (v_ids[i], v_ist[i] - v_soll[i], 'korrektur', p_vorgang_id, v_profil);
      v_gebucht := v_gebucht + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'vorgang_id',      p_vorgang_id,
    'gebucht',         v_gebucht,
    'bereits_gebucht', false);
end;
$$;

revoke all on function public.bestand_korrigieren(uuid, jsonb, text) from public, anon;
grant execute on function public.bestand_korrigieren(uuid, jsonb, text) to authenticated;

-- public.inventur_buchen: juengste Fassung 20260915115251_rpc_inventur_buchen.sql.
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
    raise exception 'Die Zählung umfasst zu viele Getränke. Bitte in mehreren Schritten zählen.'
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
    raise exception 'Ein Getränk steht zweimal in der Zählung. Bitte die Liste neu laden.'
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
      raise exception 'Die Zählung nennt ein Getränk, das unbekannt oder nicht mehr aktiv ist. Bitte die Liste neu laden.'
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
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.';
    else
      v_satz := 'Bei '
             || case v_drift_n
                  when 2 then v_namen[1] || ' und ' || v_namen[2]
                  else v_namen[1] || ', ' || v_namen[2] || ' und ' || v_namen[3]
                end
             || case
                  when v_drift_n <= 3 then ''
                  when v_drift_n = 4  then ' und einem weiteren Getränk'
                  else ' und ' || (v_drift_n - 3)::text || ' weiteren Getränken'
                end
             || ' hat sich der Bestand seit dem Zählen geändert. Bitte diese Getränke erneut zählen.';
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

revoke all on function public.inventur_buchen(uuid, jsonb, text) from public, anon;
grant execute on function public.inventur_buchen(uuid, jsonb, text) to authenticated;
