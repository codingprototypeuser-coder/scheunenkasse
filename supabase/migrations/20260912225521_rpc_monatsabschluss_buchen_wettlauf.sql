-- ---------------------------------------------------------------------------
-- monatsabschluss_buchen (F-64), Fix-Runde 1: der Fassung-1-Wettlauf, und eine
-- einzige geteilte Berechnung statt fuenf getrennter Aufrufe.
--
-- DIE ZWEITE DATEI DERSELBEN FUNKTION. 20260912223005 steht bereits in
-- supabase_migrations.schema_migrations; `create or replace function` traegt
-- den Rumpf deshalb wieder VOLLSTAENDIG, keine angehaengte Teilaenderung --
-- eine Datei mit nur dem geaenderten Stueck hinterliesse eine halb
-- nachgezogene Fassung.
--
-- DER WETTLAUF, DEN DIESE DATEI SCHLIESST. Zwei Sendungen DERSELBEN Kennung,
-- OHNE Begruendung (Fassung 1, die einzige, die keine braucht) treffen fast
-- gleichzeitig ein: Sendung A und Sendung B bestehen beide den schnellen
-- Nachschlag ganz zu Beginn (Schritt 3), weil noch keine der beiden
-- festgeschrieben hat. A gewinnt den Advisory-Lock, berechnet
-- v_naechste_version = 1, braucht keine Begruendung, schreibt und
-- committet. B, die auf denselben Lock gewartet hat, laeuft weiter, sobald A
-- freigibt -- und errechnet jetzt max(version) + 1 = 2, weil A's Zeile
-- inzwischen steht. Ohne einen zweiten Nachschlag verlangte B an dieser
-- Stelle eine Begruendung fuer eine "Fassung 2", die es aus Sicht des
-- Aufrufers gar nicht gibt: B hat dieselbe Kennung wie A gesendet und erwartet
-- laut Entscheidung 9 den bereits gespeicherten Bericht zurueck, nicht ein
-- SK102. Fassung >= 2 kennt dieses Problem nicht von selbst: Ihre Wiederholung
-- traegt dieselbe, bereits gueltige Begruendung erneut, besteht SK102 also
-- ohnehin, und der sichere Weg (on conflict + Nachschlag) liefert am Ende
-- exakt den Bericht der ersten Sendung zurueck -- der Fehler heilt sich
-- selbst. Nur Fassung 1 hat kein zweites Netz, weil sie die einzige ist, die
-- OHNE Begruendung durchlaeuft.
--
-- DER ZWEITE NACHSCHLAG STEHT DESHALB UNMITTELBAR NACH DEM LOCK, VOR DER
-- VERSIONSZAEHLUNG (Schritt 6a): Sobald B den Lock haelt, sieht ihr eigener
-- Schnappschuss (READ COMMITTED nimmt bei jeder neuen Anweisung einen
-- frischen) die inzwischen von A committete Zeile. Der ERSTE Nachschlag
-- (Schritt 3) bleibt unveraendert an seinem Platz -- er muss antworten
-- koennen, OHNE p_monat zu validieren, denn eine Wiederholung mit
-- kaputtem Monat soll trotzdem den gespeicherten Bericht bekommen und nicht
-- an SK101 scheitern.
--
-- EINE GETEILTE BERECHNUNG STATT FUENF AUFRUFEN. private.auswertung_artikel
-- ist stable, aber ohne WITH ... AS MATERIALIZED gibt es keine Zusage, dass
-- fuenf textidentische Aufrufe im selben jsonb_build_object nicht fuenfmal
-- ausgewertet werden -- nur eine Lesekonsistenz-Zusage (dieselbe Transaktion
-- sieht denselben Datenstand), keine Zusage ueber die Zahl der Ausfuehrungen.
-- Die CTE `z` erzwingt genau eine Auswertung; `rang` gruppiert daraus die
-- Rangliste. Keine Verhaltensaenderung: jeder gespeicherte Wert bleibt
-- identisch, bewiesen durch dieselben Zusicherungen in 232.
--
-- Fehlercodes unveraendert:
--   SK101  Der Monat ist ungueltig (fehlt oder falsches Format)
--   SK102  Die Begruendung der Neuerzeugung fehlt/ist zu kurz/zu lang
--   SK103  Wettlaufrest ausserhalb der Transaktion
--   SK104  Der Monat ist noch nicht vollstaendig vergangen
--   SK105  Der Vorgang hat keine Kennung
-- ---------------------------------------------------------------------------

create or replace function public.monatsabschluss_buchen(
  p_monatsabschluss_id uuid,
  p_monat              text,
  p_begruendung        text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle            public.rolle;
  v_profil           uuid;
  v_bericht          jsonb;
  v_von              timestamptz;
  v_bis              timestamptz;
  v_von_tag          date;
  v_bis_tag          date;
  v_naechste_version integer;
  v_begruendung      text;
  v_zeilen           integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Erzeugen eines Monatsabschlusses fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Pruefung: on conflict faengt NOT NULL nicht.
  if p_monatsabschluss_id is null then
    raise exception 'Der Vorgang hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK105';
  end if;

  -- 3. Der schnelle Idempotenzweg -- VOR jeder Datenpruefung (N-04). Muss
  --    antworten koennen, OHNE p_monat zu validieren.
  select bericht_daten into v_bericht
    from public.monatsabschluss where id = p_monatsabschluss_id;
  if v_bericht is not null then
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  -- 4. Form des Monats.
  if p_monat is null or p_monat !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Der Monat ist ungültig. Bitte einen Kalendermonat im Format JJJJ-MM wählen.'
      using errcode = 'SK101';
  end if;

  v_von     := ((p_monat || '-01')::date)::timestamp at time zone 'Europe/Berlin';
  v_bis     := (((p_monat || '-01')::date + interval '1 month'))::timestamp at time zone 'Europe/Berlin';
  v_von_tag := (p_monat || '-01')::date;
  v_bis_tag := ((p_monat || '-01')::date + interval '1 month')::date;

  -- 5. Der Monat muss vollstaendig vergangen sein.
  if v_von >= (pg_catalog.date_trunc('month', pg_catalog.now() at time zone 'Europe/Berlin')::timestamp
               at time zone 'Europe/Berlin')
  then
    raise exception 'Für diesen Monat lässt sich noch kein Abschluss erzeugen — er ist noch nicht vorbei.'
      using errcode = 'SK104';
  end if;

  -- 6. Serialisiert zwei gleichzeitige Aufrufe fuer denselben Monat, damit
  --    nicht beide max(version) + 1 = 1 errechnen.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('monatsabschluss:' || p_monat));

  -- 6a. DER ZWEITE NACHSCHLAG (Fix-Runde 1). Zwei Sendungen DERSELBEN Kennung
  --     ohne Begruendung koennen beide Schritt 3 bestehen, bevor eine von
  --     ihnen festgeschrieben hat; die zweite wartet dann auf DIESEN Lock.
  --     Gibt die erste frei, sieht der naechste Schnappschuss dieser
  --     Transaktion ihre bereits gespeicherte Zeile -- ohne diesen Nachschlag
  --     errechnete die wartende Sendung eine falsche Fassung 2 und verlangte
  --     eine Begruendung, die es fuer eine blosse Wiederholung nicht geben
  --     darf (Entscheidung 9).
  select bericht_daten into v_bericht
    from public.monatsabschluss where id = p_monatsabschluss_id;
  if v_bericht is not null then
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  select coalesce(max(version), 0) + 1 into v_naechste_version
    from public.monatsabschluss where monat = p_monat;

  -- 7. SK102: geprueft und spaeter gespeichert wird ausschliesslich der
  --    getrimmte Wert, wie kassenabschluss_korrigieren es fuer SK053 vormacht
  --    -- Pruefung und gespeicherter Wert koennen so nie auseinanderlaufen.
  v_begruendung := pg_catalog.btrim(coalesce(p_begruendung, ''));
  if v_naechste_version > 1 then
    if v_begruendung = '' or pg_catalog.length(v_begruendung) < 10 then
      raise exception 'Die Begründung der Neuerzeugung ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
        using errcode = 'SK102';
    end if;
    if pg_catalog.length(coalesce(p_begruendung, '')) > 1000 then
      raise exception 'Die Begründung der Neuerzeugung ist zu lang. Bitte auf tausend Zeichen kürzen.'
        using errcode = 'SK102';
    end if;
  end if;

  -- 8. Der Bericht, selbsttragend mit eingebetteten Namen (F-67): eine
  --    spaetere Druckansicht rendert ausschliesslich aus bericht_daten, nie
  --    aus einer Live-Berechnung. `z` MATERIALIZED erzwingt EINE einzige
  --    Auswertung von private.auswertung_artikel fuer alle daraus
  --    abgeleiteten Felder; `rang` gruppiert daraus die Rangliste.
  with z as materialized (
    select * from private.auswertung_artikel(v_von, v_bis)
  ), rang as (
    select z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse,
           sum(z.menge)::bigint as menge, sum(z.umsatz_cent)::bigint as umsatz_cent,
           sum(z.rohertrag_cent)::bigint as rohertrag_cent,
           bool_or(z.rohertrag_unvollstaendig) as rohertrag_unvollstaendig
      from z
     group by z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse
  )
  select pg_catalog.jsonb_build_object(
    'schema_version', 1,
    'monat', p_monat,
    'zeitraum_von', v_von,
    'zeitraum_bis', v_bis,
    'umsatz_gesamt_cent',
      (select coalesce(sum(z.umsatz_cent), 0) from z),
    'rohertrag_gesamt_cent',
      (select sum(z.rohertrag_cent) from z),
    'rohertrag_gesamt_unvollstaendig',
      (select coalesce(bool_or(z.rohertrag_unvollstaendig), false) from z),
    'umsatz_artikel',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', z.artikel_id, 'artikel_bezeichnung', z.artikel_bezeichnung,
           'artikel_groesse', z.artikel_groesse,
           'preisliste_id', z.preisliste_id, 'preisliste_bezeichnung', z.preisliste_bezeichnung,
           'preisliste_ist_standard', z.preisliste_ist_standard,
           'menge', z.menge, 'umsatz_cent', z.umsatz_cent, 'rohertrag_cent', z.rohertrag_cent,
           'rohertrag_unvollstaendig', z.rohertrag_unvollstaendig)), '[]'::jsonb)
         from z),
    'rangliste_artikel',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', rang.artikel_id, 'artikel_bezeichnung', rang.artikel_bezeichnung,
           'artikel_groesse', rang.artikel_groesse,
           'menge', rang.menge, 'umsatz_cent', rang.umsatz_cent, 'rohertrag_cent', rang.rohertrag_cent,
           'rohertrag_unvollstaendig', rang.rohertrag_unvollstaendig) order by rang.menge desc), '[]'::jsonb)
         from rang),
    'wareneingaenge',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'wareneingang_id', w.id, 'lieferant_bezeichnung', l.name,
           'lieferdatum', w.lieferdatum, 'summe_cent', w.summe_cent)), '[]'::jsonb)
         from public.wareneingang w
         join public.lieferant l on l.id = w.lieferant_id
        where w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag),
    'kassenabschluesse',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'kassenabschluss_id', s.id, 'zeitraum_von', s.zeitraum_von, 'zeitraum_bis', s.zeitraum_bis,
           'soll_cent', s.soll_korrigiert_cent, 'ist_cent', s.ist_korrigiert_cent,
           'differenz_cent', s.differenz_korrigiert_cent, 'uebergabe_cent', s.uebergabe_korrigiert_cent,
           'korrigiert', s.korrigiert, 'gegengezeichnet', s.gegenzeichner_id is not null)), '[]'::jsonb)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    'uebergabe_summe_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    'bestandsveraenderung',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'artikel_id', bb.artikel_id, 'artikel_bezeichnung', a.bezeichnung,
           'menge_veraendert', bb.menge_summe)), '[]'::jsonb)
         from (
           select artikel_id, sum(menge)::integer as menge_summe
             from public.bestand_bewegung
            where erstellt_am >= v_von and erstellt_am < v_bis
            group by artikel_id
         ) bb
         join public.artikel a on a.id = bb.artikel_id),
    'hinweise',
      (select coalesce(pg_catalog.jsonb_agg(satz), '[]'::jsonb) from (
         -- (a) symmetrisch: EINE Seite des Abschlusses liegt im Fenster, die
         -- andere nicht -- unabhaengig davon, ob er im Fenster beginnt oder
         -- erst darin endet.
         select 'Mindestens ein Kassenabschluss überschreitet die Monatsgrenze — sein Soll zählt vollständig zu dem Monat, in dem er begann; sein Bonumsatz teilt sich kalendarisch auf.' as satz
          where exists (select 1 from public.kassenabschluss k
                         where (k.zeitraum_von >= v_von and k.zeitraum_von < v_bis)
                            != (k.zeitraum_bis > v_von and k.zeitraum_bis <= v_bis))
         union all
         select 'Mindestens ein Wareneingang wurde in einem anderen Kalendermonat erfasst als sein Lieferdatum liegt.'
          where exists (select 1 from public.wareneingang w
                         where (w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag)
                            != (w.erstellt_am >= v_von and w.erstellt_am < v_bis))
         union all
         select 'Mindestens ein Storno dieses Zeitraums bezieht sich auf einen Verkauf aus einem anderen Kalendermonat.'
          where exists (select 1 from public.bon g
                         join public.bon o on o.id = g.storniert_bon_id
                        where (g.kassiert_am >= v_von and g.kassiert_am < v_bis)
                           != (o.kassiert_am >= v_von and o.kassiert_am < v_bis))
       ) hinweisliste)
  )
  into v_bericht;

  -- 9. Der sichere Weg. Ein Konflikt auf der id ist der Regelfall einer
  --    Wiederholung (do nothing, Nachschlag unten); ein Konflikt auf
  --    (monat, version) ist ein Schreiber am RPC vorbei und wird zu SK103.
  begin
    insert into public.monatsabschluss (id, monat, version, nutzer_id, bericht_daten, begruendung)
    values (p_monatsabschluss_id, p_monat, v_naechste_version, v_profil, v_bericht,
            case when v_naechste_version > 1 then v_begruendung end)
    on conflict (id) do nothing;

    get diagnostics v_zeilen = row_count;
  exception when unique_violation then
    raise exception 'Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen.'
      using errcode = 'SK103';
  end;

  if v_zeilen = 0 then
    select bericht_daten into v_bericht
      from public.monatsabschluss where id = p_monatsabschluss_id;
    if v_bericht is null then
      raise exception 'Diese Fassung wurde inzwischen von einem anderen Vorgang angelegt — bitte wiederholen.'
        using errcode = 'SK103';
    end if;
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', false);
end;
$$;

comment on function public.monatsabschluss_buchen(uuid, text, text) is
  'Erzeugt den Monatsbericht (F-64): Umsatz/Rohertrag/Rangliste aus einer '
  'einzigen materialisierten Auswertung von private.auswertung_artikel, '
  'Wareneingaenge nach lieferdatum, Kassenabschluesse aus '
  'v_kassenabschluss_stand (korrigierter Stand, F-54) nach zeitraum_von '
  'zugeordnet, Bestandsveraenderung nach erstellt_am. Idempotent ueber die '
  'Client-Kennung (N-04) mit ZWEI Nachschlaegen -- vor der Monatspruefung und '
  'nach dem Advisory-Lock (Fix-Runde 1: verhindert, dass eine wartende '
  'zweite Sendung derselben Fassung-1-Kennung faelschlich eine Begruendung '
  'fuer eine "Fassung 2" verlangt) --, dazu SK103 bei einer '
  '(monat, version)-Kollision am RPC vorbei. hinweise benennt drei moegliche '
  'Monatsgrenzen-Abweichungen, statt sie zu verschweigen.';

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;
