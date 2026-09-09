# Etappe 6 — Der Storno: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:subagent-driven-development`.
> Ein frischer Umsetzer je Aufgabe, danach Review, danach enge Nachprüfung des Fix-Diffs.
> Die Schritte tragen Kästchen (`- [ ]`) zum Abhaken.

**Herkunft:** `docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md`, vom Nutzer
freigegeben am 08.09.2026 nach drei adversarischen Gegenprüfungsrunden (91 Befunde, 62
gehalten und eingearbeitet). Ledger dieser Etappe:
`.superpowers/sdd/2026-09-08-etappe-6-storno/progress.md`. Die Rulings R1–R176 aus den
Etappen 3 bis 5 gelten weiter; diese Etappe vergibt **R177 aufwärts**.

**Goal:** Ein Verwalter findet am Tresen einen gebuchten Bon in einer Liste, nimmt ihn mit
zwei Tipps zurück, und die Kasse weiss danach, ob dabei Bargeld geflossen ist.

**Architecture:** Eine neue `security definer`-Funktion `public.bon_stornieren` schreibt
Gegenbon, gespiegelte Positionen und Storno-Bestandsbewegungen in einer Transaktion;
Idempotenz über eine vom Gerät erzeugte Gegenbon-Kennung, Doppelstorno über den bestehenden
Index `bon_hoechstens_ein_storno` plus eine Sperre auf das Original. Die Oberfläche liest
über die vorhandenen Policies — keine neue Policy, keine Lesefunktion — und lebt in einem
neuen Ordner `src/bons/` nach dem Muster von `src/kasse/`.

**Tech Stack:** Vite 7 · React 19 · TypeScript 5 · Tailwind 4 · Supabase (Postgres 15,
PostgREST) · Vitest 3 mit zwei Projekten (Knoten/jsdom) · pgTAP · oxlint.

**Spec:** `docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md` — der Plan
argumentiert aus ihr; Umsetzer lesen **beide**.

**Zweig:** `etappe-6-storno`, Basis `407f5fe`. Der Entwurf liegt darauf in fünf Commits
(`907f3cb` … `1919525`). dev bekommt die Migration während der Etappe, **prod erst am Ende,
vor dem Merge, mit ausdrücklicher Freigabe**.

**Grundlinien, gemessen am 08.09.2026 auf `407f5fe`:**

| Mass | Wert |
| --- | --- |
| Vitest | 758 Fälle in 43 Dateien |
| pgTAP | 778 Zusicherungen |
| `npm run typecheck` | 0 Fehler |
| `npm run lint 2>&1 \| grep -c '^src/'` | 0 |
| Migrationen in prod | 25 |
| pgTAP-Dateien | `010_` bis `150_`, lückenlos in Zehnerschritten |

---

## Global Constraints

Diese elf Punkte gelten für **jede** Aufgabe. Sie stehen hier, damit kein Auftrag sie
wiederholen muss — und damit ein Umsetzer, der nur seinen Auftrag liest, sie trotzdem kennt.

1. **Sprache.** Deutsch in Oberfläche, Dokumentation und Kommentaren; Englisch in
   Bezeichnern, Dateinamen und Commit-Nachrichten. In SQL: Bezeichner deutsch **ohne
   Umlaute**, Kommentare deutsch ohne Umlaute. **Jeder Satz, den jemand am Bildschirm
   liest** — Beschriftungen, Meldungen, Fehlertexte und die `raise exception`-Sätze in
   Postgres — bekommt richtiges Deutsch **mit** Umlauten und schliesst mit dem richtigen
   Anführungszeichen (`"`), nie mit einem geraden. In Markdown und Codekommentaren ist das
   gerade Schlusszeichen zugelassen.
2. **Geld.** Alle Beträge in **Cent als Ganzzahl**. Kein `toFixed`, kein `/ 100`, kein `€`
   ausserhalb von `src/lib/money.ts`. In der Oberfläche ausschliesslich
   `<Betrag cent={…} />`. **Ein Satz mit einem Betrag darin gehört nicht in `saetze.ts`** —
   er wird aus Textstücken und `<Betrag>` zusammengesetzt (`src/kasse/saetze.ts:1-4` sagt
   das im Kopf; `src/bons/saetze.ts` bekommt denselben Kopf).
3. **Zeit.** Zeiträume rechnet **Postgres** mit `at time zone 'Europe/Berlin'`.
   `new Date().toISOString().slice(0, 10)` ist verboten. Ein voller Zeitstempel der
   Gerätezeit entsteht ausschliesslich in `geraetezeitJetzt()` (`src/lib/datetime.ts`);
   `toISOString()` steht sonst nirgends. **Angezeigt** wird ein Zeitpunkt ausschliesslich
   über `formatiereZeitpunkt` aus `src/lib/datetime.ts` — kein `toLocaleString()`.
4. **Schichtung.** `pages/` → `kasse/` + `bons/` + `components/` + `data/` → `lib/`, nie
   nach oben. `supabase.` darf ausschliesslich in `src/lib/supabase.ts`, `src/data/*` und
   `src/auth/*` vorkommen, dazu `src/App.tsx`, das den Client einmal importiert und den
   Seiten als Prop weiterreicht. `src/data/*` bezieht Domänentypen aus `src/bons/typen.ts`
   **nur per `import type`** — ein Laufzeitwert (`const`) darf diesen Weg **nicht** gehen,
   weil die Erlaubnis genau darauf beruht, dass der Übersetzer den Typimport restlos
   entfernt.
5. **Migration.** Diese Etappe bringt **genau eine** Migration (Aufgabe 2). Nach ihr
   `npm run db:push` und `npm run test:db`, **beide grün vor dem Commit**. Nur gegen dev;
   prod erst in Aufgabe 12 mit Freigabe. Eine Signaturänderung geht nur über
   `drop function` + `create function`, nie über `create or replace`. **Nie zwei
   pgTAP-Läufe gleichzeitig.**
6. **RED vor GREEN, Mutationen messen statt behaupten.** Jede Aufgabe schreibt zuerst den
   scheiternden Fall, führt ihn aus und **berichtet die rote Zahl**. Danach die kleinste
   Umsetzung, die ihn grün macht. Am Ende jeder Aufgabe werden Mutationen gefahren:
   **erst einchecken, dann mutieren** (R163); eine Mutation, die aus dem **falschen Grund**
   rot wird, belegt nichts (R160); je `it`-Block genauso viele Mutationen wie Zusicherungen
   (R166). Eine Zusicherung, die ein Detail **herausrechnet**, braucht für dieses Detail
   eine eigene.
7. **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion. Jede Liste hat einen
   Leerzustand mit Satz; eine leere Fläche ist ein Fehler. Verzweigt wird über `.code`,
   **nie** über den Anzeigesatz (`src/lib/errors.ts:13-15` verbietet es wörtlich, R164);
   der Serversatz wird unverändert gezeigt (R25).
8. **Knöpfe nie `disabled`.** Sie tragen `aria-busy` und werden im Handler abgefangen
   (R46/R84/R87). Felder dürfen `disabled` sein (R72). Live-Regionen stehen **dauerhaft und
   benannt** im Baum (R148 c); Kästen **darin** tragen `dringend={false}`, sonst steht eine
   zweite `role="alert"` daneben.
9. **Berührungsziele.** `min-h-touch` (2,75 rem = 44 px). Das Kassen-Token
   `--spacing-touch-kasse` gilt auf Verwalterseiten **nicht**.
10. **Tests an `useAsync` müssen den Mikrotask spülen** (`await act` / `await waitFor`).
11. **Git.** `git add` **nur eigene Dateien**. Kein `git stash`. **Kein
    `git checkout --` auf uncommittete eigene Dateien** — das hat am 08.09. zweimal Arbeit
    vernichtet (R173). Nach dem Bericht **kein** `--amend`. Conventional Commits auf
    Englisch. Während einer Welle nur `npx vitest run <eigene Dateien>`, nie der volle Lauf.

    **RULING R212 (Präzisierung, weil zwei Umsetzer danach gefragt haben):** Das Wort
    **uncommittet** trägt die ganze Regel. Beim Zurücknehmen einer Mutation ist
    `git checkout -- <datei>` **zulässig und richtig** — die Datei ist dann eingecheckt,
    die Mutation die einzige Änderung daran, und der Befehl stellt genau den eingecheckten
    Stand her. Verboten bleibt er auf Arbeit, die noch in keinem Commit liegt; genau dort
    hat er zweimal alles vernichtet. Wer unsicher ist, prüft vorher mit
    `git status --short <datei>`: Steht dort **nur** die Mutation, ist der Weg frei.
    *Kostet, wenn falsch:* Ein Umsetzer nimmt seine Mutationen von Hand zurück und
    verschreibt sich dabei — oder er lässt eine stehen und misst die nächste auf kaputtem
    Stand.

**Umgebungsvariablen überleben keinen Bash-Aufruf: Export und Befehl in EINEM Aufruf.** Die
Supabase-CLI liefert `db query` nur im erkannten Agentenmodus als JSON — Skripte verlangen
`--output-format json`. **SQL gegen prod per MCP ist gesperrt.** Token nur als
Umgebungsvariable im selben Aufruf, **nie** im Kommando und nie in einer Ausgabe.

**Jeder REVIEW-Auftrag trägt die Klausel „du beauftragst keine Subagenten".**

---

## Reihenfolge und Parallelität

| Aufgabe | Inhalt | Dateien | läuft |
| --- | --- | --- | --- |
| 1 | Fundament: Typen, Sätze, Schichtungszeile | `src/bons/typen.ts`, `src/bons/saetze.ts`, `CLAUDE.md` | zuerst, parallel zu 2 |
| 2 | Migration `bon_stornieren` + pgTAP | `supabase/migrations/20260908010000_rpc_bon_stornieren.sql`, `supabase/tests/160_rpc_bon_stornieren.sql` | parallel zu 1 (kein `src/`) |
| 3 | Datenschicht | `src/data/bon.ts` (+Test), `src/lib/database.types.ts` (neu erzeugt) | nach 1 und 2, parallel zu 4 |
| 4 | Route und Navigation | `src/App.tsx`, `src/components/Shell.tsx` (+Test), `src/pages/verwaltung/Bons.tsx` (Gerüst) | nach 1, parallel zu 3 |
| 5 | `Bonliste` | `src/bons/Bonliste.tsx` (+Test) | nach 3, parallel zu 6 |
| 6 | `Stornodialog` | `src/bons/Stornodialog.tsx` (+Test) | nach 1, parallel zu 5 |
| 7 | Seite — Laden, Liste, Suche, Nachladen | `src/pages/verwaltung/Bons.tsx` (+Test) | nach 4, 5, 6; allein |
| 8 | Seite — Storno bis Weg 1 samt Fokusanker | `src/pages/verwaltung/Bons.tsx` (+Test) | nach 7, allein |
| 9 | Seite — Wege 2 bis 5, Wache, Seitenmeldung | `src/pages/verwaltung/Bons.tsx` (+Test) | nach 8, allein |
| 10 | Spezifikation v1.1 | `spezifikation_scheunenkasse.md`, Entwurf-Nachtrag | nach 9, parallel zu 11 (kein `src/`) |
| 11 | Handy-Messung im Prüfstand | Messbericht, ggf. `src/bons/Bonliste.tsx`, `src/components/Shell.tsx` | nach 9, parallel zu 10 |
| 12 | Abnahme, prod, HALT | Ledger, Runbook | zuletzt |

**Wellen:** `(1 ‖ 2) → (3 ‖ 4) → (5 ‖ 6) → 7 → 8 → 9 → (10 ‖ 11) → 12`

**Höchstens zwei Umsetzer je Welle** (R137). Die Aufgaben 7, 8 und 9 fassen **dieselbe
Datei** an und laufen deshalb nacheinander und allein; ihre Fallnummern laufen **durch**.

**Warum 3 nach 2 kommt.** Der Entwurf schreibt die Antwortform von `bon_stornieren` vor,
aber der erzeugte Typ sagt dazu nur `Json`. Aufgabe 3 führt die Form von Hand — und sie
prüft sie in Schritt 1 gegen die **tatsächlich gebaute** Funktion in dev. Ohne Aufgabe 2
gäbe es dort nichts zu prüfen.

**RULING R177 (Verfahren):** Während einer Welle fährt jeder Umsetzer ausschliesslich
`npx vitest run <seine eigenen Dateien>`, nie `npm test`. *Kostet, wenn falsch:* Zwei
gleichzeitige volle Läufe verdecken einander die Ursache eines roten Falls, und der zweite
Umsetzer sucht ihn in seinem eigenen Code.

**RULING R197 (Verfahren):** **Jede** der zwölf Aufgaben trägt einen `**Interfaces:**`-Block
mit *Consumes* (was sie an Typen, Funktionen und Bausteinen voraussetzt, je mit der Aufgabe,
aus der es stammt) und *Produces* (was sie den späteren hinterlässt). *Kostet, wenn falsch:*
Der Preflight hat vier undeklarierte Bezeichner in wörtlich vorgeschriebenem Code gefunden —
`meldungRef`, `setSeitenmeldung`, `statusInhalt`, `alertInhalt` —, und alle vier standen in
Aufgaben, deren Interfaces-Block fehlte oder unvollständig war. Ein Umsetzer, der nur seinen
Auftrag liest, sieht ohne diesen Block nicht, was er selbst deklarieren muss; heraus kommt
Code, den `npm run typecheck` mit „Cannot find name" zurückweist, während dieselbe Abnahme
„typecheck ohne Ausgabe" verlangt.

**RULING R198 (Verfahren):** Fallnummern tragen im Plantext **ihren Träger vorweg**:
**DB-Fall n** für die pgTAP-Datei (Aufgabe 2, 1–34), **Daten-Fall n** für `src/data/bon.test.ts`
(Aufgabe 3, 1–14), **UI-Fall n** für die Oberfläche (Aufgaben 5 bis 9, 1–71 durchlaufend).
Nachgetragene Fälle bekommen einen Buchstaben an der Stelle, an die sie gehören
(`UI-Fall 16a`) — **umnummeriert wird nie**, weil jede Nummer in Falltabellen, Mutationen und
Abnahmen mehrfach zitiert ist. *Kostet, wenn falsch:* Es gibt drei Nummernräume mit einem
„Fall 4", und der heisst je nach Träger „einstandspreis_cent wird nicht abgefragt",
„authenticated hat execute" oder „ein stornierter Bon zeigt sein Merkmal". Aufgabe 12
Schritt 4 lässt drei Prüfer auf den vollen Diff los — dort verwechselt sie sonst jemand.

---
## Aufgabe 1: Fundament — Typen, Sätze und die zwei reinen Helfer

**Befund** (Entwurf „Neue Bausteine", „Zustand: zwei Dinge mit verschiedener Lebensdauer",
„Fehler und Leerzustände"): Der Ordner `src/bons/` existiert nicht. `CLAUDE.md` nennt in
seiner Schichtungszeile nur `kasse/`. Es gibt keinen Bon-Typ im Client — `grep -rn "from('bon"
src/` liefert null Treffer, und `src/kasse/typen.ts` kennt nur die Kasse.

**RULING R178:** Aufgabe 1 legt **zwei reine Helfer** an, die der Entwurf nicht namentlich
nennt: `zeilenzustand` und `artikelZelle`. Der Entwurf beschreibt beide als Verhalten (drei
Zeilenbilder; „die Positionen mit ` · ` verbunden"), und ohne eigene Datei stünden sie in
`Bonliste.tsx` und wären nur über den DOM prüfbar. *Kostet, wenn falsch:* Die drei
Zeilenbilder liessen sich nur mit gerendertem Markup belegen, und der Fall „Gegenbon zu
einem Bon auf einer anderen Seite" — bei dem die Karte den Treffer nicht enthält — wäre in
jsdom umständlich bis gar nicht herstellbar.

**Files:**
- Create: `src/bons/typen.ts`
- Create: `src/bons/saetze.ts`
- Create: `src/bons/zeilenzustand.ts`
- Create: `src/bons/zeilenzustand.test.ts`
- Modify: `CLAUDE.md` (die Schichtungszeile, ein Satz)

**Interfaces:**

*Produces* — alles Weitere baut darauf auf:

```ts
// src/bons/typen.ts — NUR Typen. Kein export const, kein Laufzeitwert.
export type Bonposition = {
  artikelId: string
  menge: number
  einzelpreisCent: number
  artikelBezeichnung: string
  artikelGroesse: string | null
}

export type Bonzeile = {
  id: string
  nummer: number
  jahr: number
  summeCent: number
  kassiertAm: string
  storniertBonId: string | null
  bargeldZurueck: boolean | null
  nachtraeglich: boolean
  positionen: Bonposition[]
}

export type Gegenbonhinweis = {
  id: string
  nummer: number
  jahr: number
  bargeldZurueck: boolean
}

export type Bonseite = {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  weitereMoeglich: boolean
}

export type Stornoauftrag = {
  gegenbonId: string
  bonId: string
  bargeldZurueck: boolean
  storniertAm: string
}

export type Stornoantwort = {
  gegenbonId: string
  nummer: number
  jahr: number
  summeCent: number
  preislisteId: string
  nachtraeglich: boolean
  storniertBonId: string
  bargeldZurueck: boolean
  bereitsGebucht: boolean
}

export type Stornovorgang = { bon: Bonzeile; gegenbonId: string }

export type Stornoversuch =
  | { status: 'ruht' }
  | { status: 'laeuft'; bargeldZurueck: boolean }
  | { status: 'ohneAntwort'; bargeldZurueck: boolean; satz: string }
  | { status: 'abgelehnt'; satz: string }
  | { status: 'erfolg'; originalNummer: number; gegenbonNummer: number }

export type Seitenmeldung =
  | { art: 'ueberholt'; satz: string }
  | { art: 'abgebrochen'; satz: string }
  | { art: 'nachladefehler'; satz: string }
```

**RULING R189 (Abweichung vom Entwurf):** `Seitenmeldung` bekommt eine **dritte** Art.
Der Entwurf führt zwei und lässt damit offen, wohin ein gescheitertes „Weitere laden"
geht — es läuft ausserhalb von `useAsync` und hat dort keinen Ort. *Kostet, wenn falsch:*
Ein Nachladefehler verschwände spurlos, und der Verwalter stünde vor einer Liste, die
kürzer ist, als sie sein müsste, ohne einen Satz dazu. **Aufgabe 10 trägt das als Punkt in
den Nachtrag des Entwurfs.**

```ts
// src/bons/zeilenzustand.ts
export type Zeilenzustand =
  | { art: 'offen' }
  | { art: 'storniert'; gegenbon: Gegenbonhinweis }
  | { art: 'gegenbon' }

export function zeilenzustand(
  zeile: Bonzeile,
  gegenbons: Map<string, Gegenbonhinweis>,
): Zeilenzustand

export function artikelZelle(positionen: Bonposition[]): string
```

*Consumes:* nichts. Aufgabe 1 steht am Anfang.

### Schritte

- [ ] **Schritt 1: Grundlinie messen und notieren.**

```bash
npm test 2>&1 | tail -5
```

Erwartet: `Tests  758 passed (758)`, `Test Files  43 passed (43)`. Die Zahl kommt in den
Bericht; jede spätere Fallzahl wird gegen sie gerechnet.

- [ ] **Schritt 2: Die scheiternden Fälle schreiben.**

Datei `src/bons/zeilenzustand.test.ts`, **vollständig**:

```ts
import { describe, expect, it } from 'vitest'

import { artikelZelle, zeilenzustand } from './zeilenzustand'
import type { Bonposition, Bonzeile, Gegenbonhinweis } from './typen'

function zeile(ueberschreibungen: Partial<Bonzeile> = {}): Bonzeile {
  return {
    id: 'bon-47',
    nummer: 47,
    jahr: 2026,
    summeCent: 650,
    kassiertAm: '2026-09-08T19:42:00.000Z',
    storniertBonId: null,
    bargeldZurueck: null,
    nachtraeglich: false,
    positionen: [],
    ...ueberschreibungen,
  }
}

function position(ueberschreibungen: Partial<Bonposition> = {}): Bonposition {
  return {
    artikelId: 'artikel-pils',
    menge: 3,
    einzelpreisCent: 150,
    artikelBezeichnung: 'Pils',
    artikelGroesse: '0,33 l',
    ...ueberschreibungen,
  }
}

const gegenbon: Gegenbonhinweis = { id: 'bon-48', nummer: 48, jahr: 2026, bargeldZurueck: true }

describe('zeilenzustand', () => {
  it('nennt einen gewöhnlichen Bon ohne Gegenbon offen', () => {
    expect(zeilenzustand(zeile(), new Map())).toEqual({ art: 'offen' })
  })

  it('nennt einen Bon mit Gegenbon storniert und reicht den Hinweis durch', () => {
    const karte = new Map([['bon-47', gegenbon]])
    expect(zeilenzustand(zeile(), karte)).toEqual({ art: 'storniert', gegenbon })
  })

  it('nennt eine Zeile mit storniertBonId einen Gegenbon', () => {
    expect(zeilenzustand(zeile({ id: 'bon-48', storniertBonId: 'bon-47' }), new Map())).toEqual({
      art: 'gegenbon',
    })
  })

  it('nennt einen Gegenbon auch dann so, wenn die Karte ihn selbst als storniert führt', () => {
    // Kann nicht vorkommen (bon_kein_selbststorno), aber die Reihenfolge der
    // Prüfungen soll nicht vom Zufall abhängen: Der eigene Verweis sticht.
    const karte = new Map([['bon-48', gegenbon]])
    expect(zeilenzustand(zeile({ id: 'bon-48', storniertBonId: 'bon-47' }), karte)).toEqual({
      art: 'gegenbon',
    })
  })
})

describe('artikelZelle', () => {
  it('verbindet mehrere Positionen mit einem Mittelpunkt', () => {
    expect(
      artikelZelle([
        position(),
        position({ artikelId: 'artikel-schorle', menge: 1, artikelBezeichnung: 'Apfelschorle', artikelGroesse: '0,5 l' }),
      ]),
    ).toBe('3 × Pils 0,33 l · 1 × Apfelschorle 0,5 l')
  })

  it('lässt die Größe weg, wenn der Artikel keine hat', () => {
    expect(artikelZelle([position({ artikelGroesse: null })])).toBe('3 × Pils')
  })

  it('spiegelt die negative Menge eines Gegenbons als Betrag', () => {
    expect(artikelZelle([position({ menge: -3 })])).toBe('3 × Pils 0,33 l')
  })

  it('gibt bei keiner Position eine leere Zeichenkette zurück', () => {
    expect(artikelZelle([])).toBe('')
  })
})
```

- [ ] **Schritt 3: Rot laufen lassen und die Zahl berichten.**

```bash
npx vitest run src/bons/zeilenzustand.test.ts
```

Erwartet: **ein Sammlungsfehler** — `Failed to resolve import "./zeilenzustand"`, dazu
`1 failed` und „no tests". **Nicht acht einzeln rote Fälle:** Vitest lädt eine Datei mit
unauflösbarem Import gar nicht erst und kann ihre Fälle deshalb nicht einzeln melden
(R200). Der Beleg trägt trotzdem, und genau das gehört in den Bericht — die acht Fälle
waren vor der Implementierung **nicht grün**, und nach Schritt 6 sind sie es. Wer hier acht
rote Zeilen erwartet, sucht den Fehler in seinem Testcode statt weiterzuarbeiten.

- [ ] **Schritt 4: `src/bons/typen.ts` anlegen.**

Der Inhalt steht oben unter *Produces*, vollständig. Dazu dieser Kopfkommentar:

```ts
/**
 * Domaenentypen der Bonliste (Etappe 6, F-14).
 *
 * NUR TYPEN. Kein `export const`, kein Laufzeitwert — src/data/bon.ts holt
 * sich diese Datei per `import type`, und CLAUDE.md erlaubt diesen seitlichen
 * Import genau deshalb, weil der Uebersetzer ihn restlos entfernt. Ein `const`
 * entfernt er nicht; er waere der erste seitliche Laufzeitimport des Projekts.
 * BONS_JE_SEITE steht deshalb in src/data/bon.ts.
 *
 * Die Feldnamen sind die des Clients (Kamelhoecker), nicht die der Datenbank.
 * Die Uebersetzung macht src/data/bon.ts an genau einer Stelle.
 */
```

- [ ] **Schritt 5: `src/bons/zeilenzustand.ts` anlegen.**

```ts
import type { Bonposition, Bonzeile, Gegenbonhinweis } from './typen'

/**
 * Welches der drei Zeilenbilder eine Bonzeile traegt (Entwurf „Die
 * Listenzeile"). Reine Funktion, damit die drei Faelle ohne gerendertes
 * Markup belegbar sind — besonders der Fall „Gegenbon liegt auf einer anderen
 * Seite", bei dem die Karte den Treffer nicht enthaelt (Ruling R178).
 */
export type Zeilenzustand =
  | { art: 'offen' }
  | { art: 'storniert'; gegenbon: Gegenbonhinweis }
  | { art: 'gegenbon' }

export function zeilenzustand(
  zeile: Bonzeile,
  gegenbons: Map<string, Gegenbonhinweis>,
): Zeilenzustand {
  // Der eigene Verweis sticht: Eine Zeile, die selbst auf ein Original zeigt,
  // IST ein Gegenbon — unabhaengig davon, was die Karte ueber sie sagt.
  if (zeile.storniertBonId !== null) return { art: 'gegenbon' }

  const gegenbon = gegenbons.get(zeile.id)
  if (gegenbon !== undefined) return { art: 'storniert', gegenbon }

  return { art: 'offen' }
}

/**
 * Die Artikelspalte als EIN Text. Nicht als Liste von Elementen: Unterhalb von
 * 48 rem wird jede Zelle eine Flexzeile mit space-between und der Beschriftung
 * als erstem Kind (src/index.css:174-188) — mehrere Geschwister darin wuerden
 * nebeneinander verteilt und liefen ueber die Kartenbreite hinaus.
 *
 * Die Menge steht als BETRAG da: Ein Gegenbon traegt sie negativ, und
 * „-3 x Pils" neben einer ohnehin negativen Summe zaehlt das Minus doppelt.
 */
export function artikelZelle(positionen: Bonposition[]): string {
  return positionen
    .map((p) => {
      const name = p.artikelGroesse === null ? p.artikelBezeichnung : `${p.artikelBezeichnung} ${p.artikelGroesse}`
      return `${Math.abs(p.menge)} × ${name}`
    })
    .join(' · ')
}
```

- [ ] **Schritt 6: Grün laufen lassen.**

```bash
npx vitest run src/bons/zeilenzustand.test.ts
```

Erwartet: **8 Fälle grün.**

- [ ] **Schritt 7: `src/bons/saetze.ts` anlegen.**

```ts
/**
 * Jeder Bildschirmsatz der Bonliste, an einer Stelle (Ruling R139).
 *
 * SAETZE MIT GELDBETRAG STEHEN NICHT HIER — sie sind JSX mit <Betrag>.
 * `formatCent` lebt allein in src/lib/money.ts, und am Bildschirm kommt ein
 * Betrag ausschliesslich ueber <Betrag cent={} />, das JSX zurueckgibt und
 * keine Zeichenkette. Deshalb steht der Ja-Knopf des Storno-Dialogs hier in
 * zwei Stuecken.
 */

export const LADEN_SATZ = 'Bons werden geladen …'

export const LEER_TITEL = 'Noch keine Bons'
export const LEER_SATZ = 'Sobald an der Kasse gebucht wird, erscheinen die Bons hier.'

export const KEIN_TREFFER_TITEL = 'Kein Treffer'
export function keinTrefferSatz(nummer: number): string {
  return `Zu der Bonnummer ${nummer} gibt es keinen Bon. Bitte die Nummer prüfen.`
}

export const LADEFEHLER_TITEL = 'Die Bons konnten nicht geladen werden'
export const NEU_LADEN = 'Liste neu laden'

export const SUCHFELD_BESCHRIFTUNG = 'Bonnummer'
export const SUCHFELD_PRUEFSATZ = 'Bitte eine Bonnummer eingeben.'
export const SUCHEN = 'Suchen'
export const ALLE_ZEIGEN = 'Alle zeigen'
export const WEITERE_LADEN = 'Weitere laden'

export const STORNIEREN = 'Stornieren'
export const DIALOG_TITEL = 'Bon stornieren?'
export const BARGELD_FRAGE = 'Ist das Geld zurückgegeben worden?'
// Zwei Stuecke, weil der Betrag dazwischen als <Betrag> steht.
export const JA_VORNE = 'Ja, '
export const JA_HINTEN = ' zurückgegeben'
export const NEIN = 'Nein, es lag nie Geld dafür im Kasten'
export const ZURUECK = 'Zurück'

export const OHNE_ANTWORT_TITEL = 'Keine Antwort vom Server'
export const OHNE_ANTWORT_SATZ =
  'Der Storno wurde vielleicht schon gebucht. Ein zweiter Versuch erzeugt keinen zweiten Gegenbon.'
export const ERNEUT_SENDEN = 'Storno erneut senden'

export const ABGEBROCHEN_TITEL = 'Storno unterbrochen'
export const ABGEBROCHEN_SATZ =
  'Der Storno wurde vielleicht schon gebucht. Bitte die Liste neu laden — die Zeile sagt, ob er angekommen ist.'

export const NACHLADEFEHLER_TITEL = 'Weitere Bons konnten nicht geladen werden'
export const UEBERHOLT_TITEL = 'Der Storno kam zu spät'
export const ABGELEHNT_TITEL = 'Storno abgelehnt'

export const ERFOLG_TITEL = 'Bon storniert'
export function erfolgSatz(originalNummer: number, gegenbonNummer: number): string {
  return `Bon ${originalNummer} storniert. Der Gegenbon hat die Nummer ${gegenbonNummer}.`
}

export const MERKMAL_GEGENBON = 'Gegenbon'
export function merkmalStorniert(gegenbonNummer: number, bargeldZurueck: boolean): string {
  return `Storniert mit Bon ${gegenbonNummer} · ${bargeldZurueck ? 'Geld zurückgegeben' : 'Fehlbuchung'}`
}
```

- [ ] **Schritt 8: Die Schichtungszeile in `CLAUDE.md` nachziehen.**

Suchen:

```
`pages/` → `kasse/` + `components/` + `data/` → `lib/`. Nie nach oben.
```

Ersetzen durch:

```
`pages/` → `kasse/` + `bons/` + `components/` + `data/` → `lib/`. Nie nach oben.
```

Und im Absatz darunter, hinter dem Satz über `src/kasse/`, ergänzen:

```
`src/bons/` hält es genauso: Es importiert `components/` und `lib/`, nie `pages/`, `data/`
oder `auth/`, und `src/data/*` bezieht seine Typen per `import type` daraus. Ein
Laufzeitwert geht diesen Weg **nicht** — die Erlaubnis beruht darauf, dass der Übersetzer
den Typimport restlos entfernt.
```

- [ ] **Schritt 9: Übersetzer und Prüfer.**

```bash
npm run typecheck && npm run lint 2>&1 | grep -c '^src/'
```

Erwartet: keine Ausgabe von `typecheck`, und `0` vom Zähler.

- [ ] **Schritt 10: Mutationen messen.**

Je Mutation die betroffene Datei ändern, `npx vitest run src/bons/zeilenzustand.test.ts`
fahren, die rote Zahl notieren, **zurücknehmen**. Erst einchecken, dann mutieren (R163).

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | in `zeilenzustand` die beiden `if`-Blöcke vertauschen | „nennt einen Gegenbon auch dann so …" |
| b | `zeile.storniertBonId !== null` → `=== null` | „nennt eine Zeile mit storniertBonId …" **und** „nennt einen gewöhnlichen Bon …" |
| c | `return { art: 'storniert', gegenbon }` → `{ art: 'offen' }` | „nennt einen Bon mit Gegenbon storniert …" |
| d | in `artikelZelle` `' · '` → `', '` | „verbindet mehrere Positionen …" |
| e | `Math.abs(p.menge)` → `p.menge` | „spiegelt die negative Menge …" |
| f | die Grössenprüfung `=== null` → `!== null` | „lässt die Größe weg …" **und** „verbindet mehrere Positionen …" |

Sechs Mutationen, sechs rote Läufe. **Trifft eine nicht, ist das ein Befund und keine
Erleichterung:** Dann fehlt eine Zusicherung, und sie wird nachgetragen (R160).

- [ ] **Schritt 11: Commits.**

```bash
git add src/bons/typen.ts src/bons/zeilenzustand.ts src/bons/zeilenzustand.test.ts
git commit -m "feat(bons): add the domain types and the two pure row helpers"

git add src/bons/saetze.ts
git commit -m "feat(bons): collect every screen sentence of the bon list in one file"

git add CLAUDE.md
git commit -m "docs: allow src/bons/ in the layering rule"
```

**Abnahme:**

- `npx vitest run src/bons/zeilenzustand.test.ts` → **8 Fälle grün** (vorher 8 rot).
- Sechs Mutationen, jede mit roter Zahl im Bericht.
- `npm run typecheck` ohne Ausgabe, `npm run lint 2>&1 | grep -c '^src/'` = `0`.
- `grep -c 'export const' src/bons/typen.ts` → **0**. Die Datei trägt keinen Laufzeitwert.
- `grep -n 'bons/' CLAUDE.md` → mindestens zwei Treffer (Schichtungszeile und Absatz).
- `grep -c '€\|toFixed' src/bons/saetze.ts` → **0**.

---

## Aufgabe 2: Die Migration `bon_stornieren` samt Zusicherungen

**Befund** (Entwurf „Datenbankvertrag", „Zusicherungen, die pgTAP trägt"): In der Datenbank
gibt es keine Storno-Funktion. Vorhanden sind `kassieren`, `artikel_speichern`,
`artikel_loeschen`, `bestand_korrigieren`, `einkaufspreise` und `ping`. Das **Schema** steht
seit Etappe 3 vollständig: `bon.storniert_bon_id`, `bon.bargeld_zurueck`,
`bon_storno_richtung`, `bon_storno_angaben`, `bon_kein_selbststorno`,
`bon_hoechstens_ein_storno`, `bestand_typ` mit `'storno'` und
`bestand_bewegung_richtung`. Diese Aufgabe fügt **nichts** am Schema hinzu.

**RULING R179:** Die Antwort wird auf allen vier Rückgabewegen mit einem
**ausgeschriebenen** `jsonb_build_object` gebaut, nicht über einen `private`-Helfer. Der
Entwurf sagt zu, dass diese Migration **genau eine** neue Datenbankfunktion enthält, und
`kassieren` wiederholt sein Antwortobjekt aus demselben Grund dreimal. *Kostet, wenn
falsch:* Ein zweites Datenbankobjekt ist ein zweites, das jemand auditieren muss — und der
Entwurf, der die Zahl zusichert, würde beim ersten Nachzählen widerlegt.

**RULING R180:** Die mitreisende SK021-Reparatur (Runbook Abschnitt 7) wird **nicht** in
diesen Plan hineinkopiert, sondern als „Rumpf wörtlich übernehmen, genau ein Zeichen
ändern" vorgeschrieben, mit einem `grep` als Nachweis. *Kostet, wenn falsch:* Eine
siebzigzeilige Abschrift im Plan driftet still vom Original ab, und der Umsetzer baut die
Abschrift statt der Funktion.

**Files:**
- Create: `supabase/migrations/20260908010000_rpc_bon_stornieren.sql`
- Create: `supabase/tests/160_rpc_bon_stornieren.sql`

**Interfaces:**

*Produces:*

```
public.bon_stornieren(p_gegenbon_id uuid, p_bon_id uuid,
                      p_bargeld_zurueck boolean, p_storniert_am timestamptz)
  returns jsonb
  -- gegenbon_id, nummer, jahr, summe_cent, preisliste_id,
  -- nachtraeglich, storniert_bon_id, bargeld_zurueck, bereits_gebucht
```

*Consumes:* `private.aktuelle_rolle()`, `private.aktuelles_profil_id()`,
`private.bon_jahr(timestamptz)`, `private.naechste_bonnummer(integer)` — alle aus Etappe 2
und 3. **Drei der vier** sind an `authenticated` vergeben (`aktuelle_rolle`
in `20260902150100_rollen_helper.sql:88`, `aktuelles_profil_id` in
`20260903030000_bon.sql:90`, `bon_jahr` in `:118`); `naechste_bonnummer` hat **gar keinen**
`grant` (`:205-207`: „Kein grant. Aufgerufen wird sie ausschliesslich aus dem Rumpf von
public.kassieren, der als Eigentuemer laeuft."). Das ist kein Nebenzug: `bon_stornieren`
ruft sie aus demselben Grund — als Eigentümer.

### Schritte

- [ ] **Schritt 1: Grundlinie messen.**

```bash
npm run test:db 2>&1 | tail -3
```

Erwartet: **778** Zusicherungen, alle grün. Die Zahl kommt in den Bericht.

- [ ] **Schritt 2: Prüfen, dass die Nummer 160 frei ist.**

```bash
ls supabase/tests/
```

Erwartet: `010_` bis `150_` in Zehnerschritten, **kein** `160_`. Ist doch eines da, **halt
an und melde es** — der Entwurf hat mit 160 gerechnet.

- [ ] **Schritt 3: Die Zusicherungen schreiben, vollständig.**

Datei `supabase/tests/160_rpc_bon_stornieren.sql`. Deutsche Testbeschreibungen, umlautfreie
Kommentare. Das Skelett steht **wörtlich** so — keine der fünfzehn bestehenden Testdateien
benutzt `select plan(N)`, alle fünfzehn `no_plan()`:

```sql
begin;

create temporary table tap (nr serial primary key, zeile text);
insert into tap (zeile) select no_plan();

-- … die Vorbereitung: Kennungen, Profile, Ausgangsdaten — siehe die
-- Anforderungsliste unten …

-- Je Fall genau eine Zeile dieser Form:
insert into tap (zeile) select is( … );

insert into tap (zeile) select * from finish();
select string_agg(zeile, E'\n' order by nr) as tap from tap;

rollback;
```

**Warum die temporäre Tabelle `tap` und nicht der nackte Aufruf:** `scripts/db-test.mjs`
liefert nur die Zeilen der **letzten** Anweisung zurück. Eine Datei, die ihre Zusicherungen
einzeln absetzt, gibt dem Läufer nichts — Schritt 4 sähe dann nicht „34 rot", sondern gar
nichts. Vorbild in jeder Zeile: `supabase/tests/150_rpc_bestand_korrigieren.sql:64-67` und
`:1236-1239`.

**Was die Vorbereitung leisten muss — und woran sie scheitert.** Hier steht eine
Anforderungsliste und kein fertiges Fixture: Der Aufbau hängt an Kennungen, Rollen und
Zeitpunkten des Laufs, und hundert Zeilen ungetestetes SQL im Plan wären genau die Sorte
Vorschrift, die der Preflight zweimal zurückgewiesen hat. **Der Umsetzer baut ihn selbst,
prüft ihn und berichtet, was er gebaut hat.** Jeder Punkt unten benennt die Stelle, an der
eine Zusicherung sonst wahr wird, ohne etwas zu belegen — das ist der stille Fehler, nicht
der laute.

**RULING R205 (Vorbereitung):** Das Original wird unter einem **anderen** Profil gebucht als
dem, das storniert. *Kostet, wenn falsch:* DB-Fall 23 („`nutzer_id` ist der Stornierende,
nicht der Kassierer") und DB-Fall 30 werden tautologisch, und Mutation (d) bleibt **grün** —
eine Mutation, die nichts kaputt macht, weil beide Werte ohnehin dieselben sind. Der
naheliegende Aufbau ist dabei der falsche: Wer das Original als Anna bucht und Anna danach
zur Verwalterin befördert, wie `150_rpc_bestand_korrigieren.sql:271-272` es vormacht, hat
`v_original.nutzer_id = v_profil_id`, und beide Zusicherungen sind wahr, gleichgültig was
die Funktion einträgt. Zwei Wege stehen offen — das Original als Eigentümer mit Bernds
Profil-`nutzer_id` unmittelbar einfügen (erlaubt: der Unveränderlichkeitstrigger weist nur
`update`, `delete` und `truncate` ab), oder es über `kassieren` als Anna buchen und Bernd
aktivieren und befördern, damit **er** storniert. Welchen, entscheidet der Umsetzer; die
Bedingung ist allein, dass die beiden Profile verschieden sind. Mehr als zwei Konten gibt es
nicht (`supabase/tests/README.md`, „Die Testkonten in dev"), und
`20260903080000_unveraenderlichkeit.sql:96-101` verbietet `update` an `public.bon` auch dem
Eigentümer: Der Aufbau muss beim ersten Mal sitzen.

Was der Aufbau ausserdem tragen muss:

- **Kennungen und Stammdaten** nach dem Vorbild `100_rpc_kassieren.sql:35-56` und `:78-82`:
  eine temporäre `kennung`-Tabelle mit dem Bon-Präfix `88888888-8888-4888-8888-…`, eine
  `profil`-Tabelle, Bezeichnungen mit `zzz-test-`, eine Kategorie und **zwei** Artikel mit
  `einkaufspreis_cent` samt Preisen in der Standardliste
  `44444444-4444-4444-8444-000000000001`. Zwei Artikel, weil `results_eq` in den DB-Fällen
  25 und 28 eine Ordnung braucht — mit einer einzigen Zeile belegt ein Zeilenvergleich
  nichts über die Sortierung.
- **Ein Startbestand je Artikel**, über eine `korrektur`-Bewegung wie
  `150_rpc_bestand_korrigieren.sql:106-121`. Ohne ihn hat DB-Fall 27 („Bestand wieder auf
  dem Wert von vor dem Verkauf") gar keinen Wert, gegen den er vergleichen könnte.
- **Zwei Original-Bons**, je mit Positionen und `verkauf`-Bewegungen: einer für den
  Verwalter-Storno (DB-Fall 7), einer für den Admin-Storno (DB-Fall 8). Einer genügt nicht —
  `bon_hoechstens_ein_storno` (`20260903030000_bon.sql:282-283`) lässt zu einem Original
  keinen zweiten Gegenbon zu. Beide Summen sind **von Null verschieden**, sonst vergleicht
  DB-Fall 20 eine Null gegen eine Null.
- **Ein dritter, gewöhnlicher Bon** ohne Positionen und ohne Bestandsbewegung zu den
  Testartikeln. Mutation (e) braucht ihn als Beleg-Ziel, das an keiner Tabellenbedingung
  scheitert; DB-Fall 19 („ein fremder, gewöhnlicher Bon") kann ihn mitbenutzen. Ohne
  Positionen ist er zulässig, weil `bon_vollstaendig` aufgeschoben ist und vor dem
  `rollback` nie feuert.
- **Die Lesefälle zur Bestandsbewegung (27, 28, 30) finden ihre Zeile über Artikel und
  `typ`, nicht über den Beleg.** Sonst nimmt Mutation (e) sie mit, und DB-Fall 29 —
  „ihr Beleg ist der Gegenbon" — isoliert nichts mehr. Führen beide Originale dieselben
  Artikel, braucht das ein weiteres unterscheidendes Merkmal; welches, entscheidet der
  Umsetzer und berichtet es.
- **Die Bonnummern kommen aus `private.naechste_bonnummer(v_jahr)`** — als Eigentümer
  aufrufbar, kein `grant` nötig — und **niemals frei gewählt**: `bon_nummer_je_jahr` gilt
  gegen die echten Bons in dev. Gezogen werden sie **verschränkt**: Original A → Storno A →
  Original B → Storno B. Wer erst beide Originale anlegt, bekommt A=n, B=n+1, Gegenbon
  A=n+2 — und DB-Fall 21 („Original + 1") ist rot, ohne dass irgendetwas kaputt wäre.
- **Alle Zeitpunkte relativ zu `now()`, ausnahmslos.** `bon_stornieren` zieht in Schritt 4
  ein Sieben-Tage-Fenster gegen `now()`; ein absoluter Zeitstempel lässt die Datei sieben
  Tage nach dem Schreiben schlagartig scheitern. `supabase/tests/README.md`
  („Zeitangaben in Testdaten") macht daraus eine harte Regel. Also
  `now() - interval '2 hours'` für `kassiert_am` des Originals, `now()` für den Regelstorno,
  `now() + interval '10 minutes'` für DB-Fall 13, `now() - interval '8 days'` für DB-Fall 14.
- **Typisierte NULLs in den DB-Fällen 9 bis 12:** `null::uuid`, `null::boolean`,
  `null::timestamptz`. Ein untypisiertes NULL ist die Vorlage für 42725, sobald je eine
  zweite Überladung entsteht — im Projekt schon einmal repariert (Commit `523100c`,
  „type the NULL argument in the mode test").
- **DB-Fall 5 ist der gesperrte Verwalter, nicht „kein Profil".** Der Seed kennt kein Konto
  ohne Profil. Gemeint ist
  `update public.nutzer_profil set rolle = 'verwalter', aktiv = false where auth_user_id = …`
  gegen `bernd.gesperrt@example.org` — wörtlich `150_rpc_bestand_korrigieren.sql:233-234`.
  **Beide Hälften sind nötig:** ohne `rolle = 'verwalter'` unterscheidet der Fall SK001 nicht
  von SK002 und belegt den zweistufigen Guard nicht; die Begründung steht ausführlich in
  `150:206-231`. Wird Bernd danach als stornierendes Profil gebraucht (R205), steht dieser
  Fall **vor** seiner Aktivierung.
- **Die Rollenbeförderung Annas kommt zweimal.** DB-Fall 6 (`benutzer` → SK002) steht
  **vor** dem `update … set rolle = 'verwalter'`, DB-Fall 8 braucht danach ein zweites
  `update … set rolle = 'admin'`. Vorbild: `150:271-272` und `150:1202`.
- **DB-Fall 34 braucht einen eigenen `DO`-Block, aber keine Rollensimulation.**
  `private.verweigere_aenderung()` weist `update` auch dem Eigentümer ab
  (`20260903080000_unveraenderlichkeit.sql:95-98`, Funktionskommentar `:105-110`). Der Block
  steht da, damit der geworfene SK090 nicht die Transaktion der ganzen Datei abbricht.
- **`has_function` nennt die Argumenttypen in der kanonischen Schreibweise:**
  `'timestamp with time zone'`, nicht `'timestamptz'` — so steht es geprüft in
  `100_rpc_kassieren.sql:92-94`.

**RULING R206 (Katalogfälle):** Die DB-Fälle 3 und 4 werden mit `function_privs_are`
geschrieben, **nicht** mit `has_function_privilege` im Hausstil von
`100_rpc_kassieren.sql:107-115`. *Kostet, wenn falsch:* `has_function_privilege` wirft gegen
eine **noch nicht existierende** Funktion 42883; roh abgesetzt reisst das die Transaktion der
ganzen Datei ab, und Schritt 4 sähe nicht „34 rot", sondern
`FEHLER: keine einzige Zusicherung gelesen` (`scripts/db-test.mjs:118-127`). Der rote Lauf,
auf dem diese Aufgabe steht, wäre verloren — und zwar an der einen Stelle, an der ein
Umsetzer, der brav dem Hausstil folgt, es am wenigsten erwartet. pgTAP fängt die fehlende
Funktion in `function_privs_are` ab und liefert ein sauberes `not ok`. DB-Fall 2 ist davon
unberührt: Die `pg_proc`-Abfrage aus `100:96-99` liefert bei fehlender Funktion NULL und
damit ebenfalls ein sauberes `not ok`; die Tabelle bleibt trotzdem bei `is_definer`, weil es
dieselbe Aussage kürzer sagt.

**RULING R196 (Form der Zusicherungen):** Jeder rollengebundene Aufruf von
`bon_stornieren` steht in einem `DO`-Block mit `exception`-Zweig, der seinen `sqlstate` in
eine temporäre **Übergabetabelle** schreibt; die Zusicherung folgt danach —
ausserhalb der Rolle — als `is(...)` gegen den erwarteten SK-Code. **Kein `throws_ok`, kein
`lives_ok`.** *Kostet, wenn falsch:* Diese Fälle brauchen `set local role authenticated`,
und unter dieser Rolle scheitert ein `insert into tap` mit 42501 — `tap` gehört der
Login-Rolle und liegt in `pg_temp`. Der Fehlschlag stünde dann an etwas anderem als der
geprüften Sache. Beide bestehenden RPC-Testdateien mit demselben zweistufigen Guard —
`140_rpc_stammdaten.sql` und `150_rpc_bestand_korrigieren.sql` — enthalten aus genau diesem
Grund **null** `throws_ok` und **null** `lives_ok`; wo `throws_ok` im Projekt vorkommt
(`090_preisaufloesung.sql:176`, `:183`), läuft es ohne jede Rollensimulation als Eigentümer.

Die beiden Übergabetabellen stehen wörtlich so (`150_rpc_bestand_korrigieren.sql:123-130`):

```sql
-- Ergebnisse und Fehlercodes wandern ueber temporaere Tabellen MIT Grant: Was
-- unter `set local role authenticated` entsteht, laesst sich sonst nicht nach
-- `tap` schreiben — tap gehoert der Login-Rolle.
create temporary table ergebnis (schluessel text primary key, wert jsonb);
grant insert, select on ergebnis to authenticated;

create temporary table befund (schluessel text primary key, wert text);
grant insert, select on befund to authenticated;
```

**Zwingend ist der `grant` für `ergebnis`, nicht für `befund`.** Der `insert into befund`
steht in jedem Block **nach** `reset role` und liefe auch ohne ihn; `ergebnis` dagegen
bekommt sein Antwortobjekt *innerhalb* der Rolle geschrieben
(`150_rpc_bestand_korrigieren.sql:292`), und dort greift 42501 auf `pg_temp`. `befund`
bekommt den Grant aus Gleichform mit — beide Zeilen stehen wörtlich so in `150:126-130`. Wer
die Begründung umgekehrt liest und `ergebnis` den Grant nimmt, weil er ja auch erst nach
`reset role` schreiben könne, hat den Rückgabewert der Funktion nicht mehr und mit ihm die
Lesefälle 20 bis 33 verloren.

Und die Form eines Falles, ebenfalls wörtlich (`:175-199`):

```sql
select set_config('request.jwt.claims',
  json_build_object('sub', (select id::text from auth.users where email = '…'),
                    'role', 'authenticated')::text, true);

do $benutzer$
declare code text;
begin
  set local role authenticated;
  begin
    perform public.bon_stornieren(…);
    code := 'kein Fehler';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('benutzer', code);
end
$benutzer$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'benutzer'), 'SK002',
  'ein Benutzer ruft bon_stornieren und wird mit SK002 abgewiesen — die Rolle reicht nicht');
```

In den `DO`-Blöcken stehen **literale** Kennungen und keine Nachschläge in `kennung`: unter
`set local role authenticated` gäbe ein `select` auf die Login-Rolle-eigene temporäre
Tabelle wieder 42501 (`150_rpc_bestand_korrigieren.sql:37-42`).

Die Fälle, mit ihrer Zahl — **34 Zusicherungen**, je Tabellenzeile **genau eine**:

| # | Fall | Zusicherung |
| --- | --- | --- |
| 1 | Die Funktion existiert mit vier Parametern | `has_function` |
| 2 | Sie ist `security definer` | `is_definer` |
| 3 | `anon` hat kein `execute` | `function_privs_are` |
| 4 | `authenticated` hat `execute` | `function_privs_are` |
| 5 | Der **gesperrte Verwalter** → SK001 | DO-Block → `is` gegen `'SK001'` |
| 6 | Rolle `benutzer` → SK002 | DO-Block → `is` gegen `'SK002'` |
| 7 | Rolle `verwalter` kommt durch | DO-Block → `is` gegen `'kein Fehler'` |
| 8 | Rolle `admin` kommt durch | DO-Block → `is` gegen `'kein Fehler'` |
| 9–11 | `p_gegenbon_id`, `p_bon_id`, `p_bargeld_zurueck` je NULL → SK014 | drei DO-Blöcke → je ein `is` gegen `'SK014'` |
| 12 | `p_storniert_am` NULL → SK030 | DO-Block → `is` gegen `'SK030'` |
| 13 | Zeitpunkt 10 min voraus → SK030 | DO-Block → `is` gegen `'SK030'` |
| 14 | Zeitpunkt 8 Tage zurück → SK030 | DO-Block → `is` gegen `'SK030'` |
| 15 | Unbekannter Bon → SK019 | DO-Block → `is` gegen `'SK019'` |
| 16 | Ein Gegenbon als Ziel → SK019 | DO-Block → `is` gegen `'SK019'` |
| 17 | Zweite Kennung gegen dasselbe Original → SK018 | DO-Block → `is` gegen `'SK018'` |
| 18 | `p_gegenbon_id = p_bon_id` → SK014 | DO-Block → `is` gegen `'SK014'` |
| 19 | `p_gegenbon_id` benennt einen fremden, gewöhnlichen Bon → SK014 | DO-Block → `is` gegen `'SK014'` |
| 20 | Der Gegenbon hat die **negative** Summe des Originals | `is` |
| 21 | Seine Nummer stammt aus demselben Jahreszähler (Original + 1) | `is` |
| 22 | `preisliste_id` und `zahlart` kommen vom Original | `is` |
| 23 | `nutzer_id` ist der **Stornierende**, nicht der Kassierer | `is` |
| 24 | `storniert_bon_id` zeigt auf das Original, `bargeld_zurueck` ist gesetzt | `is` |
| 25 | Die Positionen sind gespiegelt: `menge` negativ, `einzelpreis_cent` gleich | `results_eq` |
| 26 | `einstandspreis_cent` ist unverändert übernommen | `is` |
| 27 | Der Bestand steht wieder auf dem Wert von vor dem Verkauf | `is` |
| 28 | Die Bewegung trägt `typ = 'storno'` und **positive** Menge | `results_eq` |
| 29 | Ihr Beleg ist der **Gegenbon**, nicht das Original | `is` |
| 30 | Ihre `nutzer_id` ist der Stornierende | `is` |
| 31 | Zweiter Aufruf, gleiche Kennung → `bereits_gebucht = true`, **ein** Gegenbon | `is` |
| 32 | Der Bestand hat sich dabei **einmal** bewegt, nicht zweimal | `is` |
| 33 | Zweiter Aufruf mit anderem `p_bargeld_zurueck` liefert den **alten** Wert | `is` |
| 34 | `update` auf den Gegenbon → SK090 | DO-Block → `is` gegen `'SK090'` |

**DB-Fall 33 ist die Zusicherung, die ein Detail nicht herausrechnet:** Sie belegt, dass der
Wiederholungsfall nicht erneut geprüft wird. Ein Vergleich, der nur `bereits_gebucht`
prüft, sähe eine stillschweigend geänderte Buchung nicht.

Die Erfolgsfälle **DB-Fall 7 und 8** sind zugleich die Buchungen, aus denen die Lesefälle
**DB-Fall 20 bis 33** ihre Zeilen holen: Der `DO`-Block legt sein Antwortobjekt in
`ergebnis`, und die Zusicherungen danach lesen `public.bon`, `public.bon_position` und
`public.bestand_bewegung` als Eigentümer. Nur so bleibt jede Tabellenzeile **eine**
Zusicherung.

- [ ] **Schritt 4: Rot laufen lassen und die Zahl berichten.**

```bash
npm run test:db 2>&1 | tail -20
```

Erwartet: **alle 34** neuen Zusicherungen rot, Gesamtzahl weiterhin 778 grün plus 34 rot.
Der Befund sieht dabei nicht nach „Funktion fehlt" aus, sondern nach einem falschen Code:
Der `exception`-Zweig jedes `DO`-Blocks fängt `function public.bon_stornieren(...) does not
exist` ab und legt dessen SQLSTATE **42883** in `befund`; die Zusicherung meldet also
`have: 42883 / want: SK002`. Das ist genau richtig so — es belegt, dass der Block läuft und
die Übergabetabelle trägt. **Notiere die Zahl 34.**

- [ ] **Schritt 5: Die Migration schreiben.**

Datei `supabase/migrations/20260908010000_rpc_bon_stornieren.sql`:

```sql
-- ---------------------------------------------------------------------------
-- Etappe 6: der Storno (F-14).
--
-- Eine Funktion, ein Zweck: public.bon_stornieren nimmt einen gebuchten Bon
-- zurueck. Gegenbon, gespiegelte Positionen und Storno-Bestandsbewegungen
-- entstehen gemeinsam oder gar nicht (N-04).
--
-- WO STEHT DER GUARD: als erste Anweisung des Rumpfes, und er ist ZWEISTUFIG,
-- anders als bei kassieren — SK001 fuer ein fehlendes oder gesperrtes Profil,
-- SK002 fuer eine Rolle unterhalb verwalter. Abschnitt 3 der Spezifikation
-- stellt "Bon stornieren" fuer die Rolle benutzer auf nein.
--
-- Fehlercodes dieser Migration:
--   SK014  Auftrag unbrauchbar, ODER die Gegenbon-Kennung gehoert zu einem
--          anderen Vorgang
--   SK017  gleichzeitig entstanden, danach aber nicht lesbar
--   SK018  zu diesem Bon gibt es bereits einen Gegenbon
--   SK019  der Bon laesst sich nicht stornieren (unbekannt, oder selbst ein
--          Gegenbon)
--   SK030  der Stornozeitpunkt fehlt oder ist unplausibel
--
-- SPERRREIHENFOLGE — der Grund fuer die Anordnung der Schritte:
--   bon_stornieren:  Original-Bon -> Bonnummernzaehler -> Artikel -> Bestandszeile
--   kassieren:                       Bonnummernzaehler -> Artikel -> Bestandszeile
-- Keine Ueberkreuzung: kassieren fasst nie eine bestehende Bonzeile an, und
-- der Zaehler liegt in beiden Funktionen vor den Artikeln.
--
-- Der Zaehler wird ERST NACH der Sperre auf das Original gezogen, und das ist
-- keine Geschmacksfrage: Zoege man ihn vorher, hielte diese Funktion die
-- global serialisierende Zaehlerzeile ueber die ganze Wartezeit an einer
-- umkaempften Bonzeile. Verklemmen wuerde nichts; stehen bliebe der Tresen.
--
-- WARUM EINE SPERRE UND KEIN AUSNAHMEBLOCK: Zwei Verwalter stornieren
-- denselben Bon gleichzeitig, jeder mit eigener Kennung. Ohne Sperre sehen
-- beide "noch kein Gegenbon", beide schreiben, und der Verlierer scheitert am
-- Index bon_hoechstens_ein_storno mit einem ENGLISCHEN 23505. Abschnitt 7.2
-- sagt zu, dass jede Ausnahme dieser Datenbank einen deutschen Satz traegt.
-- `on conflict (id) do nothing` hilft dagegen nicht: Es unterdrueckt
-- ausschliesslich Konflikte an seinem abgeleiteten Ziel-Index.
-- ---------------------------------------------------------------------------

create or replace function public.bon_stornieren(
  p_gegenbon_id     uuid,
  p_bon_id          uuid,
  p_bargeld_zurueck boolean,
  p_storniert_am    timestamptz
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_rolle         public.rolle;
  v_profil_id     uuid;
  v_original      public.bon;
  v_gegenbon      public.bon;
  v_jahr          integer;
  v_nummer        bigint;
  v_nachtraeglich boolean;
  v_zeilen        integer;
  v_pos           record;
begin
  -- -------------------------------------------------------------------------
  -- 1. Der Guard, zweistufig, NULL zuerst. In einer Policy ist NULL
  --    fail-closed, im Funktionsrumpf kann dieselbe Bedingung fail-open sein.
  -- -------------------------------------------------------------------------
  v_rolle := private.aktuelle_rolle();

  if v_rolle is null then
    raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
      using errcode = 'SK001';
  end if;

  if v_rolle < 'verwalter' then
    raise exception 'Für das Stornieren von Bons fehlt Ihnen die Berechtigung.'
      using errcode = 'SK002';
  end if;

  v_profil_id := private.aktuelles_profil_id();

  -- -------------------------------------------------------------------------
  -- 2. Die drei Pflichtkennungen. Ohne diese Pruefung erreicht ein NULL den
  --    Insert und kommt als 23502 oder 23514 mit englischem Text an; das
  --    `on conflict do nothing` faengt es nicht, weil Postgres die
  --    NOT-NULL-Bedingung vor dem Konfliktpfad prueft.
  -- -------------------------------------------------------------------------
  if p_gegenbon_id is null or p_bon_id is null or p_bargeld_zurueck is null then
    raise exception 'Der Storno ist unvollständig. Bitte den Vorgang wiederholen.'
      using errcode = 'SK014';
  end if;

  -- -------------------------------------------------------------------------
  -- 3. Der schnelle Idempotenzweg — und er prueft GEGEN DEN GEGENSTAND.
  --
  --    kassieren prueft in seinem schnellen Weg ausdruecklich nichts weiter,
  --    weil dort die Kennung denselben Gegenstand benennt, ueber den
  --    entschieden wird. Hier nicht: Diese Funktion bekommt ZWEI Kennungen,
  --    und p_bon_id ist eine aus der Liste GELESENE, also mit Sicherheit
  --    vorhandene Zeile. Ein p_gegenbon_id, das versehentlich p_bon_id
  --    traegt, findet damit garantiert einen Treffer — und ohne die
  --    Zusatzpruefung antwortete diese Funktion mit bereits_gebucht = true
  --    und den Werten des ORIGINALS: Summe positiv, storniert_bon_id NULL,
  --    bargeld_zurueck NULL. Am Tresen erschiene "Bon 47 storniert" ueber
  --    einem Bon, der nicht storniert wurde. bon_kein_selbststorno faengt das
  --    nicht, weil auf diesem Weg gar kein Insert stattfindet.
  --
  --    SK014 und nicht SK019: Eine Kennung, die nicht zu ihrem Ziel gehoert,
  --    ist ein Programmfehler und kein ueberholter Zustand. Ein Neuladen der
  --    LISTE behoebe nichts — die falsche Kennung laege danach unveraendert
  --    im Zustand der Seite.
  -- -------------------------------------------------------------------------
  select * into v_gegenbon from public.bon b where b.id = p_gegenbon_id;

  if found then
    if v_gegenbon.storniert_bon_id is distinct from p_bon_id then
      raise exception 'Die Kennung dieses Stornos gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
        using errcode = 'SK014';
    end if;

    return jsonb_build_object(
      'gegenbon_id',      v_gegenbon.id,
      'nummer',           v_gegenbon.nummer,
      'jahr',             v_gegenbon.jahr,
      'summe_cent',       v_gegenbon.summe_cent,
      'preisliste_id',    v_gegenbon.preisliste_id,
      'nachtraeglich',    v_gegenbon.nachtraeglich,
      'storniert_bon_id', v_gegenbon.storniert_bon_id,
      'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
      'bereits_gebucht',  true);
  end if;

  -- -------------------------------------------------------------------------
  -- 4. Der Stornozeitpunkt, DREITEILIG. Der NULL-Ast steht eigens da, weil er
  --    sonst durch jede Pruefung faellt: Beide Fenstervergleiche ergeben mit
  --    NULL selbst NULL und loesen nicht aus, private.bon_jahr ist nicht
  --    strict und liefert NULL, und der erste harte Halt waere erst
  --    private.naechste_bonnummer(NULL) — ein insert in eine Spalte, die
  --    Primaerschluessel ist. Heraus kaeme ein englisches 23502.
  -- -------------------------------------------------------------------------
  if p_storniert_am is null then
    raise exception 'Der Stornozeitpunkt fehlt. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am > pg_catalog.now() + interval '5 minutes' then
    raise exception 'Die Uhr dieses Geräts geht vor. Bitte die Uhrzeit prüfen; der Storno wurde nicht gebucht.'
      using errcode = 'SK030';
  end if;

  if p_storniert_am < pg_catalog.now() - interval '7 days' then
    raise exception 'Der Stornozeitpunkt liegt mehr als sieben Tage zurück. Bitte die Uhrzeit des Geräts prüfen.'
      using errcode = 'SK030';
  end if;

  -- -------------------------------------------------------------------------
  -- 5. Die Sperre auf das Original — die ERSTE Sperre dieser Funktion.
  --    Unter READ COMMITTED nimmt jede Anweisung einen frischen Schnappschuss:
  --    Der Zweite kommt erst dran, wenn der Erste festgeschrieben hat, und
  --    liest in Schritt 7 die Wahrheit. artikel_loeschen sperrt seine
  --    Artikelzeile aus demselben Grund mit `for update` VOR der Pruefung.
  -- -------------------------------------------------------------------------
  select * into v_original from public.bon b where b.id = p_bon_id for update;

  if not found then
    raise exception 'Dieser Bon lässt sich nicht stornieren. Bitte die Liste neu laden.'
      using errcode = 'SK019';
  end if;

  -- -------------------------------------------------------------------------
  -- 6. Ein Gegenbon ist kein Ziel. Die Spiegelung eines negativen Bons ergaebe
  --    eine positive Summe an einer Zeile mit storniert_bon_id, und das
  --    verbietet bon_storno_richtung ohnehin — nur eben mit einem 23514 statt
  --    mit einem deutschen Satz.
  -- -------------------------------------------------------------------------
  if v_original.storniert_bon_id is not null then
    raise exception 'Ein Gegenbon lässt sich nicht stornieren. Bitte die Liste neu laden.'
      using errcode = 'SK019';
  end if;

  -- -------------------------------------------------------------------------
  -- 7. Gibt es schon einen Gegenbon zu diesem Original? Erreichbar ist dieser
  --    Zweig durch den eigenen Wiederholungsweg des Clients: Er schickt nach
  --    ausbleibender Antwort DIESELBE Kennung erneut. Laeuft der erste Aufruf
  --    da noch, sah der zweite in Schritt 3 nichts, wartet hier an der Sperre,
  --    und findet nach dem Commit des ersten einen Gegenbon, der unserer ist.
  --
  --    Die Antwort kommt aus der GEFUNDENEN Zeile. Hier ist noch keine
  --    Bonnummer gezogen, und wer sie wie im Erfolgsfall aus lokalen Variablen
  --    baute, lieferte nummer und jahr als NULL in einen Satz, der genau die
  --    Gegenbonnummer nennt.
  -- -------------------------------------------------------------------------
  select * into v_gegenbon from public.bon b where b.storniert_bon_id = p_bon_id;

  if found then
    if v_gegenbon.id = p_gegenbon_id then
      return jsonb_build_object(
        'gegenbon_id',      v_gegenbon.id,
        'nummer',           v_gegenbon.nummer,
        'jahr',             v_gegenbon.jahr,
        'summe_cent',       v_gegenbon.summe_cent,
        'preisliste_id',    v_gegenbon.preisliste_id,
        'nachtraeglich',    v_gegenbon.nachtraeglich,
        'storniert_bon_id', v_gegenbon.storniert_bon_id,
        'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
        'bereits_gebucht',  true);
    end if;

    raise exception 'Dieser Bon wurde bereits storniert. Bitte die Liste neu laden.'
      using errcode = 'SK018';
  end if;

  -- -------------------------------------------------------------------------
  -- 8. Die Bonnummer ziehen. NACH Schritt 5, siehe Kopfkommentar.
  -- -------------------------------------------------------------------------
  v_jahr   := private.bon_jahr(p_storniert_am);
  v_nummer := private.naechste_bonnummer(v_jahr);

  v_nachtraeglich := exists (
    select 1 from public.kassenabschluss k
     where tstzrange(k.zeitraum_von, k.zeitraum_bis, '[)') @> p_storniert_am);

  -- -------------------------------------------------------------------------
  -- 9. Der sichere Idempotenzweg. jahr wird NICHT mitgegeben: Der Trigger auf
  --    bon traegt es aus kassiert_am ein.
  -- -------------------------------------------------------------------------
  insert into public.bon (id, nummer, nutzer_id, preisliste_id, summe_cent,
                          zahlart, storniert_bon_id, bargeld_zurueck,
                          kassiert_am, nachtraeglich)
  values (p_gegenbon_id, v_nummer, v_profil_id, v_original.preisliste_id,
          - v_original.summe_cent, v_original.zahlart, p_bon_id,
          p_bargeld_zurueck, p_storniert_am, v_nachtraeglich)
  on conflict (id) do nothing;

  get diagnostics v_zeilen = row_count;

  if v_zeilen = 0 then
    select * into v_gegenbon from public.bon b where b.id = p_gegenbon_id;

    if not found then
      raise exception 'Der Storno konnte nicht eindeutig zugeordnet werden. Bitte den Vorgang wiederholen.'
        using errcode = 'SK017';
    end if;

    -- Dieselbe Pruefung wie in Schritt 3, und sie steht hier nicht doppelt aus
    -- Versehen: Zwischen Schritt 3 und hier kann eine fremde Transaktion diese
    -- Kennung festgeschrieben haben.
    if v_gegenbon.storniert_bon_id is distinct from p_bon_id then
      raise exception 'Die Kennung dieses Stornos gehört zu einem anderen Vorgang. Bitte die Seite neu laden.'
        using errcode = 'SK014';
    end if;

    return jsonb_build_object(
      'gegenbon_id',      v_gegenbon.id,
      'nummer',           v_gegenbon.nummer,
      'jahr',             v_gegenbon.jahr,
      'summe_cent',       v_gegenbon.summe_cent,
      'preisliste_id',    v_gegenbon.preisliste_id,
      'nachtraeglich',    v_gegenbon.nachtraeglich,
      'storniert_bon_id', v_gegenbon.storniert_bon_id,
      'bargeld_zurueck',  v_gegenbon.bargeld_zurueck,
      'bereits_gebucht',  true);
  end if;

  -- -------------------------------------------------------------------------
  -- 10. Positionen und Bewegungen, NACH artikel_id sortiert. Die Schleife ist
  --     der Punkt: Sie legt die Sperrreihenfolge unmissverstaendlich fest.
  --
  --     Das Vorzeichen kehrt sich an EINER Stelle um, und die Formel ist in
  --     beiden Buchungsfunktionen dieselbe:
  --         bestand_bewegung.menge = - bon_position.menge
  --     Beim Verkauf: Position +2, Bewegung -2. Beim Storno: Position -2,
  --     Bewegung +2.
  --
  --     nutzer_id ist der STORNIERENDE, nicht der urspruengliche Kassierer.
  --     F-31 macht diese Spalte zu der Angabe, ueber die sich zuordnen laesst,
  --     wer eine Bestandsaenderung veranlasst hat. Der andere Wert laege nach
  --     Schritt 5 zur Hand und waere still falsch.
  -- -------------------------------------------------------------------------
  for v_pos in
    select bp.artikel_id, bp.menge, bp.einzelpreis_cent, bp.einstandspreis_cent
      from public.bon_position bp
     where bp.bon_id = p_bon_id
     order by bp.artikel_id
  loop
    insert into public.bon_position
      (bon_id, artikel_id, menge, einzelpreis_cent, einstandspreis_cent)
    values (p_gegenbon_id, v_pos.artikel_id, - v_pos.menge,
            v_pos.einzelpreis_cent, v_pos.einstandspreis_cent);

    insert into public.bestand_bewegung (artikel_id, menge, typ, bon_id, nutzer_id)
    values (v_pos.artikel_id, v_pos.menge, 'storno', p_gegenbon_id, v_profil_id);
  end loop;

  -- -------------------------------------------------------------------------
  -- 11. Die Antwort des Erfolgsfalls, aus lokalen Variablen — hier stehen sie
  --     alle fest.
  -- -------------------------------------------------------------------------
  return jsonb_build_object(
    'gegenbon_id',      p_gegenbon_id,
    'nummer',           v_nummer,
    'jahr',             v_jahr,
    'summe_cent',       - v_original.summe_cent,
    'preisliste_id',    v_original.preisliste_id,
    'nachtraeglich',    v_nachtraeglich,
    'storniert_bon_id', p_bon_id,
    'bargeld_zurueck',  p_bargeld_zurueck,
    'bereits_gebucht',  false);
end;
$$;

comment on function public.bon_stornieren(uuid, uuid, boolean, timestamptz) is
  'Nimmt einen gebuchten Bon zurueck (F-14): Gegenbon, gespiegelte Positionen '
  'und Storno-Bestandsbewegungen gemeinsam oder gar nicht (N-04). Idempotent '
  'ueber die vom Geraet erzeugte p_gegenbon_id, die GEGEN p_bon_id geprueft '
  'wird. p_bargeld_zurueck unterscheidet Rueckgabe von Fehlbuchung und '
  'entscheidet den Sollbestand des Abschlusses (F-50).';

-- Postgres vergibt execute per Vorgabe an PUBLIC, und die Vorgabenaenderung in
-- 20260902150300_grundrechte.sql kommt daran ausdruecklich NICHT vorbei. Ohne
-- dieses revoke koennte auch anon die Funktion aufrufen — sie wuerde am Guard
-- scheitern, aber sie waere erreichbar.
revoke all on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  from public, anon;

grant execute on function public.bon_stornieren(uuid, uuid, boolean, timestamptz)
  to authenticated;
```

- [ ] **Schritt 6: Die mitreisende SK021-Reparatur anhängen** (Runbook Abschnitt 7).

An dieselbe Migrationsdatei anhängen, mit diesem Kopf:

```sql
-- ---------------------------------------------------------------------------
-- Mitreisende Reparatur (Runbook Abschnitt 7): Der SK021-Satz schliesst mit
-- einem GERADEN Anfuehrungszeichen und wird am Tresen gezeigt. CLAUDE.md
-- verlangt fuer Bildschirmsaetze das richtige Zeichen. Reine Textaenderung,
-- kein Verhalten.
-- ---------------------------------------------------------------------------
```

Danach `create or replace function private.preis_fuer(...)` mit dem **wörtlich
übernommenen** Rumpf aus `supabase/migrations/20260903090000_preisaufloesung.sql:87-155` —
Signatur, `language`, `stable`/`volatile`, `set search_path` und jede Zeile des Rumpfs
unverändert —, und **genau einer** Änderung an der `raise exception`-Zeile (dort `:150`):

> Das gerade Schlusszeichen **U+0022** hinter dem `%` wird durch das deutsche schliessende
> Anführungszeichen **U+201C** (`“`) ersetzt. Das öffnende Zeichen davor ist bereits
> **U+201E** (`„`) und bleibt, wie es ist.

**Die Codepoints stehen hier, weil die Zeichen nicht zu unterscheiden sind, wenn man sie
nur ansieht.** Die erste Fassung dieses Schrittes schrieb als Ersatzzeichen wieder ein
U+0022 hin, und der Nachweissatz stellte zwei identische Zeichenketten einander gegenüber.
Wer den Schritt ausführt, prüft deshalb mit `hexdump -C`, nicht mit den Augen: erwartet ist
`e2 80 9e 25 e2 80 9c`, nicht `e2 80 9e 25 22`.

Danach den `comment on function` und das `revoke all` aus derselben Quelle mit übernehmen.

Nachweis — das Kommando trägt die Zeichen selbst und hängt an keiner Darstellung:

```bash
grep -c $'„%“' supabase/migrations/20260908010000_rpc_bon_stornieren.sql   # -> 1
grep -c $'„%"' supabase/migrations/20260908010000_rpc_bon_stornieren.sql   # -> 0
```

Erwartet: **1** und **0**. Zur Gegenprobe liefert dasselbe Paar gegen die unveränderte
Quelle `20260903090000_preisaufloesung.sql` **0** und **1**.

- [ ] **Schritt 7: Nach dev schieben.**

```bash
npm run db:push
```

Erwartet: `Applying migration 20260908010000_rpc_bon_stornieren.sql...` und `Finished`.
**Nur dev.** Schlägt es fehl, ist das ein Befund: Melde die Fehlermeldung wörtlich und
ändere die Migration, statt sie ein zweites Mal zu schieben.

- [ ] **Schritt 8: Grün laufen lassen.**

```bash
npm run test:db 2>&1 | tail -5
```

Erwartet: **812** Zusicherungen grün (778 + 34), keine rot.

- [ ] **Schritt 9: Den Abgleich fahren.**

`db:abgleich` vergleicht ein **Abbild** mit den Migrationen und nimmt die Abbilddatei als
Argument (`scripts/db-abgleich.mjs:665`); ohne sie bricht es mit `Aufruf: node
scripts/db-abgleich.mjs <abbild-datei>` und Rückgabewert 2 ab. `db:abbild` dagegen nimmt
**kein** Argument, sondern schreibt nach stdout (`scripts/db-abbild.mjs:62`) — es wird
umgeleitet, nicht parametrisiert. Also beide Schritte, mit einer Datei im Scratchpad:

```bash
npm run db:abbild > <scratchpad>/abbild-e6-nach-migration.txt
npm run db:abgleich <scratchpad>/abbild-e6-nach-migration.txt
```

Erwartet: keine Abweichung zwischen Migrationen und dem Stand in dev.

- [ ] **Schritt 9a: Beweisen, dass eine Änderung ankommt.**

Die Schleife in Schritt 10 steht und fällt mit einer Frage, die sonst niemand stellt:
Erreicht eine geänderte Migration dev überhaupt? **Über `npm run db:push` tut sie es nicht.**
Sobald `20260908010000` in Schritt 7 angewandt wurde, steht die Version in
`supabase_migrations.schema_migrations`, und ein zweites `db push` überspringt die Datei und
meldet „up to date". Jede Mutation liefe dann gegen den unveränderten Stand und wäre
**grün** — und wer das nicht bemerkt, berichtet acht Mutationen ohne einen einzigen roten
Lauf, oder deutet die Grünfärbung als fehlende Zusicherung und baut Tests um, die in Ordnung
sind.

**RULING R207 (Mutationsschleife):** Die Mutationen dieser Aufgabe gehen über
`scripts/db-query.mjs` nach dev, nicht über `npm run db:push`, und **vor** der ersten
Mutation steht ein Nachweis, dass eine Änderung ankommt. *Kostet, wenn falsch:* Acht
Mutationen, acht grüne Läufe, kein einziger Beleg — und ein Bericht, der acht bestandene
Prüfungen behauptet, die nie stattgefunden haben. Der Runbook-Weg
(`docs/runbook.md:126-152`: Objekte droppen,
`delete from supabase_migrations.schema_migrations where version = '…';`, neu schieben)
führt zum selben Ziel und ist für eine Migration mit Tabellen-DDL der richtige; hier ist er
drei Schritte länger, ohne etwas zu leisten, was der unmittelbare Aufruf nicht leistet.

Zulässig ist der unmittelbare Aufruf, weil diese Migration ausschliesslich
`create or replace function` enthält — kein DDL an Tabellen, Typen oder Triggern. Er nimmt
denselben `db query --linked --file`-Weg wie die Testläufer und ersetzt die Funktion ohne
Rücksicht auf die Migrationshistorie. Den Token holt er sich selbst aus `token()`
(`scripts/db-query.mjs:46-54`) und legt ihn in die Umgebung des Kindprozesses; er steht in
**keiner** Kommandozeile und in keiner Ausgabe:

Als **Datei** im Scratchpad, nicht als `-e`-Einzeiler — zwei mechanische Gründe, beide am
08.09. gemessen: Das Arbeitsverzeichnis eines Agentenlaufs wird zwischen Aufrufen
zurückgesetzt, und `token()` sucht `ae_localdocs/superbase-token` **relativ** dazu; und ein
relativer Import-Specifier hat unter `--input-type=module -e` keine Basis, aus der er
auflösen könnte.

```js
// <scratchpad>/anwenden.mjs
process.chdir('/Users/danielagawes/dev/Scheunenkasse')
const { frageAb } = await import('file:///Users/danielagawes/dev/Scheunenkasse/scripts/db-query.mjs')
const { fehler } = frageAb('supabase/migrations/20260908010000_rpc_bon_stornieren.sql')
console.log(fehler ?? 'angewandt')
```

```bash
node <scratchpad>/anwenden.mjs
```

Erwartet: `angewandt`. Kommt stattdessen eine Meldung, ist sie der Befund — melde sie
wörtlich und umgehe sie nicht.

Der Nachweis selbst, in dieser Reihenfolge:

1. Eine harmlose Mutation setzen: in **Schritt 2** der Migration `errcode = 'SK014'` →
   `errcode = 'SK099'`.
2. Die Datei mit dem Aufruf oben ausführen.
3. `npm run test:db 2>&1 | tail -20`.
4. Erwartet: **die DB-Fälle 9 bis 11 sind rot** (`have: SK099 / want: SK014`). Die DB-Fälle
   18 und 19 bleiben grün — ihr SK014 kommt aus Schritt 3 und ist nicht mitmutiert. Genau
   diese Trennung macht den Nachweis scharf: Ein Lauf, in dem sich gar nichts ändert, sieht
   anders aus als einer, in dem sich das Falsche ändert.
5. Zurücknehmen, erneut ausführen, `npm run test:db` — wieder **812** grün.

**Werden die Fälle 9 bis 11 nicht rot, halt an und melde es.** Dann kam die Änderung nicht
an, und die ganze Schleife wäre wertlos: Acht grüne Läufe sähen aus wie acht bestandene
Prüfungen.

- [ ] **Schritt 10: Mutationen messen.**

Je Mutation die Migration ändern, sie mit dem Aufruf aus Schritt 9a nach dev bringen,
`npm run test:db` fahren, die rote Zahl **und den Namen des roten Falls** notieren, dann
**zurücknehmen und erneut ausführen**. Erst einchecken, dann mutieren (R163).

**RULING R208 (ehrliche Spalte):** „Erwartet rot" nennt, was der Lauf **tatsächlich** rot
färbt, samt Kaskade — und wo eine Mutation ihren Fall nicht isoliert, sagt die Spalte es und
der Absatz darunter begründet es. Eine Mutation, die gar nichts rot macht, steht nicht in
der Tabelle. *Kostet, wenn falsch:* Der Rahmen dieses Plans setzt fest, dass eine Mutation
aus dem falschen Grund nichts belegt (R160). Eine Spalte, die „DB-Fall 28" sagt, während in
Wahrheit die halbe Datei an einer Tabellenbedingung umfällt, macht aus dieser Regel eine
Behauptung: Der Umsetzer sieht rot, hakt ab, und die Zusicherung, um die es ging, ist nie
geprüft worden.

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | in Schritt 3 die Zusatzprüfung `storniert_bon_id is distinct from p_bon_id` entfernen | DB-Fälle 18 und 19 |
| b | in Schritt 10 `- v_pos.menge` → `v_pos.menge` bei der **Position** | DB-Fall 25 |
| c | in Schritt 10 `v_pos.menge` → `- v_pos.menge` bei der **Bewegung** | DB-Fälle 7 **und** 8, dazu alles, was auf einer Gegenbon-Zeile liest (20 bis 34) — nicht 27/28 allein; isoliert nichts, siehe unten |
| d | in Schritt 10 `v_profil_id` → `v_original.nutzer_id` bei der Bewegung | DB-Fall 30 (trägt nur unter R205) |
| e | in Schritt 10 den Beleg der Bewegung von `p_gegenbon_id` auf den **dritten, unbeteiligten Bon** setzen (dessen Kennung literal) | DB-Fall 29 |
| f | den NULL-Ast in Schritt 4 entfernen | DB-Fall 12 |
| g | `v_rolle < 'verwalter'` → `v_rolle < 'admin'` | DB-Fall 7 **und** alles, was unter der Verwalterin läuft; **DB-Fall 8 bleibt grün** — dieser Unterschied ist die Aussage |
| i | in **Schritt 9**, im `insert`: `- v_original.summe_cent` → `- v_original.summe_cent - 1` (**nicht** die gleichlautende Zeile in Schritt 11) | DB-Fall 20 |

**Acht** Mutationen, acht rote Läufe. Nach jeder die Migration zurücknehmen und erneut
ausführen, sonst arbeitet die nächste auf einem kaputten Stand. Nach der letzten steht die
unmutierte Fassung in dev, und der Abgleich aus Schritt 9 läuft ein zweites Mal. Er ist
dabei kein Netz: `db:abgleich` vergleicht **Namen, nicht Definitionen**
(`scripts/db-abgleich.mjs:15-19`) und sähe eine liegengebliebene Mutation gar nicht. Der
Grund, warum sie trotzdem verschwinden muss, ist Aufgabe 3 — sie prüft die Antwortform in
ihrem Schritt 1 gegen die **tatsächlich gebaute** Funktion in dev („Warum 3 nach 2 kommt").
Was hier stehen bleibt, misst sie dort.

**Warum es keine Mutation am `id`-Vergleich in Schritt 7 gibt.** Nahe läge sie: den Vergleich
entfernen, damit immer SK018 fliegt, und DB-Fall 31 rot sehen. Sie macht aber **nichts** rot.
DB-Fall 31 („Zweiter Aufruf, gleiche Kennung") erreicht Schritt 7 nie — Schritt 3 liest
`public.bon` nach `p_gegenbon_id`, findet die eigene Zeile in derselben Transaktion und kehrt
mit `bereits_gebucht = true` zurück. Schritt 7 wird nur erreicht, wenn zu `p_gegenbon_id`
**kein** Bon existiert; dann kann `v_gegenbon.id = p_gegenbon_id` nie wahr sein. Der Zweig
ist einsitzig unerreichbar, und der Entwurf sagt das selbst: „Was pgTAP nicht belegen kann",
Punkt 3, der vierte Rückgabeweg
(`docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md:509-519`). Belegt wird er
nicht hier, sondern in der Handabnahme mit **Abnahmekriterium C** — zwei Verwalter, zwei
Geräte, derselbe Bon (`…-design.md:43-46`). Deshalb steht er nicht als neunte Mutation da
und auch nicht als Notiz „hier vermerken, nicht messen": Eine Mutation, die niemand misst,
ist keine.

**Mutation (c) isoliert DB-Fall 28 nicht, und das lässt sich nicht ändern.** Eine negative
Menge bei `typ = 'storno'` verletzt `bestand_bewegung_richtung`
(`20260903070000_bestand.sql:83-93`) — ein gewöhnlicher `check` und damit **sofort**
wirksam. Der Aufruf scheitert mit 23514, der `DO`-Block fängt es, `code` wird `'23514'` —
und weil **beide** Stornos durch dieselbe Schleife laufen, fallen die DB-Fälle 7 und 8 und
mit ihnen jede Zusicherung, die danach eine Gegenbon-Zeile sucht und keine findet. Fall 28
belegt nichts mehr über das Vorzeichen. Eine isolierende Fassung gibt es nicht, solange
`bestand_bewegung_richtung` steht: Jede verdrehte Richtung fällt vorher an der Bedingung. Die
Mutation bleibt trotzdem stehen — sie belegt, dass die Richtung überhaupt geprüft wird, nur
eben von der Datenbank und nicht von Fall 28. Für **(g)** gilt dasselbe Muster aus einem
anderen Grund: Sie weist die Verwalterin ab, und damit fällt jeder Fall, der unter ihrer
Rolle läuft — auch die Fehlerfälle 9 bis 19, die nun SK002 statt ihres eigenen Codes sehen.
**DB-Fall 8 bleibt grün**, und genau dieser Unterschied trennt sie von einer Mutation, die
den Guard ganz entfernte.

**Die genaue Menge der roten Fälle bei (c) und (g) hängt an der Vorbereitung** — daran, unter
welcher Rolle sie die Fälle 9 bis 19 aufruft und aus welcher der beiden Buchungen die
Lesefälle ihre Zeilen holen. Der Umsetzer berichtet die **gemessene** Menge, nicht die hier
vermutete; verlangt ist von diesen beiden Mutationen nur, dass der genannte Fall rot wird
und dass niemand den Rest für einen Beleg hält.

**Die Mutationen (e) und (i) weichen den Tabellenbedingungen aus.** Die naheliegenden
Fassungen werden zwar rot, aber aus dem falschen Grund (R160): Ein Beleg auf `p_bon_id`
verletzt `bestand_bewegung_je_bon_und_artikel` (`20260903070000_bestand.sql:108-109`,
23505), weil das Original für denselben Artikel schon eine `verkauf`-Bewegung trägt; eine
positive Summe an einer Zeile mit `storniert_bon_id` verletzt `bon_storno_richtung`
(`20260903030000_bon.sql:266-269`, 23514). Beide sind sofort wirksam, reissen die ganze
Buchung mit und belegen nichts von dem, was in der Spalte steht. Die gewählten Fassungen
berühren keine Bedingung: Der dritte Bon trägt zu diesen Artikeln keine Bewegung, und
`- v_original.summe_cent - 1` bleibt negativ. Bei (i) entscheidet zudem die **Stelle**: Das
gleichlautende `- v_original.summe_cent` in Schritt 11 baut nur die Antwort, und DB-Fall 20
liest `public.bon` — dort mutiert bliebe er grün.

**Mutation (b) trägt DB-Fall 25 allein.** `bon_vollstaendig` und
`bon_position_summe_stimmt` sind `deferrable initially deferred`
(`20260903030000_bon.sql:458`, `:463`) und feuern erst beim COMMIT oder nach einem
ausdrücklichen `set constraints all immediate`. Diese Datei endet mit `rollback` und setzt
nirgends `set constraints` — die aufgeschobene Summenbedingung sieht die verdrehte Menge
also nie. Eines nur für diesen Nebeneffekt einzuführen wäre Aufwand ohne Ertrag; wie es
ginge, steht in `supabase/tests/README.md:93-121`.

- [ ] **Schritt 11: Commits.**

```bash
git add supabase/tests/160_rpc_bon_stornieren.sql
git commit -m "test(db): assert the storno contract before it exists"

git add supabase/migrations/20260908010000_rpc_bon_stornieren.sql
git commit -m "feat(db): add public.bon_stornieren and repair the SK021 quote"
```

**Abnahme:**

- `npm run test:db` → **812** grün (vorher 778 grün + 34 rot). Beide Zahlen im Bericht.
- Der Nachweis aus Schritt 9a: die DB-Fälle 9 bis 11 rot, danach wieder 812 grün.
- **Acht** Mutationen, jede mit roter Zahl und dem Namen des roten Falls; bei (c) und (g)
  samt der Kaskade, die die Spalte nennt.
- `db:abbild` + `db:abgleich` ohne Abweichung — nach Schritt 9 und noch einmal, nachdem die letzte
  Mutation zurückgenommen ist.
- `grep -c 'raise exception' supabase/migrations/20260908010000_rpc_bon_stornieren.sql` →
  **14**, und die Rechnung geht so auf: **12** in `bon_stornieren` (SK001, SK002,
  SK014 ×3, SK030 ×3, SK019 ×2, SK018, SK017) **+ 2** im wörtlich übernommenen
  `private.preis_fuer` (SK020 in `20260903090000_preisaufloesung.sql:129`, SK021 in `:153`)
  = **14**. Die Reparatur aus Schritt 6 bringt **beide** mit, nicht eine — sie übernimmt den
  ganzen Rumpf.
- `grep -c "set search_path = ''" supabase/migrations/20260908010000_rpc_bon_stornieren.sql`
  → **2** (die neue Funktion und die reparierte).
- `grep -n 'revoke all on function public.bon_stornieren' …` → genau eine Zeile.
- Kein `€`, kein `toFixed`, keine Umlaute in SQL-Bezeichnern.

---
## Aufgabe 3: Datenschicht — `src/data/bon.ts`

**Befund** (Entwurf „Was der Client liest", „Datenschicht"): `grep -rn "from('bon" src/`
liefert null Treffer. `kassiereBon` ist der einzige Berührungspunkt der Anwendung mit
`public.bon`, und er schreibt nur. Die Leseseite entsteht von Grund auf.

**RULING R181:** Die Messung der **einen** Einbettung (in der Rückrichtung) fällt aus
dieser Aufgabe heraus und wandert in die Handabnahme (Aufgabe 12). Der Grund ist praktisch:
In `.env.local` liegt nur der veröffentlichbare Schlüssel, und `anon` hat auf `bon` kein
Leserecht — eine Messung von der Kommandozeile träfe die Rechteschranke, bevor sie die
Einbettung träfe, und ihr Ergebnis wäre nicht eindeutig.

> **Nachtrag 09.09.2026 — diese Begründung ist widerlegt, die Entscheidung bleibt richtig.**
> Es ist genau umgekehrt: Weil `anon` kein Leserecht hat, ist ein **42501** der Beweis, dass
> PostgREST die Beziehung **aufgelöst** hat — die Rechteschranke macht die Messung
> *eindeutig*, statt sie zu verhindern. Zusammen mit **PGRST200** (keine Beziehung) und
> **PGRST118** (aufgelöst, aber to-many) ist die Frage anonym und ohne eine einzige gelesene
> Zeile entscheidbar. Für Etappe 6 ändert das nichts — der Zweischritt ist gebaut und
> richtig. Für die nächste Messung dieser Art ändert es das Werkzeug. Siehe Schritt 5 der
> Aufgabe 12 und Ruling R225 im Ledger. Gebaut wird deshalb der **Zweischritt**, der sicher ist. *Kostet, wenn falsch:*
Eine Einbettung, die in die falsche Richtung auflöst, liefert stillschweigend das Original
statt des Gegenbons — und die Liste zeigte jeden stornierten Bon als offen.

**Files:**
- Create: `src/data/bon.ts`
- Create: `src/data/bon.test.ts`
- Modify: `src/lib/database.types.ts` — in Schritt 4 **neu erzeugt** und in Schritt 7 mit
  eingecheckt. Die Datei steht hier, weil die Dateiliste das ist, woran der Controller
  Kollisionen zwischen zwei Umsetzern derselben Welle erkennt.

**Interfaces:**

*Consumes:* `Bonseite`, `Bonzeile`, `Bonposition`, `Gegenbonhinweis`, `Stornoauftrag`,
`Stornoantwort` aus `src/bons/typen.ts` (Aufgabe 1, per `import type`);
`public.bon_stornieren` aus Aufgabe 2; `Kassenclient` aus `src/lib/supabase.ts:42`;
`zuAppError` aus `src/lib/errors.ts`.

*Produces:*

```ts
export const BONS_JE_SEITE = 50

export async function ladeBonseite(client: Kassenclient, seite: number): Promise<Bonseite>
export async function sucheBonNachNummer(client: Kassenclient, nummer: number): Promise<Bonseite>
export async function storniereBon(
  client: Kassenclient,
  auftrag: Stornoauftrag,
  signal: AbortSignal,
): Promise<Stornoantwort>
```

### Schritte

- [ ] **Schritt 1: Die Attrappe und die scheiternden Fälle schreiben.**

Datei `src/data/bon.test.ts`. Der Aufbau folgt `src/data/kasse.test.ts:104-158`: eine
Client-Attrappe, deren `bauer()` die Kettenglieder anbietet und die gestellte Anfrage in ein
Protokoll legt; `rpc(...)` gibt ein Objekt mit `abortSignal` zurück und ist bewusst **nicht**
selbst thenable.

**Zwei Kettenglieder gibt es dort noch nicht und sind neu zu schreiben:** `range` und `in`.
`grep -rn 'range(' src/data/` liefert in der ganzen Datenschicht null Treffer, und der
`fakeClient` in `kasse.test.ts` kennt nur `eq`, `order` und `then` — für Daten-Fall 3
(`range`) und Daten-Fall 5 (`in`-Filter) gibt es also nichts abzuschreiben. Sie kommen nach
demselben Muster wie `order` ins `bauer()`-Objekt und legen ihre Argumente ins Protokoll:

```ts
      range(von: number, bis: number) {
        protokoll.rangeAufrufe.push([von, bis])
        return objekt
      },
      in(spalte: string, werte: unknown[]) {
        protokoll.inAufrufe.push([spalte, werte])
        return objekt
      },
```

Dazu die beiden Felder im Protokolltyp: `rangeAufrufe: [number, number][]` und
`inAufrufe: [string, unknown[]][]`, beide in der Anfangsbelegung auf `[]`.

**Vierzehn Fälle (Daten-Fall 1 bis 14):**

| # | Fall |
| --- | --- |
| 1 | `ladeBonseite` fragt `bon` mit der vollständigen Spaltenliste |
| 2 | … sortiert `kassiert_am` absteigend, `id` absteigend als Zweitschlüssel |
| 3 | … setzt `range(0, 49)` für Seite 0 und `range(50, 99)` für Seite 1 |
| 4 | … fragt **einstandspreis_cent nicht** ab |
| 5 | … stellt die zweite Abfrage mit `in`-Filter über die Kennungen der Seite |
| 6 | … stellt **keine** zweite Abfrage, wenn die Seite leer ist |
| 7 | … gibt `weitereMoeglich: true` zurück, wenn genau 50 Zeilen kamen |
| 8 | … gibt `weitereMoeglich: false` zurück bei 49 Zeilen |
| 9 | … übersetzt die Rohzeilen in `Bonzeile` samt Positionen und Artikelnamen |
| 10 | … wirft `zuAppError`, wenn die erste Abfrage einen Fehler meldet |
| 11 | … wirft `zuAppError`, wenn die **zweite** Abfrage einen Fehler meldet |
| 12 | `sucheBonNachNummer` filtert `nummer` und gibt `weitereMoeglich: false` |
| 13 | `storniereBon` schickt die vier Parameter unter ihren snake_case-Namen und hängt `abortSignal` an |
| 14 | … übersetzt die neun Antwortschlüssel in `Stornoantwort` |

Daten-Fall 4 ist die Zusicherung, die ein Detail **nicht** herausrechnet: Ein Vergleich der
ganzen Spaltenliste würde `einstandspreis_cent` mit abdecken — aber nur solange, wie
jemand die Liste nicht „aufräumt". Der eigene Fall benennt die Spalte.

Daten-Fall 11 gehört dazu, weil der Zweischritt zwei Fehlerquellen hat und die zweite leicht
vergessen wird.

- [ ] **Schritt 2: Rot laufen lassen.**

```bash
npx vitest run src/data/bon.test.ts
```

Erwartet: **ein Sammlungsfehler** — `Failed to resolve import "./bon"`, dazu `1 failed`
und „no tests", **nicht** vierzehn einzeln rote Fälle (R200, Begründung in Aufgabe 1,
Schritt 3). Der Beleg trägt: Die vierzehn Fälle waren vorher nicht grün. In den Bericht
gehört, was tatsächlich dastand.

- [ ] **Schritt 3: `src/data/bon.ts` schreiben.**

```ts
import type {
  Bonposition,
  Bonseite,
  Bonzeile,
  Gegenbonhinweis,
  Stornoantwort,
  Stornoauftrag,
} from '../bons/typen'
import { zuAppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

/**
 * Leseseite und Storno der Bonliste (Etappe 6, F-14).
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenentypen kommen per `import type` aus src/bons/typen.ts — der
 * einzige erlaubte Import von data/ nach bons/ (CLAUDE.md, Schichtung).
 *
 * BONS_JE_SEITE steht HIER und nicht in typen.ts: Ein `const` ist ein
 * Laufzeitwert, und die Erlaubnis fuer den seitlichen Import beruht darauf,
 * dass der Uebersetzer ihn restlos entfernt.
 */
export const BONS_JE_SEITE = 50

/**
 * einstandspreis_cent fehlt ABSICHTLICH. Die Spalte ist fuer authenticated
 * nicht vergeben (20260903030000_bon.sql:480-489), damit eine Tresenkraft
 * nicht ueber den Bon die Marge jedes Artikels liest. Der erzeugte Typ kennt
 * sie trotzdem — er sagt, was es GIBT, nicht, was man DARF.
 */
const BONZEILE_SPALTEN =
  'id,nummer,jahr,summe_cent,kassiert_am,storniert_bon_id,bargeld_zurueck,nachtraeglich,' +
  'bon_position(artikel_id,menge,einzelpreis_cent,artikel(bezeichnung,groesse))'

const GEGENBON_SPALTEN = 'id,nummer,jahr,bargeld_zurueck,storniert_bon_id'

type BonzeileRoh = {
  id: string
  nummer: number
  jahr: number
  summe_cent: number
  kassiert_am: string
  storniert_bon_id: string | null
  bargeld_zurueck: boolean | null
  nachtraeglich: boolean
  bon_position: {
    artikel_id: string
    menge: number
    einzelpreis_cent: number
    artikel: { bezeichnung: string; groesse: string | null } | null
  }[]
}

type GegenbonRoh = {
  id: string
  nummer: number
  jahr: number
  bargeld_zurueck: boolean | null
  storniert_bon_id: string | null
}

function zuBonposition(roh: BonzeileRoh['bon_position'][number]): Bonposition {
  return {
    artikelId: roh.artikel_id,
    menge: roh.menge,
    einzelpreisCent: roh.einzelpreis_cent,
    // Der Artikel kann fehlen, wenn die Einbettung ihn nicht mitbringt; ein
    // Bericht ohne Artikelnamen waere unbrauchbar, ein Absturz waere schlimmer.
    artikelBezeichnung: roh.artikel?.bezeichnung ?? 'Unbekannter Artikel',
    artikelGroesse: roh.artikel?.groesse ?? null,
  }
}

function zuBonzeile(roh: BonzeileRoh): Bonzeile {
  return {
    id: roh.id,
    nummer: roh.nummer,
    jahr: roh.jahr,
    summeCent: roh.summe_cent,
    kassiertAm: roh.kassiert_am,
    storniertBonId: roh.storniert_bon_id,
    bargeldZurueck: roh.bargeld_zurueck,
    nachtraeglich: roh.nachtraeglich,
    positionen: roh.bon_position.map(zuBonposition),
  }
}

/**
 * Die zweite Abfrage. Sie ist noetig, weil die Liste zu jedem Bon wissen muss,
 * ob ein Gegenbon auf ihn zeigt — der Verweis steht aber auf dem GEGENBON, es
 * ist also die Rueckrichtung eines SELBSTBEZUEGLICHEN Fremdschluessels. Welche
 * Richtung PostgREST bei gleichlautendem Hinweis waehlt, ist nicht nachgelesen,
 * und Raten waere hier genau der Fehler, den dieses Projekt sonst misst
 * (Ruling R181).
 */
async function ladeGegenbons(
  client: Kassenclient,
  kennungen: string[],
): Promise<Map<string, Gegenbonhinweis>> {
  const karte = new Map<string, Gegenbonhinweis>()
  if (kennungen.length === 0) return karte

  const { data, error, status } = await client
    .from('bon')
    .select(GEGENBON_SPALTEN)
    .in('storniert_bon_id', kennungen)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  for (const zeile of (data ?? []) as unknown as GegenbonRoh[]) {
    // Beide Spalten sind am Gegenbon per Bedingung gesetzt
    // (bon_storno_angaben); die Pruefung haelt den Typ eng, ohne zu behaupten,
    // sie koennte fehlschlagen.
    if (zeile.storniert_bon_id === null || zeile.bargeld_zurueck === null) continue
    karte.set(zeile.storniert_bon_id, {
      id: zeile.id,
      nummer: zeile.nummer,
      jahr: zeile.jahr,
      bargeldZurueck: zeile.bargeld_zurueck,
    })
  }

  return karte
}

async function zuBonseite(client: Kassenclient, roh: BonzeileRoh[], voll: boolean): Promise<Bonseite> {
  const zeilen = roh.map(zuBonzeile)
  const gegenbons = await ladeGegenbons(
    client,
    zeilen.filter((z) => z.storniertBonId === null).map((z) => z.id),
  )
  return { zeilen, gegenbons, weitereMoeglich: voll }
}

/**
 * Eine Seite der Bonliste, neueste zuerst. `seite` ist NULLBASIERT.
 *
 * Sortiert wird kassiert_am absteigend mit id als Zweitschluessel, damit die
 * Ordnung total ist; kassiert_am allein liesse zwei gleichzeitige Bons in
 * beliebiger Folge stehen und das Blaettern Zeilen doppeln.
 *
 * BENANNTE GRENZE: .range() ist Versatz-Blaettern. Waehrend geblaettert wird,
 * buchen andere Geraete weiter, der Kopf rutscht, und die zweite Seite kann
 * eine Zeile wiederholen. Bei einigen hundert Bons je Abend ist das harmlos
 * und beim Neuladen weg.
 */
export async function ladeBonseite(client: Kassenclient, seite: number): Promise<Bonseite> {
  const von = seite * BONS_JE_SEITE
  const { data, error, status } = await client
    .from('bon')
    .select(BONZEILE_SPALTEN)
    .order('kassiert_am', { ascending: false })
    .order('id', { ascending: false })
    .range(von, von + BONS_JE_SEITE - 1)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = (data ?? []) as unknown as BonzeileRoh[]
  return zuBonseite(client, roh, roh.length === BONS_JE_SEITE)
}

/**
 * Suche ueber die Bonnummer, OHNE Jahresangabe: Die Nummer laeuft je Jahr, ein
 * Treffer je Jahr ist moeglich, und die Liste zeigt dann beide mit ihrem Jahr —
 * statt den Verwalter vorher nach einem Jahr zu fragen, das er nicht im Kopf
 * hat.
 */
export async function sucheBonNachNummer(client: Kassenclient, nummer: number): Promise<Bonseite> {
  const { data, error, status } = await client
    .from('bon')
    .select(BONZEILE_SPALTEN)
    .eq('nummer', nummer)
    .order('jahr', { ascending: false })

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return zuBonseite(client, (data ?? []) as unknown as BonzeileRoh[], false)
}

type StornoAntwortRoh = {
  gegenbon_id: string
  nummer: number
  jahr: number
  summe_cent: number
  preisliste_id: string
  nachtraeglich: boolean
  storniert_bon_id: string
  bargeld_zurueck: boolean
  bereits_gebucht: boolean
}

/**
 * SIGNAL gehoert nicht zum Auftrag — jeder Versuch zieht ein frisches
 * AbortSignal.timeout; ein abgelaufenes wiederzuverwenden hiesse, jede
 * Wiederholung sofort abzubrechen.
 *
 * DER STATUS GEHT MIT (Ruling R142): Der Abbruch kommt von postgrest-js als
 * regulaere Antwort mit status 0 und der Meldung "TimeoutError: …" an. Der
 * Status ist der Traeger, der Wortlaut in errors.ts nur der Gurt.
 */
export async function storniereBon(
  client: Kassenclient,
  auftrag: Stornoauftrag,
  signal: AbortSignal,
): Promise<Stornoantwort> {
  const { data, error, status } = await client
    .rpc('bon_stornieren', {
      p_gegenbon_id: auftrag.gegenbonId,
      p_bon_id: auftrag.bonId,
      p_bargeld_zurueck: auftrag.bargeldZurueck,
      p_storniert_am: auftrag.storniertAm,
    })
    .abortSignal(signal)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const antwort = data as unknown as StornoAntwortRoh
  return {
    gegenbonId: antwort.gegenbon_id,
    nummer: antwort.nummer,
    jahr: antwort.jahr,
    summeCent: antwort.summe_cent,
    preislisteId: antwort.preisliste_id,
    nachtraeglich: antwort.nachtraeglich,
    storniertBonId: antwort.storniert_bon_id,
    bargeldZurueck: antwort.bargeld_zurueck,
    bereitsGebucht: antwort.bereits_gebucht,
  }
}
```

- [ ] **Schritt 4: Die Typen neu erzeugen.**

Die RPC ist neu, der erzeugte Typ kennt sie noch nicht:

```bash
npm run types && npm run typecheck
```

Erwartet: `src/lib/database.types.ts` enthält danach `bon_stornieren` unter `Functions`.
Prüfen:

```bash
grep -c 'bon_stornieren' src/lib/database.types.ts
```

Erwartet: mindestens **1**.

- [ ] **Schritt 5: Grün laufen lassen.**

```bash
npx vitest run src/data/bon.test.ts
```

Erwartet: **14 Fälle grün.**

- [ ] **Schritt 6: Mutationen messen.** Erst einchecken, dann mutieren (R163).

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | `einstandspreis_cent` in `BONZEILE_SPALTEN` aufnehmen | Daten-Fall 4 |
| b | `ascending: false` → `true` bei `kassiert_am` | Daten-Fall 2 |
| c | die zweite `.order('id', …)` entfernen | Daten-Fall 2 |
| d | `von + BONS_JE_SEITE - 1` → `von + BONS_JE_SEITE` | Daten-Fall 3 |
| e | `roh.length === BONS_JE_SEITE` → `>= 1` | Daten-Fall 8 |
| f | in `ladeGegenbons` den Frühausstieg bei leerer Liste entfernen | Daten-Fall 6 |
| g | in `ladeGegenbons` das `throw zuAppError` entfernen | Daten-Fall 11 |
| h | in `storniereBon` `.abortSignal(signal)` entfernen | Daten-Fall 13 |
| i | `p_bargeld_zurueck` → `p_bargeldzurueck` | Daten-Fall 13 |

Neun Mutationen, neun rote Läufe.

- [ ] **Schritt 7: Commits.**

```bash
git add src/data/bon.test.ts
git commit -m "test(data): pin the bon read path and the storno rpc call"

git add src/data/bon.ts src/lib/database.types.ts
git commit -m "feat(data): read the bon list in two queries and call bon_stornieren"
```

**Abnahme:**

- `npx vitest run src/data/bon.test.ts` → **14 grün** (vorher 14 rot).
- Neun Mutationen mit roter Zahl.
- `grep -c 'einstandspreis' src/data/bon.ts` → **1** — genau der erklärende Kopfkommentar
  über `BONZEILE_SPALTEN` („einstandspreis_cent fehlt ABSICHTLICH. …"), nie ein Vorkommen
  **in** `BONZEILE_SPALTEN`. Der Kommentar wird **nicht** umformuliert: Er trägt die
  Begründung, warum die Spalte fehlt, und ohne ihn nimmt der nächste Leser sie auf.
  Der schärfere Nachweis daneben, der den Kommentar ausblendet:
  `grep -c 'einstandspreis' <(grep -v '^ \*' src/data/bon.ts)` → **0**.
- `grep -c "from('bon" src/data/bon.ts` → **3** (zwei Leser plus die Gegenbon-Abfrage).
- `grep -rn 'supabase\.' src/data/bon.ts` → **keine Ausgabe** (der Client wird übergeben).
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---

## Aufgabe 4: Route und Navigation

**Befund** (Entwurf „Oberfläche", Route und Navigation): `src/App.tsx:71-79` führt den
Verwalterblock mit vier Routen. `src/components/Shell.tsx:60-65` führt
`VERWALTUNGSPUNKTE` mit vier Objekten; `Shell.tsx:153` begründet die seitlich schiebbare
Einzeile mit „Sechs Punkte brechen am Handy auf zwei Zeilen und kosten damit 101 statt
53 px". `src/components/Shell.dom.test.tsx:89` hält dieselbe Vierer-Liste; **vier** Fälle
vergleichen mit `toEqual` gegen sie (`:102`, `:109`, `:118`, `:124`), zwei davon gegen die
volle Liste und zwei gegen `[]`.

**RULING R182:** Die roten Fälle in `Shell.dom.test.tsx` werden **nicht** vorher angepasst.
Sie werden erst rot gemacht, gezählt und dann nachgezogen. Damit überhaupt etwas rot werden
**kann**, wird zuvor der Helfer `sichtbareVerwaltungspunkte()` umgestellt: Er filtert heute
über die erwartete Vierer-Liste und sieht einen fünften Link deshalb gar nicht (Schritt 1).
*Kostet, wenn falsch:* Wer die Erwartung zuerst ändert, hat keinen Beleg mehr dafür, dass
der Punkt überhaupt angekommen ist — die Fälle wären grün, ob mit oder ohne Eintrag. Und
wer den Helfer stehen lässt, hat denselben Zustand mit mehr Zeremonie: Der Eintrag ginge
ein, ohne dass ein einziger Fall dazu etwas sagte.

**Files:**
- Modify: `src/components/Shell.tsx:60-65` (ein Objekt), `:153` (die Zahl im Kommentar)
- Modify: `src/components/Shell.dom.test.tsx:89` (die Liste), `:91-95` (der Helfer) und der
  Fall zur Rollenwache
- Modify: `src/App.tsx` (ein Import, eine Route)
- Create: `src/pages/verwaltung/Bons.tsx` (Gerüst; Aufgabe 7 ersetzt es) — sie entsteht in
  Schritt 5 und wird in Schritt 9 eingecheckt, gehört also in die Liste, an der der
  Controller Kollisionen zwischen zwei Umsetzern derselben Welle erkennt.

**Interfaces:**

*Consumes:* nichts aus dieser Etappe — die Seite `Bons` entsteht erst in Aufgabe 7. Damit
`App.tsx` übersetzt, legt **diese** Aufgabe eine minimale Seite an, die Aufgabe 7 ersetzt:

*Produces:*

```tsx
// src/pages/verwaltung/Bons.tsx — Geruest, Aufgabe 7 fuellt es
export function Bons({ client }: { client: Kassenclient }): ReactElement
```

### Schritte

- [ ] **Schritt 1: Das Messgerät scharf machen, dann rot machen und zählen.**

Erst den Helfer, dann den Navigationspunkt, dann die Messung — die Reihenfolge ist der Beleg.

`sichtbareVerwaltungspunkte()` (`src/components/Shell.dom.test.tsx:91-95`) filtert heute
ausschliesslich über die Vierer-Liste darüber und **sieht einen fünften Link gar nicht**.
Ein neuer Navigationspunkt macht damit keinen einzigen Fall rot. Der Helfer wird deshalb
umgestellt, **bevor** an der Shell etwas geändert wird:

```ts
/** Die Punkte, die JEDE angemeldete Rolle sieht — sie zaehlen hier nicht mit. */
const ROLLENFREIE_PUNKTE = ['Kasse', 'Bestand']

function sichtbareVerwaltungspunkte() {
  // Alles, was DA IST, minus der rollenfreien Punkte — nicht ein Filter ueber
  // die erwartete Liste: Der saehe einen unerwarteten Link nie.
  return screen
    .getAllByRole('link')
    .map((punkt) => punkt.textContent ?? '')
    .filter((name) => !ROLLENFREIE_PUNKTE.includes(name))
}
```

Das ist **keine** vorweggenommene Anpassung der Erwartung: `VERWALTUNGSPUNKTE` in `:89`
bleibt bei seinen vier Einträgen, und alle vier `toEqual`-Fälle bleiben grün. Geändert wird
das Messgerät, nicht der Sollwert. Zur Kontrolle vor dem nächsten Handgriff:
`npx vitest run src/components/Shell.dom.test.tsx` → unverändert grün.

Dann in `src/components/Shell.tsx`, `VERWALTUNGSPUNKTE` um einen fünften Eintrag ergänzen:

```tsx
  { zu: '/verwaltung/bons', text: 'Bons' },
```

Dann:

```bash
npx vitest run src/components/Shell.dom.test.tsx
```

Erwartet: **2 Fälle rot** — „zeigt einer Verwalterin alle vier Verwaltungspunkte" und „zeigt
einer Adminin ebenfalls alle vier Verwaltungspunkte", je mit einem `toEqual`-Unterschied,
der `'Bons'` als zusätzliches Element zeigt. Die beiden Fälle, die `[]` erwarten (Benutzer,
kein Profil), bleiben **grün** — der Punkt ist rollengebunden, und genau das sollen sie
sagen. Zahl in den Bericht.

- [ ] **Schritt 2: Die Erwartung nachziehen.**

In `src/components/Shell.dom.test.tsx:89`:

```ts
const VERWALTUNGSPUNKTE = ['Artikel', 'Kategorien', 'Lieferanten', 'Zählung', 'Bons']
```

- [ ] **Schritt 3: Einen Fall ergänzen, der die Rollenwache am neuen Punkt belegt.**

```tsx
it('zeigt „Bons" der Rolle benutzer nicht', () => {
  baue({ ...ANNA, rolle: 'benutzer' })
  expect(screen.queryByRole('link', { name: 'Bons' })).toBeNull()
})
```

Der Helfer der Datei heisst `baue` (`src/components/Shell.dom.test.tsx:39-44`) und nimmt
`(profil: NutzerProfil | null, pfad?, sperrsatz?, breit?)` — kein Objekt mit einer Rolle
darin. Die Rolle kommt über eine Kopie von `ANNA`, genau wie in `:99` für dieselbe Rolle.

- [ ] **Schritt 4: Die Zahl im Kommentar nachziehen** (`src/components/Shell.tsx:153`).

Aus „Sechs Punkte brechen am Handy auf zwei Zeilen und kosten damit 101 statt 53 px" wird:

```
        // EINE ZEILE, seitlich schiebbar, statt Umbruch: Sieben Punkte brechen
        // am Handy auf zwei Zeilen und kosten damit 101 statt 53 px — und die
```

Der Rest des Kommentars bleibt. **Die 101 und die 53 bleiben ebenfalls stehen**: Sie
messen den Umbruch, nicht die Zahl der Punkte. Ob sie mit sieben Punkten noch stimmen,
misst Aufgabe 11 — bis dahin behauptet der Kommentar nichts Falsches, weil er die
Bauform begründet und nicht die Punktzahl.

- [ ] **Schritt 5: Das Seitengerüst anlegen.**

Datei `src/pages/verwaltung/Bons.tsx`:

```tsx
import type { ReactElement } from 'react'

import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Bonliste mit Storno (Etappe 6, F-14). Geruest aus Aufgabe 4 des
 * Umsetzungsplans; Aufgabe 7 fuellt es. Der Client kommt als Prop —
 * Komponenten kennen die Datenbank nicht (CLAUDE.md, Schichtung).
 */
export function Bons({ client }: { client: Kassenclient }): ReactElement {
  void client
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Bons</h2>
    </div>
  )
}
```

- [ ] **Schritt 6: Die Route eintragen.**

In `src/App.tsx`, den Import zu den übrigen Verwaltungsseiten (alphabetisch vor `Artikel`
gibt es keinen Platz — hinter `Zaehlung` einreihen ist ebenso vertretbar; folge der
bestehenden Ordnung der Datei), und im Block hinter `RequireRolle`:

```tsx
                  <Route path="/verwaltung/bons" element={<Bons client={supabase} />} />
```

- [ ] **Schritt 7: Grün laufen lassen.**

```bash
npx vitest run src/components/Shell.dom.test.tsx && npm run typecheck
```

Erwartet: alle Fälle grün, **einer mehr als vorher**; `typecheck` ohne Ausgabe.

- [ ] **Schritt 8: Mutationen messen.**

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | den fünften Eintrag aus `VERWALTUNGSPUNKTE` entfernen | die **zwei** `toEqual`-Fälle mit voller Liste (Verwalterin, Adminin) |
| b | `{ zu: '/verwaltung/bons', text: 'Bons' }` nach `ALLE_PUNKTE` verschieben | **fünf**: alle vier `toEqual`-Fälle und der neue Rollenfall |
| c | `text: 'Bons'` → `text: 'Bon'` | die **zwei** `toEqual`-Fälle mit voller Liste (Verwalterin, Adminin) |

Drei Mutationen, drei rote Läufe.

**Warum (a) und (c) nur zwei Fälle treffen:** Von den vier `toEqual`-Fällen vergleichen nur
die beiden gegen die volle Liste (`:105-110` Verwalterin, `:115-119` Adminin); die anderen
beiden erwarten `[]` (`:98-103` Benutzer, `:121-125` kein Profil) und bleiben grün, weil sich
an der Vierer-Liste der Verwaltung für sie nichts ändert.

**Warum (b) fünf trifft:** Ein Punkt in `ALLE_PUNKTE` ist rollenfrei. Die beiden
`[]`-Fälle sehen ihn dann (`['Bons']` statt `[]`), die beiden Volllistenfälle sehen ihn an
der falschen Stelle (`['Bons', 'Artikel', …]` statt `['Artikel', …, 'Bons']`), und der neue
Rollenfall findet den Link, den er nicht finden darf. Die Zahl steht hier, weil eine
Mutation, die anders rot wird als angesagt, nach R160 nichts belegt — und ein Umsetzer, der
fünf misst und eine erwartet, hält zu Recht an.

- [ ] **Schritt 9: Commits.**

```bash
git add src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(shell): add the Bons entry to the management navigation"

git add src/pages/verwaltung/Bons.tsx src/App.tsx
git commit -m "feat(bons): add the guarded /verwaltung/bons route with a stub page"
```

**Abnahme:**

- `npx vitest run src/components/Shell.dom.test.tsx` → alle grün, Fallzahl **+1**
  gegenüber vorher; die **2** roten aus Schritt 1 im Bericht.
- Drei Mutationen mit roter Zahl.
- `grep -c 'verwaltung/bons' src/App.tsx src/components/Shell.tsx` → je **1**.
- `grep -n 'Sieben Punkte' src/components/Shell.tsx` → eine Zeile.
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---
## Aufgabe 5: `Bonliste`

**Befund** (Entwurf „Die Listenzeile", „Bedienung"): Es gibt keine Bonliste. Das Muster
steht in `src/pages/verwaltung/Artikel.tsx:956-971` (Tabelle) und `:1001-1060` (Zeile):
`class="kartenliste w-full border-collapse text-left"`, `aria-busy={laedtNach || undefined}`,
`role="table"`/`"row"`/`"cell"`/`"columnheader"` **ausgeschrieben**, und je Zelle ein
`data-label`.

**RULING R183:** Der Kopfkommentar zur Klasse `kartenliste` wird **nicht** aus
`Artikel.tsx:968-969` abgeschrieben. Dort steht „unter 40rem"; `src/index.css:136` schaltet
bei **48 rem** um und begründet den Unterschied ausdrücklich mit einer Messung. *Kostet,
wenn falsch:* Der Fehler wanderte in eine zweite Datei, und die nächste Person, die ihn
liest, misst am falschen Punkt.

**RULING R184:** Jeder Zeilenknopf trägt ein `aria-label` mit der Bonnummer
(`Bon 47 stornieren`). *Kostet, wenn falsch:* Fünfzig Zeilen mit dem identischen Namen
„Stornieren" — am Bildschirm unterscheidet die Zeile sie, für einen Screenreader und für
`getByRole('button', { name: … })` nichts.

**Files:**
- Create: `src/bons/Bonliste.tsx`
- Create: `src/bons/Bonliste.dom.test.tsx`

**Interfaces:**

*Consumes:* `Bonzeile`, `Gegenbonhinweis` (Aufgabe 1); `zeilenzustand`, `artikelZelle`
(Aufgabe 1); `Betrag` aus `src/components/Betrag`; `Knopf` aus `src/components/Knopf`;
`Hinweis` aus `src/components/Hinweis`; `formatiereZeitpunkt` aus `src/lib/datetime`;
die Sätze aus `src/bons/saetze`.

*Produces:*

```tsx
export function Bonliste({
  zeilen,
  gegenbons,
  suche,
  laedtNach,
  gesperrt,
  darfStornieren,
  beiStorno,
}: {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  suche: number | null
  laedtNach: boolean
  gesperrt: boolean
  darfStornieren: boolean
  beiStorno: (zeile: Bonzeile) => void
}): ReactElement
```

### Schritte

- [ ] **Schritt 1: Die scheiternden Fälle schreiben** — `src/bons/Bonliste.dom.test.tsx`,
  **achtzehn Fälle** (UI-Fall 1 bis 16 plus die nachgetragenen UI-Fälle 14a und 16a; die
  UI-Nummerierung läuft von hier bis Aufgabe 9 durch, siehe R198):

| # | Fall |
| --- | --- |
| 1 | Leer und ohne Suche: Titel „Noch keine Bons" und sein Satz |
| 2 | Leer mit Suche 47: Titel „Kein Treffer" und **die Nummer 47 im Satz** |
| 3 | Ein offener Bon zeigt den Knopf mit dem Namen „Bon 47 stornieren" |
| 4 | Ein stornierter Bon zeigt „Storniert mit Bon 48 · Geld zurückgegeben" |
| 5 | … und bei `bargeldZurueck: false` „· Fehlbuchung" |
| 6 | … und **keinen** Storno-Knopf |
| 7 | Ein Gegenbon zeigt das Merkmal „Gegenbon" und keinen Knopf |
| 8 | Die Summe steht über `<Betrag>`; ein Gegenbon zeigt sie negativ |
| 9 | Die Artikelzelle ist **ein** Textknoten mit „ · " zwischen den Positionen |
| 10 | Die Handlungszelle trägt `data-label="Aktionen"` — **Plural** |
| 11 | Jede Zelle trägt ihr `data-label`; sechs Spalten je Zeile |
| 12 | Die Zeitspalte zeigt `formatiereZeitpunkt`, nicht die rohe Zeichenkette |
| 13 | `laedtNach` setzt `aria-busy` an der Tabelle |
| 14 | `gesperrt` setzt `aria-busy` an jedem Zeilenknopf, **nicht** `disabled` |
| 14a | Ein Tipp auf den Zeilenknopf ruft `beiStorno` **nicht**, solange `gesperrt` gesetzt ist |
| 15 | `darfStornieren: false` blendet alle Knöpfe aus |
| 16 | **Zwei** offene Zeilen: Ein Tipp auf den Knopf der **zweiten** ruft `beiStorno` mit **dieser** Zeile |
| 16a | Der Knopf trägt **sichtbar** die Beschriftung „Stornieren" |

UI-Fall 10 ist die Zusicherung, die ein Detail nicht herausrechnet: UI-Fall 11 prüft,
**dass** jede Zelle ein `data-label` hat; nur UI-Fall 10 prüft, dass es der Wert ist, an den
`src/index.css:208` und `:215` binden. UI-Fall 14 prüft ausdrücklich das Fehlen von
`disabled` — `aria-busy` allein zu prüfen liesse ein zusätzliches `disabled` durch.

**RULING R213:** Wo ein Knopf „gesperrt ohne `disabled`" ist (R46/R84/R87), bekommt die
Wache im Klickhandler ihren **eigenen** Fall. `aria-busy` ist eine Meldung und keine Sperre:
Der Knopf bleibt im Baum, behält den Fokus und nimmt den Klick an — genau darin besteht der
Zweck der Hausregel. Damit ist `if (gesperrt) return` die einzige Stelle, die den zweiten
Tipp aufhält, und ein Fall, der nur die beiden Attribute liest, sagt über sie nichts.
*Kostet, wenn falsch:* Mutation (f) nimmt die Wache heraus, keines der beiden Attribute
ändert sich, UI-Fall 14 bleibt grün — eine Mutation ohne roten Lauf belegt so wenig wie eine,
die aus dem falschen Grund rot wird (R160, R166). Am Tresen hinge daran ein zweiter
Storno-Vorgang auf demselben Bon, den dann allein die Wache in `oeffne` (Aufgabe 8) auffängt.

**UI-Fall 14a ist der Fall dazu**, und sein Aufbau ist die halbe Miete: Den Zeilenknopf gibt
es nur unter `darfStornieren` und nur in einer **offenen** Zeile (`storniertBonId: null`,
kein Eintrag in `gegenbons`) — ein Fall auf einem Knopf, der gar nicht rendert, wäre genau
die Sorte Zusicherung, die diese Runde austrägt. Eine Zusicherung genügt:

```tsx
const { beiStorno } = baue({ gesperrt: true })
// aria-busy ja, disabled nein (UI-Fall 14) — der Klick kommt also an, und nur
// die Wache im Handler haelt ihn auf.
fireEvent.click(screen.getByRole('button', { name: 'Bon 47 stornieren' }))
expect(beiStorno).not.toHaveBeenCalled()
```

`baue` ist der Aufbauhelfer der Datei: Vorgaben für alle sieben Props, überschreibbar per
`Partial<ComponentProps<typeof Bonliste>>`, die Meldungen als `vi.fn()`. Die Hausform steht
in `src/kasse/Bonbereich.dom.test.tsx:42-60`, der Zwilling dieses Falls — gesperrt ohne
`disabled`, Klick, `not.toHaveBeenCalled()` — auf `:100-119`. **Seine Vorgabe ist genau eine
offene Zeile mit `nummer: 47` und `darfStornieren: true`** — dieselbe Zeile, auf die schon
UI-Fall 3 seinen Knopfnamen stützt. Nur so trifft `'Bon 47 stornieren'` hier ohne eigenen
Aufbau; UI-Fall 16 überschreibt dafür `zeilen`.

**RULING R214:** UI-Fall 16 rendert **zwei** offene Zeilen und tippt die **zweite** an, und
Mutation (l) wird als `beiStorno(zeilen[0] as Bonzeile)` geschrieben. *Kostet, wenn falsch:*
Bei einer einzigen Zeile ist `zeilen[0]` genau diese Zeile — die Mutation wäre die Identität
und bliebe grün. Und ohne die Behauptung wäre sie die einzige Mutation des Plans, die `tsc`
ablehnt: Unter `noUncheckedIndexedAccess` (`tsconfig.app.json:31`) hat der Zugriff den Typ
`Bonzeile | undefined` und passt nicht auf `beiStorno`. Für den roten Lauf allein wäre das
folgenlos (esbuild übersetzt ohne Typprüfung); die Form soll trotzdem dieselbe bleiben wie
überall sonst.

```tsx
const { beiStorno } = baue({ zeilen: [BON_47, BON_49] })
fireEvent.click(screen.getByRole('button', { name: 'Bon 49 stornieren' }))
expect(beiStorno).toHaveBeenCalledWith(BON_49)
```

**UI-Fall 16a ist nachgetragen, und der Grund ist buchhalterisch:** `aria-label` (Ruling
R184) **überschreibt** den Kindtext im Baum der Barrierefreiheit. UI-Fall 3 sichert deshalb
nur den zusammengesetzten Namen „Bon 47 stornieren" zu; die sichtbare Beschriftung wäre von
keinem Fall gedeckt, und die Konstante `STORNIEREN` aus `src/bons/saetze.ts` hätte in
Aufgabe 12 Schritt 3 **null** Treffer. Eine Zeile genügt:

```tsx
expect(screen.getByRole('button', { name: 'Bon 47 stornieren' }).textContent).toBe('Stornieren')
```

**Das Literal und nicht `STORNIEREN`** — Hauskonvention: Der Test kennt den Wortlaut, die
Komponente die Konstante, und eine Umformulierung bricht deshalb genau einen Fall
(`src/kasse/Bonbereich.dom.test.tsx:103` macht es für `LEERER_BON_SATZ` genauso). Nur so
geht Aufgabe 12 Schritt 3 auf.

- [ ] **Schritt 2: Rot laufen lassen.**

```bash
npx vitest run src/bons/Bonliste.dom.test.tsx
```

Erwartet: **18 rot.** Zahl in den Bericht.

- [ ] **Schritt 3: `src/bons/Bonliste.tsx` schreiben.**

```tsx
import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { formatiereZeitpunkt } from '../lib/datetime'
import {
  KEIN_TREFFER_TITEL,
  LEER_SATZ,
  LEER_TITEL,
  MERKMAL_GEGENBON,
  STORNIEREN,
  keinTrefferSatz,
  merkmalStorniert,
} from './saetze'
import type { Bonzeile, Gegenbonhinweis } from './typen'
import { artikelZelle, zeilenzustand } from './zeilenzustand'

/**
 * Die Bonliste (Etappe 6, F-14).
 *
 * `kartenliste`: siehe src/index.css:136 — unterhalb von 48 rem wird aus jeder
 * Zeile ein Kasten und aus jeder Zelle eine Zeile mit ihrer Beschriftung aus
 * `data-label`. NICHT 40 rem: Der Unterschied ist dort gemessen und begruendet
 * (Ruling R183).
 *
 * DIE ROLLEN STEHEN AUSGESCHRIEBEN, obwohl ein <table> sie ohnehin traegt:
 * Unter der Kartenbreite macht `display: block` aus jeder Zelle einen Kasten
 * und nimmt dem Baum der Barrierefreiheit dabei still die Tabellensemantik.
 */
export function Bonliste({
  zeilen,
  gegenbons,
  suche,
  laedtNach,
  gesperrt,
  darfStornieren,
  beiStorno,
}: {
  zeilen: Bonzeile[]
  gegenbons: Map<string, Gegenbonhinweis>
  suche: number | null
  laedtNach: boolean
  gesperrt: boolean
  darfStornieren: boolean
  beiStorno: (zeile: Bonzeile) => void
}): ReactElement {
  if (zeilen.length === 0) {
    // Zwei verschiedene Leerzustaende, und der Unterschied ist keine Feinheit:
    // "noch nichts gebucht" und "diese Nummer gibt es nicht" verlangen
    // verschiedene naechste Handgriffe.
    return suche === null ? (
      <Hinweis art="info" dringend={false} titel={LEER_TITEL}>
        <p>{LEER_SATZ}</p>
      </Hinweis>
    ) : (
      <Hinweis art="info" dringend={false} titel={KEIN_TREFFER_TITEL}>
        <p>{keinTrefferSatz(suche)}</p>
      </Hinweis>
    )
  }

  return (
    <table
      // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet — die
      // Tabelle steht ja weiter da.
      aria-busy={laedtNach || undefined}
      role="table"
      className="kartenliste w-full border-collapse text-left"
    >
      <thead>
        <tr role="row" className="border-b border-rand">
          <th scope="col" role="columnheader" className="py-2">Nummer</th>
          <th scope="col" role="columnheader" className="py-2">Zeit</th>
          <th scope="col" role="columnheader" className="py-2">Summe</th>
          <th scope="col" role="columnheader" className="py-2">Artikel</th>
          <th scope="col" role="columnheader" className="py-2">Zustand</th>
          <th scope="col" role="columnheader" className="py-2">Aktionen</th>
        </tr>
      </thead>
      <tbody>
        {zeilen.map((zeile) => {
          const zustand = zeilenzustand(zeile, gegenbons)
          return (
            <tr role="row" key={zeile.id} className="border-b border-rand">
              <td role="cell" data-label="Nummer" className="py-2">
                {zeile.nummer}/{zeile.jahr}
              </td>
              <td role="cell" data-label="Zeit" className="py-2">
                {/* formatiereZeitpunkt und nichts sonst: Die Liste laeuft ueber
                    Mitternacht und die Suche ueber Jahresgrenzen; ein
                    toLocaleString() verliesse still die Zeitzonenregel. */}
                {formatiereZeitpunkt(zeile.kassiertAm)}
              </td>
              <td role="cell" data-label="Summe" className="py-2">
                <Betrag cent={zeile.summeCent} />
              </td>
              <td role="cell" data-label="Artikel" className="py-2">
                {/* EIN Text, keine Liste von Elementen: Unter 48 rem wird die
                    Zelle eine Flexzeile mit space-between. */}
                {artikelZelle(zeile.positionen)}
              </td>
              <td role="cell" data-label="Zustand" className="py-2">
                {zustand.art === 'gegenbon' && MERKMAL_GEGENBON}
                {zustand.art === 'storniert' &&
                  merkmalStorniert(zustand.gegenbon.nummer, zustand.gegenbon.bargeldZurueck)}
              </td>
              <td role="cell" data-label="Aktionen" className="py-2">
                {/* PLURAL. src/index.css:208 und :215 binden Rechtsbuendigkeit
                    und das Unterdruecken der Beschriftung an genau diesen Wert. */}
                {darfStornieren && zustand.art === 'offen' && (
                  <Knopf
                    // Der Name traegt die Bonnummer, sonst heissen fuenfzig
                    // Knoepfe gleich (Ruling R184).
                    aria-label={`Bon ${zeile.nummer} stornieren`}
                    // BESCHAEFTIGT, NICHT GESPERRT (R46/R84/R87). Der Fokus
                    // muss bleiben, wo er ist.
                    aria-busy={gesperrt || undefined}
                    onClick={() => {
                      if (gesperrt) return
                      beiStorno(zeile)
                    }}
                  >
                    {STORNIEREN}
                  </Knopf>
                )}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
```

- [ ] **Schritt 4: Grün laufen lassen.** `npx vitest run src/bons/Bonliste.dom.test.tsx` →
  **18 grün.**

- [ ] **Schritt 5: Mutationen messen.** Erst einchecken, dann mutieren (R163).

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | `data-label="Aktionen"` → `"Aktion"` | UI-Fall 10 |
| b | `suche === null` → `suche !== null` | UI-Fälle 1 und 2 |
| c | `keinTrefferSatz(suche)` → `KEIN_TREFFER_TITEL` | UI-Fall 2 |
| d | `zustand.art === 'offen'` → `!== 'gegenbon'` | UI-Fall 6 |
| e | `aria-busy={gesperrt || undefined}` → `disabled={gesperrt}` | UI-Fall 14 |
| f | `if (gesperrt) return` entfernen | UI-Fall 14a |
| g | `formatiereZeitpunkt(zeile.kassiertAm)` → `zeile.kassiertAm` | UI-Fall 12 |
| h | `<Betrag cent={…} />` → `{zeile.summeCent}` | UI-Fall 8 |
| i | `artikelZelle(…)` → die Positionen als `<span>` je Stück | UI-Fall 9 |
| j | `darfStornieren &&` entfernen | UI-Fall 15 |
| k | `merkmalStorniert(…, zustand.gegenbon.bargeldZurueck)` → `true` fest | UI-Fall 5 |
| l | `beiStorno(zeile)` → `beiStorno(zeilen[0] as Bonzeile)` | UI-Fall 16 |
| m | `{STORNIEREN}` als Kindtext → `'Storno'` | UI-Fall 16a |

Dreizehn Mutationen, dreizehn rote Läufe. Zwei davon gehören zu den nachgetragenen Fällen,
und auf zweierlei Weise: (m) ist mit UI-Fall 16a **neu** dazugekommen — je `it`-Block
genauso viele Mutationen wie Zusicherungen (R166), ein nachgetragener Fall ohne eigene
Mutation wäre eine Zusicherung, von der niemand weiss, ob sie greift. (f) dagegen stand
schon da und hat mit UI-Fall 14a erst **den Fall bekommen, den sie rot machen kann**; bis
dahin zeigte sie auf UI-Fall 14, an dem sie nichts ändert (R213).

- [ ] **Schritt 6: Commits.**

```bash
git add src/bons/Bonliste.dom.test.tsx
git commit -m "test(bons): pin the three row states and the mobile cell labels"

git add src/bons/Bonliste.tsx
git commit -m "feat(bons): render the bon list as a card-collapsing table"
```

**Abnahme:**

- `npx vitest run src/bons/Bonliste.dom.test.tsx` → **18 grün** (vorher 18 rot).
- Dreizehn Mutationen mit roter Zahl.
- `grep -c "data-label=\"Aktionen\"" src/bons/Bonliste.tsx` → **1**;
  `grep -c "data-label=\"Aktion\"" …` → **0**.
- `grep -c 'disabled' src/bons/Bonliste.tsx` → **0**.
- `grep -c '40rem' src/bons/Bonliste.tsx` → **0**.
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---

## Aufgabe 6: `Stornodialog`

**Befund** (Entwurf „Der Dialog", „Die fünf Wege"): Der Dialog gibt es nicht. Die
Schnittstelle steht in `src/components/Dialog.tsx:53-71`; `schliessbar` lehnt Escape ab,
solange es `false` ist (R30), und `Dialog` gibt den Fokus selbst zurück (R14).

**RULING R185:** Der Ja-Knopf wird aus `JA_VORNE`, `<Betrag>` und `JA_HINTEN`
zusammengesetzt und **nicht** als fertiger Satz aus `saetze.ts` geholt. Sein zugänglicher
Name ist damit der **zusammengesetzte**, und im Test wird er über eine **Regex mit `\s`**
gesucht, nie über ein Literal:

```tsx
screen.getByRole('button', { name: /^Ja,\s6,50\s€\szurückgegeben$/ })
```

*Kostet, wenn falsch:* Ein Satz mit Betrag in `saetze.ts` verlangt eine Formatierung
ausserhalb von `money.ts` und bricht die Geldregel aus CLAUDE.md. **Und ein Literal findet
den Knopf nicht:** `Intl` setzt vor das Eurozeichen ein geschütztes Leerzeichen, die
Namensberechnung fasst nur mehrfache gewöhnliche Leerzeichen zusammen und lässt es stehen.
`src/lib/money.ts:26-33` warnt davor ausdrücklich („Immer mit `\s` vergleichen"), und
`src/kasse/Bezahlen.dom.test.tsx:101-109` ist die Hauskonvention dazu.

**Files:**
- Create: `src/bons/Stornodialog.tsx`
- Create: `src/bons/Stornodialog.dom.test.tsx`

**Interfaces:**

*Consumes:* `Stornovorgang`, `Stornoversuch` (Aufgabe 1); `Dialog`, `Knopf`, `Hinweis`,
`Betrag`; `artikelZelle` (Aufgabe 1); die Sätze aus `src/bons/saetze`.

*Produces:*

```tsx
export function Stornodialog({
  vorgang,
  versuch,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  vorgang: Stornovorgang | null
  versuch: Stornoversuch
  beiBestaetigen: (bargeldZurueck: boolean) => void
  beiErneutSenden: () => void
  beiSchliessen: () => void
}): ReactElement | null
```

### Schritte

- [ ] **Schritt 1: Die scheiternden Fälle schreiben** — `src/bons/Stornodialog.dom.test.tsx`,
  **fünfzehn Fälle** (UI-Fall 17 bis 30 plus den nachgetragenen UI-Fall 26a, durchlaufend):

| # | Fall |
| --- | --- |
| 17 | `vorgang: null` rendert nichts |
| 18 | Der Titel lautet „Bon stornieren?" |
| 19 | Nummer, Positionen und Summe des Bons stehen darin |
| 20 | Die Frage „Ist das Geld zurückgegeben worden?" steht darin |
| 21 | Der Ja-Knopf trägt den Namen `/^Ja,\s6,50\s€\szurückgegeben$/` (Regex, **nie** Literal — R185) |
| 22 | Der Nein-Knopf heisst „Nein, es lag nie Geld dafür im Kasten" |
| 23 | **Kein** Knopf ist vorausgewählt: es gibt weder `aria-pressed` noch `checked` noch einen dritten Bestätigen-Knopf |
| 24 | Ja ruft `beiBestaetigen(true)` |
| 25 | Nein ruft `beiBestaetigen(false)` |
| 26 | In `laeuft` tragen beide Knöpfe `aria-busy` und **kein** `disabled` |
| 26a | … und ein Tipp auf „Ja, …" in `laeuft` ruft `beiBestaetigen` **nicht** ein zweites Mal |
| 27 | In `laeuft` ist der Dialog **nicht** schliessbar |
| 28 | In `ohneAntwort` steht der Kasten „Keine Antwort vom Server" samt Satz **im Dialog** |
| 29 | … und der Knopf „Storno erneut senden" ruft `beiErneutSenden` |
| 30 | In `abgelehnt` steht der Kasten „Storno abgelehnt" mit dem **Serversatz unverändert** |

UI-Fall 23 ist der Kern der Entscheidung „keine Vorauswahl" und muss das Fehlen prüfen — ein
Fall, der nur die Anwesenheit beider Knöpfe belegt, liesse eine Vorauswahl durch.

**UI-Fall 26a ist R213 im Dialog.** `Stornodialog` trägt `if (laeuft) return` an **vier**
Knöpfen, und keiner der Fälle 17 bis 30 tippt einen davon in `laeuft` an: UI-Fall 26 liest
`aria-busy` und das Fehlen von `disabled`, und beide bleiben stehen, wenn die Wachen fallen.
Der Dialog ist gesteuert — `versuch` kommt als Prop herein, und `laeuft` **ist** der Zustand
nach dem ersten Tipp. Der Fall rendert deshalb gleich darin und tippt einmal; zwei Klicks
braucht er nicht:

```tsx
const { beiBestaetigen } = baue({ versuch: { status: 'laeuft', bargeldZurueck: true } })
fireEvent.click(screen.getByRole('button', { name: /^Ja,\s6,50\s€\szurückgegeben$/ }))
expect(beiBestaetigen).not.toHaveBeenCalled()
```

`laeuft` und nicht `ohneAntwort`: Ja und Nein stehen nur im zweiten Zweig, `ohneAntwort`
ersetzt beide durch „Storno erneut senden". Der Knopfname bleibt die Regex aus R185, auch
hier — sie hängt am **Vorgabe-Bon** des Aufbauhelfers, der wie in den Fällen 21, 24 und 25
`summeCent: 650` trägt; ein anderer Betrag im Aufbau hiesse ein anderer Knopfname, und der
Fall fiele aus dem falschen Grund. Gemessen wird **eine** Wache — die am Ja-Knopf; die drei übrigen bleiben ungemessen,
und Mutation (i) sagt das ausdrücklich, damit kein Lauf aus dem falschen Grund rot wird
(R160).

- [ ] **Schritt 2: Rot laufen lassen.** Erwartet: **15 rot** — bei einer **neuen** Datei stattdessen ein Sammlungsfehler mit `Failed to resolve import`
  und „no tests" (R200); dann trägt die Zahl aus Schritt 4 den Beleg. In den
  Bericht gehört, was tatsächlich dastand.

- [ ] **Schritt 3: `src/bons/Stornodialog.tsx` schreiben.**

```tsx
import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import {
  ABGELEHNT_TITEL,
  BARGELD_FRAGE,
  DIALOG_TITEL,
  ERNEUT_SENDEN,
  JA_HINTEN,
  JA_VORNE,
  NEIN,
  OHNE_ANTWORT_SATZ,
  OHNE_ANTWORT_TITEL,
  ZURUECK,
} from './saetze'
import type { Stornoversuch, Stornovorgang } from './typen'
import { artikelZelle } from './zeilenzustand'

/**
 * Die Rueckfrage vor dem Storno (Etappe 6, F-14).
 *
 * KEINE VORAUSWAHL, und der Tipp auf einen der beiden Knoepfe IST die
 * Bestaetigung. Beide Vorgabewerte waeren gefaehrlich: "Rueckgabe" auf eine
 * Fehlbuchung erzeugt einen Schein-Fehlbetrag, "Fehlbuchung" auf eine
 * Rueckgabe einen Schein-Ueberschuss — und beides faellt erst beim Zaehlen
 * auf, wenn niemand mehr weiss, welcher Bon es war.
 *
 * `schliessbar={!laeuft}`: Escape wird abgelehnt, solange der Storno laeuft
 * (Ruling R30), damit sein Ergebnis in DIESEM Dialog ankommt. Das Veto ist
 * keine Garantie — der Close-Watcher kann trotzdem schliessen; was dann
 * geschieht, entscheidet die Seite (Aufgabe 9).
 */
export function Stornodialog({
  vorgang,
  versuch,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  vorgang: Stornovorgang | null
  versuch: Stornoversuch
  beiBestaetigen: (bargeldZurueck: boolean) => void
  beiErneutSenden: () => void
  beiSchliessen: () => void
}): ReactElement | null {
  if (vorgang === null) return null

  const laeuft = versuch.status === 'laeuft'
  const bon = vorgang.bon

  return (
    <Dialog offen titel={DIALOG_TITEL} schliessbar={!laeuft} onSchliessen={beiSchliessen}>
      <div className="flex flex-col gap-4">
        <p className="text-text-schwach">
          Bon {bon.nummer}/{bon.jahr}
        </p>
        <p>{artikelZelle(bon.positionen)}</p>
        <p className="font-semibold">
          Summe <Betrag cent={bon.summeCent} />
        </p>

        {versuch.status === 'ohneAntwort' && (
          <Hinweis art="fehler" dringend={false} titel={OHNE_ANTWORT_TITEL}>
            <p>{OHNE_ANTWORT_SATZ}</p>
          </Hinweis>
        )}

        {versuch.status === 'abgelehnt' && (
          <Hinweis art="fehler" dringend={false} titel={ABGELEHNT_TITEL}>
            {/* Der Serversatz UNVERAENDERT (Ruling R25). */}
            <p>{versuch.satz}</p>
          </Hinweis>
        )}

        {versuch.status === 'ohneAntwort' ? (
          <Knopf
            betonung="haupt"
            aria-busy={laeuft || undefined}
            onClick={() => {
              if (laeuft) return
              beiErneutSenden()
            }}
          >
            {ERNEUT_SENDEN}
          </Knopf>
        ) : (
          <>
            <p>{BARGELD_FRAGE}</p>
            <div className="flex flex-wrap gap-3">
              <Knopf
                betonung="haupt"
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  beiBestaetigen(true)
                }}
              >
                {/* Zwei Textstuecke und <Betrag> dazwischen — ein Satz mit
                    Geldbetrag gehoert nicht in saetze.ts (Ruling R185). */}
                {JA_VORNE}
                <Betrag cent={bon.summeCent} />
                {JA_HINTEN}
              </Knopf>
              <Knopf
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  beiBestaetigen(false)
                }}
              >
                {NEIN}
              </Knopf>
            </div>
          </>
        )}

        <Knopf
          aria-busy={laeuft || undefined}
          onClick={() => {
            if (laeuft) return
            beiSchliessen()
          }}
        >
          {ZURUECK}
        </Knopf>
      </div>
    </Dialog>
  )
}
```

`Knopf` kennt genau zwei Betonungen — `'haupt'` und `'zweit'`, Vorgabe `'zweit'`
(`src/components/Knopf.tsx:11,17`). „Zurück" bekommt deshalb **keine** `betonung`, nicht
etwa eine dritte.

- [ ] **Schritt 4: Grün laufen lassen.** Erwartet: **15 grün.**

- [ ] **Schritt 5: Mutationen messen.**

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | einen dritten Knopf „Stornieren" ergänzen, der `beiBestaetigen(true)` ruft | UI-Fall 23 |
| b | `beiBestaetigen(true)` → `(false)` am Ja-Knopf | UI-Fall 24 |
| c | `schliessbar={!laeuft}` → `schliessbar` | UI-Fall 27 |
| d | `aria-busy={laeuft || undefined}` → `disabled={laeuft}` | UI-Fall 26 |
| e | `{JA_VORNE}<Betrag …/>{JA_HINTEN}` → `'Ja'` | UI-Fall 21 |
| f | `versuch.satz` → `ABGELEHNT_TITEL` | UI-Fall 30 |
| g | den `ohneAntwort`-Kasten entfernen | UI-Fall 28 |
| h | `if (vorgang === null) return null` entfernen | UI-Fall 17 |
| i | `if (laeuft) return` **am Ja-Knopf** entfernen (die drei anderen Wachen bleiben stehen) | UI-Fall 26a |

Neun Mutationen, neun rote Läufe. Die neunte stand bis zu dieser Runde in Aufgabe 8 und
zeigte dort auf `oeffne` — den zweiten Tipp auf „Ja" fängt aber dieser Dialog ab, nicht die
Seite. Sie ist auf den **einen** Knopf beschränkt, den UI-Fall 26a antippt: Fielen alle vier
Wachen zugleich, würde der Fall zwar rot, aber nicht mehr an der Stelle, die er zusichert.

- [ ] **Schritt 6: Commits.**

```bash
git add src/bons/Stornodialog.dom.test.tsx
git commit -m "test(bons): pin the two equal buttons and the absent preselection"

git add src/bons/Stornodialog.tsx
git commit -m "feat(bons): ask about the cash with two equal buttons and no default"
```

**Abnahme:**

- `npx vitest run src/bons/Stornodialog.dom.test.tsx` → **15 grün** (vorher 15 rot).
- Neun Mutationen mit roter Zahl.
- `grep -c 'disabled' src/bons/Stornodialog.tsx` → **0**.
- `grep -c '^export const JA_HINTEN' src/bons/saetze.ts` → **1** und
  `grep -c 'Ja, .*zurückgegeben' src/bons/saetze.ts` → **0**. Das belegt die eigentliche
  Aussage: Das Textstück steht genau einmal, und den **zusammengesetzten** Satz gibt es
  nirgends als Literal. Nicht `grep -c 'zurückgegeben'` → 1: Das Wort steht auf **drei**
  Zeilen der Datei (`BARGELD_FRAGE`, `JA_HINTEN`, der Wahr-Zweig von `merkmalStorniert`),
  und `grep -c` zählt Zeilen.
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---
## Aufgabe 7: Die Seite — Laden, Liste, Suche, Nachladen

**Befund** (Entwurf „Aufbau der Seite", „Nachladen"): `src/pages/verwaltung/Bons.tsx` ist
seit Aufgabe 4 ein Gerüst mit einer Überschrift. `useAsync` führt genau ein `daten` und
ersetzt es bei jedem Durchlauf (`src/lib/useAsync.ts:15-19, :138-143`); ein Anhängen kennt
es nicht.

**RULING R186:** `useAsync` bekommt die Abhängigkeitsliste `[client]` und lädt den
**aktuellen Leseweg** aus einem eigenen Zustand `leseweg`; umgeschaltet wird über
`neuLaden()`, nicht über eine Abhängigkeit. *Kostet, wenn falsch:* Nicht die Liste — die
bliebe in beiden Fassungen stehen, denn `useAsync` behält seine Daten laut eigenem
Kopfkommentar **auch bei einem Wechsel der Abhängigkeiten** und nicht nur beim Nachladen
(`src/lib/useAsync.ts:29-40`). Es kostet zweierlei anderes. Erstens stellt derselbe
Kopfkommentar dem **ersten Aufrufer mit einer echten Abhängigkeit** ausdrücklich die Frage,
ob das dortige Verhalten für ihn richtig ist — „Ob das dann richtig ist, ist zu entscheiden
und nicht stillschweigend von hier zu erben" (`:36-40`); diese Seite ist dieser Aufrufer,
und ihre Antwort ist: Den Leseweg schaltet die Seite, nicht die Abhängigkeitsliste.
Zweitens wäre derselbe Klick **zweimal** angemeldet — einmal über die Abhängigkeit, einmal
über das `zustand.neuLaden()` in `wechsle`. Dass daraus heute ein Durchlauf wird, verdankt
sich allein dem Stapeln beider Setter in einem Commit; lägen sie je einmal auseinander,
gingen zwei Anfragen hinaus, und die spätere Antwort wäre nicht die spätere Frage.

**RULING R187:** Die angehängten Seiten stehen in eigenem Zustand neben `useAsync` und
fallen bei jedem seiner Durchläufe weg. Das `aria-busy` des Knopfes „Weitere laden" hängt an
**diesem** Zustand, nicht an `laedtNach`. *Kostet, wenn falsch:* `laedtNach` gehört dem
ersten Leseweg; hinge der Knopf daran, meldete er sich beim Suchen beschäftigt und beim
Anhängen gar nicht.

**Files:**
- Modify: `src/pages/verwaltung/Bons.tsx` (das Gerüst wird ersetzt)
- Create: `src/pages/verwaltung/Bons.dom.test.tsx`

**Interfaces:**

*Consumes:*

- aus Aufgabe 1 (`src/bons/typen.ts`, per `import type`): `Bonseite`, **`Seitenmeldung`** —
  und **weder `Bonzeile` noch `Gegenbonhinweis`**: Der Code dieser Aufgabe leitet beide her
  (`seiten.flatMap(…)`, `new Map(…)`) und annotiert keinen von beiden. Auch ein Typimport,
  den niemand liest, ist unter `noUnusedLocals` ein TS6133 (`tsconfig.app.json:29`), und
  dieselbe Aufgabe verlangt `npm run typecheck` **ohne Ausgabe**. `Bonzeile` kommt in
  Aufgabe 8 dazu, wo `oeffne(bon: Bonzeile)` ihn annotiert.
- aus Aufgabe 1 (`src/bons/saetze.ts`): `LADEN_SATZ`, `LADEFEHLER_TITEL`, `NEU_LADEN`,
  `SUCHFELD_BESCHRIFTUNG`, **`SUCHFELD_PRUEFSATZ`**, `SUCHEN`, `ALLE_ZEIGEN`,
  `WEITERE_LADEN`, `NACHLADEFEHLER_TITEL`, `UEBERHOLT_TITEL`, `ABGEBROCHEN_TITEL` (die
  letzten beiden für `SEITENMELDUNG_TITEL`, das alle drei Arten abdeckt)
- aus Aufgabe 3: `ladeBonseite`, `sucheBonNachNummer` — **nicht `BONS_JE_SEITE`**. Der
  vorgeschriebene Code der Seite benutzt die Konstante nirgends: `ladeBonseite(client, seite)`
  nimmt eine Seitennummer, und `weitereMoeglich` kommt fertig aus der Datenschicht. Sie
  stünde nur da, um `typecheck` zu brechen; derselbe Fehler wie oben, mit demselben Grund.
- aus Aufgabe 5: `Bonliste` — die Seite **hängt sie in dieser Aufgabe ein** (Schritt 3), mit
  zwei Platzhaltern, die Aufgabe 8 ersetzt. Ein Baustein, den keine Aufgabe verdrahtet, ist
  gebaut und tot.
- aus dem Bestand: `Ganzzahlfeld`, `Knopf`, `Hinweis`, `Warten`; `useAsync`; `useSession`;
  `hatMindestensRolle` (`src/auth/rollen.ts:51`); `leseGanzzahl` (`src/lib/ganzzahl.ts:62`);
  **`zuAppError`** (`src/lib/errors.ts:127`) — der Nachladeweg läuft ausserhalb von
  `useAsync` und übersetzt seinen Fehler selbst
- aus `react`: `useState`, `useRef`; per `import type` `ReactElement` (Rückgabetyp) und
  **`ReactNode`** (die Annotation von `statusInhalt` und `alertInhalt`); aus
  `src/lib/supabase.ts` per `import type`: `Kassenclient`. Ohne diese fünf scheitern genau
  die Zeilen wieder mit „Cannot find name", die R197 abfangen soll — `ReactNode` steht
  wörtlich in zwei vorgeschriebenen Annotationen.

*Produces* — Aufgabe 8 und 9 bauen darauf auf und deklarieren **nichts** davon noch einmal:

```tsx
type Leseweg = { art: 'liste' } | { art: 'suche'; nummer: number }

const [leseweg, setLeseweg] = useState<Leseweg>({ art: 'liste' })
const [angehaengt, setAngehaengt] = useState<Bonseite[]>([])
const [haengtAn, setHaengtAn] = useState(false)
const [seitenmeldung, setSeitenmeldung] = useState<Seitenmeldung | null>(null)
const [suchtext, setSuchtext] = useState('')
const [suchfehler, setSuchfehler] = useState<string | null>(null)
const meldungRef = useRef<HTMLDivElement>(null)

const zustand = useAsync(…)          // die Liste
const darfStornieren: boolean        // aus useSession + hatMindestensRolle
const suche: number | null           // der Wert fuer <Bonliste suche={…} />
function wechsle(neu: Leseweg): void // Leseweg umschalten und neu laden
function sucheStarten(): void        // der Knopf „Suchen"
function haengeAn(): void            // „Weitere laden"
const statusInhalt: ReactNode        // Inhalt der role="status"-Region
const alertInhalt: ReactNode         // Inhalt der role="alert"-Region
```

**Diese Aufgabe deklariert alles davon selbst**, auch `meldungRef` und `setSeitenmeldung`,
die erst Aufgabe 8 und 9 gebrauchen. Der Grund ist die eigene Abnahme: Sie verlangt
`npm run typecheck` ohne Ausgabe, und die geht mit einem Aufruf von `setSeitenmeldung` nicht
auf, wenn der Zustand erst zwei Aufgaben später entsteht (R197).

### Schritte

- [ ] **Schritt 1: Die scheiternden Fälle schreiben** — **siebzehn Fälle (UI-Fall 31 bis 46
  plus den nachgetragenen UI-Fall 46a):**

| # | Fall |
| --- | --- |
| 31 | Beim ersten Laden steht „Bons werden geladen …" |
| 32 | Danach steht die Liste mit den geladenen Zeilen |
| 33 | Die beiden Live-Regionen stehen **dauerhaft** im Baum, auch leer |
| 34 | Ein Ladefehler zeigt Titel und Serversatz plus „Liste neu laden" |
| 35 | „Liste neu laden" lädt denselben Leseweg erneut |
| 36 | Bei genau 50 Zeilen erscheint „Weitere laden" |
| 37 | Bei 49 Zeilen erscheint er **nicht** |
| 38 | „Weitere laden" **hängt** die zweite Seite an, ersetzt sie nicht |
| 39 | … und führt die Gegenbon-Karten beider Seiten zusammen |
| 40 | Während des Anhängens trägt der Knopf `aria-busy`, die Tabelle **nicht** |
| 41 | „Suchen" mit 47 ruft `sucheBonNachNummer(47)` |
| 42 | … und die alte Liste bleibt bis zur Ankunft stehen, unter `aria-busy` |
| 43 | „Suchen" mit leerem Feld stellt die Vollliste her |
| 44 | Bei aktiver Suche erscheint „Alle zeigen" und stellt die Vollliste her |
| 45 | Ein Wechsel des Lesewegs verwirft angehängte Seiten |
| 46 | Ein gescheitertes „Weitere laden" zeigt den Kasten `nachladefehler` — die Liste bleibt stehen |
| 46a | Eine **nicht-numerische** Eingabe im Suchfeld zeigt beim Verlassen `SUCHFELD_PRUEFSATZ` unter dem Feld — und ein Tipp auf „Suchen" mit derselben Eingabe zeigt **denselben** Satz und lässt den Leseweg stehen |

UI-Fall 40 ist die Zusicherung, die ein Detail nicht herausrechnet: Ein Fall, der nur
„irgendwo steht `aria-busy`" prüft, könnte R187 nicht von seinem Gegenteil unterscheiden.

**Drei Dinge, an denen diese Fälle sonst still vorbeilaufen:**

**RULING R215:** Die beiden Live-Regionen werden **nie über die Rolle allein** gesucht,
sondern über ihr `aria-label` (`'Bonmeldung'` / `'Bonfehler'`); ein Feldsatz wird über
seinen **Text** gefunden. *Kostet, wenn falsch:* Die Hausform für Feldsätze
(`await screen.findByRole('alert')`, `src/pages/verwaltung/Kategorien.dom.test.tsx:510`)
liefert auf dieser Seite **zwei** Treffer und wirft — die dauerhafte alert-Region steht
neben dem `role="alert"`, das `Ganzzahlfeld` für seinen Prüfsatz selbst setzt
(`src/components/Ganzzahlfeld.tsx:116-123`). Umgekehrt endet ein `findByRole` sofort an der
dauerhaft leeren Region, ohne auf die Meldung zu warten; die Warnung dazu steht schon in
`src/pages/Kasse.dom.test.tsx:467-469` („Ueber den TEXT warten, nie ueber die Rolle").

**Die Attrappe von `ladeBonseite` antwortet auf ihr zweites Argument.** Sie muss je
Seitennummer **unterscheidbare** Zeilen liefern (etwa Nummern 50–99 für Seite 0 und 100–149
für Seite 1). Sonst messen UI-Fall 38 und 39 nur, dass irgendetwas ankam, und Mutation (c)
bleibt grün, obwohl sie die zweite Seite durch die erste ersetzt.

**`fireEvent.change` liefert auf `Ganzzahlfeld` den getippten Text unverändert**, weil das
Feld seit Ruling R99 ein `type="text"` ist (`src/components/Ganzzahlfeld.tsx:3-13`). `'abc'`
kommt also als `'abc'` an — für UI-Fall 46a der sprechendere Wert. (Der Hauskommentar
`src/pages/verwaltung/Zaehlung.dom.test.tsx:47-56` empfiehlt `'2.5'`, weil der über beide
Feldarten hinweg dasselbe misst; das war die Vorsicht aus der Zeit der Zahlenfelder.)

**UI-Fall 46a ist nachgetragen, weil `SUCHFELD_PRUEFSATZ` sonst toter Code wäre.** Kein Fall
der Aufgaben 7 bis 9 löste den Satz aus: UI-Fall 43 legt für ein **leeres** Feld
ausdrücklich die Vollliste fest, und der Entwurf begründet die Konstante mit „einer Eingabe,
die keine Zahl ist". `Ganzzahlfeld` fängt das nicht ab — es ist bewusst ein `type="text"`
und gibt zurück, was getippt wurde; **was daraus wird, entscheidet `pruefe` der Seite**
(`src/components/Ganzzahlfeld.tsx:3-13, :74`). Der Satz erscheint beim Verlassen des Feldes
(`:113`, `onBlur={() => onFehler(pruefe(wert))}`) und steht danach in einem `role="alert"`
unter dem Feld (`:116-123`); beim nächsten Tippen fällt er wieder weg (`:109-112`). Der Fall
ist damit auslösbar:

```tsx
const feld = screen.getByLabelText('Bonnummer')
fireEvent.change(feld, { target: { value: 'abc' } })
fireEvent.blur(feld)
expect(screen.getByText('Bitte eine Bonnummer eingeben.')).toBeDefined()

// Der zweite Weg zum selben Satz: der Knopf. Er geht NICHT ueber `pruefe`,
// sondern ueber die eigene Wache in `sucheStarten` — ohne diese Haelfte
// stuende dort ein Zweig, den kein Fall erreicht.
fireEvent.click(screen.getByRole('button', { name: 'Suchen' }))
expect(screen.getByText('Bitte eine Bonnummer eingeben.')).toBeDefined()
expect(sucheBonNachNummer).not.toHaveBeenCalled()
expect(screen.queryByRole('button', { name: 'Alle zeigen' })).toBeNull()
```

**Die zweite Hälfte gehört in denselben Fall und nicht in einen eigenen:** Es ist dieselbe
Zusicherung über denselben Satz, nur über den anderen Auslöser. Die Fallzahl bleibt bei
siebzehn; gemessen wird sie von der elften Mutation (Schritt 5).

Beide Wortlaute stehen als **Literal** im Test und nicht als importierte Konstante — das ist
die Hauskonvention (`src/kasse/Bonbereich.dom.test.tsx:103`) und die Bedingung dafür, dass
Aufgabe 12 Schritt 3 aufgeht.

Dazu gehört die `pruefe`-Vorschrift in Schritt 3 — ein leeres Feld bleibt zulässig, sonst
fiele UI-Fall 43 um:

```tsx
pruefe={(t) => (t.trim() === '' || leseGanzzahl(t) !== null ? null : SUCHFELD_PRUEFSATZ)}
```

- [ ] **Schritt 2: Rot laufen lassen.** Erwartet: **17 rot** — bei einer **neuen** Datei stattdessen ein Sammlungsfehler mit `Failed to resolve import`
  und „no tests" (R200); dann trägt die Zahl aus Schritt 4 den Beleg. In den
  Bericht gehört, was tatsächlich dastand.

- [ ] **Schritt 3: Die Seite schreiben.** Der tragende Teil, wörtlich:

```tsx
type Leseweg = { art: 'liste' } | { art: 'suche'; nummer: number }

export function Bons({ client }: { client: Kassenclient }): ReactElement {
  const { profil } = useSession()
  // Auf DIESER Seite immer wahr — die Route liegt hinter RequireRolle. Der
  // Wert wird trotzdem hergeleitet und nicht fest auf true gesetzt: Die
  // Rollenwache ist Bequemlichkeit, die Grenze zieht der Guard der Datenbank,
  // und eine Komponente, die `true` fest verdrahtet bekommt, behauptet eine
  // Berechtigung, statt sie zu lesen.
  const darfStornieren = hatMindestensRolle(profil?.rolle, 'verwalter')

  const [leseweg, setLeseweg] = useState<Leseweg>({ art: 'liste' })
  // Angehaengte Seiten stehen NEBEN useAsync (Ruling R187): useAsync fuehrt
  // genau ein `daten` und ersetzt es bei jedem Durchlauf.
  const [angehaengt, setAngehaengt] = useState<Bonseite[]>([])
  const [haengtAn, setHaengtAn] = useState(false)

  // DIESE VIER DEKLARATIONEN STEHEN HIER UND NICHT IN AUFGABE 8 ODER 9, obwohl
  // erst die sie brauchen: Der Code dieser Aufgabe RUFT setSeitenmeldung
  // (haengeAn) und HAENGT meldungRef an die Statusregion, und die Abnahme
  // dieser Aufgabe verlangt `npm run typecheck` ohne Ausgabe. Ein Bezeichner,
  // der zwei Aufgaben spaeter entsteht, waere hier "Cannot find name".
  const [seitenmeldung, setSeitenmeldung] = useState<Seitenmeldung | null>(null)
  const [suchtext, setSuchtext] = useState('')
  const [suchfehler, setSuchfehler] = useState<string | null>(null)
  // Der Fokusanker der Statusregion. Aufgabe 8 zieht den Fokus darauf; die
  // Referenz gehoert aber zur REGION und nicht zu dem, was sie gerade traegt.
  const meldungRef = useRef<HTMLDivElement>(null)

  // Abhaengigkeitsliste [client], NICHT [client, leseweg] (Ruling R186): Beim
  // Umschalten soll die bisherige Liste unter aria-busy stehen bleiben, statt
  // in den Ladezustand zu fallen.
  const zustand = useAsync(
    () => (leseweg.art === 'liste' ? ladeBonseite(client, 0) : sucheBonNachNummer(client, leseweg.nummer)),
    [client],
  )

  // Jeder Durchlauf von useAsync verwirft die angehaengten Seiten — der
  // Zustand eines Bons kann sich auf jeder Seite geaendert haben, und eine
  // halb aktuelle Liste waere schlimmer als eine kurze.
  // `durchlaeufe` zaehlt BEENDETE Durchlaeufe, auch GESCHEITERTE
  // (src/lib/useAsync.ts:99-112). Die angehaengten Seiten fallen deshalb auch
  // nach einem fehlgeschlagenen Nachladen weg — richtig so: Sie gehoeren zu
  // einem Stand, den niemand mehr bestaetigen kann.
  const durchlaeufe = zustand.durchlaeufe
  const [gesehen, setGesehen] = useState(durchlaeufe)
  if (durchlaeufe !== gesehen) {
    // Anpassung beim Rendern statt Effekt: react(set-state-in-effect).
    setGesehen(durchlaeufe)
    setAngehaengt([])
    // HIER STEHT KEIN setSeitenmeldung(null) — siehe Ruling R216 unter
    // `wechsle`. Die Meldung faellt bei einer HANDLUNG, nicht bei einer
    // Ankunft.
  }

  const seiten = zustand.daten === null ? [] : [zustand.daten, ...angehaengt]
  const zeilen = seiten.flatMap((s) => s.zeilen)
  const gegenbons = new Map(seiten.flatMap((s) => [...s.gegenbons]))
  // .at(-1) und NICHT seiten[seiten.length - 1]: tsconfig.app.json:28 setzt
  // noUncheckedIndexedAccess, ein Indexzugriff ist damit `Bonseite | undefined`,
  // und der Uebersetzer engt das ueber `seiten.length > 0` nicht ein. Die
  // laengere Fassung scheitert mit TS2532 an der eigenen Abnahme.
  const weitereMoeglich = seiten.at(-1)?.weitereMoeglich ?? false

  function wechsle(neu: Leseweg) {
    setLeseweg(neu)
    setAngehaengt([])
    // Ruling R216: Ein neuer Leseweg IST die Antwort auf die Meldung. Die
    // Zeile steht hier, weil `wechsle` hier steht; gemessen wird sie erst von
    // UI-Fall 71 in Aufgabe 9 — in dieser Aufgabe ist `nachladefehler` die
    // einzige erreichbare Meldung, und ihr Fall (46) endet vor dem Wechsel.
    setSeitenmeldung(null)
    zustand.neuLaden()
  }

  function sucheStarten() {
    // Ein LEERES Feld ist keine Suche, sondern der Weg zurueck zur Vollliste
    // (UI-Fall 43). Ohne diesen Zweig ginge `leseGanzzahl('')` als null
    // hindurch und die Seite suchte nach nichts.
    if (suchtext.trim() === '') {
      setSuchfehler(null)
      wechsle({ art: 'liste' })
      return
    }
    const nummer = leseGanzzahl(suchtext)
    if (nummer === null) {
      // Derselbe Satz wie beim Verlassen des Feldes; der Leseweg bleibt, wo er
      // ist — eine unlesbare Eingabe darf die stehende Liste nicht wegnehmen.
      setSuchfehler(SUCHFELD_PRUEFSATZ)
      return
    }
    wechsle({ art: 'suche', nummer })
  }

  function haengeAn() {
    if (haengtAn || zustand.daten === null) return
    setHaengtAn(true)
    void ladeBonseite(client, seiten.length).then(
      (seite) => {
        setAngehaengt((bisher) => [...bisher, seite])
        setHaengtAn(false)
      },
      (fehler: unknown) => {
        setHaengtAn(false)
        setSeitenmeldung({ art: 'nachladefehler', satz: zuAppError(fehler).message })
      },
    )
  }
  …
}
```

> **Warum die Anpassung beim Rendern und kein Effekt:** Die Hausregel
> `react(set-state-in-effect)` hat in Etappe 5 mehrfach zugeschlagen. Der Vergleich
> `durchlaeufe !== gesehen` ist das Muster, das React für „Zustand aus Props ableiten"
> vorsieht.

**RULING R216:** Die `seitenmeldung` fällt bei einer **Handlung** des Verwalters — ein neuer
Vorgang (`oeffne`, Aufgabe 8) oder ein neuer Leseweg (`wechsle`) —, **nie bei einer
Ankunft**. *Kostet, wenn falsch:* Die naheliegende Stelle wäre die Anpassung beim
Durchlaufwechsel, und sie wäre falsch. Der SK018-Weg der Aufgabe 9 setzt die Meldung
`ueberholt` und ruft im selben Mikrotask `zustand.neuLaden()`; dessen Ankunft hebt
`durchlaeufe` an, die Anpassung löschte die Meldung — sie stünde **einen Anstrich lang** da.
Der Verwalter erführe nie, warum sein Dialog zuging, und UI-Fall 60 würde rot, sobald das
Nachladen vor der Zusicherung ankommt. Die Meldung, die um ein Nachladen bittet
(`ABGEBROCHEN_SATZ`), erledigt sich dagegen genau dann, wenn er es tut — und das tut er über
„Suchen" oder „Alle zeigen", also über `wechsle`.

Der Rest der Seite kommt aus **drei Dateien** an **fünf** benannten Stellen, und die
Aufteilung ist nachgeschlagen, nicht geschätzt:

| Stück | Vorbild |
| --- | --- |
| Überschrift, Fehlerkasten, Tabellen-Skelett | `src/pages/verwaltung/Kategorien.tsx:356-509` |
| Die Reihe „Überschrift links, Aktion rechts" | `src/pages/verwaltung/Kategorien.tsx:358-366` |
| Die **zwei dauerhaften benannten** Live-Regionen | `src/pages/Kasse.tsx:899-912` |
| **Reihe** aus Feld und Aktion | `src/kasse/Kacheln.tsx:184-196` |
| Das Suchfeld **selbst** — als `Ganzzahlfeld` mit allen sechs Pflicht-Props | `src/pages/verwaltung/Kategorien.tsx:552-559` |

**Die letzten beiden Zeilen sind getrennt, weil `Kacheln.tsx` an dieser Stelle ein rohes
`<input type="search">` zeigt** (`:184-196`) und kein `Ganzzahlfeld`. Wer sie wörtlich
übernimmt — wie der Plan es sonst verlangt —, bekommt ein Feld **ohne** `pruefe`, `fehler`
und `onFehler`, damit still keinen Prüfsatz, und UI-Fall 46a fällt um. Von dort kommt die
**Reihe**, das Feld kommt aus der Verwaltungsmaske.

`Kategorien.tsx` trägt kein Suchfeld und keine zwei benannten Live-Regionen, sondern genau
einen bedingten `role="status"`-Absatz (`:408-412`) und gar kein `role="alert"`. Wer dort
nach beidem sucht, findet nichts und baut es sich neu — deshalb stehen die anderen zwei
Zeilen daneben.

Die beiden Regionen, wörtlich:

```tsx
      <div role="status" aria-atomic="true" aria-label="Bonmeldung" tabIndex={-1}
           ref={meldungRef} className="mb-3 empty:mb-0">
        {statusInhalt}
      </div>
      <div role="alert" aria-atomic="true" aria-label="Bonfehler" className="mb-3 empty:mb-0">
        {alertInhalt}
      </div>
```

`tabIndex={-1}` und `meldungRef` stehen hier schon, obwohl sie erst Aufgabe 8 braucht —
der Fokusanker gehört zur Region und nicht zu dem, was sie gerade trägt.

Und die beiden Ausdrücke, die sie füllen — nach dem Muster von
`src/pages/Kasse.tsx:730-754`, wo `statusInhalt` und `alertInhalt` genauso **vor** dem
Baum berechnet werden. Zuerst die Zuordnungstabelle: Sie steht auf **Modulebene**, neben
`type Leseweg`, weil sie an keinem Zustand hängt.

```tsx
const SEITENMELDUNG_TITEL: Record<Seitenmeldung['art'], string> = {
  ueberholt: UEBERHOLT_TITEL,
  abgebrochen: ABGEBROCHEN_TITEL,
  nachladefehler: NACHLADEFEHLER_TITEL,
}
```

Die beiden Ausdrücke selbst stehen **im Rumpf** von `Bons`, vor dem `return`:

```tsx
  // Die Statusregion traegt, was gut ausging. In DIESER Aufgabe ist das noch
  // nichts; Aufgabe 8 haengt den Erfolgskasten hier ein. Der Ausdruck steht
  // trotzdem schon da, weil die Region dauerhaft im Baum steht (UI-Fall 33).
  const statusInhalt: ReactNode = null

  // Die Alertregion traegt, was schiefging: erst der Ladefehler des Lesewegs,
  // dann die Seitenmeldung. Die Kaesten DARIN tragen dringend={false} — sie
  // stehen innerhalb einer role="alert", und ein zweites role="alert" daneben
  // waere dieselbe Ansage zweimal (Global Constraint 8, R148 c).
  let alertInhalt: ReactNode = null
  if (zustand.phase === 'fehler') {
    alertInhalt = (
      <Hinweis art="fehler" dringend={false} titel={LADEFEHLER_TITEL}>
        <p>{zustand.fehler.message}</p>
        <Knopf onClick={() => { zustand.neuLaden() }}>{NEU_LADEN}</Knopf>
      </Hinweis>
    )
  } else if (seitenmeldung !== null) {
    alertInhalt = (
      <Hinweis art="fehler" dringend={false} titel={SEITENMELDUNG_TITEL[seitenmeldung.art]}>
        <p>{seitenmeldung.satz}</p>
      </Hinweis>
    )
  }
```

Die Zuordnung ist die kleinste, die die Falltabelle trägt: UI-Fall 34 verlangt den
Ladefehler mit Serversatz und „Liste neu laden", UI-Fall 46 den Kasten `nachladefehler`,
und die Aufgaben 8 und 9 setzen ihre Meldungen in dieselben zwei Regionen, ohne sie
umzubauen.

**Und dann die Verdrahtung — der Teil, ohne den zwei fertige Bausteine im Baum stehen und
niemand sie ruft.** Das `return` von `Bons`, wörtlich:

```tsx
  // Der Wert, den die Liste fuer ihre beiden Leerzustaende braucht: „Noch
  // keine Bons" bei null, „Kein Treffer" bei einer Nummer (Bonliste.tsx:48-61).
  const suche = leseweg.art === 'suche' ? leseweg.nummer : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Bons</h2>
      </div>

      <div className="flex items-end gap-2">
        {/* Die Beschriftung steht SICHTBAR — anders als im Suchfeld der Kasse.
            Dort traegt der Platzhalter „Artikel suchen" die Bedeutung; hier
            waere „Bonnummer" ohne Wort daneben ein Feld, in das man auch einen
            Namen tippen koennte. Das ist die Vorgabe der Verwaltungsmasken. */}
        <div className="min-w-0 flex-1">
          <Ganzzahlfeld
            beschriftung={SUCHFELD_BESCHRIFTUNG}
            wert={suchtext}
            fehler={suchfehler}
            onWert={setSuchtext}
            onFehler={setSuchfehler}
            pruefe={(t) => (t.trim() === '' || leseGanzzahl(t) !== null ? null : SUCHFELD_PRUEFSATZ)}
          />
        </div>
        <Knopf betonung="haupt" onClick={sucheStarten}>
          {SUCHEN}
        </Knopf>
        {leseweg.art === 'suche' && (
          <Knopf
            onClick={() => {
              setSuchtext('')
              setSuchfehler(null)
              wechsle({ art: 'liste' })
            }}
          >
            {ALLE_ZEIGEN}
          </Knopf>
        )}
      </div>

      <div role="status" aria-atomic="true" aria-label="Bonmeldung" tabIndex={-1}
           ref={meldungRef} className="mb-3 empty:mb-0">
        {statusInhalt}
      </div>
      <div role="alert" aria-atomic="true" aria-label="Bonfehler" className="mb-3 empty:mb-0">
        {alertInhalt}
      </div>

      {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

      {/* Zwei getrennte Wachen und kein Ternaer — die Hausform steht in
          Kategorien.tsx:401,427,444. Im Zweig 'fehler' erscheint die Liste
          GAR NICHT: Ihr Leerzustand sagt „Noch keine Bons", und das waere
          eine Behauptung ueber die Daten, wo nur das Laden gescheitert ist.
          Der Ladefehler steht derweil in der alert-Region. */}
      {zustand.phase === 'bereit' && (
        <Bonliste
          zeilen={zeilen}
          gegenbons={gegenbons}
          suche={suche}
          laedtNach={zustand.laedtNach}
          // VORLAEUFIG (Aufgabe 7), beide Zeilen. Aufgabe 8 setzt
          // `gesperrt={versuch.status === 'laeuft'}` (UI-Fall 51) und
          // `beiStorno={oeffne}` (UI-Fall 47) — den Zustand und die Funktion
          // dafuer gibt es hier noch nicht.
          gesperrt={false}
          darfStornieren={darfStornieren}
          beiStorno={() => {}}
        />
      )}

      {weitereMoeglich && (
        <Knopf
          // Ruling R187: an `haengtAn`, NICHT an `zustand.laedtNach`. Der
          // Knopf meldet SEINEN Vorgang, nicht den des ersten Lesewegs
          // (UI-Fall 40).
          aria-busy={haengtAn || undefined}
          onClick={haengeAn}
        >
          {WEITERE_LADEN}
        </Knopf>
      )}
    </div>
  )
```

Vier Dinge daran sind Entscheidungen und keine Formsache:

- **`beiStorno={() => {}}` und `gesperrt={false}` sind Platzhalter mit Nachfolger im
  Kommentar.** Ein Platzhalter ohne diesen Satz ist nach zwei Aufgaben nicht mehr von einer
  Absicht zu unterscheiden. Aufgabe 8 ersetzt genau diese zwei Zeilen und **ergänzt**
  `<Stornodialog … />` als letztes Kind desselben `div` — dort, wo `Kategorien.tsx:509`
  seinen `Dialog` hat. Und **ohne Parameter**, so wie er dasteht: Das sprechendere
  `beiStorno={(zeile) => {}}` bricht an `noUnusedParameters`
  (`tsconfig.app.json:30`) und damit an der Abnahme dieser Aufgabe.
- **Der Wartezustand hängt an `'laedt'`, die Liste an `'bereit'`.** Nur der **erste**
  Ladevorgang ist `'laedt'` (`useAsync.ts`, Absatz „Der ERSTE Ladevorgang"); jedes Nachladen
  bleibt `'bereit'` mit `laedtNach`, und genau darauf sitzen UI-Fall 42 und R85.
- **„Alle zeigen" räumt das Suchfeld mit ab.** Sonst stünde nach dem Zurückschalten eine
  Nummer im Feld, die nichts mehr sucht — und der nächste Tipp auf „Suchen" fände sie wieder.
- **„Weitere laden" steht ausserhalb der Liste**, nicht in ihr: `Bonliste` gibt bei leerer
  Liste einen `Hinweis` statt einer Tabelle zurück (`Bonliste.tsx:48-61`), und ein Knopf
  darin verschwände mit ihr.

- [ ] **Schritt 4: Grün laufen lassen.** Erwartet: **17 grün.**

- [ ] **Schritt 5: Mutationen messen.**

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | `zustand.neuLaden()` aus `wechsle` entfernen | UI-Fall 41 |
| b | `setAngehaengt((b) => [...b, seite])` → `setAngehaengt([seite])` | UI-Fall 38 |
| c | `ladeBonseite(client, seiten.length)` → `ladeBonseite(client, 0)` | UI-Fall 38 |
| d | `aria-busy` am Knopf an `zustand.laedtNach` hängen | UI-Fall 40 |
| e | die Anpassung `setAngehaengt([])` beim Durchlaufwechsel entfernen | UI-Fall 45 |
| f | `new Map(seiten.flatMap(…))` → `zustand.daten.gegenbons` | UI-Fall 39 |
| g | `const weitereMoeglich = seiten.at(-1)?.weitereMoeglich ?? false` → `= true` | UI-Fall 37 |
| h | leeres Suchfeld als Suche nach `NaN` behandeln | UI-Fall 43 |
| i | im Fehlerzweig von `haengeAn` nur `setHaengtAn(false)` lassen | UI-Fall 46 |
| j | `pruefe={() => null}` am Suchfeld | UI-Fall 46a (Weg über das Feld) |
| k | `setSuchfehler(SUCHFELD_PRUEFSATZ)` in `sucheStarten` → `setSuchfehler(null)` | UI-Fall 46a (Weg über den Knopf) |

Elf Mutationen, elf rote Läufe. Die letzten beiden gehören zu UI-Fall 46a (R166) und
treffen **zwei verschiedene Stellen**: (j) das `pruefe` des Feldes, (k) die eigene Wache in
`sucheStarten`. Der Knopf geht nicht über `pruefe` — ohne (k) stünde dort ein Zweig, den
keine Mutation erreicht.

**Drei davon sind ausgetauscht, weil sie in ihrer bisherigen Fassung nichts rot machten**
(R160) — und eine Mutation, die grün bleibt, sieht aus wie eine bestandene Prüfung:

- **(a)** war `[client]` → `[client, leseweg]`. Das ändert kein beobachtbares Verhalten:
  `wechsle` ruft ohnehin `neuLaden()`, beide Setter liegen im selben Stapel, der Effekt läuft
  in beiden Fassungen genau einmal — und die Liste bleibt in beiden stehen, weil `useAsync`
  seine Daten auch bei einem Abhängigkeitswechsel behält (`useAsync.ts:29-40`). Die neue
  Fassung trifft die Zusicherung, die R186 wirklich trägt: Ohne `neuLaden()` wird
  `sucheBonNachNummer` nie gerufen.
- **(c)** war `seiten.length` → `1`. Beim **ersten** „Weitere laden" ist `seiten.length`
  bereits `1` — die Mutation war an der einzigen Stelle, die UI-Fall 38 anfasst, die
  Identität. `0` holt stattdessen die erste Seite ein zweites Mal; das sieht der Fall, sofern
  die Attrappe je Seitennummer unterscheidbar antwortet (Schritt 1).
- **(g)** nahm die **erste** statt der letzten Seite. UI-Fall 36 und 37 laden **eine** Seite,
  und bei `seiten.length === 1` sind `at(-1)` und `at(0)` dasselbe Element. Die feste `true`
  unterscheidet dagegen schon bei einer Seite: UI-Fall 37 (49 Zeilen, **kein** Knopf) wird
  rot. Die Form mit `.at(-1)` bleibt im Code, sie steht wegen `noUncheckedIndexedAccess`
  (Nachtrag, Befund 7).

- [ ] **Schritt 6: Commits.**

```bash
git add src/pages/verwaltung/Bons.dom.test.tsx
git commit -m "test(bons): pin loading, paging, search and the two live regions"

git add src/pages/verwaltung/Bons.tsx
git commit -m "feat(bons): load, page and search the bon list"
```

**Abnahme:** **17 grün** (vorher 17 rot), elf Mutationen mit roter Zahl,
`grep -c 'aria-label="Bonmeldung"\|aria-label="Bonfehler"' src/pages/verwaltung/Bons.tsx` →
**2**, `npm run typecheck` ohne Ausgabe, Prüferzähler `0`.

---

## Aufgabe 8: Die Seite — der Storno bis Weg 1, samt Fokusanker

**Befund** (Entwurf „Die fünf Wege", Weg 1; „Zustand"): Die Seite lädt und blättert, kennt
aber keinen Storno. `Stornodialog` steht seit Aufgabe 6 bereit und wird noch nicht gerufen.

**Files:**
- Modify: `src/pages/verwaltung/Bons.tsx`
- Modify: `src/pages/verwaltung/Bons.dom.test.tsx`

**Interfaces:**

*Consumes:*

- aus Aufgabe 1 (`import type`): `Bonzeile`, `Stornovorgang`, `Stornoversuch`,
  `Stornoantwort`, `Seitenmeldung`
- aus Aufgabe 1 (`src/bons/saetze.ts`): `ERFOLG_TITEL`, `erfolgSatz`
- aus Aufgabe 3: `storniereBon`
- aus Aufgabe 6: `Stornodialog` — diese Aufgabe **hängt ihn ein** (Schritt 3) und ersetzt
  dabei die beiden Platzhalter an `<Bonliste />`
- aus Aufgabe 7 — **alles schon deklariert, nichts davon noch einmal anlegen**:
  `zustand` (samt `neuLaden`), `meldungRef`, `seitenmeldung`/`setSeitenmeldung`,
  `statusInhalt`, `alertInhalt`, `wechsle`, `darfStornieren`
- aus dem Bestand: `geraetezeitJetzt` (`src/lib/datetime.ts`), `zuAppError`
  (`src/lib/errors.ts:127`), `Hinweis`, `useRef`, **`useEffect`** (der Fokusanker ist ein
  Effekt, siehe R217), `crypto.randomUUID`

*Produces* — Aufgabe 9 baut darauf auf:

```tsx
export const ZEITGRENZE_MS = 15_000   // EXPORTIERT, siehe Ruling R218

const [vorgang, setVorgang] = useState<Stornovorgang | null>(null)
const [versuch, setVersuch] = useState<Stornoversuch>({ status: 'ruht' })
const versuchRef = useRef(versuch)
const vorgangRef = useRef(vorgang)

function oeffne(bon: Bonzeile): void
function schicke(bargeldZurueck: boolean, aktuellerVorgang: Stornovorgang): void
function verarbeiteAntwort(kennung: string, bon: Bonzeile, antwort: Stornoantwort): void
function beiBestaetigen(bargeldZurueck: boolean): void   // Prop des Stornodialogs
function beiErneutSenden(): void                         // Prop des Stornodialogs
function beiSchliessen(): void        // vorlaeufig; Aufgabe 9 ersetzt ihn durch `schliesse`
function verarbeiteFehler(kennung: string, bargeldZurueck: boolean, fehler: unknown): void
                                      // vorlaeufig; Aufgabe 9 baut die fuenf Wege aus
```

**Die drei Handler sind kein Beiwerk, sondern die Brücke.** `Stornodialog` verlangt
`beiBestaetigen: (bargeldZurueck: boolean) => void`
(`src/bons/Stornodialog.tsx:45-47`), `schicke` nimmt **zwei** Argumente — eine direkte
Zuweisung `beiBestaetigen={schicke}` ist ein Zuweisungsfehler, denn TypeScript erlaubt
**weniger** Parameter, nie mehr. Und `beiErneutSenden: () => void` bekommt gar keinen:
Woher `bargeldZurueck` beim zweiten Versuch kommt, entscheidet Schritt 3.

`statusInhalt` aus Aufgabe 7 steht dort noch auf `null` — **diese** Aufgabe hängt den
Erfolgskasten hinein (UI-Fall 52).

### Schritte

- [ ] **Schritt 1: Die scheiternden Fälle schreiben** — **zehn Fälle (UI-Fall 47 bis 56):**

| # | Fall |
| --- | --- |
| 47 | „Bon 47 stornieren" öffnet den Dialog mit **diesem** Bon |
| 48 | Beim Öffnen entsteht **eine** Kennung; ein zweites Öffnen derselben Zeile zieht eine **neue** |
| 49 | „Ja, …" ruft `storniereBon` mit dieser Kennung, `bargeldZurueck: true` und `geraetezeitJetzt()` |
| 50 | … und mit einem `AbortSignal`, das noch nicht abgebrochen ist; die Zeitgrenze belegt `expect(ZEITGRENZE_MS).toBe(15_000)` |
| 51 | Während des Laufs trägt die Liste `gesperrt` |
| 52 | Bei Erfolg schliesst der Dialog und die `status`-Region trägt „Bon storniert" samt beiden Nummern |
| 53 | … der aktuelle Leseweg wird wiederholt |
| 54 | … **der Fokus liegt danach auf der `status`-Region**, nicht auf `<body>` |
| 55 | `bereitsGebucht: true` nimmt denselben Ausgang wie Erfolg |
| 56 | Ein zweiter Tipp auf „Ja" während des Laufs schickt **keinen** zweiten Aufruf |

UI-Fall 54 ist der Fall, den die Gegenprüfung erst hervorgebracht hat: `Dialog` gibt den
Fokus an den auslösenden Knopf zurück, und den nimmt die eintreffende Nachladung aus dem
Baum.

**RULING R218:** Eine Zeitgrenze wird über die **exportierte Konstante** zugesichert, nie am
Signal. `Bons.tsx` schreibt `export const ZEITGRENZE_MS = 15_000`, der Test importiert
`import { Bons, ZEITGRENZE_MS } from './Bons'` und prüft am dritten Argument von
`storniereBon` nur `signal instanceof AbortSignal` und `signal.aborted === false`. *Kostet,
wenn falsch:* Ein `AbortSignal` trägt seine Zeitgrenze **nicht als lesbare Eigenschaft** —
UI-Fall 50 wäre ohne die Konstante gar nicht zusicherbar, und Mutation (d) nicht messbar.
Die Hausform steht wörtlich in `src/pages/Kasse.tsx:70` und
`src/pages/Kasse.dom.test.tsx:4,453-455`. `react/only-export-components` erlaubt den zweiten
Export ausdrücklich (`allowConstantExport`, `.oxlintrc.json`), Kasse.tsx tut dasselbe.

**Vier Dinge, an denen diese zehn Fälle sonst still vorbeilaufen:**

- **Der Spion auf `crypto.randomUUID` muss VOR dem Rendern stehen.** Die Hauswarnung steht in
  `src/pages/verwaltung/Zaehlung.dom.test.tsx:57-58`. Für UI-Fall 48 ist das die Bedingung,
  unter der die Zählung überhaupt stimmt — sonst zählt der Spion die Kennungen des ersten
  Renderns mit oder gar nicht.
- **`Dialog` gibt den Fokus auf `document.activeElement` beim Öffnen zurück**, nicht auf ein
  benanntes Element (`src/components/Dialog.tsx:104-106`, `:121-123`). Wer den Storno mit
  `fireEvent.click` auslöst, ohne den Knopf vorher zu fokussieren, hat als Rückgabeziel
  `<body>` — und misst dann mit UI-Fall 54 nicht das, was er zu messen glaubt. Den Knopf
  vorher fokussieren.
- **`useAsync` verwirft ein `neuLaden()` während eines laufenden Durchlaufs nicht, sondern
  merkt es vor** (`src/lib/useAsync.ts:60-70`, Ruling R127). Für UI-Fall 53 heisst das:
  `expect(ladeBonseite).toHaveBeenCalledTimes(2)` kann einen Stapel länger brauchen —
  `waitFor` benutzen, nicht synchron prüfen. Vorbild: `src/pages/Kasse.dom.test.tsx:475`.
- **`AbortSignal.timeout` und `crypto.randomUUID` gibt es unter der installierten jsdom
  28.1.0**, ebenso `focus()` auf ein `<div tabindex="-1">` (gemessen). `src/test/setupDom.ts`
  braucht keinen Polyfill.

- [ ] **Schritt 2: Rot laufen lassen.** Erwartet: **10 rot** — bei einer **neuen** Datei stattdessen ein Sammlungsfehler mit `Failed to resolve import`
  und „no tests" (R200); dann trägt die Zahl aus Schritt 4 den Beleg. In den
  Bericht gehört, was tatsächlich dastand.

- [ ] **Schritt 3: Den Storno verdrahten.**

```tsx
// EXPORTIERT (Ruling R218): Ein AbortSignal traegt seine Zeitgrenze nicht als
// lesbare Eigenschaft; zugesichert wird sie ueber die Konstante. Form und Grund
// wie src/pages/Kasse.tsx:70.
export const ZEITGRENZE_MS = 15_000

const [vorgang, setVorgang] = useState<Stornovorgang | null>(null)
const [versuch, setVersuch] = useState<Stornoversuch>({ status: 'ruht' })

// `meldungRef` steht bereits in Aufgabe 7 — hier NICHT ein zweites Mal.

// Referenzen fuer die Antworthandler, die in einem Mikrotask NACH dem Rendern
// laufen und sonst Versuch und Vorgang vom Klickzeitpunkt saehen. Dasselbe
// Muster und derselbe Grund wie in src/pages/Kasse.tsx:137-207.
const versuchRef = useRef(versuch)
const vorgangRef = useRef(vorgang)

/*
 * DIE ZUWEISUNG STEHT IM RENDERRUMPF und nicht in einem Effekt. In Etappe 5
 * ist das gemessen worden (Kasse.tsx:164-198): React plant passive Effekte
 * ueber den Scheduler ein, das `.then` eines schon aufgeloesten Promise laeuft
 * aber im naechsten MIKROTASK. Der Antworthandler saehe die Referenz dann noch
 * mit dem Stand vom Klickzeitpunkt, seine Wache verwuerfe die Antwort, und die
 * Buchung ginge still verloren — genau das, was Aufgabe 9 mit ihrer Wache
 * verhindern soll.
 */
/* oxlint-disable react/refs */
versuchRef.current = versuch
vorgangRef.current = vorgang
/* oxlint-enable react/refs */

function oeffne(bon: Bonzeile) {
  if (versuch.status === 'laeuft') return
  // DIE KENNUNG ENTSTEHT HIER, beim Oeffnen — nicht beim Bestaetigen. Sie
  // ueberlebt jeden Zustandswechsel des Versuchs und faellt mit dem Dialog.
  setVorgang({ bon, gegenbonId: crypto.randomUUID() })
  setVersuch({ status: 'ruht' })
  setSeitenmeldung(null)
}

function schicke(bargeldZurueck: boolean, aktuellerVorgang: Stornovorgang) {
  setVersuch({ status: 'laeuft', bargeldZurueck })
  // Jeder Versuch zieht ein FRISCHES Signal; ein abgelaufenes
  // wiederzuverwenden hiesse, jede Wiederholung sofort abzubrechen.
  const signal = AbortSignal.timeout(ZEITGRENZE_MS)
  const kennung = aktuellerVorgang.gegenbonId
  void storniereBon(
    client,
    {
      gegenbonId: kennung,
      bonId: aktuellerVorgang.bon.id,
      bargeldZurueck,
      storniertAm: geraetezeitJetzt(),
    },
    signal,
  ).then(
    (antwort) => {
      verarbeiteAntwort(kennung, aktuellerVorgang.bon, antwort)
    },
    (fehler: unknown) => {
      verarbeiteFehler(kennung, bargeldZurueck, fehler)
    },
  )
}
```

Und der Erfolgszweig samt Fokusanker:

```tsx
function verarbeiteAntwort(kennung: string, bon: Bonzeile, antwort: Stornoantwort) {
  // DIE WACHE (Ruling R148 f): Eine Antwort wirkt nur, wenn noch derselbe
  // Versuch laeuft UND die Kennung die des aktuellen Vorgangs ist. Verworfen
  // ist gefahrlos — ein tatsaechlich gebuchter Gegenbon meldet sich beim
  // naechsten Versuch als SK018.
  if (versuchRef.current.status !== 'laeuft') return
  if (vorgangRef.current?.gegenbonId !== kennung) return

  setVersuch({
    status: 'erfolg',
    originalNummer: bon.nummer,
    gegenbonNummer: antwort.nummer,
  })
  setVorgang(null)
  zustand.neuLaden()
  // HIER STEHT KEIN .focus() — siehe Ruling R217 und den Effekt darunter.
}
```

Und der Fokusanker, **als Effekt und nicht in diesem Handler**:

**RULING R217:** Der Fokus auf die Statusregion wird **im Effekt** gesetzt, nicht synchron im
Antworthandler. *Kostet, wenn falsch:* `verarbeiteAntwort` läuft in einem Mikrotask, also
**vor** dem Commit, den seine Setter auslösen. In diesem Commit hängt `Stornodialog` ab
(`vorgang === null` → er gibt `null` zurück), und die Aufräumfunktion von `Dialog` ruft
`fokusZurueckgeben()` → `ausloesendesElementRef.current?.focus()`
(`src/components/Dialog.tsx:164-178`). Diese Aufräumung ist ein `useEffect`-Cleanup und läuft
in der passiven Spülung **nach** dem synchronen `.focus()` des Handlers — der auslösende
Knopf „Bon 47 stornieren" gewinnt also, und den nimmt die eintreffende Nachladung aus dem
Baum, weil die Zeile jetzt storniert ist. Der Fokus fiele auf `<body>`: genau der Ausgang,
den UI-Fall 54 ausschliessen soll, und er fiele **auch mit dem Anker**. Als Effekt gewinnt
er, weil React in der passiven Phase **alle** Cleanups vor **allen** Create-Funktionen
ausführt. Das Haus hat denselben Fall in Etappe 5 gemessen und ausgeschrieben:
`src/pages/Kasse.tsx:292-303` — „Im Effekt und nicht synchron im Antworthandler".

```tsx
  // RULING R217: NACHDEM der Dialog seine Fokusrueckgabe erledigt hat.
  // Synchron im Antworthandler waere zu frueh — Dialog.tsx:177 ueberschriebe
  // ihn dann mit dem ausloesenden Knopf, und den nimmt die eintreffende
  // Nachladung aus dem Baum (vgl. Kasse.tsx:292-303).
  useEffect(() => {
    if (versuch.status === 'erfolg') meldungRef.current?.focus()
  }, [versuch])
```

Der Fokus **hält** danach: Kommt die Nachladung an und verschwindet der Storno-Knopf, steht
er längst auf der dauerhaften Region, und deren Neuzeichnung bewegt ihn nicht. Der Effekt
hängt an `versuch` und nicht an `versuch.status` — dasselbe Objekt bleibt über die Nachladung
hinweg dasselbe, er läuft also genau einmal.

Dazu der Erfolgskasten, der `statusInhalt` aus Aufgabe 7 endlich füllt — er ist es, den
UI-Fall 52 liest und auf den UI-Fall 54 den Fokus zieht:

```tsx
  const statusInhalt: ReactNode =
    versuch.status === 'erfolg' ? (
      <Hinweis art="info" dringend={false} titel={ERFOLG_TITEL}>
        <p>{erfolgSatz(versuch.originalNummer, versuch.gegenbonNummer)}</p>
      </Hinweis>
    ) : null
```

Und **zwei vorläufige Handler**, damit diese Aufgabe für sich übersetzt. Aufgabe 9 baut
beide aus; sie stehen hier, weil der Code dieser Aufgabe sie schon **ruft** — `schicke` den
einen im Fehlerzweig, `Stornodialog` den anderen als Pflicht-Prop:

```tsx
  // VORLAEUFIG (Aufgabe 8). Aufgabe 9 ersetzt ihn durch `schliesse`, das den
  // unterbrochenen Versuch als Seitenmeldung meldet — UI-Fall 68 und 69.
  function beiSchliessen() {
    setVorgang(null)
    setVersuch({ status: 'ruht' })
  }

  // VORLAEUFIG (Aufgabe 8). Aufgabe 9 baut die fuenf Wege hier aus. Auch die
  // Ruecklage schweigt nie: Ein Fehler landet als Ablehnung im Dialog, statt
  // den Versuch in `laeuft` stehen zu lassen.
  function verarbeiteFehler(kennung: string, bargeldZurueck: boolean, fehler: unknown) {
    void kennung
    void bargeldZurueck
    setVersuch({ status: 'abgelehnt', satz: zuAppError(fehler).message })
  }
```

**Und jetzt die Verdrahtung — die beiden Wrapper, die die Prop-Signaturen des Dialogs mit
den Funktionen der Seite verbinden.** Ohne sie übersetzt die Aufgabe nicht: `schicke` nimmt
zwei Argumente, `beiBestaetigen` gibt eines, und `beiErneutSenden` gibt keines.

```tsx
  function beiBestaetigen(bargeldZurueck: boolean) {
    // Die Null-Pruefung traegt der Wrapper: `vorgang` ist Stornovorgang|null,
    // `schicke` verlangt ihn nicht-null. Danach ist er verengt.
    if (vorgang === null || versuch.status === 'laeuft') return
    schicke(bargeldZurueck, vorgang)
  }

  // WOHER `bargeldZurueck` BEIM ZWEITEN VERSUCH KOMMT: aus dem Versuch selbst.
  // Nur `ohneAntwort` traegt ihn (src/bons/typen.ts:71), und genau aus diesem
  // Zustand heraus zeigt der Dialog den Knopf „Storno erneut senden"
  // (Stornodialog.tsx:78-88). Die frueh zurueckkehrende Wache verengt
  // `versuch` auf diese Variante — anders waere das Feld gar nicht lesbar.
  function beiErneutSenden() {
    if (vorgang === null || versuch.status !== 'ohneAntwort') return
    // DIESELBE KENNUNG: `vorgang.gegenbonId` steht seit `oeffne` fest und
    // wird hier NICHT neu gezogen. Daran haengt UI-Fall 58 und die
    // Doppelbuchungssperre der Datenbank.
    schicke(versuch.bargeldZurueck, vorgang)
  }
```

Die Wache `versuch.status === 'laeuft'` in `beiBestaetigen` bekommt **keinen** eigenen Fall:
Der Ja-Knopf des Dialogs fängt den zweiten Tipp schon selbst ab (`Stornodialog.tsx:96-99`),
und **dort** wird er gemessen — UI-Fall 26a mit Mutation (i) der Aufgabe 6. Sie steht hier
aus demselben Grund wie die Wache in `oeffne`: Verteidigung in der Tiefe.

**Das JSX.** Zwei Zeilen an `<Bonliste />` werden ersetzt, ein Baustein kommt dazu — als
**letztes Kind** des äusseren `div`, dort, wo `Kategorien.tsx:509` seinen `Dialog` hat:

```tsx
        <Bonliste
          zeilen={zeilen}
          gegenbons={gegenbons}
          suche={suche}
          laedtNach={zustand.laedtNach}
          gesperrt={versuch.status === 'laeuft'}   // war: false  (UI-Fall 51)
          darfStornieren={darfStornieren}
          beiStorno={oeffne}                       // war: () => {}  (UI-Fall 47)
        />

      …

      <Stornodialog
        vorgang={vorgang}
        versuch={versuch}
        beiBestaetigen={beiBestaetigen}
        beiErneutSenden={beiErneutSenden}
        beiSchliessen={beiSchliessen}
      />
```

`<Stornodialog>` steht **ohne** eigene Bedingung im Baum: Er gibt bei `vorgang === null`
selbst `null` zurück (`src/bons/Stornodialog.tsx:49`). Ein `{vorgang !== null && …}` davor
wäre dieselbe Prüfung ein zweites Mal, an einer Stelle, die von der ersten nichts weiss.

- [ ] **Schritt 4: Grün laufen lassen.** Erwartet: **10 grün.**

- [ ] **Schritt 5: Mutationen messen.**

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | den **Fokuseffekt** entfernen (`useEffect(… meldungRef.current?.focus() …)`) | UI-Fall 54 |
| b | `crypto.randomUUID()` in `schicke` statt in `oeffne` ziehen | UI-Fall 48 |
| d | `export const ZEITGRENZE_MS = 15_000` → `= 1` | UI-Fall 50 |
| e | `geraetezeitJetzt()` → `new Date().toISOString()` | UI-Fall 49 **und** die Hausregel-Grep der Abnahme |
| f | `setVorgang(null)` im Erfolgszweig entfernen | UI-Fall 52 |
| g | `zustand.neuLaden()` **im Erfolgszweig** entfernen (nicht das in `wechsle`) | UI-Fall 53 |
| h | die Kennungsprüfung in der Wache entfernen | (UI-Fall 63 der Aufgabe 9 — hier notieren, nicht messen) |

Sechs Mutationen messen, die siebte in Aufgabe 9.

Der Buchstabe **(c)** fehlt und wird **nicht** neu vergeben — (d) bis (h) behalten ihre, damit
Verweise von aussen weiter treffen. Dort stand „`if (versuch.status === 'laeuft') return` in
`oeffne` entfernen → UI-Fall 56", und sie sass am falschen Ort: UI-Fall 56 ist ein zweiter
Tipp auf **„Ja"**, und den fängt der `Stornodialog` ab, nicht `oeffne` — `oeffne` ruft der
Zeilenknopf, der während des Laufs hinter dem modalen Dialog liegt. Die Mutation steht jetzt
als (i) in Aufgabe 6 und zeigt auf UI-Fall 26a; UI-Fall 56 behält seine Zusicherung und wird
von dort gemessen. Die Wache in `oeffne` bleibt trotzdem stehen und bekommt **keinen** eigenen
Fall: Sie ist Verteidigung in der Tiefe, weil der Close-Watcher des `Dialog`
(`src/components/Dialog.tsx:134-160`) gegen das Veto schliessen kann und die Zeile danach
wieder erreichbar wäre.

- [ ] **Schritt 6: Commits.**

```bash
git add src/pages/verwaltung/Bons.dom.test.tsx src/pages/verwaltung/Bons.tsx
git commit -m "feat(bons): book the storno and keep the focus after the reload"
```

**Abnahme:** **10 grün** (vorher 10 rot), sechs Mutationen mit roter Zahl,
`grep -c 'toISOString' src/pages/verwaltung/Bons.tsx` → **0**,
`grep -c '15_000' src/pages/verwaltung/Bons.tsx` → **1**.

---

## Aufgabe 9: Die Seite — die Wege 2 bis 5, die Wache und die Seitenmeldung

**Befund** (Entwurf „Die fünf Wege" 2–5, „Übergänge"): Die Seite bucht und meldet den
Erfolg. Es fehlen: der Wiederholungsweg, die überholte Ablehnung, die geprüfte Ablehnung,
die Auffangzeile und der Kasten in der Seite.

**Files:** Modify `src/pages/verwaltung/Bons.tsx`, `src/pages/verwaltung/Bons.dom.test.tsx`

**Interfaces:**

*Consumes* — **alles steht bereits; diese Aufgabe legt keinen neuen Zustand an:**

- aus Aufgabe 1 (`import type`): `Stornoversuch`, `Stornovorgang`, `Seitenmeldung`
- aus Aufgabe 1 (`src/bons/saetze.ts`): **`ABGEBROCHEN_SATZ`** — der einzige Satz, den diese
  Aufgabe neu einbaut; `UEBERHOLT_TITEL` und `ABGEBROCHEN_TITEL` hängen schon in
  `SEITENMELDUNG_TITEL` (Aufgabe 7)
- aus Aufgabe 7: `zustand.neuLaden`, `setSeitenmeldung`, `alertInhalt` samt
  `SEITENMELDUNG_TITEL`
- aus Aufgabe 8: `versuchRef`, `vorgangRef`, `setVersuch`, `setVorgang`, `schicke`,
  `verarbeiteAntwort`, `beiSchliessen` (wird ersetzt)
- aus `src/lib/errors.ts`: **`zuAppError`** (`:127`) und die Form von `AppError` —
  `klasse`, `code`, `status`, `ursache`, `message` (`:103-107`); `Fehlerklasse` ist
  `'netz' | 'auth' | 'dauerhaft'` (`:29`)

*Produces:*

```tsx
function verarbeiteFehler(kennung: string, bargeldZurueck: boolean, fehler: unknown): void
function schliesse(): void   // ersetzt den vorlaeufigen beiSchliessen aus Aufgabe 8
```

Beide Namen gibt es schon: `schicke` ruft `verarbeiteFehler` bereits in Aufgabe 8, und
`Stornodialog` bekommt dort bereits ein `beiSchliessen`. Aufgabe 8 legt sie deshalb
vorläufig an (dort Schritt 3); **diese** Aufgabe baut sie aus. Ein Bezeichner, den eine
Aufgabe ruft und keine deklariert, ist genau der Fehler, den R197 verhindert.

**Die Umbenennung zieht den Prop-Wert mit.** Im JSX der Aufgabe 8 steht
`beiSchliessen={beiSchliessen}`; daraus wird `beiSchliessen={schliesse}` — der **Prop-Name**
gehört `Stornodialog` und bleibt, der **Wert** ist die Funktion der Seite und wandert. Wer
nur die Funktion umbenennt, bricht mit „Cannot find name"; wer nur die alte stehen lässt,
bricht unter `noUnusedLocals`. Beides scheitert an der Abnahme dieser Aufgabe.

### Schritte

- [ ] **Schritt 1: Die scheiternden Fälle schreiben** — **fünfzehn Fälle (UI-Fall 57 bis
  71):**

| # | Fall |
| --- | --- |
| 57 | Zeitgrenze → `ohneAntwort`, Dialog bleibt offen, Kasten darin |
| 58 | … „Storno erneut senden" schickt **dieselbe** Kennung |
| 59 | SK017 nimmt denselben Weg wie die Zeitgrenze |
| 60 | SK018 → Dialog zu, `seitenmeldung` `ueberholt` mit dem Serversatz, Liste lädt nach — **und die Meldung steht noch, wenn die Liste angekommen ist** |
| 61 | SK019 nimmt denselben Weg |
| 62 | SK030 → `abgelehnt`, Dialog **bleibt offen**, Serversatz unverändert |
| 63 | Eine Antwort mit **fremder** Kennung wird verworfen |
| 64 | Eine Antwort, während `status !== 'laeuft'`, wird verworfen |
| 65 | Ein Code, den keine Zeile nennt (z. B. `SK099`), landet in `abgelehnt` — **nicht** im Schweigen |
| 66 | Schliessen aus `ruht` lässt den Vorgang fallen |
| 67 | Schliessen aus `abgelehnt` lässt den Vorgang fallen |
| 68 | Schliessen aus `laeuft` setzt `seitenmeldung` `abgebrochen` und Versuch auf `ruht` |
| 69 | Schliessen aus `ohneAntwort` ebenso |
| 70 | Ein neuer Vorgang lässt die `seitenmeldung` fallen |
| 71 | Ein **neuer Leseweg** („Suchen", „Alle zeigen") lässt die `seitenmeldung` fallen |

UI-Fall 65 ist die Auffangzeile: Ohne ihn bliebe der Versuch bei einem unbenannten Code in
`laeuft` stehen — genau das stille Scheitern, das CLAUDE.md verbietet.

**UI-Fall 60 und 71 sind ein Paar, und die Reihenfolge zwischen ihnen ist der eigentliche
Gegenstand** (Ruling R216). Der Fall hiess bis zu dieser Runde „ein **erfolgreicher** Leseweg
lässt die Meldung fallen" und hatte im ganzen Plan keinen Code, der ihn erfüllte:
`setSeitenmeldung(null)` wurde genau einmal gerufen, in `oeffne`. Die naheliegende Reparatur
— die Löschung an die Anpassung beim Durchlaufwechsel zu hängen — hätte UI-Fall 60 mitgenommen:
Der SK018-Zweig darunter ruft selbst `zustand.neuLaden()`, dessen Ankunft hebt `durchlaeufe`
an, und die Meldung wäre weg, bevor jemand sie liest. Die Löschung sitzt deshalb in
`wechsle` (Aufgabe 7, Schritt 3) und meint eine **Handlung**, keine Ankunft. Aufgebaut wird
UI-Fall 71 über UI-Fall 68: schliessen aus `laeuft` (die Meldung `abgebrochen` steht), dann
eine Bonnummer tippen und „Suchen" — die Meldung ist fort. „Suchen" und nicht „Alle zeigen":
Der zweite Knopf erscheint erst bei aktiver Suche (Aufgabe 7, Schritt 3), der erste steht
immer da. Der Fall ist damit **umformuliert und nicht hinzugefügt**; die Fallzahl bleibt bei
fünfzehn.

- [ ] **Schritt 2: Rot laufen lassen.** Erwartet: **15 rot** — bei einer **neuen** Datei stattdessen ein Sammlungsfehler mit `Failed to resolve import`
  und „no tests" (R200); dann trägt die Zahl aus Schritt 4 den Beleg. In den
  Bericht gehört, was tatsächlich dastand.

- [ ] **Schritt 3: Die Fehlerwege verdrahten.**

```tsx
function verarbeiteFehler(kennung: string, bargeldZurueck: boolean, fehler: unknown) {
  if (versuchRef.current.status !== 'laeuft') return
  if (vorgangRef.current?.gegenbonId !== kennung) return

  const app = zuAppError(fehler)

  // DIE KLASSE ENTSCHEIDET VOR DEM CODE: Ein Netzfehler ist kein SK-Fehler und
  // wird ueber die Klasse erkannt, nie ueber einen Wortlaut (Ruling R164).
  // AppError.klasse ist 'netz' | 'auth' | 'dauerhaft' (src/lib/errors.ts:29).
  if (app.klasse === 'netz' || app.code === 'SK017') {
    // bargeldZurueck kommt als Parameter und nicht aus versuchRef: Ein Ref
    // laesst sich nicht auf eine Variante verengen, und der Wert steht im
    // Abschluss von `schicke` ohnehin fest.
    setVersuch({ status: 'ohneAntwort', bargeldZurueck, satz: app.message })
    return
  }

  if (app.code === 'SK018' || app.code === 'SK019') {
    setVorgang(null)
    setVersuch({ status: 'ruht' })
    setSeitenmeldung({ art: 'ueberholt', satz: app.message })
    // DIE MELDUNG UEBERLEBT DIESES NACHLADEN (Ruling R216). Sie faellt erst
    // bei der naechsten Handlung — ein Loeschen an der Ankunft naehme sie dem
    // Verwalter nach einem Anstrich wieder weg. UI-Fall 60 misst genau das.
    zustand.neuLaden()
    return
  }

  // SK001, SK002, SK014, SK030 UND ALLES UEBRIGE. Der Ersatzsatz steht in
  // errors.ts; geschwiegen wird nie.
  setVersuch({ status: 'abgelehnt', satz: app.message })
}

function schliesse() {
  const laufend = versuchRef.current.status === 'laeuft' || versuchRef.current.status === 'ohneAntwort'
  // Jedes Schliessen laesst den Vorgang fallen — „Zurueck" und der
  // Close-Watcher sind nicht unterscheidbar (Dialog.tsx:134-160), und sie
  // muessen es auch nicht sein.
  setVorgang(null)
  setVersuch({ status: 'ruht' })
  if (laufend) setSeitenmeldung({ art: 'abgebrochen', satz: ABGEBROCHEN_SATZ })
}
```

**Die Namen sind nachgeschlagen, nicht geraten** (R159): `AppError` trägt `klasse`, `code`,
`status`, `ursache` und `message` (`src/lib/errors.ts:103-106`); `Fehlerklasse` ist
`'netz' | 'auth' | 'dauerhaft'` (`:29`). Ein `auth`-Fehler fällt bewusst in denselben Ast
wie SK001 — die Sitzung ist das Problem, nicht die Liste.

- [ ] **Schritt 4: Grün laufen lassen.** Erwartet: **15 grün.**

- [ ] **Schritt 5: Mutationen messen.**

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | die Kennungsprüfung in beiden Wachen entfernen | UI-Fall 63 |
| b | `versuchRef.current.status !== 'laeuft'` entfernen | UI-Fall 64 |
| c | den `SK018`-Zweig auf `abgelehnt` legen | UI-Fall 60 |
| d | den Auffangzweig auf `return` ohne Zustandswechsel ändern | UI-Fall 65 |
| e | `if (laufend)` entfernen (immer `abgebrochen`) | UI-Fälle 66/67 |
| f | `laufend` nur auf `'laeuft'` prüfen | UI-Fall 69 |
| g | `setSeitenmeldung(null)` in `oeffne` entfernen | UI-Fall 70 |
| h | `app.code === 'SK017'` entfernen | UI-Fall 59 |
| i | in `ohneAntwort` eine neue Kennung ziehen | UI-Fall 58 |
| j | `setSeitenmeldung(null)` in `wechsle` entfernen | UI-Fall 71 |

Zehn Mutationen, zehn rote Läufe. Zwei davon greifen in Code **anderer Aufgaben** — (i) in
`beiErneutSenden` (Aufgabe 8), (j) in `wechsle` (Aufgabe 7). Das ist richtig so: Gemessen
wird dort, wo die Zusicherung steht, und beide Zeilen sind erst mit den Meldungen dieser
Aufgabe beobachtbar. (i) schreibt die Zeile `schicke(versuch.bargeldZurueck, vorgang)` in
`beiErneutSenden` zu
`schicke(versuch.bargeldZurueck, { ...vorgang, gegenbonId: crypto.randomUUID() })` um — der
Beleg dafür, dass der zweite Versuch **dieselbe** Kennung schickt und die Datenbank ihn als
denselben erkennt.

- [ ] **Schritt 6: Der volle Lauf.**

Die Welle ist zu Ende; jetzt der ganze Baum:

```bash
npm test 2>&1 | tail -5 && npm run typecheck && npm run lint 2>&1 | grep -c '^src/'
```

Erwartet: **858 Fälle** in **48 Dateien**. Die Rechnung: 758 + 8 (Aufgabe 1) + 14 (3)
+ 1 (4) + **18** (5) + **16** (6) + **18** (7) + 10 (8) + 15 (9) = **858**; Dateien 43 + fünf
neue. Vier der Zahlen tragen einen nachgetragenen Fall: UI-Fall 14a (die Klickwache der
Zeile) und UI-Fall 16a (die sichtbare Beschriftung „Stornieren") in Aufgabe 5, UI-Fall 26a
(die Klickwache am Ja-Knopf) in Aufgabe 6, UI-Fall 46a (der Prüfsatz des Suchfelds) in
Aufgabe 7. Ohne 16a und 46a wären `STORNIEREN` und `SUCHFELD_PRUEFSATZ` in Aufgabe 12
Schritt 3 ohne Beleg; ohne 14a und 26a bliebe von den beiden Klickwachen keine gemessen
(R213).
**Prüfe beide Zahlen und nenne die tatsächlichen** — weicht eine ab, ist das ein Befund.
`typecheck` ohne Ausgabe, Prüferzähler `0`.

- [ ] **Schritt 7: Commit.**

```bash
git add src/pages/verwaltung/Bons.dom.test.tsx src/pages/verwaltung/Bons.tsx
git commit -m "feat(bons): carry every way a storno can end, and never fall silent"
```

**Abnahme:** **15 grün** (vorher 15 rot), zehn Mutationen mit roter Zahl, voller Lauf grün
mit genannter Fallzahl und Dateizahl, `grep -c '\.message' src/pages/verwaltung/Bons.tsx`
&gt; 0, und der Nachweis, dass **nie über den Anzeigesatz verzweigt wird** (R164):

```bash
grep -c '\.message ===\|message\.includes' src/pages/verwaltung/Bons.tsx   # -> 0
grep -n "=== '" src/pages/verwaltung/Bons.tsx
```

Die erste Zeile ist der eigentliche Beleg und muss **0** liefern. Die zweite listet die
Vergleiche zum Ansehen: Sie stehen gegen `.code`, gegen `.klasse` und gegen Statuswerte
(`versuchRef.current.status === 'laeuft'`) — **eine blosse Zahl daraus belegt nichts**, weil
sie diese drei Sorten mitzählt.

---
## Aufgabe 10: Spezifikation v1.1

**Befund** (Entwurf „Spezifikation v1.1"): `spezifikation_scheunenkasse.md` steht auf v1.0,
Stand 07.09.2026. Abschnitt 7.2 führt SK001 bis SK090; die Zehnergruppe SK01x ist bis SK017
belegt, **SK018 und SK019 sind frei**. Abschnitt 7.3 beschreibt den Buchungsvertrag von
`kassieren`; ein Gegenstück für die zweite schreibende Schnittstelle fehlt.

**Files:** Modify `spezifikation_scheunenkasse.md`,
`docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md` (Nachtrag)

**Interfaces:**

*Consumes:* die **gebaute** Migration `supabase/migrations/20260908010000_rpc_bon_stornieren.sql`
(Aufgabe 2) als Quelle für Abschnitt 7.4 — wo Entwurf und Migration auseinandergehen,
gewinnt die Migration; die Rulings R177 bis R208 aus diesem Plan; den Entwurf als Quelle
seines eigenen Nachtrags.

*Produces:* `spezifikation_scheunenkasse.md` auf v1.1 (Kopf, 7.2 um SK018/SK019 und den
erweiterten SK014, F-14, der neue Abschnitt 7.4) und den gefüllten Abschnitt „Nachtrag aus
der Umsetzung" im Entwurf. **Kein `src/`, keine Migration.**

### Schritte

- [ ] **Schritt 1: Den Kopf nachziehen** (`spezifikation_scheunenkasse.md:3-5`).

`Version 1.0` → `Version 1.1`, `Stand:` auf das Merge-Datum, und **oberhalb** der Zeile
„Änderung 1.0" eine neue Zeile:

```
Änderung 1.1: Etappe 6, der Storno. F-14 bekommt die drei Entscheidungen, die sie offen
liess: kein Teilstorno; der Gegenbon zieht aus demselben Jahreszähler; er bucht in die
laufende Periode und lässt einen abgeschlossenen Kassenabschluss unberührt (F-53).
Abschnitt 7.2 nimmt SK018 und SK019 auf und erweitert SK014 um die Gegenbon-Kennung, die
nicht zu ihrem Ziel gehört. Neuer Abschnitt 7.4: der Buchungsvertrag `bon_stornieren`, als
Gegenstück zu 7.3.
```

- [ ] **Schritt 2: Abschnitt 7.2 erweitern.**

Hinter der Zeile zu SK017 einfügen:

```
| SK018 | Zu diesem Bon gibt es bereits einen Gegenbon |
| SK019 | Der Bon lässt sich nicht stornieren: unbekannt oder selbst ein Gegenbon |
```

Und die Zeile zu SK014 erweitern:

```
| SK014 | Der Auftrag ist unbrauchbar: Form, Menge, Artikelkennung, fehlende Bonkennung — oder eine Gegenbon-Kennung, die zu einem anderen Vorgang gehört |
```

- [ ] **Schritt 3: F-14 erweitern.**

Hinter dem bestehenden Text von F-14 anfügen:

```
Der Storno nimmt einen **ganzen** Bon zurück; ein Teilstorno ist nicht vorgesehen (der
Fehlgriff am Tresen wird ganz zurückgenommen und richtig neu gebucht). Der Gegenbon zieht
seine Nummer aus **demselben** Jahreszähler wie ein Verkauf. Sein Verkaufszeitpunkt ist der
Zeitpunkt des Stornos, nicht der des Originals: Er bucht damit in die **laufende** Periode
und lässt einen bereits abgeschlossenen Kassenabschluss unberührt (F-53) — dieselbe Haltung
wie bei F-19. Ein Gegenbon lässt sich nicht seinerseits stornieren.
```

- [ ] **Schritt 4: Abschnitt 7.4 schreiben.**

Nach dem Muster von 7.3, mit denselben Rubriken: Signatur als Codeblock mit Kommentar je
Parameter, Rückgabeform, Prüfreihenfolge mit Fehlercode je Stufe, die Eigenschaften, auf die
sich der Client verlässt, die Sperrenreihenfolge, die benannten Grenzen und „was die
Funktion nicht kennt". **Die Quelle ist der Entwurf**, Abschnitt „Datenbankvertrag" — nicht
die Migration; wo beide auseinandergehen, gewinnt die Migration und der Entwurf bekommt
einen Nachtragspunkt.

- [ ] **Schritt 5: Den Nachtrag im Entwurf füllen.**

Der Abschnitt „Nachtrag aus der Umsetzung" steht leer im Entwurf. Er hält jetzt fest, wo die
Umsetzung über Plan **und** Entwurf hinausging — je Punkt mit Ruling-Nummer und Grund, und
mit der Unterscheidung zwischen einer Abweichung von einer genannten Form und einer Stelle,
die der Entwurf gar nicht geregelt hat. Ist nichts hinausgegangen, steht dort **ein Satz,
der das sagt** — kein leerer Abschnitt.

**Vier Punkte stehen schon fest.** Der Preflight hat im Entwurf drei falsche Quellenangaben
gefunden, das Review der Aufgabe 2 eine zu weit gefasste Zusage; sie sind im Plan bereits
nachgezogen, im **Entwurf** aber noch nicht, und ohne diesen Schritt wandern sie beim
nächsten Lesen zurück. Je Punkt: das falsche Zitat, das richtige, und wie es geprüft wurde.

| Befund | Entwurf | falsch | richtig |
| --- | --- | --- | --- |
| 13 | Zeile 876 | „Der Rest der Seite folgt … `Kategorien.tsx:356-509`: Überschrift mit Suchfeld daneben, die zwei dauerhaften Live-Regionen …" | Aufteilen: Überschrift, Fehlerkasten und Tabellen-Skelett bleiben bei `src/pages/verwaltung/Kategorien.tsx:356-509`; die **zwei dauerhaften benannten Live-Regionen** stehen in `src/pages/Kasse.tsx:899-912`; das **Suchfeld neben der Überschrift** in `src/kasse/Kacheln.tsx:174-195`. `Kategorien.tsx` hat kein Suchfeld und kein `role="alert"` — nur einen bedingten `role="status"`-Absatz (`:408-412`). Der Entwurf zitiert an Zeile 83 und 891 selbst richtig `Kasse.tsx`. |
| 19 | Zeilen 220-225 | „Beide Werte werden gehalten … Vorbild: `20260904040000_rpc_stammdaten.sql:55-69`" | Das Zitat auf `supabase/migrations/20260904060000_rpc_bestand_korrigieren.sql:58-70` umstellen. Dort stehen **beide** Aufrufe (`aktuelle_rolle` `:58`, `aktuelles_profil_id` `:70`); in `rpc_stammdaten.sql` kommt `aktuelles_profil_id` kein einziges Mal vor. `rpc_stammdaten` bleibt zu Recht das Vorbild für den **zweistufigen Guard allein**. |
| 22 | Zeile 891 | „R148 c, Vorbild `src/pages/Kasse.tsx:749-754`" | `src/pages/Kasse.tsx:899-912`. Bei `:749-754` steht die Zuweisung von `alertInhalt`, nicht die benannte Live-Region; die beiden `div` mit `aria-label` stehen bei `:907-912`, der Kommentar dazu ab `:901`. |
| R211 | Abschnitt „Zusicherungen, die pgTAP trägt" | „Ein pgTAP-Lauf hat eine Sitzung, und daran scheitern **drei** Dinge" — es folgen **vier**; und „Alle drei gehören in die Handabnahme, mit zwei Browsern gegen dev" | Die Zahl auf **vier** berichtigen, und den Schlusssatz aufteilen: In die Handabnahme gehört **Punkt 1** (der Wettlauf, Abnahmekriterium C). Die Punkte 2, 3 und 4 sind mit zwei Browsern **nicht** herstellbar — sie verlangen dieselbe Gegenbon-Kennung ein zweites Mal, während der erste Aufruf noch läuft, und zwei Geräte erzeugen zwei verschiedene. Sie bleiben **benannte Grenzen**; die Begründung steht in Aufgabe 12, Schritt 6. |

- [ ] **Schritt 6: Commit.**

```bash
git add spezifikation_scheunenkasse.md docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md
git commit -m "docs: raise the specification to v1.1 with the storno contract"
```

**Abnahme:**

- `grep -c 'SK018\|SK019' spezifikation_scheunenkasse.md` → mindestens **2**.
- `grep -n '### 7.4' spezifikation_scheunenkasse.md` → eine Zeile.
- `grep -n 'Version 1.1' spezifikation_scheunenkasse.md` → eine Zeile.
- `grep -c 'Nachtrag aus der Umsetzung' docs/superpowers/specs/2026-09-08-etappe-6-storno-design.md`
  → **1**, und der Abschnitt ist **nicht** leer.
- Kein `src/` angefasst — diese Aufgabe läuft parallel zu 11.

---

## Aufgabe 11: Die Messung am Handy

**Befund** (Entwurf „Nachweis", Bahn 4): Die Liste hat **sechs** Spalten; die
Bestandstabelle hatte weniger, und die Artikeltabelle mit acht brauchte den Kartenumbruch.
`src/index.css:137` nennt 358 px verfügbare Breite, die Handy-Runde vom 08.09. nennt 326 px
— **zwei verschiedene Messungen, keine Regel.** Die Navigationsleiste trägt seit Aufgabe 4
sieben Punkte.

**RULING R188:** Gemessen wird im Prüfstand aus dem **gebauten** CSS
(`dist/assets/index-*.css`) mit nachgebautem Markup, Media-Queries in einem
`<iframe width="…">`, und **immer mit den Nachbarn**. *Kostet, wenn falsch:* Vier Fallen,
alle am 08.09. selbst erlebt — Tailwind erzeugt keine Klasse, die der Quelltext nicht nennt;
`@media` fragt den Viewport und nicht die Breite eines Divs; die verfügbare Breite ist der
Viewport **minus** dem `p-4` der Shell; und ein Baustein allein bestätigt sich selbst.

**Files:** Messbericht im Ledger; `src/lib/money.ts` (ein Kommentarwort, Schritt 5a); bei
Befund `src/bons/Bonliste.tsx` und/oder `src/components/Shell.tsx`

**Interfaces:**

*Consumes:* das **gebaute** CSS aus `npm run build` (`dist/assets/index-*.css`) und das
Markup der fertigen `Bonliste` (Aufgabe 5) samt der Navigationsleiste mit sieben Punkten
(Aufgabe 4). Diese Aufgabe importiert nichts — sie misst.

*Produces:* vier bezifferte Messungen im Ledger; bei Befund eine Reparatur an
`src/bons/Bonliste.tsx` und/oder `src/components/Shell.tsx`, jede mit einer Messung davor
und danach; den nachgezogenen Kommentar in `src/lib/money.ts`.

### Schritte

- [ ] **Schritt 1: Bauen.**

```bash
npm run build && ls dist/assets/index-*.css
```

- [ ] **Schritt 2: Den Prüfstand aufsetzen.**

Eine HTML-Datei im Scratchpad mit dem **gebauten** CSS und nachgebautem Markup: die Shell
mit ihrem `p-4`, die Navigationsleiste mit **sieben** Punkten, darunter die Bonliste mit
drei Zeilen — je eine offene, eine stornierte und ein Gegenbon, mit realistisch langen
Artikelnamen („3 × Pils 0,33 l · 1 × Apfelschorle 0,5 l"). Die Datei wird in einem
`<iframe width="390">` und einem `<iframe width="360">` geladen.

- [ ] **Schritt 3: Vier Zahlen messen und berichten.**

| Messung | erwartet |
| --- | --- |
| Verfügbare Breite im Rahmen bei 390 px Viewport | Viewport minus `p-4` beidseitig |
| `scrollWidth` der Bonliste gegen `clientWidth` | kein Überlauf |
| Höhe der Navigationsleiste mit sieben Punkten | eine Zeile, nicht zwei |
| Höhe jedes Storno-Knopfes | ≥ 44 px |

Jede Zahl kommt **beziffert** in den Bericht — „sieht gut aus" ist keine Messung.

- [ ] **Schritt 4: Die Zahl im Shell-Kommentar prüfen.**

`src/components/Shell.tsx:153` behauptet „101 statt 53 px". Miss beide Werte mit sieben
Punkten. Weichen sie ab, **zieh den Kommentar nach** — ein Kommentar darf nicht das
Gegenteil dessen behaupten, was sein Code tut.

- [ ] **Schritt 5: Befunde beheben, jeder mit einer Messung davor und danach.**

Läuft die Liste über, ist die wahrscheinlichste Ursache die Artikelspalte. Kürze **nicht**
den Text; nimm der Zelle das `white-space` oder gib der Tabelle einen eigenen
`overflow-x: auto`-Rahmen — und miss danach erneut.

- [ ] **Schritt 5a: Den Warnhinweis in `src/lib/money.ts` nachziehen.**

Der Kommentar über `formatCent` (`src/lib/money.ts:26-33`) nennt das Zeichen vor dem
Eurozeichen ein „SCHMALES GESCHUETZTES LEERZEICHEN (U+202F)". Gemessen ist es in dieser
Node-/ICU-Umgebung **U+00A0**:

```bash
node -e "console.log([...new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR'}).format(6.5)].map(c=>c.codePointAt(0).toString(16)).join(' '))"
```

Erwartet: `36 2c 35 30 a0 20ac`. Trifft das zu, wird in `:30` **U+202F** durch **U+00A0**
ersetzt und „SCHMALES" gestrichen; die Anweisung darunter („Immer mit `\s` vergleichen")
bleibt Wort für Wort stehen — sie ist der eigentliche Rat und stimmt für beide Zeichen.
Weicht die Messung ab, **nicht** ändern, sondern melden: Dann hängt das Zeichen an der
ICU-Fassung, und der Kommentar müsste das sagen statt einen festen Codepoint zu nennen.

Ein Kommentar, der einen Codepoint nennt, den die Umgebung nicht liefert, kostet die
nächste Person genau die Stunde, die der Preflight hier gebraucht hat (Befund 12).

- [ ] **Schritt 6: Commit** (die `money.ts`-Zeile immer, die Reparatur nur, wenn etwas zu
  beheben war).

```bash
git add src/lib/money.ts
git commit -m "docs(money): name the space character Intl actually emits"

git add src/bons/Bonliste.tsx src/components/Shell.tsx
git commit -m "fix(bons): keep the six-column list inside the phone width"
```

**Abnahme:** vier bezifferte Messungen im Bericht; `npm run css:touchziele` ohne Befund;
bei einer Reparatur je eine Messung davor und danach;
`grep -c 'U+202F' src/lib/money.ts` → **0** und `grep -c 'U+00A0' src/lib/money.ts` → **1**.

---

## Aufgabe 12: Abnahme, Produktion und HALT

**Befund:** Alle Bausteine stehen. Was fehlt, ist der Nachweis, dass sie zusammen halten —
und die Entscheidung des Nutzers vor allem, was nach aussen wirkt.

**Files:** Ledger, Runbook. **Kein `src/`, keine Migration.**

**Interfaces:**

*Consumes:* den vollen Diff des Zweigs — alles aus den Aufgaben 1 bis 11; die vier Masse aus
der Grundlinientabelle am Kopf dieses Plans; die Rulings R177 bis R208; die drei
Fallnummernräume (DB-, Daten-, UI-Fall, R198) für die drei Prüferbahnen.

*Produces:* die Einträge im Ledger
`.superpowers/sdd/2026-09-08-etappe-6-storno/progress.md` — vier Masse vorher und nachher,
die Mutationsbilanz je Aufgabe, das Ergebnis der PostgREST-Messung als Ruling, die offenen
Punkte —, drei Prüferberichte, und den **HALT**.

### Schritte

- [ ] **Schritt 1: Der volle Lauf, alle vier Masse.**

```bash
npm test 2>&1 | tail -5
npm run typecheck
npm run lint 2>&1 | grep -c '^src/'
npm run test:db 2>&1 | tail -3
npm run test:tools
npm run db:abbild > <scratchpad>/abbild-e6-abnahme.txt
npm run db:abgleich <scratchpad>/abbild-e6-abnahme.txt
```

Erwartet: Fallzahl **858 oder höher** in **48 Dateien**, `typecheck` ohne Ausgabe,
Prüferzähler **0**, pgTAP **814**, Werkzeugproben grün, Abgleich ohne Abweichung. **Jede
Zahl kommt in den Bericht.** Die Rechnung zu 858 steht in Aufgabe 9, Schritt 6.

- [ ] **Schritt 2: Die Greps der Hausregeln.**

```bash
# Geld: kein Betrag ausserhalb von money.ts — NUR Produktionsdateien
grep -rn 'toFixed\|€' src/bons/*.ts src/bons/*.tsx src/data/bon.ts --exclude='*.test.ts' --exclude='*.test.tsx' ; echo "---"
# Zeit: kein toISOString ausserhalb datetime.ts
grep -rn 'toISOString' src/bons/ src/pages/verwaltung/Bons.tsx ; echo "---"
# Schichtung: kein supabase-Import ausserhalb der erlaubten Orte
grep -rn 'supabase' src/bons/ ; echo "---"
# Kein Laufzeitwert in der Typendatei
grep -c 'export const' src/bons/typen.ts ; echo "---"
# Knoepfe nie disabled — NUR Produktionsdateien
grep -rn 'disabled' src/bons/*.ts src/bons/*.tsx --exclude='*.test.ts' --exclude='*.test.tsx' ; echo "---"
# Verzweigung nie ueber den Satz
grep -rn '\.message ===\|message\.includes' src/bons/ src/pages/verwaltung/Bons.tsx
```

Erwartet: **jede** Zeile ohne Treffer, ausser `export const` = `0`.

**Zwei der sechs Formeln laufen ausdrücklich nicht rekursiv über den Ordner**, und das ist
kein Schönheitsfehler: Die Testdateien liegen in `src/bons/` neben den Bausteinen, und
gegen sie **kann** keine der beiden ohne Treffer sein. UI-Fall 14 (Bonliste) und UI-Fall 26
(Stornodialog) belegen ausdrücklich das **Fehlen** von `disabled` — und die Hauskonvention
prüft das über einen `.disabled`-Zugriff (`src/kasse/Bonbereich.dom.test.tsx:110-113` und
zehn weitere `*.dom.test.tsx`). UI-Fall 8 und UI-Fall 21 vergleichen angezeigte Beträge und
führen das Eurozeichen; sechs bestehende Testdateien tun dasselbe. Gegen die
Produktionsdateien gehen beide Formeln auf — und nur dort sagen sie etwas.

- [ ] **Schritt 3: Jeder Bildschirmsatz steht als Literal in genau einem Test.**

Für jede Konstante aus `src/bons/saetze.ts` ihr **voller Wortlaut**, **fest** (`-F`) und
**in den Anführungszeichen, die ihn im Test umschliessen**:

```bash
grep -rnF "'<voller Wortlaut>'" src/bons/ src/pages/verwaltung/Bons.dom.test.tsx
```

→ **genau ein** Treffer, und zwar **in dem Fall, dem der Satz gehört**. Sätze mit
Platzhaltern (`keinTrefferSatz`, `erfolgSatz`, `merkmalStorniert`) werden über ihren
**erzeugten** Wortlaut gesucht (z. B. `'Storniert mit Bon 48 · Geld zurückgegeben'`).
**Zähle die Konstanten und die Treffer und nenne beide Zahlen** — und notiere je Konstante,
**welcher** Fall sie trägt. Erst diese zweite Spalte macht die Prüfung hart: Ein Treffer an
der falschen Stelle wäre sonst so gut wie der richtige.

**Die Anführungszeichen im Muster sind der Anker, und ohne ihn ist die Formel nicht
erfüllbar.** Drei Konstanten sind Teilzeichenketten anderer:

| Konstante | steckt auch in | Anker |
| --- | --- | --- |
| `NEU_LADEN` (`Liste neu laden`) | `ABGEBROCHEN_SATZ` („… Bitte die Liste neu laden — …") | Dort steht sie **mitten im Satz**, nicht in eigenen Anführungszeichen. |
| `JA_HINTEN` (` zurückgegeben`) | `BARGELD_FRAGE`, `merkmalStorniert` | Sie steht **nie** als Literal — siehe unten. |
| `MERKMAL_GEGENBON` (`Gegenbon`) | `erfolgSatz` („… Der Gegenbon hat die Nummer 48.") | Dort steht das Wort **mitten im Satz** und nicht in eigenen Anführungszeichen. Träger ist UI-Fall 7; findet `grep -rnF "'Gegenbon'"` mehr als diesen einen, hat ein anderer Fall dasselbe Literal geschrieben, und **er** wird geändert — nicht das Muster. |

**Zwei Konstanten haben eine Sonderform, und beide sind nachgeschlagen:**

- `JA_VORNE` und `JA_HINTEN` werden zur Laufzeit mit `<Betrag>` zusammengesetzt und deshalb
  über eine Regex gesucht, nie über ein Literal (R185). Ihr Nachweis ist der Fall selbst:
  `grep -rnF 'zurückgegeben$/' src/bons/Stornodialog.dom.test.tsx` → **1**.
- `STORNIEREN` und `SUCHFELD_PRUEFSATZ` hätten vor dem Preflight **null** Treffer gehabt:
  `aria-label` überschreibt den Kindtext, und den Prüfsatz löste kein Fall aus. Sie hängen
  jetzt an **UI-Fall 16a** (Aufgabe 5) und **UI-Fall 46a** (Aufgabe 7). Findet sich einer
  von beiden trotzdem nicht, ist das ein Befund und keine Erleichterung — dann ist der Fall
  nicht gebaut worden.

- [ ] **Schritt 4: Die Endabnahme in drei Bahnen.**

Drei Prüfer, jeder mit der Klausel „du beauftragst keine Subagenten", jeder auf dem vollen
Diff des Zweigs:

1. **Datenbank** — Guard, Rechte, Sperrenreihenfolge, jede `raise exception` gegen 7.2,
   die Migration gegen den Entwurf. Zuständig für die **DB-Fälle 1 bis 34**.
2. **Datenschicht und Kern** — Spaltenlisten gegen die Grants, die Fehlerübersetzung, die
   reinen Helfer. Zuständig für die **Daten-Fälle 1 bis 14**.
3. **Oberfläche** — die fünf Wege gegen die Übergangstabelle, Barrierefreiheit, die
   Bildschirmsätze, die Hausregeln. Zuständig für die **UI-Fälle 1 bis 71** samt 16a
   und 46a.

**Jeder Auftrag nennt seinen Nummernraum mit Präfix** (R198). Es gibt drei getrennte
Nummernräume mit einem „Fall 4", und hier laufen sie zum ersten Mal nebeneinander: Ohne
Präfix prüft der Datenbankprüfer den Fall des Oberflächenprüfers.

- [x] **Schritt 5: Die Messung, die der Entwurf offengelassen hat. ERLEDIGT am 09.09.2026 —
  Ergebnis als Ruling R225 im Ledger.**

Gegen dev prüfen, ob PostgREST die Rückrichtung des selbstbezüglichen Fremdschlüssels
auflöst:

```
/rest/v1/bon?select=id,nummer,gegenbon:bon!storniert_bon_id(id,nummer)&limit=1
```

**Der Hinweis ist der SPALTENname `storniert_bon_id`, nicht der BEDINGUNGSname
`bon_storniert_bon_id_fkey`.** Bis zum 09.09.2026 stand hier der Bedingungsname, und das
war ein Messfehler mit Vorzeichen: PostgREST nimmt ihn bei einem **Selbstbezug** nicht an
und antwortet PGRST200 — wortgleich mit „diese Beziehung gibt es nicht". Wer die alte
Fassung wörtlich fährt, trägt nach dem Wortlaut dieses Schritts ein „bleibt beim
Zweischritt" ein und hat damit ein **falsches Negativ** auf die einzige Frage, die der
Entwurf ausdrücklich offengelassen hat. Bei gewöhnlichen Fremdschlüsseln nimmt PostgREST
den Bedingungsnamen sehr wohl an — gemessen an `preisliste!bon_preisliste_id_fkey`.

**Drei Fehlercodes trennen die Fälle, und ohne diese Kontrolle ist die Messung nicht
auswertbar:**

| Antwort | Bedeutung |
| --- | --- |
| **PGRST200** | Die Beziehung gibt es nicht — **oder** der Hinweis ist falsch geschrieben. Nicht unterscheidbar. |
| **42501** | Die Beziehung ist **aufgelöst**; erst die Rechte greifen. (`anon` hat kein `select` auf `bon`.) |
| **PGRST118** bei `&order=bon(nummer)` | Aufgelöst, aber **to-many** — also Array, also die Rückrichtung. |

**Ergebnis (PostgREST v14.5, Postgres 17.6.1.166, am echten Datensatz bestätigt):** Das
Feld `gegenbon` kommt als **Array** und enthält den **Gegenbon**, nicht das Original; für
den Gegenbon selbst ist es leer. **Etappe 7 kann den Zweischritt zu einer Abfrage
zusammenziehen.** Die Fassung gehört zum Ergebnis — **der Entwurf** begründet den
Zweischritt damit, er sei „über jede PostgREST-Fassung stabil"; wer nach einem
Supabase-Upgrade darauf baut, misst neu.

- [x] **Schritt 6: Die Handabnahme gegen dev. ERLEDIGT am 09.09.2026 — A, B und C erfüllt,
  Belege im Ledger.**

Abnahmekriterium **A** (Rückgabe), **B** (Fehlbuchung) und **C** (zwei Browser,
gleichzeitiger Storno → genau ein Gegenbon, der andere bekommt SK018 mit deutschem Satz).
C ist der einzige Beleg für die Sperre; pgTAP hat eine Sitzung und kann ihn nicht führen.

**RULING R211 (Grenze der Handabnahme):** C belegt die Sperre und **nur** sie. Der Entwurf
zählt unter „Was pgTAP nicht belegen kann" vier Dinge auf und schickt sie mit dem Satz
„Alle drei gehören in die Handabnahme" gemeinsam dorthin — das trifft für drei von ihnen
nicht zu, und für den vierten Rückgabeweg ist es nachweislich falsch: Er verlangt, dass
**dieselbe** Gegenbon-Kennung ein zweites Mal eintrifft, während der erste Aufruf noch
läuft. Zwei Verwalter an zwei Geräten erzeugen zwei **verschiedene** Kennungen; der
Verlierer landet in Schritt 7 bei einem fremden Gegenbon und bekommt SK018 — also Weg 3
und nicht Weg 5. Herstellbar wäre er nur mit einem Storno, der länger als die
Zeitgrenze von 15 s braucht, und das lässt sich am Tresen nicht erzeugen.

Unbelegt bleiben damit, jedes benannt statt stillschweigend: der **vierte Rückgabeweg**
(Schritt 7), der **zweite SK014-Ast** (im Nachschlag von Schritt 9) und **SK017**. Alle
drei sind durch Konstruktion richtig — die beiden SK014-Prüfungen stehen wortgleich an
beiden Stellen, und der vierte Rückgabeweg baut seine Antwort aus derselben gefundenen
Zeile wie Schritt 3. *Kostet, wenn falsch:* Ein Abnahmebericht, der „C hat den vierten Weg
belegt" behauptet, obwohl C ihn gar nicht erreichen kann — eine Zusage, auf die sich
Etappe 7 dann beim Offlinepuffer verliesse.

- [ ] **Schritt 7: HALT.**

**Hier hält die Umsetzung an und fragt den Nutzer.** Vier Dinge wirken nach aussen und
brauchen seine Freigabe einzeln:

1. **Push des Zweigs** `etappe-6-storno`.
2. **Der Pull Request.**
3. **Die Migration gegen prod** (`npm run db:push` mit prod verknüpft) — sie geht dem
   Deploy voraus, nie umgekehrt.
4. **Der Merge** — er *ist* das Deployment; danach die Live-Site laden statt einen
   Deploy-Befehl zu fahren.

- [ ] **Schritt 8: Ledger und Handoff.**

`.superpowers/sdd/2026-09-08-etappe-6-storno/progress.md` trägt am Ende: alle Rulings
R177 bis R208 samt der in der Umsetzung entstandenen, die Mutationsbilanz je Aufgabe, die
vier Masse vorher und nachher, das Ergebnis der PostgREST-Messung, und die Punkte, die
offen bleiben. (Die Nummern liegen an zwei Orten: Dieser Plan vergibt R177 bis R189, nach
dem Preflight R196 bis R198 und nach dem Datenbank-Planreview R205 bis R208; das Ledger
führt R190 bis R195 und R199 bis R204. Beide gehören in den Handoff.)

**Abnahme:** alle vier Masse mit Zahl im Bericht; die Greps aus Schritt 2 ohne Treffer; drei
Prüferberichte; die Kriterien A, B und C je mit dem, was am Bildschirm stand; **HALT
eingehalten** — nichts gepusht, gemergt oder gegen prod gefahren ohne ausdrückliche
Freigabe.

---

## Nachtrag aus dem Preflight (08.09.2026)

Zwischen der Freigabe des Plans durch den Nutzer und dem Beginn des Baus hat eine
Preflight-Prüfung ihn gegen die Codebasis gehalten: vier Prüfer, 125 Behauptungen, danach
ein Verdichter, der jeden schweren Befund selbst nachgeprüft hat (vier wurden dabei
verworfen). Übrig blieben **23 Stellen**, an denen der Plan etwas vorschrieb, das so nicht
funktioniert hätte. Sie sind hier eingearbeitet; die Tabelle sagt, was sich geändert hat.

Zwei Zahlen sind dabei gewachsen: **854 statt 852 Fälle** (zwei nachgetragene Fälle, siehe
Befund 17) und **14 statt 11/12** `raise exception` in der Migration (Befund 1). Die
Dateizahl **48** bleibt. Die pgTAP-Zahl stand hier auf **812**; die Fix-Runde der
Aufgabe 2 hat sie auf **814** gehoben (zwei Zusicherungen für das Antwortobjekt des
Erfolgsfalls, das bis dahin geschrieben und nie gelesen wurde — eine vertauschte Bindung
hätte alle 34 bestanden). Innerhalb von Aufgabe 2 bleiben die 812 stehen: Sie sind die Zahl
**vor** ihrer eigenen Fix-Runde und im Ablauf der Aufgabe richtig.

| # | Aufgabe | Was falsch war | Was jetzt dasteht |
| --- | --- | --- | --- |
| 1 | 2, Abnahme | Die Abnahme nannte 11 `raise exception` und rechnete im selben Satz auf 12 hoch; der übernommene `preis_fuer`-Rumpf bringt **zwei** mit, nicht eine. Der Zusatz „prüfe die Zahl gegen deinen tatsächlichen Text" liess jede Zahl rechtfertigen. | **14**, ausgeschrieben als 12 (`bon_stornieren`) + 2 (SK020, SK021 aus `preis_fuer`). Der Zusatz ist gestrichen. |
| 2 | 2, Schritt 3 | Der vorgeschriebene Aufbau (`select plan(N)` … `finish()`) beschreibt keine der fünfzehn bestehenden Testdateien; eine so gebaute Datei liefert dem Läufer **keine** TAP-Zeile. | Das echte Skelett steht wörtlich da: `create temporary table tap`, `no_plan()`, je Fall ein `insert into tap`, `finish()`, `string_agg`, `rollback` — mit dem Grund (`scripts/db-test.mjs` liefert nur die letzte Anweisung). |
| 3 | 2, Schritt 6 | Das „Ersatzzeichen" für den SK021-Satz war auf Byte-Ebene dasselbe U+0022 wie das Original; der Nachweissatz stellte zwei identische Zeichenketten gegenüber. | Die Codepoints stehen ausgeschrieben (U+0022 → **U+201C**, U+201E bleibt), der Nachweis ist ein `grep -c $'„%“'` → 1 samt Gegenprobe, und `hexdump -C` ist als Prüfmittel benannt. |
| 4 | 4, Schritt 1 + R182 | Das Ergänzen des fünften Navigationspunktes hätte **keinen** Fall rot gemacht: `sichtbareVerwaltungspunkte()` filtert über die erwartete Vierer-Liste und sieht einen fünften Link nicht. Damit brach die Beweisführung von R182. Ausserdem: vier bestehende `toEqual`-Fälle, nicht drei. | Schritt 1 stellt zuerst den **Helfer** um (alle Links minus `['Kasse','Bestand']`), misst dann — **2 rot**, die beiden Volllistenfälle. R182 trägt die Begründung mit; der Befundtext nennt **vier** `toEqual`-Fälle. |
| 5 | 4, Schritt 3 | Der neue Fall rief `rendere({ rolle: 'benutzer' })`. `rendere` existiert nicht; der Helfer heisst `baue` und nimmt ein `NutzerProfil`. | `baue({ ...ANNA, rolle: 'benutzer' })`, mit der Signatur aus `Shell.dom.test.tsx:39-44` daneben. |
| 6 | 7, 8, 9 (+ alle) | Wörtlich vorgeschriebener Code nannte `meldungRef`, `setSeitenmeldung`, `statusInhalt`, `alertInhalt`, `versuchRef`, `vorgangRef` und `verarbeiteFehler`, ohne dass eine Aufgabe sie deklariert — bei einer Abnahme, die `typecheck` ohne Ausgabe verlangt. Wurzel: den Aufgaben 9 bis 12 fehlte der Interfaces-Block ganz. | Aufgabe 7 deklariert alles selbst (vier `useState`/`useRef` samt `statusInhalt`/`alertInhalt`), Aufgabe 8 schreibt `versuchRef`/`vorgangRef` als Code und zwei vorläufige Handler, Aufgabe 9 baut sie aus. **Jede der zwölf Aufgaben** hat jetzt einen Interfaces-Block (neues **R197**). |
| 7 | 7, Schritt 3 | `seiten[seiten.length - 1].weitereMoeglich` übersetzt unter `noUncheckedIndexedAccess` nicht (TS2532) — nachgemessen. | `seiten.at(-1)?.weitereMoeglich ?? false`, mit dem Grund im Kommentar; Mutation (g) entsprechend auf `.at(0)`. |
| 8 | 3, Abnahme | `grep -c 'einstandspreis' src/data/bon.ts` → 0 geht am eigenen vorgeschriebenen Kopfkommentar nicht auf. | → **1**, „genau der erklärende Kommentar", plus der schärfere Nachweis über `grep -v '^ \*'` → 0. Der Kommentar bleibt unangetastet. |
| 9 | 6, Abnahme | `grep -c 'zurückgegeben' src/bons/saetze.ts` → 1 war falsch: Das Wort steht auf **drei** Zeilen. | Zwei Formeln, die die eigentliche Aussage belegen: `^export const JA_HINTEN` → 1 und `Ja, .*zurückgegeben` → 0. |
| 10 | 2, Schritt 3 | Die Falltabelle schrieb `throws_ok`/`lives_ok` vor. Unter `set local role authenticated` scheitert das Schreiben nach `tap` mit 42501; beide bestehenden RPC-Testdateien enthalten deshalb **null** davon. | Neues **R196**: DO-Block mit `exception`-Zweig → Befund-Tabelle mit `grant` → `is(...)` gegen den SK-Code, wörtlich vorgeschrieben. Die Katalogfälle 1–4 bleiben. Je Tabellenzeile weiterhin **eine** Zusicherung — pgTAP bleibt bei 812. |
| 11 | 2, Schritt 10 (b) | Die Mutation versprach neben DB-Fall 25 auch die „aufgeschobene Summenbedingung". Sie ist `deferrable initially deferred` und feuert ohne `set constraints all immediate` nie. | Der Klammerzusatz ist gestrichen; ein Absatz erklärt, warum, und verweist auf `supabase/tests/README.md:93-121`. |
| 12 | 6, R185 + UI-Fall 21 | Der Knopfname war als Literal mit gewöhnlichem Leerzeichen vorgeschrieben; `Intl` setzt dort U+00A0, und die Namensberechnung lässt es stehen — `getByRole` fände den Knopf nicht. | Regex `/^Ja,\s6,50\s€\szurückgegeben$/`, mit Verweis auf `money.ts:26-33` und `Bezahlen.dom.test.tsx:101-109`. Dazu Aufgabe 11, Schritt 5a: den Kommentar `money.ts:30` von U+202F auf **U+00A0** nachziehen (gemessen). |
| 13 | 7, Schritt 3 (+ Entwurf:876) | „Der Rest der Seite folgt `Kategorien.tsx:356-509`: Überschrift mit Suchfeld daneben, die zwei dauerhaften Live-Regionen" — dort gibt es weder ein Suchfeld noch zwei benannte Live-Regionen. | Das Zitat ist in **drei** aufgeteilt: Gerüst `Kategorien.tsx:356-509`, Live-Regionen `Kasse.tsx:899-912`, Suchfeld `Kacheln.tsx:174-195`. Die Entwurfshälfte steht in Aufgabe 10, Schritt 5. |
| 14 | 3, Schritt 1 | „Der Aufbau folgt `kasse.test.ts`" — der `fakeClient` dort kennt weder `range` noch `in`; in der ganzen Datenschicht gibt es kein `range(`. | Schritt 1 vermerkt beide als **neu** und schreibt die zwei Kettenglieder samt Protokollfeldern aus. |
| 15 | 12, Schritt 2 | Zwei der sechs Hausregel-Greps liefen rekursiv über `src/bons/` und träfen zwangsläufig die Testdateien, die `disabled` und `€` ausdrücklich prüfen. | Beide auf Produktionsdateien eingeschränkt (`src/bons/*.ts src/bons/*.tsx --exclude='*.test.ts' --exclude='*.test.tsx'`), mit der Begründung darunter. Die übrigen vier bleiben. |
| 16 | 4, Schritt 8 | Mutationen (a) und (c) waren mit „die drei `toEqual`-Fälle" beziffert; sie treffen **zwei**. | „die **zwei** `toEqual`-Fälle mit voller Liste (Verwalterin, Adminin)". Zusätzlich nachgerechnet: Mutation (b) trifft **fünf**, nicht einen — die Zeile ist entsprechend korrigiert. |
| 17 | 12, Schritt 3 (+ 5 und 7) | „Je Konstante genau ein Treffer" war an vier Stellen unerfüllbar: `JA_HINTEN` und `NEU_LADEN` sind Teilzeichenketten anderer Sätze, `STORNIEREN` und `SUCHFELD_PRUEFSATZ` hatten **null** Beleg. | Schritt 3 sucht verankert (`grep -rnF "'<voller Wortlaut>'"`) und benennt die Sonderformen. Aufgabe 5 bekommt **UI-Fall 16a** (sichtbare Beschriftung „Stornieren"), Aufgabe 7 **UI-Fall 46a** (Prüfsatz bei nicht-numerischer Eingabe, samt `pruefe`-Vorschrift). Je eine Mutation dazu (R166). |
| 18 | 3 und 4, Files + Wellentabelle | Die Dateilisten deckten die Commits nicht: Aufgabe 4 legt `Bons.tsx` an, Aufgabe 3 checkt `database.types.ts` ein. | Beide Dateien stehen in ihrer Liste und in der Spalte „Dateien" der Wellentabelle — daran erkennt der Controller Kollisionen innerhalb einer Welle. |
| 19 | 10, Schritt 5 (Entwurf:220-225) | „Vorbild: `rpc_stammdaten.sql:55-69`" für das Halten **beider** Werte — `aktuelles_profil_id` kommt in der ganzen Datei nicht vor. | Als Korrektur am **Entwurf** eingetragen: `20260904060000_rpc_bestand_korrigieren.sql:58-70`; `rpc_stammdaten` bleibt Vorbild für den zweistufigen Guard allein. |
| 20 | 2, Interfaces | „alle ohne `grant` an `authenticated` ausser den beiden ersten" — auch `bon_jahr` ist vergeben; nur `naechste_bonnummer` hat gar keinen. | „Drei der vier … `naechste_bonnummer` hat **gar keinen** `grant`", mit Fundstellen und dem Grund. |
| 21 | 9, Abnahme | `grep -c "=== '"` sollte belegen, dass nur gegen `.code` verglichen wird — die Formel zählt auch `.klasse` und Statuswerte mit. | Der eigentliche Nachweis ist jetzt `grep -c '\.message ===\|message\.includes'` → **0**; die andere Zeile listet die Vergleiche nur zum Ansehen. |
| 22 | 10, Schritt 5 (Entwurf:891) | „R148 c, Vorbild `Kasse.tsx:749-754`" — dort steht die Zuweisung von `alertInhalt`, nicht die Region. | Als Korrektur am **Entwurf** eingetragen: `src/pages/Kasse.tsx:899-912`. |
| 23 | quer durch den Plan | Drei getrennte Nummernräume mit einem „Fall 1"; „Fall 4" bedeutete je nach Aufgabe drei verschiedene Dinge. Aufgabe 12 Schritt 4 lässt drei Prüfer gleichzeitig darauf los. | Neues **R198**: **DB-Fall**, **Daten-Fall**, **UI-Fall** vor jeder Nummer, im ganzen Plantext. Nicht umnummeriert; nachgetragene Fälle tragen einen Buchstaben (16a, 46a). |

### Zweite Runde: Aufgabe 2 gegen den Datenbank-Planreview

Unmittelbar vor dem Bau von Aufgabe 2 hat ein Prüfer ihren Text gegen die Datenbank und die
fünfzehn bestehenden Testdateien gehalten
(`.superpowers/sdd/2026-09-08-etappe-6-storno/planreview-db.md`). Migration,
SK021-Reparatur, Testskelett, DO-Block-Muster, die Zahl **34** und beide Abnahme-Greps sind
dabei bestätigt worden und unangetastet geblieben; sechs Stellen sind nachgezogen. Zwei
davon hätten die Aufgabe **still** scheitern lassen — Mutationen, die grün bleiben, obwohl
sie etwas kaputt machen. Eine Zahl ist gefallen: **acht statt neun Mutationen** (B4). Neu
sind **R205** bis **R208**; 34 und 854 bleiben, 812 wurde später zu **814**.

| # | Aufgabe | Was falsch war | Was jetzt dasteht |
| --- | --- | --- | --- |
| B1 | 2, Schritt 10 | Die Schleife schrieb `npm run db:push` vor. Nach Schritt 7 steht `20260908010000` in `supabase_migrations.schema_migrations`; ein zweites Push überspringt die Datei mit „up to date", und **jede** Mutation liefe gegen den unveränderten Stand — neun grüne Läufe, die nichts belegen. | Neuer **Schritt 9a** „Beweisen, dass eine Änderung ankommt": die Migration über `scripts/db-query.mjs` unmittelbar ausführen (Token aus `token()`, nie in der Kommandozeile), eine harmlose Mutation `SK014` → `SK099` setzen, und die DB-Fälle 9 bis 11 **müssen** rot werden — sonst Halt und Meldung. Neues **R207**. |
| B2 | 2, Schritt 3 | Die Vorbereitung der Testdatei war eine Auslassung (`-- … Kennungen, Profile, Ausgangsdaten …`). Mehrere naheliegende Aufbauten machen einzelne Zusicherungen tautologisch: Bucht dasselbe Profil das Original, das storniert, sind DB-Fall 23 und 30 wahr, gleich was die Funktion einträgt, und Mutation (d) bleibt grün. | Eine **Anforderungsliste mit ihren Zwängen**, kein Fixture-SQL: fremdes Profil (neues **R205**), verschränkte Bonnummern aus `naechste_bonnummer`, zwei Originale plus ein dritter unbeteiligter Bon, Startbestand je Artikel, Zeitpunkte relativ zu `now()`, typisierte NULLs, DB-Fall 5 als **gesperrter Verwalter**, Rollenbeförderung zweimal. Gebaut und berichtet wird die Vorbereitung vom Umsetzer. |
| B3 | 2, Schritt 10 (c), (e), (g), (i) | Vier Mutationen wurden aus dem falschen Grund rot (R160): (c) und (i) fielen an sofortigen `check`-Bedingungen, (e) am eindeutigen Index `bestand_bewegung_je_bon_und_artikel`, (g) nahm mehr mit, als die Spalte nannte. Der genannte Fall belegte danach nichts. | Neues **R208**: Die Spalte nennt die Kaskade. (e) belegt jetzt auf einen dritten, unbeteiligten Bon, (i) auf `- v_original.summe_cent - 1` und ausdrücklich **in Schritt 9** — beide isolieren damit ihren Fall. (c) und (g) bleiben mit der Begründung, warum sie nicht isolieren. |
| B4 | 2, Schritt 10 (h) | Mutation (h) („in Schritt 7 den `id`-Vergleich entfernen") machte **nichts** rot: DB-Fall 31 kehrt schon in Schritt 3 mit `bereits_gebucht = true` zurück und erreicht Schritt 7 nie. Die Abnahme verlangte trotzdem neun rote Läufe. | (h) ist **gestrichen**; acht Mutationen, und Schritt 10 wie die Abnahme sagen acht. Ein Absatz an ihrer Stelle begründet es mit dem Entwurf („Was pgTAP nicht belegen kann", Punkt 3) und verweist für den Beleg auf **Abnahmekriterium C** in der Handabnahme. |
| B5 | 2, Schritt 10 (e) | Die Mutation nannte „Schritt 9"; der Beleg der Bestandsbewegung steht in **Schritt 10**. Wer dem Verweis folgte, mutierte die falsche Zeile. | „in Schritt 10", wie bei (b), (c) und (d). |
| B6 | 2, R196 | R196 begründete den `grant` an der **Befund**-Tabelle. Dorthin wird erst nach `reset role` geschrieben; zwingend ist er für `ergebnis`, weil der Aufruf sein Ergebnis *innerhalb* der Rolle ablegt. Wer die Begründung ernst nimmt, nimmt `ergebnis` den Grant und verliert den Rückgabewert. | R196 sagt „temporäre **Übergabetabelle**"; ein Absatz unter den beiden `create temporary table` nennt `ergebnis` als den zwingenden Fall (`150:292`) und `befund` als den aus Gleichform. |

### Dritte Runde: die Aufgaben 5 und 6 gegen den Oberflächen-Planreview

Vor der dritten Welle hat ein Prüfer die Aufgaben 5, 7, 8 und 9 gegen die Codebasis gehalten
(`.superpowers/sdd/2026-09-08-etappe-6-storno/planreview-ui.md`). Nachgezogen ist hier nur,
was die **Welle 3** betrifft — die Aufgaben 7 bis 9 bekommen ihre Runde unmittelbar vor ihrer
eigenen, damit die Fundstellen des Berichts so lange stimmen. Die drei Befunde haben
dieselbe Form: **Mutationen, die ins Leere laufen.** Eine Mutation, die nichts rot macht,
sieht aus wie eine bestandene Prüfung und ist keine (R160). Zwei Fallzahlen sind gewachsen —
**18 statt 17** in Aufgabe 5, **15 statt 14** in Aufgabe 6 —, die Gesamtzahl damit auf
**856 statt 854**; eine ist gefallen: **sechs statt sieben** gemessene Mutationen in
Aufgabe 8. Neu sind **R213** und **R214**. Die Dateizahl **48** und die pgTAP-Zahl **814**
bleiben.

| # | Aufgabe | Was falsch war | Was jetzt dasteht |
| --- | --- | --- | --- |
| C1 | 5, Schritt 5 (f) | Mutation (f) („`if (gesperrt) return` entfernen") zeigte auf UI-Fall 14. Der prüft ausschliesslich, dass `gesperrt` ein `aria-busy` und **kein** `disabled` setzt; das Entfernen der Klickwache ändert an beiden Attributen nichts — die Mutation blieb grün, und die Wache war von keinem Fall gedeckt. | Neuer **UI-Fall 14a**: „Ein Tipp auf den Zeilenknopf ruft `beiStorno` **nicht**, solange `gesperrt` gesetzt ist", wörtlich vorgeschrieben samt Aufbau (offene Zeile, `darfStornieren`) und Vorbild `src/kasse/Bonbereich.dom.test.tsx:100-119`. (f) zeigt darauf. Neues **R213**: Wo ein Knopf gesperrt ohne `disabled` ist, bekommt die Wache im Handler ihren eigenen Fall — `aria-busy` ist eine Meldung, keine Sperre. Aufgabe 5 hat **18** Fälle. |
| C2 | 5, UI-Fall 16 + (l) | Mutation (l) („`beiStorno(zeile)` → `beiStorno(zeilen[0])`") trifft nur bei mehr als einer offenen Zeile; die Fallbeschreibung legte eine einzige nahe, und dann ist `zeilen[0]` genau diese Zeile — die Mutation die Identität. Nebenbei war sie die einzige des Plans, die `tsc` unter `noUncheckedIndexedAccess` ablehnt. | UI-Fall 16 rendert **zwei** offene Zeilen und tippt die **zweite** an; die Mutation steht als `beiStorno(zeilen[0] as Bonzeile)`. Neues **R214** trägt beide Gründe, den zweiten mit `tsconfig.app.json:31`. |
| C3 | 6 und 8 | Aufgabe 6 hatte dieselbe Lücke wie Aufgabe 5: UI-Fall 26 liest nur die zwei Attribute, und die **vier** `if (laeuft) return` des Dialogs waren von keiner Mutation gedeckt. Aufgabe 8 mutierte dieselbe Wache am falschen Ort — ihre (c) nahm die Wache in `oeffne` heraus und erwartete UI-Fall 56 rot — einen zweiten Tipp auf „Ja", den der Dialog abfängt und nicht `oeffne`. | Aufgabe 6 bekommt **UI-Fall 26a** — ein Tipp auf den Ja-Knopf in `laeuft` ruft `beiBestaetigen` nicht ein zweites Mal — und die neunte Mutation (i), ausdrücklich auf die Wache **am Ja-Knopf** beschränkt; Aufgabe 6 hat **15** Fälle. In Aufgabe 8 ist (c) ersatzlos gestrichen — **sechs** gemessene Mutationen —, der Buchstabe bleibt frei, und ein Absatz sagt, warum die Wache in `oeffne` trotzdem richtig ist (Verteidigung in der Tiefe gegen den Close-Watcher) und keinen eigenen Fall bekommt. |

### Vierte Runde: die Aufgaben 7 bis 9 gegen den Oberflächen-Planreview

Vor der vierten Welle ist der Rest desselben Berichts nachgezogen worden
(`.superpowers/sdd/2026-09-08-etappe-6-storno/planreview-ui.md`) — die Hälfte, die die
Aufgaben 7 bis 9 betrifft und deshalb bis hierher gewartet hat. Anders als die dritte Runde
lief diese gegen **gebauten Code**: `Bonliste`, `Stornodialog`, `typen.ts`, `saetze.ts`,
`src/data/bon.ts` und das Gerüst `Bons.tsx` liegen auf der Platte, und jeder Bezeichner der
neuen Vorschriften ist gegen sie geprüft. Zwei Befunde waren blockierend, und der schwerere
war eine Lücke, keine Falschheit: **Der Plan verdrahtete die beiden Bausteine nirgends** —
kein `<Bonliste`, kein `<Stornodialog` im ganzen Text. Neu sind **R215** bis **R218**. Die
Zahlen: **857** statt 856 Fälle — Aufgabe 6 hat nach der Nutzerentscheidung zu den beiden
gleichwertigen Knöpfen **16** statt 15 (UI-Fall 23a, Ruling R219 im Ledger). **48** Dateien
und **814** pgTAP bleiben. Zwei
Mutationszahlen sind gewachsen (Aufgabe 7: **elf** statt zehn, Aufgabe 9: **zehn** statt
neun), und **zwei Fälle sind umformuliert** — UI-Fall 71 und UI-Fall 46a, dazu UI-Fall 60
verschärft; alles ausdrücklich vermerkt und keine stille Änderung.

| # | Aufgabe | Was falsch war | Was jetzt dasteht |
| --- | --- | --- | --- |
| D1 | 7, 8, 9 | **Blockierend.** Kein `<Bonliste` und kein `<Stornodialog` im Plantext, also keine Brücke zwischen den Prop-Signaturen und den Funktionen der Seite: `beiBestaetigen: (b: boolean) => void` kann `schicke(bargeldZurueck, aktuellerVorgang)` nicht aufnehmen (TypeScript erlaubt weniger Parameter, nie mehr), `beiErneutSenden: () => void` hatte keine Quelle für `bargeldZurueck`, und `suche`/`gesperrt`/`beiStorno` waren nirgends vorgeschrieben. Acht UI-Fälle und vier Mutationen sassen auf Code, den niemand schrieb. | Aufgabe 7 schreibt das ganze `return` wörtlich vor — Suchreihe, beide Live-Regionen, `<Bonliste>` mit `suche` aus dem Leseweg und **zwei Platzhaltern samt Nachfolger im Kommentar**, „Weitere laden" an `haengtAn`. Aufgabe 8 schreibt `beiBestaetigen` und `beiErneutSenden` wörtlich vor (`bargeldZurueck` kommt aus dem Versuch `ohneAntwort`, die Kennung bleibt `vorgang.gegenbonId`), ersetzt die zwei Platzhalter und hängt `<Stornodialog>` als letztes Kind ein. Aufgabe 9 sagt, dass die Umbenennung `beiSchliessen` → `schliesse` den **Prop-Wert** mitzieht. |
| D2 | 8, Schritt 3 | **Blockierend.** `meldungRef.current?.focus()` stand im Rumpf von `verarbeiteAntwort` und lief damit im Mikrotask **vor** dem Commit; das Cleanup des `Dialog` (`:164-178`) gibt den Fokus danach an den auslösenden Knopf zurück, und den nimmt die Nachladung aus dem Baum. UI-Fall 54 wäre **auch mit dem Anker** rot geworden. | Neues **R217**: Der Anker ist ein **Effekt** (`useEffect(… , [versuch])`), weil React alle Cleanups vor allen Create-Funktionen ausführt. Form und Begründung wie `src/pages/Kasse.tsx:292-303`. Mutation 8(a) meint jetzt den Effekt; `useEffect` steht im *Consumes*. |
| D3 | 8, UI-Fall 50 + (d) | Ein `AbortSignal` trägt seine Zeitgrenze **nicht als lesbare Eigenschaft**, und `ZEITGRENZE_MS` stand ohne `export` — der Fall war nicht zusicherbar, die Mutation nicht messbar. | Neues **R218**: `export const ZEITGRENZE_MS = 15_000`, Test importiert sie, UI-Fall 50 prüft `instanceof AbortSignal` und `aborted === false` plus `expect(ZEITGRENZE_MS).toBe(15_000)` — die Hausform aus `Kasse.dom.test.tsx:453-455`. Mutation (d) ist „`= 15_000` → `= 1`". Der Abnahme-Grep bleibt. |
| D4 | 7, R186 + (a) | Die **Schlussfolgerung** (`[client]`) stimmte, die **Begründung** nicht: `useAsync` behält die Liste laut eigenem Kopfkommentar auch bei einem Wechsel der Abhängigkeiten (`:29-40`). Mutation (a) (`[client]` → `[client, leseweg]`) änderte damit kein beobachtbares Verhalten. | Die Kostenzeile nennt die zwei wahren Gründe: `useAsync.ts:36-40` verweigert dem ersten Aufrufer mit echter Abhängigkeit ausdrücklich das stillschweigende Erben, und mit dem Leseweg in der Liste wäre derselbe Klick zweimal angemeldet. Mutation (a) ist jetzt „`zustand.neuLaden()` aus `wechsle` entfernen" → UI-Fall 41. |
| D5 | 7, Schritt 3 | Das Suchfeld-Vorbild `Kacheln.tsx:174-195` zeigt ein **rohes** `<input type="search">`; wer es wörtlich übernimmt, bekommt ein Feld ohne `pruefe`, `fehler` und `onFehler` — UI-Fall 46a fiele um. | Die Vorbildtabelle trennt **Reihe** (`Kacheln.tsx:184-196`) und **Feld** (`Kategorien.tsx:552-559`, alle sechs Pflicht-Props), das `Ganzzahlfeld` steht wörtlich im vorgeschriebenen JSX, und die Zeile „Überschrift + Aktion" (`Kategorien.tsx:358-366`) ist dazugekommen. |
| D6 | 7, *Consumes* | `BONS_JE_SEITE` stand im Block, wird im vorgeschriebenen Code aber nie benutzt — unter `noUnusedLocals` ein TS6133, bei einer Abnahme, die `typecheck` ohne Ausgabe verlangt. Umgekehrt fehlten `ReactNode`, `ReactElement`, `useState`, `useRef` und `Kassenclient`, obwohl der Code sie nennt. | `BONS_JE_SEITE` ist gestrichen, ebenso `Bonzeile` und `Gegenbonhinweis` (beide werden hergeleitet, nie annotiert; `Bonzeile` kommt in Aufgabe 8 dazu). Die fünf fehlenden stehen mit ihrer Herkunft im Block — `ReactNode` ist die Zutat, ohne die R197s zwei reparierte Zeilen wieder scheitern. |
| D7 | 9, UI-Fall 71 (+ 60) | UI-Fall 71 („Ein **erfolgreicher** Leseweg lässt die `seitenmeldung` fallen") hatte **keinen Code, der ihn erfüllt**: `setSeitenmeldung(null)` wurde im ganzen Plan genau einmal gerufen. Die vom Bericht vorgeschlagene Reparatur — Löschung an der Anpassung beim Durchlaufwechsel — hätte **UI-Fall 60 mitgenommen**: Der SK018-Zweig ruft selbst `neuLaden()`, dessen Ankunft hebt `durchlaeufe` an, und die `ueberholt`-Meldung stünde einen Anstrich lang. | Neues **R216**: Die Meldung fällt bei einer **Handlung** (`oeffne`, `wechsle`), nie bei einer **Ankunft**. `setSeitenmeldung(null)` steht in `wechsle`; UI-Fall 71 heisst jetzt „ein **neuer** Leseweg", UI-Fall 60 verlangt zusätzlich, dass die Meldung **nach** der Ankunft der Liste noch steht. Neue Mutation 9(j) — **zehn** statt neun. Die Fallzahl bleibt 15. |
| D8 | 7, Schritt 1 + 5 (c)/(g) | Zwei Mutationen der Aufgabe 7 waren inert und aus der dritten Runde übrig geblieben (der Bericht hatte sie als 4b/4c geführt, geschlossen wurden dort nur die Aufgabe-5- und -6-Hälften): (c) `seiten.length` → `1` ist beim ersten „Weitere laden" die Identität, (g) `.at(-1)` → `.at(0)` ist bei einer Seite dasselbe Element. | (c) ist `ladeBonseite(client, 0)`, (g) ist `const weitereMoeglich = true` → UI-Fall 37. Dazu die fehlende Bedingung in Schritt 1: **Die Attrappe antwortet auf ihr zweites Argument** — ohne unterscheidbare Seiten misst UI-Fall 38 nichts und (c) wäre ein zweites Mal inert. |
| D9 | 7, Schritt 1 | `getByRole('alert')` ist auf dieser Seite mehrdeutig: die dauerhafte Region **und** der Prüfsatz des `Ganzzahlfeld` (`:116-123`). Die Hausform für Feldsätze wirft hier. | Neues **R215**: Live-Regionen über `aria-label`, Feldsätze über ihren Text. Dazu die zwei anderen Fallen desselben Schritts (Attrappe je Seite, `fireEvent.change` liefert auf `Ganzzahlfeld` den rohen Text) und in Aufgabe 8 vier weitere (Spion vor dem Rendern, Fokusrückgabe auf `document.activeElement`, `neuLaden` wird vorgemerkt, jsdom braucht keinen Polyfill). |
| D10 | 7, UI-Fall 46a + (k) | Die Verdrahtung aus D1 brachte mit `sucheStarten` einen **zweiten** Weg zum Prüfsatz mit: Ein Tipp auf „Suchen" mit unlesbarer Eingabe geht **nicht** über `pruefe`, sondern über eine eigene Wache. Kein Fall erreichte sie, keine Mutation traf sie — genau die Lücke, die R213 für Klickwachen schliesst. | UI-Fall 46a misst **beide** Wege im selben Fall (derselbe Satz, zwei Auslöser; die Fallzahl bleibt 17), und die elfte Mutation (k) legt `setSuchfehler(SUCHFELD_PRUEFSATZ)` in `sucheStarten` auf `null`. Aufgabe 7 hat **elf** Mutationen. Dazu ein Satz am Platzhalter: `beiStorno={(zeile) => {}}` bräche an `noUnusedParameters` (`tsconfig.app.json:30`). |

---

## Nachtrag nach der Umsetzung

Bleibt bis zum Ende der Etappe leer. Hält danach fest, wo die Umsetzung den **Plan**
überstimmt hat: falsche Dateinamen, unerfüllbare Abnahmeformeln, Bezeichner, die es nicht
gab, untaugliche Testhelfer, gebrochene Hausregeln, und die Mutationsbilanz gegen das, was
hier vorgesehen war.
