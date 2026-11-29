import { Link } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { Seitenzweck } from '../../hilfe/Seitenzweck'
import { ladeInventuren } from '../../data/inventur'
import { formatiereZeitpunkt } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Liste der Inventuren (Etappe 12, F-33/F-65), Route /verwaltung/inventur.
 * Von hier gehen die beiden Wege ab: die neue Inventur (Erfassungsmaske)
 * und die gedruckte Zaehlliste (blind, R4). Der Client kommt als Prop
 * (Ruling R17).
 */
export function Inventur({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeInventuren(client), [client])

  if (zustand.phase === 'laedt') return <Warten text="Inventuren werden geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die Inventuren konnten nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const liste = zustand.daten

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Inventur</h2>
          <Seitenzweck kennung="inventur" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/druck/zaehlliste" className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand px-4 font-medium">
            <Handlungssymbol name="drucken" />
            Zählliste drucken
          </Link>
          <Link to="/verwaltung/inventur/neu" className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel bg-primaer px-4 font-medium text-primaer-text">
            <Handlungssymbol name="neu" />
            Neue Inventur
          </Link>
        </div>
      </div>

      {liste.length === 0 && !zustand.laedtNach && (
        <Hinweis art="info" titel="Noch keine Inventur">
          <p>Zuerst die Zählliste drucken und im Lager zählen, dann die Zahlen hier erfassen.</p>
        </Hinweis>
      )}

      {liste.length > 0 && (
        <table role="table" className="kartenliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Gezählt am</th>
              <th scope="col" role="columnheader" className="py-2">Person</th>
              <th scope="col" role="columnheader" className="py-2">Positionen</th>
              <th scope="col" role="columnheader" className="py-2">Abweichungen</th>
              <th scope="col" role="columnheader" className="py-2">Bemerkung</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((k) => (
              <tr role="row" key={k.id} aria-label={formatiereZeitpunkt(k.gezaehltAm)} className="border-b border-rand">
                <td role="cell" data-label="Gezählt am" className="py-2">
                  <Link to={`/verwaltung/inventur/${k.id}`} className="underline">{formatiereZeitpunkt(k.gezaehltAm)}</Link>
                </td>
                <td role="cell" data-label="Person" className="py-2">{k.person}</td>
                <td role="cell" data-label="Positionen" className="py-2">{k.anzahlPositionen}</td>
                <td role="cell" data-label="Abweichungen" className="py-2">{k.anzahlAbweichungen}</td>
                <td role="cell" data-label="Bemerkung" className="py-2">{k.bemerkung ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
