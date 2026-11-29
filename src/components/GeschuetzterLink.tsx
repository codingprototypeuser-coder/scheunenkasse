import { useContext } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { GeschuetzterWegKontext } from './geschuetzterWegKontext'

/**
 * Ein Link in der Seite, der eine Navigationssperre achtet (Spezifikation
 * 3.29): Haelt die Seite etwas fest, fragt die Shell zurueck wie an jedem
 * Menuepunkt („Seite verlassen?“). Ohne Shell ein gewoehnlicher Link
 * (geschuetzterWegKontext.ts).
 *
 * `className` ist Pflicht: Der Waechter links:sichtbar sieht nur `<Link>`,
 * nicht diese Huelle, und ein Link ohne Klasse saehe aus wie Text (3.27).
 */
export function GeschuetzterLink({
  zu,
  className,
  children,
}: {
  zu: string
  className: string
  children: ReactNode
}) {
  const weg = useContext(GeschuetzterWegKontext)
  return (
    <Link
      to={zu}
      className={className}
      onClick={(ereignis) => {
        weg?.(ereignis, zu)
      }}
    >
      {children}
    </Link>
  )
}
