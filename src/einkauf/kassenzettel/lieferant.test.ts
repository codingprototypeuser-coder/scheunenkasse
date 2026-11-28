import { describe, expect, it } from 'vitest'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import {
  hinweisZumGeschaeft,
  lieferantAusVorlage,
  lieferantVorschlag,
  namensvorschlag,
  namensvorschlagFuer,
  passendeLieferanten,
} from './lieferant'
import type { ZettelLieferant } from './typen'
import { leseZettelMitVorlagen } from './wahl'

const LIEFERANTEN: ZettelLieferant[] = [
  { id: 'l1', name: 'Hoffmann', aktiv: true },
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
      { id: 'a', name: 'Hoffmann', aktiv: true },
      { id: 'b', name: 'Hoffmann Getränke', aktiv: true },
    ]
    expect(lieferantVorschlag(['HOFFMANN GETRÄNKE'], zwei)).toBeNull()
  })

  it('zerlegt Namen an Nicht-Buchstaben', () => {
    expect(lieferantVorschlag(['Getränke Hoffmann'], [{ id: 'x', name: 'Getränke-Hoffmann', aktiv: true }])).toBe('x')
  })

  describe('alle Namenswoerter muessen im Kopf stehen (B1)', () => {
    const geschaefte: ZettelLieferant[] = [
      { id: 'aldi', name: 'Aldi', aktiv: true },
      { id: 'haus', name: 'Getränkehaus Friesack', aktiv: true },
    ]

    it('schlaegt bei einem fremden Geschaeft im selben Ort nichts vor', () => {
      const kopf = ['Gebr. Fürstenberg GmbH', 'Klessener Str. 35 a', '14662 Friesack']
      expect(lieferantVorschlag(kopf, geschaefte)).toBeNull()
    })

    it('schlaegt das Getraenkehaus vor, wenn sein ganzer Name im Kopf steht', () => {
      const kopf = ['Getränkehaus Friesack', 'Hamburger Str 10', '14662 Friesack']
      expect(lieferantVorschlag(kopf, geschaefte)).toBe('haus')
    })

    it('schlaegt ein Geschaeft mit einem Namenswort weiter vor', () => {
      expect(lieferantVorschlag(['ALDI SAGT DANKE', 'Musterstr. 1'], geschaefte)).toBe('aldi')
    })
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

describe('passendeLieferanten', () => {
  it('nennt aktive und inaktive Treffer, nach der Wortregel', () => {
    const haus: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: false }
    const aldi: ZettelLieferant = { id: 'l1', name: 'Aldi', aktiv: true }
    expect(passendeLieferanten('Getränkehaus Friesack', [haus, aldi])).toEqual([haus])
  })
})

describe('hinweisZumGeschaeft', () => {
  const haus: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true }
  const aldi: ZettelLieferant = { id: 'l1', name: 'Aldi', aktiv: true }
  const lang = 'Kassenzettel von „Getränkehaus Friesack“. Dieses Geschäft gibt es noch nicht.'
  const kurz = 'Kassenzettel von „Getränkehaus Friesack“.'
  const GH = 'getraenkehaus-friesack'

  it('H1: ohne Geschaeft nur der Kopfsatz, und nur bei Kopf', () => {
    expect(hinweisZumGeschaeft(null, { lieferantId: '', lieferantAusKopf: true }, [aldi])).toBe('aus dem Kopf erkannt')
    expect(hinweisZumGeschaeft(null, { lieferantId: '', lieferantAusKopf: false }, [aldi])).toBeNull()
  })
  it('H2: aus der Vorlage vorgewaehlt', () => {
    expect(hinweisZumGeschaeft(GH, { lieferantId: 'l3', lieferantAusKopf: true }, [haus])).toBe('Erkannt am Kassenzettel.')
  })
  it('H3: leer und kein Treffer', () => {
    expect(hinweisZumGeschaeft(GH, { lieferantId: '', lieferantAusKopf: false }, [aldi])).toBe(lang)
  })
  it('H4: leer und das Passende ist inaktiv (Review Focus 2)', () => {
    expect(hinweisZumGeschaeft(GH, { lieferantId: '', lieferantAusKopf: false }, [{ ...haus, aktiv: false }])).toBe(kurz)
  })
  it('H5: leer und mehrere passen (Review Focus 2)', () => {
    const zweites: ZettelLieferant = { id: 'l6', name: 'Getränkehaus', aktiv: true }
    expect(hinweisZumGeschaeft(GH, { lieferantId: '', lieferantAusKopf: false }, [haus, zweites])).toBe(kurz)
  })
  it('H6: ein anderes Geschaeft im Feld nennt das des Kassenzettels (Spezifikation 3.26)', () => {
    expect(hinweisZumGeschaeft(GH, { lieferantId: 'l1', lieferantAusKopf: false }, [aldi, haus])).toBe(kurz)
  })
  it('H6b: das passende Geschaeft von Hand gewaehlt, kein Satz', () => {
    expect(hinweisZumGeschaeft(GH, { lieferantId: 'l3', lieferantAusKopf: false }, [aldi, haus])).toBeNull()
    // Einwortname wie in prod: „Getränkehaus“ passt zu „Getränkehaus Friesack“.
    const prod: ZettelLieferant = { id: 'l7', name: 'Getränkehaus', aktiv: true }
    expect(hinweisZumGeschaeft(GH, { lieferantId: 'l7', lieferantAusKopf: false }, [aldi, prod])).toBeNull()
  })
  it('H7: unbekannte Kennung wie ohne Geschaeft', () => {
    expect(hinweisZumGeschaeft('unbekannt', { lieferantId: '', lieferantAusKopf: true }, [aldi])).toBe('aus dem Kopf erkannt')
  })
})
