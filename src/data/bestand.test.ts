import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { korrigiereBestand, ladeBestand, ladeBruchliste, trageBruchEin } from './bestand'
import { AppError } from '../lib/errors'

const ARTIKEL_ID = '77777777-7777-4777-8777-777777777777'
const ZWEITE_ARTIKEL_ID = '88888888-8888-4888-8888-888888888888'
const VORGANG_ID = '99999999-9999-4999-8999-999999999999'

/**
 * Eine Zeile, wie PostgREST sie mit beiden Einbettungen liefert. `menge` und
 * `mindestbestand` werden je Test ueberschrieben — die Grenzfaelle sind der
 * Inhalt der Tests, nicht die Mitte.
 */
const ZEILE = {
  id: ARTIKEL_ID,
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  mindestbestand: 10,
  aktiv: true,
  glaeser_je_flasche: 1,
  kategorie: { bezeichnung: 'Bier' },
  artikel_bestand: { menge: 30 },
}

/**
 * Exakte Spaltenliste — ein select('*') faellt hier sofort auf, und
 * einkaufspreis_cent (ohne Leserecht, siehe Kopfkommentar von bestand.ts)
 * ebenfalls.
 */
const SPALTEN =
  'id,bezeichnung,groesse,mindestbestand,aktiv,glaeser_je_flasche,kategorie(bezeichnung),artikel_bestand(menge)'

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/artikel.test.ts: from()/select()/eq()/order() fuer den Leseweg,
 * rpc(fn, args) fuer die Korrektur.
 *
 * eq() wird hier nicht aufgerufen und trotzdem aufgezeichnet: Ruling R2 sagt,
 * dass die Datenschicht NICHT auf `aktiv` filtert (Aufgabe 17 tut das). Nur
 * ein Protokoll, das einen Filter mitschreiben WUERDE, kann seine Abwesenheit
 * zusichern.
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    eqAufrufe: Array<[string, unknown]>
    orderAufrufe: Array<[string, { ascending?: boolean } | undefined]>
    rpcName?: string
    rpcArgs?: unknown
  } = { eqAufrufe: [], orderAufrufe: [] }

  function bauer() {
    const objekt = {
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([spalte, wert])
        return objekt
      },
      order(spalte: string, optionen?: { ascending?: boolean }) {
        protokoll.orderAufrufe.push([spalte, optionen])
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

  // Die einzige Zusicherung im gesamten Testlauf, wie in nutzerProfil.test.ts
  // begruendet: ein strukturell passender Ersatztyp fuer PostgrestFilterBuilder
  // triebe TypeScript in TS2589.
  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeBestand', () => {
  it('liefert die Bestandszeile in Domaenenform und faltet beide Einbettungen', async () => {
    const { client, protokoll } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    const ergebnis = await ladeBestand(client)

    expect(ergebnis).toEqual([
      {
        artikelId: ARTIKEL_ID,
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieName: 'Bier',
        menge: 30,
        mindestbestand: 10,
        unterMindestbestand: false,
        negativ: false,
        aktiv: true,
        glaeserJeFlasche: 1,
      },
    ])

    expect(protokoll.tabelle).toBe('artikel')
    // Gelesen wird VON artikel AUS mit Einbettung, nicht von artikel_bestand
    // aus — nur so liegt `aktiv` (Ruling R2) schon auf der Zeile.
    expect(protokoll.selectSpalten).toBe(SPALTEN)
    expect(protokoll.selectSpalten).not.toMatch(/einkaufspreis/)
    expect(protokoll.selectSpalten).not.toMatch(/\*/)
    expect(protokoll.orderAufrufe).toEqual([['bezeichnung', undefined]])
    // Ruling R2: KEIN Filter auf aktiv in der Datenschicht. Aufgabe 17 filtert.
    expect(protokoll.eqAufrufe).toEqual([])
  })

  it('liefert JEDE Zeile und behaelt die Reihenfolge der Datenbank bei', async () => {
    const { client } = fakeClient({
      data: [
        ZEILE,
        {
          // Spez 3.78: eingeschenkt, 16 Glaeser je Flasche. Ein anderer Wert
          // als in ZEILE, damit eine fest verdrahtete 1 auffiele.
          id: ZWEITE_ARTIKEL_ID,
          bezeichnung: 'Goldkrone',
          groesse: null,
          mindestbestand: 4,
          aktiv: false,
          glaeser_je_flasche: 16,
          kategorie: { bezeichnung: 'Schnaps' },
          artikel_bestand: { menge: 2 },
        },
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    // ZWEI Zeilen in fester Reihenfolge, beide vollstaendig im Literal: Mit nur
    // einer Zeile im Test ueberlebten ein `.slice(0, 1)` und ein `.reverse()`
    // hinter dem map jede Zusicherung. Die Sortierung macht Postgres
    // (.order('bezeichnung')); diese Schicht darf sie weder umdrehen noch
    // Zeilen unterschlagen.
    expect(ergebnis).toEqual([
      {
        artikelId: ARTIKEL_ID,
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieName: 'Bier',
        menge: 30,
        mindestbestand: 10,
        unterMindestbestand: false,
        negativ: false,
        aktiv: true,
        glaeserJeFlasche: 1,
      },
      {
        artikelId: ZWEITE_ARTIKEL_ID,
        bezeichnung: 'Goldkrone',
        groesse: null,
        kategorieName: 'Schnaps',
        menge: 2,
        mindestbestand: 4,
        unterMindestbestand: true,
        negativ: false,
        aktiv: false,
        glaeserJeFlasche: 16,
      },
    ])
  })

  it('liefert auch den deaktivierten Artikel, samt aktiv=false (Ruling R2)', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, aktiv: false }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    expect(ergebnis).toHaveLength(1)
    expect(ergebnis[0]?.aktiv).toBe(false)
  })

  it('markiert menge = mindestbestand NICHT als unter Mindestbestand', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, mindestbestand: 10, artikel_bestand: { menge: 10 } }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    // Das ganze Objekt, nicht nur die zwei Markierungen: ein zusaetzliches
    // oder umbenanntes Feld faellt so ebenfalls auf.
    expect(ergebnis).toEqual([
      {
        artikelId: ARTIKEL_ID,
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieName: 'Bier',
        menge: 10,
        mindestbestand: 10,
        unterMindestbestand: false,
        negativ: false,
        aktiv: true,
        glaeserJeFlasche: 1,
      },
    ])
  })

  it('markiert menge = mindestbestand - 1 als unter Mindestbestand, aber nicht als negativ', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, mindestbestand: 10, artikel_bestand: { menge: 9 } }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    expect(ergebnis[0]?.unterMindestbestand).toBe(true)
    expect(ergebnis[0]?.negativ).toBe(false)
    expect(ergebnis[0]?.menge).toBe(9)
  })

  it('markiert menge = 0 bei mindestbestand = 0 weder als unter Mindestbestand noch als negativ', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, mindestbestand: 0, artikel_bestand: { menge: 0 } }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    expect(ergebnis[0]?.unterMindestbestand).toBe(false)
    expect(ergebnis[0]?.negativ).toBe(false)
  })

  it('markiert menge = -1 bei mindestbestand = 0 als beides', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, mindestbestand: 0, artikel_bestand: { menge: -1 } }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    // Ein negativer Bestand ist immer auch unter Mindestbestand, solange der
    // Mindestbestand nicht negativ ist. Das ist kein Fehler, sondern folgt aus
    // der Ordnung; welche der beiden Markierungen die Seite zeigt, entscheidet
    // Aufgabe 16.
    expect(ergebnis[0]?.unterMindestbestand).toBe(true)
    expect(ergebnis[0]?.negativ).toBe(true)
    expect(ergebnis[0]?.menge).toBe(-1)
  })

  it('liest eine fehlende Bestandseinbettung als 0 und markiert danach', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, mindestbestand: 10, artikel_bestand: null }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    // mindestbestand bewusst 10 und nicht 0: eine 0 ist so von einem
    // undefined/NaN-Unfall unterscheidbar, weil sie die Markierung ausloest.
    expect(ergebnis).toEqual([
      {
        artikelId: ARTIKEL_ID,
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieName: 'Bier',
        menge: 0,
        mindestbestand: 10,
        unterMindestbestand: true,
        negativ: false,
        aktiv: true,
        glaeserJeFlasche: 1,
      },
    ])
  })

  it('ergibt einen leeren Kategorienamen statt eines Absturzes, wenn die Einbettung fehlt', async () => {
    const { client } = fakeClient({
      data: [{ ...ZEILE, kategorie: null }],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeBestand(client)

    expect(ergebnis[0]?.kategorieName).toBe('')
  })

  it('liefert eine leere Liste ohne zu werfen, wenn kein Artikel existiert', async () => {
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    await expect(ladeBestand(client)).resolves.toEqual([])
  })

  it('wirft einen AppError bei einem unerwarteten Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table artikel_bestand', code: '42501' },
      status: 403,
    })

    const fehler = await ladeBestand(client).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // Positiv statt "nicht der andere Satz": TEXT.dauerhaft aus
    // src/lib/errors.ts:55. Eine Zusicherung, die nur EINEN falschen Wert
    // ausschliesst, laesst unendlich viele andere zu.
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
    // Der Status wird WEITERGEREICHT. Ohne diese Zusicherung bliebe ein
    // zuAppError(error) ohne zweites Argument gruen — siehe den Test darunter,
    // wo genau das die Klassifikation kippt.
    expect((fehler as AppError).status).toBe(403)
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await ladeBestand(client).catch((f: unknown) => f)

    // DER FALL, DER DEN STATUS TRAEGT (Muster aus nutzerProfil.test.ts): Ohne
    // Status entscheidet klassifiziere() nur am Wortlaut, und ein gesetzter
    // code ('PGRST301') fuehrt dort zu 'dauerhaft' (src/lib/errors.ts:78-96).
    // 'auth' ist erneut versuchbar, 'dauerhaft' wird als endgueltig
    // angezeigt — die Verwechslung ist N-05, nicht Kosmetik.
    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('korrigiereBestand', () => {
  const ZAEHLUNGEN = [
    { artikelId: ARTIKEL_ID, menge: 12, sollErwartet: 10 },
    { artikelId: ZWEITE_ARTIKEL_ID, menge: 0, sollErwartet: -2 },
  ]

  it('uebersetzt jede Zaehlung in die snake_case-Form der RPC', async () => {
    const { client, protokoll } = fakeClient({
      data: { vorgang_id: VORGANG_ID, gebucht: 2, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    await korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'Inventur Samstag')

    expect(protokoll.rpcName).toBe('bestand_korrigieren')
    // Die VOLLSTAENDIGE Form, samt der inneren Schluessel: ein blosses
    // Durchreichen von `artikelId` bliebe bei einer Zusicherung, die nur den
    // RPC-Namen prueft, gruen — die RPC wies es erst zur Laufzeit mit SK070
    // ab ("Eine Zeile der Zaehlung ist unvollstaendig"), weil sie
    // e ->> 'artikel_id' liest. toEqual mit einem Literal faengt beides:
    // einen fehlenden und einen zusaetzlichen Schluessel.
    expect(protokoll.rpcArgs).toEqual({
      p_vorgang_id: VORGANG_ID,
      p_zaehlungen: [
        { artikel_id: ARTIKEL_ID, menge: 12, soll_erwartet: 10 },
        { artikel_id: ZWEITE_ARTIKEL_ID, menge: 0, soll_erwartet: -2 },
      ],
      p_kommentar: 'Inventur Samstag',
    })
  })

  it('reicht bereits_gebucht=true mit gebucht=0 durch (Wiederholungsversuch)', async () => {
    const { client } = fakeClient({
      data: { vorgang_id: VORGANG_ID, gebucht: 0, bereits_gebucht: true },
      error: null,
      status: 200,
    })

    await expect(korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'Inventur')).resolves.toEqual({
      gebucht: 0,
      bereitsGebucht: true,
    })
  })

  it('reicht bereits_gebucht=false mit gebucht=3 durch', async () => {
    const { client } = fakeClient({
      data: { vorgang_id: VORGANG_ID, gebucht: 3, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    // Ein anderer gebucht-Wert als im Test darueber: eine fest verdrahtete
    // Konstante bliebe sonst in einem der beiden Tests gruen.
    await expect(korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'Inventur')).resolves.toEqual({
      gebucht: 3,
      bereitsGebucht: false,
    })
  })

  it('schickt einen leeren Kommentar als Zeichenkette und nie als null', async () => {
    const { client, protokoll } = fakeClient({
      data: { vorgang_id: VORGANG_ID, gebucht: 0, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    await korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, '')

    const args = protokoll.rpcArgs as Record<string, unknown>
    // hasOwnProperty zusaetzlich zum Wert: ein weggelassenes Feld waere von
    // einem ausdruecklich gesetzten sonst nicht zu unterscheiden. p_kommentar
    // als null ergaebe in der Datenbank 23502 — eine rohe englische
    // Not-Null-Verletzung ohne deutschen Satz, siehe bestand.ts.
    expect(Object.prototype.hasOwnProperty.call(args, 'p_kommentar')).toBe(true)
    expect(args['p_kommentar']).toBe('')
  })

  it('ruft die RPC auch bei leerer Zaehlung auf und reicht deren SK070-Satz unveraendert weiter', async () => {
    const { client, protokoll } = fakeClient({
      data: null,
      error: { message: 'Es wurde nichts gezählt.', code: 'SK070' },
      status: 400,
    })

    const fehler = await korrigiereBestand(client, VORGANG_ID, [], 'Inventur').catch(
      (f: unknown) => f,
    )

    // Keine Vorpruefung im Client: die leere Liste geht los, und die RPC
    // antwortet mit ihrem eigenen deutschen Satz. Ein vorgezogenes "wenn leer,
    // dann nichts tun" waere stilles Scheitern.
    expect(protokoll.rpcName).toBe('bestand_korrigieren')
    expect((protokoll.rpcArgs as Record<string, unknown>)['p_zaehlungen']).toEqual([])
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe('Es wurde nichts gezählt.')
    expect((fehler as AppError).code).toBe('SK070')
    expect((fehler as AppError).status).toBe(400)
    // Gegenrichtung zu Ruling R23/R24 (M1): ein anderer Code als 23514 behaelt
    // den Satz der Datenbank. Die Zusicherung dafuer ist das POSITIVE
    // toBe(...) zwei Zeilen darueber — eine zu weit gefasste Bedingung ("jeder
    // Fehler beim Korrigieren betrifft den Kommentar") ersetzte diesen Satz und
    // wird dort rot. Ein zusaetzliches not.toBe(<Kommentarsatz>) schloesse nur
    // einen von unendlich vielen falschen Werten aus und stuende hier
    // umsonst.
  })

  it('uebersetzt 23514 in den Kommentarsatz mit BEIDEN Grenzen (Ruling R23/R24)', async () => {
    const { client } = fakeClient({
      data: null,
      error: {
        message:
          'new row for relation "bestandskorrektur" violates check constraint "bestandskorrektur_kommentar_gefuellt"',
        details: 'Failing row contains (…, ab, …).',
        code: '23514',
      },
      status: 400,
    })

    const fehler = await korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'ab').catch(
      (f: unknown) => f,
    )

    expect(fehler).toBeInstanceOf(AppError)
    // BEIDE Grenzen im Satz (Ruling R24): zu kurz und laenger als 500 Zeichen
    // kommen aus derselben Bedingung und melden beide 23514, und der Fehler
    // nennt nur den Namen der Bedingung. Auseinanderhalten liesse sich das nur
    // durch Parsen des englischen details-Texts — und ueber Meldungstexte wird
    // hier nie verzweigt, ausschliesslich ueber `code`. Gleicher Wortlaut wie
    // der Kommentar in bestand.ts.
    expect((fehler as AppError).message).toBe(
      'Bitte angeben, womit das Nachzählen zusammenhängt (mindestens drei, höchstens 500 Zeichen).',
    )
    // code bleibt erhalten — verzweigt wird ueber ihn, nicht ueber den Text.
    expect((fehler as AppError).code).toBe('23514')
    expect((fehler as AppError).status).toBe(400)
    // Der technische Text geht nicht verloren, er wandert nur aus der Anzeige
    // in `ursache` (Muster fehlerMitSatz, siehe kategorie.ts).
    expect((fehler as AppError).ursache).toMatch(/bestandskorrektur_kommentar_gefuellt/)
  })

  it('wirft einen AppError bei einem unerwarteten Fehler, ohne einen SK-Satz zu zeigen', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for function bestand_korrigieren', code: '42501' },
      status: 403,
    })

    const fehler = await korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'Inventur').catch(
      (f: unknown) => f,
    )

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // Positiv statt zweier not.toBe: TEXT.dauerhaft (src/lib/errors.ts:55) ist
    // der EINE richtige Wert. Damit ist zugleich ausgeschlossen, dass hier der
    // SK070-Satz oder der Kommentarsatz aus Ruling R23/R24 erscheint — eine zu
    // weit gefasste Fehlerzuordnung faellt auf, ohne dass jeder falsche Wert
    // einzeln aufgezaehlt werden muesste.
    expect((fehler as AppError).message).toBe('Der Vorgang wurde vom Server abgelehnt.')
    expect((fehler as AppError).status).toBe(403)
  })

  it('klassifiziert 401 als auth, weil der Status an zuAppError weitergereicht wird', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    const fehler = await korrigiereBestand(client, VORGANG_ID, ZAEHLUNGEN, 'Inventur').catch(
      (f: unknown) => f,
    )

    // M1 SYMMETRIE: was fuer ladeBestand geprueft wird, wird auch hier
    // geprueft. Eine abgelaufene Anmeldung mitten in der Zaehlung ist kein
    // endgueltiger Fehler — 'auth' ist erneut versuchbar (N-05).
    expect((fehler as AppError).klasse).toBe('auth')
    expect((fehler as AppError).status).toBe(401)
  })
})

describe('trageBruchEin', () => {
  it('ruft bruch_eintragen mit genau den vier Argumentnamen auf', async () => {
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: 'b1', bereits_gebucht: false, bestand_danach: 17 },
      error: null,
      status: 200,
    })

    await trageBruchEin(client, VORGANG_ID, ARTIKEL_ID, 2, 'Kasten gekippt')

    expect(protokoll.rpcName).toBe('bruch_eintragen')
    expect(protokoll.rpcArgs).toEqual({
      p_id: VORGANG_ID,
      p_artikel_id: ARTIKEL_ID,
      p_stueck: 2,
      p_grund: 'Kasten gekippt',
    })
  })

  it('bildet bereits_gebucht und bestand_danach ab', async () => {
    const { client } = fakeClient({
      data: { bewegung_id: 'b1', bereits_gebucht: false, bestand_danach: -2 },
      error: null,
      status: 200,
    })
    await expect(trageBruchEin(client, VORGANG_ID, ARTIKEL_ID, 3, 'Kasten gekippt')).resolves.toEqual({
      bereitsGebucht: false,
      bestandDanach: -2,
    })
  })

  it('reicht den Wiederholungsfall mit bestand_danach null durch', async () => {
    const { client } = fakeClient({
      data: { bewegung_id: 'b1', bereits_gebucht: true, bestand_danach: null },
      error: null,
      status: 200,
    })
    await expect(trageBruchEin(client, VORGANG_ID, ARTIKEL_ID, 3, 'Kasten gekippt')).resolves.toEqual({
      bereitsGebucht: true,
      bestandDanach: null,
    })
  })

  it('zeigt einen SK123-Satz der Datenbank unveraendert', async () => {
    const satz = 'Die Stückzahl muss größer als null sein.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK123' },
      status: 400,
    })

    const fehler = await trageBruchEin(client, VORGANG_ID, ARTIKEL_ID, 0, 'Kasten gekippt').catch(
      (f: unknown) => f,
    )

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(satz)
    expect((fehler as AppError).code).toBe('SK123')
  })

  it('uebersetzt die Tabellenbedingung 23514 in den SK124-Satz', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'new row violates check constraint "bestand_bewegung_grund"', code: '23514' },
      status: 400,
    })

    const fehler = await trageBruchEin(client, VORGANG_ID, ARTIKEL_ID, 1, 'ab').catch(
      (f: unknown) => f,
    )

    expect((fehler as AppError).message).toBe(
      'Bitte kurz angeben, was passiert ist, mit mindestens drei Zeichen.',
    )
    expect((fehler as AppError).code).toBe('23514')
    expect((fehler as AppError).ursache).toMatch(/bestand_bewegung_grund/)
  })
})

describe('ladeBruchliste', () => {
  const ZEILE_BRUCH = {
    id: 'b1',
    artikel_id: ARTIKEL_ID,
    artikel_name: 'Pils 0,5 l',
    stueck: 2,
    grund: 'Kasten gekippt',
    eingetragen_von: 'Anna',
    eingetragen_am: '2026-11-24T10:00:00+00:00',
  }

  it('bildet alle sieben Felder ab und reicht grenze durch', async () => {
    const { client, protokoll } = fakeClient({ data: [ZEILE_BRUCH], error: null, status: 200 })

    const liste = await ladeBruchliste(client, 20)

    expect(protokoll.rpcName).toBe('bruch_liste')
    expect(protokoll.rpcArgs).toEqual({ p_grenze: 20 })
    expect(liste).toEqual([
      {
        id: 'b1',
        artikelId: ARTIKEL_ID,
        artikelName: 'Pils 0,5 l',
        stueck: 2,
        grund: 'Kasten gekippt',
        eingetragenVon: 'Anna',
        eingetragenAm: '2026-11-24T10:00:00+00:00',
      },
    ])
  })

  it('nimmt 50 als Vorgabe', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })
    await expect(ladeBruchliste(client)).resolves.toEqual([])
    expect(protokoll.rpcArgs).toEqual({ p_grenze: 50 })
  })

  it('wirft einen AppError bei einem Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })
    const fehler = await ladeBruchliste(client).catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('auth')
  })
})
