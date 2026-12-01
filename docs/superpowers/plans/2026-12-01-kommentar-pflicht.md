# Kommentarpflicht bei allen Bargeldbuchungen (Spez 3.51) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jede Bargeldbuchung braucht einen Kommentar mit mindestens drei Zeichen: Einlage, Trinkgeld, jede Entnahme gleich welchen Zwecks und die Tresorübergabe. Die Regel gilt in Datenbank, RPC und Oberfläche.

**Architecture:** Eine Migration legt eine neue Tabellenbedingung `bargeld_bewegung_kommentar_pflicht` an, `not valid`, weil die alten Zeilen unveränderlich sind. Dieselbe Migration fasst `public.bargeld_buchen` mit gleicher Signatur neu, und der Guard SK088 gilt dann für jede Art. Die Oberfläche spiegelt die Pflicht als Sperrgrund. Der Tresor-Dialog bekommt dafür zum ersten Mal eine Wache.

**Tech Stack:** Postgres 17 (Supabase), pgTAP über `npm run test:db` gegen dev, React 19, Vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-01-bargeld-notiz-design.md`, Abschnitt „Teil 2 (3.51)“, mit den Entscheidungen „Kommentar (Pflicht)“ auch im Tresor.

## Global Constraints

- Die Bedingung ist **NOT VALID** und wird nie per `validate constraint` bestätigt. `bargeld_bewegung_entnahme_begruendet` bleibt unverändert und validiert.
- `bargeld_buchen` bleibt `security definer` mit `set search_path = ''`. `revoke all … from public, anon` und `grant execute … to authenticated` werden mit der unveränderten Signatur `(uuid, public.bargeld_typ, integer, text, boolean, timestamptz, public.entnahme_zweck)` wiederholt. Der Funktionskommentar wird ausdrücklich neu gesetzt.
- Der Guard steht an der Stelle des bisherigen SK088-Blocks (`20261124140100_bargeld_buchen_anker.sql:147-157`). Davor bleiben SK127 und SK126, danach Sperre und SK057.
- SK088 bekommt den neuen Satz, wörtlich: `Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.` Es gibt keinen neuen Code.
- In Bildschirmsätzen und `raise`-Sätzen stehen die Wörter „Einlage“ und „Entnahme“ nicht (`scripts/text-woerter.mjs`), und es gibt keine Gedankenstriche. SQL-Bezeichner und Kommentare sind umlautfrei.
- Migrationsdatei: `supabase/migrations/20261201120000_bargeld_kommentar_pflicht.sql`. Der Name ist vorher gegen vorhandene Dateien zu prüfen. Die Version muss größer sein als die jüngste auf main.
- dev ist Kladde, solange der Branch nicht auf main liegt (Runbook „Eine Migration in dev korrigieren“). **Nie** gegen prod pushen oder testen. Das macht der Orchestrator.
- `npm run db:push` zielt auf dev. Vorher `cat supabase/.temp/project-ref` muss `swgzdjwxedstqaednphx` zeigen, sonst Abbruch.
- Commits: Conventional Commits auf Englisch, `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Altgerät nach dem Push:** Ein Gerät mit altem Stand bucht Einlage ohne Kommentar. Erwartet: SK088 mit dem neuen Satz, keine Zeile. Mit schon gebuchter Kennung kommt dagegen „bereits gebucht“, weil der Anker vor der Prüfung steht. pgTAP in Task 1.
2. **Nur Leerzeichen oder zwei Zeichen** („  a “, „ok“). Erwartet: abgewiesen in RPC, Tabelle und UI. pgTAP und Vitest.
3. **Altbestand lesbar:** Zeilen ohne Kommentar, die per drop und re-add der Bedingung angelegt werden, erscheinen weiter in `bargeld_periode` und `abschluss_bargeld`. pgTAP in Task 1.
4. **Tresor-Dialog, Enter im Betrag mit leerem Kommentar:** Der Fokus springt in den Kommentar (Teil 1). Absenden ohne Kommentar bucht nicht, und der Sperrgrund steht als `role="status"` da. Vitest in Task 2.
5. **Reihenfolge der Fehler:** Ohne Zweck und ohne Kommentar kommt zuerst „Bitte einen Zweck wählen.“, in UI (Sperrgrund) und RPC (SK126 vor SK088). Ein Tresor in der Zukunft ohne Kommentar meldet SK088 vor SK057. pgTAP und Vitest.

---

### Task 1: Migration und pgTAP

**Files:**
- Create: `supabase/migrations/20261201120000_bargeld_kommentar_pflicht.sql`
- Modify (pgTAP): `supabase/tests/050_kasse.sql`, `080_unveraenderlichkeit.sql`, `180_rpc_bargeld.sql`, `190_rpc_kassenabschluss.sql`, `191_kassenabschluss_soll.sql`, `192_rpc_kassenabschluss_buchen.sql`, `193_rpc_bargeld_periode.sql`, `197_rpc_abschluss_bargeld.sql`, `232_rpc_monatsabschluss_buchen.sql`, `280_zweck_bei_entnahmen.sql`, `290_wochenuebersicht.sql`, sowie jede weitere Datei, die `npm run test:db` rot zeigt

**Interfaces:**
- Produces: Bedingung `bargeld_bewegung_kommentar_pflicht` (not valid), `bargeld_buchen` mit SK088 für jede Art, Satz siehe Global Constraints.

- [ ] **Step 1: Ausgangsmessung.** `cat supabase/.temp/project-ref` zeigt `swgzdjwxedstqaednphx`. Dann `npm run test:db` und die Zahl der grünen Tests notieren. Ist sie nicht vollständig grün, die roten Dateien festhalten (Memory: Rollenanhebung macht pgTAP rot) und nicht weiterarbeiten, sondern melden.

- [ ] **Step 2: Failing pgTAP schreiben**, neue Fälle in `180_rpc_bargeld.sql`, alternativ in einer neuen Datei `300_kommentar_pflicht.sql`, falls 180 unübersichtlich wird; die Nummer vorher auf Freiheit prüfen:
  - Einlage, Trinkgeld, Entnahme mit Feier und Tresor jeweils ohne Kommentar → `throws_ok(…, 'SK088', 'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.')`.
  - Kommentar `'  a '` und `'ok'` → SK088. Kommentar `'abc'` → lebt.
  - Ohne Zweck und ohne Kommentar → SK126 (Reihenfolge).
  - Tresor mit Zeitpunkt in der Zukunft und ohne Kommentar → SK088. Mit Kommentar → weiter SK057.
  - Eine schon gebuchte Kennung, wiederholt ohne Kommentar → `bereits_gebucht = true`.
  - Direkter `insert` ohne Kommentar als Tabelleneigentümer → 23514 mit der Bedingung `bargeld_bewegung_kommentar_pflicht`.
  - `select convalidated from pg_constraint where conname = 'bargeld_bewegung_kommentar_pflicht'` ist `false`.

- [ ] **Step 3: Migration schreiben.**
  - Kopfkommentar: Anlass, Entscheidung des Projektinhabers vom 01.12.2026 (nimmt E4/3.3 zurück), warum `not valid`, warum `entnahme_begruendet` stehen bleibt.
  - `alter table … add constraint bargeld_bewegung_kommentar_pflicht check (kommentar is not null and length(btrim(kommentar)) >= 3) not valid;` als eigene Anweisung (`db-abgleich.mjs`).
  - `create or replace function public.bargeld_buchen(...)` mit dem Rumpf aus `20261124140100_bargeld_buchen_anker.sql`. Nur der SK088-Block wird ersetzt: Er gilt ohne Bedingung an den Zweck, und sein Kommentar sagt das. Ihn begleitet `pg_catalog.length`/`pg_catalog.btrim` wie im Haus.
  - Neuer `comment on function` (letzter Satzteil: „ein Kommentar von mindestens drei Zeichen ist bei jedem Geldeintrag Pflicht (SK088, seit 3.51)“), `revoke` und `grant` wie in `20261124140100:227-230`.
  - Optional `comment on constraint`.

- [ ] **Step 4: In dev einspielen.** Erst `cat supabase/.temp/project-ref` prüfen (dev), dann `npm run db:push`. Erwartet: genau diese eine Version.

- [ ] **Step 5: Bestehende Tests nachziehen.** `npm run test:db` ausführen. Jede rote Stelle einordnen:
  - **Gegenteil zugesichert** (bekannt: `050:347,396`, `180:168,176,253,438,448,459,468,510`, `192:924`, `280:381,390,501,551,596,609,633,843,862,877`, `193:178`, `197:182`). Umschreiben auf das neue Verhalten. Die Fälle für den Altbestand (`193`, `197`, `280` „altes Gerät“) bleiben als Zusicherung erhalten: Ihre Zeilen werden per `alter table … drop constraint bargeld_bewegung_kommentar_pflicht` und anschließendem re-add `not valid` in der Testtransaktion angelegt (Muster `280:166-181`, `290:496-509`). Sie messen weiter, dass alte Zeilen gelesen werden.
  - **Fixture ohne Kommentar** (bekannt: `080:164`, `190:284`, `191:202,204,229,232`, `193:110,122`, `197:109,114,118`, `232:294,297,303`, `290:472…493,874`, `280:677`). Einen Kommentar von mindestens drei Zeichen ergänzen.
  - **Falsch-grün:** `050:374,403,417` prüfen nur 23514. Sie bekommen einen Kommentar, damit sie an ihrer eigenen Bedingung scheitern. Wo pgTAP es erlaubt, wird zusätzlich der Name der Bedingung geprüft.
  - Kopfkommentare, die die alte Regel beschreiben (`180:31`, `191:50-53`), werden angepasst.

- [ ] **Step 6: Volle Suite grün.** `npm run test:db`. Erwartet: alles grün, die Zahl ist die aus Step 1 plus die neuen Fälle. Zusätzlich `npm run test:tools` und `npm run db:abgleich`. Bei `db:abgleich` gilt: Wenn es dev gegen die Dateien prüft, muss es grün sein.

- [ ] **Step 7: Commit**
  ```bash
  git add supabase/migrations/20261201120000_bargeld_kommentar_pflicht.sql supabase/tests
  git commit -m "feat(bargeld): require a comment on every cash entry in the database, spec 3.51"
  ```

---

### Task 2: Oberfläche

**Files:**
- Modify: `src/pages/Abschluss.tsx`
  - `SONSTIGES_OHNE_GRUND`, `bargeldSperrgrund`: um 113-129
  - `kommentarPflicht`: um 766
  - Kommentarfeld des Bargeld-Dialogs: um 1897-1915
  - Tresor-Entwurf: Feld `bemerkung`
  - `tresorBuchen`
  - Tresor-Dialog: Feld „Bemerkung (freiwillig)“, Knopf „In den Tresor geben“
- Modify: `src/data/bargeld.ts` (Kommentare um 36-41 und 153), `src/abschluss/Bargeldliste.tsx` (Kommentar um 23-25)
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: SK088-Satz aus Task 1 (der Client spiegelt ihn wörtlich)
- Produces: `const KOMMENTAR_FEHLT = 'Bitte kurz angeben, worum es geht, mit mindestens drei Zeichen.'`, ersetzt `SONSTIGES_OHNE_GRUND`. `function tresorSperrgrund(kommentar: string): string | null`.

- [ ] **Step 1: Failing Tests schreiben**
  - Je Art (Geld eingelegt, Trinkgeld, Geld entnommen mit Feier): Die Beschriftung heißt „Kommentar (Pflicht)“, und das Feld trägt `aria-required="true"`. Ohne Kommentar ist „Buchen“ `aria-disabled="true"`, daneben steht der Satz `KOMMENTAR_FEHLT` als `role="status"`. `fireEvent.submit` ruft `bucheBargeld` nicht auf. Mit „abc“ wird gebucht, mit `kommentar: 'abc'`.
  - „Geld entnommen“ ohne Zweck und ohne Kommentar: Der Sperrgrund lautet „Bitte einen Zweck wählen.“.
  - Kommentar „ ok “ wird nicht gebucht.
  - Tresor: Die Beschriftung heißt „Kommentar (Pflicht)“ statt „Bemerkung (freiwillig)“. Ohne Kommentar ist „In den Tresor geben“ `aria-disabled="true"`, dazu der Satz als `role="status"`, und `fireEvent.submit` ruft `bucheBargeld` nicht auf. Mit „abends“ wird gebucht, mit `kommentar: 'abends'`.
  - Die bisherigen Tests, die das Gegenteil zusichern (Buchen ohne Kommentar, „(freiwillig)“, „Kommentarpflicht hat eine Ausnahme“ um Zeile 790 der Testdatei), werden umgeschrieben. Wo ein Test nur buchen will, bekommt er einen Kommentar.

- [ ] **Step 2: Tests ausführen und Scheitern sehen.** `npx vitest run src/pages/Abschluss.dom.test.tsx`, erwartet FAIL in den neuen Fällen.

- [ ] **Step 3: Umsetzen**
  - `bargeldSperrgrund`: Bei `entnahme` ohne Zweck kommt `ZWECK_FEHLT`. Danach gilt für jede Art: `kommentar.trim().length < 3` ergibt `KOMMENTAR_FEHLT`.
  - `kommentarPflicht` entfällt bzw. ist immer true. Die Beschriftung heißt fest „Kommentar (Pflicht)“, `aria-required` ist true, und `aria-describedby` zeigt auf den Sperrgrund, solange er dasteht.
  - Tresor:
    - Das Feld wird im Entwurf von `bemerkung` in `kommentar` umbenannt.
    - `tresorSperrgrund` liefert denselben Satz.
    - Am Submit-Knopf stehen `aria-disabled` und `role="status"`, nach dem Muster des Bargeld-Dialogs (R84: `aria-disabled`, nicht `disabled`).
    - Die zweite Wache steht in `tresorBuchen`, vor dem Betrag (Muster `bargeldBuchen`).
  - Codekommentare, die „nur bei Sonstiges“ oder „Bemerkung freiwillig“ sagen, werden neu gefasst, umlautfrei.

- [ ] **Step 4: Tests ausführen und Bestehen sehen.** `npx vitest run src/pages/Abschluss.dom.test.tsx src/data src/abschluss`, dann `npm run typecheck && npm run lint`. Erwartet PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src
  git commit -m "feat(abschluss): require a comment for every cash entry and the tresor, spec 3.51"
  ```

---

### Task 3: Spezifikation, Hilfe, Verfahrensdokumentation

**Files:**
- Modify: `spezifikation_scheunenkasse.md`
  - Zeile 3 → `Version 3.51 (verbindliche Anforderungsquelle)`
  - neue Zeile `Änderung 3.51:` über 3.50
  - F-17 (um 186), F-57 (um 273-279, „Bemerkung ist freiwillig“)
  - Ergänzung 3.3 zu `bargeld_buchen` in Abschnitt 6 (um 341)
  - Datentabelle `bargeld_bewegung` (um 374), Bedingungen in Abschnitt 7 (um 428)
  - SK088 in der Tabelle 7.2 (um 493)
  - Begriffe „Bargeldvorgang“ und „Zwischenübergabe“ (um 124-126)
  - Änderung 3.3 bleibt als Geschichte unverändert
- Modify: `src/hilfe/inhalt.tsx`
  - Glossar um 141-161 („Bei „Sonstiges“ ist der Kommentar Pflicht, bei den anderen dreien freiwillig“)
  - Schritte um 720-731
  - um 760-767
- Modify: `src/hilfe/inhalt.test.tsx` (um 297, 302, 315)
- Modify: `docs/verfahrensdokumentation.md` (um 244-262, dazu eine Versionszeile)

- [ ] **Step 1: Änderung 3.51 schreiben**, im Stil von 3.49 und 3.50.
  - Anlass: Testernotiz „Kommentar Pflicht machen“ (zweimal), vom Projektinhaber am 01.12.2026 beauftragt, „Alle Buchungen und auch wenn Geld in den Tresor geht“. Das nimmt die Freiwilligkeit aus 3.3 (E4) zurück.
  - Die neue Bedingung `not valid`, warum, dass `entnahme_begruendet` bleibt, der neue SK088-Satz, die Beschriftung im Tresor „Kommentar (Pflicht)“.
  - Folge für alte Geräte zwischen Migration und Deploy.
  - Migration `20261201120000_bargeld_kommentar_pflicht.sql`, keine Änderung an Rechten, kein Redeploy von `kassenzettel-lesen` oder `mail-versand`.

- [ ] **Step 2: Hilfe, Hilfetest und Verfahrensdokumentation nachziehen.** Jeder zitierte Bildschirmtext muss wörtlich zu Task 2 passen: „Kommentar (Pflicht)“, „In den Tresor geben“, „Übergeben am“ aus 3.50.

- [ ] **Step 3: Alle Prüfungen.** `npm run typecheck && npm run lint && npm test && npm run text:woerter && npm run text:umlaute && npm run test:tools && npm run links:sichtbar`, erwartet grün.

- [ ] **Step 4: Commit**
  ```bash
  git add spezifikation_scheunenkasse.md src/hilfe docs/verfahrensdokumentation.md
  git commit -m "docs(spec): 3.51 a comment is required on every cash entry"
  ```
