import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { Schnellzugriff } from './Schnellzugriff'
import { SCHNELL } from '../lib/navigation'
import type { Schnellfeld } from '../lib/navigation'

// Die Benutzerfelder: die ohne Mindestrolle.
const FELDER: Schnellfeld[] = SCHNELL.filter((feld) => feld.ab === undefined)

function baue(offen = false) {
  const onWechsel = vi.fn()
  const beiPunkt = vi.fn()
  const ergebnis = render(
    <MemoryRouter>
      <Schnellzugriff felder={FELDER} offen={offen} onWechsel={onWechsel} beiPunkt={beiPunkt} />
    </MemoryRouter>,
  )
  return { onWechsel, beiPunkt, container: ergebnis.container }
}

describe('Schnellzugriff', () => {
  it('rendert vier Links mit den Namen der Benutzerfelder und ihrem Ziel als href', () => {
    baue()

    const links = within(screen.getByRole('list', { name: 'Schnell' })).getAllByRole('link')

    expect(links.map((link) => link.textContent)).toEqual([
      'Geld ein- oder austragen',
      'Kasse',
      'Geld in den Tresor geben',
      'Bruch eintragen',
    ])
    expect(links.map((link) => link.getAttribute('href'))).toEqual(FELDER.map((feld) => feld.zu))
  })

  it('benennt die Liste „Schnell“', () => {
    baue()

    expect(screen.getByRole('list', { name: 'Schnell' })).toBeDefined()
  })

  it('traegt nirgends das Attribut hidden', () => {
    const { container } = baue(false)

    expect(container.querySelector('[hidden]')).toBeNull()
  })

  it('schaltet die Liste ab 64rem ueber lg:hidden und lg:flex', () => {
    const zu = baue(false)
    // Ganze Klassennamen: `lg:flex` steckt sonst auch in `lg:flex-col`.
    const klassen = (liste: HTMLElement) => liste.className.split(/\s+/)
    expect(klassen(screen.getByRole('list', { name: 'Schnell' }))).toContain('lg:hidden')
    expect(klassen(screen.getByRole('list', { name: 'Schnell' }))).not.toContain('lg:flex')
    zu.container.remove()

    baue(true)
    const offen = klassen(screen.getAllByRole('list', { name: 'Schnell' }).at(-1) as HTMLElement)
    expect(offen).toContain('lg:flex')
    expect(offen).not.toContain('lg:hidden')
  })

  it('wechselt ueber den Knopf und schliesst mit Escape', () => {
    const zu = baue(false)
    fireEvent.click(screen.getByRole('button', { name: 'Schnell' }))
    expect(zu.onWechsel).toHaveBeenCalledWith(true)
    zu.container.remove()

    const auf = baue(true)
    fireEvent.click(screen.getAllByRole('button', { name: 'Schnell' }).at(-1) as HTMLElement)
    expect(auf.onWechsel).toHaveBeenCalledWith(false)

    auf.onWechsel.mockClear()
    fireEvent.keyDown(screen.getAllByRole('button', { name: 'Schnell' }).at(-1) as HTMLElement, {
      key: 'Escape',
    })
    expect(auf.onWechsel).toHaveBeenCalledWith(false)
  })

  it('meldet einen Klick auf „Geld ein- oder austragen“ mit dem Ziel an beiPunkt', () => {
    const { beiPunkt } = baue()

    fireEvent.click(screen.getByRole('link', { name: 'Geld ein- oder austragen' }))

    expect(beiPunkt).toHaveBeenCalledTimes(1)
    expect(beiPunkt.mock.calls[0]?.[1]).toBe('/abschluss?aktion=geld')
  })
})
