import type { Bonposition, Bonzeile, Gegenbonhinweis } from './typen'

/**
 * Welches der drei Zeilenbilder eine Bonzeile traegt (Entwurf „Die
 * Listenzeile"). Reine Funktion, damit die drei Faelle ohne gerendertes
 * Markup belegbar sind — besonders der Fall „Gegenbon liegt auf einer anderen
 * Seite", bei dem die Karte den Treffer nicht enthaelt (Ruling R178).
 */
export type Zeilenzustand =
  | { art: 'offen' }
  | { art: 'storniert'; gegenbon: Gegenbonhinweis }
  | { art: 'gegenbon' }

export function zeilenzustand(
  zeile: Bonzeile,
  gegenbons: Map<string, Gegenbonhinweis>,
): Zeilenzustand {
  // Der eigene Verweis sticht: Eine Zeile, die selbst auf ein Original zeigt,
  // IST ein Gegenbon — unabhaengig davon, was die Karte ueber sie sagt.
  if (zeile.storniertBonId !== null) return { art: 'gegenbon' }

  const gegenbon = gegenbons.get(zeile.id)
  if (gegenbon !== undefined) return { art: 'storniert', gegenbon }

  return { art: 'offen' }
}

/**
 * Die Artikelspalte als EIN Text. Nicht als Liste von Elementen: Unterhalb von
 * 48 rem wird jede Zelle eine Flexzeile mit space-between und der Beschriftung
 * als erstem Kind (src/index.css:174-188) — mehrere Geschwister darin wuerden
 * nebeneinander verteilt und liefen ueber die Kartenbreite hinaus.
 *
 * Die Menge steht als BETRAG da: Ein Gegenbon traegt sie negativ, und
 * „-3 x Pils" neben einer ohnehin negativen Summe zaehlt das Minus doppelt.
 */
export function artikelZelle(positionen: Bonposition[]): string {
  return positionen
    .map((p) => {
      const name = p.artikelGroesse === null ? p.artikelBezeichnung : `${p.artikelBezeichnung} ${p.artikelGroesse}`
      // Feste Leerzeichen: Am Zeilenende blieb sonst „4 ×“ ohne Getraenk stehen.
      return `${Math.abs(p.menge)}\u00a0×\u00a0${name}`
    })
    .join(' · ')
}
