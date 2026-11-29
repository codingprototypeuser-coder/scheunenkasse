// CSV-Abbildung des Inventurberichts (F-66) und des Inventurvergleichs.
// Spaltenwahl hier, Datei in src/lib/csv.ts. Nicht gezaehlte Zeilen bleiben
// leer, nie 0 (F-65).
import { csvErzeugen, zahl } from '../lib/csv'
import type { CsvZelle } from '../lib/csv'
import { centAlsDezimal } from '../lib/money'
import type { InventurBericht, InventurVergleich } from './typen'

function betrag(cent: number | null): CsvZelle {
  return cent === null ? null : zahl(centAlsDezimal(cent))
}

export function inventurBerichtCsv(bericht: InventurBericht): string {
  return csvErzeugen(
    ['Getränk', 'Größe', 'Gruppe', 'Wurde gezählt', 'Erwartet', 'Gezählt', 'Unterschied', 'Einkaufspreis je Flasche', 'Unterschied in Euro'],
    bericht.positionen.map((p) => [
      p.bezeichnung, p.groesse, p.kategorieName, p.gezaehlt ? 'ja' : 'nein',
      p.sollMenge, p.istMenge, p.differenz, betrag(p.einkaufspreisCent), betrag(p.differenzCent),
    ]),
  )
}

/**
 * Der Inventurvergleich mit allen Spalten der Rechnung (Entwurf 2026-11-29).
 * Ein Wert, den die Datenbank als null liefert (in B nicht gezaehlt, Preis
 * fehlt, Zeitversatz), bleibt leer. „Anfang gezählt“ sagt, ob der Anfang
 * gezaehlt oder errechnet ist. Die Koepfe sind die Beschriftungen der Seite
 * (Vergleichstabelle.tsx; F-65, Ergaenzung 3.0: CSV-Kopf = Bildschirmwort).
 */
export function inventurVergleichCsv(v: InventurVergleich): string {
  return csvErzeugen(
    [
      'Getränk', 'Größe', 'Gruppe', 'Anfang', 'Anfang gezählt', 'Eingekauft', 'Verkauft', 'Bruch', 'Nachgezählt',
      'Zwischeninventuren', 'Erwartet', 'Gezählt', 'Fehlt', 'Zeitversatz', 'Ungeklärt', 'Verbrauch', 'Verkauft in Euro',
      'Eingekauft in Euro', 'Einkaufspreis je Flasche', 'Normaler Preis je Flasche', 'Bruch zum Einkaufspreis',
      'Bruch zum normalen Preis', 'Ungeklärt zum Einkaufspreis', 'Ungeklärt zum normalen Preis',
      'Verbrauch zum normalen Preis',
    ],
    v.zeilen.map((z) => [
      z.bezeichnung, z.groesse, z.kategorieName, z.anfang, z.gezaehltA ? 'ja' : 'nein', z.eingekauft, z.verkauft,
      z.bruch, z.nachgezaehlt, z.zwischeninventuren, z.sollB, z.istB, z.fehltB, z.zeitversatz, z.ungeklaert,
      z.verbrauch, betrag(z.verkauftCent), betrag(z.eingekauftCent), betrag(z.ekCent), betrag(z.vkCent),
      betrag(z.bruchEkCent), betrag(z.bruchVkCent),
      betrag(z.ungeklaertEkCent), betrag(z.ungeklaertVkCent), betrag(z.verbrauchVkCent),
    ]),
  )
}
