import { useLayoutEffect, type ComponentProps } from 'react'
import { istTastaturOffen } from './tastatur'

const EIGENSCHAFT = '--ausschnitt-oben'

/**
 * Die Zeile mit dem Stand beim Zaehlen, die beim Rollen oben klebt (Spez 3.98).
 *
 * `position: sticky` allein genuegt am Telefon nicht (Spez 3.102): Es klebt am
 * Layout, und das bleibt bei offener Tastatur so hoch wie vorher. Der Browser
 * schiebt nur den sichtbaren Ausschnitt nach unten, und die Zeile blieb
 * darueber zurueck, also genau beim Tippen (gemessen im Android-Emulator am
 * 22.12.2026: Zeile 92 bis 137, sichtbar ab 176). Deshalb nennt diese
 * Komponente dem Stylesheet, wie weit der Ausschnitt verschoben ist; `top` der
 * Zeile rechnet damit (index.css).
 *
 * Der Wert geht an React vorbei ans Dokument: Der Ausschnitt meldet beim
 * Verschieben laufend 'scroll', und jedes Melden liesse sonst neu rendern.
 */
export function Klebestand({ className = '', ...rest }: ComponentProps<'div'>) {
  useLayoutEffect(() => {
    // Fehlt visualViewport (jsdom, alte Browser), klebt die Zeile am Layout.
    const sicht = window.visualViewport
    if (sicht === null || sicht === undefined) return
    const stil = document.documentElement.style

    const anpassen = () => {
      const oben = istTastaturOffen(sicht) ? Math.max(0, Math.round(sicht.offsetTop)) : 0
      if (oben === 0) stil.removeProperty(EIGENSCHAFT)
      else stil.setProperty(EIGENSCHAFT, `${oben}px`)
    }

    anpassen()
    sicht.addEventListener('resize', anpassen)
    sicht.addEventListener('scroll', anpassen)
    return () => {
      sicht.removeEventListener('resize', anpassen)
      sicht.removeEventListener('scroll', anpassen)
      stil.removeProperty(EIGENSCHAFT)
    }
  }, [])

  return <div {...rest} className={`klebestand ${className}`.trim()} />
}
