# shellcheck shell=bash
# The scheduled reels run's clock and "done today?" rules (sourced by
# scripts/reels/run.sh; tested by scripts/__tests__/reels-runlib.test.mjs).
# Pure bash and node: no env, no network. The Mac is on Pacific time.

# now_day / now_hhmm: the weekday (1 Monday .. 7 Sunday) and the time
# ("1745"), or RUNLIB_DAY / RUNLIB_HHMM when a test sets them.
now_day() { printf '%s' "${RUNLIB_DAY:-$(date +%u)}"; }
now_hhmm() { printf '%s' "${RUNLIB_HHMM:-$(date +%H%M)}"; }

# too_late: past this week's list reel (9:45 pm Thursday, the publisher's
# last run, or Friday and later).
too_late() {
  local day hhmm
  day="$(now_day)"
  hhmm="$(now_hhmm)"
  [ "$day" -ge 5 ] || { [ "$day" = 4 ] && [ "$((10#$hhmm))" -ge 2145 ]; }
}

# pairing_too_late: past this week's pairing reel (6 pm Wednesday, when
# the server decides the carousel goes, or Thursday and later).
pairing_too_late() {
  local day hhmm
  day="$(now_day)"
  hhmm="$(now_hhmm)"
  [ "$day" -ge 4 ] || { [ "$day" = 3 ] && [ "$((10#$hhmm))" -ge 1800 ]; }
}

# finished_today: a second weekly or pairing start (the backup) does
# nothing once one finished today (status "ok" in status-<mode>.json for
# today). A pairing run that found no carousel yet wrote "waiting", so the
# backup looks again. Reads MODE, DRY, DATA and TODAY.
finished_today() {
  { [ "$MODE" = weekly ] || [ "$MODE" = pairing ]; } && [ "$DRY" = 0 ] &&
    [ -f "$DATA/status-$MODE.json" ] &&
    node -e 'const s=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));process.exit(s.day===process.argv[2]&&s.status==="ok"?0:1)' \
      "$DATA/status-$MODE.json" "$TODAY" 2>/dev/null
}

# pairing_status <carousel status>: how a pairing run that made no reel
# ends: "waiting" when there's no carousel this week (not made yet: the
# server makes it from 5 am; or an Unpack week, which has none: the backup
# just looks again and finds nothing), else "ok" (a carousel that's
# already decided: skipped, going or out).
pairing_status() {
  if [ "$1" = null ]; then printf waiting; else printf ok; fi
}
