// Fixture fuer text:woerter: nur einfache Woerter, alte nur in Bezeichnern.
type Artikel = { id: string }
export function Neu({ artikel }: { artikel: Artikel }) {
  return (
    <section aria-label="Tagesende">
      <p>Kasse zählen und zumachen</p>
      <p>{artikel.id}</p>
    </section>
  )
}
