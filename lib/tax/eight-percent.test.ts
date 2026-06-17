/**
 * Tests for the 8% tax engine.
 * Run with: npx tsx lib/tax/eight-percent.test.ts
 */

import {
  computeEightPercentOnYtd,
  computeQuarterly,
  projectQuarterTax,
  ANNUAL_DEDUCTION_PHP,
} from "./eight-percent.js";
import { bucketCwtByQuarter } from "./cwt-buckets.js";

let passed = 0;
let failed = 0;

function eq(label: string, actual: number, expected: number, tol = 0.01) {
  const ok = Math.abs(actual - expected) < tol;
  if (ok) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label} — expected ${expected}, got ${actual}`);
  }
}

function bool(label: string, actual: boolean, expected: boolean) {
  const ok = actual === expected;
  if (ok) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label} — expected ${expected}, got ${actual}`);
  }
}

console.log("\nBasic 8% computation:");
eq("YTD = 0 → 0", computeEightPercentOnYtd(0), 0);
eq("YTD = 250,000 → 0", computeEightPercentOnYtd(ANNUAL_DEDUCTION_PHP), 0);
eq("YTD = 250,001 → 0.08", computeEightPercentOnYtd(250_001), 0.08);
eq("YTD = 300,000 → 4,000", computeEightPercentOnYtd(300_000), 4000);
eq("YTD = 1,250,000 → 80,000", computeEightPercentOnYtd(1_250_000), 80000);

console.log("\nReal TY 2025 numbers (sample taxpayer from bookkeeper PDFs):");
const ty2025 = computeQuarterly({ q1: 0, q2: 0, q3: 0, q4: 419_635.69 });
eq("annualGross", ty2025.annualGross, 419635.69);
eq("taxableBase", ty2025.taxableBase, 169635.69);
eq("annual taxDue (must = ₱13,570.86)", ty2025.taxDue, 13570.86);
bool("vatExposure (419k < 3M)", ty2025.vatExposure, false);
eq("Q1 payable", ty2025.quarterly[0].taxPayable, 0);
eq("Q2 payable", ty2025.quarterly[1].taxPayable, 0);
eq("Q3 payable (no Q3 income in sample)", ty2025.quarterly[2].taxPayable, 0);
eq("Q4/annual reconciliation", ty2025.quarterly[3].taxPayable, 13570.86);

console.log("\nQuarterly cumulation example (₱300k Q1 then ₱200k Q2):");
const q1q2 = computeQuarterly({ q1: 300_000, q2: 200_000, q3: 0, q4: 0 });
eq("Q1 payable = (300k − 250k) × 8% = 4,000", q1q2.quarterly[0].taxPayable, 4000);
eq("Q2 payable = (500k − 250k) × 8% − 4,000 = 16,000", q1q2.quarterly[1].taxPayable, 16000);
eq("Q3 payable = 0", q1q2.quarterly[2].taxPayable, 0);
eq("Q4 payable = 0", q1q2.quarterly[3].taxPayable, 0);

console.log("\nThe 250k allowance is YTD, not per-quarter:");
const small = computeQuarterly({ q1: 100_000, q2: 100_000, q3: 100_000, q4: 100_000 });
eq("annual gross = 400k → tax = (400k − 250k) × 8% = 12,000", small.taxDue, 12000);
eq("Q1 payable (Q1 ytd = 100k < 250k)", small.quarterly[0].taxPayable, 0);
eq("Q2 payable (Q2 ytd = 200k < 250k)", small.quarterly[1].taxPayable, 0);
eq("Q3 payable (Q3 ytd = 300k → ytd tax 4,000)", small.quarterly[2].taxPayable, 4000);
eq("Q4 payable (Q4 ytd = 400k → ytd tax 12,000 − 4,000)", small.quarterly[3].taxPayable, 8000);

console.log("\nVAT-threshold guard:");
const overThreshold = computeQuarterly({ q1: 800_000, q2: 800_000, q3: 800_000, q4: 800_000 });
eq("annual gross = 3.2M", overThreshold.annualGross, 3_200_000);
bool("vatExposure (3.2M > 3M)", overThreshold.vatExposure, true);

console.log("\nReceive-payment projection wizard:");
const proj = projectQuarterTax({
  ytdGrossBeforeQuarter: 200_000,
  receiptsThisQuarter: 300_000,
  priorPaidThisYear: 0,
});
eq("YTD tax (500k → 20,000)", proj.ytdTax, 20000);
eq("This quarter (no prior paid → 20,000)", proj.quarterTax, 20000);

console.log("\nMixed-income earner (no ₱250k deduction per RR 8-2018):");
eq("YTD 100k → 8,000 (8% × 100k from peso 1)",
   computeEightPercentOnYtd(100_000, true), 8000);
eq("YTD 250k → 20,000 (no deduction)",
   computeEightPercentOnYtd(250_000, true), 20000);
const mixed = computeQuarterly(
  { q1: 100_000, q2: 100_000, q3: 100_000, q4: 100_000 },
  { mixedIncome: true }
);
eq("Mixed: annual 400k → tax = 400k × 8% = 32,000", mixed.taxDue, 32000);
eq("Mixed: taxableBase = full gross", mixed.taxableBase, 400_000);
eq("Mixed: Q1 payable = 100k × 8% = 8,000", mixed.quarterly[0].taxPayable, 8000);
eq("Mixed: Q2 payable = 8,000", mixed.quarterly[1].taxPayable, 8000);
eq("Mixed: Q3 payable = 8,000", mixed.quarterly[2].taxPayable, 8000);
eq("Mixed: Q4 payable = 8,000", mixed.quarterly[3].taxPayable, 8000);

console.log("\nCWT (2307) credit reduces quarterly payable:");
// Annual gross 1,250k, annual tax = (1,250k - 250k) × 8% = 80,000.
// 10% CWT on every peso of gross = 125,000 withheld YTD.
// User has overpaid → refundable = 125,000 - 80,000 = 45,000.
const cwtFull = computeQuarterly(
  { q1: 500_000, q2: 500_000, q3: 250_000, q4: 0 },
  { cwt: { q1: 50_000, q2: 50_000, q3: 25_000, q4: 0 } }
);
eq("Full CWT: annual gross = 1.25M", cwtFull.annualGross, 1_250_000);
eq("Full CWT: annual tax due = 80,000", cwtFull.taxDue, 80_000);
eq("Full CWT: totalCwt = 125,000", cwtFull.totalCwt, 125_000);
// Q1 ytd tax = (500k - 250k) × 8% = 20,000. CWT YTD = 50,000 → payable = 0.
eq("Q1 payable = 0 (CWT covers it)", cwtFull.quarterly[0].taxPayable, 0);
// Q2 ytd tax = (1M - 250k) × 8% = 60,000. CWT YTD = 100,000 → payable = 0.
eq("Q2 payable = 0 (CWT still covers)", cwtFull.quarterly[1].taxPayable, 0);
// Q3 ytd tax = 80,000. CWT YTD = 125,000 → payable = 0.
eq("Q3 payable = 0 (over-withheld)", cwtFull.quarterly[2].taxPayable, 0);
eq("Q4 payable = 0 (annual refund situation)", cwtFull.quarterly[3].taxPayable, 0);
eq("Refundable amount = 45,000", cwtFull.refundable, 45_000);

// Partial CWT: 5% withholding on 1.25M gross = 62,500. Tax 80,000.
// Net payable across year = 80,000 - 62,500 = 17,500.
const cwtPartial = computeQuarterly(
  { q1: 500_000, q2: 500_000, q3: 250_000, q4: 0 },
  { cwt: { q1: 25_000, q2: 25_000, q3: 12_500, q4: 0 } }
);
eq("Partial CWT: Q1 payable = max(0, 20,000 - 25,000) = 0", cwtPartial.quarterly[0].taxPayable, 0);
// Q2 ytd tax 60,000, ytd CWT 50,000, prior payable 0 → 60,000 - 50,000 - 0 = 10,000
eq("Partial CWT: Q2 payable = 10,000", cwtPartial.quarterly[1].taxPayable, 10_000);
// Q3 ytd tax 80,000, ytd CWT 62,500, prior payable 10,000 → 80,000 - 62,500 - 10,000 = 7,500
eq("Partial CWT: Q3 payable = 7,500", cwtPartial.quarterly[2].taxPayable, 7_500);
eq("Partial CWT: total cumulative payable + CWT = annual tax",
   cwtPartial.quarterly[0].taxPayable + cwtPartial.quarterly[1].taxPayable +
   cwtPartial.quarterly[2].taxPayable + cwtPartial.quarterly[3].taxPayable + cwtPartial.totalCwt,
   80_000);

console.log("\nCWT quarterly bucketing (prorata for cross-quarter periods):");
// Single-quarter cert: lands entirely in Q1
const singleQ1 = bucketCwtByQuarter(
  [{
    periodFrom: new Date(Date.UTC(2025, 0, 1)),
    periodTo: new Date(Date.UTC(2025, 2, 31)),
    taxWithheldPHP: 1000,
  }],
  2025
);
eq("Single-Q1 cert: Q1 = 1000", singleQ1[0], 1000);
eq("Single-Q1 cert: Q2 = 0", singleQ1[1], 0);

// Two-quarter cert: Feb 1 – May 31 (~30/120 days in Jan-Mar, ~90/120 days in Apr-Jun)
// Actually Feb 1–Mar 31 = 59 days, Apr 1–May 31 = 61 days, total = 120 days
// Q1 share = 59/120 = 49.17%, Q2 share = 61/120 = 50.83%
const span = bucketCwtByQuarter(
  [{
    periodFrom: new Date(Date.UTC(2025, 1, 1)),  // Feb 1
    periodTo: new Date(Date.UTC(2025, 4, 31)),    // May 31
    taxWithheldPHP: 1200,
  }],
  2025
);
eq("Span Feb-May: Q1 share ≈ 590", span[0], 590, 1);   // 1200 × 59/120 = 590
eq("Span Feb-May: Q2 share ≈ 610", span[1], 610, 1);   // 1200 × 61/120 = 610
eq("Span Feb-May: Q3 = 0", span[2], 0);
eq("Span Feb-May: total preserved", span[0] + span[1], 1200, 0.5);

// Cross-year cert: only the in-year portion counts
const crossYear = bucketCwtByQuarter(
  [{
    periodFrom: new Date(Date.UTC(2024, 11, 1)),  // Dec 1, 2024
    periodTo: new Date(Date.UTC(2025, 0, 31)),     // Jan 31, 2025
    taxWithheldPHP: 620,
  }],
  2025
);
// Dec 1 – Jan 31 = 62 days total. Jan 1 – Jan 31 = 31 days. Share = 31/62 = 50%.
eq("Cross-year cert: Q1 2025 share = 310", crossYear[0], 310, 0.5);
eq("Cross-year cert: Q4 (out-of-year days ignored) = 0", crossYear[3], 0);

console.log(`\n=== ${passed} passed, ${failed} failed ===\n`);
process.exit(failed === 0 ? 0 : 1);
