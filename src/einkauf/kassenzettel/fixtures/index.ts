// Elf Kassenzettel-Texte: sechs OCR-Texte echter Zettel aus dem Spike, drei
// geschwaerzte OCR-Texte der Friesacker Flaschenbons (nutzer28, Zuschnitt app)
// und zwei synthetische saubere Texte derselben Bons.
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
//
// Die drei Friesacker OCR-Texte sind nach Zeilenanker geschwaerzt: Beim
// Getraenkehaus wird ab der Zeile "TSE-Transaktion" jeder Buchstabe zu X und
// jede Ziffer zu 0 (Signatur, Seriennummer, Strichcodereste). Die "getraenke*-
// sauber"-Texte sind synthetisch, enthalten keine Person und folgen der
// Zeilenfolge der Fotos.

import aldi2026 from './aldi-2026.txt?raw'
import edeka2018 from './edeka-2018.txt?raw'
import getraenkehausApp1050 from './getraenkehaus-app-1050.txt?raw'
import getraenkehausApp700 from './getraenkehaus-app-700.txt?raw'
import getraenkehausSauber from './getraenkehaus-sauber.txt?raw'
import getraenkelandApp1050 from './getraenkeland-app-1050.txt?raw'
import getraenkelandSauber from './getraenkeland-sauber.txt?raw'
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
  'getraenkehaus-app-700': ohneQuelle(getraenkehausApp700),
  'getraenkehaus-app-1050': ohneQuelle(getraenkehausApp1050),
  'getraenkeland-app-1050': ohneQuelle(getraenkelandApp1050),
  'getraenkehaus-sauber': ohneQuelle(getraenkehausSauber),
  'getraenkeland-sauber': ohneQuelle(getraenkelandSauber),
} as const
