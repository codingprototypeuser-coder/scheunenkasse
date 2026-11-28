// Proben gegen den Kassenzettel (F-74): Summe und "davon"-Zeilen.
//
// Reine Summen in Cent, kein Rundungsschritt. Die Seite zeigt das Ergebnis
// ("Kassenzettel: ... Gelesen: ...") und entscheidet danach, ob ein zweiter
// Leselauf besser ist (waehleLauf).

import type { GelesenerZettel, ZettelPosten } from './typen'

export interface Vergleich { zettelCent: number; gelesenCent: number }

export interface Proben {
  gelesenCent: number               // Summe aller Posten, angenommene Korrekturen eingerechnet
  summeCent: number | null
  summeQuelle: GelesenerZettel['summeQuelle']
  unterschiedCent: number | null    // gelesen minus Summe; null ohne Summe
  stimmt: boolean                   // unterschiedCent === 0
  schwach: boolean                  // hoechstens ein Warenposten, und keiner mit unabhaengiger Mengenzeile
  davonWare: Vergleich | null       // gelesen = Summe ware + Summe rabatt (angenommene Korrekturen eingerechnet)
  davonPfand: Vergleich | null      // gelesen = Summe pfand (angenommene Korrekturen eingerechnet)
}

/** Der Betrag eines Postens; eine angenommene Korrektur ersetzt den gelesenen. */
function betrag(posten: ZettelPosten, korrekturen: ReadonlySet<number>): number {
  return korrekturen.has(posten.nr) && posten.korrektur !== null
    ? posten.korrektur.betragCent
    : posten.betragCent
}

export function pruefeZettel(zettel: GelesenerZettel, korrekturen: ReadonlySet<number>): Proben {
  const summe = (arten: ZettelPosten['art'][]): number =>
    zettel.posten
      .filter((p) => arten.includes(p.art))
      .reduce((s, p) => s + betrag(p, korrekturen), 0)

  const gelesenCent = zettel.posten.reduce((s, p) => s + betrag(p, korrekturen), 0)
  const unterschiedCent = zettel.summeCent === null ? null : gelesenCent - zettel.summeCent

  const waren = zettel.posten.filter((p) => p.art === 'ware')
  const schwach = waren.length <= 1 && !waren.some((p) => p.menge !== null && !p.menge.abgeleitet)

  const { wareCent, pfandCent } = zettel.davon
  return {
    gelesenCent,
    summeCent: zettel.summeCent,
    summeQuelle: zettel.summeQuelle,
    unterschiedCent,
    stimmt: unterschiedCent === 0,
    schwach,
    davonWare: wareCent === null ? null : { zettelCent: wareCent, gelesenCent: summe(['ware', 'rabatt']) },
    davonPfand: pfandCent === null ? null : { zettelCent: pfandCent, gelesenCent: summe(['pfand']) },
  }
}

/** Summenprobe stimmt und jede gedruckte davon-Probe (Ware, Pfand) ebenso. */
export function stimmtStreng(zettel: GelesenerZettel): boolean {
  const p = pruefeZettel(zettel, new Set())
  const davonStimmt = (v: Vergleich | null): boolean => v === null || v.zettelCent === v.gelesenCent
  return p.stimmt && davonStimmt(p.davonWare) && davonStimmt(p.davonPfand)
}

/** Der zweite Lauf gewinnt nur, wenn seine Probe stimmt und die des ersten nicht. */
export function waehleLauf(erster: GelesenerZettel, zweiter: GelesenerZettel): GelesenerZettel {
  const keine: ReadonlySet<number> = new Set()
  return pruefeZettel(zweiter, keine).stimmt && !pruefeZettel(erster, keine).stimmt ? zweiter : erster
}
