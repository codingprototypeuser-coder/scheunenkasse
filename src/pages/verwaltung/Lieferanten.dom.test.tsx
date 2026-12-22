import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Lieferanten } from './Lieferanten'
import { ladeLieferanten, loescheLieferant, speichereLieferant } from '../../data/lieferant'
import type { Lieferant } from '../../data/lieferant'
import { AppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { pruefeZeilenschalter, telefonrollen } from '../../test/zeilenschalter'

/**
 * Dieselben Faelle in derselben Reihenfolge wie
 * src/pages/verwaltung/Kategorien.dom.test.tsx (M1 — halbe Abdeckung war in
 * drei von drei Reviews der teuerste Befund). Die Begruendungen fuer den
 * Aufbau (ersetztes Datenmodul, Client als beliebiges Objekt, kein
 * SitzungKontext) stehen dort ausgeschrieben. Einen Router braucht die Seite
 * seit Spezifikation 3.28: Seitenzweck verlinkt mit <Link> in die Hilfe.
 *
 * Zwei Faelle mehr als dort: der leere und der gefuellte Kontakt. Sie haben
 * bei den Kategorien keine Entsprechung, weil dort kein optionales Feld
 * existiert.
 */
vi.mock('../../data/lieferant')

const CLIENT = {} as Kassenclient

const HUBER: Lieferant = {
  id: 'l-huber',
  name: 'Getränke Huber',
  kontakt: 'huber@example.org',
  aktiv: true,
}
const MUELLER: Lieferant = { id: 'l-mueller', name: 'Müller Obst', kontakt: null, aktiv: false }

const LEERZUSTAND = /Noch kein Geschäft angelegt/

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(ladeLieferanten).mockResolvedValue([])
  vi.mocked(speichereLieferant).mockResolvedValue(HUBER)
  vi.mocked(loescheLieferant).mockResolvedValue(undefined)
})

function baue() {
  render(
    <MemoryRouter>
      <Lieferanten client={CLIENT} />
    </MemoryRouter>,
  )
}

/** Rendert und wartet, bis der erste Ladevorgang durch ist. */
async function baueMitListe(liste: Lieferant[]) {
  vi.mocked(ladeLieferanten).mockResolvedValue(liste)
  baue()
  await screen.findByRole('table')
}

describe('Lieferanten — Leerzustand', () => {
  it('sagt im leeren Formular, warum „Speichern“ grau ist (Spez 3.105)', async () => {
    baue()
    fireEvent.click((await screen.findAllByRole('button', { name: /^(Neu|.*anlegen)$/ }))[0]!)
    const feld = screen.getByLabelText('Name')
    expect(feld.getAttribute('aria-describedby')).toBe(screen.getByText('Bitte einen Namen eintragen.').id)
    fireEvent.change(feld, { target: { value: 'Probe' } })
    expect(screen.queryByText('Bitte einen Namen eintragen.')).toBeNull()
  })

  it('zeigt den Satz und den Knopf zum Anlegen, statt einer leeren Flaeche', async () => {
    baue()

    expect(await screen.findByText('Geschäfte brauchen Sie erst beim Einkauf.')).toBeDefined()
    expect(screen.getByRole('heading', { name: 'Noch kein Geschäft angelegt' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Geschäft anlegen' })).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('nennt unter der Ueberschrift ihren Zweck aus der Hilfe und den Weg dorthin (Spezifikation 3.28)', async () => {
    baue()

    await screen.findByRole('heading', { level: 2, name: 'Geschäfte' })
    expect(screen.getByText(/Wo Getränke gekauft werden:/).textContent).toMatch(/beim Erfassen eines Einkaufs zur Auswahl\.$/)
    expect(screen.getByRole('link', { name: 'Mehr dazu in der Hilfe' }).getAttribute('href')).toBe('/hilfe?von=lieferanten#lieferanten')
  })
})

describe('Lieferanten — Liste', () => {
  it('zeigt jeden Lieferanten mit seinen Werten und keinen Leerzustand', async () => {
    await baueMitListe([HUBER, MUELLER])

    expect(screen.getByText('Getränke Huber')).toBeDefined()
    expect(screen.getByText('Müller Obst')).toBeDefined()
    expect(screen.getByText('huber@example.org')).toBeDefined()
    // Ein fehlender Kontakt bekommt Worte statt einer leeren Zelle.
    expect(screen.getByText('keine Angabe')).toBeDefined()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })
})

describe('Lieferanten — Ladefehler', () => {
  it('zeigt den Satz des AppError und KEINE leere Tabelle', async () => {
    // Ein Fehler, wie ihn ladeLieferanten tatsaechlich wirft — deutscher
    // Satz, Klasse 'netz', kein SK-Code. Begruendung im gleichnamigen Fall
    // der Kategorienmaske.
    vi.mocked(ladeLieferanten).mockRejectedValue(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        status: 0,
      }),
    )
    baue()

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Keine Verbindung zum Server\. Bitte die Netzverbindung prüfen\./,
    )
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('Lieferanten — Loeschen', () => {
  it('fragt mit dem Namen zurueck, bevor irgendetwas geloescht wird', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))

    expect(await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')).toBeDefined()
    expect(loescheLieferant).not.toHaveBeenCalled()
  })

  it('loescht bei Abbruch nichts', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() =>
      expect(screen.queryByText('Geschäft „Getränke Huber“ wirklich löschen?')).toBeNull(),
    )
    expect(loescheLieferant).not.toHaveBeenCalled()
    expect(screen.getByText('Getränke Huber')).toBeDefined()
  })

  it('loescht nach Bestaetigung und laedt die Liste neu', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    await waitFor(() => expect(loescheLieferant).toHaveBeenCalledWith(CLIENT, 'l-huber'))
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))
  })

  it('zeigt den Satz des Datenmoduls unveraendert, wenn das Loeschen scheitert', async () => {
    vi.mocked(loescheLieferant).mockRejectedValue(
      new AppError(
        'Zu diesem Geschäft gehören noch Einkäufe. Es kann nicht gelöscht werden.',
        { klasse: 'dauerhaft', code: '23503' },
      ),
    )
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(
      /Zu diesem Geschäft gehören noch Einkäufe\. Es kann nicht gelöscht werden\./,
    )
    expect(screen.getByText('Getränke Huber')).toBeDefined()
  })
})

describe('Lieferanten — Anlegen und Aendern', () => {
  it('schickt beim Anlegen die Werte OHNE Kennung', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereLieferant).toHaveBeenCalled())
    const werte = vi.mocked(speichereLieferant).mock.calls[0]?.[1]
    expect(werte).not.toHaveProperty('id')
    expect(werte).toEqual({ name: 'Getränke Huber', kontakt: null, aktiv: true })
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))
  })

  it('schickt beim Aendern die Kennung im Filter mit', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber bearbeiten' }))
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Getränke Huber KG' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereLieferant).toHaveBeenCalledWith(CLIENT, {
        id: 'l-huber',
        name: 'Getränke Huber KG',
        kontakt: 'huber@example.org',
        aktiv: true,
      }),
    )
  })

  it('laesst ein leeres Pflichtfeld nicht abschicken', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))

    const speichern = screen.getByRole('button', { name: 'Speichern' })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '   ' } })
    expect(speichern.hasAttribute('disabled')).toBe(true)

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    expect(speichern.hasAttribute('disabled')).toBe(false)
  })

  it('zeigt den Satz des Datenmoduls und laesst die Eingabe stehen, wenn das Speichern scheitert', async () => {
    vi.mocked(speichereLieferant).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Getränke Huber')
  })

  // Der eine Fall ohne Entsprechung bei den Kategorien: kontakt ist optional,
  // und die Spalte ist nullable. Eine leere Zeichenkette waere ein dritter
  // Zustand neben "gefuellt" und "nicht angegeben" — und `''` bliebe ausserdem
  // an der Bedingung lieferant_kontakt_laenge haengen.
  it('speichert einen leeren Kontakt als null', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.change(screen.getByLabelText('Kontakt'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereLieferant).toHaveBeenCalledWith(CLIENT, {
        name: 'Getränke Huber',
        kontakt: null,
        aktiv: true,
      }),
    )
  })

  it('speichert einen gefuellten Kontakt ohne umgebende Leerzeichen', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.change(screen.getByLabelText('Kontakt'), {
      target: { value: '  huber@example.org  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereLieferant).toHaveBeenCalledWith(CLIENT, {
        name: 'Getränke Huber',
        kontakt: 'huber@example.org',
        aktiv: true,
      }),
    )
  })
})

describe('Lieferanten — Ladezustand und Wiederholen', () => {
  it('sagt waehrend des Ladens, worauf gewartet wird', async () => {
    vi.mocked(ladeLieferanten).mockReturnValue(new Promise(() => {}))
    baue()

    expect(await screen.findByText('Die Geschäfte werden geladen …')).toBeDefined()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByText(LEERZUSTAND)).toBeNull()
  })

  it('laedt nach einem Ladefehler auf Knopfdruck erneut', async () => {
    vi.mocked(ladeLieferanten).mockRejectedValue(
      new AppError('Die Lieferanten konnten nicht gelesen werden.', { klasse: 'netz' }),
    )
    baue()
    await screen.findByRole('alert')

    vi.mocked(ladeLieferanten).mockResolvedValue([HUBER])
    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))

    expect(await screen.findByRole('table')).toBeDefined()
    expect(ladeLieferanten).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Lieferanten — der Dialog waehrend des Speicherns', () => {
  it('laesst sich nicht schliessen, solange gespeichert wird — sonst faellt der Fehlersatz unter den Tisch', async () => {
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(speichereLieferant).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    await waitFor(() => expect(abbrechen.hasAttribute('disabled')).toBe(true))
    fireEvent.click(abbrechen)

    // Gemessen wird, was hier ehrlich messbar ist: dass der Dialog dem
    // Abbruch WIDERSPRICHT. Ob der Browser dem folgt, kann jsdom nicht
    // zeigen — Begruendung im gleichnamigen Fall der Kategorienmaske.
    const abbruch = new Event('cancel', { cancelable: true })
    document.querySelector('dialog')?.dispatchEvent(abbruch)
    expect(abbruch.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog')).toBeDefined()

    ablehnen?.(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
    expect(screen.getByRole('button', { name: 'Abbrechen' }).hasAttribute('disabled')).toBe(false)
  })
  it('nimmt das Veto nach einem gescheiterten Speichern zurueck — Escape geht wieder', async () => {
    // Die Gegenprobe zum Fall darueber: Bliebe das Veto stehen, waere der
    // Dialog nach einem Fehler nur noch ueber "Abbrechen" zu verlassen — die
    // Tastatur liefe ins Leere, ohne dass etwas sichtbar scheiterte.
    vi.mocked(speichereLieferant).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Winzer Muster' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('alert')

    // WARUM DIESER ABBRUCH IN EINEM waitFor STEHT (Flackern, gemessen am
    // 05.09.2026 unter Last, 3 Ausfaelle in 14 Laeufen, je Maske einer): Der
    // Zustandswechsel kommt aus einem Versprechen und damit von
    // AUSSERHALB von act(). React malt den Fehlersatz in einem Durchlauf, den
    // `findByRole('alert')` ueber einen MutationObserver sieht — die Referenz
    // `schliessbarRef` in Dialog.tsx zieht dagegen erst ein Effekt nach, und
    // unter Last liegen die beiden auseinander. Ohne die Wiederholung misst
    // die Zusicherung gelegentlich noch das alte Veto ("expected true to be
    // false"). Jeder Versuch ist folgenlos: Ein abgelehntes 'cancel'
    // schliesst nichts, und der erste angenommene beendet die Schleife.
    await waitFor(() => {
      const abbruch = new Event('cancel', { cancelable: true })
      document.querySelector('dialog')?.dispatchEvent(abbruch)
      expect(abbruch.defaultPrevented).toBe(false)
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('raeumt den Fehlersatz weg, wenn der Dialog danach von Hand geschlossen wird', async () => {
    // Sonst springt der Kasten aus dem Dialog auf die Seite und bleibt dort
    // stehen, obwohl die Nutzerin den Vorgang gerade abgebrochen hat — eine
    // Meldung ueber etwas, das niemand mehr versucht.
    vi.mocked(speichereLieferant).mockRejectedValue(
      new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('zeigt den Fehlersatz auf der SEITE, wenn der Browser das Veto uebergeht', async () => {
    // Das Sicherheitsnetz aus Ruling R30 — Begruendung im gleichnamigen Fall
    // der Kategorienmaske.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(speichereLieferant).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    // So, wie ein Browser wider das Veto schliesst: Das Element ist zu, und
    // 'close' meldet es.
    const dialogElement = document.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    if (dialogElement !== null) fireEvent(dialogElement, new Event('close'))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    ablehnen?.(new AppError('Diesen Namen gibt es schon.', { klasse: 'dauerhaft', code: '23505' }))

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Diesen Namen gibt es schon\./)
  })
})

describe('Lieferanten — Anlegen aus der gefuellten Liste und der Schalter', () => {
  it('legt auch ueber den Knopf "Neu" ohne Kennung an', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Müller Obst' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(speichereLieferant).toHaveBeenCalled())
    const werte = vi.mocked(speichereLieferant).mock.calls[0]?.[1]
    expect(werte).not.toHaveProperty('id')
    expect(werte).toEqual({ name: 'Müller Obst', kontakt: null, aktiv: true })
  })

  it('faerbt das Aktiv-Kaestchen mit der Hausfarbe (Befund T3)', async () => {
    // Am 09.09.2026 auf einem iPhone gesehen: Ohne `accent-color` zeichnet
    // das Betriebssystem sein eigenes Blau — der einzige blaue Fleck in einer
    // sonst warmen Maske. Gilt fuer alle drei Formulare mit einem
    // Aktiv-Kaestchen; jedes traegt seinen eigenen Fall.
    //
    // Geprueft wird die KLASSE, nicht die Farbe: jsdom rechnet keine Stile
    // aus einem Stylesheet. Dass die gebaute Regel den Farbwert traegt, ist
    // im erzeugten Stylesheet nachgesehen.
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber bearbeiten' }))

    expect((await screen.findByLabelText('Aktiv')).className).toMatch(/\baccent-primaer\b/)
  })

  it('reicht ein ausgeschaltetes Aktiv als false durch', async () => {
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber bearbeiten' }))
    fireEvent.click(await screen.findByLabelText('Aktiv'))
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() =>
      expect(speichereLieferant).toHaveBeenCalledWith(CLIENT, {
        id: 'l-huber',
        name: 'Getränke Huber',
        kontakt: 'huber@example.org',
        aktiv: false,
      }),
    )
  })
})

describe('Lieferanten — was nach dem Erfolg passiert', () => {
  it('schliesst den Dialog nach erfolgreichem Anlegen', async () => {
    baue()
    fireEvent.click(await screen.findByRole('button', { name: 'Geschäft anlegen' }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Getränke Huber' } })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('schliesst den Dialog nach erfolgreichem Bearbeiten', async () => {
    await baueMitListe([HUBER])
    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber bearbeiten' }))
    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Getränke Huber KG' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('laesst den Fokus auf dem Bearbeiten-Knopf, auch nachdem die Liste nachgeladen ist', async () => {
    // Befund N9, Ruling R61 — wie in Kategorien.dom.test.tsx. Der Dialog gibt
    // den Fokus beim Schliessen an sein ausloesendes Element zurueck (Ruling
    // R14); vorher riss ihn das Nachladen gleich wieder weg, weil useAsync
    // die Phase auf 'laedt' setzte und die Tabelle mitsamt dem Knopf abgebaut
    // wurde.
    await baueMitListe([HUBER])

    const bearbeiten = screen.getByRole('button', { name: 'Getränke Huber bearbeiten' })
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT. Ohne diese
    // Zeile merkte sich der Dialog <body> als ausloesendes Element.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)

    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Getränke Huber KG' },
    })

    // Das Nachladen HAENGT, wie in Kategorien.dom.test.tsx und aus demselben
    // Grund: Antwortete die Ersetzung sofort, zeichnete React die Phase
    // 'laedt' nie, und der Fall waere schon vor R61 gruen gewesen.
    let loeseZweiten: (liste: Lieferant[]) => void = () => {}
    vi.mocked(ladeLieferanten).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie es die Fokusfalle eines Browsers
    // taete; jsdom setzt sie nicht um. Ohne diese Zeile waere die Zusicherung
    // unten auch dann wahr, wenn der Dialog den Fokus nie zurueckgaebe
    // (Ruling R14) — dasselbe Muster wie in Dialog.dom.test.tsx.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    expect(screen.getByRole('table')).toBeDefined()

    // Die zweite Antwort traegt den NEUEN Namen — nur daran ist zu erkennen,
    // dass die nachgeladene Liste dasteht und nicht noch die alte.
    loeseZweiten([{ ...HUBER, name: 'Getränke Huber KG' }])
    await screen.findByRole('button', { name: 'Getränke Huber KG bearbeiten' })
    // DERSELBE Knoten: Baut React die Zeile ab und neu auf, ist der Fokus
    // weg, auch wenn gleich wieder etwas Gleichnamiges dasteht.
    expect(document.activeElement).toBe(bearbeiten)
  })

  it('oeffnet waehrend des Nachladens kein Formular aus der alten Zeile (Ruling R100)', async () => {
    // BEFUND #1, RULING R100 — wie in Kategorien.dom.test.tsx, wo die
    // Begruendung ausgeschrieben steht: Der Fokus ist zurueck auf dem
    // Bearbeiten-Knopf (Ruling R14), der Dialog ist zu, und die Liste laedt
    // nach. In diesem Fenster oeffnete die Wache bisher ein Formular aus der
    // VERALTETEN Zeile; ein Speichern daraus schriebe den alten Stand still
    // zurueck, denn speichereLieferant hat keine Versionspruefung.
    //
    // KEIN user-event fuer die Eingabetaste: Das Paket ist nicht installiert
    // (package.json); der Knopf traegt den Fokus, und ein Klick laeuft durch
    // denselben Handler.
    await baueMitListe([HUBER])

    const bearbeiten = screen.getByRole('button', { name: 'Getränke Huber bearbeiten' })
    // Von Hand fokussieren: fireEvent.click setzt den Fokus NICHT.
    bearbeiten.focus()
    fireEvent.click(bearbeiten)

    fireEvent.change(await screen.findByLabelText('Name'), {
      target: { value: 'Getränke Huber KG' },
    })

    // Das Nachladen bleibt in der HAND DES TESTS — sonst waere das Fenster
    // schon zu, bevor die erste Zusicherung es ansieht.
    let loeseZweiten: (liste: Lieferant[]) => void = () => {}
    vi.mocked(ladeLieferanten).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    const speichern = screen.getByRole('button', { name: 'Speichern' })
    // Der Fokus wandert IN den Dialog, wie es die Fokusfalle eines Browsers
    // taete — sonst maesse die Zusicherung unten ihre eigene Vorbereitung.
    speichern.focus()
    fireEvent.click(speichern)
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))

    expect(document.activeElement).toBe(bearbeiten)
    // Angesagt ist der Zustand auch: Eine stille Wache waere ein stiller
    // Rueckweg (CLAUDE.md).
    expect(bearbeiten.getAttribute('aria-busy')).toBe('true')

    fireEvent.click(bearbeiten)
    expect(screen.queryByRole('dialog')).toBeNull()

    // DIE BEIDEN ANDEREN WACHEN, jede an ihrer eigenen Stelle — wie in
    // Kategorien.dom.test.tsx: `arbeitet` ist dieselbe Konstante, steht aber
    // dreimal einzeln im Code, und ein Rueckbau auf `beschaeftigt` an nur
    // einer Stelle bliebe sonst gruen.
    const loeschen = screen.getByRole('button', { name: 'Getränke Huber löschen' })
    const neu = screen.getByRole('button', { name: 'Neu' })

    fireEvent.click(loeschen)
    expect(screen.queryByText('Geschäft „Getränke Huber“ wirklich löschen?')).toBeNull()
    fireEvent.click(neu)
    expect(screen.queryByRole('dialog')).toBeNull()

    expect(loeschen.getAttribute('aria-busy')).toBe('true')
    expect(neu.getAttribute('aria-busy')).toBe('true')

    // Der vierte Knopf mit derselben Marke — „Lieferant anlegen" im
    // Leerzustand — kommt in DIESEM Fall nicht vor: Die Liste ist gefuellt,
    // er ist gar nicht gerendert. Einen eigenen Fall hat er auch sonst
    // nirgends, und der Grund ist nicht, dass er unbaubar waere: Mit einer
    // leeren Liste steht er da, und dasselbe gehaltene Nachladen liesse sich
    // an ihm genauso messen. Ihn hat bloss niemand geschrieben.

    // Die Liste kommt an: Der Knopf traegt den NEUEN Namen, und jetzt oeffnet
    // er ein Formular mit dem neuen Wert.
    loeseZweiten([{ ...HUBER, name: 'Getränke Huber KG' }])
    const nachher = await screen.findByRole('button', { name: 'Getränke Huber KG bearbeiten' })
    expect(nachher.hasAttribute('aria-busy')).toBe(false)
    expect(
      screen.getByRole('button', { name: 'Getränke Huber KG löschen' }).hasAttribute('aria-busy'),
    ).toBe(false)
    expect(neu.hasAttribute('aria-busy')).toBe(false)
    fireEvent.click(nachher)
    expect(await screen.findByRole('dialog')).toBeDefined()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Getränke Huber KG')
  })

  it('meldet das Nachladen hoeflich, ohne die Liste abzubauen (Ruling R85)', async () => {
    // Wie bei den Kategorien: Seit R61 bleibt die Liste stehen, und ohne
    // diese Meldung saehe man dem Bildschirm waehrend des Nachladens gar
    // nichts an — eine Handlung ohne sichtbare Folge.
    await baueMitListe([HUBER, MUELLER])

    let loeseZweiten: (liste: Lieferant[]) => void = () => {}
    vi.mocked(ladeLieferanten).mockReturnValue(
      new Promise((aufloesen) => {
        loeseZweiten = aufloesen
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))

    const status = screen.getByText('Die Liste wird neu geladen …')
    expect(status.closest('[role="status"]')).not.toBeNull()
    expect(screen.getByRole('table').getAttribute('aria-busy')).toBe('true')
    expect(screen.getByText('Getränke Huber')).toBeDefined()

    loeseZweiten([MUELLER])
    await waitFor(() => expect(screen.queryByText('Die Liste wird neu geladen …')).toBeNull())
    expect(screen.getByRole('table').getAttribute('aria-busy')).not.toBe('true')
    expect(screen.queryByText('Getränke Huber')).toBeNull()
    expect(screen.getByText('Müller Obst')).toBeDefined()
  })

  it('sperrt "Abbrechen" und lehnt Escape ab, solange geloescht wird', async () => {
    // Wie bei den Kategorien: Ohne beides schliesst ein Abbruch im Flug nur
    // die RUECKFRAGE, das Loeschen laeuft durch, und der Satz danach faende
    // kein Element mehr. Ruling R30 verlangt es fuer alle drei Masken.
    let ablehnen: ((grund: unknown) => void) | undefined
    vi.mocked(loescheLieferant).mockReturnValue(
      new Promise((_, zurueckweisen) => {
        ablehnen = zurueckweisen
      }),
    )
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))

    const abbrechen = screen.getByRole('button', { name: 'Abbrechen' })
    await waitFor(() => expect(abbrechen.hasAttribute('disabled')).toBe(true))

    // Gemessen wird der WIDERSPRUCH des Dialogs, nicht das Verhalten des
    // Browsers: Die Nachruestung in src/test/setupDom.ts schliesst nach
    // 'cancel' gar nicht erst selbst.
    const abbruch = new Event('cancel', { cancelable: true })
    document.querySelector('dialog')?.dispatchEvent(abbruch)
    expect(abbruch.defaultPrevented).toBe(true)
    expect(screen.getByRole('dialog')).toBeDefined()

    ablehnen?.(
      new AppError(
        'Zu diesem Geschäft gehören noch Einkäufe. Es kann nicht gelöscht werden.',
        { klasse: 'dauerhaft' },
      ),
    )

    const meldung = await screen.findByRole('alert')
    expect(meldung.textContent).toMatch(/Es kann nicht gelöscht werden\./)
  })

  it('bietet nach einem gescheiterten Loeschen an, die Liste neu zu laden', async () => {
    vi.mocked(loescheLieferant).mockRejectedValue(
      new AppError('Dieses Geschäft gibt es nicht mehr. Bitte die Liste neu laden.', {
        klasse: 'dauerhaft',
      }),
    )
    await baueMitListe([HUBER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: 'Liste neu laden' }))

    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })
})

describe('Lieferanten — Sperren waehrend laufender Arbeit (Befund N4, Rulings R63 und R72)', () => {
  /**
   * Derselbe Befund und dieselbe Loesung wie in der Kategorienmaske, dort
   * ausgeschrieben: Waehrend ein Schreibvorgang lief, waren "Neu",
   * "Bearbeiten" und "Loeschen" der Liste bedienbar — und das spaete Ergebnis
   * von A landete in Bs Formular. aria-busy statt `disabled` (Ruling R46/R63),
   * die Wache im Handler.
   */
  async function speichereMitHaengendemAufruf() {
    let aufloesen: (wert: Lieferant) => void = () => undefined
    vi.mocked(speichereLieferant).mockReturnValue(
      new Promise((erfuellen) => {
        aufloesen = erfuellen
      }),
    )
    await baueMitListe([HUBER, MUELLER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber bearbeiten' }))
    await screen.findByRole('dialog')
    fireEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    await waitFor(() => expect(speichereLieferant).toHaveBeenCalled())
    return { aufloesen: () => aufloesen(HUBER) }
  }

  it('meldet Neu, Bearbeiten und Loeschen als beschaeftigt, ohne sie zu sperren', async () => {
    await speichereMitHaengendemAufruf()

    for (const name of ['Neu', 'Müller Obst bearbeiten', 'Müller Obst löschen']) {
      const knopf = screen.getByRole('button', { name })
      expect(knopf.getAttribute('aria-busy')).toBe('true')
      // NICHT gesperrt: Ein gesperrter Knopf verliert im Browser im selben
      // Zug den Fokus (Focus-Fixup) — genau den, den Ruling R14 gerade
      // zurueckgegeben hat.
      expect(knopf.hasAttribute('disabled')).toBe(false)
    }
  })

  it('laesst einen Klick auf Bearbeiten, Loeschen und Neu folgenlos, solange gespeichert wird', async () => {
    const { aufloesen } = await speichereMitHaengendemAufruf()

    // jsdom setzt die Sperrwirkung eines modalen Dialogs nicht um (siehe
    // src/test/setupDom.ts) — die Liste dahinter ist anklickbar, genau wie im
    // Browser, nachdem der Close-Watcher den Dialog weggeraeumt hat.
    fireEvent.click(screen.getByRole('button', { name: 'Müller Obst bearbeiten' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Getränke Huber')

    fireEvent.click(screen.getByRole('button', { name: 'Müller Obst löschen' }))
    expect(screen.queryByText('Geschäft „Müller Obst“ wirklich löschen?')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Neu' }))
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Getränke Huber')

    // UND DAS ERGEBNIS VON A BIS ZU ENDE, wie in der Kategorienmaske.
    aufloesen()
    // Auf den LADEVORGANG warten und nicht auf den geschlossenen Dialog: Das
    // Schliessen ist der Malvorgang, das Nachladen stoesst erst der Effekt
    // danach an. Wer nur den Dialog abwartet, misst unter Last gelegentlich
    // eine 1 (gemessen am 05.09.2026) — dieselbe Falle wie beim Flackern der
    // Veto-Faelle.
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('gibt die drei Knoepfe wieder frei, sobald das Speichern durch ist', async () => {
    // Die Gegenprobe: Ein haengendes aria-busy meldete dauerhaft eine Arbeit,
    // die laengst getan ist — und die Wache sperrte die Maske fuer immer aus.
    //
    // ZWEI ZUSTANDSWECHSEL, NICHT EINER (Ruling R119) — die Begruendung steht
    // ausgeschrieben im gleichnamigen Fall von Kategorien.dom.test.tsx: Mit
    // dem geschlossenen Dialog faellt `speichert`, im selben Zug stoesst der
    // Effekt das Nachladen an, und seit Ruling R100 haengt aria-busy auch
    // daran. Das Nachladen bleibt deshalb in der Hand des Tests.
    const { aufloesen } = await speichereMitHaengendemAufruf()

    let loeseNachladen: (liste: Lieferant[]) => void = () => {}
    vi.mocked(ladeLieferanten).mockReturnValue(
      new Promise((erfuellen) => {
        loeseNachladen = erfuellen
      }),
    )

    aufloesen()
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const NAMEN = ['Neu', 'Müller Obst bearbeiten', 'Müller Obst löschen']

    // Der ZWISCHENZUSTAND: Speichern durch, Nachladen laeuft.
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).getAttribute('aria-busy')).toBe('true'),
      )
    }

    loeseNachladen([HUBER, MUELLER])
    for (const name of NAMEN) {
      await waitFor(() =>
        expect(screen.getByRole('button', { name }).hasAttribute('aria-busy')).toBe(false),
      )
    }
  })

  it('meldet die drei Knoepfe auch waehrend eines laufenden Loeschens als beschaeftigt', async () => {
    // `beschaeftigt` ist speichert ODER loescht — ohne diesen Fall waere nur
    // die eine Haelfte gemessen.
    vi.mocked(loescheLieferant).mockReturnValue(new Promise(() => undefined))
    await baueMitListe([HUBER, MUELLER])

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    await screen.findByText('Geschäft „Getränke Huber“ wirklich löschen?')
    fireEvent.click(screen.getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(loescheLieferant).toHaveBeenCalled())

    const neu = screen.getByRole('button', { name: 'Neu' })
    expect(neu.getAttribute('aria-busy')).toBe('true')
    expect(neu.hasAttribute('disabled')).toBe(false)

    fireEvent.click(neu)
    expect(screen.queryByLabelText('Name')).toBeNull()
  })
})

describe('Lieferanten — die Rueckfrage vor dem Loeschen (Spezifikation 3.7)', () => {
  const TITEL = 'Geschäft „Getränke Huber“ wirklich löschen?'

  async function oeffneRueckfrage() {
    await baueMitListe([HUBER])
    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    return screen.findByRole('dialog', { name: TITEL })
  }

  it('stellt „Abbrechen“ an die erste Stelle', async () => {
    // showModal() fokussiert das erste fokussierbare Element; jsdom baut das
    // nicht nach. Geprueft wird deshalb die Reihenfolge, der Browser den Fokus.
    const dialog = await oeffneRueckfrage()
    const knoepfe = within(dialog).getAllByRole('button')
    expect(knoepfe.map((k) => k.textContent)).toEqual(['Abbrechen', 'Löschen'])
  })

  it('nennt die Folge und den Endgueltig-Satz, und nur hier ist der Knopf rot', async () => {
    const dialog = await oeffneRueckfrage()
    expect(
      within(dialog).getByText('Das Geschäft verschwindet aus der Liste und aus der Auswahl beim Einkauf.'),
    ).toBeDefined()
    expect(within(dialog).getByText('Das lässt sich nicht rückgängig machen.')).toBeDefined()
    expect(within(dialog).getByRole('button', { name: 'Löschen' }).className).toContain(
      'bg-gefahr',
    )
  })

  it('ruft beim Abbrechen nichts und beim Bestaetigen genau einmal', async () => {
    const dialog = await oeffneRueckfrage()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: TITEL })).toBeNull())
    expect(loescheLieferant).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Getränke Huber löschen' }))
    const zweiter = await screen.findByRole('dialog', { name: TITEL })
    fireEvent.click(within(zweiter).getByRole('button', { name: 'Löschen' }))
    await waitFor(() => expect(ladeLieferanten).toHaveBeenCalledTimes(2))
    expect(loescheLieferant).toHaveBeenCalledTimes(1)
  })

  it('zeigt die Zeilenknoepfe mit ihrem Symbol, der Name bleibt das Wort', async () => {
    await baueMitListe([HUBER])
    const symbol = (name: string) =>
      screen.getByRole('button', { name }).querySelector('svg')?.getAttribute('data-symbol')
    expect(symbol('Getränke Huber bearbeiten')).toBe('bearbeiten')
    expect(symbol('Getränke Huber löschen')).toBe('loeschen')
  })
})

describe('Lieferanten — kompakte Zeile am Telefon (Spez 3.99)', () => {
  it('klappt je Zeile Einzelheiten und Knöpfe auf', async () => {
    await baueMitListe([HUBER, { ...HUBER, id: 'l2', name: 'Aldi' }])
    pruefeZeilenschalter(2)
  })
  it('zeigt „Aktiv: Nein“ und „Kontakt: keine Angabe“ auch zugeklappt', async () => {
    await baueMitListe([HUBER, MUELLER])
    const rollen = (name: string) => telefonrollen(screen.getByRole('cell', { name }).closest('tr'))
    expect(rollen('Getränke Huber')).toEqual(['Name', 'Kontakt unter', 'Aktiv mehr', 'Aktionen'])
    expect(rollen('Müller Obst')).toEqual(['Name', 'Kontakt unter benannt', 'Aktiv unter benannt', 'Aktionen'])
  })
})
