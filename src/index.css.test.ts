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
