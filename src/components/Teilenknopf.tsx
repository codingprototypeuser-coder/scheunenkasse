import { useEffect, useRef, useState, type ReactElement } from 'react'
import { teilen, type Teilauftrag, type Teilergebnis } from '../lib/teilen'
import { Knopf } from './Knopf'

/**
 * Der Knopf „Teilen" mit seinen Meldungen (Vorhaben 6).
 *
 * Der Name wechselt nie. Gesperrt ist er per `aria-disabled` (Ruling R84,
 * Fokus bleibt), solange das Fenster des Geraets offen ist: Ein zweiter
 * Aufruf von `share` wirft InvalidStateError und fiele sonst auf Kopieren.
 * Die Sperre steht zusaetzlich in einer Referenz, weil zwei Klicks vor dem
 * naechsten Render beide noch einen freien Knopf sehen.
 *
 * LIVE-REGION: immer im Baum; der Satz darin traegt einen `key`, der bei
 * jedem Ergebnis hochzaehlt. Ein zweites gleiches Ergebnis haengt den Satz so
 * neu ein, und der Screenreader sagt ihn erneut an (sonst bliebe derselbe
 * Text unveraendert stehen und bliebe stumm).
 */
export function Teilenknopf({
  auftrag,
  tabellenhinweis,
}: {
  auftrag: Teilauftrag
  tabellenhinweis?: string
}): ReactElement {
  const [laeuft, setLaeuft] = useState(false)
  const [ergebnis, setErgebnis] = useState<Teilergebnis | null>(null)
  const [durchlauf, setDurchlauf] = useState(0)
  const sperre = useRef(false)
  const feldRef = useRef<HTMLTextAreaElement>(null)

  const zeigen = ergebnis?.art === 'zeigen'
  useEffect(() => {
    if (zeigen) feldRef.current?.select()
  }, [zeigen, durchlauf])

  function beiKlick() {
    if (sperre.current) return
    sperre.current = true
    setLaeuft(true)
    // Synchron aus dem Klick: kein await davor (Nutzergeste).
    let versprechen: Promise<Teilergebnis>
    try {
      versprechen = teilen(auftrag)
    } catch (fehler) {
      versprechen = Promise.reject(fehler instanceof Error ? fehler : new Error(String(fehler)))
    }
    void versprechen
      .catch((fehler: unknown): Teilergebnis => {
        // Unerwartet: der Knopf darf nie gesperrt bleiben, der Text wird gezeigt.
        console.warn('Teilen unerwartet gescheitert, der Text wird gezeigt', fehler)
        return { art: 'zeigen' }
      })
      .then((neu) => {
        sperre.current = false
        setLaeuft(false)
        setErgebnis(neu)
        setDurchlauf((n) => n + 1)
      })
  }

  const hatteDateien = (auftrag.dateien?.length ?? 0) > 0
  const dateienFehlen =
    hatteDateien &&
    ergebnis !== null &&
    ((ergebnis.art === 'geteilt' && !ergebnis.mitDateien) ||
      ergebnis.art === 'kopiert' ||
      ergebnis.art === 'zeigen')

  return (
    // KEIN `gap` AN DER WURZEL: Die leere Live-Region bekaeme sonst einen
    // Abstand, die Komponente waere hoeher als der Knopf, und die Nachbarn in
    // einer Knopfzeile streckten sich mit. Den Abstand traegt jede vorhandene
    // Meldung und das Feld selbst (`mt-2`); die Knopfzeilen stehen auf
    // `items-start`.
    <div className="flex flex-col">
      <div>
        <Knopf type="button" symbol="teilen" aria-disabled={laeuft || undefined} onClick={beiKlick}>
          Teilen
        </Knopf>
      </div>
      <div role="status" className="text-sm">
        {ergebnis?.art === 'kopiert' && (
          <p key={durchlauf} className="mt-2">
            Text kopiert. Jetzt in WhatsApp oder Mail einfügen.
          </p>
        )}
        {zeigen && (
          <p key={durchlauf} className="mt-2">
            Bitte den Text markieren und kopieren.
          </p>
        )}
        {dateienFehlen && tabellenhinweis !== undefined && (
          <p key={`t${durchlauf}`} className="mt-2">
            {tabellenhinweis}
          </p>
        )}
      </div>
      {zeigen && (
        <textarea
          ref={feldRef}
          readOnly
          aria-label="Text zum Teilen"
          value={auftrag.text}
          rows={Math.min(8, auftrag.text.split('\n').length + 1)}
          className="mt-2 w-full rounded-kachel border border-feldrand bg-flaeche p-2 text-sm text-text"
        />
      )}
    </div>
  )
}
