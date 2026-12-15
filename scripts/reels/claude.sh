#!/bin/bash
# Headless Claude Code for the scheduled reels run (scripts/reels/run.sh):
#
#   bash scripts/reels/claude.sh <clone> <prompt>             a /reel-week step
#   bash scripts/reels/claude.sh <clone> <prompt> critique    the critique
#   bash scripts/reels/claude.sh <clone> <prompt> music       a song pick
#
# Claude never has a path to production secrets: the runner does every
# step that needs the production env itself, before and after this, and
# the env doesn't exist while Claude runs.
#
# --tools is the whole list of tools Claude has: nothing else exists for
# it (no subagents, no remote or scheduled agents, no messages to other
# sessions, no worktrees, no skills, no tool search). Within those:
#   - a /reel-week step reads files inside the clone, writes only
#     scripts/reels/specs/*.json and *.skip (one level), and runs only the
#     render and the pairing reel's line check, by the clone's absolute
#     path (so a `cd` can't point it anywhere else);
#   - the critique only reads (the runner saves what it says);
#   - a song pick reads, and writes only scripts/reels/specs/*-music.json
#     (no Bash at all).
# dontAsk refuses everything else. Only the project's settings and
# claude-settings.json load (none of James's user permissions, no hooks),
# and no MCP servers. The runner checks afterward that nothing else changed.
set -euo pipefail

REPO="$(cd "$1" && pwd -P)"
PROMPT="$2"
KIND="${3:-step}"
cd "$REPO"

# Deny rules for tools that must never run, as a backstop to --tools.
NEVER=(
  "Agent" "Task" "RemoteTrigger" "SendMessage" "ListAgents"
  "PushNotification" "DesignSync" "EnterWorktree" "ExitWorktree"
  "CronCreate" "CronDelete" "CronList" "Monitor" "Workflow" "Skill"
  "ToolSearch" "WebFetch" "WebSearch" "NotebookEdit"
  "Read(./.git/**)" "Read(~/.ssh/**)" "Read(~/.config/**)"
  "Read(~/.vercel/**)" "Read(~/Library/**)" "Read(~/Documents/**)"
  "Read(~/.claude/**)" "Read(~/.netrc)" "Read(~/.npmrc)"
  "Read(~/park-roulette-data/reels/env.*/**)"
  "Read(//private/var/folders/**)" "Read(//var/folders/**)"
)

if [ "$KIND" = critique ]; then
  TOOLS=(Read)
  ALLOW=("Read(./**)")
  DENY=("${NEVER[@]}" "Bash" "Edit" "Write")
elif [ "$KIND" = music ]; then
  TOOLS=(Read Write)
  # Edit(path) rules cover Write too (a Write(path) rule isn't matched).
  ALLOW=("Read(./**)" "Edit(./scripts/reels/specs/*-music.json)")
  DENY=("${NEVER[@]}" "Bash")
else
  TOOLS=(Read Edit Write Bash Glob Grep)
  ALLOW=(
    "Read(./**)"
    "Edit(./scripts/reels/specs/*.json)"
    "Edit(./scripts/reels/specs/*.skip)"
    "Bash(pnpm --dir $REPO reel:render:*)"
    "Bash(pnpm --dir $REPO reel:lines:*)"
  )
  DENY=(
    "${NEVER[@]}"
    "Bash(cd:*)" "Bash(pushd:*)" "Bash(popd:*)"
    "Bash(bash:*)" "Bash(sh:*)" "Bash(zsh:*)" "Bash(env:*)" "Bash(export:*)"
    "Bash(node:*)" "Bash(npx:*)" "Bash(pnpm reel:*)" "Bash(pnpm exec:*)"
    "Bash(git:*)" "Bash(vercel:*)" "Bash(curl:*)" "Bash(wget:*)" "Bash(lsof:*)"
  )
fi

exec env -u PR_REELS_ENV_FILE -u VERCEL_ORG_ID -u VERCEL_PROJECT_ID claude -p "$PROMPT" \
  --permission-mode dontAsk \
  --setting-sources project \
  --settings "$REPO/scripts/reels/claude-settings.json" \
  --strict-mcp-config \
  --no-session-persistence \
  --output-format text \
  --tools "${TOOLS[@]}" \
  --allowedTools "${ALLOW[@]}" \
  --disallowedTools "${DENY[@]}"
