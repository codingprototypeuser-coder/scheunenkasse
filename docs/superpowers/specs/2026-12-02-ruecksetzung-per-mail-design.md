# Passwort selbst zurücksetzen per Mail: Entwurf

Stand 02.12.2026. Mit dem Inhaber im Gespräch erarbeitet. Die Entscheidungen
des Inhabers sind als solche markiert, alles andere ist Vorschlag von Claude
(„Claudes Entscheidung“) und darf beim Planen begründet geändert werden.
Vorgesehen als Spezifikation 3.66.

## 1. Worum es geht

Heute braucht jemand, der sein Passwort vergessen hat, einen Admin. Der Admin
löst die Rücksetzung aus, liest den achtstelligen Code ab und gibt ihn
mündlich weiter (F-03). Neue Konten bekommen auf demselben Weg ihren
„Startcode“.

Seit Spezifikation 3.23 kann die App Mails verschicken. Ziel ist, dass der Nutzer sich
den Code **selbst per Mail** holt und sein Passwort ohne Admin neu setzt.

Die Ziele des Inhabers:

- **besonders intuitiv und einfach** für den Nutzer,
- **trotzdem sicher**,
- **der Admin muss nicht aktiv werden.**

## 2. Ziele, Nicht-Ziele, Anti-Ziele

**Ziele**

- Auf der Anmeldeseite holt sich der Nutzer mit seinem Anmeldenamen einen Code
  per Mail und setzt damit sein Passwort neu, alles auf einer Seite.
- Neue Konten bekommen den Startcode per Mail statt vorgelesen.
- Jede Adresse, an die ein Rücksetzcode geht, ist **vom Nutzer selbst
  bestätigt**.
- Das gilt auch für **Admin-Konten** (Entscheidung des Inhabers).

**Nicht-Ziele**

- **Selbstregistrierung.** Sie bleibt abgeschaltet (F-02). Eine „Registrierung
  mit Freischaltung durch den Admin“ ist ein eigenes, späteres Vorhaben
  (Entscheidung des Inhabers, 02.12.2026). Die Adressbestätigung aus diesem
  Entwurf soll dafür wiederverwendbar sein.
- **Anfordern per E-Mail-Adresse.** Eingegeben wird der Anmeldename
  (Claudes Entscheidung, im Gespräch angekündigt und nicht widersprochen).
  Eine Eingabe per Adresse lässt sich später
  ergänzen, verlangt dann aber eindeutige bestätigte Adressen und eine eigene
  Drossel.
- **Ein Link statt Code für das Passwort.** Wir bleiben beim Code. Ein
  Anmeldelink bände die Rücksetzung an denselben Browser (PKCE) und verlangte
  `site_url` und `uri_allow_list` in prod. Beides steht heute auf
  `localhost:3000` bzw. leer, gemessen am 02.12.2026.
- **Seite „Mein Konto“.** Der Nutzer pflegt seine Adresse nicht selbst. Das
  bleibt Admin-Sache.
- **Captcha.** Zum Start ist keines vorgesehen (siehe Abschnitt 7). Es ist eine
  spätere Stellschraube.

**Anti-Ziele.** Das Vorhaben ist gescheitert, auch wenn es technisch läuft,
wenn eines davon eintritt:

- Ein Code geht an eine Adresse, die der Nutzer nie bestätigt hat, und die
  Mail reicht zusammen mit ihrem Inhalt für eine Kontoübernahme. Einzige
  bewusst in Kauf genommene Ausnahme ist die Startcode-Mail nach Variante X
  (5.1 a), eingegrenzt auf neue Benutzerkonten und auf den Anstoß des Admins.
- **Die Oberfläche oder unser Hook** verraten, welche Anmeldenamen es gibt
  oder wer eine Adresse hinterlegt hat (F-01: kein Nachschlag „Name →
  Adresse“). Die Schnittstelle von GoTrue verrät vorhandene Namen schon heute
  über die 429 und die Antwortzeit (gemessen, Abschnitt 8 Nr. 3). Dieses
  Vorhaben fügt dem nichts hinzu, kann es aber auch nicht beheben.
- Eine deaktivierte Person setzt ihr Passwort selbst (F-03, SK114).
- Ein Fehler im Mailweg lässt die Rücksetzung selbst scheitern, oder er lässt
  den Admin-Weg scheitern.
- Die Mail kommt erst nach Minuten. Dann ist „intuitiv“ verfehlt.

## 3. Was heute da ist

- **Hook** `private.auth_mail_abfangen`
  (`supabase/migrations/20260915205725_passwort_ruecksetzung.sql:118-159`):
  - GoTrue ruft ihn bei jeder Auth-Mail.
  - Er schreibt den Code per Upsert in `public.passwort_ruecksetzung`, eine
    Zeile je Konto.
  - Er gibt `{}` zurück, es geht also nichts hinaus.
  - Er filtert nicht nach Mailart.
  - Er hat bewusst kein `exception when others`.
- **Anfordern:** `resetPasswordForEmail(<Anmeldeadresse>)`
  (`src/auth/passwort.ts:40`). Der Endpunkt `/recover` ist für jeden offen. Für
  einen unbekannten Namen antwortet er ebenfalls mit Erfolg. Heute ruft ihn nur
  der Admin auf (`src/pages/verwaltung/Nutzer.tsx:345`).
- **Einlösen:** `/passwort-neu` (`src/pages/PasswortNeu.tsx`).
  - Eingaben: Anmeldename, Code und neues Passwort.
  - Ablauf: `verifyOtp(type 'recovery')`, dann `updateUser`, dann globales
    `signOut`.
- **Admin-Leseweg:** `public.nutzer_ruecksetzcode`.
  - Admin-Guard; SK114 bei deaktiviertem Konto.
  - Ein verbrauchter Code wird an `auth.users.recovery_token` erkannt.
  - Wer liest, wird mitgeschrieben (`gelesen_von`, `gelesen_am`).
- **Mailweg** (Spezifikation 3.23, F-76):
  - Zeilen im Postausgang `private.mail_ausgang` mit Check auf `anlass`.
  - Der Inhalt entsteht erst beim Abholen (`private.mail_daten`). Im
    Postausgang steht nie Inhalt.
  - Sofortiger Anstoß über `pg_net` (`private.mail_versand_anstossen`), dazu ein
    Zehn-Minuten-Takt per `cron`.
  - Die Edge Function `mail-versand` verschickt über das Gmail-Postfach der App.
    Die Texte stehen in `src/lib/mailinhalt.ts`.
  - Wer Empfänger ist, entscheidet heute `private.ist_mail_empfaenger`: aktiv,
    mindestens Verwalter, Schalter „E-Mails empfangen“ an, Adresse gesetzt.
    Die Regel greift an drei Stellen: beim Einreihen, in der dritten
    Schließregel und beim Abholen.
- **Adressen:**
  - Die Anmeldeadresse (`auth.users.email`) ist meist die Kunstadresse
    `<name>@konto.scheunenkasse.invalid`. Dorthin geht nie Post.
  - Die Kontaktadresse ist `nutzer_profil.email`. Nur der Admin setzt und liest
    sie. Sie ist **nicht bestätigt** und nicht eindeutig, sie lässt sich
    leeren, und ein Admin kann seine eigene nicht setzen (SK107).
  - Beim Anlegen ist sie freiwillig.
- **Projekteinstellungen**, gemessen am 02.12.2026, in dev und prod gleich:

  | Einstellung | Wert |
  | --- | --- |
  | `mailer_otp_length` | 8 |
  | `mailer_otp_exp` | 3600 |
  | `smtp_max_frequency` | 60 s je Adresse |
  | `rate_limit_email_sent` | 30 je Stunde, projektweit |
  | `rate_limit_verify` / `rate_limit_otp` | je 30 (je 5 Minuten und IP) |
  | Captcha | aus |
  | `disable_signup` | true |
  | `jwt_exp` | 3600 |
  | `security_update_password_require_reauthentication` | false |

- **Deaktivieren** setzt nur `nutzer_profil.aktiv = false`. GoTrue nimmt
  `verifyOtp` und `updateUser` für ein deaktiviertes Konto weiter an. Die
  Sperre wirkt allein in der App und in den Datenbankfunktionen.

## 4. Lösungswege

Wie kommt der Code in die Mail? Vier Wege wurden betrachtet.

1. **Der Hook reiht eine Mail in den vorhandenen Postausgang ein.**
   **Gewählt**, Entscheidung des Inhabers.
   - Der Hook legt zusätzlich eine Zeile in `private.mail_ausgang` und stößt
     den Versand sofort an.
   - Den Code liest `mail_daten` erst beim Abholen aus
     `passwort_ruecksetzung`. Im Postausgang steht er nie.
   - Wiederholung, Protokoll, Positivliste in dev und Postfach bleiben, wie
     sie sind.
   - Die Entscheidung über den Empfänger bleibt in der Datenbank.
   - Die Antwort an `/recover` ist sofort fertig, egal ob es das Konto gibt und
     wie langsam Gmail ist.
2. **GoTrue verschickt selbst per SMTP.** Verworfen. GoTrue schickt an die
   Anmeldeadresse, und das ist fast immer die nicht zustellbare Kunstadresse.
   Der Weg verlangte einen Umbau der Anmeldung.
3. **Ein HTTP-Hook ruft die Funktion synchron auf.** Verworfen.
   - GoTrue gibt dem Hook nur wenige Sekunden.
   - Ein langsames Gmail ließe `/recover` scheitern, und zwar nur bei
     existierenden Konten. Das wäre eine Aufzählung.
   - Außerdem müsste die Funktion den Empfänger selbst bestimmen. Das
     widerspricht ihrem Zuschnitt („entscheidet nichts“).
4. **Ein eigener Code an GoTrue vorbei.** Verworfen. Wir müssten selbst
   Passwörter in `auth.users` schreiben und Sitzungen beenden. Das wäre ein
   zweites Anmeldesystem.

## 5. Der Entwurf

### 5.1 Die Kontaktadresse wird bestätigt

Neuer Zustand am Profil: Die Adresse ist **bestätigt** oder **unbestätigt**.

- Vorschlag: `nutzer_profil.email_bestaetigt_am timestamptz null`.
- Ein Trigger setzt den Wert auf `null`, sobald sich `email` ändert. Seit 3.67
  zählt nur eine echte Änderung: Verglichen wird ohne Groß- und
  Kleinschreibung und ohne Leerraum am Rand (`lower(btrim(…))`). Dasselbe gilt
  für die Mail an die alte Adresse.
- Gelesen wird er wie `email` nur über die Admin-Wege, nicht über das
  Spaltenrecht von `authenticated`.

**Pflichtadresse** (Wunsch des Inhabers):

- `nutzer_anlegen` lehnt ohne Adresse ab (neuer SK-Code). Im Formular heißt das
  Feld nicht mehr „(freiwillig)“.
- `nutzer_kontakt_setzen` lehnt das Leeren einer gesetzten Adresse ab (neuer
  SK-Code).
- Eine `not null`-Bedingung im Schema gibt es **nicht**:
  - Altkonten haben keine Adresse.
  - Profile ohne Anmeldekonto (N-09) brauchen keine.
  - Der Trigger aus `auth.users` legt Profile ohne Adresse an, etwa für den
    ersten Admin.

**Bestätigt wird auf zwei Wegen.**

**a) Neues Konto: mit dem Startcode.** Entscheidung des Inhabers (Variante B).

1. Der Admin legt das Konto mit Adresse an und sagt dem Nutzer den
   Anmeldenamen.
2. Der Startcode geht per Mail an die noch unbestätigte Adresse. Er ist die
   einzige Code-Mail an eine unbestätigte Adresse.
3. Die Mail nennt den Anmeldenamen **nicht**. Bei einer vertippten Adresse hätte
   der Fremde sonst Code und Namen.
4. Löst der Nutzer den Code auf `/passwort-neu` ein, gilt die Adresse als
   bestätigt.

**Eingrenzung (Variante X, Entscheidung des Inhabers nach der
Sicherheitsprüfung).** Ein Restrisiko bleibt und ist bewusst in Kauf genommen:
Der Admin vertippt sich bei der Adresse, und der Fremde errät den Namen
innerhalb der Stunde. Das Risiko wird so klein wie möglich gehalten:

- **Nur auf Anstoß des Admins, nur einmal.** `nutzer_anlegen` setzt eine
  Freigabe für zehn Minuten (`startcode_mail_bis = jetzt + 10 min`, so im
  Plan festgelegt und gebaut). Ein späteres Neu-Schicken
  durch den Admin setzt sie erneut. Der Hook reiht die Startcode-Mail nur bei
  offener Freigabe ein und verbraucht sie dabei. Ein `/recover` von außen für
  ein Konto ohne Passwort verschickt also **nichts**. Sonst bliebe jedes nie
  eingelöste Konto mit Adresse dauerhaft auslösbar.
- **Nur für die Rolle Benutzer.** Legt der Admin ein Konto gleich als
  Verwalter oder Admin an, geht keine Startcode-Mail. Der Dialog zeigt den
  Code dann zum Vorlesen, wie heute.
- **Rolle erst nach dem ersten Passwort anheben.** Das Setzen der Rolle über
  `benutzer` hinaus lehnt die Datenbank ab, solange das Konto noch kein
  Passwort hat (neuer SK-Code). Ein übernommenes neues Konto bleibt damit ein
  Benutzerkonto. Claudes Entscheidung, damit die Eingrenzung nicht nur
  Absicht bleibt.
- **Der Admin sieht den Code nicht von selbst.** Heute liest der Dialog nach
  dem Anlegen den Code sofort und stempelt `gelesen_am`, und damit bestätigte
  die Einlösung nie. Künftig sagt der Dialog „Startcode ist unterwegs“ und
  bietet „Code anzeigen“ als Rückfall. Wer ihn ansieht, stempelt wie heute,
  und die Adresse bleibt dann unbestätigt.

Woran die Datenbank die Einlösung erkennt, ist Claudes Entscheidung.

- Nach erfolgreichem `verifyOtp` ruft die Seite mit der frischen Sitzung ein
  neues RPC, etwa `adresse_mit_code_bestaetigen(p_code)`.
- Das RPC bestätigt nur, wenn alle Bedingungen gelten:
  - `p_code` gleicht dem Code in `passwort_ruecksetzung` für `auth.uid()`.
  - Dieser Code wurde **an genau die heutige Adresse verschickt**. Das hält
    eine neue Spalte fest, etwa `zugestellt_an` mit Zeitpunkt, gesetzt beim
    Quittieren als versendet. Gesetzt wird sie nur, wenn die `anforderung_id`
    der Zeile noch der `bezug_id` der Mail gleicht (siehe 5.2). Sonst
    markierte das Quittieren einen inzwischen ersetzten, nie verschickten Code
    als zugestellt. Seit 3.67 wird `zugestellt_an` mit der heutigen Adresse
    ohne Groß- und Kleinschreibung und ohne Leerraum am Rand verglichen.
  - Er wurde **von keinem Admin gelesen** (`gelesen_am is null`). Sonst beweist
    die Kenntnis des Codes nichts über das Postfach.
  - Er ist nicht älter als seine Gültigkeit.
- Den Code zu kennen ist der Nachweis. Ein angemeldeter Nutzer ohne Mail kann
  die Bestätigung nicht erschleichen.
- Scheitert dieser Aufruf, scheitert die Passwortänderung nicht. Die Adresse
  bleibt dann unbestätigt, und der Admin sieht das.

**b) Altkonto mit Passwort: per Bestätigungslink.** Claudes Vorschlag, im
Gespräch vorgestellt.

1. Der Admin tippt in der Nutzerliste „Bestätigung schicken“ (neues RPC mit
   Admin-Guard).
2. Die Mail trägt einen Link (gebaut: ein Link, kein Knopf; Wortlaut seit
   3.67 „Link in der Mail“). Er führt auf eine neue Seite, etwa `/adresse-bestaetigen#<schluessel>`. Die Seite liegt **hinter
   der Anmeldung**: Wer nicht angemeldet ist, meldet sich zuerst an und landet
   danach wieder auf ihr.
3. Der Schlüssel ist zufällig (gebaut: 64 Hexadezimalziffern, also 256 Bit). Gespeichert wird nur sein
   Hash, gebunden an Profil und Adresse, mit einer Frist (Vorschlag: 7 Tage),
   einmalig verwendbar. Der Klartext steht nur bis zum Versand, zum Ablauf
   oder (seit 3.67) zum letzten Fehlversuch der Mail in der Datenbank.
   Ohne Adresse der App (`MAIL_APP_URL`) geht die Mail seit 3.67 nicht ohne
   Link hinaus, sondern zählt als Fehlversuch.
4. Die Seite bestätigt erst nach einem Tipp auf „Bestätigen“. Manche
   Mailprogramme rufen Links probeweise auf, und der bloße Aufruf darf noch
   nichts bewirken.
5. Das RPC `adresse_bestaetigen(p_schluessel)` ist nur für `authenticated`
   freigegeben (`revoke all … from public, anon`), `security definer` mit
   eigenem Guard. Der Guard ist: Hash passt, Frist läuft, Adresse am Profil
   unverändert, Profil aktiv, **und `auth.uid()` ist das Konto dieses
   Profils**. „Unverändert“ heißt seit 3.67: gleich ohne Groß- und
   Kleinschreibung und ohne Leerraum am Rand (SK155).

   Warum angemeldet: Ein Klick auf den Link beweist nur, dass jemand das
   Postfach liest. Erst die Anmeldung als genau dieses Konto beweist, dass es
   das Postfach des Kontoinhabers ist. Sonst bestätigt ein Fremder mit
   vertippter Adresse mit einem Klick. Und ein Admin könnte für einen anderen
   Admin seine eigene Adresse eintragen, sie bestätigen und künftig dessen
   Codes empfangen, ohne in der Lesespur `gelesen_von` aufzutauchen.
   Befund der Sicherheitsprüfung, Claudes Entscheidung.
6. Der Schlüssel steht im Fragment (`#`), damit er nicht in Server-Protokollen
   landet. Das ist Claudes Entscheidung.

**Admin-Konten** gehen denselben Weg: Ein anderer Admin trägt die Adresse ein
(SK107 bleibt) und schickt die Bestätigung, der Admin selbst bestätigt.
Für ein deaktiviertes Konto lehnt `adresse_bestaetigung_senden` ab, seit 3.67
mit SK156 statt SK114.

**In der Nutzerliste** sieht der Admin je Person den Stand der Adresse:
„bestätigt“, „nicht bestätigt“ oder „keine Adresse“.

**Ändert ein Admin eine bestätigte Adresse**, geht eine kurze Mail an die
**alte** Adresse („Deine Adresse in der Scheunenkasse wurde geändert“).
Claudes Entscheidung.

**Konten mit echter Anmeldeadresse** (zwei Admins in prod) werden behandelt
wie alle anderen. Codes gehen nur an die bestätigte Kontaktadresse
`nutzer_profil.email`, nie an `auth.users.email`. Die Mail nennt als
„Anmeldename“ das, was diese Person bei der Anmeldung eintippt, also ihre
Anmeldeadresse. Claudes Entscheidung.

**Deaktivieren entwertet offene Codes.** `nutzer_aktiv_setzen(false)` löscht
die Zeile in `passwort_ruecksetzung`, leert `auth.users.recovery_token` und
schließt offene Code-Mails. Dass `postgres` `recovery_token` ändern darf, ist
in dev gemessen (02.12.2026, Probe mit Rollback). Seit 3.67 schließt es auch
die Startcode-Freigabe und lässt jede offene Bestätigung sofort ablaufen,
samt geleertem Klartext-Schlüssel. Sonst reicht eine kurz vorher zugestellte Mail
noch eine Stunde, um das Passwort zu setzen, denn GoTrue kennt „deaktiviert“
nicht. Befund der Sicherheitsprüfung, Claudes Entscheidung.

### 5.2 Wann der Hook eine Mail einreiht

Der Hook legt den Code weiter ab, ohne Bedingungen und ohne Fehlerfang, wie
heute. Danach entscheidet er, ob eine Mail eingereiht wird. Für das Einreihen
gilt **„nie werfen“**: Ein eigener `begin … exception when others then raise
warning` umschließt Einreihen und Anstoßen, wie in den Buchungstriggern
(„EINE BUCHUNG SCHEITERT NIE AM MAILVERSAND“). Jede Ausnahme an dieser Stelle
würde sonst existierende von unbekannten Konten unterscheidbar machen.

Eine Mail wird nur eingereiht, wenn alle Bedingungen gelten:

1. Die Mailart ist `recovery`. Bei `email_change` und allen anderen Arten wird
   nichts eingereiht.
2. Es gibt ein Profil zum Konto, `aktiv = true` und `email is not null`.
3. Eine der beiden Varianten trifft zu:
   - **Startcode:** Das Konto hat noch kein Passwort (`encrypted_password`
     leer oder null), die Rolle ist `benutzer`, und die Freigabe aus 5.1 a ist
     offen. Dann ist eine unbestätigte Adresse erlaubt, und der Mailtext ist
     der Startcode-Text ohne Namen.
   - **Rücksetzcode:** Die Adresse ist bestätigt. Dann kommt der Rücksetztext
     mit Anmeldenamen.
4. Die eigene Drossel ist nicht erschöpft. Vorschlag: höchstens 3
   Rücksetzmails je Konto und Stunde. Darüber wird der Code still nur
   abgelegt.

   Wozu die Drossel dient: Wer einen Namen kennt, könnte sonst den Nutzer alle
   60 s mit Mails eindecken. Die Grenze ist Claudes Entscheidung.

   **Was sie nicht kann:** Das Entwerten verhindert sie nicht. Jedes `/recover`
   erzeugt einen neuen Code, ob eine Mail geht oder nicht. Wer es darauf
   anlegt, sperrt so ein Konto still aus, auch für den Admin-Weg. Das ist
   schon heute so, weil `/recover` offen ist. Gegenmittel stehen in
   Abschnitt 7 und im Runbook.

**Der Fehlerfang im Hook reicht nicht gegen Warten.** `exception when others`
fängt keinen Abbruch durch eine Zeitgrenze (`query_canceled`). Der Block setzt
deshalb **zwingend** eine Wartegrenze von etwa 200 ms. Sie gilt nur für den
Mailzweig, etwa als `set lock_timeout = '200ms'` in der Definition einer
eigenen Hilfsfunktion, damit sie den Hook-Aufruf nicht überdauert. Der
dabei entstehende Fehler 55P03 ist fangbar. Wartet der Hook sonst auf eine
Sperre an der Profilzeile (etwa von `nutzer_ziel_sperren`), läuft er in
GoTrues Zeitgrenze, und `/recover` scheitert nur bei existierenden Konten.

**Der Admin-Weg bleibt unverändert als Rückfall.** Der Code liegt immer in
`passwort_ruecksetzung`, und der Admin kann ihn wie heute lesen und vorlesen.
Den Fall „Admin hat den Code gelesen“ beachtet das Bestätigungs-RPC aus 5.1 a.

**Eine Rücksetzung durch den Admin** löst dieselbe Mail aus, wenn die Adresse
bestätigt ist. Der Hook kann den Aufrufer nicht unterscheiden, und das ist
gewollt (im Gespräch vorgestellt).

**Code ersetzt:** Jede Anforderung bekommt eine neue Kennung. Vorschlag: eine
neue Spalte `anforderung_id uuid` in `passwort_ruecksetzung`, die bei jedem
Upsert neu gesetzt wird. Sie dient der Mail als `bezug_id`. Liegt beim Abholen
eine andere Kennung vor, wird die Zeile ohne Versand geschlossen. Die `id` der
Tabelle taugt dafür nicht, weil der Upsert sie stehen lässt.

### 5.3 Der Postausgang lernt neue Mailarten

- **Neue Werte** für den Check auf `anlass` (Namen sind Claudes Entscheidung):
  - `startcode`
  - `ruecksetzcode`
  - `adresse_bestaetigen`
  - `passwort_geaendert` (siehe 5.5)
  - `adresse_geaendert` (siehe 5.1). **Ausnahme vom Neulesen:** `mail_abholen`
    liest `adresse` beim Abholen neu aus `nutzer_profil.email`. Für diese
    Mailart wäre das die neue Adresse, gemeint ist aber die alte. Sie behält
    deshalb die beim Einreihen festgehaltene Adresse. Die Empfängerregel
    prüft nur, dass das Profil aktiv ist.
- **Empfängerregel je Mailart** statt des einen `ist_mail_empfaenger`.
  Betroffen sind alle drei Stellen: Einreihen, Schließregel und Abholen.
  - Für die neuen Arten gilt: aktiv, Konto vorhanden, Adresse gesetzt. Dazu
    kommt die Bedingung zur Bestätigung je Art.
  - Unabhängig von Rolle und Schalter „E-Mails empfangen“.
  - Der Schalter bleibt für die Benachrichtigungen, wie er ist.
- **Fristen:** Die Abstände 5/15/45/135 Minuten und die 7-Tage-Regel passen
  nicht zu einem Code, der eine Stunde gilt.
  - Für Code-Mails gilt: schließen ohne Versand, sobald der Code abgelaufen,
    ersetzt oder eingelöst ist. „Eingelöst“ (`recovery_token` leer) zählt
    erst, wenn die Anforderung älter als zwei Minuten ist: GoTrue schreibt
    den Token womöglich erst nach der Transaktion des Hooks, und `pg_net`
    stößt schon rund 55 ms danach an (gebaut in
    `20261202100100_ruecksetzung_hook.sql`, `mail_abholen`).
  - Wiederholen in kurzem Abstand. Gebaut: 3 Minuten mal Zahl der Versuche,
    also nach 0, 3, 9, 18 und 30 Minuten.
  - `mail_stoerungen` und `mails_erneut_versuchen` übergehen alle fünf neuen
    Arten (`private.ist_code_mail`): Ein Code verfällt binnen einer Stunde von
    selbst, und Bestätigung und Hinweise betreffen eine einzelne Person, nicht
    den Betrieb.
  - Die genauen Werte legt der Plan fest. Sie dürfen die Sperrfrist gegen
    Doppelversand nicht unterlaufen (Laufzeitgrenze der Funktion 150 s).
- **`mail_daten`** liefert für Code-Mails den Code, den Anmeldenamen (nur bei
  `ruecksetzcode`) und die Gültigkeit. Für `adresse_bestaetigen` liefert es den
  Schlüssel.

  Der Schlüssel darf dafür nicht nur als Hash vorliegen. Vorschlag: Klartext in
  einer privaten Spalte, die nach Versand oder Ablauf geleert wird. Alternative:
  das Einreihen trägt ihn flüchtig. Das entscheidet der Plan, die Regel „im
  Postausgang steht nie Inhalt“ bleibt.
- **Anzeige in der Nutzerliste:** `mail_letzte` zeigt weiter nur
  Benachrichtigungen. Code-Mails erscheinen dort nicht, sonst verdeckt ein
  Rücksetzcode eine gescheiterte Abrechnungsmail. Das ist Claudes
  Entscheidung.
- **dev:** Die Positivliste gilt weiter. Code-Mails an nicht freigegebene
  Adressen werden verworfen.
- **Redeploy:** `mailinhalt.ts` und `mail_daten` ändern sich. Deshalb wird
  `mail-versand` **vor** dem Merge in dev und prod neu deployt (CLAUDE.md,
  Runbook 1.1).

### 5.4 Die Oberfläche

**Anmeldeseite.** Der Link heißt nicht mehr „Mit Rücksetzcode neu setzen“. Neu:
„Passwort vergessen? Neues Passwort per Mail“. Der Wortlaut ist Claudes
Vorschlag. Ein bereits eingetippter Anmeldename wird mitgenommen.

**`/passwort-neu`**, alles auf einer Seite:

```
Passwort neu setzen
  Nutzername     [ anna        ]
  [ Code per Mail schicken ]
  ✓ Ist für diesen Namen eine bestätigte Adresse hinterlegt,
    kommt gleich eine Mail mit Code.
  Rücksetzcode   [ ________ ]
  Neues Passwort [ ________ ]
  [ Passwort speichern ]
  Keine Mail bekommen? Spam-Ordner prüfen oder einen Admin fragen.
```

- Nach dem Anfordern steht für **jeden** Namen derselbe Satz.
- Der Knopf zeigt danach 60 s lang eine Wartezeit, ebenfalls für jeden Namen.
- Antwortet GoTrue mit 429, zeigt die Seite dieselbe Wartezeit und keinen
  eigenen Satz.
- **Der Link in der Mail** öffnet diese Seite mit vorbelegten Feldern:
  - Rücksetzmail: `/passwort-neu#name=anna&code=12345678`
  - Startcode-Mail: `/passwort-neu#code=…`, ohne Namen
  - Das Fragment kommt nie beim Server an. Die Seite liest es einmal und
    entfernt es aus der Adresszeile.
- Der Code steht zusätzlich als Text in der Mail. So geht es auch, wenn Mail
  und Handy verschiedene Geräte sind.
- Nach `verifyOtp` ruft die Seite still das Bestätigungs-RPC aus 5.1 a auf.
  Sein Ergebnis zeigt sie nicht an.

**Neue Seite `/adresse-bestaetigen`** (hinter der Anmeldung, siehe 5.1 b): ein
Satz, ein Knopf
„Adresse bestätigen“, danach „Deine Adresse ist bestätigt.“ oder ein
verständlicher Fehler, etwa abgelaufen, schon benutzt oder Adresse inzwischen
geändert. Ist niemand angemeldet, führt die Anmeldung zurück auf diese Seite,
**samt Schlüssel im Fragment**. Heute merkt sich die Weiterleitung nach der
Anmeldung nur den Pfad. Der Plan muss sicherstellen, dass der Schlüssel den
Umweg übersteht, etwa indem die Seite ihn vor der Weiterleitung im
`sessionStorage` ablegt. Ist jemand anderes angemeldet, sagt die Seite das und
bietet „Abmelden und fortfahren“ an, wie `/passwort-neu`.

**Nutzerverwaltung:**

- Pflichtfeld „E-Mail-Adresse“ beim Anlegen.
- „Anlegen und Code zeigen“ wird zu „Anlegen und Startcode schicken“. Der
  Startcode-Dialog zeigt den Code nur auf „Code anzeigen“, als Rückfall
  (siehe 5.1 a). Bei Verwalter- und Admin-Konten zeigt er ihn wie heute.
- Je Zeile der Stand der Adresse und „Bestätigung schicken“.
- Die Rückfrage vor dem Rücksetzen nennt, ob eine Mail geht.

**Texte und Hausregeln:**

- Alle Texte folgen den Hausregeln: du-Form, unpersönliche App, keine
  Gedankenstriche am Bildschirm, typografische Schlusszeichen,
  `text:woerter` (das Wort „Anlass“ ist gesperrt).
- Mailtexte stehen nur in `mailinhalt.ts`.
- Die Fußzeile der Benachrichtigungen („„E-Mails empfangen“ schaltet ein Admin
  … ab“) passt hier nicht. Code-Mails bekommen eine eigene: „Du hast das nicht
  angefordert? Dann kannst du diese Mail ignorieren.“ Gebaut: Die beiden
  Hinweismails (`passwort_geaendert`, `adresse_geaendert`) tragen nur „Diese
  Mail kommt von der Scheunenkasse.“, ohne „ignorieren“, weil das ihrer
  Warnung widerspräche.
- Hilfe: Die Texte in `src/hilfe/inhalt.tsx` werden nachgezogen (Einstieg,
  Begriff „Startcode und Rücksetzcode“, Abschnitt Nutzer). Sie sollen kurz
  bleiben (Hilfe soll später gekürzt werden). Das Suchwort „Rücksetzcode“
  bleibt erhalten (`Hilfe.dom.test.tsx`).
- „Was ist neu“ bekommt einen Satz je sichtbarer Neuerung unter
  `unveroeffentlicht`.

### 5.5 Nach der Änderung

- `PasswortNeu` meldet nach dem Speichern ab. Gedacht ist: alle Geräte des
  Kontos. **In dev gemessen (02.12.2026, Abnahme):** `signOut({ scope: 'global' })` widerruft die Refresh-Tokens aller Geräte; ein zweites Gerät bekam nach der Rücksetzung `400 refresh_token_not_found`. Bereits ausgegebene Zugriffstoken gelten bis zu `jwt_exp = 3600` s weiter; das bleibt als Restrisiko benannt.
- **„Dein Passwort wurde geändert“:** Claudes Vorschlag, im Gespräch
  vorgestellt.
  - Ändert sich das Passwort eines Kontos, das schon eines hatte, geht eine
    kurze Mail an die bestätigte Adresse. Wer das nicht selbst war, merkt es
    sofort.
  - Auslöser ist ein Trigger `after update of encrypted_password on
    auth.users`, nur wenn der alte Wert nicht leer war. Er läuft in GoTrues
    Transaktion und darf deshalb nie werfen.
  - In dev gemessen (Abschnitt 8 Nr. 4 und 5): Der Trigger feuert bei jeder
    Passwortänderung, als definer mit `current_user = postgres`. Eine
    Anmeldung allein löst ihn nicht aus.

## 6. Spezifikation und Dokumentation, die nachgezogen werden

Laut CLAUDE.md wird die Spezifikation zuerst nachgezogen.

- **Spezifikation 3.66.**
  - F-02: Pflichtadresse beim Anlegen, Startcode per Mail.
  - F-03: Selbstrücksetzung, Bestätigung, Admin-Weg als Rückfall.
  - F-76: neue Mailarten und Empfängerregel je Art.
  - Abschnitt 8, Zeile „kein Versand von Anmelde- oder Rücksetzmails“: fällt
    weg bzw. wird präzisiert.
  - Offener Punkt 5 (§9): fällt weg bzw. wird präzisiert.
  - Neue SK-Codes ab SK146; vor dem Anlegen über alle Branches prüfen.
  - Neue Seite `/adresse-bestaetigen`.
- **CLAUDE.md, Sicherheitsabschnitt.** Der Hook reiht jetzt Mails ein; sein
  Guard und seine Rechte werden beschrieben. Dazu `adresse_bestaetigen` als
  RPC nur für `authenticated`, mit eigenem Guard (`auth.uid()` ist das Konto
  des Profils), und der Trigger auf `auth.users`.
- **Verfahrensdokumentation 0.1.28.**
  - :767-769: „verschickt wird dabei nichts“ stimmt nicht mehr.
  - Neuer Empfängerkreis.
  - Codes beim Postfachanbieter (N-08).
- **Runbook.**
  - Altkonten: Adressen eintragen und Bestätigungen schicken.
  - Redeploy-Reihenfolge.
  - Störungsbild „Mail kommt nicht“ mit Spam-Hinweis.
  - 1.4: Für Admins ist die Selbstrücksetzung jetzt der Wiederherstellungsweg.

## 7. Sicherheit: Annahmen und Restrisiken

- **Durchprobieren des Codes.** `rate_limit_verify` liegt bei 30 je 5 Minuten
  und IP, also 360 je Stunde. 10^8 Codes gelten je eine Stunde. Von einem
  Anschluss aus ergibt das etwa 1 zu 280.000 je Code. Für eine verteilte
  Attacke ist das linear mehr. Das ist nicht neu: `/recover` ist schon heute
  für jeden offen, ein Angreifer kann also schon jetzt selbst einen gültigen
  Code erzeugen lassen. Die Mail macht einen Angriff eher sichtbar. Gegenmittel, falls nötig: Captcha (hCaptcha oder
  Turnstile) für `/recover` und `/verify`, oder `mailer_otp_exp` verkürzen. Im
  Hook ist 3600 fest verdrahtet, und Texte nennen „eine Stunde“.
- **Aufzählung.**
  - Die Oberfläche zeigt für alle Namen dasselbe, und der Hook wirft nie.
  - Ein Rest bleibt, und er besteht schon heute (gemessen, Abschnitt 8 Nr. 3):
    GoTrue antwortet bei einer zweiten Anforderung binnen 60 s nur für
    existierende Konten mit 429, und es antwortet für sie deutlich langsamer.
  - Das wird in der Spezifikation als Restrisiko benannt. Anmeldenamen sind im
    Verein kein Geheimnis. Das Passwort und der Code sind es.
- **Postfach als Schlüssel.** Wer das Postfach eines Nutzers kontrolliert,
  übernimmt das Konto, bei Admins die ganze Kasse. Das ist vom Inhaber bewusst
  in Kauf genommen. Die Mail „Passwort geändert“ macht einen Übergriff
  sichtbar. Die globale Abmeldung beendet fremde Sitzungen spätestens nach
  Ablauf ihres Zugriffstokens, also nach höchstens einer Stunde (siehe 5.5).
- **Code im Klartext.** Der Code liegt wie heute in `passwort_ruecksetzung`.
  Neu liegt er auch beim Postfachanbieter (N-08). Er verfällt nach einer
  Stunde.
- **Aussperren durch Entwerten.** Wer Namen kennt, kann alle 60 s den Code
  eines Kontos entwerten. Mit 30 Anforderungen in der Stunde erschöpft er
  außerdem `rate_limit_email_sent`, und dann scheitert jede Rücksetzung, auch
  die des Admins. Das ist heute schon so und wird mit diesem Vorhaben nur
  wichtiger. Vorgesehen sind drei Dinge:
  - `rate_limit_email_sent` deutlich anheben, etwa auf 100. Der Hook selbst
    schickt über GoTrue nichts, und den eigentlichen Versand bremst die eigene
    Drossel.
  - Ein Captcha als vorbereitete Stellschraube im Runbook, mit den genauen
    Schritten.
  - Ein Satz im Runbook: Bei einem Angriff ist auch ein vorgelesener Code nur
    kurz nutzbar.
- **Deaktivierte Konten** bekommen nie eine Mail. Das sichern Hook-Bedingung,
  Empfängerregel beim Abholen und Guard von `adresse_bestaetigen`.
- **Spam-Ordner.** Das Gmail-Postfach der App ist neu und hat keinen Ruf. Die
  Seite nennt den Spam-Ordner, und der Admin-Weg bleibt.

## 8. Schritt 0: in dev gemessen am 02.12.2026

Vom Inhaber freigegeben. Gemessen mit einer Wegwerf-Fassung des Hooks, einem
Wegwerf-Trigger und einem Wegwerfkonto `messprobe.rueck`, angelegt über die
echte RPC `nutzer_anlegen`. Danach wurde alles restlos entfernt und der Hook
im Wortlaut der Migration wiederhergestellt. `test:db` danach: 3101
Zusicherungen, alle grün.

1. **`pg_net` feuert aus dem Hook.**
   - Ein `net.http_post` im Hook wurde nach dem Commit gesendet. Die Antwort
     lag 55 ms nach dem Hook-Eintrag in `net._http_response`.
   - Der Hook läuft mit `session_user = supabase_auth_admin` und
     `current_user = postgres`, als definer.
   - Der sofortige Anstoß über `mail_versand_anstossen` trägt also. Wie lange
     es von `/recover` bis zum Postfach dauert, misst die Handabnahme mit
     einer Adresse auf der Positivliste. Die Versandfunktion selbst verschickt
     erfahrungsgemäß in Sekunden.
2. **Die Zeitgrenze des Hooks liegt bei etwa 2 s.**

   | Schlaf im Hook | Ergebnis | Antwortzeit |
   | --- | --- | --- |
   | 1 s | 200 | 1,4 s |
   | 1,7 s | 200 | 1,9 s |
   | 3 s, 6 s und 11 s | 500 `unexpected_failure` | jeweils nach 2,2 bis 2,6 s |

   Beim Abbruch wird **alles** zurückgerollt, auch der abgelegte Code und die
   `pg_net`-Anfrage. Folgen für den Bau:
   - Einreihen und Anstoßen müssen weit unter 2 s bleiben.
   - `set local lock_timeout` (etwa 200 ms, Fehler 55P03, fangbar) ist
     Pflicht, nicht Kür.
   - Ein Abbruch durch die Zeitgrenze (`query_canceled`) fängt `when others`
     nicht. Ihn verhindert nur, dass nichts wartet.
   - Ein Hook, der hängt, macht `/recover` für existierende Konten kaputt:
     Ausfall und Aufzählung zugleich.
3. **GoTrue verrät vorhandene Konten, schon heute.**

   | Anfrage | Ergebnis | Antwortzeit |
   | --- | --- | --- |
   | erstes `/recover`, existierendes Konto | 200 | 689 ms |
   | zweites `/recover` binnen 60 s, existierendes Konto | 429 `over_email_send_rate_limit` | 152 ms |
   | erstes `/recover`, unbekannter Name | 200 | 47 ms |
   | zweites `/recover`, unbekannter Name | 200 | 49 ms |

   Wer die Schnittstelle direkt anspricht, erkennt also an der 429 **und** an
   der Antwortzeit, ob ein Name existiert. Das ist unabhängig von diesem
   Vorhaben so, die Oberfläche kann es nicht verbergen. Es wird in der
   Spezifikation als Restrisiko benannt (siehe Abschnitt 7). Die Oberfläche
   zeigt trotzdem für alle Namen denselben Satz und dieselbe Wartezeit, damit
   sie selbst nichts zusätzlich verrät.
4. **Ein Trigger auf `auth.users` erreicht die Datenbank.**
   - `after update of encrypted_password` feuerte beim ersten Passwort
     (`alt_leer = true`) und bei einer späteren Änderung (`alt_leer = false`).
   - Er läuft mit `session_user = supabase_auth_admin` und als definer mit
     `current_user = postgres`.
   - Ablauf `verify`, `updateUser`, Anmeldung: dreimal 200. Das alte Passwort
     ist danach ungültig (400).
   - Die Mail „Passwort geändert“ aus 5.5 ist damit machbar.
   - Für die Zusicherung „keine andere private-Funktion für
     `supabase_auth_admin` ausführbar“ aus `242_passwort_ruecksetzung.sql`
     braucht der Trigger kein `grant`.
5. **Eine Anmeldung ändert den Passwort-Hash nicht.** Zwischen den beiden
   Passwortänderungen lag eine Anmeldung, und der Trigger feuerte genau
   zweimal.

**Folge für den Entwurf:** Weg 1 trägt. Geändert hat sich nur der Ton in 5.2:
Die Wartegrenze ist Pflicht, weil die Zeitgrenze des Hooks hart bei etwa 2 s
liegt.

## 9. Was dem Builder überlassen bleibt

- Genaue Spalten- und Funktionsnamen, Migrationen und ihr Schnitt.
- Die genauen Wiederholungsabstände für Code-Mails und die Grenze der eigenen
  Drossel, im Rahmen von 5.2 und 5.3.
- Ob der Bestätigungsschlüssel beim Abholen aus einer geleerten Klartextspalte
  oder flüchtig kommt.
- Die Mailtexte im Einzelnen, innerhalb der Hausregeln.
- Tests:
  - pgTAP für Hook-Zweige, Empfängerregel, Schließregeln und die neuen RPCs mit
    ihren Guards und Rechten (`revoke … from public, anon`, gezieltes
    `grant`).
  - Vitest für `mailinhalt.ts`, `PasswortNeu`, `Login`, die neue Seite und die
    Nutzerverwaltung.
  - Deno-Tests für die Funktion, falls sich dort etwas ändert.
  - Handabnahme in dev mit einer Adresse auf der Positivliste.
- Reihenfolge der Auslieferung. Fest steht nur: Migration vor dem Deploy, und
  `mail-versand` wird vor dem Merge in dev und prod neu deployt.

## 10. Abnahme in dev (02.12.2026)

Mit eigenem Testkonto `claude.probe` und echten Mails ans App-Postfach (Protokoll `ae_localdocs/handabnahme-2026-12-02-ruecksetzung-per-mail.md`): Startcode-Mail nach etwa 4 s im Postfach, Rücksetzmail in Sekunden, Mail „Passwort geändert“ etwa 4 s nach dem Speichern. Startcode einlösen bestätigt die Adresse, der Link-Weg bestätigt angemeldet, Deaktivieren entwertet offene Codes, vorhandene und unbekannte Namen zeigen am Bildschirm dasselbe.
