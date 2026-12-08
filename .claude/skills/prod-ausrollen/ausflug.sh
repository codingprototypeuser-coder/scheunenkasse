# Bibliothek fuer die Ausfluege nach prod (Skill prod-ausrollen, SKILL.md).
#
# Nur zum Laden per source in bash, aus der Wurzel des Checkouts, in dem der
# Etappenbranch liegt, und jeder Ausflug als EIN Aufruf:
#
#   cd <checkout> && bash -euo pipefail <<'EOF'
#   source .claude/skills/prod-ausrollen/ausflug.sh
#   pa_stand_pruefen <branch> <headRefOid>
#   pa_token_laden
#   pa_verknuepfen prod
#   ...
#   EOF
#
# WAS SIE TUT: den Stand pruefen (Branch und Commit des PR, sauberer Baum,
# frisch geholtes origin/main), den Token laden (nur die Existenz pruefen, nie
# den Wert zeigen), verknuepfen und danach die Referenz pruefen, einen trap
# EXIT setzen, der am Ende des Aufrufs wieder dev herstellt und als LETZTE
# Zeile "trap: <ref>" schreibt, und Tore, die nur bei einer Schlusszeile
# "ok ..." weiterlassen.
#
# WAS SIE NICHT TUT: einspielen, deployen, mergen. Diese Befehle stehen
# woertlich in dem Aufruf, den Claude erst nach dem Wort des Inhabers ausfuehrt
# (SKILL.md, "Die Schranke"). Ein Test in scripts/prod-ausrollen.test.mjs
# haelt fest, dass sie hier nicht stehen.
#
# NUR BASH. zsh fuehrt einen EXIT-trap bei SIGTERM und SIGINT nicht aus; prod
# blieb dann verknuepft (gemessen am 08.12.2026, zsh 5.9). bash 3.2 fuehrt ihn
# bei SIGTERM, SIGHUP und SIGINT an die Prozessgruppe aus (gemessen am selben
# Tag; die Tests halten es fest). Deshalb bricht das Laden in jeder anderen
# Shell ab, bevor ein trap steht. Alle Bloecke im SKILL.md starten
# bash -euo pipefail.
#
# DER TRAP WIRD BEIM LADEN GESETZT, auf oberster Ebene dieser Datei, und gilt
# bis zum Ende der Shell. Er verknuepft nur zurueck nach dev, wenn
# pa_verknuepfen lief oder die Referenz nicht dev ist; sonst schreibt er nur
# "trap: <ref>" und kostet keinen Aufruf der CLI. Steht danach nicht dev,
# endet die Shell mit einem Rueckgabewert ungleich 0: mit 1, oder mit dem des
# Aufrufs, wenn der schon ungleich 0 war. Entschieden wird am Rueckgabewert,
# nicht am Text.
#
# Der trap wirkt nur in der Shell, die ihn setzt, und jeder Bash-Aufruf von
# Claude Code ist eine neue Shell. Deshalb ist jeder Ausflug genau ein Aufruf.
#
# Bei einem Abbruch rufen die Funktionen selbst exit 1: set -e ist in einer
# Funktion ausgesetzt, sobald sie in if oder hinter || steht. Deshalb die
# Funktionen nie in $(...) oder in einer Pipe aufrufen, dort beendete exit nur
# die Unterschale.
#
# bash 3.2 (macOS): keine assoziativen Arrays, alles gequotet.

PA_DEV=swgzdjwxedstqaednphx
PA_PROD=cvyvclvxoiozyskdlgxg

pa_abbruch() {
  printf 'ABBRUCH %s\n' "$*"
  exit 1
}

# --- Laden: Shell und Ort pruefen, dann den trap setzen ----------------------

# exit statt return: Kehrte das Laden nur zurueck, liefen die Zeilen danach
# ohne trap weiter, in einem Aufruf ohne set -e auch das Einspielen.
if [ -z "${BASH_VERSION:-}" ]; then
  pa_abbruch "ausflug.sh nur in bash laden (bash -euo pipefail, wie in den Blöcken des SKILL.md): zsh führt den trap bei SIGTERM und SIGINT nicht aus."
fi

# Ziel dev|prod -> Referenz; Rueckgabewert 1 bei allem anderen.
pa_ref() {
  case "${1:-}" in
    dev) printf '%s' "$PA_DEV" ;;
    prod) printf '%s' "$PA_PROD" ;;
    *) return 1 ;;
  esac
}

PA_WURZEL="$(pwd -P)"
if [ "$(git rev-parse --show-toplevel 2>/dev/null || true)" != "$PA_WURZEL" ]; then
  pa_abbruch "Nicht in der Wurzel eines Checkouts ($PA_WURZEL). Erst in die Wurzel des Etappen-Checkouts wechseln."
fi
if [ ! -f "$PA_WURZEL/supabase/.temp/project-ref" ]; then
  pa_abbruch "supabase/.temp/project-ref fehlt: Dieser Checkout ist mit keinem Projekt verknüpft. In einem frischen Worktree die Datei aus dem Hauptordner kopieren (SKILL.md, Abbruch)."
fi

# Der Rumpf des trap. Er darf nie vorzeitig enden (set -e gilt auch hier),
# deshalb faengt jede Zeile ihren Fehler selbst. Die Zeile "trap: <ref>" ist
# immer die letzte. rc ist der Rueckgabewert des Aufrufs bei Eintritt (nach
# einem Signal 0, gemessen); der Fehlzweig hebt ihn auf mindestens 1.
pa_zurueck_nach_dev() {
  local rc=$? ist
  ist="$(cat "$PA_WURZEL/supabase/.temp/project-ref" 2>/dev/null || printf 'unlesbar')"
  if [ "${PA_VERKNUEPFT:-}" = 1 ] || [ "$ist" != "$PA_DEV" ]; then
    (cd "$PA_WURZEL" && npx supabase@latest link --project-ref "$PA_DEV" </dev/null >/dev/null 2>&1) || true
    ist="$(cat "$PA_WURZEL/supabase/.temp/project-ref" 2>/dev/null || printf 'unlesbar')"
  fi
  if [ "$ist" != "$PA_DEV" ]; then
    printf 'ABBRUCH Zurück nach dev ging nicht, verknüpft ist %s. Sofort zurückstellen (SKILL.md, Abbruch), vorher nichts anderes.\n' "$ist"
    printf 'trap: %s\n' "$ist"
    [ "$rc" -ne 0 ] || rc=1
    exit "$rc"
  fi
  printf 'trap: %s\n' "$ist"
}
trap pa_zurueck_nach_dev EXIT
PA_TRAP=1

if [ "$(cat "$PA_WURZEL/supabase/.temp/project-ref")" != "$PA_DEV" ]; then
  printf 'Hinweis: Zu Beginn ist nicht dev verknüpft; der trap stellt am Ende dev her.\n'
fi

# --- Funktionen ---------------------------------------------------------------

# Steht der trap noch? trap -p zeigt in bash auch in einer Funktion und in
# $(...) den trap der Shell. Wer danach einen eigenen EXIT-trap setzt,
# ersetzt den hier.
pa_trap_steht() {
  [ "${PA_TRAP:-}" = 1 ] || return 1
  case "$(trap -p EXIT)" in
    *pa_zurueck_nach_dev*) return 0 ;;
    *) return 1 ;;
  esac
}

# Laedt den Token in SUPABASE_ACCESS_TOKEN. Gezeigt wird nie der Wert, nur dass
# es ihn gibt. Leerraum im Wert ist ein Abbruch statt eines stillen Kuerzens:
# Eine Notiz in Zeile 2 haenge sonst am Token.
pa_token_laden() {
  local datei="$PA_WURZEL/ae_localdocs/superbase-token"
  [ -e "$PA_WURZEL/ae_localdocs" ] || pa_abbruch "ae_localdocs fehlt. Im Worktree muss es ein Verweis auf den Ordner im Hauptordner sein (SKILL.md, Abbruch)."
  [ -s "$datei" ] || pa_abbruch "ae_localdocs/superbase-token fehlt oder ist leer."
  SUPABASE_ACCESS_TOKEN="$(cat "$datei")"
  export SUPABASE_ACCESS_TOKEN
  case "$SUPABASE_ACCESS_TOKEN" in
    '' | *[[:space:]]*)
      unset SUPABASE_ACCESS_TOKEN
      pa_abbruch "Der Token ist leer oder enthält Leerraum. Der Wert wird nicht gezeigt."
      ;;
  esac
  printf 'ok Token geladen (nur die Existenz geprüft)\n'
}

# Der Checkout taugt als Quelle fuer genau diesen PR: ausgecheckt ist <branch>
# (nicht main) auf dem Commit <headRefOid> aus Schritt 1, der Baum ist sauber,
# und der Branch enthaelt das frisch geholte origin/main.
#
# Der Deploy buendelt src/lib/ so, wie es im Arbeitsbaum liegt, auch nicht
# Committetes. Ein anderer sauberer Checkout (der Worktree eines parallelen
# Agenten, der Hauptordner auf einem anderen Branch) schickte sonst still
# fremden Stand nach prod; ein Checkout auf main den alten.
#
# Holt origin/main selbst: Zwischen Schritt 1 und dem Einspielen vergeht oft
# viel Zeit, und ein fremder Merge auf main muss vor dem Deploy auffallen
# (Runbook: erst rebasen, dann deployen).
#
# Sauber heisst: keine Aenderung an einer getrackten Datei und nichts
# Ungetracktes unter src/ oder supabase/ (eine ungetrackte Migration spielte
# das Einspielen mit ein). Ungetracktes anderswo, etwa Fotos in der Wurzel des
# Hauptordners, reist weder mit dem Deploy noch mit den Migrationen.
pa_stand_pruefen() {
  local soll_zweig="${1:-}" soll_sha="${2:-}" zweig kopf stand
  [ -n "$soll_zweig" ] && [ -n "$soll_sha" ] || pa_abbruch "pa_stand_pruefen braucht <branch> und <headRefOid> aus Schritt 1."
  zweig="$(git -C "$PA_WURZEL" symbolic-ref --quiet --short HEAD 2>/dev/null || true)"
  [ -n "$zweig" ] || pa_abbruch "Kein Branch ausgecheckt (detached HEAD)."
  [ "$zweig" != main ] || pa_abbruch "Ausgecheckt ist main. Deployt und eingespielt wird aus dem Checkout des Etappenbranches."
  [ "$zweig" = "$soll_zweig" ] || pa_abbruch "Ausgecheckt ist $zweig, erwartet $soll_zweig. Ist das der Checkout dieses PR?"
  kopf="$(git -C "$PA_WURZEL" rev-parse HEAD)" || pa_abbruch "git rev-parse ist gescheitert."
  [ "$kopf" = "$soll_sha" ] || pa_abbruch "HEAD ist $kopf, der PR steht auf $soll_sha. Erst klären, welcher Stand gemeint ist; ein anderer Stand braucht ein neues Wort."
  stand="$(git -C "$PA_WURZEL" status --porcelain --untracked-files=no)" || pa_abbruch "git status ist gescheitert."
  [ -z "$stand" ] || pa_abbruch "Der Baum ist nicht sauber (geänderte Dateien); der Deploy bündelte auch nicht Committetes."
  stand="$(git -C "$PA_WURZEL" status --porcelain --untracked-files=all -- src supabase)" || pa_abbruch "git status ist gescheitert."
  [ -z "$stand" ] || pa_abbruch "Der Baum ist nicht sauber (Ungetracktes unter src/ oder supabase/); der Deploy bündelte es mit."
  git -C "$PA_WURZEL" fetch -q origin main </dev/null || pa_abbruch "git fetch origin main ist gescheitert (Netz?). Ohne frischen Stand von main geht nichts nach prod."
  git -C "$PA_WURZEL" rev-parse --verify --quiet origin/main >/dev/null || pa_abbruch "origin/main ist unbekannt."
  git -C "$PA_WURZEL" merge-base --is-ancestor origin/main HEAD || pa_abbruch "Der Branch $zweig enthält origin/main nicht (fremder Merge auf main). Erst rebasen; danach neu fragen."
  printf 'ok Stand: %s auf %s, sauber, enthält das frisch geholte origin/main\n' "$zweig" "$(git -C "$PA_WURZEL" rev-parse --short HEAD)"
}

# Prueft, dass dieser Stand die genannten Dateien gegenueber origin/main nicht
# aendert, weder committet noch im Arbeitsbaum. Fuer Werkzeug, das mit dem
# Kontotoken laeuft: db:abbild bei verknuepftem prod, den Workflow
# "Datenbanktests". Aendert der PR dieses Werkzeug, liefe sein neuer Code
# dort, und das braucht eine eigene Rueckfrage. Holt nichts; vorher
# pa_stand_pruefen.
pa_unveraendert() {
  local geaendert
  [ "$#" -gt 0 ] || pa_abbruch "pa_unveraendert ohne Datei."
  git -C "$PA_WURZEL" rev-parse --verify --quiet origin/main >/dev/null || pa_abbruch "origin/main ist unbekannt; erst pa_stand_pruefen."
  geaendert="$( { git -C "$PA_WURZEL" diff --name-only origin/main...HEAD -- "$@" && git -C "$PA_WURZEL" diff --name-only HEAD -- "$@"; } | sort -u | tr '\n' ' ')" || pa_abbruch "git diff ist gescheitert."
  [ -z "$geaendert" ] || pa_abbruch "Dieser Stand ändert ${geaendert}gegenüber origin/main. Damit liefe neuer Code mit dem Kontotoken; erst den Inhaber fragen."
  printf 'ok unverändert gegenüber origin/main: %s\n' "$*"
}

# Prueft, dass die Verknuepfung auf dem Ziel steht. Ein reiner Vergleich mit
# supabase/.temp/project-ref; daraus liest die CLI das Ziel von --linked und
# vom blanken --remote, und test:db und db:abbild folgen ihr.
pa_ref_pruefen() {
  local soll ist
  soll="$(pa_ref "${1:-}")" || pa_abbruch "Unbekanntes Ziel „${1:-}“, erlaubt sind dev und prod."
  ist="$(cat "$PA_WURZEL/supabase/.temp/project-ref" 2>/dev/null || true)"
  [ "$ist" = "$soll" ] || pa_abbruch "Verknüpft ist ${ist:-nichts}, erwartet $1 ($soll)."
  printf 'ok verknüpft mit %s (%s)\n' "$1" "$soll"
}

# Verknuepft mit dev oder prod. Nur, wenn der trap steht und der Token geladen
# ist; danach wird die Referenz geprueft. Die Marke PA_VERKNUEPFT steht VOR dem
# link: Scheitert er halb, stellt der trap trotzdem zurueck.
pa_verknuepfen() {
  local soll
  soll="$(pa_ref "${1:-}")" || pa_abbruch "Unbekanntes Ziel „${1:-}“, erlaubt sind dev und prod."
  pa_trap_steht || pa_abbruch "Kein trap zurück nach dev. ausflug.sh in diesem Aufruf laden und keinen eigenen EXIT-trap setzen."
  [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] || pa_abbruch "Kein Token geladen; erst pa_token_laden."
  PA_VERKNUEPFT=1
  (cd "$PA_WURZEL" && npx supabase@latest link --project-ref "$soll" </dev/null) || pa_abbruch "Verknüpfen mit $1 ist gescheitert."
  pa_ref_pruefen "$1"
}

# Vor dem Merge, im Hauptordner: ausgecheckt ist main, keine getrackte Datei
# ist geaendert. Auf einem anderen Branch spulte das Vorspulen diesen Branch
# vor, und der Push von main meldete trotzdem Erfolg.
pa_hauptordner_pruefen() {
  local zweig stand
  zweig="$(git -C "$PA_WURZEL" symbolic-ref --quiet --short HEAD 2>/dev/null || true)"
  [ "$zweig" = main ] || pa_abbruch "Ausgecheckt ist ${zweig:-kein Branch}, nicht main. Im Hauptordner erst git switch main."
  stand="$(git -C "$PA_WURZEL" status --porcelain --untracked-files=no)" || pa_abbruch "git status ist gescheitert."
  [ -z "$stand" ] || pa_abbruch "Im Hauptordner sind getrackte Dateien geändert."
  printf 'ok Hauptordner auf main, keine getrackte Datei geändert\n'
}

# Nach git pull und git fetch origin <branch>, vor dem Merge: main gleicht
# origin/main (keine liegengebliebenen Commits), der lokale und der ferne
# Branch stehen auf <headRefOid> aus Schritt 1, und er enthaelt origin/main.
pa_merge_pruefen() {
  local zweig="${1:-}" sha="${2:-}" wert
  [ -n "$zweig" ] && [ -n "$sha" ] || pa_abbruch "pa_merge_pruefen braucht <branch> und <headRefOid> aus Schritt 1."
  [ "$(git -C "$PA_WURZEL" rev-parse HEAD)" = "$(git -C "$PA_WURZEL" rev-parse origin/main)" ] || pa_abbruch "main gleicht origin/main nicht (liegengebliebene Commits?). Erst klären, nichts zurückstellen ohne Rückfrage."
  wert="$(git -C "$PA_WURZEL" rev-parse --verify --quiet "refs/heads/$zweig" || true)"
  [ "$wert" = "$sha" ] || pa_abbruch "Der lokale Branch $zweig steht auf ${wert:-nichts}, erwartet $sha."
  wert="$(git -C "$PA_WURZEL" rev-parse --verify --quiet "refs/remotes/origin/$zweig" || true)"
  [ "$wert" = "$sha" ] || pa_abbruch "origin/$zweig steht auf ${wert:-nichts}, erwartet $sha."
  git -C "$PA_WURZEL" merge-base --is-ancestor origin/main "$sha" || pa_abbruch "$zweig enthält origin/main nicht (fremder Merge). Erst rebasen; danach neu fragen."
  printf 'ok vorzuspulen: %s auf %s\n' "$zweig" "$sha"
}

# Tor: fuehrt den Befehl aus, zeigt seine Ausgabe und laesst nur weiter, wenn er
# mit 0 endet UND seine letzte Zeile mit "ok " beginnt. Ein Helfer, der still
# mit 0 endet, haelt das Tor also geschlossen.
pa_tor() {
  local aus rc letzte
  [ "$#" -gt 0 ] || pa_abbruch "pa_tor ohne Befehl."
  aus="$(mktemp "${TMPDIR:-/tmp}/pa_tor.XXXXXX")" || pa_abbruch "mktemp ist gescheitert."
  rc=0
  "$@" >"$aus" 2>&1 || rc=$?
  cat "$aus"
  letzte="$(tail -n 1 "$aus")"
  rm -f "$aus"
  [ "$rc" -eq 0 ] || pa_abbruch "Tor geschlossen: $1 endete mit $rc."
  case "$letzte" in
    'ok '*) return 0 ;;
    *) pa_abbruch "Tor geschlossen: $1 endete ohne Schlusszeile „ok …“." ;;
  esac
}

# Liest eine gespeicherte CLI-Ausgabe (etwa den Trockenlauf): Sie muss die
# Referenz des Ziels nennen und darf die des anderen Projekts nicht nennen.
# Bewusst nur das: Die genaue Form der Ausgabe ist nicht gemessen (Runbook:
# "project_ref":"..."; Gedaechtnis 08.12.2026: Zeile "Target: project ...").
pa_ziel_pruefen() {
  local datei="${1:-}" soll andere
  soll="$(pa_ref "${2:-}")" || pa_abbruch "Unbekanntes Ziel „${2:-}“, erlaubt sind dev und prod."
  [ -s "$datei" ] || pa_abbruch "Die Ausgabe ${datei:-(keine Datei)} fehlt oder ist leer."
  if [ "$soll" = "$PA_PROD" ]; then andere="$PA_DEV"; else andere="$PA_PROD"; fi
  grep -qF "$soll" "$datei" || pa_abbruch "Die Ausgabe nennt $2 ($soll) nicht."
  if grep -qF "$andere" "$datei"; then
    pa_abbruch "Die Ausgabe nennt auch das andere Projekt ($andere)."
  fi
  printf 'ok Ziel %s (%s) genannt, das andere Projekt nicht\n' "$2" "$soll"
}
