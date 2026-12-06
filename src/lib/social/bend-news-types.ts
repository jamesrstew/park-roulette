/**
 * Bend family news (lib/social/bend-news.ts): the slide and fact shapes,
 * on their own so model.ts only names them. Pure types.
 */

/** When an item happens, as handed in (YYYY-MM-DD days). */
export type NewsWhen =
  | { kind: "on" | "starts" | "by"; from: string }
  | { kind: "until"; to: string }
  | { kind: "range"; from: string; to: string }
  | { kind: "as_of" };

/** One verified news item, as code resolved it. */
export type NewsItem = {
  topic: string;
  town: string;
  /** Our words. */
  headline: string;
  what: string;
  when: NewsWhen;
  /** "Tue, Dec 8", "Dec 21 to Jan 1", "As of Dec 7". */
  whenLabel: string;
  source: { name: string; url: string; quotes: string[] };
  /** The source published it within 48 hours of the slot (proven). */
  isNew: boolean;
  /** When the source published it, and the words that prove it. */
  published?: { day: string; quote: string };
};

/** What a news post leans on: re-checked just before it goes out. */
export type NewsFacts = {
  /** The masthead the cover printed ("Bend family news"). */
  title: string;
  items: NewsItem[];
};

export type NewsSlideSpec =
  | {
      /** The news-desk cover: masthead, dateline and the headlines' index. */
      t: "newscover";
      title: string;
      /** "Week of Dec 7". */
      dateline: string;
      index: { headline: string; town: string; isNew: boolean }[];
      /** The crayon ticker band's words. */
      ticker: string;
      /** The index's type size for every frame (fit.ts newsCoverFit), px. */
      size?: number;
    }
  | {
      /** One story: topic, town, our headline and words, the date, the source. */
      t: "news";
      n: number;
      of: number;
      /** "Sign-ups", "Park project". */
      topic: string;
      icon: string;
      town: string;
      headline: string;
      what: string;
      when: string;
      /** "Bend Park & Recreation District". */
      source: string;
      isNew: boolean;
      /** One headline and body size for every news slide of the post, px. */
      headSize?: number;
      body?: number;
    };
