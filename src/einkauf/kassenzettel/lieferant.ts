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

/** Stehen alle Namenswoerter (mindestens eines) in der Buchstabenfolge? Eine Regel fuer Kopf und Vorlagenname. */
function alleWoerterIn(name: string, folge: string): boolean {
  const woerter = namenswoerter(name)
  return woerter.length > 0 && woerter.every((wort) => folge.includes(wort))
}

/**
 * Der eine aktive Lieferant, dessen Name im Kopf steht, sonst null. Jedes
 * Namenswort muss im Kopf stehen (B1): "Friesack" allein ist nur der Ort.
 *
 * Das ist ein Vorschlag zur Anzeige, keine zweite Fassung von
 * private.kassenzettel_schluessel. Gemerkt wird nur ueber Server-Schluessel.
 */
export function lieferantVorschlag(kopf: readonly string[], lieferanten: readonly ZettelLieferant[]): string | null {
  const folge = buchstabenfolge(kopf.join(' '))
  const treffer = lieferanten.filter((l) => l.aktiv && alleWoerterIn(l.name, folge))
  return treffer.length === 1 ? (treffer[0]?.id ?? null) : null
}

/** Die erste Kopfzeile mit fuenf Buchstaben in Folge, ohne Rand, hoechstens 100 Zeichen; sonst ''. */
export function namensvorschlag(kopf: readonly string[]): string {
  const zeile = kopf.find((z) => /\p{L}{5}/u.test(z))
  return zeile === undefined ? '' : ohneRand(zeile).slice(0, 100)
}

/**
 * Alle Lieferanten, aktiv oder nicht, deren Namenswoerter (ab vier Buchstaben,
 * mindestens eines) alle im Vorlagennamen stehen (E-P5). Jedes Wort, nicht
 * irgendeines: Beide Geschaefte heissen "... Friesack".
 */
export function passendeLieferanten(vorlagenname: string, lieferanten: readonly ZettelLieferant[]): ZettelLieferant[] {
  const folge = buchstabenfolge(vorlagenname)
  return lieferanten.filter((l) => alleWoerterIn(l.name, folge))
}

/** Der eine aktive Lieferant, der nach passendeLieferanten zum Vorlagennamen passt, sonst null. */
export function lieferantAusVorlage(vorlagenname: string, lieferanten: readonly ZettelLieferant[]): string | null {
  const treffer = passendeLieferanten(vorlagenname, lieferanten).filter((l) => l.aktiv)
  return treffer.length === 1 ? (treffer[0]?.id ?? null) : null
}

/**
 * Der Satz unter dem Feld (N2-3), sonst null. Er erklaert nur ein
 * vorgewaehltes oder ein leeres Feld; eine Wahl von Hand, aus der Vorgabe oder
 * nach "neu anlegen" bekommt keinen.
 */
export function hinweisZumGeschaeft(
  geschaeft: string | null,
  wahl: { lieferantId: string; lieferantAusKopf: boolean },
  lieferanten: readonly ZettelLieferant[],
): string | null {
  const vorlage = geschaeft === null ? null : vorlageVon(geschaeft)
  if (vorlage === null) return wahl.lieferantAusKopf ? 'aus dem Kopf erkannt' : null
  if (wahl.lieferantAusKopf) return 'Erkannt am Kassenzettel.'
  if (wahl.lieferantId !== '') return null
  const name = vorlage.name
  return passendeLieferanten(name, lieferanten).length === 0
    ? `Kassenzettel von „${name}“. Dieses Geschäft gibt es noch nicht.`
    : `Kassenzettel von „${name}“.`
}

/** Name fuer "Lieferant neu anlegen": vorlage.name, sonst namensvorschlag(kopf). */
export function namensvorschlagFuer(zettel: GelesenerZettel): string {
  const vorlage = zettel.geschaeft === null ? null : vorlageVon(zettel.geschaeft)
  return vorlage === null ? namensvorschlag(zettel.kopf) : vorlage.name
}
