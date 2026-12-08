-- ---------------------------------------------------------------------------
-- Glaeser je Flasche: Pflege, Einkauf, Beleg und Einkaufsliste
-- (Spezifikation 3.78; Spalten in 20261207100000_glaeser_je_flasche_schema.sql).
--
-- artikel_speichern  bekommt p_glaeser_je_flasche, Vorgabe NULL = "nicht
--                    anfassen" (beim Anlegen 1). Dieselbe Bedeutung wie
--                    p_preis_cent und nicht wie p_einkaufspreis_cent: Eine
--                    Pflegemaske, die vor dem Deploy geladen wurde, kennt den
--                    Parameter nicht und laesst den Wert so unberuehrt, statt
--                    ein eingeschenktes Getraenk still auf 1 zurueckzusetzen.
--                    Drop und Create mit voller alter Signatur, wie
--                    20260905010000_rpc_artikel_speichern_pflichtmodus.sql:
--                    Zwei Fassungen nebeneinander beantwortete PostgREST mit
--                    300 Multiple Choices. Neuer Code SK158 fuer "Glaeser je
--                    Flasche ausserhalb 1 bis 1000" und "eingeschenkt mit
--                    Kasten" (zwei Saetze, ein Code, wie SK042).
-- wareneingang_buchen  rechnet Flaschen in Stueck um (mal glaeser_je_flasche),
--                    schreibt den Schnappschuss und den Preis je Stueck.
--                    Signatur unveraendert, daher create or replace. Rumpf
--                    wortgleich aus 20261129100000_einkauf_pfand_beleg.sql:67-372;
--                    geaendert sind die Sperrabfrage, die Stueckschranke, die
--                    beiden Inserts und die Preisrechnung.
-- einkauf_beleg      nennt je Position glaeser_je_flasche und den Preis je
--                    Stueck. Rumpf wortgleich aus
--                    20261129100000_einkauf_pfand_beleg.sql:398-460.
-- v_bestellvorschlag rundet auf Flaschen eines eingeschenkten Getraenks;
--                    die neue Spalte steht zuletzt (create or replace view
--                    darf nur anhaengen).
--
-- Waechter: supabase/tests/420_glaeser_je_flasche.sql, 140_rpc_stammdaten.sql,
-- 210_rpc_wareneingang_buchen.sql, 211_*.sql, 350_einkauf_pfand_beleg.sql.
-- ---------------------------------------------------------------------------

drop function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                       integer, integer, integer, boolean, integer);

create function public.artikel_speichern(
  p_artikel_id         uuid,
  p_bezeichnung        text,
  p_kategorie_id       uuid,
  p_bearbeitung        boolean,
  p_groesse            text    default null,
  p_gebinde_groesse    integer default 1,
  p_einkaufspreis_cent integer default null,
  p_mindestbestand     integer default 0,
  p_zielbestand        integer default 0,
  p_aktiv              boolean default true,
  p_preis_cent         integer default null,
  p_glaeser_je_flasche integer default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle      public.rolle;
  v_standard   uuid;
  v_letzter    integer;
  v_gefunden   boolean;
  v_angehaengt boolean := false;
  v_glaeser_alt integer;
begin
  -- Zweistufiger Guard, NULL zuerst. In einer Policy ist NULL fail-closed, im
  -- Funktionsrumpf kann dieselbe Bedingung fail-open sein — siehe den
  -- Kopfkommentar von 20260903100000_rpc_kassieren.sql zur selben Falle.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Pflegen von Getränken fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  if p_artikel_id is null then
    raise exception 'Das Getränk hat keine Kennung. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- NULL ZUERST, wie bei jedem Guard dieses Projekts (Ruling R81). `if
  -- p_bearbeitung then` allein naehme ein ausdrueckliches SQL-NULL still als
  -- false und waehlte den Anlegepfad — genau den, den dieser Parameter
  -- schliessen soll. Dass der TypeScript-Client das nicht senden kann (das
  -- Feld ist dort Pflicht ohne Vorgabe), traegt nicht: Es gibt keinen
  -- vertrauenswuerdigen Code ausserhalb der Datenbank.
  --
  -- SK070 und nicht SK071: Es geht nicht um einen unbekannten Artikel,
  -- sondern um einen unbrauchbaren Auftrag — dieselbe Gruppe wie die fehlende
  -- Kennung darueber und wie bestand_korrigieren (Ruling R44).
  if p_bearbeitung is null then
    raise exception 'Der Auftrag sagt nicht, ob das Getränk angelegt oder geändert werden soll. Bitte den Vorgang wiederholen.'
      using errcode = 'SK070';
  end if;

  -- DER BEARBEITUNGSMODUS. Er steht NACH der Kennungspruefung, weil ohne
  -- Kennung gar nichts zu sperren ist, und VOR dem insert, weil die Antwort
  -- sonst zu spaet kaeme.
  if p_bearbeitung then
    select a.glaeser_je_flasche into v_glaeser_alt
      from public.artikel a where a.id = p_artikel_id for no key update;

    if not found then
      raise exception 'Dieses Getränk gibt es nicht mehr. Bitte die Liste neu laden.'
        using errcode = 'SK071';
    end if;
  end if;

  -- GLAESER JE FLASCHE (Spez 3.78), mit eigenem Satz statt eines rohen
  -- 23514: Die Tabellenbedingungen artikel_glaeser_je_flasche_bereich und
  -- artikel_eingeschenkt_ohne_kasten bleiben das Netz fuer jeden anderen
  -- Schreibweg, aber der Tresen bekommt einen Satz, den der Client unveraendert
  -- zeigt (der Client verzweigt nur ueber den Code, nie ueber Meldungstext).
  --
  -- Massgeblich ist der Wert NACH dem Speichern: Ein NULL laesst den
  -- gespeicherten stehen. Eine Pflegemaske, die vor 3.78 geladen wurde und den
  -- Parameter nicht kennt, darf deshalb bei einem eingeschenkten Getraenk keine
  -- Kastengroesse ueber 1 setzen. p_gebinde_groesse = NULL faellt hier durch
  -- und laeuft wie bisher in die not-null-Bedingung (siehe unten).
  if p_glaeser_je_flasche is not null
     and (p_glaeser_je_flasche < 1 or p_glaeser_je_flasche > 1000) then
    raise exception 'Bitte bei „Gläser je Flasche“ eine ganze Zahl von 1 bis 1000 eintragen.'
      using errcode = 'SK158';
  end if;

  if coalesce(p_glaeser_je_flasche, v_glaeser_alt, 1) > 1 and p_gebinde_groesse > 1 then
    raise exception 'Ein Getränk, das aus der Flasche eingeschenkt wird, hat keinen Kasten oder Karton. Bitte bei „Flaschen je Kasten oder Karton“ 1 eintragen.'
      using errcode = 'SK158';
  end if;

  -- Anlegen und Aendern in einer Anweisung. Die Kennung kommt vom Client,
  -- damit ein Wiederholungsversuch denselben Artikel trifft und keinen
  -- zweiten anlegt.
  --
  -- KEIN eigener Guard auf p_bezeichnung, p_kategorie_id und
  -- p_gebinde_groesse: Ein ausdrueckliches NULL laeuft in die
  -- not-null-Bedingung der Tabelle und ergibt ein rohes 23502 statt eines
  -- deutschen Satzes. Festgehalten, wie es ist, und nicht, wie es sein sollte
  -- (Zusicherungen in 140_rpc_stammdaten.sql) — die Pflegemaske fuellt alle
  -- drei, und je Spalte ein zweiter Guard waere eine zweite Fassung der
  -- Tabellenbedingung, die beim ersten Auseinanderlaufen luegt.
  --
  -- GLAESER JE FLASCHE (Spez 3.78): NULL heisst "nicht anfassen" — beim
  -- Anlegen 1, beim Aendern bleibt der gespeicherte Wert. Bereich und
  -- "eingeschenkt ohne Kasten" sind oben mit SK158 geprueft.
  insert into public.artikel as a
    (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
     einkaufspreis_cent, mindestbestand, zielbestand, aktiv, glaeser_je_flasche)
  values (p_artikel_id, btrim(p_bezeichnung),
          nullif(btrim(coalesce(p_groesse, '')), ''),
          p_kategorie_id, p_gebinde_groesse, p_einkaufspreis_cent,
          p_mindestbestand, p_zielbestand, p_aktiv,
          coalesce(p_glaeser_je_flasche, 1))
  on conflict (id) do update
     set bezeichnung        = excluded.bezeichnung,
         groesse            = excluded.groesse,
         kategorie_id       = excluded.kategorie_id,
         gebinde_groesse    = excluded.gebinde_groesse,
         einkaufspreis_cent = excluded.einkaufspreis_cent,
         mindestbestand     = excluded.mindestbestand,
         zielbestand        = excluded.zielbestand,
         aktiv              = excluded.aktiv,
         glaeser_je_flasche = coalesce(p_glaeser_je_flasche, a.glaeser_je_flasche);

  -- ZWEI PREISE, ZWEI BEDEUTUNGEN VON NULL — und sie sind gegenlaeufig.
  -- p_einkaufspreis_cent = null UEBERSCHREIBT den Einstandspreis mit
  -- "unbekannt": Er ist eine gewoehnliche Spalte des Artikelsatzes und steht
  -- oben im insert wie im do update. Das ist eine zulaessige Aussage (F-62,
  -- der Einstandspreis kann unbekannt sein, solange kein Wareneingang
  -- gebucht ist) und kein uebersehener Fall.
  --
  -- p_preis_cent = null heisst dagegen "Preis nicht anfassen", nicht "Preis
  -- entfernen". Ein Entfernen gibt es nicht: Preise werden angehaengt (F-44),
  -- und ein Artikel ohne Preis ist an der Kasse SK021. Wer ihn aus dem
  -- Verkauf nehmen will, deaktiviert ihn.
  if p_preis_cent is not null then
    select p.id into v_standard from public.preisliste p where p.ist_standard;

    if not found then
      raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann kein Preis gesetzt werden.'
        using errcode = 'SK020';
    end if;

    select pp.preis_cent into v_letzter
      from public.preisliste_position pp
     where pp.preisliste_id = v_standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= pg_catalog.now()
     order by pp.gueltig_ab desc
     limit 1;
    v_gefunden := found;

    -- NUR bei Aenderung anhaengen. Das ist die Zeile, die den zweiten Aufruf
    -- desselben Formulars idempotent macht: Wer nur den Mindestbestand
    -- aendert und speichert, erzeugt keinen zweiten Preisstand.
    --
    -- gueltig_ab kommt aus der Vorgabe now() und damit aus der
    -- TRANSAKTIONSZEIT. Das ist Absicht und kein Versehen: Ein Aufruf ist eine
    -- Transaktion, und zwei verschiedene Preise im selben Augenblick waeren
    -- nicht aufloesbar — der eindeutige Index weist sie zu Recht ab. Wer hier
    -- auf clock_timestamp() wechselt, um einen Testaufbau zu retten, nimmt dem
    -- Feld seine Bedeutung. Der Test datiert stattdessen seinen Ausgangsstand
    -- zurueck; siehe 140_rpc_stammdaten.sql.
    if not v_gefunden or v_letzter is distinct from p_preis_cent then
      insert into public.preisliste_position (preisliste_id, artikel_id, preis_cent)
      values (v_standard, p_artikel_id, p_preis_cent);
      v_angehaengt := true;
    end if;
  end if;

  return jsonb_build_object(
    'artikel_id',       p_artikel_id,
    'preis_angehaengt', v_angehaengt);
end;
$$;

comment on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                             integer, integer, integer, boolean, integer, integer) is
  'Getraenk anlegen oder aendern (F-10, F-21, F-42; Spez 3.78 Glaeser je Flasche). '
  'p_preis_cent und p_glaeser_je_flasche: NULL = nicht anfassen.';

revoke all on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                integer, integer, integer, boolean, integer, integer)
  from public, anon;
grant execute on function public.artikel_speichern(uuid, text, uuid, boolean, text, integer,
                                                   integer, integer, integer, boolean, integer, integer)
  to authenticated;

-- ---------------------------------------------------------------------------
-- public.wareneingang_buchen: Flaschen in Stueck (Spez 3.78).
-- ---------------------------------------------------------------------------
create or replace function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb,
  p_leergut_cent    integer default null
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
  insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, leergut_cent)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer, p_leergut_cent)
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

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- public.einkauf_beleg: zusaetzlich glaeser_je_flasche und Preis je Stueck
-- (Spez 3.78). preis_je_flasche_cent bleibt der Preis je Flasche: Bei einem
-- eingeschenkten Getraenk ist er nicht der Einkaufspreis am Getraenk, der gilt
-- je Glas und heisst hier preis_je_stueck_cent, mit demselben Ausdruck wie die
-- Fortschreibung in wareneingang_buchen.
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
           'leergut_cent', w.leergut_cent)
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
  'Stueck. Unbekannte Kennung: null.';

revoke all on function public.einkauf_beleg(uuid) from public, anon;
grant execute on function public.einkauf_beleg(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- public.v_bestellvorschlag: Bestellmenge in Flaschen eines eingeschenkten
-- Getraenks (Spez 3.78, F-24). Aus 20260911050000_v_bestellvorschlag.sql;
-- geaendert sind der Nenner der Rundung und die angehaengte Spalte.
--
-- Der Nenner ist gebinde_groesse * glaeser_je_flasche: Stueck je Einkaufs-
-- einheit. Bei Bier ist glaeser_je_flasche 1 und alles bleibt, wie es war; bei
-- einem eingeschenkten Getraenk ist gebinde_groesse 1
-- (artikel_eingeschenkt_ohne_kasten), und die Menge zaehlt Flaschen.
--
-- with (security_invoker = true) steht erneut da: create or replace view
-- setzt die Optionen der Sicht auf das, was in der Anweisung steht
-- (211_v_bestellvorschlag.sql prueft es).
-- ---------------------------------------------------------------------------
create or replace view public.v_bestellvorschlag
with (security_invoker = true) as
  select a.id              as artikel_id,
         a.bezeichnung,
         a.groesse,
         ab.menge           as bestand,
         a.mindestbestand,
         a.zielbestand,
         a.gebinde_groesse,
         (a.zielbestand >= a.mindestbestand and a.zielbestand > 0)
                            as stammdaten_gepflegt,
         case when a.zielbestand >= a.mindestbestand and a.zielbestand > 0
              then ceil((a.zielbestand - ab.menge)::numeric
                        / (a.gebinde_groesse * a.glaeser_je_flasche))::integer
         end                as bestellmenge_gebinde,
         a.glaeser_je_flasche
    from public.artikel a
    join public.artikel_bestand ab on ab.artikel_id = a.id
   where a.aktiv
     and ab.menge < a.mindestbestand;

comment on view public.v_bestellvorschlag is
  'Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (F-24). '
  'bestellmenge_gebinde ist NULL, wenn der Zielbestand nicht taugt; die Zeile '
  'erscheint dann trotzdem, weil "knapp" die wichtigere Aussage ist. '
  'Spez 3.78: bei einem eingeschenkten Getraenk zaehlt bestellmenge_gebinde Flaschen.';
