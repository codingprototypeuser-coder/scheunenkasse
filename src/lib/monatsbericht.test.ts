import { describe, expect, it, vi } from 'vitest'
import {
  BEZAHLQUELLE_NAME, EINKAUF_TRESOR_TITEL,
  MONAT_KOPF_EINKAEUFE_V5, MONAT_KOPF_LIEFERUNGEN, MONAT_KOPF_PAUSCHALEN, MONAT_LEER_LIEFERUNGEN, MONAT_LEER_PAUSCHALEN,
  MONAT_SUMMEN_EINKAEUFE_V5,
  anlassHinweis, berichtDatenAusRoh, berichtHinweise, einkaeufeAbFassung5, einkaufAbweichungCent, einkaufBezahltAusText,
  einkaufBezahltText, einkaufHerausgegeben, einkaufLeergutText, einkaufMitBezahltAus, einkaufOhneBezahltAusKurz, einkaufOhneBezahltAusSatz,
  einkaufPfandText, einkaufSaetze, einkaufSummeBezahltText, einkaufSummeLeergutText, einkaufSummePfandText,
  einkaufTresorLueckeSatz, einkaufTresorZeigen, einkaufTresorZeile, jeArtikelAusRoh, jePreislisteAusRoh,
} from './monatsbericht.ts'
import type {
  BerichtDatenRoh, MonatsberichtDaten, MonatsberichtEinkaufSummen, MonatsberichtEinkaufSummenRoh,
} from './monatsbericht.ts'
import { BEZAHLQUELLE_NAME as BEZAHLQUELLE_NAME_WEITERGEREICHT } from './bezahlquelle'
import { formatCent } from './money.ts'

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

// ---------------------------------------------------------------------------
// Fassung 5 (Spez 3.80): Pfand, Leergut, Bezahlt und Bezahlt aus je Einkauf,
// die Summen und „Entnommen · Einkauf“.
// ---------------------------------------------------------------------------

/**
 * Vier Einkaeufe, je ein Lueckenfall: vollstaendig aus der Kasse; Pfand
 * unvollstaendig und Leergut fehlt, aus dem Tresor; gar nichts eingetragen;
 * mehr Leergut zurueck als bezahlt (negativ), aus dem Tresor, mit Pfand 0.
 */
const EINKAEUFE_ROH_V5 = [
  {
    wareneingang_id: 'w1', lieferant_bezeichnung: 'Getränke Meier', lieferdatum: '2026-08-03', summe_cent: 2000,
    pfand_cent: 330, pfand_unvollstaendig: false, leergut_cent: 150, bezahlt_cent: 2180, bezahlt_aus: 'kasse',
  },
  {
    wareneingang_id: 'w2', lieferant_bezeichnung: 'Markt', lieferdatum: '2026-08-10', summe_cent: 1500,
    pfand_cent: 120, pfand_unvollstaendig: true, leergut_cent: null, bezahlt_cent: null, bezahlt_aus: 'tresor',
  },
  {
    wareneingang_id: 'w3', lieferant_bezeichnung: 'Hofladen', lieferdatum: '2026-08-12', summe_cent: 800,
    pfand_cent: null, pfand_unvollstaendig: true, leergut_cent: null, bezahlt_cent: null, bezahlt_aus: null,
  },
  {
    wareneingang_id: 'w4', lieferant_bezeichnung: 'Getränke Meier', lieferdatum: '2026-08-20', summe_cent: 400,
    pfand_cent: 0, pfand_unvollstaendig: false, leergut_cent: 990, bezahlt_cent: -590, bezahlt_aus: 'tresor',
  },
]

/** Die Summen dazu, wie private.einkauf_summen sie liefert: jede Summe mit Luecke ist null. */
const SUMMEN_ROH_V5: MonatsberichtEinkaufSummenRoh = {
  anzahl: 4, ware_cent: 4700,
  pfand_cent: null, pfand_unvollstaendig: 2,
  leergut_cent: null, leergut_fehlt: 2,
  bezahlt_cent: null, bezahlt_unbekannt: 2,
  bezahlt_kasse_cent: 2180, bezahlt_tresor_cent: null,
  ohne_bezahlt_aus: 1,
}

const BERICHT_ROH_V5 = {
  ...BERICHT_ROH,
  schema_version: 5,
  uebergabe_abschluss_cent: 700, uebergabe_zwischen_cent: 0, zwischenuebergaben: [],
  pauschale_summe_cent: 0, pauschalen: [],
  wareneingaenge: EINKAEUFE_ROH_V5,
  einkaeufe_summen: SUMMEN_ROH_V5,
  entnahmen_einkauf_cent: 2000,
} satisfies BerichtDatenRoh

/** Eine Kopie ohne den Schluessel, wie ein jsonb, dem er fehlt. */
function ohneSchluessel<T extends object>(obj: T, schluessel: string): T {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => k !== schluessel)) as T
}

/** Meldet console.warn waehrend `lauf` mit und gibt die Meldungen zurueck. */
function mitWarnungen<T>(lauf: () => T): { ergebnis: T; warnungen: string[] } {
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  try {
    const ergebnis = lauf()
    return { ergebnis, warnungen: warnSpy.mock.calls.map((aufruf) => String(aufruf[0])) }
  } finally {
    warnSpy.mockRestore()
  }
}

describe('berichtDatenAusRoh, Fassung 5 (Spez 3.80)', () => {
  it.each([1, 2, 3, 4])('liest bei Fassung %i keine Einkaufsbeträge, auch wenn Schlüssel dabeistehen, und meldet nichts', (fassung) => {
    // Ein Bericht zeigt nie, was er beim Erzeugen nicht kannte: kein „nicht
    // eingetragen“, keine 0,00 €. Auch ein fremder bezahlt_aus und fehlende
    // Summen bleiben in einer alten Fassung stumm.
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh({
        ...BERICHT_ROH_V5,
        schema_version: fassung,
        wareneingaenge: [...EINKAEUFE_ROH_V5, { ...EINKAEUFE_ROH_V5[0]!, wareneingang_id: 'w5', bezahlt_aus: 'bank' }],
        einkaeufe_summen: { ...SUMMEN_ROH_V5, anzahl: 'vier' as unknown as number },
      }))

    expect(bericht.wareneingaenge).toHaveLength(5)
    expect(bericht.wareneingaenge.map((w) => w.betraege)).toEqual([null, null, null, null, null])
    expect(bericht.wareneingaenge[0]).toEqual({
      wareneingangId: 'w1', lieferantBezeichnung: 'Getränke Meier', lieferdatum: '2026-08-03', summeCent: 2000,
      betraege: null,
    })
    expect(bericht.einkaeufeSummen).toBeNull()
    expect(bericht.entnahmenEinkaufCent).toBeNull()
    expect(warnungen).toEqual([])
  })

  it('liest bei Fassung 5 jeden Lückenfall je Einkauf und reicht null durch, nie 0', () => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() => berichtDatenAusRoh(BERICHT_ROH_V5))

    expect(bericht.schemaVersion).toBe(5)
    // Reihenfolge wie gespeichert (die Datenbank ordnet nach Einkaufstag).
    expect(bericht.wareneingaenge).toEqual([
      {
        wareneingangId: 'w1', lieferantBezeichnung: 'Getränke Meier', lieferdatum: '2026-08-03', summeCent: 2000,
        betraege: { pfandCent: 330, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 2180, bezahltAus: 'kasse' },
      },
      {
        wareneingangId: 'w2', lieferantBezeichnung: 'Markt', lieferdatum: '2026-08-10', summeCent: 1500,
        betraege: { pfandCent: 120, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: 'tresor' },
      },
      {
        wareneingangId: 'w3', lieferantBezeichnung: 'Hofladen', lieferdatum: '2026-08-12', summeCent: 800,
        betraege: { pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null },
      },
      {
        wareneingangId: 'w4', lieferantBezeichnung: 'Getränke Meier', lieferdatum: '2026-08-20', summeCent: 400,
        betraege: { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 990, bezahltCent: -590, bezahltAus: 'tresor' },
      },
    ])
    expect(bericht.einkaeufeSummen).toEqual({
      anzahl: 4, wareCent: 4700,
      pfandCent: null, pfandUnvollstaendig: 2,
      leergutCent: null, leergutFehlt: 2,
      bezahltCent: null, bezahltUnbekannt: 2,
      bezahltKasseCent: 2180, bezahltTresorCent: null,
      ohneBezahltAus: 1,
    })
    expect(bericht.entnahmenEinkaufCent).toBe(2000)
    // bezahlt_aus null ist gueltig und meldet nichts.
    expect(warnungen).toEqual([])
    // Alles andere bleibt, auch die Tresorsumme.
    expect(bericht.uebergabeSummeCent).toBe(700)
    expect(bericht.pauschaleSummeCent).toBe(0)
  })

  it('lässt bei Fassung 5 eine 0 eine 0 bleiben: ohne Einkauf und ohne Buchung', () => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh({
        ...BERICHT_ROH_V5,
        wareneingaenge: [],
        einkaeufe_summen: {
          anzahl: 0, ware_cent: 0, pfand_cent: 0, pfand_unvollstaendig: 0, leergut_cent: 0, leergut_fehlt: 0,
          bezahlt_cent: 0, bezahlt_unbekannt: 0, bezahlt_kasse_cent: 0, bezahlt_tresor_cent: 0, ohne_bezahlt_aus: 0,
        },
        entnahmen_einkauf_cent: 0,
      }))

    expect(bericht.wareneingaenge).toEqual([])
    expect(bericht.einkaeufeSummen).toEqual({
      anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
      bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
    })
    expect(bericht.entnahmenEinkaufCent).toBe(0)
    expect(warnungen).toEqual([])
  })

  it('liest eine spätere Fassung weiter wie Fassung 5', () => {
    const bericht = berichtDatenAusRoh({ ...BERICHT_ROH_V5, schema_version: 6 })

    expect(bericht.wareneingaenge[0]?.betraege?.bezahltAus).toBe('kasse')
    expect(bericht.einkaeufeSummen?.bezahltKasseCent).toBe(2180)
    expect(bericht.entnahmenEinkaufCent).toBe(2000)
  })

  it('macht aus einem unbekannten „Bezahlt aus“ null und meldet es genau einmal', () => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh({
        ...BERICHT_ROH_V5,
        wareneingaenge: [{ ...EINKAEUFE_ROH_V5[0]!, bezahlt_aus: 'bank' }],
      }))

    expect(bericht.wareneingaenge[0]?.betraege).toEqual({
      pfandCent: 330, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 2180, bezahltAus: null,
    })
    expect(warnungen).toHaveLength(1)
    expect(warnungen[0]).toContain('bank')
  })

  it('liest eine Fassung 5 ohne einkaeufe_summen ohne Absturz: Summen null, der Rest bleibt', () => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh(ohneSchluessel(BERICHT_ROH_V5, 'einkaeufe_summen')))

    expect(bericht.einkaeufeSummen).toBeNull()
    expect(bericht.entnahmenEinkaufCent).toBe(2000)
    expect(bericht.wareneingaenge[0]?.betraege?.pfandCent).toBe(330)
    expect(warnungen).toHaveLength(1)
  })

  it('liest eine Fassung 5 ohne entnahmen_einkauf_cent ohne Absturz: null statt 0, der Rest bleibt', () => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh(ohneSchluessel(BERICHT_ROH_V5, 'entnahmen_einkauf_cent')))

    expect(bericht.entnahmenEinkaufCent).toBeNull()
    expect(bericht.einkaeufeSummen?.anzahl).toBe(4)
    expect(warnungen).toHaveLength(1)
  })

  it.each([
    ['ohne Zähler', ohneSchluessel(SUMMEN_ROH_V5, 'ohne_bezahlt_aus')],
    ['mit einer Summe als Text', { ...SUMMEN_ROH_V5, bezahlt_kasse_cent: '2180' as unknown as number }],
    ['mit einem Zähler als null', { ...SUMMEN_ROH_V5, bezahlt_unbekannt: null as unknown as number }],
    ['als null', null as unknown as MonatsberichtEinkaufSummenRoh],
  ])('liest Summen %s als null statt als Teilsumme und meldet es', (_fall, summen) => {
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh({ ...BERICHT_ROH_V5, einkaeufe_summen: summen }))

    expect(bericht.einkaeufeSummen).toBeNull()
    expect(warnungen).toHaveLength(1)
  })

  it('liest einen fehlenden Betragsschlüssel einer Zeile nie als 0 und meldet es einmal je Bericht', () => {
    const ohneAlles = ['pfand_cent', 'pfand_unvollstaendig', 'leergut_cent', 'bezahlt_cent', 'bezahlt_aus']
      .reduce((zeile, k) => ohneSchluessel(zeile, k), { ...EINKAEUFE_ROH_V5[0]! })
    const { ergebnis: bericht, warnungen } = mitWarnungen(() =>
      berichtDatenAusRoh({
        ...BERICHT_ROH_V5,
        wareneingaenge: [ohneAlles, ohneSchluessel(EINKAEUFE_ROH_V5[3]!, 'leergut_cent'), EINKAEUFE_ROH_V5[0]!],
      }))

    // Ohne pfand_unvollstaendig behauptet der Bericht keine Vollstaendigkeit.
    expect(bericht.wareneingaenge[0]?.betraege).toEqual({
      pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
    })
    expect(bericht.wareneingaenge[1]?.betraege?.leergutCent).toBeNull()
    expect(bericht.wareneingaenge[2]?.betraege?.leergutCent).toBe(150)
    expect(warnungen).toHaveLength(1)
    expect(warnungen[0]).toMatch(/^Bei 2 Einkäufen /)
  })
})

describe('BEZAHLQUELLE_NAME', () => {
  it('steht im geteilten Modul und wird von bezahlquelle.ts unverändert weitergereicht', () => {
    expect(BEZAHLQUELLE_NAME).toEqual({ kasse: 'Kasse', tresor: 'Tresor' })
    expect(BEZAHLQUELLE_NAME_WEITERGEREICHT).toBe(BEZAHLQUELLE_NAME)
  })
})

/** Summen wie in einer Woche ohne Luecke, alles aus der Kasse; je Fall ueberschrieben. */
function summen(teil: Partial<MonatsberichtEinkaufSummen> = {}): MonatsberichtEinkaufSummen {
  return {
    anzahl: 2, wareCent: 4000,
    pfandCent: 300, pfandUnvollstaendig: 0,
    leergutCent: 100, leergutFehlt: 0,
    bezahltCent: 4200, bezahltUnbekannt: 0,
    bezahltKasseCent: 4200, bezahltTresorCent: 0,
    ohneBezahltAus: 0,
    ...teil,
  }
}

const ERKLAERUNG = '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.'
const gebucht = (cent: number) => `Als „Entnommen · Einkauf“ gebucht: ${formatCent(cent)}.`
const abweichung = (cent: number) =>
  `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(cent)} voneinander ab. ` +
  'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.'
/** Die Abweichung, wenn zugleich Geld herausgegeben wurde: mit der verglichenen Zahl (Spez 3.81). */
const abweichungOhne = (kasse: number, cent: number) =>
  `Ohne die Einkäufe, bei denen das Geschäft Geld herausgab, wurden aus der Kasse ${formatCent(kasse)} ` +
  `bezahlt; das weicht von „Entnommen · Einkauf“ um ${formatCent(cent)} ab. ` +
  'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.'
/** Kein Einkauf aus der Kasse mit negativem „Bezahlt“ (Spez 3.81). */
const KEINE = { anzahl: 0, cent: 0 } as const
const herausgegeben = (anzahl: number, cent: number) =>
  (anzahl === 1
    ? `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(cent)} herausgegeben. `
    : `Bei ${anzahl} Einkäufen aus der Kasse hat das Geschäft zusammen ${formatCent(cent)} herausgegeben. `) +
  'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.'

describe('Kopf und Zellwörter der Einkäufe ab Fassung 5', () => {
  it('stehen wörtlich fest, und der Kopf bis Fassung 4 bleibt', () => {
    expect(MONAT_KOPF_EINKAEUFE_V5).toEqual(['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus'])
    expect(MONAT_KOPF_LIEFERUNGEN).toEqual(['Geschäft', 'Einkaufsdatum', 'Summe'])
    expect(MONAT_LEER_LIEFERUNGEN).toBe('Keine Einkäufe in diesem Monat')
  })

  it('nennt die Summen unter der Tabelle „Summe“ und das Spaltenwort des Kopfes, in der Spaltenfolge', () => {
    expect(MONAT_SUMMEN_EINKAEUFE_V5).toEqual(['Summe Warenwert', 'Summe Pfand', 'Summe Leergut', 'Summe Bezahlt'])
    // Jede gleich „Summe “ und dem Wort ihrer Spalte; Einkaufstag, Geschaeft und
    // „Bezahlt aus“ haben keine Summe.
    expect(MONAT_SUMMEN_EINKAEUFE_V5).toEqual(MONAT_KOPF_EINKAEUFE_V5.slice(2, 6).map((wort) => `Summe ${wort}`))
  })

  it('sagt beim Pfand erst „nicht eingetragen“, dann „unvollständig“', () => {
    expect(einkaufPfandText({ pfandCent: null, pfandUnvollstaendig: true })).toBe('nicht eingetragen')
    expect(einkaufPfandText({ pfandCent: null, pfandUnvollstaendig: false })).toBe('nicht eingetragen')
    expect(einkaufPfandText({ pfandCent: 120, pfandUnvollstaendig: true })).toBe(`${formatCent(120)}, unvollständig`)
    expect(einkaufPfandText({ pfandCent: 330, pfandUnvollstaendig: false })).toBe(formatCent(330))
    expect(einkaufPfandText({ pfandCent: 0, pfandUnvollstaendig: false })).toBe(formatCent(0))
  })

  it('sagt bei Leergut „nicht eingetragen“, bei Bezahlt „unbekannt“, und zeigt negativ als negativ', () => {
    expect(einkaufLeergutText({ leergutCent: null })).toBe('nicht eingetragen')
    expect(einkaufLeergutText({ leergutCent: 990 })).toBe(formatCent(990))
    expect(einkaufBezahltText({ bezahltCent: null })).toBe('unbekannt')
    expect(einkaufBezahltText({ bezahltCent: -590 })).toBe(formatCent(-590))
  })

  it('nennt „Bezahlt aus“ mit den Namen aus BEZAHLQUELLE_NAME oder „nicht eingetragen“', () => {
    expect(einkaufBezahltAusText({ bezahltAus: 'kasse' })).toBe('Kasse')
    expect(einkaufBezahltAusText({ bezahltAus: 'tresor' })).toBe('Tresor')
    expect(einkaufBezahltAusText({ bezahltAus: null })).toBe('nicht eingetragen')
  })

  it('sagt in der Summenzeile bei Pfand und Leergut „unvollständig“, bei Bezahlt „unbekannt“', () => {
    const luecken = summen({ pfandCent: null, leergutCent: null, bezahltCent: null })
    expect(einkaufSummePfandText(luecken)).toBe('unvollständig')
    expect(einkaufSummeLeergutText(luecken)).toBe('unvollständig')
    expect(einkaufSummeBezahltText(luecken)).toBe('unbekannt')
    expect(einkaufSummePfandText(summen())).toBe(formatCent(300))
    expect(einkaufSummeLeergutText(summen())).toBe(formatCent(100))
    expect(einkaufSummeBezahltText(summen({ bezahltCent: -50 }))).toBe(formatCent(-50))
  })
})

describe('einkaufSaetze', () => {
  it('sagt bei vollständigen Einkäufen aus der Kasse ohne Abweichung genau drei Sätze', () => {
    expect(einkaufSaetze(summen(), 4200, true, KEINE)).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(4200)}, aus dem Tresor ${formatCent(0)}.`,
      gebucht(4200),
    ])
  })

  it('zählt in Einzahl und lässt die Abweichung weg, solange ein Einkauf nicht sagt, woher das Geld kam', () => {
    const s = summen({ ohneBezahltAus: 1, bezahltUnbekannt: 1, bezahltCent: null, bezahltKasseCent: 1000 })
    expect(einkaufSaetze(s, 9999, true, KEINE)).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(1000)}, aus dem Tresor ${formatCent(0)}.`,
      gebucht(9999),
      'Bei 1 Einkauf fehlt, woher das Geld kam.',
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
  })

  it('zählt in Mehrzahl', () => {
    const s = summen({ anzahl: 5, ohneBezahltAus: 3, bezahltUnbekannt: 2, bezahltCent: null })
    const saetze = einkaufSaetze(s, 4200, true, KEINE)
    expect(saetze).toContain('Bei 3 Einkäufen fehlt, woher das Geld kam.')
    expect(saetze).toContain('Bei 2 Einkäufen fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.')
  })

  it('nennt die Abweichung ohne Vorzeichen in beide Richtungen', () => {
    expect(einkaufSaetze(summen({ bezahltKasseCent: 4200 }), 3000, true, KEINE).at(-1)).toBe(abweichung(1200))
    expect(einkaufSaetze(summen({ bezahltKasseCent: 3000 }), 4200, true, KEINE).at(-1)).toBe(abweichung(1200))
    expect(einkaufAbweichungCent(summen({ bezahltKasseCent: 4200 }), 3000, 0)).toBe(1200)
    expect(einkaufAbweichungCent(summen({ bezahltKasseCent: 3000 }), 4200, 0)).toBe(1200)
    expect(einkaufAbweichungCent(summen({ bezahltKasseCent: 4200 }), 4200, 0)).toBeNull()
  })

  it('rät nicht, wenn der Kassenanteil unbekannt ist: „unbekannt“ im Satz und keine Abweichung', () => {
    const s = summen({ bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: null, bezahltTresorCent: null })
    expect(einkaufSaetze(s, 3000, true, KEINE)).toEqual([
      ERKLAERUNG,
      'Davon aus der Kasse unbekannt, aus dem Tresor unbekannt.',
      gebucht(3000),
      'Bei 1 Einkauf fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.',
    ])
    expect(einkaufAbweichungCent(s, 3000, 0)).toBeNull()
  })

  it('lässt „Davon aus der Kasse …“ weg, wenn kein Einkauf „Bezahlt aus“ trägt', () => {
    const s = summen({ ohneBezahltAus: 2, bezahltKasseCent: 0, bezahltTresorCent: 0 })
    expect(einkaufSaetze(s, 500, true, KEINE)).toEqual([
      ERKLAERUNG,
      gebucht(500),
      'Bei 2 Einkäufen fehlt, woher das Geld kam.',
    ])
  })

  it('zeigt einen negativen Tresoranteil als negativen Betrag', () => {
    const s = summen({ bezahltKasseCent: 4200, bezahltTresorCent: -590 })
    expect(einkaufSaetze(s, 4200, true, KEINE)[1]).toBe(`Davon aus der Kasse ${formatCent(4200)}, aus dem Tresor ${formatCent(-590)}.`)
  })

  it('sagt ohne Einkauf nichts, solange nichts entnommen ist, sonst „gebucht“ und die ganze Abweichung', () => {
    const leer = summen({
      anzahl: 0, wareCent: 0, pfandCent: 0, leergutCent: 0, bezahltCent: 0, bezahltKasseCent: 0, bezahltTresorCent: 0,
    })
    expect(einkaufSaetze(leer, 0, false, KEINE)).toEqual([])
    expect(einkaufSaetze(leer, null, false, KEINE)).toEqual([])
    expect(einkaufSaetze(leer, 1500, false, KEINE)).toEqual([gebucht(1500), abweichung(1500)])
  })

  it('lässt bei unbekannter Buchung „gebucht“ und die Abweichung weg, statt mit 0 zu rechnen', () => {
    expect(einkaufSaetze(summen({ bezahltKasseCent: 4200 }), null, true, KEINE)).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(4200)}, aus dem Tresor ${formatCent(0)}.`,
    ])
    expect(einkaufAbweichungCent(summen({ bezahltKasseCent: 4200 }), null, 0)).toBeNull()
  })

  it('schreibt keinen Gedankenstrich, kein null, kein NaN und kein undefined', () => {
    const alle = [
      ...einkaufSaetze(summen({ ohneBezahltAus: 1, bezahltUnbekannt: 3, bezahltKasseCent: null }), 100, true, KEINE),
      ...einkaufSaetze(summen(), 100, true, KEINE),
      ...einkaufSaetze(summen(), 100, false, KEINE),
    ].join('\n')
    expect(alle).not.toMatch(/[–—]|null|NaN|undefined/)
  })
})

describe('einkaufHerausgegeben und der Satz dazu (Spez 3.81)', () => {
  it('zählt nur Einkäufe aus der Kasse mit ausgerechnetem „Bezahlt“ unter 0, den Betrag ohne Vorzeichen', () => {
    expect(einkaufHerausgegeben([])).toEqual(KEINE)
    expect(
      einkaufHerausgegeben([
        { bezahltCent: -570, bezahltAus: 'kasse' },
        { bezahltCent: 5420, bezahltAus: 'kasse' },
        { bezahltCent: -250, bezahltAus: 'kasse' },
        { bezahltCent: -900, bezahltAus: 'tresor' },
        { bezahltCent: -100, bezahltAus: null },
        { bezahltCent: null, bezahltAus: 'kasse' },
        { bezahltCent: 0, bezahltAus: 'kasse' },
      ]),
    ).toEqual({ anzahl: 2, cent: 820 })
  })

  it('nennt den Betrag nach „gebucht“ und meldet keine Abweichung, wenn die Entnahmen die übrigen Kassen-Einkäufe decken', () => {
    // Kasse: ein Einkauf 54,20, einer -5,70 (das Geschaeft gibt 5,70 heraus). Saldo 48,50, entnommen 54,20.
    const s = summen({ bezahltKasseCent: 4850, bezahltCent: 4850 })
    expect(einkaufSaetze(s, 5420, true, { anzahl: 1, cent: 570 })).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(4850)}, aus dem Tresor ${formatCent(0)}.`,
      gebucht(5420),
      herausgegeben(1, 570),
    ])
    expect(einkaufAbweichungCent(s, 5420, 570)).toBeNull()
  })

  it('meldet weiter eine echte Abweichung, gerechnet ohne die herausgegebenen Einkäufe', () => {
    // Nur den Saldo entnommen: 54,20 haetten es sein muessen.
    const s = summen({ bezahltKasseCent: 4850, bezahltCent: 4850 })
    expect(einkaufSaetze(s, 4850, true, { anzahl: 1, cent: 570 })).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(4850)}, aus dem Tresor ${formatCent(0)}.`,
      gebucht(4850),
      herausgegeben(1, 570),
      // Nicht „Aus der Kasse bezahlt … weichen ab“: Darueber stehen 48,50 und 48,50.
      abweichungOhne(5420, 570),
    ])
    expect(einkaufAbweichungCent(s, 4850, 570)).toBe(570)
    // Ein Einkauf, der nur herausgibt, und keine Entnahme: kein Fehler, den ein Eintrag beheben muesste.
    expect(einkaufAbweichungCent(summen({ bezahltKasseCent: -570, bezahltCent: -570 }), 0, 570)).toBeNull()
  })

  it('zählt in Mehrzahl mit „zusammen“', () => {
    const saetze = einkaufSaetze(summen({ bezahltKasseCent: 4600 }), 5420, true, { anzahl: 2, cent: 820 })
    expect(saetze).toContain(herausgegeben(2, 820))
    expect(saetze.at(-1)).toBe(herausgegeben(2, 820))
  })

  it('steht auch, wenn anderswo etwas fehlt und deshalb keine Abweichung gerechnet wird', () => {
    const s = summen({ anzahl: 3, ohneBezahltAus: 1, bezahltKasseCent: -570 })
    expect(einkaufSaetze(s, 0, true, { anzahl: 1, cent: 570 })).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(-570)}, aus dem Tresor ${formatCent(0)}.`,
      gebucht(0),
      herausgegeben(1, 570),
      'Bei 1 Einkauf fehlt, woher das Geld kam.',
    ])
  })

  it('steht an der Stelle von „gebucht“, wenn der Bericht die Entnahmen nicht kennt', () => {
    expect(einkaufSaetze(summen({ bezahltKasseCent: -570 }), null, true, { anzahl: 1, cent: 570 })).toEqual([
      ERKLAERUNG,
      `Davon aus der Kasse ${formatCent(-570)}, aus dem Tresor ${formatCent(0)}.`,
      herausgegeben(1, 570),
    ])
  })

  it('schreibt keinen Gedankenstrich, kein null, kein NaN und kein undefined', () => {
    const alle = [
      ...einkaufSaetze(summen(), 100, true, { anzahl: 1, cent: 570 }),
      ...einkaufSaetze(summen(), 100, true, { anzahl: 3, cent: 1999 }),
    ].join('\n')
    expect(alle).not.toMatch(/[–—]|null|NaN|undefined/)
  })
})

describe('einkaufTresorZeile', () => {
  it('fehlt bis Fassung 4, ohne Einkauf und wenn kein Einkauf „Bezahlt aus“ trägt', () => {
    expect(einkaufTresorZeile(null)).toBeNull()
    expect(einkaufTresorZeile(summen({ anzahl: 0, ohneBezahltAus: 0 }))).toBeNull()
    expect(einkaufTresorZeile(summen({ anzahl: 2, ohneBezahltAus: 2 }))).toBeNull()
    expect(einkaufTresorZeigen(null)).toBe(false)
    expect(einkaufTresorZeigen(summen({ anzahl: 0, ohneBezahltAus: 0 }))).toBe(false)
    expect(einkaufTresorZeigen(summen({ anzahl: 2, ohneBezahltAus: 2 }))).toBe(false)
  })

  it('folgt derselben Regel wie „Davon aus der Kasse …“', () => {
    for (const s of [summen(), summen({ ohneBezahltAus: 1 }), summen({ ohneBezahltAus: 2 }), summen({ anzahl: 0 })]) {
      const davonDa = einkaufSaetze(s, 0, true, KEINE).some((satz) => satz.startsWith('Davon aus der Kasse'))
      expect(einkaufTresorZeigen(s)).toBe(davonDa)
      expect(einkaufMitBezahltAus(s)).toBe(davonDa)
    }
  })

  it('nennt den Betrag aus dem Tresor, „unbekannt“ bei einer Lücke und negativ als negativ', () => {
    expect(einkaufTresorZeile(summen({ bezahltTresorCent: 2500 }))).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(2500)}`)
    expect(einkaufTresorZeile(summen({ bezahltTresorCent: 0 }))).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(0)}`)
    expect(einkaufTresorZeile(summen({ bezahltTresorCent: null }))).toBe('Für Einkäufe aus dem Tresor bezahlt: unbekannt')
    expect(einkaufTresorZeile(summen({ bezahltTresorCent: -590 }))).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(-590)}`)
  })

  it('heisst nicht „davon“ und enthält „Insgesamt in den Tresor“ nicht', () => {
    expect(EINKAUF_TRESOR_TITEL).toBe('Für Einkäufe aus dem Tresor bezahlt')
    const zeile = einkaufTresorZeile(summen({ bezahltTresorCent: 2500 }))
    expect(zeile).not.toMatch(/davon|Davon|Insgesamt in den Tresor/)
  })
})

describe('einkaeufeAbFassung5, die eine Weiche', () => {
  const V5 = berichtDatenAusRoh(BERICHT_ROH_V5)

  it('gibt ab Fassung 5 Summen und Zeilen zurück, jede Zeile mit ihren Beträgen', () => {
    const v5 = einkaeufeAbFassung5(V5)
    expect(v5?.summen).toBe(V5.einkaeufeSummen)
    expect(v5?.zeilen).toEqual(V5.wareneingaenge)
    expect(v5?.zeilen.map((w) => w.betraege.bezahltAus)).toEqual(['kasse', 'tresor', null, 'tresor'])
  })

  it('gibt mit Summen und ohne Einkauf eine leere Liste zurück, nicht null', () => {
    expect(einkaeufeAbFassung5({ ...V5, wareneingaenge: [] })).toEqual({ summen: V5.einkaeufeSummen, zeilen: [] })
  })

  it('gibt bis Fassung 4 und bei unlesbaren Summen null', () => {
    for (const fassung of [1, 2, 3, 4]) {
      expect(einkaeufeAbFassung5(berichtDatenAusRoh({ ...BERICHT_ROH_V5, schema_version: fassung }))).toBeNull()
    }
    expect(einkaeufeAbFassung5({ ...V5, einkaeufeSummen: null })).toBeNull()
  })

  it('gibt null, wenn einem Bericht alter Form der Schlüssel ganz fehlt', () => {
    // undefined statt null, und eine leere Liste: Hier entscheiden allein die Summen.
    const alt = { ...V5, wareneingaenge: [], einkaeufeSummen: undefined as unknown as MonatsberichtDaten['einkaeufeSummen'] }
    expect(einkaeufeAbFassung5(alt)).toBeNull()
  })

  it('gibt null, sobald eine Zeile keine Beträge trägt, statt eine Zeile ohne sie zu zeigen', () => {
    const [erste, ...rest] = V5.wareneingaenge
    expect(einkaeufeAbFassung5({ ...V5, wareneingaenge: [...rest, { ...erste!, betraege: null }] })).toBeNull()
  })
})

describe('Hinweis unter der Tresorzeile', () => {
  it('ist der Satz, den einkaufSaetze unter der Tabelle sagt, in Einzahl und Mehrzahl', () => {
    expect(einkaufOhneBezahltAusSatz(1)).toBe('Bei 1 Einkauf fehlt, woher das Geld kam.')
    expect(einkaufOhneBezahltAusSatz(3)).toBe('Bei 3 Einkäufen fehlt, woher das Geld kam.')
    expect(einkaufSaetze(summen({ anzahl: 3, ohneBezahltAus: 2 }), null, true, KEINE)).toContain(einkaufOhneBezahltAusSatz(2))
  })

  it('steht nur mit der Tresorzeile und nur, solange bei einem Einkauf „Bezahlt aus“ fehlt', () => {
    const teils = summen({ anzahl: 3, ohneBezahltAus: 1, bezahltTresorCent: 1200 })
    expect(einkaufTresorZeile(teils)).toBe(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(1200)}`)
    expect(einkaufTresorLueckeSatz(teils)).toBe('Bei 1 Einkauf fehlt, woher das Geld kam.')
    expect(einkaufTresorLueckeSatz(summen({ anzahl: 5, ohneBezahltAus: 2 }))).toBe('Bei 2 Einkäufen fehlt, woher das Geld kam.')
    // Jeder Einkauf sagt, woher das Geld kam: Die Tresorzeile ist die ganze Summe.
    expect(einkaufTresorZeile(summen())).not.toBeNull()
    expect(einkaufTresorLueckeSatz(summen())).toBeNull()
    // Ohne Tresorzeile kein Hinweis darunter, auch wenn „Bezahlt aus“ fehlt.
    expect(einkaufTresorZeile(summen({ anzahl: 2, ohneBezahltAus: 2 }))).toBeNull()
    expect(einkaufTresorLueckeSatz(summen({ anzahl: 2, ohneBezahltAus: 2 }))).toBeNull()
    expect(einkaufTresorLueckeSatz(summen({ anzahl: 0, ohneBezahltAus: 0 }))).toBeNull()
    expect(einkaufTresorLueckeSatz(null)).toBeNull()
  })
})

describe('einkaufOhneBezahltAusKurz', () => {
  it('ist die Kurzform für die CSV-Datei: Einzahl genau bei 1, ohne Komma und Punkt, typografische Anführungszeichen', () => {
    expect(einkaufOhneBezahltAusKurz(1)).toBe('1 Einkauf ohne „Bezahlt aus“')
    expect(einkaufOhneBezahltAusKurz(2)).toBe('2 Einkäufe ohne „Bezahlt aus“')
    expect(einkaufOhneBezahltAusKurz(11)).toBe('11 Einkäufe ohne „Bezahlt aus“')
    expect(einkaufOhneBezahltAusKurz(1)).not.toMatch(/[,."]/)
  })
})
