/**
 * GET  /api/rules/sync — report the effective BIR rules + staleness.
 * POST /api/rules/sync — update the curated rules cache.
 *
 * POST modes (JSON body):
 *   {}                       → fetch the configured RULES_FEED_URL, validate, cache.
 *   { "doc": <RulesDoc> }    → import a rules document directly (offline / manual).
 *   { "action": "clear" }    → delete the cache, revert to the bundled rules.
 *
 * Safety: a fetched/imported document is schema-validated before it is ever
 * written, and a document older than the bundled rules is rejected so a stale
 * feed can't downgrade the app. The user's financial data is never sent out —
 * this only pulls PUBLIC rule data IN. Nothing here scrapes BIR; the feed is a
 * human-curated file.
 */
import { NextRequest, NextResponse } from "next/server";
import { parseRulesDoc, type RulesDoc } from "@/lib/rules/schema";
import { BUNDLED_RULES } from "@/lib/rules/bundled";
import { writeCachedRules, clearCachedRules } from "@/lib/rules/store";
import { getRulesMeta, getFeedUrl, invalidateRulesCache } from "@/lib/rules/effective";

export const dynamic = "force-dynamic";

function metaPayload() {
  const meta = getRulesMeta();
  return {
    version: meta.version,
    reviewedDate: meta.reviewedDate,
    source: meta.source,
    sourceNote: meta.sourceNote,
    feedConfigured: meta.feedConfigured,
    feedUrl: meta.feedUrl,
    noticeCount: meta.noticeCount,
    staleness: {
      level: meta.staleness.level,
      severity: meta.staleness.severity,
      ageDays: meta.staleness.ageDays,
      message: meta.staleness.message,
    },
  };
}

/** Reject a document that is older than what's bundled (it would be ignored). */
function downgradeError(doc: RulesDoc): string | null {
  if (doc.reviewedDate < BUNDLED_RULES.reviewedDate) {
    return `These rules (reviewed ${doc.reviewedDate}) are older than the app's bundled rules (reviewed ${BUNDLED_RULES.reviewedDate}) and would be ignored. Not applied.`;
  }
  return null;
}

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ ok: true, ...metaPayload() });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: { action?: string; doc?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  // Revert to bundled.
  if (body.action === "clear") {
    clearCachedRules();
    invalidateRulesCache();
    return NextResponse.json({ ok: true, action: "clear", ...metaPayload() });
  }

  // Direct import of a provided rules document (offline / manual update).
  if (body.doc !== undefined) {
    const parsed = parseRulesDoc(body.doc);
    if (!parsed.ok) {
      return NextResponse.json(
        { ok: false, error: `Invalid rules document — ${parsed.error}` },
        { status: 400 },
      );
    }
    const downgrade = downgradeError(parsed.doc);
    if (downgrade) return NextResponse.json({ ok: false, error: downgrade }, { status: 409 });

    writeCachedRules(parsed.doc);
    invalidateRulesCache();
    return NextResponse.json({ ok: true, action: "import", ...metaPayload() });
  }

  // Fetch from the configured curated feed.
  const feedUrl = getFeedUrl();
  if (!feedUrl) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "No rules feed configured. Set RULES_FEED_URL to a curated rules JSON file, or import a rules file directly.",
        feedConfigured: false,
      },
      { status: 400 },
    );
  }

  let json: unknown;
  try {
    const res = await fetch(feedUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: `Rules feed returned HTTP ${res.status}. Nothing was changed.` },
        { status: 502 },
      );
    }
    json = await res.json();
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: `Could not reach the rules feed (offline?). ${err instanceof Error ? err.message : ""}`.trim(),
      },
      { status: 502 },
    );
  }

  const parsed = parseRulesDoc(json);
  if (!parsed.ok) {
    return NextResponse.json(
      { ok: false, error: `Feed returned an invalid rules document — ${parsed.error}. Nothing was changed.` },
      { status: 422 },
    );
  }
  const downgrade = downgradeError(parsed.doc);
  if (downgrade) return NextResponse.json({ ok: false, error: downgrade }, { status: 409 });

  writeCachedRules(parsed.doc);
  invalidateRulesCache();
  return NextResponse.json({ ok: true, action: "sync", ...metaPayload() });
}
