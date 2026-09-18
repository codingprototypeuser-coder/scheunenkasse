import { useEffect } from 'react'
import type { RefObject } from 'react'

/** Der Name, unter dem index.css die Treffer faerbt: ::highlight(hilfe-treffer). */
const NAME = 'hilfe-treffer'

/**
 * Hebt die Suchwoerter im Text unter `wurzel` hervor — mit der CSS Custom
 * Highlight API (Chrome 105+, Safari 17.2+, Firefox 140+), OHNE das DOM
 * anzufassen: Kein <mark> wird eingefuegt, kein Textknoten zerteilt, React
 * sieht davon nichts. Fehlt die API, bleibt der Filter der Suche allein;
 * die Spezifikation 2.4 verspricht die Hervorhebung nur, „wo der Browser es
 * kann".
 *
 * `woerter` kommen aus suchwoerter(): kleingeschrieben, ohne Leerraum. Der
 * Effekt haengt am zusammengesetzten Schluessel und nicht am Feld, weil das
 * Feld bei jedem Render neu entsteht — und er zerlegt den Schluessel selbst
 * wieder, statt das Feld von aussen zu lesen.
 *
 * VERBORGENE KNOTEN werden ausgelassen (`closest('[hidden]')`): Die Karten
 * ohne Treffer und die leeren Gruppenzeilen tragen das Attribut, und ein
 * Bereich in ihnen waere unsichtbar, aber nicht kostenlos.
 *
 * KNOTEN, DEREN LAENGE SICH BEIM KLEINSCHREIBEN AENDERT, werden uebersprungen:
 * Die Offsets des Range beziehen sich auf den Originaltext, und ein „İ", das
 * zu zwei Zeichen wird, verschoebe jede Stelle dahinter. Im deutschen Text
 * kommt das nicht vor; die Wache kostet einen Vergleich.
 *
 * Laeuft NACH dem Commit, wie jeder Effekt: Die Karten sind dann schon
 * geoeffnet oder verborgen, die Hervorhebung sieht den fertigen Baum.
 */
export function useTrefferHervorhebung(
  woerter: readonly string[],
  wurzel: RefObject<HTMLElement | null>,
): void {
  const schluessel = woerter.join(' ')

  useEffect(() => {
    if (typeof CSS === 'undefined' || !('highlights' in CSS)) return
    // Die Registry festhalten, in die geschrieben wird: Die Aufraeumfunktion
    // loescht dort, nicht in dem, was `CSS` beim Abbau gerade ist.
    const registry = CSS.highlights
    const element = wurzel.current
    if (schluessel === '' || element === null) return

    const gesucht = schluessel.split(' ')
    const bereiche: Range[] = []
    const laeufer = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let knoten = laeufer.nextNode(); knoten !== null; knoten = laeufer.nextNode()) {
      const eltern = knoten.parentElement
      if (eltern === null || eltern.closest('[hidden]') !== null) continue
      const text = knoten.textContent ?? ''
      const klein = text.toLocaleLowerCase('de-DE')
      if (klein.length !== text.length) continue
      for (const wort of gesucht) {
        for (let ab = klein.indexOf(wort); ab !== -1; ab = klein.indexOf(wort, ab + wort.length)) {
          const bereich = document.createRange()
          bereich.setStart(knoten, ab)
          bereich.setEnd(knoten, ab + wort.length)
          bereiche.push(bereich)
        }
      }
    }

    registry.set(NAME, new Highlight(...bereiche))
    return () => {
      registry.delete(NAME)
    }
  }, [schluessel, wurzel])
}
