-- ---------------------------------------------------------------------------
-- Festpreise beenden (Spezifikation 3.1, Entwurf
-- docs/superpowers/specs/2026-11-24-festpreise-pflegen-design.md, Ansatz A).
--
-- Eine Beendung ist ein eigener Eintrag [von, bis) und keine Aenderung an der
-- Anordnung oder an der Liste. Damit wirkt sie nur nach vorn: Ein Bon, der
-- vor von kassiert und erst danach uebertragen wird (N-05), fragt die
-- Preisermittlung mit seiner Verkaufszeit und bekommt den Festpreis. Und der
-- Verlauf behaelt beides, das geplante Ende und das Beenden.
--
-- Diese Migration legt die Tabelle an und zieht die Preisermittlung nach.
-- Geschrieben wird die Tabelle erst ueber festpreise_beenden und
-- festpreise_ausblenden (naechste Migration); authenticated bekommt auf ihr
-- kein einziges Privileg.
-- ---------------------------------------------------------------------------

create table public.preisliste_beendung (
  id            uuid        primary key default gen_random_uuid(),
  preisliste_id uuid        not null references public.preisliste (id) on delete restrict,
  -- Zeitpunkt des Beendens. festpreise_beenden setzt ihn unter der Sperre
  -- mit clock_timestamp(), nicht mit now().
  von           timestamptz not null,
  -- Das spaeteste Ende aller Gruende, aus denen die Liste zu von galt
  -- (private.festpreise_ende). So greift danach kein anderer Grund derselben
  -- Liste sofort wieder.
  bis           timestamptz not null,
  -- Wer beendet hat. on delete restrict wie bei preisliste_uebersteuerung:
  -- Der Verlauf ohne den Namen waere wertlos.
  nutzer_id     uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Mass fuer "spaeter eingeschaltet": Eine Anordnung mit juengerem
  -- erstellt_am schlaegt die Beendung (siehe festpreise_gruende).
  erstellt_am   timestamptz not null default now(),

  constraint preisliste_beendung_vorwaerts
    check (bis > von)
);

-- Der Zugriffspfad der Preisermittlung: Gibt es fuer diese Liste eine
-- Beendung, die den Zeitpunkt enthaelt? Zugleich der Index fuer den
-- Fremdschluessel auf preisliste.
create index preisliste_beendung_zeit_idx
  on public.preisliste_beendung (preisliste_id, von, bis);

create index preisliste_beendung_nutzer_id_idx
  on public.preisliste_beendung (nutzer_id);

comment on table public.preisliste_beendung is
  'Vorzeitiges Ende laufender Festpreise, [von, bis). Wirkt nur nach vorn und '
  'aendert keine Anordnung. Unveraenderlich (SK090); geschrieben nur ueber '
  'festpreise_beenden und festpreise_ausblenden.';

-- RLS an und KEINE Policy: Gelesen wird ueber eine Funktion mit eigenem
-- Guard, die die Namen mitliefert (fremde Namen nie per Einbettung von
-- nutzer_profil). Ohne Privileg kommt authenticated ohnehin nicht heran; RLS
-- ist die zweite Schicht, falls ein spaeteres grant sie vergisst.
alter table public.preisliste_beendung enable row level security;

revoke all on table public.preisliste_beendung from anon, authenticated;

-- Unveraenderlich wie die Buchungstabellen: Eine Beendung hat nichts, was
-- sich je aendern duerfte (anders als preisliste_uebersteuerung, die bewusst
-- draussen blieb). Die Trigger einzeln, weil die Schleife aus
-- 20260903080000_unveraenderlichkeit.sql schon gelaufen ist; die Menge prueft
-- supabase/tests/080_unveraenderlichkeit.sql. Der truncate-Trigger ist nicht
-- optional: truncate geht an Zeilentriggern und an RLS vorbei.
create trigger preisliste_beendung_unveraenderlich
  before update or delete on public.preisliste_beendung
  for each row execute function private.verweigere_aenderung();

create trigger preisliste_beendung_kein_truncate
  before truncate on public.preisliste_beendung
  for each statement execute function private.verweigere_aenderung();

-- ---------------------------------------------------------------------------
-- private.festpreise_gruende(p_zeitpunkt): die laufenden Festpreis-Gruende.
--
-- Der gemeinsame Kern von aktive_preisliste, festpreise_ende und (ueber
-- beide) aktuelle_preisliste. Je Grund eine Zeile, nur fuer aktive Listen:
--   Stufe 1  Anordnung (preisliste_uebersteuerung), beginn/ende = gilt_ab/gilt_bis,
--            Rang = erstellt_am und id der ANORDNUNG
--   Stufe 2  Zeitfenster der Liste, beginn/ende = gueltig_von/gueltig_bis,
--            Rang = erstellt_am und id der LISTE
--   Stufe 3  Durchgang der Wiederholung, Fenster wie bisher aus Heute und
--            Vortag berechnet, Rang = erstellt_am und id der LISTE
-- Die Filter je Stufe sind die der Vorgaengerfassung von aktive_preisliste
-- (20261124090300_woerter_preise.sql), unveraendert: Stufe 1 laesst auch eine
-- Anordnung auf die Standardliste zu, die Stufen 2 und 3 nicht.
--
-- Neu ist der Beendungsfilter. Eine Beendung derselben Liste deckt den
-- Zeitpunkt, wenn von <= p_zeitpunkt < bis.
--   Stufe 1: Die Anordnung entfaellt nur, wenn sie NICHT juenger ist als die
--            Beendung (u.erstellt_am <= b.erstellt_am). Wer versehentlich
--            beendet, schaltet einfach wieder ein, und das gilt sofort.
--   Stufen 2 und 3: entfallen bei jeder deckenden Beendung, bis bis. Name
--            oder Zeit zu aendern belebt sie nicht (geaendert_am taugt nicht
--            als Mass, ein Umbenennen setzt es auch).
--
-- language sql und nicht plpgsql: In plpgsql kollidierten die OUT-Spalten
-- (preisliste_id) mit gleichnamigen Spalten im Rumpf, und das fiele erst zur
-- Laufzeit auf (42702). Kein security definer, wie aktive_preisliste: Sie
-- laeuft mit den Rechten ihrer Aufrufer, und das sind ausschliesslich
-- security-definer-Funktionen.
-- ---------------------------------------------------------------------------

create function private.festpreise_gruende(p_zeitpunkt timestamptz)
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
  -- 1. Manuelle Uebersteuerung. Ziel-Sonderliste muss aktiv sein, sonst
  -- hinterliesse eine nachtraeglich deaktivierte Liste eine tote
  -- Uebersteuerung, die niemand mehr aufloesen kann.
  select u.preisliste_id, 1, u.gilt_ab, u.gilt_bis, u.erstellt_am, u.id
    from public.preisliste_uebersteuerung u
    join public.preisliste p on p.id = u.preisliste_id
   where u.gilt_ab <= p_zeitpunkt and u.gilt_bis > p_zeitpunkt
     and p.aktiv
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
   where p.aktiv and not p.ist_standard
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
           where p.aktiv and not p.ist_standard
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
  'Wiederholung), ohne beendete. Gemeinsamer Kern von aktive_preisliste und '
  'festpreise_ende.';

revoke all on function private.festpreise_gruende(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- private.aktive_preisliste: juengste Fassung 20261124090300_woerter_preise.sql.
--
-- Signatur, Fehlersatz und Sicherheitsmodus unveraendert (kein security
-- definer, wie in der Vorgaengerfassung). Die drei Festpreis-Stufen liest sie
-- jetzt aus festpreise_gruende; die Rangfolge ist dieselbe wie vorher, nur in
-- einer Sortierung statt in drei Abfragen:
--   stufe            Uebersteuerung schlaegt Fenster schlaegt Regel (F-45)
--   beginn desc      je Stufe sticht der juengere Beginn (Entscheidung 4,
--                    Ergaenzung 1.5): gilt_ab, gueltig_von, Fensterbeginn
--   rang_erstellt,   Gleichstand: spaeteres erstellt_am, dann groessere id.
--   rang_id desc     Die Ordnung ist VOLLSTAENDIG, sonst ist
--                    "deterministisch" nur eine Behauptung.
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
  -- 1. bis 3.: Uebersteuerung, Zeitfenster, Wiederholungsregel, jeweils ohne
  -- beendete Gruende (private.festpreise_gruende).
  select g.preisliste_id into gefunden
    from private.festpreise_gruende(p_zeitpunkt) g
   order by g.stufe, g.beginn desc, g.rang_erstellt desc, g.rang_id desc
   limit 1;

  if found then
    return gefunden;
  end if;

  -- 4. Standardliste. Sie ist nie beendet.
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

-- ---------------------------------------------------------------------------
-- private.festpreise_ende(p_preisliste_id, p_zeitpunkt): bis wann gelten die
-- Festpreise dieser Liste aus den Gruenden, die JETZT laufen?
--
-- Das spaeteste Ende aller laufenden Gruende der Liste, null wenn keiner
-- laeuft. Die Rechnung steht hier genau einmal: festpreise_beenden und
-- festpreise_ausblenden nehmen sie als bis der Beendung, aktuelle_preisliste
-- zeigt sie als gilt_bis.
-- ---------------------------------------------------------------------------

create function private.festpreise_ende(p_preisliste_id uuid, p_zeitpunkt timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select max(g.ende)
    from private.festpreise_gruende(p_zeitpunkt) g
   where g.preisliste_id = p_preisliste_id;
$$;

comment on function private.festpreise_ende(uuid, timestamptz) is
  'Spaetestes Ende der laufenden Festpreis-Gruende einer Liste, null ohne '
  'laufenden Grund.';

revoke all on function private.festpreise_ende(uuid, timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- public.aktuelle_preisliste(): juengste Fassung 20260912010000_sonderlisten_pflege.sql.
--
-- Neu ist die Spalte gilt_bis, damit die Kasse "Eingeschaltet bis ..."
-- zeigen kann. Ein geaenderter Rueckgabetyp verlangt drop und create;
-- Kommentar, revoke und grant stehen deshalb erneut da. Kein anderes Objekt
-- haengt an der Funktion (pg_depend in dev vor dem Push gemessen).
--
-- Bei der Standardliste ausdruecklich null, auch wenn sie ueber eine
-- Anordnung eingeschaltet ist: Sie endet nie, danach gilt sie weiter.
--
-- EIGENER GUARD, weil security definer die Policy preisliste_lesen sonst
-- still umginge. STABLE: sie liest, sie schreibt nicht.
-- ---------------------------------------------------------------------------

drop function public.aktuelle_preisliste();

create function public.aktuelle_preisliste()
returns table (id uuid, bezeichnung text, ist_standard boolean, gilt_bis timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.aktuelle_rolle() is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  return query
    select p.id, p.bezeichnung, p.ist_standard,
           case when p.ist_standard then null
                else private.festpreise_ende(p.id, pg_catalog.now())
           end
      from public.preisliste p
     where p.id = private.aktive_preisliste(pg_catalog.now());
end;
$$;

comment on function public.aktuelle_preisliste() is
  'Die gerade aktive Preisliste (F-15). Eigener Guard: security definer '
  'umgeht sonst still die Policy preisliste_lesen.';

revoke all on function public.aktuelle_preisliste() from public, anon;
grant execute on function public.aktuelle_preisliste() to authenticated;
