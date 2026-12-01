/**
 * Emails James that a scheduled reels run failed (scripts/reels/run.sh),
 * from the alerts sender to ALERT_EMAIL, like the reel emails:
 *
 *   bash scripts/reels/prod.sh alert.mts "<subject>" < details.txt
 *
 * The body is plain text from stdin (the reason and the log's tail; the
 * runner never puts the env in it). Exits 1 if Resend didn't take it.
 */
import { readFileSync } from "node:fs";
import { sendOne } from "../../src/lib/news/resend";

const FROM = "Park Roulette <alerts@parkroulette.quest>";
const TO = process.env.ALERT_EMAIL || "hello@parkroulette.quest";

const subject = (process.argv[2] ?? "").trim() || "The reels run failed";
let text = "";
try {
  text = readFileSync(0, "utf8");
} catch {
  // No stdin: the subject says it.
}
const body = text.slice(0, 20_000) || subject;
const r = await sendOne({
  from: FROM,
  to: [TO],
  subject: subject.slice(0, 150),
  text: body,
  html: `<pre style="font-family:Menlo,monospace;font-size:13px;white-space:pre-wrap">${body.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!)}</pre>`,
});
if (!r.ok) {
  console.error(`alert: Resend said ${r.status} (${r.error})`);
  process.exit(1);
}
console.log(
  "logged" in r && r.logged
    ? "alert: logged only (no RESEND_API_KEY, or RESEND_FAKE), so nothing was sent"
    : `alert: emailed ${TO}`,
);
process.exit(0);
