import { GANZZAHL_SATZ, ganzzahlBereichSatz, leseGanzzahl } from '../lib/ganzzahl'
import { MENGE_MAX, MENGE_MIN } from './bonReducer'

/**
 * Der Leser des Mengenfeldes im Bon und sein Satz.
 *
 * WARUM EINE EIGENE DATEI NEBEN DER KOMPONENTE (dasselbe Muster wie
 * src/components/geldwert.ts): .oxlintrc.json schaltet
 * react/only-export-components mit allowConstantExport ein. Eine Konstante
 * neben der Komponente ist damit erlaubt, eine FUNKTION nicht —
 * `export function leseMenge` in Bonbereich.tsx kostete eine Warnung. Als
 * Nebenwirkung, und zwar die gewollte, wird Fall 11 damit ein Logiktest ohne
 * jsdom statt eines DOM-Falls.
 *
 * Die Namenskollision, die beim Geldfeld zu `geldwert.ts` gefuehrt hat
 * (Ruling R155: `geldfeld.ts` neben `Geldfeld.tsx` ist auf einem
 * case-insensitiven Dateisystem nicht aufloesbar), gibt es hier nicht —
 * `menge.ts` und `Bonbereich.tsx` unterscheiden sich in mehr als der
 * Gross-/Kleinschreibung.
 */

/**
 * Trim, dann der eine Ganzzahl-Leser des Hauses, dann die Grenze 1 bis 999
 * (Buchungsvertrag 7.3, dieselben Konstanten wie im Reducer). null heisst:
 * NICHT UEBERNEHMEN — die Menge im Bon bleibt, wie sie war.
 *
 * Getrimmt wird HIER und nicht in leseGanzzahl (Ruling R114): Seit Ruling R99
 * sind alle Zahlenfelder Textfelder und liefern den Rohtext samt Leerzeichen;
 * jeder Aufrufer trimmt selbst und sieht dabei selbst, dass er es tut.
 */
export function leseMenge(text: string): number | null {
  const wert = leseGanzzahl(text.trim())
  if (wert === null) return null
  return wert < MENGE_MIN || wert > MENGE_MAX ? null : wert
}

/**
 * Der Satz unter dem Feld beim Verlassen; null heisst: nichts zu beanstanden.
 *
 * ZWEI SAETZE UND NICHT EINER (Ruling R122): „Bitte eine ganze Zahl wie 12
 * eingeben.“ beanstandet eine SCHREIBWEISE. Wer 0 tippt, hat aber richtig
 * geschrieben und nur die falsche Zahl gewaehlt; ihm ein Beispiel
 * vorzuhalten liesse ihn suchen, was an seiner 0 schiefgeschrieben ist. Der
 * Bereichssatz nennt deshalb beide Grenzen.
 *
 * DAS LEERE FELD IST EINE SPERRE UND KEINE RUECKLAGE (wie in der Zaehlmaske,
 * Ruling R88, und anders als bei Artikel und Kategorien, Ruling R31): Eine
 * Menge, die niemand getippt hat, gibt es im Bon nicht — die alte Menge
 * bleibt stehen, und der Satz sagt, warum.
 */
export function pruefe(text: string): string | null {
  const roh = text.trim()
  if (roh === '') return ganzzahlBereichSatz(MENGE_MIN, MENGE_MAX)
  const wert = leseGanzzahl(roh)
  if (wert === null) return GANZZAHL_SATZ
  if (wert < MENGE_MIN || wert > MENGE_MAX) return ganzzahlBereichSatz(MENGE_MIN, MENGE_MAX)
  return null
}
