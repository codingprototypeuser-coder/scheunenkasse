import { BrowserRouter, Route, Routes } from 'react-router'
import { SessionProvider } from './auth/SessionProvider'
import { RequireAuth } from './auth/RequireAuth'
import { Shell } from './components/Shell'
import { Login } from './pages/Login'
import { Start } from './pages/Start'
import { NichtGefunden } from './pages/NichtGefunden'

/**
 * Etappe 2 — Anmeldung.
 *
 * Zum Aufbau der Routen, weil zwei Entscheidungen darin nicht offensichtlich
 * sind:
 *
 * 1. Die Auffangroute '*' liegt INNERHALB von RequireAuth. Dadurch landet ein
 *    nicht angemeldeter Besucher auch bei einem Tippfehler in der Adresse auf
 *    der Anmeldung und nicht auf "Seite nicht gefunden" — er soll erfahren,
 *    dass er sich anmelden muss, nicht dass er sich vertippt hat.
 *
 * 2. Die Druckansichten aus Etappe 12 kommen als eigene Routen NEBEN Shell,
 *    nicht darunter. Eine Navigation, die per print:hidden verschwindet,
 *    vergisst man; eine, die gar nicht erst gerendert wird, nicht.
 *
 * Bewusst ohne createBrowserRouter: Dessen Nutzen sind Loader und Actions, und
 * die Kasse laedt ihre Daten ueber den SessionProvider und spaeter ueber einen
 * Push-Kanal. Ein zweiter Ladeweg waere eine zweite Stelle, an der derselbe
 * Zustand entsteht.
 */
export default function App() {
  return (
    <SessionProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/anmelden" element={<Login />} />

          <Route element={<RequireAuth />}>
            <Route element={<Shell />}>
              <Route path="/" element={<Start />} />
              <Route path="*" element={<NichtGefunden />} />
            </Route>
          </Route>
        </Routes>
      </BrowserRouter>
    </SessionProvider>
  )
}
