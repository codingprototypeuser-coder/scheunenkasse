// Welche Version von „Was ist neu“ dieses Geraet schon gesehen hat
// (Spezifikation 3.64). Ein Merker je Geraet und Browser, nicht je Person:
// Am Tresen teilen sich mehrere Leute ein Tablet, und die Neuerung ist eine
// Auskunft ueber die Kasse, nicht ueber das Konto.
//
// Gespeichert wird "Nummer:Zahl der Saetze" (Neuigkeitenhinweis.tsx). Ohne
// Merker gilt nichts als gesehen: Ein Geraet, das die Kasse schon kannte, als
// es den Merker noch nicht gab, sieht den Hinweis zur neuesten Version einmal.
// Aeltere Versionen, etwa der Nachtrag fuer 1.1.0, stehen nur in der Karte.
//
// Der Geraetespeicher kann fehlen oder gesperrt sein (privates Fenster,
// strenge Einstellungen). Dann erscheint der Hinweis bei jedem Besuch wieder;
// das ist laestig, aber nicht falsch, und deshalb nur eine Warnung.

const SCHLUESSEL = 'scheunenkasse.neuigkeiten.gesehen'

export function gesehenLesen(): string | null {
  try {
    return window.localStorage.getItem(SCHLUESSEL)
  } catch (fehler) {
    console.warn('Was ist neu: Geraetespeicher nicht lesbar; der Hinweis erscheint bei jedem Besuch.', fehler)
    return null
  }
}

export function gesehenMerken(version: string): void {
  try {
    window.localStorage.setItem(SCHLUESSEL, version)
  } catch (fehler) {
    console.warn('Was ist neu: Geraetespeicher nicht beschreibbar; der Hinweis kommt beim naechsten Besuch wieder.', fehler)
  }
}
