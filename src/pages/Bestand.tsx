import { Hinweis } from '../components/Hinweis'
import type { Kassenclient } from '../lib/supabase'

/**
 * Bestandsansicht — in Aufgabe 14 nur das Geruest.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17):
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * `import { supabase }` hier zoege diesen Wurf in jeden Test, der die Seite
 * rendert. App.tsx traegt den einen statischen Import und reicht ihn weiter.
 * Das Prop steht schon jetzt, obwohl noch nichts geladen wird — sonst muesste
 * Aufgabe 16 den Routenblock ein zweites Mal anfassen.
 */
export function Bestand({ client }: { client: Kassenclient }) {
  // Absichtlich ungenutzt bis Aufgabe 16, siehe Kopfkommentar.
  void client

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Bestand</h2>

      <Hinweis titel="Die Bestandsansicht ist noch nicht gebaut">
        <p>
          Hier stehen bald alle Artikel mit ihrem aktuellen Bestand und einer Markierung, sobald
          etwas zur Neige geht.
        </p>
      </Hinweis>
    </div>
  )
}
