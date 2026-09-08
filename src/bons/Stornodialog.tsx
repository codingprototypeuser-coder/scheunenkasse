import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import {
  ABGELEHNT_TITEL,
  BARGELD_FRAGE,
  DIALOG_TITEL,
  ERNEUT_SENDEN,
  JA_HINTEN,
  JA_VORNE,
  NEIN,
  OHNE_ANTWORT_SATZ,
  OHNE_ANTWORT_TITEL,
  ZURUECK,
} from './saetze'
import type { Stornoversuch, Stornovorgang } from './typen'
import { artikelZelle } from './zeilenzustand'

/**
 * Die Rueckfrage vor dem Storno (Etappe 6, F-14).
 *
 * KEINE VORAUSWAHL, und der Tipp auf einen der beiden Knoepfe IST die
 * Bestaetigung. Beide Vorgabewerte waeren gefaehrlich: "Rueckgabe" auf eine
 * Fehlbuchung erzeugt einen Schein-Fehlbetrag, "Fehlbuchung" auf eine
 * Rueckgabe einen Schein-Ueberschuss — und beides faellt erst beim Zaehlen
 * auf, wenn niemand mehr weiss, welcher Bon es war.
 *
 * `schliessbar={!laeuft}`: Escape wird abgelehnt, solange der Storno laeuft
 * (Ruling R30), damit sein Ergebnis in DIESEM Dialog ankommt. Das Veto ist
 * keine Garantie — der Close-Watcher kann trotzdem schliessen; was dann
 * geschieht, entscheidet die Seite (Aufgabe 9).
 */
export function Stornodialog({
  vorgang,
  versuch,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  vorgang: Stornovorgang | null
  versuch: Stornoversuch
  beiBestaetigen: (bargeldZurueck: boolean) => void
  beiErneutSenden: () => void
  beiSchliessen: () => void
}): ReactElement | null {
  if (vorgang === null) return null

  const laeuft = versuch.status === 'laeuft'
  const bon = vorgang.bon

  return (
    <Dialog offen titel={DIALOG_TITEL} schliessbar={!laeuft} onSchliessen={beiSchliessen}>
      <div className="flex flex-col gap-4">
        <p className="text-text-schwach">
          Bon {bon.nummer}/{bon.jahr}
        </p>
        <p>{artikelZelle(bon.positionen)}</p>
        <p className="font-semibold">
          Summe <Betrag cent={bon.summeCent} />
        </p>

        {versuch.status === 'ohneAntwort' && (
          <Hinweis art="fehler" dringend={false} titel={OHNE_ANTWORT_TITEL}>
            <p>{OHNE_ANTWORT_SATZ}</p>
          </Hinweis>
        )}

        {versuch.status === 'abgelehnt' && (
          <Hinweis art="fehler" dringend={false} titel={ABGELEHNT_TITEL}>
            {/* Der Serversatz UNVERAENDERT (Ruling R25). */}
            <p>{versuch.satz}</p>
          </Hinweis>
        )}

        {versuch.status === 'ohneAntwort' ? (
          <Knopf
            betonung="haupt"
            aria-busy={laeuft || undefined}
            onClick={() => {
              if (laeuft) return
              beiErneutSenden()
            }}
          >
            {ERNEUT_SENDEN}
          </Knopf>
        ) : (
          <>
            <p>{BARGELD_FRAGE}</p>
            <div className="flex flex-wrap gap-3">
              <Knopf
                betonung="haupt"
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  beiBestaetigen(true)
                }}
              >
                {/* Zwei Textstuecke und <Betrag> dazwischen — ein Satz mit
                    Geldbetrag gehoert nicht in saetze.ts (Ruling R185). */}
                {JA_VORNE}
                <Betrag cent={bon.summeCent} />
                {JA_HINTEN}
              </Knopf>
              <Knopf
                betonung="haupt"
                aria-busy={laeuft || undefined}
                onClick={() => {
                  if (laeuft) return
                  beiBestaetigen(false)
                }}
              >
                {NEIN}
              </Knopf>
            </div>
          </>
        )}

        <Knopf
          aria-busy={laeuft || undefined}
          onClick={() => {
            if (laeuft) return
            beiSchliessen()
          }}
        >
          {ZURUECK}
        </Knopf>
      </div>
    </Dialog>
  )
}
