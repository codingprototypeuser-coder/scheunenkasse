import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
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
 * Die Zeitgrenze kommt von aussen, damit der Aufrufer sie kennt und der Test
 * sie klein machen kann.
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

/**
 * Aus dem Schema ABGELEITET, nicht abgeschrieben. Bis Etappe 3 stand hier eine
 * Aufzaehlung von Hand mit dem Hinweis, sie muesse zum Enum public.rolle
 * passen — ein Hinweis ist keine Zusicherung. Jetzt zieht `npm run types` sie
 * nach, und ein vierter Rollenwert in der Datenbank faellt beim Uebersetzen
 * auf statt beim ersten Nutzer, der ihn traegt.
 */
export type Rolle = Database['public']['Enums']['rolle']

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
/**
 * Der Parametertyp ist der echte Client und bewusst KEINE selbst geschriebene
 * Minimalschnittstelle: Ein strukturell passender eigener Typ zwingt
 * TypeScript, PostgrestFilterBuilder gegen ihn abzugleichen, und das endet bei
 * TS2589 ("Type instantiation is excessively deep"). Der Test setzt seinen
 * Ersatz stattdessen einmal per Zusicherung ein — dort ist eine Zusicherung
 * ehrlich, im Anwendungscode waere sie es nicht.
 *
 * Kassenclient statt SupabaseClient: derselbe Typ, aber mit dem Schema
 * parametrisiert, sodass Tabellen- und Spaltennamen hier ueberprueft sind.
 *
 * Dass er aus ../lib/supabase kommt, widerspricht dem Absatz oben NICHT — es
 * ist ein `import type`. TypeScript entfernt ihn beim Uebersetzen restlos, das
 * Modul wird also nie ausgewertet und sein Wurf bei fehlender Umgebung bleibt
 * aus. Ein gewoehnliches `import` derselben Datei waere genau der Fehler, den
 * der Absatz oben beschreibt; die 166 Vitest-Tests laufen ohne VITE_-Variablen
 * und sind der Nachweis, dass es beim `import type` bleibt.
 */
export async function ladeNutzerProfil(
  client: Kassenclient,
  authUserId: string,
  signal: AbortSignal,
): Promise<NutzerProfil | null> {
  const { data, error, status } = await client
    .from('nutzer_profil')
    .select('id, anzeigename, rolle, aktiv')
    .eq('auth_user_id', authUserId)
    // Das Signal ist PFLICHT und kein Zusatz: Ein Browser bricht einen
    // haengenden fetch nicht von selbst ab. Ohne Zeitgrenze bliebe die
    // Anwendung bei einem Uplink, der Pakete verschluckt, dauerhaft in der
    // Phase 'profil_laedt' stehen — und dort gibt es weder Abmelden noch
    // einen zweiten Anlauf. Mit Abbruch wird daraus ein 'profil_fehler', der
    // beides anbietet.
    .abortSignal(signal)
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
