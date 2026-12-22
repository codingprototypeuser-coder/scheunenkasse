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
 * Eigenschaft `open`. `close()` loest dabei ein 'close'-Ereignis aus — aber
 * NUR, wenn der Dialog tatsaechlich offen war: Ein Browser kehrt bei
 * fehlendem `open`-Attribut ohne Ereignis zurueck, und diese Nachruestung
 * bildet genau das nach. Sie verschickt das Ereignis dabei SYNCHRON statt es
 * in eine Warteschlange zu stellen, wie ein Browser es fuer manche Ereignisse
 * taete — fuer die hiesigen Tests reicht das, macht die Nachruestung aber
 * nicht zu einer vollstaendigen Nachbildung. Dialog.tsx hoert seit Ruling R30
 * auf 'close' — als Netz fuer den Fall, dass ein Browser das Veto gegen das
 * Schliessen uebergeht; seine Aufraeumfunktion meldet den Hoerer ab, BEVOR
 * sie close() ruft, damit das programmatische Schliessen nicht im Kreis
 * laeuft. Das hier verschickte Ereignis ist also nicht mehr nur fuer
 * kuenftige Aufrufer da, sondern wird tatsaechlich gehoert.
 *
 * Jede der drei Methoden wird EINZELN gegen ihre eigene Abwesenheit geprueft,
 * statt gemeinsam hinter einer Pruefung auf `showModal`: Lieferte ein
 * kuenftiges jsdom nur eine der drei nach, wuerde diese Nachruestung sonst
 * entweder die schon vorhandene echte Umsetzung verdraengen oder die beiden
 * fehlenden weiterhin unversorgt lassen. Heute folgenlos — jsdom 28.1.0 hat
 * keine der drei —, aber die Wache je Methode kostet nichts.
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
}

if (typeof HTMLDialogElement.prototype.show !== 'function') {
  HTMLDialogElement.prototype.show = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
}

if (typeof HTMLDialogElement.prototype.close !== 'function') {
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    const warOffen = this.hasAttribute('open')
    this.removeAttribute('open')
    if (warOffen) {
      this.dispatchEvent(new Event('close'))
    }
  }
}

/*
 * jsdom kennt scrollIntoView nicht, setzeFokusInsBild ruft es. Am Element und
 * nicht an HTMLElement: Tests, die das Ziel des Rollens pruefen, setzen dort
 * ihre eigene Fassung und raeumen sie wieder ab.
 */
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = function () {}
}
