/**
 * Der Aufruf der Messages-API: Rumpf bauen, Antwort deuten. Rein bis auf
 * node:buffer; das Netz macht behandlung.ts mit dem eingespeisten fetch.
 *
 * GELESEN IM SKILL claude-api (30.11.2026), abweichend von der Uebergabe 4.3:
 *   - Claude Sonnet 5.5 lehnt `tool_choice` {type: 'tool'} mit 400 ab. Das
 *     Format kommt deshalb ueber structured outputs (`output_config.format`,
 *     json_schema); das JSON steht dann in einem `text`-Block.
 *   - `temperature` ist auf Sonnet 5.5 und Haiku 5.5 nur in der Vorgabe
 *     erlaubt, auf API-Version 2026-10-21 gar nicht: Es fehlt im Rumpf.
 *   - Thinking ist auf beiden Modellen von selbst an (adaptiv) und zaehlt
 *     zu max_tokens; `output_config.effort` steht deshalb ausdruecklich auf
 *     `low` (Empfehlung fuer Extraktion), max_tokens auf 16000.
 *   - Eine Antwort kann mit einem `thinking`-Block beginnen: Gelesen wird
 *     nach `type`, nie `content[0]`.
 * Rohes fetch statt SDK, wie die Uebergabe es vorgibt: kein weiteres Paket in
 * der Funktion, und die Tests ersetzen fetch.
 *
 * KEIN MODELLTEXT VERLAESST DIESE DATEI ausser als geprueftes KiZettel.
 */

import { Buffer } from 'node:buffer'
import { KI_AUFGABE, KI_SCHEMA, KI_SYSTEM, pruefeKiAntwort } from '../../../src/lib/kassenzettelki.ts'
import type { KiFehler, KiZettel } from '../../../src/lib/kassenzettelki.ts'

export const MESSAGES_URL = 'https://api.anthropic.com/v1/messages'
export const API_VERSION = '2026-10-21'
export const MAX_TOKENS = 16_000
export const AUFWAND = 'low'

/** Der Rumpf von POST /v1/messages. */
export function baueAnfrage(bild: Uint8Array, modell: string): Record<string, unknown> {
  return {
    model: modell,
    max_tokens: MAX_TOKENS,
    system: KI_SYSTEM,
    output_config: {
      effort: AUFWAND,
      format: { type: 'json_schema', schema: KI_SCHEMA },
    },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(bild).toString('base64') } },
          { type: 'text', text: KI_AUFGABE },
        ],
      },
    ],
  }
}

/** Die Kopfzeilen; der Schluessel steht nur hier und nur im Kopf. */
export function kopfzeilen(schluessel: string): Record<string, string> {
  return {
    'content-type': 'application/json',
    'x-api-key': schluessel,
    'anthropic-version': API_VERSION,
  }
}

export interface Tokens {
  eingabe: number | null
  ausgabe: number | null
}

export type Deutung =
  | { zettel: KiZettel; tokens: Tokens }
  | { fehler: KiFehler; tokens: Tokens; grund: string }

/** Ganze Zahl >= 0 und hoechstens Integer-Bereich von Postgres, sonst null. */
function tokenzahl(w: unknown): number | null {
  return typeof w === 'number' && Number.isInteger(w) && w >= 0 && w <= 2_147_483_647 ? w : null
}

function istObjekt(w: unknown): w is Record<string, unknown> {
  return typeof w === 'object' && w !== null && !Array.isArray(w)
}

/**
 * Deutet die Antwort der Messages-API. `grund` ist ein fester Code fuer das
 * Log, nie ein Teil der Antwort.
 *
 *   Status nicht 2xx (400, 401, 429, 500, 529 ...)  dienst
 *   Rumpf kein JSON, kein Objekt                     dienst
 *   stop_reason refusal                              dienst (abgelehnt)
 *   stop_reason max_tokens oder anderes              antwort
 *   nicht genau ein text-Block, kein JSON darin      antwort
 *   pruefeKiAntwort lehnt ab                         antwort
 */
export function deuteAntwort(status: number, text: string): Deutung {
  const ohne: Tokens = { eingabe: null, ausgabe: null }
  if (status < 200 || status > 299) return { fehler: 'dienst', tokens: ohne, grund: 'status' }

  let roh: unknown
  try {
    roh = JSON.parse(text)
  } catch {
    // Ohne den Grund: Die Meldung von JSON.parse zitiert die Eingabe.
    return { fehler: 'dienst', tokens: ohne, grund: 'kein_json' }
  }
  if (!istObjekt(roh)) return { fehler: 'dienst', tokens: ohne, grund: 'kein_objekt' }

  const usage = istObjekt(roh.usage) ? roh.usage : {}
  const tokens: Tokens = { eingabe: tokenzahl(usage.input_tokens), ausgabe: tokenzahl(usage.output_tokens) }

  if (roh.stop_reason === 'refusal') return { fehler: 'dienst', tokens, grund: 'refusal' }
  if (roh.stop_reason !== 'end_turn') {
    return { fehler: 'antwort', tokens, grund: roh.stop_reason === 'max_tokens' ? 'max_tokens' : 'stop_reason' }
  }

  const bloecke = Array.isArray(roh.content) ? roh.content : []
  const texte = bloecke.filter((b): b is { type: 'text'; text: string } => istObjekt(b) && b.type === 'text' && typeof b.text === 'string')
  if (texte.length !== 1) return { fehler: 'antwort', tokens, grund: 'text_bloecke' }

  let inhalt: unknown
  try {
    inhalt = JSON.parse(texte[0]!.text)
  } catch {
    // Ohne den Grund: siehe oben; hier waere es Modelltext.
    return { fehler: 'antwort', tokens, grund: 'text_kein_json' }
  }
  const zettel = pruefeKiAntwort(inhalt)
  if (zettel === null) return { fehler: 'antwort', tokens, grund: 'format' }
  return { zettel, tokens }
}
