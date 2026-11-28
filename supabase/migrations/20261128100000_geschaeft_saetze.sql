-- ---------------------------------------------------------------------------
-- Die Saetze zum Geschaeft und zum Einkaufsdatum (Spezifikation 3.25,
-- Nachtrag 2 E).
--
-- Am Bildschirm heisst der Lieferant jetzt Geschaeft und das Lieferdatum
-- Einkaufsdatum. Zwei Funktionen reichen einen Satz unveraendert bis zum
-- Tresen durch, der das alte Wort nennt:
--   public.wareneingang_buchen (SK044, SK045)
--   public.kassenzettel_zuordnungen_speichern (SK044)
--
-- Die Rumpfe sind wortgleich kopiert aus
--   20261125140000_lieferung_packung.sql:28-268 (wareneingang_buchen) und
--   20261126100000_kassenzettel_zuordnung.sql:263-551
--   (kassenzettel_zuordnungen_speichern).
-- Geaendert sind ausschliesslich die zwei SK044-Zeilen und die SK045-Zeile;
-- bei der zweiten Funktion dazu create -> create or replace. Signatur, Guard,
-- security definer, set search_path = '', Fehlercodes und revoke/grant stehen
-- wie dort; die Signatur bleibt, damit in dev keine Ueberladung als Waise
-- zurueckbleibt. Alle uebrigen Saetze bleiben (N2-4).
-- Waechter: supabase/tests/210_rpc_wareneingang_buchen.sql,
-- 250_bildschirmwoerter.sql und 320_kassenzettel_zuordnung.sql.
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
           (e ->> 'gebinde_groesse')::integer    as gebinde_groesse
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
      raise exception 'Ein Getränk des Belegs ist unbekannt oder nicht mehr aktiv. Bitte den Beleg prüfen.'
        using errcode = 'SK043';
    end if;

    -- Die genannte Groesse schlaegt die Kastengroesse des Getraenks
    -- (Spez 3.15). Die Abfrage oben bleibt trotzdem stehen: Sie prueft
    -- Existenz und Aktivitaet und nimmt die Sperre.
    if v_pos.gebinde_groesse is not null then
      v_gebinde_groesse := v_pos.gebinde_groesse;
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

revoke all on function public.wareneingang_buchen(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.wareneingang_buchen(uuid, uuid, date, jsonb) to authenticated;

create or replace function public.kassenzettel_zuordnungen_speichern(
  p_lieferant_id uuid,
  p_merken       jsonb,
  p_vergessen    jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle     public.rolle;
  v_profil    uuid;
  v_artikel   uuid;
  v_gefunden  integer := 0;
  v_gemerkt   integer;
  v_vergessen integer;
begin
  -- 1. Guard, NULL zuerst.
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Merken von Kassenzetteln fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  -- 2. Form. Jede Bedingung, die werfen koennte, in eigener Anweisung (SQL
  --    sichert fuer or keine Auswertungsreihenfolge zu): erst die Arrays,
  --    dann ihre Laenge, dann die Elemente. Typen prueft jsonb_typeof, nie
  --    ein Cast; der wuerfe ein englisches 22P02.
  if p_merken is null or pg_catalog.jsonb_typeof(p_merken) <> 'array' then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if p_vergessen is null or pg_catalog.jsonb_typeof(p_vergessen) <> 'array' then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if pg_catalog.jsonb_array_length(p_merken) > 200
     or pg_catalog.jsonb_array_length(p_vergessen) > 200
  then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where pg_catalog.jsonb_typeof(e) <> 'object') then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Die drei Schluessel muessen DA sein. Diese Pruefung ist die einzige
  -- Wache gegen einen fehlenden Schluessel: Die Typpruefungen darunter
  -- behandeln einen fehlenden Schluessel wie JSON null (coalesce auf 'null',
  -- Vorbild 20261125140000_lieferung_packung.sql).
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where not (e ? 'zetteltext')
                 or not (e ? 'artikel_id')
                 or not (e ? 'gebinde_groesse')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- zetteltext: eine Zeichenkette, getrimmt 1 bis 200 Zeichen.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'zetteltext'), 'null') <> 'string'
                 or coalesce(pg_catalog.char_length(pg_catalog.btrim(e ->> 'zetteltext')), 0)
                    not between 1 and 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Der Schluessel hoechstens 200 Zeichen. Er kann laenger sein als der
  -- getrimmte Text, weil das scharfe S zu ss wird: 101 davon ergeben 202
  -- Zeichen, und ohne diese Pruefung schluege die Bedingung
  -- kassenzettel_zuordnung_schluessel_laenge mit einem rohen 23514 an. Ein
  -- null-Schluessel ergibt char_length null und faellt hier nicht auf; ihn
  -- meldet SK129-C. Fuer p_vergessen braucht es die Grenze nicht: Dort wird
  -- nur verglichen und geloescht, und ein zu langer Schluessel trifft keine
  -- Zeile.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where pg_catalog.char_length(private.kassenzettel_schluessel(
                      pg_catalog.btrim(e ->> 'zetteltext'))) > 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- artikel_id: null oder eine Zeichenkette mit dem uuid-Muster aus
  -- wareneingang_buchen (gross oder klein, deshalb !~*).
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') not in ('null', 'string')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') = 'string'
                     and coalesce(e ->> 'artikel_id', '') !~*
                           '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- gebinde_groesse: null oder eine JSON-Zahl mit dem Textmuster 1 bis 9999
  -- (schliesst 0, 10000 und 6.5 aus). Bei "immer weglassen" muss sie null
  -- sein, sonst schluege die Pruefbedingung mit einem rohen 23514 an.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_merken) e
              where coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') not in ('null', 'number')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') = 'number'
                     and coalesce(e ->> 'gebinde_groesse', '') !~ '^[1-9][0-9]{0,3}$')
                 or (coalesce(pg_catalog.jsonb_typeof(e -> 'artikel_id'), 'null') = 'null'
                     and coalesce(pg_catalog.jsonb_typeof(e -> 'gebinde_groesse'), 'null') <> 'null')) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- Vergessen: Zeichenketten, getrimmt 1 bis 200 Zeichen.
  if exists (select 1 from pg_catalog.jsonb_array_elements(p_vergessen) e
              where pg_catalog.jsonb_typeof(e) <> 'string') then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  if exists (select 1 from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert)
              where coalesce(pg_catalog.char_length(pg_catalog.btrim(t.wert)), 0)
                    not between 1 and 200) then
    raise exception 'Was gemerkt werden soll, ist unvollständig oder unzulässig. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- 3. Der Lieferant, gesperrt gegen ein gleichzeitiges Loeschen bis zum
  --    Ende der Transaktion. perform statt select: ein select ohne into
  --    waere in plpgsql 42601.
  perform 1 from public.lieferant l
   where l.id = p_lieferant_id
     and l.aktiv
     for key share;

  if not found then
    raise exception 'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'
      using errcode = 'SK044';
  end if;

  -- 4. Die Schluessel. Ab hier ist die Form geprueft, und die Casts in m
  --    sind sicher. Die Kennung wird gleich als uuid verglichen: Als Text
  --    waeren ...7a und ...7A zwei Getraenke.
  --
  --    SK129-C: Eine Zeile ohne einen Buchstaben oder eine Ziffer hat keinen
  --    Schluessel und laesst sich weder merken noch vergessen.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr)),
       v as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
           from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
       select 1 from m where m.schluessel is null
       union all
       select 1 from v where v.schluessel is null)
  then
    raise exception 'Eine Zeile ohne lesbaren Text lässt sich nicht merken. Bitte bei ihr das Häkchen „Merken“ entfernen.'
      using errcode = 'SK129';
  end if;

  --    SK129-D: Zwei Zeilen mit einem Schluessel, verschieden zugeordnet.
  --    Gezaehlt wird je Schluessel die Zahl verschiedener Paare aus Getraenk
  --    und Packungsgroesse, als Text mit coalesce. Ohne coalesce wird die
  --    Verkettung bei einem null selbst null, und count laesst sie aus: Aus
  --    (Getraenk, null) gegen (null, null), also "Cola" gegen "COLA immer
  --    weglassen", zaehlte count dann 0 statt 2, und der Konflikt fiele durch.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
       select 1 from m
        group by m.schluessel
       having pg_catalog.count(distinct coalesce(m.artikel_id::text, '-') || '/'
                                        || coalesce(m.gebinde_groesse::text, '-')) > 1)
  then
    raise exception 'Zwei Zeilen mit gleichem Text sollen verschieden gemerkt werden. Bitte beide gleich zuordnen oder bei einer das Häkchen „Merken“ entfernen.'
      using errcode = 'SK129';
  end if;

  --    SK129-E: derselbe Schluessel in beiden Listen.
  if exists (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr)),
       v as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
           from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
       select 1 from m join v on v.schluessel = m.schluessel)
  then
    raise exception 'Eine Zeile soll zugleich gemerkt und vergessen werden. Bitte den Kassenzettel erneut übernehmen.'
      using errcode = 'SK129';
  end if;

  -- 5. Die Getraenke, aktiv und gesperrt gegen ein gleichzeitiges Loeschen.
  --    Als SCHLEIFE nach Kennung sortiert, damit zwei Aufrufe dieselben
  --    Zeilen in derselben Reihenfolge sperren.
  for v_artikel in
    with m as (
      select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
             pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
             (e.wert ->> 'artikel_id')::uuid as artikel_id,
             (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
             e.nr
        from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
    select a.id
      from public.artikel a
     where a.id in (select m.artikel_id from m)
       and a.aktiv
     order by a.id
       for key share of a
  loop
    v_gefunden := v_gefunden + 1;
  end loop;

  if v_gefunden <> (
       with m as (
         select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
                pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
                (e.wert ->> 'artikel_id')::uuid as artikel_id,
                (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
                e.nr
           from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
       select pg_catalog.count(distinct m.artikel_id) from m)
  then
    raise exception 'Ein Getränk, das gemerkt werden soll, ist unbekannt oder nicht mehr aktiv. Bitte die Seite neu laden.'
      using errcode = 'SK043';
  end if;

  -- 6. Merken. distinct on, weil zwei gleich zugeordnete Zeilen mit einem
  --    Schluessel sonst dieselbe Zeile zweimal traefen (21000, "ON CONFLICT DO
  --    UPDATE command cannot affect row a second time"). Bei Gleichstand
  --    gewinnt die erste Zeile auf dem Zettel. row_count zaehlt angelegte und
  --    ueberschriebene Zeilen.
  with m as (
    select private.kassenzettel_schluessel(pg_catalog.btrim(e.wert ->> 'zetteltext')) as schluessel,
           pg_catalog.btrim(e.wert ->> 'zetteltext') as zetteltext,
           (e.wert ->> 'artikel_id')::uuid as artikel_id,
           (e.wert ->> 'gebinde_groesse')::integer as gebinde_groesse,
           e.nr
      from pg_catalog.jsonb_array_elements(p_merken) with ordinality as e(wert, nr))
  insert into public.kassenzettel_zuordnung
         (lieferant_id, schluessel, zetteltext, artikel_id, gebinde_groesse, nutzer_id)
  select distinct on (m.schluessel)
         p_lieferant_id, m.schluessel, m.zetteltext, m.artikel_id, m.gebinde_groesse, v_profil
    from m
   order by m.schluessel, m.nr
  on conflict (lieferant_id, schluessel) do update
     set zetteltext      = excluded.zetteltext,
         artikel_id      = excluded.artikel_id,
         gebinde_groesse = excluded.gebinde_groesse,
         nutzer_id       = excluded.nutzer_id;

  get diagnostics v_gemerkt = row_count;

  -- 7. Vergessen. Ein Text ohne gemerkte Zeile ist kein Fehler; die Zahl in
  --    der Antwort sagt, wie viele wirklich vergessen wurden.
  with v as (
    select private.kassenzettel_schluessel(pg_catalog.btrim(t.wert)) as schluessel
      from pg_catalog.jsonb_array_elements_text(p_vergessen) as t(wert))
  delete from public.kassenzettel_zuordnung z
   where z.lieferant_id = p_lieferant_id
     and z.schluessel in (select v.schluessel from v);

  get diagnostics v_vergessen = row_count;

  return pg_catalog.jsonb_build_object('gemerkt', v_gemerkt, 'vergessen', v_vergessen);
end;
$$;

revoke all on function public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb) to authenticated;
