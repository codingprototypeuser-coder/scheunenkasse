-- ---------------------------------------------------------------------------
-- Schreibrechte fuer Stammdaten (Etappe 4).
--
-- Das ist die Ausnahme, die 20260903010000_stammdaten.sql angekuendigt hat:
-- "Die Schreibpolicies fuer Stammdaten kommen in Etappe 4 zusammen mit der
-- Pflegemaske." Sie ist zulaessig, weil Stammdaten keine Betraege tragen, die
-- sich summieren, und ein Fehler korrigierbar ist. Fuer Buchungstabellen gilt
-- sie NICHT und wird nie gelten.
--
-- artikel bleibt bewusst aussen vor: Anlegen und Aendern beruehren dort zwei
-- Tabellen (Artikel und Preisstand) und die rollengesperrte Spalte
-- einkaufspreis_cent. Das geht ueber public.artikel_speichern.
--
-- Spaltenweise vergeben, wie ueberall in diesem Projekt: Kommt spaeter eine
-- Spalte hinzu, ist sie damit nicht automatisch beschreibbar. geaendert_am
-- fehlt ausdruecklich — den setzt der Trigger, und ein Schreibrecht darauf
-- waere die Erlaubnis, den Zeitstempel zu faelschen.
-- ---------------------------------------------------------------------------

grant insert (bezeichnung, sortierung, aktiv),
      update (bezeichnung, sortierung, aktiv)
  on table public.kategorie to authenticated;
grant delete on table public.kategorie to authenticated;

grant insert (name, kontakt, aktiv),
      update (name, kontakt, aktiv)
  on table public.lieferant to authenticated;
grant delete on table public.lieferant to authenticated;

-- ---------------------------------------------------------------------------
-- Die Policies.
--
-- Drei je Tabelle, weil Postgres INSERT, UPDATE und DELETE getrennt fuehrt.
-- UPDATE braucht BEIDE Haelften: `using` entscheidet, welche Zeile ueberhaupt
-- sichtbar ist, `with check` prueft das Ergebnis. Ohne `with check` koennte
-- eine Zeile in einen Zustand geschrieben werden, den die Policy nie
-- durchgelassen haette — hier ist die Bedingung zwar zeilenunabhaengig, aber
-- die Gewohnheit rettet den Fall, in dem sie es einmal nicht ist.
--
-- (select ...) mit Klammern: einmal je Anweisung statt einmal je Zeile.
--
-- NULL faellt zu: NULL >= 'verwalter' ergibt NULL und damit falsch. Ein
-- gesperrter Nutzer schreibt nichts, und zwar beim naechsten Zugriff (F-03).
-- ---------------------------------------------------------------------------

create policy kategorie_anlegen on public.kategorie
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy kategorie_aendern on public.kategorie
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy kategorie_loeschen on public.kategorie
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_anlegen on public.lieferant
  for insert to authenticated
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_aendern on public.lieferant
  for update to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter')
  with check ((select private.aktuelle_rolle()) >= 'verwalter');

create policy lieferant_loeschen on public.lieferant
  for delete to authenticated
  using ((select private.aktuelle_rolle()) >= 'verwalter');

comment on policy kategorie_anlegen on public.kategorie is
  'Verwalter und Admin. Ein abgewiesenes insert wirft 42501; ein abgewiesenes '
  'update oder delete wirft NICHT, es trifft null Zeilen — der Test prueft '
  'deshalb die Zeile und nicht den Fehlercode.';
