import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * Die ganze Flaeche, solange ein Kassenzettel gelesen wird (Spez 3.46): Die
 * Animation steht in der Mitte, alles andere ist verdeckt, Menue und Kopfzeile
 * eingeschlossen.
 *
 * NATIVES <dialog> MIT showModal(), nicht `fixed inset-0`: Nur die oberste
 * Ebene des Browsers liegt sicher ueber der Shell, gleich welche
 * Stapelkontexte darunter entstehen, und sie macht den Rest der Seite inert
 * (kein Fokus, kein Klick dahinter). Eigener Baustein statt <Dialog>: Der hat
 * Titel, Rahmen und eine Kastenform, die hier nichts zu suchen haben.
 *
 * ESCAPE IST ABBRECHEN: Der Browser loest 'cancel' aus; die Ueberdeckung
 * widerspricht dem eigenen Schliessen und meldet den Abbruch. Ein blosses
 * Veto reichte nicht: Ein zweites Escape schliesst einen modalen Dialog
 * trotzdem (Close-Watcher-Regel, siehe Dialog.tsx), und dann liefe das Lesen
 * hinter einer verschwundenen Ueberdeckung weiter. So endet der Weg hinaus im
 * Abbruch, und der Abbruch haengt die Ueberdeckung aus.
 *
 * KEIN SCHLIESSEN VON INNEN: Die Ueberdeckung steht, solange die Erfassung sie
 * rendert, und geht mit ihr. Unter StrictMode schliesst das Aufraeumen den
 * Dialog, der zweite Lauf oeffnet ihn wieder; einen Hoerer auf 'close', der
 * das verwechseln koennte, gibt es hier nicht.
 *
 * Nur Klassen, kein style-Attribut (CSP). Volle Hoehe ueber `h-dvh`, damit die
 * Mitte am Telefon nicht hinter der Adressleiste liegt.
 */
export function Leseueberdeckung({ onAbbrechen, children }: { onAbbrechen: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  // Wie Dialog.tsx: der aktuelle Rueckruf ueber eine Referenz, damit der
  // Effekt nur einmal laeuft und die Ueberdeckung nicht bei jedem Rendern neu
  // aufgeht.
  const abbrechenRef = useRef(onAbbrechen)
  useEffect(() => {
    abbrechenRef.current = onAbbrechen
  })

  useEffect(() => {
    if (dialogRef.current === null) return
    const element: HTMLDialogElement = dialogRef.current
    if (!element.open) element.showModal()

    function beiAbbruch(ereignis: Event) {
      ereignis.preventDefault()
      abbrechenRef.current()
    }

    element.addEventListener('cancel', beiAbbruch)
    return () => {
      element.removeEventListener('cancel', beiAbbruch)
      if (element.open) element.close()
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label="Kassenzettel lesen"
      // m-0 ausdruecklich (Preflight setzt es ohnehin): Anders als in
      // Dialog.tsx soll hier nichts ueber margin: auto zentriert werden. Die
      // eingebauten max-width/max-height des Browsers fuer <dialog> nehmen
      // max-w-none und max-h-none zurueck.
      className="m-0 h-dvh max-h-none w-full max-w-none bg-grund p-4 text-text"
    >
      <div className="flex min-h-full flex-col items-center justify-center gap-5 text-center">{children}</div>
    </dialog>
  )
}
