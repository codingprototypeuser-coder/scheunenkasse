import { describe, expect, it } from 'vitest'
import {
  gegenzeichnungCsv, monatsabschlussCsv, ranglisteCsv, umsatzJePreislisteCsv, verspaeteteBonsCsv,
  wochenAbendeCsv, wochenEinkaeufeCsv,
} from './csv'
import type { Wochenuebersicht, AuswertungArtikelGesamt, AuswertungArtikelZeile, Monatsabschluss, VerspaeteterBon } from './typen'

const BOM = '﻿'

/** Zeilen der Datei ohne BOM und ohne das abschliessende Zeilenende. */
function zeilen(csv: string): string[] {
  expect(csv.startsWith(BOM)).toBe(true)
  return csv.slice(1).split('\r\n').filter((z) => z !== '')
}

const PILS: AuswertungArtikelZeile = {
  artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
  preislisteId: 'p1', preislisteBezeichnung: 'Normale Preise', preislisteIstStandard: true,
  menge: 12, umsatzCent: 3600, rohertragCent: 1200, rohertragUnvollstaendig: false,
}

describe('umsatzJePreislisteCsv', () => {
  it('schreibt Kopf und eine Zeile je Artikel und Preisliste, Betraege als Dezimalzahl', () => {
    const z = zeilen(umsatzJePreislisteCsv([PILS]))
    expect(z[0]).toBe('Getränk;Größe;Preisliste;Menge (Stück);Umsatz;Verdienst (Verkauf minus Einkauf);Verdienst unvollständig')
    expect(z[1]).toBe('Pils;0,5 l;Normale Preise;12;36,00;12,00;nein')
  })

  it('laesst einen unbekannten Verdienst leer und kennzeichnet die Unvollstaendigkeit', () => {
    const z = zeilen(umsatzJePreislisteCsv([{ ...PILS, rohertragCent: null, rohertragUnvollstaendig: true }]))
    expect(z[1]).toBe('Pils;0,5 l;Normale Preise;12;36,00;;ja')
  })

  it('entschaerft einen Artikelnamen, der wie eine Formel beginnt', () => {
    const z = zeilen(umsatzJePreislisteCsv([{ ...PILS, artikelBezeichnung: '=1+1', artikelGroesse: null }]))
    expect(z[1]?.startsWith("'=1+1;;")).toBe(true)
  })
})

describe('ranglisteCsv', () => {
  it('schreibt die Rangliste ohne Preislistenspalte', () => {
    const gesamt: AuswertungArtikelGesamt = {
      artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l',
      menge: 12, umsatzCent: 3600, rohertragCent: -50, rohertragUnvollstaendig: false,
    }
    const z = zeilen(ranglisteCsv([gesamt]))
    expect(z[0]).toBe('Getränk;Größe;Menge (Stück);Umsatz;Verdienst (Verkauf minus Einkauf);Verdienst unvollständig')
    expect(z[1]).toBe('Pils;0,5 l;12;36,00;-0,50;nein')
  })
})

describe('gegenzeichnungCsv', () => {
  it('schreibt eine Zeile mit Anzahl, Gegengezeichnet und Anteil in Prozent (ganzzahlig)', () => {
    const z = zeilen(gegenzeichnungCsv({ anzahlGesamt: 3, anzahlGegengezeichnet: 2 }))
    expect(z[0]).toBe('Abrechnungen;Mit zweiter Person;Anteil in Prozent')
    expect(z[1]).toBe('3;2;67')
  })

  it('schreibt bei null Abschluessen 0 Prozent statt NaN', () => {
    expect(zeilen(gegenzeichnungCsv({ anzahlGesamt: 0, anzahlGegengezeichnet: 0 }))[1]).toBe('0;0;0')
  })
})

describe('verspaeteteBonsCsv', () => {
  it('schreibt Bonnummer, Person, Zeitpunkte, Verzug und das nachtraeglich-Merkmal', () => {
    const bon: VerspaeteterBon = {
      bonId: 'b1', nummer: 25, jahr: 2026, kassiertAm: '2026-09-05T18:00:00+02:00',
      empfangenAm: '2026-09-05T18:45:00+02:00', verzugMinuten: 45, nachtraeglich: true,
      nutzerId: 'n1', anzeigename: 'anna.tresen',
    }
    const z = zeilen(verspaeteteBonsCsv([bon]))
    expect(z[0]).toBe('Bon;Jahr;Person;Kassiert;Empfangen;Verzug in Minuten;Nachträglich')
    expect(z[1]).toBe('25;2026;anna.tresen;05.09.2026, 18:00;05.09.2026, 18:45;45;ja')
  })
})

describe('monatsabschlussCsv', () => {
  const OHNE_ANLASS = () => ''

  const abschluss: Monatsabschluss = {
    id: 'm1', monat: '2026-08', version: 2, nutzerId: 'n1', begruendung: 'Nachtrag', erstelltAm: '2026-09-01T08:00:00+02:00',
    berichtDaten: {
      schemaVersion: 1, monat: '2026-08', zeitraumVon: '2026-07-31T22:00:00+00:00', zeitraumBis: '2026-08-31T22:00:00+00:00',
      umsatzGesamtCent: 3600, rohertragGesamtCent: 1200, rohertragGesamtUnvollstaendig: true,
      umsatzArtikel: [PILS],
      ranglisteArtikel: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', artikelGroesse: '0,5 l', menge: 12,
                           umsatzCent: 3600, rohertragCent: 1200, rohertragUnvollstaendig: false }],
      wareneingaenge: [{ wareneingangId: 'w1', lieferantBezeichnung: 'Brauerei', lieferdatum: '2026-08-15', summeCent: 24000 }],
      kassenabschluesse: [{ kassenabschlussId: 'k1', zeitraumVon: '2026-08-15T16:00:00+00:00', zeitraumBis: '2026-08-15T22:00:00+00:00',
                            sollCent: 10000, istCent: 9950, differenzCent: -50, uebergabeCent: 7950,
                            korrigiert: true, gegengezeichnet: false, anlassArt: null, anlassNotiz: null }],
      uebergabeSummeCent: 7950,
      uebergabeAbschlussCent: 7950,
      uebergabeZwischenCent: 0,
      zwischenuebergaben: [],
      pauschaleSummeCent: null, pauschalen: [],
      bestandsveraenderung: [{ artikelId: 'a1', artikelBezeichnung: 'Pils', mengeVeraendert: -12 }],
      hinweise: ['Ein Wareneingang wurde in einem anderen Monat erfasst.'],
    },
  }

  it('schreibt alle Abschnitte in eine Tabelle mit sieben Spalten', () => {
    const z = zeilen(monatsabschlussCsv(abschluss, OHNE_ANLASS))
    expect(z[0]).toBe('Abschnitt;Bezeichnung;Zusatz;Menge;Betrag;Verdienst (Verkauf minus Einkauf);Merkmale')
    expect(z).toContain('Gesamt;Umsatz gesamt;;;36,00;12,00;Verdienst unvollständig')
    expect(z).toContain('Umsatz je Preisliste;Pils 0,5 l;Normale Preise;12;36,00;12,00;')
    expect(z).toContain('Rangliste je Getränk;Pils 0,5 l;;12;36,00;12,00;')
    expect(z).toContain('Einkäufe;Brauerei;15.08.2026;;240,00;;')
    expect(z).toContain('Abrechnungen;15.08.2026, 18:00 bis 16.08.2026, 00:00;Erwartet;;100,00;;korrigiert')
    expect(z).toContain('Abrechnungen;15.08.2026, 18:00 bis 16.08.2026, 00:00;In den Tresor;;79,50;;korrigiert')
    expect(z).toContain('Abrechnungen;15.08.2026, 18:00 bis 16.08.2026, 00:00;Gezählt;;99,50;;korrigiert')
    expect(z).toContain('Abrechnungen;15.08.2026, 18:00 bis 16.08.2026, 00:00;Unterschied;;-0,50;;korrigiert')
    expect(z).toContain('Gesamt;Insgesamt in den Tresor;;;79,50;;')
    expect(z).toContain('Bestandsveränderung;Pils;;-12;;;')
    expect(z).toContain('Hinweise;Ein Wareneingang wurde in einem anderen Monat erfasst.;;;;;')
  })

  it('zerlegt die Tresorübergaben in beide Teile — auch bei einem Bericht der Fassung 1', () => {
    // Fassung 1 kannte nur eine Summe. Sie steht seither auf dem
    // Abschlussanteil, weil sie zu ihrer Zeit restlos daraus bestand.
    const z = zeilen(monatsabschlussCsv(abschluss, OHNE_ANLASS))
    expect(z).toContain('Gesamt;Bei der Abrechnung in den Tresor;;;79,50;;')
    expect(z).toContain('Gesamt;Zwischendurch in den Tresor;;;0,00;;')
  })

  it('schreibt jede Zwischenübergabe als eigene Zeile, mit Marke und Bemerkung', () => {
    const mitUebergaben = {
      ...abschluss,
      berichtDaten: {
        ...abschluss.berichtDaten,
        schemaVersion: 2,
        uebergabeAbschlussCent: 7950,
        uebergabeZwischenCent: 30000,
        uebergabeSummeCent: 37950,
        zwischenuebergaben: [
          {
            bargeldBewegungId: 'g-1',
            uebergebenAm: '2026-08-15T21:00:00+02:00',
            gebuchtAm: '2026-08-15T21:05:00+02:00',
            betragCent: 30000,
            person: 'Anna',
            kommentar: 'Kassette war voll',
            nachtraeglich: true,
          },
        ],
      },
    }

    const z = zeilen(monatsabschlussCsv(mitUebergaben, OHNE_ANLASS))
    expect(z).toContain('Zwischendurch in den Tresor;15.08.2026, 21:00;Anna;;300,00;;nachgetragen, Kassette war voll')
    expect(z).toContain('Gesamt;Zwischendurch in den Tresor;;;300,00;;')
    expect(z).toContain('Gesamt;Insgesamt in den Tresor;;;379,50;;')
  })

  it('schreibt bei Fassung 4 jede Pauschale und ihre Summe vor den Tresor-Summen (Spez 3.52)', () => {
    const mitPauschalen: Monatsabschluss = {
      ...abschluss,
      berichtDaten: {
        ...abschluss.berichtDaten,
        schemaVersion: 4,
        pauschaleSummeCent: 12000,
        pauschalen: [
          {
            bargeldBewegungId: 'p-1', gebuchtAm: '2026-08-20T19:00:00+02:00', feierAm: '2026-12-06T17:00:00+00:00',
            betragCent: 7000, person: 'Anna', kommentar: 'Geburtstag Jana',
          },
          {
            bargeldBewegungId: 'p-2', gebuchtAm: '2026-08-22T10:00:00+02:00', feierAm: '2026-08-22T10:00:00+02:00',
            betragCent: 5000, person: 'Ben', kommentar: null,
          },
        ],
      },
    }

    const z = zeilen(monatsabschlussCsv(mitPauschalen, OHNE_ANLASS))
    expect(z).toContain('Pauschalen für Feiern;20.08.2026, 19:00;Anna;;70,00;;Feier am 06.12.2026, 18:00, Geburtstag Jana')
    expect(z).toContain('Pauschalen für Feiern;22.08.2026, 10:00;Ben;;50,00;;Feier am 22.08.2026, 10:00')
    const gesamt = z.indexOf('Gesamt;Pauschalen für Feiern;;;120,00;;')
    expect(gesamt).toBeGreaterThan(z.indexOf('Pauschalen für Feiern;22.08.2026, 10:00;Ben;;50,00;;Feier am 22.08.2026, 10:00'))
    expect(z[gesamt + 1]).toBe('Gesamt;Bei der Abrechnung in den Tresor;;;79,50;;')
  })

  it('schreibt bei Fassung 4 ohne Pauschale nur die Summe 0', () => {
    const leer: Monatsabschluss = {
      ...abschluss,
      berichtDaten: { ...abschluss.berichtDaten, schemaVersion: 4, pauschaleSummeCent: 0, pauschalen: [] },
    }
    const z = zeilen(monatsabschlussCsv(leer, OHNE_ANLASS))
    expect(z.filter((zeile) => zeile.includes('Pauschalen'))).toEqual(['Gesamt;Pauschalen für Feiern;;;0,00;;'])
  })

  it('kennt bei Fassung 3 keine Pauschalen', () => {
    const fassung3: Monatsabschluss = { ...abschluss, berichtDaten: { ...abschluss.berichtDaten, schemaVersion: 3 } }
    expect(monatsabschlussCsv(fassung3, OHNE_ANLASS)).not.toContain('Pauschale')
  })

  it('haelt jede Zeile auf der Spaltenzahl des Kopfes — csvErzeugen wirft sonst', () => {
    expect(() => monatsabschlussCsv(abschluss, OHNE_ANLASS)).not.toThrow()
  })

  it('stellt den Anlass vom Aufrufer vor die Merkmale und nennt Tests und Übungen unter Hinweise', () => {
    const k = abschluss.berichtDaten.kassenabschluesse[0]!
    const mitAnlass: Monatsabschluss = {
      ...abschluss,
      berichtDaten: {
        ...abschluss.berichtDaten,
        schemaVersion: 3,
        kassenabschluesse: [
          { ...k, anlassArt: 'probelauf', anlassNotiz: 'Kasse ausprobiert' },
          { ...k, kassenabschlussId: 'k2', korrigiert: false, anlassArt: 'betrieb', anlassNotiz: null },
        ],
      },
    }
    const anlassText = (z: { anlassArt: string | null; anlassNotiz: string | null }) =>
      z.anlassArt === 'probelauf' ? `Test: ${z.anlassNotiz}` : ''

    const z = zeilen(monatsabschlussCsv(mitAnlass, anlassText))
    expect(z).toContain(
      'Abrechnungen;15.08.2026, 18:00 bis 16.08.2026, 00:00;Erwartet;;100,00;;Test: Kasse ausprobiert, korrigiert',
    )
    // Der echte Abend bekommt kein Merkmal: die Zelle bleibt leer.
    expect(z.filter((zeile) => zeile.endsWith(';Erwartet;;100,00;;'))).toHaveLength(1)
    expect(z).toContain(
      'Hinweise;Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.;;;;;',
    )
  })
})

const WOCHE: Wochenuebersicht = {
  von: '2026-11-16', bis: '2026-11-22',
  abende: [
    {
      id: 'k1', abendtag: '2026-11-20', abgeschlossenAm: '2026-11-21T00:40:00+01:00',
      anlassArt: 'betrieb', anlassNotiz: null, gezaehltVon: 'Anna',
      sollCent: 5750, istCent: 5700, differenzCent: -50, uebergabeCent: 700, korrigiert: true,
    },
    {
      id: 'k2', abendtag: '2026-11-21', abgeschlossenAm: '2026-11-22T00:10:00+01:00',
      anlassArt: 'schulung', anlassNotiz: 'Neue Kasse', gezaehltVon: 'Ben',
      sollCent: 1000, istCent: 1000, differenzCent: 0, uebergabeCent: 0, korrigiert: false,
    },
  ],
  abendSummen: { anzahl: 2, sollCent: 6750, istCent: 6700, differenzCent: -50, uebergabeCent: 700 },
  geld: {
    einlageCent: 0, entnahmeCent: 0,
    jeZweck: { feier: 0, baumaterial: 0, einkauf: 0, sonstiges: 0 },
    ohneZweckCent: 0, trinkgeldCent: 0, zwischenuebergabeCent: 0, pauschaleCent: 0,
  },
  // Spez 3.79: ein Einkauf von vor 3.79, Pfand, Leergut und „Bezahlt aus“
  // nicht eingetragen; die Summen passen dazu.
  einkaeufe: [{
    id: 'w1', lieferdatum: '2026-11-18', lieferant: 'Getränke Meier', summeCent: 2000,
    pfandCent: null, pfandUnvollstaendig: true, leergutCent: null, bezahltCent: null, bezahltAus: null,
  }],
  einkaeufeSummeCent: 2000,
  einkaeufeSummen: {
    anzahl: 1, wareCent: 2000, pfandCent: null, pfandUnvollstaendig: 1, leergutCent: null, leergutFehlt: 1,
    bezahltCent: null, bezahltUnbekannt: 1, bezahltKasseCent: 0, bezahltTresorCent: 0, ohneBezahltAus: 1,
  },
  laufendOffen: false,
}

// Stellvertreter fuer den Text, den die Seite mitgibt.
const ANLASS = (a: { anlassArt: string; anlassNotiz: string | null }) => `${a.anlassArt}|${a.anlassNotiz ?? '-'}`

describe('wochenAbendeCsv', () => {
  it('schreibt Kopf und eine Zeile je Abend, Betraege als Dezimalzahl, ja/nein', () => {
    const z = zeilen(wochenAbendeCsv(WOCHE, ANLASS))
    expect(z[0]).toBe('Tag;Wofür?;Gezählt von;Erwartet;Gezählt;Unterschied;In den Tresor;Korrigiert')
    expect(z[1]).toBe('20.11.2026;betrieb|-;Anna;57,50;57,00;-0,50;7,00;ja')
    expect(z[2]).toBe('21.11.2026;schulung|Neue Kasse;Ben;10,00;10,00;0,00;0,00;nein')
    expect(z).toHaveLength(3)
  })

  it('schreibt ohne Abende nur die Kopfzeile', () => {
    expect(zeilen(wochenAbendeCsv({ ...WOCHE, abende: [] }, ANLASS))).toHaveLength(1)
  })
})

describe('wochenEinkaeufeCsv', () => {
  const KOPF = 'Einkaufstag;Geschäft;Warenwert;Pfand;Pfand unvollständig;Leergut;Bezahlt;Bezahlt aus'
  const EINKAUF = WOCHE.einkaeufe[0]!

  it('schreibt Einkaufstag, Geschäft, Warenwert, Pfand samt Kennzeichen, Leergut, Bezahlt und „Bezahlt aus“ (Spez 3.79)', () => {
    const z = zeilen(wochenEinkaeufeCsv({
      ...WOCHE,
      einkaeufe: [
        { ...EINKAUF, pfandCent: 360, pfandUnvollstaendig: false, leergutCent: 150, bezahltCent: 2210, bezahltAus: 'kasse' },
        {
          ...EINKAUF, id: 'w2', lieferdatum: '2026-11-19', lieferant: 'Brauerei Huber', summeCent: 500,
          pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 0, bezahltCent: 500, bezahltAus: 'tresor',
        },
      ],
    }))
    expect(z).toEqual([
      KOPF,
      '18.11.2026;Getränke Meier;20,00;3,60;nein;1,50;22,10;Kasse',
      // Eingetragenes „kein Pfand“ und „kein Leergut“ sind 0,00, nicht leer.
      '19.11.2026;Brauerei Huber;5,00;0,00;nein;0,00;5,00;Tresor',
    ])
  })

  it('laesst bei einem Einkauf von vor 3.79 Pfand, Leergut, Bezahlt und „Bezahlt aus“ leer und nennt das Pfand unvollständig', () => {
    const z = zeilen(wochenEinkaeufeCsv(WOCHE))
    expect(z[0]).toBe(KOPF)
    expect(z[1]).toBe('18.11.2026;Getränke Meier;20,00;;ja;;;')
  })

  it('schreibt ein unvollstaendiges Pfand als bekannte Teilsumme und kennzeichnet es wie den Verdienst', () => {
    const z = zeilen(wochenEinkaeufeCsv({
      ...WOCHE,
      einkaeufe: [{ ...EINKAUF, pfandCent: 360, pfandUnvollstaendig: true, leergutCent: 150, bezahltCent: null, bezahltAus: 'kasse' }],
    }))
    expect(z[1]).toBe('18.11.2026;Getränke Meier;20,00;3,60;ja;1,50;;Kasse')
  })

  it('schreibt ein negatives Bezahlt als Zahl, wenn mehr Leergut zurueckging', () => {
    const z = zeilen(wochenEinkaeufeCsv({
      ...WOCHE,
      einkaeufe: [{ ...EINKAUF, summeCent: 500, pfandCent: 0, pfandUnvollstaendig: false, leergutCent: 1500, bezahltCent: -1000, bezahltAus: 'tresor' }],
    }))
    expect(z[1]).toBe('18.11.2026;Getränke Meier;5,00;0,00;nein;15,00;-10,00;Tresor')
  })

  it('schreibt bei leerer Einkaufsliste nur die Kopfzeile', () => {
    expect(zeilen(wochenEinkaeufeCsv({ ...WOCHE, einkaeufe: [] }))).toEqual([KOPF])
  })
})
