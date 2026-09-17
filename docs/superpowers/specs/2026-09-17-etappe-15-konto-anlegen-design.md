# Etappe 15 — Konten in der Anwendung anlegen (F-02, F-03)

Stand: 17.09.2026. Vorgänger: `38d1414` (Anlassfeld am Kassenabschluss).

Diese Etappe kehrt F-02 um: Neue Konten entstehen künftig in der Anwendung
statt im Supabase-Dashboard. Der Grund, aus dem F-02 das bisher untersagt hat,
ist am 17.09.2026 gemessen worden und fällt weg.

## Das Problem

Der letzte Betriebsvorgang, der die Anwendung verlässt, ist das Anlegen eines
Kontos. Ein Kassenwart, der jemanden neu an den Tresen stellt, braucht dafür
heute ein Supabase-Dashboard — ein Werkzeug, das er weder kennen noch besitzen
sollte. Dieselbe Begründung hat Etappe 14 für die Passwort-Rücksetzung
angeführt und dort aufgelöst.

F-02 hatte den Einladungsablauf ausdrücklich zurückgestellt:

> Er bräuchte einen Dienstschlüssel mit Administratorrechten, der in einer rein
> statischen Anwendung nur im Browser liegen könnte, und dort wäre er für jeden
> lesbar.

Der Übergabezettel der Sitzung vom 17.09. hat daraus geschlossen, es brauche
**eine Edge Function als Träger**. Das ist eine Umgebungsbehauptung, die
niemand nachgezählt hatte — und sie widerspricht der Grundregel des Hauses:
*Es gibt keinen vertrauenswürdigen Code ausserhalb der Datenbank.* Etappe 14
hat denselben Weg schon einmal geprüft und verworfen (R1 dort: „Eine Edge
Function mit `service_role`-Schlüssel wäre genau der Trust-Anker, den das
Projekt bisher vermieden hat").

Die Behauptung hinter F-02 lautet in Wahrheit: *Ein Konto anzulegen heisst, ein
Passwort zu setzen, und das kann nur ein Dienstschlüssel.* Der zweite Teil ist
richtig. Der erste ist falsch, seit Etappe 14 den Rücksetzweg gebaut hat.

## Die Messung, die diesem Entwurf vorausgeht

Am 17.09.2026, 17:45–17:55, in **dev** (`swgzdjwxedstqaednphx`), mit einem
Wegwerfkonto `spike.probe@konto.scheunenkasse.invalid`, das danach restlos
entfernt wurde (`test:db` anschliessend 1520 grün, dev-Zustand unverändert).

| Frage | Messung |
| --- | --- |
| Darf Postgres in die Auth-Tabellen schreiben? | `has_table_privilege('postgres', 'auth.users', 'insert')` = **true**, dasselbe für `auth.identities` |
| Ist ein Konto ohne Passwort zulässig? | ja — `encrypted_password is null` |
| Nimmt GoTrue dafür eine Rücksetzung an? | **ja** — `POST /auth/v1/recover` erzeugt den achtstelligen Code, `private.auth_mail_abfangen` fängt ihn ab, die Zeile steht in `public.passwort_ruecksetzung` |
| Trägt der Weg bis zum Ende? | `POST /auth/v1/verify` (recovery) → `PUT /auth/v1/user` (password) → Anmeldung: dreimal HTTP 200 |
| Entsteht das Profil von selbst? | ja — der Trigger `private.nutzer_profil_aus_auth_user` legt es an, Rolle `benutzer`, Anzeigename aus `raw_user_meta_data ->> 'anzeigename'` |

Damit ist bewiesen, was der Entwurf braucht: **kein Dienstschlüssel, keine Edge
Function, keine `create extension`, kein `crypt()`.**

**Nachmessung am 17.09.2026, 20:56,** ebenfalls in dev, mit einem echten, über
`nutzer_anlegen` angelegten Konto — diesmal **nicht** in einer
zurückgerollten Transaktion. Nötig war das, weil die Probe von 17:45 ein im
**Dashboard** angelegtes Konto verwendet hatte, dessen `raw_user_meta_data`
`email_verified: true` trug — eine andere Zeilenform als die, die diese
Funktion tatsächlich schreibt (sie lässt das Feld bewusst weg, siehe R4/R7
unten). Ohne die Nachmessung wäre der Beleg für „GoTrue akzeptiert das" ein
Beleg für die falsche Zeile gewesen.

Ablauf, viermal HTTP 200: `POST /auth/v1/recover` → Code in
`public.passwort_ruecksetzung` (über den Hook) → `POST /auth/v1/verify`
(recovery) → `PUT /auth/v1/user` (Passwort) → Anmeldung. Anschliessend
antwortete `rpc/nutzer_liste`, mit dem Zugriffstoken dieser Sitzung aufgerufen,
mit SK002. Das Konto wurde danach vollständig entfernt und dev neu ausgezählt:
3 Konten, 4 Profile, keine Waise.

Drei Nebenbefunde derselben Messung, die in die Umsetzung eingehen:

- `auth.users.confirmed_at` und `auth.identities.email` sind **erzeugte**
  Spalten (`attgenerated = 's'`) und dürfen nicht geschrieben werden.
- Acht Spalten wollen `''` statt NULL: `confirmation_token`, `recovery_token`,
  `email_change`, `email_change_token_new`, `email_change_token_current`,
  `phone_change`, `phone_change_token`, `reauthentication_token`. GoTrue liest
  sie in Go als `string`; NULL fällt erst zur Laufzeit auf, beim Anmelden.
  **Nur vier davon tragen eine Vorgabe** (`phone_change`, `phone_change_token`,
  `email_change_token_current`, `reauthentication_token`); bei den anderen vier
  steht `''` nur deshalb, weil das Dashboard es hineinschreibt. Wer sich auf
  die Vorgabe verlässt, schreibt vier NULL.
- `users_email_partial_key` ist `unique (email) where is_sso_user = false` —
  **auf `email`, nicht auf `lower(email)`.** Der Index verhindert also keine
  Dublette in anderer Schreibweise.

## Die Entscheidungen, die diesem Entwurf vorausgehen

### R1 — Eine Postgres-Funktion, keine Edge Function

Das Konto entsteht in einer `security definer`-Funktion mit Eigentümer
`postgres`, demselben Bauplan wie die vier RPCs aus Etappe 13. Die Grundregel
aus `CLAUDE.md` bleibt unangetastet, es entsteht keine zweite Laufzeitumgebung
neben „der Merge ist das Deployment", und der Admin-Guard steht genau einmal —
in der Datenbank.

**Verworfen: Edge Function mit `service_role`.** Sie hätte ausser dem
Dienstschlüssel einen zweiten Preis, den der Übergabezettel nicht nennt: Der
Guard entstünde **ein zweites Mal** ausserhalb der Datenbank, in Deno. Das ist
dieselbe Gattung Fehler, die `CLAUDE.md` bei den Auswertungszeiträumen
untersagt — eine zweite Umsetzung derselben Regel, die garantiert driftet.

**Das Restrisiko, ehrlich benannt:** `auth.*` gehört GoTrue und wird von
Supabase migriert. Ein Upgrade kann die Zeilenform ändern. Dagegen hilft kein
Kommentar, sondern eine Probe — siehe R6.

### R2 — Das erste Passwort ist eine Rücksetzung, kein gesetzter Wert

Das Konto entsteht **ohne** Passwort. Den Startcode holt derselbe Weg, den
Etappe 14 gebaut hat: `fordereRuecksetzungAn` → Hook → achtstelliger Code →
`/passwort-neu`.

Damit ist kein Passwort je in Admin-Hand, es braucht kein `pgcrypto` und keine
zweite Art, ein Passwort zu erzeugen. Der Admin liest eine Ziffernfolge vor,
wie er es bei einer Rücksetzung ohnehin tut.

**Verworfen: ein Startpasswort, das der Admin tippt.** Es verlangte `crypt()`
in der Datenbank — in 59 Migrationen gibt es bis heute keine einzige
`create extension`-Zeile — und legte ein gültiges Passwort in eine fremde Hand.

### R3 — Ein Zug bis zum Code, mit dem vorhandenen Knopf als Rückweg

Der Admin füllt ein Formular und sieht danach sofort den Startcode, im
Dialog, den `Nutzer.tsx` für die Rücksetzung schon führt.

Hinter dem einen Knopf liegen drei Schritte — RPC, GoTrue, Code lesen —, und
jeder kann einzeln scheitern; nach dem ersten existiert das Konto bereits. Ein
Rücknehmen wäre ein Löschweg, den es nicht gibt und den diese Etappe nicht baut
(siehe „Ausserhalb des Umfangs"). Der Rückweg ist deshalb **der Knopf
„Passwort zurücksetzen", der ohnehin in jeder Zeile steht**, und der Fehlersatz
nennt ihn:

> Das Konto ist angelegt, aber es liegt noch kein Startcode vor. Bitte in der
> Zeile ‚Passwort zurücksetzen‘ wählen.

Damit fällt kein Konto in einen halbfertigen Zustand, ohne dass ein neuer
Zustand, eine Spalte „noch nie angemeldet" oder eine zusätzliche Markierung
entsteht. Dieselbe Denkfigur wie N-15: Ein Weg, den die Oberfläche anbietet,
steht dauerhaft; der Ausnahmefall darf ihn nennen, muss ihn nicht tragen.

### R4 — Die Zeilenform wird abgeschrieben, nie rekonstruiert

Die `insert`-Anweisung folgt Spalte für Spalte einer bestehenden, im Dashboard
angelegten Zeile (Messung oben). Erzeugte Spalten bleiben aussen vor, die acht
Token-Spalten bekommen `''`.

Der Grund steht im Kopf der Migration, weil er sonst beim nächsten Anfassen
verlorengeht: Wer diese Zeile aus dem Gedächtnis schreibt, baut ein Konto, das
sich anlegen lässt und beim Anmelden einen 500er liefert.

`identities.last_sign_in_at` wird wie in der Vorlage auf `now()` gesetzt,
obwohl sich das Konto nie angemeldet hat. Das ist ein Dashboard-Artefakt und
folgenlos — die Nutzerliste liest `auth.users.last_sign_in_at`, und das bleibt
NULL. Ungemessen geändert wird es nicht; der Kommentar hält beides fest.

### R5 — Kleinschreibung ist Sache der Funktion, nicht des Index

Die Anmeldeadresse wird mit `pg_catalog.lower(...)` abgelegt, und die
Dublettenprüfung vergleicht ohne Rücksicht auf Gross-/Kleinschreibung. Beides
ist nötig, weil `users_email_partial_key` auf `email` steht und nicht auf
`lower(email)`: „Anna@…" und „anna@…" wären zwei zulässige Zeilen, während
GoTrue beim Anmelden kleingeschrieben sucht. Der Index allein schützt nicht.

`src/auth/anmeldename.ts` macht es beim Anmelden schon so — `zuAnmeldeadresse`
senkt den Lokalteil. Die Funktion senkt zusätzlich die ganze Adresse, auch die
mit `@` eingegebene.

### R6 — Der Wächter gegen das GoTrue-Upgrade

Das Restrisiko aus R1 bekommt eine Probe statt einer Fussnote, im Hausstil von
`vd:abgleich` und `ts:veraltet`: `supabase/tests/243_konto_anlegen.sql` hält
die Spaltenmenge von `auth.users` und `auth.identities`, die beiden
`attgenerated`-Werte und die `''`-Vorgaben der acht Token-Spalten fest.

Ändert ein GoTrue-Upgrade die Zeilenform, wird `test:db` **rot** — statt dass
am Tresen ein 500er erscheint, den niemand einordnen kann.

**Die Grenze, ehrlich benannt:** `npm run test:db` läuft von Hand
(`db-tests.yml`, `workflow_dispatch`, kein Cron — N-12). Ein Upgrade zwischen
zwei Läufen fällt erst beim nächsten Lauf auf. Getragen wird das von derselben
Pflicht, die das Runbook für Migrationen festhält; mehr gibt die Umgebung nicht
her, und das hier steht, damit niemand mehr annimmt.

### R7 — Die Rolle setzt die Funktion, nicht der Trigger

Reihenfolge in der Funktion: `insert auth.users` (der Trigger legt das Profil
mit Rolle `benutzer` an), `insert auth.identities`, dann
`update public.nutzer_profil set rolle, email`.

**Der Trigger lernt ausdrücklich nicht, eine Rolle aus `raw_user_meta_data` zu
lesen.** Metadaten sind Nutzergut, und der Trigger läuft für jedes Konto, das
je entsteht — eine Rechtevergabe an ein solches Feld zu hängen, hiesse, die
Rolle von einem Wert abhängig zu machen, den später einmal jemand anders füllen
könnte. Der Anzeigename darf von dort kommen: Er ist Beschriftung, kein Recht.

Er wird trotzdem **auch** in den Metadaten abgelegt, obwohl Schritt 6 ihn
ohnehin ins Profil schreiben könnte. Der Grund ist der Notfall: Steht das
Konto einmal ohne Profil da — der Fall, den `authZustand.ts` kennt —, ist der
Name im Auth-Konto noch lesbar, im Dashboard und in `auth.users`. Ein Konto,
das nur noch eine Kunstadresse trägt, ist niemandem zuzuordnen.

## Teil 1 — Die Migration `20260917183000_rpc_nutzer_anlegen.sql`

### `public.nutzer_anlegen(p_anmeldename text, p_anzeigename text, p_rolle text, p_email text) returns jsonb`

`security definer`, `set search_path = ''`, vollqualifizierte Objektnamen
(ausgenommen die Konstrukte der SQL-Grammatik — `coalesce`, `nullif`, `case`).

```
revoke all on function public.nutzer_anlegen(text, text, text, text) from public, anon;
grant execute on function public.nutzer_anlegen(text, text, text, text) to authenticated;
```

**Der Guard steht als erste Anweisung**, identisch zu `nutzer_liste`:
`private.aktuelle_rolle()` ist NULL → SK001; kleiner als `admin` → SK002.
`authenticated` bekommt weiterhin **kein** Schreibprivileg auf `auth.*` oder
auf `nutzer_profil`.

Danach, in dieser Reihenfolge:

1. **Anmeldename prüfen.** Ohne `@`: Form `^[a-z0-9.-]{3,32}$`, ohne Rücksicht
   auf Gross-/Kleinschreibung — dieselbe Form wie `NAMENSFORM` in
   `src/auth/anmeldename.ts`, mit gegenseitigem Verweis im Kommentar, wie ihn
   `KONTO_DOMAIN` schon trägt. Verstoss → **SK116**. Mit `@`: geprüft werden
   die Länge (höchstens 254 Zeichen) und eine grobe Form,
   `^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$` — kein RFC-Prüfer, nur
   genug, um „a@b@c" abzuweisen, das GoTrue zwar anlegt, für das es aber jede
   Rücksetzung verweigert. **Es gibt keinen Check-Constraint auf
   `auth.users.email`, der das täte** — die frühere Fassung dieses Satzes
   behauptete das fälschlich; geprüft wird ausschliesslich in dieser Funktion.
   Beide Verstösse → **SK116**, derselbe Code wie bei der Namensform: derselbe
   Sachverhalt („die Anmeldeadresse hat keine zulässige Form") bekommt keinen
   zweiten Code. Die Adresse entsteht als
   `lower(name) || '@' || 'konto.scheunenkasse.invalid'` bzw. `lower(eingabe)`
   (R5).
2. **Anzeigename und Kontaktadresse** wie `nutzer_kontakt_setzen` (Zeile 312 der
   Etappe-13-Migration, sie trägt beide Prüfungen) → SK110 und SK112.
   **Rolle** einer der drei Werte → SK111. Die Kontaktadresse ist optional.
3. **Dublettenprüfung** gegen `auth.users` auf `lower(email)`, mit `for update`
   auf der gefundenen Zeile → **SK115**.
4. `insert into auth.users` nach R4. Die Vorlage ist Probe 2 vom 17.09.2026;
   ihr Wortlaut steht im Kopf der Migration, damit niemand sie aus dem
   Gedächtnis rekonstruiert. Vollständig:

   | Spalte | Wert |
   | --- | --- |
   | `instance_id` | `'00000000-0000-0000-0000-000000000000'` |
   | `id` | `gen_random_uuid()` |
   | `aud`, `role` | beide `'authenticated'` |
   | `email` | die normalisierte Adresse aus Schritt 1 (R5) |
   | `encrypted_password` | `null` — das ist der Kern von R2 |
   | `email_confirmed_at` | `now()` — das „Auto Confirm User" aus F-02 |
   | `raw_app_meta_data` | `'{"provider":"email","providers":["email"]}'` |
   | `raw_user_meta_data` | `jsonb_build_object('anzeigename', …)` |
   | die acht Token-Spalten | `''` — **alle acht ausdrücklich**, denn nur vier haben eine Vorgabe |
   | `email_change_confirm_status` | `0` |
   | `is_sso_user`, `is_anonymous` | `false` |
   | `created_at`, `updated_at` | `now()` |

   **Nicht geschrieben:** `confirmed_at` (erzeugt), `is_super_admin` (in der
   Vorlage NULL), `phone*`, `banned_until`, `deleted_at`, die `*_sent_at`.
   Die Vorlage trug in `raw_user_meta_data` zusätzlich `email_verified: true`;
   das lässt diese Etappe weg, weil an eine Kunstadresse nie Post geht und die
   Behauptung damit unwahr wäre. **Der Spike von 17:45 ist damit KEIN Beleg
   dafür** — er lief mit der Dashboard-Zeile, die das Feld trug; erst die
   Nachmessung von 20:56 (oben, „Die Messung") ist ohne das Feld
   durchgelaufen.
5. `insert into auth.identities` — `provider = 'email'`,
   `provider_id = <id>`, `identity_data` mit `sub`, `email`, `email_verified`,
   `phone_verified`; ohne die erzeugte Spalte `email`.
6. `update public.nutzer_profil set rolle = …, email = …` (R7).
7. **Rückgabe: `private.nutzer_zeile(v_profil, private.aktuelles_profil_id())`** —
   genau die Zeilenform, die `nutzer_liste` liefert. Der Helfer nimmt die
   **Zeile**, nicht die Kennung: Vorher gehört ein
   `select * into v_profil from public.nutzer_profil where auth_user_id = v_id`.
   Wer ihm die Kennung reicht, bekommt 42883 — und unter `set search_path = ''`
   erst zur Laufzeit. Der Client kann sie ohne
   Umrechnung in die Liste einfügen **und** unverändert an den vorhandenen
   Rücksetzweg übergeben; die Kunstadressen-Regel bekommt dadurch keine dritte
   Kopie.

### Fehlercodes

Übernommen, weil sie hier dasselbe bedeuten: SK001, SK002, SK110
(Anzeigename), SK111 (Rolle), SK112 (Kontaktadresse).

Neu:

| Code | Satz am Bildschirm |
| --- | --- |
| SK115 | „Diesen Anmeldenamen gibt es schon. Bitte einen anderen wählen." |
| SK116 | „Der Anmeldename besteht aus 3 bis 32 Buchstaben, Ziffern, Punkten oder Bindestrichen." |
| SK116 | „Die Anmeldeadresse ist länger als 254 Zeichen." |
| SK116 | „Die Anmeldeadresse hat nicht die Form einer E-Mail-Adresse." |
| SK117 | „Das Konto wurde angelegt, aber es entstand kein Profil dazu. Bitte die Kassenleitung informieren." |

Nächster freier Code nach dieser Etappe: **SK118**.

## Teil 2 — Oberfläche

### `src/data/nutzerVerwaltung.ts`

Eine Funktion `legeNutzerAn(client, entwurf)` neben den fünf vorhandenen, mit
derselben Fehlerübersetzung. Die Antwort geht durch dasselbe `zuZeile`.

### `src/nutzer/typen.ts`

Ein Typ `NutzerEntwurf` (Anmeldename, Anzeigename, Rolle, Kontaktadresse). Er
wandert per `import type` in die Datenschicht — der seitliche Import, den
`CLAUDE.md` erlaubt, weil der Übersetzer ihn restlos entfernt.

### `src/pages/verwaltung/Nutzer.tsx`

- **„Anlegen" in der Kopfzeile** neben `<h2>Nutzer</h2>` (Zeile 168),
  dauerhaft — N-15, Präzedenz `Preislisten.tsx`. Ein Leerzustand der
  Nutzerliste tritt nicht ein (wer sie sieht, steht selbst darin) und bekommt
  deshalb auch keinen zweiten Weg: Ein Leerzweig, der nie erreicht wird, ist
  kein Ort für Information.
- Ein Dialog mit vier Feldern, nach dem Muster des vorhandenen
  Bearbeiten-Dialogs. Die Namensform wird schon im Formular geprüft
  (`pruefeAnmeldename`), damit der Satz vor dem Absenden steht — die Datenbank
  prüft sie trotzdem (SK116), weil die Oberfläche nichts durchsetzt.
- Nach Erfolg: `zuruecksetzen(zeile)` — der **vorhandene** Aufruf aus Zeile
  117. Er liest erst, fordert nur bei Bedarf an und kennt
  `over_email_send_rate_limit` (Drosselung 60 s je Adresse) bereits.
- Der Titel des Codedialogs nennt beim Anlegen „Startcode", sonst wie bisher.
- Der Fehlersatz für das Teilscheitern aus R3.

## Teil 3 — Was nachgezogen wird

- **`spezifikation_scheunenkasse.md`:** F-02 kehrt sich um — Konten legt der
  Admin **in der Anwendung** an; der **erste** Admin bleibt die Ausnahme
  (Runbook 1.4), weil ihn niemand ernennen kann, solange es keinen gibt.
  Abschnitt 6 nimmt `nutzer_anlegen` auf, 7.2 die Codes SK115 bis SK117, dazu
  ein Änderungseintrag.
- **`docs/runbook.md` 1.4:** Der Handgriff „Nutzer im Dashboard anlegen"
  entfällt für alle ausser dem ersten Admin.
- **Der Absatz auf der Nutzerseite selbst** (`src/pages/verwaltung/Nutzer.tsx:181–187`):
  „Konten werden im Supabase-Dashboard angelegt (Runbook 1.4); ein
  Einladungsweg aus der Anwendung bräuchte einen Administratorschlüssel im
  Browser." Das ist kein Kommentar, sondern ein **Satz am Gerät**, und er wird
  mit dieser Etappe unwahr. Der zweite Halbsatz über das Nichtlöschen bleibt.
- **Drei Kommentare, die den alten Grund erklären** und sonst still falsch
  würden: `src/pages/Login.tsx:24–27`, `src/auth/passwort.ts:10–12`, der Satz
  in `src/auth/anmeldeFehler.ts:43` (er bleibt wahr — Selbstregistrierung ist
  weiterhin aus —, wird aber im Bau gegengelesen).
- **`npm run types`** nach der Migration, damit der RPC-Name typisiert ist.
- **`docs/superpowers/specs/2026-09-15-etappe-14-…-design.md`, Zeile 226**
  („Nächster freier Code: **SK115**") wird mit dieser Etappe falsch und wird
  nachgezogen. Das ist die eine Ausnahme von der Regel darunter, und sie hat
  einen gemessenen Grund: Ein `grep SK115` am 17.09.2026 fand genau diese
  Zeile und sah aus wie eine Belegung. Eine Reservierung, die überholt ist,
  ist eine Falle für den nächsten, der zählt.
- Die alten Migrationskommentare (`20260902150200`, `20260915202437`) bleiben
  stehen. Sie halten fest, was damals galt, und sind Geschichte, keine
  Behauptung; die neue Migration verweist auf sie.

**Die Verfahrensdokumentation bleibt unberührt.** Gemessen am 17.09.2026: Sie
nennt „Dashboard" nirgends; die Rechtematrix (Zeile 124) und der Satz „Nutzer
der Kasse werden ausschließlich durch einen Admin angelegt" (Zeile 597) bleiben
wortwörtlich wahr. `vd:abgleich` vergleicht Buchungstabellen, Lückenverweise
und Fragenkatalog — keine davon ist betroffen. Das ist wichtig, weil Fassung
0.1.2 beim Steuerberater liegt.

## Tests

**pgTAP, `supabase/tests/243_konto_anlegen.sql`:**

| Zusicherung | wogegen sie schützt |
| --- | --- |
| Aufruf als `authenticated`-Nichtadmin → SK002 | der Guard — erste Reviewfrage, also erste Probe |
| Aufruf ohne Profil → SK001 | dieselbe Kette wie `nutzer_liste` |
| Spaltenmenge `auth.users` / `auth.identities` unverändert | GoTrue-Upgrade (R6) |
| `attgenerated = 's'` bei `users.confirmed_at`, `identities.email` | jemand nimmt erzeugte Spalten ins `insert` auf |
| Vorgabe `''` bei den **vier** Spalten, die eine haben | dass die Vorgabe sich nicht heimlich ändert |
| die angelegte Zeile trägt `''` in **allen acht** | die NULL-Falle, die erst beim Anmelden auffällt — die vier ohne Vorgabe fängt nur diese Zusicherung |
| Dublette in anderer Schreibweise → SK115 | `users_email_partial_key` ist nicht case-insensitiv (R5) |
| Namensform, Anzeigename, Rolle, Kontaktadresse → SK116/110/111/112 | die vier Prüfungen |
| nach dem Anlegen: Profil da, Rolle gesetzt, `encrypted_password is null`, Adresse klein, Identität da | dass die Schritte 4–6 zusammen wirken |

Die Proben legen ihre Konten in der Testtransaktion an und rollen sie zurück —
dev behält seinen Zustand (Anna `benutzer`/aktiv, Bernd inaktiv), sonst wird
pgTAP an anderer Stelle rot.

**Vitest:** `nutzerVerwaltung.ts` (Erfolg, jeder Fehlercode) und die Seite
(Kopfzeilenknopf, Formularprüfung, Erfolgsweg bis zum Codedialog, das
Teilscheitern aus R3).

## Umsetzung — die Reihenfolge

1. Migration schreiben, `db push` nach **dev**, `npm run types`.
2. pgTAP `243_konto_anlegen.sql`, `test:db` grün.
3. Datenschicht und Typen, Vitest.
4. Oberfläche, Vitest.
5. Nachziehen (Teil 3), `vd:abgleich`, `db:abgleich`, `lint`, `typecheck`,
   `ts:veraltet`.
6. Handabnahme im Browser gegen dev: ein Konto anlegen, Code vorlesen,
   auf `/passwort-neu` einlösen, anmelden — und das Konto danach wegräumen,
   **samt Profil** (`auth.users` zu löschen setzt `nutzer_profil.auth_user_id`
   auf NULL, statt zu kaskadieren; N-09).
7. Migration nach prod, dann Merge. Migrationen gehen dem Deploy voraus.

## Ausserhalb des Umfangs

**Konten löschen** bleibt im Dashboard. Ein Konto zu entfernen hiesse, einen
Namen aus dem Kassenbuch zu lösen; dafür gibt es N-09 — das Profil bleibt,
`auth_user_id` wird NULL — und keinen Bedarf am Tresen.

**Echter Mailversand einer Einladung** bleibt zurückgestellt, aus den Gründen,
die Etappe 14 R1 aufzählt: keine verifizierbare Absenderdomain, kein
Anbieterschlüssel, keine Erweiterung.

## Offen nach dieser Etappe

- Der letzte Dashboard-Handgriff ist der **erste Admin** eines neuen Projekts
  (Runbook 1.4). Er bleibt dort und soll dort bleiben.
- Die drei Nutzeraufgaben vom 17.09. — Steuerberater (Fassung 1.0, §9.2),
  Codewarnung, Anlage der Verantwortlichen — sind von dieser Etappe unberührt.
