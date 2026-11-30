/**
 * Datum und Uhrzeit — fuer die Anzeige, fuer das Benennen der Zone an
 * datetime-local-Werten (alsBerlinerZeitpunkt), und genau EINE Erzeugung:
 * geraetezeitJetzt.
 *
 * N-07 verlangt Europe/Berlin in der Anzeige und UTC in der Speicherung. Was
 * dieses Modul bewusst NICHT enthaelt, ist ebenso wichtig wie das, was drin
 * steht: **keine Zeitraumarithmetik**. Welche Bons in den Bericht fuer
 * September gehoeren, rechnet Postgres mit `at time zone 'Europe/Berlin'`; der
 * Client uebergibt '2026-09'. Eine zweite Umsetzung derselben Regel im Browser
 * wuerde an Umstellungstagen (Maerz hat 743 Stunden, Oktober 745) und ueber
 * Monatsgrenzen hinweg von der ersten abweichen — und zwar still, weil beide
 * Zahlen plausibel aussehen.
 *
 * Wofuer `heuteBerlin` dann noch gebraucht wird: fuer Vorbelegungen in
 * Eingabemasken und Dateinamen von Ausdrucken. Auch dort waere
 * `new Date().toISOString().slice(0, 10)` falsch — es liefert im Sommer
 * zwischen 0:00 und 2:00 Uhr den Vortag, also genau in den Stunden, in denen
 * ein Tresen noch offen ist.
 */

const BERLIN = 'Europe/Berlin'

/**
 * Ohne Wert steht "unbekannt", dieselbe Regel wie in money.ts. Kein
 * Gedankenstrich: Am Bildschirm steht keiner (Spezifikation 3.8).
 */
const LEER = 'unbekannt'

// hourCycle: 'h23' statt hour12: false. Ohne das liefern manche ICU-Fassungen
// fuer Mitternacht "24:00" statt "00:00".
const BERLINER_TEILE = new Intl.DateTimeFormat('de-DE', {
  timeZone: BERLIN,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const MONATSNAME = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
})

/** Ein Zeitpunkt, wie er aus der Datenbank kommt (ISO-Text) oder im Code entsteht. */
export type Zeitpunkt = Date | string | null | undefined

interface BerlinerTeile {
  jahr: string
  monat: string
  tag: string
  stunde: string
  minute: string
}

function zuDate(wert: Zeitpunkt): Date | null {
  if (wert === null || wert === undefined) return null
  const datum = wert instanceof Date ? wert : new Date(wert)
  return Number.isNaN(datum.getTime()) ? null : datum
}

/**
 * Ein einzelnes Feld aus der zerlegten Ausgabe. Der Rueckfall auf die leere
 * Zeichenkette ist nur die Pflichtangabe fuer den Typpruefer: Der Formatierer
 * oben fordert alle fuenf Felder ausdruecklich an und liefert sie deshalb auch.
 */
function feld(teile: Intl.DateTimeFormatPart[], typ: Intl.DateTimeFormatPartTypes): string {
  return teile.find((teil) => teil.type === typ)?.value ?? ''
}

function berlinerTeile(wert: Zeitpunkt): BerlinerTeile | null {
  const datum = zuDate(wert)
  if (datum === null) return null

  const teile = BERLINER_TEILE.formatToParts(datum)

  return {
    jahr: feld(teile, 'year'),
    monat: feld(teile, 'month'),
    tag: feld(teile, 'day'),
    stunde: feld(teile, 'hour'),
    minute: feld(teile, 'minute'),
  }
}

/**
 * Der heutige Tag in Berlin als '2026-09-02'.
 *
 * Der Zeitpunkt ist uebergebbar, damit die Umstellungstage testbar sind, statt
 * sich auf die Uhr des Rechners zu verlassen, auf dem der Test laeuft.
 */
export function heuteBerlin(jetzt: Date = new Date()): string {
  const teile = berlinerTeile(jetzt)
  if (teile === null) return LEER
  return `${teile.jahr}-${teile.monat}-${teile.tag}`
}

/**
 * Der laufende Monat in Berlin als '2026-09'. Genau das Format, das die
 * Auswertungs-RPCs erwarten (N-07).
 */
export function monatBerlin(jetzt: Date = new Date()): string {
  const teile = berlinerTeile(jetzt)
  if (teile === null) return LEER
  return `${teile.jahr}-${teile.monat}`
}

/**
 * Der Monat vor einer Monatskennung: '2026-09' -> '2026-08', '2026-01' -> '2025-12'.
 *
 * Reine Rechnung auf der Kennung, keine Zeitrechnung: kein Date, keine Zone,
 * kein Umstellungstag. Welche Bons in den Monat fallen, rechnet weiterhin
 * Postgres. Gebraucht fuer die Vorbelegung des Monatsabschluss-Formulars:
 * SK104 laesst nur vollstaendig vergangene Monate zu, der laufende ist es nie.
 */
export function vormonat(monat: string): string {
  const treffer = /^(\d{4})-(\d{2})$/.exec(monat)
  if (treffer === null) return LEER
  const jahr = Number(treffer[1])
  const monatsnummer = Number(treffer[2])
  if (monatsnummer < 1 || monatsnummer > 12) return LEER
  if (monatsnummer === 1) return `${jahr - 1}-12`
  return `${jahr}-${String(monatsnummer - 1).padStart(2, '0')}`
}

/**
 * Derselbe Tag einen Kalendermonat frueher: '2026-12-01' -> '2026-11-01'.
 * Gibt es den Tag im Vormonat nicht, gilt dessen letzter: '2026-03-31' ->
 * '2026-02-28', '2028-03-31' -> '2028-02-29'. LEER bei unlesbarem Wert.
 *
 * Reine Rechnung auf der Kennung wie vormonat: kein Date mit Uhrzeit, keine
 * Zone, kein Umstellungstag. Gebraucht fuer die Vorbelegung von „Von“ auf
 * der Seite „Einkauf“ (Spez 3.49); welche Einkaeufe hineinfallen, entscheidet
 * weiter die Abfrage.
 */
export function einenMonatVorher(tag: string): string {
  if (!istKalendertag(tag)) return LEER
  const [jahr, monat, t] = tag.split('-').map(Number) as [number, number, number]
  const zielJahr = monat === 1 ? jahr - 1 : jahr
  const zielMonat = monat === 1 ? 12 : monat - 1
  // Tag 0 des Folgemonats ist der letzte des Zielmonats.
  const letzter = new Date(Date.UTC(zielJahr, zielMonat, 0)).getUTCDate()
  const zielTag = Math.min(t, letzter)
  return `${String(zielJahr).padStart(4, '0')}-${String(zielMonat).padStart(2, '0')}-${String(zielTag).padStart(2, '0')}`
}

const WOCHENTAG_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const

/** Zerlegt 'JJJJ-MM-TT' in Tageszahl (UTC-Mitternacht) oder null bei unlesbarem Wert. */
function kalendertag(tag: string): number | null {
  const treffer = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tag)
  if (treffer === null) return null
  const ms = Date.UTC(Number(treffer[1]), Number(treffer[2]) - 1, Number(treffer[3]))
  // Date.UTC rollt 2026-02-31 stillschweigend in den Maerz; zurueckpruefen.
  return alsKalendertag(ms) === tag ? ms : null
}

/** Ob `tag` ein lesbarer, wirklich vorhandener Kalendertag 'JJJJ-MM-TT' ist ('2026-02-31' ist keiner). */
export function istKalendertag(tag: string): boolean {
  return kalendertag(tag) !== null
}

function alsKalendertag(ms: number): string {
  const d = new Date(ms)
  const zweistellig = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${zweistellig(d.getUTCMonth() + 1)}-${zweistellig(d.getUTCDate())}`
}

const TAG_MS = 24 * 60 * 60 * 1000

/**
 * Montag bis Sonntag der Woche, in der `heute` liegt ('JJJJ-MM-TT', aus
 * heuteBerlin()). Reine Kalenderrechnung auf Datumskomponenten in UTC: keine
 * Ortszeit, kein Umstellungstag. Welche Abende und Buchungen in die Woche
 * fallen, rechnet weiterhin Postgres. Leere Grenzen ('') bei unlesbarem Wert, damit Datumsfelder leer bleiben.
 */
export function dieseWoche(heute: string): { von: string; bis: string } {
  const ms = kalendertag(heute)
  if (ms === null) return { von: '', bis: '' }
  const seitMontag = (new Date(ms).getUTCDay() + 6) % 7
  const montag = ms - seitMontag * TAG_MS
  return { von: alsKalendertag(montag), bis: alsKalendertag(montag + 6 * TAG_MS) }
}

/** Die Woche vor der von `heute` ('JJJJ-MM-TT'): Montag bis Sonntag. */
export function letzteWoche(heute: string): { von: string; bis: string } {
  const ms = kalendertag(heute)
  if (ms === null) return { von: '', bis: '' }
  return dieseWoche(alsKalendertag(ms - 7 * TAG_MS))
}

/** Ein Kalendertag 'JJJJ-MM-TT' zur Anzeige mit Wochentag, z. B. 'Sa 21.11.2026'. */
export function formatiereTagMitWochentag(tag: string): string {
  const ms = kalendertag(tag)
  if (ms === null) return LEER
  const [jahr, monat, t] = tag.split('-')
  return `${WOCHENTAG_KURZ[new Date(ms).getUTCDay()]} ${t}.${monat}.${jahr}`
}

/**
 * Ein Datum/Uhrzeit-Wert aus einem <input type="datetime-local">-Feld traegt
 * keinen Zeitzonen-Offset — der Browser gibt reinen Text wie "2026-09-11T23:00".
 * Ohne Zusatz wuerde Postgres das gegen die Sitzungsvorgabe lesen (seit
 * Migration 20260912021819_datenbank_zeitzone.sql zwar Europe/Berlin per
 * Datenbank-Standard, aber das ist eine zweite, unabhaengige Absicherung,
 * keine Voraussetzung fuer diese hier): der angehaengte Zonenname macht den
 * Wert unabhaengig von jeder Sitzungsvorgabe richtig, auf genau die Art, wie
 * Intl.DateTimeFormat({timeZone: 'Europe/Berlin'}) es beim Anzeigen schon tut
 * (diese Datei) — keine Zeitrechnung im Browser, nur ein benannter Zeitpunkt,
 * den Postgres selbst gegen seine tzdata aufloest.
 *
 * DER VERTRAG: `wert` ist die zonenlose Wanduhr-Zeichenkette, die ein
 * datetime-local-Feld liefert — nichts anderes. Ein bereits vollstaendiger
 * Zeitstempel darf hier NIE hindurchlaufen — er kaeme sonst als doppelte
 * Zonenangabe an.
 */
export function alsBerlinerZeitpunkt(wert: string): string {
  return `${wert} Europe/Berlin`
}

/**
 * Gegenstueck zu alsBerlinerZeitpunkt: ein gespeicherter Zeitpunkt als
 * Wanduhr-Wert fuer ein datetime-local-Feld, z. B. '2026-10-01T00:30' (Berliner
 * Zeit). Leer ('') bei fehlendem oder unlesbarem Wert.
 */
export function alsEingabewert(wert: Zeitpunkt): string {
  const teile = berlinerTeile(wert)
  if (teile === null) return ''
  return `${teile.jahr}-${teile.monat}-${teile.tag}T${teile.stunde}:${teile.minute}`
}

/** Datum zur Anzeige, z. B. '01.10.2026'. */
export function formatiereDatum(wert: Zeitpunkt): string {
  const teile = berlinerTeile(wert)
  if (teile === null) return LEER
  return `${teile.tag}.${teile.monat}.${teile.jahr}`
}

/** Uhrzeit zur Anzeige, z. B. '00:30'. */
export function formatiereUhrzeit(wert: Zeitpunkt): string {
  const teile = berlinerTeile(wert)
  if (teile === null) return LEER
  return `${teile.stunde}:${teile.minute}`
}

/** Datum und Uhrzeit zur Anzeige, z. B. '01.10.2026, 00:30'. */
export function formatiereZeitpunkt(wert: Zeitpunkt): string {
  const teile = berlinerTeile(wert)
  if (teile === null) return LEER
  return `${teile.tag}.${teile.monat}.${teile.jahr}, ${teile.stunde}:${teile.minute}`
}

/**
 * Aus der Monatskennung '2026-09' die Ueberschrift 'September 2026'.
 *
 * Gerechnet wird auf dem 15. in UTC: Der Monatsname soll aus der Kennung
 * folgen und nicht aus einer Zeitzonenumrechnung, die am Monatsersten um
 * Mitternacht in den Vormonat rutschen koennte.
 */
export function monatName(monat: string | null | undefined): string {
  const treffer = /^(\d{4})-(\d{2})$/.exec(monat ?? '')
  if (treffer === null) return LEER

  const jahr = Number(treffer[1])
  const monatsnummer = Number(treffer[2])
  if (monatsnummer < 1 || monatsnummer > 12) return LEER

  return MONATSNAME.format(new Date(Date.UTC(jahr, monatsnummer - 1, 15)))
}

/**
 * Die Geraetezeit als voller ISO-Zeitstempel, z. B. '2026-09-06T08:13:27.412Z'.
 *
 * DIE EINZIGE STELLE DER ANWENDUNG, AN DER toISOString() STEHT — die Abnahme
 * von Etappe 5 grept das. Das Verbot in CLAUDE.md gilt dem DATUMSSCHNITT
 * (`.slice(0, 10)`, liefert im Sommer zwischen 0:00 und 2:00 den Vortag) und
 * der Zeitraumarithmetik im Browser. Hier wird nichts geschnitten und nichts
 * gerechnet: bon.kassiert_am ist laut Schema die Geraetezeit, empfangen_am die
 * Serverzeit, und aus der Differenz leben F-19 und F-69. Jahr und
 * Abschlusszeitraum rechnet Postgres daraus (at time zone 'Europe/Berlin').
 *
 * Der Zeitpunkt ist uebergebbar, wie bei heuteBerlin, damit der Test nicht an
 * der Uhr des Rechners haengt.
 */
export function geraetezeitJetzt(jetzt: Date = new Date()): string {
  return jetzt.toISOString()
}
