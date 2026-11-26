// Die sechs OCR-Texte echter Kassenzettel aus dem Spike, geschwaerzt (Task 5).
//
// Jede Datei beginnt mit der Zeile "# Quelle: ..., geschwaerzt am ...". Sie
// ist Herkunftsnachweis und gehoert nicht zum Zettel: Im Kopf landete sonst
// der Dateiname (Lieferantenvorschlag "Lidl"/"Hoffmann") und das Datum der
// Schwaerzung. Alle Tests lesen die Fixtures deshalb ueber diese Datei, nie
// die Rohdatei direkt.
//
// Geschwaerzt sind Ziffern (zu 0 in gleicher Laenge) und Personennamen (zu
// "Person"), nie eine Zeile, an der eine Erwartung haengt. Ungeschwaerzter
// Text kommt nie ins Repository.

import aldi2026 from './aldi-2026.txt?raw'
import edeka2018 from './edeka-2018.txt?raw'
import hoffmannLinks from './hoffmann-links.txt?raw'
import hoffmannRechts from './hoffmann-rechts.txt?raw'
import lidl2018 from './lidl-2018.txt?raw'
import rewe2018 from './rewe-2018.txt?raw'

/** Der Text ohne die erste Zeile (die Quellzeile). */
const ohneQuelle = (roh: string): string => roh.slice(roh.indexOf('\n') + 1)

export const FIXTUREN = {
  'lidl-2018': ohneQuelle(lidl2018),
  'edeka-2018': ohneQuelle(edeka2018),
  'rewe-2018': ohneQuelle(rewe2018),
  'aldi-2026': ohneQuelle(aldi2026),
  'hoffmann-links': ohneQuelle(hoffmannLinks),
  'hoffmann-rechts': ohneQuelle(hoffmannRechts),
} as const
