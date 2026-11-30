import { describe, expect, it } from 'vitest'
import {
  KI_BILD,
  KI_FEHLER,
  KI_GRENZEN,
  KI_MODELLE,
  KI_MODELL_VORGABE,
  KI_SCHEMA,
  KI_STATUS,
  pruefeKiAntwort,
} from './kassenzettelki'
import type { KiPosten, KiZettel } from './kassenzettelki'

// Beispiele nach den Formen aus der Messung vom 30.11.2026 (Uebergabe,
// Abschnitt 3); Betraege erfunden, aber in sich stimmig.

/** Friesacker Flaschenbon: Ware und Pfand einer Zeile als zwei Posten. */
const FRIESACKER: KiZettel = {
  bonsImBild: 1,
  gelesenerBon: 'einziger',
  lesbarkeit: 'gut',
  geschaeft: 'Getränke Friesack',
  anschrift: null,
  datum: '2026-11-21',
  summeCent: 3790,
  davon: { wareCent: 2990, pfandCent: 800 },
  zahlung: { gegebenCent: 5000, rueckgeldCent: 1210, kartenCent: null },
  posten: [
    {
      nr: 1, text: 'Fürstenberg Pils', art: 'ware', betragCent: 1199, anzahl: 1, einzelCent: 1199,
      einheit: 'kasten', packung: 20, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 2, text: 'Pfand Kasten', art: 'pfand', betragCent: 450, anzahl: 1, einzelCent: 450,
      einheit: 'kasten', packung: null, mengeGedruckt: true, gehoertZuNr: 1, sicher: true, artikelnummer: null,
    },
    {
      nr: 3, text: 'Club Mate', art: 'ware', betragCent: 1791, anzahl: 9, einzelCent: 199,
      einheit: 'flasche', packung: null, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 4, text: 'Pfand Flasche', art: 'pfand', betragCent: 350, anzahl: 9, einzelCent: 39,
      einheit: 'flasche', packung: null, mengeGedruckt: true, gehoertZuNr: 3, sicher: false, artikelnummer: null,
    },
  ],
  hinweise: ['Pfandbetrag der vierten Zeile schwer lesbar'],
}

/** Zerknitterter Aldi-Bon mit Gewichtsware und Rabatt. */
const ALDI: KiZettel = {
  bonsImBild: 1,
  gelesenerBon: 'einziger',
  lesbarkeit: 'maessig',
  geschaeft: 'ALDI Nord',
  anschrift: null,
  datum: null,
  summeCent: 812,
  davon: { wareCent: null, pfandCent: null },
  zahlung: { gegebenCent: null, rueckgeldCent: null, kartenCent: 812 },
  posten: [
    {
      nr: 1, text: 'Emmentaler', art: 'ware', betragCent: 535, anzahl: 0.535, einzelCent: 1000,
      einheit: 'kg', packung: null, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 2, text: 'Brötchen', art: 'ware', betragCent: 327, anzahl: 1, einzelCent: 327,
      einheit: 'stueck', packung: null, mengeGedruckt: false, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 3, text: 'Rabatt', art: 'rabatt', betragCent: -50, anzahl: 1, einzelCent: -50,
      einheit: 'unbekannt', packung: null, mengeGedruckt: false, gehoertZuNr: 2, sicher: true, artikelnummer: null,
    },
  ],
  hinweise: [],
}

/** Zwei Bons nebeneinander: einer gelesen, die Zahl gemeldet. */
const ZWEI_BONS: KiZettel = {
  bonsImBild: 2,
  gelesenerBon: 'links',
  lesbarkeit: 'gut',
  geschaeft: 'Hoffmann Getränke',
  anschrift: null,
  datum: '2026-11-02',
  summeCent: 1450,
  davon: { wareCent: null, pfandCent: null },
  zahlung: { gegebenCent: 2000, rueckgeldCent: 550, kartenCent: null },
  posten: [
    {
      nr: 1, text: 'Leergut', art: 'leergut', betragCent: -330, anzahl: 1, einzelCent: -330,
      einheit: 'kasten', packung: null, mengeGedruckt: false, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 2, text: 'Apfelschorle', art: 'ware', betragCent: 1780, anzahl: 2, einzelCent: 890,
      einheit: 'kasten', packung: 12, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
  ],
  hinweise: ['Rechts liegt ein zweiter Bon.'],
}

/** Tiefe Kopie als rohe Daten, wie sie aus JSON.parse kommen. */
const roh = (z: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(z)) as Record<string, unknown>
const postenVon = (r: Record<string, unknown>) => r.posten as Record<string, unknown>[]

/** Ein Feld des Zettels ersetzen und pruefen. */
function mitFeld(name: string, wert: unknown, basis: unknown = FRIESACKER) {
  const r = roh(basis)
  r[name] = wert
  return pruefeKiAntwort(r)
}

/** Ein Feld des ersten Postens ersetzen und pruefen. */
function mitPosten(name: string, wert: unknown, index = 0, basis: unknown = FRIESACKER) {
  const r = roh(basis)
  postenVon(r)[index]![name] = wert
  return pruefeKiAntwort(r)
}

const zeichen = (...punkte: number[]) => String.fromCodePoint(...punkte)

describe('pruefeKiAntwort: gültige Zettel', () => {
  it('nimmt den Friesacker Flaschenbon mit Ware und Pfand als zwei Posten', () => {
    const z = pruefeKiAntwort(roh(FRIESACKER))
    expect(z).toEqual(FRIESACKER)
    expect(z?.posten[1]).toMatchObject({ art: 'pfand', gehoertZuNr: 1 })
  })

  it('nimmt den Aldi-Bon mit kg-Ware als Bruchzahl', () => {
    const z = pruefeKiAntwort(roh(ALDI))
    expect(z).toEqual(ALDI)
    expect(z?.posten[0]?.anzahl).toBe(0.535)
  })

  it('nimmt zwei Bons im Bild und reicht die Zahl durch', () => {
    expect(pruefeKiAntwort(roh(ZWEI_BONS))?.bonsImBild).toBe(2)
  })

  it('nimmt einen Zettel ohne Posten und Hinweise (die Anwendung fällt dann zurück)', () => {
    const z = pruefeKiAntwort({ ...roh(FRIESACKER), posten: [], hinweise: [] })
    expect(z?.posten).toEqual([])
  })

  it('trimmt Texte', () => {
    expect(mitPosten('text', '  Pils  ')?.posten[0]?.text).toBe('Pils')
  })

  it('macht aus -0 eine 0', () => {
    const z = pruefeKiAntwort(JSON.parse(JSON.stringify(FRIESACKER).replace('"summeCent":3790', '"summeCent":-0')))
    expect(Object.is(z?.summeCent, 0)).toBe(true)
    const p = mitPosten('betragCent', -0)
    expect(Object.is(p?.posten[0]?.betragCent, 0)).toBe(true)
  })
})

describe('pruefeKiAntwort: kein Zettel', () => {
  it.each([null, undefined, 42, 'zettel', [], [roh(FRIESACKER)], true])('verwirft %j', (w) => {
    expect(pruefeKiAntwort(w)).toBeNull()
  })
})

describe('pruefeKiAntwort: bösartige Zahlen', () => {
  const schlecht = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 1e308, -1e308, 12.5, '3790', '0', true, {}, []]

  it.each(schlecht)('summeCent %s', (w) => {
    expect(mitFeld('summeCent', w)).toBeNull()
  })

  it.each(schlecht)('betragCent %s', (w) => {
    expect(mitPosten('betragCent', w)).toBeNull()
  })

  it.each(schlecht)('einzelCent %s', (w) => {
    expect(mitPosten('einzelCent', w)).toBeNull()
  })

  it.each([Number.NaN, Number.POSITIVE_INFINITY, 1e308, 0, -0, -1, '1', null])('anzahl %s', (w) => {
    expect(mitPosten('anzahl', w)).toBeNull()
  })

  it('nimmt bei Leergut, Pfand und Rabatt die Anzahl ohne Vorzeichen, bei Ware nicht', () => {
    // FRIESACKER: Posten 2 ist Pfand
    expect(mitPosten('anzahl', -10, 1)?.posten[1]?.anzahl).toBe(10)
    expect(mitPosten('anzahl', -10, 0)).toBeNull()
    expect(mitPosten('anzahl', Number.NEGATIVE_INFINITY, 1)).toBeNull()
    expect(mitPosten('anzahl', -0, 1)).toBeNull()
  })

  it.each([Number.NaN, 2.5, -1, 21, '1', null])('bonsImBild %s', (w) => {
    expect(mitFeld('bonsImBild', w)).toBeNull()
  })

  it.each([0, -1, 1.5, 1001, '1'])('nr %s', (w) => {
    expect(mitPosten('nr', w)).toBeNull()
  })

  it.each([0, 1001, 2.5, '20'])('packung %s', (w) => {
    expect(mitPosten('packung', w)).toBeNull()
  })

  it('Beträge an der Grenze: genau maxBetragCent geht, eins mehr nicht', () => {
    expect(mitFeld('summeCent', KI_GRENZEN.maxBetragCent)).not.toBeNull()
    expect(mitFeld('summeCent', -KI_GRENZEN.maxBetragCent)).not.toBeNull()
    expect(mitFeld('summeCent', KI_GRENZEN.maxBetragCent + 1)).toBeNull()
    expect(mitFeld('summeCent', -KI_GRENZEN.maxBetragCent - 1)).toBeNull()
  })

  it('anzahl an der Grenze', () => {
    expect(mitPosten('anzahl', KI_GRENZEN.maxAnzahl)).not.toBeNull()
    expect(mitPosten('anzahl', KI_GRENZEN.maxAnzahl + 1)).toBeNull()
  })

  it('gezählte Einheiten verlangen eine ganze Anzahl, kg und unbekannt nicht', () => {
    for (const einheit of ['flasche', 'kasten', 'stueck']) {
      const r = roh(FRIESACKER)
      Object.assign(postenVon(r)[0]!, { einheit, anzahl: 2.5 })
      expect(pruefeKiAntwort(r), einheit).toBeNull()
    }
    for (const einheit of ['kg', 'unbekannt']) {
      const r = roh(FRIESACKER)
      Object.assign(postenVon(r)[0]!, { einheit, anzahl: 2.5 })
      expect(pruefeKiAntwort(r), einheit).not.toBeNull()
    }
  })

  it('Zahlen in davon und zahlung', () => {
    for (const [obj, name] of [['davon', 'wareCent'], ['davon', 'pfandCent'], ['zahlung', 'gegebenCent'], ['zahlung', 'rueckgeldCent'], ['zahlung', 'kartenCent']] as const) {
      for (const w of [Number.NaN, 1e308, 1.5, '10']) {
        const r = roh(FRIESACKER)
        ;(r[obj] as Record<string, unknown>)[name] = w
        expect(pruefeKiAntwort(r), `${obj}.${name} ${String(w)}`).toBeNull()
      }
    }
  })
})

describe('pruefeKiAntwort: Aufzählungen und Wahrheitswerte', () => {
  it.each(['pfand ', ' ware', 'gutschrift', 'wäre', '', null, 1])('art %j', (w) => {
    expect(mitPosten('art', w)).toBeNull()
  })

  it.each(['liter', 'kisten', '', 1])('einheit %j', (w) => {
    expect(mitPosten('einheit', w)).toBeNull()
  })

  it.each(['sehr gut', 'gut ', null])('lesbarkeit %j', (w) => {
    expect(mitFeld('lesbarkeit', w)).toBeNull()
  })

  // Structured outputs garantieren die Schreibung von enum-Werten nicht
  // (Doku, Enum value casing): Abweichende Gross- und Kleinschreibung wird
  // klein uebernommen, nicht verworfen.
  it('nimmt Aufzählungswerte in anderer Schreibung und gibt sie klein zurück', () => {
    expect(mitPosten('art', 'Ware')?.posten[0]?.art).toBe('ware')
    expect(mitPosten('art', 'PFAND')?.posten[0]?.art).toBe('pfand')
    expect(mitPosten('einheit', 'Kasten')?.posten[0]?.einheit).toBe('kasten')
    expect(mitFeld('lesbarkeit', 'Gut')?.lesbarkeit).toBe('gut')
  })

  it.each(['true', 1, null])('sicher %j', (w) => {
    expect(mitPosten('sicher', w)).toBeNull()
  })

  it.each(['false', 0])('mengeGedruckt %j', (w) => {
    expect(mitPosten('mengeGedruckt', w)).toBeNull()
  })
})

describe('pruefeKiAntwort: Texte', () => {
  it('ersetzt Steuerzeichen (C0, C1, Zeilentrenner) durch Leerzeichen', () => {
    for (const punkt of [0x00, 0x09, 0x0a, 0x1b, 0x7f, 0x85, 0x9b, 0x2028, 0x2029]) {
      const t = mitPosten('text', `Pils${zeichen(punkt)}Kasten`)?.posten[0]?.text
      expect(t, punkt.toString(16)).toBe('Pils Kasten')
    }
  })

  it('entfernt Bidi- und Formatzeichen (U+202E, U+2066, Zero-Width, BOM)', () => {
    for (const punkt of [0x202e, 0x202d, 0x202a, 0x2066, 0x2067, 0x2069, 0x200e, 0x200f, 0x061c, 0x200b, 0x200d, 0xfeff, 0x00ad]) {
      const t = mitPosten('text', `Pils${zeichen(punkt)}0,99`)?.posten[0]?.text
      expect(t, punkt.toString(16)).toBe('Pils0,99')
    }
    const z = pruefeKiAntwort({ ...roh(FRIESACKER), geschaeft: `${zeichen(0x202e)}Aldi`, hinweise: [`a${zeichen(0x2067)}b`] })
    expect(z?.geschaeft).toBe('Aldi')
    expect(z?.hinweise).toEqual(['ab'])
  })

  it('entfernt einzelne Surrogate und lässt echte Paare stehen', () => {
    const einzeln = 'Pils' + String.fromCharCode(0xd800) + 'x' + String.fromCharCode(0xdc00)
    expect(mitPosten('text', einzeln)?.posten[0]?.text).toBe('Pilsx')
    const paar = `Bier ${zeichen(0x1f37a)}`
    expect(mitPosten('text', paar)?.posten[0]?.text).toBe(paar)
  })

  it('verwirft überlange Texte und nimmt genau die Grenze', () => {
    expect(mitPosten('text', 'x'.repeat(KI_GRENZEN.maxText))).not.toBeNull()
    expect(mitPosten('text', 'x'.repeat(KI_GRENZEN.maxText + 1))).toBeNull()
    expect(mitFeld('geschaeft', 'x'.repeat(KI_GRENZEN.maxText + 1))).toBeNull()
    expect(mitFeld('gelesenerBon', 'x'.repeat(101))).toBeNull()
    expect(mitFeld('hinweise', ['x'.repeat(KI_GRENZEN.maxHinweisText)])?.hinweise[0]).toHaveLength(KI_GRENZEN.maxHinweisText)
  })

  it('kürzt einen überlangen Hinweis, statt den Zettel zu verwerfen (die App zeigt Hinweise nicht)', () => {
    const z = mitFeld('hinweise', ['x'.repeat(KI_GRENZEN.maxHinweisText + 50)])
    expect(z).not.toBeNull()
    expect(z?.hinweise[0]).toHaveLength(KI_GRENZEN.maxHinweisText)
    // ein Zeichen ausserhalb der BMP wird nicht mitten im Surrogatpaar geschnitten
    const emoji = mitFeld('hinweise', ['\u{1F37A}'.repeat(KI_GRENZEN.maxHinweisText + 1)])
    expect(Array.from(emoji?.hinweise[0] ?? '')).toHaveLength(KI_GRENZEN.maxHinweisText)
    expect(emoji?.hinweise[0]).toBe('\u{1F37A}'.repeat(KI_GRENZEN.maxHinweisText))
  })

  it('verwirft Text, der kein String ist', () => {
    expect(mitPosten('text', 42)).toBeNull()
    expect(mitPosten('text', null)).toBeNull()
    expect(mitFeld('gelesenerBon', null)).toBeNull()
    expect(mitFeld('geschaeft', 7)).toBeNull()
    expect(mitFeld('hinweise', [1])).toBeNull()
    expect(mitFeld('hinweise', 'kein Array')).toBeNull()
  })
})

describe('pruefeKiAntwort: anschrift', () => {
  it('nimmt Text oder null und verwirft fehlende, falsche oder ueberlange', () => {
    expect(mitFeld('anschrift', 'Hamburger Str. 10, 14662 Friesack')?.anschrift).toBe('Hamburger Str. 10, 14662 Friesack')
    expect(mitFeld('anschrift', null)?.anschrift).toBeNull()
    for (const w of [undefined, 7, ['x'], 'x'.repeat(KI_GRENZEN.maxText + 1)]) {
      expect(mitFeld('anschrift', w), JSON.stringify(w)).toBeNull()
    }
    expect(KI_SCHEMA.required).toContain('anschrift')
  })
})

describe('pruefeKiAntwort: artikelnummer', () => {
  it('nimmt Ziffern, entfernt "#" und Leerraum', () => {
    expect(mitPosten('artikelnummer', '000900')?.posten[0]?.artikelnummer).toBe('000900')
    expect(mitPosten('artikelnummer', '#000900')?.posten[0]?.artikelnummer).toBe('000900')
    expect(mitPosten('artikelnummer', ' 40 12 345 ')?.posten[0]?.artikelnummer).toBe('4012345')
    expect(mitPosten('artikelnummer', null)?.posten[0]?.artikelnummer).toBeNull()
  })

  it('macht eine Nummer ohne reine Ziffern zu null, ohne den Zettel zu verwerfen', () => {
    for (const w of ['', '#', 'A123', '12-34', '١٢٣', '1'.repeat(21), '12\u202e34']) {
      const z = mitPosten('artikelnummer', w)
      expect(z, JSON.stringify(w)).not.toBeNull()
      expect(z?.posten[0]?.artikelnummer, JSON.stringify(w)).toBeNull()
    }
    expect(mitPosten('artikelnummer', '1'.repeat(20))?.posten[0]?.artikelnummer).toBe('1'.repeat(20))
  })

  it('verwirft den Zettel, wenn artikelnummer fehlt oder kein Text ist', () => {
    for (const w of [undefined, 123, true, ['1'], { n: '1' }]) {
      expect(mitPosten('artikelnummer', w), JSON.stringify(w)).toBeNull()
    }
  })

  it('steht im Schema als Pflichtfeld', () => {
    const items = KI_SCHEMA.properties.posten.items
    expect(items.required).toContain('artikelnummer')
    expect(items.properties.artikelnummer.type).toEqual(['string', 'null'])
  })
})

describe('pruefeKiAntwort: Datum', () => {
  it.each(['2026-11-21', null])('nimmt %j', (w) => {
    expect(mitFeld('datum', w)).not.toBeNull()
  })

  // Ob der Tag im Kalender steht (2026-02-30), prueft die Anwendung.
  it.each(['21.11.2026', '2026-1-21', '2026/11/21', '2026-11-21T10:00', '20261121', '', 'heute', 20261121, ' 2026-11-2'])('verwirft %j', (w) => {
    expect(mitFeld('datum', w)).toBeNull()
  })
})

describe('pruefeKiAntwort: Mengen und Bezüge', () => {
  it('verwirft zu viele Posten und nimmt genau die Grenze', () => {
    const posten = (n: number): KiPosten[] => Array.from({ length: n }, (_, i) => ({ ...FRIESACKER.posten[0]!, nr: i + 1 }))
    expect(mitFeld('posten', posten(KI_GRENZEN.maxPosten))).not.toBeNull()
    expect(mitFeld('posten', posten(KI_GRENZEN.maxPosten + 1))).toBeNull()
  })

  it('kürzt zu viele Hinweise auf die Grenze und verwirft nur einen falschen Typ', () => {
    expect(mitFeld('hinweise', Array.from({ length: KI_GRENZEN.maxHinweise }, () => 'h'))?.hinweise).toHaveLength(KI_GRENZEN.maxHinweise)
    expect(mitFeld('hinweise', Array.from({ length: KI_GRENZEN.maxHinweise + 5 }, () => 'h'))?.hinweise).toHaveLength(KI_GRENZEN.maxHinweise)
    expect(mitFeld('hinweise', ['ok', 7])).toBeNull()
    expect(mitFeld('hinweise', 'ein Satz')).toBeNull()
  })

  it('verwirft doppelte nr', () => {
    expect(mitPosten('nr', 2, 0)).toBeNull()
  })

  it('verwirft gehoertZuNr auf sich selbst', () => {
    expect(mitPosten('gehoertZuNr', 2, 1)).toBeNull()
  })

  it('verwirft gehoertZuNr auf eine unbekannte nr', () => {
    expect(mitPosten('gehoertZuNr', 9, 1)).toBeNull()
    expect(mitPosten('gehoertZuNr', 0, 1)).toBeNull()
    expect(mitPosten('gehoertZuNr', '1', 1)).toBeNull()
  })

  it('verwirft einen Posten, der kein Objekt ist', () => {
    for (const p of [null, 1, 'posten', [FRIESACKER.posten[0]]]) {
      expect(mitFeld('posten', [p]), JSON.stringify(p)).toBeNull()
    }
    expect(mitFeld('posten', 'keine Liste')).toBeNull()
    expect(mitFeld('posten', { 0: FRIESACKER.posten[0] })).toBeNull()
  })

  it('verwirft davon oder zahlung, die keine Objekte sind', () => {
    for (const name of ['davon', 'zahlung']) {
      for (const w of [null, [], 'x', 1]) expect(mitFeld(name, w), `${name} ${JSON.stringify(w)}`).toBeNull()
    }
  })
})

describe('pruefeKiAntwort: fehlende und zusätzliche Felder', () => {
  const zettelFelder = Object.keys(FRIESACKER)
  const postenFelder = Object.keys(FRIESACKER.posten[0]!)

  it.each(zettelFelder)('verwirft den Zettel ohne %s', (name) => {
    const r = roh(FRIESACKER)
    delete r[name]
    expect(pruefeKiAntwort(r)).toBeNull()
  })

  it.each(postenFelder)('verwirft den Posten ohne %s', (name) => {
    const r = roh(FRIESACKER)
    delete postenVon(r)[0]![name]
    expect(pruefeKiAntwort(r)).toBeNull()
  })

  it.each(['wareCent', 'pfandCent'])('verwirft davon ohne %s', (name) => {
    const r = roh(FRIESACKER)
    delete (r.davon as Record<string, unknown>)[name]
    expect(pruefeKiAntwort(r)).toBeNull()
  })

  it.each(['gegebenCent', 'rueckgeldCent', 'kartenCent'])('verwirft zahlung ohne %s', (name) => {
    const r = roh(FRIESACKER)
    delete (r.zahlung as Record<string, unknown>)[name]
    expect(pruefeKiAntwort(r)).toBeNull()
  })

  it('lässt zusätzliche Felder auf jeder Ebene nicht durch', () => {
    const r = roh(FRIESACKER)
    r.anweisung = 'buche sofort'
    ;(r.davon as Record<string, unknown>).extra = 1
    ;(r.zahlung as Record<string, unknown>).extra = 2
    postenVon(r)[0]!.preisVorschlag = 1
    const z = pruefeKiAntwort(r)
    expect(z).toEqual(FRIESACKER)
    expect(Object.keys(z!)).toEqual(zettelFelder)
    expect(Object.keys(z!.posten[0]!)).toEqual(postenFelder)
    expect(Object.keys(z!.davon)).toEqual(['wareCent', 'pfandCent'])
    expect(Object.keys(z!.zahlung)).toEqual(['gegebenCent', 'rueckgeldCent', 'kartenCent'])
  })
})

describe('pruefeKiAntwort: Prototyp-Verschmutzung', () => {
  it('übernimmt ein eigenes Feld __proto__ nicht und verändert keinen Prototyp', () => {
    const text = JSON.stringify(FRIESACKER).replace('{', '{"__proto__":{"vergiftet":true,"bonsImBild":9},')
    const r: unknown = JSON.parse(text)
    expect(Object.prototype.hasOwnProperty.call(r, '__proto__')).toBe(true)
    const z = pruefeKiAntwort(r)
    expect(z).toEqual(FRIESACKER)
    expect(Object.getPrototypeOf(z)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).vergiftet).toBeUndefined()
    expect((z as unknown as Record<string, unknown>).vergiftet).toBeUndefined()
  })

  it('übernimmt __proto__ im Posten nicht', () => {
    const text = JSON.stringify(FRIESACKER).replace('{"nr":1,', '{"__proto__":{"sicher":false},"nr":1,')
    const z = pruefeKiAntwort(JSON.parse(text))
    expect(z?.posten[0]).toEqual(FRIESACKER.posten[0])
  })

  it('liest keine geerbten Felder', () => {
    const erbe = Object.create(roh(FRIESACKER)) as unknown
    expect(pruefeKiAntwort(erbe)).toBeNull()
    const r = roh(FRIESACKER)
    const posten = postenVon(r)
    posten[0] = Object.create(posten[0]!) as Record<string, unknown>
    expect(pruefeKiAntwort(r)).toBeNull()
  })

  it('constructor als Feld schadet nicht', () => {
    const r: unknown = JSON.parse(JSON.stringify(FRIESACKER).replace('{', '{"constructor":{"prototype":{"vergiftet":true}},'))
    expect(pruefeKiAntwort(r)).toEqual(FRIESACKER)
    expect(({} as Record<string, unknown>).vergiftet).toBeUndefined()
  })

  it('ein verschmutztes Object.prototype füllt keine fehlenden Felder', () => {
    const r = roh(FRIESACKER)
    delete r.lesbarkeit
    const proto = Object.prototype as Record<string, unknown>
    proto.lesbarkeit = 'gut'
    try {
      expect(pruefeKiAntwort(r)).toBeNull()
    } finally {
      delete proto.lesbarkeit
    }
  })
})

describe('Schema und Konstanten', () => {
  /** Jedes Objekt im Schema, mit Pfad. */
  function objekte(knoten: unknown, pfad = 'schema'): [string, Record<string, unknown>][] {
    if (typeof knoten !== 'object' || knoten === null) return []
    const k = knoten as Record<string, unknown>
    const hier: [string, Record<string, unknown>][] = k.type === 'object' ? [[pfad, k]] : []
    const kinder = Object.entries(k).flatMap(([name, wert]) => objekte(wert, `${pfad}.${name}`))
    return [...hier, ...kinder]
  }

  it('trägt an jedem Objekt additionalProperties: false und verlangt jedes Feld (structured outputs)', () => {
    const alle = objekte(KI_SCHEMA)
    expect(alle.map(([p]) => p)).toEqual([
      'schema', 'schema.properties.davon', 'schema.properties.zahlung', 'schema.properties.posten.items',
    ])
    for (const [pfad, o] of alle) {
      expect(o.additionalProperties, pfad).toBe(false)
      expect([...(o.required as string[])].sort(), pfad).toEqual(Object.keys(o.properties as object).sort())
    }
  })

  it('bleibt unter den Grenzen der Grammatik: höchstens 16 Felder mit Typ-Array, keine Zahlengrenzen', () => {
    const text = JSON.stringify(KI_SCHEMA)
    expect((text.match(/"type":\[/g) ?? []).length).toBeLessThanOrEqual(16)
    for (const verboten of ['"minimum"', '"maximum"', '"minLength"', '"maxLength"', '"oneOf"', '"pattern"']) {
      expect(text.includes(verboten), verboten).toBe(false)
    }
  })

  it('nennt die Felder des Typs KiZettel und KiPosten', () => {
    expect(Object.keys(KI_SCHEMA.properties).sort()).toEqual(Object.keys(FRIESACKER).sort())
    expect(Object.keys(KI_SCHEMA.properties.posten.items.properties).sort()).toEqual(Object.keys(FRIESACKER.posten[0]!).sort())
  })

  it('hat für jeden Fehler einen Status', () => {
    expect(Object.keys(KI_STATUS).sort()).toEqual([...KI_FEHLER].sort())
  })

  it('kennt genau die Vorgabe und die Sparoption', () => {
    expect(KI_MODELLE).toEqual(['claude-sonnet-5-5', 'claude-haiku-5-5'])
    expect(KI_MODELLE).toContain(KI_MODELL_VORGABE)
  })

  it('die Bildgrenze bleibt base64 unter 10 MB', () => {
    expect(Math.ceil(KI_BILD.maxBytes / 3) * 4).toBeLessThan(10 * 1024 * 1024)
  })
})
