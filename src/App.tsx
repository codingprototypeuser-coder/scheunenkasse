import { BrowserRouter, Route, Routes } from 'react-router'
import { SessionProvider } from './auth/SessionProvider'
import { RequireAuth } from './auth/RequireAuth'
import { RequireRolle } from './auth/RequireRolle'
import { NavigationssperreProvider } from './components/Navigationssperre'
import { Shell } from './components/Shell'
import { supabase } from './lib/supabase'
import { Login } from './pages/Login'
import { PasswortNeu } from './pages/PasswortNeu'
import { AdresseBestaetigen } from './pages/AdresseBestaetigen'
import { Kasse } from './pages/Kasse'
import { Abschluss } from './pages/Abschluss'
import { Bestand } from './pages/Bestand'
import { Hilfe } from './pages/Hilfe'
import { NichtGefunden } from './pages/NichtGefunden'
import { Artikel } from './pages/verwaltung/Artikel'
import { Auswertungen } from './pages/verwaltung/Auswertungen'
import { Wochenuebersicht } from './pages/verwaltung/Wochenuebersicht'
import { Bons } from './pages/verwaltung/Bons'
import { Einkauf } from './pages/verwaltung/Einkauf'
import { EinkaufDetail } from './pages/verwaltung/EinkaufDetail'
import { EinkaufNeu } from './pages/verwaltung/EinkaufNeu'
import { Inventur } from './pages/verwaltung/Inventur'
import { InventurDetail } from './pages/verwaltung/InventurDetail'
import { InventurNeu } from './pages/verwaltung/InventurNeu'
import { InventurVergleich } from './pages/verwaltung/InventurVergleich'
import { Kategorien } from './pages/verwaltung/Kategorien'
import { Lieferanten } from './pages/verwaltung/Lieferanten'
import { Monatsabschluss } from './pages/verwaltung/Monatsabschluss'
import { MonatsabschlussDetail } from './pages/verwaltung/MonatsabschlussDetail'
import { Nutzer } from './pages/verwaltung/Nutzer'
import { GeloeschteEintraege } from './pages/verwaltung/GeloeschteEintraege'
import { PreislisteDetail } from './pages/verwaltung/PreislisteDetail'
import { Preislisten } from './pages/verwaltung/Preislisten'
import { Zaehlung } from './pages/verwaltung/Zaehlung'
import { DruckInventur } from './pages/druck/DruckInventur'
import { DruckMonatsabschluss } from './pages/druck/DruckMonatsabschluss'
import { DruckWochenuebersicht } from './pages/druck/DruckWochenuebersicht'
import { Zaehlliste } from './pages/druck/Zaehlliste'

/**
 * Etappe 5 — die Kasse ist die Startseite.
 *
 * Zum Aufbau der Routen, weil vier Entscheidungen darin nicht offensichtlich
 * sind:
 *
 * 1. Die Auffangroute '*' liegt INNERHALB von RequireAuth. Dadurch landet ein
 *    nicht angemeldeter Besucher auch bei einem Tippfehler in der Adresse auf
 *    der Anmeldung und nicht auf "Seite nicht gefunden" — er soll erfahren,
 *    dass er sich anmelden muss, nicht dass er sich vertippt hat.
 *
 * 2. Die Druckansichten (Etappe 12) sind eigene Routen NEBEN Shell, nicht
 *    darunter — eine Navigation, die gar nicht erst gerendert wird, vergisst
 *    man nicht. Sie bleiben innerhalb von RequireAuth und RequireRolle (R7).
 *
 * 3. Der Verwaltungszweig liegt zusaetzlich hinter RequireRolle. Das ist
 *    Bequemlichkeit und keine Grenze — durchgesetzt wird der Zugriff von RLS
 *    und den Guards in der Datenbank. RequireRolle sorgt nur dafuer, dass
 *    niemand auf eine Maske stoesst, die ihm ohnehin nichts erlaubt.
 *
 * 4. Die Kasse haengt unter <Shell breit /> (eigene Scrollflaechen), alle
 *    anderen Seiten unter <Shell />; der NavigationssperreProvider liegt
 *    innerhalb des Routers, weil die Shell in der Rueckfrage navigiert.
 *
 * DIESE DATEI ist die einzige oberhalb von src/data/ und src/auth/, die
 * `supabase` importiert (Ruling R17). Die Seiten bekommen den Client als
 * Prop: src/lib/supabase.ts wirft beim Auswerten des Moduls ohne Umgebung,
 * und ein Import in einer Seite zoege diesen Wurf in jeden Test, der sie
 * rendert. App haengt ueber SessionProvider ohnehin an lib/supabase, und
 * main.tsx laedt App dynamisch, faengt den Wurf also ab.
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
        {/* INNERHALB des BrowserRouter: Die Shell benutzt in der Rueckfrage
            vor dem Verlassen einer gesperrten Kasse useNavigate. */}
        <NavigationssperreProvider>
          <Routes>
            <Route path="/anmelden" element={<Login />} />
            {/* AUSSERHALB von RequireAuth, wie /anmelden: Wer sein Passwort
                vergessen hat, kann sich nicht erst anmelden (Etappe 14). */}
            <Route path="/passwort-neu" element={<PasswortNeu />} />

            <Route element={<RequireAuth />}>
              <Route element={<Shell breit />}>
                <Route path="/" element={<Kasse client={supabase} />} />
              </Route>

              <Route element={<Shell />}>
                <Route path="/bestand" element={<Bestand client={supabase} />} />
                {/* AUSSERHALB von RequireRolle: Abschnitt 3 der Spezifikation
                    stellt Bargeldvorgaenge und Kassenabschluss fuer jede Rolle
                    auf ja. Wer den Abend ueber kassiert hat, zaehlt am Ende
                    auch das Geld — ein Abschluss, der an der Verfuegbarkeit
                    einer Verwalterin scheitert, bleibt liegen. */}
                <Route path="/abschluss" element={<Abschluss client={supabase} />} />

                {/* Etappe 16 (F-71): die Hilfe. AUSSERHALB von RequireRolle,
                    wie /abschluss — sie gehoert jeder angemeldeten Rolle und
                    filtert ihre Abschnitte selbst aus derselben Liste, aus der
                    die Navigation entsteht. Ein RequireRolle davor waere eine
                    zweite Rollenwache fuer dieselbe Frage. */}
                <Route path="/hilfe" element={<Hilfe />} />

                <Route element={<RequireRolle mindestens="verwalter" />}>
                  <Route path="/verwaltung/artikel" element={<Artikel client={supabase} />} />
                  <Route path="/verwaltung/kategorien" element={<Kategorien client={supabase} />} />
                  <Route
                    path="/verwaltung/lieferanten"
                    element={<Lieferanten client={supabase} />}
                  />
                  {/* Etappe 9: die Lieferungsliste (F-23) und die
                      Erfassungsmaske (F-20/F-21). Die laengere Adresse steht
                      DANACH und nicht als Kind — react-router waehlt die
                      spezifischere Route unabhaengig von der Reihenfolge, und
                      geschachtelt braeuchte die Liste ein <Outlet>, das sie
                      nicht hat. */}
                  <Route path="/verwaltung/einkauf" element={<Einkauf client={supabase} />} />
                  <Route
                    path="/verwaltung/einkauf/neu"
                    element={<EinkaufNeu client={supabase} />}
                  />
                  <Route path="/verwaltung/einkauf/:id" element={<EinkaufDetail client={supabase} />} />
                  <Route path="/verwaltung/zaehlung" element={<Zaehlung client={supabase} />} />
                  <Route path="/verwaltung/inventur" element={<Inventur client={supabase} />} />
                  <Route path="/verwaltung/inventur/neu" element={<InventurNeu client={supabase} />} />
                  <Route path="/verwaltung/inventur/vergleich" element={<InventurVergleich client={supabase} />} />
                  <Route path="/verwaltung/inventur/:id" element={<InventurDetail client={supabase} />} />
                  <Route
                    path="/verwaltung/preislisten"
                    element={<Preislisten client={supabase} />}
                  />
                  <Route
                    path="/verwaltung/preislisten/:id"
                    element={<PreislisteDetail client={supabase} />}
                  />
                  <Route
                    path="/verwaltung/auswertungen"
                    element={<Auswertungen client={supabase} />}
                  />
                  <Route
                    path="/verwaltung/wochenuebersicht"
                    element={<Wochenuebersicht client={supabase} />}
                  />
                  <Route
                    path="/verwaltung/monatsabschluss"
                    element={<Monatsabschluss client={supabase} />}
                  />
                  <Route
                    path="/verwaltung/monatsabschluss/:id"
                    element={<MonatsabschlussDetail client={supabase} />}
                  />
                  <Route path="/verwaltung/bons" element={<Bons client={supabase} />} />

                  {/* Etappe 13: die Nutzerverwaltung nur fuer Admins (F-03,
                      Abschnitt 3). Verschachtelt IM Verwalter-Block, damit ein
                      Verwalter, der die Adresse von Hand eingibt, "Nur fuer
                      Admins" liest — die Grenze ziehen die Guards der RPCs. */}
                  <Route element={<RequireRolle mindestens="admin" />}>
                    <Route path="/verwaltung/nutzer" element={<Nutzer client={supabase} />} />
                    <Route
                      path="/verwaltung/geloescht"
                      element={<GeloeschteEintraege client={supabase} />}
                    />
                  </Route>
                </Route>

                <Route path="*" element={<NichtGefunden />} />
              </Route>

              {/* Spezifikation 3.66: die Adressbestaetigung aus dem Mail-Link.
                  INNERHALB von RequireAuth, weil erst die Anmeldung als dieses
                  Konto beweist, dass die Adresse ihm gehoert; NEBEN Shell wie
                  die Druckansichten, weil sie auf der Aussenseite steht wie
                  /passwort-neu; und OHNE RequireRolle, weil jede Rolle ihre
                  eigene Adresse bestaetigt. */}
              <Route
                path="/adresse-bestaetigen"
                element={<AdresseBestaetigen client={supabase} />}
              />

              {/* Etappe 12 (R7): die Druckansichten liegen NEBEN Shell — keine
                  Navigation, die man per print:hidden verstecken muesste —,
                  aber INNERHALB von RequireAuth und RequireRolle: Ein
                  Abgemeldeter sieht die Anmeldung, kein Benutzer eine leere
                  Seite. */}
              <Route element={<RequireRolle mindestens="verwalter" />}>
                <Route path="/druck/zaehlliste" element={<Zaehlliste client={supabase} />} />
                <Route path="/druck/inventur/:id" element={<DruckInventur client={supabase} />} />
                <Route path="/druck/monatsabschluss/:id" element={<DruckMonatsabschluss client={supabase} />} />
                <Route path="/druck/wochenuebersicht" element={<DruckWochenuebersicht client={supabase} />} />
              </Route>
            </Route>
          </Routes>
        </NavigationssperreProvider>
      </BrowserRouter>
    </SessionProvider>
  )
}
