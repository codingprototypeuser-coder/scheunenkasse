import { describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import {
  fuegePreislistePositionHinzu,
  ladeAktivePreisliste,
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
        data: [{ id: 'p1', bezeichnung: 'Standardpreise', ist_standard: true }],
        error: null,
        status: 200,
      }),
    } as unknown as Kassenclient

    const ergebnis = await ladeAktivePreisliste(client)

    expect(client.rpc).toHaveBeenCalledWith('aktuelle_preisliste')
    expect(ergebnis).toEqual({ id: 'p1', bezeichnung: 'Standardpreise', istStandard: true })
  })

  it('wirft einen deutschen Satz, wenn keine Zeile zurueckkommt', async () => {
    const client = {
      rpc: vi.fn().mockResolvedValue({ data: [], error: null, status: 200 }),
    } as unknown as Kassenclient

    await expect(ladeAktivePreisliste(client)).rejects.toThrow(/Standardpreisliste/)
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
    ).rejects.toThrow('Diese Bezeichnung gibt es schon.')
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
    ).rejects.toThrow('Dieser Artikel ist unbekannt oder deaktiviert.')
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
