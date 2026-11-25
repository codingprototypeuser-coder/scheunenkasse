/**
 * Den Browser um dauerhaften Speicher bitten.
 *
 * Ohne diese Bitte darf ein Browser unter Speicherdruck den Ursprung
 * aufraeumen — und dabei faellt die gespeicherte Sitzung weg (F-04, das
 * Personal muesste sich mitten im Betrieb neu anmelden). Einen Bonpuffer mit
 * unuebertragenen Bons gibt es nicht (von N-05 ist nur der
 * Verbindungshinweis gebaut); lokal liegt kein Umsatz, der verloren ginge.
 *
 * Die Funktion meldet, WAS passiert ist, und schreibt nichts ins Protokoll.
 * Das ist Absicht: Der Aufrufer entscheidet, ob das Ergebnis eine Meldung wert
 * ist — hier zu protokollieren hiesse, in jedem Test eine Warnung zu erzeugen.
 */

export type Speicherzusage = 'gewaehrt' | 'abgelehnt' | 'nicht_unterstuetzt'

/** Nur der Teil von `navigator`, den diese Funktion braucht. */
export interface SpeicherFaehig {
  storage?: { persist?: () => Promise<boolean> }
}

export async function speicherDauerhaftAnfragen(nav: SpeicherFaehig): Promise<Speicherzusage> {
  const persist = nav.storage?.persist
  // Safari unter iOS kennt persist() nicht. Ein Zugriff ohne diese Pruefung
  // waere ein TypeError beim Start der Anwendung — also dort, wo er wie ein
  // Totalausfall aussieht.
  if (typeof persist !== 'function') return 'nicht_unterstuetzt'

  try {
    return (await persist.call(nav.storage)) ? 'gewaehrt' : 'abgelehnt'
  } catch {
    // In einem privaten Fenster wirft persist() statt abzulehnen. Kein stiller
    // Fang: Das Ergebnis 'abgelehnt' IST die Reaktion und geht an den
    // Aufrufer, der es sichtbar macht.
    return 'abgelehnt'
  }
}
