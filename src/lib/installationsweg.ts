/**
 * Welche Anleitung zum Installieren passt (Spezifikation 3.61, N-17).
 *
 * Entscheidet NUR ueber einen Satz am Bildschirm, nie ueber ein Recht: Die
 * Browserkennung laesst sich verstellen ("Desktop-Version anfordern"), und
 * das Schlimmste, was dann passiert, ist eine unpassende Anleitung.
 *
 * - `ios-safari`: iPhone oder iPad in Safari; installiert wird dort ueber
 *   „Teilen“, eine Schnittstelle dafuer gibt es nicht.
 * - `ios-anderer`: iPhone oder iPad in Chrome, Firefox, Edge oder Opera;
 *   die Anleitung schickt nach Safari.
 * - `samsung`: Samsung Internet auf Android.
 * - `sonst`: alles andere. Ob dort installiert werden kann, sagt allein das
 *   Ereignis des Browsers (src/lib/installation.ts), nicht die Kennung.
 */
export type Installationsweg = 'ios-safari' | 'ios-anderer' | 'samsung' | 'sonst'

export function installationsweg(kennung: string, beruehrungspunkte: number): Installationsweg {
  // iPadOS meldet sich seit Version 13 als Mac. Ein Mac hat keinen
  // Touchscreen; mehr als ein Beruehrungspunkt heisst deshalb iPad.
  const ios = /iPhone|iPad|iPod/.test(kennung) || (/Macintosh/.test(kennung) && beruehrungspunkte > 1)
  if (ios) {
    return /CriOS|FxiOS|EdgiOS|OPiOS/.test(kennung) ? 'ios-anderer' : 'ios-safari'
  }
  if (/SamsungBrowser/.test(kennung)) return 'samsung'
  return 'sonst'
}
