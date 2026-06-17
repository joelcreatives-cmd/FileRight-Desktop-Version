/**
 * 8% Income Tax Engine — NIRC §24(A)(2)(b) as amended by TRAIN.
 *
 * Rule (self-employed individual, gross ≤ ₱3M, elected 8%):
 *   Annual tax = max(0, (annual_gross_receipts − 250,000)) × 0.08
 *
 * The ₱250,000 deduction is once per taxable year (not per quarter), in lieu of
 * the personal exemption and graduated table. Non-cumulative across years.
 *
 * Quarterly mechanics (1701Q):
 *   YTD_tax_due_at_quarter = max(0, (YTD_gross_at_quarter − 250,000)) × 0.08
 *   Quarter_tax_payable    = YTD_tax_due_at_quarter − sum_of_prior_quarter_payments − CWT_YTD
 *
 * Mixed-income earners (with both compensation and self-employment income) who
 * elect 8% on the self-employment portion do NOT get the ₱250,000 deduction —
 * it is absorbed by the graduated rates applied to compensation (RR 8-2018).
 * Tax = 8% × gross from peso 1. Pass `mixedIncome: true` to enable this branch.
 *
 * CWT (BIR Form 2307): the taxpayer can credit Creditable Withholding Tax that
 * payors already remitted to BIR against the quarterly tax due, before computing
 * the payable amount. CWT is YTD-cumulative just like tax due.
 *
 * If gross exceeds ₱3M during the year, the taxpayer ceases to qualify for 8%
 * and reverts to graduated rates from that quarter onward (with VAT registration
 * also required). This module exposes a guard for that.
 */

import { BUNDLED_RULES } from "../rules/bundled";

// Sourced from the bundled BIR rules registry (single source of truth). The
// values are identical to the figures previously hardcoded here; the registry
// just centralizes them so updates live in one vetted place. See lib/rules/.
export const EIGHT_PCT_RATE = BUNDLED_RULES.tax.eightPctRate;
export const ANNUAL_DEDUCTION_PHP = BUNDLED_RULES.tax.annualDeductionPHP;
export const VAT_THRESHOLD_PHP = BUNDLED_RULES.tax.vatThresholdPHP;

export type Quarter = 1 | 2 | 3 | 4;

export interface QuarterReceipts {
  q1: number;
  q2: number;
  q3: number;
  q4: number;
}

export interface QuarterTaxResult {
  quarter: Quarter;
  ytdGross: number;
  ytdTaxDue: number;     // total annual tax computed against YTD gross
  priorPaid: number;     // sum of prior quarters' tax payable
  ytdCwt: number;        // YTD creditable withholding tax (2307s)
  taxPayable: number;    // what is due for THIS 1701Q (after CWT + prior payments)
}

export interface AnnualTaxResult {
  annualGross: number;
  taxableBase: number;   // annualGross - 250k (mixed-income: full annualGross), floored at 0
  taxDue: number;        // taxableBase * 8%
  vatExposure: boolean;  // true if annualGross > 3M (loses 8% eligibility)
  totalCwt: number;      // total CWT credited across the year
  refundable: number;    // > 0 if cumulative CWT + payments > annual tax due
  quarterly: [QuarterTaxResult, QuarterTaxResult, QuarterTaxResult, QuarterTaxResult];
}

export interface ComputeOptions {
  /**
   * Mixed-income earner electing 8% only on self-employment income.
   * When true, the ₱250,000 deduction is NOT applied (RR 8-2018) and tax = 8% × gross.
   */
  mixedIncome?: boolean;
  /**
   * Per-quarter creditable withholding tax (2307s applied that quarter, not YTD).
   * If omitted, defaults to 0 for all quarters.
   */
  cwt?: QuarterReceipts;
}

/**
 * Optional override of the 8% rate / allowance.
 *
 * Policy — what syncs vs. what's bundled (see lib/rules/):
 *   - The Philippine *holiday calendar* IS threaded from the effective (bundled
 *     or synced) rules so deadline rolls update without an app release. Server
 *     callers use `incomeTaxDeadlines` from `lib/rules/deadlines-server`.
 *   - The *core 8% rate and ₱250k allowance* stay bundled-canonical for
 *     everything the user actually files on — the dashboard KPIs, the 1701Q /
 *     1701A wizards, and the eBIRForms field guide all call the functions below
 *     WITHOUT a `TaxConstants` override. These values are statutory
 *     (NIRC §24(A)(2)(b) / TRAIN) and are wired into the BIR form structure the
 *     app encodes — the eBIRForms guide literally instructs "Tax Rate 8%" and
 *     "₱250,000 Allowance". A change here reshapes the forms themselves, so it
 *     warrants an app update + new tests, not a silent JSON sync.
 *   - `TaxConstants` therefore exists for advisory/estimation surfaces only
 *     (the CPA advisor in `lib/advisor/checks.ts`, which already holds the
 *     effective doc for VAT thresholds + penalty rates). Since the core
 *     constants aren't expected to change via sync, that path matches bundled.
 */
export interface TaxConstants {
  rate?: number;
  deduction?: number;
}

/**
 * Compute the 8% tax due against a YTD gross figure.
 * - For purely self-employed (mixedIncome=false): apply ₱250k deduction.
 * - For mixed-income earners: no deduction, tax = 8% × gross from peso 1.
 *
 * `k` lets a server caller (e.g. the advisor) pass the *effective* rate/allowance
 * from a synced rules document. Omitted → bundled constants, identical to before.
 */
export function computeEightPercentOnYtd(
  ytdGross: number,
  mixedIncome = false,
  k: TaxConstants = {},
): number {
  const rate = k.rate ?? EIGHT_PCT_RATE;
  const deduction = k.deduction ?? ANNUAL_DEDUCTION_PHP;
  if (!Number.isFinite(ytdGross) || ytdGross <= 0) return 0;
  if (mixedIncome) return round2(ytdGross * rate);
  if (ytdGross <= deduction) return 0;
  return round2((ytdGross - deduction) * rate);
}

/**
 * Compute the per-quarter tax payable given quarterly receipts.
 * The ₱250k allowance is applied once cumulatively (against YTD) for purely
 * self-employed taxpayers, and NOT applied for mixed-income earners.
 *
 * CWT is YTD-cumulative: each quarter subtracts (ytd_cwt − prior_cwt_already_credited).
 */
export function computeQuarterly(
  receipts: QuarterReceipts,
  opts: ComputeOptions = {}
): AnnualTaxResult {
  const mixedIncome = opts.mixedIncome ?? false;
  const cwt: QuarterReceipts = opts.cwt ?? { q1: 0, q2: 0, q3: 0, q4: 0 };

  const q1Ytd = receipts.q1;
  const q2Ytd = q1Ytd + receipts.q2;
  const q3Ytd = q2Ytd + receipts.q3;
  const q4Ytd = q3Ytd + receipts.q4;

  const q1CwtYtd = cwt.q1;
  const q2CwtYtd = q1CwtYtd + cwt.q2;
  const q3CwtYtd = q2CwtYtd + cwt.q3;
  const q4CwtYtd = q3CwtYtd + cwt.q4;

  const q1YtdTax = computeEightPercentOnYtd(q1Ytd, mixedIncome);
  const q2YtdTax = computeEightPercentOnYtd(q2Ytd, mixedIncome);
  const q3YtdTax = computeEightPercentOnYtd(q3Ytd, mixedIncome);
  const q4YtdTax = computeEightPercentOnYtd(q4Ytd, mixedIncome);

  // Each quarter pays the delta between its YTD tax and the prior YTD tax,
  // minus the delta of CWT credits over the quarter.
  const q1Payable = round2(Math.max(0, q1YtdTax - q1CwtYtd));
  const q2Payable = round2(Math.max(0, q2YtdTax - q2CwtYtd - q1Payable));
  const q3Payable = round2(Math.max(0, q3YtdTax - q3CwtYtd - q1Payable - q2Payable));
  const q4Annual  = round2(Math.max(0, q4YtdTax - q4CwtYtd - q1Payable - q2Payable - q3Payable));

  const annualGross = q4Ytd;
  const annualTotalPaid = q1Payable + q2Payable + q3Payable + q4Annual + q4CwtYtd;
  const refundable = round2(Math.max(0, annualTotalPaid - q4YtdTax));

  return {
    annualGross,
    taxableBase: mixedIncome ? annualGross : Math.max(0, annualGross - ANNUAL_DEDUCTION_PHP),
    taxDue: q4YtdTax,
    vatExposure: annualGross > VAT_THRESHOLD_PHP,
    totalCwt: q4CwtYtd,
    refundable,
    quarterly: [
      { quarter: 1, ytdGross: q1Ytd, ytdTaxDue: q1YtdTax, priorPaid: 0, ytdCwt: q1CwtYtd, taxPayable: q1Payable },
      { quarter: 2, ytdGross: q2Ytd, ytdTaxDue: q2YtdTax, priorPaid: q1Payable, ytdCwt: q2CwtYtd, taxPayable: q2Payable },
      { quarter: 3, ytdGross: q3Ytd, ytdTaxDue: q3YtdTax, priorPaid: round2(q1Payable + q2Payable), ytdCwt: q3CwtYtd, taxPayable: q3Payable },
      // Q4 here represents the *annual* reconciling tax (paid via 1701A), not a 1701Q.
      { quarter: 4, ytdGross: q4Ytd, ytdTaxDue: q4YtdTax, priorPaid: round2(q1Payable + q2Payable + q3Payable), ytdCwt: q4CwtYtd, taxPayable: q4Annual },
    ],
  };
}

/**
 * Pre-quarter projection: given partial-period gross + remaining-period estimate,
 * compute incremental tax. Used by the "receive-payment" wizard.
 */
export function projectQuarterTax(opts: {
  ytdGrossBeforeQuarter: number;
  receiptsThisQuarter: number;
  priorPaidThisYear: number;
  ytdCwtThisYear?: number;
  mixedIncome?: boolean;
}): { ytdTax: number; quarterTax: number } {
  const ytdGross = opts.ytdGrossBeforeQuarter + opts.receiptsThisQuarter;
  const ytdTax = computeEightPercentOnYtd(ytdGross, opts.mixedIncome ?? false);
  const quarterTax = round2(Math.max(0, ytdTax - opts.priorPaidThisYear - (opts.ytdCwtThisYear ?? 0)));
  return { ytdTax, quarterTax };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
