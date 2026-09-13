-- ---------------------------------------------------------------------------
-- monatsabschluss_buchen (F-64), Fassung 3 des Rumpfs: die Hinweissaetze und
-- die SK102-Obergrenze.
--
-- DIE DRITTE DATEI DERSELBEN FUNKTION. 20260912223005 (Fassung 1) und
-- 20260912225521 (Fassung 2) stehen bereits in
-- supabase_migrations.schema_migrations und sind damit eingefroren -- eine
-- Aenderung an ihnen erreichte dev und prod nie. `create or replace function`
-- traegt den Rumpf deshalb erneut VOLLSTAENDIG und woertlich aus Fassung 2,
-- mit genau drei Aenderungen darin; eine Datei mit nur dem geaenderten Stueck
-- hinterliesse eine halb nachgezogene Fassung.
--
-- (1) HINWEIS (c) WAR NUR IN EINER RICHTUNG WAHR. Die Erkennung ist seit
-- Fassung 1 bewusst symmetrisch (Design, Schritt 14c, "oder umgekehrt"): Das
-- Entweder-oder feuert sowohl fuer einen Gegenbon im Berichtsmonat, dessen
-- Original davor liegt, als auch fuer einen Verkauf IM Berichtsmonat, der
-- erst im Folgemonat storniert wurde. Der gespeicherte Satz sprach aber nur
-- vom "Storno dieses Zeitraums ... aus einem anderen Kalendermonat" -- in der
-- zweiten Richtung sind BEIDE Halbsaetze falsch: Es gibt keinen Storno in
-- diesem Monat, und der Verkauf stammt gerade nicht aus einem anderen. Der
-- Fall ist der Regelfall, nicht der Kunstfall: bon_stornieren erlaubt sieben
-- Tage Abstand, ein Verkauf am 30.08. mit Storno am 02.09. trifft ihn. Weil
-- bericht_daten unveraenderlich ist (SK090) und F-67 ausschliesslich daraus
-- druckt, bliebe der falsche Satz fuer immer stehen. Der neue Satz nennt
-- beide Seiten, ohne eine Richtung zu behaupten.
--
-- (2) HINWEIS (a) UEBERSAH DEN UMSCHLIESSENDEN ABSCHLUSS. Das Entweder-oder
-- ueber die beiden Grenzen ergibt `false != false` fuer einen
-- Kassenabschluss, der VOR dem Monat beginnt und NACH ihm endet -- eine
-- Periode zwischen zwei Abschluessen, die einen ganzen Kalendermonat
-- ueberspannt (letzter Abschluss 15.05., naechster 20.07. -> der Juni hat
-- keine Abschlusszeile und keine Uebergabe, aber Bonumsatz). Genau die
-- Differenz, die Aenderung 1.6 "mit einem Satz benannt" verspricht, blieb
-- dort stumm. Die Bedingung prueft jetzt "ueberlappt das Fenster, liegt aber
-- nicht ganz darin" und deckt damit alle drei Lagen ab: nur der Anfang
-- draussen, nur das Ende draussen, beide draussen. Der Satz selbst war schon
-- richtungsneutral und bleibt woertlich stehen. Fuer (b) und (c) bleibt das
-- Entweder-oder exakt -- dort werden Zeitpunkte verglichen, keine Intervalle.
--
-- (3) SK102 MASS DIE OBERGRENZE AM UNGETRIMMTEN WERT. Die Untergrenze prueft
-- v_begruendung, die Obergrenze prueft p_begruendung, gespeichert wird
-- v_begruendung -- entgegen dem eigenen Kommentar daneben und entgegen dem
-- Vorbild kassenabschluss_korrigieren (SK053), das beide Grenzen am
-- getrimmten Wert misst. Wirkung: tausend Zeichen plus ein abschliessender
-- Zeilenumbruch galten als zu lang, obwohl der gespeicherte Wert gueltig
-- waere.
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
  --    Fassung 3: Auch die OBERGRENZE misst jetzt v_begruendung; in Fassung 1
  --    und 2 stand dort p_begruendung, und der Kommentar war fuer die eine
  --    Haelfte unwahr.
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
         -- (a) Fassung 3: UEBERLAPPT DAS FENSTER, LIEGT ABER NICHT GANZ
         -- DARIN. Das fruehere Entweder-oder ueber die beiden Grenzen
         -- uebersah den Abschluss, der VOR dem Monat beginnt und NACH ihm
         -- endet -- dort sind beide Grenzen draussen, und `false != false`
         -- schwieg. Die drei Lagen, die jetzt alle feuern: nur der Anfang
         -- draussen, nur das Ende draussen, beide draussen. Ein Abschluss
         -- ohne jede Ueberlappung (irgendein anderer Monat) bleibt stumm.
         select 'Mindestens ein Kassenabschluss überschreitet die Monatsgrenze — sein Soll zählt vollständig zu dem Monat, in dem er begann; sein Bonumsatz teilt sich kalendarisch auf.' as satz
          where exists (select 1 from public.kassenabschluss k
                         where k.zeitraum_von < v_bis and k.zeitraum_bis > v_von
                           and not (k.zeitraum_von >= v_von and k.zeitraum_bis <= v_bis))
         union all
         -- (b) Zeitpunkt gegen Zeitpunkt: hier bleibt das Entweder-oder exakt.
         select 'Mindestens ein Wareneingang wurde in einem anderen Kalendermonat erfasst als sein Lieferdatum liegt.'
          where exists (select 1 from public.wareneingang w
                         where (w.lieferdatum >= v_von_tag and w.lieferdatum < v_bis_tag)
                            != (w.erstellt_am >= v_von and w.erstellt_am < v_bis))
         union all
         -- (c) Fassung 3: RICHTUNGSNEUTRAL. Die Erkennung feuert seit jeher
         -- in BEIDEN Richtungen (Gegenbon im Monat, Original davor -- und
         -- Verkauf im Monat, Gegenbon danach); der Satz beschrieb nur die
         -- erste. Er benennt jetzt das Paar, nicht die Reihenfolge.
         select 'Mindestens ein Storno und der Verkauf, den er zurücknimmt, liegen in verschiedenen Kalendermonaten — der Umsatz dieses Monats enthält nur die eine Seite des Vorgangs.'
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
  'Monatsgrenzen-Abweichungen, statt sie zu verschweigen. Fassung 3 des '
  'Rumpfs: Hinweis (a) erkennt jetzt jeden Abschluss, der das Fenster '
  'ueberlappt ohne ganz darin zu liegen (auch den umschliessenden), Hinweis '
  '(c) ist richtungsneutral formuliert, und die SK102-Obergrenze misst wie '
  'die Untergrenze den getrimmten Wert.';

revoke all on function public.monatsabschluss_buchen(uuid, text, text) from public, anon;
grant execute on function public.monatsabschluss_buchen(uuid, text, text) to authenticated;
