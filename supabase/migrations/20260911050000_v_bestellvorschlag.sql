-- ---------------------------------------------------------------------------
-- Bestellvorschlag (F-24; Etappe 9).
--
-- DIE RECHNUNG LEBT IN POSTGRES, nicht im Browser. Nicht wegen N-07 — hier
-- wird kein Zeitraum gerechnet —, sondern weil der Monatsabschluss (F-64) sie
-- spaeter ein zweites Mal umsetzen muesste. Eine Sicht ist ausserdem per pgTAP
-- messbar, auch in den unbequemen Faellen.
--
-- ZIELBESTAND GLEICH MINDESTBESTAND IST GEPFLEGT. Wer beides auf 24 setzt,
-- sagt "halte vierundzwanzig vorraetig". Ungepflegt ist nur zielbestand
-- KLEINER als mindestbestand; der Zaehler bleibt dann strikt positiv, weil
-- menge < mindestbestand <= zielbestand gilt. Die zweite Bedingung
-- zielbestand > 0 faengt den Artikel ab, bei dem beide 0 sind und der Bestand
-- negativ ist — er erschiene sonst als gepflegt mit einer Bestellmenge, die
-- allein aus dem negativen Bestand entsteht.
--
-- KEIN BESTELLWERT IN GELD. F-24 verlangt Mengen, und einkaufspreis_cent
-- traegt fuer niemanden ein Leserecht (20260903010000_stammdaten.sql:198-221).
-- ---------------------------------------------------------------------------

create view public.v_bestellvorschlag
with (security_invoker = true) as
  select a.id              as artikel_id,
         a.bezeichnung,
         a.groesse,
         ab.menge           as bestand,
         a.mindestbestand,
         a.zielbestand,
         a.gebinde_groesse,
         (a.zielbestand >= a.mindestbestand and a.zielbestand > 0)
                            as stammdaten_gepflegt,
         case when a.zielbestand >= a.mindestbestand and a.zielbestand > 0
              then ceil((a.zielbestand - ab.menge)::numeric / a.gebinde_groesse)::integer
         end                as bestellmenge_gebinde
    from public.artikel a
    join public.artikel_bestand ab on ab.artikel_id = a.id
   where a.aktiv
     and ab.menge < a.mindestbestand;

comment on view public.v_bestellvorschlag is
  'Artikel unter Mindestbestand mit vorgeschlagener Bestellmenge (F-24). '
  'bestellmenge_gebinde ist NULL, wenn der Zielbestand nicht taugt; die Zeile '
  'erscheint dann trotzdem, weil "knapp" die wichtigere Aussage ist.';

-- Eine Sicht erbt keine Rechte. Hier genuegt select, weil sie nur liest.
grant select on public.v_bestellvorschlag to authenticated;
