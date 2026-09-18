# Etappe 16 — Navigation gruppieren und Hilfeseite: Implementierungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die 14 Punkte der Hauptnavigation stehen in drei Gruppen; unter 48rem
liegt die ganze Leiste hinter einem Knopf „Menü", und die Kasse bekommt die
Höhe der Leiste zurück. Ein 15. Punkt „Hilfe" führt auf eine Seite, die jede
Funktion rollengerecht erklärt.

**Architecture:** Eine Liste in `src/lib/navigation.ts` trägt Reihenfolge,
Pfade, Beschriftungen und Mindestrollen — Shell und Hilfeseite lesen dieselbe.
Ein Aufklapp-Baustein (`Aufklappknopf` + `useAufklapper`) trägt beide
Aufklappstellen: den Menü-Knopf in der Kopfzeile und die drei Gruppenknöpfe.
Die Gruppenlisten schalten über das **Attribut** `hidden`, das Menüfeld über
**Klassen** — der Unterschied ist gemessen und in der Spec begründet (R1). Kein
`matchMedia`, keine Breitenweiche in JavaScript.

**Tech Stack:** React 19 + TypeScript strict, react-router 8, Tailwind v4
(Breakpoint `md:` = 48rem, ohne Überschreibung in `index.css`), Vitest 4 mit
zwei Projekten (`logik` = node, `komponenten` = jsdom für `*.dom.test.tsx`),
oxlint.

**Spec:** `docs/superpowers/specs/2026-09-18-etappe-16-navigation-hilfe-design.md`
(R1–R7, am 18.09.2026 vom Nutzer freigegeben). Verbindliche
Anforderungsquelle: `spezifikation_scheunenkasse.md`, künftig Version 2.3 mit
Abschnitt 4.8 (F-70, F-71); dazu N-01, N-15, F-04 und die Rückfrage aus
Etappe 5 (R144/R152).

**Keine Datenbank, keine Migration, kein neuer Fehlercode.** SK118 bleibt frei.
Der Merge ist das Deployment.

## Global Constraints

Diese Regeln gelten für **jede** Aufgabe dieses Plans. Sie stammen aus
`CLAUDE.md`, der Spezifikation und dem freigegebenen Entwurf.

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren; Englisch
  in Bezeichnern, Dateinamen, Commit-Nachrichten und PR-Titeln.
- **Umlaute nur dort, wo jemand liest.** Jeder Satz am Bildschirm und jede
  Markdown-Prosa im Repository wird richtiges Deutsch („prüfen", nicht
  „pruefen"). **Codekommentare bleiben umlautfrei** — `npm run text:umlaute`
  prüft genau diese Grenze und läuft in der CI. Ausgenommen ist das **Zitat
  eines Bildschirmsatzes** im Kommentar; es bleibt, wie es am Bildschirm steht.
- **Anführungszeichen:** Jeder Bildschirmsatz schliesst mit dem richtigen
  Zeichen („…"), nicht mit einem geraden. In Repository-Prosa und in
  Codekommentaren ist das gerade Zeichen zugelassen. Diese Etappe schreibt
  **viel** Bildschirmprosa (die Hilfe) — Aufgabe 10 prüft das ausdrücklich.
- **Schichtung:** `src/hilfe/` importiert `components/` und `lib/`, nie
  `pages/`, `data/` oder `auth/`. `src/lib/` importiert **kein** `auth/` —
  deshalb nimmt `sichtbareNavigation` ein Prädikat entgegen und `Rolle` kommt
  in `navigation.ts` aus `lib/database.types`, nicht aus `data/nutzerProfil`.
  `components/` darf `auth/` importieren (Shell tut es heute schon).
- **Umschalter-Regel:** wechselnder Name XOR `aria-pressed` — nie beides. Die
  Aufklappknöpfe tragen **keines von beidem**: konstante Beschriftung plus
  `aria-expanded` und `aria-controls`.
- **Kein Icon-Pack.** Inline-SVG nach der Bauform von
  `src/components/Augensymbol.tsx`: 20 px, Raster `0 0 24 24`, `currentColor`,
  `strokeWidth 2`, runde Enden, `aria-hidden="true"`.
- **Nur semantische Tokens** aus `src/index.css` (`bg-flaeche`, `bg-flaeche-2`,
  `border-rand`, `text-text`, `text-text-schwach`, `bg-primaer`,
  `text-primaer-text`, `rounded-kachel`, `min-h-touch`). **Keine Änderung an
  `index.css`.** Breakpoint ist `md:` (48rem), nicht `sm:`.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion; jede Liste hat
  einen Leerzustand mit Satz.
- **N-15:** Ein Weg, den die Oberfläche anbietet, steht dauerhaft. Alle Wege
  bleiben in der Navigation erreichbar — das Gruppieren nimmt keinen weg.
- **Die Navigationssperre (R144/R152) überlebt unverändert:** Jeder Link läuft
  durch `beiPunkt`; der bereits aktive Punkt bleibt von der Rückfrage
  ausgenommen; **Öffnen von Menü oder Gruppe ist keine Navigation**; nach jeder
  Navigation und nach „Trotzdem verlassen" schliessen Menü und Gruppe; während
  der Rückfrage bleiben sie offen.
- **Test zuerst.** Je Aufgabe: Probe schreiben, rot messen, Code, grün messen.
  Vor jedem Commit: `npm run typecheck && npm run lint && npm run text:umlaute`.
- **Ein Commit je Aufgabe**, Conventional Commits, mit der Zeile
  `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`.

## Die zwei gemessenen Befunde, auf denen der Bau steht

Am 18.09.2026 in diesem Arbeitsstand nachgemessen:

1. `node_modules/tailwindcss/preflight.css:396-398` (Tailwind 4.3.3) setzt
   `[hidden]:where(:not([hidden='until-found'])) { display: none !important }`
   in `@layer base`. **Keine Utility hebt das auf**, auch keine mit `md:`.
   → Attribut nur für die Gruppenlisten (auf jeder Breite zu), Klassen für das
   Menüfeld (ab 48rem immer sichtbar).
2. `node_modules/@testing-library/dom/dist/role-helpers.js:34` (Version 10.4.1)
   prüft `element.hidden === true` **vor** `getComputedStyle`. → Eine per
   Attribut geschlossene Gruppe ist in jsdom ehrlich unsichtbar; eine per
   Klasse verborgene Fläche ist es nicht, weil jsdom kein Layout rechnet und
   Tailwind nicht kennt.

Beide Befunde dürfen **nicht** durch eine Abkürzung ausgehebelt werden: kein
`matchMedia`, kein zweiter Baum je Breite, kein `style={{display}}`.

## Dateien

| Datei | Verantwortung |
| --- | --- |
| `src/lib/navigation.ts` (neu) | Typen, `NAVIGATION`, `sichtbareNavigation`, `istUnter`, `alleMenuepunkte` |
| `src/lib/navigation.test.ts` (neu) | Proben dazu (Projekt `logik`) |
| `src/components/useAufklapper.ts` (neu) | Escape, Fokusrückgabe, Klick ausserhalb, `feldId` |
| `src/components/Aufklappknopf.tsx` (neu) | `<button aria-expanded aria-controls>` mit Symbol |
| `src/components/Menuesymbol.tsx` (neu) | Hamburger / X |
| `src/components/Pfeilsymbol.tsx` (neu) | Winkel unten / oben |
| `src/components/Aufklapper.dom.test.tsx` (neu) | Proben zu Knopf und Hook |
| `src/components/Navigationspunkt.tsx` (neu) | der heutige `NavLink`, unverändert in Klassen und Verhalten |
| `src/components/Navigationsgruppe.tsx` (neu) | Gruppenknopf plus Liste |
| `src/components/Shell.tsx` (ändern) | Zustand, Kopfbereich, Menü-Knopf, `<nav>`, Iteration |
| `src/components/Shell.dom.test.tsx` (ändern) | Bestand anpassen, zwei neue `describe` |
| `src/hilfe/inhalt.tsx` (neu) | `EINSTIEG`, `GLOSSAR`, `HILFE` |
| `src/hilfe/inhalt.test.tsx` (neu) | Konsistenz gegen `NAVIGATION` (Projekt `logik`) |
| `src/hilfe/Hilfeabschnitt.tsx` (neu) | `<section>` mit `<h2>` und vier `<h3>`-Blöcken |
| `src/pages/Hilfe.tsx` (neu) | Rollenfilter, Inhaltsliste, Anker, Glossar |
| `src/pages/Hilfe.dom.test.tsx` (neu) | Proben der Seite |
| `src/App.tsx` (ändern) | Route `/hilfe` |
| `spezifikation_scheunenkasse.md` (ändern) | Version 2.3, Abschnitt 4.8, F-70, F-71 |
| `CLAUDE.md` (ändern) | Schichtungsabsatz `src/hilfe/` |
| `docs/verfahrensdokumentation.md` (ändern) | Kapitel 2, Fassung 0.1.3 |
| `docs/superpowers/specs/2026-09-18-…-design.md` (ändern) | Messergebnisse aus Aufgabe 12 |
| `ae_localdocs/handabnahme-etappe-16.md` (neu, ungetrackt) | Messprotokoll |

---

## Task 3: Spezifikation 2.3 — Abschnitt 4.8 mit F-70 und F-71

Die Spezifikation ist die verbindliche Anforderungsquelle, und sie hat bis
heute **keinen** Abschnitt zur Navigation. Sie geht dem Bau voraus, nicht
umgekehrt: Wer erst baut und dann die Spec nachzieht, schreibt auf, was
herauskam, statt zu entscheiden, was gelten soll.

**Files:**
- Modify: `spezifikation_scheunenkasse.md`

**Interfaces:**
- Consumes: nichts.
- Produces: F-70 und F-71 als Bezugspunkt für jeden Kommentar und jede
  Testbegründung der folgenden Aufgaben.

- [ ] **Step 1: Kopf und Änderungszeile**

Zeile 3 `Version 2.2` → `Version 2.3`. `Stand: 18.09.2026` bleibt. **Vor** der
Zeile „Änderung 2.2:" eine neue Zeile einfügen:

```
Änderung 2.3: Etappe 16, Navigation und Hilfe. Neuer Abschnitt 4.8 mit F-70 und F-71. Die Hauptnavigation stand bis hierher in keiner Anforderung; sie ist mit jeder Etappe um einen Punkt gewachsen und trug zuletzt 14, die am Handy nur durch Wischen erreichbar waren. F-70 legt die Gruppierung fest (Kasse, Bestand, Abschluss direkt; Stammdaten, Lager, Berichte als Gruppen; Nutzer und Hilfe direkt) und die zwei Breiten: unter 48rem hinter einem Menü, ab 48rem als eine Zeile. F-71 nimmt die Hilfeseite auf — je Menüpunkt ein Abschnitt aus Wozu, Wer darf, So geht es und Worauf achten, rollengefiltert aus derselben Liste, aus der die Navigation entsteht, dazu ein Begriffsverzeichnis. Die Rückfrage vor dem Verlassen der Kasse gilt unverändert an jedem Punkt; Öffnen von Menü oder Gruppe ist keine Navigation. Keine Datenbankänderung, kein neuer Fehlercode.
```

- [ ] **Step 2: Abschnitt 4.8 einfügen**

Zwischen dem F-69-Absatz (Zeile 175) und `## 5. Nicht-funktionale
Anforderungen` (Zeile 177):

```markdown
### 4.8 Navigation und Hilfe

Die Hauptnavigation führt jeden Weg der Anwendung und ist selbst kein
Sicherheitsmerkmal: Was sie zeigt, richtet sich nach der Rolle, was sie
erlaubt, entscheiden RLS und die Guards der Datenbank (Abschnitt 3).

- F-70: Gruppierte Navigation. Drei Punkte stehen direkt und für jede
  angemeldete Person: Kasse, Bestand, Abschluss. Danach drei Gruppen mit
  fester Zuordnung — **Stammdaten** (Artikel, Kategorien, Lieferanten,
  Preislisten), **Lager** (Einkauf, Zählung, Inventur), **Berichte**
  (Auswertungen, Monatsabschluss, Bons) —, danach Nutzer (nur Admin) und
  Hilfe. Die Sichtbarkeit richtet sich je Punkt nach einer Mindestrolle; eine
  Gruppe, von der kein Punkt sichtbar ist, erscheint nicht. Eine Gruppe klappt
  auf Tipp auf und zeigt ihre Punkte; es ist höchstens eine Gruppe zugleich
  offen. Unter 48rem liegt die Navigation hinter einem Knopf mit konstanter
  Beschriftung, ab 48rem steht sie als eine Zeile. Die Rückfrage vor dem
  Verlassen der Kasse (N-04, Etappe 5) gilt an jedem Punkt; das Öffnen von
  Menü oder Gruppe ist keine Navigation und löst keine Rückfrage aus. Die
  Sichtbarkeit bleibt Bequemlichkeit und keine Grenze (Abschnitt 3).
- F-71: Hilfeseite. Unter `/hilfe` steht für jede angemeldete Rolle eine
  Anleitung: ein Einstieg (Zweck der Anwendung, Anmeldung und
  Passwortrücksetzung, die drei Rollen), eine Inhaltsliste, je Menüpunkt ein
  Abschnitt aus **Wozu**, **Wer darf**, **So geht es** und **Worauf achten**,
  dazu ein Begriffsverzeichnis. Die Seite zeigt nur Abschnitte zu Punkten, die
  die Rolle in der Navigation sieht; Rolle und Reihenfolge stammen aus
  derselben Liste wie die Navigation. Die Hilfe beschreibt ausschliesslich,
  was die Anwendung hat — kein Vorgriff auf Geplantes.
```

- [ ] **Step 3: Verifikation**

```sh
npm run text:umlaute && npm run vd:abgleich
```

`vd:abgleich` vergleicht Buchungstabellen, Lückenverweise und Fragenkatalog —
keines davon ist betroffen, der Griff muss grün bleiben. Er läuft hier, weil
diese Aufgabe Dokumentation anfasst und ein rotes Ergebnis dann sofort dieser
Änderung zuzuordnen ist.

- [ ] **Step 4: Commit**

```sh
git add spezifikation_scheunenkasse.md
git commit -m "docs(spec): 2.3 adds F-70 grouped navigation and F-71 help page"
```

---

## Task 4: `src/lib/navigation.ts` — die eine Quelle der Menüordnung

**Files:**
- Create: `src/lib/navigation.ts`
- Create: `src/lib/navigation.test.ts`

**Interfaces:**
- Consumes: `Database['public']['Enums']['rolle']` aus `src/lib/database.types`.
- Produces: `Punktkennung`, `Gruppenkennung`, `Menuepunkt`, `Menuegruppe`,
  `Navigationseintrag`, `NAVIGATION`, `sichtbareNavigation(darf)`,
  `istUnter(pathname, zu)`, `alleMenuepunkte(eintraege?)`.

`src/lib/**` liegt in der Abdeckungsliste (`vitest.config.ts:49`). Der Test
deckt jede Funktion und jeden Zweig.

- [ ] **Step 1: Die Proben schreiben (rot)**

`src/lib/navigation.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  alleMenuepunkte,
  istUnter,
  NAVIGATION,
  sichtbareNavigation,
  type Rolle,
} from './navigation'

/**
 * Das Praedikat, das die Shell und die Hilfeseite uebergeben, hier als
 * Testdoppel: dieselbe Ordnung wie hatMindestensRolle, ohne src/auth/ zu
 * importieren — src/lib/ darf das nicht, und der Test misst lib.
 */
const RANG: Record<Rolle, number> = { benutzer: 0, verwalter: 1, admin: 2 }
const darfAls = (rolle: Rolle | null) => (ab: Rolle) =>
  rolle !== null && RANG[rolle] >= RANG[ab]

describe('sichtbareNavigation', () => {
  it('zeigt Punkte ohne Mindestrolle jedem, auch ohne Profil', () => {
    const ohneProfil = sichtbareNavigation(darfAls(null))

    expect(ohneProfil.map((eintrag) => eintrag.kennung)).toEqual([
      'kasse',
      'bestand',
      'abschluss',
      'hilfe',
    ])
  })

  it('streicht eine Gruppe, deren Punkte alle wegfallen', () => {
    const alsBenutzer = sichtbareNavigation(darfAls('benutzer'))

    expect(alsBenutzer.some((eintrag) => eintrag.art === 'gruppe')).toBe(false)
  })

  it('behaelt eine Gruppe mit einem verbleibenden Punkt', () => {
    // Die Gegenprobe zum Fall darueber: Ohne sie waere "streicht Gruppen"
    // auch dann gruen, wenn der Filter JEDE Gruppe striche.
    const alsVerwalterin = sichtbareNavigation(darfAls('verwalter'))
    const gruppen = alsVerwalterin.filter((eintrag) => eintrag.art === 'gruppe')

    expect(gruppen.map((gruppe) => gruppe.kennung)).toEqual([
      'stammdaten',
      'lager',
      'berichte',
    ])
    expect(gruppen[0].punkte.map((punkt) => punkt.kennung)).toEqual([
      'artikel',
      'kategorien',
      'lieferanten',
      'preislisten',
    ])
  })

  it('zeigt „Nutzer" erst der Adminin, und dann vor der Hilfe', () => {
    const alsVerwalterin = alleMenuepunkte(sichtbareNavigation(darfAls('verwalter')))
    const alsAdminin = alleMenuepunkte(sichtbareNavigation(darfAls('admin')))

    expect(alsVerwalterin.some((punkt) => punkt.kennung === 'nutzer')).toBe(false)
    expect(alsAdminin.map((punkt) => punkt.kennung).slice(-2)).toEqual(['nutzer', 'hilfe'])
  })

  it('gibt NAVIGATION nicht heraus und aendert sie nicht', () => {
    // Die gefilterte Gruppe ist eine KOPIE. Gaebe sichtbareNavigation die
    // Gruppe aus NAVIGATION zurueck und schriebe `punkte` darin, verloere die
    // naechste Benutzerin am selben Geraet die Punkte fuer immer.
    const vorher = NAVIGATION.flatMap((eintrag) =>
      eintrag.art === 'gruppe' ? eintrag.punkte.map((punkt) => punkt.kennung) : [],
    )
    sichtbareNavigation(darfAls('benutzer'))

    expect(
      NAVIGATION.flatMap((eintrag) =>
        eintrag.art === 'gruppe' ? eintrag.punkte.map((punkt) => punkt.kennung) : [],
      ),
    ).toEqual(vorher)
  })
})

describe('NAVIGATION', () => {
  it('fuehrt jeden Pfad und jede Kennung genau einmal', () => {
    const punkte = alleMenuepunkte()
    const pfade = punkte.map((punkt) => punkt.zu)
    const kennungen = punkte.map((punkt) => punkt.kennung)

    expect(new Set(pfade).size).toBe(pfade.length)
    expect(new Set(kennungen).size).toBe(kennungen.length)
    // Die Kennung ist zugleich der Sprunganker der Hilfe: Zwei gleiche waeren
    // zwei Elemente mit derselben id.
    expect(punkte).toHaveLength(15)
  })

  it('traegt an jedem Verwaltungspunkt eine ausdrueckliche Mindestrolle', () => {
    // Ausdruecklich und nicht implizit: In einer gemeinsamen Liste muss ein
    // fehlendes `ab` "fuer alle" heissen. Ohne diesen Fall koennte ein
    // vergessenes `ab` einen Verwaltungspunkt an den Tresen stellen.
    const ohneRolle = alleMenuepunkte()
      .filter((punkt) => punkt.ab === undefined)
      .map((punkt) => punkt.kennung)

    expect(ohneRolle).toEqual(['kasse', 'bestand', 'abschluss', 'hilfe'])
  })

  it('fuehrt jeden Pfad auf eine Route, die es gibt', () => {
    // Gegen den Tippfehler, den sonst erst jemand am Tresen findet.
    for (const punkt of alleMenuepunkte()) {
      expect(punkt.zu.startsWith('/')).toBe(true)
      expect(punkt.zu.endsWith('/')).toBe(punkt.zu === '/')
    }
  })
})

describe('istUnter', () => {
  it('greift nur an einer Pfadgrenze', () => {
    expect(istUnter('/verwaltung/einkauf', '/verwaltung/einkauf')).toBe(true)
    expect(istUnter('/verwaltung/einkauf/neu', '/verwaltung/einkauf')).toBe(true)
    expect(istUnter('/verwaltung/einkaufx', '/verwaltung/einkauf')).toBe(false)
  })

  it('macht aus dem Wurzelpfad keine Klammer um alles', () => {
    // Dieselbe Regel, die NavLink mit `end` am Wurzelpfad zieht: Ohne diesen
    // Zweig waere "Kasse" auf jeder Seite aktiv und damit jede Gruppe.
    expect(istUnter('/', '/')).toBe(true)
    expect(istUnter('/bestand', '/')).toBe(false)
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/lib/navigation.test.ts
```

Erwartet: FAIL — das Modul gibt es nicht.

- [ ] **Step 3: `src/lib/navigation.ts` schreiben**

```ts
import type { Database } from './database.types'

/**
 * Die Ordnung der Hauptnavigation — EINE Liste fuer die Shell und die Hilfe
 * (F-70, F-71, Etappe 16, Entwurf R4).
 *
 * WARUM SIE IN lib/ LIEGT UND NICHT IN components/: Die Hilfeseite baut ihre
 * Abschnitte aus derselben Liste, aus der die Shell ihre Punkte baut. Laege
 * die Liste bei der Shell, muesste src/hilfe/ sie von dort holen — und die
 * Schichtung des Hauses laesst Seiten und Fachordner nicht in die Shell
 * greifen. In lib/ erreicht sie jede Schicht.
 *
 * DER PREIS DIESER LAGE, und deshalb steht er hier: lib/ darf src/auth/ NICHT
 * importieren. Die Rollenfrage kommt deshalb als Praedikat herein
 * (sichtbareNavigation), und `Rolle` wird aus dem erzeugten Schema gezogen
 * statt aus src/data/nutzerProfil.ts. Es ist dieselbe Union; nur der Weg
 * dorthin ist der erlaubte.
 */
export type Rolle = Database['public']['Enums']['rolle']

/**
 * Die Kennung ist zugleich der Sprunganker der Hilfeseite (`/hilfe#artikel`)
 * und der Schluessel in HILFE. Zwei gleiche waeren zwei Elemente mit
 * derselben id — navigation.test.ts misst die Eindeutigkeit.
 */
export type Punktkennung =
  | 'kasse'
  | 'bestand'
  | 'abschluss'
  | 'artikel'
  | 'kategorien'
  | 'lieferanten'
  | 'preislisten'
  | 'einkauf'
  | 'zaehlung'
  | 'inventur'
  | 'auswertungen'
  | 'monatsabschluss'
  | 'bons'
  | 'nutzer'
  | 'hilfe'

export type Gruppenkennung = 'stammdaten' | 'lager' | 'berichte'

export interface Menuepunkt {
  art: 'punkt'
  kennung: Punktkennung
  zu: string
  text: string
  /**
   * Mindestrolle. FEHLT sie, sieht den Punkt jede angemeldete Person, auch
   * eine ohne Profil — das heutige Verhalten von Kasse, Bestand und
   * Abschluss.
   *
   * Jeder Verwaltungspunkt traegt sie deshalb AUSDRUECKLICH. Bis Etappe 15
   * stand in der Shell `punkt.ab ?? 'verwalter'`: In einer Liste, die nur
   * Verwaltungspunkte enthielt, war das richtig. In dieser gemeinsamen Liste
   * waere es das Gegenteil — ein vergessenes `ab` stellte einen
   * Verwaltungspunkt an den Tresen.
   */
  ab?: Rolle
}

export interface Menuegruppe {
  art: 'gruppe'
  kennung: Gruppenkennung
  text: string
  punkte: Menuepunkt[]
}

export type Navigationseintrag = Menuepunkt | Menuegruppe

/** Kurzschreibweise fuer die zehn Punkte, die ab Verwalter erscheinen. */
const AB_VERWALTER = 'verwalter' as const

export const NAVIGATION: readonly Navigationseintrag[] = [
  // „Kasse" zuerst: Sie ist die Startseite (Etappe 5), auch fuer die Rolle,
  // die sonst wenig sieht.
  { art: 'punkt', kennung: 'kasse', zu: '/', text: 'Kasse' },
  { art: 'punkt', kennung: 'bestand', zu: '/bestand', text: 'Bestand' },
  // „Abschluss" steht rollenfrei, und das ist kein Versehen: Abschnitt 3 der
  // Spezifikation stellt Bargeldvorgaenge und Kassenabschluss fuer jede Rolle
  // auf ja. Wer den Abend ueber kassiert hat, zaehlt am Ende auch das Geld.
  { art: 'punkt', kennung: 'abschluss', zu: '/abschluss', text: 'Abschluss' },
  {
    art: 'gruppe',
    kennung: 'stammdaten',
    text: 'Stammdaten',
    punkte: [
      { art: 'punkt', kennung: 'artikel', zu: '/verwaltung/artikel', text: 'Artikel', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'kategorien', zu: '/verwaltung/kategorien', text: 'Kategorien', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'lieferanten', zu: '/verwaltung/lieferanten', text: 'Lieferanten', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'preislisten', zu: '/verwaltung/preislisten', text: 'Preislisten', ab: AB_VERWALTER },
    ],
  },
  {
    art: 'gruppe',
    kennung: 'lager',
    text: 'Lager',
    punkte: [
      { art: 'punkt', kennung: 'einkauf', zu: '/verwaltung/einkauf', text: 'Einkauf', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'zaehlung', zu: '/verwaltung/zaehlung', text: 'Zählung', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'inventur', zu: '/verwaltung/inventur', text: 'Inventur', ab: AB_VERWALTER },
    ],
  },
  {
    art: 'gruppe',
    kennung: 'berichte',
    text: 'Berichte',
    punkte: [
      { art: 'punkt', kennung: 'auswertungen', zu: '/verwaltung/auswertungen', text: 'Auswertungen', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'monatsabschluss', zu: '/verwaltung/monatsabschluss', text: 'Monatsabschluss', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'bons', zu: '/verwaltung/bons', text: 'Bons', ab: AB_VERWALTER },
    ],
  },
  { art: 'punkt', kennung: 'nutzer', zu: '/verwaltung/nutzer', text: 'Nutzer', ab: 'admin' },
  // „Hilfe" rollenfrei und am Ende: Sie filtert ihre Abschnitte selbst und
  // gehoert jeder Rolle (F-71).
  { art: 'punkt', kennung: 'hilfe', zu: '/hilfe', text: 'Hilfe' },
]

/**
 * Erst die Punkte filtern, dann die Gruppen ohne verbleibenden Punkt
 * streichen: Ein Gruppenknopf, der ein leeres Feld aufklappt, ist schlimmer
 * als kein Knopf.
 *
 * `darf` ist ein Praedikat und kein Rollenwert, weil src/lib/ nicht nach
 * src/auth/ greifen darf. Beide Aufrufer uebergeben
 * `(ab) => hatMindestensRolle(profil?.rolle, ab)` — fail-closed bei fehlendem
 * Profil.
 *
 * Die gefilterte Gruppe ist eine KOPIE (`{ ...gruppe, punkte }`). NAVIGATION
 * ist `readonly` nur an der aeusseren Liste; wer `gruppe.punkte` an Ort und
 * Stelle filterte, aenderte das Modul fuer die ganze Sitzung.
 */
export function sichtbareNavigation(darf: (ab: Rolle) => boolean): Navigationseintrag[] {
  const sichtbar: Navigationseintrag[] = []

  for (const eintrag of NAVIGATION) {
    if (eintrag.art === 'punkt') {
      if (eintrag.ab === undefined || darf(eintrag.ab)) sichtbar.push(eintrag)
      continue
    }

    const punkte = eintrag.punkte.filter((punkt) => punkt.ab === undefined || darf(punkt.ab))
    if (punkte.length > 0) sichtbar.push({ ...eintrag, punkte })
  }

  return sichtbar
}

/**
 * Liegt `pathname` auf oder unter `zu`?
 *
 * Dieselbe Regel, die react-router fuer einen NavLink OHNE `end` zieht: Hinter
 * dem Ziel muss eine Pfadgrenze stehen (`endSlashPosition`, gemessen in
 * node_modules/react-router/dist/development/lib/dom/lib.js). Ohne diese
 * Grenze waere `/verwaltung/einkaufx` unter `/verwaltung/einkauf`.
 *
 * Der Wurzelpfad ist ausgenommen, sonst laege JEDE Seite unter der Kasse und
 * jede Gruppe waere immer aktiv.
 */
export function istUnter(pathname: string, zu: string): boolean {
  if (pathname === zu) return true
  if (zu === '/') return false
  return pathname.startsWith(zu) && pathname.charAt(zu.length) === '/'
}

/**
 * Flach, in Menuereihenfolge — fuer die Hilfeseite (Abschnitte und
 * Inhaltsliste) und fuer die Tests.
 */
export function alleMenuepunkte(
  eintraege: readonly Navigationseintrag[] = NAVIGATION,
): Menuepunkt[] {
  return eintraege.flatMap((eintrag) => (eintrag.art === 'punkt' ? [eintrag] : eintrag.punkte))
}
```

- [ ] **Step 4: Grün messen**

```sh
npx vitest run src/lib/navigation.test.ts
npm run typecheck && npm run lint && npm run text:umlaute
```

- [ ] **Step 5: Commit**

```sh
git add src/lib/navigation.ts src/lib/navigation.test.ts
git commit -m "feat(lib): single source for the navigation with groups and role gates"
```

---

## Task 5: Der Aufklapp-Baustein — Knopf, Hook und zwei Symbole

Ein Baustein für **beide** Aufklappstellen: den Menü-Knopf in der Kopfzeile
(Aufgabe 7) und die drei Gruppenknöpfe (Aufgabe 6). Er wird zuerst gebaut und
gegen eine eigene Probekomponente gemessen, damit Escape, Fokusrückgabe und
Klick-ausserhalb genau einmal existieren und nicht zweimal halb.

**Files:**
- Create: `src/components/useAufklapper.ts`
- Create: `src/components/Aufklappknopf.tsx`
- Create: `src/components/Menuesymbol.tsx`
- Create: `src/components/Pfeilsymbol.tsx`
- Create: `src/components/Aufklapper.dom.test.tsx`

**Interfaces:**
- Consumes: nichts aus dem Projekt.
- Produces: `useAufklapper(offen, schliessen) → { feldId, bereichRef, knopfRef, beiTaste }`,
  `<Aufklappknopf offen steuert symbol …>`, `<Menuesymbol offen />`,
  `<Pfeilsymbol offen />`.

**Jeder Aufrufer destrukturiert das Ergebnis** (`const { feldId, bereichRef,
knopfRef, beiTaste } = useAufklapper(…)`) und hält es nicht als Objekt. Grund,
am 18.09.2026 gemessen: oxlint `react(refs)` hält ein Objekt, aus dem eine
Referenz an ein `ref=`-Prop geht, selbst für eine Referenz und warnt dann bei
jedem Eigenschaftszugriff beim Rendern — fünf Warnungen aus einer
Probekomponente. Die Warnung ist falsch, das Vermeiden kostet nichts.

- [ ] **Step 1: Die Proben schreiben (rot)**

`src/components/Aufklapper.dom.test.tsx`:

```tsx
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Aufklappknopf } from './Aufklappknopf'
import { Pfeilsymbol } from './Pfeilsymbol'
import { useAufklapper } from './useAufklapper'

/**
 * Gemessen wird der BAUSTEIN, nicht die Shell: eine Probekomponente mit
 * derselben Form, die Navigationsgruppe und Shell spaeter benutzen — Knopf,
 * Feld, ein offener Dialog daneben und etwas ausserhalb.
 *
 * Der Dialog steht hier, weil die Shell einen hat: Ein Klick in „Kasse
 * verlassen?" darf das Menue nicht schliessen, sonst laege der Fokus, den
 * Ruling R14 zurueckgibt, auf einem display:none-Link.
 */
function Probe({ beiSchliessen = () => {} }: { beiSchliessen?: () => void }) {
  const [offen, setOffen] = useState(false)
  const aufklapper = useAufklapper(offen, () => {
    setOffen(false)
    beiSchliessen()
  })

  return (
    <div onKeyDown={aussen}>
      <div ref={aufklapper.bereichRef} onKeyDown={aufklapper.beiTaste}>
        <Aufklappknopf
          ref={aufklapper.knopfRef}
          offen={offen}
          steuert={aufklapper.feldId}
          symbol={<Pfeilsymbol offen={offen} />}
          className="inline-flex"
          onClick={() => {
            setOffen(!offen)
          }}
        >
          Stammdaten
        </Aufklappknopf>
        <ul id={aufklapper.feldId} hidden={!offen}>
          <li>
            <a href="/verwaltung/artikel">Artikel</a>
          </li>
        </ul>
      </div>
      <dialog open>
        <button type="button">Auf der Kasse bleiben</button>
      </dialog>
      <button type="button">Draussen</button>
    </div>
  )
}

const aussen = vi.fn()

function oeffne() {
  fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))
}

describe('Aufklappknopf', () => {
  it('setzt aria-expanded und aria-controls auf das Feld', () => {
    render(<Probe />)
    const knopf = screen.getByRole('button', { name: 'Stammdaten' })

    expect(knopf.getAttribute('aria-expanded')).toBe('false')
    // Kein aria-pressed daneben: Die Hausregel laesst wechselnden Namen XOR
    // aria-pressed zu, und dieser Knopf traegt weder das eine noch das andere.
    expect(knopf.getAttribute('aria-pressed')).toBeNull()

    oeffne()

    expect(knopf.getAttribute('aria-expanded')).toBe('true')
    expect(knopf.textContent).toBe('Stammdaten')
    const feld = document.getElementById(knopf.getAttribute('aria-controls') ?? '')
    expect(feld?.querySelector('a')?.textContent).toBe('Artikel')
  })

  it('haelt das Feld per Attribut verborgen, solange es zu ist', () => {
    // Das ATTRIBUT und nicht eine Klasse: Tailwinds Preflight macht es
    // unwiderruflich, und die Testing Library liest es vor jedem Stylesheet
    // (role-helpers.js:34). Beides zusammen macht diese Zusicherung ehrlich.
    render(<Probe />)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()

    oeffne()

    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })
})

describe('useAufklapper', () => {
  it('ruft schliessen bei Escape und gibt den Fokus an den Knopf zurueck', () => {
    render(<Probe />)
    oeffne()

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stammdaten' }))
  })

  it('tut bei Escape nichts, solange es zu ist, und laesst das Ereignis durch', () => {
    // Ohne diesen Fall schluckte der Hook jedes Escape im ganzen Kopfbereich —
    // am Handy schloesse dann ein einziger Tastendruck Gruppe UND Menue.
    aussen.mockClear()
    render(<Probe />)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Stammdaten' }), { key: 'Escape' })

    expect(aussen).toHaveBeenCalledTimes(1)

    aussen.mockClear()
    oeffne()
    fireEvent.keyDown(screen.getByRole('button', { name: 'Stammdaten' }), { key: 'Escape' })

    expect(aussen).not.toHaveBeenCalled()
  })

  it('laesst jede andere Taste durch', () => {
    aussen.mockClear()
    render(<Probe />)
    oeffne()

    fireEvent.keyDown(screen.getByRole('button', { name: 'Stammdaten' }), { key: 'Enter' })

    expect(aussen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('schliesst bei einem Zeiger ausserhalb, nicht innerhalb', () => {
    render(<Probe />)
    oeffne()

    fireEvent.pointerDown(screen.getByRole('link', { name: 'Artikel' }))
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Draussen' }))
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('schliesst nicht bei einem Zeiger im offenen Dialog', () => {
    render(<Probe />)
    oeffne()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('hoert nach dem Schliessen nicht mehr auf das Dokument', () => {
    // Gemessen an der Wirkung und nicht an einem Spion auf
    // removeEventListener: Bliebe der Hoerer haengen, riefe der zweite
    // Zeigerdruck schliessen ein zweites Mal.
    const beiSchliessen = vi.fn()
    render(<Probe beiSchliessen={beiSchliessen} />)
    oeffne()

    fireEvent.pointerDown(document.body)
    expect(beiSchliessen).toHaveBeenCalledTimes(1)

    fireEvent.pointerDown(document.body)
    expect(beiSchliessen).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/components/Aufklapper.dom.test.tsx
```

Erwartet: FAIL — die drei Module gibt es nicht.

- [ ] **Step 3: `src/components/useAufklapper.ts`**

Eigene Datei und nicht neben einer Komponente: oxlint
`react/only-export-components` warnt bei einer exportierten Funktion neben
einer Komponente (`allowConstantExport` deckt nur `export const` und
`export type`). Präzedenz `navigationssperreKontext.ts`.

```ts
import { useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

/**
 * Die Mechanik einer Aufklappstelle nach dem APG-Muster „Disclosure": ein
 * Knopf, ein Feld darunter, Escape schliesst, ein Zeiger ausserhalb auch
 * (Etappe 16, Entwurf R2/R3/R6).
 *
 * Sie steckt in einem Hook und nicht in einer Komponente, weil die Shell sie
 * fuer das Menuefeld direkt braucht und die Navigationsgruppe je Gruppe —
 * und Hooks in einer .map() gibt es nicht.
 *
 * WAS DER HOOK NICHT TUT: Er haelt den Zustand nicht. `offen` und das
 * Schliessen gehoeren dem Aufrufer, weil die Shell ein Akkordeon fuehrt
 * (hoechstens eine Gruppe offen) und ein Hook, der seinen eigenen Zustand
 * haelt, das nicht wissen kann.
 */
export interface Aufklapper {
  /** id des Feldes — fuer `aria-controls` am Knopf und `id` am Feld. */
  feldId: string
  /** Die Grenze fuer Escape und Klick-ausserhalb: Knopf UND Feld liegen darin. */
  bereichRef: RefObject<HTMLDivElement | null>
  knopfRef: RefObject<HTMLButtonElement | null>
  beiTaste(ereignis: KeyboardEvent): void
}

export function useAufklapper(offen: boolean, schliessen: () => void): Aufklapper {
  const feldId = useId()
  const bereichRef = useRef<HTMLDivElement>(null)
  const knopfRef = useRef<HTMLButtonElement>(null)

  // Wie onSchliessenRef in Dialog.tsx: die jeweils aktuelle Fassung ueber eine
  // Referenz lesen, damit der Effekt ausschliesslich an [offen] haengt. Eine
  // bei jedem Rendern neu erzeugte Pfeilfunktion in der Abhaengigkeitsliste
  // haengte den Hoerer bei jedem Rendern ab und wieder an.
  const schliessenRef = useRef(schliessen)
  useEffect(() => {
    schliessenRef.current = schliessen
  })

  useEffect(() => {
    if (!offen) return

    function beiZeiger(ereignis: PointerEvent) {
      const ziel = ereignis.target
      if (!(ziel instanceof Node)) return
      if (bereichRef.current?.contains(ziel) === true) return
      // EIN KLICK IM OFFENEN DIALOG SCHLIESST NICHTS. Die Shell zeigt „Kasse
      // verlassen?" ueber dem offenen Menue; „Auf der Kasse bleiben" gibt den
      // Fokus per Ruling R14 an genau den Link zurueck, der die Rueckfrage
      // ausgeloest hat. Schloesse dieser Klick das Menue, laege der Fokus
      // danach auf einem Element mit display:none.
      if (ziel instanceof Element && ziel.closest('dialog[open]') !== null) return
      schliessenRef.current()
    }

    // pointerdown und nicht click: Ein Popover soll verschwinden, sobald der
    // Finger aufsetzt, und auch dann, wenn der Zeiger zwischen down und up
    // wandert (WebKit auf iOS). Der Klick auf ein anderes Bedienelement laeuft
    // danach trotzdem — pointerdown verhindert ihn nicht.
    document.addEventListener('pointerdown', beiZeiger)
    return () => {
      document.removeEventListener('pointerdown', beiZeiger)
    }
  }, [offen])

  function beiTaste(ereignis: KeyboardEvent) {
    if (ereignis.key !== 'Escape') return
    // NUR WENN OFFEN, und das ist der Kern: Ist nichts aufgeklappt, laesst der
    // Hook das Ereignis weiterlaufen. Am Handy schliesst das erste Escape
    // deshalb die Gruppe (deren Hook stopPropagation ruft) und das zweite das
    // Menue eine Ebene hoeher.
    if (!offen) return
    ereignis.stopPropagation()
    schliessen()
    knopfRef.current?.focus()
  }

  return { feldId, bereichRef, knopfRef, beiTaste }
}
```

- [ ] **Step 4: `src/components/Aufklappknopf.tsx`**

```tsx
import type { ComponentProps, ReactNode } from 'react'

/**
 * Ein Knopf, der ein Feld auf- und zuklappt (APG „Disclosure").
 *
 * KEINE EIGENE DISPLAY-UTILITY. Der Aufrufer setzt sie — `inline-flex
 * md:hidden` am Menue-Knopf, `inline-flex` am Gruppenknopf. Der Grund ist
 * nicht Geschmack: `hidden` und `inline-flex` liegen in derselben Schicht des
 * erzeugten Stylesheets, und welche gewinnt, entscheidet die Reihenfolge
 * DORT, nicht die im Klassenattribut. Ein Baustein, der hier `inline-flex`
 * mitbraechte, machte `md:hidden` beim Aufrufer unzuverlaessig.
 *
 * KEIN <Knopf>: Der bringt Rand und Flaeche mit, und ein Gruppenknopf soll
 * aussehen wie ein Navigationspunkt daneben, nicht wie eine Schaltflaeche.
 *
 * Kein aria-pressed und kein wechselnder Name — die Hausregel laesst eines
 * von beiden zu, dieser Knopf braucht keines: aria-expanded sagt den Zustand,
 * das Symbol zeigt die naechste Handlung, und das SVG traegt aria-hidden.
 *
 * `ref` reist ueber {...rest} (React 19, wie Knopf.tsx:14-16).
 */
export function Aufklappknopf({
  offen,
  steuert,
  symbol,
  className = '',
  children,
  ...rest
}: ComponentProps<'button'> & { offen: boolean; steuert: string; symbol: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={offen}
      aria-controls={steuert}
      className={
        `min-h-touch items-center gap-1 rounded-kachel px-3 font-medium ` +
        `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer ${className}`
      }
      {...rest}
    >
      {children}
      {symbol}
    </button>
  )
}
```

- [ ] **Step 5: Die zwei Symbole**

`src/components/Menuesymbol.tsx`:

```tsx
/**
 * Das Symbol am Menue-Knopf: drei Striche, wenn das Menue zu ist, ein Kreuz,
 * wenn es offen ist.
 *
 * Bauform wie Augensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden — der Knopf traegt seinen Namen
 * im Text, das Symbol darf keinen zweiten beisteuern.
 *
 * RICHTUNG wie beim Auge: Das Symbol nennt die NAECHSTE HANDLUNG. Zu heisst
 * „hier oeffnen" (drei Striche), offen heisst „hier schliessen" (Kreuz).
 */
export function Menuesymbol({ offen }: { offen: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {offen ? (
        <>
          <path d="M6 6l12 12" />
          <path d="M18 6L6 18" />
        </>
      ) : (
        <>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
        </>
      )}
    </svg>
  )
}
```

`src/components/Pfeilsymbol.tsx`: dieselbe Bauform, `offen ? 'm6 15 6-6 6 6' :
'm6 9 6 6 6-6'` — Winkel nach unten, solange die Gruppe zu ist, nach oben,
wenn sie offen ist. Kommentar mit demselben Richtungssatz.

- [ ] **Step 6: Grün messen**

```sh
npx vitest run src/components/Aufklapper.dom.test.tsx
npm run typecheck && npm run lint && npm run text:umlaute
```

- [ ] **Step 7: Commit**

```sh
git add src/components/useAufklapper.ts src/components/Aufklappknopf.tsx \
        src/components/Menuesymbol.tsx src/components/Pfeilsymbol.tsx \
        src/components/Aufklapper.dom.test.tsx
git commit -m "feat(ui): disclosure button and hook with escape, focus return and outside click"
```

---

## Task 6: Die Gruppen in der Shell

**Files:**
- Create: `src/components/Navigationspunkt.tsx`
- Create: `src/components/Navigationsgruppe.tsx`
- Modify: `src/components/Shell.tsx`
- Modify: `src/components/Shell.dom.test.tsx`

**Interfaces:**
- Consumes: `sichtbareNavigation`, `istUnter`, Typen aus `src/lib/navigation`;
  `useAufklapper`, `Aufklappknopf`, `Pfeilsymbol` aus Aufgabe 5.
- Produces: eine Shell, die über `sichtbareNavigation` iteriert.

**Zwischenstand, ausdrücklich benannt:** Nach dieser Aufgabe steht das `<nav>`
auf jeder Breite sichtbar da, am Handy als Spalte. Der Menü-Knopf kommt erst
mit Aufgabe 7. Zwischen den beiden Commits ist die Handy-Ansicht also höher
als vorher — kein Zustand, der ausgeliefert wird, aber einer, der beim
einzelnen Ansehen eines Commits erklärt sein will.

- [ ] **Step 1: Die Testdatei umbauen (rot)**

In `src/components/Shell.dom.test.tsx`:

1. Import ergänzen: `within` aus `@testing-library/react`.
2. `baue` bekommt zwei Platzhalterrouten, damit `istUnter` und die
   Gruppenmarkierung messbar werden:

```tsx
<Route path="/verwaltung/artikel" element={<p>Artikelseite</p>} />
<Route path="/verwaltung/einkauf/neu" element={<p>Lieferschein</p>} />
<Route path="/hilfe" element={<p>Hilfeseite</p>} />
```

3. Die drei Listen ersetzen:

```tsx
/**
 * Die Gruppen der Navigation (Etappe 16, F-70) mit ihren Punkten in der
 * Reihenfolge, in der sie im Menue stehen. sichtbareVerwaltungspunkte
 * vergleicht mit toEqual.
 */
const GRUPPEN: Record<string, string[]> = {
  Stammdaten: ['Artikel', 'Kategorien', 'Lieferanten', 'Preislisten'],
  Lager: ['Einkauf', 'Zählung', 'Inventur'],
  Berichte: ['Auswertungen', 'Monatsabschluss', 'Bons'],
}

/** Nur fuer Admins — die Nutzerverwaltung (F-03), als direkter Punkt. */
const ADMINPUNKTE = ['Nutzer']

/**
 * Die Punkte, die JEDE angemeldete Rolle sieht — sie zaehlen hier nicht mit.
 * „Hilfe" kam mit Etappe 16 dazu und ist rollenfrei: Die Seite filtert ihre
 * Abschnitte selbst (F-71).
 */
const ROLLENFREIE_PUNKTE = ['Kasse', 'Bestand', 'Abschluss', 'Hilfe']

/** Alle Gruppenknoepfe: alles, was ein Knopf ist, minus der zwei festen. */
function sichtbareGruppen() {
  return screen
    .getAllByRole('button')
    .filter((knopf) => !['Abmelden', 'Menü'].includes(knopf.textContent ?? ''))
}

function sichtbareVerwaltungspunkte() {
  // ZUERST die direkten Links, solange jede Gruppe zu ist: Eine offene Gruppe
  // laege sonst mit in dieser Liste.
  const direkt = screen
    .getAllByRole('link')
    .map((punkt) => punkt.textContent ?? '')
    .filter((name) => !ROLLENFREIE_PUNKTE.includes(name))

  // Je Gruppe oeffnen, lesen, wieder schliessen. Das Akkordeon laesst nur EINE
  // Gruppe zugleich offen — wer erst alle Knoepfe klickt und dann liest, saehe
  // nur die letzte.
  const ausGruppen = sichtbareGruppen().flatMap((knopf) => {
    fireEvent.click(knopf)
    const feld = document.getElementById(knopf.getAttribute('aria-controls') ?? '')
    if (feld === null) throw new Error(`Kein Feld zu "${knopf.textContent ?? ''}"`)
    const namen = within(feld)
      .getAllByRole('link')
      .map((punkt) => punkt.textContent ?? '')
    fireEvent.click(knopf)
    return namen
  })

  // Alles, was DA IST, minus der rollenfreien Punkte — nicht ein Filter ueber
  // die erwartete Liste: Der saehe einen unerwarteten Link nie.
  return [...ausGruppen, ...direkt]
}
```

4. Die Fälle anpassen:

| Fall | Änderung |
| --- | --- |
| „zeigt einem Benutzer nur Bestand …" | zusätzlich `expect(sichtbareGruppen()).toEqual([])` — leere Gruppen fallen weg |
| „zeigt „Bons" der Rolle benutzer nicht" | `queryByRole('link', { name: 'Bons', hidden: true })` ist `null` |
| „zeigt „Auswertungen" und „Monatsabschluss" … nicht" | ebenso mit `hidden: true` |
| „zeigt einer Verwalterin alle zehn …" | Titel → „zeigt einer Verwalterin die drei Gruppen mit ihren zehn Punkten, aber nicht „Nutzer""; `expect(sichtbareGruppen().map((k) => k.textContent)).toEqual(Object.keys(GRUPPEN))` und `expect(sichtbareVerwaltungspunkte()).toEqual(Object.values(GRUPPEN).flat())` |
| „zeigt einer Adminin …" | `toEqual([...Object.values(GRUPPEN).flat(), ...ADMINPUNKTE])` |
| „zeigt ohne Profil …" | zusätzlich `sichtbareGruppen()` leer; „Hilfe" ist da |
| „fuehrt die Punkte auf ihre Routen" | Gruppen vorher öffnen; „Einkauf", „Bons", „Nutzer" und „Hilfe" ergänzen (sie fehlten bisher) |

Warum `hidden: true` bei der Abwesenheit: Ohne das Flag suchte die Abfrage nur
im zugänglichen Baum — und eine zugeklappte Gruppe ist dort ohnehin nicht. Der
Fall wäre auch für eine Verwalterin grün, deren Rollenwache jemand entfernt
hat. Mit dem Flag fragt er nach dem DOM.

5. Der neue Block:

```tsx
describe('Gruppen der Navigation', () => {
  it('traegt am Gruppenknopf aria-expanded und eine konstante Beschriftung', () => {
    baue(ANNA)
    const knopf = screen.getByRole('button', { name: 'Stammdaten' })

    expect(knopf.getAttribute('aria-expanded')).toBe('false')
    expect(knopf.getAttribute('aria-pressed')).toBeNull()

    fireEvent.click(knopf)

    expect(knopf.getAttribute('aria-expanded')).toBe('true')
    expect(knopf.textContent).toBe('Stammdaten')
  })

  it('haelt die Punkte einer Gruppe verborgen, bis der Knopf sie aufklappt', () => {
    baue(ANNA)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()

    const knopf = screen.getByRole('button', { name: 'Stammdaten' })
    fireEvent.click(knopf)

    const feld = document.getElementById(knopf.getAttribute('aria-controls') ?? '')
    expect(within(feld as HTMLElement).getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('oeffnet nur eine Gruppe zugleich', () => {
    baue(ANNA)

    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lager' }))

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Einkauf' })).toBeDefined()
  })

  it('schliesst die Gruppe mit Escape und gibt den Fokus an den Knopf zurueck', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stammdaten' }))
  })

  it('schliesst die Gruppe bei einem Klick ausserhalb', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('markiert die Gruppe der aktuellen Seite auch in der Form', () => {
    // Form und Gewicht, nicht nur Farbe: Am Tresen steht das Geraet flach auf
    // dem Tisch, und eine Farbe allein traegt dort nicht.
    baue(ANNA, '/verwaltung/artikel')

    expect(screen.getByRole('button', { name: 'Stammdaten' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
    expect(screen.getByRole('button', { name: 'Lager' }).className).not.toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('markiert die Gruppe auch auf einer Unterseite', () => {
    // istUnter, nicht ===: /verwaltung/einkauf/neu gehoert zu „Lager".
    baue(ANNA, '/verwaltung/einkauf/neu')

    expect(screen.getByRole('button', { name: 'Lager' }).className).toMatch(
      /(^|\s)border-b-2(\s|$)/,
    )
  })

  it('oeffnet eine Gruppe ohne Rueckfrage, obwohl ein Sperrsatz steht', () => {
    // Oeffnen ist keine Navigation — es wechselt nichts, es gibt nichts zu
    // schuetzen. Eine Rueckfrage hier waere ein Fehlalarm an genau dem Dialog,
    // der eine Doppelbuchung verhindern soll.
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
  })

  it('fragt beim Punkt einer Gruppe zurueck und laesst die Gruppe offen', () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    // Die Gruppe bleibt offen: „Auf der Kasse bleiben" gibt den Fokus per
    // Ruling R14 an genau diesen Link zurueck.
    expect(screen.getByRole('link', { name: 'Artikel' })).toBeDefined()
    expect(screen.getByText('Startseite')).toBeDefined()
  })

  it('schliesst die Gruppe nach „Trotzdem verlassen"', async () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))
    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })

  it('schliesst die Gruppe nach einer Navigation ohne Sperrsatz', async () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.click(screen.getByRole('link', { name: 'Artikel' }))

    expect(await screen.findByText('Artikelseite')).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/components/Shell.dom.test.tsx
```

- [ ] **Step 3: `src/components/Navigationspunkt.tsx`**

Der heutige `NavLink` aus `Shell.tsx:201-228` wandert **unverändert** hierher,
samt dem Kommentar zu `end={punkt.zu === '/'}`. Ein Weg für jeden Link, damit
`beiPunkt` nirgends umgangen wird.

```tsx
import type { MouseEvent } from 'react'
import { NavLink } from 'react-router'
import type { Menuepunkt } from '../lib/navigation'

export function Navigationspunkt({
  punkt,
  beiPunkt,
}: {
  punkt: Menuepunkt
  beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void
}) {
  return (
    <NavLink
      to={punkt.zu}
      end={punkt.zu === '/'}
      onClick={(ereignis) => {
        beiPunkt(ereignis, punkt.zu)
      }}
      className={({ isActive }) =>
        `flex min-h-touch shrink-0 items-center rounded-kachel px-3 font-medium ${
          isActive ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
        }`
      }
    >
      {punkt.text}
    </NavLink>
  )
}
```

- [ ] **Step 4: `src/components/Navigationsgruppe.tsx`**

```tsx
import type { MouseEvent } from 'react'
import { Aufklappknopf } from './Aufklappknopf'
import { Navigationspunkt } from './Navigationspunkt'
import { Pfeilsymbol } from './Pfeilsymbol'
import { useAufklapper } from './useAufklapper'
import type { Gruppenkennung, Menuegruppe } from '../lib/navigation'

/**
 * Eine Gruppe der Hauptnavigation (F-70): ein Knopf mit konstanter
 * Beschriftung und darunter die Punkte.
 *
 * EIN BAUSTEIN FUER BEIDE BREITEN. Am Handy klappt die Liste eingerueckt
 * unter dem Knopf auf, ab 48rem als Popover — das entscheiden allein die
 * md:-Klassen an der <ul>. Der Zustand ist derselbe, jeder Link steht genau
 * einmal im DOM.
 *
 * DIE LISTE SCHLIESST UEBER DAS ATTRIBUT hidden und nicht ueber eine Klasse.
 * Zu ist auf jeder Breite zu, und Tailwinds Preflight macht das Attribut
 * unwiderruflich ([hidden] { display: none !important }) — genau richtig
 * hier, und genau falsch am Menuefeld, das ab 48rem immer sichtbar sein muss.
 * Nebengewinn: Die Testing Library liest das Attribut vor jedem Stylesheet,
 * die Zusicherung „diese Rolle sieht Bons nicht" bleibt also ehrlich.
 *
 * Kein <h2> ueber der Liste: Der Fall „setzt keine Ueberschrift vor die
 * Seite" gilt weiter, und aria-label am <nav> benennt den Bereich ohne
 * sichtbares Element.
 */
export function Navigationsgruppe({
  gruppe,
  offen,
  onWechsel,
  aktiv,
  beiPunkt,
}: {
  gruppe: Menuegruppe
  offen: boolean
  onWechsel: (kennung: Gruppenkennung | null) => void
  /** Liegt die aktuelle Seite unter einem Punkt dieser Gruppe? */
  aktiv: boolean
  beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void
}) {
  const aufklapper = useAufklapper(offen, () => {
    onWechsel(null)
  })

  return (
    <div className="relative" ref={aufklapper.bereichRef} onKeyDown={aufklapper.beiTaste}>
      <Aufklappknopf
        ref={aufklapper.knopfRef}
        offen={offen}
        steuert={aufklapper.feldId}
        symbol={<Pfeilsymbol offen={offen} />}
        onClick={() => {
          onWechsel(offen ? null : gruppe.kennung)
        }}
        className={
          `inline-flex w-full justify-between md:w-auto md:justify-start ` +
          // Form UND Gewicht, nicht nur Farbe: Das Geraet liegt am Tresen
          // flach auf dem Tisch.
          (aktiv ? 'border-b-2 border-primaer font-semibold text-text' : 'text-text-schwach')
        }
      >
        {gruppe.text}
      </Aufklappknopf>

      <ul
        id={aufklapper.feldId}
        hidden={!offen}
        className={
          `flex flex-col gap-1 pl-4 ` +
          `md:absolute md:left-0 md:top-full md:z-10 md:mt-1 md:min-w-48 md:p-1 md:pl-1 ` +
          `md:rounded-kachel md:border md:border-rand md:bg-flaeche`
        }
      >
        {gruppe.punkte.map((punkt) => (
          <li key={punkt.kennung}>
            <Navigationspunkt punkt={punkt} beiPunkt={beiPunkt} />
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 5: `Shell.tsx` umbauen**

1. `ALLE_PUNKTE` und `VERWALTUNGSPUNKTE` (Zeilen 58-97) **löschen**, samt der
   fünf einander widersprechenden Zählkommentare. Ebenso den Kommentar am
   `<nav>` (Zeilen 190-197): Seine Messung stammt von sieben Punkten, und
   seine Begründung („eine Zeile, seitlich schiebbar") fällt mit dieser Etappe
   weg. Der Import von `Database`/`Rolle` fällt mit weg.
2. Zustand und Ableitung:

```tsx
const [offeneGruppe, setOffeneGruppe] = useState<Gruppenkennung | null>(null)

// Eine Liste fuer Navigation und Hilfe (F-70/F-71). Die Rollenfrage stellt
// hatMindestensRolle aus src/auth/rollen.ts — als Praedikat, weil src/lib/
// nicht nach src/auth/ greifen darf. Fehlt das Profil, liefert sie false;
// kein Profil ist keine ausreichende Rolle.
const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab))
```

3. `beiPunkt` bekommt das Schliessen (der Sperrzweig bleibt unverändert):

```tsx
function beiPunkt(ereignis: MouseEvent<HTMLAnchorElement>, zu: string) {
  if (sperrsatz !== null && zu !== pathname) {
    ereignis.preventDefault()
    setZiel({ art: 'pfad', zu })
    // MENUE UND GRUPPE BLEIBEN OFFEN. Der Dialog liegt darueber, und „Auf der
    // Kasse bleiben" gibt den Fokus per Ruling R14 an genau diesen Link
    // zurueck — der also sichtbar bleiben muss.
    return
  }
  // Auch beim bereits aktiven Punkt: Es wird zwar nicht navigiert, aber die
  // Person hat gewaehlt, und ein Menue, das danach offen bliebe, verdeckte
  // die Seite, die sie sehen wollte.
  schliesseNavigation()
}
```

4. `trotzdemVerlassen` ruft `schliesseNavigation()` vor `navigate`.
5. Das `<nav>` iteriert:

```tsx
<nav
  aria-label="Hauptnavigation"
  className="flex flex-col gap-1 border-b border-rand bg-flaeche-2 px-2 py-1 md:flex-row md:items-center"
>
  {eintraege.map((eintrag) =>
    eintrag.art === 'punkt' ? (
      <Navigationspunkt key={eintrag.kennung} punkt={eintrag} beiPunkt={beiPunkt} />
    ) : (
      <Navigationsgruppe
        key={eintrag.kennung}
        gruppe={eintrag}
        offen={offeneGruppe === eintrag.kennung}
        onWechsel={setOffeneGruppe}
        aktiv={eintrag.punkte.some((punkt) => istUnter(pathname, punkt.zu))}
        beiPunkt={beiPunkt}
      />
    ),
  )}
</nav>
```

6. Der Kopfkommentar der Datei wird nachgezogen: Er beschreibt jetzt die
   Gruppierung, nennt F-70 und hält fest, dass die Liste in
   `src/lib/navigation.ts` steht. Die Absätze zur Navigationssperre bleiben
   Wort für Wort.

- [ ] **Step 6: Grün messen**

```sh
npx vitest run src/components/Shell.dom.test.tsx src/components/Aufklapper.dom.test.tsx
npm test
npm run typecheck && npm run lint && npm run text:umlaute
```

- [ ] **Step 7: Commit**

```sh
git add src/components/
git commit -m "feat(shell): group the navigation into Stammdaten, Lager and Berichte"
```

---

## Task 7: Das Menü unter 48rem

**Files:**
- Modify: `src/components/Shell.tsx`
- Modify: `src/components/Shell.dom.test.tsx`

**Interfaces:**
- Consumes: `useAufklapper`, `Aufklappknopf`, `Menuesymbol`.
- Produces: den Kopfbereich-Wrapper, den Menü-Knopf und ein `<nav>`, das unter
  48rem per Klasse verschwindet.

- [ ] **Step 1: Die Proben schreiben (rot)**

```tsx
describe('Menü am Handy', () => {
  it('traegt am Menue-Knopf aria-expanded und eine konstante Beschriftung', () => {
    baue(ANNA)
    const knopf = screen.getByRole('button', { name: 'Menü' })

    expect(knopf.getAttribute('aria-expanded')).toBe('false')
    expect(knopf.getAttribute('aria-pressed')).toBeNull()
    expect(knopf.getAttribute('aria-controls')).toBe(
      screen.getByRole('navigation').getAttribute('id'),
    )
  })

  it('verbirgt das Feld per Klasse, solange das Menue zu ist, und zeigt es ab Tablet immer', () => {
    // Die KLASSE und nicht das Attribut: Das Feld muss ab 48rem sichtbar
    // sein, ohne dass jemand es oeffnet — mit dem Attribut waere es dort tot
    // (Preflight setzt display:none !important).
    //
    // Zugesichert wird die Klasse, nicht die Sichtbarkeit: jsdom rechnet kein
    // Layout. Die Wortgrenzen sind noetig, sonst traefe /hidden/ auch
    // md:hidden.
    baue(ANNA)
    const feld = screen.getByRole('navigation')

    expect(feld.className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(feld.className).toMatch(/(^|\s)md:flex(\s|$)/)
    expect(screen.getByRole('button', { name: 'Menü' }).className).toMatch(
      /(^|\s)md:hidden(\s|$)/,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)flex(\s|$)/)
    expect(screen.getByRole('navigation').className).not.toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('schliesst das Menue mit Escape und gibt den Fokus an den Knopf zurueck', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    fireEvent.keyDown(screen.getByRole('link', { name: 'Bestand' }), { key: 'Escape' })

    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menü' }))
  })

  it('schliesst mit einem Escape nur die Gruppe, mit dem zweiten das Menue', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.keyDown(screen.getByRole('link', { name: 'Artikel' }), { key: 'Escape' })

    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
    expect(screen.getByRole('navigation').className).not.toMatch(/(^|\s)hidden(\s|$)/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.keyDown(screen.getByRole('button', { name: 'Stammdaten' }), { key: 'Escape' })

    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)hidden(\s|$)/)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Menü' }))
  })

  it('schliesst das Menue nach einer Navigation', async () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('laesst das Menue bei der Rueckfrage offen', () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    expect(screen.getByRole('dialog')).toBeDefined()
    expect(screen.getByRole('navigation').className).not.toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('laesst einen Klick im Rueckfrage-Dialog das Menue nicht schliessen', () => {
    // Sonst landete der Fokus, den Ruling R14 an „Bestand" zurueckgibt, auf
    // einem Element mit display:none.
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))
    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Auf der Kasse bleiben' }))

    expect(screen.getByRole('navigation').className).not.toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('schliesst das Menue nach „Trotzdem verlassen"', async () => {
    baue(ANNA, '/', SPERRSATZ)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))
    fireEvent.click(screen.getByRole('link', { name: 'Bestand' }))

    fireEvent.click(screen.getByRole('button', { name: 'Trotzdem verlassen' }))

    expect(await screen.findByText('Bestandsseite')).toBeDefined()
    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('schliesst das Menue bei einem Zeiger im Seiteninhalt', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    fireEvent.pointerDown(screen.getByText('Startseite'))

    expect(screen.getByRole('navigation').className).toMatch(/(^|\s)hidden(\s|$)/)
  })

  it('oeffnet das Menue ohne Rueckfrage, obwohl ein Sperrsatz steht', () => {
    baue(ANNA, '/', SPERRSATZ)

    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('schliesst mit dem Menue auch die offene Gruppe', () => {
    baue(ANNA)
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))
    fireEvent.click(screen.getByRole('button', { name: 'Stammdaten' }))

    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))
    fireEvent.click(screen.getByRole('button', { name: 'Menü' }))

    // Wieder offen, aber ohne aufgeklappte Gruppe: Sonst stuende das Menue
    // beim naechsten Oeffnen mitten in einer Gruppe, die niemand mehr wollte.
    expect(screen.queryByRole('link', { name: 'Artikel' })).toBeNull()
  })
})
```

Dazu zwei Ergänzungen am Bestand: `sichtbareGruppen()` filtert „Menü" bereits
heraus (Aufgabe 6), und der Fall „traegt die Ueberschrift Scheunenkasse"
bleibt unverändert — der Menü-Knopf ist keine Überschrift.

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/components/Shell.dom.test.tsx
```

- [ ] **Step 3: Shell umbauen**

```tsx
const [menueOffen, setMenueOffen] = useState(false)
const [offeneGruppe, setOffeneGruppe] = useState<Gruppenkennung | null>(null)

function schliesseNavigation() {
  setMenueOffen(false)
  setOffeneGruppe(null)
}

const menue = useAufklapper(menueOffen, schliesseNavigation)
```

Der Kopfbereich umschliesst `<header>` **und** `<nav>` — er ist die Grenze für
Escape und Klick-ausserhalb des Menüs:

```tsx
<div ref={menue.bereichRef} onKeyDown={menue.beiTaste}>
  <header className="flex items-center justify-between gap-4 border-b border-rand bg-flaeche-2 px-4 py-3">
    <h1 className="text-lg font-semibold tracking-tight">Scheunenkasse</h1>
    <div className="flex items-center gap-3">
      <span className="hidden text-sm text-text-schwach sm:inline">{profil?.anzeigename ?? ''}</span>
      <Knopf onClick={beiAbmelden}>Abmelden</Knopf>
      {/* RECHTS und nicht links: Von hier fliesst der Fokus beim Tab direkt
          in das Feld darunter, das dieser Knopf oeffnet. Links laege die
          ganze Kopfzeile dazwischen.
          „Abmelden" wandert NICHT ins Menue — F-04 verlangt es jederzeit, und
          hinter einem Aufklappknopf ist es das nicht mehr. */}
      <Aufklappknopf
        ref={menue.knopfRef}
        offen={menueOffen}
        steuert={menue.feldId}
        symbol={<Menuesymbol offen={menueOffen} />}
        onClick={() => {
          if (menueOffen) schliesseNavigation()
          else setMenueOffen(true)
        }}
        className="inline-flex border border-rand bg-flaeche md:hidden"
      >
        Menü
      </Aufklappknopf>
    </div>
  </header>

  <nav
    id={menue.feldId}
    aria-label="Hauptnavigation"
    className={
      `${menueOffen ? 'flex' : 'hidden'} md:flex flex-col gap-1 border-b border-rand ` +
      `bg-flaeche-2 px-2 py-1 md:flex-row md:items-center ` +
      (breit ? 'shrink-0 max-h-[60vh] overflow-y-auto md:max-h-none md:overflow-visible' : '')
    }
  >
    …
  </nav>
</div>
```

Der Kommentar am `<nav>` ersetzt den alten vollständig:

```
// KLASSE UND NICHT ATTRIBUT (Etappe 16, Entwurf R1). Das Feld muss ab 48rem
// sichtbar sein, ohne dass jemand es oeffnet; das Attribut hidden liesse sich
// dort nicht zuruecknehmen, weil Tailwinds Preflight
// [hidden] { display: none !important } in @layer base setzt. Die
// Gruppenlisten tragen umgekehrt das Attribut — zu ist dort auf jeder Breite
// zu.
//
// max-h/overflow nur im breiten Fall: Dort ist der aeussere Rahmen h-full und
// die Seite scrollt nicht selbst; ein offenes Menue mit aufgeklappter Gruppe
// waere auf einem 375x667-Geraet sonst unten unerreichbar. Ab md faellt die
// Grenze weg, sonst schnitte sie die Popover ab. Der Wert steht mit der
// Messung vom <Datum> im Protokoll.
```

**Kein `overflow-x-auto` mehr.** Es schnitte die `md:absolute`-Popover ab.

- [ ] **Step 4: Grün messen**

```sh
npm test
npm run typecheck && npm run lint && npm run text:umlaute
```

- [ ] **Step 5: Commit**

```sh
git add src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(shell): collapse the navigation into a menu below 48rem"
```

---

## Task 8: Das Inhaltsmodell der Hilfe

Erst das Gerüst mit Platzhalterprosa, dann die Konsistenzprobe, dann (Aufgabe
10) die Texte. Getrennt, weil die Probe gegen `NAVIGATION` misst und nicht
gegen die Formulierungen — sie muss grün sein, bevor jemand fünfzehn Abschnitte
schreibt, nicht danach.

**Files:**
- Create: `src/hilfe/inhalt.tsx`
- Create: `src/hilfe/inhalt.test.tsx`

**Interfaces:**
- Consumes: `Punktkennung`, `alleMenuepunkte` aus `src/lib/navigation`.
- Produces: `Hilfekennung`, `Hilfeabschnitt`, `EINSTIEG`, `GLOSSAR`, `HILFE`.

`src/hilfe/` importiert `components/` und `lib/`, **nie** `pages/`, `data/`
oder `auth/`. Die Testdatei heisst `.test.tsx` und läuft damit im Projekt
`logik` (node) — `vitest.config.ts:22` schliesst `src/**/*.test.{ts,tsx}` ein,
und JSX-Literale brauchen kein DOM, solange niemand sie rendert.

- [ ] **Step 1: Die Probe schreiben (rot)**

```tsx
import { describe, expect, it } from 'vitest'
import { alleMenuepunkte } from '../lib/navigation'
import { EINSTIEG, GLOSSAR, HILFE } from './inhalt'

/**
 * Diese Datei misst die KONSISTENZ, nicht die Formulierung: Zu jedem
 * Menuepunkt gibt es genau einen Abschnitt und umgekehrt.
 *
 * `satisfies Record<Hilfekennung, Hilfeabschnitt>` in inhalt.tsx faengt den
 * fehlenden Abschnitt schon beim Uebersetzen. Diese Proben sind der Gurt
 * daneben — und sie fangen die Gegenrichtung, die der Typ nicht sieht: einen
 * Abschnitt, dessen Menuepunkt jemand aus NAVIGATION entfernt hat.
 */
describe('HILFE', () => {
  it('hat zu jedem Menuepunkt ausser der Hilfe genau einen Abschnitt', () => {
    const erwartet = alleMenuepunkte()
      .map((punkt) => punkt.kennung)
      .filter((kennung) => kennung !== 'hilfe')

    expect(Object.keys(HILFE).sort()).toEqual([...erwartet].sort())
  })

  it('hat keinen Abschnitt ohne Menuepunkt', () => {
    const kennungen = new Set(alleMenuepunkte().map((punkt) => punkt.kennung))

    for (const kennung of Object.keys(HILFE)) {
      expect(kennungen.has(kennung as never)).toBe(true)
    }
  })

  it('fuellt jeden Abschnitt in allen drei Pflichtfeldern', () => {
    for (const [kennung, abschnitt] of Object.entries(HILFE)) {
      expect(abschnitt.wozu, `wozu fehlt bei ${kennung}`).toBeTruthy()
      expect(abschnitt.soGehtEs, `soGehtEs fehlt bei ${kennung}`).toBeTruthy()
      expect(abschnitt.woraufAchten, `woraufAchten fehlt bei ${kennung}`).toBeTruthy()
    }
  })

  it('fuehrt einen Einstieg und ein Begriffsverzeichnis', () => {
    expect(EINSTIEG).toBeTruthy()
    expect(GLOSSAR.length).toBeGreaterThan(0)
    for (const eintrag of GLOSSAR) {
      expect(eintrag.begriff).not.toBe('')
      expect(eintrag.erklaerung).toBeTruthy()
    }
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/hilfe/inhalt.test.tsx
```

- [ ] **Step 3: `src/hilfe/inhalt.tsx` mit Gerüst**

```tsx
import type { ReactNode } from 'react'
import type { Punktkennung } from '../lib/navigation'

/**
 * Die Hilfetexte (F-71, Etappe 16).
 *
 * WARUM DIE PROSA IM CODE STEHT und nicht in einer Markdown-Datei: Sie zitiert
 * Bildschirmsaetze woertlich („Kassieren", „Trotzdem verlassen"), und ein
 * Zitat, das neben dem zitierten Satz liegt, wird beim Umbenennen mitgelesen.
 * Eine Datei daneben wuerde es nicht.
 *
 * WAS HIER NICHT STEHT: Titel, Pfad und Rolle des Abschnitts. Die kommen aus
 * dem Menuepunkt (src/lib/navigation.ts) — dadurch ist der Rollenfilter der
 * Hilfe derselbe wie der der Navigation, per Konstruktion und nicht per
 * Sorgfalt (Entwurf R5).
 *
 * DIE HILFE BESCHREIBT NUR, WAS ES GIBT. Kein Offlinepuffer, kein Teilstorno,
 * kein Preislistenwechsel an der Kasse, kein Loeschen eines Kontos — die
 * vollstaendige Liste steht im Plan dieser Etappe.
 */
export type Hilfekennung = Exclude<Punktkennung, 'hilfe'>

export interface Hilfeabschnitt {
  /** Wozu der Punkt da ist — ein bis zwei Saetze. */
  wozu: ReactNode
  /**
   * Zusatz zu „Wer darf", wo die Rolle des Menuepunkts nicht die ganze
   * Wahrheit ist — z. B. „Nachträglich gegenzeichnen dürfen nur Verwalter und
   * Admin." Der Grundsatz kommt aus `punkt.ab`.
   */
  werZusatz?: ReactNode
  /** Die Handgriffe als <ol>, mit den Beschriftungen exakt in „…". */
  soGehtEs: ReactNode
  /** Was schiefgehen kann und was die Regel dahinter ist, als <ul>. */
  woraufAchten: ReactNode
}

export const EINSTIEG: ReactNode = (
  <>
    <p>Platzhalter — Aufgabe 10 schreibt den Einstieg.</p>
  </>
)

export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[] = [
  { begriff: 'Gegenbon', erklaerung: <>Platzhalter.</> },
]

export const HILFE = {
  kasse: {
    wozu: <>Platzhalter.</>,
    soGehtEs: <ol><li>Platzhalter.</li></ol>,
    woraufAchten: <ul><li>Platzhalter.</li></ul>,
  },
  // … die uebrigen dreizehn Kennungen ebenso
} satisfies Record<Hilfekennung, Hilfeabschnitt>
```

Alle vierzehn Kennungen werden im Gerüst angelegt — `satisfies` bricht sonst
schon hier, und genau das ist der Sinn: Ein fehlender Abschnitt ist ein
Typfehler, kein Loch auf der Seite.

- [ ] **Step 4: Grün messen und committen**

```sh
npx vitest run src/hilfe/inhalt.test.tsx
npm run typecheck && npm run lint && npm run text:umlaute
git add src/hilfe/
git commit -m "feat(help): content model keyed by navigation point"
```

---

## Task 9: Die Hilfeseite

**Files:**
- Create: `src/hilfe/Hilfeabschnitt.tsx`
- Create: `src/pages/Hilfe.tsx`
- Create: `src/pages/Hilfe.dom.test.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `HILFE`, `EINSTIEG`, `GLOSSAR` aus `src/hilfe/inhalt`;
  `sichtbareNavigation`, `alleMenuepunkte` aus `src/lib/navigation`;
  `useSession`, `hatMindestensRolle` aus `src/auth/`.
- Produces: die Route `/hilfe`.

- [ ] **Step 1: Die Proben schreiben (rot)**

`src/pages/Hilfe.dom.test.tsx` baut die Seite ohne Shell — sie braucht nur
Sitzung und Router:

```tsx
function baue(rolle: Rolle | null) {
  const sitzung: Sitzung = { …, profil: rolle === null ? null : { ...ANNA, rolle }, … }
  render(
    <SitzungKontext.Provider value={sitzung}>
      <MemoryRouter initialEntries={['/hilfe']}>
        <Hilfe />
      </MemoryRouter>
    </SitzungKontext.Provider>,
  )
}
```

Die Fälle:

```tsx
describe('Hilfeseite', () => {
  it('nennt im Einstieg die drei Rollen', () => {
    baue('benutzer')

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hilfe')
    for (const rolle of ['Benutzer', 'Verwalter', 'Admin']) {
      expect(screen.getAllByText(new RegExp(rolle)).length).toBeGreaterThan(0)
    }
  })

  it('zeigt einem Benutzer nur die Abschnitte Kasse, Bestand und Abschluss', () => {
    baue('benutzer')

    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Kasse',
      'Bestand',
      'Abschluss',
      'Begriffe',
    ])
  })

  it('zeigt einer Verwalterin die Stammdaten, aber nicht „Nutzer"', () => {
    baue('verwalter')
    const abschnitte = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

    expect(abschnitte).toContain('Artikel')
    expect(abschnitte).not.toContain('Nutzer')
  })

  it('zeigt einer Adminin „Nutzer"', () => {
    baue('admin')

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toContain('Nutzer')
  })

  it('laesst die Hilfe selbst aus den Abschnitten heraus', () => {
    // Ein Abschnitt „Hilfe" auf der Hilfeseite erklaerte das, was die Leserin
    // gerade offen hat.
    baue('admin')

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).not.toContain('Hilfe')
  })

  it('fuehrt in der Inhaltsliste zu jedem sichtbaren Abschnitt einen Anker, dessen Ziel es gibt', () => {
    baue('admin')
    const inhalt = screen.getByRole('navigation', { name: 'Inhalt' })
    const anker = within(inhalt).getAllByRole('link')

    expect(anker.length).toBeGreaterThan(0)
    for (const link of anker) {
      const ziel = (link.getAttribute('href') ?? '').replace('#', '')
      expect(document.getElementById(ziel), `kein Ziel zu #${ziel}`).not.toBeNull()
    }
  })

  it('gliedert jeden Abschnitt in Wozu, Wer darf, So geht es und Worauf achten', () => {
    baue('benutzer')
    const kasse = document.getElementById('kasse')

    expect(
      within(kasse as HTMLElement)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Wozu', 'Wer darf', 'So geht es', 'Worauf achten'])
  })

  it('leitet „Wer darf" aus der Navigation ab', () => {
    // Nicht aus einem Feld in HILFE: Ein Satz, der die Rolle behauptet, kann
    // von der Navigation wegdriften — dieser kann es nicht (Entwurf R5).
    baue('admin')

    expect(within(document.getElementById('kasse') as HTMLElement).getByText(/Jede angemeldete Person/)).toBeDefined()
    expect(within(document.getElementById('artikel') as HTMLElement).getByText(/Verwalter und Admin/)).toBeDefined()
    expect(within(document.getElementById('nutzer') as HTMLElement).getByText(/Nur Admin/)).toBeDefined()
  })

  it('fuehrt das Begriffsverzeichnis fuer jede Rolle', () => {
    baue('benutzer')

    expect(document.getElementById('begriffe')).not.toBeNull()
  })

  it('verlangt kein Profil, ohne zu brechen', () => {
    // Der Fall, den authZustand.ts kennt: angemeldet, aber ohne Profil.
    baue(null)

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hilfe')
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual(['Kasse', 'Bestand', 'Abschluss', 'Begriffe'])
  })
})
```

- [ ] **Step 2: Rot messen**

```sh
npx vitest run src/pages/Hilfe.dom.test.tsx
```

- [ ] **Step 3: `src/hilfe/Hilfeabschnitt.tsx`**

```tsx
import type { Menuepunkt, Rolle } from '../lib/navigation'
// Der Typ heisst wie diese Komponente — in getrennten Dateien kein Problem,
// in dieser einen schon. Deshalb der Aliasname.
import type { Hilfeabschnitt as Abschnittsinhalt } from './inhalt'

/**
 * „Wer darf" wird ABGELEITET und nicht geschrieben (Entwurf R5).
 *
 * Record<Rolle, string> statt einer Kette aus if: Kommt eine vierte Rolle in
 * die Datenbank, fehlt diesem Objekt ein Schluessel und der naechste Build
 * bricht — dieselbe Absicht wie bei RANG in src/auth/rollen.ts.
 */
const WER_DARF: Record<Rolle, string> = {
  benutzer: 'Jede angemeldete Person',
  verwalter: 'Verwalter und Admin',
  admin: 'Nur Admin',
}

export function Hilfeabschnitt({
  punkt,
  inhalt,
}: {
  punkt: Menuepunkt
  inhalt: Abschnittsinhalt
}) {
  const ueberschriftId = `${punkt.kennung}-titel`

  return (
    <section id={punkt.kennung} aria-labelledby={ueberschriftId} className="flex flex-col gap-2">
      <h2 id={ueberschriftId} className="text-lg font-semibold">
        {punkt.text}
      </h2>
      <h3 className="font-medium">Wozu</h3>
      {inhalt.wozu}
      <h3 className="font-medium">Wer darf</h3>
      <p>
        {punkt.ab === undefined ? WER_DARF.benutzer : WER_DARF[punkt.ab]}.
        {inhalt.werZusatz !== undefined ? <> {inhalt.werZusatz}</> : null}
      </p>
      <h3 className="font-medium">So geht es</h3>
      {inhalt.soGehtEs}
      <h3 className="font-medium">Worauf achten</h3>
      {inhalt.woraufAchten}
    </section>
  )
}
```

- [ ] **Step 4: `src/pages/Hilfe.tsx`**

Ohne Props, wie `NichtGefunden.tsx`. Aufbau: `<h1>Hilfe</h1>` (Präzedenz
`Abschluss.tsx:627` — die Shell trägt „Scheunenkasse", die Seite ihren eigenen
Titel), Einstieg, `<nav aria-label="Inhalt">` mit den Gruppen als
Unterlisten, die Abschnitte, dann „Begriffe".

```tsx
export function Hilfe() {
  const { profil } = useSession()
  const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab))
  const punkte = alleMenuepunkte(eintraege).filter((punkt) => punkt.kennung !== 'hilfe')

  // DER SPRUNG BEIM LADEN. main.tsx laedt App dynamisch; wenn der Browser
  // seinen eigenen Sprung auf #artikel versucht, gibt es das Element noch
  // nicht. Deshalb hier nach dem ersten Malen.
  //
  // scrollIntoView?.() mit Fragezeichen: jsdom kennt die Methode nicht
  // (gemessen), und ein Komponententest soll nicht an einer Luecke der
  // Testumgebung scheitern.
  useEffect(() => {
    const kennung = window.location.hash.replace('#', '')
    if (kennung === '') return
    document.getElementById(kennung)?.scrollIntoView?.()
  }, [])

  return ( … )
}
```

Die Inhaltsliste zeigt die Gruppen mit ihrem Namen als Zwischenzeile (kein
`<h2>`, sonst zählte der Fall „zeigt einem Benutzer nur die Abschnitte …"
falsch) und darunter die Anker.

- [ ] **Step 5: Die Route in `src/App.tsx`**

Hinter `/abschluss` (Zeile 95), **innerhalb** von `<Route element={<Shell />}>`:

```tsx
{/* AUSSERHALB von RequireRolle, wie /abschluss: Die Hilfe gehoert jeder
    angemeldeten Rolle und filtert ihre Abschnitte selbst (F-71) — sie zeigt
    genau das, was die Navigation derselben Rolle zeigt. */}
<Route path="/hilfe" element={<Hilfe />} />
```

- [ ] **Step 6: Grün messen und committen**

```sh
npm test
npm run typecheck && npm run lint && npm run text:umlaute
git add src/hilfe/ src/pages/Hilfe.tsx src/pages/Hilfe.dom.test.tsx src/App.tsx
git commit -m "feat(help): help page filtered by role with anchors per section"
```

---

## Task 10: Die Hilfetexte

**Files:**
- Modify: `src/hilfe/inhalt.tsx`

Quelle ist **allein** die Faktentabelle im Anhang dieses Plans. Sie ist am
18.09.2026 aus dem Code gelesen worden; was dort nicht steht, wird nicht
behauptet.

- [ ] **Step 1: Einstieg, vierzehn Abschnitte, Glossar schreiben**

Regeln, die für jeden Satz gelten:

- **Bildschirmsätze werden exakt zitiert**, in „…", mit richtigem
  Schlusszeichen. Wer eine Beschriftung zitiert, schlägt sie im Code nach,
  statt sie zu erinnern.
- Keine Funktion, die es nicht gibt (Liste im Anhang, „Nicht vorhanden").
- Zahlen nur, wo sie im Code stehen (8-stelliger Code, eine Stunde, 12 Zeichen,
  20 Zeilen Verlauf, 30 Minuten bei verspäteten Bons, ≥ 3 Zeichen bei
  Kommentar und Zählanlass).
- „Sieben Tage" ist **keine** Frist, sondern eine Plausibilitätsschranke
  (SK030) — sie steht in der Hilfe nur, wenn der Satz das so sagt.

- [ ] **Step 2: Die Anführungszeichen prüfen**

```sh
git diff -- src/hilfe/inhalt.tsx | grep -n '^+.*"' | grep -v '^\s*+\s*//'
```

Jede Fundstelle einzeln ansehen: Ein gerades Schlusszeichen in einem
**Bildschirmsatz** wird nachgezogen. In `className`, in Importen und in
Codekommentaren bleibt es.

```sh
npm run text:umlaute
```

Der Wächter liest Kommentare, nicht Prosa — die Umlaute der Hilfetexte sind
gewollt und dürfen ihn nicht rot machen. Wird er es doch, steckt ein Umlaut in
einem **Kommentar**, der kein Zitat ist.

- [ ] **Step 3: Grün messen und committen**

```sh
npm test
npm run typecheck && npm run lint && npm run text:umlaute
git add src/hilfe/inhalt.tsx
git commit -m "feat(help): write the sections for all points and the glossary"
```

---

## Task 11: CLAUDE.md und die Verfahrensdokumentation

**Files:**
- Modify: `CLAUDE.md`
- Modify: `docs/verfahrensdokumentation.md`

- [ ] **Step 1: `CLAUDE.md`**

Nach dem Absatz zu `src/nutzer/` (Zeile 133 ff.):

```markdown
`src/hilfe/` hält es genauso: Es importiert `components/` und `lib/`, nie
`pages/`, `data/` oder `auth/`. Die Rollenfilterung der Hilfe liegt in
`src/pages/Hilfe.tsx`; die Menüliste, an der sie hängt, in
`src/lib/navigation.ts` — dort, weil Shell und Hilfe dieselbe brauchen und
`lib/` von beiden Schichten erreichbar ist. `lib/` importiert `auth/` nicht;
die Rollenfrage kommt als Prädikat herein.
```

- [ ] **Step 2: Verfahrensdokumentation — Kapitel 2 und Fassung 0.1.3**

Ein Satz am Anfang von Kapitel 2, vor „### 2.1":

```markdown
Die Anwendung führt seit dem 18.09.2026 unter „Hilfe" eine Anleitung je
Funktion, gegliedert wie die Navigation und gefiltert nach der Rolle der
angemeldeten Person. Dieses Kapitel beschreibt das Verfahren für die
steuerliche Durchsicht; die Anleitung in der Anwendung richtet sich an die
Personen am Tresen. Beide beschreiben denselben Stand.
```

Kopfzeile: `**Fassung 0.1.3 · Stand 18.09.2026 · Entwurf zur steuerlichen
Durchsicht**`. Im Versionsverlauf (0.2) eine Zeile:

```
| 0.1.3 | 18.09.2026 | — (Entwurf) | Kapitel 2: Hinweis auf die Anleitung in der Anwendung („Hilfe"), die mit Etappe 16 entstanden ist. Keine Änderung an der Systembeschreibung. |
```

**Warum die Fassung steigt, obwohl sich ein Satz ändert:** Das Dokument liegt
als 0.1.2 beim Steuerberater. GoBD Rz. 154 verlangt versionierte, historisch
nachvollziehbare Änderungen — eine stille Änderung an einem Dokument, das
ausser Haus ist, wäre genau der Fehler, den die Regel verhindert.

- [ ] **Step 3: Verifikation und Commit**

```sh
npm run vd:abgleich && npm run text:umlaute
git add CLAUDE.md docs/verfahrensdokumentation.md
git commit -m "docs: layering note for src/hilfe and pointer from the procedure documentation"
```

---

## Task 12: Die Messung

Ohne sie ist die Etappe nicht fertig: Zwei Werte im Code (`max-h-[60vh]`, die
Frage `md:flex-wrap`) stehen ausdrücklich unter Vorbehalt der Messung, und die
Höhe, die die Kasse zurückgewinnt, ist die Begründung der ganzen Etappe.

**Files:**
- Create: `ae_localdocs/handabnahme-etappe-16.md` (ungetrackt)
- Modify: `docs/superpowers/specs/2026-09-18-…-design.md` (Abschnitt „Messung")
- ggf. Modify: `src/components/Shell.tsx` (Messwert in den Kommentar, Klassen
  nach Befund)

- [ ] **Step 1: Vorbereitung**

- `npm run dev`, Anmeldung als **Admin** (dev). Anna bleibt `benutzer` — eine
  angehobene Rolle macht `test:db` rot (Memory „Rolle anheben macht pgTAP
  rot").
- Chrome klemmt bei ~510 px: Die schmalen Breiten werden im `<iframe>`
  gemessen oder mit dem lokalen Playwright (WebKit 26.5, Firefox 153).
- Die Konsole **vor** dem ersten Schritt lesen.

- [ ] **Step 2: 768 px — die Zeile ab Tablet**

Trägt die Admin-Zeile Kasse, Bestand, Abschluss, Stammdaten ▾, Lager ▾,
Berichte ▾, Nutzer, Hilfe **eine** Zeile? Gemessen wird die Breite des `<nav>`
gegen die Summe der Kindbreiten. Bricht sie um: `md:flex-wrap` oder
`md:text-sm` — die Messung entscheidet, nicht der Plan. **Nicht**
`overflow-x-auto`, das schnitte die Popover ab.

- [ ] **Step 3: 390 × 844 und 375 × 667 auf der Kasse**

Als Admin auf `/`:

1. Höhe von `<main>` vor und nach dieser Etappe (erwartet: +53 px).
2. Menü öffnen, „Stammdaten" aufklappen — sind alle Einträge erreichbar? Ist
   `60vh` der richtige Wert, oder schneidet er zu früh? Der **gemessene** Wert
   kommt mit Datum in den Kommentar am `<nav>`.
3. Escape schliesst, Fokus steht auf „Menü".
4. Dieselbe Runde auf `/bestand` (nicht `breit`, die Seite scrollt selbst).

- [ ] **Step 4: 360 px — die Kopfzeile**

Bleiben h1, „Abmelden" und „Menü" in einer Zeile? Rückfall, falls nicht:
Menü-Knopf unter `sm` nur mit Symbol und `aria-label="Menü"` (Name konstant,
Umschalter-Regel bleibt gewahrt).

- [ ] **Step 5: Die Navigationssperre am Gerät**

Kasse, Kachel antippen, Netz kappen, „Kassieren" → „Buchen"; Menü öffnen,
„Bestand" tippen → „Kasse verlassen?"; „Auf der Kasse bleiben" → Menü noch
offen, Fokus auf „Bestand"; „Trotzdem verlassen" → Menü zu, Bestand offen.

- [ ] **Step 6: WebKit**

`pointerdown` ausserhalb schliesst ein Popover (iOS-Safari) — der eine Punkt,
den jsdom nicht messen kann.

- [ ] **Step 7: Protokoll und Commit**

Protokoll nach `ae_localdocs/handabnahme-etappe-16.md` (Form wie
`handabnahme-etappe-14.md`), Ergebnis in den Abschnitt „Messung" des
Design-Dokuments — **mit Zahlen**, nicht mit „sieht gut aus".

```sh
git add docs/superpowers/specs/2026-09-18-etappe-16-navigation-hilfe-design.md src/components/Shell.tsx
git commit -m "docs: stage 16 measurement at 768, 390 and 360 px"
```

---

## Task 13: PR, CI, Merge, Nachschau

- [ ] **Step 1: Der vollständige Lauf**

```sh
npm test            # erwartet 1377 + die neuen Faelle, alle gruen
npm run test:tools  # 67
npm run typecheck
npm run lint
npm run text:umlaute
npm run vd:abgleich
npm run test:db     # unveraendert 1567 — keine DB-Aenderung, Anna bleibt benutzer
```

Wird `npm test` rot: **zuerst die Vollausgabe sichern**, bevor irgendetwas
anderes passiert. `| grep 'Tests '` fängt die Zusammenfassung, aber nicht die
`FAIL`-Zeile mit dem Namen.

Zwei Proben flackern nachweislich schon vor dieser Etappe und sind **nicht**
ihr Werk: `Nutzer.dom.test.tsx > „legt an und zeigt danach den Startcode"`
(~1 von 40 Läufen) und `Druckseiten.dom.test.tsx > DruckInventur`. Tritt eine
davon auf, wird sie als solche benannt und nicht dieser Etappe angehängt.

- [ ] **Step 2: PR**

Beschreibung: die fünf Nutzerentscheidungen, die zwei Befunde, was gemessen
wurde, was ausserhalb des Umfangs blieb. Keine Migration, kein `auth-konfig`,
kein neuer Fehlercode.

- [ ] **Step 3: Merge und Nachschau**

Fast-Forward auf `main` — **der Merge ist das Deployment**. Danach die
Live-Site laden und `/hilfe` als Benutzer, Verwalter und Admin ansehen: Zeigt
jede Rolle genau ihre Abschnitte? Springt ein Anker? Öffnet das Menü am
Telefon?

---

## Anhang — Fakten für die Hilfetexte (aus dem Code gelesen, 18.09.2026)

**Nicht vorhanden, nicht erfinden:** Offlinepuffer, Teilstorno, Preisliste an
der Kasse wechseln, Sonderliste bearbeiten/löschen, Zählliste von der
Zählungsseite drucken, Gegenbon stornieren, Wareneingang ändern, Konto
löschen, CSV der Bewegungsdaten. „Sieben Tage" ist keine Frist, nur eine
Plausibilitätsschranke (SK030).

| Punkt | Wer | Kern der Handgriffe (exakte Beschriftungen) | Worauf achten |
| --- | --- | --- | --- |
| Kasse `/` | alle | Reiter/„Artikel suchen" → Kachel antippen → Menge „−"/„+" → „Kassieren" → Dialog „Bezahlen": „Gegeben" (freiwillig) → „Buchen" → „Bon gebucht" | Sonderliste nur als Zeile „Sonderliste aktiv: …", Wechsel unter Preislisten. „Keine Antwort vom Server" → „Bon erneut senden"/„Bon verwerfen", nie doppelt. „Kasse verlassen?" solange ein Versuch offen ist. „Kasse neu laden" neben dem Suchfeld. Nullbestand erlaubt („negativ"). „Kein Preis hinterlegt" = nicht antippbar. |
| Bestand `/bestand` | alle | Filter „Alle"/„Unter Mindestbestand"/„Negativ"/„Bestellvorschlag" (ab Verwalter) → Tabelle → „Neu laden" | Markierungen „negativ", „unter Mindestbestand", „inaktiv" im Text. Negativ = fehlender Wareneingang oder überfällige Inventur. Bestellvorschlag ist eigene Tabelle (Zielbestand, Gebinde). |
| Abschluss `/abschluss` | alle (gegenzeichnen ab Verwalter, korrigieren nur Admin) | „Kasse eröffnen" → „Gezähltes Wechselgeld" → „Eröffnen". „Bargeldvorgang buchen": „Einlage"/„Entnahme"/„Trinkgeld", „Betrag", „Kommentar" → „Buchen". „Kasse abschließen": 15 Stückelungsfelder, „Wechselgeld, das im Kasten bleibt", „Gegenzeichnung (freiwillig)", „Anlass" → „Abschließen" → „Ja, abschließen" | Blindzählung: Soll erscheint erst nach dem Buchen. Entnahme braucht Kommentar (≥ 3 Zeichen). Abschluss unveränderlich. Eröffnung jederzeit möglich, nie nötig; zweite Eröffnung nur Warnung. Verlauf: 20 Zeilen, „Ansehen". Eigenen Abschluss zeichnet niemand gegen. Wiederholung nach Netzabbruch sicher. |
| Artikel | ab Verwalter | „Neu"/„Bearbeiten" → „Bezeichnung" (Pflicht), „Größe", „Kategorie", „Gebindegröße", „Mindestbestand", „Zielbestand", „Aktiv", „Verkaufspreis", „Einstandspreis" → „Speichern"; „Löschen" → „Endgültig löschen" | Preisänderungen werden angehängt (Historie). Löschen nur ohne Verkäufe, sonst „Aktiv" abwählen. Ohne Kategorie kein Artikel. Preisspalte zeigt Standardpreis. |
| Kategorien | ab Verwalter | „Neu" → „Bezeichnung", „Sortierung", „Aktiv" → „Speichern"; „Löschen" | Sortierung ganze Zahl, negativ erlaubt. Deaktivierte Kategorie fehlt an der Kasse. |
| Lieferanten | ab Verwalter | „Neu" → „Name" (Pflicht), „Kontakt", „Aktiv" → „Speichern" | Nur aktive Lieferanten stehen im Einkauf zur Wahl. |
| Einkauf | ab Verwalter | Liste mit „Von"/„Bis"/„Lieferant"/„Artikel" → „Filtern". „Neu" → „Wareneingang erfassen": „Lieferant", „Lieferdatum", je Position „Artikel", „Anzahl Gebinde", „Preis je Gebinde", „Position hinzufügen" → „Wareneingang buchen" | Gebuchter Wareneingang unveränderlich; Heilung über Zählung und Artikelpflege. Ungebuchter Lieferschein löst beim Verlassen die Rückfrage aus. Sperrgründe stehen als Satz neben dem Knopf. |
| Zählung | ab Verwalter | Felder mit geführtem Bestand vorbefüllt → nur Abweichendes ändern → „Womit hängt die Zählung zusammen?" (Pflicht, ≥ 3 Zeichen) → „Zählung buchen" | Gebucht wird nur die Differenz. Negativ wird abgewiesen. Zählliste drucken liegt bei Inventur. |
| Inventur | ab Verwalter | „Zählliste drucken" (blind, ohne Soll) → im Lager zählen → „Neue Inventur" → je Zeile „Ist-Menge" oder „Stimmt" → „Bemerkung (freiwillig)" → „Inventur buchen" → „Zum Inventurbericht" („Als CSV", „Drucken") | Leere Zeile = „nicht gezählt". Ändert sich der Bestand zwischendurch, lehnt der Server alles ab; betroffene Zeilen markiert, erneut zählen. Bewertete Differenz unvollständig ohne Einkaufspreis. |
| Preislisten | ab Verwalter | „Neu" → „Sonderliste anlegen": „Bezeichnung", „Zeitfenster"/„Wiederholt sich"/„Nur manuell" → „Speichern". Bezeichnung anklicken → „Sonderpreise: …" → „Artikel", „Preis", „Hinzufügen". Zeile „Jetzt aktivieren bis …" → „Gilt bis" → „Aktivieren" | Ohne eigenen Sonderpreis gilt der Standardpreis. Zurück zur Standardliste über deren Zeile „Jetzt aktivieren bis …". Sonderliste nachträglich ändern/löschen gibt es nicht. Benutzer dürfen nicht wechseln. |
| Auswertungen | ab Verwalter | „Von"/„Bis" → „Umsatz je Preisliste" oder „Rangliste je Artikel" → Sortierung „Menge"/„Umsatz"/„Rohertrag" → „Umsatz als CSV"; darunter „Gegenzeichnung als CSV", „Verspätete Bons als CSV" | Rohertrag unvollständig ohne Einstandspreis. Zeile sagt, mit welcher Liste kassiert wurde, nicht zu welchem Preis. Verspätet = Verkaufszeit > 30 min vor Empfang. |
| Monatsabschluss | ab Verwalter | „Monat" (Vormonat vorbelegt) → ggf. „Begründung" (ab 2. Fassung Pflicht) → „Neu erzeugen" → „Fassung N" anklicken → „Als CSV", „Drucken" | Laufender Monat wird abgelehnt. Bericht ist eingefroren; neue Fassung ändert alte nicht. Aktueller Stand: Auswertungen. |
| Bons | ab Verwalter | „Bonnummer" → „Suchen"/„Alle zeigen"; „Weitere laden"; „Stornieren" → „Bon stornieren?" → „Ja, … zurückgegeben" oder „Nein, es lag nie Geld dafür im Kasten" | Der Klick ist die Bestätigung. Ganzer Bon, kein Teilstorno. Gegenbon aus demselben Zähler, selbst nicht stornierbar. Antwort entscheidet, ob Ist und Soll oder nur Soll sinken. |
| Nutzer | nur Admin | „Anlegen" → „Anmeldename", „Anzeigename", „Rolle", „E-Mail-Adresse (freiwillig)" → „Anlegen und Code zeigen" → „Startcode für …" vorlesen → „Fertig". Zeile: „Rolle von …", „Deaktivieren"/„Aktivieren", „Bearbeiten", „Passwort zurücksetzen" | Kein Passwort, ein Startcode zum Vorlesen, gilt eine Stunde. Kein Löschen, nur Deaktivieren. Eigenes Konto ändert ein anderer Admin. Letzter Admin nicht herabstufbar. Erneute Anforderung macht den alten Code ungültig; Lesen wird protokolliert. |

**Einstieg (für alle):** Anmelden mit „Anmeldename" (Name oder E-Mail) und
„Passwort"; „Passwort vergessen?" führt zu „Passwort neu setzen" mit
achtstelligem „Rücksetzcode" vom Admin, gültig eine Stunde, neues Passwort
mindestens 12 Zeichen. Keine Selbstregistrierung. „Abmelden" auf jeder Seite
oben rechts. Rollen: Benutzer (kassieren, Bargeld, Abschluss), Verwalter (dazu
Stammdaten, Lager, Berichte, Storno, Gegenzeichnung), Admin (dazu Nutzer,
Abschlusskorrektur).

**Glossar** (Abschnitt 2 der Spezifikation definiert sie nicht): Gegenbon,
Zeitraum/Periode, Sollbestand, Übergabebetrag, Sonderliste, Übersteuerung,
Mindestbestand, Zielbestand, Startcode/Rücksetzcode, Gegenzeichnung, Anlass,
Fassung, Rohertrag/Einstandspreis, nachträglicher Bon.

**Druckseiten** (ab Verwalter, ohne Navigation): Zählliste von Inventur,
Inventurbericht vom Bericht, Monatsabschluss von der Fassung. PDF über „Als
PDF speichern" im Druckdialog.

## Selbstprüfung dieses Plans

- **Jede Aufgabe hat eine Probe vor dem Code** — ausser 3, 11, 12 und 13, die
  Dokumente und Messungen sind und keine haben können. Dort steht stattdessen
  ein Griff (`vd:abgleich`, `text:umlaute`) oder eine Zahl.
- **Die Schichtung ist an drei Stellen geprüft:** `lib/` importiert kein
  `auth/` (Prädikat), `hilfe/` importiert kein `data/`/`auth/`/`pages/`,
  `components/` darf `auth/` (wie bisher).
- **Die Navigationssperre hat fünf eigene Fälle** (Gruppe offen lassen,
  „Trotzdem verlassen", Navigation ohne Sperrsatz, Öffnen ohne Rückfrage,
  Klick im Dialog) — sie ist das Teuerste, was diese Etappe anfassen könnte.
- **Beide gemessenen Befunde stehen als Zusicherung im Test**, nicht nur als
  Kommentar: `hidden`-Attribut an der Gruppe (Aufgabe 5 und 6), Klasse am
  Menüfeld (Aufgabe 7).
- **Zwei Werte stehen unter Messvorbehalt** und sind als solche markiert:
  `max-h-[60vh]` und die Frage nach `md:flex-wrap` bei 768 px. Der Plan
  entscheidet sie nicht.
- **Kein neuer Fehlercode, keine Migration, keine Änderung an `index.css`** —
  wenn eine Aufgabe eines davon nötig zu machen scheint, ist das ein Halt und
  eine Rückfrage, keine stille Erweiterung.
