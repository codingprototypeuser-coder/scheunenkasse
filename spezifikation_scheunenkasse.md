# Spezifikation: Scheunenkasse

Version 0.4 (Entwurf zur Diskussion)
Stand: 31.08.2026
Änderung 0.4: Monatsabschluss und Inventurberichte mit Export (CSV, PDF) und direkter Druckfunktion (F-64 bis F-67, Datenmodell erweitert)
Änderung 0.3: Name der App festgelegt: Scheunenkasse
Änderung 0.2: Kostenfreier Betrieb als verbindliche Anforderung, Architektur auf statisches Hosting umgestellt (N-10 bis N-12, Abschnitt 6)

## 1. Ziel und Zweck

Die Scheunenkasse ist eine Webapplikation zur Verwaltung des Getränkeverkaufs an einem Tresen. Sie deckt den gesamten Kreislauf ab: Einkauf der Ware, Verkauf an der Kasse, Bestandsführung und den Kassenabschluss mit dokumentierter Geldübergabe an den Tresor. Für besondere Anlässe können abweichende Preislisten hinterlegt und aktiviert werden.

Die Anwendung läuft vollständig im Browser, auf Mobilgeräten wie auf Desktoprechnern, und unterstützt mehrere gleichzeitig angemeldete Nutzer mit unterschiedlichen Rollen.

## 2. Begriffe

| Begriff | Bedeutung |
| --- | --- |
| Artikel | Ein verkaufsfähiges Getränk in einer bestimmten Gebindegröße, z. B. Pils 0,33 l |
| Preisliste | Ein benannter Satz von Verkaufspreisen. Es gibt genau eine Standardliste und beliebig viele Sonderlisten |
| Bon | Ein Verkaufsvorgang mit einer oder mehreren Positionen |
| Wareneingang | Ein gebuchter Einkauf, der den Bestand erhöht |
| Bestandsbewegung | Jede Veränderung des Bestands (Verkauf, Wareneingang, Korrektur, Inventur, Schwund) |
| Kassenabschluss | Zählung des Bargelds, Abgleich mit dem Sollbestand und dokumentierte Übergabe an den Tresor |

## 3. Rollen und Berechtigungen

Es gibt drei Rollen. Jeder Nutzer hat genau eine Rolle. Die Rechte werden serverseitig über Supabase Row Level Security durchgesetzt, nicht nur in der Oberfläche.

| Funktion | Benutzer | Verwalter/Einkäufer | Admin |
| --- | --- | --- | --- |
| Verkauf an der Kasse (Bon buchen) | ja | ja | ja |
| Bestand einsehen | ja | ja | ja |
| Kassenabschluss durchführen | ja | ja | ja |
| Wareneingang buchen | nein | ja | ja |
| Artikel anlegen und pflegen | nein | ja | ja |
| Bestand korrigieren, Inventur | nein | ja | ja |
| Preislisten anlegen und ändern | nein | ja | ja |
| Preisliste an der Kasse wechseln | nein | ja | ja |
| Auswertungen einsehen | nein | ja | ja |
| Nutzer verwalten, Rollen zuweisen | nein | nein | ja |
| Bons stornieren | nein | ja | ja |
| Abgeschlossene Kassenabschlüsse ändern | nein | nein | ja |

Anmerkungen zur Diskussion: Ob normale Benutzer den Kassenabschluss durchführen dürfen oder nur Verwalter, ist festzulegen. Ebenso, ob der Preislistenwechsel an der Kasse auch Benutzern erlaubt sein soll (z. B. wenn beim Vereinsabend nur ein normaler Benutzer Dienst hat). Alternativ kann die Sonderliste zeitgesteuert automatisch aktiv werden, dann entfällt das Problem meist.

## 4. Funktionale Anforderungen

### 4.1 Anmeldung und Nutzerverwaltung

- F-01: Anmeldung mit E-Mail und Passwort über Supabase Auth. Magic Link als Option.
- F-02: Neue Nutzer werden vom Admin eingeladen. Keine Selbstregistrierung.
- F-03: Jedem Nutzer ist genau eine Rolle zugeordnet (benutzer, verwalter, admin). Der Admin kann Rollen ändern und Nutzer deaktivieren.
- F-04: Die Sitzung bleibt auf dem Gerät erhalten, damit an der Kasse nicht ständig neu angemeldet werden muss. Abmelden ist jederzeit möglich.

### 4.2 Verkauf (Kasse)

- F-10: Die Kassenansicht zeigt alle aktiven Artikel gruppiert nach Kategorie als Kacheln (Touchbedienung) und alternativ als durchsuchbare Liste.
- F-11: Antippen eines Artikels fügt ihn dem aktuellen Bon hinzu. Mengen können erhöht, verringert und Positionen entfernt werden.
- F-12: Der Bon zeigt laufend die Summe. Rückgeld-Hilfe für gegebene Beträge.
- F-13: Kassieren schließt den Bon ab, speichert ihn mit Zeitstempel, Nutzer und verwendeter Preisliste und bucht den Bestand ab.
- F-14: Verwalter und Admin können einen Bon stornieren. Der Storno erzeugt einen Gegenbon und bucht den Bestand zurück. Stornos sind im Verlauf sichtbar, nichts wird gelöscht.
- F-15: Die Kasse zeigt deutlich an, welche Preisliste gerade aktiv ist. Bei aktiver Sonderliste erscheint ein farblicher Hinweis.
- F-16: Zahlart ist zunächst nur Bargeld. Das Datenmodell sieht ein Zahlartfeld vor, damit später z. B. Deckel/Anschreiben oder Kartenzahlung ergänzt werden kann.

### 4.3 Einkauf

- F-20: Verwalter erfassen Wareneingänge mit Lieferant, Datum, Artikel, Anzahl Gebinde und Preis je Gebinde. Ein Wareneingang kann mehrere Positionen haben.
- F-21: Das Buchen eines Wareneingangs erhöht den Bestand um Gebinde mal Gebindegröße und schreibt den Einkaufspreis je Einheit am Artikel fort.
- F-22: Lieferanten werden als einfache Stammdaten geführt (Name, optional Kontakt).
- F-23: Eine Liste der letzten Lieferungen ist einsehbar und filterbar nach Zeitraum, Lieferant und Artikel.
- F-24: Bestellvorschlag: Das System listet alle Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (Auffüllen bis Zielbestand, gerundet auf ganze Gebinde).

### 4.4 Bestand

- F-30: Jeder Artikel hat einen aktuellen Bestand in Einzeleinheiten, einen Mindestbestand und optional einen Zielbestand.
- F-31: Der Bestand wird ausschließlich über Bewegungen geführt (Verkauf, Wareneingang, Korrektur, Inventur, Schwund). Jede Bewegung speichert Menge, Typ, Zeitstempel, Nutzer und optional einen Kommentar. Der aktuelle Bestand ist die Summe der Bewegungen.
- F-32: Artikel unter Mindestbestand werden in Bestandsansicht und Kasse markiert.
- F-33: Inventur: Verwalter erfassen gezählte Ist-Mengen, das System bucht die Differenzen als Inventurbewegungen und protokolliert sie.
- F-34: Artikel können deaktiviert, aber nicht gelöscht werden, solange Bewegungen existieren.

### 4.5 Preislisten und Sonderpreise

- F-40: Es gibt genau eine Standardpreisliste. Sie ist immer gültig, wenn keine Sonderliste aktiv ist.
- F-41: Sonderpreislisten haben einen Namen und optional einen Gültigkeitszeitraum (von/bis mit Datum und Uhrzeit) oder eine Wiederholungsregel (z. B. jeden Freitag ab 18 Uhr).
- F-42: Eine Sonderliste muss nicht alle Artikel enthalten. Für nicht enthaltene Artikel gilt der Standardpreis.
- F-43: Aktivierung erfolgt automatisch über den Zeitraum oder manuell an der Kasse durch Verwalter oder Admin. Manuelle Aktivierung übersteuert die Automatik und wird protokolliert.
- F-44: Jeder Bon speichert, mit welcher Preisliste und zu welchen Einzelpreisen er gebucht wurde. Nachträgliche Preisänderungen verändern keine gebuchten Bons.

### 4.6 Kassenabschluss und Tresorübergabe

- F-50: Der Kassenabschluss bezieht sich auf einen Zeitraum seit dem letzten Abschluss. Das System zeigt den Sollbestand: Wechselgeldbestand plus Bargeldumsatz des Zeitraums.
- F-51: Zählprotokoll nach Stückelung (Scheine und Münzen). Das System berechnet Ist, Differenz zum Soll und den Übergabebetrag (Ist minus verbleibendes Wechselgeld).
- F-52: Die Übergabe an den Tresor wird mit Betrag, Zeitstempel und zählendem Nutzer gespeichert. Optional Gegenzeichnung durch einen zweiten Nutzer.
- F-53: Abgeschlossene Kassenabschlüsse sind unveränderlich. Nur der Admin kann einen Abschluss mit Begründung korrigieren, die Korrektur wird protokolliert.
- F-54: Verlauf aller Abschlüsse mit Soll, Ist, Differenz und Übergabebetrag ist für Verwalter und Admin einsehbar.

### 4.7 Auswertungen und Berichte

- F-60: Umsatz je Zeitraum, je Artikel und je Preisliste.
- F-61: Absatzmengen je Artikel als Rangliste.
- F-62: Einfacher Rohertrag je Artikel (Verkaufspreis minus fortgeschriebener Einkaufspreis).
- F-63: Export der Auswertungen und Bewegungsdaten als CSV.
- F-64: Monatsabschluss: Für jeden Kalendermonat kann ein Bericht erzeugt werden mit Umsatz gesamt und je Artikel, allen Wareneingängen, allen Kassenabschlüssen mit Soll, Ist und Differenz, Summe der Tresorübergaben und der Bestandsveränderung des Monats. Ein einmal erzeugter Monatsabschluss wird gespeichert und ist unveränderlich, damit spätere Buchungskorrekturen den Bericht nicht stillschweigend verändern.
- F-65: Inventurberichte: Vor der Zählung kann eine Zählliste gedruckt werden (alle aktiven Artikel mit Sollbestand und Leerspalte für die Ist-Menge). Nach der Erfassung (F-33) entsteht ein Inventurbericht mit Soll, Ist und Differenz je Artikel sowie der bewerteten Gesamtdifferenz zu Einkaufspreisen.
- F-66: Export: Monatsabschluss und Inventurbericht sind als CSV und als PDF exportierbar.
- F-67: Direkte Druckfunktion: Monatsabschluss, Inventurbericht und Zählliste haben eine Druckansicht, die direkt aus dem Browser gedruckt wird (A4 Hochformat, ohne Navigation und Bedienelemente, mit Titel, Zeitraum, Erstellungsdatum und Unterschriftszeile). Der PDF-Export nutzt dieselbe Druckansicht über die Browserfunktion Als PDF speichern, es wird kein Server für die PDF-Erzeugung benötigt.

## 5. Nicht-funktionale Anforderungen

- N-01: Responsive Design mit Mobile First. Die Kassenansicht ist für Touchbedienung auf Smartphone und Tablet ausgelegt (Zielgrößen mindestens 44 px), die Verwaltung für Desktop optimiert, aber mobil nutzbar.
- N-02: Unterstützte Browser: aktuelle Versionen von Chrome, Firefox, Edge und Safari, jeweils Desktop und Mobil. Keine browserspezifischen Funktionen ohne Fallback.
- N-03: Mehrbenutzerbetrieb: mehrere Geräte können gleichzeitig kassieren. Bestandsänderungen werden über Supabase Realtime auf allen Geräten zeitnah sichtbar.
- N-04: Eine Buchung (Bon kassieren) ist eine atomare Operation. Bon, Positionen und Bestandsbewegungen werden in einer Transaktion geschrieben (Postgres-Funktion, aufgerufen als RPC).
- N-05: Netzwerkstörung: Die Kasse zeigt den Verbindungsstatus an. Nicht übertragbare Bons bleiben lokal erhalten und werden nach Wiederverbindung gebucht. Ein vollwertiger Offlinebetrieb ist nicht Ziel der ersten Version.
- N-06: Alle Preise und Beträge werden in Cent als Ganzzahl gespeichert, um Rundungsfehler zu vermeiden. Anzeige im Format 0,00 €.
- N-07: Zeitzone Europe/Berlin für Anzeige und Auswertungszeiträume, Speicherung in UTC.
- N-08: Datenschutz: Es werden nur die für den Betrieb nötigen personenbezogenen Daten gespeichert (Name, E-Mail, Rolle, Buchungszuordnung). Hosting der Supabase-Instanz in einer EU-Region.
- N-09: Nachvollziehbarkeit vor Löschbarkeit: Buchungen, Bewegungen und Abschlüsse werden nie physisch gelöscht, sondern storniert oder korrigiert.
- N-10: Kostenfreier Betrieb: Backend und Hosting müssen dauerhaft in kostenlosen Tarifen laufen (Supabase Free Tier, kostenloses statisches Hosting). Die Architektur darf keine Komponenten voraussetzen, die einen bezahlten Server erfordern.
- N-11: Die Datenmenge muss im Supabase Free Tier bleiben (derzeit 500 MB Datenbank, 2 aktive Projekte, 50.000 monatlich aktive Nutzer). Für eine Getränkekasse mit einigen tausend Bons pro Jahr ist das unkritisch, es werden keine Dateien oder Bilder gespeichert.
- N-12: Umgang mit der Inaktivitätspause: Supabase pausiert kostenlose Projekte nach 7 Tagen ohne Datenbankaktivität. Da die Kasse zwischen Veranstaltungen länger ruhen kann, hält ein täglicher automatischer Ping (z. B. GitLab Scheduled Pipeline oder GitHub Actions Cron, ebenfalls kostenlos) das Projekt aktiv. Alternativ wird das Projekt vor einer Veranstaltung manuell im Supabase Dashboard reaktiviert, das dauert etwa eine halbe Minute.

## 6. Technische Architektur

Referenzstack, angelehnt an das Projekt Leihgabe, aber konsequent auf kostenlosen Betrieb ausgerichtet:

- Frontend: Next.js (App Router, TypeScript), Tailwind CSS. Auslieferung als eine Codebasis für alle Gerätetypen.
- Statischer Export: Das Frontend wird als rein statische Anwendung gebaut (Next.js output export). Es gibt keinen eigenen Applikationsserver und kein Server Side Rendering. Alle Daten kommen zur Laufzeit direkt aus Supabase über dessen Client-Bibliothek. Damit läuft die App auf jedem kostenlosen statischen Hosting.
- Hosting des Frontends: Netlify Free, Cloudflare Pages oder GitHub Pages, jeweils dauerhaft kostenlos für ein Projekt dieser Größe. Vercel Hobby wäre technisch ebenfalls geeignet, ist laut Nutzungsbedingungen aber auf nicht kommerzielle Nutzung beschränkt, was vorab zu prüfen wäre. Empfehlung: Netlify oder Cloudflare Pages mit automatischem Deployment aus dem Git-Repository.
- Backend: Supabase Free Tier mit Postgres, Auth, Row Level Security, Realtime und RPC-Funktionen. Kein eigener Server, keine laufenden Kosten.
- Geschäftslogik mit Transaktionscharakter (kassieren, stornieren, Wareneingang, Abschluss) liegt in Postgres-Funktionen. Das Frontend ruft sie über RPC auf, damit die Regeln auch bei mehreren Clients konsistent gelten. Das ist zugleich die Voraussetzung dafür, dass die App ohne eigenen Applikationsserver auskommt: Die Sicherheit hängt an RLS und den Datenbankfunktionen, nicht am Frontend.
- Berechtigungen: RLS-Policies je Tabelle auf Basis der Rolle im Nutzerprofil. Schreibrechte auf Stammdaten und Preislisten nur für verwalter und admin, Nutzerverwaltung nur für admin.
- Deployment: Git-Push löst den Build und die Veröffentlichung aus (Netlify bzw. Pages). Datenbankänderungen als versionierte Supabase-Migrationen im selben Repository.

## 7. Datenmodell (Entwurf)

Tabellen in snake_case, deutsche Bezeichner ohne Umlaute. Alle Tabellen mit id (uuid), erstellt_am, geaendert_am.

| Tabelle | Wichtige Felder | Zweck |
| --- | --- | --- |
| nutzer_profil | auth_user_id, anzeigename, rolle (benutzer, verwalter, admin), aktiv | Erweiterung zu Supabase Auth |
| kategorie | bezeichnung, sortierung | Gruppierung der Kacheln |
| artikel | bezeichnung, groesse, kategorie_id, gebinde_groesse, einkaufspreis_cent, mindestbestand, zielbestand, aktiv | Getränkestammdaten |
| lieferant | name, kontakt | Einkaufsquelle |
| preisliste | bezeichnung, ist_standard, gueltig_von, gueltig_bis, wiederholungsregel, aktiv | Standard- und Sonderlisten |
| preisliste_position | preisliste_id, artikel_id, preis_cent | Preis je Artikel und Liste |
| bon | nutzer_id, preisliste_id, summe_cent, zahlart, storniert_von_bon_id, kassiert_am | Verkaufsvorgang |
| bon_position | bon_id, artikel_id, menge, einzelpreis_cent | Positionen mit historischem Preis |
| wareneingang | lieferant_id, nutzer_id, lieferdatum, summe_cent | Einkaufsbeleg |
| wareneingang_position | wareneingang_id, artikel_id, anzahl_gebinde, preis_je_gebinde_cent | Einkaufspositionen |
| bestand_bewegung | artikel_id, menge, typ (verkauf, wareneingang, korrektur, inventur, schwund), referenz_id, nutzer_id, kommentar | Einzige Quelle des Bestands |
| kassenabschluss | nutzer_id, gegenzeichner_id, zeitraum_von, zeitraum_bis, soll_cent, ist_cent, wechselgeld_cent, uebergabe_cent, abgeschlossen_am | Abschluss und Tresorübergabe |
| kassenabschluss_zaehlung | kassenabschluss_id, stueckelung_cent, anzahl | Zählprotokoll |
| monatsabschluss | monat, nutzer_id, bericht_daten (jsonb), erstellt_am | Unveränderlicher Schnappschuss des Monatsberichts (F-64) |
| inventur | nutzer_id, gezaehlt_am, bemerkung | Kopf einer Inventur, Positionen laufen über bestand_bewegung (Typ inventur), der Bericht wird daraus erzeugt |

Der aktuelle Bestand je Artikel wird als View oder materialisierte Sicht über bestand_bewegung bereitgestellt.

## 8. Abgrenzung (nicht Ziel der ersten Version)

- Keine Kartenzahlung, kein Bondrucker, kein Barcode-Scanner (Datenmodell lässt Erweiterung zu).
- Kein zertifiziertes Kassensystem im Sinne der Kassensicherungsverordnung (TSE). Die App ist als Vereins- bzw. Veranstaltungskasse konzipiert. Sollte ein steuerlich relevanter Gewerbebetrieb vorliegen, ist das vor Einführung zu klären.
- Kein vollwertiger Offlinemodus, nur Überbrückung kurzer Verbindungsabbrüche (N-05).
- Keine Pfandverwaltung in Version 1, als Kandidat für Version 2 vorgemerkt.

## 9. Offene Punkte

1. Dürfen normale Benutzer den Kassenabschluss durchführen oder nur Verwalter? (Abschnitt 3)
2. Preislistenwechsel an der Kasse: nur Verwalter oder auch Benutzer, wenn keine Automatik greift?
3. Wird eine Gegenzeichnung der Tresorübergabe durch eine zweite Person verpflichtend gewünscht?
4. Sollen Deckel (Anschreiben pro Person) unterstützt werden? Das hätte Einfluss auf Datenmodell und Kassenansicht.
5. Umfang der ersten Artikelliste und der initialen Preislisten.
6. Frontend-Hosting: Netlify oder Cloudflare Pages? Beide kostenlos, Entscheidung nach vorhandenen Zugängen.
7. Inaktivitätspause: automatischer täglicher Ping oder manuelle Reaktivierung vor Veranstaltungen? (N-12)
