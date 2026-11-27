import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

/**
 * Liest den Suchparameter `aktion` (Schnellfelder, siehe navigation.ts).
 *
 * `aktion` ist null, wenn der Parameter fehlt oder nicht in `erlaubt` steht:
 * Ein unbekannter Wert aus einer fremden Adresse oeffnet nichts.
 *
 * `erledigt()` entfernt nur diesen einen Parameter und ersetzt den
 * Verlaufseintrag (`replace`). Ohne Ersetzen fuehrte "Zurueck" auf die Adresse
 * mit `aktion` und oeffnete den Dialog ein zweites Mal.
 */
export function useAktion<K extends string>(
  erlaubt: readonly K[],
): { aktion: K | null; erledigt: () => void } {
  const [suche, setSuche] = useSearchParams()
  const roh = suche.get('aktion')
  const aktion = erlaubt.find((k) => k === roh) ?? null

  const erledigt = useCallback(() => {
    setSuche(
      (alt) => {
        const neu = new URLSearchParams(alt)
        neu.delete('aktion')
        return neu
      },
      { replace: true },
    )
  }, [setSuche])

  return { aktion, erledigt }
}
