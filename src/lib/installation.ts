import { useSyncExternalStore } from 'react'

/**
 * Das Angebot des Browsers, die Kasse als App zu installieren (Spezifikation
 * 3.61, N-17).
 *
 * Chrome meldet mit `beforeinstallprompt`, dass die Seite installierbar ist.
 * Wer `preventDefault()` ruft und das Ereignis aufhebt, kann den
 * Installationsdialog spaeter mit `prompt()` selbst oeffnen, aus einem
 * eigenen Knopf. Das Ereignis kommt unter Umstaenden, BEVOR React steht;
 * deshalb ruft `src/main.tsx` `installationAbfangen` vor dem dynamischen
 * Import der App, und die Bausteine lesen den Stand hier statt selbst zu
 * lauschen.
 *
 * `prompt()` geht je Ereignis genau einmal. Danach ist das Angebot verbraucht,
 * bis der Browser von sich aus ein neues schickt.
 */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type Installationsergebnis = 'angenommen' | 'abgelehnt' | 'fehler' | null

export interface Installationsstand {
  /** Der Browser bietet gerade an zu installieren. */
  angebot: boolean
  /** Ausgang des letzten Versuchs; null, solange keiner lief. */
  ergebnis: Installationsergebnis
  /** Die Kasse laeuft schon als installierte App. */
  alsApp: boolean
  /**
   * Der Dialog des Browsers ist offen. Der Baustein haelt Knopf und
   * Statusregion in dieser Zeit stehen, sonst verschwaende die Region und die
   * Ansage des Ergebnisses kaeme in einem neuen Element (verschluckt).
   */
  dialogOffen: boolean
}

const LEER: Installationsstand = { angebot: false, ergebnis: null, alsApp: false, dialogOffen: false }

let stand: Installationsstand = LEER
let gehaltenes: BeforeInstallPromptEvent | null = null
const abonnenten = new Set<() => void>()

// Jede Aenderung erzeugt ein neues Objekt; zwischen Aenderungen bleibt die
// Referenz gleich. Das verlangt useSyncExternalStore, sonst rendert React
// endlos.
function setzen(neu: Partial<Installationsstand>) {
  stand = { ...stand, ...neu }
  for (const rueckruf of abonnenten) rueckruf()
}

/**
 * Ob die Kasse als installierte App laeuft. Android und Desktop melden
 * `display-mode: standalone`; die Web-App auf dem iPhone meldet zusaetzlich
 * `navigator.standalone`.
 */
export function laeuftAlsApp(fenster: Window): boolean {
  const imVollbild =
    typeof fenster.matchMedia === 'function' && fenster.matchMedia('(display-mode: standalone)').matches
  return imVollbild || (fenster.navigator as Navigator & { standalone?: boolean }).standalone === true
}

/**
 * Lauscht auf das Angebot und auf `appinstalled`. Beginnt mit leerem Stand
 * und liefert die Abmeldung zurueck.
 */
export function installationAbfangen(fenster: Window): () => void {
  gehaltenes = null
  setzen({ ...LEER, alsApp: laeuftAlsApp(fenster) })

  const beiAngebot = (ereignis: Event) => {
    ereignis.preventDefault()
    gehaltenes = ereignis as BeforeInstallPromptEvent
    setzen({ angebot: true, ergebnis: null })
  }
  const beiInstalliert = () => {
    gehaltenes = null
    setzen({ angebot: false, dialogOffen: false, ergebnis: 'angenommen' })
  }

  fenster.addEventListener('beforeinstallprompt', beiAngebot)
  fenster.addEventListener('appinstalled', beiInstalliert)
  return () => {
    fenster.removeEventListener('beforeinstallprompt', beiAngebot)
    fenster.removeEventListener('appinstalled', beiInstalliert)
  }
}

export function installationsstand(): Installationsstand {
  return stand
}

export function installationAbonnieren(rueckruf: () => void): () => void {
  abonnenten.add(rueckruf)
  return () => abonnenten.delete(rueckruf)
}

/** Oeffnet den Installationsdialog des Browsers, falls er gerade anbietet. */
export async function installieren(): Promise<void> {
  const ereignis = gehaltenes
  if (ereignis === null) return
  // Sofort verbrauchen: Ein zweiter Tipp waehrend des Dialogs findet kein
  // Angebot mehr und ruft prompt() nicht ein zweites Mal.
  gehaltenes = null
  setzen({ angebot: false, dialogOffen: true })
  try {
    await ereignis.prompt()
    const { outcome } = await ereignis.userChoice
    setzen({ dialogOffen: false, ergebnis: outcome === 'accepted' ? 'angenommen' : 'abgelehnt' })
  } catch (fehler) {
    // Nicht still: Der Baustein zeigt einen Satz mit dem Weg ueber das Menue.
    console.warn('Der Installationsdialog des Browsers ging nicht auf.', fehler)
    setzen({ dialogOffen: false, ergebnis: 'fehler' })
  }
}

export function useInstallation(): Installationsstand {
  return useSyncExternalStore(installationAbonnieren, installationsstand, installationsstand)
}
