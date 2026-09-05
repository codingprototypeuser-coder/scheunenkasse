# Etappe 4 — Nachlese: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.
> Ein frischer Umsetzer je Aufgabe, danach Review, danach enge Nachprüfung des Fix-Diffs.

**Herkunft:** `/code-review high 3` am 04.09.2026 nach dem Merge von PR #3 — zehn
verifizierte Befunde N1–N10 (Volltext im Ledger der Etappe 4 unter „Nachlese"). N3
(Artikel ohne Verkaufspreis) bleibt nach Ruling R54 des Nutzers unverändert; die Kasse in
Etappe 5 muss Artikel ohne Preis abweisen können.

**Goal:** Die neun übrigen Befunde beheben, ohne den Vertrag der Etappe zu brechen: drei
Datenbankbefunde (N1, N2, N5) über **neue** Migrationen — die Migrationen auf `main` sind
unveränderlich —, vier Oberflächenbefunde (N4, N6, N9, N10) und zwei Werkzeugbefunde
(N7, N8).

**Zweig:** `etappe-4-nachlese` von `main` (10cf9b7). Dev ist die Kladde, prod bekommt die
Migrationen erst am Ende, vor dem Merge, mit Freigabe.

**Spec:** `spezifikation_scheunenkasse.md` v0.7 ist die bindende Autorität; der Entwurf
`docs/superpowers/specs/2026-09-03-etappe-4-stammdaten-design.md` argumentiert aus ihr.
Wo dieser Plan von beiden abweicht, werden beide nachgezogen (Aufgabe 2 hebt die
Spezifikation auf 0.8).

---

## Global Constraints

Sie gelten für **jede** Aufgabe und stammen aus `CLAUDE.md` und der Spezifikation:

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren, Umlaute nur dort,
  wo jemand liest (Bildschirmtext, Markdown, `raise exception`-Sätze). Umlautfrei:
  Bezeichner, Dateinamen, SQL-Bezeichner, Codekommentare — auch in Zitaten (R34).
  Englisch in Commit-Nachrichten.
- **Geld** nur in Cent als Ganzzahl, in der Oberfläche nur `<Betrag cent={} />`.
- **Schichtung** `pages/ → components/ + data/ → lib/`, nie nach oben; `supabase.` nur in
  `src/lib/supabase.ts`, `src/data/*`, `src/auth/*`, `src/App.tsx` reicht den Client als
  Prop weiter (R17).
- **Jede Datenbankfunktion:** `security definer`, `set search_path = ''`,
  vollqualifizierte Namen, `revoke all … from public, anon`, gezieltes `grant execute`.
  Guards zweistufig, NULL zuerst (SK001 vor SK002).
- **Migrationen auf `main` sind unveränderlich.** Änderungen an bestehenden Funktionen
  kommen als neue Migration mit `create or replace`; eine Signaturänderung als
  `drop function <volle alte Signatur>` plus `create function`, mit erneutem
  `revoke`/`grant`/`comment`.
- **Nach jeder Migration:** `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)`
  (nie ausgeben), `npm run db:push`, `npm run test:db` — beide grün vor dem Commit. Nur
  dev (`cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`).
- **RED vor GREEN, Mutationen messen statt behaupten.** Jede Behauptung in einem
  Kommentar braucht eine Zusicherung (M4). Was in einer `db query`-Sitzung nicht
  nachstellbar ist (Nebenläufigkeit), sagt der Testkommentar ausdrücklich.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion; jede `raise exception` ein
  deutscher, am Tresen verständlicher Satz.
- **Git:** `git add` nur eigene Dateien, Commits mit `git commit --only <eigene Dateien>`,
  kein `git stash`, kein `git checkout --` auf uncommittete eigene Dateien, kein
  `git add -A`. Andere Umsetzer können parallel im selben Baum arbeiten.
- **Testdaten** mit Präfix `zzz-test-` und festen UUIDs; jede pgTAP-Datei endet mit
  `rollback`; RPC-Aufrufe in DO-Blöcken mit exception-Zweig (siehe `supabase/tests/README.md`).

## Reihenfolge und Parallelität

| Aufgabe | Inhalt | Dateien | läuft |
|---|---|---|---|
| 1 | N2, N5: Sperren und Reihenfolge | `supabase/migrations/20260904070000…`, `…080000…`, `supabase/tests/130`, `150` | zuerst, parallel zu 3 |
| 2 | N1: Bearbeitungsvertrag `artikel_speichern` | `…090000…`, `tests/140`, `src/lib/database.types.ts`, `src/data/artikel.ts` (+Test), `src/pages/verwaltung/Artikel.tsx` (+Test), Spezifikation 0.8, Entwurf | nach 1 |
| 3 | N7, N8: `db-abgleich` kennt Tabelle und DROP | `scripts/db-abgleich.mjs`, `scripts/db-abgleich.test.mjs`, `package.json` (eine Zeile), `docs/runbook.md` (ein Absatz) | parallel zu 1 |
| 4 | N9: `useAsync` behält Daten beim Nachladen, Fokus bleibt | `src/lib/useAsync.ts` (+Test), DOM-Tests der vier Seiten und `Bestand` | nach 2 |
| 5 | N4, N6, N10: Sperren während Arbeit, strenger Ganzzahl-Leser, Nachladen in der Zählmaske | `src/lib/ganzzahl.ts` (+Test), `Artikel.tsx`, `Kategorien.tsx`, `Lieferanten.tsx`, `Zaehlung.tsx` (+Tests) | nach 4 |
| 6 | Abnahme | — | zuletzt, dann Freigabe |

Aufgabe 1 und 3 teilen keine Datei; Aufgabe 3 fasst weder `vitest.config.ts` noch `src/`
an, damit `npm test` des anderen Umsetzers nie eine halb geschriebene Datei sieht (Vitest
liest nur `src/**`). Zwei pgTAP-Läufe dürfen nie gleichzeitig laufen (feste Kennungen),
deshalb 1 vor 2.

**Ruling R65 (Werkzeugtests):** Aufgabe 3 testet mit `node:test` unter `scripts/` und einem
eigenen Skript `test:tools`, nicht mit Vitest — damit sie parallel zu Aufgabe 1 laufen kann,
ohne `vitest.config.ts` oder `src/` anzufassen. Kostet, wenn falsch: ein zweiter Testläufer
im Repository.

**Ruling R67 (Verfahren):** Zwei Umsetzer dürfen parallel im selben Baum arbeiten, wenn ihre
Dateien disjunkt sind (1 und 3); jeder committet nur mit `git commit --only <eigene Dateien>`.
Reviews: Aufgaben 1 und 2 über `review-db.workflow.js` (art `db`), 4 und 5 (art `ui`),
Aufgabe 3 durch einen Einzelprüfer; nach jeder Fixrunde eine enge Nachprüfung. Kostet, wenn
falsch: ein verlorener Commit, den `git reflog` kennt.

---

## Aufgabe 1: Sperren und Reihenfolge in `artikel_loeschen` und `bestand_korrigieren` (N2, N5)

**Befund N2** (`20260904050000_rpc_artikel_loeschen.sql:47-59`): Die vier `exists`-Prüfungen
und das `delete` laufen ohne Sperre auf der Artikelzeile. Bucht `kassieren` gleichzeitig
(Einfügen in `bon_position` und `bestand_bewegung`, noch nicht committet), sehen die
Prüfungen nichts, das `delete` wartet am Fremdschlüssel, und nach dem Commit des Verkaufs
endet der Aufruf als rohes `23503`, als irreführendes `SK090` über die Kaskade in
`preisliste_position` oder — gegen `bestand_korrigieren`, das `artikel_bestand` mit
`for update` hält und dann `key share` auf der Artikelzeile braucht — als Verklemmung
`40P01`. Nie als das zugesagte `SK072`.

**Befund N5** (`20260904060000_rpc_bestand_korrigieren.sql:140-147` und `:188-203`): Die
Existenzprüfung der Artikel (SK071) steht VOR dem Idempotenz-Anker. Eine Wiederholung
einer bereits gebuchten Zählung, aus der inzwischen ein nie gebuchter Artikel gelöscht
wurde, bekommt SK071 statt `bereits_gebucht = true`; der Nutzer lädt neu, tippt die
Zählung unter neuer Kennung erneut ein und bucht die Differenzen ein zweites Mal — genau
die Gefahr, gegen die der Anker existiert. Zwischen Prüfung und Einfügen kann eine
Löschung außerdem als rohes `23503` durchschlagen.

**Ruling R59 — die tragende Überlegung, die in die Migrationskommentare gehört:** Ein `insert` mit
Fremdschlüssel nimmt `for key share` auf der referenzierten Artikelzeile. Der einzige
Zeilensperrmodus, der mit `key share` in Konflikt steht, ist `for update`. Deshalb:

1. `artikel_loeschen` sperrt die Artikelzeile mit `for update`, **bevor** es die vier
   Tabellen prüft. Ein laufender Verkauf ist dann entweder schon committet (die Prüfung
   sieht ihn → SK072) oder wartet auf unsere Sperre (er scheitert nach unserem Commit an
   seinem Fremdschlüssel — dieser umgekehrte Wettlauf, „Artikel während des Verkaufs
   gelöscht", bleibt Sache des Kassenclients in Etappe 5 und wird im Kommentar benannt,
   nicht behoben).
2. `bestand_korrigieren` nimmt je Zeile `for key share` auf der Artikelzeile, **bevor** es
   `artikel_bestand` mit `for update` sperrt. Damit erwerben beide Funktionen und der
   Trigger von `kassieren` ihre Sperren in derselben Reihenfolge — Artikel, dann
   Bestandszeile — und die Verklemmung aus N2 ist konstruktiv ausgeschlossen. Findet
   `key share` keine Zeile, ist das SK071 mit dem bisherigen Satz.
3. Der Anker (`insert into bestandskorrektur … on conflict do nothing`) rückt vor jede
   Datenprüfung — hinter die Formprüfungen (SK070), die keine Daten lesen. Eine
   Wiederholung antwortet dann `bereits_gebucht`, bevor irgendein Artikel geprüft wird,
   wie `kassieren` es macht. Eine Prüfung, die danach scheitert, rollt den Anker mit
   zurück — eine Exception verlässt die Funktion ohne Teilzustand.

Kostet, wenn R59 falsch ist: zwei Migrationen, die eine dritte korrigiert.

**Ruling R60 (Kehrseite von R59):** Der umgekehrte Wettlauf — ein Artikel wird gelöscht,
während ein Verkauf mit ihm noch läuft — endet in `kassieren` als rohes `23503`. Er ist
nicht Teil der Nachlese: Der Kassenclient in Etappe 5 muss „Artikel verschwunden" ebenso
behandeln wie „Artikel ohne Preis" (N3/R54). Kostet, wenn falsch: ein rohes 23503 an der
Kasse, bis Etappe 5 es fängt.

### Schritte

- [ ] **Schritt 1: RED in `supabase/tests/150_rpc_bestand_korrigieren.sql`.** Neuer
  Fall: Zählung mit zwei Artikeln unter Vorgangskennung V — A mit Differenz ≠ 0, B nie
  gebucht mit Differenz 0. Danach B über `public.artikel_loeschen` löschen (erlaubt, B hat
  keine Bewegung). Dann denselben Aufruf mit derselben V und derselben Nutzlast
  wiederholen: Zusicherung `bereits_gebucht = true`, `gebucht = 0`, Bestand von A
  unverändert, keine neue Bewegung. Heute wirft der zweite Aufruf SK071 — das ist das RED;
  im Bericht die rote Zeile zeigen.
  Zusätzlich strukturelle Zusicherungen (M4, weil Nebenläufigkeit in einer `db query`-
  Sitzung nicht nachstellbar ist — das steht so im Testkommentar): der Rumpf von
  `bestand_korrigieren` (`pg_get_functiondef`) enthält `for key share`, und dessen erste
  Fundstelle liegt vor der ersten Fundstelle von `for update`; der Anker-`insert` liegt
  vor der SK071-Meldung.
- [ ] **Schritt 2: RED in `supabase/tests/130_artikel_loeschbar.sql` (oder 140, wo
  `artikel_loeschen` heute geprüft wird):** strukturelle Zusicherung, dass der Rumpf von
  `artikel_loeschen` `for update` auf `public.artikel` enthält und diese Fundstelle vor der
  ersten `exists`-Prüfung auf `bon_position` liegt. Alle bestehenden Zusicherungen zu
  SK071/SK072 bleiben unverändert grün.
- [ ] **Schritt 3: Migration `20260904070000_rpc_artikel_loeschen_sperre.sql`** —
  `create or replace function public.artikel_loeschen(uuid)`: Guard unverändert; dann
  `select a.id into v_id from public.artikel a where a.id = p_artikel_id for update;`
  (`p_artikel_id is null` oder `not found` → SK071 mit dem bisherigen Satz); dann die vier
  Prüfungen → SK072; dann `delete`. `revoke`/`grant`/`comment on function` erneut setzen.
  Kommentarblock mit der Überlegung oben, umlautfrei.
- [ ] **Schritt 4: Migration `20260904080000_rpc_bestand_korrigieren_anker.sql`** —
  `create or replace` mit unveränderter Signatur. Die mengenbasierte Existenzprüfung
  (heute `:140-147`) entfällt; der Anker rückt hinter die SK070-Formprüfungen; in der
  Schleife je Zeile zuerst `perform 1 from public.artikel a where a.id = v_pos.artikel_id
  for key share; if not found then raise … SK071` (bisheriger Satz), dann das bestehende
  `select … from public.artikel_bestand … for update`. Die übrigen Kommentare (der Block
  zu `for update`, der Vergleich mit `kassieren`) werden dort nachgezogen, wo sie durch
  die Umstellung falsch würden. `revoke`/`grant`/`comment` erneut setzen.
- [ ] **Schritt 5: GREEN.** `npm run db:push` (dev), `npm run test:db` — alle Dateien
  grün, Zählung im Bericht (732 + neue). `npm run db:abbild > <scratchpad>/abbild-nachlese-1.txt
  && npm run db:abgleich <scratchpad>/abbild-nachlese-1.txt` → „Keine Abweichung".
  `npm run types` → `git diff src/lib/database.types.ts` muss leer sein (Signaturen
  unverändert); die Datei nicht committen.
- [ ] **Schritt 6: Entwurf nachziehen**, falls er die Reihenfolge „Artikel prüfen, dann
  Anker" beschreibt (grep über `design.md` nach `SK071`, `Anker`, `bereits_gebucht`).
  Keine Versionsänderung der Spezifikation in dieser Aufgabe (Ruling R66 — Aufgabe 2 hebt
  sie auf 0.8 und nimmt eine etwaige Wortlautänderung mit; im Bericht nennen, was sich
  ändern müsste).
- [ ] **Schritt 7: Commits** `fix(db): …` für Migrationen und Tests (ein Commit je
  Migration mit ihren Tests ist in Ordnung), `docs(spec): …` für den Entwurf.

**Abnahme:** RED-Zeile für Schritt 1 im Bericht; test:db grün; Abgleich ohne
Abweichung; Typen unverändert; Diff der beiden Funktionsrümpfe gegen die alten Fassungen
(`git show main:supabase/migrations/2026090405…` bzw. `…06…` gegen die neue Datei, per
`diff -u`) im Bericht in Hunks beschrieben — kein Hunk außer Sperre, Reihenfolge und
Kommentaren.

---

## Aufgabe 2: `artikel_speichern` unterscheidet Anlegen und Bearbeiten (N1)

**Befund N1** (`src/pages/verwaltung/Artikel.tsx:974`, `20260904040000_rpc_stammdaten.sql:87-94`):
`artikel_speichern` ist ein `insert … on conflict (id) do update`. Das ist richtig für das
Anlegen (dieselbe Client-Kennung zweimal → eine Zeile), aber beim Bearbeiten eines
Artikels, den ein anderes Gerät inzwischen gelöscht hat, nimmt derselbe Aufruf den
Einfüge-Pfad: der gelöschte Artikel entsteht still neu, mit frischer Bestandszeile 0 und
neuem Preisstand. Die Funktion kann Anlegen und Bearbeiten heute nicht unterscheiden.

**Ruling R58:** Ein zusätzlicher letzter Parameter `p_bearbeitung boolean default false`.
`false` ist der heutige Vertrag (idempotentes Anlegen), `true` verlangt, dass die Zeile
existiert — sonst SK071 „Diesen Artikel gibt es nicht mehr. Bitte die Liste neu laden."
Der Client setzt `true` im Bearbeitungsmodus. Kostet, wenn falsch: ein optionaler
Parameter.

**Warum `drop` statt `create or replace`:** `create or replace` mit einem zusätzlichen
Parameter legt eine ZWEITE Funktion an (Überladung). PostgREST löst RPC-Aufrufe über
benannte Parameter auf; mit Vorgabewerten passen dann beide Überladungen auf denselben
Aufruf, und PostgREST antwortet `300 Multiple Choices`. Die Migration muss deshalb
`drop function public.artikel_speichern(uuid, text, uuid, text, integer, integer, integer,
integer, boolean, integer)` ausführen, die Funktion neu anlegen und `revoke all … from
public, anon`, `grant execute … to authenticated` und `comment on function` für die neue
Signatur erneut setzen.

### Schritte

- [ ] **Schritt 1: RED in `supabase/tests/140_rpc_stammdaten.sql`.** Neuer Fall: Artikel
  anlegen (Verwalterin), über `artikel_loeschen` löschen, dann `artikel_speichern` mit
  derselben Kennung und `p_bearbeitung => true` → SK071, und danach existiert KEIN Artikel
  mit dieser Kennung, keine Bestandszeile, kein Preisstand. Zweiter Fall: derselbe Aufruf
  mit `p_bearbeitung => false` (oder ohne den Parameter) legt an — der heutige Vertrag
  bleibt. Vor der Migration ist der erste Fall rot (der Parameter existiert nicht, 42883);
  im Bericht zeigen. Metadatenzusicherungen in 140, die die Signatur nennen (prosecdef,
  search_path, `has_function_privilege`), auf die neue Signatur umstellen; eine
  Zusicherung, dass es GENAU EINE Funktion `public.artikel_speichern` gibt (`pg_proc`),
  damit die Überladungsfalle laut würde.
- [ ] **Schritt 2: Migration `20260904090000_rpc_artikel_speichern_bearbeitung.sql`.**
  `drop function` mit der vollen alten Signatur, `create function` mit dem neuen
  Parameter; Rumpf wie bisher, plus nach der SK070-Kennungsprüfung: `if p_bearbeitung then
  perform 1 from public.artikel a where a.id = p_artikel_id for update; if not found then
  raise … SK071; end if; end if;` — `for update`, damit eine gleichzeitige Löschung
  entweder vor uns fertig ist (SK071) oder auf uns wartet (Sperrreihenfolge aus Aufgabe
  1). Kommentar im Kopf um den Grund der zwei Modi und um die Überladungsfalle ergänzt.
  (Ruling R82 während der Umsetzung: `for no key update` — es muss nur die Zeile
  behalten, nicht Verkäufe sehen; siehe Migration 090.)
- [ ] **Schritt 3: GREEN.** `db:push`, `test:db` grün, `db:abbild`/`db:abgleich` ohne
  Abweichung. `npm run types`; `git diff src/lib/database.types.ts` zeigt NUR den neuen
  Parameter (im Bericht den Diff nennen); die Datei wird committet.
- [ ] **Schritt 4: Datenschicht `src/data/artikel.ts`.** `speichereArtikel` bekommt ein
  Feld `bearbeitung: boolean` in seinem Eingabetyp (Pflichtfeld, kein Default — jeder
  Aufrufer sagt, was er tut) und reicht es als `p_bearbeitung` weiter. RED zuerst in
  `artikel.test.ts`: die RPC-Nutzlast trägt `p_bearbeitung: true` bzw. `false`.
- [ ] **Schritt 5: Oberfläche `src/pages/verwaltung/Artikel.tsx`.** Übergibt
  `bearbeitung: modus === 'bearbeiten'` (den tatsächlichen Namen des Modus aus der Datei
  nehmen). RED zuerst in `Artikel.dom.test.tsx`: Speichern im Bearbeitungsmodus sendet
  `bearbeitung: true`, im Anlegemodus `false`. Der SK071-Satz erscheint im bestehenden
  Speicherfehler-Kasten ohne Nachlade-Knopf (R52 — die Seite kennt den Code nicht, der
  Satz sagt, was zu tun ist).
- [ ] **Schritt 6: Spezifikation auf 0.8** — Kopfzeile, Änderungsnotiz („artikel_speichern
  unterscheidet Anlegen und Bearbeiten; artikel_loeschen und bestand_korrigieren erwerben
  ihre Sperren in der Reihenfolge Artikel, Bestandszeile; der Idempotenz-Anker steht vor
  jeder Datenprüfung" — die Aufgabe-1-Punkte mit aufnehmen), Funktionsliste in §6,
  Fehlercodetabelle 7.2: SK071 „Ein genannter Artikel ist unbekannt — auch ein bearbeiteter
  Artikel, den ein anderes Gerät inzwischen gelöscht hat". Entwurf: Signaturblock ab
  Zeile 59 um den Parameter, ein Absatz zu den zwei Modi, und die Aussage `design.md:90`
  („null heißt Preis nicht anfassen") bleibt.
- [ ] **Schritt 7: Commits** `fix(db): …`, `feat(data): …`/`fix(ui): …`, `docs(spec): …`.
  `npm run typecheck && npm run lint && npm test` grün vor dem letzten Commit.

**Abnahme:** RED-Zeilen für Schritt 1, 4, 5 im Bericht; genau eine Funktion
`artikel_speichern` in `pg_proc`; Typen-Diff nur der Parameter; Spezifikation 0.8.

---

## Aufgabe 3: `db-abgleich` kennt Tabelle und DROP (N7, N8)

**Befund N7** (`scripts/db-abgleich.mjs:72`): Die Muster lesen den Tabellennamen aus der
Abbildzeile und verwerfen ihn; geprüft wird nur, ob `create policy <name>` (Index,
Trigger, Bedingung ebenso) irgendwo in den aneinandergehängten Migrationen vorkommt. Ein
von Hand angelegtes Objekt, das einen bestehenden Namen auf einer ANDEREN Tabelle borgt
(`policy public.kassenabschluss.artikel_lesen …`, `index artikel_bezeichnung_groesse_eindeutig
ON public.kassenabschluss`), besteht den Abgleich mit Rückgabewert 0 — genau die
Dashboard-Hintertür, für die das Skript existiert.

**Befund N8** (`scripts/db-abgleich.mjs:141`): Das Skript kennt kein späteres `drop`. Die
Bedingung `bestand_bewegung_handbuchung_begruendet`, in `20260904020000:94` ausdrücklich
entfernt, passt weiterhin auf `constraint\s+<name>` über ihre ursprüngliche Anlagezeile,
sodass eine Wiederherstellung von Hand als „keine Abweichung" gilt. `src/data/bestand.ts:250-257`
hält fest, warum sie nie zurückkommen darf.

### Schritte

- [ ] **Schritt 1: Testgerüst mit `node:test`, NICHT Vitest.** `scripts/db-abgleich.test.mjs`
  und ein npm-Skript `test:tools` (`node --test scripts/`), eine Zeile in `package.json`.
  Vitest liest nur `src/**`; `vitest.config.ts` und `src/` werden in dieser Aufgabe nicht
  angefasst — ein anderer Umsetzer arbeitet parallel im selben Baum. Damit das Skript
  testbar ist, darf `db-abgleich.mjs` seine Prüflogik in exportierte Funktionen
  herausziehen (Migrationsverzeichnis und Abbildtext als Parameter), während der
  Kommandozeilenaufruf unverändert bleibt.
- [ ] **Schritt 2: RED.** Drei Proben als Tests gegen das ECHTE Migrationsverzeichnis:
  (a) Abbildzeile `policy public.kassenabschluss.artikel_lesen …` (geborgter Name, falsche
  Tabelle) → muss als Abweichung gemeldet werden; (b) Abbildzeile mit der gelöschten
  Bedingung `bestand_bewegung_handbuchung_begruendet` auf `public.bestand_bewegung` →
  Abweichung; (c) Kontrolle: das aktuelle dev-Abbild (per `npm run db:abbild` gezogen,
  Token aus `ae_localdocs`) → „Keine Abweichung". Heute sind (a) und (b) grün, obwohl sie
  rot sein müssen — das ist das RED; im Bericht zeigen. Die genaue Form der Abbildzeilen
  steht in `supabase/abbild.sql` und im dev-Abbild.
- [ ] **Schritt 3: GREEN.** Für `policy`, `index`, `trigger` trägt das erzeugende
  Statement `on <schema>.<tabelle>` — das Muster bekommt diese Bindung. Für Bedingungen
  entscheidet der `create table <schema>.<tabelle> (…)`-Block bzw. `alter table
  <schema>.<tabelle> add constraint <name>`. Ein späteres `drop constraint|policy|index|
  trigger <name>` (mit derselben Tabellenbindung, wo das Statement sie trägt) nimmt das
  Objekt wieder aus der Menge der erzeugten — sofern nicht eine spätere Migration es erneut
  anlegt (Reihenfolge nach Dateiname). Trigger aus dynamischem DDL (Liste im Kopf des
  Skripts) müssen weiter erkannt werden; die Kontrollprobe (c) beweist es.
- [ ] **Schritt 4: Runbook.** Im Absatz zu `db:abgleich` („vergleicht Namen, nicht
  Definitionen") ein Satz: Namen sind an ihre Tabelle gebunden, und ein per Migration
  entferntes Objekt gilt nicht mehr als erzeugt.
- [ ] **Schritt 5: Commit** `fix(tools): …`. `npm run lint` darf für die neuen Zeilen
  keine neuen Warnungen außer den bekannten `no-console` bringen (Zahl im Bericht).

**Abnahme:** `npm run test:tools` grün mit den drei Proben; `npm run db:abgleich` gegen
das aktuelle dev-Abbild weiterhin „Keine Abweichung"; RED-Nachweis im Bericht.

---

## Aufgabe 4: `useAsync` behält die Daten beim Nachladen — der Fokus bleibt (N9)

**Befund N9** (`src/pages/verwaltung/Artikel.tsx:614`, `src/lib/useAsync.ts:42-44/84`):
Nach jedem erfolgreichen Speichern oder Löschen ruft die Seite `neuLaden()`. `useAsync`
setzt dabei die Phase auf `'laedt'` und die Daten auf null; die Seite zeigt `<Warten/>`,
die Tabelle mit den Bearbeiten-/Löschen-Knöpfen wird abgebaut, „Neu" wird über
`kannAnlegen` gesperrt. Der Fokus, den der Dialog-Cleanup gerade auf den Auslöser
zurückgegeben hat (R14), fällt auf `<body>`; nach dem Nachladen fokussiert nichts neu.
Tastaturnutzer stehen nach jeder Änderung wieder am Seitenanfang — auf allen vier
Seiten und in der Zählmaske. Kein DOM-Test prüft `document.activeElement` nach einem
Speichern. Bahn 2 K8 der Endabnahme hatte denselben Mechanismus benannt.

**Ruling R61:** `neuLaden()` behält Phase `'bereit'` und die alten Daten, bis die neuen
da sind, und meldet das Nachladen über ein zusätzliches Feld (z. B. `laedtNach: boolean`)
im Zustand. Der ERSTE Ladevorgang bleibt `'laedt'`. Scheitert ein Nachladen, geht die
Seite wie heute in `'fehler'` — ein Fehlerkasten über einer veralteten Liste wäre für
Verwalterseiten irreführender als der Fehlerkasten allein. Der Wettlaufschutz über den
Zähler bleibt. Kostet, wenn falsch: Tests, die `<Warten/>` beim Nachladen erwarten,
und ein Feld im Zustand.

### Schritte

- [ ] **Schritt 1: RED in `src/lib/useAsync.dom.test.ts`.** Fälle: nach `neuLaden()`
  bleibt `phase === 'bereit'` mit den alten Daten und `laedtNach === true`; nach Ankunft
  `laedtNach === false` und neue Daten; ein Fehler beim Nachladen → `'fehler'`; der
  erste Ladevorgang unverändert `'laedt'`; der bestehende Wettlauf-Fall bleibt grün.
- [ ] **Schritt 2: RED in den DOM-Tests der Seiten.** Je Seite (Artikel, Kategorien,
  Lieferanten, Zaehlung) ein Fall, der `document.activeElement` NACH einem erfolgreichen
  Speichern bzw. Buchen misst: der Auslöser („… bearbeiten"-Knopf bzw. „Zählung buchen")
  hält den Fokus, auch nachdem die nachgeladenen Daten angekommen sind. Für Artikel
  zusätzlich der Weg „Neu" → „Speichern": der Fokus liegt danach auf „Neu", und „Neu" ist
  während des Nachladens nicht gesperrt. Falls ein bestehender Test `<Warten/>` beim
  Nachladen erwartet (auch `Bestand.dom.test.tsx`), wird er auf das neue Verhalten
  umgestellt — im Bericht jeden solchen Fall nennen.
- [ ] **Schritt 3: GREEN in `useAsync.ts`** und den minimal nötigen Anpassungen der
  Seiten (etwa `kannAnlegen`, das sich heute an `'laedt'` orientiert). Kein weiteres
  Verhalten anfassen — N4/N6/N10 sind Aufgabe 5.
- [ ] **Schritt 4: Mutationen messen:** `laedtNach` nie setzen → welcher Test rot; Phase
  beim Nachladen doch auf `'laedt'` → die Fokus-Tests rot. Im Bericht.
- [ ] **Schritt 5: Commit** `fix(ui): …`; `typecheck`, `lint`, `test` grün.

**Abnahme:** Fokus-Zusicherungen in vier Seitentests plus Artikel „Neu"; useAsync-Fälle;
Mutationen mit roten Zahlen.

---

## Aufgabe 5: Sperren während laufender Arbeit, strenger Ganzzahl-Leser, Nachladen in der Zählmaske (N4, N6, N10)

**Befund N4** (`Artikel.tsx:803`, `Kategorien.tsx:136/192/231/235`, `Lieferanten.tsx:130/227/231`):
Während ein Speichern läuft, ist „Bearbeiten" (Artikel: nur `aria-busy={oeffnet}`, der
Guard prüft nur `oeffnet`) und in Kategorien/Lieferanten auch „Neu" und „Löschen" nicht
gesperrt. Erzwingt der Browser das Schließen gegen das Veto (zweites Escape ohne
User-Activation — die Close-Watcher-Regel, die `Dialog.tsx:28-30` selbst dokumentiert),
kann B geöffnet werden, und das späte Ergebnis von A landet in Bs Formular: bei Erfolg
verwirft `formularZuruecksetzen()` Bs Eingaben, bei Fehler steht As Fehlersatz über Bs
Formular. In `:594-622` gibt es keinen Vergleich der Entwurfskennung.

**Ruling R63:** Während `beschaeftigt` (Speichern oder Löschen läuft) tragen „Neu",
„Bearbeiten" und „Löschen" `aria-busy` und ignorieren Klicks per Wache — das Muster von
R46, das den Fokus auf dem geklickten Knopf hält (kein `disabled`). Zusätzlich vergleichen
die Ergebnis-Handler die beim Absenden festgehaltene Entwurfskennung mit der aktuellen;
weicht sie ab, wird das Ergebnis verworfen und nur `beschaeftigt` zurückgesetzt — das
Sicherheitsnetz für den Weg, den die Wache nicht abdeckt. Gilt für alle drei Masken.
Kostet, wenn falsch: ein Attribut und ein Vergleich je Maske.

**Befund N6** (`Artikel.tsx:106`, `Kategorien.tsx:86/97`, `Zaehlung.tsx:130`): `ganzzahl()`
und das inline `parseInt` lesen `type="number"`-Felder mit `Number.parseInt`; „1e2" — vom
Browser als gültige Ganzzahl akzeptiert — wird ohne Fehler als 1 gespeichert. Drei
Ganzzahl-Leser mit drei Verhalten für „1e2", „2.5", „-1" und `''`.

**Ruling R62:** EIN Leser in `src/lib/ganzzahl.ts` (`leseGanzzahl(text): number | null`,
streng `^-?\d+$`, sonst null; `''` → null). Die Aufrufer behalten ihre Grenzen und ihre
Leer-Regeln: R31 (leeres Feld → Gebindegröße 1, Bestände 0) bleibt, R39/R42 (Zählmaske:
angefasstes Feld muss `^\d+$` sein) bleibt — die Zählmaske nutzt den Leser und prüft
zusätzlich `>= 0`. Ein NICHT leerer, unlesbarer Wert („1e2", „2.5") blockiert das
Speichern mit einem Inline-Satz nach dem Muster des Geldfelds (R33: `role="alert"`,
`aria-describedby`, `aria-invalid`, „Speichern" gesperrt) — kein stilles Runden. Ob ein
Feld ein Minus zulässt, entscheiden die Datenbankbedingungen (`010_stammdaten`-Migration:
`gebinde_groesse >= 1`, Bestände `>= 0`, `sortierung` prüfen); der Leser selbst bleibt
vorzeichenneutral. Kostet, wenn falsch: ein Satz an drei Feldern.

**Befund N10** (`Zaehlung.tsx:389`): Der Fehlerkasten des Buchens hat keine `aktionen`,
und `'bereit'` bietet kein Nachladen; der SK071-Satz verlangt „Liste neu laden", die
Seite kann es nicht. Bis F5 ist die Maske unbuchbar. Getippte Eingaben überstünden ein
Nachladen (`eingaben` nach `artikelId`, `:233-238`).

**Ruling R64:** Der Buchen-Fehlerkasten bekommt die Aktion „Liste neu laden" →
`neuLaden()`, Eingaben und Kommentar bleiben stehen. Das entspricht dem Kriterium aus
R29 (die Ursache ist der Datensatz). Der Dialog-Fall aus R52 bleibt unberührt. Kostet:
ein Knopf.

### Schritte

- [ ] **Schritt 1 (N6): RED in `src/lib/ganzzahl.test.ts`** — Tabelle: `'42'`→42,
  `'0'`→0, `'-3'`→-3, `'1e2'`→null, `'2.5'`→null, `' 7'`→null, `''`→null, `'007'`→7.
  Dann GREEN. Dann RED in `Artikel.dom.test.tsx` und `Kategorien.dom.test.tsx`: „1e2" im
  Mindestbestand bzw. in der Sortierung → nicht gespeichert, Inline-Satz sichtbar,
  `aria-invalid`, „Speichern" gesperrt; in `Zaehlung.dom.test.tsx` bleibt R39/R42 grün
  (Mutation: Leser auf `parseInt` zurück → welche Fälle rot).
- [ ] **Schritt 2 (N4): RED je Maske:** während eines laufenden Speicherns von A (Promise
  offen halten) trägt „… bearbeiten" von B `aria-busy`, ein Klick öffnet nichts; löst das
  Promise danach mit Erfolg auf, ist Bs Formular — falls es über einen anderen Weg
  geöffnet wurde (im Test: den Guard umgehen ist nicht nötig, der Vergleich lässt sich
  über zwei Entwürfe mit direktem Zustandswechsel prüfen; sonst den Fall als Wache-Test
  plus Unit-Test des Vergleichs anlegen) — unangetastet. Dann GREEN.
- [ ] **Schritt 3 (N10): RED in `Zaehlung.dom.test.tsx`:** Buchen scheitert → Kasten mit
  Knopf „Liste neu laden"; Klick lädt neu (Ladefunktion erneut aufgerufen), die getippten
  Mengen und der Kommentar stehen danach noch. Dann GREEN.
- [ ] **Schritt 4: Commits** je Befund `fix(ui): …`; `typecheck`, `lint`, `test` grün;
  Mutationen im Bericht.

**Abnahme:** Leser-Tabelle; drei Masken mit Wache und Vergleich; Zählmaske mit Nachladen;
keine Änderung an `useAsync` (Aufgabe 4) und keine an der Datenschicht.

---

## Aufgabe 6: Abnahme der Nachlese

- [ ] `npm run typecheck && npm run lint && npm test`; `npm run test:db` (dev); `npm run
  db:abbild` + `db:abgleich` → „Keine Abweichung"; `npm run test:tools`.
- [ ] Endreview des ganzen Zweigs (ein Prüfer, stärkstes Modell), eine Fixwelle, eine
  Nachprüfung.
- [ ] Ledger der Etappe 4 (`.superpowers/sdd/2026-09-03-etappe-4-stammdaten/progress.md`,
  Abschnitt „Nachlese") auf „behoben in <Commit>" je Befund nachziehen; `.remember/remember.md`
  und `ae_localdocs/promt-etappe-5-start.md` auf den neuen Stand.
- [ ] **HALT — Freigabe des Nutzers** für alles Weitere in einem Zug: Push des Zweigs,
  Workflow „Datenbanktests" auslösen, Migrationen nach prod (jetzt drei, Vorprüfung:
  `migration list --linked` zeigt 21 = 21 vorher, Dry-Run genau drei), PR nach dem
  Muster von PR #3, Rauchtest gegen die Vorschau, Fast-Forward-Merge, Live-Site.
