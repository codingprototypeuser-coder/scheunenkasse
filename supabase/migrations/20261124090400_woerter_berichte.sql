-- ---------------------------------------------------------------------------
-- Einfache Woerter: Umsaetze, Monatsabrechnung, Ruecknahme und der
-- Unveraenderlichkeitstrigger.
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
-- monatsabschluss_buchen: Auch die hinweise, die in bericht_daten landen,
-- sprechen neu. Bereits gespeicherte Berichte behalten ihre alten Saetze
-- (F-64, Unveraenderlichkeit); in dev trugen die beiden gespeicherten
-- Berichte (2026-08 v1 und v2) am 23.11.2026 leere hinweise. schema_version
-- bleibt: Form und Schluessel des Berichts aendern sich nicht.
-- ---------------------------------------------------------------------------

-- public.auswertung_artikel_je_artikel: juengste Fassung 20260912212243_auswertung_artikel.sql.
create or replace function public.auswertung_artikel_je_artikel(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Umsätze fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse,
           sum(z.menge)::bigint,
           sum(z.umsatz_cent)::bigint,
           sum(z.rohertrag_cent)::bigint,
           bool_or(z.rohertrag_unvollstaendig)
      from private.auswertung_artikel(p_von, p_bis) z
     group by z.artikel_id, z.artikel_bezeichnung, z.artikel_groesse;
end;
$$;

revoke all on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_artikel(timestamptz, timestamptz)
  to authenticated;

-- public.auswertung_artikel_je_preisliste: juengste Fassung 20260912214516_auswertung_artikel_je_preisliste_spaltenliste.sql.
create or replace function public.auswertung_artikel_je_preisliste(p_von timestamptz, p_bis timestamptz)
returns table (
  artikel_id               uuid,
  artikel_bezeichnung      text,
  artikel_groesse          text,
  preisliste_id            uuid,
  preisliste_bezeichnung   text,
  preisliste_ist_standard  boolean,
  menge                    bigint,
  umsatz_cent              bigint,
  rohertrag_cent           bigint,
  rohertrag_unvollstaendig boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Umsätze fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select z.artikel_id,
           z.artikel_bezeichnung,
           z.artikel_groesse,
           z.preisliste_id,
           z.preisliste_bezeichnung,
           z.preisliste_ist_standard,
           z.menge,
           z.umsatz_cent,
           z.rohertrag_cent,
           z.rohertrag_unvollstaendig
      from private.auswertung_artikel(p_von, p_bis) z;
end;
$$;

revoke all on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.auswertung_artikel_je_preisliste(timestamptz, timestamptz)
  to authenticated;

-- public.auswertung_gegenzeichnung: juengste Fassung 20260912220222_auswertung_gegenzeichnung_verspaetung.sql.
create or replace function public.auswertung_gegenzeichnung(p_von timestamptz, p_bis timestamptz)
returns table (anzahl_gesamt bigint, anzahl_gegengezeichnet bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Umsätze fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select count(*)::bigint,
           count(*) filter (where k.gegenzeichner_id is not null)::bigint
      from public.kassenabschluss k
     where k.zeitraum_von >= p_von and k.zeitraum_von < p_bis;
end;
$$;

revoke all on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_gegenzeichnung(timestamptz, timestamptz) to authenticated;

-- public.auswertung_verspaetete_bons: juengste Fassung 20260912220222_auswertung_gegenzeichnung_verspaetung.sql.
create or replace function public.auswertung_verspaetete_bons(p_von timestamptz, p_bis timestamptz)
returns table (
  bon_id        uuid,
  nummer        bigint,
  jahr          integer,
  kassiert_am   timestamptz,
  empfangen_am  timestamptz,
  verzug        interval,
  nachtraeglich boolean,
  nutzer_id     uuid,
  anzeigename   text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen der Umsätze fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_von is null or p_bis is null or p_von >= p_bis then
    raise exception 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.'
      using errcode = 'SK100';
  end if;

  return query
    select b.id, b.nummer, b.jahr, b.kassiert_am, b.empfangen_am,
           b.empfangen_am - b.kassiert_am,
           b.nachtraeglich,
           b.nutzer_id,
           np.anzeigename
      from public.bon b
      join public.nutzer_profil np on np.id = b.nutzer_id
     where b.kassiert_am >= p_von and b.kassiert_am < p_bis
       and b.empfangen_am - b.kassiert_am > interval '30 minutes'
     order by b.kassiert_am;
end;
$$;

revoke all on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) from public, anon;
grant execute on function public.auswertung_verspaetete_bons(timestamptz, timestamptz) to authenticated;

-- public.monatsabschluss_buchen: juengste Fassung 20260921090100_rpc_monatsabschluss_tresoruebergabe.sql.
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
    raise exception 'Für das Erzeugen einer Monatsabrechnung fehlt Ihnen die Berechtigung.'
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
    raise exception 'Für diesen Monat lässt sich noch keine Monatsabrechnung erzeugen. Er ist noch nicht vorbei.'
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
    if pg_catalog.length(v_begruendung) > 1000 then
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
    'schema_version', 2,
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
    -- Die bisherige Summe, unveraendert gerechnet und jetzt benannt.
    'uebergabe_abschluss_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis),
    -- Die Zwischenuebergaben, kalendarisch nach uebergeben_am.
    'uebergabe_zwischen_cent',
      (select coalesce(sum(g.betrag_cent), 0)
         from public.bargeld_bewegung g
        where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
    -- Und beides zusammen. Der Schluessel behaelt Namen und Bedeutung:
    -- alles, was in diesem Monat in den Tresor ging (F-64).
    'uebergabe_summe_cent',
      (select coalesce(sum(s.uebergabe_korrigiert_cent), 0)
         from public.v_kassenabschluss_stand s
        where s.zeitraum_von >= v_von and s.zeitraum_von < v_bis)
      + (select coalesce(sum(g.betrag_cent), 0)
           from public.bargeld_bewegung g
          where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
    'zwischenuebergaben',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'bargeld_bewegung_id', g.id, 'uebergeben_am', g.uebergeben_am,
           'gebucht_am', g.gebucht_am, 'betrag_cent', g.betrag_cent,
           'person', n.anzeigename, 'kommentar', g.kommentar,
           'nachtraeglich', g.nachtraeglich) order by g.uebergeben_am), '[]'::jsonb)
         from public.bargeld_bewegung g
         join public.nutzer_profil n on n.id = g.nutzer_id
        where g.uebergeben_am >= v_von and g.uebergeben_am < v_bis),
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
         -- (a) Fassung 3: UEBERLAPPT DAS FENSTER, LIEGT ABER NICHT GANZ
         -- DARIN. Das fruehere Entweder-oder ueber die beiden Grenzen
         -- uebersah den Abschluss, der VOR dem Monat beginnt und NACH ihm
         -- endet -- dort sind beide Grenzen draussen, und `false != false`
         -- schwieg. Die drei Lagen, die jetzt alle feuern: nur der Anfang
         -- draussen, nur das Ende draussen, beide draussen. Ein Abschluss
         -- ohne jede Ueberlappung (irgendein anderer Monat) bleibt stumm.
         select 'Mindestens eine Abrechnung überschreitet die Monatsgrenze. Ihr erwarteter Betrag zählt vollständig zu dem Monat, in dem sie begann; ihr Bonumsatz teilt sich kalendarisch auf.' as satz
          where exists (select 1 from public.kassenabschluss k
                         where k.zeitraum_von < v_bis and k.zeitraum_bis > v_von
                           and not (k.zeitraum_von >= v_von and k.zeitraum_bis <= v_bis))
         union all
         -- (b) Zeitpunkt gegen Zeitpunkt: hier bleibt das Entweder-oder exakt.
         select 'Mindestens eine Lieferung wurde in einem anderen Kalendermonat erfasst, als ihr Lieferdatum liegt.'
          where exists (select 1 from public.wareneingang w
                         where (w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag)
                            != (w.erstellt_am >= v_von and w.erstellt_am < v_bis))
         union all
         -- (c) Fassung 3: RICHTUNGSNEUTRAL. Die Erkennung feuert seit jeher
         -- in BEIDEN Richtungen (Gegenbon im Monat, Original davor -- und
         -- Verkauf im Monat, Gegenbon danach); der Satz beschrieb nur die
         -- erste. Er benennt jetzt das Paar, nicht die Reihenfolge.
         select 'Mindestens eine Rücknahme und der Verkauf, den sie zurücknimmt, liegen in verschiedenen Kalendermonaten. Der Umsatz dieses Monats enthält nur die eine Seite des Vorgangs.'
          where exists (select 1 from public.bon g
                         join public.bon o on o.id = g.storniert_bon_id
                        where (g.kassiert_am >= v_von and g.kassiert_am < v_bis)
                           != (o.kassiert_am >= v_von and o.kassiert_am < v_bis))
         union all
         -- (d) Fassung 4: Zeitpunkt gegen Zeitpunkt wie (b). Die Uebergabe
         -- zaehlt in den Monat, in dem sie GESCHAH; wurde sie in einem anderen
         -- eingetragen, sieht die Liste der gebuchten Vorgaenge jenes Monats
         -- sie und dieser Bericht nicht -- oder umgekehrt.
         select 'Mindestens einmal wurde Geld, das zwischendurch in den Tresor ging, in einem anderen Kalendermonat gebucht, als es geschah.'
          where exists (select 1 from public.bargeld_bewegung g
                         where g.uebergeben_am is not null
                           and (g.uebergeben_am >= v_von and g.uebergeben_am < v_bis)
                            != (g.gebucht_am >= v_von and g.gebucht_am < v_bis))
         union all
         -- (e) Fassung 4: Ein Nachtrag ERKLAERT, er verrechnet nicht. Sein
         -- Betrag steht in uebergabe_zwischen_cent, aber in keinem soll_cent
         -- eines Abschlusses dieses Monats -- der war beim Zaehlen schon
         -- geschrieben und ist unveraenderlich (F-19, F-53).
         select 'Mindestens einmal wurde Geld, das zwischendurch in den Tresor ging, nachgetragen; es zählt in keine Abrechnung dieses Monats.'
          where exists (select 1 from public.bargeld_bewegung g
                         where g.nachtraeglich
                           and g.uebergeben_am >= v_von and g.uebergeben_am < v_bis)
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
    raise exception 'Dieser Stand wurde inzwischen von einem anderen Vorgang angelegt. Bitte wiederholen.'
      using errcode = 'SK103';
  end;

  if v_zeilen = 0 then
    select bericht_daten into v_bericht
      from public.monatsabschluss where id = p_monatsabschluss_id;
    if v_bericht is null then
      raise exception 'Dieser Stand wurde inzwischen von einem anderen Vorgang angelegt. Bitte wiederholen.'
        using errcode = 'SK103';
    end if;
    return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', true);
  end if;

  return v_bericht || pg_catalog.jsonb_build_object('bereits_gebucht', false);
end;
$$;

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;

-- public.bon_stornieren: juengste Fassung 20260908010000_rpc_bon_stornieren.sql.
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
    raise exception 'Für das Zurücknehmen von Bons fehlt Ihnen die Berechtigung.'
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
    raise exception 'Die Rücknahme ist unvollständig. Bitte den Vorgang wiederholen.'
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
      raise exception 'Die Kennung dieser Rücknahme gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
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
    raise exception 'Der Zeitpunkt der Rücknahme fehlt. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am > pg_catalog.now() + interval '5 minutes' then
    raise exception 'Die Uhr dieses Geräts geht vor. Bitte die Uhrzeit prüfen; die Rücknahme wurde nicht gebucht.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am < pg_catalog.now() - interval '7 days' then
    raise exception 'Der Zeitpunkt der Rücknahme liegt mehr als sieben Tage zurück. Bitte die Uhrzeit des Geräts prüfen.'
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
    raise exception 'Dieser Bon lässt sich nicht zurücknehmen. Bitte die Liste neu laden.'
      using errcode = 'SK019';
  end if;

  -- -------------------------------------------------------------------------
  -- 6. Ein Gegenbon ist kein Ziel. Die Spiegelung eines negativen Bons ergaebe
  --    eine positive Summe an einer Zeile mit storniert_bon_id, und das
  --    verbietet bon_storno_richtung ohnehin — nur eben mit einem 23514 statt
  --    mit einem deutschen Satz.
  -- -------------------------------------------------------------------------
  if v_original.storniert_bon_id is not null then
    raise exception 'Ein Rücknahme-Bon lässt sich nicht zurücknehmen. Bitte die Liste neu laden.'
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

    raise exception 'Dieser Bon wurde bereits zurückgenommen. Bitte die Liste neu laden.'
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
      raise exception 'Die Rücknahme konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK017';
    end if;

    -- Dieselbe Pruefung wie in Schritt 3, und sie steht hier nicht doppelt aus
    -- Versehen: Zwischen Schritt 3 und hier kann eine fremde Transaktion diese
    -- Kennung festgeschrieben haben.
    if v_gegenbon.storniert_bon_id is distinct from p_bon_id then
      raise exception 'Die Kennung dieser Rücknahme gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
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

revoke all on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  from public, anon;
grant execute on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  to authenticated;

-- private.verweigere_aenderung: juengste Fassung 20260904030000_artikel_loeschbar.sql.
create or replace function private.verweigere_aenderung()
returns trigger
language plpgsql
-- SECURITY DEFINER seit Etappe 4, vorher security invoker: Die Ausnahme unten
-- liest vier Tabellen, und sie muss die WAHRE Antwort bekommen. Liefe sie mit
-- den Rechten des Aufrufers, filterte dessen RLS die Zeilen weg, und ein
-- gebuchter Artikel saehe fuer einen Benutzer unberuehrt aus. Eine Ausnahme,
-- die an den Daten haengt, ist nur so gut wie ihr Blick auf die Daten.
security definer
set search_path = ''
as $$
begin
  -- ZUERST der TRUNCATE-Zweig, und in einer eigenen Anweisung: Bei einem
  -- Trigger auf Anweisungsebene gibt es weder old noch new, und jeder Zugriff
  -- darauf braeche ab. Die Reihenfolge ist also nicht Geschmack.
  if tg_op = 'TRUNCATE' then
    raise exception 'Die Tabelle % enthält Buchungen und kann nicht geleert werden.', tg_table_name
      using errcode = 'SK090';
  end if;

  -- Ausnahme 1 von zwei: die nachtraegliche Gegenzeichnung eines
  -- Kassenabschlusses (F-52).
  --
  -- Die Weisse Liste ist ein jsonb-DIFFERENZVERGLEICH und keine aufgezaehlte
  -- Spaltenliste. Der Unterschied ist der Zweck: Eine Aufzaehlung prueft, was
  -- sie kennt — eine spaeter hinzugefuegte Spalte fiele still durchs Raster und
  -- waere ab dann aenderbar. Der Differenzvergleich schuetzt jede kuenftige
  -- Spalte automatisch mit, weil er verlangt, dass ALLES UEBRIGE gleich bleibt.
  --
  -- Nur von NULL aus, und nur beide Spalten zusammen: Ein zweites Gegenzeichnen
  -- waere eine Umschreibung der Geschichte, ein Zuruecknehmen erst recht, und
  -- ein Zeitpunkt ohne Unterzeichner ist eine halbe Aussage.
  -- GESCHACHTELT und nicht als eine and-Kette: plpgsql loest die Feldzugriffe
  -- eines Ausdrucks vollstaendig auf, bevor es ihn auswertet. Stuende
  -- old.gegenzeichner_id in derselben Bedingung wie die Tabellenpruefung,
  -- braeche jeder Trigger auf jeder ANDEREN Tabelle mit 42703 ab — die Zeile
  -- gaebe es dort nicht. Die innere Bedingung wird nur fuer kassenabschluss
  -- ueberhaupt vorbereitet.
  if tg_op = 'UPDATE' and tg_table_name = 'kassenabschluss' then
    if old.gegenzeichner_id is null
       and new.gegenzeichner_id is not null
       and new.gegengezeichnet_am is not null
       and to_jsonb(new) - 'gegenzeichner_id' - 'gegengezeichnet_am'
         = to_jsonb(old) - 'gegenzeichner_id' - 'gegengezeichnet_am'
    then
      return new;
    end if;
  end if;

  -- Ausnahme 2, neu in Etappe 4: Ein Preisstand darf mit einem nie gebuchten
  -- Artikel verschwinden (F-34). Die Begruendung steht im Kopf dieser
  -- Migration; hier nur das Entscheidende: Die Bedingung fragt die DATEN, nicht
  -- den Aufrufer, und sie fragt ALLE VIER Tabellen, in denen ein Artikel Teil
  -- einer Buchung sein kann.
  --
  -- Ebenfalls geschachtelt, aus demselben Grund wie oben: old.artikel_id gibt
  -- es nur auf preisliste_position. Stuende der Zugriff in derselben Bedingung
  -- wie die Tabellenpruefung, braeche jedes delete auf jeder anderen
  -- Buchungstabelle mit 42703 ab.
  if tg_op = 'DELETE' and tg_table_name = 'preisliste_position' then
    if not exists (select 1 from public.bon_position bp
                    where bp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.bestand_bewegung bb
                        where bb.artikel_id = old.artikel_id)
       and not exists (select 1 from public.wareneingang_position wp
                        where wp.artikel_id = old.artikel_id)
       and not exists (select 1 from public.inventur_position ip
                        where ip.artikel_id = old.artikel_id)
    then
      return old;
    end if;
  end if;

  if tg_op = 'UPDATE' then
    raise exception 'Diese Buchung ist abgeschlossen und kann nicht mehr geändert werden. Korrekturen entstehen als neuer Eintrag daneben.'
      using errcode = 'SK090';
  end if;

  raise exception 'Diese Buchung ist abgeschlossen und kann nicht gelöscht werden. Eine Rücknahme erzeugt einen Rücknahme-Bon; nichts verschwindet.'
    using errcode = 'SK090';
end;
$$;

revoke all on function private.verweigere_aenderung() from public, anon, authenticated;
