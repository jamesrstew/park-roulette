#!/bin/bash
# Installs the scheduled reels run on James's Mac (docs/reels.md, "The
# scheduler"). Run it once, by hand, from the linked main checkout in
# Terminal (it reads the checkout's .vercel/project.json, which a launchd
# job can't: macOS keeps those out of ~/Documents):
#
#   bash scripts/reels/install.sh             install (or reinstall)
#   bash scripts/reels/install.sh --print      say what it would do, change nothing
#   bash scripts/reels/install.sh --uninstall  remove the five jobs
#
# It:
#   1. makes ~/park-roulette-data/reels and its logs folder;
#   2. writes the Vercel project's ids (not secrets) to
#      ~/park-roulette-data/reels/vercel-project, so a run pulls the env
#      from its own folder with VERCEL_ORG_ID and VERCEL_PROJECT_ID and never
#      touches ~/Documents;
#   3. checks the vercel CLI is signed in (its login lives in
#      ~/Library/Application Support/com.vercel.cli);
#   4. copies the weekly, redraft, daily, pairing and check jobs to ~/Library/LaunchAgents and
#      loads them (the check job has no schedule: it's for
#      `launchctl kickstart gui/$(id -u)/quest.parkroulette.reels-check`).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd -P)"
DATA="$HOME/park-roulette-data/reels"
AGENTS="$HOME/Library/LaunchAgents"
JOBS="weekly redraft daily pairing check"
UID_="$(id -u)"

case "${1:-}" in
  "" | --print | --uninstall) ;;
  *)
    echo "usage: install.sh [--print | --uninstall]" >&2
    exit 64
    ;;
esac

if [ "${1:-}" = --uninstall ]; then
  for j in $JOBS; do
    launchctl bootout "gui/$UID_/quest.parkroulette.reels-$j" 2>/dev/null || true
    rm -f "$AGENTS/quest.parkroulette.reels-$j.plist"
    echo "Removed quest.parkroulette.reels-$j"
  done
  echo "The data folder ($DATA) is left as it is."
  exit 0
fi

# Never while a run is going (it would be pulled out from under it).
LOCKPID="$(head -c 20 "$DATA/lock/pid" 2>/dev/null | tr -cd '0-9' || true)"
if [ -n "$LOCKPID" ]; then
  case "$(ps -o command= -p "$LOCKPID" 2>/dev/null)" in
    *scripts/reels/run.sh*)
      echo "install: a reels run is going (pid $LOCKPID); try again when it's done" >&2
      exit 75
      ;;
  esac
fi

# The jobs run origin/main: it must have the runner they start.
git -C "$ROOT" -c core.hooksPath=/dev/null fetch --quiet origin main || {
  echo "install: couldn't fetch origin/main" >&2
  exit 69
}
git -C "$ROOT" cat-file -e origin/main:scripts/reels/run.sh 2>/dev/null || {
  echo "install: origin/main has no scripts/reels/run.sh yet; merge the reels pipeline first" >&2
  exit 65
}

LINK="$ROOT/.vercel/project.json"
[ -f "$LINK" ] || {
  echo "install: $ROOT isn't linked to Vercel (no .vercel/project.json). Run this from the linked main checkout." >&2
  exit 65
}
IDS="$(node -e '
  const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  const ok = (v) => typeof v === "string" && /^[A-Za-z0-9_]{1,64}$/.test(v);
  if (!ok(j.orgId) || !ok(j.projectId) || j.projectName !== "park-roulette") process.exit(1);
  console.log(`VERCEL_ORG_ID=${j.orgId}\nVERCEL_PROJECT_ID=${j.projectId}`);' "$LINK")" || {
  echo "install: $LINK isn't the park-roulette project's link" >&2
  exit 65
}

if [ "${1:-}" = --print ]; then
  echo "Would make $DATA/logs"
  echo "Would write $DATA/vercel-project (the project's org and project ids)"
  for j in $JOBS; do
    echo "Would copy launchd/quest.parkroulette.reels-$j.plist to $AGENTS/ and load it"
  done
  exit 0
fi

vercel whoami >/dev/null 2>&1 || {
  echo "install: the vercel CLI isn't signed in; run \`vercel login\` first" >&2
  exit 65
}

mkdir -p "$DATA/logs"
chmod 700 "$DATA"
(umask 077 && printf '%s\n' "$IDS" >"$DATA/vercel-project")
echo "Wrote $DATA/vercel-project"

mkdir -p "$AGENTS"
for j in $JOBS; do
  label="quest.parkroulette.reels-$j"
  launchctl bootout "gui/$UID_/$label" 2>/dev/null || true
  cp "$ROOT/launchd/$label.plist" "$AGENTS/$label.plist"
  launchctl bootstrap "gui/$UID_" "$AGENTS/$label.plist"
  echo "Loaded $label"
done

echo
echo "Done. To prove launchd can run it (nothing is published):"
echo "  launchctl kickstart gui/$UID_/quest.parkroulette.reels-check"
echo "then look at $DATA/status-check.json (\"dry-run\") and $DATA/logs/."
