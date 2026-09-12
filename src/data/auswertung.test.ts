import { describe, expect, it, vi } from 'vitest'
import {
  ladeAuswertungArtikel, ladeGegenzeichnungsanteil, ladeVerspaeteteBons,
  ladeMonatsabschluesse, erzeugeMonatsabschluss,
} from './auswertung'
import type { Kassenclient } from '../lib/supabase'

function clientMitRpc(antwort: { data: unknown; error: unknown; status: number }) {
  return { rpc: vi.fn().mockResolvedValue(antwort) } as unknown as Kassenclient
}

describe('ladeAuswertungArtikel', () => {
  it('haengt Europe/Berlin an von/bis an und ordnet beide Ergebnismengen zu', async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          preisliste_id: 'p1', preisliste_bezeichnung: 'Standardpreise', preisliste_ist_standard: true,
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
      .mockResolvedValueOnce({
        data: [{
          artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
          menge: 4, umsatz_cent: 1250, rohertrag_cent: 930, rohertrag_unvollstaendig: false,
        }],
        error: null, status: 200,
      })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await ladeAuswertungArtikel(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })

    expect(rpc).toHaveBeenNthCalledWith(1, 'auswertung_artikel_je_preisliste', {
      p_von: '2026-09-05T00:00 Europe/Berlin', p_bis: '2026-09-06T00:00 Europe/Berlin',
    })
    expect(ergebnis.jePreisliste).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      preislisteId: 'p1', preislisteBezeichnung: 'Standardpreise', preislisteIstStandard: true,
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
    expect(ergebnis.jeArtikel).toEqual([{
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 4, umsatzCent: 1250, rohertragCent: 930, rohertragUnvollstaendig: false,
    }])
  })

  it('wirft einen AppError mit dem deutschen SK100-Satz unveraendert', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null, error: { message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.', code: 'SK100' }, status: 400,
    })
    const client = { rpc } as unknown as Kassenclient

    await expect(
      ladeAuswertungArtikel(client, { von: '2026-09-06T00:00', bis: '2026-09-05T00:00' }),
    ).rejects.toMatchObject({ message: 'Der Zeitraum ist ungültig. Bitte einen Anfang vor dem Ende wählen.' })
  })
})

describe('ladeGegenzeichnungsanteil', () => {
  it('liefert 0/0 statt eines Fehlers bei leerem Ergebnis', async () => {
    const client = clientMitRpc({ data: [], error: null, status: 200 })
    const ergebnis = await ladeGegenzeichnungsanteil(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis).toEqual({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 })
  })
})

describe('ladeVerspaeteteBons', () => {
  it('wandelt das interval-Feld in Minuten und reicht nachtraeglich durch', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:45:00+02:00', verzug: '00:45:00', nachtraeglich: true,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(45)
    expect(ergebnis[0]?.nachtraeglich).toBe(true)
  })

  it('rechnet einen Tagesanteil im interval-Text in Minuten um', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-06T20:45:00+02:00', verzug: '1 day 00:45:00', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-07T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(1485)
  })

  it('rechnet ein reines Tage-interval ohne Uhrzeitanteil in Minuten um', async () => {
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-07T20:00:00+02:00', verzug: '2 days', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-08T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(2880)
  })

  it('ignoriert Sekundenbruchteile, wie sie aus device-ms minus Server-mikrosekunden entstehen', async () => {
    // kassiert_am kommt vom Geraet (toISOString(), Millisekunden), empfangen_am
    // von now() (Mikrosekunden) — die Differenz traegt praktisch immer einen
    // Sekundenbruchteil. Ohne diesen Fall waere jede echte Zeile betroffen.
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00.412+02:00',
        empfangen_am: '2026-09-05T20:45:12.345678+02:00', verzug: '00:45:12.345678', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(45)
  })

  it('meldet ein unbekanntes interval-Format ueber console.warn und zeigt die Zeile trotzdem', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const client = clientMitRpc({
      data: [{
        bon_id: 'b1', nummer: 9001, jahr: 2026, kassiert_am: '2026-09-05T20:00:00+02:00',
        empfangen_am: '2026-09-05T20:45:00+02:00', verzug: 'unerwartet', nachtraeglich: false,
        nutzer_id: 'n1', anzeigename: 'Anna Tresen',
      }],
      error: null, status: 200,
    })
    const ergebnis = await ladeVerspaeteteBons(client, { von: '2026-09-05T00:00', bis: '2026-09-06T00:00' })
    expect(ergebnis[0]?.verzugMinuten).toBe(0)
    expect(ergebnis[0]?.bonId).toBe('b1')
    expect(warnSpy).toHaveBeenCalled()
    warnSpy.mockRestore()
  })
})

describe('ladeMonatsabschluesse', () => {
  it('wandelt bericht_daten samt seiner Unterlisten in camelCase', async () => {
    const from = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        order: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({
            data: [{
              id: 'm1', monat: '2026-08', version: 1, nutzer_id: 'n1', begruendung: null,
              erstellt_am: '2026-09-01T08:00:00+02:00',
              bericht_daten: {
                schema_version: 1, monat: '2026-08',
                zeitraum_von: '2026-08-01T00:00:00+02:00', zeitraum_bis: '2026-09-01T00:00:00+02:00',
                umsatz_gesamt_cent: 700, rohertrag_gesamt_cent: 400, rohertrag_gesamt_unvollstaendig: false,
                umsatz_artikel: [], rangliste_artikel: [], wareneingaenge: [],
                kassenabschluesse: [], uebergabe_summe_cent: 700, bestandsveraenderung: [],
                hinweise: ['Ein Hinweis.'],
              },
            }],
            error: null, status: 200,
          }),
        }),
      }),
    })
    const client = { from } as unknown as Kassenclient

    const ergebnis = await ladeMonatsabschluesse(client)

    expect(ergebnis[0]?.berichtDaten.umsatzGesamtCent).toBe(700)
    expect(ergebnis[0]?.berichtDaten.hinweise).toEqual(['Ein Hinweis.'])
    expect(ergebnis[0]?.berichtDaten.uebergabeSummeCent).toBe(700)
  })
})

describe('erzeugeMonatsabschluss', () => {
  it('sendet die vom Aufrufer vergebene Kennung unveraendert und liest bereitsGebucht', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        schema_version: 1, monat: '2026-08',
        zeitraum_von: '2026-08-01T00:00:00+02:00', zeitraum_bis: '2026-09-01T00:00:00+02:00',
        umsatz_gesamt_cent: 700, rohertrag_gesamt_cent: 400, rohertrag_gesamt_unvollstaendig: false,
        umsatz_artikel: [], rangliste_artikel: [], wareneingaenge: [],
        kassenabschluesse: [], uebergabe_summe_cent: 700, bestandsveraenderung: [],
        hinweise: [], bereits_gebucht: true,
      },
      error: null, status: 200,
    })
    const client = { rpc } as unknown as Kassenclient

    const ergebnis = await erzeugeMonatsabschluss(client, { id: 'vorgang-1', monat: '2026-08' })

    expect(rpc).toHaveBeenCalledWith('monatsabschluss_buchen', {
      p_monatsabschluss_id: 'vorgang-1', p_monat: '2026-08', p_begruendung: null,
    })
    expect(ergebnis.bereitsGebucht).toBe(true)
    expect(ergebnis.berichtDaten.uebergabeSummeCent).toBe(700)
  })
})
