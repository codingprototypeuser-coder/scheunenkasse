-- ---------------------------------------------------------------------------
-- Etappe 10: die drei fehlenden Stufen von private.aktive_preisliste (F-45),
-- plus die Schema-Luecke aus F-41 (Zeitfenster ODER Regel, nicht beides).
-- ---------------------------------------------------------------------------

alter table public.preisliste
  add constraint preisliste_zeitfenster_oder_regel
    check (gueltig_von is null and gueltig_bis is null or wiederholungsregel is null);

alter table public.preisliste
  add constraint preisliste_zeitfenster_beide_oder_keins
    check ((gueltig_von is null) = (gueltig_bis is null));

comment on constraint preisliste_zeitfenster_oder_regel on public.preisliste is
  'F-41: eine Sonderliste traegt hoechstens EINES von Zeitfenster oder '
  'Wiederholungsregel, nie beides — sonst waere unklar, welche Stufe der '
  'Aufloesung greift.';

comment on constraint preisliste_zeitfenster_beide_oder_keins on public.preisliste is
  'Ohne diese Bedingung liesse sich ein halbes Zeitfenster anlegen '
  '(gueltig_von gesetzt, gueltig_bis null), das Stufe 2 der Aufloesung nie '
  'traefe — eine Sonderliste, die niemals greift, faellt sonst niemandem auf.';

-- ---------------------------------------------------------------------------
-- private.aktive_preisliste: jetzt vollstaendig (F-45).
--
-- WIEDERHOLUNGSREGEL UND WALL-CLOCK-MINUTEN: "18:00 fuer 420 Minuten" ist am
-- Tresen eine Uhrzeitangabe ("bis 01:00"), keine Angabe verstrichener
-- Realzeit. Beide Fenstergrenzen werden deshalb ZUERST als NAIVE lokale
-- Zeitstempel gebildet (Kalendertag + Uhrzeit, dann Kalendertag + Uhrzeit +
-- Minuten — ganz ohne Zeitzone) und ERST DANACH je einzeln nach
-- Europe/Berlin konvertiert. Eine Wiederholungsregel behauptet damit auch in
-- der Umstellungsnacht immer dieselbe Uhrzeit als Ende, gleich wie viele
-- Realsekunden dazwischen liegen.
-- ---------------------------------------------------------------------------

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
    raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  return gefunden;
end;
$$;

comment on function private.aktive_preisliste(timestamptz) is
  'Welche Preisliste zu einem Zeitpunkt gilt (F-45), vollstaendig seit '
  'Etappe 10: Uebersteuerung, Zeitfenster, Wiederholungsregel, Standardliste '
  '— in dieser Reihenfolge. Weiterhin revoke all: nur preis_fuer, kassieren '
  'und bon_stornieren rufen sie intern.';

revoke all on function private.aktive_preisliste(timestamptz) from public, anon, authenticated;
