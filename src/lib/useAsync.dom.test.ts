import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AppError } from './errors'
import { useAsync } from './useAsync'

// .dom.test.ts statt .test.ts: renderHook aus @testing-library/react haengt
// die Testkomponente in den DOM-Baum und braucht dafuer `document`. Im
// Projekt 'logik' (environment 'node') gibt es kein document — eine Sonde hat
// das mit "ReferenceError: document is not defined" belegt, bevor diese Datei
// entstand. Die Endung .dom.test.ts genuegt fuer das jsdom-Projekt; .tsx
// braucht es nicht, weil hier kein JSX steht.

/**
 * Ein Lader fuer die Nachlade-Faelle (Ruling R61): Der ERSTE Aufruf antwortet
 * sofort mit 'alt', den ZWEITEN loest der Test selbst auf oder weist ihn
 * zurueck.
 *
 * Die zweite Antwort entsteht SOFORT und nicht erst im Rumpf des zweiten
 * Aufrufs. Der Grund ist gemessen und nicht vermutet: useAsync ruft `laden`
 * nicht synchron auf, sondern in einem Mikrotask
 * (`Promise.resolve().then(() => ladenJetzt())`). Eine Probe am 05.09.2026
 * zeigte nach `act(() => neuLaden())` den Aufrufzaehler auf 1 — ein Aufloeser,
 * der erst dort entstuende, waere an dieser Stelle noch die leere Vorbelegung,
 * und `aufloesen()` bliebe wirkungslos. Genau daran laufen Tests still
 * vorbei: Sie warten dann auf eine Antwort, die niemand je abschickt.
 */
function zweistufigerLader(ersteAntwort: () => Promise<string> = () => Promise.resolve('alt')) {
  let aufloeser: (wert: string) => void = () => {}
  let zurueckweiser: (grund: unknown) => void = () => {}
  const zweiteAntwort = new Promise<string>((aufloesen, zurueckweisen) => {
    aufloeser = aufloesen
    zurueckweiser = zurueckweisen
  })

  let aufrufe = 0
  return {
    laden: () => {
      aufrufe += 1
      return aufrufe === 1 ? ersteAntwort() : zweiteAntwort
    },
    loeseZweiten: (wert: string) => aufloeser(wert),
    lehneZweitenAb: (grund: unknown) => zurueckweiser(grund),
  }
}

describe('useAsync', () => {
  it('geht von laedt auf bereit, Daten stimmen', async () => {
    const { result } = renderHook(() => useAsync(() => Promise.resolve('hallo'), []))

    expect(result.current.phase).toBe('laedt')
    expect(result.current.daten).toBeNull()
    expect(result.current.fehler).toBeNull()
    // Ruling R61: Der ERSTE Ladevorgang ist kein Nachladen. Ohne diese
    // Zusicherung koennte laedtNach auch beim ersten Mal true sein, und eine
    // Seite, die daran eine dezente Rueckmeldung haengt, zeigte sie neben
    // einem <Warten/>, das schon dasselbe sagt.
    expect(result.current.laedtNach).toBe(false)

    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    expect(result.current.daten).toBe('hallo')
    expect(result.current.fehler).toBeNull()
    expect(result.current.laedtNach).toBe(false)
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

  // Ruling R102 (Befund #8). Die beiden Faelle darunter messen dieselbe Wache
  // aus den zwei Richtungen, in denen sie bis dahin fehlte: aus der Phase
  // 'laedt' (Erstladen) und aus der Phase 'fehler'. In BEIDEN ist `laedtNach`
  // false, und die Wachen der Seiten (`listeNeuLaden` in der Zaehlung,
  // `beiNeuLaden` in der Bestandsansicht) haengen allein daran — sie sehen den
  // laufenden Durchlauf dort also gar nicht. Die Abbruchmarke im Effekt hilft
  // nicht: Sie verwirft nur die ueberholte ANTWORT, die zweite ANFRAGE ginge
  // trotzdem hinaus.
  //
  // GESPUELT WIRD NACH JEDEM SCHRITT, und das ist der Unterschied zwischen
  // einem echten und einem vorgetaeuschten RED: useAsync ruft `laden` in einem
  // Mikrotask (`Promise.resolve().then(...)`, siehe der Kommentar ueber
  // `zweistufigerLader`). Nach zwei SYNCHRONEN `act(() => neuLaden())` stuende
  // der Zaehler auch OHNE die Wache noch auf 1 — der Fall waere gruen aus dem
  // falschen Grund. Mit `await act(async () => ...)` laufen die Mikrotasks;
  // ohne die Wache standen hier gemessen drei statt einem bzw. zwei Aufrufen.
  it('nimmt neuLaden waehrend eines laufenden Ladens nicht an (Ruling R102)', async () => {
    let aufloesen: (wert: string) => void = () => {}
    const laden = vi.fn(
      () =>
        new Promise<string>((res) => {
          aufloesen = res
        }),
    )

    const { result } = renderHook(() => useAsync(laden, []))
    // Zaehlt von 0 auf 1 hoch — dieses waitFor wartet also wirklich und
    // spuelt dabei den Mikrotask des ersten Durchlaufs.
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(1))
    expect(result.current.phase).toBe('laedt')

    // Zwei Klicks im selben Fenster, jeder fuer sich gespuelt.
    await act(async () => {
      result.current.neuLaden()
    })
    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(1)

    // Und die Wache ist keine Sackgasse: Ist der Durchlauf angekommen, nimmt
    // neuLaden wieder an.
    await act(async () => {
      aufloesen('a')
    })
    expect(result.current.phase).toBe('bereit')

    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(2)
  })

  it('nimmt neuLaden auch aus der Phase fehler heraus nur einmal an (Ruling R102)', async () => {
    // Aus 'fehler' heraus ist die Luecke die groesste: Der Fehlerkasten traegt
    // eigens einen Knopf ("Erneut versuchen"), und `laedtNach` ist in dieser
    // Phase false — die Seitenwache laesst also JEDEN weiteren Klick durch,
    // solange der angestossene Durchlauf noch laeuft.
    let aufrufe = 0
    let aufloesen: (wert: string) => void = () => {}
    const laden = vi.fn((): Promise<string> => {
      aufrufe += 1
      if (aufrufe === 1) {
        return Promise.reject(
          new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
            klasse: 'netz',
            code: null,
            status: 0,
          }),
        )
      }
      return new Promise<string>((res) => {
        aufloesen = res
      })
    })

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(result.current.phase).toBe('fehler'))
    expect(laden).toHaveBeenCalledTimes(1)

    await act(async () => {
      result.current.neuLaden()
    })
    // Der zweite Durchlauf laeuft: Phase 'laedt', laedtNach false — genau die
    // Lage, in der die Seitenwache nichts sieht.
    expect(result.current.phase).toBe('laedt')
    expect(result.current.laedtNach).toBe(false)

    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(2)

    await act(async () => {
      aufloesen('neu')
    })
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('neu')
  })

  // Ruling R61. Die drei Faelle darunter messen denselben Mechanismus aus drei
  // Richtungen: Waehrend eines NACHladevorgangs bleibt die Phase 'bereit' und
  // die alten Daten stehen. Vorher setzte der Effekt bei JEDEM Durchlauf
  // 'laedt' mit daten null — die Seite baute die Tabelle ab, und der Fokus,
  // den der Dialog gerade auf seinen Ausloeser zurueckgegeben hatte (Ruling
  // R14), fiel auf <body> (Befund N9).
  //
  // Von Hand aufloesbare Versprechen wie im Wettlauf-Fall unten: Der Test
  // bestimmt selbst, wann die zweite Antwort eintrifft — sonst waere der
  // Augenblick, um den es geht, gar nicht messbar.
  it('behaelt beim Nachladen Phase und Daten und meldet es ueber laedtNach', async () => {
    const { laden, loeseZweiten } = zweistufigerLader()

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    act(() => {
      result.current.neuLaden()
    })

    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('alt')
    expect(result.current.laedtNach).toBe(true)

    // Und es bleibt trotzdem ein Ladevorgang: Die neue Antwort kommt an.
    loeseZweiten('neu')
    await waitFor(() => expect(result.current.daten).toBe('neu'))
  })

  it('nimmt laedtNach zurueck, sobald die neuen Daten da sind', async () => {
    // Der Gegenfall zum vorigen: Bliebe laedtNach nach der Ankunft stehen,
    // meldete eine Seite dauerhaft ein Nachladen, das laengst vorbei ist.
    const { laden, loeseZweiten } = zweistufigerLader()

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    act(() => {
      result.current.neuLaden()
    })
    loeseZweiten('neu')
    await waitFor(() => expect(result.current.daten).toBe('neu'))

    expect(result.current.phase).toBe('bereit')
    expect(result.current.laedtNach).toBe(false)
  })

  it('geht bei einem gescheiterten Nachladen auf fehler, statt die alte Liste stehen zu lassen', async () => {
    // Ruling R61 ausdruecklich: Ein Fehlerkasten UEBER einer veralteten Liste
    // waere auf den Verwalterseiten irrefuehrender als der Fehlerkasten
    // allein — es wuerde weiter mit Zeilen gearbeitet, deren Stand niemand
    // mehr kennt.
    const { laden, lehneZweitenAb } = zweistufigerLader()

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    act(() => {
      result.current.neuLaden()
    })
    lehneZweitenAb(
      new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
        klasse: 'netz',
        code: null,
        status: 0,
      }),
    )
    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    expect(result.current.daten).toBeNull()
    expect(result.current.laedtNach).toBe(false)
    expect(result.current.fehler?.message).toBe(
      'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.',
    )
  })

  it('faengt nach einem Fehler wieder bei laedt an, statt den Fehlersatz stehen zu lassen', async () => {
    // Der SONST-Zweig der Fallunterscheidung aus R61, und ohne diesen Fall
    // ungemessen: Aus 'fehler' heraus fuehrt `neuLaden()` zurueck nach
    // 'laedt' — Fehler weg, daten null. Bliebe der Fehlerzustand stehen,
    // saehe die Verwalterin nach dem Druck auf "Erneut versuchen" so lange
    // weiter denselben Fehlerkasten, bis die Antwort da ist: eine Handlung
    // ohne sichtbare Folge. Die Seitentests deckt das nicht ab, sie warten
    // nur auf den Enderfolg.
    const { laden, loeseZweiten } = zweistufigerLader(() =>
      Promise.reject(
        new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
          klasse: 'netz',
          code: null,
          status: 0,
        }),
      ),
    )

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    act(() => {
      result.current.neuLaden()
    })

    expect(result.current.phase).toBe('laedt')
    expect(result.current.fehler).toBeNull()
    expect(result.current.daten).toBeNull()
    // Kein Nachladen: Es steht nichts da, was zu behalten waere.
    expect(result.current.laedtNach).toBe(false)

    loeseZweiten('neu')
    await waitFor(() => expect(result.current.phase).toBe('bereit'))
    expect(result.current.daten).toBe('neu')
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
