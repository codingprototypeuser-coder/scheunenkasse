-- ---------------------------------------------------------------------------
-- NACHTRAG VOM 11.09.2026, KEINE SCHEMAAENDERUNG. Diese Datei ist ausgeliefert
-- und laeuft nie wieder; was hier steht, ist reiner Kommentar. Er steht hier,
-- weil eine ueberholte Datei sonst nichts davon weiss und die naechste Hand
-- ihren Rumpf fuer den geltenden haelt.
--
-- private.preis_fuer AUS DIESER DATEI IST UEBERHOLT.
-- 20260908010000_rpc_bon_stornieren.sql:337 legt sie mit identischer Signatur
-- (uuid, uuid, timestamptz) per create or replace neu an; wirksam ist
-- ausschliesslich jene Fassung. Grund war ein gerades Anfuehrungszeichen im
-- SK021-Bildschirmsatz weiter unten. Alles Uebrige dieser Datei gilt.
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Preisaufloesung (F-42, F-44, F-45).
--
-- DER SERVER BESTIMMT DEN PREIS. Ermittelte ihn der Client, verkauften zwei
-- Geraete an der Fenstergrenze zu verschiedenen Preisen — Uhrabweichung,
-- veralteter Cache — und niemand merkte es, bis die Auswertung nicht aufgeht.
-- Der Client nennt beim Kassieren Mengen, niemals Preise (F-45).
--
-- Beide Funktionen nehmen einen ZEITPUNKT und nicht now(). Das ist die ganze
-- Grundlage von F-44: Ein um 19:00 kassierter, wegen Funkloch erst um 21:00
-- uebertragener Bon muss den Preis von 19:00 bekommen. Mit now() bekaeme er den
-- von 21:00, und zwar still.
--
-- WAS ETAPPE 3 UMSETZT UND WAS NICHT — ausdruecklich, damit es niemand fuer
-- fertig haelt:
--
--   aktive_preisliste traegt bereits die endgueltige Signatur, aber nur das
--   LETZTE Glied der Reihenfolge aus F-45. Vollstaendig lautet sie: manuelle
--   Uebersteuerung, absolutes Zeitfenster, Wiederholungsregel, Standardliste.
--   Etappe 10 setzt die ersten drei davor; die Aufrufer bleiben unveraendert.
--
--   Das ist gefahrlos, und zwar nicht aus Zuversicht: Bis Etappe 10 gibt es
--   auf preisliste, preisliste_position und preisliste_uebersteuerung KEINE
--   Schreibpolicy und kein Schreibprivileg. Es kann also gar keine Sonderliste
--   und keine Uebersteuerung geben, die diese Fassung uebersaehe. Wer die
--   Schreibpolicies vorzieht, muss diese Funktion mitziehen.
--
--   preis_fuer ist dagegen VOLLSTAENDIG. Sie traegt den Rueckfall aus F-42, den
--   kassieren ab sofort braucht, und sie ist genau die Abfrage, fuer die der
--   eindeutige Index (preisliste_id, artikel_id, gueltig_ab) angelegt wurde.
--
-- Fehlercodes dieser Migration:
--   SK020  keine Standardpreisliste hinterlegt
--   SK021  fuer diesen Artikel gibt es zu diesem Zeitpunkt keinen Preis
-- ---------------------------------------------------------------------------

create or replace function private.aktive_preisliste(p_zeitpunkt timestamptz)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden uuid;
begin
  -- Reihenfolge nach F-45. Etappe 10 setzt hier drei Abfragen davor:
  --
  --   1. manuelle Uebersteuerung — die juengste Anordnung, die p_zeitpunkt
  --      noch enthaelt, geordnet nach gilt_ab desc, erstellt_am desc, id desc
  --   2. absolutes Zeitfenster    — gueltig_von <= p_zeitpunkt < gueltig_bis
  --   3. Wiederholungsregel       — und dabei HEUTE UND GESTERN pruefen: ein
  --      Fenster "Freitag 18:00 + 420 min" reicht bis Samstag 01:00, und wer
  --      am Samstag um 00:30 kassiert, muss die Freitagsregel treffen. Ohne
  --      den Blick auf den Vortag fiele der Preis um Mitternacht still auf die
  --      Standardliste zurueck.
  --
  -- p_zeitpunkt ist in dieser Fassung unbenutzt. Der Parameter steht trotzdem
  -- da: Er ist der Vertrag, nicht die Zierde. Wuerde er erst in Etappe 10
  -- ergaenzt, muesste jeder Aufrufer mitgeaendert werden — und einer wuerde
  -- vergessen und stillschweigend now() nehmen.
  select p.id into gefunden
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  return gefunden;
end;
$$;

comment on function private.aktive_preisliste(timestamptz) is
  'Welche Preisliste zu einem Zeitpunkt gilt (F-45). Etappe 3 setzt nur das '
  'letzte Glied der Reihenfolge um (Standardliste); die endgueltige Signatur '
  'steht bereits. Gefahrlos, solange es keine Schreibpolicy auf preisliste '
  'gibt — es kann bis Etappe 10 gar keine Sonderliste geben.';

revoke all on function private.aktive_preisliste(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- preis_fuer — der Einzelpreis eines Artikels in einer Liste zu einem
-- Zeitpunkt, mit dem Rueckfall aus F-42.
-- ---------------------------------------------------------------------------

create or replace function private.preis_fuer(
  p_artikel_id    uuid,
  p_preisliste_id uuid,
  p_zeitpunkt     timestamptz
)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  gefunden integer;
  standard uuid;
begin
  -- Der letzte Preisstand VOR dem Zeitpunkt, nicht der neueste ueberhaupt.
  -- Genau dafuer ist preisliste_position zeitlich gefuehrt (F-44), und genau
  -- diese Abfrage bedient der eindeutige Index
  -- (preisliste_id, artikel_id, gueltig_ab) ohne einen einzigen Sortierschritt.
  select pp.preis_cent into gefunden
    from public.preisliste_position pp
   where pp.preisliste_id = p_preisliste_id
     and pp.artikel_id    = p_artikel_id
     and pp.gueltig_ab   <= p_zeitpunkt
   order by pp.gueltig_ab desc
   limit 1;

  -- FOUND und nicht "gefunden is not null": Ein Preis von 0 ist ein PREIS —
  -- das Freigetraenk fuer die Helfer. Wer hier auf NULL prueft, wirft mitten
  -- im Betrieb ein SK021 fuer einen Artikel, dessen Preis sauber gepflegt ist.
  if found then
    return gefunden;
  end if;

  -- F-42: Eine Sonderliste muss nicht alle Artikel fuehren. Fuer die nicht
  -- enthaltenen gilt der Standardpreis — nicht "kein Preis". Ohne diesen
  -- Rueckfall muesste jede Sonderliste vollstaendig gepflegt werden, und ein
  -- neu angelegter Artikel waere waehrend jedes Fests unverkaeuflich.
  select p.id into standard
    from public.preisliste p
   where p.ist_standard;

  if not found then
    raise exception 'Es ist keine Standardpreisliste hinterlegt. Ohne sie kann die Kasse keinen Preis bestimmen.'
      using errcode = 'SK020';
  end if;

  if standard is distinct from p_preisliste_id then
    select pp.preis_cent into gefunden
      from public.preisliste_position pp
     where pp.preisliste_id = standard
       and pp.artikel_id    = p_artikel_id
       and pp.gueltig_ab   <= p_zeitpunkt
     order by pp.gueltig_ab desc
     limit 1;

    if found then
      return gefunden;
    end if;
  end if;

  -- Der Satz muss am Tresen etwas taugen, und dazu gehoert der Artikelname:
  -- "kein Preis hinterlegt" ohne zu sagen wofuer, bei achtzig Kacheln, ist
  -- keine Hilfe.
  raise exception 'Für „%" ist zum Verkaufszeitpunkt kein Preis hinterlegt. Bitte einen Preis in der Standardpreisliste eintragen.',
                  coalesce((select a.bezeichnung from public.artikel a where a.id = p_artikel_id),
                           'diesen Artikel')
    using errcode = 'SK021';
end;
$$;

comment on function private.preis_fuer(uuid, uuid, timestamptz) is
  'Einzelpreis eines Artikels in einer Liste ZUM ANGEGEBENEN ZEITPUNKT (F-44), '
  'mit Rueckfall auf die Standardliste (F-42). Nimmt einen Zeitpunkt und nicht '
  'now(), damit ein nachtraeglich uebertragener Bon den Preis seines '
  'Verkaufszeitpunkts bekommt. Wirft SK021, wenn es keinen gibt — ein Preis '
  'von 0 ist dabei ausdruecklich ein Preis.';

revoke all on function private.preis_fuer(uuid, uuid, timestamptz) from public, anon, authenticated;
