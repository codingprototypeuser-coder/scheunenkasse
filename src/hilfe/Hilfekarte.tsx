import type { ReactNode, SyntheticEvent } from 'react'
import { Pfeilsymbol } from '../components/Pfeilsymbol'

/**
 * Eine aufklappbare Karte der Hilfe auf nativem <details>/<summary>
 * (F-71, Spezifikation 2.4).
 *
 * NATIV UND NICHT <Aufklappknopf> + hidden: <summary> ist von selbst
 * fokussierbar, reagiert auf Enter und Leertaste und sagt jedem Screenreader
 * seinen Zustand — ohne aria-expanded von Hand. <summary><h2> ist die einzig
 * gueltige Verschachtelung einer Ueberschrift in der Kopfzeile; ob die
 * Ueberschriften-Navigation eines Screenreaders sie dort findet, ist
 * browserabhaengig und steht als Handprobe im PR.
 *
 * DER ZUSTAND GEHOERT DER SEITE, NICHT DEM BROWSER. `offen` kommt als Prop
 * herein, und `onToggle` meldet nur zurueck, was die Person am Element getan
 * hat. Der Vergleich mit dem gerenderten Prop ist der ECHO-FILTER: react-dom
 * setzt `open` am Knoten nur bei Prop-Wechsel (gemessen am 18.09.2026 in
 * react-dom-client.development.js:20240-20260), und auch das feuert `toggle`
 * — ohne den Vergleich schriebe jede Aenderung von aussen (Suche, Sprung)
 * ein zweites Mal in den Handzustand.
 *
 * DIE GRENZE DES FILTERS, ehrlich benannt: Eine Karte, die die Suche offen
 * haelt (`offen` bleibt true) und die jemand von Hand zuklappt, meldet false
 * und bleibt zu, bis das Prop wechselt — Nutzerabsicht. Klappt dieselbe
 * Person sie waehrend derselben Suche wieder auf, meldet der Filter nichts
 * (der Knoten stimmt wieder mit dem Prop ueberein), der Handzustand kennt sie
 * nicht, und beim Leeren der Suche faellt sie zu. Hingenommen; die Suche ist
 * ein Filter, kein zweites Gedaechtnis.
 *
 * DER PFEIL HAENGT AM DOM (`group-open:`), nicht am React-Zustand: Genau in
 * der Luecke oben zeigt er sonst in die falsche Richtung.
 *
 * `scroll-mt-4`: Der Sprung (/hilfe#artikel, scrollIntoView in Hilfe.tsx)
 * legte die Karte sonst buendig an die obere Kante (Handabnahme 18.09.2026:
 * 0 px). 1rem wie das p-4 der Seite, damit oben derselbe Rand steht wie an
 * den Seiten.
 *
 * KEIN <Hinweis> UND KEIN <Dialog> IM RUMPF: Beide rendern ein h2, und die
 * Proben der Seite zaehlen jedes h2 als Karte.
 *
 * KOPFZEILE ALS GRID, nicht als Flex-Reihe: „Monatsabschluss" plus drei
 * Rollenmarken plus Pfeil brauchen rund 440 px, ein Telefon hat nach dem p-4
 * der Shell 358. Unter 48rem liegen die Marken deshalb in einer zweiten Zeile
 * unter dem Titel (`col-span-2` an ihrem Behaelter), der Pfeil bleibt oben
 * rechts (`row-start-1 -col-end-1`); ab 48rem stehen alle drei in einer
 * Zeile. Der sr-only-Satz der Marken ist absolut positioniert und damit kein
 * Grid-Element.
 */
export function Hilfekarte({
  kennung,
  titel,
  offen,
  verborgen,
  onWechsel,
  kopf,
  children,
}: {
  kennung: string
  titel: string
  offen: boolean
  /** Attribut `hidden` — waehrend einer Suche die Karten ohne Treffer. */
  verborgen: boolean
  onWechsel: (offen: boolean) => void
  /** Was rechts vom Titel steht — die Rollenmarken. Optional: Einstieg und Begriffe haben keine. */
  kopf?: ReactNode
  children: ReactNode
}) {
  function beiToggle(ereignis: SyntheticEvent<HTMLDetailsElement>) {
    const jetzt = ereignis.currentTarget.open
    if (jetzt !== offen) onWechsel(jetzt)
  }

  return (
    <details
      id={kennung}
      open={offen}
      hidden={verborgen}
      onToggle={beiToggle}
      className="hilfekarte group scroll-mt-4 rounded-kachel border border-rand bg-flaeche"
    >
      <summary
        className={
          'grid min-h-touch cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 ' +
          'rounded-kachel px-4 py-2 md:grid-cols-[minmax(0,1fr)_auto_auto] ' +
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'
        }
      >
        <h2 className="text-lg font-semibold">{titel}</h2>
        {kopf}
        <span className="row-start-1 -col-end-1 transition-transform group-open:rotate-180">
          <Pfeilsymbol offen={false} />
        </span>
      </summary>
      <div className="fliesstext flex flex-col gap-2 border-t border-rand px-4 py-3">{children}</div>
    </details>
  )
}
