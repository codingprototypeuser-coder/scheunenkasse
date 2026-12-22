import { Betrag } from '../components/Betrag'
import { artikelName } from '../lib/artikelname'
import { Getraenkename } from '../components/Getraenkename'
import type { InventurBerichtZeile } from './typen'

/**
 * Die Tabelle des Inventurberichts (F-65), fuer Bildschirm UND Druck.
 *
 * `druck` schaltet die Kartenliste ab: src/index.css klappt `.kartenliste`
 * unter 48rem in Karten um, und ein A4-Blatt ist im Druck schmaler als das.
 * print.css wiederholt den <thead> je Seite — dafuer muss er ein echter
 * Tabellenkopf bleiben.
 *
 * Eine nicht gezaehlte Zeile sagt „nicht gezaehlt" und zeigt keine 0: Der
 * Unterschied zwischen „gezaehlt, stimmt" und „nicht gezaehlt" ist der Zweck
 * einer Inventur (F-33, F-65). Ein unbekannter Preis ist „unbekannt", nie 0
 * (R6).
 *
 * Eine Abweichung traegt Fettung und einen linken Rand statt einer Flaeche:
 * print.css setzt --color-flaeche-2 im Druck auf Weiss, `farbe-drucken
 * bg-flaeche-2` waere auf Papier unsichtbar. Fettung und Rand ueberleben
 * Schwarz-Weiss-Druck.
 */

const KOPF = ['Getränk', 'Gruppe', 'Erwartet', 'Gezählt', 'Unterschied', 'Einkaufspreis je Flasche', 'Unterschied in Euro']
/** Ab „Erwartet“ stehen nur noch Zahlen (Klasse `zahl`, index.css). */
const ERSTE_ZAHL = KOPF.indexOf('Erwartet')

function weichtAb(p: InventurBerichtZeile): boolean {
  return p.gezaehlt && p.differenz !== null && p.differenz !== 0
}

/**
 * Am Bildschirm stehen Abweichungen vorn und nicht Gezaehltes hinten (Spez
 * 3.100), sonst in der Reihenfolge des Berichts. Das Blatt behaelt dessen
 * Reihenfolge, damit es sich mit der Zaehlliste vergleichen laesst.
 */
function rang(p: InventurBerichtZeile): number {
  return weichtAb(p) ? 0 : p.gezaehlt ? 1 : 2
}

export function Berichtstabelle({ positionen, druck = false }: { positionen: InventurBerichtZeile[]; druck?: boolean }) {
  const zeilen = druck ? positionen : [...positionen].sort((a, b) => rang(a) - rang(b))
  return (
    <table role="table" className={`${druck ? '' : 'kartenliste kompaktliste berichtsliste '}w-full border-collapse text-left`}>
      <thead>
        <tr role="row" className="border-b border-rand">
          {KOPF.map((k, platz) => (
            <th key={k} scope="col" role="columnheader" className={ERSTE_ZAHL <= platz ? 'zahl py-2' : 'py-2'}>
              {k}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {zeilen.map((p) => {
          const abweichung = weichtAb(p)
          return (
            <tr
              key={p.artikelId}
              role="row"
              aria-label={artikelName(p.bezeichnung, p.groesse)}
              className={`border-b border-rand ${abweichung ? 'font-semibold border-l-4 border-text' : ''}`}
            >
              <td role="cell" data-label="Getränk" className="py-2"><Getraenkename bezeichnung={p.bezeichnung} groesse={p.groesse} /></td>
              <td role="cell" data-label="Gruppe" className="unter py-2">{p.kategorieName}</td>
              {p.gezaehlt ? (
                <>
                  <td role="cell" data-label="Erwartet" className="zahl unter benannt py-2 font-zahl tabular-nums">{p.sollMenge} Stück</td>
                  <td role="cell" data-label="Gezählt" className="zahl unter benannt py-2 font-zahl tabular-nums">{p.istMenge} Stück</td>
                  <td role="cell" data-label="Unterschied" data-kurz="Unterschied" className="zahl wert py-2 font-zahl tabular-nums">{p.differenz} Stück</td>
                  <td role="cell" data-label="Einkaufspreis je Flasche" className="zahl unter benannt py-2">
                    <Betrag cent={p.einkaufspreisCent} unbekannt="unbekannt" />
                  </td>
                  <td role="cell" data-label="Unterschied in Euro" className="zahl unter benannt py-2">
                    <Betrag cent={p.differenzCent} unbekannt="unbekannt" />
                  </td>
                </>
              ) : (
                <td role="cell" data-label="Zählung" colSpan={5} className="zahl wert py-2 font-normal! text-text-schwach">
                  nicht gezählt
                </td>
              )}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
