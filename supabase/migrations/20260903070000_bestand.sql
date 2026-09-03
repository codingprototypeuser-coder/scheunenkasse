-- ---------------------------------------------------------------------------
-- Bestand: bestand_bewegung, artikel_bestand, v_bestand_kontrolle
-- (F-31, F-35, F-36, N-03).
--
-- Diese Migration steht ABSICHTLICH am Ende der Schemareihe, obwohl der
-- Bestand fachlich frueh kommt: bestand_bewegung traegt drei nullbare
-- Fremdschluessel auf bon, wareneingang und inventur. Frueher angelegt
-- entstuende sie als Torso, den drei spaetere Migrationen nachflicken, und die
-- Bedingung "genau ein Beleg je Typ" liesse sich erst am Ende vollstaendig
-- formulieren.
--
-- Drei Entscheidungen:
--
--   ARTIKEL_BESTAND IST EINE TABELLE, KEINE SICHT. Realtime liest den WAL, und
--   Sichten haben keinen (N-03). Eine materialisierte Sicht ebenso wenig, plus
--   teurem Refresh. Bleibt: Tabelle mit after-insert-Trigger, O(1) je Bewegung,
--   im selben Commit.
--
--   DER ZAEHLER TRAEGT ABSOLUTWERTE. Verpasst ein Geraet ein Realtime-Ereignis,
--   korrigiert das naechste den Wert von selbst. Bei uebertragenen Deltas waere
--   ein verpasstes Ereignis dauerhaft falsch, bis jemand neu laedt — und
--   niemand merkte es.
--
--   DREI FREMDSCHLUESSEL STATT EINER referenz_id. Ein uuid ohne Fremdschluessel
--   kann auf nichts zeigen, ist nicht verknuepfbar und schuetzt nicht vor der
--   Doppelbuchung. Drei nullbare Spalten plus check liefern Integritaet,
--   Indizierbarkeit und je einen eindeutigen Index gegen die zweite Buchung
--   desselben Belegs.
--
-- WICHTIG FUER DIE SPERRREIHENFOLGE: Der Trigger unten nimmt je Bewegung eine
-- Zeilensperre auf artikel_bestand. Zwei Geraete, die dieselben zwei Artikel in
-- verschiedener Reihenfolge buchen, verklemmen sich. public.kassieren fuegt
-- seine Positionen deshalb NACH artikel_id SORTIERT ein — und nimmt vorher die
-- Sperre auf den Bonnummernzaehler. Eine ueberall gleiche Reihenfolge ist die
-- ganze Vorbeugung.
-- ---------------------------------------------------------------------------

create type public.bestand_typ as enum
  ('verkauf', 'storno', 'wareneingang', 'korrektur', 'inventur', 'schwund');

comment on type public.bestand_typ is
  'Art einer Bestandsbewegung (F-31). storno ist ein eigener Wert und kein '
  'positiver verkauf: Sonst saehe die Rueckbuchung in der Absatzrangliste '
  '(F-61) wie ein Verkauf aus.';

-- ---------------------------------------------------------------------------
-- bestand_bewegung — die einzige Quelle des Bestands (F-31).
-- ---------------------------------------------------------------------------

create table public.bestand_bewegung (
  id              uuid              primary key default gen_random_uuid(),
  artikel_id      uuid              not null references public.artikel (id) on delete restrict,
  menge           integer           not null,
  typ             public.bestand_typ not null,
  bon_id          uuid              references public.bon (id) on delete restrict,
  wareneingang_id uuid              references public.wareneingang (id) on delete restrict,
  inventur_id     uuid              references public.inventur (id) on delete restrict,
  nutzer_id       uuid              not null references public.nutzer_profil (id) on delete restrict,
  kommentar       text,
  -- Buchungszeitpunkt. Der fachliche Zeitpunkt steht am Beleg: kassiert_am am
  -- Bon, lieferdatum am Wareneingang, gezaehlt_am an der Inventur.
  erstellt_am     timestamptz       not null default now(),

  constraint bestand_bewegung_kommentar_laenge
    check (kommentar is null or length(kommentar) <= 500),

  -- Genau ein Beleg, und er passt zum Typ. Ein Verkauf ohne Bon waere eine
  -- Bestandsaenderung, die niemand einem Vorgang zuordnen kann.
  constraint bestand_bewegung_beleg_passt_zum_typ check (
    case typ
      when 'verkauf'      then bon_id is not null and wareneingang_id is null and inventur_id is null
      when 'storno'       then bon_id is not null and wareneingang_id is null and inventur_id is null
      when 'wareneingang' then bon_id is null and wareneingang_id is not null and inventur_id is null
      when 'inventur'     then bon_id is null and wareneingang_id is null and inventur_id is not null
      -- korrektur und schwund sind Handbuchungen ohne Beleg.
      else bon_id is null and wareneingang_id is null and inventur_id is null
    end
  ),

  -- Die Richtung folgt dem Typ. Ein Verkauf, der den Bestand erhoeht, waere
  -- ein Vorzeichenfehler in der RPC — hier faellt er auf, statt sich still in
  -- die Bestandshistorie zu schreiben.
  constraint bestand_bewegung_richtung check (
    case typ
      when 'verkauf'      then menge < 0
      when 'storno'       then menge > 0
      when 'wareneingang' then menge > 0
      when 'schwund'      then menge < 0
      -- korrektur und inventur duerfen in beide Richtungen gehen; 0 waere eine
      -- Buchung ueber nichts.
      else menge <> 0
    end
  ),

  -- Eine Handbuchung ohne Beleg wird erklaert. Sie ist die einzige
  -- Bestandsaenderung ohne Vorgang dahinter — genau die, die ein Pruefer
  -- zuerst ansieht.
  constraint bestand_bewegung_handbuchung_begruendet check (
    typ not in ('korrektur', 'schwund')
    or (kommentar is not null and length(btrim(kommentar)) >= 3)
  )
);

-- Doppelbuchungsschutz je Beleg: Ein Artikel wird je Bon, je Wareneingang und
-- je Inventur hoechstens einmal bebucht. Das ist die Zeile, die eine zweimal
-- ausgefuehrte RPC an der Datenbank scheitern laesst, statt sich auf ihre
-- eigene Idempotenz zu verlassen.
create unique index bestand_bewegung_je_bon_und_artikel
  on public.bestand_bewegung (bon_id, artikel_id) where bon_id is not null;
create unique index bestand_bewegung_je_wareneingang_und_artikel
  on public.bestand_bewegung (wareneingang_id, artikel_id) where wareneingang_id is not null;
create unique index bestand_bewegung_je_inventur_und_artikel
  on public.bestand_bewegung (inventur_id, artikel_id) where inventur_id is not null;

create index bestand_bewegung_artikel_id_idx  on public.bestand_bewegung (artikel_id);
create index bestand_bewegung_nutzer_id_idx   on public.bestand_bewegung (nutzer_id);
create index bestand_bewegung_erstellt_am_idx on public.bestand_bewegung (erstellt_am);

comment on table public.bestand_bewegung is
  'Einzige Quelle des Bestands (F-31). Die Summe der Bewegungen ist die '
  'Wahrheit; artikel_bestand ist ein mitlaufender Zaehler daraus.';

-- ---------------------------------------------------------------------------
-- artikel_bestand — der mitlaufende Zaehler.
--
-- Die einzige Tabelle des Projekts, die GEAENDERT wird, und deshalb die
-- einzige mit einem geaendert_am. Sie bekommt bewusst KEINEN
-- Unveraenderlichkeitstrigger: Ein Zaehler, der sich nicht aendern darf, waere
-- keiner. Ihre Integritaet haengt nicht an der Unveraenderlichkeit, sondern
-- daran, dass ausser dem Trigger niemand schreiben darf — und an
-- v_bestand_kontrolle, die sie gegen die Wahrheit nachrechnet.
-- ---------------------------------------------------------------------------

create table public.artikel_bestand (
  -- on delete CASCADE, als einzige Stelle im ganzen Schema. Der Zaehler ist
  -- abgeleitete Angabe und kein Beleg: Er darf mit seinem Artikel
  -- verschwinden. Mit restrict waere ein Artikel NIE loeschbar, denn der
  -- Trigger weiter unten legt zu JEDEM Artikel sofort eine Zeile an — auch zu
  -- dem, der nie verkauft wurde. F-34 will Artikel loeschbar halten, solange
  -- keine Bewegungen existieren; geschuetzt wird das von den restrict-Verweisen
  -- auf bestand_bewegung, bon_position und preisliste_position, nicht von hier.
  -- Ohne cascade bekaeme die Pflegemaske aus Etappe 4 beim Loeschen eines
  -- vertippten Artikels ein rohes englisches 23503 ueber artikel_bestand.
  artikel_id   uuid        primary key references public.artikel (id) on delete cascade,
  menge        integer     not null default 0,
  geaendert_am timestamptz not null default now()
);

comment on table public.artikel_bestand is
  'Mitlaufender Bestandszaehler je Artikel (F-30). Tabelle und nicht Sicht, '
  'weil Realtime den WAL liest und Sichten keinen haben (N-03). Geschrieben '
  'ausschliesslich vom Trigger auf bestand_bewegung.';

-- ---------------------------------------------------------------------------
-- Der Trigger, der beide zusammenhaelt.
--
-- AFTER INSERT genuegt, weil bestand_bewegung unveraenderlich ist: Es gibt
-- keinen update- oder delete-Pfad, der den Zaehler entzweien koennte.
-- ---------------------------------------------------------------------------

create or replace function private.fuehre_artikel_bestand_fort()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.artikel_bestand as ab (artikel_id, menge, geaendert_am)
  values (new.artikel_id, new.menge, pg_catalog.now())
  on conflict (artikel_id) do update
     set menge        = ab.menge + excluded.menge,
         geaendert_am = pg_catalog.now();
  return null;
end;
$$;

comment on function private.fuehre_artikel_bestand_fort() is
  'Schreibt jede Bestandsbewegung im selben Commit in den Zaehler fort (F-31). '
  'Nimmt dabei eine Zeilensperre je Artikel — die Sperrreihenfolge in '
  'public.kassieren haengt daran.';

revoke all on function private.fuehre_artikel_bestand_fort() from public, anon, authenticated;

create trigger bestand_bewegung_fortschreiben
  after insert on public.bestand_bewegung
  for each row execute function private.fuehre_artikel_bestand_fort();

-- ---------------------------------------------------------------------------
-- Jeder Artikel bekommt seine Bestandszeile sofort.
--
-- Ohne sie muesste jede Bestandsansicht mit einem Left Join arbeiten und
-- NULL als 0 lesen — und ein Artikel, der noch nie bewegt wurde, erzeugte
-- ueberhaupt kein Realtime-Ereignis, weil es keine Zeile gibt, die sich
-- aendern koennte.
-- ---------------------------------------------------------------------------

create or replace function private.lege_artikel_bestand_an()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.artikel_bestand (artikel_id, menge)
  values (new.id, 0)
  on conflict (artikel_id) do nothing;
  return null;
end;
$$;

revoke all on function private.lege_artikel_bestand_an() from public, anon, authenticated;

create trigger artikel_bestandszeile_anlegen
  after insert on public.artikel
  for each row execute function private.lege_artikel_bestand_an();

-- Nachziehen fuer die Artikel, die es vor dieser Migration schon gab.
insert into public.artikel_bestand (artikel_id, menge)
select a.id, 0 from public.artikel a
on conflict (artikel_id) do nothing;

-- ---------------------------------------------------------------------------
-- v_bestand_kontrolle (F-36) — der Zaehler gegen die Wahrheit.
--
-- security_invoker: Ohne das Attribut liefe die Sicht mit den Rechten ihres
-- Eigentuemers und umginge RLS still.
--
-- Der Rollen-Guard IM WHERE ist deshalb noetig und nicht ueberfluessig: Mit
-- security_invoker sieht ein Benutzer keine einzige bestand_bewegung, wohl
-- aber artikel und artikel_bestand. Der Left Join ergaebe fuer ihn
-- bewegung_menge = 0 und damit eine Abweichung in voller Hoehe des Bestands —
-- eine Sicht, die LEER ist, ist ehrlich; eine, die FALSCH rechnet, ist die
-- schlimmere Variante.
-- ---------------------------------------------------------------------------

create view public.v_bestand_kontrolle
with (security_invoker = true) as
select a.id                                   as artikel_id,
       a.bezeichnung,
       a.groesse,
       ab.menge                               as zaehler_menge,
       coalesce(sum(bb.menge), 0)             as bewegung_menge,
       ab.menge - coalesce(sum(bb.menge), 0)  as abweichung
  from public.artikel a
  join public.artikel_bestand ab on ab.artikel_id = a.id
  left join public.bestand_bewegung bb on bb.artikel_id = a.id
 where (select private.aktuelle_rolle()) >= 'verwalter'
 group by a.id, a.bezeichnung, a.groesse, ab.menge;

comment on view public.v_bestand_kontrolle is
  'Rechnet den Bestandszaehler gegen die Summe der Bewegungen nach (F-36). '
  'Gehoert sichtbar in die Verwaltung, nicht in ein Wartungsmenue, das nie '
  'jemand oeffnet. Der Rollen-Guard im WHERE haelt sie fuer die Rolle benutzer '
  'leer statt falsch.';

-- ---------------------------------------------------------------------------
-- Privilegien und RLS
-- ---------------------------------------------------------------------------

revoke all on table public.bestand_bewegung    from anon, authenticated;
revoke all on table public.artikel_bestand     from anon, authenticated;
revoke all on table public.v_bestand_kontrolle from anon, authenticated;

grant select (id, artikel_id, menge, typ, bon_id, wareneingang_id, inventur_id,
              nutzer_id, kommentar, erstellt_am)
  on table public.bestand_bewegung to authenticated;

grant select (artikel_id, menge, geaendert_am)
  on table public.artikel_bestand to authenticated;

-- Sichten fallen unter dieselbe Vorgabenaenderung wie Tabellen
-- (20260902150300_grundrechte.sql). Ohne dieses grant saehe sie niemand.
grant select on table public.v_bestand_kontrolle to authenticated;

alter table public.bestand_bewegung enable row level security;
alter table public.artikel_bestand  enable row level security;

-- Jeder mit gueltigem Profil sieht den BESTAND: Die Kasse markiert Artikel
-- unter Mindestbestand (F-32) und mit negativem Bestand (F-35), und beides
-- braucht die Zahl.
--
-- DIESE POLICY IST DIE VORAUSSETZUNG VON REALTIME. Supabase prueft jedes
-- WAL-Ereignis gegen die RLS des Abonnenten und VERWIRFT ES STILL, wenn keine
-- Policy es durchlaesst. Wer sie entfernt, bekommt keinen Fehler, sondern eine
-- Bestandsanzeige, die sich nie aktualisiert — die haeufigste Ursache fuer
-- "Realtime funktioniert nicht".
create policy artikel_bestand_lesen on public.artikel_bestand
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

comment on policy artikel_bestand_lesen on public.artikel_bestand is
  'Ohne diese Policy kaeme kein einziges Realtime-Ereignis an, und zwar '
  'geraeuschlos. Nicht entfernen.';

-- Die einzelnen BEWEGUNGEN dagegen sind Verwaltersache: Sie tragen bon_id und
-- verraten damit, wer wann was verkauft hat — fremder Umsatz, den Abschnitt 3
-- der Rolle benutzer nicht zugesteht.
create policy bestand_bewegung_lesen on public.bestand_bewegung
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

-- ---------------------------------------------------------------------------
-- Realtime (N-03).
--
-- replica identity full: Ohne sie enthaelt das WAL-Ereignis eines UPDATE nur
-- die Schluesselspalten der alten Zeile. Supabase braucht die vollstaendige
-- alte Zeile, um sie gegen die RLS des Abonnenten zu pruefen — sonst wird auch
-- ein erlaubtes Ereignis verworfen.
--
-- bon ist bewusst NICHT dabei: Ein Live-Bonverlauf ist nicht gefordert, und
-- die Zeilen enthielten fuer Benutzer nicht sichtbare fremde Umsaetze.
-- ---------------------------------------------------------------------------

alter table public.artikel_bestand           replica identity full;
alter table public.artikel                   replica identity full;
alter table public.preisliste                replica identity full;
alter table public.preisliste_uebersteuerung replica identity full;

alter publication supabase_realtime add table
  public.artikel_bestand,
  public.artikel,
  public.preisliste,
  public.preisliste_uebersteuerung;
