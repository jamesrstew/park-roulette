#!/bin/bash
# Runs one reels script with the production env (.claude/commands/reel-week.md):
#
#   bash scripts/reels/prod.sh <script>.mts [args...]
#
# For a reels run by hand, from James's linked checkout. Only pending,
# revise, history, draft and publish run this way, and each sees only the
# env keys it needs (scripts/reels/envkeys.sh): never the Instagram token,
# Twilio or the session secret. The scheduled run (scripts/reels/run.sh)
# never uses this: it runs its own steps, and headless Claude has no env.
#
# The env is pulled here (through the checkout's Vercel link) into a temp
# folder that a trap deletes however this ends, or read from
# PR_REELS_ENV_FILE when a caller already pulled one (then James's say-so
# flags are refused). It's filtered into a temp file of its own, never
# printed and never kept.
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
# By hand, the checkout's link names the project, never ids from elsewhere.
unset VERCEL_ORG_ID VERCEL_PROJECT_ID REELS_VERCEL_ORG REELS_VERCEL_PROJECT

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
