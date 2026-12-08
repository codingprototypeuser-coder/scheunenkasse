import type { Entnahmezweck } from '../abschluss/typen'
import { formatiereDatum, formatiereZeitpunkt, monatName } from '../lib/datetime'
import { formatCent, unterschiedText } from '../lib/money'
import { PAUSCHALEN_TITEL } from '../lib/bargeldtext'
import {
  einkaeufeAbFassung5, einkaufSummeBezahltText, einkaufTresorLueckeSatz, einkaufTresorZeile,
} from '../lib/monatsbericht'
import { anlassHinweis } from './hinweise'
import type { Monatsabschluss, Wochenuebersicht } from './typen'

/**
 * Kurztexte zum Teilen fuer Woche und Monat. Reine Funktionen, kein Name einer
 * Person (weder wer gezaehlt noch wer uebergeben hat). Die Woerter der Zwecke
 * kommen vom Aufrufer: src/auswertung/ darf src/abschluss/ nur per
 * `import type` kennen.
 */

/**
 * Die Summenzeile der Abrechnungen (Controller-Ruling zum Abschluss).
 *
 * Bei mehreren Abenden heisst der Unterschied „zusammen“: Ein Fehlbetrag und
 * ein Ueberschuss gleicher Hoehe ergeben „Stimmt genau“, und ohne „davon M
 * mit Unterschied“ laese sich das wie lauter genaue Abende. Gezaehlt wird,
 * was gespeichert ist; keine Zeitregel.
 */
function abrechnungszeile(anzahl: number, mitUnterschied: number, summeCent: number): string {
  if (anzahl === 0) return 'Keine Abrechnung'
  if (anzahl === 1) return `1 Abrechnung · Unterschied: ${unterschiedText(summeCent)}`
  const davon = mitUnterschied > 0 ? `, davon ${mitUnterschied} mit Unterschied` : ''
  return `${anzahl} Abrechnungen${davon} · Unterschied zusammen: ${unterschiedText(summeCent)}`
}

function mitUnterschied(zeilen: readonly { differenzCent: number }[]): number {
  return zeilen.filter((z) => z.differenzCent !== 0).length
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
    abrechnungszeile(d.abendSummen.anzahl, mitUnterschied(d.abende), d.abendSummen.differenzCent),
    `In den Tresor beim Abrechnen ${formatCent(d.abendSummen.uebergabeCent)}`,
    `Eingelegt ${formatCent(d.geld.einlageCent)} · Entnommen ${formatCent(d.geld.entnahmeCent)}${klammer}`,
  ]

  // Die Pauschalen vorn (Spez 3.52): Geld in die Kasse wie das Trinkgeld,
  // und wie dieses nur ueber 0.
  const zwischen: string[] = []
  if (d.geld.pauschaleCent > 0) zwischen.push(`${PAUSCHALEN_TITEL} ${formatCent(d.geld.pauschaleCent)}`)
  if (d.geld.trinkgeldCent > 0) zwischen.push(`Trinkgeld ${formatCent(d.geld.trinkgeldCent)}`)
  if (d.geld.zwischenuebergabeCent > 0) {
    zwischen.push(`In den Tresor zwischendurch ${formatCent(d.geld.zwischenuebergabeCent)}`)
  }
  if (zwischen.length > 0) zeilen.push(zwischen.join(' · '))

  // Spez 3.79: Warenwert und Bezahlt (Ware + Pfand - Leergut) aus den Summen
  // der Datenbank, nie aus der Liste gerechnet. Ein Einkauf zaehlt auch mit
  // dem Warenwert 0 (nur Leergut zurueck); deshalb haengt die Zeile an der
  // Zahl der Einkaeufe, nicht mehr am Betrag.
  const einkauf = d.einkaeufeSummen
  if (einkauf.anzahl > 0) {
    const bezahlt = einkauf.bezahltCent === null ? 'unbekannt' : formatCent(einkauf.bezahltCent)
    zeilen.push(`Einkäufe: Warenwert ${formatCent(einkauf.wareCent)}, bezahlt ${bezahlt}`)
  }
  if (d.laufendOffen) zeilen.push('Die laufende Abrechnung fehlt noch.')
  return zeilen.join('\n')
}

export function monatTeiltext(m: Monatsabschluss): string {
  const b = m.berichtDaten
  // Ein Bericht alter Form kann Felder auslassen; fehlende Listen zaehlen leer.
  const abschluesse = b.kassenabschluesse ?? []
  const unterschied = abschluesse.reduce((summe, z) => summe + z.differenzCent, 0)

  const zeilen = [
    // Die Fassung heisst am Bildschirm „Stand vom <Datum>, <Uhrzeit>“ (Begriffs-
    // tabelle §2, wie die Kopfzeile des Berichts), nicht „Fassung N“.
    `Monatsabrechnung ${monatName(m.monat)}, Stand vom ${formatiereZeitpunkt(m.erstelltAm)}`,
    `Umsatz ${formatCent(b.umsatzGesamtCent)}`,
  ]
  // Direkt unter dem Umsatz, nur ab Fassung 4 und nur ueber 0 (Spez 3.52).
  // Ein Bericht alter Form kann das Feld ganz auslassen; `?? null` macht aus
  // dem fehlenden Schluessel dasselbe wie aus einer Fassung 1 bis 3.
  const pauschalen = b.pauschaleSummeCent ?? null
  if (pauschalen !== null && pauschalen > 0) zeilen.push(`${PAUSCHALEN_TITEL} ${formatCent(pauschalen)}`)
  zeilen.push(abrechnungszeile(abschluesse.length, mitUnterschied(abschluesse), unterschied))
  // Direkt unter der Abrechnungszeile, die er erklaert (Ergaenzung 3.10).
  const anlass = anlassHinweis(abschluesse)
  if (anlass !== null) zeilen.push(anlass)
  zeilen.push(`Insgesamt in den Tresor ${formatCent(b.uebergabeSummeCent)}`)

  // Spez 3.80: Die Weiche ist einkaeufeAbFassung5, an jeder Stelle dieselbe,
  // nicht die Fassung. Bis Fassung 4, bei einer Fassung 5 ohne lesbare Summen
  // oder mit einer Zeile ohne Betraege und bei einem Bericht alter Form, dem
  // der Schluessel ganz fehlt, bleibt die alte Zeile aus der Liste gerechnet.
  const v5 = einkaeufeAbFassung5(b)
  if (v5 === null) {
    const einkauf = (b.wareneingaenge ?? []).reduce((summe, z) => summe + z.summeCent, 0)
    if (einkauf !== 0) zeilen.push(`Einkäufe laut Kassenzettel ${formatCent(einkauf)}`)
    return zeilen.join('\n')
  }
  const summen = v5.summen
  // Direkt unter „Insgesamt in den Tresor“ wie auf der Seite: Geld, das fuer
  // Einkaeufe aus dem Tresor HERAUS ging. Ohne diese Zeile laese sich die Zeile
  // darueber wie der Zuwachs im Tresor. Sie entfaellt nach derselben Regel wie
  // „Davon aus der Kasse …“ (einkaufTresorZeile gibt dann null). Fehlt bei
  // einem Teil der Einkaeufe „Bezahlt aus“, ist sie eine Teilsumme; das sagt
  // die eigene Zeile direkt darunter (einkaufTresorLueckeSatz).
  const tresor = einkaufTresorZeile(summen)
  if (tresor !== null) zeilen.push(tresor)
  const tresorLuecke = einkaufTresorLueckeSatz(summen)
  if (tresorLuecke !== null) zeilen.push(tresorLuecke)
  // Dieselbe Zeile wie in der Wochenuebersicht, aus den Summen der Datenbank
  // und nie aus der Liste gerechnet. Sie haengt an der Zahl der Einkaeufe: Auch
  // ein Einkauf mit dem Warenwert 0 (nur Leergut zurueck) zaehlt.
  if (summen.anzahl > 0) {
    zeilen.push(`Einkäufe: Warenwert ${formatCent(summen.wareCent)}, bezahlt ${einkaufSummeBezahltText(summen)}`)
  }
  return zeilen.join('\n')
}
