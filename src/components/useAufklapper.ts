import { useEffect, useId, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

/**
 * Die Mechanik einer Aufklappstelle nach dem APG-Muster „Disclosure": ein
 * Knopf, ein Feld darunter, Escape schliesst, ein Zeiger ausserhalb auch
 * (Etappe 16, F-70).
 *
 * Sie steckt in einem Hook und nicht in einer Komponente, weil die Shell sie
 * fuer das Menuefeld unmittelbar braucht und die Navigationsgruppe je Gruppe —
 * und Hooks in einer .map() gibt es nicht.
 *
 * WAS DER HOOK NICHT TUT: Er haelt den Zustand nicht. `offen` und das
 * Schliessen gehoeren dem Aufrufer, weil die Shell ein Akkordeon fuehrt
 * (hoechstens eine Gruppe offen) und ein Hook mit eigenem Zustand davon
 * nichts wissen kann.
 *
 * Eigene Datei und nicht neben einer Komponente: oxlint
 * react/only-export-components warnt bei einer exportierten Funktion neben
 * einer Komponente — `allowConstantExport` deckt nur `export const` und
 * `export type`. Praezedenz: navigationssperreKontext.ts.
 */
export interface Aufklapper {
  /** id des Feldes — fuer `aria-controls` am Knopf und `id` am Feld. */
  feldId: string
  /** Die Grenze fuer Escape und Klick-ausserhalb: Knopf UND Feld liegen darin. */
  bereichRef: RefObject<HTMLDivElement | null>
  knopfRef: RefObject<HTMLButtonElement | null>
  beiTaste(ereignis: KeyboardEvent): void
}

export function useAufklapper(offen: boolean, schliessen: () => void): Aufklapper {
  const feldId = useId()
  const bereichRef = useRef<HTMLDivElement>(null)
  const knopfRef = useRef<HTMLButtonElement>(null)

  // Wie onSchliessenRef in Dialog.tsx: die jeweils aktuelle Fassung ueber eine
  // Referenz lesen, damit der Effekt ausschliesslich an [offen] haengt. Eine
  // bei jedem Rendern neu erzeugte Pfeilfunktion in der Abhaengigkeitsliste
  // haengte den Hoerer bei jedem Rendern ab und wieder an.
  const schliessenRef = useRef(schliessen)
  useEffect(() => {
    schliessenRef.current = schliessen
  })

  useEffect(() => {
    if (!offen) return

    function beiZeiger(ereignis: PointerEvent) {
      const ziel = ereignis.target
      if (!(ziel instanceof Node)) return
      if (bereichRef.current?.contains(ziel) === true) return
      // EIN ZEIGER IM OFFENEN DIALOG SCHLIESST NICHTS. Die Shell zeigt „Kasse
      // verlassen?" ueber dem offenen Menue; „Auf der Kasse bleiben" gibt den
      // Fokus per Ruling R14 an genau den Link zurueck, der die Rueckfrage
      // ausgeloest hat. Schloesse dieser Klick das Menue, laege der Fokus
      // danach auf einem Element mit display:none.
      if (ziel instanceof Element && ziel.closest('dialog[open]') !== null) return
      schliessenRef.current()
    }

    // pointerdown und nicht click: Ein Popover soll verschwinden, sobald der
    // Finger aufsetzt, und auch dann, wenn der Zeiger zwischen down und up
    // wandert (WebKit auf iOS). Der Klick auf ein anderes Bedienelement laeuft
    // danach trotzdem — pointerdown verhindert ihn nicht.
    document.addEventListener('pointerdown', beiZeiger)
    return () => {
      document.removeEventListener('pointerdown', beiZeiger)
    }
  }, [offen])

  function beiTaste(ereignis: KeyboardEvent) {
    if (ereignis.key !== 'Escape') return
    // NUR WENN OFFEN, und das ist der Kern: Ist nichts aufgeklappt, laesst der
    // Hook das Ereignis weiterlaufen. Am Handy schliesst das erste Escape
    // deshalb die Gruppe (deren Hook stopPropagation ruft) und das zweite das
    // Menue eine Ebene hoeher.
    if (!offen) return
    ereignis.stopPropagation()
    schliessen()
    knopfRef.current?.focus()
  }

  return { feldId, bereichRef, knopfRef, beiTaste }
}
