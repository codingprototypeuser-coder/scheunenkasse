import { useState } from 'react'

/**
 * Welche Zeilen einer `kompaktliste` am Telefon aufgeklappt sind (Spez 3.99).
 * Mehrere zugleich: Ein Tipp schliesst nie eine andere Zeile, sonst rutschte
 * die Liste unter dem Finger weg.
 */
export function useOffeneZeilen() {
  const [offen, setOffen] = useState<ReadonlySet<string>>(new Set())
  function klappe(kennung: string) {
    setOffen((bisher) => {
      const neu = new Set(bisher)
      if (!neu.delete(kennung)) neu.add(kennung)
      return neu
    })
  }
  return { offen, klappe }
}
