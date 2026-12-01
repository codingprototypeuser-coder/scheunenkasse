import { describe, expect, it, vi } from 'vitest'
import { ladeWochenuebersicht } from './wochenuebersicht'
import type { Kassenclient } from '../lib/supabase'

function clientMitRpc(antwort: { data: unknown; error: unknown; status: number }) {
  const rpc = vi.fn().mockResolvedValue(antwort)
  return { client: { rpc } as unknown as Kassenclient, rpc }
}

const ROH = {
  zeitraum: { von: '2026-11-16', bis: '2026-11-22' },
  abende: [{
    id: 'k1', abendtag: '2026-11-20', abgeschlossen_am: '2026-11-21T00:40:00+01:00',
    anlass_art: 'betrieb', anlass_notiz: null, gezaehlt_von: 'Anna',
    soll_cent: 5750, ist_cent: 5700, differenz_cent: -50, uebergabe_cent: 700, korrigiert: true,
  }],
  abend_summen: { anzahl: 1, soll_cent: 5750, ist_cent: 5700, differenz_cent: -50, uebergabe_cent: 700 },
  geld: {
    einlage_cent: 10000, entnahme_cent: 1500,
    entnahme_je_zweck: { feier: 100, baumaterial: 200, einkauf: 300, sonstiges: 400 },
    ohne_zweck_cent: 500, trinkgeld_cent: 250, zwischenuebergabe_cent: 900,
    pauschale_cent: 7000,
  },
  einkaeufe: [{ id: 'w1', lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summe_cent: 2000 }],
  einkaeufe_summe_cent: 2000,
  laufend_offen: true,
}

describe('ladeWochenuebersicht', () => {
  it('ruft die Funktion mit p_von und p_bis und bildet jedes Feld ab', async () => {
    const { client, rpc } = clientMitRpc({ data: ROH, error: null, status: 200 })
    const ergebnis = await ladeWochenuebersicht(client, '2026-11-16', '2026-11-22')

    expect(rpc).toHaveBeenCalledWith('wochenuebersicht', { p_von: '2026-11-16', p_bis: '2026-11-22' })
    expect(ergebnis).toEqual({
      von: '2026-11-16', bis: '2026-11-22',
      abende: [{
        id: 'k1', abendtag: '2026-11-20', abgeschlossenAm: '2026-11-21T00:40:00+01:00',
        anlassArt: 'betrieb', anlassNotiz: null, gezaehltVon: 'Anna',
        sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700, korrigiert: true,
      }],
      abendSummen: { anzahl: 1, sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700 },
      geld: {
        einlageCent: 10000, entnahmeCent: 1500,
        jeZweck: { feier: 100, baumaterial: 200, einkauf: 300, sonstiges: 400 },
        ohneZweckCent: 500, trinkgeldCent: 250, zwischenuebergabeCent: 900,
        pauschaleCent: 7000,
      },
      einkaeufe: [{ id: 'w1', lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summeCent: 2000 }],
      einkaeufeSummeCent: 2000,
      laufendOffen: true,
    })
  })

  it('reicht leere Listen als leere Listen durch', async () => {
    const leer = {
      ...ROH, abende: [], einkaeufe: [], einkaeufe_summe_cent: 0, laufend_offen: false,
      abend_summen: { anzahl: 0, soll_cent: 0, ist_cent: 0, differenz_cent: 0, uebergabe_cent: 0 },
    }
    const { client } = clientMitRpc({ data: leer, error: null, status: 200 })
    const ergebnis = await ladeWochenuebersicht(client, '2026-11-16', '2026-11-22')
    expect(ergebnis.abende).toEqual([])
    expect(ergebnis.einkaeufe).toEqual([])
    expect(ergebnis.laufendOffen).toBe(false)
  })

  it('wirft den SK128-Satz der Datenbank unveraendert', async () => {
    const { client } = clientMitRpc({
      data: null, error: { message: 'Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.', code: 'SK128' }, status: 400,
    })
    await expect(ladeWochenuebersicht(client, '2025-01-01', '2026-12-31')).rejects.toMatchObject({
      message: 'Der Zeitraum ist zu lang. Bitte höchstens ein Jahr wählen.',
    })
  })
})
