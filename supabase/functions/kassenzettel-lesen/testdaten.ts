/**
 * Testdaten fuer die *_test.ts dieser Funktion. index.ts erreicht diese
 * Datei nie; der Deploy buendelt sie deshalb nicht.
 */

import type { KiZettel } from '../../../src/lib/kassenzettelki.ts'

/** Ein Flaschenbon mit Ware und Pfand als zwei Posten. */
export const ZETTEL: KiZettel = {
  bonsImBild: 1,
  gelesenerBon: 'einziger',
  lesbarkeit: 'gut',
  geschaeft: 'Getraenke Friesack',
  anschrift: null,
  datum: '2026-11-21',
  summeCent: 1649,
  davon: { wareCent: 1199, pfandCent: 450 },
  zahlung: { gegebenCent: 2000, rueckgeldCent: 351, kartenCent: null },
  posten: [
    {
      nr: 1, text: 'Pils', art: 'ware', betragCent: 1199, anzahl: 1, einzelCent: 1199,
      einheit: 'kasten', packung: 20, mengeGedruckt: true, gehoertZuNr: null, sicher: true, artikelnummer: null,
    },
    {
      nr: 2, text: 'Pfand', art: 'pfand', betragCent: 450, anzahl: 1, einzelCent: 450,
      einheit: 'kasten', packung: null, mengeGedruckt: true, gehoertZuNr: 1, sicher: true, artikelnummer: null,
    },
  ],
  hinweise: [],
}

/**
 * Der Rumpf einer Antwort der Messages-API mit structured outputs: zuerst ein
 * leerer thinking-Block (display omitted), dann das JSON im text-Block.
 * `anders` ersetzt Felder der obersten Ebene.
 */
export function modellRumpf(anders: Record<string, unknown> = {}, zettel: unknown = ZETTEL): string {
  return JSON.stringify({
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: JSON.stringify(zettel) },
    ],
    stop_reason: 'end_turn',
    stop_details: null,
    usage: { input_tokens: 2400, output_tokens: 900 },
    ...anders,
  })
}
