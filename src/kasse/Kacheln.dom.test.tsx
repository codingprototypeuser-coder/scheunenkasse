import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { Kacheln } from './Kacheln'
import type { Kassenartikel } from './typen'

/**
 * Geprueft wird der Baustein, nicht die Datenquelle: Artikel und Preise kommen
 * als Props herein (Entwurf, „Architektur“). Die Saetze des Entwurfs stehen
 * hier als LITERALE und nicht als Import aus saetze.ts — ein Test, der die
 * Konstante importiert, prueft nur, dass sie sich selbst gleicht.
 *
 * Die Testdaten sind so gewaehlt, dass die Suche wirklich misst: PILS und
 * WASSER teilen sich die Groesse „0,5 l“ und liegen in verschiedenen
 * Kategorien. Damit trennt „pils 0,5“ die beiden nur, wenn JEDES Wort passen
 * muss (Ruling R145) — mit einer Oder-Suche stuende Wasser mit in der Liste.
 *
 * SEKT hat die kleinste Sortierung: Der ERSTE Reiter ist „Wein“, und das
 * Reiterfeld zeigt beim Oeffnen nur die Kachel OHNE Preis. Die Faelle, die
 * Pils, Cola oder Wasser brauchen, wechseln deshalb zuerst den Reiter.
 */

const PILS: Kassenartikel = {
  id: 'a-pils',
  bezeichnung: 'Pils',
  groesse: '0,5 l',
  kategorieId: 'k-bier',
  kategorieName: 'Bier',
  kategorieSortierung: 10,
  menge: 12,
  mindestbestand: 10,
  unterMindestbestand: false,
  negativ: false,
  angeboten: true,
}

const COLA: Kassenartikel = {
  id: 'a-cola',
  bezeichnung: 'Cola',
  groesse: '0,33 l',
  kategorieId: 'k-alkoholfrei',
  kategorieName: 'Alkoholfrei',
  kategorieSortierung: 20,
  menge: 3,
  mindestbestand: 10,
  unterMindestbestand: true,
  negativ: false,
  angeboten: true,
}

const WASSER: Kassenartikel = {
  id: 'a-wasser',
  bezeichnung: 'Wasser',
  groesse: '0,5 l',
  kategorieId: 'k-alkoholfrei',
  kategorieName: 'Alkoholfrei',
  kategorieSortierung: 20,
  menge: -2,
  mindestbestand: 10,
  unterMindestbestand: true,
  negativ: true,
  angeboten: true,
}

/** Ohne Preis in der Karte — und mit der kleinsten Sortierung, also im ersten Reiter. */
const SEKT: Kassenartikel = {
  id: 'a-sekt',
  bezeichnung: 'Sekt',
  groesse: null,
  kategorieId: 'k-wein',
  kategorieName: 'Wein',
  kategorieSortierung: 5,
  menge: 8,
  mindestbestand: 0,
  unterMindestbestand: false,
  negativ: false,
  angeboten: true,
}

const ALLE = [PILS, COLA, WASSER, SEKT]

const PREISE = new Map([
  ['a-pils', 250],
  ['a-cola', 100],
  ['a-wasser', 150],
])

function baue(props: Partial<ComponentProps<typeof Kacheln>> = {}) {
  const onAntippen = vi.fn()
  // render() durchreichen: Fall 11 und 12 brauchen rerender mit anderen Props.
  return {
    ...render(
      <Kacheln
        artikel={ALLE}
        preise={PREISE}
        mengen={new Map()}
        laedtNach={false}
        gesperrt={false}
        onAntippen={onAntippen}
        {...props}
      />,
    ),
    onAntippen,
  }
}

function reiter(name: string): HTMLElement {
  return screen.getByRole('tab', { name })
}

describe('Kacheln', () => {
  // Handabnahme 25.11.2026: Am Telefon hochkant blieben dem Suchfeld neben
  // „Festpreise“ und „Kasse neu laden“ 149 px, der Platzhalter las sich
  // „Getränk suche“. jsdom rechnet kein Layout; geprueft wird die Zusage an
  // den Klassen, gemessen ist sie im Browser (390, 375 und 852 px).
  it('laesst die Suchzeile umbrechen, haelt das Suchfeld bei 11rem und die Knoepfe als Gruppe', () => {
    baue({ aktion: <><button type="button">Festpreise</button><button type="button">Neu</button></> })
    const feld = screen.getByRole('searchbox', { name: 'Getränk suchen' })
    const beschriftung = feld.closest('label')
    const zeile = beschriftung?.parentElement
    const gruppe = screen.getByRole('button', { name: 'Festpreise' }).parentElement
    expect(beschriftung?.className).toContain('min-w-[min(100%,11rem)]')
    expect(beschriftung?.className).toMatch(/(^|\s)flex-1(\s|$)/)
    expect(zeile?.className).toMatch(/(^|\s)flex-wrap(\s|$)/)
    expect(gruppe?.className).toMatch(/(^|\s)shrink-0(\s|$)/)
    expect(gruppe?.parentElement).toBe(zeile)
    expect(screen.getByRole('button', { name: 'Neu' }).parentElement).toBe(gruppe)
  })

  it('macht aus zwei Spalten eine, wenn die Schrift zu gross fuer beide ist (Spez 3.105)', () => {
    baue()
    // jsdom rechnet kein Raster; gemessen ist die Klasse, das Bild in der Handprobe.
    expect(screen.getByRole('tabpanel').className).toContain('minmax(min(100%,max(8rem,calc(50%-0.5rem))),1fr)')
  })

  it('legt ohne Aktion keine leere Knopfgruppe an', () => {
    baue()
    const zeile = screen.getByRole('searchbox', { name: 'Getränk suchen' }).closest('label')?.parentElement
    expect(zeile?.children).toHaveLength(1)
  })

  it('zeigt Reiter nur fuer Kategorien mit Kachel, in Sortierreihenfolge', () => {
    baue()
    const alle = screen.getAllByRole('tab')
    expect(alle.map((t) => t.textContent)).toEqual(['Wein', 'Bier', 'Alkoholfrei'])
    expect(alle[0]?.getAttribute('aria-selected')).toBe('true')
    const feld = screen.getByRole('tabpanel')
    expect(within(feld).getByRole('button', { name: /^Sekt/ })).toBeDefined()
    expect(within(feld).queryByRole('button', { name: /^Pils/ })).toBeNull()
  })

  it('zeigt nach dem Klick auf einen anderen Reiter dessen Kacheln', () => {
    baue()
    fireEvent.click(reiter('Bier'))
    const feld = screen.getByRole('tabpanel')
    expect(within(feld).getByRole('button', { name: /^Pils/ })).toBeDefined()
    expect(within(feld).queryByRole('button', { name: /^Sekt/ })).toBeNull()
  })

  it('bewegt die Reiterwahl mit Pfeiltasten, Home und End und zieht den Fokus mit', () => {
    baue()
    // Erst nach links am ERSTEN Reiter: Eine Umlaufwahl landete bei „Alkoholfrei“,
    // und weil „Wein“ hier schon gewaehlt ist, misst nur der Fokus mit.
    fireEvent.keyDown(reiter('Wein'), { key: 'ArrowLeft' })
    expect(reiter('Wein').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(reiter('Wein'))

    fireEvent.keyDown(reiter('Wein'), { key: 'ArrowRight' })
    expect(reiter('Bier').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(reiter('Bier'))

    fireEvent.keyDown(reiter('Bier'), { key: 'End' })
    expect(reiter('Alkoholfrei').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(reiter('Alkoholfrei'))

    fireEvent.keyDown(reiter('Alkoholfrei'), { key: 'Home' })
    expect(reiter('Wein').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(reiter('Wein'))
  })

  it('meldet beim Antippen Artikel und Preis und laesst den Fokus auf der Kachel', () => {
    const { onAntippen } = baue()
    fireEvent.click(reiter('Bier'))
    const kachel = screen.getByRole('button', { name: /^Pils/ })
    // Die Groesse steht an der Kachel: „Pils 0,5 l“ und „Pils 0,33 l“ waeren
    // am Tresen sonst nicht zu unterscheiden.
    expect(kachel.textContent).toContain('0,5 l')
    kachel.focus()
    fireEvent.click(kachel)
    // 250 kann nur aus der Preiskarte stammen — am Artikel steht kein Preis.
    expect(onAntippen).toHaveBeenCalledWith(PILS, 250)
    expect(onAntippen).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(kachel)
  })

  it('sperrt die Kachel ohne Preis mit Satz statt mit einem Betrag', () => {
    const { onAntippen } = baue()
    const kachel = screen.getByRole('button', { name: /^Sekt/ })
    expect(kachel.getAttribute('aria-disabled')).toBe('true')
    expect(within(kachel).getByText('Kein Preis hinterlegt')).toBeDefined()
    expect(kachel.textContent).not.toContain('€')
    // Nur der Name verblasst, der Grund bleibt lesbar (Spez 3.105).
    expect(kachel.className).not.toContain('opacity-50')
    expect(within(kachel).getByText('Sekt').closest('.opacity-50')).not.toBeNull()
    expect(within(kachel).getByText('Kein Preis hinterlegt').closest('.opacity-50')).toBeNull()
    kachel.focus()
    fireEvent.click(kachel)
    expect(onAntippen).not.toHaveBeenCalled()
    // R46/R84: kein `disabled` — die gesperrte Kachel traegt weiter den Fokus,
    // sonst faellt er beim schnellen Tippen auf den Rumpf zurueck.
    expect(document.activeElement).toBe(kachel)
  })

  it('traegt die Bestandsmarke nur unter Mindestbestand, mit Zahl, Wort und stummem Symbol', () => {
    baue()
    fireEvent.click(reiter('Alkoholfrei'))
    const cola = screen.getByRole('button', { name: /^Cola/ })
    expect(cola.textContent).toContain('Bestand 3')
    expect(within(cola).getByText('knapp')).toBeDefined()
    expect(within(cola).getByText('▼').getAttribute('aria-hidden')).toBe('true')

    const wasser = screen.getByRole('button', { name: /^Wasser/ })
    expect(wasser.textContent).toContain('Bestand −2')
    expect(within(wasser).getByText('unter null')).toBeDefined()
    expect(within(wasser).getByText('⚠').getAttribute('aria-hidden')).toBe('true')

    // N-03 will den Absolutwert als Datenherkunft, nicht als Anzeige an jeder Kachel.
    fireEvent.click(reiter('Bier'))
    const pils = screen.getByRole('button', { name: /^Pils/ })
    expect(pils.textContent).not.toContain('Bestand')
    expect(pils.textContent).not.toContain('knapp')
  })

  it('haelt den Preis in der Kachel links, auch mit Bestandsmarke, in der Trefferzeile rechts (Spez 3.101)', () => {
    baue()
    fireEvent.click(reiter('Alkoholfrei'))
    const spalte = (name: RegExp) => within(screen.getByRole('button', { name })).getByText(/€/).parentElement!
    expect(spalte(/^Cola/).textContent).toContain('Bestand 3')
    expect(spalte(/^Cola/).classList.contains('items-start')).toBe(true)
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'cola' } })
    expect(spalte(/^Cola/).classList.contains('items-end')).toBe(true)
  })

  it('sperrt bei gesperrt jede Kachel des Reiterfelds, auch die mit Preis', () => {
    const { onAntippen } = baue({ gesperrt: true })
    // Gemessen an Pils: Sekt ist schon wegen des fehlenden Preises gesperrt.
    fireEvent.click(reiter('Bier'))
    const feld = screen.getByRole('tabpanel')
    const kacheln = within(feld).getAllByRole('button')
    expect(kacheln.length).toBeGreaterThan(0)
    for (const kachel of kacheln) {
      expect(kachel.getAttribute('aria-disabled')).toBe('true')
    }
    fireEvent.click(within(feld).getByRole('button', { name: /^Pils/ }))
    expect(onAntippen).not.toHaveBeenCalled()
  })

  it('ersetzt bei Suchtext das Raster durch eine flache Trefferliste', () => {
    const { onAntippen } = baue()
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'pils 0,5' } })
    expect(screen.queryByRole('tablist')).toBeNull()
    const liste = screen.getByRole('list')
    expect(within(liste).getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(within(liste).getByRole('button', { name: /^Pils/ }))
    expect(onAntippen).toHaveBeenCalledWith(PILS, 250)
  })

  it('zeigt an der Kachel die Menge im Bon, mit Wort fuer Screenreader am Ende des Namens (3.94)', () => {
    baue({ mengen: new Map([['a-pils', 3]]) })
    fireEvent.click(reiter('Bier'))
    const pils = screen.getByRole('button', { name: /^Pils.*3 im Bon$/ })
    expect(within(pils).getByText('3').getAttribute('aria-hidden')).toBe('true')

    // Ohne Menge keine Marke und kein Wort: „0 im Bon“ waere Laerm.
    fireEvent.click(reiter('Alkoholfrei'))
    expect(screen.getByRole('button', { name: /^Cola/ }).textContent).not.toContain('im Bon')
  })

  it('zeigt die Menge im Bon auch in der Trefferliste', () => {
    baue({ mengen: new Map([['a-pils', 999]]) })
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'pils' } })
    const liste = screen.getByRole('list')
    expect(within(liste).getByRole('button', { name: /^Pils.*999 im Bon$/ })).toBeDefined()
  })

  it('sperrt bei gesperrt auch die Zeilen der Trefferliste', () => {
    const { onAntippen } = baue({ gesperrt: true })
    // Gesucht wird PILS, weil PILS einen Preis HAT: An einer preislosen Zeile
    // waere die Sperre unsichtbar, denn der fehlende Preis sperrt schon selbst.
    // Ohne diesen Fall duerfte die Trefferzeile ungesperrt bleiben, waehrend
    // dieselbe Kachel im Raster richtig sperrt — und niemand merkte es.
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'pils' } })
    const zeile = within(screen.getByRole('list')).getByRole('button', { name: /^Pils/ })
    expect(zeile.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(zeile)
    expect(onAntippen).not.toHaveBeenCalled()
  })

  it('nennt bei erfolgloser Suche den Suchtext in seiner Schreibweise und kehrt beim Leeren zurueck', () => {
    baue()
    const feld = screen.getByLabelText('Getränk suchen')
    fireEvent.change(feld, { target: { value: 'xyz' } })
    expect(screen.getByText('Keine Getränke zu „xyz“.')).toBeDefined()
    expect(screen.queryByRole('tablist')).toBeNull()

    // Grossbuchstaben UND Randleerzeichen: Der Satz zeigt den getippten Text,
    // nur ohne die Raender. Mit kleingeschriebenen Suchen ohne Leerzeichen
    // waeren Originalschreibung, Kleinschreibung und die Wortliste der Suche
    // ununterscheidbar — wer „Pils XYZ“ tippt, saehe sonst „pils xyz“.
    fireEvent.change(feld, { target: { value: '  Pils XYZ  ' } })
    expect(screen.getByText('Keine Getränke zu „Pils XYZ“.')).toBeDefined()

    fireEvent.change(feld, { target: { value: '' } })
    expect(screen.getByRole('tablist')).toBeDefined()
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: /^Sekt/ })).toBeDefined()
  })

  it('sucht im Anzeigenamen und nicht in der Kategorie und verlangt jedes Wort', () => {
    baue()
    const feld = screen.getByLabelText('Getränk suchen')
    fireEvent.change(feld, { target: { value: 'cola' } })
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Cola/ })).toBeDefined()

    // Die Regel ist enger, als sie aussieht: Die Kategorie steht nicht im Namen.
    fireEvent.change(feld, { target: { value: 'alkoholfrei' } })
    expect(screen.getByText('Keine Getränke zu „alkoholfrei“.')).toBeDefined()

    // Jedes Wort muss passen: „pils cola“ trifft keinen einzigen Anzeigenamen.
    fireEvent.change(feld, { target: { value: 'pils cola' } })
    expect(screen.getByText('Keine Getränke zu „pils cola“.')).toBeDefined()
  })

  it('meldet das Nachladen als Statussatz und setzt aria-busy am Reiterfeld', () => {
    const { rerender, onAntippen } = baue({ laedtNach: true })
    const satz = screen.getByText('Die Kasse wird neu geladen …')
    expect(satz.getAttribute('role')).toBe('status')
    expect(screen.getByRole('tabpanel').getAttribute('aria-busy')).toBe('true')

    rerender(
      <Kacheln
        artikel={ALLE}
        preise={PREISE}
        mengen={new Map()}
        laedtNach={false}
        gesperrt={false}
        onAntippen={onAntippen}
      />,
    )
    expect(screen.queryByText('Die Kasse wird neu geladen …')).toBeNull()
    // Kein dauerhaftes aria-busy="false" im Baum (Global Constraints).
    expect(screen.getByRole('tabpanel').getAttribute('aria-busy')).toBeNull()
  })

  it('setzt aria-busy beim Nachladen auch an der Trefferliste', () => {
    baue({ laedtNach: true })
    // Der Suchtext muss TREFFEN: Ohne Treffer steht der Satz „Keine Getränke zu
    // …“ da und es gibt gar keine Liste, die das Attribut tragen koennte.
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'pils' } })
    expect(screen.getByRole('list').getAttribute('aria-busy')).toBe('true')
  })

  it('faellt nach einem Nachladen ohne die gewaehlte Kategorie auf den ersten Reiter zurueck', () => {
    const { rerender, onAntippen } = baue()
    fireEvent.click(reiter('Alkoholfrei'))
    expect(reiter('Alkoholfrei').getAttribute('aria-selected')).toBe('true')

    rerender(
      <Kacheln
        artikel={[PILS]}
        preise={PREISE}
        mengen={new Map()}
        laedtNach={false}
        gesperrt={false}
        onAntippen={onAntippen}
      />,
    )
    const alle = screen.getAllByRole('tab')
    expect(alle.map((t) => t.textContent)).toEqual(['Bier'])
    expect(alle[0]?.getAttribute('aria-selected')).toBe('true')
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: /^Pils/ })).toBeDefined()
  })

  it('verknuepft das Reiterfeld ueber aria-labelledby mit dem gewaehlten Reiter', () => {
    baue()
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(
      reiter('Wein').getAttribute('id'),
    )
    fireEvent.click(reiter('Bier'))
    expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(
      reiter('Bier').getAttribute('id'),
    )
  })

  it('traegt an Kachel und Trefferzeile die Klassen der Beruehrungsziele', () => {
    // Was dieser Fall ZUSICHERT: Die Klassen stehen an der Schaltflaeche.
    // Was er NICHT zusichern kann: dass die Kachel am Geraet wirklich 96 px
    // hoch ist und der Doppeltipp ausbleibt — jsdom rechnet kein Layout und
    // kennt keine Beruehrung. Das bleibt Sache der Handabnahme. Ohne den Fall
    // waere aber auch das Verschwinden der Klassen unbemerkt geblieben.
    baue()
    const kachel = screen.getByRole('button', { name: /^Sekt/ })
    expect(kachel.className).toContain('min-h-24')
    expect(kachel.className).toContain('touch-manipulation')

    // Die flache Zeile ist niedriger als die Kachel und traegt deshalb das
    // Token der Kasse statt der 96 px.
    fireEvent.change(screen.getByLabelText('Getränk suchen'), { target: { value: 'pils' } })
    const zeile = within(screen.getByRole('list')).getByRole('button', { name: /^Pils/ })
    expect(zeile.className).toContain('min-h-touch-kasse')
    expect(zeile.className).toContain('touch-manipulation')
  })
})
