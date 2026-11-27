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
 * EIN BAUSTEIN FUER BEIDE BREITEN. Im Menue (unter 64rem) klappt die Liste
 * eingerueckt unter dem Knopf auf, ab 64rem als Popover unter der Zeile — das
 * entscheiden allein die lg:-Klassen an der <ul>, an derselben Schwelle wie
 * die Zeile in Shell.tsx. Ein Popover in der Spalte laege ueber den Punkten
 * darunter. Der Zustand ist derselbe, und jeder Link steht
 * genau einmal im DOM. Zwei Baeume je Breite hiessen zwei Tabstationen je
 * Ziel und zweimal aria-current.
 *
 * DIE LISTE SCHLIESST UEBER DAS ATTRIBUT hidden und nicht ueber eine Klasse.
 * Zu ist auf jeder Breite zu, und Tailwinds Preflight macht das Attribut
 * unwiderruflich ([hidden] { display: none !important } in @layer base,
 * preflight.css:396) — genau richtig hier, und genau falsch am Menuefeld, das
 * ab 64rem immer sichtbar sein muss. Nebengewinn: Die Testing Library liest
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
          // lg:px-2 wie am Navigationspunkt — dieselbe Begruendung dort.
          'inline-flex w-full justify-between lg:w-auto lg:justify-start lg:px-2 ' +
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
          'lg:absolute lg:left-0 lg:top-full lg:z-10 lg:mt-1 lg:min-w-48 lg:p-1 lg:pl-1 ' +
          'lg:rounded-kachel lg:border lg:border-rand lg:bg-flaeche'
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
