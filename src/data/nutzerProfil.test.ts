import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { ladeNutzerProfil } from './nutzerProfil'
import { AppError } from '../lib/errors'

const AUTH_ID = '11111111-1111-4111-8111-111111111111'

const ZEILE = {
  id: '22222222-2222-4222-8222-222222222222',
  auth_user_id: AUTH_ID,
  anzeigename: 'Anna',
  rolle: 'verwalter',
  aktiv: true,
}

interface Antwort {
  data: unknown
  error: unknown
  status: number
}

/** Kein Abbruch im Regelfall — die meisten Tests brauchen kein Zeitlimit. */
const OHNE_LIMIT = new AbortController().signal

/**
 * Kleinster Ersatz fuer den Supabase-Client. Er zeichnet auf, wonach gefragt
 * wurde — sonst prueft der Test nur, dass irgendetwas zurueckkommt, und eine
 * Abfrage gegen die falsche Spalte faellt nicht auf.
 */
function fakeClient(antwort: Antwort | null) {
  const protokoll: { tabelle?: string; spalte?: string; wert?: unknown; signal?: AbortSignal } = {}
  const client = {
    from(tabelle: string) {
      protokoll.tabelle = tabelle
      return {
        select() {
          return {
            eq(spalte: string, wert: unknown) {
              protokoll.spalte = spalte
              protokoll.wert = wert
              return {
                abortSignal(signal: AbortSignal) {
                  protokoll.signal = signal
                  return {
                    maybeSingle: () =>
                      new Promise<Antwort>((aufloesen) => {
                        if (antwort !== null) return aufloesen(antwort)
                        // Haengende Abfrage: Sie endet nur, wenn das Signal
                        // abbricht. postgrest-js meldet einen gescheiterten
                        // fetch nicht als Wurf, sondern als regulaere Antwort
                        // mit status 0 — genau das bildet der Ersatz nach.
                        signal.addEventListener('abort', () =>
                          aufloesen({
                            data: null,
                            error: { message: 'AbortError: signal timed out', code: '' },
                            status: 0,
                          }),
                        )
                      }),
                  }
                },
              }
            },
          }
        },
      }
    },
  }
  // Die einzige Zusicherung im gesamten Testlauf. Der Ersatz erfuellt genau
  // die vier Methoden, die ladeNutzerProfil benutzt; den vollstaendigen
  // SupabaseClient nachzubauen waere Beiwerk ohne Aussage.
  return { client: client as unknown as SupabaseClient, protokoll }
}

describe('vorhandenes Profil', () => {
  it('liefert das Profil in Domaenenform', async () => {
    const { client } = fakeClient({ data: ZEILE, error: null, status: 200 })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).resolves.toEqual({
      id: '22222222-2222-4222-8222-222222222222',
      anzeigename: 'Anna',
      rolle: 'verwalter',
      aktiv: true,
    })
  })

  it('fragt nutzer_profil ueber auth_user_id ab', async () => {
    const { client, protokoll } = fakeClient({ data: ZEILE, error: null, status: 200 })

    await ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)

    // Ueber id statt auth_user_id zu filtern liefe ins Leere: Das sind zwei
    // verschiedene Schluessel, und die Lesepolicy vergleicht auth_user_id.
    expect(protokoll).toMatchObject({
      tabelle: 'nutzer_profil',
      spalte: 'auth_user_id',
      wert: AUTH_ID,
    })
    // Die Zeitgrenze ist Teil des Vertrags, nicht Beiwerk.
    expect(protokoll.signal).toBeDefined()
  })

  it('gibt ein deaktiviertes Profil zurueck statt es zu verschlucken', async () => {
    // Der Unterschied zwischen "gesperrt" und "gar kein Profil" ist genau der,
    // den die Anmeldung dem Nutzer erklaeren muss.
    const { client } = fakeClient({
      data: { ...ZEILE, aktiv: false },
      error: null,
      status: 200,
    })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).resolves.toMatchObject({ aktiv: false })
  })
})

describe('kein Profil', () => {
  it('liefert null, wenn keine Zeile kommt', async () => {
    // Der Fall bei Anlage ueber das Dashboard, wenn der Trigger nicht lief —
    // und der Fall, den die Lesepolicy erzeugt. Beides ist kein Fehler.
    const { client } = fakeClient({ data: null, error: null, status: 200 })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).resolves.toBeNull()
  })
})

describe('Zeitgrenze', () => {
  it('bricht eine haengende Abfrage ab und meldet sie als Netzfehler', async () => {
    // Ohne Zeitgrenze bleibt die Anwendung bei einem Uplink, der Pakete
    // verschluckt (Gastnetz mit Portalseite, tote Leitung), fuer immer in
    // 'profil_laedt' stehen — und dort gibt es weder Abmelden noch einen
    // zweiten Anlauf. F-04 waere verletzt.
    const { client, protokoll } = fakeClient(null)

    const fehler = await ladeNutzerProfil(client, AUTH_ID, AbortSignal.timeout(20)).catch(
      (f: unknown) => f,
    )

    expect(protokoll.signal).toBeDefined()
    expect(fehler).toMatchObject({ klasse: 'netz' })
    expect((fehler as Error).message).toMatch(/Netzverbindung/)
  })
})

describe('Fehler', () => {
  it('wirft bei abgerissener Verbindung einen Netzfehler', async () => {
    // postgrest-js wirft bei fehlgeschlagenem fetch nicht, sondern antwortet
    // regulaer mit status 0. Der Status ist das verlaessliche Signal.
    const { client } = fakeClient({
      data: null,
      error: { message: 'TypeError: Failed to fetch', code: '' },
      status: 0,
    })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).rejects.toMatchObject({ klasse: 'netz' })
  })

  it('wirft bei abgelaufenem Token einen Auth-Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301' },
      status: 401,
    })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).rejects.toMatchObject({ klasse: 'auth' })
  })

  it('wirft bei einer Ablehnung einen dauerhaften Fehler', async () => {
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table nutzer_profil', code: '42501' },
      status: 403,
    })

    await expect(ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT)).rejects.toMatchObject({ klasse: 'dauerhaft' })
  })

  it('wirft einen AppError mit deutschem Satz', async () => {
    // Angezeigt wird message unveraendert. Englischer Postgres-Klartext waere
    // am Tresen unbrauchbar.
    const { client } = fakeClient({
      data: null,
      error: { message: 'permission denied for table nutzer_profil', code: '42501' },
      status: 403,
    })

    const fehler = await ladeNutzerProfil(client, AUTH_ID, OHNE_LIMIT).catch((f: unknown) => f)

    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).message).not.toMatch(/permission denied/)
    expect((fehler as AppError).message).toMatch(/abgelehnt/)
    // Der technische Text geht nicht verloren, er wandert nur aus der Anzeige
    // in die Ursache.
    expect((fehler as AppError).ursache).toMatch(/permission denied/)
  })
})
