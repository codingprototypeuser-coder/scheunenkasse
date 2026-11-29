import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { NavigationssperreKontext } from './navigationssperreKontext'
import type { Sperrrahmen } from './navigationssperreKontext'

/**
 * Stellt die Navigationssperre bereit; App.tsx haengt ihn INNERHALB des
 * BrowserRouter um die Routen — die Shell benutzt in der Rueckfrage
 * useNavigate.
 *
 * Diese Datei exportiert ausschliesslich die Komponente; Schnittstelle,
 * Kontext und Hook stehen in navigationssperreKontext.ts (Ruling R144/R155,
 * Begruendung dort).
 */
export function NavigationssperreProvider({ children }: { children: ReactNode }) {
  const [sperre, setSperre] = useState<{ satz: string | null; rahmen: Sperrrahmen | null }>({
    satz: null,
    rahmen: null,
  })

  // STABIL wie vorher der Setter aus useState: Kasse, „Einkauf erfassen“ und
  // „Neue Inventur“ haengen ihren Sperr-Effekt an diese Funktion. Eine neue Identitaet je
  // Rendern liesse ihn bei jedem Satzwechsel aufraeumen und neu setzen.
  // Der Rahmen faellt mit dem Satz, damit ein spaeterer Satz ohne Rahmen nicht
  // den Titel der vorigen Seite erbt.
  const setzeSperrsatz = useCallback((satz: string | null, rahmen?: Sperrrahmen) => {
    setSperre({ satz, rahmen: satz === null ? null : (rahmen ?? null) })
  }, [])

  // useMemo, damit die Shell nicht bei jedem Rendern von App ein neues
  // Kontextobjekt sieht.
  const wert = useMemo(
    () => ({ sperrsatz: sperre.satz, sperrrahmen: sperre.rahmen, setzeSperrsatz }),
    [sperre, setzeSperrsatz],
  )

  return <NavigationssperreKontext.Provider value={wert}>{children}</NavigationssperreKontext.Provider>
}
