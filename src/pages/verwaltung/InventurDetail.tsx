import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Knopf } from '../../components/Knopf'
import { Rueckweg } from '../../components/Rueckweg'
import { Warten } from '../../components/Warten'
import { LoeschenAktion } from './LoeschenAktion'
import { ladeInventurBericht } from '../../data/inventur'
import { Berichtstabelle } from '../../inventur/Berichtstabelle'
import { Differenzanzeige } from '../../inventur/Differenzanzeige'
import { inventurBerichtCsv } from '../../inventur/csv'
import { dateiHerunterladen, dateiname } from '../../lib/dateiausgabe'
import { formatiereDatum, formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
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
  // Der Rueckweg steht ausserhalb der Lade-, Fehler- und Nicht-gefunden-
  // Weichen des Berichts, damit er in jedem Zustand da ist (Spezifikation 3.28).
  return (
    <div className="flex flex-col gap-6">
      <Rueckweg zu="/verwaltung/inventur" text="Zurück zu den Inventuren" />
      <InventurBericht client={client} />
    </div>
  )
}

function InventurBericht({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeInventurBericht(client, id)),
    [client, id],
  )
  // Der Fehlersatz eines Downloads (F3): dateiHerunterladen wirft, und der
  // Aufruf steht in onClick, das keine React-Fehlergrenze faengt.
  const [dateiFehler, setDateiFehler] = useState<string | null>(null)

  if (zustand.phase === 'laedt') return <Warten text="Inventurbericht wird geladen …" />
  if (zustand.phase === 'fehler') {
    return (
      <Hinweis
        art="fehler"
        titel="Der Inventurbericht konnte nicht geladen werden"
        aktionen={<Knopf symbol="erneut" onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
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
    try {
      dateiHerunterladen(dateiname('inventur', heuteBerlin(new Date(bericht.gezaehltAm))), inventurBerichtCsv(bericht))
      setDateiFehler(null)
    } catch (fehler) {
      setDateiFehler(fehler instanceof Error ? fehler.message : 'Unbekannter Fehler.')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">Inventur vom {formatiereZeitpunkt(bericht.gezaehltAm)}</h2>
          <p className="text-text-schwach">Gezählt von {bericht.person}</p>
          {bericht.bemerkung !== null && <p>Bemerkung: {bericht.bemerkung}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Knopf symbol="herunterladen" onClick={alsCsv}>Als CSV</Knopf>
          <Link to={`/druck/inventur/${bericht.id}`} className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium">
            <Handlungssymbol name="drucken" />
            Drucken
          </Link>
          {/* Die Woche ist die Vorgabe der Vergleichsseite; dort laesst sie
              sich umstellen. */}
          <Link
            to={`/verwaltung/inventur/vergleich?bis=${encodeURIComponent(bericht.id)}&spanne=woche`}
            className="inline-flex min-h-touch items-center justify-center gap-2 rounded-kachel border border-rand bg-flaeche px-4 font-medium"
          >
            <Handlungssymbol name="ansehen" />
            Mit früherer Inventur vergleichen
          </Link>
        </div>
      </div>

      {dateiFehler !== null && (
        <Hinweis art="fehler" titel="Die Datei konnte nicht gespeichert werden">
          <p>{dateiFehler}</p>
        </Hinweis>
      )}

      <Differenzanzeige bericht={bericht} />

      {bericht.positionen.length === 0 ? (
        <Hinweis art="info" titel="Keine Getränke im Bericht">
          <p>Zu dieser Inventur gibt es weder gezählte noch aktive Getränke.</p>
        </Hinweis>
      ) : (
        <Berichtstabelle positionen={bericht.positionen} />
      )}

      {/* Am Ende wie beim Einkauf (Spez 3.100). */}
      <div className="empty:hidden">
        <LoeschenAktion
          client={client}
          art="inventur"
          id={bericht.id}
          titel={`Inventur vom ${formatiereDatum(bericht.gezaehltAm)} löschen?`}
          hinweis={`Die Inventur vom ${formatiereDatum(bericht.gezaehltAm)} ist gelöscht.`}
          liste="/verwaltung/inventur"
        />
      </div>
    </div>
  )
}
