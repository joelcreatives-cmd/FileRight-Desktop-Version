/**
 * Late-filing penalty calculator — NIRC §248 (surcharge), §249 (interest), and
 * BIR's compromise schedule per RMO 7-2015 Annex A.
 *
 * Components:
 *   1. SURCHARGE — 25% of basic tax (NIRC §248(A)) for late or no-return filing.
 *      50% if false/fraudulent (we do not auto-apply the 50% — out of scope).
 *
 *   2. INTEREST — 12% per annum (NIRC §249, post-TRAIN: legal interest = double
 *      the BSP rate, currently 12%) on the basic tax, computed from the day after
 *      the deadline through the date of payment.
 *
 *   3. COMPROMISE PENALTY — table-based per RMO 7-2015 Annex A.
 *      Bracketed by the basic tax amount.
 *
 * EOPT (RR 6-2024) reduction: taxpayers classified as Micro (gross sales/receipts
 * ≤ ₱3M) or Small get:
 *   - Surcharge reduced from 25% to 10%
 *   - Interest reduced 50% (12% → 6% p.a.)
 *   - Compromise reduced 50%
 * Every user of this app is a self-employed individual under 8% (gross < ₱3M), so
 * they qualify as Micro by default. The estimator applies the EOPT discount unless
 * caller passes `isMicroSmall: false`.
 *
 * The numbers the BIR officer eventually computes may differ slightly from this
 * estimate (e.g., partial-day rounding); treat the output as an upper-bound estimate.
 */

import { BUNDLED_RULES } from "../rules/bundled";
import type { PenaltyRules } from "../rules/schema";

// Sourced from the bundled BIR rules registry (single source of truth). Values
// are identical to the figures previously hardcoded here. See lib/rules/.
export const SURCHARGE_RATE = BUNDLED_RULES.penalties.surchargeRate;
export const SURCHARGE_RATE_EOPT_MICRO = BUNDLED_RULES.penalties.surchargeRateEoptMicro;
export const ANNUAL_INTEREST_RATE = BUNDLED_RULES.penalties.annualInterestRate;
export const ANNUAL_INTEREST_RATE_EOPT_MICRO = BUNDLED_RULES.penalties.annualInterestRateEoptMicro;

export interface PenaltyEstimate {
  basicTax: number;
  surcharge: number;
  interest: number;
  compromise: number;
  totalDue: number;       // basic + surcharge + interest + compromise
  daysLate: number;
  notes: string[];
  isMicroSmall: boolean;
}

/**
 * RMO 7-2015 Annex A compromise penalty schedule for income-tax violations (NIRC §255 et al.).
 * Each band is "basic tax not exceeding `uptoTax`", so the upper bound is INCLUSIVE
 * (a basic tax of exactly ₱5,000 falls in the ≤₱5,000 band → ₱1,000, not the next band).
 * The bracket table now lives in the bundled BIR rules registry (lib/rules/).
 */
function compromiseFor(
  basicTax: number,
  brackets: PenaltyRules["compromiseBrackets"] = BUNDLED_RULES.penalties.compromiseBrackets,
): number {
  for (const b of brackets) {
    if (basicTax <= b.uptoTax) return b.penalty;
  }
  return brackets[brackets.length - 1]?.penalty ?? 50_000;
}

export interface PenaltyOptions {
  /** Date the taxpayer settles. Defaults to today. */
  paymentDate?: Date;
  /**
   * Apply EOPT (RR 6-2024) reduction: surcharge 25→10%, interest 12→6% p.a.,
   * compromise halved. Defaults to true because every user of this app qualifies
   * as Micro (gross < ₱3M under the 8% regime). Pass false only for taxpayers
   * outside the Micro/Small classification.
   */
  isMicroSmall?: boolean;
  /**
   * Override the penalty constants (rates, compromise brackets, no-payment
   * compromise) — e.g. the *effective* values from a synced BIR rules document.
   * Omitted → bundled constants, identical to before.
   */
  rules?: PenaltyRules;
}

/**
 * Compute estimated penalties for a late-filed (or about-to-be-late) return.
 * @param basicTax Tax due on the return, in PHP. If 0 (no-payment return), surcharge
 *                 and interest are zero, but a compromise penalty for late filing
 *                 still typically applies (₱500 minimum under EOPT, else ₱1,000).
 * @param dueDate  Statutory due date (use the rolled business day if you prefer).
 * @param optsOrPaymentDate Either a PenaltyOptions object or a paymentDate (back-compat).
 */
export function estimatePenalty(
  basicTax: number,
  dueDate: Date,
  optsOrPaymentDate: PenaltyOptions | Date = {}
): PenaltyEstimate {
  const opts: PenaltyOptions =
    optsOrPaymentDate instanceof Date
      ? { paymentDate: optsOrPaymentDate }
      : optsOrPaymentDate;
  const paymentDate = opts.paymentDate ?? new Date();
  const isMicroSmall = opts.isMicroSmall ?? true;
  const R = opts.rules ?? BUNDLED_RULES.penalties;

  const surchargeRate = isMicroSmall ? R.surchargeRateEoptMicro : R.surchargeRate;
  const interestRate = isMicroSmall ? R.annualInterestRateEoptMicro : R.annualInterestRate;
  const compromiseDivisor = isMicroSmall ? 2 : 1;

  const due = stripTime(dueDate);
  const pay = stripTime(paymentDate);
  const daysLate = Math.max(
    0,
    Math.round((pay.getTime() - due.getTime()) / (1000 * 60 * 60 * 24))
  );

  const notes: string[] = [];

  if (daysLate === 0) {
    return {
      basicTax,
      surcharge: 0,
      interest: 0,
      compromise: 0,
      totalDue: basicTax,
      daysLate: 0,
      notes: ["Filing on or before the due date — no penalties."],
      isMicroSmall,
    };
  }

  let surcharge = 0;
  let interest = 0;
  let compromise = 0;

  if (basicTax > 0) {
    surcharge = round2(basicTax * surchargeRate);
    interest = round2(basicTax * interestRate * (daysLate / 365));
    compromise = round2(compromiseFor(basicTax, R.compromiseBrackets) / compromiseDivisor);
    const basicTaxLabel = Math.round(basicTax).toLocaleString("en-PH", { maximumFractionDigits: 0 });
    notes.push(
      `Surcharge: ${(surchargeRate * 100).toFixed(0)}% of ₱${basicTaxLabel} per NIRC §248(A)` +
      (isMicroSmall ? " (reduced under EOPT / RR 6-2024 for Micro/Small taxpayers)." : ".")
    );
    notes.push(
      `Interest: ${(interestRate * 100).toFixed(0)}% p.a. × ${daysLate} days / 365 on basic tax per NIRC §249` +
      (isMicroSmall ? " (50% reduced under EOPT / RR 6-2024)." : ".")
    );
    notes.push(
      `Compromise penalty: per RMO 7-2015 Annex A, basic tax ₱${basicTaxLabel} bracket` +
      (isMicroSmall ? " (50% reduced under EOPT / RR 6-2024)." : ".")
    );
  } else {
    // No-payment return filed late — surcharge/interest are 0, but compromise applies.
    compromise = isMicroSmall ? R.noPaymentCompromiseEoptMicro : R.noPaymentCompromise;
    notes.push(
      isMicroSmall
        ? "No-payment return: no surcharge or interest; ₱500 compromise penalty (EOPT-reduced)."
        : "No-payment return: no surcharge or interest; ₱1,000 compromise penalty for late filing of a return."
    );
  }

  const totalDue = round2(basicTax + surcharge + interest + compromise);

  return {
    basicTax,
    surcharge,
    interest,
    compromise,
    totalDue,
    daysLate,
    notes,
    isMicroSmall,
  };
}

function stripTime(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
