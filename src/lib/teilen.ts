/**
 * Text (und Dateien) ueber das Teilen-Fenster des Geraets weitergeben, mit
 * zwei Rueckfaellen: Kopieren, dann Zeigen. Vorhaben 6, „Teilen"-Knopf.
 *
 * NUTZERGESTE: `navigator.share` muss synchron aus dem Klick kommen, sonst
 * verfaellt die Geste auf iOS. Deshalb baut `teilen` die File-Objekte
 * synchron und ruft `share` als allererste asynchrone Operation; Texte und
 * Dateiinhalte liefert der Aufrufer fertig, vor dem Klick.
 *
 * FEHLERARTEN nach `error.name`, nicht nach `instanceof DOMException`: So
 * greift die Pruefung auch bei einfachen Error-Attrappen. `AbortError` heisst
 * „der Nutzer hat das Fenster geschlossen" und ist keine Stoerung. Jeder
 * andere Fehler (NotAllowedError, InvalidStateError, ...) faellt auf Kopieren.
 *
 * `src/lib/` kennt keine Fachmodule: Der Auftrag ist reiner Text.
 */

export interface Teilauftrag {
  titel: string
  text: string
  /** Dateien als Text; `typ` Vorgabe wie bei `dateiHerunterladen`. */
  dateien?: { name: string; inhalt: string; typ?: string }[]
}

export type Teilergebnis =
  | { art: 'geteilt'; mitDateien: boolean }
  | { art: 'abgebrochen' }
  | { art: 'kopiert' }
  | { art: 'zeigen' }

/** Die Teile von `navigator`, die `teilen` braucht; in Tests einspritzbar. */
export interface Teilumgebung {
  share?: (daten: ShareData) => Promise<void>
  canShare?: (daten: ShareData) => boolean
  clipboard?: { writeText: (text: string) => Promise<void> }
}

const DATEITYP = 'text/csv;charset=utf-8'

function ausNavigator(): Teilumgebung {
  const nav: Partial<Navigator> = globalThis.navigator
  return {
    share: typeof nav.share === 'function' ? nav.share.bind(nav) : undefined,
    canShare: typeof nav.canShare === 'function' ? nav.canShare.bind(nav) : undefined,
    clipboard: nav.clipboard,
  }
}

async function kopierenOderZeigen(text: string, clipboard: Teilumgebung['clipboard']): Promise<Teilergebnis> {
  if (clipboard === undefined || typeof clipboard.writeText !== 'function') return { art: 'zeigen' }
  try {
    await clipboard.writeText(text)
    return { art: 'kopiert' }
  } catch (fehler) {
    // Folgenlos: Der Text wird stattdessen angezeigt, der Nutzer kopiert von Hand.
    console.warn('Kopieren in die Zwischenablage gescheitert, der Text wird gezeigt', fehler)
    return { art: 'zeigen' }
  }
}

export function teilen(auftrag: Teilauftrag, umgebung: Teilumgebung = ausNavigator()): Promise<Teilergebnis> {
  const { share, canShare, clipboard } = umgebung
  if (share === undefined) return kopierenOderZeigen(auftrag.text, clipboard)

  // Datei-Bau und canShare koennen in alten WebViews werfen: dann nur Text.
  // Das geschieht vor share und ohne await, die Nutzergeste bleibt erhalten.
  let daten: ShareData = { title: auftrag.titel, text: auftrag.text }
  let mitDateien = false
  try {
    const dateien = (auftrag.dateien ?? []).map(
      (d) => new File([d.inhalt], d.name, { type: d.typ ?? DATEITYP }),
    )
    if (dateien.length > 0 && canShare?.({ files: dateien }) === true) {
      daten = { title: auftrag.titel, text: auftrag.text, files: dateien }
      mitDateien = true
    }
  } catch (fehler) {
    // Folgenlos: Es geht nur der Text weiter, der Tabellenhinweis sagt den Rest.
    console.warn('Dateien fuers Teilen nicht baubar, es geht nur der Text', fehler)
  }

  // Ein synchroner Wurf von share (alte WebViews) soll wie ein abgelehntes Versprechen laufen.
  let versprechen: Promise<void>
  try {
    versprechen = share(daten)
  } catch (fehler) {
    versprechen = Promise.reject(fehler instanceof Error ? fehler : new Error(String(fehler)))
  }
  return versprechen.then(
    (): Teilergebnis => ({ art: 'geteilt', mitDateien }),
    (fehler: unknown) => {
      if (fehler instanceof Error && fehler.name === 'AbortError') {
        return { art: 'abgebrochen' } as const
      }
      return kopierenOderZeigen(auftrag.text, clipboard)
    },
  )
}
