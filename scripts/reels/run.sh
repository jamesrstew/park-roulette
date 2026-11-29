#!/bin/bash
# The scheduled reels run on James's Mac (docs/reels.md, "The scheduler").
#
#   run.sh weekly   Thursday morning: fix flagged reels, then this week's
#                   reels (the weekend reel, and a top 5 every other week),
#                   headless Claude Code following /reel-week.
#   run.sh daily    Every day: read Instagram numbers for posted reels, and
#                   only if James flagged a line, fix it the same day
#                   (/reel-week fixes-only). Nothing flagged: no Claude.
#
# Started by launchd (launchd/quest.parkroulette.reels-*.plist) from a
# dedicated clone at ~/park-roulette-data/reels/repo, reset to origin/main
# first, never from the shared main checkout. The clone isn't linked to
# Vercel (and must never be): the production env comes from James's linked
# main checkout (PR_VERCEL_CWD) through scripts/reels/prod.sh, into a temp
# folder that's deleted at once, never printed and never kept.
#
# Claude gets a short allowlist: read and edit files, the reels scripts
# (draft, render, publish dry-run, and prod.sh), read-only git. No push, no
# deploy, no other shell. This runner commits any new or changed spec to a
# reels/specs-<date> branch and pushes that branch (never main).
#
# Failures write status.json, post a macOS notification and email
# ALERT_EMAIL (scripts/reels/alert.mts) when the env can be had.

set -euo pipefail

MODE="${1:-}"
case "$MODE" in weekly | daily) ;; *)
  echo "usage: run.sh weekly|daily" >&2
  exit 64
  ;;
esac

DATA="${PR_REELS_HOME:-$HOME/park-roulette-data/reels}"
REPO="${PR_REELS_REPO:-$DATA/repo}"
export PR_VERCEL_CWD="${PR_VERCEL_CWD:-$HOME/Documents/GitHub/park-roulette}"
export CHROME_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
# The longest a Claude run may take before it's stopped (seconds).
LIMIT="${PR_REELS_LIMIT:-$([ "$MODE" = weekly ] && echo 5400 || echo 2700)}"
# For testing the runner only: the branch to run (always main from launchd),
# PR_REELS_PUSH=0 to keep a spec branch local, PR_REELS_EXTRA_PATH for stubs.
REF="${PR_REELS_REF:-main}"

mkdir -p "$DATA/logs"
STAMP="$(date +%Y-%m-%d-%H%M)"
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
# Test stubs (PR_REELS_EXTRA_PATH) come before everything.
if [ -n "${PR_REELS_EXTRA_PATH:-}" ]; then PATH="$PR_REELS_EXTRA_PATH:$PATH"; fi
export PATH

notify() {
  /usr/bin/osascript -e "display notification \"$1\" with title \"Park Roulette reels\"" >/dev/null 2>&1 || true
}

status() {
  # $1 status, $2 reason (no quotes or backslashes in it)
  printf '{"status":"%s","mode":"%s","at":"%s","reason":"%s","log":"%s"}\n' \
    "$1" "$MODE" "$(date -u +%FT%TZ)" "$2" "$LOG" >"$DATA/status-$MODE.json"
}

LOCK="$DATA/lock"
FAILING=0
fail() {
  [ "$FAILING" = 1 ] && exit 1
  FAILING=1
  trap - ERR
  local why="${1//\"/\'}"
  echo "FAILED: $why"
  status failed "$why"
  notify "Reels $MODE run FAILED: $why"
  # Email James too, when the env (and Resend) can be had. The body is the
  # reason and the log's tail, never the env.
  if [ -f "$REPO/scripts/reels/prod.sh" ] && [ -d "$REPO/node_modules" ]; then
    {
      echo "The $MODE reels run on James's Mac failed: $why"
      echo
      echo "Log: $LOG"
      echo
      echo "The last lines:"
      tail -n 60 "$LOG" 2>/dev/null || true
    } | (cd "$REPO" && bash scripts/reels/prod.sh alert.mts "Reels: the $MODE run failed") >/dev/null 2>&1 ||
      echo "(couldn't email the failure; the notification and status file have it)"
  fi
  rm -rf "$LOCK"
  exit 1
}
trap 'fail "unexpected error at line $LINENO"' ERR

# One run at a time. A daily run skips while another is going; the weekly
# run waits for a daily one to finish (up to an hour).
if [ "$MODE" = weekly ]; then
  for _ in $(seq 1 60); do
    [ -d "$LOCK" ] || break
    [ -n "$(find "$LOCK" -maxdepth 0 -mmin +240 2>/dev/null)" ] && break
    echo "A daily run is going; waiting a minute."
    sleep 60
  done
fi
if ! mkdir "$LOCK" 2>/dev/null; then
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +240 2>/dev/null)" ]; then
    echo "A stale lock from a run that died: taking it."
    rm -rf "$LOCK"
    mkdir "$LOCK"
  else
    echo "Another reels run is going; skipping this $MODE run."
    status skipped "another run was going"
    exit 0
  fi
fi
trap 'rm -rf "$LOCK"' EXIT

echo "== Reels $MODE run ($(date))"
for tool in git node pnpm claude ffmpeg vercel; do
  command -v "$tool" >/dev/null || fail "$tool not found on PATH"
done
[ -x "$CHROME_PATH" ] || fail "no Chrome at $CHROME_PATH"
[ -f "$PR_VERCEL_CWD/.vercel/project.json" ] ||
  fail "$PR_VERCEL_CWD isn't linked to Vercel (vercel env pull reads the link there)"

if [ ! -d "$REPO/.git" ]; then
  git clone --quiet --branch main https://github.com/jamesrstew/park-roulette.git "$REPO" ||
    fail "clone failed"
fi
git -C "$REPO" fetch --quiet origin "$REF" || fail "git fetch failed"
git -C "$REPO" checkout --quiet -B main "origin/$REF"
git -C "$REPO" reset --quiet --hard "origin/$REF"
git -C "$REPO" clean --quiet -fd -- scripts/reels/specs data/reels-backlog.json
cd "$REPO"
echo "At $(git rev-parse --short HEAD): $(git log -1 --format=%s)"
pnpm install --frozen-lockfile --prefer-offline >/dev/null || fail "pnpm install failed"

prod() { bash scripts/reels/prod.sh "$@"; }

if [ "$MODE" = daily ]; then
  # Instagram numbers for posted reels: worth a warning, never a failure.
  set +e
  prod insights.mts
  code=$?
  set -e
  case "$code" in
    0) ;;
    2) echo "(no Instagram token in the production env: numbers skipped)" ;;
    *) echo "(couldn't read Instagram numbers this run: exit $code)" ;;
  esac

  PENDING="$(prod pending.mts --json)" || fail "couldn't check for flagged reels"
  COUNT="$(printf '%s' "$PENDING" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);process.stdout.write(String(Array.isArray(j)?j.length:-1))}catch{process.stdout.write("-1")}})')"
  [ "$COUNT" -ge 0 ] 2>/dev/null || fail "reel:pending didn't answer with a list"
  if [ "$COUNT" = 0 ]; then
    echo "No reels waiting on a fix."
    status ok "nothing flagged"
    echo "== Done ($(date))"
    exit 0
  fi
  echo "$COUNT reel(s) waiting on a fix: running /reel-week fixes-only"
  PROMPT="/reel-week fixes-only"
else
  PROMPT="/reel-week"
fi

# Headless Claude Code: a tight allowlist, and anything else denied
# (dontAsk never stops to ask). Bash is limited to the reels scripts and
# read-only git; the production env only ever comes through prod.sh.
OUT="$DATA/logs/$MODE-$STAMP.claude.txt"
set +e
/usr/bin/perl -e 'alarm shift; exec @ARGV or die "exec: $!"' "$LIMIT" \
  claude -p "$PROMPT" \
  --permission-mode dontAsk \
  --no-session-persistence \
  --output-format text \
  --allowedTools \
  "Read" "Glob" "Grep" "Edit" "Write" "TodoWrite" "Agent" "Task" \
  "Bash(pnpm reel:draft:*)" \
  "Bash(pnpm reel:render:*)" \
  "Bash(pnpm reel:publish:*)" \
  "Bash(bash scripts/reels/prod.sh:*)" \
  "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" \
  --disallowedTools \
  "Bash(git push:*)" "Bash(git commit:*)" "Bash(git reset:*)" \
  "Bash(git checkout:*)" "Bash(vercel:*)" "Bash(curl:*)" \
  "WebFetch" "WebSearch" \
  </dev/null >"$OUT" 2>&1
code=$?
set -e
cat "$OUT"
[ "$code" = 142 ] && fail "Claude ran past ${LIMIT}s and was stopped"
[ "$code" = 0 ] || fail "claude exited $code"

# Specs Claude wrote or fixed: kept on a branch (never main) for the
# record. The published spec in the reels table is the durable copy the
# next run starts from (reel:revise --write-spec, reel:history).
CHANGED="$(git status --porcelain -- scripts/reels/specs data/reels-backlog.json)"
if [ -n "$CHANGED" ]; then
  BRANCH="reels/specs-$STAMP"
  git checkout --quiet -b "$BRANCH"
  git add -- scripts/reels/specs data/reels-backlog.json
  git commit --quiet -m "chore(reels): specs from the $MODE run, $STAMP" \
    -m "Made by the scheduled reels run on James's Mac (scripts/reels/run.sh)."
  pushed=0
  [ "${PR_REELS_PUSH:-1}" = 0 ] && echo "(PR_REELS_PUSH=0: not pushing $BRANCH)"
  for attempt in 1 2 3; do
    [ "${PR_REELS_PUSH:-1}" = 0 ] && break
    if git push --quiet origin "$BRANCH"; then
      pushed=1
      break
    fi
    sleep $((attempt * 10))
  done
  [ "$pushed" = 1 ] && echo "Pushed the specs to $BRANCH" ||
    echo "(couldn't push $BRANCH; the specs are on that branch in $REPO)"
  git checkout --quiet main
fi

status ok "$(head -c 160 <<<"$(tail -n 1 "$OUT" | tr -d '"\\')")"
notify "Reels $MODE run done"
echo "== Done ($(date))"
