import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { NavigationssperreKontext } from './navigationssperreKontext'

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
  const [sperrsatz, setzeSperrsatz] = useState<string | null>(null)

  // useMemo, damit die Shell nicht bei jedem Rendern von App ein neues
  // Kontextobjekt sieht — der Setter aus useState ist stabil.
  const wert = useMemo(() => ({ sperrsatz, setzeSperrsatz }), [sperrsatz])

  return <NavigationssperreKontext.Provider value={wert}>{children}</NavigationssperreKontext.Provider>
}
