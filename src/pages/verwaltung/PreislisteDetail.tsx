import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Betrag } from '../../components/Betrag'
import { Geldfeld } from '../../components/Geldfeld'
import { leseGeldfeld } from '../../components/geldwert'
import { Handlungssymbol } from '../../components/Handlungssymbol'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Warten } from '../../components/Warten'
import { ladeArtikel } from '../../data/artikel'
import type { Artikel } from '../../data/artikel'
import { fuegePreislistePositionHinzu, ladePreislistePositionen, ladeSonderlisten } from '../../data/preisliste'
import type { PreislistePosition } from '../../data/preisliste'
import { artikelName } from '../../lib/artikelname'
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

/**
 * Der Stand vor dem ersten Ladevorgang und nach einem Fehler — auf
 * Modulebene wie NICHTS in Einkauf.tsx, aus demselben Grund.
 */
const LEER: [PreislistePosition[], Artikel[]] = [[], []]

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

  /**
   * POSITIONEN UND ARTIKEL IM SELBEN DURCHLAUF (Vorbild Einkauf.tsx:100-115,
   * dort ausgeschrieben): Die Sonderpreis-Tabelle und die Artikelauswahl im
   * Formular darunter gehoeren zu EINER Handlung — diese Seite anzeigen und
   * eine Position anhaengen — und damit zu EINER Wahrheit ueber Laden,
   * Fehler und Nachladen. Ein zweites, unabhaengiges useAsync fuer `artikel`
   * haette einen EIGENEN, von der Seite ungeprueften Ladezustand: Das
   * Formular stuende, sobald `sonderliste` gefunden ist, unabhaengig davon,
   * ob `artikel` noch laedt oder gescheitert ist — mit einer leeren,
   * unerklaerten Artikelauswahl. Genau das ist stilles Scheitern (CLAUDE.md,
   * Abschnitt Fehler): ein voll bedienbares Formular ohne jeden Artikel
   * darin und ohne Hinweis, warum.
   *
   * ZWEI FOLGEN DIESER ZUSAMMENLEGUNG, BEIDE GEWOLLT: Das Formular steht
   * jetzt erst unter `inhalt.phase === 'bereit'` weiter unten — und ein
   * gescheitertes Laden der POSITIONEN blendet damit auch das Formular aus,
   * nicht nur eine gescheiterte Artikelliste. Derselbe Kompromiss, den
   * Einkauf.tsx fuer sein eigenes kombiniertes Laden traegt; der "Erneut
   * versuchen"-Knopf am Fehlerhinweis deckt beide Faelle gleich ab.
   *
   * `sonderlisten` BLEIBT BEWUSST EIN EIGENES useAsync: Es dient dem
   * Seitentitel und der "nicht gefunden"-Weiche, einmalig beim Aufruf der
   * Seite ausgewertet, und hat mit dem Nachladezyklus nach einer neu
   * angehaengten Position nichts zu tun — anders als `positionen` und
   * `artikel`, die beide zur selben "Formular + Tabelle"-Ansicht gehoeren.
   */
  const inhalt = useAsync(
    () => Promise.all([ladePreislistePositionen(client, preislisteId), ladeArtikel(client)]),
    [client, preislisteId],
  )
  const [positionenListe, artikelListe] = inhalt.daten ?? LEER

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
      inhalt.neuLaden()
    } catch (fehler) {
      setAbsendeFehler(zuAppError(fehler).message)
    } finally {
      setSendet(false)
    }
  }

  // Kein Phasen-Check mehr noetig: aktiveArtikel/artikelNameFuer werden nur
  // gerendert, sobald inhalt.phase === 'bereit' ist (siehe unten) — bis
  // dahin ist artikelListe die stabile leere Ausbreitung aus LEER.
  const aktiveArtikel = artikelListe.filter((a) => a.aktiv)
  const artikelNameFuer = (aid: string) => artikelListe.find((a) => a.id === aid)

  const sonderliste = sonderlisten.phase === 'bereit'
    ? sonderlisten.daten.find((s) => s.id === preislisteId)
    : undefined
  const nichtGefunden = sonderlisten.phase === 'bereit' && sonderliste === undefined

  return (
    <div className="flex flex-col gap-6">
      {/* Ein eigener Rueckweg (Handabnahme 25.11.2026, Befund B-3), vor der
          Ueberschrift, damit er auch bei „nicht gefunden“ steht. Bauform wie
          der Rueckweg der Druckseiten (src/druck/Druckseite.tsx), mit dem
          festen Symbol vor dem Wort (Spezifikation 3.7). */}
      <Link to="/verwaltung/preislisten" className="inline-flex min-h-touch items-center gap-2 self-start underline">
        <Handlungssymbol name="zurueck" />
        Zurück zu den Preislisten
      </Link>
      <h2 className="text-xl font-semibold tracking-tight">
        {sonderliste === undefined ? 'Festpreise' : `Festpreise: ${sonderliste.bezeichnung}`}
      </h2>

      {sonderlisten.phase === 'laedt' && <Warten text="Die Liste wird geladen …" />}
      {sonderlisten.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Festpreisliste konnte nicht geladen werden"
          aktionen={<Knopf symbol="erneut" onClick={sonderlisten.neuLaden}>Erneut versuchen</Knopf>}>
          <p>{sonderlisten.fehler.message}</p>
        </Hinweis>
      )}
      {nichtGefunden && (
        <Hinweis art="fehler" titel="Diese Festpreisliste wurde nicht gefunden">
          <p>
            Entweder gibt es sie nicht mehr, oder die Adresse zeigt auf die
            Liste mit den normalen Preisen. Für sie gibt es hier keine Festpreise,
            ihre Preise werden bei den Getränken gepflegt.
          </p>
        </Hinweis>
      )}

      {sonderliste !== undefined && (
        <>
          {inhalt.phase === 'laedt' && <Warten text="Die Festpreise werden geladen …" />}
          {inhalt.phase === 'fehler' && (
            <Hinweis art="fehler" titel="Die Festpreise konnten nicht geladen werden"
              aktionen={<Knopf symbol="erneut" onClick={inhalt.neuLaden}>Erneut versuchen</Knopf>}>
              <p>{inhalt.fehler.message}</p>
            </Hinweis>
          )}
          {inhalt.phase === 'bereit' && (
            <>
              {positionenListe.length === 0 && (
                <Hinweis titel="Noch kein Festpreis erfasst">
                  <p>Ohne eigenen Preis gilt für ein Getränk der normale Preis.</p>
                </Hinweis>
              )}
              {positionenListe.length > 0 && (
                <table role="table" className="kartenliste w-full border-collapse text-left">
                  <thead>
                    <tr role="row" className="border-b border-rand">
                      <th scope="col" role="columnheader" className="py-2">Getränk</th>
                      <th scope="col" role="columnheader" className="py-2">Preis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {positionenListe.map((p) => {
                      const gefunden = artikelNameFuer(p.artikelId)
                      return (
                        <tr role="row" key={p.artikelId} className="border-b border-rand">
                          <td role="cell" data-label="Getränk" className="py-2">{gefunden === undefined ? p.artikelId : artikelName(gefunden.bezeichnung, gefunden.groesse)}</td>
                          <td role="cell" data-label="Preis" className="py-2"><Betrag cent={p.preisCent} /></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}

              <div className="flex flex-col gap-3 border-t border-rand pt-4">
                <h3 className="text-lg font-medium">Festpreis hinzufügen</h3>
                {absendeFehler !== null && (
                  <Hinweis art="fehler" titel="Die Position wurde nicht hinzugefügt"><p>{absendeFehler}</p></Hinweis>
                )}
                <label className="flex flex-col gap-1">
                  <span>Getränk</span>
                  {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari
                      haelt sich bei select sonst an eine eigene, kleinere
                      Hoehe als `min-h-touch` (gemessen an Einkauf.tsx,
                      19.09.2026). */}
                  <div className="relative">
                    <select
                      className="min-h-touch w-full appearance-none rounded-kachel border border-rand bg-flaeche px-3 pr-9"
                      value={artikelId}
                      onChange={(e) => setArtikelId(e.target.value)}
                    >
                      <option value="">Bitte wählen</option>
                      {aktiveArtikel.map((a) => (
                        <option key={a.id} value={a.id}>{artikelName(a.bezeichnung, a.groesse)}</option>
                      ))}
                    </select>
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
                      <Pfeilsymbol offen={false} />
                    </span>
                  </div>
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
                  <Knopf type="button" betonung="haupt" symbol="neu" disabled={gesperrt || sendet} onClick={() => void hinzufuegen()}>
                    Hinzufügen
                  </Knopf>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
