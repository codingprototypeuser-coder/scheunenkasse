import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Getraenkename } from './Getraenkename'

describe('Getraenkename', () => {
  it('setzt die Groesse in einen Abschnitt, der nicht umbricht', () => {
    const { container } = render(<p><Getraenkename bezeichnung="Carlsberg alkoholfrei" groesse="0,5 l" /></p>)
    const groesse = container.querySelector('span span')
    expect(groesse?.textContent).toBe('0,5 l')
    expect(groesse?.className).toBe('whitespace-nowrap')
  })

  it('hat denselben Text wie artikelName, mit normalen Leerzeichen', () => {
    const { container } = render(<p><Getraenkename bezeichnung="Carlsberg alkoholfrei" groesse="0,5 l" /></p>)
    expect(container.textContent).toBe('Carlsberg alkoholfrei 0,5 l')
  })

  it('zeigt ohne Groesse nur die Bezeichnung, ohne haengendes Leerzeichen und ohne Abschnitt', () => {
    const { container } = render(<p><Getraenkename bezeichnung="Pils" groesse={null} /></p>)
    expect(container.textContent).toBe('Pils')
    expect(container.querySelector('span span')).toBeNull()
  })

  it('bleibt EIN Element, damit ein Flex-Elternteil Text und Groesse nicht trennt', () => {
    // Karten-td unter 48rem ist display:flex (index.css); ein Fragment
    // wuerde dort zu zwei Flex-Elementen ohne Leerzeichen dazwischen.
    const { container } = render(<p><Getraenkename bezeichnung="Pils" groesse="0,5 l" /></p>)
    const p = container.firstElementChild
    expect(p?.childNodes).toHaveLength(1)
    expect(p?.firstElementChild?.tagName).toBe('SPAN')
  })
})
