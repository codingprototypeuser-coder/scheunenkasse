# Scheunenkasse — Arbeitsanweisungen

Verbindliche Anforderungsquelle: `spezifikation_scheunenkasse.md`. Wenn eine
Entscheidung von ihr abweicht, wird **die Spezifikation nachgezogen**, nicht
stillschweigend anders gebaut.

## Grundsatz: Ockhams Rasiermesser

Jede Aufgabe wird mit der einfachsten Lösung erledigt, die sie vollständig
erfüllt (vom Inhaber am 18.12.2026 festgelegt). Keine Abstraktion, kein
Werkzeug, keine Option und kein Umbau, den die Aufgabe nicht verlangt; von
zwei Erklärungen gilt zuerst die mit weniger Annahmen. Einfach heißt nicht
nachlässig: Die Regeln dieser Datei, Tests und Spezifikation gelten
unverändert, und eine Abkürzung, die eine davon bricht, ist nicht einfacher,
sondern falsch.

## Sprache

Deutsch in Oberflaeche, Dokumentation und Kommentaren. Englisch in Bezeichnern,
Dateinamen, Commit-Nachrichten und Pull-Request-Titeln. In SQL sind die
Bezeichner deutsch ohne Umlaute (`nutzer_profil`, `geaendert_am`), die
Kommentare deutsch.

**Umlaute nur dort, wo jemand liest.** Alles, was am Bildschirm erscheint —
Beschriftungen, Meldungen, Fehlertexte, Markdown im Repository — wird richtiges
Deutsch: „Bitte die Netzverbindung prüfen", nicht „pruefen". Umlautfrei bleiben
Bezeichner, Dateinamen, SQL und Codekommentare; dort sind sie eine
Kodierungsfrage und keine Sprachfrage.

**Das Zitat im Kommentar ist ausgenommen** (entschieden am 18.09.2026). Zitiert
ein Kommentar einen Bildschirmsatz — „Zurück"-Knopf, „Die Änderung wurde nicht
gespeichert" —, bleibt das Zitat, wie es am Bildschirm steht. Es zu
transliterieren machte aus ihm eine Fälschung, und an zwei Stellen ist die
Schreibweise selbst der Befund („grösser" als schweizerische Schreibung,
`180_rpc_bargeld.sql`). Gemessen an dem Tag: 35 Fundstellen im Fließtext gegen
13 in Zitaten. `npm run text:umlaute` prüft genau diese Grenze und läuft in der
CI; er liest Kommentare statt Dateien und spart Zeichenketten aus, weil jeder
Bildschirmsatz im Code zu Recht Umlaute trägt.

**Anführungszeichen: streng am Bildschirm, gelassen im Repository.** Jeder Satz,
den jemand am Gerät liest — Beschriftungen, Meldungen, Fehlertexte und die
`raise exception`-Sätze in Postgres, samt der Zitate darin — schliesst mit dem
richtigen Zeichen und nicht mit einem geraden. In Repository-Prosa (Markdown,
Entwürfe, Pläne) und in Codekommentaren ist das gerade Schlusszeichen dagegen
zugelassen.

Entschieden am 08.09.2026, nachdem die Endabnahme rund 290 Fundstellen gezählt
hatte: Die Regel schützt den Tresen, nicht den Text über ihn. Wer eine solche
Stelle in einem **Bildschirmsatz** findet, zieht sie nach; die übrigen bleiben,
wie sie sind.

## Sicherheit — die Regel, aus der alles folgt

Es gibt **keinen vertrauenswuerdigen Code ausserhalb der Datenbank**. Das Bundle
ist oeffentlich, der Anon-Key auch. Rechte werden durchgesetzt durch
Tabellenprivilegien, RLS-Policies und `security definer`-Funktionen mit eigenem
Guard — nie durch die Oberflaeche.

- Jede neue Datenbankfunktion: **Wo steht der Guard?** Das ist die erste Frage
  im Review, nicht die letzte.
- `security definer` immer mit `set search_path = ''` und vollqualifizierten
  Objektnamen. **Ausgenommen sind Konstrukte der SQL-Grammatik** — `coalesce`,
  `nullif`, `case`, `cast`: Der Parser loest sie auf, der Katalog kennt sie
  nicht. `pg_catalog.coalesce(...)` gibt es nicht, und mit leerem `search_path`
  faellt das erst zur LAUFZEIT auf (42883), nicht beim Anlegen der Funktion.
  Das Haus schreibt sie deshalb unqualifiziert, direkt neben
  `pg_catalog.btrim(...)` — am 16.09.2026 einmal falsch gemacht und von pgTAP
  gefangen.
- Jede Funktion einzeln: `revoke all ... from public, anon` und dann gezieltes
  `grant execute`. Postgres vergibt `execute` per Vorgabe an `PUBLIC`.
- Buchungstabellen bekommen **nie** Schreibprivilegien fuer `authenticated`.
- Jede View mit `with (security_invoker = true)` — ohne das laeuft sie mit den
  Rechten ihres Eigentuemers und umgeht RLS still.
- Auf `nutzer_profil` **niemals** `force row level security`. Es wuerde den
  Rollen-Helper in eine Endlosrekursion schicken und jede Abfrage der Anwendung
  mit 42P17 lahmlegen.
- Niemals Secrets in Shell-Kommandos oder Werkzeugausgaben interpolieren. Die
  Existenz einer Variable pruefen, nie ihren Wert ausgeben.
- **Der Send-E-Mail-Hook dreht die Aufrufrichtung um.** Seit Etappe 14 gibt es
  eine Funktion, die nicht die Anwendung ruft, sondern **GoTrue** — als Rolle
  `supabase_auth_admin`, vor jedem Mailversand
  (`private.auth_mail_abfangen`). Fuer sie gelten dieselben Regeln wie fuer
  jede andere: `security definer`, `set search_path = ''`, `revoke all ... from
  public, anon, authenticated` und ein einzelnes `grant execute` — hier an
  `supabase_auth_admin` und an sonst niemanden. Sie liegt in `private`, nicht
  in `public`: In `public` waere sie zusaetzlich ein PostgREST-Endpunkt.
  `supabase_auth_admin` braucht dafuer `usage` auf `private`; das ist
  unbedenklich, weil jede dortige Funktion `revoke all ... from public` traegt
  und `public` diese Rolle einschliesst — `242_passwort_ruecksetzung.sql` haelt
  die Zahl fest.
- **Der Hook und `rate_limit_email_sent` sind Projekteinstellungen, keine
  Migration.** Sie reisen mit `db push` nicht mit. Nach jedem Prod-Deploy, der
  sie beruehrt: `node scripts/auth-konfig.mjs prod` (Runbook 1.1). Wer nur den
  Hook schaltet, baut ein Projekt, das beim dritten Ruecksetzversuch eines
  Abends versagt. Seit 3.66 steht das Limit auf 100: Mit 30 liesse sich jede
  Ruecksetzung einer Stunde durch blosses Anfordern sperren.
- **Seit 3.66 reiht der Hook Mails ein** (Spezifikation 3.66, F-03). Er legt
  den Code wie bisher ohne Bedingung ab und ruft dann
  `private.ruecksetz_mail_pruefen` in `begin ... exception when others then
  raise warning ... end`. Ein Fehler dort wird **nie** zum Fehler des Hooks,
  sonst unterschiede `/recover` vorhandene von unbekannten Konten. Die
  Funktion traegt `set lock_timeout = '200ms'` in der Definition: Die
  Zeitgrenze des Hooks liegt bei etwa 2 s, und `exception when others` faengt
  einen Abbruch durch sie nicht. Empfaenger ist nie `auth.users.email`, nur die
  Kontaktadresse nach `private.ist_code_empfaenger`; ein Code steht nie im
  Postausgang, erst `private.mail_daten` liest ihn beim Abholen.
- **Wo die Guards der Funktionen aus 3.66 stehen:**
  `nutzer_startcode_schicken` und `adresse_bestaetigung_senden` pruefen im
  Rumpf auf Admin (SK001/SK002), mit `revoke all ... from public, anon` und
  `grant execute ... to authenticated`. `adresse_bestaetigen` und
  `adresse_mit_code_bestaetigen` sind **nur** fuer `authenticated` frei; ihr
  Guard ist `auth.uid()`: Sie bestaetigen allein das Profil des angemeldeten
  Kontos (SK153), denn erst die Anmeldung beweist, wem das Postfach gehoert.
  Die Helfer in `private` (`ruecksetz_mail_pruefen`, `code_mail_einreihen`,
  `ist_code_empfaenger`, die Trigger-Funktionen) tragen `revoke all ... from
  public, anon, authenticated` und kein `grant`.
- **Ein Trigger auf `auth.users`:** `auth_users_passwort_geaendert` (`after
  update of encrypted_password`) laeuft in der Transaktion von GoTrue. Seine
  Funktion `private.passwort_geaendert_melden` wirft deshalb nie (`exception
  when others then raise warning`) und wartet hoechstens 200 ms auf eine
  Sperre: Ein Fehler dort braeche jede Passwortaenderung ab.
- **Die Edge Function `mail-versand` ist die erste von zwei Ausnahmen vom
  Grundsatz** (Spezifikation 3.23, seit 28.11.2026; der Hook oben laeuft in der
  Datenbank und ist keine; die zweite ist `kassenzettel-lesen`, unten). Sie ist Code ausserhalb der Datenbank mit einem
  Geheimnis (SMTP-Passwort), und deshalb ist sie eng geschnitten: Sie
  **entscheidet nichts** ausser der dev-Liste (naechster Punkt). Empfaenger,
  Anlass und Zahlen kommen allein aus `public.mail_abholen`, Texte und PDF
  allein aus `src/lib/mailinhalt.ts`;
  quittiert wird ueber `public.mail_quittieren`. Beide Funktionen tragen
  `revoke all ... from public, anon, authenticated` und genau ein
  `grant execute ... to service_role`. **Die Grenze zieht der Code der
  Funktion:** `service_role` selbst umgeht RLS und duerfte weit mehr. Wer der
  Funktion eine eigene Regel gibt (einen Empfaenger, einen Satz, eine Zahl),
  baut den Fehler, den diese Ausnahme ausschliessen soll.
- **Wo ihr Guard steht:** Die JWT-Pruefung des Gateways ist aus
  (`verify_jwt = false` unter `[functions.mail-versand]` in
  `supabase/config.toml`; keine Person ruft sie). Den Guard traegt die Funktion
  selbst: Sie vergleicht den Kopf `x-mail-schluessel` in konstanter Zeit mit
  ihrem Secret `MAIL_SCHLUESSEL`, dem geteilten Schluessel aus Vault, den
  `private.mail_versand_anstossen` mitschickt; sonst 401 mit leerem Rumpf
  (`index.ts`). **Die einzige eigene Regel ist die Positivliste in dev**
  (`MAIL_POSITIVLISTE`, wirksam, solange `MAIL_UMGEBUNG` nicht genau `prod`
  ist): Sie schliesst eine Zeile ohne Versand („In dev nicht freigegeben“),
  ist also eine Bremse, die Versand nur verhindert, nie einen Empfaenger oder
  Text hinzufuegt (`versand.ts`, `freigegeben`).
- Ihre Secrets und die Vault-Eintraege setzt **nur**
  `node scripts/mail-konfig.mjs <dev|prod> --setzen`, per `fetch` an die
  Management-API; nie `supabase secrets set NAME=WERT` (der Wert stuende in
  `argv`). Der geteilte Schluessel entsteht in der Datenbank und steht in
  keinem SQL-Text. Funktion und Secrets reisen weder mit einer Migration noch
  mit dem Merge (Runbook 1.1). Das Skript bricht mit Exit 4 ab, sobald
  PostgREST `net` oder `cron` ausliefert: Die Rechte von `pg_net` im Schema
  `net` sind Supabase-Vorgabe und fuer `postgres` nicht entziehbar, der
  Schutz ist allein, dass dorthin kein Weg von aussen fuehrt.
- **Die Edge Function `kassenzettel-lesen` ist die zweite Ausnahme**
  (Spezifikation 3.41, Lesen per KI). Sie hält ein Geheimnis
  (`ANTHROPIC_API_KEY`) und den Dienstschlüssel und **entscheidet nichts außer
  dem Aufruf**: Wer lesen darf, ob der Schalter an ist und ob eine Grenze
  erreicht ist, sagt allein `public.kassenzettel_ki_beginnen`. Die Antwort des
  Modells ist nicht vertrauenswürdig; `pruefeKiAntwort` prüft sie in der
  Funktion und noch einmal im Browser. Mit dem Dienstschlüssel ruft sie nur
  `public.kassenzettel_ki_abschliessen` (`revoke all ... from public, anon,
  authenticated`, genau ein `grant execute ... to service_role`); auch hier
  zieht die Grenze der Code der Funktion. Wer ihr eine eigene Regel gibt (eine
  Rolle, eine Grenze, einen Satz), baut den Fehler, den diese Ausnahme
  ausschließen soll.
- **Wo ihr Guard steht:** Anders als `mail-versand` rufen sie Personen. Die
  JWT-Prüfung des Gateways ist **an** (`verify_jwt = true` unter
  `[functions.kassenzettel-lesen]`), und die Funktion ruft
  `kassenzettel_ki_beginnen` mit dem Token des Aufrufers, nie mit dem
  Dienstschlüssel. Erst deren Kennung erlaubt den Modellaufruf. **Das
  Gateway ist nur Vorsortierung, der Guard ist `kassenzettel_ki_beginnen`:**
  Gemessen am 30.11.2026 in dev kommt der öffentliche Schlüssel
  (`sb_publishable_…`) als Bearer bis in die Funktion; erst die Datenbank
  lehnt ihn ab (42501). Die
  Datenbankfehler bildet sie am SQLSTATE-Code ab, nie am Satz, und antwortet
  nur mit Codes aus `KiFehler`. Schalter und Grenzen setzt nur SQL nach dem
  Runbook, nie ein RPC. Protokolle nennen nie Bildbytes, Modelltext, Schlüssel
  oder Token.
- Ihre Secrets (`ANTHROPIC_API_KEY`, optional `KI_MODELL`) setzt **nur**
  `node scripts/ki-konfig.mjs <dev|prod> --setzen`, per `fetch` an die
  Management-API; nie `supabase secrets set NAME=WERT`. Den Schlüssel liest das
  Skript aus `ae_localdocs/anthropic-key` und gibt ihn nie aus; die Datei wird
  sonst von niemandem geöffnet (höchstens `test -s`). Funktion und Secrets
  reisen weder mit einer Migration noch mit dem Merge (Runbook 1.1,
  „Kassenzettel mit KI lesen“).

## Geld und Zeit

- Alle Betraege in **Cent als Ganzzahl**. Kein `toFixed`, kein `/ 100`, kein `€`
  ausserhalb von `src/lib/money.ts`. In der Oberflaeche nur `<Betrag cent={} />`.
- Auswertungszeitraeume rechnet **Postgres** mit `at time zone 'Europe/Berlin'`.
  Der Client uebergibt `'2026-09'`, keine UTC-Zeitstempel. Jede Berechnung im
  Browser waere eine zweite Umsetzung derselben Regel, die garantiert driftet.
- `new Date().toISOString().slice(0, 10)` ist verboten — es liefert zwischen
  0:00 und 2:00 Uhr Sommerzeit den Vortag. Stattdessen `heuteBerlin()`.
- Ein voller Zeitstempel der Gerätezeit entsteht ausschließlich in
  `geraetezeitJetzt()` (`src/lib/datetime.ts`); `toISOString()` steht sonst
  nirgends.

## Schichtung

`pages/` → `kasse/` + `bons/` + `abschluss/` + `einkauf/` + `components/` +
`data/` → `lib/`. Nie nach oben.
`supabase.` darf ausschliesslich in `src/lib/supabase.ts`, `src/data/*` und
`src/auth/*` vorkommen; Komponenten kennen die Datenbank nicht. Dazu kommt
`src/App.tsx`, das den Client einmal importiert und den Seiten als Prop
weiterreicht — es benutzt ihn nicht selbst.

`src/data/*` bezieht die Domänentypen aus `src/kasse/typen.ts`,
`src/abschluss/typen.ts` und `src/einkauf/typen.ts` nur per `import type` —
ein seitlicher Import, den der Übersetzer restlos entfernt.
`src/kasse/` importiert `components/` und `lib/`, nie `pages/`, `data/` oder
`auth/`.

`src/bons/`, `src/abschluss/` und `src/einkauf/` halten es genauso: Sie
importieren `components/` und `lib/`, nie `pages/`, `data/` oder `auth/`, und
`src/data/*` bezieht seine Typen per `import type` daraus. Ein Laufzeitwert
geht diesen Weg **nicht** — die Erlaubnis beruht darauf, dass der Übersetzer
den Typimport restlos entfernt.

`src/preisliste/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/preisliste.ts` bezieht
seine Typen (`Wiederholungsregel`) per `import type` daraus.

`src/auswertung/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/auswertung.ts` bezieht
seine Typen per `import type` daraus.

`src/inventur/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/inventur.ts` bezieht
seine Typen per `import type` daraus.

`src/nutzer/` hält es genauso: Es importiert `components/` und `lib/`,
nie `pages/`, `data/` oder `auth/`, und `src/data/nutzerVerwaltung.ts` bezieht
seine Typen per `import type` daraus.

`src/hilfe/` hält es genauso: Es importiert `components/` und `lib/`, nie
`pages/`, `data/` oder `auth/`. Es hat keinen Gegenpart in `src/data/` — die
Hilfe liest keine Daten, sie hält Text. Die Rollenfilterung liegt in
`src/pages/Hilfe.tsx`; die Menüliste, an der sie hängt, in
`src/lib/navigation.ts`. Dort, weil Shell und Hilfe dieselbe brauchen und
`lib/` von beiden erreichbar ist — und weil `lib/` `auth/` nicht importieren
darf, kommt die Rollenfrage als Prädikat herein (`sichtbareNavigation(darf)`),
nicht als Rollenwert.

`src/einkauf/kassenzettel/` hält es wie `src/einkauf/`: Es importiert
`components/`, `lib/` und die Geschwister in `src/einkauf/`, nie `pages/`,
`data/` oder `auth/`. Datenbankzugriffe kommen als Rückruf der Seite herein,
und `src/data/kassenzettel.ts` bezieht seine Typen per `import type` aus
`src/einkauf/kassenzettel/typen.ts`.

`src/einkauf/kassenzettel/vorlagen/` hält nur Daten: je Geschäft eine Vorlage
ohne Funktion, dazu `index.ts` mit Liste und Nachschlagen. Es importiert nur
`../typen` per `import type` und seine Geschwister; angewendet werden die
Vorlagen von `erkennung.ts` und `vorlagenleser.ts` eine Ebene höher.

`tesseract.js` wird zur Laufzeit ausschließlich in `src/lib/texterkennung.ts`
geladen, und nur per `import()`; Typpositionen (`typeof import('tesseract.js')`)
sind erlaubt, weil der Übersetzer sie entfernt. Ein statischer Import zöge die
Bibliothek in den App-Chunk. `npm run texterkennung:build` prüft am gebauten
App-Chunk und am Einstieg, dass keine Spur davon dort landet — an zwei
Kennwörtern aus tesseract.js, mit Gegenprobe am nachgeladenen Chunk.

`supabase/functions/mail-versand/` importiert aus `src/` ausschliesslich die
geteilten Module `src/lib/money.ts`, `datetime.ts`, `anlass.ts`,
`artikelname.ts`, `bargeldtext.ts`, `monatsbericht.ts` und `mailinhalt.ts`
(dazu `mailinhalt.fixtures.ts`, nur fuer `pdf_test.ts`). Diese importieren
untereinander **mit Endung `.ts`**, auch `import type`: Der Deploy buendelt
einen Import ohne Endung nicht und faellt erst dort um, nicht in Vitest oder
tsc (gemessen am 27.11.2026). `scripts/funktion-importe.mjs` haelt Liste und
Endungen fest und laeuft in `npm run test:tools`. Kein deutscher Satz in
`supabase/functions/`: Jeder Text, den jemand in Mail oder PDF liest, steht in
`src/lib/mailinhalt.ts`, wo `text:woerter`, `text:umlaute` und Vitest ihn
messen. Geprueft wird die Funktion mit
`deno check|test --frozen --config supabase/functions/mail-versand/deno.json`;
ohne `--config` nimmt Deno das `package.json` der Wurzel (TS2307).

**Die Funktion reist nicht mit dem Merge.** Sie bündelt die geteilten Module
im Stand ihres Deploys. Ändert ein Merge eines dieser Module,
`private.mail_daten` oder die Form von `bericht_daten`, wird `mail-versand`
**vor** dem Merge in dev und prod neu deployt (Runbook 1.1, „Mails aus der
App“, Schritt 2). Sonst scheitern ihre Mails mit „Die Daten dieser Mail passen
nicht zur Versandfunktion.“; sie zählen als Fehlversuch und kommen nach dem
Redeploy mit „Erneut versuchen“ zurück (Abschlussdurchsicht I-1, 28.11.2026).

`supabase/functions/kassenzettel-lesen/` importiert aus `src/`
ausschließlich `src/lib/kassenzettelki.ts`, **mit Endung `.ts`**; die Datei
selbst importiert nichts und trägt keinen Bildschirmsatz (ihr Auftrag geht an
das Modell). `scripts/funktion-importe.mjs` hält auch diese Liste fest.
Geprüft wird mit
`deno check|test --frozen --config supabase/functions/kassenzettel-lesen/deno.json`.
**Auch sie reist nicht mit dem Merge:** Ändert ein Merge
`src/lib/kassenzettelki.ts`, wird `kassenzettel-lesen` **vor** dem Merge in
dev und prod neu deployt, sonst prüfen Browser und Funktion gegen
verschiedene Fassungen des Vertrags.

`src/druck/` ist die Hülle der Druckseiten und importiert nur `components/`
und `lib/`. Die Druckseiten selbst liegen unter `src/pages/druck/`; sie
liegen als Routen **neben** `Shell`, aber innerhalb von `RequireAuth` und
`RequireRolle`. Drucktabellen tragen nie `kartenliste` — `index.css` klappt
die Klasse unter 48rem in Karten, und ein A4-Blatt ist schmaler.

## Fehler

Nie stilles Scheitern. Kein `catch {}` ohne Reaktion — wo ein Fehler wirklich
folgenlos ist, steht ein `console.warn` mit Begruendung im Kommentar. Jede Liste
hat einen Leerzustand mit Satz; eine leere Flaeche ist ein Fehler. Jede
`raise exception` in Postgres formuliert einen deutschen, am Tresen
verstaendlichen Satz, den der Client unveraendert anzeigen kann.

**Der Leerzustand ist ein Gast, kein Eigentuemer** (N-15). Ein Weg, den eine
Liste anbietet, steht dauerhaft — in der Kopfzeile oder in der Navigation; der
Leerzustand darf ihn wiederholen, nie allein tragen. Und ein Leerzweig, der nie
eintritt, ist kein Ort fuer Information: Bevor ein Satz nur dort landet, wird
gefragt, ob dieser Zweig ueberhaupt erreichbar ist. Praezedenz fuer beides:
`src/pages/verwaltung/Preislisten.tsx` — „Neu" in der Kopfzeile, im Leerzustand
noch einmal als „Sonderliste anlegen".

## Ablauf

Feature-Branch je Etappe, Conventional Commits, Fast-Forward-Merge auf `main`.
**Der Merge ist das Deployment** — danach die Live-Site laden statt einen
Deploy-Befehl zu fahren. Datenbankmigrationen gehen dem Deploy voraus, nie
umgekehrt.

**Der Commit-Typ ist die Versionsnummer** (Spezifikation 3.62). Nach jedem
Push auf `main` vergibt `.github/workflows/release.yml` die nächste Version:
`feat` hebt MINOR, `fix` und `perf` heben PATCH, `!` oder `BREAKING CHANGE:`
heben MAJOR. Ebenfalls PATCH heben `refactor`, `build`, `chore`, `style` und
jeder Revert (Spezifikation 3.63, lückenlos: jede Änderung am ausgelieferten
Programm bekommt eine Nummer). Keine Version erzeugen nur `docs`, `test` und
`ci`; eine Werkzeugänderung, die die App nicht berührt, darf `ci(...)` oder
`test(...)` heißen, im Zweifel aber ein zählender Typ. Die Action schreibt `chore(release): X.Y.Z` zurück auf `main`; vor
dem nächsten Fast-Forward-Merge also `git pull --ff-only` und den Branch
darauf rebasen. Die Version steht nie von Hand in `package.json`, und die
Release-Nachricht bekommt nie `[skip ci]` oder `[skip cd]`: Coolify überspränge den Commit, und
die Nummer in der App liefe hinterher (`scripts/release-konfig.test.mjs`).
Live ist eine Version erst, wenn die Anmeldeseite sie zeigt.
Gemessen wird das mit `npm run live:messen -- X.Y.Z --satz "…"` (ein Satz aus
„Was ist neu“, freiwillig): Das Skript liest die Nummer hinter „Version …“ aus
dem ausgelieferten Bundle, nicht irgendeine Zeichenkette X.Y.Z, und wartet,
bis Coolify den Release-Commit gebaut hat (Rückgabewert 0 live, 1 nicht live
nach der Wartezeit, 3 Site oder Text „Version …“ nicht lesbar).

**Jede Änderung an der Oberfläche bekommt einen Satz unter „Was ist neu“**
(Spezifikation 3.64; vom Inhaber am 02.12.2026 an Claude übertragen: „für
jede Änderung am Code, die die Nutzeroberfläche ändert, erstellst du die
Einträge“). Im selben PR, mit einem zählenden Commit-Typ (`feat`, `fix`, nicht `docs`: sonst
ginge der Text ohne Nummer live, und der Satz landete später unter einer
fremden Version), unter `unveroeffentlicht` in
`src/hilfe/neuigkeiten.ts`: unpersönlich wie die App, kurz, ein Satz je
Neuerung, eher Beispiel als Erklärung. Keine Versionsnummer, die setzt der
Release. Was Nutzer nicht sehen (Datenbank, Werkzeuge, Umbau ohne Wirkung),
bekommt keinen Satz. Der Teil ab `export const NEUIGKEITEN` ist strenges
JSON; Kommentare nur darüber.

Keine veraendernden End-to-End-Tests gegen Produktion.
