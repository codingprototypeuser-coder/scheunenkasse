import { Rueckfrage } from '../components/Rueckfrage'
import { formatiereZeitpunkt } from '../lib/datetime'

/** Was nach dem Beenden oder Ausblenden einer laufenden Liste gilt (wie in der Hilfe). */
export const NORMALE_PREISE_SATZ =
  'Ab sofort gelten wieder die normalen Preise, außer eine andere Festpreisliste ist an der Reihe.'

/** Die Liste, deren Festpreise beendet werden sollen, beim Oeffnen festgehalten. */
export interface Beendenziel {
  bezeichnung: string
  /** Hat die Liste eine Wiederholungsregel? Dann sagt die Rueckfrage, wann sie wieder gilt. */
  wiederholt: boolean
  /** Ende der laufenden Festpreise; null laesst den Satz zum Zeitplan weg. */
  giltBis: string | null
}

/**
 * Die Rueckfrage vor „Jetzt beenden“ (F-43, N-16): „Abbrechen“ zuerst, ein
 * roter Bestaetigungsknopf, „Das lässt sich nicht rückgängig machen.“. In der
 * Verwaltung und an der Kasse derselbe Wortlaut (Ergaenzung 3.10); die Seite
 * ruft beendeFestpreise selbst.
 */
export function BeendenRueckfrage({
  ziel,
  laeuft = false,
  fehler = null,
  onBestaetigen,
  onAbbrechen,
  knopfKlasse = '',
}: {
  /** null heisst: zu. */
  ziel: Beendenziel | null
  laeuft?: boolean
  fehler?: string | null
  onBestaetigen: () => void
  onAbbrechen: () => void
  knopfKlasse?: string
}) {
  return (
    <Rueckfrage
      offen={ziel !== null}
      titel={ziel === null ? '' : `„${ziel.bezeichnung}“ jetzt beenden?`}
      folge={
        ziel !== null && (
          <>
            <p>{NORMALE_PREISE_SATZ}</p>
            {ziel.wiederholt && ziel.giltBis !== null && (
              <p>Ab {formatiereZeitpunkt(ziel.giltBis)} gelten diese Festpreise wieder nach ihrem Zeitplan.</p>
            )}
          </>
        )
      }
      endgueltig
      gefahr
      bestaetigen={{ text: 'Jetzt beenden', symbol: 'beenden' }}
      laeuft={laeuft}
      fehler={fehler}
      fehlerTitel="Die Festpreise wurden nicht beendet"
      onBestaetigen={onBestaetigen}
      onAbbrechen={onAbbrechen}
      knopfKlasse={knopfKlasse}
    />
  )
}
