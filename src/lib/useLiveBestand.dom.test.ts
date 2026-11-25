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
    ({ b, l }: { b: unknown; l: boolean }) =>
      useLiveBestand(a.abonnieren, a.ladeMengen, ['client'], b, l),
    { initialProps: { b: basis, l: false } },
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

    expect(result.current.mengen.get(PILS)).toBe(3)
  })

  it('laedt beim Verbinden einmal nach und uebernimmt den Stand', async () => {
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiVerbunden())
    expect(a.ladeMengen).toHaveBeenCalledTimes(1)
    await a.antworte(new Map([[PILS, 12], [WASSER, 4]]))

    expect(result.current.mengen.get(PILS)).toBe(12)
    expect(result.current.mengen.get(WASSER)).toBe(4)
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
    expect(result.current.mengen.get(PILS)).toBe(7)
    // Eine Warnung je Ausfall, nicht je Wiederholung.
    expect(warn).toHaveBeenCalledTimes(1)
  })

  it('laesst ein Ereignis gelten, das waehrend des Nachladens eintraf', async () => {
    const a = aufbau()
    const { result } = starte(a)

    act(() => a.h().beiVerbunden())
    act(() => a.h().beiMenge(PILS, 2))
    await a.antworte(new Map([[PILS, 3], [WASSER, 9]]))

    expect(result.current.mengen.get(PILS)).toBe(2)
    expect(result.current.mengen.get(WASSER)).toBe(9)
  })

  it('laesst eine spaetere Seitenladung aeltere Live-Werte ersetzen, auch verbunden', async () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiVerbunden())
    await a.antworte(new Map([[PILS, 12]]))
    act(() => a.h().beiMenge(WASSER, 3))
    // Die Seite laedt neu (Neu laden, Aufwachen, nach dem Buchen) ...
    rerender({ b: 1, l: true })
    // ... und ihre Antwort kommt an.
    rerender({ b: 2, l: false })

    expect(result.current.mengen.get(PILS)).toBeUndefined()
    expect(result.current.mengen.get(WASSER)).toBeUndefined()
  })

  it('behaelt ein Ereignis, das waehrend der Seitenladung eintraf', () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiMenge(WASSER, 9))
    rerender({ b: 1, l: true })
    act(() => a.h().beiMenge(PILS, 2))
    rerender({ b: 2, l: false })

    expect(result.current.mengen.get(PILS)).toBe(2)
    expect(result.current.mengen.get(WASSER)).toBeUndefined()
  })

  it('behaelt den Schnappschuss, wenn er nach dem Start der Seitenladung begann', async () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    rerender({ b: 1, l: true })
    act(() => a.h().beiVerbunden())
    await a.antworte(new Map([[PILS, 12]]))
    rerender({ b: 2, l: false })

    expect(result.current.mengen.get(PILS)).toBe(12)
  })

  it('verwirft einen Schnappschuss, der vor einer schon angekommenen Seitenladung begann', async () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    // Nachladen beginnt, DANACH beginnt die Seitenladung, und deren Antwort
    // kommt ZUERST an. Der aeltere Schnappschuss darf sie nicht ueberschreiben.
    act(() => a.h().beiVerbunden())
    rerender({ b: 1, l: true })
    rerender({ b: 2, l: false })
    await a.antworte(new Map([[PILS, 12]]))

    expect(result.current.mengen.get(PILS)).toBeUndefined()
  })

  it('laesst ein Ereignis nach der Seitenladung auch gegen einen alten Schnappschuss stehen', async () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiVerbunden())
    rerender({ b: 1, l: true })
    rerender({ b: 2, l: false })
    act(() => a.h().beiMenge(PILS, 5))
    await a.antworte(new Map([[PILS, 12], [WASSER, 4]]))

    expect(result.current.mengen.get(PILS)).toBe(5)
    expect(result.current.mengen.get(WASSER)).toBeUndefined()
  })

  it('aendert nichts, solange die Seite keine Daten hat', () => {
    const a = aufbau()
    const { result, rerender } = starte(a, 1)

    act(() => a.h().beiMenge(PILS, 2))
    rerender({ b: null, l: false })

    expect(result.current.mengen.get(PILS)).toBe(2)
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
      useLiveBestand(abonnieren, () => Promise.resolve(new Map()), ['client'], 1, false),
    )

    expect(result.current.mengen.size).toBe(0)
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
        false,
      ),
    )
    act(() => handler?.beiMenge(PILS, 4))
    await act(async () => {
      handler?.beiVerbunden()
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.mengen.get(PILS)).toBe(4)
    expect(warn).toHaveBeenCalled()
  })

  describe('Zustand des Abos (N-05)', () => {
    it('geht von verbindet ueber live nach unterbrochen und zurueck', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const a = aufbau()
      const { result } = starte(a)
      expect(result.current.abo).toBe('verbindet')

      act(() => a.h().beiVerbunden())
      expect(result.current.abo).toBe('live')

      act(() => a.h().beiAusfall('CHANNEL_ERROR'))
      expect(result.current.abo).toBe('unterbrochen')
      // Die Wiederholung desselben Ausfalls aendert nichts.
      act(() => a.h().beiAusfall('TIMED_OUT'))
      expect(result.current.abo).toBe('unterbrochen')

      act(() => a.h().beiVerbunden())
      expect(result.current.abo).toBe('live')
    })

    it('meldet unterbrochen, wenn das Abo schon beim Anlegen scheitert', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const { result } = renderHook(() =>
        useLiveBestand(
          () => {
            throw new Error('kein Kanal')
          },
          () => Promise.resolve(new Map()),
          ['client'],
          1,
          false,
        ),
      )
      expect(result.current.abo).toBe('unterbrochen')
    })

    it('ein spaeter Ausfall des abgemeldeten Abos aendert den Status des neuen nicht', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      const a = aufbau()
      const { result, rerender } = renderHook(
        ({ c }: { c: string }) => useLiveBestand(a.abonnieren, a.ladeMengen, [c], 1, false),
        { initialProps: { c: 'eins' } },
      )
      act(() => a.h().beiVerbunden())
      const alt = a.h()

      // Neuer Client: Das alte Abo wird abgemeldet, das neue steht.
      rerender({ c: 'zwei' })
      act(() => a.h().beiVerbunden())
      expect(result.current.abo).toBe('live')

      // Das CLOSED des eigenen Abmeldens kommt spaet beim alten Handler an.
      // Es ist kein Ausfall und darf das neue Abo nicht als unterbrochen
      // melden (am Status gemessen, nicht nur an der Konsole).
      act(() => alt.beiAusfall('CLOSED'))
      expect(result.current.abo).toBe('live')
      expect(warn).not.toHaveBeenCalled()
    })

    it('beginnt bei neuem Client wieder beim Verbinden', () => {
      const a = aufbau()
      const { result, rerender } = renderHook(
        ({ c }: { c: string }) => useLiveBestand(a.abonnieren, a.ladeMengen, [c], 1, false),
        { initialProps: { c: 'eins' } },
      )
      act(() => a.h().beiVerbunden())
      expect(result.current.abo).toBe('live')

      rerender({ c: 'zwei' })
      expect(result.current.abo).toBe('verbindet')
      expect(a.abonnieren).toHaveBeenCalledTimes(2)
    })
  })
})
