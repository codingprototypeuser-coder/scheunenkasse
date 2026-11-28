// Vorlage Getraenkeland Friesack: Flaschenbon mit Name- und Betragszeile je Posten.

import type { Vorlage } from '../typen'
import { FELD, HINTEN, VORN, VORN_OHNE_BUCHSTABEN } from './muster'

export const GETRAENKELAND_FRIESACK: Vorlage = {
  kennung: 'getraenkeland-friesack',
  name: 'Getränkeland Friesack',
  erkennung: {
    nummern: ['407918400804'],
    woerter: [['getraenkeland', 'getränkeland'], ['klessener'], ['friesack']],
  },
  summe: { woerter: ['summe:'], nie: [] },
  davon: { ware: ['ware:'], pfand: ['pfand:'] },
  posten: [
    { art: 'name', muster: new RegExp(String.raw`${VORN_OHNE_BUCHSTABEN}(?<name>\p{L}.*?\d[,.]\d{1,3}\s*l?\s+flasche)\s*$`, 'iu') },
    {
      art: 'betrag',
      muster: new RegExp(
        String.raw`${VORN}(?<anzahl>\d{1,3})\s?[x×]\s+(?<einzel>${FELD})\s+(?<pfandJe>${FELD})\s+\d{1,2}\s?%\s+(?<gesamt>${FELD})${HINTEN}`,
        'iu',
      ),
    },
  ],
  postenEnde: ['summe:'],
  datum: /(?<!\d)(?<tag>\d{1,2})[.\s]{0,2}(?<monat>\d{2}|\d(?=[.\s]))[.\s]{0,2}(?<jahr>20\d{2})\s+\d{1,2}[:.\s]?\d{2}[:.\s]?\d{2}(?!\d)/u,
}
