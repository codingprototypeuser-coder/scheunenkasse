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
  // Die echte Zeile traegt zusaetzlich geaendert_am (und erstellt_am), siehe
  // database.types.ts. Das gehoert bewusst in die Vorlage: Ohne dieses Feld
  // waere die Vorlage bereits identisch mit der Zielform, und ein
  // "return data as Kategorie[]" ohne jede Uebersetzung bliebe unentdeckt
  // gruen.
  geaendert_am: '2026-09-01T12:00:00+02:00',
}

/**
 * Die ZWEITE Zeile, und sie ist kein Beiwerk: Mit nur einer Zeile im Ergebnis
 * ueberleben `.slice(0, 1)` und `.reverse()` in ladeKategorien unbemerkt — ein
 * einelementiges Feld sieht umgedreht wie sich selbst aus. Sie steht in der
 * Reihenfolge, in der die Datenbank sie liefert (sortierung 10 vor 20).
 */
const ZWEITE_ZEILE = {
  id: '33333333-3333-4333-8333-333333333334',
  bezeichnung: 'Wein',
  sortierung: 20,
  aktiv: false,
  geaendert_am: '2026-09-02T12:00:00+02:00',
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
    const { client, protokoll } = fakeClient({
      data: [ZEILE, ZWEITE_ZEILE],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeKategorien(client)

    // toEqual allein wuerde hier schon rot, wenn geaendert_am durchgereicht
    // wuerde (toEqual ignoriert nur undefined-Werte, keine zusaetzlichen
    // definierten Felder) — die explizite Pruefung macht die Absicht trotzdem
    // lesbar.
    //
    // ZWEI Zeilen, und die Reihenfolge steht fest: toEqual auf einem Feld
    // vergleicht der Reihe nach, ein `.reverse()` oder `.slice(0, 1)` in der
    // Funktion faellt damit auf.
    expect(ergebnis).toEqual([
      { id: ID, bezeichnung: 'Bier', sortierung: 10, aktiv: true },
      { id: ZWEITE_ZEILE.id, bezeichnung: 'Wein', sortierung: 20, aktiv: false },
    ])
    expect(ergebnis[0]).not.toHaveProperty('geaendert_am')

    expect(protokoll.tabelle).toBe('kategorie')
    // Ein select('*') oder ein anderer Spaltensatz waere sonst unsichtbar:
    // die Vorlage traegt bereits alle Domaenenfelder, egal was angefragt
    // wurde.
    expect(protokoll.selectSpalten).toBe('id, bezeichnung, sortierung, aktiv')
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

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeKategorien(client).catch((f: unknown) => f)

    // DER FALL, DER DEN STATUS TRAEGT (Muster aus bestand.test.ts:330-346):
    // Ohne zweites Argument entscheidet klassifiziere() nur am Wortlaut, und
    // ein gesetzter code ('PGRST301') fuehrt dort zu 'dauerhaft'
    // (src/lib/errors.ts:75-93). 'auth' bleibt im Offlinepuffer und wird
    // wiederholt, 'dauerhaft' geht in den Totbrief — die Verwechslung ist
    // N-05, nicht Kosmetik. Am Bildschirm ist der Unterschied der Satz:
    // "Die Anmeldung ist abgelaufen" statt "vom Server abgelehnt".
    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
    expect((fehler as AppError).message).toBe(
      'Die Anmeldung ist abgelaufen. Bitte kurz warten oder neu anmelden.',
    )
  })
})

describe('speichereKategorie ohne Kennung (anlegen)', () => {
  it('legt eine Kategorie an, ohne die Kennung mitzuschicken', async () => {
    const { client, protokoll } = fakeClient({
      // geaendert_am in der Antwort, wie die echte Zeile es traegt (Trigger
      // setzt es beim Schreiben) — siehe Begruendung bei ZEILE oben.
      data: { id: ID, bezeichnung: 'Wein', sortierung: 20, aktiv: true, geaendert_am: '2026-09-01T12:00:00+02:00' },
      error: null,
      status: 201,
    })

    const ergebnis = await speichereKategorie(client, {
      bezeichnung: 'Wein',
      sortierung: 20,
      aktiv: true,
    })

    expect(ergebnis).toEqual({ id: ID, bezeichnung: 'Wein', sortierung: 20, aktiv: true })
    expect(ergebnis).not.toHaveProperty('geaendert_am')
    expect(protokoll.selectSpalten).toBe('id, bezeichnung, sortierung, aktiv')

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
    // Positiv statt "nicht die beiden anderen Saetze": TEXT.dauerhaft aus
    // src/lib/errors.ts:52. Eine Zusicherung, die nur zwei falsche Werte
    // ausschliesst, laesst unendlich viele andere zu (Muster aus
    // bestand.test.ts).
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })

  it('uebersetzt PGRST116 beim ANLEGEN nicht — dort heisst es nicht "gibt es nicht mehr"', async () => {
    // Die Grenze des Zweigs von oben: Beim insert kann PGRST116 nur bedeuten,
    // dass die Zeile geschrieben, aber vom .select() nicht zurueckgelesen
    // wurde (Policy). "Diese Kategorie gibt es nicht mehr" waere dort die
    // falsche Aussage — es gibt sie gerade erst.
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'JSON object requested, multiple (or no) rows returned',
        details: 'The result contains 0 rows',
        code: 'PGRST116',
      },
      status: 406,
    })

    const fehler = await speichereKategorie(client, {
      bezeichnung: 'Wein',
      sortierung: 20,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    // Eigene Aufrufstelle, eigener Fall: speichereKategorie ruft zuAppError
    // an einer anderen Zeile als ladeKategorien, und ein vergessenes zweites
    // Argument faellt nur dort auf, wo es fehlt.
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await speichereKategorie(client, {
      bezeichnung: 'Wein',
      sortierung: 20,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('speichereKategorie mit Kennung (aendern)', () => {
  it('aendert ueber die Kennung im Filter, nicht in den Werten', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: ID,
        bezeichnung: 'Bier alkoholfrei',
        sortierung: 10,
        aktiv: true,
        geaendert_am: '2026-09-01T12:00:00+02:00',
      },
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
    expect(ergebnis).not.toHaveProperty('geaendert_am')
    expect(protokoll.selectSpalten).toBe('id, bezeichnung, sortierung, aktiv')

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

  it('uebersetzt PGRST116 in "Diese Kategorie gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden."', async () => {
    // Die Zeile ist zwischen dem Oeffnen des Formulars und dem Speichern
    // verschwunden — von einem zweiten Geraet geloescht, oder von der Policy
    // weggefiltert. Das UPDATE trifft dann null Zeilen, und das angehaengte
    // .single() meldet die leere Menge als PGRST116 (derselbe Grund, aus dem
    // src/data/nutzerProfil.ts:61-64 maybeSingle nimmt). Ohne diesen Zweig
    // stuende hier der Ersatztext "Der Vorgang wurde vom Server abgelehnt." —
    // waehrend loescheKategorie fuer denselben Sachverhalt laengst einen Satz
    // hat.
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'JSON object requested, multiple (or no) rows returned',
        details: 'The result contains 0 rows',
        code: 'PGRST116',
      },
      status: 406,
    })

    const fehler = await speichereKategorie(client, {
      id: ID,
      bezeichnung: 'Bier alkoholfrei',
      sortierung: 10,
      aktiv: true,
    }).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Diese Kategorie gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.',
    )
    // fehlerMitSatz und kein blankes new AppError: Klasse, Code und Status
    // bleiben erhalten, der technische Text wandert nach ursache.
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    expect((fehler as AppError).code).toBe('PGRST116')
    expect((fehler as AppError).status).toBe(406)
    expect((fehler as AppError).ursache).toMatch(/0 rows/)
  })
})

describe('loescheKategorie', () => {
  it('loescht ueber die Kennung, wenn genau eine Zeile getroffen wird', async () => {
    // Repraesentation der geloeschten Zeile, wie select('id') sie nach einem
    // erfolgreichen DELETE liefert.
    const { client, protokoll } = fakeClient({ data: [{ id: ID }], error: null, status: 200 })

    await expect(loescheKategorie(client, ID)).resolves.toBeUndefined()

    expect(protokoll.deleteAufgerufen).toBe(true)
    expect(protokoll.eqAufrufe).toEqual([['id', ID]])
    expect(protokoll.selectSpalten).toBe('id')
  })

  it('wirft statt still zu scheitern, wenn nichts getroffen wurde', async () => {
    // F1: kategorie_loeschen wirft bei Ablehnung nicht, sie filtert die Zeile
    // weg — das DELETE trifft dann null Zeilen und error bleibt null. Der
    // haeufigste Grund ist keine fehlende Rolle, sondern eine zweite
    // Verwalterin, die den Datensatz im selben Moment schon geloescht hat.
    // Ohne eigene Pruefung wuerde die Funktion hier Erfolg melden, obwohl
    // nichts geschah — genau das stille Scheitern, das CLAUDE.md verbietet.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    const fehler = await loescheKategorie(client, ID).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Diese Kategorie gibt es nicht mehr. Bitte die Liste neu laden.',
    )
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
    // Positiv statt "nicht der 23503-Satz": TEXT.dauerhaft aus
    // src/lib/errors.ts:52.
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

    const fehler = await loescheKategorie(client, ID).catch((f: unknown) => f)

    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})
