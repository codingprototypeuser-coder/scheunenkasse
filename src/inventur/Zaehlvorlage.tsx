import { useId } from 'react'
import { weiterMitEingabetaste } from '../components/eingabetaste'
import { Hakensymbol } from '../components/Hakensymbol'
import { Klebestand } from '../components/Klebestand'
import { Knopf } from '../components/Knopf'
import { artikelName } from '../lib/artikelname'
import { Getraenkename } from '../components/Getraenkename'
import { istUnlesbar, zaehlwerk, zaehlwerkSatz } from './zaehlwerk'
import type { InventurArtikel } from './typen'

/**
 * Die Erfassungsmaske der Inventur (F-33, R1/R4). Sie ist GESTEUERT: Die
 * Seite haelt Eingaben, Sperre und die Menge der neu zu zaehlenden Zeilen;
 * dieser Baustein rendert und meldet.
 *
 * SIE STARTET LEER (R1). Nichts sieht nach gezaehlt aus; „Stimmt" traegt den
 * Soll ein, ohne die Zahl vorzugeben. Das ist die Aufloesung der Warnung in
 * src/pages/verwaltung/Zaehlung.tsx — diese Maske erbt die Vorbefuellung
 * NICHT.
 *
 * DER SOLL STEHT SICHTBAR DANEBEN (R4): Am Schreibtisch wird abgetippt, was
 * auf dem blinden Zaehlzettel steht; das Soll beeinflusst hier nur noch das
 * Abtippen, nicht die Zaehlung.
 *
 * SIE IST KEINE GRENZE. Leere Liste, doppelter Artikel, veraenderter
 * Bestand prueft inventur_buchen selbst. Was hier gesperrt wird (unlesbare
 * Eingabe), ist Bequemlichkeit — und haengt per aria-describedby am
 * Sperrgrund der Seite, damit niemand am Screenreader in einer Sackgasse
 * steht (Ruling R33 in Zaehlung.tsx).
 *
 * Ein <input type="text" inputMode="numeric"> und nicht Ganzzahlfeld — aus
 * demselben Grund wie in Zaehlung.tsx (Ruling R99): kein <form>, ein
 * Sperrgrund am Knopf statt ein Satz je Feld.
 */

export const ZAEHL_ERKLAERUNG = 'Einzelne Flaschen zählen. 3 volle Kästen zu 24 und 5 lose sind 77.'

/** Der gruene Haken allein liest sich wie „erledigt“ (Spez 3.104). */
export const HAKEN_ERKLAERUNG = 'Stimmt die erwartete Zahl, genügt ein Tipp auf den Haken.'

export const NEU_ZU_ZAEHLEN_SATZ = 'Der Bestand hat sich seit dem Zählen geändert. Bitte erneut zählen.'

/**
 * Der Zaehlhinweis eines eingeschenkten Getraenks (Spez 3.78): Ein Stueck im
 * Bestand ist dort ein Glas, gezaehlt wird also in Glaesern. Er steht neben
 * ZAEHL_ERKLAERUNG und ersetzt sie nicht.
 *
 * Ein Baustein und keine Funktion, weil diese Datei Komponenten exportiert
 * (.oxlintrc.json: neben Komponenten nur Konstanten). Er traegt nur den
 * Text; Absatz, Kennung und aria-describedby haelt die Stelle, die ihn zeigt
 * (Nachzaehlen, Inventur, Zaehlliste, Bruchdialog). Ob er ueberhaupt steht,
 * entscheidet sie ebenfalls: nur bei glaeserJeFlasche > 1.
 */
export function GlaeserZaehlhinweis({ glaeserJeFlasche }: { glaeserJeFlasche: number }) {
  return <>{`In Gläsern zählen: Eine volle Flasche sind ${glaeserJeFlasche}.`}</>
}

export function Zaehlvorlage({
  zeilen, eingaben, onEingabe, onStimmt, gesperrt, neuZuZaehlen, sperrgrundId,
}: {
  zeilen: InventurArtikel[]
  eingaben: Record<string, string>
  onEingabe: (artikelId: string, text: string) => void
  onStimmt: (artikelId: string) => void
  gesperrt: boolean
  neuZuZaehlen: ReadonlySet<string>
  sperrgrundId: string
}) {
  const werk = zaehlwerk(zeilen, eingaben)
  const erklaerungId = useId()
  // Ein useId fuer alle Glas-Hinweise; die Artikelkennung macht ihn je Zeile
  // eindeutig (kein Hook in der Schleife).
  const glasHinweisBasis = useId()

  return (
    <div className="flex flex-col gap-3">
      <p id={erklaerungId} className="text-sm text-text-schwach">
        {ZAEHL_ERKLAERUNG}
      </p>
      {/* Ein eigener Absatz und nicht Teil der Erklaerung oben: Die haengt an
          jedem Feld und wuerde dort jedes Mal mitgelesen. */}
      <p className="text-sm text-text-schwach">{HAKEN_ERKLAERUNG}</p>

      {/* Klebt oben (Spez 3.98) wie „Gezählt“ in der Abrechnung: Der Stand
          bleibt beim Tippen zu sehen, auch mit offener Tastatur.
          role="status", nicht "alert": Das Zaehlwerk aendert sich bei jedem
          Tastendruck; laut angesagt waere es Laerm (Rulings R37/R40).
          <div>, weil ein <p> bei 75 Zeichen endete (index.css). */}
      <Klebestand role="status" className="border-b border-rand py-2 font-medium">
        {zaehlwerkSatz(werk)}
      </Klebestand>

      {/* Enter springt von Zeile zu Zeile und schliesst am Ende nur die
          Tastatur; gebucht wird allein ueber den Knopf der Seite (Spez 3.50). */}
      <ul aria-label="Zählung" className="flex flex-col" onKeyDown={weiterMitEingabetaste}>
        {zeilen.map((z, platz) => {
          const name = artikelName(z.bezeichnung, z.groesse)
          const text = eingaben[z.artikelId] ?? ''
          const unlesbar = istUnlesbar(text)
          const geaendert = neuZuZaehlen.has(z.artikelId)
          // Spez 3.78: Bei einem eingeschenkten Getraenk zaehlt die Zeile
          // Glaeser. Der Hinweis steht unter der Zeile und haengt per
          // aria-describedby am Feld, zwischen der Erklaerung und dem
          // Sperrgrund. Bei ganzen Flaschen gibt es ihn nicht.
          const eingeschenkt = z.glaeserJeFlasche > 1
          const glasHinweisId = `${glasHinweisBasis}-${z.artikelId}`
          const beschreibung = [erklaerungId, eingeschenkt ? glasHinweisId : null, unlesbar ? sperrgrundId : null]
            .filter((id) => id !== null)
            .join(' ')
          return (
            <li key={z.artikelId} aria-label={name} className="flex flex-col gap-1 border-b border-rand py-2">
              {/* FELD UND HAKEN IMMER RECHTS (Spez 3.98): Vorher stand
                  „Erwartet“ in derselben umbrechenden Reihe, und bei 390 px
                  rutschte der Haken in 11 von 13 Zeilen allein nach links in
                  eine zweite. Jetzt trifft der Daumen immer dieselbe Stelle.

                  BEI GROSSER SCHRIFT RUTSCHEN BEIDE ZUSAMMEN DARUNTER (Spez
                  3.103): Neben ihnen blieben dem Namen bei 200 % und 360 px
                  noch 48 px, er zerfiel in Silben. `basis-24` ist die Breite,
                  unter der die Reihe umbricht. */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Umbruch auch im Wort, fuer ein sehr langes neben dem Feld. */}
                <div className="flex min-w-0 flex-1 basis-24 flex-col hyphens-auto wrap-anywhere">
                  <Getraenkename bezeichnung={z.bezeichnung} groesse={z.groesse} />
                  <span className="flex flex-wrap gap-x-3 text-sm text-text-schwach">
                    <span>Erwartet: {z.sollMenge} Stück</span>
                    <span>{z.kategorieName}</span>
                  </span>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  <label className="flex items-center gap-2">
                    <span className="sr-only">Gezählt (Stück) {name}</span>
                    {/* w-16 statt w-24 (Nutzerentscheidung vom 19.09.2026):
                        Ein Soll ist eine Stueckzahl (Einzeleinheiten), nie ein Geldbetrag —
                        drei bis vier Ziffern reichen, und die Zeile brach bei
                        einem langen Artikelnamen ("Becks Alkoholfrei") in
                        zwei Zeilen um, weil "Stimmt" als Wortknopf keinen
                        Platz mehr fand. */}
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      enterKeyHint={platz === zeilen.length - 1 ? 'done' : 'next'}
                      value={text}
                      disabled={gesperrt}
                      aria-invalid={unlesbar}
                      aria-describedby={beschreibung}
                      onChange={(e) => onEingabe(z.artikelId, e.target.value)}
                      className={`min-h-touch w-16 rounded-kachel border bg-flaeche px-3 text-right font-zahl tabular-nums ${
                        unlesbar ? 'border-gefahr' : 'border-feldrand'
                      }`}
                    />
                  </label>
                  {/* Bei negativem Soll (ein korrigierter Bestand kann das) schriebe
                      String(z.sollMenge) einen unlesbaren Wert ins Feld — der Knopf
                      bleibt deshalb gesperrt, kein Klick-Handler-Trick (M6).

                      ICON STATT WORT (Nutzerentscheidung vom 19.09.2026, aus
                      demselben Anlass wie das schmalere Feld oben): "Stimmt"
                      traegt seinen Namen jetzt nur noch im aria-label, seit Spez
                      3.104 mit dem Getraenk davor: Sonst stehen in der Knopfliste
                      eines Screenreaders lauter gleiche „Stimmt“. */}
                  <Knopf
                    type="button"
                    aria-label={`${name}: Stimmt`}
                    disabled={gesperrt || z.sollMenge < 0}
                    onClick={() => onStimmt(z.artikelId)}
                    className="min-w-touch shrink-0"
                  >
                    <Hakensymbol />
                  </Knopf>
                </div>
              </div>
              {/* Ausserhalb der <label>: darin gehoerte der Satz zum Namen
                  des Feldes. */}
              {eingeschenkt && (
                <p id={glasHinweisId} className="text-sm text-text-schwach">
                  <GlaeserZaehlhinweis glaeserJeFlasche={z.glaeserJeFlasche} />
                </p>
              )}
              {geaendert && <p className="text-sm text-warnung">{NEU_ZU_ZAEHLEN_SATZ}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
