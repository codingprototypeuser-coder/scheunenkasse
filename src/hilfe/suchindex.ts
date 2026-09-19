import { alleMenuepunkte } from '../lib/navigation'
import { ARCHITEKTUR, EINSTIEG, GLOSSAR, HILFE } from './inhalt'
import type { Hilfeabschnitt, Kartenkennung } from './inhalt'
import { textAus } from './suchtext'

/**
 * Der Suchtext je Karte — EINMAL beim Laden des Moduls aus dem JSX gezogen,
 * nicht bei jedem Tastendruck und nicht aus dem gerenderten DOM: Das DOM
 * einer geschlossenen Karte ist zwar da, aber die Suche soll nicht davon
 * abhaengen, was gerade gerendert ist.
 *
 * WAS HINEINGEHT: Titel, Wozu, der Zusatz zu „Wer darf", So geht es, Worauf
 * achten; beim Einstieg der Titel „Erste Schritte" und sein Text; bei den
 * Begriffen jeder Begriff mit seiner Erklaerung. Die Beschriftungen der
 * Bloecke („Wozu", „So geht es", „Worauf achten") NICHT: Sie stehen an jeder
 * Karte und traefen deshalb jede — suchindex.test.ts misst das.
 *
 * Der Titel kommt aus der Navigation, wie auf der Seite selbst: Er steht
 * nicht in HILFE (inhalt.tsx erklaert, warum).
 */
function baueSuchtext(): Readonly<Record<Kartenkennung, string>> {
  const eintraege = new Map<string, string>([
    ['einstieg', `Erste Schritte ${textAus(EINSTIEG)}`],
    [
      'begriffe',
      ['Begriffe', ...GLOSSAR.map((eintrag) => `${eintrag.begriff} ${textAus(eintrag.erklaerung)}`)].join(' '),
    ],
    // Rollenneutral wie die uebrigen Eintraege hier: Der Suchindex ist
    // vollstaendig unabhaengig von der Rolle, wie bei 'nutzer' weiter unten
    // (admin-only per Navigation) — Hilfe.tsx filtert erst beim Rendern.
    ['architektur', `Architektur ${textAus(ARCHITEKTUR)}`],
  ])

  for (const punkt of alleMenuepunkte()) {
    if (punkt.kennung === 'hilfe') continue
    // Als Schnittstellentyp, nicht als Literal: `satisfies` in inhalt.tsx
    // behaelt je Abschnitt den genauen Typ, und wer keinen werZusatz hat,
    // hat die Eigenschaft im Typ gar nicht.
    const inhalt: Hilfeabschnitt = HILFE[punkt.kennung]
    eintraege.set(
      punkt.kennung,
      [
        punkt.text,
        textAus(inhalt.wozu),
        textAus(inhalt.werZusatz),
        textAus(inhalt.soGehtEs),
        textAus(inhalt.woraufAchten),
      ].join(' '),
    )
  }

  // Die Schluessel sind genau die Kartenkennungen: einstieg, begriffe und
  // jeder Menuepunkt ausser der Hilfe — `satisfies` in inhalt.tsx sichert,
  // dass HILFE zu jedem davon einen Abschnitt hat. Object.fromEntries kennt
  // den Schluesseltyp nicht; suchindex.test.ts misst die Vollstaendigkeit.
  return Object.fromEntries(eintraege) as Record<Kartenkennung, string>
}

export const SUCHTEXT: Readonly<Record<Kartenkennung, string>> = baueSuchtext()
