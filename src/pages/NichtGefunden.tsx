import { Link } from 'react-router'
import { Hinweis } from '../components/Hinweis'

/**
 * Auffangseite fuer unbekannte Adressen.
 *
 * Netlify liefert wegen des SPA-Catch-all fuer JEDEN Pfad ein HTTP 200 mit
 * index.html. Ohne diese Route bliebe bei einem Tippfehler in der Adresse eine
 * weisse Seite stehen, und niemand koennte sie von einem kaputten Bundle
 * unterscheiden.
 */
export function NichtGefunden() {
  return (
    <Hinweis
      art="warnung"
      titel="Diese Seite gibt es nicht"
      aktionen={
        <Link
          to="/"
          className="flex min-h-touch items-center rounded-kachel bg-primaer px-4 font-medium text-primaer-text"
        >
          Zur Startseite
        </Link>
      }
    >
      <p>Die aufgerufene Adresse gehört zu keiner Ansicht der Kasse.</p>
    </Hinweis>
  )
}
