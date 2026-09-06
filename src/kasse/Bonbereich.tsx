import { useId, useState } from 'react'
import type { Ref } from 'react'
import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Ganzzahlfeld } from '../components/Ganzzahlfeld'
import { Knopf } from '../components/Knopf'
import { anzeigename, summeCent } from './bonReducer'
import { leseMenge, pruefe } from './menge'
import { LEERER_BON_SATZ, VERWERFEN_TITEL, verwerfenRueckfrageSatz } from './saetze'
import type { Bon } from './typen'

/**
 * Der Bon-Bereich: Zeilen mit Mengenknoepfen und Ganzzahlfeld, Summe,
 * „Verwerfen“ mit Rueckfrage, „Kassieren“. Die Statusregion darueber gehoert
 * der SEITE — dieser Baustein wird mit key={bon.id} neu gebaut, und ein
 * Baustein, der mit seinem Text entsteht, waere die Live-Region, die ihre
 * Ansage verschluckt (Ruling R37).
 *
 * MENGENFELD (Ruling R146): Ganzzahlfeld braucht je Feld Rohtext und Satz.
 * Beide leben hier je artikelId; ein nicht angefasstes Feld zeigt
 * String(position.menge). Beim Tippen wird ein lesbarer Wert im Bereich SOFORT
 * an die Seite gegeben; beim Verlassen prueft `pruefe` (src/kasse/menge.ts),
 * der Rohtext bleibt stehen, die Menge im Bon bleibt, wie sie war. „−“, „+“
 * und „Entfernen“ loeschen den Eintrag der Zeile; Eintraege ohne Position im
 * Bon wirft der Angleich beim Rendern unten weg. Kein Formularelement um die
 * Zeilen: Enter im Mengenfeld sendet damit nichts ab.
 *
 * KEIN disabled AN KNOEPFEN (Ruling R46/R84/R87): „Kassieren“ und „Verwerfen“
 * bleiben bei leerem Bon und bei Sperre im Baum mit aria-disabled, damit der
 * Fokus nach dem Buchen auf „Kassieren“ zurueckkehren kann (R14). Felder
 * dagegen werden disabled (R48/R86).
 */

/**
 * Die Eintraege, deren Schluessel `behalten` bejaht — und bei unveraendertem
 * Bestand das UEBERGEBENE Objekt zurueck.
 *
 * Die Identitaet ist kein Schoenheitsfehler: Der Angleich unten laeuft bei
 * jeder echten Bonaenderung, also bei jedem Antippen einer Kachel — und in
 * aller Regel faellt dabei nichts weg. React vergleicht Zustaende mit
 * Object.is; ein jedes Mal neu gebautes, gleich befuelltes Objekt gaebe zwei
 * geaenderte Zustaende aus, wo es keine Aenderung gab.
 */
function behalte<T>(
  alt: Record<string, T>,
  behalten: (schluessel: string) => boolean,
): Record<string, T> {
  const eintraege = Object.entries(alt)
  if (eintraege.every(([schluessel]) => behalten(schluessel))) return alt

  const neu: Record<string, T> = {}
  for (const [schluessel, wert] of eintraege) {
    if (behalten(schluessel)) neu[schluessel] = wert
  }
  return neu
}

export function Bonbereich({
  bon,
  gesperrt,
  kassierenSperrgrund,
  kassierenRef,
  onErhoehen,
  onVerringern,
  onEntfernen,
  onMengeSetzen,
  onKassieren,
  onVerwerfen,
}: {
  bon: Bon
  gesperrt: boolean
  /** null heisst: nichts haelt „Kassieren“ auf. Sonst der Satz, der darunter steht. */
  kassierenSperrgrund: string | null
  kassierenRef: Ref<HTMLButtonElement>
  onErhoehen: (artikelId: string) => void
  onVerringern: (artikelId: string) => void
  onEntfernen: (artikelId: string) => void
  onMengeSetzen: (artikelId: string, menge: number) => void
  onKassieren: () => void
  onVerwerfen: () => void
}) {
  const [mengenText, setMengenText] = useState<Record<string, string>>({})
  const [mengenFehler, setMengenFehler] = useState<Record<string, string | null>>({})
  const [rueckfrageOffen, setRueckfrageOffen] = useState(false)
  const sperrgrundId = useId()

  const leer = bon.positionen.length === 0
  const knoepfeGesperrt = leer || gesperrt
  const kassierenGesperrt = knoepfeGesperrt || kassierenSperrgrund !== null

  // Ruling R146: Eintraege ohne Position im Bon fallen weg — nach abgleichen
  // oder neubepreisen der Seite zeigte ein wieder angetippter Artikel sonst
  // den alten Rohtext.
  //
  // ANGEPASST BEIM RENDERN und nicht in einem Effekt, wie schon in
  // Artikel.tsx und Shell.tsx: React nennt das „adjusting state when props
  // change“ und faehrt es noch VOR dem Malen zu Ende, waehrend ein Effekt
  // erst ein zweites Rendern anstiesse — ein Bild lang stuende der Rohtext
  // eines Artikels da, der gar nicht mehr im Bon ist (Regel
  // react(set-state-in-effect)).
  //
  // Verglichen wird die REFERENZ des Positionsfeldes: Die Seite dispatcht nur
  // bei echten Aenderungen ein neues Array, bei blossem Neurendern mit
  // demselben Bon geschieht hier also nichts. Schleifenfrei ist es, weil die
  // Zuweisung darunter genau diesen Vergleich beim naechsten Durchlauf
  // scheitern laesst.
  const [letztePositionen, setLetztePositionen] = useState(bon.positionen)
  if (bon.positionen !== letztePositionen) {
    setLetztePositionen(bon.positionen)
    const ids = new Set(bon.positionen.map((p) => p.artikelId))
    setMengenText((alt) => behalte(alt, (id) => ids.has(id)))
    setMengenFehler((alt) => behalte(alt, (id) => ids.has(id)))
  }

  function loescheEintrag(artikelId: string) {
    setMengenText((alt) => behalte(alt, (id) => id !== artikelId))
    setMengenFehler((alt) => behalte(alt, (id) => id !== artikelId))
  }

  function zeilenknopf(artikelId: string, handler: (artikelId: string) => void) {
    return () => {
      if (gesperrt) return
      loescheEintrag(artikelId)
      handler(artikelId)
    }
  }

  return (
    <section aria-label="Offener Bon" className="flex min-h-0 flex-1 flex-col gap-3">
      {leer ? (
        <p className="text-text-schwach">{LEERER_BON_SATZ}</p>
      ) : (
        <ul className="flex min-h-0 flex-col overflow-y-auto">
          {bon.positionen.map((p) => {
            const name = anzeigename(p)
            return (
              <li key={p.artikelId} className="flex flex-col gap-2 border-b border-rand py-2">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{name}</span>
                  <Betrag cent={p.menge * p.einzelpreisCent} />
                </div>
                <div className="text-sm text-text-schwach">
                  {p.menge} × <Betrag cent={p.einzelpreisCent} />
                </div>
                <div className="flex items-end gap-2">
                  <Knopf
                    aria-label={`${name}, eine weniger`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onVerringern)}
                  >
                    −
                  </Knopf>
                  <Ganzzahlfeld
                    beschriftung="Menge"
                    wert={mengenText[p.artikelId] ?? String(p.menge)}
                    fehler={mengenFehler[p.artikelId] ?? null}
                    disabled={gesperrt}
                    onWert={(text) => {
                      setMengenText((alt) => ({ ...alt, [p.artikelId]: text }))
                      const menge = leseMenge(text)
                      if (menge !== null) onMengeSetzen(p.artikelId, menge)
                    }}
                    onFehler={(satz) => {
                      setMengenFehler((alt) => ({ ...alt, [p.artikelId]: satz }))
                    }}
                    pruefe={pruefe}
                  />
                  <Knopf
                    aria-label={`${name}, eine mehr`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse min-w-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onErhoehen)}
                  >
                    +
                  </Knopf>
                  <Knopf
                    aria-label={`${name}, entfernen`}
                    aria-disabled={gesperrt || undefined}
                    className="min-h-touch-kasse touch-manipulation"
                    onClick={zeilenknopf(p.artikelId, onEntfernen)}
                  >
                    Entfernen
                  </Knopf>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <p className="flex justify-between text-bon font-semibold">
        <span>Summe</span>
        <Betrag cent={summeCent(bon)} />
      </p>

      {kassierenSperrgrund !== null && (
        // role="status" per aria-describedby (Ruling R40): Der Grund kann im
        // Ruhezustand stehen, ein alert unterbraeche bei jedem Nachladen.
        <p id={sperrgrundId} role="status" className="text-sm text-text-schwach">
          {kassierenSperrgrund}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Knopf
          aria-disabled={knoepfeGesperrt || undefined}
          className="min-h-touch-kasse"
          onClick={() => {
            if (knoepfeGesperrt) return
            setRueckfrageOffen(true)
          }}
        >
          Verwerfen
        </Knopf>
        <Knopf
          ref={kassierenRef}
          betonung="haupt"
          aria-disabled={kassierenGesperrt || undefined}
          aria-describedby={kassierenSperrgrund === null ? undefined : sperrgrundId}
          className="min-h-touch-kasse flex-1"
          onClick={() => {
            if (kassierenGesperrt) return
            onKassieren()
          }}
        >
          Kassieren
        </Knopf>
      </div>

      <Dialog
        offen={rueckfrageOffen}
        titel={VERWERFEN_TITEL}
        onSchliessen={() => {
          setRueckfrageOffen(false)
        }}
      >
        <p>{verwerfenRueckfrageSatz(bon.positionen.length)}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* „Ja, verwerfen“ wie „Endgueltig loeschen“ in der Artikelmaske:
              jeder Knopfname steht im Baum genau einmal. */}
          <Knopf
            betonung="haupt"
            className="min-h-touch-kasse"
            onClick={() => {
              setRueckfrageOffen(false)
              onVerwerfen()
            }}
          >
            Ja, verwerfen
          </Knopf>
          <Knopf
            className="min-h-touch-kasse"
            onClick={() => {
              setRueckfrageOffen(false)
            }}
          >
            Zurück
          </Knopf>
        </div>
      </Dialog>
    </section>
  )
}
