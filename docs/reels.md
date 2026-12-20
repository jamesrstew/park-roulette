# Reels: how we make them

The rules for @bendplaypassport's countdown reels (James, November 2026). They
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

Since December 2026 two reels go out with no one in the loop: the list
reel ("This weekend with kids", below) every Thursday at 7:45 pm
Pacific, and the pairing reel ("The pairing reel") every other Monday
at 7:45 pm, in the park pairings carousel's place. The Mac makes them,
and the social publisher posts them with music from Instagram's own
library (see "Posting"). Top 5 countdowns and the old weekend reel are
retired from the weekly run; their pages stay, and the daily run still
fixes an older one James flagged.

For the older, hand-posted kinds (countdown and weekend):

- The video is silent at 1080 x 1920. James adds the song in Instagram
  (a Creator account has the full music library).
- Every reel gets a fresh-eyes design critique before James sees it: a
  separate, read-only Claude that sees only the sheet, the cover, the spec
  and these rules (`scripts/reels/critique.md`).
- Delivery: the video, the cover and a ready-to-paste caption. The caption
  repeats the list as text (search reads captions) and ends with a
  question.

## Posting

The list reel rides the Instagram publisher (`src/lib/social/store.ts`,
`/api/cron/social`) as a `social_posts` row of kind `reel`
(`src/lib/reels/autopost.ts`). So does the pairing reel, on its
Monday (`reelSlot(week, "pairing")`), with its own re-check and its
carousel as the fallback ("The pairing reel"); everything below holds for
both, by each one's day:

- **Handed in by the Mac:** `reel:publish --auto` uploads `reel.mp4` and
  `cover.png` to the private Blob store, saves the reels row with
  `auto = true` (never emailed, never caption-matched, no Posted toggle)
  and, in the same transaction, queues the post: `slot_date` the
  Thursday, `publish_at` 7:45 pm Pacific, `body` the reel's id, version,
  Blob pathnames, spec hash and length, `spec` the reel spec itself, and
  `caption` its caption. A new render replaces the post in place, only
  while it's `queued` (or a thin week's skip); anything further along is
  refused before the reels row is touched. A thin week
  (`--skip "<reason>"`) is a skipped reel post, so the week is decided.
- **Made 30 minutes ahead:** the first cron run after 7:15 pm claims the
  queued post (it must still be the one it read, so a replacement that
  landed in between wins), re-checks its facts and makes its container.
  The re-check is `reelFactsProblem`: the stored spec must still be
  exactly what its events make (`listProblems`) and every item's raw
  values what the stored events say now (`weekendDataProblems`, which
  also refuses once the weekend has started). Any problem skips the post,
  and James hears why, with the runbook.
- **The container:** `media_type=REELS`, `share_to_feed=true`, the
  caption, and `video_url` and `cover_url` as presigned private Blob links
  made right then (`privateLink`, never stored), plus the song as
  `audio_configuration` (`audio_volume` 100, `video_volume` 1). The video
  carries a silent AAC track: without an audio stream, a container with
  music goes to ERROR 2207082.
- **Trending music** (James, December 15, 2026: "In general on music I
  want trending music"). After the Mac's run queues a list or pairing
  reel (`pick_music` in `scripts/reels/run.sh`), the runner reads
  Instagram's trending list (`music-pick.mts --list`: `GET /ig_audio`
  with no search, about 25 songs; Meta authorizes them for third-party
  use, though never for ads, so a reel with one can't be boosted) and
  keeps the ones that fit (`trendingCandidates`: music, long enough, 4
  minutes at most, in season, not used in the last 8 reels, nothing in
  the title or artist that's never ours: explicit words, profanity,
  drugs, weapons, sad themes; on purpose it also blocks some clean songs
  like "High Hopes" or "Dark Horse"). Claude then picks one or none
  (`/reel-week music`, section 4M: only a song it knows is clean and
  upbeat; unsure is a no), with no env anywhere, and the runner keeps it
  on the queued post (`--set`: one of the candidates, the post still
  queued with no song, and the same post and render the list was read
  for; `report.pick`). The run's result names the song, and /admin shows
  it on the reel ("Song (trending, picked)") before it plays. At its
  container the server uses it while it's fresh (3 days, `pickUsable`,
  its shape checked by `readPick`) and not used lately (from
  "trending"); else the week's search, as below. If Meta ERRORs on a
  trending song, the reel is made again with the week's search (not with
  no music). Any trouble means the
  week's search, never a failed run. A trending song reached FINISHED on
  our account on December 15, 2026 (a container made and never
  published), so they publish through the API.
- **The song** (`src/lib/reels/music.ts`), picked when the container is
  made: the week's search (`musicKeyword`, the spec's `songMood`: upbeat
  searches since December 15, 2026, when James found the music "really
  low energy": "upbeat", "feel good", "fun energetic", "good vibes" and
  "party" by ISO week, and "jingle bell rock" on even weeks from December
  1 to 24) through `GET /ig_audio` (the list is under `audio`). The first
  track that passes goes: music (not an original sound); no feat, remix,
  vocal, explicit, lyric, sad, dark or epic, and no sleepy word (calm,
  chill, lofi, sleep, relax, lullaby, peaceful, meditation, ambient) in
  its title or artist; no holiday words (christmas, xmas, santa, jingle,
  sleigh, holiday, herald, noel) outside November 25 to December 31; not
  `is_ads_eligible: false` (licensed pop); at least the reel's length and
  at most 4 minutes; and not used by the last 8 reel posts (every
  attempt's song counts, skipped and failed ones too). None: the
  allowlist ("Happy Time", Giulio Cercato; "Hark the Herald Angels Sing",
  Brian Withycombe, in season only), else no music. The search failing
  means no music, never no reel. The song and a line about it are on the
  post's `report`.
- **An ERROR with music** makes the container once more with none; a
  second ERROR fails the post (James hears). EXPIRED fails it too.
- **Never twice:** every container a post has had is kept on its report
  (`previous`), through a retry, a resend and a new render. Before any new
  container is made, each earlier one is asked for its status: if one is
  PUBLISHED (a publish whose answer was lost), the post is marked
  published and copied back instead; if one can't be read, nothing new is
  made that run.
- **Published at 7:45 pm** once Meta says FINISHED, by the same claim
  (`creating` to `publishing`, once) and `media_publish` as every post, so
  it's never published twice; a lost answer settles from the container's
  status. Then the reels row is `posted`, with the media id, permalink
  and Instagram's time copied over, and the insights loop reads it by
  its media id. A publish that never answered, whose status still can't
  be read 2 hours later, fails as **unconfirmed** (`report.unconfirmed`):
  it may be up, so nothing (not `--at now`, not a new render, not "Try
  again") will send it again, and the alert says "Check @bendplaypassport
  first. Don't resend."
- **What every post has, reels too:** the kill switch and
  `SOCIAL_PUBLISH=off` stop it, Meta's daily limit is read first, only
  production posts (`VERCEL_ENV`; production with no `IG_ACCESS_TOKEN` or
  `IG_USER_ID` fails the post and tells James, never a quiet dry run), a
  post over 2 hours late is skipped (never posted at 3 am), and every
  skip or failure emails James through `tell()`. A reel has no Story
  echo, no keyword DMs and no preflight button.
- **Reels mode** (`news_settings.reels_mode`; on /admin under Instagram
  and at the top of /admin/reels as "How reels post"; `REELS_MODE` in
  Vercel wins, and then /admin shows both and locks its buttons):
  - `off` ("Off"): the publisher leaves reel posts alone (one past its
    window is skipped quietly). The Mac still makes them.
  - `stage` ("Practice", the default): everything up to `media_publish`.
    The real container is made, with its song, and waited on to
    FINISHED; the post is then `staged` and nothing is published. No
    alert. The container expires by itself.
  - `live` ("Live"): it posts.
  - The Instagram dry run caps it: while dry run is on, live runs as
    practice. A post already `publishing` when the mode leaves live is
    never published: it's settled as out only if Meta says PUBLISHED,
    and otherwise fails with an alert.
- **Thursday evening is the reel's own window.** From 6 pm Pacific (the
  cron's `*/15 2-5 * * 5` in UTC, vercel.json), a run does only the reel
  posts and the reel's week check: nothing else is made, posted or
  skip-alerted then. With the 30-minute lead, the container is made at
  the 7:30 run and published at 7:45 (8:00 if Meta is slow).
- **Thursday 6 pm:** no reel post or skip for this Thursday: James hears
  once, with the runbook. **9:30 pm:** a reel post still queued, being
  made or publishing won't go out tonight: he hears that too.
- **Monday evening isn't a reel-only window:** the carousel must be
  able to go. From 6 pm on a park pairings week with a queued carousel
  and no pairing reel, James hears once ("the carousel goes"); from 9:30
  pm, a pairing reel still waiting or going up: he hears that too. Every
  pairing reel alert says the carousel goes in its place.

### On James's phone

/admin/reels (and the reel's own page, under "It posts itself") shows
this week's post as one chip (on a park pairings week, two rows:
"Monday's pairings" and "Thursday's list", each with its own chip and
buttons; a pairing reel that gave way says "The carousel went instead",
and one whose pairs changed "Skipped: the pairs changed"): "Posts Thu, Dec 10, 7:45 pm", "Practice
run Thu, Dec 10", "Won't post (reels off)", "Going up now", "Practice
worked", "Posted", "Quiet week, no reel", "Stayed home", "Skipped: events
changed", "Didn't post" or "Check Instagram" (red only for a failure or
changed events). Under it:

- While it's queued: **Don't post this one** skips it (only while it's
  still queued, so it can't race the publisher).
- While it's going up: "Going up now. Too late to stop it."
- Didn't go out, surely (not unconfirmed), with its reel, until 30
  minutes before the publisher's last run that evening (9:15 pm in
  winter, 10:15 pm in summer), and never a pairing reel: **Try again**
  (the runbook's `--at now`).
- Unconfirmed: "Check @bendplaypassport first. It may already be up." No
  button.
- Otherwise: "It'll try again next week. Nothing to do."

### Runbook

- **Skipped or failed** (an alert says why), before 9:45 pm: **Try
  again** on /admin/reels, or on James's Mac, from the linked main
  checkout:
  - Facts changed: draft and render again (`pnpm reel:draft --source
events --kind list --force`, `pnpm reel:render
scripts/reels/specs/<Monday>-list.json`), then `bash
scripts/reels/prod.sh publish.mts --auto .reels/<Monday>-list
scripts/reels/specs/<Monday>-list.json --at now`.
  - Anything else (Meta, the quota, late): `bash scripts/reels/prod.sh
publish.mts --auto --at now` sends the same post at the next cron run
    (its facts are checked again first).
  - The cron only runs in the Thursday evening window. To go sooner,
    call `/api/cron/social` with `CRON_SECRET` as the bearer.
- **Unconfirmed** ("Check @bendplaypassport first. Don't resend."; these
  alerts carry no runbook): look at the account. If the reel is up, paste
  its link on its page ("Paste its link"). If it clearly isn't, it waits
  for next week; every resend path refuses it while it's unconfirmed. To
  clear the flag by hand (a list reel then shows Try again; a pairing
  reel is never sent again, but its week's rotation stops counting it),
  run this against production with the post's id from the alert:

  ```sql
  update social_posts
     set report = report - 'unconfirmed', updated_at = now()
   where id = <post id> and kind = 'reel' and status = 'failed';
  ```

  A pairing reel's carousel, already skipped for it, doesn't come back.

- **Nothing for this week:** check `~/park-roulette-data/reels/status-*.json`
  and the logs on the Mac, then run `launchctl kickstart
gui/$(id -u)/quest.parkroulette.reels-redraft`.
- **The pairing reel** (Monday): there's nothing to rescue, and it's
  never sent again (no Try again, and `--at now` refuses it): if it
  didn't go, the carousel did (or does at the next run), unless the same
  problem stops both. None made: `launchctl kickstart
gui/$(id -u)/quest.parkroulette.reels-pairing` before 6 pm.
- **A deploy on a pairing Monday** that changes anything a pairing reel says
  (`src/lib/reels/pairing.ts`, the carousel's caption or copy) makes that
  week's queued reel differ from what its rows now make: it's skipped at
  7:15 pm and the carousel goes. Deploy such changes another day. The
  same holds for a Thursday list reel after its draft: a change to its
  words or its music search (`musicKeyword`) skips it that evening. And
  a rollback to code older than a field a spec now carries (a pair's
  `about`, December 15, 2026) can't parse that spec: roll back only
  between drafts.
- **Stop reels now:** Off on /admin/reels (or `REELS_MODE=off` in
  Vercel, then redeploy), or **Don't post this one** for just this week.
  The Instagram kill switch stops everything.
- A `staged` post stays there: after switching to Live, Try again (or
  `--at now`) sends it.
- `reel:publish --auto` exits 5 when the week's post has moved on (the
  server claimed it, or it's out): the Mac's run says "nothing to do"
  and stops cleanly, with no alert.

### Launch: practice, then live

1. Apply migration `0038_reels_autopost` to production (it adds
   `reels.auto`, `news_settings.reels_mode` with `stage` as the default,
   and kind `reel` and status `staged` to `social_posts`'s checks), then
   merge (merging deploys). Code that runs before the migration reads the
   mode as practice rather than breaking the publisher.
2. Reinstall launchd (`bash scripts/reels/install.sh`), and kickstart
   `reels-check` once (`status-check.json` says `"dry-run"`).
3. Leave reels on Practice for the first Thursday: the reel is made,
   queued, its container made with its song and waited to FINISHED, then
   `staged`. /admin/reels says "Practice worked", with its song; the
   container id is under "The details". The Instagram dry run must be off
   for Live to mean live (on, Live runs as practice).
4. A clean practice: tap Live. The next Thursday it posts. (Or, the same
   evening, Try again posts the staged one.)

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
  BendPlayPassport.com" (no doodle, so it never reads as a fifth event), so a screenshot says where it came from (it may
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
  ranked like the weekend reel (English first, Bend first, then by
  grade: holidays, shows, museums and festivals, annual and one-off
  dates over weekly regulars and library programs; then a real place
  before a town, a printed time before none; a store's own promotion,
  like one at Anthropologie, and a Friday class before 3 pm after the
  rest), less events whose youngest age is 13 or more, one per program
  (a title stem) and one per venue on each page's day. Then the curation
  every code-made list shares (`src/lib/events/curate.ts`, James,
  2026-12-08): Bend's good events fill it, up to 15; other towns (next
  door first) and weekly regulars come in only while it's under 8; at
  most 2 library events and 2 at one venue; Spanish-language programs
  only to reach the minimum. 6 to 15 go. Under 6, no reel (the drafter's
  exit 3). This is the wider pool, not the weekend reel's 3 or 4 picks:
  it never drops an event for sharing a venue with another day's.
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
  list every Thursday. Follow along.", one doodle (the crayon, hanging
  off the card's top-right corner, clear of the words) and a crayon arrow
  toward the save button. The replay hard-cuts back to the hook. All ink
  stays in x 96 to 904, y 262 to 1556, checked on every overlay frame.
- **Timing:** each page 1.6 s plus 1.5 s an event (5 s to 9.1 s), at
  most 45 s in all (past that, the lowest-ranked event goes and the pages
  are made again; the hook's 3 s counts). December 4 to 6, 2026: 15
  events on 3 pages of 5, 33.8 s as posted with a 2 s hook (drafted now,
  the Bend-first curation makes it 8 events).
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
- **B-roll seasons:** each manifest clip may carry a `season`: `"any"`
  (or none), `"summer"` (full green, a running splash pad: May to
  September), `"winter"` (snow on the ground: November to March), or a
  month list (`[12, 1]`). The list reel uses only clips in season on every
  day of its weekend; the pairing reel, which stays up for good, only
  `"any"` clips. When nothing fits, the `"any"` clips go instead, and with
  none of those either, every approved clip as before (the render logs
  it and never fails on it). All four clips today are `"any"`
  (`lib/reels/list-format.ts` `seasonalClips`).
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

## The pairing reel

The park pairings (kind `pairing`, December 2026): every other Monday,
the park pairings carousel's pairs as a reel over the same B-roll, in the
carousel's slot (7:45 pm Pacific) and in its place. It went straight to
live (owner's call, December 5, 2026), and moved from Wednesday to Monday
with its carousel (December 6, 2026: Monday is free since the park post
retired, and the week starts with a plan): the first one is Monday,
December 14. Wednesday's Unpack keeps its own weeks (the odd ones), so a
pairing week's Wednesday has no carousel. Every word but the place lines
is code's, and its only Claude step writes the food places' lines ("The place
lines"; `src/lib/reels/pairing.ts`).

- **Bend first** (James, December 2026: locals rarely see content made
  for Bend, and @bendplaypassport doesn't say it). The hook and the cover
  open on where, huge: "Bend" (James, December 15, 2026: "someone's
  scrolling, they want to see content about where they live. The first
  0.5 seconds is crucial!"; see "The shape"). The reel's title (admin
  only) is "Bend park combos" when every pair is in Bend ("Bend-area
  combos" when Bend leads other towns; the plain "Park combos" when Bend
  isn't in it: never a Redmond or Sisters spot called Bend), never with
  the weather.
  "Pairings" is our internal name only (code, admin, URLs); everything
  people see says "combos" or "mashups", one word per post, by turns
  from one combo week to the next (`comboWord`, from the week, so the
  reel and its carousel agree; James, December 2026; docs/voice.md).
  The caption's first line leads with it ("Bend parents: coffee for
  you, playgrounds for them."; "Bend and nearby: ..." with other towns),
  on the carousel too, with no greeting above it (`mashupKicker`,
  `townLead`, `payoffLine`, `pairsLine`).
- **Made Monday, for the weekend:** parks and indoor places only, no
  weekend events (from Monday an event is more likely to change by
  Saturday: `eventAnchorsAllowed`); the weather mix reads that morning's
  forecast for Friday to Sunday, 5 days out (the National Weather
  Service's covers about 7), so a bad-weather set is a 5-day call. The
  dates are the coming Friday to Sunday.

- **Where the pairs come from:** the server, as always. On a park pairings
  week (`mashupParity`: even weeks from November 30, 2026) it makes the
  carousel Monday morning from 5 am Pacific (`ensureMashup`, the
  `*/15 12-17 * * 1` cron window, from 4 am in winter so 5 am in summer is covered; its evening runs are `*/15 2-5 * * 2`
  in UTC, 6 to 9:45 pm in winter and 7 to 10:45 pm in summer): Places
  with the shared daily budget,
  the rating bar, no chains, `NO_DRINKS`, the theme rotation and each
  theme's cycle (`mashupHistory`), parks on Instagram lately giving way
  (`coolingParks`), the weekend's weather mix and every check the
  carousel has. The Mac never calls Google: it drafts the reel from that
  queued carousel (`reel:draft --kind pairing`), so the reel and its
  fallback are the same pairs, and Google's names are read once.
- **The fallback is the carousel.** It stays queued all day. At its slot
  the publisher holds it while the pairing reel is queued (reels on),
  being made or publishing; when the reel goes out, the carousel is
  skipped ("The pairing reel went out in its place."). When the reel
  can't go (none handed in, skipped, failed, a practice run, or reels
  Off), the carousel goes as it always did, in the same run when the reel
  gives way at 7:15 pm (reels are stepped first). The two never both go:
  the carousel never goes once the reel is out or may be (a publish that
  never answered), and the reel never goes once its carousel isn't
  queued with the same pairs (it's skipped, "The carousel went instead").
  **Don't post this one** on the pairing reel keeps the carousel home too
  (it has the same pairs): no pairings that week.
- **It never keeps the carousel waiting for good.** A pairing reel still
  waiting or being made 40 minutes past its time (a container Meta never
  finished, a create or tag check that kept retrying) is skipped
  (`PAIRING_GIVE_UP_MIN`, only from queued or creating, so a skipped reel
  can't publish later), and the carousel goes in the same run. So is one
  being made when reels go Off.
- **What a reel week doesn't have:** the carousel's Facebook cross-post
  (Facebook is on in production; reels don't cross-post yet, for either
  reel: a separate job), its Story echo, its "Comment PARK" keyword DMs,
  and its tile on the /social grid (the grid shows feed posts; the
  pairing page names "our Dec 14 post" without a link). When the
  carousel goes instead, it has all of them, as before.
- **Its alerts say what really happens:** each pairing reel alert says
  whether the carousel goes in its place (only while it's still queued,
  not 2 hours late and its own facts hold: a closed park, Meta's daily
  limit or Don't post this one stops both) or why not. There's no "Try
  again" in them: when the carousel goes, it goes in that same run.
- **Checked again before its container** (`pairingReelProblem` in
  `src/lib/social/store.ts`): the spec still exactly what its rows make;
  Google's names read under 30 days ago (`NAME_DAYS`, from the carousel's
  make); its carousel still there, the same post, queued and with the
  same pairs (a carousel redrawn because an event changed means the video
  is out of date); every park still open on the map; every event still
  on, at the same time, place and title. Any problem skips the reel and
  the carousel goes (redrawn without a changed event, as before). The
  caption's tags are asked again as the carousel's are: one that changed,
  or that Business Discovery couldn't answer just then, drops, and the
  caption goes without it (only an unexpected error retries the tag
  check at the next run); the video's words never change.
- **The shape** (James, December 15, 2026, after the first one: "the
  intro is way too fast for humans", "just give the spots, we don't need
  this extra commentary", "why aren't we using more vertical space", a
  blurb about the food place, no weather, and Bend big in the first half
  second; about 31 to 36 s for 4 pairs, never over 40 s). The hook (5 s)
  has three things, all there on the first frame: where, huge and
  highlighted ("Bend", with "& Redmond" or "& nearby" on a smaller line
  under it; with no Bend, the town or "Central Oregon": `pairingWhere`),
  the payoff in two short lines of 8 words at most, what the grown-ups
  get and what the kids get (`pairingHook`: "Coffee for you." or, in
  winter, "Warm cups for you."; "Food trucks for you."; "Brewery lunch
  for you."; "Treats for you."; then "Playgrounds", "Indoor play", "Fun
  stuff" or "Play spots" "for them.", as the pairs allow), with the yellow
  highlighter swiping under the kids' word from 0.4 s, and the theme's
  doodle + the kids' doodle (a playground, or a house when every anchor
  is indoors; never a rain cloud), drawn from the first frame and
  hopping once at 0.3, 0.55 and 0.75 s. No kicker, no dates, no "4 spots"
  pill. Then one card per pair, thrown on top of the last (from 160 px
  up, turned 9 degrees past its tilt and 5% big, landing over 0.28 s with
  a small overshoot and a two-frame shadow "thud"; clipped to the safe
  zone while it flies; settling on its own tilt: -1.5, +1, -0.5 degrees
  in turn; its tape left and right by turns), never an empty card between
  them, and no tab over them. Each holds 3 s plus 0.12 s a word on it
  (4.5 to 7 s; past 40 s in all, every hold is squeezed by one share,
  never below 4.5 s). A card: "2 of 4"; the theme's doodle, the place's
  name and its town; our line about the place in the hand font
  (below); a short dotted path in the pair's crayon down to the anchor,
  with the way quietly beside it ("6-minute walk", or "Short drive": our
  data has no drive minutes; never a bold pill); the
  anchor's doodle, its label (only an event's "Sat 10:30 am" and its
  place on the next line: a park's or a play gym's name says what it is,
  and the weather never shows) and its name; and its line in a tinted
  box (an event's line without the day and place the label has). The place line
  and the box start at the names' column. Each name is sized on its own, the
  largest from 110 px down to 84 that keeps it to as few lines as it
  takes at 84, else two lines down to 68, else (an anchor) three down to
  60; a card taller than the safe zone brings its names down together.
  "Park" never sits alone on a line, "&" stays with the word after it, a
  short last word (4 letters or fewer) with the one before ("Yacht
  Club"), a number with the two words after it ("6 and under"), and a
  hyphenated word never breaks at its hyphen. The place's name drops a
  business suffix on screen ("Megaphone Coffee Company and Roastery" is
  "Megaphone Coffee"; "Company", "and Roastery", "Roasters", "Co.",
  "Coffee House" is "Coffee") and a branch's part of town ("Northwest
  Crossing", "NWX", "Old Mill", "Downtown", "Eastside", "Westside",
  "Midtown", "The Box Factory", a last "Bend") while two words are left;
  the caption keeps the whole name. The card is as tall as what it holds
  and centered in the safe zone. Each pair takes its own crayon (red,
  blue, green, purple, orange). Then the list reel's end card (4 s):
  "Save this for the weekend.", "Send it to a friend.", "New spots every
  other Monday." and the arrow to the save button; it fades out over its
  last 0.3 s, so the replay's cut back to the hook is soft. All ink in x
  96 to 904, y 262 to 1556, checked on every overlay frame. A place, a
  brand or an anchor is never in two pairs (the carousel picks them that
  way, `pickPairs`, and the spec is refused otherwise).
- **The place lines** (James, December 15, 2026: "place descriptions
  from Google", then "follow our brand voice rules... you are sharing the
  POV of a Bend dad. Offer recommendations and points of view... check
  descriptions across slides for uniqueness"). Under each food place's
  name, one line in a tinted box: a Bend parent's recommendation, not a
  description ("Get chicken and waffles, then claim a heated bench",
  "Order poke bowls and tacos for a quick meal"). Where it comes from:
  - When the server makes the carousel, once a set passes its checks, it
    reads each chosen place's Google texts (Place Details: the editorial
    summary, generated overview and review summary; one request a place,
    from the make's Places budget; any trouble is just no texts, and a
    refusal that won't pass by itself tells James) and keeps them on the
    pair slide (`google`, `keptTexts`, 600 characters each at most).
    They're facts for the writer, never shown as they are, and the
    carousel doesn't use them.
  - On the Mac's Monday run, after the draft and before the render, the
    runner starts Claude (`/reel-week pairing`, the same locked-down
    headless step as the daily fixes, with no env anywhere, at most 15
    minutes) to write each item's `aboutLine` from its pair's `google`
    texts (`.claude/commands/reel-week.md` section 4P), and nothing else.
  - The runner then keeps only what passes (`reel:lines --clean`, with
    the draft it kept in `.reels/brief`; `src/lib/reels/pairing-lines.ts`):
    a spec that changed anything but its lines goes back to the draft,
    and a line that breaks a rule is left off its card, never the reel
    (why goes in a file beside the draft, never in the log: it quotes
    Claude). Claude failing, or not on the Mac's PATH,
    or running long means no lines, never no reel; the run's result
    says how many were kept and which pairs went.
  - The rules (`lineProblems`, `setProblems`, after a fresh-eyes voice
    review found the first trial's lines were "inventory with a verb on
    the front"): it opens with a recommendation verb (`LINE_VERBS`: Get,
    Grab, Order, Try, Split, Share, Snag, Save, Bring, Claim, Pick,
    Start, Score, Fuel, Eat) or a point-of-view opener (`LINE_OPENERS`:
    "Worth it for", "Don't skip", "Save room for", "Go for", "Come for",
    "Stay for", "The move is"), each card its own; at most 56
    characters, 4 words or more, no end punctuation, no ", with" tail;
    no first person; no drinks (`NO_DRINKS` and the stricter
    `ABOUT_DRINKS`), and a drinks-led place (Google's own name for it,
    before "featuring" or "with", is a taphouse, brewery or bar with no
    food word: `drinksLed`) gets no line at all; no generic word
    (`GENERIC`: lively, vibrant, chill, cozy, delicious, great, perfect,
    variety, options, spot, hub, fun, friendly, quick, easy, plenty,
    casual, popular, fresh, eats, staff, service, meal...; "best" only
    as "best seat" or "best table"); every `textProblems` rule;
    grounded (two words on it, a dish, a seat or a feature, are in Google's
    texts about that place, not counting boilerplate like "staff",
    "trucks" or "friendly", so most of it is true, though not all of it
    is proven); no weather (`WEATHER`: rain, snow, sunny, cold, chilly,
    forecast...); it
    doesn't copy one of the writer's examples (`EXAMPLE_LINES`, for
    made-up places); and across the set, no two cards share a word of 4
    letters or more (by stem) or a two-word phrase, and only one line has
    an "X and Y" list or a ", then".
  - **Play lines** (James approved the follow-up, December 15, 2026): a
    park's line on the card (in its tinted box) is written the same way,
    a recommendation of what the kids do ("Climb the tree-house garden,
    then find the train engine"), from our own verified park profile,
    snapshotted into the reel when it's drafted (`playFacts`, written by
    the Mac's draft only, so a profile edit later never changes what the
    server checks; the server trusts it as drafted, and `reel:lines`
    puts the draft back if Claude changes it): the card's line and the
    profile's traits that back a claim (not "nearby" or "history"),
    there all year (a seasonal one isn't evergreen), fresh, never water
    or splash traits, and no shade from November to March
    (`anchorFacts`); their words, keys and sources' quotes. It opens with
    `PLAY_VERBS` (Let, Climb, Race, Head...; never "Send": a grown-up is
    always along) or a point-of-view opener, and follows every other
    rule, plus the claims a park glance never makes (a water activity, a
    fence, safety, hours, a price, a restroom: `claimProblems`), nothing
    seasonal, nothing about kids on their own, and never water (river,
    creek, lake, riverbank, riverside...), any month. A place line is
    held to fewer claims (a fence, safety, accessibility, a restroom, a
    water activity, a price in dollars or tickets), so "gluten-free" or
    "baked daily" are fine there. The reel's place and play lines are
    checked together for sameness ("kids", "play" and "park" don't count
    as shared words). An indoor place or an event keeps its own line. A
    play line that fails is left off, and the card shows the park's own
    line.
  - **Nothing repeats from week to week:** before Claude runs, the runner
    reads the lines earlier pairing reels wrote (`past-lines.mts`, place
    lines by Google place id, play lines by park slug), Claude writes
    something new for a place or park that comes back, and `reel:lines
--past` drops a line that shares two words, or its opener and a word,
    with one of that place's earlier lines (`pastProblems`). Only reels
    that went out count, from the last year. The server doesn't re-check
    this one.
  - On the card, the place line is in the hand font and the pair's
    crayon, under the place's name; a park's play line takes the tinted
    box where the park's own line was. Every card shows the way quietly
    beside its dotted path ("5-minute walk", "Short drive").
  - The server checks every line again before the reel goes
    (`pairingProblems`), and `carouselMismatch` compares the pairs'
    Google texts with the carousel's. A queued reel is "the same" to a
    later run when only its lines differ from a new draft (check-week),
    so the 10:37 backup never re-renders it for new words.
  - Shown with no Google attribution: James's call, knowing Google's
    terms ask for one.
- **Evergreen:** the weather still picks the set (indoor first), but the
  reel never says it: no weather on screen, and the reel's caption is
  composed without it (no weather sentence; a park's "If it clears up"
  is "At the park"). The carousel, when it goes instead, still says it.
- **B-roll:** the list reel's library, cut on each card's deal: the hook
  on the week's pairing clip (half the approved list away from that
  week's list reel's), each card on the other approved clips in turn
  (never the hook's, which the end card takes again, so the replay lands
  on the same scene; a clip that comes back starts a card's length
  later), `brollCuts`. Only `"any"` clips: the reel is evergreen.
- **The cover:** solid paper in a scribbled frame of the week's crayon:
  where, huge, on the yellow highlighter as the hook has it ("Bend", "&
  Redmond" smaller under it), the theme's doodle and the kids' doodle
  with a plus between them, and a pill with what it is ("4 coffee stops +
  playgrounds"; "fun stuff" when an anchor is an event, "indoor play"
  when every one is indoors, else "play spots"; never the dates, so it
  doesn't look stale on the grid).
- **The caption:** the carousel's, byte for byte, but "Link in bio." where
  the carousel says "Comment PARK..." (a reel has no keyword DMs). Line
  one is Bend and the payoff ("Bend parents: warm cups for you,
  playgrounds for them."), line two what the set is, said once, in the
  cover pill's words ("4 coffee stops + playgrounds, each a short walk
  or drive apart."; on a bad weekend, the weather's sentence after it;
  never "pairs"). No holiday opener (a greeting would push Bend to line
  two), no headline and no intro repeating the payoff. Then each pair ("1. Thump Coffee + Farewell Bend
  Park, Bend (6-minute walk)" and its "At the park: ..." line), the hours
  line, the verified tags ("On this list: @bendparks"), the closing line
  and the three hashtags.
- **Music:** `pickAudio`'s rules with its own search: "jingle bell rock"
  from December 1 to 24 (or "festive upbeat" when that's the list reel's
  that week), else the list reel's upbeat searches by pairing week, never
  the list reel's search the same week.
- **Its pairing page** (`/guides/pairings/<slug>`) is born from the
  published reel's pairs as it would be from the carousel's slides, its
  names counted from the carousel's make. The rotation and the cooldown
  count the reel (and a queued carousel with its reel once).

Draft and render:

```
pnpm reel:draft --kind pairing [--week YYYY-MM-DD] [--carousel-file post.json] [--force]
pnpm reel:render scripts/reels/specs/<Monday>-pairing.json
```

No queued carousel this week (an Unpack week, a holiday Unpack, no 3 good
pairs, or not made yet) is the drafter's exit 3: no reel, nothing wrong.
`scripts/reels/check-week.mts --kind pairing` says the week's pairing
reel post and its carousel's status.

## The scheduler

The reels are made on James's Mac (they need Chrome and ffmpeg), through
launchd (`scripts/reels/run.sh`, plists in `launchd/`). Posting is the
server's (see "Posting"), so a Mac asleep at 7:45 pm doesn't matter.

- **Weekly, Thursday 5:37 am (and 9:37 am, which does nothing once the
  first finished), no Claude:** with the env, what this week has
  (`check-week.mts --kind list`: the reel post's status), then the list
  reel's draft (`reel:draft --source events --kind list --force`). Only
  "not enough events" (the drafter's exit 3) means no reel: a `.skip` and
  `reel:publish --auto --skip "<reason>"`. Any other draft failure fails
  the run. Then, with the env closed, the render (`reel:render`, at most
  30 minutes) and `check-render.mts`; then, with the env again,
  `reel:publish --auto`. Last, it checks the database has this week's
  reel post or skip, and fails the run (an alert) if not. A post already
  past `queued` (being made, out, or skipped by the server) is left
  alone.
- Before handing in, the run checks the post again: one the server has
  claimed since (or a render that finished after 9:45 pm Thursday) is
  "nothing to do", a clean exit. Started after 9:45 pm Thursday, it
  doesn't render at all.
- **Thursday 2:37 pm, the re-draft, no Claude** (`run.sh redraft`, its
  own job): drafts again. If the spec is what the queued post already has
  (`check-week.mts --spec`, by its hash), nothing; if the events changed
  it, renders again and replaces the post (only while it's `queued`); a
  week that's now too thin becomes a skip. This catches most changes
  between the morning and the 7:15 pm container; the server's re-check
  catches the rest (and skips).
- **Monday 6:37 am (and 10:37 am, which does nothing once the first
  finished with a reel or a decided week), no Claude** (`run.sh
pairing`): with the env, this week's carousel and pairing reel post
  (`check-week.mts --kind pairing`). No queued carousel: nothing to do
  (none yet: "waiting", so the 10:37 run looks again). Then the draft
  from the carousel (`reel:draft --kind pairing --force`; exit 3 is
  nothing to do), the render with the env closed, `check-render.mts`,
  and `reel:publish --auto`, which refuses a reel whose carousel moved on
  or changed. A spec the queued reel post already has is nothing to do. A
  start after 6 pm Monday does nothing: the carousel goes.
- **Twice a day, 8:07 am and 6:07 pm:** reads Instagram's numbers for
  posted reels, then, only if James flagged a line on an older (hand-
  posted) reel, fixes it the same day. Nothing flagged: Claude isn't
  started.
- **Claude never has a path to production secrets.** Headless Claude runs
  in three places: the daily fixes, the pairing reel's lines (`/reel-week
pairing`, "The place lines"), and a trending song for a queued list or
  pairing reel (`/reel-week music`, "Trending music": its own profile in
  `claude.sh`, Read plus Write on `scripts/reels/specs/*-music.json`
  only, no Bash, 5 minutes at most; the runner checks its candidates
  file is unchanged afterward). In each, the runner does every step that
  touches production itself, and the env exists only while those steps
  run, never while Claude does. The daily fixes:
  1. env: the flagged reels (James's notes into `.reels/brief/`, their
     published specs back on disk). The env is deleted.
  2. Claude (`/reel-week fixes`): rewrites the lines and renders.
  3. Checks after it, then env: publish every finished, clean render. The
     env is deleted.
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
checks `vercel` is signed in, and loads five jobs: weekly, redraft,
daily, pairing, and `reels-check` (no schedule), a dry run of the weekly run that
stops before the render (`run.sh weekly --dry-run`: the clone, its
checks, the env, the runner's reads and the list reel's draft; nothing
rendered or published). Kickstarting it once proves
launchd can do all of that: `status-check.json` says `"dry-run"` (a dry
run never writes the weekly status, and its failure alert says "dry
run"). The install refuses while a run is going, and unless `origin/main`
has the runner.

Run one for real now: `launchctl kickstart gui/$(id -u)/quest.parkroulette.reels-weekly`
(or `-redraft`, `-daily`, `-pairing`). Leave off `-k`: it would kill a run that's going.
`bash scripts/reels/install.sh --uninstall` removes the jobs.

- A lock names its run's pid: it's held while that pid is a `run.sh`. A
  lock with no pid (a run that couldn't stop what Claude started) is held
  until it's 4 hours old. A weekly start that finds the week's run
  finished today (before or after waiting for the lock) does nothing.
- If the weekly run only starts after 9:45 pm Thursday (or later), there's no reel
  that week (the server told James Thursday evening); next weekend's
  waits for its Thursday.
- A reel saved whose email failed (`reel:publish` exit 4) counts as
  published; `scripts/reels/emails.mts` sends any unsent reel email on
  every run (`reels.emailed_at`), and a notification links James to the
  reel until it goes.

## The numbers

**Before this merges:** migration `0037_reel_insights` must be applied to
production first (the reels pages read its new columns).

An automatic reel (the list reel, `reels.auto`) knows its Instagram media
from its post: the publisher copies the media id, link and time over when
it goes out. Only if Meta's answer was lost is it matched like the rest.

For the reels James posts by hand, each reel (posted, or ready: he may
forget to tap Posted) is matched to its Reel on our account: a Reel within two days of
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
