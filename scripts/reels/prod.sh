#!/bin/bash
# Runs one reels script with the production env (.claude/commands/reel-week.md):
#
#   bash scripts/reels/prod.sh <script>.mts [args...]
#
# The env is pulled from Vercel into a fresh temp folder that a trap deletes
# however the run ends. It is never printed and never kept. Only the reels
# scripts below may run this way, so the unattended weekly run
# (scripts/reels/run.sh) can allow this one command and nothing broader.
#
# Vercel reads the project link from PR_VERCEL_CWD (the scheduler points it
# at James's linked main checkout; its clone is never linked), else from
# this checkout.
set -euo pipefail

name="${1:-}"
shift || true
case "$name" in
  pending.mts | revise.mts | publish.mts | draft.mts | insights.mts | history.mts | alert.mts) ;;
  *)
    echo "prod.sh: not a reels script: \"$name\" (pending, revise, publish, draft, insights, history or alert .mts)" >&2
    exit 64
    ;;
esac

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LINKED="${PR_VERCEL_CWD:-$ROOT}"
# Never let vercel run in an unlinked folder: it would offer to link it.
if [ ! -f "$LINKED/.vercel/project.json" ]; then
  echo "prod.sh: $LINKED isn't linked to Vercel; set PR_VERCEL_CWD to the linked main checkout (never link another folder)" >&2
  exit 65
fi
D="$(mktemp -d)"
trap 'rm -rf "$D"' EXIT INT TERM
if ! vercel env pull "$D/.env" --environment=production --yes --cwd "$LINKED" >/dev/null 2>&1; then
  echo "prod.sh: couldn't pull the production env (is $LINKED linked to the Vercel project park-roulette, and is vercel signed in?)" >&2
  exit 65
fi
cd "$ROOT"
pnpm exec tsx --conditions react-server --env-file="$D/.env" "scripts/reels/$name" "$@"
