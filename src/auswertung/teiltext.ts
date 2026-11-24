import type { Entnahmezweck } from '../abschluss/typen'
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../lib/datetime'
import { formatCent, unterschiedText } from '../lib/money'
import type { Monatsabschluss, Wochenuebersicht } from './typen'

/**
 * Kurztexte zum Teilen fuer Woche und Monat. Reine Funktionen, kein Name einer
 * Person (weder wer gezaehlt noch wer uebergeben hat). Die Woerter der Zwecke
 * kommen vom Aufrufer: src/auswertung/ darf src/abschluss/ nur per
 * `import type` kennen.
 */

function abrechnungen(anzahl: number): string {
  return anzahl === 1 ? '1 Abrechnung' : `${anzahl} Abrechnungen`
}

export function wochenTeiltext(
  d: Wochenuebersicht,
  zwecke: readonly { wert: Entnahmezweck; text: string }[],
): string {
  const teile = zwecke
    .filter((z) => d.geld.jeZweck[z.wert] > 0)
    .map((z) => `${z.text} ${formatCent(d.geld.jeZweck[z.wert])}`)
  if (d.geld.ohneZweckCent > 0) teile.push(`Ohne Zweck (alt) ${formatCent(d.geld.ohneZweckCent)}`)
  const klammer = d.geld.entnahmeCent === 0 || teile.length === 0 ? '' : ` (${teile.join(', ')})`

  const zeilen = [
    `Wochenübersicht ${formatiereDatum(d.von)} bis ${formatiereDatum(d.bis)}`,
    `${abrechnungen(d.abendSummen.anzahl)} · Unterschied: ${unterschiedText(d.abendSummen.differenzCent)}`,
    `In den Tresor beim Abrechnen ${formatCent(d.abendSummen.uebergabeCent)}`,
    `Eingelegt ${formatCent(d.geld.einlageCent)} · Entnommen ${formatCent(d.geld.entnahmeCent)}${klammer}`,
  ]

  const zwischen: string[] = []
  if (d.geld.trinkgeldCent > 0) zwischen.push(`Trinkgeld ${formatCent(d.geld.trinkgeldCent)}`)
  if (d.geld.zwischenuebergabeCent > 0) {
    zwischen.push(`In den Tresor zwischendurch ${formatCent(d.geld.zwischenuebergabeCent)}`)
  }
  if (zwischen.length > 0) zeilen.push(zwischen.join(' · '))

  if (d.einkaeufeSummeCent !== 0) {
    zeilen.push(`Einkäufe laut Lieferschein ${formatCent(d.einkaeufeSummeCent)}`)
  }
  if (d.laufendOffen) zeilen.push('Die laufende Abrechnung fehlt noch.')
  return zeilen.join('\n')
}

export function monatTeiltext(m: Monatsabschluss): string {
  const b = m.berichtDaten
  // Ein Bericht alter Form kann Felder auslassen; fehlende Listen zaehlen leer.
  const abschluesse = b.kassenabschluesse ?? []
  const unterschied = abschluesse.reduce((summe, z) => summe + z.differenzCent, 0)
  const einkauf = (b.wareneingaenge ?? []).reduce((summe, z) => summe + z.summeCent, 0)

  const zeilen = [
    // Die Fassung heisst am Bildschirm „Stand vom <Datum>, <Uhrzeit>“ (Begriffs-
    // tabelle §2, wie die Kopfzeile des Berichts), nicht „Fassung N“.
    `Monatsabrechnung ${monatName(m.monat)}, Stand vom ${formatiereZeitpunkt(m.erstelltAm)}`,
    `Umsatz ${formatCent(b.umsatzGesamtCent)}`,
    `${abrechnungen(abschluesse.length)} · Unterschied: ${unterschiedText(unterschied)}`,
    `Insgesamt in den Tresor ${formatCent(b.uebergabeSummeCent)}`,
  ]
  if (einkauf !== 0) zeilen.push(`Einkäufe laut Lieferschein ${formatCent(einkauf)}`)
  return zeilen.join('\n')
}
