/**
 * Sends James the email for any reel that was saved but whose email
 * failed (reel:publish exit 4), so a reel is never ready without him
 * knowing. The scheduled run's own step (scripts/reels/run.sh), after
 * publishing; never Claude's.
 *
 *   tsx scripts/reels/emails.mts
 *
 * Prints one line per reel ("EMAILED <id>" or "FAILED <id>"). Exits 4 if
 * any email failed again, else 0. Reads DATABASE_URL, RESEND_API_KEY,
 * ALERT_EMAIL and the site URL.
 */
import { sendOne } from "../../src/lib/news/resend";
import { reelEmail } from "../../src/lib/reels/package";
import { reelEmailKey } from "../../src/lib/reels/publish";
import { parseSpec } from "../../src/lib/reels/spec";
import { markEmailed, unemailedReels } from "../../src/lib/reels/store";
import { SITE_URL } from "../../src/lib/site";

const FROM = "Park Roulette <alerts@parkroulette.quest>";
const TO = process.env.ALERT_EMAIL || "hello@parkroulette.quest";

let failed = 0;
for (const r of await unemailedReels()) {
  const parsed = parseSpec(r.spec);
  if (!parsed.ok) {
    console.log(`FAILED ${r.id} (its stored spec doesn't parse)`);
    failed++;
    continue;
  }
  const email = reelEmail({
    spec: parsed.spec,
    site: SITE_URL,
    updated: r.version > 1,
    rewrote: r.rewrote,
  });
  // The same key publish used: if that email did go, Resend won't send
  // it twice.
  const sent = await sendOne(
    {
      from: FROM,
      to: [TO],
      subject: email.subject,
      text: email.text,
      html: email.html,
    },
    reelEmailKey(r.id, r.version),
  );
  // "accepted": Resend already took an email with this key (publish's,
  // whose wording can differ a little), so James has it.
  if (sent.ok || sent.outcome === "accepted") {
    try {
      await markEmailed(r.id, r.version);
      console.log(`EMAILED ${r.id}`);
    } catch {
      console.log(`FAILED ${r.id} (sent, but couldn't record it)`);
      failed++;
    }
  } else {
    console.log(`FAILED ${r.id} (Resend said ${sent.status})`);
    failed++;
  }
}
process.exit(failed ? 4 : 0);
