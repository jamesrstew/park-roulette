#!/bin/bash
# The scheduled reels run on James's Mac (docs/reels.md, "The scheduler").
#
#   run.sh weekly   Thursday morning: fix flagged reels, then this week's
#                   reels (the weekend reel, and a top 5 every other week).
#                   A second, later start the same day does nothing if the
#                   first finished.
#   run.sh daily    Twice a day: read Instagram numbers for posted reels,
#                   and only if James flagged a line, fix it the same day.
#                   Nothing flagged: no Claude.
#
# Started by launchd (launchd/quest.parkroulette.reels-*.plist) from a
# dedicated clone at ~/park-roulette-data/reels/repo, reset to origin/main,
# never from the shared main checkout.
#
# Headless Claude never has a path to production secrets. This runner
# does every step that needs the production env itself, and the env exists
# only while those steps run, never while Claude does:
#
#   env: pending fixes, their notes and specs, the history, the weekend
#        draft -> .reels/brief/ and scripts/reels/specs/   (env deleted)
#   Claude, weekly only: picks a top 5 topic, or says why not
#   env: the top 5 draft                                   (env deleted)
#   Claude: writes the lines and renders (scripts/reels/claude.sh)
#   Claude, read-only: a fresh-eyes critique of each render (saved as data)
#   Claude: fixes what the critique found and re-renders
#   checks after each: only the specs changed; node_modules reinstalled
#   env: publishes each finished render; the weekend check (env deleted)
#
# Before any env is pulled, the clone must match origin/main exactly. The
# env is pulled into an owner-only folder deleted right after, and each
# script gets only the keys it needs (envkeys.sh). Nothing is committed or
# pushed. Failures write status-<mode>.json, post a notification and email
# ALERT_EMAIL a short note in the runner's own words (never Claude's text:
# what Claude says goes to its own file beside the log).

set -euo pipefail

MODE="${1:-}"
case "$MODE" in weekly | daily) ;; *)
  echo "usage: run.sh weekly|daily [--dry-run]" >&2
  exit 64
  ;;
esac
# --dry-run: everything up to Claude (the lock, the clone, the checks, the
# production env and the runner's reads), then stop: no Claude, nothing
# published, no Instagram numbers written. For proving launchd can run it
# (scripts/reels/install.sh installs a job for it).
DRY=0
case "${2:-}" in
  "") ;;
  --dry-run) DRY=1 ;;
  *)
    echo "usage: run.sh weekly|daily [--dry-run]" >&2
    exit 64
    ;;
esac
# The status file and alerts say which run this was: a dry run has its own
# (status-check.json), so it never stands in for a real one.
RUN_NAME="$MODE"
RUN_LABEL="$MODE reels run"
if [ "$DRY" = 1 ]; then
  RUN_NAME=check
  RUN_LABEL="$MODE dry run (reels-check)"
fi

DATA="${PR_REELS_HOME:-$HOME/park-roulette-data/reels}"
REPO="${PR_REELS_REPO:-$DATA/repo}"
# The Vercel project, by its ids (written once by scripts/reels/install.sh):
# vercel env pull runs from an unlinked folder under $DATA, so a run never
# touches ~/Documents (macOS keeps launchd jobs out of it). The CLI's login
# is in ~/Library/Application Support/com.vercel.cli.
unset PR_VERCEL_CWD
export CHROME_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
unset PR_REELS_ENV_FILE
# The longest one Claude step may take before everything it started is
# stopped (seconds).
LIMIT="${PR_REELS_LIMIT:-$([ "$MODE" = weekly ] && echo 5400 || echo 2700)}"
# For testing the runner only: the branch to run (always main from
# launchd) and PR_REELS_EXTRA_PATH for stub commands.
REF="${PR_REELS_REF:-main}"
# The only paths Claude may change; anything else changed fails the run.
ALLOWED_RE='^scripts/reels/specs/[0-9]{4}-[a-z0-9-]+\.(json|skip)$'

mkdir -p "$DATA/logs"
STAMP="$(date +%Y-%m-%d-%H%M)"
TODAY="$(date +%Y-%m-%d)"
LOG="$DATA/logs/$MODE-$STAMP.log"
exec > >(tee -a "$LOG") 2>&1

# launchd starts with a bare PATH: Homebrew (ffmpeg, git) and the newest
# nvm Node bin that has the claude CLI (pnpm and vercel sit beside it or in
# ~/Library/pnpm).
PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
for bin in $(ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | sort -V -r); do
  if [ -x "$bin/claude" ]; then
    PATH="$bin:$PATH"
    break
  fi
done
if [ -d "$HOME/Library/pnpm" ]; then PATH="$PATH:$HOME/Library/pnpm"; fi
if [ -n "${PR_REELS_EXTRA_PATH:-}" ]; then PATH="$PR_REELS_EXTRA_PATH:$PATH"; fi
export PATH

# git with no hooks and no fsmonitor, whatever the clone's config says.
G() { git -C "$REPO" -c core.hooksPath=/dev/null -c core.fsmonitor=false "$@"; }

# The text is an argument to the script, never part of it, so nothing in
# it (a quote, a "do shell script") can run.
notify() { notify_raw "$(plain "$1" 200)"; }
# notify_raw <text>: only for text the runner built itself (a validated id
# in a link); it's still an argument, never script.
notify_raw() {
  /usr/bin/osascript \
    -e 'on run argv' \
    -e 'display notification (item 1 of argv) with title "Park Roulette reels"' \
    -e 'end run' -- "$1" >/dev/null 2>&1 || true
}

# plain <text> [max]: text from a file Claude could have written, made
# harmless for a notification, the status file, a log line or an email:
# letters, digits, spaces and . , : ; ( ) ' / _ - only, cut short.
plain() {
  printf '%s' "$1" | tr '\n\t' '  ' | LC_ALL=C tr -cd "A-Za-z0-9 .,:;()'/_-" |
    head -c "${2:-120}"
}

# status <status> <reason>: the status file, built by node (no quoting bugs).
status() {
  STATUS_FILE="$DATA/status-$RUN_NAME.json" S_STATUS="$1" S_REASON="$2" \
    S_MODE="$MODE" S_LOG="$LOG" S_DAY="$TODAY" node -e '
      const e = process.env;
      require("fs").writeFileSync(e.STATUS_FILE, JSON.stringify({
        status: e.S_STATUS, mode: e.S_MODE, day: e.S_DAY,
        at: new Date().toISOString(), reason: e.S_REASON.slice(0, 300),
        log: e.S_LOG,
      }) + "\n");' 2>/dev/null || true
}

ENVDIR=""
cleanup() {
  [ -n "$ENVDIR" ] && rm -rf "$ENVDIR"
  [ "${HAVE_LOCK:-0}" = 1 ] && rm -rf "$LOCK"
  return 0
}
trap cleanup EXIT

# The clone is trusted (it can run code with the env) only between a
# passing verify and the next Claude step.
TRUSTED=0
# The keys this run can't do without (ALERT_EMAIL is optional: the alert
# falls back to hello@parkroulette.quest).
REQUIRED_KEYS="DATABASE_URL NEXT_PUBLIC_SITE_URL BLOB_READ_WRITE_TOKEN RESEND_API_KEY"

# The production env exists only between env_open and env_close.
env_open() {
  [ -z "$ENVDIR" ] || return 0
  [ "$TRUSTED" = 1 ] || {
    echo "env_open: the clone hasn't passed its checks" >&2
    return 1
  }
  ENVDIR="$(mktemp -d "$DATA/env.XXXXXX")"
  chmod 700 "$ENVDIR"
  reels_env_pull "$ENVDIR" || return 1
  local missing=""
  for k in $REQUIRED_KEYS; do
    grep -Eq "^$k=\"?[^\"[:space:]]" "$ENVDIR/full.env" || missing="$missing $k"
  done
  if [ -n "$missing" ]; then
    echo "env_open: the production env is missing:$missing" >&2
    env_close
    return 1
  fi
}
env_close() {
  [ -n "$ENVDIR" ] && rm -rf "$ENVDIR"
  ENVDIR=""
}

# runenv <script> [args]: one reels script with only its keys (env open).
runenv() {
  local name="$1"
  shift
  [ -n "$ENVDIR" ] || {
    echo "runenv: the env isn't open" >&2
    return 70
  }
  local f
  f="$(mktemp "$ENVDIR/script.XXXXXX")"
  # shellcheck disable=SC2046
  reels_env_filter "$ENVDIR/full.env" "$f" $(reels_env_keys "$name")
  local code=0
  (cd "$REPO" && pnpm exec tsx --conditions react-server --env-file="$f" "scripts/reels/$name" "$@") || code=$?
  rm -f "$f"
  return $code
}

LOCK="$DATA/lock"
FAILING=0
# alert <subject> <reason>: a notification, and an email (the env is opened
# just for it, and closed again).
alert() {
  notify "$1"
  # The runner's words only: no log lines (they can quote Claude).
  local body
  body="$(
    echo "$2"
    echo
    echo "Log on James's Mac: $LOG"
  )"
  # Only a clone that passed its checks runs code with the env, even to
  # email: otherwise the notification and status file carry it.
  if [ "$TRUSTED" = 1 ] && env_open >/dev/null 2>&1; then
    printf '%s\n' "$body" | runenv alert.mts "$1" >/dev/null 2>&1 ||
      echo "(couldn't email this; the notification and status file have it)"
    env_close
  else
    echo "(no email for this one: the notification and status file have it)"
  fi
}
fail() {
  [ "$FAILING" = 1 ] && exit 1
  FAILING=1
  trap - ERR
  env_close
  local why
  why="$(plain "$1" 300)"
  echo "FAILED: $why"
  status failed "$why"
  alert "Reels: the $RUN_LABEL failed" "The $RUN_LABEL on James's Mac failed: $why"
  exit 1
}
trap 'fail "unexpected error at line $LINENO"' ERR

# A second weekly start (the 9:37 backup) does nothing once one finished
# today: checked now, and again once this run holds the lock (the first
# may have finished while this one waited for it).
finished_today() {
  [ "$MODE" = weekly ] && [ "$DRY" = 0 ] && [ -f "$DATA/status-weekly.json" ] &&
    node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s.day===process.argv[2]&&s.status==="ok"?0:1)' \
      "$DATA/status-weekly.json" "$TODAY" 2>/dev/null
}
if finished_today; then
  echo "This week's run already finished today; nothing to do."
  exit 0
fi

# One run at a time. A daily run skips while another is going; the weekly
# run waits for a daily one to finish (up to an hour), then says so.
# A lock with a pid is held while that pid is a reels run (run.sh), and
# stale once it isn't (gone, or the number reused). A lock with no pid (a
# run that couldn't stop what Claude started leaves it that way) is held
# until it's 4 hours old.
lock_stale() {
  local pid
  if [ -f "$LOCK/pid" ]; then
    pid="$(head -c 20 "$LOCK/pid" | tr -cd '0-9')"
    [ -n "$pid" ] || return 0
    case "$(ps -o command= -p "$pid" 2>/dev/null)" in
      *scripts/reels/run.sh*) return 1 ;;
      *) return 0 ;;
    esac
  fi
  [ -n "$(find "$LOCK" -maxdepth 0 -mmin +240 2>/dev/null)" ]
}
if [ "$MODE" = weekly ]; then
  for _ in $(seq 1 60); do
    [ -d "$LOCK" ] || break
    lock_stale && break
    echo "Another reels run is going; waiting a minute."
    sleep 60
  done
fi
if ! mkdir "$LOCK" 2>/dev/null; then
  if lock_stale; then
    echo "A stale lock from a run that died: taking it."
    rm -rf "$LOCK"
    mkdir "$LOCK"
  else
    echo "Another reels run is going; skipping this $MODE run."
    status skipped "another run was going"
    [ "$MODE" = weekly ] &&
      notify "Reels: the weekly run was skipped (another run held the lock for an hour)"
    exit 0
  fi
fi
HAVE_LOCK=1
echo "$$" >"$LOCK/pid"
if finished_today; then
  echo "This week's run finished while this one waited; nothing to do."
  exit 0
fi
# An env folder a killed run left behind goes now, before anything else.
rm -rf "$DATA"/env.*
# Logs and archived specs older than about three months go.
find "$DATA/logs" -type f -mtime +90 -delete 2>/dev/null || true
find "$DATA/specs-archive" -mindepth 1 -maxdepth 1 -type d -mtime +90 -exec rm -rf {} + 2>/dev/null || true

echo "== Reels $MODE run ($(date))"
for tool in git node pnpm claude ffmpeg vercel perl; do
  command -v "$tool" >/dev/null || fail "$tool not found on PATH"
done
[ -x "$CHROME_PATH" ] || fail "no Chrome at $CHROME_PATH"
# The project's ids (not secrets), for vercel env pull only: shell
# variables, never exported (reels_env_pull hands them to vercel alone).
PROJECT_FILE="$DATA/vercel-project"
REELS_VERCEL_ORG=""
REELS_VERCEL_PROJECT=""
if [ -f "$PROJECT_FILE" ]; then
  REELS_VERCEL_ORG="$(sed -n 's/^VERCEL_ORG_ID=\([A-Za-z0-9_]\{1,64\}\)$/\1/p' "$PROJECT_FILE" | head -1)"
  REELS_VERCEL_PROJECT="$(sed -n 's/^VERCEL_PROJECT_ID=\([A-Za-z0-9_]\{1,64\}\)$/\1/p' "$PROJECT_FILE" | head -1)"
fi
[ -n "$REELS_VERCEL_ORG" ] && [ -n "$REELS_VERCEL_PROJECT" ] ||
  fail "no Vercel project ids in $PROJECT_FILE (run scripts/reels/install.sh once)"
unset VERCEL_ORG_ID VERCEL_PROJECT_ID
# RESEND_FAKE is for testing the runner with a stub vercel only: with the
# real one, every email would silently vanish.
if [ "${RESEND_FAKE:-}" = 1 ]; then
  case "$(command -v vercel)" in
    "${PR_REELS_EXTRA_PATH:-/nonexistent}"/*) ;;
    *) fail "RESEND_FAKE is set but vercel isn't a test stub (PR_REELS_EXTRA_PATH); unset it" ;;
  esac
fi

# The network may still be waking up: try for about five minutes.
fetched=0
for attempt in $(seq 1 10); do
  if [ ! -d "$REPO/.git" ]; then
    git -c core.hooksPath=/dev/null clone --quiet --branch main \
      https://github.com/jamesrstew/park-roulette.git "$REPO" 2>/dev/null || true
  fi
  if [ -d "$REPO/.git" ] && G fetch --quiet origin "$REF" 2>/dev/null; then
    fetched=1
    break
  fi
  echo "No network yet (try $attempt of 10); waiting 30 seconds."
  sleep 30
done
[ "$fetched" = 1 ] || fail "couldn't reach GitHub for five minutes"
G checkout --quiet -B main "origin/$REF"
G reset --quiet --hard "origin/$REF"
cd "$REPO"
echo "At $(G rev-parse --short HEAD): $(G log -1 --format=%s)"

# node_modules from the lockfile, fresh (nothing a past run could have
# left in it survives).
reinstall() {
  rm -rf "$REPO/node_modules"
  (cd "$REPO" && pnpm install --frozen-lockfile --prefer-offline >/dev/null) ||
    return 1
}

# Ignored files allowed in the clone: node_modules and the renders only.
ignored_extra() {
  G status --porcelain --ignored --untracked-files=all |
    awk '/^!! /{print substr($0, 4)}' |
    grep -Ev '^(node_modules/|\.reels/)' || true
}

# The clone must be exactly origin/<ref> before it runs anything with the env.
verify_clean() {
  [ "$(G rev-parse HEAD)" = "$(G rev-parse "origin/$REF")" ] || return 1
  [ -z "$(G status --porcelain --untracked-files=all)" ] || return 1
  G diff --quiet "origin/$REF" -- || return 1
  [ -z "$(ignored_extra)" ] || return 1
}

# Worktrees (and nested repos) a past run could have left: gone, then
# everything untracked or ignored but node_modules and the renders.
rm -rf "$REPO/.claude/worktrees"
G worktree prune
G clean --quiet -ffdx -e /node_modules -e /.reels
rm -rf "$REPO/.reels/brief"
# Renders older than three weeks go (their reels are long published).
find "$REPO/.reels" -mindepth 1 -maxdepth 1 -type d -mtime +21 -exec rm -rf {} + 2>/dev/null || true
# Project settings, agents or commands that grant tools would widen what
# headless Claude may do: never.
for f in .claude/settings.json .claude/settings.local.json .claude/agents; do
  [ ! -e "$REPO/$f" ] || fail "the clone has $f; the scheduled run refuses it"
done
if grep -lEi '^(allowed-tools|disallowed-tools|permission[a-z-]*|hooks):' \
  "$REPO"/.claude/commands/*.md >/dev/null 2>&1; then
  fail "a command in the clone grants tools or permissions; the scheduled run refuses it"
fi
reinstall || fail "pnpm install failed"
verify_clean || fail "the clone doesn't match origin/$REF before the run"
# shellcheck source=scripts/reels/envkeys.sh
. "$REPO/scripts/reels/envkeys.sh"
TRUSTED=1

BRIEF="$REPO/.reels/brief"
mkdir -p "$BRIEF"
TAG="$STAMP-$$"

# --- Before Claude: every production step is the runner's -------------------

env_open || fail "couldn't pull the production env"
if [ "$MODE" = daily ] && [ "$DRY" = 0 ]; then
  # Instagram numbers: a warning, until three runs in a row fail.
  FAILS_FILE="$DATA/insights-failures"
  code=0
  runenv insights.mts --state "$DATA" || code=$?
  case "$code" in
    0) echo 0 >"$FAILS_FILE" ;;
    2) echo "(no Instagram token in the production env: numbers skipped)" ;;
    *)
      n=$(($(cat "$FAILS_FILE" 2>/dev/null || echo 0) + 1))
      echo "$n" >"$FAILS_FILE"
      echo "(couldn't read Instagram numbers this run: exit $code, $n in a row)"
      [ "$n" = 3 ] && NOTE_INSIGHTS=1
      ;;
  esac
fi

# Any reel saved but never emailed (an earlier run's, or this one's after
# it publishes): sent now. Still failing: a notification with the link, so
# James can open the reel himself, and the next run tries again.
UNSENT=""
send_unsent() {
  local code=0 id
  runenv emails.mts >"$BRIEF/emails.txt" 2>&1 || code=$?
  sed -n 's/^EMAILED //p' "$BRIEF/emails.txt" | sed 's/^/Emailed James about /'
  UNSENT=""
  [ "$code" = 0 ] && return 0
  UNSENT="$(sed -n 's/^FAILED \([a-z0-9][a-z0-9-]*\).*/\1/p' "$BRIEF/emails.txt" | tr '\n' ' ')"
  echo "James's email failed for: ${UNSENT:-(could not check)} (the next run tries again)"
  for id in $UNSENT; do
    notify_raw "Reel ready, but its email failed: parkroulette.quest/admin/reels/$id"
  done
  [ -n "$UNSENT" ] || UNSENT="(couldn't check)"
}
[ "$DRY" = 1 ] || send_unsent

runenv pending.mts --json >"$BRIEF/pending.json" ||
  fail "couldn't check for flagged reels"
PENDING_IDS="$(node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!Array.isArray(j))process.exit(1);for(const r of j)if(/^[a-z0-9][a-z0-9-]{2,60}$/.test(r.id))console.log(r.id)' "$BRIEF/pending.json")" ||
  fail "reel:pending didn't answer with a list"
# Each flagged reel: James's notes, and its published spec back on disk.
for id in $PENDING_IDS; do
  runenv revise.mts "$id" --write-spec --json >"$BRIEF/fix-$id.json" ||
    fail "couldn't read James's notes on $id"
done

WEEKEND_ID=""
COUNTDOWN_ID=""
HAVE_WEEKEND=0
HAVE_COUNTDOWN=0
# json_field <field>: one field of the JSON on stdin.
json_field() {
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(String(JSON.parse(s)[process.argv[1]])))' "$1"
}
if [ "$MODE" = weekly ]; then
  runenv history.mts >"$BRIEF/history.txt" || fail "couldn't read the reel history"
  COUNTDOWN_WEEK="$(node -e 'const d=new Date();const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));t.setUTCDate(t.getUTCDate()+((8-t.getUTCDay())%7));console.log(t.toISOString().slice(0,10))')"
  # What this week already has (a retry never makes or emails one twice).
  CHECK="$(runenv check-week.mts --countdown-week "$COUNTDOWN_WEEK")" ||
    fail "couldn't check what this week already has"
  WID="$(printf '%s' "$CHECK" | json_field id)"
  [ "$(printf '%s' "$CHECK" | json_field exists)" = true ] && HAVE_WEEKEND=1
  [ "$(printf '%s' "$CHECK" | json_field countdown)" = true ] && HAVE_COUNTDOWN=1
  if [ "$HAVE_WEEKEND" = 1 ]; then
    echo "This week's weekend reel ($WID) is already made."
  elif [ "$(date +%u)" -ge 6 ]; then
    # Woke on a Saturday or Sunday: this weekend is half gone, and next
    # weekend's reel waits for its own Thursday.
    printf '%s\n' "the weekly run only started on $(date +%A), too late for this weekend" \
      >"$REPO/scripts/reels/specs/$WID.skip"
    echo "No weekend reel this week: the run only started on $(date +%A)."
  else
    # The weekend reel's draft, from the stored events. Only "not enough
    # events" (exit 3) means no weekend reel; anything else fails the run.
    code=0
    runenv draft.mts --source events --force >"$BRIEF/draft-weekend.txt" 2>&1 || code=$?
    WEEKEND_ID="$(sed -n 's/^SPEC_ID=//p' "$BRIEF/draft-weekend.txt" | head -1)"
    if [ "$code" = 3 ]; then
      WHY="$(plain "$(grep 'reel:draft:' "$BRIEF/draft-weekend.txt" | head -1 | sed 's/^.*reel:draft: //')" 200)"
      printf '%s\n' "${WHY:-not enough events this weekend}" >"$REPO/scripts/reels/specs/$WID.skip"
      echo "No weekend reel this week: ${WHY:-not enough events this weekend}"
      WEEKEND_ID=""
    elif [ "$code" != 0 ] || [ -z "$WEEKEND_ID" ]; then
      fail "the weekend draft failed (exit $code)"
    fi
  fi
  # Where Claude writes its top 5 choice (or why not this week).
  TOPIC_FILE="scripts/reels/specs/$COUNTDOWN_WEEK-topic.json"
  printf '{"topicFile":"%s","weekendId":"%s","fixes":[%s]}\n' "$TOPIC_FILE" \
    "$WEEKEND_ID" "$(for id in $PENDING_IDS; do printf '"%s",' "$id"; done | sed 's/,$//')" \
    >"$BRIEF/run.json"
else
  printf '{"fixes":[%s]}\n' \
    "$(for id in $PENDING_IDS; do printf '"%s",' "$id"; done | sed 's/,$//')" \
    >"$BRIEF/run.json"
fi
env_close

if [ "$DRY" = 1 ]; then
  echo "Dry run: the clone, its checks, the production env and the runner's reads all worked. Stopping before Claude (nothing published)."
  status dry-run "everything before Claude worked"
  notify "Reels $MODE dry run worked (launchd, the clone, the env)"
  echo "== Done ($(date)): dry run"
  exit 0
fi

if [ "$MODE" = daily ] && [ -z "$PENDING_IDS" ]; then
  echo "No reels waiting on a fix."
  [ "${NOTE_INSIGHTS:-0}" = 1 ] &&
    alert "Reels: Instagram numbers failed 3 runs in a row" \
      "reel:insights has failed on the last 3 daily runs. The reels themselves are fine; the numbers on the reel pages and in the growth digest have stopped updating."
  status ok "nothing flagged${UNSENT:+; email failed for $UNSENT}"
  echo "== Done ($(date))"
  exit 0
fi

# --- Claude, with no env anywhere --------------------------------------------

# Nothing Claude started may outlive it. Its processes carry PR_REELS_RUN
# in their environment; anything still running with it is stopped, and if
# something won't stop, the lock stays held (a stale lock clears in 4 h).
tagged() {
  # The tag reaches awk through its environment under another name, so
  # this search never finds itself.
  ps eww -axo pid=,command= 2>/dev/null |
    SWEEP_TAG="$TAG" SWEEP_ME="$$" \
      awk 'index($0, " PR_REELS_RUN=" ENVIRON["SWEEP_TAG"]) && $1 != ENVIRON["SWEEP_ME"] {print $1}' ||
    true
}
sweep() {
  local left
  for sig in TERM TERM KILL; do
    left="$(tagged)"
    [ -z "$left" ] && return 0
    echo "Stopping what Claude left running ($sig): $(echo "$left" | tr '\n' ' ')"
    # shellcheck disable=SC2086
    kill "-$sig" $left 2>/dev/null || true
    sleep 3
  done
  [ -z "$(tagged)" ]
}

# Claude's words never go in the log (or the email): they go to their
# own file, without control characters, and the log says where.
keep_text() {
  LC_ALL=C tr -d '\000-\010\013-\037\177' <"$1" >"$2"
  rm -f "$1"
}

# run_claude <step> [soft]: one headless step; the env must be closed.
#   run_claude critique <id>   the read-only critique of one render, saved
#                              to .reels/brief/critique-<id>.txt (data)
# The clone isn't trusted again until the checks pass and node_modules is
# fresh. With "soft", Claude itself failing (an error, a timeout) is
# reported and returns 1 instead of ending the run; the checks never are.
run_claude() {
  [ -z "$ENVDIR" ] || fail "refusing to start Claude while the env exists"
  local step="$1" out raw code=0 limit="$LIMIT"
  local args=("/reel-week $step")
  if [ "$step" = critique ]; then
    local id="$2"
    out="$BRIEF/critique-$id.txt"
    limit=900
    args=("$(sed -e "s#{SHEET}#.reels/$id/sheet.png#" -e "s#{COVER}#.reels/$id/cover.png#" \
      -e "s#{SPEC}#scripts/reels/specs/$id.json#" "$REPO/scripts/reels/critique.md")" critique)
    echo "-- Claude, read-only: a critique of $id"
  else
    out="$DATA/logs/$MODE-$STAMP.claude-$step.txt"
    echo "-- Claude: /reel-week $step"
  fi
  raw="$(mktemp "$DATA/logs/.claude.XXXXXX")"
  TRUSTED=0
  PR_REELS_RUN="$TAG" /usr/bin/perl "$REPO/scripts/reels/timeout.pl" "$limit" \
    bash "$REPO/scripts/reels/claude.sh" "$REPO" "${args[@]}" \
    </dev/null >"$raw" 2>&1 || code=$?
  keep_text "$raw" "$out"
  echo "   (Claude said $(wc -l <"$out" | tr -d ' ') lines: $out)"
  if ! sweep; then
    # The lock stays: with no pid in it, only its age (4 hours) frees it.
    rm -f "$LOCK/pid"
    HAVE_LOCK=0
    fail "processes Claude started wouldn't stop; the lock stays held"
  fi
  # Nothing but the specs may have changed, ignored files included (only
  # node_modules and the renders may be there). The names go to a file
  # beside the log, never into it.
  local bad
  bad="$(G status --porcelain --untracked-files=all | cut -c4- | grep -Ev "$ALLOWED_RE" || true)"
  if [ -n "$bad" ]; then
    printf '%s\n' "$bad" | LC_ALL=C tr -d '\000-\010\013-\037\177' >"$LOG.changed.txt"
    fail "$(echo "$bad" | wc -l | tr -d ' ') file(s) outside the specs changed (names in $LOG.changed.txt)"
  fi
  G diff --quiet "origin/$REF" -- . ':!scripts/reels/specs' ||
    fail "tracked files outside the specs differ from origin/$REF"
  bad="$(ignored_extra)"
  if [ -n "$bad" ]; then
    printf '%s\n' "$bad" | LC_ALL=C tr -d '\000-\010\013-\037\177' >"$LOG.changed.txt"
    fail "$(echo "$bad" | wc -l | tr -d ' ') unexpected file(s) appeared (names in $LOG.changed.txt)"
  fi
  reinstall || fail "pnpm install failed after Claude"
  [ -z "$(ignored_extra)" ] || fail "unexpected files in the clone after Claude"
  TRUSTED=1
  if [ "$code" != 0 ]; then
    local why="claude exited $code"
    [ "$code" = 142 ] && why="Claude ran past ${limit}s; it and everything it started were stopped"
    local soft="${2:-}"
    [ "$step" = critique ] && soft="${3:-}"
    [ "$soft" = soft ] && {
      echo "($why)"
      return 1
    }
    fail "$why"
  fi
  return 0
}

# The pre-polish copies (spec and render) of each reel polish touched.
SNAP="$DATA/polish-snapshot"
rm -rf "$SNAP"
POLISHED_IDS=""
restore_snapshot() {
  cp "$SNAP/$1/spec.json" "$REPO/scripts/reels/specs/$1.json"
  rm -rf "$REPO/.reels/$1"
  cp -R "$SNAP/$1/render" "$REPO/.reels/$1"
}

if [ "$MODE" = weekly ]; then
  # The top 5: Claude's choice, checked, then drafted by the runner. If the
  # step fails or its answer isn't a topic, there's no top 5 this week; the
  # weekend reel goes on.
  PICK=SKIP
  if [ "$HAVE_COUNTDOWN" = 1 ]; then
    echo "This week's top 5 is already made."
  elif run_claude topic soft && [ -f "$REPO/$TOPIC_FILE" ]; then
    PICK="$(node -e '
      const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      if (j.skip) { console.log("SKIP"); process.exit(0); }
      const ok = typeof j.topic === "string" && /^[A-Za-z][A-Za-z0-9 ,&'"'"'-]{2,59}$/.test(j.topic)
        && ["parks", "indoor"].includes(j.source ?? "parks");
      if (!ok) process.exit(3);
      console.log(`${j.source ?? "parks"}\t${j.topic}`);' "$REPO/$TOPIC_FILE" 2>/dev/null)" ||
      PICK=SKIP
  fi
  [ "$PICK" = SKIP ] && [ "$HAVE_COUNTDOWN" = 0 ] && echo "No top 5 this week."
  if [ "$PICK" != SKIP ]; then
    # (node_modules was reinstalled when the topic step's checks passed.)
    env_open || fail "couldn't pull the production env"
    code=0
    runenv draft.mts --source "${PICK%%$'\t'*}" --topic "${PICK#*$'\t'}" \
      --week "$COUNTDOWN_WEEK" --force \
      >"$BRIEF/draft-countdown.txt" 2>&1 || code=$?
    env_close
    COUNTDOWN_ID="$(sed -n 's/^SPEC_ID=//p' "$BRIEF/draft-countdown.txt" | head -1)"
    [ "$code" = 0 ] && [ -n "$COUNTDOWN_ID" ] ||
      echo "(the top 5 draft stopped: $(plain "$(grep 'reel:draft:' "$BRIEF/draft-countdown.txt" | head -1)" 200))"
  fi
  printf '{"topicFile":"%s","weekendId":"%s","countdownId":"%s","fixes":[%s]}\n' \
    "$TOPIC_FILE" "$WEEKEND_ID" "$COUNTDOWN_ID" \
    "$(for id in $PENDING_IDS; do printf '"%s",' "$id"; done | sed 's/,$//')" \
    >"$BRIEF/run.json"
  if [ -n "$WEEKEND_ID$COUNTDOWN_ID$PENDING_IDS" ]; then
    run_claude write
  else
    echo "Nothing new to write this week."
  fi
  # A fresh pair of eyes on each new render (read-only), then Claude fixes
  # what's real. A critique that fails is skipped; the reel still goes.
  CRITIQUES=""
  for id in $WEEKEND_ID $COUNTDOWN_ID; do
    [ -f "$REPO/.reels/$id/render.json" ] || continue
    [ -f "$REPO/scripts/reels/specs/$id.skip" ] && continue
    if run_claude critique "$id" soft; then
      CRITIQUES="$CRITIQUES $id"
    else
      rm -f "$BRIEF/critique-$id.txt"
      echo "(no critique for $id this week)"
    fi
  done
  if [ -n "$CRITIQUES" ]; then
    printf '{"topicFile":"%s","weekendId":"%s","countdownId":"%s","critiques":[%s],"fixes":[]}\n' \
      "$TOPIC_FILE" "$WEEKEND_ID" "$COUNTDOWN_ID" \
      "$(for id in $CRITIQUES; do printf '"%s",' "$id"; done | sed 's/,$//')" \
      >"$BRIEF/run.json"
    # Polish can't lose a finished reel or change its facts: each spec and
    # render is kept aside first, and put back if polish fails, changes a
    # fact from data, or leaves no clean render of its spec. The copies
    # stay until publishing, in case publish refuses the polished one.
    rm -rf "$SNAP"
    for id in $CRITIQUES; do
      mkdir -p "$SNAP/$id"
      cp "$REPO/scripts/reels/specs/$id.json" "$SNAP/$id/spec.json"
      cp -R "$REPO/.reels/$id" "$SNAP/$id/render"
    done
    POLISHED=1
    run_claude polish soft || POLISHED=0
    for id in $CRITIQUES; do
      if [ "$POLISHED" = 1 ] && [ ! -f "$REPO/scripts/reels/specs/$id.skip" ] &&
        (cd "$REPO" && pnpm exec tsx scripts/reels/check-render.mts ".reels/$id" "scripts/reels/specs/$id.json" --since "$SNAP/$id/spec.json" >/dev/null 2>&1); then
        POLISHED_IDS="$POLISHED_IDS $id"
        continue
      fi
      [ -f "$REPO/scripts/reels/specs/$id.skip" ] && continue
      echo "(polish left $id without a clean render of the same facts: putting back the one from before it)"
      restore_snapshot "$id"
    done
  fi
else
  run_claude fixes
fi

# Specs Claude wrote or fixed: archived here (the reels table holds the
# published copy, which reel:revise --write-spec restores).
CHANGED="$(G status --porcelain --untracked-files=all | cut -c4- | grep -E "$ALLOWED_RE" || true)"
if [ -n "$CHANGED" ]; then
  ARCH="$DATA/specs-archive/$STAMP"
  mkdir -p "$ARCH"
  while IFS= read -r f; do
    [ -f "$REPO/$f" ] && cp "$REPO/$f" "$ARCH/"
  done <<<"$CHANGED"
  echo "Archived $(echo "$CHANGED" | wc -l | tr -d ' ') spec file(s) to $ARCH"
fi

# --- After Claude: fresh node_modules, then the runner publishes --------------

PUBLISHED=""
PROBLEMS=""
env_open || fail "couldn't pull the production env to publish"
for id in $PENDING_IDS $WEEKEND_ID $COUNTDOWN_ID; do
  [ -n "$id" ] || continue
  if [ -f "$REPO/scripts/reels/specs/$id.skip" ]; then continue; fi
  if [ ! -f "$REPO/.reels/$id/render.json" ]; then
    PROBLEMS="$PROBLEMS $id (no finished render)"
    continue
  fi
  code=0
  runenv publish.mts ".reels/$id" "scripts/reels/specs/$id.json" || code=$?
  # Publish refused the polished version: the one from before polish (spec
  # and render together, so still byte-matched) goes instead.
  if [ "$code" != 0 ] && [ "$code" != 4 ] && case " $POLISHED_IDS " in *" $id "*) true ;; *) false ;; esac; then
    echo "(publish refused the polished $id: publishing the one from before polish)"
    restore_snapshot "$id"
    code=0
    runenv publish.mts ".reels/$id" "scripts/reels/specs/$id.json" || code=$?
  fi
  case "$code" in
    0) PUBLISHED="$PUBLISHED $id" ;;
    # Saved, but James's email failed: the emails step below tries again.
    4) PUBLISHED="$PUBLISHED $id" ;;
    *) PROBLEMS="$PROBLEMS $id (publish refused it)" ;;
  esac
done
send_unsent
rm -rf "$SNAP"

# The weekly run's real result: is the weekend reel published, or is there
# a written reason it isn't?
if [ "$MODE" = weekly ]; then
  CHECK="$(runenv check-week.mts)" || fail "couldn't check for this week's weekend reel"
  WID="$(printf '%s' "$CHECK" | json_field id)"
  [ "$(printf '%s' "$CHECK" | json_field exists)" = true ] && WID=""
fi
env_close

[ "${NOTE_INSIGHTS:-0}" = 1 ] &&
  alert "Reels: Instagram numbers failed 3 runs in a row" \
    "reel:insights has failed on the last 3 daily runs. The reels themselves are fine; the numbers on the reel pages and in the growth digest have stopped updating."

if [ "$MODE" = weekly ] && [ -n "${WID:-}" ]; then
  SKIP="$REPO/scripts/reels/specs/$WID.skip"
  if [ -f "$SKIP" ]; then
    WHY="$(plain "$(head -c 400 "$SKIP")" 120)"
    echo "No weekend reel this week: $WHY"
    notify "Reels: no weekend reel this week ($WHY)"
  else
    fail "the run ended without publishing $WID and without a reason ($WID.skip)${PROBLEMS:+; also:$PROBLEMS}"
  fi
fi
[ -z "$PROBLEMS" ] || fail "not published:$PROBLEMS"

status ok "published:${PUBLISHED:- nothing}${UNSENT:+; email failed for $UNSENT}"
notify "Reels $MODE run done"
echo "== Done ($(date)): published${PUBLISHED:- nothing}"
