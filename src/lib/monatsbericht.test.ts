import { describe, expect, it, vi } from 'vitest'
import {
  MONAT_KOPF_PAUSCHALEN, MONAT_LEER_PAUSCHALEN,
  anlassHinweis, berichtDatenAusRoh, berichtHinweise, jeArtikelAusRoh, jePreislisteAusRoh,
} from './monatsbericht.ts'
import type { BerichtDatenRoh } from './monatsbericht.ts'

const ABSCHLUSS_ROH = {
  kassenabschluss_id: 'k1',
  zeitraum_von: '2026-08-15T18:00:00+02:00',
  zeitraum_bis: '2026-08-15T23:00:00+02:00',
  soll_cent: 5750, ist_cent: 5700, differenz_cent: -50, uebergabe_cent: 700,
  korrigiert: true, gegengezeichnet: false,
}

/** Ein Bericht in Fassung 1, die Grundlage der beiden anderen. */
const BERICHT_ROH: BerichtDatenRoh = {
  schema_version: 1,
  monat: '2026-08',
  zeitraum_von: '2026-08-01T00:00:00+02:00',
  zeitraum_bis: '2026-09-01T00:00:00+02:00',
  umsatz_gesamt_cent: 700,
  rohertrag_gesamt_cent: 400,
  rohertrag_gesamt_unvollstaendig: false,
  umsatz_artikel: [],
  rangliste_artikel: [],
  wareneingaenge: [],
  kassenabschluesse: [ABSCHLUSS_ROH],
  uebergabe_summe_cent: 700,
  bestandsveraenderung: [],
  hinweise: [],
}

const PAUSCHALE_ROH = {
  bargeld_bewegung_id: 'g-9',
  gebucht_am: '2026-08-20T19:00:00+02:00',
  feier_am: '2026-09-05T18:00:00+02:00',
  betrag_cent: 7000,
  person: 'Anna',
  kommentar: 'Geburtstag Jana',
}

describe('berichtDatenAusRoh, die Versionsweichen', () => {
  it('legt bei Fassung 1 die volle Summe auf den Abschlussanteil', () => {
    // Keine Notloesung, sondern die Wahrheit ueber jene Zahl: Zu ihrer Zeit gab
    // es keine Zwischenuebergabe, die Summe bestand restlos aus dem Abschluss.
    const bericht = berichtDatenAusRoh(BERICHT_ROH)

    expect(bericht.uebergabeSummeCent).toBe(700)
    expect(bericht.uebergabeAbschlussCent).toBe(700)
    expect(bericht.uebergabeZwischenCent).toBe(0)
    expect(bericht.zwischenuebergaben).toEqual([])
    expect(bericht.kassenabschluesse[0]?.anlassArt).toBeNull()
    expect(bericht.pauschaleSummeCent).toBeNull()
    expect(bericht.pauschalen).toEqual([])
  })

  it('liest bei Fassung 2 beide Teilsummen und die Liste, aber keinen Anlass', () => {
    // Nur Fassung 3 traegt den Anlass. Fassung 2 bleibt ohne, auch wenn ein
    // Schluessel dabeisteht, damit nie ein Merkmal an einer alten Abrechnung
    // erscheint.
    const bericht = berichtDatenAusRoh({
      ...BERICHT_ROH,
      schema_version: 2,
      uebergabe_abschluss_cent: 700,
      uebergabe_zwischen_cent: 5500,
      uebergabe_summe_cent: 6200,
      zwischenuebergaben: [{
        bargeld_bewegung_id: 'g-1',
        uebergeben_am: '2026-08-10T21:00:00+02:00',
        gebucht_am: '2026-08-10T21:05:00+02:00',
        betrag_cent: 5500,
        person: 'Anna',
        kommentar: null,
        nachtraeglich: false,
      }],
      kassenabschluesse: [{ ...ABSCHLUSS_ROH, anlass_art: 'probelauf', anlass_notiz: 'x' }],
    })

    expect(bericht.uebergabeAbschlussCent).toBe(700)
    expect(bericht.uebergabeZwischenCent).toBe(5500)
    expect(bericht.uebergabeSummeCent).toBe(6200)
    expect(bericht.zwischenuebergaben).toEqual([{
      bargeldBewegungId: 'g-1',
      uebergebenAm: '2026-08-10T21:00:00+02:00',
      gebuchtAm: '2026-08-10T21:05:00+02:00',
      betragCent: 5500,
      person: 'Anna',
      kommentar: null,
      nachtraeglich: false,
    }])
    expect(bericht.kassenabschluesse[0]?.anlassArt).toBeNull()
    expect(bericht.kassenabschluesse[0]?.anlassNotiz).toBeNull()
  })

  it('liest bei Fassung 3 den Anlass je Abrechnung', () => {
    const bericht = berichtDatenAusRoh({
      ...BERICHT_ROH,
      schema_version: 3,
      uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
      kassenabschluesse: [
        { ...ABSCHLUSS_ROH, kassenabschluss_id: 'k1', anlass_art: 'probelauf', anlass_notiz: 'Kasse ausprobiert' },
        { ...ABSCHLUSS_ROH, kassenabschluss_id: 'k2', anlass_art: 'betrieb', anlass_notiz: null },
        { ...ABSCHLUSS_ROH, kassenabschluss_id: 'k3', anlass_art: 'unbekannt', anlass_notiz: null },
      ],
    })

    expect(bericht.kassenabschluesse.map((z) => [z.kassenabschlussId, z.anlassArt, z.anlassNotiz])).toEqual([
      ['k1', 'probelauf', 'Kasse ausprobiert'],
      ['k2', 'betrieb', null],
      ['k3', 'unbekannt', null],
    ])
    expect(bericht.pauschaleSummeCent).toBeNull()
    expect(bericht.pauschalen).toEqual([])
  })

  it('liest bei Fassung 3 keine Pauschale, auch wenn Schlüssel dabeistehen', () => {
    // Erst Fassung 4 kennt die Pauschale (Spez 3.52). Ein Bericht zeigt nie,
    // was er beim Erzeugen nicht kannte, also auch keine „0,00 €“.
    const bericht = berichtDatenAusRoh({
      ...BERICHT_ROH,
      schema_version: 3,
      uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
      pauschale_summe_cent: 7000,
      pauschalen: [PAUSCHALE_ROH],
    })

    expect(bericht.pauschaleSummeCent).toBeNull()
    expect(bericht.pauschalen).toEqual([])
  })

  it('liest bei Fassung 4 Summe und Liste der Pauschalen', () => {
    const bericht = berichtDatenAusRoh({
      ...BERICHT_ROH,
      schema_version: 4,
      uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
      pauschale_summe_cent: 7000,
      pauschalen: [PAUSCHALE_ROH],
    })

    expect(bericht.pauschaleSummeCent).toBe(7000)
    expect(bericht.pauschalen).toEqual([{
      bargeldBewegungId: 'g-9',
      gebuchtAm: '2026-08-20T19:00:00+02:00',
      feierAm: '2026-09-05T18:00:00+02:00',
      betragCent: 7000,
      person: 'Anna',
      kommentar: 'Geburtstag Jana',
    }])
    // Die Pauschale ist kein Umsatz und kein Tresorgeld.
    expect(bericht.umsatzGesamtCent).toBe(700)
    expect(bericht.uebergabeSummeCent).toBe(700)
  })

  it('liest eine Fassung 4 ohne Pauschale als Summe 0 und leere Liste', () => {
    const bericht = berichtDatenAusRoh({
      ...BERICHT_ROH,
      schema_version: 4,
      uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
      pauschale_summe_cent: 0,
      pauschalen: [],
    })

    expect(bericht.pauschaleSummeCent).toBe(0)
    expect(bericht.pauschalen).toEqual([])
  })

  it('macht aus einer unbekannten Anlassart in Fassung 3 keinen Anlass und meldet es genau einmal', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    try {
      const bericht = berichtDatenAusRoh({
        ...BERICHT_ROH,
        schema_version: 3,
        uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
        kassenabschluesse: [{ ...ABSCHLUSS_ROH, anlass_art: 'feier', anlass_notiz: 'x' }],
      })

      expect(bericht.kassenabschluesse[0]?.anlassArt).toBeNull()
      expect(bericht.kassenabschluesse[0]?.anlassNotiz).toBeNull()
      expect(warnSpy).toHaveBeenCalledTimes(1)
    } finally {
      warnSpy.mockRestore()
    }
  })
})

describe('jePreislisteAusRoh und jeArtikelAusRoh', () => {
  it('reichen NULL durch, statt eine Zahl zu erfinden', () => {
    expect(jePreislisteAusRoh({
      artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: null,
      preisliste_id: 'p1', preisliste_bezeichnung: 'Normale Preise', preisliste_ist_standard: true,
      menge: 2, umsatz_cent: 700, rohertrag_cent: null, rohertrag_unvollstaendig: true,
    })).toEqual({
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: null,
      preislisteId: 'p1', preislisteBezeichnung: 'Normale Preise', preislisteIstStandard: true,
      menge: 2, umsatzCent: 700, rohertragCent: null, rohertragUnvollstaendig: true,
    })
    expect(jeArtikelAusRoh({
      artikel_id: 'a1', artikel_bezeichnung: 'Pils', artikel_groesse: '0,5 l',
      menge: 2, umsatz_cent: 700, rohertrag_cent: 400, rohertrag_unvollstaendig: false,
    })).toEqual({
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 2, umsatzCent: 700, rohertragCent: 400, rohertragUnvollstaendig: false,
    })
  })
})

describe('anlassHinweis und berichtHinweise', () => {
  it('sagt nichts ohne Test oder Übung und zählt in Einzahl und Mehrzahl', () => {
    expect(anlassHinweis([{ anlassArt: 'betrieb' }, { anlassArt: null }])).toBeNull()
    expect(anlassHinweis([{ anlassArt: 'probelauf' }])).toBe(
      'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.',
    )
    expect(anlassHinweis([{ anlassArt: 'probelauf' }, { anlassArt: 'schulung' }])).toBe(
      '2 Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.',
    )
  })

  it('hängt den Anlasssatz hinter die gespeicherten Hinweise', () => {
    expect(berichtHinweise({ hinweise: ['A'], kassenabschluesse: [{ anlassArt: 'schulung' }] })).toEqual([
      'A',
      'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.',
    ])
    expect(berichtHinweise({ hinweise: ['A'], kassenabschluesse: [] })).toEqual(['A'])
  })
})

describe('Spaltenköpfe und Leersatz der Pauschalen', () => {
  it('stehen wörtlich fest', () => {
    expect(MONAT_KOPF_PAUSCHALEN).toEqual(['Gebucht am', 'Feier am', 'Betrag', 'Person', 'Kommentar'])
    expect(MONAT_LEER_PAUSCHALEN).toBe('In diesem Monat wurde keine Pauschale für eine Feier gebucht')
  })
})
