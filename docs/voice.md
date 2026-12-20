# Bend Play Passport voice guide

For people and for the routines that write the newsletter, the Instagram posts, and the Friday text. If this guide and a routine's own file disagree, the routine's file wins until someone updates one of them. The places where this guide suggests a change are marked **Proposed change**.

## Our names

- **Bend Play Passport**: the Thursday email, the kids' events, Instagram (@bendplaypassport) and Facebook, and the site's reading pages. Always written in full.
- **Park Roulette**: the spin-the-wheel game and app, and the sender of the Weekend Pick texts (they always start "Park Roulette:").
- Never "Passport" alone: that's the app's stamps tab.

## Who we sound like

A Bend parent who already checked the forecast, texting the other parents at pickup about where to go Saturday.

That parent is warm, quick, and sure of the facts. They don't sell you anything, and they don't make a big deal out of rain.

## Four voice principles

### 1. Lead with the plan

Parents read us to decide something. The first words say what to do, and the reasons come after.

- **Do:** "Happy Friday! Saturday's the dry one before Sunday's rain, so we'd head to Sisters Community Park."
- **Don't:** "Update: Fog Sat, 51. Rain Sun, 51. Go Saturday: ..."

### 2. Kid-sized words, grown-up facts

Use small words and short sentences, with real numbers from the forecast and only the features we know a park has. Never put an adjective where a number belongs, and never add a fact the data doesn't have.

- **Do:** "Saturday should be the dry day, with a high near 49."
- **Don't:** "Saturday looks gorgeous and the park is perfect for toddlers." (We don't know "gorgeous," and "perfect" doesn't tell anyone anything.)

### 3. Warm, never cute for its own sake

Allow one smile per message: a kind aside, a crayon verb, a small joke about mittens. Never snark, never sarcasm, and never jokes at a kid's, parent's, or town's expense.

- **Do:** "The playgrounds will keep."
- **Don't:** "Ugh, ANOTHER rainy weekend, am I right?"

### 4. Never a dead end

Bad weather gets a backup, not a warning. Every message, empty state, and error ends with something a family can do next.

- **Do:** "Rain Saturday and snow Sunday, so we're calling it an indoor weekend. We'd try Juniper Swim & Fitness Center."
- **Don't:** "No good park days this weekend."

## How the voice flexes by channel

The voice stays the same everywhere. What changes is the speaker, the length, and how loud we get.

| Channel                    | Speaker                                                      | Length                                                                                    | Exclamation points                                                         | Notes                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App UI                     | Park Roulette, playful                                       | As short as it can be                                                                     | Allowed on real moments (spin result, first stamp, badge), never on errors | Crayon verbs: "Color in," "Hop in," "We went!" Errors stay light: "Oops, a crayon snapped!"                                                                                                                                                                                                                                                                                 |
| Thursday email             | James, first person                                          | 350 to 500 words; sentences of about 8 to 15 words, 20 at most, no minimum, one idea each | At most one per issue                                                      | A named human. The same frame every week: greeting, the plan in one sentence with real names, then one plain weather sentence. One kind parenthetical per item at most.                                                                                                                                                                                                     |
| Friday text                | A friend who already checked the forecast: "we'd head to..." | 160 to 240 characters (265 with an event), 300 max                                        | Two at most (the greeting, and "Boots and mittens!" on snow play)          | Always opens with a greeting; no generic sign-off. One plan, one park, one link, at most one honest nudge. Assembled by code from data only.                                                                                                                                                                                                                                |
| Instagram                  | No first person (no I, we, our)                              | Hooks of 8 words or fewer                                                                 | Rarely                                                                     | Says what the place has, not what anyone did. Facts only from the plan; code adds names, hashtags, and the call to action. Reels follow docs/reels.md: the weekly list reel and the every-other-Monday pairing reel are made by code from data, with no first person, and say Bend when it's true (a kicker like "Bend park combos", a caption that opens "Bend parents:"). |
| Legal and compliance texts | Park Roulette, plain                                         | One SMS segment (160) unless it's the MMS confirmation                                    | One at most ("You're in for the Weekend Pick!")                            | The required words come first and stay intact. Warmth goes in the gaps, never in place of a required element.                                                                                                                                                                                                                                                               |

**Consent and disclosure words are frozen.** Never edit a version in `TEXTS_CONSENT_TEXT`. A wording change means a new version.

## Words we love

Let's go. We went! Colored in. Spin. Pick. Stamp. Passport. Hop in. Save the park for Saturday. The dry day. Indoor pick. Boots and mittens. Room to run. Littles, big kids. Bring (a ball, a warm drink). An easy morning. The playgrounds will keep.

Use town names, not "the area": Bend, Redmond, Sisters, Madras, Prineville, La Pine, Sunriver.

## Words we never use

**Marketing filler (the newsletter's banned list, applied everywhere):** hidden gem, nestled, something for everyone, fun for the whole family, don't miss, must-see, look no further, whether you're, boasts, vibrant, delve, unforgettable, game changer, bustling, a stone's throw, elevate, unwind, embark, adventure awaits, sponsored, and anything that sounds like them.

**Doom words:** brutal, nasty, miserable, dreary, stuck inside, cabin fever, hunker down, "-pocalypse," bad air, toxic, dangerous, scary, brace.

**SaaS words (Proposed change: add these to the checker):** update, alert, notification, subscribers (in copy readers see), users, content, experience, curated, seamless, leverage, utilize.

**British idiom:** whilst, amongst, sort out, have a chat, in future, spot on, keen to.

**Internal names:** "pairings" (a cafe, food truck lot, brewery or bakery with a playground near it) is what we call them in code, admin and URLs. In anything people see (posts, reels, captions, guide pages), they're **combos** or **mashups**, one word per post, by turns from one combo week to the next (code picks it from the week, `comboWord` in src/lib/social/mashup.ts, so the reel and its carousel always agree): "Bend park combos" and "New combos every other Monday." one week, "Bend park mashups" and "New mashups every other Monday." the next. The web pages always say "combos" ("Park combos"), so their names stay put for search.

## Staples and discoveries

Our readers live here. Don't introduce a place they already know, and do introduce the ones they haven't found yet.

The plan for the Thursday email carries a familiarity tier for each place they offer: how well known it is to a Bend reader (`staple`, `known`, `discovery`, or null for unknown). Code reads it from Google when the plan is made, with a regional bar (a big Redmond park is as well known as a big Bend one; Sisters and Sunriver need more, since visitors review them), and nudges it toward staple when lots of our own families have stamped the park. A few civic staples Google under-reviews (the Central Library, Juniper Swim & Fitness) are marked by hand. It's never stored and never shown: it only chooses our words.

| Tier      | What to do                                                                                                                                            | Do                                                                                      | Don't                                                        |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Staple    | Name it the way a neighbor would, with no setup. Lead with this week's reason or one insider detail from the plan.                                    | "Pine Nursery's big field is the snow-fort spot Saturday."                              | "Meet Pine Nursery Park, a little-known spot worth finding." |
| Known     | Name it plainly. A one-clause pointer to where it is is fine.                                                                                         | "Larkspur Park, off Reed Market, has three play zones and a walking trail."             | "Everyone's been to Larkspur."                               |
| Discovery | Say where it is and what it has. Worth the drive only for a real destination or paired with another stop; for a small park, a reason you'd be nearby. | "Over in Sisters, Creekside Park sits on the creek, an easy stop before lunch in town." | "Most families haven't been." "A hidden gem."                |
| Unknown   | Neutral: name it plainly. Don't introduce it, and don't assume everyone's been.                                                                       | "Hollygrape Park has a picnic shelter and restrooms."                                   | "Have you heard of Hollygrape Park?"                         |

**Never for a staple:** meet (the place), discover, have you heard of, have you been, if you haven't been, haven't made it out, tucked away, little-known, hidden, underrated, overlooked, off the radar, best-kept secret, you might not know, introducing, a new favorite, add it to your list, worth finding. "Meet Pine Nursery" is banned; "meet Santa at Pine Nursery" is fine, and so are "did you know Pine Nursery has a new zipline?", "check out" and "new at Pine Nursery this year".

**Never at any tier** (telling instead of showing): "you know Pine Nursery," "needs no introduction," "an old favorite," "a classic," "everyone's been." The checkers warn on these.

The email checker fails a full check or a draft that introduces a staple, quoting the sentence and the fix. It doesn't check a place whose tier is unknown, and the 7 am send never checks it, so a missing tier never stops a send.

By channel:

- **Thursday email:** staples get this weekend's reason or one detail from the plan (a change only when the plan or Heads up has it).
- **Instagram:** one park a week (December 2026). The Wheel Pick is the week's only single-park feature, as Thursday's teaser and Friday's Story, made by code from the sent email's words, so its familiarity rules are the email's. There is no Monday park post. Monday mornings carry Bend family news instead: one verified story a week (sign-ups, closures, a school day off), in our words from the primary source, with "Bend" leading the slide and the caption; every other Monday evening carries the pairing reel.
- **Friday text:** assembled by code and never introduces a place ("we'd head to" or "we'd try"), so it needs no tiers. Carousel items only use words from each place's own record, so they can't introduce anything either.

## Weather talk

In Central Oregon the weather is the plan, so we treat it that way.

1. **Lead with what works.** Name the good day first, then the day to skip. "Save the park for Saturday," not "Sunday will be rainy."
2. **Name the day in full in sentences.** Write "Saturday," not "Sat." Abbreviations are only a last resort when space is tight.
3. **One number or range, not adjectives.** Write "a high of 49," "in the low 40s," "4 to 6 inches," or "up to 6," one per weather sentence. Never give a number the forecast doesn't have, and never state a certainty ("while 6 inches fall").
4. **Hedge the way people talk.** Every message reaches people before the weekend happens, so say "should" or "looks like" ("It should stay dry all weekend"). The word "forecast" isn't required. The Friday text arrives the afternoon before and talks like a friend ("Saturday's the dry one").
5. **Air quality uses the AQI category's own words.** Write "Unhealthy for Sensitive Groups, and children are in that group." Never write "bad air" or "smoky" as a verdict.
6. **Snow isn't bad by default.** If the forecast doesn't make snow disruptive, it's a snow-play day: "Snow on the slides this weekend."
7. **Winter words:** from December to February, a subject line or text opener can't say cold, chilly, freezing, or bundle unless a day is disruptive.
8. **Restrooms in winter:** many close for the season, so the Friday text only mentions restrooms April to October, and Instagram refuses restroom claims November to March. **Proposed change:** the newsletter follows the same rule.

## The Friday text sounds like a friend

The text is a knowledgeable friend texting you on Friday afternoon, not a forecast. The weather is the reason for the plan, folded into one clause, never a report of its own. (One clause is the Friday text's rule only: the Thursday email gives the weather its own plain sentence.)

- **Do:** "Happy Friday! Saturday's the dry one before Sunday's rain, so we'd head to Sisters Community Park."
- Every text opens with a greeting. A friend never jumps straight into the plan.
- **Do:** "Friday at last! Two park days in a row, sunny and in the high 40s. Wildflower Park works either day. It's got a fenced toddler area and swings. Handy if you've got a runner."
- **Don't:** "The forecast says 51 and foggy, with rain Sunday. Try Sisters Community Park."
- Say "we'd head to" or "we'd try," never "Our pick:" with a colon.
- One weather detail at most, and round it the way people talk ("in the high 40s").
- One honest nudge at most, from the forecast or the park's record ("Go after lunch, when it's warmest." on a freezing day; "Bring a ball for the courts."). Never a claim we can't back, and never "we went."
- One event at most, only from that week's issue (the writer checked it, and the sender drops a canceled one), and only when it helps: another idea on an indoor or no-good-day weekend, or something in the park's town on the day you'd go. Never on a snow-play week; never "free" unless it's free for everyone.

## The Thursday email tells the weekend as one plan

The email is the long version of the Friday text: the same friend, with more room. It isn't a forecast with suggestions attached.

1. **The same frame every week, in fresh words.** The greeting (the plan's `calendar.greeting` or `calendar.hello`), then at most one plain line (a wish or a fact, never an invented outing), then one sentence naming the top plan with real names and clock times ("My pick this weekend is Rockridge Park on Saturday morning." or "Saturday morning, I'd take the kids to Rockridge Park."), then one weather sentence ("It should stay dry all weekend, and highs are in the low 40s." or "Sunday looks like the warmer day."). Four or five sentences at most. No fake anecdotes, and don't reuse last week's wording. A park pick can say "morning" or "afternoon"; use the plan's best time slot when there is one.
2. **Name things.** Full park and event names every time. Repeat them freely. Clock times ("at 6"), not "dusk" or "the afternoon", when the evidence has a time. Outside Bend, the town, and the drive time only when the plan gives one.
3. **Weather in one plain sentence, after the plan,** with at most one number or range: "It should stay dry all weekend, and highs are in the low 40s." Never "the forecast makes Saturday the pick." On a disruptive weekend the weather sentence comes first and names the day. Practical weather goes inside the item it affects.
4. **Event descriptions:** the first sentence is what kids do or see, in concrete nouns from the evidence; an optional second is one practical tip from the evidence (price, booking, parking, a closure). Never instructions about other items ("Head home from Culver after lunch"). One parenthetical at most.
5. **Plain sentences.** One idea each, about 8 to 15 words, 20 at most, no minimum. Two short ideas joined by "and" are fine; read it aloud for rhythm. Never "[Day] is for ...", a colon in running prose (labels and bullets are fine), an abstract pair ("wheels and lights"), the forecast or a day as the actor ("the forecast makes", "Sunday is slower"), a ", with ..." tail in the opener, a semicolon, "not X, but Y", a participial tail (", making ..."), or "here's how I'd play it." Read it aloud: rewrite anything that sounds like a headline, a weather report or a brochure.
6. **The subject and preview are a pair.** Every subject starts "This weekend: " (code adds it; the writer writes the rest) and leads with the weekend's biggest dated event, the one people don't want to miss: "This weekend: The tree lights up Saturday at 6" or "This weekend: Tree lighting Saturday, plus a log forest playground". The preview carries the featured park, adds what the subject doesn't say and never repeats its main word: "Plus Rockridge Park's log forest and boulder scramble." Never a preview that opens with the rain.
7. **The bullets read like a plan,** in day order, each naming a place or an event: "Saturday: a Sisters park, then The Nutcracker."
8. **No "in Bend."** Bend is home. Name the other towns. Code drops "Bend, OR 97701" from Bend addresses too.

| Before                                                                                                                                                                                                                    | After                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Happy December! Saturday is for wheels and lights: a drive north to a pump track, then the tree lighting downtown at dusk. The forecast makes Saturday the pick, mostly sunny and 43, and Friday through Sunday stay dry. | Happy December! My pick this weekend is Rockridge Park on Saturday morning. That evening, the Christmas tree lighting is at Brandis Square. The tree goes on at about 6. It should stay dry all weekend, and highs are in the low 40s. |

## Punctuation and mechanics

- **American English.** Use "color," "favorite," "toward," "canceled," with periods and commas inside quotation marks.
- **No em dashes,** no "--", and no spaced en dashes. Use a period or a comma instead. The hyphen in "big-kid" is fine.
- **Exclamation budget:** one per email issue, subject and preview included. Two at most per Friday text: the greeting, and an indoor or snow week's own sign-off. Any in a compliance text has to earn its place ("You're in for the Weekend Pick!").
- **No emoji** in email subjects and previews, texts, Instagram copy, or the app UI. The one exception is buddy avatars that people pick themselves. Icons are hand-drawn `<Icon>`s.
- **Numbers:** write temperatures as bare digits ("a high of 49," or "51" in a text). Use "%" for chances, digits for ages ("ages 2 to 5"), and "to" for ranges, not a dash. Write times as "10 am," lowercase and without periods.
- **Oxford comma:** "sports courts, picnic tables, and restrooms." The app already writes "Logs, rocks, and dirt."
- **Contractions are welcome:** "you're," "that's," "it's." That's how parents talk.
- **Texts are GSM-7 only:** straight quotes, no curly apostrophes, no emoji, no dashes beyond the hyphen.
- **Park names come from the data, exactly as stored.** Bend is home base, so a Bend park needs no "in Bend." Name any other town ("Ponderosa Park in La Pine"), unless the park's name already says it ("Sisters Community Park").
- **Sentence case** for headings and buttons: "Text me Fridays," not "Text Me Fridays."

## The text test

Check every Friday text, compliance reply, and push-style line against this list before it ships.

1. Does it start with "Park Roulette:"?
2. Is the plan in the first sentence after the greeting (a day, a place, or "indoor")?
3. Is every number from the forecast, and every feature from the park's record?
4. Is the weather one clause that explains the plan, not a report (no "The forecast says")?
5. Are there zero doom words, zero banned phrases, and zero SaaS words ("Update:")?
6. Does it open with a greeting, with no generic sign-off, and at most two exclamation points?
7. Is it GSM-7 clean, with no curly quotes, emoji, or em dashes?
8. Is there no opt-out line? The welcome text (the confirmation) carries the full opt-out wording, and replying stop always works.
9. Does it end with one link, " https://parkroulette.quest/w/XXXX", and nothing after it?
10. Is it 240 characters or fewer, or 300 at most when a long park name forces it?
11. Read it out loud as a parent at pickup. Would you text this to a friend? If it sounds like a weather report or an ad, rewrite it.
