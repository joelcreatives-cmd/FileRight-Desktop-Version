/**
 * Bundled BIR rules — the vetted defaults that ship inside the app.
 *
 * This object is the single source of truth for every BIR value that changes
 * over time. The pure compute modules (tax engine, penalties, deadlines) read
 * their constants from here, and the server overlay (`lib/rules/effective.ts`)
 * layers an optionally-synced curated document on top.
 *
 * IMPORTANT: every value here mirrors the figures previously hardcoded across
 * the codebase. `lib/rules/rules.test.ts` asserts they are unchanged so the tax
 * math is provably identical to before this registry existed.
 *
 * Pure + client/test-safe: a plain typed literal, no zod / fs / server-only.
 * To change a rule, update the value AND bump `version` / `reviewedDate`.
 */
import type { RulesDoc } from "./schema";

/**
 * Philippine national holidays that intersect the quarterly tax cycle, by year.
 * Filing rolls to the next business day when a deadline lands on one of these.
 *
 * Update annually as Malacañang issues proclamations. Movable Islamic holidays
 * (Eid'l Fitr, Eid'l Adha) are approximate until the yearly Proclamation — they
 * rarely fall on a tax deadline, but confirm before relying on them.
 */
const HOLIDAYS: Record<string, string> = {
  // ── 2025 ──────────────────────────────────────────────────────────────────
  "2025-01-01": "New Year's Day",
  "2025-04-09": "Araw ng Kagitingan",
  "2025-04-17": "Maundy Thursday",
  "2025-04-18": "Good Friday",
  "2025-05-01": "Labor Day",
  "2025-06-12": "Independence Day",
  "2025-08-25": "National Heroes Day",
  "2025-11-30": "Bonifacio Day",
  "2025-12-25": "Christmas Day",
  "2025-12-30": "Rizal Day",
  "2025-01-29": "Chinese New Year",
  "2025-04-19": "Black Saturday",
  "2025-08-21": "Ninoy Aquino Day",
  "2025-11-01": "All Saints' Day",
  "2025-11-02": "All Souls' Day",
  "2025-12-08": "Immaculate Conception",
  "2025-12-24": "Christmas Eve",
  "2025-12-31": "New Year's Eve",
  "2025-03-31": "Eid'l Fitr",
  "2025-06-06": "Eid'l Adha",

  // ── 2026 ──────────────────────────────────────────────────────────────────
  "2026-01-01": "New Year's Day",
  "2026-04-02": "Maundy Thursday",
  "2026-04-03": "Good Friday",
  "2026-04-09": "Araw ng Kagitingan",
  "2026-05-01": "Labor Day",
  "2026-06-12": "Independence Day",
  "2026-08-31": "National Heroes Day",
  "2026-11-30": "Bonifacio Day",
  "2026-12-25": "Christmas Day",
  "2026-12-30": "Rizal Day",
  "2026-02-17": "Chinese New Year",
  "2026-04-04": "Black Saturday",
  "2026-08-21": "Ninoy Aquino Day",
  "2026-11-01": "All Saints' Day",
  "2026-11-02": "All Souls' Day",
  "2026-12-08": "Immaculate Conception",
  "2026-12-24": "Christmas Eve",
  "2026-12-31": "New Year's Eve",
  "2026-03-20": "Eid'l Fitr",
  "2026-05-27": "Eid'l Adha",

  // ── 2027 ──────────────────────────────────────────────────────────────────
  "2027-01-01": "New Year's Day",
  "2027-03-25": "Maundy Thursday",
  "2027-03-26": "Good Friday",
  "2027-04-09": "Araw ng Kagitingan",
  "2027-05-01": "Labor Day",
  "2027-06-12": "Independence Day",
  "2027-08-30": "National Heroes Day",
  "2027-11-30": "Bonifacio Day",
  "2027-12-25": "Christmas Day",
  "2027-12-30": "Rizal Day",
  "2027-02-06": "Chinese New Year",
  "2027-03-27": "Black Saturday",
  "2027-08-21": "Ninoy Aquino Day",
  "2027-11-01": "All Saints' Day",
  "2027-11-02": "All Souls' Day",
  "2027-12-08": "Immaculate Conception",
  "2027-12-24": "Christmas Eve",
  "2027-12-31": "New Year's Eve",
  "2027-03-09": "Eid'l Fitr",
  "2027-05-16": "Eid'l Adha",

  // ── 2028 ──────────────────────────────────────────────────────────────────
  // App generates ty+1 deadlines, which reach 2028 (TY2027 1701A is due
  // Apr 15 2028 — a Saturday AND Black Saturday — and rolls to Mon Apr 17).
  "2028-01-01": "New Year's Day",
  "2028-04-09": "Araw ng Kagitingan",
  "2028-04-13": "Maundy Thursday",
  "2028-04-14": "Good Friday",
  "2028-05-01": "Labor Day",
  "2028-06-12": "Independence Day",
  "2028-08-28": "National Heroes Day",
  "2028-11-30": "Bonifacio Day",
  "2028-12-25": "Christmas Day",
  "2028-12-30": "Rizal Day",
  "2028-01-26": "Chinese New Year",
  "2028-04-15": "Black Saturday",
  "2028-08-21": "Ninoy Aquino Day",
  "2028-11-01": "All Saints' Day",
  "2028-11-02": "All Souls' Day",
  "2028-12-08": "Immaculate Conception",
  "2028-12-24": "Christmas Eve",
  "2028-12-31": "New Year's Eve",
  "2028-02-26": "Eid'l Fitr",
  "2028-05-05": "Eid'l Adha",

  // ── 2029 ──────────────────────────────────────────────────────────────────
  // Reaches 2029 once the app is used in TY2028 (TY2028 1701A due Apr 15 2029,
  // a Sunday → rolls to Mon Apr 16). Fixed-date holidays are firm; Holy Week and
  // Islamic dates are computed/approximate and should be confirmed by Proclamation.
  "2029-01-01": "New Year's Day",
  "2029-03-29": "Maundy Thursday",
  "2029-03-30": "Good Friday",
  "2029-04-09": "Araw ng Kagitingan",
  "2029-05-01": "Labor Day",
  "2029-06-12": "Independence Day",
  "2029-08-27": "National Heroes Day",
  "2029-11-30": "Bonifacio Day",
  "2029-12-25": "Christmas Day",
  "2029-12-30": "Rizal Day",
  "2029-02-13": "Chinese New Year",
  "2029-03-31": "Black Saturday",
  "2029-08-21": "Ninoy Aquino Day",
  "2029-11-01": "All Saints' Day",
  "2029-11-02": "All Souls' Day",
  "2029-12-08": "Immaculate Conception",
  "2029-12-24": "Christmas Eve",
  "2029-12-31": "New Year's Eve",
  "2029-02-14": "Eid'l Fitr",
  "2029-04-23": "Eid'l Adha",
};

export const BUNDLED_RULES: RulesDoc = {
  schemaVersion: 1,
  version: "2025.09.01",
  reviewedDate: "2025-09-01",
  source:
    "Bundled with the app. Reflects BIR rules as of late 2025: RR 8-2018 (8%), " +
    "RR 6-2024 / RA 11976 (EOPT penalties), RMO 7-2015 Annex A (compromise), " +
    "NIRC §24/§248/§249, and the 2025–2029 holiday calendar.",

  tax: {
    eightPctRate: 0.08,            // NIRC §24(A)(2)(b)
    annualDeductionPHP: 250_000,   // once-per-year allowance (pure self-employed)
    vatThresholdPHP: 3_000_000,    // 8% ceiling / VAT registration trigger
    vatWatchPHP: 2_500_000,        // advisor: start watching
    vatUrgentPHP: 2_850_000,       // advisor: critical, near ceiling
  },

  penalties: {
    surchargeRate: 0.25,                 // NIRC §248(A)
    surchargeRateEoptMicro: 0.10,        // RR 6-2024 (Micro/Small)
    annualInterestRate: 0.12,            // NIRC §249 (double the legal rate)
    annualInterestRateEoptMicro: 0.06,   // RR 6-2024 (50% reduced)
    // RMO 7-2015 Annex A — bracketed by basic tax (inclusive upper bound).
    compromiseBrackets: [
      { uptoTax: 5_000, penalty: 1_000 },
      { uptoTax: 10_000, penalty: 3_000 },
      { uptoTax: 20_000, penalty: 5_000 },
      { uptoTax: 50_000, penalty: 10_000 },
      { uptoTax: 100_000, penalty: 15_000 },
      { uptoTax: 500_000, penalty: 20_000 },
      { uptoTax: 1_000_000, penalty: 30_000 },
      { uptoTax: 5_000_000, penalty: 40_000 },
      { uptoTax: 10_000_000, penalty: 50_000 },
      { uptoTax: Number.MAX_SAFE_INTEGER, penalty: 50_000 }, // 50k cap (non-fraud)
    ],
    noPaymentCompromise: 1_000,          // late no-payment return
    noPaymentCompromiseEoptMicro: 500,   // EOPT-reduced
  },

  holidays: HOLIDAYS,
  notices: [],
};
