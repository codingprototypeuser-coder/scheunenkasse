import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { bucheInventur, ladeInventurBericht, ladeInventuren, ladeZaehlvorlage } from './inventur'

/**
 * ladeZaehlvorlage baut auf ladeBestand auf (Ruling R2 aus Etappe 4: kein
 * zweiter Ladeweg). Geprueft wird deshalb die Abbildung, nicht PostgREST.
 */
vi.mock('./bestand')
import { ladeBestand } from './bestand'

const INVENTUR_ID = '66666666-6666-4666-8666-000000000001'
const PILS_ID = '22222222-2222-4222-8222-000000000001'
const RADLER_ID = '22222222-2222-4222-8222-000000000002'

interface Antwort { data: unknown; error: unknown; status: number }

/** Aufzeichnender Ersatz fuer client.rpc(name, args). */
function fakeClient(antwort: Antwort) {
  const protokoll: { rpcName?: string; rpcArgs?: unknown } = {}
  const client = {
    rpc(name: string, args?: unknown) {
      protokoll.rpcName = name
      protokoll.rpcArgs = args
      return Promise.resolve(antwort)
    },
  } as unknown as Kassenclient
  return { client, protokoll }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('ladeZaehlvorlage', () => {
  it('nimmt nur aktive Artikel und traegt den laufenden Bestand als Soll', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', menge: 48,
        mindestbestand: 10, unterMindestbestand: false, negativ: false, aktiv: true },
      { artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', menge: 3,
        mindestbestand: 10, unterMindestbestand: true, negativ: false, aktiv: false },
    ])

    const zeilen = await ladeZaehlvorlage({} as Kassenclient)

    expect(zeilen).toEqual([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48 },
    ])
  })

  it('traegt einen negativen Bestand unveraendert als Soll — F-35, den raeumt die Inventur auf', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: null, kategorieName: 'Bier', menge: -2,
        mindestbestand: 0, unterMindestbestand: true, negativ: true, aktiv: true },
    ])

    const zeilen = await ladeZaehlvorlage({} as Kassenclient)
    expect(zeilen[0]?.sollMenge).toBe(-2)
  })
})

describe('bucheInventur', () => {
  it('ruft inventur_buchen mit snake_case-Schluesseln und der Client-Kennung', async () => {
    const { client, protokoll } = fakeClient({
      data: { bereits_gebucht: false, positionen: 2, bewegungen: 1 }, error: null, status: 200,
    })

    const antwort = await bucheInventur(client, {
      id: INVENTUR_ID,
      zaehlungen: [
        { artikelId: PILS_ID, istMenge: 48, sollErwartet: 48 },
        { artikelId: RADLER_ID, istMenge: 27, sollErwartet: 30 },
      ],
      bemerkung: 'Sommerinventur',
    })

    expect(protokoll.rpcName).toBe('inventur_buchen')
    expect(protokoll.rpcArgs).toEqual({
      p_inventur_id: INVENTUR_ID,
      p_zaehlungen: [
        { artikel_id: PILS_ID, ist_menge: 48, soll_erwartet: 48 },
        { artikel_id: RADLER_ID, ist_menge: 27, soll_erwartet: 30 },
      ],
      p_bemerkung: 'Sommerinventur',
    })
    expect(antwort).toEqual({ bereitsGebucht: false, positionen: 2, bewegungen: 1 })
  })

  it('schickt ohne Bemerkung p_bemerkung null', async () => {
    const { client, protokoll } = fakeClient({
      data: { bereits_gebucht: true, positionen: 1, bewegungen: 0 }, error: null, status: 200,
    })

    const antwort = await bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] })

    expect((protokoll.rpcArgs as { p_bemerkung: unknown }).p_bemerkung).toBeNull()
    expect(antwort.bereitsGebucht).toBe(true)
  })

  it('reicht den SK061-Satz des Servers unveraendert weiter', async () => {
    const satz =
      'Bei Pils 0,5 l hat sich der Bestand seit dem Zählen geändert. Bitte diesen Artikel erneut zählen.'
    const { client } = fakeClient({ data: null, error: { code: 'SK061', message: satz }, status: 400 })

    await expect(bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] })).rejects.toMatchObject({
      code: 'SK061',
      message: satz,
      klasse: 'dauerhaft',
    })
  })

  it('macht aus einem abgerissenen fetch einen Netzfehler', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'TypeError: Failed to fetch' }, status: 0 })

    const fehler = await bucheInventur(client, { id: INVENTUR_ID, zaehlungen: [] }).catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect((fehler as AppError).klasse).toBe('netz')
  })
})

describe('ladeInventurBericht', () => {
  it('bildet den Bericht in camelCase ab und behaelt null fuer nicht gezaehlte Zeilen', async () => {
    const { client, protokoll } = fakeClient({
      data: {
        id: INVENTUR_ID, gezaehlt_am: '2026-09-15T16:00:00+00:00', person: 'anna.tresen', bemerkung: null,
        anzahl_gezaehlt: 1, anzahl_nicht_gezaehlt: 1, anzahl_abweichungen: 0,
        bewertete_differenz_cent: 0, bewertung_unvollstaendig: false,
        positionen: [
          { artikel_id: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorie: 'Bier', gezaehlt: true,
            soll_menge: 48, ist_menge: 48, differenz: 0, einkaufspreis_cent: 80, differenz_cent: 0 },
          { artikel_id: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorie: 'Bier', gezaehlt: false,
            soll_menge: null, ist_menge: null, differenz: null, einkaufspreis_cent: null, differenz_cent: null },
        ],
      },
      error: null, status: 200,
    })

    const bericht = await ladeInventurBericht(client, INVENTUR_ID)

    expect(protokoll.rpcName).toBe('inventur_bericht')
    expect(protokoll.rpcArgs).toEqual({ p_inventur_id: INVENTUR_ID })
    expect(bericht?.person).toBe('anna.tresen')
    expect(bericht?.positionen[1]).toEqual({
      artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', gezaehlt: false,
      sollMenge: null, istMenge: null, differenz: null, einkaufspreisCent: null, differenzCent: null,
    })
  })

  it('liefert null fuer eine unbekannte Kennung', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeInventurBericht(client, INVENTUR_ID)).toBeNull()
  })
})

describe('ladeInventuren', () => {
  it('bildet die Liste ab', async () => {
    const { client, protokoll } = fakeClient({
      data: [{ id: INVENTUR_ID, gezaehlt_am: '2026-09-15T16:00:00+00:00', person: 'anna.tresen',
               bemerkung: 'Sommer', anzahl_positionen: 4, anzahl_abweichungen: 2 }],
      error: null, status: 200,
    })

    const liste = await ladeInventuren(client)

    expect(protokoll.rpcName).toBe('inventuren')
    expect(liste).toEqual([{ id: INVENTUR_ID, gezaehltAm: '2026-09-15T16:00:00+00:00', person: 'anna.tresen',
                             bemerkung: 'Sommer', anzahlPositionen: 4, anzahlAbweichungen: 2 }])
  })

  it('liefert eine leere Liste, wenn der Server null schickt', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeInventuren(client)).toEqual([])
  })
})
