import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  bucheAbschluss,
  bucheKorrektur,
  gegenzeichneNachtraeglich,
  ladeAbschluesse,
  ladeAbschlusszeile,
  ladeWartendeAbschluesse,
  ladeAbschlussdetail,
  ladeBeteiligte,
  ladeGegenzeichner,
  ladePeriode,
} from './kassenabschluss'
import { AppError } from '../lib/errors'

const ABSCHLUSS_ID = 'aa111111-1111-4111-8111-111111111111'
const ZEICHNER_ID = 'cc111111-1111-4111-8111-111111111111'
const KORREKTUR_ID = 'kk111111-1111-4111-8111-111111111111'

/** Testkopie der Spalten der Sicht (genau ein Leser — sonst TS6133). */
const VERLAUF_SPALTEN =
  'id,nutzer_id,zeitraum_von,zeitraum_bis,abgeschlossen_am,soll_cent,ist_cent,' +
  'differenz_cent,uebergabe_cent,wechselgeld_start_cent,wechselgeld_rest_cent,' +
  'soll_korrigiert_cent,ist_korrigiert_cent,uebergabe_korrigiert_cent,' +
  'differenz_korrigiert_cent,korrigiert,gegenzeichner_id,gegengezeichnet_am,' +
  'anlass_art,anlass_notiz,bestaetigung_pflichtig,bestaetigt_von,bestaetigt_am'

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

/**
 * Wie fakeClient, aber mit `eq` und einer Antwort JE TABELLE.
 * ladeAbschlussdetail fragt zwei Tabellen nacheinander; ein Ersatz mit einer
 * einzigen Antwort koennte nicht zeigen, dass die zweite ueberhaupt gefragt
 * wurde — und genau das ist hier die Zusicherung.
 */
function fakeClientJeTabelle(antworten: Record<string, Antwort>) {
  const protokoll: {
    tabellen: string[]
    spalten: Record<string, string>
    eqAufrufe: Array<[string, string, unknown]>
    orderAufrufe: Array<[string, string, { ascending?: boolean } | undefined]>
  } = { tabellen: [], spalten: {}, eqAufrufe: [], orderAufrufe: [] }

  function bauer(tabelle: string) {
    const objekt = {
      eq(spalte: string, wert: unknown) {
        protokoll.eqAufrufe.push([tabelle, spalte, wert])
        return objekt
      },
      order(spalte: string, optionen?: { ascending?: boolean }) {
        protokoll.orderAufrufe.push([tabelle, spalte, optionen])
        return objekt
      },
      then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
        const antwort = antworten[tabelle] ?? { data: [], error: null, status: 200 }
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
          protokoll.spalten[tabelle] = spalten
          return bauer(tabelle)
        },
      }
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

/**
 * Eine Verlaufszeile aus der Sicht, in Rohform. Die Faelle aendern daran nur,
 * was sie pruefen.
 *
 * Zwei Geschwisterfelder waren urspruenglich gleich befuellt
 * (`abgeschlossen_am` = `zeitraum_bis`, `wechselgeld_start_cent` =
 * `wechselgeld_rest_cent`) und damit gegen eine Vertauschung blind: toEqual
 * haette sie nicht gemerkt. Jetzt hat jedes Zahlen- und Zeitfeld einen eigenen
 * Wert — bis auf die Beziehung, die die Tabelle selbst erzwingt
 * (`kassenabschluss_uebergabe_arithmetik`):
 * uebergabe_cent = ist_cent - wechselgeld_rest_cent (9500 - 2000 = 7500).
 */
const STAND_ROH = {
  id: 'aa111111-1111-4111-8111-111111111111',
  nutzer_id: 'bb111111-1111-4111-8111-111111111111',
  zeitraum_von: '2026-09-10T17:00:00+00:00',
  zeitraum_bis: '2026-09-10T21:00:00+00:00',
  abgeschlossen_am: '2026-09-10T21:05:00+00:00',
  soll_cent: 10000,
  ist_cent: 9500,
  differenz_cent: -500,
  uebergabe_cent: 7500,
  wechselgeld_start_cent: 1500,
  wechselgeld_rest_cent: 2000,
  soll_korrigiert_cent: 10000,
  ist_korrigiert_cent: 9500,
  uebergabe_korrigiert_cent: 7500,
  differenz_korrigiert_cent: -500,
  korrigiert: false,
  gegenzeichner_id: null,
  gegengezeichnet_am: null,
  bestaetigung_pflichtig: false,
  bestaetigt_von: null,
  bestaetigt_am: null,
  // Absichtlich UNGLEICH geformte Werte, keine zwei Zeichenketten derselben
  // Gestalt: Eine Vertauschung von anlassArt und anlassNotiz in der Abbildung
  // (etwa anlassNotiz: zeile.anlass_art) faellt so auf. Waeren beide z.B. 'x',
  // bliebe die Probe gegen genau diesen Fehler blind.
  anlass_art: 'probelauf',
  anlass_notiz: 'Sommerfest 2026',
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
      'betrieb',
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

    await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [{ stueckelungCent: 5000, anzahl: 1 }], 0, ZEICHNER_ID, 'betrieb', null)

    expect(protokoll.rpcName).toBe('kassenabschluss_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_abschluss_id: ABSCHLUSS_ID,
      p_zeitraum_von: '2026-09-09T17:00:00+00:00',
      p_zaehlung: [{ stueckelung_cent: 5000, anzahl: 1 }],
      p_wechselgeld_rest_cent: 0,
      p_gegenzeichner_id: ZEICHNER_ID,
      p_anlass_art: 'betrieb',
      p_anlass_notiz: null,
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

    await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [{ stueckelungCent: 1, anzahl: 1 }], 0, null, 'betrieb', null)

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

    const ergebnis = await bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null, 'betrieb', null)

    expect(ergebnis.bereitsGebucht).toBe(true)
    // Und die GESPEICHERTEN Zahlen, nicht neu gerechnete.
    expect(ergebnis.sollCent).toBe(4000)
  })

  it('schickt den behaupteten Zeitraum unveraendert mit — nie ueber ein Date', async () => {
    // Er muss mikrosekundengenau derselbe bleiben; ein Umweg ueber new Date()
    // verloere die Mikrosekunden, und die Datenbank lehnte jeden Abschluss mit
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

    await bucheAbschluss(client, ABSCHLUSS_ID, genau, [{ stueckelungCent: 1, anzahl: 1 }], 0, null, 'betrieb', null)

    expect((protokoll.rpcArgs as Record<string, unknown>).p_zeitraum_von).toBe(genau)
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    const satz = 'Die Kasse wurde nie eröffnet. Bitte zuerst das gezählte Wechselgeld buchen.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK080' },
      status: 400,
    })

    await expect(bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null, 'betrieb', null)).rejects.toThrow(satz)
    await expect(bucheAbschluss(client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00', [], 0, null, 'betrieb', null)).rejects.toBeInstanceOf(AppError)
  })

  it('reicht den Anlass durch und macht aus Leerraum null', async () => {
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

    await bucheAbschluss(
      client, ABSCHLUSS_ID, '2026-09-09T17:00:00+00:00',
      [{ stueckelungCent: 5000, anzahl: 1 }], 0, null, 'probelauf', '   ',
    )

    expect(protokoll.rpcArgs).toEqual({
      p_abschluss_id: ABSCHLUSS_ID,
      p_zeitraum_von: '2026-09-09T17:00:00+00:00',
      p_zaehlung: [{ stueckelung_cent: 5000, anzahl: 1 }],
      p_wechselgeld_rest_cent: 0,
      p_gegenzeichner_id: null,
      p_anlass_art: 'probelauf',
      // Leerraum wird zu null: Die Datenbank wiese ihn mit SK056 ab, und ein
      // versehentliches Leerzeichen ist kein Grund, einen Abschluss zu
      // verweigern. Die RPC prueft trotzdem — es gibt keinen vertrauens-
      // wuerdigen Client (N-13).
      p_anlass_notiz: null,
    })
  })
})

describe('ladeAbschluesse', () => {
  it('liest die SICHT und nicht die Tabelle — sonst bliebe jede Korrektur unsichtbar', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ ...STAND_ROH, soll_korrigiert_cent: 9800, differenz_korrigiert_cent: -300, korrigiert: true }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(protokoll.tabelle).toBe('v_kassenabschluss_stand')
    expect(zeilen[0]?.korrigiert).toBe(true)
    expect(zeilen[0]?.sollKorrigiertCent).toBe(9800)
    expect(zeilen[0]?.differenzKorrigiertCent).toBe(-300)
  })

  it('rechnet die Differenz NICHT selbst, sondern nimmt sie aus der Sicht', async () => {
    // Ein absichtlich widerspruechlicher Datensatz: Ist minus Soll waere -500.
    // Kommt 42 heraus, steht die Rechnung nachweislich in Postgres. Waere die
    // Subtraktion noch im Browser, koennte dieser Fall sie nicht von der
    // richtigen unterscheiden — genau deshalb luegen die Zahlen hier.
    const { client } = fakeClient({
      data: [{ ...STAND_ROH, differenz_cent: 42, differenz_korrigiert_cent: 43 }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.differenzCent).toBe(42)
    expect(zeilen[0]?.differenzKorrigiertCent).toBe(43)
  })

  it('sortiert weiter nach zeitraum_bis absteigend und begrenzt', async () => {
    const { client, protokoll } = fakeClient({ data: [], error: null, status: 200 })

    await ladeAbschluesse(client, 20)

    expect(protokoll.selectSpalten).toBe(VERLAUF_SPALTEN)
    expect(protokoll.orderAufrufe).toEqual([['zeitraum_bis', { ascending: false }]])
    expect(protokoll.limitAufrufe).toEqual([20])
  })

  it('traegt nutzerId und gegengezeichnetAm, die der Verlauf bisher nicht las', async () => {
    // Der Knopf braucht nutzerId, um den eigenen Abschluss zu erkennen; der
    // Dialog braucht den Zeitpunkt. Das Spaltenrecht liess beides laengst zu.
    const { client } = fakeClient({
      data: [{
        ...STAND_ROH,
        gegenzeichner_id: 'cc111111-1111-4111-8111-111111111111',
        gegengezeichnet_am: '2026-09-11T09:00:00+00:00',
      }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.nutzerId).toBe('bb111111-1111-4111-8111-111111111111')
    expect(zeilen[0]?.gegengezeichnet).toBe(true)
    expect(zeilen[0]?.gegengezeichnetAm).toBe('2026-09-11T09:00:00+00:00')
  })

  it('bildet jede Spalte einzeln ab — keine Vertauschung zweier gleich typisierter Geschwisterfelder', async () => {
    // toEqual auf dem GANZEN Objekt statt einzelner Felder: Nur so faellt eine
    // Vertauschung wie istKorrigiertCent: zeile.ist_cent auf. TypeScript haelt
    // sie nicht ab, weil beide Seiten number sind, und jeder Fall oben prueft
    // nur die Felder, um die es ihm geht. Die Fixtur traegt deshalb ein
    // korrigiertes Feld je Sollwert, Istwert und Uebergabe, allesamt
    // verschieden von ihrem Ursprungswert und voneinander.
    const { client } = fakeClient({
      data: [{
        ...STAND_ROH,
        soll_korrigiert_cent: 9800,
        ist_korrigiert_cent: 9650,
        uebergabe_korrigiert_cent: 7650,
        differenz_korrigiert_cent: -150,
        korrigiert: true,
        gegenzeichner_id: ZEICHNER_ID,
        gegengezeichnet_am: '2026-09-11T09:00:00+00:00',
      }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]).toEqual({
      id: 'aa111111-1111-4111-8111-111111111111',
      nutzerId: 'bb111111-1111-4111-8111-111111111111',
      zeitraumVon: '2026-09-10T17:00:00+00:00',
      zeitraumBis: '2026-09-10T21:00:00+00:00',
      abgeschlossenAm: '2026-09-10T21:05:00+00:00',
      sollCent: 10000,
      istCent: 9500,
      differenzCent: -500,
      uebergabeCent: 7500,
      wechselgeldStartCent: 1500,
      wechselgeldRestCent: 2000,
      sollKorrigiertCent: 9800,
      istKorrigiertCent: 9650,
      uebergabeKorrigiertCent: 7650,
      differenzKorrigiertCent: -150,
      korrigiert: true,
      gegengezeichnet: true,
      gegenzeichnerId: ZEICHNER_ID,
      gegengezeichnetAm: '2026-09-11T09:00:00+00:00',
      bestaetigungPflichtig: false,
      bestaetigtVon: null,
      bestaetigtAm: null,
      mitZweiterPerson: true,
      anlassArt: 'probelauf',
      anlassNotiz: 'Sommerfest 2026',
    })
  })

  it('bildet die drei Bestaetigungsspalten einzeln ab', async () => {
    const { client } = fakeClient({
      data: [{
        ...STAND_ROH,
        bestaetigung_pflichtig: true,
        bestaetigt_von: ZEICHNER_ID,
        bestaetigt_am: '2026-11-27T22:00:00+00:00',
      }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.bestaetigungPflichtig).toBe(true)
    expect(zeilen[0]?.bestaetigtVon).toBe(ZEICHNER_ID)
    expect(zeilen[0]?.bestaetigtAm).toBe('2026-11-27T22:00:00+00:00')
  })

  it.each([
    [null, null, false],
    ['2026-09-11T09:00:00+00:00', null, true],
    [null, '2026-11-27T22:00:00+00:00', true],
    ['2026-09-11T09:00:00+00:00', '2026-11-27T22:00:00+00:00', true],
  ])('mitZweiterPerson bei gegengezeichnet_am %s und bestaetigt_am %s ist %s', async (gegen, best, erwartet) => {
    const { client } = fakeClient({
      data: [{
        ...STAND_ROH,
        gegenzeichner_id: gegen === null ? null : ZEICHNER_ID,
        gegengezeichnet_am: gegen,
        bestaetigt_von: best === null ? null : ZEICHNER_ID,
        bestaetigt_am: best,
      }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.mitZweiterPerson).toBe(erwartet)
  })

  it('traegt eine leere Anlassnotiz als null, nicht als undefined oder leere Zeichenkette', async () => {
    // Der Normalfall am Tresen: Die meisten Abschluesse tragen keine
    // Anlassnotiz. null muss durchkommen — undefined liesse toEqual gegen
    // eine falsche Abbildung blind werden, und '' waere eine stille
    // Verfaelschung des gespeicherten Werts.
    const { client } = fakeClient({
      data: [{ ...STAND_ROH, anlass_art: 'schulung', anlass_notiz: null }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeAbschluesse(client, 20)

    expect(zeilen[0]?.anlassArt).toBe('schulung')
    expect(zeilen[0]?.anlassNotiz).toBeNull()
  })
})

/**
 * Aufzeichnender Ersatz mit `eq`, `is` und `maybeSingle` fuer die zwei neuen
 * Lesewege. `limit` ist absichtlich vorhanden, damit ein unerwuenschter Aufruf
 * im Protokoll steht, statt am fehlenden Bauer zu scheitern.
 */
function fakeClientFilter(antwort: Antwort) {
  const protokoll: {
    tabelle?: string
    selectSpalten?: string
    eq: Array<[string, unknown]>
    is: Array<[string, unknown]>
    order: Array<[string, { ascending?: boolean } | undefined]>
    limit: number[]
    maybeSingle: number
  } = { eq: [], is: [], order: [], limit: [], maybeSingle: 0 }

  const objekt = {
    eq(spalte: string, wert: unknown) {
      protokoll.eq.push([spalte, wert])
      return objekt
    },
    is(spalte: string, wert: unknown) {
      protokoll.is.push([spalte, wert])
      return objekt
    },
    order(spalte: string, optionen?: { ascending?: boolean }) {
      protokoll.order.push([spalte, optionen])
      return objekt
    },
    limit(anzahl: number) {
      protokoll.limit.push(anzahl)
      return objekt
    },
    maybeSingle() {
      protokoll.maybeSingle += 1
      return Promise.resolve(antwort)
    },
    then(resolve: (wert: Antwort) => unknown, reject: (grund: unknown) => unknown) {
      return Promise.resolve(antwort).then(resolve, reject)
    },
  }

  const client = {
    from(tabelle: string) {
      protokoll.tabelle = tabelle
      return {
        select(spalten: string) {
          protokoll.selectSpalten = spalten
          return objekt
        },
      }
    },
  }

  return { client: client as unknown as Kassenclient, protokoll }
}

describe('ladeWartendeAbschluesse', () => {
  it('liest die Sicht, nur Pflichtige ohne Bestaetigung, aelteste zuerst, ohne Grenze', async () => {
    const { client, protokoll } = fakeClientFilter({
      data: [{ ...STAND_ROH, bestaetigung_pflichtig: true }],
      error: null,
      status: 200,
    })

    const zeilen = await ladeWartendeAbschluesse(client)

    expect(protokoll.tabelle).toBe('v_kassenabschluss_stand')
    expect(protokoll.selectSpalten).toBe(VERLAUF_SPALTEN)
    expect(protokoll.eq).toEqual([['bestaetigung_pflichtig', true]])
    expect(protokoll.is).toEqual([['bestaetigt_von', null]])
    expect(protokoll.order).toEqual([['zeitraum_bis', { ascending: true }]])
    expect(protokoll.limit).toEqual([])
    expect(zeilen).toHaveLength(1)
    expect(zeilen[0]?.bestaetigungPflichtig).toBe(true)
  })

  it('liefert bei leerer Antwort eine leere Liste', async () => {
    const { client } = fakeClientFilter({ data: null, error: null, status: 200 })

    expect(await ladeWartendeAbschluesse(client)).toEqual([])
  })

  it('reicht einen Fehler ueber zuAppError weiter', async () => {
    const { client } = fakeClientFilter({
      data: null,
      error: { message: 'Fehlersatz', code: 'SK001' },
      status: 400,
    })

    await expect(ladeWartendeAbschluesse(client)).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeAbschlusszeile', () => {
  it('filtert auf die Kennung und nimmt maybeSingle', async () => {
    const { client, protokoll } = fakeClientFilter({
      data: { ...STAND_ROH, id: 'a-1' },
      error: null,
      status: 200,
    })

    const zeile = await ladeAbschlusszeile(client, 'a-1')

    expect(protokoll.tabelle).toBe('v_kassenabschluss_stand')
    expect(protokoll.selectSpalten).toBe(VERLAUF_SPALTEN)
    expect(protokoll.eq).toEqual([['id', 'a-1']])
    expect(protokoll.maybeSingle).toBe(1)
    expect(zeile?.id).toBe('a-1')
  })

  it('liefert null bei leerer Antwort', async () => {
    const { client } = fakeClientFilter({ data: null, error: null, status: 200 })

    expect(await ladeAbschlusszeile(client, 'a-1')).toBeNull()
  })

  it('reicht einen Fehler ueber zuAppError weiter', async () => {
    const { client } = fakeClientFilter({
      data: null,
      error: { message: 'Fehlersatz', code: 'SK001' },
      status: 400,
    })

    await expect(ladeAbschlusszeile(client, 'a-1')).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeAbschlussdetail', () => {
  it('fragt beide Tabellen nach der Abschlusskennung', async () => {
    const { client, protokoll } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: {
        data: [{ stueckelung_cent: 5000, anzahl: 1 }],
        error: null,
        status: 200,
      },
      kassenabschluss_korrektur: {
        data: [
          {
            id: 'kk111111-1111-4111-8111-111111111111',
            nutzer_id: 'bb111111-1111-4111-8111-111111111111',
            feld: 'soll_cent',
            wert_cent: 9800,
            begruendung: 'Zahlendreher im Sollbestand.',
            erstellt_am: '2026-09-10T22:00:00+00:00',
          },
        ],
        error: null,
        status: 200,
      },
    })

    const detail = await ladeAbschlussdetail(client, ABSCHLUSS_ID)

    expect(protokoll.tabellen).toEqual([
      'kassenabschluss_zaehlung',
      'kassenabschluss_korrektur',
    ])
    expect(protokoll.eqAufrufe).toEqual([
      ['kassenabschluss_zaehlung', 'kassenabschluss_id', ABSCHLUSS_ID],
      ['kassenabschluss_korrektur', 'kassenabschluss_id', ABSCHLUSS_ID],
    ])
    expect(detail.zaehlung).toEqual([{ stueckelungCent: 5000, anzahl: 1 }])
    // Volles Objekt statt einzelner Felder: id und nutzerId sind beide
    // UUID-Strings — eine Vertauschung bestuende jede Zusicherung, die nur
    // feld und begruendung prueft.
    expect(detail.korrekturen).toEqual([{
      id: 'kk111111-1111-4111-8111-111111111111',
      nutzerId: 'bb111111-1111-4111-8111-111111111111',
      feld: 'soll_cent',
      wertCent: 9800,
      begruendung: 'Zahlendreher im Sollbestand.',
      erstelltAm: '2026-09-10T22:00:00+00:00',
    }])
  })

  it('gibt leere Listen zurueck, wenn es nichts gibt — nicht null', async () => {
    // Die Maske unterscheidet "dazu gibt es nichts" von "die Abfrage ging
    // schief". null saehe wie das zweite aus, und der Leerzustand mit Satz
    // haette nichts, woran er sich festmachen koennte.
    const { client } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: { data: null, error: null, status: 200 },
      kassenabschluss_korrektur: { data: null, error: null, status: 200 },
    })

    expect(await ladeAbschlussdetail(client, ABSCHLUSS_ID)).toEqual({
      zaehlung: [],
      korrekturen: [],
    })
  })

  it('wirft weiter, wenn die ZWEITE Abfrage scheitert', async () => {
    // Kein stilles Scheitern: Ein halbes Detail waere schlimmer als keins —
    // der Dialog zeigte ein leeres Korrekturfeld und behauptete damit, es gebe
    // keine Korrektur.
    const { client } = fakeClientJeTabelle({
      kassenabschluss_zaehlung: { data: [], error: null, status: 200 },
      kassenabschluss_korrektur: {
        data: null,
        error: { message: 'kaputt', code: '42501' },
        status: 403,
      },
    })

    await expect(ladeAbschlussdetail(client, ABSCHLUSS_ID)).rejects.toBeInstanceOf(AppError)
  })
})

describe('ladeBeteiligte', () => {
  it('ruft public.abschluss_beteiligte mit der Kennung', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: 'bb111111-1111-4111-8111-111111111111', anzeigename: 'anna.tresen' }],
      error: null,
      status: 200,
    })

    expect(await ladeBeteiligte(client, ABSCHLUSS_ID)).toEqual([
      { id: 'bb111111-1111-4111-8111-111111111111', anzeigename: 'anna.tresen' },
    ])
    expect(protokoll.rpcName).toBe('abschluss_beteiligte')
    expect(protokoll.rpcArgs).toEqual({ p_abschluss_id: ABSCHLUSS_ID })
  })

  it('macht aus einer leeren Antwort eine leere Liste', async () => {
    // data: null statt data: [] — sonst prueft dieser Fall den Fallback
    // (data ?? []) nie und bliebe gruen, wenn er fehlte. Der Parallelfall bei
    // ladeAbschlussdetail speist deshalb ebenfalls null.
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeBeteiligte(client, ABSCHLUSS_ID)).toEqual([])
  })

  it('wirft weiter, wenn die Rolle nicht reicht — statt still leer zu bleiben', async () => {
    // SK002 kommt vor, sobald jemand die Funktion ohne Verwalterrolle ruft.
    // Ein leeres Array daraus zu machen, hiesse "es gibt niemanden" zu
    // behaupten, wo "du darfst das nicht sehen" gemeint ist.
    const { client } = fakeClient({
      data: null,
      error: { message: 'Für die Namen an einem Kassenabschluss fehlt Ihnen die Berechtigung.', code: 'SK002' },
      status: 403,
    })

    await expect(ladeBeteiligte(client, ABSCHLUSS_ID)).rejects.toBeInstanceOf(AppError)
  })
})

describe('gegenzeichneNachtraeglich', () => {
  it('ruft die Funktion OHNE Angabe der Person', async () => {
    // Wer zeichnet, ist wer ruft. Ein Parameter hier hiesse, dass jemand einem
    // anderen eine Unterschrift zuschreiben kann, die dieser nie geleistet hat.
    const { client, protokoll } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gezeichnet: false,
        bestaetigt_am: '2026-09-11T09:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)

    expect(protokoll.rpcName).toBe('kassenabschluss_gegenzeichnen')
    expect(protokoll.rpcArgs).toEqual({ p_abschluss_id: ABSCHLUSS_ID })
    expect(ergebnis).toEqual({
      abschlussId: ABSCHLUSS_ID,
      bereitsGezeichnet: false,
      bestaetigtAm: '2026-09-11T09:00:00+00:00',
    })
  })

  it('laesst eine Antwort ohne gegengezeichnet_am durch (alte und neue Form)', async () => {
    const { client } = fakeClient({
      data: { abschluss_id: ABSCHLUSS_ID, bereits_gezeichnet: true, bestaetigt_am: '2026-11-27T22:00:00+00:00' },
      error: null,
      status: 200,
    })

    const ergebnis = await gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)

    expect(ergebnis.bestaetigtAm).toBe('2026-11-27T22:00:00+00:00')
    expect('gegengezeichnetAm' in ergebnis).toBe(false)
  })

  it('reicht bereitsGezeichnet durch, statt daraus einen Fehler zu machen', async () => {
    // N-04: Der zweite Tipp derselben Person ist kein Fehlschlag. Waere er
    // einer, koennte der Client "schon gezeichnet" nicht von "gescheitert"
    // unterscheiden.
    const { client } = fakeClient({
      data: {
        abschluss_id: ABSCHLUSS_ID,
        bereits_gezeichnet: true,
        bestaetigt_am: '2026-09-11T09:00:00+00:00',
      },
      error: null,
      status: 200,
    })

    expect((await gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)).bereitsGezeichnet).toBe(true)
  })

  it('reicht den deutschen Satz aus SK084 unveraendert durch', async () => {
    // zuAppError uebersetzt nichts (Ruling R23/R25); die Datenbank formuliert
    // den Satz, den der Tresen liest.
    const satz = 'Die gegenzeichnende Person muss eine andere sein als die zählende.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK084' },
      status: 400,
    })

    await expect(gegenzeichneNachtraeglich(client, ABSCHLUSS_ID)).rejects.toThrow(satz)
  })
})

describe('bucheKorrektur', () => {
  it('uebergibt jeden Parameter unter seinem snake_case-Namen', async () => {
    // PostgREST sucht die Funktion ueber die NAMEN der uebergebenen Argumente;
    // ein durchgereichtes wertCent traefe gar keine Funktion (42883). Und die
    // RPC prueft p_feld gegen ('soll_cent','ist_cent','uebergabe_cent').
    const { client, protokoll } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        feld: 'ist_cent',
        wert_cent: 9600,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheKorrektur(client, KORREKTUR_ID, ABSCHLUSS_ID, 'ist_cent', 9600, 'Nachgezaehlt, es waren 96 Euro.')

    expect(protokoll.rpcName).toBe('kassenabschluss_korrigieren')
    expect(protokoll.rpcArgs).toEqual({
      p_id: KORREKTUR_ID,
      p_abschluss_id: ABSCHLUSS_ID,
      p_feld: 'ist_cent',
      p_wert_cent: 9600,
      p_begruendung: 'Nachgezaehlt, es waren 96 Euro.',
    })
    // Volles Ergebnis: korrekturId und abschlussId sind beide UUID-Strings —
    // eine Vertauschung wie korrekturId: antwort.abschluss_id traefe kein
    // TypeScript-Netz und bestuende jeden Test, der nur wertCent und
    // bereitsGebucht prueft.
    expect(ergebnis).toEqual({
      korrekturId: KORREKTUR_ID,
      abschlussId: ABSCHLUSS_ID,
      bereitsGebucht: false,
      feld: 'ist_cent',
      wertCent: 9600,
      erstelltAm: '2026-09-11T09:05:00+00:00',
    })
  })

  it('uebergibt einen negativen Wert unveraendert', async () => {
    // Die Uebergabe darf negativ sein — dann sagt die Zahl, wie viel am
    // Wechselgeld fehlt. Ein abs an dieser Stelle waere eine stille Verfaelschung.
    const { client, protokoll } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: false,
        feld: 'uebergabe_cent',
        wert_cent: -500,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheKorrektur(
      client, KORREKTUR_ID, ABSCHLUSS_ID, 'uebergabe_cent', -500,
      'Am Wechselgeld fehlten fuenf Euro.',
    )

    expect((protokoll.rpcArgs as { p_wert_cent: number }).p_wert_cent).toBe(-500)
    expect(ergebnis.wertCent).toBe(-500)
  })

  it('reicht bereitsGebucht mit dem GESPEICHERTEN Wert durch (N-04)', async () => {
    const { client } = fakeClient({
      data: {
        korrektur_id: KORREKTUR_ID,
        abschluss_id: ABSCHLUSS_ID,
        bereits_gebucht: true,
        feld: 'uebergabe_cent',
        wert_cent: -500,
        erstellt_am: '2026-09-11T09:05:00+00:00',
      },
      error: null,
      status: 200,
    })

    const ergebnis = await bucheKorrektur(
      client, KORREKTUR_ID, ABSCHLUSS_ID, 'uebergabe_cent', -900, 'Ein zweiter Versuch.',
    )

    expect(ergebnis.bereitsGebucht).toBe(true)
    expect(ergebnis.wertCent).toBe(-500)
  })

  it('reicht den Satz aus SK053 unveraendert durch', async () => {
    const satz = 'Die Begründung der Korrektur ist zu kurz. Bitte mindestens zehn Zeichen schreiben.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK053' },
      status: 400,
    })

    await expect(
      bucheKorrektur(client, KORREKTUR_ID, ABSCHLUSS_ID, 'soll_cent', 100, 'zu kurz'),
    ).rejects.toThrow(satz)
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
