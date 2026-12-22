import type { ReactNode } from 'react'
import { Betrag } from '../components/Betrag'
import { Pfeilsymbol } from '../components/Pfeilsymbol'
import { Getraenkename } from '../components/Getraenkename'
import type { InventurVergleichZeile } from './typen'
import { zeitversatzSatz } from './vergleichstexte'

/**
 * Die Getraenke eines Inventurvergleichs (Entwurf 2026-11-29, „Oberfläche“).
 *
 * EIN EINTRAG JE GETRAENK, AUFKLAPPBAR, EIN BAUM FUER ALLE BREITEN. Zwoelf
 * Mengen und neun Betraege passen bei 390 px in keine Zeile, und
 * `kartenliste` machte daraus Karten von weit ueber 300 px Hoehe. In der
 * Zeile stehen deshalb die drei Mengen, an denen der Vergleich haengt
 * (verkauft, verbraucht, ungeklaert); alle Mengen der Rechnung und die
 * Betraege zum Einkaufs- und normalen Preis stehen in den Einzelheiten. Am
 * Telefon liegt der Name ueber den drei Zahlen, ab 48rem daneben.
 *
 * NATIV <details>/<summary> wie die Hilfekarte (src/hilfe/Hilfekarte.tsx):
 * fokussierbar, Enter und Leertaste, der Zustand wird angesagt. Den Pfeil
 * dreht `group-open:` am DOM; das Dreieck des Browsers ist weg (list-none,
 * Safari ueber das Pseudoelement). Die Einzelheiten liegen ausserhalb von
 * <summary> und bekommen so die volle Breite des Eintrags.
 *
 * NICHT GEZAEHLT IST NIE 0 (F-65, Anti-Ziel des Entwurfs). Ein fehlender
 * Betrag sagt, WARUM er fehlt: „nicht gezählt“ (in der Bis-Inventur),
 * „errechnet“ (der Anfang ist kein gezaehlter Wert), „nicht bewertet“
 * (Zeitversatz, oder Ungeklaert ohne Zaehlung in A) oder „unbekannt“ (kein
 * Preis).
 *
 * „ERRECHNET“ TRAGEN NUR ANFANG UND VERBRAUCH. Ungeklaert ist Nachgezaehlt +
 * Zwischeninventuren + Fehlt bei B und haengt nicht am Anfang; ohne Zaehlung
 * in A ist es so gezaehlt wie sonst. Die Datenbank bewertet es dann trotzdem
 * nicht in Euro, daher dort „nicht bewertet“.
 */

const NICHT_GEZAEHLT = 'nicht gezählt'
const ERRECHNET = 'errechnet'
const NICHT_BEWERTET = 'nicht bewertet'

/** Warum ein Betrag zu Ungeklaert fehlt; die Reihenfolge ist die der Regeln in der Datenbank. */
function ungeklaertOhneBetrag(z: InventurVergleichZeile): string {
  if (!z.gezaehltB) return NICHT_GEZAEHLT
  if (!z.gezaehltA) return NICHT_BEWERTET
  if (z.zeitversatz !== null && z.zeitversatz !== 0) return NICHT_BEWERTET
  return 'unbekannt'
}

function verbrauchOhneBetrag(z: InventurVergleichZeile): string {
  if (!z.gezaehltB) return NICHT_GEZAEHLT
  if (!z.gezaehltA) return ERRECHNET
  return 'unbekannt'
}

/** Der Einkaufspreis kommt aus der Bis-Inventur; ohne Zaehlung dort gibt es keinen. */
function einkaufOhneBetrag(z: InventurVergleichZeile): string {
  return z.gezaehltB ? 'unbekannt' : NICHT_GEZAEHLT
}

function Menge({ wert, errechnet = false }: { wert: number | null; errechnet?: boolean }) {
  if (wert === null) return <span className="text-text-schwach">{NICHT_GEZAEHLT}</span>
  return (
    <>
      <span className="font-zahl tabular-nums">{wert}</span>
      {errechnet && <span className="text-xs text-text-schwach"> {ERRECHNET}</span>}
    </>
  )
}

/** Eine Zahl in der Zeile, mit ihrer Beschriftung darueber. */
function Kennzahl({ beschriftung, wert, errechnet }: { beschriftung: string; wert: number | null; errechnet: boolean }) {
  return (
    <span className="flex flex-col md:items-end">
      <span className="text-xs text-text-schwach">{beschriftung}</span>
      <span>
        <span className="font-zahl tabular-nums">{wert}</span>
        {errechnet && <span className="block text-xs text-text-schwach">{ERRECHNET}</span>}
      </span>
    </span>
  )
}

function Paar({ beschriftung, children }: { beschriftung: string; children: ReactNode }) {
  return (
    // Umbruch bei sehr grosser Schrift wie in InventurVergleich.tsx (Spez 3.107).
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-0.5">
      <dt className="min-w-0 flex-1 basis-24 hyphens-auto text-text-schwach">{beschriftung}</dt>
      <dd className="ml-auto whitespace-nowrap text-right">{children}</dd>
    </div>
  )
}

const LISTE = 'grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3'

function Eintrag({ z }: { z: InventurVergleichZeile }) {
  const versatz = z.zeitversatz !== null && z.zeitversatz !== 0
  return (
    <li className="border-b border-rand">
      <details className="group">
        <summary
          className={
            'grid min-h-touch cursor-pointer list-none grid-cols-[repeat(3,minmax(0,1fr))_auto] items-center gap-x-3 gap-y-1 py-2 ' +
            'md:grid-cols-[minmax(0,1fr)_6rem_6rem_6rem_auto] [&::-webkit-details-marker]:hidden ' +
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'
          }
        >
          <span className="col-span-3 min-w-0 md:col-span-1">
            <span className="font-medium"><Getraenkename bezeichnung={z.bezeichnung} groesse={z.groesse} /></span>
            <span className="block text-xs text-text-schwach">{z.kategorieName}</span>
          </span>
          <span className="col-start-4 row-start-1 transition-transform group-open:rotate-180 md:col-start-5">
            <Pfeilsymbol offen={false} />
          </span>
          <Kennzahl beschriftung="Verkauft" wert={z.verkauft} errechnet={false} />
          {z.gezaehltB ? (
            <>
              <Kennzahl beschriftung="Verbrauch" wert={z.verbrauch} errechnet={!z.gezaehltA} />
              <Kennzahl beschriftung="Ungeklärt" wert={z.ungeklaert} errechnet={false} />
            </>
          ) : (
            <span className="col-span-2 flex flex-col md:items-end">
              <span className="text-xs text-text-schwach">Bis-Inventur</span>
              <span className="text-text-schwach">{NICHT_GEZAEHLT}</span>
            </span>
          )}
        </summary>

        <div className="flex flex-col gap-3 pb-3">
          {versatz && <p className="text-text-schwach">{zeitversatzSatz(z.zeitversatz ?? 0)}</p>}
          <dl className={LISTE}>
            <Paar beschriftung="Anfang"><Menge wert={z.anfang} errechnet={!z.gezaehltA} /></Paar>
            <Paar beschriftung="Eingekauft"><Menge wert={z.eingekauft} /></Paar>
            <Paar beschriftung="Verkauft"><Menge wert={z.verkauft} /></Paar>
            <Paar beschriftung="Bruch"><Menge wert={z.bruch} /></Paar>
            <Paar beschriftung="Nachgezählt"><Menge wert={z.nachgezaehlt} /></Paar>
            <Paar beschriftung="Zwischeninventuren"><Menge wert={z.zwischeninventuren} /></Paar>
            <Paar beschriftung="Erwartet"><Menge wert={z.sollB} errechnet={!z.gezaehltB} /></Paar>
            <Paar beschriftung="Gezählt"><Menge wert={z.istB} /></Paar>
            <Paar beschriftung="Fehlt"><Menge wert={z.fehltB} /></Paar>
            <Paar beschriftung="Zeitversatz"><Menge wert={z.zeitversatz} /></Paar>
            <Paar beschriftung="Ungeklärt"><Menge wert={z.ungeklaert} /></Paar>
            <Paar beschriftung="Verbrauch"><Menge wert={z.verbrauch} errechnet={!z.gezaehltA} /></Paar>
          </dl>
          <dl className={LISTE}>
            <Paar beschriftung="Verkauft in Euro"><Betrag cent={z.verkauftCent} /></Paar>
            <Paar beschriftung="Eingekauft in Euro"><Betrag cent={z.eingekauftCent} /></Paar>
            <Paar beschriftung="Einkaufspreis je Flasche"><Betrag cent={z.ekCent} unbekannt={einkaufOhneBetrag(z)} /></Paar>
            <Paar beschriftung="Normaler Preis je Flasche"><Betrag cent={z.vkCent} /></Paar>
            <Paar beschriftung="Bruch zum Einkaufspreis"><Betrag cent={z.bruchEkCent} unbekannt={einkaufOhneBetrag(z)} /></Paar>
            <Paar beschriftung="Bruch zum normalen Preis"><Betrag cent={z.bruchVkCent} /></Paar>
            <Paar beschriftung="Ungeklärt zum Einkaufspreis"><Betrag cent={z.ungeklaertEkCent} unbekannt={ungeklaertOhneBetrag(z)} /></Paar>
            <Paar beschriftung="Ungeklärt zum normalen Preis"><Betrag cent={z.ungeklaertVkCent} unbekannt={ungeklaertOhneBetrag(z)} /></Paar>
            <Paar beschriftung="Verbrauch zum normalen Preis"><Betrag cent={z.verbrauchVkCent} unbekannt={verbrauchOhneBetrag(z)} /></Paar>
          </dl>
        </div>
      </details>
    </li>
  )
}

export function Vergleichstabelle({ zeilen }: { zeilen: InventurVergleichZeile[] }) {
  return (
    <ul className="flex flex-col border-t border-rand text-sm">
      {zeilen.map((z) => (
        <Eintrag key={z.artikelId} z={z} />
      ))}
    </ul>
  )
}
