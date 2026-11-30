import { posts } from "@userhq/db";
import { sql, type SQL } from "drizzle-orm";

/**
 * Full-text search query helper for feedback posts.
 * Extracts Unicode letter and digit runs, joins stems with ' & ',
 * and adds prefix match ':*' to the final token.
 */
export function prefixTsQuery(q: string): string | null {
  if (!q) return null;
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu);
  if (!words || words.length === 0) {
    return null;
  }
  if (words.length === 1) {
    return `${words[0]}:*`;
  }
  const prefixWord = words[words.length - 1];
  const stemWords = words.slice(0, words.length - 1);
  return `${stemWords.join(" & ")} & ${prefixWord}:*`;
}

const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

const tsQueryBoth = (tsQuery: string): SQL =>
  sql`(to_tsquery('english', ${tsQuery}) || to_tsquery('simple', ${tsQuery}))`;

/**
 * Multilingual match over posts.search (original + translations, english + simple configs),
 * with an ILIKE fallback for CJK, which no Postgres text-search config segments.
 */
export function postSearchMatch(rawQuery: string, tsQuery: string): SQL {
  // numnode guard: a stop-word-only english query has no nodes and must keep matching nothing,
  // otherwise the simple config would turn "the" into a match.
  const text = sql`(numnode(to_tsquery('english', ${tsQuery})) > 0 AND ${posts.search} @@ ${tsQueryBoth(tsQuery)})`;
  if (!CJK_RE.test(rawQuery)) return text;
  const pattern = `%${rawQuery.trim().replace(/[\\%_]/g, "\\$&")}%`;
  // ponytail: sequential scan per product; add a pg_trgm GIN index if boards grow large.
  return sql`(${text} OR ${posts.title} ILIKE ${pattern} OR coalesce(${posts.description}, '') ILIKE ${pattern} OR ${posts.translations}::text ILIKE ${pattern})`;
}

export function postSearchRank(tsQuery: string): SQL {
  return sql`ts_rank(${posts.search}, ${tsQueryBoth(tsQuery)})`;
}
