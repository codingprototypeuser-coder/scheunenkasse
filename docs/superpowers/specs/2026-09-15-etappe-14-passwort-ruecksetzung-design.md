# Etappe 14 — Passwort-Rücksetzung über einen Einmalcode (F-03, Spezifikation §9.5)

Stand: 15.09.2026. Vorgänger: Etappe 13 (`223f298`).

**Zur Entstehung dieses Dokuments:** Der genehmigte Plan sah Messung → Spec →
Implementierungsplan → Bau vor. Tatsächlich lief die Messung (15.09., 22:45–23:15)
direkt in den Bau; diese Spezifikation wurde danach geschrieben und hält den
Stand fest, der gebaut ist. Sie ist damit nicht ärmer — die Rulings R1 bis R5
sind gemessen und nicht geschätzt —, aber die Reihenfolge stimmte nicht, und
das steht hier, statt kaschiert zu werden. Ein eigener Implementierungsplan
entfällt; die Reihenfolge steht unter „Umsetzung".

## Das Problem

Spezifikation §9.5 ist der letzte offene Punkt mit Code: Ein vergessenes
Passwort ersetzt heute der Admin im Supabase-Dashboard — ein Werkzeug, das ein
Kassenwart weder kennen noch besitzen sollte, und der einzige verbliebene
Betriebsvorgang, der die Anwendung verlässt.

Zwei Wege sind versperrt, und zwar aus Gründen, die das Projekt schon einmal
durchgerechnet hat:

- **Supabase' eigene Rücksetzmail** geht an `auth.users.email`. Bei einem
  Nutzernamen ist das die Kunstadresse `<name>@konto.scheunenkasse.invalid`
  (F-01), an die nie Post geht.
- **Ein Dienstschlüssel**, mit dem die Anwendung selbst ein Passwort setzen
  könnte, läge in einer rein statischen Anwendung im Browser und wäre dort für
  jeden lesbar. Genau daran hat F-02 den Einladungsablauf scheitern lassen.

## Die Entscheidungen, die diesem Entwurf vorausgehen

### R1 — Der Send-E-Mail-Hook als Postgres-Funktion, nicht als Edge Function

GoTrue ruft vor **jedem** Mailversand eine konfigurierte Stelle auf und
übergibt ihr den Nutzer und den erzeugten Einmalcode. Diese Stelle darf eine
Postgres-Funktion sein (`pg-functions://…`) statt eines HTTPS-Endpunkts.

Damit bleibt die Grundregel aus `CLAUDE.md` unangetastet: **kein
vertrauenswürdiger Code ausserhalb der Datenbank.** Eine Edge Function mit
`service_role`-Schlüssel wäre genau der Trust-Anker, den das Projekt bisher
vermieden hat.

**Verworfen: echter Mailversand an `nutzer_profil.email`.** Er hätte §9.5 im
Wortlaut geschlossen, kostete aber `pg_net` (bis heute gibt es in 57
Migrationen **keine einzige** `create extension`-Zeile), einen Anbieterschlüssel
im Vault, ein Mailkonto — und eine **verifizierte Absenderdomain**, die es
nicht gibt: `scheunenkasse.netlify.app` lässt sich nicht verifizieren, und der
eingebaute SMTP von Supabase liefert nur an Adressen des Projektteams, gedeckelt
auf zwei Mails je Stunde. Der Nutzer hat am 15.09.2026 den Code-Weg gewählt.
`nutzer_profil.email` bleibt als Kontaktadresse bestehen und trüge einen
späteren Mailweg.

**Der Hook ist keine Migration.** Er wird je Projekt im Dashboard bzw. über die
Management-API geschaltet, wie der erste Admin (Runbook 1.4). Vergisst jemand
das Schalten, bleibt die Tabelle leer und der Admin sieht den Satz „Kein
Rücksetzcode angekommen" — sichtbar, nicht still.

**Nebenwirkung, die ins Runbook gehört:** Ist der Hook aktiv, verlässt **gar
keine** Auth-Mail mehr das Projekt. Hier folgenlos (Kunstadressen, „Auto Confirm
User", kein Magic Link), aber wer es später nicht weiss, sucht lange.

### R2 — Ein Code, kein Link

GoTrue liefert in der Nutzlast beides: `token` (die Ziffernfolge) und
`token_hash` (für einen Bestätigungslink). Gespeichert wird nur der Code.

- Ein Link bindet die Rücksetzung an **denselben Browser** (PKCE) und an eine
  Zustelladresse, die es hier nicht gibt.
- Eine Ziffernfolge lässt sich am Telefon vorlesen und auf einem **beliebigen**
  Gerät eingeben — der Regelfall, wenn jemand vor dem Tresen steht und der
  Admin zu Hause sitzt.
- Nebeneffekt: `detectSessionInUrl` darf in `src/lib/supabase.ts` aus bleiben.

**Gemessen (15.09.2026, dev und prod):** `mailer_otp_length = 8`, nicht die
sechs Stellen aus der Supabase-Dokumentation. `mailer_otp_exp = 3600`.

### R3 — Höchstens eine Zeile je Konto

`auth_user_id` ist eindeutig; der Hook schreibt per `on conflict` über die alte
Zeile und setzt den Lesestempel zurück.

Der Grund ist nicht Ordnungsliebe: **GoTrue hält genau einen `recovery_token`
je Nutzer.** Eine zweite Anforderung entwertet den ersten Code, ohne dass unsere
Tabelle davon erführe. Zwei Zeilen sähen beide gültig aus, und nur die jüngere
wirkte. So sammeln sich ausserdem weder tote Codes noch alte Geheimnisse an.

### R4 — Die Oberfläche liest erst und fordert nur dann an

Der Knopf „Passwort zurücksetzen" ruft zuerst `nutzer_ruecksetzcode`. Liegt ein
gültiger Code vor, wird **der** gezeigt; nur andernfalls wird angefordert.

**Gemessen (15.09.2026):** `/recover` drosselt zweifach, und beide Drosseln
melden sich als `over_email_send_rate_limit`:

| Drossel | Wert | Meldung |
| --- | --- | --- |
| je Adresse | `smtp_max_frequency = 60` s | „you can only request this after 28 seconds" |
| je Projekt und Stunde | `rate_limit_email_sent` | „email rate limit exceeded" |

Unbesehen anzufordern entwertete also den Code, den der Admin womöglich gerade
vorgelesen hat, **und** liefe beim zweiten Klick in die Sperrfrist.

**Das Stundenlimit greift auch auf dem Hook-Pfad**, obwohl gar keine Mail
hinausgeht — mit der Vorgabe **2** wären zwei Rücksetzungen je Stunde für das
ganze Projekt möglich. Für einen Abend, an dem drei Leute ihr Passwort
vergessen haben, ist das unbrauchbar. Deshalb wird der Wert je Projekt auf
**30** gehoben: genug für jeden realistischen Abend, und weiterhin eine
Bremse gegen das anonyme Durchdrehen von `/recover`, das zwar nichts verrät,
aber gültige Codes entwerten kann.

### R5 — Wer einen Code liest, wird mitgeschrieben

`private.nutzer_ziel_sperren` schützt nur vor dem **eigenen** Konto (SK107).
Ein Admin kann damit jeden anderen zurücksetzen — auch einen zweiten Admin —
und dessen Konto übernehmen. Vor dieser Etappe lag diese Macht beim kleineren
Kreis derer, die im Supabase-Dashboard ein Konto haben.

Entschieden am 15.09.2026: **Der Vorgang bleibt erlaubt, aber er hinterlässt
eine Spur.** Wer jemanden deaktivieren kann, hält ohnehin die meisten Karten;
ein Verbot schöbe Admin-gegen-Admin zurück ins Dashboard und schaffte genau den
Weg wieder an, den diese Etappe abschaffen soll.

`passwort_ruecksetzung` bekommt `gelesen_von` und `gelesen_am`;
`nutzer_ruecksetzcode` stempelt bei jedem Lesen und gibt den **vorherigen**
Leser zurück, damit ein zweiter Admin am Bildschirm sieht, dass dieser Code
schon einmal angesehen wurde.

Die Spur ist bewusst nur der letzte Leser, **kein Journal**: Es gibt höchstens
eine Zeile je Konto (R3), und ein neuer Code löscht den Stempel. Ein
vollständiges Journal wäre eine eigene Tabelle mit eigener Aufbewahrungsfrist —
das gehört in die Verfahrensdokumentation (§9.7), nicht hierher.

### R6 — Verbraucht ist nicht vorhanden

`nutzer_ruecksetzcode` liefert einen Code nur, solange
`auth.users.recovery_token` **nicht leer** ist.

**Gemessen (15.09.2026, gegen dev):** Nach erfolgreichem `/verify` ist das Feld
leer; bei einem offenen Code trägt es 56 Zeichen. GoTrue leert es also beim
Einlösen — und rührt unsere Tabelle nicht an.

Ohne diese Prüfung hätte R4 eine Sackgasse gebaut: Die Oberfläche fordert nur
an, wenn kein Code vorliegt. Nach der ersten erfolgreichen Rücksetzung sähe sie
also **für immer** den verbrauchten Code, forderte nie einen neuen an, und der
Admin läse eine tote Ziffernfolge vor. Ein Fehler, der erst beim **zweiten**
Einsatz auftritt — also nicht in der Abnahme, sondern im Betrieb.

Die Zeile wird nicht gelöscht, nur nicht mehr geliefert; die nächste
Anforderung überschreibt sie ohnehin (R3).

Gefunden wurde das nicht beim Nachdenken, sondern bei einem Ende-zu-Ende-Lauf
gegen dev: `/recover` → Zeile lesen → `/verify` mit genau diesem Code → 200.
Der Nachweis, den pgTAP nicht führen kann, weil es den Hook synthetisch ruft.

## Teil 1 — Die Migration `20260915205725_passwort_ruecksetzung.sql`

### Die Tabelle `public.passwort_ruecksetzung`

| Spalte | Typ | Anmerkung |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `auth_user_id` | `uuid not null unique → auth.users on delete cascade` | R3 |
| `aktionstyp` | `text not null` | `email_action_type`; der Hook fängt **jede** Mailart ab |
| `code` | `text not null` | Klartext — der Admin muss ihn vorlesen |
| `angefordert_am` | `timestamptz not null default clock_timestamp()` | |
| `gueltig_bis` | `timestamptz not null` | `+ mailer_otp_exp` (3600 s, gemessen) |
| `gelesen_von` | `uuid null → nutzer_profil on delete set null` | R5 |
| `gelesen_am` | `timestamptz null` | R5 |

`revoke all … from public, anon, authenticated`. **Kein Client hat irgendein
Recht auf diese Tabelle, auch kein `select`** — ein Code ist ein Geheimnis. Das
ist die einzige Schranke, die zählt: Anfordern kann jeder über `/recover`,
lesen nur ein Admin.

Der Klartext ist vertretbar, weil die Tabelle unerreichbar ist und der Code
nach einer Stunde verfällt.

### `private.auth_mail_abfangen(event jsonb) returns jsonb`

`security definer`, `set search_path = ''`, Eigentümer `postgres`. Liest
`user.id`, `email_data.email_action_type` und `email_data.token`, schreibt die
Zeile, gibt `'{}'::jsonb` zurück — das heisst GoTrue: erledigt, nichts zu
versenden.

Sie liegt in **`private`** und nicht in `public`: In `public` wäre sie ein
PostgREST-Endpunkt, den niemand braucht. Der Name ist frei wählbar; `send_email`
ist in der Supabase-Dokumentation nur ein Vorschlag.

**Kein `exception when others`.** Scheitert der Einschub, soll der Versuch
sichtbar scheitern statt still einen Code zu verlieren.

### Der Schema-Grant, und warum er nichts öffnet

`grant usage on schema private to supabase_auth_admin;` ist nötig: Der Trigger
`nutzer_profil_anlegen` läuft unter derselben Rolle, braucht aber kein `usage` —
Postgres prüft das Recht auf eine Triggerfunktion beim `create trigger`, nicht
beim Auslösen. Ein Hook ist dagegen ein gewöhnlicher Aufruf.

Das öffnet `private` nicht: Alle dortigen Funktionen tragen
`revoke all … from public`, und `public` schliesst `supabase_auth_admin` ein.
**Am 15.09.2026 gegen dev gemessen: 0 von 24 sind für die Rolle ausführbar**,
und `242_passwort_ruecksetzung.sql` hält diese Zahl fest.

### `public.nutzer_ruecksetzcode(p_profil_id uuid) returns jsonb`

Muster wörtlich wie `nutzer_kontakt_setzen`:

1. `private.aktuelle_rolle()` → `null` ⇒ SK001, `< 'admin'` ⇒ SK002, **vor** allem anderen
2. `private.nutzer_ziel_sperren` — bringt SK106, SK107, SK109 mit
3. Ziel nicht aktiv ⇒ **SK114**
4. jüngste gültige Zeile mit `aktionstyp = 'recovery'`, **und nur wenn
   `auth.users.recovery_token` noch gefüllt ist** (R6)
5. vorherigen Leser holen, eigenen Stempel setzen (R5)
6. Rückgabe `{ code, angefordert_am, gueltig_bis, zuvor_gelesen_von, zuvor_gelesen_am }`

**Kein eigener Schreibweg zum Anfordern.** Das macht der Browser des Admins über
`/recover` — ein Auth-Endpunkt, der für jeden offen ist und sich nicht
verschliessen lässt. Ein RPC-Guard davor wäre Zierde.

### Fehlercodes

| Code | Bedeutung |
| --- | --- |
| SK114 | Für ein deaktiviertes Konto lässt sich kein Rücksetzcode erzeugen |

Übernommen: SK001, SK002, SK106, SK107, SK109. Nächster freier Code: **SK118**
(SK115 bis SK117 sind in Etappe 15 vergeben worden).

## Teil 2 — Oberfläche

### `src/auth/passwort.ts` (neu)

`fordereRuecksetzungAn`, `loeseCodeEin`, `setzeNeuesPasswort`, `verwirfSitzung`.
Liegt in `src/auth/`, weil `supabase.` laut `CLAUDE.md` nur dort, in
`src/data/*` und in `lib/supabase.ts` stehen darf. **Kein `redirectTo`** (R2).

### `src/pages/PasswortNeu.tsx` (neu), Route `/passwort-neu`

Geschwister von `/anmelden`, **ausserhalb** von `RequireAuth`: Wer sein Passwort
vergessen hat, kommt nicht an einer Anmeldung vorbei.

**Beide Schritte in einem Absenden.** `loeseCodeEin` erzeugt eine vollwertige
Sitzung; wer dazwischen stehenbliebe, wäre angemeldet, während das **alte**
Passwort weiter gilt. Scheitert das Setzen, wird die Sitzung verworfen.

**Die Maske gehört während `sendet` dem laufenden Absenden.** `verifyOtp` meldet
`SIGNED_IN`, **bevor** der Aufruf zurückkehrt — ohne den Zusatz `&& !sendet` an
beiden Frühausstiegen verliesse die Phase mitten im Vorgang `abgemeldet`, und
der Nutzer sähe während seiner eigenen Rücksetzung den Satz, es sei jemand
anderes angemeldet, mitsamt einem Abmeldeknopf. Ein gemocktes Auth-Modul zeigt
das nicht; der Test stellt die Phasenbewegung deshalb eigens nach.

**Bei bestehender Sitzung weist die Seite ab statt weiterzuleiten**, mit einem
Abmeldeknopf als Ausweg. Grund ist `persistSession`: Wird das Gerät über den
Tresen gereicht, ersetzte das Einlösen die Sitzung des Admins.

Nach Erfolg: abmelden und auf `/anmelden` mit dem Satz „Das Passwort wurde
geändert." Die nächste Anmeldung ist zugleich die Probe.

### `/verwaltung/nutzer`

Je aktiver Zeile mit Anmeldekonto ein Knopf „Passwort zurücksetzen" (R4). Der
Dialog zeigt den Code gross, in Festbreite, mit Gültigkeitsende — und den
vorherigen Leser, falls es einen gibt (R5). Deaktivierte Konten tragen den
Knopf nicht: SK114 weist sie ab, und ein Knopf, der verlässlich in einen Fehler
läuft, ist keiner.

### `src/auth/anmeldeFehler.ts`

Vier Codes bekommen deutsche Sätze: `otp_expired` (falsch **und** abgelaufen
gleichlautend — die Unterscheidung wäre eine Auskunft),
`over_email_send_rate_limit`, `weak_password` (12 Zeichen, Runbook 1.1),
`same_password`. Der Auffangsatz ist jetzt ein Parameter, damit die
Rücksetzseite nicht behauptet, die Anmeldung sei fehlgeschlagen.

## Teil 3 — Konfiguration je Projekt

Zwei Schritte, **beide** nötig, keiner davon eine Migration:

1. `hook_send_email_uri = pg-functions://postgres/private/auth_mail_abfangen`, `hook_send_email_enabled = true`
2. `rate_limit_email_sent = 30` (R4)

Nur den Hook zu schalten ergibt ein Projekt, das den ersten Probelauf besteht
und bei der dritten Rücksetzung eines Abends versagt.

`supabase config push` bleibt verboten. **Nebenbefund vom 15.09.2026:** In
**prod** steht `site_url` auf `http://localhost:3000` und `uri_allow_list` ist
leer. Für den Code-Weg belanglos, aber die Annahme im Kopf von `config.toml`,
das Dashboard trage die richtigen Werte, stimmt nicht.

## Tests

- **pgTAP `242_passwort_ruecksetzung.sql`** — 30 Zusicherungen: keine Rechte für
  `anon`/`authenticated`, der Schema-Grant öffnet nichts (0 von 24), der Hook
  schreibt und überschreibt (R3), der Guard samt SK114, abgelaufen liefert
  `code = null` statt eines Fehlers, ein **verbrauchter** ebenso (R6), ein
  fremder `aktionstyp` zählt nicht.
- **Vitest** — `src/auth/passwort.test.ts`, `src/pages/PasswortNeu.dom.test.tsx`
  (inklusive der nachgestellten Phasenbewegung),
  `src/pages/verwaltung/Nutzer.dom.test.tsx`, `src/data/nutzerVerwaltung.test.ts`.

## Umsetzung — die Reihenfolge

1. ✅ Messung gegen dev (Hook verfügbar, Nutzlast, Drosseln, `.invalid`)
2. ✅ Migration und pgTAP 242
3. ✅ `src/auth/passwort.ts`, Fehlersätze, `/passwort-neu`, Route, Verweis
4. ✅ `ladeRuecksetzcode`, Knopf und Dialog in `/verwaltung/nutzer`
5. ✅ R5 und R6 nachziehen (Migration korrigiert, dev neu eingespielt)
6. ✅ Dokumente: Spezifikation 1.9, Runbook 1.1, `CLAUDE.md`
7. ⬜ Schlussdurchsicht, Fixwelle
8. ⬜ Handabnahme gegen die Vorschau
9. ⬜ Prod: Migration, **dann beide Konfigurationsschritte**, dann Merge

## Offen nach dieser Etappe

Spezifikation §9: Backup-Rückspielung (6), Verfahrensdokumentation GoBD (7),
dritter Admin in fremder Hand (Runbook 1.4). Der Mailweg an
`nutzer_profil.email` bleibt möglich, sobald eine Absenderdomain existiert —
der Hook wäre die gemeinsame Grundlage, es käme nur der Versandzweig dazu.
