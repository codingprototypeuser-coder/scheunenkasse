// Vorschlaege fuer Lieferant und Lieferantenname aus dem Kopf des Zettels
// (F-74, Etappe 2). Reine Funktionen; sie schlagen nur vor.

import { ohneRand } from './zeile'
import { vorlageVon } from './vorlagen'
import type { GelesenerZettel, ZettelLieferant } from './typen'

const BUCHSTABEN = /[^\p{L}]+/gu

/** Nur die Buchstabenfolge in Kleinschrift: "HOFF MANN" wird "hoffmann". */
export function buchstabenfolge(zeile: string): string {
  return zeile.toLocaleLowerCase('de-DE').replace(BUCHSTABEN, '')
}

/** Namenswoerter mit mindestens vier Buchstaben, an Nicht-Buchstaben zerlegt. */
function namenswoerter(name: string): string[] {
  return name
    .toLocaleLowerCase('de-DE')
    .split(/[^\p{L}]+/u)
    .filter((wort) => wort.length >= 4)
}

/**
 * Der eine aktive Lieferant, dessen Name im Kopf steht, sonst null.
 *
 * Das ist ein Vorschlag zur Anzeige, keine zweite Fassung von
 * private.kassenzettel_schluessel. Gemerkt wird nur ueber Server-Schluessel.
 */
export function lieferantVorschlag(kopf: readonly string[], lieferanten: readonly ZettelLieferant[]): string | null {
  const zeilen = kopf.map(buchstabenfolge)
  const treffer = lieferanten.filter(
    (l) => l.aktiv && namenswoerter(l.name).some((wort) => zeilen.some((zeile) => zeile.includes(wort))),
  )
  return treffer.length === 1 ? (treffer[0]?.id ?? null) : null
}

/** Die erste Kopfzeile mit fuenf Buchstaben in Folge, ohne Rand, hoechstens 100 Zeichen; sonst ''. */
export function namensvorschlag(kopf: readonly string[]): string {
  const zeile = kopf.find((z) => /\p{L}{5}/u.test(z))
  return zeile === undefined ? '' : ohneRand(zeile).slice(0, 100)
}

/**
 * Der eine aktive Lieferant, dessen Namenswoerter (ab vier Buchstaben, mindestens
 * eines) alle im Vorlagennamen stehen (E-P5). Jedes Wort, nicht irgendeines:
 * Beide Geschaefte heissen "... Friesack".
 */
export function lieferantAusVorlage(vorlagenname: string, lieferanten: readonly ZettelLieferant[]): string | null {
  const folge = buchstabenfolge(vorlagenname)
  const treffer = lieferanten.filter((l) => {
    const woerter = namenswoerter(l.name)
    return l.aktiv && woerter.length > 0 && woerter.every((wort) => folge.includes(wort))
  })
  return treffer.length === 1 ? (treffer[0]?.id ?? null) : null
}

/** Name fuer "Lieferant neu anlegen": vorlage.name, sonst namensvorschlag(kopf). */
export function namensvorschlagFuer(zettel: GelesenerZettel): string {
  const vorlage = zettel.geschaeft === null ? null : vorlageVon(zettel.geschaeft)
  return vorlage === null ? namensvorschlag(zettel.kopf) : vorlage.name
}
