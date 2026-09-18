import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Aussenseite } from './Aussenseite'

describe('Aussenseite', () => {
  it('zeigt den Inhalt der Seite im Hauptbereich', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    expect(screen.getByRole('main').textContent).toContain('Formular')
  })

  it('stellt die Buehne als Banner vor den Hauptbereich', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    expect(screen.getByRole('banner').textContent).toContain('Scheunenkasse')
  })

  it('macht den Schriftzug zur Ueberschrift, wenn die Seite keine eigene bringt', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Scheunenkasse')
  })

  it('laesst den Schriftzug stehen, aber nicht als Ueberschrift, wenn die Seite ihre eigene bringt', () => {
    render(
      <Aussenseite ueberschrift="seite">
        <h1>Passwort neu setzen</h1>
      </Aussenseite>,
    )
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Passwort neu setzen')
    expect(screen.getByText('Scheunenkasse')).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Scheunenkasse' })).toBeNull()
  })

  it('nennt die Zeile des Hauses unter dem Schriftzug', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    expect(
      screen.getByText('Getränkeverkauf am Tresen — Bestand, Abschluss, Übergabe.'),
    ).toBeDefined()
  })

  it('haelt Hauszeichen und Schmuck aus dem Zugaenglichkeitsbaum heraus', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    // Das Hauszeichen steht direkt ueber dem Schriftzug, der dasselbe Wort
    // sagt; das Korn und die Scheine sagen gar nichts. Kein Bild im Baum.
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    const svgs = document.querySelectorAll('svg')
    expect(svgs.length).toBeGreaterThan(0)
    for (const svg of svgs) expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('bewegt den Schein nur, wenn das Geraet Bewegung erlaubt', () => {
    render(
      <Aussenseite ueberschrift="schriftzug">
        <p>Formular</p>
      </Aussenseite>,
    )
    const bewegt = [...document.querySelectorAll('[class*="animate-"]')]
    expect(bewegt.length).toBeGreaterThan(0)
    for (const element of bewegt) {
      const animationen = element.className.split(/\s+/).filter((k) => k.includes('animate-'))
      expect(animationen.length).toBeGreaterThan(0)
      for (const klasse of animationen) expect(klasse.startsWith('motion-safe:')).toBe(true)
    }
  })
})
