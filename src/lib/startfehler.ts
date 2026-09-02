import { UmgebungsFehler } from './umgebung'

/**
 * Entscheidet, was auf der Startfehlerseite steht.
 *
 * Warum das eine eigene Funktion ist und nicht drei Zeilen in main.tsx: Es ist
 * der Text, den jemand liest, wenn sonst nichts mehr geht — und die Wahl hat
 * zwei Fallen. Erstens landete bisher `fehler.message` ungeprueft auf dem
 * Bildschirm; beim gescheiterten Nachladen eines Chunks ist das englischer
 * Browsertext samt URL, und CLAUDE.md verlangt deutsche Bildschirmtexte.
 * Zweitens stand dort in JEDEM Fall der Rat "Bitte einen Admin informieren" —
 * beim abgerissenen Nachladen ist das falsch, weil Neuladen genuegt, und es
 * kostet einen Anruf.
 */

export interface Startfehler {
  titel: string
  /** Deutsch, unveraendert anzeigbar. */
  text: string
  /** Ob ein Knopf "Neu laden" angeboten werden soll. */
  neuladenHilft: boolean
  /** Technischer Text fuer die Konsole, nie fuer den Bildschirm. */
  ursache: string
}

/**
 * Wortlaut der Browser, wenn ein dynamisch nachgeladenes Modul nicht ankommt.
 * Tritt im Betrieb auf, weil netlify.toml index.html bewusst nie cacht: Der
 * Einstieg ist aktuell, die Chunks werden danach geholt — faellt das Netz
 * dazwischen aus, scheitert genau dieser Schritt.
 */
const NACHLADEN_GESCHEITERT =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported/i

export function startfehlerText(fehler: unknown): Startfehler {
  const rohtext = fehler instanceof Error ? fehler.message : String(fehler)

  // Ueber `name` statt `instanceof`: Vite darf umgebung.ts in einen anderen
  // Chunk legen als diesen Pruefenden, und dann waere die Klassenidentitaet
  // nicht mehr dieselbe.
  if (fehler instanceof Error && fehler.name === UmgebungsFehler.name) {
    return {
      titel: 'Scheunenkasse ist nicht einsatzbereit',
      // Der einzige Fall, in dem die Meldung selbst angezeigt wird: Sie ist ein
      // deutscher Satz, den wir selbst formuliert haben.
      text: rohtext,
      neuladenHilft: false,
      ursache: rohtext,
    }
  }

  if (NACHLADEN_GESCHEITERT.test(rohtext)) {
    return {
      titel: 'Die Kasse konnte nicht vollständig geladen werden',
      text:
        'Ein Teil der Anwendung wurde nicht nachgeladen. Das passiert, wenn die ' +
        'Verbindung während des Ladens abreißt. Bitte neu laden.',
      neuladenHilft: true,
      ursache: rohtext,
    }
  }

  return {
    titel: 'Scheunenkasse ist nicht einsatzbereit',
    text:
      'Die Kasse konnte nicht gestartet werden. Ein Neuladen hilft in manchen ' +
      'Fällen; bleibt es dabei, bitte einen Admin informieren.',
    neuladenHilft: true,
    ursache: rohtext,
  }
}
