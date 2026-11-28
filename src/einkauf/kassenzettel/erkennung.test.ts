import { describe, expect, it } from 'vitest'
import { erkenneVorlage } from './erkennung'
import { FIXTUREN } from './fixtures'

const zeilen = (...z: string[]) => z.join('\n')

describe('erkenneVorlage', () => {
  it('erkennt ueber die Nummer, auch als letzte Zeile hinter Betraegen', () => {
    expect(erkenneVorlage(zeilen('Irgendwas', '1,00', '2,00', 'StNr: 4079/184/00804'))?.kennung).toBe('getraenkeland-friesack')
    expect(erkenneVorlage(zeilen('Irgendwas', '1,00', '2,00', 'Unsere USt-ID DE203465027'))?.kennung).toBe('getraenkehaus-friesack')
  })

  it('erkennt ueber Woerter im Kopf, auch mit ae', () => {
    expect(erkenneVorlage(zeilen('Getränkehaus Friesack', 'Hamburger Str. 10', '1,00'))?.kennung).toBe('getraenkehaus-friesack')
    expect(erkenneVorlage(zeilen('Getraenkehaus Friesack', 'Hamburger Str. 10', '1,00'))?.kennung).toBe('getraenkehaus-friesack')
  })

  it('E-P1: der Geschaeftsname allein genuegt nicht', () => {
    expect(erkenneVorlage(zeilen('Getränkehaus', 'Musterweg 3', '1,00'))).toBeNull()
    expect(erkenneVorlage(zeilen('GETRÄNKELAND', 'Musterweg 3', '1,00'))).toBeNull()
  })

  it('erkennt das Getraenkeland ueber Name plus ein weiteres Wort, ohne Nummer', () => {
    expect(erkenneVorlage(zeilen('GETRÄNKELAND', 'Klessener Straße 36', '1,00'))?.kennung).toBe('getraenkeland-friesack')
  })

  it('Review Focus 1: ein anderes Geschaeft in Friesack ergibt keine Vorlage', () => {
    expect(erkenneVorlage(zeilen('Gebr. Fürstenberg GmbH', 'Klessener Straße 35a', '14662 Friesack', 'DachZ Klammer 59,21'))).toBeNull()
    expect(erkenneVorlage(zeilen('Hamburger Str. 10', '14662 Friesack', '1,00'))).toBeNull()
  })

  it('der Kopf endet an der ersten Betragszeile', () => {
    expect(erkenneVorlage(zeilen('1,00', 'Getränkehaus Friesack', 'Hamburger Str. 10'))).toBeNull()
  })

  it('der Kopf hat hoechstens 20 Zeilen', () => {
    const fuell = Array.from({ length: 20 }, (_, i) => `Fuellzeile ${String.fromCharCode(97 + i)}`)
    expect(erkenneVorlage(zeilen(...fuell, 'Getränkehaus Friesack', 'Hamburger Str. 10'))).toBeNull()
  })

  it('zwei passende Vorlagen ergeben keine', () => {
    expect(erkenneVorlage(zeilen('Kopf', '1,00', 'DE203465027', 'StNr 4079/184/00804'))).toBeNull()
  })

  const bisherige = ['lidl-2018', 'edeka-2018', 'rewe-2018', 'aldi-2026', 'hoffmann-links', 'hoffmann-rechts'] as const

  it.each(bisherige)('Fixture %s erkennt keine Vorlage', (name) => {
    expect(erkenneVorlage(FIXTUREN[name])).toBeNull()
  })

  it.each(['getraenkehaus-app-700', 'getraenkehaus-app-1050', 'getraenkehaus-sauber'] as const)(
    'Fixture %s erkennt das Getraenkehaus Friesack',
    (name) => {
      expect(erkenneVorlage(FIXTUREN[name])?.kennung).toBe('getraenkehaus-friesack')
    },
  )

  it('Fixture getraenkeland-sauber erkennt das Getraenkeland Friesack', () => {
    expect(erkenneVorlage(FIXTUREN['getraenkeland-sauber'])?.kennung).toBe('getraenkeland-friesack')
  })

  it('E-P6: im echten Getraenkeland-Text fehlen Nummer und Geschaeftsname, also greift keine Vorlage', () => {
    expect(erkenneVorlage(FIXTUREN['getraenkeland-app-1050'])).toBeNull()
  })
})
