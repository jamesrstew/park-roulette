#!/bin/bash
# The scheduled reels run on James's Mac (docs/reels.md, "The scheduler").
#
#   run.sh weekly   Thursday morning: this week's list reel ("This weekend
#                   with kids"), with no Claude: draft it from the events,
#                   render it, check the render and queue it to post
#                   itself (reel:publish --auto), or record a thin week's
#                   skip. A second, later start the same day does nothing
#                   if the first finished.
#   run.sh redraft  Thursday 2:37 pm: draft the list reel again. If the
#                   events changed what it says, render it again and
#                   replace the queued post (only while it's queued);
#                   otherwise nothing.
#   run.sh daily    Twice a day: read Instagram numbers for posted reels,
#                   and only if James flagged a line on an older reel, fix
#                   it the same day. Nothing flagged: no Claude.
#   run.sh pairing  Monday morning: on a park pairings week, the
#                   pairing reel, with no Claude: drafted from the
#                   carousel the server made that morning, rendered,
#                   checked and queued to post itself in the carousel's
#                   place at 7:45 pm (reel:publish --auto). No queued
#                   carousel (an Unpack week, or not made yet): nothing to
#                   do. If no reel goes, the carousel does. A second, later
#                   start the same day does nothing if the first finished.
#
# Started by launchd (launchd/quest.parkroulette.reels-*.plist) from a
# dedicated clone at ~/park-roulette-data/reels/repo, reset to origin/main,
# never from the shared main checkout.
#
# Every run's steps are the runner's (the env is closed while it renders),
# but for headless Claude in four short steps: the daily run's fixes, the
# pairing reel's lines (/reel-week pairing), and a trending song for a
# queued list or pairing reel (/reel-week music, which may only read and
# write its pick). Claude never has a path to production secrets: the
# runner does every step that needs the production env itself, and the
# env exists only while those steps run, never while Claude does:
#
#   env: pending fixes, their notes and specs -> .reels/brief/ and
#        scripts/reels/specs/                              (env deleted)
#   Claude: rewrites the flagged lines and renders (scripts/reels/claude.sh)
#   checks after it: only the specs changed; node_modules reinstalled
#   env: publishes each finished render                    (env deleted)
#
# Before any env is pulled, the clone must match origin/main exactly. The
# env is pulled into an owner-only folder deleted right after, and each
# script gets only the keys it needs (envkeys.sh). Nothing is committed or
# pushed. Failures write status-<mode>.json, post a notification and email
# ALERT_EMAIL a short note in the runner's own words (never Claude's text:
# what Claude says goes to its own file beside the log).

set -euo pipefail

MODE="${1:-}"
case "$MODE" in weekly | redraft | daily | pairing) ;; *)
  echo "usage: run.sh weekly|redraft|daily|pairing [--dry-run]" >&2
  exit 64
  ;;
esac
# --dry-run: everything up to Claude or the render (the lock, the clone,
# the checks, the production env and the runner's reads, the list reel's
# draft), then stop: no Claude, nothing rendered or published, no
# Instagram numbers written. For proving launchd can run it
# (scripts/reels/install.sh installs a job for it).
DRY=0
case "${2:-}" in
  "") ;;
  --dry-run) DRY=1 ;;
  *)
    echo "usage: run.sh weekly|redraft|daily|pairing [--dry-run]" >&2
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
LIMIT="${PR_REELS_LIMIT:-2700}"
# The longest the list reel's render may take (seconds).
RENDER_LIMIT="${PR_REELS_RENDER_LIMIT:-1800}"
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
  ENVDIR="$(mktemp -d "$DATA/env.XXXXXX")" || return 1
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
  f="$(mktemp "$ENVDIR/script.XXXXXX")" || return 70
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

# The clock and "done today?" rules (too_late, pairing_too_late,
# finished_today, pairing_status): scripts/reels/runlib.sh, beside this
# script in the same clone. A second weekly or pairing start (the backup)
# does nothing once one finished today: checked now, and again once this
# run holds the lock (the first may have finished while this one waited).
# shellcheck source=scripts/reels/runlib.sh
. "$(dirname "${BASH_SOURCE[0]}")/runlib.sh"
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
if [ "$MODE" != daily ]; then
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
    [ "$MODE" != daily ] &&
      notify "Reels: the $MODE run was skipped (another run held the lock for an hour)"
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
TOOLS="git node pnpm ffmpeg vercel perl"
# The daily fixes start Claude (the pairing reel's place lines too, but
# without Claude it goes with no lines: pairing_lines checks for itself).
[ "$MODE" = daily ] && TOOLS="$TOOLS claude"
for tool in $TOOLS; do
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

# json_field <field>: one field of the JSON on stdin.
json_field() {
  node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>process.stdout.write(String(JSON.parse(s)[process.argv[1]])))' "$1"
}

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

# run_claude <step> [soft]: one headless step; the env must be closed. The
# clone isn't trusted again until the checks pass and node_modules is
# fresh. Soft: Claude's own failure (its exit, its time) returns 1 instead
# of failing the run; a broken check still fails it.
run_claude() {
  [ -z "$ENVDIR" ] || fail "refusing to start Claude while the env exists"
  local step="$1" soft="${2:-}" out raw code=0 limit="$LIMIT"
  # The pairing reel's lines and a song pick are short jobs.
  [ "$step" = pairing ] && limit="${PR_REELS_LINES_LIMIT:-900}"
  [ "$step" = music ] && limit="${PR_REELS_MUSIC_LIMIT:-300}"
  local args=("/reel-week $step")
  # A song pick reads and writes its pick only (claude.sh music).
  [ "$step" = music ] && args+=(music)
  out="$DATA/logs/$MODE-$STAMP.claude-$step.txt"
  echo "-- Claude: /reel-week $step"
  raw="$(mktemp "$DATA/logs/.claude.XXXXXX")" || fail "couldn't make a temp file for Claude"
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
    if [ "$soft" = soft ]; then
      echo "   ($why)"
      return 1
    fi
    fail "$why"
  fi
  return 0
}

# --- The weekly list reel: no Claude, every step the runner's --------------


# post_state: this week's reel post into POST and HAS (env open). Every
# command substitution says when it fails: under set -e a failure inside
# one would otherwise end the run with no reason (bash 3.2 has no -E).
post_state() {
  local check
  check="$(runenv check-week.mts --kind list "$@")" ||
    fail "couldn't check what this week already has"
  WID="$(printf '%s' "$check" | json_field id)" || fail "check-week gave no id"
  POST="$(printf '%s' "$check" | json_field post)" || fail "check-week gave no post"
  HAS="$(printf '%s' "$check" | json_field hasReel)" || fail "check-week gave no hasReel"
  SAME="$(printf '%s' "$check" | json_field same)" || fail "check-week gave no same"
}

# open_post: is this week's post one the Mac may still hand in or
# replace (none, queued, or a thin week's skip)?
open_post() {
  case "$POST:$HAS" in
    null:* | queued:* | skipped:false) return 0 ;;
    *) return 1 ;;
  esac
}

# list_reel: this week's list reel, drafted from the stored events,
# rendered, checked and queued to post itself (the env open). Sets
# LIST_RESULT. Only "not enough events" (the drafter's exit 3) means no
# reel, recorded as a skipped reel post (and a .skip); any other failure
# fails the run. A post past queued (being made, out, or skipped by the
# server) is left alone: the server's alert names the runbook. So is a
# post the server claims while this one renders (a clean exit, no alert).
LIST_RESULT=""
POST=""
HAS=""
SAME=""
list_reel() {
  local code=0 id why
  post_state
  if ! open_post; then
    LIST_RESULT="this week's reel post is $POST; nothing to do"
    echo "$LIST_RESULT"
    return 0
  fi
  runenv draft.mts --source events --kind list --force >"$BRIEF/draft-list.txt" 2>&1 || code=$?
  id="$(sed -n 's/^SPEC_ID=//p' "$BRIEF/draft-list.txt" | head -1)" ||
    fail "couldn't read the draft's output"
  if [ "$code" = 3 ]; then
    why="$(plain "$(grep 'reel:draft:' "$BRIEF/draft-list.txt" | head -1 | sed 's/^.*reel:draft: //')" 200)" ||
      fail "couldn't read why the draft stopped"
    why="${why:-not enough events this weekend}"
    LIST_RESULT="no reel this week: $why"
    echo "$LIST_RESULT"
    if [ "$POST" = skipped ]; then return 0; fi # already recorded
    if [ "$DRY" = 1 ]; then
      echo "(dry run: the skip isn't recorded)"
      return 0
    fi
    printf '%s\n' "$why" >"$REPO/scripts/reels/specs/$WID.skip"
    code=0
    runenv publish.mts --auto --skip "$why" || code=$?
    case "$code" in
      0) ;;
      5) LIST_RESULT="this week's reel post moved on; nothing to do" ;;
      *) fail "couldn't record this week's skip in the database" ;;
    esac
    return 0
  fi
  [ "$code" = 0 ] && [ -n "$id" ] || fail "the list reel's draft failed (exit $code)"
  [ "$id" = "$WID" ] || fail "the draft made $id, not this week's $WID"
  if [ "$POST" = queued ]; then
    post_state --spec "scripts/reels/specs/$id.json"
    if [ "$SAME" = true ]; then
      LIST_RESULT="the queued post already says this ($id); nothing to do"
      echo "$LIST_RESULT"
      return 0
    fi
    echo "The events changed what $id says: rendering it again to replace the queued post."
  fi
  if [ "$DRY" = 1 ]; then
    LIST_RESULT="would render and queue $id"
    echo "(dry run: $LIST_RESULT)"
    return 0
  fi
  # The render needs no env: closed while it runs.
  env_close
  code=0
  (cd "$REPO" && /usr/bin/perl "$REPO/scripts/reels/timeout.pl" "$RENDER_LIMIT" \
    pnpm exec tsx scripts/reels/render.mts "scripts/reels/specs/$id.json" \
    </dev/null >"$BRIEF/render-$id.txt" 2>&1) || code=$?
  [ "$code" = 0 ] || fail "the list reel's render failed (exit $code; $BRIEF/render-$id.txt)"
  (cd "$REPO" && pnpm exec tsx scripts/reels/check-render.mts ".reels/$id" "scripts/reels/specs/$id.json") ||
    fail "the list reel's render isn't clean"
  env_open || fail "couldn't pull the production env to publish"
  # The server may have claimed it (or the evening gone) while this one
  # rendered: then there's nothing to hand in, and nothing is wrong.
  if too_late; then
    LIST_RESULT="the render finished after 9:45 pm Thursday; nothing to hand in"
    echo "$LIST_RESULT"
    return 0
  fi
  post_state
  if ! open_post; then
    LIST_RESULT="this week's reel post is $POST now; nothing to do"
    echo "$LIST_RESULT"
    return 0
  fi
  code=0
  runenv publish.mts --auto ".reels/$id" "scripts/reels/specs/$id.json" || code=$?
  case "$code" in
    0) LIST_RESULT="queued $id to post Thursday 7:45 pm" ;;
    # The server claimed it between the check and the publish.
    5) LIST_RESULT="this week's reel post moved on; nothing to do" ;;
    *) fail "reel:publish --auto refused $id" ;;
  esac
  if [ "$code" = 0 ]; then
    pick_music list "$id"
    LIST_RESULT="$LIST_RESULT, with $MUSIC_NOTE"
  fi
  echo "$LIST_RESULT"
}

# pick_music <list|pairing> <id>: a trending song for the reel just
# queued (docs/reels.md "Trending music"): the runner reads Instagram's
# trending list (music-pick.mts --list), Claude picks a family-friendly,
# upbeat one or none (/reel-week music, no env anywhere), and the runner
# keeps it on the post if it's one of the candidates (--set). Any trouble
# means the week's search at 7:45 pm, as before: never a failed run. The
# env is open before and after.
MUSIC_NOTE=""
pick_music() {
  local kind="$1" id="$2" code=0 sum
  local cand="$BRIEF/music-$kind.json" pick="scripts/reels/specs/$id-music.json"
  rm -f "$REPO/$pick" "$cand"
  MUSIC_NOTE="the week's music search"
  runenv music-pick.mts --list "$kind" "$cand" >"$BRIEF/music-list.txt" 2>&1 || code=$?
  if [ "$code" != 0 ]; then
    [ "$code" = 3 ] || MUSIC_NOTE="the trending list didn't load; $MUSIC_NOTE"
    echo "Music: $MUSIC_NOTE"
    return 0
  fi
  if ! command -v claude >/dev/null; then
    echo "Music: claude isn't on PATH; $MUSIC_NOTE"
    return 0
  fi
  # Claude may write only its pick: the candidates must be the runner's,
  # byte for byte, afterward.
  sum="$(shasum -a 256 "$cand" | cut -c1-64)"
  env_close
  printf '{"musicKind":"%s","candidates":".reels/brief/music-%s.json","pickFile":"%s"}\n' \
    "$kind" "$kind" "$pick" >"$BRIEF/run.json"
  local picked=1
  run_claude music soft || picked=0
  pick_env_open
  if [ "$picked" = 0 ]; then
    rm -f "$REPO/$pick"
    echo "Music: Claude's step failed; $MUSIC_NOTE"
    return 0
  fi
  if [ "$(shasum -a 256 "$cand" | cut -c1-64)" != "$sum" ]; then
    rm -f "$REPO/$pick"
    echo "Music: the candidates changed while Claude ran; $MUSIC_NOTE"
    return 0
  fi
  code=0
  runenv music-pick.mts --set "$kind" "$cand" "$pick" >"$BRIEF/music-set.txt" 2>&1 || code=$?
  rm -f "$REPO/$pick"
  if [ "$code" = 0 ]; then
    # The song, from the runner's own candidates file (never Claude's
    # words), so James sees what will play.
    MUSIC_NOTE="the trending song $(plain "$(sed -n 's/^SONG=//p' "$BRIEF/music-set.txt" | head -1)" 120)"
  fi
  echo "Music: $MUSIC_NOTE"
}

# The env again after Claude, a few tries (a blip mustn't fail a run whose
# reel is already queued; the callers need the env afterward).
pick_env_open() {
  local n
  for n in 1 2 3; do
    env_open && return 0
    # A pull that failed partway leaves its folder: gone before a retry.
    env_close
    sleep $((n * 10))
  done
  fail "couldn't pull the production env again after the song pick"
}

# --- The pairing reel: the runner's, but for Claude's place lines ----------


# pairing_state: this week's pairing reel post and its carousel into POST,
# HAS, SAME and CAROUSEL (env open).
CAROUSEL=""
pairing_state() {
  local check
  check="$(runenv check-week.mts --kind pairing "$@")" ||
    fail "couldn't check what this week already has"
  WID="$(printf '%s' "$check" | json_field id)" || fail "check-week gave no id"
  POST="$(printf '%s' "$check" | json_field post)" || fail "check-week gave no post"
  HAS="$(printf '%s' "$check" | json_field hasReel)" || fail "check-week gave no hasReel"
  SAME="$(printf '%s' "$check" | json_field same)" || fail "check-week gave no same"
  CAROUSEL="$(printf '%s' "$check" | json_field carousel)" || fail "check-week gave no carousel"
}

# pairing_reel: this week's pairing reel, drafted from the queued park
# pairings carousel, rendered, checked and queued to post itself in its
# place (the env open). Sets PAIRING_RESULT. No queued carousel (or the
# drafter's exit 3) means no reel, and nothing is wrong: the carousel, if
# any, goes as it always did. A post past queued is left alone.
# pairing_lines <id>: Claude writes each food place's line from its Google
# texts and each park's play line from its profile, unlike earlier reels'
# lines (/reel-week pairing; docs/reels.md "The place lines"), then the
# runner keeps only the lines that pass every rule (reel:lines --clean): a
# spec that changed anything else goes back to the draft. Any trouble with
# Claude means no lines, never no reel. The env must be closed.
LINES_NOTE=""
pairing_lines() {
  local id="$1" draft="$BRIEF/draft-$1.json" said
  cp "$REPO/scripts/reels/specs/$id.json" "$draft" || fail "couldn't keep the draft"
  printf '{"pairingId":"%s","pastLines":".reels/brief/past-lines.json"}\n' "$id" >"$BRIEF/run.json"
  if ! command -v claude >/dev/null; then
    LINES_NOTE="no place lines (claude isn't on PATH)"
    echo "$LINES_NOTE"
    return 0
  fi
  if ! run_claude pairing soft; then
    cp "$draft" "$REPO/scripts/reels/specs/$id.json"
    LINES_NOTE="no place lines (Claude's step failed)"
    echo "$LINES_NOTE"
    return 0
  fi
  said="$(cd "$REPO" && pnpm exec tsx scripts/reels/lines.mts "scripts/reels/specs/$id.json" --clean --since "$draft" --past "$BRIEF/past-lines.json" 2>&1)" || {
    cp "$draft" "$REPO/scripts/reels/specs/$id.json"
    said="the line check failed; no place lines"
  }
  LINES_NOTE="$(plain "$said" 300)"
  echo "Place lines: $LINES_NOTE"
}

PAIRING_RESULT=""
# "waiting" when there was no carousel yet: the 10:37 backup looks again.
PAIRING_STATUS=ok
pairing_reel() {
  local code=0 id why
  pairing_state
  if [ "$CAROUSEL" != queued ]; then
    PAIRING_RESULT="no queued park pairings carousel this week ($CAROUSEL); nothing to do"
    PAIRING_STATUS="$(pairing_status "$CAROUSEL")"
    echo "$PAIRING_RESULT"
    return 0
  fi
  if ! open_post; then
    PAIRING_RESULT="this week's pairing reel post is $POST; nothing to do"
    echo "$PAIRING_RESULT"
    return 0
  fi
  runenv draft.mts --kind pairing --force >"$BRIEF/draft-pairing.txt" 2>&1 || code=$?
  id="$(sed -n 's/^SPEC_ID=//p' "$BRIEF/draft-pairing.txt" | head -1)" ||
    fail "couldn't read the draft's output"
  if [ "$code" = 3 ]; then
    why="$(plain "$(grep 'reel:draft:' "$BRIEF/draft-pairing.txt" | head -1 | sed 's/^.*reel:draft: //')" 200)" ||
      fail "couldn't read why the draft stopped"
    PAIRING_RESULT="no pairing reel this week: ${why:-no carousel}"
    echo "$PAIRING_RESULT"
    return 0
  fi
  [ "$code" = 0 ] && [ -n "$id" ] || fail "the pairing reel's draft failed (exit $code)"
  [ "$id" = "$WID" ] || fail "the draft made $id, not this week's $WID"
  if [ "$POST" = queued ]; then
    pairing_state --spec "scripts/reels/specs/$id.json"
    if [ "$SAME" = true ]; then
      PAIRING_RESULT="the queued post already says this ($id); nothing to do"
      echo "$PAIRING_RESULT"
      return 0
    fi
    echo "The carousel changed what $id says: rendering it again to replace the queued post."
  fi
  if [ "$DRY" = 1 ]; then
    PAIRING_RESULT="would render and queue $id"
    echo "(dry run: $PAIRING_RESULT)"
    return 0
  fi
  # Earlier reels' lines (so a place that comes back gets something new);
  # none is fine.
  if ! runenv past-lines.mts "$id" "$BRIEF/past-lines.json" >"$BRIEF/past-lines.txt" 2>&1; then
    echo "Earlier lines didn't load: no repeat check this week"
    printf '{"place":{},"play":{}}\n' >"$BRIEF/past-lines.json"
  else
    echo "Earlier lines: $(plain "$(cat "$BRIEF/past-lines.txt")" 120)"
  fi
  # Claude and the render need no env: closed while they run.
  env_close
  pairing_lines "$id"
  code=0
  (cd "$REPO" && /usr/bin/perl "$REPO/scripts/reels/timeout.pl" "$RENDER_LIMIT" \
    pnpm exec tsx scripts/reels/render.mts "scripts/reels/specs/$id.json" \
    </dev/null >"$BRIEF/render-$id.txt" 2>&1) || code=$?
  [ "$code" = 0 ] || fail "the pairing reel's render failed (exit $code; $BRIEF/render-$id.txt)"
  (cd "$REPO" && pnpm exec tsx scripts/reels/check-render.mts ".reels/$id" "scripts/reels/specs/$id.json") ||
    fail "the pairing reel's render isn't clean"
  env_open || fail "couldn't pull the production env to publish"
  if pairing_too_late; then
    PAIRING_RESULT="the render finished after 6 pm Monday; the carousel goes instead"
    echo "$PAIRING_RESULT"
    return 0
  fi
  pairing_state
  if [ "$CAROUSEL" != queued ] || ! open_post; then
    PAIRING_RESULT="this week's carousel is $CAROUSEL and its reel post $POST now; nothing to do"
    echo "$PAIRING_RESULT"
    return 0
  fi
  code=0
  runenv publish.mts --auto ".reels/$id" "scripts/reels/specs/$id.json" || code=$?
  case "$code" in
    0) PAIRING_RESULT="queued $id to post Monday 7:45 pm, in the carousel's place${LINES_NOTE:+ ($LINES_NOTE)}" ;;
    5) PAIRING_RESULT="this week's pairing reel post moved on; nothing to do" ;;
    *) fail "reel:publish --auto refused $id" ;;
  esac
  echo "$PAIRING_RESULT"
  # Handed in: the database must have it (the carousel still goes if not).
  if [ "$code" = 0 ]; then
    pairing_state
    [ "$POST" = queued ] ||
      fail "publish said it queued $id, but this week's pairing reel post is $POST"
    pick_music pairing "$id"
    PAIRING_RESULT="$PAIRING_RESULT, with $MUSIC_NOTE"
  fi
}

if [ "$MODE" = pairing ]; then
  if pairing_too_late; then
    PAIRING_RESULT="the pairing run only started $(date '+%A %H:%M'), too late for this week's pairing reel"
    echo "$PAIRING_RESULT"
  else
    pairing_reel
  fi
  env_close
  if [ "$DRY" = 1 ]; then
    echo "Dry run: the clone, its checks, the production env, the reads and the draft all worked. Stopping before the render (nothing published)."
    status dry-run "everything before the render worked"
    notify "Reels $MODE dry run worked (launchd, the clone, the env)"
    echo "== Done ($(date)): dry run"
    exit 0
  fi
  status "$PAIRING_STATUS" "$PAIRING_RESULT${UNSENT:+; email failed for $UNSENT}"
  notify "Reels $MODE run done: $(plain "$PAIRING_RESULT" 120)"
  echo "== Done ($(date)): $PAIRING_RESULT"
  exit 0
fi

if [ "$MODE" != daily ]; then
  if too_late; then
    # Past Thursday 9:45 pm: this week's post time is gone (the server
    # said so Thursday evening), and next weekend's waits for its Thursday.
    LIST_RESULT="the $MODE run only started $(date '+%A %H:%M'), too late for this weekend's reel"
    echo "$LIST_RESULT"
  else
    list_reel
    # The week must be decided: a reel post, or a thin week's skip.
    if [ "$DRY" = 0 ]; then
      post_state
      [ "$POST" != null ] ||
        fail "the run ended with no reel post and no skip for this week"
    fi
  fi
  env_close
  if [ "$DRY" = 1 ]; then
    echo "Dry run: the clone, its checks, the production env, the reads and the draft all worked. Stopping before the render (nothing published)."
    status dry-run "everything before the render worked"
    notify "Reels $MODE dry run worked (launchd, the clone, the env)"
    echo "== Done ($(date)): dry run"
    exit 0
  fi
  status ok "$LIST_RESULT${UNSENT:+; email failed for $UNSENT}"
  notify "Reels $MODE run done: $(plain "$LIST_RESULT" 120)"
  echo "== Done ($(date)): $LIST_RESULT"
  exit 0
fi

# --- The daily run: older reels James flagged --------------------------------

runenv pending.mts --json >"$BRIEF/pending.json" ||
  fail "couldn't check for flagged reels"
PENDING_IDS="$(node -e 'const j=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));if(!Array.isArray(j))process.exit(1);for(const r of j)if(/^[a-z0-9][a-z0-9-]{2,60}$/.test(r.id))console.log(r.id)' "$BRIEF/pending.json")" ||
  fail "reel:pending didn't answer with a list"
# Each flagged reel: James's notes, and its published spec back on disk.
for id in $PENDING_IDS; do
  runenv revise.mts "$id" --write-spec --json >"$BRIEF/fix-$id.json" ||
    fail "couldn't read James's notes on $id"
done
printf '{"fixes":[%s]}\n' \
  "$(for id in $PENDING_IDS; do printf '"%s",' "$id"; done | sed 's/,$//')" \
  >"$BRIEF/run.json"
env_close

if [ "$DRY" = 1 ]; then
  echo "Dry run: the clone, its checks, the production env and the runner's reads all worked. Stopping before Claude (nothing published)."
  status dry-run "everything before Claude worked"
  notify "Reels $MODE dry run worked (launchd, the clone, the env)"
  echo "== Done ($(date)): dry run"
  exit 0
fi

if [ -z "$PENDING_IDS" ]; then
  echo "No reels waiting on a fix."
  [ "${NOTE_INSIGHTS:-0}" = 1 ] &&
    alert "Reels: Instagram numbers failed 3 runs in a row" \
      "reel:insights has failed on the last 3 daily runs. The reels themselves are fine; the numbers on the reel pages and in the growth digest have stopped updating."
  status ok "nothing flagged${UNSENT:+; email failed for $UNSENT}"
  echo "== Done ($(date))"
  exit 0
fi

run_claude fixes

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
for id in $PENDING_IDS; do
  if [ -f "$REPO/scripts/reels/specs/$id.skip" ]; then continue; fi
  if [ ! -f "$REPO/.reels/$id/render.json" ]; then
    PROBLEMS="$PROBLEMS $id (no finished render)"
    continue
  fi
  code=0
  runenv publish.mts ".reels/$id" "scripts/reels/specs/$id.json" || code=$?
  case "$code" in
    0) PUBLISHED="$PUBLISHED $id" ;;
    # Saved, but James's email failed: the emails step below tries again.
    4) PUBLISHED="$PUBLISHED $id" ;;
    *) PROBLEMS="$PROBLEMS $id (publish refused it)" ;;
  esac
done
send_unsent
env_close

[ "${NOTE_INSIGHTS:-0}" = 1 ] &&
  alert "Reels: Instagram numbers failed 3 runs in a row" \
    "reel:insights has failed on the last 3 daily runs. The reels themselves are fine; the numbers on the reel pages and in the growth digest have stopped updating."

[ -z "$PROBLEMS" ] || fail "not published:$PROBLEMS"

status ok "published:${PUBLISHED:- nothing}${UNSENT:+; email failed for $UNSENT}"
notify "Reels $MODE run done"
echo "== Done ($(date)): published${PUBLISHED:- nothing}"
