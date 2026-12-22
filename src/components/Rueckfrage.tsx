import type { ReactNode } from 'react'
import { Dialog } from './Dialog'
import { Hinweis } from './Hinweis'
import { Knopf } from './Knopf'
import type { Symbolname } from './Handlungssymbol'

/** Der Satz fuer Handlungen, die sich nicht zuruecknehmen lassen. */
export const ENDGUELTIG_SATZ = 'Das lässt sich nicht rückgängig machen.'

/**
 * Die gemeinsame Rueckfrage vor einer Handlung, die etwas wegnimmt
 * (Spezifikation 3.7).
 *
 * Drei Regeln, die vorher jede Seite anders hielt:
 *
 * 1. „Abbrechen“ STEHT ZUERST und bekommt damit beim Oeffnen den Fokus.
 *    `showModal()` fokussiert das erste fokussierbare Element; vorher war das
 *    der Bestaetigungsknopf, und ein Enter direkt nach dem Klick loeste die
 *    Handlung aus. Dieselbe Reihenfolge wie „Kasse verlassen?“ in Shell.tsx.
 * 2. Ein Satz zur Folge ist Pflicht (`folge`). Gruppe und Lieferant loeschen
 *    hatten nur einen Titel.
 * 3. „Endgueltig“ nur, wo es stimmt (`endgueltig`): Ausblenden und
 *    Deaktivieren lassen sich zuruecknehmen und sagen das nicht.
 *
 * Der rote Knopf (`gefahr`) gilt fuer Handlungen, die etwas wegnehmen; eine
 * Rueckfrage vor einer harmlosen Handlung (Passwort zuruecksetzen) bleibt
 * beim Hauptknopf.
 *
 * Beide Knoepfe gleich breit in einem Raster, wie im Bonbereich der Kasse.
 * Solange `laeuft`, ist der Dialog nicht schliessbar (Ruling R30) und der
 * Bestaetigungsknopf gesperrt, ohne den Fokus zu verlieren (aria-disabled).
 */
export function Rueckfrage({
  offen,
  titel,
  folge,
  endgueltig = false,
  bestaetigen,
  gefahr = false,
  laeuft = false,
  fehler = null,
  fehlerTitel,
  onBestaetigen,
  onAbbrechen,
  knopfKlasse = '',
}: {
  offen: boolean
  titel: string
  /** Was danach anders ist. Pflicht: eine Rueckfrage ohne Folge ist keine. */
  folge: ReactNode
  endgueltig?: boolean
  bestaetigen: { text: string; symbol: Symbolname }
  gefahr?: boolean
  laeuft?: boolean
  /** Der Fehlersatz eines gescheiterten Versuchs, unveraendert angezeigt. */
  fehler?: string | null
  fehlerTitel?: string
  onBestaetigen: () => void
  onAbbrechen: () => void
  /**
   * Zusaetzliche Klassen fuer beide Knoepfe, etwa `min-h-touch-kasse` am
   * Tresen (52 px statt 44 px, N-01): Die Rueckfragen der Kasse hatten diese
   * Hoehe vor der gemeinsamen Bauform und behalten sie.
   */
  knopfKlasse?: string
}) {
  return (
    <Dialog offen={offen} titel={titel} schliessbar={!laeuft} onSchliessen={onAbbrechen}>
      <div className="flex w-[28rem] max-w-full flex-col gap-4">
        {fehler !== null && (
          <Hinweis art="fehler" titel={fehlerTitel ?? 'Das hat nicht geklappt'}>
            <p>{fehler}</p>
          </Hinweis>
        )}
        <div className="flex flex-col gap-2">
          {folge}
          {endgueltig && <p>{ENDGUELTIG_SATZ}</p>}
        </div>
        <div className="grid grid-cols-paar gap-2">
          <Knopf symbol="abbrechen" className={knopfKlasse} disabled={laeuft} onClick={onAbbrechen}>
            Abbrechen
          </Knopf>
          <Knopf
            betonung={gefahr ? 'gefahr' : 'haupt'}
            symbol={bestaetigen.symbol}
            className={knopfKlasse}
            aria-disabled={laeuft || undefined}
            aria-busy={laeuft || undefined}
            onClick={() => {
              if (!laeuft) onBestaetigen()
            }}
          >
            {bestaetigen.text}
          </Knopf>
        </div>
      </div>
    </Dialog>
  )
}
