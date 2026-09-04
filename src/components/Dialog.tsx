import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * Modaler Rahmen auf Basis des nativen <dialog>-Elements mit `showModal()`.
 *
 * Nativ statt selbstgebaut, weil <dialog> im echten Browser drei Dinge
 * mitbringt, die man von Hand nachbaut und dabei fast immer die
 * Tastaturbedienung vergisst: eine Fokusfalle (Tab bleibt im Dialog
 * gefangen), die Escape-Behandlung und `::backdrop`. Ausserdem merkt sich
 * `showModal()` das zuvor fokussierte Element und gibt den Fokus beim
 * Schliessen dorthin zurueck — auch das muss diese Komponente nicht selbst
 * nachbauen.
 *
 * jsdom (die Testumgebung) kennt `showModal`/`show`/`close` nicht nativ. Die
 * Nachruestung dafuer steht in src/test/setupDom.ts, NICHT hier — die
 * Fokusfalle deckt sie bewusst nicht ab, siehe die Begruendung dort. Diese
 * Komponente verlaesst sich im echten Browser trotzdem darauf; das ist der
 * ganze Sinn des nativen Elements.
 *
 * Escape: Ein Browser loest auf einem modalen <dialog> zuerst ein
 * 'cancel'-Ereignis aus und schliesst danach selbst. Diese Komponente hoert
 * deshalb auf 'cancel', NICHT auf 'close': 'close' feuert auch beim
 * programmatischen Schliessen weiter unten in dieser Datei, und eine
 * Elternkomponente, die bei jedem 'close' `offen` auf false setzt, liefe mit
 * sich selbst im Kreis.
 */
export function Dialog({
  offen,
  titel,
  onSchliessen,
  children,
}: {
  offen: boolean
  titel: string
  onSchliessen: () => void
  children?: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titelId = useId()

  // Wie useAsync.ts: die jeweils aktuelle Fassung von onSchliessen ueber eine
  // Referenz lesen, damit eine bei jedem Rendern neu erzeugte Pfeilfunktion
  // beim Aufrufer den Effekt nicht unnoetig neu laufen laesst.
  const onSchliessenRef = useRef(onSchliessen)
  useEffect(() => {
    onSchliessenRef.current = onSchliessen
  })

  useEffect(() => {
    if (!offen) return

    const element = dialogRef.current
    if (element === null) return

    // Die Pruefung `!element.open` ist Guertel und Hosentraeger: Im
    // StrictMode ruft React diesen Effekt in der Entwicklung zweimal
    // hintereinander auf (Effekt -> Aufraeumen -> Effekt), aber das
    // Aufraeumen unten schliesst den Dialog dabei bereits wieder, sodass der
    // zweite Durchlauf ohnehin auf einen geschlossenen Dialog trifft. Die
    // Pruefung faengt den selteneren Fall ab, dass der Dialog aus anderem
    // Grund schon offen ist, wenn dieser Effekt laeuft — ein zweiter
    // showModal()-Aufruf auf einem bereits offenen <dialog> wirft im echten
    // Browser eine InvalidStateError.
    if (!element.open) {
      element.showModal()
    }

    function beiAbbruch() {
      onSchliessenRef.current()
    }

    element.addEventListener('cancel', beiAbbruch)
    return () => {
      element.removeEventListener('cancel', beiAbbruch)
      // Falls die Elternkomponente offen auf false setzt, ohne dass zuvor ein
      // 'cancel' den Dialog schon geschlossen hat (z. B. ein Speichern-Knopf
      // in den Kindern): den nativen Schliessvorgang trotzdem anstossen,
      // damit der Fokus wie oben beschrieben zurueckkehrt.
      if (element.open) {
        element.close()
      }
    }
  }, [offen])

  if (!offen) return null

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titelId}
      className="rounded-kachel border border-rand bg-flaeche p-6 text-text backdrop:bg-text/40"
    >
      <h2 id={titelId} className="text-lg font-semibold">
        {titel}
      </h2>
      <div className="mt-4">{children}</div>
    </dialog>
  )
}
