import { createContext } from 'react'
import type { MouseEvent } from 'react'

/**
 * Die Pruefung, die die Shell an ihren Navigationspunkten macht, fuer Links
 * IN der Seite (Spezifikation 3.29): Steht ein Sperrsatz und fuehrt das Ziel
 * woanders hin, haelt sie den Klick an und oeffnet die Rueckfrage der Shell,
 * sonst laesst sie ihn durch.
 *
 * Die Shell stellt sie um ihr <Outlet /> bereit. Es gibt damit weiter genau
 * EINEN Rueckfrage-Dialog, mit demselben Satz, Rahmen und Ruling R152 wie an
 * den Menuepunkten, und keinen zweiten in der Seite.
 *
 * null ohne Shell: Tests, die eine Seite ohne Shell rendern, bekommen einen
 * gewoehnlichen Link (GeschuetzterLink). Ohne Shell gibt es auch keinen
 * Sperrsatz, den jemand lesen koennte.
 *
 * Eigene Datei aus demselben Grund wie navigationssperreKontext.ts: oxlint
 * react/only-export-components.
 */
export type GeschuetzterWeg = (ereignis: MouseEvent<HTMLAnchorElement>, zu: string) => void

export const GeschuetzterWegKontext = createContext<GeschuetzterWeg | null>(null)
