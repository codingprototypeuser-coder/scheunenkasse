-- ---------------------------------------------------------------------------
-- Monatsabrechnung mit Pfand, Leergut, Bezahlt und Bezahlt aus
-- (Spezifikation 3.80, F-64, F-72; dritter Teil des Plans zum Nutzerwunsch
-- vom 07.12.2026, vom Inhaber beauftragt: "Pfand am Getraenk + Berichte").
--
-- monatsabschluss_buchen -- Fassung 5
--
-- Juengste Fassung 20261201130100_pauschale.sql (Fassung 4). Rumpf wortgleich;
-- geaendert sind schema_version 5, der Schluessel wareneingaenge (jetzt aus
-- private.einkauf_zeilen, mit fuenf neuen Schluesseln und geordnet) und zwei
-- neue Schluessel: einkaeufe_summen und entnahmen_einkauf_cent. Signatur
-- unveraendert, daher create or replace; Kommentar, revoke und grant werden
-- wiederholt.
--
-- EINE REGEL, EIN ORT: Pfand, Leergut und Bezahlt rechnen die Helfer aus 3.79
-- (20261208100200_einkauf_betraege.sql), dieselben, die die Wochenuebersicht
-- liest. Die Monatsabrechnung bekommt dadurch fuer jeden Einkauf dieselben
-- Zahlen wie die Woche, in der er liegt.
--
-- Gespeicherte Berichte der Fassungen 1 bis 4 behalten ihre Form (F-64):
-- monatsabschluss ist unveraenderlich, und die Oberflaeche wie die
-- Versandfunktion lesen jede Fassung fuer sich (src/lib/monatsbericht.ts).
-- Weil sich die Form von bericht_daten aendert, wird die Edge Function
-- mail-versand VOR dem Merge in dev und prod neu deployt (CLAUDE.md,
-- Runbook "Mails aus der App", Schritt 2).
--
-- Waechter: supabase/tests/440_monatsbericht_pfand.sql, 232_*, 310_*, 400_*.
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
  v_wartend          integer;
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

  -- 6b. Die Pflichtbestaetigung (Spezifikation 3.22): Ein Monat, in dem noch
  --     eine pflichtige Abrechnung auf Bestaetigung wartet, wird nicht
  --     erzeugt. NACH beiden Idempotenz-Nachschlaegen, damit eine Wiederholung
  --     nach spaeter Ankunft einer wartenden Abrechnung weiter bereits_gebucht
  --     meldet; VOR SK102, damit eine Neuerzeugung zuerst den Grund erfaehrt,
  --     den keine Begruendung behebt. Gezaehlt wird mit derselben Zuordnung
  --     ueber zeitraum_von wie bericht_daten.kassenabschluesse, in demselben
  --     privaten Zaehler, den abrechnungen_wartend_im_monat fragt.
  v_wartend := private.wartende_abrechnungen(p_monat);
  if v_wartend = 1 then
    raise exception 'In diesem Monat wartet noch 1 Abrechnung auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.'
      using errcode = 'SK130';
  end if;
  if v_wartend > 1 then
    raise exception 'In diesem Monat warten noch % Abrechnungen auf Bestätigung. Ein anderer Verwalter oder Admin bestätigt sie unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.', v_wartend
      using errcode = 'SK130';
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
    'schema_version', 5,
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
    -- Fassung 5 (Spezifikation 3.80): die Einkaeufe aus private.einkauf_zeilen
    -- (20261208100200_einkauf_betraege.sql), derselben Rechnung wie die
    -- Wochenuebersicht, mit Pfand, Leergut, Bezahlt und Bezahlt aus. Die
    -- Schluessel bis Fassung 4 (wareneingang_id, lieferant_bezeichnung,
    -- lieferdatum, summe_cent = Warenwert) bleiben. Neu ist die Ordnung nach
    -- Liefertag; bis Fassung 4 stand die Liste ungeordnet. einkauf_zeilen nimmt
    -- beide Tage einschliesslich, daher v_bis_tag - 1.
    'wareneingaenge',
      -- Alias ek, nicht z: z ist oben die materialisierte Bonauswertung; ein
      -- zweites z verdeckte sie in dieser Unterabfrage still.
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'wareneingang_id', ek.wareneingang_id, 'lieferant_bezeichnung', ek.lieferant,
           'lieferdatum', ek.lieferdatum, 'summe_cent', ek.ware_cent,
           'pfand_cent', ek.pfand_cent, 'pfand_unvollstaendig', ek.pfand_unvollstaendig,
           'leergut_cent', ek.leergut_cent, 'bezahlt_cent', ek.bezahlt_cent,
           'bezahlt_aus', ek.bezahlt_aus)
           order by ek.lieferdatum, ek.erstellt_am, ek.wareneingang_id), '[]'::jsonb)
         from private.einkauf_zeilen(v_von_tag, v_bis_tag - 1) ek),
    -- Fassung 5: die Summen derselben Einkaeufe, genau private.einkauf_summen
    -- (eine Summe mit einer Luecke ist null, die Zaehler sagen, wo etwas fehlt).
    'einkaeufe_summen',
      private.einkauf_summen(v_von_tag, v_bis_tag - 1),
    -- Fassung 5: die gebuchten Entnahmen mit Zweck "Einkauf" im Monat. Der
    -- Bericht hatte bis hier keine Entnahmen nach Zweck. Der Filter ist der von
    -- geld.entnahme_je_zweck.einkauf in public.wochenuebersicht
    -- (Kassen-Entnahme ohne Uebergabezeitpunkt, nach gebucht_am im Fenster);
    -- 440_monatsbericht_pfand.sql haelt Monat und Woche fuer denselben
    -- Zeitraum gleich. Einen Bestand des Tresors fuehrt der Bericht weiter
    -- nicht: Was aus dem Tresor bezahlt wurde, steht nur in einkaeufe_summen.
    'entnahmen_einkauf_cent',
      (select coalesce(sum(g.betrag_cent), 0)
         from public.bargeld_bewegung g
        where g.typ = 'entnahme'
          and g.uebergeben_am is null
          and g.zweck = 'einkauf'
          and g.gebucht_am >= v_von and g.gebucht_am < v_bis),
    'kassenabschluesse',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'kassenabschluss_id', s.id, 'zeitraum_von', s.zeitraum_von, 'zeitraum_bis', s.zeitraum_bis,
           'soll_cent', s.soll_korrigiert_cent, 'ist_cent', s.ist_korrigiert_cent,
           'differenz_cent', s.differenz_korrigiert_cent, 'uebergabe_cent', s.uebergabe_korrigiert_cent,
           'korrigiert', s.korrigiert,
           'gegengezeichnet', (s.gegenzeichner_id is not null or s.bestaetigt_von is not null),
           'anlass_art', s.anlass_art, 'anlass_notiz', s.anlass_notiz)), '[]'::jsonb)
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
    -- Fassung 4 (Spezifikation 3.52): die Pauschalen fuer Feiern, nach
    -- gebucht_am im Monat der Zahlung. Nicht im Umsatz (der kommt aus den
    -- Bons) und nicht in uebergabe_* (die filtern auf uebergeben_am, das bei
    -- der Pauschale null ist). feier_am ist nur Angabe und ordnet nichts zu.
    'pauschale_summe_cent',
      (select coalesce(sum(g.betrag_cent), 0)
         from public.bargeld_bewegung g
        where g.typ = 'pauschale'
          and g.gebucht_am >= v_von and g.gebucht_am < v_bis),
    'pauschalen',
      (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'bargeld_bewegung_id', g.id, 'gebucht_am', g.gebucht_am,
           'feier_am', g.feier_am, 'betrag_cent', g.betrag_cent,
           'person', n.anzeigename, 'kommentar', g.kommentar) order by g.gebucht_am), '[]'::jsonb)
         from public.bargeld_bewegung g
         join public.nutzer_profil n on n.id = g.nutzer_id
        where g.typ = 'pauschale'
          and g.gebucht_am >= v_von and g.gebucht_am < v_bis),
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
         select 'Mindestens ein Einkauf wurde in einem anderen Kalendermonat erfasst, als sein Einkaufsdatum liegt.'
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

comment on function public.monatsabschluss_buchen(uuid, text, text) is
  'Erzeugt den Monatsbericht (F-64): Umsatz/Rohertrag/Rangliste aus einer '
  'einzigen materialisierten Auswertung von private.auswertung_artikel, '
  'Wareneingaenge nach lieferdatum, Kassenabschluesse aus '
  'v_kassenabschluss_stand (korrigierter Stand, F-54) nach zeitraum_von '
  'zugeordnet, Bestandsveraenderung nach erstellt_am. Idempotent ueber die '
  'Client-Kennung (N-04) mit ZWEI Nachschlaegen -- vor der Monatspruefung und '
  'nach dem Advisory-Lock --, dazu SK103 bei einer (monat, version)-Kollision '
  'am RPC vorbei, SK130 bei einer wartenden pflichtigen Abrechnung. hinweise '
  'benennt fuenf moegliche Abweichungen, statt sie zu verschweigen. '
  'schema_version 2: Die Summe der Tresoruebergaben zerfaellt in '
  'uebergabe_abschluss_cent und uebergabe_zwischen_cent, kalendarisch nach '
  'uebergeben_am zugeordnet (F-57). schema_version 3: anlass_art und '
  'anlass_notiz je Abrechnung (3.10). schema_version 4: pauschale_summe_cent '
  'und pauschalen, die Pauschalen fuer Feiern nach gebucht_am, nicht im Umsatz '
  'und nicht in uebergabe_* (3.52). schema_version 5: wareneingaenge aus '
  'private.einkauf_zeilen mit pfand_cent, pfand_unvollstaendig, leergut_cent, '
  'bezahlt_cent und bezahlt_aus, nach Liefertag geordnet; einkaeufe_summen '
  '(private.einkauf_summen) und entnahmen_einkauf_cent (3.80).';

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;
