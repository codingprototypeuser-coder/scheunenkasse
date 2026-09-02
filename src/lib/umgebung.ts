/**
 * Die beiden Umgebungswerte pruefen, bevor irgendetwas sie benutzt.
 *
 * Warum das ein EIGENES Modul ist und nicht in supabase.ts steht: supabase.ts
 * legt beim Auswerten des Moduls den Client an und wirft dabei, wenn die Werte
 * fehlen (Fail-fast). Ein Test, der diese Pruefung anfassen will, wuerde durch
 * den blossen Import also die Wirkung ausloesen, die er pruefen soll.
 *
 * Schlimmer: Vitest laedt lokal ueber Vite die Datei .env.local, im CI gibt es
 * sie nicht. Ein Test mit supabase.ts im Importgraph waere hier gruen und in
 * .github/workflows/ci.yml rot — nachgesehen am 02.09.2026, der Workflow setzt
 * keine VITE_-Variablen. Dieses Modul hat keine Nebenwirkung und laesst sich
 * deshalb ueberall pruefen.
 */

/** Genau die Form, die Vite unter import.meta.env liefert. */
export type Umgebung = Record<string, unknown>

export interface Zugangsdaten {
  url: string
  publishableKey: string
}

const URL_NAME = 'VITE_SUPABASE_URL'
const KEY_NAME = 'VITE_SUPABASE_PUBLISHABLE_KEY'

/**
 * Ein leerer Wert zaehlt wie ein fehlender. Eine in Netlify angelegte, aber
 * leer gelassene Variable ist der haeufigste Fall — vorhanden und trotzdem
 * unbrauchbar.
 */
function gefuellt(wert: unknown): string {
  return typeof wert === 'string' ? wert.trim() : ''
}

export function leseUmgebung(umgebung: Umgebung): Zugangsdaten {
  const url = gefuellt(umgebung[URL_NAME])
  const publishableKey = gefuellt(umgebung[KEY_NAME])

  // Beide Namen in EINER Meldung. Wuerde die Funktion beim ersten fehlenden
  // Wert abbrechen, behebt man eine Variable, deployt neu und steht vor
  // derselben weissen Seite — ein Deployzyklus je Variable.
  const fehlend = [url === '' ? URL_NAME : null, publishableKey === '' ? KEY_NAME : null].filter(
    (name) => name !== null,
  )

  if (fehlend.length > 0) {
    throw new Error(
      `${fehlend.join(' und ')} ist nicht gesetzt. Ohne diese Angaben kann die ` +
        'Kasse keine Verbindung zur Datenbank aufbauen. Lokal in .env.local ' +
        'eintragen (Vorlage: .env.example), im Betrieb als Umgebungsvariable ' +
        'in Netlify — dort je Kontext, damit Vorschauen nicht gegen die ' +
        'Produktivdatenbank laufen.',
    )
  }

  // Aus dem Dashboard kopiert man leicht den blossen Host statt der API-URL.
  // Ohne Schema scheitert sonst erst der erste fetch, und dessen Meldung deutet
  // auf nichts.
  if (!url.startsWith('https://')) {
    throw new Error(
      `${URL_NAME} muss mit https:// beginnen, steht aber auf "${url}". ` +
        'Im Supabase-Dashboard unter Project Settings > API die Project URL ' +
        'vollstaendig kopieren.',
    )
  }

  return { url, publishableKey }
}
