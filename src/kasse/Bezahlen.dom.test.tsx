import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { AppError } from '../lib/errors'
import { Bezahlen } from './Bezahlen'
import type { Auftrag } from './typen'

/**
 * Geprueft wird der Baustein, nicht die Seite: `versuch` kommt als Prop herein
 * (Entwurf, „Architektur“). Die Saetze des Entwurfs stehen hier als LITERALE
 * und nicht als Import aus saetze.ts — ein Test, der die Konstante importiert,
 * prueft nur, dass sie sich selbst gleicht.
 *
 * NIE ueber die ROLLE abfragen, immer ueber den TEXT: Dieser Dialog haelt zwei
 * Elemente mit role="status" („Es fehlen …“ und der Buchungssatz) und zwei mit
 * role="alert" (der Fehlerkasten des `Hinweis`, dessen `dringend` bei
 * art="fehler" von selbst greift, und der Satz unter dem Geldfeld). Eine
 * Rollenabfrage ohne Namen waere hier mehrdeutig. Zuerst den Text suchen, dann
 * am gefundenen Element die Rolle nachlesen.
 *
 * Die Betraege werden mit `\s` verglichen: `formatCent` setzt vor das
 * Eurozeichen U+202F, kein gewoehnliches Leerzeichen.
 */

const AUFTRAG: Auftrag = {
  bonId: '11111111-1111-4111-8111-111111111111',
  positionen: [{ artikelId: 'a-pils', menge: 2 }],
  kassiertAm: '2026-09-06T15:00:00.000Z',
  preislisteId: 'p-standard',
  erwarteteSummeCent: 850,
}

const NETZFEHLER = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
  klasse: 'netz',
})

/** Der echte Wortlaut von SK014 aus 20260903100000_rpc_kassieren.sql. */
const LEERER_BON = new AppError('Der Bon enthält keine Positionen.', {
  klasse: 'dauerhaft',
  code: 'SK014',
})

const LAEUFT = { status: 'laeuft', auftrag: AUFTRAG, gegebenCent: null } as const
const OHNE_ANTWORT = {
  status: 'ohneAntwort',
  auftrag: AUFTRAG,
  gegebenCent: null,
  fehler: NETZFEHLER,
} as const

type BezahlenProps = ComponentProps<typeof Bezahlen>

/**
 * Props als Teilmenge statt als Stellungsparameter (Abweichung vom Plan, im
 * Bericht begruendet): Drei Faelle rendern denselben Baum mit EINEM anderen
 * Prop neu — Fall 7b `wiederholtImDialog`, Fall 9 `offen`, Fall 6 `versuch`.
 * Zwei getrennte `render()` in einem Fall gingen nicht, weil `cleanup` erst
 * nach dem Fall laeuft und die naechste Abfrage dann zwei Baeume faende.
 */
function baue(props: Partial<BezahlenProps> = {}) {
  const onBuchen = vi.fn()
  const onErneutSenden = vi.fn()
  const onZurueck = vi.fn()

  const markup = (weitere: Partial<BezahlenProps> = {}) => (
    <Bezahlen
      offen
      summeCent={850}
      versuch={{ status: 'ruhe' }}
      wiederholtImDialog={false}
      onBuchen={onBuchen}
      onErneutSenden={onErneutSenden}
      onZurueck={onZurueck}
      {...props}
      {...weitere}
    />
  )

  return { ...render(markup()), markup, onBuchen, onErneutSenden, onZurueck }
}

function knopf(name: string | RegExp): HTMLButtonElement {
  return screen.getByRole('button', { name }) as HTMLButtonElement
}

function feld(): HTMLInputElement {
  return screen.getByLabelText('Gegeben') as HTMLInputElement
}

function formular(): HTMLFormElement {
  const gefunden = screen.getByRole('dialog').querySelector('form')
  if (gefunden === null) throw new Error('Kein Formular im Dialog gefunden')
  return gefunden
}

describe('Bezahlen', () => {
  it('stellt „Gegeben“ am Telefon quer neben die Vorschlaege (Spez 3.105)', () => {
    baue()
    // jsdom rechnet kein Layout: Beide stehen in demselben Raster.
    const raster = feld().closest('.quer\\:grid-cols-2')
    expect(raster?.contains(knopf(/10,00\s€/))).toBe(true)
  })

  it('zeigt fuenf Vorschlaege und uebernimmt einen samt Rueckgeld', () => {
    baue()

    // gegebenVorschlaege(850) = [850, 900, 1000, 2000, 5000].
    for (const muster of [/8,50\s€/, /9,00\s€/, /10,00\s€/, /20,00\s€/, /50,00\s€/]) {
      expect(knopf(muster)).toBeDefined()
    }

    fireEvent.click(knopf(/10,00\s€/))

    // centAlsDezimal und nicht formatCent: Das Feld muss parsbar bleiben.
    expect(feld().value).toBe('10,00')
    expect(screen.getByText('Rückgeld').textContent).toMatch(/^Rückgeld\s1,50\s€$/)
  })

  it('bucht mit leerem Feld ohne gegebenen Betrag', () => {
    const { onBuchen } = baue()

    fireEvent.click(knopf('Buchen'))

    expect(onBuchen).toHaveBeenCalledTimes(1)
    expect(onBuchen).toHaveBeenCalledWith(null)
  })

  it('liest den getippten Betrag beim Absenden, nicht erst beim Verlassen', () => {
    const { onBuchen } = baue()

    // Ohne blur: Enter im Feld bucht, bevor das Feld verlassen wird.
    fireEvent.change(feld(), { target: { value: '10,00' } })
    fireEvent.click(knopf('Buchen'))

    expect(onBuchen).toHaveBeenCalledTimes(1)
    expect(onBuchen).toHaveBeenCalledWith(1000)
  })

  it('sperrt Buchen, solange der gegebene Betrag nicht reicht', () => {
    const { onBuchen } = baue()

    fireEvent.change(feld(), { target: { value: '5,00' } })

    const buchen = knopf('Buchen')
    expect(buchen.getAttribute('aria-disabled')).toBe('true')

    const grundId = buchen.getAttribute('aria-describedby')
    expect(grundId).not.toBeNull()
    const grund = document.getElementById(grundId ?? '')
    expect(grund?.getAttribute('role')).toBe('status')
    expect(grund?.textContent).toMatch(/^Es fehlen\s3,50\s€$/)

    expect(screen.queryByText('Rückgeld')).toBeNull()

    fireEvent.click(buchen)
    expect(onBuchen).not.toHaveBeenCalled()

    // Die zweite Wache: aria-disabled allein verhindert kein Absenden per
    // Enter, also traegt auch onSubmit dieselbe Bedingung.
    fireEvent.submit(formular())
    expect(onBuchen).not.toHaveBeenCalled()
  })

  it('meldet unlesbare und negative Eingaben, statt sie zu buchen', () => {
    const { onBuchen } = baue()

    fireEvent.change(feld(), { target: { value: 'drei' } })
    fireEvent.click(knopf('Buchen'))
    expect(screen.getByText('Bitte einen Betrag wie 3,50 eingeben.').getAttribute('role')).toBe('alert')
    expect(onBuchen).not.toHaveBeenCalled()

    // Ein negativer Betrag ist lesbar im Sinne von parseEuroZuCent und
    // trotzdem keine gueltige Eingabe.
    fireEvent.change(feld(), { target: { value: '-1' } })
    fireEvent.click(knopf('Buchen'))
    expect(screen.getByText('Bitte einen Betrag wie 3,50 eingeben.').getAttribute('role')).toBe('alert')
    expect(onBuchen).not.toHaveBeenCalled()
  })

  it('friert den Dialog ein, waehrend die Buchung laeuft', () => {
    const { onBuchen, markup, rerender } = baue({ versuch: LAEUFT })

    expect(feld().disabled).toBe(true)
    expect(knopf('Zurück').disabled).toBe(true)

    const buchen = knopf('Buchen')
    expect(buchen.getAttribute('aria-busy')).toBe('true')

    // Vorschlaege: aria-disabled mit Wache statt disabled — sie behalten nach
    // ihrer eigenen Handlung den Fokus.
    const vorschlag = knopf(/10,00\s€/)
    expect(vorschlag.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(vorschlag)
    expect(feld().value).toBe('')

    expect(screen.getByText('Der Bon wird gebucht …').getAttribute('role')).toBe('status')

    fireEvent.click(buchen)
    expect(onBuchen).not.toHaveBeenCalled()

    // aria-busy erst „an“, dann „aus“: Nach dem Lauf steht das Attribut GAR
    // NICHT mehr im Baum, nicht als aria-busy="false".
    rerender(markup({ versuch: { status: 'ruhe' } }))
    expect(knopf('Buchen').getAttribute('aria-busy')).toBeNull()
  })

  it('zeigt bei ausbleibender Antwort genau einen Wiederholungsknopf', () => {
    const { onErneutSenden, onZurueck } = baue({ versuch: OHNE_ANTWORT })

    expect(screen.getByText('Keine Antwort vom Server')).toBeDefined()
    expect(
      screen.getByText(
        'Der Bon wurde abgeschickt, es kam aber keine Antwort. Bitte erneut senden, es wird nichts doppelt gebucht.',
      ),
    ).toBeDefined()

    // Genau einer: Zwei gleich beschriftete Knoepfe waeren am Tresen die
    // Frage, welcher jetzt gilt.
    const erneut = screen.getAllByRole('button', { name: 'Bon erneut senden' })
    expect(erneut).toHaveLength(1)
    fireEvent.click(erneut[0] as HTMLElement)
    expect(onErneutSenden).toHaveBeenCalledTimes(1)

    // Der Auftrag ist eingefroren: Enter darf keinen neuen erzeugen.
    expect(knopf('Buchen').getAttribute('aria-disabled')).toBe('true')
    expect(feld().disabled).toBe(true)

    const zurueck = knopf('Zurück')
    expect(zurueck.disabled).toBe(false)
    fireEvent.click(zurueck)
    expect(onZurueck).toHaveBeenCalledTimes(1)
  })

  it('laesst den Wiederholungskasten stehen, wenn die Wiederholung von hier kam', () => {
    // Ruling R154: Ohne das verschwaende genau der Knopf, den die Bedienerin
    // eben gedrueckt hat, aus dem offenen modalen Dialog.
    const { onErneutSenden, markup, rerender } = baue({
      versuch: LAEUFT,
      wiederholtImDialog: true,
    })

    expect(screen.getByText('Keine Antwort vom Server')).toBeDefined()
    const erneut = knopf('Bon erneut senden')
    expect(erneut.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(erneut)
    expect(onErneutSenden).not.toHaveBeenCalled()

    // Kam die Wiederholung NICHT von hier, gehoert der Kasten waehrend des
    // Laufs weg — dort steht der Fokus nicht auf ihm.
    rerender(markup({ wiederholtImDialog: false }))
    expect(screen.queryByText('Keine Antwort vom Server')).toBeNull()
  })

  it('zeigt eine Ablehnung und laesst Buchen frei', () => {
    const { onBuchen } = baue({ versuch: { status: 'abgelehnt', fehler: LEERER_BON } })

    expect(screen.getByText('Buchung abgelehnt')).toBeDefined()
    expect(screen.getByText('Der Bon enthält keine Positionen.')).toBeDefined()

    // Abgelehnt heisst entschieden: Der naechste Versuch ist erlaubt.
    const buchen = knopf('Buchen')
    expect(buchen.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(buchen)
    expect(onBuchen).toHaveBeenCalledWith(null)
  })

  it('leert das Feld bei jedem Oeffnen', () => {
    const { markup, rerender } = baue()

    fireEvent.change(feld(), { target: { value: '5,00' } })
    expect(feld().value).toBe('5,00')

    rerender(markup({ offen: false }))
    rerender(markup({ offen: true }))

    expect(feld().value).toBe('')
  })

  it('Kasse bleibt ohne Eingabetastenhinweis', () => {
    // Waechter fuer Spez 3.50: Die Kasse bekommt weder Hinweis noch Handler.
    // Enter in „Gegeben“ bleibt die implizite Uebermittlung wie bisher.
    baue()

    expect(feld().hasAttribute('enterkeyhint')).toBe(false)
    expect(fireEvent.keyDown(feld(), { key: 'Enter' })).toBe(true)
  })

  it('schickt das Formular ohne die Pruefblase des Browsers ab', () => {
    baue()

    expect(formular().hasAttribute('novalidate')).toBe(true)
  })

  it('traegt an allen vier Schaltflaechen die Klasse fuer das Kassen-Beruehrungsziel', () => {
    // Zugesichert wird die KLASSE am Element, nicht die Hoehe am Geraet: jsdom
    // rechnet kein Layout. Dass `min-h-touch-kasse` das feste `min-h-touch` des
    // Knopfes schlaegt, entscheidet die Reihenfolge im erzeugten CSS und ist
    // hier nicht messbar.
    //
    // Mit `ohneAntwort` gebaut, damit ALLE VIER Knopfstellen in EINEM Baum
    // stehen. Der Wiederholungsknopf im Fehlerkasten erscheint sonst nie — und
    // genau er war der eine ohne die Klasse, waehrend der Fallname „an allen
    // Schaltflaechen“ versprach, ihn zu messen.
    baue({ versuch: OHNE_ANTWORT })

    const vorschlag = knopf(/10,00\s€/)
    expect(vorschlag.className).toContain('min-h-touch-kasse')
    expect(vorschlag.className).toContain('touch-manipulation')
    expect(knopf('Bon erneut senden').className).toContain('min-h-touch-kasse')
    expect(knopf('Zurück').className).toContain('min-h-touch-kasse')
    expect(knopf('Buchen').className).toContain('min-h-touch-kasse')
  })

  it('zeigt an „Zurück“ und „Bon erneut senden“ ihr Symbol, an „Buchen“ und den Vorschlaegen keins', () => {
    // Spezifikation 3.7: wiederkehrende Handlungen tragen ein festes Symbol,
    // Hauptwege mit eigenem Wort und Betragsvorschlaege nicht.
    baue({ versuch: OHNE_ANTWORT })
    expect(knopf('Zurück').querySelector('svg[data-symbol="zurueck"]')).not.toBeNull()
    expect(knopf('Bon erneut senden').querySelector('svg[data-symbol="erneut"]')).not.toBeNull()
    expect(knopf('Buchen').querySelector('svg')).toBeNull()
    expect(knopf(/10,00\s€/).querySelector('svg')).toBeNull()
  })

  it('stellt „Zurueck“ und „Buchen“ in ein Raster mit zwei gleichen Spalten', () => {
    // Dasselbe Paar wie „Verwerfen“/„Kassieren“ im Bonbereich, dieselbe
    // Nutzerentscheidung vom 18.09.2026 (Begruendung dort): zwei
    // Rasterspalten statt flex-1. Die Betragsvorschlaege darueber sind kein
    // Paar, stehen seit 3.94 aber ebenfalls in gleich breiten Spalten, so
    // vielen, wie in den Dialog passen.
    baue()
    const zeile = knopf('Zurück').parentElement
    expect(zeile).not.toBeNull()
    expect(zeile).toBe(knopf('Buchen').parentElement)
    expect(zeile?.className).toMatch(/(^|\s)grid(\s|$)/)
    expect(zeile?.className).toMatch(/(^|\s)grid-cols-paar(\s|$)/)
    expect(knopf('Buchen').className).not.toContain('flex-1')
    expect(knopf(/10,00\s€/).parentElement?.className).toMatch(/(^|\s)grid-cols-\[repeat\(auto-fit,/)
  })

  it('traegt am Eingabefeld „Gegeben“ das Kassen-Beruehrungsziel', () => {
    // Das Feld ist keine Schaltflaeche und faellt deshalb nicht unter den Fall
    // darueber — ein Beruehrungsziel ist es trotzdem, und der Entwurf verlangt
    // das groessere fuer den ganzen Tresen. Bis der Baustein ein className
    // annahm, stand es als einziges Bedienelement des Dialogs bei 44 px.
    baue()

    expect(screen.getByLabelText('Gegeben').className).toContain('min-h-touch-kasse')
  })

  it('gibt den Fokus an „Buchen“, wenn das Feld ihn beim Buchen verliert', () => {
    // AM GERAET GEMESSEN (Handabnahme 07.09.2026, Chrome): Enter im Feld
    // „Gegeben“ bucht, und dasselbe Feld wird dabei `disabled` — der Fokus
    // faellt auf <body>. Der Entwurf verspricht an dieser Stelle „der Fokus
    // landet nie auf body“, und die Seite kann ihn hier auch nicht auffangen:
    // Sie sieht das Feld nicht.
    //
    // „Buchen“ ist der richtige Anker: Der Knopf bleibt im Baum, traegt
    // `aria-busy` und sagt damit an, dass etwas laeuft (R84/R87) — dasselbe
    // Muster, das R154 drei Zeilen weiter oben fuer den Wiederholungsknopf
    // nennt.
    const { markup, rerender } = baue()
    const eingabe = feld()
    eingabe.focus()
    expect(document.activeElement).toBe(eingabe)

    rerender(markup({ versuch: LAEUFT }))

    expect(eingabe.disabled).toBe(true)
    expect(document.activeElement).toBe(knopf('Buchen'))
  })

  it('laesst den Fokus auf „Bon erneut senden“, wenn die Wiederholung von dort kam', () => {
    // DIE GEGENPROBE zum Fall darueber: Der Effekt fasst nur einen TOTEN Fokus
    // an. „Bon erneut senden“ traegt waehrend der Wiederholung `aria-busy`,
    // aber weder `disabled` noch `aria-disabled` — er nimmt weiter an, und der
    // Fokus gehoert dort hin (R154). Ohne diese Wache zoege der Effekt ihn auf
    // „Buchen“, und der eben gedrueckte Knopf verloere ihn.
    const { markup, rerender } = baue({ versuch: OHNE_ANTWORT })
    const wiederholen = knopf('Bon erneut senden')
    wiederholen.focus()

    rerender(markup({ versuch: LAEUFT, wiederholtImDialog: true }))

    expect(document.activeElement).toBe(knopf('Bon erneut senden'))
  })

  it('legt sein Veto gegen das Schliessen ein, solange die Buchung laeuft', () => {
    // ANGEHAENGT und nicht eingeschoben: Die Zeilennummern der Faelle darueber
    // stehen im Bericht neben ihren Mutationen.
    const { container, markup, rerender, onZurueck } = baue({ versuch: LAEUFT })

    // Ein Browser loest bei Escape auf einem modalen <dialog> zuerst 'cancel'
    // aus und schliesst danach selbst, wenn niemand widerspricht. Genau dieses
    // Ereignis schickt der Test los — eine Tastenabfangroutine gaebe es im
    // echten Browser nicht (siehe Dialog.dom.test.tsx).
    const abbrechen = () =>
      container.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }))

    abbrechen()
    expect(onZurueck).not.toHaveBeenCalled()

    // Ausserhalb des Laufs ist `onZurueck` zugleich `onSchliessen` des Dialogs.
    rerender(markup({ versuch: { status: 'ruhe' } }))
    abbrechen()
    expect(onZurueck).toHaveBeenCalledTimes(1)
  })

  it('folgt dem Prop offen und zeigt geschlossen gar nichts', () => {
    // ANGEHAENGT wie Fall 13 und aus demselben Grund.
    //
    // Derselbe blinde Fleck wie bei `schliessbar`, eine Zeile darueber im
    // selben Tag: Ohne diesen Fall bliebe ein festverdrahtetes `offen={true}`
    // am Dialog von jedem Fall unbemerkt.
    const { container, markup, rerender } = baue({ offen: false })

    expect(container.querySelector('dialog')).toBeNull()
    expect(screen.queryByText('Bezahlen')).toBeNull()

    rerender(markup({ offen: true }))
    expect(container.querySelector('dialog')).not.toBeNull()
  })

  it('bucht bei genau der Summe und zeigt Rueckgeld null', () => {
    // Der Grenzfall, den die Oberflaeche selbst anbietet: Der erste Vorschlag
    // IST die Summe. Rueckgeld 0 ist eine Aussage und kein fehlender Wert —
    // deshalb steht die Zeile da, statt zu fehlen.
    const { onBuchen } = baue()

    fireEvent.click(knopf(/8,50\s€/))
    expect(feld().value).toBe('8,50')

    expect(screen.getByText('Rückgeld').textContent).toMatch(/^Rückgeld\s0,00\s€$/)
    expect(screen.queryByText('Es fehlen')).toBeNull()

    const buchen = knopf('Buchen')
    expect(buchen.getAttribute('aria-disabled')).toBeNull()
    fireEvent.click(buchen)
    expect(onBuchen).toHaveBeenCalledWith(850)
  })

  it('nennt den passenden Betrag „Passend“ und meldet den gewaehlten Vorschlag (3.94)', () => {
    baue()
    expect(knopf(/^Passend\s?8,50\s€$/).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getAllByText('Passend')).toHaveLength(1)

    fireEvent.click(knopf(/20,00\s€/))
    expect(knopf(/20,00\s€/).getAttribute('aria-pressed')).toBe('true')
    expect(knopf(/^Passend/).getAttribute('aria-pressed')).toBe('false')

    // Auch ein von Hand getippter Betrag zaehlt: Die Marke folgt dem Feld.
    fireEvent.change(feld(), { target: { value: '10' } })
    expect(knopf(/10,00\s€/).getAttribute('aria-pressed')).toBe('true')
    expect(knopf(/20,00\s€/).getAttribute('aria-pressed')).toBe('false')
  })

  it('haelt Rueckgeld und „Es fehlen“ bei den Knoepfen, damit sie beim Scrollen stehen bleiben', () => {
    baue()
    const leiste = knopf('Buchen').closest('[data-dialog-knoepfe]')
    expect(leiste).not.toBeNull()

    fireEvent.click(knopf(/10,00\s€/))
    expect(leiste?.contains(screen.getByText('Rückgeld'))).toBe(true)

    fireEvent.change(feld(), { target: { value: '5' } })
    expect(leiste?.contains(screen.getByText('Es fehlen'))).toBe(true)
    expect(screen.queryByText('Rückgeld')).toBeNull()
  })

  it.each([
    ['laeuft', LAEUFT, 'Der Bon wird gebucht …'],
    ['ohneAntwort', OHNE_ANTWORT, 'Keine Antwort vom Server'],
    ['abgelehnt', { status: 'abgelehnt', fehler: LEERER_BON } as const, 'Buchung abgelehnt'],
  ])('scrollt bei %s zur Meldung, sonst laege sie hinter der Knopfreihe', (_name, versuch, satz) => {
    // Review vom 22.12.2026: Bei 852x393 und 320x568 entstand die Meldung
    // unter der klebenden Reihe, und nach „Buchen“ stand kein Grund im Bild.
    // jsdom rechnet kein Layout, deshalb ein gesetztes offsetTop.
    const vorher = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', { configurable: true, get: () => 300 })
    try {
      const { markup, rerender } = baue()
      const dialog = screen.getByRole('dialog')
      expect(dialog.scrollTop).toBe(0)
      rerender(markup({ versuch }))
      expect(screen.getByText(satz)).toBeDefined()
      expect(dialog.scrollTop).toBe(284)
    } finally {
      if (vorher !== undefined) Object.defineProperty(HTMLElement.prototype, 'offsetTop', vorher)
    }
  })
})
