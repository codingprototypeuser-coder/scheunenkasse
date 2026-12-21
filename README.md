# Scheunenkasse

Getränkekasse für den Tresen: Verkauf, Einkauf, Bestandsführung und
Kassenabschluss mit dokumentierter Tresorübergabe. Läuft im Browser auf
Mobilgeräten wie am Desktop, mehrbenutzerfähig. Kommt ohne bezahlte
Pflichtdienste aus: Supabase im kostenlosen Tarif, statische Auslieferung. Das Lesen
von Kassenzetteln per KI ist abschaltbar und kostet nach Verbrauch.

Verbindliche Anforderungsquelle ist [`spezifikation_scheunenkasse.md`](spezifikation_scheunenkasse.md).

## Stack

Vite, React 19, TypeScript, Tailwind v4 — statisch gebaut, ohne
Applikationsserver. Backend ist Supabase (Postgres, Auth, Row Level Security,
Realtime, RPC, Edge Functions) im kostenlosen Tarif. Auslieferung seit 16.12.2026 über
Coolify auf einem eigenen Server (Hostinger) unter https://kasse.opulo.de,
ausgelöst durch Push auf `main`; die alte Netlify-Adresse leitet dorthin um.

## Der wichtigste Satz zur Architektur

**Rechte setzt allein die Datenbank durch.** Die Anwendung wird als statisches
Bundle ausgeliefert; jeder kann sie lesen, den Anon-Key entnehmen und die
Supabase-API mit seinem eigenen Token direkt aufrufen. Route-Guards und
ausgegraute Schaltflächen sind Bequemlichkeit für den ehrlichen Nutzer — sie
halten niemanden auf. Zwei Edge Functions, `mail-versand` und
`kassenzettel-lesen`, halten Geheimnisse außerhalb der Datenbank. Sie sind eng
begrenzt und treffen keine Fachentscheidungen ([AGENTS.md](AGENTS.md), „Edge
Functions und Secrets“).

Durchgesetzt werden Rechte ausschließlich durch:

1. **Tabellenprivilegien** — Buchungstabellen haben für `authenticated` kein
   `insert`, `update` oder `delete`. Damit kann auch eine fehlerhafte Policy
   kein Loch reißen.
2. **Row Level Security** als zweite, unabhängige Schicht.
3. **`security definer`-Funktionen mit eigenem Rollen-Guard** — dort liegt jede
   Geschäftslogik mit Transaktionscharakter.

Wer eine neue Datenbankfunktion schreibt, beantwortet als Erstes die Frage:
*Wo steht der Guard?*

## Entwicklung

```sh
npm install
cp .env.example .env.local     # mit den Werten des DEV-Projekts fuellen
npm run dev
```

| Befehl | Zweck |
| --- | --- |
| `npm run dev` | Entwicklungsserver |
| `npm run build` | Typen prüfen und Produktionsbundle bauen |
| `npm test` | Vitest |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run lint` | oxlint |
| `npm run e2e` | Playwright gegen `SCHEUNENKASSE_URL` |
| `npm run types` | Datenbanktypen aus dem verknüpften Projekt erzeugen |

Docker wird nicht verwendet. Migrationen laufen mit
`npx supabase@latest db push --remote` gegen das verknüpfte Cloud-Projekt, erst
mit `--dry-run`, dann mit `--yes`. Nach prod nur nach dem Runbook, „Eine Etappe
nach prod bringen“. `supabase start` und `supabase db diff` brauchen Docker und
entfallen deshalb.

## Konventionen

- **Deutsch in der Oberfläche, in der Dokumentation und in Kommentaren, ebenso in
  fachlichen Bezeichnern und Dateinamen (ohne Umlaute). Englisch in technischen
  Bestandteilen wie `use…` und in Commit-Nachrichten.**
- Conventional Commits, Feature-Branch je Etappe, Fast-Forward-Merge.
  **Der Merge auf `main` ist das Deployment.**
- Beträge überall in Cent als Ganzzahl. Kein `toFixed`, kein `/ 100` und kein
  `€` außerhalb von `src/lib/money.ts`; in der Oberfläche nur `<Betrag />`.
- Auswertungszeiträume rechnet Postgres mit `at time zone 'Europe/Berlin'`,
  nicht der Browser.
- `supabase.` darf nur in `src/lib/supabase.ts`, `src/data/*` und `src/auth/*`
  vorkommen. Komponenten kennen die Datenbank nicht und sind dadurch ohne Netz
  testbar.
- Keine verändernden End-to-End-Tests gegen Produktion.

Betriebssonderfälle und Abnahmeablauf: [`docs/runbook.md`](docs/runbook.md).
