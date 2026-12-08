// fireEvent statt userEvent und keine DOM-Matcher, wie im ganzen Haus
// (siehe den Kopf von EinkaufNeu.dom.test.tsx).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { getraenkename } from '../../test/getraenkename'
import { istEingeschenkt } from '../einheit'
import type { Einheit } from '../typen'
import { FIXTUREN } from './fixtures'
import { leseZettel } from './lesen'
import { pruefReducer, startZustand } from './pruefen'
import type { PruefAktion, ZeilenWahl } from './pruefen'
import type { ZettelGetraenk, ZettelLieferant, ZettelPosten } from './typen'
import { ZettelZeile } from './ZettelZeile'

// g1 mit Kastengroesse 24, g2 mit Kastengroesse 1 (wie in pruefen.test.ts).
const G1: ZettelGetraenk = { id: 'g1', bezeichnung: 'Pils', groesse: '0,5 l', gebindeGroesse: 24, aktiv: true, glaeserJeFlasche: 1 }
const G2: ZettelGetraenk = { id: 'g2', bezeichnung: 'Mineralwasser still', groesse: '1,5 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 1 }
// Spez 3.78: aus der Flasche eingeschenkt, 16 Doppelte je 0,7-l-Flasche.
const GK: ZettelGetraenk = { id: 'gk', bezeichnung: 'Goldkrone', groesse: '0,7 l', gebindeGroesse: 1, aktiv: true, glaeserJeFlasche: 16 }
const LIEFERANTEN: readonly ZettelLieferant[] = [{ id: 'l1', name: 'Getränke Müller', aktiv: true }]

// lidl-2018: nr 0 Milchmischgetraenk 0,49; nr 3 Mineralwasser still 2 x 0,19;
// nr 4 Pfand zu nr 3.
const ZETTEL = leseZettel(FIXTUREN['lidl-2018'])

function posten(nr: number): ZettelPosten {
  const gefunden = ZETTEL.posten.find((p) => p.nr === nr)
  if (gefunden === undefined) throw new Error(`posten fehlt: ${String(nr)}`)
  return gefunden
}

/** Die Wahl einer Zeile nach den Aktionen, ueber startZustand und den Reducer (Ruling 8). */
function wahlNach(nr: number, ...aktionen: PruefAktion[]): ZeilenWahl {
  const zustand = aktionen.reduce(
    pruefReducer,
    startZustand(ZETTEL, { lieferantId: 'l1', lieferdatum: '2026-11-26' }, LIEFERANTEN),
  )
  const wahl = zustand.zeilen.find((w) => w.nr === nr)
  if (wahl === undefined) throw new Error(`wahl fehlt: ${String(nr)}`)
  return wahl
}

const waehle = (nr: number, getraenk: ZettelGetraenk, einheitVorgabe: Einheit): PruefAktion => ({
  art: 'getraenkWaehlen',
  nr,
  artikelId: getraenk.id,
  einheitVorgabe,
  eingeschenkt: istEingeschenkt(getraenk.glaeserJeFlasche),
})

type Props = ComponentProps<typeof ZettelZeile>

function zeige(teil: Partial<Props> & Pick<Props, 'posten'>) {
  const verteile = vi.fn<(a: PruefAktion) => void>()
  const onGetraenkWaehlen = vi.fn<() => void>()
  const props: Props = {
    wahl: null,
    zugehoerig: null,
    getraenk: null,
    gemerktVon: null,
    vorschlag: null,
    namensvorschlag: null,
    merkenMoeglich: false,
    disabled: false,
    verteile,
    onGetraenkWaehlen,
    ...teil,
  }
  render(
    <ul>
      <ZettelZeile {...props} />
    </ul>,
  )
  return { verteile, onGetraenkWaehlen, zeile: screen.getByRole('listitem') }
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement

describe('ZettelZeile', () => {
  it('Spez 3.42: gemerkt und sicher gelesen steht der Haken rechts am Getränknamen, das Wort ohne Haken', () => {
    const gemerkt: PruefAktion = {
      art: 'zuordnungenAnwenden',
      lieferantId: 'l1',
      antwort: {
        schluessel: ['milchmischgetraenk', 'biohaferdrink', 'jacobskraenkraeftig', 'mineralwasserstill'],
        zuordnungen: [{ schluessel: 'mineralwasserstill', zetteltext: 'Mineralwasser still', artikelId: 'g2', gebindeGroesse: 1, geaendertAm: '2026-11-20T18:00:00Z', geaendertVon: 'Anna' }],
      },
      getraenke: [G1, G2],
    }
    const wahl = wahlNach(3, gemerkt)
    expect(wahl.herkunft).toBe('gemerkt')
    const { zeile } = zeige({ posten: posten(3), wahl, getraenk: G2, gemerktVon: 'Anna' })
    const name = within(zeile).getByText(getraenkename('Mineralwasser still 1,5 l'))
    const haken = name.parentElement?.querySelector('svg.text-erfolg')
    expect(haken).not.toBeNull()
    expect(haken?.getAttribute('aria-hidden')).toBe('true')
    // Der Haken steht hinter dem Namen, nicht vor dem Statuswort.
    expect(name.compareDocumentPosition(haken!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(zeile).getByText('Erkannt').querySelector('svg')).toBeNull()
    expect(within(zeile).getByText('vom Kassenzettel übernommen').classList.contains('sr-only')).toBe(true)
  })

  it('Spez 3.42: gemerkt, aber unsicher gelesen oder geändert: kein Haken', () => {
    const gemerkt: PruefAktion = {
      art: 'zuordnungenAnwenden',
      lieferantId: 'l1',
      antwort: {
        schluessel: ['milchmischgetraenk', 'biohaferdrink', 'jacobskraenkraeftig', 'mineralwasserstill'],
        zuordnungen: [{ schluessel: 'mineralwasserstill', zetteltext: 'Mineralwasser still', artikelId: 'g2', gebindeGroesse: 1, geaendertAm: '2026-11-20T18:00:00Z', geaendertVon: 'Anna' }],
      },
      getraenke: [G1, G2],
    }
    const faelle: { name: string; p: ZettelPosten; w: ZeilenWahl }[] = [
      { name: 'Lesemarke', p: { ...posten(3), marken: ['ki_unsicher'] }, w: wahlNach(3, gemerkt) },
      { name: 'Anzahl geändert', p: posten(3), w: wahlNach(3, gemerkt, { art: 'anzahlText', nr: 3, text: '5' }) },
      { name: 'Preis geändert', p: posten(3), w: wahlNach(3, gemerkt, { art: 'preisText', nr: 3, text: '0,29' }) },
    ]
    for (const fall of faelle) {
      const { zeile } = zeige({ posten: fall.p, wahl: fall.w, getraenk: G2, gemerktVon: 'Anna' })
      expect(zeile.querySelector('svg.text-erfolg'), fall.name).toBeNull()
      expect(within(zeile).queryByText('vom Kassenzettel übernommen'), fall.name).toBeNull()
      cleanup()
    }
  })

  it('zeigt eine offene Zeile mit Wort, gelesenem Text und Betrag', () => {
    const { zeile } = zeige({ posten: posten(3), wahl: wahlNach(3) })
    expect(within(zeile).getByText('Nicht zugeordnet')).toBeDefined()
    // Kein doppelter Platzhalter neben dem Wort (Spez 3.47).
    expect(within(zeile).queryByText('Kein Getränk gewählt')).toBeNull()
    expect(within(zeile).getByText('Gelesen: Mineralwasser still')).toBeDefined()
    expect(zeile.textContent).toMatch(/0,38\s€/)
    // Ohne Getraenk kein Haken (Spez 3.42).
    expect(zeile.querySelector('svg.text-erfolg')).toBeNull()
    // Felder gibt es erst mit einem Getraenk.
    expect(screen.queryByRole('group', { name: 'Einheit' })).toBeNull()
  })

  it('meldet „Getränk wählen“ und „Weglassen“', () => {
    const { verteile, onGetraenkWaehlen } = zeige({ posten: posten(3), wahl: wahlNach(3) })
    fireEvent.click(screen.getByRole('button', { name: 'Getränk wählen' }))
    expect(onGetraenkWaehlen).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Weglassen' }))
    expect(verteile).toHaveBeenCalledWith({ art: 'weglassen', nr: 3 })
  })

  it('bietet den Namensvorschlag als einen Tipp an; der Dialog heißt dann „Anderes Getränk wählen“ (Spez 3.48)', () => {
    const aktion: PruefAktion = { art: 'getraenkWaehlen', nr: 3, artikelId: 'g2', einheitVorgabe: { art: 'flasche' }, eingeschenkt: false }
    const { verteile, onGetraenkWaehlen, zeile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3),
      namensvorschlag: { name: 'Wasser still 1,5 l', aktion },
    })
    fireEvent.click(within(zeile).getByRole('button', { name: 'Wasser still 1,5 l zuordnen' }))
    expect(verteile).toHaveBeenCalledWith(aktion)
    expect(within(zeile).queryByRole('button', { name: 'Getränk wählen' })).toBeNull()
    fireEvent.click(within(zeile).getByRole('button', { name: 'Anderes Getränk wählen' }))
    expect(onGetraenkWaehlen).toHaveBeenCalledTimes(1)
  })

  it('schaltet mit wechselndem Namen und ohne aria-pressed auf „Wieder aufnehmen“', () => {
    const { verteile, zeile } = zeige({ posten: posten(3), wahl: wahlNach(3, { art: 'weglassen', nr: 3 }) })
    expect(within(zeile).getByText('Weggelassen')).toBeDefined()
    // An der weggelassenen Zeile bleibt der Platzhalter (Spez 3.47).
    expect(within(zeile).getByText('Kein Getränk gewählt')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Weglassen' })).toBeNull()
    const knopf = screen.getByRole('button', { name: 'Wieder aufnehmen' })
    expect(knopf.getAttribute('aria-pressed')).toBeNull()
    fireEvent.click(knopf)
    expect(verteile).toHaveBeenCalledWith({ art: 'wiederAufnehmen', nr: 3 })
    // Auch eine weggelassene Zeile bekommt ein Getraenk (der Reducer nimmt sie dann auf).
    expect(screen.getByRole('button', { name: 'Getränk wählen' })).toBeDefined()
  })

  it('zeigt „Erkannt“ ohne Haken bei einem von Hand gewählten Getränk, Getränkename und Felder', () => {
    const { zeile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3, waehle(3, G1, { art: 'flasche' })),
      getraenk: G1,
    })
    expect(within(zeile).getByText('Erkannt')).toBeDefined()
    // Spez 3.42: Von Hand eingetragen hat es der Mensch, nicht der Bon.
    expect(zeile.querySelector('svg.text-erfolg')).toBeNull()
    expect(within(zeile).queryByText('vom Kassenzettel übernommen')).toBeNull()
    expect(within(zeile).getByText(getraenkename('Pils 0,5 l'))).toBeDefined()
    const einheit = within(screen.getByRole('group', { name: 'Einheit' }))
    expect(einheit.getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['kasten', 'flasche', 'packung'])
    expect(radio('Flaschen').checked).toBe(true)
    expect(radio('Flaschen').name).toBe('einheit-zettel-3')
    expect((screen.getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Preis je Flasche') as HTMLInputElement).value).toBe('0,19')
    expect(screen.getByText('Einzeln gekauft. In den Bestand kommen 2 Stück.')).toBeDefined()
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
  })

  it('bietet bei Kastengröße 1 „Flaschen“ und „Packung“, aber keine „Kästen oder Kartons“', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, G2, { art: 'kasten' })), getraenk: G2 })
    expect(screen.queryByRole('radio', { name: 'Kästen oder Kartons' })).toBeNull()
    expect(radio('Flaschen').checked).toBe(true)
    expect(radio('Packung').checked).toBe(false)
    expect(screen.getByText('Einzeln, ohne Kasten oder Karton. In den Bestand kommen 2 Stück.')).toBeDefined()
  })

  // Spez 3.78: Ein eingeschenktes Getraenk hat keinen Kasten und wird in
  // Flaschen gekauft. Die Zeile bietet keine Einheit zur Wahl an, nennt die
  // Flaschen und zaehlt im Satz darunter die Glaeser.
  it('bietet bei einem eingeschenkten Getränk keine Einheit an und zählt die Gläser', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, GK, { art: 'flasche' })), getraenk: GK })
    expect(screen.queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
    expect((screen.getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Preis je Flasche') as HTMLInputElement).value).toBe('0,19')
    expect(screen.getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.')).toBeDefined()
  })

  it('zeigt die Einheit eines ganzen Getränks daneben weiter zur Wahl', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, G1, { art: 'flasche' })), getraenk: G1 })
    expect(screen.getByRole('group', { name: 'Einheit' })).toBeDefined()
    expect(screen.getByText('Einzeln gekauft. In den Bestand kommen 2 Stück.')).toBeDefined()
  })

  // Spez 3.78: Eine Packung an einem eingeschenkten Getraenk (vom Zetteltext,
  // gemerkt oder von Hand fuer ein anderes Getraenk) bleibt eine Packung. Die
  // Zeile zeigt sie ohne Wahl der Einheit; die Groesse bleibt aenderbar.
  it('zeigt bei einem eingeschenkten Getränk eine stehende Packung mit änderbarer Größe', () => {
    const { verteile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3, waehle(3, GK, { art: 'packung', groesse: 6 })),
      getraenk: GK,
    })
    expect(screen.queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect((screen.getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('6')
    expect((screen.getByLabelText('Anzahl Packungen') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Preis je Packung') as HTMLInputElement).value).toBe('0,19')
    expect(screen.queryByLabelText('Anzahl Flaschen')).toBeNull()
    expect(screen.getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 192 Stück.')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: '1' } })
    expect(verteile).toHaveBeenCalledWith({ art: 'packungText', nr: 3, text: '1' })
  })

  // Der Haken behauptet „vom Kassenzettel übernommen“. Bei einer gemerkten
  // Packung an einem eingeschenkten Getraenk stimmt das, solange die Zeile
  // die gemerkte Packung zeigt; wer die Groesse aendert, hat von Hand
  // gewaehlt, und der Haken faellt weg.
  it('3.78: der Haken steht an einer gemerkten Packung eines eingeschenkten Getränks, bis die Größe geändert wird', () => {
    const gemerkt: PruefAktion = {
      art: 'zuordnungenAnwenden',
      lieferantId: 'l1',
      antwort: {
        schluessel: ['milchmischgetraenk', 'biohaferdrink', 'jacobskraenkraeftig', 'mineralwasserstill'],
        zuordnungen: [{ schluessel: 'mineralwasserstill', zetteltext: 'Mineralwasser still', artikelId: 'gk', gebindeGroesse: 6, geaendertAm: '2026-11-20T18:00:00Z', geaendertVon: 'Anna' }],
      },
      getraenke: [G1, G2, GK],
    }
    const wahl = wahlNach(3, gemerkt)
    expect(wahl.einheit).toEqual({ art: 'packung', groesse: 6 })
    const { zeile } = zeige({ posten: posten(3), wahl, getraenk: GK, gemerktVon: 'Anna' })
    expect(within(zeile).getByText('vom Kassenzettel übernommen')).toBeDefined()
    expect((within(zeile).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('6')
    cleanup()

    const geaendert = wahlNach(3, gemerkt, { art: 'packungText', nr: 3, text: '1' })
    const { zeile: danach } = zeige({ posten: posten(3), wahl: geaendert, getraenk: GK, gemerktVon: 'Anna' })
    expect(within(danach).queryByText('vom Kassenzettel übernommen')).toBeNull()
    expect(within(danach).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.')).toBeDefined()
  })

  it('schickt Anzahl und Preis als Text an den Reducer', () => {
    const { verteile } = zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, G1, { art: 'kasten' })), getraenk: G1 })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })
    expect(verteile).toHaveBeenCalledWith({ art: 'anzahlText', nr: 3, text: '3' })
    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '15,9x' } })
    expect(verteile).toHaveBeenCalledWith({ art: 'preisText', nr: 3, text: '15,9x' })
  })

  it('schickt den Satz des Geldfelds beim Verlassen und zeigt den gespeicherten', () => {
    const wahl = wahlNach(3, waehle(3, G1, { art: 'kasten' }), { art: 'preisText', nr: 3, text: '15,9x' })
    const { verteile } = zeige({ posten: posten(3), wahl, getraenk: G1 })
    fireEvent.blur(screen.getByLabelText('Preis je Kasten oder Karton'))
    expect(verteile).toHaveBeenCalledWith({ art: 'preisFehler', nr: 3, satz: 'Bitte einen Betrag wie 3,50 eingeben.' })
    cleanup()
    const mitFehler = wahlNach(
      3,
      waehle(3, G1, { art: 'kasten' }),
      { art: 'preisText', nr: 3, text: '15,9x' },
      { art: 'preisFehler', nr: 3, satz: 'Bitte einen Betrag wie 3,50 eingeben.' },
    )
    zeige({ posten: posten(3), wahl: mitFehler, getraenk: G1 })
    expect(screen.getByRole('alert').textContent).toBe('Bitte einen Betrag wie 3,50 eingeben.')
    // Unlesbar heisst unbekannt, nicht 0.
    expect(screen.getByRole('listitem').textContent).toMatch(/unbekannt/)
  })

  it('schickt bei „Packung“ die Größe aus dem Feld mit (Ruling 9)', () => {
    // Packung mit 6, dann Flaschen: Der Packungstext bleibt „6“ stehen.
    const wahl = wahlNach(
      3,
      waehle(3, G1, { art: 'packung', groesse: 6 }),
      { art: 'einheitSetzen', nr: 3, einheit: { art: 'flasche' } },
    )
    const { verteile } = zeige({ posten: posten(3), wahl, getraenk: G1 })
    fireEvent.click(radio('Packung'))
    expect(verteile).toHaveBeenCalledWith({ art: 'einheitSetzen', nr: 3, einheit: { art: 'packung', groesse: 6 } })
    fireEvent.click(radio('Kästen oder Kartons'))
    expect(verteile).toHaveBeenCalledWith({ art: 'einheitSetzen', nr: 3, einheit: { art: 'kasten' } })
  })

  it('zeigt bei „Packung“ das Feld „Flaschen je Packung“', () => {
    const { verteile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3, waehle(3, G1, { art: 'packung', groesse: 6 })),
      getraenk: G1,
    })
    const feld = screen.getByLabelText('Flaschen je Packung') as HTMLInputElement
    expect(feld.value).toBe('6')
    expect(screen.getByLabelText('Anzahl Packungen')).toBeDefined()
    expect(screen.getByText('6 Flaschen je Packung. In den Bestand kommen 12 Stück.')).toBeDefined()
    fireEvent.change(feld, { target: { value: '12' } })
    expect(verteile).toHaveBeenCalledWith({ art: 'packungText', nr: 3, text: '12' })
  })

  it('nennt, wer die Zuordnung gemerkt hat', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, G2, { art: 'flasche' })), getraenk: G2, gemerktVon: 'Anna' })
    expect(screen.getByText('Gemerkt von Anna')).toBeDefined()
  })

  it('zeigt einen Vorschlag und schickt seine Aktion', () => {
    const aktion: PruefAktion = { art: 'getraenkWaehlen', nr: 3, artikelId: 'g2', einheitVorgabe: { art: 'flasche' }, eingeschenkt: false }
    const { verteile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3),
      vorschlag: { name: 'Mineralwasser still 1,5 l', aktion },
    })
    expect(screen.getByText('Vorschlag: Mineralwasser still 1,5 l (ähnlich gemerkt)')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Vorschlag nehmen' }))
    expect(verteile).toHaveBeenCalledWith(aktion)
  })

  it('sagt bei einer Lesemarke „unsicher gelesen“', () => {
    const unsicher: ZettelPosten = { ...posten(3), marken: ['rest_ignoriert'] }
    zeige({ posten: unsicher, wahl: wahlNach(3) })
    expect(screen.getByText('Gelesen: Mineralwasser still')).toBeDefined()
    expect(screen.getByText('unsicher gelesen')).toBeDefined()
  })

  it('sagt ohne Lesemarke nichts von „unsicher“', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3) })
    expect(screen.queryByText(/unsicher/)).toBeNull()
  })

  it('zeigt das Häkchen „Merken“ bei „Erkannt“ und meldet den Wechsel', () => {
    const { verteile } = zeige({
      posten: posten(3),
      wahl: wahlNach(3, waehle(3, G2, { art: 'flasche' })),
      getraenk: G2,
      merkenMoeglich: true,
    })
    const haekchen = screen.getByRole('checkbox', { name: 'Merken' }) as HTMLInputElement
    expect(haekchen.checked).toBe(true)
    fireEvent.click(haekchen)
    expect(verteile).toHaveBeenCalledWith({ art: 'merkenUmschalten', nr: 3 })
  })

  it('zeigt das Häkchen „Merken“ auch bei „Weggelassen“ (Ruling 2)', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, { art: 'weglassen', nr: 3 }), merkenMoeglich: true })
    expect(screen.getByRole('checkbox', { name: 'Merken' })).toBeDefined()
  })

  it('zeigt kein Häkchen „Merken“ bei einer offenen Zeile', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3), merkenMoeglich: true })
    expect(screen.queryByRole('checkbox', { name: 'Merken' })).toBeNull()
  })

  it('zeigt kein Häkchen „Merken“, wenn Merken nicht möglich ist', () => {
    zeige({ posten: posten(3), wahl: wahlNach(3, waehle(3, G2, { art: 'flasche' })), getraenk: G2, merkenMoeglich: false })
    expect(screen.queryByRole('checkbox', { name: 'Merken' })).toBeNull()
  })

  it('nennt eine negative Pfandzeile „Leergut“ (Spez 3.31)', () => {
    const { zeile } = zeige({ posten: { ...posten(4), betragCent: -75, gehoertZu: null }, zugehoerig: null })
    expect(within(zeile).getByText('Leergut')).toBeDefined()
    expect(within(zeile).queryByText('Pfand')).toBeNull()
  })

  it('zeigt Pfand ohne Knöpfe, mit seinem Posten', () => {
    const { zeile } = zeige({ posten: posten(4), zugehoerig: 'Mineralwasser still' })
    expect(within(zeile).getByText('Pfand')).toBeDefined()
    expect(within(zeile).getByText('gehört zu Mineralwasser still')).toBeDefined()
    expect(zeile.textContent).toMatch(/0,50\s€/)
    expect(within(zeile).queryAllByRole('button')).toHaveLength(0)
    expect(within(zeile).queryByText('Kein Getränk gewählt')).toBeNull()
  })

  it('zeigt einen Zeilenrabatt mit seinem Posten', () => {
    const rabatt: ZettelPosten = { ...posten(4), art: 'rabatt', text: 'Rabatt 10 %', betragCent: -25, gehoertZu: 3 }
    const { zeile } = zeige({ posten: rabatt, zugehoerig: 'Mineralwasser still' })
    expect(within(zeile).getByText('Rabatt')).toBeDefined()
    expect(within(zeile).getByText('zu Mineralwasser still')).toBeDefined()
    expect(zeile.textContent).toMatch(/-0,25\s€/)
  })

  it('zeigt einen Rabatt auf den ganzen Kassenzettel', () => {
    const rabatt: ZettelPosten = { ...posten(4), art: 'rabatt', text: 'Coupon', betragCent: -100, gehoertZu: null }
    const { zeile } = zeige({ posten: rabatt })
    expect(within(zeile).getByText('auf den ganzen Kassenzettel, wird nicht übernommen')).toBeDefined()
  })

  it('sperrt Felder und Knöpfe bei disabled', () => {
    zeige({
      posten: posten(3),
      wahl: wahlNach(3, waehle(3, G1, { art: 'kasten' })),
      getraenk: G1,
      merkenMoeglich: true,
      disabled: true,
    })
    for (const knopf of screen.getAllByRole('button')) expect((knopf as HTMLButtonElement).disabled).toBe(true)
    for (const feld of screen.getAllByRole('textbox')) expect((feld as HTMLInputElement).disabled).toBe(true)
    for (const feld of screen.getAllByRole('radio')) expect((feld as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Merken' }) as HTMLInputElement).disabled).toBe(true)
  })
})

describe('ZettelZeile: gelesene Menge', () => {
  const menge = (anzahl: number, einzelCent: number, abgeleitet = false) => ({ anzahl, einzelCent, abgeleitet })
  const ware = (teil: Partial<ZettelPosten>): ZettelPosten => ({
    ...posten(0),
    text: 'Carlsberg AF 0,0% 0,5',
    menge: menge(2, 155),
    marken: [],
    ...teil,
  })
  const absatz = () => screen.getByText(/Gelesen: /).closest('p')!

  it('M1: die Menge steht hinter dem gelesenen Text, der Text bleibt eindeutig und beschreibt das Feld', () => {
    zeige({ posten: ware({}) })
    expect(screen.getByText('Gelesen: Carlsberg AF 0,0% 0,5')).toBeDefined()
    expect(absatz().textContent).toMatch(/^Gelesen: Carlsberg AF 0,0% 0,5 · 2 × 1,55\s€$/)
  })

  it('M2: auch bei Pfand', () => {
    zeige({ posten: ware({ art: 'pfand', text: 'Pfand', menge: menge(2, 8) }) })
    expect(absatz().textContent).toMatch(/· 2 × 0,08\s€/)
  })

  it('M3: ohne Menge kein Malzeichen', () => {
    zeige({ posten: ware({ menge: null }) })
    expect(absatz().textContent).not.toContain('×')
  })

  it('M4: abgeleitet zeigt sie ebenso', () => {
    zeige({ posten: ware({ menge: menge(2, 155, true) }) })
    expect(absatz().textContent).toMatch(/· 2 × 1,55\s€/)
  })

  it('M5: mit Lesemarke endet der Absatz auf „unsicher gelesen“', () => {
    zeige({ posten: ware({ marken: ['komma_eingefuegt'] }) })
    expect(absatz().textContent).toMatch(/· 2 × 1,55\s€ unsicher gelesen$/)
  })
})
