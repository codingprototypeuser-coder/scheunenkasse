# Etappe 16 — Navigation gruppieren und Hilfeseite (F-70, F-71)

Stand: 18.09.2026. Vorgänger: `e189c1f` (eigene Frist für die langsamste Probe
des Baums). Keine Datenbank, keine Migration; der Merge ist das Deployment.

Diese Etappe fasst die Hauptnavigation in Gruppen, versteckt sie unter 48rem
hinter einem Menü und stellt der Anwendung zum ersten Mal eine Hilfe zur
Seite — rollengefiltert aus derselben Liste, aus der die Navigation entsteht.

## Das Problem

Die Hauptnavigation in `src/components/Shell.tsx` ist eine einzige waagerechte
Textzeile mit 14 Punkten: 3 für jede angemeldete Rolle, 10 ab Verwalter, 1 ab
Admin. Sie verhält sich auf jeder Breite gleich — `overflow-x-auto` am `<nav>`,
`shrink-0` an jedem Punkt, keine Gruppen, keine Andeutung, dass es rechts
weitergeht. Am Handy endet sie mitten im Wort („… Kategorien Lie"), und die
hinteren Punkte sind allein durch Wischen erreichbar.

Gewachsen ist das ohne neue Abwägung. Jede Etappe seit „Einkauf" hat den
Zuwachs mit demselben Satz hingenommen, und die Kommentare an der Liste
widersprechen sich inzwischen: Zeile 71 spricht von zehn Verwaltungspunkten,
Zeile 94 von elf, Zeile 84 von „zwölf Punkten", und die einzige Messung im
Kommentar (101 statt 53 px) stammt von sieben Punkten am 08.09.2026. Ein
Kommentar, der die Lage falsch beschreibt, ist schlechter als keiner — er
verhindert die Frage.

Eine Hilfe gibt es nicht. Ein Nutzerhandbuch existiert allein als Kapitel 2 der
Verfahrensdokumentation; es ist an Prüfer gerichtet, liegt im Repository und ist
aus der Anwendung nirgends verlinkt. Wer am Tresen nicht weiter weiss, hat
nichts.

**Ziel:** Eine Navigation, die am Handy alle Punkte gruppiert und ohne
Seitenscrollen erreichbar macht und der Kasse dort ihre Höhe zurückgibt, ab
Tablet in einer Zeile bleibt — und ein 15. Punkt „Hilfe", der jede Funktion
rollengerecht erklärt.

## Die zwei Befunde, die den Bau festlegen

Beide sind am 18.09.2026 in diesem Arbeitsstand nachgemessen worden, nicht aus
einem Plan übernommen.

### 1. Das HTML-Attribut `hidden` ist unwiderruflich

Tailwinds Preflight setzt in `@layer base`:

```css
/* node_modules/tailwindcss/preflight.css:396-398 (Tailwind 4.3.3) */
[hidden]:where(:not([hidden='until-found'])) {
  display: none !important;
}
```

Das `!important` schlägt jede Utility, auch eine mit `md:`-Präfix. Ein Element
mit dem Attribut `hidden` lässt sich durch keine Klasse wieder einblenden.

→ Das Attribut taugt genau für Dinge, die auf **jeder** Breite zu sind: die
**Gruppenlisten**. Zu ist zu, am Handy wie am Desktop. Es taugt **nicht** für
das Handy-Menüfeld, das ab 48rem immer sichtbar sein muss — dort steuern
Klassen (`hidden`/`flex` plus `md:flex`).

### 2. Testing Library liest das Attribut direkt

```js
// node_modules/@testing-library/dom/dist/role-helpers.js:34 (Version 10.4.1)
function isSubtreeInaccessible(element) {
  if (element.hidden === true) {
    return true
  }
  …
  if (window.getComputedStyle(element).display === 'none') {
```

Die Attributprüfung steht **vor** jedem Blick in ein Stylesheet. Eine per
Attribut geschlossene Gruppenliste ist in jsdom also ehrlich unsichtbar für
`getByRole` — die Tests öffnen die Gruppe per Knopf, so wie eine Person es tut.
Eine per Klasse verborgene Fläche ist es nicht: jsdom rechnet kein Layout und
kennt die Tailwind-Klassen nicht. Für das Menüfeld gilt deshalb die
Hauspräzedenz, die **Klasse** zuzusichern (`Shell.dom.test.tsx:305-308`), plus
`aria-expanded` am Knopf.

Kein `matchMedia`. Es wäre ein zweiter Eigentümer des 48rem-Haltepunkts neben
den `md:`-Klassen und bräuchte zusätzlich eine Nachrüstung in `setupDom.ts`,
weil jsdom es nicht mitbringt.

## Die fünf Entscheidungen des Nutzers (18.09.2026, je Einzelfrage)

1. **Handy (< 48rem):** Die Leiste verschwindet. Ein Knopf „Menü" in der
   Kopfzeile öffnet ein Feld unter der Kopfzeile. Die Kasse gewinnt die Höhe
   der Leiste (~53 px).
2. **Tablet/Desktop (≥ 48rem):** Eine Zeile — direkte Links Kasse, Bestand,
   Abschluss | Gruppenknöpfe Stammdaten, Lager, Berichte (je ein Aufklappfeld
   unter dem Knopf) | direkte Links Nutzer (Admin), Hilfe.
3. **Gruppierung:** Stammdaten = Artikel, Kategorien, Lieferanten,
   Preislisten. Lager = Einkauf, Zählung, Inventur. Berichte = Auswertungen,
   Monatsabschluss, Bons.
4. **Hilfe:** Seite `/hilfe`, nach Menüpunkten gegliedert, rollengefiltert.
   Einstieg (was die App ist, drei Rollen), Inhaltsliste, je Punkt: Wozu /
   Wer darf / So geht es / Worauf achten. Prosa im Code, Sprunganker je
   Abschnitt.
5. **Die Gruppen klappen auch im Handy-Menü auf** (11:16, ersetzt die zuvor
   gewählte Skizze mit Überschriften): Ein Tipp auf „Menü" zeigt Kasse,
   Bestand, Abschluss, die drei Gruppenknöpfe, Nutzer und Hilfe; ein zweiter
   Tipp klappt eine Gruppe auf. Ein Baustein für beide Breiten, das Menü bleibt
   kurz, und die Tests prüfen ein ehrliches `hidden`-Attribut statt Klassen.

## Die Entscheidungen dieses Entwurfs

### R1 — Attribut für die Gruppe, Klasse für das Menü

Die Gruppenliste trägt `hidden={!offen}` als **Attribut**, das Menüfeld
schaltet über **Klassen** (`hidden` bzw. `flex`, dazu immer `md:flex`).

Der Grund ist Befund 1: Das Attribut ist auf keiner Breite zurücknehmbar, und
genau das passt zur Gruppe, deren geschlossener Zustand breitenunabhängig ist.
Das Menüfeld dagegen muss ab 48rem sichtbar sein, ohne dass jemand es öffnet —
mit dem Attribut wäre es für Tablet und Desktop tot.

Der Nebengewinn liegt im Test (Befund 2): Die Zusicherung „Bons sieht eine
Benutzerin nicht" wird wieder ehrlich. Ohne das Attribut wäre sie auch für eine
Verwalterin grün, solange die Gruppe bloss zugeklappt ist — ein grüner Test für
eine Rollenwache, die es nicht mehr gäbe. Die Abwesenheitsprüfungen bekommen
deshalb ausdrücklich `{ hidden: true }`: Sie fragen nach dem DOM und nicht nach
dem Aufklappzustand.

**Verworfen: `matchMedia` und zwei getrennte Bäume.** Zwei Bäume hiessen jeden
Link zweimal im DOM — zweimal `aria-current`, zwei Tabstationen je Ziel, zwei
Wege durch `beiPunkt` — und `matchMedia` machte aus einem CSS-Haltepunkt eine
zweite, in JavaScript gepflegte Wahrheit.

### R2 — Zwei Zustände, ein Akkordeon, ein Baustein für beide Breiten

```ts
const [menueOffen, setMenueOffen] = useState(false)
const [offeneGruppe, setOffeneGruppe] = useState<Gruppenkennung | null>(null)
```

`offeneGruppe` ist eine Kennung und kein Feld von Flaggen: Es ist höchstens
eine Gruppe offen. Am Handy hält das das Menü kurz, am Desktop verhindert es
drei gleichzeitig offene Popover.

Derselbe Knopf und dieselbe Liste tragen beide Breiten. Die einzige
Breitenweiche sind `md:`-Klassen: am Menü-Knopf (`md:hidden`), am `<nav>`
(`md:flex`) und an der Liste (`md:absolute` macht aus der eingerückten Liste
ein Popover). Jeder Link und jede Gruppenbezeichnung steht **genau einmal** im
DOM.

### R3 — Geschlossen wird nur auf dem Navigationspfad

Menü und Gruppe schliessen an genau zwei Stellen: in `beiPunkt`, wenn wirklich
navigiert wird, und in `trotzdemVerlassen`. Kein `useEffect` auf `pathname`.

Der Fall, der die Regel begründet, ist die Rückfrage aus Etappe 5: Steht ein
Sperrsatz und wird ein Punkt angetippt, **bleiben Menü und Gruppe offen**. Der
Dialog liegt darüber, und „Auf der Kasse bleiben" gibt den Fokus per R14 an
genau diesen Link zurück. Schlösse das Menü vorher, landete der Fokus auf einem
Element mit `display: none`.

Aus demselben Grund ignoriert der Klick-ausserhalb-Hörer Ziele in einem
`dialog[open]`: Ein Klick in „Kasse verlassen?" darf das Menü nicht schliessen.

Öffnen und Schliessen von Menü oder Gruppe ist **keine Navigation** und löst
nie eine Rückfrage aus. Der bereits aktive Punkt bleibt von der Rückfrage
ausgenommen (R144), schliesst aber das Menü: Die Person hat gewählt.

Browser-Zurück bei offenem Menü schliesst nicht. Hingenommen — ein Klick
ausserhalb tut es, und ein Effekt auf `pathname` wäre ein dritter Eigentümer
desselben Zustands.

### R4 — Eine Quelle für die Menüordnung, ein Prädikat statt eines Imports

`src/lib/navigation.ts` hält Typen, `NAVIGATION` und drei Funktionen. Shell und
Hilfeseite lesen dieselbe Liste; Reihenfolge, Pfade, Beschriftungen und
Mindestrollen stehen genau einmal.

`lib/` darf `auth/` nicht importieren (Schichtung). `sichtbareNavigation` nimmt
deshalb ein **Prädikat** entgegen; beide Aufrufer übergeben
`(ab) => hatMindestensRolle(profil?.rolle, ab)` aus `src/auth/rollen.ts:51-54`,
das bei fehlendem Profil fail-closed `false` liefert. `Rolle` kommt in
`navigation.ts` aus `lib/database.types` und nicht aus `data/nutzerProfil` —
`rollen.ts` liegt in `auth/` und darf dort zugreifen, `lib/` nicht.

Jeder Verwaltungspunkt trägt `ab: 'verwalter'` **ausdrücklich**. Die heutige
implizite Vorgabe `punkt.ab ?? 'verwalter'` (`Shell.tsx:115`) fällt weg: In
einer gemeinsamen Liste muss ein fehlendes `ab` „für alle" heissen, sonst wäre
„Kasse" ohne Eintrag plötzlich Verwaltersache.

Eine Gruppe, deren Punkte alle wegfallen, erscheint nicht. Erst filtern, dann
leere Gruppen streichen — eine Benutzerin sieht keinen Knopf „Stammdaten", der
ein leeres Feld aufklappt.

### R5 — „Wer darf" wird abgeleitet, nicht geschrieben

Die Hilfe hält je Punkt vier Blöcke, aber **nicht** die Rolle. Titel, Pfad und
Rolle kommen aus dem `Menuepunkt`: `ab === undefined` → „Jede angemeldete
Person", `'verwalter'` → „Verwalter und Admin", `'admin'` → „Nur Admin".

Damit ist der Rollenfilter der Hilfe der Rollenfilter der Navigation **per
Konstruktion**. Eine Hilfe, die eine Rolle behauptet, die die Navigation nicht
kennt, kann nicht entstehen. `HILFE satisfies Record<Hilfekennung,
Hilfeabschnitt>` macht den Typprüfer zur ersten Konsistenzwache — ein
Menüpunkt ohne Abschnitt bricht den Übersetzer; der Vitest-Fall in
`inhalt.test.tsx` ist der Gurt dazu und fängt die Gegenrichtung.

### R6 — Disclosure, keine Menü-Rolle

Die Gruppenknöpfe sind Aufklappknöpfe nach dem APG-Muster *Disclosure*:
`<button type="button" aria-expanded aria-controls>` mit **konstanter**
Beschriftung. Kein `role="menu"`, kein `menuitem`, keine Pfeiltasten-Navigation
— das Muster verlangt eine vollständige Tastatursteuerung, die eine
Navigationsleiste nicht braucht und deren halbe Umsetzung schlechter wäre als
gar keine.

Die Umschalter-Regel des Hauses („wechselnder Name XOR `aria-pressed`") wird
eingehalten, indem die Knöpfe **keines von beidem** tragen: Der Name bleibt
„Menü" bzw. „Stammdaten", den Zustand sagt `aria-expanded`. Kein
`aria-pressed`. Die Symbole (Hamburger/X, Winkel unten/oben) benennen die
nächste Handlung, wie das Augensymbol am Passwortschalter, und sind
`aria-hidden`.

Die aktive Gruppe wird in **Form und Gewicht** markiert, nicht nur in Farbe:
`border-b-2 border-primaer font-semibold text-text`. Aktiv ist sie, wenn
`istUnter(pathname, punkt.zu)` für einen ihrer Punkte gilt. `aria-current`
bleibt am Link, wo NavLink es setzt.

### R7 — Der Menü-Knopf steht links vor der Überschrift

**Korrigiert am 18.09.2026, nach der Auslieferung.** Die erste Fassung dieser
Entscheidung setzte den Knopf nach rechts, neben „Abmelden", mit der
Tabreihenfolge als Grund: Von dort fliesst der Fokus direkt in das Feld
darunter, das er öffnet. Der Nutzer hat sie umgekehrt, und zu Recht — oben
links ist die Stelle, an der Leute seit fünfzehn Jahren ein Menü suchen.
Konvention schlägt hier die Fokusordnung.

**Der Preis, ausgeschrieben:** Zwischen dem Knopf und dem Feld, das er öffnet,
liegt jetzt „Abmelden". Wer mit der Tastatur öffnet, braucht eine Tabstation
mehr bis zum ersten Punkt. `aria-controls` verbindet beide weiterhin, ein
Screenreader springt also direkt.

Knopf und Überschrift stehen in **einer** Gruppe. Ab 48rem ist der Knopf
`display:none`; ohne die Gruppe rückte die Überschrift dort an eine andere
Stelle als darunter — ein Sprung genau am Haltepunkt. Nachgemessen: Die
Überschrift steht bei 768 px an `left: 16`, wie vor der Änderung, und die
Kopfzeile misst unverändert 68,5 px ohne Umbruch (360, 390, 768 px).

„Abmelden" bleibt an seinem Platz und wandert nicht ins Menü — F-04 verlangt
es jederzeit, und hinter einem Aufklappknopf ist es das nicht mehr. Es bleibt
auch ein Knopf **mit Wort**: Am 18.09.2026 wurde erwogen, es als Symbol ganz
nach rechts zu setzen, und verworfen. Es ist der eine Weg, den F-04 jederzeit
verlangt; ein Tür-Pfeil-Symbol lesen Leute ebenso oft als „zurück", und der
Gewinn wäre Breite, die seit der Messung nicht mehr fehlt. Ebenfalls erwogen
und verworfen: die Überschrift zwischen zwei Symbolen zu zentrieren — ab 48rem
ist links nichts mehr, und der Anzeigename hätte dann keinen Platz.

## Teil 1 — Die Navigation

### Datenmodell `src/lib/navigation.ts`

```ts
import type { Database } from './database.types'
export type Rolle = Database['public']['Enums']['rolle']

export type Punktkennung =
  | 'kasse' | 'bestand' | 'abschluss'
  | 'artikel' | 'kategorien' | 'lieferanten' | 'preislisten'
  | 'einkauf' | 'zaehlung' | 'inventur'
  | 'auswertungen' | 'monatsabschluss' | 'bons'
  | 'nutzer' | 'hilfe'
export type Gruppenkennung = 'stammdaten' | 'lager' | 'berichte'

export interface Menuepunkt {
  art: 'punkt'
  kennung: Punktkennung   // zugleich der Sprunganker der Hilfe
  zu: string
  text: string
  ab?: Rolle              // fehlt sie: jede angemeldete Person, auch ohne Profil
}
export interface Menuegruppe {
  art: 'gruppe'
  kennung: Gruppenkennung
  text: string
  punkte: Menuepunkt[]
}
export type Navigationseintrag = Menuepunkt | Menuegruppe

export const NAVIGATION: readonly Navigationseintrag[] = [ … ]

/** Erst Punkte filtern, dann Gruppen ohne Punkte streichen. */
export function sichtbareNavigation(darf: (ab: Rolle) => boolean): Navigationseintrag[]
/** Praefixregel wie NavLink ohne `end`: /verwaltung/einkauf/neu liegt unter /verwaltung/einkauf. */
export function istUnter(pathname: string, zu: string): boolean
/** Flach, in Menuereihenfolge — fuer die Hilfe und fuer die Tests. */
export function alleMenuepunkte(eintraege?: readonly Navigationseintrag[]): Menuepunkt[]
```

Reihenfolge: Kasse, Bestand, Abschluss, Gruppe Stammdaten (Artikel,
Kategorien, Lieferanten, Preislisten), Gruppe Lager (Einkauf, Zählung,
Inventur), Gruppe Berichte (Auswertungen, Monatsabschluss, Bons), Nutzer
(`ab: 'admin'`), Hilfe.

### Bausteine

| Datei | Status | Verantwortung |
| --- | --- | --- |
| `src/lib/navigation.ts` + `navigation.test.ts` | neu | Typen, `NAVIGATION`, die drei Funktionen |
| `src/components/Aufklappknopf.tsx` | neu | `<button type="button" aria-expanded aria-controls>` mit Beschriftung und Symbol. **Ohne eigene Display-Utility** — der Aufrufer setzt sie |
| `src/components/useAufklapper.ts` | neu | `useAufklapper(offen, schliessen) → { feldId, bereichRef, knopfRef, beiTaste }` |
| `src/components/Aufklapper.dom.test.tsx` | neu | Probekomponente: Attribute, Escape, Fokusrückgabe, Klick ausserhalb |
| `src/components/Menuesymbol.tsx` | neu | Hamburger / X, Bauform `Augensymbol.tsx` |
| `src/components/Pfeilsymbol.tsx` | neu | Winkel unten / oben |
| `src/components/Navigationspunkt.tsx` | neu | der heutige `NavLink` aus `Shell.tsx:201-228`, Klassen unverändert |
| `src/components/Navigationsgruppe.tsx` | neu | Knopf plus Liste; ruft `useAufklapper` (Hooks laufen nicht in `.map()`) |
| `src/components/Shell.tsx` | ändern | Zustand, Kopfzeile mit Menü-Knopf, `<nav>` als Menüfeld, Iteration über `sichtbareNavigation` |
| `src/App.tsx` | ändern | Route `/hilfe` hinter `/abschluss` |

Der `Aufklappknopf` setzt **keine** eigene Display-Klasse. `hidden` und
`inline-flex` liegen in derselben Tailwind-Schicht, und welche gewinnt,
entscheidet die Reihenfolge im erzeugten Stylesheet und nicht die im
Klassenattribut — ein Baustein, der dem Aufrufer hier vorgriffe, machte
`md:hidden` am Menü-Knopf unzuverlässig. Auch **kein** `<Knopf>`: Der erzwingt
Rand und Fläche, und ein Gruppenknopf soll wie ein Navigationspunkt aussehen.
`ref` fliesst über `...rest` (React 19, wie `Knopf.tsx:14-16`).

`useAufklapper` liegt in einer eigenen Datei, nicht neben einer Komponente —
oxlint `react/only-export-components` warnt bei einer exportierten Funktion
neben einer Komponente; Präzedenz `navigationssperreKontext.ts`. Der Hook
liefert `feldId` per `useId`, behandelt Escape **nur wenn offen**
(`stopPropagation`, `schliessen()`, Fokus zurück auf den Knopf) und hängt einen
`pointerdown`-Hörer ans `document`, solange offen. Der Hörer ignoriert Ziele in
`bereichRef` und in `dialog[open]` (R3) und liest `schliessen` über eine Ref,
wie `Dialog.tsx:93-102` es mit `onSchliessenRef` tut.

### DOM — ein Baum, beide Breiten

```
<div class="flex flex-col {h-full|min-h-full}">                     ← unveraendert
  <div ref={menue.bereichRef} onKeyDown={menue.beiTaste}>           ← Kopfbereich: Grenze fuer Escape und Klick-ausserhalb
    <header class="flex items-center justify-between …">
      <h1>Scheunenkasse</h1>
      <div class="flex items-center gap-3">
        <span class="hidden … sm:inline">{anzeigename}</span>
        <Knopf onClick={beiAbmelden}>Abmelden</Knopf>
        <Aufklappknopf class="inline-flex md:hidden …">Menü</Aufklappknopf>
      </div>
    </header>

    <nav id={menue.feldId} aria-label="Hauptnavigation"
         class="{menueOffen ? 'flex' : 'hidden'} md:flex flex-col md:flex-row md:items-center
                gap-1 border-b border-rand bg-flaeche-2 px-2 py-1
                {breit ? 'shrink-0 max-h-[60vh] overflow-y-auto md:max-h-none md:overflow-visible' : ''}">
      <Navigationspunkt Kasse/> <Navigationspunkt Bestand/> <Navigationspunkt Abschluss/>

      <div class="relative" ref={gruppe.bereichRef} onKeyDown={gruppe.beiTaste}>   ← je Gruppe
        <Aufklappknopf class="inline-flex w-full md:w-auto justify-between md:justify-start
                              {aktiv ? 'border-b-2 border-primaer font-semibold text-text'
                                     : 'text-text-schwach'}">Stammdaten</Aufklappknopf>
        <ul id={gruppe.feldId} hidden={!offen}
            class="flex flex-col gap-1 pl-4
                   md:absolute md:left-0 md:top-full md:z-10 md:mt-1 md:min-w-48 md:p-1 md:pl-1
                   md:rounded-kachel md:border md:border-rand md:bg-flaeche">
          <li><Navigationspunkt Artikel/></li> … <li><Navigationspunkt Preislisten/></li>
        </ul>
      </div>
      … Lager … Berichte …

      <Navigationspunkt Nutzer/>   (nur Admin)
      <Navigationspunkt Hilfe/>
    </nav>
  </div>

  <main …><Outlet/></main>
  <Dialog „Kasse verlassen?" …/>                                    ← unveraendert
</div>
```

- **Handy:** Menü-Knopf sichtbar, `<nav>` per Klasse `hidden` bis `menueOffen`,
  dann `flex-col` mit acht Einträgen. Ein Gruppenknopf klappt seine Liste
  eingerückt darunter auf (`pl-4`, Attribut `hidden` weg). Die Kasse gewinnt
  die Höhe des heutigen `<nav>`.
- **Tablet+:** Menü-Knopf `md:hidden`, `<nav>` immer da und waagerecht;
  dieselbe Liste wird `md:absolute` zum Popover unter dem `relative`-Wrapper.
- Der `breit`-Fall (Kasse) bekommt am `<nav>` `max-h-[60vh] overflow-y-auto`,
  weil dort der äussere Rahmen `h-full` ist und die Seite selbst nicht
  scrollt — ein offenes Menü mit aufgeklappter Gruppe wäre auf einem
  375×667-Gerät sonst unten unerreichbar. Ab `md` fällt die Grenze weg, sonst
  schnitte sie die Popover ab. Ob `60vh` der richtige Wert ist, sagt die
  Messung; der gemessene Wert kommt in den Kommentar.
- Kein `overflow-x-auto` mehr am `<nav>`: Es würde die `md:absolute`-Popover
  abschneiden.

### Zustand und Ereignisse

| Ereignis | Wirkung |
| --- | --- |
| Klick „Menü" | umschalten; beim Schliessen auch `setOffeneGruppe(null)`. Keine Navigation, keine Rückfrage |
| Klick Gruppenknopf (beide Breiten) | `setOffeneGruppe(offen ? null : kennung)` — öffnet die eine, schliesst die andere. Keine Rückfrage |
| Klick auf einen Link, Sperrsatz steht, `zu !== pathname` | `preventDefault`, `setZiel` — **Menü und Gruppe bleiben offen** (R3) |
| Klick auf einen Link, sonst | `schliesseNavigation()`, react-router navigiert. Auch beim bereits aktiven Punkt |
| „Trotzdem verlassen" | `schliesseNavigation()` vor `navigate(...)` |
| „Auf der Kasse bleiben" / Escape im Dialog | wie heute `setZiel(null)`; die Navigation bleibt offen |
| Escape in einer offenen Gruppe | `stopPropagation`, Gruppe zu, Fokus auf den Gruppenknopf |
| Escape, keine Gruppe offen | der Hook tut nichts und lässt durch → am Handy schliesst das **zweite** Escape das Menü, Fokus auf „Menü" |
| Escape in einer Seite oder im Dialog | trifft den Kopfbereich nicht (Handler am Wrapper, nicht am äusseren Rahmen) |
| `pointerdown` ausserhalb der Gruppe | Gruppe zu; der Klick auf einen anderen Eintrag läuft trotzdem |
| `pointerdown` ausserhalb des Kopfbereichs | Menü zu; Ziele in `dialog[open]` ignoriert |
| Sperrsatz fällt während der Rückfrage | R152-Anpassung beim Rendern, unverändert |
| Rollenwechsel | `sichtbareNavigation` rechnet beim Rendern neu; zeigt `offeneGruppe` danach ins Leere, ist das folgenlos |

### Barrierefreiheit

- Menü-Knopf: sichtbarer Name „Menü" (konstant), `aria-expanded`,
  `aria-controls` = id des `<nav>`; kein `aria-pressed`, kein `aria-label`
  (der Text ist der Name), SVG `aria-hidden`.
- Gruppenknopf: Name konstant, `aria-expanded`, `aria-controls` = id der
  `<ul>`; kein `role="menu"`, kein `aria-current` (das liegt am Link).
- Keine Überschrift in der Navigation. Der Test „setzt keine Überschrift vor
  die Seite" (`Shell.dom.test.tsx:246`) gilt weiter, auch für die Gruppen.
- Fokusreihenfolge am Handy: h1 → Abmelden → Menü → [Kasse, Bestand,
  Abschluss, Stammdaten-Knopf, (Liste nur wenn offen), Lager-Knopf, …, Nutzer,
  Hilfe] → Seite. Ab Tablet ist der Menü-Knopf `display: none` und wird
  übersprungen; sonst gleich.
- Fokusrückgabe bei Escape auf den jeweiligen Knopf; beim Öffnen bleibt der
  Fokus auf dem Knopf (APG Disclosure).
- Berührungsziele `min-h-touch` wie heute. Kein `min-h-touch-kasse` in der
  Navigation — der Test `Shell.dom.test.tsx:351-353` bleibt gültig.

## Teil 2 — Die Hilfeseite

### `src/hilfe/inhalt.tsx`

```ts
export type Hilfekennung = Exclude<Punktkennung, 'hilfe'>
export interface Hilfeabschnitt {
  wozu: ReactNode
  werZusatz?: ReactNode      // z. B. „Nachträglich gegenzeichnen dürfen nur Verwalter und Admin."
  soGehtEs: ReactNode        // <ol> mit den Handgriffen, Beschriftungen exakt in „…"
  woraufAchten: ReactNode    // <ul>
}
export const EINSTIEG: ReactNode
export const GLOSSAR: { begriff: string; erklaerung: ReactNode }[]
export const HILFE = { kasse: {…}, … } satisfies Record<Hilfekennung, Hilfeabschnitt>
```

### Aufbau der Seite

`<h1>Hilfe</h1>` (Präzedenz `Abschluss.tsx:627`) → Einstieg (was die Anwendung
ist; Anmelden, Passwort vergessen, Abmelden; die drei Rollen) →
`<nav aria-label="Inhalt">` mit `<ul>`, Gruppen als Unterlisten mit
Gruppennamen → die Abschnitte in Menüreihenfolge, `hilfe` ausgelassen →
Abschnitt „Begriffe" (`id="begriffe"`, rollenneutral).

Je Abschnitt `<section id={kennung} aria-labelledby>` mit `<h2>{punkt.text}</h2>`
und vier `<h3>`-Blöcken: Wozu, Wer darf, So geht es, Worauf achten. Die Anker
in der Inhaltsliste sind native `<a href="#kennung">`.

Die Seite nimmt **keine Props** (wie `NichtGefunden.tsx`) und filtert selbst
über `useSession().profil?.rolle` und `sichtbareNavigation`. Die Route liegt
deshalb **ausserhalb** von `RequireRolle`, innerhalb von `RequireAuth`.

Ein Mount-Effekt springt bei gesetztem `location.hash` per `scrollIntoView` an
den Abschnitt: `main.tsx` lädt `App` dynamisch, der Sprung des Browsers kommt
sonst zu früh. jsdom kennt `scrollIntoView` nicht — der Aufruf steht als
`element?.scrollIntoView?.()`, mit Begründung im Kommentar.

### Inhalt

Die Texte stehen als deutsche Prosa im Code und beschreiben **nur, was
existiert**. Bildschirmsätze der Anwendung werden exakt in „…" zitiert.

Nicht vorhanden und nicht zu erfinden: Offlinepuffer, Teilstorno, Preisliste an
der Kasse wechseln, Sonderliste bearbeiten oder löschen, Zählliste von der
Zählungsseite drucken, Gegenbon stornieren, Wareneingang ändern, Konto löschen,
CSV der Bewegungsdaten. „Sieben Tage" ist keine Frist, sondern eine
Plausibilitätsschranke (SK030).

Die Faktentabelle, aus der die Abschnitte entstehen, liegt im Plan
(`docs/superpowers/plans/2026-09-18-etappe-16-navigation-hilfe.md`) — Punkt für
Punkt mit Wer, Handgriffen und „Worauf achten", am 18.09.2026 aus dem Code
gelesen. Die Druckseiten (Zählliste, Inventurbericht, Monatsabschluss) werden
im jeweiligen Abschnitt erwähnt und bekommen keine eigene Sektion.

## Teil 3 — Was nachgezogen wird

- **`spezifikation_scheunenkasse.md`:** Version **2.3**, Änderungszeile, neuer
  Abschnitt **4.8 „Navigation und Hilfe"** zwischen F-69 und Abschnitt 5 mit
  **F-70** (gruppierte Navigation: drei direkte Punkte, drei Gruppen mit fester
  Zuordnung, Nutzer und Hilfe; Sichtbarkeit je Mindestrolle; leere Gruppe
  erscheint nicht; höchstens eine Gruppe offen; unter 48rem hinter einem Menü,
  ab 48rem eine Zeile; die Rückfrage aus Etappe 5 gilt an jedem Punkt, Öffnen
  ist keine Navigation) und **F-71** (Hilfeseite `/hilfe` für jede angemeldete
  Rolle: Einstieg, Inhaltsliste, je Menüpunkt vier Blöcke, Begriffsverzeichnis;
  Rolle und Reihenfolge aus derselben Liste wie die Navigation; die Hilfe
  beschreibt nur, was die Anwendung hat).
- **`CLAUDE.md`:** ein Absatz nach `src/nutzer/` — `src/hilfe/` importiert
  `components/` und `lib/`, nie `pages/`, `data/` oder `auth/`; die
  Rollenfilterung liegt in `src/pages/Hilfe.tsx`, die Menüliste in
  `src/lib/navigation.ts`.
- **`docs/verfahrensdokumentation.md`**, Kapitel 2: ein Satz, dass die
  Anwendung unter „Hilfe" eine rollengefilterte Anleitung je Funktion führt —
  **mit Fassung 0.1.3 und einer Zeile im Versionsverlauf.** Das Dokument liegt
  als 0.1.2 beim Steuerberater, und GoBD Rz. 154 verlangt versionierte
  Änderungen; eine stille Änderung wäre der Fehler.
- **Die Kommentare in `Shell.tsx`** (Zeilen 58-97 und 190-197) werden
  **ersetzt**, nicht fortgeschrieben. Sie widersprechen sich, ihre Messung
  stammt von sieben Punkten, und der Grund für „eine Zeile, seitlich
  schiebbar" fällt mit dieser Etappe weg.

Keine Migration, keine Änderung an `src/index.css`, kein neuer Fehlercode —
SK118 bleibt frei.

## Tests

**`src/lib/navigation.test.ts`** (Projekt `logik`, node): streicht eine Gruppe,
deren Punkte alle wegfallen; behält eine Gruppe mit einem verbleibenden Punkt;
zeigt Punkte ohne Mindestrolle jedem, auch ohne Profil; führt jeden Pfad und
jede Kennung genau einmal; `istUnter` greift nur an einer Pfadgrenze
(`/verwaltung/einkauf/neu` ja, `/verwaltung/einkaufx` nein, `/` nur exakt).
`src/lib/**` liegt in der Abdeckungsliste (`vitest.config.ts:49`) — der Test
deckt jede Funktion.

**`src/components/Aufklapper.dom.test.tsx`:** setzt `aria-expanded` und
`aria-controls` auf das Feld; ruft `schliessen` bei Escape und fokussiert den
Knopf; tut bei Escape nichts, solange es zu ist, und lässt das Ereignis durch;
ruft `schliessen` bei einem Zeiger ausserhalb, nicht innerhalb, nicht im
offenen Dialog; hört nach dem Schliessen nicht mehr auf das Dokument.

**`src/components/Shell.dom.test.tsx` — Bestand anpassen.** `baue` bekommt
Platzhalterrouten `/verwaltung/artikel` und `/hilfe`. `ROLLENFREIE_PUNKTE`
wird `['Kasse', 'Bestand', 'Abschluss', 'Hilfe']`, `VERWALTUNGSPUNKTE` wird
`GRUPPEN = { Stammdaten: [...], Lager: [...], Berichte: [...] }`.

`sichtbareVerwaltungspunkte()` behält den Vertrag „alles, was da ist, minus der
rollenfreien Punkte": Sie klickt jeden Gruppenknopf in DOM-Reihenfolge und
sammelt die Links **je geöffneter Gruppe**, `within(liste)`, direkt nach dem
Klick. Das ist nicht Geschmackssache — das Akkordeon schliesst die vorige
Gruppe, ein `getAllByRole('link')` nach allen Klicks sähe nur die letzte. Neuer
Helfer `sichtbareGruppen()` = alle Knöpfe minus „Abmelden" und „Menü", damit
auch ein unerwarteter Gruppenknopf auffällt.

Abwesenheit wird mit `{ hidden: true }` zugesichert (R1).

| Fall | Änderung |
| --- | --- |
| „zeigt einem Benutzer nur Bestand …" | + `sichtbareGruppen()` leer |
| „zeigt „Bons" der Rolle benutzer nicht" | `{ hidden: true }` — Abwesenheit aus dem DOM, nicht bloss zugeklappt |
| „… Auswertungen/Monatsabschluss …" | ebenso |
| „zeigt einer Verwalterin alle zehn …" | → die drei Gruppen mit ihren zehn Punkten, aber nicht „Nutzer" |
| „zeigt einer Adminin …" | + „Nutzer" als direkter Link nach den Gruppen, vor „Hilfe" |
| „zeigt ohne Profil …" | + keine Gruppe; „Hilfe" da |
| „fuehrt die Kasse als ersten Punkt" | unverändert — Gruppenlinks sind verborgen |
| „fuehrt die Punkte auf ihre Routen" | Gruppen vorher öffnen; + Einkauf, Bons, Nutzer, Hilfe (fehlten bisher) |
| übrige | unverändert |

Neu `describe('Gruppen der Navigation')` — gilt für beide Breiten, weil der
Zustand derselbe ist: `aria-expanded` und konstante Beschriftung; hält die
Punkte verborgen, bis der Knopf sie aufklappt (`aria-controls` zeigt auf die
Liste, die den Link enthält); öffnet nur eine Gruppe zugleich; schliesst mit
Escape und gibt den Fokus zurück; schliesst bei einem Klick ausserhalb; markiert
die Gruppe der aktuellen Seite in der Form (`/verwaltung/artikel` →
Stammdaten); markiert sie auch auf einer Unterseite (`/verwaltung/einkauf/neu`
→ Lager); fragt beim Punkt einer Gruppe zurück, solange ein Sperrsatz steht
(Gruppe bleibt offen); schliesst nach „Trotzdem verlassen"; schliesst nach
einer Navigation ohne Sperrsatz; öffnet ohne Rückfrage, obwohl ein Sperrsatz
steht.

Neu `describe('Menü am Handy')`: `aria-expanded` und konstante Beschriftung,
kein `aria-pressed`, `aria-controls` = id des `<nav>`; verbirgt das Feld per
**Klasse**, solange das Menü zu ist, und zeigt es ab Tablet immer (`hidden` +
`md:flex`, nach dem Klick `flex`, Knopf `md:hidden`; Klassenprüfung mit
Wortgrenzen wie Zeile 307); schliesst mit Escape und gibt den Fokus zurück;
schliesst mit einem Escape nur die Gruppe, mit dem zweiten das Menü; schliesst
nach einer Navigation, nicht aber bei der Rückfrage; lässt einen Klick im
Rückfrage-Dialog das Menü nicht schliessen; öffnet ohne Rückfrage, obwohl ein
Sperrsatz steht.

**`src/hilfe/inhalt.test.tsx`** (Projekt `logik`, node — JSX-Literale brauchen
kein DOM): hat zu jedem Menüpunkt ausser der Hilfe genau einen Abschnitt; hat
keinen Abschnitt ohne Menüpunkt; füllt jeden Abschnitt in allen drei
Pflichtfeldern.

**`src/pages/Hilfe.dom.test.tsx`** (`SitzungKontext.Provider` und
`MemoryRouter`, wie der Shell-Test ohne Shell): nennt im Einstieg die drei
Rollen; zeigt einem Benutzer nur Kasse, Bestand und Abschluss; zeigt einer
Verwalterin die Stammdaten, aber nicht „Nutzer"; zeigt einer Adminin „Nutzer";
führt in der Inhaltsliste zu jedem sichtbaren Abschnitt einen Anker, dessen
Ziel es gibt; gliedert jeden Abschnitt in die vier Blöcke; leitet „Wer darf"
aus der Navigation ab (Artikel: „Verwalter und Admin", Nutzer: „Nur Admin",
Kasse: „Jede angemeldete Person"); führt das Begriffsverzeichnis für jede
Rolle.

**`e2e/smoke.spec.ts`** bleibt unberührt — er meldet sich nie an.

## Messung — durchgeführt am 18.09.2026, Ergebnis

Gemessen in Chrome gegen dev, angemeldet als Admin, in einem `<iframe>` mit
exakt gesetzter CSS-Breite. Protokoll:
`ae_localdocs/handabnahme-etappe-16.md`.

**Die Kalibrierung war der erste Befund.** Das Elternfenster stand auf 90 %
Zoom; bei gesetzter iframe-Breite 768 px meldete `innerWidth` zwar 768, aber
`matchMedia('(min-width: 768px)')` war **false**. Erst ab gesetzter Breite
768,2 px lag die Layoutbreite bei 768 und `md:` griff. Ohne diese Kalibrierung
hätte die Messung gemeldet, der Haltepunkt greife nicht — ein Befund über den
Messaufbau, der wie einer über die Anwendung ausgesehen hätte.

**Drei Befunde, drei Änderungen:**

| Befund | gemessen | Änderung | nachgemessen |
| --- | --- | --- | --- |
| 768 px, Admin: die Zeile passt nicht | Bedarf **782,7 px** bei 768 px Platz, Dokument scrollte waagerecht | **`md:px-2`** an Punkten und Gruppenknöpfen | **718,6 px**, eine Zeile, kein Scrollen |
| `max-h-[60vh]` zu knapp | offenes Menü mit Gruppe braucht **576 px**; 60vh gab 506 px (390×844) und 400 px (375×667), obwohl unter der Kopfzeile 775 bzw. 598 px frei waren | **`max-h-[calc(100dvh-4.5rem)]`** | 771,9 bzw. 595,2 px — **scrollt nicht mehr**, bleibt im Fenster |
| 360 px: Kopfzeile lief über | Bedarf **371,4 px** bei 360 px Platz | Rückfall aus „Messung" unten: Menü-Knopf unter `sm` nur Symbol, `aria-label="Menü"` | **344,0 px**, kein Scrollen |

Bei der 768-px-Frage standen im Entwurf `md:flex-wrap` und `md:text-sm`; beide
wurden gemessen (723,3 px bzw. zwei Zeilen mit 100,5 statt 52,5 px Höhe) und
zugunsten des Innenabstands verworfen — er trifft allein die Breite, während
`md:text-sm` die Schrift auf **jedem** Bildschirm ab 768 px verkleinert hätte
und `md:flex-wrap` der Entscheidung 2 genau an der Breite 768 widerspräche.
Betroffen war ausschliesslich die Rolle Admin und nur zwischen 768 und rund
783 px (Verwalterin: 703,7 px). Entschieden vom Nutzer am 18.09.2026.

**Bestätigt ohne Änderung:**

- **Die Kasse gewinnt 52,5 px.** `<nav>` ist am Handy `display:none`, und
  `<main>` misst exakt Fensterhöhe minus Kopfzeile (775,3 px bei 390×844,
  598,7 px bei 375×667). Die Leiste misst ab Tablet 52,5 px.
- **Die Escape-Kette trägt im echten Browser:** erstes Escape schliesst die
  Gruppe und setzt den Fokus auf „Stammdaten", das Menü bleibt offen; zweites
  schliesst das Menü, Fokus auf „Menü".
- **Die Hilfeseite bei 390 px:** 16 Abschnitte, 15 Anker, **kein Anker ohne
  Ziel**, der Sprung auf `#artikel` landet am oberen Rand, Gruppennamen in der
  Inhaltsliste sind keine Überschriften, jeder Abschnitt trägt seine vier
  `<h3>`, kein waagerechtes Scrollen.

**Offen geblieben und ehrlich benannt:**

- **320 px** scrollt weiter waagerecht (Bedarf 325,5 px). Der Plan misst 360 px
  als schmalste Breite; 320 px ist kein Zielgerät.
- Der Rückfall am Menü-Knopf greift unter `sm` (640 px), also auch bei 390 px,
  wo der Text mit 374 px noch gepasst hätte. Bewusst: `sm` ist in der
  Kopfzeile schon der Haltepunkt, an dem der Anzeigename weicht.
- **Die Navigationssperre am Gerät** wurde nicht gemessen — sie wäre ein
  verändernder Test gegen dev. Fünf Vitest-Fälle decken sie ab.
- **WebKit** (`pointerdown` ausserhalb) steht noch aus.

## Messung — der Auftrag, wie er vor der Messung stand

Die Messung ist Teil der Etappe und steht vor dem PR. Ergebnis kommt in dieses
Dokument zurück und ins Protokoll `ae_localdocs/handabnahme-etappe-16.md`.

- **768 px** (Chrome kann das): Trägt die Admin-Zeile Kasse … Hilfe eine Zeile?
  Sonst entscheidet die Messung über `md:flex-wrap` oder `md:text-sm` — nicht
  dieser Entwurf. Acht Einträge plus drei Pfeile liegen grob bei 760–780 px.
- **390 × 844 und 375 × 667** im `<iframe>` (Chrome klemmt bei ~510 px) oder
  mit Playwright WebKit/Firefox lokal, **auf der Kasse (`/`) als Admin**: Höhe
  von `<main>` vorher und nachher (erwartet +53 px); Menü öffnen, „Stammdaten"
  aufklappen — sind alle Einträge samt den vier Gruppenpunkten erreichbar? Ist
  `60vh` der richtige Wert? Escape schliesst, Fokus auf „Menü". Dieselbe
  Messung auf `/bestand` (nicht `breit`, die Seite scrollt selbst).
- **360 px:** Bleibt die Kopfzeile (h1 + Abmelden + Menü) ohne Umbruch?
  Rückfall: Menü-Knopf unter `sm` nur mit Symbol und `aria-label="Menü"`, Name
  konstant.
- **Navigationssperre am Gerät:** Kasse, Kachel antippen, Netz kappen,
  Kassieren → Buchen; Menü öffnen, „Bestand" tippen → „Kasse verlassen?";
  „Auf der Kasse bleiben" → Menü noch offen, Fokus auf „Bestand"; „Trotzdem
  verlassen" → Menü zu, Bestand offen.
- **WebKit:** `pointerdown` ausserhalb schliesst ein Popover (iOS-Safari).
- Die Deploy-Vorschau baut gegen dev; nur lesende Handabnahme, keine
  verändernden Tests gegen Produktion.

## Umsetzung — die Reihenfolge

Zweig `etappe-16-navigation-hilfe` von `main` (`e189c1f`). Je Aufgabe Test
zuerst, dann Code, `npx vitest run <datei>`; vor jedem Commit `npm run
typecheck && npm run lint && npm run text:umlaute`.

1. Dieses Design-Dokument. **Halt: Der Nutzer liest es und gibt es frei.**
2. Plan-Dokument `docs/superpowers/plans/2026-09-18-etappe-16-navigation-hilfe.md`.
3. Spezifikation 2.3 mit Abschnitt 4.8, F-70 und F-71.
4. `src/lib/navigation.ts` + Test.
5. `Aufklappknopf`, `useAufklapper`, `Menuesymbol`, `Pfeilsymbol` +
   `Aufklapper.dom.test.tsx`.
6. `Navigationspunkt`, `Navigationsgruppe`, Shell iteriert
   `sichtbareNavigation`; Shell-Tests Bestand plus „Gruppen der Navigation";
   die Kommentare aus `Shell.tsx` ersetzen.
7. Menü am Handy: Kopfbereich-Wrapper, Menü-Knopf, `<nav>`-Klassen, Schliessen
   in `beiPunkt` und `trotzdemVerlassen`; Tests „Menü am Handy".
8. `src/hilfe/inhalt.tsx` mit Gerüst und Platzhalterprosa + `inhalt.test.tsx`.
9. `Hilfeabschnitt.tsx`, `pages/Hilfe.tsx`, Route, `Hilfe.dom.test.tsx`.
10. Hilfetexte aus der Faktentabelle, Glossar; Anführungszeichen der
    Bildschirmsätze ausdrücklich prüfen.
11. CLAUDE.md-Absatz; Verfahrensdokumentation Kapitel 2, Fassung 0.1.3.
12. Messung, Protokoll, Ergebnis zurück in dieses Dokument.
13. PR, CI grün, Fast-Forward-Merge = Deployment; danach die Live-Site laden
    und `/hilfe` als Benutzer, Verwalter und Admin prüfen. Keine Migration,
    kein `auth-konfig`.

**Verifikation:** `npm test` (1377 plus die neuen Fälle), `npm run test:tools`
(67), `npm run typecheck`, `npm run lint`, `npm run text:umlaute`. `npm run
test:db` bleibt bei 1567 — keine Datenbankänderung, und Anna bleibt
`benutzer`.

## Ausserhalb des Umfangs

- **Ein „?"-Link je Seite** auf `/hilfe#kennung` — **am 18.09.2026 verworfen**,
  nicht vertagt. Er löst das Problem an der Kasse nicht (er ist eine
  Navigation wie jede andere, die Rückfrage kommt trotzdem), er kostet ein
  Element auf vierzehn Seiten, und die Hilfe war zum Zeitpunkt der
  Entscheidung von niemandem benutzt worden. Die Anker stehen; wieder
  aufgegriffen wird er erst, wenn jemand am Tresen die Hilfe vermisst hat —
  dann auf Inventur und Monatsabschluss, nicht überall.
- **`matchMedia`** und ein zweiter Baum je Breite (R1).
- **Ein Icon-Pack.** Zwei Symbole rechtfertigen keine Abhängigkeit; Bauform
  wie `Augensymbol.tsx`.
- **Änderungen an `src/index.css`.** Alles läuft über Tailwind-Klassen und
  vorhandene Tokens.
- **Pfeiltasten-Navigation** in den Gruppen (R6).

## Risiken und Hingenommenes

1. **Breite bei genau 48rem.** Acht Einträge plus drei Pfeile liegen grob bei
   760–780 px. Entscheidet die Messung, nicht der Entwurf. Kein
   Überlauf-Scrollen am `<nav>` — es schnitte die Popover ab.
2. **Kopfzeile bei 360 px** könnte umbrechen; Rückfall oben in „Messung".
3. **Browser-Zurück** schliesst ein offenes Menü nicht (R3). Ein Klick
   ausserhalb tut es.
4. **Zwei Tipps bis „Artikel" am Handy** (Menü, dann Stammdaten). Folge der
   Entscheidung 5; N-01 verlangt „mobil nutzbar", nicht „für Verwalterarbeit
   optimiert" — hingenommen.
5. **Viel deutsche Prosa in einer `.tsx`.** `text:umlaute` liest nur
   Kommentare; die Anführungszeichen-Regel gilt für jeden Bildschirmsatz.
   Aufgabe 10 prüft das ausdrücklich.

## Nachtrag 18.09.2026: Karten statt Spalte

Nach der Auslieferung hat der Nutzer die Hilfeseite am Gerät gesehen und
beanstandet, sie sei nicht optimal dargestellt und könne interaktiver und
schöner sein. Zwei Befunde standen dahinter: Tailwinds Preflight setzt
`list-style: none` auf `ol` und `ul`, und `index.css` stellte es nirgends
wieder her — die Handgriffe unter „So geht es" standen ohne Ziffern, die
Punkte unter „Worauf achten" ohne Aufzählungszeichen. Und die Seite war eine
einzige lange Spalte ohne Rahmen, Karte oder Abzeichen; `<details>` kam im
Repository nicht vor.

Die Entscheidung (18.09.2026, 13:55): Je Menüpunkt eine aufklappbare Karte
auf nativem `<details>/<summary>`, standardmässig zu; „Wer darf" als drei
Rollenmarken in der Kopfzeile statt als Satz im Rumpf; eine wortweise Suche
über alle Karten nach der Regel der Kassensuche (R145); die Listenzeichen
zurück über eine benannte Klasse `.fliesstext`. Das gesonderte
Inhaltsverzeichnis entfällt — die Karten in Navigationsreihenfolge mit den
Gruppennamen als Zwischenzeile sind die Übersicht. Verbindlich ist der neue
Wortlaut von **F-71 in Spezifikation 2.4**; der Abschnitt „Aufbau der Seite"
in Teil 2 oben bleibt als Stand von damals stehen. Der Plan liegt unter
`~/.claude/plans/die-hilfe-seite-bzw-giggly-wand.md`, die Umsetzung auf dem
Zweig `hilfe-karten-suche`.
