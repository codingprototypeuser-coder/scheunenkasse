/**
 * Edge Function `kassenzettel-lesen` (Spezifikation 3.41). Der Browser ruft
 * sie mit seinem Bearer-Token und den rohen JPEG-Bytes; sie liest den
 * Kassenzettel ueber die Messages-API und gibt `{ zettel }` oder
 * `{ fehler }` zurueck (Schnittstellenblatt Abschnitt 2).
 *
 * WO DER GUARD STEHT: Das Gateway prueft das JWT (supabase/config.toml,
 * verify_jwt = true). Rolle, Schalter, Tages- und Monatslimit prueft
 * public.kassenzettel_ki_beginnen, gerufen mit dem Token des Aufrufers.
 * Abgeschlossen wird mit dem Dienstschluessel ueber
 * public.kassenzettel_ki_abschliessen, das nur service_role ausfuehren darf.
 *
 * Diese Datei verdrahtet nur Deno.env, fetch und Supabase; die Logik steht
 * in behandlung.ts. Ausgaben: eine JSON-Zeile je Anfrage mit Codes und
 * Zahlen (behandlung.ts, LogEintrag), nie ein Wert aus der Umgebung.
 */

import { createClient } from '@supabase/supabase-js'
import { behandle } from './behandlung.ts'
import type { Ergebnis, LogEintrag, RpcAntwort } from './behandlung.ts'
import { apiSchluessel, dienstschluessel, oeffentlicherSchluessel, waehleModell } from './umgebung.ts'

/** Frist fuer den Modellaufruf, unter der Laufzeitgrenze der Funktion (150 s). */
const FRIST_MS = 50_000

const env = (name: string) => Deno.env.get(name)
const OHNE_SITZUNG = { auth: { persistSession: false, autoRefreshToken: false } } as const

/** console.warn, weil das Haus nur warn und error zulaesst (oxlint no-console); auch `ok` landet so im Log. */
function log(eintrag: LogEintrag): void {
  console.warn(JSON.stringify({ funktion: 'kassenzettel-lesen', ...eintrag }))
}

/** Ohne Supabase-Umgebung scheitert jeder Aufruf als `dienst`, ohne zu werfen. */
const OHNE_DIENST: RpcAntwort = { data: null, error: { code: 'umgebung' } }

Deno.serve((anfrage) => {
  const url = env('SUPABASE_URL')
  const oeffentlich = oeffentlicherSchluessel(env)
  const dienst = dienstschluessel(env)
  const { modell, verworfen } = waehleModell(env)

  return behandle(anfrage, {
    apiSchluessel: apiSchluessel(env),
    modell,
    modellVerworfen: verworfen,
    beginnen: async (authorization) => {
      if (url === undefined || oeffentlich === null) return OHNE_DIENST
      const db = createClient(url, oeffentlich, { ...OHNE_SITZUNG, global: { headers: { Authorization: authorization } } })
      const { data, error } = await db.rpc('kassenzettel_ki_beginnen')
      return { data, error: error === null ? null : { code: error.code } }
    },
    abschliessen: async (id, m, eingabe, ausgabe, ergebnis: Ergebnis) => {
      if (url === undefined || dienst === null) return OHNE_DIENST
      const db = createClient(url, dienst, OHNE_SITZUNG)
      const { data, error } = await db.rpc('kassenzettel_ki_abschliessen', {
        p_id: id,
        p_modell: m,
        p_eingabe_tokens: eingabe,
        p_ausgabe_tokens: ausgabe,
        p_ergebnis: ergebnis,
      })
      return { data, error: error === null ? null : { code: error.code } }
    },
    fetch: (eingabe, init) => fetch(eingabe, init),
    frist: () => AbortSignal.timeout(FRIST_MS),
    log,
  })
})
