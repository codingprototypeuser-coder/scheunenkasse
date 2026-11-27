import type { MouseEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { Aufklappknopf } from './Aufklappknopf'
import { Handlungssymbol } from './Handlungssymbol'
import type { Symbolname } from './Handlungssymbol'
import { Pfeilsymbol } from './Pfeilsymbol'
import { useAufklapper } from './useAufklapper'
import { pfadVon } from '../lib/navigation'
import type { Schnellfeld, Schnellkennung } from '../lib/navigation'

/**
 * Die Symbole der Schnellfelder. Die Zuordnung liegt hier und nicht in
 * src/lib/navigation.ts, weil lib/ keine Komponenten kennt. Fest sind nur
 * `bruch`, `einschalten` (wie am Festpreise-Knopf der Kasse) und `foto`;
 * ein Symbol fuer Geld gibt es nicht, und es kommt kein neues dazu (3.7).
 * Eingelegt/entnommen/Tresor nehmen daher die Bilder der Handlung selbst:
 * etwas hinzufuegen, etwas herausholen, etwas wegschliessen.
 */
const SYMBOLE: Record<Schnellkennung, Symbolname> = {
  'geld-eingelegt': 'neu',
  'geld-entnommen': 'herunterladen',
  tresor: 'passwort',
  bruch: 'bruch',
  festpreise: 'einschalten',
  lieferung: 'foto',
}

/**
 * Der Block „Schnell“ oben in der Hauptnavigation (Spezifikation 3.19):
 * Handgriffe, die der Abend haeufig braucht und die sonst zwei Seiten tief
 * liegen.
 *
 * EIN BAUM FUER BEIDE BREITEN, wie Navigationsgruppe.tsx. Unter 64rem steht
 * die Beschriftung als Text ueber einem Zweierraster, das immer offen ist;
 * ab 64rem ist sie ein Aufklappknopf, und die Liste ein Popover. Beides
 * schalten allein lg:-Klassen. NIE das Attribut hidden: Preflight macht es
 * mit !important unwiderruflich ([hidden] { display: none !important }), und
 * unter 64rem muss die Liste ohne jedes Oeffnen sichtbar sein.
 *
 * Die Felder sind Link und nicht NavLink: Ein NavLink markierte ein Feld
 * als aktuelle Seite, sobald der Pfad passt, obwohl es ein Handgriff ist und
 * kein Ort. Kein Ueberschriftselement in der Navigation; „Schnell“ benennt
 * die Liste ueber aria-labelledby.
 *
 * AUF DERSELBEN SEITE ERSETZT DER LINK DEN EINTRAG (`replace`). Die Zielseite
 * raeumt `?aktion=` danach selbst mit `replace` auf (useAktion.ts). Legte der
 * Link einen Eintrag an, stuende der Verlauf danach auf [/abschluss,
 * /abschluss], und das erste „Zurück“ (Android-Systemtaste) taete sichtbar
 * nichts. Verglichen wird wie in Shell.tsx nur der Pfad ohne ?… und #…
 * (pfadVon). Auf einer anderen Seite bleibt es beim neuen Eintrag: Dort ist
 * „Zurück“ der Weg auf die Seite davor.
 */
export function Schnellzugriff({
  felder,
  offen,
  onWechsel,
  beiPunkt,
}: {
  felder: Schnellfeld[]
  offen: boolean
  onWechsel: (offen: boolean) => void
  beiPunkt: (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void
}) {
  // Destrukturiert und nicht als Objekt gehalten (oxlint react(refs)).
  const { feldId, bereichRef, knopfRef, beiTaste } = useAufklapper(offen, () => {
    onWechsel(false)
  })
  const bezeichnungId = `${feldId}-bezeichnung`
  const { pathname } = useLocation()

  return (
    <div className="relative" ref={bereichRef} onKeyDown={beiTaste}>
      <span id={bezeichnungId} className="px-3 text-sm font-medium text-text-schwach lg:hidden">
        Schnell
      </span>
      <Aufklappknopf
        ref={knopfRef}
        offen={offen}
        steuert={feldId}
        symbol={<Pfeilsymbol offen={offen} />}
        onClick={() => {
          onWechsel(!offen)
        }}
        className="hidden text-text-schwach lg:inline-flex lg:px-2"
      >
        Schnell
      </Aufklappknopf>

      <ul
        id={feldId}
        aria-labelledby={bezeichnungId}
        className={
          'grid grid-cols-2 gap-2 ' +
          `${offen ? 'lg:flex' : 'lg:hidden'} lg:absolute lg:left-0 lg:top-full lg:z-10 lg:mt-1 ` +
          'lg:min-w-56 lg:flex-col lg:gap-1 lg:rounded-kachel lg:border lg:border-rand ' +
          'lg:bg-flaeche lg:p-1'
        }
      >
        {felder.map((feld) => (
          <li key={feld.kennung} className="flex">
            <Link
              to={feld.zu}
              replace={pfadVon(feld.zu) === pathname}
              onClick={(ereignis) => {
                beiPunkt(ereignis, feld.zu)
              }}
              className={
                'flex min-h-touch-kasse w-full items-center gap-2 rounded-kachel border ' +
                'border-rand bg-flaeche px-3 text-sm font-medium text-text ' +
                'focus-visible:outline-2 focus-visible:outline-offset-2 ' +
                'focus-visible:outline-primaer'
              }
            >
              <Handlungssymbol name={SYMBOLE[feld.kennung]} />
              {feld.text}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
