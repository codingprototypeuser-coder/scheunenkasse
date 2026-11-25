import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import type { Auftrag, AktivePreisliste } from '../kasse/typen'
import { kassiereBon, ladeKasse, ladeKassenartikel } from './kasse'
import { ladeVerkaufspreise } from './artikel'
import { ladeAktivePreisliste } from './preisliste'
import { AppError } from '../lib/errors'

vi.mock('./artikel')
vi.mock('./preisliste')

/**
 * Die Form, die PostgREST liefert — hier eigenstaendig beschrieben und nicht
 * aus kasse.ts bezogen. BEIDE Einbettungen sind nullbar: `kategorie: null` und
 * `artikel_bestand: null` sind die Grenzfaelle weiter unten, und ohne diese
 * Angabe leitete TypeScript aus der Mitte einen Typ ohne null ab und wiese
 * genau die beiden Tests ab.
 */
interface Rohzeile {
  id: string
  bezeichnung: string
  groesse: string | null
  kategorie_id: string
  mindestbestand: number
  aktiv: boolean
  kategorie: { id: string; bezeichnung: string; sortierung: number; aktiv: boolean } | null
  artikel_bestand: { menge: number } | null
}

/**
 * Eine Zeile, wie PostgREST sie mit BEIDEN Einbettungen liefert. Die
 * Grenzfaelle stehen in den Tests, nicht hier — diese Zeile ist die Mitte.
 */
const ZEILE: Rohzeile = {
  id: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorie_id: 'k-bier',
  mindestbestand: 10,
  aktiv: true,
  kategorie: { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: true },
  artikel_bestand: { menge: 12 },
}

/** Die Zeile mit gezielten Abweichungen — jeder Grenzfall aendert genau eines. */
function zeileMit(abweichung: Partial<Rohzeile>): Rohzeile {
  return { ...ZEILE, ...abweichung }
}

/**
 * Exakte Spaltenliste. Ein select('*') faellt hier sofort auf, und
 * einkaufspreis_cent (ohne Leserecht, siehe Kopfkommentar von kasse.ts)
 * ebenfalls.
 */
const SPALTEN =
  'id,bezeichnung,groesse,kategorie_id,mindestbestand,aktiv,kategorie(id,bezeichnung,sortierung,aktiv),artikel_bestand(menge)'

const AUFTRAG: Auftrag = {
  bonId: 'b0000000-0000-4000-8000-000000000001',
  positionen: [
    { artikelId: 'a-pils', menge: 3 },
    { artikelId: 'a-cola', menge: 1 },
  ],
  kassiertAm: '2026-09-06T08:13:27.412Z',
  preislisteId: 'pl-standard',
  erwarteteSummeCent: 850,
}

const ANTWORT = {
  bon_id: AUFTRAG.bonId,
  nummer: 17,
  jahr: 2026,
  summe_cent: 850,
  preisliste_id: 'pl-standard',
  nachtraeglich: false,
  bereits_gebucht: false,
}

/** Kein Abbruch im Regelfall — die meisten Tests brauchen kein Zeitlimit. */
const OHNE_LIMIT = new AbortController().signal

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/bestand.test.ts: from()/select()/eq()/order() fuer den Leseweg,
 * rpc(fn, args) fuer die Buchung.
 *
 * ZWEI ABSICHTEN im Protokoll, die man nicht sieht, wenn man nur die
 * Rueckgaben prueft:
 *
 * 1. eq() wird hier nie aufgerufen und trotzdem aufgezeichnet. Ruling R2 sagt,
 *    dass die Datenschicht NICHT auf `aktiv` filtert — nur ein Protokoll, das
 *    einen Filter mitschreiben WUERDE, kann seine Abwesenheit zusichern.
 * 2. Das Ergebnis von rpc() ist ABSICHTLICH nicht selbst awaitbar: Erst
 *    abortSignal() liefert das Versprechen. Waere rpc() schon thenable,
 *    ginge ein Umbau, der `.abortSignal(signal)` verliert, still durch — und
 *    mit ihm die Zeitgrenze der Buchung.
 */
function fakeClient(antwort: Antwort) {
  const protokoll: {
    tabellen: string[]
    selectSpalten: string[]
    eqAufrufe: [string, unknown][]
    orderAufrufe: [string, { ascending?: boolean } | undefined][]
    rpcName?: string
    rpcArgs?: unknown
    signal?: AbortSignal
  } = { tabellen: [], selectSpalten: [], eqAufrufe: [], orderAufrufe: [] }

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
      protokoll.tabellen.push(tabelle)
      return {
        select(spalten: string) {
          protokoll.selectSpalten.push(spalten)
          return bauer()
        },
      }
    },
    rpc(fn: string, args?: unknown) {
      protokoll.rpcName = fn
      protokoll.rpcArgs = args
      return {
        abortSignal(signal: AbortSignal) {
          protokoll.signal = signal
          return Promise.resolve(antwort)
        },
      }
    },
  }

  // Die einzige Zusicherung im gesamten Testlauf, wie in nutzerProfil.test.ts
  // begruendet: ein strukturell passender Ersatztyp fuer PostgrestFilterBuilder
  // triebe TypeScript in TS2589.
  return { client: client as unknown as Kassenclient, protokoll }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ladeKassenartikel', () => {
  it('faltet beide Einbettungen in die Domaenenform und fragt genau die noetigen Spalten ab', async () => {
    const { client, protokoll } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    const ergebnis = await ladeKassenartikel(client)

    expect(ergebnis).toEqual([
      {
        id: 'a-pils',
        bezeichnung: 'Pils',
        groesse: '0,5 l',
        kategorieId: 'k-bier',
        kategorieName: 'Bier',
        kategorieSortierung: 10,
        menge: 12,
        mindestbestand: 10,
        unterMindestbestand: false,
        negativ: false,
        angeboten: true,
      },
    ])
    expect(protokoll.tabellen).toEqual(['artikel'])
    expect(protokoll.selectSpalten).toEqual([SPALTEN])
    expect(protokoll.orderAufrufe).toEqual([['bezeichnung', undefined]])
    // RULING R2: Die Datenschicht filtert nicht. Ein eq('aktiv', true) hier
    // naehme dem Bon-Abgleich genau die Zeilen, an denen er entscheidet.
    expect(protokoll.eqAufrufe).toEqual([])
  })

  it('laesst den deaktivierten Artikel in der Liste und sagt nur, dass er nicht angeboten wird', async () => {
    const { client } = fakeClient({
      data: [zeileMit({ aktiv: false })],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeKassenartikel(client)

    // Er bleibt DRIN: Der Abgleich nach „Artikel verschwunden“ darf nur
    // entfernen, was nicht mehr existiert — kassieren nimmt deaktivierte
    // Artikel an (7.3).
    expect(ergebnis).toHaveLength(1)
    expect(ergebnis[0]?.angeboten).toBe(false)
  })

  it('nimmt den Artikel einer deaktivierten Kategorie aus dem Angebot', async () => {
    const { client } = fakeClient({
      data: [
        zeileMit({
          aktiv: true,
          kategorie: { id: 'k-bier', bezeichnung: 'Bier', sortierung: 10, aktiv: false },
        }),
      ],
      error: null,
      status: 200,
    })

    const ergebnis = await ladeKassenartikel(client)

    expect(ergebnis[0]?.angeboten).toBe(false)
    expect(ergebnis).toHaveLength(1)
  })

  it('zieht die Grenze des Mindestbestands bei GLEICH, nicht bei kleiner-gleich', async () => {
    // F-32 sagt menge < mindestbestand. Genau 10 von 10 ist nicht darunter.
    const { client } = fakeClient({
      data: [zeileMit({ artikel_bestand: { menge: 10 }, mindestbestand: 10 })],
      error: null,
      status: 200,
    })

    expect((await ladeKassenartikel(client))[0]?.unterMindestbestand).toBe(false)
  })

  it('meldet den Bestand einen unter dem Mindestbestand', async () => {
    const { client } = fakeClient({
      data: [zeileMit({ artikel_bestand: { menge: 9 }, mindestbestand: 10 })],
      error: null,
      status: 200,
    })

    expect((await ladeKassenartikel(client))[0]?.unterMindestbestand).toBe(true)
  })

  it('meldet den negativen Bestand als negativ', async () => {
    const { client } = fakeClient({
      data: [zeileMit({ artikel_bestand: { menge: -1 } })],
      error: null,
      status: 200,
    })

    const artikel = (await ladeKassenartikel(client))[0]
    expect(artikel?.negativ).toBe(true)
    expect(artikel?.menge).toBe(-1)
  })

  it('liest die fehlende Bestandszeile als 0 und nicht als unbekannt', async () => {
    const { client } = fakeClient({
      data: [zeileMit({ artikel_bestand: null })],
      error: null,
      status: 200,
    })

    const artikel = (await ladeKassenartikel(client))[0]
    expect(artikel?.menge).toBe(0)
    expect(artikel?.unterMindestbestand).toBe(true)
    expect(artikel?.negativ).toBe(false)
  })

  it('nimmt einen Artikel ohne Kategorie-Einbettung aus dem Angebot', async () => {
    // Fail-closed: Ohne Kategorie weiss niemand, ob sie aktiv ist. Ein
    // stillschweigendes „dann eben angeboten“ stellte einen Artikel an den
    // Tresen, den die Verwaltung abgeschaltet haben koennte.
    const { client } = fakeClient({
      data: [zeileMit({ kategorie: null })],
      error: null,
      status: 200,
    })

    const artikel = (await ladeKassenartikel(client))[0]
    expect(artikel?.kategorieName).toBe('')
    expect(artikel?.kategorieSortierung).toBe(0)
    expect(artikel?.angeboten).toBe(false)
  })

  it('macht aus einem PostgREST-Fehler einen AppError mit Status', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table artikel', code: '42501' },
      status: 403,
    })

    await expect(ladeKassenartikel(client)).rejects.toThrow(AppError)
    await expect(ladeKassenartikel(client)).rejects.toMatchObject({
      code: '42501',
      status: 403,
      klasse: 'dauerhaft',
    })
  })
})

/**
 * Ein Versprechen, das erst auf Zuruf ablehnt — so bestimmt der Test die
 * REIHENFOLGE der Ablehnungen selbst, statt sie dem Zufall der Microtasks zu
 * ueberlassen.
 *
 * Der zweite Zweig auf DASSELBE Versprechen nimmt Node die unbehandelte
 * Ablehnung ab, ohne dem Aufrufer etwas wegzunehmen: `versprechen` lehnt
 * weiter ab. Ohne ihn meldete eine Fassung von ladeKasse, die einen Leser gar
 * nicht erst startet, zusaetzlich eine unhandled rejection — und die rote
 * Zeile, auf die es ankommt, ginge im Rauschen unter.
 */
function ablehnungAufZuruf<T>(fehler: unknown): {
  versprechen: Promise<T>
  ablehnen: () => void
} {
  let ablehnen!: () => void
  const versprechen = new Promise<T>((_, reject) => {
    ablehnen = () => {
      reject(fehler)
    }
  })
  void versprechen.catch(() => undefined)
  return { versprechen, ablehnen }
}

describe('ladeKasse', () => {
  it('buendelt Artikel, Verkaufspreise und Standardliste in einem Zug', async () => {
    const preise = new Map([['a-pils', 350]])
    vi.mocked(ladeVerkaufspreise).mockResolvedValue(preise)
    vi.mocked(ladeAktivePreisliste).mockResolvedValue({
      id: 'pl-standard',
      bezeichnung: 'Normale Preise',
      istStandard: true,
      giltBis: null,
    })
    const { client, protokoll } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    const ergebnis = await ladeKasse(client)

    expect(ergebnis.preise).toBe(preise)
    expect(ergebnis.preisliste).toEqual({
      id: 'pl-standard', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null,
    })
    expect(ergebnis.artikel).toHaveLength(1)
    expect(ergebnis.artikel[0]?.id).toBe('a-pils')

    // Beide Nachbarn bekommen den UEBERGEBENEN Client — importierte sich einer
    // seinen eigenen, liefe die Kasse im Test gegen das Netz.
    expect(vi.mocked(ladeVerkaufspreise)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ladeVerkaufspreise)).toHaveBeenCalledWith(client)
    expect(vi.mocked(ladeAktivePreisliste)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(ladeAktivePreisliste)).toHaveBeenCalledWith(client)

    // Fuer den dritten Leser gibt es keinen Spion — er wohnt im selben Modul.
    // Ihn misst das Protokoll: genau EINE Abfrage, auf artikel, mit SPALTEN.
    expect(protokoll.tabellen).toEqual(['artikel'])
    expect(protokoll.selectSpalten).toEqual([SPALTEN])
  })

  it('reicht den ersten Fehler unveraendert durch — eine Kasse ohne Preise ist keine', async () => {
    const fehler = new AppError(
      'Es ist keine Standardpreisliste hinterlegt. Bitte an die Kassenleitung wenden.',
      { klasse: 'dauerhaft' },
    )
    vi.mocked(ladeVerkaufspreise).mockResolvedValue(new Map())
    vi.mocked(ladeAktivePreisliste).mockRejectedValue(fehler)
    const { client } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    // toBe und nicht toThrow: DERSELBE Fehler, nicht ein gleich aussehender.
    // Eine zweite Runde durch zuAppError ersetzte den Satz durch den
    // Ersatztext der Klasse (Ruling R25).
    await expect(ladeKasse(client)).rejects.toBe(fehler)
  })

  it('laesst bei zwei scheiternden Lesern den ZUERST abgelehnten gewinnen, nicht den zuerst gestarteten', async () => {
    // DER WETTLAUF ALS WETTLAUF. Die drei Leser laufen NEBENEINANDER
    // (Promise.all): Wer zuerst ablehnt, gewinnt. Liefen sie nacheinander,
    // gewaenne immer der erste Leser — aus „der erste Fehler gewinnt“
    // (Ruling R141) wuerde „ladeKassenartikel gewinnt immer“, und die Kasse
    // braeuchte am Tresen drei Roundtrips statt einem.
    //
    // Deshalb scheitern hier ZWEI Leser, und ihre Versprechen werden von Hand
    // in UMGEKEHRTER Reihenfolge abgelehnt: die Preisliste zuerst, obwohl sie
    // als letzte gestartet wird. Nebeneinander gewinnt damit der
    // Preislisten-Fehler, nacheinander der Preis-Fehler. Genau daran — und an
    // nichts sonst — trennen sich die beiden Fassungen.
    const preisFehler = new AppError('Die Preise konnten nicht geladen werden.', {
      klasse: 'dauerhaft',
    })
    const preislisteFehler = new AppError('Die Preisliste konnte nicht geladen werden.', {
      klasse: 'dauerhaft',
    })
    const preise = ablehnungAufZuruf<Map<string, number>>(preisFehler)
    const preisliste = ablehnungAufZuruf<AktivePreisliste>(preislisteFehler)
    vi.mocked(ladeVerkaufspreise).mockReturnValue(preise.versprechen)
    vi.mocked(ladeAktivePreisliste).mockReturnValue(preisliste.versprechen)
    const { client } = fakeClient({ data: [ZEILE], error: null, status: 200 })

    const lauf = ladeKasse(client)

    // Der spaeter gestartete Leser lehnt zuerst ab.
    preisliste.ablehnen()
    preise.ablehnen()

    await expect(lauf).rejects.toBe(preislisteFehler)
  })
})

describe('kassiereBon', () => {
  it('bildet den Auftrag auf die benannten Argumente von kassieren ab', async () => {
    const { client, protokoll } = fakeClient({ data: ANTWORT, error: null, status: 200 })
    const signal = new AbortController().signal

    await kassiereBon(client, AUFTRAG, signal)

    expect(protokoll.rpcName).toBe('kassieren')
    expect(protokoll.rpcArgs).toEqual({
      p_bon_id: 'b0000000-0000-4000-8000-000000000001',
      p_positionen: [
        { artikel_id: 'a-pils', menge: 3 },
        { artikel_id: 'a-cola', menge: 1 },
      ],
      p_kassiert_am: '2026-09-06T08:13:27.412Z',
      p_preisliste_id: 'pl-standard',
      p_erwartete_summe_cent: 850,
    })
    // menge als JSON-ZAHL: Die RPC liest `e ->> 'menge'` und prueft 1..999
    // (SK014). Eine Zeichenkette kaeme dort als Text an.
    const args = protokoll.rpcArgs as { p_positionen: { menge: unknown }[] }
    expect(typeof args.p_positionen[0]?.menge).toBe('number')
    // Das Signal geht durch, nicht ein neu gebautes: Die Seite zieht je Versuch
    // ein frisches AbortSignal.timeout.
    expect(protokoll.signal).toBe(signal)
  })

  it('uebersetzt die Antwort der RPC in die Domaenenform', async () => {
    const { client } = fakeClient({ data: ANTWORT, error: null, status: 200 })

    expect(await kassiereBon(client, AUFTRAG, OHNE_LIMIT)).toEqual({
      bonId: 'b0000000-0000-4000-8000-000000000001',
      nummer: 17,
      jahr: 2026,
      summeCent: 850,
      preislisteId: 'pl-standard',
      nachtraeglich: false,
      bereitsGebucht: false,
    })
  })

  it('reicht bereits_gebucht durch — daran haengt, ob das Geraet den Bon loeschen darf', async () => {
    const { client } = fakeClient({
      data: { ...ANTWORT, bereits_gebucht: true },
      error: null,
      status: 200,
    })

    expect((await kassiereBon(client, AUFTRAG, OHNE_LIMIT)).bereitsGebucht).toBe(true)
  })

  it('stuft den Abbruch ueber den STATUS als netz ein, nicht ueber den Wortlaut', async () => {
    // DER TRAEGER. Die Meldung ist mit Absicht eine, die NETZ_WORTLAUT nicht
    // kennt: So wird dieser Fall einzig dadurch gruen, dass kassiereBon den
    // Status 0 an zuAppError durchreicht. Ohne ihn waere die Buchung
    // `dauerhaft`, der Bon bliebe bearbeitbar — und eine geaenderte Fassung
    // ginge unter derselben Kennung hinaus.
    const { client } = fakeClient({
      data: null,
      error: { message: 'Zeitgrenze', code: '' },
      status: 0,
    })

    const fehler = await kassiereBon(client, AUFTRAG, OHNE_LIMIT).catch((f: unknown) => f)

    // toBeInstanceOf ZUERST und nicht toMatchObject: Ein blosses Objektliteral
    // mit `klasse: 'netz'` erfuellte die Zusicherung genauso — und waere doch
    // der Fehler, den dieser Fall abwehren soll. Nur an einem AppError
    // schliesst zuAppError beim zweiten Durchlauf kurz (R25, errors.ts); ein
    // Literal ginge ohne Status durch die Klassifikation und kaeme als
    // `dauerhaft` heraus. Muster wie im 23503-Fall weiter unten.
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
  })

  it('stuft den echten TimeoutError von AbortSignal.timeout als netz ein', async () => {
    // DER GURT, mit dem Wortlaut, den postgrest-js tatsaechlich liefert.
    const { client } = fakeClient({
      data: null,
      error: { message: 'TimeoutError: The operation was aborted due to timeout', code: '' },
      status: 0,
    })

    const fehler = await kassiereBon(client, AUFTRAG, OHNE_LIMIT).catch((f: unknown) => f)

    // Wie im Fall darueber: die Klasse allein genuegt nicht, sie muss an einem
    // AppError haengen.
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
  })

  it('uebersetzt 23503 in den Satz zum geloeschten Artikel und behaelt Klasse, Code und Status', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'insert or update on table "bon_position" violates foreign key', code: '23503' },
      status: 409,
    })

    const fehler = await kassiereBon(client, AUFTRAG, OHNE_LIMIT).catch((f: unknown) => f)

    // toBeInstanceOf statt toMatchObject, und zwar zuerst: Die KLASSE traegt
    // hier die Wirkung. Nur an einem AppError schliesst zuAppError beim
    // zweiten Durchlauf kurz (Ruling R25, errors.ts) — useAsync ruft ohne
    // Status, ein blosses Objektliteral wuerde neu klassifiziert und dieser
    // Satz durch „Der Vorgang wurde vom Server abgelehnt.“ ersetzt. Muster
    // wie in bestand.test.ts.
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Ein Getränk des Bons wurde inzwischen gelöscht. Die Kasse lädt neu.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    // code und status bleiben erhalten — verzweigt wird ueber den Code, nicht
    // ueber den Text, und ohne Status verloere der Fehler seinen Traeger.
    expect((fehler as AppError).code).toBe('23503')
    expect((fehler as AppError).status).toBe(409)
    // Der technische Text geht nicht verloren, er wandert nur aus der Anzeige
    // in `ursache` (Muster fehlerMitSatz).
    expect((fehler as AppError).ursache).toMatch(/violates foreign key/)
  })

  it('uebersetzt 23502 in denselben Satz — der Ein-Positionen-Bon ohne Artikel', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'null value in column "summe_cent" violates not-null constraint', code: '23502' },
      status: 409,
    })

    const fehler = await kassiereBon(client, AUFTRAG, OHNE_LIMIT).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Ein Getränk des Bons wurde inzwischen gelöscht. Die Kasse lädt neu.',
    )
    expect((fehler as AppError).klasse).toBe('dauerhaft')
    expect((fehler as AppError).code).toBe('23502')
    expect((fehler as AppError).status).toBe(409)
    expect((fehler as AppError).ursache).toMatch(/violates not-null constraint/)
  })

  it('laesst einen SK-Code unveraendert durch', async () => {
    // Die Datenbank formuliert bereits einen deutschen Satz. Eine zweite
    // Uebersetzung hier waere ein zweiter Wortlaut, der beim ersten
    // Umformulieren still auseinanderliefe.
    const { client } = fakeClient({
      data: null,
      error: {
        message: 'Die Preise haben sich seit dem Antippen geändert. Bitte den Bon prüfen.',
        code: 'SK012',
      },
      status: 400,
    })

    const fehler = await kassiereBon(client, AUFTRAG, OHNE_LIMIT).catch((f: unknown) => f)

    // Auch hier die Klasse zuerst: Der Satz kommt unveraendert aus der
    // Datenbank, aber nur als AppError ueberlebt er den zweiten Durchlauf
    // durch zuAppError — sonst ersaeuft ihn der Sammelsatz (R25).
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).toBe(
      'Die Preise haben sich seit dem Antippen geändert. Bitte den Bon prüfen.',
    )
    expect((fehler as AppError).code).toBe('SK012')
    expect((fehler as AppError).klasse).toBe('dauerhaft')
  })
})
