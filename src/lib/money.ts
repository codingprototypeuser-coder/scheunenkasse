/**
 * Geldbetraege — die einzige Stelle, an der aus Cent eine Anzeige wird und
 * umgekehrt.
 *
 * N-06 verlangt, dass alle Betraege als Ganzzahl in Cent gehalten werden.
 * Durchgesetzt wird das nicht durch Disziplin, sondern durch eine Regel, die im
 * Review geprueft wird: Ausserhalb dieser Datei kommt kein `toFixed`, kein
 * `/ 100` und kein Eurozeichen vor. In der Oberflaeche steht ausschliesslich
 * <Betrag cent={...} />. Dadurch kann ein Rundungsfehler nur an einer einzigen
 * Stelle entstehen.
 */

const EURO = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * Groesster speicherbarer Betrag. Entspricht dem Maximum von Postgres
 * `integer`, dem Typ aller Cent-Spalten im Datenmodell (N-06).
 */
export const MAX_CENT = 2_147_483_647

/**
 * Cent als Anzeige, z. B. 750 -> "7,50 €".
 *
 * Achtung fuer Tests und Playwright-Assertions: Intl setzt vor das
 * Waehrungssymbol ein GESCHUETZTES LEERZEICHEN (U+00A0), kein normales
 * Leerzeichen. Ein Vergleich mit "7,50 €" schlaegt deshalb fehl, obwohl die
 * Ausgabe richtig aussieht. Immer mit \s vergleichen.
 */
export function formatCent(cent: number | null | undefined): string {
  if (cent === null || cent === undefined || !Number.isFinite(cent)) return 'unbekannt'
  return EURO.format(cent / 100)
}

/**
 * Eingabe eines Menschen in Cent. Akzeptiert deutsche wie englische
 * Schreibweise, mit und ohne Tausendertrennung.
 *
 * Die Regel: Das LETZTE Trennzeichen ist das Dezimalzeichen, wenn ein oder zwei
 * Ziffern folgen — sonst ist es eine Tausendertrennung.
 *
 *   "3,50"      ->    350        "3.50"   ->    350
 *   "1.234,56"  -> 123456        "1.234"  -> 123400
 *   "7"         ->    700        "7,5"    ->    750
 *   ""          ->   null        "abc"    ->   null
 *
 * Der Grenzfall "3,456" ist echt mehrdeutig: drei Nachkommastellen gibt es bei
 * Euro nicht, also wird die Ziffernfolge als Tausendergruppe gelesen und
 * ergibt 3.456,00 €. Das ist die konsequente Anwendung derselben Regel — und
 * es bleibt gefahrlos, weil jedes Eingabefeld den geparsten Wert sofort
 * formatiert zurueckgibt. Wer sich vertippt hat, sieht "3.456,00 €" stehen und
 * korrigiert. Stillschweigend raten waere die schlechtere Antwort.
 *
 * Betraege ueber MAX_CENT ergeben ebenfalls null — sie waeren nicht speicherbar.
 */
export function parseEuroZuCent(eingabe: string): number | null {
  // Geschuetzte und schmale Leerzeichen kommen aus kopierten Betraegen mit.
  const roh = eingabe.replace(/[\s  €]/g, '')
  if (roh === '' || !/^-?[\d.,]+$/.test(roh)) return null

  const trenner = Math.max(roh.lastIndexOf(','), roh.lastIndexOf('.'))
  const nachkommastellen = trenner >= 0 ? roh.length - trenner - 1 : 0
  const istDezimaltrenner = trenner >= 0 && nachkommastellen >= 1 && nachkommastellen <= 2

  const ganzerTeilRoh = (istDezimaltrenner ? roh.slice(0, trenner) : roh).replace(/[.,]/g, '')
  const bruchteil = istDezimaltrenner ? roh.slice(trenner + 1) : ''

  const vorzeichen = ganzerTeilRoh.startsWith('-') ? -1 : 1
  const ganzerTeil = Number(ganzerTeilRoh.replace('-', '') || '0')
  const cent = vorzeichen * (ganzerTeil * 100 + Number((bruchteil + '00').slice(0, 2)))

  // Die Grenze steht hier und nicht erst in der Datenbank. Alle Cent-Spalten
  // sind in Postgres `integer`, also hoechstens 2.147.483.647 — rund 21,4
  // Millionen Euro. Ohne diese Pruefung liefe ein groesserer Betrag durch das
  // Parsen, durch die Oberflaeche und durch den RPC-Aufruf und scheiterte erst
  // beim Schreiben, mit einer Meldung, die niemand mit der Eingabe in
  // Verbindung bringt. Ein Wert, der nicht speicherbar ist, ist keine gueltige
  // Eingabe.
  return Number.isSafeInteger(cent) && Math.abs(cent) <= MAX_CENT ? cent : null
}

/** Rueckgeld-Hilfe (F-12). Negativ, solange der gegebene Betrag nicht reicht. */
export function rueckgeldCent(gegebenCent: number, summeCent: number): number {
  return gegebenCent - summeCent
}

/**
 * Vorschlaege fuer den gegebenen Betrag (F-12): der passende Betrag, dann die
 * naechsten runden Groessen, die jemand tatsaechlich hinlegt.
 *
 * Hoechstens fuenf, weil mehr Schaltflaechen am Tresen laenger dauern als
 * Kopfrechnen.
 */
export function gegebenVorschlaege(summeCent: number): number[] {
  if (!Number.isFinite(summeCent) || summeCent <= 0) return []

  const naechsteRunde = [50, 100, 500].map((stufe) => Math.ceil(summeCent / stufe) * stufe)
  const scheine = [500, 1000, 2000, 5000, 10000].filter((wert) => wert > summeCent)

  return [...new Set([summeCent, ...naechsteRunde, ...scheine])]
    .sort((a, b) => a - b)
    .slice(0, 5)
}

/**
 * Cent als reine Dezimalzahl fuer den CSV-Export (F-63), z. B. 750 -> "7,50".
 *
 * Bewusst nicht ueber Intl: Der Formatierer setzt Tausenderpunkte und im
 * Waehrungsformat ein schmales geschuetztes Leerzeichen. Beides macht die Zelle
 * fuer jeden Parser ausserhalb von deutschem Excel zu Text. Hier wird deshalb
 * mit Ganzzahlen gerechnet und das Komma selbst gesetzt.
 *
 * Der fehlende Wert ergibt die LEERE Zeichenkette, nicht das "unbekannt" aus
 * formatCent: In einer Zahlenspalte ist die leere Zelle die richtige Aussage,
 * ein Wort waere Text und liesse jede Summenformel scheitern.
 */
export function centAlsDezimal(cent: number | null | undefined): string {
  if (cent === null || cent === undefined || !Number.isFinite(cent)) return ''

  const vorzeichen = cent < 0 ? '-' : ''
  const betrag = Math.abs(Math.trunc(cent))
  const euro = Math.floor(betrag / 100)
  const rest = String(betrag % 100).padStart(2, '0')

  return `${vorzeichen}${euro},${rest}`
}

/**
 * Der Unterschied zwischen Zaehlung und Erwartung als Satz, wie ihn die
 * Abrechnungsseite sagt (Unterschiedsatz.tsx): „Es fehlen 1,50 €“,
 * „Es sind 2,00 € zu viel“, „Stimmt genau“. Der Betrag steht ohne Vorzeichen;
 * negativ heisst: es fehlt. Fuer Texte, die gelesen und nicht gerechnet werden.
 */
export function unterschiedText(cent: number): string {
  if (cent < 0) return `Es fehlen ${formatCent(-cent)}`
  if (cent > 0) return `Es sind ${formatCent(cent)} zu viel`
  return 'Stimmt genau'
}

/**
 * Ein Betrag, wie er auf dem Kassenzettel steht, in Cent. Streng: genau zwei
 * Nachkommastellen mit Komma oder Punkt, hoechstens vier Vorkommastellen, ein
 * "€" am Anfang ist erlaubt, das Vorzeichen steht vorn ODER hinten (Bons
 * drucken Rabatte als "0,25-"). Alles andere ergibt null.
 *
 * Strenger als parseEuroZuCent mit Absicht: Beim Lesen eines Fotos gilt
 * "lieber eine Zeile nicht lesen als falsch lesen". "3,456" als Tausender
 * zu deuten waere hier ein Lesefehler, kein Tippfehler, den jemand sieht;
 * "1.234,56" und "12,3" bleiben deshalb ungelesen.
 */
export function leseZettelbetrag(text: string): number | null {
  const treffer = /^€?(-?)(\d{1,4})[,.](\d{2})(-?)$/.exec(text.trim())
  if (treffer === null) return null

  const [, vorn, euro, rest, hinten] = treffer
  // Beide Vorzeichen zugleich sind kein Betrag, sondern ein Lesefehler.
  if (vorn !== '' && hinten !== '') return null

  const cent = Number(euro) * 100 + Number(rest)
  // 0 - cent statt -cent: aus 0 soll nie -0 werden.
  return vorn !== '' || hinten !== '' ? 0 - cent : cent
}
