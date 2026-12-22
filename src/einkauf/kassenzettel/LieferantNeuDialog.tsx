import { useId, useState } from 'react'
import type { SubmitEvent } from 'react'
import { Dialog } from '../../components/Dialog'
import { Hinweis } from '../../components/Hinweis'
import { Knopf } from '../../components/Knopf'
import { zuAppError } from '../../lib/errors'
import type { ZettelLieferant } from './typen'

/**
 * Dialog "Lieferant neu anlegen" (E11): Fehlt der Markt, wird er hier als
 * Lieferant angelegt. Die Seite reicht den Speichern-Rueckruf herein.
 *
 * Name und Fehler leben in der inneren Komponente `Formular`. `Dialog`
 * rendert geschlossen null, die Kinder werden also bei jeder Oeffnung neu
 * eingehaengt: Jede Oeffnung beginnt mit dem aktuellen Vorschlag und ohne den
 * Fehler der vorigen. Nur `speichert` steht aussen, weil `schliessbar` es
 * braucht: Waehrend des Speicherns hat Escape kein Recht zu schliessen
 * (Ruling R30), sonst fand der Fehlersatz kein Element mehr.
 */
export function LieferantNeuDialog({
  offen,
  namensvorschlag,
  onSpeichern,
  onAngelegt,
  onAbbrechen,
}: {
  offen: boolean
  namensvorschlag: string
  onSpeichern: (name: string) => Promise<ZettelLieferant>
  onAngelegt: (l: ZettelLieferant) => void
  onAbbrechen: () => void
}) {
  const [speichert, setSpeichert] = useState(false)
  return (
    <Dialog offen={offen} titel="Geschäft neu anlegen" schliessbar={!speichert} onSchliessen={onAbbrechen}>
      <Formular
        namensvorschlag={namensvorschlag}
        speichert={speichert}
        setSpeichert={setSpeichert}
        onSpeichern={onSpeichern}
        onAngelegt={onAngelegt}
        onAbbrechen={onAbbrechen}
      />
    </Dialog>
  )
}

function Formular({
  namensvorschlag,
  speichert,
  setSpeichert,
  onSpeichern,
  onAngelegt,
  onAbbrechen,
}: {
  namensvorschlag: string
  speichert: boolean
  setSpeichert: (b: boolean) => void
  onSpeichern: (name: string) => Promise<ZettelLieferant>
  onAngelegt: (l: ZettelLieferant) => void
  onAbbrechen: () => void
}) {
  const [name, setName] = useState(namensvorschlag)
  const [fehler, setFehler] = useState<string | null>(null)
  const grundId = useId()

  const leer = name.trim() === ''
  const gesperrt = leer

  async function absenden(ereignis: SubmitEvent<HTMLFormElement>) {
    ereignis.preventDefault()
    // Dieselbe Wache wie der Sperrgrund; die Eingabetaste schickt ebenfalls ab.
    if (gesperrt || speichert) return
    setFehler(null)
    setSpeichert(true)
    try {
      onAngelegt(await onSpeichern(name.trim()))
    } catch (e) {
      setFehler(zuAppError(e).message)
    } finally {
      setSpeichert(false)
    }
  }

  return (
    <form onSubmit={(e) => void absenden(e)} className="flex flex-col gap-4" noValidate>
      {fehler !== null && (
        <Hinweis art="fehler" titel="Das Geschäft wurde nicht angelegt">
          <p>{fehler}</p>
        </Hinweis>
      )}

      <label className="flex flex-col gap-1">
        <span>Name</span>
        <input
          className="min-h-touch rounded-kachel border border-feldrand bg-flaeche px-3"
          value={name}
          disabled={speichert}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <p className="text-sm text-text-schwach">Ob je Markt ein eigenes Geschäft oder ein gemeinsames wie „Supermarkt“: beides geht.</p>

      {gesperrt && (
        <p id={grundId} role="status" className="text-sm text-text-schwach">
          Bitte einen Namen eintragen.
        </p>
      )}

      {/* Zwei gleiche Rasterspalten (N-16). aria-disabled statt disabled:
          Der Knopf bleibt fokussierbar, die Wache steht in absenden(). */}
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
          aria-describedby={gesperrt ? grundId : undefined}
        >
          Anlegen
        </Knopf>
      </div>
    </form>
  )
}
