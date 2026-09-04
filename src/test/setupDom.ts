import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

/**
 * Nach jedem Komponententest den Baum abraeumen.
 *
 * Die Testing Library taete das von selbst — aber nur, wenn ein globales
 * afterEach existiert. `globals: true` steht in vitest.config.ts am
 * Wurzelknoten und gilt nicht fuer die einzelnen Projekte darunter; im
 * Projekt 'komponenten' gibt es also kein globales afterEach.
 *
 * Ohne das Abraeumen haengen die Baeume aller bisherigen Tests noch im
 * document, und die naechste Abfrage scheitert mit "Found multiple elements".
 * Das Fehlerbild deutet auf die Komponente statt auf die Testeinrichtung —
 * deshalb steht der Grund hier ausgeschrieben.
 */
afterEach(cleanup)

/**
 * Nachruestung von <dialog> fuer jsdom (Ruling R6).
 *
 * Empirisch geprueft, nicht vermutet: In jsdom 28 (dem hier verwendeten Stand)
 * ist `typeof document.createElement('dialog').showModal` gleich `undefined`.
 * Ohne diese Nachruestung scheitern alle Dialog-Tests mit
 * "showModal is not a function" — nicht weil die Komponente falsch waere,
 * sondern weil die Testumgebung das native Element nur teilweise nachbaut.
 *
 * Sie deckt ABSICHTLICH nur das ab, was ein Komponententest braucht:
 * `showModal`, `show`, `close` und die (von jsdom bereits reflektierte)
 * Eigenschaft `open`. `close()` loest dabei ein 'close'-Ereignis aus, wie der
 * Browser es tut — Dialog.tsx selbst hoert darauf NICHT (siehe die
 * Begruendung dort), aber ein Aufrufer, der es taete, soll sich auf einen
 * echten Browser verlassen koennen.
 *
 * Was hier NICHT nachgebaut wird, weil jsdom kein Layout kennt und es deshalb
 * unmoeglich waere, es ehrlich zu pruefen:
 * - die Fokusfalle (Tab bleibt innerhalb des Dialogs gefangen)
 * - das automatische Ereignis 'cancel' bei der Escape-Taste — Dialog.dom.test.tsx
 *   schickt dieses Ereignis deshalb selbst los, statt eine Tastenabfangroutine
 *   nachzubauen, die im echten Browser gar nicht existiert
 * - ::backdrop und das Verhindern von Interaktion ausserhalb des Dialogs
 *
 * Ein Test ueber diese Punkte wuerde nur die Nachruestung pruefen, nicht den
 * Browser — deshalb gibt es hier keinen.
 */
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }

  HTMLDialogElement.prototype.show = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }

  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}
