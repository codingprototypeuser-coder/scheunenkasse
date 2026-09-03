-- ---------------------------------------------------------------------------
-- Einkauf: wareneingang, wareneingang_position (F-20 bis F-24).
--
-- Buchungstabellen. Kein Schreibprivileg fuer authenticated; geschrieben wird
-- in Etappe 9 durch eine security-definer-RPC mit Verwalter-Guard, die
-- zugleich den Bestand erhoeht und den Einstandspreis am Artikel fortschreibt
-- (F-21).
--
-- Die Rollentrennung ist hier EINFACHER als beim Artikel, und der Unterschied
-- ist lehrreich: Bei artikel musste einkaufspreis_cent spaltenweise gesperrt
-- werden, weil die uebrigen Spalten fuer alle sichtbar sein muessen — RLS
-- filtert Zeilen, keine Spalten. Beim Wareneingang ist die GANZE Tabelle
-- verwalterpflichtig; das laesst sich zeilenweise sagen, und eine Policy
-- genuegt.
--
-- gebinde_groesse ist ein SCHNAPPSCHUSS und kein Verweis auf den Artikel
-- (F-21). Wird die Gebindegroesse am Artikel spaeter geaendert — von 20er- auf
-- 24er-Kaesten —, ergaebe die Nachrechnung eines alten Belegs sonst eine
-- andere Menge als die damals gebuchte, und die Bestandshistorie waere nicht
-- mehr reproduzierbar.
--
-- Fehlercodes dieser Migration:
--   SK040  Wareneingang ohne Positionen
--   SK041  gespeicherte Summe passt nicht zu den Positionen
-- ---------------------------------------------------------------------------

create table public.wareneingang (
  -- Wie beim Bon keine Vorgabe: Die Kennung kommt vom Client und traegt die
  -- Idempotenz des Buchungsaufrufs. Ein Verwalter im Funkloch soll seinen
  -- Lieferschein gefahrlos ein zweites Mal absenden koennen.
  id           uuid        primary key,
  lieferant_id uuid        not null references public.lieferant (id) on delete restrict,
  nutzer_id    uuid        not null references public.nutzer_profil (id) on delete restrict,
  -- Ein date und kein timestamptz: Der Lieferschein nennt einen Tag, keine
  -- Uhrzeit. Ein Zeitstempel erzwaenge eine erfundene Uhrzeit und mit ihr die
  -- Frage nach der Zeitzone.
  lieferdatum  date        not null,
  summe_cent   integer     not null,
  erstellt_am  timestamptz not null default now(),

  constraint wareneingang_summe_nicht_negativ check (summe_cent >= 0)
);

create index wareneingang_lieferant_id_idx on public.wareneingang (lieferant_id);
create index wareneingang_nutzer_id_idx    on public.wareneingang (nutzer_id);
-- Der Zugriffspfad von F-23: Lieferungen eines Zeitraums.
create index wareneingang_lieferdatum_idx  on public.wareneingang (lieferdatum);

comment on table public.wareneingang is
  'Einkaufsbeleg (F-20). Buchungstabelle: kein Schreibprivileg, geschrieben '
  'ab Etappe 9 durch eine RPC mit Verwalter-Guard.';

create table public.wareneingang_position (
  id                    uuid        primary key default gen_random_uuid(),
  wareneingang_id       uuid        not null references public.wareneingang (id) on delete restrict,
  artikel_id            uuid        not null references public.artikel (id) on delete restrict,
  anzahl_gebinde        integer     not null,
  -- Schnappschuss (F-21). Bewusst redundant zu artikel.gebinde_groesse: Die
  -- Redundanz ist hier der Zweck, nicht der Fehler.
  gebinde_groesse       integer     not null,
  preis_je_gebinde_cent integer     not null,
  erstellt_am           timestamptz not null default now(),

  constraint wareneingang_position_gebinde_positiv
    check (anzahl_gebinde > 0),
  -- 0 ergaebe eine Bestandsbuchung von 0 Einheiten bei vollem Rechnungsbetrag.
  constraint wareneingang_position_groesse_positiv
    check (gebinde_groesse > 0),
  constraint wareneingang_position_preis_nicht_negativ
    check (preis_je_gebinde_cent >= 0)
);

-- Ein Artikel steht hoechstens einmal je Beleg; zwei Zeilen desselben Artikels
-- wuerden im Bestellvorschlag (F-24) und im Preisdurchschnitt doppelt zaehlen.
create unique index wareneingang_position_eindeutig
  on public.wareneingang_position (wareneingang_id, artikel_id);

create index wareneingang_position_artikel_id_idx
  on public.wareneingang_position (artikel_id);

comment on column public.wareneingang_position.gebinde_groesse is
  'Einheiten je Gebinde ZUM ZEITPUNKT DER LIEFERUNG (F-21). Schnappschuss, '
  'nicht Verweis: Eine spaetere Aenderung am Artikel darf den historischen '
  'Beleg nicht unnachvollziehbar machen.';

-- ---------------------------------------------------------------------------
-- Vollstaendigkeit, wie beim Bon: aufgeschoben, weil der Kopf vor seinen
-- Positionen entsteht, und security definer, weil der Trigger die wahre Zahl
-- der Positionen braucht.
-- ---------------------------------------------------------------------------

create or replace function private.pruefe_wareneingang_vollstaendig()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ziel_id uuid;
  soll    integer;
  anzahl  bigint;
  summe   bigint;
begin
  -- IF statt eines case-Ausdrucks: plpgsql loest die Feldzugriffe beider
  -- Zweige auf, und new.wareneingang_id gibt es am Trigger auf wareneingang
  -- nicht.
  if tg_table_name = 'wareneingang' then
    ziel_id := new.id;
  else
    ziel_id := new.wareneingang_id;
  end if;

  select w.summe_cent into soll from public.wareneingang w where w.id = ziel_id;
  if not found then
    return null;
  end if;

  select count(*),
         coalesce(sum(wp.anzahl_gebinde::bigint * wp.preis_je_gebinde_cent), 0)
    into anzahl, summe
    from public.wareneingang_position wp
   where wp.wareneingang_id = ziel_id;

  if anzahl = 0 then
    raise exception 'Der Wareneingang wurde ohne Positionen gespeichert und ist damit unvollständig. Bitte den Beleg erneut buchen.'
      using errcode = 'SK040';
  end if;

  if summe <> soll then
    raise exception 'Die gespeicherte Belegsumme passt nicht zu den Positionen (% statt %). Der Wareneingang wurde nicht gebucht.',
                    soll, summe
      using errcode = 'SK041';
  end if;

  return null;
end;
$$;

comment on function private.pruefe_wareneingang_vollstaendig() is
  'Aufgeschobene Vollstaendigkeitspruefung fuer den Wareneingang. Gleiche '
  'Bauform wie private.pruefe_bon_vollstaendig().';

revoke all on function private.pruefe_wareneingang_vollstaendig() from public, anon, authenticated;

create constraint trigger wareneingang_vollstaendig
  after insert on public.wareneingang
  deferrable initially deferred
  for each row execute function private.pruefe_wareneingang_vollstaendig();

create constraint trigger wareneingang_position_summe_stimmt
  after insert on public.wareneingang_position
  deferrable initially deferred
  for each row execute function private.pruefe_wareneingang_vollstaendig();

-- ---------------------------------------------------------------------------
-- Privilegien und RLS.
--
-- Auch preis_je_gebinde_cent wird an authenticated vergeben — und das ist
-- KEIN Widerspruch zur gesperrten Spalte artikel.einkaufspreis_cent. Dort war
-- die Spalte das Problem, weil die Zeile sichtbar bleiben musste. Hier ist die
-- ganze Zeile verwalterpflichtig; die Policy unten laesst die Rolle benutzer
-- gar nicht erst an sie heran.
-- ---------------------------------------------------------------------------

revoke all on table public.wareneingang          from anon, authenticated;
revoke all on table public.wareneingang_position from anon, authenticated;

grant select (id, lieferant_id, nutzer_id, lieferdatum, summe_cent, erstellt_am)
  on table public.wareneingang to authenticated;

grant select (id, wareneingang_id, artikel_id, anzahl_gebinde, gebinde_groesse,
              preis_je_gebinde_cent, erstellt_am)
  on table public.wareneingang_position to authenticated;

alter table public.wareneingang          enable row level security;
alter table public.wareneingang_position enable row level security;

create policy wareneingang_lesen on public.wareneingang
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

-- Die Position folgt der Sichtbarkeit ihres Belegs — derselbe Gedanke wie bei
-- bon_position: Der Unterausdruck liest wareneingang mit den Rechten des
-- Aufrufers, dessen Policy also mitgilt. Eine abgeschriebene Kopie der
-- Bedingung koennte auseinanderlaufen, dieser Ausdruck nicht.
create policy wareneingang_position_lesen on public.wareneingang_position
  for select to authenticated
  using (exists (select 1 from public.wareneingang w where w.id = wareneingang_id));

comment on policy wareneingang_lesen on public.wareneingang is
  'Nur Verwalter und Admin. Abschnitt 3 stellt "Wareneingang buchen" fuer die '
  'Rolle benutzer auf nein, und der Gebindepreis ist der Rohstoff des '
  'Rohertrags (F-62).';
