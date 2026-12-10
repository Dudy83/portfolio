import { getCollection, type CollectionEntry } from "astro:content";

export type BlogPost = CollectionEntry<"blog">;

/** How a card of the wall is drawn. */
export type WallShape = "hero" | "band" | "small" | "half" | "wide";
export type WallTone = "light" | "dark" | "lime";
export type WallKind = "trio" | "strip" | "pair" | "solo";

export interface WallCell {
  post: BlogPost;
  shape: WallShape;
  tone: WallTone;
}

/** One row group of the wall. */
export interface WallBlock {
  kind: WallKind;
  /** Mirrored block: the large card sits on the right. */
  flip: boolean;
  cells: WallCell[];
}

const WORDS_PER_MINUTE = 200;

const titleOrder = new Intl.Collator("fr", { numeric: true });
const longDate = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * French typography for a line of text: a no-break space before `: ; ? !`, so a line never starts
 * with one of them. The articles' files stay as they were written.
 */
export function typeset(text: string): string {
  return text.replace(/ ([:;?!])/g, " $1");
}

/** Every article, newest first, then by title. Titles and summaries come out typeset. */
export async function getSortedPosts(): Promise<BlogPost[]> {
  const entries = await getCollection("blog");
  const posts = entries.map((post) => ({
    ...post,
    data: { ...post.data, title: typeset(post.data.title), summary: typeset(post.data.summary) },
  }));
  return posts.sort(
    (a, b) =>
      b.data.publishedAt.getTime() - a.data.publishedAt.getTime() ||
      titleOrder.compare(a.data.title, b.data.title) ||
      a.id.localeCompare(b.id),
  );
}

/** Address of an article: the file name without its extension, no trailing slash. */
export function postPath(post: BlogPost): string {
  return `/blog/article/${post.id}`;
}

/** "29 mai 2025" (and "1er mai 2025"). */
export function formatDate(date: Date): string {
  return longDate.format(date).replace(/^1 /, "1er ");
}

/** "2025-05-29", for the `datetime` attribute and the structured data. */
export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Words of a Markdown text: links keep their label, images and tags are dropped. */
export function countWords(markdown: string): number {
  const text = markdown
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ");
  return text.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** Reading time in whole minutes, never less than one. */
export function readingMinutes(post: BlogPost): number {
  return Math.max(1, Math.round(countWords(post.body ?? "") / WORDS_PER_MINUTE));
}

/** Lowercase letters and digits only, accents removed. */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The summary, unless it only repeats the title (then showing both would read as a mistake). */
export function leadOf(post: BlogPost): string | undefined {
  const summary = plain(post.data.summary);
  return summary === "" || plain(post.data.title).includes(summary) ? undefined : post.data.summary;
}

/** Significant words of an article: three letters or more ("ia" kept), naive plural dropped. */
function termsOf(post: BlogPost): Set<string> {
  const words = plain(`${post.data.title} ${post.data.summary} ${post.body ?? ""}`).split(" ");
  return new Set(
    words
      .filter((word) => word.length > 2 || word === "ia")
      .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word)),
  );
}

/**
 * The articles closest to `post`: they share its rarest words (each shared word weighs the logarithm of
 * its rarity, so the words every article uses count for nothing). Ties go to the nearest in the list.
 */
export function getRelatedPosts(post: BlogPost, posts: BlogPost[], count = 3): BlogPost[] {
  const terms = new Map(posts.map((entry) => [entry.id, termsOf(entry)]));
  const spread = new Map<string, number>();
  for (const bag of terms.values()) {
    for (const term of bag) spread.set(term, (spread.get(term) ?? 0) + 1);
  }
  const own = terms.get(post.id) ?? new Set<string>();
  const origin = posts.findIndex((entry) => entry.id === post.id);
  return posts
    .map((entry, index) => {
      let score = 0;
      for (const term of terms.get(entry.id) ?? []) {
        if (own.has(term)) score += Math.log(posts.length / (spread.get(term) ?? 1));
      }
      const gap = Math.abs(index - origin);
      return { entry, score, distance: Math.min(gap, posts.length - gap) };
    })
    .filter(({ entry }) => entry.id !== post.id)
    .sort((a, b) => b.score - a.score || a.distance - b.distance)
    .slice(0, count)
    .map(({ entry }) => entry);
}

/** Shapes of each kind of block, in reading order. */
const SHAPES: Record<WallKind, WallShape[]> = {
  trio: ["hero", "band", "band"],
  strip: ["small", "small", "small"],
  pair: ["half", "half"],
  solo: ["wide"],
};

/** Surfaces of each kind of block, one line per occurrence (then the lines repeat). */
const TONES: Record<WallKind, WallTone[][]> = {
  trio: [
    ["light", "dark", "light"],
    ["light", "light", "lime"],
  ],
  strip: [
    ["light", "light", "light"],
    ["light", "dark", "light"],
  ],
  pair: [
    ["dark", "light"],
    ["light", "dark"],
  ],
  solo: [["light"]],
};

/**
 * Composition of a list of articles as a wall. Blocks alternate so that no two rows look alike: a trio
 * (one large card and two bands, mirrored every other time), then a strip of three small cards. The tail
 * never leaves a hole: two or four articles end as pairs, a single one as a wide card.
 */
export function planWall(posts: BlogPost[]): WallBlock[] {
  const blocks: WallBlock[] = [];
  const seen: Record<WallKind, number> = { trio: 0, strip: 0, pair: 0, solo: 0 };
  let cursor = 0;
  while (cursor < posts.length) {
    const left = posts.length - cursor;
    const kind: WallKind =
      left === 1 ? "solo" : left === 2 || left === 4 ? "pair" : seen.trio === seen.strip ? "trio" : "strip";
    const shapes = SHAPES[kind];
    const tones = TONES[kind][seen[kind] % TONES[kind].length] ?? [];
    const cells = posts.slice(cursor, cursor + shapes.length).map((post, index) => ({
      post,
      shape: shapes[index] ?? "small",
      tone: tones[index] ?? "light",
    }));
    blocks.push({ kind, flip: kind !== "strip" && seen[kind] % 2 === 1, cells });
    seen[kind] += 1;
    cursor += cells.length;
  }
  return blocks;
}
