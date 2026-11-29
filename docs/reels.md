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
