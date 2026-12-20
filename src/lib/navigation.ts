import type { Database } from './database.types'

/**
 * Die Ordnung der Hauptnavigation — EINE Liste fuer die Shell und fuer die
 * Hilfe (F-70, F-71, Etappe 16).
 *
 * WARUM SIE IN lib/ LIEGT UND NICHT BEI DER SHELL: Die Hilfeseite baut ihre
 * Abschnitte aus derselben Liste, aus der die Shell ihre Punkte baut — Rolle,
 * Reihenfolge und Beschriftung stehen dadurch genau einmal. Laege die Liste
 * in components/, muesste src/hilfe/ dorthin greifen, und die Schichtung des
 * Hauses laesst das nicht zu. In lib/ erreicht sie jede Schicht.
 *
 * DER PREIS DIESER LAGE, und deshalb steht er hier: lib/ darf src/auth/ NICHT
 * importieren. Die Rollenfrage kommt deshalb als Praedikat herein (siehe
 * sichtbareNavigation), und `Rolle` wird aus dem erzeugten Schema gezogen
 * statt aus src/data/nutzerProfil.ts. Es ist dieselbe Union; nur der Weg
 * dorthin ist der erlaubte.
 */
export type Rolle = Database['public']['Enums']['rolle']

/**
 * Die Kennung ist zugleich der Sprunganker der Hilfeseite (/hilfe#artikel)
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
  | 'wochenuebersicht'
  | 'monatsabschluss'
  | 'bons'
  | 'geloescht'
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
   * stand in der Shell `punkt.ab ?? 'verwalter'`; in einer Liste, die nur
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

/** Kurzschreibweise fuer die elf Punkte, die ab Verwalter erscheinen. */
const AB_VERWALTER = 'verwalter' as const

export const NAVIGATION: readonly Navigationseintrag[] = [
  // „Kasse" zuerst: Sie ist die Startseite (Etappe 5), auch fuer die Rolle,
  // die sonst wenig sieht.
  { art: 'punkt', kennung: 'kasse', zu: '/', text: 'Kasse' },
  { art: 'punkt', kennung: 'bestand', zu: '/bestand', text: 'Bestand' },
  // „Abschluss" steht rollenfrei, und das ist kein Versehen: Abschnitt 3 der
  // Spezifikation stellt Bargeldvorgaenge und Kassenabschluss fuer jede Rolle
  // auf ja. Wer den Abend ueber kassiert hat, zaehlt am Ende auch das Geld.
  { art: 'punkt', kennung: 'abschluss', zu: '/abschluss', text: 'Abrechnung' },
  // „Einkauf" direkt und vor den Gruppen, nicht mehr in „Lager"
  // (Spezifikation 3.18, Entscheidung des Projektinhabers vom 27.11.2026):
  // Dort erwartete ihn niemand, und mit dem Fotografieren des Kassenzettels
  // ist er die haeufigste Verwaltungsaufgabe. Kennung, Route und Sprunganker
  // der Hilfe bleiben. Mit ihm passt die Zeile erst ab 64rem (Shell.tsx).
  { art: 'punkt', kennung: 'einkauf', zu: '/verwaltung/einkauf', text: 'Einkauf', ab: AB_VERWALTER },
  {
    art: 'gruppe',
    kennung: 'stammdaten',
    text: 'Getränke und Preise',
    punkte: [
      { art: 'punkt', kennung: 'artikel', zu: '/verwaltung/artikel', text: 'Getränke', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'kategorien', zu: '/verwaltung/kategorien', text: 'Gruppen', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'lieferanten', zu: '/verwaltung/lieferanten', text: 'Geschäfte', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'preislisten', zu: '/verwaltung/preislisten', text: 'Preislisten', ab: AB_VERWALTER },
    ],
  },
  {
    art: 'gruppe',
    kennung: 'lager',
    text: 'Lager',
    punkte: [
      { art: 'punkt', kennung: 'zaehlung', zu: '/verwaltung/zaehlung', text: 'Nachzählen', ab: AB_VERWALTER },
      { art: 'punkt', kennung: 'inventur', zu: '/verwaltung/inventur', text: 'Inventur', ab: AB_VERWALTER },
    ],
  },
  {
    art: 'gruppe',
    kennung: 'berichte',
    text: 'Berichte',
    punkte: [
      { art: 'punkt', kennung: 'auswertungen', zu: '/verwaltung/auswertungen', text: 'Umsätze', ab: AB_VERWALTER },
      {
        art: 'punkt',
        kennung: 'wochenuebersicht',
        zu: '/verwaltung/wochenuebersicht',
        text: 'Wochenübersicht',
        ab: AB_VERWALTER,
      },
      {
        art: 'punkt',
        kennung: 'monatsabschluss',
        zu: '/verwaltung/monatsabschluss',
        text: 'Monatsabrechnung',
        ab: AB_VERWALTER,
      },
      { art: 'punkt', kennung: 'bons', zu: '/verwaltung/bons', text: 'Bons', ab: AB_VERWALTER },
      {
        art: 'punkt',
        kennung: 'geloescht',
        zu: '/verwaltung/geloescht',
        text: 'Gelöschte Einträge',
        ab: 'admin',
      },
    ],
  },
  { art: 'punkt', kennung: 'nutzer', zu: '/verwaltung/nutzer', text: 'Nutzer', ab: 'admin' },
  // „Hilfe" rollenfrei und am Ende: Die Seite filtert ihre Abschnitte selbst
  // und gehoert jeder Rolle (F-71).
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
 * Die gefilterte Gruppe ist eine KOPIE (`{ ...eintrag, punkte }`). `readonly`
 * schuetzt nur die aeussere Liste; wer `eintrag.punkte` an Ort und Stelle
 * filterte, aenderte das Modul fuer die ganze Sitzung — und der naechsten
 * Person am selben Geraet fehlten die Punkte.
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
 * node_modules/react-router/dist/development/lib/dom/lib.js). Ohne sie laege
 * `/verwaltung/einkaufx` unter `/verwaltung/einkauf`.
 *
 * Der Wurzelpfad ist ausgenommen, sonst laege JEDE Seite unter der Kasse und
 * jede Gruppe waere immer markiert.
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

/**
 * Die Schnellfelder: sechs Handgriffe, die der Abend am haeufigsten braucht
 * und die sonst zwei Seiten tief liegen. Jedes Feld ist ein Sprungziel, meist
 * mit dem Suchparameter `aktion`; die Zielseite oeffnet danach ihren Dialog
 * (useAktion). „Kasse“ und „Einkauf erfassen“ fuehren ohne ihn auf die Seite.
 */
export type Schnellkennung =
  | 'geld'
  | 'kasse'
  | 'tresor'
  | 'bruch'
  | 'festpreise'
  | 'lieferung'

export interface Schnellfeld {
  kennung: Schnellkennung
  zu: string
  text: string
  /** Mindestrolle wie bei Menuepunkt: Fehlt sie, sieht jede Person das Feld. */
  ab?: Rolle
}

export const SCHNELL: readonly Schnellfeld[] = [
  // Die Kasse zuerst, direkt danach „Einkauf erfassen“ (3.92); wer es nicht
  // sehen darf, bekommt das Geldfeld an zweiter Stelle. Das Geldfeld gilt fuer
  // beide Richtungen, wortgleich mit Knopf und Dialog der Abrechnung (3.91).
  { kennung: 'kasse', zu: '/', text: 'Kasse' },
  { kennung: 'lieferung', zu: '/verwaltung/einkauf/neu', text: 'Einkauf erfassen', ab: AB_VERWALTER },
  { kennung: 'geld', zu: '/abschluss?aktion=geld', text: 'Geld ein- oder austragen' },
  { kennung: 'tresor', zu: '/abschluss?aktion=tresor', text: 'Geld in den Tresor geben' },
  { kennung: 'bruch', zu: '/bestand?aktion=bruch', text: 'Bruch eintragen' },
  { kennung: 'festpreise', zu: '/?aktion=festpreise', text: 'Festpreise', ab: AB_VERWALTER },
]

/**
 * Wie sichtbareNavigation fail-closed: Ein Feld mit `ab` erscheint nur, wenn
 * `darf` ja sagt. Das Ergebnis ist eine neue Liste; SCHNELL bleibt unberuehrt.
 */
export function sichtbareSchnellfelder(darf: (ab: Rolle) => boolean): Schnellfeld[] {
  return SCHNELL.filter((feld) => feld.ab === undefined || darf(feld.ab))
}

/**
 * `zu` ohne Abfrage und Anker. Die Shell vergleicht nur den Pfad mit dem
 * aktuellen Standort (Verlassen-Schutz), nie `?aktion=...`.
 */
export function pfadVon(zu: string): string {
  const ende = zu.search(/[?#]/)
  return ende === -1 ? zu : zu.slice(0, ende)
}
