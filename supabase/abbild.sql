-- ---------------------------------------------------------------------------
-- Strukturabbild der Datenbank — ein Fingerabdruck zum Vergleichen.
--
-- WOZU: Migrationen werden waehrend einer Etappe in dev als Kladde behandelt.
-- Objekte werden gedroppt, Dateien geaendert, neu eingespielt, und gelegentlich
-- wird eine Aenderung gleichwertig per `alter table` nachgereicht, weil ein
-- Zuruecksetzen alle spaeteren Fremdschluessel mitgerissen haette. Danach ist
-- plausibel, aber NICHT bewiesen, dass die Migrationsdateien allein dasselbe
-- Schema erzeugen wie das, gegen das die Tests gruen sind.
--
-- Diese Abfrage macht daraus eine Feststellung. Sie liest ausschliesslich den
-- Systemkatalog und gibt eine sortierte, zeilenweise vergleichbare Beschreibung
-- aus: Relationen, Spalten, Bedingungen, Indizes, Trigger, Policies, Funktionen,
-- Aufzaehlungen, Privilegien, Vorgaberechte, Realtime und die Aussaat.
--
-- ZWEI ANWENDUNGEN:
--   vor dem Deploy   — dev-Abbild sichern, Migrationen nach prod, prod-Abbild
--                      ziehen, beide `diff`en. Was uebrig bleibt, muss man
--                      erklaeren koennen.
--   zwischendurch    — ein Abbild gegen ein aelteres, um eine unbeabsichtigte
--                      Aenderung von Hand am Dashboard zu finden.
--   nach einer        — Abbild des wiederhergestellten Projekts gegen prod.
--   Rueckspielung       Eine Rueckspielung verschenkt sonst anon und
--                      authenticated volle Rechte auf alles in public
--                      (Runbook 5); hier faellt das als Dutzende neuer
--                      "an anon"-Zeilen auf. In prod sind es genau zwei.
--                      Die Datei laeuft dafuer auch ohne Verknuepfung:
--                      psql "$ZIEL" -tAf supabase/abbild.sql
--
-- ERWARTETE UNTERSCHIEDE zwischen dev und prod, die kein Fehler sind:
--   erweiterung  pgtap    — steht ausdruecklich nur in dev
-- Das ist die ganze Liste. Alles andere ist erklaerungsbeduerftig.
--
-- NICHT IM ABBILD (seit 20261127120000_mails_aus_der_app.sql): die Zeitplaene
-- in cron.job und die Schemas net und cron. Die Abfrage liest nur public und
-- private; die beiden Erweiterungen erscheinen als erweiterung-Zeilen
-- (pg_net in extensions, pg_cron in pg_catalog). Den einen Zeitplan
-- mail-versand-netz prueft supabase/tests/340_mail_ausgang.sql. Eine Zeile aus
-- cron.job hier braeche die Abfrage in jedem Projekt ohne pg_cron, auch bei
-- einer Rueckspielung.
--
-- DIE TESTKONTEN TAUCHEN HIER NICHT AUF, und das ist kein Versehen: Die
-- Abfrage liest den Systemkatalog und keine Daten. Die einzige Datenzeile ist
-- die Aussaat der Standardpreisliste ganz unten, und deren Kennung ist ein
-- Literal in 20260903020000_preislisten.sql — dev und prod tragen dieselbe.
-- Wer aus dem Fehlen von Nutzerzeilen schliesst, es gebe in dev keine
-- Testkonten, irrt also; sie sind hier schlicht nicht Gegenstand.
--
-- Die ::text-Umwandlungen an relkind, relreplident, polcmd, provolatile und
-- defaclobjtype sind Pflicht: Das sind Werte vom Typ "char" (mit
-- Anfuehrungszeichen, nicht char(n)), und fuer die ist der
-- Verkettungsoperator mehrdeutig — 42725.
--
-- Nur lesend. Keine temporaere Tabelle, keine Transaktion, kein Schreibzugriff.
--
-- Funktionsruempfe stehen als md5 statt im Klartext: Der Fingerabdruck soll
-- vergleichbar bleiben, nicht lesbar. Weicht ein Hash ab, sagt die Datei, wo
-- man nachsieht.
-- ---------------------------------------------------------------------------

-- regexp_replace ueber die fertige Zeile: Bedingungs- und Policy-Ausdruecke
-- kommen aus dem Katalog mehrzeilig zurueck, und eine mehrzeilige Zeile macht
-- den Vergleich unlesbar — ein Unterschied traefe dann irgendein Bruchstueck
-- statt des Objekts. Zusammengezogen ist jedes Objekt genau eine Zeile.
select string_agg(regexp_replace(zeile, '\s+', ' ', 'g'), E'\n'
                  order by regexp_replace(zeile, '\s+', ' ', 'g')) as abbild from (

  select 'migration     ' || version as zeile
    from supabase_migrations.schema_migrations

  union all
  select 'erweiterung   ' || e.extname || ' in ' || n.nspname
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace

  union all
  select 'schema        ' || n.nspname
    from pg_namespace n where n.nspname in ('public', 'private')

  union all
  select 'relation      ' || n.nspname || '.' || c.relname
         || ' art=' || c.relkind::text
         || ' rls=' || c.relrowsecurity::text
         || ' force=' || c.relforcerowsecurity::text
         || ' replident=' || c.relreplident::text
         || coalesce(' optionen=' || array_to_string(c.reloptions, ','), '')
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'm', 'p')

  union all
  select 'spalte        ' || n.nspname || '.' || c.relname || '.' || a.attname
         || ' typ=' || format_type(a.atttypid, a.atttypmod)
         || ' notnull=' || a.attnotnull::text
         || coalesce(' vorgabe=' || pg_get_expr(d.adbin, d.adrelid), '')
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'v', 'p')
     and a.attnum > 0 and not a.attisdropped

  union all
  select 'bedingung     ' || n.nspname || '.' || c.relname || '.' || con.conname
         || ' ' || pg_get_constraintdef(con.oid)
         || ' deferrable=' || con.condeferrable::text
         || ' deferred=' || con.condeferred::text
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private')

  union all
  select 'index         ' || pg_get_indexdef(i.indexrelid)
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private')

  -- Trigger auf auth.users gehoeren dazu: Das Profil zu jedem neuen Konto
  -- (F-02) haengt daran, und ein fehlender Trigger in prod faellt sonst erst
  -- auf, wenn der erste Nutzer sich anmeldet und kein Profil hat.
  union all
  select 'trigger       ' || n.nspname || '.' || c.relname || ' ' || pg_get_triggerdef(t.oid)
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private', 'auth') and not t.tgisinternal

  union all
  select 'policy        ' || n.nspname || '.' || c.relname || '.' || p.polname
         || ' cmd=' || p.polcmd::text
         || ' permissive=' || p.polpermissive::text
         || ' rollen=' || coalesce((select string_agg(r.rolname, '+' order by r.rolname)
                                      from pg_roles r where r.oid = any(p.polroles)), 'PUBLIC')
         || ' using=' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-')
         || ' check=' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private')

  union all
  select 'funktion      ' || n.nspname || '.' || p.proname
         || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         || ' -> ' || pg_get_function_result(p.oid)
         || ' sprache=' || l.lanname
         || ' volatil=' || p.provolatile::text
         || ' definer=' || p.prosecdef::text
         || ' config=' || coalesce(array_to_string(p.proconfig, ','), '-')
         || ' rumpf=' || md5(p.prosrc)
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
   where n.nspname in ('public', 'private')

  union all
  select 'aufzaehlung   ' || n.nspname || '.' || t.typname || ' = '
         || (select string_agg(e.enumlabel, ',' order by e.enumsortorder)
               from pg_enum e where e.enumtypid = t.oid)
    from pg_type t join pg_namespace n on n.oid = t.typnamespace
   where n.nspname in ('public', 'private') and t.typtype = 'e'

  -- Tabellenweite Rechte. Fuer anon und authenticated erwarten wir hier NICHTS
  -- ausser dem, was ausdruecklich vergeben wurde — die Rechte dieses Projekts
  -- sind spaltenweise.
  union all
  select 'recht-tabelle ' || n.nspname || '.' || c.relname
         || ' an ' || coalesce(g.grantee::regrole::text, 'PUBLIC')
         || ' = ' || g.privilege_type
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) g
   where n.nspname in ('public', 'private')
     and coalesce(g.grantee::regrole::text, 'PUBLIC') in ('anon', 'authenticated', 'PUBLIC')

  union all
  select 'recht-spalte  ' || n.nspname || '.' || c.relname || '.' || a.attname
         || ' an ' || coalesce(g.grantee::regrole::text, 'PUBLIC')
         || ' = ' || g.privilege_type
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(a.attacl) g
   where n.nspname in ('public', 'private') and a.attnum > 0 and not a.attisdropped
     and coalesce(g.grantee::regrole::text, 'PUBLIC') in ('anon', 'authenticated', 'PUBLIC')

  union all
  select 'recht-funktion ' || n.nspname || '.' || p.proname
         || '(' || pg_get_function_identity_arguments(p.oid) || ')'
         || ' an ' || coalesce(g.grantee::regrole::text, 'PUBLIC')
         || ' = ' || g.privilege_type
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral aclexplode(p.proacl) g
   where n.nspname in ('public', 'private')
     and coalesce(g.grantee::regrole::text, 'PUBLIC') in ('anon', 'authenticated', 'PUBLIC')

  union all
  select 'recht-schema  ' || n.nspname
         || ' an ' || coalesce(g.grantee::regrole::text, 'PUBLIC')
         || ' = ' || g.privilege_type
    from pg_namespace n
    cross join lateral aclexplode(n.nspacl) g
   where n.nspname in ('public', 'private')
     and coalesce(g.grantee::regrole::text, 'PUBLIC') in ('anon', 'authenticated', 'PUBLIC')

  -- Die Vorgaberechte. 20260902150300_grundrechte.sql haengt daran, und ein
  -- Unterschied hier heisst: In prod bekommt die naechste Tabelle andere Rechte
  -- als in dev.
  --
  -- Als EINZIGE Rechtezeile gibt diese die ACL als Ganzes aus statt sie mit
  -- aclexplode zu zerlegen. Eine blosse Reihenfolgeaenderung im Array kann hier
  -- also als Abweichung erscheinen, wo keine ist. Das bleibt so, weil die
  -- Testfixture scripts/fixtures/abbild-dev.txt das Format festnagelt und die
  -- Zerlegung sie umschreiben wuerde — fuer ein Problem, das in beiden
  -- Messungen vom 16.09.2026 nicht aufgetreten ist.
  union all
  select 'vorgaberecht  ' || coalesce(n.nspname, '(alle)')
         || ' von ' || d.defaclrole::regrole::text
         || ' art=' || d.defaclobjtype::text
         || ' = ' || coalesce(array_to_string(d.defaclacl::text[], ' '), '-')
    from pg_default_acl d
    left join pg_namespace n on n.oid = d.defaclnamespace

  union all
  select 'realtime      ' || schemaname || '.' || tablename
    from pg_publication_tables where pubname = 'supabase_realtime'

  -- Die Aussaat, die eine Migration anlegt. Ohne sie ist kein Verkauf buchbar.
  union all
  select 'aussaat       preisliste ' || pl.id::text || ' "' || pl.bezeichnung
         || '" standard=' || pl.ist_standard::text || ' aktiv=' || pl.aktiv::text
    from public.preisliste pl where pl.ist_standard

) q;
