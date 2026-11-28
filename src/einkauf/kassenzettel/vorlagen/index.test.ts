import { describe, expect, it } from 'vitest'
import type { Vorlage, Zeilenart } from '../typen'
import { GETRAENKEHAUS_FRIESACK as HAUS } from './getraenkehaus-friesack'
import { GETRAENKELAND_FRIESACK as LAND } from './getraenkeland-friesack'
import { VORLAGEN, vorlageVon } from './index'

function werte(wert: unknown, sammler: unknown[] = []): unknown[] {
  sammler.push(wert)
  if (wert !== null && typeof wert === 'object' && !(wert instanceof RegExp)) {
    for (const w of Object.values(wert)) werte(w, sammler)
  }
  return sammler
}

describe('VORLAGEN', () => {
  it('hat eindeutige Kennungen aus [a-z0-9-]', () => {
    const kennungen = VORLAGEN.map((v) => v.kennung)
    expect(new Set(kennungen).size).toBe(kennungen.length)
    for (const k of kennungen) expect(k).toMatch(/^[a-z0-9-]+$/)
  })

  it('findet eine Vorlage ueber ihre Kennung', () => {
    expect(vorlageVon('getraenkehaus-friesack')?.name).toBe('Getränkehaus Friesack')
    expect(vorlageVon('unbekannt')).toBeNull()
  })

  it.each(VORLAGEN.map((v) => [v.kennung, v] as const))('%s: Daten ohne Funktion, ohne Flag g oder y', (_k, v) => {
    const alle = werte(v)
    expect(alle.some((w) => typeof w === 'function')).toBe(false)
    for (const w of alle) if (w instanceof RegExp) expect(w.flags).not.toMatch(/[gy]/)
    expect(v.posten[0]?.art).toBe('name')
  })

  it.each(VORLAGEN.map((v) => [v.kennung, v] as const))('%s: die Gruppen tragen name, anzahl und einzel', (_k, v) => {
    const gruppen = new Set(v.posten.flatMap((z) => [...z.muster.source.matchAll(/\(\?<(\w+)>/g)].map((t) => t[1])))
    for (const g of ['name', 'anzahl', 'einzel']) expect(gruppen).toContain(g)
  })
})

function art(v: Vorlage, a: Zeilenart['art']): RegExp {
  const z = v.posten.find((p) => p.art === a)
  if (z === undefined) throw new Error(`Zeilenart ${a} fehlt`)
  return z.muster
}

/** Prueft, dass genau die Zeilenart a an der Zeile greift, und gibt die Gruppen zurueck. */
function nur(v: Vorlage, a: Zeilenart['art'], zeile: string): Record<string, string | undefined> {
  for (const z of v.posten) {
    const t = z.muster.exec(zeile)
    if (z.art === a) expect(t, `${a} an "${zeile}"`).not.toBeNull()
    else expect(t, `${z.art} an "${zeile}"`).toBeNull()
  }
  return { ...art(v, a).exec(zeile)?.groups }
}

describe('Zeilenarten Getraenkehaus', () => {
  it.each([
    ['24224 1 Carlsberg AF 0,0% 0,5 N1', 'Carlsberg AF 0,0% 0,5'],
    ['Si 24224 1 GCarlsbergAF 0 0% 0.5 NT', 'GCarlsbergAF 0 0% 0.5'],
    ['“ 24224 1 CarlsbergAF 00% 0.5 nt', 'CarlsbergAF 00% 0.5'],
    ['24224 1 CarsbergAF 00% 05 Nr', 'CarsbergAF 00% 05'],
  ])('Name: %s', (zeile, name) => {
    expect(nur(HAUS, 'name', zeile).name).toBe(name)
  })

  it.each([
    ['2 x 1,55 0,08 A', '0,08'],
    ['bi 2 x 1,55 0.08 A', '0.08'],
    ['v 2x 1,55 0.08 a', '0.08'],
  ])('Menge: %s', (zeile, pfandJe) => {
    expect(nur(HAUS, 'menge', zeile)).toMatchObject({ anzahl: '2', einzel: '1,55', pfandJe })
  })

  it.each(['3,10 0,16 3,26', '- 3.10 016 3,26', '310 0.16 3,40'])('Betrag: %s', (zeile) => {
    nur(HAUS, 'betrag', zeile)
  })

  it.each([
    'Darum 27 112026 1616 Beleg 50 Posten 1',
    '4 Datum 27 11.2026 16 16 Beleg 50 Posten (4',
    'Dan 27.11.2026 16 16',
    '2 Datum 27 112026 1616 Beleg 50 Posten 1',
    'Datum 27 112026 1616 Beleg 50 Posten 1',
    'Datum 27.11.2026 16:16',
    'Datum 27 11.2026 16 16',
  ])('Datum gelesen: %s', (z) => {
    expect(HAUS.datum.exec(z)?.groups).toMatchObject({ tag: '27', monat: '11', jahr: '2026' })
  })

  it.each([
    'Datum 27 112026',
    'Datum 27 12026 1616',
    'TSE-Start 27.11.2026 15:16:26',
    'TSE-Ende 2026-11-27T 15.11.26 000Z',
    '24224 1 Carlsberg AF 0,0% 0,5 N1',
    '2 x 1,55 0,08 A',
    '14662 Friesack',
    'FS Markt ID 0MS00025 Filiale 29 Kasse 1',
  ])('Datum nicht gelesen: %s', (z) => {
    expect(HAUS.datum.exec(z)).toBeNull()
  })
})

describe('Zeilenarten Getraenkeland', () => {
  it('Name', () => {
    expect(nur(LAND, 'name', 'Becks Blue alkoholfrei 0,5 Flasche').name).toBe('Becks Blue alkoholfrei 0,5 Flasche')
  })

  it('Betrag', () => {
    expect(nur(LAND, 'betrag', '5x 1,30 0,08 19% 6,90')).toMatchObject({ anzahl: '5', einzel: '1,30', pfandJe: '0,08', gesamt: '6,90' })
  })

  it('Datum', () => {
    expect(LAND.datum.exec('27.11.2026 16:23:06 000-0-00-00000')?.groups).toMatchObject({ tag: '27', monat: '11', jahr: '2026' })
  })
})

describe('keine Zeilenart greift an fremden Zeilen', () => {
  const fremd = [
    'Summe Ware 3,10',
    'Ges.-Summe: EUR 3,26',
    '30 0,08 1% 6,90',
    '5 3.10 0.16 3,0',
    'FS Markt ID 0MS00025 Filiale 29 Kasse 1',
    'Datum 27 112026 1616 Beleg 50 Posten 1',
  ]
  it.each(VORLAGEN.map((v) => [v.kennung, v] as const))('%s', (_k, v) => {
    for (const z of fremd) for (const p of v.posten) expect(p.muster.test(z), `${p.art} an "${z}"`).toBe(false)
  })
})
