import { createRef } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Knopf } from './Knopf'

/**
 * Drei Zusicherungen an die Schaltflaeche des Hauses, die Etappe 5 braucht:
 *
 *   - DAS REF. Der Kassieren-Knopf holt sich den Fokus zurueck, nachdem der
 *     Bezahlen-Dialog geschlossen hat; dafuer muss `<Knopf ref={…}>` beim
 *     <button> ankommen. React 19 reicht `ref` als gewoehnliches Prop durch
 *     {...rest} — der Weg dahin ist also schon offen, die Typen waren es
 *     nicht (siehe den Kommentar an der Props-Zeile in Knopf.tsx).
 *   - DIE SPERRE OHNE `disabled`. Ruling R84/R87: Ein Knopf, der den Fokus
 *     traegt, wird nie `disabled`, sondern `aria-disabled` — und muss trotzdem
 *     zeigen, dass er gesperrt ist.
 *   - DIE BETONUNG. Genau ein Hauptknopf je Flaeche; die Farbe kommt aus einem
 *     Token, nie aus einem Farbwert im Code.
 */
describe('Knopf', () => {
  it('reicht ein ref an den <button> durch', () => {
    const ref = createRef<HTMLButtonElement>()

    render(<Knopf ref={ref}>Kassieren</Knopf>)

    // Nicht bloss "irgendein Element": GENAU der gerenderte Knopf. Ein ref,
    // das auf den umgebenden Baum zeigte, brachte den Fokus nicht zurueck.
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Kassieren' }))
    expect(ref.current?.tagName).toBe('BUTTON')
  })

  it('traegt aria-disabled weiter und dimmt damit', () => {
    // BEIDE HAELFTEN, sonst kann der Fall nicht scheitern: Die Klasse steht
    // unbedingt im className und bestuende jede Pruefung auch ohne das Prop.
    // Erst das durchgereichte Attribut daneben unterscheidet.
    const ohne = render(<Knopf>Buchen</Knopf>)
    expect(screen.getByRole('button', { name: 'Buchen' }).getAttribute('aria-disabled')).toBeNull()
    ohne.unmount()

    render(<Knopf aria-disabled>Buchen</Knopf>)

    const knopf = screen.getByRole('button', { name: 'Buchen' })
    expect(knopf.getAttribute('aria-disabled')).toBe('true')
    // Und er SIEHT gesperrt aus. Ohne diese Klasse saehe ein aria-disabled
    // gesperrter Knopf bedienbar aus und taete auf Klick nichts.
    expect(knopf.className).toContain('aria-disabled:opacity-50')
    // `disabled` bleibt aus — der Knopf behaelt Fokus und Tabreihenfolge
    // (Ruling R84).
    expect((knopf as HTMLButtonElement).disabled).toBe(false)
  })

  it('traegt bei betonung="haupt" das Primaer-Token und sonst nicht', () => {
    const zweit = render(<Knopf>Zurück</Knopf>)
    expect(screen.getByRole('button', { name: 'Zurück' }).className).not.toContain('bg-primaer')
    zweit.unmount()

    render(<Knopf betonung="haupt">Kassieren</Knopf>)

    expect(screen.getByRole('button', { name: 'Kassieren' }).className).toContain('bg-primaer')
  })

  it('setzt das Symbol vor das Wort, ohne den zugaenglichen Namen zu aendern', () => {
    render(<Knopf symbol="bearbeiten">Bearbeiten</Knopf>)

    const knopf = screen.getByRole('button', { name: 'Bearbeiten' })
    const svg = knopf.firstElementChild
    expect(svg?.tagName.toLowerCase()).toBe('svg')
    expect(svg?.getAttribute('aria-hidden')).toBe('true')
    expect(knopf.className).toContain('inline-flex')
  })

  it('laesst einen Knopf ohne Symbol in der bisherigen Bauform', () => {
    render(<Knopf>Speichern</Knopf>)

    const knopf = screen.getByRole('button', { name: 'Speichern' })
    expect(knopf.querySelector('svg')).toBeNull()
    expect(knopf.className).not.toContain('inline-flex')
  })

  it('faerbt die Gefahr-Betonung mit dem Token gefahr', () => {
    render(<Knopf betonung="gefahr">Löschen</Knopf>)

    expect(screen.getByRole('button', { name: 'Löschen' }).className).toContain('bg-gefahr')
  })
})
