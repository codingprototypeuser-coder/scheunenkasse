import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installationAbfangen,
  installationAbonnieren,
  installationsstand,
  installieren,
  laeuftAlsApp,
  useInstallation,
} from './installation'

/**
 * Spezifikation 3.61: Das Angebot des Browsers (`beforeinstallprompt`) wird
 * vor dem Laden der App abgefangen und gehalten. jsdom kennt das Ereignis
 * nicht; es wird hier als gewoehnliches Event mit den beiden Feldern gebaut,
 * die Chrome anhaengt.
 */
function angebotSenden(ausgang: 'accepted' | 'dismissed' = 'accepted', fehler?: Error) {
  const ereignis = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
    prompt: ReturnType<typeof vi.fn<() => Promise<void>>>
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
  }
  ereignis.prompt = vi.fn<() => Promise<void>>(async () => {
    if (fehler) throw fehler
  })
  ereignis.userChoice = Promise.resolve({ outcome: ausgang })
  window.dispatchEvent(ereignis)
  return ereignis
}

let abmelden: () => void

beforeEach(() => {
  abmelden = installationAbfangen(window)
})

afterEach(() => {
  abmelden()
  vi.restoreAllMocks()
})

describe('installation', () => {
  it('nimmt ein Angebot an, das vor dem ersten Lesen kam', () => {
    const ereignis = angebotSenden()

    expect(ereignis.defaultPrevented).toBe(true)
    expect(installationsstand().angebot).toBe(true)
    expect(installationsstand().ergebnis).toBeNull()
  })

  it('meldet angenommen und verbraucht das Angebot', async () => {
    const ereignis = angebotSenden('accepted')

    await installieren()

    expect(ereignis.prompt).toHaveBeenCalledTimes(1)
    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: 'angenommen' })
  })

  it('meldet abgelehnt', async () => {
    angebotSenden('dismissed')

    await installieren()

    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: 'abgelehnt' })
  })

  it('meldet fehler und warnt, wenn der Dialog nicht aufgeht', async () => {
    const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {})
    angebotSenden('accepted', new Error('kaputt'))

    await installieren()

    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: 'fehler' })
    expect(warnung).toHaveBeenCalledTimes(1)
  })

  it('zeigt nach Ablehnung ein neues Angebot wieder an', async () => {
    angebotSenden('dismissed')
    await installieren()

    angebotSenden()

    expect(installationsstand()).toMatchObject({ angebot: true, ergebnis: null })
  })

  it('ruft prompt je Angebot nur einmal, auch bei doppeltem Tipp', async () => {
    const ereignis = angebotSenden()

    await Promise.all([installieren(), installieren()])

    expect(ereignis.prompt).toHaveBeenCalledTimes(1)
  })

  it('tut ohne Angebot nichts', async () => {
    await installieren()

    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: null })
  })

  it('setzt angenommen, wenn der Browser appinstalled meldet', () => {
    angebotSenden()

    window.dispatchEvent(new Event('appinstalled'))

    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: 'angenommen' })
  })

  it('benachrichtigt Abonnenten bei jedem Wechsel und haelt die Referenz sonst stabil', async () => {
    const rueckruf = vi.fn()
    const abbestellen = installationAbonnieren(rueckruf)
    const vorher = installationsstand()

    expect(installationsstand()).toBe(vorher)
    angebotSenden()
    await installieren()

    expect(rueckruf).toHaveBeenCalled()
    expect(installationsstand()).not.toBe(vorher)
    abbestellen()
  })

  it('beginnt nach erneutem Abfangen ohne Angebot', () => {
    angebotSenden()
    abmelden()

    abmelden = installationAbfangen(window)

    expect(installationsstand()).toMatchObject({ angebot: false, ergebnis: null })
  })

  it('liefert den Stand an React und rendert bei einem Angebot neu', () => {
    const { result } = renderHook(() => useInstallation())
    expect(result.current.angebot).toBe(false)

    act(() => {
      angebotSenden()
    })

    expect(result.current.angebot).toBe(true)
  })
})

describe('laeuftAlsApp', () => {
  const fenster = (standalone: boolean, iosStandalone?: boolean) =>
    ({
      matchMedia: (abfrage: string) => ({ matches: standalone && abfrage === '(display-mode: standalone)' }),
      navigator: iosStandalone === undefined ? {} : { standalone: iosStandalone },
    }) as unknown as Window

  it('erkennt display-mode standalone', () => {
    expect(laeuftAlsApp(fenster(true))).toBe(true)
  })

  it('erkennt die Web-App auf dem iPhone an navigator.standalone', () => {
    expect(laeuftAlsApp(fenster(false, true))).toBe(true)
  })

  it('meldet im Browser false', () => {
    expect(laeuftAlsApp(fenster(false, false))).toBe(false)
  })

  it('meldet false, wenn matchMedia fehlt', () => {
    expect(laeuftAlsApp({ navigator: {} } as unknown as Window)).toBe(false)
  })
})
