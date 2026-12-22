import { useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { weiterMitEingabetaste } from '../../components/eingabetaste'
import { Ganzzahlfeld } from '../../components/Ganzzahlfeld'
import { Geldfeld } from '../../components/Geldfeld'
import { GELD_SATZ, leseGeldfeld } from '../../components/geldwert'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { Pfeilsymbol } from '../../components/Pfeilsymbol'
import { Warten } from '../../components/Warten'
import { zuAppError } from '../../lib/errors'
import { leseZahlenfeld, satzZumZahlenfeld } from '../../lib/ganzzahl'
import { neueKennung } from '../../lib/kennung'
import type { GetraenkNeuEingabe, ZettelGetraenk, ZettelKategorie } from './typen'

type Vorschlag = { bezeichnung: string; groesse: string | null; flaschenJeKasten: number | null }

interface Props {
  vorschlag: Vorschlag
  alsKasten: boolean
  kategorien: readonly ZettelKategorie[] | null
  kategorienFehler: string | null
  getraenke: readonly ZettelGetraenk[]
  onSpeichern: (e: GetraenkNeuEingabe) => Promise<ZettelGetraenk>
  onAngelegt: (g: ZettelGetraenk) => void
  onNehmen: (artikelId: string) => void
  onAbbrechen: () => void
}

const KASTEN_SATZ = 'Bitte die Flaschen je Kasten oder Karton eintragen.'

/**
 * Dialog "Getraenk neu anlegen" (E4): Ein Getraenk vom Zettel, das es noch
 * nicht gibt, wird direkt aus der Zeile angelegt. Die Seite reicht den
 * Speichern-Rueckruf herein; src/einkauf/kassenzettel/ importiert data/ nie.
 *
 * KENNUNG, FELDER UND FEHLER JE OEFFNUNG: Sie leben in `Formular`. `Dialog`
 * rendert geschlossen null, die Kinder werden bei jeder Oeffnung neu
 * eingehaengt. Das ist keine Schoenheit: `artikel_speichern` legt mit
 * `on conflict (id) do update` an. Haelte die aeussere Komponente die Kennung
 * und bliebe eingehaengt, ueberschriebe ein zweites "Neu anlegen" das erste
 * Getraenk still. Innerhalb EINER Oeffnung bleibt die Kennung bei jedem
 * Wiederholungsklick gleich, und ein Wiederholungsklick legt kein zweites
 * Getraenk an.
 *
 * Nur `speichert` steht aussen, weil `schliessbar` es braucht: Waehrend des
 * Speicherns hat Escape kein Recht zu schliessen (Ruling R30).
 */
export function GetraenkNeuDialog({ offen, ...props }: Props & { offen: boolean }) {
  const [speichert, setSpeichert] = useState(false)
  return (
    <Dialog offen={offen} titel="Getränk neu anlegen" schliessbar={!speichert} onSchliessen={props.onAbbrechen}>
      <Formular {...props} speichert={speichert} setSpeichert={setSpeichert} />
    </Dialog>
  )
}

/** Name und Groesse getrimmt und kleingeschrieben, wie der Namensvergleich im Haus. */
const schluessel = (bezeichnung: string, groesse: string | null) =>
  `${bezeichnung.trim().toLocaleLowerCase('de-DE')}|${(groesse ?? '').trim().toLocaleLowerCase('de-DE')}`

function Formular({
  vorschlag,
  alsKasten,
  kategorien,
  kategorienFehler,
  getraenke,
  onSpeichern,
  onAngelegt,
  onNehmen,
  onAbbrechen,
  speichert,
  setSpeichert,
}: Props & { speichert: boolean; setSpeichert: (b: boolean) => void }) {
  const [id] = useState(() => neueKennung())
  const [name, setName] = useState(vorschlag.bezeichnung)
  const [groesse, setGroesse] = useState(vorschlag.groesse ?? '')
  const [kategorieId, setKategorieId] = useState('')
  const [flaschen, setFlaschen] = useState(() =>
    vorschlag.flaschenJeKasten !== null ? String(vorschlag.flaschenJeKasten) : alsKasten ? '' : '1',
  )
  const [flaschenFehler, setFlaschenFehler] = useState<string | null>(null)
  const [preis, setPreis] = useState('')
  const [preisFehler, setPreisFehler] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const grundId = useId()
  const gleichId = useId()

  const aktiveGruppen = (kategorien ?? []).filter((k) => k.aktiv)

  // Dieselbe Regel im Feld (beim Verlassen) und im Sperrgrund: Stuenden hier
  // zwei Regeln, zeigte das Feld einen anderen Befund als der Knopf.
  const flaschenSatz = (t: string): string | null =>
    alsKasten && t.trim() === '' ? KASTEN_SATZ : satzZumZahlenfeld(t, 1, 1)
  const gebinde = leseZahlenfeld(flaschen, 1, 1)
  const geld = leseGeldfeld(preis)

  const gleiches = getraenke.find((g) => schluessel(g.bezeichnung, g.groesse) === schluessel(name, groesse))

  const gruende: string[] = []
  if (name.trim() === '') gruende.push('Bitte einen Namen eintragen.')
  if (kategorieId === '') gruende.push('Bitte eine Gruppe wählen.')
  const fl = flaschenSatz(flaschen)
  if (fl !== null) gruende.push(fl)
  if (!geld.ok) gruende.push(GELD_SATZ)
  const gesperrt = gruende.length > 0 || gleiches !== undefined

  async function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    // Dieselbe Bedingung sperrt den Knopf; die Eingabetaste schickt ebenfalls ab.
    if (gesperrt || speichert || !gebinde.ok || !geld.ok) return
    setFehler(null)
    setSpeichert(true)
    try {
      const angelegt = await onSpeichern({
        id,
        bezeichnung: name.trim(),
        groesse: groesse.trim() === '' ? null : groesse.trim(),
        kategorieId,
        gebindeGroesse: gebinde.wert,
        preisCent: geld.cent,
      })
      onAngelegt(angelegt)
    } catch (e) {
      setFehler(zuAppError(e).message)
    } finally {
      setSpeichert(false)
    }
  }

  return (
    // Enter springt von Textfeld zu Textfeld und schickt erst am Verkaufspreis
    // ab; dort entscheidet die Wache in absenden() (Spez 3.50).
    <form onSubmit={(e) => void absenden(e)} onKeyDown={weiterMitEingabetaste} className="flex flex-col gap-4" noValidate>
      {fehler !== null && (
        <Hinweis art="fehler" titel="Das Getränk wurde nicht angelegt">
          <p>{fehler}</p>
        </Hinweis>
      )}

      <label className="flex flex-col gap-1">
        <span>Name</span>
        <input
          className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
          enterKeyHint="next"
          value={name}
          disabled={speichert}
          onChange={(e) => setName(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span>Größe</span>
        <input
          className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
          enterKeyHint="next"
          value={groesse}
          disabled={speichert}
          onChange={(e) => setGroesse(e.target.value)}
        />
      </label>

      {kategorienFehler !== null ? (
        <Hinweis art="fehler" titel="Gruppen nicht geladen">
          <p>{kategorienFehler}</p>
        </Hinweis>
      ) : kategorien === null ? (
        <Warten text="Die Gruppen werden geladen …" />
      ) : aktiveGruppen.length === 0 ? (
        <p className="text-sm text-text-schwach">Es gibt keine aktive Gruppe. Unter „Gruppen“ lässt sich eine anlegen.</p>
      ) : (
        <label className="flex flex-col gap-1">
          <span>Gruppe</span>
          {/* `appearance-none` + eigenes Pfeilsymbol: iOS Safari haelt sich bei
              select sonst an eine eigene, kleinere Hoehe als `min-h-touch`. */}
          <div className="relative">
            <select
              className="min-h-touch w-full appearance-none rounded-kachel border border-feldrand bg-flaeche px-3 pr-9"
              value={kategorieId}
              disabled={speichert}
              onChange={(e) => setKategorieId(e.target.value)}
            >
              <option value="">bitte wählen</option>
              {aktiveGruppen.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.bezeichnung}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-text-schwach">
              <Pfeilsymbol offen={false} />
            </span>
          </div>
        </label>
      )}

      <Ganzzahlfeld
        beschriftung="Flaschen je Kasten oder Karton"
        enterKeyHint="next"
        wert={flaschen}
        fehler={flaschenFehler}
        disabled={speichert}
        onWert={setFlaschen}
        onFehler={setFlaschenFehler}
        pruefe={flaschenSatz}
      />

      <Geldfeld
        beschriftung="Verkaufspreis"
        enterKeyHint="go"
        wert={preis}
        fehler={preisFehler}
        disabled={speichert}
        onWert={setPreis}
        onFehler={setPreisFehler}
      >
        <p className="text-sm text-text-schwach">
          Ohne Verkaufspreis steht das Getränk an der Kasse gesperrt, bis ein Preis eingetragen ist.
        </p>
      </Geldfeld>

      {gleiches !== undefined && (
        <div id={gleichId} role="status" className="flex flex-col gap-2 text-sm">
          {gleiches.aktiv ? (
            <>
              <p>Ein Getränk mit diesem Namen gibt es schon.</p>
              <Knopf type="button" onClick={() => onNehmen(gleiches.id)}>
                Dieses Getränk nehmen
              </Knopf>
            </>
          ) : (
            // Keine Reaktivierung im Dialog: artikel_speichern setzte dabei
            // den Einkaufspreis auf null.
            <p>
              Ein Getränk mit diesem Namen gibt es schon, es ist aber nicht aktiv. Unter „Getränke“ lässt es sich wieder aktivieren.
            </p>
          )}
        </div>
      )}

      {gruende.length > 0 && (
        <p id={grundId} role="status" className="text-sm text-text-schwach">
          {gruende.map((g) => (
            <span key={g} className="block">
              {g}
            </span>
          ))}
        </p>
      )}

      {/* Zwei gleiche Rasterspalten (N-16). aria-disabled statt disabled: Der
          Knopf bleibt fokussierbar, die Wache steht in absenden(). */}
      <div className="grid grid-cols-paar gap-2">
        <Knopf type="button" symbol="abbrechen" disabled={speichert} onClick={onAbbrechen}>
          Abbrechen
        </Knopf>
        <Knopf
          type="submit"
          betonung="haupt"
          symbol="speichern"
          aria-disabled={gesperrt || undefined}
          aria-busy={speichert || undefined}
          aria-describedby={gruende.length > 0 ? grundId : gleiches !== undefined ? gleichId : undefined}
        >
          Anlegen
        </Knopf>
      </div>
    </form>
  )
}
