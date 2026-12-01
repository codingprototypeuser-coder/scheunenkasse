import { describe, expect, it } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { bucheBargeld, ladeAbschlussBargeld, ladeBargeld } from './bargeld'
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

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'trinkgeld',
      betragCent: 250,
      kommentar: null,
      anTresor: false,
      zweck: null,
      uebergebenAm: null,
      feierAm: null,
    })

    expect(protokoll.rpcName).toBe('bargeld_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_bewegung_id: KENNUNG,
      p_typ: 'trinkgeld',
      p_betrag_cent: 250,
      p_kommentar: null,
      p_an_tresor: false,
      p_uebergeben_am: null,
      p_zweck: null,
      p_feier_am: null,
    })
  })

  it('meldet eine Wiederholung als bereits gebucht', async () => {
    // N-04: Der zweite Aufruf mit derselben Kennung ist kein Fehler. Wer das
    // hier verschluckte, koennte "schon gebucht" nicht von "gescheitert"
    // unterscheiden.
    // Auf dem Wiederholungsweg nennt die Funktion Zeitpunkt und Marke
    // ausdruecklich nicht: Die gespeicherte Zeile koennte andere Werte tragen
    // als dieser Aufruf, und sie hier zu behaupten waere eine Falschaussage.
    const { client } = fakeClient({
      data: {
        bewegung_id: KENNUNG,
        bereits_gebucht: true,
        uebergeben_am: null,
        nachtraeglich: null,
        warnung: null,
      },
      error: null,
      status: 200,
    })

    expect(
      await bucheBargeld(client, {
        kennung: KENNUNG,
        typ: 'trinkgeld',
        betragCent: 250,
        kommentar: null,
        anTresor: false,
        zweck: null,
        uebergebenAm: null,
        feierAm: null,
      }),
    ).toEqual({ bereitsGebucht: true, uebergebenAm: null, nachtraeglich: null, feierAm: null, warnung: null })
  })

  it('reicht den deutschen Satz der Datenbank unveraendert durch', async () => {
    // SK088 formuliert bereits einen Satz fuer den Tresen. Ein eigener
    // Wortlaut hier waere die zweite Fassung derselben Regel (Ruling R25).
    const satz = 'Bitte angeben, wofür das Geld entnommen wurde, mit mindestens drei Zeichen.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK088' },
      status: 400,
    })

    await expect(bucheBargeld(client, {
        kennung: KENNUNG,
        typ: 'entnahme',
        betragCent: 1000,
        kommentar: null,
        anTresor: false,
        zweck: null,
        uebergebenAm: null,
        feierAm: null,
      })).rejects.toThrow(satz)
  })

  it('haengt bei einer Tresoruebergabe die Zone an den Zeitpunkt', async () => {
    // Ein datetime-local-Feld liefert eine zonenlose Wanduhrzeit. Ohne die
    // Zone rechnete Postgres sie in der Sitzungszone des Servers — das ist
    // UTC, und aus 22:00 wuerde Mitternacht.
    const { client, protokoll } = fakeClient({
      data: {
        bewegung_id: KENNUNG,
        bereits_gebucht: false,
        uebergeben_am: '2026-09-20T20:00:00+02:00',
        nachtraeglich: true,
        warnung: null,
      },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'entnahme',
      betragCent: 30000,
      kommentar: null,
      anTresor: true,
      zweck: null,
      uebergebenAm: '2026-09-20T20:00',
      feierAm: null,
    })

    expect(protokoll.rpcArgs).toEqual({
      p_bewegung_id: KENNUNG,
      p_typ: 'entnahme',
      p_betrag_cent: 30000,
      p_kommentar: null,
      p_an_tresor: true,
      p_uebergeben_am: '2026-09-20T20:00 Europe/Berlin',
      p_zweck: null,
      p_feier_am: null,
    })
  })

  it('macht aus einem leeren Zeitpunkt null und keine halbe Zeichenkette', async () => {
    // Ohne diese Wache ginge ' Europe/Berlin' an PostgREST. Der Cast gegen
    // timestamptz laeuft VOR dem Funktionsrumpf — heraus kaeme ein englisches
    // 22007 statt des deutschen SK057-Satzes.
    const { client, protokoll } = fakeClient({
      data: {
        bewegung_id: KENNUNG,
        bereits_gebucht: false,
        uebergeben_am: '2026-09-20T20:00:00+02:00',
        nachtraeglich: false,
        warnung: null,
      },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'entnahme',
      betragCent: 30000,
      kommentar: null,
      anTresor: true,
      zweck: null,
      uebergebenAm: '',
      feierAm: null,
    })

    expect((protokoll.rpcArgs as { p_uebergeben_am: unknown }).p_uebergeben_am).toBeNull()
  })

  it('reicht die Monatswarnung durch, statt sie zu verschlucken', async () => {
    // Der Bericht ist unveraenderlich und enthaelt diese Uebergabe dann
    // dauerhaft nicht. Sperren waere falsch, stillschweigend durchlassen auch.
    const { client } = fakeClient({
      data: {
        bewegung_id: KENNUNG,
        bereits_gebucht: false,
        uebergeben_am: '2026-08-31T22:00:00+02:00',
        nachtraeglich: true,
        warnung: 'monat_bereits_abgeschlossen',
      },
      error: null,
      status: 200,
    })

    const antwort = await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'entnahme',
      betragCent: 30000,
      kommentar: null,
      anTresor: true,
      zweck: null,
      uebergebenAm: '2026-08-31T22:00',
      feierAm: null,
    })

    expect(antwort.warnung).toBe('monat_bereits_abgeschlossen')
    expect(antwort.nachtraeglich).toBe(true)
  })

  it('schickt den gewaehlten Zweck einer Kassen-Entnahme mit', async () => {
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'entnahme',
      betragCent: 1000,
      kommentar: null,
      anTresor: false,
      uebergebenAm: null,
      feierAm: null,
      zweck: 'feier',
    })

    expect((protokoll.rpcArgs as { p_zweck: unknown }).p_zweck).toBe('feier')
  })

  it('schickt bei einer Tresoruebergabe nie einen Zweck, sondern null', async () => {
    // Review Focus 3: SK127 liesse jede Uebergabe mit Zweck scheitern.
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'entnahme',
      betragCent: 30000,
      kommentar: null,
      anTresor: true,
      uebergebenAm: null,
      feierAm: null,
      zweck: null,
    })

    expect(protokoll.rpcArgs).toHaveProperty('p_zweck', null)
  })

  it('reicht den SK126-Satz der Datenbank unveraendert durch', async () => {
    const satz =
      'Bitte angeben, wofür das Geld entnommen wurde. Fehlt die Auswahl, bitte die Seite neu laden.'
    const { client } = fakeClient({
      data: null,
      error: { message: satz, code: 'SK126' },
      status: 400,
    })

    await expect(
      bucheBargeld(client, {
        kennung: KENNUNG,
        typ: 'entnahme',
        betragCent: 1000,
        kommentar: null,
        anTresor: false,
        uebergebenAm: null,
        feierAm: null,
        zweck: null,
      }),
    ).rejects.toThrow(satz)
  })

  it('schickt bei einer Pauschale ohne geaendertes Datum p_feier_am null', async () => {
    // Spez 3.52, Review Focus 2: Unveraendert nimmt der Server die
    // Buchungszeit. Ein Minutenwert vom Geraet wiche um Sekunden ab.
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: false, feier_am: '2026-12-01T17:30:12+00:00' },
      error: null,
      status: 200,
    })

    await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'pauschale',
      betragCent: 5000,
      kommentar: 'Geburtstag Jana',
      anTresor: false,
      uebergebenAm: null,
      zweck: null,
      feierAm: null,
    })

    expect(protokoll.rpcArgs).toEqual({
      p_bewegung_id: KENNUNG,
      p_typ: 'pauschale',
      p_betrag_cent: 5000,
      p_kommentar: 'Geburtstag Jana',
      p_an_tresor: false,
      p_uebergeben_am: null,
      p_zweck: null,
      p_feier_am: null,
    })
  })

  it('haengt an ein geaendertes Datum der Feier die Zone und liest es aus der Antwort', async () => {
    // Dieselbe Wanduhrzeit-Regel wie beim Tresor: ohne Zone rechnete
    // Postgres in UTC.
    const { client, protokoll } = fakeClient({
      data: {
        bewegung_id: KENNUNG,
        bereits_gebucht: false,
        uebergeben_am: null,
        nachtraeglich: false,
        feier_am: '2026-12-06T17:00:00+00:00',
        warnung: null,
      },
      error: null,
      status: 200,
    })

    const antwort = await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'pauschale',
      betragCent: 5000,
      kommentar: 'Geburtstag Jana',
      anTresor: false,
      uebergebenAm: null,
      zweck: null,
      feierAm: '2026-12-06T18:00',
    })

    expect((protokoll.rpcArgs as { p_feier_am: unknown }).p_feier_am).toBe('2026-12-06T18:00 Europe/Berlin')
    expect(antwort.feierAm).toBe('2026-12-06T17:00:00+00:00')
  })

  it('macht aus einem leeren Datum der Feier null', async () => {
    // Dieselbe Wache wie beim Uebergabezeitpunkt: ' Europe/Berlin' ergaebe
    // ein englisches 22007.
    const { client, protokoll } = fakeClient({
      data: { bewegung_id: KENNUNG, bereits_gebucht: false },
      error: null,
      status: 200,
    })

    const antwort = await bucheBargeld(client, {
      kennung: KENNUNG,
      typ: 'pauschale',
      betragCent: 5000,
      kommentar: 'Geburtstag Jana',
      anTresor: false,
      uebergebenAm: null,
      zweck: null,
      feierAm: '',
    })

    expect((protokoll.rpcArgs as { p_feier_am: unknown }).p_feier_am).toBeNull()
    // Eine Antwort ohne den Schluessel ergibt null und nicht undefined.
    expect(antwort.feierAm).toBeNull()
  })

  it('wirft einen AppError und keinen rohen PostgREST-Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'kaputt', code: 'SK087' },
      status: 400,
    })

    await expect(bucheBargeld(client, {
        kennung: KENNUNG,
        typ: 'einlage',
        betragCent: 0,
        kommentar: null,
        anTresor: false,
        zweck: null,
        uebergebenAm: null,
        feierAm: null,
      })).rejects.toBeInstanceOf(AppError)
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
          uebergeben_am: null,
          nachtraeglich: false,
          person: 'Anna',
          kommentar: 'Wechselgeld geholt',
          zweck: null,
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
        uebergebenAm: null,
        feierAm: null,
        nachtraeglich: false,
        person: 'Anna',
        kommentar: 'Wechselgeld geholt',
        zweck: null,
      },
    ])
  })

  it('traegt den Uebergabezeitpunkt und die Marke einer Tresoruebergabe', async () => {
    // Die Liste fenstert auf gebucht_am: Eine nachgetragene Uebergabe steht
    // darin, obwohl sie den Soll dieser Periode nicht senkt. Ohne die Marke
    // waere das am Tresen eine Zahl ohne Erklaerung.
    const { client } = fakeClient({
      data: [
        {
          id: 'g-3',
          typ: 'entnahme',
          betrag_cent: 30000,
          gebucht_am: '2026-09-09T17:10:00+00:00',
          uebergeben_am: '2026-09-08T19:00:00+00:00',
          nachtraeglich: true,
          person: 'Anna',
          kommentar: null,
        },
      ],
      error: null,
      status: 200,
    })

    const zeile = (await ladeBargeld(client))[0]
    expect(zeile?.uebergebenAm).toBe('2026-09-08T19:00:00+00:00')
    expect(zeile?.nachtraeglich).toBe(true)
  })

  it('haelt einen fehlenden Kommentar als null fest', async () => {
    const { client } = fakeClient({
      data: [
        {
          id: 'g-2',
          typ: 'trinkgeld',
          betrag_cent: 350,
          gebucht_am: '2026-09-09T17:05:00+00:00',
          uebergeben_am: null,
          nachtraeglich: false,
          person: 'Anna',
          kommentar: null,
        },
      ],
      error: null,
      status: 200,
    })

    expect((await ladeBargeld(client))[0]?.kommentar).toBeNull()
  })

  it('bildet den Zweck einer Entnahme ab, in der Periode und im Abschluss', async () => {
    const roh = {
      id: 'g-4',
      typ: 'entnahme',
      betrag_cent: 1500,
      gebucht_am: '2026-09-09T17:20:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: 'Anna',
      kommentar: null,
      zweck: 'baumaterial',
    }
    const a = fakeClient({ data: [roh], error: null, status: 200 })
    expect((await ladeBargeld(a.client))[0]?.zweck).toBe('baumaterial')

    const b = fakeClient({ data: [roh], error: null, status: 200 })
    expect((await ladeAbschlussBargeld(b.client, 'x'))[0]?.zweck).toBe('baumaterial')
  })

  it('haelt einen fehlenden Zweck als null fest, auch bei alten Zeilen', async () => {
    const { client } = fakeClient({
      data: [
        {
          id: 'g-5',
          typ: 'entnahme',
          betrag_cent: 500,
          gebucht_am: '2026-09-09T17:25:00+00:00',
          uebergeben_am: null,
          nachtraeglich: false,
          person: 'Anna',
          kommentar: 'alt',
          zweck: null,
        },
        {
          id: 'g-6',
          typ: 'entnahme',
          betrag_cent: 500,
          gebucht_am: '2026-09-09T17:26:00+00:00',
          uebergeben_am: null,
          nachtraeglich: false,
          person: 'Anna',
          kommentar: 'ohne Schluessel',
        },
      ],
      error: null,
      status: 200,
    })

    const zeilen = await ladeBargeld(client)
    expect(zeilen[0]?.zweck).toBeNull()
    expect(zeilen[1]?.zweck).toBeNull()
  })

  it('bildet das Datum der Feier ab, in der Periode und im Abschluss', async () => {
    const roh = {
      id: 'g-7',
      typ: 'pauschale',
      betrag_cent: 5000,
      gebucht_am: '2026-12-01T17:30:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: 'Anna',
      kommentar: 'Geburtstag Jana',
      zweck: null,
      feier_am: '2026-12-06T17:00:00+00:00',
    }
    const a = fakeClient({ data: [roh], error: null, status: 200 })
    expect((await ladeBargeld(a.client))[0]?.feierAm).toBe('2026-12-06T17:00:00+00:00')

    const b = fakeClient({ data: [roh], error: null, status: 200 })
    expect((await ladeAbschlussBargeld(b.client, 'x'))[0]?.feierAm).toBe('2026-12-06T17:00:00+00:00')
  })

  it('haelt ein fehlendes Datum der Feier als null fest, auch ohne Schluessel', async () => {
    // Zeilen aelterer Funktionsstaende tragen den Schluessel nicht.
    const { client } = fakeClient({
      data: [
        {
          id: 'g-8',
          typ: 'einlage',
          betrag_cent: 500,
          gebucht_am: '2026-09-09T17:25:00+00:00',
          uebergeben_am: null,
          nachtraeglich: false,
          person: 'Anna',
          kommentar: 'Wechselgeld',
        },
      ],
      error: null,
      status: 200,
    })

    expect((await ladeBargeld(client))[0]?.feierAm).toBeNull()
  })

  it('gibt bei leerer Antwort eine leere Liste zurueck und wirft nicht', async () => {
    // Ohne Periode antwortet die Funktion mit []. Das ist der Zustand "die
    // Kasse wurde noch nicht eroeffnet" und kein Fehler.
    const { client } = fakeClient({ data: [], error: null, status: 200 })

    expect(await ladeBargeld(client)).toEqual([])
  })
})
