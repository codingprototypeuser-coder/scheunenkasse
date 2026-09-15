# Etappe 13 — Nutzerverwaltung, Anmeldename, Härtung, Abnahme (F-01, F-02, F-03, N-09)

Stand: 15.09.2026. Vorgänger: Etappe 12 samt Nachlese (`dfb8dfc`).

Die letzte Etappe des Umsetzungsplans. Sie baut den **Schreibweg auf
`nutzer_profil`**, der seit dem 02.09.2026 in der Policy-Migration angekündigt
ist („Rolle und Aktivkennzeichen ändert in E13 ein RPC mit eigenem Guard"),
gibt der Anmeldung einen **Nutzernamen** statt einer E-Mail-Adresse, belegt die
zwei Abnahmekriterien des Plans mit Tests und Messungen und fährt das
Abnahmedrehbuch einmal komplett gegen die Vorschau.

## Warum diese Etappe so geschnitten ist

Der Plan nannte für E13 drei Teile: Nutzerverwaltung, Härtung, Abnahme. Die
Härtung zerfiel beim Entwurf in vier Liefergegenstände verschiedener Art —
Code, eine Betriebsübung (Backup-Rückspielung), ein Dokument
(Verfahrensdokumentation) und ein Handlauf. Diese Spezifikation deckt den
**Code** vollständig ab. Die Übung ist verschoben (R7), das Dokument ein eigener
Auftrag (R8), der Handlauf steht unter „Abnahme".

Dazu kam am 15.09.2026 ein Wunsch, der bisher nirgends stand: **Anmeldung mit
einfachem Nutzernamen** („Andy", „Bernd123") statt E-Mail-Adresse, wobei eine
E-Mail-Adresse daneben für spätere Benachrichtigung oder Rücksetzung des
Passworts erhalten bleibt. Er gehört in diese Etappe, weil die Nutzerliste die
Anmeldekennung zeigen muss und weil die Nutzerverwaltung die einzige Stelle
ist, an der die E-Mail-Adresse gepflegt werden kann.

## Die Entscheidungen, die diesem Entwurf vorausgehen

### R1 — Ein RPC je Handlung, ein gemeinsamer privater Prüfer

Vier öffentliche Funktionen (`nutzer_liste`, `nutzer_rolle_setzen`,
`nutzer_aktiv_setzen`, `nutzer_kontakt_setzen`) statt einer Sammelfunktion mit
„null heisst unverändert" und statt einer zweiten Lesepolicy plus
Update-Policy.

- Eine Sammelfunktion kann bei einem Fehler nicht sagen, welches der drei
  Felder durchging; „null heisst unverändert" ist die Falle, die in diesem
  Projekt bereits zweimal Fehlercodes gekostet hat (SK086, SK105).
- Eine Policy erreicht `auth.users` nicht (E-Mail, letzte Anmeldung), und
  „nicht sich selbst" und „nicht der letzte Admin" lassen sich in einer Policy
  auf `nutzer_profil` nicht ohne Rekursionsrisiko formulieren. Die Ankündigung
  einer zweiten Lesepolicy in `20260902150200_nutzer_profil_policies.sql` wird
  in der neuen Migration per Kommentar zurückgenommen.

Die drei Prüfungen, die alle Schreibwege teilen, liegen in einem Helfer im
Schema `private`. Entschieden am 15.09.2026.

### R2 — Kein Admin ändert sich selbst, und der letzte aktive Admin ist unantastbar

Ein Admin kann weder die eigene Rolle senken noch sich selbst deaktivieren
(SK107). Der letzte aktive Admin kann auch durch einen anderen Admin nicht
herabgestuft oder deaktiviert werden (SK108). Beides ist **Guard im Server**,
nicht Bequemlichkeit der Maske — die Maske blendet die Handlungen zusätzlich
aus.

Die Zählung geschieht **unter Zeilensperre**: Alle Zeilen mit
`rolle = 'admin' and aktiv and auth_user_id is not null` werden `for update`
gesperrt, bevor gezählt wird. Ohne die Sperre sähen zwei Admins, die sich
gleichzeitig gegenseitig entfernen, beide „noch zwei" und schrieben gemeinsam
null. Die Bedingung auf das Konto ist kein Zierrat: Ein historischer Admin
ohne Anmeldekonto (R6) kann sich nicht anmelden und darf deshalb nicht als
Deckung für die Herabstufung des letzten **anmeldbaren** Admins zählen.
Entschieden am 15.09.2026.

**Präzisiert im Plan (Entscheidung 11):** Seriell ist SK108 unerreichbar,
weil der Aufrufer selbst mitzählt; der Zweig fängt den Wettlauf zweier
Admins, die sich gleichzeitig entfernen. Die Zählung liegt in einem
dritten Helfer `private.aktive_admins_mit_konto_sperren()`; pgTAP sichert
Zählung, Invariante und Existenz des Zweigs, der Wettlauf selbst wird in
der Handabnahme (Punkt 6) mit zwei Tabs gemessen.

### R3 — Der Anzeigename und die E-Mail-Adresse werden nur vom Admin gepflegt

Kein Selbstbedienungsfeld „Mein Name". Der Anzeigename kommt aus dem Dashboard
als Lokalteil der Adresse und braucht eine Korrektur, ohne dass jemand ins
Dashboard muss; das ist eine Admin-Handlung in der Nutzerliste. Beide Felder
sind **ein Dialog, eine Handlung, eine Funktion** (`nutzer_kontakt_setzen`).
Entschieden am 15.09.2026.

### R4 — Der Nutzername ist der Lokalteil einer festen Kunstadresse, keine Nachschlagetabelle

Supabase Auth meldet per Passwort nur mit E-Mail-Adresse oder Telefonnummer
an. Läge der Nutzername in einer Tabelle, bräuchte die Anmeldeseite **vor**
dem Login eine für `anon` aufrufbare Funktion „Name → Adresse", und die liesse
jeden Unangemeldeten Namen durchprobieren.

Stattdessen eine feste Abbildung im Client: Enthält die Eingabe **kein `@`**,
wird sie in Kleinschreibung zu `<name>@konto.scheunenkasse.invalid`. Enthält
sie ein `@`, geht sie unverändert durch — die beiden bestehenden Admin-Konten
in prod mit echten Adressen melden sich weiter wie bisher an, F-01 bleibt
damit erfüllt und wird erweitert, nicht ersetzt.

Regeln für den Nutzernamen: Buchstaben `a–z`, Ziffern, Punkt und Bindestrich,
3 bis 32 Zeichen, Vergleich ohne Rücksicht auf Gross- und Kleinschreibung
(die Abbildung schreibt klein; Supabase normalisiert Adressen ebenso). Ein
Verstoss ergibt einen Satz vor dem Absenden.

Der Admin legt „Bernd123" im Dashboard als `bernd123@konto.scheunenkasse.invalid`
an, „Auto Confirm User" angekreuzt (Runbook 1.4). An diese Adresse geht nie
Post; das Passwort setzt bei Verlust der Admin im Dashboard zurück. Der
Profil-Trigger nimmt den Lokalteil als ersten Anzeigenamen — für „bernd123"
passend, korrigierbar über R3.

**Nachzumessen, bevor der Plan die Domain festschreibt:** ob das Dashboard
und GoTrue die Endung `.invalid` (RFC 2606) annehmen. Erster Task des Plans,
in dev, mit einem Wegwerfkonto. Ausweich ist eine Subdomain einer Domain, die
der Verein besitzt; die Abbildung kennt die Domain an genau einer Stelle
(`src/auth/anmeldename.ts`), und `nutzer_liste` kennt sie an genau einer
zweiten (siehe Teil 1), beide mit Verweis aufeinander.

**Gemessen am 15.09.2026 (Task 1):** Dashboard und GoTrue nehmen
`konto.scheunenkasse.invalid` an (Profil-Trigger gefeuert, Passwort-Login
HTTP 200); keine Ersatzdomain nötig.

Entschieden am 15.09.2026.

### R5 — Die echte E-Mail-Adresse ist eine Spalte des Profils, nicht Teil des Anmeldekontos

`nutzer_profil.email text null`. Nur der Admin schreibt sie (R3). Wer die
Adresse bei Verlust des Passworts ins Dashboard trägt, tut das von Hand. Sie steht
**nicht** in der Spaltenliste des `select`-Grants an `authenticated`; ein
Nutzer sieht sie im eigenen Profil nicht. Das ist bewusst schmal und lässt
sich später öffnen. In `auth.users` kann sie nicht liegen: Der Admin hat
keinen Dienstschlüssel (F-02), und die Anmeldeadresse ist die Kunstadresse aus
R4.

**Was daraus folgt und ausserhalb dieser Etappe bleibt:** Die Rücksetz-Mail
von Supabase ginge an die Kunstadresse. Rücksetzung und Benachrichtigung über
die Profil-Adresse brauchen einen eigenen Weg und werden in §9 als offener
Punkt eingetragen. Entschieden am 15.09.2026.

### R6 — Profile ohne Anmeldekonto sind sichtbar, aber unveränderlich

`auth_user_id is null` heisst: Konto im Dashboard gelöscht, Profil als
historischer Namensträger erhalten (N-09). Die Liste zeigt solche Zeilen
gedämpft am Ende mit „kein Anmeldekonto" und ohne Handlungen; alle drei
Schreibfunktionen weisen sie mit SK109 ab. Ein Name im Kassenbuch bleibt, wie
er gebucht wurde. Entschieden am 15.09.2026.

### R7 — Die Backup-Rückspielung ist verschoben, ohne festen Termin

Runbook 5 verlangt für die Übung ein drittes Supabase-Projekt; der Free Tier
erlaubt zwei aktive je Organisation, dev und prod belegen sie. Docker für
einen lokalen Stack ist auf dem Entwicklungsrechner nicht vorhanden. Die
Übung wird **nicht** in dieser Etappe gefahren. Runbook 5 vermerkt: noch nicht
durchgeführt, Grund, nächster Anlauf vor der ersten echten Veranstaltung
(dev pausieren und Wegwerfprojekt, oder Docker und `supabase start`). Runbook
7 führt die Zeile.

Zur Einordnung, weil die Frage kam: dev ist **kein** Backup von prod. Beide
teilen nur das Schema; die Daten sind verschieden. Das Backup ist der
wöchentliche Dump aus `backup.yml`, und die Übung beantwortet, ob aus diesem
Dump wieder ein laufendes System wird. Entschieden am 15.09.2026.

### R8 — Die Verfahrensdokumentation ist ein eigener Auftrag

`docs/verfahrensdokumentation.md` (GoBD) braucht Angaben, die nur der Verein
hat (Verantwortliche, Aufbewahrung, Steuerberater). Sie wird in §9 als
offener Punkt geführt und nicht in dieser Etappe geschrieben. Entschieden am
15.09.2026.

### R9 — Zwei Admins in verschiedenen Händen bleibt ein Abnahmepunkt

Runbook 1.4 ist halb erfüllt (beide Admin-Konten in denselben Händen). Kein
Code: Die Handabnahme bekommt den Punkt „dritter Admin in fremder Hand
ernannt, einmal angemeldet", ausgeführt, sobald es die Person gibt. Die neue
Nutzerliste macht das Ernennen in der Anwendung möglich. Entschieden am
15.09.2026.

## Teil 1 — Die Migration

Eine Datei `supabase/migrations/<stempel>_rpc_nutzerverwaltung.sql`. Alle
Funktionen `security definer`, `set search_path = ''`, vollqualifizierte
Namen, je Funktion `revoke all ... from public, anon` und dann gezielt
`grant execute`. Auf `nutzer_profil` weiterhin **kein** `force row level
security` und **kein** Schreibprivileg für `authenticated`.

### Die Spalte

```sql
alter table public.nutzer_profil add column email text null;
```

Mit Check-Constraint `nutzer_profil_email_form`: null, oder getrimmt gleich
dem Wert, enthält `@`, höchstens 254 Zeichen. Die Spalte kommt **nicht** in
den bestehenden spaltenweisen `select`-Grant (R5). Kommentar an der Spalte:
Kontaktadresse, nicht Anmeldeadresse; siehe R4/R5.

### Der Helfer `private.nutzer_ziel_sperren(p_profil_id uuid) returns public.nutzer_profil`

Läuft die drei Prüfungen, die alle Schreibwege teilen, in dieser Reihenfolge,
und gibt die Zielzeile **mit `for update` gesperrt** zurück:

1. `p_profil_id is null` oder keine Zeile → **SK106**
   „Diesen Nutzer gibt es nicht. Bitte die Liste neu laden."
2. Zeile ist das eigene Profil (`id = private.aktuelles_profil_id()`) →
   **SK107** „Das eigene Konto lässt sich hier nicht ändern. Bitte einen
   anderen Admin bitten."
3. `auth_user_id is null` → **SK109** „Dieses Profil hat kein Anmeldekonto
   mehr und bleibt nur als Name im Kassenbuch."

`revoke all ... from public, anon, authenticated`. Schema `private`, kein
REST-Endpunkt; die öffentlichen Funktionen rufen ihn als Eigentümer.
`nutzer_ziel_sperren` nimmt zuerst eine Transaktionssperre
(`pg_advisory_xact_lock`), damit zwei Admins, die sich gleichzeitig
treffen, sich nicht verschränken (40P01), sondern der zweite SK108
bekommt.

### Der Helfer `private.aktive_admins_mit_konto_sperren() returns integer`

Sperrt `for update` alle Zeilen mit `rolle = 'admin' and aktiv and
auth_user_id is not null` und zählt sie. Schema `private`, `revoke all ...
from public, anon, authenticated`; die öffentlichen Funktionen rufen ihn
als Eigentümer, bevor sie den letzten aktiven Admin herabstufen oder
deaktivieren wollen (R2, SK108).

### Der Admin-Guard, wörtlich in jeder der vier öffentlichen Funktionen

```plpgsql
v_rolle := private.aktuelle_rolle();
if v_rolle is null then
  raise exception 'Ihr Benutzerkonto ist nicht freigeschaltet. Bitte an die Kassenleitung wenden.'
    using errcode = 'SK001';
end if;
if v_rolle < 'admin' then
  raise exception 'Für die Nutzerverwaltung fehlt Ihnen die Berechtigung.'
    using errcode = 'SK002';
end if;
```

Der SK001-Satz ist der aus `kassenabschluss_korrigieren`, unverändert.

### Die Zeilenform, die alle vier Funktionen liefern

Ein `jsonb`-Objekt je Profil, gebaut von einem zweiten Helfer
`private.nutzer_zeile(p public.nutzer_profil, p_ich uuid) returns jsonb`,
damit Liste und Schreibantworten nicht driften. `p_ich` ist die
Profilkennung des Aufrufers, einmal ermittelt statt je Zeile
(Plan-Entscheidung 4):

| Feld | Quelle |
| --- | --- |
| `id` | `nutzer_profil.id` |
| `anzeigename` | `nutzer_profil.anzeigename` |
| `anmeldename` | Lokalteil von `auth.users.email`, wenn die Domain `konto.scheunenkasse.invalid` ist; sonst die volle Adresse; null ohne Konto |
| `email` | `nutzer_profil.email` (R5) |
| `rolle` | `nutzer_profil.rolle` |
| `aktiv` | `nutzer_profil.aktiv` |
| `konto_vorhanden` | `auth_user_id is not null` |
| `letzte_anmeldung` | `auth.users.last_sign_in_at`, null wenn nie |
| `ist_ich` | `id = private.aktuelles_profil_id()` |

Der Left Join auf `auth.users` ist der Grund für `security definer`; kein
Angemeldeter darf dieses Schema lesen. Die Kunstdomain steht hier als
Konstante mit Verweis auf `src/auth/anmeldename.ts` (R4) — der Client
berechnet den Anmeldenamen **nicht** selbst, damit er die Domain nur zum
Anmelden kennt.

### `public.nutzer_liste() returns setof jsonb`

`stable`. Guard, dann alle Profile, sortiert `aktiv desc, konto_vorhanden
desc, anzeigename`. Historische Namensträger stehen damit am Ende (R6).

### `public.nutzer_rolle_setzen(p_profil_id uuid, p_rolle text) returns jsonb`

`p_rolle` ist **text**, nicht das Enum: Ein unbekannter Wert soll **SK111**
„Diese Rolle gibt es nicht." ergeben und kein englisches 22P02. Ablauf:

1. Guard.
2. `p_rolle` gegen die drei Werte prüfen → SK111.
3. `v_ziel := private.nutzer_ziel_sperren(p_profil_id)`.
4. Ist `v_ziel.rolle = p_rolle`: keine Änderung, Zeile zurückgeben (idempotent).
5. Ist `v_ziel.rolle = 'admin' and v_ziel.aktiv` und `p_rolle <> 'admin'`:
   alle Zeilen `rolle = 'admin' and aktiv and auth_user_id is not null` mit
   `for update` sperren und zählen (R2); ist es genau eine → **SK108** „Der
   letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden."
6. `update`, Zeile zurückgeben.

`geaendert_am` schreibt der bestehende Trigger `nutzer_profil_geaendert_am`;
ein Zeitstempel ordnet hier nichts, deshalb reicht `now()` (vgl. Memory
„eine Sperre ordnet keine Zeitstempel" — die Regel gilt, wenn zwei Buchungen
unter der Sperre eine Reihenfolge tragen müssen; das ist hier nicht der Fall).

### `public.nutzer_aktiv_setzen(p_profil_id uuid, p_aktiv boolean) returns jsonb`

Wie oben; die Admin-Zählung nur, wenn `p_aktiv = false` und die Zielzeile
ein aktiver Admin ist. Ein fehlendes `p_aktiv` (null) ist ein Client-Fehler
und keine unbekannte Kennung: Es bekommt einen eigenen Code **SK113** mit dem
Satz „Der Vorgang ist unvollständig. Bitte die Seite neu laden." SK086 wird
nicht gedehnt — sein Satz spricht von einer fehlenden Kennung, und die
Wächter-Migration von Etappe 8 hat entschieden, dass ein Code genau einen
Satz trägt. SK106 bleibt der Kennung vorbehalten. Reaktivieren
(`p_aktiv = true`) ist ausdrücklich erlaubt und braucht keine Zählung.

### `public.nutzer_kontakt_setzen(p_profil_id uuid, p_anzeigename text, p_email text) returns jsonb`

Guard, Helfer, dann: `btrim(p_anzeigename)` leer oder länger als 80 Zeichen
→ **SK110** „Der Anzeigename fehlt oder ist länger als 80 Zeichen." `p_email`
darf null oder leer sein (wird zu null); sonst getrimmt, muss `@` enthalten
und höchstens 254 Zeichen lang sein → **SK112** „Die E-Mail-Adresse ist nicht
gültig." Der Check-Constraint der Tabelle bleibt die zweite Schicht.

### Fehlercodes dieser Migration

| Code | Bedeutung |
| --- | --- |
| SK106 | Diesen Nutzer gibt es nicht (Kennung fehlt oder unbekannt) |
| SK107 | Das eigene Konto lässt sich nicht ändern (R2) |
| SK108 | Der letzte aktive Admin kann nicht herabgestuft oder deaktiviert werden (R2) |
| SK109 | Profil ohne Anmeldekonto, nur noch Name im Kassenbuch (R6, N-09) |
| SK110 | Anzeigename fehlt oder ist länger als 80 Zeichen |
| SK111 | Diese Rolle gibt es nicht |
| SK112 | Die E-Mail-Adresse ist nicht gültig |
| SK113 | Der Vorgang ist unvollständig (`p_aktiv` fehlt) |

Dazu SK001 und SK002 aus früheren Etappen.

### Privilegien

Je öffentliche Funktion `revoke all on function ... from public, anon` und
`grant execute ... to authenticated`. Beide Helfer zusätzlich `from
authenticated` entzogen. Keine neue Policy, kein neuer Tabellen-Grant.

## Teil 2 — Anmeldename und Datenschicht

### `src/auth/anmeldename.ts` (neu)

```ts
export const KONTO_DOMAIN = 'konto.scheunenkasse.invalid'
export function pruefeAnmeldename(eingabe: string): string | null  // Satz oder null
export function zuAnmeldeadresse(eingabe: string): string
```

`zuAnmeldeadresse` trimmt; enthält die Eingabe ein `@`, kommt sie unverändert
zurück; sonst `${eingabe.toLowerCase()}@${KONTO_DOMAIN}`. `pruefeAnmeldename`
liefert für Eingaben ohne `@` den Satz „Der Anmeldename besteht aus 3 bis 32
Buchstaben, Ziffern, Punkten oder Bindestrichen." bei Verstoss, sonst null;
Eingaben mit `@` werden nicht geprüft (Supabase antwortet selbst). Beide mit
Test `anmeldename.test.ts`.

### `src/pages/Login.tsx`

Feld „Anmeldename" statt „E-Mail-Adresse", `type="text"`,
`inputMode="text"`, `autoComplete="username"`, `autoCapitalize="none"`,
`autoCorrect="off"`. Hilfetext unter dem Feld: „Nutzername oder
E-Mail-Adresse". Vor dem Absenden `pruefeAnmeldename`; ein Satz erscheint im
bestehenden `Hinweis` „Anmeldung nicht möglich". `anmelden` aus dem
`SessionProvider` bekommt bereits die aufgelöste Adresse; dort ändert sich
nichts.

### `src/nutzer/typen.ts` (neu)

```ts
export interface NutzerZeile {
  id: string
  anzeigename: string
  anmeldename: string | null
  email: string | null
  rolle: Rolle
  aktiv: boolean
  kontoVorhanden: boolean
  letzteAnmeldung: string | null
  istIch: boolean
}
export const ROLLEN_TITEL: Record<Rolle, string>  // 'Benutzer' | 'Verwalter' | 'Admin'
```

`Rolle` per `import type` aus `src/data/nutzerProfil.ts` — derselbe Weg, den
`src/auth/rollen.ts` heute schon geht.

### `src/data/nutzerVerwaltung.ts` (neu)

Vier Funktionen, jede ruft genau eine RPC und übersetzt Fehler per
`zuAppError`:

```ts
ladeNutzer(client): Promise<NutzerZeile[]>
setzeRolle(client, id, rolle: Rolle): Promise<NutzerZeile>
setzeAktiv(client, id, aktiv: boolean): Promise<NutzerZeile>
setzeKontakt(client, id, anzeigename: string, email: string | null): Promise<NutzerZeile>
```

Typen per `import type` aus `src/nutzer/typen.ts`. CLAUDE.md bekommt den
Absatz für `src/nutzer/` (importiert `components/` und `lib/`, nie `pages/`,
`data/` oder `auth/`).

## Teil 3 — Die Oberfläche

### Route und Navigation

`src/pages/verwaltung/Nutzer.tsx`, Route `/verwaltung/nutzer`, in `App.tsx`
als verschachteltes `<Route element={<RequireRolle mindestens="admin" />}>`
**innerhalb** des Verwalter-Blocks. Ein Verwalter, der den Pfad von Hand
eingibt, sieht „Nur für Admins" — die Sätze stehen in `RequireRolle` bereit.

`Shell.tsx`: Die Einträge von `VERWALTUNGSPUNKTE` bekommen ein optionales
Feld `ab: Rolle`; `punkte` filtert je Eintrag mit `hatMindestensRolle`,
statt zwei Listen zu führen. Elfter Punkt `{ zu: '/verwaltung/nutzer', text:
'Nutzer', ab: 'admin' }` am Ende der Leiste, derselbe hingenommene Kompromiss
wie bei jedem Punkt seit „Einkauf". Der Shell-Test „alle zehn
Verwaltungspunkte" wird zu „zehn für Verwalter, elf für Admin".

### Die Liste

Tabelle mit `kartenliste` (klappt unter 48rem in Karten). Spalten:
Anzeigename, Anmeldename, E-Mail, Rolle, Status, letzte Anmeldung
(`formatiereZeitpunkt`, „nie" bei null). Leerzustand: „Noch keine Nutzer.
Konten werden im Supabase-Dashboard angelegt (Runbook 1.4)." — nie erreichbar,
weil der Admin selbst drinsteht, steht trotzdem.

Je Zeile drei Handlungen in `src/nutzer/NutzerZeile.tsx`:

- **Rolle**: ein `<select>` mit den drei Rollen, beschriftet. Änderung
  speichert sofort; der Erfolg steht als Satz in einer `aria-live`-Statuszeile
  der Seite („Bernd ist jetzt Verwalter."). Kein Dialog: Der Wert bleibt
  sichtbar, rückgängig ist ein zweiter Griff.
- **Status**: ein Knopf mit wechselndem Namen „Deaktivieren" / „Aktivieren",
  **ohne** `aria-pressed` (Regel Umschaltknöpfe, Präzedenz `Bestand.tsx`).
  Deaktivieren öffnet einen `Dialog` mit Rückfrage „Bernd deaktivieren? Der
  nächste Schreibversuch wird abgewiesen." und Knöpfen „Deaktivieren" /
  „Abbrechen". Aktivieren braucht keine Rückfrage.
- **Kontaktdaten**: Knopf „Bearbeiten" öffnet einen `Dialog` mit Anzeigename
  und E-Mail-Adresse, Knöpfe „Speichern" / „Abbrechen".

Die **eigene Zeile** (`istIch`) zeigt statt der Handlungen den Satz „Das
eigene Konto ändert ein anderer Admin." Zeilen **ohne Konto** stehen gedämpft
(`text-text-schwach`) mit „kein Anmeldekonto" und ohne Handlungen (R6).
Beides ist Bequemlichkeit; SK107 und SK109 bleiben die Grenze.

**Fehler**: Der Satz des Servers erscheint unverändert in einem `Hinweis
art="fehler"` über der Liste. Nach einem Fehler wird die Liste **neu
geladen**, weil ein SK108 oder SK106 bedeutet, dass ein anderer Admin gerade
etwas geändert hat. Nach Erfolg ersetzt die zurückgegebene Zeile die alte,
ohne Neuladen. Während eines Aufrufs sind die Handlungen **aller** Zeilen
sichtbar gesperrt (`disabled`), bis die Antwort da ist; die Seite selbst
(Laden, Hinweise) bleibt bedienbar. Präzisiert nach dem Schlussreview am
15.09.2026: Ein Guard, der still verschluckt, während der Knopf frei
aussieht, wäre stilles Scheitern.

## Tests

**pgTAP, `supabase/tests/240_rpc_nutzerverwaltung.sql`** — eine Transaktion,
`rollback` am Ende, Anna wird darin auf `admin` gehoben und ruft per
JWT-Claims (Muster 233):

- SK001 (Bernd, inaktiv), SK002 (Anna als Benutzerin) — für alle vier
  Funktionen
- SK106 (unbekannte Kennung, null), SK107 (Anna auf sich selbst), SK109
  (ein `zzz-test`-Profil ohne Konto), SK110 und SK112 (Kontaktdaten), SK111
  (Rolle „chef"), SK113 (`p_aktiv` null)
- Idempotenz: gleiche Rolle zweimal ändert `geaendert_am` nicht
- `nutzer_liste`: `anmeldename` für Kunstadresse (Lokalteil) und echte
  Adresse (voll), `ist_ich` genau einmal wahr, Sortierung (inaktiv und
  kontolos hinten), `email` aus dem Profil
- Schreibantwort hat dieselbe Form wie die Listenzeile (Schlüsselmenge)
- **Der letzte Admin** — drei Teile: **Zählung** (`private.aktive_admins_mit_konto_sperren()`
  liefert die erwartete Zahl aktiver Admins mit Konto), **Invariante** (der
  Test setzt innerhalb der Transaktion alle anderen aktiven Admin-Zeilen auf
  `aktiv = false`; Annas Herabstufung und Deaktivierung durch ein zweites
  Testkonto (Bernd, in der Transaktion aktiviert und auf `admin` gehoben)
  müssen SK108 ergeben; Reaktivieren und Wechsel auf `admin` bleiben erlaubt;
  ein zusätzlich angelegter `zzz-test`-Admin **ohne Konto** ändert daran
  nichts — SK108 kommt trotzdem, R2, Kontobedingung) und **Existenz des
  Zweigs** (der Guard wird tatsächlich durchlaufen). Nach dem `rollback` ist
  der echte dev-Admin unberührt. **Das ist die eine Stelle, an der ein Test
  eine echte Zeile anfasst**; sie steht mit Begründung im Kopfkommentar. Die
  Zählung ist relativ, nie absolut. Der Wettlauf zweier gleichzeitiger Admins
  wird pgTAP nicht gemessen, sondern in der Handabnahme (Punkt 6) mit zwei
  Tabs.

**pgTAP, `241_deaktivierung_wirkt_sofort.sql`** — das Abnahmekriterium des
Plans: Bernd wird in der Transaktion aktiviert und kassiert erfolgreich (ein
Bon mit `zzz-test`-Artikel); Anna (admin) ruft `nutzer_aktiv_setzen(bernd,
false)`; Bernds nächstes `kassieren` mit **denselben JWT-Claims** endet in
SK001. Derselbe Aufruf zweimal, anderes Ergebnis, kein Token-Ablauf. Das
Bon-Fixture übernimmt das Muster aus `100_rpc_kassieren.sql`; die
Bon-Nummer kommt aus der Zählerzeile `private.bon_nummer_zaehler`, nicht aus
einer Sequenz, und rollt deshalb mit zurück. Fixtures belegen keine
erreichbaren Bon-Nummern (Zukunftsfenster, Regeln aus Etappe 11).

**Vitest**: `anmeldename.test.ts` (Abbildung, Kleinschreibung, `@`
durchreichen, jede Regel einzeln), `nutzerVerwaltung.test.ts` (Übersetzung
der Rohform, Fehlerweg), `Nutzer.dom.test.tsx` (eigene Zeile ohne Handlungen,
Zeile ohne Konto, Rückfrage vor Deaktivieren, kein Aufruf bei „Abbrechen",
Statussatz nach Rollenwechsel, SK108 als Hinweis plus Neuladen, Leerzustand),
`Shell.dom.test.tsx` (zehn Punkte für Verwalter, elf für Admin),
`Login.dom.test.tsx` (Feld „Anmeldename", Satz bei ungültigem Namen, Aufruf
von `anmelden` mit der aufgelösten Adresse).

**Erster Task des Plans, vor der Migration**: in dev ein Wegwerfkonto
`zzz-test-anmeldename@konto.scheunenkasse.invalid` im Dashboard anlegen und
die Anmeldung gegen dev messen (R4). Scheitert es an der Endung, wird die
Domain in `KONTO_DOMAIN` und in `private.nutzer_zeile` getauscht, bevor
irgendetwas gebaut wird. Das Konto bleibt bis zur Handabnahme bestehen
(Punkt 1) und wird danach im Dashboard gelöscht; sein Profil bleibt als
historischer Namensträger stehen. Test 240 verlässt sich **nicht** darauf:
Er legt sein SK109-Profil selbst an (`insert ... auth_user_id null`,
Rollback), damit er von keinem Dashboard-Handgriff abhängt.

## Härtung und Abnahme

**REST-Nachweis (zweites Abnahmekriterium des Plans, E4/E13)** — ein
dokumentierter Messschritt in `ae_localdocs/handabnahme-etappe-13.md`, kein
`test:tools`-Fall (test:tools läuft ohne Netz). Drei `curl`-Aufrufe gegen
dev, jeder mit erwartetem Code, dazu die PostgREST-Fassung aus
`supabase/.temp/rest-version`:

| Aufruf | Erwartet |
| --- | --- |
| `PATCH /rest/v1/nutzer_profil?id=eq.<anna>` als `anon` | 42501 |
| dasselbe mit Annas Token | 42501 (kein `update`-Grant) |
| `POST /rest/v1/rpc/nutzer_rolle_setzen` mit Annas Token | SK002 |

**Handabnahme gegen die Vorschau** (`ae_localdocs/handabnahme-etappe-13.md`).
**Zielkonto für jeden Schritt ist das Wegwerfkonto aus R4** — Anna bleibt
`benutzer` und aktiv, Bernd bleibt inaktiv, sonst wird `test:db` rot (Memory
„Rolle anheben macht pgTAP rot"). Die Abnahme endet mit derselben `db
query`-Kontrolle der drei Profile, die vor jedem `test:db` steht.

1. Anmeldung mit Nutzernamen (Wegwerfkonto aus R4) und mit echter Adresse
   (bestehendes Konto); ungültiger Name zeigt den Satz vor dem Absenden.
2. Rollenwechsel: im zweiten Tab nach Neuladen sichtbar (Navigation zeigt
   oder verbirgt Verwaltungspunkte).
3. Deaktivierung: im zweiten Tab **ohne Neuladen** schlägt das nächste
   Kassieren mit dem SK001-Satz fehl; nach Neuladen die Phase „Dieses Konto
   ist gesperrt".
4. Reaktivierung, danach Kassieren wieder möglich.
5. Kontaktdaten: Anzeigename erscheint sofort in Kopfzeile und Liste.
6. Eigene Zeile ohne Handlungen; letzter Admin: SK108 als Satz, Liste
   neu geladen.
7. Benutzer und Verwalter sehen weder den Punkt „Nutzer" noch die Seite
   („Nur für Admins" bei Direktaufruf).
8. Die drei REST-Messungen.
9. Aus Etappe 12 offen: CSV-Download am Telefon, Druckdialog der drei
   Druckseiten.
10. R9: dritter Admin in fremder Hand — ausgeführt, sobald es die Person
    gibt; bis dahin als offen protokolliert.

**Abschluss wie gehabt**: Push, PR, Handabnahme gegen die Vorschau, die
Migration atomar in einem Aufruf gegen prod **vor** dem Merge, Merge =
Deploy, Live-Seite rendern. `test:db` nie, während prod verknüpft ist.

## Was die Spezifikation nachzieht (Änderung 1.8)

- **F-01**: Anmeldung mit **Anmeldename** und Passwort; ein Anmeldename ohne
  `@` wird zur Kunstadresse `<name>@konto.scheunenkasse.invalid`, eine
  Eingabe mit `@` gilt als E-Mail-Adresse (R4). „Magic Link als Option"
  bleibt stehen, eingeschränkt auf Konten mit echter Adresse — an eine
  Kunstadresse kommt kein Link an.
- **F-02**: Der Admin legt Konten im Dashboard mit der Kunstadresse an,
  „Auto Confirm User" angekreuzt.
- **F-03**: „Der Admin ändert Rollen, deaktiviert **und reaktiviert** Nutzer
  und pflegt Anzeigename und E-Mail-Adresse in der Anwendung. Ein Admin
  ändert nie das eigene Konto; der letzte aktive Admin ist nie herabstufbar
  oder deaktivierbar (R2)."
- **Abschnitt 3**: die letzte Zeile wird „Nutzer anlegen (Dashboard), Rollen
  ändern, Nutzer deaktivieren und reaktivieren, Kontaktdaten pflegen".
- **Abschnitt 6**: `nutzer_liste`, `nutzer_rolle_setzen`,
  `nutzer_aktiv_setzen`, `nutzer_kontakt_setzen` und drei Helfer
  `private.nutzer_ziel_sperren`, `private.nutzer_zeile` und
  `private.aktive_admins_mit_konto_sperren`, mit dem Grund für
  `security definer` (`auth.users`) und der Sperre (R2).
- **Abschnitt 7**: `nutzer_profil` bekommt `email (nullbar, Kontaktadresse,
  nicht Anmeldeadresse)`.
- **Abschnitt 7.2**: SK106 bis SK113.
- **Abschnitt 9**: drei neue Punkte — Passwort-Rücksetzung und
  Benachrichtigung über die Profil-Adresse (R5); Backup-Rückspielung (R7);
  Verfahrensdokumentation GoBD (R8).
- **Kopfzeile**: Version 1.8.

**Runbook**: 1.4 (Anlegen mit Kunstadresse, Rollen fortan in der Anwendung),
1.5 (der Satz „die Rollen-RPC kommt erst in E13" wird Vergangenheit; Bernd
kann jetzt in der Anwendung deaktiviert werden, der SQL-Handgriff bleibt als
Ausweich), 5 (R7), 7 (Zeile zu R7). **CLAUDE.md**: Absatz `src/nutzer/`.

## Was nicht gebaut wird

- **Anlegen und Löschen von Konten** in der Anwendung — F-02, kein
  Dienstschlüssel im Browser.
- **Passwort-Rücksetzung und Benachrichtigung per E-Mail** — R5, §9.
- **Zweite Lesepolicy auf `nutzer_profil`** — R1.
- **Selbstpflege des Anzeigenamens** — R3.
- **Backup-Rückspielung** — R7, Runbook 5 und 7.
- **Verfahrensdokumentation** — R8, §9.
- **Ein eigenes Nutzernamen-Feld in der Datenbank** — R4; der Name ist die
  Anmeldeadresse.
