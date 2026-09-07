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

/**
 * Ein fertig uebersetzter Fehler, wie ihn ein Datenmodul liefert (Ruling R25).
 * Einmal gebaut, weil ihn mehrere Faelle nur als Ablehnungsgrund brauchen und
 * nicht selbst pruefen; wo der Satz gemessen wird, steht er ausgeschrieben.
 */
const NETZFEHLER = new AppError('Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.', {
  klasse: 'netz',
  code: null,
  status: 0,
})

/** Eine Zeile des Renderprotokolls: der Stand, den ein Rendern ausgegeben hat. */
type Renderzeile = { phase: string; laedtNach: boolean }

/**
 * Rendert useAsync und schreibt JEDES Rendern als { phase, laedtNach } mit.
 *
 * WARUM DAS PROTOKOLL UND NICHT `result.current` (Rulings R130 und R131):
 * `result.current` zeigt nur den LETZTEN Stand. Die Befunde, die diese Faelle
 * messen, liegen aber in einem ZWISCHENstand — einem Commit, der sofort vom
 * naechsten abgeloest wird. Ein Handler, den ein Tastendruck in genau diesem
 * Commit ausloest, liest ihn trotzdem, und ein Screenreader sagt ihn an. Nach
 * `result.current` zu fragen liefe an beidem still vorbei: Der Endstand
 * stimmte auch vor der Behebung.
 *
 * Geschrieben wird im RUMPF des Hakens, nicht in einem Effekt: So steht die
 * Zeile schon da, bevor der Effekt des Commits laeuft — und genau dessen
 * Nachzuegler-Setzen ist es, das R130 aus dem Weg raeumt.
 */
function rendereMitProtokoll<T>(laden: () => Promise<T>) {
  const protokoll: Renderzeile[] = []
  const { result } = renderHook(() => {
    const zustand = useAsync(laden, [])
    protokoll.push({ phase: zustand.phase, laedtNach: zustand.laedtNach })
    return zustand
  })
  return { result, protokoll }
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

  // Ruling R127 (Befund #8, WICHTIG 3/6 aus der Nachlese; ersetzt den Kern von
  // R102). Ein `neuLaden()` waehrend eines laufenden Durchlaufs wird NICHT
  // verworfen, sondern NACHGEHOLT: genau einmal, nach der Ankunft. Die vier
  // Faelle darunter messen das aus den Richtungen, in denen es sich
  // unterscheidet.
  //
  // WARUM DIE WACHE UEBERHAUPT HIER SITZT: Die Wachen der Seiten
  // (`listeNeuLaden` in der Zaehlung, `beiNeuLaden` in der Bestandsansicht)
  // haengen an `laedtNach`, und das ist allein in der Phase 'bereit' wahr —
  // beim Erstladen und nach einem gescheiterten Nachladen sehen sie den
  // laufenden Durchlauf gar nicht. Die Abbruchmarke im Effekt hilft dagegen
  // nicht: Sie verwirft nur die ueberholte ANTWORT, die zweite ANFRAGE ginge
  // trotzdem hinaus.
  //
  // WARUM NACHHOLEN UND NICHT VERWERFEN: Verworfen traf es nicht nur den
  // Doppelklick, sondern auch das `neuLaden()` NACH einem geglueckten
  // Schreibvorgang. In der Artikelmaske ist genau das erreichbar (der Fall
  // steht in Artikel.dom.test.tsx): Loeschen scheitert mit SK072, der Knopf im
  // Loeschfehler startet ein Nachladen, das Formular bleibt offen, die
  // Verwalterin speichert — und die Auffrischung nach dem Schreiben fiele weg.
  // Zurueck kaeme die Antwort des VOR dem Speichern abgeschickten Durchlaufs,
  // die Liste zeigte den alten Stand, und ein Bearbeiten daraus schriebe ihn
  // still zurueck.
  //
  // GESPUELT WIRD NACH JEDEM SCHRITT, und das ist der Unterschied zwischen
  // einem echten und einem vorgetaeuschten RED: useAsync ruft `laden` in einem
  // Mikrotask (`Promise.resolve().then(...)`, siehe der Kommentar ueber
  // `zweistufigerLader`). Nach zwei SYNCHRONEN `act(() => neuLaden())` stuende
  // der Zaehler auch ohne jede Wache noch auf 1 — der Fall waere gruen aus dem
  // falschen Grund. Regel in allen vier Faellen: "bleibt bei N" wird nach
  // `await act(async ...)` synchron geprueft, "wird N+1" ueber `waitFor`.
  it('holt neuLaden aus der Phase laedt heraus nach, statt es zu verwerfen (Ruling R127)', async () => {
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

    // Zwei Klicks im selben Fenster, jeder fuer sich gespuelt: Es geht keine
    // zweite Anfrage hinaus, solange die erste laeuft (Befund #8).
    await act(async () => {
      result.current.neuLaden()
    })
    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(1)

    // Mit der Ankunft wird das Nachholen faellig — und zwar GENAU EINMAL: Die
    // beiden Aufrufe im selben Fenster fallen zu einem zusammen.
    await act(async () => {
      aufloesen('a')
    })
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(2))
    // Ein Nachholen ist ein NACHladen (Ruling R61): Die Daten von eben bleiben
    // stehen, gemeldet wird es ueber laedtNach.
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('a')
    expect(result.current.laedtNach).toBe(true)

    // Kein dritter. Zuerst laedtNach — ein verirrter Extra-Durchlauf hielte es
    // auf true, weil seine Antwort niemand aufloest —, dann der Zaehler.
    await act(async () => {
      aufloesen('b')
    })
    await waitFor(() => expect(result.current.laedtNach).toBe(false))
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('b')
    expect(laden).toHaveBeenCalledTimes(2)
  })

  it('holt neuLaden auch aus der Phase fehler heraus nach (Ruling R127)', async () => {
    // Aus 'fehler' heraus ist die Luecke die groesste: Der Fehlerkasten traegt
    // eigens einen Knopf ("Erneut versuchen"), und `laedtNach` ist in dieser
    // Phase false — die Seitenwache laesst also JEDEN weiteren Klick durch,
    // solange der angestossene Durchlauf noch laeuft.
    let aufrufe = 0
    let aufloesen: (wert: string) => void = () => {}
    const laden = vi.fn((): Promise<string> => {
      aufrufe += 1
      if (aufrufe === 1) return Promise.reject(NETZFEHLER)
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
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(3))

    await act(async () => {
      aufloesen('ganz neu')
    })
    await waitFor(() => expect(result.current.laedtNach).toBe(false))
    expect(result.current.phase).toBe('bereit')
    expect(result.current.daten).toBe('ganz neu')
    expect(laden).toHaveBeenCalledTimes(3)
  })

  it('holt das Nachladen auch nach einer ABGELEHNTEN Ankunft nach (Ruling R127)', async () => {
    // Der Kopfkommentar von useAsync sagt "nach der Ankunft (Erfolg ODER
    // Fehler)". Ohne diesen Fall waere die zweite Haelfte des Satzes
    // ungemessen: Eine Mutation, die das Nachholen nur im Erfolgszweig laesst
    // und aus dem Fehlerzweig nimmt, ueberlebte die beiden Faelle oben.
    let aufrufe = 0
    let aufloesen: (wert: string) => void = () => {}
    let ablehnen: (grund: unknown) => void = () => {}
    const laden = vi.fn((): Promise<string> => {
      aufrufe += 1
      if (aufrufe === 1) return Promise.reject(NETZFEHLER)
      return new Promise<string>((res, rej) => {
        aufloesen = res
        ablehnen = rej
      })
    })

    const { result, protokoll } = rendereMitProtokoll(laden)
    await waitFor(() => expect(result.current.phase).toBe('fehler'))

    await act(async () => {
      result.current.neuLaden()
    })
    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(2)

    // Auch dieser Durchlauf scheitert — das Nachholen bleibt trotzdem faellig.
    const ab = protokoll.length
    await act(async () => {
      ablehnen(NETZFEHLER)
    })
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(3))

    // RULING R131: und zwar OHNE einen Fehlerstapel dazwischen. Committete die
    // Ankunft erst 'fehler' und im naechsten Stapel 'laedt', stuende der
    // Ladefehler-Kasten mit role="alert" einen Stapel lang im Baum — ein
    // Screenreader sagte eine Stoerung an, die gerade schon wiederholt wird.
    // Der Endstand allein bewiese das nicht, er ist in beiden Fassungen
    // derselbe; gemessen wird der Zwischenstand ueber das Protokoll.
    expect(protokoll.slice(ab).filter((zeile) => zeile.phase === 'fehler')).toEqual([])

    await act(async () => {
      aufloesen('neu')
    })
    await waitFor(() => expect(result.current.phase).toBe('bereit'))
    expect(result.current.daten).toBe('neu')
    expect(laden).toHaveBeenCalledTimes(3)
  })

  it('loescht die Laufmarke erst NACH der Abbruchpruefung (Ruling R127)', async () => {
    // Die Reihenfolge in den beiden .then-Zweigen ist selbst eine Aussage, und
    // ohne diesen Fall waere sie ungemessen: Stuende `laeuft.current = false`
    // VOR `if (abgebrochen) return`, loeschte die ueberholte Antwort eines
    // ABGEBROCHENEN Durchlaufs die Marke, waehrend der neue noch laeuft — und
    // der naechste `neuLaden()` ginge sofort hinaus statt nachgeholt zu werden.
    // Dann liefen zwei Durchlaeufe gleichzeitig, also genau der Befund #8, den
    // die Wache abstellt.
    let loeseA: (wert: string) => void = () => {}
    let loeseB: (wert: string) => void = () => {}
    const antworten: Record<number, Promise<string>> = {
      1: new Promise<string>((res) => {
        loeseA = res
      }),
      2: new Promise<string>((res) => {
        loeseB = res
      }),
    }
    const laden = vi.fn((id: number) => antworten[id]!)

    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useAsync(() => laden(id), [id]),
      { initialProps: { id: 1 } },
    )
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(1))

    // Die Abhaengigkeit wechselt: Durchlauf A ist abgebrochen, B laeuft.
    rerender({ id: 2 })
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(2))

    // Die ueberholte Antwort von A trifft ein. Sie darf B nichts anhaben.
    await act(async () => {
      loeseA('a')
    })

    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(2)

    // Erst B raeumt das Feld — und holt dabei genau einmal nach.
    await act(async () => {
      loeseB('b')
    })
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(result.current.laedtNach).toBe(false))
    expect(result.current.daten).toBe('b')
    expect(laden).toHaveBeenCalledTimes(3)
  })

  // Ruling R130 (Befundklasse #1: still falsche Daten). `laedtNach` wurde
  // bisher erst im EFFEKT gesetzt, also einen Commit nach `setZaehler`. Nach
  // einem geglueckten Speichern in der Artikelmaske faellt alles in EINEN
  // Commit — Dialog zu, `beschaeftigt` false, Zaehler+1 — und in dem stand
  // `laedtNach` noch auf false. In der passiven Spuelung genau dieses Commits
  // gibt der Dialog den Fokus auf den Zeilenknopf zurueck (Ruling R14), und
  // jeder Handler, der jetzt feuert, liest `arbeitet` als false. Erreichbar
  // ist das per Tastenwiederholung: "Speichern" ist im Dialog gesperrt, die
  // Wiederholungen des gehaltenen Enter treffen nach dem Schliessen den
  // Zeilenknopf — und das Formular ginge aus der ALTEN Zeile wieder auf.
  //
  // Die beiden Faelle darunter messen den Zwischenstand ueber das
  // Renderprotokoll; die Begruendung dafuer steht an `rendereMitProtokoll`.
  it('meldet ein Nachladen schon in dem Commit, der den Zaehler hochsetzt (Ruling R130)', async () => {
    const { laden, loeseZweiten } = zweistufigerLader()

    const { result, protokoll } = rendereMitProtokoll(laden)
    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    const ab = protokoll.length
    act(() => {
      result.current.neuLaden()
    })
    const danach = protokoll.slice(ab)

    // Ohne diese Zeile waere die naechste leer erfuellt, sobald `neuLaden`
    // ueberhaupt kein Rendern mehr ausloeste.
    expect(danach.length).toBeGreaterThan(0)
    expect(danach).not.toContainEqual({ phase: 'bereit', laedtNach: false })
    expect(danach[0]).toEqual({ phase: 'bereit', laedtNach: true })

    // Und es bleibt ein Ladevorgang wie zuvor: Die neue Antwort kommt an.
    loeseZweiten('neu')
    await waitFor(() => expect(result.current.daten).toBe('neu'))
    expect(result.current.laedtNach).toBe(false)
  })

  it('haelt laedtNach durchgehend wahr, bis ein vorgemerktes Nachholen angekommen ist (Ruling R130)', async () => {
    // Die zweite Stelle desselben Befundes: der Nachholzweig aus R127. Setzte
    // die Ankunft `laedtNach` auf false, waehrend ihr eigenes Nachholen schon
    // vorgemerkt ist, faellt die Marke einen Commit lang — und in dem sieht
    // jede Wache eine Maske, die angeblich nichts tut.
    //
    // Die beiden Antworten entstehen VORAB und nicht im Rumpf von `laden`:
    // useAsync ruft `laden` erst in einem Mikrotask, ein dort angelegter
    // Aufloeser waere zum Zeitpunkt des Aufrufs noch die leere Vorbelegung
    // (siehe der Kopfkommentar von `zweistufigerLader`).
    let loeseZweiten: (wert: string) => void = () => {}
    let loeseDritten: (wert: string) => void = () => {}
    const zweiteAntwort = new Promise<string>((res) => {
      loeseZweiten = res
    })
    const dritteAntwort = new Promise<string>((res) => {
      loeseDritten = res
    })
    let aufrufe = 0
    const laden = (): Promise<string> => {
      aufrufe += 1
      if (aufrufe === 1) return Promise.resolve('alt')
      return aufrufe === 2 ? zweiteAntwort : dritteAntwort
    }

    const { result, protokoll } = rendereMitProtokoll(laden)
    await waitFor(() => expect(result.current.phase).toBe('bereit'))

    const ab = protokoll.length
    await act(async () => {
      result.current.neuLaden()
    })
    await waitFor(() => expect(aufrufe).toBe(2))

    // Dieser Aufruf wird vorgemerkt, es geht kein zweiter Durchlauf hinaus.
    await act(async () => {
      result.current.neuLaden()
    })
    expect(aufrufe).toBe(2)

    // Die Ankunft loest das Nachholen ein — und darf die Marke dabei nicht
    // zwischendurch fallen lassen.
    await act(async () => {
      loeseZweiten('mittendrin')
    })
    await waitFor(() => expect(aufrufe).toBe(3))
    expect(protokoll.slice(ab).filter((zeile) => !zeile.laedtNach)).toEqual([])

    // Erst das Nachholen selbst nimmt sie zurueck.
    await act(async () => {
      loeseDritten('neu')
    })
    await waitFor(() => expect(result.current.laedtNach).toBe(false))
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

  // DER DURCHLAUFZAEHLER. Er ist der einzige Ausgang dieses Hakens, an dem eine
  // Seite einen AUSGEFALLENEN Durchlauf ueberhaupt sehen kann; die Kasse haengt
  // ihre Marke daran (src/pages/Kasse.tsx, `abDurchlauf`).

  it('zaehlt jeden beendeten Durchlauf, den Fehlschlag eingeschlossen', async () => {
    let aufrufe = 0
    const laden = () => {
      aufrufe += 1
      return aufrufe === 1 ? Promise.resolve('a') : Promise.reject(NETZFEHLER)
    }

    const { result } = renderHook(() => useAsync(laden, []))
    // Vor der ersten Ankunft ist noch kein Durchlauf beendet.
    expect(result.current.durchlaeufe).toBe(0)

    await waitFor(() => expect(result.current.phase).toBe('bereit'))
    expect(result.current.durchlaeufe).toBe(1)

    // Ein gescheiterter Durchlauf ist ein beendeter: Die Zahl steigt auch hier,
    // sonst zaehlte sie Daten und nicht Durchlaeufe.
    await act(async () => {
      result.current.neuLaden()
    })
    await waitFor(() => expect(result.current.phase).toBe('fehler'))
    expect(result.current.durchlaeufe).toBe(2)
  })

  it('zaehlt den Fehlschlag mit, der wegen einer Vormerkung gleich auf laedt geht (Ruling R131)', async () => {
    let zurueckweisen: (grund: unknown) => void = () => {}
    let aufloesen: (wert: string) => void = () => {}
    let aufrufe = 0
    const laden = vi.fn(() => {
      aufrufe += 1
      return aufrufe === 1
        ? new Promise<string>((_res, rej) => {
            zurueckweisen = rej
          })
        : new Promise<string>((res) => {
            aufloesen = res
          })
    })

    const { result } = renderHook(() => useAsync(laden, []))
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(1))
    expect(result.current.durchlaeufe).toBe(0)

    // Das Nachladen kommt, waehrend der erste Durchlauf laeuft: Es wird nur
    // VORGEMERKT (Ruling R127), es geht nichts hinaus.
    await act(async () => {
      result.current.neuLaden()
    })
    expect(laden).toHaveBeenCalledTimes(1)

    // DER ERSTE DURCHLAUF SCHEITERT — und weil ein Nachholen vorgemerkt ist,
    // setzt der Haken die eingefrorene Konstante LAEDT (Ruling R131). AN DIESEM
    // ZUSTAND IST DER AUSFALL NICHT ZU ERKENNEN: Die Phase stand vorher auf
    // 'laedt' und steht danach auf 'laedt', `daten` bleibt null, `laedtNach`
    // bleibt false, und die Objektidentitaet ist dieselbe eingefrorene
    // Konstante. Allein der Zaehler zeigt, dass etwas geschehen ist. Steht das
    // Hochzaehlen im Fehlerzweig hinter der Fallunterscheidung statt davor,
    // bleibt diese Zeile auf 0 — und die Kasse verrechnet ihre Marke.
    await act(async () => {
      zurueckweisen(NETZFEHLER)
    })
    expect(result.current.phase).toBe('laedt')
    expect(result.current.daten).toBeNull()
    expect(result.current.laedtNach).toBe(false)
    expect(result.current.durchlaeufe).toBe(1)

    // Der nachgeholte Durchlauf ist der zweite.
    await waitFor(() => expect(laden).toHaveBeenCalledTimes(2))
    await act(async () => {
      aufloesen('spaet')
    })
    expect(result.current.phase).toBe('bereit')
    expect(result.current.durchlaeufe).toBe(2)
  })

  it('zaehlt eine ueberholte Antwort nicht mit', async () => {
    // Gegenprobe zur Stellung des Hochzaehlens: Es steht NACH der
    // Abbruchpruefung. Stuende es davor, zaehlte eine Antwort mit, die
    // verworfen wird — und eine Marke, die auf „ein spaeterer Durchlauf hat
    // geantwortet“ wartet, loeste sich an einer Antwort ein, die niemand
    // angezeigt hat.
    let loeseErsten: (wert: string) => void = () => {}
    let loeseZweiten: (wert: string) => void = () => {}
    const antworten: Record<number, Promise<string>> = {
      1: new Promise<string>((r) => {
        loeseErsten = r
      }),
      2: new Promise<string>((r) => {
        loeseZweiten = r
      }),
    }

    const { result, rerender } = renderHook(
      ({ id }: { id: number }) => useAsync(() => antworten[id]!, [id]),
      { initialProps: { id: 1 } },
    )

    rerender({ id: 2 })
    await act(async () => {
      loeseZweiten('zwei')
    })
    expect(result.current.daten).toBe('zwei')
    expect(result.current.durchlaeufe).toBe(1)

    await act(async () => {
      loeseErsten('eins')
    })
    expect(result.current.daten).toBe('zwei')
    expect(result.current.durchlaeufe).toBe(1)
  })
})
