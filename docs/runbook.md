# Runbook Scheunenkasse

Betriebswissen, das nicht im Code steht. Wird mit jeder Etappe fortgeschrieben.

## 1. Einrichtung (einmalig)

### 1.1 Supabase

Zwei Projekte in **Frankfurt** (`eu-central-1`, N-08), angelegt am 02.09.2026:

| Projekt | Referenz | Rolle |
| --- | --- | --- |
| `scheunenkasse-dev` | `swgzdjwxedstqaednphx` | Lokale Entwicklung, lokaler Build, pgTAP. Bekommt **keinen** Ping und darf pausieren. |
| `scheunenkasse-prod` | `cvyvclvxoiozyskdlgxg` | Betrieb. Bekommt den taeglichen Ping (N-12). |

Die Referenz steht in der Projekt-URL und ist nicht geheim — sie erscheint in
der CSP-Kopfzeile jeder ausgelieferten Seite. Sie hier festzuhalten hat einen
anderen Zweck: Ein `db push` gegen das falsche Projekt ist der teuerste
Handgriff dieses Runbooks, und zwei zwanzigstellige Zeichenketten aus dem
Gedaechtnis zu unterscheiden funktioniert nicht. Das belegt die gesamte Free-Tier-Quote von zwei aktiven
Projekten (N-11) — vorher pruefen, ob das Konto bereits Projekte traegt.

Datenbankpasswoerter in den Passwortmanager, nirgends sonst hin. Insbesondere
nie in eine Shell-Zeile: Sie landet in der History.

Im Dashboard beider Projekte unter *Authentication > Sign In / Providers*:
**„Allow new users to sign up" ausschalten.** F-02 verlangt Anlage durch den
Admin, keine Selbstregistrierung. Ohne diesen Schalter kann sich jeder mit einer
E-Mail-Adresse ein Konto anlegen.

**Der Security-Advisor meldet dauerhaft `auth_leaked_password_protection` —
und das bleibt so.** Der Abgleich gegen HaveIBeenPwned laesst sich im Free Tier
nicht einschalten. Der Schalter unter *Authentication > Sign In / Providers >
Email* ist zwar bedienbar, aber das Speichern lehnt der Server ab: „Configuring
leaked password protection via HaveIBeenPwned.org is available on Pro Plans and
up" — ausprobiert am 02.09.2026 gegen dev. Beide Projekte haengen an derselben
Organisation `Scheunenteam` mit Plan `free`, fuer prod gilt dasselbe.

Der Hinweis ist damit kein ungeloester Fehler, sondern eine Folge der
Planentscheidung aus N-11. Wer den Advisor liest, muss das wissen — sonst geht
die Suche jedes Mal von vorn los. Die Meldung erscheint uebrigens erst, wenn
das Projekt mindestens einen Nutzer hat.

Was im Free Tier dieselbe Stossrichtung hat und am 02.09.2026 **gesetzt
wurde**: `Minimum password length` steht in beiden Projekten auf **12** statt
auf den vorgegebenen 6. Die Laenge muss auffangen, was der fehlende
HIBP-Abgleich offenlaesst, und sie kostet im Betrieb fast nichts — die Sitzung
bleibt auf dem Geraet erhalten (F-04), das Passwort wird am Tresen also
praktisch nie getippt. **Wer einen Nutzer im Dashboard anlegt, braucht dafuer
ein Passwort mit mindestens 12 Zeichen.**

Dazu gehoert die Regel, die keine Einstellung erzwingen kann: Ein Kassenkonto
bekommt kein Passwort, das anderswo schon benutzt wird.

Beim Setzen im Dashboard eine Tuecke, die zweimal Zeit gekostet hat: Den Wert
per Werkzeug in das Feld zu schreiben genuegt nicht — das Formular merkt die
Aenderung nicht und der Schalter *Save* bleibt ausgegraut. Erkennbar ist das
genau daran. Es braucht echte Tastatureingaben, dann wird *Save* gruen.

#### Der Send-E-Mail-Hook und das Stundenlimit (Etappe 14)

**Zwei Einstellungen je Projekt, und beide sind noetig.** Sie reisen NICHT mit
einer Migration mit — wie der erste Admin (Abschnitt 1.4) sind sie
Projektkonfiguration. Nach jedem Prod-Deploy einer Etappe, die sie beruehrt,
gehoeren sie geprueft.

```sh
node scripts/auth-konfig.mjs prod            # nur lesen, Rueckgabewert 1 wenn unvollstaendig
node scripts/auth-konfig.mjs prod --setzen   # setzen und gegenlesen
```

| Einstellung | Wert | Ohne sie |
| --- | --- | --- |
| `hook_send_email_uri` | `pg-functions://postgres/private/auth_mail_abfangen` | Niemand faengt den Einmalcode ab; der Admin sieht „Kein Rücksetzcode angekommen" |
| `rate_limit_email_sent` | `100` (bis 3.65: `30`) | Vorgabe ist **2 je Stunde** — die dritte Ruecksetzung eines Abends scheitert |

Das Stundenlimit ist die Falle. Es greift auch auf dem Hook-Pfad, obwohl gar
keine Mail hinausgeht (am 15.09.2026 gegen dev gemessen). Wer nur den Hook
schaltet, baut ein Projekt, das den ersten Probelauf besteht und beim dritten
Mal versagt — mit einer englischen 429-Meldung, die nach einem Netzproblem
aussieht.

**Seit Spezifikation 3.66 steht das Limit auf 100.** Es zaehlt jede Anforderung
ueber `/recover` im ganzen Projekt, auch fuer Namen, die es nicht gibt. Mit 30
liesse sich jede Ruecksetzung einer Stunde sperren, auch die eines Admins, von
jemandem, der nur Namen durchprobiert. Den eigentlichen Versand bremst die
Datenbank selbst (hoechstens drei Ruecksetzmails je Konto und Stunde).

**WICHTIG, UND LEICHT ZU UEBERSEHEN: Ist der Hook aktiv, verlaesst GAR KEINE
Auth-Mail mehr das Projekt** — auch keine Bestaetigungs- und keine
Adressaenderungsmail. Hier ist das folgenlos: Anmeldeadressen sind
Kunstadressen (F-01), Konten werden mit „Auto Confirm User" angelegt (F-02),
und Magic Link ist nicht gebaut. Wer spaeter einen Mailweg nachruestet, faengt
bei dieser Zeile an.

*Nachtrag 3.66 (02.12.2026):* Das gilt weiter fuer GoTrue selbst. Neu ist,
dass der Hook bei einer Ruecksetzung eine Mail in den **eigenen** Postausgang
einreiht, die `mail-versand` verschickt (Abschnitt „Rücksetzung per Mail“
unten). Die Anmeldeadresse bekommt dabei nie Post, nur die bestaetigte
Kontaktadresse.

Eine zweite Kleinigkeit derselben Art: `double_confirm_changes` steht auf
`true`. Aendert jemand im Dashboard die Anmeldeadresse eines Kontos, feuert der
Hook zweimal und ueberschreibt dabei eine offene Ruecksetzzeile. Der Admin
sieht dann „kein Code" und fordert neu an — unschoen, aber harmlos.

**Nebenbefund vom 15.09.2026:** In **prod** steht `site_url` auf
`http://localhost:3000`, `uri_allow_list` ist leer. Fuer den Code-Weg
belanglos, weil er ohne Weiterleitung auskommt. Die Annahme im Kopf von
`supabase/config.toml`, das Dashboard trage die richtigen Werte, stimmt aber
nicht — wer je einen Link-Ablauf nachruestet (Magic Link, Bestaetigungsmail),
setzt diese beiden Werte zuerst.

#### Mails aus der App (Spez 3.23)

**Was mitreist und was nicht.** Die drei Migrationen bringen den
Postausgang `private.mail_ausgang`, die Trigger, die Datenbankfunktionen, die
Tabelle `private.mail_lauf` (der letzte Lauf, für den Hinweis „Der Mailversand
läuft nicht.“), die Erweiterungen `pg_net` und `pg_cron` und den Zeitplan
`mail-versand-netz`. **Weder mit `db push` noch mit dem Merge** reisen die
Edge Function `mail-versand`, die Vault-Einträge `mail_versand_url` und
`mail_versand_schluessel` und die Secrets der Funktion. Fehlen sie, bleibt jede
Mail im Postausgang liegen; gebucht wird trotzdem, eine Buchung scheitert nie
am Mailversand.

**Die Funktion neu deployen, wenn sich ihre Grundlage ändert.** Sie bündelt
beim Deploy die geteilten Module aus `src/lib/` (`money.ts`, `datetime.ts`,
`anlass.ts`, `artikelname.ts`, `bargeldtext.ts`, `monatsbericht.ts`,
`mailinhalt.ts`) in dem Stand, den sie dann haben. **Ändert ein Merge eines
dieser Module, `private.mail_daten` oder die Form von `bericht_daten`, wird
`mail-versand` vor dem Merge in dev und prod neu deployt (Schritt 2).** Ohne
das passt eine ältere Funktion nicht mehr zur Datenbank: Ihre Mails scheitern
mit „Die Daten dieser Mail passen nicht zur Versandfunktion.“, nach fünf
Versuchen zählt der Hinweis sie, und nach dem Redeploy holt „Erneut versuchen“
sie zurück. Verloren geht dabei nichts mehr, verspätet kommen sie trotzdem.

**Reihenfolge je Projekt.** In prod nur auf ausdrückliches Wort des
Projektinhabers und vollständig **vor** dem Merge:

1. **Migrationen** `20261127120000_mails_aus_der_app.sql`,
   `20261127120100_mail_veraltet_schliessen.sql` und
   `20261127120200_mail_versand_lauf.sql`, in zwei Ausflügen nach dem Muster
   aus „Eine Etappe nach prod bringen“. Die beiden Blöcke und alles, was zu
   Schritt 1 gehört, stehen direkt unter dieser Liste; die Liste geht danach
   mit Schritt 2 weiter.

Jeder Ausflug ist **ein** Aufruf: Der `trap` feuert am Ende dieser Shell und
schützt keine zweite (in Claude Code ist jeder Bash-Aufruf eine neue Shell).
Die Blöcke laufen als `bash … <<'EOF'`, damit ein `exit` die innere Shell
beendet und nicht das Terminal. **Sie stehen außerhalb der Liste, mit `EOF` in
Spalte 0:** Ein eingerücktes `   EOF` schließt das Heredoc nicht. Dann laufen
alle Zeilen, auch `db push --remote --yes`, und danach endet die innere Shell
mit `EOF: command not found` und Rückgabewert 127; ein gelungener Push sähe
gescheitert aus (Abschlussdurchsicht I-3, nachgestellt am 28.11.2026). Probe
am 28.11.2026 in dev mit der dev-Referenz an Stelle von prod: Verknüpfen,
Prüfung der Referenz, Trockenlauf, Liste, Zählung und
`trap: swgzdjwxedstqaednphx` am Ende liefen durch.

**Ausflug A, nur ansehen:**

```sh
bash -euo pipefail <<'EOF'
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
[ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1            # Existenz prüfen, nie den Wert
trap 'npx supabase@latest link --project-ref swgzdjwxedstqaednphx </dev/null >/dev/null 2>&1; echo "trap: $(cat supabase/.temp/project-ref)"' EXIT
npx supabase@latest link --project-ref cvyvclvxoiozyskdlgxg </dev/null
[ "$(cat supabase/.temp/project-ref)" = "cvyvclvxoiozyskdlgxg" ] || exit 1
npx supabase@latest db push --remote --dry-run </dev/null
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
node .claude/skills/prod-ausrollen/migrationsliste.mjs vor ae_localdocs/migrationsliste-prod.txt 20261127120000 20261127120100 20261127120200
EOF
```

Weiter nur, wenn alles davon stimmt: Die Ausgabe des Trockenlaufs nennt
`"project_ref":"cvyvclvxoiozyskdlgxg"` und unter `migrations` genau die
drei Versionen. Das Prüfskript nimmt beliebig viele erwartete Versionen und
endet mit `ok vor dem Einspielen: …` und Rückgabewert 0. Jede ferne Version
ohne Datei und jedes `local != remote` ist ein `ABBRUCH` mit Rückgabewert 1.
`migration list` gibt je nach Umgebung JSON oder eine Tabelle aus; das Skript
liest beide Formen. Am Ende muss `trap: swgzdjwxedstqaednphx` stehen.

**Ausflug B, einspielen:**

```sh
bash -euo pipefail <<'EOF'
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
[ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1
trap 'npx supabase@latest link --project-ref swgzdjwxedstqaednphx </dev/null >/dev/null 2>&1; echo "trap: $(cat supabase/.temp/project-ref)"' EXIT
npx supabase@latest link --project-ref cvyvclvxoiozyskdlgxg </dev/null
[ "$(cat supabase/.temp/project-ref)" = "cvyvclvxoiozyskdlgxg" ] || exit 1
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
node .claude/skills/prod-ausrollen/migrationsliste.mjs vor ae_localdocs/migrationsliste-prod.txt 20261127120000 20261127120100 20261127120200
npx supabase@latest db push --remote --yes </dev/null
npx supabase@latest db query --remote=cvyvclvxoiozyskdlgxg --read-only -o json "select (select count(*) from supabase_migrations.schema_migrations where version in ('20261127120000','20261127120100','20261127120200')) as neu, (select count(*) from private.mail_ausgang) as postausgang, (select count(*) from cron.job where jobname = 'mail-versand-netz') as zeitplan, (select count(*) from public.nutzer_profil where mails_empfangen) as eingeschaltet, (select count(*) from vault.secrets where name like 'mail_versand_%') as vault" </dev/null
npm run --silent db:abbild > ae_localdocs/abbild-prod.txt
[ "$(wc -l < ae_localdocs/abbild-prod.txt)" -gt 1000 ] || { echo "Abbild zu kurz, Token fehlt?"; exit 1; }
EOF
```

Erwartet direkt nach dem Push: `neu 3`, `postausgang 0`, `zeitplan 1`,
`eingeschaltet 0`, `vault 0` (Vault kommt erst mit Schritt 3). In dev am
28.11.2026, wo alles schon steht, nachgemessen nach der dritten Migration:
`neu 3`, `postausgang 0`, `zeitplan 1`, `eingeschaltet 0`, `vault 2`.
Danach, wieder auf dev, das Abbild von dev ziehen und vergleichen (Abschnitt
„Strukturabgleich“):

```sh
npm run --silent db:abbild > ae_localdocs/abbild-dev.txt
diff ae_localdocs/abbild-dev.txt ae_localdocs/abbild-prod.txt   # erwartet nur: erweiterung pgtap
```

Dann in prod lesend nachmessen, dass Erweiterungen, Rechte und Zeitplan
stehen wie in dev. **Mit ausdrücklicher Referenz** (`--remote=<ref>`, ohne
Verknüpfung, gemessen am 28.11.2026): Ein blankes `--remote` läse nach dem
`trap` wieder dev und wäre immer grün. Die Zeile `Target: project …` der CLI
muss das Zielprojekt nennen.

```sh
npx supabase@latest db query --remote=<ref> --read-only -o json "select (select string_agg(e.extname || ' ' || e.extversion || ' in ' || e.extnamespace::regnamespace::text, '; ' order by e.extname) from pg_extension e where e.extname in ('pg_net','pg_cron')) as erweiterungen, (select n.nspacl::text from pg_namespace n where n.nspname = 'net') as net_acl, (select n.nspacl::text from pg_namespace n where n.nspname = 'cron') as cron_acl, has_schema_privilege('anon','cron','usage') as anon_cron, has_schema_privilege('authenticated','cron','usage') as auth_cron, (select string_agg(j.jobname || ' ' || j.schedule || ' ' || j.command, '; ') from cron.job j) as zeitplan"
```

In dev am 28.11.2026: `pg_cron 1.6.4 in pg_catalog; pg_net 0.20.4 in
extensions`, `anon_cron` und `auth_cron` `false`, `cron_acl`
`{supabase_admin=UC/supabase_admin,postgres=U*/supabase_admin}`, `net_acl`
mit `=U`, `anon=U` und `authenticated=U` (alle vergeben von
`supabase_admin`), Zeitplan `mail-versand-netz */10 * * * * select
private.mail_versand_anstossen()`. Steht in prod etwas anderes, nicht
weitermachen.

**Warum `net` für `anon` offen aussieht und das hingenommen ist:** Die
Rechte von `pg_net` im Schema `net` (dazu volle Rechte von `PUBLIC` auf
`net.http_request_queue` und `net._http_response`, `execute` auf
`net.http_post`) sind Vorgabe von Supabase, vergeben von `supabase_admin`.
`postgres` kann sie nicht entziehen: Ein `revoke` läuft ohne Fehler und
ändert nichts (gemessen in dev am 27.11.2026). Deshalb steht in der
Migration kein `revoke`. Der Schutz ist, dass von außen kein Weg dorthin
führt: PostgREST gibt nur `public` und `graphql_public` frei. Das prüft
`scripts/mail-konfig.mjs` bei jedem Lauf (Rückgabewert 4, siehe unten).

2. **Funktion deployen.** Ohne Verknüpfung, das Ziel steht im Befehl:

   ```sh
   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
   npx supabase@latest functions deploy mail-versand --use-api --remote=<ref> --yes
   ```

   `--use-api` bündelt bei Supabase statt in Docker, und Docker gibt es hier
   nicht (gemessen am 27.11.2026). Ohne `--yes` bricht die CLI im Agentenmodus
   mit `HostedMutationConsentRequiredError` ab. Die JWT-Prüfung des Gateways
   schaltet `[functions.mail-versand] verify_jwt = false` in
   `supabase/config.toml` ab; `--no-verify-jwt` braucht es nicht. Hochgeladen
   werden `deno.json`, `index.ts`, `versand.ts`, `anfrage.ts`, `smtp.ts`,
   `pdf.ts` und die sieben geteilten Module aus `src/lib/`. `deno.lock` nimmt
   die CLI nicht mit; die Versionen stehen exakt in `deno.json`.

   Gegenprobe ohne Schlüssel, die zugleich `verify_jwt` misst:

   ```sh
   curl -sS -o /dev/null -w '%{http_code} %{size_download}\n' -X POST https://<ref>.supabase.co/functions/v1/mail-versand
   ```

   Erwartet ist `401 0` (in dev am 28.11.2026 so gemessen; ein `GET` ergibt
   `405 0`, und `405` kennt nur der eigene Code der Funktion). Die Antworten
   des Gateways tragen einen JSON-Rumpf (gemessen an einer unbekannten
   Funktion: `404` mit Rumpf); eine Ablehnung durch die JWT-Prüfung ist hier
   nicht eigens gemessen. Steht bei `POST` ein Rumpf oder bei `GET` kein `405`,
   ist die JWT-Prüfung vermutlich an, und kein Anstoß aus `pg_net` oder
   `pg_cron` kommt durch.

3. **Vault und Secrets setzen, dann ohne `--setzen` gegenlesen:**

   ```sh
   node scripts/mail-konfig.mjs <dev|prod> --setzen   # Wache, setzen, gegenlesen
   node scripts/mail-konfig.mjs <dev|prod>            # nur lesen; muss mit 0 enden
   ```

   Das Skript prüft zuerst die freigegebenen Schemas von PostgREST, legt dann
   in der Datenbank den geteilten Schlüssel an (`private.mail_vault_einrichten`,
   64 Hex-Zeichen, nie überschrieben), setzt die Adresse der Funktion und
   schickt die Secrets per Management-API: `MAIL_SCHLUESSEL`, `MAIL_UMGEBUNG`
   (genau `dev` oder `prod`), in prod `MAIL_APP_URL`
   (`https://kasse.opulo.de`, seit 16.12.2026; vorher die Netlify-Adresse), in
   dev `MAIL_POSITIVLISTE` aus
   `ae_localdocs/mail-positivliste-dev.txt` (eine Adresse je Zeile) und mit
   `ae_localdocs/mail-postfach.json` die fünf `SMTP_*`. Ausgegeben werden nur
   Namen und je Name „gesetzt“, „fehlt“ oder „weicht ab“; verglichen wird über
   Prüfsummen, nie über Werte. Nie `supabase secrets set NAME=WERT`: Der Wert
   stünde in `argv`.

   | Rückgabewert | Bedeutung |
   | --- | --- |
   | 0 | vollständig: beide Vault-Einträge, `MAIL_SCHLUESSEL` gleich dem Vault-Schlüssel, `MAIL_UMGEBUNG` genau der Projektname |
   | 1 | unvollständig, oder gesetzt und das Gegenlesen stimmt nicht, oder (nur mit `--setzen`) der Schlüssel aus Vault hat nicht die Form 64 Hex-Zeichen: dann stehen die Vault-Einträge schon, die Secrets der Funktion aber nicht; nicht weitermachen |
   | 2 | unbekanntes Projekt, unbrauchbare `mail-postfach.json` (Feld fehlt, kein Text, Port nicht 465) oder unlesbare `mail-positivliste-dev.txt`; nichts gesetzt |
   | 3 | Fehler der Management-API, kein Netz oder kein Token |
   | 4 | PostgREST gibt `net` oder `cron` frei, oder `db_schema` fehlt oder ist leer (dann ist das nicht prüfbar); nichts gesetzt |

   **Bei 4** sagt die Meldung, welcher der beiden Fälle vorliegt. Beide
   hängen an der Einstellung `db_schema` von PostgREST (im Dashboard bei der
   Data API; gelesen ist sie über `GET /v1/projects/<ref>/postgrest`, der Weg
   zum Ändern ist nicht nachgemessen).

   - **`net` oder `cron` frei:** Der geteilte Schlüssel ist womöglich über
     die API lesbar gewesen. Zuerst beide aus den freigegebenen Schemas
     nehmen, dann den Schlüssel erneuern (unten).
   - **`db_schema` fehlt oder ist leer:** Ob `net` oder `cron` frei sind, ist
     dann nicht prüfbar, und gesetzt wurde nichts. Die Einstellung ansehen
     und das Skript erneut laufen lassen; zu erneuern ist der Schlüssel erst,
     wenn sich dabei `net` oder `cron` als frei herausstellt.

   Ohne `mail-postfach.json` bleiben die `SMTP_*` ungesetzt, und jede Mail
   scheitert sichtbar mit „Das Postfach ist noch nicht eingerichtet.“ Das ist
   bis zur Einrichtung des Postfachs so gewollt; per Vorgabe ist ohnehin
   niemand eingeschaltet.

4. **Erst dann der Merge.** Er bringt nur die Oberfläche: die Spalte „Mails“
   in der Nutzerverwaltung, den Hinweis auf „Abrechnung“ und die Hilfe.

5. **Nach Einrichtung des Postfachs:** `ae_localdocs/mail-postfach.json`
   anlegen, `{"host": "…", "port": 465, "benutzer": "…", "passwort": "…",
   "absender": "…"}`. Nur Port **465 mit SSL**: 25 und 587 sperrt Supabase für
   Edge Functions (Doku `guides/functions/limits`), und das Skript lehnt jeden
   anderen Port ab. GMX und Gmail können 465, Gmail nur mit App-Passwort und
   Zwei-Faktor-Anmeldung. Dann Schritt 3 wiederholen, in der Nutzerverwaltung
   für die eigene Zeile „E-Mails empfangen“ von einem **anderen** Admin
   einschalten lassen und „Testmail senden“ an der eigenen Zeile tippen. Die
   Mail kommt in wenigen Minuten, und die Zeile zeigt „Zuletzt versendet am
   …“. In dev geht sie nur hinaus, wenn die Adresse in
   `ae_localdocs/mail-positivliste-dev.txt` steht, sonst endet sie als „In dev
   nicht freigegeben“.

**Den Stand lesen** (nur lesend; `supabase_read_only_user` umgeht RLS, gemessen
am 28.11.2026, die Tabelle liegt in `private` und ist über die API nicht
erreichbar). Immer mit ausdrücklicher Referenz, damit prod gelesen wird, wenn
prod gemeint ist; die Zeile `Target: project …` nennt das Projekt:

```sh
npx supabase@latest db query --remote=<ref> --read-only -o json "select anlass, versuche, letzter_versuch_am, versendet_am, verworfen_am, letzter_fehler, angelegt_am from private.mail_ausgang order by angelegt_am desc limit 20"
npx supabase@latest db query --remote=<ref> --read-only -o json "select r.status, r.return_message, r.start_time from cron.job_run_details r join cron.job j on j.jobid = r.jobid where j.jobname = 'mail-versand-netz' order by r.start_time desc limit 3"
npx supabase@latest db query --remote=<ref> --read-only -o json "select id, status_code, timed_out, error_msg, created from net._http_response order by id desc limit 3"
```

Die Adresse bleibt aus der ersten Abfrage heraus; sie ist Kontaktdatum. Der
Zeitplan läuft alle zehn Minuten und stößt nur an, wenn eine Zeile fällig ist;
`_http_response` zeigt dann `202`. Zeilen werden nicht gelöscht, außer den
nicht verschickten Zeilen `abrechnung_wartet` einer vom Admin gelöschten
Abrechnung (Spez 3.89). **Nach 7
Tagen verfällt eine Zeile:** Das nächste Abholen schließt sie ohne Versand mit
„Veraltet, nicht mehr verschickt“, auch eine gescheiterte. So kommt nach einer
späten Einrichtung des Postfachs keine Flut alter Mails.

**Zugestellt wird mindestens einmal.** Scheitert nach einem gelungenen Versand
das Quittieren, oder bricht die Funktion zwischen Versand und Quittieren ab,
steht „Versand begonnen, keine Rückmeldung.“ da, die Zeile ist nach 5 Minuten
wieder fällig, und die Mail kommt ein zweites Mal an. Ebenso, wenn das Postfach
die Mail schon angenommen hat, seine Bestätigung aber ausbleibt (Zeitlimit oder
abgerissene Verbindung): Dann zählt der Versuch als gescheitert und wird
wiederholt. Das ist der Preis dafür, dass eine Mail nicht still verloren geht.

**Den geteilten Schlüssel erneuern** (gemessen in dev am 28.11.2026, dreimal,
zuletzt genau mit diesen Befehlen): die beiden Vault-Einträge löschen und
Schritt 3 wiederholen. Ohne Verknüpfung; Referenz und Projektname müssen
dasselbe Projekt meinen.

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npx supabase@latest db query --remote=<ref> --yes -o json "delete from vault.secrets where name in ('mail_versand_schluessel', 'mail_versand_url') returning name"
node scripts/mail-konfig.mjs <dev|prod>            # MUSS jetzt mit 1 enden, beide Vault-Einträge „fehlt“
node scripts/mail-konfig.mjs <dev|prod> --setzen
node scripts/mail-konfig.mjs <dev|prod>            # wieder 0
```

Die Antwort des Löschens nennt beide Namen. Danach meldet der Lesemodus beide
Vault-Einträge als „fehlt“ und `MAIL_SCHLUESSEL` als „weicht ab“
(Rückgabewert 1). Endet er stattdessen mit 0, hat das Löschen ein anderes
Projekt getroffen: nicht weitermachen. `--setzen` legt einen neuen Schlüssel an
und schickt ihn als `MAIL_SCHLUESSEL` an die Funktion. In der
Zwischenzeit findet ein Anstoß kein Ziel (`Mailversand: Ziel fehlt in Vault …`
im Postgres-Log), und die Zeilen bleiben fällig; verloren geht nichts.
**Alte Secrets löscht das Skript nie.** Es überschreibt nur, was es setzt. Ein
Secret, das nicht mehr gebraucht wird (`MAIL_POSITIVLISTE` nach dem Entfernen
der Datei), bleibt stehen, bis es jemand von Hand löscht, etwa im Dashboard
bei den Secrets der Edge Functions (dieser Weg ist nicht nachgemessen); der
Lesemodus zeigt es weiter als „gesetzt“. Ein Wechsel des Postfachs braucht das
nicht: Die neue `mail-postfach.json` überschreibt alle fünf `SMTP_*`.

**Pauschale für eine Feier (Spez 3.52): Reihenfolge für diesen Merge.**
**Erledigt, live seit 01.12.2026.** Der Ablauf bleibt als Muster und wegen des
Rückfalls bei `55P04` stehen. Der Merge ändert `bargeldtext.ts`,
`mailinhalt.ts` und `monatsbericht.ts`, und die Datenbank liefert danach den Typ `pauschale`, das Feld `feier_am` und
Monatsberichte der Fassung 4. Ein alter Stand von `mail-versand` wirft bei
`typ = 'pauschale'` („Die Daten dieser Mail passen nicht zur
Versandfunktion.“), und die Mail zählt als Fehlversuch. Leiser ist der zweite Fall: Ein alter Stand liest einen Monatsbericht der Fassung 4 ohne Fehler und lässt Summenzeile und Abschnitt „Pauschalen für Feiern“ einfach weg. Diese Mail zählt nicht als Fehlversuch, und „Erneut versuchen“ holt sie nicht zurück. Deshalb, in prod nur
auf ausdrückliches Wort des Projektinhabers:

1. **`mail-versand` in dev und prod neu deployen** (Schritt 2 oben, je
   Referenz), **aus dem Checkout des Branches `feat/pauschale`**: Der Deploy
   bündelt `src/lib/` in dem Stand, der dort liegt, und ein Hauptordner auf
   `main` schickte still den alten. Der neue Stand liest Fassung 1 bis 3 und Geldlisten ohne
   `feier_am` unverändert, er passt also schon vor der Migration.
   `kassenzettel-lesen` bleibt, wie sie ist.
2. **`db push` nach prod** nach „Eine Etappe nach prod bringen“, mit den
   Versionen `20261201130000` (nur der Enum-Wert) und `20261201130100`. In
   prod lagen beide gleichzeitig an. **Gemessen am 01.12.2026 in prod** (CLI
   3.4.0): Im gemeinsamen Push lief B ohne `55P04` durch, A war
   also vorher festgeschrieben: Die CLI spielt jede Datei in einer eigenen
   Transaktion ein. In dev lief A allein, vor B. **Rückfall,** falls eine spätere
   CLI das ändert: Scheitert der gemeinsame Push mit `55P04` („unsafe use of
   new value“), wird B beiseitegelegt (aus dem Ordner
   `supabase/migrations/` verschoben), A allein gepusht, B zurückgelegt und
   gepusht. Vor dem Push von A allein mit `migration list` lesen, ob A
   schon fern steht (ob der Fehler A mit zurückrollt, ist ebenfalls nicht
   gemessen); steht A schon da, entfällt dieser Push. Der Trockenlauf nennt
   dann genau die Versionen, die noch fehlen.
3. **Erst dann der Merge.** Bis zum Deploy beschriftet ein Gerät mit
   altem Stand eine Pauschale als „Trinkgeld“; das ist kosmetisch.

**Monatsabrechnung mit Pfand (Spez 3.80): Reihenfolge für diesen Merge.**
**Erledigt, live seit v1.8.0 (08.12.2026).** Der Ablauf bleibt als Muster
stehen. Der Merge ändert `monatsbericht.ts` und `mailinhalt.ts`, und die
Migration `20261208110000_monatsbericht_pfand.sql` lässt `monatsabschluss_buchen`
Berichte der Fassung 5 schreiben (Pfand, Leergut, „Bezahlt“ und „Bezahlt aus“
je Einkauf, `einkaeufe_summen`, `entnahmen_einkauf_cent`). Die Liste der
geteilten Module bleibt bei sieben: `BEZAHLQUELLE_NAME` steht jetzt in
`monatsbericht.ts`, `src/lib/bezahlquelle.ts` reicht es nur weiter. **Hier gibt
es nur den leisen Fall, und der ist gefährlich:** Ein alter Stand von
`mail-versand` liest einen Bericht der Fassung 5 ohne Fehler wie Fassung 4 und
setzt die alte Tabelle mit drei Spalten, ohne Pfand, Leergut, „Bezahlt“, die
Sätze darunter und die Zeile „Für Einkäufe aus dem Tresor bezahlt“. Diese Mail
zählt nicht als Fehlversuch, und „Erneut versuchen“ holt sie nicht zurück; der
Bericht in der App ist richtig, nur das PDF nicht. Der neue Stand liest
Fassung 1 bis 4 unverändert, er passt also schon vor der Migration. Deshalb,
in prod nur auf ausdrückliches Wort des Projektinhabers:

1. **`mail-versand` nach dev deployen**, **aus dem Checkout des Branches
   `feat/monatsabrechnung-pfand`** (Worktree oder Hauptordner, nie `main`):
   Der Deploy bündelt `src/lib/` so, wie es im Arbeitsbaum liegt, auch nicht
   Committetes, und ein Checkout auf `main` schickte still den alten Stand.
   Vorher `git pull --ff-only` auf `main`, den Branch darauf rebasen, sauberer
   Baum, `deno check` und `deno test` mit
   `--frozen --config supabase/functions/mail-versand/deno.json` grün. Dann wie
   in Schritt 2 oben, aus der Wurzel dieses Checkouts und mit dev als Ziel:

   ```sh
   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
   npx supabase@latest functions deploy mail-versand --use-api --remote=swgzdjwxedstqaednphx --yes
   ```

   Ein Worktree hat kein eigenes `ae_localdocs`: Dort muss `ae_localdocs` ein
   Verweis auf den Ordner im Hauptordner sein, sonst findet `cat` den Token
   nicht. `.gitignore` nennt nur den Ordner (`ae_localdocs/`), und ein Verweis
   ist für Git eine Datei; damit er in keinen Commit gerät und der Baum sauber
   bleibt, gehört `ae_localdocs` (ohne Schrägstrich) in die Datei
   `.git/info/exclude` des Hauptordners; sie gilt für alle Worktrees.

   **Stand prüfen:** Die Gegenprobe aus Schritt 2 (`401 0` bei `POST`) zeigt
   nur, dass die Funktion antwortet, nicht welcher Stand läuft. Den Inhalt
   zeigt
   `GET https://api.supabase.com/v1/projects/<ref>/functions/mail-versand/body`
   mit `Accept: multipart/form-data`, wie unter „Kassenzettel mit KI lesen“
   für `kassenzettel-lesen` beschrieben; `monatsbericht.ts` und
   `mailinhalt.ts` darin müssen dem Checkout gleichen. Für `mail-versand`
   gemessen am 08.12.2026 in dev (Version 18): Ohne eigenen `Accept`-Kopf
   liefert der Endpunkt das Bündel als ESZIP 2.3 (`application/octet-stream`,
   rund 32 MB), mit dem Quelltext der Module. Den Stand belegt eine Suche nach
   Wörtern, die nur der neue Stand kennt, etwa `einkaeufeAbFassung5` oder
   „Summe Warenwert“. `grep -c` gab auf der Binärdatei keine verwertbare
   Ausgabe; eine Bytesuche (in Python `daten.count(wort.encode())`) zählt
   verlässlich. Den Token liest das Skript aus der Datei, nie im Befehl. In dev war
   die Migration am 08.12.2026 schon vor der Funktion eingespielt. Bis zum
   Deploy am selben Tag durfte deshalb in dev kein Monat erzeugt werden;
   seither gilt das nicht mehr.
2. **Dasselbe nach prod** (`--remote=cvyvclvxoiozyskdlgxg`), nur mit dem Wort
   des Projektinhabers, aus demselben Stand und mit derselben Prüfung.
3. **`db push` nach prod** nach „Eine Etappe nach prod bringen“, mit der
   Version `20261208110000`; vorher der Workflow „Datenbanktests“. Die
   Signatur von `monatsabschluss_buchen` bleibt, die Funktion wird per
   `create or replace` ersetzt.
4. **Sofort danach der Merge.** Bis zum Deploy zeigt ein Tab mit altem
   Stand einen neu erzeugten Monat wie Fassung 4, mit drei Spalten und ohne
   die neuen Zeilen; falsch ist dabei nichts, und nach dem Neuladen steht die
   neue Ansicht da.

**Warum diese Reihenfolge:** Erst die Funktion, dann die Datenbank. Jede
Monatsabrechnung, die nach dem Push mit altem `mail-versand` entsteht, geht mit
einem PDF hinaus, das die neuen Zahlen still weglässt, und niemand holt es
zurück; umgekehrt liest die neue Funktion die alten Fassungen unverändert.
Ändert sich `monatsbericht.ts` oder `mailinhalt.ts` nach dem Deploy noch, etwa
im Review, wird in dev und prod erneut deployt. Hat ein anderer Merge auf
`main` ein geteiltes Modul geändert, wird erst rebaset und dann deployt.
`kassenzettel-lesen` bleibt, wie sie ist.

**Testmails vorher ankündigen.** Ein Testmonat in dev schickt Mails an die
Adressen der Positivliste, also in echte Postfächer. Dazu kommen
SK104 (nur vergangene Monate), SK130 (wartende Abrechnungen) und bei einem
schon erzeugten Stand die Pflicht zur Begründung.

#### Rücksetzung per Mail (Spez 3.66)

Wer sein Passwort vergessen hat, holt sich den Code selbst per Mail. Dafür
reiht der Send-E-Mail-Hook eine Mail in den Postausgang aus „Mails aus der
App“ ein; verschickt wird über `mail-versand`. **Ohne eingerichtetes Postfach
geht keine dieser Mails hinaus,** und der Admin-Weg (Code ansehen und
vorlesen) bleibt der einzige.

**Reihenfolge je Projekt.** In prod nur auf ausdrückliches Wort des
Projektinhabers und vollständig **vor** dem Merge:

1. **Migrationen** `20261202100000_ruecksetzung_mail_ausgang.sql`,
   `20261202100100_ruecksetzung_hook.sql` und
   `20261202100200_ruecksetzung_verwaltung.sql`, in zwei Ausflügen nach dem
   Muster aus „Mails aus der App“ (Ausflug A, dann B), mit diesen drei
   Versionen an Stelle der dortigen.
2. **`mail-versand` neu deployen** (Schritt 2 aus „Mails aus der App“).
   `src/lib/mailinhalt.ts` und `private.mail_daten` haben sich geändert; eine
   ältere Funktion kennt die fünf neuen Mailarten nicht, und ihre Mails
   scheitern mit „Die Daten dieser Mail passen nicht zur Versandfunktion.“
3. **Auth-Einstellung setzen und gegenlesen:**

   ```sh
   node scripts/auth-konfig.mjs prod --setzen   # setzt rate_limit_email_sent auf 100
   node scripts/auth-konfig.mjs prod            # nur lesen; muss mit 0 enden
   ```

   Der Hook selbst bleibt, wie er ist; die URI hat sich nicht geändert.
4. **Erst dann der Merge.** Er bringt die Seite „Passwort neu setzen“ mit
   „Code per Mail schicken“, die Seite `/adresse-bestaetigen`, die
   Pflichtadresse und „Bestätigung schicken“ in der Nutzerverwaltung.

**Altkonten nachtragen.** Bestehende Konten haben keine oder eine
unbestätigte Kontaktadresse und bekommen deshalb keinen Code per Mail. Je
Person, als Admin unter „Nutzer“:

1. Fehlt die Adresse („keine Adresse“): „Bearbeiten“, die Adresse eintragen,
   speichern. Ein Admin trägt sie bei einem anderen Admin ein; das eigene
   Konto ändert niemand selbst (SK107).
2. Steht „nicht bestätigt“: „Bestätigung schicken“. Die Person öffnet den
   Link in der Mail („Bitte bestätige deine Adresse“), meldet sich an, falls
   nötig, und tippt auf „Bestätigen“. Danach steht in der Liste „bestätigt“.
3. Ein Konto ohne Passwort (nie angemeldet) bekommt keine Bestätigung
   (SK152). Bei der Rolle Benutzer hilft „Passwort zurücksetzen“: Der
   Startcode geht per Mail, und sein Einlösen bestätigt die Adresse.

Den Stand liest diese Abfrage, nur lesend und ohne Adressen:

```sh
npx supabase@latest db query --remote=<ref> --read-only -o json "select p.rolle, count(*) filter (where p.email is null) as ohne_adresse, count(*) filter (where p.email is not null and p.email_bestaetigt_am is null) as unbestaetigt, count(*) filter (where p.email_bestaetigt_am is not null) as bestaetigt from public.nutzer_profil p where p.aktiv and p.auth_user_id is not null group by p.rolle order by p.rolle"
```

**Captcha, als Reserve** (nicht gebaut, nicht gemessen). Gedacht für den
Fall, dass jemand `/recover` oder das Einlösen der Codes in großem Stil
durchprobiert (Entwurf, Abschnitt 7). Die Schritte, falls es nötig wird:

1. Bei hCaptcha oder Cloudflare Turnstile ein Konto für die Domain der App
   anlegen; Site-Key und Secret notieren (das Secret in `ae_localdocs/`, nie
   ins Repository).
2. In Supabase die Auth-Einstellungen `security_captcha_enabled` (`true`),
   `security_captcha_provider` (`hcaptcha` oder `turnstile`) und
   `security_captcha_secret` setzen, per `PATCH
   /v1/projects/<ref>/config/auth` mit `fetch` wie in
   `scripts/auth-konfig.mjs` oder im Dashboard; nie mit dem Secret in einem
   Shell-Kommando.
3. Im Frontend das Captcha-Widget einbauen und sein Token mitgeben:
   `resetPasswordForEmail(…, { captchaToken })` auf „Passwort neu setzen“ und
   `verifyOtp({ …, options: { captchaToken } })` beim Einlösen. Nach der
   Doku von Supabase verlangt die Einstellung das Token auch bei der
   Anmeldung (`signInWithPassword`); das gehört vor dem Einschalten
   nachgemessen.
4. Die CSP um die Adressen des Anbieters erweitern (Skript und Frame), sonst
   blockiert der Browser das Widget lautlos. Seit 16.12.2026 allein in
   `deploy/nginx.conf`, danach auf dem Server einspielen (siehe Abschnitt 1.2).
5. Erst Frontend ausliefern, dann die Einstellung einschalten. Andersherum
   scheitert jede Anforderung bis zum Deploy.

#### Kassenzettel mit KI lesen (Spez 3.41)

**Stand 30.11.2026, 18:30: In prod eingeschaltet und bewährt.** Dort sind
alle Schritte durchgespielt (PR #115, main `d0d7802`), jeder auf
ausdrückliches Wort des Projektinhabers: Secret um 08:45, Ausgabenlimit 20 $
im Monat, Schalter an um 08:47. Die ersten echten Lesungen in prod (09:07 und
11:17, auch von einem iPhone) stehen in der Nutzungstabelle je mit `ergebnis
ok`, `claude-sonnet-5-5`, 5887 Eingabe- und 413 Ausgabe-Tokens und 3,8 bis
3,9 s; laut Projektinhaber kam der Zettel richtig an. Die Werte der übrigen
Schritte stehen bei den Schritten. In dev ist das Secret gesetzt und der
Schalter nach der Probe wieder aus. Entschieden am selben Tag: Der Satz am
Knopf nennt den Anbieter nicht, die Grenzen bleiben 15 und 200
(Spezifikation, Abschnitt 9, Punkt 9).

**Was mitreist und was nicht.** Die Migration
`20261201100000_kassenzettel_ki.sql` bringt die Tabellen
`kassenzettel_ki_einstellung` (genau eine Zeile, Schalter `aktiv` auf `false`,
Grenzen 15 je Person und Tag und 200 im Monat) und `kassenzettel_ki_nutzung`
sowie die Funktionen `kassenzettel_ki_verfuegbar`, `kassenzettel_ki_beginnen`
und `kassenzettel_ki_abschliessen`. **Weder mit `db push` noch mit dem Merge**
reisen die Edge Function `kassenzettel-lesen` und ihre Secrets
`ANTHROPIC_API_KEY` und (optional) `KI_MODELL`. Fehlt etwas davon oder steht
der Schalter aus, liest die Anwendung wie bisher auf dem Gerät; kaputt geht
dabei nichts.

**Die Funktion neu deployen, wenn sich ihre Grundlage ändert.** Sie bündelt
`src/lib/kassenzettelki.ts` im Stand ihres Deploys. **Ändert ein Merge diese
Datei, wird `kassenzettel-lesen` vor dem Merge in dev und prod neu deployt
(Schritt 2).** Sonst prüfen Browser und Funktion gegen verschiedene Fassungen
des Vertrags, und Lesungen scheitern am Browser oder an der Funktion; die
Anwendung fällt dann auf das Gerät zurück („Der KI-Dienst hat nicht
geantwortet. …“), aber jeder dieser Aufrufe zählt gegen die Grenzen und
kostet.

**Reihenfolge je Projekt.** In prod nur auf ausdrückliches Wort des
Projektinhabers, Schritte 1 bis 4 vollständig **vor** dem Merge:

1. **Migration**, vorher `npm run test:db` in dev (Abschnitt „Der Workflow
   Datenbanktests“; die Prüfdatei ist `supabase/tests/370_kassenzettel_ki.sql`).
   Nach prod in zwei Ausflügen wie unter „Mails aus der App“, Schritt 1,
   mit der einen Version `20261201100000` statt der drei, im Prüfskript also
   `node .claude/skills/prod-ausrollen/migrationsliste.mjs vor ae_localdocs/migrationsliste-prod.txt 20261201100000`.
   Statt der dortigen Zählung nach dem Push:

   ```sh
   npx supabase@latest db query --remote=<ref> --read-only -o json "select (select count(*) from supabase_migrations.schema_migrations where version = '20261201100000') as neu, (select count(*) from public.kassenzettel_ki_einstellung) as einstellung, (select bool_or(aktiv) from public.kassenzettel_ki_einstellung) as aktiv, (select count(*) from public.kassenzettel_ki_nutzung) as nutzung"
   ```

   Erwartet (gemessen in prod am 30.11.2026): `neu 1`, `einstellung 1`,
   `aktiv false`, `nutzung 0`. Dann die Rechte lesend nachmessen:

   ```sh
   npx supabase@latest db query --remote=<ref> --read-only -o json "select p.proname, p.prosecdef, p.proconfig::text as config, p.proacl::text as acl from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'kassenzettel_ki_%' order by 1"
   ```

   Erwartet: drei Zeilen, seit `20261201110000_kassenzettel_ki_stand.sql`
   (Spezifikation 3.46) vier, jede mit `prosecdef` `true` und leerem
   `search_path` in `config`; in `acl` bei `kassenzettel_ki_verfuegbar`,
   `kassenzettel_ki_beginnen` und `kassenzettel_ki_stand` außer dem Eigentümer nur `authenticated=X`
   (kein `service_role`), bei `kassenzettel_ki_abschliessen` nur
   `service_role=X`; genau so gemessen in prod am 30.11.2026, dazu
   `db:abbild` dev gegen prod nur mit dem erwarteten Unterschied
   `erweiterung pgtap`. Steht bei einer `anon` oder ein nacktes `=X`
   (`PUBLIC`), nicht weitermachen. Die Rechte von `service_role` auf den
   beiden Tabellen sichert `370_kassenzettel_ki.sql` zu; das Abbild zeigt
   `service_role` nicht.

2. **Funktion deployen.** Ohne Verknüpfung, das Ziel steht im Befehl:

   ```sh
   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
   npx supabase@latest functions deploy kassenzettel-lesen --use-api --remote=<ref> --yes
   ```

   Die JWT-Prüfung des Gateways bleibt **an**: `verify_jwt = true` unter
   `[functions.kassenzettel-lesen]` in `supabase/config.toml`, nie
   `--no-verify-jwt`. Gegenprobe ohne Anmeldung und ohne Rumpf:

   ```sh
   curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://<ref>.supabase.co/functions/v1/kassenzettel-lesen
   ```

   Erwartet ist die Ablehnung des Gateways, `401` (gemessen in dev am
   30.11.2026, ebenso `204` für den CORS-Vorflug). Kommt bei diesem Aufruf
   **ohne** Kopf `Authorization` `400`, `403`, `503` oder `502`, hat die
   Anfrage die Funktion erreicht, die JWT-Prüfung ist also aus: Schalter aus
   (unten, „Rücknahme“), `config.toml` prüfen und neu deployen. Achtung: Mit
   dem öffentlichen Schlüssel (`sb_publishable_…`) als Bearer kommt eine
   Anfrage auch bei eingeschalteter Prüfung bis in die Funktion (gemessen:
   ohne Secret `503 {"fehler":"nicht_eingerichtet"}`). Das ist kein Fehler:
   Der Guard ist `kassenzettel_ki_beginnen`, und die lehnt die Rolle `anon`
   mit 42501 ab, bevor etwas reserviert oder gerufen wird.

3. **Secrets setzen, dann ohne `--setzen` gegenlesen:**

   ```sh
   test -s ae_localdocs/anthropic-key && echo vorhanden   # nie den Inhalt ansehen
   node scripts/ki-konfig.mjs <dev|prod> --setzen
   node scripts/ki-konfig.mjs <dev|prod>                  # nur lesen
   ```

   Die Schlüsseldatei legt der Projektinhaber selbst in seinem Terminal an
   (etwa `pbpaste > ae_localdocs/anthropic-key`, Modus 600; von Git
   ignoriert). **Nie** `export ANTHROPIC_API_KEY=…` in einer Sitzung mit
   Claude: Das Kommando stünde im Gesprächsverlauf. **Nie**
   `supabase secrets set NAME=WERT`: Der Wert stünde in `argv`. Das Skript
   schickt die Secrets per Management-API und gibt nur Namen und Zustand aus,
   nie Werte; seine Rückgabewerte stehen in seinem Kopf. `KI_MODELL` braucht
   es nur, wenn ein anderes Modell als `claude-sonnet-5-5` gelten soll (die
   Sparoption ist `claude-haiku-5-5`).

   Gemessen in dev am 30.11.2026: `--setzen` endet mit „Die Funktion hat ihren
   Schlüssel.“ und Exit 0, das Gegenlesen zeigt `ANTHROPIC_API_KEY gesetzt`
   und `KI_MODELL fehlt (Vorgabe claude-sonnet-5-5)`. Gegenprobe ohne Kosten:
   Mit dem öffentlichen Schlüssel als Bearer und einem JPEG-Kopf als Rumpf
   antwortet die Funktion danach `403 {"fehler":"berechtigung"}` statt
   `503 nicht_eingerichtet`. Sie hat den Schlüssel also, und
   `kassenzettel_ki_beginnen` hat die Rolle `anon` abgewiesen, bevor etwas
   reserviert oder gerufen wurde.

   **Welcher Stand der Funktion deployt ist,** lässt sich ohne Verknüpfung
   nachmessen: `GET https://api.supabase.com/v1/projects/<ref>/functions/kassenzettel-lesen/body`
   mit Kopf `Accept: multipart/form-data` liefert jede gebündelte Datei unter
   ihrem Pfad (`source/src/lib/kassenzettelki.ts` und die fünf Dateien der
   Funktion); jede lässt sich mit dem Stand auf `main` vergleichen.
   `supabase functions download` taugt dafür nicht: Es verweigert die Datei
   aus `src/` als Pfad außerhalb von `supabase/functions` (gemessen am
   30.11.2026, CLI 3.x). In dev waren am 30.11.2026 alle sechs Dateien gleich
   `main`.

4. **Ausgabenlimit beim Anbieter.** In der Konsole von Anthropic ein
   monatliches Ausgabenlimit für das Konto setzen. **Gesetzt sind 20 $ im
   Monat** (vom Projektinhaber am 30.11.2026).

   Gemessen am 30.11.2026 in dev: Ein Bon mit Sonnet brauchte 5327 Eingabe-
   und 500 Ausgabe-Tokens; nach der Preisliste vom 03.11.2026 (2 $ je Million
   Eingabe-, 10 $ je Million Ausgabe-Tokens) sind das etwa 0,016 $, bei 30 Bons
   im Monat rund 0,50 $. Mit Haiku (0,10 $ und 0,50 $ je Million) wäre derselbe
   Bon etwa 0,001 $.

   **Welche Sperre zuerst greift:** Die Monatsgrenze der Datenbank (200
   Aufrufe) liegt bei diesem Preis bei etwa 3,20 $, das Limit von 20 $ erst bei
   rund 1250 Aufrufen. Im Alltag stoppt also die Datenbank. Das Limit ist die
   Notbremse für das, was die Datenbank nicht sieht: einen abhandengekommenen
   Schlüssel, der außerhalb der Anwendung benutzt wird, oder Grenzen, die zu
   hoch gesetzt sind. Wer die Monatsgrenze anhebt, rechnet mit dem Preis je Bon
   nach, ob das Limit noch darüber liegt. Konto, Schlüssel und Limit legt der
   Projektinhaber an; der Weg in der Konsole ist hier nicht nachgemessen.

5. **Dann der Merge.** Er bringt die Oberfläche und den neuen Absatz der
   Hilfe. Der Schalter steht noch aus; am Bildschirm ändert sich bis Schritt 6
   sonst nichts.

6. **Einschalten, zuerst in dev.** Nur per SQL, schreibend, mit
   ausdrücklicher Referenz; in prod nur auf ausdrückliches Wort:

   ```sh
   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
   npx supabase@latest db query --remote=<ref> --yes -o json "update public.kassenzettel_ki_einstellung set aktiv = true returning aktiv, tageslimit_je_nutzer, monatslimit_anfragen"
   ```

   Gemessen in dev am 30.11.2026: `aktiv true`, `tageslimit_je_nutzer 15`,
   `monatslimit_anfragen 200`.

   Die Grenzen ändert dieselbe Zeile, etwa
   `set tageslimit_je_nutzer = 15, monatslimit_anfragen = 200`; null oder
   weniger lehnt die Tabelle ab. Ein RPC und eine Oberfläche dafür gibt es
   absichtlich nicht.

7. **Probe, nur in dev** (keine verändernden Tests gegen Produktion; dort ist
   die erste Lesung eine echte mit einem echten Einkauf). Als Verwalter
   „Einkauf erfassen“ neu laden: Unter den Knöpfen „Scannen“ und „Foto“
   steht „Den Kassenzettel flach
   hinlegen und gerade, hell und formatfüllend fotografieren. Das Foto wird
   zum Lesen an einen KI-Dienst geschickt.“ Einen echten Kassenzettel
   fotografieren: Es steht „Der Kassenzettel wird gelesen …“ ohne Prozent,
   danach „Kassenzettel prüfen“; nichts übernehmen, „Verwerfen“. Dann lesend:

   ```sh
   npx supabase@latest db query --remote=<ref> --read-only -o json "select begonnen_am, abgeschlossen_am, modell, eingabe_tokens, ausgabe_tokens, ergebnis from public.kassenzettel_ki_nutzung order by begonnen_am desc limit 5"
   ```

   Erwartet eine neue Zeile mit `ergebnis` `ok`, dem Modell und
   Tokenzahlen; der Aufruf erscheint auch in der Konsole des Anbieters.
   Bleibt `ergebnis` leer, hat die Funktion nicht abgeschlossen: ihr
   Protokoll im Dashboard lesen (es nennt Code, Status, Dauer und
   Tokenzahlen, nie Inhalte). Gegenprobe: Schalter aus, Seite neu laden, der
   Satz endet wieder auf „Das Foto bleibt auf diesem Gerät.“

   **Die Prüfansicht allein beweist nichts:** Bei jedem Fehler liest die
   Anwendung still auf dem Gerät weiter und zeigt danach ebenfalls
   „Kassenzettel prüfen“. Beleg ist nur die Zeile mit `ok`.

   Gemessen in dev am 30.11.2026, 08:18, mit dem Bon vom Getränkehaus
   Friesack (Konto des Projektinhabers, von ihm selbst angemeldet, Seite
   `/verwaltung/einkauf/neu` lokal gegen dev): „Der Kassenzettel wird gelesen
   …“ ohne Prozent, nach wenigen Sekunden „Kassenzettel prüfen“ mit erkanntem
   Geschäft, Datum 27.11.2026, einer Ware (2 × 1,55 €) mit Pfand
   (2 × 0,08 €) daran und „Kassenzettel: 3,26 € · Gelesen: 3,26 € · Stimmt
   genau“; verworfen, nichts gespeichert. Die Nutzungszeile:
   `ergebnis ok`, `modell claude-sonnet-5-5`, `eingabe_tokens 5327`,
   `ausgabe_tokens 500`, 3,8 s von `begonnen_am` bis `abgeschlossen_am`.
   Danach Schalter aus; die Gegenprobe zeigte wieder „Das Foto bleibt …“.

**Rücknahme.** Der Schalter wirkt sofort und ohne Deploy:

```sh
npx supabase@latest db query --remote=<ref> --yes -o json "update public.kassenzettel_ki_einstellung set aktiv = false returning aktiv"
```

Eine neu geladene Seite liest danach auf dem Gerät; eine schon offene, die
per KI lesen will, bekommt `nicht_aktiv` und fällt auf das Gerät zurück.
**Könnte der Schlüssel abhandengekommen sein,** ihn zuerst in der Konsole des
Anbieters widerrufen (das wirkt überall), dann das Secret `ANTHROPIC_API_KEY`
entfernen, im Dashboard bei den Secrets der Edge Functions (dieser Weg ist
nicht nachgemessen; `scripts/ki-konfig.mjs` liest und setzt nur, es löscht
keine Secrets). Ohne Secret antwortet die Funktion `nicht_eingerichtet`, bevor
sie etwas reserviert.

**Den Verbrauch lesen** (nur lesend, mit ausdrücklicher Referenz):

```sh
npx supabase@latest db query --remote=<ref> --read-only -o json "select ergebnis, count(*) as aufrufe, sum(eingabe_tokens) as eingabe, sum(ausgabe_tokens) as ausgabe from public.kassenzettel_ki_nutzung where begonnen_am >= date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' group by ergebnis"
```

Jede Zeile zählt gegen die Grenzen, gleich welches Ergebnis: Auch ein
gescheiterter Aufruf hat Geld gekostet. Zeilen werden nicht gelöscht. Die
Person steht in `nutzer_id`; die Abfrage oben lässt sie weg.

`supabase db diff` **nicht** verwenden — es braucht eine Shadow-Datenbank und
damit Docker. Migrationen werden von Hand geschrieben.

#### Migrationen mit `db push` — der Weg seit dem 03.09.2026

**Der Token ist da.** In `ae_localdocs/superbase-token` liegt ein Personal
Access Token (`sbp_…`), und damit laeuft der bequeme Weg. So geht es nach dev:

```sh
export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
npx supabase@latest link --project-ref swgzdjwxedstqaednphx </dev/null   # einmalig je Checkout, dev
npx supabase@latest db push --remote --dry-run </dev/null                # erst sehen, was liefe
npx supabase@latest db push --remote --yes </dev/null
```

`--remote` meint das verknüpfte Projekt; ohne die Angabe zielt `db push` auf
einen lokalen Stack, den es hier nicht gibt. Ohne `--yes` bricht der echte Lauf
im Agentenmodus ab. Die Zeile `Target: …` muss dev nennen. `npm run db:push`
nicht verwenden: Das Skript ruft noch `--linked` ohne `--yes` auf. Nach prod
geht es nur nach „Eine Etappe nach prod bringen“.

Ein **Datenbankpasswort wird nicht gebraucht**: Die CLI legt sich ueber die
Management-API eine temporaere Login-Rolle an — man sieht es an der Zeile
`Initialising login role...`. Sie laeuft als `postgres`.

Damit ist auch die Versionsfrage erledigt, wegen der `apply_migration` verboten
ist: `db push` traegt den Zeitstempel aus dem DATEINAMEN ein. `migration list
--linked` zeigt lokale und ferne Version nebeneinander und muss deckungsgleich
sein.

Für Migrationen und Tests braucht niemand `psql`. Wer es doch braucht
(Sicherung, Wiederherstellung), nimmt den **Session-Pooler auf Port 5432** mit
dem Benutzer `postgres.<ref>` (Abschnitte 1.3 und 5); das Passwort für prod
steht in `ae_localdocs/prod-db-zugang`. Nicht gehen:

- der direkte Host `db.<ref>.supabase.co`: im kostenlosen Tarif nur über IPv6
  erreichbar;
- Port **6543** für `pg_dump` und `psql -f`: Das ist der Transaktionsmodus,
  beide brauchen sitzungsweite Zustände.

Die Fehlschläge vom 03.09.2026 auf Port 5432 sind seit dem 16.09.2026
überholt.

#### Datenbanktests

`supabase test db` scheidet aus (Docker). Stattdessen `npm run test:db` — der
Laeufer in `scripts/db-test.mjs` fuehrt jede Datei aus `supabase/tests/` ueber
`supabase db query --linked` aus und wertet die TAP-Ausgabe aus. Die Form der
Testdateien und die Rollensimulation stehen in `supabase/tests/README.md`.

Der Läufer verlangt von der CLI ausdrücklich JSON (`--output-format json`).
Ohne diese Angabe gibt sie eine Texttabelle aus, sobald sie an der Umgebung
keinen KI-Agenten erkennt — auf einem normalen Terminal also immer, und im
Workflow. So endete der erste Lauf des Workflows am 04.09.2026 mit „Die
Datenbank ist nicht erreichbar", während sie längst geantwortet hatte. Die
beiden Antwortformen, die trotzdem bleiben, beschreibt `scripts/db-query.mjs`.

`pgtap` ist in **dev** installiert, als einmaliger Handgriff und ausdruecklich
nicht als Migration (in prod hat es nichts zu suchen):

```sql
create extension if not exists pgtap with schema extensions;
```

#### Eine Migration in dev korrigieren, solange die Etappe nicht auf `main` ist

Solange ein Etappenzweig noch nicht auf `main` liegt, gilt dev als **Kladde**:
Eine fehlerhafte Migration wird geaendert und neu eingespielt, statt eine
Korrekturmigration danebenzulegen. Sonst tragen die ersten Migrationen einer
Etappe dauerhaft die Irrwege ihrer Entstehung.

Der Ablauf, in dieser Reihenfolge:

1. Die Migrationsdatei aendern.
2. Die von ihr angelegten Objekte droppen — Tabellen mit `cascade`, dann Typen,
   dann Funktionen.
3. `delete from supabase_migrations.schema_migrations where version = '…';`
4. Neu einspielen, mit dev verknüpft (`cat supabase/.temp/project-ref` zeigt
   `swgzdjwxedstqaednphx`), erst mit `--dry-run`, dann echt:

   ```sh
   export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
   npx supabase@latest db push --remote --dry-run </dev/null
   npx supabase@latest db push --remote --yes </dev/null
   ```

5. `npm run test:db`

Schritt 2 und 3 gehoeren in **eine** Transaktion und in eine eigene Datei im
Notizordner, nicht in `supabase/migrations/`. Nur Schritt 1 wird eingecheckt.

**Schritt 4 braucht `--include-all`, sobald die korrigierte Migration nicht die
jüngste ist.** Liegen neuere Versionen bereits in dev, weigert sich
`db push` mit `LegacyDbPushMissingRemoteError` („Found local migration
files to be inserted before the last migration on remote database") — eine
ältere Version nachträglich einzuschieben soll niemand versehentlich tun. Dann:

```sh
npx supabase@latest db push --remote --include-all --dry-run </dev/null
npx supabase@latest db push --remote --include-all --yes </dev/null
```

Beide Ausgaben nennen die einzuspielenden Versionen — die abgelehnte in ihrer
`suggestion`, die durchgelaufene als `Applying migration …` und in der Liste
`migrations` des JSON. Genau das ist der Prüfpunkt: **Es darf genau eine
Version sein**, nämlich die eben zurückgesetzte. Stehen dort mehrere, ist in
Schritt 3 eine Versionszeile zu viel gelöscht worden, und der Lauf spielte
fremde Migrationen mit ein.

**Ab dem Merge auf `main` gilt das nicht mehr.** Dann ist die Regel wieder:
nie aendern, neue Datei. Wer eine bereits in prod ausgerollte Migration
umschreibt, hat zwei Umgebungen, die sich unterschiedlich verhalten und deren
Unterschied nirgends steht.

Wenn eine Aenderung an einer fruehen Migration alle spaeteren mitreissen wuerde
— etwa eine neue Bedingung an einer Tabelle, auf die zehn Fremdschluessel
zeigen —, ist der gleichwertige Weg zulaessig: Die Bedingung steht **inline in
der Migrationsdatei** (so bekommt sie jede neue Umgebung), und dev bekommt
dasselbe einmalig per `alter table` nachgereicht. Das Ergebnis ist identisch;
ein pgTAP-Test haelt beide Wege zusammen.

#### Eine Etappe nach prod bringen

**Der Merge auf `main` deployt die Oberflaeche, nicht die Datenbank.** Coolify
baut aus dem Repository (seit 16.12.2026, vorher Netlify); `supabase db push`
laeuft in keinem Automatismus. Die
Migrationen muessen deshalb **vor** dem Merge nach prod, nicht danach — sonst
laedt eine Oberflaeche, die Tabellen erwartet, die es dort nicht gibt.

**Mit Claude: der Skill `prod-ausrollen`** (`.claude/skills/prod-ausrollen/SKILL.md`,
seit 08.12.2026) führt den ganzen Weg von der Vorprüfung über Edge Function,
beide Ausflüge und den Strukturabgleich bis zu Merge und `live:messen`. Seine
Helfer prüfen, verknüpfen (mit `trap` zurück nach dev) und messen; Einspielen,
Deployen und Mergen stehen wörtlich in seinen Blöcken und laufen erst nach dem
Wort des Projektinhabers. Sein `migrationsliste.mjs` prüft auch die Blöcke
hier: `vor` vor dem Einspielen, `nach` für den Zustand danach. Weichen die
Blöcke hier von denen des Skills ab, gelten die des Skills.

**Seit CLI 3.x (Stand 28.11.2026) in zwei Ausflügen, jeder ein Aufruf mit
`trap`.** `db push` verlangt `--remote` (ohne Wert das verknüpfte Projekt; ohne
die Angabe zielt es auf einen lokalen Stack) und für den echten Lauf `--yes`.
Ein `trap` schützt nur die Shell, in der er gesetzt ist; deshalb liegt jeder
Ausflug ganz in einem `bash … <<'EOF'`. Ausflug A sieht nur an, dann wird
gelesen; Ausflug B spielt ein. `<versionen>` sind die neuen Migrationsversionen
der Etappe, mit Leerzeichen getrennt; das Prüfskript nimmt beliebig viele.

```sh
# Ausflug A: nur ansehen
bash -euo pipefail <<'EOF'
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
[ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1
trap 'npx supabase@latest link --project-ref swgzdjwxedstqaednphx </dev/null >/dev/null 2>&1; echo "trap: $(cat supabase/.temp/project-ref)"' EXIT
npx supabase@latest link --project-ref cvyvclvxoiozyskdlgxg </dev/null
[ "$(cat supabase/.temp/project-ref)" = "cvyvclvxoiozyskdlgxg" ] || exit 1
npx supabase@latest db push --remote --dry-run </dev/null
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
node .claude/skills/prod-ausrollen/migrationsliste.mjs vor ae_localdocs/migrationsliste-prod.txt <versionen>
EOF

# Ausflug B: einspielen, erst wenn A stimmt
bash -euo pipefail <<'EOF'
export SUPABASE_ACCESS_TOKEN="$(cat ae_localdocs/superbase-token)"
[ -n "$SUPABASE_ACCESS_TOKEN" ] || exit 1
trap 'npx supabase@latest link --project-ref swgzdjwxedstqaednphx </dev/null >/dev/null 2>&1; echo "trap: $(cat supabase/.temp/project-ref)"' EXIT
npx supabase@latest link --project-ref cvyvclvxoiozyskdlgxg </dev/null
[ "$(cat supabase/.temp/project-ref)" = "cvyvclvxoiozyskdlgxg" ] || exit 1
npx supabase@latest migration list --linked </dev/null > ae_localdocs/migrationsliste-prod.txt
node .claude/skills/prod-ausrollen/migrationsliste.mjs vor ae_localdocs/migrationsliste-prod.txt <versionen>
npx supabase@latest db push --remote --yes </dev/null
npm run --silent db:abbild > ae_localdocs/abbild-prod.txt
[ "$(wc -l < ae_localdocs/abbild-prod.txt)" -gt 1000 ] || { echo "Abbild zu kurz, Token fehlt?"; exit 1; }
EOF
```

Abbruch, wenn der Trockenlauf nicht `"project_ref":"cvyvclvxoiozyskdlgxg"` und
genau die erwarteten Versionen nennt, wenn das Prüfskript nicht `ok vor dem
Einspielen` meldet (eine ferne Version ohne Datei oder `local != remote` heißt:
nicht pushen) oder wenn am Ende nicht `trap: swgzdjwxedstqaednphx` steht. Ein konkretes Beispiel
mit Zählung nach dem Push steht unter „Mails aus der App“ (1.1, Schritt 1).
`migration list` gibt je nach Umgebung JSON oder eine Tabelle aus; das Skript
liest beide Formen.

Der letzte Schritt jedes Ausflugs, der `trap`, ist kein Beiwerk: `npm run test:db` legt Daten an und rollt
sie zurueck — gegen prod waere das ein veraendernder Test gegen Produktion, den
CLAUDE.md ausschliesst. Nach jedem Ausflug nach prod wird die Verknuepfung
zurueckgestellt.

`pgtap` wird in prod **nicht** installiert.

**Festpreise je Getränk (Spez 3.54): das Altgeräte-Fenster.** **Erledigt, live
seit 01.12.2026.** Die Migrationen `20261201150000` und `20261201150100` gehen
wie immer **vor** dem Merge nach prod. Migration A entzieht `authenticated` den direkten Insert auf
`preisliste_position`. Bis zum Merge und zum Neuladen der Seite scheitert
deshalb „Hinzufügen“ auf der alten Detailseite „Festpreise: …“ mit 42501, und
die Seite zeigt „Der Vorgang wurde vom Server abgelehnt.“ Das ist laut, nicht
still, und es geht nichts verloren; Rückfall-Einträge entstehen in dieser Zeit
nicht, weil nur die neue Seite sie schreibt. Push und Merge deshalb kurz
hintereinander legen. Kein geteiltes Modul ändert sich, also **kein** Redeploy
von `mail-versand` oder `kassenzettel-lesen`. Nicht während eines Fests
deployen: `alter table … drop not null` nimmt kurz ACCESS EXCLUSIVE auf
`preisliste_position`, und jedes Kassieren liest dort.

**Pfand am Getränk und „Bezahlt aus“ (Spez 3.79): Reihenfolge für diesen
Merge.** **Erledigt, live seit v1.7.0 (08.12.2026).** Offen kann nur Punkt 4
sein. Die Migrationen `20261208100000`, `20261208100100` und
`20261208100200` ersetzen `artikel_speichern` und `wareneingang_buchen` durch
Fassungen mit neuen letzten Parametern und verlangen beim Buchen eines neuen
Einkaufs „Bezahlt aus“. Eine Seite mit altem Stand schickt den Wert nicht und
bekommt beim Speichern eines Einkaufs SK159: „Bitte wählen, ob der Einkauf aus
der Kasse oder aus dem Tresor bezahlt wurde. Fehlt die Auswahl, bitte die Seite
neu laden.“ Das ist laut, nicht still, und gebucht wird dann nichts; ein schon
gebuchter Einkauf, dessen Antwort verloren ging, kommt weiter als bereits
gebucht zurück. Die alte Getränkeseite speichert weiter: Sie schickt kein Pfand,
und NULL heißt dort „nicht anfassen“. Deshalb, in prod nur auf ausdrückliches
Wort des Projektinhabers:

1. **`db push` nach prod** nach „Eine Etappe nach prod bringen“ (oben), mit
   den Versionen `20261208100000 20261208100100 20261208100200` in einem Push.
   Nicht während eines Fests: Die `alter table … add column … add constraint`
   auf `artikel` und `wareneingang` nehmen kurz ACCESS EXCLUSIVE, und die Kasse
   liest `artikel`.
2. **Direkt danach der Merge.** Dazwischen bekommt jeder offene Tab beim
   Speichern eines Einkaufs SK159; nach dem Deploy und dem Neuladen ist
   das behoben. Einkäufe also erst nach dem Neuladen wieder erfassen.
3. **Kein Redeploy** einer Edge Function: Kein geteiltes Modul von
   `mail-versand` ändert sich, `src/lib/kassenzettelki.ts` auch nicht.
4. **Danach** trägt ein Verwalter in prod unter „Getränke“ das Pfand ein; wo in
   der Liste noch „Pfand nicht eingetragen“ steht, fehlt es. Vorschlag aus der Spezifikation (vom
   Projektinhaber korrigierbar): Bier und Alkoholfreies 0,5 l im Kasten
   0,08 € je Flasche und 1,50 € je Kasten, Schnaps, Sekt und Kaffee kein
   Pfand. Alte Einkäufe bleiben bei „Bezahlt aus“ „nicht eingetragen“;
   `wareneingang` ist unveränderlich.

#### Strukturabgleich — die Abnahme des Deployments

„Lief durch" ist beim Push nach prod nicht genug. Nachzuweisen ist, dass die
Migrationsdateien **allein** dasselbe Schema erzeugen wie das, gegen das die
Tests grün sind — in dev sind während einer Etappe Objekte gedroppt, Dateien
geändert und gelegentlich eine Bedingung gleichwertig per `alter table`
nachgereicht worden.

```sh
# vor dem Push, gegen dev:
npm run db:abbild > abbild-dev.txt
npm run db:abgleich abbild-dev.txt      # findet Objekte ohne Migration

# ... auf prod verknüpfen, db push ...

npm run db:abbild > abbild-prod.txt
diff abbild-dev.txt abbild-prod.txt
```

`db:abbild` liest nur den Systemkatalog und gibt eine sortierte, zeilenweise
vergleichbare Beschreibung aus: Relationen, Spalten, Bedingungen, Indizes,
Trigger, Policies, Funktionen (Rümpfe als `md5`), Aufzählungen, spaltenweise
Rechte, Vorgaberechte, Realtime und die Aussaat. Die Abfrage steht in
`supabase/abbild.sql` und nennt dort auch die **erwarteten** Unterschiede:

- `erweiterung pgtap` — nur in dev, mit Absicht

Das ist die ganze Liste; alles andere im `diff` ist erklärungsbedürftig, bevor
jemand kassiert. **Testkonten stehen nicht darin** — das Abbild liest den
Systemkatalog und keine Daten. Die einzige Datenzeile ist die Aussaat der
Standardpreisliste, und deren Kennung ist ein Literal in der Migration, in
beiden Umgebungen dieselbe.

#### Der Workflow „Datenbanktests"

`.github/workflows/db-tests.yml` fährt dieselbe Suite in einem frischen
Checkout und legt auf Wunsch das Strukturabbild als Artefakt ab. Auslösung
**nur von Hand** (*Actions > Datenbanktests > Run workflow*) — ausdrücklich kein
Cron und kein Trigger an Pull Requests: Das Dev-Projekt darf pausieren, und ein
Workflow, der regelmäßig aus Infrastrukturgründen rot ist, wird nach der dritten
Woche nicht mehr gelesen. Dann ist er schlimmer als keiner.

Auszulösen ist er **vor jedem Push von Migrationen nach prod** und vor jedem
Merge, der SQL berührt. Was er gegenüber dem lokalen Lauf beiträgt: einen
sauberen Checkout — er merkt, wenn eine Datei nur lokal existiert — und einen
Nachweis, den man verlinken kann.

Meldet er „Das Dev-Projekt antwortet nicht", ist es pausiert; im Dashboard
aufwecken und erneut auslösen. `npm run test:db` unterscheidet das selbst und
gibt dafür den Rückgabewert **3** zurück (0 grün, 1 Tests gescheitert, 2 Aufruf
unvollständig). Die Vorabprüfung dafür ist `supabase/erreichbar.sql`.

`db:abgleich` beantwortet die andere Frage: Steht in der Datenbank etwas, das
keine Migration angelegt hat — also hat jemand am Dashboard nachgeholfen? Er
vergleicht **Namen**, nicht Definitionen; für die Definitionen ist der `diff`
zuständig. Namen sind an ihre Tabelle gebunden — ein geliehener Name auf der
falschen Tabelle bleibt eine Abweichung —, und ein Objekt, das eine spätere
Migration wieder entfernt hat, gilt nicht mehr als angelegt. Funktionen werden
nach Name und Parameterzahl verglichen; Bezeichner werden gefaltet wie in
Postgres, quotierte Namen in Migrationen kennt das Werkzeug nicht. Trigger aus
dynamischem DDL (Migration `…_unveraenderlichkeit`) kennt er nur, weil deren
Schleife in `scripts/db-abgleich.mjs` nachgebildet ist: zwei Listen —
`ZUSAMMENGESETZT` (die Namenszusätze) und `LOOP_TABELLEN` (die Tabellen, über
die sie läuft) — und darum herum eine feste Annahme in `belegt()`, dass diese
Schleife ausschließlich **Trigger** im Schema **`public`** anlegt. Wer künftig
weiteres DDL in einer Schleife erzeugt, ergänzt deshalb nicht nur die beiden
Listen, sondern prüft auch diese Annahme: Erzeugt die neue Schleife eine andere
Objektart oder ein anderes Schema, muss `belegt()` selbst mitwachsen. Bleibt
das aus, meldet der Abgleich falschen Alarm — und schlimmer: Der echte Drift
ginge im Rauschen unter.

Die Abbild-Dateien gehören **nicht** ins Repository: Sie veralten mit jeder
Migration und wären dann eine Behauptung statt einer Messung. Gemeint sind die
gezogenen Vergleichsabbilder von dev und prod — `scripts/fixtures/abbild-dev.txt`
ist ein Testeingang mit eigener Erneuerungsregel (Kommentar in
`scripts/db-abgleich.test.mjs`) und fällt nicht darunter.

#### Der alte Weg ueber die MCP-Werkzeuge

Nur noch als Ruecklage, falls der Token einmal fehlt. Dann gilt eine Regel, und
zwar ausnahmslos:

**`apply_migration` nicht verwenden.** Es vergibt einen EIGENEN Zeitstempel als
Version. Die Fernhistorie fuehrt dann `20260902113217`, waehrend die Datei
`20260901080000_ping.sql` heisst — und ein spaeteres `db push` haelt die Datei
fuer nicht angewandt und spielt sie erneut ein. Am 02.09.2026 ist genau das
passiert, und zwar so, dass `dev` und `prod` sich nicht einmal untereinander
einig waren (`…113217` gegen `…113543`). Beide wurden von Hand auf den
Dateinamen zurueckgesetzt.

Stattdessen in drei Schritten, mit `execute_sql`:

1. Migrationsdatei unter `supabase/migrations/<zeitstempel>_<name>.sql` anlegen.
   Der Zeitstempel wird hier gewaehlt, nicht vom Werkzeug.
2. Ihren Inhalt mit `execute_sql` ausfuehren.
3. Die Historienzeile mit **derselben** Version nachtragen:

```sql
insert into supabase_migrations.schema_migrations (version, name, statements)
values ('<zeitstempel>', '<name>', array[ $mig$...$mig$ ]);
```

Damit bleibt der Dateiname die einzige Wahrheit, und `db push` ist ein
Leerlauf, sobald der Zugriffstoken da ist.

**Der bequemere Weg**, sobald jemand ihn einrichtet: Ein Personal Access Token
aus <https://supabase.com/dashboard/account/tokens> in `ae_localdocs/` legen
(der Ordner ist ignoriert) und als `SUPABASE_ACCESS_TOKEN` in die Umgebung
lesen. Dann laeuft `db push` wie oben beschrieben und der ganze Abschnitt hier
entfaellt. Das Datenbankpasswort wird dafuer NICHT gebraucht.

#### Drei Nachtraege vom 02.09.2026

**Ausfuehrung und Historienzeile gehoeren in eine Transaktion.** Das
dreischrittige Rezept oben laesst einen Zwischenzustand zu: Schema geaendert,
Historienzeile noch nicht geschrieben. Wer dann neu ansetzt, spielt die
Migration ein zweites Mal ein. Ein `do`-Block schliesst das aus und uebertraegt
den Dateiinhalt nur einmal:

```sql
do $do$
declare
  s text := $mig$<hier der vollstaendige Dateiinhalt>$mig$;
begin
  execute s;

  insert into supabase_migrations.schema_migrations (version, name, statements)
  values ('20260902150000', 'nutzer_profil', array[s]);
end
$do$;
```

Die drei Dollar-Marken muessen verschieden sein — `$$` steht bereits in jedem
Funktionsrumpf.

**Danach beweisen, dass Datei und Datenbank dasselbe sind.** Der Inhalt geht
von Hand durch das Werkzeug; ein Abschreibfehler bliebe sonst unbemerkt, bis
`db push` ihn Monate spaeter gegen prod spielt.

```sh
printf '%s' "$(cat supabase/migrations/<datei>.sql)" | md5 -q
```

gegen

```sql
select md5(rtrim(statements[1], E'\n'))
  from supabase_migrations.schema_migrations
 where version = '<zeitstempel>';
```

Beide Seiten sind um abschliessende Zeilenumbrueche bereinigt, sonst weichen
die Summen bei identischem Inhalt ab.

Die Gegenprobe funktioniert nur fuer Migrationen, die nach diesem Verfahren
eingespielt wurden. `20260901080000_ping` stammt noch aus `apply_migration` und
liegt dort als **vier** einzelne Anweisungen ohne Kommentare (428 Zeichen
gegen rund 2000 in der Datei). Das ist kein Schaden — `db push` vergleicht
allein die Version —, aber ihre Pruefsumme wird nie zur Datei passen. Nicht
danach suchen.

**`execute_sql` fuehrt eine ganze Anweisungsfolge in EINER Transaktion aus.**
Nachgemessen am 02.09.2026: Ein `drop type`, das an vierter Stelle scheiterte,
machte auch die drei vorangegangenen `drop`-Anweisungen rueckgaengig. Daraus
folgt zweierlei. Der `do`-Block oben ist nicht nur bequem, sondern tatsaechlich
atomar. Und `raise exception` ist ein sauberer Weg, eine Probe wieder
wegzuraeumen — aber sie nimmt alles mit, was im selben Aufruf davor stand. Wer
erst eine Fixture setzt und danach per Exception ein Testergebnis ausgibt, hat
die Fixture hinterher nicht mehr. Fixture und Probe gehoeren in getrennte
Aufrufe.

**Supabase verschenkt Schreibrechte auf jede neue Tabelle in `public`.**
`alter default privileges` vergibt dort `arwdDxtm` an `anon` **und** an
`authenticated` — nachgemessen in `pg_default_acl`. Jede Migration, die eine
Tabelle in `public` anlegt, braucht deshalb

```sql
revoke all on table public.<tabelle> from anon, authenticated;
```

**vor** dem gezielten Spalten-`grant`. Fehlt die Zeile, ist die Leitplanke
„Privilegien vor Policies" wirkungslos und RLS wieder die einzige Schranke.
Der Nachweis steht in `information_schema.role_table_grants`: Dort darf fuer
`anon` und `authenticated` **keine** Zeile erscheinen. Die erlaubten Rechte
zeigt ausschliesslich `information_schema.column_privileges`.

**Reihenfolge beim Ausrollen, ausnahmslos:** erst gegen `dev` pushen und dort
pruefen, dann Pull Request, **dann** gegen `prod` pushen und erst danach
mergen, denn der Merge ist das Deployment (Abschnitt „Eine Etappe nach prod
bringen“). Die Migration geht dem Deploy voraus, nie umgekehrt — ein Frontend,
das eine noch nicht angewandte Spalte selektiert, bekommt einen 400er.

**Eine angewandte Migration nie nachtraeglich aendern.** Immer eine neue Datei.

#### Buchungen in prod bereinigen (Spez 3.85, 3.88)

Buchungen sind unveränderlich (Spezifikation 7.1). Am 17.12.2026 hat der
Inhaber entschieden, dass Test- und Probebuchungen trotzdem verschwinden
(Spezifikation 3.85, PR #186, Migration `20261217190000`), am 19.12.2026 ein
zweites Mal: alle Bons und Kassenvorgänge, ohne Stichtag (Spezifikation 3.88,
PR #191, Migration `20261219200000`). Soll das je wieder geschehen, ist das der
Weg, der getragen hat. Er beginnt mit Fragen an den Inhaber, nicht mit SQL.

**Seit Spez 3.89 erst prüfen, ob es die App kann.** Einzelne Abrechnungen,
Inventuren und Einkäufe löscht der Admin selbst in der App (Detailansicht,
„Löschen“), mit Übersicht, Schranke und Zeile im Löschprotokoll; dafür
braucht es weder Sicherung noch Migration. Der Weg unten bleibt nur für Bons,
Geldeinträge und Massenbereinigungen nötig.

**1. Erst fragen, dann zählen.** Welche Datenbank, was „Buchung“ heißt (nur
Bons, Verkauf und Geld, oder alles Bewegte) und was Bestand und Kasse danach
zeigen sollen. Die dritte Frage erst stellen, nachdem prod lesend gezählt ist,
und die Zahl mitnennen: Eine Inventur speichert nur den **Unterschied** zum
alten Bestand. Rechnete der Bestand nur aus den Bewegungen ab dem Stichtag,
stünden am 17.12.2026 7 von 14 Getränken im Minus (zusammen −321). Der Inhaber
hat daraufhin „Bestand behalten“ gewählt.

**2. Je Kopfzeile ihre eigene Zeit, Kinder folgen den Eltern.**

| Tabelle | Stichtagsspalte | Falle |
|---|---|---|
| `bon` | `kassiert_am` | Gegenbons zuerst löschen; kein späterer Bon darf einen alten stornieren |
| `wareneingang` | `lieferdatum` | weicht von `erstellt_am` ab (Einkauf vom 27.11., erfasst am 1.12.) |
| `inventur`, `bestandskorrektur` | `gezaehlt_am`, `erstellt_am` | |
| `bestand_bewegung` | über ihren Beleg | ohne Beleg nach `erstellt_am` |
| `kassenabschluss` | `zeitraum_bis` | Zählungen und Korrekturen über `kassenabschluss_id` |
| `kasseneroeffnung` | `eroeffnet_am` | **die Eröffnung, die die laufende Periode beginnt, bleibt** |
| `monatsabschluss` | `monat` (Text) | nicht `erstellt_am`: Die November-Abrechnung entsteht im Dezember |
| `private.mail_ausgang` | `bezug_id` | kein Fremdschlüssel, keine Sperre; `mail_daten` fände sonst nichts |

`preisliste_position` bleibt immer: Die Preise vor dem Stichtag sind die
geltenden, und Bons danach zeigen auf sie.

**3. Die Kassenperiode.** `private.abschluss_periode()` nimmt die jüngere von
letzter Eröffnung und letzter Abrechnung. Bleibt keine von beiden, gilt die
Kasse als nie eröffnet (SK080). Die Abrechnung ist dann gesperrt, und eine
neue Eröffnung beginnt beim Buchen, sodass die Bons seit dem Stichtag aus
jeder Abrechnung fielen. Darum bleibt die Eröffnung, mit der die laufende
Periode beginnt, und die Migration vergleicht Beginn und Wechselgeld vorher
und nachher.

**4. Der Bestand.** `bestand_bewegung_fortschreiben` läuft nur `AFTER INSERT`.
Löschen lässt `artikel_bestand` stehen, eine Anfangsbuchung (`bestandskorrektur`
und je Getränk eine `korrektur`, eine Sekunde vor dem Stichtag) zählt ihn ein
zweites Mal hoch. Danach den Zähler zurückstellen und je Getränk zusichern:
gleich dem Stand vorher und gleich `sum(bestand_bewegung.menge)`.

**Bleiben Inventuren stehen, zählt auch der Zeitpunkt der Ausgleichsbuchung**
(gelernt am 19.12.2026, im Gegenlesen von PR #191). Jede Inventur hält den
Soll-Bestand ihres Zählzeitpunkts fest, und `inventur_vergleich` rechnet je
Fenster zwischen zwei Inventuren „Anfang plus Bewegungen“. Das Fenster ist
offen, seine Grenzen sind `inventur.gezaehlt_am`, die Zeit einer Bewegung ist
`bestand_bewegung.erstellt_am`. Eine einzige Buchung am Ende hält zwar die
Summe, verschiebt aber jede gelöschte Menge über die Inventuren hinweg: Kein
Fenster geht mehr auf, auch nicht das bis zur nächsten echten Inventur, und
„Ungeklärt“ steht dort ohne Euro. Deshalb:

- Liegen die Löschziele **vor** allen verbleibenden Inventuren (17.12.2026),
  reicht eine Buchung vor dem Stichtag.
- Liegen sie **zwischen** ihnen (19.12.2026), bekommt jeder Abschnitt seine
  eigene Buchung: der Abschnitt einer Bewegung ist die Zahl der Inventuren vor
  ihr, je Abschnitt ein Kopf in `bestandskorrektur`, datiert auf die letzte
  gelöschte Bewegung des Abschnitts. Mehr als eine Zeile je Kopf und Getränk
  lässt `bestand_bewegung_je_korrektur_und_artikel` nicht zu.
- Zusichern: keine gelöschte Bewegung liegt genau auf einem `gezaehlt_am`,
  kein Kopf bleibt ohne Zeile (ein Abschnitt, dessen Bons sich aufheben), und
  je Inventur und Getränk steht vor ihr als Korrektur, was vor ihr gelöscht
  wurde.

Die Mengen stehen danach als Korrektur („nachgezählt“) und nicht mehr als
Verkauf in Inventurvergleich und Monatsbericht. Das folgt aus dem Löschen der
Bons und gehört in die Frage an den Inhaber.

**5. Die Migration selbst.**

- **Anker auf prod-Kennungen.** Eine Migration läuft auch in dev, und dort
  liegen behaltene Testdaten. Die Datei hängt deshalb an Kennungen, die es nur
  in prod gibt (2026: die drei Abrechnungen). Fehlen alle, endet sie ohne
  Änderung; fehlt ein Teil, bricht sie ab.
- **Zeilenzahlen fest**, gemessen lesend in prod; jede Abweichung bricht ab.
- **Trigger sichtbar entfernen und wieder anlegen**, nie `disable trigger`
  oder `session_replication_role`. Vorher und nachher `pg_get_triggerdef`
  vergleichen. Seit Spez 3.89 tragen siebzehn Tabellen die Trigger;
  `loeschprotokoll` gehört nie zu einer Bereinigung, seine Trigger und Zeilen
  werden nie angefasst. Den Namen per `pg_catalog.concat(v_tab, '_unveraenderlich')`
  bauen: Die Zeichenfolge `|| '_unveraenderlich'` darf es nur in
  `20260903080000_unveraenderlichkeit.sql` geben, sonst wird Probe (r) in
  `scripts/db-abgleich.test.mjs` rot.
- **`lock_timeout` 5 s** per `set_config(…, true)`: lieber abbrechen, als den
  Tresen warten lassen.
- **Ein einziger `do`-Block.** Eine fallende Zusicherung rollt alles zurück.

**6. Probe in dev.** Den Rumpf mit den Ankern und Zahlen aus dev in `begin`
laufen lassen. Fehlt dev ein Zustand aus prod (2026: eine Eröffnung nach der
letzten Abrechnung), ihn in derselben Transaktion nachstellen. Am Ende steht
ein `do`-Block, der `raise exception` mit dem Ergebnis als JSON wirft: So kommt
das Ergebnis heraus, und nichts bleibt. Dazu eine Gegenprobe mit einer
falschen Zahl, die abbrechen muss, und danach dev lesend zählen.

Am 19.12.2026 hat diese Form getragen: **ein** äußerer `do`-Block, der erst
den Zustand nachstellt, dann den Rumpf der Migration per `execute` ausführt
und am Ende `raise exception 'PROBE %'` wirft. Eine einzelne Anweisung ist
atomar, es bleibt keine offene Transaktion zurück. Den Rumpf nicht abtippen,
sondern aus der Datei lesen und nur die Konstanten tauschen, mit Abbruch, wenn
eine Ersetzung nicht genau einmal trifft; sonst prüft die Probe einen anderen
Text als den, der nach prod geht. Drei Fallen:

- **Die Fehlermeldung ist bei rund 1000 Zeichen abgeschnitten.** Das
  Ergebnis-JSON knapp halten (Wahrheitswerte und Zahlen statt Sätze), sonst
  fehlen die letzten Prüfwerte ohne Hinweis.
- **Vorher/Nachher selbst vergleichen**, nicht nur die Zusicherungen der
  Migration: Trigger-Definitionen, Bestand je Getränk, Summen je Abschnitt vor
  dem `execute` festhalten und danach dagegenhalten. Ein Löschversuch danach
  muss wieder an SK090 scheitern.
- **Die Datei nach dem Einspielen in dev noch ändern** (etwa nach dem
  Gegenlesen, vor dem Merge): den Eintrag in dev mit `migration repair
  --status reverted <version> --remote=<dev-ref> --yes` zurückstellen und neu
  einspielen. Erlaubt ist das nur, solange die Datei in dev nichts tut und
  prod sie nie gesehen hat; sonst gilt „immer eine neue Datei“.

**7. Sicherung vor Schritt 7 des Skills.** `gh workflow run backup.yml`, das
Artefakt herunterladen und tabellenweise gegen `count(*)` in prod sowie auf die
Kennungen der zu löschenden Kopfzeilen prüfen. Die Arbeitskopie enthält Namen
und Adressen und wird danach gelöscht. Das Artefakt bleibt 400 Tage; der
Inhaber hat 2026 entschieden, dass das reicht.

**8. Nachmessen.** Lesend in prod je Tabelle die neue Zahl, nichts vor dem
Stichtag außer der Anfangsbuchung, Bestand gegen Bewegungen, 17 + 17 Trigger.
Danach den Bestand in der App gegen die Sicherung und gegen die letzte
Inventur halten: Gezählte Menge gleich dem Bestand zum Zählzeitpunkt beweist,
dass die Anfangsbuchung die richtige Grundlage hergestellt hat.

**Vor dem Einspielen noch einmal lesend messen.** Zwischen Zählung und Wort
vergeht Zeit. Stimmen die Zahlen noch, hat seither niemand gebucht; weichen
sie ab, bräche die Migration ohnehin ab, und es wird neu gemessen und neu
gefragt. Dieselbe Abfrage nach dem Einspielen ergibt den Vorher-Nachher-
Vergleich für den Bericht.

**Folgen, die bleiben:** Die Bonnummern des Jahres beginnen nach dem Löschen
nicht bei 1 (2026: ab 16, siehe Verfahrensdokumentation 3.4), außer der
Inhaber entscheidet es anders: Am 19.12.2026 fiel die Zeile des Jahres in
`private.bon_nummer_zaehler` weg, und der nächste Bon trug die Nummer 1. Das
geht nur, wenn kein Bon des Jahres mehr steht (`bon_nummer_je_jahr`). Hält ein
Gerät noch ungesendete Bons von vor dem Löschen, bucht es sie danach neu;
deshalb vor dem nächsten Kassieren die Geräte neu laden. Eine Abrechnung,
deren Periode vor dem Stichtag begann, zählt in die Monatsabrechnung des alten
Monats, die sonst nur noch die Anfangsbuchung enthält.

### 1.2 Auslieferung (seit 16.12.2026 Coolify, vorher Netlify)

**Stand seit 16.12.2026.** Das Frontend liefert ein eigener Server aus: ein
virtueller Server bei Hostinger, betrieben mit Coolify, unter
`https://kasse.opulo.de`. Ein Push oder Merge auf `main` löst über die
GitHub-App von Coolify den Build aus (gemessen: 52 s samt Containerwechsel).
Coolify überspringt Pushes, deren Commits `[skip ci]` oder `[skip cd]` tragen;
deshalb trägt die Release-Nachricht nie `[skip ci]`. Supabase bleibt
unverändert in der Cloud (Frankfurt).

- **Kopfzeilen, CSP, Cache-Regeln und SPA-Rückfall** stehen allein in
  `deploy/nginx.conf` in diesem Repository. Coolify liest die Datei nicht
  selbst. Nach einer Änderung im Server-Repo `hostinger-vps` einspielen mit
  `./scripts/set-nginx-config.sh oyafbaui4xgnpfgjvovds1q8 ../Scheunenkasse/deploy/nginx.conf`
  (prüft vorher mit `nginx -t`), danach in Coolify neu deployen oder auf `main`
  pushen. Live prüfen: `curl -sI https://kasse.opulo.de`. Fehlt in der CSP
  `wss:` oder `'wasm-unsafe-eval'`, bricht es lautlos.
- **Ein vergessenes Einspielen fällt auf:** Der Rauchtest „Live-CSP entspricht
  deploy/nginx.conf“ (`e2e/smoke.spec.ts`) vergleicht nach jedem Push und
  täglich die CSP-Kopfzeile von `/` und `/manifest.webmanifest` der Live-Site
  mit der Datei. `scripts/texterkennung-build.mjs` (`npm run texterkennung:build`
  in der CI) liest die CSP ebenfalls dort und verlangt, dass jeder
  `location`-Block mit eigenen Kopfzeilen dieselbe CSP trägt.
- **`netlify.toml` trägt nur noch die 301-Umleitung** von
  `https://scheunenkasse.netlify.app` auf denselben Pfad unter
  `https://kasse.opulo.de` (PR #183), keine Kopfzeilen und keine CSP mehr. Die
  Builds sind in Netlify gestoppt; Netlify liefert die App nicht mehr aus.
- **Deploy-Vorschauen gibt es nicht mehr.** Die Netlify-Deploy-Previews gegen
  dev sind mit dem Umzug weggefallen. Vorschauen in Coolify richtet der Inhaber
  bewusst nicht ein (Entscheid vom 16.12.2026): Für eine kleine App reichen der
  lokale Build gegen dev, die CI und der Rauchtest; arbeiten später mehr Leute
  mit, lassen sie sich nachrüsten. Wo dieses Runbook eine Vorschau verlangt,
  gilt der lokale Build gegen dev.

**Build-Variablen.** `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY`
stehen in Coolify und zeigen auf das Prod-Projekt; der lokale Build liest
`.env.local` und zeigt auf dev. Vite backt `VITE_*` zur Bauzeit ein: Eine
Aenderung wirkt erst nach einem neuen Deploy, nicht nach einem Neustart.

Die Content-Security-Policy in `deploy/nginx.conf` traegt beide Supabase-Hosts,
jeweils mit `https:` **und** `wss:`. Wird je ein Projekt neu angelegt, muss sie mit — fehlt `wss:`,
funktioniert alles ausser den Live-Bestandsaktualisierungen, und zwar ohne
Meldung am Bildschirm (nur eine Warnung in der Konsole, siehe Abschnitt 4).

*Bis 16.12.2026* lief die Auslieferung über Netlify, mit Variablen je Kontext
und Deploy-Vorschauen gegen dev; die alte Einrichtung steht in der
Git-Historie dieser Datei.

#### Texterkennung: Kopfzeilen, Größe, Upgrade

Seit Spezifikation 3.17 (F-74) liest „Lieferung erfassen“ Kassenzettel auf dem
Gerät mit tesseract.js. Alle Dateien liegen selbst gehostet unter `/assets/`
und erben die Regel `immutable` von oben; die CSP trägt dafür in `script-src`
das Token `'wasm-unsafe-eval'` (Begründung im Kopfkommentar von `deploy/nginx.conf`).
Die Dateinamen tragen Hashes. Welche es gerade sind, steht nach
`npx vite build` in `dist/assets/` oder im Netzwerkmitschnitt:

| Datei | Name im Build |
| --- | --- |
| Worker | `assets/worker.min-<hash>.js` |
| Kern mit SIMD, Kern ohne | `assets/tesseract-core-simd-lstm.wasm-<hash>.js`, `assets/tesseract-core-lstm.wasm-<hash>.js` |
| Sprachdatei | `assets/tessdata-<hash>/deu.traineddata.gz` (fester Name, weil tesseract.js ihn selbst zusammensetzt) |
| tesseract.js selbst | der nachgeladene Chunk `assets/src-<hash>.js` |

**Kopfzeilen prüfen**, nur lesend, gegen die Live-Site. Eine Deploy-Vorschau
gibt es seit dem Umzug auf Coolify (16.12.2026) nicht mehr (Abschnitt 1.2);
der lokale Build zeigt die Kopfzeilen des Servers nicht. Es ist kein Geheimnis
im Spiel:

```bash
SITE=https://kasse.opulo.de
curl -sI "$SITE/assets/worker.min-<hash>.js"
curl -sI -H 'Accept-Encoding: gzip, br' "$SITE/assets/tessdata-<hash>/deu.traineddata.gz"
curl -sI "$SITE/assets/tessdata-gibtesnicht/deu.traineddata.gz"
curl -sI -H 'Accept-Encoding: br' "$SITE/assets/tesseract-core-simd-lstm.wasm-<hash>.js"
```

Erwartet:

- **Worker:** `content-security-policy` mit `'wasm-unsafe-eval'` und ohne
  `'unsafe-eval'`, dazu `cache-control: public, max-age=31536000, immutable`.
  Der Worker setzt die CSP seiner eigenen Antwort durch; deshalb steht das
  Token nicht pfadweise, sondern in jedem `location`-Block von
  `deploy/nginx.conf`.
- **Sprachdatei:** `content-type` und `content-encoding` notieren, dazu
  `immutable`. Gefragt wird wie beim Kern mit `Accept-Encoding`, hier
  `gzip, br` wie ein Browser: Ohne den Kopf zeigte die Probe womöglich einen
  Weg, den kein Browser nimmt. Die Antwortprüfung (`pruefeAntwort` in
  `src/lib/texterkennung.ts`) trägt beide Wege: eine Datei, die der Browser
  schon entpackt hat, und eine rohe gzip-Datei mit dem Kopf `1f 8b`.
- **Falscher Ordner:** seit 16.12.2026 **404** (Nginx beantwortet unter
  `/assets/` unbekannte Pfade nicht mit `index.html`; gemessen am 16.12.2026),
  und ohne `immutable`: `deploy/nginx.conf` setzt `Cache-Control` dort nur bei
  Erfolg, ein 404 wird nicht ein Jahr gecacht. Bei Netlify kam hier **200 mit
  `text/html`**, der SPA-Rückfall. Die Typprüfung bleibt trotzdem: Ohne sie
  hinge tesseract.js still an `index.html`, sobald ein Server so zurückfällt,
  statt mit einem Satz zu scheitern.
- **Kern mit `Accept-Encoding: br`:** Kodierung und Länge notieren. Mit
  Kodierung zählt `content-length` die komprimierten Bytes; der Fortschritt
  rechnet dann mit den Rohgrößen aus `ROHGROESSE` in
  `src/lib/texterkennung.ts`.

**Größe.** Sie misst `npm run texterkennung:build`, nach `npx vite build` und
in der CI direkt nach dem Build: gzip von Worker und SIMD-Kern plus die schon
gepackte Sprachdatei, Grenze 3 500 000 Byte. Gemessen am 26.11.2026:
2 828 232 Byte (der Spike maß 2 831 307). Derselbe Griff hält fest, dass das
CSP-Token da ist und `'unsafe-eval'` nicht, dass `worker-src` kein `blob:`
trägt, dass Worker, beide Kerne und die Sprachdatei mit gzip-Kopf im Build
liegen und dass der App-Chunk und der Einstieg keine Spur von tesseract.js
tragen (gemessen an den Kennwörtern `createScheduler` und `reinitialize`, mit
Gegenprobe am nachgeladenen Chunk, damit der Griff nicht ins Leere misst).
Rückgabe 0 in Ordnung, 1 Befund, 2 Vorbedingung fehlt (meist kein `dist/`).

**Upgrade.** `tesseract.js` und `tesseract.js-core` wandern **nur gemeinsam
und exakt**:

```bash
npm install --save-exact tesseract.js@<fassung> tesseract.js-core@<fassung>
```

Danach, in dieser Reihenfolge:

1. `npx vite build && npm run texterkennung:build` ist grün.
2. Die `?url`-Pfade in `src/lib/texterkennung.ts` treffen noch die Dateien der
   Pakete, und `ROHGROESSE` dort passt zu den neuen Dateien; eine falsche
   Rohgröße verfälscht nur die Prozentanzeige.
3. Der Vorflug gegen die Produktions-CSP in Chromium und WebKit, die Proben V1
   bis V7 aus Task 21, Step 2 des Plans
   `docs/superpowers/plans/2026-11-26-kassenzettel-fotografieren.md` (Vorschau
   außerhalb des Repositorys in `~/dev/scheunenkasse-ocr-spike/vorflug/`).
4. Eine Lesung mit `~/dev/scheunenkasse-ocr-spike/fotos/hoffmann_rechts.jpg`
   (das Foto kommt nie ins Repository). Erwartet: eine Zeile mit 47,96 €, zwei
   Zeilen „Pfand, zählt nicht“ und „Kassenzettel: 60,36 € · Gelesen: 60,36 € ·
   Stimmt genau“. Weicht der Text ab, gegen
   `src/einkauf/kassenzettel/fixtures/hoffmann-rechts.txt` vergleichen.

Ein neues Sprachpaket unter demselben Pfad
(`@tesseract.js-data/deu/4.0.0_best_int/deu.traineddata.gz`) ändert nur den
Ordner `tessdata-<hash>`, nicht den Code; nachzuziehen ist allein seine
Rohgröße in `ROHGROESSE`.

**Handabnahme** nach einem Upgrade und vor dem Merge einer Etappe, die die
Texterkennung berührt, mit dem lokalen Build gegen dev: `npm run build`, dann
`npm run preview -- --host`, am iPhone über die Adresse des Rechners im WLAN.
Diese Adresse läuft über `http` und ist kein sicherer Kontext. Die Anwendung
hat dafür seit `cf479c8` einen Rückfall (`src/lib/kennung.ts`); das Lesen eines
Kassenzettels ist auf diesem Weg noch nicht gemessen. Gebucht wird dabei nur in
dev, nie in prod:

- iPhone, Safari, drei echte Kassenzettel: je Zettel die Zeit bis
  „Kassenzettel prüfen“, die Probe und die Zahl der offenen Zeilen notieren.
- Einen Zettel übernehmen, bei „Bezahlt aus“ wählen (seit Spez 3.79 Pflicht)
  und mit „Einkauf speichern“ buchen; danach unter
  „Bestand“ den Zugang in Stück und unter „Getränke“ den Einkaufspreis
  prüfen.
- Einen zweiten Zettel desselben Markts lesen: Die Zeilen tragen
  „Gemerkt von …“.
- „Abbrechen“ während des Lesens führt zur Lieferung zurück, und die vorher
  getippte Lieferung steht unverändert.
- Android prüft der Verein in der Nutzerabnahme (Ergebnis 0b des Entwurfs
  `docs/superpowers/specs/2026-11-25-kassenzettel-fotografieren-design.md`).

**Nach dem Deploy**, nur lesend gegen die Live-Site: die Kopfzeilen wie oben.
Der lokale Build zeigt sie nicht. Ob `deu.traineddata.gz` beim zweiten Lesen
erneut geholt wird, hängt an derselben Cache-Regel des Servers; der Beleg ist
`immutable` an der Sprachdatei.

### 1.3 GitHub

**Das Repository muss privat sein.** In oeffentlichen Repositories deaktiviert
GitHub geplante Workflows nach 60 Tagen ohne Repository-Aktivitaet. Genau das
ist das Nutzungsprofil dieser Anwendung — zwischen zwei Saisons passiert
monatelang nichts. Dann sterben Ping und Smoke gleichzeitig und lautlos, und
sieben Tage spaeter ist das Supabase-Projekt pausiert.

Repository-**Variablen** (*Settings > Secrets and variables > Actions >
Variables*):

| Name | Wert |
| --- | --- |
| `SCHEUNENKASSE_URL` | Live-URL, seit 16.12.2026 `https://kasse.opulo.de` (Coolify) |
| `SUPABASE_URL` | URL des **Prod**-Projekts |
| `SUPABASE_DEV_PROJECT_REF` | Projektkennung von `scheunenkasse-dev` (20 Zeichen, steht in der API-URL) |

Repository-**Secrets**:

| Name | Wert |
| --- | --- |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable-Key des Prod-Projekts (`sb_publishable_...`) |
| `SUPABASE_DB_URL` | Verbindungszeichenkette des Prod-Projekts (fuer die Sicherung) — **Session-Pooler**, siehe unten |
| `SUPABASE_ACCESS_TOKEN` | Personal Access Token (`sbp_...`) fuer den Workflow „Datenbanktests" |

Die Projektkennung ist kein Geheimnis — sie steht in jeder API-URL — und gehoert
deshalb in eine Variable. Der Personal Access Token dagegen oeffnet das ganze
Supabase-Konto und ist das wertvollste Geheimnis dieses Repositorys; er
gehoert in kein Log und in keine Kommandozeile.

**Aufbewahrung der Artefakte: 400 Tage, und die Zahl steht an zwei Stellen.**
Unter *Settings > Actions > General > „Artifact and log retention"* steht die
**Obergrenze** des Repositorys; `retention-days:` in `backup.yml` fordert an und
wird davon gedeckelt. Fordert der Workflow mehr, als das Repository erlaubt,
bekommt er die Obergrenze — **ohne Fehlermeldung**. Wer die Aufbewahrung aendert,
aendert deshalb beides, und zwar die Einstellung zuerst.

- Maximum fuer **private** Repositories: 400 Tage. Oeffentliche koennen nur 90 —
  einer von mehreren Gruenden, warum dieses Repository privat bleiben muss.
- Auslesen: `gh api repos/:owner/:repo/actions/permissions/artifact-and-log-retention`
  liefert `{"days": 400, "maximum_allowed_days": 400}`. Setzen geht **nur** in der
  Weboberflaeche.
- **Nicht rueckwirkend.** Bestehende Artefakte behalten ihr altes Ablaufdatum.
- Nachgemessen am 16.09.2026 (Lauf `35087324511`): angelegt am 16.09.2026,
  laeuft ab am 21.10.2027 — 400 Tage. Die Artefakte davor laufen weiter nach 90
  Tagen ab. Die Zahl wird gemessen, nicht angenommen: Weder die Doku von
  `upload-artifact` noch die von GitHub sagt, was beim Deckeln geschieht.

Warum 400 und nicht 90: Zwischen zwei Saisons passiert monatelang nichts. Faellt
eine stille Beschaedigung erst nach der Winterpause auf, ist die letzte gute
Kopie bei 90 Tagen verfallen. Der Platz spielt keine Rolle — rund 3,7 MB im
Dauerbetrieb gegen ein Freikontingent von 500 MB.

**Das ist eine Betriebssicherung, kein GoBD-Archiv.** 400 Tage beantworten „uns
ist letzten Monat die Datenbank abgeraucht". Die steuerlichen Fristen beantwortet
der Abzug nach jeder Veranstaltung, der nach Abschnitt 3 **ausserhalb von
Supabase und GitHub** abgelegt wird.

**`SUPABASE_DB_URL` muss auf den Session-Pooler zeigen, nicht auf den direkten
Host.** Die Zeichenkette, die das Dashboard als erste anbietet, lautet
`postgresql://postgres:<PASSWORT>@db.<ref>.supabase.co:5432/postgres` — und die
kann im CI nicht funktionieren: Der direkte Host ist auf dem Free Tier nur ueber
IPv6 erreichbar, und GitHub-Actions-Laeufer haben kein IPv6. Richtig ist

```
postgresql://postgres.<ref>:<PASSWORT>@aws-0-eu-central-1.pooler.supabase.com:5432/postgres
```

Zwei Feinheiten, an denen es sonst scheitert:

- **Port 5432, nicht 6543.** Die Management-API gibt unter
  `/v1/projects/{ref}/config/database/pooler` den Port 6543 zurueck, weil sie
  den Transaktionsmodus beschreibt. `pg_dump` braucht sitzungsweite Zustaende,
  die es dort nicht gibt; der Session-Modus liegt auf 5432.
- **Der Benutzer heisst `postgres.<ref>`, nicht `postgres`.** Der Pooler
  entscheidet am Benutzernamen, zu welchem Projekt er verbindet.
- Das Passwort muss prozentkodiert sein — die CLI verlangt es ausdruecklich.
  Am einfachsten ist ein rein alphanumerisches Passwort; dann stellt sich die
  Frage nicht.

Das Datenbankpasswort zeigt Supabase nur bei der Projektanlage. Danach hilft
nur zuruecksetzen — im Dashboard unter *Project Settings > Database*, oder ueber
`PATCH /v1/projects/{ref}/database/password`. Das ist ungefaehrlich: Die
Oberflaeche spricht ueber den Publishable-Key mit PostgREST, die CLI ueber den
Personal Access Token. Das Postgres-Rollenpasswort benutzt im laufenden Betrieb
niemand — genau deshalb faellt sein Verlust auch nicht auf.

**Nach dem Zuruecksetzen: vier Handgriffe, und der dritte wird vergessen.**
Gemessen am 17.09.2026, als das Passwort turnusmaessig getauscht wurde.

1. Im Dashboard zuruecksetzen. **Ein rein alphanumerisches Passwort waehlen** —
   die Zeichenkette verlangt sonst Prozentkodierung.
2. `ae_localdocs/prod-db-zugang` neu schreiben. **Das Passwort steht dort an
   ZWEI Stellen:** in der Zeile `PASSWORT=` und noch einmal ausgeschrieben
   mitten in `SUPABASE_DB_URL=`, zwischen dem Doppelpunkt nach der
   Projektkennung und dem `@`. Wer nur die erste aendert, hat eine Datei, die
   richtig aussieht und weiter falsch ist — Sicherung und Messungen benutzen
   die URL, die Zeile `PASSWORT=` ist nur zum Nachschlagen.
3. **GitHub-Secret `SUPABASE_DB_URL` mitziehen** (`gh secret set`, den Wert
   ueber die Standardeingabe, nie als Argument). Das ist der Schritt, der
   vergessen wird, und sein Ausfall ist genau der vom 01. bis 16.09.2026.
4. Sicherungsjob von Hand ausloesen, Artefakt herunterladen und **oeffnen**.
   Ein gruener Haken steht auch fuer einen Lauf, der sauber abbricht.

**Der erste Verbindungsversuch nach dem Zuruecksetzen scheitert — und die
Fehlermeldung legt zwei falsche Faehrten.** Das neue Passwort braucht einen
Moment, bis der Pooler es kennt; zwanzig Sekunden spaeter geht es. Die Meldung
lautet

```
FATAL:  password authentication failed for user "postgres"
```

Sie sieht erstens nach einem Tippfehler aus, obwohl nichts falsch getippt ist.
Und sie nennt zweitens den Benutzer **`postgres`**, obwohl die Zeichenkette
`postgres.<ref>` verwendet — der Pooler meldet den Basisnamen zurueck. Wer das
unmittelbar nach dem Tippen an dieser Datei liest, vermutet sofort den Fehler,
vor dem der Abschnitt oben warnt, und „repariert" eine Zeile, die richtig war.
**Also: warten und wiederholen, bevor irgendetwas geaendert wird.**

**Zaehlen, nicht gruen lesen.** Zum Nachweis, dass ein Artefakt prod deckt,
taugt weder die Dateigroesse noch die Zahl der `INSERT`-Anweisungen: Der Abzug
schreibt **eine** Anweisung je Tabelle und danach je Datensatz eine Zeile, die
mit Tabulator und `(` beginnt. Wer Anweisungen zaehlt, bekommt 1 je Tabelle.
Am 17.09.2026 so gezaehlt und gegen `count(*)` in prod gehalten: 17 Tabellen,
keine Abweichung. Der Schemaabzug trug dabei 15 Unveraenderlichkeits-Trigger
und 15 Truncate-Sperren — dieselbe Menge, die `npm run vd:abgleich` bewacht.
Die eigenen Trigger auf `auth.users` fehlen im Abzug immer (Abschnitt 5; seit
dem 02.12.2026 sind es zwei); ein Suchmuster auf `auth.users` allein belegt das
**nicht**, es findet die zwei Fremdschluessel.

**Stand 17.09.2026:** Das Passwort ist an diesem Tag getauscht und die Kette einmal ganz durchgespielt worden (Schritte 1 bis 4 oben, Sicherungslauf gruen, Artefakt gegen prod nachgezaehlt). Zuvor: Dieses Secret hat vom 01.09. bis zum 16.09.2026 gefehlt,
obwohl es hier schon aufgefuehrt war. Der Sicherungsjob ist in dieser Zeit
zweimal gescheitert, ohne dass es jemand bemerkt hat. Seit
`fix(ci): make the backup job fail loudly instead of silently` bricht der Job
mit benannter Ursache ab, wenn das Secret leer ist, und legt bei jedem
Fehlschlag ein Issue an.

Der Publishable-Key ist zwar oeffentlich — er steht ohnehin im ausgelieferten Bundle —,
aber als Secret gefuehrt bleibt er aus Kommando-Echos heraus und laesst sich
ueberhaupt erst rotieren.

#### Versionen und Releases (seit Spezifikation 3.62)

`.github/workflows/release.yml` vergibt bei jedem Push auf `main` die nächste
Versionsnummer, falls einer der neuen Commits etwas anderes ist als `docs`, `test` oder `ci`
(Regeln: Spezifikation, Abschnitt 6, Punkt „Versionierung“). Die Action setzt
das Tag `vX.Y.Z`, legt das GitHub-Release an und schreibt `package.json`,
`package-lock.json`, `CHANGELOG.md` und (seit 3.64) `src/hilfe/neuigkeiten.ts` als Commit `chore(release): X.Y.Z` auf
`main` zurück. Coolify baut diesen Commit wie jeden anderen (seit 16.12.2026,
vorher Netlify; deshalb trägt die Release-Nachricht nie `[skip ci]`); erst
danach steht
die neue Nummer auf der Anmeldeseite. Kein Secret nötig, es reicht das
`GITHUB_TOKEN` der Action (`contents: write`).

**Einmalig: das Basistag.** Die Zählung beginnt am Tag `v1.0.0` auf Commit
`853f161` (Stand 02.12.2026). Es wird vor dem ersten Merge mit dem Workflow
gesetzt, nur mit dem Wort des Inhabers:

```sh
git tag -a v1.0.0 853f161 -m "1.0.0: erster nummerierter Stand (Spezifikation 3.60)"
git push origin v1.0.0
gh release create v1.0.0 --verify-tag --title "1.0.0" --notes-file - <<'NOTES'
Erste Version mit Nummer: der Stand vom 02.12.2026 (Spezifikation 3.60).
NOTES
```

Fehlt das Tag, hält semantic-release den nächsten Lauf für die erste Version.
Er nimmt dann zwar 1.0.0, zieht aber alle Commits seit September in Notizen
und Changelog.

**Was ist neu (seit Spezifikation 3.64).** Vor `@semantic-release/git` läuft
`node scripts/neuigkeiten.mjs veroeffentlichen X.Y.Z`: Es schiebt die Sätze
unter `unveroeffentlicht` in `src/hilfe/neuigkeiten.ts` unter die neue Nummer,
und der Release-Commit nimmt die Datei mit. Schlägt der Schritt fehl, bricht der ganze Lauf ab: kein Release-Commit, kein
Tag, keine Version; nach der Behebung den Lauf wiederholen. Stehen nach einem
Release noch Sätze unter `unveroeffentlicht` auf `main`, kamen sie mit einem
Merge ohne zählenden Typ (nur `docs`, `test`, `ci`), entgegen CLAUDE.md. Nichts von Hand umschreiben: Der nächste Release nimmt die
Sätze mit, unter seiner Nummer. Eilt es, löst ein leerer Commit ihn aus:
`git commit --allow-empty -m "chore(neuigkeiten): publish the pending entries"`,
dann pushen (`chore` zählt seit 3.63 als Version). Von Hand unter eine
vorhandene Nummer gesetzte Sätze wären ausgelieferter Text ohne eigene Nummer.

**Nach jedem Merge am Rechner:** `git pull --ff-only` auf `main`, bevor der
nächste Branch gemergt wird. Sonst lehnt `git push` den Fast-Forward ab, weil
der Release-Commit fehlt.

**Wenn der Lauf rot ist.** semantic-release arbeitet in dieser Reihenfolge:
erst Release-Commit nach `main` pushen, dann Tag pushen, dann GitHub-Release
anlegen. Was ein Abbruch hinterlässt, sagt also, wie weit er kam. Die Kasse
selbst bleibt in jedem Fall unberührt, weil Coolify unabhängig davon baut.

- *Push des Release-Commits abgelehnt* („rejected … fetch first“): Ein zweiter
  Merge kam dazwischen. Harmlos, der Lauf zum zweiten Merge vergibt die
  Version für beide. Nichts tun.
- *Release-Commit auf `main`, aber kein Tag* (`git ls-remote --tags origin`
  zeigt `vX.Y.Z` nicht): Das Tag von Hand auf den Release-Commit setzen, sonst
  rechnet der nächste Lauf vom alten Tag aus und vergibt dieselbe Nummer ein
  zweites Mal.
  `git fetch && git tag -a vX.Y.Z <sha-von-chore(release)> -m "X.Y.Z" && git push origin vX.Y.Z`,
  danach das Release wie im nächsten Punkt anlegen.
- *Tag da, Release fehlt*: `gh release create vX.Y.Z --verify-tag --title "X.Y.Z" --notes-file -`
  und den Abschnitt dieser Version aus `CHANGELOG.md` als Notiz einfügen.

*Re-run jobs* hilft in den beiden letzten Fällen **nicht**: Der wiederholte
Lauf checkt den alten Merge-Commit aus, sieht `origin/main` davongelaufen,
meldet „local branch main is behind the remote one“ und endet **grün**, ohne
etwas nachzuholen. Diese Meldung in einem grünen Lauf ist also kein Fehler,
sondern das Zeichen, dass ein späterer Lauf zuständig ist.

### 1.4 Erster Admin

Henne und Ei: Ein frisches System hat keinen Admin, aber nur ein Admin darf
Rollen vergeben (F-03). Nutzer im Dashboard anlegen (ein Trigger legt dazu
automatisch ein Profil mit Rolle `benutzer` an), dann **einmalig** im
SQL-Editor die Rolle setzen.

**Beim Anlegen „Auto Confirm User" ankreuzen.** Beide Projekte laufen mit
`mailer_autoconfirm: false` — nachgemessen am 02.09.2026 ueber
`/auth/v1/settings`. Ohne das Haekchen wartet der neue Nutzer auf eine
Bestaetigungsmail, die im Free Tier ueber einen stark begrenzten Sammelversand
geht und im Zweifel gar nicht ankommt. Die Anmeldung schlaegt dann mit
„Email not confirmed" fehl — und weil der Nutzer sichtbar existiert, sucht man
den Fehler zuerst ueberall sonst.

Der SQL-Handgriff:

```sql
update public.nutzer_profil
   set rolle = 'admin', geaendert_am = now()
 where auth_user_id = (select id from auth.users where email = 'DEINE@ADRESSE.de');
```

Bewusst keine Migration: Eine Migration liefe in jeder Umgebung und in jedem
kuenftigen Klon und erzeugte dort still einen Admin, den niemand erwartet.

**Seit Etappe 13 (15.09.2026) ist der SQL-Handgriff nur noch fuer den ERSTEN
Admin noetig — der Dashboard-Weg oben gilt nur noch fuer ihn.** Jedes weitere
Konto legt ein Admin seit Etappe 15 selbst **in der Anwendung** an
(`nutzer_anlegen`, unter „Nutzer"), samt Kunstadresse
`<name>@konto.scheunenkasse.invalid` (F-01, R4, Name klein geschrieben, nie
Post an diese Adresse) und Rolle (F-03) in einem Zug. Das Konto entsteht dabei
ohne Passwort; das erste holt sich der neue Nutzer ueber den Ruecksetzcode aus
Etappe 14, den der Admin sofort im Anschluss vorliest. Ein Nutzer meldet sich
danach mit `name` an — oder, bei einem Konto mit echter Adresse, mit der
Adresse. *Seit 3.66:* Die Kontaktadresse ist beim Anlegen Pflicht, und ein
Konto mit der Rolle Benutzer bekommt den Startcode per Mail statt vorgelesen.

**Mindestens zwei Nutzer mit Rolle `admin`, in verschiedenen Haenden.**

#### Stand in prod (17.09.2026) — die Regel ist erfuellt

Drei Konten mit Rolle `admin`, alle aktiv, keines gesperrt, **alle mindestens
einmal angemeldet**:

| | angelegt | in wessen Hand |
| --- | --- | --- |
| Konto 1 | 08.09.2026 | Betreiber (Adresse bei Google) |
| Konto 2 | 09.09.2026 | Betreiber (Adresse bei iCloud — **bewusst ein anderer Anbieter**) |
| Konto 3 | 14.09.2026 | **eine zweite Person** |

*(Ohne Adressen und ohne Namen: Diese Datei ist versioniert, und fuer prod haelt
sie es sonst ebenso — der Handgriff oben schreibt `DEINE@ADRESSE.de`. Wer wissen
muss, WER Admin ist, fragt die Datenbank; die Abfrage steht unten. Die
Zuordnung von Personen zu Rollen fuehrt die Anlage zur Verfahrensdokumentation,
ausserhalb des Repositories.)*

**Was die drei Konten je einzeln leisten.** Konto 1 und 2 liegen in denselben
Haenden und schuetzen gegen den **verlorenen Zugang**: Sie haengen an
verschiedenen Anbietern und verschiedenen Wiederherstellungswegen, was die
Bedingung ist, unter der ein zweites eigenes Konto ueberhaupt zaehlt. Konto 3
schuetzt gegen die **Nichterreichbarkeit der Person**, solange es sein Passwort
hat — den Fall, den zwei eigene Konten nicht abdecken: Wer die Kasse
uebernehmen muesste, waehrend niemand an die Konten des Betreibers kommt,
konnte es bis zum 14.09.2026 nicht, denn nur ein `admin` darf Rollen vergeben
(F-03), und ein Verwalter kann sich nicht selbst befoerdern.

**Wo dieser Schutz endet** (eingetragen am 20.09.2026). Verliert Konto 3 sein
Passwort, endet seine Unabhängigkeit: Die Rücksetzung läuft über einen Code,
den ein **anderer** Admin ansieht und vorliest, denn `SK107` sperrt das eigene
Konto. Dann hängt Konto 3 wieder an genau der Person, gegen deren Ausfall es
aufgestellt wurde. Der Schutz gilt also dem **laufenden Betrieb** bei
Abwesenheit, nicht dem Wiedereinstieg nach einem verlorenen Passwort.

Die Adresse des Kontos spielt dabei keine Rolle, obwohl sie danach aussieht:
Sie ist eine Platzhalteradresse (`@example.com`, nach RFC 2606 reserviert,
bewusst so belassen am 20.09.2026), aber Post geht an **kein** Konto dieser
Anwendung hinaus, auch nicht an die echten Adressen von Konto 1 und 2 — der
Send-E-Mail-Hook fängt jede Nachricht ab (Abschnitt 1.1). Eine echte Adresse
ist hier kein Wiederherstellungsweg, sondern eine Kontaktangabe.

Was Konto 1 und 2 wirklich voraushaben, ist der Weg **an der Anwendung
vorbei**: An ihren Anbieterkonten hängt der Zugang zum Supabase-Dashboard und
damit der SQL-Handgriff vom Anfang dieses Abschnitts. Diese Tür steht Konto 3
nicht offen. Sie ihm zu öffnen wäre eine Entscheidung über Anbieterkonten,
nicht über Rollen in der Kasse, und gehörte in die Anlage zur
Verfahrensdokumentation.

**Nachtrag 3.66 (02.12.2026): Die Selbstrücksetzung ist jetzt der
Wiederherstellungsweg der Admins.** Wer sein Passwort verliert, holt sich den
Code auf „Passwort neu setzen“ selbst per Mail, ohne einen zweiten Admin. Das
gilt auch für Konto 3 und hebt die Grenze oben auf, aber nur unter einer
Bedingung: **Die Kontaktadresse des Kontos ist echt und bestätigt.** Eine
Platzhalteradresse (`@example.com`) bekommt nie einen Code. Für jedes
Admin-Konto also einmal: ein **anderer** Admin trägt die echte Adresse ein
(SK107 sperrt das eigene Konto) und tippt „Bestätigung schicken“, der Admin
selbst öffnet den Link und bestätigt angemeldet (Abschnitt 1.1, „Rücksetzung
per Mail“, Altkonten). Der Satz oben, eine echte Adresse sei „kein
Wiederherstellungsweg, sondern eine Kontaktangabe“, gilt damit nicht mehr; die
bestätigte Adresse ist jetzt der Weg. Die Kehrseite: Wer das Postfach eines
Admins kontrolliert, übernimmt dessen Konto. Deshalb gehören die Adressen der
Admins zu Postfächern mit Zwei-Faktor-Anmeldung, und jede Passwortänderung
meldet eine Mail „Dein Passwort wurde geändert“ an dieselbe Adresse. Die
Messung vom 20.09.2026 unten („eine Mail geht ohnehin nicht hinaus“) beschreibt
den Stand vor 3.66.

**Damit sind aus zwei Zugaengen zwei Haende geworden** (eingetragen am
17.09.2026, nachgemessen an prod). Bis dahin stand hier „die Regel ist halb
erfuellt".

Was die Zahl NICHT kleiner macht: Jeder Admin kann ueber den Ruecksetzcode
jedes andere Konto uebernehmen (F-03). Der Vorgang bleibt erlaubt und
hinterlaesst eine Spur, aber drei Admins sind drei Personenkreise mit dieser
Moeglichkeit — die Anlage zur Verfahrensdokumentation fuehrt sie deshalb als
Zugang, nicht nur als Rolle.

**Abgenommen am 20.09.2026.** Die Warnung „Dieser Code wurde schon einmal
angesehen" war bis dahin nur von pgTAP gedeckt, nicht von Hand. Sie braucht
**kein zweites Paar Hände**, sondern nur ein zweites Admin-**Profil** — der
Server vergleicht Profilkennungen
(`20260915205725_passwort_ruecksetzung.sql:269`: `gelesen_von <> v_ich`). Zwei
Admin-Konten gibt es seit dem 09.09.2026; der Punkt war also schon bei der
Handabnahme zu Etappe 14 durchführbar und ist nur deshalb liegen geblieben,
weil der Abnahmezettel ihn mit „nur mit zweitem Admin-Konto (Runbook 1.4)" an
den dritten Admin in fremder Hand gekettet hat — eine organisatorische
Bedingung für eine technische Frage. Am 17.09.2026 nachgemessen und im Zettel
berichtigt.

**Was gemessen wurde** (Live-Site, Ziel war das dritte Konto, gelesen haben die
beiden Konten des Betreibers):

| | Leser | Zeit | Befund |
| --- | --- | --- | --- |
| Erster Blick | Konto 1 | 14:14 | Code erscheint, **keine** Warnung |
| Zweiter Blick, gleiches Profil | Konto 1 | 14:15 | **keine** Warnung — der eigene Blick zählt nicht |
| Blick des anderen Profils | Konto 2 | 14:26 | **Warnung** mit Name und Zeitpunkt des ersten Lesers |

In der Datenbank steht danach genau **eine** Zeile (`angefordert_am` 14:13:49,
`gueltig_bis` 15:13), `gelesen_von` trägt Konto 2: der letzte Leser gewinnt.
Nur einmal angefordert, dreimal angesehen — R4 eingehalten.

**Warum das Ziel zwingend ein drittes Konto ist:** `SK107` sperrt das eigene
Konto. Wer den Code ansieht, darf nicht dessen Besitzer sein, also fallen beide
Leser als Ziel aus. Bei drei Konten gibt es genau eine mögliche Aufstellung.
Der Eingriff bleibt klein: Das Passwort des Ziels ändert sich nicht, der Code
wird nie eingelöst und verfällt nach einer Stunde; eine Mail geht ohnehin nicht
hinaus, weil `private.auth_mail_abfangen` sie abfängt.

**Wiederholung** (falls je nötig): zweites Fenster (privat oder anderer
Browser) oder Abmelden und als Konto 2 neu anmelden. Konto 1 sieht den
Rücksetzcode eines **dritten** Kontos an und schliesst den Dialog; Konto 2
öffnet denselben Code. Die Gegenprobe gehört **vor** den Wechsel: Konto 1
öffnet ein zweites Mal und sieht keine Warnung. Danach ist Konto 2 der letzte
Leser, und ein erneuter Blick von Konto 1 zeigte die Warnung über Konto 2 —
richtig, aber als Gegenprobe wertlos. In allen Fällen nur ansehen, nie erneut
anfordern (R4).

**Ein Konto zaehlt erst, wenn es sich einmal angemeldet hat.** `last_sign_in_at`
in `auth.users` ist der Nachweis; solange es `null` ist, ist unbewiesen, ob das
Passwort ankommt. Ein Notfallzugang, den man zum ersten Mal im Notfall probiert,
ist keiner. Nach dem Anlegen also einmal auf der Live-Site anmelden und
nachsehen:

```sql
select u.email, p.rolle, u.last_sign_in_at
  from auth.users u
  join public.nutzer_profil p on p.auth_user_id = u.id
 where p.rolle = 'admin'
 order by u.created_at;
```

### 1.5 Testnutzer in dev

Vier feste Konten in `scheunenkasse-dev`. Anna und Bernd sind am 02.09.2026
ueber das Dashboard mit „Auto Confirm User" angelegt, Vera am 02.12.2026 per
SQL (Zeilenform von Annas Konto abgeschrieben, Passwort per
`extensions.crypt`, Rolle danach auf `verwalter`), Adam am 20.12.2026 auf
demselben Weg mit Rolle `admin`. Die Passwoerter stehen in
`ae_localdocs/testnutzer-dev.md` und nirgends im Repository.

| E-Mail | Rolle | aktiv | Zweck |
| --- | --- | --- | --- |
| `anna.tresen@example.org` | benutzer | ja | Normalfall |
| `bernd.gesperrt@example.org` | benutzer | **nein** | Fixture fuer die Auth-Phase `deaktiviert` |
| `vera.verwalter@example.org` | **verwalter** | ja | Selbstanmeldung im Emulator (`mess.mjs anmelden`), Verwalterseiten |
| `adam.admin@example.org` | **admin** | ja | Selbstanmeldung fuer Admin-Seiten (Nutzer, Geloeschte Eintraege, Loeschen, Abrechnung korrigieren) |

Vera hat keine Kontaktadresse und `mails_empfangen = false`, bekommt also nie
Post. `test:db` vor und nach dem Anlegen: 3344 Zusicherungen, alle gruen.

Adam ist vom Projektinhaber am 20.12.2026 beauftragt, damit die Handprobe von
Admin-Seiten nicht mehr an seiner Anmeldung haengt. Auch er hat keine
Kontaktadresse und `mails_empfangen = false`. Das Passwort hat ein Skript
erzeugt und nur in die Tabelle geschrieben. `test:db` vor und nach dem Anlegen:
3861 Zusicherungen, alle gruen; die Anmeldung und die Seite „Gelöschte
Einträge“ sind im Browser gemessen. **Nur dev:** In prod gibt es kein solches
Konto, und dort meldet sich kein Werkzeug selbst an.

Das Wegwerfkonto der Handabnahme von Etappe 13 (`zzz-test-anmeldename@konto.scheunenkasse.invalid`)
ist am 15.09.2026 im Dashboard geloescht; sein Profil „zzz-test Umbenannt“ bleibt ohne Konto als
Namenstraeger von Bon 27/2026 stehen und zaehlt nicht als Konto.

`example.org` ist nach RFC 2606 fuer Beispiele reserviert; an diese Adressen
geht nie Post hinaus.

**Bernd ist deaktiviert, und seit Etappe 13 kann ein Admin das in der
Anwendung tun** (unter „Nutzer", oder per `nutzer_aktiv_setzen`). Der Trigger
legt jedes Profil mit `aktiv = true` an; wer dev neu aufbaut, deaktiviert
Bernd danach in der Anwendung oder im SQL-Editor:

```sql
update public.nutzer_profil
   set aktiv = false
 where auth_user_id = (select id from auth.users
                        where email = 'bernd.gesperrt@example.org');
```

**Die pgTAP-Dateien 240 und 241 setzen voraus, dass Anna `benutzer` und
Bernd inaktiv ist** und der dev-Admin aktiv; alles andere aendern sie nur
innerhalb ihrer Transaktion.

Beide Profile sind vom Trigger auf `auth.users` automatisch entstanden, mit
Rolle `benutzer` und dem lokalen Teil der Adresse als Anzeigename. Das ist
zugleich der Nachweis, dass `supabase_auth_admin` die `security definer`-
Triggerfunktion im Schema `private` ausloesen darf, obwohl ihr auf `private`
weder `usage` noch `execute` gewaehrt ist — nachgemessen mit
`has_function_privilege`, beide Nutzer trotzdem fehlerfrei angelegt. Die
naheliegende Erklaerung ist, dass Postgres das Ausfuehrungsrecht einer
Triggerfunktion beim `create trigger` prueft und nicht bei jedem Feuern; das
ist hier aber nicht belegt worden, sondern nur das Ergebnis. Scheitert das
Anlegen eines Nutzers je mit „Database error saving new user", ist das die
erste Stelle, an der zu suchen ist — der genaue Fehlertext steht im Auth-Log.

**Seit dem 10.09.2026 gibt es einen Admin in dev**, angelegt fuer die
Handabnahme von Etappe 8. Bis dahin stand hier „Kein Admin in dev"; das
Hochstufen ist weiterhin der Handgriff aus Abschnitt 1.4 und keine Migration.

**Die Adresse steht hier nicht.** Sie gehoert einer echten Person, und diese
Datei liegt im Repository — anders als die beiden Fixtures oben, deren
`example.org`-Adressen nach RFC 2606 ausdruecklich erfunden sind. Wer sie
braucht, findet sie in `ae_localdocs/testnutzer-dev.md`; der Ordner ist von Git
ignoriert (N-08).

**Warum ein DRITTES Konto und nicht eines der beiden vorhandenen.** Beide
naheliegenden Abkuerzungen faerben die pgTAP-Suite rot:

- *Anna dauerhaft anheben* — gemessen: 778 statt 818 Zusicherungen, 34 rot.
- *Bernd aktivieren* — `010_stammdaten`, `020_preislisten`, `030_bon` und
  `050_kasse` schalten die Kennung auf ihn und sichern zu, dass er **null
  Zeilen** sieht. Diese vier haengen am GESPEICHERTEN `aktiv = false`; die
  neueren Dateien setzen seinen Zustand dagegen selbst in ihrer Transaktion.
  Er traegt den SK001-Fall, und das ist seine Aufgabe.

Dazu kommt eine Schranke, die auch ein voruebergehendes Anheben nicht loest:
**Niemand zeichnet den eigenen Abschluss gegen** (SK084). Die Gegenzeichnung
braucht zwingend zwei verschiedene Anmeldungen — eine, die gezaehlt hat, und
eine, die unterschreibt.

Mit dem neuen Konto gemessen: pgTAP bleibt bei **976, alle gruen**. Ein drittes
aktives Profil kippt keine bestehende Zusicherung.

Das Passwort **dieses Kontos des Inhabers** steht nicht im Repository und auch
nicht in `ae_localdocs/`. Es wird nur gebraucht, wenn eine Probe seine Daten,
sein Postfach oder seine eigene Abnahme verlangt; dann meldet er sich selbst im
gesteuerten Tab an. Alle anderen Admin-Proben laufen seit dem 20.12.2026 mit
`adam.admin@example.org` (Tabelle oben, Skill `handprobe-dev`).

## 2. Zugaenge und Inhaberschaft

Die eigentliche Wurzel ist nicht die App-Rolle, sondern wem die Supabase-,
GitHub- und Hosting-Konten gehoeren (seit 16.12.2026 Hostinger/Coolify statt
Netlify). Haengen sie am privaten Konto einer Person,
ist der Verein bei deren Ausscheiden ausgesperrt — ohne Dashboard gibt es keine
Reaktivierung nach einer Pause.

- Kontoinhaber ist eine **Vereins-E-Mail-Adresse**, kein privates Postfach.
- Zwei-Faktor-Authentisierung ueberall, **Wiederherstellungscodes offline
  hinterlegt** — nicht im selben Passwortmanager, der hinter der 2FA liegt.
- Wer kommt sonst noch rein? Diese Frage muss schriftlich beantwortet sein.

## 3. Vor jeder Veranstaltung

**T-7**

- Probelauf gegen Produktion mit den echten Artikeln, denselben Geraeten und
  demselben WLAN. Mindestens 30 Bons in 20 Minuten von zwei Personen.
  Abschliessen als **eigener Kassenabschluss**, der den Probelauf vom Betrieb
  trennt — **nicht** per Massenstorno: Bons lassen sich nicht loeschen (N-09),
  und ein Storno behauptete eine Ruecknahme, die es nicht gab. Die Abrechnung
  des Probelaufs auch nicht loeschen (seit Spez 3.89 moeglich): Seine Bons
  gehoerten danach wieder zur offenen Abrechnung.

  **Der Abschluss trägt seit dem 17.09.2026 ein Anlassfeld.** Beim
  Abschliessen des Probelaufs wird als Anlass **Probelauf** gewählt
  (`anlass_art`, optional dazu eine Bezeichnung in `anlass_notiz`); die Angabe
  ist Teil der Buchung und danach unveränderlich — sie lässt sich nicht
  nachträglich auf Betrieb umstellen. Bis zu diesem Datum stand hier „mit
  Kommentar ‚Probelauf'" — ein Handgriff, den niemand ausführen konnte:
  `public.kassenabschluss` hatte keine solche Spalte, Kommentare lagen auf
  `bargeld_bewegung` und `bestand_bewegung`. Die Verfahrensdokumentation
  beschreibt das in ihrem Kapitel 2.2.
- Sicherungsjob einmal manuell ausloesen, Artefakt herunterladen und
  **tatsaechlich oeffnen**. Dazu pruefen, dass kein offenes Issue mit Label
  `sicherung` steht: Der Job meldet seit dem 16.09.2026 jeden Fehlschlag dort.
  Bis dahin stand dieser Punkt schon im Runbook und ist trotzdem zweimal
  uebersehen worden — deshalb jetzt zusaetzlich eine maschinelle Meldung.

**T-1**

- Bestand erfassen (Wareneingang oder Inventur).
- Preisliste pruefen und **von einer zweiten Person bestaetigen lassen**.
- Wechselgeld zaehlen und als Anfangsbestand hinterlegen.
- Zaehlliste drucken.

**T-0, mindestens zwei Stunden vorher**

- Auf **jedem** Geraet anmelden, einen 1-Cent-Bon buchen und sofort stornieren.
  Das ist zugleich der Beweis, dass das Supabase-Projekt wach ist.
- Verbindungsanzeige gruen.
- Letzten Lauf von `supabase-ping` und `smoke` in GitHub Actions pruefen.
- Akkus und Ladegeraete. Hotspot-Zugangsdaten notiert.
- **Gedruckte Preisliste und Strichliste auf Papier bereitlegen.** Das ist der
  Notfallplan, wenn nichts mehr geht.

**Nach der Veranstaltung**

- Kassenabschluss, Uebergabe, Ausdruck unterschreiben.
- Datenbank-Dump ziehen und ausserhalb von Supabase und GitHub ablegen.

## 4. Stoerungen

**Die Kasse laedt nicht, Fehlermeldung deutet auf keine Verbindung.**
Wahrscheinlich ist das Supabase-Projekt pausiert (N-12). Im Dashboard
reaktivieren, dauert knapp vier Minuten (am 16.09.2026 an dev gemessen: 209 und
225 Sekunden); so lange warten, bevor etwas anderes versucht wird. Dafuer muss
ein Admin **mit seinem 2FA-Geraet vor Ort** sein — das ist der Grund, warum das
in der Checkliste steht und nicht erst im Notfall bedacht wird.

**„Smoke nach Deploy“ ist rot, alle vier Tests mit Zeitüberschreitung.**
Dann hat der GitHub-Runner den Server nicht erreicht. Das kam am 20.12. und
zweimal am 22.12.2026 vor, Ursache offen. Beim dritten Mal ist belegt, dass der
Server lief und von außen erreichbar war.

1. `SCHEUNENKASSE_URL=https://kasse.opulo.de npm run e2e` am eigenen Rechner.
   Auch rot: Der Server oder die App ist gestört.
2. Lokal grün: im roten Lauf den Schritt „Verbindungsdaten bei Fehlschlag“
   lesen, **vor** einer Wiederholung (danach nur noch unter „Attempt 1“). Er
   nennt Zeit, Adresse des Runners, DNS, HTTPS und Port 80. Kommt schon bei TCP
   keine Verbindung zustande, liegt es am Netzweg oder an einem Filter davor;
   steht TCP und fehlt TLS oder die Antwort, eher am Proxy.
3. Am Server im Zugriffsprotokoll des Proxys nach der Adresse suchen, Zeiten in
   UTC (seit 22.12.2026): `docker logs coolify-proxy 2>&1 | grep '<Adresse>'`.
   Steht sie dort, kam die Anfrage an, und `DownstreamStatus` und `Duration`
   zeigen, was daraus wurde. Fehlt sie, kam keine vollständige Anfrage an. Eine
   Verbindung, die schon bei TCP oder TLS abbricht, steht nicht im Protokoll,
   das entscheidet Punkt 2. Scheitert TCP, mit Adresse und Uhrzeit bei Hostinger
   nach einem Netzfilter fragen. Ein Neustart des Proxys leert das Protokoll.
4. Den Lauf wiederholen, meist genügt ein anderer Runner.

**Ein Bon steht mit „Keine Antwort vom Server“ da.**
Einen Puffer gibt es nicht (Spezifikation N-05, Ergänzung 3.13): Der Bon liegt
nur im Bildschirm dieses Geräts. Die Seite nicht neu laden und nicht über den
Zurück-Knopf des Browsers verlassen, sonst ist er weg. Warten, bis die
Verbindung zurück ist, und „Bon erneut senden“ tippen; doppelt gebucht wird er
dabei nie. „Bon verwerfen“ nur, wenn danach niemand dieselben Getränke neu
eintippt: War der erste Bon angekommen, stünden sie sonst doppelt im Buch.

**Realtime aktualisiert nicht, alles andere geht.**
Live ist seit Ergänzung 3.10 (N-03) genau der Bestand: die Marken an den
Kacheln der Kasse und die Spalte „Bestand“ auf der Seite Bestand. Das Abo
steht in `src/data/bestandLive.ts`, der Hook in `src/lib/useLiveBestand.ts`.
Dauert ein Ausfall länger als fünf Sekunden, steht an Kasse und Bestand
„Bestand gerade nicht live. Die Zahlen sind vom letzten Laden.“ (ohne Netz
„Kein Netz. …“, Ergänzung 3.13); die Seite zeigt den zuletzt geladenen Stand,
und „Neu laden“ hilft weiter. So eingrenzen:

1. Konsole des Geräts lesen. Ein Ausfall steht dort einmal als
   `Live-Bestand: Verbindung unterbrochen …` mit dem Status (`CHANNEL_ERROR`,
   `TIMED_OUT`, `CLOSED`), ein unbrauchbares Ereignis als
   `Live-Bestand: Ereignis ohne brauchbare Zeile verworfen.` Keine Meldung
   und trotzdem keine Änderung heißt: Der Kanal steht, aber es kommt nichts an
   (weiter mit 3).
2. Die CSP prüfen: Steht `wss://<projekt-ref>.supabase.co` in
   `connect-src`? Quelle ist seit 16.12.2026 `deploy/nginx.conf`, live zählt
   die ausgelieferte Kopfzeile (`curl -sI https://kasse.opulo.de`); weichen
   beide ab, fehlt das Einspielen (Abschnitt 1.2).
   Beide Projekte stehen dort, dev (`swgzdjwxedstqaednphx`) und
   prod (`cvyvclvxoiozyskdlgxg`). Fehlt der Eintrag, blockiert der Browser die
   WebSocket; im Netzwerk-Tab steht sie dann rot unter „WS“.
3. Datenbank lesend prüfen. Alle vier Bedingungen sichert
   `supabase/tests/070_bestand.sql` zu, `db:abbild` führt die Publication mit:

   ```sql
   select tablename from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'artikel_bestand';
   select relreplident from pg_class where oid = 'public.artikel_bestand'::regclass; -- 'f'
   select policyname from pg_policies where tablename = 'artikel_bestand';      -- artikel_bestand_lesen
   select has_column_privilege('authenticated', 'public.artikel_bestand', 'menge', 'select');
   ```

   `has_table_privilege` sagt hier `false`, und das ist richtig: Das Leserecht
   ist spaltenweise vergeben. **Ohne die SELECT-Policy verwirft Supabase jedes
   Ereignis still**, ganz ohne Fehlermeldung.
4. Nach einer Unterbrechung lädt die Seite beim Wiederverbinden einmal den
   ganzen Bestand nach. Zeigt sie danach richtige Zahlen, aber zwischendurch
   nicht, war die Verbindung weg, nicht das Abo kaputt.

**Mails kommen nicht an** (Spezifikation 3.23, F-76).
Die Buchungen sind davon nie betroffen; es geht nur um die Benachrichtigung.
Für eine Mail mit Code oder Bestätigung gilt der nächste Punkt, nicht dieser:
Sie zählt weder im Hinweis auf „Abrechnung“ noch in der Spalte „Mails“.
So eingrenzen:

1. **Als Admin auf „Abrechnung“ schauen.** Oben stehen zwei mögliche
   Hinweise, Verwalter sehen keinen von beiden:
   - „N Mails konnten nicht zugestellt werden.“ mit dem Verweis auf „Nutzer“:
     Mails der letzten 7 Tage sind nach fünf Versuchen gescheitert. Weiter
     mit 2.
   - „Der Mailversand läuft nicht.“ mit dem Satz „Seit über 30 Minuten wartet
     eine Mail, ohne dass der Versand sie abholt. Das liegt an der
     Einrichtung, nicht an den Adressen.“: Eine Zeile ist seit über 30 Minuten
     fällig, und so lange hat `mail_abholen` keinen Lauf vermerkt
     (`private.mail_lauf`, Migration `20261127120200`). Weiter mit 5.
2. **Auf „Nutzer“ den Stand je Person lesen.** Die Spalte „Mails“ nennt unter
   dem Schalter die **letzte** Mail der Person mit Grund, als „Letzte Mail
   nicht zugestellt: …“, „Letzte Mail noch nicht zugestellt, wird wiederholt:
   …“ oder „Letzte Mail nicht verschickt: …“. Eine spätere, gelungene
   Testmail verdeckt also eine gescheiterte Mail davor; gezählt wird diese
   trotzdem, und „Erneut versuchen“ erreicht sie. Die Gründe, wörtlich aus
   `src/lib/mailinhalt.ts` und den Migrationen, und was zu tun ist:
   - „Das Postfach ist noch nicht eingerichtet.“: Runbook 1.1, Abschnitt
     „Mails aus der App“, Schritt 5.
   - „Das Postfach hat die Anmeldung abgelehnt.“: Passwort in
     `ae_localdocs/mail-postfach.json` prüfen (bei Gmail das App-Passwort),
     dann Schritt 3.
   - „Das Postfach ist nicht erreichbar.“: Host und Port 465 prüfen; sonst
     eine Störung beim Mailanbieter.
   - „Das Postfach hat die Adresse abgelehnt.“: die Kontaktadresse der Person
     bei „Bearbeiten“ prüfen.
   - „Der Versand ist gescheitert.“: ein Fehler, den die Funktion keinem der
     Sätze oben zuordnet. Das Protokoll der Funktion sagt, wo:
     `mail-versand: smtp failed <id>` (das Postfach hat anders geantwortet;
     den Grund zeigt nur das Postfach selbst, etwa als Rückläufermail),
     `mail-versand: pdf failed <id>` (das PDF ließ sich nicht bauen) oder
     `mail-versand: row failed <id>` (die Zeile selbst war unbrauchbar). Die
     Zeile wird wiederholt; bleibt der Satz, ist es ein Fehler im Code.
   - „Versand begonnen, keine Rückmeldung.“: Die Funktion hat abgeholt, aber
     nicht quittiert. Nach 5 Minuten ist die Zeile wieder fällig (womöglich
     kommt die Mail dann doppelt an, siehe „mindestens einmal“ in 1.1). Bleibt
     es dabei, die Protokolle der Funktion `mail-versand` im Dashboard lesen;
     sie nennen nur die Kennung der Zeile (`mail-versand: smtp failed <id>`
     und Ähnliches), nie Adresse oder Fehlertext.
   - „Die Daten dieser Mail passen nicht zur Versandfunktion.“: Die
     ausgelieferte Funktion ist älter als die Datenbank, meist weil ein Merge
     ein geteiltes Modul, `private.mail_daten` oder die Form von
     `bericht_daten` geändert hat, ohne dass `mail-versand` neu deployt wurde
     (1.1, „Die Funktion neu deployen“). Die Zeile zählt als Fehlversuch, nach
     fünf Versuchen im Hinweis. Abhilfe: Schritt 2 von 1.1, dann „Erneut
     versuchen“. Bleibt der Satz danach, passt die Form wirklich nicht zu
     `src/lib/mailinhalt.ts`; das ist ein Fehler im Code. Das Protokoll der
     Funktion nennt `mail-versand: content unreadable <id>`.
   - „Für diese Mail fehlt die Adresse der App (MAIL_APP_URL).“: Eine
     Bestätigungsmail (3.66) braucht den Link, und der Funktion fehlt das
     Secret `MAIL_APP_URL`. In dev ist das der Normalfall, dort gibt es keine
     feste Adresse. Abhilfe in prod: `node scripts/mail-konfig.mjs prod
     --setzen`. „Erneut versuchen“ holt Code-Mails nicht zurück; der Admin
     schickt die Bestätigung danach neu. Das Protokoll nennt
     `mail-versand: content unreadable <id>`.
   - „Versand gescheitert.“: Die Funktion hat einen Fehler gemeldet, aber
     keinen Grund mitgegeben (Ersatzsatz von `public.mail_quittieren`). Mit
     dieser Funktion kommt das nicht vor; es deutet auf einen fremden oder
     veralteten Aufrufer.
   - „In dev nicht freigegeben“: nur in dev, die Adresse fehlt in der
     Positivliste.
   - „Ohne Versand geschlossen.“: Die Funktion hat die Zeile verworfen, ohne
     einen Grund mitzugeben (Ersatzsatz von `public.mail_quittieren`). Mit
     dieser Funktion kommt auch das nicht vor.
   - „Veraltet, nicht mehr verschickt“, „Inzwischen bestätigt“, „Nicht mehr
     als Empfänger eingetragen“: gewollt, nichts zu tun.
3. **„Erneut versuchen“** oben auf „Nutzer“ macht die gescheiterten Mails der
   letzten 7 Tage wieder fällig, nachdem die Ursache behoben ist. Gegen einen
   stehenden Versand (5.) hilft der Knopf nicht: Er macht nur fällig, und
   fällig ist dann schon alles.
4. **Gar keine Zeile, obwohl jemand eingeschaltet ist.** Zuerst prüfen, ob die
   Person Empfänger ist: Schalter an, Kontaktadresse, Verwalter oder Admin,
   aktiv, Anmeldekonto. Die Mail zur Abrechnung bekommt die abrechnende Person
   nie, und ist sonst niemand eingeschaltet, entsteht keine Zeile. Danach den
   Stand lesend abfragen (1.1, „Den Stand lesen“). Fehlt die Zeile wirklich,
   hat das Einreihen beim Buchen versagt: Das steht **nur** als `warning`
   „Mailversand: …“ im Postgres-Log (Dashboard, *Logs*, Postgres, Suche nach
   „Mailversand:“), denn die Buchung darf daran nicht scheitern.
   „Mailversand: Ziel fehlt in Vault (…)“ heißt: Schritt 3 von 1.1 fehlt.
   **In dev ist eine solche Zeile kein Befund:** Jeder Lauf von
   `npm run test:db` schreibt absichtlich „Mailversand: kaputt im Anstoss“ ins
   Log (Prüfungen T6b und T6c in `supabase/tests/340_mail_ausgang.sql`, die den
   Ausnahmeblock des Anstoßes treffen).
5. **„Der Mailversand läuft nicht.“ auf „Abrechnung“, oder Zeilen stehen
   lange auf „Eine Mail wartet auf den Versand.“** Dann erreicht kein Anstoß
   die Funktion, oder sie kommt nicht bis zum Abholen. Ursachen sind
   gewöhnliche Betriebsfehler: Vault und Secret weichen nach einer Rotation
   ab, ein Deploy ohne `supabase/config.toml` hat `verify_jwt` wieder
   eingeschaltet, die Funktion ist gelöscht, oder `private.mail_daten` wirft.
   Prüfen: `node scripts/mail-konfig.mjs <projekt>` (Rückgabewert 0?), die
   Gegenprobe mit `curl` aus 1.1 (`401 0`?) und die Läufe des Zeitplans und
   die Antworten von `pg_net` lesend abfragen (1.1, „Den Stand lesen“).
   `_http_response` mit `401` heißt: Vault und Funktion tragen verschiedene
   Schlüssel, also Schritt 3. `404` heißt: Die Funktion fehlt, also Schritt 2.
   Den letzten Lauf zeigt
   `select letzter_lauf_am from private.mail_lauf` (lesend, mit
   ausdrücklicher Referenz). Der Hinweis verschwindet, sobald ein Lauf
   gelingt; geholfen hat die Abhilfe, wenn `letzter_lauf_am` danach jünger
   als 10 Minuten ist. In dev am 28.11.2026 nach dem Deploy gemessen: ein
   Anstoß von Hand, `202`, eine Sekunde später ein neuer `letzter_lauf_am`.
   **Ein alter `letzter_lauf_am` allein ist kein Befund:** Der Zeitplan ruft
   die Funktion nur, wenn etwas fällig ist, und ohne Mails ruht sie tagelang.

**Eine Mail mit Code kommt nicht an** (Rücksetzcode, Startcode oder
Bestätigung; Spezifikation 3.66). Die Seite „Passwort neu setzen“ sagt für
jeden Namen dasselbe, auch wenn keine Mail entsteht; das ist Absicht. So
eingrenzen:

1. **Spam-Ordner.** Die Person schaut zuerst dort nach; Mails eines neuen
   Absenders landen gern im Spam. Die Seite sagt das selbst („Keine Mail
   bekommen? Schau im Spam-Ordner nach oder frag einen Admin.“).
2. **Stand der Adresse auf „Nutzer“.** Ein Rücksetzcode geht nur an eine
   bestätigte Adresse. Steht dort „nicht bestätigt“ oder „keine Adresse“,
   entsteht keine Mail: Adresse eintragen, „Bestätigung schicken“ (Abschnitt
   1.1, „Rücksetzung per Mail“, Altkonten). Ein deaktiviertes Konto bekommt
   nie eine.
3. **Mehr als drei Rücksetzmails in der Stunde** für dasselbe Konto legt die
   Datenbank still nur den Code ab. Der Admin-Weg hilft dann sofort.
4. **Der Admin-Weg als Rückfall.** „Passwort zurücksetzen“ an der Zeile zeigt
   einen noch gültigen Code; geht stattdessen ein neuer per Mail, zeigt ihn
   „Code anzeigen“ im Dialog danach. Den Code vorlesen; wer ihn ansieht, wird mitgeschrieben, und ein Startcode
   bestätigt die Adresse dann nicht.
5. **Den Postausgang lesen** (nur lesend, mit ausdrücklicher Referenz):

   ```sh
   npx supabase@latest db query --remote=<ref> --read-only -o json "select anlass, versuche, letzter_versuch_am, versendet_am, verworfen_am, letzter_fehler, angelegt_am from private.mail_ausgang where anlass in ('startcode', 'ruecksetzcode', 'adresse_bestaetigen', 'passwort_geaendert', 'adresse_geaendert') order by angelegt_am desc limit 10"
   ```

   Keine Zeile: Die Datenbank hat keine Mail eingereiht (Punkt 2 oder 3),
   oder der Mailzweig des Hooks ist gescheitert. Das steht nur als `warning`
   „Rücksetzmail nicht eingereiht: …“ im Postgres-Log, denn `/recover` darf
   daran nicht scheitern. `versendet_am` gesetzt: Die Mail ist beim Postfach
   angekommen, weiter mit Punkt 1. Geschlossen mit „Code abgelaufen, ersetzt
   oder eingelöst“, „Bestätigung nicht mehr gültig“ oder „Konto deaktiviert“:
   gewollt; neu anfordern. `letzter_fehler` mit einem der Sätze aus dem
   vorigen Punkt: dort weiter. Eine Code-Mail wird nach 0, 3, 9, 18 und 30
   Minuten versucht; „Erneut versuchen“ holt keine dieser fünf Arten zurück
   (ein Code verfällt ohnehin bald). Stattdessen neu anfordern bzw. eine neue
   Bestätigung schicken.

**Ein Kassenzettel wird nicht per KI gelesen, oder über der Fortschrittsanzeige
steht „Der KI-Dienst hat nicht geantwortet. …“ bzw. „Das Limit für das Lesen
per KI ist erreicht. …“.** Das ist kein Ausfall: Die Anwendung liest dann auf
dem Gerät weiter, und die Lieferung bleibt erfassbar (Spez F-74,
Ergänzung 3.41). So eingrenzen:

1. Steht unter dem Knopf „… Das Foto bleibt auf diesem Gerät.“, ist das Lesen
   per KI für diese Seite aus: Schalter aus, Rolle unter Verwalter, oder die
   Frage beim Laden ist gescheitert (dann steht in der Konsole ein
   `console.warn`). Den Schalter lesend prüfen:
   `select aktiv, tageslimit_je_nutzer, monatslimit_anfragen from public.kassenzettel_ki_einstellung`
   (mit ausdrücklicher Referenz, wie in 1.1).
2. Die Konsole des Geräts nennt den Fehlercode (`nicht_aktiv`,
   `nicht_eingerichtet`, `limit`, `berechtigung`, `bild`, `dienst`,
   `antwort`, `zeit`), nie Bildinhalt. `nicht_eingerichtet`: Schritt 3 von
   1.1, „Kassenzettel mit KI lesen“. `limit`: den Verbrauch lesen (1.1); die
   Grenzen gelten je Kalendertag und Kalendermonat in Berlin und zählen auch
   gescheiterte Aufrufe. `dienst` oder `zeit` gehäuft: die Statusseite des
   Anbieters und das Ausgabenlimit in seiner Konsole prüfen; ein erreichtes
   Ausgabenlimit sieht hier wie `dienst` aus (abgeleitet, nicht gemessen).
   `antwort` gehäuft: Funktion und Browser prüfen vielleicht gegen
   verschiedene Fassungen von `src/lib/kassenzettelki.ts`, also Schritt 2 von
   1.1.
3. Das Protokoll der Funktion `kassenzettel-lesen` im Dashboard nennt Code,
   Status, Dauer, Tokenzahlen und Modell, nie Bild, Text oder Schlüssel.

**Kassendifferenz ist unerklaerlich.**
Zuerst die Zeile „nachtraeglich eingetroffene Bons" im Abschluss ansehen: Ein
Geraet, das erst nach dem Zaehlen wieder online ging, erklaert die Differenz
meist vollstaendig. Dann Bareinlagen, Barentnahmen und Trinkgeld pruefen.
Ein **Muster** ueber mehrere Abschlusse hinweg — konstant minus 20 Euro — ist
ein Prozessfehler, kein Diebstahl. Diese Unterscheidung entscheidet ueber den
Vereinsfrieden und gehoert ausgesprochen, bevor jemand einen Verdacht aeussert.

## 5. Wiederherstellung

Der Sicherungsjob verweist fuer diesen Ablauf auf das Runbook. Bis zum
02.09.2026 stand er hier nicht — ein Backup ohne beschriebenen Rueckweg ist
eine Vermutung.

Das Artefakt `scheunenkasse-dump` enthaelt zwei Dateien:

| Datei | Inhalt |
| --- | --- |
| `dump-schema.sql` | Schema **ohne** die Supabase-eigenen Schemata, `auth` eingeschlossen |
| `dump-daten.sql` | Daten aller Schemata, auch `auth.users` |

**Die Falle steht in der ersten Zeile der Tabelle.** `supabase db dump` nimmt
`auth` vom Schema-Dump aus. Damit fehlen darin die **beiden eigenen Trigger auf
`auth.users`** — pg_dump gibt Trigger einer Tabelle nicht aus, die es gar nicht
mitnimmt. Ihre Funktionen in `private` sind enthalten, nur ruft sie niemand mehr:

| Trigger | Funktion | Ohne ihn |
| --- | --- | --- |
| `nutzer_profil_anlegen` | `private.nutzer_profil_aus_auth_user()` | Ein neues Konto bekommt kein Profil. |
| `auth_users_passwort_geaendert` (seit 02.12.2026, Spez 3.66) | `private.passwort_geaendert_melden()` | Die Mail „Dein Passwort wurde geändert“ bleibt aus. Sie ist das Warnsignal bei einer Kontoübernahme. |

Das Tueckische daran ist, wie gut es aussieht: Alle wiederhergestellten Nutzer
haben ihr Profil, jede Anmeldung funktioniert, der Probelauf ist gruen. Erst
der **naechste** im Dashboard angelegte Nutzer bekommt kein Profil, laeuft in
`SK001` und findet eine Anwendung vor, die ihn nicht kennt — waehrend im
Dashboard alles richtig aussieht. Genau dieses Fehlerbild soll der erste
Trigger verhindern. Fehlt der zweite, fällt das nirgends auf.

Ablauf — die Schritte 1 bis 5, die Projekteinstellungen aus Schritt 6 und der
Nachweis sind **am 16.09.2026 einmal gegangen** worden, und ihre Reihenfolge ist
seit dem Abend desselben Tages die gemessene. Die Übung hatte die Rechte noch hinterher repariert; Schritt 2 stellt
sie stattdessen vorher richtig, und gemessen ist, dass das trägt (eigener
Abschnitt unten). Ein Projekt mit offenen Rechten soll keine Minute offen
stehen — mit Schritt 2 steht es keine.

**Noch nicht durchgespielt** ist, was seither dazugekommen ist: der zweite
Trigger (Schritt 4), das Eintragen der neuen Referenz (Schritt 6), Coolify und
GitHub (Schritt 7), die Edge Functions mit Vault und Secrets (Schritt 8) und die
Migrationshistorie (Schritt 10). Diese Teile sind aus Migrationen, Skripten und
Workflows abgeleitet, nicht gemessen.

**Bei der jährlichen Übung gegen ein Wegwerfprojekt** nichts am echten prod
umstellen: Die Referenz in Schritt 6 nicht eintragen und die Einstellungen dort
per `PATCH` setzen, Schritt 7 ganz auslassen, in Schritt 8 weder `mail-konfig`
noch `ki-konfig` aufrufen. Die drei Konfig-Skripte träfen mit `prod` das echte
Projekt, und mit gesetztem Postfach gingen offene Mails aus dem Dump an echte
Personen.

1. **Neues Supabase-Projekt in Frankfurt anlegen** (Abschnitt 1.1). Auf dem
   Free Tier sind zwei aktive Projekte erlaubt; dev vorher pausieren, pausierte
   Projekte zählen nicht mit. Der Zugang läuft über den **Session-Pooler,
   Port 5432**, Benutzer `postgres.<ref>` — den Host über
   `GET /v1/projects/{ref}/config/database/pooler` lesen und dort auf 5432
   ändern (die API nennt 6543, den Transaktionsmodus; `pg_dump` und `psql -f`
   brauchen sitzungsweite Zustände).
2. **Die Vorgaberechte setzen, bevor irgendein `create table` läuft.**

   ```sh
   psql "$ZIEL" -v ON_ERROR_STOP=1 -f supabase/migrations/20260902150300_grundrechte.sql
   ```

   **Dieser eine Befehl ist der Unterschied zwischen einer sicheren und einer
   offenen Wiederherstellung**, und er muss *vor* Schritt 3 stehen:
   `alter default privileges` wirkt ausschliesslich auf künftige Objekte. Läuft
   er danach, haben die 24 Tabellen aus dem Dump ihre Rechte längst
   eingesammelt und müssen einzeln geheilt werden — das ist der Rückfallweg
   weiter unten. Warum das hier überhaupt nötig ist und was der Dump nicht
   mitbringen kann, steht im Abschnitt „Der Rechte-Schritt".

   Der Eintrag überlebt Schritt 3: Der Schema-Dump legt `public` weder an noch
   löscht er es (er enthält nur `CREATE SCHEMA IF NOT EXISTS "private"`).
   Ausgerechnet diese Migration lässt sich gefahrlos erneut anwenden — im
   Gegensatz zu `20260902150200`, an der Schritt 4 scheitert.
3. **`dump-schema.sql`, dann `dump-daten.sql` einspielen.** Beide vertragen
   `ON_ERROR_STOP=1`: Der Schema-Dump lief gegen ein frisches Projekt mit
   **0 Fehlern** durch, entgegen der Erwartung, es gäbe „already exists"-Rauschen
   zu Supabase-eigenen Objekten. Jede Meldung ist deshalb ein echter Fund.
   Der Datendump beginnt mit `SET session_replication_role = replica;` — das
   setzt die Supabase-CLI selbst, nacktes `pg_dump --data-only` täte es nicht.
   Ohne diese Zeile hielten `verweigere_aenderung` und die Bestandsfortschreibung
   dagegen.

   Die 0 Fehler stammen vom 16.09.2026, also aus der Zeit vor `pg_net` und
   `pg_cron`. Nach dem Dump-Skript der CLI (3.7.0, gelesen am 21.12.2026) nimmt
   der Datendump die Schemata `cron` und `net` nicht aus; ob ihre Zeilen darin
   stehen und sich einspielen lassen, ist nicht gemessen. Den Datendump deshalb
   in einer Transaktion laden, dann bleibt bei einem Abbruch nichts halb stehen:

   ```sh
   psql "$ZIEL" -v ON_ERROR_STOP=1 -f dump-schema.sql
   psql "$ZIEL" -v ON_ERROR_STOP=1 --single-transaction -f dump-daten.sql
   ```

   Bricht der zweite Befehl an einer Anweisung zu `"cron"` oder `"net"` ab,
   diese Anweisungen aus einer Kopie der Datei nehmen und die Kopie laden. Das
   sind keine Kassendaten: `net` ist nur die Warteschlange des Versands, den
   Zeitplan stellt Schritt 8 her. Jeder andere Abbruch bleibt ein echter Fund.
4. **Die beiden Trigger auf `auth.users` nachziehen.** Nur die Trigger; ihre
   Funktionen in `private` und die Policies kommen aus dem Schema-Dump mit.

   ```sql
   create trigger nutzer_profil_anlegen
     after insert on auth.users
     for each row
     execute function private.nutzer_profil_aus_auth_user();

   create trigger auth_users_passwort_geaendert
     after update of encrypted_password on auth.users
     for each row
     execute function private.passwort_geaendert_melden();
   ```

   **Die ganze Migration `20260902150200_nutzer_profil_policies.sql` erneut
   anzuwenden geht nicht**, auch wenn es bis zum 16.09.2026 hier so stand.
   Sie bricht vorher an `create policy nutzer_profil_eigenes_lesen` ab
   (`policy … already exists`), lange bevor sie den Trigger erreicht — und der
   Abbruch käme damit aus dem **falschen** Grund. Wer ihn für den beschriebenen
   hält, hört auf, ohne den Trigger angelegt zu haben. Schlimmer noch: Der Lauf
   ist dabei **halb angewendet**, weil psql ohne Transaktionsklammer Anweisung
   für Anweisung arbeitet.
5. **Die Rechte gegenlesen.** Nach Schritt 2 ist hier nichts mehr zu tun —
   die Vorgabe steht, und sie gilt auch für alles, was zwischen Schritt 2 und
   hier noch angelegt wird —, sondern nur noch zu prüfen: das Rechteabbild aus
   dem Abschnitt „Der Rechte-Schritt", gegen prod. Antwortet prod nicht mehr,
   hilft der schnelle Blick dort; er braucht keinen Vergleich. Weicht etwas ab —
   typischerweise, weil Schritt 2 vergessen wurde —, steht dort der
   Rückfallweg.
6. **Die neue Referenz eintragen, dann die Projekteinstellungen setzen.** Die
   Helfer kennen nur `dev` und `prod`, und `prod` steht fest im Repository.
   Solange dort die alte Referenz steht, schreiben sie in das alte Projekt.
   Alle Stellen nennt `git grep -n cvyvclvxoiozyskdlgxg`; zu ändern sind

   - `scripts/auth-konfig.mjs` und `scripts/mail-konfig.mjs`, jeweils `prod` in
     `PROJEKTE` (`scripts/ki-konfig.mjs` übernimmt die Liste von dort),
   - in `.claude/skills/prod-ausrollen/` die Dateien `ausflug.sh` (`PA_PROD`),
     `gemeinsam.mjs` (`PROJEKTE`) und `SKILL.md` (Befehle),
   - `scripts/prod-ausrollen.test.mjs` und `scripts/handprobe-dev.test.mjs`,
   - `deploy/nginx.conf` (Schritt 7),
   - die Tabelle und die Befehle in diesem Runbook.

   Treffer unter `docs/superpowers/` sind Geschichte und bleiben. Danach
   `npm run test:tools`, dann die Änderungen committen. Ab hier in **diesem**
   Checkout weiterarbeiten, bis sie auf `main` sind (Schritt 7): Ein frischer
   Checkout von `main` trüge noch die alte Referenz.

   Die Projekteinstellungen sind keine Migration und reisen mit `db push` nicht
   mit. Ein frisches Projekt liegt bei allen fünf Feldern falsch:

   | Feld | Sollwert | Vorgabe eines frischen Projekts |
   | --- | --- | --- |
   | `disable_signup` | `true` | `false` |
   | `password_min_length` | `12` | `6` |
   | `hook_send_email_enabled` | `true` | `false` |
   | `hook_send_email_uri` | `pg-functions://postgres/private/auth_mail_abfangen` | `null` |
   | `rate_limit_email_sent` | `100` | `2` |

   Die letzten drei setzt `node scripts/auth-konfig.mjs prod --setzen`; ohne
   `--setzen` muss es danach mit 0 enden. Die Ausgabe nennt in der Kopfzeile die
   Referenz: Es muss die neue sein. Die ersten beiden kennt das Skript nicht:
   im Dashboard setzen (Abschnitt 1.1) oder über
   `PATCH /v1/projects/{ref}/config/auth`, und dort gegenlesen. Die Rechte, an
   denen der Hook hängt (`usage` auf `private` für `supabase_auth_admin`,
   `execute` auf `private.auth_mail_abfangen`), kommen dagegen mit dem
   Schema-Dump.
7. **Adresse, Schlüssel und CSP umstellen, dann neu bauen.** **Vorher
   Schritt 10 erledigen, wenn seit der Sicherung Migrationen nach prod gegangen
   sind:** `main` und die Funktionen erwarten sie, der Dump bringt sie nicht mit.
   Dann in dieser Reihenfolge:

   - **CSP:** in `deploy/nginx.conf` in **jedem** `location`-Block die alte
     Kennung durch die neue ersetzen, mit `https:` und `wss:`, dazu im
     Kopfkommentar. Danach auf dem Server einspielen (mit
     `scripts/set-nginx-config.sh` im Server-Repo, Abschnitt 1.2). Die CSP nennt
     in `connect-src` **zwei feste Projektkennungen**. Ohne die Änderung lädt
     die Kasse, meldet nichts und zeigt leere Listen mit stehenden
     Ladeanzeigen. Die Datei sagt das in ihrem eigenen Kommentar voraus.
   - **Coolify:** `VITE_SUPABASE_URL` und `VITE_SUPABASE_PUBLISHABLE_KEY` auf das
     neue Projekt setzen. Die CSP erlaubt nur, welches Projekt die App anspricht,
     entscheiden allein diese beiden. Vite backt sie zur Bauzeit ein, erst ein
     neuer Deploy wirkt. Was in Coolify eingetragen ist, steht nicht im
     Repository.
   - **GitHub:** die Variable `SUPABASE_URL` und die Secrets
     `SUPABASE_PUBLISHABLE_KEY` und `SUPABASE_DB_URL` nachziehen
     (Abschnitt 1.3, Werte nur über die Standardeingabe), ebenso
     `ae_localdocs/prod-db-zugang`. Sonst laufen Ping und Sicherung weiter gegen
     das alte Projekt; das neue bleibt ohne Sicherung und kann pausieren.
     `SUPABASE_ACCESS_TOKEN` und `SUPABASE_DEV_PROJECT_REF` bleiben, solange
     Konto und dev dieselben sind.
   - **Neu bauen:** die Änderungen aus Schritt 6 und die CSP auf `main` bringen;
     der Push baut neu. Danach
     *Supabase wach halten* und *Datenbanksicherung* in GitHub Actions einmal
     von Hand auslösen und das Artefakt öffnen.
8. **Edge Functions, Vault und Secrets einrichten.** Funktionen und Secrets
   stehen in keinem Dump. Auch die Vault-Einträge fehlen: Die CLI nimmt `vault`
   aus beiden Dumps aus (Dump-Skript 3.7.0). Ohne diesen Schritt fehlen
   Mailversand, Rücksetzung per Mail und Lesen per KI; für vergessene Passwörter
   bleibt dann nur der Admin-Weg. Voraussetzung ist die neue Referenz aus
   Schritt 6.

   1. Beide Funktionen aus einem sauberen Checkout von `main` deployen; die
      Einstellung `verify_jwt` kommt aus `supabase/config.toml`:

      ```sh
      export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
      npx supabase@latest functions deploy mail-versand --use-api --remote=<neue-ref> --yes
      npx supabase@latest functions deploy kassenzettel-lesen --use-api --remote=<neue-ref> --yes
      ```

      Gegenprobe ohne Schlüssel wie in Abschnitt 1.1: `POST` auf `mail-versand`
      ergibt `401 0`, `POST` auf `kassenzettel-lesen` ergibt `401`.
   2. Lesend prüfen, dass `pg_net` und `pg_cron` installiert sind und der
      Zeitplan `mail-versand-netz` in `cron.job` steht (Abfrage mit
      `erweiterungen` und `zeitplan` unter „Mails aus der App“, mit
      `--remote=<neue-ref>`). Fehlt nur der Zeitplan, im SQL-Editor des neuen
      Projekts die eine Anweisung aus `20261127120000_mails_aus_der_app.sql`
      ausführen:

      ```sql
      select cron.schedule('mail-versand-netz', '*/10 * * * *', $$select private.mail_versand_anstossen()$$);
      ```

      Fehlt eine Erweiterung, zuerst sie anlegen (`create extension` in
      derselben Datei). Die ganze Migration nicht erneut anwenden, aus demselben
      Grund wie in Schritt 4.
   3. Vault und Secrets setzen. Zuerst beide Skripte ohne `--setzen` aufrufen:
      Die Kopfzeile `=== prod (<ref>) ===` muss die neue Referenz nennen. Steht
      dort die alte, nichts setzen, sondern Schritt 6 nachholen. Dann setzen und
      gegenlesen:

      ```sh
      node scripts/mail-konfig.mjs prod --setzen
      node scripts/mail-konfig.mjs prod            # muss mit 0 enden
      node scripts/ki-konfig.mjs prod --setzen
      node scripts/ki-konfig.mjs prod              # muss mit 0 enden
      ```

      Gebraucht werden dafür `ae_localdocs/mail-postfach.json` und
      `ae_localdocs/anthropic-key`. Beide stehen nicht im Repository; ob sie noch
      vorhanden sind, vorher klären. Aus dem alten Projekt lassen sich die Werte
      nicht holen, die API gibt nur Prüfsummen heraus. **Die 0 von `mail-konfig` sagt nichts über das
      Postfach:** Alle fünf `SMTP_*` müssen als „gesetzt“ dastehen. Offene Mails
      aus dem Dump, die beim ersten Lauf höchstens sieben Tage alt sind, gehen
      danach hinaus, auch wenn das alte Projekt sie nach der Sicherung schon
      verschickt hat. Ältere schließt die Datenbank als „Veraltet, nicht mehr
      verschickt“.

   Der Schalter und die Grenzen für das Lesen per KI
   (`kassenzettel_ki_einstellung`) sind Daten und kommen mit dem Datendump.
9. **Nachweis, und zwar nicht durch Hinsehen:** einen Testnutzer anlegen und
   prüfen, dass ein Profil entsteht. Dann beide Trigger zählen:

   ```sql
   -- Muss zwei Zeilen liefern: auth_users_passwort_geaendert und
   -- nutzer_profil_anlegen. Fehlt eine, fehlt der Trigger (Schritt 4).
   select tgname from pg_trigger
    where tgrelid = 'auth.users'::regclass and not tgisinternal
    order by tgname;
   ```

   Den Mailversand belegt eine Testmail (Abschnitt 1.1, „Mails aus der App“,
   Schritt 5), das Lesen per KI die Zeile mit `ergebnis ok` beim nächsten echten
   Kassenzettel.
10. **Die Migrationshistorie nachtragen und fehlende Migrationen einspielen,**
    spätestens vor dem nächsten `db push`, bei Migrationen nach der Sicherung
    schon vor Schritt 7. Die CLI
    nimmt `supabase_migrations` aus beiden Dumps aus (Dump-Skript 3.7.0). Das
    neue Projekt führt deshalb keine Version, und `db push` hielte jede
    Migration für offen. Nachzutragen sind genau die Versionen, die beim Ziehen
    der Sicherung in prod waren, keine spätere:

    ```sh
    export SUPABASE_ACCESS_TOKEN=$(cat ae_localdocs/superbase-token)
    npx supabase@latest migration repair --status applied <versionen> --remote=<neue-ref> --yes
    npx supabase@latest db push --remote=<neue-ref> --dry-run </dev/null
    ```

    Die Zeile `Target: …` muss das neue Projekt nennen; ein blankes `--remote`
    läse das verknüpfte Projekt, also dev. Der Trockenlauf darf nur noch
    Migrationen nennen, die jünger sind als die Sicherung. Nennt er welche, sie
    jetzt mit `npx supabase@latest db push --remote=<neue-ref> --yes` einspielen
    und danach die Rechte wie in Schritt 5 gegenlesen. Welche Versionen das sind, steht nicht im
    Dump: im alten Projekt mit `migration list` lesen, solange es antwortet,
    sonst aus dem Datum des Sicherungslaufs und den Releases in `CHANGELOG.md`
    ableiten.

**Das jüngste Artefakt liegt nicht immer auf `main`.** Jeder Lauf sichert
dieselbe Produktionsdatenbank, gleich von welchem Zweig er ausgelöst wurde —
ein `--branch main`-Filter bei `gh run list` überspringt im Ernstfall also
womöglich eine frischere Kopie.

### Der Rechte-Schritt: was eine Rückspielung still verschenkt

**Eine Rückspielung gibt `anon` und `authenticated` volle Rechte auf alles in
`public`.** Gemessen am 16.09.2026 in einem Wegwerfprojekt, nicht vermutet.

Warum: Ein frisches Supabase-Projekt trägt in `pg_default_acl` einen Eintrag
`postgres | public`, der `anon` und `authenticated` alles auf neuen Tabellen,
Sequenzen und Funktionen zuteilt. `20260902150300_grundrechte.sql` nimmt ihn in
prod zurück — aber `pg_dump` schreibt nur Rechte auf, die **da sind**, nie die,
die **fehlen**. Es kann eine Vorgabe des Zielprojekts nicht zurücknehmen, von
der es nichts weiss. Jedes `create table` aus dem Dump sammelt die Rechte also
frisch ein.

**Den Dump die Vorgabe mitbringen zu lassen geht nicht**, und das ist am
16.09.2026 abends nachgemessen worden, damit es niemand ein zweites Mal
versucht: Das Artefakt enthält genau sechs `ALTER DEFAULT PRIVILEGES`-Zeilen,
und alle sechs sind additiv (`GRANT ALL ON TABLES TO "postgres"` beziehungsweise
`TO "service_role"`, dasselbe für Sequenzen und Funktionen). `pg_dump` schreibt
ACLs als Differenz zu `acldefault()`; nach `grundrechte.sql` kommt `anon` in
prods `pg_default_acl` gar nicht mehr vor, also gibt es nichts zu
differenzieren und kein `REVOKE` zu schreiben. Einen leeren ACL-Eintrag, der
eines erzwänge, kennt Postgres nicht. Deshalb steht der Vorspann im Ablauf und
nicht im Dump.

**Keine Tabelle kommt richtig an** — auch `public.nutzer_profil` nicht. Bis zum
16.09.2026 stand hier, sie sei die Ausnahme, weil ihre **Spaltenrechte**
`pg_dump` zu einem ausdrücklichen `REVOKE ALL` zwängen. Das ist am Abend
desselben Tages doppelt widerlegt worden:

- Im Sicherungsartefakt steht **kein einziges** `REVOKE ... ON TABLE`. Alle 58
  `REVOKE`-Zeilen lauten `REVOKE ALL ON FUNCTION ... FROM PUBLIC`.
- Zwei im Wegwerfprojekt nachgebaute Probetabellen — eine mit Spaltenrecht, eine
  ohne, beide nach dem Muster des Dumps — bekamen **beide** `anon=arwdDxtm`.
  Ein Spaltenrecht trägt die Tabelle nicht aus der Vorgabe heraus.

**Ein Widerspruch bleibt offen, und er steht hier, statt geglättet zu werden.**
Die Übung mass `anonym GET nutzer_profil -> 401 42501`. Mit vollen Rechten wäre
`200 []` zu erwarten gewesen: Auf der Tabelle liegt genau eine Policy,
`nutzer_profil_eigenes_lesen`, und sie gilt `to authenticated` — für `anon`
greift also keine, und das liefert null Zeilen statt eines Rechtefehlers. Die
naheliegende Erklärung, die Policy rufe etwas in `private`, trägt nicht; ihr
Ausdruck ist schlicht `auth_user_id = (select auth.uid())`. Am plausibelsten
ist, dass diese eine Zeile nach dem Pauschal-`revoke` gemessen wurde. Wer die
Sache abschliessen will, misst sie bei der nächsten Übung nach.

**Am Schaden ändert das nichts.** Auch mit vollen Rechten liest `anon` aus
`nutzer_profil` keine Zeile und schreibt keine: RLS ist an, und für `anon` gibt
es keine Policy. Die Tabelle stand im Katalog offen, nicht am Tresen.

**Was das bedeutet.** RLS und die Guards in den Funktionen halten fast überall
— gemessen mit dem öffentlichen Schlüssel: anonyme Lesezugriffe auf `bon` und
`artikel` liefern `[]`, anonyme Schreibversuche `42501`, alle 32 RPCs den
Guard-Satz `SK001`. **Eine Stelle hält nicht:**
`public.passwort_ruecksetzung` trägt konstruktionsbedingt keine RLS, ihr
einziger Schutz ist `revoke all`. In einem so wiederhergestellten Projekt liest
jeder, der die Projektadresse und den öffentlichen Schlüssel kennt — beide
stehen im ausgelieferten Bundle —, **jeden Rücksetzcode im Klartext** und
übernimmt damit jedes Konto, das Kassenleitungskonto eingeschlossen.

#### Der Hauptweg: die Vorgabe vorher setzen

Das ist Schritt 2 des Ablaufs oben, und es ist ein einziger Befehl:

```sh
psql "$ZIEL" -v ON_ERROR_STOP=1 -f supabase/migrations/20260902150300_grundrechte.sql
```

Danach sammelt kein `create table` aus dem Dump mehr etwas ein, und die Rechte
sind zu **keinem Zeitpunkt** falsch. Gemessen am 16.09.2026 abends gegen das
Wegwerfprojekt `lkshgpaejrckqadypedw`, nach `grundrechte.sql` und
`dump-schema.sql` (beide fehlerfrei), verglichen mit prod:

| Ebene | prod | Ziel | abweichende Zeilen |
| --- | --- | --- | --- |
| Tabellen/Views/Sequenzen (`relacl`) | 27 | 27 | **1**, bedeutungsgleich |
| Funktionen (`proacl`) | 58 | 58 | **0** |
| Spaltenrechte (`attacl`) | 154 | 154 | **0** |
| Vorgaberechte (`defaclacl`) | 24 | 24 | **0** |

Die eine Abweichung ist keine: `private.bon_nummer_zaehler` steht im Ziel auf
`(default)`, in prod auf `postgres=arwdDxtm/postgres` — ein leeres `relacl`
heisst „nur der Eigentümer hat Rechte", also dasselbe. In `public` trug danach
**keine** Tabelle `anon` und genau **eine** Funktion, nämlich `ping()`; die
trägt es in prod ebenso und soll es — der Wachhund
`.github/workflows/supabase-ping.yml` ruft sie unangemeldet auf, damit ein
pausiertes Projekt auffällt (Abschnitt 3).

Dieselbe Probe am Tresen statt im Katalog, mit dem öffentlichen Schlüssel des
Projekts:

    GET  passwort_ruecksetzung -> 401 42501
    GET  bon / artikel / nutzer_profil -> 401 42501
    RPC  nutzer_liste -> 401 42501 "permission denied for function nutzer_liste"

**Was der Hauptweg nicht löst.** `pg_default_acl` führt für `public` einen
zweiten Eintrag, gesetzt von `supabase_admin`, und der enthält `anon=arwdDxtm`
— in prod genauso wie in einem frischen Projekt. `postgres` ist nicht Mitglied
dieser Rolle und kann ihn nicht anfassen; er greift nur für Objekte, die
`supabase_admin` selbst anlegt, also für Tabellen aus dem Table-Editor des
Dashboards. Das steht seit dem 02.09.2026 so im Kommentar von
`20260902150300_grundrechte.sql` und bleibt, wie es ist.

#### Der Rückfallweg: falls Schritt 2 vergessen wurde

Wer den Vorspann übersieht und es erst am Rechte-Diff merkt, heilt die schon
verschenkten Rechte einzeln nach. **Das ist der Weg, der am 16.09.2026
nachmittags gemessen wurde** — er funktioniert, er ist nur umständlicher und
lässt das Projekt bis zu seinem Ende offen.

```sh
# 1. Die Vorgaberechte zurechtruecken — dasselbe wie Schritt 2 oben, nur zu
#    spaet. Ohne das reisst jede spaeter angelegte Tabelle die Luecke erneut auf.
psql "$ZIEL" -v ON_ERROR_STOP=1 -f supabase/migrations/20260902150300_grundrechte.sql

# 2. Die bereits verschenkten Rechte zuruecknehmen.
psql "$ZIEL" -v ON_ERROR_STOP=1 -c "
  revoke all on all tables    in schema public from anon, authenticated;
  revoke all on all routines  in schema public from anon, authenticated;
  revoke all on all sequences in schema public from anon, authenticated;"

# 3. Die richtigen Rechte aus dem Dump erneut anwenden. Schritt 2 nimmt auch
#    die Spaltenrechte auf nutzer_profil mit; der Dump bringt sie zurueck.
node scripts/dump-rechte-ziehen.mjs dump-schema.sql > rechte.sql
psql "$ZIEL" -v ON_ERROR_STOP=1 -f rechte.sql
```

Dieser Weg endete in der Messung mit **zwei** bedeutungsgleichen Abweichungen
statt einer — das Pauschal-`revoke` in seinem Schritt 2 nimmt die Spaltenrechte
mit, und sie kommen erst über die 322 wiederangewandten Anweisungen zurück.
Genau deshalb ist er der Rückfallweg und nicht der Hauptweg.

#### Die Abnahme — für beide Wege dieselbe

**Dafür gibt es ein Werkzeug im Repository, und zwar seit dem 03.09.2026:**
`supabase/abbild.sql`. Bis zum 16.09.2026 standen hier vier von Hand getippte
Katalogabfragen, obwohl die Datei das längst besser kann. Sie läuft ohne
Verknüpfung direkt unter `psql`:

```sh
psql "$PROD" -v ON_ERROR_STOP=1 -tAf supabase/abbild.sql > abbild-prod.txt
psql "$ZIEL" -v ON_ERROR_STOP=1 -tAf supabase/abbild.sql > abbild-ziel.txt
diff abbild-prod.txt abbild-ziel.txt
```

Warum sie den handgetippten Abfragen überlegen ist:

- Sie liest **alle vier** Katalogstellen, an denen Rechte liegen, und dazu die
  Schemarechte: `relacl`, `proacl`, **`attacl`** (Spaltenrechte — sie stehen
  nicht in `relacl`, ein Diff über Tabellenrechte allein sieht ihren Verlust
  nicht), `defaclacl` und `nspacl`.
- Sie zerlegt jede ACL mit `aclexplode` in einzelne Privilegien. Damit zählt
  die **Reihenfolge** innerhalb eines Arrays nie als Unterschied — genau das
  erzeugte am 16.09. die scheinbare Abweichung bei `public.ping()`.
- Sie filtert auf `anon`, `authenticated` und `PUBLIC`. Was `postgres` und
  `service_role` tragen, ist für diese Frage Rauschen.

**Der schnelle Blick, der genügt hätte:**

```sh
grep "an anon" abbild-ziel.txt
```

In prod sind das **genau zwei Zeilen** — `recht-funktion public.ping() an anon
= EXECUTE` und `recht-schema public an anon = USAGE`, beide gewollt. Ein
frisch zurückgespieltes Projekt ohne Schritt 2 liefert hier Dutzende. Der Fund
vom 16.09.2026 wäre mit diesem einen Befehl sofort sichtbar gewesen.

Nur die Zeilen mit `vorgaberecht` geben die ACL als Ganzes aus statt zerlegt;
dort kann eine blosse Reihenfolgeänderung im Array als Abweichung erscheinen.
In beiden Messungen des 16.09.2026 tat sie es nicht.

**Einmal jährlich tatsächlich durchspielen**, gegen ein Wegwerfprojekt. Ein
Rückweg, den niemand gegangen ist, ist keiner. Was dabei entfällt, steht vor
Schritt 1 des Ablaufs. Zuletzt: **16.09.2026**,
nächste Fälligkeit **September 2027**.

### Stand 16.09.2026 — durchgespielt

**Bis zum 16.09.2026 gab es überhaupt keine Sicherung.** Der Job
`Datenbanksicherung` war seit dem 01.09.2026 zweimal gelaufen und **beide Male
gescheitert**, weil das Secret `SUPABASE_DB_URL` nie angelegt worden war
(Abschnitt 1.3). Ohne `--db-url` fällt `pg_dump` auf den lokalen Unix-Socket
des Containers zurück; die Meldung liest sich wie ein Netzproblem. Gemerkt hat
es niemand, weil der Job seinen Fehlschlag an niemanden meldete. Die
Management-API meldete für prod `pitr_enabled: false` und **0 Backups** — es
gab weder eine eigene noch eine fremde Kopie, nur die laufende Datenbank.

Behoben am selben Tag: Datenbankpasswort von prod zurückgesetzt,
`SUPABASE_DB_URL` als Secret gesetzt (Session-Pooler, Port 5432), Lauf
`35031305544` als erster mit Artefakt. Der Job bricht jetzt mit benannter
Ursache ab bei leerem Secret oder zu kleinem Abzug und legt bei Fehlschlag ein
Issue mit Label `sicherung` an; der Meldeweg ist selbst geprüft.

**Und am Abend desselben Tages die Rückspielung selbst**, gegen das
Wegwerfprojekt `pvzeaytpfhoezfioprbw` in `eu-central-1`. Dauer 2 Stunden
45 Minuten, gut die Hälfte davon Warten auf Supabase. Gemessen:

| Prüfung | Ergebnis |
| --- | --- |
| Postgres-Fassung: neues Projekt gegen prod | `17.6.1.166` zu `17.6.1.166` — **gleich**; nicht wählbar, bei der nächsten Übung erneut zu messen |
| Schema einspielen | 0 Fehler, 24 Tabellen, 3 Views, 58 Funktionen, 46 Trigger, 33 Policies |
| Daten einspielen | 0 Fehler |
| Zeilen: Dump gegen wiederhergestelltes Projekt | 23 Tabellen, **113 zu 113**, keine Abweichung |
| Trigger auf `auth.users` vor dem Nachziehen | keiner — die Falle oben ist bestätigt |
| nachgezogener Trigger gegen prod | zeichengleich |
| Konten ohne Profil nach dem Laden | 0 |
| **neues Konto anlegen → Profil entsteht** | **ja**, Rolle `benutzer`, aktiv, Anzeigename aus `raw_user_meta_data` |
| Anmeldung und drei RPCs mit dem Nutzertoken | 200 — Verkaufspreise, Gegenzeichner, ein Abschlusszeitraum mit fünf Bons |
| Rechte gegen prod, nach der Reparatur | Tabellen 27/27, Funktionen 58/58, Spalten 154/154, Vorgaben 24/24 |
| `netlify.toml` nennt die neue Kennung | nein — die CSP-Falle ist bestätigt |
| dev nach dem Wecken | `npm run test:db` → 1507 Zusicherungen grün |

**Und am selben Abend eine zweite, kleine Messung** gegen das Wegwerfprojekt
`lkshgpaejrckqadypedw`: die Frage, ob sich die Rechtelücke an der Wurzel
schliessen lässt, statt sie zu reparieren. Sie lässt sich — der Vorspann oben
ist das Ergebnis. Sieben Minuten reine Messzeit.

Diese zweite Messung hat **nur die Rechte** geprüft: `grundrechte.sql`, dann
`dump-schema.sql`, dann die vier Katalogebenen gegen prod und die anonyme Probe
über PostgREST. Kein Datendump, kein Trigger, keine Auth-Einstellungen, keine
Anmeldung — das alles deckt die grosse Übung vom Nachmittag ab und ist hier
nicht wiederholt worden. Nebenbei fiel dabei die falsche
`nutzer_profil`-Erklärung auf (Abschnitt oben).

Der Dump enthält Namen und E-Mail-Adressen (N-08) und wurde nach der Übung
samt Zugangsdatei gelöscht. Das Wegwerfprojekt ist gelöscht, dev läuft.

**Der Ertrag der Übung ist der Rechte-Schritt oben.** Ohne sie wäre eine
Wiederherstellung technisch gelungen und hätte eine Kasse hinterlassen, aus
der jeder mit dem öffentlichen Schlüssel Rücksetzcodes liest. Kein Test
hätte das gemeldet, kein Dashboard es gezeigt. Das vollständige Protokoll
liegt ausserhalb des Repositorys in `ae_localdocs/rueckspielung-16-09-2026.md`.

Zur Einordnung: dev ist KEIN Backup von prod. Beide teilen nur das Schema;
die Daten sind verschieden.

## 6. Offene Betriebsentscheidungen

- **Genau eine Geldkassette**, unabhaengig von der Zahl der Geraete. Mehrere
  Geraete an einer Kassette sind unproblematisch; mehrere Kassetten machen die
  Differenz niemandem zurechenbar. Vor der ersten Veranstaltung mit dem
  Kassenwart abstimmen.
- **Steuerliche Einordnung.** Abschnitt 8 der Spezifikation grenzt die
  Kassensicherungsverordnung ab, das reicht aber nicht als Freibrief: Die
  Pflicht haengt am eingesetzten System, nicht an der Rechtsform. Vor der ersten
  echten Veranstaltung eine **schriftliche** Einschaetzung vom Steuerberater des
  Vereins einholen. Siehe Risikoabschnitt im Umsetzungsplan.

## 7. Mitzunehmen bei der naechsten Migration

### Erledigt: der scharfe Schnitt der Tresorübergabe (eingetragen und geschlossen 20.09.2026)

**Die Migration `20260921090000_tresoruebergabe.sql` löscht die alte Signatur
von `bargeld_buchen`.** Sie hatte vier Parameter, die neue hat sechs, und in
Postgres ist das eine andere Funktion. Ein `drop` musste sein: Bliebe die alte
mitsamt ihrem `grant execute` stehen, sähe PostgREST zwei Kandidaten (42725),
und ein alter Client buchte weiter an `p_an_tresor` vorbei. Ein Wrapper schiede
aus demselben Grund aus.

**Die Folge ist breiter, als der Anlass vermuten lässt:** Nach der Migration
scheitert **jeder** Bargeldvorgang des alten Bündels — Einlage, Entnahme und
Trinkgeld — mit 42883 beziehungsweise PGRST202, nicht nur die Tresorübergabe.

Daraus drei Regeln für diesen Deploy:

1. **Migration und Merge unmittelbar hintereinander.** Zwischen beiden ist die
   Kasse für Bargeldvorgänge blind.
2. **Niemals während einer Veranstaltung.**
3. **Der Schnitt endet nicht mit dem Merge.** Ein Tab, der das alte Bündel
   geladen hat, ruft die Vier-Parameter-Fassung weiter, bis er neu lädt. Nach
   dem Merge am **App-Chunk** der Live-Site messen, dass die neue Fassung
   ausgeliefert wird (nie am Index-Chunk — der ändert sich auch ohne neuen
   Code), und danach **jedes Gerät einmal neu laden**, bevor die nächste
   Veranstaltung beginnt.

**Stand 20.09.2026, 22:48 — zwei von drei erledigt:**

- ✅ **Migration in prod.** Beide Dateien eingespielt. Der Trockenlauf listete
  genau die zwei erwarteten Versionen; die Abnahmekriterien wurden über alle 63
  Einträge von `migration list --linked` maschinell geprüft (keine ferne Version
  ohne lokale Datei, nirgends `local != remote`). Die Abnahme ist der
  Abbild-`diff`, und er stand auf der einen erwarteten Zeile
  (`erweiterung pgtap`). In prod liegt **genau eine** `bargeld_buchen` — die
  Sechs-Parameter-Fassung, keine Waise.
- ✅ **Merge und Deploy.** Fast-Forward auf `main` (`1615616`), Netlify hat
  gebaut. Gemessen wurde **am Inhalt, nicht am Hash**: Der ausgelieferte
  App-Chunk trägt `p_an_tresor`, „Geld in den Tresor geben", `abschluss_bargeld`
  und `uebergabe_zwischen_cent`.
- ✅ **Geräte neu laden.** Vom Kassenwart bestätigt, 23:09.

  **Unabhängig belegt ist davon eines, und das gehört auseinandergehalten:** Die
  Edge-Logs von prod zeigen zwischen 22:54 und 23:07 fünf erfolgreiche Aufrufe
  von `rpc/abschluss_bargeld` (Status 200, iPhone Safari) und neun von
  `rpc/bargeld_periode`. `abschluss_bargeld` gibt es im alten Bündel überhaupt
  nicht — **mindestens ein Gerät läuft also nachweislich auf dem neuen Stand.**

  Nicht belegt ist die Umkehrung: Im selben Fenster wurde **kein einziges**
  `bargeld_buchen` versucht, weder erfolgreich noch mit PGRST202. Die Logs
  können daher nicht zeigen, dass **kein** Gerät mehr auf dem alten Bündel
  steht — dafür bräuchte es einen Versuch, den es nicht gab. Das Fehlen von
  Fehlern ist hier kein Nachweis, sondern nur das Fehlen von Verkehr.

**Zwei Messfallen, die dabei aufgefallen sind und hier stehen bleiben:**

1. **Ein HTTP 200 auf einen Asset-Pfad beweist nichts.** Die SPA-Umleitung
   liefert für jeden unbekannten Pfad die `index.html` zurück — mit Status 200
   und rund 2,7 kB. Wer den erwarteten Chunknamen so „prüft", misst den
   Fallback. Gemessen wird am **Inhalt** des Chunks, den die ausgelieferte
   `index.html` wirklich referenziert.
2. **Der Chunkname von Netlify weicht vom lokalen Bau ab**, bei identischem
   Inhalt: lokal `App-DZFWs4QZ.js`, live `App-B7yl7a-z.js`, beide 541 507 Bytes.
   Ein Hash-Vergleich gegen den eigenen `dist`-Ordner meldet deshalb „noch nicht
   live", obwohl längst deployt ist. Der CSS-Hash stimmte in beiden Umgebungen
   überein und taugt als Signal; der JS-Hash nicht.

**Geschlossen am 20.09.2026, 23:09.** Alle drei Schritte sind durch; Datenbank
und ausgeliefertes Bündel passen zusammen.

**Fürs nächste Mal, als Messhinweis:** Ob noch ein altes Bündel unterwegs ist,
lässt sich an den Edge-Logs ablesen — aber nur, wenn jemand den betroffenen Weg
auch benutzt. Die Abfrage (Feldnamen sind `request.path` und
`response.status_code`, **nicht** `path`/`status_code`; ein falscher Schlüssel
liefert eine leere Menge, die wie „keine Fehler" aussieht):

```sql
select log_attributes['request.path'] as pfad,
       log_attributes['response.status_code'] as status, count() as n
  from logs
 where source = 'edge_logs'
 group by pfad, status order by n desc
```

Vor jeder Aussage aus einem leeren Ergebnis erst eine Gegenprobe fahren, die
Zeilen liefern **muss** (`select source, count() from logs group by source`).

### Erledigt: die Backup-Rückspielung (eingetragen 15.09.2026, geschlossen 16.09.2026)

Der Eintrag lautete: Die Rückspielung ist nie geübt worden; sie braucht Docker
Desktop oder ein Wegwerfprojekt.

Geschlossen am 16.09.2026, auf dem zweiten Weg: `scheunenkasse-dev` pausiert,
Wegwerfprojekt `pvzeaytpfhoezfioprbw` in `eu-central-1` angelegt, das Artefakt
aus Lauf `35032878625` eingespielt, Nachweis geführt, Projekt gelöscht, dev
geweckt (`npm run test:db` → 1507 grün). Docker wurde nicht gebraucht; `libpq`
liegt per Homebrew bereit, nur keg-only unter `/opt/homebrew/opt/libpq/bin`.
Zahlen und Ablauf stehen in Abschnitt 5.

**Die Übung hat zwei Dinge gefunden, die niemand erwartet hatte.**

Das erste war ein Fehler in Abschnitt 5 selbst: der Trigger-Schritt (heute
Schritt 4) forderte, die Migration
`20260902150200_nutzer_profil_policies.sql` erneut anzuwenden. Das
geht nicht — sie bricht vorher an `create policy nutzer_profil_eigenes_lesen`
ab und erreicht den Trigger nie. Der Satz stand seit dem 02.09.2026 da und war
nie ausgeführt worden. **Das ist der Grund, warum Abschnitt 5 jetzt jährlich
durchgespielt werden muss und nicht nur dasteht.**

Das zweite wiegt schwerer und stand in keinem Runbook: **Eine Rückspielung
verschenkt `anon` und `authenticated` volle Rechte auf alles in `public`**,
weil pg_dump nur aufschreibt, was da ist, und nicht, was fehlt. RLS und die
Guards halten fast überall — aber `public.passwort_ruecksetzung` trägt
konstruktionsbedingt keine RLS, und in einem so wiederhergestellten Projekt
liest jeder mit dem öffentlichen Schlüssel die Rücksetzcodes im Klartext.
Abschnitt 5 hat dafür einen eigenen, geprüften Reparaturschritt bekommen,
und `scripts/dump-rechte-ziehen.mjs` trägt den fragilen Teil davon.

**Für die nächste Etappe, nicht für das Runbook:** Der Reparaturschritt
behandelt ein Symptom. Ob der Entwurf die Vorgaberechte so setzen kann, dass
der Dump sie mitbringt, gehört ueber `superpowers:brainstorming` besprochen.

### Erledigt: die stummen Workflows (eingetragen und geschlossen am 16.09.2026)

Der Eintrag lautete: Nur `backup.yml` meldet seinen Fehlschlag, `supabase-ping.yml`
und `smoke.yml` verlassen sich weiter auf die GitHub-Fehlermail an ein Konto,
in das niemand sieht.

Geschlossen am selben Tag. Das Skript liegt jetzt in der gemeinsamen Aktion
`.github/actions/fehlschlag-melden`; alle drei Workflows rufen sie mit
`if: failure()` auf, jeder unter **eigenem Label** (`sicherung`, `ping`,
`smoke`) — ein toter Ping und eine tote Sicherung sind verschiedene Notfaelle
mit verschiedenen Abschnitten hier. Entdoppelt wird je Label: bestehende offene
Meldung bekommt einen Kommentar, kein zweites Issue.

Zwei Entscheidungen, die im YAML mit Begruendung stehen:

- **`smoke` meldet nur beim geplanten Lauf.** Nach einem Push steht ein Mensch
  am Rechner, der gerade gemergt hat, und der haeufigste rote Smoke dort ist gar
  keiner — Coolify baut noch (bis 16.12.2026: Netlify). Ein Melder, der
  Fehlalarme gibt, wird ignoriert
  und meldet dann auch den echten Fall nicht mehr.
- **`ping` diagnostiziert nicht.** Der Job weiss, dass er die Datenbank nicht
  erreicht hat, nicht warum; ein pausiertes Projekt sieht von dort aus wie eine
  Netzstoerung. Der Satz im Issue sagt deshalb genau das.

Geprueft, nicht angenommen: zwei absichtliche Fehlschlaege auf einem Zweig
(Laeufe `35093982792` und `35094036178`) — der erste legte Issue #26 an, der
zweite kommentierte es. Danach alle drei Workflows gruen auf demselben Zweig
(`35094166561`, `35094173141`, `35094179867`) mit uebersprungenem Meldeschritt.
Die Probe-Commits sind entfernt und haben `main` nie erreicht.

**Eine Falle dabei:** `${{ github.token }}` in der **Beschreibung** eines
Aktionseingangs laesst die ganze Aktion nicht mehr laden — GitHub wertet auch
Beschreibungen als Ausdruck aus, und im Manifest einer Aktion gibt es keinen
`github`-Kontext. Es faellt erst zur Laufzeit auf, beim ersten Fehlschlag, den
die Aktion melden sollte (Lauf `35093901980`).

### Erledigt: der SK021-Satz (eingetragen 08.09.2026, geschlossen 11.09.2026)

Der Eintrag lautete: `20260903090000_preisaufloesung.sql:150` öffnet den
SK021-Satz mit dem richtigen Anführungszeichen und schliesst ihn mit einem
geraden, und weil die Kasse den Satz unverändert am Tresen zeigt, sei das ein
Bildschirmsatz und die Reparatur eine neue Migration.

Die Datei liest sich bis heute so und wird es immer — Migrationen sind nach dem
Deploy unveränderlich. Wirksam ist sie an dieser Stelle aber längst nicht mehr:
`20260908010000_rpc_bon_stornieren.sql:337` legt `private.preis_fuer` mit
**identischer Signatur** (`uuid, uuid, timestamptz`) per `create or replace`
neu an, und ihre Zeile 400 trägt das richtige Schlusszeichen. Sie nennt das im
Kopf selbst eine „Mitreisende Reparatur (Runbook Abschnitt 7)" — der Eintrag
war also am selben Tag erledigt, an dem er geschrieben wurde. Die spätere
Migration gewinnt auch in einer frischen Umgebung, in der die falsche Fassung
für Sekunden entsteht und dann ersetzt wird.

Nachgemessen am 11.09.2026 gegen dev: genau **eine** Fassung der Funktion, keine
zweite Überladung, Rumpf `b8081dc030931520d4ab60646a6a2bce`, und dieser Rumpf
enthält das richtige Schlusszeichen (`prosrc` geprüft, nicht die Datei). Für
prod trägt der Abbild-Vergleich vom 10.09.2026: `db:abbild` schreibt je Funktion
einen Rumpf-Hash mit, und der `diff` beider Abbilder nennt als einzige
Abweichung `erweiterung pgtap`. **Keine Umgebung endet mit dem falschen Satz,
eine Reparaturmigration wäre gegenstandslos.**

Der Eintrag hat rund einen halben Tag gekostet, nachdem er erledigt war. Wer
hier künftig etwas hinterlegt, sieht beim Abschluss der Etappe nach, ob es
unterwegs miterledigt wurde.
