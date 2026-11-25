import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AboStatus } from './useLiveBestand'
import { useOnline } from './useOnline'
import { HINWEIS_FRIST_MS, useVerbindungshinweis } from './verbindungshinweis'

/**
 * Die Frist und die Rangfolge des Verbindungshinweises (N-05), mit falscher
 * Uhr. Gemessen wird knapp unter und knapp ueber fuenf Sekunden.
 */
function starte(abo: AboStatus, online: boolean) {
  return renderHook(
    ({ a, o }: { a: AboStatus; o: boolean }) => useVerbindungshinweis(a, o),
    { initialProps: { a: abo, o: online } },
  )
}

function warte(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('useVerbindungshinweis', () => {
  it('ist bei 4,9 s still und meldet bei 5,1 s', () => {
    const { result } = starte('unterbrochen', true)
    warte(4900)
    expect(result.current).toBeNull()
    warte(200)
    expect(result.current).toBe('nicht_live')
  })

  it('zaehlt auch ein Abo, das nie steht (verbindet)', () => {
    const { result } = starte('verbindet', true)
    warte(5100)
    expect(result.current).toBe('nicht_live')
  })

  it('meldet nichts, solange alles steht', () => {
    const { result } = starte('live', true)
    warte(60_000)
    expect(result.current).toBeNull()
  })

  it('verschwindet von selbst, sobald alles wieder steht', () => {
    const { result, rerender } = starte('unterbrochen', true)
    warte(5100)
    expect(result.current).toBe('nicht_live')
    rerender({ a: 'live', o: true })
    expect(result.current).toBeNull()
  })

  it('offline schlaegt das Abo', () => {
    const { result } = starte('unterbrochen', false)
    warte(5100)
    expect(result.current).toBe('offline')
  })

  it('der Wechsel von offline auf nicht live beginnt die Frist nicht neu', () => {
    const { result, rerender } = starte('unterbrochen', false)
    warte(3000)
    rerender({ a: 'unterbrochen', o: true })
    warte(2100)
    expect(result.current).toBe('nicht_live')
  })

  it('eine neue Stoerung beginnt wieder bei null', () => {
    const { result, rerender } = starte('unterbrochen', true)
    warte(5100)
    rerender({ a: 'live', o: true })
    warte(1000)
    rerender({ a: 'unterbrochen', o: true })
    expect(result.current).toBeNull()
    warte(4900)
    expect(result.current).toBeNull()
    warte(200)
    expect(result.current).toBe('nicht_live')
  })

  it('eine kurze Erholung setzt die Frist zurueck', () => {
    const { result, rerender } = starte('unterbrochen', true)
    warte(4000)
    rerender({ a: 'live', o: true })
    rerender({ a: 'unterbrochen', o: true })
    warte(4000)
    expect(result.current).toBeNull()
    warte(1100)
    expect(result.current).toBe('nicht_live')
  })

  it('raeumt die Uhr beim Abbau ab', () => {
    const { unmount } = starte('unterbrochen', true)
    expect(vi.getTimerCount()).toBe(1)
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('die Frist ist fuenf Sekunden', () => {
    expect(HINWEIS_FRIST_MS).toBe(5000)
  })
})

describe('useOnline', () => {
  it('folgt navigator.onLine und den Ereignissen am Fenster', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const { result } = renderHook(() => useOnline())
    expect(result.current).toBe(true)

    onLine.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)

    onLine.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current).toBe(true)
  })

  it('meldet sich beim Abbau vom Fenster ab', () => {
    const weg = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useOnline())
    unmount()
    const ereignisse = weg.mock.calls.map(([name]) => name)
    expect(ereignisse).toContain('online')
    expect(ereignisse).toContain('offline')
  })
})
