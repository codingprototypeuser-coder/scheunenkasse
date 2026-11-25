import { neueKennung } from '../lib/kennung'
import type { Bon, Kassenartikel, Position } from './typen'

/**
 * Der Bon-Kern: reine Funktionen ohne React und DOM, ueber useReducer an die
 * Seite gebunden. Der Name steht seit Etappe 1 in vitest.config.ts.
 *
 * DER PREIS WIRD BEIM ANTIPPEN EINGEFROREN (F-11): `hinzufuegen` nimmt den
 * Preis aus der Preiskarte der Kacheln und aendert ihn im offenen Bon nie
 * still — auch nicht nach einem Nachladen. Was der Server beim Buchen anders
 * sieht, meldet er als SK012/SK013, und die Seite bepreist dann AUSDRUECKLICH
 * neu (neubepreisen unten, Fehlerweg 2 im Entwurf).
 *
 * DIE KENNUNG BLEIBT STABIL. Anders als die Zaehlmaske (Ruling R38/R43) zieht
 * die Kasse nach einer verlorenen Antwort KEINE neue Kennung: kassieren bucht
 * absolut, eine neue Kennung ergaebe einen zweiten Bon und einen doppelten
 * Bestandsabgang. Neue Kennungen gibt es nur in neuerBon und verwerfen.
 *
 * DER LEERE BON NIMMT DIE NEUE LISTE (Ergaenzung 3.10 zu F-15), und zwar
 * HIER, am Zustand, auf den die Aktion trifft. Zwei Wege bringen eine neue
 * Liste an ihn heran: `listeFuerLeerenBon` aus dem Ankunftseffekt der Seite und
 * `hinzufuegen`, das die Liste mitbringt, aus der sein Preis stammt. Ihre
 * Reihenfolge ist nicht festgelegt — der Effekt laeuft erst nach dem Commit,
 * der Banner und Festpreis schon zeigt, und ein Antippen kann dazwischen
 * eingereiht werden. Entschied der Effekt am Bon des vorigen Renders und
 * schickte ein bedingungsloses `neuerBon`, war diese Position still weg
 * (gemessen am 25.11.2026). Beide Reihenfolgen enden jetzt beim selben Bon.
 *
 * Dasselbe gilt fuer die Fehlerwege 2 und 3: `neubepreisen` und `abgleichen`
 * sind Aktionen und keine `ersetzen` mit einem im Effekt berechneten Bon. Ein
 * `ersetzen` aus dem Bon des vorigen Renders ueberschriebe eine Aenderung, die
 * im selben Fenster eingereiht wurde. Sie greifen nur an dem Bon, zu dem die
 * Marke gehoert (`bonId`).
 *
 * Ruling R138: Eine nicht anwendbare Aktion (Menge ausserhalb 1..999, Artikel
 * nicht im Bon, Bon-Aktion auf null) liefert den Zustand UNVERAENDERT — ohne
 * Ausnahme und ohne console.warn. Die Stelle mit dem Satz ist der Leser im
 * Bon-Bereich; der Reducer ist die letzte Wache, keine Ansage.
 */

/** Grenzen aus dem Buchungsvertrag (7.3): Menge 1..999 je Position. */
export const MENGE_MIN = 1
export const MENGE_MAX = 999

export type BonAktion =
  | { typ: 'neuerBon'; preislisteId: string }
  | { typ: 'listeFuerLeerenBon'; preislisteId: string }
  | { typ: 'hinzufuegen'; artikel: Kassenartikel; preisCent: number; preislisteId: string }
  | { typ: 'erhoehen'; artikelId: string }
  | { typ: 'verringern'; artikelId: string }
  | { typ: 'mengeSetzen'; artikelId: string; menge: number }
  | { typ: 'entfernen'; artikelId: string }
  | { typ: 'verwerfen' }
  | { typ: 'ersetzen'; bon: Bon }
  | { typ: 'neubepreisen'; bonId: string; preise: Map<string, number>; preislisteId: string }
  | { typ: 'abgleichen'; bonId: string; artikelIds: Set<string> }

export function neuerBon(preislisteId: string): Bon {
  return { id: neueKennung(), preislisteId, positionen: [] }
}

/** „Pils 0,5 l“ — der Anzeigename fuer Kacheln, Bonzeilen und Saetze. */
export function anzeigename(artikel: { bezeichnung: string; groesse: string | null }): string {
  return artikel.groesse === null ? artikel.bezeichnung : `${artikel.bezeichnung} ${artikel.groesse}`
}

function mitMenge(bon: Bon, artikelId: string, menge: number): Bon {
  return {
    ...bon,
    positionen: bon.positionen.map((p) => (p.artikelId === artikelId ? { ...p, menge } : p)),
  }
}

function ohne(bon: Bon, artikelId: string): Bon {
  return { ...bon, positionen: bon.positionen.filter((p) => p.artikelId !== artikelId) }
}

function position(bon: Bon, artikelId: string): Position | undefined {
  return bon.positionen.find((p) => p.artikelId === artikelId)
}

export function bonReducer(bon: Bon | null, aktion: BonAktion): Bon | null {
  switch (aktion.typ) {
    case 'neuerBon':
      return neuerBon(aktion.preislisteId)
    case 'ersetzen':
      return aktion.bon
    default:
      break
  }
  // Ruling R138: ohne Bon gibt es nichts zu aendern.
  if (bon === null) return null

  switch (aktion.typ) {
    case 'neubepreisen':
      return bon.id === aktion.bonId ? neubepreisen(bon, aktion.preise, aktion.preislisteId).bon : bon
    case 'abgleichen':
      return bon.id === aktion.bonId ? abgleichen(bon, aktion.artikelIds).bon : bon
    case 'listeFuerLeerenBon':
      // Neue Kennung wie bisher (R150), die Seite raeumt Marke und Warnung.
      // Ein Bon mit Positionen behaelt Liste und Preise (F-11).
      return bon.positionen.length === 0 && bon.preislisteId !== aktion.preislisteId
        ? neuerBon(aktion.preislisteId)
        : bon
    case 'hinzufuegen': {
      // Das erste Antippen eines leeren Bons bringt die Liste seines Preises
      // mit, damit Preis und Listenkennung nie auseinanderfallen. Die Kennung
      // bleibt: Ein leerer Bon war nie unterwegs (Kopf von Kasse.tsx).
      if (bon.positionen.length === 0 && bon.preislisteId !== aktion.preislisteId) {
        bon = { ...bon, preislisteId: aktion.preislisteId }
      }
      const vorhanden = position(bon, aktion.artikel.id)
      if (vorhanden !== undefined) {
        return mitMenge(bon, vorhanden.artikelId, Math.min(vorhanden.menge + 1, MENGE_MAX))
      }
      return {
        ...bon,
        positionen: [
          ...bon.positionen,
          {
            artikelId: aktion.artikel.id,
            bezeichnung: aktion.artikel.bezeichnung,
            groesse: aktion.artikel.groesse,
            einzelpreisCent: aktion.preisCent,
            menge: 1,
          },
        ],
      }
    }
    case 'erhoehen': {
      const p = position(bon, aktion.artikelId)
      if (p === undefined) return bon
      // Bleibt SICHTBAR bei 999 stehen: die Zahl steht im Feld, nichts scheitert still.
      return mitMenge(bon, aktion.artikelId, Math.min(p.menge + 1, MENGE_MAX))
    }
    case 'verringern': {
      const p = position(bon, aktion.artikelId)
      if (p === undefined) return bon
      return p.menge <= MENGE_MIN ? ohne(bon, aktion.artikelId) : mitMenge(bon, aktion.artikelId, p.menge - 1)
    }
    case 'mengeSetzen': {
      const { menge } = aktion
      if (!Number.isInteger(menge) || menge < MENGE_MIN || menge > MENGE_MAX) return bon
      if (position(bon, aktion.artikelId) === undefined) return bon
      return mitMenge(bon, aktion.artikelId, menge)
    }
    case 'entfernen':
      return position(bon, aktion.artikelId) === undefined ? bon : ohne(bon, aktion.artikelId)
    case 'verwerfen':
      return neuerBon(bon.preislisteId)
  }
}

/** Zeilensummen und Bonsumme sind Ganzzahlarithmetik in Cent; auf den Bildschirm nur ueber <Betrag>. */
export function summeCent(bon: Bon): number {
  return bon.positionen.reduce((summe, p) => summe + p.menge * p.einzelpreisCent, 0)
}

/**
 * Fehlerweg 2 und 4: die Einzelpreise aus der frischen Preiskarte und die
 * Listenkennung neu setzen; Positionen ohne Preis fallen heraus. Vergleicht
 * NUR ueber artikelId — ein umbenannter Artikel bleibt, wie er angetippt wurde.
 * Zwei Ergebnisse, deshalb kein Reducer-Fall: die Seite dispatcht `ersetzen`
 * und schreibt `entfernt` in die Warnung.
 */
export function neubepreisen(
  bon: Bon,
  preise: Map<string, number>,
  preislisteId: string,
): { bon: Bon; entfernt: Position[] } {
  const entfernt: Position[] = []
  const positionen: Position[] = []
  for (const p of bon.positionen) {
    const preis = preise.get(p.artikelId)
    if (preis === undefined) entfernt.push(p)
    else positionen.push({ ...p, einzelpreisCent: preis })
  }
  return { bon: { ...bon, preislisteId, positionen }, entfernt }
}

/**
 * Fehlerweg 3: Positionen entfernen, deren Artikel es nicht mehr GIBT. Die
 * Menge muss die UNGEFILTERTE Artikelliste sein (auch deaktivierte Artikel):
 * kassieren nimmt einen deaktivierten Artikel an (7.3), nur ein geloeschter
 * faellt heraus.
 */
export function abgleichen(bon: Bon, vorhandeneArtikelIds: Set<string>): { bon: Bon; entfernt: Position[] } {
  const entfernt = bon.positionen.filter((p) => !vorhandeneArtikelIds.has(p.artikelId))
  const positionen = bon.positionen.filter((p) => vorhandeneArtikelIds.has(p.artikelId))
  return { bon: { ...bon, positionen }, entfernt }
}
