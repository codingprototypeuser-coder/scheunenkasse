// fireEvent und NICHT userEvent, wie in Einkauf.dom.test.tsx und im ganzen
// Haus: @testing-library/user-event ist nicht installiert.
//
// Aus demselben Grund stehen hier keine DOM-Matcher: @testing-library/jest-dom
// ist ebenfalls nicht installiert, src/test/setupDom.ts laedt nichts
// dergleichen, und keine Testdatei des Hauses benutzt seine Matcher. Geprueft
// wird mit toBeDefined(), .getAttribute() und .textContent — Vorbild
// src/pages/Bestand.dom.test.tsx:177-178, :242 und :271.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavigationssperreKontext } from '../../components/navigationssperreKontext'
import type { Navigationssperre } from '../../components/navigationssperreKontext'
import type { KassenzettelErfassung } from '../../einkauf/kassenzettel/KassenzettelErfassung'
import type { GetraenkNeuEingabe, ZettelGetraenk, ZettelLieferant } from '../../einkauf/kassenzettel/typen'
import { uebernimm } from '../../einkauf/kassenzettel/uebernahme'
import type { Uebernahme, ZettelErgebnis } from '../../einkauf/kassenzettel/uebernahme'
import type { ErfassungsPosition } from '../../einkauf/typen'
import { zeilentextFuer } from '../../einkauf/zeilentext'
import type { Zeilentext } from '../../einkauf/zeilentext'
import { AppError } from '../../lib/errors'
import { formatCent } from '../../lib/money'
import type { Kassenclient } from '../../lib/supabase'
import { EinkaufNeu } from './EinkaufNeu'

vi.mock('../../data/wareneingang')
vi.mock('../../data/lieferant')
// Automock wie bisher, ohne importOriginal (Task-18-Ruling 1): Er deckt
// ladeEinArtikel und speichereArtikel mit ab.
vi.mock('../../data/artikel')
vi.mock('../../data/kassenzettel')
vi.mock('../../data/kassenzettelKi')
vi.mock('../../data/kategorie')

type ErfassungProps = Parameters<typeof KassenzettelErfassung>[0]

/**
 * Die Erfassung ist eine Attrappe: Sie legt ihre Props hier ab und bietet
 * zwei Knoepfe. Was „Attrappe übernehmen“ uebergibt, setzt der Fall vorher
 * in `ergebnis`. `vi.hoisted`, weil die Fabrik vor jeder Konstante dieser
 * Datei laeuft (Hausform Bons.dom.test.tsx:52).
 */
const attrappe = vi.hoisted(() => ({
  props: null as ErfassungProps | null,
  ergebnis: null as ZettelErgebnis | null,
}))

vi.mock('../../einkauf/kassenzettel/KassenzettelErfassung', () => ({
  KassenzettelErfassung: (props: ErfassungProps) => {
    attrappe.props = props
    return (
      <div>
        <p>Attrappe der Erfassung</p>
        <button
          type="button"
          onClick={() => {
            if (attrappe.ergebnis === null) throw new Error('Der Fall hat kein Ergebnis gesetzt.')
            props.onUebernehmen(attrappe.ergebnis)
          }}
        >
          Attrappe übernehmen
        </button>
        <button type="button" onClick={props.onVerwerfen}>
          Attrappe verwerfen
        </button>
      </div>
    )
  },
}))

import { bucheWareneingang, ladeLieferungen } from '../../data/wareneingang'
import { ladeLieferanten, speichereLieferant } from '../../data/lieferant'
import { ladeArtikel, ladeEinArtikel, speichereArtikel } from '../../data/artikel'
import { merkeZuordnungen } from '../../data/kassenzettel'
import { kiVerfuegbar, liesMitKi } from '../../data/kassenzettelKi'

const CLIENT = {} as Kassenclient

beforeEach(() => {
  vi.resetAllMocks()
  attrappe.props = null
  attrappe.ergebnis = null
  vi.mocked(ladeLieferanten).mockResolvedValue([
    { id: 'l1', name: 'Getränke Müller', kontakt: null, aktiv: true },
    { id: 'l9', name: 'Stillgelegt', kontakt: null, aktiv: false },
  ])
  // Alle NEUN Pflichtfelder aus src/data/artikel.ts:43-53 — ohne
  // kategorieName TS2739/TS2345 und Schritt 5 rot.
  vi.mocked(ladeArtikel).mockResolvedValue([
    { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
      pfandFlascheCent: null, pfandKastenCent: null },
    { id: 'a9', bezeichnung: 'Ausgelistet', groesse: null, kategorieId: 'k1',
      kategorieName: 'Bier',
      gebindeGroesse: 20, mindestbestand: 0, zielbestand: 0, aktiv: false, glaeserJeFlasche: 1,
      pfandFlascheCent: null, pfandKastenCent: null },
    { id: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieId: 'k1',
      kategorieName: 'Wasser',
      gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
      pfandFlascheCent: null, pfandKastenCent: null },
  ])
  vi.mocked(bucheWareneingang).mockResolvedValue({
    wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
  })
  // Spez 3.41: Lesen per KI ist aus, solange ein Fall es nicht einschaltet.
  vi.mocked(kiVerfuegbar).mockResolvedValue(false)
})

async function baue() {
  const ergebnis = render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
  await screen.findByLabelText(/geschäft/i)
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
  const sperre: Navigationssperre = { sperrsatz: null, sperrrahmen: null, setzeSperrsatz: vi.fn() }
  const ergebnis = render(
    <NavigationssperreKontext.Provider value={sperre}>
      <MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>
    </NavigationssperreKontext.Provider>,
  )
  await screen.findByLabelText(/geschäft/i)
  return { ...ergebnis, sperre }
}

/**
 * Spez 3.79: „Bezahlt aus“ ist Pflicht und ohne Vorwahl. Jeder Fall, der
 * speichert, waehlt hier; fuelleEineZeile() tut es am Ende selbst.
 */
function waehleBezahltAus(quelle: 'Kasse' | 'Tresor' = 'Kasse') {
  fireEvent.click(screen.getByRole('radio', { name: quelle }))
}

/** Der Text aller Elemente, auf die aria-describedby zeigt, von Hand aufgeloest (kein jest-dom). */
function beschreibung(feld: HTMLElement): string {
  return (feld.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter((id) => id !== '')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

/** Geschaeft, eine Zeile Pils (2 Kaesten zu 10,00) und „Bezahlt aus: Kasse“. */
function fuelleEineZeile() {
  fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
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
  waehleBezahltAus()
}

/**
 * Titel und Bleiben-Knopf der Rueckfrage auf dieser Seite. Abgeschrieben und
 * nicht importiert, aus demselben Grund wie die Saetze: Gemessen wird, was am
 * Bildschirm steht.
 */
const RAHMEN = { titel: 'Seite verlassen?', bleiben: 'Auf der Seite bleiben' }

describe('EinkaufNeu', () => {
  it('nennt Titel und Knopf mit den neuen Wörtern', async () => {
    await baue()
    expect(screen.getByRole('heading', { name: 'Einkauf erfassen' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Einkauf speichern' })).toBeDefined()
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
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(1))

    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).not.toBe(erste)
  })

  it('entsperrt den Knopf schon beim Tippen — ohne das Preisfeld zu verlassen (Befund K5)', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })
    fireEvent.change(screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!, { target: { value: '10,00' } })
    waehleBezahltAus()
    // Bewusst KEIN blur: Geldfeld.tsx:onChange ruft onWert bei JEDEM
    // Tastendruck auf, und EinkaufNeu.tsx:onWert parst den Rohtext sofort
    // ueber lesePreis() in Cent — der Klick muss also schon jetzt speichern
    // und nicht erst nach dem Verlassen des Feldes.
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(1))
  })

  it('behaelt die Kennung nach einem FEHLER — der Wareneingang bucht absolut', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(
      new Error('Bitte die Netzverbindung prüfen.'))
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await screen.findByRole('alert')

    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const erste = vi.mocked(bucheWareneingang).mock.calls[0]![1].wareneingangId
    const zweite = vi.mocked(bucheWareneingang).mock.calls[1]![1].wareneingangId
    expect(zweite).toBe(erste)
  })

  it('vergibt bei SK164 eine neue Kennung und lässt die Eingaben stehen', async () => {
    await baue()
    const satz = 'Dieser Eintrag wurde gelöscht und kann nicht erneut gebucht werden. Bitte neu speichern.'
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(new AppError(satz, { klasse: 'dauerhaft', code: 'SK164' }))
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await screen.findByText(satz)

    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => expect(bucheWareneingang).toHaveBeenCalledTimes(2))

    const [erster, zweiter] = vi.mocked(bucheWareneingang).mock.calls
    expect(zweiter![1].wareneingangId).not.toBe(erster![1].wareneingangId)
    expect(zweiter![1].positionen).toEqual(erster![1].positionen)
  })

  it('quittiert bereits_gebucht mit einem EIGENEN Satz, der Anzahl und Summe nennt', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: true, summeCent: 5600, positionen: 3,
    })
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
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
    // Spezifikation 3.35: „Warenwert“ wie in Liste und Einkaufsseite.
    expect(satz.textContent).toMatch(/, Warenwert: 56,00\s€/)
    expect(satz.textContent).not.toMatch(/Summe/)
  })

  it('beugt die Positionszahl richtig: „1 Position“ und nicht „1 Positionen“ (Befund K1)', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockResolvedValue({
      wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1,
    })
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    const satz = await screen.findByText(/einkauf gespeichert:/i)
    expect(satz.textContent).toMatch(/^Einkauf gespeichert: 1 Position, Warenwert: /)
    expect(satz.textContent).toMatch(/1 Position\b/)
    expect(satz.textContent).not.toMatch(/1 Positionen/)
  })

  it('bietet keinen inaktiven Lieferanten und keinen inaktiven Artikel an', async () => {
    await baue()
    expect(screen.queryByRole('option', { name: /Stillgelegt/ })).toBeNull()
    expect(screen.queryByRole('option', { name: /Ausgelistet/ })).toBeNull()
  })

  // Spez 3.97: Der Knopf ist nie abgeblendet; daneben steht, wie viel fehlt.
  it('nennt die Zahl der offenen Angaben am Knopf und speichert damit nichts', async () => {
    await baue()
    const knopf = screen.getByRole('button', { name: /einkauf speichern/i })
    expect(knopf.getAttribute('aria-disabled')).toBeNull()
    expect(beschreibung(knopf)).toBe('Noch 5 Angaben offen')
    fireEvent.click(knopf)
    expect(bucheWareneingang).not.toHaveBeenCalled()

    fuelleEineZeile()
    expect(knopf.getAttribute('aria-describedby')).toBeNull()
    expect(screen.queryByText(/offen$/)).toBeNull()
  })

  it('markiert beim Speichern die unvollstaendige Zeile, nicht nur das Formular', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: /position hinzufügen/i }))
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    const [erstes, zweites] = screen.getAllByLabelText(/getränk/i)
    expect(erstes!.getAttribute('aria-invalid')).toBe('false')
    expect(zweites!.getAttribute('aria-invalid')).toBe('true')
    expect(beschreibung(zweites!)).toBe('Bitte ein Getränk wählen.')
    expect(document.activeElement).toBe(zweites)
  })

  it('markiert auch die Zeile, der NUR der Preis fehlt, und behält den Satz beim Verlassen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '2' } })
    waehleBezahltAus()

    // Ein leeres Feld zu verlassen macht nichts rot (Spez 3.97).
    const preis = screen.getAllByLabelText(/preis je kasten oder karton/i)[0]!
    fireEvent.blur(preis)
    expect(preis.getAttribute('aria-invalid')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    expect(preis.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(preis)
    // Geldfeld loescht seinen EIGENEN Satz beim Verlassen eines leeren Feldes;
    // der Satz zum Fehlenden haengt deshalb nicht an ihm.
    fireEvent.blur(preis)
    expect(preis.getAttribute('aria-invalid')).toBe('true')
    expect(beschreibung(preis)).toBe('Bitte den Preis eintragen.')
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('sperrt die Navigation, solange ein ungespeicherter Einkauf steht', async () => {
    const { sperre } = await baueMitSperre()
    // Beim Oeffnen steht kein Lieferschein da: Das Datum ist vorbelegt, aber
    // eine leere Zeile ist nichts, was beim Verlassen verloren gehen koennte.
    expect(sperre.setzeSperrsatz).not.toHaveBeenCalled()

    fuelleEineZeile()
    // Der Wortlaut wird NICHT aus der Seite importiert — ein Test, der die
    // Konstante holt, prueft nur, dass sie sich selbst gleich ist. Gemessen
    // wird die Aussage des Satzes.
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(
      'Auf dieser Seite steht ein Einkauf, der noch nicht gespeichert ist. Beim Verlassen ist er weg.',
      RAHMEN,
    )

    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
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
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
        positionen: [{ artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: null, pfandCent: null, artikelnummern: [] }],
      }))
    })
  })

  it('zeigt einen Leerzustand statt eines leeren Auswahlfeldes', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([])
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    expect(
      await screen.findByText(
        'Es ist kein aktives Getränk angelegt. Ein Einkauf geht immer auf ein Getränk. Sobald eines angelegt und aktiv ist, steht es hier zur Wahl.',
      ),
    ).toBeDefined()
    expect(screen.getByRole('link', { name: /Getränke/i })).toBeDefined()
  })
})

describe('EinkaufNeu: Pfand, Nummer und Leergut (Spez 3.31)', () => {
  const pfandFeld = () => screen.getAllByLabelText('Pfand für diese Zeile (freiwillig)')[0]!
  const nummernFeld = () => screen.getAllByLabelText('Nummer vom Kassenzettel (freiwillig)')[0]!
  const leergutFeld = () => screen.getByLabelText('Leergut zurück (freiwillig)')

  it('schickt Pfand, Nummern und Leergut mit und zeigt, was bezahlt wurde', async () => {
    vi.mocked(bucheWareneingang).mockResolvedValue({ wareneingangId: 'w', bereitsGebucht: false, summeCent: 2000, positionen: 1 })
    await baue()
    fuelleEineZeile()
    fireEvent.change(pfandFeld(), { target: { value: '6,60' } })
    fireEvent.change(nummernFeld(), { target: { value: '24224, 24225' } })
    fireEvent.change(leergutFeld(), { target: { value: '3,30' } })

    expect(screen.getByText(/^Pfand:/).textContent).toMatch(/Pfand: 6,60\s€, Leergut: 3,30\s€, bezahlt: 23,30\s€/)

    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    const auftrag = vi.mocked(bucheWareneingang).mock.calls[0]![1]
    expect(auftrag.leergutCent).toBe(330)
    expect(auftrag.positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 1000, gebindeGroesse: null, pfandCent: 660, artikelnummern: ['24224', '24225'] },
    ])
  })

  it('schickt leere Felder als „nicht eingetragen“ und eine 0 als 0', async () => {
    vi.mocked(bucheWareneingang).mockResolvedValue({ wareneingangId: 'w', bereitsGebucht: false, summeCent: 2000, positionen: 1 })
    await baue()
    fuelleEineZeile()
    fireEvent.change(leergutFeld(), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    const auftrag = vi.mocked(bucheWareneingang).mock.calls[0]![1]
    expect(auftrag.leergutCent).toBe(0)
    expect(auftrag.positionen[0]?.pfandCent).toBeNull()
  })

  it('sperrt mit Satz, solange ein Pfand oder das Leergut unlesbar ist', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.change(pfandFeld(), { target: { value: 'drei' } })
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    expect(beschreibung(pfandFeld())).toContain('Bitte das Pfand als Betrag eintragen oder das Feld leeren.')
    expect(pfandFeld().getAttribute('aria-invalid')).toBe('true')
    expect(bucheWareneingang).not.toHaveBeenCalled()

    fireEvent.change(pfandFeld(), { target: { value: '' } })
    expect(pfandFeld().getAttribute('aria-invalid')).toBe('false')
    fireEvent.change(leergutFeld(), { target: { value: 'x' } })
    // Ein erst danach falsches Feld wird beim Verlassen rot, nicht beim Tippen.
    expect(leergutFeld().getAttribute('aria-invalid')).toBe('false')
    fireEvent.blur(leergutFeld())
    expect(beschreibung(leergutFeld())).toContain('Bitte das Leergut als Betrag eintragen oder das Feld leeren.')
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('leert das Leergut nach dem Speichern', async () => {
    vi.mocked(bucheWareneingang).mockResolvedValue({ wareneingangId: 'w', bereitsGebucht: false, summeCent: 2000, positionen: 1 })
    await baue()
    fuelleEineZeile()
    fireEvent.change(leergutFeld(), { target: { value: '3,30' } })
    fireEvent.click(screen.getByRole('button', { name: /einkauf speichern/i }))
    await screen.findByText(/Einkauf gespeichert/)
    expect((leergutFeld() as HTMLInputElement).value).toBe('')
  })
})

// Spez 3.79: Das Pfand der Zeile kommt aus dem Getraenk, vom Kassenzettel
// oder von Hand; Fehlendes zaehlt nie als 0; „Bezahlt aus“ ist Pflicht.
// Betraege werden ueber formatCent gebildet, nie als Literal (U+00A0).
describe('EinkaufNeu: Pfand am Getränk und „Bezahlt aus“ (Spez 3.79)', () => {
  // b1 Bier im 20er-Kasten (0,08 je Flasche, 1,50 je Kasten), b2 Wasser einzeln
  // (0,25), b3 Goldkrone eingeschenkt (kein Pfand), b4 Cola ohne eingetragenes Pfand.
  beforeEach(() => {
    vi.mocked(ladeArtikel).mockResolvedValue([
      { id: 'b1', bezeichnung: 'Bier', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
        gebindeGroesse: 20, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: 8, pfandKastenCent: 150 },
      { id: 'b2', bezeichnung: 'Wasser', groesse: '0,7 l', kategorieId: 'k1', kategorieName: 'Wasser',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: 25, pfandKastenCent: 0 },
      { id: 'b3', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieId: 'k2', kategorieName: 'Schnaps',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 16,
        pfandFlascheCent: 0, pfandKastenCent: 0 },
      { id: 'b4', bezeichnung: 'Cola', groesse: '1 l', kategorieId: 'k1', kategorieName: 'Alkoholfrei',
        gebindeGroesse: 12, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: null, pfandKastenCent: null },
    ])
    vi.mocked(merkeZuordnungen).mockResolvedValue({ gemerkt: 0, vergessen: 0 })
  })

  const SATZ_GERECHNET = 'Aus dem Getränk gerechnet.'
  const SATZ_AM_GETRAENK_FEHLT = 'Das Pfand dieses Getränks ist unter „Getränke“ noch nicht eingetragen.'
  const SATZ_VOM_ZETTEL = 'Vom Kassenzettel.'
  const SATZ_BEZAHLT_AUS = 'Bitte wählen, ob aus der Kasse oder aus dem Tresor bezahlt wurde.'
  const SATZ_KASSE =
    'Das Geld bitte auch unter „Geld ein- oder austragen“ als „Geld entnommen“ mit dem Zweck „Einkauf“ eintragen.'
  /** Spez 3.81: „Bezahlt“ unter 0, das Geschaeft gibt Geld heraus. */
  const SATZ_KASSE_HERAUS =
    'Hier gibt das Geschäft Geld heraus. Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen.'
  const SATZ_LEERGUT_NULL =
    'Kein Leergut zurückgegeben? Dann bei „Leergut zurück“ 0 eintragen, sonst lässt sich nicht ausrechnen, was bezahlt wurde.'
  const abgleichSatz = (cent: number) => `Aus dem Getränk gerechnet wären es ${formatCent(cent)}.`

  const pfandFeld = () => screen.getAllByLabelText('Pfand für diese Zeile (freiwillig)')[0] as HTMLInputElement
  const leergutFeld = () => screen.getByLabelText('Leergut zurück (freiwillig)')
  const nimmKnopf = () => screen.queryByRole('button', { name: 'Gerechneten Betrag nehmen' })
  const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement

  /** Geschaeft und eine Zeile mit Getraenk, Anzahl und Preis (Einheit wie vorgewaehlt). */
  function zeile(getraenk: string, anzahl: string, preis = '15,99') {
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: getraenk } })
    fireEvent.change(screen.getByLabelText(/^Anzahl /), { target: { value: anzahl } })
    fireEvent.change(screen.getByLabelText(/^Preis je /), { target: { value: preis } })
  }

  async function speichereUndLies() {
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    return vi.mocked(bucheWareneingang).mock.calls[0]![1]
  }

  /** Ein Kassenzettel mit einer Zeile Bier, 3 Kaesten zu 15,99, ueber die Attrappe uebernommen. */
  function uebernimmBier(pfandCent: number, pfandHerkunft: 'kassenzettel' | 'zusammengefasst' = 'kassenzettel') {
    fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [new File(['f'], 'z.jpg', { type: 'image/jpeg' })] } })
    const position: ErfassungsPosition = {
      zeilenId: 'z2', artikelId: 'b1', anzahlGebinde: 3, preisJeGebindeCent: 1599, einheit: { art: 'kasten' }, pfandCent,
    }
    attrappe.ergebnis = {
      uebernahme: {
        positionen: [position],
        texte: { z2: zeilentextFuer({ art: 'kasten' }, 20, 3, 1599, { pfandCent, nummern: [], pfandHerkunft }) },
        naechsteZeile: 3,
        zusammenfassungen: [],
        sperren: [],
        zeilenVomZettel: 1,
        uebernommenCent: 4797,
        uebernommenPfandCent: pfandCent,
      },
      lieferantId: 'l1',
      lieferdatum: '2026-12-07',
      merken: null,
      leergutCent: 0,
    }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
  }

  describe('Pfand je Zeile', () => {
    it('rechnet das Pfand aus dem Getränk in Flaschen vor, folgt Anzahl und Einheit und schickt es mit', async () => {
      await baue()
      zeile('b1', '3')
      // 3 x (20 x 8 + 150)
      expect(pfandFeld().value).toBe('9,30')
      expect(beschreibung(pfandFeld())).toBe(SATZ_GERECHNET)
      expect(nimmKnopf()).toBeNull()

      fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '2' } })
      expect(pfandFeld().value).toBe('6,20')

      fireEvent.click(radio('Flaschen'))
      expect(pfandFeld().value).toBe('0,16')
      fireEvent.click(radio('Packung'))
      fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: '6' } })
      expect(pfandFeld().value).toBe('0,96')
      fireEvent.click(radio('Kästen oder Kartons'))

      waehleBezahltAus()
      const auftrag = await speichereUndLies()
      expect(auftrag.positionen).toEqual([
        { artikelId: 'b1', anzahlGebinde: 2, preisJeGebindeCent: 1599, gebindeGroesse: null, pfandCent: 620, artikelnummern: [] },
      ])
    })

    // Die Vorgabe 'kasten' bei Kastengroesse 1 zeigt sich als „Flaschen“ und
    // bekommt kein Kastenpfand; ein eingeschenktes Getraenk rechnet je Flasche.
    it('rechnet bei Kastengröße 1 je Flasche und bei einem eingeschenkten Getränk mit 0/0 eine 0', async () => {
      await baue()
      zeile('b2', '6', '0,89')
      expect(pfandFeld().value).toBe('1,50')

      fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'b3' } })
      expect(pfandFeld().value).toBe('0,00')
      expect(beschreibung(pfandFeld())).toBe(SATZ_GERECHNET)

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(0)
    })

    it('sagt, wenn das Pfand am Getränk fehlt, und schickt dann „nicht eingetragen“', async () => {
      await baue()
      // Ohne Getraenk steht kein Satz da.
      expect(pfandFeld().getAttribute('aria-describedby')).toBeNull()
      zeile('b4', '2')
      expect(pfandFeld().value).toBe('')
      expect(beschreibung(pfandFeld())).toBe(SATZ_AM_GETRAENK_FEHLT)

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBeNull()
    })

    // Geldfeld ruft onWert auch beim Verlassen auf. Ohne die Wache waere das
    // gerechnete Pfand danach ein getipptes: Es rechnete nicht mehr mit, und
    // die Zeile ginge mit einem Wert in die Kassenzettel-Uebernahme.
    it('ändert die Herkunft beim bloßen Durchtabben nicht', async () => {
      await baue()
      zeile('b1', '3')
      fireEvent.focus(pfandFeld())
      fireEvent.blur(pfandFeld())
      expect(beschreibung(pfandFeld())).toBe(SATZ_GERECHNET)

      fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '1' } })
      expect(pfandFeld().value).toBe('3,10')

      fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [new File(['f'], 'z.jpg', { type: 'image/jpeg' })] } })
      const formular = attrappe.props?.formular
      expect(formular?.positionen[0]?.pfandCent).toBeNull()
      expect(formular?.texte['z1']?.pfand ?? '').toBe('')
    })

    it('hält ein getipptes Pfand gegen Änderungen fest und bietet den gerechneten Betrag an', async () => {
      await baue()
      zeile('b1', '3')
      fireEvent.change(pfandFeld(), { target: { value: '5,00' } })
      fireEvent.blur(pfandFeld())
      expect(pfandFeld().value).toBe('5,00')
      expect(beschreibung(pfandFeld())).toBe(abgleichSatz(930))
      expect(screen.getByText(/^Aus dem Getränk gerechnet wären es/).textContent).toBe(abgleichSatz(930))

      fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '2' } })
      expect(pfandFeld().value).toBe('5,00')
      expect(screen.getByText(/^Aus dem Getränk gerechnet wären es/).textContent).toBe(abgleichSatz(620))

      const knopf = nimmKnopf()!
      expect(knopf.getAttribute('type')).toBe('button')
      expect(beschreibung(knopf)).toBe(abgleichSatz(620))
      fireEvent.click(knopf)
      expect(pfandFeld().value).toBe('6,20')
      expect(beschreibung(pfandFeld())).toBe(SATZ_GERECHNET)
      expect(nimmKnopf()).toBeNull()

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(620)
    })

    // Befund gegenleser-logik 2: Belegt war das Festhalten nur fuer die Anzahl.
    // Fixtures: Flaschen 3 x 8 = 24, Wasser einzeln 3 x 25 = 75.
    it('hält ein getipptes Pfand auch bei Wechsel der Einheit und des Getränks fest', async () => {
      await baue()
      zeile('b1', '3')
      fireEvent.change(pfandFeld(), { target: { value: '5,00' } })
      fireEvent.blur(pfandFeld())

      fireEvent.click(radio('Flaschen'))
      expect(pfandFeld().value).toBe('5,00')
      expect(beschreibung(pfandFeld())).toBe(abgleichSatz(24))

      fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'b2' } })
      expect(pfandFeld().value).toBe('5,00')
      expect(beschreibung(pfandFeld())).toBe(abgleichSatz(75))

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(500)
    })

    it('hält ein Pfand vom Kassenzettel auch bei Wechsel der Einheit und des Getränks fest', async () => {
      await baue()
      // 930 passt zu 3 Kaesten Bier: noch kein Abgleich.
      uebernimmBier(930)
      expect(beschreibung(pfandFeld())).toBe(SATZ_VOM_ZETTEL)

      fireEvent.click(radio('Flaschen'))
      expect(pfandFeld().value).toBe('9,30')
      expect(beschreibung(pfandFeld())).toBe(`${SATZ_VOM_ZETTEL} ${abgleichSatz(24)}`)

      // Goldkrone ist eingeschenkt und hat „kein Pfand“ (0/0).
      fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'b3' } })
      expect(pfandFeld().value).toBe('9,30')
      expect(beschreibung(pfandFeld())).toBe(`${SATZ_VOM_ZETTEL} ${abgleichSatz(0)}`)

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(930)
    })

    // Befund gegenleser-logik 1: Das gerechnete Pfand steht nicht in der
    // Position (Herkunft 'getraenk'). Die Seite gibt der Uebernahme deshalb
    // den Rueckruf mit; hier rechnet das echte uebernimm mit dem Formular,
    // das die Seite der Erfassung reicht.
    it('zählt das gerechnete Pfand mit, wenn die Zeile mit dem Kassenzettel zusammengefasst wird', async () => {
      await baue()
      zeile('b1', '2')
      // 2 x (20 x 8 + 150)
      expect(pfandFeld().value).toBe('6,20')

      fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [new File(['f'], 'z.jpg', { type: 'image/jpeg' })] } })
      const formular = attrappe.props!.formular
      const uebernahme = uebernimm(
        formular,
        [{ artikelId: 'b1', einheit: { art: 'kasten' }, anzahl: 3, preisCent: 1599, rabattCent: 0, pfandCent: 930, artikelnummer: null }],
        new Map([['b1', 20]]),
      )
      attrappe.ergebnis = { uebernahme, lieferantId: 'l1', lieferdatum: '2026-12-07', merken: null, leergutCent: 0 }
      fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

      expect(pfandFeld().value).toBe('15,50')
      expect(beschreibung(pfandFeld())).toBe(SATZ_VOM_ZETTEL)
      waehleBezahltAus()
      expect((await speichereUndLies()).positionen).toEqual([
        { artikelId: 'b1', anzahlGebinde: 5, preisJeGebindeCent: 1599, gebindeGroesse: null, pfandCent: 1550, artikelnummern: [] },
      ])
    })

    it('nimmt ein geleertes Feld als bewusst „nicht eingetragen“, der Knopf führt zurück', async () => {
      await baue()
      zeile('b1', '3')
      fireEvent.change(pfandFeld(), { target: { value: '' } })
      fireEvent.blur(pfandFeld())
      expect(pfandFeld().value).toBe('')
      expect(screen.getByText(/^Aus dem Getränk gerechnet wären es/).textContent).toBe(abgleichSatz(930))
      expect(screen.getByText(/^Pfand:/).textContent).toMatch(/^Pfand: nicht eingetragen,/)

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBeNull()
    })

    it('gibt dem Kassenzettel Vorrang und zeigt bei 0 ohne Pfandzeile die Lücke', async () => {
      await baue()
      uebernimmBier(0)
      expect(pfandFeld().value).toBe('0,00')
      // Eine Zeile unter dem Feld: Herkunft und Abgleich.
      expect(beschreibung(pfandFeld())).toBe(`${SATZ_VOM_ZETTEL} ${abgleichSatz(930)}`)
      expect(screen.getByText(/^Aus dem Getränk gerechnet wären es/).textContent).toBe(abgleichSatz(930))

      // Eine Aenderung der Anzahl rechnet ein Pfand vom Kassenzettel nicht neu.
      fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '4' } })
      expect(pfandFeld().value).toBe('0,00')
      fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })

      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(0)
    })

    it('zeigt keinen Abgleich, wenn das Pfand vom Kassenzettel zum Getränk passt', async () => {
      await baue()
      uebernimmBier(930)
      expect(pfandFeld().value).toBe('9,30')
      expect(beschreibung(pfandFeld())).toBe(SATZ_VOM_ZETTEL)
      expect(nimmKnopf()).toBeNull()
    })

    it('nimmt auch statt des Pfands vom Kassenzettel den gerechneten Betrag', async () => {
      await baue()
      uebernimmBier(0)
      fireEvent.click(nimmKnopf()!)
      expect(pfandFeld().value).toBe('9,30')
      expect(beschreibung(pfandFeld())).toBe(SATZ_GERECHNET)
      waehleBezahltAus()
      expect((await speichereUndLies()).positionen[0]?.pfandCent).toBe(930)
    })

    // Zusammengefasst laesst sich das Kastenpfand nicht nachrechnen.
    it('bietet bei einer Zusammenfassung keinen Abgleich an', async () => {
      await baue()
      uebernimmBier(0, 'zusammengefasst')
      expect(beschreibung(pfandFeld())).toBe(SATZ_VOM_ZETTEL)
      expect(screen.queryByText(/^Aus dem Getränk gerechnet wären es/)).toBeNull()
      expect(nimmKnopf()).toBeNull()
    })

    it('macht aus einer Änderung am Pfand vom Kassenzettel ein getipptes', async () => {
      await baue()
      uebernimmBier(0)
      fireEvent.blur(pfandFeld())
      expect(beschreibung(pfandFeld())).toBe(`${SATZ_VOM_ZETTEL} ${abgleichSatz(930)}`)
      fireEvent.change(pfandFeld(), { target: { value: '9' } })
      // Von Hand steht kein Satz zur Herkunft da, nur der Abgleich.
      expect(beschreibung(pfandFeld())).toBe(abgleichSatz(930))
      fireEvent.blur(pfandFeld())
      expect(pfandFeld().value).toBe('9,00')
      expect(screen.getByText(/^Aus dem Getränk gerechnet wären es/).textContent).toBe(abgleichSatz(930))
    })
  })

  describe('Summenzeile', () => {
    it('steht erst mit einer fertigen Position da', async () => {
      await baue()
      expect(screen.queryByText(/^Pfand:/)).toBeNull()
      zeile('b1', '3')
      expect(screen.getByText(/^Pfand:/)).toBeDefined()
    })

    it('zählt fehlendes Pfand und Leergut nicht als 0', async () => {
      await baue()
      zeile('b4', '2')
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        'Pfand: nicht eingetragen, Leergut: nicht eingetragen, bezahlt: lässt sich nicht ausrechnen',
      )
      // Der Hinweis zum Leergut steht nur, wenn allein das Leergut fehlt.
      expect(screen.queryByText(SATZ_LEERGUT_NULL)).toBeNull()
      expect(leergutFeld().getAttribute('aria-describedby')).toBeNull()

      fireEvent.change(leergutFeld(), { target: { value: '0' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: nicht eingetragen, Leergut: ${formatCent(0)}, bezahlt: lässt sich nicht ausrechnen`,
      )
    })

    // Wie auf der Einkaufsseite (EinkaufDetail, Betraege). Die Teilsumme ist
    // nur Anzeige: „bezahlt“ rechnet erst mit dem Pfand aller Positionen.
    it('unterscheidet beim Pfand keine, einige und alle Positionen', async () => {
      await baue()
      zeile('b4', '2')
      fireEvent.change(leergutFeld(), { target: { value: '0' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: nicht eingetragen, Leergut: ${formatCent(0)}, bezahlt: lässt sich nicht ausrechnen`,
      )

      fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))
      fireEvent.change(screen.getAllByLabelText(/getränk/i)[1]!, { target: { value: 'b1' } })
      fireEvent.change(screen.getAllByLabelText(/^Anzahl /)[1]!, { target: { value: '3' } })
      fireEvent.change(screen.getAllByLabelText(/^Preis je /)[1]!, { target: { value: '15,99' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: ${formatCent(930)}, an einigen Positionen nicht eingetragen, Leergut: ${formatCent(0)}, ` +
          'bezahlt: lässt sich nicht ausrechnen',
      )

      // Ware 5 x 15,99 = 79,95, Pfand 1,00 von Hand plus 9,30 gerechnet.
      fireEvent.change(pfandFeld(), { target: { value: '1,00' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: ${formatCent(1030)}, Leergut: ${formatCent(0)}, bezahlt: ${formatCent(9025)}`,
      )
    })

    it('rechnet „bezahlt“ erst mit eingetragenem Leergut und sagt, wie es dazu kommt', async () => {
      await baue()
      zeile('b1', '3')
      // Ware 3 x 15,99 = 47,97, Pfand 9,30
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: ${formatCent(930)}, Leergut: nicht eingetragen, bezahlt: lässt sich nicht ausrechnen`,
      )
      // Der Hinweis haengt als Erklaerung am Feld, auf das er sich bezieht,
      // und steht nur einmal da; die Eingabetaste schliesst dort weiter nur
      // die Tastatur.
      expect(beschreibung(leergutFeld())).toBe(SATZ_LEERGUT_NULL)
      expect(screen.getAllByText(SATZ_LEERGUT_NULL)).toHaveLength(1)
      expect(leergutFeld().getAttribute('enterkeyhint')).toBe('done')

      fireEvent.change(leergutFeld(), { target: { value: '0' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: ${formatCent(930)}, Leergut: ${formatCent(0)}, bezahlt: ${formatCent(5727)}`,
      )
      expect(screen.queryByText(SATZ_LEERGUT_NULL)).toBeNull()
      expect(leergutFeld().getAttribute('aria-describedby')).toBeNull()

      // Mehr Leergut zurueck als gekauft: „bezahlt“ darf negativ sein.
      fireEvent.change(leergutFeld(), { target: { value: '60,00' } })
      expect(screen.getByText(/^Pfand:/).textContent).toBe(
        `Pfand: ${formatCent(930)}, Leergut: ${formatCent(6000)}, bezahlt: ${formatCent(-273)}`,
      )
    })

    it('zählt eine Zeile ohne Pfand nur, wenn sie fertig ist', async () => {
      await baue()
      zeile('b1', '3')
      fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))
      fireEvent.change(screen.getAllByLabelText(/getränk/i)[1]!, { target: { value: 'b4' } })
      // Die zweite Zeile ist unfertig (keine Anzahl) und zaehlt nicht mit.
      expect(screen.getByText(/^Pfand:/).textContent).toMatch(new RegExp(`^Pfand: ${formatCent(930)},`))
    })
  })

  describe('Bezahlt aus', () => {
    it('steht ohne Vorwahl da und meldet sich beim Speichern am ersten Punkt', async () => {
      await baue()
      const gruppe = screen.getByRole('group', { name: 'Bezahlt aus' })
      const punkte = within(gruppe).getAllByRole('radio')
      expect(punkte.map((r) => (r as HTMLInputElement).checked)).toEqual([false, false])
      expect(punkte.map((r) => r.getAttribute('name'))).toEqual(['bezahlt-aus', 'bezahlt-aus'])
      expect(punkte.map((r) => r.closest('label')?.textContent)).toEqual(['Kasse', 'Tresor'])

      zeile('b1', '3')
      expect(screen.queryByText(SATZ_BEZAHLT_AUS)).toBeNull()
      expect(screen.getByText('Noch 1 Angabe offen')).toBeDefined()
      fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
      expect(bucheWareneingang).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(punkte[0])
      expect(beschreibung(punkte[0]!)).toBe(SATZ_BEZAHLT_AUS)

      fireEvent.click(punkte[1]!)
      expect(screen.queryByText(SATZ_BEZAHLT_AUS)).toBeNull()
    })

    it('nennt bei „Kasse“ die Buchung unter „Geld ein- oder austragen“, bei „Tresor“ nicht', async () => {
      await baue()
      const gruppe = screen.getByRole('group', { name: 'Bezahlt aus' })
      waehleBezahltAus('Kasse')
      expect(screen.getByText(SATZ_KASSE)).toBeDefined()
      expect(beschreibung(gruppe)).toBe(SATZ_KASSE)
      waehleBezahltAus('Tresor')
      expect(screen.queryByText(SATZ_KASSE)).toBeNull()
      expect(gruppe.getAttribute('aria-describedby')).toBeNull()
      expect(screen.queryByText(SATZ_BEZAHLT_AUS)).toBeNull()
    })

    it('sagt bei „Kasse“ „als Geld eingelegt“, solange „Bezahlt“ unter 0 liegt (Spez 3.81)', async () => {
      await baue()
      const gruppe = screen.getByRole('group', { name: 'Bezahlt aus' })
      // 16,00 Ware + 3,10 Pfand - 24,80 Leergut = -5,70: Das Geschaeft gibt Geld heraus.
      zeile('b1', '1', '16,00')
      fireEvent.change(pfandFeld(), { target: { value: '3,10' } })
      fireEvent.change(leergutFeld(), { target: { value: '24,80' } })
      waehleBezahltAus('Kasse')
      expect(screen.getByText(SATZ_KASSE_HERAUS)).toBeDefined()
      expect(screen.queryByText(SATZ_KASSE)).toBeNull()
      expect(beschreibung(gruppe)).toBe(SATZ_KASSE_HERAUS)
      // Genau 0 ist kein Herausgeben.
      fireEvent.change(leergutFeld(), { target: { value: '19,10' } })
      expect(screen.getByText(SATZ_KASSE)).toBeDefined()
      expect(screen.queryByText(SATZ_KASSE_HERAUS)).toBeNull()
      // Laesst sich „Bezahlt“ nicht ausrechnen, bleibt der Satz zur Entnahme.
      fireEvent.change(leergutFeld(), { target: { value: '' } })
      expect(beschreibung(gruppe)).toBe(SATZ_KASSE)
      // Beim Tresor steht keiner von beiden.
      fireEvent.change(leergutFeld(), { target: { value: '24,80' } })
      waehleBezahltAus('Tresor')
      expect(screen.queryByText(SATZ_KASSE_HERAUS)).toBeNull()
      expect(screen.queryByText(SATZ_KASSE)).toBeNull()
    })

    it('sagt ohne fertige Position bei „Kasse“ den Satz zur Entnahme, auch bei Leergut (Spez 3.81)', async () => {
      await baue()
      const gruppe = screen.getByRole('group', { name: 'Bezahlt aus' })
      // Keine Zeile fertig: „Bezahlt“ steht nicht da, also kein Herausgeben.
      fireEvent.change(leergutFeld(), { target: { value: '3,00' } })
      waehleBezahltAus('Kasse')
      expect(screen.queryByText(/bezahlt:/)).toBeNull()
      expect(screen.queryByText(SATZ_KASSE_HERAUS)).toBeNull()
      expect(beschreibung(gruppe)).toBe(SATZ_KASSE)
      // Erst mit einer fertigen Zeile unter dem Leergut wird es ein Herausgeben.
      zeile('b1', '1', '1,00')
      fireEvent.change(pfandFeld(), { target: { value: '0' } })
      expect(screen.getByText(SATZ_KASSE_HERAUS)).toBeDefined()
    })

    it('schickt die Wahl mit und setzt sie nach dem Speichern zurück, das Geschäft bleibt', async () => {
      await baue()
      zeile('b1', '3')
      waehleBezahltAus('Tresor')
      const auftrag = await speichereUndLies()
      expect(auftrag.bezahltAus).toBe('tresor')
      await screen.findByText(/Einkauf gespeichert:/)
      expect(radio('Kasse').checked).toBe(false)
      expect(radio('Tresor').checked).toBe(false)
      expect((screen.getByLabelText(/geschäft/i) as HTMLSelectElement).value).toBe('l1')
    })

    it('behält die Wahl nach einem Fehler beim Speichern', async () => {
      vi.mocked(bucheWareneingang).mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
      await baue()
      zeile('b1', '3')
      waehleBezahltAus('Tresor')
      fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
      await screen.findByRole('heading', { name: 'Der Einkauf wurde nicht gespeichert' })
      expect(radio('Tresor').checked).toBe(true)
    })

    it('sperrt die Wahl, solange gespeichert wird', async () => {
      vi.mocked(bucheWareneingang).mockReturnValue(new Promise(() => undefined))
      await baue()
      zeile('b1', '3')
      waehleBezahltAus('Kasse')
      fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
      expect(radio('Kasse').disabled).toBe(true)
      expect(radio('Tresor').disabled).toBe(true)
    })

    // Wie Geschaeft und Datum ist die Wahl allein kein Einkauf, der beim
    // Verlassen verloren ginge.
    it('zählt nicht als erfasster Einkauf für die Navigationssperre', async () => {
      const { sperre } = await baueMitSperre()
      waehleBezahltAus('Kasse')
      expect(sperre.setzeSperrsatz).not.toHaveBeenCalled()
    })

    it('übersteht Scannen mit Übernehmen und Verwerfen', async () => {
      await baue()
      waehleBezahltAus('Tresor')
      uebernimmBier(930)
      expect(radio('Tresor').checked).toBe(true)

      fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [new File(['f'], 'z.jpg', { type: 'image/jpeg' })] } })
      fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
      expect(radio('Tresor').checked).toBe(true)

      const auftrag = await speichereUndLies()
      expect(auftrag.bezahltAus).toBe('tresor')
      expect(auftrag.positionen[0]?.pfandCent).toBe(930)
    })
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

  it('zeigt bei „Packung“ das Feld „Flaschen je Packung“ und verlangt beim Speichern die Zahl', async () => {
    await baue()
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    const satz = 'Bitte die Flaschen je Packung als ganze Zahl eintragen.'
    const feld = screen.getByLabelText('Flaschen je Packung')
    expect(screen.queryByText(satz)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(beschreibung(feld)).toBe(satz)

    fireEvent.change(feld, { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Packung'), { target: { value: '4,99' } })
    expect(screen.getByText('6 Flaschen je Packung. In den Bestand kommen 12 Stück.')).toBeDefined()
    expect(screen.queryByText(satz)).toBeNull()
  })

  it.each([
    ['Kästen oder Kartons', null, null],
    ['Flaschen', null, 1],
    ['Packung', '6', 6],
  ] as const)('schickt die Packungsgröße je Einheit: %s', async (name, packung, erwartet) => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio(name))
    if (packung !== null) fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: packung } })
    fireEvent.change(screen.getByLabelText(/^Anzahl /), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText(/^Preis je /), { target: { value: '1,00' } })
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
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
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(screen.queryByRole('radio', { name: 'Kästen oder Kartons' })).toBeNull()
    expect(radio('Flaschen').checked).toBe(true)
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '1,00' } })
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a2', anzahlGebinde: 1, preisJeGebindeCent: 100, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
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
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    fireEvent.change(screen.getByLabelText('Flaschen je Packung'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(screen.getByLabelText('Preis je Packung'), { target: { value: '4,99' } })
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText(/Einkauf gespeichert:/)
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect(screen.queryByLabelText('Flaschen je Packung')).toBeNull()
    // Das Feld ist unter „Kästen oder Kartons“ ohnehin verborgen; erst der Wechsel
    // auf „Packung“ zeigt, ob die alte Groesse zurueckgekehrt ist.
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    fireEvent.click(radio('Packung'))
    expect((screen.getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('')
  })

  // Endabnahme I-1: Bei Kastengroesse 1 zeigt die Maske „Flaschen“, gespeichert
  // ist die Vorgabe. Ohne die Wache kippte die Zeile beim Wechsel auf ein
  // Getraenk mit 24 still auf „Kästen oder Kartons“: 144 statt 6 Flaschen.
  it('behält „Flaschen“ beim Wechsel des Getränks, wenn schon Zahlen stehen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)
    expect(radio('Kästen oder Kartons').checked).toBe(false)
    expect((screen.getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('6')
    expect(screen.getByText('Einzeln gekauft. In den Bestand kommen 6 Stück.')).toBeDefined()

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Derselbe Kipp auf dem Umweg ueber die leere Wahl: Ohne Getraenk zeigt die
  // Maske die gespeicherte Einheit, die leere Wahl zaehlt deshalb wie eine
  // Kastengroesse ueber 1.
  it('behält „Flaschen“ auch auf dem Umweg über „bitte wählen“', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: '' } })
    expect(radio('Flaschen').checked).toBe(true)
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Die Gegenrichtung: Eine frische Zeile, in der nur das falsche Getraenk
  // angetippt und korrigiert wurde, faellt auf die Vorgabe zurueck. Sonst
  // gingen 3 Kaesten zu 15,99 als 3 Flaschen hinaus.
  it('fällt ohne Zahlen beim Wechsel des Getränks auf „Kästen oder Kartons“ zurück', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)
    expect(radio('Flaschen').checked).toBe(false)

    fireEvent.change(screen.getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Preis je Kasten oder Karton'), { target: { value: '15,99' } })
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null, pfandCent: null, artikelnummern: [] },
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
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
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

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Eine ausdrueckliche Wahl ordnet die Zahlen neu ein: Wer nach 6 Flaschen
  // „Kästen oder Kartons“ anklickt, hat damit gesagt, was die Zahlen sind. Ein
  // Abstecher auf ein Getraenk mit Kastengroesse 1 darf das nicht kippen.
  it('hält ein ausdrücklich gewähltes „Kästen oder Kartons“ gegen Zahlen, die unter „Flaschen“ standen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(screen.getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.click(radio('Kästen oder Kartons'))
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a2' } })
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Kästen oder Kartons').checked).toBe(true)

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: null, pfandCent: null, artikelnummern: [] },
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
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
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
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1599, gebindeGroesse: null, pfandCent: null, artikelnummern: [] },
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
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 6, preisJeGebindeCent: 89, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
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
// Spez 3.78: Goldkrone kommt als 0,7-l-Flasche und geht als Doppelter
// (4 cl) ueber den Tresen, 16 Glaeser je Flasche. Sie hat keinen Kasten, die
// Zeile bietet keine Einheit zur Wahl; ein Stueck im Bestand ist ein Glas, und
// die Datenbank rechnet die Flaschen in Glaeser um (wareneingang_buchen). Die
// Seite schickt Flaschen, gebinde_groesse 1. Eine Packung, die schon an der
// Zeile steht, bleibt eine und geht mit ihrer Groesse hinaus.
describe('EinkaufNeu: aus der Flasche eingeschenkt (Spez 3.78)', () => {
  beforeEach(() => {
    vi.mocked(ladeArtikel).mockResolvedValue([
      { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
        gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: null, pfandKastenCent: null },
      { id: 'a2', bezeichnung: 'Wasser', groesse: null, kategorieId: 'k1', kategorieName: 'Wasser',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: null, pfandKastenCent: null },
      { id: 'a3', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieId: 'k2', kategorieName: 'Schnaps',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 16,
        pfandFlascheCent: null, pfandKastenCent: null },
      { id: 'a4', bezeichnung: 'Korn', groesse: '0,7 l', kategorieId: 'k2', kategorieName: 'Schnaps',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 20,
        pfandFlascheCent: null, pfandKastenCent: null },
    ])
  })

  const position = (nr: number) => within(screen.getByRole('group', { name: `Position ${String(nr)}` }))
  const zeile = (nr: number) => within(screen.getAllByRole('listitem')[nr - 1]!)
  const waehleGetraenk = (nr: number, id: string) => {
    fireEvent.change(position(nr).getByLabelText('Getränk'), { target: { value: id } })
  }
  const radio = (nr: number, name: string) => position(nr).getByRole('radio', { name }) as HTMLInputElement

  async function speichereUndLies() {
    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    return vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen
  }

  it('bietet keine Einheit an, nennt Flaschen, zählt die Gläser und schickt Flaschen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleGetraenk(1, 'a3')
    expect(position(1).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(position(1).queryAllByRole('radio')).toHaveLength(0)
    expect(position(1).queryByLabelText('Flaschen je Packung')).toBeNull()
    expect(zeile(1).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche.')).toBeDefined()

    fireEvent.change(position(1).getByLabelText('Anzahl Flaschen'), { target: { value: '2' } })
    fireEvent.change(position(1).getByLabelText('Preis je Flasche'), { target: { value: '9,99' } })
    expect(
      zeile(1).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'),
    ).toBeDefined()
    expect(screen.getByText(/Summe der erfassten Positionen/).textContent).toMatch(/19,98\s€/)

    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a3', anzahlGebinde: 2, preisJeGebindeCent: 999, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  it('zeigt die Einheit einer zweiten Zeile mit ganzen Flaschen weiter zur Wahl', async () => {
    await baue()
    waehleGetraenk(1, 'a3')
    fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))
    waehleGetraenk(2, 'a1')
    expect(position(1).queryByRole('group', { name: 'Einheit' })).toBeNull()
    const einheit = within(position(2).getByRole('group', { name: 'Einheit' }))
    expect(einheit.getAllByRole('radio')).toHaveLength(3)
    expect(radio(2, 'Kästen oder Kartons').checked).toBe(true)
  })

  // Spez 3.16: Eine Zeile, in der nur das falsche Getraenk angetippt wurde,
  // faellt auf die Vorgabe zurueck.
  it('fällt ohne Zahlen beim Wechsel auf ein ganzes Getränk auf „Kästen oder Kartons“ zurück', async () => {
    await baue()
    waehleGetraenk(1, 'a3')
    waehleGetraenk(1, 'a1')
    expect(radio(1, 'Kästen oder Kartons').checked).toBe(true)
    expect(zeile(1).getByText('24 Flaschen je Kasten oder Karton.')).toBeDefined()
  })

  // Spez 3.16 (Endabnahme I-1): Was unter „Flaschen“ getippt wurde, bleibt
  // Flaschen, sonst kaemen aus 2 Flaschen Goldkrone 2 Kaesten Pils.
  it('behält „Flaschen“ beim Wechsel auf ein ganzes Getränk, wenn schon Zahlen stehen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleGetraenk(1, 'a3')
    fireEvent.change(position(1).getByLabelText('Anzahl Flaschen'), { target: { value: '2' } })
    fireEvent.change(position(1).getByLabelText('Preis je Flasche'), { target: { value: '0,89' } })

    waehleGetraenk(1, 'a1')
    expect(radio(1, 'Flaschen').checked).toBe(true)
    expect(zeile(1).getByText('Einzeln gekauft. In den Bestand kommen 2 Stück.')).toBeDefined()
    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 89, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  /** Eine Zeile mit Pils als Packung mit 6 Flaschen, 2 Packungen zu 9,99, von Hand. */
  function pilsAlsPackung() {
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleGetraenk(1, 'a1')
    fireEvent.click(radio(1, 'Packung'))
    fireEvent.change(position(1).getByLabelText('Flaschen je Packung'), { target: { value: '6' } })
    fireEvent.change(position(1).getByLabelText('Anzahl Packungen'), { target: { value: '2' } })
    fireEvent.change(position(1).getByLabelText('Preis je Packung'), { target: { value: '9,99' } })
  }

  /** Die Zeile zeigt eine Packung ohne Wahl der Einheit, mit der Groesse im Feld. */
  function pruefePackungOhneWahl(groesse: string) {
    expect(position(1).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(position(1).queryAllByRole('radio')).toHaveLength(0)
    expect((position(1).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe(groesse)
    expect((position(1).getByLabelText('Anzahl Packungen') as HTMLInputElement).value).toBe('2')
    expect(position(1).getByLabelText('Preis je Packung')).toBeDefined()
    expect(position(1).queryByLabelText('Anzahl Flaschen')).toBeNull()
  }

  // Eine Packung bleibt beim Wechsel auf ein eingeschenktes Getraenk eine
  // Packung: Anzahl und Preis gelten fuer sie. Als „Flaschen“ gedeutet,
  // kaemen 2 statt 12 Flaschen (32 statt 192 Glaeser) in den Bestand, zu 9,99
  // je Flasche statt je Packung.
  it('behält „Packung“ beim Wechsel von einem ganzen auf ein eingeschenktes Getränk', async () => {
    await baue()
    pilsAlsPackung()

    waehleGetraenk(1, 'a3')
    pruefePackungOhneWahl('6')
    expect(
      zeile(1).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 192 Stück.'),
    ).toBeDefined()
    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a3', anzahlGebinde: 2, preisJeGebindeCent: 999, gebindeGroesse: 6, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Auch der Umweg ueber die leere Wahl deutet nichts um: Ohne Getraenk ist
  // die Zeile keine eingeschenkte, der naechste Wechsel kaeme sonst von einem
  // „ganzen“ Getraenk.
  it('behält „Packung“ auf dem Umweg über „bitte wählen“ von Goldkrone zu Korn', async () => {
    await baue()
    pilsAlsPackung()
    waehleGetraenk(1, 'a3')

    waehleGetraenk(1, '')
    expect(radio(1, 'Packung').checked).toBe(true)
    expect((position(1).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('6')

    waehleGetraenk(1, 'a4')
    pruefePackungOhneWahl('6')
    expect(
      zeile(1).getByText('Aus der Flasche eingeschenkt, 20 Gläser je Flasche. In den Bestand kommen 240 Stück.'),
    ).toBeDefined()
    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a4', anzahlGebinde: 2, preisJeGebindeCent: 999, gebindeGroesse: 6, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Ohne Wahl der Einheit bleibt die Groesse der Weg, die Packung zu
  // berichtigen: 1 Flasche je Packung ist dasselbe wie eine Flasche.
  it('lässt die Flaschen je Packung bei einem eingeschenkten Getränk ändern', async () => {
    await baue()
    pilsAlsPackung()
    waehleGetraenk(1, 'a3')

    fireEvent.change(position(1).getByLabelText('Flaschen je Packung'), { target: { value: '1' } })
    pruefePackungOhneWahl('1')
    expect(
      zeile(1).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'),
    ).toBeDefined()
    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a3', anzahlGebinde: 2, preisJeGebindeCent: 999, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Anders als die Packung: Ein Kasten erscheint beim Wechsel auf ein
  // eingeschenktes Getraenk wie bei jeder Kastengroesse 1 als „Flaschen“ mit
  // denselben Zahlen (F-20, Ergaenzung 3.15; Grenzen von 3.78). Der Kasten
  // ist hier die Vorgabe jeder Zeile; die Beschriftungen wechseln sichtbar,
  // und die Vorschau nennt die Glaeser. Dieser Test haelt das Verhalten fest,
  // damit eine Aenderung an ihm eine Entscheidung ist und kein Zufall.
  it('zeigt einen Kasten nach dem Wechsel auf ein eingeschenktes Getränk als Flaschen mit denselben Zahlen', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleGetraenk(1, 'a1')
    expect(radio(1, 'Kästen oder Kartons').checked).toBe(true)
    fireEvent.change(position(1).getByLabelText('Anzahl Kästen oder Kartons'), { target: { value: '2' } })
    fireEvent.change(position(1).getByLabelText('Preis je Kasten oder Karton'), { target: { value: '15,99' } })

    waehleGetraenk(1, 'a3')
    expect(position(1).queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect((position(1).getByLabelText('Anzahl Flaschen') as HTMLInputElement).value).toBe('2')
    expect((position(1).getByLabelText('Preis je Flasche') as HTMLInputElement).value).toBe('15,99')
    expect(
      zeile(1).getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.'),
    ).toBeDefined()
    expect(await speichereUndLies()).toEqual([
      { artikelId: 'a3', anzahlGebinde: 2, preisJeGebindeCent: 1599, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
  })

  // Zurueck auf ein ganzes Getraenk gilt die Packung weiter, jetzt wieder mit
  // der Wahl der Einheit (Regel fuer ganze Flaschen wie vor 3.78).
  it('zeigt die stehende Packung nach dem Wechsel zurück auf ein ganzes Getränk wieder zur Wahl', async () => {
    await baue()
    pilsAlsPackung()
    waehleGetraenk(1, 'a3')
    waehleGetraenk(1, 'a1')
    expect(radio(1, 'Packung').checked).toBe(true)
    expect((position(1).getByLabelText('Flaschen je Packung') as HTMLInputElement).value).toBe('6')
    expect(zeile(1).getByText('6 Flaschen je Packung. In den Bestand kommen 12 Stück.')).toBeDefined()
  })
})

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

// Etappe 2, Kassenzettel fotografieren (Task 18; Knoepfe seit 3.73 „Scannen“ und „Foto“): die Anbindung der Erfassung.
// Die Erfassung selbst ist oben eine Attrappe; geprueft wird, was die Seite
// hineingibt und was sie mit dem Ergebnis macht.
describe('EinkaufNeu: Kassenzettel scannen', () => {
  // Die Erkennung „Kamera ging nicht auf“ zaehlt nur ein `cancel` binnen 2 s
  // nach dem Tipp (Dateiknopf.tsx, performance.now). Unter Last in der vollen
  // Suite lag ein Render dazwischen einmal laenger (03.12.2026, einmal rot in
  // drei Laeufen). Die Uhr steht deshalb fest; die Zeitgrenze selbst pruefen
  // die Faelle in src/components/Dateiknopf.dom.test.tsx. Der Fall wurde am
  // 09.12.2026 trotzdem noch einmal rot: Die eigentliche Ursache waren die
  // Lauscher im passiven Effekt (ein Tipp direkt nach dem Aufbau kam nicht an);
  // seitdem haengt Dateiknopf sie als Layout-Effekt an.
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockReturnValue(1000)
  })
  afterEach(() => {
    vi.mocked(performance.now).mockRestore()
  })

  const FOTO = new File(['foto'], 'zettel.jpg', { type: 'image/jpeg' })
  const SATZ_FOTO =
    'Den Kassenzettel flach hinlegen und gerade, hell und formatfüllend fotografieren. Das Foto bleibt auf diesem Gerät.'
  // Spez 3.41, Schnittstellenblatt 4: ersetzt den zweiten Satz, wenn das Lesen per KI offen ist.
  const SATZ_FOTO_KI =
    'Den Kassenzettel flach hinlegen und gerade, hell und formatfüllend fotografieren. Das Foto wird zum Lesen an einen KI-Dienst geschickt.'
  const SATZ_ZETTEL = 'Ein Kassenzettel wird gerade gelesen oder geprüft. Beim Verlassen geht das Gelesene verloren.'
  // SK129-D wortgleich aus der Datenbank (global-constraints.md)
  const SATZ_SK129D =
    'Zwei Zeilen mit gleichem Text sollen verschieden gemerkt werden. Bitte beide gleich zuordnen oder bei einer das Häkchen „Merken“ entfernen.'

  const MATE = {
    id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', kategorieName: 'Bier',
    gebindeGroesse: 20, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
    pfandFlascheCent: null, pfandKastenCent: null,
  }
  const NEU = { id: 'l2', name: 'Neu', kontakt: null, aktiv: true }

  beforeEach(() => {
    // Nach vi.resetAllMocks() liefern Automocks undefined (Task-18-Ruling 3).
    vi.mocked(merkeZuordnungen).mockResolvedValue({ gemerkt: 1, vergessen: 0 })
    vi.mocked(speichereArtikel).mockResolvedValue({ preisAngehaengt: false })
    vi.mocked(ladeEinArtikel).mockResolvedValue(MATE)
    vi.mocked(speichereLieferant).mockResolvedValue(NEU)
  })

  function waehleFoto(datei: File = FOTO) {
    fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [datei] } })
  }

  function erfassung(): ErfassungProps {
    if (attrappe.props === null) throw new Error('Die Erfassung ist nicht eingehängt.')
    return attrappe.props
  }

  /** Eine vollstaendige Uebernahme (Task-18-Ruling 5). */
  function uebernahme(
    positionen: ErfassungsPosition[],
    texte: Record<string, Zeilentext>,
    naechsteZeile: number,
    uebernommenCent: number,
  ): Uebernahme {
    return {
      positionen, texte, naechsteZeile, zusammenfassungen: [], sperren: [], zeilenVomZettel: positionen.length, uebernommenCent,
      uebernommenPfandCent: 0,
    }
  }

  const ERGEBNIS_PILS: ZettelErgebnis = {
    uebernahme: uebernahme(
      [{ zeilenId: 'z2', artikelId: 'a1', anzahlGebinde: 1, preisJeGebindeCent: 2133, einheit: { art: 'packung', groesse: 30 }, pfandCent: null }],
      { z2: zeilentextFuer({ art: 'packung', groesse: 30 }, 24, 1, 2133) },
      3,
      2133,
    ),
    lieferantId: 'l1',
    lieferdatum: '2026-11-20',
    merken: { merken: [{ zetteltext: 'Pils', artikelId: 'a1', gebindeGroesse: null }], vergessen: [] },
    leergutCent: 0,
  }

  function feldwert(name: string | RegExp): string {
    return (screen.getByLabelText(name) as HTMLInputElement).value
  }

  function radio(name: string) {
    return screen.getByRole('radio', { name }) as HTMLInputElement
  }

  it('F1: bietet den Knopf mit dem Satz darunter erst, wenn das Formular steht, im Ladefehler nie', async () => {
    let ladeFertig: (liste: Awaited<ReturnType<typeof ladeArtikel>>) => void = () => undefined
    vi.mocked(ladeArtikel).mockReturnValue(new Promise((loese) => { ladeFertig = loese }))
    const erster = render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    expect(screen.getByText('Geschäfte und Getränke werden geladen …')).toBeDefined()
    expect(screen.queryByLabelText('Scannen')).toBeNull()
    expect(screen.queryByLabelText('Foto')).toBeNull()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()

    await act(async () => {
      ladeFertig([MATE])
      await Promise.resolve()
    })
    await screen.findByLabelText(/geschäft/i)
    const feld = screen.getByLabelText('Scannen') as HTMLInputElement
    expect(feld.type).toBe('file')
    expect(feld.accept).toBe('image/*')
    // Spez 3.71, Issue #156: die Kamera mit capture, die Galerie ohne.
    // Vertauscht faende Chrome auf Android wieder keine Kamera.
    expect(feld.getAttribute('capture')).toBe('environment')
    const galerie = screen.getByLabelText('Foto') as HTMLInputElement
    expect(galerie.type).toBe('file')
    expect(galerie.accept).toBe('image/*')
    expect(galerie.getAttribute('capture')).toBeNull()
    // Spez 3.73 und 3.106: gleich breit im selben Raster, untereinander nur,
    // wenn grosse Schrift es verlangt. jsdom misst nicht; die Breite ist am
    // Emulator mit 360 px gemessen.
    const raster = feld.closest('div')
    expect(raster?.className.split(' ')).toEqual(expect.arrayContaining(['grid', 'grid-cols-paar', 'md:grid-cols-2']))
    expect(raster?.contains(galerie)).toBe(true)
    expect(screen.getByText(SATZ_FOTO)).toBeDefined()
    erster.unmount()

    vi.mocked(ladeArtikel).mockRejectedValue(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Geschäfte und Getränke konnten nicht geladen werden')
    expect(screen.queryByLabelText('Scannen')).toBeNull()
    expect(screen.queryByLabelText('Foto')).toBeNull()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
    // Die Ueberschrift steht in jeder Phase.
    expect(screen.getByRole('heading', { name: 'Einkauf erfassen' })).toBeDefined()
  })

  it('F1k: ist das Lesen per KI aus, steht der alte Satz und die Erfassung bekommt keinen Weg per KI', async () => {
    await baue()
    expect(kiVerfuegbar).toHaveBeenCalledWith(CLIENT)
    expect(screen.getByText(SATZ_FOTO)).toBeDefined()
    expect(screen.queryByText(SATZ_FOTO_KI)).toBeNull()
    waehleFoto()
    expect(erfassung().ki).toBeUndefined()
  })

  it('F1k: ist es an, sagt der Satz, wohin das Foto geht, und die Erfassung liest über liesMitKi', async () => {
    vi.mocked(kiVerfuegbar).mockResolvedValue(true)
    vi.mocked(liesMitKi).mockResolvedValue({ fehler: 'dienst' })
    await baue()
    expect(screen.getByText(SATZ_FOTO_KI)).toBeDefined()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
    waehleFoto()
    const ki = erfassung().ki
    if (ki === undefined) throw new Error('Die Erfassung hat keinen Weg per KI.')
    const bild = new Blob(['jpeg'], { type: 'image/jpeg' })
    const signal = new AbortController().signal
    expect(await ki.liesMitKi(bild, signal)).toEqual({ fehler: 'dienst' })
    expect(liesMitKi).toHaveBeenCalledWith(CLIENT, bild, signal)
    expect(kiVerfuegbar).toHaveBeenCalledTimes(1)
  })

  it('F1k: der Satz steht erst mit dem Formular da, auch wenn die KI-Abfrage zuletzt antwortet', async () => {
    let kiFertig: (an: boolean) => void = () => undefined
    vi.mocked(kiVerfuegbar).mockReturnValue(new Promise((loese) => { kiFertig = loese }))
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    // Ohne Antwort auf die KI-Frage steht das Formular noch nicht, also auch kein Satz.
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
    expect(screen.queryByText(SATZ_FOTO_KI)).toBeNull()
    await act(async () => {
      kiFertig(true)
      await Promise.resolve()
    })
    await screen.findByLabelText(/geschäft/i)
    expect(screen.getByText(SATZ_FOTO_KI)).toBeDefined()
  })

  it('F2: ersetzt mit dem Foto das Formular durch die Erfassung und gibt ihr den Formularstand', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleFoto()
    expect(screen.getByText('Attrappe der Erfassung')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Einkauf speichern' })).toBeNull()
    const props = erfassung()
    expect(props.datei).toBe(FOTO)
    expect(props.formular.lieferantId).toBe('l1')
    expect(props.formular.positionen).toEqual([
      { zeilenId: 'z1', artikelId: null, anzahlGebinde: null, preisJeGebindeCent: null, einheit: { art: 'kasten' }, pfandCent: null },
    ])
    expect(props.formular.naechsteZeile).toBe(2)
  })

  it('F2b: fragt die Einkäufe eines Tages über ladeLieferungen mit Lieferant und Tag als Zeitraum ab', async () => {
    await baue()
    waehleFoto()
    vi.mocked(ladeLieferungen).mockResolvedValue([])
    await erfassung().ladeEinkaeufe('l1', '2026-11-27')
    expect(ladeLieferungen).toHaveBeenCalledWith(CLIENT, { lieferantId: 'l1', vonDatum: '2026-11-27', bisDatum: '2026-11-27' })
  })

  it('F3: sperrt die Navigation mit dem Satz zum Kassenzettel und gibt sie beim Verwerfen frei', async () => {
    const { sperre } = await baueMitSperre()
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    waehleFoto()
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(SATZ_ZETTEL, RAHMEN)

    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    // Lieferant allein ist kein Lieferschein: danach haelt nichts mehr fest.
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(null)
  })

  it('F3b: lässt den Satz zum Kassenzettel vor dem Satz zum ungespeicherten Lieferschein gelten', async () => {
    const { sperre } = await baueMitSperre()
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '3' } })
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(expect.stringContaining('noch nicht gespeichert'), RAHMEN)

    waehleFoto()
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(SATZ_ZETTEL, RAHMEN)

    // Nach dem Verwerfen steht der Lieferschein wieder da und haelt fest.
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(sperre.setzeSperrsatz).toHaveBeenLastCalledWith(expect.stringContaining('noch nicht gespeichert'), RAHMEN)
  })

  it('F4: füllt nach „Übernehmen“ das Formular und merkt die Zuordnungen, ein Erfolg bleibt still', async () => {
    // Das Versprechen festgehalten, damit der Fall auf genau diese Antwort
    // wartet und nicht auf eine Zahl von Mikroschritten.
    const gemerkt = Promise.resolve({ gemerkt: 1, vergessen: 0 })
    vi.mocked(merkeZuordnungen).mockReturnValue(gemerkt)
    await baue()
    waehleFoto()
    attrappe.ergebnis = ERGEBNIS_PILS
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    expect(screen.queryByText('Attrappe der Erfassung')).toBeNull()
    expect((screen.getAllByLabelText(/getränk/i)[0] as HTMLSelectElement).value).toBe('a1')
    expect(radio('Packung').checked).toBe(true)
    expect(feldwert('Flaschen je Packung')).toBe('30')
    expect(feldwert('Anzahl Packungen')).toBe('1')
    expect(feldwert('Preis je Packung')).toBe('21,33')
    expect(feldwert(/geschäft/i)).toBe('l1')
    expect(feldwert(/einkaufsdatum/i)).toBe('2026-11-20')
    expect(merkeZuordnungen).toHaveBeenCalledTimes(1)
    expect(merkeZuordnungen).toHaveBeenCalledWith(CLIENT, 'l1', ERGEBNIS_PILS.merken)

    await act(async () => {
      await gemerkt
    })
    expect(screen.queryByText('Gemerkt wurde nichts')).toBeNull()
    // Gebucht wird erst mit „Einkauf speichern“.
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })

  it('F5: nennt einen Merkfehler mit dem Satz der Datenbank, das Formular bleibt gefüllt', async () => {
    vi.mocked(merkeZuordnungen).mockRejectedValue(
      new AppError(SATZ_SK129D, { klasse: 'dauerhaft', code: 'SK129' }),
    )
    await baue()
    waehleFoto()
    attrappe.ergebnis = ERGEBNIS_PILS
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    const titel = await screen.findByRole('heading', { name: 'Gemerkt wurde nichts' })
    const hinweis = titel.closest('section')
    expect(hinweis?.textContent).toContain(SATZ_SK129D)
    expect(hinweis?.textContent).toContain('Der Einkauf ist davon nicht betroffen.')
    expect(feldwert('Anzahl Packungen')).toBe('1')
    expect(feldwert('Preis je Packung')).toBe('21,33')
    expect(feldwert(/geschäft/i)).toBe('l1')

    // Ein neues Foto raeumt den Hinweis ab: Er gehoert zur vorigen Uebernahme.
    waehleFoto()
    expect(screen.queryByText('Gemerkt wurde nichts')).toBeNull()
  })

  it('F6: lässt beim Verwerfen das Formular, wie es war', async () => {
    await baue()
    fireEvent.change(screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!, { target: { value: '3' } })
    waehleFoto()
    expect(erfassung().formular.texte['z1']?.anzahl).toBe('3')
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))

    expect(screen.queryByText('Attrappe der Erfassung')).toBeNull()
    expect(feldwert(/anzahl kästen oder kartons/i)).toBe('3')
    expect(merkeZuordnungen).not.toHaveBeenCalled()
  })

  // Spez 3.31: Das Leergut vom Zettel geht in ein leeres Feld, sonst zum
  // stehenden Betrag dazu; ein unlesbares Feld bleibt, und ohne Leergut auf
  // dem Zettel bleibt ein stehender Betrag, wie er ist.
  it.each([
    ['leeres Feld', '', 75, '0,75'],
    ['stehender Betrag', '1,00', 75, '1,75'],
    ['unlesbares Feld', 'x', 75, 'x'],
    ['kein Leergut auf dem Zettel', '1,00', 0, '1,00'],
  ])('übernimmt das Leergut vom Zettel: %s', async (_fall, vorher, vomZettel, nachher) => {
    vi.mocked(merkeZuordnungen).mockResolvedValue({ gemerkt: 1, vergessen: 0 })
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: vorher } })
    waehleFoto()
    attrappe.ergebnis = { ...ERGEBNIS_PILS, leergutCent: vomZettel }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    expect(feldwert('Leergut zurück (freiwillig)')).toBe(nachher)
  })

  it('F7: legt ein neues Getränk ohne Einkaufspreis an und bietet es danach an', async () => {
    await baue()
    waehleFoto()
    const eingabe: GetraenkNeuEingabe = {
      id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20, preisCent: null,
    }
    let angelegt: ZettelGetraenk | null = null
    await act(async () => {
      angelegt = await erfassung().speichereGetraenk(eingabe)
    })

    expect(speichereArtikel).toHaveBeenCalledWith(CLIENT, {
      id: 'n1', bearbeitung: false, bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20,
      einkaufspreisCent: null, mindestbestand: 0, zielbestand: 0, aktiv: true, preisCent: null,
      // Spez 3.78: Der Dialog aus dem Kassenzettel legt immer eine ganze
      // Flasche an; eingeschenkt wird unter „Getränke“ eingerichtet.
      glaeserJeFlasche: 1,
      // Spez 3.79: Der Dialog fragt kein Pfand; das neue Getraenk ist "nicht eingetragen".
      pfandFlascheCent: null,
      pfandKastenCent: null,
    })
    expect(ladeEinArtikel).toHaveBeenCalledWith(CLIENT, 'n1')
    // Erst speichern, dann nachladen.
    expect(vi.mocked(speichereArtikel).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(ladeEinArtikel).mock.invocationCallOrder[0]!,
    )
    expect(angelegt).toEqual(MATE)

    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.getByRole('option', { name: 'Mate' })).toBeDefined()
  })

  it('F8: hält „Flaschen“ einer übernommenen Zeile mit Kastengröße 1 beim Wechsel des Getränks', async () => {
    // Review Focus 3: Die Stempel der Uebernahme muessen zur sichtbaren
    // Einheit passen, sonst kippt die Etappe-1-Wache auf „Kästen oder Kartons“.
    await baue()
    waehleFoto()
    attrappe.ergebnis = {
      uebernahme: uebernahme(
        [{ zeilenId: 'z2', artikelId: 'a2', anzahlGebinde: 2, preisJeGebindeCent: 50, einheit: { art: 'kasten' }, pfandCent: null }],
        { z2: zeilentextFuer({ art: 'kasten' }, 1, 2, 50) },
        3,
        100,
      ),
      lieferantId: 'l1',
      lieferdatum: '2026-11-20',
      merken: null,
      leergutCent: 0,
    }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
    expect(radio('Flaschen').checked).toBe(true)

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    expect(radio('Flaschen').checked).toBe(true)
    expect(radio('Kästen oder Kartons').checked).toBe(false)
    expect(feldwert('Anzahl Flaschen')).toBe('2')

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a1', anzahlGebinde: 2, preisJeGebindeCent: 50, gebindeGroesse: 1, pfandCent: null, artikelnummern: [] },
    ])
    // Ohne Auftrag wird nichts gemerkt.
    expect(merkeZuordnungen).not.toHaveBeenCalled()
  })

  // Spez 3.78: Zwei Zeilen Goldkrone zu verschiedenen Preisen fasst die
  // Uebernahme centgenau zu einer Packung mit 2 Flaschen zusammen
  // (uebernahme.ts, fasseZusammen). Die Datenbank bucht sie richtig: 1 x 2
  // Flaschen x 16 Glaeser. Als „1 Flasche“ gezeigt und geschickt, kaeme eine
  // Flasche zum Preis von zweien in den Bestand. Die Zeile zeigt die Packung
  // deshalb, wie sie ist, ohne Einheit zur Wahl, und behaelt sie auch beim
  // Wechsel auf ein anderes eingeschenktes Getraenk.
  it('F8g: zeigt und schickt eine übernommene Packung eines eingeschenkten Getränks, wie sie ist', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([
      { id: 'a3', bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieId: 'k2', kategorieName: 'Schnaps',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 16,
        pfandFlascheCent: null, pfandKastenCent: null },
      { id: 'a4', bezeichnung: 'Korn', groesse: '0,7 l', kategorieId: 'k2', kategorieName: 'Schnaps',
        gebindeGroesse: 1, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 20,
        pfandFlascheCent: null, pfandKastenCent: null },
    ])
    await baue()
    waehleFoto()
    const packung = { art: 'packung', groesse: 2 } as const
    attrappe.ergebnis = {
      uebernahme: uebernahme(
        [{ zeilenId: 'z2', artikelId: 'a3', anzahlGebinde: 1, preisJeGebindeCent: 1898, einheit: packung, pfandCent: null }],
        { z2: zeilentextFuer(packung, 1, 1, 1898) },
        3,
        1898,
      ),
      lieferantId: 'l1',
      lieferdatum: '2026-11-20',
      merken: null,
      leergutCent: 0,
    }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
    const zeile = within(screen.getByRole('listitem'))
    expect(zeile.queryByRole('group', { name: 'Einheit' })).toBeNull()
    expect(feldwert('Flaschen je Packung')).toBe('2')
    expect(feldwert('Anzahl Packungen')).toBe('1')
    expect(zeile.getByText('Aus der Flasche eingeschenkt, 16 Gläser je Flasche. In den Bestand kommen 32 Stück.')).toBeDefined()

    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a4' } })
    expect(feldwert('Flaschen je Packung')).toBe('2')
    expect(zeile.getByText('Aus der Flasche eingeschenkt, 20 Gläser je Flasche. In den Bestand kommen 40 Stück.')).toBeDefined()

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await waitFor(() => {
      expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    })
    expect(vi.mocked(bucheWareneingang).mock.calls[0]![1].positionen).toEqual([
      { artikelId: 'a4', anzahlGebinde: 1, preisJeGebindeCent: 1898, gebindeGroesse: 2, pfandCent: null, artikelnummern: [] },
    ])
  })

  it('F9: legt einen neuen Lieferanten an und bietet ihn danach an', async () => {
    await baue()
    waehleFoto()
    let angelegt: ZettelLieferant | null = null
    await act(async () => {
      angelegt = await erfassung().speichereLieferant('Neu')
    })

    expect(speichereLieferant).toHaveBeenCalledWith(CLIENT, { name: 'Neu', kontakt: null, aktiv: true })
    expect(angelegt).toEqual(NEU)

    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.getByRole('option', { name: 'Neu' })).toBeDefined()
  })

  // Endabnahme F7 (A, Task 18; C-M5): Saetze einer frueheren Lieferung
  // stehen nicht ueber dem naechsten Kassenzettel.
  it('F7a: ein neues Foto räumt „Einkauf gespeichert“ und einen Speicherfehler ab', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText(/Einkauf gespeichert:/)
    waehleFoto()
    expect(screen.queryByText(/Einkauf gespeichert:/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.queryByText(/Einkauf gespeichert:/)).toBeNull()

    vi.mocked(bucheWareneingang).mockRejectedValueOnce(new AppError('Keine Verbindung zum Server.', { klasse: 'netz' }))
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByRole('heading', { name: 'Der Einkauf wurde nicht gespeichert' })
    waehleFoto()
    expect(screen.queryByRole('heading', { name: 'Der Einkauf wurde nicht gespeichert' })).toBeNull()
  })

  it('markiert nach Speichern, Foto und Verwerfen beim nächsten Speichern wieder, was fehlt', async () => {
    await baue()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText(/Einkauf gespeichert:/)
    waehleFoto()
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))

    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    expect(bucheWareneingang).toHaveBeenCalledTimes(1)
    expect(document.querySelectorAll('[aria-invalid="true"], [data-offen]').length).toBeGreaterThan(0)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('F7b: nach dem Speichern steht „Gemerkt wurde nichts“ nicht mehr da', async () => {
    vi.mocked(merkeZuordnungen).mockRejectedValue(
      new AppError(SATZ_SK129D, { klasse: 'dauerhaft', code: 'SK129' }),
    )
    await baue()
    waehleFoto()
    attrappe.ergebnis = ERGEBNIS_PILS
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
    await screen.findByRole('heading', { name: 'Gemerkt wurde nichts' })

    waehleBezahltAus()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText(/Einkauf gespeichert:/)
    expect(screen.queryByRole('heading', { name: 'Gemerkt wurde nichts' })).toBeNull()
  })

  it('sperrt den Dateiknopf, solange der Einkauf gespeichert wird', async () => {
    let antworte: (antwort: Awaited<ReturnType<typeof bucheWareneingang>>) => void = () => undefined
    vi.mocked(bucheWareneingang).mockReturnValue(new Promise((loese) => { antworte = loese }))
    await baue()
    fuelleEineZeile()
    const feld = screen.getByLabelText('Scannen') as HTMLInputElement
    const galerie = screen.getByLabelText('Foto') as HTMLInputElement
    expect(feld.disabled).toBe(false)
    expect(galerie.disabled).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    expect(screen.getByText('Der Einkauf wird gespeichert …')).toBeDefined()
    expect(feld.disabled).toBe(true)
    expect(galerie.disabled).toBe(true)

    await act(async () => {
      antworte({ wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1 })
      await Promise.resolve()
    })
    await screen.findByText(/Einkauf gespeichert:/)
    expect((screen.getByLabelText('Scannen') as HTMLInputElement).disabled).toBe(false)
  })

  it('bietet in den beiden Leerzuständen keinen Dateiknopf', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([])
    const erster = render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Kein aktives Getränk')
    expect(screen.queryByLabelText('Scannen')).toBeNull()
    expect(screen.queryByLabelText('Foto')).toBeNull()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
    erster.unmount()

    vi.mocked(ladeArtikel).mockResolvedValue([MATE])
    vi.mocked(ladeLieferanten).mockResolvedValue([])
    render(<MemoryRouter><EinkaufNeu client={CLIENT} /></MemoryRouter>)
    await screen.findByText('Kein aktives Geschäft')
    expect(screen.queryByLabelText('Scannen')).toBeNull()
    expect(screen.queryByLabelText('Foto')).toBeNull()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
  })

  // Review, Important 1: `zeilen` (Kastengroesse) und die Wache beim
  // Getraenkewechsel muessen ein in der Erfassung angelegtes Getraenk sehen,
  // bis in den Auftrag. Bei „Kästen oder Kartons“ schickt die Seite `null`
  // (die Kastengroesse des Getraenks), bei Kastengroesse 1 zeigt sie
  // „Flaschen“ und schickt 1 (gebindeGroesseFuer).
  it.each([
    [20, null, '20 Flaschen je Kasten oder Karton. In den Bestand kommen 40 Stück.'],
    [1, 1, 'Einzeln, ohne Kasten oder Karton. In den Bestand kommen 2 Stück.'],
  ] as const)(
    'bucht ein in der Erfassung angelegtes Getränk mit Kastengröße %i bis in den Auftrag',
    async (kastengroesse, erwartet, vorschau) => {
      vi.mocked(ladeEinArtikel).mockResolvedValue({ ...MATE, gebindeGroesse: kastengroesse })
      await baue()
      waehleFoto()
      await act(async () => {
        await erfassung().speichereGetraenk({
          id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: kastengroesse, preisCent: null,
        })
      })
      attrappe.ergebnis = {
        uebernahme: uebernahme(
          [{ zeilenId: 'z2', artikelId: 'n1', anzahlGebinde: 2, preisJeGebindeCent: 1599, einheit: { art: 'kasten' }, pfandCent: null }],
          { z2: zeilentextFuer({ art: 'kasten' }, kastengroesse, 2, 1599) },
          3,
          3198,
        ),
        lieferantId: 'l1',
        lieferdatum: '2026-11-20',
        merken: null,
        leergutCent: 0,
      }
      fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

      expect((screen.getAllByLabelText(/getränk/i)[0] as HTMLSelectElement).value).toBe('n1')
      expect(screen.getByText(vorschau)).toBeDefined()

      waehleBezahltAus()
      fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
      await waitFor(() => {
        expect(bucheWareneingang).toHaveBeenCalledTimes(1)
      })
      expect(bucheWareneingang).toHaveBeenCalledWith(CLIENT, expect.objectContaining({
        lieferantId: 'l1',
        lieferdatum: '2026-11-20',
        positionen: [{ artikelId: 'n1', anzahlGebinde: 2, preisJeGebindeCent: 1599, gebindeGroesse: erwartet, pfandCent: null, artikelnummern: [] }],
      }))
    },
  )

  // Review, Minor 2: Ein aelteres Merken, das erst spaet ablehnt, setzt
  // seinen Hinweis weder ueber den naechsten Kassenzettel noch ueber dessen
  // Uebernahme. Der Hinweis des juengsten Merkens kommt weiter an.
  it('setzt den Hinweis eines älteren, spät abgelehnten Merkens nicht mehr', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let lehneErstesAb: (grund: unknown) => void = () => undefined
    let lehneZweitesAb: (grund: unknown) => void = () => undefined
    vi.mocked(merkeZuordnungen)
      .mockReturnValueOnce(new Promise((_, ab) => { lehneErstesAb = ab }))
      .mockReturnValueOnce(new Promise((_, ab) => { lehneZweitesAb = ab }))
    await baue()
    waehleFoto()
    attrappe.ergebnis = ERGEBNIS_PILS
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    waehleFoto()
    await act(async () => {
      lehneErstesAb(new AppError(SATZ_SK129D, { klasse: 'dauerhaft', code: 'SK129' }))
      await Promise.resolve()
    })
    expect(screen.getByText('Attrappe der Erfassung')).toBeDefined()
    expect(screen.queryByText('Gemerkt wurde nichts')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
    expect(screen.queryByText('Gemerkt wurde nichts')).toBeNull()
    expect(merkeZuordnungen).toHaveBeenCalledTimes(2)

    await act(async () => {
      lehneZweitesAb(new AppError(SATZ_SK129D, { klasse: 'dauerhaft', code: 'SK129' }))
      await Promise.resolve()
    })
    const titel = await screen.findByRole('heading', { name: 'Gemerkt wurde nichts' })
    expect(titel.closest('section')?.textContent).toContain(SATZ_SK129D)
    // Der verworfene Satz geht nicht still verloren, sondern in die Konsole.
    expect(warnung).toHaveBeenCalledTimes(1)
    warnung.mockRestore()
  })

  it('Ruling 2: nimmt Knopf und Satz weg, solange die Erfassung steht, die Überschrift bleibt', async () => {
    await baue()
    waehleFoto()
    expect(screen.getByText('Attrappe der Erfassung')).toBeDefined()
    expect(screen.queryByLabelText('Scannen')).toBeNull()
    expect(screen.queryByLabelText('Foto')).toBeNull()
    expect(screen.queryByText(SATZ_FOTO)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Einkauf erfassen' })).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.getByLabelText('Scannen')).toBeDefined()
    expect(screen.getByText(SATZ_FOTO)).toBeDefined()
  })

  it('3.71: reicht auch das Foto aus „Foto“ an die Erfassung', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Foto'), { target: { files: [FOTO] } })
    expect(erfassung().datei).toBe(FOTO)
  })

  it('3.71: sagt, wenn die Kamera nicht aufging, und nimmt den Satz mit dem nächsten Foto weg', async () => {
    const TITEL = 'Die Kamera ging nicht auf'
    await baue()
    const kamera = screen.getByLabelText('Scannen')
    expect(screen.queryByRole('heading', { name: TITEL })).toBeNull()

    // Verweigert: cancel, ohne dass die Seite verdeckt war (Dateiknopf).
    fireEvent.click(kamera)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.getByRole('heading', { name: TITEL })).toBeDefined()
    expect(screen.getByText(/Kamera-App fotografieren und „Foto“ antippen\./)).toBeDefined()

    fireEvent.change(screen.getByLabelText('Foto'), { target: { files: [FOTO] } })
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.queryByRole('heading', { name: TITEL })).toBeNull()
  })

  it('3.71: nimmt den Hinweis mit dem nächsten Tipp weg, auch auf „Foto“', async () => {
    const TITEL = 'Die Kamera ging nicht auf'
    await baue()
    const kamera = screen.getByLabelText('Scannen')
    fireEvent.click(kamera)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.getByRole('heading', { name: TITEL })).toBeDefined()

    // Diesmal ging die Kamera auf und wurde abgebrochen: kein alter Satz.
    fireEvent.click(kamera)
    expect(screen.queryByRole('heading', { name: TITEL })).toBeNull()
    fireEvent.blur(window)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.queryByRole('heading', { name: TITEL })).toBeNull()

    fireEvent.click(kamera)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.getByRole('heading', { name: TITEL })).toBeDefined()
    fireEvent.click(screen.getByLabelText('Foto'))
    expect(screen.queryByRole('heading', { name: TITEL })).toBeNull()
  })

  it('3.71: nimmt den Hinweis nach dem Speichern weg', async () => {
    vi.mocked(bucheWareneingang).mockResolvedValue({ wareneingangId: 'w1', bereitsGebucht: false, summeCent: 2000, positionen: 1 })
    await baue()
    const kamera = screen.getByLabelText('Scannen')
    fireEvent.click(kamera)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.getByRole('heading', { name: 'Die Kamera ging nicht auf' })).toBeDefined()
    fuelleEineZeile()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText(/Einkauf gespeichert:/)
    expect(screen.queryByRole('heading', { name: 'Die Kamera ging nicht auf' })).toBeNull()
  })

  it('3.71: schweigt, wenn die Kamera offen war und abgebrochen wurde', async () => {
    await baue()
    const kamera = screen.getByLabelText('Scannen')
    fireEvent.click(kamera)
    fireEvent.blur(window)
    fireEvent(kamera, new Event('cancel'))
    expect(screen.queryByRole('heading', { name: 'Die Kamera ging nicht auf' })).toBeNull()
  })

  it('Ruling 3: wartet mit dem Formular nicht auf das Merken', async () => {
    vi.mocked(merkeZuordnungen).mockReturnValue(new Promise(() => undefined))
    await baue()
    waehleFoto()
    attrappe.ergebnis = ERGEBNIS_PILS
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    expect(merkeZuordnungen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Einkauf speichern' })).toBeDefined()
    expect(feldwert('Anzahl Packungen')).toBe('1')
  })

  it('Ruling 9: gibt der Erfassung die Listen samt dem dort Angelegten', async () => {
    await baue()
    waehleFoto()
    expect(erfassung().getraenke.map((g) => g.id)).toEqual(['a1', 'a9', 'a2'])
    expect(erfassung().lieferanten.map((l) => l.id)).toEqual(['l1', 'l9'])

    await act(async () => {
      await erfassung().speichereGetraenk({
        id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20, preisCent: null,
      })
    })
    await act(async () => {
      await erfassung().speichereLieferant('Neu')
    })
    expect(erfassung().getraenke.map((g) => g.id)).toEqual(['a1', 'a9', 'a2', 'n1'])
    expect(erfassung().lieferanten.map((l) => l.id)).toEqual(['l1', 'l9', 'l2'])

    // Ein zweites Speichern derselben Kennung (Wiederholung) doppelt nichts.
    await act(async () => {
      await erfassung().speichereGetraenk({
        id: 'n1', bezeichnung: 'Mate', groesse: null, kategorieId: 'k1', gebindeGroesse: 20, preisCent: null,
      })
    })
    expect(erfassung().getraenke.map((g) => g.id)).toEqual(['a1', 'a9', 'a2', 'n1'])
  })

  it('Ruling 11: lässt nach einer Übernahme ohne Zeilen eine leere Zeile mit Lieferant und Datum stehen', async () => {
    await baue()
    waehleFoto()
    attrappe.ergebnis = {
      uebernahme: uebernahme([], {}, 2, 0),
      lieferantId: 'l1',
      lieferdatum: '2026-11-20',
      merken: null,
      leergutCent: 0,
    }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))

    expect(screen.getAllByRole('group', { name: /^Position / })).toHaveLength(1)
    expect((screen.getAllByLabelText(/getränk/i)[0] as HTMLSelectElement).value).toBe('')
    expect(feldwert(/anzahl kästen oder kartons/i)).toBe('')
    expect(feldwert(/geschäft/i)).toBe('l1')
    expect(feldwert(/einkaufsdatum/i)).toBe('2026-11-20')
  })
})

describe('EinkaufNeu: Eingabetaste (Spezifikation 3.50)', () => {
  it('Enter springt ins nächste Feld', async () => {
    await baue()
    const anzahl = screen.getAllByLabelText(/anzahl kästen oder kartons/i)[0]!
    anzahl.focus()
    expect(fireEvent.keyDown(anzahl, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).toBe(screen.getAllByLabelText(/preis je kasten oder karton/i)[0])

    // Je Position next, das Leergut als festes Schlussfeld done.
    expect(screen.getAllByRole('textbox').map((f) => f.getAttribute('enterkeyhint'))).toEqual([
      'next', 'next', 'next', 'next', 'done',
    ])
  })

  it('Enter im letzten Feld speichert nicht', async () => {
    // Kein <form>: Auch mit vollstaendiger Zeile geht am letzten Feld nur
    // die Tastatur zu. Gespeichert wird allein ueber den Knopf.
    await baue()
    fuelleEineZeile()

    const leergut = screen.getByLabelText('Leergut zurück (freiwillig)')
    leergut.focus()
    expect(fireEvent.keyDown(leergut, { key: 'Enter' })).toBe(false)
    expect(document.activeElement).not.toBe(leergut)
    expect(bucheWareneingang).not.toHaveBeenCalled()
  })
})

// Spez 3.79: Pfand- und Leergutfeld haben eine feste Breite (w-full max-w-xs).
// Ohne w-full richtete sich die Huelle in der Flex-Spalte nach dem Satz
// darunter: Das Feld war je Zeile verschieden breit und sprang beim Tippen,
// sobald der Satz zur Herkunft wechselte (gemessen am 08.12.2026 bei 360 px:
// 232 gegen 320 px). jsdom misst keine Breiten; festgehalten wird die Klasse.
describe('EinkaufNeu: feste Breite der Geldfelder mit Satz (Spezifikation 3.79)', () => {
  it('Pfand- und Leergutfeld stehen in einer Huelle mit w-full und max-w-xs', async () => {
    await baue()
    fuelleEineZeile()
    for (const feld of [
      screen.getAllByLabelText(/^Pfand für diese Zeile/)[0]!,
      screen.getByLabelText('Leergut zurück (freiwillig)'),
    ]) {
      const huelle = feld.closest('div.max-w-xs')
      expect(huelle).not.toBeNull()
      expect(huelle!.classList.contains('w-full')).toBe(true)
    }
  })
})

// Spez 3.97: Rot erst bei einem Fehler, und nach jeder Handlung steht der Fokus
// dort, wo es weitergeht.
describe('EinkaufNeu: Rot erst bei einem Fehler (Spez 3.97)', () => {
  const speichern = () => fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
  const roteFelder = () => document.querySelectorAll('[aria-invalid="true"], [data-offen]').length

  it('zeigt beim Öffnen und beim Ausfüllen nichts rot', async () => {
    await baue()
    expect(roteFelder()).toBe(0)
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    const anzahl = screen.getByLabelText('Anzahl Kästen oder Kartons')
    fireEvent.focus(anzahl)
    fireEvent.blur(anzahl)
    expect(roteFelder()).toBe(0)
  })

  it('markiert beim Speichern alle offenen Felder auf einmal, der Fokus steht auf dem ersten', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText(/einkaufsdatum/i), { target: { value: '' } })
    speichern()
    for (const satz of [
      'Bitte ein Geschäft wählen.',
      'Bitte das Einkaufsdatum eintragen.',
      'Bitte ein Getränk wählen.',
      'Bitte die Anzahl als ganze Zahl eintragen.',
      'Bitte den Preis eintragen.',
      'Bitte wählen, ob aus der Kasse oder aus dem Tresor bezahlt wurde.',
    ]) {
      expect(screen.getByText(satz)).toBeDefined()
    }
    expect(roteFelder()).toBe(6)
    expect(document.activeElement).toBe(screen.getByLabelText(/geschäft/i))
    // Fuenf Saetze auf einmal duerfen sich nicht gegenseitig ins Wort fallen.
    expect(screen.queryByRole('alert')).toBeNull()

    // Ausgefuellt, und nur dieses eine Feld ist wieder ruhig.
    fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: 'l1' } })
    expect(screen.queryByText('Bitte ein Geschäft wählen.')).toBeNull()
    expect(roteFelder()).toBe(5)

    // Eine danach hinzugefuegte Position beginnt ohne Rot.
    fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))
    expect(screen.getAllByLabelText(/getränk/i)[1]!.getAttribute('aria-invalid')).toBe('false')
  })

  it('macht eine unlesbare Anzahl beim Verlassen rot und beim Tippen wieder ruhig', async () => {
    await baue()
    const anzahl = screen.getByLabelText('Anzahl Kästen oder Kartons')
    fireEvent.change(anzahl, { target: { value: '2,5' } })
    expect(anzahl.getAttribute('aria-invalid')).toBe('false')
    fireEvent.blur(anzahl)
    expect(anzahl.getAttribute('aria-invalid')).toBe('true')
    expect(beschreibung(anzahl)).toBe('Bitte die Anzahl als ganze Zahl eintragen.')
    fireEvent.change(anzahl, { target: { value: '2' } })
    expect(anzahl.getAttribute('aria-invalid')).toBe('false')
    fireEvent.blur(anzahl)
    expect(anzahl.getAttribute('aria-invalid')).toBe('false')
  })

  it('nennt am unlesbaren Preis den Betrag als Beispiel, nur einmal', async () => {
    await baue()
    const preis = screen.getByLabelText('Preis je Kasten oder Karton')
    fireEvent.change(preis, { target: { value: 'abc' } })
    // iOS verlaesst das Feld beim Tipp auf den Knopf nicht: ohne blur.
    speichern()
    expect(beschreibung(preis)).toBe('Bitte einen Betrag wie 3,50 eingeben.')
    fireEvent.blur(preis)
    expect(screen.getAllByText('Bitte einen Betrag wie 3,50 eingeben.')).toHaveLength(1)
  })

  it('setzt den Fokus nach dem Speichern auf die Meldung; ein zweiter Tipp markiert nichts', async () => {
    await baue()
    fuelleEineZeile()
    speichern()
    const meldung = await screen.findByText(/^Einkauf gespeichert:/)
    expect(document.activeElement).toBe(meldung)
    expect(roteFelder()).toBe(0)

    screen.getByRole('button', { name: 'Einkauf speichern' }).focus()
    speichern()
    expect(roteFelder()).toBe(0)
    expect(document.activeElement).toBe(meldung)
    expect(bucheWareneingang).toHaveBeenCalledTimes(1)

    // Sobald wieder etwas dasteht, gilt der Tipp dem naechsten Einkauf.
    fireEvent.change(screen.getAllByLabelText(/getränk/i)[0]!, { target: { value: 'a1' } })
    speichern()
    expect(roteFelder()).toBeGreaterThan(0)
  })

  it('nimmt nach dem Speichern auch eine frühere Markierung weg', async () => {
    await baue()
    speichern()
    expect(roteFelder()).toBeGreaterThan(0)
    fuelleEineZeile()
    speichern()
    await screen.findByText(/^Einkauf gespeichert:/)
    expect(roteFelder()).toBe(0)
  })

  it.each([
    ['Geschäft', () => fireEvent.change(screen.getByLabelText(/geschäft/i), { target: { value: '' } })],
    ['„Bezahlt aus“', () => waehleBezahltAus()],
    ['eine neue Position', () => fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))],
  ])('markiert nach dem Speichern wieder, sobald sich etwas ändert: %s', async (_was, aendere) => {
    await baue()
    fuelleEineZeile()
    speichern()
    await screen.findByText(/^Einkauf gespeichert:/)
    aendere()
    speichern()
    expect(roteFelder()).toBeGreaterThan(0)
  })

  it('holt Meldung und erstes offenes Feld ins Bild, nicht nur in den Fokus', async () => {
    const gerollt: Element[] = []
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: HTMLElement) {
        gerollt.push(this)
      },
    })
    try {
      await baue()
      speichern()
      expect(gerollt).toEqual([screen.getByLabelText(/geschäft/i)])
      fuelleEineZeile()
      speichern()
      const meldung = await screen.findByText(/^Einkauf gespeichert:/)
      expect(gerollt.at(-1)).toBe(meldung)
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
    }
  })

  it('lässt dem Feld beim Druck auf die beiden Knöpfe den Fokus', async () => {
    // Sonst schiebt der Satz des verlassenen Feldes den Knopf unter dem Finger weg.
    await baue()
    for (const name of ['Position hinzufügen', 'Einkauf speichern']) {
      expect(fireEvent.mouseDown(screen.getByRole('button', { name }))).toBe(false)
    }
  })

  it('macht unlesbare Flaschen je Packung beim Verlassen rot und beim Tippen wieder ruhig', async () => {
    await baue()
    fireEvent.click(screen.getByRole('radio', { name: 'Packung' }))
    const feld = screen.getByLabelText('Flaschen je Packung')
    fireEvent.change(feld, { target: { value: '2,5' } })
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    fireEvent.blur(feld)
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    fireEvent.change(feld, { target: { value: '2,' } })
    expect(feld.getAttribute('aria-invalid')).toBe('false')
  })

  it('nennt am unlesbaren Pfand auch nach dem Verlassen den Ausweg', async () => {
    await baue()
    const pfand = screen.getByLabelText(/^Pfand für/)
    fireEvent.change(pfand, { target: { value: 'drei' } })
    fireEvent.blur(pfand)
    expect(beschreibung(pfand)).toContain('Bitte das Pfand als Betrag eintragen oder das Feld leeren.')
  })

  it('gibt dem markierten Einkaufsdatum den roten Rand', async () => {
    await baue()
    const datum = screen.getByLabelText(/einkaufsdatum/i)
    fireEvent.change(datum, { target: { value: '' } })
    expect(datum.classList.contains('border-gefahr')).toBe(false)
    speichern()
    expect(datum.classList.contains('border-gefahr')).toBe(true)
  })

  it('hebt am Telefon nur „Scannen“ in der Hauptfarbe hervor', async () => {
    await baue()
    const haupt = (name: string) =>
      screen.getByLabelText(name).closest('label')!.classList.contains('max-md:bg-primaer')
    expect([haupt('Scannen'), haupt('Foto')]).toEqual([true, false])
  })

  it('setzt den Fokus nach einem Fehler auf den Fehlerkasten', async () => {
    await baue()
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(new AppError('Kein Netz.', { klasse: 'netz' }))
    fuelleEineZeile()
    speichern()
    await screen.findByText('Kein Netz.')
    expect(document.activeElement?.textContent).toContain('Der Einkauf wurde nicht gespeichert')
  })
})

describe('EinkaufNeu: Positionen am Telefon einklappen (Spez 3.97)', () => {
  const FOTO = new File(['foto'], 'zettel.jpg', { type: 'image/jpeg' })
  const gruppe = (nummer: number) => within(screen.getByRole('group', { name: `Position ${String(nummer)}` }))
  /** Der Knopf der Kopfzeile, `null`, solange sich die Position nicht einklappen laesst. */
  const kopf = (nummer: number) =>
    gruppe(nummer).queryAllByRole('button').find((knopf) => knopf.hasAttribute('aria-expanded')) ?? null
  const hinzufuegen = () => fireEvent.click(screen.getByRole('button', { name: 'Position hinzufügen' }))
  /** Ob der Bereich am Telefon ausgeblendet ist; jsdom rechnet kein CSS. */
  function istZu(nummer: number): boolean {
    const bereich = document.getElementById(kopf(nummer)?.getAttribute('aria-controls') ?? '')
    return bereich?.classList.contains('max-md:hidden') ?? false
  }

  const position = (zeilenId: string, teil: Partial<ErfassungsPosition> = {}): ErfassungsPosition => ({
    zeilenId, artikelId: 'a1', anzahlGebinde: 3, preisJeGebindeCent: 1400, einheit: { art: 'kasten' }, pfandCent: 0, ...teil,
  })
  const text = (teil: Partial<Zeilentext> = {}): Zeilentext => ({
    ...zeilentextFuer({ art: 'kasten' }, 24, 3, 1400), pfand: '0,00', pfandHerkunft: 'kassenzettel', ...teil,
  })
  function uebernimmZettel(
    positionen: ErfassungsPosition[],
    texte: Record<string, Zeilentext>,
    leergutCent = 0,
    zeilenVomZettel = positionen.length,
  ) {
    vi.mocked(merkeZuordnungen).mockResolvedValue({ gemerkt: 0, vergessen: 0 })
    fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [FOTO] } })
    attrappe.ergebnis = {
      uebernahme: {
        positionen, texte, naechsteZeile: 9, zusammenfassungen: [], sperren: [], zeilenVomZettel, uebernommenCent: 0,
        uebernommenPfandCent: 0,
      },
      lieferantId: 'l1', lieferdatum: '2026-12-01', merken: null, leergutCent,
    }
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe übernehmen' }))
  }

  it('klappt fertige Positionen erst bei „Position hinzufügen“ ein und setzt den Fokus auf das neue Getränk', async () => {
    await baue()
    fuelleEineZeile()
    // Eine einzelne Position hat keine Kopfzeile.
    expect(kopf(1)).toBeNull()
    hinzufuegen()
    expect(istZu(1)).toBe(true)
    expect(kopf(1)!.getAttribute('aria-expanded')).toBe('false')
    expect(kopf(1)!.textContent).toBe(
      `Position 1: Pils 0,5 l${formatCent(2000)}2 Kästen oder Kartons (48 Stück)Pfand nicht eingetragen`,
    )
    // Die neue, leere Position hat keinen Knopf, aber schon ihre Kopfzeile.
    expect(kopf(2)).toBeNull()
    expect(gruppe(2).getByText('Position 2')).toBeDefined()
    expect(document.activeElement).toBe(gruppe(2).getByLabelText('Getränk'))
  })

  it('klappt beim Tippen nichts ein, auch wenn die Position dabei fertig wird', async () => {
    await baue()
    fuelleEineZeile()
    hinzufuegen()
    fireEvent.change(gruppe(2).getByLabelText('Getränk'), { target: { value: 'a2' } })
    fireEvent.change(gruppe(2).getByLabelText('Anzahl Flaschen'), { target: { value: '6' } })
    fireEvent.change(gruppe(2).getByLabelText('Preis je Flasche'), { target: { value: '1' } })
    expect(kopf(2)!.getAttribute('aria-expanded')).toBe('true')
    expect(istZu(2)).toBe(false)
  })

  it('bleibt eingeklappt, wenn das alte Feld den Fokus erst danach verliert (iOS)', async () => {
    await baue()
    fuelleEineZeile()
    const preis = gruppe(1).getByLabelText('Preis je Kasten oder Karton')
    fireEvent.change(preis, { target: { value: '14' } })
    hinzufuegen()
    fireEvent.blur(preis)
    expect((preis as HTMLInputElement).value).toBe('14,00')
    expect(istZu(1)).toBe(true)
  })

  it('geht per Tipp auf und zu', async () => {
    await baue()
    fuelleEineZeile()
    hinzufuegen()
    fireEvent.click(kopf(1)!)
    expect(istZu(1)).toBe(false)
    fireEvent.click(kopf(1)!)
    expect(istZu(1)).toBe(true)
  })

  it('klappt eine geänderte Position auf: quer gehalten ist sie zu sehen, zurückgedreht wäre sie sonst zu', async () => {
    await baue()
    fuelleEineZeile()
    hinzufuegen()
    const anzahl = gruppe(1).getByLabelText('Anzahl Kästen oder Kartons')
    fireEvent.change(anzahl, { target: { value: '' } })
    expect(kopf(1)).toBeNull()
    fireEvent.change(anzahl, { target: { value: '4' } })
    expect(istZu(1)).toBe(false)
  })

  it('klappt nach „Übernehmen“ nur Fertiges ein und sagt, dass noch gespeichert werden muss', async () => {
    await baue()
    uebernimmZettel(
      [
        position('z1'),
        position('z2', { preisJeGebindeCent: null }),
        position('z3', { anzahlGebinde: 0 }),
        position('z4', { pfandCent: null }),
      ],
      {
        z1: text(),
        z2: text({ preis: 'abc', preisFehler: 'Bitte einen Betrag wie 3,50 eingeben.' }),
        z3: text({ anzahl: '0' }),
        z4: text({ pfand: 'x' }),
      },
    )
    expect([1, 2, 3, 4].map(istZu)).toEqual([true, false, false, false])
    expect(document.activeElement?.textContent).toBe(
      'Übernommen. Im Einkauf stehen jetzt 4 Positionen. Gespeichert wird erst mit „Einkauf speichern“.',
    )
    // Unlesbares bleibt rot, bloss Fehlendes nicht.
    expect(gruppe(2).getByLabelText('Preis je Kasten oder Karton').getAttribute('aria-invalid')).toBe('true')
    expect(gruppe(4).getByLabelText(/^Pfand für/).getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('radio', { name: 'Kasse' }).hasAttribute('data-offen')).toBe(false)
  })

  it('zeigt nach „Übernehmen“ kein Feld rot, nur weil es leer ist', async () => {
    await baue()
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    expect(screen.getByRole('radio', { name: 'Kasse' }).hasAttribute('data-offen')).toBe(true)
    uebernimmZettel([position('z1', { artikelId: null })], { z1: text() })
    expect(document.querySelectorAll('[aria-invalid="true"], [data-offen]')).toHaveLength(0)
  })

  it('sagt es, wenn vom Kassenzettel nichts übernommen wurde', async () => {
    await baue()
    uebernimmZettel([], {})
    expect(document.activeElement?.textContent).toBe('Vom Kassenzettel wurde keine Position übernommen.')
  })

  it('sagt es auch, wenn schon eine Position von Hand dasteht', async () => {
    await baue()
    uebernimmZettel([position('z1')], { z1: text() }, 0, 0)
    expect(document.activeElement?.textContent).toBe('Vom Kassenzettel wurde keine Position übernommen.')
  })

  it('nennt kein Leergut, wenn auf dem Kassenzettel keins steht', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: 'abc' } })
    uebernimmZettel([position('z1')], { z1: text() }, 0)
    expect(document.activeElement?.textContent).not.toContain('Leergut')
  })

  it('zeigt Menge und Vorschau am Telefon nie doppelt', async () => {
    await baue()
    fuelleEineZeile()
    hinzufuegen()
    const vorschau = screen.getByText(/In den Bestand kommen 48 Stück/)
    expect(vorschau.classList.contains('max-md:hidden')).toBe(true)
    fireEvent.click(kopf(1)!)
    expect(vorschau.classList.contains('max-md:hidden')).toBe(false)
    expect(kopf(1)!.textContent).toBe('Position 1: Pils 0,5 l')
  })

  it('zeigt ein abweichendes Pfand in der eingeklappten Zeile', async () => {
    vi.mocked(ladeArtikel).mockResolvedValue([
      { id: 'a1', bezeichnung: 'Pils', groesse: '0,5 l', kategorieId: 'k1', kategorieName: 'Bier',
        gebindeGroesse: 24, mindestbestand: 0, zielbestand: 0, aktiv: true, glaeserJeFlasche: 1,
        pfandFlascheCent: 8, pfandKastenCent: 150 },
    ])
    await baue()
    uebernimmZettel(
      [position('z1'), position('z2', { pfandCent: 1026 })],
      { z1: text(), z2: text({ pfand: '10,26' }) },
    )
    expect([1, 2].map(istZu)).toEqual([true, true])
    expect(kopf(1)!.textContent).toContain(`Pfand prüfen: ${formatCent(0)}`)
    expect(kopf(2)!.textContent).toContain(`Pfand ${formatCent(1026)}`)
    // Der Knopf ist eine Aenderung wie jede andere: Er klappt die Position auf.
    fireEvent.click(gruppe(1).getByRole('button', { name: 'Gerechneten Betrag nehmen' }))
    expect(istZu(1)).toBe(false)
  })

  it('nennt das Leergut vom Kassenzettel, wenn im Feld etwas Unlesbares steht', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: 'abc' } })
    uebernimmZettel([position('z1')], { z1: text() }, 600)
    expect(document.activeElement?.textContent).toBe(
      'Übernommen. Im Einkauf steht jetzt 1 Position. Gespeichert wird erst mit „Einkauf speichern“. ' +
        `Das Leergut vom Kassenzettel, ${formatCent(600)}, ist nicht eingetragen.`,
    )
    const leergut = screen.getByLabelText('Leergut zurück (freiwillig)')
    expect(leergut.getAttribute('aria-invalid')).toBe('true')
    // Eingetragen, und der Satz behauptet nicht weiter das Gegenteil.
    fireEvent.change(leergut, { target: { value: '6,00' } })
    expect(screen.queryByText(/ist nicht eingetragen/)).toBeNull()
  })

  it('zählt das Leergut zweier Kassenzettel zusammen, solange im Feld etwas Unlesbares steht', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: 'abc' } })
    uebernimmZettel([position('z1')], { z1: text() }, 600)
    uebernimmZettel([position('z1')], { z1: text() }, 200)
    expect(document.activeElement?.textContent).toContain(
      `Das Leergut vom Kassenzettel, ${formatCent(800)}, ist nicht eingetragen.`,
    )
  })

  it('trägt das fehlende Leergut mit ein, wenn das Feld vor dem zweiten Kassenzettel geleert wurde', async () => {
    await baue()
    const leergut = () => screen.getByLabelText('Leergut zurück (freiwillig)') as HTMLInputElement
    fireEvent.change(leergut(), { target: { value: 'abc' } })
    uebernimmZettel([position('z1')], { z1: text() }, 600)
    fireEvent.change(leergut(), { target: { value: '' } })
    uebernimmZettel([position('z1')], { z1: text() }, 200)
    expect(leergut().value).toBe('8,00')
    expect(screen.queryByText(/ist nicht eingetragen/)).toBeNull()
  })

  it('nennt das fehlende Leergut auch nach einem verworfenen Foto noch', async () => {
    await baue()
    fireEvent.change(screen.getByLabelText('Leergut zurück (freiwillig)'), { target: { value: 'abc' } })
    uebernimmZettel([position('z1')], { z1: text() }, 600)
    fireEvent.change(screen.getByLabelText('Scannen'), { target: { files: [FOTO] } })
    fireEvent.click(screen.getByRole('button', { name: 'Attrappe verwerfen' }))
    expect(screen.getByText(/ist nicht eingetragen/).textContent).toContain(formatCent(600))
  })

  it.each([
    ['SK042', false],
    ['SK043', false],
    ['SK046', false],
    ['SK044', true],
  ])('Ablehnung %s: eingeklappt bleibt %s', async (code, zu) => {
    await baue()
    uebernimmZettel([position('z1'), position('z2', { artikelId: 'a2' })], { z1: text(), z2: text() })
    waehleBezahltAus()
    vi.mocked(bucheWareneingang).mockRejectedValueOnce(new AppError('Abgelehnt.', { klasse: 'dauerhaft', code }))
    fireEvent.click(screen.getByRole('button', { name: 'Einkauf speichern' }))
    await screen.findByText('Abgelehnt.')
    expect([1, 2].map(istZu)).toEqual([zu, zu])
  })
})
