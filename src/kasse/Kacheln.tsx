import { useId, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { Betrag } from '../components/Betrag'
import { enthaeltAlle, suchwoerter } from '../lib/suche'
import { anzeigename } from './bonReducer'
import { KEIN_PREIS_SATZ, NACHLADEN_SATZ, keineTrefferSatz } from './saetze'
import type { Kassenartikel } from './typen'

/**
 * Suche, Kategorie-Reiter, Kachelraster und Trefferliste. KENNT KEINE
 * DATENQUELLE: Artikel und Preise kommen als Props — heute aus useAsync der
 * Seite, in Etappe 7 aus einem Kanal. Die Grenze, die Etappe 7 braucht, ist
 * damit gezogen (Entwurf, „Architektur“).
 *
 * Die Kachel traegt KEIN aria-label: Ihr zugaenglicher Name entsteht aus dem
 * Inhalt, und dort steht der Preis ueber <Betrag> — kein Geldbetrag wird je
 * als Zeichenkette gebaut. Aus demselben Grund stehen die Saetze nicht hier,
 * sondern kommen aus saetze.ts.
 *
 * Ruling R145: Suche wortweise im Anzeigenamen, Reiterwahl abgeleitet statt
 * per Effekt zurueckgesetzt. Die Wortregel selbst liegt in src/lib/suche.ts,
 * seit die Hilfeseite dieselbe braucht.
 */

interface Kategorie {
  id: string
  name: string
  sortierung: number
}

function kategorienAus(artikel: Kassenartikel[]): Kategorie[] {
  const gesehen = new Map<string, Kategorie>()
  for (const a of artikel) {
    if (!gesehen.has(a.kategorieId)) {
      gesehen.set(a.kategorieId, {
        id: a.kategorieId,
        name: a.kategorieName,
        sortierung: a.kategorieSortierung,
      })
    }
  }
  return [...gesehen.values()].sort(
    (a, b) => a.sortierung - b.sortierung || a.name.localeCompare(b.name, 'de-DE'),
  )
}

function passt(artikel: Kassenartikel, woerter: readonly string[]): boolean {
  return enthaeltAlle(anzeigename(artikel), woerter)
}

/** „Bestand −2“ mit echtem Minuszeichen — die Zahl steht als Text, nie nur als Farbe. */
function bestandText(menge: number): string {
  return `Bestand ${String(menge).replace('-', '−')}`
}

function Bestandsmarke({ artikel }: { artikel: Kassenartikel }) {
  // Nur unter Mindestbestand (N-03): eine Zahl an JEDER Kachel waere Laerm.
  if (!artikel.unterMindestbestand) return null
  const flaeche = artikel.negativ ? 'bg-gefahr' : 'bg-mindestbestand'
  return (
    <span
      className={`flex items-center gap-1 rounded-kachel px-2 py-1 text-sm text-primaer-text ${flaeche}`}
    >
      <span aria-hidden="true">{artikel.negativ ? '⚠' : '▼'}</span>
      <span>{bestandText(artikel.menge)}</span>
      {/* Flaeche, Symbol und Zahl — und fuer den Screenreader das Wort dazu. */}
      <span className="sr-only">{artikel.negativ ? 'unter null' : 'knapp'}</span>
    </span>
  )
}

/**
 * Wie oft das Getraenk im offenen Bon ist (Spezifikation 3.94). Im Raster sitzt
 * die Marke auf der Ecke, in der flachen Trefferzeile steht sie hinter dem
 * Preis, weil sie ihn dort sonst anschnitte. Sie steht als LETZTES in der
 * Kachel: Der zugaengliche Name beginnt weiter mit dem Getraenk.
 */
function Mengenmarke({ menge, zeile }: { menge: number; zeile: boolean }) {
  return (
    <span
      className={
        'flex h-7 min-w-7 items-center justify-center rounded-full bg-primaer px-1.5 font-zahl font-bold text-primaer-text ' +
        (zeile ? 'shrink-0' : 'absolute -top-2 -right-2')
      }
    >
      <span aria-hidden="true">{menge}</span>
      <span className="sr-only">{menge} im Bon</span>
    </span>
  )
}

function Kachel({
  artikel,
  preisCent,
  menge,
  gesperrt,
  zeile,
  onAntippen,
}: {
  artikel: Kassenartikel
  preisCent: number | undefined
  /** Menge im offenen Bon, 0 heisst: keine Marke. */
  menge: number
  gesperrt: boolean
  /** true: Zeile der Trefferliste (flach), false: Kachel im Raster. */
  zeile: boolean
  onAntippen: (artikel: Kassenartikel, preisCent: number) => void
}) {
  const ohnePreis = preisCent === undefined
  const inaktiv = ohnePreis || gesperrt
  const form = zeile
    ? 'flex min-h-touch-kasse w-full items-center justify-between gap-3 px-3'
    : 'relative flex min-h-24 flex-col items-start justify-between gap-1 p-3'
  // Der Ring liegt als Schatten aussen an: Ein breiterer Rand schoebe den
  // Inhalt beim ersten Antippen um einen Pixel.
  const rand = menge > 0 ? 'border-primaer ring-1 ring-primaer' : 'border-rand'
  return (
    <button
      type="button"
      // Kein disabled (Ruling R46/R84): die Kachel behaelt den Fokus, damit
      // schnelles Weitertippen geht; die Wache steht im Handler.
      aria-disabled={inaktiv || undefined}
      onClick={() => {
        if (inaktiv || preisCent === undefined) return
        onAntippen(artikel, preisCent)
      }}
      className={
        `${form} touch-manipulation rounded-kachel border ${rand} bg-flaeche text-left ` +
        // Ohne Preis verblasst nur der Name: Der Satz sagt, warum die Kachel
        // nichts tut, und muss am Tresen lesbar bleiben (Spez 3.105).
        `${ohnePreis ? '' : 'aria-disabled:opacity-50'} ` +
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primaer'
      }
    >
      <span className={`flex max-w-full min-w-0 flex-col hyphens-auto wrap-anywhere ${ohnePreis ? 'opacity-50' : ''}`}>
        <span className="font-medium">{artikel.bezeichnung}</span>
        {artikel.groesse !== null && (
          <span className="whitespace-nowrap text-sm text-text-schwach">{artikel.groesse}</span>
        )}
      </span>
      {/* In der Kachel links buendig: Rechtsbuendig rueckte der Preis zur
          Seite, sobald eine Bestandsmarke darunter stand (Spez 3.101). */}
      <span className={`flex flex-col gap-1 ${zeile ? 'items-end' : 'items-start'}`}>
        {ohnePreis ? <span className="text-sm">{KEIN_PREIS_SATZ}</span> : <Betrag cent={preisCent} />}
        <Bestandsmarke artikel={artikel} />
      </span>
      {menge > 0 && <Mengenmarke menge={menge} zeile={zeile} />}
    </button>
  )
}

export function Kacheln({
  artikel,
  preise,
  mengen,
  laedtNach,
  gesperrt,
  onAntippen,
  aktion,
}: {
  artikel: Kassenartikel[]
  preise: Map<string, number>
  /** Menge im offenen Bon je Getraenk; was fehlt, ist nicht im Bon. */
  mengen: ReadonlyMap<string, number>
  laedtNach: boolean
  gesperrt: boolean
  onAntippen: (artikel: Kassenartikel, preisCent: number) => void
  /**
   * Was rechts neben dem Suchfeld steht — heute der Knopf „Kasse neu laden“.
   *
   * ALS SLOT und nicht als eigenes Prop je Handlung: Dieser Baustein soll
   * nicht wissen, was die Seite dort unterbringt; er gibt nur den Platz.
   */
  aktion?: ReactNode
}) {
  const [suche, setSuche] = useState('')
  const [gewaehlt, setGewaehlt] = useState<string | null>(null)
  const kennung = useId()

  const kategorien = kategorienAus(artikel)
  // Abgeleitet, nicht per Effekt (Ruling R145): Fehlt die gewaehlte Kategorie
  // nach einem Nachladen, gilt von selbst wieder die erste.
  const aktive = kategorien.find((k) => k.id === gewaehlt) ?? kategorien[0]
  const woerter = suchwoerter(suche)
  const sucht = woerter.length > 0
  const treffer = sucht ? artikel.filter((a) => passt(a, woerter)) : []
  const imRaster = aktive === undefined ? [] : artikel.filter((a) => a.kategorieId === aktive.id)

  function beiPfeiltaste(ereignis: KeyboardEvent<HTMLButtonElement>, index: number) {
    const letzte = kategorien.length - 1
    let ziel: number | null = null
    if (ereignis.key === 'ArrowRight') ziel = Math.min(index + 1, letzte)
    if (ereignis.key === 'ArrowLeft') ziel = Math.max(index - 1, 0)
    if (ereignis.key === 'Home') ziel = 0
    if (ereignis.key === 'End') ziel = letzte
    if (ziel === null) return
    ereignis.preventDefault()
    const kategorie = kategorien[ziel]
    if (kategorie === undefined) return
    setGewaehlt(kategorie.id)
    document.getElementById(`${kennung}-tab-${kategorie.id}`)?.focus()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Suchfeld und Aktion in EINER Reihe. Am Handy ist die Hoehe das
          knappe Gut: Bei 620 px sichtbarer Flaeche blieben dem Kachelraster
          einmal sieben Pixel, weil sich darueber Kopf, Navigation,
          Titelzeile, Preislistenzeile, Suche und Kategorien stapelten
          (gemessen am 08.09.2026). Jede Zeile, die eine andere mitbenutzt,
          gewinnt rund fuenfzig Pixel — eine halbe Kachelreihe.

          Die Beschriftung steht nur noch fuer Screenreader da: Ein Suchfeld
          mit Platzhalter ist am Bildschirm selbsterklaerend, im Baum der
          Barrierefreiheit waere es ohne Namen ein namenloses Feld.

          UMBRUCH NUR, WENN ES NICHT PASST (Handabnahme 25.11.2026): Seit
          „Festpreise“ fuer Verwalter neben dem Neuladen-Knopf steht, blieben
          dem Suchfeld am Telefon hochkant (390 px) nur 149 px, und der
          Platzhalter las sich „Getränk suche“. `min-w-44` (176 px) haelt ihn
          ganz; reicht der Platz dafuer nicht, rueckt die Knopfgruppe als
          Ganzes in eine zweite Zeile, und das Suchfeld wird voll breit. Das
          trifft nur das Telefon hochkant mit beiden Knoepfen, wo die Hoehe
          reicht; quer (852 px) und mit dem Neuladen-Knopf allein bleibt es
          eine Zeile. Die Gruppe haelt zusammen (`shrink-0`), sonst stuende
          der Neuladen-Knopf allein unten. Das Symbol ersetzt das Wort
          „Festpreise“ dabei nicht (N-16). */}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-[min(100%,11rem)] flex-1 flex-col gap-1">
          <span className="sr-only">Getränk suchen</span>
          <input
            type="search"
            autoComplete="off"
            placeholder="Getränk suchen"
            value={suche}
            onChange={(e) => setSuche(e.target.value)}
            className="min-h-touch-kasse w-full rounded-kachel border border-feldrand bg-flaeche px-3"
          />
        </label>
        {aktion !== undefined && <div className="ml-auto flex max-w-full shrink-0 flex-wrap items-end justify-end gap-2">{aktion}</div>}
      </div>

      {/* Wie „Der Bestand wird neu geladen …“ in Bestand.tsx (Ruling R85): der
          Satz entsteht mit seinem Text, role="status" statt alert (R37). */}
      {laedtNach && (
        <p role="status" className="text-text-schwach">
          {NACHLADEN_SATZ}
        </p>
      )}

      {sucht ? (
        treffer.length === 0 ? (
          <p className="text-text-schwach">{keineTrefferSatz(suche.trim())}</p>
        ) : (
          <ul
            className="flex min-h-0 flex-col gap-2 overflow-y-auto"
            aria-busy={laedtNach || undefined}
          >
            {treffer.map((a) => (
              <li key={a.id}>
                <Kachel
                  artikel={a}
                  preisCent={preise.get(a.id)}
                  menge={mengen.get(a.id) ?? 0}
                  gesperrt={gesperrt}
                  zeile
                  onAntippen={onAntippen}
                />
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div role="tablist" aria-label="Gruppen" className="flex flex-wrap gap-1">
            {kategorien.map((k, index) => {
              const gewaehltJetzt = aktive?.id === k.id
              return (
                <button
                  key={k.id}
                  type="button"
                  role="tab"
                  id={`${kennung}-tab-${k.id}`}
                  aria-selected={gewaehltJetzt}
                  aria-controls={`${kennung}-panel`}
                  tabIndex={gewaehltJetzt ? 0 : -1}
                  onClick={() => setGewaehlt(k.id)}
                  onKeyDown={(e) => beiPfeiltaste(e, index)}
                  className={`min-h-touch-kasse rounded-kachel px-3 font-medium ${
                    gewaehltJetzt ? 'bg-primaer text-primaer-text' : 'text-text-schwach'
                  }`}
                >
                  {k.name}
                </button>
              )
            })}
          </div>
          <div
            role="tabpanel"
            id={`${kennung}-panel`}
            aria-labelledby={aktive === undefined ? undefined : `${kennung}-tab-${aktive.id}`}
            aria-busy={laedtNach || undefined}
            // `-m-2 p-2`: Die Mengenmarke steht 8 px ueber die Kachelecke
            // hinaus, und `overflow-y-auto` schnitte sie am Rasterrand ab.
            // Der Innenabstand gibt ihr den Platz, der negative Rand nimmt
            // ihn aussen zurueck; die Kacheln bleiben, wo sie waren.
            //
            // Zwei Spalten, solange jede 8rem hat, sonst eine (Spez 3.105):
            // Bei 200 % Schrift lagen Namen ueber der Nachbarkachel. Mit
            // `50% - 0.5rem` als Mindestmass werden es nie drei.
            className="-m-2 grid min-h-0 grid-cols-[repeat(auto-fill,minmax(min(100%,max(8rem,calc(50%-0.5rem))),1fr))] gap-2 overflow-y-auto p-2 md:grid-cols-3 lg:grid-cols-4"
          >
            {imRaster.map((a) => (
              <Kachel
                key={a.id}
                artikel={a}
                preisCent={preise.get(a.id)}
                menge={mengen.get(a.id) ?? 0}
                gesperrt={gesperrt}
                zeile={false}
                onAntippen={onAntippen}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
