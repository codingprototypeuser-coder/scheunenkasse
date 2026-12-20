import { useLocation, useNavigate } from 'react-router'
import { hatMindestensRolle } from '../../auth/rollen'
import { useSession } from '../../auth/useSession'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Loeschdialog } from '../../components/Loeschdialog'
import type { Kassenclient } from '../../lib/supabase'
import type { Loeschart } from '../../lib/loeschen'
import { useLoeschen } from './useLoeschen'

/**
 * Der Knopf „Loeschen“ samt Dialog fuer die Detailseiten von Inventur und
 * Einkauf (Spez 3.89). Nur ein Admin sieht ihn; die Berechtigung erzwingt die
 * Datenbank. Nach dem Loeschen geht es mit dem Satz im Router-Zustand zur Liste,
 * ebenso, wenn es den Eintrag schon nicht mehr gibt (SK160). Der Titel
 * „Geloescht“ stimmt in beiden Faellen.
 */
export function LoeschenAktion({
  client,
  art,
  id,
  titel,
  hinweis,
  liste,
}: {
  client: Kassenclient
  art: Loeschart
  id: string
  /** Titel des Dialogs, z. B. „Einkauf vom 18.12.2026 löschen?“ */
  titel: string
  /** Der Satz fuer die Liste nach dem Loeschen. */
  hinweis: string
  /** Pfad der Liste, zu der es nach dem Loeschen geht. */
  liste: string
}) {
  const { profil } = useSession()
  const navigate = useNavigate()
  const dialog = useLoeschen(client)

  if (!hatMindestensRolle(profil?.rolle, 'admin')) return null

  return (
    <>
      <Knopf symbol="loeschen" betonung="zweit" onClick={() => dialog.oeffnen(art, id)}>
        Löschen
      </Knopf>
      <Loeschdialog
        offen={dialog.offen}
        titel={titel}
        uebersicht={dialog.uebersicht}
        laedt={dialog.laedt}
        ladefehler={dialog.ladefehler}
        laeuft={dialog.laeuft}
        fehler={dialog.fehler}
        begruendung={dialog.begruendung}
        beiBegruendung={dialog.setBegruendung}
        beiErneutLaden={() => void dialog.laden()}
        beiLoeschen={(begruendung) =>
          void dialog.loeschen(
            begruendung,
            () => void navigate(liste, { state: { hinweis } }),
            // SK160: geloescht hat ein anderer, die Liste nennt den Satz der Datenbank.
            (satz) => void navigate(liste, { state: { hinweis: satz } }),
          )
        }
        beiSchliessen={dialog.schliessen}
      />
    </>
  )
}

/** Der Satz nach dem Loeschen, den die Liste ueber den Router-Zustand erhaelt. */
export function GeloeschtHinweis() {
  const { state } = useLocation() as { state: { hinweis?: unknown } | null }
  const satz = state?.hinweis
  if (typeof satz !== 'string' || satz === '') return null
  return (
    <Hinweis art="info" hoeflich titel="Gelöscht">
      <p>{satz}</p>
    </Hinweis>
  )
}
