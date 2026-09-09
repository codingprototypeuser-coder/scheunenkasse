import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

/**
 * Modaler Rahmen auf Basis des nativen <dialog>-Elements mit `showModal()`.
 *
 * Nativ statt selbstgebaut, weil <dialog> im echten Browser drei Dinge
 * mitbringt, die man von Hand nachbaut und dabei fast immer die
 * Tastaturbedienung vergisst: eine Fokusfalle (Tab bleibt im Dialog
 * gefangen), die Escape-Behandlung und `::backdrop`.
 *
 * jsdom (die Testumgebung) kennt `showModal`/`show`/`close` nicht nativ. Die
 * Nachruestung dafuer steht in src/test/setupDom.ts, NICHT hier — die
 * Fokusfalle deckt sie bewusst nicht ab, siehe die Begruendung dort. Diese
 * Komponente verlaesst sich im echten Browser trotzdem darauf; das ist der
 * ganze Sinn des nativen Elements.
 *
 * Escape: Ein Browser loest auf einem modalen <dialog> zuerst ein
 * 'cancel'-Ereignis aus und schliesst danach SELBST — es sei denn, jemand
 * widerspricht mit preventDefault(). Genau darauf beruht das Prop
 * `schliessbar` (Ruling R30): Solange es false ist, legt diese Komponente in
 * 'cancel' ihr Veto ein und meldet nichts. Ein Aufrufer, der waehrend eines
 * laufenden Schreibvorgangs nur den React-Zustand festhielte, wuerde das
 * native Schliessen nicht aufhalten — das Attribut `open` fiele weg, `offen`
 * bliebe true, und weil der Effekt unten an [offen] haengt, liefe er nie
 * wieder: Der Dialog waere bis zum Neuladen der Seite unsichtbar.
 *
 * Das Veto ist aber KEINE Garantie. Browser setzen die Close-Watcher-Regel
 * um: Ein zweites Escape ohne Nutzeraktivierung dazwischen schliesst
 * trotzdem. Deshalb hoert diese Komponente ZUSAETZLICH auf 'close' und meldet
 * dann — damit React der Wirklichkeit folgt statt ihr zu widersprechen. Der
 * Kreis, den ein 'close'-Hoerer frueher bedeutet haette (die
 * Elternkomponente setzt offen=false, die Aufraeumfunktion ruft close(), das
 * feuert 'close', der Hoerer meldet es der Elternkomponente zurueck), ist
 * durch die REIHENFOLGE in der Aufraeumfunktion ausgeschlossen: Dort gehen
 * beide Hoerer ab, BEVOR close() laeuft.
 *
 * Die Reihenfolge allein reicht aber NICHT, und das hat die Handabnahme vom
 * 09.09.2026 gemessen (Befund D2): close() verschickt sein Ereignis nicht
 * sofort, sondern stellt es in eine Warteschlange ("queues an element task").
 * Im StrictMode laeuft dazwischen der zweite Effektlauf, meldet den Hoerer
 * wieder an und ruft showModal() — und dieser NEUE Hoerer faengt das
 * Ereignis des ersten Laufs. Gemessen: Der Stornodialog schloss sich unter
 * `npm run dev` 1 ms nach dem Oeffnen selbst. Deshalb steht in
 * `beiSchliessen` zusaetzlich eine Wache auf `element.open` — sie verwirft
 * genau das ueberholte Ereignis und laesst jedes echte durch.
 *
 * Fokus-Rueckgabe beim Schliessen (Ruling R14): `showModal()` merkt sich in
 * echten Browsern zwar selbst das zuvor fokussierte Element, aber dieser
 * eingebaute Mechanismus greift nur auf dem Escape-Pfad, auf dem der Browser
 * den Dialog SELBST schliesst. Setzt stattdessen die Elternkomponente `offen`
 * auf false (z. B. ueber einen Speichern-Knopf in den Kindern), nimmt React
 * den <dialog>-Knoten schon in seiner Mutationsphase aus dem Dokument, bevor
 * die Aufraeumfunktion dieses Effekts ueberhaupt laeuft — der native
 * Rueckgabeschritt liefe dann ins Leere, weil der Fokus zu diesem Zeitpunkt
 * gar nicht mehr im (bereits entfernten) Dialog steht. Diese Komponente haelt
 * das ausloesende Element deshalb SELBST fest (`ausloesendesElementRef`,
 * gesetzt beim Oeffnen ueber `document.activeElement`) und ruft beim
 * Schliessen auf beiden Pfaden ausdruecklich `.focus()` darauf — auf dem
 * Escape-Pfad zusaetzlich zur (dort ohnehin greifenden) nativen Rueckgabe,
 * was folgenlos ist.
 */
export function Dialog({
  offen,
  titel,
  schliessbar = true,
  onSchliessen,
  children,
}: {
  offen: boolean
  titel: string
  /**
   * Ob der Nutzer den Dialog gerade schliessen darf. Vorgabe true. false
   * heisst: Escape wird abgelehnt (Ruling R30) — gedacht fuer die Zeit, in
   * der ein Schreibvorgang laeuft und dessen Ergebnis noch in diesem Dialog
   * angezeigt werden soll.
   */
  schliessbar?: boolean
  onSchliessen: () => void
  children?: ReactNode
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titelId = useId()

  // Das Element, das beim Schliessen den Fokus zurueckbekommt — siehe Ruling
  // R14 im Kopfkommentar. Gesetzt beim Oeffnen, gelesen bei jedem der beiden
  // Schliessvorgaenge unten.
  const ausloesendesElementRef = useRef<HTMLElement | null>(null)

  // Wie useAsync.ts: die jeweils aktuelle Fassung von onSchliessen ueber eine
  // Referenz lesen, damit eine bei jedem Rendern neu erzeugte Pfeilfunktion
  // beim Aufrufer den Effekt nicht unnoetig neu laufen laesst.
  const onSchliessenRef = useRef(onSchliessen)
  // Ueber eine Referenz und nicht ueber die Abhaengigkeitsliste, aus
  // demselben Grund: Der Effekt darf ausschliesslich an [offen] haengen.
  // Liefe er bei jedem Wechsel von `schliessbar` erneut, wuerde er den
  // Dialog aufraeumen und neu oeffnen — mitten im Speichern.
  const schliessbarRef = useRef(schliessbar)
  useEffect(() => {
    onSchliessenRef.current = onSchliessen
    schliessbarRef.current = schliessbar
  })

  useEffect(() => {
    if (!offen) return

    if (dialogRef.current === null) return
    // Der Typ steht ausdruecklich am Namen statt bloss aus der Verengung zu
    // folgen: Die Hoerer unten sind Funktionsdeklarationen und damit
    // hochgezogen — auf die wendet TypeScript eine Verengung aus dem
    // umgebenden Fluss nicht an, weil sie dem Wortlaut nach schon vor der
    // Pruefung aufgerufen werden koennten.
    const element: HTMLDialogElement = dialogRef.current

    // VOR showModal() festhalten: Das ist das Element, das den Dialog
    // ausgeloest hat, und genau dorthin soll der Fokus beim Schliessen
    // zurueck — unabhaengig davon, ob der Browser (Escape) oder diese
    // Komponente selbst (Aufraeumfunktion unten) schliesst.
    if (document.activeElement instanceof HTMLElement) {
      ausloesendesElementRef.current = document.activeElement
    }

    // Die Pruefung `!element.open` ist Guertel und Hosentraeger: Im
    // StrictMode ruft React diesen Effekt in der Entwicklung zweimal
    // hintereinander auf (Effekt -> Aufraeumen -> Effekt), aber das
    // Aufraeumen unten schliesst den Dialog dabei bereits wieder, sodass der
    // zweite Durchlauf ohnehin auf einen geschlossenen Dialog trifft. Die
    // Pruefung faengt den selteneren Fall ab, dass der Dialog aus anderem
    // Grund schon offen ist, wenn dieser Effekt laeuft — ein zweiter
    // showModal()-Aufruf auf einem bereits offenen <dialog> wirft im echten
    // Browser eine InvalidStateError.
    //
    // Was sie NICHT abfaengt: das Ereignis, das close() beim Aufraeumen in
    // die Warteschlange gelegt hat. Der DOM-Zustand ist hier sofort richtig,
    // das Ereignis kommt erst spaeter — dafuer ist die Wache in
    // `beiSchliessen` da.
    if (!element.open) {
      element.showModal()
    }

    function fokusZurueckgeben() {
      ausloesendesElementRef.current?.focus()
    }

    // Ein Schliessvorgang wird GENAU EINMAL gemeldet. Im echten Browser
    // feuert auf dem Escape-Pfad erst 'cancel' und danach 'close' (er
    // schliesst selbst, wenn niemand widerspricht) — beide Hoerer unten
    // wuerden ohne diese Marke nacheinander melden. In jsdom faellt das
    // nicht auf, weil die Nachruestung in src/test/setupDom.ts nach 'cancel'
    // NICHT selbst schliesst; im Browser schon. Die Marke gilt je
    // Oeffnungsvorgang, weil sie mit dem Effekt neu entsteht.
    let gemeldet = false

    function melde() {
      if (gemeldet) return
      gemeldet = true
      // Auf dem Escape-Pfad hat der Browser die Fokus-Rueckgabe zu diesem
      // Zeitpunkt noch nicht ausgefuehrt — der Aufruf hier greift einfach
      // zuerst; ein anschliessender nativer Versuch auf dasselbe Element ist
      // folgenlos (Ruling R14).
      fokusZurueckgeben()
      onSchliessenRef.current()
    }

    function beiAbbruch(ereignis: Event) {
      if (!schliessbarRef.current) {
        // Der Plattformweg: Ohne preventDefault schliesst der Browser nach
        // diesem Ereignis selbst. Kein Fokuswechsel und keine Meldung — es
        // ist ja nichts geschehen.
        ereignis.preventDefault()
        return
      }
      melde()
    }

    function beiSchliessen() {
      // Ein 'close', das den Dialog OFFEN antrifft, ist ueberholt und wird
      // verworfen (Befund D2 der Handabnahme vom 09.09.2026). close() feuert
      // sein Ereignis asynchron; im StrictMode hat der zweite Effektlauf bis
      // dahin schon wieder showModal() gerufen und diesen Hoerer neu
      // angemeldet — er faengt dann das Ereignis des ERSTEN Laufs und meldete
      // ein Schliessen, das laengst nicht mehr gilt. Siehe den Kopfkommentar.
      //
      // Ein Browser, der wirklich schliesst, nimmt das open-Attribut VOR dem
      // Ereignis weg; der Weg darunter bleibt fuer ihn also offen.
      if (element.open) return

      // Der Dialog ist zu, egal ob mit oder gegen das Veto. React muss dem
      // folgen, sonst zeigt `offen` etwas an, das es nicht mehr gibt.
      melde()
    }

    element.addEventListener('cancel', beiAbbruch)
    element.addEventListener('close', beiSchliessen)
    return () => {
      element.removeEventListener('cancel', beiAbbruch)
      // VOR close() abmelden, sonst meldet der Hoerer der Elternkomponente
      // gleich zurueck, was sie selbst ausgeloest hat.
      element.removeEventListener('close', beiSchliessen)
      // Falls die Elternkomponente offen auf false setzt, ohne dass zuvor ein
      // 'cancel' den Dialog schon geschlossen hat (z. B. ein Speichern-Knopf
      // in den Kindern): den nativen Schliessvorgang trotzdem anstossen. Die
      // eigentliche Fokus-Rueckgabe leistet aber NICHT dieser Aufruf, sondern
      // fokusZurueckgeben() darunter — siehe Ruling R14 im Kopfkommentar.
      if (element.open) {
        element.close()
      }
      fokusZurueckgeben()
    }
  }, [offen])

  if (!offen) return null

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titelId}
      // `m-auto` nimmt zurueck, was Tailwinds Preflight mit `margin: 0` auf
      // `*` gesetzt hat (Befund D3): Browser zentrieren einen modalen
      // <dialog> ueber `inset: 0` UND `margin: auto` in ihrem eingebauten
      // Stylesheet — ohne diese Klasse steht er in der linken oberen Ecke.
      className="m-auto rounded-kachel border border-rand bg-flaeche p-6 text-text backdrop:bg-text/40"
    >
      <h2 id={titelId} className="text-lg font-semibold">
        {titel}
      </h2>
      <div className="mt-4">{children}</div>
    </dialog>
  )
}
