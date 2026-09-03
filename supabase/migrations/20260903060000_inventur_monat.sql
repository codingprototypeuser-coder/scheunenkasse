-- ---------------------------------------------------------------------------
-- Inventur und Monatsabschluss (F-33, F-64 bis F-67).
--
-- Buchungstabellen. Kein Schreibprivileg; geschrieben wird in Etappe 12 durch
-- security-definer-RPCs mit Verwalter-Guard.
--
-- Zwei Entscheidungen tragen diese Datei:
--
--   INVENTUR_POSITION IST EINE EIGENE TABELLE und laeuft nicht ueber
--   bestand_bewegung. Ein Artikel, dessen Zaehlung mit dem Soll uebereinstimmt,
--   erzeugt keine Bewegung — er fehlte im Bericht, und der Unterschied
--   zwischen "gezaehlt, stimmt" und "nicht gezaehlt" ist genau der Zweck einer
--   Inventur (F-65). Die Tabelle friert ausserdem Soll UND Einkaufspreis ein,
--   ohne die eine bewertete Differenz spaeter nicht mehr nachvollziehbar waere.
--
--   DER MONATSABSCHLUSS BEKOMMT EINE VERSION statt unique(monat). F-64
--   verlangt Unveraenderlichkeit, eine Neuerzeugung muss trotzdem moeglich
--   sein. Fassung 1 bleibt bitgleich stehen, Fassung 2 entsteht daneben mit
--   Pflichtbegruendung. Ein update waere die naheliegende und falsche Variante:
--   Der gedruckte Bericht von gestern liesse sich dann nicht mehr herstellen.
--
-- Fehlercodes dieser Migration:
--   SK060  Inventur ohne gezaehlte Position
-- ---------------------------------------------------------------------------

create table public.inventur (
  id          uuid        primary key,
  nutzer_id   uuid        not null references public.nutzer_profil (id) on delete restrict,
  gezaehlt_am timestamptz not null,
  bemerkung   text,
  erstellt_am timestamptz not null default now(),

  constraint inventur_bemerkung_laenge
    check (bemerkung is null or length(bemerkung) <= 1000)
);

create index inventur_gezaehlt_am_idx on public.inventur (gezaehlt_am desc);
create index inventur_nutzer_id_idx   on public.inventur (nutzer_id);

comment on table public.inventur is
  'Kopf einer Inventur (F-33). Buchungstabelle.';

create table public.inventur_position (
  id                 uuid        primary key default gen_random_uuid(),
  inventur_id        uuid        not null references public.inventur (id) on delete restrict,
  artikel_id         uuid        not null references public.artikel (id) on delete restrict,
  -- Eingefrorener Sollbestand zum Zaehlzeitpunkt. DARF NEGATIV SEIN: Verkauf
  -- bei Nullbestand ist erlaubt (F-18), der Bestand wird dabei negativ (F-35),
  -- und genau diese Inventur raeumt das auf. Eine Bedingung >= 0 verboete das
  -- Aufraeumen des Zustands, um dessentwillen sie da waere.
  soll_menge         integer     not null,
  -- Gezaehlte Menge. Negativ kann sie nicht sein — man zaehlt keine minus drei
  -- Flaschen.
  ist_menge          integer     not null,
  -- Eingefrorener Einkaufspreis fuer die bewertete Differenz (F-65). Nullbar,
  -- weil er unbekannt sein kann, solange kein Wareneingang gebucht wurde.
  einkaufspreis_cent integer,
  erstellt_am        timestamptz not null default now(),

  constraint inventur_position_ist_nicht_negativ
    check (ist_menge >= 0),
  constraint inventur_position_einkaufspreis_nicht_negativ
    check (einkaufspreis_cent is null or einkaufspreis_cent >= 0)
);

-- Ein Artikel wird je Inventur einmal gezaehlt. Zwei Zeilen ergaeben zwei
-- Wahrheiten ueber denselben Bestand.
create unique index inventur_position_eindeutig
  on public.inventur_position (inventur_id, artikel_id);

create index inventur_position_artikel_id_idx on public.inventur_position (artikel_id);

comment on table public.inventur_position is
  'Gezaehlte Positionen einer Inventur (F-33, F-65). Eigene Tabelle und nicht '
  'bestand_bewegung: Ein Artikel ohne Differenz erzeugt keine Bewegung und '
  'fehlte im Bericht — dabei ist "gezaehlt, stimmt" die haeufigste und '
  'wichtigste Aussage einer Inventur.';

-- ---------------------------------------------------------------------------
-- monatsabschluss (F-64).
--
-- monat ist TEXT im Format 2026-09 und kein date, und das ist eine bewusste
-- Wahl. Der Monat ist die Beschriftung eines Berichtszeitraums, kein Zeitpunkt.
-- Als date verglichen ihn frueher oder spaeter jemand direkt mit einem
-- timestamptz — und verloere dabei genau die Zeitzonenumrechnung, die N-07
-- verlangt. Als '2026-09' ist offensichtlich, dass der Zeitraum erst
-- ausgerechnet werden muss, und zwar mit at time zone 'Europe/Berlin'.
-- Es ist ausserdem woertlich das, was der Client uebergibt.
-- ---------------------------------------------------------------------------

create table public.monatsabschluss (
  id            uuid        primary key,
  monat         text        not null,
  version       integer     not null default 1,
  nutzer_id     uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Der eingefrorene Bericht. Aus ihm rendert die Druckansicht, nie aus einer
  -- Live-Berechnung (F-67) — sonst veraenderte ein spaeter stornierter Bon den
  -- bereits gedruckten Monat.
  bericht_daten jsonb       not null,
  begruendung   text,
  erstellt_am   timestamptz not null default now(),

  constraint monatsabschluss_monat_form
    check (monat ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),

  constraint monatsabschluss_version_positiv
    check (version > 0),

  constraint monatsabschluss_bericht_ist_objekt
    check (jsonb_typeof(bericht_daten) = 'object'),

  -- Jede Neuerzeugung verlangt eine Begruendung (F-64). Fassung 1 braucht
  -- keine — sie ist keine Neuerzeugung, sondern die erste.
  constraint monatsabschluss_neuerzeugung_begruendet
    check (version = 1
           or (begruendung is not null
               and length(btrim(begruendung)) >= 10
               and length(begruendung) <= 1000))
);

-- Fassung 2 entsteht NEBEN Fassung 1, nicht an ihrer Stelle.
create unique index monatsabschluss_monat_version_eindeutig
  on public.monatsabschluss (monat, version);

create index monatsabschluss_nutzer_id_idx on public.monatsabschluss (nutzer_id);

comment on table public.monatsabschluss is
  'Unveraenderlicher Schnappschuss des Monatsberichts (F-64). version statt '
  'unique(monat): Eine Neuerzeugung entsteht als neue Fassung daneben, die '
  'erste bleibt bitgleich lesbar.';

comment on column public.monatsabschluss.monat is
  'Berichtsmonat im Format 2026-09. Text und nicht date, damit niemand ihn '
  'versehentlich mit einem timestamptz vergleicht und die Zeitzone verliert '
  '(N-07).';

-- ---------------------------------------------------------------------------
-- Eine Inventur ohne eine einzige gezaehlte Position ist keine Inventur.
-- Gleiche Bauform wie bei Bon, Wareneingang und Kassenabschluss.
-- ---------------------------------------------------------------------------

create or replace function private.pruefe_inventur_vollstaendig()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ziel_id uuid;
  anzahl  bigint;
begin
  if tg_table_name = 'inventur' then
    ziel_id := new.id;
  else
    ziel_id := new.inventur_id;
  end if;

  if not exists (select 1 from public.inventur i where i.id = ziel_id) then
    return null;
  end if;

  select count(*) into anzahl
    from public.inventur_position ip
   where ip.inventur_id = ziel_id;

  if anzahl = 0 then
    raise exception 'Die Inventur wurde ohne eine einzige gezählte Position gespeichert. Bitte die Zählung erneut übertragen.'
      using errcode = 'SK060';
  end if;

  return null;
end;
$$;

comment on function private.pruefe_inventur_vollstaendig() is
  'Aufgeschobene Vollstaendigkeitspruefung: jede Inventur hat mindestens eine '
  'gezaehlte Position.';

revoke all on function private.pruefe_inventur_vollstaendig() from public, anon, authenticated;

create constraint trigger inventur_vollstaendig
  after insert on public.inventur
  deferrable initially deferred
  for each row execute function private.pruefe_inventur_vollstaendig();

-- ---------------------------------------------------------------------------
-- Privilegien und RLS.
--
-- Alle drei Tabellen sind verwalterpflichtig: Abschnitt 3 stellt sowohl
-- "Inventur erfassen" als auch "Auswertungen einsehen" fuer die Rolle
-- benutzer auf nein. inventur_position traegt zusaetzlich den Einkaufspreis
-- (F-65) — auch dafuer genuegt hier die Policy, weil niemand die Zeile
-- teilweise sehen soll.
-- ---------------------------------------------------------------------------

revoke all on table public.inventur          from anon, authenticated;
revoke all on table public.inventur_position from anon, authenticated;
revoke all on table public.monatsabschluss   from anon, authenticated;

grant select (id, nutzer_id, gezaehlt_am, bemerkung, erstellt_am)
  on table public.inventur to authenticated;

grant select (id, inventur_id, artikel_id, soll_menge, ist_menge,
              einkaufspreis_cent, erstellt_am)
  on table public.inventur_position to authenticated;

grant select (id, monat, version, nutzer_id, bericht_daten, begruendung, erstellt_am)
  on table public.monatsabschluss to authenticated;

alter table public.inventur          enable row level security;
alter table public.inventur_position enable row level security;
alter table public.monatsabschluss   enable row level security;

create policy inventur_lesen on public.inventur
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

-- Folgt der Sichtbarkeit ihres Kopfes — derselbe Ausdruck wie bei bon_position
-- und wareneingang_position.
create policy inventur_position_lesen on public.inventur_position
  for select to authenticated
  using (exists (select 1 from public.inventur i where i.id = inventur_id));

create policy monatsabschluss_lesen on public.monatsabschluss
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');
