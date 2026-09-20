import { describe, expect, it } from 'vitest'
import { alleMenuepunkte } from '../lib/navigation'
import { EINSTIEG, GLOSSAR, HILFE } from './inhalt'

/**
 * Gemessen wird die KONSISTENZ, nicht die Formulierung: Zu jedem Menuepunkt
 * gibt es genau einen Abschnitt und umgekehrt.
 *
 * `satisfies Record<Hilfekennung, Hilfeabschnitt>` in inhalt.tsx faengt den
 * fehlenden Abschnitt schon beim Uebersetzen. Diese Proben sind der Gurt
 * daneben — und sie fangen die Gegenrichtung, die der Typ nicht sieht: einen
 * Abschnitt, dessen Menuepunkt jemand aus NAVIGATION entfernt hat.
 *
 * Die Datei laeuft im Projekt 'logik' (node): JSX-Literale sind Aufrufe von
 * jsx() und ergeben gewoehnliche Objekte, solange niemand sie rendert.
 */
describe('HILFE', () => {
  const kennungen = alleMenuepunkte().map((punkt) => punkt.kennung)

  it('hat zu jedem Menuepunkt ausser der Hilfe genau einen Abschnitt', () => {
    const erwartet = kennungen.filter((kennung) => kennung !== 'hilfe')

    expect(Object.keys(HILFE).sort()).toEqual([...erwartet].sort())
  })

  it('hat keinen Abschnitt ohne Menuepunkt', () => {
    // Die Gegenrichtung zum Fall darueber, und die, die der Typpruefer NICHT
    // sieht: Faellt ein Punkt aus NAVIGATION, bliebe sein Abschnitt hier
    // stehen und die Hilfe erklaerte einen Weg, den es nicht mehr gibt.
    const vorhanden = new Set<string>(kennungen)

    for (const kennung of Object.keys(HILFE)) {
      expect(vorhanden.has(kennung), `kein Menuepunkt zu "${kennung}"`).toBe(true)
    }
  })

  it('fuellt jeden Abschnitt in allen drei Pflichtfeldern', () => {
    for (const [kennung, abschnitt] of Object.entries(HILFE)) {
      expect(abschnitt.wozu, `wozu fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.soGehtEs, `soGehtEs fehlt bei "${kennung}"`).toBeTruthy()
      expect(abschnitt.woraufAchten, `woraufAchten fehlt bei "${kennung}"`).toBeTruthy()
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

  it('fuehrt jeden Begriff genau einmal', () => {
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)

    expect(new Set(begriffe).size).toBe(begriffe.length)
  })

  it('erklaert die Zwischenuebergabe neben dem Uebergabebetrag (F-57)', () => {
    // Die Liste ist thematisch gruppiert, nicht alphabetisch. Der Kontrast zum
    // Uebergabebetrag („beim Kassenabschluss") ist genau die Abgrenzung, die
    // der Leser braucht — deshalb stehen die beiden nebeneinander.
    const begriffe = GLOSSAR.map((eintrag) => eintrag.begriff)
    const uebergabe = begriffe.indexOf('Übergabebetrag')
    const zwischen = begriffe.indexOf('Zwischenübergabe')

    expect(uebergabe).toBeGreaterThanOrEqual(0)
    expect(zwischen).toBe(uebergabe + 1)
  })
})
