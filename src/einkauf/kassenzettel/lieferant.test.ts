import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import { lieferantAusVorlage, lieferantVorschlag, namensvorschlag, namensvorschlagFuer } from './lieferant'
import type { ZettelLieferant } from './typen'
import { leseZettelMitVorlagen } from './wahl'

const LIEFERANTEN: ZettelLieferant[] = [
  { id: 'l1', name: 'Getränke Hoffmann', aktiv: true },
  { id: 'l2', name: 'Lidl', aktiv: true },
  { id: 'l3', name: 'Edeka', aktiv: true },
  { id: 'l4', name: 'Hoffmann alt', aktiv: false },
]

const kopfVon = (name: keyof typeof FIXTUREN) => leseZettel(FIXTUREN[name]).kopf

describe('lieferantVorschlag', () => {
  it('erkennt Hoffmann rechts, links ("HOFF MANN") und Edeka', () => {
    expect(lieferantVorschlag(kopfVon('hoffmann-rechts'), LIEFERANTEN)).toBe('l1')
    expect(lieferantVorschlag(kopfVon('hoffmann-links'), LIEFERANTEN)).toBe('l1')
    expect(lieferantVorschlag(kopfVon('edeka-2018'), LIEFERANTEN)).toBe('l3')
  })

  it('liefert null, wenn nichts oder nicht eindeutig passt', () => {
    expect(lieferantVorschlag(kopfVon('lidl-2018'), LIEFERANTEN)).toBeNull()
    expect(lieferantVorschlag(kopfVon('aldi-2026'), LIEFERANTEN)).toBeNull()
    const zwei: ZettelLieferant[] = [
      { id: 'a', name: 'Hoffmann Nord', aktiv: true },
      { id: 'b', name: 'Hoffmann Süd', aktiv: true },
    ]
    expect(lieferantVorschlag(['HOFFMANN'], zwei)).toBeNull()
  })

  it('zerlegt Namen an Nicht-Buchstaben', () => {
    expect(lieferantVorschlag(['Hoffmann'], [{ id: 'x', name: 'Getränke-Hoffmann', aktiv: true }])).toBe('x')
  })
})

describe('namensvorschlag', () => {
  it('nimmt die erste Zeile mit fuenf Buchstaben in Folge', () => {
    expect(namensvorschlag(kopfVon('edeka-2018'))).toBe('HDEKA')
    expect(namensvorschlag(kopfVon('hoffmann-rechts'))).toBe('HOFFMANN')
    expect(namensvorschlag(['', '|  Getränke Müller  |', 'Str. 1'])).toBe('Getränke Müller')
  })

  it('liefert leer ohne passende Zeile', () => {
    expect(namensvorschlag([])).toBe('')
    expect(namensvorschlag(['12', '--'])).toBe('')
  })

  it('kuerzt auf hoechstens 100 Zeichen', () => {
    expect(namensvorschlag(['a'.repeat(150)])).toHaveLength(100)
  })
})

describe('lieferantAusVorlage', () => {
  const haus: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true }
  const land: ZettelLieferant = { id: 'l4', name: 'Getränkeland Friesack', aktiv: true }
  const von = (ls: ZettelLieferant[]) => lieferantAusVorlage('Getränkehaus Friesack', ls)

  it('waehlt den Lieferanten, dessen Woerter alle im Vorlagennamen stehen', () => {
    expect(von([haus, land])).toBe('l3')
    expect(von([{ id: 'x', name: 'Getränkehaus', aktiv: true }])).toBe('x')
  })

  it('liefert null ohne Treffer, ohne Wort ab vier Buchstaben, bei inaktivem oder mehrfachem Treffer', () => {
    expect(von([land])).toBeNull()
    expect(von([{ id: 'h', name: 'HIT', aktiv: true }])).toBeNull()
    expect(von([{ ...haus, aktiv: false }])).toBeNull()
    expect(von([{ id: 'a', name: 'Getränkehaus', aktiv: true }, haus])).toBeNull()
  })
})

describe('namensvorschlagFuer', () => {
  it('nimmt den Vorlagennamen, sonst den Vorschlag aus dem Kopf', () => {
    expect(namensvorschlagFuer(leseZettelMitVorlagen(FIXTUREN['getraenkehaus-app-1050']))).toBe('Getränkehaus Friesack')
    expect(namensvorschlagFuer(leseZettelMitVorlagen(FIXTUREN['lidl-2018']))).toBe('Heegermühlerstr. 1')
  })

  it('nimmt den Vorlagennamen auch, wenn das allgemeine Ergebnis gewann (I-1)', () => {
    const text = FIXTUREN['getraenkehaus-sauber'].replace(' N1', '')
    const z = leseZettelMitVorlagen(text)
    expect(z.vorlage).toBeNull()
    expect(z.geschaeft).toBe('getraenkehaus-friesack')
    expect(namensvorschlagFuer(z)).toBe('Getränkehaus Friesack')
  })
})
