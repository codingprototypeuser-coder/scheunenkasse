import { zuAppError } from '../lib/errors'

/**
 * Der Zugriff auf public.nutzer_profil — die einzige Stelle der Anwendung, die
 * diese Tabelle kennt.
 *
 * Zwei Aufgaben, wie fuer jedes Modul in src/data:
 * 1. DB-Form in Domaenenform uebersetzen. Die Oberflaeche soll nie
 *    `auth_user_id` sehen; sie geht sie nichts an.
 * 2. PostgREST-Fehler in einen AppError mit deutschem Satz uebersetzen.
 *
 * Der Client wird UEBERGEBEN und nicht importiert. Grund: src/lib/supabase.ts
 * wirft beim Auswerten des Moduls, wenn VITE_SUPABASE_URL oder
 * VITE_SUPABASE_PUBLISHABLE_KEY fehlen. Ein Import hier zoege diesen Wurf in
 * jeden Test dieser Datei — lokal unbemerkt, weil Vitest ueber Vite die
 * .env.local laedt, aber rot in .github/workflows/ci.yml, das keine
 * VITE_-Variablen setzt. Uebergeben statt importieren macht die Schicht
 * pruefbar, ohne die Schichtung zu verletzen: Der Aufruf `client.from(...)`
 * steht weiterhin ausschliesslich hier.
 */

/** Muss zum Enum public.rolle in der Datenbank passen (aufsteigend nach Befugnis). */
export type Rolle = 'benutzer' | 'verwalter' | 'admin'

/** Das Profil, wie die Anwendung es sieht. */
export interface NutzerProfil {
  id: string
  anzeigename: string
  rolle: Rolle
  aktiv: boolean
}

/** Die Zeile, wie die Datenbank sie liefert. */
interface NutzerProfilZeile {
  id: string
  anzeigename: string
  rolle: Rolle
  aktiv: boolean
}

/**
 * Nur die Methoden, die dieses Modul tatsaechlich benutzt. Ein vollstaendiger
 * SupabaseClient als Parametertyp wuerde jeden Test zwingen, einen
 * vollstaendigen Client nachzubauen — der echte Client erfuellt diese Form.
 */
export interface ProfilLeser {
  from(tabelle: string): {
    select(spalten: string): {
      eq(
        spalte: string,
        wert: string,
      ): {
        maybeSingle(): PromiseLike<{ data: unknown; error: unknown; status: number }>
      }
    }
  }
}

/**
 * Das Profil zu einem Anmeldekonto lesen.
 *
 * Drei Ausgaenge, und die Unterscheidung ist der ganze Zweck:
 * - Profil      → die Anwendung kennt Rolle und Anzeigename
 * - null        → angemeldet, aber ohne Profil (F-02: Trigger lief nicht, oder
 *                 die Lesepolicy laesst nichts durch). KEIN Fehler.
 * - AppError    → die Abfrage selbst ist gescheitert.
 *
 * `maybeSingle` statt `single`: `single` meldet die leere Menge als Fehler
 * PGRST116, und dann muesste der Aufrufer den fachlichen Fall "kein Profil"
 * an einem Fehlercode erkennen. Das ist genau die Verzweigung ueber
 * Fremdcodes, die spaeter still bricht.
 *
 * `auth_user_id` steht nicht in der Auswahl: Der Aufrufer kennt sie bereits,
 * er hat sie uebergeben.
 */
export async function ladeNutzerProfil(
  client: ProfilLeser,
  authUserId: string,
): Promise<NutzerProfil | null> {
  const { data, error, status } = await client
    .from('nutzer_profil')
    .select('id, anzeigename, rolle, aktiv')
    .eq('auth_user_id', authUserId)
    .maybeSingle()

  if (error !== null && error !== undefined) throw zuAppError(error, status)
  if (data === null || data === undefined) return null

  // Die Rolle wird nicht nachgeprueft: Sie ist in der Datenbank ein Enum, ein
  // anderer Wert kann gar nicht entstehen. Kaeme spaeter ein vierter Wert
  // hinzu, waere die Ergaenzung dieses Typs Teil derselben Migration.
  const zeile = data as NutzerProfilZeile

  return {
    id: zeile.id,
    anzeigename: zeile.anzeigename,
    rolle: zeile.rolle,
    aktiv: zeile.aktiv,
  }
}
