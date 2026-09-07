import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Geldfeld } from './Geldfeld'

/**
 * Gemessen wird das VERHALTEN des Feldes, nicht sein Aussehen: dass der
 * geparste Wert beim Verlassen zurueckgeschrieben wird, dass eine unlesbare
 * Eingabe stehen bleibt und ihren Satz ueber den Meldeweg aus Ruling R33
 * bekommt, dass `disabled` durchgereicht wird und dass das Feld ein TEXTFELD
 * mit Dezimal-Tastatur ist.
 *
 * Der Satz steht hier als LITERAL und nicht als Import aus geldwert.ts — ein
 * Test, der die Konstante importiert, prueft den Wortlaut nicht mit.
 *
 * Die Huelle haelt den Zustand, weil das Feld ihn NICHT haelt: Wert und Satz
 * gehoeren der aufrufenden Seite, sonst koennte diese beim Absenden nicht ein
 * zweites Mal pruefen (ein Klick auf "Speichern" loest kein Verlassen aus).
 */
const GELD_SATZ = 'Bitte einen Betrag wie 3,50 eingeben.'

function Huelle({ disabled, className }: { disabled?: boolean; className?: string }) {
  const [wert, setWert] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)

  return (
    <Geldfeld
      beschriftung="Gegeben"
      wert={wert}
      fehler={fehler}
      onWert={setWert}
      onFehler={setFehler}
      disabled={disabled}
      className={className}
    />
  )
}

describe('Geldfeld — Text hinein, Cent hinaus', () => {
  it('schreibt ohne das Prop nichts Fremdes in die Klassenliste', () => {
    // Die Gegenprobe zum Fall darueber, und sie hat einen konkreten Gegner:
    // Ohne die Vorbelegung `className = ''` stuende in der Liste jeder
    // Verwaltungsmaske das Wort „undefined“ — folgenlos im Aussehen, aber ein
    // stiller Hinweis darauf, dass hier eine Zeichenkette zusammengesetzt wird,
    // die niemand geprueft hat.
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben')
    expect(feld.className).not.toContain('undefined')
    expect(feld.className).not.toContain('min-h-touch-kasse')
  })

  it('haengt ein durchgereichtes className an seine eigene Klassenliste', () => {
    // WOFUER: Der Entwurf verlangt fuer die ganze Kasse ein Beruehrungsziel von
    // 52 px, das Feld bringt fest 44 px mit — und ohne dieses Prop kann die
    // Kasse es nicht heben. Die Verwaltungsmasken uebergeben nichts und bleiben
    // dabei bei 44 px, wie index.css es ausdruecklich vorsieht.
    //
    // Zugesichert wird die KLASSE am Element, nicht die Hoehe: jsdom rechnet
    // kein Layout. Und die eigene Klasse bleibt daneben stehen — ein
    // className, das die Liste ERSETZTE, naehme dem Feld Rahmen und Polster.
    render(<Huelle className="min-h-touch-kasse" />)

    const feld = screen.getByLabelText('Gegeben')
    expect(feld.className).toContain('min-h-touch-kasse')
    expect(feld.className).toContain('rounded-kachel')
  })

  it('schreibt den geparsten Wert beim Verlassen zurueck — 3,456 wird 3456,00', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: '3,456' } })
    fireEvent.blur(feld)

    // Der Grenzfall aus dem Kopfkommentar von money.ts: drei Nachkommastellen
    // gibt es bei Euro nicht, die Ziffernfolge ist eine Tausendergruppe. Die
    // Ruecknahme funktioniert nur, weil das Feld den geparsten Wert wirklich
    // zurueckschreibt — wer sich vertippt hat, SIEHT es und korrigiert.
    // centAlsDezimal, nicht formatCent: ohne Tausenderpunkt und ohne Euro.
    expect(feld.value).toBe('3456,00')
  })

  it('meldet den Fehlersatz und verknuepft ihn mit seinem Feld', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben') as HTMLInputElement
    fireEvent.change(feld, { target: { value: 'drei fuffzig' } })
    fireEvent.blur(feld)

    // Ruling R33: Ohne Meldeweg endet "Speichern" am Screenreader an einem
    // still gesperrten Knopf — der Grund steht am Bildschirm und wird nie
    // vorgelesen.
    const meldung = screen.getByRole('alert')
    expect(meldung.textContent).toBe(GELD_SATZ)
    // Der TEXT bleibt stehen: Wer sich vertippt hat, soll sehen, was er
    // getippt hat, statt vor einem geleerten Feld zu sitzen.
    expect(feld.value).toBe('drei fuffzig')
    expect(feld.getAttribute('aria-invalid')).toBe('true')
    expect(meldung.getAttribute('id')).not.toBeNull()
    expect(feld.getAttribute('aria-describedby')).toBe(meldung.getAttribute('id'))

    fireEvent.change(feld, { target: { value: '3,50' } })

    // Nach der Korrektur ist die Markierung weg — sonst bliebe das Feld
    // dauerhaft als fehlerhaft angesagt und die Schaltflaeche gesperrt.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(feld.getAttribute('aria-invalid')).toBe('false')
    expect(feld.getAttribute('aria-describedby')).toBeNull()
  })

  it('ist mit disabled gesperrt und ohne disabled frei', () => {
    // BEIDE HAELFTEN, sonst kann der Fall nicht scheitern: Ein fest
    // verdrahtetes `disabled` am <input> bestuende die erste Haelfte allein.
    // Ruling R48/R86 — Eingabefelder werden waehrend einer Buchung gesperrt,
    // Knoepfe nicht.
    const ohne = render(<Huelle />)
    expect((screen.getByLabelText('Gegeben') as HTMLInputElement).disabled).toBe(false)
    ohne.unmount()

    render(<Huelle disabled />)
    expect((screen.getByLabelText('Gegeben') as HTMLInputElement).disabled).toBe(true)
  })

  it('traegt inputMode decimal und kein type number', () => {
    render(<Huelle />)

    const feld = screen.getByLabelText('Gegeben')
    // Die Dezimal-Tastatur am Telefon ist der Grund, aus dem das Feld
    // ueberhaupt ein inputMode traegt.
    expect(feld.getAttribute('inputmode')).toBe('decimal')
    // KEIN type="number": Das Feld nimmt deutsche Schreibweise mit Komma
    // entgegen, und ein Zahlenfeld verwirft sie je nach Gebietsschema des
    // Browsers stillschweigend. Bewusst `not.toBe('number')` und nicht
    // `toBe('text')` — das Feld setzt heute gar kein type-Attribut.
    expect(feld.getAttribute('type')).not.toBe('number')
  })
})
