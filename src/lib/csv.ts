/**
 * CSV-Ausgabe fuer den Export (F-63, F-66).
 *
 * Zielprogramm ist deutsches Excel, ohne dass die Datei fuer andere Parser
 * unbrauchbar wird. Daraus folgen vier Festlegungen, von denen jede aus einem
 * konkreten Fehlverhalten stammt:
 *
 * - **Semikolon** als Trenner. Bei Komma legt deutsches Excel die gesamte Zeile
 *   in eine einzige Zelle, weil das Komma dort das Dezimalzeichen ist.
 * - **UTF-8 mit BOM.** Ohne BOM liest Excel die Datei als Windows-1252, und aus
 *   "Koelsch" mit Umlaut wird "KÃ¶lsch".
 * - **CRLF** als Zeilenende.
 * - **Kein `sep=;`-Vorspann.** Er hilft nur Excel und beschert jedem anderen
 *   Parser eine Muellzeile, die als Datensatz ankommt.
 *
 * Der wichtigste Punkt ist aber der Schutz vor Formelinjektion: Eine Zelle, die
 * mit `=`, `+`, `-` oder `@` beginnt, fuehrt Excel beim Oeffnen als Formel aus.
 * Ein Artikel darf "=1+1" heissen. Deshalb bekommt solcher **Text** einen
 * Apostroph vorangestellt — sichtbar in der Zelle, aber harmlos.
 *
 * Damit dieser Schutz nicht die Zahlen zerstoert (ein Gegenbon ueber -5,00 €
 * beginnt mit einem Minus), sind Zahlen ein eigener Zellentyp. Sie durchlaufen
 * den Schutz nicht — und `zahl()` prueft im Gegenzug, dass wirklich eine Zahl
 * darin steht, sonst waere es die Hintertuer um den Schutz herum.
 */

const BOM = '\uFEFF'
const TRENNER = ';'
const ZEILENENDE = '\r\n'

/** Zeichen, mit denen eine Tabellenkalkulation eine Formel beginnen laesst. */
const FORMELBEGINN = /^[=+\-@\t\r]/

/** So sieht eine Dezimalzahl deutscher Schreibweise aus — mehr ist nicht erlaubt. */
const DEZIMALZAHL = /^-?\d+(,\d+)?$/

/** Eine Zelle, die als Zahl und nicht als Text in die Datei geht. */
export interface CsvZahl {
  readonly dezimal: string
}

export type CsvZelle = string | number | CsvZahl | null | undefined

/**
 * Erklaert eine formatierte Dezimalzahl zur Zahlenzelle, z. B.
 * `zahl(centAlsDezimal(-500))`.
 *
 * Die Pruefung ist kein Luxus: Ohne sie waere `zahl('=1+1')` der Weg, eine
 * Formel am Schutz vorbei in die Datei zu bekommen.
 */
export function zahl(dezimal: string): CsvZahl {
  if (dezimal !== '' && !DEZIMALZAHL.test(dezimal)) {
    throw new Error(`Keine Zahl in deutscher Schreibweise: ${JSON.stringify(dezimal)}`)
  }
  return { dezimal }
}

function istCsvZahl(wert: CsvZelle): wert is CsvZahl {
  return typeof wert === 'object' && wert !== null && 'dezimal' in wert
}

/** Setzt den Apostroph vor Text, den Excel sonst als Formel ausfuehrte. */
function entschaerfe(text: string): string {
  return FORMELBEGINN.test(text) ? `'${text}` : text
}

/**
 * Anfuehrungszeichen nur, wo sie noetig sind. Fuehrende und abschliessende
 * Leerzeichen zaehlen dazu: Ein Artikelname mit Leerzeichen am Ende ist ein
 * Pflegefehler, den man im Export sehen soll, statt ihn wegzuputzen.
 */
function maskiere(text: string): string {
  const brauchtAnfuehrung =
    text.includes(TRENNER) ||
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r') ||
    text.trim() !== text

  return brauchtAnfuehrung ? `"${text.replaceAll('"', '""')}"` : text
}

function zelle(wert: CsvZelle): string {
  if (wert === null || wert === undefined) return ''
  if (istCsvZahl(wert)) return wert.dezimal

  if (typeof wert === 'number') {
    // Nur ganze Zahlen (Mengen, Anzahlen). Waere 7.5 erlaubt, waere
    // `betrag_cent / 100` in einer Exportfunktion der naheliegende Griff — und
    // genau den verbietet N-06.
    if (!Number.isInteger(wert)) {
      throw new Error(
        `Nur ganze Zahlen sind als Zellwert erlaubt, nicht ${wert}. ` +
          'Betraege und gebrochene Werte formatiert uebergeben, z. B. zahl(centAlsDezimal(...)).',
      )
    }
    return String(wert)
  }

  return maskiere(entschaerfe(wert))
}

function zeile(werte: readonly CsvZelle[]): string {
  return werte.map(zelle).join(TRENNER)
}

/**
 * Baut die vollstaendige Datei. Der Kopf ist Pflicht — eine Auswertung ohne
 * Zeilen ergibt eine Datei mit Kopf, keine leere Datei, die wie ein
 * fehlgeschlagener Export aussieht.
 */
export function csvErzeugen(
  kopf: readonly string[],
  zeilen: readonly (readonly CsvZelle[])[],
): string {
  for (const [nummer, werte] of zeilen.entries()) {
    if (werte.length !== kopf.length) {
      // Eine zu kurze oder zu lange Zeile verschoebe stillschweigend jede
      // folgende Spalte — der Betrag stuende unter "Menge" und niemand sieht es.
      throw new Error(
        `Zeile ${nummer + 1} hat ${werte.length} Spalten, der Kopf ${kopf.length}.`,
      )
    }
  }

  return BOM + [zeile(kopf), ...zeilen.map(zeile)].map((z) => z + ZEILENENDE).join('')
}
