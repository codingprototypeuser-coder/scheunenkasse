# Eingabetaste und Tresorzeitpunkt (Spez 3.50) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Auf Text- und Betragsfeldern springt die Eingabetaste ins nächste Feld und schickt erst am letzten Feld eines `<form>` ab (nie ohne `<form>`). Im Dialog „Geld in den Tresor geben“ steht das Zeitfeld immer da, vorbelegt mit jetzt.

**Architecture:** Ein einziger delegierter `onKeyDown`-Handler (`weiterMitEingabetaste`) hängt am Container (`<form>` oder Abschnitt). Die Feldkomponenten reichen nur `enterKeyHint` durch. Die Kasse (`Bezahlen.tsx`, `Bonbereich.tsx`) bleibt unberührt. Der Tresor-Entwurf merkt sich den vorbelegten Wert. Wer ihn nicht ändert, schickt `null`, dann gilt die Serverzeit (F-57). Keine Migration.

**Tech Stack:** React 19, TypeScript 6, Vitest 4 mit jsdom (`*.dom.test.tsx`), `fireEvent` (kein user-event im Projekt).

**Spec:** `docs/superpowers/specs/2026-12-01-bargeld-notiz-design.md`, Abschnitt „Teil 1 (3.50)“

## Global Constraints

- Bildschirmtexte auf Deutsch mit Umlauten, typografische Anführungszeichen „…“, **keine Gedankenstriche** in Bildschirmtexten. Codekommentare und Bezeichner sind umlautfrei.
- Ton an die Nutzer: du/ihr, kurz, direkt.
- Keine neue Abhängigkeit.
- `toISOString()` nur in `geraetezeitJetzt()` (`src/lib/datetime.ts`). Ein jetziger Zeitpunkt entsteht nur dort.
- **Kasse unverändert:** `src/kasse/Bezahlen.tsx` und `src/kasse/Bonbereich.tsx` bekommen weder Handler noch `enterKeyHint`.
- Kein `requestSubmit()`. Am letzten Feld im `<form>` übernimmt die native implizite Übermittlung, und die vorhandene Wache in `onSubmit` greift.
- Ein `datetime-local`-Feld steht nie zwischen Betrag und Kommentar bzw. Bemerkung.
- Schichtung: `components/` importiert nie `pages/`, `data/` oder `auth/`.
- Prüfen mit: `npm run typecheck`, `npm run lint`, `npm test`, `npm run text:woerter`, `npm run text:umlaute`, `npm run test:tools`.
- Commits: Conventional Commits auf Englisch, mit `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Im Worktree fehlen anfangs `node_modules`. Vor dem ersten Test einmal `npm ci` ausführen.

## Review Focus

1. **Enter im Betrag des Bargeld-Dialogs bei leerem Kommentar.** Heute schickt das Formular dabei ab und landet am Sperrgrund. Erwartet ist: Der Fokus geht in den Kommentar, und `bucheBargeld` wird nicht gerufen. Test in Task 2.
2. **Tresor-Dialog lange offen.** Der vorbelegte Wert ist veraltet, aber unverändert. Erwartet ist, dass `uebergebenAm: null` geschickt wird. Test in Task 4: Uhr nach dem Öffnen vorstellen, dann buchen.
3. **Zeit geändert und wieder auf den Ausgangswert gestellt.** Das gilt als unverändert, also wird `null` geschickt. Test in Task 4.
4. **Enter während des Buchens.** Gesperrte Felder werden übersprungen, und es entsteht kein zweiter Absendeversuch. Test in Task 1: Ein gesperrtes nächstes Feld wird übersprungen.
5. **IME/Composition** (Autokorrektur unter Android, Tastaturen für Asiatisch): Enter, das eine Komposition abschließt, löst weder Sprung noch Absenden aus. Test in Task 1.

---

### Task 1: Delegierter Handler und `enterKeyHint` an den Feldkomponenten

**Files:**
- Create: `src/components/eingabetaste.ts`
- Create: `src/components/eingabetaste.dom.test.tsx`
- Modify: `src/components/Geldfeld.tsx` (Prop und `<input>` um Zeile 140)
- Modify: `src/components/Ganzzahlfeld.tsx` (Prop und `<input>` um Zeile 112)
- Test: `src/components/Geldfeld.dom.test.tsx`, `src/components/Ganzzahlfeld.dom.test.tsx`, `src/kasse/Bezahlen.dom.test.tsx`, `src/kasse/Bonbereich.dom.test.tsx`

**Interfaces:**
- Produces:
  - `export function weiterMitEingabetaste(e: React.KeyboardEvent<HTMLElement>): void`
  - `export type Eingabetastenhinweis = 'next' | 'go' | 'done'` (in `eingabetaste.ts`)
  - neues optionales Prop `enterKeyHint?: Eingabetastenhinweis` an `Geldfeld` und `Ganzzahlfeld`

- [ ] **Step 1: Failing Tests für den Handler schreiben** (`eingabetaste.dom.test.tsx`)

  Ein kleines Testgerüst rendert einmal ein `<form onKeyDown={weiterMitEingabetaste} onSubmit={absenden}>` und einmal ein `<div onKeyDown={weiterMitEingabetaste}>`. Beide enthalten: Textfeld A (ohne `type`), ein `<button type="button">`, Textfeld B (`type="text"`), `<input type="datetime-local">`, ein gesperrtes Textfeld C und Textfeld D. Fälle:
  - `springt ins nächste Textfeld`: `fireEvent.keyDown(A, {key:'Enter'})` gibt `false` zurück (preventDefault), und `document.activeElement === B`.
  - `überspringt Knopf, datetime-local und gesperrte Felder`: Enter in B setzt den Fokus auf D.
  - `letztes Feld im form wird nicht verhindert`: Enter in D im Form gibt `true` zurück, und der Fokus bleibt auf D.
  - `letztes Feld ohne form wird verhindert und verlassen`: Enter in D im div gibt `false` zurück, danach ist `document.activeElement !== D`.
  - `Komposition tut nichts`: `fireEvent.keyDown(A, {key:'Enter', isComposing:true})` und `{key:'Enter', keyCode:229}` geben jeweils `true` zurück, und der Fokus bleibt auf A.
  - `Zusatztaste tut nichts`: `{key:'Enter', shiftKey:true}` gibt `true` zurück.
  - `andere Taste tut nichts`: `{key:'a'}` gibt `true` zurück.
  - `select und textarea werden ignoriert`: Enter in einem `<select>` oder `<textarea>` im Container gibt `true` zurück.

- [ ] **Step 2: Tests ausführen und Scheitern sehen**

  Run: `npx vitest run src/components/eingabetaste.dom.test.tsx`
  Expected: FAIL, Modul `./eingabetaste` nicht gefunden.

- [ ] **Step 3: `weiterMitEingabetaste` implementieren**

  Textartig ist `input:not([type])` oder ein `input` vom Typ `text|search|email|tel|password|url`. Ablauf:
  1. Return ohne Wirkung, wenn: `key !== 'Enter'`, `defaultPrevented`, `nativeEvent.isComposing` oder `keyCode === 229`, eine Zusatztaste gedrückt ist, oder das Ziel kein textartiges `HTMLInputElement` ist.
  2. Kandidaten sind die textartigen Felder in `e.currentTarget` in DOM-Reihenfolge, ohne `disabled` und `readOnly`.
  3. Gibt es ein nächstes Feld: `preventDefault()` und `focus()`.
  4. Sonst, wenn `feld.form === null`: `preventDefault()` und `blur()`.
  5. Sonst nichts tun.

  Der Kopfkommentar erklärt drei Dinge:
  - warum kein `requestSubmit` (es umginge einen gesperrten Standardknopf);
  - warum Delegation (an mehreren Stellen stehen rohe `<input>`);
  - warum es am iPhone-Ziffernblock nicht wirkt (dort gibt es keine Return-Taste).

- [ ] **Step 4: Tests ausführen und Bestehen sehen**

  Run: `npx vitest run src/components/eingabetaste.dom.test.tsx`
  Expected: PASS

- [ ] **Step 5: Failing Tests für die Feldkomponenten und die Kasse schreiben**
  - `Geldfeld.dom.test.tsx`:
    - `ohne enterKeyHint kein Attribut`: `expect(input).not.toHaveAttribute('enterkeyhint')`.
    - `reicht enterKeyHint durch`: mit `enterKeyHint="next"` gilt `toHaveAttribute('enterkeyhint','next')`.
  - `Ganzzahlfeld.dom.test.tsx`: dieselben zwei Fälle.
  - `Bezahlen.dom.test.tsx`: `Kasse bleibt ohne Eingabetastenhinweis`. Im Feld „Gegeben“ steht kein `enterkeyhint`, und `fireEvent.keyDown(feld,{key:'Enter'})` gibt `true` zurück.
  - `Bonbereich.dom.test.tsx`: derselbe Fall für das Mengenfeld.

- [ ] **Step 6: Tests ausführen und Scheitern sehen** (nur die beiden „reicht durch“-Fälle scheitern)

  Run: `npx vitest run src/components/Geldfeld.dom.test.tsx src/components/Ganzzahlfeld.dom.test.tsx src/kasse/Bezahlen.dom.test.tsx src/kasse/Bonbereich.dom.test.tsx`
  Expected: FAIL in „reicht enterKeyHint durch“. Die Kassenfälle sind grün; sie sind Wächter.

- [ ] **Step 7: Prop `enterKeyHint?: Eingabetastenhinweis` in beiden Komponenten ergänzen**

  Der Wert geht unverändert an das `<input>`. `undefined` lässt das Attribut weg. Das Prop bekommt einen JSDoc-Satz im Stil der Datei.

- [ ] **Step 8: Tests ausführen und Bestehen sehen**

  Run: wie Step 6.
  Expected: PASS

- [ ] **Step 9: Commit**

  ```bash
  git add src/components/eingabetaste.ts src/components/eingabetaste.dom.test.tsx src/components/Geldfeld.tsx src/components/Ganzzahlfeld.tsx src/components/*.dom.test.tsx src/kasse/Bezahlen.dom.test.tsx src/kasse/Bonbereich.dom.test.tsx
  git commit -m "feat(eingabe): move on with the enter key to the next text field, spec 3.50"
  ```

---

### Task 2: Abschlussseite (drei Dialoge und „Geld zählen“)

**Files:**
- Modify: `src/pages/Abschluss.tsx`
  - Anfangsgeld-`<form>`: um 1758
  - Bargeld-`<form>`: um 1819
  - Tresor-`<form>`: um 1973
  - Abschnitt „Geld zählen“: `<section>` um 1347, Zählfelder um 1373, Wechselgeld-Geldfeld um 1413, Bezeichnung um 1501
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `weiterMitEingabetaste`, Prop `enterKeyHint` (Task 1)

- [ ] **Step 1: Failing Tests schreiben**
  - `Enter im Betrag springt in den Kommentar und bucht nicht`: Bargeld-Dialog öffnen, „Geld eingelegt“ wählen, Betrag „5“ eintragen, Enter im Betrag. Erwartet: `document.activeElement` ist das Kommentarfeld, `bucheBargeld` wurde nicht gerufen, und der Betrag trägt `enterkeyhint="next"`, das Kommentarfeld `enterkeyhint="go"`.
  - `Enter im Betrag des Tresors springt in die Bemerkung`: dasselbe für den Tresor-Dialog.
  - `Anfangsgeld trägt go`: Das Feld „Anfangsgeld (gezählt)“ hat `enterkeyhint="go"`.
  - `Enter in der Zählung springt weiter und rechnet nie ab`:
    - Enter im ersten Zählfeld setzt den Fokus auf das zweite.
    - Enter im Feld „Bezeichnung (optional)“ (dem letzten textartigen Feld des Abschnitts) gibt `false` zurück, und die Rückfrage bzw. Buchung der Abrechnung wird nicht ausgelöst.
    - Alle Zählfelder tragen `enterkeyhint="next"`, die Bezeichnung `enterkeyhint="done"`.

- [ ] **Step 2: Tests ausführen und Scheitern sehen**

  Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`
  Expected: FAIL in den vier neuen Fällen.

- [ ] **Step 3: Handler anhängen und Hinweise setzen**
  - `onKeyDown={weiterMitEingabetaste}` an die drei `<form>` und an die `<section>` „Geld zählen“.
  - Hinweise:
    - Bargeld: Betrag `next`, Kommentar `go`
    - Tresor: Betrag `next`, Bemerkung `go`
    - Anfangsgeld: `go`
    - Zählfelder und Wechselgeld: `next`
    - Bezeichnung: `done`
  - Rohe `<input>` bekommen das Attribut `enterKeyHint` direkt.

- [ ] **Step 4: Tests ausführen und Bestehen sehen**

  Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`
  Expected: PASS, auch alle bestehenden Fälle.

- [ ] **Step 5: Commit**

  ```bash
  git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
  git commit -m "feat(abschluss): enter moves from amount to comment instead of booking, spec 3.50"
  ```

---

### Task 3: Übrige Masken

**Files und Hinweise:**

| Datei | Container | Hinweise |
|---|---|---|
| `src/abschluss/Abschlussdetail.tsx` | `<form>` um 162 | Betrag (Geldfeld um 193) `go` |
| `src/pages/verwaltung/Artikel.tsx` | `<form>` um 1035 | Textfelder und Zahlenfelder `next`, das letzte textartige Feld `go` |
| `src/einkauf/kassenzettel/GetraenkNeuDialog.tsx` | `<form>` um 132 | `next`, das letzte textartige Feld `go` |
| `src/pages/verwaltung/Zaehlung.tsx` | Listencontainer um 679 bzw. 776 | `next`, das letzte `done` |
| `src/inventur/Zaehlvorlage.tsx` | Listencontainer (Feld um 87) | `next`, das letzte `done` |
| `src/pages/verwaltung/EinkaufNeu.tsx` | Maskencontainer (Kommentar 792) | `next`, das letzte `done` |
| `src/einkauf/kassenzettel/KassenzettelPruefen.tsx` + `ZettelZeile.tsx` | Container in KassenzettelPruefen um 119 | Felder 325/339/348 `next`, das letzte `done` |
| `src/pages/verwaltung/PreislisteDetail.tsx` | Abschnitt „Festpreis hinzufügen“ um 194 | Preis `done` |

„Das letzte“ heißt das letzte textartige Feld des Containers in DOM-Reihenfolge. Wo die Anzahl der Zeilen wechselt (Listen), trägt jedes Feld `next`. Eine Ausnahme ist nur nötig, wenn ein Container genau ein festes Schlussfeld hat; sonst genügt `next` überall, und der Handler verlässt am Ende das Feld. Die Begründungen gegen ein `<form>` (`EinkaufNeu.tsx:792-794`, `Zaehlung.tsx:776`, `Zaehlvorlage.tsx:28-30`, `KassenzettelPruefen.tsx:119`) bleiben, und es kommt **kein** `<form>` hinzu.

- [ ] **Step 1: Failing Tests schreiben**, je Datei ein Fall in der vorhandenen `*.dom.test.tsx`:
  - `Enter springt ins nächste Feld`: Fokus vom ersten auf das zweite textartige Feld.
  - Ohne `<form>`: `Enter im letzten Feld speichert nicht`. Der Rückruf für Speichern, Buchen bzw. Hinzufügen der Seite wird nicht gerufen, und `keyDown` gibt `false` zurück.
  - Mit `<form>`: `Enter im letzten Feld wird nicht verhindert`, `keyDown` gibt `true` zurück.

  Hat eine Datei keinen dom-Test, wird der Fall im nächstgelegenen Test der Elternseite geschrieben. Für `ZettelZeile` ist das `KassenzettelPruefen.dom.test.tsx`.

- [ ] **Step 2: Tests ausführen und Scheitern sehen**

  Run: `npx vitest run src/abschluss src/pages/verwaltung src/einkauf src/inventur`
  Expected: FAIL in den neuen Fällen.

- [ ] **Step 3: Handler anhängen und Hinweise setzen**, wie in der Tabelle.

- [ ] **Step 4: Tests ausführen und Bestehen sehen**

  Run: wie Step 2.
  Expected: PASS

- [ ] **Step 5: Commit**

  ```bash
  git add -A src
  git commit -m "feat(eingabe): enter moves between fields in counting, purchase and price masks, spec 3.50"
  ```

---

### Task 4: Tresorzeitpunkt immer sichtbar

**Files:**
- Modify: `src/pages/Abschluss.tsx`
  - `Tresorentwurf` mit Kommentar: um 180-198
  - `neuerTresorentwurf`: um 242
  - `liegtVorDerPeriode`: um 472
  - `tresorBuchen`: um 820-865
  - Tresor-Dialog: um 1995-2062
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `alsEingabewert(wert: Zeitpunkt): string` und `geraetezeitJetzt(): string` aus `src/lib/datetime.ts`
- Produces: `Tresorentwurf` ohne `frueher`, mit `uebergebenAm: string` und `vorbelegt: string`

- [ ] **Step 1: Failing Tests schreiben**, mit `vi.useFakeTimers({ toFake: ['Date'] })` und `vi.setSystemTime(new Date('2026-12-01T18:30:00Z'))`, also 19:30 in Berlin. Nur `Date` faken, sonst hängen die `findBy`-Wartezeiten:
  - `Zeitfeld steht sofort da, vorbelegt mit jetzt`: Nach dem Öffnen hat das Feld „Übergeben am“ den Wert `2026-12-01T19:30`. Die Knöpfe „Jetzt“ und „Früher übergeben“ gibt es nicht. Darunter steht der Satz „Unverändert gilt die Uhrzeit beim Buchen.“.
  - `unverändert schickt null`: Betrag „300“, Bemerkung „abends“, absenden. `bucheBargeld` bekommt `uebergebenAm: null`.
  - `lange offen und unverändert schickt null`: Nach dem Öffnen `vi.setSystemTime` um 2 Stunden vorstellen, dann absenden. Erwartet: `uebergebenAm: null`.
  - `geändert schickt den Wert`: auf `2026-12-01T17:00` setzen. `uebergebenAm: '2026-12-01T17:00'`.
  - `zurückgestellt gilt als unverändert`: erst `17:00`, dann wieder `19:30`. Erwartet: `null`.
  - `geleert ist ein Fehler`: Wert `''`. Der Satz „Bitte eintragen, wann das Geld in den Tresor kam.“ erscheint, und `bucheBargeld` wird nicht gerufen.
  - `Warnkasten nur bei geändertem Zeitpunkt vor dem Zeitraum`: Liegt der Zeitraumbeginn nach der Vorbelegung, aber der Wert ist unverändert, gibt es keinen Kasten. Geändert auf vor den Beginn: Kasten „Dieser Zeitpunkt liegt vor der letzten Abrechnung“.
  - Die bisherigen Fälle zum Umschalter (um Zeile 803, 822, 839 der Testdatei) werden auf das neue Verhalten umgeschrieben oder entfallen. Zusicherungen, die weiter gelten (Warnkasten, Nachtrag), bleiben über die neuen Fälle abgedeckt.

- [ ] **Step 2: Tests ausführen und Scheitern sehen**

  Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`
  Expected: FAIL in den neuen Fällen.

- [ ] **Step 3: Umbauen**
  - `neuerTresorentwurf()` setzt `uebergebenAm` und `vorbelegt` auf `alsEingabewert(geraetezeitJetzt())`.
  - `const zeitGeaendert = tresor !== null && tresor.uebergebenAm.slice(0, 16) !== tresor.vorbelegt`
  - Leer ergibt den Fehler wie bisher, jetzt unabhängig von `frueher`.
  - Gesendet wird `uebergebenAm: zeitGeaendert ? tresor.uebergebenAm : null`.
  - `liegtVorDerPeriode` setzt `zeitGeaendert` an die Stelle von `tresor.frueher`.
  - Der Umschalter entfällt. Das Feld „Übergeben am“ steht immer da, **hinter** der Bemerkung. Darunter steht der Satz `Unverändert gilt die Uhrzeit beim Buchen.` als `<p>`, und das Feld verweist per `aria-describedby` darauf.
  - Den Kommentar am `Tresorentwurf` auf das neue Verhalten umschreiben, umlautfrei.

- [ ] **Step 4: Tests ausführen und Bestehen sehen**

  Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`
  Expected: PASS

- [ ] **Step 5: Commit**

  ```bash
  git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
  git commit -m "feat(abschluss): show the tresor time field from the start, prefilled with now, spec 3.50"
  ```

---

### Task 5: Spezifikation, Hilfe, Verfahrensdokumentation

**Files:**
- Modify: `spezifikation_scheunenkasse.md`
  - Zeile 3 auf `Version 3.50 (verbindliche Anforderungsquelle)`
  - neue Zeile `Änderung 3.50: …` über 3.49
  - F-57: der Satz zum Umschalter
- Modify: `src/hilfe/inhalt.tsx`
  - Schritt „Geld in den Tresor geben“ um 726-731
  - Nachtragen um 774-778
- Modify: `docs/verfahrensdokumentation.md`
  - um 261 und 265 („Jetzt" bestätigen, „Früher …")
  - eine neue Zeile in der Versionstabelle nach dem Muster der vorhandenen
- Test: `src/hilfe/inhalt.test.tsx` (falls er die alten Wörter zitiert)

- [ ] **Step 1: Änderung 3.50 schreiben**, im Stil der Zeilen 5 bis 13. Inhalt:
  - Anlass: Testernotiz vom 01.12.2026, „Entertasten fehlen“, „Geld in den Tresor geben … Datum … (Pflicht)“; vom Projektinhaber am 01.12.2026 beauftragt.
  - Die Regel der Eingabetaste: Sprung, Absenden nur am letzten Feld eines `<form>`, ohne `<form>` nie absenden, die Liste der Masken, Kasse ausgenommen.
  - Die ehrliche Grenze am iPhone-Ziffernblock.
  - Tresor: Feld immer sichtbar, vorbelegt; unverändert entscheidet der Server (F-57 unverändert); leer ist ein Fehler; Warnkasten nur bei geändertem Zeitpunkt.
  - Schluss: „Keine Migration, keine Änderung an Rechten, kein Redeploy von `kassenzettel-lesen` oder `mail-versand`.“

  Dazu F-57 nachziehen: „Jetzt“ / „Früher übergeben“ wird zu „Feld ‚Übergeben am‘, vorbelegt mit jetzt“.

- [ ] **Step 2: Hilfe umschreiben**
  - Der Schritt lautet: „„Geld in den Tresor geben“ → den „Betrag“ eintragen, bei Bedarf eine „Bemerkung (freiwillig)“; „Übergeben am“ steht schon auf jetzt, nur ändern, wenn das Geld früher in den Tresor kam, dann auf „In den Tresor geben“ tippen.“
  - Der Abschnitt zum Nachtragen nennt das Feld statt des Knopfes.
  - Die „Bemerkung (freiwillig)“ bleibt hier; Teil 2 macht daraus „Kommentar (Pflicht)“.

- [ ] **Step 3: Verfahrensdokumentation nachziehen**, die zwei Stellen und die Versionszeile.

- [ ] **Step 4: Alle Prüfungen ausführen**

  Run: `npm run typecheck && npm run lint && npm test && npm run text:woerter && npm run text:umlaute && npm run test:tools && npm run links:sichtbar`
  Expected: alles grün.

- [ ] **Step 5: Commit**

  ```bash
  git add spezifikation_scheunenkasse.md src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx docs/verfahrensdokumentation.md
  git commit -m "docs(spec): 3.50 enter key moves on, tresor time always visible"
  ```

---

## Nach den Tasks (nicht Teil der Implementer-Aufträge)

- Review-Agenten über den ganzen Branch, danach den PR öffnen.
- **Gerätetest** auf der Netlify-Vorschau (baut gegen dev), Android und iPhone:
  - Return im Bargeld-Dialog: Sprung bzw. Absenden.
  - Ist „Buchen“ bei offener Tastatur sichtbar?
  - Zeitfeld im Tresor.
- **Bedingte Folgeaufgabe:** Liegt „Buchen“ am Gerät unter der Tastatur, kommt vor dem Merge der Opt-in `tastaturfest` an `src/components/Dialog.tsx`. Er begrenzt über `visualViewport` die Höhe und lässt scrollen. Das Knopfpaar der drei Abschluss-Dialoge steht dann `sticky bottom-0 bg-flaeche`. Dafür wird ein eigener kleiner Plan geschrieben, sobald die Messung vorliegt.
