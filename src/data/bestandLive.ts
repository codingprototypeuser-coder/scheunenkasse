import type { Kassenclient } from '../lib/supabase'
import type { Bestandsmengen, LiveBestandHandler } from '../lib/useLiveBestand'
import { zuAppError } from '../lib/errors'

/**
 * Der Live-Bestand (N-03): das Abo auf public.artikel_bestand, das Nachladen
 * beim (Wieder-)Verbinden und das Einrechnen in die Zeilen der Seiten.
 *
 * WAS DIE DATENBANK DAFUER BEREITHAELT, nachgesehen am 25.11.2026 in dev und
 * in 20260903070000_bestand.sql: die Tabelle steht in der Publication
 * supabase_realtime (:319), traegt replica identity full (:314), authenticated
 * hat spaltenweise select (artikel_id, menge, geaendert_am, :268), und die
 * Policy artikel_bestand_lesen laesst jede Rolle mit Profil durch (:287). Ohne
 * diese Policy verwirft Realtime jedes Ereignis still. supabase/tests/
 * 070_bestand.sql sichert alle vier zu.
 *
 * UEBERTRAGEN WIRD DER ABSOLUTWERT. Das Ereignis traegt die neue Zeile, und
 * `menge` darin ist der ganze Bestand, keine Differenz. Wer ein Ereignis
 * verpasst, wird vom naechsten von selbst wieder richtig.
 *
 * Der Client wird UEBERGEBEN, nicht importiert (siehe src/data/bestand.ts).
 */

/**
 * Die Marken einer Bestandszahl: F-32 (unter Mindestbestand, `<` und nicht
 * `<=`) und F-35 (unter null). EINE Stelle fuer die Regel — ladeBestand,
 * ladeKassenartikel und mitLiveBestand rechnen alle hiermit.
 */
export function bestandsmarken(
  menge: number,
  mindestbestand: number,
): { unterMindestbestand: boolean; negativ: boolean } {
  return { unterMindestbestand: menge < mindestbestand, negativ: menge < 0 }
}

/** Was eine Zeile tragen muss, damit der Live-Bestand sie nachfuehren kann. */
export interface MitBestand {
  menge: number
  mindestbestand: number
  unterMindestbestand: boolean
  negativ: boolean
}

/**
 * Legt die Live-Mengen ueber die geladenen Zeilen: Menge ersetzen (nie
 * aufaddieren), beide Marken neu rechnen. Ohne Aenderung kommt DIESELBE Liste
 * zurueck, damit nichts neu rendert, was sich nicht geaendert hat. Mengen zu
 * Getraenken, die die Liste nicht kennt, bleiben unbeachtet.
 */
export function mitLiveBestand<T extends MitBestand>(
  zeilen: T[],
  idVon: (zeile: T) => string,
  mengen: Bestandsmengen,
): T[] {
  if (mengen.size === 0) return zeilen
  let geaendert = false
  const neu = zeilen.map((zeile) => {
    const menge = mengen.get(idVon(zeile))
    if (menge === undefined || menge === zeile.menge) return zeile
    geaendert = true
    return { ...zeile, menge, ...bestandsmarken(menge, zeile.mindestbestand) }
  })
  return geaendert ? neu : zeilen
}

/** Der ganze Bestand als Zuordnung Getraenk -> Menge, fuer das Nachladen. */
export async function ladeBestandsmengen(client: Kassenclient): Promise<Map<string, number>> {
  const { data, error, status } = await client.from('artikel_bestand').select('artikel_id,menge')
  if (error !== null && error !== undefined) throw zuAppError(error, status)
  return new Map((data ?? []).map((zeile) => [zeile.artikel_id, zeile.menge]))
}

/**
 * Jedes Abo bekommt ein EIGENES Thema. realtime-js gibt fuer ein schon
 * bekanntes Thema den vorhandenen Kanal zurueck (RealtimeClient.channel), und
 * ein `.on(...)` an einem schon beigetretenen Kanal wirft. Unter StrictMode
 * und beim Wechsel Kasse -> Bestand liefe man sonst in einen Kanal, der gerade
 * noch abgemeldet wird.
 */
let laufendeNummer = 0

/** Die Zeile, wie sie im Ereignis ankommt; geprueft, nicht angenommen. */
function alsMenge(zeile: unknown): { artikelId: string; menge: number } | null {
  if (typeof zeile !== 'object' || zeile === null) return null
  const { artikel_id: artikelId, menge } = zeile as { artikel_id?: unknown; menge?: unknown }
  if (typeof artikelId !== 'string' || typeof menge !== 'number' || !Number.isInteger(menge)) {
    return null
  }
  return { artikelId, menge }
}

/**
 * Abonniert UPDATE und INSERT auf public.artikel_bestand. INSERT, weil ein
 * neu angelegtes Getraenk seine Bestandszeile per Trigger bekommt; DELETE
 * nicht, weil ein geloeschtes Getraenk mit der naechsten Ladung der Seite
 * ohnehin verschwindet.
 *
 * Gibt die Abmeldung zurueck. Der Status SUBSCRIBED kommt auch nach jedem
 * Wiederbeitritt erneut (realtime-js fuehrt den Rueckruf am Beitritt), jeder
 * andere Status (CHANNEL_ERROR, TIMED_OUT, CLOSED) ist ein Ausfall.
 */
export function abonniereBestand(client: Kassenclient, handler: LiveBestandHandler): () => void {
  laufendeNummer += 1
  const kanal = client.channel(`bestand-live-${laufendeNummer}`)

  const beiEreignis = (payload: { new: unknown }) => {
    const wert = alsMenge(payload.new)
    if (wert === null) {
      // Kann nur ein geaenderter Tabellenaufbau sein; die Seite bleibt beim
      // geladenen Stand, das naechste Nachladen holt den richtigen.
      console.warn('Live-Bestand: Ereignis ohne brauchbare Zeile verworfen.', payload.new)
      return
    }
    handler.beiMenge(wert.artikelId, wert.menge)
  }

  kanal
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'artikel_bestand' }, beiEreignis)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'artikel_bestand' }, beiEreignis)
    .subscribe((status, fehler) => {
      if (status === 'SUBSCRIBED') {
        handler.beiVerbunden()
        return
      }
      handler.beiAusfall(fehler === undefined ? status : `${status}: ${fehler.message}`)
    })

  return () => {
    client.removeChannel(kanal).catch((fehler: unknown) => {
      // Folgenlos: Der Kanal ist von unserer Seite schon vergessen; scheitert
      // nur das Abmelden am Server, raeumt der Server ihn beim Trennen ab.
      console.warn('Live-Bestand: Abmelden vom Kanal gescheitert.', fehler)
    })
  }
}
