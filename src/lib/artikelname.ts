/**
 * Der Anzeigename eines Artikels, ueberall im Haus in derselben Form:
 * "Pils 0,5 l" — Bezeichnung, Leerzeichen, Groesse; ohne Groesse nur die
 * Bezeichnung, denn "Pils " mit haengendem Leerzeichen faellt in einer
 * Rueckfrage oder Tabelle sichtbar auf. Bis zur Nachlese der Etappe 12 stand diese Zeile zwoelfmal in
 * Seiten und Domaenen; die Signatur ist positional, weil die Zeilen zwei
 * Feldformen tragen (bezeichnung/groesse und artikelBezeichnung/artikelGroesse)
 * und zwei Adapter nur eine dritte Kopie waeren.
 */
export function artikelName(bezeichnung: string, groesse: string | null): string {
  return groesse === null ? bezeichnung : `${bezeichnung} ${groesse}`
}

/** Merkmale eines Kassenabschlusses als Aufzaehlung: "korrigiert, mit zweiter Person", sonst leer. */
export function merkmaleText(k: { korrigiert: boolean; gegengezeichnet: boolean }): string {
  return [k.korrigiert ? 'korrigiert' : null, k.gegengezeichnet ? 'mit zweiter Person' : null]
    .filter((m) => m !== null)
    .join(', ')
}
