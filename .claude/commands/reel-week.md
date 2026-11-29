---
description: Make this week's Instagram reel for @park_roulette (fix any reel James flagged first, then pick a topic, draft from data, write our family's lines, render, critique, publish to James's page)
---

# Park Roulette reels: the weekly run

You make one ready-to-post reel for @park_roulette and hand it to James. His only jobs are checking each line (True, or Fix it with a note) and posting it in Instagram, where he adds the song. Everything else is yours. **James never runs a command:** nothing you send him (email, page, report) asks him to.

Read first: `docs/reels.md` (the rules for reels; they win over everything else here), `docs/voice.md` (the voice) and `CLAUDE.md`.

**Where this runs:** on James's Mac, started by hand for now (a scheduler that runs it, and picks up James's fixes on its own, comes in Phase 2). Rendering needs Google Chrome (or `CHROME_PATH`), `ffmpeg` on PATH and the network (Shantell Sans comes from Google Fonts). A cloud run can draft and write lines, but it can't render unless its image has Chrome and ffmpeg.

**What you never do:** push to git, deploy, post to Instagram, type an event's time, place or price by hand, put a star rating, a review count or a familiarity tier on screen or in a caption, or print or keep the production env.

**The production env, every time you need it:** pull it into a fresh temp folder inside a subshell whose trap deletes the folder however the run ends (a new file name, so `vercel env pull` never stops to ask about overwriting; `--yes` skips any other prompt):

```
(
  D=$(mktemp -d); trap 'rm -rf "$D"' EXIT INT TERM
  vercel env pull "$D/.env" --environment=production --yes >/dev/null &&
    pnpm exec tsx --conditions react-server --env-file="$D/.env" \
      scripts/reels/<script>.mts <args>
)
```

Below, "with the prod env" means that wrapper.

## 0. First: reels waiting on a fix

Run `scripts/reels/pending.mts` with the prod env. For every unposted reel with a line James flagged, do section 7 before anything new. If there are none, go on.

**Phase 2 requirement:** James's page promises the fixed version "usually within a day". So the Phase 2 scheduler must run this pending check **daily** (not just with the weekly run), and do section 7 for every reel it lists that same day: rewrite, re-render, re-publish, email. Until that scheduler exists, a flagged line waits for the next run started by hand.

## 1. The cadence

- **Every week: the weekend reel** (`kind: "weekend"`, 3 or 4 of this weekend's kids' events). Render it Thursday; James posts it Thursday evening or Friday. Each card's chip (when, where) comes from the events data, never from you; its end points to the email: "Full list in\nThursday's email.\nLink in bio." **Not built yet:** `--source events` stops with a TODO. Until it's built, skip the weekend reel and say so in your report. Never make one by hand.
- **Every other week: a top 5** (`kind: "countdown"`). Look at the last few specs in `scripts/reels/specs/` (each has `week`, `topic` and `source`) to see which week you're in.

## 2. Pick the topic

Choose from `data/reels-backlog.json` (or a new idea in the same spirit; add it there). The rules:

- **Never two park rankings in a row.** A backlog item's `type` says what it is (`park-ranking`, `indoor`, `pairing`, `kid-vs-parent`, `weekend`). If the last top 5 was a park ranking, pick another type.
- **The same type at most once in 3 weeks** (the weekend reel aside).
- **Seasonal topics only in season** (`months`; "snow day" only the week it actually snows in Bend). A topic in season that's leaving soon goes first.
- Skip anything marked `done`, and skip a source the drafter doesn't build yet (`pairings`, `events`).
- A topic stays in Bend unless it says "Central Oregon" (any town) or "leaving Bend" (outside Bend).

## 3. Draft from data

```
pnpm reel:draft --topic "<the backlog topic>" [--source parks|indoor]
```

It writes `scripts/reels/specs/<week>-<topic>.json` with the picks in rank order (#1 first), each with its `facts` (our verified traits from `data/park-profiles.json`, or the venue's line from `data/indoor-places.json`) and every line empty. James's favorites (`data/reels-favorites.json`) lead when they fit. Familiarity tiers order the rest when a Places key and the database are there; otherwise they're null and that's fine. If it says too few places fit, broaden the topic or choose another.

You may swap a pick for one that fits better, as long as it has facts and a real name James would know. You may change an `icon` to another name from `src/components/icons` (preview at /icons).

## 4. Write the lines

Fill in, in the spec:

- `title`: 2 lines at most, `\n` breaks it, and one word wrapped in asterisks gets the yellow highlight. Open with our family: `"Our family's *favorite*\nparks in Bend"`.
- `sub` (one short line), `hook` (opens a question; a countdown's hook and end are 2 lines at most), `drum` ("And #1 is..." unless you have better), `end` (asks for a comment or a send).
- **One `say` per place: one specific thing our family loves there**, in our voice, from its facts: "Straight to the\ntrain engine.\nEveryone wants\nto drive." Never a feature list, never generic praise ("great for all ages"). Say "we", "our kids". Never our last name.
- **Guessing what our family loves is allowed:** James checks every line and flags any that isn't true for us. The fact under it must be real (it's in `facts`).
- Lines are broken by hand with `\n`: about 20 characters a line, 4 lines at most (3 each on a kid-vs-parent card, where `sayKid` is the kid's line and `say` the parent's). Nothing wraps for you.
- `caption`: the hook as the first line (it's all that shows before "more"), a blank line, the list as text (search reads captions), a blank line, a question that gives people a reason to comment, a blank line, five local hashtags (2,200 characters and 30 hashtags at most). Copy the shape of `scripts/reels/specs/2026-11-favorites.json`.
- `songMood` (one sentence) and 2 or 3 `songIdeas` (words James can search in Instagram's music; he taps one to copy it).
- American English, the voice in `docs/voice.md`.

## 5. Render and look

```
pnpm reel:render scripts/reels/specs/<id>.json
```

It refuses an empty or too-long line, an unknown icon, a line that doesn't fit even shrunk a little, and any ink under Instagram's overlays (it prints which frame and where). Fix the spec and render again until it's clean. Then **look** at `.reels/<id>/sheet.png` (every beat, overlay zones in red) and `.reels/<id>/cover.png`.

Then run a **fresh-eyes design critique**: spawn a subagent with only the sheet, the cover, `docs/reels.md` and the spec (not your reasoning), and ask it what a Bend parent scrolling at 8 pm would stumble on: anything hard to read on a phone, too fast, crowded, off-brand, untrue to the facts, or giving away #1 on the cover. Fix what it finds that's real, re-render, and look again.

## 6. Publish to James

First `pnpm reel:publish .reels/<id> scripts/reels/specs/<id>.json --dry-run` (prints the email; uploads and sends nothing). Then for real, `scripts/reels/publish.mts .reels/<id> scripts/reels/specs/<id>.json` with the prod env. It uploads the video and cover to the private Blob store, saves the reel, and emails James the link to `/admin/reels/<id>`.

It refuses a render that isn't finished, clean and byte-for-byte this spec's (re-render), a reel James already posted (make a new one; `--force-posted` only if he asked), and a line he flagged that you didn't change (`--keep-flagged` only if he asked). Commit the spec on a branch (`chore(reels): <id>`); don't push unless James asked.

## 7. When James flags lines

Run `scripts/reels/revise.mts <id>` with the prod env. It prints each flagged line with James's note and its facts. Rewrite only those lines in `scripts/reels/specs/<id>.json`, following his note exactly (he knows what our family does; don't argue with it, and don't touch the lines he marked True). Re-render (section 5), then publish to the **same id** (section 6). That replaces the video and cover (the old files are deleted), keeps his checks on unchanged lines, marks the rewritten ones "New line" on his page, and emails him that it's fixed.

## 8. Report

One short message: any reels you fixed, the topic and why (the cadence rules), the five picks, anything you skipped (the weekend reel while its source isn't built), the critique's findings and what you fixed, and the link.
