import type { ReactElement } from 'react'

import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Bonliste mit Storno (Etappe 6, F-14). Geruest aus Aufgabe 4 des
 * Umsetzungsplans; Aufgabe 7 fuellt es. Der Client kommt als Prop —
 * Komponenten kennen die Datenbank nicht (CLAUDE.md, Schichtung).
 */
export function Bons({ client }: { client: Kassenclient }): ReactElement {
  void client
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Bons</h2>
    </div>
  )
}
