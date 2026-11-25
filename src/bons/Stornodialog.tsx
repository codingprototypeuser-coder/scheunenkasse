import type { ReactElement } from 'react'

import { Betrag } from '../components/Betrag'
import { Dialog } from '../components/Dialog'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { ENDGUELTIG_SATZ } from '../components/Rueckfrage'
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
  wiederholtImDialog,
  beiBestaetigen,
  beiErneutSenden,
  beiSchliessen,
}: {
  vorgang: Stornovorgang | null
  versuch: Stornoversuch
  /**
   * Ob der laufende Versuch von HIER angestossen wurde, also vom Knopf
   * „Storno erneut senden". Die Seite setzt es (Ruling R154, Vorbild
   * `src/kasse/Bezahlen.tsx:46-51`); der Dialog entscheidet daran nur, ob
   * dieser Knopf waehrend `laeuft` stehen bleibt. Der Zustand des Versuchs
   * bleibt unberuehrt — `Stornoversuch` traegt kein neues Feld.
   */
  wiederholtImDialog: boolean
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

        {/* BEIDE KAESTEN LASSEN `dringend` AUF SEINER VORGABE (Endabnahme F1).
            Die Hausregel „Kaesten DARIN tragen dringend={false}" (R148 c) gilt
            fuer Kaesten IN einer benannten Live-Region — dort doppelte ein
            zweites role="alert" die Ansage. Hier steht keine daneben: Die zwei
            Regionen der Seite (Bons.tsx:560-566) liegen ausserhalb des modalen
            Dialogs und sind inert, solange er offen ist. Mit dringend={false}
            und ohne `hoeflich` bekaeme der Kasten GAR KEINE Rolle, und Weg 2
            wie Weg 4 endeten am Screenreader im Schweigen. Derselbe Fall,
            dieselbe Antwort: src/kasse/Bezahlen.tsx:208,238. */}
        {versuch.status === 'ohneAntwort' && (
          <Hinweis art="fehler" titel={OHNE_ANTWORT_TITEL}>
            <p>{OHNE_ANTWORT_SATZ}</p>
          </Hinweis>
        )}

        {versuch.status === 'abgelehnt' && (
          <Hinweis art="fehler" titel={ABGELEHNT_TITEL}>
            {/* Der Serversatz UNVERAENDERT (Ruling R25). */}
            <p>{versuch.satz}</p>
          </Hinweis>
        )}

        {/* Eine Ruecknahme bucht einen Gegenbon; der laesst sich nicht
            wieder entfernen (Spezifikation 3.7). Steht in jedem Zustand,
            auch vor „Rücknahme erneut senden“. */}
        <p>{ENDGUELTIG_SATZ}</p>

        {versuch.status === 'ohneAntwort' || (laeuft && wiederholtImDialog) ? null : <p>{BARGELD_FRAGE}</p>}

        {/* „ZURUECK“ STEHT ZUERST (Spezifikation 3.7): showModal() fokussiert
            den ersten Knopf im Dialog, vorher war das „Ja, … zurückgegeben“,
            und ein Enter direkt nach dem Tipp in der Liste nahm den Bon
            zurueck. EIN Knoten vor der Verzweigung und nicht je Zweig: Sonst
            baute React ihn beim Wechsel `laeuft` → `ohneAntwort` neu, und ein
            Fokus darauf ginge verloren. */}
        <Knopf
          symbol="zurueck"
          aria-busy={laeuft || undefined}
          onClick={() => {
            if (laeuft) return
            beiSchliessen()
          }}
        >
          {ZURUECK}
        </Knopf>

        {/* RULING R154: auch waehrend `laeuft`, wenn die Wiederholung von HIER
            kam — sonst verschwindet der eben gedrueckte Knopf aus dem modalen
            Dialog und der Fokus faellt. Dieselbe Form wie
            src/kasse/Bezahlen.tsx:204-207.

            WAS SIE NICHT DECKT (Endabnahme F8, zweite Haelfte): den Weg
            hinein, `laeuft` → `ohneAntwort`. Dort verschwindet der eben
            getippte Ja-Knopf, weil `ohneAntwort` kein Uebergang ist, sondern
            der Ruhezustand dieses Zweiges — keine Bedingung ueber `versuch`
            haelt ihn darueber hinaus. Bezahlen hatte diese Haelfte nie: Sein
            „Buchen" steht unbedingt im Baum. Die Fokusfalle des Dialogs faengt
            den Fall ab; siehe Bericht.

            Die beiden Antwortknoepfe tragen KEIN Symbol: Sie sind die Antwort
            auf die Geldfrage und stehen in keiner Zeile der Symboltabelle. */}
        {versuch.status === 'ohneAntwort' || (laeuft && wiederholtImDialog) ? (
          <Knopf
            betonung="haupt"
            symbol="erneut"
            aria-busy={laeuft || undefined}
            onClick={() => {
              if (laeuft) return
              beiErneutSenden()
            }}
          >
            {ERNEUT_SENDEN}
          </Knopf>
        ) : (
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
        )}
      </div>
    </Dialog>
  )
}
