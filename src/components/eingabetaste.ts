import type { KeyboardEvent } from 'react'

/**
 * Was die Eingabetaste der Bildschirmtastatur anzeigt (Attribut
 * `enterkeyhint`). Nur die drei Werte, die das Haus benutzt: `next` springt
 * weiter, `go` schickt am letzten Feld eines <form> ab, `done` schliesst die
 * Tastatur am letzten Feld eines Abschnitts ohne <form>.
 */
export type Eingabetastenhinweis = 'next' | 'go' | 'done'

/** Feldtypen, in denen Enter "weiter" heisst. Alles andere bleibt unberuehrt. */
const TEXTARTIG = new Set(['text', 'search', 'email', 'tel', 'password', 'url'])

/**
 * `input:not([type])` zaehlt mit: Mehrere Masken schreiben rohe <input> ohne
 * Typ, und der Browser behandelt sie als Textfeld. Gelesen wird das
 * ATTRIBUT, nicht `el.type`: Ein unbekannter Typ faellt dort still auf
 * "text" zurueck und wuerde sonst mitgenommen.
 */
function istTextartig(el: Element): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false
  const typ = el.getAttribute('type')
  return typ === null || TEXTARTIG.has(typ.toLowerCase())
}

/**
 * Ein Enter, auf das die Regel ueberhaupt antwortet: keine Zusatztaste, keine
 * abschliessende Komposition, noch nicht verhindert. Ausgelagert, damit eine
 * Maske mit eigenem Sonderfall (Abschlussdetail, Betrag -> Begruendung)
 * dieselben Ausnahmen achtet statt einer zweiten Fassung davon.
 */
/**
 * keyCode ist abgekuendigt (`npm run ts:veraltet` faengt jeden Zugriff), aber
 * der einzige Weg, ein Enter zu erkennen, das eine Komposition abschliesst,
 * auf Browsern, die `isComposing` dabei noch nicht setzen (aeltere
 * Android-Tastaturen und Safari melden dann 229). Gelesen wird deshalb ueber
 * eine eigene schmale Sicht auf das Ereignis statt ueber die abgekuendigte
 * Eigenschaft des DOM-Typs; der Wert ist derselbe.
 */
function imeTastencode(ereignis: object): number | undefined {
  return (ereignis as { keyCode?: number }).keyCode
}

/**
 * Ob ein Feld zu sehen ist. „Einkauf erfassen“ blendet eingeklappte Positionen
 * am Telefon per CSS aus (Spez 3.97); `focus()` auf ein solches Feld tut
 * nichts, und die Eingabetaste bliebe scheinbar stehen. Aeltere Browser (Safari
 * vor 17.4) und jsdom kennen `checkVisibility` nicht, dort zaehlt jedes Feld.
 */
function istZuSehen(el: HTMLInputElement): boolean {
  return typeof el.checkVisibility !== 'function' || el.checkVisibility()
}

export function istSchlichtesEnter(e: KeyboardEvent<HTMLElement>): boolean {
  if (e.key !== 'Enter') return false
  if (e.defaultPrevented) return false
  if (e.nativeEvent.isComposing || imeTastencode(e.nativeEvent) === 229) return false
  return !(e.shiftKey || e.ctrlKey || e.altKey || e.metaKey)
}

/**
 * Die Eingabetaste springt ins naechste Textfeld (Spez 3.50).
 *
 * Wird als `onKeyDown` an den CONTAINER gehaengt, an ein <form> oder an den
 * umschliessenden Abschnitt. Delegation statt eines Props an den
 * Feldkomponenten, weil an mehreren Stellen rohe <input> stehen; so lebt die
 * Regel an genau einer Stelle, und die Felder reichen nur `enterKeyHint`
 * durch.
 *
 * Ablauf: Gibt es im Container ein naechstes textartiges Feld, das weder
 * gesperrt noch schreibgeschuetzt noch ausgeblendet ist, wird Enter verhindert und der Fokus
 * dorthin gegeben. Im <form> ist das Verhindern Pflicht, sonst schickt der
 * Browser implizit ab. Gesperrte Felder fallen heraus, damit ein Enter
 * waehrend des Buchens nirgends landet, wo es einen zweiten Versuch ausloest.
 *
 * Am letzten Feld IM <form> greift der Handler nicht ein: Der Browser schickt
 * selbst ab, und die vorhandene Wache in `onSubmit` entscheidet. Bewusst kein
 * `requestSubmit()`: Es umginge einen gesperrten Standardknopf, die native
 * implizite Uebermittlung dagegen achtet ihn.
 *
 * Am letzten Feld OHNE <form> wird Enter verhindert und das Feld verlassen.
 * Die Tastatur geht zu, abgeschickt wird dort nie.
 *
 * Unberuehrt bleiben: jede andere Taste, Enter mit Zusatztaste, Enter, das
 * eine Komposition abschliesst (`isComposing` oder keyCode 229, etwa die
 * Autokorrektur unter Android oder eine Tastatur fuer asiatische Schriften),
 * ein schon verhindertes Enter und jedes Ziel, das kein textartiges <input>
 * ist (Knopf, select, textarea, radio, datetime-local).
 *
 * GRENZE: Am iPhone hat der Ziffernblock fuer inputMode decimal und numeric
 * keine Return-Taste. Dort wirken Hinweis und Sprung nur in den Textfeldern;
 * aus einem Betragsfeld heraus kommt niemand per Tastatur weiter.
 */
export function weiterMitEingabetaste(e: KeyboardEvent<HTMLElement>): void {
  if (!istSchlichtesEnter(e)) return

  const feld = e.target
  if (!(feld instanceof Element) || !istTextartig(feld)) return
  // Ein React-Portal meldet seine Tasten auch an Vorfahren, in deren DOM es
  // nicht steht. Der Container ist dann nicht zustaendig.
  if (!e.currentTarget.contains(feld)) return

  // Nur Felder desselben Formulars (oder, ohne <form>, ebenfalls ohne): Haengt
  // der Handler an einem Abschnitt UND an einem <form> darin, kommt Enter am
  // letzten Feld des <form> auch oben an. Der aeussere Aufruf duerfte dann
  // nicht in ein Feld hinter dem Formular springen, sonst schickte das
  // Formular nie ab.
  const kandidaten = Array.from(e.currentTarget.querySelectorAll('input')).filter(
    (el) => istTextartig(el) && !el.disabled && !el.readOnly && el.form === feld.form && istZuSehen(el),
  )
  // Das Ausgangsfeld selbst kann gesperrt sein und fehlt dann in der Liste;
  // gesucht wird deshalb nach DOM-Reihenfolge, nicht nach dem Index.
  const naechstes = kandidaten.find(
    (el) => (feld.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  )

  if (naechstes !== undefined) {
    e.preventDefault()
    naechstes.focus()
    return
  }

  if (feld.form === null) {
    e.preventDefault()
    feld.blur()
  }
}
