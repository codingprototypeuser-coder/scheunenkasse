import { useContext } from 'react'
import { SitzungKontext } from './sitzungKontext'
import type { Sitzung } from './sitzungKontext'

/**
 * Zugriff auf den Sitzungszustand.
 *
 * Der Wurf bei fehlendem Provider ist kein Zierrat: Ohne ihn liefert der
 * Kontext null, und der Folgefehler ist ein "cannot read property of null"
 * irgendwo tief in einer Komponente — weit weg von der Ursache, die im Router
 * liegt.
 */
export function useSession(): Sitzung {
  const sitzung = useContext(SitzungKontext)

  if (sitzung === null) {
    throw new Error(
      'useSession wurde ausserhalb von SessionProvider aufgerufen. Die ' +
        'Komponente muss unterhalb des SessionProvider im Baum haengen.',
    )
  }

  return sitzung
}
