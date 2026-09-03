-- ---------------------------------------------------------------------------
-- Preislisten: preisliste, preisliste_position, preisliste_uebersteuerung.
--
-- Diese Migration legt den Vertrag fuer F-40 bis F-45. Zwei Entscheidungen
-- tragen sie, und beide sind gegen die naheliegende Variante gewaehlt:
--
--   PREISE WERDEN ANGEHAENGT, NIE UEBERSCHRIEBEN. preisliste_position fuehrt
--   ein gueltig_ab und bekommt deshalb weder ein update-Privileg noch ein
--   geaendert_am. Ein um 19:00 kassierter, wegen Funkloch erst um 21:00
--   uebertragener Bon muss den Preis von 19:00 bekommen (F-44). Mit einer
--   ueberschreibbaren Spalte waere das nicht herstellbar — der alte Preis
--   existierte schlicht nicht mehr. Nebeneffekt: die vollstaendige
--   Preishistorie ohne eigene Protokolltabelle.
--
--   DIE WIEDERHOLUNGSREGEL WIRD BEIM SCHREIBEN GEPRUEFT. Sie ist jsonb und
--   damit die einzige Stelle im Schema, an der ein Tippfehler kein Typfehler
--   ist. {"wochentag":[5],...} im Singular waere ohne Pruefung eine
--   wohlgeformte Regel ohne Wochentage: Die Sonderliste traefe nie, die Kasse
--   verkaufte zum Standardpreis, und niemand wuesste warum. Der Formpruefer
--   private.wiederholungsregel_gueltig faengt das an der Pflegemaske ab.
--
-- Was hier NICHT steht: Schreibpolicies. Sie kommen mit Etappe 10 zusammen mit
-- der Pflegemaske. Etappe 3 liefert Tabellen, Leserechte und die Bedingungen.
--
-- Rechte kommen nicht von selbst — siehe 20260902150300_grundrechte.sql.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Der Formpruefer fuer die Wiederholungsregel (F-41).
--
-- Minimalformat, bewusst kein RRULE:
--   {"wochentage":[5],"start":"18:00","dauer_minuten":420}
--
-- wochentage nach ISO 8601: 1 = Montag bis 7 = Sonntag. Das ist genau die
-- Zaehlung von extract(isodow from ...), mit der die Aufloesung in Etappe 10
-- rechnet. Waere hier 0 = Sonntag zugelassen (die Zaehlung von extract(dow)),
-- laege der Fehler um einen Tag daneben und faenden ihn erst die Gaeste.
--
-- dauer_minuten hoechstens 1440, und das ist keine Willkuer: Die Aufloesung
-- prueft ein Fenster gegen HEUTE und GESTERN, damit "freitags 18:00 + 420 min"
-- auch den Kunden am Samstag um 00:30 noch erfasst. Genau dieser Blick auf
-- einen einzigen Vortag reicht nur, solange kein Fenster laenger als 24
-- Stunden ist. Die Grenze hier ist die Voraussetzung des Algorithmus dort.
--
-- PLPGSQL mit fruehen Ausstiegen statt eines grossen AND-Ausdrucks: SQL
-- garantiert keine Auswertungsreihenfolge fuer AND. Ein
-- jsonb_array_elements() auf einem Wert, der gar kein Feld ist, wuerde dann
-- nicht false liefern, sondern mit 22023 abbrechen — und der Anwender saehe
-- statt der Bedingungsverletzung eine Meldung ueber Skalare.
--
-- IMMUTABLE, weil die Funktion nur ihr Argument ansieht. Das erlaubt den
-- Aufruf aus einer check-Bedingung. Zu bedenken bei spaeteren Aenderungen:
-- Postgres prueft bestehende Zeilen dabei NICHT nach. Wer die Regel
-- verschaerft, muss die Bestandsdaten selbst nachsehen.
-- ---------------------------------------------------------------------------

create or replace function private.wiederholungsregel_gueltig(regel jsonb)
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  wochentage jsonb;
begin
  -- NULL ist die gueltige Abwesenheit einer Regel: eine Liste ohne
  -- Wiederholung. Die Bedingung an der Tabelle darf sie nicht abweisen.
  if regel is null then
    return true;
  end if;

  if jsonb_typeof(regel) <> 'object' then
    return false;
  end if;

  -- Kein unbekannter Schluessel. Das ist die Zeile, die den Tippfehler faengt:
  -- Bleibt nach dem Abziehen der drei erlaubten Schluessel etwas uebrig, hat
  -- jemand etwas geschrieben, das die Aufloesung nie lesen wird.
  if regel - 'wochentage' - 'start' - 'dauer_minuten' <> '{}'::jsonb then
    return false;
  end if;

  wochentage := regel -> 'wochentage';
  if wochentage is null or jsonb_typeof(wochentage) <> 'array' then
    return false;
  end if;

  -- Leer traefe nie, mehr als sieben waere zwangslaeufig doppelt.
  if jsonb_array_length(wochentage) not between 1 and 7 then
    return false;
  end if;

  -- Der Vergleich laeuft ueber die Textdarstellung des jsonb-Werts: Die Zahl 5
  -- ergibt '5' und besteht, die Zeichenkette "5" ergibt '"5"' und faellt
  -- durch, und 5.0 ergibt '5.0' und faellt ebenfalls durch. Ein Wochentag ist
  -- eine ganze Zahl.
  if exists (select 1 from jsonb_array_elements(wochentage) as e(wert)
              where e.wert::text !~ '^[1-7]$') then
    return false;
  end if;

  if (select count(distinct e.wert) from jsonb_array_elements(wochentage) as e(wert))
     <> jsonb_array_length(wochentage) then
    return false;
  end if;

  if jsonb_typeof(regel -> 'start') is distinct from 'string'
     or (regel ->> 'start') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return false;
  end if;

  if jsonb_typeof(regel -> 'dauer_minuten') is distinct from 'number'
     -- {1,4} und nicht + : Mit '+' bestuende 99999999999 das Muster, und die
     -- Umwandlung darunter braeche mit 22003 ab statt mit einer
     -- Bedingungsverletzung — genau die Meldungsklasse, wegen der diese
     -- Funktion ueberhaupt plpgsql mit fruehen Ausstiegen ist. Vier Stellen
     -- reichen weit ueber die Obergrenze 1440 hinaus, die Zeile darunter
     -- macht die eigentliche Aussage.
     or (regel ->> 'dauer_minuten') !~ '^[0-9]{1,4}$'
     or (regel ->> 'dauer_minuten')::integer not between 1 and 1440 then
    return false;
  end if;

  return true;
end;
$$;

comment on function private.wiederholungsregel_gueltig(jsonb) is
  'Prueft das Minimalformat der Wiederholungsregel aus F-41. Wird aus der '
  'check-Bedingung an public.preisliste gerufen und laeuft deshalb mit den '
  'Rechten des Schreibenden — das execute fuer authenticated ist Pflicht, '
  'nicht Grosszuegigkeit.';

revoke all on function private.wiederholungsregel_gueltig(jsonb) from public, anon;
grant execute on function private.wiederholungsregel_gueltig(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- preisliste — Standard- und Sonderlisten (F-40, F-41).
--
-- Zeitfenster sind halboffen: [gueltig_von, gueltig_bis). Ein Fest, das um
-- 02:00 endet, und eines, das um 02:00 beginnt, stossen damit aneinander,
-- ohne sich zu ueberlappen.
-- ---------------------------------------------------------------------------

create table public.preisliste (
  id                  uuid        primary key default gen_random_uuid(),
  bezeichnung         text        not null,
  ist_standard        boolean     not null default false,
  gueltig_von         timestamptz,
  gueltig_bis         timestamptz,
  wiederholungsregel  jsonb,
  aktiv               boolean     not null default true,
  erstellt_am         timestamptz not null default now(),
  geaendert_am        timestamptz not null default now(),

  constraint preisliste_bezeichnung_gefuellt
    check (btrim(bezeichnung) <> '' and length(bezeichnung) <= 60),

  -- Die Standardliste gilt IMMER (F-40). Ein Zeitfenster oder eine
  -- Wiederholungsregel an ihr waere ein Widerspruch: Ausserhalb des Fensters
  -- gaebe es dann gar keinen Preis, und die Kasse koennte nicht verkaufen.
  constraint preisliste_standard_gilt_immer
    check (not ist_standard
           or (gueltig_von is null and gueltig_bis is null
               and wiederholungsregel is null)),

  constraint preisliste_zeitfenster_vorwaerts
    check (gueltig_von is null or gueltig_bis is null or gueltig_bis > gueltig_von),

  -- Die Standardliste laesst sich nicht deaktivieren. Ohne diese Bedingung
  -- besteht `update preisliste set aktiv = false where ist_standard` alle
  -- uebrigen Pruefungen — und danach haette die Kasse fuer jeden Artikel, den
  -- keine Sonderliste fuehrt, ueberhaupt keinen Preis mehr. F-40 sagt, die
  -- Standardliste gelte immer; das ist die Zeile, die es durchsetzt.
  constraint preisliste_standard_bleibt_aktiv
    check (not ist_standard or aktiv),

  constraint preisliste_wiederholungsregel_form
    check (private.wiederholungsregel_gueltig(wiederholungsregel))
);

-- Genau eine Standardliste (F-40). Der partielle eindeutige Index indiziert
-- die Spalte selbst und filtert auf true — damit kann es hoechstens eine Zeile
-- mit ist_standard geben.
--
-- "Mindestens eine" laesst sich als Bedingung nicht ausdruecken; dafuer legt
-- die Aussaat weiter unten sie an. Ohne Standardliste faende die Aufloesung
-- keinen Preis und jeder Verkauf schluege mit SK021 fehl.
create unique index preisliste_genau_eine_standardliste
  on public.preisliste (ist_standard) where ist_standard;

create unique index preisliste_bezeichnung_eindeutig
  on public.preisliste (btrim(lower(bezeichnung)));

comment on table public.preisliste is
  'Standard- und Sonderpreislisten (F-40, F-41). Die Aufloesung, welche gerade '
  'gilt, macht die Datenbank und nicht der Client (F-45).';

comment on column public.preisliste.wiederholungsregel is
  'Minimalformat {"wochentage":[5],"start":"18:00","dauer_minuten":420}. '
  'Wochentage nach ISO (1 = Montag). dauer_minuten hoechstens 1440, weil die '
  'Aufloesung nur einen Vortag zurueckblickt.';

-- ---------------------------------------------------------------------------
-- preisliste_position — Preis je Artikel und Liste, zeitlich gefuehrt (F-44).
--
-- KEIN geaendert_am und spaeter kein update-Privileg. Die Tabelle wird
-- angehaengt. Eine Spalte "zuletzt geaendert" an einer Zeile, die sich nie
-- aendert, waere eine Behauptung ueber eine Moeglichkeit, die es nicht gibt —
-- und die erste Person, die sie sieht, hielte ein update fuer vorgesehen.
--
-- Das ist eine bewusste Abweichung von der Zeile in Abschnitt 7 der
-- Spezifikation, die "alle Tabellen mit id, erstellt_am, geaendert_am"
-- vorsieht.
--
-- Eine Sonderliste muss nicht alle Artikel fuehren (F-42); fehlt ein Artikel,
-- faellt die Aufloesung auf die Standardliste zurueck. Deshalb steht hier
-- keine Bedingung, die Vollstaendigkeit verlangt.
-- ---------------------------------------------------------------------------

create table public.preisliste_position (
  id            uuid        primary key default gen_random_uuid(),
  preisliste_id uuid        not null references public.preisliste (id) on delete restrict,
  artikel_id    uuid        not null references public.artikel (id) on delete restrict,
  preis_cent    integer     not null,
  -- Vorgabe now(): Wer einen Preis "ab sofort" setzt, muss nichts angeben.
  -- Wer ihn vordatiert, kann es.
  gueltig_ab    timestamptz not null default now(),
  erstellt_am   timestamptz not null default now(),

  -- Geld in Cent als Ganzzahl (N-06). 0 ist ausdruecklich erlaubt — das
  -- Freigetraenk fuer die Helfer ist eine fachliche Angabe und keine Luecke.
  constraint preisliste_position_preis_nicht_negativ
    check (preis_cent >= 0)
);

-- Zwei Preise fuer denselben Artikel in derselben Liste zum selben Beginn
-- waeren nicht aufloesbar — die Aufloesung nimmt den letzten Stand vor dem
-- Buchungszeitpunkt und haette zwei zur Auswahl. Der Index ist zugleich genau
-- der Zugriffspfad dieser Abfrage.
create unique index preisliste_position_eindeutig
  on public.preisliste_position (preisliste_id, artikel_id, gueltig_ab);

-- Fuer die Gegenrichtung: alle Preisstaende eines Artikels ueber alle Listen.
create index preisliste_position_artikel_id_idx
  on public.preisliste_position (artikel_id);

comment on table public.preisliste_position is
  'Preis je Artikel und Liste, zeitlich gefuehrt (F-44). ANGEHAENGT, NIE '
  'GEAENDERT: Eine Preisaenderung legt einen neuen Satz mit spaeterem '
  'gueltig_ab an. Nur so bekommt ein nachtraeglich uebertragener Bon den Preis '
  'seines Verkaufszeitpunkts.';

-- ---------------------------------------------------------------------------
-- preisliste_uebersteuerung — manueller, global wirkender Wechsel (F-43).
--
-- Global und nicht geraetelokal: Zwei Kassen am selben Tresen duerfen nicht zu
-- verschiedenen Preisen verkaufen.
--
-- gilt_bis ist PFLICHT. Eine Uebersteuerung ohne Ende bliebe nach dem Fest
-- stehen, und die Sonderpreise gaelten am naechsten Dienstag weiter. Wer
-- laenger uebersteuern will, traegt ein spaeteres Ende ein.
--
-- Ueberlappungen sind ERLAUBT und werden deterministisch aufgeloest. Die
-- Ordnung ist VOLLSTAENDIG anzugeben, sonst ist "deterministisch" nur eine
-- Behauptung: gilt_ab desc, dann erstellt_am desc, dann id desc. Das erste
-- Glied traegt die fachliche Bedeutung (die juengere Anordnung sticht die
-- aeltere), die beiden anderen machen die Reihenfolge auch dann eindeutig,
-- wenn zwei Anordnungen dieselbe Sekunde tragen. Etappe 10 hat genau diese
-- drei Glieder zu verwenden. Eine Ausschlussbedingung waere die naheliegende Alternative, haette
-- aber die falsche Folge: Wer eine laufende Uebersteuerung ersetzen will,
-- muesste die alte per update vorzeitig beenden — und Aendern ist genau das,
-- was dieses Projekt vermeidet (Leitplanke 3, Anhaengen statt Aendern). Die
-- neuere Anordnung sticht die aeltere, das ist am Tresen auch die erwartete
-- Bedeutung.
-- ---------------------------------------------------------------------------

create table public.preisliste_uebersteuerung (
  id            uuid        primary key default gen_random_uuid(),
  preisliste_id uuid        not null references public.preisliste (id) on delete restrict,
  -- Wer angeordnet hat. on delete restrict, weil das Protokoll aus F-43 ohne
  -- den Namen wertlos waere.
  nutzer_id     uuid        not null references public.nutzer_profil (id) on delete restrict,
  gilt_ab       timestamptz not null default now(),
  gilt_bis      timestamptz not null,
  erstellt_am   timestamptz not null default now(),
  geaendert_am  timestamptz not null default now(),

  constraint preisliste_uebersteuerung_vorwaerts
    check (gilt_bis > gilt_ab)
);

-- Der Zugriffspfad der Aufloesung: das juengste gilt_ab, das den Zeitpunkt
-- noch enthaelt.
create index preisliste_uebersteuerung_zeit_idx
  on public.preisliste_uebersteuerung (gilt_ab desc, gilt_bis);

create index preisliste_uebersteuerung_preisliste_id_idx
  on public.preisliste_uebersteuerung (preisliste_id);

create index preisliste_uebersteuerung_nutzer_id_idx
  on public.preisliste_uebersteuerung (nutzer_id);

comment on table public.preisliste_uebersteuerung is
  'Manuelle, global wirkende Uebersteuerung mit ausdruecklichem Ende (F-43). '
  'Bei Ueberlappung gilt die Anordnung mit dem spaetesten gilt_ab, bei '
  'Gleichstand das spaetere erstellt_am und zuletzt die groessere id.';

-- ---------------------------------------------------------------------------
-- geaendert_am fortschreiben. preisliste_position bekommt keinen Trigger —
-- sie hat die Spalte nicht.
-- ---------------------------------------------------------------------------

create trigger preisliste_geaendert_am
  before update on public.preisliste
  for each row execute function private.setze_geaendert_am();

create trigger preisliste_uebersteuerung_geaendert_am
  before update on public.preisliste_uebersteuerung
  for each row execute function private.setze_geaendert_am();

-- ---------------------------------------------------------------------------
-- Die Standardliste (F-40).
--
-- Aussaat in einer Migration, anders als beim Erstadmin — und der Unterschied
-- ist wichtig. Ein Admin ist umgebungsabhaengig: Eine Migration legte ihn in
-- jedem kuenftigen Klon an, und dort erwartete ihn niemand. Die Standardliste
-- dagegen ist strukturell: JEDE Umgebung braucht genau eine, sie traegt keine
-- Berechtigung, und ohne sie faellt die Preisaufloesung leer aus und kein
-- einziger Verkauf ist buchbar.
--
-- Die Kennung ist fest, damit Aufloesung, Pflegemaske und Tests sie ohne Suche
-- finden. on conflict do nothing, damit ein erneuter Lauf nichts umwirft.
-- ---------------------------------------------------------------------------

insert into public.preisliste (id, bezeichnung, ist_standard)
values ('44444444-4444-4444-8444-000000000001', 'Standardpreise', true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Privilegien und RLS.
--
-- Nur select, und spaltenweise. Kein Schreibprivileg: Die Pflegemaske kommt
-- mit Etappe 10, und bis dahin soll niemand schreiben koennen.
--
-- preisliste_position bekommt AUCH DANN kein update-Privileg. Sie ist die
-- einzige Stammdatentabelle mit dieser Einschraenkung, und F-44 ist der Grund.
-- Der Unveraenderlichkeitstrigger aus 20260903080000 sichert sie zusaetzlich
-- gegen alles, was nicht ueber die REST-API kommt.
-- ---------------------------------------------------------------------------

revoke all on table public.preisliste                from anon, authenticated;
revoke all on table public.preisliste_position       from anon, authenticated;
revoke all on table public.preisliste_uebersteuerung from anon, authenticated;

grant select (id, bezeichnung, ist_standard, gueltig_von, gueltig_bis,
              wiederholungsregel, aktiv, erstellt_am, geaendert_am)
  on table public.preisliste to authenticated;

grant select (id, preisliste_id, artikel_id, preis_cent, gueltig_ab, erstellt_am)
  on table public.preisliste_position to authenticated;

grant select (id, preisliste_id, nutzer_id, gilt_ab, gilt_bis, erstellt_am, geaendert_am)
  on table public.preisliste_uebersteuerung to authenticated;

alter table public.preisliste                enable row level security;
alter table public.preisliste_position       enable row level security;
alter table public.preisliste_uebersteuerung enable row level security;

-- ---------------------------------------------------------------------------
-- Lesepolicies.
--
-- Alle drei Tabellen darf jeder Angemeldete mit gueltigem Profil lesen, auch
-- die Rolle benutzer: Ohne Preis zeigt die Kasse keine Kachel, und F-15
-- verlangt ausdruecklich, dass sie anzeigt, welche Liste gerade gilt — dafuer
-- muss sie Liste und Uebersteuerung sehen.
--
-- Preise sind kein Geheimnis. Sie stehen an der Theke.
--
-- Die Bedingung ist nicht `true`, sondern der Rollennachschlag: Er liefert
-- NULL bei fehlendem oder gesperrtem Profil, und `NULL is not null` ist false.
-- Ein gesperrter Nutzer sieht damit beim NAECHSTEN Zugriff nichts mehr, nicht
-- erst nach Ablauf seines Tokens (F-03).
--
-- (select ...) mit Klammern: einmal je Anweisung statt einmal je Zeile.
-- ---------------------------------------------------------------------------

create policy preisliste_lesen on public.preisliste
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

create policy preisliste_position_lesen on public.preisliste_position
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

create policy preisliste_uebersteuerung_lesen on public.preisliste_uebersteuerung
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

comment on policy preisliste_position_lesen on public.preisliste_position is
  'Auch die Rolle benutzer liest Preise — ohne sie kann die Kasse nicht '
  'kassieren. Die volle Historie ist dabei sichtbar; ein Preis von gestern '
  'ist kein schutzwuerdiges Datum.';
