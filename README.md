# Scheunenkasse

Getraenkekasse fuer den Tresen: Verkauf, Einkauf, Bestandsfuehrung und
Kassenabschluss mit dokumentierter Tresoruebergabe. Laeuft im Browser auf
Mobilgeraeten wie am Desktop, mehrbenutzerfaehig, dauerhaft kostenlos betrieben.

Verbindliche Anforderungsquelle ist [`spezifikation_scheunenkasse.md`](spezifikation_scheunenkasse.md).

## Stack

Vite, React 19, TypeScript, Tailwind v4 — statisch gebaut, ohne
Applikationsserver. Backend ist Supabase (Postgres, Auth, Row Level Security,
Realtime, RPC) im kostenlosen Tarif. Auslieferung seit 16.12.2026 ueber
Coolify auf einem eigenen Server (Hostinger) unter https://kasse.opulo.de,
ausgeloest durch Push auf `main`; die alte Netlify-Adresse leitet dorthin um.

## Der wichtigste Satz zur Architektur

**Es gibt keinen vertrauenswuerdigen Code ausserhalb der Datenbank.** Die
Anwendung wird als statisches Bundle ausgeliefert; jeder kann sie lesen, den
Anon-Key entnehmen und die Supabase-API mit seinem eigenen Token direkt
aufrufen. Route-Guards und ausgegraute Schaltflaechen sind Bequemlichkeit fuer
den ehrlichen Nutzer — sie halten niemanden auf.

Durchgesetzt werden Rechte ausschliesslich durch:

1. **Tabellenprivilegien** — Buchungstabellen haben fuer `authenticated` kein
   `insert`, `update` oder `delete`. Damit kann auch eine fehlerhafte Policy
   kein Loch reissen.
2. **Row Level Security** als zweite, unabhaengige Schicht.
3. **`security definer`-Funktionen mit eigenem Rollen-Guard** — dort liegt jede
   Geschaeftslogik mit Transaktionscharakter.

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
| `npm run build` | Typen pruefen und Produktionsbundle bauen |
| `npm test` | Vitest |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run lint` | oxlint |
| `npm run e2e` | Playwright gegen `SCHEUNENKASSE_URL` |
| `npm run types` | Datenbanktypen aus dem verknuepften Projekt erzeugen |

Docker wird nicht verwendet. Migrationen laufen mit `npx supabase db push` gegen
das verknuepfte Cloud-Projekt; `supabase start` und `supabase db diff` brauchen
Docker und entfallen deshalb.

## Konventionen

- **Deutsch in der Oberflaeche, in der Dokumentation und in Kommentaren.
  Englisch in Bezeichnern, Dateinamen und Commit-Nachrichten.**
- Conventional Commits, Feature-Branch je Etappe, Fast-Forward-Merge.
  **Der Merge auf `main` ist das Deployment.**
- Betraege ueberall in Cent als Ganzzahl. Kein `toFixed`, kein `/ 100` und kein
  `€` ausserhalb von `src/lib/money.ts`; in der Oberflaeche nur `<Betrag />`.
- Auswertungszeitraeume rechnet Postgres mit `at time zone 'Europe/Berlin'`,
  nicht der Browser.
- `supabase.` darf nur in `src/lib/supabase.ts`, `src/data/*` und `src/auth/*`
  vorkommen. Komponenten kennen die Datenbank nicht und sind dadurch ohne Netz
  testbar.
- Keine veraendernden End-to-End-Tests gegen Produktion.

Betriebssonderfaelle und Abnahmeablauf: [`docs/runbook.md`](docs/runbook.md).
