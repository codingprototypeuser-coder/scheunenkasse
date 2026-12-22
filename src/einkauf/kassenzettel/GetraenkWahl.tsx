import { useId, useState } from 'react'
import { Dialog } from '../../components/Dialog'
import { Knopf } from '../../components/Knopf'
import { artikelName } from '../../lib/artikelname'
import { Getraenkename } from '../../components/Getraenkename'
import { enthaeltAlle, suchwoerter } from '../../lib/suche'
import { getraenkVorschlaege, suchwortAusZeile } from './zuordnung'
import type { ZettelGetraenk } from './typen'

/**
 * Dialog "Getraenk waehlen": Vorschlaege nach Aehnlichkeit oben, darunter die
 * Suche ueber alle AKTIVEN Getraenke. "Neu anlegen" steht immer da (N-15): Der
 * Leerzustand wiederholt den Weg nur, er traegt ihn nie allein.
 *
 * Suchtext und Abschnitte leben in einer inneren Komponente. `Dialog` rendert
 * geschlossen null, die Kinder werden also bei jeder Oeffnung neu eingehaengt,
 * und jede Oeffnung beginnt mit demselben Anfangswert: seit Spez 3.42 dem
 * ersten Wort der Zeile, wenn es ein aktives Getraenk findet
 * (suchwortAusZeile), sonst leer. Mit Suchtext stehen die Vorschlaege nicht
 * da; die gefilterte Liste ersetzt sie.
 */
export function GetraenkWahl({
  offen,
  zetteltext,
  getraenke,
  onWaehlen,
  onNeu,
  onAbbrechen,
}: {
  offen: boolean
  zetteltext: string
  getraenke: readonly ZettelGetraenk[]
  onWaehlen: (artikelId: string) => void
  onNeu: () => void
  onAbbrechen: () => void
}) {
  return (
    <Dialog offen={offen} titel="Getränk wählen" onSchliessen={onAbbrechen}>
      <Inhalt zetteltext={zetteltext} getraenke={getraenke} onWaehlen={onWaehlen} onNeu={onNeu} onAbbrechen={onAbbrechen} />
    </Dialog>
  )
}

function Inhalt({
  zetteltext,
  getraenke,
  onWaehlen,
  onNeu,
  onAbbrechen,
}: {
  zetteltext: string
  getraenke: readonly ZettelGetraenk[]
  onWaehlen: (artikelId: string) => void
  onNeu: () => void
  onAbbrechen: () => void
}) {
  const [suche, setSuche] = useState(() => suchwortAusZeile(zetteltext, getraenke))
  const vorschlagId = useId()
  const alleId = useId()

  const woerter = suchwoerter(suche)
  const aktive = getraenke.filter((g) => g.aktiv)
  const treffer = aktive
    .filter((g) => enthaeltAlle(artikelName(g.bezeichnung, g.groesse), woerter))
    .sort((a, b) => artikelName(a.bezeichnung, a.groesse).localeCompare(artikelName(b.bezeichnung, b.groesse), 'de'))
  const vorschlaege = woerter.length === 0 ? getraenkVorschlaege(zetteltext, getraenke) : []

  const wahlKnopf = (g: ZettelGetraenk) => (
    <li key={g.id}>
      <Knopf type="button" className="w-full justify-start text-left" onClick={() => onWaehlen(g.id)}>
        <Getraenkename bezeichnung={g.bezeichnung} groesse={g.groesse} />
      </Knopf>
    </li>
  )

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text-schwach">Gelesen: {zetteltext}</p>
      <Knopf type="button" symbol="neu" onClick={onNeu}>
        Neu anlegen
      </Knopf>
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Suchen</span>
        <input
          type="search"
          autoComplete="off"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          className="min-h-touch-kasse w-full rounded-kachel border border-feldrand bg-flaeche px-3"
        />
      </label>
      {vorschlaege.length > 0 && (
        <section aria-labelledby={vorschlagId} className="flex flex-col gap-2">
          <h3 id={vorschlagId} className="text-sm font-semibold">
            Vorschläge
          </h3>
          <ul className="flex flex-col gap-2">{vorschlaege.map(wahlKnopf)}</ul>
        </section>
      )}
      <section aria-labelledby={alleId} className="flex flex-col gap-2">
        <h3 id={alleId} className="text-sm font-semibold">
          Alle Getränke
        </h3>
        {treffer.length > 0 ? (
          <ul className="flex flex-col gap-2">{treffer.map(wahlKnopf)}</ul>
        ) : (
          <p>
            {aktive.length === 0
              ? 'Es gibt noch kein aktives Getränk. Mit „Neu anlegen“ lässt es sich anlegen.'
              : `Kein aktives Getränk passt zu „${suche.trim()}“. Mit „Neu anlegen“ lässt es sich anlegen.`}
          </p>
        )}
      </section>
      <Knopf type="button" symbol="abbrechen" onClick={onAbbrechen}>
        Abbrechen
      </Knopf>
    </div>
  )
}
