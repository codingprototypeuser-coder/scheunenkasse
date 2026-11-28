// Erkennt anhand von Nummer oder Kopfwoertern, zu welchem Geschaeft ein
// Kassenzettel gehoert (E-P1). Reine Funktion; passen zwei Vorlagen, gilt keine.

import { buchstabenfolge } from './lieferant'
import { zeilenAus } from './lesen'
import type { Vorlage } from './typen'
import { traegtBetrag } from './zeile'
import { VORLAGEN } from './vorlagen'

const KOPF_MAX = 20

function passt(vorlage: Vorlage, zeilen: readonly string[], kopf: readonly string[]): boolean {
  // Nummer: irgendwo auf dem Zettel; die Ziffern der Zeile enthalten die Nummer.
  const ziffern = zeilen.map((z) => z.replace(/\D/g, ''))
  if (vorlage.erkennung.nummern.some((n) => ziffern.some((z) => z.includes(n)))) return true

  // Woerter: E-P1. Der Geschaeftsname und mindestens ein weiteres Wort stehen im Kopf.
  const folgen = kopf.map(buchstabenfolge)
  const gruppen = vorlage.erkennung.woerter.map((schreibweisen) =>
    schreibweisen.some((w) => folgen.some((f) => f.includes(w))),
  )
  return gruppen[0] === true && gruppen.slice(1).some(Boolean)
}

export function erkenneVorlage(text: string, vorlagen: readonly Vorlage[] = VORLAGEN): Vorlage | null {
  const zeilen = zeilenAus(text)
  const ersteBetragszeile = zeilen.findIndex(traegtBetrag)
  const kopf = zeilen.slice(0, ersteBetragszeile === -1 ? zeilen.length : ersteBetragszeile).slice(0, KOPF_MAX)
  const treffer = vorlagen.filter((v) => passt(v, zeilen, kopf))
  return treffer.length === 1 ? (treffer[0] ?? null) : null
}
