import { useState } from 'react'
import { useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Geldfeld } from '../../components/Geldfeld'
import { leseGeldfeld } from '../../components/geldwert'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeArtikel } from '../../data/artikel'
import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Sonderpreise EINER Sonderliste (Etappe 10, F-40 bis F-45, Task 7): der
 * aktuelle Preisstand je Artikel und ein Formular, um eine Position
 * anzuhaengen. Route /verwaltung/preislisten/:id (Task 8).
 *
 * DIESE SEITE IST KEINE SICHERHEITSGRENZE, wie Preislisten.tsx: Ob
 * Sonderpreise angehaengt werden duerfen, entscheidet die Policy auf
 * public.preisliste_position (Task 2); RequireRolle (Task 8) blendet die
 * Route nur aus.
 *
 * Der Client kommt als Prop und nicht als Import, aus demselben Grund wie in
 * jeder anderen Seite (Ruling R17, siehe Preislisten.tsx).
 */

/** „Pils 0,5 l" — dieselbe Form wie in EinkaufNeu.tsx, Artikel.tsx, Bestand.tsx. */
function artikelName(eintrag: { bezeichnung: string; groesse: string | null }): string {
  return eintrag.groesse === null ? eintrag.bezeichnung : `${eintrag.bezeichnung} ${eintrag.groesse}`
}

export function PreislisteDetail({ client }: { client: Kassenclient }) {
  const { id } = useParams<{ id: string }>()
  const preislisteId = id ?? ''

  // Woher der Name in der Ueberschrift kommt, UND der Wegweiser fuer den
  // Fall einer haendisch eingetippten Adresse: die Route ist laut Entwurf
  // "nur fuer Sonderlisten erreichbar" (Preislisten.tsx verlinkt sie nur fuer
  // Sonderlisten), aber niemand hindert jemanden daran, die id der
  // Standardliste oder eine geloeschte Sonderliste einzutippen.
  // ladeSonderlisten() liefert nie die Standardliste (siehe deren
  // Kommentar in src/data/preisliste.ts), also faellt beides gleich auf
  // denselben "nicht gefunden"-Zweig unten.
  const sonderlisten = useAsync(() => ladeSonderlisten(client), [client])
  const positionen = useAsync(() => ladePreislistePositionen(client, preislisteId), [client, preislisteId])
  const artikel = useAsync(() => ladeArtikel(client), [client])

  const [artikelId, setArtikelId] = useState('')
  const [preisText, setPreisText] = useState('')
  const [preisFehler, setPreisFehler] = useState<string | null>(null)
  const [absendeFehler, setAbsendeFehler] = useState<string | null>(null)
  const [sendet, setSendet] = useState(false)

  // EIN EINZIGER AUFRUF VON leseGeldfeld, IN EINER LOKALEN KONSTANTEN: Zwei
  // getrennte Aufrufe liessen sich fuer TypeScript nicht gegenseitig narrowen
  // (Geldwert ist ein Union-Typ ohne gemeinsame `cent`-Eigenschaft). Gemessen:
  // `leseGeldfeld(preisText).ok ? leseGeldfeld(preisText).cent : null`
  // scheitert mit TS2339, "Property 'cent' does not exist on type
  // 'Geldwert'. Property 'cent' does not exist on type '{ ok: false; }'."
  // Mit dem Ergebnis in einer Variablen narrowt derselbe Ausdruck sich selbst.
  const geldwert = leseGeldfeld(preisText)
  const preisCent = geldwert.ok ? geldwert.cent : null
  const gesperrt = artikelId === '' || preisCent === null

  async function hinzufuegen() {
    if (gesperrt || preisCent === null) return
    setAbsendeFehler(null)
    setSendet(true)
    try {
      await fuegePreislistePositionHinzu(client, { preislisteId, artikelId, preisCent })
      setArtikelId('')
      setPreisText('')
      positionen.neuLaden()
    } catch (fehler) {
      setAbsendeFehler(zuAppError(fehler).message)
    } finally {
      setSendet(false)
    }
  }

  const aktiveArtikel = artikel.phase === 'bereit' ? artikel.daten.filter((a) => a.aktiv) : []
  const artikelNameFuer = (aid: string) => artikel.phase === 'bereit'
    ? artikel.daten.find((a) => a.id === aid)
    : undefined

  const sonderliste = sonderlisten.phase === 'bereit'
    ? sonderlisten.daten.find((s) => s.id === preislisteId)
    : undefined
  const nichtGefunden = sonderlisten.phase === 'bereit' && sonderliste === undefined

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">
        {sonderliste === undefined ? 'Sonderpreise' : `Sonderpreise: ${sonderliste.bezeichnung}`}
      </h2>

      {sonderlisten.phase === 'laedt' && <Warten text="Die Liste wird geladen …" />}
      {sonderlisten.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Sonderliste konnte nicht geladen werden"
          aktionen={<Knopf onClick={sonderlisten.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{sonderlisten.fehler.message}</p>
        </Hinweis>
      )}
      {nichtGefunden && (
        <Hinweis art="fehler" titel="Diese Sonderliste wurde nicht gefunden">
          <p>
            Entweder gibt es sie nicht mehr, oder die Adresse zeigt auf die
            Standardliste — für sie gibt es hier keine Sonderpreise, ihre Preise
            pflegt die Artikelverwaltung.
          </p>
        </Hinweis>
      )}

      {sonderliste !== undefined && (
        <>
          {positionen.phase === 'laedt' && <Warten text="Die Sonderpreise werden geladen …" />}
          {positionen.phase === 'fehler' && (
            <Hinweis art="fehler" titel="Die Sonderpreise konnten nicht geladen werden"
              aktionen={<Knopf onClick={positionen.neuLaden}>Erneut versuchen</Knopf>}>
              <p>{positionen.fehler.message}</p>
            </Hinweis>
          )}
          {positionen.phase === 'bereit' && positionen.daten.length === 0 && (
            <Hinweis titel="Noch kein Sonderpreis erfasst">
              <p>Ohne eigenen Preis gilt für einen Artikel der Preis der Standardliste (F-42).</p>
            </Hinweis>
          )}
          {positionen.phase === 'bereit' && positionen.daten.length > 0 && (
            <table role="table" className="kartenliste w-full border-collapse text-left">
              <thead>
                <tr role="row" className="border-b border-rand">
                  <th scope="col" role="columnheader" className="py-2">Artikel</th>
                  <th scope="col" role="columnheader" className="py-2">Preis</th>
                </tr>
              </thead>
              <tbody>
                {positionen.daten.map((p) => {
                  const gefunden = artikelNameFuer(p.artikelId)
                  return (
                    <tr role="row" key={p.artikelId} className="border-b border-rand">
                      <td role="cell" className="py-2">{gefunden === undefined ? p.artikelId : artikelName(gefunden)}</td>
                      <td role="cell" className="py-2"><Betrag cent={p.preisCent} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}

          <div className="flex flex-col gap-3 border-t border-rand pt-4">
            <h3 className="text-lg font-medium">Sonderpreis hinzufügen</h3>
            {absendeFehler !== null && (
              <Hinweis art="fehler" titel="Die Position wurde nicht hinzugefügt"><p>{absendeFehler}</p></Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Artikel</span>
              <select
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={artikelId}
                onChange={(e) => setArtikelId(e.target.value)}
              >
                <option value="">Bitte wählen</option>
                {aktiveArtikel.map((a) => (
                  <option key={a.id} value={a.id}>{artikelName(a)}</option>
                ))}
              </select>
            </label>
            <Geldfeld
              beschriftung="Preis"
              wert={preisText}
              fehler={preisFehler}
              ungueltig={false}
              disabled={sendet}
              onWert={setPreisText}
              onFehler={setPreisFehler}
            />
            <div>
              <Knopf type="button" betonung="haupt" disabled={gesperrt || sendet} onClick={() => void hinzufuegen()}>
                Hinzufügen
              </Knopf>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
