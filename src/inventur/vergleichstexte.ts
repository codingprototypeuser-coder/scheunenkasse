// Die Saetze des Inventurvergleichs (Entwurf 2026-11-29). Sie stehen hier und
// nicht in der Seite, damit Bildschirm, Hilfe und Tests dieselben Worte lesen
// und text:woerter/text:umlaute sie messen.
//
// UNPERSOENLICH, nicht du und nicht Sie: Der Entwurf verlangt den Ton der
// Nutzertexte (du/ihr), die Gedaechtnisnotiz vom 23.11.2026 dagegen fuer die
// App selbst kein Du. Ein unpersoenlicher Satz erfuellt beides.
//
// Nur Darstellung: Die Zahlen und die Dauer rechnet die Datenbank, hier wird
// nur benannt (CLAUDE.md, „Geld und Zeit“).
import type { InventurVergleich, InventurVergleichSummen, Spanne } from './typen'

function anzahl(n: number, eins: string, mehr: string): string {
  return `${n} ${n === 1 ? eins : mehr}`
}

/**
 * Die Dauer zwischen zwei Inventuren, wie sie im Kopf steht: unter einer
 * Stunde in Minuten, unter einem Tag in Stunden und Minuten, darueber in
 * gerundeten Tagen. „6 Tage, 21 Stunden, 3 Minuten“ liest niemand; die
 * genauen Zeitpunkte stehen im selben Satz davor.
 */
export function formatiereDauer(minuten: number): string {
  if (minuten < 60) return anzahl(minuten, 'Minute', 'Minuten')
  if (minuten < 24 * 60) {
    const stunden = Math.floor(minuten / 60)
    const rest = minuten % 60
    const teil = anzahl(stunden, 'Stunde', 'Stunden')
    return rest === 0 ? teil : `${teil} ${anzahl(rest, 'Minute', 'Minuten')}`
  }
  return anzahl(Math.round(minuten / (24 * 60)), 'Tag', 'Tage')
}

const SPANNE_VOR: Record<Spanne, string> = {
  woche: 'vor einer Woche',
  monat: 'vor einem Monat',
  jahr: 'vor einem Jahr',
}

export const KEINE_VORGAENGERIN_SATZ = 'Vor dieser Inventur gibt es keine. Zum Vergleichen braucht es zwei.'
export const KEINE_INVENTUR_SATZ = 'Noch keine Inventur. Zum Vergleichen braucht es zwei.'
export const KEINE_GETRAENKE_SATZ = 'Zu diesen Inventuren gibt es keine Getränke.'
export const KEINE_ABRECHNUNG_SATZ = 'In diesem Zeitraum wurde nicht abgerechnet.'

/**
 * Der Abstand nennt seine moeglichen Ursachen, ohne eine davon zu behaupten (Entwurf, „Euro“).
 * Seit Ruling G (Entwurf, Nachtrag 5) rechnet die Datenbank den Abstand ohne
 * den eingetragenen Bruch: Verbrauch zum normalen Preis - Verkauft in Euro -
 * Bruch zum normalen Preis. Der Satz sagt das, damit niemand den Bruch im
 * Abstand sucht. „Festpreis“ schliesst die Preise der frueheren Sonderlisten
 * ein; das alte Wort ist am Bildschirm gesperrt.
 */
export const ABSTAND_SATZ =
  'Der Abstand ist, was als Freigetränk, zu einem Festpreis oder ohne Bon rausging. Welches davon, sagt die Zahl nicht. ' +
  'Der eingetragene Bruch steht unter „Bruch zum normalen Preis“ und ist im Abstand nicht enthalten. ' +
  'Der Abstand zählt nur Getränke, die in beiden Inventuren gezählt wurden und einen normalen Preis haben.'

export const UNVOLLSTAENDIG_SATZ = 'Die Summen sind unvollständig: Mindestens einem Getränk fehlt ein Preis.'

/**
 * Was in den Euro-Summen fehlt, ohne dass ein Preis fehlt (F-65: nie still).
 * Zwei Gruende, zwei Saetze: Nicht in beiden Inventuren gezaehlt fehlt in
 * Verbrauch, Abstand und Ungeklaert, ohne Zaehlung in B auch im Bruch zum
 * Einkaufspreis; der erste Satz zaehlt deshalb keine Summen auf, sonst waere
 * er fuer eine der beiden Gruppen falsch. Ein Zeitversatz fehlt nur in
 * Ungeklaert.
 */
export function nichtBewertetSaetze(s: InventurVergleichSummen): string[] {
  const saetze: string[] = []
  if (s.anzahlNichtBewertet > 0) {
    saetze.push(
      'Nicht enthalten: ' +
        (s.anzahlNichtBewertet === 1
          ? '1 Getränk, das nicht in beiden Inventuren gezählt wurde.'
          : `${s.anzahlNichtBewertet} Getränke, die nicht in beiden Inventuren gezählt wurden.`),
    )
  }
  if (s.anzahlZeitversatz > 0) {
    saetze.push(
      'Nicht enthalten in Ungeklärt: ' +
        (s.anzahlZeitversatz === 1
          ? '1 Getränk, dessen Zeile nicht aufgeht.'
          : `${s.anzahlZeitversatz} Getränke, deren Zeilen nicht aufgehen.`),
    )
  }
  return saetze
}

/** Unter beiden Bloecken: Geld und Ware stehen nebeneinander, nie verrechnet (Entwurf, „Das Geld daneben“). */
export const EINORDNUNG_SATZ =
  'Fehlen Flaschen und hat die Kasse ein Plus, wurden sie vielleicht ohne Bon verkauft. ' +
  'Stimmt der Bestand und hat die Kasse ein Minus, fehlt Geld.'

/** Geld- und Warenfenster sind nicht deckungsgleich, und die Seite sagt das. */
export const KASSENFENSTER_SATZ =
  'Hier stehen die Abende, die zwischen den beiden Inventuren abgerechnet wurden. ' +
  'Ihr Zeitraum deckt sich nicht genau mit dem der Flaschen.'

export const VERMERK_BONS_VOR_ANFANG = 'enthält Bons von vor der Inventur'
export const VERMERK_UEBER_ENDE = 'reicht über die Inventur hinaus, nicht in der Summe'

/**
 * Der Satz einer Zeile mit Zeitversatz: Ein Bon oder Einkauf, dessen
 * Transaktion vor einer Inventur begann und erst danach schrieb, faellt aus
 * dem Fenster (Kopf von 20261129110000_inventur_vergleich.sql). Ungeklaert
 * wird dann nicht in Euro bewertet.
 */
export function zeitversatzSatz(stueck: number): string {
  return (
    `Diese Zeile geht um ${Math.abs(stueck)} Stück nicht auf. ` +
    'Ein Bon oder Einkauf wurde während einer der beiden Inventuren gebucht. Ungeklärt ist hier nicht in Euro bewertet.'
  )
}

/**
 * Die Hinweissaetze ueber der Tabelle: je gesetzter Zahl genau einer, die
 * verfehlte Spanne zuerst. Ohne Vorgaengerin (hinweise null) keiner.
 */
export function vergleichsHinweise(v: InventurVergleich): string[] {
  const saetze: string[] = []
  if (v.spanneVerfehlt && v.spanne !== null) {
    saetze.push(`Eine Inventur ${SPANNE_VOR[v.spanne]} gibt es nicht. Verglichen wird mit der nächstgelegenen.`)
  }
  const h = v.hinweise
  if (h === null) return saetze

  if (h.verspaeteteBonsAnfang > 0) {
    saetze.push(
      h.verspaeteteBonsAnfang === 1
        ? '1 Bon wurde vor der früheren Inventur kassiert, kam aber erst danach an. Seine Flaschen zählen hier als verkauft und erscheinen deshalb als zu viel.'
        : `${h.verspaeteteBonsAnfang} Bons wurden vor der früheren Inventur kassiert, kamen aber erst danach an. Ihre Flaschen zählen hier als verkauft und erscheinen deshalb als zu viel.`,
    )
  }
  if (h.verspaeteteBonsEnde > 0) {
    saetze.push(
      h.verspaeteteBonsEnde === 1
        ? '1 Bon wurde vor der Inventur kassiert, kam aber erst danach an. Er fehlt hier und erscheint als fehlende Flaschen.'
        : `${h.verspaeteteBonsEnde} Bons wurden vor der Inventur kassiert, kamen aber erst danach an. Sie fehlen hier und erscheinen als fehlende Flaschen.`,
    )
  }
  // „Bis zum Tag der Inventur“, an beiden Raendern: Der Einkauf traegt nur
  // einen Tag, nicht die Uhrzeit. Ob er beim Zaehlen schon da war, weiss die
  // Datenbank nicht.
  if (h.nachgetrageneEinkaeufeAnfang > 0) {
    saetze.push(
      h.nachgetrageneEinkaeufeAnfang === 1
        ? '1 Einkauf wurde bis zum Tag der früheren Inventur geliefert, aber erst danach eingetragen. Er zählt hier als eingekauft. Lag er beim Zählen schon da, erscheint er als fehlende Flaschen.'
        : `${h.nachgetrageneEinkaeufeAnfang} Einkäufe wurden bis zum Tag der früheren Inventur geliefert, aber erst danach eingetragen. Sie zählen hier als eingekauft. Lagen sie beim Zählen schon da, erscheinen sie als fehlende Flaschen.`,
    )
  }
  if (h.nachgetrageneEinkaeufeEnde > 0) {
    saetze.push(
      h.nachgetrageneEinkaeufeEnde === 1
        ? '1 Einkauf wurde bis zum Tag der Inventur geliefert, aber erst danach eingetragen. Er fehlt hier. Lag er beim Zählen schon da, erscheint er als Flaschen zu viel.'
        : `${h.nachgetrageneEinkaeufeEnde} Einkäufe wurden bis zum Tag der Inventur geliefert, aber erst danach eingetragen. Sie fehlen hier. Lagen sie beim Zählen schon da, erscheinen sie als Flaschen zu viel.`,
    )
  }
  if (h.unabgerechneteBons > 0) {
    saetze.push(
      h.unabgerechneteBons === 1
        ? '1 Bon aus diesem Zeitraum ist noch nicht abgerechnet. Sein Geld steht noch in keiner Abrechnung.'
        : `${h.unabgerechneteBons} Bons aus diesem Zeitraum sind noch nicht abgerechnet. Ihr Geld steht noch in keiner Abrechnung.`,
    )
  }
  return saetze
}
