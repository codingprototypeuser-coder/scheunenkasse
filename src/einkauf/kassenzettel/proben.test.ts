import { describe, expect, it } from 'vitest'
import { unterschiedText } from '../../lib/money'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import type { GelesenerZettel, ZettelPosten } from './typen'
import { pruefeZettel, stimmtStreng, waehleLauf } from './proben'

const keine: ReadonlySet<number> = new Set()
const synthetisch = (...zeilen: string[]) => leseZettel(zeilen.join('\n'))

describe('pruefeZettel', () => {
  it('lidl-2018: stimmt, nicht schwach, ohne davon-Zeilen', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['lidl-2018']), keine)
    expect(p.gelesenCent).toBe(1054)
    expect(p.unterschiedCent).toBe(0)
    expect(p.stimmt).toBe(true)
    expect(p.schwach).toBe(false)
    expect(p.davonWare).toBeNull()
    expect(p.davonPfand).toBeNull()
  })

  it('rewe-2018: Summe aus gegeben minus Rueckgeld', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['rewe-2018']), keine)
    expect(p.gelesenCent).toBe(188)
    expect(p.summeCent).toBe(188)
    expect(p.summeQuelle).toBe('gegeben_minus_rueckgeld')
    expect(p.stimmt).toBe(true)
  })

  it('aldi-2026: es fehlen 69 Cent', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['aldi-2026']), keine)
    expect(p.gelesenCent).toBe(2347)
    expect(p.summeCent).toBe(2416)
    expect(p.unterschiedCent).toBe(-69)
    expect(p.stimmt).toBe(false)
    expect(unterschiedText(p.unterschiedCent as number)).toBe('Es fehlen 0,69 €')
  })

  it('hoffmann-links ohne Korrektur: 900 Cent zu wenig, davon-Zeilen zeigen es', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['hoffmann-links']), keine)
    expect(p.gelesenCent).toBe(6645)
    expect(p.unterschiedCent).toBe(-900)
    expect(p.davonWare).toEqual({ zettelCent: 5995, gelesenCent: 5095 })
    expect(p.davonPfand).toEqual({ zettelCent: 1550, gelesenCent: 1550 })
  })

  it('hoffmann-links mit angenommener Korrektur von Posten 0: stimmt', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['hoffmann-links']), new Set([0]))
    expect(p.gelesenCent).toBe(7545)
    expect(p.stimmt).toBe(true)
    expect(p.davonWare).toEqual({ zettelCent: 5995, gelesenCent: 5995 })
  })

  it('hoffmann-rechts: stimmt, aber schwach (eine Ware, Menge abgeleitet)', () => {
    const p = pruefeZettel(leseZettel(FIXTUREN['hoffmann-rechts']), keine)
    expect(p.gelesenCent).toBe(6036)
    expect(p.summeCent).toBe(6036)
    expect(p.stimmt).toBe(true)
    expect(p.schwach).toBe(true)
    expect(p.davonWare).toEqual({ zettelCent: 4796, gelesenCent: 4796 })
    expect(p.davonPfand).toEqual({ zettelCent: 1240, gelesenCent: 1240 })
  })

  it('eine Warenzeile ohne Mengenzeile: stimmt und schwach', () => {
    const p = pruefeZettel(synthetisch('EUR', 'Cola 2,97', 'Summe 2,97'), keine)
    expect(p.stimmt).toBe(true)
    expect(p.schwach).toBe(true)
  })

  it('eine Warenzeile mit unabhaengiger Mengenzeile: nicht schwach', () => {
    const p = pruefeZettel(synthetisch('EUR', 'Cola 2,97', '3 x 0,99', 'Summe 2,97'), keine)
    expect(p.stimmt).toBe(true)
    expect(p.schwach).toBe(false)
  })

  it('ohne Summe behauptet die Probe nichts', () => {
    const p = pruefeZettel(synthetisch('EUR', 'Cola 2,97', 'Wasser 0,49'), keine)
    expect(p.summeCent).toBeNull()
    expect(p.unterschiedCent).toBeNull()
    expect(p.stimmt).toBe(false)
  })
})

describe('waehleLauf', () => {
  const aldi = () => leseZettel(FIXTUREN['aldi-2026'])
  const lidl = () => leseZettel(FIXTUREN['lidl-2018'])

  it('nimmt den zweiten Lauf nur, wenn er stimmt und der erste nicht', () => {
    const a = aldi()
    const l = lidl()
    expect(waehleLauf(a, l)).toBe(l)
    expect(waehleLauf(l, a)).toBe(l)
  })

  it('bleibt beim ersten, wenn keiner stimmt (zwei getrennte Lesungen)', () => {
    const erster = aldi()
    const zweiter = aldi()
    expect(waehleLauf(erster, zweiter)).toBe(erster)
  })
})

describe('stimmtStreng', () => {
  const posten = (nr: number, art: 'ware' | 'pfand', betragCent: number): ZettelPosten => ({
    nr,
    text: art,
    roh: art,
    art,
    betragCent,
    menge: null,
    korrektur: null,
    gehoertZu: art === 'pfand' ? 0 : null,
    packungsvorschlag: null,
    artikelnummer: null,
    marken: [],
  })
  const zettel = (
    summeCent: number | null,
    davon: { wareCent: number | null; pfandCent: number | null },
  ): GelesenerZettel => ({
    kopf: [],
    posten: [posten(0, 'ware', 310), posten(1, 'pfand', 16)],
    nichtZugeordnet: [],
    summeCent,
    summeQuelle: summeCent === null ? null : 'summenzeile',
    davon,
    datum: null,
    vorlage: null,
    geschaeft: null,
  })
  const ohne = { wareCent: null, pfandCent: null }

  it('stimmt ohne davon, wenn die Summe stimmt', () => {
    expect(stimmtStreng(zettel(326, ohne))).toBe(true)
  })

  it('stimmt auch mit passendem davon', () => {
    expect(stimmtStreng(zettel(326, { wareCent: 310, pfandCent: 16 }))).toBe(true)
  })

  it('stimmt nicht, wenn eine davon-Probe abweicht', () => {
    expect(stimmtStreng(zettel(326, { wareCent: 310, pfandCent: 15 }))).toBe(false)
  })

  it('stimmt nicht, wenn die Summe nicht stimmt', () => {
    expect(stimmtStreng(zettel(327, { wareCent: 310, pfandCent: 16 }))).toBe(false)
    expect(stimmtStreng(zettel(null, ohne))).toBe(false)
  })
})
