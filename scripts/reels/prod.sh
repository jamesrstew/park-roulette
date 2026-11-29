#!/bin/bash
# Runs one reels script with the production env (.claude/commands/reel-week.md):
#
#   bash scripts/reels/prod.sh <script>.mts [args...]
#
# Only pending, revise, history, draft and publish run this way, and each
# sees only the env keys it needs (scripts/reels/envkeys.sh): never the
# Instagram token, Twilio or the session secret. This is the one command
# the unattended weekly run (scripts/reels/run.sh) lets Claude use with the
# env; the runner's own scripts (insights, alert, check-week) aren't here.
#
# Under the runner, the env was pulled once into an owner-only folder
# (PR_REELS_ENV_FILE) that the runner deletes when it ends. By hand, it's
# pulled here into a temp folder that a trap deletes however this ends.
# Either way it's filtered into a temp file of its own, never printed and
# never kept.
set -euo pipefail

name="${1:-}"
shift || true
case "$name" in
  pending.mts | revise.mts | history.mts | draft.mts | publish.mts) ;;
  *)
    echo "prod.sh: not a reels script: \"$name\" (pending, revise, history, draft or publish .mts)" >&2
    exit 64
    ;;
esac
# James's say-so flags are his: never with a shared env file (any
# spelling publish.mts could read, --flag or --flag=value).
if [ -n "${PR_REELS_ENV_FILE:-}" ]; then
  for a in "$@"; do
    case "$a" in --force-posted | --force-posted=* | --keep-flagged | --keep-flagged=*)
      echo "prod.sh: $a is only for a run James asked for by hand" >&2
      exit 64
      ;;
    esac
  done
fi

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=scripts/reels/envkeys.sh
. "$ROOT/scripts/reels/envkeys.sh"
export PR_VERCEL_CWD="${PR_VERCEL_CWD:-$ROOT}"

D="$(mktemp -d)"
chmod 700 "$D"
trap 'rm -rf "$D"' EXIT INT TERM HUP
FULL="${PR_REELS_ENV_FILE:-}"
if [ -n "$FULL" ] && [ ! -r "$FULL" ]; then
  # Named but gone: never quietly pull a fresh one instead.
  echo "prod.sh: PR_REELS_ENV_FILE is set but can't be read" >&2
  exit 65
fi
if [ -z "$FULL" ]; then
  reels_env_pull "$D" || exit 65
  FULL="$D/full.env"
fi
# shellcheck disable=SC2046
reels_env_filter "$FULL" "$D/script.env" $(reels_env_keys "$name")
[ "$FULL" = "$D/full.env" ] && rm -f "$FULL"

cd "$ROOT"
pnpm exec tsx --conditions react-server --env-file="$D/script.env" "scripts/reels/$name" "$@"
