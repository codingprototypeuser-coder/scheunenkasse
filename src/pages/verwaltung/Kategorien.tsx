import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Warten } from '../../components/Warten'
import { ladeKategorien, loescheKategorie, speichereKategorie } from '../../data/kategorie'
import type { Kategorie } from '../../data/kategorie'
import { zuAppError } from '../../lib/errors'
import { GANZZAHL_SATZ, leseGanzzahl } from '../../lib/ganzzahl'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'

/**
 * Pflege der Kategorien: Liste, Formular im Dialog, Loeschen mit Rueckfrage.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17) —
 * src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung, und ein
 * Import zoege den Wurf in jeden Test, der diese Seite rendert. Die
 * Datenbank kennt allein src/data/kategorie.ts.
 *
 * Die Lieferantenmaske daneben hat denselben Aufbau mit anderen Feldern. Sie
 * ist bewusst eine ZWEITE DATEI und keine gemeinsame "Stammdatenmaske": Die
 * Artikelmaske aus Aufgabe 15 passt ohnehin nicht in dieselbe Form, und eine
 * Verallgemeinerung auf Verdacht waere Umbau ueber den Auftrag hinaus.
 *
 * Diese Maske ist KEINE Sicherheitsgrenze. Wer schreiben darf, entscheiden
 * die Policies auf public.kategorie; RequireRolle blendet sie nur aus.
 */

/**
 * Das Formular im Dialog, waehrend getippt wird. `sortierung` ist hier eine
 * Zeichenkette und keine Zahl: Ein <input> liefert Zeichen, und ein leeres
 * Feld waere als Zahl `NaN` — der Wert wird erst beim Abschicken umgewandelt.
 */
interface Entwurf {
  /** Fehlt beim Anlegen. Die Kennung vergibt ausschliesslich die Datenbank. */
  id?: string
  bezeichnung: string
  sortierung: string
  aktiv: boolean
}

/** Vorbelegung beim Anlegen, wie im Auftrag: aktiv, Sortierung 0. */
const NEUER_ENTWURF: Entwurf = { bezeichnung: '', sortierung: '0', aktiv: true }

/**
 * Die Sortierung aus dem Feld — null, wenn dort etwas steht, das keine ganze
 * Zahl ist (Befund N6, Ruling R62).
 *
 * Drei Faelle wie beim Geldfeld der Artikelmaske:
 *   - LEER -> 0. Die Leer-Regel dieser Maske, unveraendert: `sortierung` ist
 *     `not null default 100`, und NaN ginge als JSON zu null hinaus — ein
 *     23502 mit rohem Ersatztext statt einer brauchbaren Zahl.
 *   - LESBAR -> die Zahl, VORZEICHENNEUTRAL: Die Spalte traegt in
 *     20260903010000_stammdaten.sql:34 keine Bedingung, ein Minus ist erlaubt.
 *   - UNLESBAR -> null. Vorher las ein blosses `Number.parseInt` hier "1e2"
 *     als 1 und "2.5" als 2 — ein Browser nimmt beide im Zahlenfeld an,
 *     gespeichert wurde die falsche Zahl, und nichts scheiterte dabei.
 */
function leseSortierung(text: string): number | null {
  if (text.trim() === '') return 0
  return leseGanzzahl(text)
}

export function Kategorien({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeKategorien(client), [client])

  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  /**
   * Der Satz zum Sortierfeld (Rulings R62/R78), samt der Kennung, ueber die
   * das Feld per aria-describedby auf ihn zeigt — dasselbe Muster wie am
   * Geldfeld der Artikelmaske (Ruling R33). Ohne beides endete "Speichern"
   * fuer eine Verwalterin am Screenreader an einem still gesperrten Knopf.
   */
  const [sortierFehler, setSortierFehler] = useState<string | null>(null)
  const sortierFehlerId = useId()

  const [loeschKandidat, setLoeschKandidat] = useState<Kategorie | null>(null)
  const [loeschFehler, setLoeschFehler] = useState<string | null>(null)
  const [loescht, setLoescht] = useState(false)

  function oeffneAnlegen() {
    setSpeicherFehler(null)
    setSortierFehler(null)
    setEntwurf(NEUER_ENTWURF)
  }

  function oeffneAendern(k: Kategorie) {
    setSpeicherFehler(null)
    setSortierFehler(null)
    setEntwurf({
      id: k.id,
      bezeichnung: k.bezeichnung,
      sortierung: String(k.sortierung),
      aktiv: k.aktiv,
    })
  }

  function frageVorLoeschen(k: Kategorie) {
    setLoeschFehler(null)
    setLoeschKandidat(k)
  }

  async function speichern(ereignis: FormEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const bezeichnung = entwurf.bezeichnung.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (bezeichnung === '') return

    // ERNEUT lesen und nicht nur beim Verlassen des Feldes: Ein Klick auf
    // Speichern loest kein blur aus, und die Eingabetaste im Feld schickt
    // ebenfalls ab. Ohne diese zweite Pruefung ginge "1e2" still als 1 hinaus
    // (Befund N6) — dasselbe Muster wie an den Geldfeldern der Artikelmaske.
    const sortierung = leseSortierung(entwurf.sortierung)
    setSortierFehler(sortierung === null ? GANZZAHL_SATZ : null)
    if (sortierung === null) return

    setSpeicherFehler(null)
    setSpeichert(true)
    try {
      await speichereKategorie(client, {
        // Beim Anlegen darf der Schluessel `id` gar nicht erst im Objekt
        // stehen (Ruling R5): Das Recht ist spaltenweise vergeben, und eine
        // mitgeschickte Kennung beantwortet Postgres mit 42501.
        ...(entwurf.id === undefined ? {} : { id: entwurf.id }),
        bezeichnung,
        sortierung,
        aktiv: entwurf.aktiv,
      })
      setEntwurf(null)
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden.
      zustand.neuLaden()
    } catch (fehler) {
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste alles
      // noch einmal getippt werden.
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      setSpeichert(false)
    }
  }

  async function loeschen() {
    if (loeschKandidat === null) return

    setLoeschFehler(null)
    setLoescht(true)
    try {
      await loescheKategorie(client, loeschKandidat.id)
      setLoeschKandidat(null)
      zustand.neuLaden()
    } catch (fehler) {
      // Die Rueckfrage schliesst auch im Fehlerfall: Der Satz gehoert neben
      // die Liste, die weiterhin dasteht, nicht hinter einen Dialog.
      setLoeschKandidat(null)
      setLoeschFehler(zuAppError(fehler).message)
    } finally {
      setLoescht(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl font-semibold tracking-tight">Kategorien</h2>
        <Knopf betonung="haupt" onClick={oeffneAnlegen}>
          Neu
        </Knopf>
      </div>

      {speicherFehler !== null && entwurf === null && (
        // Der Dialog ist weg, der Satz nicht: Genau dieser Kasten macht den
        // Pfad aus Ruling R30 sichtbar, auf dem ein Browser das Veto
        // uebergangen hat, waehrend das Speichern noch lief.
        <Hinweis art="fehler" titel="Die Kategorie wurde nicht gespeichert">
          <p>{speicherFehler}</p>
        </Hinweis>
      )}

      {loeschFehler !== null && (
        <Hinweis
          art="fehler"
          titel="Die Kategorie wurde nicht gelöscht"
          // Einer der drei moeglichen Saetze lautet "Diese Kategorie gibt es
          // nicht mehr. Bitte die Liste neu laden." — er
          // verlangt eine Handlung, die es ohne diesen Knopf am
          // Bildschirm gar nicht gaebe.
          aktionen={
            <Knopf
              onClick={() => {
                setLoeschFehler(null)
                zustand.neuLaden()
              }}
            >
              Liste neu laden
            </Knopf>
          }
        >
          <p>{loeschFehler}</p>
        </Hinweis>
      )}

      {zustand.phase === 'laedt' && <Warten text="Die Kategorien werden geladen …" />}

      {/* Ruling R85, ausgeschrieben in src/pages/Bestand.tsx: Seit R61 baut
          ein Nachladevorgang die Liste nicht mehr ab — ohne diesen Satz saehe
          man dem Bildschirm nach dem Speichern oder Loeschen sekundenlang gar
          nichts an. role="status" und nicht "alert" (R37/R40): Es ist nichts
          schiefgegangen. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Kategorien konnten nicht geladen werden"
          aktionen={<Knopf onClick={zustand.neuLaden}>Erneut versuchen</Knopf>}
        >
          {/* Der Satz des Servers unveraendert, kein eigener Wortlaut. Und
              ausdruecklich KEINE leere Tabelle daneben: Eine Stoerung darf
              nicht aussehen wie "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length === 0 && (
        <Hinweis
          titel="Noch keine Kategorie angelegt"
          aktionen={
            <Knopf betonung="haupt" onClick={oeffneAnlegen}>
              Kategorie anlegen
            </Knopf>
          }
        >
          <p>Kategorien gruppieren die Kacheln an der Kasse.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <table
          // Ruling R85: waehrend des Nachladens als beschaeftigt gemeldet —
          // die Tabelle steht ja weiter da. `|| undefined`, damit nicht
          // dauerhaft aria-busy="false" im Baum steht.
          aria-busy={zustand.laedtNach || undefined}
          className="w-full border-collapse text-left"
        >
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2">
                Bezeichnung
              </th>
              <th scope="col" className="py-2">
                Sortierung
              </th>
              <th scope="col" className="py-2">
                Aktiv
              </th>
              <th scope="col" className="py-2">
                Aktionen
              </th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.map((k) => (
              <tr key={k.id} className="border-b border-rand">
                <td className="py-2">{k.bezeichnung}</td>
                <td className="py-2">{k.sortierung}</td>
                <td className="py-2">{k.aktiv ? 'Ja' : 'Nein'}</td>
                <td className="py-2">
                  <div className="flex flex-wrap gap-2">
                    {/* Der Name der Kategorie steht im aria-label, weil sonst
                        jede Zeile denselben Knopf "Bearbeiten" haette — am
                        Bildschirm unterscheidet die Zeile sie, fuer einen
                        Screenreader und fuer einen Test nichts. */}
                    <Knopf aria-label={`${k.bezeichnung} bearbeiten`} onClick={() => oeffneAendern(k)}>
                      Bearbeiten
                    </Knopf>
                    <Knopf
                      aria-label={`${k.bezeichnung} löschen`}
                      onClick={() => frageVorLoeschen(k)}
                    >
                      Löschen
                    </Knopf>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={entwurf !== null}
        titel={entwurf?.id === undefined ? 'Kategorie anlegen' : 'Kategorie bearbeiten'}
        // Solange gespeichert wird, legt der Dialog gegen Escape sein Veto
        // ein (Ruling R30) — sonst faende der Fehlersatz aus dem catch kein
        // Element mehr, das ihn zeigt. Hier NICHT selbst blockieren: Setzt
        // ein Browser das Schliessen wider das Veto durch, muss `entwurf`
        // auf null gehen, sonst zeigte die Seite ein Formular an, das es
        // nicht mehr gibt. Fuer diesen Fall faengt der Fehlerkasten oben auf
        // der Seite den Satz auf.
        schliessbar={!speichert}
        onSchliessen={() => {
          // Der Fehlersatz gehoert zum abgebrochenen Vorgang und verschwindet
          // mit ihm. Ohne diese Zeile spraenge der Kasten aus dem Dialog auf
          // die Seite und blieb dort stehen. Das Netz aus Ruling R30 nimmt
          // das nicht: Wird wider das Veto geschlossen, trifft der Fehler
          // erst NACH diesem Aufruf ein.
          setSpeicherFehler(null)
          setEntwurf(null)
        }}
      >
        {entwurf !== null && (
          <form onSubmit={(ereignis) => void speichern(ereignis)} className="flex flex-col gap-4">
            {speicherFehler !== null && (
              <Hinweis art="fehler" titel="Die Kategorie wurde nicht gespeichert">
                <p>{speicherFehler}</p>
              </Hinweis>
            )}

            <label className="flex flex-col gap-1">
              <span>Bezeichnung</span>
              <input
                className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                value={entwurf.bezeichnung}
                onChange={(e) => setEntwurf({ ...entwurf, bezeichnung: e.target.value })}
              />
            </label>

            <div className="flex flex-col gap-1">
              <label className="flex flex-col gap-1">
                <span>Sortierung</span>
                {/* KEIN min: Die Spalte traegt keine Bedingung, eine negative
                    Sortierung ist zulaessig (Ruling R62). */}
                <input
                  type="number"
                  step="1"
                  className="min-h-touch rounded-kachel border border-rand bg-flaeche px-3"
                  // Ruling R33: Ohne diese beiden endet "Speichern" fuer eine
                  // Verwalterin am Screenreader an einem still gesperrten
                  // Knopf, und der Grund steht zwar am Bildschirm, wird aber
                  // nie vorgelesen.
                  aria-invalid={sortierFehler !== null}
                  aria-describedby={sortierFehler === null ? undefined : sortierFehlerId}
                  value={entwurf.sortierung}
                  onChange={(e) => {
                    // Der Satz verschwindet beim Tippen, sonst bliebe der
                    // Knopf gesperrt, obwohl die Eingabe schon stimmt.
                    setSortierFehler(null)
                    setEntwurf({ ...entwurf, sortierung: e.target.value })
                  }}
                  onBlur={() =>
                    setSortierFehler(
                      leseSortierung(entwurf.sortierung) === null ? GANZZAHL_SATZ : null,
                    )
                  }
                />
              </label>
              {sortierFehler !== null && (
                // role="alert" und KEIN Hinweis-Kasten: Der Satz gehoert unter
                // sein Feld, nicht in einen zweiten Rahmen daneben.
                <p id={sortierFehlerId} role="alert" className="text-sm text-gefahr">
                  {sortierFehler}
                </p>
              )}
            </div>

            <label className="flex min-h-touch items-center gap-2">
              <input
                type="checkbox"
                checked={entwurf.aktiv}
                onChange={(e) => setEntwurf({ ...entwurf, aktiv: e.target.checked })}
              />
              <span>Aktiv</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <Knopf
                type="submit"
                betonung="haupt"
                disabled={
                  entwurf.bezeichnung.trim() === '' || speichert || sortierFehler !== null
                }
              >
                Speichern
              </Knopf>
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf
                type="button"
                disabled={speichert}
                onClick={() => {
                  setSpeicherFehler(null)
                  setEntwurf(null)
                }}
              >
                Abbrechen
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        offen={loeschKandidat !== null}
        titel={
          loeschKandidat === null
            ? ''
            : `Kategorie „${loeschKandidat.bezeichnung}“ wirklich löschen?`
        }
        // Ruling R30, wie bei der Artikelmaske: Solange geloescht wird, legt
        // der Dialog gegen Escape sein Veto ein. Ohne das schloesse ein
        // Abbruch im Flug nur die RUECKFRAGE — der Aufruf liefe weiter und
        // loeschte, waehrend die Maske so aussaehe, als sei nichts geschehen.
        // Hier NICHT zusaetzlich selbst blockieren: Setzt ein Browser das
        // Schliessen wider das Veto durch, MUSS loeschKandidat auf null gehen,
        // sonst haengt die Maske an einer Rueckfrage fest, die der Browser
        // laengst zugemacht hat (der Effekt in Dialog.tsx haengt an [offen]
        // und liefe nie wieder). Fuer diesen Fall faengt der Kasten auf der
        // Seite den Satz auf.
        schliessbar={!loescht}
        onSchliessen={() => setLoeschKandidat(null)}
      >
        {loeschKandidat !== null && (
          <div className="flex flex-wrap gap-2">
            <Knopf
              type="button"
              betonung="haupt"
              disabled={loescht}
              onClick={() => void loeschen()}
            >
              Löschen
            </Knopf>
            {/* Gesperrt wie "Loeschen": Ein Abbruch im Flug schloesse die
                Rueckfrage, ohne den laufenden Aufruf aufzuhalten. */}
            <Knopf type="button" disabled={loescht} onClick={() => setLoeschKandidat(null)}>
              Abbrechen
            </Knopf>
          </div>
        )}
      </Dialog>
    </div>
  )
}
