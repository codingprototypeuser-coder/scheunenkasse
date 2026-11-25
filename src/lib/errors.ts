/**
 * Fehler aus der Datenbank in etwas uebersetzen, das am Tresen brauchbar ist.
 *
 * Zwei Aufgaben, die nicht dasselbe sind:
 *
 * 1. **Klassifizieren.** N-05 verlangt drei Klassen, nicht zwei. Einen
 *    Offlinepuffer gibt es nicht (von N-05 ist nur der Verbindungshinweis
 *    gebaut). Bei `netz` und `auth` bleibt ein Bon an der Kasse gesperrt
 *    stehen („Keine Antwort vom Server“) und wird von Hand erneut gesendet,
 *    mit derselben Kennung und darum ohne Doppelbuchung. `dauerhaft` wird
 *    angezeigt, bis auf SK017 („der Bon ist da, er war nur nicht lesbar“),
 *    der denselben Weg geht (Kasse.tsx, `verarbeiteFehler`). Als `dauerhaft`
 *    stuende `auth` nach Ablauf des Zugriffstokens als Ablehnung da, wo der
 *    naechste Versuch durchginge — der teuerste denkbare Auslassungsfehler.
 *
 * 2. **Einen deutschen Satz liefern.** Angezeigt wird ausschliesslich
 *    `message`; verzweigt wird ausschliesslich ueber `code`. Eine Verzweigung
 *    ueber Meldungstexte bricht bei der ersten Umformulierung.
 *
 * Woran der Netzfehler erkannt wird: postgrest-js wirft bei einem
 * fehlgeschlagenen fetch NICHT, sondern liefert eine regulaere Antwort mit
 * `status: 0`, leerem `code` und der Meldung des Browsers ("TypeError: Failed
 * to fetch"). Der Status ist deshalb das verlaessliche Signal, der Wortlaut nur
 * die Ruecklage fuer Aufrufer, die keinen Status durchreichen.
 *
 * Dieses Modul kennt supabase-js nicht. Es beschreibt nur die Form, die
 * ankommt — `src/data/*` reicht Fehler und Status hinein. So bleibt die
 * Schichtung aus CLAUDE.md erhalten.
 */

/** netz und auth: erneut versuchbar (von Hand, kein Puffer); dauerhaft: angezeigt (N-05). */
export type Fehlerklasse = 'netz' | 'auth' | 'dauerhaft'

/** Die Form, die PostgREST und supabase-js gemeinsam haben. */
export interface RohFehler {
  message?: string | null
  code?: string | null
  details?: string | null
  hint?: string | null
}

/**
 * Praefix unserer eigenen Datenbankfehler. Nur deren Meldungen sind fuer die
 * Anzeige gedacht — sie sind deutsche, am Tresen verstaendliche Saetze. Alles
 * andere ist technisches Englisch und bekommt einen Ersatztext.
 */
const EIGENE_FEHLERKLASSE = /^SK\d{3}$/

/** Wortlaut der Browser, wenn der fetch gar nicht erst zustande kommt (N-02). */
// TimeoutError: der Abbruch von AbortSignal.timeout (Etappe 5, kassiereBon).
// Der Traeger bleibt der Status 0; der Wortlaut ist der Gurt fuer Aufrufer
// ohne Status.
const NETZ_WORTLAUT = /Failed to fetch|Load failed|NetworkError|AbortError|TimeoutError|FetchError/i

const TEXT = {
  netz: 'Keine Verbindung zum Server. Bitte die Netzverbindung prüfen.',
  auth: 'Die Anmeldung ist abgelaufen. Bitte kurz warten oder neu anmelden.',
  dauerhaft: 'Der Vorgang wurde vom Server abgelehnt.',
} as const satisfies Record<Fehlerklasse, string>

function alsRohFehler(fehler: unknown): RohFehler | null {
  if (fehler === null || fehler === undefined || typeof fehler !== 'object') return null
  return fehler as RohFehler
}

function text(wert: unknown): string {
  return typeof wert === 'string' ? wert : ''
}

/**
 * Statuscodes, die eine Stoerung anzeigen und keine gepruefte Ablehnung.
 *
 * 0 ist der abgerissene fetch. 5xx kommt von einem pausierten oder
 * ueberlasteten Projekt. Beides ist keine Entscheidung des Servers ueber diese
 * Buchung — es spaeter erneut zu versuchen ist richtig.
 */
function istStoerung(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500
}

export function klassifiziere(fehler: unknown, status?: number | null): Fehlerklasse {
  if (typeof status === 'number') {
    if (istStoerung(status)) return 'netz'
    if (status === 401) return 'auth'
    return 'dauerhaft'
  }

  const roh = alsRohFehler(fehler)
  if (roh === null) return 'dauerhaft'

  // Ohne Status bleibt nur der Wortlaut. Nur auswerten, wenn PostgREST keinen
  // eigenen Code gesetzt hat — ein Code bedeutet, dass der Server geantwortet
  // und entschieden hat.
  if (text(roh.code) === '' && NETZ_WORTLAUT.test(text(roh.message))) return 'netz'

  // Im Zweifel dauerhaft: lieber einmal zu laut als eine stille Endlosschleife
  // aus Wiederholungen, die niemand bemerkt.
  return 'dauerhaft'
}

/**
 * Ein Fehler, der angezeigt werden darf. `message` ist deutsch und
 * unveraendert ausgebbar, `ursache` traegt den technischen Text fuer Konsole
 * und Fehlersuche.
 */
export class AppError extends Error {
  readonly klasse: Fehlerklasse
  readonly code: string | null
  readonly status: number | null
  readonly ursache: string | null

  constructor(
    message: string,
    einzelheiten: {
      klasse: Fehlerklasse
      code?: string | null
      status?: number | null
      ursache?: string | null
    },
  ) {
    super(message)
    this.name = 'AppError'
    this.klasse = einzelheiten.klasse
    this.code = einzelheiten.code ?? null
    this.status = einzelheiten.status ?? null
    this.ursache = einzelheiten.ursache ?? null
  }
}

export function zuAppError(fehler: unknown, status?: number | null): AppError {
  // Ruling R25: Ein AppError IST bereits die Uebersetzung — Klasse, Code,
  // Status und deutscher Satz stehen fest, und der Status stand beim ersten
  // Durchlauf noch zur Verfuegung. Eine zweite Runde durch diese Funktion
  // bekommt ihn typischerweise nicht mehr (useAsync ruft ohne Status), rechnet
  // die Klasse also aus code und message neu und ersetzt den Satz durch den
  // Ersatztext dieser Klasse. Aus "Keine Verbindung zum Server" wuerde so
  // "Der Vorgang wurde vom Server abgelehnt." — die zweite Klassifikation kann
  // hier nur verlieren und nie gewinnen. Deshalb unveraendert zurueck, bevor
  // irgendetwas neu gebaut wird.
  if (fehler instanceof AppError) return fehler

  const roh = alsRohFehler(fehler)
  const klasse = klassifiziere(fehler, status)
  const code = text(roh?.code) || null
  const rohtext = text(roh?.message)

  // Nur unsere eigenen Datenbankfehler tragen einen Satz, der angezeigt werden
  // darf. Bei allem anderen steht dort englischer Klartext aus PostgREST oder
  // Postgres, den am Tresen niemand deuten kann.
  const anzeige = code !== null && EIGENE_FEHLERKLASSE.test(code) ? rohtext : TEXT[klasse]

  const ursache = [rohtext, text(roh?.details), text(roh?.hint)].filter(Boolean).join(' | ')

  return new AppError(anzeige || TEXT[klasse], {
    klasse,
    code,
    status: status ?? null,
    ursache: ursache || null,
  })
}
