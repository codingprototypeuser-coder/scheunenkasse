-- ---------------------------------------------------------------------------
-- Inventuren vergleichen (Entwurf docs/superpowers/specs/
-- 2026-11-29-inventur-vergleich-design.md, Teil 1: Mengen, Spanne, Guard).
--
-- public.inventur_vergleich(p_bis, p_von, p_spanne) vergleicht eine fruehere
-- Inventur A ("von", Zeitpunkt tA) mit einer spaeteren Inventur B ("bis",
-- tB) je Getraenk. Sie liest nur und rechnet jedes Mal frisch; die Bausteine
-- (Bewegungen, Positionen) sind ohnehin unveraenderlich.
--
-- DIE ZEITACHSE IST bestand_bewegung.erstellt_am. Nur auf ihr geht die
-- Bilanz exakt auf, weil inventur_buchen die Inventurbewegung von A genau
-- bei tA stempelt (20261124090200_woerter_lager.sql, v_jetzt fuer
-- gezaehlt_am und erstellt_am).
--
-- DAS FENSTER IST OFFEN AN BEIDEN ENDEN: tA < erstellt_am < tB.
--   - Die Inventurbewegung von A liegt genau bei tA. Sie steckt schon in
--     ist(A) = Anfang und darf nicht ein zweites Mal zaehlen.
--   - Die Inventurbewegung von B liegt genau bei tB. Sie ist "fehlt bei B"
--     (ist(B) - soll_menge(B)) und keine Zwischeninventur.
--
-- DIE RECHNUNG je Getraenk:
--   anfang             ist_menge aus A; nicht in A gezaehlt: Summe aller
--                      Bewegungen mit erstellt_am <= tA (gezaehlt_a = false)
--   eingekauft         Summe wareneingang im Fenster
--   verkauft           -(verkauf + storno) im Fenster, positiv
--   bruch              -schwund im Fenster, positiv
--   nachgezaehlt       Summe korrektur im Fenster, mit Vorzeichen
--   zwischeninventuren Summe inventur im Fenster, mit Vorzeichen
--   soll_b             soll_menge(B); nicht in B gezaehlt: anfang + Bewegungen
--   ist_b              ist_menge(B) oder null
--   fehlt_b            ist_b - soll_menge(B), also dieselbe Zahl wie im
--                      Inventurbericht von B
--   zeitversatz        soll_menge(B) - (anfang + Bewegungen im Fenster)
--   ungeklaert         nachgezaehlt + zwischeninventuren + fehlt_b
--   verbrauch          anfang + eingekauft - ist_b
-- Ist B fuer ein Getraenk nicht gezaehlt, sind ist_b, fehlt_b, zeitversatz,
-- ungeklaert und verbrauch null, nie 0 (F-65: Unbekanntes wird nie als 0
-- gerechnet). Die Bilanz lautet damit immer
--   anfang + Bewegungen + zeitversatz = soll_menge(B).
--
-- WARUM ES DEN ZEITVERSATZ GIBT: verkauf, wareneingang und korrektur
-- stempeln erstellt_am mit now(), also mit dem Beginn ihrer Transaktion; die
-- Inventur stempelt clock_timestamp() unter der Sperre. Ein Verkauf, dessen
-- Transaktion vor tA begann, aber erst nach der Inventur schrieb, traegt
-- erstellt_am < tA und steckt trotzdem nicht im Soll von A
-- (Gedaechtnisnotiz "eine Sperre ordnet keine Zeitstempel": now() steht
-- fest, bevor die Sperre versucht wird). Er faellt aus dem Fenster. Statt
-- ihn still als ungeklaert zu zaehlen, steht der Rest als eigene Groesse da;
-- eine bonierte Flasche wird so nie als ungeklaert gezaehlt.
--
-- WELCHE GETRAENKE EINE ZEILE BEKOMMEN: aktive, in A oder B gezaehlte (auch
-- wenn sie seither deaktiviert sind: Was gezaehlt wurde, war da) und jedes
-- mit einer Bewegung im Fenster (auch eines, das erst zwischen A und B
-- angelegt wurde). Reihenfolge wie inventur_bericht: bezeichnung, groesse.
--
-- DIE SPANNE: Statt p_von nimmt die Funktion 'woche', 'monat' oder 'jahr'.
-- Ziel = (tB in Berliner Ortszeit - 7 Tage | 1 Monat | 1 Jahr), zurueck nach
-- timestamptz; gerechnet hier, nie im Browser (CLAUDE.md "Geld und Zeit").
-- A ist die Inventur mit gezaehlt_am < tB, deren Abstand zum Ziel am
-- kleinsten ist, bei Gleichstand die aeltere. Nicht "die letzte mindestens
-- eine Spanne davor": Bei Zaehltagen im Abstand von sechs Tagen traefe die
-- zwei Wochen. spanne_verfehlt ist true, wenn |tA - Ziel| groesser ist als
-- die halbe Spanne (tB - Ziel) / 2; bei ausdruecklichem p_von und ohne
-- Vorgaengerin ist es false. Gibt es vor B keine Inventur, ist von null und
-- zeilen leer, kein Fehler.
--
-- KOPF: bis und von mit Zeitpunkt und Anzeigename (mitgeliefert, nicht
-- eingebettet, wie inventur_bericht), dauer_minuten = volle Minuten
-- zwischen tA und tB. summen.anzahl_nicht_gezaehlt zaehlt die Zeilen, die in
-- B nicht gezaehlt wurden.
--
-- Fehlercodes: SK001, SK002 (Guard wie inventur_bericht), SK137 (nicht genau
-- eines von p_von und p_spanne, oder unbekannte Spanne), SK136 (von liegt
-- nicht vor bis). Eine unbekannte Kennung ist kein Fehler, sondern null.
--
-- security definer, weil die Funktion fremde Anzeigenamen mitliefert (die
-- Policy nutzer_profil_eigenes_lesen zeigt nur das eigene Profil) und
-- Teil 2 den eingefrorenen Einkaufspreis aus inventur_position liest.
-- ---------------------------------------------------------------------------

create or replace function public.inventur_vergleich(
  p_bis    uuid,
  p_von    uuid default null,
  p_spanne text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_bis        jsonb;
  v_von        jsonb;
  v_tb         timestamptz;
  v_ta         timestamptz;
  v_ziel       timestamptz;
  v_verfehlt   boolean := false;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Inventuren fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  -- Die Form der Anfrage vor jedem Nachschlagen: Sie ist falsch, egal welche
  -- Inventuren es gibt.
  if (p_von is null) = (p_spanne is null) then
    raise exception 'Zum Vergleichen brauche ich entweder eine frühere Inventur oder eine Spanne (Woche, Monat oder Jahr), genau eines davon.'
      using errcode = 'SK137';
  end if;
  if p_spanne is not null and p_spanne not in ('woche', 'monat', 'jahr') then
    raise exception 'Diese Spanne kenne ich nicht. Wähl Woche, Monat oder Jahr.'
      using errcode = 'SK137';
  end if;

  if p_bis is null then
    return null;
  end if;

  select i.gezaehlt_am,
         pg_catalog.jsonb_build_object(
           'id',          i.id,
           'gezaehlt_am', i.gezaehlt_am,
           'person',      n.anzeigename)
    into v_tb, v_bis
    from public.inventur i
    join public.nutzer_profil n on n.id = i.nutzer_id
   where i.id = p_bis;

  if v_bis is null then
    return null;
  end if;

  if p_von is not null then
    select i.gezaehlt_am,
           pg_catalog.jsonb_build_object(
             'id',          i.id,
             'gezaehlt_am', i.gezaehlt_am,
             'person',      n.anzeigename)
      into v_ta, v_von
      from public.inventur i
      join public.nutzer_profil n on n.id = i.nutzer_id
     where i.id = p_von;

    if v_von is null then
      return null;
    end if;

    if v_ta >= v_tb then
      raise exception 'Die „Von“-Inventur muss vor der „Bis“-Inventur liegen.'
        using errcode = 'SK136';
    end if;
  else
    v_ziel := ((v_tb at time zone 'Europe/Berlin')
               - case p_spanne
                   when 'woche' then interval '7 days'
                   when 'monat' then interval '1 month'
                   else interval '1 year'
                 end) at time zone 'Europe/Berlin';

    select i.gezaehlt_am,
           pg_catalog.jsonb_build_object(
             'id',          i.id,
             'gezaehlt_am', i.gezaehlt_am,
             'person',      n.anzeigename)
      into v_ta, v_von
      from public.inventur i
      join public.nutzer_profil n on n.id = i.nutzer_id
     where i.gezaehlt_am < v_tb
     order by pg_catalog.abs(extract(epoch from i.gezaehlt_am - v_ziel)),
              i.gezaehlt_am,
              i.id
     limit 1;

    if v_von is null then
      return pg_catalog.jsonb_build_object(
        'bis',             v_bis,
        'von',             null,
        'spanne',          p_spanne,
        'spanne_verfehlt', false,
        'dauer_minuten',   null,
        'zeilen',          '[]'::jsonb,
        'summen',          pg_catalog.jsonb_build_object('anzahl_nicht_gezaehlt', 0));
    end if;

    v_verfehlt := pg_catalog.abs(extract(epoch from v_ta - v_ziel))
                  > extract(epoch from v_tb - v_ziel) / 2;
  end if;

  return (
    with
    -- Bewegungen im offenen Fenster, je Getraenk und Typ (Index
    -- bestand_bewegung_erstellt_am_idx).
    fenster_typ as (
      select b.artikel_id, b.typ, pg_catalog.sum(b.menge)::integer as menge
        from public.bestand_bewegung b
       where b.erstellt_am > v_ta
         and b.erstellt_am < v_tb
       group by b.artikel_id, b.typ
    ),
    fenster as (
      select f.artikel_id,
             coalesce(pg_catalog.sum(f.menge) filter (where f.typ = 'wareneingang'), 0)::integer   as eingekauft,
             coalesce(-pg_catalog.sum(f.menge) filter (where f.typ in ('verkauf', 'storno')), 0)::integer as verkauft,
             coalesce(-pg_catalog.sum(f.menge) filter (where f.typ = 'schwund'), 0)::integer       as bruch,
             coalesce(pg_catalog.sum(f.menge) filter (where f.typ = 'korrektur'), 0)::integer      as nachgezaehlt,
             coalesce(pg_catalog.sum(f.menge) filter (where f.typ = 'inventur'), 0)::integer       as zwischeninventuren,
             pg_catalog.sum(f.menge)::integer                                                      as summe
        from fenster_typ f
       group by f.artikel_id
    ),
    pos_a as (
      select ip.artikel_id, ip.ist_menge
        from public.inventur_position ip
       where ip.inventur_id = (v_von ->> 'id')::uuid
    ),
    pos_b as (
      select ip.artikel_id, ip.soll_menge, ip.ist_menge
        from public.inventur_position ip
       where ip.inventur_id = p_bis
    ),
    -- Stand bis einschliesslich tA, nur fuer Getraenke, die A nicht gezaehlt hat.
    ledger_a as (
      select b.artikel_id, pg_catalog.sum(b.menge)::integer as menge
        from public.bestand_bewegung b
       where b.erstellt_am <= v_ta
         and not exists (select 1 from pos_a pa where pa.artikel_id = b.artikel_id)
       group by b.artikel_id
    ),
    basis as (
      select a.id                          as artikel_id,
             a.bezeichnung,
             a.groesse,
             k.bezeichnung                 as kategorie,
             (pa.artikel_id is not null)   as gezaehlt_a,
             (pb.artikel_id is not null)   as gezaehlt_b,
             coalesce(pa.ist_menge, la.menge, 0) as anfang,
             coalesce(f.eingekauft, 0)         as eingekauft,
             coalesce(f.verkauft, 0)           as verkauft,
             coalesce(f.bruch, 0)              as bruch,
             coalesce(f.nachgezaehlt, 0)       as nachgezaehlt,
             coalesce(f.zwischeninventuren, 0) as zwischeninventuren,
             coalesce(f.summe, 0)              as bewegungen,
             pb.soll_menge                     as soll_menge_b,
             pb.ist_menge                      as ist_b
        from public.artikel a
        join public.kategorie k on k.id = a.kategorie_id
        left join pos_a pa    on pa.artikel_id = a.id
        left join pos_b pb    on pb.artikel_id = a.id
        left join fenster f   on f.artikel_id = a.id
        left join ledger_a la on la.artikel_id = a.id
       where a.aktiv
          or pa.artikel_id is not null
          or pb.artikel_id is not null
          or f.artikel_id is not null
    ),
    zeilen as (
      select z.*,
             coalesce(z.soll_menge_b, z.anfang + z.bewegungen)       as soll_b,
             z.ist_b - z.soll_menge_b                                as fehlt_b,
             z.soll_menge_b - (z.anfang + z.bewegungen)              as zeitversatz,
             z.nachgezaehlt + z.zwischeninventuren + (z.ist_b - z.soll_menge_b) as ungeklaert,
             z.anfang + z.eingekauft - z.ist_b                       as verbrauch
        from basis z
    )
    select pg_catalog.jsonb_build_object(
      'bis',             v_bis,
      'von',             v_von,
      'spanne',          p_spanne,
      'spanne_verfehlt', v_verfehlt,
      'dauer_minuten',   pg_catalog.floor(extract(epoch from v_tb - v_ta) / 60)::integer,
      'zeilen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'artikel_id',         zl.artikel_id,
                  'bezeichnung',        zl.bezeichnung,
                  'groesse',            zl.groesse,
                  'kategorie',          zl.kategorie,
                  'gezaehlt_a',         zl.gezaehlt_a,
                  'gezaehlt_b',         zl.gezaehlt_b,
                  'anfang',             zl.anfang,
                  'eingekauft',         zl.eingekauft,
                  'verkauft',           zl.verkauft,
                  'bruch',              zl.bruch,
                  'nachgezaehlt',       zl.nachgezaehlt,
                  'zwischeninventuren', zl.zwischeninventuren,
                  'soll_b',             zl.soll_b,
                  'ist_b',              zl.ist_b,
                  'fehlt_b',            zl.fehlt_b,
                  'zeitversatz',        zl.zeitversatz,
                  'ungeklaert',         zl.ungeklaert,
                  'verbrauch',          zl.verbrauch)
                order by zl.bezeichnung, zl.groesse), '[]'::jsonb),
      'summen', pg_catalog.jsonb_build_object(
                  'anzahl_nicht_gezaehlt', pg_catalog.count(*) filter (where not zl.gezaehlt_b)))
      from zeilen zl);
end;
$$;

comment on function public.inventur_vergleich(uuid, uuid, text) is
  'Vergleich zweier Inventuren je Getraenk: Anfang, eingekauft, verkauft, Bruch, '
  'nachgezaehlt, Zwischeninventuren, Soll und Ist bei B, fehlt, Zeitversatz, '
  'ungeklaert, Verbrauch. Fenster tA < erstellt_am < tB. Statt p_von eine Spanne '
  '(woche, monat, jahr): die Inventur vor B, die tB - Spanne am naechsten liegt. '
  'Unbekannte Kennung: null. SK136, SK137.';

revoke all on function public.inventur_vergleich(uuid, uuid, text) from public, anon;
grant execute on function public.inventur_vergleich(uuid, uuid, text) to authenticated;
