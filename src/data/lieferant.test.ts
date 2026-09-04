import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { ladeLieferanten, loescheLieferant, speichereLieferant } from './lieferant'
import { AppError } from '../lib/errors'

const ID = '44444444-4444-4444-8444-444444444444'

const ZEILE = {
  id: ID,
  name: 'Brauerei Muster',
  kontakt: 'einkauf@muster.de',
  aktiv: true,
}

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Derselbe Ersatz wie in kategorie.test.ts, bewusst je Datei dupliziert statt
 * geteilt: src/data/lieferant.ts soll unabhaengig von src/data/kategorie.ts
 * bleiben, und der Ersatz gehoert zum Test, nicht zu einer gemeinsamen
 * Testbibliothek. Absichtlich OHNE upsert().
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    orderAufrufe: string[]
    insertWerte?: unknown
    updateWerte?: unknown
    eqAufrufe: Array<[string, unknown]>
    deleteAufgerufen: boolean
  } = { orderAufrufe: [], eqAufrufe: [], deleteAufgerufen: false }

  function bauer() {
    const objekt = {
      select(spalten: string) {
        protokoll.selectSpalten = spalten
        return objekt
      },
      order(spalte: string) {
        protokoll.orderAufrufe.push(spalte)
        return objekt
      },
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([spalte, wert])
        return objekt
      },
      single() {
        return Promise.resolve(antwort)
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
        insert(werte: unknown) {
          protokoll.insertWerte = werte
          return bauer()
        },
        update(werte: unknown) {
          protokoll.updateWerte = werte
          return bauer()
        },
        delete() {
          protokoll.deleteAufgerufen = true
          return bauer()
        },
      }
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeLieferanten', () => {
  it('liefert die Lieferanten in Domaenenform, sortiert nach name', async () => {
    const { client, protokoll } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    await expect(ladeLieferanten(client)).resolves.toEqual([
      { id: ID, name: 'Brauerei Muster', kontakt: 'einkauf@muster.de', aktiv: true },
    ])

    expect(protokoll.tabelle).toBe('lieferant')
    // lieferant hat, anders als kategorie, keine sortierung-Spalte -- Sortierung
    // ist alphabetisch nach name.
    expect(protokoll.orderAufrufe).toEqual(['name'])
  })

  it('liefert eine leere Liste ohne zu werfen, wenn keine Zeile kommt', async () => {
    // Zwei Gruende fuehren zu genau diesem Ergebnis, und dieses Modul
    // unterscheidet sie nicht: kein Lieferant angelegt ODER die aufrufende
    // Rolle liegt unter 'verwalter' (Policy lieferant_lesen). Die
    // Pflegemaske liegt hinter RequireRolle('verwalter'), daher tritt der
    // zweite Fall dort nie ein -- ein Leerzustandstext "noch keiner angelegt"
    // waere trotzdem falsch, wenn dieses Modul einmal ausserhalb dieser
    // Maske wiederverwendet wird.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladeLieferanten(client)).resolves.toEqual([])
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table lieferant', code: '42501' },
      status: 403,
    })

    const fehler = await ladeLieferanten(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})

describe('speichereLieferant ohne Kennung (anlegen)', () => {
  it('legt einen Lieferanten an, ohne die Kennung mitzuschicken', async () => {
    const { client, protokoll } = fakeClient({
      data: { id: ID, name: 'Winzer Muster', kontakt: null, aktiv: true },
      error: null,
      status: 201,
    })

    const ergebnis = await speichereLieferant(client, {
      name: 'Winzer Muster',
      kontakt: null,
      aktiv: true,
    })

    expect(ergebnis).toEqual({ id: ID, name: 'Winzer Muster', kontakt: null, aktiv: true })

    // Dieselbe Falle wie bei kategorie: das Insert-Recht ist spaltenweise
    // ohne id erteilt.
    expect(Object.prototype.hasOwnProperty.call(protokoll.insertWerte, 'id')).toBe(false)
    expect(protokoll.insertWerte).toEqual({ name: 'Winzer Muster', kontakt: null, aktiv: true })
    expect(protokoll.updateWerte).toBeUndefined()
  })

  it('uebersetzt 23505 in "Diesen Namen gibt es schon."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'duplicate key value violates unique constraint "lieferant_name_eindeutig"',
        details: 'Key (btrim(lower(name)))=(brauerei muster) already exists.',
        code: '23505',
      },
      status: 409,
    })

    const fehler = await speichereLieferant(client, {
      name: 'Brauerei Muster',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Diesen Namen gibt es schon.')
    expect((fehler as AppError).ursache).toMatch(/brauerei muster/)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler beim Anlegen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table lieferant', code: '42501' },
      status: 403,
    })

    const fehler = await speichereLieferant(client, {
      name: 'Brauerei Muster',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).not.toBe('Diesen Namen gibt es schon.')
    expect((fehler as AppError).message).not.toBe(
      'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})

describe('speichereLieferant mit Kennung (aendern)', () => {
  it('aendert ueber die Kennung im Filter, nicht in den Werten', async () => {
    const { client, protokoll } = fakeClient({
      data: { id: ID, name: 'Brauerei Muster', kontakt: '+49 30 1234567', aktiv: true },
      error: null,
      status: 200,
    })

    const ergebnis = await speichereLieferant(client, {
      id: ID,
      name: 'Brauerei Muster',
      kontakt: '+49 30 1234567',
      aktiv: true,
    })

    expect(ergebnis).toEqual({
      id: ID,
      name: 'Brauerei Muster',
      kontakt: '+49 30 1234567',
      aktiv: true,
    })

    expect(Object.prototype.hasOwnProperty.call(protokoll.updateWerte, 'id')).toBe(false)
    expect(protokoll.updateWerte).toEqual({
      name: 'Brauerei Muster',
      kontakt: '+49 30 1234567',
      aktiv: true,
    })
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
    expect(protokoll.insertWerte).toBeUndefined()
  })

  it('uebersetzt 23514 in "Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'new row for relation "lieferant" violates check constraint "lieferant_name_gefuellt"',
        code: '23514',
      },
      status: 400,
    })

    const fehler = await speichereLieferant(client, {
      id: ID,
      name: '',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.',
    )
    expect((fehler as AppError).ursache).toMatch(/check constraint/)
  })
})

describe('loescheLieferant', () => {
  it('loescht ueber die Kennung', async () => {
    const { client, protokoll } = fakeClient({ data: null, error: null, status: 204 })

    await expect(loescheLieferant(client, ID)).resolves.toBeUndefined()

    expect(protokoll.deleteAufgerufen).toBe(true)
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
  })

  it('uebersetzt 23503 in "Zu diesem Lieferanten gehören noch Wareneingänge. Er kann nicht gelöscht werden."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'update or delete on table "lieferant" violates foreign key constraint "wareneingang_lieferant_id_fkey" on table "wareneingang"',
        details: 'Key (id)=(...) is still referenced from table "wareneingang".',
        code: '23503',
      },
      status: 409,
    })

    const fehler = await loescheLieferant(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Zu diesem Lieferanten gehören noch Wareneingänge. Er kann nicht gelöscht werden.',
    )
    expect((fehler as AppError).ursache).toMatch(/wareneingang/)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler beim Loeschen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table lieferant', code: '42501' },
      status: 403,
    })

    const fehler = await loescheLieferant(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).not.toBe(
      'Zu diesem Lieferanten gehören noch Wareneingänge. Er kann nicht gelöscht werden.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})
