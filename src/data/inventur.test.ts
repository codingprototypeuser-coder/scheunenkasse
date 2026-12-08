import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { bucheInventur, ladeInventurBericht, ladeInventuren, ladeInventurVergleich, ladeZaehlvorlage } from './inventur'

/**
 * ladeZaehlvorlage baut auf ladeBestand auf (Ruling R2 aus Etappe 4: kein
 * zweiter Ladeweg). Geprueft wird deshalb die Abbildung, nicht PostgREST.
 */
vi.mock('./bestand')
import { ladeBestand } from './bestand'

const INVENTUR_ID = '66666666-6666-4666-8666-000000000001'
const PILS_ID = '22222222-2222-4222-8222-000000000001'
const RADLER_ID = '22222222-2222-4222-8222-000000000002'
const GOLDKRONE_ID = '22222222-2222-4222-8222-000000000003'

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
        mindestbestand: 10, unterMindestbestand: false, negativ: false, aktiv: true, glaeserJeFlasche: 1 },
      { artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier', menge: 3,
        mindestbestand: 10, unterMindestbestand: true, negativ: false, aktiv: false, glaeserJeFlasche: 1 },
      // Spez 3.78: eingeschenkt. Soll und Zaehlung sind dann Glaeser; die
      // Vorlage reicht die Glaeser je Flasche durch, damit die Maske es sagen kann.
      { artikelId: GOLDKRONE_ID, bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieName: 'Schnaps', menge: 21,
        mindestbestand: 16, unterMindestbestand: false, negativ: false, aktiv: true, glaeserJeFlasche: 16 },
    ])

    const zeilen = await ladeZaehlvorlage({} as Kassenclient)

    expect(zeilen).toEqual([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: '0,5 l', kategorieName: 'Bier', sollMenge: 48,
        glaeserJeFlasche: 1 },
      { artikelId: GOLDKRONE_ID, bezeichnung: 'Goldkrone', groesse: '0,7 l', kategorieName: 'Schnaps',
        sollMenge: 21, glaeserJeFlasche: 16 },
    ])
  })

  it('traegt einen negativen Bestand unveraendert als Soll — F-35, den raeumt die Inventur auf', async () => {
    vi.mocked(ladeBestand).mockResolvedValue([
      { artikelId: PILS_ID, bezeichnung: 'Pils', groesse: null, kategorieName: 'Bier', menge: -2,
        mindestbestand: 0, unterMindestbestand: true, negativ: true, aktiv: true, glaeserJeFlasche: 1 },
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

describe('ladeInventurVergleich', () => {
  const ZEILE_ROH = {
    artikel_id: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorie: 'Bier',
    gezaehlt_a: true, gezaehlt_b: false,
    anfang: 30, eingekauft: 24, verkauft: 20, bruch: 1, nachgezaehlt: 0, zwischeninventuren: 0,
    soll_b: 33, ist_b: null, fehlt_b: null, zeitversatz: null, ungeklaert: null, verbrauch: null,
    verkauft_cent: 5000, eingekauft_cent: 1800, ek_cent: null, vk_cent: 250,
    bruch_ek_cent: null, bruch_vk_cent: 250, ungeklaert_ek_cent: null, ungeklaert_vk_cent: null,
    verbrauch_vk_cent: null,
  }
  const ANTWORT = {
    bis: { id: 'b', gezaehlt_am: '2026-11-28T14:13:00+00:00', person: 'Brian' },
    von: { id: 'a', gezaehlt_am: '2026-11-21T17:10:00+00:00', person: 'Anna' },
    spanne: 'woche', spanne_verfehlt: false, dauer_minuten: 9903,
    zeilen: [ZEILE_ROH],
    summen: {
      anzahl_nicht_gezaehlt: 1, anzahl_nicht_bewertet: 2, anzahl_zeitversatz: 1, verkauft_cent: 5000, eingekauft_cent: 1800, verbrauch_vk_cent: 0,
      abstand_cent: 0, bruch_ek_cent: 0, bruch_vk_cent: 250, ungeklaert_ek_cent: 0, ungeklaert_vk_cent: 0,
      unvollstaendig: true,
    },
    kasse: {
      abrechnungen: [{ id: 'k1', abendtag: '2026-11-27', anlass_art: 'betrieb', soll_cent: 41200,
                       ist_cent: 41050, differenz_cent: -150, in_summe: true, markierung: null }],
      summe_differenz_cent: -150, anzahl: 1,
    },
    hinweise: {
      verspaetete_bons_anfang: 0, verspaetete_bons_ende: 2, nachgetragene_einkaeufe_anfang: 0,
      nachgetragene_einkaeufe_ende: 1, unabgerechnete_bons: 3,
    },
  }

  it('ruft inventur_vergleich mit p_bis und p_spanne und laesst p_von weg', async () => {
    const { client, protokoll } = fakeClient({ data: ANTWORT, error: null, status: 200 })

    await ladeInventurVergleich(client, { bis: 'b', spanne: 'woche' })

    expect(protokoll.rpcName).toBe('inventur_vergleich')
    expect(protokoll.rpcArgs).toEqual({ p_bis: 'b', p_spanne: 'woche' })
  })

  it('ruft inventur_vergleich mit p_bis und p_von und laesst p_spanne weg', async () => {
    const { client, protokoll } = fakeClient({ data: ANTWORT, error: null, status: 200 })

    await ladeInventurVergleich(client, { bis: 'b', von: 'a' })

    expect(protokoll.rpcArgs).toEqual({ p_bis: 'b', p_von: 'a' })
  })

  it('bildet Kopf, Zeilen, Summen, Kasse und Hinweise in camelCase ab; null bleibt null', async () => {
    const { client } = fakeClient({ data: ANTWORT, error: null, status: 200 })

    const v = await ladeInventurVergleich(client, { bis: 'b', spanne: 'woche' })

    expect(v?.bis).toEqual({ id: 'b', gezaehltAm: '2026-11-28T14:13:00+00:00', person: 'Brian' })
    expect(v?.von?.person).toBe('Anna')
    expect(v?.spanne).toBe('woche')
    expect(v?.spanneVerfehlt).toBe(false)
    expect(v?.dauerMinuten).toBe(9903)
    expect(v?.zeilen[0]).toEqual({
      artikelId: RADLER_ID, bezeichnung: 'Radler', groesse: '0,5 l', kategorieName: 'Bier',
      gezaehltA: true, gezaehltB: false,
      anfang: 30, eingekauft: 24, verkauft: 20, bruch: 1, nachgezaehlt: 0, zwischeninventuren: 0,
      sollB: 33, istB: null, fehltB: null, zeitversatz: null, ungeklaert: null, verbrauch: null,
      verkauftCent: 5000, eingekauftCent: 1800, ekCent: null, vkCent: 250,
      bruchEkCent: null, bruchVkCent: 250, ungeklaertEkCent: null, ungeklaertVkCent: null,
      verbrauchVkCent: null,
    })
    expect(v?.summen).toEqual({
      anzahlNichtGezaehlt: 1, anzahlNichtBewertet: 2, anzahlZeitversatz: 1, verkauftCent: 5000, eingekauftCent: 1800, verbrauchVkCent: 0,
      abstandCent: 0, bruchEkCent: 0, bruchVkCent: 250, ungeklaertEkCent: 0, ungeklaertVkCent: 0,
      unvollstaendig: true,
    })
    expect(v?.kasse).toEqual({
      abrechnungen: [{ id: 'k1', abendtag: '2026-11-27', anlassArt: 'betrieb', sollCent: 41200,
                       istCent: 41050, differenzCent: -150, inSumme: true, markierung: null }],
      summeDifferenzCent: -150, anzahl: 1,
    })
    expect(v?.hinweise).toEqual({
      verspaeteteBonsAnfang: 0, verspaeteteBonsEnde: 2, nachgetrageneEinkaeufeAnfang: 0,
      nachgetrageneEinkaeufeEnde: 1, unabgerechneteBons: 3,
    })
  })

  it('bildet fehlt_b auf fehltB ab, wenn B gezaehlt wurde', async () => {
    const gezaehlt = { ...ZEILE_ROH, gezaehlt_b: true, ist_b: 31, fehlt_b: -2, zeitversatz: 0, ungeklaert: -2, verbrauch: 23 }
    const { client } = fakeClient({ data: { ...ANTWORT, zeilen: [gezaehlt] }, error: null, status: 200 })

    const v = await ladeInventurVergleich(client, { bis: 'b', von: 'a' })

    expect(v?.zeilen[0]).toMatchObject({ istB: 31, fehltB: -2, zeitversatz: 0, ungeklaert: -2, verbrauch: 23 })
  })

  it('behaelt ohne Vorgaengerin von, Dauer, Kasse und Hinweise als null', async () => {
    const ohne = { ...ANTWORT, von: null, dauer_minuten: null, zeilen: [], kasse: null, hinweise: null }
    const { client } = fakeClient({ data: ohne, error: null, status: 200 })

    const v = await ladeInventurVergleich(client, { bis: 'b', spanne: 'woche' })

    expect(v?.von).toBeNull()
    expect(v?.dauerMinuten).toBeNull()
    expect(v?.kasse).toBeNull()
    expect(v?.hinweise).toBeNull()
    expect(v?.zeilen).toEqual([])
  })

  it('liefert null fuer eine unbekannte Kennung', async () => {
    const { client } = fakeClient({ data: null, error: null, status: 200 })
    expect(await ladeInventurVergleich(client, { bis: 'b', spanne: 'woche' })).toBeNull()
  })

  it('reicht den SK136-Satz des Servers als AppError weiter', async () => {
    const satz = 'Die „Von“-Inventur muss vor der „Bis“-Inventur liegen.'
    const { client } = fakeClient({ data: null, error: { code: 'SK136', message: satz }, status: 400 })

    const fehler = await ladeInventurVergleich(client, { bis: 'b', von: 'a' }).catch((f: unknown) => f)
    expect(fehler).toBeInstanceOf(AppError)
    expect(fehler).toMatchObject({ code: 'SK136', message: satz, klasse: 'dauerhaft' })
  })
})
