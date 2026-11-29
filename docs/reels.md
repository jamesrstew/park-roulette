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
- Every reel gets a fresh-eyes design critique before James sees it.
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
- **The shape:** a hook card (the title, the weekend's dates, a doodle per
  event, the hook), a card per event in the order they happen (its time
  where a countdown has its rank, the name, where, one doodle and our
  line), then an end card with every event and its time and "Full list
  in Thursday's email. Link in bio." About 25 seconds.
- **Facts are data, never typed:** the time chip, the place chip, the
  dates and the end come from the events data. A name may be cut to fit
  (only with its own words), never retitled. A price never goes on screen.
- Our line says why our family would go, in our voice, like every reel.
- A name or title that has a numeral ("Sticker Creation 101") keeps Gochi
  Hand for its letters and Shantell Sans for its digits.

## The scheduler

The reels make themselves on James's Mac (they need Chrome and ffmpeg),
through launchd and headless Claude Code (`scripts/reels/run.sh`, plists in
`launchd/`):

- **Weekly, Thursday 5:37 am:** fixes anything flagged, then the weekend
  reel and, every other week, a top 5 (`/reel-week`).
- **Twice a day, 8:07 am and 6:07 pm:** reads Instagram's numbers for
  posted reels, then, only if James flagged a line, fixes it the same day
  (`/reel-week fixes-only`). Nothing flagged: Claude isn't started.
- It runs from its own clone (`~/park-roulette-data/reels/repo`), reset to
  `origin/main` every time, so it always runs what's merged. The clone is
  never linked to Vercel: the production env comes from James's linked
  main checkout through `scripts/reels/prod.sh`, into a temp folder that's
  deleted at once, and is never printed or kept.
- Claude gets a short allowlist (read and edit files, the reels scripts,
  read-only git) and nothing else: no push, no deploy, no other commands.
  The runner commits new specs to a `reels/specs-<date>` branch and pushes
  that branch, never main. The published spec in the reels table is the
  durable copy (`reel:history`, `reel:revise --write-spec`).
- A failure writes `~/park-roulette-data/reels/status-<mode>.json`, posts
  a Mac notification and emails `ALERT_EMAIL`. Logs live in
  `~/park-roulette-data/reels/logs/`.

Install (once, from the main checkout):

```
mkdir -p ~/park-roulette-data/reels/logs
cp launchd/quest.parkroulette.reels-*.plist ~/Library/LaunchAgents/
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/quest.parkroulette.reels-weekly.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/quest.parkroulette.reels-daily.plist
```

Run one now: `launchctl kickstart -k gui/$(id -u)/quest.parkroulette.reels-weekly`
(or `-daily`).

## The numbers

James posts by hand, so each posted reel is matched to its Reel on our
account (a Reel posted after the reel was made, with a caption at least
half like ours) and its numbers are read every day for 90 days
(`pnpm reel:insights`, `reel_insights`): views, reach, saves, shares,
likes, comments and average watch time. They show on the reel's page in
/admin/reels and in the Monday growth digest's Reels section. When the
weekly run picks a top 5's topic, saves and shares break a tie between
topics that both fit the rules (they say what parents kept and sent);
they never override a rule.
