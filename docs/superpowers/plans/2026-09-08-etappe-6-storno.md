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
| 3 | Datenschicht | `src/data/bon.ts` (+Test) | nach 1 und 2, parallel zu 4 |
| 4 | Route und Navigation | `src/App.tsx`, `src/components/Shell.tsx` (+Test) | nach 1, parallel zu 3 |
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
```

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

Erwartet: **8 Fälle rot**, alle mit `Failed to resolve import "./zeilenzustand"`.
Die Zahl **8** gehört in den Bericht.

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
und 3, alle ohne `grant` an `authenticated` ausser den beiden ersten.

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

Datei `supabase/tests/160_rpc_bon_stornieren.sql`. Aufbau wie
`supabase/tests/150_rpc_bestand_korrigieren.sql`: `begin`, `select plan(N)`, die Fälle,
`select * from finish()`, `rollback`. Deutsche Testbeschreibungen, umlautfreie Kommentare.

Die Fälle, mit ihrer Zahl — **34 Zusicherungen**:

| # | Fall | Zusicherung |
| --- | --- | --- |
| 1 | Die Funktion existiert mit vier Parametern | `has_function` |
| 2 | Sie ist `security definer` | `is_definer` |
| 3 | `anon` hat kein `execute` | `function_privs_are` |
| 4 | `authenticated` hat `execute` | `function_privs_are` |
| 5 | Kein Profil → SK001 | `throws_ok` |
| 6 | Rolle `benutzer` → SK002 | `throws_ok` |
| 7 | Rolle `verwalter` kommt durch | `lives_ok` |
| 8 | Rolle `admin` kommt durch | `lives_ok` |
| 9–11 | `p_gegenbon_id`, `p_bon_id`, `p_bargeld_zurueck` je NULL → SK014 | `throws_ok` |
| 12 | `p_storniert_am` NULL → SK030 | `throws_ok` |
| 13 | Zeitpunkt 10 min voraus → SK030 | `throws_ok` |
| 14 | Zeitpunkt 8 Tage zurück → SK030 | `throws_ok` |
| 15 | Unbekannter Bon → SK019 | `throws_ok` |
| 16 | Ein Gegenbon als Ziel → SK019 | `throws_ok` |
| 17 | Zweite Kennung gegen dasselbe Original → SK018 | `throws_ok` |
| 18 | `p_gegenbon_id = p_bon_id` → SK014 | `throws_ok` |
| 19 | `p_gegenbon_id` benennt einen fremden, gewöhnlichen Bon → SK014 | `throws_ok` |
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
| 34 | `update` auf den Gegenbon → SK090 | `throws_ok` |

**Fall 33 ist die Zusicherung, die ein Detail nicht herausrechnet:** Sie belegt, dass der
Wiederholungsfall nicht erneut geprüft wird. Ein Vergleich, der nur `bereits_gebucht`
prüft, sähe eine stillschweigend geänderte Buchung nicht.

- [ ] **Schritt 4: Rot laufen lassen und die Zahl berichten.**

```bash
npm run test:db 2>&1 | tail -20
```

Erwartet: Die Datei scheitert; **alle 34** neuen Zusicherungen rot, Gesamtzahl weiterhin
778 grün plus 34 rot. Der häufigste Grund ist `function public.bon_stornieren(...) does not
exist` (42883). **Notiere die Zahl 34.**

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
unverändert —, und **genau einer** Änderung: In der `raise exception`-Zeile wird das gerade
Schlusszeichen nach `%` durch `"` ersetzt. Danach den `comment on function` und das
`revoke all` aus derselben Quelle mit übernehmen.

Nachweis:

```bash
grep -n 'ist zum Verkaufszeitpunkt kein Preis' supabase/migrations/20260908010000_rpc_bon_stornieren.sql
```

Erwartet: genau **eine** Zeile, und sie enthält `„%"` — nicht `„%"`.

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

```bash
npm run db:abgleich
```

Erwartet: keine Abweichung zwischen Migrationen und dem Stand in dev.

- [ ] **Schritt 10: Mutationen messen.**

Je Mutation die Migration ändern, `npm run db:push` **und** `npm run test:db` fahren, die
rote Zahl notieren, **zurücknehmen und erneut schieben**. Erst einchecken, dann mutieren
(R163).

| # | Mutation | erwartet rot |
| --- | --- | --- |
| a | in Schritt 3 die Zusatzprüfung `storniert_bon_id is distinct from p_bon_id` entfernen | Fälle 18 und 19 |
| b | in Schritt 10 `- v_pos.menge` → `v_pos.menge` bei der **Position** | Fall 25 (und die aufgeschobene Summenbedingung) |
| c | in Schritt 10 `v_pos.menge` → `- v_pos.menge` bei der **Bewegung** | Fälle 27 und 28 |
| d | in Schritt 10 `v_profil_id` → `v_original.nutzer_id` bei der Bewegung | Fall 30 |
| e | in Schritt 9 `p_gegenbon_id` → `p_bon_id` als Beleg der Bewegung | Fall 29 |
| f | den NULL-Ast in Schritt 4 entfernen | Fall 12 |
| g | `v_rolle < 'verwalter'` → `v_rolle < 'admin'` | Fall 7 |
| h | in Schritt 7 den `id`-Vergleich entfernen (immer SK018) | Fall 31 |
| i | `- v_original.summe_cent` → `v_original.summe_cent` | Fall 20 |

Neun Mutationen, neun rote Läufe. **Nach jeder Mutation die Migration zurücknehmen und
`db:push` erneut fahren**, sonst arbeitet die nächste Mutation auf einem kaputten Stand.

- [ ] **Schritt 11: Commits.**

```bash
git add supabase/tests/160_rpc_bon_stornieren.sql
git commit -m "test(db): assert the storno contract before it exists"

git add supabase/migrations/20260908010000_rpc_bon_stornieren.sql
git commit -m "feat(db): add public.bon_stornieren and repair the SK021 quote"
```

**Abnahme:**

- `npm run test:db` → **812** grün (vorher 778 grün + 34 rot). Beide Zahlen im Bericht.
- Neun Mutationen, jede mit roter Zahl und dem Namen des roten Falls.
- `npm run db:abgleich` ohne Abweichung.
- `grep -c 'raise exception' supabase/migrations/20260908010000_rpc_bon_stornieren.sql` →
  **11** (SK001, SK002, SK014 ×3, SK030 ×3, SK019 ×2, SK018, SK017 — plus die eine aus der
  SK021-Reparatur ergibt **12**; prüfe die Zahl gegen deinen tatsächlichen Text und nenne
  sie im Bericht).
- `grep -c "set search_path = ''" supabase/migrations/20260908010000_rpc_bon_stornieren.sql`
  → **2** (die neue Funktion und die reparierte).
- `grep -n 'revoke all on function public.bon_stornieren' …` → genau eine Zeile.
- Kein `€`, kein `toFixed`, keine Umlaute in SQL-Bezeichnern.

---
## Aufgabe 3: Datenschicht — `src/data/bon.ts`

**Befund** (Entwurf „Was der Client liest", „Datenschicht"): `grep -rn "from('bon" src/`
liefert null Treffer. `kassiereBon` ist der einzige Berührungspunkt der Anwendung mit
`public.bon`, und er schreibt nur. Die Leseseite entsteht von Grund auf.

**RULING R181:** Die Messung der **einen** Einbettung (`bon!bon_storniert_bon_id_fkey` in
der Rückrichtung) fällt aus dieser Aufgabe heraus und wandert in die Handabnahme
(Aufgabe 12). Der Grund ist praktisch: In `.env.local` liegt nur der veröffentlichbare
Schlüssel, und `anon` hat auf `bon` kein Leserecht — eine Messung von der Kommandozeile
träfe die Rechteschranke, bevor sie die Einbettung träfe, und ihr Ergebnis wäre nicht
eindeutig. Gebaut wird deshalb der **Zweischritt**, der sicher ist. *Kostet, wenn falsch:*
Eine Einbettung, die in die falsche Richtung auflöst, liefert stillschweigend das Original
statt des Gegenbons — und die Liste zeigte jeden stornierten Bon als offen.

**Files:**
- Create: `src/data/bon.ts`
- Create: `src/data/bon.test.ts`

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

Datei `src/data/bon.test.ts`. Der Aufbau folgt `src/data/kasse.test.ts`: eine
Client-Attrappe, die `from(...).select(...).order(...).range(...)` und `rpc(...)` als
Kette anbietet und die zuletzt gestellte Anfrage festhält. **Vierzehn Fälle:**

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

Fall 4 ist die Zusicherung, die ein Detail **nicht** herausrechnet: Ein Vergleich der
ganzen Spaltenliste würde `einstandspreis_cent` mit abdecken — aber nur solange, wie
jemand die Liste nicht „aufräumt". Der eigene Fall benennt die Spalte.

Fall 11 gehört dazu, weil der Zweischritt zwei Fehlerquellen hat und die zweite leicht
vergessen wird.

- [ ] **Schritt 2: Rot laufen lassen.**

```bash
npx vitest run src/data/bon.test.ts
```

Erwartet: **14 Fälle rot**, `Failed to resolve import "./bon"`. Zahl in den Bericht.

- [ ] **Schritt 3: `src/data/bon.ts` schreiben.**

```ts
import type { SupabaseClient } from '@supabase/supabase-js'

import type {
  Bonposition,
  Bonseite,
  Bonzeile,
  Gegenbonhinweis,
  Stornoantwort,
  Stornoauftrag,
} from '../bons/typen'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'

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

type Bonclient = SupabaseClient<Database>

/**
 * einstandspreis_cent fehlt ABSICHTLICH. Die Spalte ist fuer authenticated
 * nicht vergeben (20260903030000_bon.sql:477-487), damit eine Tresenkraft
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
  client: Bonclient,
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

async function zuBonseite(client: Bonclient, roh: BonzeileRoh[], voll: boolean): Promise<Bonseite> {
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
export async function ladeBonseite(client: Bonclient, seite: number): Promise<Bonseite> {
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
export async function sucheBonNachNummer(client: Bonclient, nummer: number): Promise<Bonseite> {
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
  client: Bonclient,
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
| a | `einstandspreis_cent` in `BONZEILE_SPALTEN` aufnehmen | Fall 4 |
| b | `ascending: false` → `true` bei `kassiert_am` | Fall 2 |
| c | die zweite `.order('id', …)` entfernen | Fall 2 |
| d | `von + BONS_JE_SEITE - 1` → `von + BONS_JE_SEITE` | Fall 3 |
| e | `roh.length === BONS_JE_SEITE` → `>= 1` | Fall 8 |
| f | in `ladeGegenbons` den Frühausstieg bei leerer Liste entfernen | Fall 6 |
| g | in `ladeGegenbons` das `throw zuAppError` entfernen | Fall 11 |
| h | in `storniereBon` `.abortSignal(signal)` entfernen | Fall 13 |
| i | `p_bargeld_zurueck` → `p_bargeldzurueck` | Fall 13 |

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
- `grep -c 'einstandspreis' src/data/bon.ts` → **0**.
- `grep -c "from('bon" src/data/bon.ts` → **3** (zwei Leser plus die Gegenbon-Abfrage).
- `grep -rn 'supabase\.' src/data/bon.ts` → **keine Ausgabe** (der Client wird übergeben).
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---

## Aufgabe 4: Route und Navigation

**Befund** (Entwurf „Oberfläche", Route und Navigation): `src/App.tsx:71-79` führt den
Verwalterblock mit vier Routen. `src/components/Shell.tsx:60-65` führt
`VERWALTUNGSPUNKTE` mit vier Objekten; `Shell.tsx:153` begründet die seitlich schiebbare
Einzeile mit „Sechs Punkte brechen am Handy auf zwei Zeilen und kosten damit 101 statt
53 px". `src/components/Shell.dom.test.tsx:89` hält dieselbe Vierer-Liste und prüft sie in
**drei** Fällen mit `toEqual`.

**RULING R182:** Die drei roten Fälle in `Shell.dom.test.tsx` werden **nicht** vorher
angepasst. Sie werden erst rot gemacht, gezählt und dann nachgezogen. *Kostet, wenn falsch:*
Wer die Erwartung zuerst ändert, hat keinen Beleg mehr dafür, dass der Punkt überhaupt
angekommen ist — die Fälle wären grün, ob mit oder ohne Eintrag.

**Files:**
- Modify: `src/components/Shell.tsx:60-65` (ein Objekt), `:153` (die Zahl im Kommentar)
- Modify: `src/components/Shell.dom.test.tsx:89` (die Liste) und der Fall zur Rollenwache
- Modify: `src/App.tsx` (ein Import, eine Route)

**Interfaces:**

*Consumes:* nichts aus dieser Etappe — die Seite `Bons` entsteht erst in Aufgabe 7. Damit
`App.tsx` übersetzt, legt **diese** Aufgabe eine minimale Seite an, die Aufgabe 7 ersetzt:

*Produces:*

```tsx
// src/pages/verwaltung/Bons.tsx — Geruest, Aufgabe 7 fuellt es
export function Bons({ client }: { client: Kassenclient }): ReactElement
```

### Schritte

- [ ] **Schritt 1: Rot machen und zählen.**

Erst den Navigationspunkt eintragen, dann messen — die Reihenfolge ist der Beleg.

In `src/components/Shell.tsx`, `VERWALTUNGSPUNKTE` um einen fünften Eintrag ergänzen:

```tsx
  { zu: '/verwaltung/bons', text: 'Bons' },
```

Dann:

```bash
npx vitest run src/components/Shell.dom.test.tsx
```

Erwartet: **3 Fälle rot**, jeder mit einem `toEqual`-Unterschied, der `'Bons'` als
zusätzliches Element zeigt. Zahl in den Bericht.

- [ ] **Schritt 2: Die Erwartung nachziehen.**

In `src/components/Shell.dom.test.tsx:89`:

```ts
const VERWALTUNGSPUNKTE = ['Artikel', 'Kategorien', 'Lieferanten', 'Zählung', 'Bons']
```

- [ ] **Schritt 3: Einen Fall ergänzen, der die Rollenwache am neuen Punkt belegt.**

```tsx
it('zeigt „Bons" der Rolle benutzer nicht', () => {
  rendere({ rolle: 'benutzer' })
  expect(screen.queryByRole('link', { name: 'Bons' })).toBeNull()
})
```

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
| a | den fünften Eintrag aus `VERWALTUNGSPUNKTE` entfernen | die drei `toEqual`-Fälle |
| b | `{ zu: '/verwaltung/bons', text: 'Bons' }` nach `ALLE_PUNKTE` verschieben | der neue Rollenfall |
| c | `text: 'Bons'` → `text: 'Bon'` | die drei `toEqual`-Fälle |

Drei Mutationen, drei rote Läufe.

- [ ] **Schritt 9: Commits.**

```bash
git add src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(shell): add the Bons entry to the management navigation"

git add src/pages/verwaltung/Bons.tsx src/App.tsx
git commit -m "feat(bons): add the guarded /verwaltung/bons route with a stub page"
```

**Abnahme:**

- `npx vitest run src/components/Shell.dom.test.tsx` → alle grün, Fallzahl **+1**
  gegenüber vorher; die 3 roten aus Schritt 1 im Bericht.
- Drei Mutationen mit roter Zahl.
- `grep -c 'verwaltung/bons' src/App.tsx src/components/Shell.tsx` → je **1**.
- `grep -n 'Sieben Punkte' src/components/Shell.tsx` → eine Zeile.
- `npm run typecheck` ohne Ausgabe; `npm run lint 2>&1 | grep -c '^src/'` = `0`.

---
<!-- WEITERE-AUFGABEN -->
