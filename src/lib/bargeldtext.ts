/**
 * Bargeld in der Sprache des Tresens: Zweck, Beschriftung der Liste und die
 * Saetze, die Abrechnungsseite und Mail gemeinsam sagen.
 *
 * Liegt in lib/, weil die Funktion `mail-versand` (Spez 3.23) dieselben Worte
 * braucht wie die Abrechnungsseite; src/abschluss/saetze.ts reicht sie weiter.
 *
 * GETEILTES MODUL: importiert nur andere geteilte Module, immer mit `.ts`.
 */

/**
 * Die Art eines Bargeldvorgangs. Die Richtung steckt im Typ (F-17): Alles
 * ausser `entnahme` ist Geld in die Kasse. Die Pauschale fuer eine Feier
 * (Spez 3.52) ist eine Einnahme, keine Einlage, und hat deshalb ihre eigene Art.
 */
export type Bargeldtyp = 'einlage' | 'entnahme' | 'trinkgeld' | 'pauschale'

/** Wofuer Geld aus der Kasse entnommen wurde (Enum public.entnahme_zweck). */
export type Entnahmezweck = 'feier' | 'baumaterial' | 'einkauf' | 'sonstiges'

export const BARGELD_TITEL = 'Bargeld in diesem Zeitraum'

/** Die Art in Dialog und Bargeldliste (Spez 3.52). */
export const PAUSCHALE_TEXT = 'Pauschale für eine Feier'
/** Die Zeile in Wochenuebersicht und Monatsbericht, Mail und PDF (Spez 3.52). */
export const PAUSCHALEN_TITEL = 'Pauschalen für Feiern'
/**
 * Steht vor dem Datum der Feier, etwa „Feier am 06.12.2026, 18:00“. Das Datum
 * ist nur eine Angabe; gezaehlt wird die Pauschale nach ihrer Buchungszeit.
 */
export const FEIER_MARKE = 'Feier am'
export const BARGELD_LEER = 'In diesem Zeitraum wurde noch kein Geld ein- oder ausgetragen.'

/**
 * Eine negative Uebergabe (F-51): Als Wechselgeld sollte mehr in der Kasse
 * bleiben, als gezaehlt wurde. Der Betrag steht daneben weiter mit Vorzeichen;
 * der Satz sagt, was er bedeutet, und nur das, was die App weiss. Ob jemand
 * das Fehlende aus dem Tresor nachgelegt oder sich verzaehlt hat, weiss sie
 * nicht (sie fuehrt keinen Tresorbestand), deshalb kein „Es kam Geld aus dem
 * Tresor". Sie weiss auch nicht, ob etwas in den Tresor ging: Wurden nur die
 * Einnahmen gezaehlt, lag das Geld wohl dort (Belege KORR A4). Deshalb spricht
 * der Satz von den eingetragenen Zahlen (Entscheidung des Projektinhabers vom
 * 25.11.2026, Spezifikation 3.12).
 */
export const UEBERGABE_NEGATIV_SATZ = 'Nach den eingetragenen Zahlen bleibt nichts für den Tresor. So viel fehlt am Wechselgeld.'

/**
 * Die Zwecke einer Kassen-Entnahme in der Reihenfolge der Auswahl. Der Wert
 * ist der Enum der Datenbank, der Text steht am Bildschirm.
 */
export const ENTNAHMEZWECKE: readonly { wert: Entnahmezweck; text: string }[] = [
  { wert: 'feier', text: 'Feier' },
  { wert: 'baumaterial', text: 'Baumaterial' },
  { wert: 'einkauf', text: 'Einkauf' },
  { wert: 'sonstiges', text: 'Sonstiges' },
]

export function zweckText(zweck: Entnahmezweck): string {
  const treffer = ENTNAHMEZWECKE.find((z) => z.wert === zweck)
  // Der Typ schliesst einen unbekannten Wert aus; die Rueckfalllinie schuetzt
  // nur vor einem neuen Enum-Wert, den dieser Stand noch nicht kennt.
  return treffer === undefined ? zweck : treffer.text
}

/**
 * Die Beschriftung einer Zeile der Bargeldliste.
 *
 * Eine Tresoruebergabe IST entnommenes Geld, aber „Geld entnommen" waere hier
 * die schwaechere Auskunft: Wo das Geld hinging, steht bei ihr fest, und genau
 * das unterscheidet sie von jeder anderen.
 */
export function bargeldbeschriftung(zeile: {
  typ: Bargeldtyp
  uebergebenAm: string | null
  zweck: Entnahmezweck | null
}): string {
  if (zeile.uebergebenAm !== null) return 'An den Tresor'
  if (zeile.typ === 'einlage') return 'Geld eingelegt'
  if (zeile.typ === 'entnahme') {
    // Alte Entnahmen tragen keinen Zweck: ohne Mittelpunkt, wie bisher.
    return zeile.zweck === null ? 'Geld entnommen' : `Geld entnommen \u00b7 ${zweckText(zeile.zweck)}`
  }
  // Vor dem Rueckfall: Ein Typ, den dieser Zweig nicht kennt, wuerde sonst
  // als „Trinkgeld“ beschriftet (deshalb wirft mailinhalt.ts bei einem
  // unbekannten Typ, statt ihn hier durchzureichen).
  if (zeile.typ === 'pauschale') return PAUSCHALE_TEXT
  return 'Trinkgeld'
}
