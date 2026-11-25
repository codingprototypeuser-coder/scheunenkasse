import { useEffect, useState } from 'react'
import type { AboStatus } from './useLiveBestand'

/**
 * Der Verbindungshinweis (N-05, nur die Anzeige, kein Offlinepuffer): Welche
 * Stoerung die Seite gerade ruhig melden soll, oder `null`.
 *
 * ZWEI STOERUNGEN, DIE STAERKERE GEWINNT. 'offline' (das Geraet hat kein
 * Netz) schlaegt 'nicht_live' (Netz da, aber das Abo des Live-Bestands steht
 * nicht). Auch 'verbindet' zaehlt als nicht stehend: Ein Abo, das nie bis
 * SUBSCRIBED kommt, meldet keinen Ausfall und muss trotzdem auffallen.
 *
 * ERST NACH MEHR ALS FUENF SEKUNDEN AM STUECK. Ein Tablet, das aus dem
 * Schlaf kommt, ist kurz offline und tritt dem Kanal neu bei; dafuer soll am
 * Tresen nichts aufblitzen. Die Frist haengt an EINEM Wahrheitswert
 * (gestoert ja/nein) und nicht an der Art: Wechselt die Stoerung von
 * 'offline' auf 'nicht_live' (Netz wieder da, Kanal noch nicht), laeuft sie
 * weiter, statt neu zu beginnen. Die Art wird erst beim Rendern gewaehlt.
 *
 * VERSCHWINDET VON SELBST. Sichtbar ist der Hinweis nur, solange `gestoert`
 * UND die Frist abgelaufen ist; das Ende der Stoerung nimmt ihn also im
 * selben Rendern weg. Eine neue Stoerung beginnt wieder bei null.
 *
 * Die Saetze stehen hier und nicht in den Seiten, weil beide Seiten den Satz
 * fuer 'nicht_live' teilen; lib/ ist von beiden erreichbar.
 */
export type Verbindungsstoerung = 'offline' | 'nicht_live'

/** Mehr als so lange muss eine Stoerung am Stueck dauern. */
export const HINWEIS_FRIST_MS = 5000

export function useVerbindungshinweis(
  abo: AboStatus,
  online: boolean,
): Verbindungsstoerung | null {
  const gestoert = !online || abo !== 'live'
  const [reif, setReif] = useState(false)

  useEffect(() => {
    if (!gestoert) return
    // Eine Millisekunde ueber der Frist: MEHR als fuenf Sekunden.
    const uhr = setTimeout(() => setReif(true), HINWEIS_FRIST_MS + 1)
    return () => {
      clearTimeout(uhr)
      setReif(false)
    }
  }, [gestoert])

  if (!gestoert || !reif) return null
  return online ? 'nicht_live' : 'offline'
}

const NICHT_LIVE_SATZ = 'Bestand gerade nicht live. Die Zahlen sind vom letzten Laden.'

/*
 * „Die Zahlen sind vom letzten Laden“ stimmt nur, wenn schon etwas geladen
 * IST. Waehrend der ersten Ladung oder nach einem Ladefehler stehen keine
 * Zahlen da, und die Frist laeuft trotzdem ab dem Einbau der Seite (das Abo
 * beginnt bei 'verbindet'). Deshalb fragt jeder Satz mit, ob Zahlen da sind.
 * Die Frist selbst bleibt unberuehrt: Kommen die Daten nach mehr als fuenf
 * Sekunden Stoerung, steht der Satz sofort da.
 */

/**
 * Der Satz der Kasse oder `null`. „Kein Netz. Kassieren geht erst wieder …“
 * stimmt auch ohne geladene Daten und steht deshalb immer; der Satz ueber
 * die Zahlen nur, wenn welche dastehen.
 */
export function kasseVerbindungSatz(stoerung: Verbindungsstoerung | null, zahlenDa: boolean): string | null {
  if (stoerung === 'offline') return 'Kein Netz. Kassieren geht erst wieder, wenn die Verbindung da ist.'
  if (stoerung === 'nicht_live' && zahlenDa) return NICHT_LIVE_SATZ
  return null
}

/** Der Satz der Seite „Bestand“ oder `null`; beide reden von den Zahlen. */
export function bestandVerbindungSatz(stoerung: Verbindungsstoerung | null, zahlenDa: boolean): string | null {
  if (!zahlenDa) return null
  if (stoerung === 'offline') return 'Kein Netz. Die Zahlen sind vom letzten Laden.'
  if (stoerung === 'nicht_live') return NICHT_LIVE_SATZ
  return null
}
