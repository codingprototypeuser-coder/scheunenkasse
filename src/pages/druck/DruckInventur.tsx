import { useParams } from 'react-router'
import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeInventurBericht } from '../../data/inventur'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { Berichtstabelle } from '../../inventur/Berichtstabelle'
import { Differenzanzeige } from '../../inventur/Differenzanzeige'
import { formatiereZeitpunkt, heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/** Die Druckansicht des Inventurberichts (F-65, F-67), Route /druck/inventur/:id. */
export function DruckInventur({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const zustand = useAsync(
    () => (id === undefined ? Promise.resolve(null) : ladeInventurBericht(client, id)),
    [client, id],
  )
  const bericht = zustand.phase === 'bereit' ? zustand.daten : null
  const titel = bericht === null ? 'Inventurbericht' : `Inventurbericht ${heuteBerlin(new Date(bericht.gezaehltAm))}`

  return (
    <Druckseite titel={titel} zurueck={{ zu: `/verwaltung/inventur/${id ?? ''}`, text: 'Zurück zum Bericht' }}>
      {zustand.phase === 'laedt' && <Warten text="Inventurbericht wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Der Inventurbericht konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && bericht === null && (
        <Hinweis art="info" titel="Diese Inventur gibt es nicht">
          <p>Entweder wurde sie nie gebucht, oder die Adresse ist nicht mehr gültig.</p>
        </Hinweis>
      )}
      {bericht !== null && (
        <>
          <Druckkopf
            titel="Inventurbericht"
            untertitel={`Gezählt am ${formatiereZeitpunkt(bericht.gezaehltAm)} von ${bericht.person}`}
            unterschrift
          />
          {bericht.bemerkung !== null && <p>Bemerkung: {bericht.bemerkung}</p>}
          <Differenzanzeige bericht={bericht} />
          {bericht.positionen.length === 0 ? (
            <Hinweis art="info" titel="Keine Getränke im Bericht">
              <p>Zu dieser Inventur gibt es weder gezählte noch aktive Getränke.</p>
            </Hinweis>
          ) : (
            <Berichtstabelle positionen={bericht.positionen} druck />
          )}
        </>
      )}
    </Druckseite>
  )
}
