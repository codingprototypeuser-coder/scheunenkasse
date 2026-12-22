import { describe, expect, it } from 'vitest'
import css from './index.css?raw'

const QUELLEN = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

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

  // Spez 3.106: Am Rechner lagen sonst rund 1000 px zwischen Name und Feld.
  it.each([
    './pages/Abschluss.tsx',
    './pages/verwaltung/InventurNeu.tsx',
    './pages/verwaltung/Zaehlung.tsx',
    './pages/verwaltung/PreislisteDetail.tsx',
  ])('begrenzt die Zaehlliste in %s auf dieselbe Breite', (datei) => {
    expect(css).toMatch(/@utility max-w-zaehlliste \{\s*max-inline-size: 75ch;\s*\}/)
    expect(QUELLEN[datei]).toMatch(/className="[^"]*\bmax-w-zaehlliste\b/)
  })
})

// Spez 3.104: `warnung` ist in Hinweis.tsx auch Textfarbe, und die Platzhalter
// der Suchfelder sind dort die einzige sichtbare Beschriftung. WCAG 1.4.3
// verlangt 4,5:1; gerechnet wird aus den Tokens selbst.
describe('Kontrast von Textfarben (index.css)', () => {
  /** Relative Leuchtdichte einer oklch-Angabe (Matrizen: CSS Color 4). */
  function leuchtdichte(token: string): number {
    const treffer = css.match(new RegExp(`--color-${token}:\\s*oklch\\(([\\d.]+) ([\\d.]+) ([\\d.]+)\\)`))
    if (treffer === null) throw new Error(`Kein oklch-Token ${token}`)
    const [l, c, h] = treffer.slice(1).map(Number) as [number, number, number]
    const a = c * Math.cos((h * Math.PI) / 180)
    const b = c * Math.sin((h * Math.PI) / 180)
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
    const klemme = (x: number) => Math.min(1, Math.max(0, x))
    const rot = klemme(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S)
    const gruen = klemme(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S)
    const blau = klemme(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S)
    return 0.2126 * rot + 0.7152 * gruen + 0.0722 * blau
  }
  function kontrast(vorn: string, hinten: string): number {
    const [hell, dunkel] = [leuchtdichte(vorn), leuchtdichte(hinten)].sort((x, y) => y - x) as [number, number]
    return (hell + 0.05) / (dunkel + 0.05)
  }

  it.each(['warnung', 'text-schwach'])('%s erreicht 4,5:1 auf allen drei Flaechen', (token) => {
    for (const flaeche of ['grund', 'flaeche', 'flaeche-2']) {
      expect(kontrast(token, flaeche), `${token} auf ${flaeche}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('feldrand erreicht 3:1 auf allen drei Flaechen (Spez 3.106)', () => {
    for (const flaeche of ['grund', 'flaeche', 'flaeche-2']) {
      expect(kontrast('feldrand', flaeche), `feldrand auf ${flaeche}`).toBeGreaterThanOrEqual(3)
    }
  })

  // Ein neues Feld, aus einem alten kopiert, fiele sonst still zurueck.
  it('kein Eingabefeld traegt noch den Ton der Trennlinien', () => {
    // Kommentare zuerst weg: „kein <form>“ zwischen <input und className
    // beendete die Suche. `const feld` sind die Klassen der Aussenseite.
    const felder = Object.entries(QUELLEN).flatMap(([datei, quelle]) =>
      [
        ...quelle
          .replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, '')
          .matchAll(/(?:<(?:input|select|textarea)\s(?:(?!<\w)[^])*?className=|const feld =\s*)("[^"]*"|'[^']*'|\{`[^`]*`\})/g),
      ].map((t) => ({ datei, klassen: t[1] ?? '' })),
    )
    expect(felder.filter((x) => x.klassen.includes('border-feldrand')).length).toBeGreaterThan(40)
    expect(felder.filter((x) => /(?<![\w-])border-rand\b/.test(x.klassen))).toEqual([])
  })

  it('gibt Platzhaltern die Farbe text-schwach', () => {
    expect(css).toMatch(/::placeholder\s*\{\s*color:\s*var\(--color-text-schwach\);/)
  })
})

// Spezifikation 3.105. jsdom rechnet kein CSS; geprueft wird die Quelle.
describe('Fokusrahmen, Bindestrich und Zahlenspalten (index.css)', () => {
  it('legt den Fokusrahmen in die Ebene base, damit Klassen am Element gewinnen', () => {
    const basis = css.match(/@layer base \{([\s\S]*?)\n\}/)?.[1] ?? ''
    expect(basis).toMatch(/:focus-visible\s*\{\s*outline: 2px solid var\(--color-primaer\);/)
  })

  it('nimmt den Bindestrich aus einer eigenen Familie vor Public Sans', () => {
    const familie = css.match(/@font-face\s*\{([^}]*Public Sans Strich[^}]*)\}/)?.[1] ?? ''
    expect(familie).toContain('unicode-range: U+2D;')
    expect(css).toMatch(/--font-sans: 'Public Sans Strich', 'Public Sans Variable'/)
  })

  it('stellt ein Knopfpaar untereinander, sobald eine Spalte unter 7rem faellt', () => {
    const paar = css.match(/@utility grid-cols-paar \{([^}]*)\}/)?.[1] ?? ''
    expect(paar).toContain('repeat(auto-fill, minmax(min(100%, max(7rem, calc(50% - 0.25rem))), 1fr))')
    // Ohne die Breite stapelt ein Dialog ohne feste Breite immer.
    for (const zeile of ['width: 18rem;', 'min-width: 100%;', 'max-width: 100%;']) expect(paar).toContain(zeile)
  })

  it('stellt Zahlen in Listen erst ab 48rem rechtsbuendig, auf Drucktabellen immer', () => {
    expect(css).toMatch(/table:not\(\.kartenliste\) \.zahl \{\s*text-align: right;/)
    expect(css).toMatch(/@media \(width >= 48rem\) \{\s*\.kartenliste \.zahl \{\s*text-align: right;/)
  })
})
