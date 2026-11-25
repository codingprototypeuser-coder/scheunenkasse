import { describe, expect, it } from 'vitest'
import css from './index.css?raw'

// Die Wurzelhoehe ist Quelltext, kein Layout: jsdom rechnet keine Stylesheets,
// und Playwright kennt kein Safari, dessen Adressleiste einklappt. Geprueft
// wird deshalb die Regel selbst — als Zusage, die niemand beim Aufraeumen
// still zuruecknimmt.
describe('Wurzelhoehe (index.css)', () => {
  it('gibt html, body und #root genau height: 100dvh', () => {
    // HANDABNAHME AM iPHONE (18.09.2026): In Safari blieb unter der Kasse ein
    // hintergrundfarbener Streifen, sobald die Adressleiste eingeklappt war —
    // als Home-Bildschirm-App und in Chrome nicht. `height: 100%` an der
    // Wurzel folgt dem Anfangsblock, und der ist das KLEINE Sichtfeld (das
    // mit Leiste); er waechst beim Einklappen nicht mit. `100dvh` folgt dem
    // jeweiligen Sichtfeld. GENAU eine Zeile, kein `100%` als Rueckfall
    // davor: Der Optimierer hinter Tailwind entfernt sie im Build ohnehin
    // (gemessen), und eine Quellzeile ohne Wirkung im Bundle waere eine
    // Behauptung ohne Deckung — die Begruendung steht in index.css.
    const regel = css.match(/html,\s*body,\s*#root\s*\{([^}]*)\}/)
    expect(regel).not.toBeNull()
    const zeilen = (regel?.[1] ?? '')
      .split(';')
      .map((z) => z.replace(/\/\*[\s\S]*?\*\//g, '').trim())
      .filter((z) => z.length > 0)
    expect(zeilen).toEqual(['height: 100dvh'])
  })
})

// Die Scheine der Aussenseite (src/components/Aussenseite.tsx) bewegen sich
// ausschliesslich per transform. jsdom rechnet keine Animation, und ein
// Bildschirmfoto zeigt nicht, WAS animiert wird — nur dass es sich bewegt.
// Geprueft werden deshalb die Keyframes selbst: Wer dort `filter`,
// `background-position` oder `opacity` nachruestet, laesst ein Telefon am
// Tresen jede Sekunde neu malen; die Zusage steht am Token in index.css.
describe('Schein der Aussenseite (index.css)', () => {
  it('animiert in den Keyframes schein ausschliesslich transform', () => {
    const keyframes = css.match(/@keyframes\s+schein\s*\{([\s\S]*?)\}\s*\}/)
    expect(keyframes).not.toBeNull()
    const eigenschaften = [...(keyframes?.[1] ?? '').matchAll(/([a-z-]+)\s*:/g)].map((t) => t[1])
    expect(eigenschaften.length).toBeGreaterThan(0)
    expect(new Set(eigenschaften)).toEqual(new Set(['transform']))
  })

  it('bindet die Animation als Token, damit motion-safe:animate-schein entsteht', () => {
    expect(css).toMatch(/--animate-schein:\s*schein\s/)
  })
})

// Die Inhaltsflaeche der Verwaltung hat seit Spezifikation 3.9 keine
// Breitengrenze mehr (Shell.tsx). Diese Regel ist der Gegenpart: Absaetze und
// Bezeichnung-Wert-Listen behalten eine lesbare Zeilenlaenge. Wer sie beim
// Aufraeumen streicht, macht aus jeder Hilfekarte 250 Zeichen lange Zeilen.
describe('Lesebreite im Seiteninhalt (index.css)', () => {
  it('begrenzt Absaetze, Bezeichnung-Wert-Listen und den Hilfetext auf 75ch', () => {
    const regel = css.match(/\.seiteninhalt :where\(p, dl\),\s*\.fliesstext > \*\s*\{([^}]*)\}/)
    expect(regel).not.toBeNull()
    expect(regel?.[1]?.trim()).toBe('max-inline-size: 75ch;')
  })
})
