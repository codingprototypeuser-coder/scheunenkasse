import { parseEuroZuCent } from '../lib/money'

/**
 * Der Leser des Geldfeldes samt seinem Satz — die Logik neben der Komponente,
 * nicht in ihr.
 *
 * WARUM EINE EIGENE DATEI: .oxlintrc.json schaltet react/only-export-components
 * mit allowConstantExport ein. Eine Konstante neben der Komponente ist damit
 * erlaubt, eine FUNKTION nicht — `export function leseGeldfeld` in Geldfeld.tsx
 * kostete eine Warnung ("Fast refresh only works when a file only exports
 * components").
 *
 * WARUM SIE „geldwert“ HEISST UND NICHT „geldfeld“ (Ruling R155): Ein
 * Dateipaar, das sich nur in der Gross-/Kleinschreibung unterscheidet, ist auf
 * dem case-insensitiven Dateisystem von macOS nicht aufloesbar — `geldfeld.ts`
 * neben `Geldfeld.tsx` bricht mit TS1149 ("File name differs from already
 * included file name only in casing"), und die Komponentendatei importierte
 * sich selbst. Das Hausmuster ist dasselbe: sitzungKontext.ts neben
 * SessionProvider.tsx.
 *
 * WARUM DER SATZ HIER WOHNT UND NICHT IN src/kasse/saetze.ts (Ruling R158): Er
 * gehoert einem wiederverwendbaren Baustein mit zwei Aufrufern (Artikelmaske
 * und Bezahlen-Dialog), nicht der Kasse. Ein Umzug nach src/kasse/ waere ein
 * Import von components/ nach kasse/ und damit ein Schichtungsbruch.
 */

/** Der Satz bei unlesbarer Eingabe in einem Geldfeld, wortgleich in beiden. */
export const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'

/**
 * Das Ergebnis eines Geldfeldes. Drei Faelle, nicht zwei — und genau deshalb
 * kein blosses `number | null`:
 *   - LEER  -> { ok: true, cent: null }: "keinen Preisstand anhaengen" bzw.
 *     "Einstandspreis unbekannt". Ausdruecklich NICHT 0; die 0 ist ein Preis
 *     (das Freigetraenk fuer Helfer, F-62).
 *   - LESBAR -> { ok: true, cent }
 *   - UNLESBAR -> { ok: false }: parseEuroZuCent liefert null sowohl bei
 *     Buchstabensalat als auch bei einem Betrag ueber MAX_CENT. Wuerde das
 *     mit dem leeren Feld zusammenfallen, ginge eine vertippte Eingabe still
 *     als "kein Preis" durch.
 */
export type Geldwert = { ok: true; cent: number | null } | { ok: false }

export function leseGeldfeld(text: string): Geldwert {
  const roh = text.trim()
  if (roh === '') return { ok: true, cent: null }

  const cent = parseEuroZuCent(roh)
  return cent === null ? { ok: false } : { ok: true, cent }
}
