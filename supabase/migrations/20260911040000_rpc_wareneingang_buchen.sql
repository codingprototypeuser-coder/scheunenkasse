-- ---------------------------------------------------------------------------
-- Wareneingang buchen (F-20, F-21; Etappe 9).
--
-- DIE TABELLEN STEHEN SEIT ETAPPE 3 OHNE SCHREIBWEG. 20260903040000_einkauf.sql
-- sagt es im Kopf: geschrieben werde "in Etappe 9 durch eine
-- security-definer-RPC mit Verwalter-Guard". Das ist diese Datei.
--
-- DER ANKER STEHT VOR JEDER DATENPRUEFUNG, und zusaetzlich gibt es den
-- schnellen Weg. bestand_korrigieren kam mit dem sicheren Weg allein aus, weil
-- sein Kopfsatz keinen Fremdschluessel traegt, der sich zwischen zwei
-- Versuchen aendern koennte. Der Wareneingang traegt einen: lieferant_id.
-- Wird er zwischen Buchung und Wiederholung deaktiviert, bekaeme der Client
-- SK044 statt bereits_gebucht = true, hielte das fuer eine dauerhafte
-- Ablehnung und buchte unter NEUER Kennung ein zweites Mal — der Bestand
-- stuende doppelt. Dieselbe Gefahr, die 20260904080000 an seinem Vorgaenger
-- nachgebessert hat.
--
-- DIE FORTSCHREIBUNG DES EINSTANDSPREISES HAT ZWEI SPERREN (F-21):
--   1. Preis je Einheit 0 schreibt NICHT fort. Der Spaltenkommentar von
--      artikel.einkaufspreis_cent sagt: NULL heisst unbekannt, eine 0 ergaebe
--      im Rohertrag den vollen Umsatz als Gewinn (F-62). Der Schaden waere
--      unheilbar, weil kassieren den Wert in bon_position einfriert und die
--      Tabelle unveraenderlich ist. Betroffen sind die Gutschriftzeile ueber
--      0,00 und der leise Fall round(11/24).
--   2. Ein nachgetragener AELTERER Lieferschein schreibt nicht rueckwaerts.
--      F-21 sagt "ab jetzt".
--
-- DIE SUMME STEHT VOR DEM KOPF-INSERT FEST. Die aufgeschobenen Trigger aus
-- einkauf.sql pruefen summe_cent gegen die Positionen und fallen erst beim
-- COMMIT; die Funktion kann sie nicht fangen.
--
-- Fehlercodes dieser Migration:
--   SK042  Auftrag unbrauchbar: Form, Anzahl, Preis, Artikelkennung,
--          fehlende Belegkennung, doppelter Artikel
--   SK043  Ein genannter Artikel ist unbekannt oder deaktiviert
--   SK044  Der Lieferant ist unbekannt oder deaktiviert
--   SK045  Das Lieferdatum ist unplausibel
--   SK046  Die Belegsumme ist unplausibel hoch
--   SK047  Der Beleg ist gleichzeitig entstanden, war danach aber nicht lesbar
-- ---------------------------------------------------------------------------

create or replace function public.wareneingang_buchen(
  p_wareneingang_id uuid,
  p_lieferant_id    uuid,
  p_lieferdatum     date,
  p_positionen      jsonb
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
  v_preis_je_einheit integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();
  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;
  if v_rolle < 'verwalter' then
    raise exception 'Für das Buchen von Wareneingängen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;
  v_profil := private.aktuelles_profil_id();

  -- 2. Die Kennung, in EIGENER Anweisung: on conflict faengt NOT NULL nicht,
  --    Postgres prueft es vorher und lieferte ein englisches 23502.
  if p_wareneingang_id is null then
    raise exception 'Der Wareneingang hat keine Kennung. Bitte den Beleg erneut buchen.'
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
    raise exception 'Der Wareneingang hat keine Positionen. Bitte mindestens eine Position erfassen.'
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
    raise exception 'Eine Position des Belegs ist unvollständig oder unzulässig. Bitte Artikel, Anzahl und Preis prüfen.'
      using errcode = 'SK042';
  end if;

  -- 4. Doppelter Artikel, auf dem GECASTETEN Wert. Als Text waeren ...7a und
  --    ...7A zwei Werte, als uuid einer — der eindeutige Index kaeme sonst als
  --    rohes 23505 heraus.
  if (select count(distinct (e ->> 'artikel_id')::uuid)
        from jsonb_array_elements(p_positionen) e) <> jsonb_array_length(p_positionen)
  then
    raise exception 'Ein Artikel steht zweimal auf dem Beleg. Bitte die Positionen zusammenfassen.'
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
    raise exception 'Der Lieferant ist unbekannt oder nicht mehr aktiv. Bitte einen anderen wählen.'
      using errcode = 'SK044';
  end if;

  v_heute := (pg_catalog.now() at time zone 'Europe/Berlin')::date;
  if p_lieferdatum is null
     or p_lieferdatum > v_heute
     or p_lieferdatum < v_heute - interval '1 year'
  then
    raise exception 'Das Lieferdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'
      using errcode = 'SK045';
  end if;

  -- 8. Der sichere Weg. do nothing WARTET auf einen gleichzeitigen Zwilling
  --    und sieht ihn danach — anders als select-dann-insert.
  insert into public.wareneingang (id, lieferant_id, nutzer_id, lieferdatum, summe_cent)
  values (p_wareneingang_id, p_lieferant_id, v_profil, p_lieferdatum, v_summe::integer)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_bestehend
      from public.wareneingang w
     where w.id = p_wareneingang_id;

    -- Ohne diesen Ast truege die Antwort lauter NULL bei bereits_gebucht =
    -- true, und der Client loeschte laut Vertrag seinen lokalen Beleg.
    if not found then
      raise exception 'Der Wareneingang konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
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
  for v_pos in
    select (e ->> 'artikel_id')::uuid            as artikel_id,
           (e ->> 'anzahl_gebinde')::integer     as anzahl_gebinde,
           (e ->> 'preis_je_gebinde_cent')::integer as preis_je_gebinde_cent
      from jsonb_array_elements(p_positionen) e
     order by 1
  loop
    -- Existenz, Aktivitaet, Schnappschuss und Sperre in einer Anweisung.
    -- for no key update ist die Stufe, die das spaetere update ohnehin naehme;
    -- sie laesst jeden gleichzeitigen Verkauf durch, weil dessen insert in
    -- bon_position auf artikel nur for key share nimmt und for no key update
    -- damit nicht konfligiert (siehe
    -- 20260904070000_rpc_artikel_loeschen_sperre.sql:15-19).
    select a.gebinde_groesse into v_gebinde_groesse
      from public.artikel a
     where a.id = v_pos.artikel_id and a.aktiv
       for no key update;

    if not found then
      raise exception 'Ein Artikel des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    insert into public.wareneingang_position
      (wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse, preis_je_gebinde_cent)
    values (p_wareneingang_id, v_pos.artikel_id, v_pos.anzahl_gebinde,
            v_gebinde_groesse, v_pos.preis_je_gebinde_cent);

    -- artikel_bestand fasst die Funktion nie an — das schreibt der Trigger
    -- private.fuehre_artikel_bestand_fort(), und genau er nimmt die
    -- Zeilensperre, an der die Sperrreihenfolge haengt.
    insert into public.bestand_bewegung
      (artikel_id, menge, typ, wareneingang_id, nutzer_id)
    values (v_pos.artikel_id,
            v_pos.anzahl_gebinde * v_gebinde_groesse,
            'wareneingang', p_wareneingang_id, v_profil);

    -- Die Fortschreibung mit ihren zwei Sperren (F-21).
    v_preis_je_einheit := round(v_pos.preis_je_gebinde_cent::numeric / v_gebinde_groesse);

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

comment on function public.wareneingang_buchen(uuid, uuid, date, jsonb) is
  'Bucht einen Wareneingang (F-20): schreibt Beleg und Positionen, erhoeht den '
  'Bestand um anzahl_gebinde mal gebinde_groesse und schreibt den '
  'Einstandspreis je Einheit am Artikel fort (F-21). Idempotent ueber die '
  'Client-Kennung. Verwalter-Guard.';

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb) to authenticated;
