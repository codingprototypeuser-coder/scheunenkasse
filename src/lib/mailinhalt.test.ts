import { describe, expect, it } from 'vitest'
import { BESTAETIGUNG_WARTET_SATZ } from './anlass.ts'
import { BARGELD_LEER, BARGELD_TITEL, PAUSCHALEN_TITEL, UEBERGABE_NEGATIV_SATZ } from './bargeldtext.ts'
import {
  APP_URL_FEHLT, DEV_NICHT_FREIGEGEBEN, FUSSZEILE_CODE, FUSSZEILE_HINWEIS, INHALT_UNLESBAR, MailinhaltFehler, POSTFACH_FEHLT, mailinhalt,
  versandfehlerSatz,
} from './mailinhalt.ts'
import type { AbgeholteMail, Blatt, Mailinhalt, Teil } from './mailinhalt.ts'
import {
  APP_URL, BERICHT_V1, BERICHT_V2, BERICHT_V4, DATEN_ABRECHNUNG, DATEN_MONAT, DATEN_MONAT_FASSUNGEN, DATEN_MONAT_NEU,
  DATEN_MONAT_V4, MAIL_ABRECHNUNG, MAIL_MONAT, MAIL_TEST, NAME_GELDEINTRAG, NAME_MIT_FREMDEN_ZEICHEN, NAME_MITGEZAEHLT,
  PAUSCHALE_KOMMENTAR,
  ANMELDENAME, ANMELDENAME_ADRESSE, CODE_MAILS, DATEN_ADRESSE_BESTAETIGEN, DATEN_PASSWORT_GEAENDERT, DATEN_RUECKSETZCODE,
  DATEN_STARTCODE, MAIL_ADRESSE_BESTAETIGEN, MAIL_ADRESSE_GEAENDERT, MAIL_PASSWORT_GEAENDERT, MAIL_RUECKSETZCODE,
  MAIL_STARTCODE, SCHLUESSEL,
  BERICHT_V5, BERICHT_V5_ABWEICHUNG, BERICHT_V5_OHNE_EINKAUF, DATEN_MONAT_V5, DATEN_MONAT_V5_ABWEICHUNG,
  DATEN_MONAT_V5_FAELLE, DATEN_MONAT_V5_OHNE_EINKAUF,
} from './mailinhalt.fixtures.ts'
import { formatCent } from './money.ts'
import {
  EINKAUF_BEZAHLT_ERKLAERUNG, EINKAUF_NICHT_EINGETRAGEN, EINKAUF_TRESOR_TITEL, EINKAUF_UNBEKANNT, EINKAUF_UNVOLLSTAENDIG,
  MONAT_KOPF_ABRECHNUNGEN, MONAT_KOPF_EINKAEUFE_V5, MONAT_KOPF_LIEFERUNGEN, MONAT_KOPF_PAUSCHALEN, MONAT_LEER_LIEFERUNGEN,
  MONAT_LEER_PAUSCHALEN, MONAT_SUMMEN_EINKAEUFE_V5, berichtDatenAusRoh, einkaufTresorLueckeSatz,
} from './monatsbericht.ts'
import type { BerichtDatenRoh, MonatsberichtEinkaufSummenRoh, MonatsberichtWareneingangRoh } from './monatsbericht.ts'

// Das geschuetzte Leerzeichen vor dem Euro (Intl, siehe money.ts), hier ohne
// Escape geschrieben, damit kein Werkzeug es unterwegs ersetzt.
const NBSP = String.fromCharCode(0xa0)
const GEDANKENSTRICHE = new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`)

const FUSSZEILE = 'Diese Mail kommt von der Scheunenkasse. „E-Mails empfangen“ schaltet ein Admin unter „Nutzer“ ab.'

function absaetze(inhalt: Mailinhalt): string[] {
  return inhalt.text.split('\n\n')
}

function blattVon(inhalt: Mailinhalt): Blatt {
  if (inhalt.anhang === null) throw new Error('Kein Anhang')
  return inhalt.anhang.blatt
}

function abschnitt(blatt: Blatt, ueberschrift: string): Teil[] {
  const treffer = blatt.abschnitte.find((a) => a.ueberschrift === ueberschrift)
  if (treffer === undefined) throw new Error(`Kein Abschnitt ${ueberschrift}`)
  return treffer.teile
}

function paare(teile: Teil[]): [string, string][] {
  return teile.flatMap((t) => (t.art === 'paar' ? [[t.name, t.wert] as [string, string]] : []))
}

/** Alles, was jemand liest: Betreff, Text, Dateiname und Blatt (ohne das null eines fehlenden Anhangs). */
function gelesen(inhalt: Mailinhalt): string {
  return [inhalt.betreff, inhalt.text, ...(inhalt.anhang === null ? [] : [inhalt.anhang.dateiname, JSON.stringify(inhalt.anhang.blatt)])].join('\n')
}

function mitDaten(mail: AbgeholteMail, daten: unknown): AbgeholteMail {
  return { ...mail, daten }
}

function abrechnungMit(teil: Record<string, unknown>, geldeintraege: unknown = DATEN_ABRECHNUNG.geldeintraege): AbgeholteMail {
  return mitDaten(MAIL_ABRECHNUNG, { abrechnung: { ...DATEN_ABRECHNUNG.abrechnung, ...teil }, geldeintraege })
}

describe('Betreff', () => {
  it('nennt Datum und Uhrzeit der Abrechnung in Berlin', () => {
    expect(mailinhalt(MAIL_ABRECHNUNG, APP_URL).betreff).toBe('Abrechnung vom 27.11.2026, 23:10 wartet auf Bestätigung')
  })

  it('unterscheidet die erste von einer neuen Erzeugung der Monatsabrechnung', () => {
    expect(mailinhalt(MAIL_MONAT, APP_URL).betreff).toBe('Monatsabrechnung November 2026 liegt vor')
    expect(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_NEU), APP_URL).betreff)
      .toBe('Monatsabrechnung November 2026 wurde neu erzeugt')
  })

  it('nennt die Testmail', () => {
    expect(mailinhalt(MAIL_TEST, APP_URL).betreff).toBe('Testmail der Scheunenkasse')
  })
})

describe('Mailtext der Abrechnung', () => {
  it('steht in der festgelegten Reihenfolge', () => {
    expect(absaetze(mailinhalt(MAIL_ABRECHNUNG, APP_URL))).toEqual([
      'Eine Abrechnung wartet auf Bestätigung.',
      `Abgerechnet am 27.11.2026 um 23:10. Es fehlen 1,50${NBSP}€.`,
      'Bestätigt wird in der App unter „Abrechnung“, Abschnitt „Wartet auf Bestätigung“.',
      'Die Abrechnung hängt als PDF an.',
      `Zur App: ${APP_URL}`,
      FUSSZEILE,
    ])
  })

  it('nennt einen Test nach der zweiten Zeile, mit Notiz', () => {
    const text = absaetze(mailinhalt(abrechnungMit({ anlass_art: 'probelauf' }), APP_URL))
    expect(text[2]).toBe('Wofür: Test')
    expect(absaetze(mailinhalt(abrechnungMit({ anlass_art: 'schulung', anlass_notiz: ' Neue Leute ' }), APP_URL))[2])
      .toBe('Wofür: Übung: Neue Leute')
  })

  it('laesst die Zeile bei echtem Abend, fehlendem oder unbekanntem Anlass weg', () => {
    for (const art of ['betrieb', undefined, null, 'neu']) {
      const text = absaetze(mailinhalt(abrechnungMit({ anlass_art: art }), APP_URL))
      expect(text).toHaveLength(6)
      expect(text.join('\n')).not.toContain('Wofür')
    }
  })

  it('laesst die Linkzeile ohne Adresse der App weg', () => {
    for (const url of [null, '', '  ']) {
      const text = absaetze(mailinhalt(MAIL_ABRECHNUNG, url))
      expect(text).toHaveLength(5)
      expect(text.join('\n')).not.toContain('Zur App')
      expect(text.at(-1)).toBe(FUSSZEILE)
    }
  })

  it('sagt einen Ueberschuss und einen glatten Abend als Satz', () => {
    expect(absaetze(mailinhalt(abrechnungMit({ differenz_cent: 200 }), APP_URL))[1])
      .toBe(`Abgerechnet am 27.11.2026 um 23:10. Es sind 2,00${NBSP}€ zu viel.`)
    expect(absaetze(mailinhalt(abrechnungMit({ differenz_cent: 0 }), APP_URL))[1])
      .toBe('Abgerechnet am 27.11.2026 um 23:10. Stimmt genau.')
  })

  it('nennt keinen Namen aus den Daten (F-73)', () => {
    const text = mailinhalt(abrechnungMit({ anlass_art: 'probelauf' }), APP_URL).text
    const namen = [
      DATEN_ABRECHNUNG.abrechnung.abgerechnet_von,
      DATEN_ABRECHNUNG.abrechnung.mitgezaehlt_von,
      ...DATEN_ABRECHNUNG.geldeintraege.map((g) => g.person),
    ]
    expect(new Set(namen)).toEqual(new Set([NAME_MIT_FREMDEN_ZEICHEN, NAME_MITGEZAEHLT, NAME_GELDEINTRAG]))
    for (const name of namen) expect(text).not.toContain(name)
    expect(text).not.toContain('Łukasz')
  })
})

describe('Mailtext der Monatsabrechnung', () => {
  it('nennt Monat und Stand, ohne Hinweis auf eine Neuerzeugung bei der ersten', () => {
    expect(absaetze(mailinhalt(MAIL_MONAT, APP_URL))).toEqual([
      'Die Monatsabrechnung November 2026 liegt vor, Stand vom 01.12.2026, 10:00.',
      'Die Monatsabrechnung hängt als PDF an.',
      `Zur App: ${APP_URL}`,
      FUSSZEILE,
    ])
  })

  it('sagt bei einer neuen Erzeugung nur, dass es eine ist', () => {
    const text = mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_NEU), APP_URL).text
    expect(text.split('\n\n')).toEqual([
      'Die Monatsabrechnung November 2026 liegt vor, Stand vom 01.12.2026, 10:00.',
      'Sie wurde neu erzeugt.',
      'Die Monatsabrechnung hängt als PDF an.',
      `Zur App: ${APP_URL}`,
      FUSSZEILE,
    ])
    // Die Begruendung steht im PDF, nicht in der Mail.
    expect(text).not.toContain('nachträglich')
  })
})

describe('Testmail', () => {
  it('nennt den Zeitpunkt der Anforderung und hat keinen Anhang', () => {
    const inhalt = mailinhalt(MAIL_TEST, APP_URL)
    expect(absaetze(inhalt)).toEqual([
      'Die Einrichtung der Mails funktioniert. Diese Testmail wurde am 27.11.2026 um 23:10 angefordert.',
      `Zur App: ${APP_URL}`,
      FUSSZEILE,
    ])
    expect(inhalt.anhang).toBeNull()
  })
})

describe('Blatt der Abrechnung', () => {
  const inhalt = mailinhalt(MAIL_ABRECHNUNG, APP_URL)
  const blatt = blattVon(inhalt)

  it('hat Titel, Zeitraum und die Marke der wartenden Bestaetigung', () => {
    expect(blatt.titel).toBe('Abrechnung vom 27.11.2026, 23:10')
    expect(blatt.unterzeilen).toEqual([
      'Zeitraum: 27.11.2026, 17:00 bis 27.11.2026, 23:05',
      BESTAETIGUNG_WARTET_SATZ,
    ])
    expect(BESTAETIGUNG_WARTET_SATZ).toBe('Wartet auf Bestätigung durch einen anderen Verwalter oder Admin.')
  })

  it('zeigt die Zahlen wie die Detailansicht', () => {
    expect(abschnitt(blatt, 'Zahlen')).toEqual([
      { art: 'paar', name: 'Erwartet', wert: `120,00${NBSP}€` },
      { art: 'paar', name: 'Gezählt', wert: `118,50${NBSP}€` },
      { art: 'paar', name: 'Unterschied', wert: `Es fehlen 1,50${NBSP}€` },
      { art: 'paar', name: 'Bleibt als Wechselgeld in der Kasse', wert: `50,00${NBSP}€` },
      { art: 'paar', name: 'In den Tresor', wert: `68,50${NBSP}€` },
    ])
  })

  it('erklaert einen negativen Betrag fuer den Tresor mit dem Satz der Abrechnungsseite', () => {
    const teile = abschnitt(blattVon(mailinhalt(abrechnungMit({ uebergabe_cent: -300 }), APP_URL)), 'Zahlen')
    expect(teile.at(-2)).toEqual({ art: 'paar', name: 'In den Tresor', wert: `-3,00${NBSP}€` })
    expect(teile.at(-1)).toEqual({ art: 'satz', text: UEBERGABE_NEGATIV_SATZ })
  })

  it('nennt Anlass und Personen unter Angaben', () => {
    expect(abschnitt(blatt, 'Angaben')).toEqual([
      { art: 'paar', name: 'Wofür', wert: 'Echter Abend' },
      { art: 'paar', name: 'Abgerechnet von', wert: NAME_MIT_FREMDEN_ZEICHEN },
      { art: 'paar', name: 'Mitgezählt von', wert: NAME_MITGEZAEHLT },
    ])
  })

  it('laesst fehlende Zusatzangaben weg und nennt eine Korrektur', () => {
    const teile = abschnitt(
      blattVon(mailinhalt(abrechnungMit({ anlass_art: undefined, mitgezaehlt_von: undefined, korrigiert: true }), APP_URL)),
      'Angaben',
    )
    expect(teile).toEqual([
      { art: 'paar', name: 'Abgerechnet von', wert: NAME_MIT_FREMDEN_ZEICHEN },
      { art: 'satz', text: 'Die Abrechnung wurde korrigiert. Die Zahlen oben zeigen den korrigierten Stand.' },
    ])
    expect(paare(abschnitt(blattVon(mailinhalt(abrechnungMit({ mitgezaehlt_von: null }), APP_URL)), 'Angaben')).map(([n]) => n))
      .toEqual(['Wofür', 'Abgerechnet von'])
  })

  it('setzt die Notiz hinter den Anlass', () => {
    const teile = abschnitt(blattVon(mailinhalt(abrechnungMit({ anlass_art: 'probelauf', anlass_notiz: 'Kasse geprobt' }), APP_URL)), 'Angaben')
    expect(teile[0]).toEqual({ art: 'paar', name: 'Wofür', wert: 'Test: Kasse geprobt' })
  })

  it('listet das Bargeld des Zeitraums als Tabelle, Namen unveraendert', () => {
    expect(abschnitt(blatt, BARGELD_TITEL)).toEqual([{
      art: 'tabelle',
      kopf: ['Zeit', 'Was', 'Betrag', 'Wer', 'Kommentar'],
      zeilen: [
        ['27.11.2026, 22:00', 'Geld entnommen · Einkauf', `20,00${NBSP}€`, NAME_GELDEINTRAG, 'Eis für die Kühltruhe'],
        ['27.11.2026, 20:30 · übergeben am 27.11.2026, 20:00 · nachgetragen', 'An den Tresor', `50,00${NBSP}€`, NAME_MIT_FREMDEN_ZEICHEN, ''],
        ['27.11.2026, 19:00 · Feier am 06.12.2026, 18:00', 'Pauschale für eine Feier', `70,00${NBSP}€`, NAME_GELDEINTRAG, PAUSCHALE_KOMMENTAR],
        ['27.11.2026, 17:30', 'Geld eingelegt', `10,00${NBSP}€`, NAME_GELDEINTRAG, ''],
      ],
    }])
  })

  it('reicht einen unbekannten Entnahmezweck durch, wie die App ihn zeigt (FR-I1)', () => {
    // Ein Enum-Wert, den dieser Stand noch nicht kennt: Die Mail bleibt
    // lesbar, statt an einer zweiten Liste neben ENTNAHMEZWECKE zu scheitern.
    const eintrag = { ...DATEN_ABRECHNUNG.geldeintraege[0], zweck: 'getraenke' }
    const [tabelle] = abschnitt(blattVon(mailinhalt(abrechnungMit({}, [eintrag]), APP_URL)), BARGELD_TITEL)
    if (tabelle?.art !== 'tabelle') throw new Error('Keine Tabelle')
    expect(tabelle.zeilen[0]?.[1]).toBe('Geld entnommen · getraenke')
  })

  it('liest einen Geldeintrag ohne Schlüssel feier_am, den alten Datenstand (Review Focus 4)', () => {
    // Woertlich gebaut, damit wirklich kein Schluessel feier_am dabeisteht.
    const alt = {
      id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0199',
      typ: 'einlage',
      betrag_cent: 1000,
      gebucht_am: '2026-11-27T16:30:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: NAME_GELDEINTRAG,
      kommentar: 'Wechselgeld',
      zweck: null,
    }
    expect('feier_am' in alt).toBe(false)
    const [tabelle] = abschnitt(blattVon(mailinhalt(abrechnungMit({}, [alt]), APP_URL)), BARGELD_TITEL)
    if (tabelle?.art !== 'tabelle') throw new Error('Keine Tabelle')
    expect(tabelle.zeilen).toEqual([['27.11.2026, 17:30', 'Geld eingelegt', `10,00${NBSP}€`, NAME_GELDEINTRAG, 'Wechselgeld']])
  })

  it('sagt den Leersatz der Abrechnungsseite, wenn kein Bargeld bewegt wurde', () => {
    expect(abschnitt(blattVon(mailinhalt(abrechnungMit({}, []), APP_URL)), BARGELD_TITEL))
      .toEqual([{ art: 'satz', text: BARGELD_LEER }])
  })

  it('haelt die Abschnitte in der Reihenfolge Zahlen, Angaben, Bargeld', () => {
    expect(blatt.abschnitte.map((a) => a.ueberschrift)).toEqual(['Zahlen', 'Angaben', BARGELD_TITEL])
  })

  it('benennt die Datei nach dem Tag in Berlin', () => {
    expect(inhalt.anhang?.dateiname).toBe('Abrechnung-2026-11-27.pdf')
    // 23:30 UTC ist in Berlin schon der naechste Tag.
    const spaet = mailinhalt(abrechnungMit({ abgeschlossen_am: '2026-11-27T23:30:00Z' }), APP_URL)
    expect(spaet.anhang?.dateiname).toBe('Abrechnung-2026-11-28.pdf')
    expect(spaet.betreff).toBe('Abrechnung vom 28.11.2026, 00:30 wartet auf Bestätigung')
  })
})

describe('Blatt der Monatsabrechnung', () => {
  const blatt = blattVon(mailinhalt(MAIL_MONAT, APP_URL))

  it('hat den Kopf der Druckseite', () => {
    expect(blatt.titel).toBe('Monatsabrechnung November 2026, Stand vom 01.12.2026, 10:00')
    expect(blatt.unterzeilen).toEqual(['Zeitraum: 01.11.2026, 00:00 bis 01.12.2026, 00:00'])
  })

  it('nennt die Begruendung einer Neuerzeugung', () => {
    expect(blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_NEU), APP_URL)).unterzeilen).toEqual([
      'Zeitraum: 01.11.2026, 00:00 bis 01.12.2026, 00:00',
      'Begründung der Neuerzeugung: Eine Lieferung kam nachträglich dazu.',
    ])
  })

  it('zeigt Hinweise, Summen, Abrechnungen und Einkäufe in dieser Reihenfolge', () => {
    expect(blatt.abschnitte.map((a) => a.ueberschrift)).toEqual(['Hinweise', 'Summen', 'Abrechnungen', 'Einkäufe'])
    expect(abschnitt(blatt, 'Hinweise')).toEqual([
      { art: 'satz', text: 'Für 2 Getränke fehlt der Einkaufspreis.' },
      { art: 'satz', text: 'Eine Abrechnung war ein Test oder eine Übung. Sie zählt in den Summen mit.' },
    ])
  })

  it('zeigt die Summen', () => {
    expect(abschnitt(blatt, 'Summen')).toEqual([
      { art: 'paar', name: 'Umsatz gesamt', wert: `456,00${NBSP}€` },
      { art: 'paar', name: 'Verdienst gesamt', wert: `210,00${NBSP}€` },
      { art: 'paar', name: 'Bei der Abrechnung in den Tresor', wert: `68,50${NBSP}€` },
      { art: 'paar', name: 'Zwischendurch in den Tresor', wert: `50,00${NBSP}€` },
      { art: 'paar', name: 'Insgesamt in den Tresor', wert: `118,50${NBSP}€` },
    ])
  })

  it('zeigt die Abrechnungen wie die Druckseite, mit Merkmalen', () => {
    expect(abschnitt(blatt, 'Abrechnungen')).toEqual([{
      art: 'tabelle',
      kopf: [...MONAT_KOPF_ABRECHNUNGEN],
      zeilen: [
        ['27.11.2026, 17:00 bis 27.11.2026, 23:05', `120,00${NBSP}€`, `118,50${NBSP}€`, `-1,50${NBSP}€`, `68,50${NBSP}€`, 'mit zweiter Person'],
        ['27.11.2026, 17:00 bis 27.11.2026, 23:05', `120,00${NBSP}€`, `118,50${NBSP}€`, `-1,50${NBSP}€`, `68,50${NBSP}€`, 'Test: Kasse geprobt'],
      ],
    }])
  })

  it('sagt den Leersatz der Druckseite ohne Einkauf', () => {
    expect(abschnitt(blatt, 'Einkäufe')).toEqual([{ art: 'satz', text: MONAT_LEER_LIEFERUNGEN }])
    expect(MONAT_LEER_LIEFERUNGEN).toBe('Keine Einkäufe in diesem Monat')
  })

  it('liest Fassung 1: Einkauf, Verdienst unbekannt, ohne Hinweise und ohne Anlass', () => {
    const alt = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_FASSUNGEN[0]), APP_URL))
    expect(alt.abschnitte.map((a) => a.ueberschrift)).toEqual(['Summen', 'Abrechnungen', 'Einkäufe'])
    expect(paare(abschnitt(alt, 'Summen'))).toEqual([
      ['Umsatz gesamt', `456,00${NBSP}€`],
      ['Verdienst gesamt', 'unbekannt (unvollständig)'],
      ['Bei der Abrechnung in den Tresor', `68,50${NBSP}€`],
      ['Zwischendurch in den Tresor', `0,00${NBSP}€`],
      ['Insgesamt in den Tresor', `68,50${NBSP}€`],
    ])
    expect(abschnitt(alt, 'Abrechnungen')).toEqual([{
      art: 'tabelle',
      kopf: [...MONAT_KOPF_ABRECHNUNGEN],
      zeilen: [['27.11.2026, 17:00 bis 27.11.2026, 23:05', `120,00${NBSP}€`, `118,50${NBSP}€`, `-1,50${NBSP}€`, `68,50${NBSP}€`, 'korrigiert, mit zweiter Person']],
    }])
    expect(abschnitt(alt, 'Einkäufe')).toEqual([{
      art: 'tabelle',
      kopf: [...MONAT_KOPF_LIEFERUNGEN],
      zeilen: [['Getränke Hoffmann', '03.11.2026', `189,90${NBSP}€`]],
    }])
  })

  it('sagt den Leersatz der Druckseite ohne Abrechnung', () => {
    const leer = mitDaten(MAIL_MONAT, {
      monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, bericht_daten: { ...BERICHT_V1, kassenabschluesse: [] } },
    })
    expect(abschnitt(blattVon(mailinhalt(leer, APP_URL)), 'Abrechnungen'))
      .toEqual([{ art: 'satz', text: 'Keine Abrechnungen in diesem Monat' }])
  })

  it('nennt in Fassung 3 weder Summenzeile noch Abschnitt der Pauschalen', () => {
    expect(blatt.abschnitte.map((a) => a.ueberschrift)).not.toContain(PAUSCHALEN_TITEL)
    expect(paare(abschnitt(blatt, 'Summen')).map(([n]) => n)).not.toContain(PAUSCHALEN_TITEL)
    expect(JSON.stringify(blatt)).not.toContain('Pauschale')
  })

  it('benennt die Datei nach Monat und ab der zweiten Erzeugung nach Nummer', () => {
    expect(mailinhalt(MAIL_MONAT, APP_URL).anhang?.dateiname).toBe('Monatsabrechnung-2026-11.pdf')
    expect(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_NEU), APP_URL).anhang?.dateiname).toBe('Monatsabrechnung-2026-11-2.pdf')
  })
})

describe('Blatt der Monatsabrechnung in Fassung 4 (Spez 3.52)', () => {
  const blatt = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_V4), APP_URL))

  it('nennt die Pauschalen in den Summen nach dem Verdienst', () => {
    expect(paare(abschnitt(blatt, 'Summen'))).toEqual([
      ['Umsatz gesamt', `456,00${NBSP}€`],
      ['Verdienst gesamt', `210,00${NBSP}€`],
      [PAUSCHALEN_TITEL, `70,00${NBSP}€`],
      ['Bei der Abrechnung in den Tresor', `68,50${NBSP}€`],
      ['Zwischendurch in den Tresor', `50,00${NBSP}€`],
      ['Insgesamt in den Tresor', `118,50${NBSP}€`],
    ])
    expect(PAUSCHALEN_TITEL).toBe('Pauschalen für Feiern')
  })

  it('setzt den Abschnitt der Pauschalen zwischen Abrechnungen und Einkäufe', () => {
    expect(blatt.abschnitte.map((a) => a.ueberschrift))
      .toEqual(['Hinweise', 'Summen', 'Abrechnungen', PAUSCHALEN_TITEL, 'Einkäufe'])
  })

  it('listet jede Pauschale mit Buchungszeit, Feier, Betrag, Person und Kommentar', () => {
    expect(abschnitt(blatt, PAUSCHALEN_TITEL)).toEqual([{
      art: 'tabelle',
      kopf: [...MONAT_KOPF_PAUSCHALEN],
      zeilen: [['27.11.2026, 19:00', '06.12.2026, 18:00', `70,00${NBSP}€`, NAME_GELDEINTRAG, PAUSCHALE_KOMMENTAR]],
    }])
  })

  it('setzt einen fehlenden Kommentar als leere Zelle', () => {
    const ohne = mitDaten(MAIL_MONAT, {
      monatsabrechnung: {
        ...DATEN_MONAT_V4.monatsabrechnung,
        bericht_daten: { ...BERICHT_V4, pauschalen: [{ ...BERICHT_V4.pauschalen[0], kommentar: null }] },
      },
    })
    const [tabelle] = abschnitt(blattVon(mailinhalt(ohne, APP_URL)), PAUSCHALEN_TITEL)
    if (tabelle?.art !== 'tabelle') throw new Error('Keine Tabelle')
    expect(tabelle.zeilen[0]?.[4]).toBe('')
  })

  it('sagt den Leersatz, wenn im Monat keine Pauschale gebucht wurde', () => {
    const leer = mitDaten(MAIL_MONAT, {
      monatsabrechnung: {
        ...DATEN_MONAT_V4.monatsabrechnung,
        bericht_daten: { ...BERICHT_V4, pauschale_summe_cent: 0, pauschalen: [] },
      },
    })
    const leerBlatt = blattVon(mailinhalt(leer, APP_URL))
    expect(abschnitt(leerBlatt, PAUSCHALEN_TITEL)).toEqual([{ art: 'satz', text: MONAT_LEER_PAUSCHALEN }])
    expect(paare(abschnitt(leerBlatt, 'Summen'))).toContainEqual([PAUSCHALEN_TITEL, `0,00${NBSP}€`])
  })
})

/** Ein Monatsbericht als Mail, in der ersten Erzeugung. */
function monatMit(bericht: unknown): AbgeholteMail {
  return mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT_V5.monatsabrechnung, bericht_daten: bericht } })
}

/** Eine Kopie ohne den Schluessel: so, als haette die Datenbank ihn nicht geschrieben. */
function ohneSchluessel(o: object | undefined, schluessel: string): Record<string, unknown> {
  const kopie: Record<string, unknown> = { ...o }
  delete kopie[schluessel]
  return kopie
}

/** BERICHT_V5, eine Einkaufszeile geaendert. */
function v5MitZeile(i: number, zeile: Record<string, unknown>): AbgeholteMail {
  return monatMit({ ...BERICHT_V5, wareneingaenge: BERICHT_V5.wareneingaenge.map((w, j) => (j === i ? zeile : w)) })
}

function tabelleIn(teile: Teil[]): { kopf: string[]; zeilen: string[][] } {
  const tabelle = teile.find((t) => t.art === 'tabelle')
  if (tabelle?.art !== 'tabelle') throw new Error('Keine Tabelle')
  return tabelle
}

/** Der Satz zum Herausgegebenen fuer den Einkauf vom 26.11. aus BERICHT_V5 (Spez 3.81). */
const HERAUS_2100 =
  `Bei 1 Einkauf aus der Kasse hat das Geschäft ${formatCent(2100)} herausgegeben. ` +
  'Das Geld bitte unter „Geld ein- oder austragen“ als „Geld eingelegt“ eintragen; der Abgleich prüft das nicht.'

function saetze(teile: Teil[]): string[] {
  return teile.flatMap((t) => (t.art === 'satz' ? [t.text] : []))
}

describe('Blatt der Monatsabrechnung in Fassung 5 (Spez 3.80)', () => {
  const blatt = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_V5), APP_URL))
  const abweichung = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_V5_ABWEICHUNG), APP_URL))
  const ohneEinkauf = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_V5_OHNE_EINKAUF), APP_URL))

  it('behaelt die Abschnitte und den Mailtext ohne Zahl und ohne Namen', () => {
    expect(blatt.abschnitte.map((a) => a.ueberschrift))
      .toEqual(['Hinweise', 'Summen', 'Abrechnungen', PAUSCHALEN_TITEL, 'Einkäufe'])
    const inhalt = mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_V5), APP_URL)
    expect(absaetze(inhalt)).toEqual([
      'Die Monatsabrechnung November 2026 liegt vor, Stand vom 01.12.2026, 10:00.',
      'Die Monatsabrechnung hängt als PDF an.',
      `Zur App: ${APP_URL}`,
      FUSSZEILE,
    ])
    for (const w of BERICHT_V5.wareneingaenge) expect(inhalt.text).not.toContain(w.lieferant_bezeichnung)
  })

  it('setzt die Tresorzeile als eigenen Satz direkt unter „Insgesamt in den Tresor“', () => {
    expect(abschnitt(blatt, 'Summen')).toEqual([
      { art: 'paar', name: 'Umsatz gesamt', wert: formatCent(45600) },
      { art: 'paar', name: 'Verdienst gesamt', wert: formatCent(21000) },
      { art: 'paar', name: PAUSCHALEN_TITEL, wert: formatCent(7000) },
      { art: 'paar', name: 'Bei der Abrechnung in den Tresor', wert: formatCent(6850) },
      { art: 'paar', name: 'Zwischendurch in den Tresor', wert: formatCent(5000) },
      { art: 'paar', name: 'Insgesamt in den Tresor', wert: formatCent(11850) },
      { art: 'satz', text: `${EINKAUF_TRESOR_TITEL}: ${EINKAUF_UNBEKANNT}` },
      { art: 'satz', text: 'Bei 1 Einkauf fehlt, woher das Geld kam.' },
    ])
    expect(EINKAUF_TRESOR_TITEL).toBe('Für Einkäufe aus dem Tresor bezahlt')
    // Kein „davon“ und nicht die Wendung der Zeile darueber: Es ist Geld, das
    // aus dem Tresor heraus ging.
    expect(EINKAUF_TRESOR_TITEL).not.toContain('Insgesamt in den Tresor')
    expect(EINKAUF_TRESOR_TITEL.toLowerCase()).not.toContain('davon')
  })

  it('zeigt einen negativen Tresoranteil als negativen Betrag', () => {
    expect(abschnitt(abweichung, 'Summen').at(-1)).toEqual({ art: 'satz', text: `${EINKAUF_TRESOR_TITEL}: ${formatCent(-2100)}` })
    expect(formatCent(-2100)).toMatch(/^-21,00/)
  })

  it('setzt direkt unter die Tresorzeile den Hinweis, solange bei einem Teil „Bezahlt aus“ fehlt, wortgleich mit der Seite', () => {
    const teile = abschnitt(blatt, 'Summen')
    const tresor = teile.findIndex((t) => t.art === 'satz' && t.text.startsWith(EINKAUF_TRESOR_TITEL))
    const satz = einkaufTresorLueckeSatz(berichtDatenAusRoh(BERICHT_V5).einkaeufeSummen)
    expect(satz).toBe('Bei 1 Einkauf fehlt, woher das Geld kam.')
    expect(tresor).toBeGreaterThan(0)
    expect(teile.slice(tresor + 1)).toEqual([{ art: 'satz', text: satz }])
    // Unter der Einkaufstabelle bleibt derselbe Satz stehen.
    expect(saetze(abschnitt(blatt, 'Einkäufe'))).toContain(satz)
    // Sagt jeder Einkauf, woher das Geld kam, steht nichts unter der Tresorzeile.
    expect(saetze(abschnitt(abweichung, 'Summen'))).toEqual([`${EINKAUF_TRESOR_TITEL}: ${formatCent(-2100)}`])
  })

  it('nennt das Herausgegebene statt einer Abweichung, wenn das Geschäft bei einem Einkauf aus der Kasse Geld herausgibt (Spez 3.81)', () => {
    // Kasse: 209,10 und -21,00, Saldo 188,10; gebucht 209,10, die Entnahme fuer den ersten Einkauf.
    const heraus = blattVon(mailinhalt(monatMit({
      ...BERICHT_V5,
      wareneingaenge: [BERICHT_V5.wareneingaenge[0], BERICHT_V5.wareneingaenge[3]],
      einkaeufe_summen: {
        anzahl: 2, ware_cent: 20190, pfand_cent: 3420, pfand_unvollstaendig: 0, leergut_cent: 4800, leergut_fehlt: 0,
        bezahlt_cent: 18810, bezahlt_unbekannt: 0, bezahlt_kasse_cent: 18810, bezahlt_tresor_cent: 0, ohne_bezahlt_aus: 0,
      },
      entnahmen_einkauf_cent: 20910,
    }), APP_URL))
    expect(saetze(abschnitt(heraus, 'Einkäufe'))).toEqual([
      '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.',
      `Davon aus der Kasse ${formatCent(18810)}, aus dem Tresor ${formatCent(0)}.`,
      `Als „Entnommen · Einkauf“ gebucht: ${formatCent(20910)}.`,
      HERAUS_2100,
    ])
  })

  it('laesst die Tresorzeile ohne Einkauf weg und wenn kein Einkauf „Bezahlt aus“ traegt', () => {
    expect(paare(abschnitt(ohneEinkauf, 'Summen')).at(-1)?.[0]).toBe('Insgesamt in den Tresor')
    expect(saetze(abschnitt(ohneEinkauf, 'Summen'))).toEqual([])
    const ohneZuordnung = blattVon(mailinhalt(monatMit({
      ...BERICHT_V5,
      wareneingaenge: [BERICHT_V5.wareneingaenge[2]],
      einkaeufe_summen: {
        anzahl: 1, ware_cent: 4550, pfand_cent: null, pfand_unvollstaendig: 1, leergut_cent: null, leergut_fehlt: 1,
        bezahlt_cent: null, bezahlt_unbekannt: 1, bezahlt_kasse_cent: 0, bezahlt_tresor_cent: 0, ohne_bezahlt_aus: 1,
      },
    }), APP_URL))
    expect(saetze(abschnitt(ohneZuordnung, 'Summen'))).toEqual([])
    const einkaeufe = saetze(abschnitt(ohneZuordnung, 'Einkäufe'))
    expect(einkaeufe.some((s) => s.startsWith('Davon aus der Kasse'))).toBe(false)
    expect(einkaeufe).toContain('Bei 1 Einkauf fehlt, woher das Geld kam.')
  })

  it('setzt die Einkäufe mit sieben Spalten und den Zellwörtern der Woche', () => {
    expect(MONAT_KOPF_EINKAEUFE_V5).toEqual(['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Leergut', 'Bezahlt', 'Bezahlt aus'])
    const nichtEingetragen = EINKAUF_NICHT_EINGETRAGEN
    expect(tabelleIn(abschnitt(blatt, 'Einkäufe'))).toEqual({
      art: 'tabelle',
      kopf: [...MONAT_KOPF_EINKAEUFE_V5],
      zeilen: [
        ['Mi 04.11.2026', 'Getränke Hoffmann', formatCent(18990), formatCent(3420), formatCent(1500), formatCent(20910), 'Kasse'],
        ['Do 12.11.2026', 'Brauhaus Kessler', formatCent(9600), `${formatCent(1200)}, unvollständig`, nichtEingetragen, 'unbekannt', 'Tresor'],
        ['Mi 18.11.2026', 'Großmarkt Weber', formatCent(4550), nichtEingetragen, nichtEingetragen, 'unbekannt', nichtEingetragen],
        ['Do 26.11.2026', 'Getränke Hoffmann', formatCent(1200), formatCent(0), formatCent(3300), formatCent(-2100), 'Kasse'],
      ],
    })
    expect(nichtEingetragen).toBe('nicht eingetragen')
  })

  it('setzt unter die Tabelle die Summen und die Sätze, mit Lücken als Wort', () => {
    const teile = abschnitt(blatt, 'Einkäufe')
    expect(teile[0]?.art).toBe('tabelle')
    expect(teile.slice(1)).toEqual([
      { art: 'paar', name: 'Summe Warenwert', wert: formatCent(34340) },
      { art: 'paar', name: 'Summe Pfand', wert: 'unvollständig' },
      { art: 'paar', name: 'Summe Leergut', wert: 'unvollständig' },
      { art: 'paar', name: 'Summe Bezahlt', wert: 'unbekannt' },
      { art: 'satz', text: '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.' },
      { art: 'satz', text: `Davon aus der Kasse ${formatCent(18810)}, aus dem Tresor unbekannt.` },
      { art: 'satz', text: `Als „Entnommen · Einkauf“ gebucht: ${formatCent(20000)}.` },
      // Spez 3.81: Der Einkauf vom 26.11. aus der Kasse hat Bezahlt -21,00.
      { art: 'satz', text: HERAUS_2100 },
      { art: 'satz', text: 'Bei 1 Einkauf fehlt, woher das Geld kam.' },
      { art: 'satz', text: 'Bei 2 Einkäufen fehlt Pfand oder Leergut; dort lässt sich „Bezahlt“ nicht ausrechnen.' },
    ])
    expect(EINKAUF_BEZAHLT_ERKLAERUNG).toBe('„Bezahlt“ ist Warenwert plus Pfand minus Leergut.')
    expect([EINKAUF_UNVOLLSTAENDIG, EINKAUF_UNBEKANNT]).toEqual(['unvollständig', 'unbekannt'])
  })

  it('nennt die Abweichung, wenn jeder Einkauf „Bezahlt aus“ trägt und die Kasse nicht zur Entnahme passt', () => {
    expect(abschnitt(abweichung, 'Einkäufe').slice(1)).toEqual([
      { art: 'paar', name: 'Summe Warenwert', wert: formatCent(20190) },
      { art: 'paar', name: 'Summe Pfand', wert: formatCent(3420) },
      { art: 'paar', name: 'Summe Leergut', wert: formatCent(4800) },
      { art: 'paar', name: 'Summe Bezahlt', wert: formatCent(18810) },
      { art: 'satz', text: '„Bezahlt“ ist Warenwert plus Pfand minus Leergut.' },
      { art: 'satz', text: `Davon aus der Kasse ${formatCent(20910)}, aus dem Tresor ${formatCent(-2100)}.` },
      { art: 'satz', text: `Als „Entnommen · Einkauf“ gebucht: ${formatCent(20000)}.` },
      {
        art: 'satz',
        text: `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(910)} voneinander ab. ` +
          'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
      },
    ])
  })

  it('beschriftet die Summen unter der Tabelle mit „Summe“ und dem Spaltenwort des Kopfes', () => {
    for (const b of [blatt, abweichung]) {
      const namen = paare(abschnitt(b, 'Einkäufe')).map(([name]) => name)
      expect(namen).toEqual(['Summe Warenwert', 'Summe Pfand', 'Summe Leergut', 'Summe Bezahlt'])
      // Jedes Wort des Blatts aus src/lib/monatsbericht.ts.
      expect(namen).toEqual([...MONAT_SUMMEN_EINKAEUFE_V5])
      for (const name of namen) {
        expect(MONAT_KOPF_EINKAEUFE_V5).toContain(name.slice('Summe '.length))
        // Ein blosses Spaltenwort laese sich wie eine weitere Tabellenzeile.
        expect(MONAT_KOPF_EINKAEUFE_V5).not.toContain(name)
      }
    }
  })

  it('sagt ohne Einkauf den Leersatz und dahinter die gebuchte Entnahme samt Abweichung', () => {
    expect(abschnitt(ohneEinkauf, 'Einkäufe')).toEqual([
      { art: 'satz', text: MONAT_LEER_LIEFERUNGEN },
      { art: 'satz', text: `Als „Entnommen · Einkauf“ gebucht: ${formatCent(3500)}.` },
      {
        art: 'satz',
        text: `Aus der Kasse bezahlt und „Entnommen · Einkauf“ weichen um ${formatCent(3500)} voneinander ab. ` +
          'Vielleicht fehlt ein Einkauf oder ein Eintrag unter „Geld ein- oder austragen“, oder einer liegt in einem anderen Zeitraum.',
      },
    ])
  })

  it('sagt ohne Einkauf und ohne Entnahme nur den Leersatz', () => {
    const leer = blattVon(mailinhalt(monatMit({ ...BERICHT_V5_OHNE_EINKAUF, entnahmen_einkauf_cent: 0 }), APP_URL))
    expect(abschnitt(leer, 'Einkäufe')).toEqual([{ art: 'satz', text: MONAT_LEER_LIEFERUNGEN }])
  })

  it('sagt an Pfand und Leergut nie „unbekannt“, auch nicht in der Summe', () => {
    let summenGeprueft = 0
    for (const daten of DATEN_MONAT_V5_FAELLE) {
      const teile = abschnitt(blattVon(mailinhalt(mitDaten(MAIL_MONAT, daten), APP_URL)), 'Einkäufe')
      const tabelle = teile.find((t) => t.art === 'tabelle')
      if (tabelle?.art === 'tabelle') {
        for (const spalte of ['Pfand', 'Leergut']) {
          const i = tabelle.kopf.indexOf(spalte)
          expect(i).toBeGreaterThanOrEqual(0)
          for (const zeile of tabelle.zeilen) expect(zeile[i]).not.toContain('unbekannt')
        }
      }
      for (const [name, wert] of paare(teile)) {
        if (name === 'Summe Pfand' || name === 'Summe Leergut') {
          summenGeprueft++
          expect(wert).not.toContain('unbekannt')
        }
      }
    }
    // Zwei Faelle mit Einkauf, je Pfand und Leergut: Der Filter trifft wirklich.
    expect(summenGeprueft).toBe(4)
    // Und der Fall, an dem das Wort sonst stuende, ist wirklich dabei.
    const tabelle = tabelleIn(abschnitt(blatt, 'Einkäufe'))
    expect(tabelle.zeilen.map((z) => z[3])).toContain('nicht eingetragen')
    expect(tabelle.zeilen.map((z) => z[4])).toContain('nicht eingetragen')
  })

  it('setzt jeden Wert als Text und jede Zeile mit so vielen Zellen wie der Kopf', () => {
    // JSON.stringify liesse ein undefined in paar oder satz still weg; erst
    // pdf.ts stuerzte daran (umbrechen), und das waere „Der Versand ist
    // gescheitert.“ statt eines lesbaren Fehlers.
    for (const daten of [...DATEN_MONAT_FASSUNGEN, ...DATEN_MONAT_V5_FAELLE]) {
      const b = blattVon(mailinhalt(mitDaten(MAIL_MONAT, daten), APP_URL))
      for (const t of b.abschnitte.flatMap((a) => a.teile)) {
        if (t.art === 'paar') {
          expect(typeof t.name).toBe('string')
          expect(typeof t.wert).toBe('string')
        } else if (t.art === 'satz') {
          expect(typeof t.text).toBe('string')
        } else {
          for (const zeile of t.zeilen) {
            expect(zeile).toHaveLength(t.kopf.length)
            for (const zelle of zeile) expect(typeof zelle).toBe('string')
          }
        }
      }
    }
  })

  it('liest eine spätere Fassung wie Fassung 5', () => {
    const spaeter = blattVon(mailinhalt(monatMit({ ...BERICHT_V5, schema_version: 6 }), APP_URL))
    expect(tabelleIn(abschnitt(spaeter, 'Einkäufe')).kopf).toEqual([...MONAT_KOPF_EINKAEUFE_V5])
  })

  it('zeigt in Fassung 4 nichts davon, auch wenn die Schlüssel dabeistehen', () => {
    const alt = blattVon(mailinhalt(monatMit({ ...BERICHT_V5, schema_version: 4 }), APP_URL))
    expect(tabelleIn(abschnitt(alt, 'Einkäufe'))).toEqual({
      art: 'tabelle',
      kopf: [...MONAT_KOPF_LIEFERUNGEN],
      zeilen: BERICHT_V5.wareneingaenge.map((w) => [
        w.lieferant_bezeichnung, w.lieferdatum.split('-').reverse().join('.'), formatCent(w.summe_cent),
      ]),
    })
    expect(paare(abschnitt(alt, 'Summen')).at(-1)?.[0]).toBe('Insgesamt in den Tresor')
    const text = JSON.stringify(alt)
    for (const wort of ['Pfand', 'Leergut', 'Bezahlt', 'nicht eingetragen', 'Entnommen', EINKAUF_TRESOR_TITEL, 'unbekannt']) {
      expect(text).not.toContain(wort)
    }
  })
})

describe('Review Focus 4: alte Fassungen und fehlende Werte', () => {
  it('ergibt fuer bericht_daten der Fassungen 1 bis 5 kein null, NaN oder undefined', () => {
    expect(DATEN_MONAT_FASSUNGEN.map((d) => d.monatsabrechnung.bericht_daten.schema_version)).toEqual([1, 2, 3, 4, 5])
    expect(DATEN_MONAT_V5_FAELLE.map((d) => d.monatsabrechnung.bericht_daten.schema_version)).toEqual([5, 5, 5])
    for (const daten of [...DATEN_MONAT_FASSUNGEN, ...DATEN_MONAT_V5_FAELLE]) {
      const inhalt = mailinhalt(mitDaten(MAIL_MONAT, daten), APP_URL)
      expect(inhalt.anhang).not.toBeNull()
      const alles = gelesen(inhalt)
      for (const wort of ['null', 'NaN', 'undefined']) expect(alles).not.toContain(wort)
    }
  })

  it('ergibt auch fuer Abrechnung und Testmail mit leeren Feldern kein null, NaN oder undefined', () => {
    const faelle = [
      MAIL_TEST,
      MAIL_ABRECHNUNG,
      abrechnungMit({ anlass_art: undefined, anlass_notiz: undefined, mitgezaehlt_von: undefined }),
      abrechnungMit({ anlass_art: 'unbekannt', anlass_notiz: null, mitgezaehlt_von: null }),
      abrechnungMit({ anlass_art: 'neu' }),
      abrechnungMit({}, []),
    ]
    for (const mail of faelle) {
      const alles = gelesen(mailinhalt(mail, APP_URL))
      for (const wort of ['null', 'NaN', 'undefined']) expect(alles).not.toContain(wort)
    }
  })

  it('reicht Zeichen ausserhalb von WinAnsi unveraendert an das Blatt weiter', () => {
    // Das Ersetzen durch „?“ ist Sache der PDF-Schicht (Task 5), nicht dieses Moduls.
    const blatt = blattVon(mailinhalt(MAIL_ABRECHNUNG, APP_URL))
    expect(JSON.stringify(blatt)).toContain(NAME_MIT_FREMDEN_ZEICHEN)
  })

  it('liest Fassung 2 ohne Anlass, auch wenn er dabeisteht', () => {
    expect(BERICHT_V2.kassenabschluesse[0]?.anlass_art).toBe('probelauf')
    const blatt = blattVon(mailinhalt(mitDaten(MAIL_MONAT, DATEN_MONAT_FASSUNGEN[1]), APP_URL))
    expect(JSON.stringify(blatt)).not.toContain('Test')
  })
})

describe('Code-Mails (Spez 3.66)', () => {
  const WARNSATZ = 'Warst du das nicht? Dann sag bitte sofort einem Admin Bescheid.'

  it('haben je Mailart ihren Betreff und keinen Anhang', () => {
    const erwartet: [AbgeholteMail, string][] = [
      [MAIL_STARTCODE, 'Dein Zugang zur Scheunenkasse'],
      [MAIL_RUECKSETZCODE, 'Dein Code für ein neues Passwort'],
      [MAIL_ADRESSE_BESTAETIGEN, 'Bitte bestätige deine Adresse'],
      [MAIL_PASSWORT_GEAENDERT, 'Dein Passwort wurde geändert'],
      [MAIL_ADRESSE_GEAENDERT, 'Deine Adresse in der Scheunenkasse wurde geändert'],
    ]
    for (const [mail, betreff] of erwartet) {
      const inhalt = mailinhalt(mail, APP_URL)
      expect(inhalt.betreff).toBe(betreff)
      expect(inhalt.anhang).toBeNull()
    }
  })

  it('Startcode: Satz, Link mit dem Code im Fragment, Code als Zeile, Gültigkeit als Uhrzeit', () => {
    const text = mailinhalt(MAIL_STARTCODE, APP_URL).text
    expect(absaetze(mailinhalt(MAIL_STARTCODE, APP_URL))).toEqual([
      'Für dich wurde ein Zugang angelegt. Leg jetzt dein Passwort fest:',
      `${APP_URL}/passwort-neu#code=12345678`,
      'Dein Code: 1234 5678\nEr gilt bis 14:30 Uhr.',
      'Deinen Anmeldenamen sagt dir der Admin, der deinen Zugang angelegt hat.',
      FUSSZEILE_CODE,
    ])
    expect(text).toContain('#code=')
  })

  it('Startcode: nennt keinen Anmeldenamen, auch wenn die Daten einen tragen', () => {
    const mail = mitDaten(MAIL_STARTCODE, { code: { ...DATEN_STARTCODE.code, anmeldename: ANMELDENAME } })
    const text = mailinhalt(mail, APP_URL).text
    expect(text).not.toContain(ANMELDENAME)
    // Der Satz zum Anmeldenamen (3.67) verweist auf den Admin; eine Zeile
    // „Dein Anmeldename:“ mit dem Namen selbst gibt es weiterhin nicht.
    expect(text).toContain('Deinen Anmeldenamen sagt dir der Admin, der deinen Zugang angelegt hat.')
    expect(text).not.toContain('Dein Anmeldename:')
    expect(text).not.toContain('#name=')
  })

  it('Rücksetzcode: nennt den Anmeldenamen und trägt ihn mit dem Code im Fragment', () => {
    const text = mailinhalt(MAIL_RUECKSETZCODE, APP_URL).text
    expect(text).toContain('Dein Anmeldename: anna')
    expect(text).toContain(`${APP_URL}/passwort-neu#name=anna&code=12345678`)
    expect(text).toContain('Dein Code: 1234 5678\nEr gilt bis 14:30 Uhr.')
    expect(absaetze(mailinhalt(MAIL_RUECKSETZCODE, APP_URL)).at(-1)).toBe(FUSSZEILE_CODE)
  })

  it('Rücksetzcode: kodiert einen Anmeldenamen, der eine Adresse ist, für den Link', () => {
    const mail = mitDaten(MAIL_RUECKSETZCODE, { code: { ...DATEN_RUECKSETZCODE.code, anmeldename: ANMELDENAME_ADRESSE } })
    const text = mailinhalt(mail, APP_URL).text
    expect(text).toContain(`Dein Anmeldename: ${ANMELDENAME_ADRESSE}`)
    expect(text).toContain(`#name=${encodeURIComponent(ANMELDENAME_ADRESSE)}&code=12345678`)
  })

  it('Bestätigung: Link mit dem Schlüssel im Fragment, Hinweis auf die Anmeldung, Gültigkeit als Datum', () => {
    const text = mailinhalt(MAIL_ADRESSE_BESTAETIGEN, APP_URL).text
    expect(text).toContain(`${APP_URL}/adresse-bestaetigen#${SCHLUESSEL}`)
    expect(text).toContain('Melde dich dafür mit deinem Konto an.')
    expect(text).toContain('09.12.2026')
    expect(absaetze(mailinhalt(MAIL_ADRESSE_BESTAETIGEN, APP_URL)).at(-1)).toBe(FUSSZEILE_CODE)
  })

  it('Passwort geändert: nennt Zeitpunkt und Anmeldenamen und den Warnsatz', () => {
    const text = mailinhalt(MAIL_PASSWORT_GEAENDERT, APP_URL).text
    expect(text).toContain('am 02.12.2026 um 14:00 Uhr')
    expect(text).toContain('Dein Anmeldename: anna')
    expect(text).toContain(WARNSATZ)
    expect(text).not.toContain('ignorieren')
    expect(absaetze(mailinhalt(MAIL_PASSWORT_GEAENDERT, APP_URL)).at(-1)).toBe(FUSSZEILE_HINWEIS)
  })

  it('Passwort geändert: ohne Anmeldenamen fehlt nur dessen Zeile', () => {
    const mail = mitDaten(MAIL_PASSWORT_GEAENDERT, { hinweis: { ...DATEN_PASSWORT_GEAENDERT.hinweis, anmeldename: null } })
    const text = mailinhalt(mail, APP_URL).text
    expect(text).not.toContain('Anmeldename')
    expect(text).toContain(WARNSATZ)
  })

  it('Adresse geändert: sagt, dass Mails anderswohin gehen, warnt und nennt keine Adresse', () => {
    const inhalt = mailinhalt(MAIL_ADRESSE_GEAENDERT, APP_URL)
    expect(inhalt.text).toContain('Ab jetzt gehen Mails an eine andere Adresse.')
    expect(inhalt.text).toContain(WARNSATZ)
    expect(inhalt.text).not.toContain('ignorieren')
    expect(gelesen(inhalt).replaceAll(APP_URL, '')).not.toContain('@')
    expect(absaetze(inhalt).at(-1)).toBe(FUSSZEILE_HINWEIS)
  })

  it('Bestätigung ohne Adresse der App: wirft MailinhaltFehler statt einer Mail ohne Link (3.67)', () => {
    for (const url of [null, '', '  ']) {
      expect(() => mailinhalt(MAIL_ADRESSE_BESTAETIGEN, url)).toThrow(MailinhaltFehler)
    }
  })

  it('Bestätigung ohne Adresse der App: der Fehler nennt MAIL_APP_URL, nicht „passen nicht“ (3.67)', () => {
    try {
      mailinhalt(MAIL_ADRESSE_BESTAETIGEN, null)
      expect.unreachable('mailinhalt haette werfen muessen')
    } catch (fehler) {
      expect(fehler).toBeInstanceOf(MailinhaltFehler)
      expect((fehler as MailinhaltFehler).stelle).toBe('app_url')
      expect((fehler as MailinhaltFehler).message).toBe(APP_URL_FEHLT)
    }
    expect(APP_URL_FEHLT).toBe('Für diese Mail fehlt die Adresse der App (MAIL_APP_URL).')
  })

  it('ohne Adresse der App: keine Zeile mit http, der Code steht trotzdem da', () => {
    for (const url of [null, '', '  ']) {
      // Die Bestaetigung ist ohne Link nichts wert und wirft (Test darueber).
      for (const mail of CODE_MAILS.filter((m) => m !== MAIL_ADRESSE_BESTAETIGEN)) {
        const text = mailinhalt(mail, url).text
        expect(text.split('\n').some((zeile) => zeile.includes('http'))).toBe(false)
      }
      expect(mailinhalt(MAIL_STARTCODE, url).text).toContain('Dein Code: 1234 5678')
      expect(mailinhalt(MAIL_RUECKSETZCODE, url).text).toContain('Dein Code: 1234 5678')
    }
  })

  it('tragen nie die Fußzeile der Benachrichtigungen', () => {
    for (const mail of CODE_MAILS) expect(gelesen(mailinhalt(mail, APP_URL))).not.toContain('„E-Mails empfangen“')
  })

  it('ergeben kein null, NaN oder undefined', () => {
    const faelle = [
      ...CODE_MAILS,
      mitDaten(MAIL_PASSWORT_GEAENDERT, { hinweis: { ...DATEN_PASSWORT_GEAENDERT.hinweis, anmeldename: null } }),
      mitDaten(MAIL_ADRESSE_GEAENDERT, { hinweis: { am: DATEN_PASSWORT_GEAENDERT.hinweis.am } }),
    ]
    for (const mail of faelle) {
      const alles = gelesen(mailinhalt(mail, APP_URL))
      for (const wort of ['null', 'NaN', 'undefined']) expect(alles).not.toContain(wort)
    }
  })
})

describe('Unlesbare Daten', () => {
  const kaputt: [string, AbgeholteMail][] = [
    ['daten kein Objekt', mitDaten(MAIL_ABRECHNUNG, 'kaputt')],
    ['daten null', mitDaten(MAIL_ABRECHNUNG, null)],
    ['ohne abrechnung', mitDaten(MAIL_ABRECHNUNG, { geldeintraege: [] })],
    ['abrechnung null', mitDaten(MAIL_ABRECHNUNG, { abrechnung: null, geldeintraege: [] })],
    ['ohne geldeintraege', mitDaten(MAIL_ABRECHNUNG, { abrechnung: DATEN_ABRECHNUNG.abrechnung })],
    ['Betrag als Text', abrechnungMit({ soll_cent: '12000' })],
    ['Betrag NaN', abrechnungMit({ ist_cent: Number.NaN })],
    ['Zeitpunkt unlesbar', abrechnungMit({ abgeschlossen_am: 'gestern' })],
    ['ohne abgerechnet_von', abrechnungMit({ abgerechnet_von: undefined })],
    ['Geldeintrag mit unbekanntem Typ', abrechnungMit({}, [{ ...DATEN_ABRECHNUNG.geldeintraege[0], typ: 'spende' }])],
    ['Geldeintrag mit Typ unbekannt', abrechnungMit({}, [{ ...DATEN_ABRECHNUNG.geldeintraege[0], typ: 'unbekannt' }])],
    ['Geldeintrag mit Datum der Feier, das kein Zeitpunkt ist', abrechnungMit({}, [{ ...DATEN_ABRECHNUNG.geldeintraege[0], feier_am: 'Samstag' }])],
    ['Geldeintrag mit Zweck, der kein Text ist', abrechnungMit({}, [{ ...DATEN_ABRECHNUNG.geldeintraege[0], zweck: 3 }])],
    ['Geldeintrag ohne Betrag', abrechnungMit({}, [{ ...DATEN_ABRECHNUNG.geldeintraege[0], betrag_cent: null }])],
    ['bericht_daten kein Objekt', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, bericht_daten: 'x' } })],
    ['bericht_daten leer', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, bericht_daten: {} } })],
    ['bericht_daten ohne hinweise', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, bericht_daten: { ...BERICHT_V1, hinweise: undefined } } })],
    ['bericht_daten mit Hinweis kein Text', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, bericht_daten: { ...BERICHT_V1, hinweise: [null] } } })],
    ['Lieferung ohne Lieferant', mitDaten(MAIL_MONAT, {
      monatsabrechnung: {
        ...DATEN_MONAT.monatsabrechnung,
        bericht_daten: { ...BERICHT_V1, wareneingaenge: [{ ...BERICHT_V1.wareneingaenge[0], lieferant_bezeichnung: undefined }] },
      },
    })],
    ['Pauschale ohne Person', mitDaten(MAIL_MONAT, {
      monatsabrechnung: {
        ...DATEN_MONAT_V4.monatsabrechnung,
        bericht_daten: { ...BERICHT_V4, pauschalen: [{ ...BERICHT_V4.pauschalen[0], person: undefined }] },
      },
    })],
    ['Pauschale mit Kommentar, der kein Text ist', mitDaten(MAIL_MONAT, {
      monatsabrechnung: {
        ...DATEN_MONAT_V4.monatsabrechnung,
        bericht_daten: { ...BERICHT_V4, pauschalen: [{ ...BERICHT_V4.pauschalen[0], kommentar: 3 }] },
      },
    })],
    ['ohne schema_version', monatMit(ohneSchluessel(BERICHT_V1, 'schema_version'))],
    ['schema_version als Text', monatMit({ ...BERICHT_V5, schema_version: '5' })],
    // Fassung 5 (Spez 3.80): Das Modell liest hier still null oder „fehlt“;
    // die Mail macht daraus einen Fehlversuch statt eines „nicht eingetragen“.
    ['Fassung 5: Einkauf ohne pfand_cent', v5MitZeile(0, ohneSchluessel(BERICHT_V5.wareneingaenge[0], 'pfand_cent'))],
    ['Fassung 5: Einkauf ohne leergut_cent', v5MitZeile(1, ohneSchluessel(BERICHT_V5.wareneingaenge[1], 'leergut_cent'))],
    ['Fassung 5: Einkauf ohne bezahlt_cent', v5MitZeile(0, ohneSchluessel(BERICHT_V5.wareneingaenge[0], 'bezahlt_cent'))],
    ['Fassung 5: Einkauf mit bezahlt_cent als Text', v5MitZeile(0, { ...BERICHT_V5.wareneingaenge[0], bezahlt_cent: '12' })],
    ['Fassung 5: Einkauf mit Pfand als Bruch', v5MitZeile(0, { ...BERICHT_V5.wareneingaenge[0], pfand_cent: 12.5 })],
    ['Fassung 5: Einkauf ohne pfand_unvollstaendig', v5MitZeile(1, ohneSchluessel(BERICHT_V5.wareneingaenge[1], 'pfand_unvollstaendig'))],
    ['Fassung 5: Einkauf mit pfand_unvollstaendig als Zahl', v5MitZeile(1, { ...BERICHT_V5.wareneingaenge[1], pfand_unvollstaendig: 1 })],
    ['Fassung 5: Einkauf mit unbekanntem „Bezahlt aus“', v5MitZeile(1, { ...BERICHT_V5.wareneingaenge[1], bezahlt_aus: 'bank' })],
    ['Fassung 5: Einkauf mit „Bezahlt aus“ aus dem Prototyp', v5MitZeile(1, { ...BERICHT_V5.wareneingaenge[1], bezahlt_aus: 'toString' })],
    ['Fassung 5: Einkauf mit „Bezahlt aus“ als Zahl', v5MitZeile(1, { ...BERICHT_V5.wareneingaenge[1], bezahlt_aus: 1 })],
    ['Fassung 5: Einkauf ohne bezahlt_aus', v5MitZeile(2, ohneSchluessel(BERICHT_V5.wareneingaenge[2], 'bezahlt_aus'))],
    ['Fassung 5: Einkauf null', monatMit({ ...BERICHT_V5, wareneingaenge: [null] })],
    ['Fassung 5: Einkäufe keine Liste', monatMit({ ...BERICHT_V5, wareneingaenge: {} })],
    ['Fassung 5: ohne einkaeufe_summen', monatMit(ohneSchluessel(BERICHT_V5, 'einkaeufe_summen'))],
    ['Fassung 5: einkaeufe_summen null', monatMit({ ...BERICHT_V5, einkaeufe_summen: null })],
    ['Fassung 5: Summen ohne Zähler', monatMit({ ...BERICHT_V5, einkaeufe_summen: ohneSchluessel(BERICHT_V5.einkaeufe_summen, 'ohne_bezahlt_aus') })],
    ['Fassung 5: Zähler als Text', monatMit({ ...BERICHT_V5, einkaeufe_summen: { ...BERICHT_V5.einkaeufe_summen, bezahlt_unbekannt: '2' } })],
    ['Fassung 5: Zähler null', monatMit({ ...BERICHT_V5, einkaeufe_summen: { ...BERICHT_V5.einkaeufe_summen, pfand_unvollstaendig: null } })],
    ['Fassung 5: Warenwert der Summen null', monatMit({ ...BERICHT_V5, einkaeufe_summen: { ...BERICHT_V5.einkaeufe_summen, ware_cent: null } })],
    ['Fassung 5: Summe ohne Schlüssel', monatMit({ ...BERICHT_V5, einkaeufe_summen: ohneSchluessel(BERICHT_V5.einkaeufe_summen, 'bezahlt_tresor_cent') })],
    ['Fassung 5: Summe als Text', monatMit({ ...BERICHT_V5, einkaeufe_summen: { ...BERICHT_V5.einkaeufe_summen, bezahlt_kasse_cent: '188,10' } })],
    ['Fassung 5: ohne entnahmen_einkauf_cent', monatMit(ohneSchluessel(BERICHT_V5, 'entnahmen_einkauf_cent'))],
    ['Fassung 5: entnahmen_einkauf_cent null', monatMit({ ...BERICHT_V5, entnahmen_einkauf_cent: null })],
    ['monat unlesbar', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, monat: '2026-13' } })],
    ['version 0', mitDaten(MAIL_MONAT, { monatsabrechnung: { ...DATEN_MONAT.monatsabrechnung, version: 0 } })],
    ['ohne monatsabrechnung', mitDaten(MAIL_MONAT, {})],
    ['test ohne angelegt_am', mitDaten(MAIL_TEST, { test: {} })],
    ['unbekannter Anlass', { ...MAIL_TEST, anlass: 'sonstwas' as AbgeholteMail['anlass'] }],
    ['Startcode ohne code', mitDaten(MAIL_STARTCODE, {})],
    ['Startcode mit Buchstaben im Code', mitDaten(MAIL_STARTCODE, { code: { ...DATEN_STARTCODE.code, code: '12ab5678' } })],
    ['Startcode mit sieben Ziffern', mitDaten(MAIL_STARTCODE, { code: { ...DATEN_STARTCODE.code, code: '1234567' } })],
    ['Startcode mit Code als Zahl', mitDaten(MAIL_STARTCODE, { code: { ...DATEN_STARTCODE.code, code: 12345678 } })],
    ['Startcode mit unlesbarer Gültigkeit', mitDaten(MAIL_STARTCODE, { code: { ...DATEN_STARTCODE.code, gueltig_bis: 'bald' } })],
    ['Rücksetzcode mit Buchstaben im Code', mitDaten(MAIL_RUECKSETZCODE, { code: { ...DATEN_RUECKSETZCODE.code, code: '12ab5678' } })],
    ['Rücksetzcode ohne Anmeldenamen', mitDaten(MAIL_RUECKSETZCODE, { code: { ...DATEN_RUECKSETZCODE.code, anmeldename: null } })],
    ['Rücksetzcode mit leerem Anmeldenamen', mitDaten(MAIL_RUECKSETZCODE, { code: { ...DATEN_RUECKSETZCODE.code, anmeldename: ' ' } })],
    ['Bestätigung ohne bestaetigung', mitDaten(MAIL_ADRESSE_BESTAETIGEN, {})],
    ['Bestätigung mit kurzem Schlüssel', mitDaten(MAIL_ADRESSE_BESTAETIGEN, {
      bestaetigung: { ...DATEN_ADRESSE_BESTAETIGEN.bestaetigung, schluessel: 'abc' },
    })],
    ['Bestätigung mit großen Hexzeichen', mitDaten(MAIL_ADRESSE_BESTAETIGEN, {
      bestaetigung: { ...DATEN_ADRESSE_BESTAETIGEN.bestaetigung, schluessel: SCHLUESSEL.toUpperCase() },
    })],
    ['Bestätigung mit Schlüssel null (nach dem Versand geleert)', mitDaten(MAIL_ADRESSE_BESTAETIGEN, {
      bestaetigung: { ...DATEN_ADRESSE_BESTAETIGEN.bestaetigung, schluessel: null },
    })],
    ['Hinweis ohne hinweis', mitDaten(MAIL_PASSWORT_GEAENDERT, {})],
    ['Hinweis mit unlesbarem Zeitpunkt', mitDaten(MAIL_ADRESSE_GEAENDERT, { hinweis: { am: 'gestern', anmeldename: ANMELDENAME } })],
    ['Hinweis mit Anmeldename, der kein Text ist', mitDaten(MAIL_PASSWORT_GEAENDERT, {
      hinweis: { ...DATEN_PASSWORT_GEAENDERT.hinweis, anmeldename: 3 },
    })],
  ]

  it.each(kaputt)('wirft MailinhaltFehler: %s', (_fall, mail) => {
    expect(() => mailinhalt(mail, APP_URL)).toThrow(MailinhaltFehler)
  })

  it('traegt den Satz fuer die Liste der Mails und die Stelle fuer die Fehlersuche', () => {
    try {
      mailinhalt(abrechnungMit({ soll_cent: '12000' }), APP_URL)
      throw new Error('kein Fehler')
    } catch (fehler) {
      expect(fehler).toBeInstanceOf(MailinhaltFehler)
      expect((fehler as MailinhaltFehler).message).toBe(INHALT_UNLESBAR)
      expect((fehler as MailinhaltFehler).stelle).toBe('abrechnung.soll_cent')
    }
  })

  it('nennt in Fassung 5 die Zeile und das Feld, nie den Wert', () => {
    const faelle: [AbgeholteMail, string][] = [
      [v5MitZeile(1, { ...BERICHT_V5.wareneingaenge[1], bezahlt_aus: 'bank' }), 'monatsabrechnung.bericht_daten.wareneingaenge[1].bezahlt_aus'],
      [
        monatMit({ ...BERICHT_V5, einkaeufe_summen: ohneSchluessel(BERICHT_V5.einkaeufe_summen, 'ohne_bezahlt_aus') }),
        'monatsabrechnung.bericht_daten.einkaeufe_summen.ohne_bezahlt_aus',
      ],
      [monatMit(ohneSchluessel(BERICHT_V5, 'entnahmen_einkauf_cent')), 'monatsabrechnung.bericht_daten.entnahmen_einkauf_cent'],
    ]
    for (const [mail, stelle] of faelle) {
      let gefangen: unknown = null
      try {
        mailinhalt(mail, APP_URL)
      } catch (fehler) {
        gefangen = fehler
      }
      expect(gefangen).toBeInstanceOf(MailinhaltFehler)
      expect((gefangen as MailinhaltFehler).message).toBe(INHALT_UNLESBAR)
      expect((gefangen as MailinhaltFehler).stelle).toBe(stelle)
      expect((gefangen as MailinhaltFehler).stelle).not.toContain('bank')
    }
  })
})

describe('versandfehlerSatz', () => {
  function fehlerMit(felder: Record<string, unknown>): Error {
    // Die Meldung traegt absichtlich etwas wie einen Zugang: Er darf nie im Satz stehen.
    return Object.assign(new Error('535 auth failed for user kasse@example.org pass=geheim123'), felder)
  }

  it('erkennt eine abgelehnte Anmeldung', () => {
    expect(versandfehlerSatz(fehlerMit({ responseCode: 535 }))).toBe('Das Postfach hat die Anmeldung abgelehnt.')
    expect(versandfehlerSatz(fehlerMit({ code: 'EAUTH' }))).toBe('Das Postfach hat die Anmeldung abgelehnt.')
  })

  it.each(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS'])('erkennt ein unerreichbares Postfach: %s', (code) => {
    expect(versandfehlerSatz(fehlerMit({ code }))).toBe('Das Postfach ist nicht erreichbar.')
  })

  it.each([550, 551, 552, 553])('erkennt eine abgelehnte Adresse: %i', (responseCode) => {
    expect(versandfehlerSatz(fehlerMit({ responseCode }))).toBe('Das Postfach hat die Adresse abgelehnt.')
  })

  it('sagt sonst nur, dass der Versand gescheitert ist, nie die Meldung', () => {
    const saetze = new Set([
      'Das Postfach hat die Anmeldung abgelehnt.',
      'Das Postfach ist nicht erreichbar.',
      'Das Postfach hat die Adresse abgelehnt.',
      'Der Versand ist gescheitert.',
    ])
    const faelle: unknown[] = [
      fehlerMit({}), fehlerMit({ responseCode: 554 }), fehlerMit({ responseCode: 549 }), fehlerMit({ code: 'EENVELOPE' }),
      fehlerMit({ responseCode: '535' }), 'pass=geheim123', null, undefined, 42,
    ]
    for (const fehler of faelle) {
      const satz = versandfehlerSatz(fehler)
      expect(saetze.has(satz)).toBe(true)
      expect(satz).toBe('Der Versand ist gescheitert.')
      expect(satz).not.toContain('geheim')
    }
  })
})

describe('Feste Saetze', () => {
  it('stehen woertlich fest', () => {
    expect(POSTFACH_FEHLT).toBe('Das Postfach ist noch nicht eingerichtet.')
    expect(DEV_NICHT_FREIGEGEBEN).toBe('In dev nicht freigegeben')
    expect(INHALT_UNLESBAR).toBe('Die Daten dieser Mail passen nicht zur Versandfunktion.')
  })

  it('enthalten nirgends einen Gedankenstrich', () => {
    const inhalte = [
      MAIL_TEST, MAIL_ABRECHNUNG, MAIL_MONAT,
      mitDaten(MAIL_MONAT, DATEN_MONAT_NEU),
      ...[...DATEN_MONAT_FASSUNGEN, ...DATEN_MONAT_V5_FAELLE].map((d) => mitDaten(MAIL_MONAT, d)),
      abrechnungMit({ uebergabe_cent: -300, korrigiert: true, anlass_art: 'schulung', anlass_notiz: 'x' }),
      abrechnungMit({}, []),
      ...CODE_MAILS,
    ].map((m) => gelesen(mailinhalt(m, APP_URL)))
    const feste = [POSTFACH_FEHLT, DEV_NICHT_FREIGEGEBEN, INHALT_UNLESBAR, versandfehlerSatz(null), FUSSZEILE_CODE, FUSSZEILE_HINWEIS]
    for (const text of [...inhalte, ...feste]) expect(text).not.toMatch(GEDANKENSTRICHE)
  })
})

// Fassung 1 hat keinen Verdienst; die Fixture muss das tragen, sonst prueft
// der Fall oben nichts.
it('Fixture: Fassung 1 kennt keinen Verdienst', () => {
  expect(BERICHT_V1.rohertrag_gesamt_cent).toBeNull()
})

/**
 * Die Summen, wie private.einkauf_summen sie aus den Zeilen bildet
 * (20261208100200_einkauf_betraege.sql): eine Summe mit einem unbekannten
 * Wert ist null, Pfand schon bei einer Luecke; ohne Zeile 0.
 */
function summenWieDieDatenbank(zeilen: readonly MonatsberichtWareneingangRoh[]): MonatsberichtEinkaufSummenRoh {
  const summe = (werte: (number | null | undefined)[]): number | null =>
    werte.some((w) => w === null || w === undefined) ? null : werte.reduce<number>((a, w) => a + (w ?? 0), 0)
  const zaehle = (bedingung: (z: MonatsberichtWareneingangRoh) => boolean) => zeilen.filter(bedingung).length
  return {
    anzahl: zeilen.length,
    ware_cent: zeilen.reduce((a, z) => a + z.summe_cent, 0),
    pfand_cent: zeilen.some((z) => z.pfand_unvollstaendig === true) ? null : zeilen.reduce((a, z) => a + (z.pfand_cent ?? 0), 0),
    pfand_unvollstaendig: zaehle((z) => z.pfand_unvollstaendig === true),
    leergut_cent: summe(zeilen.map((z) => z.leergut_cent)),
    leergut_fehlt: zaehle((z) => z.leergut_cent === null),
    bezahlt_cent: summe(zeilen.map((z) => z.bezahlt_cent)),
    bezahlt_unbekannt: zaehle((z) => z.bezahlt_cent === null),
    bezahlt_kasse_cent: summe(zeilen.filter((z) => z.bezahlt_aus === 'kasse').map((z) => z.bezahlt_cent)),
    bezahlt_tresor_cent: summe(zeilen.filter((z) => z.bezahlt_aus === 'tresor').map((z) => z.bezahlt_cent)),
    ohne_bezahlt_aus: zaehle((z) => z.bezahlt_aus === null),
  }
}

// Eine Fixture, die die Datenbank so nie liefern koennte, prueft nichts: Die
// Summen folgen aus den Zeilen, Bezahlt aus Ware, Pfand und Leergut, und
// BERICHT_V5 traegt wirklich jeden Lueckenfall.
it('Fixture: Fassung 5 rechnet wie private.einkauf_zeilen und einkauf_summen', () => {
  const berichte: BerichtDatenRoh[] = [BERICHT_V5, BERICHT_V5_ABWEICHUNG, BERICHT_V5_OHNE_EINKAUF]
  for (const b of berichte) {
    expect(b.einkaeufe_summen).toEqual(summenWieDieDatenbank(b.wareneingaenge))
    for (const z of b.wareneingaenge) {
      const ausrechenbar = z.pfand_unvollstaendig === false && z.leergut_cent !== null && z.leergut_cent !== undefined
      expect(z.bezahlt_cent).toBe(ausrechenbar ? z.summe_cent + (z.pfand_cent ?? 0) - (z.leergut_cent ?? 0) : null)
    }
    const tage = b.wareneingaenge.map((z) => z.lieferdatum)
    expect(tage).toEqual([...tage].sort())
  }
  const zeilen = BERICHT_V5.wareneingaenge
  expect(zeilen.some((z) => z.pfand_unvollstaendig && z.pfand_cent !== null)).toBe(true)
  expect(zeilen.some((z) => z.pfand_cent === null && z.leergut_cent === null && z.bezahlt_aus === null)).toBe(true)
  expect(zeilen.some((z) => z.bezahlt_cent !== null && z.bezahlt_cent < 0)).toBe(true)
  expect(new Set(zeilen.map((z) => z.bezahlt_aus))).toEqual(new Set(['kasse', 'tresor', null]))
  expect(BERICHT_V5_ABWEICHUNG.einkaeufe_summen.ohne_bezahlt_aus).toBe(0)
  expect(BERICHT_V5_ABWEICHUNG.einkaeufe_summen.bezahlt_kasse_cent).not.toBe(BERICHT_V5_ABWEICHUNG.entnahmen_einkauf_cent)
  expect(BERICHT_V5_OHNE_EINKAUF.entnahmen_einkauf_cent).toBeGreaterThan(0)
})
