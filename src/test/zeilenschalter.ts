import { fireEvent } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * Prueft jede Zeile einer `kompaktliste` (Spez 3.99): Der Schalter zeigt auf
 * Zellen, die es gibt, klappt genau seine Zeile auf und wieder zu, und der
 * Knopf der Zeile steht nur dort, wo auch ein Schalter ihn zeigt. jsdom
 * rechnet kein Layout, deshalb misst der Test das Attribut fuer index.css.
 */
export function pruefeZeilenschalter(anzahl: number): void {
  const tabelle = document.querySelector('table.kompaktliste')
  expect(tabelle).not.toBeNull()
  const schalter = [...document.querySelectorAll<HTMLButtonElement>('table.kompaktliste .aufklappen')]
  expect(schalter).toHaveLength(anzahl)
  expect(new Set(schalter.map((s) => s.getAttribute('aria-label'))).size).toBe(anzahl)
  for (const s of schalter) {
    const zeile = s.closest('tr')!
    const andere = schalter.filter((a) => a !== s).map((a) => a.closest('tr')!)
    for (const id of s.getAttribute('aria-controls')!.split(' ')) {
      expect(document.getElementById(id)?.closest('tr')).toBe(zeile)
    }
    expect([zeile.dataset.offen, s.getAttribute('aria-expanded')]).toEqual(['false', 'false'])
    fireEvent.click(s)
    expect([zeile.dataset.offen, s.getAttribute('aria-expanded')]).toEqual(['true', 'true'])
    expect(andere.every((z) => z.dataset.offen === 'false')).toBe(true)
    fireEvent.click(s)
    expect(zeile.dataset.offen).toBe('false')
  }
  for (const zeile of document.querySelectorAll('table.kompaktliste tbody tr')) {
    const zelle = zeile.querySelector('td[data-label="Aktionen"]')
    if (zelle !== null && zelle.childElementCount > 0) expect(zeile.querySelector('.aufklappen')).not.toBeNull()
  }
}
