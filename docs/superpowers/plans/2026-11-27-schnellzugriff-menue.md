# Schnellzugriff im Menü Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Oben im Menü steht ein Block „Schnell“ mit sechs großen Feldern, die je nach Rolle direkt einen Dialog öffnen. Wer die Kasse mit einem offenen Bon verlässt, wird vorher gefragt.

**Architecture:** Die Felder stehen als Liste `SCHNELL` in `src/lib/navigation.ts` neben der Menüliste. Ein Feld ist ein gewöhnlicher Link mit dem Parameter `?aktion=…`. Die Zielseite liest ihn über den neuen Hook `useAktion`, wartet auf frische Daten, ruft ihren eigenen Öffner und entfernt den Parameter mit `replace`. Die Shell zeigt den Block als Baustein `Schnellzugriff`: unter 64rem immer offen als Raster im Menü, ab 64rem als aufklappbare Gruppe in der Zeile, ein DOM-Baum, umgeschaltet über `lg:`-Klassen. Die Kasse setzt bei offenem Bon einen eigenen Sperrsatz in die vorhandene Navigationssperre.

**Tech Stack:** React 19, TypeScript, react-router (`Link`, `useSearchParams`), Tailwind, Vitest (`*.test.ts` unter node, `*.dom.test.tsx` unter jsdom). Keine Datenbankänderung.

**Spec:** `docs/superpowers/specs/2026-11-27-schnellzugriff-menue-design.md` (freigegeben 27.11.2026). Verbindlich daneben: `spezifikation_scheunenkasse.md` (3.18) und `CLAUDE.md`.

## Global Constraints

- **Branch** `feat/schnellzugriff-menue` (angelegt, Entwurf committet als 2ad742e). Der Plan kommt mit dem ersten Task-Commit dazu.
- **Dateien immer mit Namen stagen.** Nie `Scheunen Kasse.pdf`, `IMG_2688 Kopie.heic`, `18-02-16-Kassenbons-RalfR-1.jpg`, `.superpowers/`, `.playwright-mcp/`.
- **Bildschirmtexte, wörtlich:**
  - Bezeichnung des Blocks: „Schnell“
  - Felder: „Geld eingelegt“, „Geld entnommen“, „Geld in den Tresor geben“, „Bruch eintragen“, „Festpreise“, „Lieferung erfassen“
  - Hinweis auf „Bestand“: „Beim Getränk „Bruch eintragen“ tippen.“
  - Sperrsatz bei offenem Bon: „Der offene Bon ist noch nicht kassiert und geht dabei verloren.“
- **Schreibregeln:** unpersönlich, keine Gedankenstriche (U+2013/U+2014), typografische Anführungszeichen „…“ in jedem Bildschirmsatz. Prüfung mit `npm run text:woerter` und `npm run text:umlaute`.
- **Schichtung:** `src/lib/` importiert nie `components/`, `pages/` oder `auth/`. Die Rolle kommt als Prädikat `darf: (ab: Rolle) => boolean` herein. Symbole der Felder werden im Baustein zugeordnet, nicht in `lib/`.
- **Ein Baum:** keine zweite Kopie der Felder für die Zeile ab 64rem. Der Block schaltet über Klassen, **nie** über das Attribut `hidden` (Preflight setzt `[hidden] { display: none !important }`, `Shell.tsx:50`).
- **Keine Überschriftenelemente in der Navigation** (`Shell.tsx:58`): „Schnell“ benennt die Liste über `aria-labelledby`.
- **Kasse unberührt:** keine neue Zeile, keine Höhenänderung, kein neuer Knopf auf der Kassenseite.
- **Rückfrage-Ausnahme:** Die Shell vergleicht beim Verlassen nur den Pfad ohne `?…` und `#…` mit dem Standort.

## Review Focus

1. **Zurück und Neuladen öffnen nichts erneut.** Nach dem Öffnen steht der Parameter nicht mehr in der Adresse. Test in Task 3.
2. **Ein von Hand getippter Link ohne Recht** (Benutzer auf `/?aktion=festpreise`) öffnet nichts, und der Parameter verschwindet. Test in Task 4.
3. **Nachladen scheitert, während ein Wunsch wartet** (kein Netz): kein Dialog, auch nicht später, wenn das Netz wiederkommt. Test in Task 3.
4. **Zwei Felder kurz hintereinander** auf der Abrechnung („Geld entnommen“, dann gleich „Geld in den Tresor geben“): Es öffnet nur der zuletzt gewählte Dialog. Test in Task 3.
5. **Offener Bon und Feld „Festpreise“ auf der Kasse:** keine Rückfrage, der Bon bleibt stehen. Test in Task 5.

---

### Task 1: Felder und Hook `useAktion`

**Files:**
- Modify: `src/lib/navigation.ts`
- Create: `src/lib/useAktion.ts`
- Test: `src/lib/navigation.test.ts`, `src/lib/useAktion.dom.test.tsx`

**Interfaces:**
- Produces:
  - `export type Schnellkennung = 'geld-eingelegt' | 'geld-entnommen' | 'tresor' | 'bruch' | 'festpreise' | 'lieferung'`
  - `export interface Schnellfeld { kennung: Schnellkennung; zu: string; text: string; ab?: Rolle }`
  - `export const SCHNELL: readonly Schnellfeld[]` in dieser Reihenfolge:

    | kennung | zu | text | ab |
    | --- | --- | --- | --- |
    | geld-eingelegt | `/abschluss?aktion=geld-eingelegt` | Geld eingelegt | |
    | geld-entnommen | `/abschluss?aktion=geld-entnommen` | Geld entnommen | |
    | tresor | `/abschluss?aktion=tresor` | Geld in den Tresor geben | |
    | bruch | `/bestand?aktion=bruch` | Bruch eintragen | |
    | festpreise | `/?aktion=festpreise` | Festpreise | verwalter |
    | lieferung | `/verwaltung/einkauf/neu` | Lieferung erfassen | verwalter |

  - `export function sichtbareSchnellfelder(darf: (ab: Rolle) => boolean): Schnellfeld[]`
  - `export function pfadVon(zu: string): string`: `zu` ohne `?…` und `#…`
  - `export function useAktion<K extends string>(erlaubt: readonly K[]): { aktion: K | null; erledigt: () => void }` in `src/lib/useAktion.ts`. Liest `aktion` aus `useSearchParams()`. `aktion` ist `null`, wenn der Parameter fehlt oder nicht in `erlaubt` steht. `erledigt()` entfernt nur den Parameter `aktion`, mit `{ replace: true }`. Andere Parameter bleiben stehen.

- [ ] **Step 1: Write the failing tests**

`navigation.test.ts`:
- `sichtbareSchnellfelder(() => false)` liefert die Kennungen `['geld-eingelegt', 'geld-entnommen', 'tresor', 'bruch']`.
- `sichtbareSchnellfelder(() => true)` liefert alle sechs in Tabellenreihenfolge.
- Jedes `text` ist in `SCHNELL` eindeutig und enthält weder U+2013 noch U+2014.
- `pfadVon('/abschluss?aktion=tresor')` ist `'/abschluss'`, `pfadVon('/?aktion=festpreise')` ist `'/'`, `pfadVon('/hilfe#einkauf')` ist `'/hilfe'`, `pfadVon('/bestand')` ist `'/bestand'`.
- Jeder Pfad `pfadVon(feld.zu)` ist ein `zu` aus `alleMenuepunkte()` oder `'/verwaltung/einkauf/neu'`. Wird eine Route umbenannt, soll der Test sie hier mitziehen lassen.

`useAktion.dom.test.tsx` (Hook in einer Testkomponente unter `MemoryRouter` mit `initialEntries`, Standort über `useLocation` ausgegeben):
- `/abschluss?aktion=tresor` mit `erlaubt = ['tresor']` → `aktion === 'tresor'`.
- `/abschluss?aktion=unsinn` → `aktion === null`.
- `/abschluss?aktion=tresor&x=1`, dann `erledigt()` → Standort `/abschluss?x=1`, `aktion === null`.
- `erledigt()` ersetzt den Eintrag im Verlauf und legt keinen neuen an. Prüfung: Nach `navigate(-1)` steht der Eintrag **vor** `/abschluss?aktion=tresor` da, nicht `/abschluss`.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/lib/navigation.test.ts src/lib/useAktion.dom.test.tsx`
Expected: FAIL, `sichtbareSchnellfelder`, `pfadVon` und `useAktion` sind nicht definiert.

- [ ] **Step 3: Implement** `SCHNELL`, `sichtbareSchnellfelder`, `pfadVon` in `navigation.ts` und `useAktion` in `useAktion.ts`. Der Filter arbeitet wie `sichtbareNavigation`: fail-closed, wenn `ab` gesetzt ist und `darf` nein sagt. `useAktion` darf in `lib/` liegen, weil es nur `react-router` braucht.

- [ ] **Step 4: Run tests, expect PASS** (gleicher Befehl), dazu `npx tsc -b --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/navigation.ts src/lib/navigation.test.ts src/lib/useAktion.ts src/lib/useAktion.dom.test.tsx docs/superpowers/plans/2026-11-27-schnellzugriff-menue.md
git commit -m "feat(nav): add quick action list and the aktion search parameter hook"
```

---

### Task 2: Block „Schnell“ in der Shell

**Files:**
- Create: `src/components/Schnellzugriff.tsx`
- Modify: `src/components/Shell.tsx` (Zustand `offeneGruppe`, `beiPunkt` Z. 149–161, `<nav>` Z. 304–326)
- Test: `src/components/Schnellzugriff.dom.test.tsx`, `src/components/Shell.dom.test.tsx`

**Interfaces:**
- Consumes: `Schnellfeld`, `sichtbareSchnellfelder`, `pfadVon` (Task 1).
- Produces: `export function Schnellzugriff(props: { felder: Schnellfeld[]; offen: boolean; onWechsel: (offen: boolean) => void; beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void }): JSX.Element`

Aufbau, festgelegt:
- Äußeres `div` mit `relative`, `bereichRef` und `beiTaste` aus `useAufklapper(offen, () => onWechsel(false))`, wie in `Navigationsgruppe.tsx`.
- Ein `span` mit `id={bezeichnungId}` und dem Text „Schnell“, Klassen `lg:hidden`.
- Ein `Aufklappknopf` mit dem Text „Schnell“ und `Pfeilsymbol`, Klassen `hidden lg:inline-flex`, `steuert` = die Listen-ID.
- `<ul aria-labelledby={bezeichnungId}>` mit Klassen `grid grid-cols-2 gap-2` unter 64rem; ab 64rem `${offen ? 'lg:flex' : 'lg:hidden'} lg:absolute lg:left-0 lg:top-full lg:z-10 lg:mt-1 lg:min-w-56 lg:flex-col lg:gap-1 lg:rounded-kachel lg:border lg:border-rand lg:bg-flaeche lg:p-1`. **Kein** `hidden`-Attribut.
- Jedes Feld ist ein `<Link to={feld.zu}>` (kein `NavLink`: der markierte die Felder, sobald der Pfad passt) mit `min-h-touch-kasse`, `Handlungssymbol` und dem Text. `onClick={(e) => beiPunkt(e, feld.zu)}`.
- Symbole: Die Zuordnung liegt als `Record<Schnellkennung, Symbolname>` im Baustein. Die Wahl aus `PFADE` (`handlungssymbolPfade.tsx`) überlässt der Entwurf dem Bauenden. Fest sind nur `bruch` für „Bruch eintragen“, `einschalten` für „Festpreise“ wie am Knopf der Kasse und `foto` für „Lieferung erfassen“. Kein neues Symbol.

In der Shell:
- `offeneGruppe` wird `Gruppenkennung | 'schnell' | null`. Das Akkordeon bleibt dasselbe: Öffnet „Schnell“, schließt eine offene Gruppe, und umgekehrt.
- `const schnell = sichtbareSchnellfelder((ab) => hatMindestensRolle(profil?.rolle, ab))`. Steht als erstes Kind in `<nav>`, nur wenn `schnell.length > 0`.
- `beiPunkt`: Die Bedingung wird `sperrsatz !== null && pfadVon(zu) !== pathname`. Der Kommentar Z. 135–148 wird nachgezogen. Grund: `/?aktion=festpreise` ist nie `/`, und ohne die Änderung liefe eine falsche Rückfrage auf, während die Kasse bucht.

- [ ] **Step 1: Write the failing tests**

`Schnellzugriff.dom.test.tsx`:
- Rendert vier Links mit den Namen der Benutzerfelder; ihr `href` ist das jeweilige `zu`.
- Die Liste hat den zugänglichen Namen „Schnell“ (`getByRole('list', { name: 'Schnell' })`).
- Kein Element im Baustein trägt das Attribut `hidden`.
- Bei `offen = false` trägt die Liste `lg:hidden`, bei `offen = true` trägt sie `lg:flex`.
- Ein Klick auf den Knopf „Schnell“ ruft `onWechsel(true)`, im offenen Zustand `onWechsel(false)`. Escape im offenen Zustand ruft `onWechsel(false)`.
- Ein Klick auf „Geld entnommen“ ruft `beiPunkt` mit `'/abschluss?aktion=geld-entnommen'`.

`Shell.dom.test.tsx` (vorhandenes Gerüst Z. 50–75):
- Rolle Benutzer, Menü offen: Die Liste „Schnell“ steht vor dem Link „Kasse“ in der Dokumentreihenfolge und hat vier Links. Rolle Verwalter: sechs.
- Sperrsatz gesetzt, Standort `/`: Ein Klick auf „Festpreise“ zeigt **keinen** Dialog „Kasse verlassen?“, schließt das Menü, und der Standort ist danach `/?aktion=festpreise`.
- Sperrsatz gesetzt, Standort `/`: Ein Klick auf „Geld entnommen“ zeigt den Dialog „Kasse verlassen?“. „Trotzdem verlassen“ führt nach `/abschluss?aktion=geld-entnommen`.
- „Schnell“ öffnen, dann die Gruppe „Lager“ öffnen: Die Liste „Schnell“ trägt wieder `lg:hidden`.
- Alle vorhandenen Fälle bleiben grün.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/components/Schnellzugriff.dom.test.tsx src/components/Shell.dom.test.tsx`

- [ ] **Step 3: Implement** den Baustein und die Shell-Änderungen wie oben.

- [ ] **Step 4: Run tests, expect PASS**, dazu `npx tsc -b --noEmit && npx oxlint && npm run text:woerter`.

- [ ] **Step 5: Commit**

```bash
git add src/components/Schnellzugriff.tsx src/components/Schnellzugriff.dom.test.tsx src/components/Shell.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(nav): show quick actions at the top of the menu"
```

---

### Task 3: Abrechnung öffnet Geld- und Tresordialog aus dem Link

**Files:**
- Modify: `src/pages/Abschluss.tsx` (`neuerBargeldentwurf` Z. 196, `oeffneBargeld` Z. 406, `oeffneTresor` Z. 414)
- Test: `src/pages/Abschluss.dom.test.tsx`

**Interfaces:**
- Consumes: `useAktion` (Task 1).
- Produces: `oeffneBargeld(typ?: 'einlage' | 'entnahme')`, Vorgabe `'einlage'`. `neuerBargeldentwurf(typ: 'einlage' | 'entnahme' = 'einlage')`.

Verhalten, festgelegt:
- `const { aktion, erledigt } = useAktion(['geld-eingelegt', 'geld-entnommen', 'tresor'] as const)`
- Lokaler Zustand `wunsch: { aktion; abDurchlauf: number } | null`.
- Erscheint eine `aktion`:
  - Ist `periode.phase === 'laedt'` (erster Ladevorgang), dann `abDurchlauf = -1`. Sonst `periode.neuLaden()` und `bargeld.neuLaden()` aufrufen und `abDurchlauf = periode.durchlaeufe` setzen.
  - `wunsch` setzen, dann sofort `erledigt()`.
  - Ein neuer Wunsch ersetzt einen wartenden.
- Geöffnet wird, sobald `periode.phase === 'bereit' && bargeld.phase === 'bereit' && !arbeitet && periode.durchlaeufe > wunsch.abDurchlauf`:
  - mit `hatPeriode`: geld-eingelegt → `oeffneBargeld('einlage')`, geld-entnommen → `oeffneBargeld('entnahme')`, tresor → `oeffneTresor()`;
  - ohne `hatPeriode`: nichts öffnen.
  - In beiden Fällen danach `wunsch = null`.
- `periode.phase === 'fehler'` oder `bargeld.phase === 'fehler'`, während ein Wunsch wartet → `wunsch = null`, kein Dialog.
- Der eigene Knopf „Geld ein- oder austragen“ ruft weiter `oeffneBargeld()` ohne Art.
- **Testgerüst:** Der Render-Helfer (Z. 175) bekommt einen `MemoryRouter` mit `initialEntries` und eine Möglichkeit, den Standort zu lesen. Der Kopfkommentar Z. 55 („KEIN MemoryRouter“) wird nachgezogen.

- [ ] **Step 1: Write the failing tests**
- `/abschluss?aktion=geld-entnommen` mit offenem Zeitraum: Der Dialog „Geld ein- oder austragen“ ist offen, „Geld entnommen“ ist gewählt, das Zweckfeld steht da. Der Standort ist danach `/abschluss`.
- `/abschluss?aktion=geld-eingelegt`: Dialog offen, „Geld eingelegt“ gewählt.
- `/abschluss?aktion=tresor`: Dialog „Geld in den Tresor geben“ offen.
- Ohne Anfangsgeld (`hatVorgaenger: false`) und `?aktion=tresor`: kein Dialog, „Anfangsgeld eintragen“ steht da, der Standort ist `/abschluss`.
- **Schon auf der Seite:** Seite auf `/abschluss` geladen, dann Navigation nach `/abschluss?aktion=geld-entnommen`. `ladePeriode` wird ein zweites Mal gerufen, und der Dialog öffnet erst, **nachdem** dieser zweite Aufruf aufgelöst ist. Prüfung mit einem zurückgehaltenen Promise: vor dem Auflösen kein Dialog, danach Dialog.
- **Review Focus 3:** Das zweite `ladePeriode` wird abgelehnt → kein Dialog. Danach `neuLaden` über die Seite erfolgreich → weiterhin kein Dialog.
- **Review Focus 4:** Schon auf der Seite, zurückgehaltenes Nachladen, nacheinander `?aktion=geld-entnommen` und `?aktion=tresor`, dann auflösen → nur „Geld in den Tresor geben“ ist offen.
- **Review Focus 1:** Nach dem Öffnen aus `?aktion=geld-entnommen` den Dialog schließen und `navigate(-1)` → kein Dialog öffnet sich.
- Ein Klick auf den Knopf „Geld ein- oder austragen“ öffnet weiter mit „Geld eingelegt“.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/pages/Abschluss.dom.test.tsx`

- [ ] **Step 3: Implement** wie festgelegt. Ob das Öffnen in einem Effekt läuft oder als Zustandsanpassung beim Rendern (Muster `Shell.tsx` R152), entscheidet der Bauende. `npx oxlint` muss ohne Unterdrückung grün sein, auch für `react(set-state-in-effect)`. Die Wahl steht mit Grund im Kommentar.

- [ ] **Step 4: Run tests, expect PASS**, dazu `npx tsc -b --noEmit && npx oxlint`.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Abschluss.tsx src/pages/Abschluss.dom.test.tsx
git commit -m "feat(abrechnung): open cash and safe dialogs from a quick action link"
```

---

### Task 4: Kasse öffnet „Festpreise“ aus dem Link

**Files:**
- Modify: `src/pages/Kasse.tsx` (`festpreiseKnopf` Z. 866–883)
- Test: `src/pages/Kasse.dom.test.tsx`

**Interfaces:**
- Consumes: `useAktion` (Task 1).
- Produces: `function oeffneFestpreise(): void` in `Kasse`, der bisherige Inhalt des `onClick`: Abbruch bei `gesperrt`, `setFestpreiseOffen(true)`, `beiNeuLaden()`. Der Knopf ruft ihn auf.

Verhalten, festgelegt:
- `const { aktion, erledigt } = useAktion(['festpreise'] as const)`
- `aktion === 'festpreise'`:
  - Ohne `darfVerwalten` oder bei `gesperrt`: `erledigt()`, kein Dialog.
  - Bei `zustand.phase === 'fehler'`: `erledigt()`, kein Dialog.
  - Bei `zustand.phase === 'bereit'`: `oeffneFestpreise()`, dann `erledigt()`. Frisch geladen wird über `beiNeuLaden()` im Öffner, wie heute beim Knopf.
  - Bei `zustand.phase === 'laedt'`: warten, nicht verbrauchen.

- [ ] **Step 1: Write the failing tests**
- Verwalter auf `/?aktion=festpreise`: Nach dem Laden ist der Dialog „Festpreise“ offen, `ladeKasse` wurde ein zweites Mal gerufen, der Standort ist `/`.
- **Review Focus 2:** Benutzer auf `/?aktion=festpreise`: kein Dialog, der Standort ist `/`.
- Verwalter, Bon ohne Antwort (vorhandenes Muster für `ohneAntwort`), dann Navigation nach `/?aktion=festpreise`: kein Dialog, der Knopf „Festpreise“ ist gesperrt, der Standort ist `/`.
- Der Knopf „Festpreise“ öffnet weiter wie bisher; die vorhandenen Fälle bleiben grün.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/pages/Kasse.dom.test.tsx`

- [ ] **Step 3: Implement** wie festgelegt.

- [ ] **Step 4: Run tests, expect PASS**, dazu `npx tsc -b --noEmit && npx oxlint`.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Kasse.tsx src/pages/Kasse.dom.test.tsx
git commit -m "feat(kasse): open the Festpreise dialog from a quick action link"
```

---

### Task 5: Rückfrage beim Verlassen der Kasse mit offenem Bon

**Files:**
- Modify: `src/pages/Kasse.tsx` (Sperrsatz-Effekt Z. 357–381)
- Test: `src/pages/Kasse.dom.test.tsx`, `src/components/Shell.dom.test.tsx` (nur falls ein Fall die genaue Aufruffolge von `setzeSperrsatz` prüft)

**Interfaces:**
- Produces: `const OFFENER_BON_SATZ = 'Der offene Bon ist noch nicht kassiert und geht dabei verloren.'` in `Kasse.tsx`, neben `OHNE_ANTWORT_SATZ`.

Verhalten, festgelegt:
- `const bonOffen = bon !== null && bon.positionen.length > 0`
- `const sperrsatz = gesperrt ? OHNE_ANTWORT_SATZ : bonOffen ? OFFENER_BON_SATZ : null`
- Ein einziger Effekt an `[sperrsatz, setzeSperrsatz]` in der Wachenform des heutigen Effekts: `if (sperrsatz === null) return`, setzen, beim Aufräumen `null`.
- Der Kommentar über die Aufrufzahl („genau zwei Aufrufe“) wird nachgezogen: Ein Bon, der erst offen ist und dann gebucht wird, wechselt den Satz.
- `beforeunload` bleibt **nur** an `gesperrt`. Ein offener Bon beim Neuladen des Browsers ist nicht Teil des Entwurfs.

- [ ] **Step 1: Write the failing tests**
- Leerer Bon: `setzeSperrsatz` wurde nie mit einem Satz gerufen.
- Ein Getränk angetippt: der Sperrsatz ist `OFFENER_BON_SATZ`. Position wieder entfernt: der Sperrsatz ist `null`.
- Bon offen, dann Kassieren läuft: der Sperrsatz ist `OHNE_ANTWORT_SATZ`. Danach erfolgreich gebucht, der Bon ist leer: `null`.
- Shell und Kasse zusammen (vorhandenes Gerüst, das beide rendert, sonst im Shell-Test mit gesetztem Satz): Bon offen, Klick auf „Bestand“ → Dialog „Kasse verlassen?“ mit dem Satz `OFFENER_BON_SATZ`. „Auf der Kasse bleiben“ → die Position steht noch da.
- **Review Focus 5:** Verwalter, Bon offen, Klick auf das Feld „Festpreise“ im Block „Schnell“ → kein Dialog „Kasse verlassen?“, der Dialog „Festpreise“ öffnet, die Position steht noch da.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/pages/Kasse.dom.test.tsx src/components/Shell.dom.test.tsx`

- [ ] **Step 3: Implement** wie festgelegt.

- [ ] **Step 4: Run tests, expect PASS**, dazu `npx tsc -b --noEmit && npx oxlint && npm run text:woerter`.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Kasse.tsx src/pages/Kasse.dom.test.tsx src/components/Shell.dom.test.tsx
git commit -m "feat(kasse): ask before leaving the register with an open bon"
```

---

### Task 6: Bestand zeigt den Bruch-Hinweis

**Files:**
- Modify: `src/pages/Bestand.tsx` (Zustand bei `bruchZiel` Z. 328, Kopf der Seite)
- Test: `src/pages/Bestand.dom.test.tsx`

**Interfaces:**
- Consumes: `useAktion` (Task 1).

Verhalten, festgelegt:
- `const { aktion, erledigt } = useAktion(['bruch'] as const)`
- Erscheint `aktion === 'bruch'`: lokaler Zustand `bruchHinweis = true`, dann `erledigt()`.
- Solange `bruchHinweis`, steht über der Getränkeliste `<Hinweis>` (Art `info`) mit dem Satz „Beim Getränk „Bruch eintragen“ tippen.“
- `bruchHinweis = false`, sobald ein Bruch-Dialog öffnet (`setBruchZiel` mit einer Zeile).

- [ ] **Step 1: Write the failing tests**
- `/bestand?aktion=bruch`: Der Hinweis steht da, der Standort ist `/bestand`.
- Klick auf „Bruch eintragen“ an einer Zeile: Der Dialog öffnet, und nach dem Schließen steht der Hinweis nicht mehr da.
- `/bestand` ohne Parameter: kein Hinweis.
- Benutzer und Verwalter sehen den Hinweis gleich.

- [ ] **Step 2: Run tests, expect FAIL**

Run: `npx vitest run src/pages/Bestand.dom.test.tsx`

- [ ] **Step 3: Implement** wie festgelegt.

- [ ] **Step 4: Run tests, expect PASS**, dazu `npx tsc -b --noEmit && npx oxlint && npm run text:woerter`.

- [ ] **Step 5: Commit**

```bash
git add src/pages/Bestand.tsx src/pages/Bestand.dom.test.tsx
git commit -m "feat(bestand): point to the bruch button when coming from a quick action"
```

---

### Task 7: Hilfe, Spezifikation 3.19, Messung der Zeile, Schlussprüfung

**Files:**
- Modify: `src/hilfe/inhalt.tsx` (`EINSTIEG` Z. 56–92, Kassenabschnitt Z. 563–566), `src/hilfe/inhalt.test.tsx`, falls ein Satz dort wörtlich geprüft wird
- Modify: `spezifikation_scheunenkasse.md` (Kopf, F-70, neue F-75)

- [ ] **Step 1: Hilfe**
  - In `EINSTIEG` einen Absatz **„Schnell:“** nach „Abmelden“: Er nennt die vier Felder für alle Rollen und die zwei weiteren für Verwalter und Admin, sagt, dass ein Tipp den Dialog öffnet und „Bruch eintragen“ auf „Bestand“ führt, und dass die Felder ab 64rem unter „Schnell“ in der Zeile stehen.
  - Satz „Abmelden“ (Z. 77–81) und Kassenabschnitt (Z. 564): Die Rückfrage kommt auch, wenn ein Bon angefangen und noch nicht kassiert ist.
  - Wörter wie in den Global Constraints. Run: `npx vitest run src/hilfe src/pages/Hilfe.dom.test.tsx`. Expected: PASS.

- [ ] **Step 2: Breite der Zeile messen**
  - `npx vite build`, dann `npx vite preview` und mit Playwright in Chromium, WebKit und Firefox die Seite als Admin bei 1024 px Breite rendern. Weg ohne Anmeldung wie in der Memory „Handabnahme im Browser“ (renderToStaticMarkup der Shell mit Admin-Profil gegen das gebaute CSS).
  - Gemessen werden die Breite des Inhalts der `<nav>` und `scrollWidth` gegen `innerWidth`, mit „Getränke und Preise“ als aktiver Gruppe wie bei der Messung von 3.18.
  - Expected: eine Zeile, `scrollWidth === innerWidth`. **Passt sie nicht, stoppen und melden**, nicht kürzen oder die Schwelle verschieben.

- [ ] **Step 3: Spezifikation 3.19**
  - Kopf: `Version 3.19`, `Stand: 27.11.2026`, „Änderung 3.19“ über 3.18. Inhalt: Block „Schnell“, die sechs Felder mit Rollen, der Parameter `aktion` und seine Regeln (frisch laden, dann öffnen; Parameter mit `replace` entfernen; die drei Fälle, in denen nur die Seite öffnet), die Pfadregel der Rückfrage, die Rückfrage bei offenem Bon, die Messwerte aus Step 2. Keine Migration, keine Änderung an Rechten.
  - Neue **F-75** nach F-74: der Block als Anforderung, mit Verweis auf den Entwurf.
  - **F-70**, Ergänzung 3.19: „Schnell“ steht als erster Eintrag; die Rückfrage vor dem Verlassen der Kasse gilt auch bei einem angefangenen Bon.

- [ ] **Step 4: Schlussprüfung**, alle Befehle der CI:

```bash
npx vitest run --coverage && npm run test:tools && npx tsc -b --noEmit && npm run ts:veraltet && npm run text:umlaute && npm run text:woerter && npx oxlint && npx vite build && npm run css:telefon-quer && npm run texterkennung:build
```

Expected: alles grün, die Abdeckungsschwellen halten.

- [ ] **Step 5: Commit**

```bash
git add src/hilfe/inhalt.tsx src/hilfe/inhalt.test.tsx spezifikation_scheunenkasse.md
git commit -m "docs(spec): record quick actions in the menu as 3.19"
```

Danach kein Merge ohne ausdrückliche Freigabe. Offen am Gerät (Entwurf): Menü mit „Schnell“ am Handy hochkant und quer; Zeile ab 64rem am Tablet quer.
