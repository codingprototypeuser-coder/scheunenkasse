# Einfache Wörter am Bildschirm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jede Beschriftung, Meldung, Hilfe, Druck- und CSV-Spalte und jeder Postgres-Satz spricht die gewählten einfachen Wörter; dazu „Stück“, größere Geldknöpfe, Erklärungen an zehn Feldern und ein Wechselgeld-Hinweis.

**Architecture:** Direkte Ersetzung an Ort und Stelle (keine Bezeichner, Routen oder Tabellen umbenennen). Zwei Wächter machen die Vollständigkeit messbar: `npm run text:woerter` liest Zeichenketten und JSX-Text über den TypeScript-Parser, eine pgTAP-Datei liest die Zeichenkettenliterale der aktuellen Funktionsrümpfe. Postgres-Sätze ändern sich per `create or replace` aus der jüngsten Migrationsfassung.

**Tech Stack:** React 19, TypeScript 6, Vite, Tailwind 4, Vitest (jsdom für `*.dom.test.*`), node:test für `scripts/*.test.mjs`, Supabase Postgres mit pgTAP über `npm run test:db` (dev).

**Spec:** `docs/superpowers/specs/2026-11-23-einfache-woerter-design.md` (freigegeben 23.11.2026). Die Worttabellen dort sind verbindlich; dieser Plan wiederholt sie nicht.

## Global Constraints

- Bezeichner, Dateinamen, Routen, Tabellen, Spalten, Fehlercodes bleiben unverändert (Spec, Nicht-Ziele).
- Bildschirmtexte: richtige Umlaute, typografische Anführungszeichen „…“, **keine Gedankenstriche** (– oder —) in neuen Sätzen.
- Codekommentare umlautfrei, Zitate von Bildschirmsätzen ausgenommen (`npm run text:umlaute` bleibt grün).
- Geld nur über `<Betrag cent={} />` bzw. `src/lib/money.ts`; kein `€`, kein `/ 100` außerhalb.
- Jede geänderte Funktion: `security definer`, `set search_path = ''`, Guard unverändert, danach `revoke all on function … from public, anon;` und `grant execute … to authenticated;` wie in ihrer jüngsten Fassung.
- Migrationen gehen nur nach **dev** (`npx --yes supabase@latest db push --linked --yes`, vorher `--dry-run`, Ziel muss `scheunenkasse-dev` lauten). prod nur in Task 13 und nur auf ausdrückliches Wort des Projektinhabers.
- Tests suchen nach dem **neuen** Wort (Anti-Ziel: grün, weil das alte fehlt).
- Commit je Task, Conventional Commits, Englisch, Abschlusszeile `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nie `"Scheunen Kasse.pdf"` stagen.

## Review Focus

1. **Lange neue Wörter im schmalen Bild (390 px):** „Flaschen je Kasten oder Karton“, „Geld ein- oder austragen“, „Bleibt als Wechselgeld in der Kasse“ dürfen weder abgeschnitten werden noch die Seite seitlich scrollen lassen. Abnahme per Messung in Task 12.
2. **Unterschied von genau 1 Cent, 0 und negativ:** Die Satzform muss „Es fehlen 0,01 €“, „Stimmt genau“, „Es sind 0,01 € zu viel“ ergeben, nie „Es fehlen -0,01 €“. Test in Task 4.
3. **Fehler und Erklärung am selben Feld:** Ist ein Feld unlesbar, muss der Screenreader beides hören. `aria-describedby` nennt dann beide Kennungen, Fehler zuerst. Test in Task 2.
4. **Wechselgeld-Hinweis an den Rändern:** gleich groß, eines der Felder leer oder unlesbar → kein Hinweis; nur echt größer → Hinweis. Test in Task 4.
5. **Hilfesuche nach dem alten Wort:** Wer „Mindestbestand“ oder „Storno“ sucht, findet die Karte mit dem neuen Wort (über „Früher: …“). Test in Task 11.

---

### Task 1: Wächter `text:woerter`

**Files:**
- Create: `scripts/text-woerter.mjs`
- Create: `scripts/text-woerter.test.mjs`
- Create: `scripts/fixtures/woerter/alt.tsx`, `scripts/fixtures/woerter/neu.tsx`
- Modify: `package.json` (Skript `"text:woerter": "node scripts/text-woerter.mjs"`; **noch nicht** in `.github/workflows/ci.yml`, das macht Task 12)

**Interfaces:**
- Produces: `export const VERBOTEN: ReadonlyArray<{ wort: string; muster: RegExp }>`; `export function befundeImQuelltext(inhalt: string, dateiname: string): Array<{ zeile: number; wort: string; text: string }>`; `export function pruefe(wurzel: string): Array<{ datei: string; zeile: number; wort: string; text: string }>`. CLI: ohne Argument misst es `src/`, mit Argumenten die genannten Dateien/Verzeichnisse; Ausgabe `datei:zeile: „wort“ in »text«`, Rückgabewert 0 ohne Befund, 1 mit Befund, 2 bei Aufruffehler. Letzte Zeile immer `N Befunde in M Dateien` bzw. `Keine alten Wörter in Bildschirmtexten.`

- [ ] **Step 1: Tests schreiben** (`node:test`, Stil von `scripts/text-umlaute.test.mjs`):
  - `meldet ein altes Wort im JSX-Text`: `<p>Kasse abschließen</p>` → ein Befund, wort `abschließ`.
  - `meldet ein altes Wort in einer Zeichenkette und einer Vorlage`: `'Der Artikel fehlt.'` und `` `${n} Artikel` `` → zwei Befunde.
  - `ignoriert Kommentare und Bezeichner`: `// Abschluss` , `const ArtikelZeile = 1`, `type Artikel = {}` → kein Befund.
  - `ignoriert Zeichenketten ohne Großbuchstaben`: `.from('kassenabschluss')`, `'id, artikel_id'` → kein Befund.
  - `erlaubt Kasten nur als Getränkekasten`: `'Flaschen je Kasten oder Karton'`, `'Anzahl Kästen oder Kartons'` → kein Befund; `'Wechselgeld im Kasten'` → Befund `Kasten`.
  - `nimmt Früher-Verweise aus`: `'Früher: Mindestbestand.'` → kein Befund; `'Früher: Mindestbestand. Der Mindestbestand …'` → ein Befund.
  - `überspringt Testdateien und database.types.ts` bei `pruefe`.
  - `Fixture alt.tsx hat Befunde, neu.tsx keine`.
- [ ] **Step 2:** `npm run test:tools` → die neuen Tests scheitern (Modul fehlt).
- [ ] **Step 3: Implementieren.** Parser: `typescript` (`ts.createSourceFile(..., ScriptKind.TSX)`), geprüft werden `StringLiteral`, `NoSubstitutionTemplateLiteral`, `TemplateHead/Middle/Tail`, `JsxText`, Attributwerte als `StringLiteral`. Nur Texte mit mindestens einem Zeichen `[A-ZÄÖÜ]`. Vor der Prüfung `/Früher: [^.]*\./g` entfernen. `VERBOTEN` (groß-/kleinschreibungsgenau, Teilwort erlaubt, damit „Monatsabschluss“ fällt):
  `Abschluss|abschluss|Abschlüss|abschlüss`, `abschließ|Abschließ`, `Bargeldvorgang`, `Sollbestand`, `Differenz`, `Wechselgeldrest`, `Gebinde|gebinde`, `Einstandspreis`, `Mindestbestand`, `Zielbestand`, `Bestellvorschlag`, `Sonderliste`, `Auswertung`, `Stammdaten`, `Artikel`, `Kategorie`, `Wareneingang`, `Standardpreis|Standardliste`, `Storn|storn`, `Gegenbon`, `Rohertrag`, `Fassung`, `Verspätet|verspätet`, `Gegenzeichn|gegenzeichn|gegengezeichnet`, `Übergabe|übergabe`, `Kasseneröffnung`, `Einlage`, `Entnahme`, `Anlass`, `Periode`, `Laufender Zeitraum`, `Negativ`, `Ist-Menge`, `Kasten(?! oder Karton)`, `Kästen(?! oder Kartons)`.
  Kopfkommentar wie in `text-umlaute.mjs`: warum Parser statt grep, warum nur Texte mit Großbuchstaben, welche Wörter bewusst fehlen („Soll“, „Ist“, „Zählung“ — zu allgemein, prüft die Durchsicht).
- [ ] **Step 4:** `npm run test:tools` → alle grün.
- [ ] **Step 5: Gegenprobe:** `npm run text:woerter; echo $?` gegen den heutigen Stand → Rückgabewert 1, Zahl der Befunde notieren (in die Commit-Nachricht).
- [ ] **Step 6: Commit** `feat(tools): add a guard for old words in screen texts`.

### Task 2: Erklärungszeile an Zahl- und Geldfeldern

**Files:**
- Modify: `src/components/Ganzzahlfeld.tsx`, `src/components/Geldfeld.tsx`
- Test: `src/components/Ganzzahlfeld.dom.test.tsx`, `src/components/Geldfeld.dom.test.tsx`

**Interfaces:**
- Produces: neue optionale Prop `erklaerung?: ReactNode` an `Ganzzahlfeld` und `Geldfeld`. Gerendert als `<p id={erklaerungId} className="text-sm text-text-schwach">` direkt unter dem Eingabefeld, über dem Fehlersatz. `aria-describedby` am Input: ohne Fehler `erklaerungId` (bei `Geldfeld` zusammen mit einem vorhandenen `beschriebenVon`, Reihenfolge `beschriebenVon erklaerungId`), mit Fehler `fehlerId erklaerungId`. Ohne `erklaerung` bleibt alles wie heute.

- [ ] **Step 1: Tests:** `zeigt die Erklärung und verweist darauf` (`toHaveAccessibleDescription('Ab dieser Menge …')`); `nennt bei Fehler Fehler und Erklärung` (Beschreibung beginnt mit dem Fehlersatz und endet mit der Erklärung); `ohne Erklärung kein zusätzliches Element` (Snapshot der `aria-describedby`-Werte wie heute).
- [ ] **Step 2:** `npx vitest run src/components/Ganzzahlfeld.dom.test.tsx src/components/Geldfeld.dom.test.tsx` → FAIL.
- [ ] **Step 3:** Prop umsetzen (`useId` für `erklaerungId`).
- [ ] **Step 4:** dieselben Tests → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `feat(components): let number and money fields carry a one-line explanation`.

### Task 3: Postgres-Sätze, Standardpreisliste und Wort-Probe

**Files:**
- Create: `supabase/tests/250_bildschirmwoerter.sql`
- Create: `supabase/migrations/20261124090000_woerter_abrechnung.sql` (`bargeld_buchen`, `kassenabschluss_buchen`, `kassenabschluss_korrigieren`, `kassenabschluss_gegenzeichnen`)
- Create: `supabase/migrations/20261124090100_woerter_getraenke.sql` (`artikel_speichern`, `artikel_loeschen`, `kassieren`, `einkaufspreise`, `wareneingang_buchen`, `private.pruefe_wareneingang_vollstaendig`)
- Create: `supabase/migrations/20261124090200_woerter_lager.sql` (`bestand_korrigieren`, `inventur_buchen`, `private.pruefe_inventur_vollstaendig`)
- Create: `supabase/migrations/20261124090300_woerter_preise.sql` (`private.aktive_preisliste`, `private.preis_fuer`, Umbenennung der Standardliste)
- Create: `supabase/migrations/20261124090400_woerter_berichte.sql` (`auswertung_artikel_je_artikel`, `auswertung_artikel_je_preisliste`, `auswertung_gegenzeichnung`, `auswertung_verspaetete_bons`, `monatsabschluss_buchen` samt `hinweise`, `bon_stornieren`, `private.verweigere_aenderung`)
- Modify: jede pgTAP-Datei, die einen geänderten Satz wörtlich prüft (`git grep -l` nach dem alten Satz in `supabase/tests`), insbesondere `150_rpc_bestand_korrigieren.sql`, `233_rpc_inventur_buchen.sql`, `232_rpc_monatsabschluss_buchen.sql`

**Interfaces:**
- Consumes: Worttabellen der Spec. Die Liste der 66 betroffenen Sätze (Messung 23.11.2026) erzeugt dieselbe Abfrage wie die Probe.
- Produces: Die Standardliste heißt `'Normale Preise'` (für Task 8). Der Veto-Satz lautet in beiden Funktionen wortgleich: `Bei <Namen> hat sich der Bestand seit dem Zählen geändert. Bitte dieses Getränk erneut zählen.` bzw. `… und einem weiteren Getränk … Bitte diese Getränke erneut zählen.` / `… und N weiteren Getränken …`.

- [ ] **Step 1: Probe schreiben** `250_bildschirmwoerter.sql`: liest aus `pg_proc` (Schemata `public`, `private`, nur Sprachen `plpgsql`/`sql`) den Rumpf, entfernt `--`-Kommentarzeilen, zieht alle Literale `'((?:[^']|'')*)'`, behält nur Literale mit Großbuchstaben, entfernt `Früher: …\.` und prüft dieselben Muster wie `VERBOTEN` aus Task 1 (Postgres-ARE kennt `(?!…)`). Eine Zusicherung je Muster (`is(…, '{}'::text[], 'kein „Artikel“ in einem Funktionssatz')`), die Fundstellen als `funktion: satz` im Fehltext. Dazu: `is((select bezeichnung from public.preisliste where ist_standard), 'Normale Preise', …)`.
- [ ] **Step 2: Gegenprobe:** nur diese Datei auf dev laufen lassen (Läufer wie in `scripts/db-test.mjs`, eine Datei über `frageAb` aus `scripts/db-query.mjs`) → rot, Zahl der Fundstellen notieren.
- [ ] **Step 3: Migrationen schreiben.** Jede Funktion aus ihrer **jüngsten** Migration kopieren (`git grep -l "function public.<name>" supabase/migrations | sort | tail -1`), nur Sätze ändern. Standardliste: `update public.preisliste set bezeichnung = 'Normale Preise' where ist_standard and bezeichnung = 'Standardpreise';` (vorher prüfen, ob ein Trigger Änderungen an `preisliste` verweigert; falls ja, Weg im Commit begründen). Die Literal-Kennung der Aussaat bleibt.
- [ ] **Step 4: Bestehende pgTAP-Tests** auf die neuen Sätze ziehen.
- [ ] **Step 5:** Trockenlauf und Push auf dev, dann `npm run test:db` → alle grün, inklusive 250.
- [ ] **Step 6:** `npm run db:abbild > <scratchpad>/abbild-dev.txt && npm run db:abgleich -- <scratchpad>/abbild-dev.txt` → „Keine Abweichung“; Zeilenzahl > 900 prüfen.
- [ ] **Step 7: Commit** `fix(db): speak the plain words in every database sentence`.

### Task 4: Abrechnung

**Files:**
- Modify: `src/pages/Abschluss.tsx`, `src/abschluss/Abschlussdetail.tsx`, `src/abschluss/saetze.ts`, `src/abschluss/anlass.ts`, `src/data/kassenabschluss.ts`, `src/data/bargeld.ts`, `src/data/kasseneroeffnung.ts`
- Create: `src/abschluss/Unterschiedsatz.tsx`
- Test: `src/pages/Abschluss.dom.test.tsx`, `src/abschluss/Abschlussdetail.dom.test.tsx`, `src/abschluss/Unterschiedsatz.dom.test.tsx`, die zugehörigen `src/data/*.test.ts`

**Interfaces:**
- Consumes: `erklaerung` aus Task 2.
- Produces: `export function Unterschiedsatz({ cent }: { cent: number }): JSX.Element` — `cent < 0` → „Es fehlen <Betrag cent={-cent} />“, `0` → „Stimmt genau“, `> 0` → „Es sind <Betrag cent={cent} /> zu viel“.

- [ ] **Step 1: Tests zuerst** auf die neuen Wörter ziehen (Menü-/Überschriften „Abrechnung“, Knöpfe „Kasse abrechnen“, „Geld ein- oder austragen“, „Anfangsgeld eintragen“, „Geld in den Tresor geben“; Felder „Erwartet“, „Gezählt“, „Bleibt als Wechselgeld in der Kasse“, „Wofür?“ mit „Echter Abend / Test / Übung“, „Zweite Person hat mitgezählt (freiwillig)“; Detailansicht „Abrechnung bestätigen“, „Bestätigt von …“, „mitgezählt von …“; Verlauf „Frühere Abrechnungen“, Spalten „Erwartet / Gezählt / Unterschied / In den Tresor“). Neue Tests:
  - `Unterschiedsatz`: `-1320` → „Es fehlen 13,20 €“; `-1` → „Es fehlen 0,01 €“; `0` → „Stimmt genau“; `200` → „Es sind 2,00 € zu viel“.
  - `zeigt den Hinweis, wenn mehr Wechselgeld bleiben soll als gezählt`: Gezählt 12,00, Rest 13,00 → `Hinweis` mit „Es soll mehr Wechselgeld in der Kasse bleiben, als gezählt wurde. Bitte beide Beträge prüfen.“, Buchen-Knopf bleibt aktiv.
  - `kein Hinweis bei gleichem Betrag, leerem oder unlesbarem Feld` (drei Fälle).
  - `Geldknöpfe haben Kassengröße`: die drei Knöpfe und „Kasse abrechnen“ tragen `min-h-touch-kasse`.
  - Erklärungen als Beschreibung: „Gezählt“ → „Bitte alles Geld zählen, das in der Kasse liegt, auch das Wechselgeld.“; „Bleibt als Wechselgeld …“ → „Der Rest kommt in den Tresor.“; „Wofür?“, „Geld eingelegt“, Kommentar bei „Geld entnommen“ laut Spec-Tabelle.
- [ ] **Step 2:** `npx vitest run src/pages/Abschluss.dom.test.tsx src/abschluss src/data/kassenabschluss.test.ts src/data/bargeld.test.ts` → FAIL.
- [ ] **Step 3: Umsetzen.** Hinweis nur aus den zwei eingegebenen Werten (`rest > gezaehlt`), vor der Rückfrage, nicht blockierend.
- [ ] **Step 4:** Tests → PASS; `npm run text:woerter src/pages/Abschluss.tsx src/abschluss src/data/kassenabschluss.ts src/data/bargeld.ts src/data/kasseneroeffnung.ts` → keine Befunde; `npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat(abrechnung): plain words, bigger money buttons, field explanations`.

### Task 5: Getränke, Gruppen, Lieferanten

**Files:**
- Modify: `src/pages/verwaltung/Artikel.tsx`, `src/pages/verwaltung/Kategorien.tsx`, `src/pages/verwaltung/Lieferanten.tsx`, `src/data/artikel.ts`, `src/data/kategorie.ts`, `src/data/lieferant.ts`, `src/lib/artikelname.ts` (nur Bildschirmtexte)
- Test: die zugehörigen `*.dom.test.tsx` und `src/data/*.test.ts`

- [ ] **Step 1: Tests** auf „Getränke“, „Gruppen“, „Flaschen je Kasten oder Karton“, „Einkaufspreis je Flasche“, „Nachbestellen ab (Stück)“, „Auffüllen auf (Stück)“ ziehen; Listenspalten mit „Stück“; Erklärungen der vier Felder laut Spec-Tabelle als Beschreibung prüfen.
- [ ] **Step 2:** betroffene Tests → FAIL.
- [ ] **Step 3:** umsetzen (Felder über `erklaerung`).
- [ ] **Step 4:** Tests → PASS; `npm run text:woerter <die Dateien>` → keine Befunde.
- [ ] **Step 5: Commit** `feat(getraenke): plain words and field explanations for drinks`.

### Task 6: Bestand und Einkauf

**Files:**
- Modify: `src/pages/Bestand.tsx`, `src/pages/verwaltung/Einkauf.tsx`, `src/pages/verwaltung/EinkaufNeu.tsx`, `src/einkauf/*.ts(x)` (ohne Tests), `src/data/wareneingang.ts`, `src/data/bestand.ts`
- Test: zugehörige Tests

- [ ] **Step 1: Tests:** „Knapp“, „Unter null“, „Einkaufsliste“, „Kaufen (Kästen oder Kartons)“, „Lieferung“, „Lieferung speichern“, „Anzahl Kästen oder Kartons“, „Preis je Kasten oder Karton“; jede Mengenzelle in Einzeleinheiten mit „Stück“.
- [ ] **Step 2–4:** FAIL → umsetzen → PASS, `text:woerter` für die Dateien leer.
- [ ] **Step 5: Commit** `feat(lager): plain words for stock and purchases`.

### Task 7: Nachzählen und Inventur

**Files:**
- Modify: `src/pages/verwaltung/Zaehlung.tsx`, `src/pages/verwaltung/InventurNeu.tsx`, `src/pages/verwaltung/InventurDetail.tsx`, `src/inventur/*.ts(x)` (ohne Tests, inkl. `csv.ts`, `Differenzanzeige.tsx`, `Berichtstabelle.tsx`, `Zaehlvorlage.tsx`), `src/pages/druck/Zaehlliste.tsx`, `src/pages/druck/DruckInventur.tsx`
- Test: zugehörige Tests

- [ ] **Step 1: Tests:** Seitentitel „Nachzählen“, Inventur-Untertitel „Lager komplett zählen“, Spalte „Gezählt (Stück)“, Köpfe „Erwartet / Gezählt / Unterschied / Unterschied in Euro“, CSV-Köpfe gleich (Werte bleiben vorzeichenbehaftet); Erklärung am Zählfeld „Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.“ (einmal je Seite über der Liste, nicht je Zeile).
- [ ] **Step 2–4:** FAIL → umsetzen → PASS, `text:woerter` leer.
- [ ] **Step 5: Commit** `feat(lager): plain words for recounts and stocktaking`.

### Task 8: Preislisten

**Files:**
- Modify: `src/pages/verwaltung/Preislisten.tsx`, `src/pages/verwaltung/PreislisteDetail.tsx`, `src/preisliste/*` (ohne Tests), `src/data/preisliste.ts`
- Test: zugehörige Tests (dort steht heute „Standardpreise“)

**Interfaces:**
- Consumes: Standardliste heißt `'Normale Preise'` (Task 3).

- [ ] **Step 1: Tests:** „Normale Preise“, „Festpreise“ (Anlegen-Knopf „Festpreise anlegen“, Leerzustand), „Einschalten bis …“, Verlauf „Eingeschaltet“.
- [ ] **Step 2–4:** FAIL → umsetzen → PASS, `text:woerter` leer.
- [ ] **Step 5: Commit** `feat(preise): plain words for price lists`.

### Task 9: Umsätze und Monatsabrechnung

**Files:**
- Modify: `src/pages/verwaltung/Auswertungen.tsx`, `src/auswertung/*` (ohne Tests, inkl. `csv.ts`, `typen.ts`), `src/data/auswertung.ts`, `src/pages/verwaltung/Monatsabschluss.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`, `src/pages/druck/DruckMonatsabschluss.tsx`, Monatsbericht-CSV (dort, wo `monatsabschlussCsv` liegt)
- Test: zugehörige Tests

- [ ] **Step 1: Tests:** Seitentitel „Umsätze“, „Monatsabrechnung“, „Verdienst (Verkauf minus Einkauf)“, „Spät übertragene Bons“, „Anteil mit zweiter Person“, „Zweite Person als CSV“ (Dateiname darf bleiben), „Stand vom …“ statt „Fassung N“, CSV-Köpfe neu, Werte unverändert.
- [ ] **Step 2–4:** FAIL → umsetzen → PASS, `text:woerter` leer. Einmal auf dev einen gespeicherten Monatsbericht öffnen und festhalten, dass neue Beschriftungen und alte Hinweissätze nebeneinanderstehen (Spec: gewollt).
- [ ] **Step 5: Commit** `feat(berichte): plain words for sales and monthly reports`.

### Task 10: Bons, Kasse, Navigation, Restliches

**Files:**
- Modify: `src/pages/verwaltung/Bons.tsx`, `src/bons/*` (ohne Tests), `src/data/bon.ts`, `src/pages/Kasse.tsx`, `src/kasse/*` (ohne Tests), `src/data/kasse.ts`, `src/lib/navigation.ts`, `src/components/Shell.tsx`, `src/pages/verwaltung/Nutzer.tsx`, `src/nutzer/*`, sowie jede weitere Datei, die `npm run text:woerter` danach noch meldet (außer `src/hilfe/`)
- Test: zugehörige Tests

- [ ] **Step 1: Tests:** Menü laut Spec („Abrechnung“, „Getränke und Preise“ mit „Getränke“, „Gruppen“, „Lieferanten“, „Preislisten“; „Lager“ mit „Einkauf“, „Nachzählen“, „Inventur“; „Berichte“ mit „Umsätze“, „Monatsabrechnung“, „Bons“); „Bon zurücknehmen“, „Rücknahme-Bon“, „Rücknahme“.
- [ ] **Step 2–4:** FAIL → umsetzen → PASS. Danach `npm run text:woerter src` → Befunde nur noch in `src/hilfe/`.
- [ ] **Step 5: Commit** `feat(ui): plain words for receipts, till and menu`.

### Task 11: Hilfe und Glossar

**Files:**
- Modify: `src/hilfe/inhalt.tsx`
- Test: `src/pages/Hilfe.dom.test.tsx`, Hilfe-Suchtests (`src/lib/suche.test.ts`, falls vorhanden)

- [ ] **Step 1: Tests:** `Suche nach „Mindestbestand“ findet „Nachbestellen ab“`; `Suche nach „Storno“ findet „Bon zurücknehmen“`; Glossar hat Einträge unter den neuen Wörtern mit „Früher: …“; der Satz „Eine Zählung, die den Bestand negativ machen würde, wird abgewiesen.“ existiert nicht mehr, stattdessen sinngemäß „Eine negative Zahl nimmt das Feld nicht an.“
- [ ] **Step 2–4:** FAIL → jede Karte umschreiben (Wege nennen die neuen Menünamen) → PASS. `npm run text:woerter` (ganz `src`) → Rückgabewert 0.
- [ ] **Step 5: Commit** `docs(hilfe): rewrite help and glossary in plain words`.

### Task 12: Spezifikation 3.0, Verfahrensdokumentation, CI, Gesamtabnahme

**Files:**
- Modify: `spezifikation_scheunenkasse.md` (Version 3.0, Stand, Änderungsabsatz 3.0; Begriffstabelle §2 mit Spalte „am Bildschirm“; F-70, F-71; F-51 „Übergabe darf negativ sein und mindert im Monatsbericht die Tresorsumme“; Wechselgeld-Hinweis)
- Modify: `docs/verfahrensdokumentation.md` (Bildschirmwege), `.github/workflows/ci.yml` (Schritt `npm run text:woerter` neben `text:umlaute`), `e2e/smoke.spec.ts` (falls Beschriftungen gesucht werden), `ae_localdocs/begriffsliste-einfache-sprache.md` (Status „umgesetzt“)

- [ ] **Step 1:** Spezifikation und Dokumente ziehen; `npm run vd:abgleich` → stimmt überein.
- [ ] **Step 2:** CI-Schritt ergänzen.
- [ ] **Step 3: Gesamtabnahme:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run text:umlaute`, `npm run text:woerter`, `npm run test:tools`, `npm run build`, `npm run test:db` → alle grün, Zahlen notieren.
- [ ] **Step 4: Schmales Bild:** `vite preview` + Playwright bei 390×844 auf Abrechnung, Getränke (Formular), Einkauf neu, Nachzählen, Bestand: `document.documentElement.scrollWidth <= 390` und kein Feldtitel mit `scrollWidth > clientWidth`. Vorflug ohne Anmeldung wie in den Handabnahme-Notizen (renderToStaticMarkup oder Testkonto auf dev).
- [ ] **Step 5:** Suche „Kasten“ über `src` (ohne Tests) und die Ausgabe der Probe 250: nur „Kasten oder Karton“.
- [ ] **Step 6: Commit** `docs(spec): release 3.0 with the plain-word screen labels`.

### Task 13: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] PR öffnen, CI und Workflow „Datenbanktests“ grün.
- [ ] Prod-Ausflug A (Trockenlauf, Migrationsliste maschinell: genau die fünf neuen Versionen offen) und B (Push, `db:abbild`, Diff gegen dev nur `erweiterung pgtap`), je ein Bash-Aufruf mit `trap` zurück auf dev.
- [ ] Fast-Forward-Merge, Live-Site am App-Chunk prüfen (ein neues Wort, das es vorher nicht gab, z. B. „Nachzählen“ im Menü), CI und Smoke auf `main` grün.
- [ ] `ae_localdocs/nutzerrueckmeldung-2026-11-19-antworten.md` auf die neuen Wege umschreiben, `node ae_localdocs/nutzer-pdf/pdf.cjs`.
