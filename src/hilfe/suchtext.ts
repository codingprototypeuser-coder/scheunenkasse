import { isValidElement } from 'react'
import type { ReactNode } from 'react'

/**
 * Der Text eines React-Knotens, ohne ihn zu rendern — fuer den Suchindex der
 * Hilfe (src/hilfe/suchindex.ts). JSX-Literale sind Aufrufe von jsx() und
 * ergeben gewoehnliche Objekte; diese Funktion liest deren `children`.
 *
 * ELEMENTGRENZEN SIND WORTGRENZEN: Um jedes Element steht ein Leerzeichen.
 * Ohne das traefe „ab" ueber zwei <li> hinweg, und die Suche faende ein Wort,
 * das nirgends steht. Text neben einem Inline-Element (<strong>, <em>) ist
 * im Inhalt immer durch ein Leerzeichen getrennt — nachgemessen mit
 * grep -nE '[[:alpha:]]<(strong|em)|</(strong|em)>[[:alpha:]]' (leer).
 *
 * WIRFT bei einem Knoten, den sie nicht kennt (Funktionen, fremde Objekte,
 * Iteratoren ausser Feldern): Ein still uebersprungener Knoten hiesse eine
 * Karte, die niemand mehr findet. Der Index entsteht beim Laden des Moduls;
 * die Proben in suchindex.test.ts fangen den Wurf, bevor er ein Geraet
 * erreicht.
 */
export function textAus(knoten: ReactNode): string {
  return roh(knoten).replace(/\s+/g, ' ').trim()
}

function roh(knoten: ReactNode): string {
  if (knoten === null || knoten === undefined || typeof knoten === 'boolean') return ''
  if (typeof knoten === 'string') return knoten
  if (typeof knoten === 'number') return String(knoten)
  if (Array.isArray(knoten)) return knoten.map(roh).join('')
  if (isValidElement<{ children?: ReactNode }>(knoten)) return ` ${roh(knoten.props.children)} `
  throw new Error(`textAus kennt diesen Knoten nicht (${typeof knoten}).`)
}
