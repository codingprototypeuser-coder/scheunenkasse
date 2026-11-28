# Kassenzettel-Vorlagen je Geschäft Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kassenzettel vom Getränkehaus Friesack und vom Getränkeland Friesack werden nach einer Vorlage je Geschäft gelesen, mit Pfand je Getränk, richtiger Endsumme, `davon`-Probe, Lieferant und Datum aus dem Zettel. Vor dem Übernehmen warnt ein weicher Hinweis, wenn derselbe Einkauf schon erfasst scheint. Die allgemeine Lesefunktion bleibt der Rückfall.

**Architecture:**
- Eine Vorlage ist ein reines Datenobjekt in `src/einkauf/kassenzettel/vorlagen/`. `erkennung.ts` findet die passende Vorlage, `vorlagenleser.ts` wendet sie an und liefert einen `GelesenerZettel` wie `leseZettel`.
- `wahl.ts` entscheidet zwischen Vorlage und allgemeiner Lesefunktion. `KassenzettelErfassung` ruft die Wahl in beiden Leseläufen statt `leseZettel`.
- Lieferant und Namensvorschlag kommen aus `vorlage.name`. Die Doppelwarnung fragt über einen neuen Rückruf der Seite `ladeLieferungen` ab.
- Keine Migration, keine Rechte, keine Änderung an `src/lib/` außer Lesezugriffen.

**Tech Stack:** React 19/TypeScript, Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom), Messaufbau `~/dev/scheunenkasse-ocr-spike/ursache/` (Chromium, Playwright), `jiti` aus dem Repo zum Nachparsen.

**Spec:** `docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md` (vom Projektinhaber am 28.11.2026 freigegeben). Er baut auf `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md` und auf `spezifikation_scheunenkasse.md` 3.17 / F-74 auf. Verbindlich daneben: `CLAUDE.md`. Wo dieser Plan vom Entwurf abweicht, steht es unter „Entscheidungen im Plan“; Task 8 trägt sie in Entwurf und Spezifikation nach.

## Global Constraints

- **Branch und Commits:**
  - Gearbeitet wird auf `feat/kassenzettel-vorlagen` (ausgecheckt, nicht wechseln).
  - Conventional Commits auf Englisch. Jede Nachricht endet mit Leerzeile und `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`; im Plan steht das als zweites `-m`.
  - Dateien immer mit Namen hinzufügen. Nie die Fotos und `Scheunen Kasse.pdf` im Wurzelordner, nie `.superpowers/` oder etwas aus `ae_localdocs/`.
- **Umfang (Projektinhaber 28.11.2026):** nur die zwei gemessenen Flaschenbons. Kastenzeilen bekommen keine Zeilenart; eine unbekannte Zeile geht nach `nichtZugeordnet`, und die Wahl entscheidet. Keine Bonnummer, keine Migration, keine Uhrzeit am Einkauf.
- **Werte aus dem Entwurf, wörtlich:**
  - Getränkehaus Friesack: `kennung` `getraenkehaus-friesack`, `name` „Getränkehaus Friesack“. Nummer: USt-ID `DE203465027`, Ziffern `203465027`. Wörter: `getraenkehaus` (auch `getränkehaus`), `hamburger`, `friesack`. Endsumme „Ges.-Summe“; nie Endsumme „Summe Ware“, „Summe Pfand“. davon: „Summe Ware“ (Ware), „Summe Pfand“ (Pfand). Postenende „Summe Ware“.
  - Getränkeland Friesack: `kennung` `getraenkeland-friesack`, `name` „Getränkeland Friesack“. Nummer: Steuernummer `4079/184/00804`, Ziffern `407918400804`. Wörter: `getraenkeland` (auch `getränkeland`), `klessener`, `friesack`. Endsumme „Summe:“. davon: „Ware:“ (Ware), „Pfand:“ (Pfand). Postenende „Summe:“.
  - Kopf für die Erkennung: die Zeilen vor der ersten Zeile mit einem Betrag (`BETRAG` aus `zeile.ts`), höchstens die ersten 20 Zeilen.
  - Passen zwei Vorlagen, gilt keine.
- **Schichtung:**
  - Alles liegt in `src/einkauf/kassenzettel/` (neu: `vorlagen/`). Reine Funktionen, keine Datenbank.
  - `vorlagen/` importiert nur `../typen` per `import type` und seine Geschwister, und eine Vorlage enthält keine Funktion.
  - Die Datenbank kommt nur als Rückruf der Seite herein (`ladeEinkaeufe`, Task 6).
- **Geld:** Cent als Ganzzahl. Am Bildschirm Beträge nur über `<Betrag>`, Datum nur über `formatiereDatum` aus `src/lib/datetime.ts` (Präzedenz `src/pages/verwaltung/Einkauf.tsx:455`).
- **Bildschirmtexte:** unpersönlich, keine U+2013/U+2014, typografische „…“. `npm run text:woerter` und `npm run text:umlaute` laufen grün. Codekommentare umlautfrei, Zitate von Bildschirmsätzen ausgenommen.
- **Daten von außerhalb:**
  - Fotos und ungeschwärzter OCR-Text kommen nie ins Repository, **auch nicht in diesen Plan**.
  - Keine Verkäufernamen, keine TSE-Signaturen, keine Seriennummern. Geschwärzt wird nach Zeilenanker (Task 2), nie durch Nennen des Namens.
- **Kein stiller Fehler** (Anti-Ziel 1): Jede Reparatur und jede Abweichung im Posten trägt eine Lesemarke. Eine Vorlage leitet nie eine Menge ab (`abgeleitet` ist immer `false`).
- **Prüfbefehle:**
  - Einzeln `npx vitest run <pfad>`.
  - Vor jedem Commit `npx tsc -b --noEmit` und `npm run lint`.
  - Am Schluss zusätzlich `npx vitest run`, `npm run test:tools`, `npm run text:woerter` und `npm run text:umlaute`.

### Entscheidungen im Plan (Lücken und Widersprüche im Entwurf)

- **E-P1 Erkennung über Wörter.** Gezählt wird je Wortgruppe; Schreibweisen derselben Gruppe zählen einmal. Eine Vorlage passt über Wörter nur, wenn ihr **erstes** Wort (der Geschäftsname) und mindestens ein weiteres im Kopf stehen.
  - Grund: Mit dem Wortlaut „zwei beliebige“ greift die Getränkeland-Vorlage am Bon der Gebr. Fürstenberg (Baustoffe, Klessener Straße, Friesack). Gemessen am 28.11.2026 über 711 gespeicherte OCR-Texte: wörtlich 1 Fehlgriff, mit E-P1 keiner. Das ist Anti-Ziel 3.
- **E-P2 Leere Vorlage verliert.** Hat das Ergebnis der Vorlage keinen Posten und das allgemeine welche, gilt das allgemeine, auch wenn keines stimmt.
  - Grund: Sonst stünde „Keine Zeilen gefunden“, wo heute Zeilen stehen (Anti-Ziel 2). Das ist dieselbe Regel wie Ruling 20 in `geltenderLauf`.
- **E-P3 Unvollständiger Vorlagenposten.** Fehlt eine Zeilenart der Folge, gehen alle Zeilen des angefangenen Postens nach `nichtZugeordnet`. Es entsteht kein Teilposten, und keine Menge wird abgeleitet.
- **E-P4 Probe im Posten.** Es gilt die Paarregel aus Task 3 mit der neuen Lesemarke `posten_passt_nicht`.
- **E-P5 Lieferant aus der Vorlage.** Ein aktiver Lieferant passt, wenn **jedes** seiner Namenswörter (ab vier Buchstaben, mindestens eines) in der Buchstabenfolge von `vorlage.name` steht. Vorgewählt wird nur bei genau einem Treffer.
  - Grund: Beide Geschäfte heißen „… Friesack“. Mit „irgendein Wort“ träfe „Friesack“ beide Lieferanten oder den falschen.
  - **Mit erkannter Vorlage entfällt der Vorschlag aus dem Kopf.** Ohne Treffer bleibt der Lieferant leer, und „Lieferant neu anlegen“ ist mit `vorlage.name` vorbelegt. Das weicht vom Entwurf §4 ab („ohne Treffer gilt der heutige Vorschlag aus dem Kopf“).
    - Grund, gemessen am 28.11.2026: `lieferantVorschlag` (irgendein Namenswort) wählt für den Kopf des sauberen Getränkehaus-Textes den einzigen Lieferanten „Getränkeland Friesack“, über „14662 Friesack“.
    - Genau das passiert in den ersten Wochen: Ein Geschäft ist als Lieferant angelegt, dann wird der Bon des anderen fotografiert.
    - Ebenso trifft „Getränke Müller“ über „getränke“ in „Getränkehaus …“.
  - Der Hinweis darunter bleibt „aus dem Kopf erkannt“; es kommt kein neuer Bildschirmtext hinzu.
- **E-P6 Echter Getränkeland-Text.** In keinem der vier gespeicherten OCR-Texte des Getränkeland-Fotos steht die Steuernummer, und es stehen dort auch keine zwei Wörter: Der Schatten nimmt den Fuß, und „GETRANKELAND“ kommt ohne Umlaut an.
  - Die Vorlage greift dort also nicht. Erwartet ist genau der heutige Stand: Summe 6,90 stimmt, ein Posten 6,90.
  - Die Vorlage selbst prüfen der synthetische Text und ein direkter Aufruf von `leseMitVorlage` (keine erfundene Menge).
- **E-P7 Doppelwarnung.**
  - Abgefragt wird je Paar (Lieferant, Lieferdatum), und nur bei gewähltem Lieferanten und gültigem Kalendertag. `ladeLieferungen` lässt ein leeres Datum als Filter weg und lieferte sonst alle Einkäufe des Lieferanten.
  - Kein Hinweis bei `uebernommenCent` 0.
- **E-P8 Betrag in Summen- und davon-Zeilen.** Ein „EUR“ oder „€“ am Zeilenende wird vor `zerlegeZeile` abgeschnitten. „Summe: 6,90 EUR“ liest `zerlegeZeile` sonst als `null` (gemessen).
- **E-P9 Dezimalpunkt.** „0.08“ ist keine Reparatur und trägt keine Marke, wie heute in `BETRAG`. „016“ ohne Trenner trägt `komma_eingefuegt`.

## Review Focus

1. **Bon eines anderen Geschäfts in Friesack.** Ein Kopf mit „Klessener Straße 35a“ und „14662 Friesack“, aber ohne „Getränkeland“ (Fürstenberg).
   - Erwartet: keine Vorlage, Ergebnis wie heute.
   - Tests: Task 1 (synthetischer Kopf) und Task 7 (alle vier Fürstenberg-Texte: 0 Vorlagen).
2. **Typische OCR-Abweichungen in den Postenzeilen.** Gemeint sind „0.08“ statt „0,08“, „016“ statt „0,16“, „NT“/„nt“/„Nr“ statt „N1“ und ein Störwort vorn („Si“, „bi“, „-“).
   - Erwartet: derselbe Posten. Nur „016“ trägt `komma_eingefuegt`, der Dezimalpunkt nichts.
   - Tests: Task 1 (Zeilenarten) und Task 3.
3. **Zwei Getränke auf einem Getränkehaus-Bon.**
   - Erwartet: Jedes Pfand gehört zu seinem eigenen Warenposten (`gehoertZu` 0 und 2), Summe 7,40.
   - Test: Task 3.
4. **Eine Flaschenzeile, deren Ware + Pfand nicht das Gesamt ergibt** (gemessen: „310 0.16 3,40“, „310 0.16 3,28“).
   - Erwartet: Die zueinander passenden Werte gewinnen, und die Zeile trägt eine Lesemarke. Die Abweichung steht sichtbar da.
   - Test: Task 3, Fälle A bis F.
5. **Getränkeland mit verschatteter Menge** („30 0,08 1% 6,90“ statt „5x 1,30 0,08 19% 6,90“).
   - Erwartet: keine Menge 30 und keine abgeleitete Menge. Die Zeile steht unter `nichtZugeordnet`, und die Wahl liefert den heutigen Stand (6,90 stimmt).
   - Tests: Task 3 und Task 4.

## Dateien

| Datei | Aufgabe |
| --- | --- |
| `src/einkauf/kassenzettel/typen.ts` | `Vorlage`, `Zeilenart`, `GelesenerZettel.vorlage`, Lesemarke `posten_passt_nicht`, `ZettelEinkauf` |
| `src/einkauf/kassenzettel/vorlagen/muster.ts` (neu) | geteilte Musterstücke der Zeilenarten |
| `src/einkauf/kassenzettel/vorlagen/getraenkehaus-friesack.ts`, `getraenkeland-friesack.ts` (neu) | die zwei Vorlagen |
| `src/einkauf/kassenzettel/vorlagen/index.ts` (neu), `index.test.ts` (neu) | Liste, Nachschlagen, Datenregeln |
| `src/einkauf/kassenzettel/erkennung.ts` (neu), `erkennung.test.ts` (neu) | `erkenneVorlage` |
| `src/einkauf/kassenzettel/vorlagenleser.ts` (neu), `vorlagenleser.test.ts` (neu) | `leseMitVorlage` |
| `src/einkauf/kassenzettel/wahl.ts` (neu), `wahl.test.ts` (neu) | `leseZettelMitVorlagen`, `waehleErgebnis` |
| `src/einkauf/kassenzettel/zeile.ts`, `lesen.ts`, `lieferant.ts`, `proben.ts`, `pruefen.ts` | Hilfen exportieren, `vorlage: null`, `stimmtStreng`, Lieferant aus Vorlage |
| `src/einkauf/kassenzettel/fixtures/*.txt` (5 neu), `fixtures/index.ts` | geschwärzte und synthetische Texte |
| `src/einkauf/kassenzettel/KassenzettelErfassung.tsx`, `KassenzettelPruefen.tsx` | Wahl, Namensvorschlag, Doppelwarnung |
| `src/pages/verwaltung/EinkaufNeu.tsx` | Rückruf `ladeEinkaeufe` |
| `spezifikation_scheunenkasse.md`, `CLAUDE.md`, `src/hilfe/inhalt.tsx`, der Entwurf | Nachzug 3.24 |
| `~/dev/scheunenkasse-ocr-spike/ursache/parser/vorlagen-messung.ts` (neu, **außerhalb des Repos**) | Messung Task 7 |

---

### Task 1: Typen, Vorlagen als Daten und Erkennung

**Files:**
- Modify: `src/einkauf/kassenzettel/typen.ts`, `zeile.ts`, `lesen.ts`, `lieferant.ts`, `lesen.test.ts:372-382`, `zeile.test.ts`
- Create: `src/einkauf/kassenzettel/vorlagen/muster.ts`, `vorlagen/getraenkehaus-friesack.ts`, `vorlagen/getraenkeland-friesack.ts`, `vorlagen/index.ts`, `vorlagen/index.test.ts`, `erkennung.ts`, `erkennung.test.ts`

**Interfaces:**
- Produces (`typen.ts`):
  ```ts
  export interface GelesenerZettel { /* wie bisher */ vorlage: string | null }  // kennung oder null (allgemeine Lesefunktion)
  /** Eine Zeilenart eines Vorlagenpostens: ein Ausdruck mit benannten Gruppen, ohne Flag g oder y. */
  export interface Zeilenart { art: 'name' | 'menge' | 'betrag'; muster: RegExp }
  export interface Vorlage {
    kennung: string                                   // ASCII, [a-z0-9-]
    name: string
    erkennung: { nummern: readonly string[]; woerter: readonly (readonly string[])[] }  // woerter[0] = Geschaeftsname
    summe: { woerter: readonly string[]; nie: readonly string[] }                       // Kleinschrift, Vorrangfolge
    davon: { ware: readonly string[]; pfand: readonly string[] }
    posten: readonly Zeilenart[]                       // erste Zeilenart beginnt den Posten
    postenEnde: readonly string[]
    datum: RegExp                                      // Gruppen tag, monat, jahr
  }
  ```
  Benannte Gruppen der Zeilenarten: `name`, `anzahl`, `einzel`, `pfandJe`, `ware`, `pfand`, `gesamt`.
- Produces:
  - `zeile.ts`: `export function traegtBetrag(zeile: string): boolean`. Nicht-globale Kopie von `BETRAG`; `BETRAG` selbst trägt `g`, und `.test` verschöbe `lastIndex`.
  - `lesen.ts`:
    - `export function zeilenAus(text: string): string[]`, Regel 1, die `leseZettel` jetzt selbst benutzt.
    - `export function leseDatum(zeilen: readonly string[]): string | null`, bisher privat.
    - `leseZettel` liefert `vorlage: null`.
  - `lieferant.ts`: `export function buchstabenfolge(zeile: string): string`, bisher privat.
  - `vorlagen/getraenkehaus-friesack.ts`: `export const GETRAENKEHAUS_FRIESACK: Vorlage`; `vorlagen/getraenkeland-friesack.ts`: `export const GETRAENKELAND_FRIESACK: Vorlage`.
  - `vorlagen/index.ts`: `export const VORLAGEN: readonly Vorlage[]` (in dieser Reihenfolge) und `export function vorlageVon(kennung: string): Vorlage | null`.
  - `erkennung.ts`: `export function erkenneVorlage(text: string, vorlagen: readonly Vorlage[] = VORLAGEN): Vorlage | null`.

- [ ] **Step 1: Tests schreiben**
  - `zeile.test.ts`, `traegtBetrag`: „3,10“ wahr, „Datum 27 112026 1616“ falsch, „Datum 27.11.2026“ wahr (der Tag mit Punkt ist ein Betrag „27.11“). Zweimal hintereinander auf derselben Zeile gibt es dasselbe Ergebnis.
  - `lesen.test.ts:373`: Der leere Zettel erwartet zusätzlich `vorlage: null`. Das ist die einzige geänderte Erwartung an `leseZettel`.
  - `vorlagen/index.test.ts`:
    - Kennungen eindeutig und `/^[a-z0-9-]+$/`. `vorlageVon('getraenkehaus-friesack')?.name` ist „Getränkehaus Friesack“, `vorlageVon('unbekannt')` ist `null`.
    - Kein Wert irgendwo im Objekt ist eine Funktion (rekursiver Gang). Kein `RegExp` trägt `g` oder `y`. `posten[0].art` ist `'name'`.
    - Die Gruppen aller Zeilenarten zusammen enthalten `name`, `anzahl`, `einzel`.
    - Je Zeilenart greift das Muster an diesen Zeilen und an keiner anderen Zeilenart derselben Vorlage:
      - Getränkehaus Name: `24224 1 Carlsberg AF 0,0% 0,5 N1`, `Si 24224 1 GCarlsbergAF 0 0% 0.5 NT`, `“ 24224 1 CarlsbergAF 00% 0.5 nt`, `24224 1 CarsbergAF 00% 05 Nr`. Die Gruppe `name` ist „Carlsberg AF 0,0% 0,5“, „GCarlsbergAF 0 0% 0.5“, „CarlsbergAF 00% 0.5“ bzw. „CarsbergAF 00% 05“.
      - Getränkehaus Menge: `2 x 1,55 0,08 A`, `bi 2 x 1,55 0.08 A`, `v 2x 1,55 0.08 a`, jeweils mit `anzahl` „2“, `einzel` „1,55“ und `pfandJe` „0,08“ bzw. „0.08“.
      - Getränkehaus Betrag: `3,10 0,16 3,26`, `- 3.10 016 3,26`, `310 0.16 3,40`.
      - Getränkeland Name: `Becks Blue alkoholfrei 0,5 Flasche`.
      - Getränkeland Betrag: `5x 1,30 0,08 19% 6,90`.
    - Keine Zeilenart greift an `Summe Ware 3,10`, `Ges.-Summe: EUR 3,26`, `30 0,08 1% 6,90`, `5 3.10 0.16 3,0`, `FS Markt ID 0MS00025 Filiale 29 Kasse 1` oder `Datum 27 112026 1616 Beleg 50 Posten 1`.
    - `datum` Getränkehaus liefert 27/11/2026 an `Datum 27 112026 1616 Beleg 50 Posten 1`, `Datum 27.11.2026 16:16` und `Datum 27 11.2026 16 16`.
    - `datum` Getränkeland liefert dasselbe an `27.11.2026 16:23:06 000-0-00-00000`.
  - `erkennung.test.ts` (Texte inline, Zeilen mit `\n`):
    - Nummer irgendwo, auch als letzte Zeile hinter Beträgen: `StNr: 4079/184/00804` ergibt Getränkeland, `Unsere USt-ID DE203465027` ergibt Getränkehaus.
    - Wörter im Kopf: `Getränkehaus Friesack` / `Hamburger Str. 10` / `1,00` ergibt Getränkehaus. Ebenso mit „Getraenkehaus“.
    - **Review Focus 1:** `Gebr. Fürstenberg GmbH` / `Klessener Straße 35a` / `14662 Friesack` / `DachZ Klammer 59,21` ergibt `null`. Ebenso `Hamburger Str. 10` / `14662 Friesack` / `1,00` (zwei Wörter, kein Geschäftsname).
    - Der Kopf endet an der ersten Betragszeile: `1,00` / `Getränkehaus Friesack` / `Hamburger Str. 10` ergibt `null`.
    - Der Kopf hat höchstens 20 Zeilen: 20 Füllzeilen ohne Betrag, danach die zwei Wörter, ergibt `null`.
    - Zwei passende Vorlagen ergeben keine: ein Text mit `DE203465027` **und** `4079/184/00804` ergibt `null`.
    - Keines der sechs bisherigen Fixtures erkennt eine Vorlage.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel`
  Expected: FAIL, weil `erkennung.ts`, `vorlagen/` und `traegtBetrag` fehlen und der leere Zettel `vorlage` nicht trägt.
- [ ] **Step 3: Typen, Exporte und `vorlage: null`** (`typen.ts`, `zeile.ts`, `lesen.ts`, `lieferant.ts`). Ohne Verhaltensänderung an `leseZettel`; `tsc` muss danach grün sein.
- [ ] **Step 4: `vorlagen/muster.ts` und die zwei Vorlagen.** Muster aus `String.raw`, Flags `iu` (Getränkeland-Datum `u`).
  ```ts
  /** Ein Betragsfeld: mit Trenner (Luecke danach erlaubt) oder 3 bis 4 Ziffern ohne; Ziffernartige wie in zeile.ts. */
  export const FELD = String.raw`(?:[0-9OoDlI|!]{1,4}[,.]\s?[0-9OoDlI|!]{2}|[0-9OoDlI|!]{3,4})`
  export const VORN = String.raw`^(?:[^\s\d]{1,3}\s+)?`                // hoechstens ein Stoerwort ohne Ziffer
  export const VORN_OHNE_BUCHSTABEN = String.raw`^(?:[^\p{L}\d\s]{1,3}\s+)?`
  export const HINTEN = String.raw`(?:\s+[^\s\d]{1,2})?\s*$`           // hoechstens ein Steuer- oder Stoerzeichen
  ```
  - Getränkehaus Name: `${VORN}(?:\d{4,6}\s+)?\d{1,3}\s+(?<name>\S.*?)\s+n[1tr]\s*$`
  - Getränkehaus Menge: `${VORN}(?<anzahl>\d{1,3})\s?[x×]\s+(?<einzel>${FELD})\s+(?<pfandJe>${FELD})${HINTEN}`
  - Getränkehaus Betrag: `${VORN}(?<ware>${FELD})\s+(?<pfand>${FELD})\s+(?<gesamt>${FELD})${HINTEN}`
  - Getränkehaus Datum: `/datum\W{0,2}(?<tag>\d{1,2})[.\s]{0,2}(?<monat>\d{1,2})[.\s]{0,2}(?<jahr>20\d{2})(?!\d)/iu`
  - Getränkeland Name: `${VORN_OHNE_BUCHSTABEN}(?<name>\p{L}.*?\d[,.]\d{1,3}\s*l?\s+flasche)\s*$`
  - Getränkeland Betrag: `${VORN}(?<anzahl>\d{1,3})\s?[x×]\s+(?<einzel>${FELD})\s+(?<pfandJe>${FELD})\s+\d{1,2}\s?%\s+(?<gesamt>${FELD})${HINTEN}`
  - Getränkeland Datum: `/(?<!\d)(?<tag>\d{1,2})[.\s]{0,2}(?<monat>\d{1,2})[.\s]{0,2}(?<jahr>20\d{2})\s+\d{1,2}[:.\s]?\d{2}[:.\s]?\d{2}(?!\d)/u`
  - Wörter, Summe, davon und Postenende wie in den Global Constraints, in Kleinschrift. Getränkehaus `summe.woerter` `['ges.-summe']`, `nie` `['summe ware', 'summe pfand']`. Getränkeland `summe.woerter` `['summe:']`, `nie` `[]`.

  Die Zeilenarten und das Getränkehaus-Datum sind am 28.11.2026 im Scratchpad gegen alle gespeicherten Zeilen der beiden Geschäfte geprüft. Das Getränkeland-Datum ist an der sauberen Datumszeile geprüft. Wer ein Muster ändert, prüft die Zeilenart-Tests aus Step 1 erneut.
- [ ] **Step 5: `erkenneVorlage`** (`erkennung.ts`)
  - Zeilen über `zeilenAus`.
  - Nummer: Eine Zeile passt, wenn ihre Ziffern (`replace(/\D/g, '')`) die Nummer **enthalten**.
  - Kopf: `zeilen` bis vor die erste mit `traegtBetrag`, davon höchstens 20.
  - Wörter nach E-P1 über `buchstabenfolge(zeile).includes(schreibweise)`.
  - Genau eine passende Vorlage, sonst `null`.
- [ ] **Step 6: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS, Exit 0. Die bisherigen `leseZettel`-Erwartungen sind unverändert grün.
- [ ] **Step 7: Commit**
  ```bash
  git add src/einkauf/kassenzettel/typen.ts src/einkauf/kassenzettel/zeile.ts src/einkauf/kassenzettel/zeile.test.ts src/einkauf/kassenzettel/lesen.ts src/einkauf/kassenzettel/lesen.test.ts src/einkauf/kassenzettel/lieferant.ts src/einkauf/kassenzettel/vorlagen/muster.ts src/einkauf/kassenzettel/vorlagen/getraenkehaus-friesack.ts src/einkauf/kassenzettel/vorlagen/getraenkeland-friesack.ts src/einkauf/kassenzettel/vorlagen/index.ts src/einkauf/kassenzettel/vorlagen/index.test.ts src/einkauf/kassenzettel/erkennung.ts src/einkauf/kassenzettel/erkennung.test.ts
  git commit -m "feat(kassenzettel): describe two shop templates as data and detect them" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 2: Geschwärzte und synthetische Fixtures

**Files:**
- Create in `src/einkauf/kassenzettel/fixtures/`: `getraenkehaus-app-700.txt`, `getraenkehaus-app-1050.txt`, `getraenkeland-app-1050.txt`, `getraenkehaus-sauber.txt`, `getraenkeland-sauber.txt`
- Modify: `src/einkauf/kassenzettel/fixtures/index.ts`, `src/einkauf/kassenzettel/erkennung.test.ts`

**Interfaces:**
- Consumes: `erkenneVorlage` (Task 1).
- Produces: `FIXTUREN` mit den Schlüsseln `'getraenkehaus-app-700'`, `'getraenkehaus-app-1050'`, `'getraenkeland-app-1050'`, `'getraenkehaus-sauber'` und `'getraenkeland-sauber'`, zusätzlich zu den sechs bisherigen. Der Kopfkommentar von `index.ts` nennt danach elf Texte und die Regeln unten.

- [ ] **Step 1: Echte Texte schwärzen** (Skript im Scratchpad, **nicht** im Repo; der Rohtext wird nie ausgegeben)
  - Quelle: `~/dev/scheunenkasse-ocr-spike/ursache/ergebnis/nutzer28-chromium.jsonl`, Feld `text`, ausgewählt über `foto`, `prep.zuschnitt` `'app'` und `zelle.breite`: `n_getraenkehaus` 700, `n_getraenkehaus` 1050, `n_getraenkeland` 1050.
  - Erste Zeile: `# Quelle: ursache/ergebnis/nutzer28-chromium.jsonl (n_getraenkehaus, Zuschnitt app, 1050 px), geschwärzt am 28.11.2026`, sinngemäß je Datei.
  - Wörtlich bleiben die Zeilen, an denen eine Erwartung hängt, **samt Störwort vorn**:
    - Getränkehaus: die Zeile mit „Datum“, die mit „DE203465027“, die drei Postenzeilen (Name bis Betrag), „Summe Ware“, „Summe Pfand“ und „Ges.-Summe“.
    - Getränkeland: „frei 0,5 Flasche“, „30 0,08 1% 6,90“ und „Summe: 6, 90“.
  - In der Zeile mit „Verkäufer“ bzw. „Fachberater“ wird alles hinter „Frau“ zu „Person“.
  - Getränkehaus: ab der Zeile mit „TSE-Transaktion“ bis zum Textende wird jeder Buchstabe zu „X“ und jede Ziffer zu „0“. Damit sind Signatur, Seriennummer und Strichcodereste weg.
  - Alle übrigen Ziffern werden zu „0“, in gleicher Länge.
  - Leerzeilen und Zeilenfolge bleiben.
- [ ] **Step 2: Schwärzung prüfen**
  - `grep -n "Frau" src/einkauf/kassenzettel/fixtures/getraenke*.txt` zeigt nur „Frau Person“.
  - Getränkehaus: Ab der Zeile, die aus „TSE-Transaktion“ wurde, steht kein Zeichen außer „X“, „0“, Leerraum und Satzzeichen, `sed -n '/^XXX-X/,$p' <datei> | grep -n '[A-WYZa-z1-9]'` gibt nichts aus.
  - Im Scratchpad liefern `leseZettel` und `erkenneVorlage` auf Roh- und Fixture-Text dieselbe `summeCent`, dieselben Postenbeträge und dieselbe Vorlage, je Datei.
- [ ] **Step 3: Synthetische Texte schreiben**, wörtlich. Sie folgen der Zeilenfolge der Fotos und enthalten keine Person.

  `getraenkehaus-sauber.txt`:
  ```
  # Quelle: synthetisch nach dem Foto vom 27.11.2026 (Getränkehaus Friesack), geschrieben am 28.11.2026
  GETRÄNKEHAUS
  DIE GETRÄNKE KÖNNER
  Getränkehaus Friesack
  Hamburger Str. 10
  14662 Friesack
  Tel. 000000-0000
  FS Markt ID 0MS00000 Filiale 00 Kasse 0
  Datum 27.11.2026 16:16 Beleg 00 Posten 1
  Verkäufer Frau Person
  Unsere USt-ID DE203465027
  Menge Ware Pfand Gesamt
  24224 1 Carlsberg AF 0,0% 0,5 N1
  2 x 1,55 0,08 A
  3,10 0,16 3,26
  Summe Ware 3,10
  Summe Pfand 0,16
  Ges.-Summe: EUR 3,26
  Gegeben 20,00
  Zurück 16,74
  Zahlungsart Bar
  ```
  `getraenkeland-sauber.txt`:
  ```
  # Quelle: synthetisch nach dem Foto vom 27.11.2026 (Getränkeland Friesack), geschrieben am 28.11.2026
  GETRÄNKELAND DIE GETRÄNKE KÖNNER
  ERFRISCHEND ANDERS
  Klessener Straße 36, 14662 Friesack
  Telefon: 000000/00000
  27.11.2026 16:23:06 000-0-00-00000
  27.11.2026 16:23:37 TSE 000000
  Kopie
  Menge Ware Pfand Ust Gesamt
  Becks Blue alkoholfrei 0,5 Flasche
  5x 1,30 0,08 19% 6,90
  Summe: 6,90 EUR
  Ware: 6,50 EUR
  Pfand: 0,40 EUR
  MwSt. 19%: 1,10 EUR
  Bar: 7,00 EUR
  Rückgeld: -0,10 EUR
  Ihr Fachberater: Frau Person
  StNr: 4079/184/00804
  ```
- [ ] **Step 4: Tests ergänzen** (`erkennung.test.ts`, über `FIXTUREN`)
  - `getraenkehaus-app-700`, `getraenkehaus-app-1050` und `getraenkehaus-sauber` erkennen `getraenkehaus-friesack`, `getraenkeland-sauber` erkennt `getraenkeland-friesack`.
  - `getraenkeland-app-1050` erkennt **keine** (E-P6; der Testname sagt warum).
  - Die sechs bisherigen Fixtures erkennen weiter keine.
- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS. Auch `pruefen.test.ts` („an allen … Fixtures“) läuft mit den neuen Texten grün.
- [ ] **Step 6: Commit**
  ```bash
  git add src/einkauf/kassenzettel/fixtures/getraenkehaus-app-700.txt src/einkauf/kassenzettel/fixtures/getraenkehaus-app-1050.txt src/einkauf/kassenzettel/fixtures/getraenkeland-app-1050.txt src/einkauf/kassenzettel/fixtures/getraenkehaus-sauber.txt src/einkauf/kassenzettel/fixtures/getraenkeland-sauber.txt src/einkauf/kassenzettel/fixtures/index.ts src/einkauf/kassenzettel/erkennung.test.ts
  git commit -m "test(kassenzettel): add redacted and clean receipts of the two Friesack shops" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 3: Der Vorlagenleser

**Files:**
- Modify: `src/einkauf/kassenzettel/typen.ts` (Lesemarke), `zeile.ts`, `zeile.test.ts`
- Create: `src/einkauf/kassenzettel/vorlagenleser.ts`, `vorlagenleser.test.ts`

**Interfaces:**
- Consumes: `Vorlage`, `zeilenAus`, `leseDatum`, `zerlegeZeile`, `ohneRand`, `packungAusText` (Task 1, vorhanden), `FIXTUREN` (Task 2), `vorlageVon`.
- Produces:
  - `typen.ts`: Die Lesemarke bekommt zusätzlich `'posten_passt_nicht'`. `ZettelZeile` zeigt jede Marke als „unsicher gelesen“, es kommt kein neuer Text hinzu.
  - `zeile.ts`: `export function leseBetragsfeld(feld: string): { cent: number; marken: Lesemarke[] } | null`
  - `vorlagenleser.ts`: `export function leseMitVorlage(text: string, vorlage: Vorlage): GelesenerZettel`

- [ ] **Step 1: Tests schreiben**
  - `zeile.test.ts`, `leseBetragsfeld`:

    | Eingabe | Ergebnis |
    | --- | --- |
    | „1,55“ | 155, keine Marke |
    | „0.08“ | 8, keine Marke (E-P9) |
    | „6, 90“ | 690, keine Marke |
    | „016“ | 16, `komma_eingefuegt` |
    | „310“ | 310, `komma_eingefuegt` |
    | „O,16“ | 16, `ziffer_repariert` |
    | „3,0“, „5“, „-0,25“, „12345“, „OID“ | `null` |
  - `vorlagenleser.test.ts`, Helfer `posten(...)` wie in `lesen.test.ts`; ein Pfandposten hat `text` „Pfand“:
    - **`getraenkehaus-app-1050` mit Getränkehaus:**
      - Posten: `[ware 'GCarlsbergAF 0 0% 0.5' 310 menge(2,155) marken [], pfand 'Pfand' 16 menge(2,8) gehoertZu 0 marken ['komma_eingefuegt']]`.
      - `summeCent` 326 (`'summenzeile'`), `davon` `{ wareCent: 310, pfandCent: 16 }`, `datum` `'2026-11-27'`, `vorlage` `'getraenkehaus-friesack'`, `nichtZugeordnet` `[]`.
      - `pruefeZettel` stimmt; Ware und Pfand stimmen gegen `davon`.
    - **`getraenkehaus-sauber`:** wie oben mit Text „Carlsberg AF 0,0% 0,5“ und ohne Marken.
    - **`getraenkeland-sauber` mit Getränkeland:**
      - Posten: `[ware 'Becks Blue alkoholfrei 0,5 Flasche' 650 menge(5,130), pfand 'Pfand' 40 menge(5,8) gehoertZu 0]`.
      - `summeCent` 690, `davon` `{ 650, 40 }`, `datum` `'2026-11-27'`.
    - **`getraenkehaus-app-700`:** Der Betragszeile fehlt das lesbare Gesamt („3,0“). Ergebnis: keine Posten (E-P3). Die drei Postenzeilen stehen in `nichtZugeordnet`, `summeCent` 326.
    - **Ohne Ges.-Summe:** `getraenkehaus-sauber` ohne die Zeile „Ges.-Summe“ ergibt `summeCent` `null`, nie 310 aus „Summe Ware“.
    - **Review Focus 2:** Die Namenszeile endet einmal auf `N1`, `NT`, `nt` und `Nr`, mit Störwort `Si` vorn. Alle vier ergeben denselben Posten mit demselben Text.
    - **Review Focus 3:** Zwei Getränke. Hinter dem ersten Posten des sauberen Textes stehen `24225 2 Becks Blue 0,5 N1` / `3 x 1,30 0,08 A` / `3,90 0,24 4,14`, die Summen sind `Summe Ware 7,00` / `Summe Pfand 0,40` / `Ges.-Summe: EUR 7,40`. Erwartet sind Posten nr 0 bis 3: Ware 310, Pfand 16 (`gehoertZu` 0), Ware 390 menge(3,130), Pfand 24 menge(3,8) (`gehoertZu` 2), Summe 740.
    - **Review Focus 4**, Paarregel. Mengenzeile `2 x 1,55 0,08`, Betragszeile wie angegeben:

      | Fall | Betragszeile / Mengenzeile | Ware | Pfand |
      | --- | --- | --- | --- |
      | A | `3,10 0,16 3,26` | 310 menge(2,155), keine Marke | 16 menge(2,8), keine Marke |
      | B | `3,10 0,16 3,28` | 310 menge(2,155), `posten_passt_nicht` | 16, `posten_passt_nicht` |
      | C | `3,40 0,16 3,26` | 310 menge(2,155), `posten_passt_nicht` | 16, `posten_passt_nicht` |
      | D | Mengenzeile `2 x 1,56 0,08`, Betrag wie A | 310, `menge` null, `korrektur` `{312, 2, 156}`, `menge_passt_nicht` | 16 menge(2,8) |
      | E | Mengenzeile `2 x 1,55 0,09`, Betrag wie A | 310 menge(2,155) | 16, `menge` null, `menge_passt_nicht` |
      | F | `3,40 0,19 3,80` | 340, `menge` null, `korrektur` `{310, 2, 155}`, Marken `posten_passt_nicht`, `menge_passt_nicht` | 19, `menge` null, Marken `posten_passt_nicht`, `menge_passt_nicht` |

      Dazu der gemessene Fall `310 0.16 3,40` (wie B): Ware 310 mit `komma_eingefuegt` und `posten_passt_nicht`.
    - **Review Focus 5:** `leseMitVorlage(FIXTUREN['getraenkeland-app-1050'], GETRAENKELAND_FRIESACK)`, direkt aufgerufen.
      - Kein Posten trägt eine Menge, und es gibt keinen Posten mit 30 Stück.
      - „30 0,08 1% 6,90“ steht in `nichtZugeordnet`, `summeCent` 690.
      - Synthetisch: `Becks Blue alkoholfrei 0,5 Flasche` / `x 1,30 0,08 19% 6,90` / `Summe: 6,90` ergibt keine Posten und beide Zeilen in `nichtZugeordnet`.
    - Datum: `Datum 31 022026 1616` ist kein Kalendertag. Es gilt der heutige Weg (`leseDatum`), in diesem Text also `null`.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/vorlagenleser.test.ts src/einkauf/kassenzettel/zeile.test.ts`
  Expected: FAIL, `leseMitVorlage` und `leseBetragsfeld` fehlen.
- [ ] **Step 3: `leseBetragsfeld`** (`zeile.ts`): `repariereZiffern` mit Marke `ziffer_repariert`, `KOMMA_LUECKE` ohne Marke. Dann `^\d{1,4}[,.]\d{2}$` über `leseZettelbetrag`, oder `^\d{3,4}$` als Cent mit `komma_eingefuegt`. Sonst `null`. Kein Vorzeichen.
- [ ] **Step 4: `leseMitVorlage`** (`vorlagenleser.ts`)
  - **Zeilenanfang** einer Zeile: kleingeschrieben, vorn alles bis zum ersten Buchstaben ab (`/^[^\p{L}]+/u`). Summe, davon und Postenende vergleichen mit `startsWith`.
  - **Block:** Er beginnt an der ersten Zeile, auf die `posten[0].muster` passt. Er endet vor der ersten Zeile, deren Zeilenanfang ein Wort aus `postenEnde`, `summe.woerter`, `summe.nie`, `davon.ware` oder `davon.pfand` trägt. `kopf` sind die Zeilen vor dem Block (ohne Block alle).
  - **Posten:** Die Zeilenarten werden der Reihe nach erwartet. Passt eine Zeile nicht zur erwarteten, gehen die schon gelesenen Zeilen des Postens nach `nichtZugeordnet`, und die Zeile beginnt neu bei `posten[0]` oder geht selbst nach `nichtZugeordnet` (E-P3).
    - Eine Zeile passt nur, wenn jedes ihrer Betragsfelder über `leseBetragsfeld` lesbar ist, `anzahl` mindestens 1 ist und `name` mindestens zwei Buchstaben hat.
  - **Ein vollständiger Posten:** Gesetzt ist `M = anzahl × einzel` und `P = anzahl × pfandJe` (ohne `pfandJe` gilt 0); `W` und `Pf` sind die gedruckten Felder `ware` und `pfand`, `G` ist `gesamt`.
    ```
    Paare (w, p) in dieser Reihenfolge:
      1. (W ?? M, Pf ?? P)   gedruckt
      2. (M, P)              aus der Mengenzeile
      3. (M, Pf ?? P)
      4. (W ?? M, P)
    Ohne G gilt Paar 1. Mit G gilt das erste Paar mit w + p = G.
    Gilt nicht Paar 1, oder geht keines auf (dann gilt Paar 1): beide Posten tragen posten_passt_nicht.
    Warenposten: betragCent w. Bei w = M ist menge {anzahl, einzel, abgeleitet: false}, sonst menge null,
      korrektur {M, anzahl, einzel} und menge_passt_nicht.
    Pfandposten nur bei p > 0: text 'Pfand', betragCent p, gehoertZu nr des Warenpostens.
      Bei p = P ist menge {anzahl, pfandJe, false}, sonst menge null und menge_passt_nicht.
    ```
    - Marken aus den Feldern: `ware`/`einzel` gehen an den Warenposten, `pfand`/`pfandJe` an den Pfandposten, `gesamt` an beide.
    - `text` ist `ohneRand(name).slice(0, 200)`, `roh` die Rohzeilen mit ` / `, `packungsvorschlag` der Ware `packungAusText(text)`. `nr` zählt in Lesereihenfolge.
  - **Summe:** Für das erste Wort in `summe.woerter`, das eine Zeile beginnt (nicht eine aus `summe.nie`), gilt der Betrag dieser Zeile. Gelesen wird er über `zerlegeZeile(zeile ohne nachgestelltes „EUR“/„€“, false)?.cent` (E-P8), `summeQuelle` `'summenzeile'`; ohne Zeile `null`/`null`. davon ebenso, je erstes Vorkommen.
  - **Datum:** der erste Treffer von `vorlage.datum` mit `istKalendertag`, sonst `leseDatum(zeilen)`.
  - **`vorlage`:** `vorlage.kennung`.
- [ ] **Step 5: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS.
- [ ] **Step 6: Commit**
  ```bash
  git add src/einkauf/kassenzettel/typen.ts src/einkauf/kassenzettel/zeile.ts src/einkauf/kassenzettel/zeile.test.ts src/einkauf/kassenzettel/vorlagenleser.ts src/einkauf/kassenzettel/vorlagenleser.test.ts
  git commit -m "feat(kassenzettel): read a receipt with its shop template" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 4: Die Wahl und ihr Einbau in die Erfassung

**Files:**
- Modify: `src/einkauf/kassenzettel/proben.ts`, `proben.test.ts`, `KassenzettelErfassung.tsx`, `KassenzettelErfassung.dom.test.tsx`, `pruefen.test.ts:722-727`
- Create: `src/einkauf/kassenzettel/wahl.ts`, `wahl.test.ts`

**Interfaces:**
- Consumes: `erkenneVorlage`, `leseMitVorlage`, `leseZettel`, `pruefeZettel`.
- Produces:
  ```ts
  // proben.ts
  /** Summenprobe stimmt und jede gedruckte davon-Probe (Ware, Pfand) ebenso. */
  export function stimmtStreng(zettel: GelesenerZettel): boolean
  // wahl.ts
  export function waehleErgebnis(mitVorlage: GelesenerZettel, allgemein: GelesenerZettel): GelesenerZettel
  export function leseZettelMitVorlagen(text: string, vorlagen?: readonly Vorlage[]): GelesenerZettel
  ```

- [ ] **Step 1: Tests schreiben**
  - `proben.test.ts`, `stimmtStreng`:
    - Ein Zettel mit Summe 326 und Posten 310 + 16 stimmt ohne davon. Mit davon `{310, 16}` stimmt er auch.
    - Mit davon `{310, 15}` stimmt er nicht, ebenso wenn die Summe nicht stimmt.
  - `wahl.test.ts`, `waehleErgebnis` an gebauten Zetteln (Helfer: Posten-Liste, Summe, davon, `vorlage`):
    - (a) Beide stimmen streng: die Vorlage.
    - (b) Die Vorlage stimmt nicht, die allgemeine schon: die allgemeine.
    - (c) Keines stimmt, beide haben Posten: die Vorlage.
    - (d) Die Vorlage stimmt in der Summe, aber nicht in davon Pfand; die allgemeine stimmt: die allgemeine.
    - (e) E-P2: Die Vorlage hat keine Posten, die allgemeine hat welche und stimmt nicht: die allgemeine.
    - (f) Beide ohne Posten: die Vorlage.
  - `wahl.test.ts`, `leseZettelMitVorlagen`:
    - Für jedes der sechs bisherigen Fixtures `toEqual(leseZettel(text))`.
    - `getraenkehaus-app-1050` liefert `vorlage` `'getraenkehaus-friesack'`, Summe 326 und `stimmtStreng`.
    - `getraenkehaus-app-700` liefert das allgemeine Ergebnis (E-P2), `vorlage` `null`.
    - **Review Focus 5:** `getraenkeland-app-1050` gibt `toEqual(leseZettel(text))`, `summeCent` 690 und genau einen Warenposten 690; `pruefeZettel` stimmt.
  - `pruefen.test.ts:722`: Titel „an allen Fixtures …“. Dieselbe Invariante läuft zusätzlich mit `leseZettelMitVorlagen`: Das Übernommene ist ohne angenommene Korrektur die Summe der Warenbeträge. So fällt ein Vorlagenposten auf, dessen Menge nicht zum Betrag passt.
  - `KassenzettelErfassung.dom.test.tsx`:
    - V1: Mit `attrappen(FIXTUREN['getraenkehaus-app-1050'])` wird einmal gelesen. Die Prüfung zeigt eine Zeile mit „GCarlsbergAF 0 0% 0.5“, eine Pfandzeile und `/Kassenzettel: 3,26\s€ · Gelesen: 3,26\s€ · Stimmt genau/`.
    - V2: `lies` liefert zuerst `getraenkehaus-app-700`, dann `getraenkehaus-app-1050`. Es wird zweimal gelesen, und die Prüfung zeigt „Stimmt genau“.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/wahl.test.ts src/einkauf/kassenzettel/proben.test.ts src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`
  Expected: FAIL, `wahl.ts` und `stimmtStreng` fehlen; V1 und V2 zeigen 3,10 bzw. keine stimmende Summe.
- [ ] **Step 3: Umsetzen**
  - `stimmtStreng` in `proben.ts`, über `pruefeZettel(zettel, new Set())`.
  - `waehleErgebnis`: zuerst E-P2, dann streng die Vorlage, dann streng die allgemeine, sonst die Vorlage.
  - `leseZettelMitVorlagen`: ohne erkannte Vorlage `leseZettel(text)` unverändert, sonst `waehleErgebnis(leseMitVorlage(text, v), leseZettel(text))`.
  - `KassenzettelErfassung.tsx`: Beide Aufrufe von `leseZettel` werden zu `leseZettelMitVorlagen`. Die Probe vor dem zweiten Lauf, `geltenderLauf` und `waehleLauf` bleiben, wie sie sind (Entwurf §3). Der Kopfkommentar von `leseKassenzettel` nennt die Wahl.
- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add src/einkauf/kassenzettel/proben.ts src/einkauf/kassenzettel/proben.test.ts src/einkauf/kassenzettel/wahl.ts src/einkauf/kassenzettel/wahl.test.ts src/einkauf/kassenzettel/pruefen.test.ts src/einkauf/kassenzettel/KassenzettelErfassung.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx
  git commit -m "feat(kassenzettel): choose between template and general reader in both reading runs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 5: Lieferant und Namensvorschlag aus der Vorlage

**Files:**
- Modify: `src/einkauf/kassenzettel/lieferant.ts`, `lieferant.test.ts`, `pruefen.ts` (`startZustand`), `pruefen.test.ts`, `KassenzettelErfassung.tsx`, `KassenzettelErfassung.dom.test.tsx`

**Interfaces:**
- Consumes: `vorlageVon`, `buchstabenfolge`, `GelesenerZettel.vorlage`.
- Produces (`lieferant.ts`):
  ```ts
  /** Der eine aktive Lieferant, dessen Namenswoerter (ab vier Buchstaben, mindestens eines) alle im Vorlagennamen stehen (E-P5). */
  export function lieferantAusVorlage(vorlagenname: string, lieferanten: readonly ZettelLieferant[]): string | null
  /** Name fuer „Lieferant neu anlegen“: vorlage.name, sonst namensvorschlag(kopf). */
  export function namensvorschlagFuer(zettel: GelesenerZettel): string
  ```

- [ ] **Step 1: Tests schreiben**
  - `lieferant.test.ts`, `lieferantAusVorlage('Getränkehaus Friesack', …)`:
    - [Getränkehaus Friesack l3, Getränkeland Friesack l4] ergibt `'l3'`.
    - Nur [Getränkeland Friesack] ergibt `null`.
    - [Getränkehaus] ergibt dessen Kennung.
    - [HIT] ergibt `null` (kein Wort ab vier Buchstaben).
    - Ein inaktiver Getränkehaus-Lieferant ergibt `null`.
    - [Getränkehaus, Getränkehaus Friesack] ergibt `null` (zwei Treffer).
  - `lieferant.test.ts`, `namensvorschlagFuer`: Der Zettel aus `getraenkehaus-app-1050` (über `leseZettelMitVorlagen`) ergibt „Getränkehaus Friesack“, `lidl-2018` weiter „Heegermühlerstr. 1“.
  - `pruefen.test.ts`, `startZustand`:
    - Mit Vorlagenzettel und den Lieferanten [l3, l4] ist `lieferantId` `'l3'` und `lieferantAusKopf` wahr.
    - E-P5, beide Richtungen: Der Zettel aus `getraenkehaus-sauber` mit nur [Getränkeland Friesack l4] ergibt `lieferantId` `''`. Ebenso `getraenkeland-sauber` mit nur [Getränkehaus Friesack l3], und `getraenkehaus-app-1050` mit [Getränke Müller l1]. `lieferantAusKopf` ist jeweils falsch.
    - Ohne Vorlage (`lidl-2018`) gilt der Kopfvorschlag wie bisher.
    - Mit `vorgabe.lieferantId` `'l9'` bleibt `'l9'`.
  - `KassenzettelErfassung.dom.test.tsx`: `zeige` bekommt die Option `lieferanten`.
    - V3: Mit `getraenkehaus-app-1050` und [Getränkehaus Friesack l3, Getränkeland Friesack l4] steht der Lieferant auf `l3`, darunter „aus dem Kopf erkannt“.
    - V4: Mit den Standard-Lieferanten (Getränke Müller, Hoffmann) bleibt der Lieferant auf „bitte wählen“. Der Name in „Lieferant neu anlegen“ ist „Getränkehaus Friesack“.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/pruefen.test.ts src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`
  Expected: FAIL.
- [ ] **Step 3: Umsetzen**
  - `startZustand`, ohne Vorgabe:
    - Ist `zettel.vorlage` gesetzt und kennt `vorlageVon` sie, gilt allein `lieferantAusVorlage(vorlage.name, lieferanten)` (E-P5, kein Kopfvorschlag).
    - Sonst gilt `lieferantVorschlag(zettel.kopf, lieferanten)` wie bisher.
    - `lieferantAusKopf` ist wahr bei jedem Treffer.
  - `KassenzettelErfassung.tsx`: `namensvorschlag={namensvorschlagFuer(zettel)}`.
- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS.
- [ ] **Step 5: Commit**
  ```bash
  git add src/einkauf/kassenzettel/lieferant.ts src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/pruefen.ts src/einkauf/kassenzettel/pruefen.test.ts src/einkauf/kassenzettel/KassenzettelErfassung.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx
  git commit -m "feat(kassenzettel): preselect the supplier and name a new one from the template" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 6: Weiche Warnung vor doppelter Erfassung

**Files:**
- Modify: `src/einkauf/kassenzettel/typen.ts`, `KassenzettelErfassung.tsx`, `KassenzettelErfassung.dom.test.tsx`, `KassenzettelPruefen.tsx`, `KassenzettelPruefen.dom.test.tsx`, `src/pages/verwaltung/EinkaufNeu.tsx`, `src/pages/verwaltung/EinkaufNeu.dom.test.tsx`

**Interfaces:**
- Consumes: `uebernahme.uebernommenCent`, `ladeLieferungen` (`src/data/wareneingang.ts`, filtert nach `lieferantId`, `vonDatum`, `bisDatum`).
- Produces:
  ```ts
  // typen.ts; Lieferung aus src/data/ passt strukturell
  export interface ZettelEinkauf { id: string; summeCent: number }
  // KassenzettelErfassung.tsx, Seite (Pflicht wie die anderen Rueckrufe)
  ladeEinkaeufe: (lieferantId: string, lieferdatum: string) => Promise<readonly ZettelEinkauf[]>
  // KassenzettelPruefen, neue Prop
  doppelt: { lieferdatum: string; summeCent: number } | null
  ```
- Der Satz, wörtlich (am Bildschirm über `formatiereDatum` und `<Betrag>`):
  „Bei diesem Lieferanten gibt es am {formatiereDatum(lieferdatum)} schon einen Einkauf über <Betrag cent={summeCent} />. Ist das derselbe Kassenzettel?“
- Die Warnung in der Konsole, wörtlich: `'Die Einkäufe dieses Tages ließen sich nicht laden; der Hinweis auf eine doppelte Erfassung entfällt.'`

- [ ] **Step 1: Tests schreiben**
  - `KassenzettelPruefen.dom.test.tsx`; der Helfer `zeige` reicht `doppelt` mit Vorgabe `null`:
    - Mit `{ lieferdatum: '2026-11-27', summeCent: 326 }` steht `/^Bei diesem Lieferanten gibt es am 27\.11\.2026 schon einen Einkauf über 3,26\s€\. Ist das derselbe Kassenzettel\?$/`.
      - Ort: die Fußleiste zwischen der Summenprobe und „Übernommen werden …“.
      - Der Satz ist ein `<p role="status">` und steht nur, solange `doppelt` gesetzt ist. Ein stets vorhandener Bereich bräche `KassenzettelPruefen.dom.test.tsx:168` (`queryByRole('status')` ist dort `null`).
    - „Übernehmen“ bleibt dabei ohne `aria-disabled`.
    - Mit `null` steht kein solcher Satz.
  - `KassenzettelErfassung.dom.test.tsx`:
    - `zeige` bekommt `ladeEinkaeufe` (Vorgabe: `vi.fn().mockResolvedValue([])`), inline weitergereicht wie `ladeZuordnungen`.
    - Grundlage ist der Fall E10: Lieferant `l1`, Wasser als Flaschen 2 × 0,19 erkannt, also `uebernommenCent` 38, Lieferdatum `'2018-02-16'`.
    - D1: `ladeEinkaeufe` liefert `[{ id: 'w1', summeCent: 38 }]`. Der Satz mit „16.02.2018“ und „0,38 €“ erscheint. `ladeEinkaeufe` wurde genau einmal gerufen, mit `('l1', '2018-02-16')`, auch nach dem Neuzeichnen durch die Zuordnungen. „Übernehmen“ ruft `onUebernehmen` einmal.
    - D2: Mit `summeCent` 39 erscheint kein Satz.
    - D3: Die Abfrage scheitert. Kein Satz, und `console.warn` wurde mit dem Satz oben und dem Fehler gerufen (Spion).
    - D4: Ohne Lieferant (`zeige()`, Lidl-Kopf ohne Treffer) wird `ladeEinkaeufe` nicht gerufen.
    - D5: Das Lieferdatum wird auf leer gestellt: kein weiterer Aufruf, kein Satz (E-P7).
    - D6: Die Antwort für `l1` wird zurückgehalten, dann wird `l2` gewählt (Antwort `[]`), dann kommt die für `l1` mit 38. Es erscheint kein Satz.
    - D7: Liefert die Abfrage `[{ id: 'w1', summeCent: 0 }]` und ist noch nichts zugeordnet (`uebernommenCent` 0), erscheint kein Satz.
  - `EinkaufNeu.dom.test.tsx`: `erfassung().ladeEinkaeufe('l1', '2026-11-27')` ruft `ladeLieferungen(CLIENT, { lieferantId: 'l1', vonDatum: '2026-11-27', bisDatum: '2026-11-27' })`.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx src/pages/verwaltung/EinkaufNeu.dom.test.tsx`
  Expected: FAIL.
- [ ] **Step 3: Umsetzen**
  - `Pruefung` in `KassenzettelErfassung.tsx`: ein Effekt auf `[zustand.lieferantId, zustand.lieferdatum]`, gebaut wie das Laden der Zuordnungen.
    - Der Rückruf kommt über die Referenz `rueckrufe`; `aktuell` verwirft späte Antworten; ein synchroner Wurf wird über `new Promise` zur Ablehnung.
    - Nur bei Lieferant ungleich `''` und `istKalendertag(lieferdatum)`.
    - Ergebnis im Zustand: `{ lieferantId, lieferdatum, summen: number[] } | null`. Bei Ablehnung `console.warn` (Satz oben) und kein Eintrag.
    - `doppelt` gilt, wenn der Eintrag zu Lieferant und Datum von jetzt gehört, `uebernommenCent > 0` ist und `summen` es enthält.
  - `KassenzettelPruefen.tsx`: der Satz wie oben, `formatiereDatum` aus `src/lib/datetime.ts`.
  - `EinkaufNeu.tsx`: `ladeEinkaeufe={(fuer, tag) => ladeLieferungen(client, { lieferantId: fuer, vonDatum: tag, bisDatum: tag })}`.
- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf src/pages/verwaltung && npx tsc -b --noEmit && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS, Exit 0.
- [ ] **Step 5: Commit**
  ```bash
  git add src/einkauf/kassenzettel/typen.ts src/einkauf/kassenzettel/KassenzettelErfassung.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx src/einkauf/kassenzettel/KassenzettelPruefen.tsx src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx src/pages/verwaltung/EinkaufNeu.tsx src/pages/verwaltung/EinkaufNeu.dom.test.tsx
  git commit -m "feat(einkauf): hint before taking over a receipt that looks already recorded" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 7: Messung über alle gesammelten Fotos (Chromium)

Die Bildvorbereitung und die Texterkennung ändert dieser Branch nicht. Deshalb liest der Messaufbau dieselben Texte, und gemessen wird durch Nachparsen der gespeicherten Texte mit dem Stand des Branches. Ein Lauf des Messaufbaus belegt, dass die Texte gleich bleiben.

**Files:**
- Create (außerhalb des Repos): `~/dev/scheunenkasse-ocr-spike/ursache/parser/vorlagen-messung.ts`
- Modify: dieser Plan, Abschnitt „Messergebnis“

**Interfaces:**
- Consumes:
  - Aus dem Repo per absolutem Pfad: `leseZettel`, `leseZettelMitVorlagen`, `erkenneVorlage`, `pruefeZettel`, `waehleLauf`.
  - Aus `ursache/auswerten.mjs`: `lade`, `bewerte`, `kaskade`. Das Modul ist importierbar, denn sein Hauptteil steht hinter `import.meta.url`.

- [ ] **Step 1: Texte des Branches bestätigen**
  ```bash
  cd ~/dev/scheunenkasse-ocr-spike/ursache
  mv ergebnis/nutzer28-chromium.jsonl ergebnis/nutzer28-chromium.2026-11-28.jsonl
  ../node_modules/.bin/vite build && sh start.sh && NODE_PATH=../node_modules node treiber.mjs chromium nutzer28 ; sh stop.sh
  ```
  Expected:
  - `kontrolle true` für alle drei Fotos.
  - Je Zelle (`foto`, `prep.zuschnitt`, `zelle.breite`) ist `text` gleich dem der umbenannten Datei, 12 von 12.
  - Weicht einer ab, wird es festgehalten, und beide Texte gehen ins Nachparsen.
- [ ] **Step 2: Messskript schreiben** (`vorlagen-messung.ts`)
  - **Texte:** `lade` über alle `ergebnis/*.jsonl`, nur `engine === 'chromium'`, mit `text`, entdoppelt nach `foto` und `text`.
  - **Vorher** ist `leseZettel(text)` (seit `main` unverändert bis auf `vorlage: null`), **nachher** `leseZettelMitVorlagen(text)`. Beides läuft im selben Lauf, nie aus dem gespeicherten Feld `auswertung`. Die Dateien `*-d`, `*-p` und `*-p3` sind Nachparsungen anderer Varianten.
  - **Invariante:** Für jeden Text mit `erkenneVorlage(text) === null` ist nachher tiefengleich vorher. Erwartet sind 0 Verstöße.
  - **Bewertung:** `bewerte(foto, a)` mit `a = { posten: [{ art, cent }], summeCent, stimmt, marken }`.
    - Für die drei Nutzerfotos gilt die eigene Grundwahrheit aus `fotos/nutzer/wahrheit-2026-11-28.json`: Getränkehaus Ware [310], Pfand [16], Summe 326; Getränkeland Ware [650], Pfand [40], Summe 690; Fürstenberg Ware [5921], Pfand [], Summe 5921. `bewerte` kennt sie nicht.
    - **Still** heißt `stimmt && (falsch > 0 || fehlend > 0)`; **neu still** ist still nachher, aber nicht vorher, je Text.
    - Der heutige Getränkeland-Stand (ein Posten 6,90, stimmt) zählt hier schon vorher als still. Er ist laut Entwurf §7 hingenommen und darf nicht als neu erscheinen.
  - **Ausgabe je Foto:** Zahl der Texte, erkannte Vorlagen je Kennung, stimmt, voll und still, jeweils vorher/nachher, dazu neu still.
  - **App-Ablauf:** Für die drei Nutzerfotos der Ablauf 700 nach 1050 mit Zuschnitt `app`, über `kaskade` vorher und nachher.
- [ ] **Step 3: Messen**

  Run: `cd ~/dev/scheunenkasse-ocr-spike/ursache && /Users/danielagawes/dev/Scheunenkasse/node_modules/.bin/jiti parser/vorlagen-messung.ts`
  Expected:
  - Die Invariante hat 0 Verstöße.
  - Kein Foto hat nachher weniger voll oder mehr still, und neu still ist 0.
  - `n_fuerstenberg` erkennt in keinem Text eine Vorlage.
  - `n_getraenkehaus` ist im App-Ablauf nachher voll; `n_getraenkeland` ist nachher gleich vorher.
- [ ] **Step 4: Bei einem Verstoß anhalten.** Den Befund mit Text-Schlüssel an den Controller melden, keine Regel nachschärfen ohne neue Messung. Kein Rohtext in den Plan.
- [ ] **Step 5: Messergebnis eintragen.** Die Tabelle unten ausfüllen: je Foto vorher/nachher, Invariante, neu still, Chromium-Version, Datum.
- [ ] **Step 6: Commit**
  ```bash
  git add docs/superpowers/plans/2026-11-28-kassenzettel-vorlagen.md
  git commit -m "docs(plan): record the template measurement over all collected photos" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 8: Spezifikation 3.24, Entwurf, Hilfe, CLAUDE.md, Gesamtlauf

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md`, `src/hilfe/inhalt.tsx`, `CLAUDE.md`

- [ ] **Step 1: Spezifikation**
  - Kopf: `Version 3.24`, `Stand:` der Tag des Commits.
  - Neue Zeile „Änderung 3.24:“ über 3.23. Inhalt:
    - Vorlagen je Geschäft für Getränkehaus Friesack und Getränkeland Friesack (F-74). Entwurf `docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md`, Entscheidungen des Projektinhabers vom 28.11.2026.
    - Erkennung über Nummer oder Geschäftsname plus ein weiteres Kopfwort (E-P1). Passen zwei, gilt keine.
    - Die Wahl mit strenger Probe und E-P2.
    - Pfand als Pfandposten am Getränk, nicht übernommen.
    - Lieferant nach E-P5 (mit Vorlage kein Kopfvorschlag), Name für die Neuanlage aus der Vorlage.
    - Datum auch „Datum 27 112026 1616“.
    - Der Hinweis wörtlich (Task 6), weich, sperrt nichts.
    - Keine Migration, keine Änderung an Rechten, kein Redeploy von `mail-versand`.
  - F-74: am Ende ein Absatz „*Ergänzung 3.24:* …“ mit denselben Regeln in der Form der übrigen Ergänzungen.
- [ ] **Step 2: Entwurf.** Am Ende ein Abschnitt „Im Plan entschieden (28.11.2026)“ mit E-P1 bis E-P3, E-P5 und E-P6, je ein Satz samt Grund. CLAUDE.md verlangt den Nachzug.
- [ ] **Step 3: Hilfe** (`src/hilfe/inhalt.tsx`, Abschnitt `einkauf`, `woraufAchten`). Ein neuer Listenpunkt nach dem zur Probe, wörtlich:
  „Kassenzettel vom Getränkehaus Friesack und vom Getränkeland Friesack werden nach dem Aufbau dieser Geschäfte gelesen und damit genauer; ist ein Lieferant mit passendem Namen angelegt, wird er vorgewählt; sonst ist „Lieferant neu anlegen“ mit dem Namen des Geschäfts vorbelegt.“
- [ ] **Step 4: CLAUDE.md**, Abschnitt Schichtung, direkt nach dem Absatz zu `src/einkauf/kassenzettel/`:
  „`src/einkauf/kassenzettel/vorlagen/` hält nur Daten: je Geschäft eine Vorlage ohne Funktion, dazu `index.ts` mit Liste und Nachschlagen. Es importiert nur `../typen` per `import type` und seine Geschwister; angewendet werden die Vorlagen von `erkennung.ts` und `vorlagenleser.ts` eine Ebene höher.“
- [ ] **Step 5: Gesamtlauf**

  Run: `npx tsc -b --noEmit && npm run lint && npx vitest run && npm run test:tools && npm run text:woerter && npm run text:umlaute`
  Expected: alles grün, Exit 0.
- [ ] **Step 6: Commit**
  ```bash
  git add spezifikation_scheunenkasse.md docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md src/hilfe/inhalt.tsx CLAUDE.md
  git commit -m "docs(spec): record receipt templates per shop in 3.24" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

## Nachtrag 2 (Handtest 28.11.2026)

Grundlage ist der Abschnitt „Nachtrag 2: Handtest des Projektinhabers“ (A bis G) am Ende des Entwurfs, mit den Entscheidungen des Projektinhabers vom 28.11.2026; „Lieferdatum“ → „Einkaufsdatum“ ist freigegeben. Tasks 9 bis 14 setzen auf den Stand nach Task 8 auf (Kopf `e054c45`). Task 15 führt nur der Controller aus, auf Wort des Projektinhabers.

### Global Constraints (Nachtrag 2)

Die Global Constraints oben gelten weiter, mit diesen Änderungen:

- **Überholt durch Nachtrag 2:**
  - „Keine Migration“ (Architecture, Umfang, Spezifikation 3.24): Es kommt genau eine, `supabase/migrations/20261128100000_geschaeft_saetze.sql` (Task 12).
  - „keine Änderung an `src/lib/` außer Lesezugriffen“: `src/lib/navigation.ts`, `src/lib/monatsbericht.ts` und `src/lib/mailinhalt.ts` bekommen neue Bildschirmwörter (Task 11).
  - E-P5 „es kommt kein neuer Bildschirmtext hinzu“: Task 10 bringt die Sätze aus B.
  - „kein Redeploy von `mail-versand`“: `monatsbericht.ts` und `mailinhalt.ts` sind geteilte Module der Funktion. Sie wird vor dem Merge in dev und prod neu deployt (Task 15, CLAUDE.md, Runbook 1.1 Schritt 2).
- **Wörter am Bildschirm** (D). Gemeint sind Oberfläche, Hilfe, Druck, CSV-Köpfe, Mailtext und die Datenbanksätze aus Task 12:

  | alt | neu | Genus und Formen |
  | --- | --- | --- |
  | Lieferant, Lieferanten | Geschäft, Geschäfte | das Geschäft, ein Geschäft, eines, es; „kein aktives Geschäft“, „desselben Geschäfts“ |
  | Lieferdatum | Einkaufsdatum | das |
  | Liefertag | Einkaufstag | der |
  | Lieferung, Lieferungen | Einkauf, Einkäufe | der Einkauf, ein Einkauf, einer, er |
  | Lieferschein | Kassenzettel | der |
  | Lieferzeile | Zeile des Einkaufs | |

  - Der Menüpunkt heißt „Geschäfte“, die Knöpfe „Geschäft anlegen“ und „Geschäft neu anlegen“.
  - Pronomen und Artikel im selben Satz folgen dem neuen Genus, etwa „Es kann nicht gelöscht werden.“ Kein Wächter fängt sie; deshalb nennt die Tabelle in Task 11 jeden Satz ganz.
- **Interne Namen bleiben.** Das gilt für Bezeichner, Datei- und Komponentennamen (`Lieferanten.tsx`, `LieferantNeuDialog`), Routen (`/verwaltung/lieferanten`) und `kennung: 'lieferanten'`. Ebenso für Tabellen und Spalten (`lieferant`, `lieferant_id`, `lieferdatum`), Konstanten (`MONAT_KOPF_LIEFERUNGEN`), Fehlercodes und Codekommentare.
- **Datenbanksätze (N2-4):** Geändert werden nur SK044 (E) und SK045, in den zwei Funktionen aus Task 12. Alle übrigen Sätze der Datenbank bleiben.
- **Wächter (N2-4):** `text:woerter` meldet künftig `Lieferant|Lieferdatum|Liefertag|Lieferschein|Lieferzeile`, nicht „Lieferung“. `250_bildschirmwoerter.sql` spiegelt davon nur `Lieferant`.
- **dev und prod:**
  - Migrationen gehen nur nach dev (`swgzdjwxedstqaednphx`), und `supabase/.temp/project-ref` wird vor jedem Push gelesen.
  - prod und jeder Deploy von `mail-versand` stehen nur in Task 15.
- **Datenbankbefehle** brauchen das Token im selben Bash-Aufruf (Memory „Env-Vars je Bash-Aufruf“): `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1`. Der Wert wird nie ausgegeben.

### Entscheidungen im Plan (Nachtrag 2)

- **N2-1 Datumsbereich.** Das Datum einer Vorlage wird nur im Datumsbereich gelesen, auch der Rückfall `leseDatum`.
  - Der Datumsbereich sind die Zeilen vor der ersten Zeile, deren Zeilenanfang ein Wort aus `postenEnde`, `summe.woerter`, `summe.nie`, `davon.ware` oder `davon.pfand` trägt.
  - Ausgenommen sind dort Zeilen, die in Kleinschrift „tse“ enthalten.
  - Grund: Bei beiden Geschäften stehen die TSE-Zeilen in UTC hinter den Summen. Ein Ausschluss allein über das gelesene Wort „TSE“ hinge wieder an der Texterkennung; der Bereich hängt an den Summenzeilen, die die Vorlage ohnehin braucht.
  - Gemessen am 28.11.2026: Heute liefert eine Zeile „TSE-Start 2026-11-27T 15.11.26 000Z“ über `leseDatum` den 15.11.2026, mit und ohne „Darum“-Kopfzeile. In allen vier gespeicherten Chromium-Texten des Getränkehaus-Fotos steht die Datumszeile im Bereich, und keine TSE-Zeile.
  - Die Getränkeland-TSE-Zeile steht vor den Summen, trägt aber laut Foto Ortszeit; der „tse“-Ausschluss nimmt sie trotzdem heraus.
- **N2-2 Datum bei erkanntem Geschäft.** Ist ein Geschäft erkannt, gilt das Datum aus `leseMitVorlage`. Das gilt auch, wenn das allgemeine Ergebnis die Wahl gewinnt, und auch, wenn dieses Datum `null` ist.
  - Grund, gemessen an `getraenkehaus-app-700`: Das allgemeine Ergebnis gewinnt (E-P2), und sein Datum ist `null`, obwohl die Vorlage „Datum 27 11.2026 16 16“ liest.
- **N2-3 Satz zum Geschäft (B).** Er erklärt nur ein vorgewähltes oder ein leeres Feld:
  - Vorgewählt aus der Vorlage: „Erkannt am Kassenzettel.“ Das ist der Wortlaut des Inhabers; „aus dem Kopf erkannt“ entfällt in diesem Fall.
  - Leer, und kein Geschäft passt nach der Wortregel aus E-P5, aktiv oder nicht: „Kassenzettel von „{name}“. Dieses Geschäft gibt es noch nicht.“
  - Leer, aber ein inaktives oder mehrere passen: nur „Kassenzettel von „{name}“.“ Grund: „gibt es noch nicht“ wäre dort falsch.
  - Von Hand gewählt, aus der Vorgabe übernommen oder nach „Geschäft neu anlegen“: kein Satz.
  - Ohne erkanntes Geschäft bleibt „aus dem Kopf erkannt“, wie es ist.
  - Der Satz ist ein schlichtes `<p>` am Feld über `aria-describedby`, kein `role="status"`; `KassenzettelPruefen.dom.test.tsx:168` erwartet dort keinen Status.
- **N2-4 Umfang von „Lieferung“.**
  - Am Bildschirm wird „Lieferung“ zu „Einkauf“ (D: „folgt, wo es am Bildschirm steht“). Damit fallen die Ausnahmen aus Spezifikation 3.20 weg: Liste, Monatsabrechnung, Wochenübersicht, CSV und Glossar.
  - In der Datenbank ändert sich, was E nennt, und dazu SK045 („Das Lieferdatum ist unplausibel. …“). Er nennt das umbenannte Feld und ist am Formular erreichbar; eine Datumsgrenze im Client gibt es nicht.
  - Es bleiben die übrigen Sätze von `wareneingang_buchen` („Die Lieferung hat keine Kennung. …“ und andere). Sie sind über die Oberfläche nicht erreichbar, und E nennt sie nicht.
  - Es bleibt auch der Hinweissatz der Monatsabrechnung („… als ihr Lieferdatum liegt.“): Gespeicherte Berichte behalten ihre Hinweissätze (F-64, Präzedenz 3.0), und `monatsabschluss_buchen` wird nicht angefasst.
  - Deshalb meldet der Wächter „Lieferung“ nicht, und 250 spiegelt nur „Lieferant“.

### Review Focus (Nachtrag 2)

1. **Getränkehaus-Bon kurz nach Mitternacht.** Die TSE-Zeilen tragen UTC, also den Vortag, oder eine Uhrzeit, die wie ein Datum aussieht.
   - Erwartet: Das Datum kommt aus der Kopfzeile, nie aus einer TSE-Zeile. Ohne lesbare Kopfzeile ist es `null`, nie ein falscher Tag.
   - Test: Task 9 (TSE-Zeile hinter den Summen, mit und ohne Kopfzeile).
2. **Das passende Geschäft ist inaktiv oder doppelt angelegt.**
   - Erwartet: kein „Dieses Geschäft gibt es noch nicht.“
   - Test: Task 10 (H4, H5, P3).
3. **Das Geschäft wird über den Dialog angelegt.**
   - Erwartet: Das neue Geschäft ist gewählt, und der Satz zum Kassenzettel verschwindet.
   - Test: Task 10 (V5).
4. **Eine ältere gespeicherte Monatsabrechnung in Druck und Mail.**
   - Erwartet: neue Köpfe („Geschäft“, „Einkaufsdatum“) und die Überschrift „Einkäufe“; die Hinweissätze bleiben, wie gespeichert.
   - Test: Task 11 (`mailinhalt.test.ts`, „Fassung 1“, mit „Einkäufe“).
5. **Ein Satz der Datenbank erreicht den Bildschirm unverändert.**
   - Erwartet: kein „Lieferant“ in einem Funktionsrumpf.
   - Test: Task 12 (250 mit neuem Muster und Positivproben).

### Dateien (Nachtrag 2)

| Datei | Aufgabe |
| --- | --- |
| `src/einkauf/kassenzettel/vorlagen/getraenkehaus-friesack.ts`, `vorlagenleser.ts`, `wahl.ts` | Datum an der Form, Datumsbereich, Datum bei erkanntem Geschäft (Task 9) |
| `src/einkauf/kassenzettel/lieferant.ts`, `KassenzettelPruefen.tsx`, `ZettelZeile.tsx` | Satz zum Geschäft, Menge je Zeile (Task 10) |
| die Dateien der Tabelle in Task 11, `scripts/text-woerter.mjs` | Umbenennung am Bildschirm, Wächter (Task 11) |
| `supabase/migrations/20261128100000_geschaeft_saetze.sql` (neu), `supabase/tests/250_bildschirmwoerter.sql`, `320_kassenzettel_zuordnung.sql` | Sätze der Datenbank (Task 12) |
| `~/dev/scheunenkasse-ocr-spike/ursache/parser/vorlagen-messung.ts` (außerhalb des Repos) | Messung mit Datum (Task 13) |
| `spezifikation_scheunenkasse.md`, der Entwurf, `src/hilfe/inhalt.tsx`, `docs/verfahrensdokumentation.md` | Nachzug 3.25 (Task 14) |

---

### Task 9: Datum an der Form, nie aus TSE

**Files:**
- Modify: `src/einkauf/kassenzettel/vorlagen/getraenkehaus-friesack.ts`, `vorlagen/index.test.ts`, `vorlagenleser.ts`, `vorlagenleser.test.ts`, `wahl.ts`, `wahl.test.ts`

**Interfaces:**
- Consumes: `Vorlage.datum` (Gruppen `tag`, `monat`, `jahr`), die private `datumVon` in `vorlagenleser.ts`, `leseDatum`, `waehleErgebnis`.
- Produces:
  - Keine neue Signatur.
  - `leseMitVorlage(...).datum` liest nur den Datumsbereich (N2-1).
  - `leseZettelMitVorlagen` liefert mit erkanntem Geschäft `{ ...waehleErgebnis(mitVorlage, allgemein), geschaeft: vorlage.kennung, datum: mitVorlage.datum }` (N2-2).
  - Ohne erkanntes Geschäft bleibt es genau `leseZettel(text)`.

- [ ] **Step 1: Tests schreiben**
  - `vorlagen/index.test.ts`, „Datum“ Getränkehaus. `HAUS.datum.exec(z)?.groups` ergibt `{ tag: '27', monat: '11', jahr: '2026' }` für:
    - `Darum 27 112026 1616 Beleg 50 Posten 1` (Chrome 158, 1050 px)
    - `4 Datum 27 11.2026 16 16 Beleg 50 Posten (4` (Chrome 158, 700 px)
    - `Dan 27.11.2026 16 16` (ältere Lesung)
    - `2 Datum 27 112026 1616 Beleg 50 Posten 1` (Chromium 151)
    - die drei bisherigen: `Datum 27 112026 1616 Beleg 50 Posten 1`, `Datum 27.11.2026 16:16`, `Datum 27 11.2026 16 16`
  - `HAUS.datum.exec(z)` ist `null` für:
    - `Datum 27 112026` (ohne Uhrzeit) und `Datum 27 12026 1616`
    - `TSE-Start 27.11.2026 15:16:26` und `TSE-Ende 2026-11-27T 15.11.26 000Z`
    - `24224 1 Carlsberg AF 0,0% 0,5 N1`, `2 x 1,55 0,08 A`, `14662 Friesack` und `FS Markt ID 0MS00025 Filiale 29 Kasse 1`
  - Getränkeland bleibt: `27.11.2026 16:23:06 000-0-00-00000` ergibt 27/11/2026.
  - `vorlagenleser.test.ts`, neuer Block „Datum an der Form (Nachtrag 2 A)“. `zettel(datumszeile)` ist der Getränkehaus-Text aus diesen Zeilen:
    - `Getraenkehaus Friesack`, dann `datumszeile`, dann `24224 1 Carlsberg AF 0,0% 0,5 N1`, `2 x 1,55 0,08 A` und `3,10 0,16 3,26`;
    - dann `Summe Ware 3,10`, `Summe Pfand 0,16`, `Ges.-Summe: EUR 3,26` und `TSE-Start 2026-11-27T 15.11.26 000Z`.
    - Fälle:
      - Für jede der drei Datumszeilen `Darum 27 112026 1616 Beleg 50 Posten 1`, `4 Datum 27 11.2026 16 16 Beleg 50 Posten (4` und `Dan 27.11.2026 16 16` ist `leseMitVorlage(zettel(z), HAUS).datum` `'2026-11-27'`. Heute ergibt sich `'2026-11-15'` aus der TSE-Zeile (gemessen).
      - **Review Focus 1:** Ohne Datumszeile ist `datum` `null`; heute ist es `'2026-11-15'`.
      - Getränkeland: `getraenkeland-sauber` ohne die Zeile `27.11.2026 16:23:06 000-0-00-00000` ergibt `datum` `null`, obwohl die TSE-Zeile darin ein Datum trägt (N2-1). Mit der Zeile bleibt es `'2026-11-27'`.
      - Die bisherigen Datumstests (`vorlagenleser.test.ts:205-209`, „kein Kalendertag“) bleiben unverändert grün.
  - `wahl.test.ts`:
    - `getraenkehaus-app-700` erwartet jetzt `{ ...leseZettel(text), geschaeft: 'getraenkehaus-friesack', datum: '2026-11-27' }` (N2-2). `vorlage` bleibt `null`.
    - **Review Focus 1:** Derselbe Text wie in `vorlagenleser.test.ts`, ohne Datumszeile, gibt über `leseZettelMitVorlagen` `geschaeft` `'getraenkehaus-friesack'` und `datum` `null`, nie `'2026-11-15'`. Erkannt wird über „getraenkehaus“ und „friesack“ in der ersten Zeile (E-P1).
    - Die sechs alten Fixtures und `getraenkeland-app-1050` bleiben `toEqual(leseZettel(text))`.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/vorlagen/index.test.ts src/einkauf/kassenzettel/vorlagenleser.test.ts src/einkauf/kassenzettel/wahl.test.ts`
  Expected: FAIL. „Darum“ und „4 Datum …“ werden nicht erkannt, und die Datumsfälle liefern `'2026-11-15'`. `getraenkehaus-app-700` hat `datum` `null`.
- [ ] **Step 3: Umsetzen**
  - `getraenkehaus-friesack.ts`, `datum`, wörtlich:
    `/^(?:\S{1,3}\s+)?(?:\p{L}{2,}\W{0,2}\s*)?(?<tag>\d{1,2})[.\s]{0,2}(?<monat>\d{2}|\d(?=[.\s]))[.\s]{0,2}(?<jahr>20\d{2})\s+\d{1,2}[:.\s]?\d{2}(?!\d)/iu`
    - Das ist am Zeilenanfang höchstens ein Störstück aus bis zu drei Zeichen und ein beliebiges Wort, dann Tag, Monat, Jahr und Uhrzeit.
    - Am 28.11.2026 im Scratchpad an allen Lesungen aus Step 1 geprüft; die Zeilen kommen aus `zeilenAus`, also ohne Rand und mit einfachem Leerraum.
    - Die Getränkeland-Vorlage bleibt unverändert; ihr Ausdruck hing nie an einem Wort.
  - `vorlagenleser.ts`, `datumVon(vorlage, bereich)`:
    - Die Grenze ist der Index der ersten Zeile, deren Zeilenanfang (`anfang`) mit einem Wort aus der vorhandenen Liste `ende` beginnt, sonst `zeilen.length`.
    - `bereich` sind die Zeilen davor ohne die mit „tse“ in Kleinschrift. Ausdruck und Rückfall `leseDatum(bereich)` lesen nur ihn (N2-1).
  - `wahl.ts`: Mit erkanntem Geschäft trägt das Ergebnis `datum: mitVorlage.datum`; `leseMitVorlage` läuft dabei nur einmal. Der Kommentar nennt N2-2.
- [ ] **Step 4: Grün bestätigen, dazu Gegenprobe am echten Text**

  Run: `npx vitest run src/einkauf/kassenzettel && npx tsc -b --noEmit && npm run lint`
  Expected: PASS.

  Gegenprobe im Scratchpad (Skript nach dem Muster von Task 7, per `jiti` aus dem Repo, keine Ausgabe von Rohtext):
  - Gelesen werden alle gespeicherten Texte des Fotos `n_getraenkehaus` aus `~/dev/scheunenkasse-ocr-spike/ursache/ergebnis/*.jsonl`.
  - Expected: `leseZettelMitVorlagen(text).datum` ist bei jedem Text mit erkanntem Geschäft `'2026-11-27'`.
  - Expected: Bei `n_getraenkeland` bleibt es `null`; in keinem gespeicherten Text steht dort ein Datum (gemessen, E-P6).
- [ ] **Step 5: Commit**
  ```bash
  git add src/einkauf/kassenzettel/vorlagen/getraenkehaus-friesack.ts src/einkauf/kassenzettel/vorlagen/index.test.ts src/einkauf/kassenzettel/vorlagenleser.ts src/einkauf/kassenzettel/vorlagenleser.test.ts src/einkauf/kassenzettel/wahl.ts src/einkauf/kassenzettel/wahl.test.ts
  git commit -m "fix(kassenzettel): read the receipt date by its shape and never from TSE lines" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 10: Erkanntes Geschäft und Menge auf der Prüfseite

**Files:**
- Modify: `src/einkauf/kassenzettel/lieferant.ts`, `lieferant.test.ts`, `KassenzettelPruefen.tsx`, `KassenzettelPruefen.dom.test.tsx`, `ZettelZeile.tsx`, `ZettelZeile.dom.test.tsx`, `KassenzettelErfassung.dom.test.tsx`

**Interfaces:**
- Consumes: `vorlageVon`, `GelesenerZettel.geschaeft`, `PruefZustand.lieferantId` und `.lieferantAusKopf`, `ZettelPosten.menge` (`{ anzahl, einzelCent, abgeleitet } | null`), `<Betrag>`.
- Produces (`lieferant.ts`):
  ```ts
  /** Alle Lieferanten, aktiv oder nicht, deren Namenswoerter (ab vier Buchstaben, mindestens eines) alle im Vorlagennamen stehen. */
  export function passendeLieferanten(vorlagenname: string, lieferanten: readonly ZettelLieferant[]): ZettelLieferant[]
  /** Der Satz unter dem Feld (N2-3), sonst null. */
  export function hinweisZumGeschaeft(
    geschaeft: string | null,
    wahl: { lieferantId: string; lieferantAusKopf: boolean },
    lieferanten: readonly ZettelLieferant[],
  ): string | null
  ```
  - `lieferantAusVorlage` benutzt `passendeLieferanten` und filtert dann `aktiv`. Das Verhalten bleibt; die bisherigen Tests bleiben grün.
- Die Sätze, wörtlich (N2-3), `{name}` ist `vorlageVon(geschaeft).name`:
  - `'Erkannt am Kassenzettel.'`
  - `` `Kassenzettel von „${name}“. Dieses Geschäft gibt es noch nicht.` ``
  - `` `Kassenzettel von „${name}“.` ``
  - `'aus dem Kopf erkannt'`, wie bisher
- Die Menge (C), hinter dem gelesenen Text jedes Postens mit `menge !== null` (Ware und Pfand, abgeleitet oder nicht): ` · {anzahl} × <Betrag cent={einzelCent} />`.

- [ ] **Step 1: Tests schreiben**
  - `lieferant.test.ts`, `hinweisZumGeschaeft`. Bekannte Lieferanten: `haus` (l3, Getränkehaus Friesack, aktiv), `aldi` (l1, Aldi, aktiv).

    | Fall | geschaeft | wahl | lieferanten | Ergebnis |
    | --- | --- | --- | --- | --- |
    | H1 | `null` | `{ '', true }` / `{ '', false }` | [aldi] | `'aus dem Kopf erkannt'` / `null` |
    | H2 | `'getraenkehaus-friesack'` | `{ 'l3', true }` | [haus] | `'Erkannt am Kassenzettel.'` |
    | H3 | ebenso | `{ '', false }` | [aldi] | `'Kassenzettel von „Getränkehaus Friesack“. Dieses Geschäft gibt es noch nicht.'` |
    | H4 | ebenso | `{ '', false }` | [haus mit `aktiv: false`] | `'Kassenzettel von „Getränkehaus Friesack“.'` |
    | H5 | ebenso | `{ '', false }` | [haus, { l6, Getränkehaus, aktiv }] | `'Kassenzettel von „Getränkehaus Friesack“.'` |
    | H6 | ebenso | `{ 'l1', false }` | [aldi, haus] | `null` |
    | H7 | `'unbekannt'` | `{ '', true }` | [aldi] | `'aus dem Kopf erkannt'` |

  - `lieferant.test.ts`: `passendeLieferanten('Getränkehaus Friesack', [haus (inaktiv), aldi])` ergibt nur das inaktive `haus`.
  - `KassenzettelPruefen.dom.test.tsx` (Helfer `zeige`, Zettel mit `geschaeft: 'getraenkehaus-friesack'`):
    - P1: `lieferantId 'l3'`, `lieferantAusKopf true`, [haus]. `Erkannt am Kassenzettel.` steht da, und das Auswahlfeld beschreibt sich damit (`aria-describedby` zeigt auf den Satz). „aus dem Kopf erkannt“ fehlt, und `queryByRole('status')` ist `null`.
    - P2: `lieferantId ''`, [aldi]. Es steht der H3-Satz.
    - P3: `lieferantId ''`, [haus inaktiv]. Der Absatz lautet genau `Kassenzettel von „Getränkehaus Friesack“.`
    - Die bisherigen Fälle zu „aus dem Kopf erkannt“ (`:179`, `:253`, `:255`) bleiben grün.
  - `ZettelZeile.dom.test.tsx`; „Absatz“ ist der Absatz, der „Gelesen: …“ trägt:
    - M1: Ein Warenposten mit `menge { anzahl: 2, einzelCent: 155, abgeleitet: false }` und Text „Carlsberg AF 0,0% 0,5“.
      - `getByText('Gelesen: Carlsberg AF 0,0% 0,5')` bleibt eindeutig. Die Menge steht deshalb als Geschwister-`span` neben dem `span` mit `gelesenId`.
      - Die Beschreibung des Felds bleibt der gelesene Text.
      - Der Absatz hat den Text `/^Gelesen: Carlsberg AF 0,0% 0,5 · 2 × 1,55\s€$/`.
    - M2: ein Pfandposten mit `menge(2, 8)`; der Absatz enthält `/· 2 × 0,08\s€/`.
    - M3: `menge: null`; der Absatz enthält kein „×“.
    - M4: `abgeleitet: true` zeigt die Menge ebenso.
    - M5: Mit einer Lesemarke endet der Absatz auf `/· 2 × 1,55\s€ unsicher gelesen$/`.
  - `KassenzettelErfassung.dom.test.tsx`:
    - V1: Mit `getraenkehaus-app-1050` stehen zusätzlich `· 2 × 1,55 €` und `· 2 × 0,08 €` da.
    - V3: Statt „aus dem Kopf erkannt“ steht `Erkannt am Kassenzettel.`
    - V4: Zusätzlich steht der H3-Satz da.
    - V5 (**Review Focus 3**), Grundlage wie V4. Der Knopf mit Namen `/neu anlegen$/` öffnet den Dialog, und „Speichern“ legt an.
      - `onSpeichern` liefert `{ id: 'l9', name: 'Getränkehaus Friesack', aktiv: true }`.
      - Danach steht das Auswahlfeld auf `l9`, und `queryByText(/^Kassenzettel von/)` ist `null`.
    - Neue Knopfabfragen nehmen `/neu anlegen$/`, damit Task 11 sie nicht anfassen muss.
- [ ] **Step 2: Rot bestätigen**

  Run: `npx vitest run src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx`
  Expected: FAIL. `hinweisZumGeschaeft` und `passendeLieferanten` fehlen; die Sätze und die Menge erscheinen nicht.
- [ ] **Step 3: Umsetzen**
  - `hinweisZumGeschaeft`, in dieser Reihenfolge:
    1. Ohne bekanntes Geschäft (`null`, oder `vorlageVon` kennt es nicht): bei `lieferantAusKopf` der Kopfsatz, sonst `null`.
    2. Bei `lieferantAusKopf`: „Erkannt am Kassenzettel.“
    3. Bei gewähltem Feld (`lieferantId !== ''`): `null`.
    4. Sonst der lange Satz, wenn `passendeLieferanten` leer ist, und der kurze, wenn nicht.
  - `KassenzettelPruefen.tsx`: `const zusatz = hinweisZumGeschaeft(zettel.geschaeft, zustand, lieferanten)`. Das `<p id={kopfId}>` steht bei `zusatz !== null`, und `aria-describedby` folgt derselben Bedingung.
  - `ZettelZeile.tsx`: Die Menge steht im Absatz „Gelesen: …“ zwischen dem `gelesenId`-`span` und „unsicher gelesen“.
- [ ] **Step 4: Grün bestätigen**

  Run: `npx vitest run src/einkauf && npx tsc -b --noEmit && npm run lint && npm run text:woerter && npm run text:umlaute`
  Expected: PASS, Exit 0.
- [ ] **Step 5: Commit**
  ```bash
  git add src/einkauf/kassenzettel/lieferant.ts src/einkauf/kassenzettel/lieferant.test.ts src/einkauf/kassenzettel/KassenzettelPruefen.tsx src/einkauf/kassenzettel/KassenzettelPruefen.dom.test.tsx src/einkauf/kassenzettel/ZettelZeile.tsx src/einkauf/kassenzettel/ZettelZeile.dom.test.tsx src/einkauf/kassenzettel/KassenzettelErfassung.dom.test.tsx
  git commit -m "feat(kassenzettel): show the recognized shop and the read quantity on the review screen" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 11: „Lieferant“ wird „Geschäft“ am Bildschirm

Gemessen am 28.11.2026 mit dem Parser von `text:woerter`: 86 Fundstellen in 19 Dateien für „Lieferant“, „Lieferdatum“ und „Lieferung“, dazu 8 für „Liefertag“, „Lieferschein“ und „Lieferzeile“. `src/index.css`, `src/App.tsx` und `src/einkauf/kassenzettel/lieferant.ts` tragen die Wörter nur in Kommentaren und Bezeichnern und bleiben.

**Files:**
- Modify: `scripts/text-woerter.mjs`, `scripts/text-woerter.test.mjs` und jede Datei der Tabelle unten.
- Tests: jede Erwartung, die einen geänderten Satz zitiert. Fundort: `grep -rln "Lieferant\|Lieferdatum\|Liefertag\|Lieferschein\|Lieferzeile\|Lieferung" src --include='*.test.ts' --include='*.test.tsx'`; zitierte Sätze ändern, Bezeichner nicht. Den SK044-Satz in `src/data/wareneingang.test.ts:129-133` zieht Task 12 nach.

**Interfaces:**
- Consumes: die Sätze aus Task 10.
- Produces: der Wortlaut der Tabelle. Task 14 zitiert ihn in Spezifikation und Hilfe.

Die Tabelle, alt → neu. Stehen zwei Sätze in einer Zeile, ist das eine Zeichenkette oder ein Absatz.

| Datei | alt | neu |
| --- | --- | --- |
| `src/lib/navigation.ts:99` | `Lieferanten` | `Geschäfte` |
| `src/pages/verwaltung/Lieferanten.tsx:231` | `Lieferanten` (Überschrift) | `Geschäfte` |
| `…/Lieferanten.tsx:250`, `:417` | `Der Lieferant wurde nicht gespeichert` | `Das Geschäft wurde nicht gespeichert` |
| `…/Lieferanten.tsx:258` | `Der Lieferant wurde nicht gelöscht` | `Das Geschäft wurde nicht gelöscht` |
| `…/Lieferanten.tsx:279` | `Die Lieferanten werden geladen …` | `Die Geschäfte werden geladen …` |
| `…/Lieferanten.tsx:292` | `Die Lieferanten konnten nicht geladen werden` | `Die Geschäfte konnten nicht geladen werden` |
| `…/Lieferanten.tsx:308` | `Noch kein Lieferant angelegt` | `Noch kein Geschäft angelegt` |
| `…/Lieferanten.tsx:316`, `:395` | `Lieferant anlegen` | `Geschäft anlegen` |
| `…/Lieferanten.tsx:395` | `Lieferant bearbeiten` | `Geschäft bearbeiten` |
| `…/Lieferanten.tsx:320` | `Lieferanten brauchen Sie erst bei der Lieferung.` | `Geschäfte brauchen Sie erst beim Einkauf.` |
| `…/Lieferanten.tsx:487` | `` `Lieferant „${…}“ wirklich löschen?` `` | `` `Geschäft „${…}“ wirklich löschen?` `` |
| `…/Lieferanten.tsx:489` | `Der Lieferant verschwindet aus der Liste und aus der Auswahl beim Einkauf.` | `Das Geschäft verschwindet aus der Liste und aus der Auswahl beim Einkauf.` |
| `src/data/lieferant.ts:126` | `Diesen Lieferanten gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.` | `Dieses Geschäft gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.` |
| `src/data/lieferant.ts:162` | `Zu diesem Lieferanten gehören noch Lieferungen. Er kann nicht gelöscht werden.` | `Zu diesem Geschäft gehören noch Einkäufe. Es kann nicht gelöscht werden.` |
| `src/data/lieferant.ts:169` | `Diesen Lieferanten gibt es nicht mehr. Bitte die Liste neu laden.` | `Dieses Geschäft gibt es nicht mehr. Bitte die Liste neu laden.` |
| `src/data/wareneingang.ts:172` | `Unbekannter Lieferant` | `Unbekanntes Geschäft` |
| `src/pages/verwaltung/EinkaufNeu.tsx:91`, `src/einkauf/kassenzettel/pruefen.ts:38` | `Bitte einen Lieferanten wählen.` | `Bitte ein Geschäft wählen.` |
| `…/EinkaufNeu.tsx:92` | `Bitte das Lieferdatum eintragen.` | `Bitte das Einkaufsdatum eintragen.` |
| `…/EinkaufNeu.tsx:674` | `Lieferanten und Getränke werden geladen …` | `Geschäfte und Getränke werden geladen …` |
| `…/EinkaufNeu.tsx:679` | `Lieferanten und Getränke konnten nicht geladen werden` | `Geschäfte und Getränke konnten nicht geladen werden` |
| `…/EinkaufNeu.tsx:700` | `Kein aktiver Lieferant` | `Kein aktives Geschäft` |
| `…/EinkaufNeu.tsx:706` | `Zur Lieferantenpflege` | `Zu den Geschäften` |
| `…/EinkaufNeu.tsx:711-712` | `Es ist kein aktiver Lieferant angelegt. Ein Einkauf gehört immer zu einem Lieferanten. Sobald einer angelegt und aktiv ist, steht er hier zur Wahl.` | `Es ist kein aktives Geschäft angelegt. Ein Einkauf gehört immer zu einem Geschäft. Sobald eines angelegt und aktiv ist, steht es hier zur Wahl.` |
| `…/EinkaufNeu.tsx:772`, `src/pages/verwaltung/Einkauf.tsx:291`, `src/einkauf/kassenzettel/KassenzettelPruefen.tsx:117` | `Lieferant` (Feld) | `Geschäft` |
| `…/EinkaufNeu.tsx:806`, `KassenzettelPruefen.tsx:156` | `Lieferdatum` (Feld) | `Einkaufsdatum` |
| `KassenzettelPruefen.tsx:151`, `src/einkauf/kassenzettel/LieferantNeuDialog.tsx:35` | `Lieferant neu anlegen` | `Geschäft neu anlegen` |
| `KassenzettelPruefen.tsx:290` | `Bei diesem Lieferanten gibt es am {…} schon einen Einkauf über <Betrag/>. Ist das derselbe Kassenzettel?` | `Bei diesem Geschäft gibt es am {…} schon einen Einkauf über <Betrag/>. Ist das derselbe Kassenzettel?` |
| `LieferantNeuDialog.tsx:88` | `Der Lieferant wurde nicht angelegt` | `Das Geschäft wurde nicht angelegt` |
| `LieferantNeuDialog.tsx:102` | `Ob je Markt ein eigener Lieferant oder ein gemeinsamer wie „Supermarkt“: beides geht.` | `Ob je Markt ein eigenes Geschäft oder ein gemeinsames wie „Supermarkt“: beides geht.` |
| `src/einkauf/kassenzettel/uebernahme.ts:64` | `Ein Preis liegt über dem Höchstwert für eine Lieferzeile. Bitte den Preis prüfen.` | `Ein Preis liegt über dem Höchstwert für eine Zeile des Einkaufs. Bitte den Preis prüfen.` |
| `src/pages/verwaltung/Einkauf.tsx:204` | `Die Lieferungen werden geladen …` | `Die Einkäufe werden geladen …` |
| `…/Einkauf.tsx:213` | `Die Lieferungen werden neu geladen …` | `Die Einkäufe werden neu geladen …` |
| `…/Einkauf.tsx:220` | `Die Lieferungen konnten nicht geladen werden` | `Die Einkäufe konnten nicht geladen werden` |
| `…/Einkauf.tsx:392` | `Es ist noch keine Lieferung gespeichert. Sobald die erste Lieferung erfasst ist, steht sie hier.` | `Es ist noch kein Einkauf gespeichert. Sobald der erste Einkauf erfasst ist, steht er hier.` |
| `…/Einkauf.tsx:412` | `Keine Lieferung im gewählten Zeitraum und mit der gewählten Auswahl. …` | `Kein Einkauf im gewählten Zeitraum und mit der gewählten Auswahl. …` (Rest gleich) |
| `…/Einkauf.tsx:431`, `:451`; `src/pages/verwaltung/MonatsabschlussDetail.tsx:216`, `:229`; `src/pages/verwaltung/Wochenuebersicht.tsx:344` | `Lieferant` (Spaltenkopf, `data-label`) | `Geschäft` |
| `…/Einkauf.tsx:434`, `:454`; `MonatsabschlussDetail.tsx:219`, `:236` | `Lieferdatum` (Spaltenkopf, `data-label`) | `Einkaufsdatum` |
| `Wochenuebersicht.tsx:341`; `src/pages/verwaltung/wochenuebersichtTeile.tsx:16` | `Liefertag` | `Einkaufstag` |
| `wochenuebersichtTeile.tsx:16` | `['Liefertag', 'Lieferant', 'Summe']` | `['Einkaufstag', 'Geschäft', 'Summe']` |
| `MonatsabschlussDetail.tsx:206`; `src/pages/druck/DruckMonatsabschluss.tsx:112`, `:116` (`aria-label`); `src/lib/mailinhalt.ts:506` | `Lieferungen` (Überschrift) | `Einkäufe` |
| `MonatsabschlussDetail.tsx:208` | `Keine Lieferungen in diesem Monat` | `Keine Einkäufe in diesem Monat` |
| `MonatsabschlussDetail.tsx:209` | `In diesem Monat wurde keine Lieferung gespeichert.` | `In diesem Monat wurde kein Einkauf gespeichert.` |
| `src/lib/monatsbericht.ts:370` | `MONAT_KOPF_LIEFERUNGEN = ['Lieferant', 'Lieferdatum', 'Summe']` | `['Geschäft', 'Einkaufsdatum', 'Summe']` |
| `src/lib/monatsbericht.ts:378` | `MONAT_LEER_LIEFERUNGEN = 'Keine Lieferungen in diesem Monat'` | `'Keine Einkäufe in diesem Monat'` |
| `src/auswertung/csv.ts:101` | `'Lieferungen'` (Abschnitt der Monats-CSV) | `'Einkäufe'` |
| `src/auswertung/csv.ts:158` | `['Liefertag', 'Lieferant', 'Summe']` | `['Einkaufstag', 'Geschäft', 'Summe']` |
| `src/auswertung/teiltext.ts:58`, `:82` | `Einkäufe laut Lieferschein …` | `Einkäufe laut Kassenzettel …` |
| `src/pages/Bestand.tsx:68` | `… ein Hinweis auf eine nicht eingetragene Lieferung oder eine überfällige Inventur.` | `… ein Hinweis auf einen nicht eingetragenen Einkauf oder eine überfällige Inventur.` |
| `src/hilfe/inhalt.tsx:251-252` | `…, die Lieferung nur bei der Einheit „Kästen oder Kartons“, der Vorgabe.` | `…, der Einkauf nur bei der Einheit „Kästen oder Kartons“, der Vorgabe.` |
| `inhalt.tsx:299` | `meist ist eine Lieferung nicht eingetragen` | `meist ist ein Einkauf nicht eingetragen` |
| `inhalt.tsx:305-311` (Glossar) | `begriff: 'Lieferung'`, `Was ein Lieferant gebracht hat, erfasst unter „Einkauf“. Eine gespeicherte Lieferung erhöht den Bestand und schreibt den Einkaufspreis fort. Früher: Wareneingang.` | `begriff: 'Einkauf'`, `Was in einem Geschäft gekauft wurde, erfasst unter „Einkauf“. Ein gespeicherter Einkauf erhöht den Bestand und schreibt den Einkaufspreis fort. Früher: Lieferung, Wareneingang.` |
| `inhalt.tsx`, neuer Glossareintrag direkt danach | | `begriff: 'Geschäft'`, `Wo Getränke gekauft werden, etwa ein Getränkemarkt. Jeder Einkauf gehört zu einem Geschäft; die Liste steht unter „Getränke und Preise“ → „Geschäfte“. Früher: Lieferant.` |
| `inhalt.tsx:448` | `Die Abende, das Geld und die Lieferungen einer Woche …` | `Die Abende, das Geld und die Einkäufe einer Woche …` |
| `inhalt.tsx:666` | `Eine Lieferung wurde nicht eingetragen, oder …` | `Ein Einkauf wurde nicht eingetragen, oder …` |
| `inhalt.tsx:883` | `Wer Getränke liefert. Die Liste steht beim Erfassen einer Lieferung zur Auswahl.` | `Wo Getränke gekauft werden. Die Liste steht beim Erfassen eines Einkaufs zur Auswahl.` |
| `inhalt.tsx:894-896` | `Nur aktive Lieferanten stehen bei einer neuen Lieferung zur Wahl. Wer nicht mehr liefert, wird deaktiviert, nicht gelöscht: Alte Lieferscheine behalten ihren Namen.` | `Nur aktive Geschäfte stehen bei einem neuen Einkauf zur Wahl. Ein Geschäft, bei dem nicht mehr gekauft wird, wird deaktiviert, nicht gelöscht: Alte Einkäufe behalten seinen Namen.` |
| `inhalt.tsx:1015` | `„Von“, „Bis“, „Lieferant“ und „Getränk“` | `„Von“, „Bis“, „Geschäft“ und „Getränk“` |
| `inhalt.tsx:1025` | `„Lieferant“ und „Lieferdatum“ wählen.` | `„Geschäft“ und „Einkaufsdatum“ wählen.` |
| `inhalt.tsx:1049` | `… ein inaktives Getränk oder ein inaktiver Lieferant.` | `… ein inaktives Getränk oder ein inaktives Geschäft.` |
| `inhalt.tsx:1075` | `ist ein Lieferant mit passendem Namen angelegt, wird er vorgewählt; sonst ist „Lieferant neu anlegen“ …` | `ist ein Geschäft mit passendem Namen angelegt, wird es vorgewählt; sonst ist „Geschäft neu anlegen“ …` (Task 14 schreibt den Punkt neu) |
| `inhalt.tsx:1079`, `:1087` | `desselben Lieferanten` | `desselben Geschäfts` |
| `inhalt.tsx:1235` | `… Abende, Geld und Lieferungen einer Woche.` | `… Abende, Geld und Einkäufe einer Woche.` |
| `inhalt.tsx:1265` | `… und welche Lieferungen eingegangen sind.` | `… und welche Einkäufe erfasst wurden.` |
| `inhalt.tsx:1302` | `nach dem Liefertag` | `nach dem Einkaufstag` |
| `inhalt.tsx:1334` | `Umsatz, Lieferungen, Abrechnungen, …` | `Umsatz, Einkäufe, Abrechnungen, …` |

- [ ] **Step 1: Wächter schärfen und rot sehen**
  - `scripts/text-woerter.mjs`, `VERBOTEN`: Ein neuer Eintrag `'Lieferant|Lieferdatum|Liefertag|Lieferschein|Lieferzeile'` steht hinter dem 3.20-Eintrag. Sein Kommentar nennt Spezifikation 3.25 und N2-4: „Lieferung“ bleibt erlaubt, weil Sätze der Datenbank und gespeicherte Hinweissätze es weiter tragen.
  - Der Kopfkommentar (Abschnitt „WORTE, DIE ABSICHTLICH FEHLEN“) nennt „Lieferung“ mit diesem Grund.
  - Der Kommentar am 3.20-Eintrag sagt nicht mehr, dass Liste, Monatsabrechnung und CSV „Lieferung“ behalten.
  - `scripts/text-woerter.test.mjs`, neu „meldet Lieferant und seine Verwandten, erlaubt Lieferung“:
    - `befundeImQuelltext("const a = 'Bitte einen Lieferanten wählen.'\nconst b = <th>Lieferdatum</th>\nconst c = 'Liefertag'\nconst d = 'laut Lieferschein'\nconst e = 'eine Lieferzeile'\n", 'a.tsx')` ergibt die Wörter `['Lieferant', 'Lieferdatum', 'Liefertag', 'Lieferschein', 'Lieferzeile']` in den Zeilen 1 bis 5.
    - `befundeImQuelltext("const a = 'Eine Lieferung kam nachträglich dazu.'\nconst lieferantId = 'l1'\nconst s = 'lieferant(name)'\nconst f = 'Früher: Lieferant.'\n", 'a.ts')` ergibt `[]`.

  Run: `npm run test:tools && npm run text:woerter`
  Expected: `test:tools` grün; `text:woerter` endet mit Exit 1 und Befunden in den Dateien der Tabelle (Anzahl festhalten).
- [ ] **Step 2: Sätze ändern** nach der Tabelle, Datei für Datei. Danach steht in `src/` außerhalb von Kommentaren, Bezeichnern und Tests kein Treffer mehr für „Lieferung“ in einem Bildschirmtext. Nachgemessen wird mit demselben Parser im Scratchpad, wie am 28.11.2026; nur noch `src/lib/mailinhalt.fixtures.ts:188` (eine eingegebene Begründung) bleibt.
- [ ] **Step 3: Tests nachziehen**
  - Alle Erwartungen, die einen alten Satz zitieren, bekommen den neuen; Bezeichner bleiben.
  - `src/hilfe/inhalt.test.tsx`, `PAARE`: `['Lieferung', 'Wareneingang']` wird `['Einkauf', 'Wareneingang']`. Dazu kommen `['Einkauf', 'Lieferung']` und `['Geschäft', 'Lieferant']`.
  - Der Test „nennt den Weg zur Lieferung …“ sucht `begriff === 'Einkauf'`.
  - **Review Focus 4**, `src/lib/mailinhalt.test.ts`:
    - Die Überschriften lauten `['Hinweise', 'Summen', 'Abrechnungen', 'Einkäufe']`.
    - „Fassung 1“ zeigt `['Summen', 'Abrechnungen', 'Einkäufe']`.
    - `MONAT_LEER_LIEFERUNGEN` ist `'Keine Einkäufe in diesem Monat'`.
    - Die gespeicherte Begründung „Eine Lieferung kam nachträglich dazu.“ bleibt wörtlich.
  - `src/auswertung/csv.test.ts`: `'Einkäufe;Brauerei;15.08.2026;;240,00;;'` und `'Einkaufstag;Geschäft;Summe'`.
- [ ] **Step 4: Grün bestätigen**

  Run: `npx tsc -b --noEmit && npm run lint && npx vitest run && npm run test:tools && npm run text:woerter && npm run text:umlaute && /opt/homebrew/bin/deno check --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/index.ts && /opt/homebrew/bin/deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/`
  Expected: alles grün, `text:woerter` meldet „Keine alten Wörter in Bildschirmtexten.“
- [ ] **Step 5: Commit**
  - Hinzugefügt wird mit Namen: die Dateien der Tabelle, die zwei Skripte und jede Testdatei aus Step 3 (`git diff --name-only -- '*.test.*'`). `git status --short` zeigt danach nur noch die Fotos und das PDF im Wurzelordner als unversioniert.
  ```bash
  git add scripts/text-woerter.mjs scripts/text-woerter.test.mjs src/lib/navigation.ts src/lib/monatsbericht.ts src/lib/mailinhalt.ts src/pages/verwaltung/Lieferanten.tsx src/pages/verwaltung/EinkaufNeu.tsx src/pages/verwaltung/Einkauf.tsx src/pages/verwaltung/MonatsabschlussDetail.tsx src/pages/verwaltung/Wochenuebersicht.tsx src/pages/verwaltung/wochenuebersichtTeile.tsx src/pages/druck/DruckMonatsabschluss.tsx src/pages/Bestand.tsx src/data/lieferant.ts src/data/wareneingang.ts src/einkauf/kassenzettel/pruefen.ts src/einkauf/kassenzettel/KassenzettelPruefen.tsx src/einkauf/kassenzettel/LieferantNeuDialog.tsx src/einkauf/kassenzettel/uebernahme.ts src/auswertung/csv.ts src/auswertung/teiltext.ts src/hilfe/inhalt.tsx
  git add <jede Testdatei aus Step 3, mit Namen>
  git commit -m "feat(einkauf): call the supplier a shop on screen and keep the old words out" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```
  - Hinweis für Task 15: Dieser Commit ändert `src/lib/monatsbericht.ts` und `src/lib/mailinhalt.ts`, also muss `mail-versand` vor dem Merge neu deployt werden.

---

### Task 12: Die Sätze der Datenbank (SK044, SK045)

**Files:**
- Create: `supabase/migrations/20261128100000_geschaeft_saetze.sql`
- Modify: `supabase/tests/250_bildschirmwoerter.sql`, `supabase/tests/320_kassenzettel_zuordnung.sql:717`, `src/data/wareneingang.test.ts:129-133`

**Interfaces:**
- Consumes:
  - die jüngsten Fassungen `public.wareneingang_buchen(uuid, uuid, date, jsonb)` aus `20261125140000_lieferung_packung.sql:28-268` (Rechte `:270-271`);
  - `public.kassenzettel_zuordnungen_speichern(uuid, jsonb, jsonb)` aus `20261126100000_kassenzettel_zuordnung.sql:263-551` (Rechte `:558-559`).
  - Keine spätere Migration fasst sie an (gemessen am 28.11.2026).
- Produces, wörtlich:
  - SK044, in beiden Funktionen: `'Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.'`
  - SK045, nur in `wareneingang_buchen`: `'Das Einkaufsdatum ist unplausibel. Bitte einen Tag der letzten zwölf Monate eintragen.'`
  - Signaturen, Codes und Rechte bleiben gleich. Der Client reicht die Sätze unverändert durch.

- [ ] **Step 1: Prüfungen schreiben**
  - `320_kassenzettel_zuordnung.sql:717`: `('SK044', 'SK044 Das Geschäft ist unbekannt oder nicht mehr aktiv. Bitte ein anderes wählen.')`.
  - `250_bildschirmwoerter.sql`:
    - Neue Musterzeile `('Lieferant', 'Lieferant')`. Ein Kommentar sagt, warum `Lieferdatum`, `Lieferschein` und `Lieferung` hier fehlen (N2-4): Der Hinweissatz der Monatsabrechnung und die übrigen Sätze von `wareneingang_buchen` behalten sie.
    - Drei Positivproben nach dem Muster der Probe für `bestand_korrigieren`: SK044 in `public.wareneingang_buchen`, SK044 in `public.kassenzettel_zuordnungen_speichern` und SK045 in `public.wareneingang_buchen`, je mit dem Satz oben.
  - `src/data/wareneingang.test.ts:129-133`: Der Satz im Fake wird der neue SK044-Satz.
- [ ] **Step 2: Rot bestätigen** (dev, noch ohne Migration)

  Run: `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1; cat supabase/.temp/project-ref; npm run test:db`
  Expected: Die Ref ist `swgzdjwxedstqaednphx`. Es FAILen der SK044-Fall in 320, „kein „Lieferant“ in einem Funktionssatz“ mit genau den zwei Funktionen und die drei Positivproben.
- [ ] **Step 3: Migration schreiben**
  - Kopfkommentar umlautfrei nach dem Muster von `20261125140000_lieferung_packung.sql:15-27`:
    - Spezifikation 3.25 und Nachtrag 2 E;
    - die zwei Quellen mit Zeilen;
    - geändert sind ausschliesslich die zwei SK044-Zeilen und die SK045-Zeile;
    - Signatur, Guard, `security definer`, `set search_path = ''`, Fehlercodes und revoke/grant stehen wie dort;
    - die Signatur bleibt, damit keine Überladung als Waise zurückbleibt;
    - Wächter sind 210, 250 und 320.
  - Beide Rümpfe werden wörtlich kopiert. Bei `kassenzettel_zuordnungen_speichern` wird `create function` zu `create or replace function`.
  - Dahinter steht je wörtlich `revoke all on function … from public, anon;` und `grant execute on function … to authenticated;`.
  - Kein `comment on`: `create or replace` behält den Kommentar.
- [ ] **Step 4: Rumpf gegenlesen**

  Run: `diff <(sed -n '28,268p' supabase/migrations/20261125140000_lieferung_packung.sql) <(sed -n '<anfang>,<ende>p' supabase/migrations/20261128100000_geschaeft_saetze.sql)` und dasselbe für `20261126100000_kassenzettel_zuordnung.sql:263-551`
  Expected: Im ersten Diff ändern sich genau die zwei Zeilen SK044 und SK045. Im zweiten ändern sich genau die erste Zeile (`create` → `create or replace`) und die SK044-Zeile.
- [ ] **Step 5: Nach dev spielen, Abbild vorher und nachher** (ein Bash-Aufruf)

  Run:
  ```bash
  export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1
  [ "$(cat supabase/.temp/project-ref)" = "swgzdjwxedstqaednphx" ] || exit 1
  npm run --silent db:abbild > <scratchpad>/abbild-dev-vorher.txt
  npx supabase@latest db push --remote --dry-run </dev/null
  ```
  Expected: Der Trockenlauf nennt genau `20261128100000_geschaeft_saetze.sql`. Danach im nächsten Aufruf, mit derselben Token- und Ref-Zeile davor:
  ```bash
  npx supabase@latest db push --remote --yes </dev/null
  npm run --silent db:abbild > <scratchpad>/abbild-dev-nachher.txt
  diff <scratchpad>/abbild-dev-vorher.txt <scratchpad>/abbild-dev-nachher.txt
  ```
  Expected: Der Push meldet „Finished“. Der Diff ändert genau zwei Zeilen, die `rumpf=` von `public.wareneingang_buchen` und von `public.kassenzettel_zuordnungen_speichern`; Rechte- und Signaturzeilen bleiben gleich.
- [ ] **Step 6: Grün bestätigen**

  Run: `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1; npm run test:db && npm run db:abgleich -- <scratchpad>/abbild-dev-nachher.txt && npx vitest run src/data/wareneingang.test.ts`
  Expected: alles grün, auch 210 (SK044/SK045 über den Code) und 250.
- [ ] **Step 7: Commit**
  ```bash
  git add supabase/migrations/20261128100000_geschaeft_saetze.sql supabase/tests/250_bildschirmwoerter.sql supabase/tests/320_kassenzettel_zuordnung.sql src/data/wareneingang.test.ts
  git commit -m "feat(db): call the supplier a shop in the purchase rejection sentences" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 13: Messung mit Datum, Chromium und Chrome des Inhabers

Wie in Task 7 wird nachgeparst; Bildvorbereitung und Texterkennung bleiben unverändert. Tasks 10 bis 12 ändern das Lesen nicht, gemessen wird also der Stand nach Task 9.

**Files:**
- Modify (außerhalb des Repos): `~/dev/scheunenkasse-ocr-spike/ursache/parser/vorlagen-messung.ts`
- Modify: dieser Plan, Abschnitt „Messergebnis“

**Interfaces:**
- Consumes: `leseZettel`, `leseZettelMitVorlagen`, `erkenneVorlage`, `pruefeZettel` aus dem Repo; `lade`, `bewerte`, `kaskade` aus `ursache/auswerten.mjs`.
- Produces: `vorlagen-messung.ts --engine <name>`, Vorgabe `chromium`. Gelesen werden die Texte mit `e.engine === name`.

- [ ] **Step 1: Skript erweitern**
  - Neu ist das Argument `--engine`.
  - Neu ist die Spalte Datum je Foto, vorher/nachher, mit der Grundwahrheit `{ n_getraenkehaus: '2026-11-27', n_getraenkeland: '2026-11-27' }` im Skript.
    - „Datum richtig“ heißt gleich der Grundwahrheit.
    - „Datum falsch“ heißt nicht `null` und ungleich der Grundwahrheit; das ist der stille Fehler beim Datum.
  - Im App-Ablauf wird das Datum des gewählten Laufs ausgegeben.
  - Invariante, Bewertung und „neu still“ bleiben wie in Task 7.
- [ ] **Step 2: Messen (Chromium)**

  Run: `cd ~/dev/scheunenkasse-ocr-spike/ursache && /Users/danielagawes/dev/Scheunenkasse/node_modules/.bin/jiti parser/vorlagen-messung.ts --engine chromium`
  Expected:
  - Invariante 0 Verstöße, neu still 0, Fürstenberg ohne Vorlage. Die Zahlen der Tabelle aus Task 7 sind unverändert.
  - `n_getraenkehaus`: Datum richtig nachher 4/4 und Datum falsch 0. Im App-Ablauf steht nachher 27.11.2026.
  - `n_getraenkeland`: Datum nachher gleich vorher (0/4, `null`; in keinem Text steht ein Datum).
- [ ] **Step 3: Controller-Schritt, Chrome des Inhabers.** Implementer überspringen ihn und melden „Controller-Schritt offen“.
  - `cd ~/dev/scheunenkasse-ocr-spike/ursache && ../node_modules/.bin/vite build && sh start.sh`
  - Im Chrome des Inhabers (`claude-in-chrome`) `http://localhost:4180/` öffnen und auf `window.__bereit === true` warten. `navigator.userAgent` wird notiert.
  - Je Schritt von `PLAENE.nutzer28` (`plaene.mjs`) wird derselbe Aufruf wie in `treiber.mjs` ausgeführt (`window.kontrolle(foto)` bzw. `window.zellen(foto, prep, zellen)`).
  - Jede Ergebniszeile kommt als `{ engine: 'chrome158', plan: 'nutzer28', ...e }` nach `ergebnis/nutzer28-chrome158.jsonl`, außerhalb des Repos. Ausgegeben wird kein Rohtext.
  - `sh stop.sh`, danach Step 2 mit `--engine chrome158`.
  - Expected:
    - Kontrolle `true` bei allen drei Fotos.
    - `n_getraenkehaus`: Jeder Text mit erkannter Vorlage hat das Datum 27.11.2026, Datum falsch 0, und der App-Ablauf ist voll mit 27.11.2026.
    - Invariante 0 und neu still 0.
- [ ] **Step 4: Bei einem Verstoß anhalten** wie in Task 7, Step 4.
- [ ] **Step 5: Eintragen.** Unter „Messergebnis“ kommt ein Unterabschnitt „Nachtrag 2 (Task 13)“, je Engine mit Version, Datum, Invariante, neu still und Datum richtig/falsch je Foto (vorher/nachher), dazu der App-Ablauf. Ohne Rohtext und ohne Namen.
- [ ] **Step 6: Commit**
  ```bash
  git add docs/superpowers/plans/2026-11-28-kassenzettel-vorlagen.md
  git commit -m "docs(plan): record the date measurement in Chromium and in the owner's Chrome" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 14: Spezifikation 3.25, Entwurf, Hilfe, Verfahrensdokumentation, Gesamtlauf

**Files:**
- Modify: `spezifikation_scheunenkasse.md`, `docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md`, `src/hilfe/inhalt.tsx`, `src/hilfe/inhalt.test.tsx`, `docs/verfahrensdokumentation.md`

- [ ] **Step 1: Spezifikation**
  - Kopf: `Version 3.25`, `Stand:` der Tag des Commits.
  - Neue Zeile „Änderung 3.25:“ über 3.24, mit Verweis auf Nachtrag 2 des Entwurfs und die Entscheidungen vom 28.11.2026. Inhalt:
    - A mit N2-1 und N2-2;
    - B mit den drei Sätzen aus Task 10, wörtlich;
    - C mit „· {Anzahl} × {Einzelpreis}“ für alle Bons;
    - D mit der Wortliste der Global Constraints (Nachtrag 2) und N2-4. Das hebt die Ausnahmen aus 3.20 auf. Der Wächter `text:woerter` meldet `Lieferant|Lieferdatum|Liefertag|Lieferschein|Lieferzeile`; interne Namen und Routen bleiben;
    - E mit Migration `20261128100000_geschaeft_saetze.sql` und beiden Sätzen, wörtlich; die Prüfungen sind 250 und 320;
    - F, das Redeploy von `mail-versand` vor dem Merge.
    - 3.25 überholt aus 3.24 „Keine Migration“ und „kein Redeploy von `mail-versand`“, und der Doppelhinweis heißt jetzt „Bei diesem Geschäft …“.
  - F-74: ein Absatz „*Ergänzung 3.25:* …“ zu A bis C. F-22: ein Absatz „*Ergänzung 3.25:* Am Bildschirm heißen Lieferanten „Geschäfte“ (Menüpunkt „Geschäfte“).“
  - Abschnitt 2, Spalte „am Bildschirm“:
    - Die Zeile „Wareneingang“ lautet „Einkauf“, mit Knopf „Einkauf speichern“ und Feld „Einkaufsdatum“.
    - Neue Zeile „Lieferant | Wo eingekauft wird, als einfache Stammdaten mit Name und Kontakt (F-22) | Geschäft; Menüpunkt „Geschäfte““.
    - In der Zeile „Gebinde“ wird „in der Lieferung“ zu „im Einkauf“.
- [ ] **Step 2: Entwurf.** Am Ende kommt „Im Plan entschieden (Nachtrag 2)“ mit N2-1 bis N2-4, je ein Satz samt Grund.
- [ ] **Step 3: Hilfe** (`src/hilfe/inhalt.tsx`, Abschnitt `einkauf`, `woraufAchten`)
  - Der Punkt von 3.24 wird, wörtlich: „Kassenzettel vom Getränkehaus Friesack und vom Getränkeland Friesack werden nach dem Aufbau dieser Geschäfte gelesen und damit genauer. Ist ein Geschäft mit passendem Namen angelegt, wird es vorgewählt, und darunter steht „Erkannt am Kassenzettel.“; sonst steht dort der Name vom Kassenzettel, und „Geschäft neu anlegen“ ist damit vorbelegt.“
  - Neuer Punkt direkt danach, wörtlich: „Hinter dem gelesenen Text einer Zeile stehen die gelesene Anzahl und der Einzelpreis, wenn der Kassenzettel sie nennt.“ Kein „€“ im Hilfetext (CLAUDE.md, Geld).
  - `inhalt.test.tsx`: Der Text von `einkauf` enthält `Erkannt am Kassenzettel.` und `die gelesene Anzahl und der Einzelpreis`.
- [ ] **Step 4: Verfahrensdokumentation**
  - Neue Versionszeile `0.1.19` mit Datum, Kapiteln und dem Satz, dass Spezifikation 3.25 die Bildschirmwörter „Geschäft“, „Einkauf“ und „Einkaufsdatum“ einführt.
  - Tabelle „Fachbegriff und Bildschirmwort“: `Wareneingang | Einkauf`, neu `Lieferant | Geschäft`.
  - In Kapitel 3 werden die zitierten Bildschirmwörter („…“) nachgezogen: „Lieferung erfassen“ → „Einkauf erfassen“, „Lieferung speichern“ → „Einkauf speichern“.
  - Fließtext in Fachbegriffen bleibt, wie die Spezifikation es hält.
- [ ] **Step 5: CLAUDE.md** bleibt unverändert. Nachtrag 2 ändert keine Regel, und `grep -n "Lieferant" CLAUDE.md` ergibt nichts.
- [ ] **Step 6: Gesamtlauf**

  Run: `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1; npx tsc -b --noEmit && npm run lint && npx vitest run && npm run test:tools && npm run text:woerter && npm run text:umlaute && npm run vd:abgleich && npx vite build && npm run texterkennung:build && /opt/homebrew/bin/deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/ && npm run test:db`
  Expected: alles grün, Exit 0.
- [ ] **Step 7: Commit**
  ```bash
  git add spezifikation_scheunenkasse.md docs/superpowers/specs/2026-11-28-kassenzettel-vorlagen-design.md src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx docs/verfahrensdokumentation.md
  git commit -m "docs(spec): record shop words, visible shop and quantity, and date by shape in 3.25" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  ```

---

### Task 15: prod und `mail-versand` (HALT für den Controller)

**Nur auf ausdrückliches Wort des Projektinhabers, und vor dem Merge.** Implementer führen diesen Task nie aus. Ohne dieses Wort endet die Ausführung nach Task 14, und der Controller meldet „bereit für prod“.

Die Reihenfolge ist: Migration in prod, dann `mail-versand` in dev und prod, dann der Merge. Der Deploy läuft vom **endgültigen** Kopf des Branches, nach Task 14 und nach jeder Nacharbeit; ein späterer Commit an einem geteilten Modul verlangt einen neuen Deploy.

- [ ] **Step 1: Ausflug A, nur ansehen**
  - Der Block „Ausflug A: nur ansehen“ aus `docs/runbook.md` („Eine Etappe nach prod bringen“) wird wörtlich übernommen, als ein Bash-Aufruf mit `EOF` in Spalte 0. `<versionen>` ist `20261128100000 20261128110000` (die zweite aus der Fixwelle nach der Abschlussdurchsicht 2).
  - Expected:
    - Der Trockenlauf nennt `"project_ref":"cvyvclvxoiozyskdlgxg"` und genau `20261128100000_geschaeft_saetze.sql` und `20261128110000_monatsabschluss_satz.sql`.
    - Das Prüfskript meldet `ok {…"offen":["20261128100000","20261128110000"],"fern":0,"ab":0}`.
    - Am Ende steht `trap: swgzdjwxedstqaednphx`.
- [ ] **Step 2: Ausflug B, einspielen**
  - Unmittelbar vorher, mit dev verknüpft, wird `npm run db:abbild > <scratchpad>/abbild-dev.txt` frisch gezogen (Token im selben Aufruf).
  - Dann der Block „Ausflug B: einspielen“ aus demselben Abschnitt, wörtlich, mit derselben Version.
  - Expected:
    - Der Push meldet „Finished“, und am Ende steht `trap: swgzdjwxedstqaednphx`.
    - `diff <scratchpad>/abbild-dev.txt ae_localdocs/abbild-prod.txt` zeigt nur `erweiterung pgtap`, also gleiche `rumpf=` für alle drei Funktionen.
- [ ] **Step 3: `mail-versand` neu deployen, erst dev, dann prod**
  - Vorher: `git status --short` zeigt nur die Fotos und das PDF. `git log -1 --format=%H` wird notiert, und `/opt/homebrew/bin/deno test --frozen --config supabase/functions/mail-versand/deno.json supabase/functions/mail-versand/` läuft grün.

  Run, je Ref (`swgzdjwxedstqaednphx`, dann `cvyvclvxoiozyskdlgxg`), ohne Verknüpfung (Runbook 1.1, Schritt 2):
  `export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"; [ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1; npx supabase@latest functions deploy mail-versand --use-api --remote=<ref> --yes && curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://<ref>.supabase.co/functions/v1/mail-versand`
  Expected: Die CLI meldet „Deployed Functions.“ mit den sieben geteilten Modulen, danach steht `401`.
- [ ] **Step 4: Merge und Live-Prüfung**
  - Der Workflow „Datenbanktests“ und die CI laufen grün, dann folgt der Fast-Forward-Merge. Der Merge ist das Deployment.
  - Live wird am App-Chunk gemessen, an „Erkannt am Kassenzettel.“ und „Geschäft neu anlegen“, nicht am Index-Chunk (Memory „Netlify-Verknüpfung“).
  - `auth-konfig.mjs` und `mail-konfig.mjs` sind nicht nötig; weder Auth-Einstellungen noch Secrets sind berührt.
  - Der Nutzerbrief folgt nach dem Live-Gang (G) und ist nicht Teil dieses Plans.

---

## Messergebnis

Gemessen am 28.11.2026 in Chromium 151.0.7922.34 durch Nachparsen der gespeicherten Texte mit dem Stand des Branches (Kopf 2e4452d). Zahlen, Beträge und Urteile; kein Rohtext, keine Namen.

- Datum, Chromium-Version: 28.11.2026, Chromium 151.0.7922.34
- Texte des Branches gleich den gespeicherten (Task 7, Step 1): 12 / 12 (Kontrolle `true` bei allen drei Fotos)
- Invariante „ohne Vorlage tiefengleich“: 0 Verstöße bei 359 Texten (363 Texte insgesamt, entdoppelt nach Foto und Text, nur Chromium; 4 mit erkannter Vorlage, alle am Getränkehaus-Foto)
- Neu still: 0 (über alle Fotos)
- Gemessen nur in Chromium (363 Texte); die 711 gespeicherten Texte verteilen sich auf Chromium und WebKit.
- Fürstenberg: in keinem der 4 Texte eine Vorlage erkannt (Review Focus 1).

Bewertet wird gegen die Grundwahrheit des Fotos; „still“ heißt: Probe stimmt, aber ein Posten falsch oder fehlend. Die Hoffmann-, Lidl- und IMG-Zeilen tragen Vorlagen nie und bleiben unverändert; ihre Zählung zeigt nur, dass sich nichts verschiebt.

| Foto | Texte | Vorlage erkannt | stimmt vorher/nachher | voll vorher/nachher | still vorher/nachher |
| --- | --- | --- | --- | --- | --- |
| n_getraenkehaus | 4 | getraenkehaus-friesack: 4 | 0/2 | 0/2 | 0/0 |
| n_getraenkeland | 4 | keine | 2/2 | 0/0 | 2/2 |
| n_fuerstenberg | 4 | keine | 0/0 | 0/0 | 0/0 |
| hoffmann_rechts | 27 | keine | 2/2 | 1/1 | 1/1 |
| hoffmann_links | 25 | keine | 2/2 | 2/2 | 0/0 |
| img2686 | 30 | keine | 0/0 | 0/0 | 0/0 |
| doppel | 30 | keine | 1/1 | 1/1 | 0/0 |
| hoffmann_rechts_exif6 | 27 | keine | 3/3 | 2/2 | 1/1 |
| lidl2_12mp | 30 | keine | 26/26 | 26/26 | 0/0 |
| lidl2_12mp_exif6 | 29 | keine | 25/25 | 25/25 | 0/0 |
| hoffmann_rechts_q92 | 19 | keine | 2/2 | 0/0 | 2/2 |
| hoffmann_links_q92 | 19 | keine | 0/0 | 0/0 | 0/0 |
| img2686_q92 | 22 | keine | 0/0 | 0/0 | 0/0 |
| doppel_q92 | 22 | keine | 0/0 | 0/0 | 0/0 |
| hoffmann_rechts_exif6_q92 | 19 | keine | 1/1 | 0/0 | 1/1 |
| lidl2_12mp_q92 | 22 | keine | 18/18 | 18/18 | 0/0 |
| lidl2_12mp_exif6_q92 | 22 | keine | 18/18 | 18/18 | 0/0 |
| img2688 | 4 | keine | 0/0 | 0/0 | 0/0 |
| img2688_q92 | 4 | keine | 0/0 | 0/0 | 0/0 |

Getränkeland: Stand unverändert gleich dem heutigen (ein Posten 6,90, stimmt); zählt vorher schon als still, laut Entwurf §7 hingenommen, nicht neu.

| App-Ablauf 700 nach 1050, Zuschnitt app | vorher | nachher |
| --- | --- | --- |
| n_getraenkehaus | Posten Ware 0,08, Summe 3,10, stimmt nicht, nicht voll | Ware 3,10 + Pfand 0,16, Summe 3,26, stimmt, voll |
| n_getraenkeland | Ware 6,90, Summe 6,90, stimmt, nicht voll (still, hingenommen) | gleich vorher |
| n_fuerstenberg | Ware 59,21, keine Summe gelesen, stimmt nicht | gleich vorher |

### Nachtrag 2 (Task 13)

Gemessen am 28.11.2026 durch Nachparsen derselben gespeicherten Texte (Bildvorbereitung und Texterkennung unverändert) mit dem Stand des Branches (Kopf 7701fdf). Datum „richtig“ heißt gleich der Grundwahrheit, „falsch“ heißt nicht `null` und ungleich der Grundwahrheit (der stille Fehler), sonst `null`. Angegeben ist richtig/falsch/`null` je Foto, vorher (`leseZettel`) und nachher (`leseZettelMitVorlagen`). Kein Rohtext, keine Namen.

**Chromium 151.0.7922.34 (headless), 28.11.2026**

- Texte: 363 (entdoppelt), 4 mit erkannter Vorlage, alle am Getränkehaus-Foto.
- Invariante „ohne Vorlage tiefengleich“: 0 Verstöße bei 359 Texten.
- Neu still: 0 (über alle Fotos). Die Zahlen der Tabelle oben sind unverändert.
- Fürstenberg: in keinem Text eine Vorlage.

| Foto | Texte | Datum vorher (richtig/falsch/null) | Datum nachher (richtig/falsch/null) |
| --- | --- | --- | --- |
| n_getraenkehaus (27.11.2026) | 4 | 1/0/3 | 4/0/0 |
| n_getraenkeland (27.11.2026) | 4 | 0/0/4 | 0/0/4 |
| n_fuerstenberg (25.11.2026) | 4 | 1/0/3 | 1/0/3 |

- Datum falsch: 0 bei allen drei Fotos, vorher wie nachher. Beim Getränkehaus tragen alle 4 Texte mit erkannter Vorlage das Datum 27.11.2026.
- Getränkeland: nachher gleich vorher, in keinem Text steht ein Datum.

| App-Ablauf 700 nach 1050, Zuschnitt app | Datum vorher | Datum nachher |
| --- | --- | --- |
| n_getraenkehaus | `null` | 27.11.2026 (Ware 3,10 + Pfand 0,16, Summe 3,26, stimmt, voll) |
| n_getraenkeland | `null` | `null` (gleich vorher) |
| n_fuerstenberg | 25.11.2026 | 25.11.2026 (gleich vorher) |

**Chrome des Inhabers (Controller-Schritt, Task 13 Step 3), 28.11.2026:** gemessen mit Playwright über den installierten Google Chrome (Kanal `chrome`, dieselbe Engine wie der Browser des Inhabers, `Chrome/158`), Pläne `kontrolle`, `nutzer28`, `neu` und `kern` (alle Fotos), danach `vorlagen-messung.ts --engine chrome`.
- Kontrolle: byte-gleich bei allen Fotos.
- 138 Texte, davon 134 ohne Vorlage: Invariante 0 Verstöße; neu still 0.
- Fürstenberg und alle älteren Fotos: keine Vorlage.
- Getränkehaus: Vorlage in 4 von 4 Texten; App-Ablauf voll (Summe 3,26 €, Ware 3,10 € + Pfand 0,16 €, Datum 27.11.2026).
- Datum richtig/falsch/null vorher → nachher: Getränkehaus 1/0/3 → 3/0/1, Getränkeland 0/0/4 → 0/0/4, Fürstenberg 1/0/3 → 1/0/3. Falsche Daten: 0.
- Getränkeland: unverändert (ein Posten 6,90 € samt Pfand, schon vorher still; bekannte Grenze).
- Zusätzlich Ende-zu-Ende in der Vorschau (dev) im Chrome des Inhabers: Satz zum Geschäft, Datum „vom Zettel“, Menge je Zeile, „Erkannt am Kassenzettel.“ und der Hinweis auf doppelte Erfassung bestätigt; Fürstenberg nach Fix B1 ohne Vorwahl.
