import { useId } from 'react'
import { Betrag } from '../components/Betrag'
import { Geldfeld } from '../components/Geldfeld'
import { Getraenkename } from '../components/Getraenkename'

/**
 * Eine Zeile der Preisseite (Spez 3.54): links das Getraenk mit seinem
 * normalen Preis, rechts das Feld „Festpreis“ oder, bei einer ausgeblendeten
 * Liste, der Festpreis nur als Betrag.
 *
 * KENNT KEINE DATENQUELLE: Name und Cent kommen als schlichte Props, nicht
 * als Artikel aus src/data/ (Schichtung, CLAUDE.md). Ob ein Betrag gilt,
 * entscheidet die Datenbank; hier wird nur angezeigt und eingegeben.
 */

/** Was eine bearbeitbare Zeile zusaetzlich braucht. */
export interface FestpreisFeld {
  wert: string
  fehler: string | null
  onWert: (wert: string) => void
  onFehler: (fehler: string | null) => void
  gesperrt: boolean
  /** Der Wert liegt ausserhalb dessen, was die Datenbank annimmt (aenderungenAus). */
  ungueltig: boolean
  /** Kennungen der Saetze, die das Feld erklaeren (Seitensatz, Sperrgrund). */
  beschriebenVon?: string
  /** Das Feld ist geleert, und bisher gab es einen Festpreis. */
  zuruecknehmen: boolean
}

export function FestpreisZeile({
  name,
  bezeichnung,
  groesse,
  normalpreisCent,
  festpreisCent,
  feld,
}: {
  name: string
  /** Fuer die Anzeige: Die Groesse bricht nicht in sich um (Spez 3.57). */
  bezeichnung: string
  groesse: string | null
  normalpreisCent: number | null
  /** Der geladene Festpreis; angezeigt nur ohne `feld`. */
  festpreisCent: number | null
  /** null: nur lesend (ausgeblendete Liste), kein Feld. */
  feld: FestpreisFeld | null
}) {
  const fehlerId = useId()
  return (
    // aria-label wie in Zaehlvorlage.tsx: Die Zeile heisst wie ihr Getraenk.
    <li aria-label={name} className="flex flex-col gap-1 border-b border-rand py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium"><Getraenkename bezeichnung={bezeichnung} groesse={groesse} /></span>
          <span className="text-sm text-text-schwach">
            Normaler Preis: <Betrag cent={normalpreisCent} unbekannt="keiner hinterlegt" />
          </span>
        </div>
        {feld === null ? (
          <span>
            Festpreis: <Betrag cent={festpreisCent} unbekannt="keiner" />
          </span>
        ) : (
          <div className="w-32">
            <Geldfeld
              beschriftung="Festpreis"
              vorgelesen={name}
              wert={feld.wert}
              // Spez 3.59: Den Fehlersatz zeigt die Zeile selbst, unter der
              // ganzen Zeile (siehe unten). In der 8rem-Spalte brach er unter
              // 360 px auf rund vier Zeilen um. Das Feld bleibt dabei an
              // seinem Platz; eine breitere Spalte nur mit Fehler liess es
              // beim ersten Tastendruck zurueckspringen. Rand und Verweis
              // tragen ungueltig und beschriebenVon, wie sonst der eigene Satz.
              fehler={null}
              onWert={feld.onWert}
              onFehler={feld.onFehler}
              disabled={feld.gesperrt}
              ungueltig={feld.ungueltig || feld.fehler !== null}
              beschriebenVon={feld.fehler !== null ? fehlerId : feld.beschriebenVon}
              // Den Sprung macht weiterMitEingabetaste am Container der
              // Seite; hier steht nur, was die Taste anzeigt (Spez 3.50).
              enterKeyHint="next"
              // Abstand nach unten beim Hineinrollen: Die klebende Leiste der
              // Seite deckt sonst das Feld zu, das gerade den Fokus bekommt.
              // Die Hoehe deckt Zaehler, Knopf und einen umbrechenden
              // Sperrgrund ab.
              className="scroll-mb-[10rem]"
            />
          </div>
        )}
      </div>
      {feld !== null && feld.fehler !== null && (
        // Wie im Geldfeld: role="alert", kein Hinweis-Kasten.
        <p id={fehlerId} role="alert" className="text-sm text-gefahr">
          {feld.fehler}
        </p>
      )}
      {feld !== null && feld.zuruecknehmen && (
        <p role="status" className="text-sm text-warnung">
          Wird zurückgenommen. Dann gilt der normale Preis.
        </p>
      )}
    </li>
  )
}
