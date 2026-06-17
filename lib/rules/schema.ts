/**
 * BIR Rules Document — schema + types.
 *
 * A *rules document* is a small, human-vetted bundle of the BIR values that
 * change over time: tax rates/thresholds, penalty rates, the Philippine holiday
 * calendar, plus review metadata and advisory notices.
 *
 * This is the ONLY thing the app treats as "current BIR rules". It is NEVER
 * scraped automatically — a person reads BIR/Malacañang issuances, decides what
 * changed, and updates the document. The app then either ships it (bundled) or
 * fetches a curated copy (synced). See `lib/rules/effective.ts`.
 *
 * Pure + client-safe: imports only zod. No `server-only`, no filesystem.
 */
import { z } from "zod/v4";

/** A single compromise-penalty bracket (RMO 7-2015 Annex A). */
export const CompromiseBracketSchema = z.object({
  /** Inclusive upper bound of basic tax for this bracket. Use a very large number for the top band. */
  uptoTax: z.number().nonnegative(),
  penalty: z.number().nonnegative(),
});

/** Core 8%-regime tax constants (NIRC §24(A)(2)(b) as amended by TRAIN). */
export const TaxRulesSchema = z.object({
  eightPctRate: z.number().positive(),
  annualDeductionPHP: z.number().nonnegative(),
  vatThresholdPHP: z.number().positive(),
  /** Advisor "VAT watch" lower trigger — informational warning. */
  vatWatchPHP: z.number().positive(),
  /** Advisor "VAT urgent" upper trigger — critical, close to the ceiling. */
  vatUrgentPHP: z.number().positive(),
});

/** Late-filing penalty constants (NIRC §248/§249, RMO 7-2015, RR 6-2024 EOPT). */
export const PenaltyRulesSchema = z.object({
  surchargeRate: z.number().nonnegative(),
  surchargeRateEoptMicro: z.number().nonnegative(),
  annualInterestRate: z.number().nonnegative(),
  annualInterestRateEoptMicro: z.number().nonnegative(),
  compromiseBrackets: z.array(CompromiseBracketSchema).min(1),
  /** Flat compromise for a late no-payment return. */
  noPaymentCompromise: z.number().nonnegative(),
  noPaymentCompromiseEoptMicro: z.number().nonnegative(),
});

/**
 * An advisory notice surfaced to the user — e.g. "BIR issued RMC-XX; review
 * before relying on these figures". This is how the feed flags that something
 * changed WITHOUT the app trying to auto-apply a parsed rule.
 */
export const RulesNoticeSchema = z.object({
  id: z.string().min(1),
  severity: z.enum(["info", "warning"]),
  title: z.string().min(1),
  body: z.string().min(1),
  /** ISO date the underlying issuance was published, if known. */
  issued: z.string().optional(),
  /** Link to the official issuance (bir.gov.ph / officialgazette), if any. */
  url: z.string().optional(),
});

/** Map of "YYYY-MM-DD" → holiday name. */
export const HolidayMapSchema = z.record(
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  z.string().min(1),
);

export const RulesDocSchema = z.object({
  /** Bumped only when the *shape* changes; loaders reject mismatched majors. */
  schemaVersion: z.literal(1),
  /** Content version, e.g. "2026.01.01". Lexicographically sortable. */
  version: z.string().min(1),
  /**
   * ISO date (YYYY-MM-DD) the rules were last vetted against BIR issuances.
   * Drives the staleness indicator — this is the date that matters to the user.
   */
  reviewedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Human note: who vetted it / which issuances it reflects. */
  source: z.string().optional(),
  tax: TaxRulesSchema,
  penalties: PenaltyRulesSchema,
  holidays: HolidayMapSchema,
  notices: z.array(RulesNoticeSchema).default([]),
});

export type CompromiseBracket = z.infer<typeof CompromiseBracketSchema>;
export type TaxRules = z.infer<typeof TaxRulesSchema>;
export type PenaltyRules = z.infer<typeof PenaltyRulesSchema>;
export type RulesNotice = z.infer<typeof RulesNoticeSchema>;
export type RulesDoc = z.infer<typeof RulesDocSchema>;

/**
 * Parse + validate an unknown value into a RulesDoc.
 * Returns `{ ok: true, doc }` or `{ ok: false, error }` — never throws, so
 * callers (sync endpoint, cache reader) can degrade gracefully.
 */
export function parseRulesDoc(
  input: unknown,
): { ok: true; doc: RulesDoc } | { ok: false; error: string } {
  const result = RulesDocSchema.safeParse(input);
  if (result.success) return { ok: true, doc: result.data };
  const first = result.error.issues[0];
  const path = first?.path?.join(".") || "(root)";
  return { ok: false, error: `${path}: ${first?.message ?? "invalid rules document"}` };
}
