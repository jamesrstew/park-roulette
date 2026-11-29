#!/bin/bash
# The scheduled reels run on James's Mac (docs/reels.md, "The scheduler").
#
#   run.sh weekly   Thursday morning: fix flagged reels, then this week's
#                   reels (the weekend reel, and a top 5 every other week),
#                   headless Claude Code following /reel-week. A second,
#                   later start the same day does nothing if the first
#                   finished.
#   run.sh daily    Twice a day: read Instagram numbers for posted reels,
#                   and only if James flagged a line, fix it the same day
#                   (/reel-week fixes-only). Nothing flagged: no Claude.
#
# Started by launchd (launchd/quest.parkroulette.reels-*.plist) from a
# dedicated clone at ~/park-roulette-data/reels/repo, reset to origin/main,
# never from the shared main checkout.
#
# Safety (the clone runs code with the production env, unattended):
# - Before any env is pulled, the clone must match origin/main exactly
#   (no change, no stray file, ignored files cleaned but node_modules).
# - The env is pulled once into an owner-only folder deleted when this
#   ends, and each script gets only the keys it needs (envkeys.sh).
# - Claude can edit only scripts/reels/specs/** and data/reels-backlog.json,
#   read only inside the clone, run only the reels scripts and prod.sh, and
#   has no MCP servers and none of James's user settings. Anything else is
#   denied (dontAsk). After it ends, any change outside those two paths
#   fails the run.
# - Nothing is pushed or committed: the published spec in the reels table
#   is the durable copy; this run archives changed specs locally.
# - Failures write status-<mode>.json, post a notification and email
#   ALERT_EMAIL a short, redacted note.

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
# The longest a Claude run may take before its whole process group is
# stopped (seconds).
LIMIT="${PR_REELS_LIMIT:-$([ "$MODE" = weekly ] && echo 5400 || echo 2700)}"
# For testing the runner only: the branch to run (always main from
# launchd) and PR_REELS_EXTRA_PATH for stub commands.
REF="${PR_REELS_REF:-main}"
# Paths Claude may change; anything else changed fails the run.
ALLOWED_RE='^(scripts/reels/specs/|data/reels-backlog\.json$)'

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

notify() {
  /usr/bin/osascript -e "display notification \"$1\" with title \"Park Roulette reels\"" >/dev/null 2>&1 || true
}

# status <status> <reason>: the status file, built by node (no quoting bugs).
status() {
  STATUS_FILE="$DATA/status-$MODE.json" S_STATUS="$1" S_REASON="$2" \
    S_MODE="$MODE" S_LOG="$LOG" S_DAY="$TODAY" node -e '
      const e = process.env;
      require("fs").writeFileSync(e.STATUS_FILE, JSON.stringify({
        status: e.S_STATUS, mode: e.S_MODE, day: e.S_DAY,
        at: new Date().toISOString(), reason: e.S_REASON.slice(0, 300),
        log: e.S_LOG,
      }) + "\n");' 2>/dev/null || true
}

# Anything that looks like a secret, out of what leaves the machine.
redact() {
  sed -E \
    -e 's#(postgres(ql)?://)[^[:space:]]+#\1[redacted]#g' \
    -e 's#([A-Za-z_]*(KEY|TOKEN|SECRET|PASSWORD|DATABASE_URL)[A-Za-z_]*[=:][[:space:]]*)[^[:space:]]+#\1[redacted]#g' \
    -e 's#[A-Za-z0-9_+/=.-]{32,}#[redacted]#g'
}

ENVDIR=""
cleanup() {
  [ -n "$ENVDIR" ] && rm -rf "$ENVDIR"
  [ "${HAVE_LOCK:-0}" = 1 ] && rm -rf "$LOCK"
  return 0
}
trap cleanup EXIT

# Runs one of the runner's own scripts with only its keys.
runenv() {
  local name="$1"
  shift
  local f
  f="$(mktemp "$ENVDIR/script.XXXXXX")"
  # shellcheck disable=SC2046
  reels_env_filter "$ENVDIR/full.env" "$f" $(reels_env_keys "$name")
  (cd "$REPO" && pnpm exec tsx --conditions react-server --env-file="$f" "scripts/reels/$name" "$@")
  local code=$?
  rm -f "$f"
  return $code
}

LOCK="$DATA/lock"
FAILING=0
# alert <subject> <reason>: a notification, and an email when the env is here.
alert() {
  notify "$1"
  if [ -n "$ENVDIR" ] && [ -f "$ENVDIR/full.env" ]; then
    {
      echo "$2"
      echo
      echo "Log on James's Mac: $LOG"
      echo
      echo "The last lines (secrets redacted):"
      tail -n 25 "$LOG" 2>/dev/null | redact || true
    } | runenv alert.mts "$1" >/dev/null 2>&1 ||
      echo "(couldn't email this; the notification and status file have it)"
  else
    echo "(no env this run, so no email; the notification and status file have it)"
  fi
}
fail() {
  [ "$FAILING" = 1 ] && exit 1
  FAILING=1
  trap - ERR
  echo "FAILED: $1"
  status failed "$1"
  alert "Reels: the $MODE run failed" "The $MODE reels run on James's Mac failed: $1"
  exit 1
}
trap 'fail "unexpected error at line $LINENO"' ERR

# A second weekly start (the 9:37 backup) does nothing once one finished today.
if [ "$MODE" = weekly ] && [ -f "$DATA/status-weekly.json" ]; then
  if node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s.day===process.argv[2]&&s.status==="ok"?0:1)' \
    "$DATA/status-weekly.json" "$TODAY" 2>/dev/null; then
    echo "This week's run already finished today; nothing to do."
    exit 0
  fi
fi

# One run at a time. A daily run skips while another is going; the weekly
# run waits for a daily one to finish (up to an hour), then says so.
if [ "$MODE" = weekly ]; then
  for _ in $(seq 1 60); do
    [ -d "$LOCK" ] || break
    [ -n "$(find "$LOCK" -maxdepth 0 -mmin +240 2>/dev/null)" ] && break
    echo "Another reels run is going; waiting a minute."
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
    [ "$MODE" = weekly ] &&
      notify "Reels: the weekly run was skipped (another run held the lock for an hour)"
    exit 0
  fi
fi
HAVE_LOCK=1
# An env folder a killed run left behind goes now, before anything else.
rm -rf "$DATA"/env.*

echo "== Reels $MODE run ($(date))"
for tool in git node pnpm claude ffmpeg vercel perl; do
  command -v "$tool" >/dev/null || fail "$tool not found on PATH"
done
[ -x "$CHROME_PATH" ] || fail "no Chrome at $CHROME_PATH"
[ -f "$PR_VERCEL_CWD/.vercel/project.json" ] ||
  fail "$PR_VERCEL_CWD isn't linked to Vercel (vercel env pull reads the link there)"

# The network may still be waking up: try for about five minutes.
fetched=0
for attempt in $(seq 1 10); do
  if [ ! -d "$REPO/.git" ]; then
    git clone --quiet --branch main https://github.com/jamesrstew/park-roulette.git "$REPO" 2>/dev/null || true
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
G clean --quiet -fdx -e node_modules -e .reels
echo "At $(G rev-parse --short HEAD): $(G log -1 --format=%s)"
(cd "$REPO" && pnpm install --frozen-lockfile --prefer-offline >/dev/null) ||
  fail "pnpm install failed"

# The clone must be exactly origin/<ref> before it runs anything with the env.
verify_clean() {
  [ "$(G rev-parse HEAD)" = "$(G rev-parse "origin/$REF")" ] || return 1
  [ -z "$(G status --porcelain --untracked-files=all)" ] || return 1
  G diff --quiet "origin/$REF" -- || return 1
}
verify_clean || fail "the clone doesn't match origin/$REF before the run"

# shellcheck source=scripts/reels/envkeys.sh
. "$REPO/scripts/reels/envkeys.sh"
ENVDIR="$(mktemp -d "$DATA/env.XXXXXX")"
chmod 700 "$ENVDIR"
reels_env_pull "$ENVDIR" || fail "couldn't pull the production env"
export PR_REELS_ENV_FILE="$ENVDIR/full.env"

if [ "$MODE" = daily ]; then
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
      if [ "$n" = 3 ]; then
        alert "Reels: Instagram numbers failed 3 runs in a row" \
          "reel:insights has failed on the last 3 daily runs (exit $code). The reels themselves are fine; the numbers on the reel pages and in the growth digest have stopped updating."
      fi
      ;;
  esac

  PENDING="$(bash "$REPO/scripts/reels/prod.sh" pending.mts --json)" ||
    fail "couldn't check for flagged reels"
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

# Headless Claude Code. dontAsk denies anything not allowed here, and reads
# outside the clone are refused anyway (the denies below are a second
# lock). Edit rules cover Write too. Only the project's settings load (none
# of James's user permissions), and no MCP servers (no mail, no drive).
# Claude Code's Bash sandbox isn't used: the only shell commands allowed
# are the render (Chrome can't start inside another macOS sandbox) and the
# reels scripts that need the database, Blob and Resend over the network,
# so all of them would have to be excluded from it.
OUT="$DATA/logs/$MODE-$STAMP.claude.txt"
code=0
(
  cd "$REPO"
  # On a timeout, Claude and every process it started, in any process
  # group (Claude runs each Bash command in its own), are stopped.
  /usr/bin/perl "$REPO/scripts/reels/timeout.pl" "$LIMIT" \
    claude -p "$PROMPT" \
    --permission-mode dontAsk \
    --setting-sources project \
    --strict-mcp-config \
    --no-session-persistence \
    --output-format text \
    --allowedTools \
    "Read(./**)" \
    "Edit(./scripts/reels/specs/**)" "Edit(./data/reels-backlog.json)" \
    "TodoWrite" "Agent" "Task" \
    "Bash(pnpm reel:draft:*)" \
    "Bash(pnpm reel:render:*)" \
    "Bash(pnpm reel:publish:*)" \
    "Bash(bash scripts/reels/prod.sh:*)" \
    --disallowedTools \
    "Edit(./scripts/reels/*.*)" "Edit(./src/**)" "Edit(./package.json)" \
    "Edit(./pnpm-lock.yaml)" "Edit(./.githooks/**)" "Edit(./.git/**)" \
    "Edit(./.claude/**)" "Edit(./launchd/**)" "Edit(./node_modules/**)" \
    "Read(./.git/**)" "Read(~/.ssh/**)" "Read(~/.config/**)" \
    "Read(~/.vercel/**)" "Read(~/Library/**)" "Read(~/Documents/**)" \
    "Read(~/.claude/**)" "Read(~/.netrc)" "Read(~/.npmrc)" \
    "Read(~/park-roulette-data/reels/env.*/**)" \
    "Read(//private/var/folders/**)" "Read(//var/folders/**)" \
    "Bash(git:*)" "Bash(vercel:*)" "Bash(curl:*)" \
    "WebFetch" "WebSearch" \
    </dev/null >"$OUT" 2>&1
) || code=$?
cat "$OUT"
# Nothing Claude started may outlive it: anything still running in the
# clone is stopped, and if something won't stop, the lock stays held (a
# run that dies leaves a stale lock that the next run takes after 4 hours).
sweep_clone() {
  local left
  for sig in TERM TERM KILL; do
    left="$(cd "$DATA" && /usr/sbin/lsof -a -d cwd -Fpn 2>/dev/null |
      awk -v repo="$REPO" '/^p/{p=substr($0,2)} /^n/{n=substr($0,2); if (n==repo || index(n, repo "/")==1) print p}' |
      grep -vx "$$" || true)"
    [ -z "$left" ] && return 0
    echo "Stopping what Claude left running ($sig): $(echo "$left" | tr '\n' ' ')"
    # shellcheck disable=SC2086
    kill "-$sig" $left 2>/dev/null || true
    sleep 3
  done
  left="$(cd "$DATA" && /usr/sbin/lsof -a -d cwd -Fpn 2>/dev/null |
    awk -v repo="$REPO" '/^p/{p=substr($0,2)} /^n/{n=substr($0,2); if (n==repo || index(n, repo "/")==1) print p}' |
    grep -vx "$$" || true)"
  [ -z "$left" ]
}
cd "$DATA"
if ! sweep_clone; then
  HAVE_LOCK=0
  fail "processes Claude started wouldn't stop; the lock stays held"
fi
cd "$REPO"
[ "$code" = 142 ] && fail "Claude ran past ${LIMIT}s; it and everything it started were stopped"
[ "$code" = 0 ] || fail "claude exited $code"

# Nothing outside the specs and the backlog may have changed.
BAD="$(G status --porcelain --untracked-files=all | cut -c4- | grep -Ev "$ALLOWED_RE" || true)"
[ -z "$BAD" ] || fail "files outside the specs changed during the run: $(echo "$BAD" | head -5 | tr '\n' ' ')"
G diff --quiet "origin/$REF" -- . ':!scripts/reels/specs' ':!data/reels-backlog.json' ||
  fail "tracked files outside the specs differ from origin/$REF after the run"

# Specs Claude wrote or fixed: archived here (not pushed; the reels table
# holds the published copy, which reel:revise --write-spec restores).
CHANGED="$(G status --porcelain --untracked-files=all | cut -c4- | grep -E "$ALLOWED_RE" || true)"
if [ -n "$CHANGED" ]; then
  ARCH="$DATA/specs-archive/$STAMP"
  mkdir -p "$ARCH"
  while IFS= read -r f; do
    [ -f "$REPO/$f" ] && cp "$REPO/$f" "$ARCH/"
  done <<<"$CHANGED"
  echo "Archived $(echo "$CHANGED" | wc -l | tr -d ' ') spec file(s) to $ARCH"
fi

# The weekly run's real result: is the weekend reel published, or is there
# a written reason it isn't?
if [ "$MODE" = weekly ]; then
  CHECK="$(runenv check-week.mts)" || fail "couldn't check for this week's weekend reel"
  WID="$(printf '%s' "$CHECK" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);process.stdout.write(j.exists?"":j.id)})')"
  if [ -n "$WID" ]; then
    SKIP="$REPO/scripts/reels/specs/$WID.skip"
    if [ -f "$SKIP" ]; then
      WHY="$(head -c 300 "$SKIP" | tr '\n' ' ')"
      echo "No weekend reel this week: $WHY"
      status ok "no weekend reel: $WHY"
      notify "Reels: no weekend reel this week ($WHY)"
      echo "== Done ($(date))"
      exit 0
    fi
    fail "the run ended without publishing $WID and without a reason ($WID.skip)"
  fi
fi

status ok "$(tail -n 1 "$OUT" | head -c 200)"
notify "Reels $MODE run done"
echo "== Done ($(date))"
