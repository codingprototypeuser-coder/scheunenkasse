import { useLayoutEffect, useRef } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import { Handlungssymbol } from './Handlungssymbol'
import type { Symbolname } from './Handlungssymbol'

/**
 * Ein Knopf, der eine Datei waehlen laesst, in der Bauform von Knopf (zweite
 * Betonung, N-01: mindestens 44 px).
 *
 * Ein <label> um ein verstecktes <input type="file">.
 *
 * Ohne `kamera` traegt das Feld KEIN `capture`: iOS bietet so
 * „Fotogalerie“, „Foto aufnehmen“ und „Datei auswaehlen“, auch unter
 * `Permissions-Policy camera=()` (Ergebnis 0b, am iPhone gemessen). Chrome
 * auf Android 13 und neuer zeigt dann aber nur die Fotoauswahl des Systems,
 * ohne Kamera (Spez 3.71, Issue #156; Chromium SelectFileDialog,
 * shouldUsePhotoPicker).
 *
 * Mit `kamera` traegt es `capture="environment"`: Chrome startet die
 * Kamera-App direkt, ohne Galerie, nach einer einmaligen Android-Abfrage
 * „Chrome erlauben, Bilder aufzunehmen?“; Safari auf iOS ebenso. Die
 * Permissions-Policy fragt dieser Weg nicht ab (im Emulator gemessen). Wird
 * die Kamera verweigert, oeffnet sich in Chrome nichts; deshalb steht neben
 * einem Knopf mit `kamera` immer einer ohne. `accept` muss dann rein aus
 * Bildtypen bestehen, sonst uebergeht Chrome `capture`.
 *
 * `onNichtGeoeffnet` meldet genau diesen stillen Fall: ein `cancel`, ohne
 * dass die Seite seit dem Tipp verdeckt war (kein `blur`, nicht `hidden`).
 * Im Emulator gemessen (Spez 3.71): verweigert kommt `cancel` nach etwa
 * 0,5 s ohne beides; oeffnet sich die Kamera, kommen `blur` und `hidden`
 * vor dem `cancel`. Ein gewoehnliches Abbrechen in der Kamera meldet also
 * nichts. Zusaetzlich zaehlt nur ein `cancel` binnen NICHT_GEOEFFNET_MS nach
 * dem Tipp: Ob Safari auf dem iPhone beim Oeffnen der Kamera `blur` meldet,
 * ist nicht gemessen, und ein bewusstes Abbrechen dauert laenger.
 *
 * `onAngetippt` meldet jeden Tipp, damit die Seite einen alten Hinweis
 * wegnehmen kann, bevor der neue Versuch ausgeht.
 *
 * Ein inline-Label traegt kein min-height; darum immer inline-flex.
 * `disabled` sitzt am Eingabefeld, also greifen Sperre und Fokus ueber
 * `has-*` am Label. `has-focus-visible` statt `focus-within`, damit der
 * Rahmen nach dem Tippen nicht stehen bleibt.
 */
/** Spez 3.71: verweigert kam `cancel` im Emulator nach 0,4 bis 0,6 s. */
const NICHT_GEOEFFNET_MS = 2000

export function Dateiknopf({
  children,
  symbol,
  accept,
  disabled = false,
  kamera = false,
  hauptAmTelefon = false,
  onDatei,
  onNichtGeoeffnet,
  onAngetippt,
}: {
  children: ReactNode
  symbol?: Symbolname
  accept: string
  disabled?: boolean
  kamera?: boolean
  /** Unter 48rem in der Hauptfarbe (Spez 3.97), darueber wie sonst. */
  hauptAmTelefon?: boolean
  onDatei: (datei: File) => void
  onNichtGeoeffnet?: () => void
  onAngetippt?: () => void
}) {
  const feld = useRef<HTMLInputElement>(null)
  // Ob die Seite seit dem letzten Tipp verdeckt war; null = kein Tipp offen.
  const verdeckt = useRef<boolean | null>(null)
  const angetipptUm = useRef(0)
  const rueckrufe = useRef({ onNichtGeoeffnet, onAngetippt })
  // Beide als Layout-Effekt, also im selben Durchlauf wie das Einhaengen: Ein
  // passiver Effekt laeuft erst spaeter, und ein Tipp davor kaeme nirgends an
  // (in der CI am 09.12.2026 einmal rot, gezeigt im Test „Lauscher beim
  // Einhaengen“ in Dateiknopf.dom.test.tsx).
  useLayoutEffect(() => {
    rueckrufe.current = { onNichtGeoeffnet, onAngetippt }
  })

  useLayoutEffect(() => {
    const eingabe = feld.current
    if (eingabe === null) return
    const merkeVerdeckt = () => {
      if (verdeckt.current === false) verdeckt.current = true
    }
    const sichtbarkeit = () => {
      if (document.visibilityState === 'hidden') merkeVerdeckt()
    }
    const angetippt = () => {
      verdeckt.current = false
      angetipptUm.current = performance.now()
      rueckrufe.current.onAngetippt?.()
    }
    // React kennt `cancel` nur am <dialog>; am Dateifeld haengt er direkt.
    const abgebrochen = () => {
      const warVerdeckt = verdeckt.current
      verdeckt.current = null
      const schnell = performance.now() - angetipptUm.current <= NICHT_GEOEFFNET_MS
      if (warVerdeckt === false && schnell) rueckrufe.current.onNichtGeoeffnet?.()
    }
    eingabe.addEventListener('click', angetippt)
    eingabe.addEventListener('cancel', abgebrochen)
    window.addEventListener('blur', merkeVerdeckt)
    document.addEventListener('visibilitychange', sichtbarkeit)
    return () => {
      eingabe.removeEventListener('click', angetippt)
      eingabe.removeEventListener('cancel', abgebrochen)
      window.removeEventListener('blur', merkeVerdeckt)
      document.removeEventListener('visibilitychange', sichtbarkeit)
    }
  }, [])


  function geaendert(e: ChangeEvent<HTMLInputElement>) {
    const eingabe = e.currentTarget
    verdeckt.current = null
    const datei = eingabe.files?.[0]
    if (datei !== undefined) onDatei(datei)
    // Leeren, damit dasselbe Foto erneut waehlbar ist (sonst kein change).
    eingabe.value = ''
  }

  return (
    <label
      className={
        'inline-flex min-h-touch cursor-pointer items-center justify-center gap-2 rounded-kachel ' +
        'border border-rand bg-flaeche px-4 font-medium text-text max-md:px-2 ' +
        'has-disabled:cursor-not-allowed has-disabled:opacity-50 ' +
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primaer' +
        (hauptAmTelefon ? ' max-md:border-primaer max-md:bg-primaer max-md:text-primaer-text' : '')
      }
    >
      {symbol !== undefined && <Handlungssymbol name={symbol} />}
      {children}
      <input
        ref={feld}
        type="file"
        accept={accept}
        capture={kamera ? 'environment' : undefined}
        disabled={disabled}
        onChange={geaendert}
        className="sr-only"
      />
    </label>
  )
}
