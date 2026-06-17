/**
 * Staleness assessment for the BIR rules document.
 *
 * The app can't know whether BIR changed a rule — but it DOES know how long it
 * has been since a human last vetted the rules. That age is the honest signal
 * we surface: "last reviewed N months ago — re-check before relying on this."
 *
 * Pure + testable: pass a fixed `now` to avoid time-dependent tests.
 */

export type StalenessLevel = "fresh" | "review-soon" | "stale" | "very-stale";

export interface Staleness {
  level: StalenessLevel;
  ageDays: number;
  reviewedDate: string;
  /** Severity to render the advisor card / settings badge with. */
  severity: "ok" | "info" | "warning";
  message: string;
}

// BIR's meaningful cadence is roughly annual (yearly issuances + the holiday
// proclamation calendar), so we nudge well before a full year and warn past it.
export const REVIEW_SOON_DAYS = 270; // ~9 months
export const STALE_DAYS = 365; // 1 year
export const VERY_STALE_DAYS = 545; // ~18 months

function parseUtcMidnight(isoDate: string): number {
  // isoDate is YYYY-MM-DD (validated by the schema before it reaches here).
  return Date.parse(`${isoDate}T00:00:00.000Z`);
}

function monthsAgo(ageDays: number): number {
  return Math.max(1, Math.round(ageDays / 30));
}

export function assessStaleness(reviewedDate: string, now: Date = new Date()): Staleness {
  const reviewedMs = parseUtcMidnight(reviewedDate);
  const ageDays = Number.isNaN(reviewedMs)
    ? Number.POSITIVE_INFINITY
    : Math.max(0, Math.floor((now.getTime() - reviewedMs) / 86_400_000));

  if (ageDays >= VERY_STALE_DAYS) {
    return {
      level: "very-stale",
      ageDays,
      reviewedDate,
      severity: "warning",
      message:
        `BIR rules haven't been reviewed since ${reviewedDate} (over ${monthsAgo(ageDays)} months ago). ` +
        `Rates, thresholds, penalties, or the holiday calendar may be out of date — verify against current BIR ` +
        `issuances before filing or paying, and sync an updated rules file from Settings.`,
    };
  }
  if (ageDays >= STALE_DAYS) {
    return {
      level: "stale",
      ageDays,
      reviewedDate,
      severity: "warning",
      message:
        `BIR rules were last reviewed ${reviewedDate} (about ${monthsAgo(ageDays)} months ago). ` +
        `Re-check rates and the holiday calendar against current BIR issuances, then sync an updated rules file.`,
    };
  }
  if (ageDays >= REVIEW_SOON_DAYS) {
    return {
      level: "review-soon",
      ageDays,
      reviewedDate,
      severity: "info",
      message:
        `BIR rules were last reviewed ${reviewedDate} (~${monthsAgo(ageDays)} months ago). ` +
        `Worth a quick review against recent RRs/RMCs and the latest holiday proclamation.`,
    };
  }
  return {
    level: "fresh",
    ageDays,
    reviewedDate,
    severity: "ok",
    message: `BIR rules reviewed ${reviewedDate} (${ageDays} day${ageDays === 1 ? "" : "s"} ago).`,
  };
}
