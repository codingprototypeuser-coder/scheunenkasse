import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Installationsstand } from '../lib/installation'
import { Installationshinweis } from './Installationshinweis'

/**
 * Spezifikation 3.61: Was der Hinweis je Lage zeigt. Der Stand kommt aus
 * src/lib/installation.ts und ist hier ersetzt; die Geraeteerkennung ist
 * die echte (src/lib/installationsweg.ts), gefuettert mit echten Kennungen.
 */
const steuerung = vi.hoisted(() => ({
  stand: { angebot: false, ergebnis: null, alsApp: false, dialogOffen: false } as Installationsstand,
  installieren: vi.fn<() => Promise<void>>(async () => {}),
}))

vi.mock('../lib/installation', () => ({
  useInstallation: () => steuerung.stand,
  installieren: steuerung.installieren,
}))

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-A346B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'

const SATZ_KNOPF = 'Dann öffnet sich die Kasse ohne Adresszeile.'
const SATZ_IPHONE =
  'Auf dem iPhone: „Teilen“ tippen, dann „Zum Home-Bildschirm“.'
const SATZ_IPHONE_ANDERER = 'Zum Installieren die Kasse auf dem iPhone in Safari öffnen.'
const SATZ_SAMSUNG = 'Zum Installieren die Kasse in Chrome öffnen. Im Samsung-Browser kommt dabei eine Warnung von Google.'
const SATZ_ERFOLG = 'Installiert. Die Kasse ist jetzt als App auf diesem Gerät.'
const SATZ_FEHLER = 'Installieren hat nicht geklappt. Im Menü des Browsers geht es auch.'

function stand(teil: Partial<Installationsstand>) {
  steuerung.stand = { angebot: false, ergebnis: null, alsApp: false, dialogOffen: false, ...teil }
}

beforeEach(() => {
  stand({})
  steuerung.installieren.mockClear()
})

afterEach(cleanup)

describe('Installationshinweis', () => {
  it('zeigt in der installierten App nichts, auch wenn ein Angebot vorliegt', () => {
    stand({ alsApp: true, angebot: true })

    const { container } = render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(container.innerHTML).toBe('')
  })

  it('zeigt den Knopf bei einem Angebot und oeffnet damit den Dialog', () => {
    stand({ angebot: true })

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)
    fireEvent.click(screen.getByRole('button', { name: 'Als App installieren' }))

    expect(screen.getByText(SATZ_KNOPF)).toBeTruthy()
    expect(steuerung.installieren).toHaveBeenCalledTimes(1)
  })

  it('zeigt nach Annahme den Erfolgssatz in der Statusregion und keinen Knopf', () => {
    stand({ ergebnis: 'angenommen' })

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(screen.getByRole('status', { name: 'Installieren' }).textContent).toBe(SATZ_ERFOLG)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('zeigt bei einem Fehler den Weg ueber das Menue', () => {
    stand({ ergebnis: 'fehler' })

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(screen.getByRole('status', { name: 'Installieren' }).textContent).toBe(SATZ_FEHLER)
  })

  it('haelt die Statusregion schon vor dem Tipp bereit, damit die Ansage nicht verschluckt wird', () => {
    stand({ angebot: true })

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(screen.getByRole('status', { name: 'Installieren' }).textContent).toBe('')
  })

  it('zeigt auf dem iPhone in Safari die Schritte ueber Teilen', () => {
    render(<Installationshinweis kennung={IPHONE_SAFARI} beruehrungspunkte={5} />)

    expect(screen.getByText(SATZ_IPHONE)).toBeTruthy()
  })

  it('schickt auf dem iPhone aus einem anderen Browser nach Safari', () => {
    render(<Installationshinweis kennung={IPHONE_CHROME} beruehrungspunkte={5} />)

    expect(screen.getByText(SATZ_IPHONE_ANDERER)).toBeTruthy()
  })

  it('schickt aus Samsung Internet ohne Angebot nach Chrome', () => {
    render(<Installationshinweis kennung={SAMSUNG} beruehrungspunkte={5} />)

    expect(screen.getByText(SATZ_SAMSUNG)).toBeTruthy()
  })

  // Spezifikation 3.68: Samsungs eigene App scheitert an Play Protect.
  it('schickt aus Samsung Internet auch mit Angebot nach Chrome, ohne Knopf', () => {
    stand({ angebot: true })

    render(<Installationshinweis kennung={SAMSUNG} beruehrungspunkte={5} />)

    expect(screen.getByText(SATZ_SAMSUNG)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Als App installieren' })).toBeNull()
  })

  it('meldet in Samsung Internet eine gelungene Installation statt nach Chrome zu schicken', () => {
    // appinstalled feuert auch, wenn Samsungs eigenes Symbol es geschafft hat.
    stand({ ergebnis: 'angenommen' })

    render(<Installationshinweis kennung={SAMSUNG} beruehrungspunkte={5} />)

    expect(screen.getByRole('status', { name: 'Installieren' }).textContent).toBe(SATZ_ERFOLG)
    expect(screen.queryByText(SATZ_SAMSUNG)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Als App installieren' })).toBeNull()
  })

  it('schickt aus Samsung Internet auch nach Ablehnung oder Fehler nach Chrome', () => {
    for (const ergebnis of ['abgelehnt', 'fehler'] as const) {
      stand({ ergebnis })
      render(<Installationshinweis kennung={SAMSUNG} beruehrungspunkte={5} />)
      expect(screen.getByText(SATZ_SAMSUNG)).toBeTruthy()
      cleanup()
    }
  })

  it('zeigt in Chrome ohne Angebot nichts', () => {
    const { container } = render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(container.innerHTML).toBe('')
  })

  // Scharf gestellt (03.12.2026): Der fruehere Fall „abgelehnt, sonst nichts“
  // war auch ohne jede Behandlung von „abgelehnt“ leer, wie „kein Angebot“.
  // Hier stuende ohne die Behandlung der Knopf da.
  it('zeigt nach einer Ablehnung keinen Knopf, auch wenn noch ein Angebot im Stand steht', () => {
    stand({ ergebnis: 'abgelehnt', angebot: true })

    const { container } = render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(container.innerHTML).toBe('')
  })

  it('setzt keinen seiner Saetze als Alarm', () => {
    stand({ ergebnis: 'fehler' })

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Installationshinweis: Fokus nach dem Dialog', () => {
  // Der Knopf verschwindet bei jedem Ausgang des Dialogs, waehrend er den
  // Fokus hat. Ohne Weitergabe fiele der Fokus auf <body>, und der naechste
  // Tab begaenne oben auf der Seite.
  function mitNachfolger() {
    return render(
      <>
        <Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />
        <a href="/weiter">Weiter</a>
      </>,
    )
  }

  it.each(['abgelehnt', 'angenommen', 'fehler'] as const)(
    'gibt ihn nach „%s“ an das naechste bedienbare Element weiter',
    (ergebnis) => {
      stand({ angebot: true })
      const { rerender } = mitNachfolger()
      const knopf = screen.getByRole('button', { name: 'Als App installieren' })
      knopf.focus()
      fireEvent.click(knopf)

      stand({ angebot: false, ergebnis })
      rerender(
        <>
          <Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />
          <a href="/weiter">Weiter</a>
        </>,
      )

      expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Weiter' }))
    },
  )

  it('laesst den Fokus, wo er ist, wenn die Person inzwischen woanders steht', () => {
    stand({ angebot: true })
    const { rerender } = render(
      <>
        <input aria-label="Woanders" />
        <Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />
        <a href="/weiter">Weiter</a>
      </>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Als App installieren' }))
    const woanders = screen.getByLabelText('Woanders')
    woanders.focus()

    stand({ angebot: false, ergebnis: 'abgelehnt' })
    rerender(
      <>
        <input aria-label="Woanders" />
        <Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />
        <a href="/weiter">Weiter</a>
      </>,
    )

    expect(document.activeElement).toBe(woanders)
  })
})
