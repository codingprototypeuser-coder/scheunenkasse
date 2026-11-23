import { Betrag } from '../components/Betrag'
import type { InventurBericht } from './typen'

/**
 * Die Kopfzahlen eines Inventurberichts (F-65, R6). Die bewertete Differenz
 * steht ueber den Positionen mit bekanntem Preis; ist die Bewertung
 * unvollstaendig, sagt ein Satz das — eine Gesamtdifferenz von 0,00 € neben
 * unbewerteten Positionen waere eine Falschaussage.
 */

export const BEWERTUNG_UNVOLLSTAENDIG_SATZ =
  'Die Bewertung ist unvollständig: Mindestens ein abweichendes Getränk hat keinen Einkaufspreis.'

function abweichungen(n: number): string {
  return n === 0 ? 'keine Abweichung' : n === 1 ? '1 Abweichung' : `${n} Abweichungen`
}

export function Differenzanzeige({ bericht }: { bericht: InventurBericht }) {
  const gesamt = bericht.anzahlGezaehlt + bericht.anzahlNichtGezaehlt
  return (
    <div className="flex flex-col gap-1">
      <p>
        {bericht.anzahlGezaehlt} von {gesamt} Getränken gezählt · {abweichungen(bericht.anzahlAbweichungen)} ·{' '}
        {bericht.anzahlNichtGezaehlt} nicht gezählt
      </p>
      <p>
        Unterschied in Euro: <Betrag cent={bericht.bewerteteDifferenzCent} />
      </p>
      {bericht.bewertungUnvollstaendig && <p className="text-text-schwach">{BEWERTUNG_UNVOLLSTAENDIG_SATZ}</p>}
    </div>
  )
}
