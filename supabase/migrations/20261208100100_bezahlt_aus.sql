-- ---------------------------------------------------------------------------
-- Bezahlt aus: Kasse oder Tresor (Spezifikation 3.79, F-20, F-23, F-72).
--
-- ANLASS: Der Inhaber am 07.12.2026: "Das Geld fuer die Einkaeufe kommt aus der
-- Kasse oder aber aus dem Tresor." Gewaehlt: ein Pflichtfeld "Bezahlt aus" am
-- Einkauf. Die Berichte teilen "Bezahlt" (Ware + Pfand - Leergut) danach auf
-- und stellen den Kassenanteil neben die gebuchten Entnahmen mit Zweck
-- "Einkauf". Die Entnahme selbst bucht man weiter in "Geld ein- oder
-- austragen": Ein Einkauf wird oft spaeter erfasst, als er bezahlt wurde, und
-- eine Entnahme wirkt auf die Abrechnung des Abends, in dem sie steht.
--
--   wareneingang.bezahlt_aus  'kasse' oder 'tresor'; NULL nur bei Einkaeufen von
--                             vor 3.79 ("nicht eingetragen"). Erfunden wird
--                             nichts: Bis zum 07.12.2026 ist kein Geld aus der
--                             Kasse fuer einen Einkauf entnommen worden, und
--                             woher es bei den alten Einkaeufen kam, weiss die
--                             Datenbank nicht.
--
-- wareneingang_buchen BEKOMMT p_bezahlt_aus (Vorgabe NULL), und ohne gueltigen
-- Wert scheitert ein neuer Beleg mit SK159. Die Vorgabe NULL laesst eine Seite
-- von vor 3.79 den Satz bekommen statt PGRST202 ("Funktion nicht gefunden").
-- Die alte Fassung mit fuenf Parametern wird zuerst entfernt (zwei Fassungen
-- nebeneinander: PGRST203). Rumpf wortgleich aus
-- 20261207100100_glaeser_je_flasche_funktionen.sql:236-560; geaendert sind die
-- Signatur, die Pruefung 6a und das insert in wareneingang.
--
-- einkauf_beleg nennt bezahlt_aus mit. Rumpf wortgleich aus
-- 20261207100100_glaeser_je_flasche_funktionen.sql:572-647; geaendert sind
-- ein Schluessel und der Kommentar.
--
-- ADD COLUMN feuert keinen Zeilentrigger (Unveraenderlichkeit haengt an
-- update/delete/truncate, 20260903080000_unveraenderlichkeit.sql).
--
-- Waechter: supabase/tests/432_bezahlt_aus.sql, 210_rpc_wareneingang_buchen.sql,
-- 350_einkauf_pfand_beleg.sql, 420_glaeser_je_flasche.sql.
-- ---------------------------------------------------------------------------

alter table public.wareneingang
  add column bezahlt_aus text,
  add constraint wareneingang_bezahlt_aus_bekannt
    check (bezahlt_aus in ('kasse', 'tresor'));

comment on column public.wareneingang.bezahlt_aus is
  'Woher das Geld fuer den Einkauf kam (Spez 3.79): kasse oder tresor. NULL nur bei '
  'Einkaeufen von vor 3.79 (nicht eingetragen).';

-- Spaltenweise wie leergut_cent (20261129100000_einkauf_pfand_beleg.sql:62).
grant select (bezahlt_aus) on table public.wareneingang to authenticated;

-- ---------------------------------------------------------------------------
-- public.wareneingang_buchen mit p_bezahlt_aus. Der drop nimmt keinen
-- Kommentar mit: Seit 3.31 hat diese Fassung keinen; er steht unten neu.
-- ---------------------------------------------------------------------------
drop function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer);

create function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb,
  p_leergut_cent    integer default null,
  p_bezahlt_aus     text    default null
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
  v_zeilen           integer;
  v_heute            date;
  v_summe            bigint;
  v_bestehend        public.wareneingang;
  v_pos              record;
  v_gebinde_groesse  integer;
  v_glaeser          integer;
  v_stueck           bigint;
  v_preis_je_einheit integer;
  v_pfand            bigint;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Speichern von Lieferungen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Anweisung: on conflict faengt NOT NULL nicht,
  --    Postgres prueft es vorher und lieferte ein englisches 23502.
  if p_wareneingang_id is null then
    raise exception 'Die Lieferung hat keine Kennung. Bitte die Lieferung erneut speichern.'
      using errcode = 'SK042';
  end if;

  -- 3. Form der Nutzlast. Jede Bedingung einzeln: SQL sichert fuer and/or
  --    keine Auswertungsreihenfolge zu, und jsonb_array_length auf einem
  --    Objekt braeche mit 22023 ab.
  if p_positionen is null or jsonb_typeof(p_positionen) <> 'array' then
    raise exception 'Der Auftrag ist unbrauchbar. Bitte den Beleg erneut erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) = 0 then
    raise exception 'Die Lieferung hat keine Positionen. Bitte mindestens eine Position erfassen.'
      using errcode = 'SK042';
  end if;
  if jsonb_array_length(p_positionen) > 100 then
    raise exception 'Der Beleg hat zu viele Positionen. Bitte ihn auf mehrere Lieferscheine mit höchstens hundert Positionen aufteilen.'
      using errcode = 'SK042';
  end if;

  -- coalesce um jeden Feldvergleich: Ein FEHLENDER Schluessel kaeme als NULL,
  -- NULL !~ ... ergaebe wieder NULL, die Zeile fiele aus der Auswahl und der
  -- Auftrag schluepfte durch.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where jsonb_typeof(e) <> 'object'
        or coalesce(e ->> 'artikel_id', '') !~*
             '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or coalesce(e ->> 'anzahl_gebinde', '') !~ '^[1-9][0-9]{0,3}$'
        or coalesce(e ->> 'preis_je_gebinde_cent', '') !~ '^[0-9]{1,7}$')
  then
    raise exception 'Eine Position des Belegs ist unvollständig oder unzulässig. Bitte Getränk, Anzahl und Preis prüfen.'
      using errcode = 'SK042';
  end if;

  -- Die Packungsgroesse (Spez 3.15), in EIGENER Anweisung hinter der Form
  -- oben: Erst dort steht fest, dass jedes Element ein Objekt ist, und der
  -- eigene Satz sagt, welches Feld gemeint ist. Fehlt der Schluessel, liefern
  -- beide Ausdruecke NULL, coalesce laesst die Position durch, und es gilt
  -- die Kastengroesse des Getraenks. Den Typ prueft jsonb_typeof, nicht ein
  -- Cast (der wuerfe 22P02): JSON null, "6" und true sind keine Zahl. Das
  -- Textmuster schliesst danach 0, 10000 und 6.5 aus.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'gebinde_groesse'), 'number') <> 'number'
        or coalesce(e ->> 'gebinde_groesse', '1') !~ '^[1-9][0-9]{0,3}$')
  then
    raise exception 'Eine Position nennt eine unzulässige Zahl Flaschen je Packung. Bitte eine ganze Zahl von 1 bis 9999 eintragen.'
      using errcode = 'SK042';
  end if;

  -- Das Pfand der Position (Spez 3.31), gebaut wie die Packungsgroesse: Fehlt
  -- der Schluessel, ist es nicht eingetragen (NULL). JSON null, "330" und
  -- 3.3 sind keine Angabe; 0 heisst "kein Pfand".
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'pfand_cent'), 'number') <> 'number'
        or coalesce(e ->> 'pfand_cent', '0') !~ '^[0-9]{1,7}$')
  then
    raise exception 'Eine Position nennt ein unzulässiges Pfand. Bitte einen Betrag ab 0 € eintragen.'
      using errcode = 'SK042';
  end if;

  -- Die Artikelnummern vom Kassenzettel (Spez 3.31): fehlt der Schluessel,
  -- gibt es keine. Sonst eine Liste von hoechstens 20 Zeichenketten mit 1 bis
  -- 40 Zeichen. Erst die Form des Werts, dann seine Elemente, jede Pruefung
  -- in eigener Anweisung: jsonb_array_elements auf einem Nicht-Array wuerfe.
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where coalesce(jsonb_typeof(e -> 'artikelnummern'), 'array') <> 'array')
  then
    raise exception 'Eine Position nennt unzulässige Nummern vom Kassenzettel. Bitte höchstens 20 Nummern mit je höchstens 40 Zeichen eintragen.'
      using errcode = 'SK042';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_positionen) e
     where e ? 'artikelnummern'
       and (jsonb_array_length(e -> 'artikelnummern') > 20
            or exists (select 1 from jsonb_array_elements(e -> 'artikelnummern') n
                        where jsonb_typeof(n) <> 'string'
                           or pg_catalog.char_length(pg_catalog.btrim(n #>> '{}')) not between 1 and 40)))
  then
    raise exception 'Eine Position nennt unzulässige Nummern vom Kassenzettel. Bitte höchstens 20 Nummern mit je höchstens 40 Zeichen eintragen.'
      using errcode = 'SK042';
  end if;

  -- Das Leergut des ganzen Einkaufs (Spez 3.31). NULL heisst "nicht
  -- eingetragen"; so ruft auch eine Seite, die den Parameter noch nicht
  -- kennt (Vorgabe default null).
  if p_leergut_cent is not null and (p_leergut_cent < 0 or p_leergut_cent > 9999999) then
    raise exception 'Das Leergut ist unzulässig. Bitte einen Betrag ab 0 € eintragen.'
      using errcode = 'SK042';
  end if;

  -- 4. Doppelter Artikel, auf dem GECASTETEN Wert. Als Text waeren ...7a und
  --    ...7A zwei Werte, als uuid einer — der eindeutige Index kaeme sonst als
  --    rohes 23505 heraus.
  if (select count(distinct (e ->> 'artikel_id')::uuid)
        from jsonb_array_elements(p_positionen) e) <> jsonb_array_length(p_positionen)
  then
    raise exception 'Ein Getränk steht zweimal auf dem Beleg. Bitte die Positionen zusammenfassen.'
      using errcode = 'SK042';
  end if;

  -- 5. Summe in bigint, Schranke VOR dem Cast auf integer.
  select sum((e ->> 'anzahl_gebinde')::bigint * (e ->> 'preis_je_gebinde_cent')::bigint)
    into v_summe
    from jsonb_array_elements(p_positionen) e;

  if v_summe > 100000000 then
    raise exception 'Die Belegsumme ist unplausibel hoch. Bitte die Preise prüfen.'
      using errcode = 'SK046';
  end if;

  -- Die Pfandsumme, ebenso in bigint vor jedem Cast (Spez 3.31).
  select sum((e ->> 'pfand_cent')::bigint)
    into v_pfand
    from jsonb_array_elements(p_positionen) e;

  if v_pfand > 100000000 then
    raise exception 'Das Pfand ist unplausibel hoch. Bitte die Pfandbeträge prüfen.'
      using errcode = 'SK046';
  end if;

  -- 6. Der schnelle Idempotenzweg — VOR jeder Datenpruefung.
  select * into v_bestehend
    from public.wareneingang w
   where w.id = p_wareneingang_id;

  if found then
    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 6a. Woher das Geld kam (Spez 3.79), HINTER dem schnellen Idempotenzweg und
  --     nicht bei den Formpruefungen davor: Eine Seite von vor 3.79, die einen
  --     schon gebuchten Beleg wiederholt (Antwort verloren, erneut "Speichern"),
  --     bekommt so weiter bereits_gebucht. Stuende die neue Pflicht davor, kaeme
  --     der gebuchte Beleg als Fehler zurueck, und wer ihn daraufhin neu
  --     erfasste, buchte ihn doppelt. Ein NEUER Beleg ohne Angabe scheitert
  --     dagegen laut, und nach dem Neuladen fragt die Seite danach. Satz und
  --     Reihenfolge wie SK126 beim Zweck einer Entnahme
  --     (20261124140000_zweck_bei_entnahmen.sql): Eine Seite mit altem
  --     App-Stand hat das Feld nicht, deshalb die Bitte um Neuladen.
  --     NULL ZUERST: "not in" allein ergaebe fuer NULL wieder NULL, das if
  --     feuerte nicht, und die Tabellenbedingung liesse NULL durch (die Spalte
  --     ist fuer alte Einkaeufe nullbar).
  if p_bezahlt_aus is null or p_bezahlt_aus not in ('kasse', 'tresor') then
    raise exception 'Bitte wählen, ob der Einkauf aus der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
      using errcode = 'SK159';
  end if;

  -- 7. Lieferant und Datum.
  if not exists (select 1 from public.lieferant l
                  where l.id = p_lieferant_id and l.aktiv) then
    raise exception 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'
      using errcode = 'SK044';
  end if;

  v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  if p_lieferdatum is null
     or p_lieferdatum > v_heute
     or p_lieferdatum < v_heute - interval '1 year'
  then
    raise exception 'Das Einkaufsdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'
      using errcode = 'SK045';
  end if;

  -- 8. Der sichere Weg. do nothing WARTET auf einen gleichzeitigen Zwilling
  --    und sieht ihn danach — anders als select-dann-insert.
  insert into public.wareneingang
    (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent, bezahlt_aus)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer,
          p_leergut_cent, p_bezahlt_aus)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_bestehend
      from public.wareneingang w
     where w.id = p_wareneingang_id;

    -- Ohne diesen Ast truege die Antwort lauter NULL bei bereits_gebucht =
    -- true, und der Client loeschte laut Vertrag seinen lokalen Beleg.
    if not found then
      raise exception 'Die Lieferung konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK047';
    end if;

    return jsonb_build_object(
      'wareneingang_id', v_bestehend.id,
      'bereits_gebucht', true,
      'summe_cent',      v_bestehend.summe_cent,
      'positionen',      (select count(*)::integer from public.wareneingang_position wp
                           where wp.wareneingang_id = v_bestehend.id));
  end if;

  -- 9. Positionen als SCHLEIFE, nach artikel_id sortiert. Bei einem
  --    Mehrzeilen-Insert ist die Reihenfolge, in der Zeilentrigger feuern,
  --    Konvention und keine Zusage.
  --    Der Cast auf gebinde_groesse ist hier sicher, weil der Wert oben
  --    geprueft ist; fehlt der Schluessel, ergibt er NULL.
  for v_pos in
    select (e ->> 'artikel_id')::uuid            as artikel_id,
           (e ->> 'anzahl_gebinde')::integer     as anzahl_gebinde,
           (e ->> 'preis_je_gebinde_cent')::integer as preis_je_gebinde_cent,
           (e ->> 'gebinde_groesse')::integer    as gebinde_groesse,
           (e ->> 'pfand_cent')::integer         as pfand_cent,
           -- Eine leere Liste ist dasselbe wie keine: NULL.
           case when e ? 'artikelnummern' then
             nullif(array(select pg_catalog.btrim(n.x)
                                       from jsonb_array_elements_text(e -> 'artikelnummern')
                                            with ordinality as n(x, nr)
                                      order by n.nr), '{}'::text[])
           end                                    as artikelnummern
      from jsonb_array_elements(p_positionen) e
     order by 1
  loop
    -- Existenz, Aktivitaet, Schnappschuss und Sperre in einer Anweisung.
    -- for no key update ist die Stufe, die das spaetere update ohnehin naehme;
    -- sie laesst jeden gleichzeitigen Verkauf durch, weil dessen insert in
    -- bon_position auf artikel nur for key share nimmt und for no key update
    -- damit nicht konfligiert (siehe
    -- 20260904070000_rpc_artikel_loeschen_sperre.sql:15-19).
    select a.gebinde_groesse, a.glaeser_je_flasche into v_gebinde_groesse, v_glaeser
      from public.artikel a
     where a.id = v_pos.artikel_id and a.aktiv
       for no key update;

    if not found then
      raise exception 'Ein Getränk des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    -- Die genannte Groesse schlaegt die Kastengroesse des Getraenks
    -- (Spez 3.15). Die Abfrage oben bleibt trotzdem stehen: Sie prueft
    -- Existenz und Aktivitaet und nimmt die Sperre.
    if v_pos.gebinde_groesse is not null then
      v_gebinde_groesse := v_pos.gebinde_groesse;
    end if;

    -- Glaeser je Flasche (Spez 3.78): Der Client nennt Flaschen, die
    -- Datenbank rechnet sie in Stueck um. Bei einem eingeschenkten Getraenk
    -- ist ein Stueck ein Glas, und eine Flasche bringt glaeser_je_flasche
    -- Stueck in den Bestand. In bigint und VOR jedem Cast: 9999 x 9999 x 1000
    -- laege weit ueber integer. Die Schranke liegt ueber allem, was bis 3.77
    -- buchbar war (9999 x 9999 = 99 980 001), aendert fuer ganze Flaschen
    -- also nichts.
    v_stueck := v_pos.anzahl_gebinde::bigint * v_gebinde_groesse * v_glaeser;

    if v_stueck > 100000000 then
      raise exception 'Eine Position bringt unplausibel viele Stück in den Bestand. Bitte Anzahl und Einheit prüfen.'
        using errcode = 'SK042';
    end if;

    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent,
       pfand_cent, artikelnummern, glaeser_je_flasche)
    values (p_wareneingang_id, v_pos.artikel_id, v_pos.anzahl_gebinde,
            v_gebinde_groesse, v_pos.preis_je_gebinde_cent,
            v_pos.pfand_cent, v_pos.artikelnummern, v_glaeser);

    -- artikel_bestand fasst die Funktion nie an — das schreibt der Trigger
    -- private.fuehre_artikel_bestand_fort(), und genau er nimmt die
    -- Zeilensperre, an der die Sperrreihenfolge haengt.
    insert into public.bestand_bewegung
      (artikel_id, menge, typ, wareneingang_id, nutzer_id)
    values (v_pos.artikel_id,
            v_stueck::integer,
            'wareneingang', p_wareneingang_id, v_profil);

    -- Die Fortschreibung mit ihren zwei Sperren (F-21). Der Preis gilt je
    -- Stueck, bei einem eingeschenkten Getraenk also je Glas (Spez 3.78):
    -- Preis je Einheit geteilt durch Flaschen je Einheit mal Glaeser.
    v_preis_je_einheit := round(v_pos.preis_je_gebinde_cent::numeric
                                / (v_gebinde_groesse * v_glaeser));

    if v_preis_je_einheit > 0
       and not exists (
         select 1
           from public.wareneingang w
           join public.wareneingang_position wp on wp.wareneingang_id = w.id
          where wp.artikel_id = v_pos.artikel_id
            and w.lieferdatum > p_lieferdatum)
    then
      update public.artikel
         set einkaufspreis_cent = v_preis_je_einheit
       where id = v_pos.artikel_id;
    end if;
  end loop;

  return jsonb_build_object(
    'wareneingang_id', p_wareneingang_id,
    'bereits_gebucht', false,
    'summe_cent',      v_summe::integer,
    'positionen',      jsonb_array_length(p_positionen));
end;
$$;

comment on function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer, text) is
  'Einkauf buchen (F-20, F-21; Spez 3.15 Packung, 3.31 Pfand und Leergut, 3.78 '
  'Glaeser je Flasche, 3.79 Bezahlt aus). Idempotent ueber p_wareneingang_id; '
  'p_bezahlt_aus (kasse oder tresor) ist fuer einen neuen Beleg Pflicht (SK159), '
  'geprueft hinter dem Idempotenzweg.';

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer, text) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer, text) to authenticated;

-- ---------------------------------------------------------------------------
-- public.einkauf_beleg: zusaetzlich bezahlt_aus (Spez 3.79).
-- ---------------------------------------------------------------------------
create or replace function public.einkauf_beleg(p_wareneingang_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rolle public.rolle;
  v_kopf  jsonb;
begin
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Einsehen von Einkäufen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  if p_wareneingang_id is null then
    return null;
  end if;

  select pg_catalog.jsonb_build_object(
           'id',           w.id,
           'lieferdatum',  w.lieferdatum,
           'erfasst_am',   w.erstellt_am,
           'geschaeft',    l.name,
           'person',       n.anzeigename,
           'ware_cent',    w.summe_cent,
           'leergut_cent', w.leergut_cent,
           'bezahlt_aus',  w.bezahlt_aus)
    into v_kopf
    from public.wareneingang w
    join public.lieferant l     on l.id = w.lieferant_id
    join public.nutzer_profil n on n.id = w.nutzer_id
   where w.id = p_wareneingang_id;

  if v_kopf is null then
    return null;
  end if;

  return v_kopf || (
    select pg_catalog.jsonb_build_object(
      'pfand_cent',           pg_catalog.sum(wp.pfand_cent),
      'pfand_unvollstaendig', coalesce(pg_catalog.bool_or(wp.pfand_cent is null), false),
      'positionen', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'artikel_id',            a.id,
                      'bezeichnung',           a.bezeichnung,
                      'groesse',               a.groesse,
                      'anzahl_gebinde',        wp.anzahl_gebinde,
                      'gebinde_groesse',       wp.gebinde_groesse,
                      'preis_je_gebinde_cent', wp.preis_je_gebinde_cent,
                      'preis_je_flasche_cent', pg_catalog.round(wp.preis_je_gebinde_cent::numeric
                                                                / wp.gebinde_groesse)::integer,
                      'glaeser_je_flasche',    wp.glaeser_je_flasche,
                      'preis_je_stueck_cent',  pg_catalog.round(wp.preis_je_gebinde_cent::numeric
                                                                / (wp.gebinde_groesse
                                                                   * wp.glaeser_je_flasche))::integer,
                      'pfand_cent',            wp.pfand_cent,
                      'artikelnummern',        pg_catalog.to_jsonb(wp.artikelnummern))
                    order by a.bezeichnung, a.groesse, wp.id), '[]'::jsonb))
      from public.wareneingang_position wp
      join public.artikel a on a.id = wp.artikel_id
     where wp.wareneingang_id = p_wareneingang_id);
end;
$$;

comment on function public.einkauf_beleg(uuid) is
  'Spez 3.31: ein Einkauf mit Geschaeft, Person, Ware, Pfand (mit '
  'Unvollstaendigkeits-Kennzeichen), Leergut und den Positionen samt Preis je '
  'Flasche und Artikelnummern. Spez 3.78: dazu Glaeser je Flasche und Preis je '
  'Stueck. Spez 3.79: bezahlt_aus (kasse, tresor oder null bei alten Einkaeufen). '
  'Unbekannte Kennung: null.';

revoke all on function public.einkauf_beleg(uuid) from public, anon;
grant execute on function public.einkauf_beleg(uuid) to authenticated;
