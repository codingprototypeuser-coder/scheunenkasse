// fireEvent statt userEvent und keine DOM-Matcher, wie im ganzen Haus
// (siehe den Kopf von EinkaufNeu.dom.test.tsx).
//
// Betraege stehen in einem eigenen <span> (Betrag). getByText trifft deshalb
// nie ueber den Betrag hinweg: Der Satz wird ueber einen Teilsatz gegriffen
// und dann am textContent verglichen, mit \s statt Leerzeichen
// (src/lib/money.ts, formatCent; Ruling 5).
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useEffect, useReducer } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../../test/getraenkename'
import { FIXTUREN } from './fixtures'
import { KassenzettelPruefen } from './KassenzettelPruefen'
import { leseZettel } from './lesen'
import { pruefReducer, SAMMEL_SATZ, startZustand, uebernahmeZeilen } from './pruefen'
import type { PruefAktion } from './pruefen'
import type { GelesenerZettel, GemerkteZuordnung, ZettelGetraenk, ZettelLieferant } from './typen'
import { uebernimm } from './uebernahme'

const G1: ZettelGetraenk = { id: 'g1', bezeichnung: 'Pils', groesse: '0,5 l', gebindeGroesse: 24, aktiv: true, glaeserJeFlasche: 1 }
const G2: ZettelGetraenk = { id: 'g2', bezeichnung: 'Mineralwasser still', groesse: '1,5 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 1 }
const G9: ZettelGetraenk = { id: 'g9', bezeichnung: 'Alte Brause', groesse: null, gebindeGroesse: 12, aktiv: false, glaeserJeFlasche: 1 }
const GETRAENKE: readonly ZettelGetraenk[] = [G1, G2, G9]
const LIEFERANTEN: readonly ZettelLieferant[] = [
  { id: 'l1', name: 'Getränke Müller', aktiv: true },
  { id: 'l2', name: 'Hoffmann', aktiv: true },
  { id: 'l9', name: 'Stillgelegt', aktiv: false },
]
const LEERES_FORMULAR = { positionen: [], texte: {}, naechsteZeile: 0 }
/** Nur fuer den Einheitenfall der Spez 3.48; nicht in GETRAENKE, sonst bekaeme „Bio Haferdrink“ ueberall einen Vorschlag. */
const H: ZettelGetraenk = { id: 'h1', bezeichnung: 'Haferdrink', groesse: '1 l', gebindeGroesse: 6, aktiv: true, glaeserJeFlasche: 1 }
/** Spez 3.78: aus der Flasche eingeschenkt; nur fuer die Faelle dazu, wie H. */
const GK: ZettelGetraenk = { id: 'gk', bezeichnung: 'Goldkrone', groesse: '0,7 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 16 }
const KASTENGROESSEN = new Map([...GETRAENKE, H, GK].map((g) => [g.id, g.gebindeGroesse]))

const fixture = (name: keyof typeof FIXTUREN): GelesenerZettel => leseZettel(FIXTUREN[name])
const zettel = (...zeilen: string[]): GelesenerZettel => leseZettel(zeilen.join('\n'))

// Die Server-Schluessel der vier Warenposten von lidl-2018, in Zettelreihenfolge.
const LIDL_SCHLUESSEL = ['milchmischgetraenk', 'biohaferdrink', 'jacobskraenkraeftig', 'mineralwasserstill']

const gemerkt = (schluessel: string, artikelId: string | null, gebindeGroesse: number | null, von = 'Anna'): GemerkteZuordnung => ({
  schluessel,
  zetteltext: schluessel,
  artikelId,
  gebindeGroesse,
  geaendertAm: '2026-11-20T18:00:00Z',
  geaendertVon: von,
})

const anwenden = (lieferantId: string, zuordnungen: GemerkteZuordnung[], schluessel: (string | null)[] = LIDL_SCHLUESSEL): PruefAktion => ({
  art: 'zuordnungenAnwenden',
  lieferantId,
  antwort: { schluessel, zuordnungen },
  getraenke: GETRAENKE,
})

interface Optionen {
  vorgabe?: { lieferantId: string; lieferdatum: string }
  start?: PruefAktion[]
  ladeHinweis?: string | null
  merkHinweise?: readonly string[]
  zuordnungenLaden?: boolean
  doppelt?: { lieferdatum: string; summeCent: number } | null
  /** Die Getraenke nur fuer die Komponente; uebernimm rechnet weiter mit allen. */
  getraenke?: readonly ZettelGetraenk[]
  lieferanten?: readonly ZettelLieferant[]
}

/**
 * Die Testhuelle: Zustand ueber startZustand und den echten Reducer, die
 * Uebernahme bei jedem Rendern neu aus uebernimm mit leerem Formular (wie
 * spaeter in KassenzettelErfassung).
 */
function zeige(gelesen: GelesenerZettel, optionen: Optionen = {}) {
  const onLieferantNeu = vi.fn<() => void>()
  const onGetraenkWaehlen = vi.fn<(nr: number) => void>()
  const onUebernehmen = vi.fn<() => void>()
  const onVerwerfen = vi.fn<() => void>()
  const vorgabe = optionen.vorgabe ?? { lieferantId: '', lieferdatum: '2026-11-26' }
  const start = optionen.start ?? []
  // Der Griff auf den Reducer, fuer eine Antwort der Datenbank NACH Klicks.
  const griff: { verteile: ((a: PruefAktion) => void) | null } = { verteile: null }

  function Huelle() {
    const [zustand, verteile] = useReducer(pruefReducer, null, () =>
      start.reduce(pruefReducer, startZustand(gelesen, vorgabe, optionen.lieferanten ?? LIEFERANTEN)))
    useEffect(() => {
      griff.verteile = verteile
    }, [verteile])
    const uebernahme = uebernimm(LEERES_FORMULAR, uebernahmeZeilen(zustand, gelesen), KASTENGROESSEN)
    return (
      <KassenzettelPruefen
        zettel={gelesen}
        zustand={zustand}
        verteile={verteile}
        lieferanten={optionen.lieferanten ?? LIEFERANTEN}
        getraenke={optionen.getraenke ?? GETRAENKE}
        uebernahme={uebernahme}
        ladeHinweis={optionen.ladeHinweis ?? null}
        merkHinweise={optionen.merkHinweise ?? []}
        zuordnungenLaden={optionen.zuordnungenLaden ?? false}
        doppelt={optionen.doppelt ?? null}
        onLieferantNeu={onLieferantNeu}
        onGetraenkWaehlen={onGetraenkWaehlen}
        onUebernehmen={onUebernehmen}
        onVerwerfen={onVerwerfen}
      />
    )
  }

  render(<Huelle />)
  const antworte = (aktion: PruefAktion) => {
    act(() => {
      if (griff.verteile === null) throw new Error('huelle nicht gerendert')
      griff.verteile(aktion)
    })
  }
  return { onLieferantNeu, onGetraenkWaehlen, onUebernehmen, onVerwerfen, antworte }
}

/** Die Zeilen der Postenliste (die erste Liste der Seite). */
const zeilen = () => within(screen.getAllByRole('list')[0]!).getAllByRole('listitem')
const zeile = (platz: number) => zeilen()[platz]!
const satz = (anfang: RegExp) => screen.getByText(anfang).textContent
/** Der Sammelknopf beim Weglassen, mit beliebiger Anzahl (Spez 3.47). */
const WEGLASSEN = /^\d+ nicht zugeordnete Zeilen? weglassen$/
const uebernehmenKnopf = () => screen.getByRole('button', { name: 'Übernehmen' })
const lieferant = () => screen.getByRole('combobox', { name: 'Geschäft' }) as HTMLSelectElement

describe('KassenzettelPruefen mit lidl-2018', () => {
  it('zeigt die Überschrift und je Posten eine Zeile, Pfand mit seinem Posten', () => {
    zeige(fixture('lidl-2018'))
    expect(screen.getByRole('heading', { name: 'Kassenzettel prüfen' })).toBeDefined()
    const alle = screen.getAllByRole('listitem')
    expect(alle).toHaveLength(5)
    expect(within(alle[4]!).getByText('Pfand')).toBeDefined()
    expect(within(alle[4]!).getByText('gehört zu Mineralwasser still')).toBeDefined()
    expect(within(alle[0]!).getByText('Nicht zugeordnet')).toBeDefined()
  })

  it('nennt in der Fußleiste Summenprobe und Übernahme', () => {
    zeige(fixture('lidl-2018'))
    expect(satz(/^Kassenzettel:/)).toMatch(/Kassenzettel: 10,54\s€ · Gelesen: 10,54\s€ · Stimmt genau/)
    expect(satz(/^Übernommen werden/)).toMatch(/^Übernommen werden 0,00\s€ von 10,04\s€ Ware, ohne nicht zugeordnetes Pfand\.$/)
    expect(screen.getByText('4 Zeilen sind noch keinem Getränk zugeordnet.')).toBeTruthy()
    // Vier Warenzeilen, zwei mit Mengenzeile: nicht schwach (Ruling 14).
    expect(screen.queryByText(/^Nur eine Zeile/)).toBeNull()
    // Die Fussleiste bleibt beim Rollen stehen.
    const fuss = uebernehmenKnopf().closest('.sticky')
    expect(fuss).not.toBeNull()
    expect(fuss?.className).toMatch(/\bbottom-0\b/)
    expect(fuss?.textContent).toMatch(/Kassenzettel: 10,54/)
  })

  it('sperrt „Übernehmen“ ohne Lieferant und mit offenen Zeilen, mit Satz', () => {
    const { onUebernehmen } = zeige(fixture('lidl-2018'))
    const knopf = uebernehmenKnopf()
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    expect((knopf as HTMLButtonElement).disabled).toBe(false)
    const grund = screen.getByText(
      'Bitte ein Geschäft wählen. Bitte jede nicht zugeordnete Zeile einem Getränk zuordnen oder weglassen.',
    )
    expect(grund.getAttribute('role')).toBe('status')
    expect(knopf.getAttribute('aria-describedby')).toBe(grund.id)
    fireEvent.click(knopf)
    expect(onUebernehmen).not.toHaveBeenCalled()
  })

  it('lässt mit „Offene weglassen“ alle vier weg; mit Lieferant ist „Übernehmen“ frei', () => {
    const { onUebernehmen } = zeige(fixture('lidl-2018'))
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    expect(screen.getAllByText('Weggelassen')).toHaveLength(4)
    expect(satz(/^Übernommen werden/)).toMatch(/^Übernommen werden 0,00\s€, ohne nicht zugeordnetes Pfand und weggelassene Zeilen\.$/)
    expect(screen.queryByText(/noch keinem Getränk zugeordnet\.$/)).toBeNull()
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    const knopf = uebernehmenKnopf()
    expect(knopf.getAttribute('aria-disabled')).toBeNull()
    expect(knopf.getAttribute('aria-describedby')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    fireEvent.click(knopf)
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
  })

  it('bietet nur aktive Lieferanten mit „bitte wählen“ vorn', () => {
    zeige(fixture('lidl-2018'))
    expect(Array.from(lieferant().options).map((o) => o.textContent)).toEqual(['bitte wählen', 'Getränke Müller', 'Hoffmann'])
    expect(lieferant().value).toBe('')
    expect(screen.queryByText('aus dem Kopf erkannt')).toBeNull()
  })

  it('zeigt das Lieferdatum vom Zettel, bis es geändert wird', () => {
    zeige(fixture('lidl-2018'))
    const datum = screen.getByLabelText('Einkaufsdatum') as HTMLInputElement
    expect(datum.type).toBe('date')
    expect(datum.value).toBe('2018-02-16')
    expect(screen.getByText('vom Zettel')).toBeDefined()
    fireEvent.change(datum, { target: { value: '2018-02-17' } })
    expect(datum.value).toBe('2018-02-17')
    expect(screen.queryByText('vom Zettel')).toBeNull()
  })

  it('meldet „Lieferant neu anlegen“ und „Getränk wählen“ mit der nr der Zeile', () => {
    const { onLieferantNeu, onGetraenkWaehlen } = zeige(fixture('lidl-2018'))
    fireEvent.click(screen.getByRole('button', { name: 'Geschäft neu anlegen' }))
    expect(onLieferantNeu).toHaveBeenCalledTimes(1)
    fireEvent.click(within(zeile(2)).getByRole('button', { name: 'Getränk wählen' }))
    expect(onGetraenkWaehlen).toHaveBeenCalledWith(2)
  })

  it('zeigt keinen Abschnitt „Nicht zugeordnete Zeilen“, wenn es keine gibt', () => {
    zeige(fixture('lidl-2018'))
    expect(screen.queryByRole('region', { name: 'Nicht zugeordnete Zeilen' })).toBeNull()
  })
})

describe('KassenzettelPruefen, Summen', () => {
  it('nennt bei aldi-2026 den Fehlbetrag und die nicht zugeordneten Zeilen', () => {
    zeige(fixture('aldi-2026'))
    expect(satz(/^Kassenzettel:/)).toMatch(/Kassenzettel: 24,16\s€ · Gelesen: 23,47\s€ · Es fehlen 0,69\s€/)
    expect(screen.queryByText(/^Nur eine Zeile/)).toBeNull()
    const region = screen.getByRole('region', { name: 'Nicht zugeordnete Zeilen' })
    expect(within(region).getAllByRole('listitem')).toHaveLength(4)
    // Eine Summenabweichung sperrt nicht: Nach dem Weglassen und mit
    // Lieferant ist der Knopf frei.
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    expect(uebernehmenKnopf().getAttribute('aria-disabled')).toBeNull()
  })

  it('nimmt bei hoffmann-links den Betrag aus der Mengenzeile', () => {
    zeige(fixture('hoffmann-links'))
    expect(within(zeile(0)).getByText(/ergäbe/).textContent).toMatch(/5 × 11,99\s€ ergäbe 59,95\s€/)
    expect(satz(/^Kassenzettel:/)).toMatch(/Es fehlen 9,00\s€/)
    // Eine Warenzeile: Die Probe sagt wenig, ob sie stimmt oder nicht.
    expect(screen.getByText(/^Nur eine Zeile:/)).toBeDefined()
    // Die Ware weicht noch ab: beide Vergleiche einzeln.
    expect(satz(/^Davon Ware laut Kassenzettel:/)).toMatch(/· gelesen: /)
    expect(satz(/^Davon Pfand laut Kassenzettel:/)).toMatch(/Davon Pfand laut Kassenzettel: 15,50\s€ · gelesen: 15,50\s€/)
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Betrag aus der Mengenzeile nehmen' }))
    expect(satz(/^Kassenzettel:/)).toMatch(/Kassenzettel: 75,45\s€ · Gelesen: 75,45\s€ · Stimmt genau/)
    // Beide davon-Zeilen stimmen: eine kurze Zeile statt zweier (Spezifikation 3.26).
    expect(satz(/^Davon Ware/)).toMatch(/^Davon Ware 59,95\s€ und Pfand 15,50\s€, wie gelesen\.$/)
    expect(screen.queryByText(/laut Kassenzettel:/)).toBeNull()
    expect(within(zeile(0)).queryByText(/ergäbe/)).toBeNull()
    expect(zeile(0).textContent).toMatch(/59,95\s€/)
  })

  it('nennt bei rewe-2018 die Herkunft der Summe', () => {
    zeige(fixture('rewe-2018'))
    expect(screen.getByText('Summe aus dem Zahlungsblock (gegeben minus Rückgeld)')).toBeDefined()
  })

  it('nennt den Kartenbetrag als Herkunft', () => {
    zeige({ ...fixture('lidl-2018'), summeQuelle: 'kartenbetrag' })
    expect(screen.getByText('Summe aus dem Zahlungsblock (Kartenbetrag)')).toBeDefined()
    expect(screen.queryByText(/gegeben minus Rückgeld/)).toBeNull()
  })

  it('sagt bei hoffmann-rechts „Nur eine Zeile“ und schlägt den Lieferanten aus dem Kopf vor', () => {
    zeige(fixture('hoffmann-rechts'))
    expect(screen.getByText(
      'Nur eine Zeile: Die Probe gegen die Summe sagt hier wenig. Bitte den Betrag mit dem Papier vergleichen.',
    )).toBeDefined()
    expect(satz(/^Kassenzettel:/)).toMatch(/Stimmt genau/)
    expect(lieferant().value).toBe('l2')
    expect(screen.getByText('aus dem Kopf erkannt')).toBeDefined()
    // Spez 3.38: Neben dem erkannten Geschaeft steht kein „neu anlegen“.
    expect(screen.queryByRole('button', { name: 'Geschäft neu anlegen' })).toBeNull()
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    expect(screen.queryByText('aus dem Kopf erkannt')).toBeNull()
    expect(screen.getByRole('button', { name: 'Geschäft neu anlegen' })).toBeDefined()
  })

  it('sagt ohne gelesene Summe, dass sie fehlt', () => {
    zeige(zettel('EUR', 'Cola 0,99', 'Wasser 0,49'))
    expect(satz(/^Kassenzettel: nicht gelesen/)).toMatch(/Kassenzettel: nicht gelesen · Gelesen: 1,48\s€/)
    expect(screen.getByText(
      'Die Summe des Kassenzettels ließ sich nicht lesen. Bitte die Zeilen mit dem Papier vergleichen.',
    )).toBeDefined()
    expect(screen.queryByText(/Stimmt genau|Es fehlen/)).toBeNull()
  })

  it('sagt ohne Summe auch bei einer Warenzeile nichts von „Nur eine Zeile“', () => {
    zeige(zettel('EUR', 'Cola 0,99'))
    expect(screen.getByText(/^Die Summe des Kassenzettels ließ sich nicht lesen\./)).toBeDefined()
    expect(screen.queryByText(/^Nur eine Zeile/)).toBeNull()
  })
})

describe('KassenzettelPruefen, Übernahmesatz', () => {
  it('sagt ohne Pfand, Zettelrabatt und Weggelassene nur den Betrag (Ruling 14)', () => {
    zeige(zettel('EUR', 'Cola 0,99', 'Summe 0,99'), {
      start: [{ art: 'getraenkWaehlen', nr: 0, artikelId: 'g1', einheitVorgabe: { art: 'flasche' }, eingeschenkt: false }],
    })
    expect(satz(/^Übernommen werden/)).toMatch(/^Übernommen werden 0,99\s€\.$/)
  })
})

describe('KassenzettelPruefen, Hinweise', () => {
  it('zeigt einen Ladefehler als Hinweis, die Prüfung bleibt bedienbar', () => {
    zeige(fixture('lidl-2018'), { ladeHinweis: 'Netz weg.' })
    const hinweis = screen.getByRole('heading', { name: 'Gemerkte Zuordnungen nicht geladen' }).closest('section')
    expect(hinweis).not.toBeNull()
    expect(within(hinweis!).getByText('Netz weg.')).toBeDefined()
    expect(within(hinweis!).getByText('Die Prüfung geht weiter, nur ohne gemerkte Zuordnungen.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    expect(screen.getAllByText('Weggelassen')).toHaveLength(4)
  })

  it('zeigt keinen Ladehinweis ohne Ladefehler', () => {
    zeige(fixture('lidl-2018'))
    expect(screen.queryByText('Gemerkte Zuordnungen nicht geladen')).toBeNull()
  })

  it('zeigt die Merkhinweise als Absätze', () => {
    const hinweise = [
      'Zwei Zeilen mit gleichem Text sind verschieden zugeordnet und werden deshalb nicht gemerkt.',
    ]
    zeige(fixture('lidl-2018'), { merkHinweise: hinweise })
    expect(screen.getByText(hinweise[0]!).tagName).toBe('P')
  })
})

describe('KassenzettelPruefen, Verwerfen', () => {
  it('verwirft ohne Änderung sofort', () => {
    const { onVerwerfen } = zeige(fixture('lidl-2018'))
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('fragt nach einer Wahl von Hand erst zurück', () => {
    const { onVerwerfen } = zeige(fixture('lidl-2018'))
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Weglassen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    expect(onVerwerfen).not.toHaveBeenCalled()
    const frage = screen.getByRole('dialog', { name: 'Kassenzettel verwerfen?' })
    expect(within(frage).getByText(
      'Was hier gewählt wurde, geht verloren. Der Einkauf darunter bleibt, wie er war.',
    )).toBeDefined()
    // „Abbrechen“ steht zuerst (Rueckfrage), der Bestaetigungsknopf ist rot.
    const knoepfe = within(frage).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Verwerfen'])
    expect(knoepfe[1]!.className).toMatch(/\bbg-gefahr\b/)
    fireEvent.click(knoepfe[0]!)
    expect(onVerwerfen).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Kassenzettel verwerfen?' })).getByRole('button', { name: 'Verwerfen' }))
    expect(onVerwerfen).toHaveBeenCalledTimes(1)
  })

  it('fragt auch nach einem geänderten Lieferdatum zurück (Ruling 6)', () => {
    const { onVerwerfen } = zeige(fixture('lidl-2018'))
    fireEvent.change(screen.getByLabelText('Einkaufsdatum'), { target: { value: '2018-02-17' } })
    fireEvent.click(screen.getByRole('button', { name: 'Verwerfen' }))
    expect(onVerwerfen).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Kassenzettel verwerfen?' })).toBeDefined()
  })
})

describe('KassenzettelPruefen, Zusammenfassung', () => {
  it('nennt den Satz mit „für“ und dem Preis der einen Packung', () => {
    // nr 0: 1 Kasten zu 15,99; nr 1: 6 Flaschen zu 0,89. Beide auf g1 (Kasten 24).
    const gelesen = zettel('EUR', 'Pils 15,99', 'Pils Flasche 5,34', '6 x 0,89', 'Summe 21,33')
    zeige(gelesen, {
      start: [
        { art: 'getraenkWaehlen', nr: 0, artikelId: 'g1', einheitVorgabe: { art: 'kasten' }, eingeschenkt: false },
        { art: 'getraenkWaehlen', nr: 1, artikelId: 'g1', einheitVorgabe: { art: 'flasche' }, eingeschenkt: false },
      ],
    })
    expect(satz(/zusammengefasst zu/)).toMatch(
      /1 Kasten oder Karton und 6 Flaschen zusammengefasst zu 1 Packung mit 30 Flaschen für 21,33\s€/,
    )
  })

  it('nennt den Satz mit „zu je“ und dem Preis je Einheit (Ruling 1)', () => {
    // nr 0: 2 Kaesten zu 15,99; nr 1: 1 Kasten zu 15,99. Beide auf g1.
    const gelesen = zettel('EUR', 'Pils 31,98', '2 x 15,99', 'Pils 15,99', 'Summe 47,97')
    zeige(gelesen, {
      start: [
        { art: 'getraenkWaehlen', nr: 0, artikelId: 'g1', einheitVorgabe: { art: 'kasten' }, eingeschenkt: false },
        { art: 'getraenkWaehlen', nr: 1, artikelId: 'g1', einheitVorgabe: { art: 'kasten' }, eingeschenkt: false },
      ],
    })
    expect(satz(/zusammengefasst zu/)).toMatch(
      /2 Kästen oder Kartons und 1 Kasten oder Karton zusammengefasst zu 3 Kästen oder Kartons zu je 15,99\s€/,
    )
  })

  it('zeigt ohne Zusammenfassung keinen Satz', () => {
    zeige(fixture('lidl-2018'))
    expect(screen.queryByText(/zusammengefasst zu/)).toBeNull()
  })
})

describe('KassenzettelPruefen, gemerkte Zuordnungen (Ruling 6)', () => {
  const MIT_L1 = { lieferantId: 'l1', lieferdatum: '2026-11-26' }

  it('nennt bei gemerkten Zeilen, wer sie gemerkt hat, und zeigt „Merken“', () => {
    zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [anwenden('l1', [
        gemerkt('milchmischgetraenk', null, null, 'Anna'),
        gemerkt('mineralwasserstill', 'g2', 1, 'Bernd'),
      ])],
    })
    expect(within(zeile(0)).getByText('Weggelassen')).toBeDefined()
    expect(within(zeile(0)).getByText('Gemerkt von Anna')).toBeDefined()
    expect(within(zeile(0)).getByRole('checkbox', { name: 'Merken' })).toBeDefined()
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(within(zeile(3)).getByText('Gemerkt von Bernd')).toBeDefined()
    expect(within(zeile(3)).getByText(getraenkename('Mineralwasser still 1,5 l'))).toBeDefined()
    expect(within(zeile(3)).getByRole('checkbox', { name: 'Merken' })).toBeDefined()
    // Offene Zeilen haben nichts gewaehlt und deshalb kein Haekchen.
    expect(within(zeile(1)).queryByRole('checkbox', { name: 'Merken' })).toBeNull()
    // Von Hand geaendert ist es nicht mehr die gemerkte Zuordnung.
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Wieder aufnehmen' }))
    expect(within(zeile(0)).queryByText(/Gemerkt von/)).toBeNull()
  })

  it('zeigt „Merken“ nur an einer Zeile mit Schlüssel', () => {
    zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [
        anwenden('l1', [], ['milchmischgetraenk', null, 'jacobskraenkraeftig', 'mineralwasserstill']),
        { art: 'offeneWeglassen' },
      ],
    })
    expect(within(zeile(0)).getByRole('checkbox', { name: 'Merken' })).toBeDefined()
    expect(within(zeile(1)).queryByRole('checkbox', { name: 'Merken' })).toBeNull()
  })

  it('zeigt kein „Merken“, solange die Zuordnungen des Lieferanten nicht geladen sind', () => {
    zeige(fixture('lidl-2018'), { vorgabe: MIT_L1, start: [{ art: 'offeneWeglassen' }] })
    expect(screen.queryByRole('checkbox', { name: 'Merken' })).toBeNull()
  })

  it('schlägt eine ähnliche Zuordnung auf ein aktives Getränk vor', () => {
    zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [anwenden('l1', [gemerkt('mineralwasserstil', 'g2', 1)])],
    })
    expect(within(zeile(3)).getByText('Nicht zugeordnet')).toBeDefined()
    expect(within(zeile(3)).getByText('Vorschlag: Mineralwasser still 1,5 l (ähnlich gemerkt)')).toBeDefined()
    fireEvent.click(within(zeile(3)).getByRole('button', { name: 'Vorschlag nehmen' }))
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect((within(zeile(3)).getByRole('radio', { name: 'Flaschen' }) as HTMLInputElement).checked).toBe(true)
    expect(within(zeile(3)).queryByText(/^Vorschlag:/)).toBeNull()
  })

  it('zeigt neben „ähnlich gemerkt“ keinen zweiten Vorschlag nach dem Namen (Spez 3.48)', () => {
    zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [anwenden('l1', [gemerkt('mineralwasserstil', 'g2', 1)])],
    })
    expect(within(zeile(3)).queryByRole('button', { name: /zuordnen$/ })).toBeNull()
    expect(within(zeile(3)).getByRole('button', { name: 'Getränk wählen' })).toBeDefined()
  })

  it.each([
    ['ein inaktives Getränk', gemerkt('mineralwasserstil', 'g9', null)],
    ['„immer weglassen“', gemerkt('mineralwasserstil', null, null)],
  ])('schlägt nichts vor, wenn die ähnliche Zuordnung auf %s zeigt', (_, zuordnung) => {
    zeige(fixture('lidl-2018'), { vorgabe: MIT_L1, start: [anwenden('l1', [zuordnung])] })
    expect(within(zeile(3)).getByText('Nicht zugeordnet')).toBeDefined()
    expect(screen.queryByText(/^Vorschlag:/)).toBeNull()
  })
})

describe('KassenzettelPruefen, Sammel-Weglassen vor der Antwort (Ruling 11)', () => {
  it('Weg 1: ohne Lieferant weggelassen, dann l1; die Antwort macht die gemerkte Zeile „Erkannt“', () => {
    const { antworte } = zeige(fixture('lidl-2018'))
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    antworte(anwenden('l1', [gemerkt('mineralwasserstill', 'g2', 1)]))
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(within(zeile(3)).getByText(getraenkename('Mineralwasser still 1,5 l'))).toBeDefined()
    expect(within(zeile(3)).getByText('Gemerkt von Anna')).toBeDefined()
    for (const platz of [0, 1, 2]) expect(within(zeile(platz)).getByText('Weggelassen')).toBeDefined()
  })

  it('Weg 2: bei l1 weggelassen, Wechsel zu l2; die Antwort von l2 wird angewendet', () => {
    const { antworte } = zeige(fixture('lidl-2018'), { vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' } })
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    fireEvent.change(lieferant(), { target: { value: 'l2' } })
    expect(within(zeile(3)).getByText('Weggelassen')).toBeDefined()
    antworte(anwenden('l2', [gemerkt('mineralwasserstill', 'g2', 1)]))
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
  })
})

describe('KassenzettelPruefen, ein Tipp nach dem Namen (Spez 3.48)', () => {
  it('ordnet mit einem Tipp zu, mit derselben Einheit wie die Wahl im Dialog, und ohne Haken', () => {
    zeige(fixture('lidl-2018'))
    // „Mineralwasser still“ passt nur zu G2; Pils und die inaktive Brause nicht.
    const knopf = within(zeile(3)).getByRole('button', { name: 'Mineralwasser still 1,5 l zuordnen' })
    expect(within(zeile(3)).getByRole('button', { name: 'Anderes Getränk wählen' })).toBeDefined()
    // Nichts ist still eingetragen (Variante A): erst der Tipp.
    expect(within(zeile(3)).getByText('Nicht zugeordnet')).toBeDefined()
    fireEvent.click(knopf)
    expect(within(zeile(3)).getByText('Erkannt')).toBeDefined()
    expect(within(zeile(3)).getByText(getraenkename('Mineralwasser still 1,5 l'))).toBeDefined()
    expect((within(zeile(3)).getByRole('radio', { name: 'Flaschen' }) as HTMLInputElement).checked).toBe(true)
    // Von Hand gewaehlt: kein gruener Haken (Spez 3.42), und der Vorschlag ist weg.
    expect(zeile(3).querySelector('svg.text-erfolg')).toBeNull()
    expect(within(zeile(3)).queryByRole('button', { name: /zuordnen$/ })).toBeNull()
    expect(within(zeile(3)).getByRole('button', { name: 'Getränk wählen' })).toBeDefined()
  })

  it('nimmt die Einheit aus der Zeile, nicht einfach den Kasten (einheitsvorgabe wie der Dialog)', () => {
    // Kastengroesse 6, Einzelpreis unter 5 €, kein Packungshinweis: Flaschen.
    zeige(fixture('lidl-2018'), { getraenke: [...GETRAENKE, H] })
    fireEvent.click(within(zeile(1)).getByRole('button', { name: 'Haferdrink 1 l zuordnen' }))
    expect((within(zeile(1)).getByRole('radio', { name: 'Flaschen' }) as HTMLInputElement).checked).toBe(true)
  })

  it('bietet nichts an, wenn zwei Getränke zum Namen passen', () => {
    const G3: ZettelGetraenk = { id: 'g3', bezeichnung: 'Mineralwasser', groesse: '0,7 l', gebindeGroesse: 12, aktiv: true, glaeserJeFlasche: 1 }
    zeige(fixture('lidl-2018'), { getraenke: [...GETRAENKE, G3] })
    expect(within(zeile(3)).queryByRole('button', { name: /zuordnen$/ })).toBeNull()
    expect(within(zeile(3)).getByRole('button', { name: 'Getränk wählen' })).toBeDefined()
  })

  it('bietet nichts an Zeilen ohne passenden Namen', () => {
    zeige(fixture('lidl-2018'))
    expect(within(zeile(0)).queryByRole('button', { name: /zuordnen$/ })).toBeNull()
    expect(within(zeile(0)).getByRole('button', { name: 'Getränk wählen' })).toBeDefined()
  })
})

// Spez 3.78: Ein eingeschenktes Getraenk hat keinen Kasten. Die Zeile nennt
// hier „6er Karton“ zu 59,94: Das bleibt eine Packung mit 6 Flaschen, wie bei
// einem ganzen Getraenk (einheitsvorgabe), denn Anzahl und Preis gelten fuer
// den Karton. Als Flasche kaemen 16 statt 96 Glaeser in den Bestand, und der
// Einkaufspreis je Glas waere 3,75 statt 0,62.
describe('KassenzettelPruefen, aus der Flasche eingeschenkt (Spez 3.78)', () => {
  const GOLDKRONE_ZETTEL = () => zettel('EUR', 'Goldkrone 6er Karton 59,94', 'Summe 59,94')

  function pruefeKarton() {
    expect(within(zeile(0)).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(within(zeile(0)).queryAllByRole('radio')).toHaveLength(0)
    expect((within(zeile(0)).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('6')
    expect((within(zeile(0)).getByLabelText('Anzahl Packungen') as HTMLInputElement).value).toBe('1')
    expect((within(zeile(0)).getByLabelText('Preis je Packung') as HTMLInputElement).value).toBe('59,94')
    expect(within(zeile(0)).queryByLabelText('Anzahl Flaschen')).toBeNull()
    expect(
      within(zeile(0)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 96 Stück.'),
    ).toBeDefined()
  }

  it('ordnet nach dem Namen mit der Packung zu, die die Zeile nennt', () => {
    zeige(GOLDKRONE_ZETTEL(), { getraenke: [...GETRAENKE, GK] })
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Goldkrone 0,7 l zuordnen' }))
    expect(within(zeile(0)).getByText('Erkannt')).toBeDefined()
    pruefeKarton()
  })

  it('nimmt einen ähnlich gemerkten Vorschlag mit Packung als Packung', () => {
    zeige(GOLDKRONE_ZETTEL(), {
      vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' },
      getraenke: [...GETRAENKE, GK],
      start: [anwenden('l1', [gemerkt('goldkrone6erkartn', 'gk', 6)], ['goldkrone6erkarton'])],
    })
    expect(within(zeile(0)).getByText('Vorschlag: Goldkrone 0,7 l (ähnlich gemerkt)')).toBeDefined()
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Vorschlag nehmen' }))
    expect(within(zeile(0)).getByText('Erkannt')).toBeDefined()
    pruefeKarton()
  })

  // Ein Kasten, gemerkt, als das Getraenk noch Flaschen je Karton hatte, waere
  // seit der Umstellung still eine Flasche; er nimmt die Packung der Zeile.
  it('nimmt einen ähnlich gemerkten Kasten als die Packung, die die Zeile nennt', () => {
    zeige(GOLDKRONE_ZETTEL(), {
      vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' },
      getraenke: [...GETRAENKE, GK],
      start: [anwenden('l1', [gemerkt('goldkrone6erkartn', 'gk', null)], ['goldkrone6erkarton'])],
    })
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Vorschlag nehmen' }))
    expect(within(zeile(0)).getByText('Erkannt')).toBeDefined()
    pruefeKarton()
  })

  it('lässt die Flaschen je Packung ändern, ohne Einheit zur Wahl', () => {
    zeige(GOLDKRONE_ZETTEL(), { getraenke: [...GETRAENKE, GK] })
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Goldkrone 0,7 l zuordnen' }))
    fireEvent.change(within(zeile(0)).getByLabelText('Flaschen je Packung'), { target: { value: '4' } })
    expect((within(zeile(0)).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('4')
    expect(
      within(zeile(0)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 64 Stück.'),
    ).toBeDefined()
  })

  // Ohne Packungshinweis bleibt es die Flasche, auch ueber der Preisschwelle
  // von 5 €: Die gilt nur, wo es einen Kasten gibt.
  it('ordnet ohne Packungshinweis mit der Flasche zu', () => {
    zeige(zettel('EUR', 'Goldkrone 0,7l 9,99', 'Summe 9,99'), { getraenke: [...GETRAENKE, GK] })
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Goldkrone 0,7 l zuordnen' }))
    expect(within(zeile(0)).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(within(zeile(0)).queryByLabelText('Flaschen je Packung')).toBeNull()
    expect((within(zeile(0)).getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('1')
    expect((within(zeile(0)).getByLabelText('Preis je Flasche') as HTMLInputElement).value).toBe('9,99')
    expect(
      within(zeile(0)).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 16 Stück.'),
    ).toBeDefined()
  })
})

describe('KassenzettelPruefen, Sammelknopf als Umschalter (Spez 3.39)', () => {
  const sammel = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement
  const status = () => [0, 1, 2, 3].map((platz) => within(zeile(platz)).getByText(/^(Nicht zugeordnet|Erkannt|Weggelassen)$/).textContent)

  it('lässt die offenen weg und holt genau sie auf einmal zurück, derselbe Knopf behält den Fokus', () => {
    zeige(fixture('lidl-2018'))
    const knopf = sammel(WEGLASSEN)
    knopf.focus()
    fireEvent.click(knopf)
    expect(status()).toEqual(['Weggelassen', 'Weggelassen', 'Weggelassen', 'Weggelassen'])
    expect(sammel('Weggelassene zurückholen')).toBe(knopf)
    expect(document.activeElement).toBe(knopf)
    // Umschalter mit wechselndem Namen: kein aria-pressed daneben.
    expect(knopf.getAttribute('aria-pressed')).toBeNull()
    fireEvent.click(knopf)
    expect(status()).toEqual(['Nicht zugeordnet', 'Nicht zugeordnet', 'Nicht zugeordnet', 'Nicht zugeordnet'])
    expect(sammel(WEGLASSEN)).toBe(knopf)
  })

  it('nennt die Anzahl im Namen, zählt mit und sagt daneben, wohin die Zeilen gehen (Spez 3.47)', () => {
    zeige(fixture('lidl-2018'))
    const knopf = sammel('4 nicht zugeordnete Zeilen weglassen')
    const erklaerung = screen.getByText(SAMMEL_SATZ)
    expect(knopf.getAttribute('aria-describedby')).toBe(erklaerung.id)
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Weglassen' }))
    expect(sammel('3 nicht zugeordnete Zeilen weglassen')).toBe(knopf)
    fireEvent.click(within(zeile(1)).getByRole('button', { name: 'Weglassen' }))
    expect(sammel('2 nicht zugeordnete Zeilen weglassen')).toBe(knopf)
    fireEvent.click(knopf)
    // Beim Rueckweg kein Satz: Er gilt dem Weglassen.
    expect(sammel('Weggelassene zurückholen')).toBe(knopf)
    expect(screen.queryByText(SAMMEL_SATZ)).toBeNull()
    expect(knopf.getAttribute('aria-describedby')).toBeNull()
  })

  it('steht bei nur einer nicht zugeordneten Zeile nicht da, auch ohne Satz (Spez 3.48)', () => {
    zeige(fixture('lidl-2018'))
    for (const platz of [0, 1, 2]) fireEvent.click(within(zeile(platz)).getByRole('button', { name: 'Weglassen' }))
    expect(screen.queryByRole('button', { name: WEGLASSEN })).toBeNull()
    expect(screen.queryByText(SAMMEL_SATZ)).toBeNull()
    expect(screen.getByText('1 Zeile ist noch keinem Getränk zugeordnet.')).toBeDefined()
    // Die Zeile selbst laesst sich weiter einzeln weglassen.
    expect(within(zeile(3)).getByRole('button', { name: 'Weglassen' })).toBeDefined()
  })

  it('holt eine von Hand weggelassene Zeile nicht mit zurück', () => {
    zeige(fixture('lidl-2018'))
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Weglassen' }))
    fireEvent.click(sammel(WEGLASSEN))
    fireEvent.click(sammel('Weggelassene zurückholen'))
    expect(status()).toEqual(['Weggelassen', 'Nicht zugeordnet', 'Nicht zugeordnet', 'Nicht zugeordnet'])
  })

  it('bietet das Weglassen an, sobald wieder zwei Zeilen offen sind, und nimmt sie dazu', () => {
    zeige(fixture('lidl-2018'))
    fireEvent.click(sammel(WEGLASSEN))
    fireEvent.click(within(zeile(1)).getByRole('button', { name: 'Wieder aufnehmen' }))
    // Eine offene: noch der Rueckweg (Spez 3.48).
    expect(sammel('Weggelassene zurückholen')).toBeDefined()
    fireEvent.click(within(zeile(2)).getByRole('button', { name: 'Wieder aufnehmen' }))
    fireEvent.click(sammel(WEGLASSEN))
    fireEvent.click(sammel('Weggelassene zurückholen'))
    expect(status()).toEqual(['Nicht zugeordnet', 'Nicht zugeordnet', 'Nicht zugeordnet', 'Nicht zugeordnet'])
  })

  it('steht nicht da, wenn keine Zeile offen und keine von ihm weggelassen ist', () => {
    zeige(fixture('lidl-2018'))
    for (const platz of [0, 1, 2, 3]) fireEvent.click(within(zeile(platz)).getByRole('button', { name: 'Weglassen' }))
    expect(screen.queryByRole('button', { name: WEGLASSEN })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Weggelassene zurückholen' })).toBeNull()
    fireEvent.click(within(zeile(2)).getByRole('button', { name: 'Wieder aufnehmen' }))
    expect(screen.queryByRole('button', { name: WEGLASSEN })).toBeNull()
    fireEvent.click(within(zeile(1)).getByRole('button', { name: 'Wieder aufnehmen' }))
    expect(sammel(WEGLASSEN).disabled).toBe(false)
  })

  it('sperrt auch den Rückweg, solange die Zuordnungen laden', () => {
    zeige(fixture('lidl-2018'), { zuordnungenLaden: true, start: [{ art: 'offeneWeglassen' }] })
    const knopf = sammel('Weggelassene zurückholen')
    expect(knopf.disabled).toBe(true)
    const satz = screen.getByText('Gemerkte Zuordnungen werden geladen …')
    expect(satz.getAttribute('role')).toBe('status')
    expect(knopf.getAttribute('aria-describedby')).toBe(satz.id)
  })
})

describe('KassenzettelPruefen, Programmierfehler (Ruling 13)', () => {
  it('wirft, wenn das gewählte Getränk einer Zeile fehlt', () => {
    const still = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    try {
      expect(() =>
        zeige(fixture('lidl-2018'), {
          start: [{ art: 'getraenkWaehlen', nr: 3, artikelId: 'g1', einheitVorgabe: { art: 'kasten' }, eingeschenkt: false }],
          getraenke: [G2, G9],
        }),
      ).toThrow('getraenk fehlt: g1')
    } finally {
      still.mockRestore()
    }
  })
})

describe('KassenzettelPruefen, während die Zuordnungen laden (Ruling 10)', () => {
  it('sperrt „Offene weglassen“, das einzelne „Weglassen“ bleibt', () => {
    zeige(fixture('lidl-2018'), { vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' }, zuordnungenLaden: true })
    const sammel = screen.getByRole('button', { name: WEGLASSEN }) as HTMLButtonElement
    expect(sammel.disabled).toBe(true)
    fireEvent.click(within(zeile(0)).getByRole('button', { name: 'Weglassen' }))
    expect(within(zeile(0)).getByText('Weggelassen')).toBeDefined()
    expect(within(zeile(1)).getByText('Nicht zugeordnet')).toBeDefined()
  })

  it('Endabnahme F8: nennt den Grund mit einem Satz neben dem Sammelknopf; ohne Laden steht er nicht da', () => {
    zeige(fixture('lidl-2018'), { vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' }, zuordnungenLaden: true })
    const satz = screen.getByText('Gemerkte Zuordnungen werden geladen …')
    expect(satz.getAttribute('role')).toBe('status')
    const sammel = screen.getByRole('button', { name: WEGLASSEN })
    const erklaerung = screen.getByText(SAMMEL_SATZ)
    // Beide Saetze beschreiben den Knopf: warum gesperrt, und wohin die Zeilen gehen (Spez 3.47).
    expect(sammel.getAttribute('aria-describedby')).toBe(`${satz.id} ${erklaerung.id}`)
    cleanup()

    zeige(fixture('lidl-2018'), { vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' } })
    expect(screen.queryByText('Gemerkte Zuordnungen werden geladen …')).toBeNull()
    expect(screen.getByRole('button', { name: WEGLASSEN }).getAttribute('aria-describedby')).toBe(screen.getByText(SAMMEL_SATZ).id)
  })
})

describe('KassenzettelPruefen: Warnung vor doppelter Erfassung', () => {
  const SATZ = /^Bei diesem Geschäft gibt es am 27\.11\.2026 schon einen Einkauf über 3,26\s€\. Ist das derselbe Kassenzettel\?$/

  it('zeigt den Satz als Status in der Fußleiste, vor „Übernommen werden“, und sperrt nichts', () => {
    const { onUebernehmen } = zeige(fixture('lidl-2018'), {
      vorgabe: { lieferantId: 'l1', lieferdatum: '2026-11-26' },
      doppelt: { lieferdatum: '2026-11-27', summeCent: 326 },
    })
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    // Der Betrag steht in eigenem Element: getByText sieht nur den Eigentext.
    const hinweis = screen.getAllByRole('status').find((el) => SATZ.test(el.textContent))
    if (hinweis === undefined) throw new Error('Satz fehlt')
    expect(hinweis.tagName).toBe('P')
    expect(hinweis.textContent).toMatch(SATZ)
    const uebernommen = screen.getByText(/^Übernommen werden/)
    expect(hinweis.compareDocumentPosition(uebernommen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(uebernehmenKnopf().getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(uebernehmenKnopf())
    expect(onUebernehmen).toHaveBeenCalledTimes(1)
  })

  it('zeigt ohne doppelt keinen solchen Satz', () => {
    zeige(fixture('lidl-2018'))
    expect(screen.queryByText(/Ist das derselbe Kassenzettel/)).toBeNull()
  })
})

describe('KassenzettelPruefen: Satz zum erkannten Geschäft (N2-3)', () => {
  const haus: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true }
  const gh = (): GelesenerZettel => ({ ...fixture('lidl-2018'), geschaeft: 'getraenkehaus-friesack' })

  it('P1: vorgewählt aus der Vorlage steht „Erkannt am Kassenzettel.“ am Feld, ohne Status', () => {
    zeige(gh(), { lieferanten: [haus] })
    const hinweis = screen.getByText('Erkannt am Kassenzettel.')
    expect(lieferant().getAttribute('aria-describedby')).toBe(hinweis.id)
    expect(screen.queryByText('aus dem Kopf erkannt')).toBeNull()
    // Der Sperrsatz der offenen Zeilen waere sonst der einzige Status.
    fireEvent.click(screen.getByRole('button', { name: WEGLASSEN }))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('P4 (Spez 3.38): neben dem erkannten Geschäft fehlt „Geschäft neu anlegen“, bis die Wahl geändert wird', () => {
    const { onLieferantNeu } = zeige(gh(), { lieferanten: [haus] })
    expect(lieferant().value).toBe('l3')
    expect(screen.queryByRole('button', { name: 'Geschäft neu anlegen' })).toBeNull()
    // Auch „bitte wählen“ ist eine Aenderung: Die Erkennung ist dann bestritten.
    fireEvent.change(lieferant(), { target: { value: '' } })
    expect(screen.queryByText('Erkannt am Kassenzettel.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Geschäft neu anlegen' }))
    expect(onLieferantNeu).toHaveBeenCalledTimes(1)
    // Dasselbe Geschaeft von Hand wieder gewaehlt bleibt eine Wahl von Hand.
    fireEvent.change(lieferant(), { target: { value: 'l3' } })
    expect(screen.getByRole('button', { name: 'Geschäft neu anlegen' })).toBeDefined()
  })

  it('P5 (Spez 3.38): aus dem Formular vorgegeben bleibt „Geschäft neu anlegen“ stehen', () => {
    zeige(gh(), { lieferanten: [haus], vorgabe: { lieferantId: 'l3', lieferdatum: '2026-11-26' } })
    expect(lieferant().value).toBe('l3')
    expect(screen.getByRole('button', { name: 'Geschäft neu anlegen' })).toBeDefined()
  })

  it('P2: leer und ohne Treffer steht der lange Satz', () => {
    zeige(gh(), { lieferanten: [{ id: 'l1', name: 'Aldi', aktiv: true }] })
    expect(screen.getByText('Kassenzettel von „Getränkehaus Friesack“. Dieses Geschäft gibt es noch nicht.')).toBeDefined()
  })

  it('P3: leer und inaktiv steht nur der kurze Satz (Review Focus 2)', () => {
    zeige(gh(), { lieferanten: [{ ...haus, aktiv: false }] })
    expect(screen.getByText(/^Kassenzettel von/).textContent).toBe('Kassenzettel von „Getränkehaus Friesack“.')
  })
})

describe('KassenzettelPruefen: grüne Haken bei Geschäft und Datum (Spez 3.42)', () => {
  const haus: ZettelLieferant = { id: 'l3', name: 'Getränkehaus Friesack', aktiv: true }
  const gh = (): GelesenerZettel => ({ ...fixture('lidl-2018'), geschaeft: 'getraenkehaus-friesack' })
  /** Der Kasten aus Beschriftung, Feld und Satz; der Haken steht darin. */
  const kastenVon = (feld: HTMLElement) => feld.closest('.flex-col') as HTMLElement
  const haken = (feld: HTMLElement) => kastenVon(feld).querySelector('svg.text-erfolg')

  it('Haken beim erkannten Geschaeft: der Satz bleibt hoerbar und beschreibt das Feld', () => {
    zeige(gh(), { lieferanten: [haus] })
    expect(haken(lieferant())).not.toBeNull()
    expect(haken(lieferant())?.getAttribute('aria-hidden')).toBe('true')
    const satzElement = screen.getByText('Erkannt am Kassenzettel.')
    expect(satzElement.classList.contains('sr-only')).toBe(true)
    expect(lieferant().getAttribute('aria-describedby')).toBe(satzElement.id)
  })

  it('Haken auch bei „aus dem Kopf erkannt“', () => {
    zeige(fixture('hoffmann-rechts'))
    expect(lieferant().value).toBe('l2')
    expect(haken(lieferant())).not.toBeNull()
    expect(screen.getByText('aus dem Kopf erkannt').classList.contains('sr-only')).toBe(true)
  })

  it('Haken weg nach Änderung, auch zurück auf dasselbe Geschäft', () => {
    zeige(gh(), { lieferanten: [haus, { id: 'l1', name: 'Aldi', aktiv: true }] })
    fireEvent.change(lieferant(), { target: { value: 'l1' } })
    expect(haken(lieferant())).toBeNull()
    fireEvent.change(lieferant(), { target: { value: 'l3' } })
    expect(haken(lieferant())).toBeNull()
    expect(screen.getByRole('button', { name: 'Geschäft neu anlegen' })).toBeDefined()
  })

  it('Hinweise bleiben sichtbar und ohne Haken', () => {
    zeige(gh(), { lieferanten: [{ id: 'l1', name: 'Aldi', aktiv: true }] })
    const hinweis = screen.getByText('Kassenzettel von „Getränkehaus Friesack“. Dieses Geschäft gibt es noch nicht.')
    expect(hinweis.classList.contains('sr-only')).toBe(false)
    expect(haken(lieferant())).toBeNull()
  })

  it('Haken beim Datum vom Zettel, weg nach Änderung', () => {
    zeige(fixture('lidl-2018'))
    const datum = screen.getByLabelText('Einkaufsdatum') as HTMLInputElement
    expect(haken(datum)).not.toBeNull()
    const vomZettel = screen.getByText('vom Zettel')
    expect(vomZettel.classList.contains('sr-only')).toBe(true)
    expect(datum.getAttribute('aria-describedby')).toBe(vomZettel.id)
    fireEvent.change(datum, { target: { value: '2018-02-17' } })
    expect(haken(datum)).toBeNull()
  })

  it('ohne Datum vom Zettel kein Haken', () => {
    zeige({ ...fixture('lidl-2018'), datum: null })
    expect(haken(screen.getByLabelText('Einkaufsdatum'))).toBeNull()
  })
})

describe('KassenzettelPruefen: Pfand und Leergut im Satz unten (Spez 3.31)', () => {
  // Wasser mit Pfand, eine Leergutrueckgabe, Cola. Nummern der Posten: Wasser 0,
  // Pfand 1, Leergut 2, Cola 3.
  const MIT_LEERGUT = leseZettel(['EUR', 'Wasser 0,49', 'Pfand 0,25', 'Leergut -0,75', 'Cola 1,99', 'Summe 1,98'].join('\n'))
  const FLASCHE = { art: 'flasche' } as const
  const waehle = (nr: number, artikelId: string): PruefAktion => ({ art: 'getraenkWaehlen', nr, artikelId, einheitVorgabe: FLASCHE, eingeschenkt: false })

  it('nennt übernommenes Pfand und Leergut getrennt von der Ware', () => {
    zeige(MIT_LEERGUT, { start: [waehle(0, 'g2'), waehle(3, 'g1')] })
    expect(satz(/^Übernommen werden/)).toMatch(/^Übernommen werden 2,48\s€, dazu 0,25\s€ Pfand, abzüglich 0,75\s€ Leergut\.$/)
    expect(screen.getByText('Leergut')).toBeDefined()
  })

  it('nennt das Leergut auch, solange das Pfand noch nicht zugeordnet ist', () => {
    zeige(MIT_LEERGUT, { start: [waehle(3, 'g1')] })
    expect(satz(/^Übernommen werden/)).toMatch(
      /^Übernommen werden 1,99\s€ von 2,48\s€ Ware, abzüglich 0,75\s€ Leergut, ohne nicht zugeordnetes Pfand\.$/,
    )
  })
})

describe('KassenzettelPruefen: Eingabetaste (Spezifikation 3.50)', () => {
  const MIT_L1 = { lieferantId: 'l1', lieferdatum: '2026-11-26' }
  /** Die Textfelder der Postenliste, in DOM-Reihenfolge. */
  const listenfelder = () => within(screen.getAllByRole('list')[0]!).getAllByRole('textbox')

  it('Enter springt ins nächste Feld', () => {
    zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [anwenden('l1', [gemerkt('mineralwasserstill', 'g2', 1)])],
    })
    const [anzahl, preis] = listenfelder()
    anzahl!.focus()
    expect(fireEvent.keyDown(anzahl!, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(preis)
    // Die Zahl der Zeilen wechselt: jedes Feld traegt next, und am Ende
    // verlaesst der Handler das Feld.
    for (const feld of listenfelder()) expect(feld.getAttribute('enterkeyhint')).toBe('next')
  })

  it('Enter im letzten Feld speichert nicht', () => {
    // Kein <form>: Auch wenn „Übernehmen“ frei waere, geht am letzten Feld
    // nur die Tastatur zu.
    const { onUebernehmen } = zeige(fixture('lidl-2018'), {
      vorgabe: MIT_L1,
      start: [anwenden('l1', [gemerkt('mineralwasserstill', 'g2', 1)])],
    })
    const felder = listenfelder()
    const letztes = felder[felder.length - 1]!
    letztes.focus()
    expect(fireEvent.keyDown(letztes, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(letztes)
    expect(onUebernehmen).not.toHaveBeenCalled()
  })
})
