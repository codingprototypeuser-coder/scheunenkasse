// Reine Hilfen fuer die Einheit einer Lieferposition: was an die Datenbank
// geht, was die Maske zeigt und welcher Satz die Bestandswirkung nennt.
import type { Einheit } from './typen'

/**
 * Der Wert fuer BuchenAuftrag: null = Kastengroesse des Getraenks (Schluessel
 * fehlt), sonst die Flaschen je gelieferter Einheit.
 *
 * Er folgt der SICHTBAREN Einheit und nicht der gespeicherten (Entscheidung
 * des Projektinhabers vom 26.11.2026, Endabnahme Minor 3): Wo die Maske
 * „Flaschen“ zeigt, geht 1 hinaus, auch in der Vorgabezeile eines Getraenks
 * mit Kastengroesse 1. Sonst buchte diese Zeile mit der Kastengroesse, die die
 * Datenbank beim Speichern liest; aendert jemand sie zwischen Laden und
 * Speichern, wuerden aus 6 Flaschen 6 Kaesten. Eine Regel fuer Anzeige und
 * Buchung, deshalb ueber sichtbareEinheit.
 */
export function gebindeGroesseFuer(einheit: Einheit, kastengroesse: number | null): number | null {
  if (einheit.art === 'packung') return einheit.groesse
  return sichtbareEinheit(einheit, kastengroesse) === 'flasche' ? 1 : null
}

/** Flaschen je Einheit fuer die Vorschau; null bei Packung ohne Groesse. */
export function flaschenJeEinheit(einheit: Einheit, kastengroesse: number): number | null {
  switch (einheit.art) {
    case 'kasten':
      return kastengroesse
    case 'flasche':
      return 1
    case 'packung':
      return einheit.groesse
  }
}

/**
 * Die Einheit, die die Auswahl zeigt: bei Kastengroesse 1 wird 'kasten' zu
 * 'flasche'. Ohne gewaehltes Getraenk (`null`) gibt es keine Kastengroesse und
 * damit keine Umdeutung: Gezeigt wird die gespeicherte Einheit.
 */
export function sichtbareEinheit(einheit: Einheit, kastengroesse: number | null): Einheit['art'] {
  return einheit.art === 'kasten' && kastengroesse === 1 ? 'flasche' : einheit.art
}

/**
 * Wird das Getraenk aus der Flasche eingeschenkt (Spez 3.78)? Dann ist ein
 * Stueck im Bestand ein Glas, und gekauft wird es in Flaschen: Die Datenbank
 * haelt seine Kastengroesse bei 1 (artikel_eingeschenkt_ohne_kasten), und die
 * Einkaufsmasken bieten dort keine Einheit zur Wahl an. Eine Packung mit N
 * Flaschen, die schon an der Zeile steht (vom Kassenzettel, aus einer
 * gemerkten Zuordnung, von Hand fuer ein anderes Getraenk), bleibt eine
 * Packung, weil Anzahl und Preis fuer sie gelten; die Datenbank bucht sie
 * richtig (Anzahl mal N mal Glaeser). Still in eine Flasche umgedeutet,
 * braechte sie 1 statt N Flaschen in den Bestand, zum Preis der Packung.
 * `null` heisst „kein Getraenk gewaehlt“ und ist keins.
 */
export function istEingeschenkt(glaeserJeFlasche: number | null): boolean {
  return glaeserJeFlasche !== null && glaeserJeFlasche > 1
}

/** Die Namen der drei Einheiten am Radio. */
export const EINHEIT_NAME = {
  kasten: 'Kästen oder Kartons',
  flasche: 'Flaschen',
  packung: 'Packung',
} as const

export function anzahlBeschriftung(art: Einheit['art']): string {
  switch (art) {
    case 'kasten':
      return 'Anzahl Kästen oder Kartons'
    case 'flasche':
      return 'Anzahl Flaschen'
    case 'packung':
      return 'Anzahl Packungen'
  }
}

export function preisBeschriftung(art: Einheit['art']): string {
  switch (art) {
    case 'kasten':
      return 'Preis je Kasten oder Karton'
    case 'flasche':
      return 'Preis je Flasche'
    case 'packung':
      return 'Preis je Packung'
  }
}

/**
 * Der Vorschausatz unter der Position: was sie in den Bestand bringt, bevor
 * gebucht wird (Nutzerrueckmeldung vom 19.11.2026). Die Rechnung ist dieselbe,
 * die die Datenbank fuer den Bestand fuehrt (Anzahl mal Flaschen je Einheit);
 * massgeblich bleibt die der Datenbank. Eine Packung ohne Groesse gibt einen
 * leeren Satz: die Luecke nennt der Sperrgrund. Das gilt auch fuer eine Groesse
 * unter 1 (0 oder negativ): Ob sie zulaessig ist, entscheidet die Datenbank,
 * ein Satz wie „0 Flaschen je Packung“ waere aber schief. Die Groesse 1 steht
 * im Singular („1 Flasche je Packung“).
 *
 * EINGESCHENKT (Spez 3.78, glaeserJeFlasche > 1): Der Satz nennt die Glaeser
 * je Flasche, und die Stueckzahl ist die der Glaeser, wie wareneingang_buchen
 * sie bucht (Anzahl mal Flaschen je Einheit mal Glaeser). Der Fall steht vor
 * „Einzeln, ohne Kasten oder Karton.“, weil ein eingeschenktes Getraenk immer
 * Kastengroesse 1 hat. Eine Packung (siehe istEingeschenkt) rechnet mit ihren
 * Flaschen; ihre Groesse steht im Feld „Flaschen je Packung“ daneben.
 */
export function zugangSatz(
  einheit: Einheit,
  kastengroesse: number,
  anzahl: number | null,
  glaeserJeFlasche: number,
): string {
  const je = flaschenJeEinheit(einheit, kastengroesse)
  if (je === null || je < 1) return ''
  if (istEingeschenkt(glaeserJeFlasche)) {
    const kopf = `Aus der Flasche eingeschenkt, ${String(glaeserJeFlasche)} Gläser je Flasche.`
    if (anzahl === null || anzahl <= 0) return kopf
    return `${kopf} In den Bestand kommen ${String(anzahl * je * glaeserJeFlasche)} Stück.`
  }
  let kopf: string
  if (einheit.art !== 'packung' && kastengroesse === 1) {
    // Groesse 1 ist der Vorgabewert von artikel_speichern: Einzelware ohne
    // Kasten. Kasten und Flasche zeigen dort denselben Zustand (die Maske
    // zeigt „Flaschen“), also auch denselben Satz (Spezifikation 3.10).
    kopf = 'Einzeln, ohne Kasten oder Karton.'
  } else if (einheit.art === 'flasche') kopf = 'Einzeln gekauft.'
  else if (einheit.art === 'kasten') kopf = `${String(je)} Flaschen je Kasten oder Karton.`
  else if (je === 1) kopf = '1 Flasche je Packung.'
  else kopf = `${String(je)} Flaschen je Packung.`
  if (anzahl === null || anzahl <= 0) return kopf
  return `${kopf} In den Bestand kommen ${String(anzahl * je)} Stück.`
}

/**
 * Anzahl mit Einheit und die Stueck fuer den Bestand, in einer Zeile: „3 Kästen
 * oder Kartons (60 Stück)“ (Spez 3.97). Sie steht an einer eingeklappten
 * Position; die ausfuehrliche Fassung ist zugangSatz. Gerechnet wird wie dort.
 */
export function mengenSatz(
  einheit: Einheit,
  kastengroesse: number,
  anzahl: number,
  glaeserJeFlasche: number,
): string {
  const einzahl = anzahl === 1
  const namen = {
    kasten: einzahl ? 'Kasten oder Karton' : 'Kästen oder Kartons',
    flasche: einzahl ? 'Flasche' : 'Flaschen',
    packung: einzahl ? 'Packung' : 'Packungen',
  }
  const kopf = `${String(anzahl)} ${namen[sichtbareEinheit(einheit, kastengroesse)]}`
  const je = flaschenJeEinheit(einheit, kastengroesse)
  return je === null ? kopf : `${kopf} (${String(anzahl * je * glaeserJeFlasche)} Stück)`
}
