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
