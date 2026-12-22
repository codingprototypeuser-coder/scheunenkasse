import { Betrag } from '../components/Betrag'
import { formatiereDatum, formatiereUhrzeit, formatiereZeitpunkt } from '../lib/datetime'
import { bargeldbeschriftung, FEIER_MARKE, TRESOR_MARKE } from './saetze'
import type { Bargeldzeile } from './typen'

/**
 * Die Geldeintraege einer Abrechnung, je Eintrag zweizeilig wie ein
 * Kontoauszug (Entscheidung des Projektinhabers vom 25.11.2026, Vorschlag B):
 *
 *   Geld entnommen · Feier            200,00 €
 *   25.11., 19:11 · andy.rautenberg
 *   An Brian
 *
 * Oben der Vorgang links und der Betrag rechts, darunter klein Datum, Uhrzeit
 * und Name, darunter die Bemerkung. Der Tag steht seit 3.106 dabei: Ein
 * Zeitraum kann Wochen umfassen, und „21:18“ sagte nicht, an welchem Abend.
 * Ohne Jahr, das nennt der Kopf der Abrechnung. Bis hierher war die Zeile eine fliessende
 * Reihe mit flex-wrap; je nach Laenge von Vorgang und Name rutschten Betrag
 * und Uhrzeit an eine andere Stelle, und nichts stand untereinander.
 *
 * EIN BAUSTEIN FUER ZWEI STELLEN: die laufende Abrechnung (pages/Abschluss.tsx)
 * und die Detailansicht frueherer Abrechnungen (Abschlussdetail.tsx). Beide
 * zeigen dieselben Eintraege und sollen gleich aussehen.
 *
 * „übergeben am …“ nur, wenn der Uebergabezeitpunkt ein anderer ist als die
 * Buchung: Bei einer Sofortuebergabe stuende sonst zweimal dieselbe Uhrzeit.
 * Bei einer Pauschale (Spez 3.52) steht dort zusaetzlich „Feier am …“, das
 * Datum der Feier. Es ist nur eine Angabe; die Uhrzeit davor bleibt die
 * Buchung, nach der die Pauschale zaehlt.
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
          // Die ersten sechs Zeichen von „25.11.2026“ sind Tag und Monat.
          `${formatiereDatum(zeile.gebuchtAm).slice(0, 6)}, ${formatiereUhrzeit(zeile.gebuchtAm)}`,
          zeile.person,
          zeile.feierAm !== null ? `${FEIER_MARKE} ${formatiereZeitpunkt(zeile.feierAm)}` : null,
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
