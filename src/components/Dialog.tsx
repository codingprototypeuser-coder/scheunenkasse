import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { istTastaturOffen } from './tastatur'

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
/** Luft zwischen Dialog und Rand des sichtbaren Ausschnitts, oben und unten. */
const AUSSCHNITT_ABSTAND_PX = 8

/** Was `anpassen` schreibt und beim Schliessen der Tastatur wieder wegnimmt. */
const AUSSCHNITT_EIGENSCHAFTEN = ['top', 'bottom', 'margin-top', 'margin-bottom', 'max-height']

export function Dialog({
  offen,
  titel,
  schliessbar = true,
  tastaturfest = false,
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
  /**
   * Ob der Dialog der Bildschirmtastatur ausweicht (Spez 3.53). Vorgabe
   * false; nur Dialoge mit Feldern UND Knoepfen darunter brauchen es, seit
   * 3.105 auch das lange Formular eines Getraenks. Siehe
   * den Effekt dazu unten und `DialogKnoepfe` fuer die klebende Knopfreihe.
   */
  tastaturfest?: boolean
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

  // Tastaturfest (Spez 3.53). Ein EIGENER Effekt und nicht Teil des obigen:
  // Der darf ausschliesslich an [offen] haengen (siehe dort), und ein Dialog
  // ohne das Prop soll von alledem nichts merken, nicht einmal einen Hoerer.
  //
  // Gemessen im Android-Emulator am 01.12.2026 (Chrome, 360x655, Gboard):
  // Mit offener Tastatur bleibt innerHeight 655, nur der sichtbare Ausschnitt
  // (visualViewport) schrumpft auf 372 und wandert um 168 nach unten. Der
  // fixe <dialog> rechnet weiter mit 655 und steht mit „Buchen“ ganz unter der
  // Tastatur. Deshalb legt dieser Effekt den Dialog, solange die Tastatur
  // offen ist, selbst in den Ausschnitt. iOS Safari verkleinert das Layout
  // ebenso wenig und profitiert vom selben Weg.
  //
  // Der Stil geht unmittelbar an das Element und nicht ueber React-Zustand:
  // Der Ausschnitt meldet beim Verschieben laufend 'scroll', und jedes
  // Melden liesse sonst den ganzen Dialoginhalt neu rendern. Das Element
  // traegt kein style-Prop, React kommt sich mit diesem Stil also nicht in
  // die Quere.
  useEffect(() => {
    if (!offen || !tastaturfest) return
    // Fehlt visualViewport (jsdom, alte Browser), bleibt alles beim Alten.
    const ausschnitt = window.visualViewport
    if (ausschnitt === null || ausschnitt === undefined) return
    if (dialogRef.current === null) return
    // Ausdruecklich typisiert, aus demselben Grund wie im Effekt oben: Die
    // Hoerer sind hochgezogene Funktionsdeklarationen.
    const element: HTMLDialogElement = dialogRef.current
    const sicht: VisualViewport = ausschnitt
    let letzteHoehe = sicht.height
    const leiste = element.querySelector<HTMLElement>('[data-dialog-knoepfe]')

    /**
     * Bleibt ueber der Leiste kein Platz fuer ein Feld samt Beschriftung
     * (5.5rem), klebt sie nicht mehr, sondern steht am Ende des Formulars:
     * bei 200 % Schrift oder am Telefon quer mit offener Tastatur deckte sie
     * sonst das Feld zu, in das jemand gerade tippt (Spez 3.105).
     */
    function pruefeLeiste() {
      // Hoehe 0 heisst: kein Layout (jsdom), dann gibt es nichts zu entscheiden.
      if (leiste === null || element.clientHeight === 0) return
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const frei = element.clientHeight - leiste.offsetHeight < 5.5 * rem
      if (frei === element.hasAttribute('data-leiste-frei')) return
      element.toggleAttribute('data-leiste-frei', frei)
      const fokus = document.activeElement
      if (fokus !== null && element.contains(fokus)) feldZeigen(fokus)
    }

    function feldZeigen(feld: Element) {
      if (
        !(
          feld instanceof HTMLInputElement ||
          feld instanceof HTMLTextAreaElement ||
          feld instanceof HTMLSelectElement ||
          (feld.matches(':focus-visible') && feld.closest('[data-dialog-knoepfe]') === null)
        )
      ) {
        // Knoepfe nur bei Tastaturbedienung (Tab): „Loeschen“ lag sonst mit
        // Fokus unsichtbar hinter der Leiste. Ein Tipp auf einen Umschalter
        // soll den Dialog dagegen nicht verschieben.
        return
      }
      // Die klebende Knopfreihe verdeckt den unteren Rand des Scrollbereichs.
      // Genau dafuer gibt es scroll-padding am Scrollbehaelter: Der Browser
      // rollt das Feld dann ueber die Leiste statt dahinter. Gemessen wird die
      // Leiste jedes Mal neu, weil ihre Hoehe an der Schriftgroesse haengt.
      //
      // Das Padding gilt nur fuer die Dauer dieses einen Aufrufs: scrollIntoView
      // ohne `behavior: 'smooth'` rollt synchron und liest scroll-padding
      // dabei. Danach geht es wieder weg, damit kein style-Attribut stehen
      // bleibt, wenn die Tastatur laengst zu ist (Review 01.12.2026).
      const klebt = leiste !== null && !element.hasAttribute('data-leiste-frei')
      if (klebt) {
        element.style.scrollPaddingBottom = `${leiste.offsetHeight + AUSSCHNITT_ABSTAND_PX}px`
      }
      // 'nearest': Ein Feld, das schon ganz zu sehen ist, bleibt stehen.
      feld.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (klebt) {
        element.style.removeProperty('scroll-padding-bottom')
        if (element.style.length === 0) element.removeAttribute('style')
      }
    }

    function anpassen() {
      if (!istTastaturOffen(sicht)) {
        for (const eigenschaft of AUSSCHNITT_EIGENSCHAFTEN) {
          element.style.removeProperty(eigenschaft)
        }
        if (element.style.length === 0) element.removeAttribute('style')
        return
      }
      // Gerundet und nur bei Aenderung geschrieben: offsetTop ist oft
      // gebrochen, und jedes Schreiben stoesst ein neues Layout an.
      const oben = `${Math.round(sicht.offsetTop) + AUSSCHNITT_ABSTAND_PX}px`
      const hoehe = `${Math.round(sicht.height) - 2 * AUSSCHNITT_ABSTAND_PX}px`
      if (element.style.top === oben && element.style.maxHeight === hoehe) return
      // Browser zentrieren den modalen <dialog> ueber `inset: 0` und
      // `margin: auto` (Befund D3, siehe die Klasse `m-auto` unten). Fuer die
      // Senkrechte wird genau das aufgehoben: oben fest, unten frei, kein
      // Rand. Waagerecht bleibt es beim Zentrieren.
      element.style.top = oben
      element.style.bottom = 'auto'
      element.style.marginTop = '0px'
      element.style.marginBottom = '0px'
      element.style.maxHeight = hoehe
    }

    function beiGroesse() {
      anpassen()
      pruefeLeiste()
      // Nur wenn sich die HOEHE geaendert hat (Tastatur auf, zu, anders hoch),
      // nicht bei jedem Melden: Kein Springen, waehrend jemand tippt.
      if (sicht.height === letzteHoehe) return
      letzteHoehe = sicht.height
      const fokus = document.activeElement
      if (fokus !== null && element.contains(fokus)) feldZeigen(fokus)
    }

    function beiFokus(ereignis: FocusEvent) {
      if (ereignis.target instanceof Element) feldZeigen(ereignis.target)
    }

    // Steht die Tastatur schon offen, wenn der Dialog aufgeht, gilt das
    // sofort und nicht erst beim naechsten Melden.
    anpassen()
    pruefeLeiste()
    // Die Leiste waechst auch beim Tippen, wenn „Rueckgeld“ dazukommt. jsdom
    // kennt keinen ResizeObserver.
    const waechter = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pruefeLeiste)
    if (leiste !== null) waechter?.observe(leiste)
    sicht.addEventListener('resize', beiGroesse)
    sicht.addEventListener('scroll', anpassen)
    element.addEventListener('focusin', beiFokus)
    return () => {
      waechter?.disconnect()
      element.removeAttribute('data-leiste-frei')
      sicht.removeEventListener('resize', beiGroesse)
      sicht.removeEventListener('scroll', anpassen)
      element.removeEventListener('focusin', beiFokus)
      element.removeAttribute('style')
    }
  }, [offen, tastaturfest])

  if (!offen) return null

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titelId}
      // `m-auto` nimmt zurueck, was Tailwinds Preflight mit `margin: 0` auf
      // `*` gesetzt hat (Befund D3): Browser zentrieren einen modalen
      // <dialog> ueber `inset: 0` UND `margin: auto` in ihrem eingebauten
      // Stylesheet — ohne diese Klasse steht er in der linken oberen Ecke.
      //
      // `overflow-y-auto` nur mit `tastaturfest`: Der Dialog ist dann
      // ausdruecklich selbst der Scrollbehaelter, an dem `DialogKnoepfe`
      // klebt. Die Browser tun das fuer einen modalen <dialog> zwar schon
      // von sich aus (gemessen in Chromium, Firefox und WebKit: overflow auto,
      // max-height calc(100% - 38px)), aber die Leiste soll nicht an einer
      // Vorgabe des eingebauten Stylesheets haengen.
      //
      // Seitlicher Abstand und Aussenrand (`max-w`, sonst die Vorgabe des
      // Browsers mit 2em) wachsen hoechstens bis zum Mass bei 320 px mit:
      // Bei 200 % Schrift blieben am Telefon sonst nur 152 px fuer den
      // Inhalt (Spezifikation 3.105).
      className={
        tastaturfest
          ? 'm-auto overflow-y-auto rounded-kachel border border-rand bg-flaeche px-[min(1.5rem,7.5vw)] py-6 max-w-[calc(100%-6px-min(2em,10vw))] text-text backdrop:bg-text/40'
          : 'm-auto rounded-kachel border border-rand bg-flaeche px-[min(1.5rem,7.5vw)] py-6 max-w-[calc(100%-6px-min(2em,10vw))] text-text backdrop:bg-text/40'
      }
    >
      <h2 id={titelId} className="text-lg font-semibold">
        {titel}
      </h2>
      <div className="mt-4">{children}</div>
    </dialog>
  )
}
