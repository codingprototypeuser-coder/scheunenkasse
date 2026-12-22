import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Handlungssymbol } from '../components/Handlungssymbol'
import { Knopf } from '../components/Knopf'

/**
 * Die Huelle jeder Druckseite (F-67, R7). Sie liegt als eigene Route NEBEN
 * der Shell und rendert deshalb keine Navigation — nichts, was per
 * print:hidden zu verstecken waere. Was nur am Bildschirm gehoert (Knopf,
 * Rueckweg), steht in .nur-bildschirm; print.css blendet es aus.
 *
 * DER DOKUMENTTITEL ist der Dateiname bei „Als PDF speichern": Ohne ihn
 * hiesse jede gespeicherte Datei „Scheunenkasse". Beim Verlassen faellt er
 * zurueck.
 */
const APP_TITEL = 'Scheunenkasse'

export function Druckseite({
  titel, zurueck, children,
}: {
  titel: string
  zurueck: { zu: string; text: string }
  children: ReactNode
}) {
  useEffect(() => {
    document.title = titel
    return () => {
      document.title = APP_TITEL
    }
  }, [titel])

  return (
    <div className="druckseite mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">
      <div className="nur-bildschirm @container flex flex-wrap items-center gap-3">
        <Knopf betonung="haupt" symbol="drucken" onClick={() => window.print()}>
          Drucken
        </Knopf>
        <Link to={zurueck.zu} className="inline-flex min-h-touch items-center gap-2 px-2 underline">
          <Handlungssymbol name="zurueck" />
          {/* Trennung wie in Rueckweg.tsx (Spez 3.109). */}
          <span className="min-w-0 wrap-anywhere @max-[14rem]:hyphens-auto">{zurueck.text}</span>
        </Link>
        <span className="text-sm text-text-schwach">Für eine PDF-Datei im Druckdialog „Als PDF speichern“ wählen.</span>
      </div>
      {/* Am Telefon ist das Blatt breiter als der Bildschirm. Es rollt fuer
          sich, statt die ganze Seite mitzuziehen (Spez 3.101). Ab 48rem ragt
          eine breite Tabelle wie bisher in den freien Rand, und auf Papier
          darf nichts abgeschnitten werden. */}
      <div className="flex flex-col gap-6 max-md:overflow-x-auto print:overflow-visible">{children}</div>
    </div>
  )
}
