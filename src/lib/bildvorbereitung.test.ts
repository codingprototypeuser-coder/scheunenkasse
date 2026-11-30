import { describe, expect, it, vi } from 'vitest'
import {
  AUSGLEICH_ZIEL,
  alsPgm,
  findePapier,
  halbierSchritte,
  hintergrundAusgleichen,
  kiGueten,
  kiMass,
  kodiereFuerKi,
  kontrastStrecken,
  skaliereRahmen,
  zielMass,
  zuGrau,
  type Rahmen,
} from './bildvorbereitung'
import { KI_BILD } from './kassenzettelki'
import { TexterkennungsFehler } from './texterkennung'

const B = 288
const H = 512

interface Szene {
  grund?: number
  papier?: number
  /** Linke und rechte Papierkante bei der oberen Zeile; Werte ausserhalb des Bildes sind erlaubt. */
  links?: number
  rechts?: number
  oben?: number
  unten?: number
  /** Verschiebung der Kanten von der oberen zur unteren Zeile, in Pixeln (Neigung). */
  neigung?: number
  /** Amplitude der Steinkoernung auf dem Grund. */
  koernung?: number
  /** Nach dem Zeichnen: Rechtecke, die mit dem Grund ueberdeckt werden (Hand). */
  verdeckt?: { x0: number; y0: number; x1: number; y1: number }[]
  /** Zeilen, in denen alles auf diesen Anteil abgedunkelt wird (Schattenband). */
  schatten?: { y0: number; y1: number; faktor: number }
}

/** Zettel auf Untergrund: Papier mit vereinzelten Textpunkten, Grund mit deterministischer Koernung. */
function szene(o: Szene = {}): Uint8Array {
  const { grund = 100, papier = 230, links = 70, rechts = 210, oben = 40, unten = 470 } = o
  const { neigung = 0, koernung = 10 } = o
  let zufall = 12345
  const rauschen = () => {
    zufall = (zufall * 1103515245 + 12345) % 2147483648
    return (zufall / 2147483648 - 0.5) * 2 * koernung
  }
  const g = new Uint8Array(B * H)
  for (let y = 0; y < H; y++) {
    const t = (y - oben) / (unten - oben)
    const l = links + neigung * t
    const r = rechts + neigung * t
    for (let x = 0; x < B; x++) {
      const drin = y >= oben && y <= unten && x >= l && x <= r
      // Vereinzelte Punkte (5 %), keine Linien
      const wert = drin ? (x % 5 === 0 && y % 4 === 0 ? 40 : papier) : grund + rauschen()
      g[y * B + x] = Math.max(0, Math.min(255, Math.round(wert)))
    }
  }
  for (const v of o.verdeckt ?? []) {
    for (let y = v.y0; y <= v.y1; y++) for (let x = v.x0; x <= v.x1; x++) g[y * B + x] = grund
  }
  if (o.schatten) {
    const sch = o.schatten
    for (let y = sch.y0; y <= sch.y1; y++) {
      for (let x = 0; x < B; x++) g[y * B + x] = Math.round(g[y * B + x]! * sch.faktor)
    }
  }
  return g
}

/** Der Rahmen deckt das ganze Papier (Umschliessendes der geneigten Kanten) und ist nicht viel groesser. */
function deckt(
  r: Rahmen | null,
  papier: { x0: number; y0: number; x1: number; y1: number },
  zugabe = 12,
) {
  expect(r).not.toBeNull()
  if (!r) return
  expect(r.x0).toBeLessThanOrEqual(papier.x0)
  expect(r.x1).toBeGreaterThanOrEqual(papier.x1)
  expect(r.y0).toBeLessThanOrEqual(papier.y0)
  expect(r.y1).toBeGreaterThanOrEqual(papier.y1)
  expect(papier.x0 - r.x0).toBeLessThanOrEqual(zugabe)
  expect(r.x1 - papier.x1).toBeLessThanOrEqual(zugabe)
  expect(papier.y0 - r.y0).toBeLessThanOrEqual(zugabe)
  expect(r.y1 - papier.y1).toBeLessThanOrEqual(zugabe)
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

describe('hintergrundAusgleichen', () => {
  const b = 200
  const h = 300
  const radius = 20
  /** Senkrechter Lichtverlauf (oben dunkel, unten hell) mit dichtem Text: jedes vierte Pixel zweier Zeilen. */
  function verlauf(): { g: Uint8Array; istText: (x: number, y: number) => boolean } {
    const istText = (x: number, y: number) => x % 4 < 2 && y % 4 < 2
    const g = new Uint8Array(b * h)
    for (let y = 0; y < h; y++) {
      const grund = 100 + Math.round((y * 140) / (h - 1))
      for (let x = 0; x < b; x++) g[y * b + x] = istText(x, y) ? Math.round(grund * 0.3) : grund
    }
    return { g, istText }
  }

  it('bringt den Papiergrund oben und unten auf dieselbe Helligkeit', () => {
    const { g, istText } = verlauf()
    const aus = hintergrundAusgleichen(g, b, h, radius)
    for (const y of [40, 150, 260]) {
      let summe = 0
      let n = 0
      for (let x = 30; x < b - 30; x++) {
        if (istText(x, y)) continue
        summe += aus[y * b + x]!
        n++
      }
      expect(summe / n).toBeGreaterThan(220)
      expect(summe / n).toBeLessThan(250)
    }
  })

  it('haelt den Text dunkel, oben wie unten', () => {
    const { g, istText } = verlauf()
    const aus = hintergrundAusgleichen(g, b, h, radius)
    for (const y of [40, 150, 260]) {
      let hoechst = 0
      for (let x = 30; x < b - 30; x++) if (istText(x, y)) hoechst = Math.max(hoechst, aus[y * b + x]!)
      expect(hoechst).toBeLessThan(110)
    }
  })

  it('bringt eine gleichmaessige Flaeche auf das Ziel', () => {
    const aus = hintergrundAusgleichen(new Uint8Array(b * h).fill(200), b, h, radius)
    expect(Math.min(...aus)).toBe(AUSGLEICH_ZIEL)
    expect(Math.max(...aus)).toBe(AUSGLEICH_ZIEL)
  })

  it('verstaerkt einen ganz dunklen Grund nicht ueber die Untergrenze hinaus', () => {
    const aus = hintergrundAusgleichen(new Uint8Array(b * h).fill(10), b, h, radius)
    // 10 * 235 / 30, gerundet: nicht 235
    expect(aus[0]).toBe(78)
  })

  it('verkraftet ein Fenster, das groesser ist als das Bild, und aendert die Eingabe nicht', () => {
    const { g } = verlauf()
    const kopie = Uint8Array.from(g)
    const aus = hintergrundAusgleichen(g, b, h, 5000)
    expect(aus.length).toBe(b * h)
    expect(g).toEqual(kopie)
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
  const PAPIER = { x0: 70, y0: 40, x1: 210, y1: 470 }

  it('findet helles Papier auf dunklem Grund', () => {
    deckt(findePapier(szene(), B, H), PAPIER)
  })

  it('findet Papier auf hellem Untergrund (Stoff 200, Papier 245)', () => {
    deckt(findePapier(szene({ grund: 200, papier: 245 }), B, H), PAPIER)
  })

  it('findet einen schief gehaltenen Zettel (4 Grad) ganz', () => {
    // 430 Zeilen bei 4 Grad: die Kanten wandern um 30 Pixel
    const r = findePapier(szene({ neigung: 30 }), B, H)
    deckt(r, { x0: 70, y0: 40, x1: 240, y1: 470 }, 16)
  })

  it('findet einen Zettel, der gegen den Uhrzeigersinn geneigt ist', () => {
    const r = findePapier(szene({ neigung: -30 }), B, H)
    deckt(r, { x0: 40, y0: 40, x1: 210, y1: 470 }, 16)
  })

  it('kuerzt nicht, wenn eine Hand die linke Kante auf 15 % der Hoehe verdeckt', () => {
    const verdeckt = [{ x0: 55, y0: 150, x1: 90, y1: 215 }]
    deckt(findePapier(szene({ verdeckt }), B, H), PAPIER)
  })

  it('kuerzt nicht, wenn Hand links und rechts an verschiedenen Stellen verdeckt', () => {
    const verdeckt = [
      { x0: 55, y0: 100, x1: 90, y1: 165 },
      { x0: 195, y0: 300, x1: 225, y1: 365 },
    ]
    deckt(findePapier(szene({ verdeckt }), B, H), PAPIER)
  })

  it('kuerzt nicht bei einem Schattenband quer ueber Zettel und Grund', () => {
    const r = findePapier(szene({ schatten: { y0: 200, y1: 270, faktor: 0.45 } }), B, H)
    deckt(r, PAPIER)
  })

  it('haelt die Koernung eines hellen Steins nicht fuer Papier', () => {
    expect(findePapier(szene({ grund: 150, papier: 150, koernung: 25 }), B, H)).toBeNull()
  })

  it('Papier ragt links aus dem Bild: Rahmen bis zum Bildrand und ueber die volle Hoehe', () => {
    const r = findePapier(szene({ links: -30, rechts: 150, oben: 100, unten: 400 }), B, H)
    expect(r).not.toBeNull()
    expect(r!.x0).toBe(0)
    expect(r!.x1).toBeGreaterThanOrEqual(150)
    expect(r!.y0).toBe(0)
    expect(r!.y1).toBe(H - 1)
  })

  it('Papier ragt rechts aus dem Bild: Rahmen bis zum Bildrand und ueber die volle Hoehe', () => {
    const r = findePapier(szene({ links: 140, rechts: 330, oben: 100, unten: 400 }), B, H)
    expect(r).not.toBeNull()
    expect(r!.x0).toBeLessThanOrEqual(140)
    expect(r!.x1).toBe(B - 1)
    expect(r!.y0).toBe(0)
    expect(r!.y1).toBe(H - 1)
  })

  it('gibt null, wenn das Bild nur Papier zeigt', () => {
    expect(findePapier(szene({ links: -10, rechts: B + 10, oben: -10, unten: H + 10 }), B, H)).toBeNull()
  })

  it('gibt null bei ganz weissem Bild', () => {
    expect(findePapier(new Uint8Array(B * H).fill(255), B, H)).toBeNull()
  })

  it('gibt null, wenn die Kanten nur in kurzen, getrennten Stuecken stehen', () => {
    // Zwei Stuecke zu je 15 % der Hoehe mit grosser Luecke: zusammen 30 % Kantenanteil
    // (ueber MIN_PAAR), aber kein zusammenhaengender Streifen ueber MIN_HOEHE
    const g = szene({ oben: 40, unten: 116 })
    const zweites = szene({ oben: 300, unten: 376 })
    for (let y = 300; y <= 376; y++) for (let x = 0; x < B; x++) g[y * B + x] = zweites[y * B + x]!
    expect(findePapier(g, B, H)).toBeNull()
  })

  it('gibt null, wenn nur ein Streifen unter der Mindesthoehe Kanten hat', () => {
    // Papier nur 100 von 512 Zeilen hoch (20 %): unter MIN_HOEHE
    expect(findePapier(szene({ oben: 200, unten: 300 }), B, H)).toBeNull()
  })

  // Gegenproben (gegnerische Pruefung): Eingaben, bei denen die Suche Zeilen oder Spalten des
  // Papiers wegnehmen konnte. Ein zu grosser Rahmen oder null ist hier immer recht, ein Rahmen,
  // der Papier auslaesst, nie.
  /** Der Rahmen laesst kein Papier aus (null = ganzes Bild). */
  function ohneAbschnitt(r: Rahmen | null, p: { x0: number; y0: number; x1: number; y1: number }) {
    if (!r) return
    expect(r.x0).toBeLessThanOrEqual(p.x0)
    expect(r.x1).toBeGreaterThanOrEqual(p.x1)
    expect(r.y0).toBeLessThanOrEqual(p.y0)
    expect(r.y1).toBeGreaterThanOrEqual(p.y1)
  }

  it('kuerzt nicht, wenn eine Hand beide Kanten auf gleicher Hoehe verdeckt (zwei Laeufe)', () => {
    // Daumen links, Finger rechts, je 90 Zeilen (18 %): die Kantenstuetze zerfaellt in zwei Laeufe
    const verdeckt = [
      { x0: 55, y0: 180, x1: 75, y1: 270 },
      { x0: 205, y0: 180, x1: 225, y1: 270 },
    ]
    ohneAbschnitt(findePapier(szene({ verdeckt }), B, H), PAPIER)
  })

  it('haelt eine Falzlinie mitten im Papier nicht fuer die Papierkante', () => {
    const g = szene()
    for (let y = 40; y <= 470; y++) for (let x = 135; x < 139; x++) g[y * B + x] = Math.round(g[y * B + x]! * 0.6)
    ohneAbschnitt(findePapier(g, B, H), PAPIER)
  })

  it('haelt eine Schattenstufe, die ueber Papier und Grund laeuft, nicht fuer die Papierkante', () => {
    // links von x = 100 ist alles auf 50 % abgedunkelt: eine volle Kante ueber die ganze Bildhoehe,
    // staerker als die linke Papierkante, die nur auf 84 % der Hoehe steht
    const g = szene()
    for (let y = 0; y < H; y++) for (let x = 0; x < 100; x++) g[y * B + x] = Math.round(g[y * B + x]! * 0.5)
    ohneAbschnitt(findePapier(g, B, H), PAPIER)
  })

  it('haelt gestreiften Untergrund nicht fuer Papier (Streifen laufen ueber die ganze Hoehe)', () => {
    const g = szene({ grund: 120, koernung: 0 })
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < B; x++) {
        const imPapier = y >= 40 && y <= 470 && x >= 70 && x <= 210
        if (!imPapier) g[y * B + x] = Math.floor(x / 10) % 2 ? 160 : 80
      }
    }
    ohneAbschnitt(findePapier(g, B, H), PAPIER)
  })

  it('findet einen Zettel mit 12 Grad Neigung ganz (ueber den frueheren Suchbereich von 9 Grad)', () => {
    // 430 Zeilen bei 12 Grad: die Kanten wandern um 91 Pixel
    const r = findePapier(szene({ neigung: 91, links: 40, rechts: 150 }), B, H)
    ohneAbschnitt(r, { x0: 40, y0: 40, x1: 241, y1: 470 })
  })

  it('gibt null oder deckt alles, wenn der Zettel schraeger liegt als der Suchbereich (20 Grad)', () => {
    // 200 Zeilen bei 20 Grad: 73 Pixel Wanderung
    const r = findePapier(szene({ oben: 100, unten: 300, neigung: 73, links: 40, rechts: 150 }), B, H)
    ohneAbschnitt(r, { x0: 40, y0: 100, x1: 223, y1: 300 })
  })

  it('schneidet bei zwei Zetteln nebeneinander keinen weg', () => {
    const a = szene({ links: 20, rechts: 120 })
    const b = szene({ links: 150, rechts: 250 })
    for (let y = 0; y < H; y++) for (let x = 140; x < B; x++) a[y * B + x] = b[y * B + x]!
    ohneAbschnitt(findePapier(a, B, H), { x0: 20, y0: 40, x1: 250, y1: 470 })
  })

  it('gibt null oder deckt alles bei dunklerem Papier auf hellem Grund (kein Zuschnitt auf den Grund)', () => {
    // Papier 150 auf Grund 235: die Kanten haben die umgekehrte Reihenfolge
    ohneAbschnitt(findePapier(szene({ grund: 235, papier: 150 }), B, H), PAPIER)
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
  it('endet ohne positive Zielbreite (ein Bild mit Breite 0 lief vorher endlos)', () => {
    expect(halbierSchritte(0, 100, 0)).toEqual([])
    expect(halbierSchritte(1000, 100, 0)).toEqual([])
    expect(halbierSchritte(1000, 100, Number.NaN)).toEqual([])
  })
  it('laesst Schritte ueber 6 MP aus', () => {
    const s = halbierSchritte(8000, 6000, 700)
    expect(s[0]).toEqual({ breite: 2000, hoehe: 1500 })
    expect(s[1]).toEqual({ breite: 1000, hoehe: 750 })
    expect(s).toHaveLength(2)
  })
})

describe('kiMass', () => {
  it('bringt die lange Kante auf 1568, quer wie hoch, Seitenverhaeltnis erhalten', () => {
    expect(KI_BILD.langeKantePx).toBe(1568)
    expect(kiMass(4032, 3024)).toEqual({ breite: 1568, hoehe: 1176 })
    expect(kiMass(3024, 4032)).toEqual({ breite: 1176, hoehe: 1568 })
    expect(kiMass(4000, 1000)).toEqual({ breite: 1568, hoehe: 392 })
  })
  it('skaliert nie hoch: ein kleines Foto bleibt, wie es ist', () => {
    expect(kiMass(1568, 1000)).toEqual({ breite: 1568, hoehe: 1000 })
    expect(kiMass(800, 600)).toEqual({ breite: 800, hoehe: 600 })
  })
  it('haelt auch einen sehr schmalen Streifen bei mindestens 1 px', () => {
    expect(kiMass(10000, 1)).toEqual({ breite: 1568, hoehe: 1 })
  })
  it('fuehrt mit halbierSchritte zu Stufen ueber dem Ziel (Handyfoto 12 MP)', () => {
    const ziel = kiMass(4032, 3024)
    expect(halbierSchritte(4032, 3024, ziel.breite)).toEqual([{ breite: 2016, hoehe: 1512 }])
  })
})

describe('kiGueten', () => {
  it('beginnt bei KI_BILD.jpegGuete und sinkt in Zehnteln bis 0,5', () => {
    expect(KI_BILD.jpegGuete).toBe(0.9)
    expect(kiGueten()).toEqual([0.9, 0.8, 0.7, 0.6, 0.5])
  })
  it('liefert die Startguete allein, wenn sie schon die niedrigste ist', () => {
    expect(kiGueten(0.5)).toEqual([0.5])
  })
})

describe('kodiereFuerKi', () => {
  const jpeg = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' })

  it('nimmt das erste JPEG unter der Grenze und kodiert nicht weiter', async () => {
    const kodiere = vi.fn((guete: number) => Promise.resolve(jpeg(guete >= 0.8 ? 4000 : 3000)))
    const blob = await kodiereFuerKi(kodiere, [0.9, 0.8, 0.7, 0.6], 3500)
    expect(blob.size).toBe(3000)
    expect(kodiere.mock.calls.map(([g]) => g)).toEqual([0.9, 0.8, 0.7])
  })

  it('nimmt genau die Grenze noch an', async () => {
    const blob = await kodiereFuerKi(() => Promise.resolve(jpeg(3500)), [0.9], 3500)
    expect(blob.size).toBe(3500)
  })

  it('arbeitet mit der Vorgabe KI_BILD: 0,9 zuerst, Grenze maxBytes', async () => {
    const kodiere = vi.fn(() => Promise.resolve(jpeg(10)))
    await kodiereFuerKi(kodiere)
    expect(kodiere).toHaveBeenCalledTimes(1)
    expect(kodiere).toHaveBeenCalledWith(0.9)
    const zuGross = vi.fn(() => Promise.resolve(jpeg(KI_BILD.maxBytes + 1)))
    await expect(kodiereFuerKi(zuGross)).rejects.toBeInstanceOf(TexterkennungsFehler)
    expect(zuGross).toHaveBeenCalledTimes(5)
  })

  it('auch bei der niedrigsten Guete zu gross: foto', async () => {
    const fehler = await kodiereFuerKi(() => Promise.resolve(jpeg(4000)), [0.9, 0.5], 3500).catch((e: unknown) => e)
    expect(fehler).toBeInstanceOf(TexterkennungsFehler)
    expect((fehler as TexterkennungsFehler).art).toBe('foto')
  })

  it('kein Blob (toBlob liefert null): foto, ohne weiteren Versuch', async () => {
    const kodiere = vi.fn(() => Promise.resolve(null))
    const fehler = await kodiereFuerKi(kodiere, [0.9, 0.8], 3500).catch((e: unknown) => e)
    expect((fehler as TexterkennungsFehler).art).toBe('foto')
    expect(kodiere).toHaveBeenCalledTimes(1)
  })

  it('ein anderer Typ als image/jpeg (Browser ohne JPEG-Kodierer liefert PNG): foto', async () => {
    const png = new Blob([new Uint8Array(10)], { type: 'image/png' })
    const fehler = await kodiereFuerKi(() => Promise.resolve(png), [0.9], 3500).catch((e: unknown) => e)
    expect((fehler as TexterkennungsFehler).art).toBe('foto')
  })
})
