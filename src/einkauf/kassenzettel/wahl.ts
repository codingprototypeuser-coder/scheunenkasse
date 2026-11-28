// Die Wahl zwischen dem Ergebnis der Vorlage und dem der allgemeinen
// Lesefunktion. Reine Funktionen; Abhaengigkeit einseitig: wahl.ts importiert
// lesen.ts, erkennung.ts, vorlagenleser.ts und proben.ts, nie umgekehrt.

import { erkenneVorlage } from './erkennung'
import { leseZettel } from './lesen'
import { stimmtStreng } from './proben'
import type { GelesenerZettel, Vorlage } from './typen'
import { VORLAGEN } from './vorlagen'
import { leseMitVorlage } from './vorlagenleser'

/**
 * Erst E-P2: Hat die Vorlage keinen Posten und die allgemeine welche, gilt die
 * allgemeine, auch wenn keines stimmt. Dann gewinnt streng stimmend die
 * Vorlage, dann streng stimmend die allgemeine; sonst die Vorlage.
 */
export function waehleErgebnis(mitVorlage: GelesenerZettel, allgemein: GelesenerZettel): GelesenerZettel {
  if (mitVorlage.posten.length === 0 && allgemein.posten.length > 0) return allgemein
  if (stimmtStreng(mitVorlage)) return mitVorlage
  if (stimmtStreng(allgemein)) return allgemein
  return mitVorlage
}

/** Ohne erkannte Vorlage genau `leseZettel(text)`, sonst die Wahl zwischen beiden. */
export function leseZettelMitVorlagen(text: string, vorlagen: readonly Vorlage[] = VORLAGEN): GelesenerZettel {
  const vorlage = erkenneVorlage(text, vorlagen)
  if (vorlage === null) return leseZettel(text)
  // Das erkannte Geschaeft bleibt am Ergebnis, auch wenn das allgemeine gewinnt:
  // Der Lieferantenvorschlag haengt am Geschaeft, nicht am Leser (E-P5). Ebenso
  // das Datum der Vorlage, auch null (N2-2): Es steht im Datumsbereich, das
  // allgemeine liest es aus jeder Zeile, auch aus TSE-Zeilen.
  const mitVorlage = leseMitVorlage(text, vorlage)
  return { ...waehleErgebnis(mitVorlage, leseZettel(text)), geschaeft: vorlage.kennung, datum: mitVorlage.datum }
}
