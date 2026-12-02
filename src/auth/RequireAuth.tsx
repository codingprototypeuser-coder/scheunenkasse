import { Navigate, Outlet, useLocation } from 'react-router'
import { Hinweis } from '../components/Hinweis'
import { Knopf } from '../components/Knopf'
import { Warten } from '../components/Warten'
import { zuAnzeigeAnmeldename } from './anmeldename'
import { useSession } from './useSession'

/**
 * Der sichtbare Teil des zweistufigen Gates: Zu jeder Phase gehoert genau eine
 * Ansicht.
 *
 * Zur Einordnung, weil es leicht missverstanden wird: Diese Komponente ist
 * KEINE Sicherheitsgrenze. Das Bundle ist oeffentlich, der Schluessel auch —
 * wer will, ruft die API mit eigenem Token auf und sieht diesen Code nie.
 * Durchgesetzt werden Rechte durch Tabellenprivilegien, RLS und die Guards in
 * den Datenbankfunktionen. Hier geht es allein darum, dem ehrlichen Nutzer zu
 * sagen, woran er ist.
 *
 * Deshalb ist auch jede der drei unbequemen Phasen eine eigene Ansicht mit
 * eigenem Satz. Zusammengelegt zu "Kein Zugriff" muesste jeder Betroffene
 * anrufen, um zu erfahren, was los ist.
 */
export function RequireAuth() {
  const { phase, email, profilFehler, abmelden, profilNeuLaden } = useSession()
  const ort = useLocation()

  switch (phase) {
    case 'bereit':
      return <Outlet />

    case 'abgemeldet':
      // `replace`, damit der Zurueck-Knopf nicht auf die geschuetzte Seite
      // fuehrt und dort erneut umleitet. `von` merkt sich das Ziel, damit die
      // Anmeldung dorthin zurueckkehren kann statt immer auf die Startseite.
      // Samt Fragment (Spezifikation 3.66): Der Bestaetigungslink traegt
      // seinen Schluessel dort (`/adresse-bestaetigen#…`), und ohne ihn kaeme
      // der Nutzer nach der Anmeldung auf eine Seite ohne Schluessel.
      return <Navigate to="/anmelden" replace state={{ von: ort.pathname + ort.hash }} />

    case 'laedt':
    case 'profil_laedt':
      return <Warten text="Die Anmeldung wird geprüft …" />

    case 'kein_profil':
      return (
        <Zustandsseite>
          <Hinweis
            art="warnung"
            dringend
            titel="Zu diesem Konto gibt es noch kein Profil"
            aktionen={
              <>
                {/* Der Regelfall dieser Etappe: Anna ruft an, der Admin traegt
                    das Profil in dreissig Sekunden nach und sagt "probier's
                    noch mal". Ohne diesen Knopf bliebe ihr nur Abmelden und
                    neu anmelden — oder ein Neuladen, worauf am Tresen niemand
                    kommt. */}
                <Knopf betonung="haupt" symbol="erneut" onClick={profilNeuLaden}>
                  Erneut versuchen
                </Knopf>
                <Abmeldeknopf abmelden={abmelden} />
              </>
            }
          >
            <p>
              Die Anmeldung hat geklappt, aber in der Kasse ist noch kein Profil hinterlegt. Bitte
              einen Admin bitten, das Konto freizuschalten.
            </p>
            <p className="mt-2 text-text-schwach">Angemeldet als {email === null ? 'unbekannt' : zuAnzeigeAnmeldename(email)}</p>
          </Hinweis>
        </Zustandsseite>
      )

    case 'deaktiviert':
      return (
        <Zustandsseite>
          <Hinweis
            art="warnung"
            dringend
            titel="Dieses Konto ist gesperrt"
            aktionen={<Abmeldeknopf abmelden={abmelden} />}
          >
            <p>
              Das Profil zu diesem Konto wurde deaktiviert. Ein Admin kann es wieder freischalten.
            </p>
            {/* Die Adresse gehoert dazu: Sonst weiss der Admin am Telefon
                nicht, welches Konto gemeint ist. */}
            <p className="mt-2 text-text-schwach">Angemeldet als {email === null ? 'unbekannt' : zuAnzeigeAnmeldename(email)}</p>
          </Hinweis>
        </Zustandsseite>
      )

    case 'profil_fehler':
      return (
        <Zustandsseite>
          <Hinweis
            art="fehler"
            titel="Das Profil konnte nicht geladen werden"
            aktionen={
              <>
                <Knopf betonung="haupt" symbol="erneut" onClick={profilNeuLaden}>
                  Erneut versuchen
                </Knopf>
                <Abmeldeknopf abmelden={abmelden} />
              </>
            }
          >
            {/* Der Satz des Servers unveraendert. Faellt er aus, steht hier
                ein eigener — eine leere Fehlermeldung waere die schlimmste
                aller Ansichten. */}
            <p>
              {profilFehler?.message ??
                'Der Grund ist unbekannt. Bitte die Netzverbindung prüfen und es erneut versuchen.'}
            </p>
          </Hinweis>
        </Zustandsseite>
      )
  }
}

function Abmeldeknopf({ abmelden }: { abmelden: () => Promise<void> }) {
  return <Knopf onClick={() => void abmelden()}>Abmelden</Knopf>
}

/** Rahmen fuer die Ansichten, die ohne Shell auskommen muessen. */
function Zustandsseite({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-md p-6">{children}</div>
}
