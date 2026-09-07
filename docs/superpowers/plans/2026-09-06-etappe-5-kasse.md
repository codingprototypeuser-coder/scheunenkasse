# Etappe 5 — Die Kasse: Umsetzungsplan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.
> Ein frischer Umsetzer je Aufgabe, danach Review, danach enge Nachprüfung des Fix-Diffs.

**Herkunft:** Entwurf `docs/superpowers/specs/2026-09-05-etappe-5-kasse-design.md`, vom
Nutzer am 06.09.2026 freigegeben nach zwei adversarischen Gegenprüfungen (Ledger
`.superpowers/sdd/2026-09-05-etappe-5-kasse/progress.md`). Gesamtplan E5: F-10 bis F-12,
F-15 Basis, F-16, N-01. Alle zehn Entwurfsentscheidungen kommen vom Nutzer (Tabelle
„Entscheidungen dieser Sitzung" im Entwurf); wer von einer abweichen will, fragt ihn.

**Goal:** Die Kasse als Startseite: Kacheln antippen, Bon führen, mit Gegeben und Rückgeld
buchen, Bonnummer sehen — über die bestehende RPC `kassieren`, mit stabiler Bonkennung,
Zeitgrenze und Sperre. **Keine Migration, keine neue Datenbankfunktion**; nur zwei
pgTAP-Fälle kommen dazu.

**Zweig:** `etappe-5-kasse` von `main` (a946d9e); der Entwurf liegt dort schon (76a174d).
Dev ist die Kladde für `test:db`; prod bleibt bis zum Merge unberührt.

**Spec:** `spezifikation_scheunenkasse.md` v0.9 ist die bindende Autorität; Aufgabe 12 hebt
sie auf v1.0 (Ersatzwortlaut dort, wie R66: erst wenn der Code steht). Der Entwurf
argumentiert aus ihr und ist die Vorlage für jede Zeile dieses Plans; wo der Plan vom
Entwurf abweicht, sagt er es als Ruling, und Aufgabe 12 trägt es als Nachtrag in den Entwurf.

**Tech Stack:** React 19, react-router 8 mit `BrowserRouter` (kein Data-Router, deshalb kein
`useBlocker`), Vite, Tailwind v4 (Tokens in `src/index.css`), Vitest 4 mit jsdom 28 und
@testing-library/react 16 (nur `fireEvent`, kein user-event, kein jest-dom), Supabase-JS 2
(PostgREST), pgTAP über `scripts/db-test.mjs`. Gemessen am 06.09.2026: In der
jsdom-Umgebung von Vitest sind `AbortSignal.timeout`, `crypto.randomUUID` und ein
abbrechbares `beforeunload`-Ereignis vorhanden.

---

## Global Constraints

Sie gelten für **jede** Aufgabe und stammen aus `CLAUDE.md`, der Spezifikation und dem
Entwurf:

- **Sprache:** Deutsch in Oberfläche, Dokumentation und Kommentaren, Umlaute nur dort, wo
  jemand liest (Bildschirmtext, Markdown, `raise exception`-Sätze). Umlautfrei: Bezeichner,
  Dateinamen, SQL-Bezeichner, Codekommentare — auch in Zitaten (R34). Englisch in
  Commit-Nachrichten.
- **Geld** nur in Cent als Ganzzahl, in der Oberfläche nur `<Betrag cent={} />`. Ein Satz
  mit Betrag ist JSX mit `<Betrag>`, nie eine Zeichenkette. In Tests: `formatCent` setzt vor
  das Eurozeichen U+202F — Vergleiche mit `\s` (`/8,50\s€/`), nie mit einem Leerzeichen.
- **Zeit:** `geraetezeitJetzt()` in `src/lib/datetime.ts` ist die **einzige** Stelle für
  `toISOString()`; die Abnahme grept es. Kein Datumsschnitt, keine Zeitraumarithmetik im
  Browser.
- **Schichtung** `pages/ → kasse/ + components/ + data/ → lib/`, nie nach oben. `src/kasse/`
  importiert `components/` und `lib/`, nie `pages/`, `data/` oder `auth/`. `src/data/*`
  bezieht die Domänentypen der Kasse aus `src/kasse/typen.ts` **nur per `import type`**
  (Aufgabe 3 schreibt den Satz in CLAUDE.md). `supabase.` nur in `src/lib/supabase.ts`,
  `src/data/*`, `src/auth/*`; `src/App.tsx` reicht den Client als Prop weiter (R17).
- **Keine Migration, keine neue Datenbankfunktion.** Kein `db:push`. Die pgTAP-Nachträge
  laufen mit `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && npm run
  test:db` — Export und Befehl **im selben Bash-Aufruf**, den Wert nie ausgeben — gegen dev
  (`cat supabase/.temp/project-ref` = `swgzdjwxedstqaednphx`). Nie zwei pgTAP-Läufe
  gleichzeitig. Testdaten mit Präfix `zzz-test-` und festen UUIDs, Tests zählen nur ihre
  eigenen Kennungen (in dev liegen echte `zzz Handabnahme`-Zeilen).
- **RED vor GREEN, Mutationen messen statt behaupten.** Jeder Fall erst rot mit der roten
  Zeile im Bericht, dann grün; je Aufgabe die genannten Mutationen mit roter Zahl. Tests, die
  an `useAsync` oder an einem Promise hängen, spülen den Mikrotask (`await waitFor(…)`,
  `await act(async () => {})`), sonst ist das RED aus dem falschen Grund grün.
  Zusicherungen auf `aria-busy` warten erst auf „an", dann auf „aus"; hängende Promises
  per `mockReturnValue(new Promise(() => {}))` oder mit von Hand aufgelöstem `resolve`.
- **Live-Regionen im Test:** Auf eine Meldung wird **nie** über ihre Rolle gewartet
  (`findByRole('status')`, `findByRole('alert')`), sondern über ihren Text
  (`await screen.findByText('…')`); erst danach wird geprüft, in welcher Region sie steht
  (`within(getByRole('status', { name: 'Kassenmeldung' }))`). Grund: Die Kasse hält zwei
  dauerhafte, oft leere Regionen (R148 c), daneben eine in den Kacheln und eine im
  Bon-Bereich — eine Rollenabfrage ohne Namen ist mehrdeutig, und eine leere Region
  erfüllt jedes `findByRole` sofort.
- **Testgerüst** wie im Haus: `fireEvent`, `getAttribute`, `waitFor`, `within`;
  `vi.mock('../data/…')` für Datenmodule, `CLIENT = {} as Kassenclient` als Prop,
  `SitzungKontext.Provider` und `MemoryRouter` von Hand; `console.warn` per
  `vi.spyOn(console, 'warn').mockImplementation(() => {})`. Die Sätze des Entwurfs stehen
  in den Tests **als Literale** (`getByText('…')`), nicht als Import aus `saetze.ts` — ein
  Test, der die Konstante importiert, prüft den Wortlaut nicht.
- **Nie stilles Scheitern.** Kein `catch {}` ohne Reaktion; jeder Rückweg setzt Zustand oder
  ruft `console.warn` mit Satz und Fehlerobjekt (R101). Jede Liste hat einen Leerzustand mit
  Satz; ein Kasten (`Hinweis`) trägt einen Titel ohne Punkt.
- **Knöpfe, die den Fokus tragen, werden nie `disabled`** (R46/R84/R87): `aria-busy`
  während der Arbeit, `aria-disabled` plus Wache für strukturelle Sperren, beides als
  `|| undefined`, damit kein dauerhaftes `aria-busy="false"` im Baum steht. Eingabefelder
  werden mit `disabled` gesperrt (R48/R86). Die Abnahme grept `disabled` an `Knopf` unter
  `src/kasse/` und `src/pages/Kasse.tsx` — erlaubt ist es dort nur an „Zurück" im
  Bezahlen-Dialog.
- **Berührungsziele:** Kacheln mindestens 96 px (`min-h-24`), alle Schaltflächen der Kasse
  mindestens 52 px (`min-h-touch-kasse`, Token aus Aufgabe 4), Kacheln, Zeilenknöpfe und
  Vorschläge mit `touch-manipulation`. Kein Farbwert im Code, nur Tokens.
- **Git:** `git add` nur eigene Dateien, Commits mit `git commit --only <eigene Dateien>`
  (neue Dateien vorher einzeln `git add`), kein `git stash`, kein `git checkout --` auf
  uncommittete eigene Dateien, kein `git add -A`, **nach dem Bericht kein `--amend`**
  (das Reviewpaket wird auf dem gemeldeten HEAD gebaut; Korrekturen als neuer Commit).
  Für einen nachträglichen RED-Nachweis: `git show HEAD:<datei> > <Scratchpad-Kopie>` und
  den Import umbiegen.
- **Während paralleler Arbeit unter `src/`** (Ruling R137 unten): nur `npx vitest run
  <eigene Testdateien>`; `npm run typecheck`, `npm run lint` und der volle `npm test` erst,
  wenn der Partner der Welle seinen Bericht abgegeben hat — oder im Bericht sagen, dass
  der volle Lauf wegen der halbfertigen Datei des Partners ausstand.

## Reihenfolge und Parallelität

| Aufgabe | Inhalt | Dateien | läuft |
|---|---|---|---|
| 1 | Bon-Kern, Typen, Sätze | `src/kasse/typen.ts`, `src/kasse/saetze.ts`, `src/kasse/bonReducer.ts` (+Test), `vitest.config.ts` | zuerst, parallel zu 2 |
| 2 | Zwei pgTAP-Zusicherungen | `supabase/tests/100_rpc_kassieren.sql` | parallel zu 1 (kein `src/`) |
| 3 | Datenschicht und lib | `src/data/kasse.ts` (+Test), `src/data/preisliste.ts` (+Test), `src/lib/datetime.ts`, `src/lib/errors.ts`, `src/lib/ganzzahl.ts` (+Tests), `CLAUDE.md` | nach 1, parallel zu 4 |
| 4 | Geldfeld heraus, Knopf mit `ref`, Token, R133 | `src/components/geldfeld.ts`, `src/components/Geldfeld.tsx` (+Test), `src/components/Knopf.tsx` (+Test), `src/index.css`, `src/pages/verwaltung/Artikel.tsx` (+Test) | nach 1, parallel zu 3 |
| 5 | Navigationssperre und Shell | `src/components/navigationssperre.ts`, `src/components/Navigationssperre.tsx` (+Test), `src/components/Shell.tsx` (+Test), `src/App.tsx` (nur der Provider) | nach 3 und 4, parallel zu 6 |
| 6 | Kacheln | `src/kasse/Kacheln.tsx` (+Test) | nach 3 und 4, parallel zu 5 |
| 7 | Bon-Bereich | `src/kasse/menge.ts` (+Test), `src/kasse/Bonbereich.tsx` (+Test) | nach 5 und 6, parallel zu 8 |
| 8 | Bezahlen | `src/kasse/Bezahlen.tsx` (+Test) | nach 5 und 6, parallel zu 7 |
| 9 | Seite — Grundpfad, Erfolg, Nachladen, Sperre | `src/pages/Kasse.tsx` (+Test), `src/App.tsx` (Routen), `src/pages/Start.tsx` (entfällt) | nach 7 und 8, allein |
| 10 | Seite — Fehlerweg 1 „keine Antwort" | `src/pages/Kasse.tsx` (+Test) | nach 9, allein |
| 11 | Seite — Fehlerwege 2 bis 5 und die Marke | `src/pages/Kasse.tsx` (+Test) | nach 10, parallel zu 12 |
| 12 | Spezifikation v1.0, Nachtrag im Entwurf | `spezifikation_scheunenkasse.md`, `docs/superpowers/specs/2026-09-05-etappe-5-kasse-design.md` | nach 10, parallel zu 11 (kein `src/`) |
| 13 | Abnahme | — | zuletzt, dann Freigabe |

Wellen: (1 ‖ 2) → (3 ‖ 4) → (5 ‖ 6) → (7 ‖ 8) → 9 → 10 → (11 ‖ 12) → 13. Die Abhängigkeiten,
die die Reihenfolge tragen: `typen.ts` und `saetze.ts` (1) vor allem in `src/kasse/`; der
Token (4) vor den Kacheln (6); `ComponentProps<'button'>` an `Knopf` (4) und
`ganzzahlBereichSatz` (3) vor dem Bon-Bereich (7); `Geldfeld` mit `disabled` (4) vor
`Bezahlen` (8); `App.tsx` fassen zwei Aufgaben nacheinander an: Aufgabe 5 hängt den Provider um
`<Routes>`, Aufgabe 9 baut die Routen um — **der Provider gehört zu Aufgabe 5**, weil die
Shell ihn ab da liest und `useNavigationssperre()` ohne ihn wirft; sonst stürzte die
laufende Anwendung von Welle 3 bis Aufgabe 9 bei jedem Seitenaufruf in die Fehlergrenze,
ohne dass ein Test es sähe (kein Test rendert `App`). Aufgabe 6 fasst `App.tsx` nicht an,
R137 bleibt gewahrt. `Shell.dom.test.tsx`
gehört allein Aufgabe 5, die dort `Start` durch einen Platzhalter ersetzt, damit Aufgabe 9
`Start.tsx` löschen kann, ohne den Test anzufassen; `Artikel.tsx` und sein Test gehören
allein Aufgabe 4.

**Ruling R137 (Verfahren):** Zwei Umsetzer dürfen parallel unter `src/` arbeiten, wenn ihre
Dateien disjunkt sind und keiner die neue Datei des anderen importiert. Das lockert
„nacheinander unter `src/`" aus der Nachlese 2 (R109), und der Preis steht dabei: Vitest
kompiliert je Datei nur, was sie importiert — `tsc -b --noEmit` und `oxlint` sehen dagegen
das ganze Projekt, also auch die halbfertige Datei des Partners. Deshalb während der Welle
nur `npx vitest run <eigene Dateien>`, und typecheck, lint und der volle Lauf einmal nach
beiden Berichten (Global Constraints). Höchstens zwei Umsetzer je Welle.
**Ausnahme in Welle 1:** Aufgabe 2 hält keine Datei unter `src/`, deshalb darf Aufgabe 1
dort den vollen Lauf samt Abdeckung fahren. Reviews: Aufgabe 2
über `review-db.workflow.js` (art `db`), alle anderen (art `ui`) bzw. Aufgabe 12 durch einen
Einzelprüfer; jeder Review-Auftrag trägt die Klausel „du beauftragst keine Subagenten";
nach jeder Fixrunde eine enge Nachprüfung; Reviewpakete pfadgefiltert. Kostet, wenn falsch:
ein roter Projektlauf, den der zweite Bericht auflöst; ein verlorener Commit kennt `git
reflog`.

---

## Aufgabe 1: Bon-Kern, Typen und die Sätze der Kasse

**Befund** (Entwurf „Der Bon-Kern", „Datenschicht", „Fehler und Leerzustände"): Der Bon
lebt als reine Daten im Speicher der Seite, gebunden über `useReducer`; Preis, Bezeichnung
und Größe werden beim Antippen eingefroren, die Kennung bleibt für das ganze Leben des Bons
stabil, und zwei Helfer (`neubepreisen`, `abgleichen`) liefern zwei Ergebnisse zugleich —
den nächsten Bon und die herausgefallenen Positionen. `vitest.config.ts` nennt
`src/kasse/bonReducer.ts` seit Etappe 1 in der Abdeckungsliste, obwohl die Datei fehlt —
eine Schwelle auf eine fehlende Datei ist still erfüllt (der Eintrag `offlineQueue.ts`
beweist es in jedem CI-Lauf).

**Ruling R138:** Der Reducer arbeitet über `Bon | null` (der Bon beginnt als `null`, bis
die erste Datenlast da ist) und behandelt eine Aktion, die nicht anwendbar ist —
`mengeSetzen` außerhalb 1 bis 999, `erhoehen` auf einen Artikel, der nicht im Bon steht,
jede Bon-Aktion auf `null` — mit dem **unveränderten** Zustand, ohne Ausnahme und ohne
`console.warn`. Das ist kein stilles Scheitern: Die Stelle mit dem Satz ist der Leser im
Bon-Bereich (Aufgabe 7), der Reducer ist die letzte Wache, und eine Ausnahme im Reducer
würfe die Seite in die Fehlergrenze. Kostet, wenn falsch: eine Wache, die zweimal steht.

**Ruling R139:** Alle Bildschirmsätze, die **die Oberfläche selbst** formuliert, stehen
einmal in `src/kasse/saetze.ts`; die Sätze der Datenschicht bleiben bei ihrer
Datenfunktion (`ARTIKEL_GELOESCHT_SATZ` in `data/kasse.ts`, `STANDARDLISTE_FEHLT_SATZ` in
`data/preisliste.ts`, beide Aufgabe 3) — `src/data/` darf aus `src/kasse/` nur Typen
beziehen. Neu gegenüber dem Entwurf sind `LADEN_SATZ` und `LADEFEHLER_TITEL`: `Warten`
braucht einen Text, `Hinweis` einen Titel. Alle Sätze stehen einmal,
damit Seite, Bezahlen-Dialog und Sperrhinweis denselben Wortlaut tragen; Tests schreiben
die Sätze als Literale (Global Constraints). Die Sätze sind die des Entwurfs, Abschnitt
„Fehler und Leerzustände", wortgleich. Kostet, wenn falsch: eine Datei mehr unter
`src/kasse/`.

**Files:**
- Create: `src/kasse/typen.ts`, `src/kasse/saetze.ts`, `src/kasse/bonReducer.ts`,
  `src/kasse/bonReducer.test.ts`
- Modify: `vitest.config.ts:46-52` (Schwelle für `bonReducer.ts`, Kommentar am toten
  Eintrag `offlineQueue.ts`)

**Interfaces:**
- Produces (`typen.ts`): `Kassenartikel`, `Standardpreisliste`, `Kassendaten`, `Position`,
  `Bon`, `Auftrag`, `Kassenantwort`, `Versuch` — genau wie unten.
- Produces (`bonReducer.ts`): `MENGE_MIN = 1`, `MENGE_MAX = 999`, `type BonAktion`,
  `bonReducer(bon: Bon | null, aktion: BonAktion): Bon | null`, `neuerBon(preislisteId):
  Bon`, `summeCent(bon): number`, `anzeigename({ bezeichnung, groesse }): string` („Pils
  0,5 l", ohne Größe nur „Pils"), `neubepreisen(bon, preise: Map<string, number>,
  preislisteId): { bon: Bon; entfernt: Position[] }`, `abgleichen(bon,
  vorhandeneArtikelIds: Set<string>): { bon: Bon; entfernt: Position[] }`.
- Produces (`saetze.ts`): die Konstanten unten.
- Consumes: `AppError` aus `src/lib/errors.ts` (nur als Typ).

### Schritte

- [ ] **Schritt 1: `src/kasse/typen.ts`** (keine Tests, nur Typen):

```ts
import type { AppError } from '../lib/errors'

/**
 * Die Domaenentypen der Kasse. Sie liegen HIER und nicht in src/data/, weil
 * Bausteine in src/kasse/ und die Seite sie brauchen und src/data/ sie nur
 * erzeugt; data/kasse.ts bezieht sie per `import type` (CLAUDE.md, Schichtung).
 */

/** Ein Artikel, wie die Kasse ihn sieht — jeder lesbare, auch der nicht angebotene. */
export interface Kassenartikel {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorieId: string
  kategorieName: string
  kategorieSortierung: number
  menge: number
  /** F-32: menge < mindestbestand. */
  unterMindestbestand: boolean
  /** F-35: menge < 0. */
  negativ: boolean
  /** artikel.aktiv UND kategorie.aktiv — was am Tresen im Angebot ist. */
  angeboten: boolean
}

export interface Standardpreisliste {
  id: string
  bezeichnung: string
}

export interface Kassendaten {
  artikel: Kassenartikel[]
  /** Verkaufspreis je Artikelkennung aus der Standardliste; fehlt: kein Preis. */
  preise: Map<string, number>
  preisliste: Standardpreisliste
}

/** Eine Bonposition mit den beim Antippen EINGEFRORENEN Angaben (F-11). */
export interface Position {
  artikelId: string
  bezeichnung: string
  groesse: string | null
  einzelpreisCent: number
  menge: number
}

export interface Bon {
  /** crypto.randomUUID() beim Erzeugen; stabil fuer das ganze Leben des Bons (N-04). */
  id: string
  /** Die Standardliste aus der Datenlast, im Bon eingefroren — Behauptung beim Buchen. */
  preislisteId: string
  positionen: Position[]
}

/** Der Auftrag an kassieren, beim ersten „Buchen" eingefroren und bei jeder Wiederholung unveraendert. */
export interface Auftrag {
  bonId: string
  positionen: { artikelId: string; menge: number }[]
  /** Geraetezeit als ISO-Zeitstempel, EINMAL gezogen (geraetezeitJetzt). */
  kassiertAm: string
  preislisteId: string
  erwarteteSummeCent: number
}

/** Die Antwort von kassieren in Domaenenform (data/kasse.ts uebersetzt). */
export interface Kassenantwort {
  bonId: string
  nummer: number
  jahr: number
  summeCent: number
  preislisteId: string
  nachtraeglich: boolean
  bereitsGebucht: boolean
}

/**
 * Der Buchungsversuch der Seite. `gegebenCent` steht NEBEN dem Auftrag, nicht
 * darin — der Auftrag geht an den Server, der gegebene Betrag nicht (F-12).
 */
export type Versuch =
  | { status: 'ruhe' }
  | { status: 'laeuft'; auftrag: Auftrag; gegebenCent: number | null }
  | { status: 'ohneAntwort'; auftrag: Auftrag; gegebenCent: number | null; fehler: AppError }
  | { status: 'abgelehnt'; fehler: AppError }
```

- [ ] **Schritt 2: `src/kasse/saetze.ts`** — alle Sätze aus „Fehler und Leerzustände",
  wortgleich; kein Satz mit Betrag (die sind JSX in der Seite):

```ts
/**
 * Die Bildschirmsaetze der Kasse, einmal fuer Seite, Dialog und Sperrhinweis
 * (Ruling R139). Wortlaut: Entwurf, Abschnitt „Fehler und Leerzustaende".
 * Saetze mit Geldbetrag stehen NICHT hier — sie sind JSX mit <Betrag>.
 */
export const LADEN_SATZ = 'Die Kasse wird geladen …'
export const LADEFEHLER_TITEL = 'Die Kasse konnte nicht geladen werden'
export const NACHLADEN_SATZ = 'Die Kasse wird neu geladen …'
export const KEINE_KACHEL_TITEL = 'Keine Artikel im Angebot'
export const KEINE_KACHEL_SATZ = 'Es gibt keine aktiven Artikel in einer aktiven Kategorie.'
export const KEIN_PREIS_SATZ = 'Kein Preis hinterlegt'
export const LEERER_BON_SATZ = 'Noch keine Position. Artikel antippen.'
export const BUCHT_SATZ = 'Der Bon wird gebucht …'
export const NACHTRAEGLICH_SATZ =
  'Der Verkaufszeitpunkt liegt in einem abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet.'
export const SPERRGRUND_PREISE_SATZ = 'Die Preise werden neu geladen …'
export const SPERRGRUND_ARTIKEL_SATZ = 'Die Artikel werden neu geladen …'
export const OHNE_ANTWORT_TITEL = 'Keine Antwort vom Server'
export const OHNE_ANTWORT_SATZ =
  'Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut senden — es wird nichts doppelt gebucht.'
export const FREMDE_KENNUNG_SATZ = 'Die Antwort des Servers gehört zu einem anderen Bon.'
export const VERWERFEN_TITEL = 'Bon verwerfen?'
export const VERWERFEN_GEBUCHT_SATZ =
  'Der Bon ist möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen.'
export const PREISE_GEAENDERT_TITEL = 'Preise haben sich geändert'
export const PREISE_GEAENDERT_SATZ =
  'Die Preise haben sich geändert, während der Bon offen war. Bitte den Bon prüfen und erneut kassieren.'
export const UHRZEIT_SATZ = 'Bleibt die Meldung, bitte die Uhrzeit des Geräts prüfen.'
export const ARTIKEL_WEG_TITEL = 'Artikel nicht mehr vorhanden'
export const ABGELEHNT_TITEL = 'Buchung abgelehnt'

/** „Pils 0,33 l" hat keinen Preis mehr und wurde entfernt. */
export function ohnePreisEntferntSatz(name: string): string {
  return `„${name}“ hat keinen Preis mehr und wurde entfernt.`
}

/** „Pils 0,33 l" gibt es nicht mehr und wurde aus dem Bon entfernt. */
export function artikelWegEntferntSatz(name: string): string {
  return `„${name}“ gibt es nicht mehr und wurde aus dem Bon entfernt.`
}

/** Keine Artikel zu „xyz". */
export function keineTrefferSatz(suche: string): string {
  return `Keine Artikel zu „${suche}“.`
}

/** Bon mit 3 Positionen verwerfen? */
export function verwerfenRueckfrageSatz(anzahl: number): string {
  return anzahl === 1 ? 'Bon mit 1 Position verwerfen?' : `Bon mit ${String(anzahl)} Positionen verwerfen?`
}
```

  Die Anführungszeichen sind „ (U+201E) und “ (U+201C), in Code und Tests gleich.
- [ ] **Schritt 3: RED in `src/kasse/bonReducer.test.ts`** (Projekt `logik`, kein DOM).
  Rot, weil die Datei nicht existiert. Testdaten oben in der Datei:

```ts
import { describe, expect, it } from 'vitest'
import type { Bon, Kassenartikel } from './typen'
import {
  MENGE_MAX,
  abgleichen,
  anzeigename,
  bonReducer,
  neubepreisen,
  neuerBon,
  summeCent,
} from './bonReducer'

const PILS: Kassenartikel = {
  id: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k-bier', kategorieName: 'Bier',
  kategorieSortierung: 10, menge: 12, unterMindestbestand: false, negativ: false, angeboten: true,
}
const COLA: Kassenartikel = { ...PILS, id: 'a-cola', bezeichnung: 'Cola', groesse: '0,33 l' }
const LISTE = 'pl-standard'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function bonMit(...schritte: Array<Parameters<typeof bonReducer>[1]>): Bon {
  let bon: Bon | null = neuerBon(LISTE)
  for (const schritt of schritte) bon = bonReducer(bon, schritt)
  if (bon === null) throw new Error('Bon ist null')
  return bon
}
```

  Die Fälle (jeder ein `it`, Beschreibung im Text):
  1. `neuerBon` liefert eine UUID (Regex oben), `preislisteId = LISTE`, leere Positionen;
     zwei Aufrufe liefern verschiedene Kennungen.
  2. Zweites Antippen fasst zusammen: `hinzufuegen(PILS, 250)` zweimal → eine Position,
     `menge 2`, `einzelpreisCent 250`.
  3. Reihenfolge des ersten Antippens: PILS, COLA, PILS → `['a-pils', 'a-cola']`.
  4. Preis, Bezeichnung und Größe bleiben eingefroren: `hinzufuegen(PILS, 250)`, dann
     `hinzufuegen({ ...PILS, bezeichnung: 'Pilsener' }, 300)` → Position trägt weiter
     `'Pils'`, `'0,5 l'` und `250`, Menge 2.
  5. `verringern` bei 1 entfernt die Position; bei 2 wird 1.
  6. `erhoehen` bleibt bei 999 stehen: `mengeSetzen 999` dann `erhoehen` → 999;
     `hinzufuegen` desselben Artikels bei 999 → 999.
  7. `mengeSetzen` nimmt 0, 1000 und 2.5 nicht an (Bon bleibt **dasselbe** Objekt, `toBe`),
     nimmt 1 und 999 an.
  8. `entfernen` entfernt; `entfernen` eines fremden Artikels lässt den Bon unverändert.
  9. Kennung und Listenkennung bleiben über `hinzufuegen`, `erhoehen`, `verringern`,
     `mengeSetzen`, `entfernen` gleich (`bon.id` vorher = nachher); `verwerfen` liefert
     eine **neue** Kennung mit **derselben** Listenkennung und leeren Positionen;
     `neuerBon('pl-anders')` wechselt beides.
  10. Aktionen auf `null`: `bonReducer(null, { typ: 'hinzufuegen', … })` → `null`;
      `bonReducer(null, { typ: 'neuerBon', preislisteId })` → Bon; `ersetzen` übernimmt
      den übergebenen Bon (`toBe`).
  11. `summeCent`: 3 × 250 + 1 × 100 = 850; leerer Bon 0.
  12. `neubepreisen`: Preise `Map([['a-pils', 300]])`, Liste `'pl-neu'` → Pils trägt 300,
      Cola (ohne Preis) steht in `entfernt` mit ihrer alten Position, `bon.preislisteId ===
      'pl-neu'`, `bon.id` unverändert, Menge von Pils unverändert.
  13. `abgleichen` mit `new Set(['a-pils'])` → Cola entfernt, Pils bleibt; ein Set mit
      beiden lässt beides — und ein Set, das einen **deaktivierten** Artikel enthält, den
      die Kacheln nicht zeigen, lässt ihn im Bon (der Test übergibt schlicht beide
      Kennungen; die Aussage „nur fehlende, nicht deaktivierte" ist die Zusicherung, dass
      der Helfer die ungefilterte Menge bekommt — Aufgabe 11 misst das an der Seite).
  14. `anzeigename`: `{ bezeichnung: 'Pils', groesse: '0,5 l' }` → `'Pils 0,5 l'`; ohne
      Größe `'Pils'`.
- [ ] **Schritt 4: GREEN — `src/kasse/bonReducer.ts`.**

```ts
import type { Bon, Kassenartikel, Position } from './typen'

/**
 * Der Bon-Kern: reine Funktionen ohne React und DOM, ueber useReducer an die
 * Seite gebunden. Der Name steht seit Etappe 1 in vitest.config.ts.
 *
 * DER PREIS WIRD BEIM ANTIPPEN EINGEFROREN (F-11): `hinzufuegen` nimmt den
 * Preis aus der Preiskarte der Kacheln und aendert ihn im offenen Bon nie
 * still — auch nicht nach einem Nachladen. Was der Server beim Buchen anders
 * sieht, meldet er als SK012/SK013, und die Seite bepreist dann AUSDRUECKLICH
 * neu (neubepreisen unten, Fehlerweg 2 im Entwurf).
 *
 * DIE KENNUNG BLEIBT STABIL. Anders als die Zaehlmaske (Ruling R38/R43) zieht
 * die Kasse nach einer verlorenen Antwort KEINE neue Kennung: kassieren bucht
 * absolut, eine neue Kennung ergaebe einen zweiten Bon und einen doppelten
 * Bestandsabgang. Neue Kennungen gibt es nur in neuerBon und verwerfen.
 *
 * Ruling R138: Eine nicht anwendbare Aktion (Menge ausserhalb 1..999, Artikel
 * nicht im Bon, Bon-Aktion auf null) liefert den Zustand UNVERAENDERT — ohne
 * Ausnahme und ohne console.warn. Die Stelle mit dem Satz ist der Leser im
 * Bon-Bereich; der Reducer ist die letzte Wache, keine Ansage.
 */

/** Grenzen aus dem Buchungsvertrag (7.3): Menge 1..999 je Position. */
export const MENGE_MIN = 1
export const MENGE_MAX = 999

export type BonAktion =
  | { typ: 'neuerBon'; preislisteId: string }
  | { typ: 'hinzufuegen'; artikel: Kassenartikel; preisCent: number }
  | { typ: 'erhoehen'; artikelId: string }
  | { typ: 'verringern'; artikelId: string }
  | { typ: 'mengeSetzen'; artikelId: string; menge: number }
  | { typ: 'entfernen'; artikelId: string }
  | { typ: 'verwerfen' }
  | { typ: 'ersetzen'; bon: Bon }

export function neuerBon(preislisteId: string): Bon {
  return { id: crypto.randomUUID(), preislisteId, positionen: [] }
}

/** „Pils 0,5 l" — der Anzeigename fuer Kacheln, Bonzeilen und Saetze. */
export function anzeigename(artikel: { bezeichnung: string; groesse: string | null }): string {
  return artikel.groesse === null ? artikel.bezeichnung : `${artikel.bezeichnung} ${artikel.groesse}`
}

function mitMenge(bon: Bon, artikelId: string, menge: number): Bon {
  return {
    ...bon,
    positionen: bon.positionen.map((p) => (p.artikelId === artikelId ? { ...p, menge } : p)),
  }
}

function ohne(bon: Bon, artikelId: string): Bon {
  return { ...bon, positionen: bon.positionen.filter((p) => p.artikelId !== artikelId) }
}

function position(bon: Bon, artikelId: string): Position | undefined {
  return bon.positionen.find((p) => p.artikelId === artikelId)
}

export function bonReducer(bon: Bon | null, aktion: BonAktion): Bon | null {
  switch (aktion.typ) {
    case 'neuerBon':
      return neuerBon(aktion.preislisteId)
    case 'ersetzen':
      return aktion.bon
    default:
      break
  }
  // Ruling R138: ohne Bon gibt es nichts zu aendern.
  if (bon === null) return null

  switch (aktion.typ) {
    case 'hinzufuegen': {
      const vorhanden = position(bon, aktion.artikel.id)
      if (vorhanden !== undefined) {
        return mitMenge(bon, vorhanden.artikelId, Math.min(vorhanden.menge + 1, MENGE_MAX))
      }
      return {
        ...bon,
        positionen: [
          ...bon.positionen,
          {
            artikelId: aktion.artikel.id,
            bezeichnung: aktion.artikel.bezeichnung,
            groesse: aktion.artikel.groesse,
            einzelpreisCent: aktion.preisCent,
            menge: 1,
          },
        ],
      }
    }
    case 'erhoehen': {
      const p = position(bon, aktion.artikelId)
      if (p === undefined) return bon
      // Bleibt SICHTBAR bei 999 stehen: die Zahl steht im Feld, nichts scheitert still.
      return mitMenge(bon, aktion.artikelId, Math.min(p.menge + 1, MENGE_MAX))
    }
    case 'verringern': {
      const p = position(bon, aktion.artikelId)
      if (p === undefined) return bon
      return p.menge <= MENGE_MIN ? ohne(bon, aktion.artikelId) : mitMenge(bon, aktion.artikelId, p.menge - 1)
    }
    case 'mengeSetzen': {
      const { menge } = aktion
      if (!Number.isInteger(menge) || menge < MENGE_MIN || menge > MENGE_MAX) return bon
      if (position(bon, aktion.artikelId) === undefined) return bon
      return mitMenge(bon, aktion.artikelId, menge)
    }
    case 'entfernen':
      return position(bon, aktion.artikelId) === undefined ? bon : ohne(bon, aktion.artikelId)
    case 'verwerfen':
      return neuerBon(bon.preislisteId)
  }
}

/** Zeilensummen und Bonsumme sind Ganzzahlarithmetik in Cent; auf den Bildschirm nur ueber <Betrag>. */
export function summeCent(bon: Bon): number {
  return bon.positionen.reduce((summe, p) => summe + p.menge * p.einzelpreisCent, 0)
}

/**
 * Fehlerweg 2 und 4: die Einzelpreise aus der frischen Preiskarte und die
 * Listenkennung neu setzen; Positionen ohne Preis fallen heraus. Vergleicht
 * NUR ueber artikelId — ein umbenannter Artikel bleibt, wie er angetippt wurde.
 * Zwei Ergebnisse, deshalb kein Reducer-Fall: die Seite dispatcht `ersetzen`
 * und schreibt `entfernt` in die Warnung.
 */
export function neubepreisen(
  bon: Bon,
  preise: Map<string, number>,
  preislisteId: string,
): { bon: Bon; entfernt: Position[] } {
  const entfernt: Position[] = []
  const positionen: Position[] = []
  for (const p of bon.positionen) {
    const preis = preise.get(p.artikelId)
    if (preis === undefined) entfernt.push(p)
    else positionen.push({ ...p, einzelpreisCent: preis })
  }
  return { bon: { ...bon, preislisteId, positionen }, entfernt }
}

/**
 * Fehlerweg 3: Positionen entfernen, deren Artikel es nicht mehr GIBT. Die
 * Menge muss die UNGEFILTERTE Artikelliste sein (auch deaktivierte Artikel):
 * kassieren nimmt einen deaktivierten Artikel an (7.3), nur ein geloeschter
 * faellt heraus.
 */
export function abgleichen(bon: Bon, vorhandeneArtikelIds: Set<string>): { bon: Bon; entfernt: Position[] } {
  const entfernt = bon.positionen.filter((p) => !vorhandeneArtikelIds.has(p.artikelId))
  const positionen = bon.positionen.filter((p) => vorhandeneArtikelIds.has(p.artikelId))
  return { bon: { ...bon, positionen }, entfernt }
}
```

- [ ] **Schritt 5: `vitest.config.ts`.** In `thresholds` die Zeile `'src/kasse/bonReducer.ts':
  { statements: 100, branches: 95, functions: 100, lines: 100 },` (wie `money.ts`, es
  hängt Geld daran); der Kommentar darüber (`vitest.config.ts:48`) wird „Die **vier**
  Dateien, an denen Geld haengt, bekommen eigene Schwellen." — `bonReducer.ts` führt die
  Bonsumme; über `'src/lib/offlineQueue.ts'` der Kommentar `// Bis Etappe 7 gibt
  es die Datei nicht — eine Schwelle auf eine fehlende Datei ist still erfuellt, der
  Eintrag misst bis dahin nichts.` Dann **`npx vitest run --coverage`** — der VOLLE Lauf,
  nicht auf `src/kasse` eingeschränkt: `coverage.include` nennt auch `src/lib/**` und
  `src/data/**`, und ein eingeschränkter Lauf meldete `money.ts` und `csv.ts` mit 0 %
  gegen ihre Schwellen, also einen roten Lauf, der über diese Aufgabe nichts sagt. Im
  Bericht die Zeile aus `coverage/coverage-final.json`, die `bonReducer.ts` nennt
  (`grep -c bonReducer coverage/coverage-final.json` ≥ 1).
- [ ] **Schritt 6: Mutationen messen.** (a) In `verringern` `<=` durch `<` ersetzen → Fall
  5 rot; (b) in `hinzufuegen` das `Math.min` entfernen → Fall 6 rot; (c) in `neubepreisen`
  `preislisteId` nicht setzen → Fall 12 rot; (d) in `abgleichen` `has` negieren → Fall 13
  rot; (e) in `mengeSetzen` die obere Grenze streichen → Fall 7 rot. Je rote Zahl in den
  Bericht, danach zurückdrehen.
- [ ] **Schritt 7: Commits** `feat(kasse): domain types and sentences for the till` (typen,
  saetze), `feat(kasse): pure bon reducer with repricing and reconciliation` (Reducer +
  Test), `test(config): coverage threshold for the bon reducer` (vitest.config).
  `npx vitest run src/kasse` grün; typecheck/lint nach der Welle (R137).

**Abnahme:** 14 Fälle rot→grün mit roten Zeilen im Bericht; fünf Mutationen mit roter Zahl;
`bonReducer.ts` in `coverage-final.json`; keine Importe aus `pages/`, `data/`, `auth/`
unter `src/kasse/` (`grep -rn "from '../data\|from '../pages\|from '../auth" src/kasse`
leer).

---

## Aufgabe 2: Zwei pgTAP-Zusicherungen, auf die sich der Client verlässt

**Befund** (Entwurf „Zwei Zusicherungen, die in pgTAP nachgetragen werden"): Der Rumpf von
`kassieren` trägt zwei Eigenschaften, die die Kasse voraussetzt, ohne dass ein Test sie
zusichert: Die Wiederholung derselben Kennung mit **anderen** Positionen liefert den
ersten Bon mit `bereits_gebucht` (der Wiederholungsfall wird nicht erneut geprüft —
deshalb darf eine geänderte Fassung nie unter einer Kennung hinausgehen, unter der ein
Versuch ohne Antwort blieb), und ein Bon mit einem inzwischen **deaktivierten** Artikel
bucht (7.3 — deshalb entfernt `abgleichen` nur, was nicht mehr existiert).

**Ruling R140:** Beide Fälle kommen in `100_rpc_kassieren.sql` hinter den Block
„ABNAHMEKRITERIUM 3", also hinter die letzte Bestandszusicherung der Datei (`:319-321`),
**nicht** hinter „ABNAHMEKRITERIUM 1". Grund: Fall 2 bucht eine Cola und senkt deren
Bestand auf −2; die Zusicherung `:319-321` („der Bestand der bereits abgearbeiteten
Position ist ebenfalls unberuehrt", Cola −1) stünde danach und würde rot — ein Umsetzer
schriebe sie um und veränderte still eine Abnahmezusicherung der Etappe 3. Hinter `:321`
ist der Stand unverändert (`bon_eins` gebucht mit 2 × Pils und 1 × Cola, Bestand Pils −2,
Cola −1; die Kriterien 2 und 3 buchen nichts), und **keine** spätere Zusicherung liest
einen Bestand (`grep -n artikel_bestand` liefert genau `:166`, `:225`, `:319`). Die Zeilen
`:319-321` bleiben unverändert. Fall 1 nutzt
bewusst die Kennung von `bon_eins`; Fall 2 bekommt in der Tabelle `kennung` die Zeile
`('bon_deaktiv', '88888888-8888-4888-8888-000000000020')` (`…19` ist an `bon_alt`
vergeben, `…20` ist die nächste freie — `grep -c 000000000020` muss vorher 0 sein). Das Deaktivieren und das Zurücksetzen von Cola
laufen als **Eigentümer**, vor bzw. nach dem Rollenwechsel — `authenticated` hat kein
`update` auf `artikel`; beide RPC-Aufrufe stehen in DO-Blöcken mit Ausnahmezweig (README).
Der Totalverlust zwischen Existenzprüfung und Bepreisung (23502) ist in einer `db
query`-Sitzung nicht nachstellbar (Nebenläufigkeit); der Kommentar am zweiten Fall sagt
das (M4). Kostet, wenn falsch: zwei Zusicherungen an anderer Stelle der Datei.

**Files:**
- Modify: `supabase/tests/100_rpc_kassieren.sql:35-52` (`kennung`), `:321` (Einschub nach
  der Zusicherung „der Bestand der bereits abgearbeiteten Position ist ebenfalls
  unberuehrt", vor dem Block „Die Behauptungen des Clients sind Vetorechte")

**Interfaces:**
- Consumes: `public.kassieren` unverändert; die Testdaten `pils`, `cola`, `bon_eins` der
  Datei.

### Schritte

- [ ] **Schritt 1: Vorher zählen.** `export SUPABASE_ACCESS_TOKEN=$(cat
  ae_localdocs/superbase-token) && npm run test:db` — die Gesamtzahl der Zusicherungen
  (zuletzt 768) und die Zahl für `100_rpc_kassieren.sql` in den Bericht. Nie zwei Läufe
  gleichzeitig.
- [ ] **Schritt 2: RED.** Erst nur die Zusicherungen von Fall 1 einfügen, ohne den
  DO-Block, der den Aufruf macht. **Rot werden genau drei**, weil `befund` und `ergebnis`
  den Schlüssel `anders` nicht kennen: „die Wiederholung mit anderen Positionen wirft
  nicht" (NULL ≠ ok), „sie meldet bereits_gebucht" (NULL ≠ true) und „und liefert die
  Nummer des ERSTEN Bons" (NULL ≠ Zahl). Die beiden übrigen (Menge 2, Bestand −2) sind
  **auch ohne den Aufruf grün** — sie gelten seit `:214-227` und taugen nicht als RED.
  Die drei roten Zeilen in den Bericht.
- [ ] **Schritt 3: GREEN — der Einschub** (hinter der Zusicherung „der Bestand der
  bereits abgearbeiteten Position ist ebenfalls unberuehrt", `:321`, vor dem Block „Die
  Behauptungen des Clients sind Vetorechte"):

```sql
-- ---------------------------------------------------------------------------
-- Was der Kassenclient (Etappe 5) voraussetzt, ausdruecklich zugesichert
-- ---------------------------------------------------------------------------

-- 1. Die Wiederholung mit ANDEREN Positionen liefert den ersten Bon. Der
--    Wiederholungsfall wird nicht erneut geprueft (7.3) — deshalb darf der
--    Client eine geaenderte Fassung nie unter einer Kennung schicken, unter
--    der ein Versuch ohne Antwort blieb. Hier: 5 x Pils statt 2 x Pils + 1 x Cola.
do $anders$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('anders', public.kassieren(
      '88888888-8888-4888-8888-000000000010',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000001","menge":5}]'::jsonb,
      now() - interval '1 hour'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('anders', code);
end
$anders$;

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'anders'), 'ok',
  'die Wiederholung mit anderen Positionen wirft nicht');

insert into tap (zeile) select is(
  (select (wert ->> 'bereits_gebucht')::boolean from ergebnis where schluessel = 'anders'), true,
  'sie meldet bereits_gebucht — der Wiederholungsfall wird nicht erneut geprueft (7.3)');

insert into tap (zeile) select is(
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'anders'),
  (select (wert ->> 'nummer')::bigint from ergebnis where schluessel = 'eins'),
  'und liefert die Nummer des ERSTEN Bons');

insert into tap (zeile) select is(
  (select bp.menge from public.bon_position bp
    where bp.bon_id = '88888888-8888-4888-8888-000000000010'
      and bp.artikel_id = '22222222-2222-4222-8222-000000000001'), 2,
  'die Position traegt weiter die Menge des ersten Aufrufs, nicht die der Wiederholung');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000001'), -2,
  'und der Bestand ist NICHT ein zweites Mal gesunken');

-- 2. Ein inzwischen DEAKTIVIERTER Artikel bucht (7.3: der Verkauf hat
--    stattgefunden). Deshalb entfernt der Kassenclient beim Abgleich nur
--    Positionen, deren Artikel es nicht mehr GIBT, nicht solche, die nur nicht
--    mehr angeboten werden. Deaktivieren und Zuruecksetzen laufen als
--    Eigentuemer: authenticated hat kein update auf artikel.
--    Der Totalverlust zwischen Existenzpruefung und Bepreisung (23502, Entwurf
--    Etappe 5) ist in einer db-query-Sitzung nicht nachstellbar — er braucht
--    eine zweite Transaktion, die zwischen zwei Anweisungen der RPC committet.
update public.artikel set aktiv = false
 where id = '22222222-2222-4222-8222-000000000002';

do $deaktiv$
declare code text;
begin
  set local role authenticated;
  begin
    insert into ergebnis values ('deaktiv', public.kassieren(
      '88888888-8888-4888-8888-000000000020',
      '[{"artikel_id":"22222222-2222-4222-8222-000000000002","menge":1}]'::jsonb,
      now() - interval '1 hour'));
    code := 'ok';
  exception when others then
    code := sqlstate;
  end;
  reset role;
  insert into befund values ('deaktiv', code);
end
$deaktiv$;

update public.artikel set aktiv = true
 where id = '22222222-2222-4222-8222-000000000002';

insert into tap (zeile) select is(
  (select wert from befund where schluessel = 'deaktiv'), 'ok',
  'ein Bon mit einem inzwischen deaktivierten Artikel bucht durch (7.3)');

insert into tap (zeile) select is(
  (select count(*) from public.bon_position where bon_id = '88888888-8888-4888-8888-000000000020'),
  1::bigint,
  'mit genau einer Position');

insert into tap (zeile) select is(
  (select ab.menge from public.artikel_bestand ab
    where ab.artikel_id = '22222222-2222-4222-8222-000000000002'), -2,
  'und der Bestand des deaktivierten Artikels faellt um eins (vorher -1 aus dem Regelfall)');
```

  Dazu in `kennung` die Zeile `('bon_deaktiv', '88888888-8888-4888-8888-000000000020')`
  hinter `bon_leer`.
- [ ] **Schritt 4: Lauf.** `export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
  && npm run test:db` grün; neue Gesamtzahl (vorher + 8) in den Bericht.
- [ ] **Schritt 5: Mutation messen.** Im Einschub Fall 2 den `update … set aktiv = false`
  auskommentieren → die Zusicherung „bucht durch" bleibt grün (der Fall unterscheidet
  dann nicht mehr) — deshalb zusätzlich eine Zusicherung **vor** dem DO-Block:
  `insert into tap (zeile) select is((select aktiv from public.artikel where id =
  '22222222-2222-4222-8222-000000000002'), false, 'Cola ist zum Zeitpunkt des Aufrufs
  deaktiviert');` — die wird bei der Mutation rot. Rote Zeile in den Bericht, dann
  zurückdrehen. (Damit sind es +9 Zusicherungen.)
- [ ] **Schritt 6: Commit** `test(db): assert repeat-with-other-positions and deactivated
  article in kassieren`.

**Abnahme:** RED-Zeilen aus Schritt 2, grüner Lauf mit Gesamtzahl, Mutation aus Schritt 5
mit roter Zeile; kein `db:push`, keine Datei unter `supabase/migrations/` angefasst
(`git status --short supabase/migrations` leer).

---

## Aufgabe 3: Datenschicht und die drei lib-Ergänzungen

**Befund** (Entwurf „Datenschicht im Client", „Was der Client liest"): Die Kasse liest
Artikel mit beiden Einbettungen in **einer** Anfrage, die Verkaufspreise über die
bestehende Übergangslösung `ladeVerkaufspreise` (R22) und die Standardliste als Zeile; sie
bucht über `kassiereBon` mit einem eingefrorenen Auftrag und einem Pflicht-`AbortSignal`.
Die Zeile, an der die Zeitgrenze hängt: Der Abbruch von `AbortSignal.timeout` heißt
`TimeoutError`, `NETZ_WORTLAUT` kennt nur `AbortError` — ohne durchgereichten Status würde
der Abbruch `dauerhaft`, der Bon bliebe bearbeitbar, und eine geänderte Fassung ginge
unter derselben Kennung hinaus. Dazu drei kleine Ergänzungen in `src/lib/`.

**Ruling R141:** `ladeStandardpreisliste` liest `id,bezeichnung` mit `.eq('ist_standard',
true)` und nimmt die erste Zeile; keine → `AppError` der Klasse `dauerhaft` mit dem Satz aus
dem Entwurf. Kein `.single()`/`.maybeSingle()`: Die beiden werfen bei mehr als einer Zeile
PGRST116 — die Datenbank garantiert genau eine Standardliste, aber ein Rechtefehler auf
der Einbettung liefert eine **leere** Antwort, und die soll ein deutscher Satz sein, kein
englischer Code. `ladeKasse` bündelt die drei Leser per `Promise.all`; der erste Fehler
gewinnt und geht als `AppError` unverändert durch (R25). Kostet, wenn falsch: ein Satz.

**Ruling R142:** `kassiereBon` übersetzt genau zwei Postgres-Codes (`23503`, `23502`) in
den Satz `ARTIKEL_GELOESCHT_SATZ` bei erhaltener Klasse und erhaltenem Code
(`fehlerMitSatz` wie in `bestand.ts`); alles andere, auch jeder SK-Code, geht unverändert
durch. Der Fehler geht **mit Status** an `zuAppError`. Der Test dafür fälscht die Meldung
als `'Zeitgrenze'` — ein Wortlaut, den `NETZ_WORTLAUT` nicht kennt — mit Status 0: So wird
er nur über den durchgereichten Status grün, und die Aufnahme von `TimeoutError` in den
Wortlaut (Gurt, nicht Träger) kann ihn nicht tragen. Ein zweiter Test nimmt den echten
Wortlaut `'TimeoutError: The operation was aborted due to timeout'`. Kostet, wenn
falsch: ein Testfall, der die falsche Schicht prüft.

**Files:**
- Create: `src/data/kasse.ts`, `src/data/kasse.test.ts`, `src/data/preisliste.ts`,
  `src/data/preisliste.test.ts`
- Modify: `src/lib/datetime.ts:1-18` (Kopfkommentar), Ende (`geraetezeitJetzt`);
  `src/lib/datetime.test.ts`; `src/lib/errors.ts:47` (`NETZ_WORTLAUT`);
  `src/lib/errors.test.ts`; `src/lib/ganzzahl.ts` (Ende, `ganzzahlBereichSatz`);
  `src/lib/ganzzahl.test.ts`; `CLAUDE.md:52-58` (ein Satz)

**Interfaces:**
- Produces: `ladeKassenartikel(client): Promise<Kassenartikel[]>`; `ladeKasse(client):
  Promise<Kassendaten>`; `kassiereBon(client, auftrag: Auftrag, signal: AbortSignal):
  Promise<Kassenantwort>`; `ARTIKEL_GELOESCHT_SATZ`; `ladeStandardpreisliste(client):
  Promise<Standardpreisliste>`; `STANDARDLISTE_FEHLT_SATZ`; `geraetezeitJetzt(jetzt?: Date):
  string`; `ganzzahlBereichSatz(von: number, bis: number): string`.
- Consumes: Typen aus `src/kasse/typen.ts` (nur `import type`), `ladeVerkaufspreise` aus
  `./artikel`, `AppError`/`zuAppError` aus `../lib/errors`, `Database` aus
  `../lib/database.types` (`kassieren.Args`: `p_bon_id`, `p_positionen: Json`,
  `p_kassiert_am`, `p_preisliste_id?`, `p_erwartete_summe_cent?`).

### Schritte

- [ ] **Schritt 1: RED in `src/lib/*.test.ts`** (drei Fälle, rot, weil die Funktionen
  fehlen bzw. der Wortlaut nicht bekannt ist):

```ts
// datetime.test.ts
it('geraetezeitJetzt liefert den vollen ISO-Zeitstempel der uebergebenen Zeit', () => {
  expect(geraetezeitJetzt(new Date('2026-09-06T08:13:27.412Z'))).toBe('2026-09-06T08:13:27.412Z')
})
it('geraetezeitJetzt ohne Argument liegt hoechstens eine Sekunde neben jetzt', () => {
  const vorher = Date.now()
  const wert = geraetezeitJetzt()
  expect(Math.abs(new Date(wert).getTime() - vorher)).toBeLessThan(1000)
  expect(wert).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
})
// errors.test.ts, neben dem AbortError-Fall (:21-25)
it('stuft den TimeoutError von AbortSignal.timeout auch OHNE Status als netz ein (Gurt)', () => {
  expect(klassifiziere({ message: 'TimeoutError: The operation was aborted due to timeout', code: '' })).toBe('netz')
})
// ganzzahl.test.ts
it('ganzzahlBereichSatz nennt beide Grenzen', () => {
  expect(ganzzahlBereichSatz(1, 999)).toBe('Bitte eine ganze Zahl von 1 bis 999 eingeben.')
})
```

- [ ] **Schritt 2: GREEN in `src/lib/`.** `errors.ts:47`: `const NETZ_WORTLAUT = /Failed to
  fetch|Load failed|NetworkError|AbortError|TimeoutError|FetchError/i` mit dem Kommentar
  `// TimeoutError: der Abbruch von AbortSignal.timeout (Etappe 5, kassiereBon). Der
  Traeger bleibt der Status 0; der Wortlaut ist der Gurt fuer Aufrufer ohne Status.`
  `ganzzahl.ts` am Ende:

```ts
/**
 * Der Satz zu einer lesbaren Zahl AUSSERHALB eines Bereichs — die Menge im
 * Bon (1 bis 999, Buchungsvertrag 7.3). Wie ganzzahlAbSatz nennt er die Grenze
 * statt eines Beispiels; beide Grenzen, weil hier beide gelten.
 */
export function ganzzahlBereichSatz(von: number, bis: number): string {
  return `Bitte eine ganze Zahl von ${String(von)} bis ${String(bis)} eingeben.`
}
```

  `datetime.ts`: Kopfkommentar Zeile 2 wird `* Datum und Uhrzeit — fuer die Anzeige, und
  genau EINE Erzeugung: geraetezeitJetzt.`; am Ende:

```ts
/**
 * Die Geraetezeit als voller ISO-Zeitstempel, z. B. '2026-09-06T08:13:27.412Z'.
 *
 * DIE EINZIGE STELLE DER ANWENDUNG, AN DER toISOString() STEHT — die Abnahme
 * von Etappe 5 grept das. Das Verbot in CLAUDE.md gilt dem DATUMSSCHNITT
 * (`.slice(0, 10)`, liefert im Sommer zwischen 0:00 und 2:00 den Vortag) und
 * der Zeitraumarithmetik im Browser. Hier wird nichts geschnitten und nichts
 * gerechnet: bon.kassiert_am ist laut Schema die Geraetezeit, empfangen_am die
 * Serverzeit, und aus der Differenz leben F-19 und F-69. Jahr und
 * Abschlusszeitraum rechnet Postgres daraus (at time zone 'Europe/Berlin').
 *
 * Der Zeitpunkt ist uebergebbar, wie bei heuteBerlin, damit der Test nicht an
 * der Uhr des Rechners haengt.
 */
export function geraetezeitJetzt(jetzt: Date = new Date()): string {
  return jetzt.toISOString()
}
```

- [ ] **Schritt 3: RED in `src/data/preisliste.test.ts`** — `fakeClient` nach dem Muster
  von `bestand.test.ts:40-96` (from/select/eq/order/then; `rpc` wird hier nicht
  gebraucht). Zwei Fälle: `{ data: [{ id: 'pl-1', bezeichnung: 'Standardpreise' }],
  error: null, status: 200 }` → `{ id: 'pl-1', bezeichnung: 'Standardpreise' }`,
  `protokoll.tabelle === 'preisliste'`, `selectSpalten === 'id,bezeichnung'`,
  `eqAufrufe` enthält `['ist_standard', true]`; `{ data: [], error: null, status: 200 }`
  → wirft `AppError` mit `message === 'Es ist keine Standardpreisliste hinterlegt. Bitte
  an die Kassenleitung wenden.'` und `klasse === 'dauerhaft'`. Dritter Fall: PostgREST-
  Fehler `{ data: null, error: { message: 'permission denied', code: '42501' }, status:
  403 }` → `AppError` mit `code '42501'`, Klasse `dauerhaft`.
- [ ] **Schritt 4: GREEN — `src/data/preisliste.ts`.**

```ts
import type { Kassenclient } from '../lib/supabase'
import { AppError, zuAppError } from '../lib/errors'
import type { Standardpreisliste } from '../kasse/typen'

/**
 * Der Zugriff auf public.preisliste fuer die Kasse: die EINE Zeile mit
 * ist_standard. Der Client nimmt die Zeile, nicht die feste Kennung
 * 44444444-…-0001 aus der Aussaat — Kennung und Name kommen aus derselben
 * Zeile, und der Name ist die Anzeige (F-15).
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenenform kommt per `import type` aus src/kasse/typen.ts (CLAUDE.md,
 * Schichtung) — ein seitlicher Import, den der Uebersetzer restlos entfernt.
 *
 * Ruling R141: kein .single()/.maybeSingle(). Beide werfen bei einer leeren
 * oder mehrdeutigen Antwort PGRST116 mit englischem Text; hier ist eine leere
 * Antwort ein deutscher Satz. Die Spalten id, bezeichnung und ist_standard
 * stehen im spaltenweisen grant auf preisliste
 * (20260903020000_preislisten.sql:357-359), die Policy preisliste_lesen laesst
 * jede Rolle mit aktivem Profil durch.
 */

export const STANDARDLISTE_FEHLT_SATZ =
  'Es ist keine Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden.'

interface PreislisteZeile {
  id: string
  bezeichnung: string
}

export async function ladeStandardpreisliste(client: Kassenclient): Promise<Standardpreisliste> {
  const { data, error, status } = await client
    .from('preisliste')
    .select('id,bezeichnung')
    .eq('ist_standard', true)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const zeile = ((data ?? []) as unknown as PreislisteZeile[])[0]
  // Die Datenbank garantiert die Zeile per Aussaat und Bedingung — aber eine
  // leere Antwort darf nie zu einer leeren Kasse ohne Satz fuehren.
  if (zeile === undefined) throw new AppError(STANDARDLISTE_FEHLT_SATZ, { klasse: 'dauerhaft' })

  return { id: zeile.id, bezeichnung: zeile.bezeichnung }
}
```

- [ ] **Schritt 5: RED in `src/data/kasse.test.ts`.** `vi.mock('./artikel')` und
  `vi.mock('./preisliste')` für `ladeKasse`; für `ladeKassenartikel` und `kassiereBon`
  ein `fakeClient` wie in `bestand.test.ts`, erweitert um `abortSignal(signal)` am
  `rpc`-Ergebnis (aufzeichnen wie `nutzerProfil.test.ts:42-56`). Die Zeile:

```ts
const ZEILE = {
  id: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', kategorie_id: 'k-bier', mindestbestand: 10, aktiv: true,
  kategorie: { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: true },
  artikel_bestand: { menge: 12 },
}
const SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,mindestbestand,aktiv,kategorie(id,bezeichnung,sortierung,aktiv),artikel_bestand(menge)'
const AUFTRAG: Auftrag = {
  bonId: 'b0000000-0000-4000-8000-000000000001',
  positionen: [{ artikelId: 'a-pils', menge: 3 }, { artikelId: 'a-cola', menge: 1 }],
  kassiertAm: '2026-09-06T08:13:27.412Z',
  preislisteId: 'pl-standard',
  erwarteteSummeCent: 850,
}
const ANTWORT = {
  bon_id: AUFTRAG.bonId, nummer: 17, jahr: 2026, summe_cent: 850,
  preisliste_id: 'pl-standard', nachtraeglich: false, bereits_gebucht: false,
}
```

  Fälle `ladeKassenartikel`: (1) Domänenform mit `angeboten: true`, Spaltenliste genau
  `SPALTEN`, Tabelle `artikel`, `order('bezeichnung')`, **kein** `eq`-Aufruf (die
  Datenschicht filtert nicht, R2-Muster); (2) `aktiv: false` → `angeboten: false`, die
  Zeile bleibt in der Liste; (3) `kategorie.aktiv: false` bei `aktiv: true` → `angeboten:
  false`; (4) Grenzen: `menge 10, mindestbestand 10` → `unterMindestbestand false`; `menge
  9` → true; `menge -1` → `negativ true`; fehlende Einbettung `artikel_bestand: null` →
  `menge 0`; `kategorie: null` → `kategorieName ''`, `kategorieSortierung 0`, `angeboten
  false`; (5) PostgREST-Fehler → `AppError` mit Status.
  Fälle `ladeKasse`: `vi.mocked(ladeVerkaufspreise)` und `vi.mocked(ladeStandardpreisliste)`
  liefern Werte, `ladeKassenartikel` läuft über den fakeClient → Ergebnis trägt alle drei;
  **beide Mocks** wurden genau einmal mit dem Client gerufen — für den dritten Leser gibt
  es keinen Spion, er wohnt im selben Modul wie `ladeKasse`; ihn misst das Protokoll des
  fakeClient (genau eine Abfrage auf `artikel` mit der Spaltenliste `SPALTEN`). Lehnt
  `ladeStandardpreisliste` mit einem `AppError` ab, kommt **derselbe** `AppError` heraus
  (`toBe`).
  Fälle `kassiereBon`: (6) Argumentabbildung — `protokoll.rpcName === 'kassieren'`,
  `rpcArgs` ist `{ p_bon_id, p_positionen: [{ artikel_id: 'a-pils', menge: 3 }, { artikel_id:
  'a-cola', menge: 1 }], p_kassiert_am: '2026-09-06T08:13:27.412Z', p_preisliste_id:
  'pl-standard', p_erwartete_summe_cent: 850 }` (`toEqual`), `typeof rpcArgs.p_positionen[0].menge
  === 'number'`, `protokoll.signal` ist das übergebene Signal (`toBe`); (7) Antwortabbildung
  → `{ bonId, nummer: 17, jahr: 2026, summeCent: 850, preislisteId, nachtraeglich: false,
  bereitsGebucht: false }`; mit `bereits_gebucht: true` → `bereitsGebucht: true`; (8)
  **Status trägt:** Antwort `{ data: null, error: { message: 'Zeitgrenze', code: '' },
  status: 0 }` → `AppError.klasse === 'netz'`; (9) echter Wortlaut `'TimeoutError: The
  operation was aborted due to timeout'` mit Status 0 → `netz`; (10) `error.code
  '23503'` (Status 409) → `message === 'Ein Artikel des Bons wurde inzwischen gelöscht.
  Die Kasse lädt neu.'`, `code === '23503'`, `klasse === 'dauerhaft'`; (11) dasselbe für
  `'23502'`; (12) `{ message: 'Die Preise haben sich seit dem Antippen geändert …', code:
  'SK012' }` mit Status 400 → `message` unverändert, `code 'SK012'`, `dauerhaft`.
- [ ] **Schritt 6: GREEN — `src/data/kasse.ts`.**

```ts
import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { AppError, zuAppError } from '../lib/errors'
import { ladeVerkaufspreise } from './artikel'
import { ladeStandardpreisliste } from './preisliste'
import type { Auftrag, Kassenantwort, Kassenartikel, Kassendaten } from '../kasse/typen'

/**
 * Die Datenschicht der Kasse: Artikel mit beiden Einbettungen in EINER
 * Anfrage, die drei Leser gebuendelt, und der Buchungsaufruf.
 *
 * Der Client wird UEBERGEBEN und nicht importiert (siehe src/data/artikel.ts).
 * Die Domaenentypen kommen per `import type` aus src/kasse/typen.ts — der
 * einzige erlaubte Import von data/ nach kasse/ (CLAUDE.md, Schichtung).
 *
 * DIESELBE FALLE WIE IN artikel.ts: einkaufspreis_cent traegt kein Leserecht;
 * die Spaltenliste zaehlt einzeln auf. Die Einbettungen brauchen eigene
 * Rechte: kategorie(id,bezeichnung,sortierung,aktiv) steht im spaltenweisen
 * grant (20260903010000_stammdaten.sql:192), artikel_bestand(menge) ebenso
 * (20260903070000_bestand.sql:268-269); alle Policies lassen jede Rolle mit
 * aktivem Profil durch — nachgesehen, nicht angenommen.
 *
 * JEDER LESBARE ARTIKEL KOMMT MIT, auch der deaktivierte und der aus einer
 * deaktivierten Kategorie: Der Bon-Abgleich nach „Artikel verschwunden" darf
 * nur entfernen, was nicht mehr EXISTIERT (kassieren nimmt deaktivierte
 * Artikel an, 7.3). Was am Tresen im Angebot ist, sagt `angeboten`.
 */

/** Ein Artikel, wie ladeKassenartikel ihn mit beiden Einbettungen liest. */
interface KassenartikelZeile {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorie_id: string
  mindestbestand: number
  aktiv: boolean
  kategorie: { id: string; bezeichnung: string; sortierung: number; aktiv: boolean } | null
  artikel_bestand: { menge: number } | null
}

const KASSENARTIKEL_SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,mindestbestand,aktiv,kategorie(id,bezeichnung,sortierung,aktiv),artikel_bestand(menge)'

function zuKassenartikel(zeile: KassenartikelZeile): Kassenartikel {
  // Fehlende Bestandszeile heisst 0, nicht unbekannt — wie in bestand.ts.
  const menge = zeile.artikel_bestand?.menge ?? 0
  return {
    id: zeile.id,
    bezeichnung: zeile.bezeichnung,
    groesse: zeile.groesse,
    kategorieId: zeile.kategorie_id,
    kategorieName: zeile.kategorie?.bezeichnung ?? '',
    kategorieSortierung: zeile.kategorie?.sortierung ?? 0,
    menge,
    unterMindestbestand: menge < zeile.mindestbestand,
    negativ: menge < 0,
    // Eine fehlende Kategorie-Einbettung ist kein Angebot: fail-closed.
    angeboten: zeile.aktiv && (zeile.kategorie?.aktiv ?? false),
  }
}

export async function ladeKassenartikel(client: Kassenclient): Promise<Kassenartikel[]> {
  const { data, error, status } = await client
    .from('artikel')
    .select(KASSENARTIKEL_SPALTEN)
    .order('bezeichnung')

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  return (data ?? []).map((zeile) => zuKassenartikel(zeile as unknown as KassenartikelZeile))
}

/**
 * Die drei Leser der Kasse in einem Zug. Ein Fehler in einem ist ein Fehler
 * der Kasse — eine Kasse ohne Preise ist keine (Ruling R141).
 */
export async function ladeKasse(client: Kassenclient): Promise<Kassendaten> {
  const [artikel, preise, preisliste] = await Promise.all([
    ladeKassenartikel(client),
    ladeVerkaufspreise(client),
    ladeStandardpreisliste(client),
  ])
  return { artikel, preise, preisliste }
}

type KassierenArgs = Database['public']['Functions']['kassieren']['Args']

/**
 * Die Antwort von public.kassieren, HIER von Hand gefuehrt (der erzeugte Typ
 * sagt nur Json, wie bei bestand_korrigieren). Alle drei Rueckgabepfade der
 * RPC bauen dieselben sieben Schluessel (20260903100000_rpc_kassieren.sql).
 */
interface KassierenAntwort {
  bon_id: string
  nummer: number
  jahr: number
  summe_cent: number
  preisliste_id: string
  nachtraeglich: boolean
  bereits_gebucht: boolean
}

export const ARTIKEL_GELOESCHT_SATZ = 'Ein Artikel des Bons wurde inzwischen gelöscht. Die Kasse lädt neu.'

function fehlerMitSatz(basis: AppError, satz: string): AppError {
  return new AppError(satz, {
    klasse: basis.klasse,
    code: basis.code,
    status: basis.status,
    ursache: basis.ursache,
  })
}

/**
 * Einen eingefrorenen Auftrag buchen (7.3).
 *
 * DIESE FUNKTION ZIEHT WEDER ZEIT NOCH KENNUNG: beides steht im Auftrag, den
 * die Seite beim ersten „Buchen" einfriert und bei jeder Wiederholung
 * unveraendert wieder gibt (N-04; der Wiederholungsfall wird nicht erneut
 * geprueft, deshalb nie eine geaenderte Fassung unter alter Kennung). Das
 * SIGNAL gehoert nicht zum Auftrag — jeder Versuch zieht ein frisches
 * AbortSignal.timeout; ein abgelaufenes wiederverwendet hiesse, jede
 * Wiederholung sofort abzubrechen.
 *
 * DER STATUS GEHT MIT (Ruling R142). Der Abbruch von AbortSignal.timeout
 * kommt von postgrest-js als regulaere Antwort mit status 0 und der Meldung
 * "TimeoutError: …" an; NETZ_WORTLAUT kannte bis Etappe 5 nur AbortError.
 * Ohne Status wuerde der Abbruch als `dauerhaft` eingestuft, der Bon bliebe
 * bearbeitbar — und eine geaenderte Fassung ginge unter derselben Kennung
 * hinaus, unter der der Server vielleicht schon gebucht hat. Der Status ist
 * der Traeger, der Wortlaut in errors.ts nur der Gurt.
 *
 * ZWEI POSTGRES-CODES WERDEN UEBERSETZT: 23503 (der Artikel wurde zwischen
 * Antippen und Positions-Insert geloescht, Ruling R60) und 23502 (der
 * Ein-Positionen-Bon verliert seinen Artikel zwischen Existenzpruefung und
 * Bepreisung — Summe NULL, bon.summe_cent not null). Beide sind derselbe
 * Fall fuer die Kasse: Satz, Nachladen, Abgleich. SK-Codes gehen unveraendert
 * durch (EIGENE_FEHLERKLASSE in errors.ts).
 */
export async function kassiereBon(
  client: Kassenclient,
  auftrag: Auftrag,
  signal: AbortSignal,
): Promise<Kassenantwort> {
  // satisfies statt Cast: beide Behauptungen sind im Typ optional und hier
  // immer gesetzt; die Schluesselmenge bleibt gegen den erzeugten Typ geprueft.
  const args = {
    p_bon_id: auftrag.bonId,
    // Schluessel snake_case, menge als JSON-ZAHL — die RPC liest `e ->> 'menge'`
    // und prueft 1..999 (SK014).
    p_positionen: auftrag.positionen.map((p) => ({ artikel_id: p.artikelId, menge: p.menge })),
    p_kassiert_am: auftrag.kassiertAm,
    p_preisliste_id: auftrag.preislisteId,
    p_erwartete_summe_cent: auftrag.erwarteteSummeCent,
  } satisfies KassierenArgs

  const { data, error, status } = await client.rpc('kassieren', args).abortSignal(signal)

  if (error !== null && error !== undefined) {
    const basis = zuAppError(error, status)
    if (error.code === '23503' || error.code === '23502') {
      throw fehlerMitSatz(basis, ARTIKEL_GELOESCHT_SATZ)
    }
    throw basis
  }

  const antwort = data as unknown as KassierenAntwort
  return {
    bonId: antwort.bon_id,
    nummer: antwort.nummer,
    jahr: antwort.jahr,
    summeCent: antwort.summe_cent,
    preislisteId: antwort.preisliste_id,
    nachtraeglich: antwort.nachtraeglich,
    bereitsGebucht: antwort.bereits_gebucht,
  }
}
```

  Scheitert `satisfies KassierenArgs` am `Json`-Typ von `p_positionen` (die erzeugte
  `Json`-Definition verlangt einen Indexsignatur-kompatiblen Objekttyp; ein gemapptes
  Objektliteral ist das), dann `satisfies Record<keyof KassierenArgs, unknown>` plus
  `args as unknown as KassierenArgs` — das Muster aus `artikel.ts:454-475` — und im
  Bericht sagen, warum.
- [ ] **Schritt 7: CLAUDE.md**, zwei Sätze. Erstens Abschnitt „Schichtung", nach dem Satz
  zu `src/App.tsx`:
  „`src/data/*` bezieht die Domänentypen der Kasse aus `src/kasse/typen.ts` nur per
  `import type` — ein seitlicher Import, den der Übersetzer restlos entfernt.
  `src/kasse/` importiert `components/` und `lib/`, nie `pages/`, `data/` oder `auth/`."
  Zweitens Abschnitt „Geld und Zeit", hinter dem Verbot von `toISOString().slice(0, 10)`:
  „Ein voller Zeitstempel der Gerätezeit entsteht ausschließlich in `geraetezeitJetzt()`
  (`src/lib/datetime.ts`); `toISOString()` steht sonst nirgends." Ohne den zweiten Satz
  setzt die Abnahme (Aufgabe 13) eine Regel durch, die in der Arbeitsanweisung nicht
  steht — und Etappe 7 fände keinen Grund, sie zu halten.
- [ ] **Schritt 8: Mutationen messen.** (a) In `kassiereBon` `zuAppError(error)` ohne
  Status → Fall 8 rot (Fall 9 bleibt wegen des Gurts grün — das ist der Beweis, dass 8
  den Träger prüft); (b) `angeboten: zeile.aktiv` ohne Kategorie → Fall 3 rot; (c)
  `Promise.all` durch drei nacheinander mit `catch` auf `null` → der `AppError`-Fall rot;
  (d) `'23502'` aus der Übersetzung streichen → Fall 11 rot; (e) in
  `ladeStandardpreisliste` `throw` bei leerer Antwort entfernen → der Leer-Fall rot.
- [ ] **Schritt 9: Commits** `feat(lib): device time stamp, range sentence and timeout
  wording`, `feat(data): standard price list and till data layer with kassiereBon`,
  `docs(claude): import-type rule between data and kasse`.

**Abnahme:** RED-Zeilen je Schritt; fünf Mutationen mit roter Zahl; `grep -rn "toISOString"
src --include=*.ts --include=*.tsx | grep -v "datetime.ts\|\.test\."` leer; `npx vitest
run src/data src/lib` grün; typecheck/lint nach der Welle.

---

## Aufgabe 4: Das Geldfeld zieht aus, `Knopf` nimmt ein `ref`, der Token, und R133

**Befund** (Entwurf „Neue Bausteine", „Was die Kasse aus den Nachlesen übernimmt"): Das
Geldfeld lebt lokal in `Artikel.tsx:170-276` und bekommt mit dem Bezahlen-Dialog einen
zweiten Aufrufer; `Knopf` typt seine Props als `ButtonHTMLAttributes`, und das kennt kein
`ref` — `<Knopf ref={kassierenRef}>` übersetzt nicht; die Kachelmaße brauchen ein Token
neben `--spacing-touch`; und aus der Nachlese 2 ist R133 geparkt: Die zweite
Grenzprüfung in `speichern()` der Artikelmaske ist für Gebindegröße und Mindestbestand
ungemessen (`Artikel.dom.test.tsx:646-700` misst sie nur für den Zielbestand).

**Ruling R143:** `Geldfeld` bekommt ein optionales `disabled` wie `Ganzzahlfeld`; sonst
Props und Verhalten wie heute (Zurückschreiben per `centAlsDezimal` beim Verlassen, Satz
als `role="alert"`, `aria-invalid`/`aria-describedby`). Exportiert werden `Geldfeld`,
`leseGeldfeld`, `Geldwert` und `GELD_SATZ`; `Artikel.tsx` importiert alle vier und verliert
die lokalen Fassungen samt Kommentar. Von den Geldfeld-Fällen in `Artikel.dom.test.tsx`
ziehen zwei in den Bausteintest um („schreibt den geparsten Wert beim Verlassen des
Feldes zurueck", „meldet den Fehlersatz und verknuepft ihn mit seinem Feld"); die
Speicherfälle (350 an die RPC, unlesbar blockiert, je ein Satz je Feld, leer heißt null)
bleiben in der Maske, weil sie den Speicherweg der Seite prüfen. R133 bekommt zwei Fälle
nach dem Muster des Zielbestand-Falls. Kostet, wenn falsch: zwei Tests an der falschen
Stelle.

**Ruling R153:** Der Leser wohnt neben der Komponente, nicht in ihr. `leseGeldfeld`, der
Typ `Geldwert` und `GELD_SATZ` kommen nach `src/components/geldfeld.ts`; `Geldfeld.tsx`
exportiert **nur** die Komponente. Ebenso zieht Aufgabe 7 `leseMenge` und `pruefe` nach
`src/kasse/menge.ts`. Grund, gemessen und nicht vermutet: `.oxlintrc.json` schaltet
`react/only-export-components` mit `allowConstantExport` ein — eine Konstante neben der
Komponente ist erlaubt, eine **Funktion** nicht, und eine Probe im Projekt liefert dafür
genau eine Warnung. Der `src`-Baum meldet heute nichts, und R144 zerlegt die
Navigationssperre aus demselben Grund. Nebengewinn: Der Mengenleser wird ein reiner
Logiktest statt eines DOM-Tests. Kostet, wenn falsch: zwei Dateien mehr.

**Files:**
- Create: `src/components/geldfeld.ts`, `src/components/Geldfeld.tsx`,
  `src/components/Geldfeld.dom.test.tsx`, `src/components/Knopf.dom.test.tsx`
- Modify: `src/components/Knopf.tsx:1,14`; `src/index.css:46` (Token darunter);
  `src/pages/verwaltung/Artikel.tsx:24` (Importe), `:49-50` (`GELD_SATZ` entfällt),
  `:170-276` (Kopfkommentar, Typ `Geldwert`, `leseGeldfeld` und der Baustein `Geldfeld`
  entfallen — bis zur schließenden Klammer vor `export function Artikel`), `:1293-1331`
  (Aufrufe unverändert);
  `src/pages/verwaltung/Artikel.dom.test.tsx:90` (`GELD_SATZ` bleibt als Literal),
  `:314-331` und `:348-369` (ziehen um), R133-Fälle hinter `:700`

**Interfaces:**
- Produces (`geldfeld.ts`): `leseGeldfeld(text: string): Geldwert`, `type Geldwert = {
  ok: true; cent: number | null } | { ok: false }`, `GELD_SATZ = 'Bitte einen Betrag wie
  3,50 eingeben.'`; (`Geldfeld.tsx`): `Geldfeld({ beschriftung, wert, fehler, onWert,
  onFehler, disabled?, children? })` — und sonst nichts (R153);
  `Knopf` mit `ComponentProps<'button'> & { betonung?: 'haupt' | 'zweit' }` (also mit
  `ref`); Token `--spacing-touch-kasse: 3.25rem` → Utilities `min-h-touch-kasse`,
  `min-w-touch-kasse`.
- Consumes: `centAlsDezimal`, `parseEuroZuCent` aus `src/lib/money.ts`.

### Schritte

- [ ] **Schritt 1: RED in `src/components/Geldfeld.dom.test.tsx`** — eine `Huelle` mit
  `useState` für `wert` und `fehler` wie im Ganzzahlfeld-Test; rot, weil die Datei fehlt.

```tsx
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Geldfeld } from './Geldfeld'

const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'

function Huelle({ disabled }: { disabled?: boolean }) {
  const [wert, setWert] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  return (
    <Geldfeld beschriftung="Gegeben" wert={wert} fehler={fehler} onWert={setWert} onFehler={setFehler} disabled={disabled} />
  )
}

describe('Geldfeld', () => {
  it('schreibt den geparsten Wert beim Verlassen zurueck — 3,456 wird 3456,00', () => {
    render(<Huelle />)
    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '3,456' } })
    fireEvent.blur(feld)
    expect(feld.value).toBe('3456,00')
  })

  it('meldet den Fehlersatz und verknuepft ihn mit seinem Feld', () => {
    render(<Huelle />)
    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: 'drei fuffzig' } })
    fireEvent.blur(feld)
    const meldung = screen.getByRole('alert')
    expect(meldung.textContent).toBe(GELD_SATZ)
    expect(feld.value).toBe('drei fuffzig')
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(feld.getAttribute('aria-describedby')).toBe(meldung.getAttribute('id'))
    fireEvent.change(feld, { target: { value: '3,50' } })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(feld.getAttribute('aria-invalid')).toBe('false')
  })

  it('ist mit disabled gesperrt und ohne disabled frei', () => {
    render(<Huelle disabled />)
    expect((screen.getByLabelText('Gegeben') as HTMLInputElement).disabled).toBe(true)
  })

  it('traegt inputMode decimal und kein type number', () => {
    render(<Huelle />)
    const feld = screen.getByLabelText('Gegeben')
    expect(feld.getAttribute('inputmode')).toBe('decimal')
    expect(feld.getAttribute('type')).not.toBe('number')
  })
})
```

- [ ] **Schritt 2: GREEN — `src/components/geldfeld.ts` und `Geldfeld.tsx`.** Den Block
  `Artikel.tsx:170-276` (Kopfkommentar, Typ `Geldwert`, `leseGeldfeld` und den Baustein)
  samt `GELD_SATZ` (`:49-50`) **wörtlich** übernehmen und nach R153 auf zwei Dateien
  verteilen: `GELD_SATZ`, `Geldwert` und `leseGeldfeld` samt ihrem Kommentar nach
  `geldfeld.ts`, der Baustein mit seinem Kopfkommentar nach `Geldfeld.tsx`, das
  `geldfeld.ts` importiert. Weitere Änderungen: `export` an allen vieren; `import type {
  ReactNode } from 'react'`, `import { useId } from 'react'`, `import { centAlsDezimal,
  parseEuroZuCent } from '../lib/money'`; ein Prop `disabled?: boolean`, am `<input>`
  `disabled={disabled}`; im Kopfkommentar der Satz „Seit Etappe 5 hat das Feld zwei
  Aufrufer — Artikelmaske und Bezahlen-Dialog — und lebt deshalb hier; `disabled` sperrt
  es, waehrend ein Buchungsversuch laeuft (Ruling R48/R86: Eingabefelder werden
  gesperrt, Knoepfe nicht)." Der Kommentar `// Kein type="number": …` bleibt.
- [ ] **Schritt 3: `Artikel.tsx`.** Importe: `import { GELD_SATZ, Geldfeld, leseGeldfeld }
  from '../../components/geldfeld'` und `import { Geldfeld } from '../../components/Geldfeld'`; `parseEuroZuCent` aus dem money-Import streichen
  (`centAlsDezimal` bleibt, `:624-627` nutzt es); **`useId` wird ungenutzt und fällt aus
  dem Import** (`:1`; sein einziger Aufruf war `:227` im Geldfeld), **`ReactNode` bleibt**
  (`:752` in `loeschKasten` nutzt es) — nachsehen statt raten; `:49-50` und `:170-276`
  entfallen. Die Aufrufe
  `:1293-1331` bleiben unverändert. `Artikel.dom.test.tsx`: die zwei Fälle aus R143
  entfernen (sie stehen jetzt im Bausteintest), `GELD_SATZ` (`:90`) bleibt als Literal.
- [ ] **Schritt 4: RED für R133** in `Artikel.dom.test.tsx`, hinter dem Zielbestand-Fall
  (`:686`), nach dessen Muster („zweite Hälfte": tippen, Satz weg, direkt auf den Knopf); `AB_1_SATZ`
  und `AB_0_SATZ` führt die Datei bereits als Konstanten:

```tsx
it('weist eine 0 in der Gebindegroesse auch beim Absenden ab (R133)', async () => {
  baue()
  await oeffneAnlegen()
  fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Pils' } })
  const feld = screen.getByLabelText('Gebindegröße') as HTMLInputElement
  fireEvent.change(feld, { target: { value: '0' } })
  fireEvent.blur(feld)
  expect((await screen.findByRole('alert')).textContent).toBe(AB_1_SATZ)
  fireEvent.change(feld, { target: { value: '00' } })
  expect(screen.queryByRole('alert')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
  expect((await screen.findByRole('alert')).textContent).toBe(AB_1_SATZ)
  await waitFor(() => expect(speichereArtikel).not.toHaveBeenCalled())
})
```

  Dazu derselbe Fall für den Mindestbestand mit `'-1'`, dann `'-2'` und `AB_0_SATZ`
  (`AB_1_SATZ`/`AB_0_SATZ` sind die Literale `ganzzahlAbSatz(1)`/`(0)`, wie sie die Datei
  am Zielbestand-Fall schon führt). RED: `leseZahlenfeld(entwurf.gebindeGroesse, 1, 1)`
  (`Artikel.tsx:832`) auf `(…, 1, 0)` mutieren → der Gebindegrößen-Fall rot, der Rest grün;
  **und** `leseZahlenfeld(entwurf.mindestbestand, 0, 0)` (`Artikel.tsx:833`) auf
  `(…, 0, -1)` → der Mindestbestand-Fall rot. Beide roten Zeilen in den Bericht, dann
  zurückdrehen. Ohne die zweite Mutation bliebe genau die Hälfte ungemessen, um
  derentwillen R133 geparkt wurde (die Fälle sind gegen den heutigen Code
  grün; das RED ist hier der Mutationsnachweis, wie R133 es verlangt).
- [ ] **Schritt 5: `Knopf.tsx`.** `import type { ComponentProps } from 'react'`; Zeile 14
  `}: ComponentProps<'button'> & { betonung?: 'haupt' | 'zweit' }) {`; Kommentar darüber:
  `// ComponentProps statt ButtonHTMLAttributes, damit <Knopf ref> typt — React 19
  reicht ref als gewoehnliches Prop durch {...rest} (Etappe 5, der Kassieren-Knopf).`
  Nachweis: eine Zeile im Geldfeld-Test genügt nicht — dafür in
  `src/components/Knopf.dom.test.tsx` (neu, drei Fälle): `ref` zeigt nach dem Rendern
  auf den `<button>`; `aria-disabled` dimmt (Klasse `aria-disabled:opacity-50` im
  `className`); `betonung="haupt"` trägt `bg-primaer`.
- [ ] **Schritt 6: `index.css`.** Unter `--spacing-touch: 2.75rem;`:

```css
  /* Etappe 5, Kasse: Schaltflaechen am Tresen sind hoeher als die
     Untergrenze aus N-01 — 52 px aus der Canvas-Anmerkung. Ein eigenes Token,
     damit die Verwalterseiten bei 44 px bleiben und die Kasse an EINER Stelle
     angehoben werden kann. Kacheln nutzen daneben min-h-24 (96 px). */
  --spacing-touch-kasse: 3.25rem;
```

- [ ] **Schritt 7: Mutationen messen.** (a) In `Geldfeld` `onBlur` entfernen → Fall 1 und 2
  rot; (b) `disabled` nicht durchreichen → Fall 3 rot; (c) Schritt 4 wie beschrieben.
- [ ] **Schritt 8: Commits** `refactor(ui): move the money field into components with a
  disabled prop`, `test(ui): measure the save-path bounds for pack size and minimum stock
  (R133)`, `feat(ui): button accepts a ref, touch token for the till`.

**Abnahme:** vier Bausteinfälle und drei Knopf-Fälle rot→grün; **zwei** R133-Mutationen
mit je roter Zeile; `grep -n "export function lese\|export const GELD_SATZ"
src/components/Geldfeld.tsx` leer (R153: der Leser wohnt in `geldfeld.ts`);
`npx oxlint src/components` ohne Meldung; `Artikel.dom.test.tsx`
weiter grün mit zwei Fällen weniger und zwei mehr; `grep -n "function Geldfeld\|GELD_SATZ
=" src/pages/verwaltung/Artikel.tsx` leer; `grep -c "touch-kasse" src/index.css` = 1.

---

## Aufgabe 5: Die Navigationssperre und die Shell

**Befund** (Entwurf „Der Bon-Bereich", Absatz „Der offene Bon lebt im Speicher der Seite";
„Neue Bausteine"): Läuft ein Buchungsversuch oder ist einer ohne Antwort, kann der Bon
serverseitig gebucht sein; ein Wechsel zu „Bestand" oder ein Abmelden verlöre die Kennung
und damit die einzige Möglichkeit, gefahrlos zu wiederholen. `useBlocker` scheidet aus
(Data-Router). Die Shell braucht dazu einen Kontext mit **einem Satz**, „Kasse" als ersten
Punkt für alle Rollen, `end` am Link auf `/` und ein Prop `breit`.

**Ruling R152:** Ein Effekt in der Shell setzt `ziel` auf `null`, sobald der Sperrsatz
fällt. Ohne ihn bleibt die Rückfrage „scharf": `offen` wird false, weil der Sperrsatz weg
ist, aber `ziel` steht weiter — und der nächste Buchungsversuch setzt den Sperrsatz neu,
worauf der Dialog ungefragt aufspringt und dem offenen Bezahlen-Dialog den Fokus nimmt.
`offen` behält **beide** Bedingungen (der Effekt ist passiv; im Commit, in dem der
Sperrsatz fällt, stünde der Dialog sonst noch mit leerem Satz da). Kostet, wenn falsch:
drei Zeilen.

**Ruling R144:** Zwei Dateien, nach dem Muster von `sitzungKontext.ts` + `useSession.ts`:
`src/components/navigationssperre.ts` trägt die Schnittstelle, den Kontext und den Hook
`useNavigationssperre()` (wirft ohne Provider, wie `useSession`);
`src/components/Navigationssperre.tsx` trägt den `NavigationssperreProvider` mit
`useState` (oxlint `react/only-export-components`: eine Komponentendatei exportiert nur
Komponenten). Die Shell fragt an **jedem** Navigationspunkt und am Knopf „Abmelden" im
`Dialog` zurück, Titel „Kasse verlassen?", Satz = der Sperrsatz, Knöpfe „Auf der Kasse
bleiben" (haupt) und „Trotzdem verlassen"; „Trotzdem verlassen" navigiert über
`useNavigate` bzw. ruft `abmelden`. Fällt der Sperrsatz während der Rückfrage auf `null`
(die Antwort kam), verschwindet der Dialog — die Rückfrage hat keinen Gegenstand mehr.
`NavLink` bekommt `end` nur am Punkt `/`, sonst wäre „Kasse" auf jeder Seite aktiv. Der
`Shell.dom.test.tsx` rendert `Start` durch Platzhalter-Elemente ersetzt (`<p>Startseite</p>`,
`<p>Bestandsseite</p>`), damit Aufgabe 9 `Start.tsx` löschen kann, ohne diese Datei
anzufassen; die drei `Start`-Fälle der Datei entfallen mit ihr (die Startseite hört mit
Etappe 5 auf zu existieren). Kostet, wenn falsch: ein Dialog in der Shell, den nur die
Kasse auslöst.

**Files:**
- Create: `src/components/navigationssperre.ts`, `src/components/Navigationssperre.tsx`,
  `src/components/Navigationssperre.dom.test.tsx`
- Modify: `src/components/Shell.tsx:1-4` (Importe), `:30` (`ALLE_PUNKTE`), `:40-84`
  (Prop, Sperre, Rückfrage, `<main>`); `src/App.tsx:1-14` (Import), `:50-53` (Provider um
  `<Routes>`); `src/components/Shell.dom.test.tsx:1-52` (Rahmen `baue`), `:66-72`
  (Reihenfolge), `:96-112` (Routen), `:141-169` (`describe('Start')` entfällt vollständig)
  — **`describe('Shell')` (`:125-139`, Abmelden und Überschrift) bleibt unverändert**

**Interfaces:**
- Produces: `interface Navigationssperre { sperrsatz: string | null; setzeSperrsatz(satz:
  string | null): void }`, `NavigationssperreKontext`, `useNavigationssperre()`,
  `NavigationssperreProvider({ children })`, `Shell({ breit?: boolean })`.
- Consumes: `Dialog`, `Knopf`, `useSession`, `hatMindestensRolle`; `useNavigate`,
  `NavLink` aus `react-router`.

### Schritte

- [ ] **Schritt 1: `src/components/navigationssperre.ts`** (kein eigener Test — der
  Hook-Wurf ist eine Zeile, die `Shell.dom.test.tsx` ohne Provider trifft):

```ts
import { createContext, useContext } from 'react'

/**
 * Die Navigationssperre: EIN Satz, den die Kasse setzt, solange ein
 * Buchungsversuch laeuft oder ohne Antwort ist, und den die Shell an jedem
 * Navigationspunkt und am Abmelden liest. Kein Datum, kein Store — Etappe 5
 * haelt bewusst keinen Kontext fuer Daten (Entwurf, „Architektur").
 *
 * Warum ein Kontext und kein useBlocker: useBlocker verlangt einen
 * Data-Router, und App.tsx bleibt beim BrowserRouter (Begruendung dort).
 * Getrennt vom Provider wie sitzungKontext.ts von SessionProvider.tsx
 * (oxlint react/only-export-components).
 */
export interface Navigationssperre {
  sperrsatz: string | null
  setzeSperrsatz(satz: string | null): void
}

export const NavigationssperreKontext = createContext<Navigationssperre | null>(null)

export function useNavigationssperre(): Navigationssperre {
  const sperre = useContext(NavigationssperreKontext)
  if (sperre === null) {
    throw new Error(
      'useNavigationssperre wurde ausserhalb von NavigationssperreProvider aufgerufen. ' +
        'Die Komponente muss unterhalb des NavigationssperreProvider im Baum haengen.',
    )
  }
  return sperre
}
```

- [ ] **Schritt 2: RED in `src/components/Navigationssperre.dom.test.tsx`**: ein Kind, das
  `useNavigationssperre()` liest, einen Knopf „Sperren" (`setzeSperrsatz('Bitte
  warten')`) und einen „Frei" (`null`) rendert und den Satz als Text zeigt: nach Klick
  auf „Sperren" steht `'Bitte warten'` im Baum, nach „Frei" nicht mehr; ohne Provider
  wirft das Rendern mit einer Meldung, die `NavigationssperreProvider` nennt
  (`expect(() => render(<Kind />)).toThrow(/NavigationssperreProvider/)`; dazu
  `vi.spyOn(console, 'error').mockImplementation(() => {})`, weil React den Wurf loggt).
- [ ] **Schritt 3: GREEN — `src/components/Navigationssperre.tsx`.**

```tsx
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { NavigationssperreKontext } from './navigationssperre'

/** Stellt die Navigationssperre bereit; App.tsx haengt ihn um die Routen. */
export function NavigationssperreProvider({ children }: { children: ReactNode }) {
  const [sperrsatz, setzeSperrsatz] = useState<string | null>(null)
  // useMemo, damit die Shell nicht bei jedem Rendern von App ein neues
  // Kontextobjekt sieht — der Setter aus useState ist stabil.
  const wert = useMemo(() => ({ sperrsatz, setzeSperrsatz }), [sperrsatz])
  return <NavigationssperreKontext.Provider value={wert}>{children}</NavigationssperreKontext.Provider>
}
```

- [ ] **Schritt 4: RED in `Shell.dom.test.tsx`.** Rahmen `baue(profil, pfad = '/',
  sperrsatz: string | null = null)` rendert `<NavigationssperreKontext.Provider value={{
  sperrsatz, setzeSperrsatz: vi.fn() }}>` um `SitzungKontext.Provider` und `MemoryRouter`
  und **gibt `rerender` weiter** (`const baum = (satz) => (<Provider …>…</Provider>)`,
  `baue` liefert `{ sitzung, neuRendern: (satz) => ergebnis.rerender(baum(satz)) }`) — ein
  zweites `render()` gäbe eine frische Shell mit `ziel === null` und wäre auch ohne den
  Effekt aus R152 grün;
  Routen `/` → `<p>Startseite</p>`, `/bestand` → `<p>Bestandsseite</p>`, `*` →
  `<NichtGefunden />`; `Start`-Import und `describe('Start')` entfallen; der Fall „setzt
  keine Ueberschrift vor die Seite" prüft statt `/Anna/` jetzt, dass
  `screen.queryByRole('heading', { level: 2 })` **null** ist (die Platzhalterseite hat
  keine Überschrift, die Shell darf keine davor setzen). Neue Fälle:
  1. Ein Benutzer sieht „Kasse" und „Bestand" in dieser Reihenfolge
     (`getAllByRole('link').map(l => l.textContent)` beginnt mit `['Kasse', 'Bestand']`);
     „Kasse" verweist auf `/`.
  2. Auf `/bestand` trägt „Bestand" `aria-current="page"` und „Kasse" **nicht** (das `end`).
  3. Mit Sperrsatz `'Der Bon wurde abgeschickt …'`: Klick auf „Bestand" → `getByRole('dialog')`
     mit Titel „Kasse verlassen?" und dem Satz, `Startseite` steht noch, `Bestandsseite`
     nicht; „Auf der Kasse bleiben" → Dialog zu, weiter `Startseite`.
  4. Wie 3, dann „Trotzdem verlassen" → `Bestandsseite` im Baum.
  5. Mit Sperrsatz: Klick auf „Abmelden" → Dialog, `sitzung.abmelden` **nicht** gerufen;
     „Trotzdem verlassen" → gerufen.
  6. Ohne Sperrsatz: Klick auf „Bestand" wechselt sofort (kein Dialog).
  7. `<Shell breit />` rendert `<main>` ohne `max-w-3xl` und mit `min-h-0`
     (`document.querySelector('main')?.className`); ohne Prop mit `max-w-3xl`.
  8. **Die Rückfrage bleibt nicht scharf** (R152): mit Sperrsatz auf „Bestand" klicken
     (Dialog steht), `neuRendern(null)` → kein Dialog mehr, dann `neuRendern('Der Bon
     wurde abgeschickt …')` → **weiterhin kein Dialog** (`queryByRole('dialog')` null) und
     `Startseite` steht noch.
- [ ] **Schritt 5: GREEN — `Shell.tsx`.**

```tsx
import { useState } from 'react'
import type { MouseEvent } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Dialog } from './Dialog'
import { Knopf } from './Knopf'
import { useNavigationssperre } from './navigationssperre'

/** Was jede angemeldete Rolle sieht. „Kasse" zuerst: Sie ist die Startseite (Etappe 5). */
const ALLE_PUNKTE = [
  { zu: '/', text: 'Kasse' },
  { zu: '/bestand', text: 'Bestand' },
]

const KASSE_VERLASSEN_TITEL = 'Kasse verlassen?'

/** Wohin die Rueckfrage fuehren wuerde: ein Pfad oder das Abmelden. */
type Ziel = { art: 'pfad'; zu: string } | { art: 'abmelden' }

export function Shell({ breit = false }: { breit?: boolean }) {
  const { profil, abmelden } = useSession()
  const { sperrsatz } = useNavigationssperre()
  const navigate = useNavigate()
  const [ziel, setZiel] = useState<Ziel | null>(null)
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')
  const punkte = darfVerwalten ? [...ALLE_PUNKTE, ...VERWALTUNGSPUNKTE] : ALLE_PUNKTE

  // RULING R144: Steht ein Sperrsatz, wechselt kein Punkt und meldet sich
  // niemand ab, ohne dass die Rueckfrage bejaht wurde. react-router prueft
  // event.defaultPrevented, bevor es navigiert — preventDefault genuegt.
  function beiPunkt(ereignis: MouseEvent<HTMLAnchorElement>, zu: string) {
    if (sperrsatz === null) return
    ereignis.preventDefault()
    setZiel({ art: 'pfad', zu })
  }

  function beiAbmelden() {
    if (sperrsatz !== null) {
      setZiel({ art: 'abmelden' })
      return
    }
    void abmelden()
  }

  // RULING R152: Faellt der Sperrsatz, WAEHREND die Rueckfrage steht (die
  // Antwort des Servers kam), verschwindet der Dialog — aber `ziel` bliebe
  // stehen. Dialog.tsx meldet beim Schliessen durch die Elternkomponente
  // NICHTS zurueck (seine Aufraeumfunktion haengt beide Hoerer ab, BEVOR sie
  // close() ruft, Ruling R14), `onSchliessen` laeuft also nie. Beim naechsten
  // Buchungsversuch setzte die Kasse den Sperrsatz erneut — und die Rueckfrage
  // spraenge ohne jeden Klick wieder auf, mitten in den naechsten Bon.
  useEffect(() => {
    if (sperrsatz !== null) return
    setZiel(null)
  }, [sperrsatz])

  function trotzdemVerlassen() {
    const gewaehlt = ziel
    setZiel(null)
    if (gewaehlt === null) return
    if (gewaehlt.art === 'abmelden') void abmelden()
    else void navigate(gewaehlt.zu)
  }

  return (
    <div className={`flex flex-col ${breit ? 'h-full' : 'min-h-full'}`}>
      {/* header wie bisher, nur onClick={beiAbmelden} */}
      <nav aria-label="Hauptnavigation" className="…wie bisher…">
        {punkte.map((punkt) => (
          <NavLink
            key={punkt.zu}
            to={punkt.zu}
            // `end` nur am Wurzelpfad: Ohne das waere „Kasse" auf jeder Seite aktiv.
            end={punkt.zu === '/'}
            onClick={(ereignis) => beiPunkt(ereignis, punkt.zu)}
            className={({ isActive }) => `…wie bisher…`}
          >
            {punkt.text}
          </NavLink>
        ))}
      </nav>

      {/* `breit` (Etappe 5): die Kasse braucht eigene Scrollflaechen — kein
          Innenabstand, keine Breitenbegrenzung, und die min-h-0-Kette, damit
          flex-1 die Hoehe wirklich begrenzt statt sie zu vererben. */}
      <main className={breit ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-3xl flex-1 p-4'}>
        <Outlet />
      </main>

      {/* Nur solange der Sperrsatz steht: Faellt er waehrend der Rueckfrage
          (die Antwort kam), hat sie keinen Gegenstand mehr und geht zu. */}
      <Dialog offen={ziel !== null && sperrsatz !== null} titel={KASSE_VERLASSEN_TITEL} onSchliessen={() => setZiel(null)}>
        <p>{sperrsatz}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Knopf betonung="haupt" onClick={() => setZiel(null)}>Auf der Kasse bleiben</Knopf>
          <Knopf onClick={trotzdemVerlassen}>Trotzdem verlassen</Knopf>
        </div>
      </Dialog>
    </div>
  )
}
```

  Der Kopfkommentar der Shell bekommt einen Absatz zur Sperre (warum Kontext, warum
  `preventDefault` reicht, warum der Dialog am Sperrsatz hängt).
- [ ] **Schritt 6: Mutationen messen.** (a) `end` am NavLink entfernen → Fall 2 rot; (b)
  `ereignis.preventDefault()` entfernen → Fall 3 rot (`Bestandsseite` erscheint); (c) in
  `beiAbmelden` die Wache entfernen → Fall 5 rot; (d) den Effekt aus R152 entfernen →
  Fall 8 rot (der Dialog steht nach dem zweiten `neuRendern` wieder da); (e)
  `offen={ziel !== null}` ohne die Sperrsatz-Bedingung → Fall 8 rot in seiner ersten
  Hälfte (der Dialog bleibt beim `neuRendern(null)` mit leerem Satz stehen).
- [ ] **Schritt 7: Commits** `feat(ui): navigation lock context and provider`, `feat(ui):
  shell asks before leaving a locked till, wide layout prop, Kasse first`.

**Abnahme:** acht neue Shell-Fälle rot→grün, drei Provider-Fälle; fünf Mutationen mit
roter Zahl; `grep -n "Start" src/components/Shell.dom.test.tsx` liefert nur
`Startseite`; `npx vitest run src/components` grün.

---

## Aufgabe 6: Kacheln — Suche, Reiter, Raster, Trefferliste

**Befund** (Entwurf „Kacheln und Suche", „Bedienung und Barrierefreiheit"): Die Kacheln
kennen keine Datenquelle. Sie bekommen die angebotenen Artikel und die Preiskarte als
Props, leiten die Reiter aus der Einbettung ab, zeigen die Kachel ohne Preis gesperrt mit
Satz, tragen die Bestandsmarke als Fläche, Symbol und Zahl, und ersetzen das Raster bei
Suchtext durch eine flache Trefferliste.

**Ruling R145:** Die Suche zerlegt den Suchtext an Leerzeichen in Wörter und verlangt
jedes Wort als Teilzeichenkette des Anzeigenamens (`anzeigename`, „Pils 0,5 l"), beide
Seiten nach `toLocaleLowerCase('de-DE')`. Die gewählte Kategorie ist **abgeleitet**, nicht
per Effekt zurückgesetzt: `gewaehlt` hält eine Kennung, `aktiveKategorie` ist die gewählte,
falls sie in der Liste steht, sonst die erste — so fällt die Wahl nach einem Nachladen
ohne die Kategorie von selbst zurück, ohne einen Effekt, der einen Commit nachläuft. Die
Kachel ist `min-h-24` (96 px), Listenzeilen `min-h-touch-kasse`; beide `touch-manipulation`.
Die Bestandsmarke steht **nur** an Kacheln unter Mindestbestand (was `negativ`
einschließt), nicht an jeder: N-03 verlangt den Absolutwert als Datenherkunft, nicht als
Anzeige — eine Zahl an jeder Kachel wäre Lärm, und der Entwurf sagt im Abschnitt
„Nachladen" nur, woher der Wert kommt. Kostet, wenn falsch: eine Suche, die „0,5 pils"
nicht findet, und eine Zahl an jeder Kachel.

**Files:**
- Create: `src/kasse/Kacheln.tsx`, `src/kasse/Kacheln.dom.test.tsx`

**Interfaces:**
- Produces: `Kacheln({ artikel: Kassenartikel[]; preise: Map<string, number>; laedtNach:
  boolean; gesperrt: boolean; onAntippen(artikel: Kassenartikel, preisCent: number): void })`.
  `artikel` sind die **angebotenen** (die Seite filtert); die Komponente rendert keinen
  Leerzustand für „gar keine Kachel" (das tut die Seite).
- Consumes: `Betrag`, `anzeigename` aus `./bonReducer`, `KEIN_PREIS_SATZ`, `NACHLADEN_SATZ`,
  `keineTrefferSatz` aus `./saetze`.

### Schritte

- [ ] **Schritt 1: RED in `src/kasse/Kacheln.dom.test.tsx`.** Testdaten: `PILS` (Bier,
  Sortierung 10, `menge 12`), `COLA` (Alkoholfrei, Sortierung 20, `menge 3, mindestbestand`
  → `unterMindestbestand: true`), `WASSER` (Alkoholfrei, `negativ: true, menge -2`,
  `unterMindestbestand: true`), `SEKT` (Wein, Sortierung 5, **ohne** Preis in der Karte);
  `PREISE = new Map([['a-pils', 250], ['a-cola', 100], ['a-wasser', 150]])`. Rahmen:

```tsx
function baue(props: Partial<ComponentProps<typeof Kacheln>> = {}) {
  const onAntippen = vi.fn()
  // render() durchreichen: Fall 12 braucht rerender mit anderen Artikeln.
  return { ...render(
    <Kacheln artikel={[PILS, COLA, WASSER, SEKT]} preise={PREISE} laedtNach={false} gesperrt={false} onAntippen={onAntippen} {...props} />,
  ), onAntippen }
}
```

  Die Fälle:
  1. Reiter nur für Kategorien mit Kachel, in Sortierreihenfolge: `getAllByRole('tab').map(t
     => t.textContent)` = `['Wein', 'Bier', 'Alkoholfrei']`; der erste ist
     `aria-selected="true"`; das `tabpanel` zeigt nur Sekt.
  2. Klick auf „Bier" → Pils im `tabpanel`, Sekt nicht.
  3. Pfeiltasten: `fireEvent.keyDown(tab('Wein'), { key: 'ArrowRight' })` → „Bier" gewählt
     und `document.activeElement` ist der Bier-Reiter; `ArrowLeft` am ersten bleibt beim
     ersten; `End` → letzter, `Home` → erster.
  4. Antippen meldet Artikel und Preis. **Erst den Reiter wechseln** — der erste Reiter
     ist „Wein" (SEKT, Sortierung 5), das `tabpanel` zeigt anfangs nur Sekt:
     `fireEvent.click(screen.getByRole('tab', { name: 'Bier' }))`, dann Klick auf die
     Pils-Kachel (`getByRole('button', { name: /^Pils/ })`) → `onAntippen` mit
     `(PILS, 250)`; die Kachel behält den Fokus (`document.activeElement` ist die Kachel,
     nach `kachel.focus()` vor dem Klick).
  5. Kachel ohne Preis: die Sekt-Kachel trägt `aria-disabled="true"`, zeigt „Kein Preis
     hinterlegt" und **kein** Eurozeichen; Klick → `onAntippen` nicht gerufen.
  6. Bestandsmarke, **mit zwei Reiterwechseln**, weil die drei Artikel in verschiedenen
     Kategorien liegen: Reiter „Alkoholfrei" → Cola-Kachel enthält „Bestand 3" und einen
     Text „unter Mindestbestand", Wasser-Kachel „Bestand −2" (U+2212) und „negativ", das
     Symbol-`span` trägt `aria-hidden="true"`; Reiter „Bier" → die Pils-Kachel trägt
     keins von beiden.
  7. `gesperrt`: Reiter „Bier" wählen (Pils **hat** einen Preis, misst also die Sperre und
     nicht die Preislosigkeit), dann tragen **alle** Schaltflächen im `tabpanel`
     `aria-disabled="true"`, und ein Klick auf Pils ruft nichts.
  8. Suche „pils 0,5" → Trefferliste (`getByRole('list')`) mit genau Pils, keine Reiter im
     Baum (`queryByRole('tablist')` null); Klick auf die Zeile → `onAntippen(PILS, 250)`.
  9. Suche „xyz" → Text `Keine Artikel zu „xyz“.`; Suche leeren → Reiter und Raster zurück.
  10. Suche „ALKOHOLFREI"? — nein, gesucht wird im Anzeigenamen, nicht in der Kategorie:
      Suche „cola" findet Cola, Suche „alkoholfrei" findet nichts (Zusicherung, dass die
      Regel enger ist, als sie aussieht).
  11. `laedtNach` → das `tabpanel` trägt `aria-busy="true"` und der Satz „Die Kasse wird neu
      geladen …" steht als `role="status"`; ohne `laedtNach` weder noch.
  12. Reiterwahl nach Nachladen ohne die Kategorie: `rerender` mit `artikel={[PILS]}`
      nachdem „Alkoholfrei" gewählt war → „Bier" ist gewählt (der einzige Reiter).
  13. Das `tabpanel` trägt `aria-labelledby` mit der Kennung des gewählten Reiters
      (`panel.getAttribute('aria-labelledby')` gleich `tab.getAttribute('id')`), und nach
      einem Reiterwechsel zeigt es auf den neuen. Ohne diesen Fall bliebe die Verknüpfung
      ungemessen, und wer den Grep der Abnahme falsch liest, entfernt sie.
- [ ] **Schritt 2: GREEN — `src/kasse/Kacheln.tsx`.**

```tsx
import { useId, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Betrag } from '../components/Betrag'
import { anzeigename } from './bonReducer'
import { KEIN_PREIS_SATZ, NACHLADEN_SATZ, keineTrefferSatz } from './saetze'
import type { Kassenartikel } from './typen'

/**
 * Suche, Kategorie-Reiter, Kachelraster und Trefferliste. KENNT KEINE
 * DATENQUELLE: Artikel und Preise kommen als Props — heute aus useAsync der
 * Seite, in Etappe 7 aus einem Kanal. Die Grenze, die Etappe 7 braucht, ist
 * damit gezogen (Entwurf, „Architektur").
 *
 * Die Kachel traegt KEIN aria-label: Ihr zugaenglicher Name entsteht aus dem
 * Inhalt, und dort steht der Preis ueber <Betrag> — kein Geldbetrag wird je
 * als Zeichenkette gebaut.
 *
 * Ruling R145: Suche wortweise im Anzeigenamen, Reiterwahl abgeleitet statt
 * per Effekt zurueckgesetzt.
 */

interface Kategorie {
  id: string
  name: string
  sortierung: number
}

function kategorienAus(artikel: Kassenartikel[]): Kategorie[] {
  const gesehen = new Map<string, Kategorie>()
  for (const a of artikel) {
    if (!gesehen.has(a.kategorieId)) {
      gesehen.set(a.kategorieId, { id: a.kategorieId, name: a.kategorieName, sortierung: a.kategorieSortierung })
    }
  }
  return [...gesehen.values()].sort(
    (a, b) => a.sortierung - b.sortierung || a.name.localeCompare(b.name, 'de-DE'),
  )
}

function passt(artikel: Kassenartikel, woerter: string[]): boolean {
  const name = anzeigename(artikel).toLocaleLowerCase('de-DE')
  return woerter.every((wort) => name.includes(wort))
}

/** „Bestand −2" mit echtem Minuszeichen — die Zahl steht als Text, nie nur als Farbe. */
function bestandText(menge: number): string {
  return `Bestand ${String(menge).replace('-', '−')}`
}

function Bestandsmarke({ artikel }: { artikel: Kassenartikel }) {
  if (!artikel.unterMindestbestand) return null
  const flaeche = artikel.negativ ? 'bg-gefahr' : 'bg-mindestbestand'
  return (
    <span className={`flex items-center gap-1 rounded-kachel px-2 py-1 text-sm text-primaer-text ${flaeche}`}>
      <span aria-hidden="true">{artikel.negativ ? '⚠' : '▼'}</span>
      <span>{bestandText(artikel.menge)}</span>
      {/* Flaeche, Symbol und Zahl — und fuer den Screenreader das Wort dazu. */}
      <span className="sr-only">{artikel.negativ ? 'negativ' : 'unter Mindestbestand'}</span>
    </span>
  )
}

function Kachel({
  artikel,
  preisCent,
  gesperrt,
  zeile,
  onAntippen,
}: {
  artikel: Kassenartikel
  preisCent: number | undefined
  gesperrt: boolean
  /** true: Zeile der Trefferliste (flach), false: Kachel im Raster. */
  zeile: boolean
  onAntippen: (artikel: Kassenartikel, preisCent: number) => void
}) {
  const ohnePreis = preisCent === undefined
  const inaktiv = ohnePreis || gesperrt
  const form = zeile
    ? 'flex min-h-touch-kasse w-full items-center justify-between gap-3 px-3'
    : 'flex min-h-24 flex-col items-start justify-between gap-1 p-3'
  return (
    <button
      type="button"
      // Kein disabled (Ruling R46/R84): die Kachel behaelt den Fokus, damit
      // schnelles Weitertippen geht; die Wache steht im Handler.
      aria-disabled={inaktiv || undefined}
      onClick={() => {
        if (inaktiv || preisCent === undefined) return
        onAntippen(artikel, preisCent)
      }}
      className={
        `${form} touch-manipulation rounded-kachel border border-rand bg-flaeche text-left ` +
        'aria-disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'
      }
    >
      <span className="flex flex-col">
        <span className="font-medium">{artikel.bezeichnung}</span>
        {artikel.groesse !== null && <span className="text-sm text-text-schwach">{artikel.groesse}</span>}
      </span>
      <span className="flex flex-col items-end gap-1">
        {ohnePreis ? <span className="text-sm">{KEIN_PREIS_SATZ}</span> : <Betrag cent={preisCent} />}
        <Bestandsmarke artikel={artikel} />
      </span>
    </button>
  )
}

export function Kacheln({
  artikel,
  preise,
  laedtNach,
  gesperrt,
  onAntippen,
}: {
  artikel: Kassenartikel[]
  preise: Map<string, number>
  laedtNach: boolean
  gesperrt: boolean
  onAntippen: (artikel: Kassenartikel, preisCent: number) => void
}) {
  const [suche, setSuche] = useState('')
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const kennung = useId()

  const kategorien = kategorienAus(artikel)
  // Abgeleitet, nicht per Effekt (Ruling R145): Fehlt die gewaehlte Kategorie
  // nach einem Nachladen, gilt von selbst wieder die erste.
  const aktive = kategorien.find((k) => k.id === gewaehlt) ?? kategorien[0]
  const woerter = suche.trim().toLocaleLowerCase('de-DE').split(/\s+/).filter((w) => w !== '')
  const sucht = woerter.length > 0
  const treffer = sucht ? artikel.filter((a) => passt(a, woerter)) : []
  const imRaster = aktive === undefined ? [] : artikel.filter((a) => a.kategorieId === aktive.id)

  function beiPfeiltaste(ereignis: KeyboardEvent<HTMLButtonElement>, index: number) {
    const letzte = kategorien.length - 1
    let ziel: number | null = null
    if (ereignis.key === 'ArrowRight') ziel = Math.min(index + 1, letzte)
    if (ereignis.key === 'ArrowLeft') ziel = Math.max(index - 1, 0)
    if (ereignis.key === 'Home') ziel = 0
    if (ereignis.key === 'End') ziel = letzte
    if (ziel === null) return
    ereignis.preventDefault()
    const kategorie = kategorien[ziel]
    if (kategorie === undefined) return
    setGewaehlt(kategorie.id)
    document.getElementById(`${kennung}-tab-${kategorie.id}`)?.focus()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span>Artikel suchen</span>
        <input
          type="search"
          autoComplete="off"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          className="min-h-touch-kasse rounded-kachel border border-rand bg-flaeche px-3"
        />
      </label>

      {/* Wie „Der Bestand wird neu geladen …" in Bestand.tsx (Ruling R85): der
          Satz entsteht mit seinem Text, role="status" statt alert (R37). */}
      {laedtNach && (
        <p role="status" className="text-text-schwach">
          {NACHLADEN_SATZ}
        </p>
      )}

      {sucht ? (
        treffer.length === 0 ? (
          <p className="text-text-schwach">{keineTrefferSatz(suche.trim())}</p>
        ) : (
          <ul className="flex min-h-0 flex-col gap-2 overflow-y-auto" aria-busy={laedtNach || undefined}>
            {treffer.map((a) => (
              <li key={a.id}>
                <Kachel artikel={a} preisCent={preise.get(a.id)} gesperrt={gesperrt} zeile onAntippen={onAntippen} />
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div role="tablist" aria-label="Kategorien" className="flex flex-wrap gap-1">
            {kategorien.map((k, index) => {
              const gewaehltJetzt = aktive?.id === k.id
              return (
                <button
                  key={k.id}
                  type="button"
                  role="tab"
                  id={`${kennung}-tab-${k.id}`}
                  aria-selected={gewaehltJetzt}
                  aria-controls={`${kennung}-panel`}
                  tabIndex={gewaehltJetzt ? 0 : -1}
                  onClick={() => setGewaehlt(k.id)}
                  onKeyDown={(e) => beiPfeiltaste(e, index)}
                  className={`min-h-touch-kasse rounded-kachel px-3 font-medium ${
                    gewaehltJetzt ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
                  }`}
                >
                  {k.name}
                </button>
              )
            })}
          </div>
          <div
            role="tabpanel"
            id={`${kennung}-panel`}
            aria-labelledby={aktive === undefined ? undefined : `${kennung}-tab-${aktive.id}`}
            aria-busy={laedtNach || undefined}
            className="grid min-h-0 grid-cols-2 gap-2 overflow-y-auto md:grid-cols-3 lg:grid-cols-4"
          >
            {imRaster.map((a) => (
              <Kachel key={a.id} artikel={a} preisCent={preise.get(a.id)} gesperrt={gesperrt} zeile={false} onAntippen={onAntippen} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
```

  `sr-only` ist eine Tailwind-Utility; `⚠` und `▼` sind Zeichen, keine Bilder — kein
  neues Asset, kein Farbwert.
- [ ] **Schritt 3: Mutationen messen.** (a) `every` → `some` in `passt` → Fall 8 („pils
  0,5" fände auch Cola? nein — Fall 10 ergänzen: Suche „pils cola" findet nichts; mit
  `some` rot); (b) `aria-disabled` an der Kachel ohne Preis entfernen → Fall 5 rot; (c)
  Wache `if (inaktiv …) return` entfernen → Fall 5 und 7 rot; (d) Sortierung nach Name
  statt Sortierung → Fall 1 rot; (e) `?? kategorien[0]` entfernen → Fall 12 rot; (f)
  `gesperrt` aus `const inaktiv = ohnePreis || gesperrt` streichen → Fall 7 rot. (f) ist
  nötig, weil (b) und (c) beide an der preislosen Sekt-Kachel hängen, die schon aus einem
  anderen Grund gesperrt ist — ohne (f) wäre das Prop `gesperrt` in diesem Baustein
  ungemessen.
- [ ] **Schritt 4: Commit** `feat(kasse): tiles with search, category tabs and stock marks`.

**Abnahme:** 13 Fälle rot→grün (12 plus der Nachtrag in Fall 10) sowie Fall 13 unten;
sechs Mutationen mit roter Zahl; keine **Kachel** trägt ein `aria-label`
(`grep -c 'aria-label=' src/kasse/Kacheln.tsx` = 1 — das `aria-label` der `tablist`; das
`aria-labelledby` am `tabpanel` trifft dieses Muster nicht, `grep -c "aria-label"` ohne
Gleichheitszeichen zählte es und den Kopfkommentar mit); kein
Farbwert (`grep -nE "#[0-9a-f]{3,6}|oklch|rgb\(" src/kasse/Kacheln.tsx` leer).

---

## Aufgabe 7: Der Bon-Bereich

**Befund** (Entwurf „Der Bon-Bereich", „Was die Kasse aus den Nachlesen übernimmt"): Je
Zeile Bezeichnung mit Größe, „Menge × Einzelpreis", Zeilensumme, „−", ein `Ganzzahlfeld`,
„+" und „Entfernen"; die Summe; „Verwerfen" mit Rückfrage und „Kassieren", beide bei
leerem Bon **im Baum** mit `aria-disabled`, damit der Fokus nach dem Buchen zurück kann
(R14, R84). Das Mengenfeld braucht je Zeile Rohtext und Satz, weil `Ganzzahlfeld` so gebaut
ist. Die Statusregion darüber gehört der Seite.

**Ruling R146:** `mengenText` und `mengenFehler` sind lokaler Zustand je `artikelId`; ein
Effekt auf `bon.positionen` wirft Einträge weg, deren Artikel nicht mehr im Bon steht
(nach `abgleichen`/`neubepreisen` der Seite) — ohne ihn zeigte ein wieder angetippter
Artikel den alten Rohtext. Das Mengenfeld heißt sichtbar „Menge" (die Zeile gibt den
Kontext; ein Artikelname im Label je Zeile wäre am Tresen dreifacher Text), die Knöpfe
tragen `aria-label` mit Artikelname („Pils 0,5 l, eine weniger", „…, eine mehr", „…,
entfernen"). Der Leser `leseMenge` (Trim, `leseGanzzahl`, 1 bis 999) und `pruefe` leben
hier; beim Tippen wird ein lesbarer Wert sofort an `onMengeSetzen` gegeben, beim Verlassen
setzt `pruefe` den Satz, der Rohtext bleibt stehen. Kein `<form>` um die Zeilen. Der
Sperrgrund an „Kassieren" kommt als Prop `kassierenSperrgrund` (Entwurf 76a174d) und
steht als `role="status"` per `aria-describedby` (R40). Kostet, wenn falsch: ein Effekt
mehr.

**Files:**
- Create: `src/kasse/menge.ts`, `src/kasse/menge.test.ts`, `src/kasse/Bonbereich.tsx`,
  `src/kasse/Bonbereich.dom.test.tsx`

**Interfaces:**
- Produces: `Bonbereich({ bon: Bon; gesperrt: boolean; kassierenSperrgrund: string | null;
  kassierenRef: Ref<HTMLButtonElement>; onErhoehen(artikelId): void; onVerringern(artikelId):
  void; onEntfernen(artikelId): void; onMengeSetzen(artikelId, menge): void; onKassieren():
  void; onVerwerfen(): void })`; in `src/kasse/menge.ts` (R153, wie das Geldfeld):
  `leseMenge(text: string): number | null` und `pruefe(text: string): string | null` —
  damit bleibt `Bonbereich.tsx` eine reine Komponentendatei, und Fall 11 wird ein
  Logiktest in `src/kasse/menge.test.ts` statt eines DOM-Falls.
- Consumes: `Ganzzahlfeld`, `Dialog`, `Knopf` (mit `ref`), `Betrag`; `GANZZAHL_SATZ`,
  `leseGanzzahl`, `ganzzahlBereichSatz` aus `../lib/ganzzahl`; `MENGE_MIN`, `MENGE_MAX`,
  `anzeigename`, `summeCent` aus `./bonReducer`; `LEERER_BON_SATZ`, `VERWERFEN_TITEL`,
  `verwerfenRueckfrageSatz` aus `./saetze`.

### Schritte

- [ ] **Schritt 1: RED in `src/kasse/Bonbereich.dom.test.tsx`.** Rahmen:

```tsx
const BEREICH_SATZ = 'Bitte eine ganze Zahl von 1 bis 999 eingeben.'
const GANZZAHL_SATZ = 'Bitte eine ganze Zahl wie 12 eingeben.'

function bonMit(positionen: Position[]): Bon {
  return { id: 'b-1', preislisteId: 'pl-standard', positionen }
}
const PILS_POS: Position = { artikelId: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', einzelpreisCent: 250, menge: 3 }
const COLA_POS: Position = { artikelId: 'a-cola', bezeichnung: 'Cola', groesse: null, einzelpreisCent: 100, menge: 1 }

function baue(bon: Bon, extra: Partial<ComponentProps<typeof Bonbereich>> = {}) {
  const handler = {
    onErhoehen: vi.fn(), onVerringern: vi.fn(), onEntfernen: vi.fn(), onMengeSetzen: vi.fn(),
    onKassieren: vi.fn(), onVerwerfen: vi.fn(),
  }
  const kassierenRef = createRef<HTMLButtonElement>()
  // render() durchreichen: die Faelle 5, 6 und 7 rendern mit geaendertem Bon neu.
  // Fall 5 rendert ausdruecklich mit DEMSELBEN bon-Objekt neu, damit der Effekt
  // aus R146 nicht laeuft und der Rohtext stehen bleibt.
  const ergebnis = render(
    <Bonbereich bon={bon} gesperrt={false} kassierenSperrgrund={null} kassierenRef={kassierenRef} {...handler} {...extra} />,
  )
  return { ...ergebnis, ...handler, kassierenRef }
}

function zeile(name: string): HTMLElement {
  const li = screen.getByText(name).closest('li')
  if (li === null) throw new Error(`keine Zeile ${name}`)
  return li
}
```

  Die Fälle:
  1. Leerer Bon: Satz „Noch keine Position. Artikel antippen."; „Kassieren" und
     „Verwerfen" im Baum mit `aria-disabled="true"`, `disabled` ist **false**; Klick ruft
     nichts; `kassierenRef.current` ist der „Kassieren"-Knopf.
  2. Zwei Zeilen: „Pils 0,5 l" und „Cola"; Zeilensumme `7,50\s€` in der Pils-Zeile, „3 ×"
     mit `2,50\s€`; Summe `8,50\s€` (`within(getByText('Summe').closest('p'))`).
  3. „−" (`getByRole('button', { name: 'Pils 0,5 l, eine weniger' })`) →
     `onVerringern('a-pils')`; „+" → `onErhoehen`; „Entfernen" → `onEntfernen`.
  4. Mengenfeld der Pils-Zeile (`within(zeile('Pils 0,5 l')).getByLabelText('Menge')`) zeigt
     `'3'`; `change` auf `'5'` → sofort `onMengeSetzen('a-pils', 5)`; `change` auf `'2.'`
     → **kein** weiterer Aufruf, nach `blur` der Satz `GANZZAHL_SATZ` als `role="alert"`;
     `'0'`, `'1000'` und `''` → nach `blur` `BEREICH_SATZ`, kein Aufruf; `' 7 '` → Aufruf mit
     7 (Trim).
  5. Der Rohtext bleibt: nach `'2.'` und `blur` steht `'2.'` im Feld; die Menge im Bon (Prop)
     ist unverändert 3 — der Test rendert mit demselben `bon` neu und prüft, dass das Feld
     weiter `'2.'` zeigt (Rohtext hat Vorrang vor `String(menge)`).
  6. „−" löscht den Eintrag der Zeile: `'2.'` tippen, dann „eine weniger" → nach
     `rerender` mit `menge 2` zeigt das Feld `'2'` (nicht `'2.'`) und kein Satz.
  7. Effekt aus R146: `'9'` in der Cola-Zeile tippen, `rerender` mit einem Bon **ohne**
     Cola, dann `rerender` mit Cola (`menge 1`) → das Feld zeigt `'1'`, nicht `'9'`.
  8. „Kassieren" bei gefülltem Bon → `onKassieren`; „Verwerfen" → **kein** `onVerwerfen`,
     sondern `getByRole('dialog')` mit Titel „Bon verwerfen?" und Satz „Bon mit 2
     Positionen verwerfen?"; „Ja, verwerfen" → `onVerwerfen` einmal, Dialog zu; bei einer
     Position „Bon mit 1 Position verwerfen?"; „Zurück" → kein Aufruf.
  9. `gesperrt`: Mengenfelder `disabled`, alle Knöpfe (`−`, `+`, „Entfernen", „Verwerfen",
     „Kassieren") `aria-disabled="true"` und ohne `disabled`; Klicks rufen nichts.
  10. `kassierenSperrgrund="Die Preise werden neu geladen …"` → „Kassieren"
      `aria-disabled`, `aria-describedby` zeigt auf ein Element mit `role="status"` und
      dem Satz; Klick ruft nichts; ohne Sperrgrund kein solches Element.
  11. `leseMenge` in `src/kasse/menge.test.ts` (Logikprojekt, ohne DOM): `'  12 '` → 12,
      `'0'` → null, `'999'` → 999, `'1000'` → null, `'1e2'` → null, `'-0'` → null; dazu
      `pruefe`: `''`, `'0'` und `'1000'` → der Bereichssatz, `'2.'` → `GANZZAHL_SATZ`,
      `'7'` → null.
- [ ] **Schritt 2: GREEN — `src/kasse/Bonbereich.tsx`.**

```tsx
import { useEffect, useId, useState } from 'react'
import type { Ref } from 'react'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { Knopf } from '../components/Knopf'
import { GANZZAHL_SATZ, ganzzahlBereichSatz, leseGanzzahl } from '../lib/ganzzahl'
import { MENGE_MAX, MENGE_MIN, anzeigename, summeCent } from './bonReducer'
import { LEERER_BON_SATZ, VERWERFEN_TITEL, verwerfenRueckfrageSatz } from './saetze'
import type { Bon } from './typen'

/**
 * Der Bon-Bereich: Zeilen mit Mengenknoepfen und Ganzzahlfeld, Summe,
 * „Verwerfen" mit Rueckfrage, „Kassieren". Die Statusregion darueber gehoert
 * der SEITE — dieser Baustein wird mit key={bon.id} neu gebaut, und ein
 * Baustein, der mit seinem Text entsteht, waere die Live-Region, die ihre
 * Ansage verschluckt (Ruling R37).
 *
 * MENGENFELD (Ruling R146): Ganzzahlfeld braucht je Feld Rohtext und Satz.
 * Beide leben hier je artikelId; ein nicht angefasstes Feld zeigt
 * String(position.menge). Beim Tippen wird ein lesbarer Wert im Bereich SOFORT
 * an die Seite gegeben; beim Verlassen prueft `pruefe`, der Rohtext bleibt
 * stehen, die Menge im Bon bleibt, wie sie war. „−", „+" und „Entfernen"
 * loeschen den Eintrag der Zeile; Eintraege ohne Position im Bon wirft der
 * Effekt unten weg. Kein <form>: Enter im Feld sendet nichts ab.
 *
 * KEIN disabled AN KNOEPFEN (Ruling R46/R84/R87): „Kassieren" und „Verwerfen"
 * bleiben bei leerem Bon und bei Sperre im Baum mit aria-disabled, damit der
 * Fokus nach dem Buchen auf „Kassieren" zurueckkehren kann (R14). Felder
 * dagegen werden disabled (R48/R86).
 */

/** Trim, leseGanzzahl, Grenze 1..999 (7.3). null heisst: nicht uebernehmen. */
export function leseMenge(text: string): number | null {
  const wert = leseGanzzahl(text.trim())
  if (wert === null) return null
  return wert < MENGE_MIN || wert > MENGE_MAX ? null : wert
}

function pruefe(text: string): string | null {
  const roh = text.trim()
  if (roh === '') return ganzzahlBereichSatz(MENGE_MIN, MENGE_MAX)
  const wert = leseGanzzahl(roh)
  if (wert === null) return GANZZAHL_SATZ
  if (wert < MENGE_MIN || wert > MENGE_MAX) return ganzzahlBereichSatz(MENGE_MIN, MENGE_MAX)
  return null
}

function ohneSchluessel<T>(alt: Record<string, T>, behalten: Set<string>): Record<string, T> {
  const neu: Record<string, T> = {}
  for (const [schluessel, wert] of Object.entries(alt)) {
    if (behalten.has(schluessel)) neu[schluessel] = wert
  }
  return neu
}

export function Bonbereich({
  bon,
  gesperrt,
  kassierenSperrgrund,
  kassierenRef,
  onErhoehen,
  onVerringern,
  onEntfernen,
  onMengeSetzen,
  onKassieren,
  onVerwerfen,
}: {
  bon: Bon
  gesperrt: boolean
  kassierenSperrgrund: string | null
  kassierenRef: Ref<HTMLButtonElement>
  onErhoehen: (artikelId: string) => void
  onVerringern: (artikelId: string) => void
  onEntfernen: (artikelId: string) => void
  onMengeSetzen: (artikelId: string, menge: number) => void
  onKassieren: () => void
  onVerwerfen: () => void
}) {
  const [mengenText, setMengenText] = useState<Record<string, string>>({})
  const [mengenFehler, setMengenFehler] = useState<Record<string, string | null>>({})
  const [rueckfrageOffen, setRueckfrageOffen] = useState(false)
  const sperrgrundId = useId()

  const leer = bon.positionen.length === 0
  const knoepfeGesperrt = leer || gesperrt
  const kassierenGesperrt = knoepfeGesperrt || kassierenSperrgrund !== null

  // Ruling R146: Eintraege ohne Position im Bon fallen weg — nach abgleichen
  // oder neubepreisen der Seite zeigte ein wieder angetippter Artikel sonst
  // den alten Rohtext.
  useEffect(() => {
    const ids = new Set(bon.positionen.map((p) => p.artikelId))
    setMengenText((alt) => ohneSchluessel(alt, ids))
    setMengenFehler((alt) => ohneSchluessel(alt, ids))
  }, [bon.positionen])

  function loescheEintrag(artikelId: string) {
    setMengenText((alt) => ohneSchluessel(alt, new Set(Object.keys(alt).filter((k) => k !== artikelId))))
    setMengenFehler((alt) => ohneSchluessel(alt, new Set(Object.keys(alt).filter((k) => k !== artikelId))))
  }

  function zeilenknopf(artikelId: string, handler: (artikelId: string) => void) {
    return () => {
      if (gesperrt) return
      loescheEintrag(artikelId)
      handler(artikelId)
    }
  }

  return (
    <section aria-label="Offener Bon" className="flex min-h-0 flex-1 flex-col gap-3">
      {leer ? (
        <p className="text-text-schwach">{LEERER_BON_SATZ}</p>
      ) : (
        <ul className="flex min-h-0 flex-col overflow-y-auto">
          {bon.positionen.map((p) => {
            const name = anzeigename(p)
            return (
              <li key={p.artikelId} className="flex flex-col gap-2 border-b border-rand py-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{name}</span>
                  <Betrag cent={p.menge * p.einzelpreisCent} />
                </div>
                <div className="text-sm text-text-schwach">
                  {p.menge} × <Betrag cent={p.einzelpreisCent} />
                </div>
                <div className="flex items-end gap-2">
                  <Knopf
                    aria-label={`${name}, eine weniger`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onVerringern)}
                  >
                    −
                  </Knopf>
                  <Ganzzahlfeld
                    beschriftung="Menge"
                    wert={mengenText[p.artikelId] ?? String(p.menge)}
                    fehler={mengenFehler[p.artikelId] ?? null}
                    disabled={gesperrt}
                    onWert={(text) => {
                      setMengenText((alt) => ({ ...alt, [p.artikelId]: text }))
                      const menge = leseMenge(text)
                      if (menge !== null) onMengeSetzen(p.artikelId, menge)
                    }}
                    onFehler={(satz) => setMengenFehler((alt) => ({ ...alt, [p.artikelId]: satz }))}
                    pruefe={pruefe}
                  />
                  <Knopf
                    aria-label={`${name}, eine mehr`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onErhoehen)}
                  >
                    +
                  </Knopf>
                  <Knopf
                    aria-label={`${name}, entfernen`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onEntfernen)}
                  >
                    Entfernen
                  </Knopf>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="flex justify-between text-bon font-semibold">
        <span>Summe</span>
        <Betrag cent={summeCent(bon)} />
      </p>

      {kassierenSperrgrund !== null && (
        // role="status" per aria-describedby (Ruling R40): der Grund kann im
        // Ruhezustand stehen, ein alert unterbraeche bei jedem Nachladen.
        <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
          {kassierenSperrgrund}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Knopf
          aria-disabled={knoepfeGesperrt || undefined}
          className="min-h-touch-kasse"
          onClick={() => {
            if (knoepfeGesperrt) return
            setRueckfrageOffen(true)
          }}
        >
          Verwerfen
        </Knopf>
        <Knopf
          ref={kassierenRef}
          betonung="haupt"
          aria-disabled={kassierenGesperrt || undefined}
          aria-describedby={kassierenSperrgrund === null ? undefined : sperrgrundId}
          className="min-h-touch-kasse flex-1"
          onClick={() => {
            if (kassierenGesperrt) return
            onKassieren()
          }}
        >
          Kassieren
        </Knopf>
      </div>

      <Dialog offen={rueckfrageOffen} titel={VERWERFEN_TITEL} onSchliessen={() => setRueckfrageOffen(false)}>
        <p>{verwerfenRueckfrageSatz(bon.positionen.length)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* „Ja, verwerfen" wie „Endgueltig loeschen" in der Artikelmaske:
              jeder Knopfname steht im Baum genau einmal. */}
          <Knopf
            betonung="haupt"
            onClick={() => {
              setRueckfrageOffen(false)
              onVerwerfen()
            }}
          >
            Ja, verwerfen
          </Knopf>
          <Knopf onClick={() => setRueckfrageOffen(false)}>Zurück</Knopf>
        </div>
      </Dialog>
    </section>
  )
}
```

  Der Effekt hängt an `bon.positionen` (Referenz); die Seite dispatcht nur bei echten
  Änderungen ein neues Array — bei jedem Rendern der Seite mit demselben Bon läuft er
  nicht.
- [ ] **Schritt 3: Mutationen messen.** (a) Im Effekt das Filtern entfernen → Fall 7 rot;
  (b) `leseMenge` obere Grenze weg → Fall 4 (`'1000'`) rot; (c) `if (kassierenGesperrt)
  return` entfernen → Fall 1 und 10 rot; (d) `aria-disabled` an „Verwerfen" durch
  `disabled` ersetzen → Fall 1 rot (`disabled` gemessen); (e) `pruefe` gibt bei `''` null
  → Fall 4 (leer) rot.
- [ ] **Schritt 4: Commit** `feat(kasse): bon area with quantity fields, discard dialog and
  lock reason`.

**Abnahme:** 11 Fälle rot→grün; fünf Mutationen mit roter Zahl;
`grep -n "disabled=" src/kasse/Bonbereich.tsx | grep -v "aria-disabled"` zeigt **genau
eine** Zeile, das `disabled` am `Ganzzahlfeld` (ohne den Filter zählt der Ausdruck auch
die fünf `aria-disabled`, die R46/R84/R87 dort gerade verlangen); kein `<form` in der Datei.

---

## Aufgabe 8: Der Bezahlen-Dialog

**Befund** (Entwurf „Bezahlen"): „Kassieren" öffnet den Dialog; die Summe groß, bis zu
fünf Vorschläge aus `gegebenVorschlaege`, das `Geldfeld` „Gegeben", „Rückgeld", sobald der
Betrag reicht, und „Buchen" als Absendeknopf eines `<form noValidate>`, dessen `onSubmit`
dieselbe Wache trägt wie der Knopf — `aria-disabled` allein verhindert kein Absenden per
Enter. Gelesen wird beim Absenden mit `leseGeldfeld`, nicht erst beim Verlassen: Enter im
Feld bucht vor dem `blur`.

**Ruling R154:** Der Fehlerkasten mit „Bon erneut senden" bleibt **auch während `laeuft`**
stehen, wenn die Wiederholung aus dem Dialog gestartet wurde (`wiederholtImDialog`), und
sein Knopf trägt dann `aria-busy` mit Wache. Ohne das verschwände genau der Knopf, den die
Bedienerin eben gedrückt hat, aus dem offenen modalen Dialog — der Fokus fiele auf `body`,
und der Fokus-Effekt der Seite hilft nicht, weil er an `bon.id` hängt und die Kennung
gleich bleibt. Das ist dieselbe Überlegung wie R149 für den Sperrhinweis, nur auf der
Dialogseite; die Seite setzt das Prop (Aufgabe 10). Kostet, wenn falsch: ein Prop.

**Ruling R147:** Die Vorschlagsknöpfe tragen bei Sperre `aria-disabled` mit Wache, nicht
`disabled` — auch sie behalten nach ihrer eigenen Handlung den Fokus. In `ohneAntwort`
ist „Buchen" `aria-disabled` (der Auftrag ist eingefroren; Enter darf keinen neuen
erzeugen), der Fehlerkasten trägt „Bon erneut senden"; in `laeuft` trägt „Buchen"
`aria-busy`, „Zurück" ist `disabled` (wie „Abbrechen" in den Verwaltermasken), das
Geldfeld `disabled`, der Dialog `schliessbar={false}`. Das Feld wird bei jedem Öffnen
geleert (Effekt auf `offen`). Ein negativer Betrag ist unlesbar (`GELD_SATZ`). Kostet, wenn
falsch: ein Knopf, der beim Öffnen den letzten Betrag zeigt.

**Files:**
- Create: `src/kasse/Bezahlen.tsx`, `src/kasse/Bezahlen.dom.test.tsx`

**Interfaces:**
- Produces: `Bezahlen({ offen: boolean; summeCent: number; versuch: Versuch;
  wiederholtImDialog: boolean; onBuchen(gegebenCent: number | null): void;
  onErneutSenden(): void; onZurueck(): void })`.
  `onZurueck` ist zugleich `onSchliessen` des Dialogs — die Seite setzt darin nur
  `offen` auf false und lässt den Versuch stehen.
- Consumes: `Dialog`, `Geldfeld` (+`leseGeldfeld`, `GELD_SATZ`), `Knopf`, `Betrag`,
  `Hinweis`; `gegebenVorschlaege`, `rueckgeldCent`, `centAlsDezimal` aus `../lib/money`;
  `BUCHT_SATZ`, `OHNE_ANTWORT_TITEL`, `OHNE_ANTWORT_SATZ`, `ABGELEHNT_TITEL` aus `./saetze`.

### Schritte

- [ ] **Schritt 1: RED in `src/kasse/Bezahlen.dom.test.tsx`.** Rahmen: `baue(versuch:
  Versuch = { status: 'ruhe' }, summeCent = 850, wiederholtImDialog = false)` mit
  `vi.fn()` für die drei Handler und durchgereichtem `render()` (Fall 9 wechselt `offen`); ein
  Auftrag `AUFTRAG` und ein `AppError('Keine Verbindung …', { klasse: 'netz' })` für
  `ohneAntwort`. Die Fälle:
  1. Vorschläge: für 850 stehen Knöpfe mit `8,50\s€`, `9,00\s€`, `10,00\s€`, `20,00\s€`,
     `50,00\s€` (das ist `gegebenVorschlaege(850)`); Klick auf `10,00 €` → Feld zeigt
     `'10,00'` und „Rückgeld" `1,50\s€` steht.
  2. Leeres Feld heißt passend: Klick auf „Buchen" → `onBuchen(null)`.
  3. `'10,00'` getippt (ohne `blur`), Klick auf „Buchen" → `onBuchen(1000)`.
  4. `'5,00'` getippt → „Buchen" `aria-disabled="true"`, `aria-describedby` zeigt auf ein
     `role="status"`-Element mit Text `Es fehlen 3,50\s€`; keine Rückgeld-Zeile; Klick →
     kein Aufruf; **`fireEvent.submit(form)`** → kein Aufruf (die Wache am Formular).
  5. `'drei'` getippt, Klick → `GELD_SATZ` als `role="alert"`, kein Aufruf; `'-1'` ebenso.
  6. `laeuft`: Geldfeld `disabled`, „Zurück" `disabled`, „Buchen" `aria-busy="true"`,
     Vorschläge `aria-disabled="true"` (Klick ändert das Feld nicht), Text „Der Bon wird
     gebucht …" als `role="status"`; Klick auf „Buchen" → kein Aufruf.
  7. `ohneAntwort`: Fehlerkasten mit Titel „Keine Antwort vom Server", dem Satz „Der Bon
     wurde abgeschickt, es kam aber keine Antwort. Bitte erneut senden — es wird nichts
     doppelt gebucht." und **genau einem** Knopf „Bon erneut senden" → `onErneutSenden`;
     „Buchen" `aria-disabled`; Geldfeld `disabled`; „Zurück" frei → `onZurueck`.
  7b. **R154:** mit `versuch` in `laeuft` und `wiederholtImDialog` steht derselbe Kasten
     weiter da, sein Knopf trägt `aria-busy="true"`, und ein Klick ruft **nicht**
     `onErneutSenden`; mit `wiederholtImDialog` false ist der Kasten in `laeuft` weg.
  8. `abgelehnt` mit `AppError('Der Auftrag ist leer …', { klasse: 'dauerhaft', code:
     'SK014' })`: Kasten „Buchung abgelehnt" mit dem Satz; „Buchen" **frei** (Klick →
     `onBuchen`).
  9. Öffnen leert: `'5,00'` tippen, `rerender` mit `offen={false}`, dann `offen={true}` →
     Feld leer.
  10. `<form>` trägt `novalidate` (`form.hasAttribute('novalidate')`).
- [ ] **Schritt 2: GREEN — `src/kasse/Bezahlen.tsx`.**

```tsx
import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { GELD_SATZ, Geldfeld, leseGeldfeld } from '../components/Geldfeld'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { centAlsDezimal, gegebenVorschlaege, rueckgeldCent } from '../lib/money'
import { ABGELEHNT_TITEL, BUCHT_SATZ, OHNE_ANTWORT_SATZ, OHNE_ANTWORT_TITEL } from './saetze'
import type { Versuch } from './typen'

/**
 * Der Bestaetigungsschritt (F-12, Entscheidung „Bestaetigungsschritt mit
 * Gegeben und Rueckgeld"): erst „Buchen" schickt den Bon. Gegeben und
 * Rueckgeld werden NICHT gespeichert — sie sind die Hilfe aus F-12 und stehen
 * nur in der Bestaetigung der Seite.
 *
 * Der Versuch lebt in der SEITE; dieser Dialog zeigt ihn nur an. Ein Erfolg,
 * der eintrifft, nachdem der Browser den Dialog wider das Veto geschlossen
 * hat (Close-Watcher, Ruling R30), wird trotzdem verarbeitet — deshalb haengt
 * nichts Entscheidendes an diesem Baustein.
 *
 * GELESEN WIRD BEIM ABSENDEN (leseGeldfeld), nicht erst beim Verlassen: Enter
 * im Feld bucht vor dem blur. Die Wache steht am Knopf UND am onSubmit —
 * aria-disabled allein verhindert kein Absenden per Enter (Ruling R147).
 */
export function Bezahlen({
  offen,
  summeCent,
  versuch,
  onBuchen,
  onErneutSenden,
  onZurueck,
}: {
  offen: boolean
  summeCent: number
  versuch: Versuch
  onBuchen: (gegebenCent: number | null) => void
  onErneutSenden: () => void
  onZurueck: () => void
}) {
  const [gegebenText, setGegebenText] = useState('')
  const [gegebenFehler, setGegebenFehler] = useState<string | null>(null)
  const sperrgrundId = useId()

  // Bei jedem Oeffnen leer beginnen: der Betrag des letzten Bons hat im
  // naechsten nichts zu suchen.
  useEffect(() => {
    if (offen) {
      setGegebenText('')
      setGegebenFehler(null)
    }
  }, [offen])

  const laeuft = versuch.status === 'laeuft'
  const ohneAntwort = versuch.status === 'ohneAntwort'
  const gesperrt = laeuft || ohneAntwort

  const gelesen = leseGeldfeld(gegebenText)
  const gegebenCent = gelesen.ok ? gelesen.cent : null
  const fehltCent = gegebenCent !== null && gegebenCent >= 0 && gegebenCent < summeCent ? summeCent - gegebenCent : 0
  const rueckgeld = gegebenCent !== null && gegebenCent >= summeCent ? rueckgeldCent(gegebenCent, summeCent) : null
  const buchenGesperrt = gesperrt || fehltCent > 0

  function absenden(ereignis: FormEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    // Dieselbe Wache wie am Knopf: Enter im Feld schickt das Formular ab.
    if (buchenGesperrt) return
    const jetzt = leseGeldfeld(gegebenText)
    if (!jetzt.ok || (jetzt.cent !== null && jetzt.cent < 0)) {
      setGegebenFehler(GELD_SATZ)
      return
    }
    onBuchen(jetzt.cent)
  }

  return (
    <Dialog offen={offen} titel="Bezahlen" schliessbar={!laeuft} onSchliessen={onZurueck}>
      <form noValidate onSubmit={absenden} className="flex flex-col gap-4">
        <p className="text-bon font-semibold">
          Summe <Betrag cent={summeCent} />
        </p>

        <div className="flex flex-wrap gap-2">
          {gegebenVorschlaege(summeCent).map((vorschlag) => (
            <Knopf
              key={vorschlag}
              type="button"
              aria-disabled={gesperrt || undefined}
              className="min-h-touch-kasse touch-manipulation"
              onClick={() => {
                if (gesperrt) return
                // centAlsDezimal, nicht formatCent: das Feld muss parsbar bleiben.
                setGegebenText(centAlsDezimal(vorschlag))
                setGegebenFehler(null)
              }}
            >
              <Betrag cent={vorschlag} />
            </Knopf>
          ))}
        </div>

        <Geldfeld
          beschriftung="Gegeben"
          wert={gegebenText}
          fehler={gegebenFehler}
          onWert={setGegebenText}
          onFehler={setGegebenFehler}
          disabled={gesperrt}
        />

        {rueckgeld !== null && (
          <p className="text-bon">
            Rückgeld <Betrag cent={rueckgeld} />
          </p>
        )}

        {fehltCent > 0 && (
          <p id={sperrgrundId} role="status" className="text-sm text-gefahr">
            Es fehlen <Betrag cent={fehltCent} />
          </p>
        )}

        {laeuft && (
          <p role="status" className="text-text-schwach">
            {BUCHT_SATZ}
          </p>
        )}

        {/* RULING R154: auch waehrend `laeuft`, wenn die Wiederholung von HIER
            kam — sonst verschwindet der eben gedrueckte Knopf aus dem modalen
            Dialog und der Fokus faellt auf body. */}
        {(ohneAntwort || (laeuft && wiederholtImDialog)) && (
          <Hinweis
            art="fehler"
            titel={OHNE_ANTWORT_TITEL}
            aktionen={
              <Knopf
                type="button"
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  onErneutSenden()
                }}
              >
                Bon erneut senden
              </Knopf>
            }
          >
            <p>{OHNE_ANTWORT_SATZ}</p>
          </Hinweis>
        )}

        {versuch.status === 'abgelehnt' && (
          <Hinweis art="fehler" titel={ABGELEHNT_TITEL}>
            <p>{versuch.fehler.message}</p>
          </Hinweis>
        )}

        <div className="flex flex-wrap gap-2">
          {/* disabled hier ist die eine Ausnahme unter src/kasse/: „Zurueck"
              traegt nach seiner Handlung keinen Fokus, der Dialog gibt ihn an
              „Kassieren" zurueck (R14) — wie „Abbrechen" in den Verwaltermasken. */}
          <Knopf type="button" disabled={laeuft} className="min-h-touch-kasse" onClick={onZurueck}>
            Zurück
          </Knopf>
          <Knopf
            type="submit"
            betonung="haupt"
            aria-busy={laeuft || undefined}
            aria-disabled={buchenGesperrt || undefined}
            aria-describedby={fehltCent > 0 ? sperrgrundId : undefined}
            className="min-h-touch-kasse flex-1"
          >
            Buchen
          </Knopf>
        </div>
      </form>
    </Dialog>
  )
}
```

  Anmerkung zu `FormEvent`: Die React-19-Typen markieren `FormEvent` als veraltet;
  `Artikel.tsx:805` nutzt es trotzdem. Schreibt der Typprüfer eine Warnung, stattdessen
  `import type { SyntheticEvent } from 'react'` und `ereignis: SyntheticEvent<HTMLFormElement>`.
- [ ] **Schritt 3: Mutationen messen.** (a) Wache in `absenden` entfernen → Fall 4
  (`submit`) rot; (b) `aria-disabled` an den Vorschlägen entfernen → Fall 6 rot; (c)
  Effekt auf `offen` entfernen → Fall 9 rot; (d) `jetzt.cent < 0` streichen → Fall 5
  (`'-1'`) rot; (e) `noValidate` entfernen → Fall 10 rot; (f) `|| (laeuft &&
  wiederholtImDialog)` streichen → Fall 7b rot (das Attribut ist messbar, die
  Browser-Blase nicht — Handabnahme).
- [ ] **Schritt 4: Commit** `feat(kasse): payment dialog with suggestions, change and retry`.

**Abnahme:** elf Fälle rot→grün; sechs Mutationen mit roter Zahl; genau ein `disabled=`
an einem `Knopf` in der Datei (der „Zurück"); `grep -c "role=\"status\"" src/kasse/
Bezahlen.tsx` = 2.

---

## Aufgabe 9: Die Seite — Grundpfad, Erfolg, Nachladen, Sperre

**Befund** (Entwurf „Aufbau und Layout", „Der Bon-Bereich", „Buchen — die Antwort ist
eine Tatsache", „Nachladen", „Bedienung"): Die Seite lädt alles in einem `useAsync`, hält
den Bon per `useReducer` (beginnt als `null`, ein Effekt auf die Ankunft der Daten
erzeugt ihn), führt den Versuch mit seinen Übergängen, rendert die eine Statusregion als
dauerhaftes Element über dem gekeyten Bon-Bereich, setzt den Fokus nach jedem
Kennungswechsel auf „Kassieren", meldet die Navigationssperre und hört auf
`beforeunload`. Diese Aufgabe baut den Weg bis zur Bestätigung; Aufgabe 10 den Fehlerweg 1
(keine Antwort), Aufgabe 11 die Fehlerwege 2 bis 4 mit der Marke.

**Ruling R148:** (a) Der Fokus-Effekt auf `bon.id` überspringt den **ersten** Bon: Beim
Öffnen der Seite darf nichts den Fokus rauben — der Effekt merkt sich die vorige Kennung
in einer Referenz und fokussiert nur bei einem Wechsel von Kennung zu Kennung. (b) Der
Sperrsatz-Effekt setzt beim Abhängen der Seite `null` (Cleanup), sonst bliebe die Sperre
nach einem „Trotzdem verlassen" in der Shell stehen. (c) Die Statusregion ist ein
dauerhaftes `<div role="status" aria-atomic="true" aria-label="Kassenmeldung">`, die
Alert-Region ein dauerhaftes `<div role="alert" aria-label="Kassenfehler">`. **Beide
tragen einen Namen**, weil sie leer im Baum stehen: Ohne ihn ist `getByRole('status')`
mehrdeutig (die Kacheln und der Bon-Bereich halten eigene Statusregionen), und
`findByRole('alert')` fände die leere Region sofort — ein Fall, der auf einen Satz warten
soll, wäre grün, ohne ihn je gesehen zu haben. Die `Hinweis`-Kästen darin tragen **keine
eigene Rolle**
(`dringend={false}`, ohne `hoeflich`), damit keine Live-Region in einer Live-Region
entsteht. (d) Bis Aufgabe 11 gehen alle Fehler der Klasse `dauerhaft` in `abgelehnt`
(Fehlerweg 5) und alle anderen in `ohneAntwort` (Fehlerweg 1, Aufgabe 10 baut die
Anzeige) — ein Zwischenstand, der nie eine geänderte Fassung unter alter Kennung hinauslässt.
(e) Der Leerzustand heißt „Keine Artikel im Angebot" (Titel ohne Punkt) mit dem Satz des
Entwurfs; ab Verwalter mit `<Link to="/verwaltung/artikel">Zur Artikelmaske</Link>`. (f)
Ein Antworthandler wirkt nur, wenn `versuch.status === 'laeuft'` und die Bonkennung des
Auftrags zum laufenden Versuch passt; gelesen wird der Versuch über eine Referenz, weil
der Handler in einem Mikrotask nach dem Rendern läuft. Kostet, wenn falsch: ein Fokus,
der beim Öffnen springt.

**Files:**
- Create: `src/pages/Kasse.tsx`, `src/pages/Kasse.dom.test.tsx`
- Modify: `src/App.tsx:5-8,48-77` (Provider, Routen, `Start` entfällt)
- Delete: `src/pages/Start.tsx`

**Interfaces:**
- Produces: `Kasse({ client: Kassenclient })`, `ZEITGRENZE_MS = 15_000`.
- Consumes: alles aus den Aufgaben 1 bis 8; `useAsync`, `useSession`, `hatMindestensRolle`,
  `useNavigationssperre`, `Warten`, `Hinweis`, `Knopf`, `Betrag`, `Link`; `geraetezeitJetzt`,
  `rueckgeldCent`, `zuAppError`/`AppError`.

### Schritte

- [ ] **Schritt 1: RED in `src/pages/Kasse.dom.test.tsx`.** `vi.mock('../data/kasse')`;
  Rahmen mit allen drei Providern:

```tsx
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Kasse, ZEITGRENZE_MS } from './Kasse'
import { NavigationssperreKontext } from '../components/navigationssperre'
import type { Navigationssperre } from '../components/navigationssperre'
import { SitzungKontext } from '../auth/sitzungKontext'
import type { Sitzung } from '../auth/sitzungKontext'
import { kassiereBon, ladeKasse } from '../data/kasse'
import type { NutzerProfil, Rolle } from '../data/nutzerProfil'
import type { Kassenantwort, Kassenartikel, Kassendaten } from '../kasse/typen'
import { AppError } from '../lib/errors'
import type { Kassenclient } from '../lib/supabase'

vi.mock('../data/kasse')

const CLIENT = {} as Kassenclient

const PILS: Kassenartikel = {
  id: 'a-pils', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k-bier', kategorieName: 'Bier',
  kategorieSortierung: 10, menge: 12, unterMindestbestand: false, negativ: false, angeboten: true,
}
const COLA: Kassenartikel = {
  ...PILS, id: 'a-cola', bezeichnung: 'Cola', groesse: '0,33 l', kategorieId: 'k-alkfrei',
  kategorieName: 'Alkoholfrei', kategorieSortierung: 20, menge: 3, unterMindestbestand: true,
}
/** Deaktiviert: lesbar, nicht angeboten — bleibt bei einem Abgleich im Bon (Aufgabe 11). */
const ALTBIER: Kassenartikel = { ...PILS, id: 'a-altbier', bezeichnung: 'Altbier', angeboten: false }

const DATEN: Kassendaten = {
  artikel: [PILS, COLA, ALTBIER],
  preise: new Map([['a-pils', 250], ['a-cola', 100], ['a-altbier', 200]]),
  preisliste: { id: 'pl-standard', bezeichnung: 'Standardpreise' },
}

function antwortFuer(bonId: string, extra: Partial<Kassenantwort> = {}): Kassenantwort {
  return { bonId, nummer: 17, jahr: 2026, summeCent: 850, preislisteId: 'pl-standard', nachtraeglich: false, bereitsGebucht: false, ...extra }
}

function sitzungMit(profil: NutzerProfil | null): Sitzung {
  return { phase: 'bereit', profil, email: 'anna.tresen@example.org', profilFehler: null,
    anmelden: () => Promise.resolve(), abmelden: vi.fn(() => Promise.resolve()), profilNeuLaden: vi.fn() }
}

function baue(rolle: Rolle | null = 'benutzer') {
  const profil: NutzerProfil | null = rolle === null ? null : { id: 'p-anna', anzeigename: 'Anna', rolle, aktiv: true }
  const sperre: Navigationssperre = { sperrsatz: null, setzeSperrsatz: vi.fn() }
  const ergebnis = render(
    <NavigationssperreKontext.Provider value={sperre}>
      <SitzungKontext.Provider value={sitzungMit(profil)}>
        <MemoryRouter>
          <Kasse client={CLIENT} />
        </MemoryRouter>
      </SitzungKontext.Provider>
    </NavigationssperreKontext.Provider>,
  )
  return { ...ergebnis, sperre }
}

/**
 * Bereichsweise suchen, IMMER. Sobald der Bon eine Pils-Position traegt,
 * heissen drei Zeilenknoepfe „Pils 0,5 l, eine weniger" und so weiter (R146) —
 * eine Abfrage nach /^Pils/ ueber den ganzen Baum ist ab dem ersten Antippen
 * vierdeutig. Ebenso stehen mehrere Live-Regionen nebeneinander (die zwei der
 * Seite, der Nachladesatz der Kacheln, der Sperrgrund im Bon-Bereich).
 */
const kacheln = () => within(screen.getByRole('region', { name: 'Artikel' }))
const bonbereich = () => within(screen.getByRole('region', { name: 'Offener Bon' }))
const meldung = () => screen.getByRole('status', { name: 'Kassenmeldung' })
const alarm = () => screen.getByRole('status', { name: 'Kassenfehler' })

/** Wartet, bis die Kacheln stehen — das erste Laden ist durch. */
async function warteAufKacheln() {
  await screen.findByText('Pils')
}

/** 3 x Pils + 1 x Cola = 8,50 € — das Abnahmedrehbuch. */
async function fuelleBon() {
  await warteAufKacheln()
  const pils = kacheln().getByRole('button', { name: /^Pils/ })
  fireEvent.click(pils); fireEvent.click(pils); fireEvent.click(pils)
  fireEvent.click(kacheln().getByRole('tab', { name: 'Alkoholfrei' }))
  fireEvent.click(kacheln().getByRole('button', { name: /^Cola/ }))
}

async function oeffneBezahlen() {
  fireEvent.click(screen.getByRole('button', { name: 'Kassieren' }))
  return await screen.findByRole('dialog')
}

function bezahlenKnopf(name: string) {
  return within(screen.getByRole('dialog')).getByRole('button', { name })
}

beforeEach(() => {
  vi.resetAllMocks()
  // FRISCHES OBJEKT JE AUFRUF, nicht mockResolvedValue(DATEN). Der
  // Ankunftseffekt der Seite haengt allein an `zustand.daten` und vergleicht
  // per Object.is; dieselbe Referenz zweimal hiesse: der Effekt laeuft beim
  // Nachladen GAR NICHT. Faelle, die eine Ankunft messen, waeren dann leer
  // gruen (Fall 37) oder rot gegen richtigen Code (Fall 38). In der Anwendung
  // stellt sich die Frage nicht — ladeKasse baut je Aufruf ein neues Objekt.
  vi.mocked(ladeKasse).mockImplementation(() => Promise.resolve({ ...DATEN }))
  vi.mocked(kassiereBon).mockImplementation(async (_client, auftrag) => antwortFuer(auftrag.bonId))
})
```

  Die Fälle dieser Aufgabe:
  1. **Laden:** vor der Ankunft steht „Die Kasse wird geladen …" (`aria-busy`), kein
     Bon-Bereich (`queryByRole('region', { name: 'Offener Bon' })` null); nach der
     Ankunft Banner „Standardpreise", Kacheln, Bon-Bereich mit „Noch keine Position.
     Artikel antippen."; `ladeKasse` genau einmal mit `CLIENT`.
  2. **Ladefehler:** `ladeKasse` lehnt mit `AppError('Keine Verbindung …', { klasse:
     'netz' })` ab → Kasten mit dem Satz und „Erneut versuchen"; kein „Kasse neu laden"
     im Baum; kein Bon-Bereich; Klick auf „Erneut versuchen" → `ladeKasse` zweimal.
  3. **Leerzustand je Rolle:** `DATEN` mit nur `ALTBIER` → Titel „Keine Artikel im Angebot"
     und Satz „Es gibt keine aktiven Artikel in einer aktiven Kategorie."; als Verwalter
     ein Link „Zur Artikelmaske" (`href` `/verwaltung/artikel`), als Benutzer nicht; der
     Bon-Bereich steht trotzdem (Bon existiert).
  4. **Erster Bon ohne Fokusraub:** nach dem Laden ist `document.activeElement` **nicht**
     „Kassieren" (`document.body`).
  5. **Der Bon füllt sich:** `fuelleBon()` → Zeile „Pils 0,5 l" mit „3 ×", Zeile „Cola 0,33
     l", Summe `8,50\s€`; „Kassieren" ohne `aria-disabled`.
  6. **Buchung — der Spion:** `fuelleBon`, `oeffneBezahlen`, `'10,00'` ins Feld „Gegeben",
     Klick auf „Buchen" → `kassiereBon` einmal mit `(CLIENT, auftrag, signal)`: `auftrag.positionen`
     `toEqual([{ artikelId: 'a-pils', menge: 3 }, { artikelId: 'a-cola', menge: 1 }])`,
     `erwarteteSummeCent 850`, `preislisteId 'pl-standard'`, `bonId` eine UUID,
     `kassiertAm` ein ISO-Zeitstempel (`/^\d{4}-\d{2}-\d{2}T/`), `signal` eine
     `AbortSignal`-Instanz mit `aborted === false`; `ZEITGRENZE_MS === 15_000`.
  7. **Erfolg:** danach Bestätigung in der Statusregion (`getByRole('status')`-Elemente:
     eines enthält `Bon 17/2026 gebucht: 8,50\s€. Gegeben 10,00\s€, Rückgeld 1,50\s€.`);
     der Dialog ist zu; der Bon-Bereich zeigt den Leersatz; `ladeKasse` **zweimal** (das
     Nachladen), die Kacheln standen dabei (kein „Die Kasse wird geladen …"); `await
     waitFor(() => expect(document.activeElement).toBe(getByRole('button', { name:
     'Kassieren' })))`; `sperre.setzeSperrsatz` zuletzt mit `null`.
  8. **Passend ohne Gegeben:** leeres Feld, „Buchen" → Bestätigung ohne „Gegeben"
     (`queryByText(/Gegeben/)` null in der Statusregion).
  9. **`bereits_gebucht`:** Antwort mit `bereitsGebucht: true, nummer: 16, summeCent: 700`
     → Bestätigung nennt `16/2026` und `7,00\s€` (die Zahlen des Servers), Bon neu.
  10. **`nachtraeglich`:** zusätzlicher Satz „Der Verkaufszeitpunkt liegt in einem
      abgeschlossenen Zeitraum; der Bon ist als nachträglich gekennzeichnet."
  11. **Die Bestätigung bleibt bis zum nächsten Antippen:** nach dem Erfolg Klick auf Pils
      → Bestätigung weg.
  12. **Während des Buchens:** `kassiereBon` hängt (`mockReturnValue(new Promise(() =>
      {}))`) → im Dialog „Buchen" `aria-busy="true"`, „Zurück" `disabled`, Geldfeld
      `disabled`; Kacheln `aria-disabled="true"`, **alle** Mengenfelder `disabled`
      (`screen.getAllByLabelText('Menge')` — der Bon trägt zwei Zeilen, eine Einzelabfrage
      würfe); `sperre.setzeSperrsatz` zuletzt mit „Der Bon wurde abgeschickt, es kam aber keine
      Antwort. Bitte erneut senden — es wird nichts doppelt gebucht."; ein
      `beforeunload`-Ereignis (`new Event('beforeunload', { cancelable: true })`,
      `window.dispatchEvent`) ist danach `defaultPrevented`; **vorher** (in `ruhe`) nicht.
  13. **Dialog schließt während des Buchens** (Close-Watcher): `kassiereBon` hängt mit von
      Hand auflösbarem `resolve`; `act(() => dialog.close())` (die Nachrüstung feuert
      `close`) → der Dialog ist zu, die Statusregion zeigt „Der Bon wird gebucht …";
      dann `resolve(antwort)` → Bestätigung, neuer Bon, Fokus auf „Kassieren".
  14. **Abgelehnt (Fehlerweg 5, Vorstufe):** `kassiereBon` lehnt mit `AppError('Der Auftrag
      ist leer.', { klasse: 'dauerhaft', code: 'SK014' })` ab → im offenen Dialog der
      Kasten „Buchung abgelehnt" mit dem Satz, „Buchen" frei; „Zurück" → Dialog zu, der
      Satz steht als `role="alert"`-Inhalt über dem Bon; Klick auf eine Kachel → Alert
      weg (`ruhe`); der Bon behält seine Kennung (zweiter Buchungsversuch ruft mit
      **derselben** `bonId`).
  15. **„Kasse neu laden":** Der zweite `ladeKasse`-Aufruf hängt an einem von Hand
      auflösbaren Promise (`mockReturnValueOnce(new Promise((res) => { aufloesen = res }))`),
      damit das Fenster sicher offen steht. Klick → zweiter Aufruf, Knopf `aria-busy="true"`;
      **zweiter Klick währenddessen** → weiterhin zwei Aufrufe; `aufloesen({ ...DATEN })`
      → `aria-busy` weg, und es bleibt bei zwei (die Wache verwirft den Klick, sie merkt
      ihn nicht vor). Im Ladefehler ist der Knopf nicht im Baum.
  16. **Nachladen fasst den Bon nicht an:** Bon mit 3 × Pils, „Kasse neu laden" mit neuen
      Daten (`preise` Pils 300) → die Zeile zeigt weiter `2,50\s€`, die Kachel `3,00\s€`.
  17. **Gescheitertes Nachladen:** zweiter `ladeKasse`-Aufruf lehnt ab → Fehlerkasten mit
      „Erneut versuchen", der Bon-Bereich steht daneben, „Kassieren" frei; Buchen ruft
      mit `preislisteId 'pl-standard'` (die eingefrorene).
  18. **Reiterwahl nach Nachladen ohne die Kategorie:** „Alkoholfrei" wählen, Nachladen
      mit Daten ohne Cola → „Bier" ist gewählt.
  19. **Abhängen räumt die Sperre:** `unmount()` während `laeuft` → `setzeSperrsatz`
      zuletzt mit `null`.
  20. **Antwort außerhalb `laeuft`:** kein `it` — siehe Aufgabe 10, Fall 26 (begründet
      ausgelassen; die Kennungsprüfung im Handler bleibt eine benannte Mutation).
- [ ] **Schritt 2: GREEN — `src/pages/Kasse.tsx`.**

```tsx
import { useEffect, useReducer, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Betrag } from '../components/Betrag'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { useNavigationssperre } from '../components/navigationssperre'
import { Warten } from '../components/Warten'
import { kassiereBon, ladeKasse } from '../data/kasse'
import { Bezahlen } from '../kasse/Bezahlen'
import { Bonbereich } from '../kasse/Bonbereich'
import { Kacheln } from '../kasse/Kacheln'
import { bonReducer, summeCent } from '../kasse/bonReducer'
import {
  ABGELEHNT_TITEL,
  BUCHT_SATZ,
  KEINE_KACHEL_SATZ,
  KEINE_KACHEL_TITEL,
  LADEFEHLER_TITEL,
  LADEN_SATZ,
  NACHTRAEGLICH_SATZ,
  OHNE_ANTWORT_SATZ,
} from '../kasse/saetze'
import type { Auftrag, Kassenantwort, Kassenartikel, Versuch } from '../kasse/typen'
import { geraetezeitJetzt } from '../lib/datetime'
import { zuAppError } from '../lib/errors'
import { rueckgeldCent } from '../lib/money'
import type { Kassenclient } from '../lib/supabase'
import { useAsync } from '../lib/useAsync'

/**
 * Die Kasse (Etappe 5, F-10 bis F-12, F-15 Basis, F-16).
 *
 * ARCHITEKTUR (Entwurf, Entscheidung „Reiner Bon-Kern plus useAsync"): alles
 * in EINEM useAsync, der Bon per useReducer ueber reine Funktionen, Artikel
 * und Preise als Props an die Kacheln. Kein Store, kein Context fuer Daten —
 * der eine Kontext, die Navigationssperre, traegt einen Satz.
 *
 * DIE KENNUNG BLEIBT STABIL (Gegenstueck zu Ruling R38/R43 der Zaehlmaske):
 * kassieren bucht absolut; eine neue Kennung nach verlorener Antwort ergaebe
 * einen zweiten Bon. Deshalb friert „Buchen" den ganzen Auftrag ein, und der
 * Bon ist gesperrt, solange ein Versuch laeuft oder ohne Antwort ist.
 *
 * DIE ANTWORT IST EINE TATSACHE: Ein Erfolg, der eintrifft, nachdem der
 * Browser den Dialog wider das Veto geschlossen hat (Close-Watcher, R30), wird
 * verarbeitet — der Handler haengt am Versuch der Seite, nicht am Dialog, und
 * verwirft nur, was nicht zum laufenden Versuch gehoert (Ruling R148 f).
 *
 * DIE ZEITGRENZE IST PFLICHT: Ein Browser bricht einen haengenden fetch nicht
 * von selbst ab (Kopf von nutzerProfil.ts); ohne sie stuende die Kasse fuer
 * immer in `laeuft`, ohne „Bon erneut senden", mit Neuladen als einzigem
 * Ausweg — auf dem Weg in die Doppelbuchung. Jeder Versuch zieht ein
 * FRISCHES Signal; das Signal gehoert nicht zum Auftrag.
 */
export const ZEITGRENZE_MS = 15_000

interface Bestaetigung {
  antwort: Kassenantwort
  gegebenCent: number | null
}

export function Kasse({ client }: { client: Kassenclient }) {
  const { profil } = useSession()
  const { setzeSperrsatz } = useNavigationssperre()
  const zustand = useAsync(() => ladeKasse(client), [client])
  const [bon, dispatch] = useReducer(bonReducer, null)
  const [versuch, setVersuch] = useState<Versuch>({ status: 'ruhe' })
  const [bezahlenOffen, setBezahlenOffen] = useState(false)
  const [bestaetigung, setBestaetigung] = useState<Bestaetigung | null>(null)
  const kassierenRef = useRef<HTMLButtonElement>(null)

  // Referenzen fuer die Antworthandler, die in einem Mikrotask NACH dem
  // Rendern laufen und sonst den Versuch vom Klickzeitpunkt saehen.
  const versuchRef = useRef(versuch)
  versuchRef.current = versuch
  const bonRef = useRef(bon)
  bonRef.current = bon
  const datenRef = useRef(zustand.daten)
  datenRef.current = zustand.daten

  const daten = zustand.daten
  const gesperrt = versuch.status === 'laeuft' || versuch.status === 'ohneAntwort'
  const darfVerwalten = hatMindestensRolle(profil?.rolle, 'verwalter')

  // DER BON BEGINNT ALS null. Der Effekt haengt ALLEIN an zustand.daten und
  // liest den Bon ueber die Referenz (Muster useAsync): Bei jeder Ankunft
  // genau eines — kein Bon -> neuerBon. (Aufgabe 11 haengt hier die Marke an.)
  useEffect(() => {
    if (daten === null) return
    if (bonRef.current === null) {
      dispatch({ typ: 'neuerBon', preislisteId: daten.preisliste.id })
    }
  }, [daten])

  // RULING R148 (a): Fokus auf „Kassieren" nach jedem KENNUNGSWECHSEL, nicht
  // beim ersten Bon — beim Oeffnen der Seite raubt nichts den Fokus. Im Effekt
  // und nicht synchron im Antworthandler: wegen key={bon.id} zeigte
  // kassierenRef dort noch auf den abgehaengten Knoten.
  const bonId = bon === null ? null : bon.id
  const vorigeBonId = useRef<string | null>(null)
  useEffect(() => {
    const vorher = vorigeBonId.current
    vorigeBonId.current = bonId
    if (bonId === null || vorher === null) return
    kassierenRef.current?.focus()
  }, [bonId])

  // RULING R148 (b): die Navigationssperre, solange der Bon serverseitig
  // gebucht sein kann; beim Abhaengen wieder frei.
  //
  // WACHENFORM, nicht Ternaerform. `setzeSperrsatz(gesperrt ? SATZ : null)`
  // mit derselben Aufraeumfunktion riefe bei JEDEM Wechsel zweimal mit null —
  // erst das Cleanup des alten Laufs, dann der Rumpf des neuen; React fuehrt
  // beide im selben Commit nacheinander aus. Produktiv folgenlos (zweimal
  // derselbe Wert), aber jede Zusicherung ueber die Aufrufe waere dann
  // unlesbar. So ergibt ein voller Bon genau zwei Aufrufe: [Satz] beim
  // Sperren, [null] beim Entsperren oder beim Abhaengen.
  useEffect(() => {
    if (!gesperrt) return
    setzeSperrsatz(OHNE_ANTWORT_SATZ)
    return () => setzeSperrsatz(null)
  }, [gesperrt, setzeSperrsatz])

  // beforeunload fuer dieselben Zustaende: der Browser fragt nach. Was
  // trotzdem geht (Absturz, Schliessen wider die Rueckfrage, der
  // Zurueck-Knopf des Browsers), ist die benannte Restluecke des Entwurfs.
  useEffect(() => {
    if (!gesperrt) return
    function warnen(ereignis: BeforeUnloadEvent) {
      ereignis.preventDefault()
    }
    window.addEventListener('beforeunload', warnen)
    return () => window.removeEventListener('beforeunload', warnen)
  }, [gesperrt])

  const neuLaden = zustand.neuLaden

  // Die beiden Antworthandler sind gewoehnliche Funktionen, kein useCallback:
  // Sie lesen den Versuch ueber versuchRef und werden nur aus starteVersuch
  // gerufen — die Identitaet spielt keine Rolle, und Setter aus useState und
  // useReducer sind stabil.
  function verarbeiteAntwort(auftrag: Auftrag, antwort: Kassenantwort, gegebenCent: number | null) {
    const laufend = versuchRef.current
    if (laufend.status !== 'laeuft' || laufend.auftrag.bonId !== auftrag.bonId) {
      // Ruling R101: kein stiller Rueckweg. Konstruktiv unerreichbar, solange
      // der Bon waehrend eines Versuchs gesperrt ist — das Netz bleibt (R89).
      console.warn('Antwort auf einen Bon, fuer den kein Versuch laeuft — verworfen.', antwort)
      return
    }
    setVersuch({ status: 'ruhe' })
    setBezahlenOffen(false)
    setBestaetigung({ antwort, gegebenCent })
    // Die Listenkennung des NEUEN Bons kommt aus der Datenlast (Entwurf, „Der
    // Bon-Kern"), nicht aus dem gerade gebuchten Bon: Wechselt die Standardliste
    // zwischen zwei Bons, buchte der Folgebon sonst gegen eine veraltete
    // Behauptung und finge sich ein vermeidbares SK013. Der Rueckfall greift
    // nur, wenn gerade kein Datenstand vorliegt (gescheitertes Nachladen).
    dispatch({
      typ: 'neuerBon',
      preislisteId: datenRef.current?.preisliste.id ?? auftrag.preislisteId,
    })
    // Die Kacheln bleiben stehen (R85); der Bestand kommt frisch.
    neuLaden()
  }

  function verarbeiteFehler(auftrag: Auftrag, roh: unknown) {
    const laufend = versuchRef.current
    if (laufend.status !== 'laeuft' || laufend.auftrag.bonId !== auftrag.bonId) {
      console.warn('Fehler zu einem Bon, fuer den kein Versuch laeuft — verworfen.', roh)
      return
    }
    // kassiereBon wirft immer einen AppError; zuAppError ist der Gurt (R25:
    // ein AppError geht unveraendert durch).
    const fehler = zuAppError(roh)
    const { gegebenCent } = laufend
    // Fehlerweg 1: keine Antwort (netz, auth) — und SK017, der trotz Antwort
    // sagt „der Bon ist da, er war nur nicht lesbar".
    if (fehler.klasse !== 'dauerhaft' || fehler.code === 'SK017') {
      setVersuch({ status: 'ohneAntwort', auftrag, gegebenCent, fehler })
      return
    }
    // Fehlerweg 5: gepruefte Ablehnung mit Satz. (Aufgabe 11 stellt die
    // Fehlerwege 2 bis 4 hier davor.)
    setVersuch({ status: 'abgelehnt', fehler })
  }

  function starteVersuch(auftrag: Auftrag, gegebenCent: number | null) {
    setVersuch({ status: 'laeuft', auftrag, gegebenCent })
    const signal = AbortSignal.timeout(ZEITGRENZE_MS)
    kassiereBon(client, auftrag, signal).then(
      (antwort) => verarbeiteAntwort(auftrag, antwort, gegebenCent),
      (fehler: unknown) => verarbeiteFehler(auftrag, fehler),
    )
  }

  // Jede Aenderung am Bon aus `abgelehnt` heraus setzt `ruhe` (Fehlerweg 5).
  function ruheWennAbgelehnt() {
    if (versuch.status === 'abgelehnt') setVersuch({ status: 'ruhe' })
  }

  function beiAntippen(artikel: Kassenartikel, preisCent: number) {
    if (gesperrt || bon === null) return
    ruheWennAbgelehnt()
    setBestaetigung(null)
    dispatch({ typ: 'hinzufuegen', artikel, preisCent })
  }

  function bonHandler(typ: 'erhoehen' | 'verringern' | 'entfernen') {
    return (artikelId: string) => {
      if (gesperrt) return
      ruheWennAbgelehnt()
      dispatch({ typ, artikelId })
    }
  }

  function beiMengeSetzen(artikelId: string, menge: number) {
    if (gesperrt) return
    ruheWennAbgelehnt()
    dispatch({ typ: 'mengeSetzen', artikelId, menge })
  }

  function beiKassieren() {
    if (gesperrt || bon === null || bon.positionen.length === 0) return
    ruheWennAbgelehnt()
    setBezahlenOffen(true)
  }

  function beiVerwerfen() {
    if (gesperrt || bon === null) return
    setVersuch({ status: 'ruhe' })
    dispatch({ typ: 'verwerfen' })
  }

  function beiBuchen(gegebenCent: number | null) {
    if (gesperrt || bon === null || bon.positionen.length === 0) return
    // Der Auftrag wird HIER eingefroren — Kennung, Positionen, die Geraetezeit
    // EINMAL gezogen, die Listenkennung aus dem Bon, die angezeigte Summe als
    // Behauptung (F-45). Eine Wiederholung gibt genau dieses Objekt wieder.
    const auftrag: Auftrag = {
      bonId: bon.id,
      positionen: bon.positionen.map((p) => ({ artikelId: p.artikelId, menge: p.menge })),
      kassiertAm: geraetezeitJetzt(),
      preislisteId: bon.preislisteId,
      erwarteteSummeCent: summeCent(bon),
    }
    starteVersuch(auftrag, gegebenCent)
  }

  function beiErneutSenden() {
    // Aufgabe 10 fuellt diesen Weg (Fehlerweg 1).
    if (versuch.status !== 'ohneAntwort') return
    starteVersuch(versuch.auftrag, versuch.gegebenCent)
  }

  // onSchliessen des Dialogs: der Dialog folgt der Wirklichkeit (Close-Watcher),
  // der Versuch bleibt, wie er ist.
  function beiZurueck() {
    setBezahlenOffen(false)
  }

  function beiNeuLaden() {
    // Ruling R85: Gurt, die Sperre sitzt in useAsync (R127).
    if (zustand.laedtNach) return
    neuLaden()
  }

  const angebotene = daten === null ? [] : daten.artikel.filter((a) => a.angeboten)

  // Die EINE Statusregion: genau einer von vier Inhalten (Entwurf, „Der
  // Bon-Bereich"). Aufgabe 10 stellt den Sperrhinweis, Aufgabe 11 die Warnung
  // davor.
  let statusInhalt: ReactNode = null
  if (versuch.status === 'laeuft' && !bezahlenOffen) {
    statusInhalt = <p className="text-text-schwach">{BUCHT_SATZ}</p>
  } else if (bestaetigung !== null) {
    const { antwort, gegebenCent } = bestaetigung
    statusInhalt = (
      <Hinweis art="info" dringend={false} titel="Bon gebucht">
        <p>
          Bon {antwort.nummer}/{antwort.jahr} gebucht: <Betrag cent={antwort.summeCent} />.
          {gegebenCent !== null && (
            <>
              {' '}
              Gegeben <Betrag cent={gegebenCent} />, Rückgeld{' '}
              <Betrag cent={rueckgeldCent(gegebenCent, antwort.summeCent)} />.
            </>
          )}
        </p>
        {antwort.nachtraeglich && <p>{NACHTRAEGLICH_SATZ}</p>}
      </Hinweis>
    )
  }

  const alertInhalt =
    versuch.status === 'abgelehnt' && !bezahlenOffen ? (
      <Hinweis art="fehler" dringend={false} titel={ABGELEHNT_TITEL}>
        <p>{versuch.fehler.message}</p>
      </Hinweis>
    ) : null

  return (
    <div className="flex min-h-0 flex-1 flex-col md:flex-row">
      <section aria-label="Artikel" className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold tracking-tight">Kasse</h2>
          {zustand.phase !== 'fehler' && (
            <Knopf aria-busy={zustand.laedtNach || undefined} onClick={beiNeuLaden}>
              Kasse neu laden
            </Knopf>
          )}
        </div>

        {daten !== null && <p className="text-sm text-text-schwach">Preisliste: {daten.preisliste.bezeichnung}</p>}

        {zustand.phase === 'laedt' && <Warten text={LADEN_SATZ} />}

        {zustand.phase === 'fehler' && (
          <Hinweis art="fehler" titel={LADEFEHLER_TITEL} aktionen={<Knopf onClick={neuLaden}>Erneut versuchen</Knopf>}>
            <p>{zustand.fehler.message}</p>
          </Hinweis>
        )}

        {daten !== null && angebotene.length === 0 && (
          <Hinweis titel={KEINE_KACHEL_TITEL}>
            <p>{KEINE_KACHEL_SATZ}</p>
            {darfVerwalten && <Link to="/verwaltung/artikel">Zur Artikelmaske</Link>}
          </Hinweis>
        )}

        {daten !== null && angebotene.length > 0 && (
          <Kacheln artikel={angebotene} preise={daten.preise} laedtNach={zustand.laedtNach} gesperrt={gesperrt} onAntippen={beiAntippen} />
        )}
      </section>

      {bon !== null && (
        <aside className="flex min-h-0 flex-col gap-3 border-t border-rand p-4 md:w-1/3 md:border-t-0 md:border-l">
          {/* RULING R148 (c): dauerhafte, BENANNTE Live-Regionen; die Kaesten darin
              ohne eigene Rolle. Eine Region, die mit ihrem Text entsteht,
              verschluckt ihre Ansage (R37) — deshalb stehen sie dauerhaft. Und
              weil sie dauerhaft und meist leer sind, brauchen sie einen Namen:
              sonst ist jede Abfrage nach der Rolle mehrdeutig, und ein Warten
              auf eine Meldung endet sofort an der leeren Region. */}
          <div role="status" aria-atomic="true" aria-label="Kassenmeldung">{statusInhalt}</div>
          <div role="alert" aria-label="Kassenfehler">{alertInhalt}</div>
          <Bonbereich
            key={bon.id}
            bon={bon}
            gesperrt={gesperrt}
            kassierenSperrgrund={null}
            kassierenRef={kassierenRef}
            onErhoehen={bonHandler('erhoehen')}
            onVerringern={bonHandler('verringern')}
            onEntfernen={bonHandler('entfernen')}
            onMengeSetzen={beiMengeSetzen}
            onKassieren={beiKassieren}
            onVerwerfen={beiVerwerfen}
          />
        </aside>
      )}

      <Bezahlen
        offen={bezahlenOffen}
        summeCent={bon === null ? 0 : summeCent(bon)}
        versuch={versuch}
        wiederholtImDialog={wiederholtAus === 'dialog'}
        onBuchen={beiBuchen}
        onErneutSenden={beiErneutSenden}
        onZurueck={beiZurueck}
      />
    </div>
  )
}
```

  Wenn oxlint `react-hooks/exhaustive-deps` an den Effekten anschlägt: der Bon-Effekt
  hängt bewusst allein an `daten` (Kommentar wie in `useAsync.ts:246-248`,
  `oxlint-disable-next-line`).
- [ ] **Schritt 3: `App.tsx`.** `import { NavigationssperreProvider } from
  './components/Navigationssperre'`, `import { Kasse } from './pages/Kasse'`; der
  `Start`-Import entfällt; um `<Routes>` der Provider; die Kasse als eigene
  Layout-Route:

```tsx
<BrowserRouter>
  <NavigationssperreProvider>
    <Routes>
      <Route path="/anmelden" element={<Login />} />
      <Route element={<RequireAuth />}>
        <Route element={<Shell breit />}>
          <Route path="/" element={<Kasse client={supabase} />} />
        </Route>
        <Route element={<Shell />}>
          <Route path="/bestand" element={<Bestand client={supabase} />} />
          <Route element={<RequireRolle mindestens="verwalter" />}>
            {/* die vier Verwaltungsrouten wie bisher */}
          </Route>
          <Route path="*" element={<NichtGefunden />} />
        </Route>
      </Route>
    </Routes>
  </NavigationssperreProvider>
</BrowserRouter>
```

  Kopfkommentar: „Etappe 5 — die Kasse ist die Startseite" statt „Etappe 4"; Punkt 4:
  „Die Kasse hängt unter `<Shell breit />` (eigene Scrollflächen), alle anderen Seiten
  unter `<Shell />`; der NavigationssperreProvider liegt innerhalb des Routers, weil die
  Shell in der Rückfrage navigiert." `git rm src/pages/Start.tsx`. `npm run build` muss
  durchlaufen (der Rauchtest lädt die Live-Site lesend; `/` liegt hinter der Anmeldung).
- [ ] **Schritt 4: Mutationen messen.** (a) `vorher === null` im Fokus-Effekt streichen →
  Fall 4 rot; (b) Cleanup des Sperrsatz-Effekts entfernen → Fall 19 rot; (c) in
  `verarbeiteAntwort` oder `verarbeiteFehler` die Wache `laufend.status !== 'laeuft' ||
  laufend.auftrag.bonId !== auftrag.bonId` entfernen → **kein Fall rot, und auch später
  keiner**: Der Zustand ist konstruktiv unerreichbar, weil der Bon während eines Versuchs
  gesperrt ist und ein Promise genau eine Antwort liefert. Die Wache bleibt als Netz (R89)
  mit `console.warn` (R101); Aufgabe 10, Fall 26 schreibt dieselbe Begründung aus, und
  Aufgabe 10 Mutation (d) misst die **andere** Wache (`antwort.bonId !== auftrag.bonId`).
  Im Bericht genau so, ohne Verweis auf einen Nachweis, den es nicht gibt; (d) `neuLaden()` nach dem Erfolg
  entfernen → Fall 7 rot (zweiter `ladeKasse`); (e) `preventDefault` in `warnen`
  entfernen → Fall 12 rot; (f) `setBestaetigung(null)` in `beiAntippen` entfernen → Fall
  11 rot; (g) die Wache `if (zustand.laedtNach) return` in `beiNeuLaden` streichen → Fall
  15 rot (der dritte Aufruf geht hinaus, sobald `useAsync` das vorgemerkte Nachladen
  einlöst).
- [ ] **Schritt 5: Commits** `feat(kasse): till page with booking, confirmation and reload`,
  `feat(app): till is the start page under a wide shell` (App, Start entfernt).
  `npm run typecheck && npm run lint && npm test` grün (allein in der Welle).

**Abnahme:** 19 Fälle rot→grün (Fall 20 ist begründet ausgelassen); sieben Mutationen,
davon sechs mit roter Zahl und (c) ausdrücklich als unmessbar benannt; `src/pages/Start.tsx` weg, `grep -rn "Start'" src` leer;
`npm run build` grün.

---

## Aufgabe 10: Die Seite — Fehlerweg 1, „keine Antwort"

**Befund** (Entwurf „Die fünf Fehlerwege", 1; „Übergänge"): Bleibt eine Antwort aus
(Klasse `netz`/`auth`, Abbruch durch die Zeitgrenze, SK017), ist der Bon gesperrt, bis
eine Antwort da ist. Der Sperrhinweis über dem Bon trägt Titel und Satz und — nur wenn
der Dialog zu ist — die Knöpfe „Bon erneut senden" und „Bon verwerfen"; so steht in
jedem Zustand genau **ein** Knopf „Bon erneut senden" im Baum. „Bon erneut senden" bucht
direkt mit demselben Auftrag, demselben `gegebenCent` und einem frischen Signal; „Bon
verwerfen" öffnet die zweite Rückfrage.

**Ruling R149:** Läuft die Wiederholung **aus dem Sperrhinweis**, bleibt der Sperrhinweis
stehen und sein Knopf trägt `aria-busy` — er hat Vorrang vor „Der Bon wird gebucht …"
(die Vier-Inhalte-Regel gilt dem Erstversuch mit geschlossenem Dialog). Grund: Der Knopf,
der geklickt wurde, muss im Baum bleiben und den Zustand ansagen (R84/R87); ersetzte ihn
der Satz, fiele der Fokus auf `body`. Die Seite hält dafür `wiederholtAus` mit den Werten
`'hinweis'`, `'dialog'` und `null` (gesetzt beim Klick, `null` bei jeder Antwort) und
reicht `wiederholtImDialog` an `Bezahlen` (R154, Aufgabe 8) — dieselbe Überlegung gilt
für den Knopf im Dialog. Eine Antwort mit **fremder Kennung**
(`antwort.bonId !== auftrag.bonId`) ist unklar — gebucht oder nicht — und wird wie „keine
Antwort" behandelt: `console.warn` und `ohneAntwort` mit dem Satz `FREMDE_KENNUNG_SATZ`.
Kostet, wenn falsch: ein Zustandsfeld mehr.

**Files:**
- Modify: `src/pages/Kasse.tsx` (Handler, Statusregion, zweite Rückfrage),
  `src/pages/Kasse.dom.test.tsx` (Fälle 20 bis 31)

**Interfaces:**
- Consumes: `OHNE_ANTWORT_TITEL`, `OHNE_ANTWORT_SATZ`, `FREMDE_KENNUNG_SATZ`,
  `VERWERFEN_TITEL`, `VERWERFEN_GEBUCHT_SATZ` aus `../kasse/saetze`; `Dialog`; `AppError`.

### Schritte

- [ ] **Schritt 1: RED — die Fälle 20 bis 31** in `Kasse.dom.test.tsx`, mit `NETZ = new
  AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', { klasse:
  'netz', status: 0 })`:
  20. **Keine Antwort, Dialog offen:** `kassiereBon` lehnt mit `NETZ` ab → im Dialog der
      Kasten „Keine Antwort vom Server" mit „Bon erneut senden"; über dem Bon der
      Sperrhinweis mit Titel und Satz, aber **ohne** Knöpfe: `getAllByRole('button', {
      name: 'Bon erneut senden' })` hat Länge 1; Kacheln `aria-disabled`, alle
      Mengenfelder `disabled` (`getAllByLabelText('Menge')`); `setzeSperrsatz` zuletzt mit
      dem Satz.
  21. **„Zurück" schließt nur den Dialog:** danach trägt der Sperrhinweis die Knöpfe „Bon
      erneut senden" und „Bon verwerfen"; weiter genau ein „Bon erneut senden" im Baum;
      der Bon bleibt gesperrt (Kachelklick ohne Wirkung).
  22. **„Bon erneut senden" aus dem Sperrhinweis:** zweiter `kassiereBon`-Aufruf mit
      **derselben** `bonId`, **demselben** `kassiertAm`, denselben Positionen und einem
      **anderen** Signal (`calls[1][2] !== calls[0][2]`, beide `aborted === false`);
      währenddessen (Aufruf hängt) trägt „Bon erneut senden" `aria-busy="true"` und „Bon
      verwerfen" `aria-disabled="true"`, der Sperrhinweis steht (kein „Der Bon wird gebucht
      …" in der Statusregion); Klick auf „Bon verwerfen" jetzt → keine Rückfrage.
  23. **Bestätigung nach der Wiederholung trägt das Gegeben des ersten Versuchs:** erster
      Versuch mit `'10,00'` scheitert (NETZ), „Zurück", „Bon erneut senden" mit Erfolg →
      `Rückgeld 1,50\s€` in der Bestätigung, neuer Bon, `document.activeElement` ist
      „Kassieren" (der Sperrhinweis-Knopf ist weg), `setzeSperrsatz` zuletzt `null`.
  24. **„Bon erneut senden" aus dem Dialog:** im offenen Dialog klicken → zweiter Aufruf
      mit derselben Kennung; der Fehlerkasten **bleibt** stehen (R154), sein Knopf trägt
      `aria-busy="true"`, und `document.activeElement` ist weiterhin dieser Knopf — der
      Fokus fällt nicht auf `body`; „Buchen" trägt `aria-busy`; Erfolg → Dialog zu,
      Bestätigung, Fokus auf „Kassieren".
  25. **Bon verwerfen mit zweiter Rückfrage:** nach „Zurück" Klick auf „Bon verwerfen" →
      `getByRole('dialog')` mit Titel „Bon verwerfen?" und Satz „Der Bon ist
      möglicherweise schon gebucht. Verwerfen heißt: nicht noch einmal erfassen.";
      „Zurück" darin → nichts passiert (Sperre bleibt); „Ja, verwerfen" → neuer leerer
      Bon, Sperre weg, Fokus auf „Kassieren", `setzeSperrsatz` zuletzt `null`.
  26. **Antwort außerhalb `laeuft` — begründet ausgelassen.** In `ohneAntwort` gibt es
      keinen offenen Aufruf mehr (der erste hat abgelehnt), in `laeuft` ist „Bon
      verwerfen" gesperrt, und ein Promise liefert genau eine Antwort: Der Zustand
      „Antwort trifft ein, während kein Versuch läuft" ist konstruktiv unerreichbar. Die
      Wache im Handler bleibt als Netz (R89) mit dem Kommentar „konstruktiv unerreichbar"
      und ist die benannte Mutation c aus Aufgabe 9 — kein `it` dafür.
  27. **SK017 wie keine Antwort:** `AppError('… nicht lesbar …', { klasse: 'dauerhaft',
      code: 'SK017' })` → Sperrhinweis, Wiederholung mit derselben Kennung.
  28. **Abbruch durch das Signal wie keine Antwort:** `AppError('Keine Verbindung …', {
      klasse: 'netz', status: 0, ursache: 'TimeoutError: …' })` → wie 20 (die Klasse
      entscheidet, nicht der Wortlaut).
  29. **`auth` wie keine Antwort:** Klasse `auth` (Status 401) → Sperrhinweis.
  30. **Fremde Kennung:** `kassiereBon` antwortet mit `antwortFuer('b-fremd')` →
      `console.warn` einmal, Sperrhinweis mit dem Satz „Die Antwort des Servers gehört
      zu einem anderen Bon.", Bon gesperrt, „Bon erneut senden" ruft mit der
      ursprünglichen Kennung.
  31. **Die Sperre wird genau einmal gesetzt und genau einmal gelöst.** Drehbuch: füllen,
      „Kassieren", „Buchen", `kassiereBon` lehnt mit `NETZ` ab, „Zurück", „Bon erneut
      senden", diesmal Erfolg. Danach ist `sperre.setzeSperrsatz.mock.calls` **genau**
      `[[OHNE_ANTWORT_SATZ], [null]]` — der Wechsel nach `ohneAntwort` und zurück nach
      `laeuft` lässt `gesperrt` unverändert, der Effekt läuft dazwischen nicht. Die Zahl
      ist Teil der Zusicherung: Sie fällt sofort, wenn jemand die Wachenform aus R148 (b)
      gegen die Ternärform tauscht (dann stünde ein zweites `[null]` da).
- [ ] **Schritt 2: GREEN — Ergänzungen in `Kasse.tsx`.**

```tsx
// Zustand
// Woher die laufende Wiederholung kam. Der Sperrhinweis (R149) und der
// Fehlerkasten im Dialog (R154) halten je ihren Knopf, solange er der geklickte
// ist — sonst faellt der Fokus auf body.
const [wiederholtAus, setWiederholtAus] = useState<'hinweis' | 'dialog' | null>(null)
const [verwerfenRueckfrageOffen, setVerwerfenRueckfrageOffen] = useState(false)

// in verarbeiteAntwort, vor setVersuch({ status: 'ruhe' }):
if (antwort.bonId !== auftrag.bonId) {
  // Unklar, ob gebucht: wie keine Antwort behandeln — nie eine neue Kennung.
  console.warn('Antwort mit fremder Bonkennung — der Bon bleibt gesperrt.', antwort)
  setWiederholtAus(null)
  setVersuch({
    status: 'ohneAntwort', auftrag, gegebenCent,
    fehler: new AppError(FREMDE_KENNUNG_SATZ, { klasse: 'dauerhaft' }),
  })
  return
}
setWiederholtAus(null)

// in verarbeiteFehler, als erste Zeile nach der Wache:
setWiederholtAus(null)

// Handler
function beiErneutSenden() {
  if (versuch.status !== 'ohneAntwort') return
  setWiederholtAus(bezahlenOffen ? 'dialog' : 'hinweis')
  starteVersuch(versuch.auftrag, versuch.gegebenCent)
}

function beiBonVerwerfenAnfrage() {
  if (versuch.status !== 'ohneAntwort') return
  setVerwerfenRueckfrageOffen(true)
}

function beiBonVerwerfenBestaetigt() {
  setVerwerfenRueckfrageOffen(false)
  if (versuch.status !== 'ohneAntwort' || bon === null) return
  setVersuch({ status: 'ruhe' })
  dispatch({ typ: 'neuerBon', preislisteId: bon.preislisteId })
}

// Statusregion: der Sperrhinweis steht VOR „Der Bon wird gebucht …" (Ruling R149)
const sperrhinweis =
  versuch.status === 'ohneAntwort' || (versuch.status === 'laeuft' && wiederholtAus === 'hinweis')
if (sperrhinweis) {
  const laeuft = versuch.status === 'laeuft'
  // Bei fremder Kennung der Satz des Versuchs, sonst OHNE_ANTWORT_SATZ — nicht
  // versuch.fehler.message: der truege bei `netz` den Verbindungssatz, und der
  // Sperrhinweis soll sagen, was zu tun ist.
  const fremdeKennung = versuch.status === 'ohneAntwort' && versuch.fehler.message === FREMDE_KENNUNG_SATZ
  const satz = fremdeKennung ? FREMDE_KENNUNG_SATZ : OHNE_ANTWORT_SATZ
  statusInhalt = (
    <Hinweis
      art="warnung"
      dringend={false}
      titel={OHNE_ANTWORT_TITEL}
      aktionen={
        bezahlenOffen ? undefined : (
          <>
            <Knopf betonung="haupt" aria-busy={laeuft || undefined} onClick={beiErneutSenden}>
              Bon erneut senden
            </Knopf>
            <Knopf aria-disabled={laeuft || undefined} onClick={beiBonVerwerfenAnfrage}>
              Bon verwerfen
            </Knopf>
          </>
        )
      }
    >
      <p>{satz}</p>
    </Hinweis>
  )
} else if (versuch.status === 'laeuft' && !bezahlenOffen) { /* wie bisher */ }

// zweite Rueckfrage, neben <Bezahlen>:
<Dialog offen={verwerfenRueckfrageOffen} titel={VERWERFEN_TITEL} onSchliessen={() => setVerwerfenRueckfrageOffen(false)}>
  <p>{VERWERFEN_GEBUCHT_SATZ}</p>
  <div className="mt-4 flex flex-wrap gap-2">
    <Knopf betonung="haupt" onClick={beiBonVerwerfenBestaetigt}>Ja, verwerfen</Knopf>
    <Knopf onClick={() => setVerwerfenRueckfrageOffen(false)}>Zurück</Knopf>
  </div>
</Dialog>
```

  Dazu `import { AppError, zuAppError } from '../lib/errors'` und `Dialog` in der Seite.
  „Ja, verwerfen" steht damit zweimal im Quelltext (Bon-Bereich, Seite), aber nie zweimal
  im Baum: der Bon-Bereich öffnet seine Rückfrage nur ungesperrt, die Seite ihre nur in
  `ohneAntwort`.
- [ ] **Schritt 3: Mutationen messen.** (a) `bezahlenOffen ? undefined : …` durch die Knöpfe
  ohne Bedingung ersetzen → Fall 20 rot (zwei Knöpfe); (b) in `starteVersuch` das Signal
  außerhalb der Funktion einmal ziehen → Fall 22 rot (gleiches Signal); (c) in
  `beiBonVerwerfenBestaetigt` `neuerBon` durch `verwerfen` ersetzen → kein Fall rot (beide
  liefern eine neue Kennung; benennen); (d) Kennungsprüfung `antwort.bonId !==
  auftrag.bonId` entfernen → Fall 30 rot; (e) `wiederholtAus` nie setzen → Fall 22
  rot (Statusregion zeigt „Der Bon wird gebucht …" statt des Knopfs).
- [ ] **Schritt 4: Commit** `feat(kasse): lock the bon without an answer, resend with the
  same order, discard with a second confirmation`.

**Abnahme:** elf Fälle rot→grün (26 ist begründet ausgelassen); fünf Mutationen, davon
vier mit roter Zahl und (c) benannt; `grep -c "Bon erneut senden" src/pages/Kasse.tsx` = 1 (der Dialog hat
seinen eigenen in `Bezahlen.tsx`).

---

## Aufgabe 11: Die Seite — Fehlerwege 2 bis 4 und die Marke `nachAnkunft`

**Befund** (Entwurf „Die Marke `nachAnkunft`", „Die fünf Fehlerwege" 2 bis 4): SK012,
SK013 und SK021 brauchen frische Preise, SK016, `23503` und `23502` frische Artikel,
bevor der Bon angefasst wird. Dafür gibt es **einen** Mechanismus: die Marke mit Art,
Bonkennung und `ueberspringen`, und einen Effekt, der allein an `zustand.daten` hängt.
Solange die Marke steht, ist „Kassieren" gesperrt mit Sperrgrund. Die nachgehende
Geräteuhr ist eine benannte Grenze: Ab der zweiten Ablehnung nach einer angewandten
Neubepreisung ergänzt die Warnung den Uhrzeit-Satz.

**Ruling R150:** Die Marke trägt zusätzlich den **ersten Satz** der späteren Warnung
(`satz`): für SK012/SK013 `PREISE_GEAENDERT_SATZ`, für SK021 den Satz des Servers, für
SK016/`23503`/`23502` den Satz des Fehlers (`ARTIKEL_GELOESCHT_SATZ` bzw. der des Servers).
Der Zähler: `angewandt` wird true, sobald der Effekt eine Neubepreisung angewandt hat;
eine Ablehnung mit SK012/SK013/SK021 erhöht `zaehler` nur, wenn `angewandt` gilt; die
Warnung nach dem Anwenden trägt den Uhrzeit-Satz, wenn `zaehler ≥ 1`; `zaehler` und
`angewandt` fallen bei jedem Kennungswechsel (`neuerBon`, `verwerfen`) und bei jedem
Ausgang, der nicht SK012/SK013/SK021 ist. Jeder Kennungswechsel löscht die Marke und die
Warnung. Der Effekt liest Marke, Bon, Zähler und `dispatch` über Referenzen und ist bei
`daten === null` (gescheitertes Nachladen) folgenlos — die Marke bleibt, „Kassieren"
bleibt gesperrt, bis Daten da sind. Kostet, wenn falsch: ein Feld in der Marke.

**Files:**
- Modify: `src/pages/Kasse.tsx` (Marke, Warnung, Zähler, Effekt, Fehlerzweige,
  `kassierenSperrgrund`), `src/pages/Kasse.dom.test.tsx` (Fälle 32 bis 44)

**Interfaces:**
- Consumes: `neubepreisen`, `abgleichen`, `anzeigename` aus `../kasse/bonReducer`;
  `PREISE_GEAENDERT_TITEL`, `PREISE_GEAENDERT_SATZ`, `UHRZEIT_SATZ`, `ARTIKEL_WEG_TITEL`,
  `SPERRGRUND_PREISE_SATZ`, `SPERRGRUND_ARTIKEL_SATZ`, `ohnePreisEntferntSatz`,
  `artikelWegEntferntSatz` aus `../kasse/saetze`.

### Schritte

- [ ] **Schritt 1: RED — die Fälle 32 bis 44**, mit `SK012 = new AppError('Die Summe
  stimmt nicht mehr.', { klasse: 'dauerhaft', code: 'SK012', status: 400 })` und
  entsprechend `SK013`, `SK021` (Satz `'Für „Cola 0,33 l" ist kein Preis hinterlegt.'`),
  `SK016`, `GELOESCHT = new AppError('Ein Artikel des Bons wurde inzwischen gelöscht. Die
  Kasse lädt neu.', { klasse: 'dauerhaft', code: '23503', status: 409 })`:
  32. **SK012 → Marke, Sperrgrund, Nachladen, Neubepreisung, Warnung, Kennung gleich:**
      `ladeKasse` liefert beim zweiten Aufruf `DATEN` mit Pils 300; Buchen → SK012 →
      Dialog zu, `versuch` ruhe; **vor der Ankunft wird nur der Sperrgrund geprüft**, keine
      Kachelzusicherung — dass Antippen bei gesetzter Marke weiterhin geht, misst Fall 37.
      Vor der Ankunft (zweiter `ladeKasse` hängt mit `resolve`)
      trägt „Kassieren" `aria-disabled` mit `aria-describedby` auf „Die Preise werden neu
      geladen …" (`role="status"`); nach `resolve` zeigt die Pils-Zeile `3,00\s€`, die
      Summe `10,00\s€`, die Statusregion die Warnung mit Titel „Preise haben sich
      geändert" und dem Satz „Die Preise haben sich geändert, während der Bon offen war.
      Bitte den Bon prüfen und erneut kassieren."; kein Uhrzeit-Satz; „Kassieren" frei;
      erneutes Buchen ruft mit **derselben** `bonId` und `erwarteteSummeCent 1000`.
  33. **SK013 ebenso** (mit neuer Listenkennung `pl-neu` in den Daten → der nächste Auftrag
      trägt `preislisteId 'pl-neu'`).
  34. **Position ohne Preis fällt heraus:** zweite Daten ohne Cola in `preise` → Cola-Zeile
      weg, Warnung enthält `„Cola 0,33 l“ hat keinen Preis mehr und wurde entfernt.`
  35. **Zweite Ablehnung nach angewandter Neubepreisung → Uhrzeit-Satz:** nach 32 erneut
      Buchen → wieder SK012 → nach der Ankunft steht zusätzlich „Bleibt die Meldung, bitte
      die Uhrzeit des Geräts prüfen."; ein drittes Mal ebenso; nach einem Erfolg
      dazwischen (neuer Bon) beginnt die Zählung von vorn (kein Uhrzeit-Satz beim nächsten
      SK012 des neuen Bons).
  36. **Keine zweite Zählung bei gescheitertem Nachladen:** SK012, zweiter `ladeKasse`
      lehnt ab → Fehlerkasten mit „Erneut versuchen", die Marke bleibt („Kassieren"
      gesperrt mit Sperrgrund, Klick ohne Aufruf); „Erneut versuchen" mit Daten → Warnung
      ohne Uhrzeit-Satz, „Kassieren" frei.
  37. **Verwerfen bei gesetzter Marke:** SK012, Nachladen hängt; „Verwerfen" (ungesperrt,
      Rückfrage „Ja, verwerfen") → neuer Bon; `resolve` mit einem **frischen** Objekt und
      Pils 300 → **keine** Warnung, der neue Bon bleibt leer, „Kassieren" ohne Sperrgrund.
      Dazu als eigenes `it` die Gegenprobe: derselbe Ablauf **ohne** „Verwerfen" erzeugt
      mit derselben Auflösung sehr wohl die Warnung. Ohne sie belegt Fall 37 nur, dass
      nichts geschah — er wäre auch grün, wenn der Ankunftseffekt nie lief.
  38. **`ueberspringen`:** „Kasse neu laden" (erster Nachlade-Aufruf hängt, `resolve1`),
      dann Buchen → SK012 (die Seite ruft `neuLaden`, das nachgeholt wird);
      `resolve1({ ...DATEN })` mit den **alten** Preisen — ein eigenes Objekt, sonst läuft
      der Ankunftseffekt gar nicht und der Fall wird rot gegen richtigen Code → keine
      Neubepreisung, Sperrgrund steht; der nachgeholte dritte Aufruf löst mit
      `{ ...DATEN, preise: NEUE_PREISE }` → Warnung, Pils `3,00\s€`.
  38b. **Ein laufender Durchlauf zählt, nicht nur ein Nachladen** (R150, `laeuftRef`): Das
      erste Nachladen scheitert (Ladefehler-Kasten mit „Erneut versuchen"), Klick darauf,
      und **während** dieser Durchlauf läuft, buchen → SK012. Die Phase ist `laedt`, und
      `laedtNach` ist dort falsch; ohne `laeuftRef` bekäme die Marke `ueberspringen` 0 und
      würde auf die veraltete Ankunft angewandt. Zusicherung: Die erste Ankunft wird
      übersprungen, die Warnung erscheint erst mit den neuen Preisen, und kein
      Uhrzeit-Satz steht dabei.
  39. **SK016 → Abgleich:** zweite Daten ohne Pils in `artikel` → Pils-Zeile weg, Warnung
      „Artikel nicht mehr vorhanden" mit dem Serversatz und `„Pils 0,5 l“ gibt es nicht
      mehr und wurde aus dem Bon entfernt.`; Cola bleibt; Sperrgrund vorher „Die Artikel
      werden neu geladen …".
  40. **`23503` wie SK016** mit dem Satz aus `data/kasse.ts`.
  41. **Der deaktivierte bleibt:** Bon mit Altbier (über die Suche? Altbier ist nicht
      angeboten — also: Bon mit Pils, Daten nach dem Nachladen führen Pils mit `angeboten:
      false`) → Pils bleibt im Bon, keine Warnung über Pils (die Warnung nennt nur
      wirklich fehlende).
  42. **SK021 → wie 2 mit dem Satz des Servers:** Warnung beginnt mit `'Für „Cola 0,33 l"
      ist kein Preis hinterlegt.'`; ist Cola in den neuen Preisen weg, fällt sie heraus
      (Satz aus 34 dazu); bleibt sie, bleibt sie — und der nächste SK021 zählt (Uhrzeit-Satz).
  43. **Ablehnung nach programmatischem `close`:** SK014 kommt, während der Dialog per
      `dialog.close()` schon zu ist → der Satz steht als `role="alert"`-Inhalt über dem
      Bon; Bon bearbeitbar.
  44. **Zähler fällt bei anderem Ausgang:** SK012 → angewandt → SK014 (abgelehnt) → Bon
      ändern → SK012 → nach Ankunft **kein** Uhrzeit-Satz.
- [ ] **Schritt 2: GREEN — Ergänzungen in `Kasse.tsx`.**

```tsx
interface Marke {
  art: 'neubepreisen' | 'abgleichen'
  bonId: string
  ueberspringen: number
  /** Der erste Satz der Warnung nach dem Anwenden (Ruling R150). */
  satz: string
}
interface Warnung {
  titel: string
  saetze: string[]
}

// Zustand
const [marke, setMarke] = useState<Marke | null>(null)
const [warnung, setWarnung] = useState<Warnung | null>(null)
const [zaehler, setZaehler] = useState(0)
const [angewandt, setAngewandt] = useState(false)
const markeRef = useRef(marke); markeRef.current = marke
const zaehlerRef = useRef(zaehler); zaehlerRef.current = zaehler
// NICHT laedtNach, sondern „laeuft gerade ein Durchlauf": laedtNach ist allein
// in der Phase 'bereit' wahr (useAsync.ts, Absatz „WARUM DIE WACHE HIER SITZT").
// Nach einem gescheiterten Nachladen und „Erneut versuchen" steht die Phase auf
// 'laedt', ein Durchlauf ist unterwegs — und der Bon ist dort ausdruecklich
// kassierbar. Mit laedtNach bekaeme die Marke dann ueberspringen 0, wuerde auf
// die veraltete Ankunft angewandt, setzte angewandt auf true, und die naechste,
// unvermeidliche Ablehnung blendete den Satz zur Geraeteuhr ein.
const laeuftRef = useRef(false)
laeuftRef.current = zustand.laedtNach || zustand.phase === 'laedt'

function kennungswechsel() {
  setMarke(null)
  setWarnung(null)
  setZaehler(0)
  setAngewandt(false)
}
// kennungswechsel() steht in verarbeiteAntwort (vor neuerBon), in beiVerwerfen
// und in beiBonVerwerfenBestaetigt.

// Der Effekt auf die Ankunft, jetzt vollstaendig:
useEffect(() => {
  if (daten === null) return
  const aktuellerBon = bonRef.current
  if (aktuellerBon === null) {
    dispatch({ typ: 'neuerBon', preislisteId: daten.preisliste.id })
    return
  }
  const m = markeRef.current
  if (m === null) return
  if (m.ueberspringen > 0) {
    setMarke({ ...m, ueberspringen: m.ueberspringen - 1 })
    return
  }
  if (m.bonId !== aktuellerBon.id) return
  if (m.art === 'neubepreisen') {
    const ergebnis = neubepreisen(aktuellerBon, daten.preise, daten.preisliste.id)
    dispatch({ typ: 'ersetzen', bon: ergebnis.bon })
    setWarnung({
      titel: PREISE_GEAENDERT_TITEL,
      saetze: [
        m.satz,
        ...ergebnis.entfernt.map((p) => ohnePreisEntferntSatz(anzeigename(p))),
        ...(zaehlerRef.current >= 1 ? [UHRZEIT_SATZ] : []),
      ],
    })
    setAngewandt(true)
  } else {
    const ergebnis = abgleichen(aktuellerBon, new Set(daten.artikel.map((a) => a.id)))
    dispatch({ typ: 'ersetzen', bon: ergebnis.bon })
    setWarnung({
      titel: ARTIKEL_WEG_TITEL,
      saetze: [m.satz, ...ergebnis.entfernt.map((p) => artikelWegEntferntSatz(anzeigename(p)))],
    })
  }
  setMarke(null)
  // oxlint-disable-next-line react-hooks/exhaustive-deps — allein an daten, siehe Kommentar
}, [daten])

// in verarbeiteFehler, ZWISCHEN Fehlerweg 1 und Fehlerweg 5:
if (fehler.code === 'SK012' || fehler.code === 'SK013' || fehler.code === 'SK021') {
  if (angewandtRef.current) setZaehler((z) => z + 1)
  setVersuch({ status: 'ruhe' })
  setBezahlenOffen(false)
  setWarnung(null)
  setMarke({
    art: 'neubepreisen',
    bonId: auftrag.bonId,
    ueberspringen: laeuftRef.current ? 1 : 0,
    satz: fehler.code === 'SK021' ? fehler.message : PREISE_GEAENDERT_SATZ,
  })
  neuLaden()
  return
}
if (fehler.code === 'SK016' || fehler.code === '23503' || fehler.code === '23502') {
  setZaehler(0)
  setAngewandt(false)
  setVersuch({ status: 'ruhe' })
  setBezahlenOffen(false)
  setWarnung(null)
  setMarke({ art: 'abgleichen', bonId: auftrag.bonId, ueberspringen: laeuftRef.current ? 1 : 0, satz: fehler.message })
  neuLaden()
  return
}
// Fehlerweg 5 (und Fehlerweg 1 oben): Zaehler faellt
setZaehler(0)
setAngewandt(false)
```

  `angewandtRef` wie die anderen Referenzen. In `verarbeiteAntwort` (Erfolg) und im
  Fehlerweg 1 ebenfalls `setZaehler(0); setAngewandt(false)` (jeder andere Ausgang).
  `beiKassieren`: zusätzlich `marke !== null` als Sperre. `Bonbereich` bekommt
  `kassierenSperrgrund={marke === null ? null : marke.art === 'neubepreisen' ?
  SPERRGRUND_PREISE_SATZ : SPERRGRUND_ARTIKEL_SATZ}`. Statusregion: nach dem Sperrhinweis
  und „Der Bon wird gebucht …", **vor** der Bestätigung: `else if (warnung !== null)
  statusInhalt = <Hinweis art="warnung" dringend={false} titel={warnung.titel}>{warnung.saetze.map((s)
  => <p key={s}>{s}</p>)}</Hinweis>`. `beiAntippen` löscht die Warnung nicht (sie soll
  beim Prüfen des Bons stehen); „Buchen" (`starteVersuch`) setzt `setWarnung(null)`.
- [ ] **Schritt 3: Mutationen messen.** (a) `kennungswechsel()` aus `beiVerwerfen`
  streichen → Fall 37 rot (die Marke überlebt das Verwerfen, die Warnung erscheint am
  neuen leeren Bon). **Nicht** den `bonId`-Vergleich im Effekt mutieren: Er ist hinter dem
  Löschen der Marke konstruktiv unerreichbar und bleibt als Netz (R89) mit Kommentar.
  (b) `ueberspringen` nicht herunterzählen, sondern sofort anwenden → Fall 38 rot;
  (c) `angewandt`-Bedingung am Zähler streichen → Fall 44 rot (Uhrzeit-Satz nach der
  ersten Wiederholung); (d) `setAngewandt(false)` im Fehlerweg 5 streichen → Fall 44 rot.
  **Nicht** `setZaehler(0)` dort: In Fall 44 steht der Zähler ohnehin auf 0, weil die
  erste Ablehnung wegen `angewandt === false` nicht gezählt hat — die Mutation bliebe
  grün. Wer auch `setZaehler(0)` messen will, verlängert Fall 44 um ein zweites SK012 vor
  dem SK014 (dann steht der Zähler auf 1 und überlebt die Ablehnung).
  (e) `abgleichen` mit `angebotene` statt `daten.artikel` → Fall 41 rot; (f) den
  Sperrgrund am `Bonbereich`-Aufruf fest auf `null` setzen → Fall 36 rot (der Klick
  erreicht dann die Seite, und ohne die Sperre des Bausteins fängt ihn nur noch die Wache
  `marke !== null` in `beiKassieren`). **Nicht** diese Wache selbst mutieren: Der
  Bon-Bereich sperrt „Kassieren" schon über `kassierenSperrgrund`, der Klick käme nie an —
  sie ist das Netz dahinter und bleibt mit Kommentar stehen.
- [ ] **Schritt 4: Commit** `feat(kasse): reprice or reconcile the bon after the server's
  veto, with the reload marker`.

**Abnahme:** 15 Fälle rot→grün (13 plus die Gegenprobe zu 37 und Fall 38b); sechs
Mutationen mit roter Zahl — die drei unmessbaren sind ersetzt, nicht behauptet; die
Fehlerwege stehen in
`verarbeiteFehler` in der Reihenfolge 1, 2/4, 3, 5; `npm run typecheck && npm run lint
&& npm test` grün (Aufgabe 12 fasst kein `src/` an).

---

## Aufgabe 12: Spezifikation v1.0 und der Nachtrag im Entwurf

**Befund** (Entwurf „Spezifikation v1.0"; CLAUDE.md: „Weicht eine Entscheidung von ihr ab,
wird die Spezifikation nachgezogen"): F-11 und F-15 versprechen, dass der offene Bon
seine Preise behält — F-45 und 7.3 hatten das längst zugunsten des Servers entschieden.
Dazu die Präzisierungen zu F-10, F-12, F-13 und 7.3, `kategorie.aktiv` in 7.1, und die
Änderungsnotiz 1.0. Der Plan weicht an drei Stellen vom Entwurf ab; das steht als
Nachtrag im Entwurf, nicht stillschweigend im Code.

**Ruling R151:** Die Spezifikation wird zuletzt nachgezogen (R66), aber vor der Abnahme, und
zwar mit genau dem Wortlaut unten; keine weiteren Umformulierungen in dieser Aufgabe. Die
drei Abweichungen des Plans vom Entwurf, die der Nachtrag nennt: `Bonbereich` bekommt das
Prop `kassierenSperrgrund` (76a174d); der Sperrhinweis bleibt während einer Wiederholung
aus dem Sperrhinweis stehen (R149); die Marke trägt den ersten Satz der Warnung (R150).
Kostet, wenn falsch: eine Änderungsnotiz mehr.

**Files:**
- Modify: `spezifikation_scheunenkasse.md:3-5` (Version, Stand, Änderungsnotiz), `:67-72`
  (F-10, F-11, F-12, F-13, F-15), `:169` (7.1 kategorie), `:265-285` (7.3; der Anker
  „Ein inzwischen **deaktivierter** Artikel …" ist `:285`, Abschnitt 8 beginnt `:287`)
- Modify: `docs/superpowers/specs/2026-09-05-etappe-5-kasse-design.md` (Abschnitt „Nachtrag
  aus der Umsetzung" am Ende)

### Schritte

- [ ] **Schritt 1: Kopf.** Zeile 3 `Version 1.0 (verbindliche Anforderungsquelle)`; Zeile 4
  `Stand: <Datum der Umsetzung>`; neue Zeile 5 vor „Änderung 0.9":
  „Änderung 1.0: Etappe 5, die Kasse. F-11 und F-15 sagten, der offene Bon behalte seine
  Preise; gebucht wird zum Preis, der zum Verkaufszeitpunkt (`kassiert_am`) galt — F-45
  und 7.3 hatten das längst so entschieden, die Kasse bestätigt bei einer Abweichung neu.
  F-10: Artikel ohne Verkaufspreis sind sichtbar, aber nicht verkaufbar; Artikel
  deaktivierter Kategorien werden nicht angeboten (`kategorie.aktiv` in 7.1). F-12: der
  Bestätigungsschritt mit Gegeben und Rückgeld. F-13: der am Artikel geführte
  Einstandspreis zum Buchungszeitpunkt. 7.3: Grenzen des Auftrags, die Zeitgrenze des
  Clients, beide Behauptungen immer, und die drei Ausgänge des Wettlaufs mit einer
  Löschung."
- [ ] **Schritt 2: F-10 bis F-15** (Zeilen 67 bis 72), Ersatzwortlaut:
  - F-10: „Die Kassenansicht zeigt alle aktiven Artikel aktiver Kategorien gruppiert nach
    Kategorie als Kacheln (Touchbedienung) und alternativ als durchsuchbare Liste. Ein
    aktiver Artikel ohne Verkaufspreis ist sichtbar, aber nicht verkaufbar (Kachel
    gesperrt, mit Hinweis); ein Artikel einer deaktivierten Kategorie wird nicht
    angeboten."
  - F-11: „Antippen eines Artikels fügt ihn dem aktuellen Bon hinzu. Mengen können erhöht,
    verringert und Positionen entfernt werden. Ein bereits enthaltener Artikel erhöht die
    Menge. Der offene Bon zeigt die Preise vom Antippen und rechnet nicht still um;
    gebucht wird zum Preis, der zum Verkaufszeitpunkt (`kassiert_am`) galt (F-44, F-45).
    Die Kasse nennt diesen Zeitpunkt beim Buchen und schickt Preisliste und Summe als
    Behauptung mit; weicht der Server ab, lehnt er mit SK012 bzw. SK013 ab, die Kasse
    zeigt die neuen Preise und verlangt eine erneute Bestätigung."
  - F-12: „Der Bon zeigt laufend die Summe. „Kassieren" führt über einen
    Bestätigungsschritt mit gegebenem Betrag und Rückgeld-Hilfe; gegebener Betrag und
    Rückgeld werden nicht gespeichert."
  - F-13: in der bestehenden Zeile „dem zum Zeitpunkt gültigen Einstandspreis" → „dem am
    Artikel geführten Einstandspreis zum Buchungszeitpunkt"; Rest unverändert.
  - F-15: „Die Kasse zeigt deutlich an, welche Preisliste gerade aktiv ist. Bei aktiver
    Sonderliste erscheint ein farblicher Hinweis. Wechselt die Liste, während ein Bon
    offen ist, gilt F-11: Der Bon zeigt weiter die Preise vom Antippen, gebucht wird zum
    Preis des Verkaufszeitpunkts, und bei einer Abweichung verlangt die Kasse eine
    Bestätigung."
- [ ] **Schritt 3: 7.1**, Zeile 169: `| kategorie | bezeichnung, sortierung, aktiv |
  Gruppierung der Kacheln; eine deaktivierte Kategorie nimmt ihre Artikel aus dem Angebot
  (F-10) |`.
- [ ] **Schritt 4: 7.3**, hinter dem Punkt „Ein inzwischen **deaktivierter** Artikel …" drei
  Punkte:
  - „Der Auftrag trägt höchstens 100 Einträge; die Menge je Eintrag ist 1 bis 999. Mehr
    Einträge, eine Menge außerhalb dieser Grenzen, ein fehlendes Feld oder ein leerer
    Auftrag ist SK014. Derselbe Artikel in mehreren Einträgen wird zu **einer** Position
    mit addierter Menge (F-11); die Kasse schickt je Artikel dennoch genau einen Eintrag.
    Ein fehlender Zeitpunkt ist SK030. Eine Summe über 100.000.000 Cent ist SK015."
  - „**Der Client schickt beide Behauptungen immer mit** und setzt eine Zeitgrenze (15 s)
    für den Aufruf. Die Behauptungen sind sein Vetorecht (F-45) und schließen ein Fenster:
    Die Existenzprüfung der Artikel nimmt keine Sperre. Wird ein Artikel zwischen Prüfung
    und Bepreisung gelöscht, endet der Aufruf mit SK012 (andere Positionen bleiben und die
    verschwundene hatte eine Zeilensumme ungleich 0), mit 23502 (keine Position bleibt)
    oder mit 23503 (die Löschung wird erst am Positions-Insert sichtbar) — nie mit einem
    still verkürzten Bon. Benannte Grenze: Verschwindet eine Position mit Zeilensumme 0,
    bleibt die Summe gleich und der Bon wird ohne sie gebucht."
  - „Bleibt die Antwort binnen der Zeitgrenze aus, gilt „keine Antwort": Der Client
    wiederholt mit derselben Kennung und demselben Auftrag; eine geänderte Fassung geht
    nie unter einer Kennung hinaus, unter der ein Versuch ohne Antwort blieb — der
    Wiederholungsfall wird nicht erneut geprüft."
- [ ] **Schritt 5: Nachtrag im Entwurf**, neuer Abschnitt am Ende „## Nachtrag aus der
  Umsetzung (<Datum>)" mit den drei Punkten aus R151, je mit Ruling-Nummer und Grund; dazu
  der Satz, dass die Spezifikation v1.0 ist.
- [ ] **Schritt 6: Commit** `docs(spec): specification 1.0 for stage 5 and design addendum`.

**Abnahme:** `grep -n "behält seine Preise\|seine Preise behält" spezifikation_scheunenkasse.md`
leer; `grep -c "Version 1.0" …` = 1; die Änderungsnotiz nennt F-10, F-11, F-12, F-13, F-15,
7.1 und 7.3; Einzelprüfer liest Entwurf gegen Spezifikation (Widersprüche = Befund).

---

## Aufgabe 13: Abnahme der Etappe 5

- [ ] `npm run typecheck && npm run lint && npm test`; `npm run test:tools`; `export
  SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) && npm run test:db` (dev, mit
  den `zzz Handabnahme`-Zeilen; die Gesamtzahl aus Aufgabe 2 im Bericht); `npm run build`;
  `npx vitest run --coverage` einmal und `grep -c "src/kasse/bonReducer.ts"
  coverage/coverage-final.json` ≥ 1 — die Schwelle greift nur, wenn die Datei erfasst ist.
- [ ] **Greps, alle leer:** `toISOString` außerhalb `src/lib/datetime.ts` und Tests;
  `type="number"` unter `src/`; `disabled=` an einem `Knopf` unter `src/kasse/` und
  `src/pages/Kasse.tsx` — der Ausdruck ist
  `grep -rn "disabled=" src/kasse src/pages/Kasse.tsx | grep -v "aria-disabled"`, und
  erlaubt sind genau drei Zeilen: das `Ganzzahlfeld` in `Bonbereich.tsx`, das `Geldfeld`
  und der Knopf „Zurück" in `Bezahlen.tsx`; `aria-label=` an einer **Kachel** in
  `src/kasse/Kacheln.tsx` (die Zeilenknöpfe des Bon-Bereichs tragen es zu Recht);
  `from '../data\|from '../pages\|from '../auth` unter `src/kasse/`; `supabase.` außerhalb
  `src/lib/supabase.ts`, `src/data/`, `src/auth/`, `src/App.tsx`; Farbwerte
  (`#[0-9a-f]{3,6}|oklch|rgb\(`) unter `src/kasse/` und `src/pages/Kasse.tsx`;
  `git status --short supabase/migrations` leer (keine Migration).
- [ ] **Sätze gegen den Entwurf:** jeder Satz aus „Fehler und Leerzustände" steht als
  Literal in genau einer `it`-Datei (`grep -rn "<Satz>" src --include=*.test.tsx`) — die
  Liste mit Fundstelle in den Bericht.
- [ ] **Endreview des ganzen Zweigs in drei Bahnen** (stärkstes Modell, je „du beauftragst
  keine Subagenten"): Bahn 1 Kern, Datenschicht, lib, pgTAP, Spezifikation; Bahn 2
  Bausteine (Geldfeld, Knopf, Navigationssperre, Shell, Kacheln, Bonbereich, Bezahlen);
  Bahn 3 die Seite und App. Eine Fixwelle auf disjunkten Bahnen, je eine Nachprüfung.
- [ ] Ledger `.superpowers/sdd/2026-09-05-etappe-5-kasse/progress.md` (Rulings R137 bis
  R151 und was die Umsetzung ergänzt, je mit Preis; je Aufgabe „umgesetzt in <Commit>");
  `.remember/remember.md`, `ae_localdocs/promt-etappe-5-plan.md` (bzw. der nächste
  Startprompt) und `ae_localdocs/generelle-promts.md` auf den neuen Stand; Nachtrag
  „nach der Umsetzung" in diesem Plan, wo Rulings ihn überstimmt haben.
- [ ] **HALT — Freigabe des Nutzers** für alles Weitere in einem Zug: Push des Zweigs,
  Workflow „Datenbanktests" (grün mit der neuen Gesamtzahl), PR nach dem Muster von PR #6
  (**keine** prod-Migration: die Vorprüfung `migration list --linked` zeigt 25 = 25 und
  bleibt dabei), Rauchtest gegen die Vorschau, **Handabnahme** auf der Vorschau (baut
  gegen dev; Chrome und einmal mobil, Safari oder Firefox): Antippen und Mengen mit dem
  Finger, Bezahlen mit Vorschlag und Freifeld, Tastaturweg (Tab zur Kachel, Enter, Tab in
  den Bon, Enter auf „Kassieren", Enter im Geldfeld bucht vor dem `blur`), Escape-Veto
  während des Buchens, Nachladen ohne Sprung, Navigation und Neuladen mit gesperrtem Bon
  werden zurückgefragt, `noValidate` (keine Browser-Blase), Layout mit Scrollflächen und
  zwei Spalten ab Tablet-Breite; das **Abnahmekriterium in zwei Teilen**: **A** Netz aus →
  Buchen → Zeitgrenze (15 s) → Sperre → Netz an → „Bon erneut senden" → Bestätigung, in dev
  genau ein Bon mit dieser Kennung (`db query` zählt); **B** ein fetch-Wrapper, der die
  **Antwort** der `kassieren`-Anfrage verwirft (Muster der Handabnahme aus der Nachlese 2)
  → Sperre → „Bon erneut senden" → `bereits_gebucht` mit der Nummer des ersten Versuchs;
  Testdatum „zzz Handabnahme-Artikel (Nachlese 2c) 0,5 l" (2,70 €, Bestand 13, fällt um
  eins je Bon). Danach Fast-Forward-Merge, Live-Site laden, Verknüpfung bleibt auf dev.

---

---

## Nachtrag nach der Umsetzung (07.09.2026)

Die Etappe ist gebaut. Dieser Abschnitt hält fest, **wo die Umsetzung diesen Plan überstimmt
hat** — der Code ist jeweils richtig, der Plantext war es nicht. Die ausführliche Begründung
je Punkt steht im Ledger `.superpowers/sdd/2026-09-05-etappe-5-kasse/progress.md`.

### Dateinamen und Orte

| Der Plan sagt | Es gilt | Grund |
|---|---|---|
| `src/components/geldfeld.ts` | **`src/components/geldwert.ts`** | R155 — ein Dateipaar, das sich nur in der Schreibung unterscheidet, ist auf macOS nicht auflösbar (`TS1149`) |
| `src/components/navigationssperre.ts` | **`navigationssperreKontext.ts`** | dasselbe |
| „`leseMenge` und `pruefe` leben in `Bonbereich.tsx`“ (R146) | **`src/kasse/menge.ts`** | R153 — eine Datei, die eine Komponente exportiert, exportiert sonst nichts (`react(only-export-components)`) |

### Wo aus einem Effekt eine Anpassung beim Rendern wurde

**R146 und R152 sagen „ein Effekt“; gebaut ist die Anpassung beim Rendern.** Grund, gemessen:
Der Effekt erzeugte die Warnung `react(set-state-in-effect)`, und das Haus hat für genau
dieses Problem ein Muster (`Artikel.tsx:263-266`). Betroffen: `Shell.tsx`, `Bonbereich.tsx`,
`Bezahlen.tsx`.

**Die wörtliche Übertragung trägt nicht überall.** Wo das Zurücksetzen an einem *Übergang*
hängt statt an einer Bedingung auf dem aktuellen Zustand, braucht es eine Vorwertmarke
(`Bezahlen.tsx:74-79`, `warOffen`) — sonst rendert React in einer Schleife
(`Error: Too many re-renders`, gemessen: alle 15 Fälle rot).

**Folge für R152:** Das Ruling begründet die `offen`-Bedingung an `Shell.tsx` mit einem
Zwischen-Commit, „in dem der Sperrsatz fällt“. Beim Anpassen während des Renderns verwirft
React den ersten Durchlauf **vor jedem Commit** — diesen Zustand gibt es nicht mehr. Die
Bedingung bleibt (Gürtel und Hosenträger), die Begründung stimmt nicht.

### Abnahmeformeln, die so nicht erfüllbar waren

| Aufgabe | Der Plan sagt | Es gilt |
|---|---|---|
| 1 | „14 Fälle“ | **15** — ohne den fünfzehnten fällt `bonReducer.ts` unter die eigene Coverage-Schwelle (R156, gemessen) |
| 4 | „drei Knopf-Fälle rot→grün“ | an der Sache unerfüllbar: alle drei beschreiben Verhalten des **unveränderten** `Knopf.tsx`. Ersetzt durch drei Mutationen plus eine isolierte `tsc`-Probe |
| 10 | `grep -c "Bon erneut senden" Kasse.tsx` = 1 | ergibt **2** — der Kopfkommentar trägt den Satzteil seit Aufgabe 9. Richtig ist: **genau ein Knopf** |
| 12 | „die Änderungsnotiz nennt … 7.1 und 7.3“ | die Notiz nennt richtig **„Abschnitt 7“** — die `kategorie`-Zeile gehört zur Datenmodelltabelle, nicht zu 7.1 |
| 6 | Fallnummern in `Kacheln.dom.test.tsx` | verschoben; neu sind 9, 13 und 16 |

### Bezeichner, die der Prosatext einführt und der Codeblock vergisst (R159)

`wiederholtImDialog` (Aufgabe 8), `wiederholtAus` (Aufgabe 9/10), `angewandtRef`
(Aufgabe 11). Alle drei brechen den `typecheck`, wenn sie unmarkiert beim Umsetzer ankommen.

### Testhelfer, die nie hätten treffen können

- Der `alarm()`-Helfer der Aufgabe 9 schrieb `getByRole('status', …)`; die Region trägt laut
  R148 (c) `role="alert"`. `getByRole` gleicht die Rolle genau ab.
- `warteAufKacheln()` wartete nur auf die Kacheln; der Bon entsteht **einen Commit später**,
  wer nur auf die Kacheln wartet, verliert die ersten Klicks an `bon === null`.

### Zwei Stellen, an denen der Plancode eine Hausregel gebrochen hätte

- **Aufgabe 10** wollte über den **Anzeigesatz** verzweigen
  (`versuch.fehler.message === FREMDE_KENNUNG_SATZ`). `src/lib/errors.ts:13-15` verbietet das
  im Modulkopf wörtlich; im ganzen Produktionscode gibt es **null** `.message`-Verzweigungen
  und vierzehn über `.code`. Gebaut ist `code: 'FREMDE_KENNUNG'` (R164).
- **Aufgabe 11** setzte die vier neuen Referenz-Zuweisungen **ausserhalb** des bestehenden
  `oxlint-disable react/refs`-Blocks und hängte eine
  `oxlint-disable-next-line react-hooks/exhaustive-deps` an den Ankunftseffekt. Ersteres hätte
  die Lint-Grundlinie von 0 auf 4 gehoben; Letzteres ist die Form, deren zu breite Wirkung
  diese Etappe in `useAsync.ts:247` aufgedeckt hat. Gebaut ist: alle sieben Zuweisungen im
  Block, **keine** `exhaustive-deps`-Zeile (sie ist nachweislich nicht nötig).

### Die Fehlercode-Zuordnung in F-11

Der Plan-Wortlaut für die Spezifikation v1.0 koppelte „Preisliste und Summe“ mit „SK012 bzw.
SK013“ — **invertiert**. SK012 ist die Summe, SK013 die Preisliste (`:246`, `:247`, `:280`,
Migration `:52-53`). In der v1.0 ist die Zuordnung **ausgeschrieben** statt gekoppelt, weil
das „bzw.“ selbst die Falle war (R167).

### Zwei Zustände, die der Plan nicht kennt und die gebaut werden mussten

- **Der Close-Watcher während einer Wiederholung** (Aufgabe 10, Fix-Runde 1): Schliesst der
  Browser den Bezahlen-Dialog wider das Veto, während eine **von dort** gestartete
  Wiederholung läuft, stünde mit der Planbedingung (`wiederholtAus === 'hinweis'`) kein
  „Bon erneut senden“ mehr im Baum. Gebaut ist `wiederholtAus !== null`.
- **Eine ausgefallene Ankunft** (Aufgabe 11, Fix-Runde 2): `ueberspringen` zählt **Ankünfte**;
  ein Durchlauf, der scheitert und durch den nachgeholten ersetzt wird, liefert keine. Die
  frühe Rückkehr bei `daten === null` zählt jetzt mit.

  **Nachtrag vom 07.09.2026:** Ein Zwilling dieses Zustands (`halt-liste.md`, Punkt 5c) war
  damit **nicht** behoben — war `daten` **schon** `null`, feuerte der Effekt gar nicht. Der
  Nutzer hat die Reparatur beauftragt, und sie hat den Mechanismus ersetzt: Die Marke zählt
  jetzt **Durchläufe statt Ankünfte** (`abDurchlauf` gegen den neuen Zähler `durchlaeufe`
  aus `useAsync`), und die frühe Rückkehr bei `daten === null` zählt **nichts** mehr
  herunter — sie kehrt nur zurück. Wo dieser Plan `ueberspringen` beschreibt, gilt seither
  `abDurchlauf`; Ruling R172 begründet, warum es der Ankunfts- und nicht der Startzähler
  sein muss.

### Was der Plan an Mutationen vorgab und was daraus wurde

Der Plan nennt je Aufgabe fünf bis sieben Mutationen. Gefahren wurden durchweg mehr — in
Aufgabe 11 **26 plus vier Nullbefund-Sonden**, in Aufgabe 8 zweiundzwanzig statt sechs. Der
Grund steht in R166: Eine Mutation belegt nur die Zusicherung, an deren Zeile sie rot wird,
und Vitest bricht an der ersten fehlgeschlagenen Erwartung ab. **Ein `it` mit vier
Zusicherungen braucht vier Mutationen** — oder vier `it`.

**Sechsmal** wurde eine vom Plan vorgegebene Mutation aus dem falschen Grund rot oder gar
nicht (R160/R163); jede wurde ersetzt und die Ersetzung begründet.

### Der Rohtext überlebt das Antippen der Kachel nicht mehr (08.09.2026)

Der Plan schreibt an mehreren Stellen fest, dass Rohtext und Fehlersatz einer Bonzeile nur
von „−", „+", „Entfernen" und vom Angleich gelöscht werden — beim Antippen der Kachel
bleiben sie stehen (Aufgabe 8, Zusicherung 5). Der Entwurf ist dazu neutral. Die
Endabnahme hat es als Frage vorgelegt (HALT-Liste 2), und der Nutzer hat am 08.09.2026
**gegen den Plan entschieden**.

Gebaut ist seither: Der Angleich beim Rendern wirft einen Eintrag auch dann weg, wenn sich
**seine** Menge geändert hat, ohne dass die Änderung aus diesem Feld kam
(`src/kasse/Bonbereich.tsx`). Der Vergleich mit dem eigenen Rohtext ist der Kern —
ohne ihn träfe die Regel das Tippen selbst: Wer „05" eingibt, setzt die Menge auf 5 und
sähe sein Feld unter der Hand auf „5" springen. Zwei Gegenproben sichern das ab (eine
andere Zeile ändert sich; die eigene Eingabe ist nur anders geschrieben).

**Nebenwirkung, und sie war der eigentliche Grund:** Vorher zeigte das Feld nach einem
Antippen weiter „3", während die Zeile darüber schon 4 zählte. Der stehengebliebene
Fehlersatz war nur die auffälligere Hälfte davon.

