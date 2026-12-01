import { Betrag } from '../components/Betrag'
import { formatiereUhrzeit, formatiereZeitpunkt } from '../lib/datetime'
import { bargeldbeschriftung, TRESOR_MARKE } from './saetze'
import type { Bargeldzeile } from './typen'

/**
 * Die Geldeintraege einer Abrechnung, je Eintrag zweizeilig wie ein
 * Kontoauszug (Entscheidung des Projektinhabers vom 25.11.2026, Vorschlag B):
 *
 *   Geld entnommen · Feier            200,00 €
 *   19:11 · andy.rautenberg
 *   An Brian
 *
 * Oben der Vorgang links und der Betrag rechts, darunter klein Uhrzeit und
 * Name, darunter die Bemerkung. Bis hierher war die Zeile eine fliessende
 * Reihe mit flex-wrap; je nach Laenge von Vorgang und Name rutschten Betrag
 * und Uhrzeit an eine andere Stelle, und nichts stand untereinander.
 *
 * EIN BAUSTEIN FUER ZWEI STELLEN: die laufende Abrechnung (pages/Abschluss.tsx)
 * und die Detailansicht frueherer Abrechnungen (Abschlussdetail.tsx). Beide
 * zeigen dieselben Eintraege und sollen gleich aussehen.
 *
 * „übergeben am …“ nur, wenn der Uebergabezeitpunkt ein anderer ist als die
 * Buchung: Bei einer Sofortuebergabe stuende sonst zweimal dieselbe Uhrzeit.
 * Eine fehlende Bemerkung entfaellt ganz; ein Platzhalter waere am Bildschirm
 * ein Strich. Seit 3.51 fehlt sie nur noch in alten Zeilen, die vor der
 * Kommentarpflicht gebucht wurden.
 *
 * Der Betrag steht mit `shrink-0` und `tabular-nums` (aus <Betrag>) rechts,
 * damit die Betraege aller Eintraege buendig untereinander stehen. Der Vorgang
 * darf umbrechen (`min-w-0`), der Betrag nie.
 */
export function Bargeldliste({ zeilen, laedtNach = false }: { zeilen: Bargeldzeile[]; laedtNach?: boolean }) {
  return (
    <ul aria-busy={laedtNach || undefined} className="flex flex-col">
      {zeilen.map((zeile) => {
        const zweiteZeile = [
          formatiereUhrzeit(zeile.gebuchtAm),
          zeile.person,
          zeile.uebergebenAm !== null && zeile.uebergebenAm !== zeile.gebuchtAm
            ? `${TRESOR_MARKE} ${formatiereZeitpunkt(zeile.uebergebenAm)}`
            : null,
          zeile.nachtraeglich ? 'nachgetragen' : null,
        ].filter((teil): teil is string => teil !== null)
        return (
          <li key={zeile.id} className="flex flex-col gap-0.5 border-b border-rand py-2">
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 font-medium">{bargeldbeschriftung(zeile)}</span>
              <span className="shrink-0 font-semibold">
                <Betrag cent={zeile.betragCent} />
              </span>
            </div>
            <span className="text-sm text-text-schwach">{zweiteZeile.join(' · ')}</span>
            {zeile.kommentar !== null && <span className="text-sm">{zeile.kommentar}</span>}
          </li>
        )
      })}
    </ul>
  )
}
