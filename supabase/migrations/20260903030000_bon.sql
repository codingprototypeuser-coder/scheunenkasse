-- ---------------------------------------------------------------------------
-- Bon und Bonposition — die erste Buchungstabelle des Projekts.
--
-- Ab hier gilt die Regel, die alles andere traegt: KEIN Schreibprivileg fuer
-- authenticated, auf keiner Spalte, fuer keine Rolle, auch nicht per Policy.
-- Eine Policy prueft EINE Zeile gegen EIN Praedikat; sie kann nicht
-- garantieren, dass zum Bon auch Positionen und Bestandsbewegungen entstehen
-- (N-04), dass die Summe passt oder dass der Preis nicht erfunden ist. Eine
-- INSERT-Policy auf bon waere nicht ueberfluessig, sondern der Weg, alle drei
-- Regeln zu umgehen.
--
-- Geschrieben wird ausschliesslich durch public.kassieren (Migration
-- 20260903100000) mit eigenem Rollen-Guard.
--
-- Vier Entscheidungen dieser Datei:
--
--   DIE KENNUNG KOMMT VOM CLIENT. bon.id hat KEINE Vorgabe. Sie ist die vom
--   Geraet erzeugte UUID aus N-04 und damit der Schluessel der Idempotenz:
--   Dieselbe Kennung zweimal gesendet ergibt genau einen Bon. Eine Vorgabe
--   gen_random_uuid() waere bequem und wuerde genau diese Eigenschaft still
--   aushebeln — ein Wiederholungsversuch bekaeme eine neue Kennung und damit
--   einen zweiten Bon.
--
--   DAS BONJAHR RECHNET DIE DATENBANK, in Europe/Berlin (N-07). Ein Trigger
--   traegt es aus kassiert_am ein; der Client nennt es gar nicht. Als
--   generierte Spalte ginge das nicht: Die Zeitzonenumrechnung ist STABLE und
--   nicht IMMUTABLE, weil sich Zeitzonendefinitionen aendern koennen, und
--   generierte Spalten verlangen IMMUTABLE.
--
--   DER STORNO-VERWEIS STEHT AUF DEM GEGENBON. Stuende er auf dem Original,
--   muesste eine bereits eingefrorene Zeile geaendert werden, und der
--   Unveraenderlichkeitstrigger braeuchte eine Hintertuer. So genuegt ein
--   partieller eindeutiger Index, um das Doppelstorno zu verhindern.
--
--   Was dieser Index NICHT leistet, damit es niemand annimmt: Er sichert
--   ausschliesslich zu, dass es zu einem Original hoechstens EINEN Gegenbon
--   gibt. Er sagt nichts darueber, ob die Positionen des Gegenbons die des
--   Originals spiegeln, ob die Summen sich aufheben oder ob das Original selbst
--   schon ein Gegenbon war. Diese Beziehungen betreffen zwei Zeilen und lassen
--   sich als Tabellenbedingung nicht ausdruecken; sie sind Sache der
--   Storno-RPC aus Etappe 6, die das Original ohnehin lesen muss, um die
--   gespiegelten Positionen zu bilden. Wer sie dort vergisst, bekommt eine
--   legale Zeile mit falschem Inhalt.
--
--   VOLLSTAENDIGKEIT IST EINE DATENBANKREGEL, keine Zusage der RPC. Zwei
--   aufgeschobene Bedingungstrigger pruefen beim Commit, dass jeder Bon
--   Positionen hat und dass seine Summe zu ihnen passt. Sie richten sich
--   ausdruecklich auch gegen die eigene RPC — das ist der Punkt.
--
-- Fehlercodes dieser Migration:
--   SK010  Bon ohne Positionen
--   SK011  gespeicherte Summe passt nicht zu den Positionen
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Der Profilnachschlag — Geschwister von private.aktuelle_rolle().
--
-- Jede Buchung braucht ein nutzer_id aus nutzer_profil, nicht die auth.uid().
-- Beides auseinanderzuhalten ist der Sinn von N-09: Wird ein Anmeldekonto
-- geloescht, bleibt das Profil als historischer Namenstraeger stehen und alle
-- Bons bleiben zuordenbar.
--
-- Dieselben vier Eigenschaften wie beim Rollennachschlag, aus denselben
-- Gruenden: Schema private (kein REST-Endpunkt), security definer
-- (rekursionsfrei), stable (einmal je Anweisung auswertbar), search_path = ''
-- (kein Uebersteuern per pg_temp). NULL bei fehlendem oder gesperrtem Profil,
-- damit jeder Guard fail-closed scheitert (F-03).
-- ---------------------------------------------------------------------------

create or replace function private.aktuelles_profil_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select np.id
    from public.nutzer_profil np
   where np.auth_user_id = (select auth.uid())
     and np.aktiv
$$;

comment on function private.aktuelles_profil_id() is
  'Profilkennung des Aufrufers, oder NULL bei fehlendem und bei gesperrtem '
  'Profil (F-03). Nicht zu verwechseln mit auth.uid(): Buchungen zeigen auf '
  'das Profil, damit ein geloeschtes Anmeldekonto das Kassenbuch nicht '
  'zerreisst (N-09).';

revoke all on function private.aktuelles_profil_id() from public, anon;
grant execute on function private.aktuelles_profil_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Das Bonjahr (F-13).
--
-- Ein Verkauf am 31.12. um 23:30 UTC findet in Berlin bereits am 1.1. statt
-- und gehoert in die Nummernfolge des neuen Jahres. Wer hier UTC rechnet,
-- merkt es genau einmal im Jahr — und dann liegt der Jahresbericht daneben.
--
-- Eine Funktion und nicht ein Ausdruck an drei Stellen: Die RPC braucht das
-- Jahr, um die Nummer zu ziehen, der Trigger, um es einzutragen. Zwei
-- Schreibweisen derselben Regel driften.
-- ---------------------------------------------------------------------------

create or replace function private.bon_jahr(zeitpunkt timestamptz)
returns integer
language sql
stable
set search_path = ''
as $$
  select extract(year from (zeitpunkt at time zone 'Europe/Berlin'))::integer
$$;

comment on function private.bon_jahr(timestamptz) is
  'Kalenderjahr eines Zeitpunkts in Europe/Berlin (N-07). Grundlage der je '
  'Jahr fortlaufenden Bonnummer.';

revoke all on function private.bon_jahr(timestamptz) from public, anon;
grant execute on function private.bon_jahr(timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- zahlart (F-16).
--
-- In Version 1 gibt es nur Bargeld. Die Aufzaehlung steht trotzdem hier: Sie
-- ist der Erweiterungspfad fuer Deckel oder Kartenzahlung, und ein spaeteres
-- alter type ... add value ist billig. Ein nachtraeglich eingefuehrtes Feld an
-- einer unveraenderlichen Tabelle waere es nicht.
-- ---------------------------------------------------------------------------

create type public.zahlart as enum ('bargeld');

comment on type public.zahlart is
  'Zahlart eines Bons. Version 1 kennt nur bargeld (F-16, Abschnitt 8); '
  'weitere Werte kommen per alter type ... add value hinzu.';

-- ---------------------------------------------------------------------------
-- Der Bonnummernzaehler.
--
-- Bewusst KEINE Postgres-Sequenz je Jahr: Die muesste per dynamischem DDL im
-- Buchungspfad entstehen, und ein create sequence mitten in kassieren waere
-- eine schwer zu ueberblickende Nebenwirkung.
--
-- Stattdessen eine Zeile je Jahr, hochgezaehlt mit
-- insert ... on conflict do update ... returning. Das nimmt in einer einzigen
-- Anweisung die Sperre und liefert die Nummer; ein select-dann-update haette
-- zwischen beiden Schritten ein Fenster fuer eine doppelte Nummer.
--
-- Der Preis ist eine kurze Serialisierung: Alle gleichzeitigen Buchungen eines
-- Jahres warten auf dieselbe Zeile, fuer die Dauer der Transaktion. Bei zwei
-- oder drei Kassengeraeten am Tresen ist das nicht messbar. Fuer eine Kasse
-- mit hundert gleichzeitigen Buchungen waere es die falsche Bauform.
--
-- WICHTIG fuer die Sperrreihenfolge in kassieren: Diese Zeile wird als ERSTES
-- gesperrt, vor allen Artikeln. Nur eine ueberall gleiche Reihenfolge
-- verhindert die Verklemmung zweier Geraete.
--
-- Zu den Luecken, und hier praeziser als F-13: Die Spezifikation erlaubt sie
-- ausdruecklich und begruendet das damit, dass eine abgebrochene Buchung ihre
-- Nummer nicht zurueckgebe. Fuer eine SEQUENZ stimmt das — fuer diesen Zaehler
-- nicht. Er ist eine gewoehnliche Tabellenzeile und damit transaktional: Rollt
-- die Buchung zurueck, rollt die Nummer mit zurueck, und die naechste
-- Transaktion bekommt dieselbe. Diese Bauform erzeugt im Regelbetrieb also gar
-- keine Luecken.
--
-- Das ist eine Zugabe und kein Versprechen. Verlassen darf sich nichts darauf:
-- Lueckenlosigkeit ist nicht gefordert (F-13), sie waere im Mehrgeraetebetrieb
-- deutlich teurer zu garantieren, und wer sie braucht, muss sie ausdruecklich
-- fordern. Der Satz steht hier, weil ein Kommentar nicht das Gegenteil dessen
-- behaupten darf, was sein Code tut.
--
-- Liegt in private: Es ist ein Interna der Nummernvergabe, kein Datum der
-- Anwendung, und hat als REST-Endpunkt nichts verloren.
-- ---------------------------------------------------------------------------

create table private.bon_nummer_zaehler (
  jahr          integer primary key,
  letzte_nummer bigint  not null,

  constraint bon_nummer_zaehler_positiv check (letzte_nummer > 0)
);

comment on table private.bon_nummer_zaehler is
  'Je Jahr eine Zeile mit der zuletzt vergebenen Bonnummer (F-13). Ersetzt '
  'eine Sequenz je Jahr, die dynamisches DDL im Buchungspfad braeuchte.';

revoke all on table private.bon_nummer_zaehler from public, anon, authenticated;

create or replace function private.naechste_bonnummer(p_jahr integer)
returns bigint
language sql
volatile
set search_path = ''
as $$
  insert into private.bon_nummer_zaehler as z (jahr, letzte_nummer)
  values (p_jahr, 1)
  on conflict (jahr) do update set letzte_nummer = z.letzte_nummer + 1
  returning z.letzte_nummer
$$;

comment on function private.naechste_bonnummer(integer) is
  'Naechste Bonnummer des Jahres. Sperrt und zaehlt in einer Anweisung; ein '
  'select-dann-update haette dazwischen ein Fenster fuer eine doppelte '
  'Nummer. KEIN security definer — die Funktion laeuft im Rumpf der '
  'definer-RPC und braucht keine eigenen Rechte.';

-- Kein grant. Aufgerufen wird sie ausschliesslich aus dem Rumpf von
-- public.kassieren, der als Eigentuemer laeuft.
revoke all on function private.naechste_bonnummer(integer) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- bon — der Verkaufsvorgang.
--
-- Kein erstellt_am und kein geaendert_am, und beides mit Absicht:
-- empfangen_am IST die Serverzeit der Entstehung, ein zweites erstellt_am
-- daneben waere derselbe Wert unter anderem Namen und die Frage "welches gilt"
-- unbeantwortbar. Ein geaendert_am an einer unveraenderlichen Zeile
-- behauptete eine Moeglichkeit, die es nicht gibt.
--
-- Abweichung von der Sammelzeile in Abschnitt 7 der Spezifikation, die fuer
-- alle Tabellen id, erstellt_am und geaendert_am vorsieht.
-- ---------------------------------------------------------------------------

create table public.bon (
  -- KEINE Vorgabe. Die Kennung kommt vom Geraet (N-04) und traegt die
  -- Idempotenz.
  id                uuid           primary key,
  nummer            bigint         not null,
  -- Traegt der Trigger ein. Steht als eigene Spalte da, weil der eindeutige
  -- Index (jahr, nummer) sie braucht und die Zeitzonenumrechnung fuer eine
  -- generierte Spalte nicht immutable genug ist.
  jahr              integer        not null,
  nutzer_id         uuid           not null references public.nutzer_profil (id) on delete restrict,
  -- Mit welcher Liste gebucht wurde (F-44). on delete restrict: Eine Liste,
  -- nach der verkauft wurde, verschwindet nicht mehr.
  preisliste_id     uuid           not null references public.preisliste (id) on delete restrict,
  summe_cent        integer        not null,
  zahlart           public.zahlart not null default 'bargeld',
  -- Der Verweis steht auf dem GEGENBON und zeigt auf das Original.
  storniert_bon_id  uuid           references public.bon (id) on delete restrict,
  -- Nur am Gegenbon gefuellt (F-14). true bedeutet Rueckgabe: Geld hat den
  -- Kasten verlassen, Soll und Ist sinken gemeinsam, die Differenz bleibt
  -- null. false bedeutet Fehlbuchung: es lag nie Geld dafuer im Kasten, nur
  -- der Soll sinkt. Ohne diese Unterscheidung entstuende am Abend ein
  -- Scheinueberschuss, den niemand erklaeren kann.
  bargeld_zurueck   boolean,
  -- Der Verkaufszeitpunkt lag in einem bereits abgeschlossenen Zeitraum
  -- (F-19). Setzt die RPC, nicht der Client.
  nachtraeglich     boolean        not null default false,
  -- Geraetezeit des Verkaufs. Bestimmt Preis, Bonjahr und Zeitraum.
  kassiert_am       timestamptz    not null,
  -- Serverzeit des Eingangs. Ihre Differenz zu kassiert_am zeigt eine falsch
  -- gestellte Uhr, die Tragfaehigkeit des Offlinepuffers (F-69) und ist
  -- ueberhaupt erst das Kriterium fuer "nachtraeglich".
  empfangen_am      timestamptz    not null default now(),

  constraint bon_nummer_positiv check (nummer > 0),

  -- Die Angabe "Geld zurueck" ergibt nur am Gegenbon einen Sinn — und dort
  -- ist sie Pflicht. Beides in einer Bedingung, weil beide Haelften derselbe
  -- Gedanke sind.
  constraint bon_storno_angaben
    check ((storniert_bon_id is null) = (bargeld_zurueck is null)),

  -- Ein Gegenbon bucht zurueck; seine Summe kann nicht positiv sein. Ein
  -- gewoehnlicher Bon verkauft; seine Summe kann nicht negativ sein. Null ist
  -- beidesmal erlaubt — das Freigetraenk fuer die Helfer.
  constraint bon_storno_richtung
    check (case when storniert_bon_id is null
                then summe_cent >= 0
                else summe_cent <= 0 end),

  constraint bon_kein_selbststorno
    check (storniert_bon_id is distinct from id)
);

-- Fortlaufend je Jahr (F-13).
create unique index bon_nummer_je_jahr on public.bon (jahr, nummer);

-- Das Doppelstorno kostenlos verhindert: Zu jedem Original hoechstens ein
-- Gegenbon. Partiell, weil beliebig viele gewoehnliche Bons NULL tragen und
-- NULL im eindeutigen Index als verschieden gilt — ohne die Bedingung waere
-- der Index nur groesser, nicht falsch, aber die Absicht unlesbar.
create unique index bon_hoechstens_ein_storno
  on public.bon (storniert_bon_id) where storniert_bon_id is not null;

create index bon_nutzer_id_idx    on public.bon (nutzer_id);
create index bon_preisliste_id_idx on public.bon (preisliste_id);
-- Der Zugriffspfad des Kassenabschlusses: alle Bons eines Zeitraums.
create index bon_kassiert_am_idx  on public.bon (kassiert_am);

comment on table public.bon is
  'Verkaufsvorgang (F-13). Buchungstabelle: kein Schreibprivileg fuer '
  'authenticated, geschrieben ausschliesslich durch public.kassieren. Die '
  'Kennung kommt vom Geraet und traegt die Idempotenz (N-04).';

comment on column public.bon.bargeld_zurueck is
  'Nur am Gegenbon. true = Rueckgabe (Geld ist weg, Differenz bleibt null), '
  'false = Fehlbuchung (es lag nie Geld dafuer im Kasten, nur der Soll '
  'sinkt). Ohne die Unterscheidung entstuende ein Scheinueberschuss (F-14).';

-- ---------------------------------------------------------------------------
-- bon_position — Positionen mit historischem Verkaufs- UND Einstandspreis.
--
-- einstandspreis_cent ist nullbar, und das ist dieselbe fachliche Aussage wie
-- bei artikel.einkaufspreis_cent: Solange kein Wareneingang gebucht wurde, ist
-- der Einstandspreis unbekannt. Eine 0 ergaebe im Rohertrag (F-62) einen
-- Gewinn in voller Hoehe des Umsatzes.
--
-- Eingefroren, nicht nachgeschlagen: Wuerde der Rohertrag live gegen den
-- aktuellen Einkaufspreis gerechnet, aenderte sich der Ertrag eines
-- vergangenen Abends bei jeder neuen Lieferung — und der eingefrorene
-- Monatsabschluss (F-64) widerspraeche der Live-Auswertung.
-- ---------------------------------------------------------------------------

create table public.bon_position (
  id                  uuid        primary key default gen_random_uuid(),
  bon_id              uuid        not null references public.bon (id) on delete restrict,
  artikel_id          uuid        not null references public.artikel (id) on delete restrict,
  -- Positiv am Verkauf, negativ am Gegenbon. Nicht 0: Eine Position ohne
  -- Menge beschriebe nichts und faelschte trotzdem die Positionszahl.
  menge               integer     not null,
  einzelpreis_cent    integer     not null,
  einstandspreis_cent integer,
  erstellt_am         timestamptz not null default now(),

  constraint bon_position_menge_nicht_null
    check (menge <> 0),
  constraint bon_position_einzelpreis_nicht_negativ
    check (einzelpreis_cent >= 0),
  constraint bon_position_einstandspreis_nicht_negativ
    check (einstandspreis_cent is null or einstandspreis_cent >= 0)
);

-- Ein Artikel steht hoechstens einmal je Bon. Wer ihn zweimal antippt, erhoeht
-- die Menge (F-11) — die RPC fasst den Auftrag deshalb vor dem Schreiben
-- zusammen. Ohne diesen Index waeren zwei Zeilen desselben Artikels moeglich,
-- jede mit eigenem Preis, und der Bon zeigte denselben Artikel zweimal.
create unique index bon_position_eindeutig on public.bon_position (bon_id, artikel_id);

-- Fuer die Auswertung nach Artikel (F-60, F-61).
create index bon_position_artikel_id_idx on public.bon_position (artikel_id);

comment on column public.bon_position.einstandspreis_cent is
  'Am Bon eingefrorener Einstandspreis je Einheit (F-13, F-62). NULL bedeutet '
  'unbekannt. Nicht an authenticated vergeben — es ist der Rohstoff des '
  'Rohertrags.';

-- ---------------------------------------------------------------------------
-- Das Bonjahr eintragen.
--
-- BEFORE INSERT, damit die NOT-NULL-Bedingung danach greift: Bedingungen
-- werden nach den BEFORE-Zeilentriggern geprueft. Der Client kann das Jahr
-- also weder nennen noch faelschen — was er auch schriebe, wird ueberschrieben.
-- ---------------------------------------------------------------------------

create or replace function private.setze_bon_jahr()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.jahr := private.bon_jahr(new.kassiert_am);
  return new;
end;
$$;

comment on function private.setze_bon_jahr() is
  'Traegt bon.jahr aus kassiert_am in Europe/Berlin ein. Ueberschreibt einen '
  'mitgeschickten Wert — das Jahr ist keine Angabe des Clients.';

revoke all on function private.setze_bon_jahr() from public, anon, authenticated;

create trigger bon_jahr_setzen
  before insert on public.bon
  for each row execute function private.setze_bon_jahr();

-- ---------------------------------------------------------------------------
-- Vollstaendigkeit als Datenbankregel (N-04).
--
-- Zwei AUFGESCHOBENE Bedingungstrigger, einer je Richtung:
--
--   auf bon — faengt den Bon, der ohne Positionen gespeichert wurde
--   auf bon_position — faengt die Position, die einem laengst gebuchten Bon
--                      nachgeschoben wird und seine Summe verfaelschte
--
-- AUFGESCHOBEN ist notwendig, nicht bequem: Der Bon muss vor seinen Positionen
-- entstehen, sonst greift der Fremdschluessel nicht. Eine sofortige Pruefung
-- schluege deshalb bei JEDER gueltigen Buchung fehl.
--
-- SECURITY DEFINER, weil der Trigger die WAHRE Zahl der Positionen braucht.
-- Liefe er mit den Rechten des Aufrufers, filterte dessen RLS die Zeilen, und
-- ein Bon koennte die Pruefung mit halber Summe bestehen.
--
-- Diese Trigger richten sich ausdruecklich auch gegen public.kassieren selbst.
-- Die RPC laeuft als Eigentuemer und umgeht RLS; die fehlenden Privilegien
-- halten sie nicht auf. Was sie aufhaelt, ist genau das hier.
-- ---------------------------------------------------------------------------

create or replace function private.pruefe_bon_vollstaendig()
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
  -- IF statt eines case-AUSDRUCKS: plpgsql loest die Feldzugriffe BEIDER
  -- Zweige eines Ausdrucks auf, und new.bon_id gibt es am Trigger auf bon
  -- nicht — der Aufruf braeche mit 42703 ab. Zwei Anweisungen, von denen nur
  -- die genommene ausgewertet wird.
  if tg_table_name = 'bon' then
    ziel_id := new.id;
  else
    ziel_id := new.bon_id;
  end if;

  select b.summe_cent into soll from public.bon b where b.id = ziel_id;
  if not found then
    -- Der Bon ist in derselben Transaktion wieder verschwunden. Dann gibt es
    -- nichts zu pruefen.
    return null;
  end if;

  select count(*),
         coalesce(sum(bp.menge::bigint * bp.einzelpreis_cent), 0)
    into anzahl, summe
    from public.bon_position bp
   where bp.bon_id = ziel_id;

  if anzahl = 0 then
    raise exception 'Der Bon wurde ohne Positionen gespeichert und ist damit unvollständig. Bitte den Vorgang wiederholen.'
      using errcode = 'SK010';
  end if;

  if summe <> soll then
    raise exception 'Die gespeicherte Bonsumme passt nicht zu den Positionen (% statt %). Der Bon wurde nicht gebucht.',
                    soll, summe
      using errcode = 'SK011';
  end if;

  return null;
end;
$$;

comment on function private.pruefe_bon_vollstaendig() is
  'Aufgeschobene Vollstaendigkeitspruefung (N-04): jeder Bon hat Positionen, '
  'und seine Summe ist deren Summe. Richtet sich ausdruecklich auch gegen '
  'public.kassieren, das als Eigentuemer laeuft und RLS umgeht.';

revoke all on function private.pruefe_bon_vollstaendig() from public, anon, authenticated;

create constraint trigger bon_vollstaendig
  after insert on public.bon
  deferrable initially deferred
  for each row execute function private.pruefe_bon_vollstaendig();

create constraint trigger bon_position_summe_stimmt
  after insert on public.bon_position
  deferrable initially deferred
  for each row execute function private.pruefe_bon_vollstaendig();

-- ---------------------------------------------------------------------------
-- Privilegien und RLS.
--
-- Nur select. Kein insert, kein update, kein delete — fuer niemanden.
-- ---------------------------------------------------------------------------

revoke all on table public.bon          from anon, authenticated;
revoke all on table public.bon_position from anon, authenticated;

grant select (id, nummer, jahr, nutzer_id, preisliste_id, summe_cent, zahlart,
              storniert_bon_id, bargeld_zurueck, nachtraeglich,
              kassiert_am, empfangen_am)
  on table public.bon to authenticated;

-- einstandspreis_cent fehlt hier ABSICHTLICH, aus demselben Grund wie
-- artikel.einkaufspreis_cent: Abschnitt 3 stellt "Auswertungen einsehen" fuer
-- die Rolle benutzer auf nein, und der eingefrorene Einstandspreis ist der
-- Rohstoff des Rohertrags (F-62). Waere er hier vergeben, laese eine
-- Tresenkraft ueber /rest/v1/bon_position?select=einstandspreis_cent die
-- Marge jedes Artikels — der Umweg ueber den Bon, nachdem die Spalte am
-- Artikel gesperrt wurde.
--
-- Verwalter bekommen ihn spaeter ueber eine security-definer-Funktion mit
-- eigenem Guard, nie ueber ein nachtraegliches grant auf diese Spalte.
grant select (id, bon_id, artikel_id, menge, einzelpreis_cent, erstellt_am)
  on table public.bon_position to authenticated;

alter table public.bon          enable row level security;
alter table public.bon_position enable row level security;

-- ---------------------------------------------------------------------------
-- Lesepolicies.
--
-- Ein Benutzer sieht seine EIGENEN Bons. Fremde nicht: Abschnitt 3 stellt
-- "Auswertungen einsehen" fuer die Rolle benutzer auf nein, und der Umsatz der
-- Kollegin ist genau das. Verwalter und Admin sehen alle — sie muessen
-- stornieren (F-14) und den Verlauf fuehren (F-54).
--
-- Beide Haelften fallen bei fehlendem Profil zu: NULL >= 'verwalter' ergibt
-- NULL, und nutzer_id = NULL ergibt NULL. Fail-closed ohne Sonderfall.
--
-- Der Kassenabschluss (F-50) braucht trotzdem den Umsatz ALLER Nutzer. Er
-- kommt nicht ueber diese Policy, sondern ueber eine security-definer-Funktion
-- mit eigenem Guard — die Policy ist kein Hindernis fuer ihn.
-- ---------------------------------------------------------------------------

create policy bon_lesen on public.bon
  for select to authenticated
  using (
    (select private.aktuelle_rolle()) >= 'verwalter'
    or nutzer_id = (select private.aktuelles_profil_id())
  );

-- Die Position folgt der Sichtbarkeit ihres Bons — woertlich: Der Unterausdruck
-- liest public.bon mit den Rechten des Aufrufers, dessen Policy also mitgilt.
-- Damit kann die Sichtbarkeit der Position nie von der des Bons abweichen,
-- auch nicht, wenn die Bonpolicy sich spaeter aendert. Eine hier abgeschriebene
-- Kopie der Bedingung wuerde genau dann auseinanderlaufen.
create policy bon_position_lesen on public.bon_position
  for select to authenticated
  using (exists (select 1 from public.bon b where b.id = bon_id));

comment on policy bon_lesen on public.bon is
  'Benutzer sehen nur eigene Bons, Verwalter und Admin alle. Der '
  'Kassenabschluss umgeht das ueber eine security-definer-Funktion.';
