import { Hinweis } from '../../components/Hinweis'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Artikelmaske — in Aufgabe 14 nur das Geruest (Ruling R1), damit der
 * Routenblock in App.tsx uebersetzt. Aufgabe 15 baut sie aus.
 *
 * Zum Client als Prop statt als Import siehe src/pages/Bestand.tsx.
 */
export function Artikel({ client }: { client: Kassenclient }) {
  // Absichtlich ungenutzt bis Aufgabe 15, siehe Kopfkommentar.
  void client

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Artikel</h2>

      <Hinweis titel="Die Artikelmaske ist noch nicht gebaut">
        <p>Hier werden bald Artikel angelegt, ihre Preise gepflegt und Kategorien zugeordnet.</p>
      </Hinweis>
    </div>
  )
}
