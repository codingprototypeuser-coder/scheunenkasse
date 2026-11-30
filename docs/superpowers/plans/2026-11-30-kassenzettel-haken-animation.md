# Kassenzettel: Haken und Leseanimation – Bauplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Spez 3.42 umsetzen: Animation beim Lesen, grüne Haken bei Geschäft, Datum und vom Bon übernommenen Getränkezeilen, vorbelegte Suche in „Getränk wählen“.

**Architecture:** Reine Oberflächenänderung in `src/einkauf/kassenzettel/` plus eine CSS-Regel in `src/index.css`. Zwei neue reine Funktionen (`vomZettelUebernommen` in `pruefen.ts`, `suchwortAusZeile` in `zuordnung.ts`) tragen die Regeln, die Komponenten zeigen nur an.

**Tech Stack:** React 19, TypeScript, Tailwind 4, Vitest (`*.dom.test.tsx` unter jsdom, `*.test.ts` unter node).

**Spec:** `docs/superpowers/specs/2026-11-30-kassenzettel-haken-animation-design.md`, Spezifikation Änderung 3.42.

## Global Constraints

- Keine Migration, keine Rechte, keine Änderung an `supabase/functions/` oder `src/lib/kassenzettelki.ts`.
- Keine neue Abhängigkeit, keine Bilddatei, kein `style`-Attribut, kein Inline-Skript (CSP `script-src 'self'`).
- Schichtung: `src/einkauf/kassenzettel/` importiert nur `components/`, `lib/` und Geschwister.
- Bildschirmtexte mit Umlauten und richtigen Anführungszeichen, ohne Gedankenstriche; Kommentare ohne Umlaute (`npm run text:umlaute`, `text:woerter`).
- Grüner Haken = vorhandenes `<Hakensymbol />` (`text-erfolg`, `aria-hidden`); Farbe trägt nie allein: daneben ein nur hörbarer Text (`sr-only`).
- Keyframes als eigenes CSS in `src/index.css`, nicht als Tailwind-Variante; unter `@media (prefers-reduced-motion: reduce)` ohne Bewegung.

## Review Focus

1. Ein gemerktes Getränk, dessen Zeile „unsicher gelesen“ trägt, darf keinen Haken zeigen (Task 3, Test `kein Haken mit Lesemarke`).
2. Wer Anzahl oder Preis ändert, verliert den Haken; wer zurückändert, bekommt ihn wieder (Task 3, Test `Haken folgt den Feldern`).
3. Geschäft geändert und wieder auf dasselbe zurück: kein Haken mehr, denn die Wahl ist dann von Hand (Task 2, Test `Haken weg nach Änderung`).
4. Bonzeile nur aus Ziffern oder Abkürzungen, die nichts finden: Suche leer, Vorschläge stehen wie bisher (Task 4, Test `kein Treffer, leere Suche`).
5. Lesen scheitert (Fehler, leer, mehrere Bons): Animation weg (Task 1, Test `Animation nur waehrend des Lesens`).

---

### Task 1: Leseanimation

**Files:**
- Create: `src/einkauf/kassenzettel/Leseanimation.tsx`
- Modify: `src/einkauf/kassenzettel/KassenzettelErfassung.tsx` (Zweig `default` im `switch`, über `<Fortschrittssatz>`)
- Modify: `src/index.css` (Klasse `.lesestreifen`, Keyframes `lesestreifen`, Reduced-Motion-Regel)
- Test: `src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`, `src/einkauf/kassenzettel/leseanimation.test.ts`

**Interfaces:** Produces `export function Leseanimation(): JSX.Element` (Wurzel mit `aria-hidden="true"` und Klasse `leseanimation`).

- [ ] **Step 1: Tests schreiben.** In `KassenzettelErfassung.dom.test.tsx`: `Animation nur waehrend des Lesens`: während der Phase `ki` (Leser hängt) ist `container.querySelector('.leseanimation')` vorhanden und `aria-hidden="true"`; nach Prüfung, Fehler, „leer“ und „mehrere Bons“ ist es `null`. In `leseanimation.test.ts` (node): `src/index.css` enthält `@keyframes lesestreifen` und innerhalb eines `@media (prefers-reduced-motion: reduce)`-Blocks `.lesestreifen` mit `animation: none`.
- [ ] **Step 2:** `npx vitest run src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx src/einkauf/kassenzettel/leseanimation.test.ts` → FAIL.
- [ ] **Step 3: Bauen.** Ein relativer Kasten etwa 64 × 88 px: Kassenzettel als inline SVG (Fläche `fill-flaeche`, Rand `stroke-rand`, drei bis fünf Zeilen `stroke-text-schwach`, gezackte Unterkante), darüber ein absolut positionierter Streifen `.lesestreifen` (`bg-primaer/25`, volle Breite, 6 px hoch), der per Keyframes `top` von 6 % nach 88 % und zurück läuft, 1,6 s, `ease-in-out`, endlos. In `KassenzettelErfassung` vor dem `aria-busy`-Block rendern.
- [ ] **Step 4:** Tests von Step 2 → PASS.
- [ ] **Step 5:** Commit `feat(kassenzettel): show an animation while the receipt is read`.

### Task 2: Haken bei Geschäft und Datum

**Files:**
- Modify: `src/einkauf/kassenzettel/KassenzettelPruefen.tsx:125-195`
- Test: `src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx` (vorhandene Erwartungen an die sichtbaren Sätze anpassen)

**Interfaces:** keine neuen.

- [ ] **Step 1: Tests.** `Haken beim erkannten Geschaeft`: mit `lieferantAusKopf` steht in der Zeile des Felds ein `svg.text-erfolg`; der Satz „Erkannt am Kassenzettel.“ (und „aus dem Kopf erkannt“) ist im DOM, trägt `sr-only` und bleibt per `aria-describedby` mit dem Feld verbunden (`getByLabelText('Geschäft')` hat Beschreibung „Erkannt am Kassenzettel.“). `Haken weg nach Änderung`: Wahl auf ein anderes Geschäft und zurück → kein `svg.text-erfolg` am Feld, Knopf „Geschäft neu anlegen“ da. `Hinweise bleiben sichtbar`: „Dieses Geschäft gibt es noch nicht.“ ohne `sr-only`, kein Haken. `Haken beim Datum vom Zettel`: neben dem Datumsfeld `svg.text-erfolg`, „vom Zettel“ mit `sr-only`; nach Änderung des Datums beides weg.
- [ ] **Step 2:** `npx vitest run src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx` → FAIL.
- [ ] **Step 3: Bauen.** Haken in die Zeile mit `select` (neben Knopf/Feld) bzw. rechts neben das Datumsfeld, nur bei `zustand.lieferantAusKopf` bzw. `zustand.datumVomZettel`. Der Satz unter dem Feld bekommt `sr-only`, wenn er eine Bestätigung ist (`lieferantAusKopf`), sonst bleibt er sichtbar wie heute. Den Kommentar zu `items-start` nachziehen.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit `feat(kassenzettel): mark shop and date from the receipt with a check`.

### Task 3: Haken an der Getränkezeile

**Files:**
- Modify: `src/einkauf/kassenzettel/pruefen.ts` (neue Funktion, `startWahl` nutzt den gemeinsamen Startwert)
- Modify: `src/einkauf/kassenzettel/ZettelZeile.tsx:64-79`
- Test: `src/einkauf/kassenzettel/pruefen.test.ts`, `src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx` (Erwartungen Zeile 82/114 anpassen)

**Interfaces:** Produces `export function vomZettelUebernommen(wahl: ZeilenWahl, posten: ZettelPosten): boolean`.

- [ ] **Step 1: Tests in `pruefen.test.ts`.** Wahr nur, wenn alle gelten: `herkunft === 'gemerkt'`, `artikelId !== null`, nicht weggelassen, `posten.marken` leer, `einheitVonHand` false, `leseGanzzahl(anzahlText)` gleich der Startanzahl und `leseGeldfeld(preisText)` gleich dem Startpreis in Cent (Start wie `startWahl`: Menge, sonst 1 × Betrag). Fälle: alles erfüllt → true; `herkunft 'hand'` → false; weggelassen → false; `kein Haken mit Lesemarke` (`['ki_unsicher']`, `['menge_passt_nicht']`) → false; `einheitVonHand` → false; `Haken folgt den Feldern`: Anzahl „3“ → false, zurück auf „2“ → true; Preis „1,55“ und „1.55“ gelten als gleich, wenn `leseGeldfeld` beide annimmt.
- [ ] **Step 2: DOM-Tests in `ZettelZeile.dom.test.tsx`.** Gemerkte, sichere Zeile: `svg.text-erfolg` steht im Element mit dem Getränkenamen (rechts davon), dazu nur hörbar „vom Kassenzettel übernommen“; das Statuswort „Erkannt“ steht ohne Haken davor. Von Hand gewählte Zeile: „Erkannt“, kein `svg.text-erfolg`.
- [ ] **Step 3:** `npx vitest run src/einkauf/kassenzettel/pruefen.test.ts src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx` → FAIL.
- [ ] **Step 4: Bauen.** Startwerte aus `startWahl` in eine Hilfsfunktion ziehen und in `vomZettelUebernommen` wiederverwenden. In `ZettelZeile` den Haken am Statuswort entfernen (Kommentar zu N-16 anpassen) und hinter den Getränkenamen setzen, wenn `wahl !== null && vomZettelUebernommen(wahl, posten)`.
- [ ] **Step 5:** → PASS, dazu `npx vitest run src/einkauf/kassenzettel` grün.
- [ ] **Step 6:** Commit `feat(kassenzettel): check mark only for drinks taken over from the receipt`.

### Task 4: Vorbelegte Suche

**Files:**
- Modify: `src/einkauf/kassenzettel/zuordnung.ts` (neue Funktion)
- Modify: `src/einkauf/kassenzettel/GetraenkWahl.tsx` (Anfangswert von `suche`, Kommentar „jede Oeffnung beginnt mit leerer Suche“ nachziehen)
- Test: `src/einkauf/kassenzettel/zuordnung.test.ts`, `src/einkauf/kassenzettel/GetraenkWahl.dom.test.tsx`

**Interfaces:** Produces `export function suchwortAusZeile(text: string, getraenke: readonly ZettelGetraenk[]): string` (leer = keine Vorbelegung).

- [ ] **Step 1: Tests in `zuordnung.test.ts`.** Getränke „Carlsberg 0,5 l“, „Carlsberg alkoholfrei 0,5 l“ (aktiv), „Pils 0,5 l“: „Carlsberg AF 0 0% 0.5“ → „Carlsberg“; „24224 1 Carlsberg AF“ → „Carlsberg“; „KROMB.PILS 0,5“ → „“ (erstes Wort „KROMB“ findet nichts; es wird kein späteres Wort probiert); `kein Treffer, leere Suche`: „0,08 Pfand“ ohne passendes Getränk → „“; nur inaktive Treffer → „“; „AF 0,5“ (unter drei Buchstaben) → „“.
- [ ] **Step 2: DOM-Test.** `GetraenkWahl` mit `zetteltext="Carlsberg AF 0 0% 0.5"`: Feld „Suchen“ hat den Wert „Carlsberg“, die Liste zeigt beide Carlsberg, nicht „Pils“; Feld leeren → alle aktiven Getränke und Vorschläge wie bisher. Wiederöffnen beginnt wieder mit „Carlsberg“.
- [ ] **Step 3:** `npx vitest run src/einkauf/kassenzettel/zuordnung.test.ts src/einkauf/kassenzettel/GetraenkWahl.dom.test.tsx` → FAIL.
- [ ] **Step 4: Bauen.** Wörter: `text.split(/[^\p{L}\p{N}]+/u)`, das erste mit `/^\p{L}{3,}$/u`; zurück nur, wenn ein aktives Getränk `enthaeltAlle(artikelName(g.bezeichnung, g.groesse), suchwoerter(wort))` erfüllt. In `Inhalt` `useState(() => suchwortAusZeile(zetteltext, getraenke))`.
- [ ] **Step 5:** → PASS.
- [ ] **Step 6:** Commit `feat(kassenzettel): open the drink search with a word from the receipt`.

### Task 5: Hilfe, Gesamtprüfung, PR

**Files:**
- Modify: `src/hilfe/inhalt.tsx:1110-1119` (statt „darunter steht „Erkannt am Kassenzettel.““: grüner Haken neben Geschäft und Datum; neuer Punkt: grüner Haken an einer Zeile heißt „vom Kassenzettel übernommen“, nur bei gemerkten, sicher gelesenen Zeilen; „Getränk wählen“ beginnt mit einem Wort aus der Zeile)
- Test: `src/hilfe/inhalt.test.tsx` (falls er den alten Satz prüft)

- [ ] **Step 1:** Hilfe umschreiben, Tests anpassen.
- [ ] **Step 2: Volle Prüfung:** `npm run typecheck && npm run lint && npx vitest run && npm run test:tools && npm run build && npm run texterkennung:build && npm run text:woerter && npm run text:umlaute` → alles grün.
- [ ] **Step 3: Browser:** lokale App gegen dev, „Einkauf erfassen“, Prüfansicht ansehen (Animation, Haken, Suche); ohne Anmeldung per Vorflug, mit Anmeldung nur, wenn der Projektinhaber den Tab übergibt.
- [ ] **Step 4:** Commit, Push, PR.
