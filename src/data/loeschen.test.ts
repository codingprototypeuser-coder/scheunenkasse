import { describe, expect, it, vi } from 'vitest'
import type { Kassenclient } from '../lib/supabase'
import { AppError } from '../lib/errors'
import { GRENZE_GELOESCHTE } from '../lib/loeschen'
import { ladeGeloeschteEintraege, ladeLoeschVorschau, loescheEintrag } from './loeschen'

function clientMit(antwort: { data: unknown; error: unknown; status?: number }) {
  const rpc = vi.fn().mockResolvedValue({ status: 200, ...antwort })
  return { client: { rpc } as unknown as Kassenclient, rpc }
}

const EINKAUF = {
  art: 'einkauf',
  id: 'e1',
  bezeichnung: 'Einkauf vom 18.12.2026, X',
  loeschbar: true,
  sperren: [],
  monate: ['2026-12'],
  stand: 'abc',
  abrechnung: null,
  getraenke: [
    {
      artikel_id: 'a1',
      bezeichnung: 'Cola',
      groesse: '0,33',
      bestand_heute: 12,
      bestand_danach: -12,
      unter_null: true,
      preis_heute_cent: 45,
      preis_danach_cent: null,
      preis_bleibt: true,
    },
  ],
  ohne_aenderung: 0,
  bezahlt_aus: 'kasse',
  betrag_cent: 1300,
}

describe('loeschen (Datenmodul)', () => {
  it('ladeLoeschVorschau ruft loeschen_vorschau mit p_art und p_id und setzt snake_case um', async () => {
    const { client, rpc } = clientMit({ data: EINKAUF, error: null })
    const ergebnis = await ladeLoeschVorschau(client, 'einkauf', 'e1')
    expect(rpc).toHaveBeenCalledWith('loeschen_vorschau', { p_art: 'einkauf', p_id: 'e1' })
    expect(ergebnis.getraenke[0]).toEqual({
      artikelId: 'a1',
      bezeichnung: 'Cola',
      groesse: '0,33',
      bestandHeute: 12,
      bestandDanach: -12,
      unterNull: true,
      preisHeuteCent: 45,
      preisDanachCent: null,
      preisBleibt: true,
    })
    expect(ergebnis).toMatchObject({
      art: 'einkauf',
      id: 'e1',
      loeschbar: true,
      monate: ['2026-12'],
      stand: 'abc',
      abrechnung: null,
      ohneAenderung: 0,
      bezahltAus: 'kasse',
      betragCent: 1300,
    })
  })

  it('setzt den Block abrechnung um und die Sperren', async () => {
    const { client } = clientMit({
      data: {
        ...EINKAUF,
        art: 'abrechnung',
        loeschbar: false,
        sperren: [{ grund: 'neuere_abrechnung', satz: 'Es gibt eine neuere Abrechnung.' }],
        abrechnung: {
          zeitraum_von: '2026-12-01T10:00:00Z',
          zeitraum_bis: '2026-12-02T10:00:00Z',
          anfangsgeld_heute_cent: 5000,
          anfangsgeld_danach_cent: 4000,
          bons_im_zeitraum: 7,
          geldeintraege_im_zeitraum: 2,
          tresor_cent: 1500,
          bestaetigt: true,
          mitgezaehlt: false,
          korrekturen: 1,
          mails: 3,
        },
        getraenke: [],
        bezahlt_aus: null,
        betrag_cent: null,
      },
      error: null,
    })
    const ergebnis = await ladeLoeschVorschau(client, 'abrechnung', 'x')
    expect(ergebnis.sperren).toEqual([
      { grund: 'neuere_abrechnung', satz: 'Es gibt eine neuere Abrechnung.' },
    ])
    expect(ergebnis.abrechnung).toEqual({
      zeitraumVon: '2026-12-01T10:00:00Z',
      zeitraumBis: '2026-12-02T10:00:00Z',
      anfangsgeldHeuteCent: 5000,
      anfangsgeldDanachCent: 4000,
      bonsImZeitraum: 7,
      geldeintraegeImZeitraum: 2,
      tresorCent: 1500,
      bestaetigt: true,
      mitgezaehlt: false,
      korrekturen: 1,
      mails: 3,
    })
    expect(ergebnis.bezahltAus).toBeNull()
    expect(ergebnis.betragCent).toBeNull()
  })

  it('loescheEintrag reicht Begruendung und stand durch', async () => {
    const { client, rpc } = clientMit({ data: { ...EINKAUF, art: 'inventur', id: 'i1' }, error: null })
    const ergebnis = await loescheEintrag(client, 'inventur', 'i1', 'Probe', 'abc')
    expect(rpc).toHaveBeenCalledWith('eintrag_loeschen', {
      p_art: 'inventur',
      p_id: 'i1',
      p_begruendung: 'Probe',
      p_stand: 'abc',
    })
    expect(ergebnis.art).toBe('inventur')
  })

  it('wirft den SK-Satz der Datenbank unveraendert', async () => {
    const satz = 'Inzwischen hat sich etwas geändert. Bitte die Übersicht neu ansehen.'
    const { client } = clientMit({
      data: null,
      error: { code: 'SK162', message: satz },
      status: 400,
    })
    const fehler = await loescheEintrag(client, 'einkauf', 'e1', 'Probe', 'alt').catch((e) => e)
    expect(fehler).toBeInstanceOf(AppError)
    expect(fehler.code).toBe('SK162')
    expect(fehler.message).toBe(satz)
  })

  it('ladeGeloeschteEintraege setzt geloescht_von und geloescht_am um', async () => {
    const { client, rpc } = clientMit({
      data: [
        {
          id: 'p1',
          art: 'inventur',
          bezeichnung: 'Inventur vom 18.12.2026',
          begruendung: 'Probe',
          geloescht_von: 'Anna',
          geloescht_am: '2026-12-20T09:00:00Z',
        },
      ],
      error: null,
    })
    const liste = await ladeGeloeschteEintraege(client)
    // Die Grenze steht ausdruecklich im Aufruf: dieselbe Konstante nennt die Seite.
    expect(rpc).toHaveBeenCalledWith('geloeschte_eintraege', { p_grenze: 100 })
    expect(GRENZE_GELOESCHTE).toBe(100)
    expect(liste).toEqual([
      {
        id: 'p1',
        art: 'inventur',
        bezeichnung: 'Inventur vom 18.12.2026',
        begruendung: 'Probe',
        geloeschtVon: 'Anna',
        geloeschtAm: '2026-12-20T09:00:00Z',
      },
    ])
  })
})
