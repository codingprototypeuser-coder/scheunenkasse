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
import { berichtHinweise } from './hinweise'
import type {
  Wochenuebersicht, WochenAbend, AuswertungArtikelGesamt, AuswertungArtikelZeile, Gegenzeichnungsanteil, Monatsabschluss,
  MonatsberichtKassenabschlussZeile, VerspaeteterBon,
} from './typen'

// Spaltenkopf der Verdienstspalte in allen Tabellen dieser Datei.
const VERDIENST = 'Verdienst (Verkauf minus Einkauf)'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

function jaNein(wert: boolean): string {
  return wert ? 'ja' : 'nein'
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
  for (const w of b.wareneingaenge) {
    zeilen.push(['Einkäufe', w.lieferantBezeichnung, formatiereDatum(w.lieferdatum), null, betrag(w.summeCent), null, null])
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
