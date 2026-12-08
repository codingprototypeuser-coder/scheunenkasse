import { describe, expect, it } from 'vitest'
import type { Entnahmezweck } from '../abschluss/typen'
import { formatCent } from '../lib/money'
import { einkaufTresorLueckeSatz } from '../lib/monatsbericht'
import { monatTeiltext, wochenTeiltext } from './teiltext'
import type {
  MonatsberichtDaten,
  Monatsabschluss,
  WochenAbend,
  Wochenuebersicht,
} from './typen'

const NB = ' '

const ZWECKE: readonly { wert: Entnahmezweck; text: string }[] = [
  { wert: 'feier', text: 'Feier' },
  { wert: 'baumaterial', text: 'Baumaterial' },
  { wert: 'einkauf', text: 'Einkauf' },
  { wert: 'sonstiges', text: 'Sonstiges' },
]

function abend(zusatz: Partial<WochenAbend> = {}): WochenAbend {
  return {
    id: 'a1',
    abendtag: '2026-11-20',
    abgeschlossenAm: '2026-11-21T00:40:00Z',
    anlassArt: 'betrieb',
    anlassNotiz: null,
    gezaehltVon: 'Anna Beispiel',
    sollCent: 0,
    istCent: 0,
    differenzCent: 0,
    uebergabeCent: 0,
    korrigiert: false,
    ...zusatz,
  }
}

function woche(zusatz: Partial<Wochenuebersicht> = {}): Wochenuebersicht {
  return {
    von: '2026-11-17',
    bis: '2026-11-23',
    // Drei Abende wie die Summenzeile: einer mit Unterschied, zusammen −2,30 €.
    abende: [abend({ id: 'a1', differenzCent: -230 }), abend({ id: 'a2' }), abend({ id: 'a3' })],
    abendSummen: {
      anzahl: 3,
      sollCent: 0,
      istCent: 0,
      differenzCent: -230,
      uebergabeCent: 90000,
    },
    geld: {
      einlageCent: 5000,
      entnahmeCent: 42000,
      jeZweck: { feier: 32000, baumaterial: 8000, einkauf: 2000, sonstiges: 0 },
      ohneZweckCent: 0,
      trinkgeldCent: 3500,
      zwischenuebergabeCent: 20000,
      pauschaleCent: 0,
    },
    einkaeufe: [],
    einkaeufeSummeCent: 61240,
    // Spez 3.79: wie einkaeufeSummeCent ohne die Liste darueber, als ein
    // Einkauf von vor 3.79 (Pfand, Leergut, „Bezahlt aus“ nicht eingetragen).
    einkaeufeSummen: {
      anzahl: 1, wareCent: 61240, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
      bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
    },
    laufendOffen: true,
    ...zusatz,
  }
}

describe('wochenTeiltext', () => {
  it('schreibt das Beispiel des Entwurfs Zeichen fuer Zeichen', () => {
    expect(wochenTeiltext(woche(), ZWECKE)).toBe(
      [
        'Wochenübersicht 17.11.2026 bis 23.11.2026',
        `3 Abrechnungen, davon 1 mit Unterschied · Unterschied zusammen: Es fehlen 2,30${NB}€`,
        `In den Tresor beim Abrechnen 900,00${NB}€`,
        `Eingelegt 50,00${NB}€ · Entnommen 420,00${NB}€ (Feier 320,00${NB}€, Baumaterial 80,00${NB}€, Einkauf 20,00${NB}€)`,
        `Trinkgeld 35,00${NB}€ · In den Tresor zwischendurch 200,00${NB}€`,
        `Einkäufe: Warenwert ${formatCent(61240)}, bezahlt unbekannt`,
        'Die laufende Abrechnung fehlt noch.',
      ].join('\n'),
    )
  })

  it('besteht bei leerer Woche nur aus den Pflichtzeilen', () => {
    const leer = woche({
      abende: [],
      abendSummen: { anzahl: 0, sollCent: 0, istCent: 0, differenzCent: 0, uebergabeCent: 0 },
      geld: {
        einlageCent: 0,
        entnahmeCent: 0,
        jeZweck: { feier: 0, baumaterial: 0, einkauf: 0, sonstiges: 0 },
        ohneZweckCent: 0,
        trinkgeldCent: 0,
        zwischenuebergabeCent: 0,
        pauschaleCent: 0,
      },
      einkaeufeSummeCent: 0,
      // Ohne Einkauf sind die Summen 0, nicht null (Spez 3.79).
      einkaeufeSummen: {
        anzahl: 0, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 0, leergutFehlt: 0,
        bezahltCent: 0, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 0,
      },
      laufendOffen: false,
    })
    expect(wochenTeiltext(leer, ZWECKE)).toBe(
      [
        'Wochenübersicht 17.11.2026 bis 23.11.2026',
        'Keine Abrechnung',
        `In den Tresor beim Abrechnen 0,00${NB}€`,
        `Eingelegt 0,00${NB}€ · Entnommen 0,00${NB}€`,
      ].join('\n'),
    )
  })

  it('nennt Warenwert und Bezahlt aus den Summen, nicht aus der Liste (Spez 3.79)', () => {
    const summen = woche().einkaeufeSummen
    const bekannt = woche({
      einkaeufeSummen: {
        ...summen, pfandCent: 1800, pfandUnvollstaendig: 0, leergutCent: 300, leergutFehlt: 0,
        bezahltCent: 62740, bezahltUnbekannt: 0, bezahltKasseCent: 62740, ohneBezahltAus: 0,
      },
    })
    expect(wochenTeiltext(bekannt, ZWECKE)).toContain(`\nEinkäufe: Warenwert ${formatCent(61240)}, bezahlt ${formatCent(62740)}\n`)
    expect(wochenTeiltext(bekannt, ZWECKE)).not.toContain('Kassenzettel')
  })

  it('nennt einen Einkauf auch ohne Warenwert, etwa wenn nur Leergut zurueckging', () => {
    const nurLeergut = woche({
      einkaeufeSummeCent: 0,
      einkaeufeSummen: {
        anzahl: 1, wareCent: 0, pfandCent: 0, pfandUnvollstaendig: 0, leergutCent: 1500, leergutFehlt: 0,
        bezahltCent: -1500, bezahltUnbekannt: 0, bezahltKasseCent: 0, bezahltTresorCent: -1500, ohneBezahltAus: 0,
      },
    })
    expect(wochenTeiltext(nurLeergut, ZWECKE)).toContain(
      `\nEinkäufe: Warenwert ${formatCent(0)}, bezahlt ${formatCent(-1500)}\n`,
    )
  })

  it('schreibt „1 Abrechnung“ im Singular, ohne „davon“ und ohne „zusammen“', () => {
    const w = woche({
      abende: [abend({ differenzCent: -230 })],
      abendSummen: { ...woche().abendSummen, anzahl: 1 },
    })
    expect(wochenTeiltext(w, ZWECKE).split('\n')[1]).toBe(
      `1 Abrechnung · Unterschied: Es fehlen 2,30${NB}€`,
    )
  })

  it('nennt bei verrechneten Unterschieden, wie viele Abende einen hatten', () => {
    const w = woche({
      abende: [abend({ id: 'a1', differenzCent: -20 }), abend({ id: 'a2', differenzCent: 20 })],
      abendSummen: { ...woche().abendSummen, anzahl: 2, differenzCent: 0 },
    })
    expect(wochenTeiltext(w, ZWECKE).split('\n')[1]).toBe(
      '2 Abrechnungen, davon 2 mit Unterschied · Unterschied zusammen: Stimmt genau',
    )
  })

  it('lässt „davon“ weg, wenn jeder Abend genau stimmt', () => {
    const w = woche({
      abende: [abend({ id: 'a1' }), abend({ id: 'a2' }), abend({ id: 'a3' })],
      abendSummen: { ...woche().abendSummen, differenzCent: 0 },
    })
    expect(wochenTeiltext(w, ZWECKE).split('\n')[1]).toBe(
      '3 Abrechnungen · Unterschied zusammen: Stimmt genau',
    )
  })

  it('nennt „Ohne Zweck (alt)“ zuletzt und nur über 0', () => {
    const w = woche({ geld: { ...woche().geld, ohneZweckCent: 1000, entnahmeCent: 43000 } })
    expect(wochenTeiltext(w, ZWECKE)).toContain(
      `Einkauf 20,00${NB}€, Ohne Zweck (alt) 10,00${NB}€)`,
    )
    expect(wochenTeiltext(woche(), ZWECKE)).not.toContain('Ohne Zweck')
  })

  it('folgt der Reihenfolge der übergebenen Zwecke', () => {
    const umgekehrt = [...ZWECKE].reverse()
    expect(wochenTeiltext(woche(), umgekehrt)).toContain(
      `(Einkauf 20,00${NB}€, Baumaterial 80,00${NB}€, Feier 320,00${NB}€)`,
    )
  })

  it('lässt die letzte Zeile ohne laufende Abrechnung weg', () => {
    const text = wochenTeiltext(woche({ laufendOffen: false }), ZWECKE)
    expect(text).not.toContain('laufende Abrechnung')
  })

  it('lässt Trinkgeld und Zwischenübergabe bei 0 weg, je einzeln', () => {
    const nurTrinkgeld = woche({ geld: { ...woche().geld, zwischenuebergabeCent: 0 } })
    expect(wochenTeiltext(nurTrinkgeld, ZWECKE)).toContain(`\nTrinkgeld 35,00${NB}€\n`)
    const nurZwischen = woche({ geld: { ...woche().geld, trinkgeldCent: 0 } })
    expect(wochenTeiltext(nurZwischen, ZWECKE)).toContain(
      `\nIn den Tresor zwischendurch 200,00${NB}€\n`,
    )
  })

  it('setzt die Pauschalen vorn in die Zeile mit Trinkgeld und Zwischenübergabe (Spez 3.52)', () => {
    const w = woche({ geld: { ...woche().geld, pauschaleCent: 7000 } })
    expect(wochenTeiltext(w, ZWECKE)).toContain(
      `\nPauschalen für Feiern 70,00${NB}€ · Trinkgeld 35,00${NB}€ · In den Tresor zwischendurch 200,00${NB}€\n`,
    )
    const nurPauschale = woche({ geld: { ...woche().geld, pauschaleCent: 7000, trinkgeldCent: 0, zwischenuebergabeCent: 0 } })
    expect(wochenTeiltext(nurPauschale, ZWECKE)).toContain(`\nPauschalen für Feiern 70,00${NB}€\n`)
  })

  it('lässt die Pauschalen bei 0 weg', () => {
    expect(wochenTeiltext(woche(), ZWECKE)).not.toContain('Pauschale')
  })

  it('nennt keine Person', () => {
    expect(wochenTeiltext(woche(), ZWECKE)).not.toContain('Anna')
  })
})

function bericht(zusatz: Partial<MonatsberichtDaten> = {}): MonatsberichtDaten {
  const zeile = (differenzCent: number) => ({
    kassenabschlussId: 'k',
    zeitraumVon: '2026-10-01T00:00:00Z',
    zeitraumBis: '2026-10-02T00:00:00Z',
    sollCent: 0,
    istCent: 0,
    differenzCent,
    uebergabeCent: 0,
    korrigiert: false,
    gegengezeichnet: false,
    anlassArt: null,
    anlassNotiz: null,
  })
  return {
    schemaVersion: 2,
    monat: '2026-10',
    zeitraumVon: '2026-09-30T22:00:00Z',
    zeitraumBis: '2026-10-31T23:00:00Z',
    umsatzGesamtCent: 384000,
    rohertragGesamtCent: null,
    rohertragGesamtUnvollstaendig: false,
    umsatzArtikel: [],
    ranglisteArtikel: [],
    wareneingaenge: [
      { wareneingangId: 'w1', lieferantBezeichnung: 'A', lieferdatum: '2026-10-05', summeCent: 100000, betraege: null },
      { wareneingangId: 'w2', lieferantBezeichnung: 'B', lieferdatum: '2026-10-12', summeCent: 21000, betraege: null },
    ],
    einkaeufeSummen: null, entnahmenEinkaufCent: null,
    kassenabschluesse: [
      ...Array.from({ length: 11 }, () => zeile(0)),
      zeile(-410),
    ],
    uebergabeSummeCent: 290000,
    uebergabeAbschlussCent: 290000,
    uebergabeZwischenCent: 0,
    zwischenuebergaben: [],
    pauschaleSummeCent: null, pauschalen: [],
    bestandsveraenderung: [],
    hinweise: [],
    ...zusatz,
  }
}

function monat(berichtDaten: MonatsberichtDaten): Monatsabschluss {
  return {
    id: 'm1',
    monat: '2026-10',
    version: 1,
    nutzerId: 'u1',
    berichtDaten,
    begruendung: null,
    erstelltAm: '2026-11-01T08:00:00Z',
  }
}

describe('monatTeiltext', () => {
  it('schreibt das Beispiel des Entwurfs Zeichen fuer Zeichen', () => {
    expect(monatTeiltext(monat(bericht()))).toBe(
      [
        'Monatsabrechnung Oktober 2026, Stand vom 01.11.2026, 09:00',
        `Umsatz 3.840,00${NB}€`,
        `12 Abrechnungen, davon 1 mit Unterschied · Unterschied zusammen: Es fehlen 4,10${NB}€`,
        `Insgesamt in den Tresor 2.900,00${NB}€`,
        `Einkäufe laut Kassenzettel 1.210,00${NB}€`,
      ].join('\n'),
    )
  })

  it('kommt mit einem Bericht der Fassung 1 alter Form zurecht', () => {
    // Alte Form: keine Wareneingaenge, Zwischenuebergabe-Felder null/fehlend.
    const alt = bericht({
      wareneingaenge: undefined as unknown as MonatsberichtDaten['wareneingaenge'],
      uebergabeZwischenCent: null as unknown as number,
      zwischenuebergaben: undefined as unknown as MonatsberichtDaten['zwischenuebergaben'],
    })
    const text = monatTeiltext(monat(alt))
    expect(text).not.toMatch(/null|NaN|undefined/)
    expect(text).not.toContain('Einkäufe laut')
    expect(text).toContain('Insgesamt in den Tresor')
  })

  it('nennt die Pauschalen bei Fassung 4 direkt unter der Umsatzzeile (Spez 3.52)', () => {
    const b = bericht({ schemaVersion: 4, pauschaleSummeCent: 7000 })
    const zeilen = monatTeiltext(monat(b)).split('\n')
    expect(zeilen[1]).toBe(`Umsatz 3.840,00${NB}€`)
    expect(zeilen[2]).toBe(`Pauschalen für Feiern 70,00${NB}€`)
  })

  it('lässt die Pauschalen bei Summe 0 und bei Fassung 3 weg', () => {
    expect(monatTeiltext(monat(bericht({ schemaVersion: 4, pauschaleSummeCent: 0 })))).not.toContain('Pauschale')
    expect(monatTeiltext(monat(bericht({ schemaVersion: 3, pauschaleSummeCent: null })))).not.toContain('Pauschale')
    // Ein Bericht alter Form kann das Feld ganz auslassen.
    const alt = bericht({ pauschaleSummeCent: undefined as unknown as number | null })
    const text = monatTeiltext(monat(alt))
    expect(text).not.toContain('Pauschale')
    expect(text).not.toMatch(/null|NaN|undefined/)
  })

  it('lässt die Einkaufszeile bei Summe 0 weg', () => {
    expect(monatTeiltext(monat(bericht({ wareneingaenge: [] })))).not.toContain('Einkäufe laut')
  })

  // Spez 3.80: Bis Fassung 4 bleibt der Text, wie er war, samt „Einkäufe laut
  // Kassenzettel“ aus der Liste gerechnet.
  it.each([1, 3, 4])('schreibt bei Fassung %i die Einkaufszeile wie bisher', (schemaVersion) => {
    const zeilen = monatTeiltext(monat(bericht({ schemaVersion }))).split('\n')
    expect(zeilen.at(-1)).toBe(`Einkäufe laut Kassenzettel ${formatCent(121000)}`)
    expect(zeilen.at(-2)).toBe(`Insgesamt in den Tresor ${formatCent(290000)}`)
    expect(zeilen.join('\n')).not.toMatch(/Warenwert|bezahlt/)
  })

  it('schreibt eine Fassung 5 ohne lesbare Summen Zeichen für Zeichen wie die alte Form', () => {
    // einkaeufeSummen null in einer Fassung 5 (Schluessel unlesbar): Dann ist
    // die alte Zeile die ehrliche, auch wenn die Zeilen Betraege tragen.
    const betraege = { pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 99999, bezahltAus: 'tresor' as const }
    const kaputt = bericht({
      schemaVersion: 5,
      wareneingaenge: bericht().wareneingaenge.map((w) => ({ ...w, betraege })),
      einkaeufeSummen: null,
      entnahmenEinkaufCent: 3000,
    })
    expect(monatTeiltext(monat(kaputt))).toBe(monatTeiltext(monat(bericht())))
  })

  it('kommt mit einem Bericht alter Form ohne den Schlüssel der Einkaufssummen zurecht', () => {
    const alt = bericht({
      einkaeufeSummen: undefined as unknown as MonatsberichtDaten['einkaeufeSummen'],
      entnahmenEinkaufCent: undefined as unknown as MonatsberichtDaten['entnahmenEinkaufCent'],
    })
    const text = monatTeiltext(monat(alt))
    expect(text).not.toMatch(/null|NaN|undefined/)
    expect(text.split('\n').at(-1)).toBe(`Einkäufe laut Kassenzettel ${formatCent(121000)}`)
  })

  describe('Einkäufe ab Fassung 5 (Spez 3.80)', () => {
    type Summen = NonNullable<MonatsberichtDaten['einkaeufeSummen']>
    // Zwei Einkaeufe, einer aus der Kasse, einer aus dem Tresor, alles
    // eingetragen. ABSICHTLICH weicht der Warenwert von der Summe der Liste
    // (1.210,00 €) ab: Der Text liest die Summen der Datenbank, nie die Liste.
    const SUMMEN: Summen = {
      anzahl: 2, wareCent: 125000, pfandCent: 3600, pfandUnvollstaendig: 0, leergutCent: 1500, leergutFehlt: 0,
      bezahltCent: 127100, bezahltUnbekannt: 0, bezahltKasseCent: 100000, bezahltTresorCent: 27100, ohneBezahltAus: 0,
    }
    // Ab Fassung 5 traegt jede Zeile Betraege; sonst waehlt die Weiche
    // (einkaeufeAbFassung5) die alte Form. Die Werte zaehlen im Text nicht.
    const BETRAEGE = { pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 0, bezahltCent: 0, bezahltAus: 'kasse' as const }
    const ZEILEN_V5 = bericht().wareneingaenge.map((w) => ({ ...w, betraege: BETRAEGE }))
    const fuenf = (summen: Partial<Summen> = {}, zusatz: Partial<MonatsberichtDaten> = {}) =>
      monatTeiltext(monat(bericht({
        schemaVersion: 5, wareneingaenge: ZEILEN_V5, einkaeufeSummen: { ...SUMMEN, ...summen }, entnahmenEinkaufCent: 100000,
        ...zusatz,
      })))

    it('schreibt das Beispiel Zeichen für Zeichen, mit der Tresorzeile direkt unter „Insgesamt in den Tresor“', () => {
      expect(fuenf()).toBe(
        [
          'Monatsabrechnung Oktober 2026, Stand vom 01.11.2026, 09:00',
          `Umsatz ${formatCent(384000)}`,
          `12 Abrechnungen, davon 1 mit Unterschied · Unterschied zusammen: Es fehlen ${formatCent(410)}`,
          `Insgesamt in den Tresor ${formatCent(290000)}`,
          `Für Einkäufe aus dem Tresor bezahlt: ${formatCent(27100)}`,
          `Einkäufe: Warenwert ${formatCent(125000)}, bezahlt ${formatCent(127100)}`,
        ].join('\n'),
      )
    })

    it('schreibt die Einkaufszeile wörtlich wie die Wochenübersicht', () => {
      for (const summen of [SUMMEN, { ...SUMMEN, bezahltCent: null, bezahltUnbekannt: 1 }]) {
        const wochenzeile = wochenTeiltext(woche({ einkaeufeSummen: summen }), ZWECKE)
          .split('\n').find((z) => z.startsWith('Einkäufe'))
        const monatszeile = fuenf(summen).split('\n').find((z) => z.startsWith('Einkäufe'))
        expect(monatszeile).toBeDefined()
        expect(monatszeile).toBe(wochenzeile)
      }
    })

    it('sagt „bezahlt unbekannt“ und beim Tresor „unbekannt“, wenn sich das nicht ausrechnen lässt', () => {
      const zeilen = fuenf({ bezahltCent: null, bezahltUnbekannt: 1, bezahltTresorCent: null }).split('\n')
      expect(zeilen.at(-2)).toBe('Für Einkäufe aus dem Tresor bezahlt: unbekannt')
      expect(zeilen.at(-1)).toBe(`Einkäufe: Warenwert ${formatCent(125000)}, bezahlt unbekannt`)
    })

    it('zeigt ein Guthaben aus dem Tresor als negativen Betrag', () => {
      expect(fuenf({ bezahltTresorCent: -1000 })).toContain(`\nFür Einkäufe aus dem Tresor bezahlt: ${formatCent(-1000)}\n`)
    })

    it('lässt die Tresorzeile weg, wenn kein Einkauf „Bezahlt aus“ trägt', () => {
      // einkauf_summen liefert dann 0 statt null; 0,00 waere eine Behauptung.
      const zeilen = fuenf({ bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 2 }).split('\n')
      expect(zeilen.join('\n')).not.toContain('aus dem Tresor')
      expect(zeilen.at(-2)).toBe(`Insgesamt in den Tresor ${formatCent(290000)}`)
      expect(zeilen.at(-1)).toBe(`Einkäufe: Warenwert ${formatCent(125000)}, bezahlt ${formatCent(127100)}`)
    })

    it('nennt einen Einkauf auch mit dem Warenwert 0 (nur Leergut zurück)', () => {
      const text = fuenf(
        { anzahl: 1, wareCent: 0, pfandCent: 0, leergutCent: 1500, bezahltCent: -1500, bezahltKasseCent: -1500, bezahltTresorCent: 0 },
        { wareneingaenge: [{ wareneingangId: 'w1', lieferantBezeichnung: 'A', lieferdatum: '2026-10-05', summeCent: 0, betraege: BETRAEGE }] },
      )
      expect(text.split('\n').at(-1)).toBe(`Einkäufe: Warenwert ${formatCent(0)}, bezahlt ${formatCent(-1500)}`)
    })

    it('setzt direkt unter die Tresorzeile den Hinweis, solange bei einem Teil „Bezahlt aus“ fehlt, wortgleich mit der Seite', () => {
      const teils = { anzahl: 3, ohneBezahltAus: 1, bezahltTresorCent: 1200 }
      const zeilen = fuenf(teils).split('\n')
      const i = zeilen.indexOf(`Für Einkäufe aus dem Tresor bezahlt: ${formatCent(1200)}`)
      expect(i).toBeGreaterThan(0)
      expect(zeilen[i + 1]).toBe(einkaufTresorLueckeSatz({ ...SUMMEN, ...teils }))
      expect(zeilen[i + 1]).toBe('Bei 1 Einkauf fehlt, woher das Geld kam.')
      expect(zeilen[i + 2]).toBe(`Einkäufe: Warenwert ${formatCent(125000)}, bezahlt ${formatCent(127100)}`)
      expect(fuenf({ anzahl: 5, ohneBezahltAus: 2 })).toContain('\nBei 2 Einkäufen fehlt, woher das Geld kam.\n')
    })

    it('setzt keinen Hinweis, wenn jeder Einkauf „Bezahlt aus“ trägt oder die Tresorzeile fehlt', () => {
      expect(fuenf()).not.toContain('woher das Geld kam')
      const ohneTresorzeile = fuenf({ bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 2 })
      expect(ohneTresorzeile).not.toContain('aus dem Tresor')
      expect(ohneTresorzeile).not.toContain('woher das Geld kam')
    })

    it('schreibt eine Fassung 5, in der eine Zeile keine Beträge trägt, Zeichen für Zeichen wie die alte Form', () => {
      // Die Summen allein zeigten Tresorzeile und Hinweis; die Weiche sagt nein.
      const [erste, zweite] = ZEILEN_V5
      const text = fuenf({ anzahl: 3, ohneBezahltAus: 1 }, { wareneingaenge: [erste!, { ...zweite!, betraege: null }] })
      expect(text).toBe(monatTeiltext(monat(bericht())))
      expect(text).not.toMatch(/aus dem Tresor|woher das Geld kam/)
    })

    it('schreibt ohne Einkauf weder Einkaufs- noch Tresorzeile und nie die alte Zeile', () => {
      // Die Liste traegt hier noch die beiden Einkaeufe des Beispiels. Sie zaehlt
      // ab Fassung 5 nicht: Massgeblich sind allein die Summen.
      const leer: Partial<Summen> = {
        anzahl: 0, wareCent: 0, pfandCent: 0, leergutCent: 0, bezahltCent: 0, bezahltKasseCent: 0, bezahltTresorCent: 0,
      }
      const zeilen = fuenf(leer).split('\n')
      expect(zeilen.at(-1)).toBe(`Insgesamt in den Tresor ${formatCent(290000)}`)
      expect(zeilen.join('\n')).not.toMatch(/Einkäufe|Einkauf/)
    })
  })

  it('schreibt „1 Abrechnung“ im Singular', () => {
    const b = bericht({ kassenabschluesse: bericht().kassenabschluesse.slice(0, 1) })
    expect(monatTeiltext(monat(b))).toContain('\n1 Abrechnung · Unterschied: Stimmt genau\n')
  })

  it('schreibt „Keine Abrechnung“ ohne Unterschied, auch bei alter Form ohne Liste', () => {
    expect(monatTeiltext(monat(bericht({ kassenabschluesse: [] }))).split('\n')[2]).toBe(
      'Keine Abrechnung',
    )
    const alt = bericht({
      kassenabschluesse: undefined as unknown as MonatsberichtDaten['kassenabschluesse'],
    })
    expect(monatTeiltext(monat(alt)).split('\n')[2]).toBe('Keine Abrechnung')
  })

  it('sagt direkt unter den Abrechnungen, wie viele Test oder Übung waren', () => {
    const [eine] = bericht().kassenabschluesse
    const b = bericht({
      schemaVersion: 3,
      kassenabschluesse: [
        { ...eine!, anlassArt: 'probelauf', anlassNotiz: null },
        { ...eine!, anlassArt: 'schulung', anlassNotiz: 'neue Aushilfe' },
        { ...eine!, anlassArt: 'betrieb', anlassNotiz: null },
      ],
    })
    expect(monatTeiltext(monat(b)).split('\n')[3]).toBe(
      '2 Abrechnungen waren Tests oder Übungen. Sie zählen in den Summen mit.',
    )
  })

  it('lässt den Satz weg, wenn kein Test und keine Übung dabei war', () => {
    expect(monatTeiltext(monat(bericht()))).not.toContain('Übung')
  })

  it('nennt bei verrechneten Unterschieden, wie viele Abende einen hatten', () => {
    const [eine] = bericht().kassenabschluesse
    const b = bericht({
      kassenabschluesse: [
        { ...eine!, differenzCent: -20 },
        { ...eine!, differenzCent: 20 },
        { ...eine!, differenzCent: 0 },
      ],
    })
    expect(monatTeiltext(monat(b)).split('\n')[2]).toBe(
      '3 Abrechnungen, davon 2 mit Unterschied · Unterschied zusammen: Stimmt genau',
    )
  })

  it('lässt „davon“ weg, wenn jeder Abend genau stimmt', () => {
    const b = bericht({ kassenabschluesse: bericht().kassenabschluesse.slice(0, 11) })
    expect(monatTeiltext(monat(b)).split('\n')[2]).toBe(
      '11 Abrechnungen · Unterschied zusammen: Stimmt genau',
    )
  })

  it('nennt keine Person', () => {
    const b = bericht({
      zwischenuebergaben: [
        {
          bargeldBewegungId: 'z1',
          uebergebenAm: '2026-10-10T10:00:00Z',
          gebuchtAm: '2026-10-10T10:00:00Z',
          betragCent: 5000,
          person: 'Anna Beispiel',
          kommentar: null,
          nachtraeglich: false,
        },
      ],
    })
    expect(monatTeiltext(monat(b))).not.toContain('Anna')
  })
})
