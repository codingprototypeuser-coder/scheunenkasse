import { useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeNutzer, ladeRuecksetzcode, setzeAktiv, setzeKontakt, setzeRolle } from '../../data/nutzerVerwaltung'
import { fordereRuecksetzungAn } from '../../auth/passwort'
import { zuAnmeldeadresse } from '../../auth/anmeldename'
import { formatiereZeitpunkt } from '../../lib/datetime'
import { NutzerZeile } from '../../nutzer/NutzerZeile'
import { ROLLEN_TITEL } from '../../nutzer/typen'
import type { NutzerZeile as Zeile, Rolle, Ruecksetzcode } from '../../nutzer/typen'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Die Nutzerverwaltung (F-03, Etappe 13) — nur fuer Admins; die Route liegt
 * hinter RequireRolle mindestens="admin", die Grenze ziehen die Guards der
 * vier RPCs.
 *
 * NACH ERFOLG ersetzt die zurueckgegebene Zeile die alte, ohne Neuladen:
 * `ersatz` haelt die ersetzten Zeilen je Ladedurchlauf; ein neuer Durchlauf
 * (durchlaeufe steigt) macht sie gegenstandslos. NACH FEHLER wird neu
 * geladen — SK106 und SK108 heissen, dass ein anderer Admin gerade etwas
 * geaendert hat, und die Liste soll das zeigen (Plan-Entscheidung 8).
 *
 * Kein Oeffnungszaehler wie in Lieferanten.tsx: Solange ein Aufruf fuer eine
 * Zeile laeuft (`arbeitetId`), oeffnet keine Handlung ein zweites Formular.
 * Laeuft irgendein Aufruf, sind die Handlungen ALLER Zeilen sichtbar
 * gesperrt (`gesperrt={arbeitetId !== null}`) — nicht nur der Zeile, deren
 * Aufruf laeuft. Die Guards `if (arbeitetId !== null) return` in den
 * Handlern greifen bei jeder Zeile, also muss auch die Anzeige jeder Zeile
 * das zeigen, sonst wirkt ein Steuerelement bedienbar, tut aber nichts —
 * stilles Scheitern am Knopf.
 */

interface Kontaktentwurf {
  id: string
  name: string
  anzeigename: string
  email: string
}

export function Nutzer({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeNutzer(client), [client])

  const [ersatz, setErsatz] = useState<{ durchlauf: number; zeilen: Record<string, Zeile> }>({
    durchlauf: -1,
    zeilen: {},
  })
  const [arbeitetId, setArbeitetId] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [deaktivierKandidat, setDeaktivierKandidat] = useState<Zeile | null>(null)
  const [entwurf, setEntwurf] = useState<Kontaktentwurf | null>(null)
  const [entwurfFehler, setEntwurfFehler] = useState<string | null>(null)
  const [ruecksetzung, setRuecksetzung] = useState<{ zeile: Zeile; code: Ruecksetzcode } | null>(null)

  const ersetzt = ersatz.durchlauf === zustand.durchlaeufe ? ersatz.zeilen : {}
  const zeilen = zustand.phase === 'bereit' ? zustand.daten.map((z) => ersetzt[z.id] ?? z) : []

  function uebernimm(zeile: Zeile) {
    setErsatz((alt) => ({
      durchlauf: zustand.durchlaeufe,
      zeilen: { ...(alt.durchlauf === zustand.durchlaeufe ? alt.zeilen : {}), [zeile.id]: zeile },
    }))
  }

  /** Ein Aufruf je Zeile; Erfolg ersetzt die Zeile und setzt den Satz, Fehler zeigt den Satz und laedt neu. */
  async function fuehreAus(id: string, aufruf: () => Promise<Zeile>, satz: (z: Zeile) => string): Promise<boolean> {
    setFehler(null)
    setStatus(null)
    setArbeitetId(id)
    try {
      const zeile = await aufruf()
      uebernimm(zeile)
      setStatus(satz(zeile))
      return true
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
      zustand.neuLaden()
      return false
    } finally {
      setArbeitetId(null)
    }
  }

  function rolleAendern(zeile: Zeile, rolle: Rolle) {
    if (arbeitetId !== null) return
    void fuehreAus(zeile.id, () => setzeRolle(client, zeile.id, rolle), (z) => `${z.anzeigename} ist jetzt ${ROLLEN_TITEL[z.rolle]}.`)
  }

  function aktivieren(zeile: Zeile) {
    if (arbeitetId !== null) return
    void fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, true), (z) => `${z.anzeigename} ist wieder aktiv.`)
  }

  async function deaktivieren() {
    if (arbeitetId !== null) return
    if (deaktivierKandidat === null) return
    const zeile = deaktivierKandidat
    setDeaktivierKandidat(null)
    await fuehreAus(zeile.id, () => setzeAktiv(client, zeile.id, false), (z) => `${z.anzeigename} ist deaktiviert.`)
  }

  /**
   * Erst LESEN, dann erst anfordern — und das ist keine Sparsamkeit.
   *
   * GoTrue haelt genau einen Ruecksetztoken je Konto und drosselt /recover je
   * Adresse auf 60 Sekunden (smtp_max_frequency, am 15.09.2026 gemessen). Wer
   * unbesehen anfordert, entwertet also den Code, den er womoeglich gerade
   * vorgelesen hat, und laeuft beim zweiten Klick in
   * over_email_send_rate_limit. Liegt ein gueltiger Code vor, wird er gezeigt.
   */
  async function zuruecksetzen(zeile: Zeile) {
    if (arbeitetId !== null) return
    if (zeile.anmeldename === null) return

    setFehler(null)
    setStatus(null)
    setArbeitetId(zeile.id)
    try {
      let code = await ladeRuecksetzcode(client, zeile.id)
      if (code.code === null) {
        await fordereRuecksetzungAn(zuAnmeldeadresse(zeile.anmeldename))
        code = await ladeRuecksetzcode(client, zeile.id)
      }
      setRuecksetzung({ zeile, code })
    } catch (unbekannt) {
      setFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }

  function oeffneBearbeiten(zeile: Zeile) {
    if (arbeitetId !== null) return
    setEntwurfFehler(null)
    setEntwurf({ id: zeile.id, name: zeile.anzeigename, anzeigename: zeile.anzeigename, email: zeile.email ?? '' })
  }

  async function kontaktSpeichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return
    const anzeigename = entwurf.anzeigename.trim()
    const email = entwurf.email.trim()
    setEntwurfFehler(null)
    setArbeitetId(entwurf.id)
    try {
      const zeile = await setzeKontakt(client, entwurf.id, anzeigename, email === '' ? null : email)
      uebernimm(zeile)
      setStatus(`Die Kontaktdaten von ${zeile.anzeigename} sind gespeichert.`)
      setEntwurf(null)
    } catch (unbekannt) {
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste
      // alles noch einmal getippt werden. SK110/SK112 sind Eingabefehler,
      // die Liste braucht kein Neuladen.
      setEntwurfFehler(zuAppError(unbekannt).message)
    } finally {
      setArbeitetId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-xl font-semibold tracking-tight">Nutzer</h2>

      {/* DAUERHAFT, nicht nur am Leerzustand. Bis zum 17.09.2026 stand der
          Satz allein im Zweig fuer die leere Liste — und "noch keine Nutzer"
          tritt nie ein, weil immer mindestens der Admin dasteht, der gerade
          hinsieht. Ein Admin, der "Nutzer anlegen" suchte, fand also weder
          einen Knopf noch eine Begruendung.

          Dieselbe Lehre steht seit Ergaenzung 1.4 in F-23 fuer die
          Lieferungsliste: Ein Weg, der allein am Leerzustand haengt, ist ab
          dem ersten Datensatz fort.

          Beide Saetze zusammen, weil beide Fragen zusammen gestellt werden:
          Wo entstehen Konten (F-02), und wie wird man eines los (F-03, N-09). */}
      <p className="text-text-schwach">
        Konten werden im Supabase-Dashboard angelegt (Runbook 1.4); ein
        Einladungsweg aus der Anwendung bräuchte einen Administratorschlüssel im
        Browser. Gelöscht wird nicht — wer gebucht hat, bleibt als Beleg
        stehen; <strong>Deaktivieren</strong> nimmt den Zugang sofort.
      </p>

      {fehler !== null && (
        <Hinweis art="fehler" titel="Die Änderung wurde nicht gespeichert">
          <p>{fehler}</p>
        </Hinweis>
      )}

      {/* aria-live ueber role=status: Der Erfolg eines Rollenwechsels ist am
          Bildschirm nur ein anderer Wert im select — ein Screenreader haette
          davon nichts. */}
      {status !== null && (
        <p role="status" className="text-text-schwach">
          {status}
        </p>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Nutzer werden geladen …" />}

      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Nutzer konnten nicht geladen werden"
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {/* Der Leerzustand wiederholt den Satz von oben NICHT — er stuende sonst
          zweimal auf demselben Bildschirm. Er tritt ohnehin praktisch nie ein:
          Wer diese Seite sieht, ist Admin und damit selbst eine Zeile. */}
      {zustand.phase === 'bereit' && zeilen.length === 0 && (
        <Hinweis titel="Noch keine Nutzer">
          <p>Sobald ein Konto angelegt ist, erscheint es hier.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zeilen.length > 0 && (
        <table aria-busy={zustand.laedtNach || undefined} role="table" className="kartenliste w-full border-collapse text-left">
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">Anzeigename</th>
              <th scope="col" role="columnheader" className="py-2">Anmeldename</th>
              <th scope="col" role="columnheader" className="py-2">E-Mail</th>
              <th scope="col" role="columnheader" className="py-2">Rolle</th>
              <th scope="col" role="columnheader" className="py-2">Status</th>
              <th scope="col" role="columnheader" className="py-2">Letzte Anmeldung</th>
              <th scope="col" role="columnheader" className="py-2">Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((zeile) => (
              <NutzerZeile
                key={zeile.id}
                zeile={zeile}
                gesperrt={arbeitetId !== null}
                onRolle={(rolle) => rolleAendern(zeile, rolle)}
                onDeaktivieren={() => {
                  if (arbeitetId !== null) return
                  setDeaktivierKandidat(zeile)
                }}
                onAktivieren={() => aktivieren(zeile)}
                onBearbeiten={() => oeffneBearbeiten(zeile)}
                onZuruecksetzen={() => void zuruecksetzen(zeile)}
              />
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={ruecksetzung !== null}
        titel={ruecksetzung === null ? '' : `Passwort von ${ruecksetzung.zeile.anzeigename} zurücksetzen`}
        onSchliessen={() => setRuecksetzung(null)}
      >
        {ruecksetzung !== null && (
          <div className="flex flex-col gap-4">
            {ruecksetzung.code.code === null ? (
              // Der sichtbare Fehlerfall, wenn der Send-Email-Hook im Projekt
              // nicht geschaltet ist (Runbook 1.1): GoTrue erzeugt den Code,
              // aber niemand faengt ihn ab. Lieber dieser Satz als eine leere
              // Flaeche, an der niemand erkennt, was fehlt.
              <Hinweis art="fehler" titel="Kein Rücksetzcode angekommen">
                <p>
                  Die Rücksetzung wurde ausgelöst, aber es liegt kein Code vor. Bitte prüfen, ob
                  der Send-E-Mail-Hook für dieses Projekt geschaltet ist (Runbook 1.1).
                </p>
              </Hinweis>
            ) : (
              <>
                <p>
                  Diesen Code an {ruecksetzung.zeile.anzeigename} weitergeben. Damit lässt sich
                  unter „Passwort vergessen“ auf der Anmeldeseite ein neues Passwort setzen.
                </p>
                {/* Gross, einzeln und in Festbreite: Der Code wird vorgelesen
                    oder abgeschrieben, oft vom Telefon aus. */}
                <p className="rounded-kachel border border-rand bg-flaeche px-3 py-4 text-center font-mono text-3xl tracking-[0.3em]">
                  {ruecksetzung.code.code}
                </p>
                {ruecksetzung.code.zuvorGelesenVon !== null && (
                  <Hinweis art="warnung" titel="Dieser Code wurde schon einmal angesehen">
                    <p>
                      {ruecksetzung.code.zuvorGelesenVon} hat ihn
                      {ruecksetzung.code.zuvorGelesenAm === null
                        ? ' bereits'
                        : ` am ${formatiereZeitpunkt(ruecksetzung.code.zuvorGelesenAm)}`}{' '}
                      gelesen. Im Zweifel den Dialog schliessen, das Konto kurz deaktivieren und
                      erst danach einen neuen Code anfordern.
                    </p>
                  </Hinweis>
                )}
                <p className="text-text-schwach">
                  Gültig bis{' '}
                  {ruecksetzung.code.gueltigBis === null
                    ? 'unbekannt'
                    : formatiereZeitpunkt(ruecksetzung.code.gueltigBis)}
                  . Eine erneute Anforderung macht diesen Code ungültig.
                </p>
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Knopf type="button" betonung="haupt" onClick={() => setRuecksetzung(null)}>
                Fertig
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        offen={deaktivierKandidat !== null}
        titel={deaktivierKandidat === null ? '' : `${deaktivierKandidat.anzeigename} deaktivieren?`}
        onSchliessen={() => setDeaktivierKandidat(null)}
      >
        {deaktivierKandidat !== null && (
          <div className="flex flex-col gap-4">
            <p>Der nächste Schreibversuch wird abgewiesen.</p>
            <div className="flex flex-wrap gap-2">
              <Knopf type="button" betonung="haupt" disabled={arbeitetId !== null} onClick={() => void deaktivieren()}>
                Deaktivieren
              </Knopf>
              <Knopf type="button" disabled={arbeitetId !== null} onClick={() => setDeaktivierKandidat(null)}>
                Abbrechen
              </Knopf>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog
        offen={entwurf !== null}
        titel={entwurf === null ? '' : `${entwurf.name} bearbeiten`}
        schliessbar={arbeitetId === null}
        onSchliessen={() => {
          setEntwurfFehler(null)
          setEntwurf(null)
        }}
      >
        {entwurf !== null && (
          <form onSubmit={(e) => void kontaktSpeichern(e)} className="flex flex-col gap-4">
            {entwurfFehler !== null && (
              <Hinweis art="fehler" titel="Die Kontaktdaten wurden nicht gespeichert">
                <p>{entwurfFehler}</p>
              </Hinweis>
            )}
            <label className="flex flex-col gap-1">
              <span>Anzeigename</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.anzeigename}
                maxLength={80}
                onChange={(e) => setEntwurf({ ...entwurf, anzeigename: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span>E-Mail-Adresse</span>
              <input
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.email}
                onChange={(e) => setEntwurf({ ...entwurf, email: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Knopf type="submit" betonung="haupt" disabled={entwurf.anzeigename.trim() === '' || arbeitetId !== null}>
                Speichern
              </Knopf>
              <Knopf
                type="button"
                disabled={arbeitetId !== null}
                onClick={() => {
                  setEntwurfFehler(null)
                  setEntwurf(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  )
}
