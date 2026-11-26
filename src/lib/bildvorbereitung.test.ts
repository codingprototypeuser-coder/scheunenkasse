import { describe, expect, it } from 'vitest'
import {
  alsPgm,
  findePapier,
  halbierSchritte,
  kontrastStrecken,
  skaliereRahmen,
  zielMass,
  zuGrau,
} from './bildvorbereitung'

/** Bild der Seitenlaenge 256: Grund, Papierrechteck, vereinzelte Textpunkte darin. */
function bild(grund: number, papier: number, text: number): Uint8Array {
  const g = new Uint8Array(256 * 256).fill(grund)
  for (let y = 20; y <= 240; y++) {
    for (let x = 60; x <= 200; x++) {
      // Vereinzelte Punkte (5 %), keine Linien: sie wuerden die 4er-Nachbarschaft zerschneiden
      g[y * 256 + x] = x % 5 === 0 && y % 4 === 0 ? text : papier
    }
  }
  return g
}

describe('zuGrau', () => {
  it('rechnet BT.601 ganzzahlig', () => {
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 255, 255,
    ])
    expect(Array.from(zuGrau(rgba, 4, 1))).toEqual([76, 150, 29, 255])
  })
})

describe('kontrastStrecken', () => {
  it('streckt 0..99 ueber den ganzen Bereich', () => {
    const ein = Uint8Array.from({ length: 100 }, (_, i) => i)
    const aus = kontrastStrecken(ein)
    expect(aus[0]).toBe(0)
    expect(aus[50]).toBe(129)
    expect(aus[99]).toBe(255)
  })

  it('laesst konstante Eingabe unveraendert, aber als Kopie', () => {
    const ein = new Uint8Array(10).fill(77)
    const aus = kontrastStrecken(ein)
    expect(aus).toEqual(ein)
    expect(aus).not.toBe(ein)
  })
})

describe('alsPgm', () => {
  it('schreibt Kopfzeile P5 und die Pixel', () => {
    const pgm = alsPgm(Uint8Array.from([1, 2, 3, 4, 5, 6]), 3, 2)
    expect(pgm.length).toBe(17)
    expect(new TextDecoder().decode(pgm.slice(0, 11))).toBe('P5\n3 2\n255\n')
    expect(Array.from(pgm.slice(11))).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('findePapier', () => {
  it('findet helles Papier auf dunklem Grund', () => {
    expect(findePapier(bild(120, 230, 30), 256, 256)).toEqual({
      x0: 60,
      y0: 20,
      x1: 200,
      y1: 240,
    })
  })

  it('trennt Papier von hellem Stoff (zweite Stufe)', () => {
    expect(findePapier(bild(200, 245, 30), 256, 256)).toEqual({
      x0: 60,
      y0: 20,
      x1: 200,
      y1: 240,
    })
  })

  it('nimmt bei ganz weissem Bild das ganze Bild', () => {
    const weiss = new Uint8Array(256 * 256).fill(255)
    expect(findePapier(weiss, 256, 256)).toEqual({ x0: 0, y0: 0, x1: 255, y1: 255 })
  })

  it('gibt null, wenn die hellste Flaeche unter 5 % bleibt', () => {
    const g = new Uint8Array(256 * 256).fill(20)
    // 3 % der Flaeche: 1966 Pixel
    for (let i = 0; i < 1966; i++) g[i] = 250
    expect(findePapier(g, 256, 256)).toBeNull()
  })
})

describe('findePapier bei Lichtverlauf und hellem Untergrund', () => {
  it('behaelt den ganzen Zettel, wenn das Licht ueber das Papier abfaellt', () => {
    const b = 192
    const h = 256
    const g = new Uint8Array(b * h).fill(60)
    for (let y = 10; y <= 245; y++) {
      const hell = Math.round(245 - ((y - 10) * (245 - 180)) / (245 - 10))
      for (let x = 60; x <= 130; x++) {
        g[y * b + x] = x % 5 === 0 && y % 4 === 0 ? 30 : hell
      }
    }
    expect(findePapier(g, b, h)).toEqual({ x0: 60, y0: 10, x1: 130, y1: 245 })
  })

  // Heller Stoff (200) mit Papier (245) bis Spalte breiteStoff - 1, rechts dunkel (20).
  function stoffBild(breiteStoff: number): Uint8Array {
    const g = new Uint8Array(256 * 256).fill(20)
    for (let y = 0; y < 256; y++) for (let x = 0; x < breiteStoff; x++) g[y * 256 + x] = 200
    for (let y = 40; y <= 200; y++) for (let x = 60; x <= 150; x++) g[y * 256 + x] = 245
    return g
  }

  it('r1 knapp unter 70 %: die erste Schwelle gilt, der Stoff gehoert zum Rahmen', () => {
    // 176 / 256 = 68,75 %
    expect(findePapier(stoffBild(176), 256, 256)).toEqual({ x0: 0, y0: 0, x1: 175, y1: 255 })
  })

  it('r1 knapp ueber 70 %: die zweite Schwelle gilt, nur das Papier bleibt', () => {
    // 182 / 256 = 71,1 %
    expect(findePapier(stoffBild(182), 256, 256)).toEqual({ x0: 60, y0: 40, x1: 150, y1: 200 })
  })
})

describe('skaliereRahmen', () => {
  it('rechnet einschliesslich und kappt', () => {
    expect(
      skaliereRahmen({ x0: 10, y0: 20, x1: 99, y1: 199 }, 4, 4, 1000, 1000),
    ).toEqual({ x0: 40, y0: 80, x1: 399, y1: 799 })
    expect(
      skaliereRahmen({ x0: 0, y0: 0, x1: 255, y1: 255 }, 4, 4, 1000, 1000),
    ).toEqual({ x0: 0, y0: 0, x1: 999, y1: 999 })
  })
})

describe('zielMass', () => {
  it('skaliert auf die Zielbreite', () => {
    expect(zielMass(1000, 3000, 700)).toEqual({ breite: 700, hoehe: 2100 })
  })
  it('skaliert auch hoch', () => {
    expect(zielMass(300, 900, 700)).toEqual({ breite: 700, hoehe: 2100 })
  })
  it('haelt die Flaeche unter 6 000 000', () => {
    expect(zielMass(1000, 20000, 700)).toEqual({ breite: 547, hoehe: 10954 })
  })
})

describe('halbierSchritte', () => {
  it('halbiert bis kurz vor die Zielbreite', () => {
    expect(halbierSchritte(3000, 8000, 700)).toEqual([
      { breite: 1500, hoehe: 4000 },
      { breite: 750, hoehe: 2000 },
    ])
  })
  it('braucht keinen Schritt, wenn die Haelfte schon unter dem Ziel liegt', () => {
    expect(halbierSchritte(1000, 3000, 700)).toEqual([])
  })
  it('laesst Schritte ueber 6 MP aus', () => {
    const s = halbierSchritte(8000, 6000, 700)
    expect(s[0]).toEqual({ breite: 2000, hoehe: 1500 })
    expect(s[1]).toEqual({ breite: 1000, hoehe: 750 })
    expect(s).toHaveLength(2)
  })
})
