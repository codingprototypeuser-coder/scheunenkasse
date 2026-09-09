import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { bucheBargeld, ladeBargeld } from './bargeld'
import { AppError } from '../lib/errors'

const KENNUNG = 'bb111111-1111-4111-8111-111111111111'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/bestand.test.ts. Aufgezeichnet wird, WONACH gefragt wurde — nicht
 * nur, dass gefragt wurde.
 *
 * Die einzige Zusicherung im ganzen Test, wie in nutzerProfil.ts begruendet:
 * ein strukturell passender Ersatztyp triebe TypeScript in TS2589.
 */
function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(fn: string, args?: unknown) {
      protokoll.rpcName = fn
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  }
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('bucheBargeld', () => {
  it('uebersetzt die Feldnamen in die Form der RPC', async () => {
    // Die Anwendung spricht camelCase, die Datenbank snake_case. Diese Stelle
    // ist die einzige, die beides kennt.
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, KENNUNG, 'trinkgeld', 250, null)

    expect(protokoll.rpcName).toBe('bargeld_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_bewegung_id: KENNUNG,
      p_typ: 'trinkgeld',
      p_betrag_cent: 250,
      p_kommentar: null,
    })
  })

  it('meldet eine Wiederholung als bereits gebucht', async () => {
    // N-04: Der zweite Aufruf mit derselben Kennung ist kein Fehler. Wer das
    // hier verschluckte, koennte "schon gebucht" nicht von "gescheitert"
    // unterscheiden.
    const { client } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: true },
      error: null,
      status: 200,
    })

    expect(await bucheBargeld(client, KENNUNG, 'trinkgeld', 250, null)).toEqual({
      bereitsGebucht: true,
    })
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    // SK088 formuliert bereits einen Satz fuer den Tresen. Ein eigener
    // Wortlaut hier waere die zweite Fassung derselben Regel (Ruling R25).
    const satz = 'Eine Entnahme wird erklärt. Bitte mindestens drei Zeichen angeben.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK088' },
      status: 400,
    })

    await expect(bucheBargeld(client, KENNUNG, 'entnahme', 1000, null)).rejects.toThrow(satz)
  })

  it('wirft einen AppError und keinen rohen PostgREST-Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'kaputt', code: 'SK087' },
      status: 400,
    })

    await expect(bucheBargeld(client, KENNUNG, 'einlage', 0, null)).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeBargeld', () => {
  it('fragt die Funktion und nicht die Tabelle', async () => {
    // Ein Select mit eingebettetem nutzer_profil(anzeigename) lieferte fuer
    // jede fremde Zeile still null — nutzer_profil_eigenes_lesen zeigt jedem
    // nur das eigene Profil.
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeBargeld(client)

    expect(protokoll.rpcName).toBe('bargeld_periode')
  })

  it('faltet die Zeilen in die Domaenenform', async () => {
    const { client } = fakeClient({
      data: [
        {
          id: 'g-1',
          typ: 'einlage',
          betrag_cent: 2000,
          gebucht_am: '2026-09-09T17:00:00+00:00',
          person: 'Anna',
          kommentar: 'Wechselgeld geholt',
        },
      ],
      error: null,
      status: 200,
    })

    expect(await ladeBargeld(client)).toEqual([
      {
        id: 'g-1',
        typ: 'einlage',
        betragCent: 2000,
        gebuchtAm: '2026-09-09T17:00:00+00:00',
        person: 'Anna',
        kommentar: 'Wechselgeld geholt',
      },
    ])
  })

  it('haelt einen fehlenden Kommentar als null fest', async () => {
    const { client } = fakeClient({
      data: [
        {
          id: 'g-2',
          typ: 'trinkgeld',
          betrag_cent: 350,
          gebucht_am: '2026-09-09T17:05:00+00:00',
          person: 'Anna',
          kommentar: null,
        },
      ],
      error: null,
      status: 200,
    })

    expect((await ladeBargeld(client))[0]?.kommentar).toBeNull()
  })

  it('gibt bei leerer Antwort eine leere Liste zurueck und wirft nicht', async () => {
    // Ohne Periode antwortet die Funktion mit []. Das ist der Zustand "die
    // Kasse wurde noch nicht eroeffnet" und kein Fehler.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    expect(await ladeBargeld(client)).toEqual([])
  })
})
