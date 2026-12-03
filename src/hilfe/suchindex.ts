import { alleMenuepunkte } from '../lib/navigation'
import { EINSTIEG, GLOSSAR, HILFE } from './inhalt'
import type { Hilfeabschnitt, Kartenkennung } from './inhalt'
import { textAus } from './suchtext'
import { NEUIGKEITEN } from './neuigkeiten'

/**
 * Der Suchtext je Karte — EINMAL beim Laden des Moduls aus dem JSX gezogen,
 * nicht bei jedem Tastendruck und nicht aus dem gerenderten DOM: Das DOM
 * einer geschlossenen Karte ist zwar da, aber die Suche soll nicht davon
 * abhaengen, was gerade gerendert ist.
 *
 * WAS HINEINGEHT: Titel, Wozu, der Zusatz zu „Wer darf", die Schritte, das
 * Beispiel und „Gut zu wissen“ (3.75); beim Einstieg der Titel „Erste
 * Schritte" und sein Text; bei den Begriffen jeder Begriff mit seiner
 * Erklaerung. Die Beschriftungen der Bloecke („Beispiel", „Gut zu wissen")
 * NICHT: Sie stehen an jeder Karte und traefen deshalb jede —
 * suchindex.test.ts misst das.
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
    // Spezifikation 3.64: die Versionen und ihre Saetze, wie die Karte sie zeigt.
    [
      'neuigkeiten',
      ['Was ist neu', ...NEUIGKEITEN.versionen.flatMap((v) => [`Version ${v.version}`, ...v.punkte])].join(' '),
    ],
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
        textAus(inhalt.beispiel),
        textAus(inhalt.gutZuWissen),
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
