import type { Kassenclient } from '../lib/supabase'
import type { Database } from '../lib/database.types'
import { zuAppError } from '../lib/errors'
import type {
  GemerkteZuordnung,
  MerkAuftrag,
  ZuordnungenAntwort,
} from '../einkauf/kassenzettel/typen'

/**
 * Der Zugriff auf die gemerkten Zettelzuordnungen (Etappe 2, Kassenzettel
 * fotografieren). Die Tabelle selbst ist fuer die App unsichtbar; beide Wege
 * laufen ueber security-definer-Funktionen mit eigenem Guard. Der Client wird
 * uebergeben, nicht importiert (siehe src/data/artikel.ts).
 *
 * SK-Saetze kommen aus der Datenbank am Tresen verstaendlich und werden nie
 * uebersetzt, zuAppError reicht sie unveraendert durch.
 */

type ZuordnungenArgs = Database['public']['Functions']['kassenzettel_zuordnungen']['Args']
type SpeichernArgs =
  Database['public']['Functions']['kassenzettel_zuordnungen_speichern']['Args']

/** Mehr Texte als eine Rechnung Zeilen hat, schickt die Seite nie. */
const MAX_TEXTE = 200

interface ZuordnungZeileRoh {
  schluessel: string
  zetteltext: string
  artikel_id: string | null
  gebinde_groesse: number | null
  geaendert_am: string
  geaendert_von: string
}

interface ZuordnungenAntwortRoh {
  schluessel: (string | null)[]
  zuordnungen: ZuordnungZeileRoh[]
}

function zuZuordnung(zeile: ZuordnungZeileRoh): GemerkteZuordnung {
  return {
    schluessel: zeile.schluessel,
    zetteltext: zeile.zetteltext,
    artikelId: zeile.artikel_id,
    gebindeGroesse: zeile.gebinde_groesse,
    geaendertAm: zeile.geaendert_am,
    geaendertVon: zeile.geaendert_von,
  }
}

/**
 * Gemerkte Zuordnungen zu den Zetteltexten eines Lieferanten. `schluessel`
 * der Antwort steht an derselben Stelle wie der Text (null, wenn der Text
 * keinen Schluessel ergibt); `zuordnungen` ist leer statt null.
 */
export async function ladeZuordnungen(
  client: Kassenclient,
  lieferantId: string,
  texte: readonly string[],
): Promise<ZuordnungenAntwort> {
  const args = {
    p_lieferant_id: lieferantId,
    p_texte: texte.slice(0, MAX_TEXTE),
  } satisfies Record<keyof ZuordnungenArgs, unknown>

  const { data, error, status } = await client.rpc('kassenzettel_zuordnungen', args)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as ZuordnungenAntwortRoh
  return { schluessel: roh.schluessel, zuordnungen: roh.zuordnungen.map(zuZuordnung) }
}

/**
 * Merkt Zuordnungen und vergisst andere. Beide Schluessel jedes Eintrags
 * stehen IMMER da, auch als null: Der Vertrag der Funktion verlangt sie, ein
 * fehlender waere SK129-B.
 */
export async function merkeZuordnungen(
  client: Kassenclient,
  lieferantId: string,
  auftrag: MerkAuftrag,
): Promise<{ gemerkt: number; vergessen: number }> {
  const args = {
    p_lieferant_id: lieferantId,
    p_merken: auftrag.merken.map((e) => ({
      zetteltext: e.zetteltext,
      artikel_id: e.artikelId,
      gebinde_groesse: e.gebindeGroesse,
    })),
    p_vergessen: auftrag.vergessen,
  } satisfies Record<keyof SpeichernArgs, unknown>

  const { data, error, status } = await client.rpc('kassenzettel_zuordnungen_speichern', args)

  if (error !== null && error !== undefined) throw zuAppError(error, status)

  const roh = data as unknown as { gemerkt: number; vergessen: number }
  return { gemerkt: roh.gemerkt, vergessen: roh.vergessen }
}
