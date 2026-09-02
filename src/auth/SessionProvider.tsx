import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { ladeNutzerProfil } from '../data/nutzerProfil'
import { zuAppError } from '../lib/errors'
import { leiteAuthPhaseAb } from './authZustand'
import type { ProfilStand, Sitzungsstand } from './authZustand'
import { anmeldeFehler } from './anmeldeFehler'
import { SitzungKontext } from './sitzungKontext'
import type { Sitzung } from './sitzungKontext'

/**
 * Haelt den Sitzungszustand und loest die beiden Effekte aus, die es braucht.
 * Die Entscheidung, WAS daraus folgt, faellt in leiteAuthPhaseAb — dort als
 * reine Funktion pruefbar.
 */

/** Was der Provider von der Sitzung tatsaechlich braucht. */
interface Angemeldet {
  nutzerId: string
  email: string | null
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [angemeldet, setAngemeldet] = useState<Angemeldet | null | undefined>(undefined)
  const [anlauf, setAnlauf] = useState(0)

  // Das Ergebnis traegt den Schluessel, zu dem es gehoert. Dadurch muss der
  // Effekt den Zustand beim Nutzerwechsel NICHT synchron auf 'laedt'
  // zuruecksetzen — das waere ein setState waehrend des Effekts und damit ein
  // zweiter Renderdurchlauf, den React zu Recht anmahnt. Stattdessen wird
  // waehrend des Renderns verglichen: Passt der Schluessel nicht, laedt es
  // eben noch.
  const [profilErgebnis, setProfilErgebnis] = useState<{
    schluessel: string
    stand: ProfilStand
  } | null>(null)

  // ---------------------------------------------------------------------
  // Effekt 1: der Auth-Kanal.
  //
  // Im Rueckruf wird NICHTS awaitet und KEIN Supabase-Aufruf abgesetzt — nur
  // Zustand gesetzt. supabase-js serialisiert Auth-Operationen ueber eine
  // interne Sperre; ein await an dieser Stelle kann den Client dauerhaft
  // verklemmen, und dann meldet sich niemand mehr an. Das Nachladen des
  // Profils gehoert deshalb in Effekt 2.
  //
  // Kein zusaetzliches getSession(): onAuthStateChange liefert die
  // wiederhergestellte Sitzung als INITIAL_SESSION nach. Zwei Quellen fuer
  // denselben Zustand waeren ein Wettlauf.
  // ---------------------------------------------------------------------
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_ereignis, sitzung) => {
      if (sitzung === null) {
        setAngemeldet(null)
        // Das Ergebnis der vorigen Sitzung muss WEG, nicht nur unbeachtet
        // bleiben. Meldet sich derselbe Nutzer erneut an, passt sein
        // Schluessel sonst wieder, und die Anwendung zeigt sofort 'bereit' —
        // mit dem alten Profil, bevor die neue Abfrage zurueck ist. Wurde er
        // zwischenzeitlich gesperrt, steht ihm fuer einen Wimpernschlag die
        // Kasse offen (F-03).
        //
        // Ein setState ist hier erlaubt: Der Rueckruf awaitet weiterhin nichts
        // und setzt keinen Supabase-Aufruf ab.
        setProfilErgebnis(null)
        return
      }

      setAngemeldet({ nutzerId: sitzung.user.id, email: sitzung.user.email ?? null })
    })

    return () => data.subscription.unsubscribe()
  }, [])

  // ---------------------------------------------------------------------
  // Effekt 2: das Profil.
  //
  // Die Abhaengigkeit ist die NUTZERKENNUNG, nicht das Sitzungsobjekt. Bei
  // jedem Token-Refresh — stuendlich — liefert supabase-js ein neues Objekt
  // mit derselben Kennung; haengt der Effekt am Objekt, laedt die Anwendung
  // jede Stunde grundlos neu und laesst die Ansicht dabei durch
  // 'profil_laedt' blinken.
  // ---------------------------------------------------------------------
  const nutzerId = angemeldet?.nutzerId ?? null

  // Der Anlauf steckt im Schluessel, damit "Erneut versuchen" die Ansicht
  // sichtbar auf 'profil_laedt' zuruecksetzt statt den alten Fehler stehen zu
  // lassen, bis die neue Antwort eintrifft.
  const schluessel = nutzerId === null ? null : `${nutzerId}#${anlauf}`

  const profilStand: ProfilStand =
    profilErgebnis !== null && profilErgebnis.schluessel === schluessel
      ? profilErgebnis.stand
      : { art: 'laedt' }

  useEffect(() => {
    if (nutzerId === null || schluessel === null) return

    ladeNutzerProfil(supabase, nutzerId)
      .then((profil) => {
        // Der Schluessel wandert mit. Eine ueberholte Antwort setzt zwar noch
        // Zustand, wird aber beim Rendern verworfen — sie kann das Profil des
        // inzwischen angemeldeten naechsten Nutzers nicht ueberschreiben.
        setProfilErgebnis({ schluessel, stand: { art: 'geladen', profil } })
      })
      .catch((fehler: unknown) => {
        // ladeNutzerProfil wirft bereits AppError; zuAppError faengt nur den
        // Fall ab, dass hier ein Programmfehler ankommt — auch der darf nicht
        // als weisse Seite enden.
        setProfilErgebnis({ schluessel, stand: { art: 'fehler', fehler: zuAppError(fehler) } })
      })
  }, [nutzerId, schluessel])

  const sitzungsstand: Sitzungsstand =
    angemeldet === undefined ? 'unbekannt' : angemeldet === null ? 'abgemeldet' : 'angemeldet'

  const phase = leiteAuthPhaseAb(sitzungsstand, profilStand)

  const anmelden = useCallback(async (email: string, passwort: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      // Getrimmt, weil Tastaturen auf Mobilgeraeten hinter der Adresse gern
      // ein Leerzeichen setzen. GoTrue vergleicht die Adresse buchstaeblich
      // und antwortet dann mit "invalid_credentials" — ein Fehler, den am
      // Tresen niemand findet.
      email: email.trim(),
      password: passwort,
    })

    // Die Sitzung setzt Effekt 1 ueber den Kanal, nicht diese Funktion.
    if (error !== null) throw anmeldeFehler(error)
  }, [])

  const abmelden = useCallback(async () => {
    await supabase.auth.signOut()
  }, [])

  const profilNeuLaden = useCallback(() => {
    setAnlauf((n) => n + 1)
  }, [])

  // Bewusst ohne useMemo: profilStand wird beim Rendern abgeleitet und ist
  // dann je Durchlauf ein neues Objekt — ein useMemo darueber koennte nie
  // greifen und taeuschte nur eine Ersparnis vor. Der Provider rendert
  // ohnehin nur bei Auth-Ereignissen neu, also ein paar Mal am Abend.
  const wert: Sitzung = {
    phase,
    // Profil und Fehler haengen bewusst an der PHASE und nicht am rohen
    // Zustand: Sonst traegt der Kontext nach dem Abmelden noch das Profil des
    // Vorgaengers, und die naechste Ansicht zeigt seinen Namen.
    profil: phase === 'bereit' && profilStand.art === 'geladen' ? profilStand.profil : null,
    email: angemeldet?.email ?? null,
    profilFehler: profilStand.art === 'fehler' ? profilStand.fehler : null,
    anmelden,
    abmelden,
    profilNeuLaden,
  }

  return <SitzungKontext.Provider value={wert}>{children}</SitzungKontext.Provider>
}
