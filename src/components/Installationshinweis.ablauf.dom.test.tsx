import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { installationAbfangen } from '../lib/installation'
import { Installationshinweis } from './Installationshinweis'

/**
 * Spezifikation 3.61, der ganze Ablauf mit dem ECHTEN Modul
 * src/lib/installation.ts (ohne Ersatz): Angebot vor dem Rendern, Dialog
 * offen, Ergebnis, installierte App auf dem iPhone. Die Statusregion muss
 * dabei dieselbe bleiben, sonst verschluckt der Screenreader die Ansage.
 */
const SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-A346B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36'
const ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36'
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

function angebotMitOffenerWahl() {
  let waehlen: (ausgang: 'accepted' | 'dismissed') => void = () => {}
  const ereignis = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: () => Promise<void>
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
  }
  ereignis.prompt = vi.fn(async () => {})
  ereignis.userChoice = new Promise((fertig) => {
    waehlen = (outcome) => fertig({ outcome })
  })
  act(() => {
    window.dispatchEvent(ereignis)
  })
  return { waehlen: (ausgang: 'accepted' | 'dismissed') => waehlen(ausgang) }
}

let abmelden: () => void = () => {}

beforeEach(() => {
  abmelden = installationAbfangen(window)
})

afterEach(() => {
  cleanup()
  abmelden()
  Reflect.deleteProperty(navigator, 'standalone')
})

describe('Installationshinweis mit dem echten Stand', () => {
  it('zeigt den Knopf fuer ein Angebot, das vor dem Rendern kam', () => {
    angebotMitOffenerWahl()

    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    expect(screen.getByRole('button', { name: 'Als App installieren' })).toBeTruthy()
  })

  it('behaelt dieselbe Statusregion, waehrend der Dialog offen ist, und sagt das Ergebnis darin an', async () => {
    const { waehlen } = angebotMitOffenerWahl()
    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)
    const region = screen.getByRole('status', { name: 'Installieren' })

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Als App installieren' }))
    })
    expect(region.isConnected).toBe(true)

    await act(async () => {
      waehlen('accepted')
    })
    expect(screen.getByRole('status', { name: 'Installieren' })).toBe(region)
    expect(region.textContent).toBe('Installiert. Die Kasse ist jetzt als App auf diesem Gerät.')
  })

  it('raeumt nach einer Ablehnung im Dialog Knopf und Statusregion ab', async () => {
    const { waehlen } = angebotMitOffenerWahl()
    const { container } = render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)
    expect(screen.getByRole('button', { name: 'Als App installieren' })).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Als App installieren' }))
    })
    await act(async () => {
      waehlen('dismissed')
    })

    expect(container.innerHTML).toBe('')
  })

  // Spezifikation 3.68: Auch ein echtes Angebot des Samsung-Browsers wird
  // nicht als Knopf weitergereicht; seine App scheitert an Play Protect.
  it('reicht in Samsung Internet ein echtes Angebot nicht als Knopf weiter', () => {
    angebotMitOffenerWahl()
    render(<Installationshinweis kennung={SAMSUNG} beruehrungspunkte={5} />)

    expect(screen.queryByRole('button', { name: 'Als App installieren' })).toBeNull()
    expect(screen.getByText('Zum Installieren die Kasse in Chrome öffnen. Im Samsung-Browser kommt dabei eine Warnung von Google.')).toBeTruthy()
  })

  it('laesst den Knopf waehrend des Dialogs stehen, aber gesperrt, damit der Fokus bleibt', async () => {
    angebotMitOffenerWahl()
    render(<Installationshinweis kennung={ANDROID_CHROME} beruehrungspunkte={5} />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Als App installieren' }))
    })

    const knopf = screen.getByRole('button', { name: 'Als App installieren' })
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
  })

  it('zeigt in der installierten App auf dem iPhone nichts', () => {
    abmelden()
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    abmelden = installationAbfangen(window)

    const { container } = render(<Installationshinweis kennung={IPHONE_SAFARI} beruehrungspunkte={5} />)

    expect(container.innerHTML).toBe('')
  })
})
