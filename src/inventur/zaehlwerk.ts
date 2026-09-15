// Die Rechnung hinter der Erfassungsmaske (R1): Was gilt als gezaehlt, was
// als Abweichung, was geht an den Server. Ohne DOM, damit sie ohne
// gerenderte Maske pruefbar ist.
import { leseGanzzahl } from '../lib/ganzzahl'
import type { InventurArtikel, InventurZaehlung } from './typen'

export interface Zaehlwerk {
  gezaehlt: number
  gesamt: number
  abweichungen: number
  unlesbar: number
}

/** „Pils 0,5 l" — dieselbe Form wie in Bestand.tsx, Artikel.tsx, Auswertungen.tsx. */
export function artikelName(z: { bezeichnung: string; groesse: string | null }): string {
  return z.groesse === null ? z.bezeichnung : `${z.bezeichnung} ${z.groesse}`
}

/** Leer oder nur Leerraum heisst: nicht gezaehlt (R1). */
function istGefuellt(text: string | undefined): text is string {
  return text !== undefined && text.trim() !== ''
}

/**
 * Gelesen wird mit leseGanzzahl (Ruling R62, eine Lesung fuer das Haus) und
 * der eigenen Untergrenze 0: man zaehlt keine minus drei Flaschen.
 */
function gelesen(text: string): number | null {
  const wert = leseGanzzahl(text)
  return wert === null || wert < 0 ? null : wert
}

/**
 * Ob ein Feldinhalt gefuellt, aber nicht lesbar ist (Ruling R88). Genutzt von
 * der Maske fuer aria-invalid — dieselbe Untergrenze wie in zaehlwerk/
 * zaehlungenAus, an einer einzigen Stelle statt zweimal.
 */
export function istUnlesbar(text: string | undefined): boolean {
  return istGefuellt(text) && gelesen(text) === null
}

export function zaehlwerk(zeilen: InventurArtikel[], eingaben: Record<string, string>): Zaehlwerk {
  let gezaehlt = 0
  let abweichungen = 0
  let unlesbar = 0
  for (const z of zeilen) {
    const text = eingaben[z.artikelId]
    if (!istGefuellt(text)) continue
    gezaehlt += 1
    const wert = gelesen(text)
    if (wert === null) unlesbar += 1
    else if (wert !== z.sollMenge) abweichungen += 1
  }
  return { gezaehlt, gesamt: zeilen.length, abweichungen, unlesbar }
}

export function zaehlwerkSatz(z: Zaehlwerk): string {
  const abw =
    z.abweichungen === 0 ? 'keine Abweichung' : z.abweichungen === 1 ? '1 Abweichung' : `${z.abweichungen} Abweichungen`
  return `${z.gezaehlt} von ${z.gesamt} gezählt · ${abw}`
}

/**
 * Die Zeilen, die an inventur_buchen gehen: nur gefuellte, mit dem Soll,
 * das die Maske beim Laden gesehen hat (R2). null, sobald eine gefuellte
 * Zeile nicht lesbar ist — die Seite sperrt dann den Knopf mit Satz.
 */
export function zaehlungenAus(
  zeilen: InventurArtikel[],
  eingaben: Record<string, string>,
): InventurZaehlung[] | null {
  const ergebnis: InventurZaehlung[] = []
  for (const z of zeilen) {
    const text = eingaben[z.artikelId]
    if (!istGefuellt(text)) continue
    const wert = gelesen(text)
    if (wert === null) return null
    ergebnis.push({ artikelId: z.artikelId, istMenge: wert, sollErwartet: z.sollMenge })
  }
  return ergebnis
}
