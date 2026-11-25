import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLiveBestand, type Bestandsmengen, type LiveBestandHandler } from './useLiveBestand'

const PILS = 'pils'
const WASSER = 'wasser'

/**
 * Ein nachgebildetes Abo: haelt den Handler fest, den der Hook uebergibt, und
 * zaehlt das Abmelden. Das Nachladen ist ein Promise, das der Test von aussen
 * aufloest, damit Ereignisse WAEHREND des Nachladens messbar sind.
 */
function aufbau() {
  let handler: LiveBestandHandler | null = null
  const abmelden = vi.fn()
  const abonnieren = vi.fn((h: LiveBestandHandler) => {
    handler = h
    return abmelden
  })
  const offene: Array<(m: Bestandsmengen) => void> = []
  const ladeMengen = vi.fn(
    () =>
      new Promise<Bestandsmengen>((resolve) => {
        offene.push(resolve)
      }),
  )
  return {
    abonnieren,
    abmelden,
    ladeMengen,
    h: () => {
      if (handler === null) throw new Error('kein Abo')
      return handler
    },
    antworte: async (mengen: Bestandsmengen) => {
      const resolve = offene.shift()
      if (resolve === undefined) throw new Error('kein offenes Nachladen')
      await act(async () => {
        resolve(mengen)
        await Promise.resolve()
      })
    },
  }
}

function starte(a: ReturnType<typeof aufbau>, basis: unknown = 1) {
  return renderHook(
    ({ b }) => useLiveBestand(a.abonnieren, a.ladeMengen, ['client'], b),
    { initialProps: { b: basis } },
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useLiveBestand', () => {
  it('ueberschreibt mit dem Absolutwert und addiert nie auf', () => {
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiMenge(PILS, 5))
    act(() => a.h().beiMenge(PILS, 3))

    expect(result.current.get(PILS)).toBe(3)
  })

  it('laedt beim Verbinden einmal nach und uebernimmt den Stand', async () => {
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiVerbunden())
    expect(a.ladeMengen).toHaveBeenCalledTimes(1)
    await a.antworte(new Map([[PILS, 12], [WASSER, 4]]))

    expect(result.current.get(PILS)).toBe(12)
    expect(result.current.get(WASSER)).toBe(4)
  })

  it('laedt nach einer Unterbrechung beim Wiederverbinden erneut', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiVerbunden())
    await a.antworte(new Map([[PILS, 12]]))
    act(() => a.h().beiAusfall('CHANNEL_ERROR'))
    act(() => a.h().beiAusfall('CHANNEL_ERROR'))
    act(() => a.h().beiVerbunden())

    expect(a.ladeMengen).toHaveBeenCalledTimes(2)
    await a.antworte(new Map([[PILS, 7]]))
    expect(result.current.get(PILS)).toBe(7)
    // Eine Warnung je Ausfall, nicht je Wiederholung.
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('laesst ein Ereignis gelten, das waehrend des Nachladens eintraf', async () => {
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiVerbunden())
    act(() => a.h().beiMenge(PILS, 2))
    await a.antworte(new Map([[PILS, 3], [WASSER, 9]]))

    expect(result.current.get(PILS)).toBe(2)
    expect(result.current.get(WASSER)).toBe(9)
  })

  it('verwirft den eigenen Stand, wenn ohne Verbindung frische Seitendaten kommen', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiMenge(PILS, 2))
    act(() => a.h().beiAusfall('TIMED_OUT'))
    rerender({ b: 2 })

    expect(result.current.size).toBe(0)
    expect(warn).toHaveBeenCalled()
  })

  it('behaelt den eigenen Stand bei neuen Seitendaten, solange verbunden', async () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiVerbunden())
    await a.antworte(new Map())
    act(() => a.h().beiMenge(PILS, 2))
    rerender({ b: 2 })

    expect(result.current.get(PILS)).toBe(2)
  })

  it('meldet das Abo beim Verlassen ab und nimmt danach nichts mehr an', () => {
    const a = aufbau()
    const { unmount } = starte(a)
    const handler = a.h()

    unmount()

    expect(a.abmelden).toHaveBeenCalledTimes(1)
    // Ein spaetes Ereignis nach dem Abmelden wirft nicht.
    expect(() => handler.beiMenge(PILS, 1)).not.toThrow()
  })

  it('bleibt benutzbar, wenn das Abo schon beim Anlegen scheitert', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const abonnieren = vi.fn(() => {
      throw new Error('kein Kanal')
    })
    const { result, unmount } = renderHook(() =>
      useLiveBestand(abonnieren, () => Promise.resolve(new Map()), ['client'], 1),
    )

    expect(result.current.size).toBe(0)
    expect(warn).toHaveBeenCalled()
    expect(() => unmount()).not.toThrow()
  })

  it('warnt, wenn das Nachladen scheitert, und behaelt den Stand', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let handler: LiveBestandHandler | null = null
    const { result } = renderHook(() =>
      useLiveBestand(
        (h) => {
          handler = h
          return () => undefined
        },
        () => Promise.reject(new Error('Netz')),
        ['client'],
        1,
      ),
    )
    act(() => handler?.beiMenge(PILS, 4))
    await act(async () => {
      handler?.beiVerbunden()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.get(PILS)).toBe(4)
    expect(warn).toHaveBeenCalled()
  })
})
