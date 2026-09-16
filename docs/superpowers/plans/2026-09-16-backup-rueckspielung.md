# Backup-Rückspielung — Ausführungsplan (§9.6)

> **Für agentische Ausführung:** ERFORDERLICHE UNTER-SKILL:
> `superpowers:executing-plans`. Schritte tragen Kästchen (`- [ ]`).
>
> **Nicht im Plan-Modus starten.** Der Plan ist bereits geschrieben und
> abgenommen; ihn neu zu planen hiesse, ihn ohne seine Begründungen neu zu
> erfinden. Und die Übung besteht fast nur aus verändernden Handlungen, die
> der Plan-Modus ohnehin nicht zulässt.
>
> **Nicht über Subagenten**, sondern inline: Der Plan greift in ein fremdes
> Supabase-Konto ein, und jede Aufgabe endet an einem Prüfpunkt, an dem der
> Nutzer den Stand sieht. Ein Subagent, der zwischen zwei Aufgaben seinen
> Kontext verliert, könnte ein Wegwerfprojekt stehen lassen oder dev schlafen
> lassen.
>
> **Aufgabe 1 ist rein lesend** und darf sofort laufen. Vor Aufgabe 2 wird die
> ausdrückliche Zustimmung des Nutzers eingeholt (dev pausieren, Projekt
> anlegen, Projekt löschen).

**Ziel:** Den dokumentierten Wiederherstellungsweg einmal tatsächlich gehen und
beweisen, dass aus dem GitHub-Artefakt eine benutzbare Kasse wird — nicht nur
eine gefüllte Datenbank.

**Vorgehen:** `scheunenkasse-dev` pausieren (pausierte Projekte zählen nicht
gegen das Zwei-Projekt-Limit), ein Wegwerfprojekt in `eu-central-1` anlegen,
Schema und Daten aus dem jüngsten Artefakt einspielen, die fehlenden
`auth`-Objekte nachziehen, den Nachweis führen, Projekt löschen, dev wecken.

**Werkzeug:** psql 18.6 aus `/opt/homebrew/opt/libpq/bin` (keg-only, nicht im
Pfad), Supabase-Management-API mit dem Token aus `ae_localdocs/superbase-token`,
`gh` für das Artefakt.

**Spezifikation:** `docs/runbook.md` §5 (Wiederherstellung) und §1.1
(Projekteinrichtung), Spezifikation §9 Punkt 6 und N-14.

---

## Globale Randbedingungen

- **Produktion wird nicht angefasst.** Kein Kommando dieses Plans nennt
  `cvyvclvxoiozyskdlgxg` anders als lesend. Vor jedem `psql`-Aufruf wird die
  Zielkennung sichtbar ausgegeben.
- **Region `eu-central-1`** (N-08, personenbezogene Daten).
- **Der Dump enthält Namen und E-Mail-Adressen (N-08).** Er liegt nur im
  Scratchpad, wird nie ins Repository kopiert und am Ende gelöscht.
- **Keine Geheimnisse in Kommandozeilen.** Verbindungszeichenketten kommen aus
  Dateien, Passwörter werden nie ausgegeben (CLAUDE.md).
- **Umlaute** in allem, was am Bildschirm gelesen wird; SQL-Bezeichner und
  Dateinamen bleiben umlautfrei.
- **Abbruchbedingung:** Jede Aufgabe, deren Nachweis nicht eintritt, wird
  protokolliert und der Plan hält an. Ein halb gelungener Rückweg ist kein
  Rückweg.

## Was dieser Plan zusätzlich prüft — und warum

Runbook §5 kennt vier Schritte. Drei Lücken sind am 16.09.2026 aufgefallen und
gehören in die Übung, weil sie im Ernstfall genau dann zuschlagen, wenn niemand
Zeit zum Suchen hat:

| Lücke | Folge im Ernstfall |
| --- | --- |
| **Schritt 3 ist so nicht ausführbar** — die Migration `20260902150200` erneut anzuwenden scheitert an Zeile 44 (`create policy`) und Zeile 80 (`create trigger nutzer_profil_geaendert_am`), weil beide aus dem Schema-Dump schon da sind. Der Abbruch käme also aus dem **falschen** Grund. | Wer dem Runbook folgt, sieht einen Fehler, hält ihn für den beschriebenen und hört auf — ohne den Trigger angelegt zu haben. |
| **`netlify.toml` nagelt beide Projektkennungen in der CSP fest.** Ein wiederhergestelltes Projekt hat eine neue Kennung. | Die Kasse lädt, meldet nichts und zeigt leere Listen mit stehenden Ladeanzeigen. Die Datei sagt das in ihrem eigenen Kommentar voraus; der Wiederherstellungsablauf erwähnt es nicht. |
| **Vier Projekteinstellungen sind keine Migrationen** — Selbstregistrierung, Mindestpasswortlänge, Send-E-Mail-Hook, `rate_limit_email_sent`. | Erste Anmeldung geht, Passwortrücksetzung nicht. `scripts/auth-konfig.mjs` kennt nur `dev` und `prod`. |

Dazu eine offene Frage, die die Übung beantwortet, nicht der Plan: **Welche
Postgres-Fassung bekommt ein neues Projekt?** `postgres_engine` und
`release_channel` sind in der Management-API als `deprecated: null` geführt —
die Fassung lässt sich nicht wählen. prod läuft auf 17.6. Weicht das neue
Projekt ab, ist das ein Befund für das Runbook.

---

## Betroffene Dateien

- **Neu:** `ae_localdocs/rueckspielung-16-09-2026.md` — das Protokoll. Form wie
  die Handabnahmen: was gemessen wurde, mit welcher Ausgabe.
- **Ändern:** `docs/runbook.md` §5 — Schritt 3 berichtigen, die CSP-Falle und
  die vier Einstellungen aufnehmen, „noch nie durchgespielt" ersetzen.
- **Ändern:** `docs/runbook.md` §7 — den Eintrag „Backup-Rueckspielung nie
  geuebt" schliessen.
- **Ändern:** `spezifikation_scheunenkasse.md` §9 Punkt 6 — erledigt.
- **Ändern:** `scripts/auth-konfig.mjs` — nur falls Aufgabe 5 zeigt, dass ein
  drittes Ziel dauerhaft nötig ist; sonst bleibt die Datei, wie sie ist.

---

### Aufgabe 1: Ausgangslage festhalten und das Artefakt holen

**Dateien:** Nur Scratchpad. Noch kein Eingriff.

**Liefert:** Den jüngsten Dump lokal, mit bekannten Zeilenzahlen; die
Gewissheit, dass psql den Weg zum Pooler findet.

- [ ] **Schritt 1: Zustand aller Projekte notieren**

```sh
cd /Users/danielagawes/dev/Scheunenkasse
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const r = await fetch("https://api.supabase.com/v1/projects", { headers: { Authorization: `Bearer ${t}` } })
for (const p of await r.json()) console.log([p.id, p.name, p.region, p.status].join("  |  "))
' --input-type=module
```

Erwartet: genau zwei Zeilen, beide `ACTIVE_HEALTHY`. Mehr Projekte heissen: Der
Plan hält an, weil das Limit nicht freigeräumt werden kann wie gedacht.

- [ ] **Schritt 2: Jüngstes erfolgreiches Sicherungsartefakt holen**

```sh
S=/private/tmp/claude-501/-Users-danielagawes-dev-Scheunenkasse/<sitzung>/scratchpad/rueckspielung
mkdir -p "$S"
R=$(gh run list --workflow=backup.yml --branch main --status success --limit 1 --json databaseId --jq '.[0].databaseId')
echo "Artefakt aus Lauf $R"
gh run download "$R" -n scheunenkasse-dump -D "$S"
ls -l "$S"
```

Erwartet: `dump-schema.sql` rund 281 KB, `dump-daten.sql` rund 33 KB.

- [ ] **Schritt 3: Sollzahlen aus dem Dump ziehen**

Dieselbe anweisungsbewusste Zählung wie am 16.09.2026 — ein Muster, das nur
nach `),`-Zeilenenden sucht, zählt über das `INSERT` hinaus weiter.

```sh
node -e '
const zeilen = require("fs").readFileSync(process.argv[1], "utf8").split("\n")
const ergebnis = []; let tabelle = null, n = 0
for (const z of zeilen) {
  const m = z.match(/^INSERT INTO ([^ ]+)/)
  if (m) { tabelle = m[1].replace(/"/g, ""); n = 0; continue }
  if (!tabelle) continue
  if (/^\s*\(.*\)[,;]\s*$/.test(z)) n++
  if (/;\s*$/.test(z)) { ergebnis.push([tabelle, n]); tabelle = null }
}
for (const [t, c] of ergebnis.sort()) console.log(String(c).padStart(5), t)
console.log("---", ergebnis.reduce((s, [, c]) => s + c, 0), "Zeilen")
' "$S/dump-daten.sql"
```

Erwartet: 113 Zeilen insgesamt (Stand 16.09.2026), 23 Tabellen. Die Ausgabe
wandert unverändert ins Protokoll — sie ist der Massstab für Aufgabe 6.

- [ ] **Schritt 4: Zählung gegen prod gegenlesen (nur lesend)**

```sh
export PATH="/opt/homebrew/opt/libpq/bin:$PATH"
URL=$(sed -n 's/^SUPABASE_DB_URL=//p' ae_localdocs/prod-db-zugang)
psql "$URL" -tAc "select current_setting('server_version')"
```

Erwartet: `17.6`. Das ist die Fassung, gegen die der Dump erzeugt wurde, und
die Vergleichsgrösse für Aufgabe 2 Schritt 3.

- [ ] **Schritt 5: Protokoll anlegen**

`ae_localdocs/rueckspielung-16-09-2026.md` mit Abschnitt „Ausgangslage" und den
Ausgaben aus Schritt 1 bis 4.

**Prüfpunkt:** Dump liegt, Zahlen stehen, nichts verändert.

---

### Aufgabe 2: Wegwerfprojekt anlegen

**Dateien:** Protokoll fortschreiben, `ae_localdocs/wegwerf-db-zugang` (0600).

**Liefert:** Ein leeres Supabase-Projekt in Frankfurt, erreichbar per psql.

**Braucht vom Nutzer:** ausdrückliche Zustimmung zum Pausieren von dev und zum
Anlegen des Projekts. Ohne sie beginnt diese Aufgabe nicht.

- [ ] **Schritt 1: dev pausieren**

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const r = await fetch("https://api.supabase.com/v1/projects/swgzdjwxedstqaednphx/pause", {
  method: "POST", headers: { Authorization: `Bearer ${t}` },
})
console.log("pause ->", r.status, (await r.text()).slice(0, 200))
' --input-type=module
```

Erwartet: 200 oder 201. Danach in Abständen `GET /v1/projects` lesen, bis der
Status `INACTIVE` lautet. **Solange dev schläft, kann `db-tests.yml` nicht
laufen** — das gehört ins Protokoll, damit ein roter Datenbanktest in dieser
Zeit nicht als Fund missverstanden wird.

- [ ] **Schritt 2: Wegwerfprojekt anlegen**

Passwort rein alphanumerisch (dann ist die Prozentkodierung mit sich selbst
identisch), 40 Zeichen, sofort in `ae_localdocs/wegwerf-db-zugang` mit 0600.

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
import { randomBytes } from "node:crypto"
import { writeFileSync } from "node:fs"
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
let pw = ""
while (pw.length < 40) for (const b of randomBytes(64)) if (b < 248 && pw.length < 40) pw += alphabet[b % 62]
const t = process.env.SUPABASE_ACCESS_TOKEN
const r = await fetch("https://api.supabase.com/v1/projects", {
  method: "POST",
  headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "scheunenkasse-rueckspielprobe",
    organization_slug: "gwhkkasmgdmbihbrjmas",
    db_pass: pw,
    region_selection: { type: "specific", code: "eu-central-1" },
    plan: "free",
  }),
})
const j = await r.json()
console.log("create ->", r.status, j.id ?? JSON.stringify(j).slice(0, 300))
if (!r.ok) process.exit(1)
writeFileSync("ae_localdocs/wegwerf-db-zugang",
  `# Wegwerfprojekt der Rueckspielprobe vom 16.09.2026. Wird am Ende geloescht.\nREF=${j.id}\nPASSWORT=${pw}\n`,
  { mode: 0o600 })
' --input-type=module
```

Erwartet: 201 und eine neue Projektkennung. **Der Name macht unmissverständlich,
was das Projekt ist** — wer im Dashboard `scheunenkasse-rueckspielprobe` sieht,
verwechselt es nicht mit prod.

- [ ] **Schritt 3: Warten bis gesund, Fassung festhalten**

`GET /v1/projects/{ref}` lesen, bis `status` `ACTIVE_HEALTHY` ist (erfahrungsgemäss
ein bis drei Minuten), dann `database.version` protokollieren.

**Weicht sie von 17.6 ab, ist das ein Befund, kein Abbruch** — er gehört ins
Protokoll und ins Runbook, weil er im Ernstfall genauso einträte.

- [ ] **Schritt 4: Verbindung prüfen**

Die Zeichenkette wird nach demselben Muster gebaut wie für prod: Session-Pooler,
Port 5432, Benutzer `postgres.<ref>`.

```sh
export PATH="/opt/homebrew/opt/libpq/bin:$PATH"
REF=$(sed -n 's/^REF=//p' ae_localdocs/wegwerf-db-zugang)
echo "ZIEL: $REF"    # sichtbar machen, bevor irgendetwas geschrieben wird
PW=$(sed -n 's/^PASSWORT=//p' ae_localdocs/wegwerf-db-zugang)
ZIEL="postgresql://postgres.$REF:$PW@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
psql "$ZIEL" -tAc "select current_setting('server_version'), current_database()"
```

Erwartet: eine Zeile. Scheitert die Namensauflösung, steht die Pooler-Region
nicht auf `eu-central-1` — dann `GET /v1/projects/{ref}/config/database/pooler`
lesen und `db_host` übernehmen.

**Prüfpunkt:** Leeres Projekt steht, erreichbar, Fassung notiert. dev schläft.

---

### Aufgabe 3: Schema und Daten einspielen

**Dateien:** Protokoll fortschreiben.

**Liefert:** Ein Projekt mit allen Tabellen und allen Zeilen — und dem Trigger,
der fehlt.

- [ ] **Schritt 1: Schema einspielen**

```sh
psql "$ZIEL" -v ON_ERROR_STOP=0 -f "$S/dump-schema.sql" 2>&1 | tee "$S/schema-einspielen.log" | tail -30
```

`ON_ERROR_STOP=0` **mit Absicht**: Der Dump enthält Anweisungen, die gegen ein
frisches Supabase-Projekt erwartbar scheitern, weil die Objekte dort schon
existieren. Was scheitert, ist Messwert, nicht Fehler — deshalb wird alles
mitgeschrieben.

- [ ] **Schritt 2: Fehlerbild auswerten**

```sh
grep -c "^ERROR:" "$S/schema-einspielen.log"
grep "^ERROR:" "$S/schema-einspielen.log" | sed -E 's/^ERROR:  //' | sort | uniq -c | sort -rn | head -20
```

Die Liste geht unverändert ins Protokoll. Erwartet werden vor allem
„already exists"-Meldungen zu Supabase-eigenen Objekten. **Ein `ERROR` zu einem
Objekt aus `public` oder `private` ist ein echter Fund** und hält den Plan an.

- [ ] **Schritt 3: Daten einspielen**

```sh
psql "$ZIEL" -v ON_ERROR_STOP=1 -f "$S/dump-daten.sql" 2>&1 | tee "$S/daten-einspielen.log" | tail -20
```

Hier **`ON_ERROR_STOP=1`**: Ein Fehler beim Laden der Daten ist immer ein Fund.
Der Dump schaltet mit `SET session_replication_role = replica;` die Trigger für
die Dauer des Ladens ab — sonst würden `verweigere_aenderung` und die
Fortschreibung des Bestands dagegenhalten.

- [ ] **Schritt 4: Protokoll**

Beide Protokolldateien zusammenfassen: wie viele Anweisungen, wie viele Fehler,
welche.

**Prüfpunkt:** Daten sind drin, das Fehlerbild des Schemaladens ist beschrieben.

---

### Aufgabe 4: Die fehlenden `auth`-Objekte nachziehen

**Dateien:** Protokoll fortschreiben.

**Liefert:** Den Trigger `nutzer_profil_anlegen` auf `auth.users` — und den
Beleg, dass Runbook-Schritt 3 so, wie er dasteht, nicht funktioniert.

- [ ] **Schritt 1: Beweisen, dass der Trigger fehlt**

```sh
psql "$ZIEL" -tAc "
select tgname from pg_trigger
 where tgrelid = 'auth.users'::regclass and not tgisinternal"
```

Erwartet: **leere Ausgabe.** Kommt hier eine Zeile, ist die ganze Grundannahme
von Runbook §5 hinfällig und der Plan hält an.

- [ ] **Schritt 2: Runbook-Schritt 3 wörtlich versuchen — und scheitern sehen**

Das ist kein Leerlauf, sondern der Nachweis für die Runbook-Korrektur.

```sh
psql "$ZIEL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20260902150200_nutzer_profil_policies.sql 2>&1 | tail -5
```

Erwartet: Abbruch bei `create policy nutzer_profil_eigenes_lesen`
(Zeile 44) mit „policy ... already exists" — **nicht** beim Trigger. Genau das
ist der Befund: Der beschriebene Ablauf bricht aus dem falschen Grund ab, bevor
er das Fehlende anlegt. Die Ausgabe wandert wörtlich ins Protokoll.

- [ ] **Schritt 3: Das tatsächlich Fehlende anlegen**

Nur der Trigger. Die Funktion ist im Schema-Dump enthalten (am 16.09.2026
nachgewiesen), die Policies auch.

```sh
psql "$ZIEL" -v ON_ERROR_STOP=1 -c "
create trigger nutzer_profil_anlegen
  after insert on auth.users
  for each row
  execute function private.nutzer_profil_aus_auth_user();"
```

- [ ] **Schritt 4: Nachweis, und zwar nicht durch Hinsehen**

```sh
psql "$ZIEL" -tAc "
select tgname from pg_trigger
 where tgrelid = 'auth.users'::regclass and not tgisinternal"
```

Erwartet: `nutzer_profil_anlegen`.

- [ ] **Schritt 5: Nachtrag für Konten ohne Profil prüfen**

```sh
psql "$ZIEL" -tAc "
select count(*) from auth.users u
 where not exists (select 1 from public.nutzer_profil np where np.auth_user_id = u.id)"
```

Erwartet: `0` — die Profile kamen mit dem Datendump. Eine Zahl grösser null
wäre ein Fund über die Reihenfolge des Ladens.

**Prüfpunkt:** Trigger steht, Runbook-Defekt belegt.

---

### Aufgabe 5: Projekteinstellungen setzen — die vier, die keine Migration sind

**Dateien:** Protokoll fortschreiben.

**Liefert:** Ein Projekt, das sich verhält wie prod, nicht nur aussieht wie es.

- [ ] **Schritt 1: Ausgangswerte lesen**

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const ref = process.argv[1]
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, { headers: { Authorization: `Bearer ${t}` } })
const j = await r.json()
for (const k of ["disable_signup","password_min_length","hook_send_email_enabled","hook_send_email_uri","rate_limit_email_sent"]) console.log(k, "=", JSON.stringify(j[k]))
' --input-type=module "$REF"
```

Erwartet als Vorgabe eines frischen Projekts: `disable_signup: false`,
`password_min_length: 6`, Hook aus, `rate_limit_email_sent: 2`. Die Ausgabe
zeigt, wie weit ein unkonfiguriertes Projekt von betriebsfähig entfernt ist.

- [ ] **Schritt 2: Alle vier setzen**

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const ref = process.argv[1]
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
  body: JSON.stringify({
    disable_signup: true,
    password_min_length: 12,
    hook_send_email_enabled: true,
    hook_send_email_uri: "pg-functions://postgres/private/auth_mail_abfangen",
    rate_limit_email_sent: 30,
  }),
})
console.log("PATCH config/auth ->", r.status)
' --input-type=module "$REF"
```

- [ ] **Schritt 3: Gegenlesen**

Schritt 1 erneut. Alle fünf Felder müssen jetzt die Sollwerte zeigen.

- [ ] **Schritt 4: Braucht `auth-konfig.mjs` ein drittes Ziel?**

Entscheiden und im Protokoll begründen. `PROJEKTE` in
`scripts/auth-konfig.mjs:29-32` kennt nur `dev` und `prod`. Für eine einmalige
Übung genügt der Direktaufruf oben; für einen echten Wiederherstellungsfall
wäre ein `--ref`-Argument die bessere Antwort. **Die Entscheidung gehört in
den Plan der nächsten Etappe, nicht in diese Übung** — eine Wiederherstellung
ist kein guter Zeitpunkt, um ein Werkzeug zu erweitern.

**Prüfpunkt:** Vier Einstellungen stehen, Ausgangs- und Sollwerte protokolliert.

---

### Aufgabe 6: Der eigentliche Nachweis

**Dateien:** Protokoll fortschreiben.

**Liefert:** Die Antwort auf „Ist das eine benutzbare Kasse?"

- [ ] **Schritt 1: Zeilen zählen und gegen Aufgabe 1 Schritt 3 halten**

```sh
psql "$ZIEL" -tAc "
select 'public.bon', count(*) from public.bon
union all select 'public.bon_position', count(*) from public.bon_position
union all select 'public.artikel', count(*) from public.artikel
union all select 'public.nutzer_profil', count(*) from public.nutzer_profil
union all select 'auth.users', count(*) from auth.users
order by 1"
```

Erwartet: dieselben Zahlen wie im Dump. Jede Abweichung ist ein Fund.

- [ ] **Schritt 2: Der Trigger-Nachweis am lebenden Objekt**

Das ist Runbook §5 Schritt 4 und der Kern der Übung: **ein neues Konto anlegen
und prüfen, dass ein Profil entsteht.** Über die Admin-API des Projekts, mit
einem Passwort von mindestens 12 Zeichen (Aufgabe 5 Schritt 2).

Vorher zählen, nachher zählen:

```sh
psql "$ZIEL" -tAc "select count(*) from public.nutzer_profil"
# ... Konto anlegen ...
psql "$ZIEL" -tAc "
select np.anzeigename, np.rolle, np.aktiv
  from public.nutzer_profil np
  join auth.users u on u.id = np.auth_user_id
 where u.email = 'probe.rueckspielung@scheunenkasse.invalid'"
```

Erwartet: **eine Zeile**, Rolle `benutzer`, aktiv. Keine Zeile heisst: Der
Trigger steht zwar da, greift aber nicht — der teuerste denkbare Befund, weil
genau er im Dashboard richtig aussieht.

- [ ] **Schritt 3: Die CSP-Falle**

Die Lücke, die Runbook §5 nicht kennt. `netlify.toml` nennt in `connect-src`
zwei feste Projektkennungen. Zeigen, was passiert, wenn die Anwendung gegen ein
Projekt läuft, das dort nicht steht:

```sh
grep -o "https://[a-z]*\.supabase\.co" netlify.toml | sort -u
echo "Kennung des Wegwerfprojekts: $REF"
```

Erwartet: Die Kennung des Wegwerfprojekts steht **nicht** in der Liste. Damit
ist belegt, dass ein Deploy gegen ein wiederhergestelltes Projekt jeden
Datenzugriff blockieren würde — lautlos, ohne Fehlermeldung in der Anwendung.

Ein echter Deploy gegen das Wegwerfprojekt ist **nicht** Teil dieser Übung: Er
bräuchte eine geänderte `netlify.toml` auf `main` und damit einen Eingriff in
die Live-Site. Der Nachweis über die Kopfzeile genügt, und die Folgerung —
**„nach einer Wiederherstellung zuerst `netlify.toml` nachziehen, dann neu
bauen"** — ist der Runbook-Eintrag, der aus dieser Übung entsteht.

- [ ] **Schritt 4: Rechte stichprobenartig prüfen**

```sh
psql "$ZIEL" -tAc "
select relname, relrowsecurity from pg_class
 where relnamespace = 'public'::regnamespace and relkind = 'r'
   and not relrowsecurity"
```

Erwartet: leer. Eine Tabelle ohne RLS im wiederhergestellten Projekt wäre ein
schwerer Fund — der Schema-Dump muss sie mitbringen.

**Prüfpunkt:** Alle Nachweise geführt oder als Fund protokolliert.

---

### Aufgabe 7: Abräumen

**Dateien:** Protokoll abschliessen.

- [ ] **Schritt 1: Wegwerfprojekt löschen**

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const ref = process.argv[1]
if (!/^[a-z]{20}$/.test(ref) || ref === "cvyvclvxoiozyskdlgxg" || ref === "swgzdjwxedstqaednphx") {
  console.error("ABBRUCH: Kennung ist nicht das Wegwerfprojekt."); process.exit(1)
}
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}`, { method: "DELETE", headers: { Authorization: `Bearer ${t}` } })
console.log("DELETE ->", r.status)
' --input-type=module "$REF"
```

Die Wache in der ersten Zeile ist der wichtigste Teil dieses Schrittes.

- [ ] **Schritt 2: dev wecken**

```sh
SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token) node -e '
const t = process.env.SUPABASE_ACCESS_TOKEN
const r = await fetch("https://api.supabase.com/v1/projects/swgzdjwxedstqaednphx/restore", {
  method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, body: "{}",
})
console.log("restore ->", r.status, (await r.text()).slice(0, 200))
' --input-type=module
```

Danach `GET /v1/projects` lesen, bis dev wieder `ACTIVE_HEALTHY` ist.

- [ ] **Schritt 3: dev wirklich prüfen, nicht nur den Status lesen**

```sh
npm run test:db
```

Erwartet: pgTAP 1507. **Nach starker Management-API-Last flackert dieser Lauf**
— zwei bis drei Minuten Ruhe, dann erneut messen, bevor ein Fehlschlag als Fund
gilt.

- [ ] **Schritt 4: Dump und Zugangsdatei löschen**

```sh
rm -rf "$S"
rm -f ae_localdocs/wegwerf-db-zugang
```

N-08: Der Dump enthält Namen und E-Mail-Adressen. Das Projekt, zu dem die
Zugangsdatei gehört, gibt es nicht mehr.

- [ ] **Schritt 5: Projektliste gegenlesen**

Erwartet: wieder genau zwei Projekte, beide `ACTIVE_HEALTHY`.

**Prüfpunkt:** Konto ist im Ausgangszustand, nichts liegt herum.

---

### Aufgabe 8: Dokumentation nachziehen

**Dateien:** `docs/runbook.md`, `spezifikation_scheunenkasse.md`,
`ae_localdocs/promt-naechste-sitzung.md`.

**Liefert:** Ein Runbook, das den Weg beschreibt, den jemand gegangen ist.

- [ ] **Schritt 1: Runbook §5 Schritt 3 berichtigen**

Statt „Die Migrationen mit Objekten in `auth` erneut anwenden": Nur den Trigger
anlegen, mit dem `create trigger`-Block wörtlich im Runbook. Dazu der Satz,
warum die ganze Migration erneut anzuwenden **nicht** geht — mit der
Fehlermeldung aus Aufgabe 4 Schritt 2.

- [ ] **Schritt 2: Runbook §5 um zwei Schritte erweitern**

Neuer Schritt: **`netlify.toml` nachziehen und neu bauen.** Die CSP nennt feste
Projektkennungen; ohne die Änderung zeigt die Kasse leere Listen ohne
Fehlermeldung.

Neuer Schritt: **die vier Projekteinstellungen** mit den Sollwerten aus
Aufgabe 5.

- [ ] **Schritt 3: „Stand" ersetzen**

Der Abschnitt „Die Rueckspielung selbst ist weiterhin nicht geuebt" weicht dem
Protokoll: Datum, Kennung des Wegwerfprojekts, Postgres-Fassung, Zeilenzahlen,
gefundene Abweichungen. Dazu der Satz, wann die nächste Übung fällig ist
(jährlich, §5 fordert es bereits).

- [ ] **Schritt 4: Runbook §7 schliessen**

Der Eintrag „Backup-Rueckspielung nie geuebt" wird zu einem
„Erledigt"-Abschnitt, nach dem Muster der stummen Workflows vom 16.09.2026.

- [ ] **Schritt 5: Spezifikation §9 Punkt 6**

Auf erledigt setzen, mit Datum. **Version bleibt 1.9**, solange keine
Anforderung sich ändert — N-14 stand die ganze Zeit richtig da.

- [ ] **Schritt 6: Zweig, PR, CI, Fast-Forward-Merge**

Zweig `chore/rueckspielprobe`, Conventional Commits, PR mit den Messwerten aus
dem Protokoll, CI grün abwarten, Fast-Forward auf `main`, Zweig löschen.

**Prüfpunkt:** `main` trägt die Korrekturen, kein offener Zweig.

---

## Selbstprüfung gegen die Spezifikation

| Anforderung | Erfüllt durch |
| --- | --- |
| Runbook §5 Schritt 1 (neues Projekt, Selbstregistrierung aus, Passwortlänge 12) | Aufgabe 2, Aufgabe 5 |
| Runbook §5 Schritt 2 (Schema, dann Daten) | Aufgabe 3 |
| Runbook §5 Schritt 3 (`auth`-Objekte nachziehen) | Aufgabe 4 — samt Korrektur des Schrittes |
| Runbook §5 Schritt 4 (Nachweis durch neuen Nutzer) | Aufgabe 6 Schritt 2 |
| Runbook §5 „einmal jährlich tatsächlich durchspielen" | Aufgabe 8 Schritt 3 hält den Termin fest |
| Spezifikation §9.6 | Aufgabe 8 Schritt 5 |
| N-08 (personenbezogene Daten) | Globale Randbedingungen, Aufgabe 7 Schritt 4 |
| N-14 (Sicherung ausserhalb der Datenbank, Rückspielung vor der Abnahme) | Der Plan als Ganzes |
| Etappe 14 (Hook, Stundenlimit) | Aufgabe 5 |
| CSP-Bindung an die Projektkennung | Aufgabe 6 Schritt 3, Aufgabe 8 Schritt 2 |

**Nicht abgedeckt, bewusst:** Ein echter Netlify-Deploy gegen das
Wegwerfprojekt. Er verlangte eine geänderte `netlify.toml` auf `main` und damit
einen Eingriff in die Live-Site — der Nachweis über die Kopfzeile trägt die
Folgerung genauso.

## Abbruchbedingungen

Der Plan hält an und meldet, wenn:

- die Projektliste mehr als zwei Projekte zeigt (Aufgabe 1 Schritt 1),
- dev nicht in den Zustand `INACTIVE` geht,
- das Anlegen des Wegwerfprojekts nicht mit 201 antwortet,
- beim **Daten**laden ein Fehler auftritt (Aufgabe 3 Schritt 3),
- ein `ERROR` beim Schemaladen ein Objekt aus `public` oder `private` betrifft,
- der Trigger vor dem Nachziehen schon da ist (Aufgabe 4 Schritt 1),
- nach dem Anlegen eines Kontos kein Profil entsteht (Aufgabe 6 Schritt 2).

In jedem dieser Fälle wird der Stand protokolliert, **Aufgabe 7 trotzdem
ausgeführt** (das Wegwerfprojekt muss weg, dev muss wach werden) und der Befund
berichtet.

## Zeit und Risiko

Etwa 60 bis 90 Minuten, davon gut die Hälfte Warten auf Supabase (dev
pausieren, Projekt anlegen, dev wecken).

Das reale Risiko liegt nicht im Einspielen, sondern im **Verwechseln von
Zielen**. Dagegen stehen drei Dinge: der sprechende Projektname, die sichtbare
Ausgabe der Zielkennung vor jedem schreibenden Aufruf, und die Wache im
Löschschritt.
