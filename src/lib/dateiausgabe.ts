/**
 * Der Weg von einer Zeichenkette zu einer heruntergeladenen Datei — Blob,
 * Objekt-URL, <a download>, Klick, Aufraeumen. ER ENTSTEHT GENAU EINMAL und
 * wird von allen Exportstellen benutzt (Etappe 12, F-63/F-66).
 *
 * WARUM DIE OBJEKT-URL NICHT SOFORT FAELLT: Safari (auch iOS) startet den
 * Download asynchron nach dem Klick; eine synchron widerrufene URL bricht ihn
 * ab. Eine Sekunde ist reichlich — die Datei liegt im Speicher, der Browser
 * hat sie bis dahin uebernommen.
 *
 * KEIN RUECKFALL AUF data:-URLs: Sie scheitern an derselben Stelle (iOS) und
 * verdoppelten den Weg. Fehlt URL.createObjectURL, ist das ein Satz am
 * Bildschirm, kein stilles Nichts.
 */

const AUFRAEUMEN_NACH_MS = 1000

/** Nur Kleinbuchstaben, Ziffern und Bindestrich — was jedes Dateisystem und jeder Browser nimmt. */
function alsDateiteil(teil: string): string {
  return teil.toLowerCase().replaceAll(/[^a-z0-9-]/g, '-')
}

/** `dateiname('inventur', '2026-09-15')` → `scheunenkasse-inventur-2026-09-15.csv`. */
export function dateiname(...teile: string[]): string {
  return `scheunenkasse-${teile.map(alsDateiteil).join('-')}.csv`
}

export function dateiHerunterladen(name: string, inhalt: string, typ = 'text/csv;charset=utf-8'): void {
  if (typeof URL.createObjectURL !== 'function') {
    throw new Error('Dieser Browser kann keine Dateien speichern. Bitte einen anderen Browser verwenden.')
  }

  const blob = new Blob([inhalt], { type: typ })
  const url = URL.createObjectURL(blob)

  const anker = document.createElement('a')
  anker.href = url
  anker.setAttribute('download', name)
  anker.rel = 'noopener'
  // Im Dokument, weil Firefox einen Klick auf einen losgeloesten Anker ignoriert.
  document.body.append(anker)
  anker.click()
  anker.remove()

  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, AUFRAEUMEN_NACH_MS)
}
