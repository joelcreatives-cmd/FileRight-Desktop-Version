/**
 * Tests for deadline + penalty modules.
 * Run: npx tsx lib/bir/bir.test.ts
 */

import {
  generateIncomeTaxDeadlines,
  classifyDeadline,
  rollToBusinessDay,
  isWeekend,
  isPhHoliday,
} from "./deadlines.js";
import { estimatePenalty } from "./penalties.js";

let passed = 0;
let failed = 0;

function ok(label: string, cond: boolean, detail?: string) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}${detail ? " — " + detail : ""}`);
  }
}

function approx(label: string, actual: number, expected: number, tol: number) {
  ok(label, Math.abs(actual - expected) <= tol, `got ${actual}, expected ~${expected}`);
}

console.log("\nDeadline generation for TY 2025:");
const ty25 = generateIncomeTaxDeadlines(2025);
ok("4 deadlines per TY", ty25.length === 4);
ok("Q1 due May 15, 2025", ty25[0].statutoryDate.toISOString().startsWith("2025-05-15"));
ok("Q2 due Aug 15, 2025", ty25[1].statutoryDate.toISOString().startsWith("2025-08-15"));
ok("Q3 due Nov 15, 2025", ty25[2].statutoryDate.toISOString().startsWith("2025-11-15"));
ok("1701A due Apr 15, 2026 (next year)", ty25[3].statutoryDate.toISOString().startsWith("2026-04-15"));
ok("Q1 form is 1701Q", ty25[0].form === "1701Q");
ok("1701A form is 1701A", ty25[3].form === "1701A");

console.log("\nWeekend / holiday roll:");
// May 15, 2025 is a Thursday — no roll needed.
const thu = new Date(Date.UTC(2025, 4, 15));
ok("May 15 2025 is not a weekend", !isWeekend(thu));
ok("May 15 2025 is not a PH holiday", !isPhHoliday(thu));
ok("May 15 2025 rolls to itself", rollToBusinessDay(thu).toISOString() === thu.toISOString());

// Aug 15, 2025 is a Friday — no roll.
const aug = new Date(Date.UTC(2025, 7, 15));
ok("Aug 15 2025 is not weekend/holiday", !isWeekend(aug) && !isPhHoliday(aug));

// Aug 15, 2026 is a Saturday — must roll forward.
const aug26 = new Date(Date.UTC(2026, 7, 15));
ok("Aug 15 2026 is Saturday", isWeekend(aug26));
const rolled = rollToBusinessDay(aug26);
ok("rolls to Mon Aug 17 2026", rolled.toISOString().startsWith("2026-08-17"));

console.log("\nDeadline classification (today = 2026-05-09):");
const today = new Date(Date.UTC(2026, 4, 9));
const ty26 = generateIncomeTaxDeadlines(2026);
const q1Class = classifyDeadline(ty26[0], today);
ok("Q1 2026 (May 15) is 6 days away → T_14 bucket", q1Class.bucket === "T_14");
ok("Q1 2026 daysUntil = 6", q1Class.daysUntil === 6);

const overdue1701A = classifyDeadline(ty25[3], today);
ok("1701A 2025 (Apr 15 2026) is overdue", overdue1701A.bucket === "OVERDUE");
ok("1701A overdue by ~24 days", overdue1701A.daysUntil <= -20 && overdue1701A.daysUntil >= -30);

console.log("\nPenalty estimation — sample overdue TY 2025 1701A (₱13,570.86, 24 days late):");
const dueApr15 = new Date(Date.UTC(2026, 3, 15));
const todayMay9 = new Date(Date.UTC(2026, 4, 9));

console.log("  (non-Micro / pre-EOPT rates)");
const estimate = estimatePenalty(13_570.86, dueApr15, { paymentDate: todayMay9, isMicroSmall: false });
ok("days late = 24", estimate.daysLate === 24);
ok("basic tax preserved", estimate.basicTax === 13570.86);
approx("surcharge = 25% × 13,570.86 ≈ ₱3,392.72", estimate.surcharge, 3392.72, 0.05);
// Interest: 13570.86 × 12% × 24/365 ≈ ₱107.13
approx("interest ≈ ₱107", estimate.interest, 107.13, 1);
ok("compromise = ₱5,000 (₱13,570 falls in ≤ ₱20k bracket)", estimate.compromise === 5_000);
// Total ~ 13570.86 + 3392.72 + 107.13 + 5000 ≈ 22,070
approx("total due ≈ ₱22,070", estimate.totalDue, 22_070, 5);

console.log("  (EOPT-reduced for Micro taxpayer, default — RR 6-2024)");
const micro = estimatePenalty(13_570.86, dueApr15, todayMay9);
ok("micro flag default true", micro.isMicroSmall === true);
// Surcharge 10%: 13570.86 × 0.10 = ₱1,357.09
approx("surcharge = 10% × 13,570.86 ≈ ₱1,357.09", micro.surcharge, 1357.09, 0.05);
// Interest 6% p.a.: 13570.86 × 0.06 × 24/365 ≈ ₱53.57
approx("interest ≈ ₱53.57", micro.interest, 53.57, 0.5);
ok("compromise = ₱2,500 (₱5,000 halved)", micro.compromise === 2_500);
// Total ~ 13570.86 + 1357.09 + 53.57 + 2500 ≈ 17,481
approx("total due ≈ ₱17,481", micro.totalDue, 17_481, 5);

console.log("\nNo-payment late return:");
console.log("  (non-Micro)");
const noPmt = estimatePenalty(0, dueApr15, { paymentDate: todayMay9, isMicroSmall: false });
ok("no surcharge", noPmt.surcharge === 0);
ok("no interest", noPmt.interest === 0);
ok("compromise = ₱1,000", noPmt.compromise === 1_000);

console.log("  (Micro default — RR 6-2024)");
const noPmtMicro = estimatePenalty(0, dueApr15, todayMay9);
ok("no surcharge (micro)", noPmtMicro.surcharge === 0);
ok("no interest (micro)", noPmtMicro.interest === 0);
ok("compromise = ₱500 (EOPT-reduced)", noPmtMicro.compromise === 500);

console.log(`\n=== ${passed} passed, ${failed} failed ===\n`);
process.exit(failed === 0 ? 0 : 1);
