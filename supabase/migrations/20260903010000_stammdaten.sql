-- ---------------------------------------------------------------------------
-- Stammdaten: kategorie, artikel, lieferant.
--
-- Erste Migration von Etappe 3. Sie legt KEINE Buchungstabelle an — die
-- Unterscheidung traegt die ganze Rechtevergabe dieses Projekts:
--
--   Stammdaten  duerfen Verwalter und Admin ueber die REST-API schreiben,
--               durchgesetzt durch RLS-Policies. Sie tragen keine Betraege,
--               die sich summieren, und ein Fehler ist korrigierbar.
--   Buchungen   darf NIEMAND ueber die REST-API schreiben, auch kein Admin.
--               Dort gibt es kein insert-Privileg, und geschrieben wird
--               ausschliesslich durch security-definer-Funktionen mit eigenem
--               Guard (Leitplanke 1).
--
-- Die Schreibpolicies fuer Stammdaten kommen in Etappe 4 zusammen mit der
-- Pflegemaske. Hier steht nur, was Etappe 3 braucht: die Tabellen, das
-- Leseprivileg und RLS.
--
-- Rechte kommen NICHT von selbst: 20260902150300_grundrechte.sql hat die
-- Supabase-Vorgabe abgestellt, die jeder neuen Tabelle arwdDxtm an anon und
-- authenticated mitgab. Wer hier ein grant vergisst, bekommt eine Tabelle, die
-- die Anwendung nicht sieht — das ist kein Fehler, das ist die Absicht.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- kategorie — Gruppierung der Kacheln in der Kassenansicht.
-- ---------------------------------------------------------------------------

create table public.kategorie (
  id            uuid        primary key default gen_random_uuid(),
  bezeichnung   text        not null,
  -- Die Reihenfolge am Tresen ist eine fachliche Angabe, keine alphabetische:
  -- "Bier" gehoert nach vorn, "Sonstiges" nach hinten.
  sortierung    integer     not null default 100,
  aktiv         boolean     not null default true,
  erstellt_am   timestamptz not null default now(),
  geaendert_am  timestamptz not null default now(),

  constraint kategorie_bezeichnung_gefuellt
    check (btrim(bezeichnung) <> '' and length(bezeichnung) <= 60)
);

-- Zwei Kategorien gleichen Namens waeren am Tresen nicht unterscheidbar.
create unique index kategorie_bezeichnung_eindeutig
  on public.kategorie (btrim(lower(bezeichnung)));

comment on table public.kategorie is
  'Gruppierung der Artikel fuer die Kachelansicht (F-11). Stammdaten, keine '
  'Buchungstabelle: ab Etappe 4 per RLS durch Verwalter und Admin pflegbar.';

-- ---------------------------------------------------------------------------
-- lieferant — Einkaufsquelle. Wird erst in Etappe 9 bebucht, steht aber hier,
-- weil wareneingang ihn als Fremdschluessel braucht und der Schema-Vertrag
-- dieser Etappe vollstaendig sein soll.
-- ---------------------------------------------------------------------------

create table public.lieferant (
  id            uuid        primary key default gen_random_uuid(),
  name          text        not null,
  kontakt       text,
  aktiv         boolean     not null default true,
  erstellt_am   timestamptz not null default now(),
  geaendert_am  timestamptz not null default now(),

  constraint lieferant_name_gefuellt
    check (btrim(name) <> '' and length(name) <= 120),
  -- Auch der Freitext bekommt eine Grenze. Ohne sie waere die einzige Schranke
  -- die Seitengroesse, und der Fehler kaeme als 54000 aus dem Btree statt als
  -- verstaendliche Bedingungsverletzung.
  constraint lieferant_kontakt_laenge
    check (kontakt is null or length(kontakt) <= 500)
);

create unique index lieferant_name_eindeutig
  on public.lieferant (btrim(lower(name)));

comment on table public.lieferant is
  'Einkaufsquelle (F-20). Wird ab Etappe 9 bebucht.';

-- ---------------------------------------------------------------------------
-- artikel — Getraenkestammdaten.
--
-- einkaufspreis_cent ist NULLBAR, und das ist eine fachliche Aussage: Solange
-- kein Wareneingang gebucht wurde, ist der Einstandspreis schlicht unbekannt.
-- Eine 0 waere eine Luege und ergaebe im Rohertrag (F-62) einen Gewinn in
-- voller Hoehe des Umsatzes. Der Client rechnet damit ausdruecklich nicht
-- weiter — siehe die Begruendung fuer strictNullChecks in tsconfig.app.json.
--
-- gebinde_groesse dient dem Bestellvorschlag (F-24): 25 fehlende Einheiten bei
-- Gebindegroesse 24 ergeben zwei Gebinde. Am Bon wird sie als Schnappschuss
-- mitgeschrieben, damit eine spaetere Aenderung den Beleg nicht
-- unnachvollziehbar macht.
-- ---------------------------------------------------------------------------

create table public.artikel (
  id                  uuid        primary key default gen_random_uuid(),
  bezeichnung         text        not null,
  -- Freitext und keine Zahl: "0,5 l", "0,33 l", "Glas", "Flasche". Eine
  -- Normierung auf Milliliter waere fuer Wein im Glas und Schnaps falsch.
  groesse             text,
  kategorie_id        uuid        not null references public.kategorie (id) on delete restrict,
  gebinde_groesse     integer     not null default 1,
  einkaufspreis_cent  integer,
  mindestbestand      integer     not null default 0,
  zielbestand         integer     not null default 0,
  aktiv               boolean     not null default true,
  erstellt_am         timestamptz not null default now(),
  geaendert_am        timestamptz not null default now(),

  constraint artikel_bezeichnung_gefuellt
    check (btrim(bezeichnung) <> '' and length(bezeichnung) <= 80),
  -- groesse geht in den eindeutigen Index unten ein. Ohne Grenze meldet ein
  -- sehr langer Wert nicht diese Bedingung, sondern
  -- "54000: index row size exceeds btree version 4 maximum" — eine Meldung,
  -- die am Tresen niemand deuten kann und die die Pflegemaske aus Etappe 4
  -- unveraendert durchreichte.
  constraint artikel_groesse_laenge
    check (groesse is null or length(groesse) <= 40),
  constraint artikel_gebinde_groesse_positiv
    check (gebinde_groesse > 0),
  -- Geld in Cent als Ganzzahl (N-06). Negativ waere sinnlos, NULL dagegen
  -- ausdruecklich erlaubt.
  constraint artikel_einkaufspreis_nicht_negativ
    check (einkaufspreis_cent is null or einkaufspreis_cent >= 0),
  constraint artikel_bestaende_nicht_negativ
    check (mindestbestand >= 0 and zielbestand >= 0)
);

-- Zwei Kacheln "Pils 0,5 l" waeren am Tresen ein Bedienfehler mit Ansage. Der
-- Index greift auch fuer deaktivierte Artikel: Wer einen alten Artikel wieder
-- braucht, schaltet ihn aktiv, statt einen zweiten anzulegen — sonst zerfiele
-- die Bestandshistorie auf zwei Kennungen.
--
-- coalesce, weil groesse nullbar ist und NULL in einem eindeutigen Index als
-- verschieden gilt: ohne das duerfte "Pils" ohne Groesse beliebig oft
-- entstehen.
create unique index artikel_bezeichnung_groesse_eindeutig
  on public.artikel (btrim(lower(bezeichnung)), coalesce(btrim(lower(groesse)), ''));

-- Fremdschluessel bekommen in Postgres KEINEN Index von selbst. Ohne ihn
-- scannt jede Kachelabfrage nach Kategorie die ganze Tabelle, und das
-- on delete restrict oben pruefte ebenfalls per Seq Scan.
create index artikel_kategorie_id_idx on public.artikel (kategorie_id);

comment on table public.artikel is
  'Getraenkestammdaten (F-30). Stammdaten, keine Buchungstabelle.';

comment on column public.artikel.einkaufspreis_cent is
  'Letzter bekannter Einstandspreis je Einheit in Cent. NULL bedeutet '
  'unbekannt, nicht null — eine 0 ergaebe im Rohertrag einen Gewinn in Hoehe '
  'des vollen Umsatzes (F-62).';

comment on column public.artikel.gebinde_groesse is
  'Einheiten je Gebinde, fuer den Bestellvorschlag (F-24). Am Wareneingang '
  'wird sie als Schnappschuss mitgeschrieben (F-21).';

-- ---------------------------------------------------------------------------
-- geaendert_am fortschreiben. Die Triggerfunktion stammt aus
-- 20260902150200_nutzer_profil_policies.sql und wird hier mitbenutzt.
-- ---------------------------------------------------------------------------

create trigger kategorie_geaendert_am
  before update on public.kategorie
  for each row execute function private.setze_geaendert_am();

create trigger lieferant_geaendert_am
  before update on public.lieferant
  for each row execute function private.setze_geaendert_am();

create trigger artikel_geaendert_am
  before update on public.artikel
  for each row execute function private.setze_geaendert_am();

-- ---------------------------------------------------------------------------
-- Privilegien und RLS.
--
-- Reihenfolge wie in nutzer_profil: erst revoke, dann spaltenweises grant,
-- dann RLS, dann Policy. Das tabellenweite revoke ist nach der
-- grundrechte-Migration streng genommen ueberfluessig; es steht trotzdem da,
-- damit die Absicht in dieser Datei nachlesbar ist und ein spaeter
-- versehentlich vergebenes Recht auffaellt.
--
-- Spaltenweise vergeben, nie tabellenweit: Ein spaeteres spaltenbezogenes
-- revoke gegen ein tabellenweites grant waere ein No-Op. Kommt eine Spalte
-- hinzu, ist sie damit nicht automatisch lesbar — das ist der Sinn.
-- ---------------------------------------------------------------------------

revoke all on table public.kategorie from anon, authenticated;
revoke all on table public.lieferant from anon, authenticated;
revoke all on table public.artikel   from anon, authenticated;

grant select (id, bezeichnung, sortierung, aktiv, erstellt_am, geaendert_am)
  on table public.kategorie to authenticated;

grant select (id, name, kontakt, aktiv, erstellt_am, geaendert_am)
  on table public.lieferant to authenticated;

-- einkaufspreis_cent fehlt hier ABSICHTLICH.
--
-- Spezifikation Abschnitt 3 stellt "Auswertungen einsehen" fuer die Rolle
-- benutzer auf nein, und der Einstandspreis ist genau der Rohstoff des
-- Rohertrags (F-62) und der bewerteten Inventurdifferenz (F-65). Waere die
-- Spalte hier vergeben, koennte eine Tresenkraft mit ihrem eigenen Token
-- /rest/v1/artikel?select=einkaufspreis_cent aufrufen und saemtliche
-- Einstandspreise lesen — die Oberflaeche hielte sie nicht auf, das Bundle ist
-- oeffentlich.
--
-- Eine Policy kann das NICHT heilen: RLS filtert Zeilen, keine Spalten, und
-- alle drei App-Rollen sind fuer Postgres dieselbe Rolle authenticated
-- (Leitplanke 4). Die spaltenweise Vergabe ist das einzige Werkzeug, das hier
-- greift.
--
-- FUER SPAETERE ETAPPEN: Verwalter und Admin brauchen den Wert sehr wohl —
-- E4 zum Pflegen, E9 fuer den Wareneingang, E11 fuer den Rohertrag. Er kommt
-- dort ueber eine security-definer-Funktion mit eigenem Rollen-Guard, nicht
-- ueber ein nachtraegliches grant auf diese Spalte. Wer hier ergaenzt, oeffnet
-- sie fuer alle drei Rollen gleichzeitig.
grant select (id, bezeichnung, groesse, kategorie_id, gebinde_groesse,
              mindestbestand, zielbestand, aktiv,
              erstellt_am, geaendert_am)
  on table public.artikel to authenticated;

alter table public.kategorie enable row level security;
alter table public.lieferant enable row level security;
alter table public.artikel   enable row level security;

-- ---------------------------------------------------------------------------
-- Lesepolicies.
--
-- Stammdaten darf jeder Angemeldete mit gueltigem Profil lesen — auch ein
-- Benutzer, denn ohne Artikel gibt es keine Kachel und ohne Kategorie keine
-- Ordnung.
--
-- Die Bedingung ist NICHT `true`, sondern der Rollennachschlag. Er liefert
-- NULL fuer ein fehlendes oder deaktiviertes Profil, und `NULL is not null`
-- ist false — ein gesperrter Nutzer sieht also auch die Stammdaten nicht mehr,
-- und zwar beim naechsten Zugriff statt erst nach Ablauf seines Tokens (F-03).
--
-- (select ...) mit Klammern: erzwingt die Auswertung einmal je Anweisung statt
-- einmal je Zeile. Ohne die Klammern holt man sich bei hundert Artikeln
-- hundert Rollennachschlaege.
--
-- Auch deaktivierte Artikel sind lesbar. Ein Bon aus dem Vorjahr verweist auf
-- sie, und ein Bericht ohne Artikelnamen waere unbrauchbar. Ausgeblendet wird
-- in der Kassenansicht, nicht in der Policy.
-- ---------------------------------------------------------------------------

create policy kategorie_lesen on public.kategorie
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

-- Lieferanten sind Einkaufsdaten. Abschnitt 3 der Spezifikation stellt
-- "Wareneingang buchen" fuer die Rolle benutzer auf nein; Name und
-- Kontaktdaten der Bezugsquellen gehen sie nichts an.
--
-- Hier reicht eine Policy, anders als beim Einstandspreis: Die GANZE Tabelle
-- ist verwalterpflichtig, das laesst sich zeilenweise ausdruecken. Der
-- Vergleich nutzt die Ordnung des Enums public.rolle, das aufsteigend nach
-- Befugnis angelegt ist. NULL >= 'verwalter' ergibt NULL und damit falsch —
-- ein Nutzer ohne Profil oder mit gesperrtem Konto faellt durch, ohne
-- Sonderfall.
create policy lieferant_lesen on public.lieferant
  for select to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

create policy artikel_lesen on public.artikel
  for select to authenticated
  using ((select private.aktuelle_rolle()) is not null);

comment on policy lieferant_lesen on public.lieferant is
  'Nur Verwalter und Admin. Lieferantendaten gehoeren zum Einkauf, den die '
  'Rolle benutzer laut Spezifikation Abschnitt 3 nicht fuehrt.';

comment on policy artikel_lesen on public.artikel is
  'Jeder Angemeldete mit aktivem Profil darf Artikel lesen. Deaktivierte '
  'Artikel bleiben sichtbar, weil alte Bons auf sie verweisen; ausgeblendet '
  'wird in der Kassenansicht.';
