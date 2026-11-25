import { describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  beendeFestpreise,
  blendeFestpreiseAus,
  blendeFestpreiseEin,
  fuegePreislistePositionHinzu,
  ladeAktivePreisliste,
  ladeBeendungen,
  ladeLoeschbarkeit,
  loescheFestpreise,
  ladePreislistePositionen,
  ladeSonderlisten,
  ladeUebersteuerungen,
  setzeUebersteuerung,
  speicherePreisliste,
} from './preisliste'

describe('ladeAktivePreisliste', () => {
  it('ruft die RPC aktuelle_preisliste und liefert das Ergebnis in Domaenenform', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ id: 'p1', bezeichnung: 'Normale Preise', ist_standard: true, gilt_bis: null }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeAktivePreisliste(client)

    expect(client.rpc).toHaveBeenCalledWith('aktuelle_preisliste')
    expect(ergebnis).toEqual({ id: 'p1', bezeichnung: 'Normale Preise', istStandard: true, giltBis: null })
  })

  it('liefert gilt_bis als giltBis', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ id: 's1', bezeichnung: 'Fest', ist_standard: false, gilt_bis: '2026-11-25T01:00:00+00:00' }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeAktivePreisliste(client)

    expect(ergebnis.giltBis).toBe('2026-11-25T01:00:00+00:00')
  })

  it('wirft einen deutschen Satz, wenn keine Zeile zurueckkommt', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: [], error: null, status: 200 }),
    } as unknown as Kassenclient

    await expect(ladeAktivePreisliste(client)).rejects.toThrow(/Normale Preise/)
  })
})

describe('ladeSonderlisten', () => {
  it('laedt alle Preislisten ausser der Standardliste', async () => {
    const eq = vi.fn().mockReturnThis()
    const order = vi.fn().mockResolvedValue({
      data: [{ id: 's1', bezeichnung: 'Fest', gueltig_von: null, gueltig_bis: null,
                wiederholungsregel: { wochentage: [5], start: '18:00', dauer_minuten: 420 },
                aktiv: true }],
      error: null,
      status: 200,
    })
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq, order })) })),
    } as unknown as Kassenclient

    const ergebnis = await ladeSonderlisten(client)

    expect(eq).toHaveBeenCalledWith('ist_standard', false)
    expect(ergebnis).toEqual([
      {
        id: 's1', bezeichnung: 'Fest', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: { wochentage: [5], start: '18:00', dauerMinuten: 420 },
        aktiv: true,
      },
    ])
  })
})

describe('speicherePreisliste', () => {
  it('legt ohne id an', async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: 's2', bezeichnung: 'Neu', gueltig_von: null, gueltig_bis: null,
              wiederholungsregel: null, aktiv: true },
      error: null,
      status: 201,
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert })) } as unknown as Kassenclient

    await speicherePreisliste(client, { bezeichnung: 'Neu', gueltigVon: null, gueltigBis: null,
      wiederholungsregel: null, aktiv: true })

    expect(insert).toHaveBeenCalledWith({
      bezeichnung: 'Neu', gueltig_von: null, gueltig_bis: null, wiederholungsregel: null, aktiv: true,
    })
  })

  it('uebersetzt 23505 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23505', message: 'duplicate key' }, status: 409,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      speicherePreisliste(client, { bezeichnung: 'Doppelt', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: null, aktiv: true }),
    ).rejects.toThrow('Diese Bezeichnung gibt es schon, auch unter den ausgeblendeten Listen.')
  })

  it('uebersetzt 23514 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23514', message: 'check violation' }, status: 400,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      speicherePreisliste(client, { bezeichnung: 'x', gueltigVon: '2026-01-01T00:00:00Z',
        gueltigBis: '2025-01-01T00:00:00Z', wiederholungsregel: null, aktiv: true }),
    ).rejects.toThrow(/Zeitfenster|Wiederholungsregel/)
  })

  it('uebersetzt PGRST116 auf dem Aendern-Pfad (mit id) in einen deutschen Satz', async () => {
    // Nur auf dem Aendern-Pfad: ein UPDATE ohne getroffene Zeile meldet ueber
    // das angehaengte .single() PGRST116 — dieselbe Stelle, die
    // src/data/lieferant.ts fuer speichereLieferant begruendet.
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, status: 406,
    })
    const eq = vi.fn(() => ({ select: vi.fn(() => ({ single })) }))
    const client = {
      from: vi.fn(() => ({ update: vi.fn(() => ({ eq })) })),
    } as unknown as Kassenclient

    await expect(
      speicherePreisliste(client, { id: 's-geloescht', bezeichnung: 'x', gueltigVon: null, gueltigBis: null,
        wiederholungsregel: null, aktiv: true }),
    ).rejects.toThrow('Diese Festpreisliste gibt es nicht mehr. Bitte den Dialog schließen und die Liste neu laden.')
  })

  it('mappt eine gesetzte Wiederholungsregel in Spalten-Schreibweise (dauer_minuten, nicht dauerMinuten)', async () => {
    // Dieselbe camelCase/snake_case-Falle, die diese Aufgabe schon einmal in
    // genau dieser Funktion gefunden hat (Rest-Spread statt Feld-Mapping) —
    // die drei anderen Tests dieses describe-Blocks pruefen nur
    // wiederholungsregel: null und haetten einen Rueckfall nicht bemerkt.
    const single = vi.fn().mockResolvedValue({
      data: { id: 's3', bezeichnung: 'Feiertag', gueltig_von: null, gueltig_bis: null,
              wiederholungsregel: { wochentage: [6], start: '10:00', dauer_minuten: 180 }, aktiv: true },
      error: null,
      status: 201,
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert })) } as unknown as Kassenclient

    const ergebnis = await speicherePreisliste(client, {
      bezeichnung: 'Feiertag', gueltigVon: null, gueltigBis: null,
      wiederholungsregel: { wochentage: [6], start: '10:00', dauerMinuten: 180 },
      aktiv: true,
    })

    expect(insert).toHaveBeenCalledWith({
      bezeichnung: 'Feiertag', gueltig_von: null, gueltig_bis: null,
      wiederholungsregel: { wochentage: [6], start: '10:00', dauer_minuten: 180 },
      aktiv: true,
    })
    expect(ergebnis.wiederholungsregel).toEqual({ wochentage: [6], start: '10:00', dauerMinuten: 180 })
  })

  it('haengt " Europe/Berlin" an gesetzte gueltigVon/gueltigBis-Werte an, bevor sie gesendet werden', async () => {
    // Schlussdurchsicht-Fixrunde, Teil 3b: ein datetime-local-Feld liefert
    // eine zonenlose Wanduhr-Zeichenkette ("2026-09-11T23:00"). Ohne den
    // angehaengten Zonennamen laese Postgres sie gegen die Sitzungsvorgabe —
    // dieser Test sichert den Client-seitigen Teil der Absicherung zu,
    // unabhaengig von der Datenbank-Vorgabe aus
    // 20260912021819_datenbank_zeitzone.sql.
    const single = vi.fn().mockResolvedValue({
      data: { id: 's4', bezeichnung: 'Fest', gueltig_von: '2026-09-11T21:00:00+00:00',
              gueltig_bis: '2026-09-12T00:00:00+00:00', wiederholungsregel: null, aktiv: true },
      error: null,
      status: 201,
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert })) } as unknown as Kassenclient

    await speicherePreisliste(client, {
      bezeichnung: 'Fest', gueltigVon: '2026-09-11T23:00', gueltigBis: '2026-09-12T02:00',
      wiederholungsregel: null, aktiv: true,
    })

    expect(insert).toHaveBeenCalledWith({
      bezeichnung: 'Fest',
      gueltig_von: '2026-09-11T23:00 Europe/Berlin',
      gueltig_bis: '2026-09-12T02:00 Europe/Berlin',
      wiederholungsregel: null,
      aktiv: true,
    })
  })
})

describe('fuegePreislistePositionHinzu', () => {
  it('uebersetzt 23503 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23503', message: 'fk violation' }, status: 409,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      fuegePreislistePositionHinzu(client, { preislisteId: 's1', artikelId: 'a1', preisCent: 500 }),
    ).rejects.toThrow('Dieses Getränk ist unbekannt oder deaktiviert.')
  })

  it('uebersetzt 23514 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23514', message: 'check violation' }, status: 400,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      fuegePreislistePositionHinzu(client, { preislisteId: 's1', artikelId: 'a1', preisCent: -5 }),
    ).rejects.toThrow('Der Preis ist unzulässig. Bitte einen Wert ab 0 eintragen.')
  })
})

describe('setzeUebersteuerung', () => {
  it('uebersetzt 23514 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23514', message: 'check violation' }, status: 400,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      setzeUebersteuerung(client, { preislisteId: 's1', nutzerId: 'p1', giltBis: '2020-01-01T00:00:00Z' }),
    ).rejects.toThrow('Das Ende muss nach dem Beginn liegen.')
  })

  it('uebersetzt 23503 in einen deutschen Satz', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: '23503', message: 'fk violation' }, status: 409,
    })
    const client = {
      from: vi.fn(() => ({ insert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })),
    } as unknown as Kassenclient

    await expect(
      setzeUebersteuerung(client, { preislisteId: 's-geloescht', nutzerId: 'p1', giltBis: '2026-01-01T00:00:00Z' }),
    ).rejects.toThrow('Diese Preisliste gibt es nicht mehr.')
  })

  it('haengt " Europe/Berlin" an giltBis an, bevor es gesendet wird', async () => {
    // Derselbe Grund wie bei speicherePreisliste oben: "Gilt bis" im
    // Aktivieren-Dialog ist ebenfalls ein datetime-local-Feld.
    const single = vi.fn().mockResolvedValue({
      data: { id: 'u2', preisliste_id: 's1', gilt_ab: '2026-09-11T20:00:00+00:00',
              gilt_bis: '2026-09-11T21:00:00+00:00', erstellt_am: '2026-09-11T20:00:00+00:00' },
      error: null,
      status: 201,
    })
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    const client = { from: vi.fn(() => ({ insert })) } as unknown as Kassenclient

    await setzeUebersteuerung(client, { preislisteId: 's1', nutzerId: 'p1', giltBis: '2026-09-11T23:00' })

    expect(insert).toHaveBeenCalledWith({
      preisliste_id: 's1',
      nutzer_id: 'p1',
      gilt_bis: '2026-09-11T23:00 Europe/Berlin',
    })
  })
})

describe('ladePreislistePositionen', () => {
  it('nimmt je Artikel den ERSTEN Treffer der absteigend sortierten Zeilen', async () => {
    // Die Zeilen kommen bereits absteigend nach gueltig_ab sortiert an (das
    // besorgt .order() in der Abfrage) — hier zwei Staende fuer a1 (400 nach
    // 350) und ein einzelner fuer a2, um sowohl das Verwerfen des aelteren
    // Standes als auch die korrekte Behandlung eines zweiten Artikels zu
    // pruefen.
    const order = vi.fn().mockResolvedValue({
      data: [
        { artikel_id: 'a1', preis_cent: 400, gueltig_ab: '2026-03-01T00:00:00Z' },
        { artikel_id: 'a1', preis_cent: 350, gueltig_ab: '2026-01-01T00:00:00Z' },
        { artikel_id: 'a2', preis_cent: 200, gueltig_ab: '2026-02-01T00:00:00Z' },
      ],
      error: null,
      status: 200,
    })
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ eq: vi.fn(() => ({ order })) })) })),
    } as unknown as Kassenclient

    const ergebnis = await ladePreislistePositionen(client, 's1')

    expect(ergebnis).toEqual([
      { artikelId: 'a1', preisCent: 400, gueltigAb: '2026-03-01T00:00:00Z' },
      { artikelId: 'a2', preisCent: 200, gueltigAb: '2026-02-01T00:00:00Z' },
    ])
  })
})

describe('ladeUebersteuerungen', () => {
  it('liest den beim Einschalten festgehaltenen Namen mit (B-1)', async () => {
    const order = vi.fn().mockResolvedValue({
      data: [{ id: 'u1', preisliste_id: 's1', bezeichnung: 'Sommerfest 2025', gilt_ab: '2026-07-12T16:00:00Z',
               gilt_bis: '2026-07-12T21:00:00Z', erstellt_am: '2026-07-12T15:59:00Z' }],
      error: null,
      status: 200,
    })
    const select = vi.fn(() => ({ order }))
    const client = { from: vi.fn(() => ({ select })) } as unknown as Kassenclient

    expect(await ladeUebersteuerungen(client)).toStrictEqual([
      { id: 'u1', preislisteId: 's1', bezeichnung: 'Sommerfest 2025', giltAb: '2026-07-12T16:00:00Z',
        giltBis: '2026-07-12T21:00:00Z', erstelltAm: '2026-07-12T15:59:00Z' },
    ])
    expect(select).toHaveBeenCalledWith('id,preisliste_id,bezeichnung,gilt_ab,gilt_bis,erstellt_am')
  })
})

describe('ladeUebersteuerungen und ladePreislistePositionen', () => {
  it('geben leere Listen ohne Fehler zurueck', async () => {
    const order = vi.fn().mockResolvedValue({ data: [], error: null, status: 200 })
    const client = {
      from: vi.fn(() => ({ select: vi.fn(() => ({ order, eq: vi.fn(() => ({ order })) })) })),
    } as unknown as Kassenclient

    expect(await ladeUebersteuerungen(client)).toEqual([])
    expect(await ladePreislistePositionen(client, 's1')).toEqual([])
  })
})

const SK119_SATZ = 'Diese Festpreisliste gibt es nicht mehr. Bitte die Seite neu laden.'

describe('speicherePreisliste, Bearbeiten', () => {
  it('schickt beim Aendern kein aktiv (Ausblenden laeuft nur ueber die RPC)', async () => {
    const single = vi.fn().mockResolvedValue({
      data: { id: 's1', bezeichnung: 'Fest', gueltig_von: null, gueltig_bis: null,
              wiederholungsregel: null, aktiv: false },
      error: null,
      status: 200,
    })
    const select = vi.fn(() => ({ single }))
    const eq = vi.fn(() => ({ select }))
    const update = vi.fn(() => ({ eq }))
    const client = { from: vi.fn(() => ({ update })) } as unknown as Kassenclient

    await speicherePreisliste(client, { id: 's1', bezeichnung: 'Fest', gueltigVon: null, gueltigBis: null,
      wiederholungsregel: null, aktiv: true })

    const werte = (update.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(werte).not.toHaveProperty('aktiv')
    expect(werte).toHaveProperty('bezeichnung', 'Fest')
    expect(eq).toHaveBeenCalledWith('id', 's1')
  })
})

describe('beendeFestpreise und blendeFestpreiseAus', () => {
  it('rufen die RPCs mit p_preisliste_id', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: null, status: 200 }),
    } as unknown as Kassenclient

    await beendeFestpreise(client, 'p1')
    await blendeFestpreiseAus(client, 'p2')

    expect(client.rpc).toHaveBeenNthCalledWith(1, 'festpreise_beenden', { p_preisliste_id: 'p1' })
    expect(client.rpc).toHaveBeenNthCalledWith(2, 'festpreise_ausblenden', { p_preisliste_id: 'p2' })
  })

  it('zeigt den Satz der Datenbank unveraendert', async () => {
    const satz = 'Diese Festpreise gelten gerade nicht mehr. Bitte die Seite neu laden.'
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'SK120', message: satz }, status: 400 }),
    } as unknown as Kassenclient

    await expect(beendeFestpreise(client, 'p1')).rejects.toThrow(satz)
    await expect(blendeFestpreiseAus(client, 'p1')).rejects.toThrow(satz)
  })
})

describe('blendeFestpreiseEin', () => {
  it('setzt aktiv auf true und prueft mit single', async () => {
    const single = vi.fn().mockResolvedValue({ data: { id: 'p1' }, error: null, status: 200 })
    const select = vi.fn(() => ({ single }))
    const eq = vi.fn(() => ({ select }))
    const update = vi.fn(() => ({ eq }))
    const client = { from: vi.fn(() => ({ update })) } as unknown as Kassenclient

    await blendeFestpreiseEin(client, 'p1')

    expect(client.from).toHaveBeenCalledWith('preisliste')
    expect(update).toHaveBeenCalledWith({ aktiv: true })
    expect(eq).toHaveBeenCalledWith('id', 'p1')
    expect(select).toHaveBeenCalledWith('id')
  })

  it('macht aus PGRST116 den Satz SK119', async () => {
    const single = vi.fn().mockResolvedValue({
      data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }, status: 406,
    })
    const client = {
      from: vi.fn(() => ({ update: vi.fn(() => ({ eq: vi.fn(() => ({ select: vi.fn(() => ({ single })) })) })) })),
    } as unknown as Kassenclient

    await expect(blendeFestpreiseEin(client, 'p1')).rejects.toThrow(SK119_SATZ)
  })
})

describe('loescheFestpreise', () => {
  function clientMit(antwort: unknown) {
    const select = vi.fn().mockResolvedValue(antwort)
    const eq = vi.fn(() => ({ select }))
    const del = vi.fn(() => ({ eq }))
    const client = { from: vi.fn(() => ({ delete: del })) } as unknown as Kassenclient
    return { client, del, eq, select }
  }

  it('loescht ueber id und verlangt die geloeschte Zeile zurueck', async () => {
    const { client, eq, select } = clientMit({ data: [{ id: 'p1' }], error: null, status: 200 })

    await loescheFestpreise(client, 'p1')

    expect(client.from).toHaveBeenCalledWith('preisliste')
    expect(eq).toHaveBeenCalledWith('id', 'p1')
    expect(select).toHaveBeenCalledWith('id')
  })

  it('macht aus 23503 den Satz, dass die Liste nicht leer ist', async () => {
    const { client } = clientMit({
      data: null, error: { code: '23503', message: 'violates foreign key constraint' }, status: 409,
    })

    await expect(loescheFestpreise(client, 'p1')).rejects.toThrow(
      'Diese Liste ist nicht leer. Sie lässt sich nur noch ausblenden.',
    )
  })

  it('wirft bei leerem Ergebnis den SK119-Satz', async () => {
    const { client } = clientMit({ data: [], error: null, status: 200 })

    await expect(loescheFestpreise(client, 'p1')).rejects.toThrow(SK119_SATZ)
  })
})

describe('ladeLoeschbarkeit und ladeBeendungen', () => {
  it('ladeLoeschbarkeit liefert nur die ids mit loeschbar = true', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ preisliste_id: 'a', loeschbar: true }, { preisliste_id: 'b', loeschbar: false }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeLoeschbarkeit(client)

    expect(client.rpc).toHaveBeenCalledWith('festpreise_loeschbar')
    expect([...ergebnis]).toEqual(['a'])
  })

  it('ladeBeendungen bildet snake auf camel ab', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({
        data: [{ id: 'b1', preisliste_id: 'p1', von: '2026-11-24T20:00:00+00:00',
                 bis: '2026-11-25T01:00:00+00:00', beendet_von: 'Anna', bezeichnung: 'Sommerfest' }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeBeendungen(client)

    expect(client.rpc).toHaveBeenCalledWith('festpreise_beendungen')
    expect(ergebnis).toStrictEqual([{ id: 'b1', preislisteId: 'p1', bezeichnung: 'Sommerfest',
      von: '2026-11-24T20:00:00+00:00', bis: '2026-11-25T01:00:00+00:00', beendetVon: 'Anna' }])
  })

  it('beide reichen RPC-Fehler weiter', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'SK002', message: 'Nur fuer Verwalter.' }, status: 403 }),
    } as unknown as Kassenclient

    await expect(ladeLoeschbarkeit(client)).rejects.toThrow('Nur fuer Verwalter.')
    await expect(ladeBeendungen(client)).rejects.toThrow('Nur fuer Verwalter.')
  })
})
