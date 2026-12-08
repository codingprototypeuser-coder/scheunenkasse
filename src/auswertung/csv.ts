// CSV-Abbildungen der Auswertungen und des Monatsabschlusses (F-63, F-66).
//
// Hier entsteht die Tabelle, in src/lib/csv.ts die Datei: Spaltenwahl,
// Beschriftung und Reihenfolge sind Aussagen ueber die Domaene und gehoeren
// in ihr Modul; Trenner, BOM und Formelschutz sind Sache der Bibliothek.
//
// Betraege gehen ausschliesslich als zahl(centAlsDezimal(...)) in die Datei —
// nie als Division im Export (N-06, CLAUDE.md). null bleibt eine leere Zelle.
import { csvErzeugen, zahl } from '../lib/csv'
import type { CsvZelle } from '../lib/csv'
import { centAlsDezimal } from '../lib/money'
import { formatiereDatum, formatiereZeitpunkt } from '../lib/datetime'
import { artikelName, merkmaleText } from '../lib/artikelname'
import { FEIER_MARKE, PAUSCHALEN_TITEL } from '../lib/bargeldtext'
import { BEZAHLQUELLE_NAME } from '../lib/bezahlquelle'
import {
  EINKAUF_NICHT_EINGETRAGEN, EINKAUF_TRESOR_TITEL, EINKAUF_UNBEKANNT, EINKAUF_UNVOLLSTAENDIG, einkaeufeAbFassung5,
  einkaufBezahltAusText, einkaufMitBezahltAus, einkaufOhneBezahltAusKurz, einkaufTresorZeigen,
} from '../lib/monatsbericht'
import type { MonatsberichtEinkaufSummen, MonatsberichtEinkaufZeileV5 } from '../lib/monatsbericht'
import { berichtHinweise } from './hinweise'
import type {
  Wochenuebersicht, WochenAbend, AuswertungArtikelGesamt, AuswertungArtikelZeile, Gegenzeichnungsanteil, Monatsabschluss,
  MonatsberichtKassenabschlussZeile, VerspaeteterBon,
} from './typen'

// Spaltenkopf der Verdienstspalte in allen Tabellen dieser Datei.
const VERDIENST = 'Verdienst (Verkauf minus Einkauf)'

// Die Gegenstuecke zu EINKAUF_TRESOR_TITEL und zum Satz „Als „Entnommen ·
// Einkauf“ gebucht“ (Spez 3.80). Nur die CSV-Datei fuehrt den Kassenanteil als
// eigene Gesamtzeile; Bildschirm und Mail sagen ihn im Satz „Davon aus der
// Kasse …“.
const EINKAUF_KASSE_TITEL = 'Für Einkäufe aus der Kasse bezahlt'
const ENTNOMMEN_EINKAUF = 'Entnommen · Einkauf'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

function jaNein(wert: boolean): string {
  return wert ? 'ja' : 'nein'
}

/** Das Merkmal neben einer leeren Betragszelle; bei einem bekannten Betrag keins. */
function luecke(cent: number | null, merkmal: string): string | null {
  return cent === null ? merkmal : null
}

/**
 * Die Merkmale der Kassen- und der Tresorzeile: „unbekannt“ fuer eine leere
 * Zelle und, solange Einkaeufe ohne „Bezahlt aus“ dabei sind, deren Zahl in
 * Kurzform (einkaufOhneBezahltAusKurz, etwa „1 Einkauf ohne „Bezahlt aus““),
 * beide verbunden mit „, “. Ein Merkmal und kein Satz, deshalb ohne Punkt.
 * Sonst stuende eine Teilsumme ohne Kennzeichen neben „Entnommen · Einkauf“,
 * und genau diesen Vergleich verweigert die Seite dann.
 */
function topfMerkmal(cent: number | null, s: MonatsberichtEinkaufSummen): string | null {
  const ohneQuelle = s.ohneBezahltAus > 0 ? einkaufOhneBezahltAusKurz(s.ohneBezahltAus) : null
  const merkmale = [luecke(cent, EINKAUF_UNBEKANNT), ohneQuelle].filter((m) => m !== null)
  return merkmale.length === 0 ? null : merkmale.join(', ')
}

/**
 * Ein Einkauf ab Fassung 5 (Spez 3.80): je Betrag eine Zeile wie die
 * Abrechnungen, `Zusatz` nennt den Betrag mit dem Spaltenwort der Seite
 * (MONAT_KOPF_EINKAEUFE_V5). Einkaufstag und Geschaeft stehen deshalb beide in
 * `Bezeichnung`, wie bei den Abrechnungen der Zeitraum.
 *
 * Eine leere Betragszelle traegt immer ihr Wort von der Seite als Merkmal,
 * mit dem Gegenstand davor wie „Verdienst unvollständig“: Pfand und Leergut
 * „nicht eingetragen“, Bezahlt „unbekannt“. Ein Pfand mit Luecke steht mit
 * seiner bekannten Teilsumme da und „Pfand unvollständig“ daneben. „Bezahlt
 * aus“ ist kein Betrag und geht als Merkmal an die Zeile „Bezahlt“.
 *
 * Die Zeile kommt aus der Weiche einkaeufeAbFassung5 und traegt deshalb laut
 * Typ ihre Betraege; fehlen sie einer Zeile, schreibt die Datei die alte Form.
 */
function einkaufZeilen(w: MonatsberichtEinkaufZeileV5): CsvZelle[][] {
  const b = w.betraege
  const bezeichnung = `${formatiereDatum(w.lieferdatum)}, ${w.lieferantBezeichnung}`
  const zeilen: CsvZelle[][] = [['Einkäufe', bezeichnung, 'Warenwert', null, betrag(w.summeCent), null, null]]

  const pfandMerkmal =
    b.pfandCent === null ? `Pfand ${EINKAUF_NICHT_EINGETRAGEN}` : b.pfandUnvollstaendig ? `Pfand ${EINKAUF_UNVOLLSTAENDIG}` : null
  const bezahltMerkmal = [luecke(b.bezahltCent, `Bezahlt ${EINKAUF_UNBEKANNT}`), `Bezahlt aus: ${einkaufBezahltAusText(b)}`]
    .filter((m) => m !== null)
    .join(', ')
  zeilen.push(
    ['Einkäufe', bezeichnung, 'Pfand', null, betrag(b.pfandCent), null, pfandMerkmal],
    ['Einkäufe', bezeichnung, 'Leergut', null, betrag(b.leergutCent), null, luecke(b.leergutCent, `Leergut ${EINKAUF_NICHT_EINGETRAGEN}`)],
    ['Einkäufe', bezeichnung, 'Bezahlt', null, betrag(b.bezahltCent), null, bezahltMerkmal],
  )
  return zeilen
}

/**
 * Die Gesamtzeilen der Einkaeufe ab Fassung 5, direkt unter den Einkaeufen.
 * Drei Zustaende je Zelle: ein Betrag (auch 0,00, wenn es keinen Einkauf
 * gab, wie die Pauschalen ab Fassung 4), eine Summe mit Luecke (leer und
 * „Pfand unvollständig“ bzw. „Leergut unvollständig“) und ein unbekanntes
 * Bezahlt (leer und „Bezahlt unbekannt“).
 *
 * Der Kassenanteil nur nach einkaufMitBezahltAus, derselben Regel wie
 * „Davon aus der Kasse …“ und die Tresorzeile: einkauf_summen liefert ohne
 * jedes „Bezahlt aus“ 0 statt null, und 0,00 behauptete, aus der Kasse sei
 * nichts bezahlt worden. Fehlt bei einem Teil der Einkaeufe „Bezahlt aus“,
 * sagt das Merkmal es (topfMerkmal). „Entnommen · Einkauf“ steht, sobald der
 * Bericht ihn kennt, auch mit 0,00.
 */
function einkaufSummenZeilen(s: MonatsberichtEinkaufSummen, entnommenCent: number | null): CsvZelle[][] {
  const zeilen: CsvZelle[][] = [
    ['Gesamt', 'Einkäufe', 'Warenwert', null, betrag(s.wareCent), null, null],
    ['Gesamt', 'Einkäufe', 'Pfand', null, betrag(s.pfandCent), null, luecke(s.pfandCent, `Pfand ${EINKAUF_UNVOLLSTAENDIG}`)],
    ['Gesamt', 'Einkäufe', 'Leergut', null, betrag(s.leergutCent), null, luecke(s.leergutCent, `Leergut ${EINKAUF_UNVOLLSTAENDIG}`)],
    ['Gesamt', 'Einkäufe', 'Bezahlt', null, betrag(s.bezahltCent), null, luecke(s.bezahltCent, `Bezahlt ${EINKAUF_UNBEKANNT}`)],
  ]
  if (einkaufMitBezahltAus(s)) {
    zeilen.push(['Gesamt', EINKAUF_KASSE_TITEL, null, null, betrag(s.bezahltKasseCent), null, topfMerkmal(s.bezahltKasseCent, s)])
  }
  if (entnommenCent !== null) zeilen.push(['Gesamt', ENTNOMMEN_EINKAUF, null, null, betrag(entnommenCent), null, null])
  return zeilen
}

export function umsatzJePreislisteCsv(zeilen: AuswertungArtikelZeile[]): string {
  return csvErzeugen(
    ['Getränk', 'Größe', 'Preisliste', 'Menge (Stück)', 'Umsatz', VERDIENST, 'Verdienst unvollständig'],
    zeilen.map((z) => [
      z.artikelBezeichnung, z.artikelGroesse, z.preislisteBezeichnung, z.menge,
      betrag(z.umsatzCent), betrag(z.rohertragCent), jaNein(z.rohertragUnvollstaendig),
    ]),
  )
}

export function ranglisteCsv(zeilen: AuswertungArtikelGesamt[]): string {
  return csvErzeugen(
    ['Getränk', 'Größe', 'Menge (Stück)', 'Umsatz', VERDIENST, 'Verdienst unvollständig'],
    zeilen.map((z) => [
      z.artikelBezeichnung, z.artikelGroesse, z.menge,
      betrag(z.umsatzCent), betrag(z.rohertragCent), jaNein(z.rohertragUnvollstaendig),
    ]),
  )
}

export function gegenzeichnungCsv(anteil: Gegenzeichnungsanteil): string {
  // Ganzzahlige Rechnung wie auf der Seite (Ruling R37); 0 von 0 ist 0, nicht NaN.
  const prozent =
    anteil.anzahlGesamt === 0 ? 0 : Math.round((anteil.anzahlGegengezeichnet * 100) / anteil.anzahlGesamt)
  return csvErzeugen(
    ['Abrechnungen', 'Mit zweiter Person', 'Anteil in Prozent'],
    [[anteil.anzahlGesamt, anteil.anzahlGegengezeichnet, prozent]],
  )
}

export function verspaeteteBonsCsv(bons: VerspaeteterBon[]): string {
  return csvErzeugen(
    ['Bon', 'Jahr', 'Person', 'Kassiert', 'Empfangen', 'Verzug in Minuten', 'Nachträglich'],
    bons.map((b) => [
      b.nummer, b.jahr, b.anzeigename, formatiereZeitpunkt(b.kassiertAm), formatiereZeitpunkt(b.empfangenAm),
      b.verzugMinuten, jaNein(b.nachtraeglich),
    ]),
  )
}

/**
 * Der Monatsabschluss als EINE lange Tabelle: `Abschnitt` sagt, wozu die
 * Zeile gehoert, die uebrigen Spalten sind je Abschnitt so belegt, wie es die
 * Sache hergibt. Eine Datei je Knopf — mehrere Koepfe in einer CSV-Datei
 * kann kein Programm lesen. Gerendert wird AUSSCHLIESSLICH aus bericht_daten
 * (F-67), nie aus einer Live-Berechnung.
 *
 * `anlassText` kommt vom Aufrufer wie bei wochenAbendeCsv (Schichtung): das
 * Anlassmerkmal einer Abrechnung, leer fuer keins (anlassMerkmal in
 * src/abschluss/anlass.ts).
 *
 * EINKAEUFE AB FASSUNG 5 (Spez 3.80): Die Tabelle behaelt ihre sieben
 * Spalten, denn eine breitere aenderte den Kopf jedes Abschnitts und jede
 * alte Datei. Jeder Einkauf bekommt stattdessen vier Zeilen (Warenwert,
 * Pfand, Leergut, Bezahlt; einkaufZeilen), darunter die Gesamtzeilen
 * (einkaufSummenZeilen) und unter „Insgesamt in den Tresor“ die Zeile
 * EINKAUF_TRESOR_TITEL. Bis Fassung 4, und bei einer Fassung 5 ohne lesbare
 * Summen oder mit einer Zeile ohne Betraege (einkaeufeAbFassung5 null), bleibt
 * es bei einer Zeile je Einkauf (Geschaeft, Datum, Summe), ohne Gesamt- und
 * ohne Tresorzeile der Einkaeufe.
 */
export function monatsabschlussCsv(
  abschluss: Monatsabschluss,
  anlassText: (k: MonatsberichtKassenabschlussZeile) => string,
): string {
  const b = abschluss.berichtDaten
  const zeilen: CsvZelle[][] = []

  zeilen.push(['Gesamt', 'Umsatz gesamt', null, null, betrag(b.umsatzGesamtCent), betrag(b.rohertragGesamtCent),
               b.rohertragGesamtUnvollstaendig ? 'Verdienst unvollständig' : null])

  for (const z of b.umsatzArtikel) {
    zeilen.push(['Umsatz je Preisliste', artikelName(z.artikelBezeichnung, z.artikelGroesse), z.preislisteBezeichnung, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Verdienst unvollständig' : null])
  }
  for (const z of b.ranglisteArtikel) {
    zeilen.push(['Rangliste je Getränk', artikelName(z.artikelBezeichnung, z.artikelGroesse), null, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Verdienst unvollständig' : null])
  }
  // Die Weiche ist einkaeufeAbFassung5, nicht die Fassung (Spez 3.80), an jeder
  // Stelle dieselbe: Eine Fassung 5 ohne lesbare Summen oder mit einer Zeile
  // ohne Betraege schreibt die alte Zeile, Fassung 1 bis 4 bleibt Zeichen fuer
  // Zeichen, und einem Bericht alter Form darf der Schluessel ganz fehlen.
  const v5 = einkaeufeAbFassung5(b)
  if (v5 === null) {
    for (const w of b.wareneingaenge) {
      zeilen.push(['Einkäufe', w.lieferantBezeichnung, formatiereDatum(w.lieferdatum), null, betrag(w.summeCent), null, null])
    }
  } else {
    for (const w of v5.zeilen) zeilen.push(...einkaufZeilen(w))
    zeilen.push(...einkaufSummenZeilen(v5.summen, b.entnahmenEinkaufCent ?? null))
  }
  for (const k of b.kassenabschluesse) {
    const zeitraum = `${formatiereZeitpunkt(k.zeitraumVon)} bis ${formatiereZeitpunkt(k.zeitraumBis)}`
    const merkmale = merkmaleText(k, anlassText(k))
    for (const [zusatz, cent] of [['Erwartet', k.sollCent], ['Gezählt', k.istCent], ['Unterschied', k.differenzCent], ['In den Tresor', k.uebergabeCent]] as const) {
      zeilen.push(['Abrechnungen', zeitraum, zusatz, null, betrag(cent), null, merkmale === '' ? null : merkmale])
    }
  }
  // Die Zwischenuebergaben je Zeile, bevor die Summen kommen. Ein Bericht der
  // Fassung 1 fuehrt keine — die Schleife laeuft dann gar nicht, und die beiden
  // Teilsummen darunter bleiben trotzdem richtig (siehe die Versionsweiche in
  // src/data/auswertung.ts).
  for (const u of b.zwischenuebergaben) {
    zeilen.push([
      'Zwischendurch in den Tresor',
      formatiereZeitpunkt(u.uebergebenAm),
      u.person,
      null,
      betrag(u.betragCent),
      null,
      [u.nachtraeglich ? 'nachgetragen' : null, u.kommentar].filter((s) => s !== null).join(', ') ||
        null,
    ])
  }
  // Die Pauschalen (Spez 3.52) erst ab Fassung 4, dann aber auch mit der
  // Summe 0: Bis Fassung 3 gab es keine, und eine Null behauptete, man habe
  // nachgesehen. Das Datum der Feier steht bei den Merkmalen, weil die Zeile
  // nach der Buchungszeit zaehlt.
  if (b.pauschaleSummeCent !== null) {
    for (const p of b.pauschalen) {
      zeilen.push([
        PAUSCHALEN_TITEL,
        formatiereZeitpunkt(p.gebuchtAm),
        p.person,
        null,
        betrag(p.betragCent),
        null,
        [`${FEIER_MARKE} ${formatiereZeitpunkt(p.feierAm)}`, p.kommentar].filter((s) => s !== null).join(', '),
      ])
    }
    zeilen.push(['Gesamt', PAUSCHALEN_TITEL, null, null, betrag(b.pauschaleSummeCent), null, null])
  }
  zeilen.push(['Gesamt', 'Bei der Abrechnung in den Tresor', null, null, betrag(b.uebergabeAbschlussCent), null, null])
  zeilen.push(['Gesamt', 'Zwischendurch in den Tresor', null, null, betrag(b.uebergabeZwischenCent), null, null])
  zeilen.push(['Gesamt', 'Insgesamt in den Tresor', null, null, betrag(b.uebergabeSummeCent), null, null])
  // Direkt darunter wie auf der Seite: Geld, das fuer Einkaeufe aus dem Tresor
  // HERAUS ging, kein Teil der Zeile darueber. Dieselbe Weiche wie die
  // Einkaeufe und dieselbe Regel wie der Kassenanteil dort.
  if (v5 !== null && einkaufTresorZeigen(v5.summen)) {
    zeilen.push(['Gesamt', EINKAUF_TRESOR_TITEL, null, null, betrag(v5.summen.bezahltTresorCent), null,
                 topfMerkmal(v5.summen.bezahltTresorCent, v5.summen)])
  }
  for (const v of b.bestandsveraenderung) {
    zeilen.push(['Bestandsveränderung', v.artikelBezeichnung, null, v.mengeVeraendert, null, null, null])
  }
  for (const satz of berichtHinweise(b)) {
    zeilen.push(['Hinweise', satz, null, null, null, null, null])
  }

  return csvErzeugen(['Abschnitt', 'Bezeichnung', 'Zusatz', 'Menge', 'Betrag', VERDIENST, 'Merkmale'], zeilen)
}

/**
 * `anlassText` kommt vom Aufrufer: Der Bildschirmtext einer Anlassart liegt in
 * src/abschluss/, und dieses Modul darf es nicht importieren (Schichtung).
 */
export function wochenAbendeCsv(daten: Wochenuebersicht, anlassText: (abend: WochenAbend) => string): string {
  return csvErzeugen(
    ['Tag', 'Wofür?', 'Gezählt von', 'Erwartet', 'Gezählt', 'Unterschied', 'In den Tresor', 'Korrigiert'],
    daten.abende.map((a) => [
      formatiereDatum(a.abendtag),
      anlassText(a),
      a.gezaehltVon,
      betrag(a.sollCent), betrag(a.istCent), betrag(a.differenzCent), betrag(a.uebergabeCent),
      jaNein(a.korrigiert),
    ]),
  )
}

/**
 * Die Einkaeufe der Woche (Spez 3.79): Warenwert, Pfand, Leergut, Bezahlt und
 * woher das Geld kam. Was nicht eingetragen oder nicht ausrechenbar ist, bleibt
 * eine leere Zelle wie ueberall in dieser Datei.
 *
 * EIN UNVOLLSTAENDIGES PFAND (an einer Position fehlt es) geht wie der
 * Verdienst oben mit seiner bekannten Teilsumme hinaus und mit „ja“ in der
 * Spalte „Pfand unvollständig“ direkt dahinter; leer ist die Pfandzelle nur,
 * wenn an keiner Position ein Pfand steht. So bleibt eine Teilsumme von
 * „nicht eingetragen“ unterscheidbar, und niemand zaehlt sie als ganzes Pfand
 * zusammen. Die Seite nennt dieselbe Teilsumme „<Betrag>, unvollständig“.
 */
export function wochenEinkaeufeCsv(daten: Wochenuebersicht): string {
  return csvErzeugen(
    ['Einkaufstag', 'Geschäft', 'Warenwert', 'Pfand', 'Pfand unvollständig', 'Leergut', 'Bezahlt', 'Bezahlt aus'],
    daten.einkaeufe.map((e) => [
      formatiereDatum(e.lieferdatum),
      e.lieferant,
      betrag(e.summeCent),
      betrag(e.pfandCent),
      jaNein(e.pfandUnvollstaendig),
      betrag(e.leergutCent),
      betrag(e.bezahltCent),
      e.bezahltAus === null ? null : BEZAHLQUELLE_NAME[e.bezahltAus],
    ]),
  )
}
