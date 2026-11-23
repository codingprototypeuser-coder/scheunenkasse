// CSV-Abbildung des Inventurberichts (F-66). Spaltenwahl hier, Datei in
// src/lib/csv.ts. Nicht gezaehlte Zeilen bleiben leer, nie 0 (F-65).
import { csvErzeugen, zahl } from '../lib/csv'
import type { CsvZelle } from '../lib/csv'
import { centAlsDezimal } from '../lib/money'
import type { InventurBericht } from './typen'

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
