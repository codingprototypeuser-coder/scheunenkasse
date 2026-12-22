import { Link } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { GeloeschtHinweis } from './LoeschenAktion'
import { Seitenzweck } from '../../hilfe/Seitenzweck'
import { ladeInventuren } from '../../data/inventur'
import { formatiereZeitpunkt } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Liste der Inventuren (Etappe 12, F-33/F-65), Route /verwaltung/inventur.
 * Von hier gehen die Wege ab: die neue Inventur (Erfassungsmaske), die
 * gedruckte Zaehlliste (blind, R4) und der Vergleich zweier Inventuren.
 * Der Client kommt als Prop (Ruling R17).
 */
export function Inventur({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeInventuren(client), [client])

  if (zustand.phase === 'laedt') {
    return (
      <>
        <GeloeschtHinweis />
        <Warten text="Inventuren werden geladen …" />
      </>
    )
  }
  if (zustand.phase === 'fehler') {
    return (
      <div className="flex flex-col gap-6">
        <GeloeschtHinweis />
        <Hinweis
          art="fehler"
          titel="Die Inventuren konnten nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      </div>
    )
  }

  const liste = zustand.daten

  return (
    <div className="flex flex-col gap-6">
      <GeloeschtHinweis />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Inventur</h2>
          <Seitenzweck kennung="inventur" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/druck/zaehlliste" className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium">
            <Handlungssymbol name="drucken" />
            Zählliste drucken
          </Link>
          {/* Dauerhafter Weg zum Vergleich (N-15), auch im Leerzustand.
              Ein eigenes Symbol fuer „vergleichen“ gibt es nicht; `ansehen`
              ist das naechste: Der Vergleich liest nur. */}
          <Link to="/verwaltung/inventur/vergleich" className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium">
            <Handlungssymbol name="ansehen" />
            Inventuren vergleichen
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
        /* EINE ZEILE JE INVENTUR, AUCH AM TELEFON (Spezifikation 3.36), wie
           die Einkaeufe seit 3.34. Bis 3.35 trug die Tabelle `kartenliste`
           und wurde unter 48rem zu Karten, je Inventur rund 190 px hoch.

           Drei Spalten statt fuenf, gemessen am 29.11.2026 mit `text-sm`:
           Schon vier Koepfe („Gezählt am“, „Person“, „Positionen“,
           „Abweichungen“) liefen bei 390 px Breite 36 px ueber, weil das
           Datum die Uhrzeit traegt. Positionen und Abweichungen stehen
           deshalb in einer Spalte als „1 von 12“ (wie im Bericht: „12 von
           12 Getränken gezählt · 1 Abweichung“), und die Bemerkung steht
           klein unter dem Datum statt in einer eigenen Spalte. So passt die
           Zeile bis 320 px. Ein Baum fuer alle Breiten, kein zweiter fuer
           das Telefon (index.css, `kartenliste`: sonst stuende jeder Text
           doppelt im DOM). */
        // Bei sehr grosser Schrift rollt die Tabelle am Telefon fuer sich, wie
        // die der Einkaeufe (Spez 3.101, 3.107). Das weiche Trennzeichen im
        // Kopf: Bei 320 px lief sie sonst 13 px ueber (gemessen am 22.12.2026).
        <div className="max-md:-mx-1 max-md:overflow-x-auto max-md:px-1">
        <table
          // Ruling R85, wie in Einkauf.tsx: Waehrend nachgeladen wird, ist
          // die Tabelle als beschaeftigt gemeldet.
          aria-busy={zustand.laedtNach || undefined}
          className="w-full border-collapse text-left text-sm"
        >
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2 pr-2">Gezählt am</th>
              <th scope="col" className="py-2 pr-2">Person</th>
              <th scope="col" className="py-2 text-right">{'Abwei\u00ADchungen'}</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((k) => (
              <tr key={k.id} className="border-b border-rand">
                <td className="py-3 pr-2">
                  {/* 44 px hoch antippbar (N-01, Spez 3.104), wie in Einkauf.tsx.
                      Das Datum bricht nie um, die Bemerkung darunter schon:
                      Sie richtet sich nach der Breite des Datums und macht
                      die Spalte nicht breiter. */}
                  <Link to={`/verwaltung/inventur/${k.id}`} className="-my-3 inline-block whitespace-nowrap py-3 underline">
                    {formatiereZeitpunkt(k.gezaehltAm)}
                  </Link>
                  {k.bemerkung && <span className="block text-xs text-text-schwach">{k.bemerkung}</span>}
                </td>
                <td className="py-2 pr-2">{k.person}</td>
                <td className="whitespace-nowrap py-2 text-right tabular-nums">
                  {k.anzahlAbweichungen} von {k.anzahlPositionen}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </div>
  )
}
