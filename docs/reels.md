# Reels: how we make them

The rules for @park_roulette's countdown reels (James, November 2026). They
sit on top of `docs/voice.md`; where they differ, these win for reels.

## The point of view is our family's

1. **Every reel is our family talking.** Open with it: "Our family's
   favorite parks in Bend", not "The 5 best playgrounds in Bend". Say "we",
   "our kids", "my family". Never say our last name.
2. **One specific thing per park.** Each park gets one line about the one
   thing our family loves there, said the way we'd say it to a friend:
   "The train engine. Every. Single. Time." Never a list of features, never
   generic praise ("great for all ages", "something for everyone").
3. **Data decides, quietly.** Google ratings and review counts, the
   familiarity tiers, our verified park facts and the family's favorites
   choose the parks and their order. None of it goes on screen: no star
   ratings, no review counts, no attribute bullets.
4. **True to us.** A line says what our family does or loves, so James
   checks every line before it posts and changes any that isn't true for
   us. The fact under it must be real (from `data/park-profiles.json`).
5. **Names people know.** Use the park's real name. No nicknames, and no
   parks we can't stand behind (if James doesn't know it, it's out).
6. **Favorites first.** James's favorites lead (for example Quail,
   Larkspur, Al Moody). Mix in well-known parks so Bend parents recognize
   the list.

## The shape

- **Hook (about 2.6 s):** the title, an empty numbered list, and one line
  that opens a question ("#1? You've probably never been.").
- **Each park:** its name is written onto the list (about 1.2 s), then its
  card: the rank, the name, one doodle and the one line (about 4.6 s; 5+ s
  for #1). Readable on a phone at a normal pace, never "too fast to read".
- **A beat before #1** ("And #1 is..."), then the full list with #1 circled.
- **End:** one call to action that asks for a send or a comment.
- **Length:** about 35 to 45 seconds.

## The look

- Crayon brand: Gochi Hand only for the title and park names. Every
  sentence and every numeral is Shantell Sans: Gochi's "z" reads as a 3
  ("3ones") and its 1 as a 7. Crayon colors, hand-drawn icons from
  `src/components/icons`.
- Things stamp on (a quick scale and tilt), never fade in.
- A slight line boil (the wobble filter, re-seeded every 4 frames).
- **Instagram's overlays:** nothing in the top 220 px, the bottom 340 px,
  or the right 140 px from y 1100 down. Every render is pixel-checked
  against those zones.
- A dedicated cover image that never gives away the ranking.

## Making and handing off

- The video is silent at 1080 x 1920. James adds the song in Instagram
  (a Creator account has the full music library).
- Every reel gets a fresh-eyes design critique before James sees it: a
  separate, read-only Claude that sees only the sheet, the cover, the spec
  and these rules (`scripts/reels/critique.md`).
- Delivery: the video, the cover and a ready-to-paste caption. The caption
  repeats the list as text (search reads captions) and ends with a
  question.

## The weekend reel

Every week, alongside the top 5 every other week: "simply a curated pick
of upcoming events" (James, November 2026).

- **3 or 4 of the coming weekend's kids' events**, Bend first, from the
  stored events and the same pool the Thursday email picks its outings
  from (confirmed, kids', scheduled that day). One-offs and annual events
  come before a weekly regular, never two at one venue or of one program.
- **The shape:** a hook card (2.6 s) whose first frame already carries
  the hook, very big and centered, and the first event's doodle, with our
  title as a big kicker and the weekend's dates under it in the cover's
  chip (so the hook and the cover rhyme), and a FRI /
  SAT / SUN strip filling the lower half: an event that runs several days
  drawn once on a yellow bar across them, one-day events stacked down
  their day's column, all one size (up to 130 px), each with its time
  (42 px) beside it, or no times when one is too long to fit; the rest
  stamp on by about a third of a second. Then a card per event (4.6 s
  each, never shorter: James found the first reel too fast) in the order
  they happen: its time where a countdown has its rank ("ALL WEEKEND"
  for a Friday-to-Sunday drop-in, "ALL WEEKEND · 11AM–4PM" when the stored
  hours are the same every day and under 12, in that one form on the
  card, the hook and the end card), the name, where, one doodle and our
  line (in at 0.6 s), a little larger and lower in the safe area than a
  countdown's, and a second beat at about 2.2 s when the doodle wiggles.
  Then the end card, which holds 5.5 s because people screenshot it: the
  title, the dates with their days in a chip ("Fri Dec 4 to Sun Dec 6"),
  each event's doodle beside its name (big, one size for all) with its
  time chip and place under it, a send in its own crayon whose day comes
  from the events ("Send this to your Saturday crew.", or "weekend crew"
  when they span days), and a small, plain "More every Thursday at
  parkroulette.quest" (no doodle, so it never reads as a fifth event), so a screenshot says where it came from (it may
  post Friday, so it never says "Thursday's email"). About 26.5 seconds.
  Red text is for the hook only; each event's chips and box take its own
  crayon, in turn (red, blue, green, purple). The hook doesn't repeat "this weekend" (the title
  says it): "4 things we'd\ndo with the kids."
- **Doodles:** each event gets its own, chosen from its title and then our
  line (Santa letters are mail, a sticker class a star, a drawing class
  the pencil, a petting zoo the goose...). The brand crayon and the party
  popper are last resorts, and the renderer warns when one doodle is on
  more than two cards.
- **The cover is made for the profile grid,** where it shows as a 3:4
  crop about 125 px wide: two giant words ("Our weekend"), the dates in a
  big chip and one oversized doodle, near the middle, in a crayon that
  changes each week so the grid has a rhythm.
- **Facts are data, never typed:** the time chip, the place chip, the
  dates and the caption's event lines come from the events data. The
  renderer checks the caption lines and the dates; publish re-derives
  every chip from the stored events and refuses a mismatch or an event
  that's no longer confirmed and scheduled that weekend (a fix on Saturday
  still checks Friday's event against Friday). Times and places never go
  in a countdown, and a caption has no links and no handle but ours. A name may be cut to fit (only with its
  own words), never retitled. No time, price or "free" in any line we
  write. Events whose only place is a town come after ones with a venue.
- Our line says why our family would go, in our voice: it must say "we",
  "our kids" or "us", and never be a list of things.
- A name or title that has a numeral ("Sticker Creation 101") keeps Gochi
  Hand for its letters and Shantell Sans for its digits.

## The list reel

"This weekend with kids" (kind `list`, December 2026): one reel a week,
made from verified event data alone. No line is written by anyone, so no
Claude step makes it: every word on screen and in the caption is
templated from data (`src/lib/reels/list-format.ts`), and the renderer
refuses a spec that differs from what its events make.

- **The events:** the Thursday newsletter's pool for Friday through Sunday,
  ranked like the weekend reel (Bend first, one-offs and annual events
  before weekly regulars, a real place before a town, a printed time
  before none; then a store's own promotion, like one at Anthropologie,
  and a Friday class before 3 pm after the rest), less events whose
  youngest age is 13 or more, one per
  program (a title stem) and one per venue on each page's day. 6 to 15
  go. Under 6, no reel (the drafter's exit 3). Over 15: at most 5 weekly
  regulars and 6 a day, a place kept for Redmond, Sisters and Sunriver or
  La Pine when they have one, the rest by rank. This is the wider pool,
  not the weekend reel's 3 or 4 picks: it never drops an event for
  sharing a venue with another day's.
- **Pages:** one or more per day, in day order, at most 5 events, filled
  by measured height (1,132 px of the panel) and split evenly (6 is 3 +
  3). An all-weekend event sits on Friday's page (its line says "All
  weekend"; there's no footer repeating it). Within a day: multi-day
  events, then by time, untimed last.
- **Each event:** a 72 px doodle, then the name (Gochi 62 px, at most two
  lines: the stored title, or a word cut of it, never retitled; a title
  ending " at <its place>" drops that first) and the time and place
  (Shantell 600, 42 px, 85% ink): "10:30 AM · Central Library". The
  page's own day goes from the time. The place is the stored chip, then
  the venue's short name (a table in `list-format.ts`: "TEAL Tea + Art
  Lounge" is "TEAL Art Lounge"; a chip that's only the town uses the
  stored venue first), then the town, then the same on a second line.
  Nothing is ever under 42 px, and type never shrinks: names are cut and
  pages split instead. The drafter measures every name and line in
  Chrome with the reel's own fonts (`scripts/reels/list.html`), and the
  render measures again.
- **Doodles:** music words (carol, sing, choir, noise, concert) get
  `sound_on`, market, shop, bazaar and fair get `heart`, ornaments `star`
  (the kit has no music or gift drawing; these are the closest), and
  LEGO, blocks and build get `blocks` (its own drawing), before the
  weekend reel's choices; the title's words beat our line's. Never the
  calendar, and never one doodle twice on a page.
- **The look:** full-bleed B-roll under a transparent overlay. The hook
  (3 s, all there on its first frame but the brand's yellow crayon
  highlighter behind the count, which swipes on from 0.3 s over 0.3 s):
  the count, huge, "kid things in Bend this weekend" when every event is
  in Bend, else "kid things around Bend this weekend" (the town with the
  most events), a teaser of two names and a count ("Letters to Santa,
  Menorah Lighting + 13 more": annual events first, then one-offs, then
  weekly regulars, by rank within each; the first pair whose names each
  fit a line, else the first name alone), on a taped paper chip, and the
  dates. Then the pages: the B-roll 15% darker, a header tab ("This
  weekend · Dec 4–6", Gochi 52 px) over a 96% paper panel with a
  wobbling ink border and tape that spans the rest of the safe zone
  (y 352 to 1556) on every page. A page's spare height goes into its
  spacing (up to 120 px more after the day chip and between events, the
  rest split above and below), so a short page is evenly spaced, not
  bottom-heavy. Each page's day chip (84 px) stamps on in its crayon
  (Friday red, Saturday blue, Sunday green), events fade up 90 ms apart,
  and the page leaves with a crayon wipe. The end card (4.5 s): "Save
  this for the weekend." and "Send it to a friend." at one size, "New
  list every Thursday. Follow along.", one doodle and a crayon arrow
  toward the save button. The replay hard-cuts back to the hook. All ink
  stays in x 96 to 904, y 262 to 1556, checked on every overlay frame.
- **Timing:** each page 1.6 s plus 1.5 s an event (5 s to 9.1 s), at
  most 45 s in all (past that, the lowest-ranked event goes and the pages
  are made again; the hook's 3 s counts). December 4 to 6, 2026: 15
  events on 3 pages of 5, 33.8 s as posted with a 2 s hook; the same
  week drafted now runs 34.8 s.
- **B-roll:** clips from `REELS_BROLL_DIR` (default
  `~/park-roulette-data/broll`), only those `approved: true` in its
  `manifest.json`. One clip for the whole reel (the hook, every page and
  the end card), turning over by ISO week across the approved clips, so
  reels differ week to week and the loop's hard cut lands on the same
  scene. It plays at real speed with no zoom or push (James saw the
  frames ticking in a slowed, pushed clip). When the reel outlasts it,
  it loops: each copy cross-fades its head over the last one's tail
  (0.7 s), at a constant 30 fps, so no frame repeats and no seam
  stutters.
- **The video** is H.264 high, yuv420p, 30 fps, 1080 x 1920, +faststart,
  with a silent stereo AAC track the length of the video: Instagram's
  Audio API refuses a REELS container with `audio_configuration` when the
  video has no audio stream (ERROR 2207082), and its music replaces the
  silent track. (The countdown and weekend renders stay silent.)
- **The cover** (`cover.png`) is solid paper, everything in the middle
  1080 x 1440 for the grid's 3:4 crop, inside a scribbled frame in this
  week's crayon: "This weekend", the dates huge on that crayon, "15 kid
  things" and the best-ranked event's doodle.
- **The caption:** see "The caption" below. The spec's `songMood` is the
  week's music search.
- **Facts stay checkable:** each item keeps its raw values from data
  (`slug`, `days`, `when`, `where`, `town`, `venue`, `eventKind`,
  `asListed`) apart from what's shown (`name`, `meta`). Publish compares
  the raw values to the stored events exactly (`weekendDataProblems`): a
  changed time, a moved place or a canceled date stops it. So does an
  event that can no longer be on the list (no longer kids', confirmed or
  listed, verified only on a listing, now for 13 and up, or a title that
  now says canceled, full or grown-ups only), and so does the calendar:
  a list goes up Thursday night (a Friday retry is fine), never once its
  Saturday has come. Titles that say canceled, postponed, sold out,
  full, members or adults only, 21+, ages 13 to 19 or teens only never
  go on the list, so no cut can hide those words. An event none of whose
  names fits two lines is left out (and the draft says why), not the
  whole week. A list reel has no lines to check: it stays out of the
  line feedback and fixes, and its page in /admin/reels shows its events
  read-only.

### The caption

The standing formula, approved by James on 2026-12-02 (the Dec 4–6 reel,
posted). `listCaption` in `src/lib/reels/list-format.ts` builds it from
the spec's items, the render and publish refuse a caption that differs by
a byte (`listProblems`), and a test rebuilds the posted Dec 4–6 caption
from that week's stored events byte for byte
(`src/lib/reels/__fixtures__/list-2026-12-04-*`).

1. **A pure search hook, under 125 characters:** "{N} things to do with
   kids this weekend in {towns} ({dates})." The towns are the list's,
   most events first: "in Bend" when there's one, "in Bend and Redmond"
   or "in Bend, Sunriver and Redmond" for two or three, and the top
   three plus "and nearby towns" when there are more ("15 things to do
   with kids this weekend in Bend, Sunriver, Redmond and nearby towns
   (Dec 4–6)."). Fewer towns are named if it would run long.
2. **The list by day:** a blank line, then the day's heading ("Friday,
   Dec 4"), then one line an event in page order.
3. **Each line is "Name: time, place":** the name as the page shows it;
   the time cased like the screen without its day ("10:30 AM", "Sat +
   Sun", and "All weekend" in place of a time); a missing time is left
   off ("Toddlers & Tots: Cascade Indoor Sports"); the place is the full
   venue name (the stored place chip, or the venue's short name when the
   chip is only its town, with the town outside Bend). A name that
   already has ": " takes an en dash instead: "The Winter Lantern:
   Legend of Caerwyn – Sat + Sun, Tower Theatre".
4. **Three fixed closing lines,** after a blank line: "Times and places
   are from each event's own page. Plans change, so check before you
   go." / "Our free Thursday newsletter has every kids' event: link in
   bio." / "Save this, and send it to a friend."
5. **5 hashtags,** after a blank line: #bendoregon #centraloregon
   #thingstodoinbend #bendkids, then one of the list's other towns' tags
   (#redmondoregon, #sistersoregon, #sunriveroregon, #lapineoregon,
   #madrasoregon, #prinevilleoregon), turning over by ISO week
   (#centraloregonkids when every event is in Bend).
6. **Never** an emoji, a link, another account's handle, a price, or
   anything that isn't in our data. Past Instagram's 2,200 characters,
   the lowest-ranked lines go and "...and more in the newsletter" says
   so.

Draft and render (the render needs Chrome, ffmpeg and the network for
Shantell Sans):

```
pnpm reel:draft --source events --kind list [--weekend YYYY-MM-DD] \
  [--events-file rows.json] [--now <ISO time>] [--id <id>] [--force]
pnpm reel:render scripts/reels/specs/<Monday>-list.json
```

The spec is `<Monday>-list` and is finished as drafted: never edit it by
hand (draft it again). The render writes `.reels/<id>/` as for every
reel: `reel.mp4`, `cover.png`, `sheet.png` (each beat's settled frame as
encoded, outside the safe zone shaded) and `render.json`.
`scripts/reels/check-week.mts --kind list` finds the week's list reel.

## The scheduler

The reels make themselves on James's Mac (they need Chrome and ffmpeg),
through launchd and headless Claude Code (`scripts/reels/run.sh`, plists in
`launchd/`):

- **Weekly, Thursday 5:37 am (and 9:37 am, which does nothing once the
  first finished):** fixes anything flagged, then the weekend reel and,
  every other week, a top 5. Afterward it checks the database for this
  week's weekend reel, or a written reason (`<week>-weekend.skip`), and
  alerts James if neither is there.
- **Twice a day, 8:07 am and 6:07 pm:** reads Instagram's numbers for
  posted reels, then, only if James flagged a line, fixes it the same day.
  Nothing flagged: Claude isn't started.
- **Claude never has a path to production secrets.** The runner does every
  step that touches production itself, and the env exists only while
  those steps run, never while Claude does:
  1. env: the flagged reels (James's notes into `.reels/brief/`, their
     published specs back on disk), the history, what this week already
     has (a retry never makes or emails a reel twice), the weekend draft.
     Only "not enough events" (the drafter's exit 3) means no weekend reel
     (a `.skip`); any other draft failure fails the run. The env is
     deleted.
  2. Claude (`/reel-week topic`, weekly, unless the week has its top 5):
     picks the topic, or says why there's none. If this step fails, there's
     no top 5 and the weekend reel goes on.
  3. env: the top 5 draft. The env is deleted.
  4. Claude (`/reel-week write`, or `/reel-week fixes` daily): writes the
     lines and renders.
  5. Weekly: a read-only Claude critiques each new render; the runner
     saves what it says to `.reels/brief/critique-<id>.txt`, and Claude
     (`/reel-week polish`) fixes what's real and re-renders.
  6. Checks after every Claude step, then env: publish every finished,
     clean render, then the weekend check. The env is deleted.
- **What Claude can do** (`scripts/reels/claude.sh`): `--tools` is its
  whole toolset, Read, Edit, Write, Bash, Glob and Grep (the critique gets
  Read only), so no other tool exists for it: no subagents, remote or
  scheduled agents, messages to other sessions, worktrees, skills or tool
  search (deny rules in `claude.sh` and `claude-settings.json` back that
  up). Within those, it reads inside the clone, writes only
  `scripts/reels/specs/<id>.json` and `.skip` (one level; new topic ideas
  go in its report, not the backlog), and runs only the render by the
  clone's absolute path. `dontAsk` refuses the rest (no `cd`, no git, no
  other commands that change anything; read-only commands like `echo`
  still run). Only the project's settings and `claude-settings.json` load
  (hooks off), there are no MCP servers, and a clone with its own
  `.claude/settings.json`, `.claude/agents/` or a command that grants
  tools is refused. Real `claude -p` probes (Claude Code 2.1.309)
  confirmed: a `/reel-week` step has exactly those six tools and the
  command still expands; RemoteTrigger, ListAgents, SendMessage,
  EnterWorktree, CronCreate, ToolSearch, Agent and Skill aren't there; a
  write outside the specs is refused; and the critique has only Read (it
  can read the sheet, and can't write or run anything). Earlier probes
  showed `cd`, `env`, `node`, reads outside the clone and chained writes
  refused. Afterward the runner removes any worktrees, fails the run on any
  change outside those paths (ignored files included: only `node_modules`
  and the renders may be there), and reinstalls `node_modules` from the
  lockfile before anything runs with the env again. A timeout stops Claude
  and every process it started, in any process group; if something won't
  stop, the lock stays held until it's 4 hours old.
- It runs from its own clone (`~/park-roulette-data/reels/repo`), reset to
  `origin/main` every time (it waits up to five minutes for the network),
  with `node_modules` installed fresh, so it always runs what's merged.
  Before any env is pulled, the clone must match `origin/main` exactly.
  The clone is never linked to Vercel, and a run never touches
  `~/Documents` (macOS keeps launchd jobs out of it): the env is pulled
  from an owner-only folder under `~/park-roulette-data` with the
  project's ids (`VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, not secrets) from
  `~/park-roulette-data/reels/vercel-project`, which the install writes
  once; the CLI's login is in `~/Library/Application Support/
com.vercel.cli`. Every pull must have the keys the run needs, or it
  stops naming the missing one. Each script gets
  only the keys it needs (`scripts/reels/envkeys.sh`): the Instagram
  token only ever reaches `reel:insights`, and Twilio and the session
  secret reach nothing. Nothing is committed or pushed: changed specs are
  copied to `~/park-roulette-data/reels/specs-archive/`, and the published
  spec in the reels table is the durable copy. Claude Code's Bash sandbox
  isn't used: Claude's only shell command is the render, and Chrome can't
  start inside another macOS sandbox.
- A failure writes `~/park-roulette-data/reels/status-<mode>.json`, posts
  a Mac notification and emails `ALERT_EMAIL` a short note in the runner's
  own words and the log's path (never anything Claude wrote; only a clone
  that passed its checks sends it). What Claude says goes to its own file
  beside the log, without control characters, and text from files Claude
  could write (a `.skip` reason) is cut to plain letters and punctuation
  before a notification. Three failed Instagram reads in a row alert too,
  and the Monday growth digest says so when no reel was made in 8 days.
  Logs live in `~/park-roulette-data/reels/logs/`; logs and archived specs
  over 90 days old, and renders over 3 weeks old, are deleted.
- Testing the runner: `RESEND_FAKE=1` makes every email a log line
  (ignored on Vercel), so stubbed runs never call Resend.

Install (once, in Terminal, from the linked main checkout):

```
bash scripts/reels/install.sh --print   # what it would do
bash scripts/reels/install.sh
launchctl kickstart gui/$(id -u)/quest.parkroulette.reels-check
```

The install makes `~/park-roulette-data/reels`, writes the project ids,
checks `vercel` is signed in, and loads three jobs: weekly, daily, and
`reels-check` (no schedule), a dry run of the weekly run that stops
before Claude (`run.sh weekly --dry-run`: the clone, its checks, the env
and the runner's reads; nothing published). Kickstarting it once proves
launchd can do all of that: `status-check.json` says `"dry-run"` (a dry
run never writes the weekly status, and its failure alert says "dry
run"). The install refuses while a run is going, and unless `origin/main`
has the runner.

Run one for real now: `launchctl kickstart gui/$(id -u)/quest.parkroulette.reels-weekly`
(or `-daily`). Leave off `-k`: it would kill a run that's going.
`bash scripts/reels/install.sh --uninstall` removes the jobs.

- A lock names its run's pid: it's held while that pid is a `run.sh`. A
  lock with no pid (a run that couldn't stop what Claude started) is held
  until it's 4 hours old. A weekly start that finds the week's run
  finished today (before or after waiting for the lock) does nothing.
- If the weekly run only starts on a Saturday or Sunday, there's no
  weekend reel that week (a `.skip` says why); next weekend's waits for
  its Thursday.
- Polish can't lose a finished reel: the runner keeps each spec and
  render aside first, and puts them back if polish fails or leaves no
  clean render (`scripts/reels/check-render.mts`).
- A reel saved whose email failed (`reel:publish` exit 4) counts as
  published; `scripts/reels/emails.mts` sends any unsent reel email on
  every run (`reels.emailed_at`), and a notification links James to the
  reel until it goes.

## The numbers

**Before this merges:** migration `0037_reel_insights` must be applied to
production first (the reels pages read its new columns).

James posts by hand, so each reel (posted, or ready: he may forget to tap
Posted) is matched to its Reel on our account: a Reel within two days of
when he tapped Posted (or, if he didn't, between when it was made and the
next reel of its kind), whose caption shares at least 8 meaningful words
and 60% of the shorter one with ours. Two look-alikes mean no match (a
wrong one would stick). On the reel's page, "Not this one" undoes a match
for good, and "Paste its link" matches it by hand. Its numbers are read
every day for 90 days
(`pnpm reel:insights`, `reel_insights`): views, reach, saves, shares,
likes, comments and average watch time. They show on the reel's page in
/admin/reels and in the Monday growth digest's Reels section. When the
weekly run picks a top 5's topic, saves and shares break a tie between
topics that both fit the rules (they say what parents kept and sent);
they never override a rule.
