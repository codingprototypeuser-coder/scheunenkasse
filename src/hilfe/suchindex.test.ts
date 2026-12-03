import { describe, expect, it } from 'vitest'
import { enthaeltAlle, suchwoerter } from '../lib/suche'
import { HILFE } from './inhalt'
import { SUCHTEXT } from './suchindex'

/**
 * Der Suchindex entsteht einmal beim Laden des Moduls aus dem JSX des
 * Inhalts. Gemessen wird, dass jede Karte darin steht und dass der Text das
 * traegt, was jemand am Tresen tippen wuerde — nicht der Wortlaut.
 */
describe('SUCHTEXT', () => {
  it('fuehrt jede Karte mit nicht leerem Text', () => {
    const erwartet = ['einstieg', 'begriffe', 'neuigkeiten', ...Object.keys(HILFE)].sort()

    expect(Object.keys(SUCHTEXT).sort()).toEqual(erwartet)
    for (const [kennung, text] of Object.entries(SUCHTEXT)) {
      expect(text.trim(), `Suchtext zu "${kennung}"`).not.toBe('')
    }
  })

  it('enthaelt den Titel der Karte', () => {
    expect(enthaeltAlle(SUCHTEXT.einstieg, ['erste', 'schritte'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.zaehlung, ['nachzählen'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['begriffe'])).toBe(true)
  })

  it('enthaelt den Inhalt der Karte', () => {
    expect(enthaeltAlle(SUCHTEXT.kasse, ['kassieren'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['rücknahme-bon'])).toBe(true)
  })

  it('nimmt das „Früher: …" der Begriffe mit, damit alte Wörter finden', () => {
    // Spezifikation 3.0: Wer „Mindestbestand" oder „Storno" gewohnt ist,
    // findet die Begriffe-Karte, und dort steht das neue Wort.
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['mindestbestand'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['nachbestellen', 'ab'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['storno'])).toBe(true)
    expect(enthaeltAlle(SUCHTEXT.begriffe, ['bon', 'zurücknehmen'])).toBe(true)
  })

  it.each(['Abschluss', 'Stammdaten', 'Artikel', 'Kategorien', 'Zählung', 'Auswertungen', 'Monatsabschluss', 'Kasse eröffnen'])(
    'findet mit dem alten Menue- oder Knopfnamen „%s" die Begriffe-Karte',
    (alt) => {
      // Gemessen wird die SUCHE, nicht das Muster: Die Suche vergleicht
      // Teilwoerter, und „kategorien" steht nicht in „kategorie".
      expect(enthaeltAlle(SUCHTEXT.begriffe, suchwoerter(alt))).toBe(true)
    },
  )

  it('nimmt die Beschriftungen der Bloecke nicht mit', () => {
    // „Gut zu wissen" steht an JEDER Karte (3.75), im Index traefe es jede und
    // damit keine. „Beispiel" fehlt hier mit Absicht: Das Wort darf im Text
    // selbst vorkommen (beim Begriff zum Auffuellen).
    for (const [kennung, text] of Object.entries(SUCHTEXT)) {
      expect(enthaeltAlle(text, ['gut zu wissen']), `"Gut zu wissen" in "${kennung}"`).toBe(false)
    }
  })
})
