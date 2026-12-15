# shellcheck shell=bash
# Sourced by scripts/reels/prod.sh and scripts/reels/run.sh (never run on
# its own). Each reels script gets only the production env keys it needs:
# the Instagram token, Twilio, the session secret and everything else stay
# out of every script that a headless Claude run can start.

# The keys one script may see, by name. Empty: not a script that runs with
# the production env.
reels_env_keys() {
  local site="NEXT_PUBLIC_SITE_URL"
  case "$1" in
    pending.mts | revise.mts | history.mts | check-week.mts | past-lines.mts)
      echo "DATABASE_URL $site" ;;
    draft.mts)
      echo "DATABASE_URL GOOGLE_PLACES_KEY $site" ;;
    publish.mts)
      echo "DATABASE_URL BLOB_READ_WRITE_TOKEN RESEND_API_KEY ALERT_EMAIL NEWS_FROM NEWS_REPLY_TO $site" ;;
    # The runner's own (never on Claude's allowlist, see prod.sh).
    insights.mts | music-pick.mts)
      echo "DATABASE_URL IG_ACCESS_TOKEN IG_USER_ID IG_APP_SECRET $site" ;;
    alert.mts)
      echo "RESEND_API_KEY ALERT_EMAIL NEWS_FROM NEWS_REPLY_TO" ;;
    emails.mts)
      echo "DATABASE_URL RESEND_API_KEY ALERT_EMAIL NEWS_FROM NEWS_REPLY_TO $site" ;;
    *) echo "" ;;
  esac
}

# reels_env_filter <full env file> <out file> <keys...>: copies only those
# keys' lines ("KEY=value", as vercel env pull writes them), owner-only.
reels_env_filter() {
  local full="$1" out="$2"
  shift 2
  local pattern
  pattern="^($(printf '%s|' "$@" | sed 's/|$//'))="
  (umask 077 && grep -E "$pattern" "$full" >"$out" || true)
}

# reels_env_pull <dir>: the production env into <dir>/full.env (the dir
# must be new and owner-only). With REELS_VERCEL_ORG and REELS_VERCEL_PROJECT
# set (the scheduled run, from its data folder's vercel-project file; plain
# shell variables), it's pulled from <dir> itself, unlinked, with the ids
# as VERCEL_ORG_ID and VERCEL_PROJECT_ID for vercel alone: nothing under
# ~/Documents is touched.
# Otherwise Vercel reads the project link from PR_VERCEL_CWD (James's
# checkout, by hand), never an unlinked folder (it would offer to link it).
reels_env_pull() {
  if [ -n "${REELS_VERCEL_ORG:-}" ] && [ -n "${REELS_VERCEL_PROJECT:-}" ]; then
    (cd "$1" && umask 077 &&
      VERCEL_ORG_ID="$REELS_VERCEL_ORG" VERCEL_PROJECT_ID="$REELS_VERCEL_PROJECT" \
        vercel env pull "$1/full.env" --environment=production --yes >/dev/null 2>&1) || {
      echo "reels: couldn't pull the production env (is vercel signed in, and are the ids in vercel-project right?)" >&2
      return 65
    }
    return 0
  fi
  local linked="${PR_VERCEL_CWD:-$(pwd)}"
  if [ ! -f "$linked/.vercel/project.json" ]; then
    echo "reels: $linked isn't linked to Vercel; set PR_VERCEL_CWD to the linked main checkout (never link another folder)" >&2
    return 65
  fi
  (umask 077 && vercel env pull "$1/full.env" --environment=production --yes --cwd "$linked" >/dev/null 2>&1) || {
    echo "reels: couldn't pull the production env (is $linked linked to the Vercel project park-roulette, and is vercel signed in?)" >&2
    return 65
  }
}
