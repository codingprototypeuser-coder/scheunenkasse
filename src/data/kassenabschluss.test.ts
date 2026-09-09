import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  bucheAbschluss,
  ladeAbschluesse,
  ladeGegenzeichner,
  ladePeriode,
} from './kassenabschluss'
import { AppError } from '../lib/errors'

const ABSCHLUSS_ID = 'aa111111-1111-4111-8111-111111111111'
const ZEICHNER_ID = 'cc111111-1111-4111-8111-111111111111'

const VERLAUF_SPALTEN =
  'id,zeitraum_von,zeitraum_bis,soll_cent,ist_cent,uebergabe_cent,gegenzeichner_id'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz wie in src/data/bestand.test.ts. Die Spaltenliste und
 * die Sortierung werden mitgeschrieben: Ein select('*') faellt so sofort auf,
 * und eine fehlende Sortierung ebenfalls.
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    orderAufrufe: Array<[string, { ascending?: boolean } | undefined]>
    limitAufrufe: number[]
    rpcName?: string
    rpcArgs?: unknown
  } = { orderAufrufe: [], limitAufrufe: [] }

  function bauer() {
    const objekt = {
      order(spalte: string, optionen?: { ascending?: boolean }) {
        protokoll.orderAufrufe.push([spalte, optionen])
        return objekt
      },
      limit(anzahl: number) {
        protokoll.limitAufrufe.push(anzahl)
        return objekt
      },
      then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
        return Promise.resolve(antwort).then(resolve, reject)
      },
    }
    return objekt
  }

  const client = {
    from(tabelle: string) {
      protokoll.tabelle = tabelle
      return {
        select(spalten: string) {
          protokoll.selectSpalten = spalten
          return bauer()
        },
      }
    },
    rpc(fn: string, args?: unknown) {
      protokoll.rpcName = fn
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladePeriode', () => {
  it('faltet den Kopf in die Domaenenform', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        hat_vorgaenger: true,
        zeitraum_von: '2026-09-09T17:00:00+00:00',
        wechselgeld_start_cent: 5000,
        anzahl_bons: 12,
        anzahl_bargeld: 2,
      },
      error: null,
      status: 200,
    })

    expect(await ladePeriode(client)).toEqual({
      hatVorgaenger: true,
      zeitraumVon: '2026-09-09T17:00:00+00:00',
      wechselgeldStartCent: 5000,
      anzahlBons: 12,
      anzahlBargeld: 2,
    })
    expect(protokoll.rpcName).toBe('kassenabschluss_periode')
  })

  it('traegt den Zustand "nie eroeffnet" ohne Fehler', async () => {
    // SK080 ist kein Fehlerkasten, sondern ein eigener Zustand der Seite. Die
    // lesende Funktion antwortet deshalb mit hat_vorgaenger = false statt zu
    // werfen.
    const { client } = fakeClient({ data: { hat_vorgaenger: false }, error: null, status: 200 })

    expect(await ladePeriode(client)).toEqual({
      hatVorgaenger: false,
      zeitraumVon: null,
      wechselgeldStartCent: null,
      anzahlBons: 0,
      anzahlBargeld: 0,
    })
  })
})

describe('bucheAbschluss', () => {
  it('reicht Soll, Ist und Differenz durch, ohne selbst zu rechnen', async () => {
    // N-13 und N-07: Der Client rechnet nichts. Wuerde diese Stelle die
    // Differenz selbst bilden, gaebe es zwei Umsetzungen derselben Regel — und
    // die zweite driftete beim ersten Sonderfall.
    const { client } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        soll_cent: 4000,
        ist_cent: 5000,
        differenz_cent: 1000,
        uebergabe_cent: 1000,
        zeitraum_von: '2026-09-09T17:00:00+00:00',
        zeitraum_bis: '2026-09-09T23:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheAbschluss(
      client,
      ABSCHLUSS_ID,
      '2026-09-09T17:00:00+00:00',
      [{ stueckelungCent: 5000, anzahl: 1 }],
      4000,
      null,
    )

    expect(ergebnis.differenzCent).toBe(1000)
    expect(ergebnis.sollCent).toBe(4000)
    expect(ergebnis.uebergabeCent).toBe(1000)
  })

  it('uebersetzt die Zaehlzeilen in snake_case', async () => {
    // Die RPC liest e ->> 'stueckelung_cent'; ein durchgereichtes
    // stueckelungCent faende sie nicht.
    const { client, protokoll } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        soll_cent: 0,
        ist_cent: 5000,
        differenz_cent: 5000,
        uebergabe_cent: 5000,
        zeitraum_von: '2026-09-09T17:00:00+00:00',
        zeitraum_bis: '2026-09-09T23:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [{ stueckelungCent: 5000, anzahl: 1 }], 0, ZEICHNER_ID)

    expect(protokoll.rpcName).toBe('kassenabschluss_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_abschluss_id: ABSCHLUSS_ID,
      p_zeitraum_von: '2026-09-09T17:00:00+00:00',
      p_zaehlung: [{ stueckelung_cent: 5000, anzahl: 1 }],
      p_wechselgeld_rest_cent: 0,
      p_gegenzeichner_id: ZEICHNER_ID,
    })
  })

  it('schickt eine fehlende Gegenzeichnung als null und nicht als Auslassung', async () => {
    // PostgREST sucht die Funktion ueber die Namen der uebergebenen Argumente.
    // Ein weggelassenes p_gegenzeichner_id traefe gar keine Funktion (42883).
    const { client, protokoll } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        soll_cent: 0,
        ist_cent: 0,
        differenz_cent: 0,
        uebergabe_cent: 0,
        zeitraum_von: '2026-09-09T17:00:00+00:00',
        zeitraum_bis: '2026-09-09T23:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [{ stueckelungCent: 1, anzahl: 1 }], 0, null)

    expect((protokoll.rpcArgs as Record<string, unknown>).p_gegenzeichner_id).toBeNull()
    expect('p_gegenzeichner_id' in (protokoll.rpcArgs as object)).toBe(true)
  })

  it('meldet eine Wiederholung als bereits gebucht', async () => {
    const { client } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: true,
        soll_cent: 4000,
        ist_cent: 5000,
        differenz_cent: 1000,
        uebergabe_cent: 1000,
        zeitraum_von: '2026-09-09T17:00:00+00:00',
        zeitraum_bis: '2026-09-09T23:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null)

    expect(ergebnis.bereitsGebucht).toBe(true)
    // Und die GESPEICHERTEN Zahlen, nicht neu gerechnete.
    expect(ergebnis.sollCent).toBe(4000)
  })

  it('schickt den behaupteten Zeitraum unveraendert mit — nie ueber ein Date', async () => {
    // Er muss mikrosekundengenau derselbe bleiben; ein Umweg ueber new Date()
    // verlöre die Mikrosekunden, und die Datenbank lehnte jeden Abschluss mit
    // SK051 ab.
    const genau = '2026-09-09T17:00:00.123456+00:00'
    const { client, protokoll } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        soll_cent: 0,
        ist_cent: 0,
        differenz_cent: 0,
        uebergabe_cent: 0,
        zeitraum_von: genau,
        zeitraum_bis: '2026-09-09T23:00:00Z',
      },
      error: null,
      status: 200,
    })

    await bucheAbschluss(client, ABSCHLUSS_ID, genau, [{ stueckelungCent: 1, anzahl: 1 }], 0, null)

    expect((protokoll.rpcArgs as Record<string, unknown>).p_zeitraum_von).toBe(genau)
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    const satz = 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK080' },
      status: 400,
    })

    await expect(bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null)).rejects.toThrow(satz)
    await expect(bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null)).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeAbschluesse', () => {
  it('fragt genau die Spalten des Verlaufs, neueste zuerst', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeAbschluesse(client, 20)

    expect(protokoll.tabelle).toBe('kassenabschluss')
    expect(protokoll.selectSpalten).toBe(VERLAUF_SPALTEN)
    expect(protokoll.orderAufrufe).toEqual([['zeitraum_bis', { ascending: false }]])
    expect(protokoll.limitAufrufe).toEqual([20])
  })

  it('faltet gegenzeichner_id in einen Wahrheitswert', async () => {
    // Der Verlauf zeigt OB gegengezeichnet wurde, nicht von wem: Der Name
    // waere ueber nutzer_profil_eigenes_lesen ohnehin still null.
    const { client } = fakeClient({
      data: [
        {
          id: 'a-1',
          zeitraum_von: '2026-09-08T17:00:00+00:00',
          zeitraum_bis: '2026-09-08T23:00:00+00:00',
          soll_cent: 4000,
          ist_cent: 3950,
          uebergabe_cent: 0,
          gegenzeichner_id: null,
        },
        {
          id: 'a-2',
          zeitraum_von: '2026-09-07T17:00:00+00:00',
          zeitraum_bis: '2026-09-07T23:00:00+00:00',
          soll_cent: 1000,
          ist_cent: 1000,
          uebergabe_cent: 500,
          gegenzeichner_id: ZEICHNER_ID,
        },
      ],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.gegengezeichnet).toBe(false)
    expect(zeilen[1]?.gegengezeichnet).toBe(true)
    expect(zeilen[0]?.istCent).toBe(3950)
    // Die Differenz entsteht an genau dieser Stelle, damit sie nicht in jeder
    // Ansicht neu geschrieben wird.
    expect(zeilen[0]?.differenzCent).toBe(-50)
    expect(zeilen[1]?.differenzCent).toBe(0)
  })

  it('gibt bei leerer Antwort eine leere Liste zurueck', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })

    expect(await ladeAbschluesse(client, 20)).toEqual([])
  })
})

describe('ladeGegenzeichner', () => {
  it('fragt die Funktion und faltet die Zeilen', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: ZEICHNER_ID, anzeigename: 'Bernd' }],
      error: null,
      status: 200,
    })

    expect(await ladeGegenzeichner(client)).toEqual([{ id: ZEICHNER_ID, anzeigename: 'Bernd' }])
    expect(protokoll.rpcName).toBe('gegenzeichner_auswahl')
  })

  it('gibt eine leere Liste zurueck, wenn niemand sonst da ist', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    expect(await ladeGegenzeichner(client)).toEqual([])
  })
})
