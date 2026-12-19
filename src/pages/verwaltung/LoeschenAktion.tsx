import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { hatMindestensRolle } from '../../auth/rollen'
import { useSession } from '../../auth/useSession'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Loeschdialog } from '../../components/Loeschdialog'
import { ladeLoeschVorschau, loescheEintrag } from '../../data/loeschen'
import { zuAppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import type { Loeschart, LoeschUebersicht } from '../../lib/loeschen'

/**
 * Der Knopf „Loeschen“ samt Dialog fuer die Detailseiten von Inventur und
 * Einkauf (Spez 3.89). Nur ein Admin sieht ihn; die Berechtigung erzwingt die
 * Datenbank. Nach dem Loeschen geht es mit dem Satz im Router-Zustand zur Liste.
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
  const [offen, setOffen] = useState(false)
  const [uebersicht, setUebersicht] = useState<LoeschUebersicht | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ladefehler, setLadefehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  // Nur die juengste Antwort der Vorschau zaehlt.
  const ladezaehler = useRef(0)

  if (!hatMindestensRolle(profil?.rolle, 'admin')) return null

  async function laden() {
    const nummer = ++ladezaehler.current
    setLaedt(true)
    setLadefehler(null)
    try {
      const antwort = await ladeLoeschVorschau(client, art, id)
      if (nummer === ladezaehler.current) setUebersicht(antwort)
    } catch (unbekannt) {
      if (nummer !== ladezaehler.current) return
      setUebersicht(null)
      setLadefehler(zuAppError(unbekannt).message)
    } finally {
      if (nummer === ladezaehler.current) setLaedt(false)
    }
  }

  function oeffnen() {
    setFehler(null)
    setUebersicht(null)
    setOffen(true)
    void laden()
  }

  async function loeschen(begruendung: string) {
    if (uebersicht === null || laeuft) return
    setLaeuft(true)
    setFehler(null)
    try {
      await loescheEintrag(client, art, id, begruendung, uebersicht.stand)
      void navigate(liste, { state: { hinweis } })
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      setFehler(f.message)
      // Der Stand ist veraltet: Der Satz bleibt stehen, die Uebersicht kommt neu.
      if (f.code === 'SK161' || f.code === 'SK162') void laden()
    } finally {
      setLaeuft(false)
    }
  }

  return (
    <>
      <Knopf symbol="loeschen" betonung="zweit" onClick={oeffnen}>
        Löschen
      </Knopf>
      <Loeschdialog
        offen={offen}
        titel={titel}
        uebersicht={uebersicht}
        laedt={laedt}
        ladefehler={ladefehler}
        laeuft={laeuft}
        fehler={fehler}
        beiErneutLaden={() => void laden()}
        beiLoeschen={(begruendung) => void loeschen(begruendung)}
        beiSchliessen={() => setOffen(false)}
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
