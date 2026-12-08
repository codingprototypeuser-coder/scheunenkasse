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
  // Spez 3.79: drei Einkaeufe, je einer aus der Kasse, aus dem Tresor (mit
  // negativem Bezahlt: mehr Leergut zurueck als Ware) und von vor 3.79 (alles
  // null). Die Summen passen zu private.einkauf_summen ueber genau diese drei.
  einkaeufe: [
    {
      id: 'w1', lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summe_cent: 2000,
      pfand_cent: 330, pfand_unvollstaendig: false, leergut_cent: 150, bezahlt_cent: 2180, bezahlt_aus: 'kasse',
    },
    {
      id: 'w2', lieferdatum: '2026-11-19', lieferant: 'Getränkehaus', summe_cent: 400,
      pfand_cent: 0, pfand_unvollstaendig: false, leergut_cent: 990, bezahlt_cent: -590, bezahlt_aus: 'tresor',
    },
    {
      id: 'w3', lieferdatum: '2026-11-20', lieferant: 'Brauerei Alt', summe_cent: 1250,
      pfand_cent: null, pfand_unvollstaendig: true, leergut_cent: null, bezahlt_cent: null, bezahlt_aus: null,
    },
  ],
  einkaeufe_summe_cent: 3650,
  einkaeufe_summen: {
    anzahl: 3, ware_cent: 3650,
    pfand_cent: null, pfand_unvollstaendig: 1,
    leergut_cent: null, leergut_fehlt: 1,
    bezahlt_cent: null, bezahlt_unbekannt: 1,
    bezahlt_kasse_cent: 2180, bezahlt_tresor_cent: -590,
    ohne_bezahlt_aus: 1,
  },
  laufend_offen: true,
}

/** Ein Einkauf in Rohform; die Schluessel, die ein Fall nicht braucht, sind "vollstaendig". */
function einkauf(teil: {
  id: string; summe_cent?: number; pfand_cent?: number | null; pfand_unvollstaendig?: boolean
  leergut_cent?: number | null; bezahlt_cent?: number | null; bezahlt_aus?: 'kasse' | 'tresor' | null
}) {
  return {
    lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summe_cent: 1000,
    pfand_cent: 0, pfand_unvollstaendig: false, leergut_cent: 0, bezahlt_cent: 1000, bezahlt_aus: null,
    ...teil,
  }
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
      einkaeufe: [
        {
          id: 'w1', lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summeCent: 2000,
          pfandCent: 330, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 2180, bezahltAus: 'kasse',
        },
        {
          id: 'w2', lieferdatum: '2026-11-19', lieferant: 'Getränkehaus', summeCent: 400,
          pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 990, bezahltCent: -590, bezahltAus: 'tresor',
        },
        {
          id: 'w3', lieferdatum: '2026-11-20', lieferant: 'Brauerei Alt', summeCent: 1250,
          pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
        },
      ],
      einkaeufeSummeCent: 3650,
      einkaeufeSummen: {
        anzahl: 3, wareCent: 3650,
        pfandCent: null, pfandUnvollstaendig: 1,
        leergutCent: null, leergutFehlt: 1,
        bezahltCent: null, bezahltUnbekannt: 1,
        bezahltKasseCent: 2180, bezahltTresorCent: -590,
        ohneBezahltAus: 1,
      },
      laufendOffen: true,
    })
  })

  // Spez 3.79. Die Summen rechnet die Datenbank; hier wird nur abgebildet.
  // Damit eine Vertauschung auffaellt, traegt jede Summe bzw. jeder Zaehler
  // in einem der beiden Faelle einen eigenen Wert, und die Faelle passen zu
  // private.einkauf_summen ueber genau ihre Einkaeufe.
  it('bildet die Summen einer vollstaendigen Woche ab, ohne eine zu null zu machen', async () => {
    const roh = {
      ...ROH,
      einkaeufe: [
        ROH.einkaeufe[0]!,
        ROH.einkaeufe[1]!,
        // Zwischen 3.31 und 3.79: Pfand und Leergut eingetragen, aber kein „Bezahlt aus“.
        einkauf({ id: 'w6', summe_cent: 500, pfand_cent: 120, leergut_cent: 20, bezahlt_cent: 600 }),
      ],
      einkaeufe_summe_cent: 2900,
      einkaeufe_summen: {
        anzahl: 3, ware_cent: 2900,
        pfand_cent: 450, pfand_unvollstaendig: 0,
        leergut_cent: 1160, leergut_fehlt: 0,
        bezahlt_cent: 2190, bezahlt_unbekannt: 0,
        bezahlt_kasse_cent: 2180, bezahlt_tresor_cent: -590,
        ohne_bezahlt_aus: 1,
      },
    }
    const { client } = clientMitRpc({ data: roh, error: null, status: 200 })
    const ergebnis = await ladeWochenuebersicht(client, '2026-11-16', '2026-11-22')
    expect(ergebnis.einkaeufeSummen).toEqual({
      anzahl: 3, wareCent: 2900,
      pfandCent: 450, pfandUnvollstaendig: 0,
      leergutCent: 1160, leergutFehlt: 0,
      bezahltCent: 2190, bezahltUnbekannt: 0,
      bezahltKasseCent: 2180, bezahltTresorCent: -590,
      ohneBezahltAus: 1,
    })
  })

  it('bildet jeden Zaehler einzeln ab', async () => {
    const roh = {
      ...ROH,
      einkaeufe: [
        // Pfand an einer Position fehlt (die Summe 75 ist eine Teilsumme).
        einkauf({ id: 'w3', summe_cent: 1250, pfand_cent: 75, pfand_unvollstaendig: true, leergut_cent: 50, bezahlt_cent: null }),
        // Leergut nicht eingetragen.
        einkauf({ id: 'w4', summe_cent: 300, pfand_cent: 40, leergut_cent: null, bezahlt_cent: null }),
        einkauf({ id: 'w5', summe_cent: 600, pfand_cent: 0, leergut_cent: null, bezahlt_cent: null }),
        // Vollstaendig, aber ohne „Bezahlt aus“.
        einkauf({ id: 'w6', summe_cent: 500, pfand_cent: 120, leergut_cent: 20, bezahlt_cent: 600 }),
        einkauf({ id: 'w1', summe_cent: 2000, pfand_cent: 330, leergut_cent: 150, bezahlt_cent: 2180, bezahlt_aus: 'kasse' }),
      ],
      einkaeufe_summe_cent: 4650,
      einkaeufe_summen: {
        anzahl: 5, ware_cent: 4650,
        pfand_cent: null, pfand_unvollstaendig: 1,
        leergut_cent: null, leergut_fehlt: 2,
        bezahlt_cent: null, bezahlt_unbekannt: 3,
        bezahlt_kasse_cent: 2180, bezahlt_tresor_cent: 0,
        ohne_bezahlt_aus: 4,
      },
    }
    const { client } = clientMitRpc({ data: roh, error: null, status: 200 })
    const ergebnis = await ladeWochenuebersicht(client, '2026-11-16', '2026-11-22')
    expect(ergebnis.einkaeufeSummen).toEqual({
      anzahl: 5, wareCent: 4650,
      pfandCent: null, pfandUnvollstaendig: 1,
      leergutCent: null, leergutFehlt: 2,
      bezahltCent: null, bezahltUnbekannt: 3,
      bezahltKasseCent: 2180, bezahltTresorCent: 0,
      ohneBezahltAus: 4,
    })
  })

  it('reicht leere Listen als leere Listen durch', async () => {
    // Ohne Einkauf sind die Summen 0 und nicht null (private.einkauf_summen:
    // keine unbekannte Zahl darin), die Zaehler 0.
    const leer = {
      ...ROH, abende: [], einkaeufe: [], einkaeufe_summe_cent: 0, laufend_offen: false,
      abend_summen: { anzahl: 0, soll_cent: 0, ist_cent: 0, differenz_cent: 0, uebergabe_cent: 0 },
      einkaeufe_summen: {
        anzahl: 0, ware_cent: 0, pfand_cent: 0, pfand_unvollstaendig: 0, leergut_cent: 0, leergut_fehlt: 0,
        bezahlt_cent: 0, bezahlt_unbekannt: 0, bezahlt_kasse_cent: 0, bezahlt_tresor_cent: 0, ohne_bezahlt_aus: 0,
      },
    }
    const { client } = clientMitRpc({ data: leer, error: null, status: 200 })
    const ergebnis = await ladeWochenuebersicht(client, '2026-11-16', '2026-11-22')
    expect(ergebnis.abende).toEqual([])
    expect(ergebnis.einkaeufe).toEqual([])
    expect(ergebnis.einkaeufeSummen).toEqual({
      anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
      bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
    })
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
