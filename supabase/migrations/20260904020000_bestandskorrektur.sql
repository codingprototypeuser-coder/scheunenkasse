-- ---------------------------------------------------------------------------
-- Der Kopfsatz einer Bestandskorrektur (Etappe 4).
--
-- WARUM ES IHN GIBT, und das ist die wichtigste Zeile dieser Datei: Er traegt
-- die Idempotenz von public.bestand_korrigieren. Eine blosse Kennung an der
-- Bewegung genuegte NICHT — bestand_bewegung_richtung verlangt fuer korrektur
-- ein menge <> 0, eine Differenz von 0 erzeugt also gar keine Zeile, und ein
-- korrekt gezaehlter Artikel hinterlaesst nichts, woran ein
-- Wiederholungsversuch scheitern koennte. Wird zwischen Zeitueberschreitung
-- und Wiederholung eine Flasche verkauft, rechnete der zweite Lauf eine
-- Differenz von +1 aus und buchte sie — der Verkauf waere stillschweigend
-- weggerechnet.
--
-- Deshalb dasselbe Muster wie beim Bon: Der KOPFSATZ traegt die Idempotenz
-- (insert ... on conflict (id) do nothing plus row_count), der eindeutige
-- Index ist nur die Rueckfallebene.
-- ---------------------------------------------------------------------------

create table public.bestandskorrektur (
  -- KEINE Vorgabe. Die Kennung kommt vom Geraet (N-04) und ist der ganze
  -- Grund fuer diese Tabelle.
  id          uuid        primary key,
  nutzer_id   uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Der Kommentar sitzt am Vorgang und nicht mehr an jeder einzelnen Bewegung:
  -- "Anfangsbestand nach der Einrichtung" gilt fuer alle dreissig Zeilen.
  kommentar   text        not null,
  erstellt_am timestamptz not null default now(),

  constraint bestandskorrektur_kommentar_gefuellt
    check (length(btrim(kommentar)) >= 3 and length(kommentar) <= 500)
);

create index bestandskorrektur_nutzer_id_idx on public.bestandskorrektur (nutzer_id);

comment on table public.bestandskorrektur is
  'Kopfsatz einer Zaehlung oder Bestandskorrektur (F-31). Traegt die Idempotenz '
  'von public.bestand_korrigieren, so wie bon sie fuer kassieren traegt.';

-- ---------------------------------------------------------------------------
-- Der Verweis von der Bewegung auf ihren Vorgang.
-- ---------------------------------------------------------------------------

alter table public.bestand_bewegung
  add column bestandskorrektur_id uuid
    references public.bestandskorrektur (id) on delete restrict;

-- Rueckfallebene, ausdruecklich nicht der Idempotenzmechanismus: Ein Artikel
-- wird je Zaehlvorgang hoechstens einmal korrigiert.
create unique index bestand_bewegung_je_korrektur_und_artikel
  on public.bestand_bewegung (bestandskorrektur_id, artikel_id)
  where bestandskorrektur_id is not null;

comment on column public.bestand_bewegung.bestandskorrektur_id is
  'Der Zaehlvorgang, zu dem diese Korrektur gehoert. Pflicht fuer typ '
  'korrektur, verboten fuer alle anderen. Schwund traegt weiterhin keinen '
  'Beleg — er ist eine Einzelbuchung, keine Zaehlung.';

-- ---------------------------------------------------------------------------
-- Die Belegbedingung wird erweitert.
--
-- Bis Etappe 3 galt: korrektur und schwund tragen keinen Beleg. Ab jetzt
-- unterscheiden sich die beiden — eine Korrektur entsteht aus einer Zaehlung
-- und hat deren Vorgang als Beleg, Schwund bleibt die beleglose Einzelbuchung
-- mit Begruendungspflicht.
--
-- Abschnitt 7 der Spezifikation wird dazu nachgezogen (Aufgabe 7).
-- ---------------------------------------------------------------------------

alter table public.bestand_bewegung
  drop constraint bestand_bewegung_beleg_passt_zum_typ;

alter table public.bestand_bewegung
  add constraint bestand_bewegung_beleg_passt_zum_typ check (
    case typ
      when 'verkauf'      then bon_id is not null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'storno'       then bon_id is not null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'wareneingang' then bon_id is null and wareneingang_id is not null
                               and inventur_id is null and bestandskorrektur_id is null
      when 'inventur'     then bon_id is null and wareneingang_id is null
                               and inventur_id is not null and bestandskorrektur_id is null
      when 'korrektur'    then bon_id is null and wareneingang_id is null
                               and inventur_id is null and bestandskorrektur_id is not null
      -- schwund: die einzige beleglose Bewegung, dafuer begruendungspflichtig
      else bon_id is null and wareneingang_id is null
           and inventur_id is null and bestandskorrektur_id is null
    end
  );

-- Der Kommentar an der Bewegung wird nur noch fuer Schwund verlangt. Bei einer
-- Korrektur steht er am Vorgang und gilt fuer alle ihre Zeilen.
alter table public.bestand_bewegung
  drop constraint bestand_bewegung_handbuchung_begruendet;

alter table public.bestand_bewegung
  add constraint bestand_bewegung_schwund_begruendet check (
    typ <> 'schwund'
    or (kommentar is not null and length(btrim(kommentar)) >= 3)
  );

-- ---------------------------------------------------------------------------
-- Privilegien, RLS, Policy und Unveraenderlichkeit.
-- ---------------------------------------------------------------------------

revoke all on table public.bestandskorrektur from anon, authenticated;

grant select (id, nutzer_id, kommentar, erstellt_am)
  on table public.bestandskorrektur to authenticated;

-- Das spaltenweise Select-Recht auf bestand_bewegung wird fortgeschrieben.
-- `alter table ... add column` vergibt KEINS: Migration 20260903070000 hat die
-- Spalten einzeln aufgezaehlt, und eine neue faellt damit aus dem Grant heraus
-- statt hineinzuwachsen. Ohne diese Zeile waere der vierte Beleg der einzige,
-- den der Client nicht sehen kann — und der Fehler faende sich erst in einer
-- spaeteren Etappe wieder, weit weg von seiner Ursache.
grant select (bestandskorrektur_id) on table public.bestand_bewegung to authenticated;

alter table public.bestandskorrektur enable row level security;

-- Verwaltersache, wie die Bewegungen selbst: Ein Zaehlvorgang verraet, was
-- wann nicht gestimmt hat.
create policy bestandskorrektur_lesen on public.bestandskorrektur
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

-- Sie ist eine Buchungstabelle und tritt damit der Menge aus Migration
-- 20260903080000 bei. Die Trigger werden hier einzeln angelegt, weil die
-- Schleife dort schon gelaufen ist; der pgTAP-Test vergleicht die Menge und
-- faerbt rot, wenn eine Tabelle fehlt.
create trigger bestandskorrektur_unveraenderlich
  before update or delete on public.bestandskorrektur
  for each row execute function private.verweigere_aenderung();

create trigger bestandskorrektur_kein_truncate
  before truncate on public.bestandskorrektur
  for each statement execute function private.verweigere_aenderung();
