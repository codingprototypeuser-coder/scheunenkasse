-- ---------------------------------------------------------------------------
-- Einfache Woerter: Preisaufloesung und der Name der Standardliste.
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
-- aktive_preisliste und preis_fuer sind bewusst KEIN security definer (wie in
-- ihrer juengsten Fassung); sie laufen mit den Rechten des Aufrufers.
-- ---------------------------------------------------------------------------

-- private.aktive_preisliste: juengste Fassung 20260911233255_aktive_preisliste_sonderlisten.sql.
create or replace function private.aktive_preisliste(p_zeitpunkt timestamptz)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden uuid;
begin
  -- 1. Manuelle Uebersteuerung. Ziel-Sonderliste muss aktiv sein — sonst
  -- hinterliesse eine nachtraeglich deaktivierte Liste eine tote
  -- Uebersteuerung, die niemand mehr aufloesen kann.
  select u.preisliste_id into gefunden
    from public.preisliste_uebersteuerung u
    join public.preisliste p on p.id = u.preisliste_id
   where u.gilt_ab <= p_zeitpunkt and u.gilt_bis > p_zeitpunkt
     and p.aktiv
   order by u.gilt_ab desc, u.erstellt_am desc, u.id desc
   limit 1;
  if found then
    return gefunden;
  end if;

  -- 2. Absolutes Zeitfenster. Bei Ueberschneidung sticht die juengere
  -- Anordnung die aeltere (Ergaenzung der Spezifikation, siehe Entwurf).
  select p.id into gefunden
    from public.preisliste p
   where p.aktiv and not p.ist_standard
     and p.gueltig_von <= p_zeitpunkt and p.gueltig_bis > p_zeitpunkt
   order by p.gueltig_von desc, p.erstellt_am desc, p.id desc
   limit 1;
  if found then
    return gefunden;
  end if;

  -- 3. Wiederholungsregel, geprueft gegen HEUTE und GESTERN in
  -- Europe/Berlin (der Blick auf genau einen Vortag genuegt, weil
  -- dauer_minuten <= 1440 das an der Formpruefung schon erzwingt).
  with kandidaten as (
    select p.id as preisliste_id,
           p.erstellt_am,
           (t.tag::timestamp + (p.wiederholungsregel ->> 'start')::interval) as lokal_beginn,
           (p.wiederholungsregel ->> 'dauer_minuten')::integer as dauer_minuten
      from public.preisliste p
      cross join lateral (
        values ((p_zeitpunkt at time zone 'Europe/Berlin')::date),
               ((p_zeitpunkt at time zone 'Europe/Berlin')::date - 1)
      ) as t(tag)
     where p.aktiv and not p.ist_standard
       and p.wiederholungsregel is not null
       and extract(isodow from t.tag)::integer = any(
             array(select value::integer
                     from jsonb_array_elements_text(p.wiederholungsregel -> 'wochentage') as value)
           )
  ),
  fenster as (
    select preisliste_id, erstellt_am,
           (lokal_beginn at time zone 'Europe/Berlin') as fenster_beginn,
           ((lokal_beginn + dauer_minuten * interval '1 minute') at time zone 'Europe/Berlin')
             as fenster_ende
      from kandidaten
  )
  select preisliste_id into gefunden
    from fenster
   where p_zeitpunkt >= fenster_beginn and p_zeitpunkt < fenster_ende
   order by fenster_beginn desc, erstellt_am desc, preisliste_id desc
   limit 1;

  if found then
    return gefunden;
  end if;

  -- 4. Standardliste.
  select p.id into gefunden
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  return gefunden;
end;
$$;

revoke all on function private.aktive_preisliste(timestamptz) from public, anon, authenticated;

-- private.preis_fuer: juengste Fassung 20260908010000_rpc_bon_stornieren.sql.
create or replace function private.preis_fuer(
  p_artikel_id    uuid,
  p_preisliste_id uuid,
  p_zeitpunkt     timestamptz
)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden integer;
  standard uuid;
begin
  -- Der letzte Preisstand VOR dem Zeitpunkt, nicht der neueste ueberhaupt.
  -- Genau dafuer ist preisliste_position zeitlich gefuehrt (F-44), und genau
  -- diese Abfrage bedient der eindeutige Index
  -- (preisliste_id, artikel_id, gueltig_ab) ohne einen einzigen Sortierschritt.
  select pp.preis_cent into gefunden
    from public.preisliste_position pp
   where pp.preisliste_id = p_preisliste_id
     and pp.artikel_id    = p_artikel_id
     and pp.gueltig_ab   <= p_zeitpunkt
   order by pp.gueltig_ab desc
   limit 1;

  -- FOUND und nicht "gefunden is not null": Ein Preis von 0 ist ein PREIS —
  -- das Freigetraenk fuer die Helfer. Wer hier auf NULL prueft, wirft mitten
  -- im Betrieb ein SK021 fuer einen Artikel, dessen Preis sauber gepflegt ist.
  if found then
    return gefunden;
  end if;

  -- F-42: Eine Sonderliste muss nicht alle Artikel fuehren. Fuer die nicht
  -- enthaltenen gilt der Standardpreis — nicht "kein Preis". Ohne diesen
  -- Rueckfall muesste jede Sonderliste vollstaendig gepflegt werden, und ein
  -- neu angelegter Artikel waere waehrend jedes Fests unverkaeuflich.
  select p.id into standard
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Liste „Normale Preise“ hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  if standard is distinct from p_preisliste_id then
    select pp.preis_cent into gefunden
      from public.preisliste_position pp
     where pp.preisliste_id = standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= p_zeitpunkt
     order by pp.gueltig_ab desc
     limit 1;

    if found then
      return gefunden;
    end if;
  end if;

  -- Der Satz muss am Tresen etwas taugen, und dazu gehoert der Artikelname:
  -- "kein Preis hinterlegt" ohne zu sagen wofuer, bei achtzig Kacheln, ist
  -- keine Hilfe.
  raise exception 'Für „%“ ist zum Verkaufszeitpunkt kein Preis hinterlegt. Bitte einen Preis in der Liste „Normale Preise“ eintragen.',
                  coalesce((select a.bezeichnung from public.artikel a where a.id = p_artikel_id),
                           'dieses Getränk')
    using errcode = 'SK021';
end;
$$;

revoke all on function private.preis_fuer(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Die Standardliste heisst am Bildschirm "Normale Preise" (Spezifikation 3.0,
-- einzige Datenaenderung der Etappe). Sie ist eine Einstellung, keine
-- Buchung: Auf public.preisliste liegt nur der Trigger, der geaendert_am
-- fortschreibt, kein Unveraenderlichkeitstrigger. Gespeicherte Monatsberichte
-- behalten den Namen, den sie damals hatten.
--
-- Die Bedingung auf die alte Bezeichnung macht den Schritt wiederholbar und
-- laesst einen von Hand vergebenen anderen Namen stehen. Die Kennung der
-- Aussaat (44444444-...-000000000001) bleibt.
-- ---------------------------------------------------------------------------

update public.preisliste
   set bezeichnung = 'Normale Preise'
 where ist_standard
   and bezeichnung = 'Standardpreise';
