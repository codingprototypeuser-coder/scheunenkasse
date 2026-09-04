import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AppError } from './errors'
import { useAsync } from './useAsync'

// .dom.test.ts statt .test.ts: renderHook aus @testing-library/react haengt
// die Testkomponente in den DOM-Baum und braucht dafuer `document`. Im
// Projekt 'logik' (environment 'node') gibt es kein document — eine Sonde hat
// das mit "ReferenceError: document is not defined" belegt, bevor diese Datei
// entstand. Die Endung .dom.test.ts genuegt fuer das jsdom-Projekt; .tsx
// braucht es nicht, weil hier kein JSX steht.

describe('useAsync', () => {
  it('geht von laedt auf bereit, Daten stimmen', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.resolve('hallo'), []))

    expect(result.current.phase).toBe('laedt')
    expect(result.current.daten).toBeNull()
    expect(result.current.fehler).toBeNull()

    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    expect(result.current.daten).toBe('hallo')
    expect(result.current.fehler).toBeNull()
  })

  it('uebersetzt einen Fehlschlag ueber zuAppError, daten bleibt null', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.reject(new Error('boom')), []))

    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    expect(result.current.daten).toBeNull()
    expect(result.current.fehler).toBeInstanceOf(AppError)
    // Ohne eigenen SK-Code faellt zuAppError auf den Ersatztext der Klasse
    // 'dauerhaft' zurueck. Dieser Vergleich beweist, dass zuAppError wirklich
    // gelaufen ist und nicht der rohe Fehler durchgereicht wurde.
    expect(result.current.fehler?.message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  // Ruling R25. Der haeufigste Fall in der Anwendung: Ein Datenmodul hat den
  // Fehler bereits uebersetzt und wirft einen AppError mit deutschem Satz und
  // richtiger Klasse. useAsync ruft zuAppError OHNE Status — vor R25 wurde
  // daraus ein zweites Mal klassifiziert, und aus dem Netzausfall wurde ein
  // "Der Vorgang wurde vom Server abgelehnt.". Am Tresen hiesse das: Bei
  // ausgefallenem WLAN steht dort, der Server habe abgelehnt.
  it('reicht einen fertigen AppError mit Satz und Klasse unveraendert durch', async () => {
    const netz = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
      klasse: 'netz',
      code: null,
      status: 0,
    })

    const { result } = renderHook(() => useAsync(() => Promise.reject(netz), []))

    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    expect(result.current.fehler?.message).toBe(
      'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.',
    )
    expect(result.current.fehler?.klasse).toBe('netz')
  })

  it('faengt auch einen synchronen Wurf aus laden als AppError, statt aus dem Effekt zu fallen', async () => {
    // Ein Tippfehler im Aufrufer (z. B. ein Zugriff auf undefined.id vor dem
    // eigentlichen Aufruf) wirft SYNCHRON, nicht als abgelehntes Versprechen.
    // Ohne die Promise.resolve()-Kette in useAsync liefe dieser Wurf aus dem
    // Effekt und liesse den Zustand fuer immer bei 'laedt' stehen.
    const laden = (): Promise<string> => {
      throw new Error('kaputt')
    }

    const { result } = renderHook(() => useAsync(laden, []))

    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    expect(result.current.daten).toBeNull()
    expect(result.current.fehler).toBeInstanceOf(AppError)
  })

  it('neuLaden loest einen zweiten Aufruf von laden aus', async () => {
    let aufrufe = 0
    const laden = () => {
      aufrufe += 1
      return Promise.resolve(aufrufe)
    }

    const { result } = renderHook(() => useAsync(laden, []))

    await waitFor(() => expect(result.current.phase).toBe('bereit'))
    expect(aufrufe).toBe(1)
    expect(result.current.daten).toBe(1)

    act(() => {
      result.current.neuLaden()
    })

    await waitFor(() => expect(result.current.daten).toBe(2))
    expect(aufrufe).toBe(2)
  })

  it('Wettlauf: die spaeter gestartete, aber frueher aufgeloeste Antwort gewinnt', async () => {
    // Von Hand aufloesbare Versprechen statt echter Verzoegerung — der Test
    // bestimmt die Reihenfolge des Eintreffens selbst, statt auf Zeitgeber zu
    // hoffen.
    let loeseErsten: (wert: string) => void = () => {}
    let loeseZweiten: (wert: string) => void = () => {}
    const ersteAntwort = new Promise<string>((r) => {
      loeseErsten = r
    })
    const zweiteAntwort = new Promise<string>((r) => {
      loeseZweiten = r
    })
    const antworten: Record<number, Promise<string>> = { 1: ersteAntwort, 2: zweiteAntwort }

    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useAsync(() => antworten[id]!, [id]),
      { initialProps: { id: 1 } },
    )

    expect(result.current.phase).toBe('laedt')

    // Die Abhaengigkeit wechselt, der zweite Ladevorgang startet, bevor der
    // erste beantwortet ist.
    rerender({ id: 2 })
    expect(result.current.phase).toBe('laedt')

    // Zuerst die zweite Antwort ...
    await act(async () => {
      loeseZweiten('zwei')
    })
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('zwei')

    // ... dann trifft die ueberholte erste Antwort ein. Ohne Abbruchmarke
    // gewaenne sie, weil sie zuletzt ankommt.
    await act(async () => {
      loeseErsten('eins')
    })
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('zwei')
  })

  it('ruft bei einem Abhaengigkeitswechsel jede Fassung von laden genau einmal auf', async () => {
    // Deckt einen Mechanismus, den der vorige Test NICHT prueft: dass der
    // Effekt fuer id=1 auch wirklich seinen eigenen Loader aufruft, statt
    // beim spaeten Lesen der Referenz (im Mikrotask) laengst auf den Loader
    // fuer id=2 zu zeigen. Faelschlich riefen dann beide Durchlaeufe den
    // Loader fuer id=2 auf: id=2 zweimal, id=1 gar nicht — der Wettlauftest
    // bliebe trotzdem gruen, weil ersteAntwort dann nie abonniert wuerde und
    // ihr spaetes Aufloesen folgenlos bliebe. Er prueft dann still nicht mehr,
    // dass eine ueberholte Antwort verliert, sondern nur noch, dass sie nie
    // ankommt.
    let loeseErsten: (wert: string) => void = () => {}
    let loeseZweiten: (wert: string) => void = () => {}
    const ersteAntwort = new Promise<string>((r) => {
      loeseErsten = r
    })
    const zweiteAntwort = new Promise<string>((r) => {
      loeseZweiten = r
    })
    const antworten: Record<number, Promise<string>> = { 1: ersteAntwort, 2: zweiteAntwort }
    const aufrufe: Record<number, number> = { 1: 0, 2: 0 }

    const { rerender } = renderHook(
      ({ id }: { id: number }) =>
        useAsync(() => {
          aufrufe[id] = (aufrufe[id] ?? 0) + 1
          return antworten[id]!
        }, [id]),
      { initialProps: { id: 1 } },
    )

    rerender({ id: 2 })

    await act(async () => {
      loeseZweiten('zwei')
    })
    await act(async () => {
      loeseErsten('eins')
    })

    expect(aufrufe[1]).toBe(1)
    expect(aufrufe[2]).toBe(1)
  })
})
