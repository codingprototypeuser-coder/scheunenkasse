import { PFADE } from './handlungssymbolPfade'
import type { Symbolname } from './handlungssymbolPfade'

/**
 * Die festen Symbole fuer wiederkehrende Handlungen (Spezifikation 3.7).
 *
 * Ein Name, ein Bild: Wer „Bearbeiten“ schreibt, nimmt `bearbeiten`, und
 * zwar ueberall. Das Symbol steht VOR dem Wort und ersetzt es nicht; der
 * Knopf traegt seinen Namen weiter im Text (Rueckmeldung vom 19.11.2026:
 * die Vereinsnutzer fanden vieles nicht, ein Symbol allein waere schlimmer).
 * Einzige Ausnahme (N-16): die Nutzertabelle am Rechner, nur Symbole mit
 * aria-label und title, weil die Tabelle sonst nicht in die Seite passt.
 *
 * Bauform wie Neuladensymbol.tsx: 20 px auf einem 24er Raster, currentColor,
 * Strichstaerke 2, runde Enden, aria-hidden. Das Symbol steuert keinen
 * zugaenglichen Namen bei.
 *
 * Die Pfade stammen aus Lucide (lucide-static 0.460.0), uebernommen statt
 * als Abhaengigkeit eingebunden: Fuer zwanzig Bilder lohnt kein Paket, und so
 * bleibt die Bauform die der uebrigen Symbole.
 *
 * Lucide, ISC License. Copyright (c) for portions of Lucide are held by Cole
 * Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide
 * are held by Lucide Contributors 2022. Permission to use, copy, modify,
 * and/or distribute this software for any purpose with or without fee is
 * hereby granted, provided that the above copyright notice and this
 * permission notice appear in all copies.
 */

export type { Symbolname }

export function Handlungssymbol({ name }: { name: Symbolname }) {
  return (
    <svg
      aria-hidden="true"
      data-symbol={name}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {PFADE[name]}
    </svg>
  )
}
