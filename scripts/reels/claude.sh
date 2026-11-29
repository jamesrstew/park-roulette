#!/bin/bash
# Headless Claude Code for the scheduled reels run (scripts/reels/run.sh):
#
#   bash scripts/reels/claude.sh <clone> <prompt>
#
# Claude never has a path to production secrets: the runner does every
# step that needs the production env itself, before and after this, and
# the env doesn't exist while Claude runs. Claude can:
#   - read files inside the clone;
#   - write only scripts/reels/specs/*.json, scripts/reels/specs/*.skip and
#     data/reels-backlog.json (one level: nothing under a sub-folder);
#   - run only the render, by the clone's absolute path, so a `cd` can't
#     point it at anything else;
#   - start the design-critique subagent.
# dontAsk refuses everything else. Only the project's settings load (none
# of James's user permissions), and no MCP servers (no mail, no drive).
# The runner checks afterward that nothing else changed.
set -euo pipefail

REPO="$(cd "$1" && pwd -P)"
PROMPT="$2"
cd "$REPO"
exec env -u PR_REELS_ENV_FILE claude -p "$PROMPT" \
  --permission-mode dontAsk \
  --setting-sources project \
  --strict-mcp-config \
  --no-session-persistence \
  --output-format text \
  --allowedTools \
  "Read(./**)" \
  "Edit(./scripts/reels/specs/*.json)" \
  "Edit(./scripts/reels/specs/*.skip)" \
  "Edit(./data/reels-backlog.json)" \
  "TodoWrite" "Agent" "Task" \
  "Bash(pnpm --dir $REPO reel:render:*)" \
  --disallowedTools \
  "Bash(cd:*)" "Bash(pushd:*)" "Bash(popd:*)" \
  "Bash(bash:*)" "Bash(sh:*)" "Bash(zsh:*)" "Bash(env:*)" "Bash(export:*)" \
  "Bash(node:*)" "Bash(npx:*)" "Bash(pnpm reel:*)" "Bash(pnpm exec:*)" \
  "Bash(git:*)" "Bash(vercel:*)" "Bash(curl:*)" "Bash(wget:*)" \
  "Read(./.git/**)" "Read(~/.ssh/**)" "Read(~/.config/**)" \
  "Read(~/.vercel/**)" "Read(~/Library/**)" "Read(~/Documents/**)" \
  "Read(~/.claude/**)" "Read(~/.netrc)" "Read(~/.npmrc)" \
  "Read(~/park-roulette-data/reels/env.*/**)" \
  "Read(//private/var/folders/**)" "Read(//var/folders/**)" \
  "WebFetch" "WebSearch"
