import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import type { Stornoauftrag } from '../bons/typen'
import { AppError } from '../lib/errors'
import { BONS_JE_SEITE, ladeBonseite, storniereBon, sucheBonNachNummer } from './bon'

/**
 * Die Form, die PostgREST fuer die erste Abfrage liefert — eigenstaendig
 * beschrieben und nicht aus bon.ts bezogen (wie Rohzeile in kasse.test.ts).
 */
interface BonPositionRoh {
  artikel_id: string
  menge: number
  einzelpreis_cent: number
  artikel: { bezeichnung: string; groesse: string | null } | null
}

interface BonzeileRoh {
  id: string
  nummer: number
  jahr: number
  summe_cent: number
  kassiert_am: string
  storniert_bon_id: string | null
  bargeld_zurueck: boolean | null
  nachtraeglich: boolean
  bon_position: BonPositionRoh[]
}

/** Eine Zeile mit ZWEI Positionen, damit Fall 9 die Feldabbildung UND die Arrayabbildung prueft. */
const ZEILE: BonzeileRoh = {
  id: 'b0000000-0000-4000-8000-000000000001',
  nummer: 42,
  jahr: 2026,
  summe_cent: 1250,
  kassiert_am: '2026-09-06T08:13:27+00:00',
  storniert_bon_id: null,
  bargeld_zurueck: null,
  nachtraeglich: false,
  bon_position: [
    {
      artikel_id: 'a-pils',
      menge: 3,
      einzelpreis_cent: 350,
      artikel: { bezeichnung: 'Pils', groesse: '0,5 l' },
    },
    {
      artikel_id: 'a-cola',
      menge: 1,
      einzelpreis_cent: 200,
      artikel: { bezeichnung: 'Cola', groesse: null },
    },
  ],
}

function zeileMit(abweichung: Partial<BonzeileRoh>): BonzeileRoh {
  return { ...ZEILE, ...abweichung }
}

/** Eine Zeile fuer die Seitenfuellung — nur die Kennung wechselt. */
function seitenzeile(index: number): BonzeileRoh {
  return { ...ZEILE, id: `b-${index}`, nummer: 100 + index }
}

function seite(anzahl: number): BonzeileRoh[] {
  return Array.from({ length: anzahl }, (_, i) => seitenzeile(i))
}

/**
 * Exakte Spaltenlisten, hier als LITERAL und nicht aus bon.ts importiert:
 * Ein importierter Wert machte Fall 1 selbsterfuellend und die Mutation, die
 * einstandspreis_cent hinzufuegt, faende keinen Widerspruch mehr.
 */
const BONZEILE_SPALTEN =
  'id,nummer,jahr,summe_cent,kassiert_am,storniert_bon_id,bargeld_zurueck,nachtraeglich,' +
  'bon_position(artikel_id,menge,einzelpreis_cent,artikel(bezeichnung,groesse))'

const STORNOAUFTRAG: Stornoauftrag = {
  gegenbonId: 'g0000000-0000-4000-8000-000000000002',
  bonId: 'b0000000-0000-4000-8000-000000000001',
  bargeldZurueck: true,
  storniertAm: '2026-09-06T09:00:00.000Z',
}

/**
 * nachtraeglich und bereits_gebucht trugen hier urspruenglich BEIDE `false` —
 * zwei gleichtypige Felder mit demselben Wert, an denen `toEqual` eine
 * Vertauschung der beiden Felder in storniereBon nicht bemerkt haette (tsc
 * ebenfalls nicht: beide sind `boolean`). bereits_gebucht steht deshalb auf
 * `true`. Mit nur zwei moeglichen Werten und DREI booleschen Feldern
 * (nachtraeglich, bargeld_zurueck, bereits_gebucht) kollidiert damit
 * zwangslaeufig ein anderes Paar (hier: bargeld_zurueck/bereits_gebucht,
 * beide `true`) — das ist mit drei binaeren Feldern nicht aufloesbar, siehe
 * Fix-Bericht.
 */
const STORNOANTWORT_ROH = {
  gegenbon_id: STORNOAUFTRAG.gegenbonId,
  nummer: 43,
  jahr: 2026,
  summe_cent: -1250,
  preisliste_id: 'pl-standard',
  nachtraeglich: false,
  storniert_bon_id: STORNOAUFTRAG.bonId,
  bargeld_zurueck: true,
  bereits_gebucht: true,
}

/** Kein Abbruch im Regelfall — die meisten Faelle brauchen kein Zeitlimit. */
const OHNE_LIMIT = new AbortController().signal

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/**
 * Aufzeichnender Ersatz fuer den Supabase-Client, im Aufbau wie
 * src/data/kasse.test.ts — mit EINER Abweichung, die dort nicht noetig war:
 * ladeBonseite und sucheBonNachNummer stellen bis zu ZWEI Abfragen ueber
 * DENSELBEN Client (Bonzeilen, dann Gegenbons). Ein fakeClient mit einer
 * einzigen Antwort koennte Fall 11 (die ZWEITE Abfrage scheitert) gar nicht
 * bauen. fakeClient nimmt deshalb eine FOLGE von Antworten und reicht sie der
 * Reihe nach an jeden Abschluss einer Kette (`then` wie `abortSignal`) durch;
 * ist die Folge erschoepft, wiederholt sich die letzte — sonst wuerde eine
 * Mutation, die einen fruehen Ausstieg entfernt (Mutation f), an einer
 * fehlenden zweiten Antwort abstuerzen statt an der Zusicherung, die sie
 * eigentlich pruefen soll (R160).
 */
function fakeClient(...antworten: Antwort[]) {
  let index = 0
  const naechste = (): Antwort => antworten[Math.min(index++, antworten.length - 1)]!

  const protokoll: {
    tabellen: string[]
    selectSpalten: string[]
    eqAufrufe: [string, unknown][]
    orderAufrufe: [string, { ascending?: boolean } | undefined][]
    rangeAufrufe: [number, number][]
    inAufrufe: [string, unknown[]][]
    rpcName?: string
    rpcArgs?: unknown
    signal?: AbortSignal
  } = {
    tabellen: [],
    selectSpalten: [],
    eqAufrufe: [],
    orderAufrufe: [],
    rangeAufrufe: [],
    inAufrufe: [],
  }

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
      range(von: number, bis: number) {
        protokoll.rangeAufrufe.push([von, bis])
        return objekt
      },
      in(spalte: string, werte: unknown[]) {
        protokoll.inAufrufe.push([spalte, werte])
        return objekt
      },
      then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
        return Promise.resolve(naechste()).then(resolve, reject)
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
          return Promise.resolve(naechste())
        },
      }
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeBonseite', () => {
  it('fragt bon mit der vollstaendigen Spaltenliste ab', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeBonseite(client, 0)

    expect(protokoll.tabellen[0]).toBe('bon')
    expect(protokoll.selectSpalten[0]).toBe(BONZEILE_SPALTEN)
  })

  it('sortiert kassiert_am absteigend, id absteigend als Zweitschluessel', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeBonseite(client, 0)

    expect(protokoll.orderAufrufe).toEqual([
      ['kassiert_am', { ascending: false }],
      ['id', { ascending: false }],
    ])
  })

  it('setzt range(0, 49) fuer Seite 0 und range(50, 99) fuer Seite 1', async () => {
    const erste = fakeClient({ data: [], error: null, status: 200 })
    await ladeBonseite(erste.client, 0)
    expect(erste.protokoll.rangeAufrufe).toEqual([[0, 49]])

    const zweite = fakeClient({ data: [], error: null, status: 200 })
    await ladeBonseite(zweite.client, 1)
    expect(zweite.protokoll.rangeAufrufe).toEqual([[50, 99]])
  })

  it('fragt einstandspreis_cent nicht ab', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeBonseite(client, 0)

    expect(protokoll.selectSpalten[0]).not.toContain('einstandspreis')
  })

  it('stellt die zweite Abfrage mit in-Filter ueber die Kennungen der Seite', async () => {
    // Die zweite Antwort traegt einen ECHTEN Gegenbon: Ohne ihn pruefte kein
    // Fall, dass ladeGegenbons seine Zeile auch richtig in einen
    // Gegenbonhinweis uebersetzt — bargeldZurueck koennte am falschen Feld
    // haengen, und alle 14 Faelle blieben trotzdem gruen.
    const { client, protokoll } = fakeClient(
      { data: [ZEILE], error: null, status: 200 },
      {
        data: [{ id: 'g-1', nummer: 99, jahr: 2026, bargeld_zurueck: true, storniert_bon_id: ZEILE.id }],
        error: null,
        status: 200,
      },
    )

    const ergebnis = await ladeBonseite(client, 0)

    expect(protokoll.inAufrufe).toEqual([['storniert_bon_id', [ZEILE.id]]])
    expect(ergebnis.gegenbons.get(ZEILE.id)).toEqual({
      id: 'g-1',
      nummer: 99,
      jahr: 2026,
      bargeldZurueck: true,
    })
  })

  it('stellt keine zweite Abfrage, wenn die Seite leer ist', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeBonseite(client, 0)

    expect(protokoll.tabellen).toEqual(['bon'])
    expect(protokoll.inAufrufe).toEqual([])
  })

  it('gibt weitereMoeglich: true zurueck, wenn genau 50 Zeilen kamen', async () => {
    const { client } = fakeClient(
      { data: seite(BONS_JE_SEITE), error: null, status: 200 },
      { data: [], error: null, status: 200 },
    )

    expect((await ladeBonseite(client, 0)).weitereMoeglich).toBe(true)
  })

  it('gibt weitereMoeglich: false zurueck bei 49 Zeilen', async () => {
    const { client } = fakeClient(
      { data: seite(BONS_JE_SEITE - 1), error: null, status: 200 },
      { data: [], error: null, status: 200 },
    )

    expect((await ladeBonseite(client, 0)).weitereMoeglich).toBe(false)
  })

  it('uebersetzt die Rohzeilen in Bonzeile samt Positionen und Artikelnamen', async () => {
    const { client } = fakeClient(
      { data: [ZEILE], error: null, status: 200 },
      { data: [], error: null, status: 200 },
    )

    const ergebnis = await ladeBonseite(client, 0)

    expect(ergebnis.zeilen).toEqual([
      {
        id: ZEILE.id,
        nummer: ZEILE.nummer,
        jahr: ZEILE.jahr,
        summeCent: ZEILE.summe_cent,
        kassiertAm: ZEILE.kassiert_am,
        storniertBonId: null,
        bargeldZurueck: null,
        nachtraeglich: false,
        positionen: [
          {
            artikelId: 'a-pils',
            menge: 3,
            einzelpreisCent: 350,
            artikelBezeichnung: 'Pils',
            artikelGroesse: '0,5 l',
          },
          {
            artikelId: 'a-cola',
            menge: 1,
            einzelpreisCent: 200,
            artikelBezeichnung: 'Cola',
            artikelGroesse: null,
          },
        ],
      },
    ])
  })

  it('wirft zuAppError, wenn die erste Abfrage einen Fehler meldet', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table bon', code: '42501' },
      status: 403,
    })

    await expect(ladeBonseite(client, 0)).rejects.toBeInstanceOf(AppError)
    await expect(ladeBonseite(client, 0)).rejects.toMatchObject({ code: '42501', status: 403 })
  })

  it('wirft zuAppError, wenn die zweite Abfrage einen Fehler meldet', async () => {
    const { client } = fakeClient(
      { data: [ZEILE], error: null, status: 200 },
      { data: null, error: { message: 'permission denied for table bon', code: '42501' }, status: 403 },
    )

    await expect(ladeBonseite(client, 0)).rejects.toBeInstanceOf(AppError)
    await expect(ladeBonseite(client, 0)).rejects.toMatchObject({ code: '42501', status: 403 })
  })
})

describe('sucheBonNachNummer', () => {
  it('filtert nummer und gibt weitereMoeglich: false zurueck', async () => {
    // storniert_bon_id ist hier gesetzt: die Kennungsliste fuer die
    // Gegenbon-Abfrage bleibt damit leer, und der fruehe Ausstieg greift —
    // eine einzige Antwort genuegt.
    const { client, protokoll } = fakeClient({
      data: [zeileMit({ storniert_bon_id: 'orig-0000-0000-4000-8000-000000000000', bargeld_zurueck: true })],
      error: null,
      status: 200,
    })

    const ergebnis = await sucheBonNachNummer(client, 42)

    expect(protokoll.eqAufrufe).toEqual([['nummer', 42]])
    expect(protokoll.orderAufrufe).toEqual([['jahr', { ascending: false }]])
    expect(ergebnis.weitereMoeglich).toBe(false)
  })
})

describe('storniereBon', () => {
  it('schickt die vier Parameter unter ihren snake_case-Namen und haengt abortSignal an', async () => {
    const { client, protokoll } = fakeClient({ data: STORNOANTWORT_ROH, error: null, status: 200 })
    const signal = new AbortController().signal

    await storniereBon(client, STORNOAUFTRAG, signal)

    expect(protokoll.rpcName).toBe('bon_stornieren')
    expect(protokoll.rpcArgs).toEqual({
      p_gegenbon_id: STORNOAUFTRAG.gegenbonId,
      p_bon_id: STORNOAUFTRAG.bonId,
      p_bargeld_zurueck: STORNOAUFTRAG.bargeldZurueck,
      p_storniert_am: STORNOAUFTRAG.storniertAm,
    })
    // Dasselbe Signal geht durch, nicht ein neu gebautes.
    expect(protokoll.signal).toBe(signal)
  })

  it('uebersetzt die neun Antwortschluessel in Stornoantwort', async () => {
    const { client } = fakeClient({ data: STORNOANTWORT_ROH, error: null, status: 200 })

    expect(await storniereBon(client, STORNOAUFTRAG, OHNE_LIMIT)).toEqual({
      gegenbonId: STORNOANTWORT_ROH.gegenbon_id,
      nummer: STORNOANTWORT_ROH.nummer,
      jahr: STORNOANTWORT_ROH.jahr,
      summeCent: STORNOANTWORT_ROH.summe_cent,
      preislisteId: STORNOANTWORT_ROH.preisliste_id,
      nachtraeglich: STORNOANTWORT_ROH.nachtraeglich,
      storniertBonId: STORNOANTWORT_ROH.storniert_bon_id,
      bargeldZurueck: STORNOANTWORT_ROH.bargeld_zurueck,
      bereitsGebucht: STORNOANTWORT_ROH.bereits_gebucht,
    })
  })
})
