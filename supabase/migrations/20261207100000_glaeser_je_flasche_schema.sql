-- ---------------------------------------------------------------------------
-- Glaeser je Flasche: ein Getraenk, das aus der Flasche eingeschenkt wird
-- (Spezifikation 3.78, F-20, F-21, F-24, F-30).
--
-- ANLASS: Goldkrone wird als Flasche (0,7 l) eingekauft und als Doppelter
-- (4 cl) verkauft, 16 Glaeser je Flasche. In prod stand das bis hierher als
-- "Flaschen je Kasten oder Karton" = 16 — ein Umweg, der rechnerisch nur
-- stimmt, solange niemand im Einkauf die Einheit "Flaschen" waehlt (dann
-- buchte eine Flasche +1 statt +16 und schriebe den vollen Flaschenpreis als
-- Einkaufspreis je Glas fest, den jeder Bon unveraenderlich einfriert).
--
-- ZWEI FAKTOREN STATT EINES:
--   artikel.gebinde_groesse     Flaschen je Kasten oder Karton (nur Bier und
--                               Co.; der Inhaber am 07.12.2026: "Kastengroesse
--                               bezieht sich nur auf die verschiedenen
--                               Bierkaesten")
--   artikel.glaeser_je_flasche  Glaeser aus einer Flasche; 1 heisst "als ganze
--                               Flasche verkauft"
-- Ein Stueck im Bestand ist bei einem eingeschenkten Getraenk ein Glas.
--
-- EIN EINGESCHENKTES GETRAENK HAT KEINEN KASTEN: artikel_eingeschenkt_ohne_kasten
-- haelt das in der Datenbank fest, nicht nur im Formular. Ohne sie buchte ein
-- Getraenk mit 16 Glaesern und Kasten 20 je "Kasten" 320 Stueck. Die Bedingung
-- haelt fuer jede bestehende Zeile, weil glaeser_je_flasche mit 1 beginnt.
--
-- DER SCHNAPPSCHUSS AM BELEG: wareneingang_position.glaeser_je_flasche, wie
-- gebinde_groesse (F-21). Damit bleibt die Zahl der gekauften Flaschen
-- (anzahl_gebinde * gebinde_groesse) ableitbar, auch wenn das Getraenk
-- spaeter umgestellt wird; ein Pfand je Flasche rechnet mit Flaschen. Vorgabe 1
-- ist fuer jede alte Zeile wahr — erfunden wird nichts.
--
-- ADD COLUMN feuert keinen Zeilentrigger: Die Unveraenderlichkeit
-- (20260903080000_unveraenderlichkeit.sql) haengt an update/delete/truncate.
-- Vorbild: 20261129100000_einkauf_pfand_beleg.sql:38-63.
-- ---------------------------------------------------------------------------

alter table public.artikel
  add column glaeser_je_flasche integer not null default 1,
  add constraint artikel_glaeser_je_flasche_bereich
    check (glaeser_je_flasche between 1 and 1000),
  add constraint artikel_eingeschenkt_ohne_kasten
    check (glaeser_je_flasche = 1 or gebinde_groesse = 1);

comment on column public.artikel.glaeser_je_flasche is
  'Glaeser aus einer Flasche (Spez 3.78). 1 = als ganze Flasche verkauft; '
  'groesser 1 = aus der Flasche eingeschenkt, dann ist ein Stueck im Bestand ein Glas '
  'und gebinde_groesse ist 1.';

alter table public.wareneingang_position
  add column glaeser_je_flasche integer not null default 1,
  add constraint wareneingang_position_glaeser_je_flasche_bereich
    check (glaeser_je_flasche between 1 and 1000);

comment on column public.wareneingang_position.glaeser_je_flasche is
  'Schnappschuss von artikel.glaeser_je_flasche beim Buchen (Spez 3.78). '
  'In den Bestand kamen anzahl_gebinde * gebinde_groesse * glaeser_je_flasche Stueck.';

-- Die Grants sind spaltenweise (20260903010000_stammdaten.sql:218,
-- 20260903040000_einkauf.sql:165-174); eine neue Spalte hat ohne diese Zeilen
-- kein Leserecht. glaeser_je_flasche ist nicht schutzbeduerftig wie der
-- Einkaufspreis: Kasse, Einkauf und Zaehlen brauchen ihn fuer jede Rolle.
grant select (glaeser_je_flasche) on table public.artikel to authenticated;
grant select (glaeser_je_flasche) on table public.wareneingang_position to authenticated;
