import { Outlet } from 'react-router'
import { useSession } from '../auth/useSession'
import { Knopf } from './Knopf'

/**
 * Rahmen der angemeldeten Anwendung: Kopfzeile mit Namen und Abmelden,
 * darunter die jeweilige Seite.
 *
 * Die Druckansichten aus E12 haengen ausdruecklich NICHT unter dieser Shell,
 * sondern als eigene Routen daneben. Eine Kopfzeile, die per print:hidden
 * verschwindet, vergisst man; eine, die gar nicht erst gerendert wird, nicht.
 */
export function Shell() {
  const { profil, abmelden } = useSession()

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-rand bg-flaeche-2 px-4 py-3">
        <h1 className="text-lg font-semibold tracking-tight">Scheunenkasse</h1>
        <div className="flex items-center gap-3">
          {/* Der Name ist auf schmalen Geraeten weg, die Schaltflaeche nie —
              Abmelden muss laut F-04 jederzeit moeglich sein. */}
          <span className="hidden text-sm text-text-schwach sm:inline">
            {profil?.anzeigename ?? ''}
          </span>
          <Knopf onClick={() => void abmelden()}>Abmelden</Knopf>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 p-4">
        <Outlet />
      </main>
    </div>
  )
}
