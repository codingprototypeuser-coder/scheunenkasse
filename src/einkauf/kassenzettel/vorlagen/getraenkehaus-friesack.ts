// Vorlage Getraenkehaus Friesack: Flaschenbon mit Name-, Mengen- und Betragszeile je Posten.

import type { Vorlage } from '../typen'
import { FELD, HINTEN, VORN } from './muster'

export const GETRAENKEHAUS_FRIESACK: Vorlage = {
  kennung: 'getraenkehaus-friesack',
  name: 'Getränkehaus Friesack',
  erkennung: {
    nummern: ['203465027'],
    woerter: [['getraenkehaus', 'getränkehaus'], ['hamburger'], ['friesack']],
  },
  summe: { woerter: ['ges.-summe'], nie: ['summe ware', 'summe pfand'] },
  davon: { ware: ['summe ware'], pfand: ['summe pfand'] },
  posten: [
    { art: 'name', muster: new RegExp(String.raw`${VORN}(?:(?<nummer>\d{4,6})\s+)?\d{1,3}\s+(?<name>\S.*?)\s+n[1tr]\s*$`, 'iu') },
    {
      art: 'menge',
      muster: new RegExp(String.raw`${VORN}(?<anzahl>\d{1,3})\s?[x×]\s+(?<einzel>${FELD})\s+(?<pfandJe>${FELD})${HINTEN}`, 'iu'),
    },
    {
      art: 'betrag',
      muster: new RegExp(String.raw`${VORN}(?<ware>${FELD})\s+(?<pfand>${FELD})\s+(?<gesamt>${FELD})${HINTEN}`, 'iu'),
    },
  ],
  postenEnde: ['summe ware'],
  datum: /^(?:\S{1,3}\s+)?(?:\p{L}{2,}\W{0,2}\s*)?(?<tag>\d{1,2})[.\s]{0,2}(?<monat>\d{2}|\d(?=[.\s]))[.\s]{0,2}(?<jahr>20\d{2})\s+\d{1,2}[:.\s]?\d{2}(?!\d)/iu,
}
