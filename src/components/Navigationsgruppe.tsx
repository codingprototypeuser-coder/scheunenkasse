import type { MouseEvent } from 'react'
import { Aufklappknopf } from './Aufklappknopf'
import { Navigationspunkt } from './Navigationspunkt'
import { Pfeilsymbol } from './Pfeilsymbol'
import { useAufklapper } from './useAufklapper'
import type { Gruppenkennung, Menuegruppe } from '../lib/navigation'

/**
 * Eine Gruppe der Hauptnavigation (F-70): ein Knopf mit konstanter
 * Beschriftung und darunter ihre Punkte.
 *
 * EIN BAUSTEIN FUER BEIDE BREITEN. Am Handy klappt die Liste eingerueckt unter
 * dem Knopf auf, ab 48rem als Popover — das entscheiden allein die
 * md:-Klassen an der <ul>. Der Zustand ist derselbe, und jeder Link steht
 * genau einmal im DOM. Zwei Baeume je Breite hiessen zwei Tabstationen je
 * Ziel und zweimal aria-current.
 *
 * DIE LISTE SCHLIESST UEBER DAS ATTRIBUT hidden und nicht ueber eine Klasse.
 * Zu ist auf jeder Breite zu, und Tailwinds Preflight macht das Attribut
 * unwiderruflich ([hidden] { display: none !important } in @layer base,
 * preflight.css:396) — genau richtig hier, und genau falsch am Menuefeld, das
 * ab 48rem immer sichtbar sein muss. Nebengewinn: Die Testing Library liest
 * das Attribut vor jedem Stylesheet (role-helpers.js:34), die Zusicherung
 * „diese Rolle sieht Bons nicht" bleibt also ehrlich.
 *
 * Kein <h2> ueber der Liste: Der Fall „setzt keine Ueberschrift vor die Seite"
 * gilt weiter, und aria-label am <nav> benennt den Bereich ohne sichtbares
 * Element. Kein role="menu" — Disclosure-Navigation nach APG verlangt keine
 * Pfeiltastensteuerung, und eine halbe waere schlechter als keine.
 */
export function Navigationsgruppe({
  gruppe,
  offen,
  onWechsel,
  aktiv,
  beiPunkt,
}: {
  gruppe: Menuegruppe
  offen: boolean
  onWechsel: (kennung: Gruppenkennung | null) => void
  /** Liegt die aktuelle Seite auf oder unter einem Punkt dieser Gruppe? */
  aktiv: boolean
  beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void
}) {
  // Destrukturiert und nicht als Objekt gehalten: oxlint react(refs) haelt ein
  // Objekt, aus dem eine Referenz an ein ref-Prop geht, selbst fuer eine
  // Referenz und warnt dann bei jedem Eigenschaftszugriff beim Rendern.
  const { feldId, bereichRef, knopfRef, beiTaste } = useAufklapper(offen, () => {
    onWechsel(null)
  })

  return (
    <div className="relative" ref={bereichRef} onKeyDown={beiTaste}>
      <Aufklappknopf
        ref={knopfRef}
        offen={offen}
        steuert={feldId}
        symbol={<Pfeilsymbol offen={offen} />}
        onClick={() => {
          // Oeffnet diese und schliesst damit jede andere (Akkordeon): Am Handy
          // haelt das das Menue kurz, am Desktop verhindert es drei offene
          // Popover uebereinander.
          onWechsel(offen ? null : gruppe.kennung)
        }}
        className={
          // md:px-2 wie am Navigationspunkt — dieselbe Messung vom 18.09.2026.
          'inline-flex w-full justify-between md:w-auto md:justify-start md:px-2 ' +
          // Form UND Gewicht, nicht nur Farbe: Das Geraet liegt am Tresen flach
          // auf dem Tisch.
          (aktiv ? 'border-b-2 border-primaer font-semibold text-text' : 'text-text-schwach')
        }
      >
        {gruppe.text}
      </Aufklappknopf>

      <ul
        id={feldId}
        hidden={!offen}
        className={
          'flex flex-col gap-1 pl-4 ' +
          'md:absolute md:left-0 md:top-full md:z-10 md:mt-1 md:min-w-48 md:p-1 md:pl-1 ' +
          'md:rounded-kachel md:border md:border-rand md:bg-flaeche'
        }
      >
        {gruppe.punkte.map((punkt) => (
          <li key={punkt.kennung}>
            <Navigationspunkt punkt={punkt} beiPunkt={beiPunkt} />
          </li>
        ))}
      </ul>
    </div>
  )
}
