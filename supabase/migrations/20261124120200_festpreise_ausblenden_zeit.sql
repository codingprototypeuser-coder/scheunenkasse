-- ---------------------------------------------------------------------------
-- Ausblenden wirkt nur nach vorn, auch fuer spaet uebertragene Bons
-- (Spezifikation 3.1, Entwurf 2026-11-24, Abschnitt "Ausblenden wirkt nur
-- nach vorn"; Review von Task 2, Befund I-1).
--
-- DER FEHLER: private.festpreise_gruende (20261124120000) filterte auf allen
-- drei Stufen auf den HEUTIGEN Wert von p.aktiv, unabhaengig vom gefragten
-- Zeitpunkt. Nach dem Ausblenden lieferte aktive_preisliste deshalb auch fuer
-- einen Zeitpunkt VOR dem Ausblenden die Standardliste: Ein Bon, kassiert
-- 20:50, uebertragen 21:30, ausgeblendet 21:04, bekam SK013 statt des
-- Festpreises (N-05). Die Kommentare in 20261124120100 (Kopf von
-- festpreise_ausblenden: "Ein spaeter uebertragener Bon von vorher sieht sie
-- ueber seine Verkaufszeit noch") behaupteten das Gegenteil. Sie stimmten
-- nur fuer festpreise_beenden, dessen Beendung erst ab von wirkt; das
-- aktiv = false danach nahm den Rest rueckwirkend weg.
--
-- DIE KORREKTUR: Die Liste merkt sich, SEIT WANN sie ausgeblendet ist
-- (ausgeblendet_am), und die Preisermittlung fragt "war sie zum Zeitpunkt
-- schon ausgeblendet?" statt "ist sie heute ausgeblendet?".
--   - null:        eingeblendet (aktiv = true)
--   - Zeitpunkt:   ab da ausgeblendet; davor gilt sie, soweit ein Grund laeuft
--   - '-infinity': ausgeblendet seit jeher, gilt fuer keinen Zeitpunkt. So
--                  bleiben Listen, die vor dieser Migration schon ausgeblendet
--                  waren, und Listen, die ausgeblendet ANGELEGT werden, so
--                  wirkungslos wie bisher.
-- aktiv bleibt die Spalte, die Client und Policies lesen; die Bedingung
-- unten haelt beide Spalten deckungsgleich.
--
-- Einblenden loescht ausgeblendet_am. Damit gilt die Liste wieder fuer jeden
-- Zeitpunkt, an dem ein Grund laeuft, auch zwischen Aus- und Einblenden. Eine
-- noch laufende Anordnung lebt trotzdem nicht auf: festpreise_ausblenden hat
-- fuer sie eine Beendung angelegt.
-- ---------------------------------------------------------------------------

alter table public.preisliste add column ausgeblendet_am timestamptz;

comment on column public.preisliste.ausgeblendet_am is
  'Seit wann die Liste ausgeblendet ist; null = eingeblendet, -infinity = '
  'ausgeblendet seit jeher. Die Preisermittlung laesst sie nur fuer Zeitpunkte '
  'ab hier weg (Ausblenden wirkt nur nach vorn). Gesetzt vom Trigger '
  'preisliste_ausgeblendet_am und von festpreise_ausblenden.';

-- Bisher ausgeblendete Listen: seit jeher. Sie galten bisher fuer keinen
-- Zeitpunkt und tun es weiter nicht. geaendert_am bleibt dabei stehen: Das
-- Nachtragen ist keine Aenderung durch jemanden.
alter table public.preisliste disable trigger preisliste_geaendert_am;

update public.preisliste
   set ausgeblendet_am = '-infinity'
 where not aktiv;

alter table public.preisliste enable trigger preisliste_geaendert_am;

alter table public.preisliste
  add constraint preisliste_ausgeblendet_am_passt
    check (aktiv = (ausgeblendet_am is null));

comment on constraint preisliste_ausgeblendet_am_passt on public.preisliste is
  'aktiv und ausgeblendet_am sagen dasselbe: eingeblendet genau dann, wenn '
  'ausgeblendet_am null ist.';

-- Kein Spaltenrecht fuer authenticated auf ausgeblendet_am, weder schreibend
-- noch lesend: Der Client setzt nur aktiv, den Zeitpunkt setzt der Trigger.
-- (Die bestehenden Grants sind spaltenweise, eine neue Spalte bekommt keins.)

-- ---------------------------------------------------------------------------
-- private.preisliste_ausgeblendet_am(): der Zeitpunkt zum Wechsel von aktiv.
--
-- Damit ist auch der einfache Weg des Clients (update aktiv = false, etwa
-- ueber speicherePreisliste) nur nach vorn wirksam, nicht erst die RPC.
--   update true -> false, ausgeblendet_am nicht gesetzt: jetzt
--             (clock_timestamp: der Zeitpunkt der Anweisung, nicht der
--             Transaktionsbeginn)
--   update false -> true: null
--   insert mit aktiv = false: -infinity, eine ausgeblendet angelegte Liste
--             hat nie gegolten. Mit "jetzt" gaelte sie fuer nachgereichte
--             Bons aus einem vergangenen Zeitfenster.
-- Wer ausgeblendet_am selbst mitgibt (festpreise_ausblenden, postgres),
-- behaelt seinen Wert.
-- ---------------------------------------------------------------------------

create function private.preisliste_ausgeblendet_am()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not new.aktiv and new.ausgeblendet_am is null then
      new.ausgeblendet_am := '-infinity';
    end if;
    return new;
  end if;

  if old.aktiv and not new.aktiv and new.ausgeblendet_am is null then
    new.ausgeblendet_am := pg_catalog.clock_timestamp();
  elsif not old.aktiv and new.aktiv then
    new.ausgeblendet_am := null;
  end if;

  return new;
end;
$$;

revoke all on function private.preisliste_ausgeblendet_am() from public, anon, authenticated;

create trigger preisliste_ausgeblendet_am
  before insert or update of aktiv on public.preisliste
  for each row execute function private.preisliste_ausgeblendet_am();

-- ---------------------------------------------------------------------------
-- private.festpreise_gruende: juengste Fassung 20261124120000_festpreise_beendung.sql.
--
-- Einzige Aenderung: Auf allen drei Stufen steht statt p.aktiv jetzt
-- (p.aktiv or p_zeitpunkt < p.ausgeblendet_am). Eine Liste zaehlt fuer einen
-- Zeitpunkt, wenn sie eingeblendet ist oder erst danach ausgeblendet wurde.
-- Stufen, Filter, Beendungen und Rang sind unveraendert; die Erlaeuterung
-- dazu steht in 20261124120000.
-- ---------------------------------------------------------------------------

create or replace function private.festpreise_gruende(p_zeitpunkt timestamptz)
returns table (
  preisliste_id uuid,
  stufe         integer,
  beginn        timestamptz,
  ende          timestamptz,
  rang_erstellt timestamptz,
  rang_id       uuid
)
language sql
stable
set search_path = ''
as $$
  -- 1. Manuelle Uebersteuerung. Ziel-Sonderliste muss zum Zeitpunkt
  -- eingeblendet sein, sonst hinterliesse eine nachtraeglich ausgeblendete
  -- Liste eine tote Uebersteuerung, die niemand mehr aufloesen kann.
  select u.preisliste_id, 1, u.gilt_ab, u.gilt_bis, u.erstellt_am, u.id
    from public.preisliste_uebersteuerung u
    join public.preisliste p on p.id = u.preisliste_id
   where u.gilt_ab <= p_zeitpunkt and u.gilt_bis > p_zeitpunkt
     and (p.aktiv or p_zeitpunkt < p.ausgeblendet_am)
     and not exists (
           select 1
             from public.preisliste_beendung b
            where b.preisliste_id = u.preisliste_id
              and b.von <= p_zeitpunkt and b.bis > p_zeitpunkt
              and u.erstellt_am <= b.erstellt_am)

  union all

  -- 2. Absolutes Zeitfenster.
  select p.id, 2, p.gueltig_von, p.gueltig_bis, p.erstellt_am, p.id
    from public.preisliste p
   where (p.aktiv or p_zeitpunkt < p.ausgeblendet_am) and not p.ist_standard
     and p.gueltig_von <= p_zeitpunkt and p.gueltig_bis > p_zeitpunkt
     and not exists (
           select 1
             from public.preisliste_beendung b
            where b.preisliste_id = p.id
              and b.von <= p_zeitpunkt and b.bis > p_zeitpunkt)

  union all

  -- 3. Wiederholungsregel, geprueft gegen HEUTE und GESTERN in
  -- Europe/Berlin (der Blick auf genau einen Vortag genuegt, weil
  -- dauer_minuten <= 1440 das an der Formpruefung schon erzwingt).
  select f.preisliste_id, 3, f.fenster_beginn, f.fenster_ende, f.erstellt_am, f.preisliste_id
    from (
      select k.preisliste_id, k.erstellt_am,
             (k.lokal_beginn at time zone 'Europe/Berlin') as fenster_beginn,
             ((k.lokal_beginn + k.dauer_minuten * interval '1 minute') at time zone 'Europe/Berlin')
               as fenster_ende
        from (
          select p.id as preisliste_id,
                 p.erstellt_am,
                 (t.tag::timestamp + (p.wiederholungsregel ->> 'start')::interval) as lokal_beginn,
                 (p.wiederholungsregel ->> 'dauer_minuten')::integer as dauer_minuten
            from public.preisliste p
            cross join lateral (
              values ((p_zeitpunkt at time zone 'Europe/Berlin')::date),
                     ((p_zeitpunkt at time zone 'Europe/Berlin')::date - 1)
            ) as t(tag)
           where (p.aktiv or p_zeitpunkt < p.ausgeblendet_am) and not p.ist_standard
             and p.wiederholungsregel is not null
             and extract(isodow from t.tag)::integer = any(
                   array(select value::integer
                           from jsonb_array_elements_text(p.wiederholungsregel -> 'wochentage') as value)
                 )
        ) as k
    ) as f
   where p_zeitpunkt >= f.fenster_beginn and p_zeitpunkt < f.fenster_ende
     and not exists (
           select 1
             from public.preisliste_beendung b
            where b.preisliste_id = f.preisliste_id
              and b.von <= p_zeitpunkt and b.bis > p_zeitpunkt);
$$;

comment on function private.festpreise_gruende(timestamptz) is
  'Laufende Festpreis-Gruende zu einem Zeitpunkt (Anordnung, Zeitfenster, '
  'Wiederholung), ohne beendete und ohne Listen, die zu dem Zeitpunkt schon '
  'ausgeblendet waren. Gemeinsamer Kern von aktive_preisliste und '
  'festpreise_ende.';

revoke all on function private.festpreise_gruende(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.festpreise_ausblenden: juengste Fassung 20261124120100_festpreise_pflege_rpc.sql.
--
-- Ausblenden wirkt nur nach vorn, und zwar aus zwei Gruenden zusammen:
--   - ausgeblendet_am = v_jetzt: Fuer jeden Zeitpunkt VOR v_jetzt zaehlt die
--     Liste weiter. Ein Bon, der vorher kassiert und erst danach uebertragen
--     wird (N-05), bekommt den Festpreis. (Das behauptete der Kommentar in
--     20261124120100 schon, es stimmte aber erst mit dieser Spalte.)
--   - die Beendung [v_jetzt, ende) fuer einen laufenden Grund: Ohne sie lebte
--     beim Einblenden, das ausgeblendet_am loescht, eine noch laufende
--     Anordnung wieder auf, bei einer gerade ueberdeckten Liste auch erst,
--     sobald die juengere Anordnung einer anderen Liste endet.
-- Beides traegt denselben Zeitpunkt v_jetzt, gelesen unter der Sperre.
--
-- Eine schon ausgeblendete Liste bleibt unangetastet (where p.aktiv): Ein
-- neues ausgeblendet_am liesse sie fuer die Zeit seit dem ersten Ausblenden
-- rueckwirkend wieder gelten.
-- ---------------------------------------------------------------------------

create or replace function public.festpreise_ausblenden(p_preisliste_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rolle    public.rolle;
  v_profil   uuid;
  v_standard boolean;
  v_jetzt    timestamptz;
  v_bis      timestamptz;
begin
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Ausblenden von Festpreisen fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil := private.aktuelles_profil_id();

  select p.ist_standard into v_standard
    from public.preisliste p
   where p.id = p_preisliste_id
     for update;

  if not found then
    raise exception 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'
      using errcode = 'SK119';
  end if;

  if v_standard then
    raise exception 'Die Liste „Normale Preise“ lässt sich weder beenden noch ausblenden.'
      using errcode = 'SK118';
  end if;

  -- Erst unter der Sperre.
  v_jetzt := pg_catalog.clock_timestamp();

  -- null, wenn nichts laeuft, auch fuer eine schon ausgeblendete Liste.
  v_bis := private.festpreise_ende(p_preisliste_id, v_jetzt);

  if v_bis is not null then
    insert into public.preisliste_beendung (preisliste_id, von, bis, nutzer_id, erstellt_am)
    values (p_preisliste_id, v_jetzt, v_bis, v_profil, v_jetzt);
  end if;

  update public.preisliste p
     set aktiv = false,
         ausgeblendet_am = v_jetzt
   where p.id = p_preisliste_id
     and p.aktiv;
end;
$$;

comment on function public.festpreise_ausblenden(uuid) is
  'Blendet eine Festpreisliste ab jetzt aus (aktiv = false, ausgeblendet_am). '
  'Fuer fruehere Zeitpunkte gilt sie weiter; laeuft an ihr gerade ein Grund, '
  'legt sie zuerst eine Beendung an, damit Einblenden ihn nicht wiederbelebt.';

revoke all on function public.festpreise_ausblenden(uuid) from public, anon;
grant execute on function public.festpreise_ausblenden(uuid) to authenticated;
