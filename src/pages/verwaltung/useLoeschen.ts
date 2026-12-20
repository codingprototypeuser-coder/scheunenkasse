import { useRef, useState } from 'react'
import { ladeLoeschVorschau, loescheEintrag } from '../../data/loeschen'
import { zuAppError } from '../../lib/errors'
import type { Kassenclient } from '../../lib/supabase'
import { CODE_EINTRAG_FEHLT } from '../../lib/loeschen'
import type { Loeschart, LoeschUebersicht } from '../../lib/loeschen'

/**
 * Der Zustand hinter dem Loeschdialog (Spez 3.89): oeffnen, Vorschau laden,
 * loeschen, bei SK161/SK162 neu laden. Gemeinsam fuer LoeschenAktion (Inventur,
 * Einkauf) und die Abrechnungsseite, die den Dialog selbst einhaengt.
 */
export function useLoeschen(client: Kassenclient) {
  const [offen, setOffen] = useState(false)
  const [uebersicht, setUebersicht] = useState<LoeschUebersicht | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ladefehler, setLadefehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)
  // Die Begruendung lebt hier und nicht im Dialog: Nach SK161/SK162 laedt die
  // Uebersicht neu, das Getippte bleibt stehen.
  const [begruendung, setBegruendung] = useState('')
  // Das Ziel des geoeffneten Dialogs; Ref, damit laden() ohne Argumente geht.
  const ziel = useRef<{ art: Loeschart; id: string } | null>(null)
  // Nur die juengste Antwort der Vorschau zaehlt.
  const ladezaehler = useRef(0)

  async function laden() {
    const aktuell = ziel.current
    if (aktuell === null) return
    const nummer = ++ladezaehler.current
    setLaedt(true)
    setLadefehler(null)
    try {
      const antwort = await ladeLoeschVorschau(client, aktuell.art, aktuell.id)
      if (nummer === ladezaehler.current) setUebersicht(antwort)
    } catch (unbekannt) {
      if (nummer !== ladezaehler.current) return
      setUebersicht(null)
      setLadefehler(zuAppError(unbekannt).message)
    } finally {
      if (nummer === ladezaehler.current) setLaedt(false)
    }
  }

  function oeffnen(art: Loeschart, id: string) {
    ziel.current = { art, id }
    setFehler(null)
    setBegruendung('')
    setUebersicht(null)
    setOffen(true)
    void laden()
  }

  /**
   * Bei Erfolg wird `beiErfolg` gerufen; der Dialog schliesst der Aufrufer.
   * Gibt es den Eintrag nicht mehr (SK160, ein anderer Admin war schneller),
   * schliesst der Dialog hier, und `beiFehlt` erhaelt den Satz der Datenbank:
   * Die Seite behandelt den Eintrag dann wie geloescht (Ergaenzung 3.90).
   */
  async function loeschen(
    begruendung: string,
    beiErfolg: () => void,
    beiFehlt: (satz: string) => void,
  ) {
    const aktuell = ziel.current
    if (aktuell === null || uebersicht === null || laeuft) return
    setLaeuft(true)
    setFehler(null)
    try {
      await loescheEintrag(client, aktuell.art, aktuell.id, begruendung, uebersicht.stand)
      beiErfolg()
    } catch (unbekannt) {
      const f = zuAppError(unbekannt)
      if (f.code === CODE_EINTRAG_FEHLT) {
        setOffen(false)
        beiFehlt(f.message)
        return
      }
      setFehler(f.message)
      // Der Stand ist veraltet: Der Satz bleibt stehen, die Uebersicht kommt neu.
      if (f.code === 'SK161' || f.code === 'SK162') void laden()
    } finally {
      setLaeuft(false)
    }
  }

  return {
    offen,
    uebersicht,
    laedt,
    ladefehler,
    laeuft,
    fehler,
    begruendung,
    setBegruendung,
    oeffnen,
    laden,
    loeschen,
    schliessen: () => setOffen(false),
  }
}
