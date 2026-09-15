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
import type {
  AuswertungArtikelGesamt, AuswertungArtikelZeile, Gegenzeichnungsanteil, Monatsabschluss, VerspaeteterBon,
} from './typen'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

function jaNein(wert: boolean): string {
  return wert ? 'ja' : 'nein'
}

/** „Pils 0,5 l" — dieselbe Form wie auf den Seiten. */
function artikelName(z: { artikelBezeichnung: string; artikelGroesse: string | null }): string {
  return z.artikelGroesse === null ? z.artikelBezeichnung : `${z.artikelBezeichnung} ${z.artikelGroesse}`
}

export function umsatzJePreislisteCsv(zeilen: AuswertungArtikelZeile[]): string {
  return csvErzeugen(
    ['Artikel', 'Größe', 'Preisliste', 'Menge', 'Umsatz', 'Rohertrag', 'Rohertrag unvollständig'],
    zeilen.map((z) => [
      z.artikelBezeichnung, z.artikelGroesse, z.preislisteBezeichnung, z.menge,
      betrag(z.umsatzCent), betrag(z.rohertragCent), jaNein(z.rohertragUnvollstaendig),
    ]),
  )
}

export function ranglisteCsv(zeilen: AuswertungArtikelGesamt[]): string {
  return csvErzeugen(
    ['Artikel', 'Größe', 'Menge', 'Umsatz', 'Rohertrag', 'Rohertrag unvollständig'],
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
    ['Kassenabschlüsse', 'Gegengezeichnet', 'Anteil in Prozent'],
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
 */
export function monatsabschlussCsv(abschluss: Monatsabschluss): string {
  const b = abschluss.berichtDaten
  const zeilen: CsvZelle[][] = []

  zeilen.push(['Gesamt', 'Umsatz gesamt', null, null, betrag(b.umsatzGesamtCent), betrag(b.rohertragGesamtCent),
               b.rohertragGesamtUnvollstaendig ? 'Rohertrag unvollständig' : null])

  for (const z of b.umsatzArtikel) {
    zeilen.push(['Umsatz je Preisliste', artikelName(z), z.preislisteBezeichnung, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Rohertrag unvollständig' : null])
  }
  for (const z of b.ranglisteArtikel) {
    zeilen.push(['Rangliste je Artikel', artikelName(z), null, z.menge,
                 betrag(z.umsatzCent), betrag(z.rohertragCent), z.rohertragUnvollstaendig ? 'Rohertrag unvollständig' : null])
  }
  for (const w of b.wareneingaenge) {
    zeilen.push(['Wareneingänge', w.lieferantBezeichnung, formatiereDatum(w.lieferdatum), null, betrag(w.summeCent), null, null])
  }
  for (const k of b.kassenabschluesse) {
    const zeitraum = `${formatiereZeitpunkt(k.zeitraumVon)} – ${formatiereZeitpunkt(k.zeitraumBis)}`
    const merkmale = [k.korrigiert ? 'korrigiert' : null, k.gegengezeichnet ? 'gegengezeichnet' : null]
      .filter((m) => m !== null).join(', ')
    for (const [zusatz, cent] of [['Soll', k.sollCent], ['Ist', k.istCent], ['Differenz', k.differenzCent], ['Übergabe', k.uebergabeCent]] as const) {
      zeilen.push(['Kassenabschlüsse', zeitraum, zusatz, null, betrag(cent), null, merkmale === '' ? null : merkmale])
    }
  }
  zeilen.push(['Gesamt', 'Summe der Tresorübergaben', null, null, betrag(b.uebergabeSummeCent), null, null])
  for (const v of b.bestandsveraenderung) {
    zeilen.push(['Bestandsveränderung', v.artikelBezeichnung, null, v.mengeVeraendert, null, null, null])
  }
  for (const satz of b.hinweise) {
    zeilen.push(['Hinweise', satz, null, null, null, null, null])
  }

  return csvErzeugen(['Abschnitt', 'Bezeichnung', 'Zusatz', 'Menge', 'Betrag', 'Rohertrag', 'Merkmale'], zeilen)
}
