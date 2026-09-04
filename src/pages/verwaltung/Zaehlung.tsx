import { Hinweis } from '../../components/Hinweis'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Zaehlmaske — in Aufgabe 14 nur das Geruest (Ruling R1), damit der
 * Routenblock in App.tsx uebersetzt. Aufgabe 17 baut sie aus.
 *
 * Zum Client als Prop statt als Import siehe src/pages/Bestand.tsx.
 */
export function Zaehlung({ client }: { client: Kassenclient }) {
  // Absichtlich ungenutzt bis Aufgabe 17, siehe Kopfkommentar.
  void client

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Zählung</h2>

      <Hinweis titel="Die Zählmaske ist noch nicht gebaut">
        <p>
          Hier wird bald der gezählte Bestand erfasst und gegen den gebuchten Bestand
          gegengerechnet.
        </p>
      </Hinweis>
    </div>
  )
}
