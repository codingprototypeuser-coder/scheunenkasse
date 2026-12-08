/**
 * Beispielzeilen aus public.mail_abholen fuer die Tests von mailinhalt.ts
 * (Vitest) und fuer pdf_test.ts der Funktion `mail-versand` (Deno), Ruling F9.
 *
 * Reine Daten, keine Tests: Beide Laeufer importieren dasselbe Modul, damit
 * das PDF genau die Zeilen setzt, deren Texte Vitest prueft. Die Form folgt
 * private.mail_daten (20261127120000_mails_aus_der_app.sql); `satisfies`
 * bindet sie an die Rohtypen in mailinhalt.ts.
 *
 * Die Namen sind so gewaehlt, dass sie in keinem festen Satz vorkommen. Nur
 * so bedeutet die Suche nach ihnen im Mailtext etwas (F-73). „Łukasz 🍺“
 * traegt zwei Zeichen ausserhalb von WinAnsi (Review Focus 4).
 *
 * GETEILTES MODUL: importiert nur andere geteilte Module, immer mit `.ts`.
 */

import type {
  AbgeholteMail, AbrechnungDatenRoh, BestaetigungDatenRoh, HinweisDatenRoh, MonatsabrechnungDatenRoh,
  RuecksetzcodeDatenRoh, StartcodeDatenRoh, TestDatenRoh,
} from './mailinhalt.ts'
import type { BerichtDatenRoh } from './monatsbericht.ts'

export const NAME_MIT_FREMDEN_ZEICHEN = 'Łukasz 🍺'
export const NAME_MITGEZAEHLT = 'Henrike Quast'
export const NAME_GELDEINTRAG = 'Bodo Wiltfang'

export const APP_URL = 'https://kasse.example.org'

export const PAUSCHALE_KOMMENTAR = 'Geburtstag Jana'

/** Die Abrechnung aus dem Brief: 27.11.2026, 23:10 in Berlin, es fehlen 150 Cent. */
export const DATEN_ABRECHNUNG = {
  abrechnung: {
    id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0001',
    zeitraum_von: '2026-11-27T16:00:00+00:00',
    // Absichtlich nicht gleich abgeschlossen_am: Titel und Betreff nennen
    // den Zeitpunkt des Abrechnens, nicht das Ende des Zeitraums.
    zeitraum_bis: '2026-11-27T22:05:00+00:00',
    abgeschlossen_am: '2026-11-27T22:10:00Z',
    anlass_art: 'betrieb',
    anlass_notiz: null,
    soll_cent: 12000,
    ist_cent: 11850,
    differenz_cent: -150,
    uebergabe_cent: 6850,
    wechselgeld_rest_cent: 5000,
    korrigiert: false,
    abgerechnet_von: NAME_MIT_FREMDEN_ZEICHEN,
    mitgezaehlt_von: NAME_MITGEZAEHLT,
  },
  geldeintraege: [
    {
      id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0101',
      typ: 'entnahme',
      betrag_cent: 2000,
      gebucht_am: '2026-11-27T21:00:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: NAME_GELDEINTRAG,
      kommentar: 'Eis für die Kühltruhe',
      zweck: 'einkauf',
      feier_am: null,
    },
    {
      id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0102',
      typ: 'entnahme',
      betrag_cent: 5000,
      gebucht_am: '2026-11-27T19:30:00+00:00',
      uebergeben_am: '2026-11-27T19:00:00+00:00',
      nachtraeglich: true,
      person: NAME_MIT_FREMDEN_ZEICHEN,
      kommentar: null,
      zweck: null,
      feier_am: null,
    },
    {
      // Eine Pauschale (Spez 3.52): heute gebucht, die Feier erst im Dezember.
      // Das Datum der Feier ist nur eine Angabe; gezaehlt wird nach gebucht_am.
      id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0104',
      typ: 'pauschale',
      betrag_cent: 7000,
      gebucht_am: '2026-11-27T18:00:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: NAME_GELDEINTRAG,
      kommentar: PAUSCHALE_KOMMENTAR,
      zweck: null,
      feier_am: '2026-12-06T17:00:00+00:00',
    },
    {
      id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0103',
      typ: 'einlage',
      betrag_cent: 1000,
      gebucht_am: '2026-11-27T16:30:00+00:00',
      uebergeben_am: null,
      nachtraeglich: false,
      person: NAME_GELDEINTRAG,
      kommentar: null,
      zweck: null,
      feier_am: null,
    },
  ],
} satisfies AbrechnungDatenRoh

export const MAIL_ABRECHNUNG = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0001',
  anlass: 'abrechnung_wartet',
  adresse: 'verwalter@example.org',
  versuch: 1,
  daten: DATEN_ABRECHNUNG,
} satisfies AbgeholteMail

const KASSENABSCHLUSS_ROH = {
  kassenabschluss_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0001',
  zeitraum_von: '2026-11-27T16:00:00+00:00',
  zeitraum_bis: '2026-11-27T22:05:00+00:00',
  soll_cent: 12000,
  ist_cent: 11850,
  differenz_cent: -150,
  uebergabe_cent: 6850,
  korrigiert: true,
  gegengezeichnet: true,
}

/** Ein Bericht in Fassung 1: ohne Zwischenuebergaben, ohne Anlass, Verdienst unbekannt. */
export const BERICHT_V1 = {
  schema_version: 1,
  monat: '2026-11',
  zeitraum_von: '2026-10-31T23:00:00+00:00',
  zeitraum_bis: '2026-11-30T23:00:00+00:00',
  umsatz_gesamt_cent: 45600,
  rohertrag_gesamt_cent: null,
  rohertrag_gesamt_unvollstaendig: true,
  umsatz_artikel: [],
  rangliste_artikel: [],
  wareneingaenge: [
    {
      wareneingang_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0201',
      lieferant_bezeichnung: 'Getränke Hoffmann',
      lieferdatum: '2026-11-03',
      summe_cent: 18990,
    },
  ],
  kassenabschluesse: [KASSENABSCHLUSS_ROH],
  uebergabe_summe_cent: 6850,
  bestandsveraenderung: [],
  hinweise: [],
} satisfies BerichtDatenRoh

/** Fassung 2: mit Zwischenuebergabe, ein Anlass wird trotzdem nicht gelesen. */
export const BERICHT_V2 = {
  ...BERICHT_V1,
  schema_version: 2,
  rohertrag_gesamt_cent: 21000,
  rohertrag_gesamt_unvollstaendig: false,
  kassenabschluesse: [{ ...KASSENABSCHLUSS_ROH, anlass_art: 'probelauf', anlass_notiz: 'Kasse geprobt' }],
  uebergabe_abschluss_cent: 6850,
  uebergabe_zwischen_cent: 5000,
  uebergabe_summe_cent: 11850,
  zwischenuebergaben: [
    {
      bargeld_bewegung_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0102',
      uebergeben_am: '2026-11-27T19:00:00+00:00',
      gebucht_am: '2026-11-27T19:30:00+00:00',
      betrag_cent: 5000,
      person: NAME_MIT_FREMDEN_ZEICHEN,
      kommentar: null,
      nachtraeglich: true,
    },
  ],
} satisfies BerichtDatenRoh

/** Fassung 3: mit Anlass je Abrechnung, einem gespeicherten Hinweis und ohne Lieferung. */
export const BERICHT_V3 = {
  ...BERICHT_V2,
  schema_version: 3,
  wareneingaenge: [],
  kassenabschluesse: [
    { ...KASSENABSCHLUSS_ROH, korrigiert: false, gegengezeichnet: true, anlass_art: 'betrieb', anlass_notiz: null },
    {
      ...KASSENABSCHLUSS_ROH,
      kassenabschluss_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0002',
      korrigiert: false,
      gegengezeichnet: false,
      anlass_art: 'probelauf',
      anlass_notiz: 'Kasse geprobt',
    },
  ],
  hinweise: ['Für 2 Getränke fehlt der Einkaufspreis.'],
} satisfies BerichtDatenRoh

/**
 * Fassung 4 (Spez 3.52): dazu die Pauschalen des Monats. Gebucht im November,
 * gefeiert im Dezember; sie zaehlt im Monat der Buchung.
 */
export const BERICHT_V4 = {
  ...BERICHT_V3,
  schema_version: 4,
  pauschale_summe_cent: 7000,
  pauschalen: [
    {
      bargeld_bewegung_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0104',
      gebucht_am: '2026-11-27T18:00:00+00:00',
      feier_am: '2026-12-06T17:00:00+00:00',
      betrag_cent: 7000,
      person: NAME_GELDEINTRAG,
      kommentar: PAUSCHALE_KOMMENTAR,
    },
  ],
} satisfies BerichtDatenRoh

/**
 * Die Einkaeufe der Fassung 5 (Spez 3.80), einer je Lueckenfall. Form und
 * Rechnung wie private.einkauf_zeilen: bezahlt_cent = Ware + Pfand - Leergut,
 * nur wenn Pfand vollstaendig und Leergut eingetragen ist. Nach Einkaufstag
 * geordnet.
 */
const EINKAUF_VOLLSTAENDIG = {
  wareneingang_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0211',
  lieferant_bezeichnung: 'Getränke Hoffmann',
  lieferdatum: '2026-11-04',
  summe_cent: 18990,
  pfand_cent: 3420,
  pfand_unvollstaendig: false,
  leergut_cent: 1500,
  bezahlt_cent: 20910,
  bezahlt_aus: 'kasse',
}
/** Pfand nur an einem Teil der Positionen, Leergut nicht eingetragen: Bezahlt unbekannt. */
const EINKAUF_PFAND_TEILWEISE = {
  wareneingang_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0212',
  lieferant_bezeichnung: 'Brauhaus Kessler',
  lieferdatum: '2026-11-12',
  summe_cent: 9600,
  pfand_cent: 1200,
  pfand_unvollstaendig: true,
  leergut_cent: null,
  bezahlt_cent: null,
  bezahlt_aus: 'tresor',
}
/** Ein Einkauf von vor 3.79: weder Pfand noch Leergut noch „Bezahlt aus“. */
const EINKAUF_ALT = {
  wareneingang_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0213',
  lieferant_bezeichnung: 'Großmarkt Weber',
  lieferdatum: '2026-11-18',
  summe_cent: 4550,
  pfand_cent: null,
  pfand_unvollstaendig: true,
  leergut_cent: null,
  bezahlt_cent: null,
  bezahlt_aus: null,
}
/** Mehr Leergut zurueck als Ware und Pfand: Bezahlt ist negativ (1200 + 0 - 3300). */
const EINKAUF_GUTHABEN = {
  wareneingang_id: '0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a0214',
  lieferant_bezeichnung: 'Getränke Hoffmann',
  lieferdatum: '2026-11-26',
  summe_cent: 1200,
  pfand_cent: 0,
  pfand_unvollstaendig: false,
  leergut_cent: 3300,
  bezahlt_cent: -2100,
  bezahlt_aus: 'kasse',
}

/**
 * Fassung 5 (Spez 3.80) mit jedem Lueckenfall. Die Summen rechnet
 * private.einkauf_summen: Pfand, Leergut und Bezahlt haben je eine Luecke und
 * sind null; der Kassenanteil ist bekannt (20910 - 2100), der Tresoranteil
 * nicht (der Tresoreinkauf hat kein Bezahlt). Ein Einkauf ohne „Bezahlt aus“,
 * also keine Abweichung.
 */
export const BERICHT_V5 = {
  ...BERICHT_V4,
  schema_version: 5,
  wareneingaenge: [EINKAUF_VOLLSTAENDIG, EINKAUF_PFAND_TEILWEISE, EINKAUF_ALT, EINKAUF_GUTHABEN],
  einkaeufe_summen: {
    anzahl: 4,
    ware_cent: 34340,
    pfand_cent: null,
    pfand_unvollstaendig: 2,
    leergut_cent: null,
    leergut_fehlt: 2,
    bezahlt_cent: null,
    bezahlt_unbekannt: 2,
    bezahlt_kasse_cent: 18810,
    bezahlt_tresor_cent: null,
    ohne_bezahlt_aus: 1,
  },
  entnahmen_einkauf_cent: 20000,
} satisfies BerichtDatenRoh

/**
 * Fassung 5, jeder Einkauf mit „Bezahlt aus“ und alles eingetragen: Summen als
 * Betraege, der Tresoranteil negativ (das Guthaben kam in den Tresor), und
 * aus der Kasse 209,10 gegen 200,00 gebucht, also eine Abweichung von 9,10.
 * Abweichung und Lueckenfaelle passen nicht in einen Bericht: Der Satz
 * verlangt, dass jeder Einkauf „Bezahlt aus“ traegt.
 */
export const BERICHT_V5_ABWEICHUNG = {
  ...BERICHT_V5,
  wareneingaenge: [EINKAUF_VOLLSTAENDIG, { ...EINKAUF_GUTHABEN, bezahlt_aus: 'tresor' }],
  einkaeufe_summen: {
    anzahl: 2,
    ware_cent: 20190,
    pfand_cent: 3420,
    pfand_unvollstaendig: 0,
    leergut_cent: 4800,
    leergut_fehlt: 0,
    bezahlt_cent: 18810,
    bezahlt_unbekannt: 0,
    bezahlt_kasse_cent: 20910,
    bezahlt_tresor_cent: -2100,
    ohne_bezahlt_aus: 0,
  },
  entnahmen_einkauf_cent: 20000,
} satisfies BerichtDatenRoh

/**
 * Fassung 5 ohne Einkauf, aber mit gebuchter Entnahme fuer einen Einkauf. Die
 * Summen sind 0, nicht null (private.einkauf_summen ueber keine Zeile).
 */
export const BERICHT_V5_OHNE_EINKAUF = {
  ...BERICHT_V5,
  wareneingaenge: [],
  einkaeufe_summen: {
    anzahl: 0,
    ware_cent: 0,
    pfand_cent: 0,
    pfand_unvollstaendig: 0,
    leergut_cent: 0,
    leergut_fehlt: 0,
    bezahlt_cent: 0,
    bezahlt_unbekannt: 0,
    bezahlt_kasse_cent: 0,
    bezahlt_tresor_cent: 0,
    ohne_bezahlt_aus: 0,
  },
  entnahmen_einkauf_cent: 3500,
} satisfies BerichtDatenRoh

function monatsabrechnung(version: number, bericht: BerichtDatenRoh, begruendung: string | null): MonatsabrechnungDatenRoh {
  return {
    monatsabrechnung: {
      id: `0b6c1c9e-2f0e-4c39-9d43-1f1e1c2a030${String(version)}`,
      monat: '2026-11',
      version,
      erstellt_am: '2026-12-01T09:00:00+00:00',
      begruendung,
      bericht_daten: bericht,
    },
  }
}

/** Erste Erzeugung, Bericht in Fassung 3. Bleibt der Altfall ohne Pauschale. */
export const DATEN_MONAT = monatsabrechnung(1, BERICHT_V3, null)
/** Zweite Erzeugung mit Begruendung. */
export const DATEN_MONAT_NEU = monatsabrechnung(2, BERICHT_V3, 'Eine Lieferung kam nachträglich dazu.')
/** Erste Erzeugung, Bericht in Fassung 4 (mit Pauschale). */
export const DATEN_MONAT_V4 = monatsabrechnung(1, BERICHT_V4, null)
/** Erste Erzeugung, Bericht in Fassung 5 mit jedem Lueckenfall. */
export const DATEN_MONAT_V5 = monatsabrechnung(1, BERICHT_V5, null)
/** Fassung 5, alles eingetragen, mit Abweichung. */
export const DATEN_MONAT_V5_ABWEICHUNG = monatsabrechnung(1, BERICHT_V5_ABWEICHUNG, null)
/** Fassung 5 ohne Einkauf, mit gebuchter Entnahme fuer einen Einkauf. */
export const DATEN_MONAT_V5_OHNE_EINKAUF = monatsabrechnung(1, BERICHT_V5_OHNE_EINKAUF, null)
/** Die fuenf Fassungen von bericht_daten, je als erste Erzeugung. */
export const DATEN_MONAT_FASSUNGEN: readonly MonatsabrechnungDatenRoh[] = [
  monatsabrechnung(1, BERICHT_V1, null),
  monatsabrechnung(1, BERICHT_V2, null),
  monatsabrechnung(1, BERICHT_V3, null),
  DATEN_MONAT_V4,
  DATEN_MONAT_V5,
]
/**
 * Alle Faelle der Fassung 5. DATEN_MONAT_FASSUNGEN nimmt nur den ersten mit;
 * wer ueber alle Blaetter prueft (null, NaN, undefined, Gedankenstrich, PDF),
 * nimmt diese Liste dazu.
 */
export const DATEN_MONAT_V5_FAELLE: readonly MonatsabrechnungDatenRoh[] = [
  DATEN_MONAT_V5,
  DATEN_MONAT_V5_ABWEICHUNG,
  DATEN_MONAT_V5_OHNE_EINKAUF,
]

export const MAIL_MONAT = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0002',
  anlass: 'monatsabrechnung',
  adresse: 'verwalter@example.org',
  versuch: 1,
  daten: DATEN_MONAT,
} satisfies AbgeholteMail

export const DATEN_TEST = { test: { angelegt_am: '2026-11-27T22:10:00Z' } } satisfies TestDatenRoh

export const MAIL_TEST = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0003',
  anlass: 'test',
  adresse: 'admin@example.org',
  versuch: 1,
  daten: DATEN_TEST,
} satisfies AbgeholteMail

// ---------------------------------------------------------------------------
// Code-Mails (Spezifikation 3.66), Form wie private.mail_daten in
// 20261202100000_ruecksetzung_mail_ausgang.sql
// ---------------------------------------------------------------------------

/** Ein Code, wie passwort_ruecksetzung ihn haelt: acht Ziffern. */
export const CODE = '12345678'
/** Gilt bis 14:30 in Berlin (Winterzeit, UTC+1). */
export const CODE_GUELTIG_BIS = '2026-12-02T13:30:00+00:00'
export const ANMELDENAME = 'anna'
/** Ein Anmeldename, der selbst eine Adresse ist (Konten mit echter Anmeldeadresse). */
export const ANMELDENAME_ADRESSE = 'anna.admin@example.org'
/** 64 Hexzeichen, klein, wie private.adresse_bestaetigung.schluessel. */
export const SCHLUESSEL = '0123456789abcdef'.repeat(4)

export const DATEN_STARTCODE = {
  code: { code: CODE, gueltig_bis: CODE_GUELTIG_BIS },
} satisfies StartcodeDatenRoh

export const MAIL_STARTCODE = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0004',
  anlass: 'startcode',
  adresse: 'neu@example.org',
  versuch: 1,
  daten: DATEN_STARTCODE,
} satisfies AbgeholteMail

export const DATEN_RUECKSETZCODE = {
  code: { code: CODE, gueltig_bis: CODE_GUELTIG_BIS, anmeldename: ANMELDENAME },
} satisfies RuecksetzcodeDatenRoh

export const MAIL_RUECKSETZCODE = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0005',
  anlass: 'ruecksetzcode',
  adresse: 'anna@example.org',
  versuch: 1,
  daten: DATEN_RUECKSETZCODE,
} satisfies AbgeholteMail

/** Gilt bis zum 09.12.2026, 14:30 in Berlin. */
export const DATEN_ADRESSE_BESTAETIGEN = {
  bestaetigung: { schluessel: SCHLUESSEL, gueltig_bis: '2026-12-09T13:30:00+00:00' },
} satisfies BestaetigungDatenRoh

export const MAIL_ADRESSE_BESTAETIGEN = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0006',
  anlass: 'adresse_bestaetigen',
  adresse: 'anna@example.org',
  versuch: 1,
  daten: DATEN_ADRESSE_BESTAETIGEN,
} satisfies AbgeholteMail

/** Eingereiht am 02.12.2026 um 14:00 in Berlin. */
export const DATEN_PASSWORT_GEAENDERT = {
  hinweis: { am: '2026-12-02T13:00:00+00:00', anmeldename: ANMELDENAME },
} satisfies HinweisDatenRoh

export const MAIL_PASSWORT_GEAENDERT = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0007',
  anlass: 'passwort_geaendert',
  adresse: 'anna@example.org',
  versuch: 1,
  daten: DATEN_PASSWORT_GEAENDERT,
} satisfies AbgeholteMail

/**
 * Der Anmeldename ist hier eine Adresse: So bedeutet die Pruefung „nennt
 * keine Adresse“ etwas, denn die neue Adresse liefert mail_daten gar nicht.
 */
export const DATEN_ADRESSE_GEAENDERT = {
  hinweis: { am: '2026-12-02T13:00:00+00:00', anmeldename: ANMELDENAME_ADRESSE },
} satisfies HinweisDatenRoh

export const MAIL_ADRESSE_GEAENDERT = {
  id: '7d1f3a52-0c55-4b8e-a3a1-9a1b2c3d0008',
  anlass: 'adresse_geaendert',
  // Die alte Adresse: Diese Mailart behaelt die beim Einreihen festgehaltene.
  adresse: 'alt@example.org',
  versuch: 1,
  daten: DATEN_ADRESSE_GEAENDERT,
} satisfies AbgeholteMail

/** Alle fuenf Code-Mails, fuer Pruefungen ueber alle. */
export const CODE_MAILS: readonly AbgeholteMail[] = [
  MAIL_STARTCODE, MAIL_RUECKSETZCODE, MAIL_ADRESSE_BESTAETIGEN, MAIL_PASSWORT_GEAENDERT, MAIL_ADRESSE_GEAENDERT,
]
