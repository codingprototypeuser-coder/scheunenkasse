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
  // Wie bei kategorie: die echte Zeile traegt zusaetzlich geaendert_am, die
  // Vorlage soll sich deshalb von der Zielform unterscheiden — sonst bliebe
  // ein "return data as Lieferant[]" unentdeckt gruen.
  geaendert_am: '2026-09-01T12:00:00+02:00',
}

/**
 * Die ZWEITE Zeile, aus demselben Grund wie in kategorie.test.ts: Mit nur
 * einer Zeile ueberleben `.slice(0, 1)` und `.reverse()` in ladeLieferanten
 * unbemerkt. Sie steht in der Reihenfolge, in der die Datenbank sie liefert
 * (alphabetisch nach name).
 */
const ZWEITE_ZEILE = {
  id: '44444444-4444-4444-8444-444444444445',
  name: 'Winzer Muster',
  kontakt: null,
  aktiv: false,
  geaendert_am: '2026-09-02T12:00:00+02:00',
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
    const { client, protokoll } = fakeClient({
      data: [ZEILE, ZWEITE_ZEILE],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeLieferanten(client)

    // ZWEI Zeilen, und die Reihenfolge steht fest: ein `.reverse()` oder
    // `.slice(0, 1)` in der Funktion faellt damit auf.
    expect(ergebnis).toEqual([
      { id: ID, name: 'Brauerei Muster', kontakt: 'einkauf@muster.de', aktiv: true },
      { id: ZWEITE_ZEILE.id, name: 'Winzer Muster', kontakt: null, aktiv: false },
    ])
    expect(ergebnis[0]).not.toHaveProperty('geaendert_am')

    expect(protokoll.tabelle).toBe('lieferant')
    expect(protokoll.selectSpalten).toBe('id, name, kontakt, aktiv')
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

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeLieferanten(client).catch((f: unknown) => f)

    // DER FALL, DER DEN STATUS TRAEGT (Muster aus bestand.test.ts:330-346):
    // Ohne zweites Argument entscheidet klassifiziere() nur am Wortlaut, und
    // ein gesetzter code ('PGRST301') fuehrt dort zu 'dauerhaft'
    // (src/lib/errors.ts:78-96). 'auth' ist erneut versuchbar, 'dauerhaft'
    // wird als endgueltig angezeigt (N-05) — und am Bildschirm stuende der falsche
    // Satz.
    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
    expect((fehler as AppError).message).toBe(
      'Die Anmeldung ist abgelaufen. Bitte kurz warten oder neu anmelden.',
    )
  })
})

describe('speichereLieferant ohne Kennung (anlegen)', () => {
  it('legt einen Lieferanten an, ohne die Kennung mitzuschicken', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: ID,
        name: 'Winzer Muster',
        kontakt: null,
        aktiv: true,
        geaendert_am: '2026-09-01T12:00:00+02:00',
      },
      error: null,
      status: 201,
    })

    const ergebnis = await speichereLieferant(client, {
      name: 'Winzer Muster',
      kontakt: null,
      aktiv: true,
    })

    expect(ergebnis).toEqual({ id: ID, name: 'Winzer Muster', kontakt: null, aktiv: true })
    expect(ergebnis).not.toHaveProperty('geaendert_am')
    expect(protokoll.selectSpalten).toBe('id, name, kontakt, aktiv')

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
    // Positiv statt "nicht die beiden anderen Saetze": TEXT.dauerhaft aus
    // src/lib/errors.ts:55. Eine Zusicherung, die nur zwei falsche Werte
    // ausschliesst, laesst unendlich viele andere zu (Muster aus
    // bestand.test.ts).
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('uebersetzt PGRST116 beim ANLEGEN nicht — dort heisst es nicht "gibt es nicht mehr"', async () => {
    // Die Grenze des Zweigs beim Aendern: Beim insert kann PGRST116 nur
    // bedeuten, dass die Zeile geschrieben, aber vom .select() nicht
    // zurueckgelesen wurde (Policy). "Diesen Lieferanten gibt es nicht mehr"
    // waere dort die falsche Aussage — es gibt ihn gerade erst.
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'JSON object requested, multiple (or no) rows returned',
        details: 'The result contains 0 rows',
        code: 'PGRST116',
      },
      status: 406,
    })

    const fehler = await speichereLieferant(client, {
      name: 'Winzer Muster',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    // Eigene Aufrufstelle, eigener Fall: speichereLieferant ruft zuAppError
    // an einer anderen Zeile als ladeLieferanten.
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await speichereLieferant(client, {
      name: 'Winzer Muster',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('speichereLieferant mit Kennung (aendern)', () => {
  it('aendert ueber die Kennung im Filter, nicht in den Werten', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: ID,
        name: 'Brauerei Muster',
        kontakt: '+49 30 1234567',
        aktiv: true,
        geaendert_am: '2026-09-01T12:00:00+02:00',
      },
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
    expect(ergebnis).not.toHaveProperty('geaendert_am')
    expect(protokoll.selectSpalten).toBe('id, name, kontakt, aktiv')

    expect(Object.prototype.hasOwnProperty.call(protokoll.updateWerte, 'id')).toBe(false)
    expect(protokoll.updateWerte).toEqual({
      name: 'Brauerei Muster',
      kontakt: '+49 30 1234567',
      aktiv: true,
    })
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
    expect(protokoll.insertWerte).toBeUndefined()
  })

  it('uebersetzt 23514 in "Die Eingabe ist unzulässig. Bitte Name und Werte prüfen." (eigener Wortlaut, nicht der von kategorie)', async () => {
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
    // lieferant kennt kein Feld "Bezeichnung" (nur name und kontakt) und
    // 23514 kann hier auch aus lieferant_kontakt_laenge kommen — deshalb ein
    // eigener Satz statt der woertlichen Uebernahme aus kategorie.ts.
    expect((fehler as AppError).message).toBe(
      'Die Eingabe ist unzulässig. Bitte Name und Werte prüfen.',
    )
    expect((fehler as AppError).ursache).toMatch(/check constraint/)
  })

  it('uebersetzt PGRST116 in "Diesen Lieferanten gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden."', async () => {
    // Wie bei kategorie: Die Zeile ist zwischen dem Oeffnen des Formulars und
    // dem Speichern verschwunden. Das UPDATE trifft null Zeilen, und das
    // angehaengte .single() meldet die leere Menge als PGRST116
    // (src/data/nutzerProfil.ts:61-64). Ohne diesen Zweig stuende hier der
    // Ersatztext, waehrend loescheLieferant fuer denselben Sachverhalt einen
    // Satz hat.
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'JSON object requested, multiple (or no) rows returned',
        details: 'The result contains 0 rows',
        code: 'PGRST116',
      },
      status: 406,
    })

    const fehler = await speichereLieferant(client, {
      id: ID,
      name: 'Brauerei Muster',
      kontakt: null,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Diesen Lieferanten gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.',
    )
    // fehlerMitSatz und kein blankes new AppError: Klasse, Code und Status
    // bleiben erhalten, der technische Text wandert nach ursache.
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    expect((fehler as AppError).code).toBe('PGRST116')
    expect((fehler as AppError).status).toBe(406)
    expect((fehler as AppError).ursache).toMatch(/0 rows/)
  })
})

describe('loescheLieferant', () => {
  it('loescht ueber die Kennung, wenn genau eine Zeile getroffen wird', async () => {
    const { client, protokoll } = fakeClient({ data: [{ id: ID }], error: null, status: 200 })

    await expect(loescheLieferant(client, ID)).resolves.toBeUndefined()

    expect(protokoll.deleteAufgerufen).toBe(true)
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
    expect(protokoll.selectSpalten).toBe('id')
  })

  it('wirft statt still zu scheitern, wenn nichts getroffen wurde', async () => {
    // F1, wie bei kategorie: lieferant_loeschen wirft bei Ablehnung nicht,
    // sondern trifft null Zeilen. Ohne diese Pruefung meldete die Funktion
    // Erfolg, obwohl der Lieferant (z. B. von einer zweiten Verwalterin im
    // selben Moment) bereits geloescht wurde.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const fehler = await loescheLieferant(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Diesen Lieferanten gibt es nicht mehr. Bitte die Liste neu laden.',
    )
  })

  it('uebersetzt 23503 in "Zu diesem Lieferanten gehören noch Lieferungen. Er kann nicht gelöscht werden."', async () => {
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
      'Zu diesem Lieferanten gehören noch Lieferungen. Er kann nicht gelöscht werden.',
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
    // Positiv statt "nicht der 23503-Satz": TEXT.dauerhaft aus
    // src/lib/errors.ts:55.
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    // Dritte und letzte Aufrufstelle dieses Moduls.
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await loescheLieferant(client, ID).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})
