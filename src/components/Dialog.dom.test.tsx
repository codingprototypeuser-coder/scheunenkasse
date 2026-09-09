import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Dialog } from './Dialog'

/**
 * Diese Datei prueft NICHT die Fokusfalle: jsdom kennt showModal() nicht und
 * setzt sie nicht um (siehe die Nachruestung in src/test/setupDom.ts). Ein
 * Test darueber wuerde die Nachruestung pruefen, nicht den Browser.
 */

describe('Dialog', () => {
  it('rendert die Kinder, wenn offen', () => {
    render(
      <Dialog offen titel="Titel" onSchliessen={vi.fn()}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(screen.getByText('Inhalt des Dialogs')).toBeDefined()
    expect(screen.getByText('Titel')).toBeDefined()
  })

  it('rendert nichts, wenn geschlossen', () => {
    const { container } = render(
      <Dialog offen={false} titel="Titel" onSchliessen={vi.fn()}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(screen.queryByText('Inhalt des Dialogs')).toBeNull()
    expect(container.querySelector('dialog')).toBeNull()
  })

  it('ruft onSchliessen beim Abbruchereignis, das der Browser bei Escape ausloest', () => {
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    expect(dialogElement).not.toBeNull()

    // Ein echter Browser loest bei Escape auf einem modalen <dialog> zuerst
    // dieses 'cancel'-Ereignis aus und schliesst danach. Der Test schickt
    // genau dieses Ereignis los, nicht 'close' — 'close' feuert auch beim
    // programmatischen Schliessen und wuerde hier nichts Browserechtes pruefen.
    dialogElement?.dispatchEvent(new Event('cancel', { cancelable: true }))

    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })

  it('gibt den Fokus beim Schliessen ueber offen=false ans ausloesende Element zurueck', () => {
    // Der Uebergang, den Ruling R14 beschreibt: Die Elternkomponente schliesst
    // ueber offen=false (z. B. ein Speichern-Knopf in den Kindern), NICHT ueber
    // das 'cancel'-Ereignis. React nimmt den <dialog>-Knoten dabei schon in
    // seiner Mutationsphase aus dem Dokument, bevor die Aufraeumfunktion des
    // Effekts laeuft — der native Fokus-Rueckgabeschritt von close() griffe an
    // dieser Stelle nicht mehr, weil der Fokus zu diesem Zeitpunkt nicht mehr
    // im Dialog steht. Deshalb haelt Dialog.tsx das ausloesende Element selbst
    // fest und ruft beim Schliessen ausdruecklich .focus() darauf.
    function Testkomponente() {
      const [offen, setOffen] = useState(false)
      return (
        <>
          <button onClick={() => setOffen(true)}>Oeffnen</button>
          <Dialog offen={offen} titel="Titel" onSchliessen={() => setOffen(false)}>
            <button onClick={() => setOffen(false)}>Speichern</button>
          </Dialog>
        </>
      )
    }

    render(<Testkomponente />)

    const oeffnenKnopf = screen.getByRole('button', { name: 'Oeffnen' })
    oeffnenKnopf.focus()
    // fireEvent statt .click(): Nur so ist die dadurch ausgeloeste
    // Zustandsaenderung (und der Dialog-Effekt, der daraufhin laeuft) beim
    // naechsten Ausdruck bereits verarbeitet.
    fireEvent.click(oeffnenKnopf)

    // Simuliert, was ein echter Browser durch die Fokusfalle ohnehin taete:
    // Der Fokus wandert waehrend der Dialog offen ist auf ein Element darin.
    // jsdom setzt die Fokusfalle nicht um (siehe Kommentar oben), deshalb
    // muss der Test das hier von Hand herstellen, um die Rueckgabe ehrlich zu
    // pruefen — sonst waere die Zusicherung unten wahr, selbst wenn
    // Dialog.tsx den Fokus nie zurueckgeben wuerde.
    const speichernKnopf = screen.getByRole('button', { name: 'Speichern' })
    speichernKnopf.focus()

    fireEvent.click(speichernKnopf)

    expect(document.activeElement).toBe(oeffnenKnopf)
  })
})

/**
 * Ruling R30 — das Veto gegen das Schliessen.
 *
 * Was jsdom hier NICHT abbildet und was diese Tests deshalb NICHT belegen:
 * Die Nachruestung in src/test/setupDom.ts schliesst nach einem 'cancel'
 * nicht von selbst (sie sagt das ausdruecklich). Ein echter Browser tut
 * genau das — er loest 'cancel' aus und schliesst danach SELBST, sofern
 * niemand widerspricht. Messbar ist hier deshalb nur, ob der Dialog
 * widerspricht (`defaultPrevented`), nicht, ob der Browser gehorcht. Der
 * zweite Teil — was passiert, wenn er es nicht tut — steht in den Tests
 * darunter, die das Schliessen wider Veto von Hand nachstellen.
 */
describe('Dialog — Veto gegen das Schliessen (R30)', () => {
  it('widerspricht dem Abbruch, wenn schliessbar false ist', () => {
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" schliessbar={false} onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    const ereignis = new Event('cancel', { cancelable: true })
    dialogElement?.dispatchEvent(ereignis)

    // preventDefault ist der Plattformweg: Ohne ihn schliesst der Browser
    // nach diesem Ereignis selbst, und der React-Zustand liefe der
    // Wirklichkeit hinterher.
    expect(ereignis.defaultPrevented).toBe(true)
    expect(onSchliessen).not.toHaveBeenCalled()
    expect(dialogElement?.hasAttribute('open')).toBe(true)
  })

  it('laesst den Abbruch in der Vorgabe durch', () => {
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const ereignis = new Event('cancel', { cancelable: true })
    container.querySelector('dialog')?.dispatchEvent(ereignis)

    expect(ereignis.defaultPrevented).toBe(false)
    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })

  it('folgt einem Schliessen, das der Browser wider das Veto durchsetzt', () => {
    // Browser halten das Veto nicht absolut: Ein zweites Escape ohne
    // Nutzeraktivierung dazwischen schliesst trotzdem (Close-Watcher-Regel).
    // Ohne diesen Hoerer bliebe `offen` true, waehrend das open-Attribut weg
    // ist — der Effekt haengt an [offen] und liefe nie wieder, die Maske
    // waere bis zum Neuladen der Seite unsichtbar.
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" schliessbar={false} onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    dialogElement?.dispatchEvent(new Event('close'))

    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })

  it('meldet das Schliessen durch die Elternkomponente NICHT zurueck', () => {
    // Sonst liefe die Komponente mit sich selbst im Kreis: Der Eltern setzt
    // offen=false, die Aufraeumfunktion ruft close(), das loest 'close' aus,
    // und der Hoerer meldete dem Eltern etwas, das er gerade selbst getan
    // hat. Deshalb geht der Hoerer in der Aufraeumfunktion VOR close() ab.
    const onSchliessen = vi.fn()
    const { rerender } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    rerender(
      <Dialog offen={false} titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(onSchliessen).not.toHaveBeenCalled()
  })
})

describe('Dialog — eine Meldung je Schliessvorgang (R30)', () => {
  it('meldet den Escape-Pfad nur einmal, obwohl cancel und close nacheinander feuern', () => {
    // Das ist die Abfolge, die ein echter Browser auf dem gewoehnlichen
    // Escape-Pfad erzeugt: erst 'cancel', dann schliesst er selbst, dann
    // 'close'. Beide Ereignisse verschickt dieser Test von Hand und beruehrt
    // die Nachruestung in src/test/setupDom.ts damit gar nicht — gemessen
    // wird allein, dass Dialog.tsx daraus EINE Meldung macht. Ohne die Marke
    // liefe onSchliessen zweimal, und ein Aufrufer, der beim Schliessen mehr
    // tut als Zustand zu setzen, taete es doppelt.
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    dialogElement?.dispatchEvent(new Event('cancel', { cancelable: true }))
    dialogElement?.removeAttribute('open')
    dialogElement?.dispatchEvent(new Event('close'))

    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })
})

describe('Dialog — das ueberholte close-Ereignis (Befund D2)', () => {
  it('meldet NICHT, wenn das close-Ereignis den Dialog offen antrifft', () => {
    // Der Fund der Handabnahme vom 09.09.2026: Unter `npm run dev` schloss
    // sich der Stornodialog 1 ms nach dem Oeffnen von selbst.
    //
    // Der Mechanismus: React ruft in der Entwicklung Effekt -> Aufraeumen ->
    // Effekt. Das Aufraeumen meldet den Hoerer ab und ruft close(); close()
    // stellt sein Ereignis aber in eine Warteschlange ("queues an element
    // task"), statt es sofort zu verschicken. Bis es feuert, hat der zweite
    // Effektlauf showModal() gerufen UND den Hoerer wieder angemeldet — der
    // faengt dann das Ereignis des ersten Laufs und meldet ein Schliessen,
    // das laengst ueberholt ist.
    //
    // WAS DIESER FALL BELEGT UND WAS NICHT: Er belegt die REGEL — ein
    // 'close' auf einem offenen Dialog wird verworfen. Er belegt NICHT den
    // StrictMode-Ablauf selbst: Die Nachruestung in src/test/setupDom.ts
    // verschickt 'close' SYNCHRON, die Verzoegerung des Browsers gibt es hier
    // gar nicht, und der Doppellauf liefe in jsdom auch ohne Wache sauber
    // durch. Der Beleg dafuer ist die Messung im Browser.
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    // Diese Zusicherung traegt ZWEI Lasten, und beide gehoeren hierher:
    //
    // Sie belegt, dass die Nachruestung in src/test/setupDom.ts beim
    // showModal() wirklich das open-Attribut setzt und jsdom es auf die
    // Eigenschaft `open` spiegelt — waere der Dialog schon zu, griffe die
    // Wache unten aus dem falschen Grund und der Fall waere blind.
    //
    // Und sie faengt ab, dass es den Dialogknoten ueberhaupt nicht gibt: Die
    // Optionalkette darunter liefe dann still ins Leere, `onSchliessen`
    // bliebe zwangslaeufig ungerufen, und der Fall meldete Erfolg, ohne die
    // Wache je ausgefuehrt zu haben.
    expect(dialogElement?.open).toBe(true)

    // ABSICHTLICH OHNE removeAttribute('open') — genau darin unterscheidet
    // sich dieser Fall von den beiden darueber, die das ehrliche Schliessen
    // eines Browsers nachstellen.
    dialogElement?.dispatchEvent(new Event('close'))

    expect(onSchliessen).not.toHaveBeenCalled()
    expect(dialogElement?.open).toBe(true)
  })

  it('meldet weiterhin, sobald das Ereignis einen geschlossenen Dialog antrifft', () => {
    // Die Gegenkontrolle zur Wache: Sie darf nur das ueberholte Ereignis
    // schlucken. Ein Browser, der den Dialog wirklich geschlossen hat, nimmt
    // das open-Attribut VOR dem Ereignis weg — dieser Weg muss offen
    // bleiben, sonst waere die Maske nach einem erzwungenen Schliessen
    // unsichtbar und `offen` stuende weiter auf true.
    const onSchliessen = vi.fn()
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={onSchliessen}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    const dialogElement = container.querySelector('dialog')
    dialogElement?.removeAttribute('open')
    dialogElement?.dispatchEvent(new Event('close'))

    expect(onSchliessen).toHaveBeenCalledTimes(1)
  })
})

describe('Dialog — die Zentrierung des modalen Rahmens (Befund D3)', () => {
  it('traegt m-auto, das die Randvorgabe von Tailwinds Preflight zuruecknimmt', () => {
    // Chrome, Firefox und Safari zentrieren einen modalen <dialog> in ihrem
    // eingebauten Stylesheet ueber `inset: 0` zusammen mit `margin: auto`.
    // Tailwinds Preflight setzt aber `margin: 0` auf `*` (gemessen im
    // gebauten CSS, `dist/assets/index-*.css`) und ueberschreibt genau das —
    // deshalb stand der Dialog bei 390 px UND bei 680 px auf x=0, y=0. Es ist
    // keine Schmalbild-Sache und nichts Chrome-Eigenes.
    //
    // WAS DIESER FALL BELEGT UND WAS NICHT: Er haelt die KLASSE fest, nicht
    // die Zentrierung. jsdom rechnet kein Layout; `getBoundingClientRect()`
    // liefert hier ueberall Nullen. Dieselbe Grenze hat UI-Fall 23a, der
    // deshalb eine Farbklasse prueft statt einer Farbe. Der Beleg fuer die
    // Wirkung ist die Messung im Browser — dieser Fall verhindert nur, dass
    // die Klasse bei einem spaeteren Umbau still verschwindet.
    const { container } = render(
      <Dialog offen titel="Titel" onSchliessen={vi.fn()}>
        <p>Inhalt des Dialogs</p>
      </Dialog>,
    )

    expect(container.querySelector('dialog')?.classList.contains('m-auto')).toBe(true)
  })
})
