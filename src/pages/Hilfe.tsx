import { Fragment, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { hatMindestensRolle } from '../auth/rollen'
import { useSession } from '../auth/useSession'
import { Rueckweg } from '../components/Rueckweg'
import { Versionsnummer } from '../components/Versionsnummer'
import { Hilfeabschnitt } from '../hilfe/Hilfeabschnitt'
import type { Kartenzustand } from '../hilfe/Hilfeabschnitt'
import { Hilfekarte } from '../hilfe/Hilfekarte'
import { EINSTIEG, GLOSSAR, HILFE } from '../hilfe/inhalt'
import type { Hilfekennung, Kartenkennung } from '../hilfe/inhalt'
import { SUCHTEXT } from '../hilfe/suchindex'
import { useTrefferHervorhebung } from '../hilfe/useTrefferHervorhebung'
import { alleMenuepunkte, sichtbareNavigation } from '../lib/navigation'
import { enthaeltAlle, suchwoerter } from '../lib/suche'
import { Installationshinweis } from '../components/Installationshinweis'
import { Neuigkeitenhinweis, Neuigkeitenliste } from '../hilfe/Neuigkeitenhinweis'

/**
 * Die Kennungen, die eine Karte sein koennen — fuer den Sprunganker aus der
 * Adresszeile, der jede Zeichenkette tragen kann. Aus HILFE abgeleitet, nicht
 * abgeschrieben: Faellt ein Punkt weg, faellt er hier mit.
 */
const KARTEN: ReadonlySet<string> = new Set(['einstieg', 'begriffe', 'neuigkeiten', ...Object.keys(HILFE)])

function istKartenkennung(kennung: string): kennung is Kartenkennung {
  return KARTEN.has(kennung)
}

/**
 * Die Hilfe (F-71, Etappe 16; Karten seit Spezifikation 2.4).
 *
 * SIE FILTERT SELBST und haengt deshalb ausserhalb von RequireRolle: Jede
 * angemeldete Rolle darf sie oeffnen und sieht genau die Karten zu den
 * Punkten, die ihr die Navigation zeigt. Beides kommt aus derselben Liste
 * (src/lib/navigation.ts) — ein zweiter Rollenfilter waere eine zweite
 * Fassung derselben Ordnung, die wegdriften kann.
 *
 * DIE KARTEN SIND DIE INHALTSLISTE: in Navigationsreihenfolge, die
 * Gruppennamen als Zwischenzeile (<p>, KEIN Heading — die Proben zaehlen
 * jedes h2 als Karte). Eine gesonderte Liste gibt es seit 2.4 nicht mehr.
 *
 * EIN ZUSTAND, KEIN SCHNAPPSCHUSS: `hand` ist, was die Person von Hand
 * geoeffnet hat (Start: der Einstieg). Ob eine Karte offen ist, wird daraus
 * je Render ABGELEITET, und die Suche legt sich als Filter darueber: Eine
 * Karte mit Treffer ist offen, eine ohne Treffer verborgen (Attribut
 * hidden), und beim Leeren der Suche gilt von selbst wieder der Handzustand.
 * Kein Effekt schreibt `hand` um — sonst muesste ein zweiter es beim Leeren
 * zurueckschreiben, und der wuesste nicht mehr, was vorher galt.
 *
 * DIE SUCHE ist die der Kasse (R145, src/lib/suche.ts): wortweise, jedes
 * Wort muss vorkommen, Gross- und Kleinschreibung egal. Sie liest den Index
 * aus src/hilfe/suchindex.ts, nicht das DOM. Die Statuszeile nennt die Zahl
 * der Treffer oder den Suchtext in seiner Schreibweise — wie
 * „Keine Artikel zu …“ in der Kasse. Die Treffer im Text hebt
 * useTrefferHervorhebung hervor, wo der Browser die Highlight-API hat; der
 * Behaelter der Karten ist ihre Wurzel, damit Suchfeld und Statuszeile
 * aussen vor bleiben.
 *
 * DER SPRUNG. main.tsx laedt App dynamisch; versucht der Browser seinen
 * eigenen Sprung auf #artikel, gibt es das Element noch nicht. Also hier:
 * beim Mount und bei jedem hashchange nimmt die Seite das Ziel in `hand` und
 * scrollt nach dem Commit hin. scrollIntoView?.() mit Fragezeichen: jsdom
 * kennt die Methode nicht, und ein Komponententest soll nicht an einer
 * Luecke der Testumgebung scheitern. Ein Hash, der keine Karte ist oder
 * eine, die die Rolle nicht sieht, tut nichts — Eingabe aus der Adresszeile,
 * keine Warnung noetig.
 *
 * DER RUECKWEG (Spezifikation 3.43). Wer aus einer Seite hierher springt
 * („Mehr dazu in der Hilfe“, src/hilfe/Seitenzweck.tsx), bringt `?von=` mit
 * der Kennung ihres Menuepunkts mit. Die Seite sucht sie unter den Punkten,
 * die diese Rolle sieht, und zeigt dann „Zurück zur Seite …“ zweimal: ueber
 * der Ueberschrift wie jeder Rueckweg (3.28), und als Erstes in der Karte
 * dieses Punkts, weil der Sprung die Karte an die obere Kante legt und der
 * erste dort aus dem Bild ist. Pfad und Name kommen aus der Navigation, nie
 * aus der Adresse: Ein `von` von Hand, eine fremde Kennung oder ein Punkt
 * ueber der eigenen Rolle zeigt schlicht keinen Rueckweg, wie ein Anker, der
 * keine Karte ist. Kein Sicherheitsthema (die Rechte setzt die Datenbank
 * durch), aber so fuehrt der Link nie an einen Ort, den das Menue nicht
 * anbietet.
 *
 * Ohne Props wie NichtGefunden.tsx: Die Seite liest keine Daten, sie liest
 * Text aus dem Bundle.
 */
export function Hilfe() {
  const { profil } = useSession()
  const eintraege = sichtbareNavigation((ab) => hatMindestensRolle(profil?.rolle, ab)).filter(
    // Die Hilfe selbst faellt heraus: Eine Karte „Hilfe" auf der Hilfeseite
    // erklaerte das, was die Leserin gerade offen hat.
    (eintrag) => !(eintrag.art === 'punkt' && eintrag.kennung === 'hilfe'),
  )
  const [parameter] = useSearchParams()
  const von = parameter.get('von')
  const herkunft = alleMenuepunkte(eintraege).find((punkt) => punkt.kennung === von)
  const rueckweg = herkunft && <Rueckweg zu={herkunft.zu} text={`Zurück zur Seite „${herkunft.text}“`} />
  const [hand, setHand] = useState<ReadonlySet<Kartenkennung>>(() => new Set(['einstieg']))
  // Als Objekt, nicht als Kennung: Ein zweiter Sprung auf dieselbe Karte (die
  // Versionszeile, 3.64) ist ein neuer Wert und scrollt erneut.
  const [sprung, setSprung] = useState<{ kennung: Kartenkennung } | null>(null)
  const [suche, setSuche] = useState('')

  const woerter = suchwoerter(suche)
  const sucht = woerter.length > 0
  const trifft = (kennung: Kartenkennung) => !sucht || enthaeltAlle(SUCHTEXT[kennung], woerter)
  // Die Karten dieser Rolle, in Seitenreihenfolge — fuer die Statuszeile.
  const karten: Kartenkennung[] = [
    'einstieg',
    ...alleMenuepunkte(eintraege).map((punkt) => punkt.kennung as Hilfekennung),
    'begriffe',
    'neuigkeiten',
  ]
  const treffer = sucht ? karten.filter(trifft).length : 0
  const kartenBehaelter = useRef<HTMLDivElement>(null)
  useTrefferHervorhebung(woerter, kartenBehaelter)

  function wechsle(kennung: Kartenkennung, offen: boolean) {
    setHand((vorher) => {
      // Dasselbe Set zurueck, wenn sich nichts aendert: kein Render umsonst.
      if (vorher.has(kennung) === offen) return vorher
      const nachher = new Set(vorher)
      if (offen) nachher.add(kennung)
      else nachher.delete(kennung)
      return nachher
    })
  }

  function karte(kennung: Kartenkennung): Kartenzustand {
    const passt = trifft(kennung)
    return {
      offen: sucht && passt ? true : hand.has(kennung),
      verborgen: sucht && !passt,
      onWechsel: (offen) => wechsle(kennung, offen),
    }
  }

  useEffect(() => {
    // Idempotent, weil StrictMode den Effekt zweimal laufen laesst: Ein Set
    // nimmt dieselbe Kennung nur einmal.
    function folgeAnker() {
      const kennung = window.location.hash.replace('#', '')
      if (!istKartenkennung(kennung)) return
      // Wer einem Anker folgt, will die Karte sehen — nicht eine Suche, die
      // sie gerade verbirgt.
      setSuche('')
      setHand((vorher) => (vorher.has(kennung) ? vorher : new Set(vorher).add(kennung)))
      setSprung({ kennung })
    }
    folgeAnker()
    window.addEventListener('hashchange', folgeAnker)
    return () => window.removeEventListener('hashchange', folgeAnker)
  }, [])

  // Die Versionszeile (3.64) springt innerhalb der Seite. Steht der Hash schon
  // auf #neuigkeiten, feuert der Browser kein hashchange, und eine zugeklappte
  // oder von der Suche verborgene Karte bliebe zu. Deshalb derselbe Sprung
  // noch einmal per Klick.
  function springeZuNeuigkeiten() {
    setSuche('')
    setHand((vorher) => (vorher.has('neuigkeiten') ? vorher : new Set(vorher).add('neuigkeiten')))
    setSprung({ kennung: 'neuigkeiten' })
  }

  // Getrennt vom Effekt darueber: Erst nach dem Commit ist die Karte offen,
  // und erst dann lohnt das Scrollen.
  useEffect(() => {
    if (sprung === null) return
    document.getElementById(sprung.kennung)?.scrollIntoView?.()
  }, [sprung])

  return (
    <div className="flex flex-col gap-4">
      {rueckweg}
      <h1 className="text-xl font-semibold">Hilfe</h1>

      {/* Spezifikation 3.64: einmal nach einer neuen Version, bis dieses Geraet
          „Gelesen“ waehlt. Ueber der Suche, damit er nicht unter den Karten
          verschwindet. Leer, wenn nichts Neues da ist. */}
      <Neuigkeitenhinweis />

      {/* Wie das Suchfeld der Kasse (Kacheln.tsx): Beschriftung nur fuer
          Screenreader, am Bildschirm sagt der Platzhalter alles. min-h-touch
          und nicht -kasse — das ist keine Tresenseite. */}
      <label className="flex flex-col gap-1">
        <span className="sr-only">Hilfe durchsuchen</span>
        <input
          type="search"
          autoComplete="off"
          placeholder="Hilfe durchsuchen"
          value={suche}
          onChange={(e) => setSuche(e.target.value)}
          className="min-h-touch w-full rounded-kachel border border-feldrand bg-flaeche px-3"
        />
      </label>

      {/* Der Satz entsteht mit seinem Text, role="status" statt alert (R37);
          ohne Suche gibt es ihn nicht. */}
      {sucht && (
        <p role="status" className="text-text-schwach">
          {treffer === 0
            ? `Kein Abschnitt zu „${suche.trim()}“.`
            : treffer === 1
              ? '1 Abschnitt passt.'
              : `${treffer} Abschnitte passen.`}
        </p>
      )}

      <div ref={kartenBehaelter} className="flex flex-col gap-2">
        <Hilfekarte kennung="einstieg" titel="Erste Schritte" {...karte('einstieg')}>
          {/* Spezifikation 3.61: das Angebot zum Installieren, wo der Browser
              es macht; der Absatz in EINSTIEG ist der Rueckfall. */}
          <Installationshinweis />
          {EINSTIEG}
        </Hilfekarte>

        {eintraege.map((eintrag) =>
          eintrag.art === 'punkt' ? (
            <Hilfeabschnitt
              key={eintrag.kennung}
              punkt={eintrag}
              // Die Kennung ist der Schluessel in HILFE; „hilfe" ist oben
              // herausgefiltert, und satisfies stellt sicher, dass es zu jeder
              // uebrigen Kennung einen Abschnitt gibt.
              inhalt={HILFE[eintrag.kennung as Hilfekennung]}
              darf={hatMindestensRolle}
              rueckweg={eintrag === herkunft ? rueckweg : undefined}
              {...karte(eintrag.kennung as Hilfekennung)}
            />
          ) : (
            <Fragment key={eintrag.kennung}>
              {/* Verborgen, sobald keine Karte der Gruppe passt: Ein
                  Gruppenname ueber nichts waere eine leere Zusage. */}
              <p
                hidden={!eintrag.punkte.some((punkt) => trifft(punkt.kennung as Hilfekennung))}
                className="mt-2 text-text-schwach"
              >
                {eintrag.text}
              </p>
              {eintrag.punkte.map((punkt) => (
                <Hilfeabschnitt
                  key={punkt.kennung}
                  punkt={punkt}
                  inhalt={HILFE[punkt.kennung as Hilfekennung]}
                  darf={hatMindestensRolle}
                  rueckweg={punkt === herkunft ? rueckweg : undefined}
                  {...karte(punkt.kennung as Hilfekennung)}
                />
              ))}
            </Fragment>
          ),
        )}

        {/* Rollenneutral: Die Begriffe erklaeren, was die Spezifikation in
            Abschnitt 2 nicht definiert, und gelten fuer jede Rolle. */}
        <Hilfekarte kennung="begriffe" titel="Begriffe" {...karte('begriffe')}>
          {/* Bei 200 % Schrift ragten lange Woerter aus der Karte. Getrennt
              wird nur dann, wie in Rueckweg.tsx (Spez 3.110), und erst ab
              10 Zeichen; Safari kennt die Grenze nicht und trennt oefter. */}
          <div className="@container">
            <dl className="flex flex-col gap-2 wrap-break-word [hyphenate-limit-chars:10] @max-[14rem]:hyphens-auto">
              {GLOSSAR.map((eintrag) => (
                <div key={eintrag.begriff}>
                  <dt className="font-medium">{eintrag.begriff}</dt>
                  <dd>{eintrag.erklaerung}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Hilfekarte>

        {/* Spezifikation 3.64: rollenneutral wie die Begriffe, und wie sie eine
            Karte ohne Menuepunkt. Anders als die Installation (3.60) bekommt
            sie eine eigene Karte: Sie ist kein Handgriff einer Seite, sondern
            eine eigene Auskunft, und die Versionszeile darunter springt hierher. */}
        <Hilfekarte kennung="neuigkeiten" titel="Was ist neu" {...karte('neuigkeiten')}>
          <Neuigkeitenliste woerter={woerter} />
        </Hilfekarte>
      </div>

      <Versionsnummer className="mt-6" zu="#neuigkeiten" onClick={springeZuNeuigkeiten} />
    </div>
  )
}
