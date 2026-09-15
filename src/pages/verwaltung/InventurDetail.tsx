import { Link, useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeInventurBericht } from '../../data/inventur'
import { Berichtstabelle } from '../../inventur/Berichtstabelle'
import { Differenzanzeige } from '../../inventur/Differenzanzeige'
import { inventurBerichtCsv } from '../../inventur/csv'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Der Inventurbericht (Etappe 12, F-65), Route /verwaltung/inventur/:id.
 * Liest ueber inventur_bericht (Left Join — nicht gezaehlte Artikel bleiben
 * sichtbar). CSV ueber die eine Dateiausgabe; Drucken fuehrt auf die
 * Druckroute ausserhalb der Shell (R7). Der Dateiname traegt den Zaehltag in
 * Berliner Zeit — heuteBerlin nimmt dafuer den Zeitpunkt des Berichts, nie
 * toISOString().slice.
 */
export function InventurDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeInventurBericht(client, id)),
    [client, id],
  )

  if (zustand.phase === 'laedt') return <Warten text="Inventurbericht wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Der Inventurbericht konnte nicht geladen werden"
        aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
      >
        <p>{zustand.fehler.message}</p>
      </Hinweis>
    )
  }

  const bericht = zustand.daten
  if (bericht === null) {
    return (
      <Hinweis art="info" titel="Diese Inventur gibt es nicht">
        <p>Entweder wurde sie nie gebucht, oder die Adresse ist nicht mehr gültig.</p>
      </Hinweis>
    )
  }

  function alsCsv() {
    if (bericht === null) return
    dateiHerunterladen(dateiname('inventur', heuteBerlin(new Date(bericht.gezaehltAm))), inventurBerichtCsv(bericht))
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Inventur vom {formatiereZeitpunkt(bericht.gezaehltAm)}</h2>
          <p className="text-text-schwach">Gezählt von {bericht.person}</p>
          {bericht.bemerkung !== null && <p>Bemerkung: {bericht.bemerkung}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Knopf onClick={alsCsv}>Als CSV</Knopf>
          <Link to={`/druck/inventur/${bericht.id}`} className="flex min-h-touch items-center rounded-kachel border border-rand px-4 font-medium">
            Drucken
          </Link>
        </div>
      </div>

      <Differenzanzeige bericht={bericht} />

      {bericht.positionen.length === 0 ? (
        <Hinweis art="info" titel="Keine Artikel im Bericht">
          <p>Zu dieser Inventur gibt es weder gezählte noch aktive Artikel.</p>
        </Hinweis>
      ) : (
        <Berichtstabelle positionen={bericht.positionen} />
      )}
    </div>
  )
}
