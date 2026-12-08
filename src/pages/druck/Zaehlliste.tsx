import { Hinweis } from '../../components/Hinweis'
import { Warten } from '../../components/Warten'
import { ladeZaehlvorlage } from '../../data/inventur'
import { Druckkopf } from '../../druck/Druckkopf'
import { Druckseite } from '../../druck/Druckseite'
import { GlaeserZaehlhinweis, ZAEHL_ERKLAERUNG } from '../../inventur/Zaehlvorlage'
import { Getraenkename } from '../../components/Getraenkename'
import { heuteBerlin } from '../../lib/datetime'
import type { Kassenclient } from '../../lib/supabase'
import { useAsync } from '../../lib/useAsync'

/**
 * Die gedruckte Zaehlliste (F-65, F-67), Route /druck/zaehlliste — BLIND (R4):
 * Artikel, Kategorie, eine Leerspalte fuer die Ist-Menge, sonst nichts. Wer
 * im Lager zaehlt, sieht die erwartete Zahl nicht — beim Geld zaehlt das Haus
 * blind (kassenabschluss_periode), bei der Ware jetzt auch.
 *
 * Sie darf LIVE rechnen: „nie aus einer Live-Berechnung" (F-67) gilt dem
 * Monatsabschluss, nicht dem Arbeitspapier fuer eine Zaehlung, die noch
 * bevorsteht. Dieselbe Vorlage wie die Maske (ladeZaehlvorlage), damit beide
 * dieselben Zeilen in derselben Reihenfolge zeigen.
 *
 * KEINE .kartenliste: Ein A4-Blatt ist schmaler als 48rem, die Kartenansicht
 * wuerde drucken.
 */
export function Zaehlliste({ client }: { client: Kassenclient }) {
  const zustand = useAsync(() => ladeZaehlvorlage(client), [client])
  const heute = heuteBerlin()

  return (
    <Druckseite titel={`Zählliste ${heute}`} zurueck={{ zu: '/verwaltung/inventur', text: 'Zurück zur Inventur' }}>
      <Druckkopf titel="Zählliste" untertitel="Alle aktiven Getränke" unterschrift />

      {zustand.phase === 'laedt' && <Warten text="Zählliste wird geladen …" />}
      {zustand.phase === 'fehler' && (
        <Hinweis art="fehler" titel="Die Zählliste konnte nicht geladen werden">
          <p>{zustand.fehler.message}</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && zustand.daten.length === 0 && (
        <Hinweis art="info" titel="Keine aktiven Getränke">
          <p>Ohne aktive Getränke gibt es nichts zu zählen.</p>
        </Hinweis>
      )}
      {zustand.phase === 'bereit' && zustand.daten.length > 0 && (
        <>
        <p>{ZAEHL_ERKLAERUNG}</p>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rand">
              <th scope="col" className="py-2">Getränk</th>
              <th scope="col" className="py-2">Gruppe</th>
              <th scope="col" className="w-32 py-2">Gezählt (Stück)</th>
            </tr>
          </thead>
          <tbody>
            {zustand.daten.map((z) => (
              <tr key={z.artikelId} className="border-b border-rand">
                <td className="py-3">
                  <Getraenkename bezeichnung={z.bezeichnung} groesse={z.groesse} />
                  {/* Spez 3.78: Bei einem eingeschenkten Getraenk zaehlt die
                      Zeile Glaeser. Der Hinweis steht als eigene Zeile unter
                      dem Namen und nicht als Spalte, damit die Leerspalte
                      breit bleibt; in voller Schriftfarbe, weil das Blatt im
                      Lager gelesen wird. Er nennt keine Soll-Zahl (R4). */}
                  {z.glaeserJeFlasche > 1 && (
                    <span className="block text-sm">
                      <GlaeserZaehlhinweis glaeserJeFlasche={z.glaeserJeFlasche} />
                    </span>
                  )}
                </td>
                <td className="py-3">{z.kategorieName}</td>
                <td className="py-3" aria-label="leer" />
              </tr>
            ))}
          </tbody>
        </table>
        </>
      )}
    </Druckseite>
  )
}
