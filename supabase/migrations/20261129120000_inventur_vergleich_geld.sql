-- ---------------------------------------------------------------------------
-- Inventuren vergleichen, Teil 2: Euro, Kasse, Hinweise (Entwurf
-- docs/superpowers/specs/2026-11-29-inventur-vergleich-design.md, "Euro",
-- "Preisregel", "Das Geld daneben").
--
-- public.inventur_vergleich wird mit create or replace neu angelegt. Guard,
-- Pruefreihenfolge (Guard, SK137, Nachschlagen, SK136), Spannenwahl und die
-- Mengenrechnung sind wortgleich aus 20261129110000_inventur_vergleich.sql;
-- dort steht auch, warum das Fenster tA < erstellt_am < tB offen ist und was
-- der Zeitversatz ist. Neu sind die Euro-Felder je Zeile, die Euro-Summen,
-- der Block kasse und der Block hinweise.
--
-- Einzige Abweichung im uebernommenen Teil: die beiden SK137-Saetze. Die App
-- spricht unpersoenlich, nicht in der Ich- oder Du-Form (Spezifikation 3.37);
-- hier stehen sie deshalb neu gefasst. 20261129110000 bleibt als Geschichte,
-- wie sie ist; wirksam ist diese Fassung.
--
-- EURO JE ZEILE (Preisregel des Projektinhabers, 29.11.2026: "C, beides"):
--   verkauft_cent       Summe bon_position.menge * einzelpreis_cent ueber die
--                       Bons der verkauf- und storno-Bewegungen im Fenster,
--                       je Getraenk (der Gegenbon traegt negative Mengen)
--   eingekauft_cent     Summe anzahl_gebinde * preis_je_gebinde_cent der
--                       Positionen der Wareneingaenge im Fenster (Ware ohne
--                       Pfand, Spezifikation 3.31)
--   ek_cent             inventur_position.einkaufspreis_cent von B; nicht in
--                       B gezaehlt: null
--   vk_cent             Standardpreis bei tB (private.preis_fuer gegen die
--                       Standardliste); kein Preis: null, kein Fehler
--   bruch_ek/vk_cent    Bruch * EK bzw. * VK. Bruch ist gebucht und wird
--                       deshalb auch ohne Zaehlung in A oder B bewertet.
--   ungeklaert_ek/vk    Ungeklaert * EK bzw. * VK, nur wenn in A UND B
--                       gezaehlt und zeitversatz = 0; sonst null
--   verbrauch_vk_cent   Verbrauch * VK, nur wenn in A UND B gezaehlt. Der
--                       Entwurf ("In A nicht gezaehlt": Verbrauch und
--                       Ungeklaert "ohne Euro") ist hier strenger als der
--                       Plan, der nur B nennt; der Entwurf gilt.
-- Menge 0 ergibt 0, auch ohne Preis: Ein Bruch von 0 bei unbekanntem Preis
-- ist kein unbekannter Betrag (dieselbe Regel wie bewertung_unvollstaendig
-- in inventur_bericht, R6). Sonst ist ein Betrag ohne Preis null, nie 0
-- (F-65).
--
-- SUMMEN: je Euro-Feld die Summe der bekannten Betraege. abstand_cent =
-- Summe (verbrauch_vk_cent - verkauft_cent - bruch_vk_cent) ueber dieselben
-- Zeilen wie verbrauch_vk_cent (in A und B gezaehlt, Preis bekannt; Ruling G
-- der Endabnahme, 29.11.2026): Der eingetragene Bruch steckt im Verbrauch und
-- steht schon als bruch_vk_cent da, der Abstand ist also, was als
-- Freigetraenk, zu einem Fest- oder Sonderpreis oder ohne Bon rausging.
-- unvollstaendig ist true, sobald ein Betrag, der nach den Regeln oben zu
-- bewerten waere, an einem wirklich fehlenden Preis scheitert: kein normaler
-- Preis, oder kein EK in einer Position von B. Ein EK, der fehlt, weil B das
-- Getraenk nicht gezaehlt hat, ist kein fehlender Preis; diese Zeilen zaehlt
-- anzahl_nicht_bewertet.
--   anzahl_nicht_bewertet  Zeilen, die nicht in A und B gezaehlt wurden und
--                          deren Verbrauch oder Ungeklaert deshalb in keiner
--                          Euro-Summe steht. "Etwas da" heisst: in B gezaehlt
--                          mit Verbrauch oder Ungeklaert <> 0, sonst ein
--                          Anfang oder eine Bewegung im Fenster <> 0. Ein
--                          Getraenk ohne Bestand und ohne Bewegung fehlt
--                          keiner Summe.
--   anzahl_zeitversatz     Zeilen, in A und B gezaehlt, mit zeitversatz <> 0
--                          und Ungeklaert <> 0: Sie fehlen nur in den
--                          Ungeklaert-Summen, Verbrauch und Abstand enthalten
--                          sie.
--
-- KASSE (private.inventur_vergleich_kasse): die Abrechnungen mit
-- zeitraum_bis in (tA, tB], mitgezaehlt; markiert 'bons_vor_anfang', wenn ein
-- Bon ihres Zeitraums [zeitraum_von, zeitraum_bis) vor tA kassiert wurde.
-- Dazu die erste mit zeitraum_bis > tB, wenn ihr Zeitraum einen Bon vor tB
-- enthaelt: gezeigt, nicht mitgezaehlt, markiert 'ueber_ende'. Betraege sind
-- der korrigierte Stand aus v_kassenabschluss_stand, der Abendtag wie in
-- wochenuebersicht (juengster Bon minus 6 h, Berliner Tag; ohne Bon
-- abgeschlossen_am). Probelaeufe und Schulungen zaehlen mit. anzahl zaehlt
-- die Abrechnungen in der Summe, dieselbe Menge wie summe_differenz_cent.
-- Nicht "Zeitraum ganz in [tA, tB]": zeitraum_von ist das Ende der vorigen
-- Abrechnung, kein Abendbeginn (Gedaechtnisnotiz "zeitraum_von ist kein
-- Abendbeginn").
--
-- HINWEISE: Die Kasse ordnet nach kassiert_am (Geraetezeit), der Vergleich
-- nach erstellt_am (Eingang am Server). Gezaehlt wird, was an den Raendern
-- auseinanderfaellt:
--   verspaetete_bons_anfang         Bons mit kassiert_am <= tA, deren
--                                   Bewegung im Fenster liegt
--   verspaetete_bons_ende           Bons mit kassiert_am < tB, deren
--                                   Bewegung nach tB liegt
--   nachgetragene_einkaeufe_anfang  Wareneingaenge mit Bewegung im Fenster
--                                   und lieferdatum bis zum Berliner Tag von
--                                   tA (spiegelbildlich zum Ende: "am Tag von
--                                   tA" zaehlt als "vor A")
--   nachgetragene_einkaeufe_ende    Wareneingaenge mit Bewegung nach tB und
--                                   lieferdatum bis zum Berliner Tag von tB
--                                   (lieferdatum ist nur ein Tag; "am Tag von
--                                   tB" zaehlt als "vor B")
--   unabgerechnete_bons             Bons mit kassiert_am in (tA, tB), die in
--                                   keinem Abrechnungszeitraum liegen
-- Ohne Vorgaengerin (von null) gibt es kein Fenster: kasse und hinweise sind
-- null, die Summen sind die einer leeren Menge.
--
-- WO DER GUARD STEHT: in public.inventur_vergleich (SK001, SK002). Die
-- beiden Helfer in private tragen keinen eigenen; sie sind fuer niemanden
-- ausser dem Eigentuemer ausfuehrbar (revoke all ... from public, anon,
-- authenticated) und werden nur aus der Funktion gerufen.
-- ---------------------------------------------------------------------------

-- Der Standardpreis bei p_zeitpunkt oder null. preis_fuer traegt die
-- Gueltigkeitslogik (juengster Stand mit gueltig_ab <= Zeitpunkt) und wirft
-- ohne Preis SK021; hier wird daraus null, damit ein einziges Getraenk ohne
-- Preis den Vergleich nicht abbricht (Review Focus 5). Ohne Standardliste
-- ebenso null, statt SK020.
create or replace function private.inventur_vergleich_vk(
  p_artikel_id uuid,
  p_zeitpunkt  timestamptz)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  v_standard uuid;
begin
  select p.id into v_standard
    from public.preisliste p
   where p.ist_standard;

  if v_standard is null then
    return null;
  end if;

  return private.preis_fuer(p_artikel_id, v_standard, p_zeitpunkt);
exception
  when sqlstate 'SK021' then
    return null;
end;
$$;

comment on function private.inventur_vergleich_vk(uuid, timestamptz) is
  'Standardpreis eines Getraenks zum Zeitpunkt oder null (SK021 von preis_fuer '
  'wird zu null). Nur fuer public.inventur_vergleich.';

revoke all on function private.inventur_vergleich_vk(uuid, timestamptz) from public, anon, authenticated;

-- Der Block kasse fuer das Fenster (p_ta, p_tb].
create or replace function private.inventur_vergleich_kasse(
  p_ta timestamptz,
  p_tb timestamptz)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with kandidat as (
    select s.*
      from public.v_kassenabschluss_stand s
     where s.zeitraum_bis > p_ta
       and s.zeitraum_bis <= p_tb
    union all
    (select s.*
       from public.v_kassenabschluss_stand s
      where s.zeitraum_bis > p_tb
      order by s.zeitraum_bis, s.id
      limit 1)
  ),
  abrechnung as (
    select k.id,
           k.zeitraum_bis,
           k.anlass_art,
           k.soll_korrigiert_cent,
           k.ist_korrigiert_cent,
           k.differenz_korrigiert_cent,
           (k.zeitraum_bis <= p_tb) as in_summe,
           ((coalesce((select pg_catalog.max(b.kassiert_am)
                         from public.bon b
                        where b.kassiert_am >= k.zeitraum_von
                          and b.kassiert_am <  k.zeitraum_bis),
                      k.abgeschlossen_am)
               at time zone 'Europe/Berlin') - interval '6 hours')::date as abendtag,
           exists (select 1
                     from public.bon b
                    where b.kassiert_am >= k.zeitraum_von
                      and b.kassiert_am <  k.zeitraum_bis
                      and b.kassiert_am <  p_ta) as bons_vor_anfang,
           exists (select 1
                     from public.bon b
                    where b.kassiert_am >= k.zeitraum_von
                      and b.kassiert_am <  k.zeitraum_bis
                      and b.kassiert_am <  p_tb) as bons_vor_ende
      from kandidat k
  ),
  gezeigt as (
    select a.*,
           case
             when not a.in_summe then 'ueber_ende'
             when a.bons_vor_anfang then 'bons_vor_anfang'
           end as markierung
      from abrechnung a
     where a.in_summe or a.bons_vor_ende
  )
  select pg_catalog.jsonb_build_object(
    'abrechnungen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'id',             g.id,
                      'abendtag',       g.abendtag,
                      'anlass_art',     g.anlass_art,
                      'soll_cent',      g.soll_korrigiert_cent,
                      'ist_cent',       g.ist_korrigiert_cent,
                      'differenz_cent', g.differenz_korrigiert_cent,
                      'in_summe',       g.in_summe,
                      'markierung',     g.markierung)
                    order by g.zeitraum_bis, g.id), '[]'::jsonb),
    'summe_differenz_cent', coalesce(pg_catalog.sum(g.differenz_korrigiert_cent) filter (where g.in_summe), 0),
    'anzahl',               pg_catalog.count(*) filter (where g.in_summe))
    from gezeigt g
$$;

comment on function private.inventur_vergleich_kasse(timestamptz, timestamptz) is
  'Abrechnungen zum Inventurvergleich: zeitraum_bis in (tA, tB] mitgezaehlt, '
  'die erste danach mit Bons vor tB markiert und nicht mitgezaehlt. Nur fuer '
  'public.inventur_vergleich.';

revoke all on function private.inventur_vergleich_kasse(timestamptz, timestamptz) from public, anon, authenticated;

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
  v_hinweise   jsonb;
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
    raise exception 'Zum Vergleichen wird entweder eine frühere Inventur oder eine Spanne (Woche, Monat oder Jahr) gebraucht, genau eines davon.'
      using errcode = 'SK137';
  end if;
  if p_spanne is not null and p_spanne not in ('woche', 'monat', 'jahr') then
    raise exception 'Diese Spanne gibt es nicht. Bitte Woche, Monat oder Jahr wählen.'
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
        'summen',          pg_catalog.jsonb_build_object(
                             'anzahl_nicht_gezaehlt', 0,
                             'anzahl_nicht_bewertet', 0,
                             'anzahl_zeitversatz',    0,
                             'verkauft_cent',         0,
                             'eingekauft_cent',       0,
                             'verbrauch_vk_cent',     0,
                             'abstand_cent',          0,
                             'bruch_ek_cent',         0,
                             'bruch_vk_cent',         0,
                             'ungeklaert_ek_cent',    0,
                             'ungeklaert_vk_cent',    0,
                             'unvollstaendig',        false),
        'kasse',           null,
        'hinweise',        null);
    end if;

    v_verfehlt := pg_catalog.abs(extract(epoch from v_ta - v_ziel))
                  > extract(epoch from v_tb - v_ziel) / 2;
  end if;

  -- Die Raender (siehe Kopf). Gezaehlt werden Belege, nicht Bewegungen.
  select pg_catalog.jsonb_build_object(
    'verspaetete_bons_anfang',
      (select pg_catalog.count(distinct bo.id)
         from public.bon bo
         join public.bestand_bewegung b on b.bon_id = bo.id
        where bo.kassiert_am <= v_ta
          and b.erstellt_am > v_ta
          and b.erstellt_am < v_tb),
    'verspaetete_bons_ende',
      (select pg_catalog.count(distinct bo.id)
         from public.bon bo
         join public.bestand_bewegung b on b.bon_id = bo.id
        where bo.kassiert_am < v_tb
          and b.erstellt_am > v_tb),
    'nachgetragene_einkaeufe_anfang',
      (select pg_catalog.count(distinct w.id)
         from public.wareneingang w
         join public.bestand_bewegung b on b.wareneingang_id = w.id
        where b.erstellt_am > v_ta
          and b.erstellt_am < v_tb
          and w.lieferdatum <= (v_ta at time zone 'Europe/Berlin')::date),
    'nachgetragene_einkaeufe_ende',
      (select pg_catalog.count(distinct w.id)
         from public.wareneingang w
         join public.bestand_bewegung b on b.wareneingang_id = w.id
        where b.erstellt_am > v_tb
          and w.lieferdatum <= (v_tb at time zone 'Europe/Berlin')::date),
    'unabgerechnete_bons',
      (select pg_catalog.count(*)
         from public.bon bo
        where bo.kassiert_am > v_ta
          and bo.kassiert_am < v_tb
          and not exists (select 1
                            from public.kassenabschluss k
                           where bo.kassiert_am >= k.zeitraum_von
                             and bo.kassiert_am <  k.zeitraum_bis)))
    into v_hinweise;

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
    -- Das Geld der Bons im Fenster. Paare (Bon, Getraenk), damit ein Bon mit
    -- mehreren Getraenken sich nicht vervielfacht.
    bon_paar as (
      select distinct b.bon_id, b.artikel_id
        from public.bestand_bewegung b
       where b.erstellt_am > v_ta
         and b.erstellt_am < v_tb
         and b.typ in ('verkauf', 'storno')
         and b.bon_id is not null
    ),
    verkauft_geld as (
      select bp.artikel_id,
             pg_catalog.sum(bp.menge::bigint * bp.einzelpreis_cent)::bigint as cent
        from bon_paar p
        join public.bon_position bp on bp.bon_id = p.bon_id and bp.artikel_id = p.artikel_id
       group by bp.artikel_id
    ),
    eingang_paar as (
      select distinct b.wareneingang_id, b.artikel_id
        from public.bestand_bewegung b
       where b.erstellt_am > v_ta
         and b.erstellt_am < v_tb
         and b.typ = 'wareneingang'
         and b.wareneingang_id is not null
    ),
    eingekauft_geld as (
      select wp.artikel_id,
             pg_catalog.sum(wp.anzahl_gebinde::bigint * wp.preis_je_gebinde_cent)::bigint as cent
        from eingang_paar p
        join public.wareneingang_position wp
          on wp.wareneingang_id = p.wareneingang_id and wp.artikel_id = p.artikel_id
       group by wp.artikel_id
    ),
    pos_a as (
      select ip.artikel_id, ip.ist_menge
        from public.inventur_position ip
       where ip.inventur_id = (v_von ->> 'id')::uuid
    ),
    pos_b as (
      select ip.artikel_id, ip.soll_menge, ip.ist_menge, ip.einkaufspreis_cent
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
             pb.ist_menge                      as ist_b,
             coalesce(vg.cent, 0)              as verkauft_cent,
             coalesce(eg.cent, 0)              as eingekauft_cent,
             pb.einkaufspreis_cent             as ek_cent,
             private.inventur_vergleich_vk(a.id, v_tb) as vk_cent
        from public.artikel a
        join public.kategorie k on k.id = a.kategorie_id
        left join pos_a pa    on pa.artikel_id = a.id
        left join pos_b pb    on pb.artikel_id = a.id
        left join fenster f   on f.artikel_id = a.id
        left join ledger_a la on la.artikel_id = a.id
        left join verkauft_geld vg   on vg.artikel_id = a.id
        left join eingekauft_geld eg on eg.artikel_id = a.id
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
    ),
    -- Welche Betraege zu bewerten sind (siehe Kopf).
    bewertbar as (
      select zl.*,
             (zl.gezaehlt_a and zl.gezaehlt_b and zl.zeitversatz = 0) as ungeklaert_bewertbar,
             (zl.gezaehlt_a and zl.gezaehlt_b)                         as verbrauch_bewertbar
        from zeilen zl
    ),
    geld as (
      select bw.*,
             case when bw.bruch = 0 then 0 else bw.bruch::bigint * bw.ek_cent end as bruch_ek_cent,
             case when bw.bruch = 0 then 0 else bw.bruch::bigint * bw.vk_cent end as bruch_vk_cent,
             case when not bw.ungeklaert_bewertbar then null
                  when bw.ungeklaert = 0 then 0
                  else bw.ungeklaert::bigint * bw.ek_cent end                  as ungeklaert_ek_cent,
             case when not bw.ungeklaert_bewertbar then null
                  when bw.ungeklaert = 0 then 0
                  else bw.ungeklaert::bigint * bw.vk_cent end                  as ungeklaert_vk_cent,
             case when not bw.verbrauch_bewertbar then null
                  when bw.verbrauch = 0 then 0
                  else bw.verbrauch::bigint * bw.vk_cent end                   as verbrauch_vk_cent,
             -- Nur ein wirklich fehlender Preis: ohne Position in B gibt es
             -- keinen EK, und das zaehlt anzahl_nicht_bewertet, nicht dieses.
             (   (bw.bruch <> 0 and ((bw.gezaehlt_b and bw.ek_cent is null) or bw.vk_cent is null))
              or (bw.ungeklaert_bewertbar and bw.ungeklaert <> 0
                  and (bw.ek_cent is null or bw.vk_cent is null))
              or (bw.verbrauch_bewertbar and bw.verbrauch <> 0 and bw.vk_cent is null)) as preis_fehlt,
             (not bw.verbrauch_bewertbar
              and case when bw.gezaehlt_b then bw.verbrauch <> 0 or bw.ungeklaert <> 0
                       else bw.anfang <> 0 or bw.eingekauft <> 0 or bw.verkauft <> 0 or bw.bruch <> 0
                            or bw.nachgezaehlt <> 0 or bw.zwischeninventuren <> 0
                  end) as nicht_bewertet,
             (bw.verbrauch_bewertbar and bw.zeitversatz <> 0 and bw.ungeklaert <> 0) as nur_ungeklaert_fehlt
        from bewertbar bw
    )
    select pg_catalog.jsonb_build_object(
      'bis',             v_bis,
      'von',             v_von,
      'spanne',          p_spanne,
      'spanne_verfehlt', v_verfehlt,
      'dauer_minuten',   pg_catalog.floor(extract(epoch from v_tb - v_ta) / 60)::integer,
      'zeilen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                  'artikel_id',         g.artikel_id,
                  'bezeichnung',        g.bezeichnung,
                  'groesse',            g.groesse,
                  'kategorie',          g.kategorie,
                  'gezaehlt_a',         g.gezaehlt_a,
                  'gezaehlt_b',         g.gezaehlt_b,
                  'anfang',             g.anfang,
                  'eingekauft',         g.eingekauft,
                  'verkauft',           g.verkauft,
                  'bruch',              g.bruch,
                  'nachgezaehlt',       g.nachgezaehlt,
                  'zwischeninventuren', g.zwischeninventuren,
                  'soll_b',             g.soll_b,
                  'ist_b',              g.ist_b,
                  'fehlt_b',            g.fehlt_b,
                  'zeitversatz',        g.zeitversatz,
                  'ungeklaert',         g.ungeklaert,
                  'verbrauch',          g.verbrauch)
                || pg_catalog.jsonb_build_object(
                  'verkauft_cent',      g.verkauft_cent,
                  'eingekauft_cent',    g.eingekauft_cent,
                  'ek_cent',            g.ek_cent,
                  'vk_cent',            g.vk_cent,
                  'bruch_ek_cent',      g.bruch_ek_cent,
                  'bruch_vk_cent',      g.bruch_vk_cent,
                  'ungeklaert_ek_cent', g.ungeklaert_ek_cent,
                  'ungeklaert_vk_cent', g.ungeklaert_vk_cent,
                  'verbrauch_vk_cent',  g.verbrauch_vk_cent)
                order by g.bezeichnung, g.groesse), '[]'::jsonb),
      'summen', pg_catalog.jsonb_build_object(
                  'anzahl_nicht_gezaehlt', pg_catalog.count(*) filter (where not g.gezaehlt_b),
                  'anzahl_nicht_bewertet', pg_catalog.count(*) filter (where g.nicht_bewertet),
                  'anzahl_zeitversatz',    pg_catalog.count(*) filter (where g.nur_ungeklaert_fehlt),
                  'verkauft_cent',         coalesce(pg_catalog.sum(g.verkauft_cent), 0),
                  'eingekauft_cent',       coalesce(pg_catalog.sum(g.eingekauft_cent), 0),
                  'verbrauch_vk_cent',     coalesce(pg_catalog.sum(g.verbrauch_vk_cent), 0),
                  'abstand_cent',          coalesce(pg_catalog.sum(g.verbrauch_vk_cent - g.verkauft_cent
                                                                       - g.bruch_vk_cent)
                                                      filter (where g.verbrauch_vk_cent is not null
                                                                and g.bruch_vk_cent is not null), 0),
                  'bruch_ek_cent',         coalesce(pg_catalog.sum(g.bruch_ek_cent), 0),
                  'bruch_vk_cent',         coalesce(pg_catalog.sum(g.bruch_vk_cent), 0),
                  'ungeklaert_ek_cent',    coalesce(pg_catalog.sum(g.ungeklaert_ek_cent), 0),
                  'ungeklaert_vk_cent',    coalesce(pg_catalog.sum(g.ungeklaert_vk_cent), 0),
                  'unvollstaendig',        coalesce(pg_catalog.bool_or(g.preis_fehlt), false)),
      'kasse',    private.inventur_vergleich_kasse(v_ta, v_tb),
      'hinweise', v_hinweise)
      from geld g);
end;
$$;

comment on function public.inventur_vergleich(uuid, uuid, text) is
  'Vergleich zweier Inventuren je Getraenk: Anfang, eingekauft, verkauft, Bruch, '
  'nachgezaehlt, Zwischeninventuren, Soll und Ist bei B, fehlt, Zeitversatz, '
  'ungeklaert, Verbrauch, dazu Euro (Bonpreis, Belegpreis, EK aus B, Standard-VK '
  'bei tB), die Abrechnungen im Zeitraum und Hinweise zu den Raendern. Fenster '
  'tA < erstellt_am < tB. Statt p_von eine Spanne (woche, monat, jahr): die '
  'Inventur vor B, die tB - Spanne am naechsten liegt. Unbekannte Kennung: null. '
  'SK136, SK137.';

revoke all on function public.inventur_vergleich(uuid, uuid, text) from public, anon;
grant execute on function public.inventur_vergleich(uuid, uuid, text) to authenticated;
