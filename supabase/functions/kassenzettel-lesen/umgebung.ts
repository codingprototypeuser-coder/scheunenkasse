/**
 * Was die Funktion aus ihrer Umgebung liest: den Schluessel fuer die
 * Messages-API, das Modell und die beiden Supabase-Schluessel. Rein; die
 * Umgebung kommt als Getter herein, damit die Tests keine Rechte auf
 * Deno.env brauchen (Muster mail-versand/anfrage.ts).
 *
 * KEINE AUSGABE HIER. Was verworfen wird, meldet der Aufrufer als Code,
 * nie mit dem Wert.
 */

import { KI_MODELLE, KI_MODELL_VORGABE } from '../../../src/lib/kassenzettelki.ts'

export type Env = (name: string) => string | undefined

/** Ein leerer oder nur aus Leerraum bestehender Wert gilt als nicht gesetzt. */
function gesetzt(env: Env, name: string): string | null {
  const wert = env(name)?.trim()
  return wert === undefined || wert === '' ? null : wert
}

/**
 * ANTHROPIC_API_KEY, getrimmt. Ein Zeilenumbruch am Ende (Datei per
 * `pbpaste >` angelegt) machte den Kopf `x-api-key` ungueltig, und fetch
 * wuerfe mit dem Wert in der Meldung. Leerraum MITTEN im Wert ist kein
 * Schluessel: dann wie nicht eingerichtet.
 */
export function apiSchluessel(env: Env): string | null {
  const wert = gesetzt(env, 'ANTHROPIC_API_KEY')
  return wert === null || /\s/.test(wert) ? null : wert
}

/**
 * KI_MODELL oder die Vorgabe. Ein Wert ausserhalb von KI_MODELLE
 * (Tippfehler, ein aelteres Modell ohne `effort`, ein Schluessel im falschen
 * Feld) wird verworfen; `verworfen` sagt es dem Log, ohne den Wert.
 */
export function waehleModell(env: Env): { modell: string; verworfen: boolean } {
  const wert = gesetzt(env, 'KI_MODELL')
  if (wert === null) return { modell: KI_MODELL_VORGABE, verworfen: false }
  if (!KI_MODELLE.includes(wert)) return { modell: KI_MODELL_VORGABE, verworfen: true }
  return { modell: wert, verworfen: false }
}

/** Der Wert `default` eines JSON-Objekts wie SUPABASE_SECRET_KEYS, sonst null. */
function standardAusJson(env: Env, name: string): string | null {
  const text = env(name)
  if (text === undefined || text.trim() === '') return null
  try {
    const roh: unknown = JSON.parse(text)
    if (typeof roh === 'object' && roh !== null && 'default' in roh && typeof roh.default === 'string' && roh.default !== '') {
      return roh.default
    }
    return null
  } catch {
    // Ohne den Grund: Die Meldung von JSON.parse zitiert die Eingabe, und
    // die ist ein Schluessel. null laesst den alten Schluessel greifen.
    return null
  }
}

/**
 * Der Dienstschluessel fuer kassenzettel_ki_abschliessen. Wie in
 * mail-versand/index.ts (dort gemessen am 28.11.2026): zuerst
 * SUPABASE_SECRET_KEYS.default, sonst SUPABASE_SERVICE_ROLE_KEY.
 */
export function dienstschluessel(env: Env): string | null {
  return standardAusJson(env, 'SUPABASE_SECRET_KEYS') ?? gesetzt(env, 'SUPABASE_SERVICE_ROLE_KEY')
}

/**
 * Der oeffentliche Schluessel fuer den Client des Aufrufers. NICHT GEMESSEN:
 * Dass die Edge-Runtime SUPABASE_PUBLISHABLE_KEYS in derselben Form wie
 * SUPABASE_SECRET_KEYS liefert, ist aus der Analogie geschlossen; der alte
 * SUPABASE_ANON_KEY ist der Rueckfall. Die Rechte traegt ohnehin das JWT des
 * Aufrufers im Kopf Authorization, nicht dieser Schluessel.
 */
export function oeffentlicherSchluessel(env: Env): string | null {
  return standardAusJson(env, 'SUPABASE_PUBLISHABLE_KEYS') ?? gesetzt(env, 'SUPABASE_ANON_KEY')
}
