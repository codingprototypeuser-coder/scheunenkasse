import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { ladeKategorien, loescheKategorie, speichereKategorie } from './kategorie'
import { AppError } from '../lib/errors'

const ID = '33333333-3333-4333-8333-333333333333'

const ZEILE = {
  id: ID,
  bezeichnung: 'Bier',
  sortierung: 10,
  aktiv: true,
}

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/nutzerProfil.test.ts. Absichtlich OHNE upsert(): Ein Umbau von
 * speichereKategorie auf upsert() faellt hier nicht leise durch, sondern mit
 * "upsert is not a function" — derselbe 42501, den die Datenbank fuer echtes
 * upsert werfen wuerde, nur lauter.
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

  // Die einzige Zusicherung im gesamten Testlauf, wie in nutzerProfil.test.ts
  // begruendet.
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeKategorien', () => {
  it('liefert die Kategorien in Domaenenform, sortiert nach sortierung dann bezeichnung', async () => {
    const { client, protokoll } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    await expect(ladeKategorien(client)).resolves.toEqual([
      { id: ID, bezeichnung: 'Bier', sortierung: 10, aktiv: true },
    ])

    expect(protokoll.tabelle).toBe('kategorie')
    // Reihenfolge der order()-Aufrufe zaehlt: ein einzelnes order() oder eine
    // vertauschte Reihenfolge muss hier rot werden.
    expect(protokoll.orderAufrufe).toEqual(['sortierung', 'bezeichnung'])
  })

  it('liefert eine leere Liste ohne zu werfen, wenn keine Kategorie existiert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladeKategorien(client)).resolves.toEqual([])
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table kategorie', code: '42501' },
      status: 403,
    })

    const fehler = await ladeKategorien(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})

describe('speichereKategorie ohne Kennung (anlegen)', () => {
  it('legt eine Kategorie an, ohne die Kennung mitzuschicken', async () => {
    const { client, protokoll } = fakeClient({
      data: { id: ID, bezeichnung: 'Wein', sortierung: 20, aktiv: true },
      error: null,
      status: 201,
    })

    const ergebnis = await speichereKategorie(client, {
      bezeichnung: 'Wein',
      sortierung: 20,
      aktiv: true,
    })

    expect(ergebnis).toEqual({ id: ID, bezeichnung: 'Wein', sortierung: 20, aktiv: true })

    // Der Kern der Falle aus dem Nachtrag: das Recht ist spaltenweise ohne
    // id erteilt. Eine 'id'-Eigenschaft im Insert-Objekt — und sei es mit dem
    // Wert undefined — waere schon der Fehler; toEqual allein wuerde das
    // NICHT auffangen (es ignoriert undefined-Werte), deshalb die
    // ausdrueckliche hasOwnProperty-Pruefung.
    expect(Object.prototype.hasOwnProperty.call(protokoll.insertWerte, 'id')).toBe(false)
    expect(protokoll.insertWerte).toEqual({ bezeichnung: 'Wein', sortierung: 20, aktiv: true })
    // Kein update-Aufruf auf diesem Pfad — sonst waere es ein upsert in
    // Verkleidung.
    expect(protokoll.updateWerte).toBeUndefined()
  })

  it('uebersetzt 23505 in "Diesen Namen gibt es schon."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'duplicate key value violates unique constraint "kategorie_bezeichnung_eindeutig"',
        details: 'Key (btrim(lower(bezeichnung)))=(bier) already exists.',
        code: '23505',
      },
      status: 409,
    })

    const fehler = await speichereKategorie(client, {
      bezeichnung: 'Bier',
      sortierung: 10,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Diesen Namen gibt es schon.')
    // Der technische Text geht nicht verloren, siehe nutzerProfil.test.ts.
    expect((fehler as AppError).ursache).toMatch(/bier/)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler beim Anlegen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table kategorie', code: '42501' },
      status: 403,
    })

    const fehler = await speichereKategorie(client, {
      bezeichnung: 'Bier',
      sortierung: 10,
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

describe('speichereKategorie mit Kennung (aendern)', () => {
  it('aendert ueber die Kennung im Filter, nicht in den Werten', async () => {
    const { client, protokoll } = fakeClient({
      data: { id: ID, bezeichnung: 'Bier alkoholfrei', sortierung: 10, aktiv: true },
      error: null,
      status: 200,
    })

    const ergebnis = await speichereKategorie(client, {
      id: ID,
      bezeichnung: 'Bier alkoholfrei',
      sortierung: 10,
      aktiv: true,
    })

    expect(ergebnis).toEqual({
      id: ID,
      bezeichnung: 'Bier alkoholfrei',
      sortierung: 10,
      aktiv: true,
    })

    // Dieselbe Falle wie beim Anlegen, nur fuer update: Aufgabe 1 hat auch
    // dort spaltenweise ohne id vergeben. Die Kennung gehoert in eq(), nicht
    // in die Werte.
    expect(Object.prototype.hasOwnProperty.call(protokoll.updateWerte, 'id')).toBe(false)
    expect(protokoll.updateWerte).toEqual({
      bezeichnung: 'Bier alkoholfrei',
      sortierung: 10,
      aktiv: true,
    })
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
    // Kein insert-Aufruf auf diesem Pfad.
    expect(protokoll.insertWerte).toBeUndefined()
  })

  it('uebersetzt 23514 in "Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'new row for relation "kategorie" violates check constraint "kategorie_bezeichnung_gefuellt"',
        code: '23514',
      },
      status: 400,
    })

    const fehler = await speichereKategorie(client, {
      id: ID,
      bezeichnung: '',
      sortierung: 10,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Die Eingabe ist unzulässig. Bitte Bezeichnung und Werte prüfen.',
    )
    expect((fehler as AppError).ursache).toMatch(/check constraint/)
  })
})

describe('loescheKategorie', () => {
  it('loescht ueber die Kennung', async () => {
    const { client, protokoll } = fakeClient({ data: null, error: null, status: 204 })

    await expect(loescheKategorie(client, ID)).resolves.toBeUndefined()

    expect(protokoll.deleteAufgerufen).toBe(true)
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
  })

  it('uebersetzt 23503 in "Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um."', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'update or delete on table "kategorie" violates foreign key constraint "artikel_kategorie_id_fkey" on table "artikel"',
        details: 'Key (id)=(...) is still referenced from table "artikel".',
        code: '23503',
      },
      status: 409,
    })

    const fehler = await loescheKategorie(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um.',
    )
    expect((fehler as AppError).ursache).toMatch(/artikel/)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler beim Loeschen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table kategorie', code: '42501' },
      status: 403,
    })

    const fehler = await loescheKategorie(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).not.toBe(
      'Zu dieser Kategorie gehören noch Artikel. Ordnen Sie sie zuerst um.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})
