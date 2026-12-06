/**
 * Bend family news (lib/social/bend-news.ts): the slide and fact shapes,
 * on their own so model.ts only names them. Pure types.
 */

/** When a story happens, as handed in (YYYY-MM-DD days, "6 am"). */
export type NewsWhen =
  | { kind: "on" | "starts" | "by"; from: string; time?: string }
  | { kind: "until"; to: string }
  | { kind: "range"; from: string; to: string }
  | { kind: "as_of" };

/** One detail slide: a short heading and 1 to 3 points, in our words. */
export type NewsDetail = { title: string; points: string[] };

/** One verified story, as code resolved it. */
export type NewsItem = {
  topic: string;
  town: string;
  /** Our words: the hero headline, and what it means for a family. */
  headline: string;
  what: string;
  /** The 1 or 2 detail slides. */
  details: NewsDetail[];
  when: NewsWhen;
  /**
   * The date chip: "Tue, Dec 8 · 6 am", "Dec 21 to Jan 1". Empty for an
   * "as of" story: its source line says when it was checked instead.
   */
  whenLabel: string;
  source: { name: string; url: string; quotes: string[] };
  /** The page says it published this within 2 days of the post. */
  isNew: boolean;
  /** The day the page says it was published (its own metadata), if any. */
  publishedDay?: string | null;
  /**
   * The page's main content when it was checked: its fingerprint and
   * length, and the change words ("postponed", "canceled") already near
   * the quotes. A later check that finds the page changed re-runs every
   * rule on the new text.
   */
  page?: { hash: string; length: number; changes: string[] };
};

/**
 * What a news post leans on: re-checked just before it goes out.
 * `items[0]` is the story the post shows; the rest are the routine's
 * backups, in order, tried when the story no longer holds.
 */
export type NewsFacts = {
  /** The masthead ("Bend family news"). */
  title: string;
  items: NewsItem[];
};

export type NewsSlideSpec =
  | {
      /** Slide 1, the teaser: the Bend masthead, the headline big, the date. */
      t: "newsteaser";
      title: string;
      headline: string;
      /** "Sign-ups", "Park project". */
      topic: string;
      icon: string;
      /** The date chip; empty: none (an "as of" story). */
      when: string;
      town: string;
      isNew: boolean;
      /** The headline's type size (news-fit.ts teaserFit), px. */
      size?: number;
    }
  | {
      /** A detail slide: a heading, the points, the date, town and source. */
      t: "newsdetail";
      n: number;
      of: number;
      title: string;
      points: string[];
      when: string;
      town: string;
      /** "Bend Park & Recreation District". */
      source: string;
      /** "checked Dec 7" after the source, for an "as of" story. */
      checked?: string;
      /** One title and body size for both detail slides, px. */
      titleSize?: number;
      body?: number;
    };
