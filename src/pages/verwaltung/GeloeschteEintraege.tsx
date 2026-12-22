import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { Seitenzweck } from '../../hilfe/Seitenzweck'
import { ladeGeloeschteEintraege } from '../../data/loeschen'
import { formatiereZeitpunkt } from '../../lib/datetime'
import { GRENZE_GELOESCHTE } from '../../lib/loeschen'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Das Protokoll der Loeschungen (Spez 3.89), Route /verwaltung/geloescht,
 * nur fuer Admins. Die Datenbank liefert die Liste nur an Admins; die Route
 * sperrt zusaetzlich RequireRolle. Der Client kommt als Prop (Ruling R17).
 */
export function GeloeschteEintraege({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeGeloeschteEintraege(client), [client])

  if (zustand.phase === 'laedt') {
    return <Warten text="Gelöschte Einträge werden geladen …" />
  }
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Die gelöschten Einträge konnten nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const liste = zustand.daten

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Gelöschte Einträge</h2>
        <Seitenzweck kennung="geloescht" />
      </div>

      {liste.length === 0 && !zustand.laedtNach && (
        <Hinweis art="info" titel="Noch nichts gelöscht">
          <p>Löschen lassen sich Abrechnungen, Inventuren und Einkäufe, jeweils in ihrer Detailansicht.</p>
        </Hinweis>
      )}

      {liste.length > 0 && (
        // Unter 48rem kurze Zeilen ohne Aufklappen (Spez 3.99), darueber drei
        // Spalten; die Begruendung steht klein unter dem Eintrag.
        <table
          aria-busy={zustand.laedtNach || undefined}
          role="table"
          className="kartenliste kompaktliste w-full border-collapse text-left text-sm"
        >
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2 pr-2">Gelöscht am</th>
              <th scope="col" role="columnheader" className="py-2 pr-2">Eintrag</th>
              <th scope="col" role="columnheader" className="py-2">Von</th>
            </tr>
          </thead>
          <tbody>
            {liste.map((e) => (
              <tr role="row" key={e.id} className="border-b border-rand">
                <td role="cell" data-label="Gelöscht am" className="whitespace-nowrap py-2 pr-2 align-top">{formatiereZeitpunkt(e.geloeschtAm)}</td>
                <td role="cell" data-label="Eintrag" className="unter py-2 pr-2 align-top">
                  <span>
                    {e.bezeichnung}
                    <span className="block text-xs text-text-schwach">{e.begruendung}</span>
                  </span>
                </td>
                <td role="cell" data-label="Von" className="unter benannt py-2 align-top">{e.geloeschtVon}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {liste.length >= GRENZE_GELOESCHTE && (
        // Die Datenbank liefert hoechstens so viele; ohne den Satz saehe die
        // Liste vollstaendig aus (Ergaenzung 3.90).
        <p className="text-sm text-text-schwach">Gezeigt werden die neuesten {GRENZE_GELOESCHTE} Einträge.</p>
      )}
    </div>
  )
}
