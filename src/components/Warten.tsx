/**
 * Wartezustand mit Satz.
 *
 * Kein blosser Kringel: Eine Flaeche ohne Text sagt nicht, worauf gewartet
 * wird, und ein Screenreader liest sie gar nicht. aria-busy macht den Zustand
 * ausserdem maschinenlesbar.
 */
export function Warten({ text = 'Wird geladen …' }: { text?: string }) {
  return (
    <div className="mx-auto w-full max-w-md p-6">
      <p aria-busy="true" className="text-text-schwach">
        {text}
      </p>
    </div>
  )
}
