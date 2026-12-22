import { useId, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Rueckfrage } from '../../components/Rueckfrage'
import { Warten } from '../../components/Warten'
import { useOffeneZeilen } from '../../components/useOffeneZeilen'
import { Zeilenaktionen } from '../../components/Zeilenaktionen'
import { Zeilenschalter } from '../../components/Zeilenschalter'
import { ladeLieferanten, loescheLieferant, speichereLieferant } from '../../data/lieferant'
import type { Lieferant } from '../../data/lieferant'
import { zuAppError } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import type { Kassenclient } from '../../lib/supabase'
import { Seitenzweck } from '../../hilfe/Seitenzweck'

/**
 * Pflege der Lieferanten: Liste, Formular im Dialog, Loeschen mit Rueckfrage.
 *
 * Derselbe Aufbau wie src/pages/verwaltung/Kategorien.tsx mit anderen
 * Feldern — bewusst als zweite Datei und nicht als gemeinsame
 * "Stammdatenmaske"; die Begruendung steht dort ausgeschrieben.
 *
 * Der Client kommt als Prop und nicht als Import (Ruling R17). Die Datenbank
 * kennt allein src/data/lieferant.ts.
 */

/**
 * Das Formular im Dialog, waehrend getippt wird. `kontakt` ist hier immer
 * eine Zeichenkette, in der Datenbank dagegen `string | null` — die
 * Umwandlung passiert beim Abschicken, weil ein <input> kein null kennt.
 */
interface Entwurf {
  /** Fehlt beim Anlegen. Die Kennung vergibt ausschliesslich die Datenbank. */
  id?: string
  name: string
  kontakt: string
  aktiv: boolean
}

/** Vorbelegung beim Anlegen, wie im Auftrag: aktiv. */
const NEUER_ENTWURF: Entwurf = { name: '', kontakt: '', aktiv: true }

export function Lieferanten({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeLieferanten(client), [client])

  const { offen, klappe } = useOffeneZeilen()
  const [entwurf, setEntwurf] = useState<Entwurf | null>(null)
  const nameGrundId = useId()
  const [speicherFehler, setSpeicherFehler] = useState<string | null>(null)
  const [speichert, setSpeichert] = useState(false)

  const [loeschKandidat, setLoeschKandidat] = useState<Lieferant | null>(null)
  const [loeschFehler, setLoeschFehler] = useState<string | null>(null)
  const [loescht, setLoescht] = useState(false)

  /**
   * Laeuft gerade ein Schreibvorgang? Befund N4, Rulings R63/R72 — die
   * Begruendung steht ausgeschrieben in Kategorien.tsx: Uebergeht ein Browser
   * das Veto des Dialogs, steht die Liste offen da, waehrend der Aufruf noch
   * laeuft, und das spaete Ergebnis des ersten Formulars landet im zweiten.
   * Die drei Knopfarten tragen deshalb `aria-busy` und ihre Handler eine
   * Wache; gesperrt wird nichts, damit der geklickte Knopf seinen Fokus
   * behaelt (Ruling R14). Beides haengt seit Ruling R100 an `arbeitet` unten.
   */
  const beschaeftigt = speichert || loescht

  /**
   * Laeuft gerade etwas, das ein zweites Formular nicht vertraegt? Ruling
   * R100, Befund #1 — die Begruendung steht ausgeschrieben in Kategorien.tsx:
   * Seit Ruling R61 behaelt useAsync waehrend eines Nachladevorgangs die alten
   * Daten, die Liste steht also weiter da, aber mit den Werten VON VORHIN. Ein
   * Formular aus dieser Zeile zeigte den alten Stand, und ein Speichern daraus
   * schriebe ihn still zurueck — speichereLieferant hat keine
   * Versionspruefung. DIESE MASKE WURDE IN DER HANDABNAHME NICHT GEMESSEN;
   * gemessen sind am 05.09.2026 die Kategorien- und die Artikelmaske mit 78
   * bzw. 87 ms, und hier laeuft derselbe Mechanismus. Die Zaehlmaske hat das
   * Fenster seit Ruling R86 zu.
   */
  const arbeitet = beschaeftigt || zustand.laedtNach

  /**
   * Die Oeffnungskennung (Ruling R79), wie in Kategorien.tsx: ein Zaehler je
   * geoeffnetem Formular, den speichern() beim Absenden festhaelt. Nicht die
   * Kennung des Lieferanten — ein NEUER Entwurf hat gar keine (Ruling R5).
   */
  const oeffnungRef = useRef(0)

  /**
   * Gehoert das Ergebnis eines Aufrufs noch zu dem Formular, aus dem er
   * abgeschickt wurde? Weicht die Kennung ab, wird das Ergebnis verworfen —
   * kein setEntwurf, kein Fehlersatz, kein neuLaden.
   *
   * DAS NETZ HINTER DER WACHE, und im Browser konstruktiv unerreichbar
   * (Ruling R89), aus denselben zwei Gruenden wie in Kategorien.tsx, wo sie
   * ausgeschrieben stehen: synchrones Oeffnen ohne Fenster dazwischen, und
   * eine Wache, die bis ins finally haelt. Gemessen ist der Mechanismus dort,
   * wo jsdom ihn erreichbar macht — in
   * src/pages/verwaltung/Artikel.dom.test.tsx, "verwirft den ERFOLG von A …"
   * und "verwirft den FEHLER von A …".
   */
  function gehoertNochZumFormular(oeffnung: number): boolean {
    return oeffnung === oeffnungRef.current
  }

  /**
   * Die Wache aus Ruling R63, dreimal dieselbe und bewusst still: Der
   * Zustand, den sie abfaengt, ist auf dem Bildschirm angesagt (aria-busy an
   * allen drei Knopfarten).
   *
   * Sie fragt seit Ruling R100 nach `arbeitet` und nicht mehr nach
   * `beschaeftigt`, faengt also auch das Nachladen ab (Befund #1). Auch dieser
   * Zustand ist angesagt: an denselben drei Knopfarten und im Satz „Die Liste
   * wird neu geladen …" (Ruling R85).
   */
  function oeffneAnlegen() {
    if (arbeitet) return

    setSpeicherFehler(null)
    oeffnungRef.current += 1
    setEntwurf(NEUER_ENTWURF)
  }

  function oeffneAendern(l: Lieferant) {
    // Hier traegt die Wache aus R100 die eigentliche Last: `l` ist die Zeile,
    // die der Klick getroffen hat, und waehrend eines Nachladevorgangs ist ihr
    // Inhalt der von vorhin.
    if (arbeitet) return

    setSpeicherFehler(null)
    oeffnungRef.current += 1
    setEntwurf({ id: l.id, name: l.name, kontakt: l.kontakt ?? '', aktiv: l.aktiv })
  }

  function frageVorLoeschen(l: Lieferant) {
    if (arbeitet) return

    // KEINE neue Oeffnungskennung: Die Rueckfrage ist kein Formular und
    // traegt keinen Entwurf.
    setLoeschFehler(null)
    setLoeschKandidat(l)
  }

  async function speichern(ereignis: SubmitEvent) {
    ereignis.preventDefault()
    if (entwurf === null) return

    const name = entwurf.name.trim()
    // Dieselbe Bedingung sperrt unten die Schaltflaeche. Hier noch einmal,
    // weil die Eingabetaste im Feld ebenfalls abschickt.
    if (name === '') return

    const kontakt = entwurf.kontakt.trim()

    setSpeicherFehler(null)
    setSpeichert(true)
    // Ruling R79: der Stand der Oeffnungskennung BEIM ABSENDEN. Netz hinter
    // der Wache, im Browser konstruktiv unerreichbar; die Begruendung steht an
    // gehoertNochZumFormular.
    const oeffnung = oeffnungRef.current
    try {
      await speichereLieferant(client, {
        // Beim Anlegen darf der Schluessel `id` gar nicht erst im Objekt
        // stehen (Ruling R5): Das Recht ist spaltenweise vergeben, und eine
        // mitgeschickte Kennung beantwortet Postgres mit 42501.
        ...(entwurf.id === undefined ? {} : { id: entwurf.id }),
        name,
        // Leer heisst "nicht angegeben" und damit null. Eine leere
        // Zeichenkette waere ein dritter Zustand neben gefuellt und fehlend —
        // und bliebe ausserdem an der Bedingung lieferant_kontakt_laenge
        // haengen.
        kontakt: kontakt === '' ? null : kontakt,
        aktiv: entwurf.aktiv,
      })
      if (!gehoertNochZumFormular(oeffnung)) return
      setEntwurf(null)
      // Eine Wahrheit, nicht zwei: die Liste kommt vom Server zurueck, statt
      // hier von Hand nachgepflegt zu werden.
      zustand.neuLaden()
    } catch (fehler) {
      if (!gehoertNochZumFormular(oeffnung)) {
        // Kein stilles Scheitern (CLAUDE.md): Das Ergebnis gehoert zu einem
        // Formular, das nicht mehr offen ist (Ruling R79). Der Fehler wird
        // verworfen, weil kein Element mehr da ist, das ihn zeigen koennte —
        // aber nicht verschwiegen. Ein `warn` und kein `error` (Ruling R101):
        // Das Ergebnis war nicht falsch, es war nur zu spaet.
        //
        // HIER OHNE EIGENEN TESTFALL, aus demselben Grund wie in
        // Kategorien.tsx: Der Weg ist auch in jsdom unerreichbar (Ruling R89),
        // weil oeffneAendern synchron ist und die Wache bis ins finally haelt.
        // Gemessen ist die Zeile in src/pages/verwaltung/Artikel.dom.test.tsx,
        // "verwirft den FEHLER von A …".
        console.warn(
          'Speichern eines inzwischen geschlossenen Formulars ist gescheitert; Ergebnis verworfen.',
          fehler,
        )
        return
      }
      // Der Dialog bleibt offen und behaelt die Eingabe — sonst muesste alles
      // noch einmal getippt werden.
      setSpeicherFehler(zuAppError(fehler).message)
    } finally {
      // Ausserhalb des Vergleichs: `speichert` gehoert zum AUFRUF und nicht
      // zum Formular. Bliebe die Marke stehen, waere die Maske dauerhaft als
      // beschaeftigt gemeldet und ihre Wachen sperrten sie fuer immer aus.
      setSpeichert(false)
    }
  }

  async function loeschen() {
    if (loeschKandidat === null) return

    setLoeschFehler(null)
    setLoescht(true)
    // KEIN Vergleich der Oeffnungskennung, wie in Kategorien.tsx begruendet:
    // Dieser Handler fasst das Formular nicht an, und sein Fehlersatz steht
    // neben der Liste. Ihn zu verwerfen waere stilles Scheitern.
    try {
      await loescheLieferant(client, loeschKandidat.id)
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
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">Geschäfte</h2>
          {/* Ruling R63/R72: beschaeftigt statt gesperrt, `|| undefined` wie
              ueberall — kein dauerhaftes aria-busy="false". `arbeitet` und nicht
              `beschaeftigt` seit Ruling R100: Das Nachladen zaehlt mit, sonst
              saehe ein Knopf frei aus, dessen Wache abfaengt. */}
          <Knopf
            betonung="haupt"
            symbol="neu"
            aria-busy={arbeitet || undefined}
            onClick={oeffneAnlegen}
          >
            Neu
          </Knopf>
        </div>
        <Seitenzweck kennung="lieferanten" />
      </div>

      {speicherFehler !== null && entwurf === null && (
        // Der Dialog ist weg, der Satz nicht: Genau dieser Kasten macht den
        // Pfad aus Ruling R30 sichtbar, auf dem ein Browser das Veto
        // uebergangen hat, waehrend das Speichern noch lief.
        <Hinweis art="fehler" titel="Das Geschäft wurde nicht gespeichert">
          <p>{speicherFehler}</p>
        </Hinweis>
      )}

      {loeschFehler !== null && (
        <Hinweis
          art="fehler"
          titel="Das Geschäft wurde nicht gelöscht"
          // Einer der drei moeglichen Saetze lautet "Diesen Lieferanten gibt
          // es nicht mehr. Bitte die Liste neu laden." — er
          // verlangt eine Handlung, die es ohne diesen Knopf am
          // Bildschirm gar nicht gaebe.
          aktionen={
            <Knopf
              symbol="erneut"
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

      {zustand.phase === 'laedt' && <Warten text="Die Geschäfte werden geladen …" />}

      {/* Ruling R85, ausgeschrieben in src/pages/Bestand.tsx — wie in der
          Kategorienmaske. */}
      {zustand.laedtNach && (
        <p role="status" className="text-text-schwach">
          Die Liste wird neu geladen …
        </p>
      )}

      {zustand.phase === 'fehler' && (
        <Hinweis
          art="fehler"
          titel="Die Geschäfte konnten nicht geladen werden"
          aktionen={
            <Knopf symbol="erneut" onClick={zustand.neuLaden}>
              Erneut versuchen
            </Knopf>
          }
        >
          {/* Der Satz des Servers unveraendert, kein eigener Wortlaut. Und
              ausdruecklich KEINE leere Tabelle daneben: Eine Stoerung darf
              nicht aussehen wie "noch nichts angelegt". */}
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length === 0 && (
        <Hinweis
          titel="Noch kein Geschäft angelegt"
          aktionen={
            <Knopf
              betonung="haupt"
              symbol="neu"
              aria-busy={arbeitet || undefined}
              onClick={oeffneAnlegen}
            >
              Geschäft anlegen
            </Knopf>
          }
        >
          <p>Geschäfte brauchen Sie erst beim Einkauf.</p>
        </Hinweis>
      )}

      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <table
          // Ruling R85, wie in der Kategorienmaske.
          aria-busy={zustand.laedtNach || undefined}
          role="table"
          className="kartenliste kompaktliste w-full border-collapse text-left"
        >
          <thead>
            <tr role="row" className="border-b border-rand">
              <th scope="col" role="columnheader" className="py-2">
                Name
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Kontakt
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Aktiv
              </th>
              <th scope="col" role="columnheader" className="py-2">
                Aktionen
              </th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.map((l) => (
              <tr role="row" key={l.id} data-offen={offen.has(l.id)} className="border-b border-rand">
                <td role="cell" data-label="Name" className="py-2">{l.name}</td>
                {/* "keine Angabe" statt einer leeren Zelle: Eine leere
                    Flaeche laesst offen, ob nichts hinterlegt ist oder etwas
                    fehlt. */}
                <td role="cell" data-label="Kontakt" className={`${l.kontakt === null ? 'unter benannt' : 'unter'} py-2`}>{l.kontakt ?? 'keine Angabe'}</td>
                <td role="cell" id={`geschaeft-${l.id}-aktiv`} data-label="Aktiv" className={`${l.aktiv ? 'mehr' : 'unter benannt'} py-2`}>{l.aktiv ? 'Ja' : 'Nein'}</td>
                <td role="cell" id={`geschaeft-${l.id}-aktionen`} data-label="Aktionen" className="py-2">
                  <Zeilenschalter
                    name={`${l.name}: Einzelheiten`}
                    offen={offen.has(l.id)}
                    steuert={`geschaeft-${l.id}-aktiv geschaeft-${l.id}-aktionen`}
                    onClick={() => klappe(l.id)}
                  />
                  {/* Gleich breit untereinander statt umbrechend
                      (Spezifikation 3.7, Handabnahme 25.11.2026). */}
                  <Zeilenaktionen>
                    {/* Der Name steht im aria-label, weil sonst jede Zeile
                        denselben Knopf "Bearbeiten" haette — am Bildschirm
                        unterscheidet die Zeile sie, fuer einen Screenreader
                        und fuer einen Test nichts. */}
                    {/* Ruling R63: ALLE Zeilen zugleich tragen die Marke,
                        damit die Liste als Ganzes als beschaeftigt gemeldet
                        wird. Seit Ruling R100 zaehlt das Nachladen mit
                        (`arbeitet`) — dann steht in der Zeile der Stand von
                        vorhin. */}
                    <Knopf
                      symbol="bearbeiten"
                      aria-label={`${l.name} bearbeiten`}
                      aria-busy={arbeitet || undefined}
                      onClick={() => oeffneAendern(l)}
                    >
                      Bearbeiten
                    </Knopf>
                    <Knopf
                      symbol="loeschen"
                      aria-label={`${l.name} löschen`}
                      aria-busy={arbeitet || undefined}
                      onClick={() => frageVorLoeschen(l)}
                    >
                      Löschen
                    </Knopf>
                  </Zeilenaktionen>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog
        offen={entwurf !== null}
        titel={entwurf?.id === undefined ? 'Geschäft anlegen' : 'Geschäft bearbeiten'}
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
              <Hinweis art="fehler" titel="Das Geschäft wurde nicht gespeichert">
                <p>{speicherFehler}</p>
              </Hinweis>
            )}

            <label className="flex flex-col gap-1">
              <span>Name</span>
              <input
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                aria-describedby={entwurf.name.trim() === '' ? nameGrundId : undefined}
                value={entwurf.name}
                onChange={(e) => setEntwurf({ ...entwurf, name: e.target.value })}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span>Kontakt</span>
              <input
                className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
                value={entwurf.kontakt}
                onChange={(e) => setEntwurf({ ...entwurf, kontakt: e.target.value })}
              />
            </label>

            <label className="flex min-h-touch items-center gap-2">
              <input
                type="checkbox"
                // Ohne `accent-color` zeichnet das Betriebssystem sein eigenes
                // Blau — auf einem iPhone der einzige blaue Fleck in einer
                // sonst warm gehaltenen Maske (Befund T3, 09.09.2026).
                className="accent-primaer"
                checked={entwurf.aktiv}
                onChange={(e) => setEntwurf({ ...entwurf, aktiv: e.target.checked })}
              />
              <span>Aktiv</span>
            </label>

            {/* Der Grund fuer den grauen Knopf (Spez 3.105). Kein role="alert":
                Er ist kein Fehler. */}
            {entwurf.name.trim() === '' && (
              <p id={nameGrundId} className="text-sm text-text-schwach">
                Bitte einen Namen eintragen.
              </p>
            )}
            {/* Zwei gleiche Rasterspalten wie im Bonbereich der Kasse
                (Spezifikation 3.7), „Abbrechen“ links wie in jedem Dialog
                (3.104). */}
            <div className="grid grid-cols-paar gap-2">
              {/* type="button": ohne das schickt ein Knopf im <form> ab. */}
              <Knopf
                type="button"
                symbol="abbrechen"
                disabled={speichert}
                onClick={() => {
                  setSpeicherFehler(null)
                  setEntwurf(null)
                }}
              >
                Abbrechen
              </Knopf>
              <Knopf
                type="submit"
                betonung="haupt"
                symbol="speichern"
                disabled={entwurf.name.trim() === '' || speichert}
              >
                Speichern
              </Knopf>
            </div>
          </form>
        )}
      </Dialog>

      {/* Die gemeinsame Rueckfrage (Spezifikation 3.7), wie in
          Kategorien.tsx: „Abbrechen“ zuerst, ein Satz zur Folge, roter Knopf. */}
      <Rueckfrage
        offen={loeschKandidat !== null}
        titel={
          loeschKandidat === null ? '' : `Geschäft „${loeschKandidat.name}“ wirklich löschen?`
        }
        folge={<p>Das Geschäft verschwindet aus der Liste und aus der Auswahl beim Einkauf.</p>}
        endgueltig
        gefahr
        bestaetigen={{ text: 'Löschen', symbol: 'loeschen' }}
        // Ruling R30, Begruendung ausgeschrieben in Kategorien.tsx: Solange
        // geloescht wird (`laeuft`), legt der Dialog gegen Escape sein Veto
        // ein und „Abbrechen“ ist gesperrt — sonst schloesse ein Abbruch im
        // Flug nur die Rueckfrage, waehrend der Aufruf weiterliefe. Fuer den
        // Fall, dass ein Browser das Veto uebergeht, faengt der Kasten auf
        // der Seite den Satz auf.
        laeuft={loescht}
        onBestaetigen={() => void loeschen()}
        onAbbrechen={() => setLoeschKandidat(null)}
      />
    </div>
  )
}
