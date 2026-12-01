/**
 * Textabgleich fuer einen Getraenkenamen am Bildschirm (Spez 3.57). Der
 * Baustein Getraenkename setzt die Groesse in ein eigenes <span>, damit
 * „0,5 l“ nicht umbricht; der Name steht damit in zwei Textknoten, und
 * getByText('Pils 0,5 l') findet ihn nicht mehr. Gesucht wird deshalb das
 * innerste Element, dessen ganzer Text der Name ist.
 */
export function getraenkename(name: string) {
  return (_: string, el: Element | null): boolean =>
    el !== null && el.textContent === name && !Array.from(el.children).some((kind) => kind.textContent === name)
}
