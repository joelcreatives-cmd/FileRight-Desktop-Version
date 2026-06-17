/**
 * Effective BIR rules = bundled defaults, optionally overlaid by a synced
 * curated document.
 *
 * Selection rule: the synced cache wins ONLY when its `reviewedDate` is at least
 * as recent as the bundled one. That way a newer app build (fresher bundle)
 * automatically supersedes an old cache, and a freshly-curated feed supersedes
 * the bundle — whichever was vetted more recently is what the app trusts.
 *
 * Server-only: reads the cache file. Import from server components / route
 * handlers only. Pure consumers (tax engine, penalties) take values as params.
 */
import "server-only";
import { BUNDLED_RULES } from "./bundled";
import { readCachedRules, cacheMtimeMs } from "./store";
import { assessStaleness, type Staleness } from "./staleness";
import type { RulesDoc } from "./schema";

export type RulesSource = "bundled" | "synced";

export interface EffectiveRules {
  doc: RulesDoc;
  source: RulesSource;
}

// Cheap memo keyed on the cache file's mtime so we don't re-read + re-validate
// on every server render. A sync writes the file (mtime changes) → memo busts.
let memo: { mtimeMs: number | null; value: EffectiveRules } | null = null;

function resolve(): EffectiveRules {
  const cached = readCachedRules();
  if (cached && cached.reviewedDate >= BUNDLED_RULES.reviewedDate) {
    return { doc: cached, source: "synced" };
  }
  return { doc: BUNDLED_RULES, source: "bundled" };
}

/** The full effective rules document plus whether it came from bundle or sync. */
export function getEffective(): EffectiveRules {
  const mtimeMs = cacheMtimeMs();
  if (memo && memo.mtimeMs === mtimeMs) return memo.value;
  const value = resolve();
  memo = { mtimeMs, value };
  return value;
}

/** The effective rules document. */
export function getEffectiveRules(): RulesDoc {
  return getEffective().doc;
}

/** Effective Philippine holiday map ("YYYY-MM-DD" → name). */
export function getEffectiveHolidays(): Record<string, string> {
  return getEffective().doc.holidays;
}

/** Force the next `getEffective()` to re-read the cache (call after a sync). */
export function invalidateRulesCache(): void {
  memo = null;
}

export interface RulesMeta {
  version: string;
  reviewedDate: string;
  source: RulesSource;
  sourceNote?: string;
  /** Whether a remote curated feed URL is configured (env RULES_FEED_URL). */
  feedConfigured: boolean;
  feedUrl: string | null;
  staleness: Staleness;
  noticeCount: number;
}

/** Configured curated-feed URL, or null when running bundle-only. */
export function getFeedUrl(): string | null {
  const url = process.env.RULES_FEED_URL?.trim();
  return url ? url : null;
}

/** Human-facing metadata for the Settings panel and the advisor staleness card. */
export function getRulesMeta(now: Date = new Date()): RulesMeta {
  const { doc, source } = getEffective();
  const feedUrl = getFeedUrl();
  return {
    version: doc.version,
    reviewedDate: doc.reviewedDate,
    source,
    sourceNote: doc.source,
    feedConfigured: feedUrl !== null,
    feedUrl,
    staleness: assessStaleness(doc.reviewedDate, now),
    noticeCount: doc.notices.length,
  };
}
