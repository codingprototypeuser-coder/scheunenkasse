import { useId } from 'react'
import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Warten } from '../components/Warten'
import { formatiereDatum, formatiereUhrzeit } from '../lib/datetime'
import type { Zustand } from '../lib/useAsync'
import {
  BESTAETIGUNG_WARTET,
  DETAIL_OEFFNEN,
  WARTET_ERKLAERUNG,
  WARTET_LEER,
  wartendeAnzahlSatz,
} from './saetze'
import type { Abschlusszeile } from './typen'

/**
 * Der Abschnitt „Wartet auf Bestätigung“ auf der Seite „Abrechnung“
 * (Spezifikation 3.22), nur fuer Verwalter und Admin.
 *
 * WARUM EIN EIGENER ABSCHNITT: „Frühere Abrechnungen“ laedt nur die neuesten
 * 20. Eine wartende Abrechnung dahinter waere sonst unerreichbar und ihr Monat
 * gesperrt (Entwurf, „Erreichbarkeit“). Dieser Abschnitt zeigt ALLE wartenden,
 * aelteste zuerst, und jede oeffnet dieselbe Detailansicht mit „Abrechnung
 * bestätigen“.
 *
 * Die Ueberschrift steht in jedem Zustand: Auch beim Laden, im Fehler und im
 * Leerzustand weiss man, worum es in diesem Abschnitt geht. Die Seite reicht
 * den Ladezustand herein; die Datenbank kennt dieser Baustein nicht.
 */
export function WartendeAbrechnungen({
  zustand,
  beiErneutLaden,
  beiOeffnen,
}: {
  zustand: Zustand<Abschlusszeile[]>
  beiErneutLaden: () => void
  beiOeffnen: (zeile: Abschlusszeile) => void
}): ReactElement {
  const titelId = useId()

  return (
    <section aria-labelledby={titelId} className="flex flex-col gap-3">
      <h2 id={titelId} className="text-lg font-semibold">
        {BESTAETIGUNG_WARTET}
      </h2>

      {/* Nach jeder Bestaetigung laedt die Seite nach, und die Phase bleibt
          dabei 'bereit' (useAsync, R61). Aus leerer Liste heraus traegt dann
          <Warten> die Flaeche und nicht der Leersatz: Der behauptete sonst
          „keine“, bevor die Antwort da ist. Steht schon eine Liste, bleibt sie
          unter aria-busy stehen. Vorbild Bestand.tsx (`leerSatzSteht`). */}
      {(zustand.phase === 'laedt' ||
        (zustand.phase === 'bereit' && zustand.laedtNach && zustand.daten.length === 0)) && (
        <Warten text="Die wartenden Abrechnungen werden geladen …" />
      )}

      {/* Ruling R64: Der Kasten bringt die Handlung mit, die sein Satz
          verlangt. */}
      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die wartenden Abrechnungen konnten nicht geladen werden"
          aktionen={
            <Knopf symbol="erneut" onClick={beiErneutLaden}>
              Erneut versuchen
            </Knopf>
          }
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && !zustand.laedtNach && zustand.daten.length === 0 && (
        <p className="text-text-schwach">{WARTET_LEER}</p>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <>
          <p className="font-medium">{wartendeAnzahlSatz(zustand.daten.length)}</p>
          <p className="text-text-schwach">{WARTET_ERKLAERUNG}</p>
          <ul aria-busy={zustand.laedtNach || undefined} className="flex flex-col">
            {zustand.daten.map((zeile) => (
              <li
                key={zeile.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-rand py-2"
              >
                {/* Datum und Uhrzeiten wie in „Frühere Abrechnungen“. */}
                <span className="min-w-44">
                  {formatiereDatum(zeile.zeitraumVon)}, {formatiereUhrzeit(zeile.zeitraumVon)} bis{' '}
                  {formatiereUhrzeit(zeile.zeitraumBis)}
                </span>
                <span className="text-text-schwach">
                  Gezählt <Betrag cent={zeile.istCent} />
                </span>
                <Knopf type="button" symbol="ansehen" onClick={() => beiOeffnen(zeile)}>
                  {DETAIL_OEFFNEN}
                </Knopf>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
