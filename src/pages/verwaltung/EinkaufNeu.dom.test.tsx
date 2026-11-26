// fireEvent und NICHT userEvent, wie in Einkauf.dom.test.tsx und im ganzen
// Haus: @testing-library/user-event ist nicht installiert.
//
// Aus demselben Grund stehen hier keine DOM-Matcher: @testing-library/jest-dom
// ist ebenfalls nicht installiert, src/test/setupDom.ts laedt nichts
// dergleichen, und keine Testdatei des Hauses benutzt seine Matcher. Geprueft
// wird mit toBeDefined(), .getAttribute() und .textContent — Vorbild
// src/pages/Bestand.dom.test.tsx:177-178, :242 und :271.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationssperreKontext } from '../../components/navigationssperreKontext'
import type { Navigationssperre } from '../../components/navigationssperreKontext'
import type { Kassenclient } from '../../lib/supabase'
import { EinkaufNeu } from './EinkaufNeu'

vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
vi.mock('../../data/artikel')

import { bucheWareneingang } from '../../data/wareneingang'
import { ladeLieferanten } from '../../data/lieferant'
import { ladeArtikel } from '../../data/artikel'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferanten).mockResolvedValue([
    { id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true },
    { id: 'l9', name: 'Stillgelegt', kontakt: null, aktiv: false },
  ])
  // Alle NEUN Pflichtfelder aus src/data/artikel.ts:43-53 — ohne
  // kategorieName TS2739/TS2345 und Schritt 5 rot.
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true },
    { id: 'a9', bezeichnung: 'Ausgelistet', groesse: null, kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 20, mindestbestand: 0, zielbestand: 0, aktiv: false },
    { id: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieId: 'k1',
      kategorieName: 'Wasser',
      gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true },
  ])
  vi.mocked(bucheWareneingang).mockResolvedValue({
    wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
  })
})

async function baue() {
  const ergebnis = render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
  await screen.findByLabelText(/lieferant/i)
  return ergebnis
}

/**
 * Derselbe Aufbau MIT Navigationssperre. Die uebrigen Faelle bauen sie
 * bewusst nicht: Die Seite liest den Kontext und nicht den werfenden Hook
 * (EinkaufNeu.tsx, `useContext(NavigationssperreKontext)`), laeuft also auch
 * ohne Provider — und ein Rahmen, den ein Fall nicht braucht, waere eine
 * Behauptung ueber seine Abhaengigkeiten (Ruling R26).
 *
 * EIN Objekt fuer die ganze Lebensdauer der Seite und NICHT `value={{ … }}`
 * im JSX: Der Sperrsatz-Effekt haengt an `setzeSperrsatz`, und ein frisches
 * Objekt je Rendern liesse ihn bei jedem Durchlauf neu laufen — die Folge der
 * Aufrufe waere dann Rauschen statt Nachweis. Hausform:
 * src/pages/Kasse.dom.test.tsx:174-181.
 */
async function baueMitSperre() {
  const sperre: Navigationssperre = { sperrsatz: null, setzeSperrsatz: vi.fn() }
  const ergebnis = render(
    <NavigationssperreKontext.Provider value={sperre}>
      <MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>
    </NavigationssperreKontext.Provider>,
  )
  await screen.findByLabelText(/lieferant/i)
  return { ...ergebnis, sperre }
}

function fuelleEineZeile() {
  fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
  fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
  fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })

  // Das Preisfeld wird zusaetzlich VERLASSEN, obwohl der Knopf schon vorher
  // entsperrt ist: <Geldfeld> ruft onWert bei JEDEM Tastendruck auf
  // (Geldfeld.tsx:onChange) und EinkaufNeu.tsx:onWert parst den Rohtext
  // sofort ueber lesePreis() — eigener Testfall weiter unten
  // ("entsperrt den Knopf schon beim Tippen"). Das blur hier bildet nur das
  // UEBLICHE Verhalten nach (wer ein Feld ausfuellt, verlaesst es danach) und
  // loest die Normalisierung der Anzeige aus (`function verlassen()` in
  // Geldfeld.tsx, aus "10" wird sichtbar "10,00").
  const preis = screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!
  fireEvent.change(preis, { target: { value: '10,00' } })
  fireEvent.blur(preis)
}

describe('EinkaufNeu', () => {
  it('nennt Titel und Knopf mit den neuen Wörtern', async () => {
    await baue()
    expect(screen.getByRole('heading', { name: 'Lieferung erfassen' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Lieferung speichern' })).toBeDefined()
  })

  it('zeigt je Position die Flaschen je Kasten und, sobald eine Anzahl steht, den Zugang in Stück', async () => {
    // Nutzerrueckmeldung: Vor dem Speichern war nicht zu sehen, wie viele
    // Flaschen eine Position in den Bestand bringt.
    await baue()
    const position = within(screen.getByRole('listitem'))
    expect(position.queryByText(/Flaschen je Kasten oder Karton/)).toBeNull()

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(position.getByText('24 Flaschen je Kasten oder Karton.')).toBeDefined()

    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '3' } })
    expect(position.getByText('24 Flaschen je Kasten oder Karton. In den Bestand kommen 72 Stück.')).toBeDefined()

    // Eine unlesbare Anzahl nennt keinen Zugang.
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2,5' } })
    expect(position.getByText('24 Flaschen je Kasten oder Karton.')).toBeDefined()
  })

  it('sagt bei einem Getränk ohne Kasten „einzeln, ohne Kasten oder Karton“ statt „1 Flaschen je Kasten“', async () => {
    // Review-Fund: 1 ist der Vorgabewert von p_gebinde_groesse in
    // artikel_speichern; der Plural waere dort falsch und der Satz schief. Die
    // Maske zeigt dort „Flaschen“ als gewaehlt; derselbe Zustand, derselbe Satz,
    // auch nach einem Klick auf „Flaschen“ (Spezifikation 3.10).
    await baue()
    const position = within(screen.getByRole('listitem'))
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(position.getByText('Einzeln, ohne Kasten oder Karton.')).toBeDefined()

    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '3' } })
    expect(position.getByText('Einzeln, ohne Kasten oder Karton. In den Bestand kommen 3 Stück.')).toBeDefined()
    expect(position.queryByText(/Flaschen je/)).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'Flaschen' }))
    expect(position.getByText('Einzeln, ohne Kasten oder Karton. In den Bestand kommen 3 Stück.')).toBeDefined()
  })

  it('zieht nach dem Buchen eine NEUE Kennung — sonst verschluckt der zweite Beleg', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(1))

    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).not.toBe(erste)
  })

  it('entsperrt den Knopf schon beim Tippen — ohne das Preisfeld zu verlassen (Befund K5)', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })
    fireEvent.change(screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!, { target: { value: '10,00' } })
    // Bewusst KEIN blur: Geldfeld.tsx:onChange ruft onWert bei JEDEM
    // Tastendruck auf, und EinkaufNeu.tsx:onWert parst den Rohtext sofort
    // ueber lesePreis() in Cent — der Knopf muss also schon jetzt entsperrt
    // sein und nicht erst nach dem Verlassen des Feldes.
    const knopf = screen.getByRole('button', { name: /lieferung speichern/i })
    expect(knopf.getAttribute('aria-disabled')).toBeNull()

    fireEvent.click(knopf)
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(1))
  })

  it('behaelt die Kennung nach einem FEHLER — der Wareneingang bucht absolut', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(
      new Error('Bitte die Netzverbindung prüfen.'))
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    await screen.findByRole('alert')

    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).toBe(erste)
  })

  it('quittiert bereits_gebucht mit einem EIGENEN Satz, der Anzahl und Summe nennt', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: true, summeCent: 5600, positionen: 3,
    })
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    // Gegriffen wird ueber den TEXT, nie ueber findByRole('status'): Der
    // Sperrgrund traegt dieselbe Rolle (Entwurf:421-423), und nach dem Buchen
    // ist die Positionsliste wieder leer — beide stehen also GLEICHZEITIG da,
    // getByRole('status') faende zwei Elemente und wuerfe. Das Haus hat den
    // Fall schon gemessen: Zaehlung.dom.test.tsx:35-41 und :749-762.
    const satz = await screen.findByText(/war bereits gespeichert/i)
    expect(satz.textContent).toContain('3')
    // Der Betrag wird mit \s verglichen, weil Intl vor das Eurozeichen ein
    // geschuetztes Leerzeichen (U+00A0) setzt (money.ts) und .textContent den
    // Leerraum NICHT normalisiert. Ein Vergleich mit gewoehnlichem Leerzeichen
    // schluege fehl. Hausform: src/kasse/Bezahlen.dom.test.tsx:143 und der
    // Kopfkommentar von src/abschluss/Abschlussdetail.dom.test.tsx:42-43.
    expect(satz.textContent).toMatch(/56,00\s€/)
  })

  it('beugt die Positionszahl richtig: „1 Position“ und nicht „1 Positionen“ (Befund K1)', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    const satz = await screen.findByText(/lieferung gespeichert:/i)
    expect(satz.textContent).toMatch(/1 Position\b/)
    expect(satz.textContent).not.toMatch(/1 Positionen/)
  })

  it('bietet keinen inaktiven Lieferanten und keinen inaktiven Artikel an', async () => {
    await baue()
    expect(screen.queryByRole('option', { name: /Stillgelegt/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Ausgelistet/ })).toBeNull()
  })

  it('nennt den Sperrgrund, statt den Knopf stumm zu sperren', async () => {
    await baue()
    const knopf = screen.getByRole('button', { name: /lieferung speichern/i })
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    // toHaveAccessibleDescription stammt ebenfalls aus jest-dom. Der Verweis
    // wird deshalb von Hand aufgeloest, genau wie in
    // src/kasse/Bezahlen.dom.test.tsx:139-143. Die eigene Zusicherung auf die
    // Kennung steht davor, damit ein fehlendes aria-describedby als solches
    // scheitert und nicht als "undefined passt nicht".
    const grundId = knopf.getAttribute('aria-describedby')
    expect(grundId).not.toBeNull()
    expect(document.getElementById(grundId ?? '')?.textContent).toMatch(/Getränk/i)
    fireEvent.click(knopf)
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('markiert die unvollstaendige Zeile, nicht nur das Formular', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })
    // Preis der ERSTEN Zeile ebenfalls gesetzt — nicht weil es noetig waere
    // (EinkaufNeu.tsx:onWert parst schon beim Tippen, siehe fuelleEineZeile()
    // oben), sondern damit diese Zeile bis auf den fehlenden Artikel
    // vollstaendig aussieht: Die Pruefung unten gilt NUR der zweiten, echten
    // Luecke.
    const preis = screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!
    fireEvent.change(preis, { target: { value: '10,00' } })
    fireEvent.blur(preis)
    expect(screen.getAllByLabelText(/getränk/i)[1]!.getAttribute('aria-invalid')).toBe('true')
  })

  it('markiert auch die Zeile, der NUR der Preis fehlt', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })

    // Das LEERE Preisfeld ausdruecklich verlassen, und genau darin steckt der
    // Fall: leseGeldfeld('') ist { ok: true, cent: null }, verlassen() ruft
    // also onFehler(null) — Geldfelds EIGENER Fehlerzustand bleibt leer, und
    // ohne das Prop `ungueltig` truege das Feld aria-invalid="false", waehrend
    // der Sperrgrund am Knopf vom Preis spricht. Bei vierzig Positionen waere
    // die schuldige Zeile dann nur durch Abhoeren aller vierzig Preisfelder zu
    // finden.
    const preis = screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!
    fireEvent.blur(preis)

    expect(preis.getAttribute('aria-invalid')).toBe('true')
    // Der Verweis von Hand aufgeloest, wie am Knopf weiter oben:
    // toHaveAccessibleDescription stammt aus jest-dom und gibt es hier nicht.
    const grundId = preis.getAttribute('aria-describedby')
    expect(grundId).not.toBeNull()
    expect(document.getElementById(grundId ?? '')?.textContent).toBe('Bitte in jeder Position den Preis eintragen.')
  })

  it('sperrt die Navigation, solange ein ungebuchter Lieferschein steht', async () => {
    const { sperre } = await baueMitSperre()
    // Beim Oeffnen steht kein Lieferschein da: Das Datum ist vorbelegt, aber
    // eine leere Zeile ist nichts, was beim Verlassen verloren gehen koennte.
    expect(sperre.setzeSperrsatz).not.toHaveBeenCalled()

    fuelleEineZeile()
    // Der Wortlaut wird NICHT aus der Seite importiert — ein Test, der die
    // Konstante holt, prueft nur, dass sie sich selbst gleich ist. Gemessen
    // wird die Aussage des Satzes.
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(
      expect.stringContaining('noch nicht gespeichert'),
    )

    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    // Nach dem Buchen ist die Liste geleert — es gibt nichts mehr zu
    // verlieren, und eine Rueckfrage vor dem Verlassen waere ein Hindernis
    // ohne Anlass.
    //
    // In waitFor und nicht danach: Das Loesen haengt am Aufraeumen eines
    // Effekts, und der laeuft erst in dem Commit, den die Antwort der RPC
    // ausloest. Ein Griff unmittelbar nach dem Klick sah gemessen noch den
    // Sperrsatz — er misst dann das Zeitfenster und nicht die Regel.
    await waitFor(() => {
      expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
    })
  })

  it('uebergibt Cent als Ganzzahl, nicht Euro', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /lieferung speichern/i }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
        positionen: [{ artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: null }],
      }))
    })
  })

  it('zeigt einen Leerzustand statt eines leeren Auswahlfeldes', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([])
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    expect(
      await screen.findByText(
        'Es ist kein aktives Getränk angelegt. Eine Lieferung geht immer auf ein Getränk. Sobald eines angelegt und aktiv ist, steht es hier zur Wahl.',
      ),
    ).toBeDefined()
    expect(screen.getByRole('link', { name: /Getränke/i })).toBeDefined()
  })
})

describe('EinkaufNeu: Einheit je Position', () => {
  function radio(name: string) {
    return screen.getByRole('radio', { name }) as HTMLInputElement
  }

  it('zeigt je Position die Einheit mit „Kästen oder Kartons“ vorgewählt', async () => {
    await baue()
    const position = within(screen.getByRole('group', { name: 'Position 1' }))
    const einheit = within(position.getByRole('group', { name: 'Einheit' }))
    expect(einheit.getAllByRole('radio')).toHaveLength(3)
    expect((einheit.getByRole('radio', { name: 'Kästen oder Kartons' }) as HTMLInputElement).checked).toBe(true)
  })

  it('wechselt bei „Flaschen“ Beschriftungen und Vorschau', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '0,89' } })
    fireEvent.click(radio('Flaschen'))

    expect((screen.getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('6')
    expect(screen.getByLabelText('Preis je Flasche')).toBeDefined()
    expect(screen.getByText('Einzeln gekauft. In den Bestand kommen 6 Stück.')).toBeDefined()
    expect(screen.getByText(/Summe der erfassten Positionen/).textContent).toMatch(/5,34\s€/)
  })

  it('zeigt bei „Packung“ das Feld „Flaschen je Packung“ und sperrt bis zur Zahl', async () => {
    await baue()
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    const sperrsatz = 'Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen.'
    expect(screen.getByText(new RegExp(sperrsatz))).toBeDefined()
    const feld = screen.getByLabelText('Flaschen je Packung')
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(feld.getAttribute('aria-describedby') ?? '')?.textContent).toContain(sperrsatz)

    fireEvent.change(feld, { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Packung'), { target: { value: '4,99' } })
    expect(screen.getByText('6 Flaschen je Packung. In den Bestand kommen 12 Stück.')).toBeDefined()
    expect(screen.queryByText(new RegExp(sperrsatz))).toBeNull()
  })

  it.each([
    ['Kästen oder Kartons', null, null],
    ['Flaschen', null, 1],
    ['Packung', '6', 6],
  ] as const)('schickt die Packungsgröße je Einheit: %s', async (name, packung, erwartet) => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio(name))
    if (packung !== null) fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: packung } })
    fireEvent.change(screen.getByLabelText(/^Anzahl /), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(/^Preis je /), { target: { value: '1,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
        positionen: [expect.objectContaining({ gebindeGroesse: erwartet })],
      }))
    })
  })

  // Seit der Entscheidung des Projektinhabers vom 26.11.2026 (Endabnahme,
  // Minor 3) schickt die Vorgabezeile eines solchen Getraenks 1 und nicht mehr
  // `null`: Gebucht wird, was am Bildschirm gewaehlt steht. Das loest Review
  // Focus 4 des Plans ab.
  it('bietet bei einem Getränk mit 1 Flasche je Kasten nur „Flaschen“ und „Packung“', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(screen.queryByRole('radio', { name: 'Kästen oder Kartons' })).toBeNull()
    expect(radio('Flaschen').checked).toBe(true)
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '1,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a2', anzahlGebinde: 1, preisJeGebindeCent: 100, gebindeGroesse: 1 },
    ])
  })

  it('behält Anzahl und Preis beim Wechsel der Einheit', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '10,00' } })
    fireEvent.click(radio('Packung'))
    fireEvent.click(radio('Kästen oder Kartons'))
    expect((screen.getByLabelText('Anzahl Kästen oder Kartons') as HTMLInputElement).value).toBe('2')
    expect((screen.getByLabelText('Preis je Kasten oder Karton') as HTMLInputElement).value).toBe('10,00')
    expect(screen.getByText(/Summe der erfassten Positionen/).textContent).toMatch(/20,00\s€/)
  })

  it('setzt nach dem Speichern die Einheit zurück', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Packung'), { target: { value: '4,99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await screen.findByText(/Lieferung gespeichert:/)
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
    // Das Feld ist unter „Kästen oder Kartons“ ohnehin verborgen; erst der Wechsel
    // auf „Packung“ zeigt, ob die alte Groesse zurueckgekehrt ist.
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    expect((screen.getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('')
    expect(screen.getByText(/Bitte bei jeder Packung die Flaschen je Packung als ganze Zahl eintragen\./)).toBeDefined()
  })

  // Endabnahme I-1: Bei Kastengroesse 1 zeigt die Maske „Flaschen“, gespeichert
  // ist die Vorgabe. Ohne die Wache kippte die Zeile beim Wechsel auf ein
  // Getraenk mit 24 still auf „Kästen oder Kartons“: 144 statt 6 Flaschen.
  it('behält „Flaschen“ beim Wechsel des Getränks, wenn schon Zahlen stehen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)
    expect(radio('Kästen oder Kartons').checked).toBe(false)
    expect((screen.getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('6')
    expect(screen.getByText('Einzeln gekauft. In den Bestand kommen 6 Stück.')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1 },
    ])
  })

  // Derselbe Kipp auf dem Umweg ueber die leere Wahl: Ohne Getraenk zeigt die
  // Maske die gespeicherte Einheit, die leere Wahl zaehlt deshalb wie eine
  // Kastengroesse ueber 1.
  it('behält „Flaschen“ auch auf dem Umweg über „bitte wählen“', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: '' } })
    expect(radio('Flaschen').checked).toBe(true)
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1 },
    ])
  })

  // Die Gegenrichtung: Eine frische Zeile, in der nur das falsche Getraenk
  // angetippt und korrigiert wurde, faellt auf die Vorgabe zurueck. Sonst
  // gingen 3 Kaesten zu 15,99 als 3 Flaschen hinaus.
  it('fällt ohne Zahlen beim Wechsel des Getränks auf „Kästen oder Kartons“ zurück', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect(radio('Flaschen').checked).toBe(false)

    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '15,99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null },
    ])
  })

  // Re-Review N-1: Es zaehlt, UNTER WELCHER Einheit die Zahlen getippt wurden,
  // nicht nur, dass welche dastehen. 3 Kaesten zu 15,99, ein Abstecher auf ein
  // Getraenk mit Kastengroesse 1 und zurueck: Ohne die Unterscheidung gingen 3
  // Flaschen zu 15,99 hinaus statt 72. Das blosse Verlassen des Preisfeldes
  // unter „Flaschen“ ist dabei kein Tippen: Geldfeld ruft onWert auch beim
  // Verlassen auf, mit unveraendertem Text.
  it('schreibt „Flaschen“ nicht fest, wenn die Zahlen unter „Kästen oder Kartons“ getippt wurden', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })
    const preis = screen.getByLabelText('Preis je Kasten oder Karton')
    fireEvent.change(preis, { target: { value: '15,99' } })
    fireEvent.blur(preis)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(radio('Flaschen').checked).toBe(true)
    fireEvent.blur(screen.getByLabelText('Preis je Flasche'))

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect((screen.getByLabelText('Anzahl Kästen oder Kartons') as HTMLInputElement).value).toBe('3')

    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null },
    ])
  })

  // Eine ausdrueckliche Wahl ordnet die Zahlen neu ein: Wer nach 6 Flaschen
  // „Kästen oder Kartons“ anklickt, hat damit gesagt, was die Zahlen sind. Ein
  // Abstecher auf ein Getraenk mit Kastengroesse 1 darf das nicht kippen.
  it('hält ein ausdrücklich gewähltes „Kästen oder Kartons“ gegen Zahlen, die unter „Flaschen“ standen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.click(radio('Kästen oder Kartons'))
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: null },
    ])
  })

  // Getippt und wieder geloescht ist so gut wie nicht getippt: Ohne Zahlen
  // faellt die Zeile auf die Vorgabe zurueck, auch wenn vorher etwas unter
  // „Flaschen“ stand.
  it('schreibt „Flaschen“ nicht fest, wenn die Zahlen wieder gelöscht sind', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
  })

  // Re-Review R16, P2: Es zaehlt je Feld, unter welcher Einheit die Zahl
  // entstand, die JETZT dasteht. 3 Kaesten, ein Abstecher auf ein Getraenk mit
  // Kastengroesse 1, dort eine 1 in den Preis getippt und wieder geloescht:
  // Die einzige stehende Zahl wurde unter „Kästen oder Kartons“ eingetragen.
  // Mit einem Stempel fuer die ganze Zeile gingen 3 Flaschen hinaus statt 72.
  it('schreibt „Flaschen“ nicht fest, wenn dort nur ein Preis getippt und wieder gelöscht wurde', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    const preisFlasche = screen.getByLabelText('Preis je Flasche')
    fireEvent.change(preisFlasche, { target: { value: '1' } })
    fireEvent.change(preisFlasche, { target: { value: '' } })
    fireEvent.blur(preisFlasche)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    // Vor jedem Griff auf die Beschriftung „Preis je Kasten oder Karton“: Stuende
    // die Zeile auf „Flaschen“, hiesse das Feld anders, und der Fall fiele am
    // Griff statt an der Einheit.
    expect(radio('Kästen oder Kartons').checked).toBe(true)

    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '15,99' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null },
    ])
  })

  // Re-Review R16, P1: Ein geleertes Feld ist nicht unter „Flaschen“
  // eingetragen. 3 zu 15,99 unter „Kästen oder Kartons“, ein Abstecher auf ein
  // Getraenk mit Kastengroesse 1, dort nur die Anzahl geleert: Der Preis, der
  // noch steht, gilt weiter je Kasten oder Karton.
  it('schreibt „Flaschen“ nicht fest, wenn dort nur die Anzahl geleert wurde', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })
    const preis = screen.getByLabelText('Preis je Kasten oder Karton')
    fireEvent.change(preis, { target: { value: '15,99' } })
    fireEvent.blur(preis)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect((screen.getByLabelText('Preis je Kasten oder Karton') as HTMLInputElement).value).toBe('15,99')
  })

  // Die Gegenprobe zu P1: Der Preis allein haelt „Flaschen“, wenn ER unter
  // „Flaschen“ steht. 6 zu 0,89 auf einem Getraenk mit Kastengroesse 1, die
  // Anzahl geleert, dann ein Getraenk mit 24: Die 0,89 sind ein Preis je
  // Flasche, und als Preis je Kasten oder Karton ergaeben sie round(89 / 24) =
  // 4 Cent als Einkaufspreis. Faellt die Preishaelfte der Wache weg oder gilt
  // wieder ein Stempel fuer die ganze Zeile, kippt dieser Fall.
  it('hält „Flaschen“, wenn dort nur die Anzahl geleert wurde und der Preis stehen bleibt', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    // Vor jedem Griff auf „Anzahl Flaschen“, aus demselben Grund wie in P2.
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText(/lieferant/i), { target: { value: 'l1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lieferung speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1 },
    ])
  })

  // Der gewollte Mischfall aus F-20 (Spezifikation 3.16): Der Preis steht unter
  // „Kästen oder Kartons“, die Anzahl wurde unter „Flaschen“ eingetragen. Ein
  // Feld ist unter „Flaschen“ entstanden, also bleibt „Flaschen“, und die Zeile
  // zeigt nach dem Wechsel, wofuer der Preis jetzt gilt. Faellt die
  // Anzahlhaelfte der Wache weg, kippt dieser Fall.
  it('hält „Flaschen“, wenn der Preis unter „Kästen oder Kartons“ und die Anzahl unter „Flaschen“ steht', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    const preis = screen.getByLabelText('Preis je Kasten oder Karton')
    fireEvent.change(preis, { target: { value: '15,99' } })
    fireEvent.blur(preis)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '3' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    // Vor dem Griff auf „Preis je Flasche“, aus demselben Grund wie in P2.
    expect(radio('Flaschen').checked).toBe(true)
    expect((screen.getByLabelText('Preis je Flasche') as HTMLInputElement).value).toBe('15,99')
  })

  // Nur Leerzeichen sind keine Zahl: leseAnzahl trimmt und liest daraus `null`,
  // die Zeile ist also so leer wie ohne Eingabe. Ein Leerzeichen unter
  // „Flaschen“ darf deshalb beim Wechsel nichts festhalten.
  it('zählt eine Anzahl aus Leerzeichen nicht als unter „Flaschen“ eingetragen', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '   ' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
  })

  // Endabnahme, Minor 1: Eine Packung ohne lesbare Groesse ist eine unfertige
  // Zeile und zaehlt in der Summe nicht mit; erst mit der Groesse kommt sie
  // dazu. Die Summe ist die einzige Stelle, an der die zweite Wache neben der
  // Sperre zu sehen ist.
  it('zählt eine Packung ohne Größe nicht in die Summe', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    fireEvent.change(screen.getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Packung'), { target: { value: '10,00' } })
    // Mit dem Doppelpunkt davor, sonst passte /0,00/ auch auf „20,00“.
    expect(screen.getByText(/Summe der erfassten Positionen/).textContent).toMatch(/Positionen:\s0,00\s€/)

    fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: '6' } })
    expect(screen.getByText(/Summe der erfassten Positionen/).textContent).toMatch(/Positionen:\s20,00\s€/)
  })
})

// Spezifikation 3.7: Vor dem Entfernen einer Zeile mit Eingaben fragt die
// Maske nach, eine leere Zeile geht sofort. Echter Fokus laesst sich in jsdom
// nicht pruefen, deshalb die Reihenfolge der Knoepfe als Stellvertreter.
describe('EinkaufNeu: Position entfernen', () => {
  async function zweiZeilenMitEingabeInDerZweiten() {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[1]!, { target: { value: '3' } })
  }

  it('entfernt eine leere Zeile ohne Rückfrage', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    expect(screen.getAllByLabelText(/anzahl kästen oder kartons/i)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Position 2 entfernen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByLabelText(/anzahl kästen oder kartons/i)).toHaveLength(1)
  })

  it('fragt vor dem Entfernen einer Zeile mit Eingaben, „Abbrechen“ zuerst', async () => {
    await zweiZeilenMitEingabeInDerZweiten()
    fireEvent.click(screen.getByRole('button', { name: 'Position 2 entfernen' }))
    const dialog = screen.getByRole('dialog', { name: 'Position 2 entfernen?' })
    expect(within(dialog).getByText('Die Angaben dieser Position gehen verloren.')).toBeDefined()
    // Nicht endgueltig: der Satz steht nicht da.
    expect(within(dialog).queryByText('Das lässt sich nicht rückgängig machen.')).toBeNull()
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe[0]?.textContent).toBe('Abbrechen')
    expect(knoepfe[1]?.textContent).toBe('Entfernen')
  })

  it('behält die Zeile beim Abbrechen und entfernt sie beim Bestätigen, ohne Datenaufruf', async () => {
    await zweiZeilenMitEingabeInDerZweiten()
    fireEvent.click(screen.getByRole('button', { name: 'Position 2 entfernen' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abbrechen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByLabelText(/anzahl kästen oder kartons/i)).toHaveLength(2)
    expect((screen.getAllByLabelText(/anzahl kästen oder kartons/i)[1] as HTMLInputElement).value).toBe('3')

    fireEvent.click(screen.getByRole('button', { name: 'Position 2 entfernen' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Entfernen' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getAllByLabelText(/anzahl kästen oder kartons/i)).toHaveLength(1)
    // Die Zeile lebt nur in der Maske: Weder Abbrechen noch Bestaetigen
    // beruehrt die Datenbank.
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('entfernt genau die gefragte Zeile und nicht die erste', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '1' } })
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[1]!, { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Position 2 entfernen' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Entfernen' }))
    const felder = screen.getAllByLabelText(/anzahl kästen oder kartons/i)
    expect(felder).toHaveLength(1)
    expect((felder[0] as HTMLInputElement).value).toBe('1')
  })
})
