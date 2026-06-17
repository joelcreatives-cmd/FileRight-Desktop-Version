/**
 * Local cache for a synced (curated) rules document.
 *
 * Lives under `data/rules/cache.json` — the same `data/` area as the vault, and
 * gitignored. It only ever holds PUBLIC rule data (rates, thresholds, holidays),
 * never taxpayer data, so it is safe to fetch from a curated feed and store here.
 *
 * Server-only: touches the filesystem. Never import from a client component.
 */
import "server-only";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { parseRulesDoc, type RulesDoc } from "./schema";
import { dataDir } from "@/lib/app-paths";

const RULES_DIR = path.join(dataDir(), "rules");
const CACHE_PATH = path.join(RULES_DIR, "cache.json");

/** Absolute path to the cache file (for diagnostics / settings display). */
export function cachePath(): string {
  return CACHE_PATH;
}

/**
 * Read + validate the cached rules document.
 * Returns null if absent, unreadable, malformed, or schema-invalid — callers
 * fall back to the bundled rules, so a corrupt cache can never break the app.
 */
export function readCachedRules(): RulesDoc | null {
  try {
    if (!existsSync(CACHE_PATH)) return null;
    const raw = readFileSync(CACHE_PATH, "utf8");
    const parsed = parseRulesDoc(JSON.parse(raw));
    return parsed.ok ? parsed.doc : null;
  } catch {
    return null;
  }
}

/** Last-modified time of the cache file in ms, or null if there is no cache. */
export function cacheMtimeMs(): number | null {
  try {
    return statSync(CACHE_PATH).mtimeMs;
  } catch {
    return null;
  }
}

/** Persist a validated rules document to the cache (creates `data/rules/`). */
export function writeCachedRules(doc: RulesDoc): void {
  mkdirSync(RULES_DIR, { recursive: true });
  writeFileSync(CACHE_PATH, JSON.stringify(doc, null, 2), "utf8");
}

/** Remove the cached document, reverting the app to bundled rules. */
export function clearCachedRules(): void {
  try {
    rmSync(CACHE_PATH, { force: true });
  } catch {
    /* already gone — fine */
  }
}
