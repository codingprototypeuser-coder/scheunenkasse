# Teilen-Knopf Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Knopf „Teilen“ an vier Stellen (Ergebnisbox nach dem Abrechnen, Detailansicht einer Abrechnung, Wochenübersicht, Monatsabrechnung) öffnet das Teilen-Fenster des Geräts mit fertigem Kurztext, bei den Berichten samt CSV-Dateien, mit Ersatzweg Kopieren und Zeigen.

**Architecture:** `src/lib/teilen.ts` kapselt Web Share und Clipboard und liefert einen Zustand; `src/components/Teilenknopf.tsx` zeigt Knopf und Ergebnis. Reine Textbauer erzeugen die Texte aus Daten, die die Seiten schon haben. Keine Migration.

**Tech Stack:** React 19, TypeScript, Vitest (jsdom), Web Share API, Clipboard API.

**Spec:** `docs/superpowers/specs/2026-11-24-teilen-knopf-design.md` (freigegeben 24.11.2026). Bindend darüber: `spezifikation_scheunenkasse.md` 3.4 und `CLAUDE.md`.

## Global Constraints

- Keine Migration, keine neue Datenbankfunktion, keine neue Abhängigkeit (`package.json` unverändert).
- `navigator.share` wird synchron aus dem Klick aufgerufen: kein `await` und keine Datenbeschaffung zwischen Klick und `share` (Nutzergeste, iOS). Texte und Dateien sind vor dem Klick fertig.
- Dateien nur, wenn `navigator.canShare?.({ files })` wahr ist; sonst nur Text. `AbortError` ergibt keine Meldung; jeder andere Fehler von `share` fällt auf Kopieren; scheitert Kopieren oder fehlt es, wird der Text gezeigt.
- Bildschirmsätze, wörtlich: Knopf „Teilen“ (Name wechselt nie); „Text kopiert. Jetzt in WhatsApp oder Mail einfügen.“; „Bitte den Text markieren und kopieren.“; Tabellenhinweis Monatsabrechnung „Die Tabelle bitte über „Als CSV“ speichern und anhängen.“, Wochenübersicht „Die Tabellen bitte über „Abrechnungen als CSV“ und „Einkäufe als CSV“ speichern und anhängen.“; Ergebnisbox bei bereits gebuchter Abrechnung „Zum Teilen die Abrechnung unten im Verlauf öffnen.“
- Geteilte Texte, wörtlich nach den Beispielen im Entwurf („Die Texte“): Zeilen mit `\n`, Trenner „ · “ (U+00B7 mit Leerzeichen), Beträge über `formatCent` (U+00A0 vor €), Unterschied als Satz „Es fehlen X“, „Es sind X zu viel“, „Stimmt genau“; „Einkäufe laut Lieferschein“; **kein Personenname** in irgendeinem Text.
- CSV-Dateien beim Teilen = dieselben Inhalte und Dateinamen wie beim Speichern (`dateiname(...)` und die vorhandenen CSV-Bauer), mit Namen (Entscheidung C).
- Wochenübersicht: „Abweichung“ wird überall zu „Unterschied“ (Seite, Druck über `wochenuebersichtTeile.tsx`, CSV-Kopf, Tests); Begriffstabelle §2 der Spezifikation.
- Bildschirmtexte: keine Gedankenstriche (– —), typografische Anführungszeichen, unpersönlich oder Sie. `npm run text:woerter`, `npm run text:umlaute` ohne Befund.
- Schichtung: `src/lib/` importiert nichts aus Fachmodulen; `src/auswertung/` importiert `src/abschluss/` nur per `import type`; Wörter aus `src/abschluss/` (Zwecke) bekommt ein Bauer in `src/auswertung/` vom Aufrufer.
- Lokaler Gesamtlauf spiegelt `.github/workflows/ci.yml` (`vitest run --coverage`, `test:tools`, `tsc -b --noEmit`, `ts:veraltet`, `text:umlaute`, `text:woerter`, `oxlint`, `vite build`, dann `css:telefon-quer`), dazu `vd:abgleich`; `test:db` muss unverändert grün bleiben.
- Commit nur Dateien mit Namen; nie „Scheunen Kasse.pdf“, nie `.superpowers/`. Push, PR und Auslieferung nur auf Wort des Projektinhabers.

## Review Focus

1. **Doppeltipp auf „Teilen“** während das Fenster offen ist: Der zweite Aufruf darf keinen Fehlertext erzeugen (`InvalidStateError` fällt sonst auf Kopieren). Erwartung: Der Knopf ist gesperrt (`aria-disabled`, Hausmuster R84), solange `share` läuft. Test in Task 1.
2. **Gerät ohne Teilen, aber mit Kopieren** (Firefox am Rechner), danach erneut tippen: Satz „Text kopiert …“ erscheint wieder (Live-Region neu ausgelöst), kein Feld. Test in Task 1.
3. **Unsicherer Kontext** (`http://` im LAN, weder `share` noch `clipboard`): Feld mit Text, vorausgewählt, nur lesbar, plus Satz. Test in Task 1.
4. **Übung als Anlass** in Ergebnisbox und Detail: „(Übung: Neue Kasse)“ steht hinter der ersten Zeile; bei „bereits gebucht“ kein Knopf, sondern der Verweissatz. Test in Task 3.
5. **Monat mit Bericht der Fassung 1 alter Form** (`uebergabeZwischenCent` null, keine Wareneingänge): Text entsteht ohne „null“ oder „NaN“, „Einkäufe laut Lieferschein 0,00 €“ entfällt. Test in Task 2.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `src/lib/teilen.ts` (+ Test), `src/components/Teilenknopf.tsx` (+ dom-Test) | Task 1 |
| `src/lib/money.ts` (+ Test), `src/abschluss/teiltext.ts` (+ Test), `src/auswertung/teiltext.ts` (+ Test) | Task 2 |
| `src/pages/Abschluss.tsx`, `src/abschluss/Abschlussdetail.tsx` (+ dom-Tests) | Task 3 |
| `src/pages/verwaltung/Wochenuebersicht.tsx`, `src/pages/verwaltung/wochenuebersichtTeile.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`, `src/auswertung/csv.ts` (+ Tests) | Task 4 |
| `src/hilfe/inhalt.tsx` (+ Test), `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, Entwurf (Nachtrag beim Bau) | Task 5 |

---

### Task 1: Teil-Mechanik und Knopf

**Files:**
- Create: `src/lib/teilen.ts`, `src/lib/teilen.test.ts`, `src/components/Teilenknopf.tsx`, `src/components/Teilenknopf.dom.test.tsx`

**Interfaces:**
- Produces:
  - `export interface Teilauftrag { titel: string; text: string; dateien?: { name: string; inhalt: string; typ?: string }[] }` (Dateien als Text, `typ` Vorgabe `'text/csv;charset=utf-8'` wie `dateiHerunterladen`; `teilen` baut daraus `File`-Objekte).
  - `export type Teilergebnis = { art: 'geteilt'; mitDateien: boolean } | { art: 'abgebrochen' } | { art: 'kopiert' } | { art: 'zeigen' }`.
  - `export function teilen(auftrag: Teilauftrag, umgebung?: Teilumgebung): Promise<Teilergebnis>` — ruft `share` als ERSTE asynchrone Operation; `umgebung` (Vorgabe `globalThis.navigator`) macht es testbar: `{ share?, canShare?, clipboard? }`.
  - `export function Teilenknopf(props: { auftrag: Teilauftrag; tabellenhinweis?: string }): ReactElement` — Knopf „Teilen“; danach je Ergebnis: nichts (`geteilt` mit Dateien, `abgebrochen`), „Text kopiert. Jetzt in WhatsApp oder Mail einfügen.“ (`kopiert`), Feld `<textarea readOnly>` mit dem Text, beim Erscheinen vorausgewählt, plus „Bitte den Text markieren und kopieren.“ (`zeigen`); `tabellenhinweis` erscheint, wenn der Auftrag Dateien hatte und sie nicht mitgingen (`geteilt` ohne Dateien, `kopiert`, `zeigen`). Meldungen in einer Live-Region (`role="status"`, Hausmuster `Hinweis`). Gesperrt mit `aria-disabled`, solange `teilen` läuft.

- [ ] **Step 1: Write the failing tests:** `teilen` — mit `share` und `canShare` wahr: `share` bekommt `{ title, text, files }` (Dateinamen und Inhalt geprüft), Ergebnis `geteilt`/`mitDateien: true`; `canShare` falsch: `share` ohne `files`, `mitDateien: false`; `share` wirft `AbortError` → `abgebrochen`, `clipboard` nicht gerufen; `share` wirft `NotAllowedError` → `clipboard.writeText(text)`, `kopiert`; kein `share`, `clipboard` ok → `kopiert`; kein `share`, `clipboard` wirft → `zeigen`; weder noch → `zeigen`. Knopf — Review Focus 1 (Doppeltipp: zweiter Klick ruft `share` nicht erneut, `aria-disabled="true"` während des Laufs), 2 (zweimal kopiert: Satz erscheint beide Male), 3 (zeigen: Feld vorhanden, `readOnly`, Wert = Text, Satz sichtbar); Tabellenhinweis nur bei Dateien, die nicht mitgingen; Abbruch: keine Meldung.
- [ ] **Step 2: Run** `npx vitest run src/lib/teilen.test.ts src/components/Teilenknopf.dom.test.tsx`, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, `npx tsc -b --noEmit`, `npm run lint`, `npm run text:umlaute`, `npm run text:woerter`, expect PASS.
- [ ] **Step 5: Commit** `feat(teilen): share text and files through the device or copy them`

### Task 2: Textbauer

**Files:**
- Modify: `src/lib/money.ts`, `src/lib/money.test.ts`
- Create: `src/abschluss/teiltext.ts`, `src/abschluss/teiltext.test.ts`, `src/auswertung/teiltext.ts`, `src/auswertung/teiltext.test.ts`

**Interfaces:**
- Consumes: `formatCent` (`src/lib/money.ts`), `formatiereZeitpunkt`, `formatiereDatum`, `monatName` (`src/lib/datetime.ts`), `anlassMitNotiz` (`src/abschluss/anlass.ts`), Typen `Abschlusszeile`, `Abschlussergebnis`, `Anlassart`, `Entnahmezweck` (`src/abschluss/typen.ts`), `Wochenuebersicht`, `Monatsabschluss` (`src/auswertung/typen.ts`).
- Produces:
  - `src/lib/money.ts`: `export function unterschiedText(cent: number): string` → „Es fehlen 1,50 €“ / „Es sind 2,00 € zu viel“ / „Stimmt genau“ (Betrag über `formatCent`, ohne Vorzeichen).
  - `src/abschluss/teiltext.ts`: `export function abrechnungTeiltext(a: { zeitraumBis: string; sollCent: number; istCent: number; differenzCent: number; uebergabeCent: number; anlassArt: Anlassart; anlassNotiz: string | null; korrigiert: boolean }): string`. Der Aufrufer reicht für eine korrigierte Zeile die `…KorrigiertCent`-Werte.
  - `src/auswertung/teiltext.ts`: `export function wochenTeiltext(d: Wochenuebersicht, zwecke: readonly { wert: Entnahmezweck; text: string }[]): string`, `export function monatTeiltext(m: Monatsabschluss): string`.

Formen wörtlich wie im Entwurf („Die Texte“). Erste Zeile Abrechnung: `Abrechnung vom ${formatiereZeitpunkt(zeitraumBis)} Uhr`, Anlass ≠ `betrieb` → ` (${anlassMitNotiz(...)})`, `korrigiert` → ` (korrigiert)`. Woche: Zeitraum mit `formatiereDatum` („17.11.2026 bis 23.11.2026“); „1 Abrechnung“ / „N Abrechnungen“; Zwecke > 0 in Reihenfolge von `zwecke`, „Ohne Zweck (alt)“ > 0 zuletzt; Klammer entfällt bei Entnahme 0; „In den Tresor zwischendurch“ und „Trinkgeld“ entfallen bei 0, „Eingelegt“ und „Entnommen“ stehen immer; Einkaufszeile entfällt bei 0; letzte Zeile „Die laufende Abrechnung fehlt noch.“ nur bei `laufendOffen`. Monat: `Monatsabrechnung ${monatName(monat)} (Fassung ${version})`, Umsatz, Abrechnungen mit summiertem Unterschied, „Insgesamt in den Tresor“ (`uebergabeSummeCent`), Einkaufszeile aus der Summe der `wareneingaenge` (entfällt bei 0).

- [ ] **Step 1: Write the failing tests:** `unterschiedText(-150)`, `(0)`, `(200)` → die drei Sätze (mit ` ` vor €); Abrechnung: Entwurfsbeispiel exakt; Übung mit Notiz; ohne Notiz; korrigiert; Woche: Entwurfsbeispiel exakt; leere Woche (0 Abende, nur Pflichtzeilen); „Ohne Zweck (alt)“; `laufendOffen`; „1 Abrechnung“; Monat: Entwurfsbeispiel exakt; Review Focus 5 (Fassung-1-Bericht: `uebergabeZwischenCent: null`, keine Wareneingänge → kein „null“, „NaN“, keine Einkaufszeile); **Namensgegenprobe**: Eingaben mit `gezaehltVon: 'Anna Beispiel'` (Woche) und einer Zwischenübergabe mit `person: 'Anna Beispiel'` (Monat) → kein Text enthält „Anna“.
- [ ] **Step 2: Run** die drei Testdateien, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, `npx tsc -b --noEmit`, `npm run lint`, `npm run text:woerter`, `npm run text:umlaute`, expect PASS.
- [ ] **Step 5: Commit** `feat(teilen): write short texts for closings, weeks and months`

### Task 3: Teilen bei der Abrechnung

**Files:**
- Modify: `src/pages/Abschluss.tsx` (Ergebnisbox ~Zeile 1002), `src/abschluss/Abschlussdetail.tsx`, zugehörige dom-Tests (`src/pages/Abschluss.dom.test.tsx`, Detailtests unter `src/abschluss/`)

**Interfaces:**
- Consumes: Task 1 (`Teilenknopf`, `Teilauftrag`), Task 2 (`abrechnungTeiltext`).

Verhalten:
- Ergebnisbox: `Teilenknopf` unter der Zahlenliste mit `titel: 'Abrechnung'` und `abrechnungTeiltext` aus `ergebnis` plus Anlass aus dem Formularzustand (`anlassArt`, `anlassNotiz`, `korrigiert: false`). Bei `ergebnis.bereitsGebucht` stattdessen der Satz „Zum Teilen die Abrechnung unten im Verlauf öffnen.“ und kein Knopf.
- Detailansicht: `Teilenknopf` mit den korrigierten Werten (`sollKorrigiertCent`, `istKorrigiertCent`, `differenzKorrigiertCent`, `uebergabeKorrigiertCent`), `anlassArt`/`anlassNotiz` der Zeile, `korrigiert` der Zeile. Platz: bei den Aktionen der Detailansicht (Hausmuster dort ansehen); für jede Rolle, die die Detailansicht sieht.
- Keine Dateien.

- [ ] **Step 1: Write the failing tests:** Ergebnisbox zeigt „Teilen“ nach dem Buchen und übergibt den Text (Entwurfsbeispiel, Anlass Betrieb); Review Focus 4 (Übung → Klammer im Text; `bereitsGebucht` → Satz, kein Knopf); vor dem Buchen kein Knopf. Detail: Knopf vorhanden; korrigierte Werte und „(korrigiert)“ im Text; kein Name im Text, obwohl die Detailansicht Namen zeigt.
- [ ] **Step 2: Run** die betroffenen dom-Tests, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, Typprüfung, Lint, Wächter, volle `npx vitest run` (bekannter Flake Kasse.dom.test „Fall 24/35“ unter Last: Datei allein wiederholen und beide Ausgaben berichten), expect PASS.
- [ ] **Step 5: Commit** `feat(abrechnung): share a closing as a short text`

### Task 4: Teilen bei den Berichten, „Unterschied“ in der Wochenübersicht

**Files:**
- Modify: `src/pages/verwaltung/Wochenuebersicht.tsx`, `src/pages/verwaltung/wochenuebersichtTeile.tsx`, `src/pages/verwaltung/MonatsabschlussDetail.tsx`, `src/auswertung/csv.ts`, Tests (`Wochenuebersicht.dom.test.tsx`, `MonatsabschlussDetail.dom.test.tsx`, `csv.test.ts`, `Druckseiten.dom.test.tsx`)

**Interfaces:**
- Consumes: Task 1, Task 2 (`wochenTeiltext`, `monatTeiltext`), `ENTNAHMEZWECKE` aus `src/abschluss/saetze.ts` (die Seite gibt sie an `wochenTeiltext`).

Verhalten:
- Wochenübersicht: `Teilenknopf` neben „Abrechnungen als CSV“/„Einkäufe als CSV“, `titel: 'Wochenübersicht'`, Text `wochenTeiltext(daten, ENTNAHMEZWECKE)`, Dateien = beide CSV mit denselben `dateiname(...)` und Inhalten wie die Speicherknöpfe (eine gemeinsame Stelle für Name und Inhalt, damit beide nicht auseinanderlaufen), Tabellenhinweis der Wochenübersicht (Global Constraints). Nur sichtbar, wenn Daten geladen sind.
- Monatsabrechnung: `Teilenknopf` neben „Als CSV“, `titel: 'Monatsabrechnung'`, Text `monatTeiltext(abschluss)`, Datei = die CSV der Fassung (gleiche Stelle wie „Als CSV“), Tabellenhinweis der Monatsabrechnung.
- „Abweichung“ → „Unterschied“ in Spaltenkopf, `data-label`, Summenzeile, Druck (über `wochenuebersichtTeile.tsx`) und CSV-Kopf von `wochenAbendeCsv`.

- [ ] **Step 1: Write the failing tests:** Woche: Knopf vorhanden, Auftrag enthält Text und zwei Dateien mit den Dateinamen der Speicherknöpfe; Monat: Knopf, Text, eine Datei `scheunenkasse-monatsabschluss-…-fassung-N.csv`; Spaltenkopf und CSV-Kopf „Unterschied“, „Abweichung“ kommt in Seite, Druck und CSV nicht mehr vor.
- [ ] **Step 2: Run** die betroffenen Tests, expect FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** dieselben Tests, Typprüfung, Lint, Wächter, volle `npx vitest run`, expect PASS.
- [ ] **Step 5: Commit** `feat(berichte): share the week overview and the monthly report` (und getrennt `fix(berichte): call the week difference „Unterschied“`, wenn sinnvoll trennbar)

### Task 5: Hilfe, Spezifikation, Verfahrensdokumentation, Nachtrag

**Files:**
- Modify: `src/hilfe/inhalt.tsx` (+ `inhalt.test.tsx`), `spezifikation_scheunenkasse.md`, `docs/verfahrensdokumentation.md`, `docs/superpowers/specs/2026-11-24-teilen-knopf-design.md`

- [ ] **Step 1: Hilfe.** `HILFE.abschluss`, `HILFE.wochenuebersicht`, `HILFE.monatsabschluss`: je ein Satz zu „Teilen“ (öffnet das Teilen-Fenster des Handys; Text ohne Namen; bei Berichten gehen die CSV-Dateien mit, mit den Namen, die darin stehen; ohne Teilen-Fenster wird der Text kopiert). Tests ergänzen.
- [ ] **Step 2: Spezifikation 3.5.** Kopf und „Änderung 3.5“ (Muster 3.4; keine Migration; Verweis auf den Entwurf); neue **F-73** „Teilen“ in Abschnitt 4 (vier Stellen, Rollen, Texte ohne Namen, CSV mit Namen, Ersatzweg, kein Versand durch die App); F-66 (Export) um den Hinweis auf F-73; Begriffstabelle: falls „Abweichung“ irgendwo zur Wochenübersicht steht, „Unterschied“; Abschnitt 8 oder 9: automatischer Versand bleibt außerhalb (Bezug §9 Punkt 5).
- [ ] **Step 3: Verfahrensdokumentation** 0.1.10: Berichte und Abrechnungen können von einer Person über das Teilen-Fenster weitergegeben werden; die App versendet nichts selbst. `npm run vd:abgleich` grün.
- [ ] **Step 4: Nachtrag beim Bau** im Entwurf: jede Abweichung mit Grund.
- [ ] **Step 5: Run** `npx vitest run src/hilfe`, `npm run text:woerter`, `npm run text:umlaute`, `npm run vd:abgleich`, `npm run test:tools`, expect PASS.
- [ ] **Step 6: Commit** `docs(hilfe): explain sharing` und `docs(spec): release 3.5 with a share button`

### Task 6: Auslieferung (nur auf ausdrückliches Wort des Projektinhabers)

- [ ] Gesamtlauf wie `.github/workflows/ci.yml` plus `npm run vd:abgleich` und `npm run test:db` (unverändert grün).
- [ ] Auf Wort „2“: Push, Pull Request.
- [ ] Auf Wort zur Auslieferung: keine Migration, also kein prod-Ausflug; Fast-Forward-Merge, Live-Probe am App-Chunk („Text kopiert. Jetzt in WhatsApp oder Mail einfügen.“), CI und Smoke, Branch löschen.
- [ ] Handabnahme am Gerät (Entwurf, „Am Gerät messen“): iPhone Safari, Android Chrome, Firefox am Rechner.
