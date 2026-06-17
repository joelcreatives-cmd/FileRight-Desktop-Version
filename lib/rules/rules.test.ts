/**
 * Tests for the BIR rules registry.
 * Run: npx tsx lib/rules/rules.test.ts
 *
 * The most important assertions prove the registry is BEHAVIOR-PRESERVING: the
 * bundled values equal the figures previously hardcoded across the codebase, so
 * the tax math is provably unchanged by this refactor.
 */
import { parseRulesDoc } from "./schema.js";
import { BUNDLED_RULES } from "./bundled.js";
import {
  assessStaleness,
  REVIEW_SOON_DAYS,
  STALE_DAYS,
  VERY_STALE_DAYS,
} from "./staleness.js";
import {
  EIGHT_PCT_RATE,
  ANNUAL_DEDUCTION_PHP,
  VAT_THRESHOLD_PHP,
  computeEightPercentOnYtd,
} from "../tax/eight-percent.js";
import {
  SURCHARGE_RATE,
  SURCHARGE_RATE_EOPT_MICRO,
  ANNUAL_INTEREST_RATE,
  ANNUAL_INTEREST_RATE_EOPT_MICRO,
  estimatePenalty,
} from "../bir/penalties.js";
import { isPhHoliday } from "../bir/deadlines.js";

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
function eq(label: string, actual: unknown, expected: unknown) {
  ok(label, actual === expected, `expected ${String(expected)}, got ${String(actual)}`);
}

console.log("\nBundled rules validate against the schema:");
const parsed = parseRulesDoc(BUNDLED_RULES);
ok("BUNDLED_RULES parses", parsed.ok, parsed.ok ? "" : parsed.error);
ok("garbage is rejected", parseRulesDoc({}).ok === false);
ok("schemaVersion is 1", BUNDLED_RULES.schemaVersion === 1);

console.log("\nBundled values equal the legacy hardcoded figures (behavior-preserving):");
eq("8% rate", BUNDLED_RULES.tax.eightPctRate, 0.08);
eq("₱250k allowance", BUNDLED_RULES.tax.annualDeductionPHP, 250_000);
eq("₱3M VAT ceiling", BUNDLED_RULES.tax.vatThresholdPHP, 3_000_000);
eq("VAT watch 2.5M", BUNDLED_RULES.tax.vatWatchPHP, 2_500_000);
eq("VAT urgent 2.85M", BUNDLED_RULES.tax.vatUrgentPHP, 2_850_000);
eq("surcharge 25%", BUNDLED_RULES.penalties.surchargeRate, 0.25);
eq("surcharge EOPT 10%", BUNDLED_RULES.penalties.surchargeRateEoptMicro, 0.1);
eq("interest 12%", BUNDLED_RULES.penalties.annualInterestRate, 0.12);
eq("interest EOPT 6%", BUNDLED_RULES.penalties.annualInterestRateEoptMicro, 0.06);
eq("no-payment compromise 1,000", BUNDLED_RULES.penalties.noPaymentCompromise, 1_000);
eq("no-payment compromise EOPT 500", BUNDLED_RULES.penalties.noPaymentCompromiseEoptMicro, 500);

console.log("\nCompromise brackets match RMO 7-2015 Annex A:");
const b = BUNDLED_RULES.penalties.compromiseBrackets;
eq("first band ≤5k → 1,000", b[0].penalty, 1_000);
eq("≤20k band → 5,000", b.find((x) => x.uptoTax === 20_000)?.penalty, 5_000);
eq("top band → 50,000", b[b.length - 1].penalty, 50_000);

console.log("\nCompute modules now source their constants from the registry (single source of truth):");
eq("EIGHT_PCT_RATE", EIGHT_PCT_RATE, BUNDLED_RULES.tax.eightPctRate);
eq("ANNUAL_DEDUCTION_PHP", ANNUAL_DEDUCTION_PHP, BUNDLED_RULES.tax.annualDeductionPHP);
eq("VAT_THRESHOLD_PHP", VAT_THRESHOLD_PHP, BUNDLED_RULES.tax.vatThresholdPHP);
eq("SURCHARGE_RATE", SURCHARGE_RATE, BUNDLED_RULES.penalties.surchargeRate);
eq("SURCHARGE_RATE_EOPT_MICRO", SURCHARGE_RATE_EOPT_MICRO, BUNDLED_RULES.penalties.surchargeRateEoptMicro);
eq("ANNUAL_INTEREST_RATE", ANNUAL_INTEREST_RATE, BUNDLED_RULES.penalties.annualInterestRate);
eq("ANNUAL_INTEREST_RATE_EOPT_MICRO", ANNUAL_INTEREST_RATE_EOPT_MICRO, BUNDLED_RULES.penalties.annualInterestRateEoptMicro);

console.log("\nHoliday calendar coverage (2025–2029):");
for (const y of ["2025", "2026", "2027", "2028", "2029"]) {
  ok(`${y} present`, `${y}-01-01` in BUNDLED_RULES.holidays);
}
eq("2026-04-03 is Good Friday", BUNDLED_RULES.holidays["2026-04-03"], "Good Friday");
ok("isPhHoliday(2026-04-03) true (bundled default)", isPhHoliday(new Date(Date.UTC(2026, 3, 3))));
ok("isPhHoliday(2026-04-06) false", !isPhHoliday(new Date(Date.UTC(2026, 3, 6))));

console.log("\nOverride params actually change computation (so synced rules take effect):");
eq("default 8% on 300k → 4,000", computeEightPercentOnYtd(300_000), 4_000);
eq("rate override 10% on 300k → 5,000", computeEightPercentOnYtd(300_000, false, { rate: 0.1 }), 5_000);
eq("deduction override 0 on 300k → 24,000", computeEightPercentOnYtd(300_000, false, { deduction: 0 }), 24_000);

const dueDate = new Date(Date.UTC(2026, 3, 15));
const payDate = new Date(Date.UTC(2026, 4, 9));
const def = estimatePenalty(10_000, dueDate, { paymentDate: payDate, isMicroSmall: false });
eq("default surcharge 25% of 10k → 2,500", def.surcharge, 2_500);
const overridden = estimatePenalty(10_000, dueDate, {
  paymentDate: payDate,
  isMicroSmall: false,
  rules: { ...BUNDLED_RULES.penalties, surchargeRate: 0.5 },
});
eq("override surcharge 50% of 10k → 5,000", overridden.surcharge, 5_000);

console.log("\nStaleness assessment (fixed reviewedDate 2025-01-01):");
const rev = "2025-01-01";
const at = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
eq("9 days → fresh", assessStaleness(rev, at("2025-01-10")).level, "fresh");
eq(`${REVIEW_SOON_DAYS}d boundary → review-soon`, assessStaleness(rev, at("2025-10-01")).level, "review-soon");
eq(`${STALE_DAYS}d+ → stale`, assessStaleness(rev, at("2026-01-05")).level, "stale");
eq(`${VERY_STALE_DAYS}d+ → very-stale`, assessStaleness(rev, at("2026-07-10")).level, "very-stale");
eq("fresh severity is ok", assessStaleness(rev, at("2025-01-10")).severity, "ok");
eq("review-soon severity is info", assessStaleness(rev, at("2025-10-01")).severity, "info");
eq("stale severity is warning", assessStaleness(rev, at("2026-01-05")).severity, "warning");

console.log(`\n=== ${passed} passed, ${failed} failed ===\n`);
process.exit(failed === 0 ? 0 : 1);
