import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { ladeStandardpreisliste } from './preisliste'
import { AppError } from '../lib/errors'

const PREISLISTE_ID = '44444444-4444-4444-4444-444444444001'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/bestand.test.ts: from()/select()/eq() fuer den Leseweg. `rpc` fehlt
 * mit Absicht — dieses Modul liest nur.
 *
 * Aufgezeichnet wird, WONACH gefragt wurde. Ohne das prueft der Test nur, dass
 * irgendetwas zurueckkommt, und eine Abfrage ohne den Filter auf ist_standard
 * faellt nicht auf: Sie liefert dann die erste beliebige Liste.
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    eqAufrufe: [string, unknown][]
  } = { eqAufrufe: [] }

  function bauer() {
    const objekt = {
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([spalte, wert])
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
  }

  // Die einzige Zusicherung im gesamten Testlauf, wie in nutzerProfil.test.ts
  // begruendet: ein strukturell passender Ersatztyp fuer PostgrestFilterBuilder
  // triebe TypeScript in TS2589.
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeStandardpreisliste', () => {
  it('liefert Kennung und Bezeichnung der Zeile mit ist_standard', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: PREISLISTE_ID, bezeichnung: 'Standardpreise' }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeStandardpreisliste(client)

    expect(ergebnis).toEqual({ id: PREISLISTE_ID, bezeichnung: 'Standardpreise' })
    expect(protokoll.tabelle).toBe('preisliste')
    // Genau zwei Spalten. Ein select('*') faellt hier sofort auf.
    expect(protokoll.selectSpalten).toBe('id,bezeichnung')
    // Der Filter ist der Inhalt der Abfrage: Ohne ihn kaeme irgendeine Liste.
    expect(protokoll.eqAufrufe).toContainEqual(['ist_standard', true])
  })

  it('wirft einen deutschen Satz, wenn keine Standardliste zurueckkommt', async () => {
    // Die Datenbank garantiert die Zeile per Aussaat und Bedingung — ein
    // Rechtefehler auf der Einbettung liefert aber eine LEERE Antwort ohne
    // Fehler, und die darf nie zu einer leeren Kasse ohne Satz fuehren.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladeStandardpreisliste(client)).rejects.toThrow(AppError)
    await expect(ladeStandardpreisliste(client)).rejects.toMatchObject({
      message: 'Es ist keine Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden.',
      klasse: 'dauerhaft',
    })
  })

  it('reicht einen PostgREST-Fehler mit Code und Status weiter', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table preisliste', code: '42501' },
      status: 403,
    })

    await expect(ladeStandardpreisliste(client)).rejects.toMatchObject({
      code: '42501',
      klasse: 'dauerhaft',
      status: 403,
    })
  })
})
