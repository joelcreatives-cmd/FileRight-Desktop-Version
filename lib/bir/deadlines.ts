/**
 * BIR deadline generator for self-employed Professionals under 8%.
 *
 * Built-in dates per BIR rules for self-employed professionals under 8%:
 *   - 1701Q Q1 → on or before May 15
 *   - 1701Q Q2 → on or before August 15
 *   - 1701Q Q3 → on or before November 15
 *   - 1701A    → on or before April 15 (covering preceding TY)
 *
 * BIR practice: when a deadline falls on a weekend or Philippine national holiday,
 * filing may be made on the next business day without penalty. The app surfaces
 * the rolled date for display while keeping the statutory date for record.
 */
import { BUNDLED_RULES } from "../rules/bundled";

/**
 * The Philippine holiday calendar lives in the bundled BIR rules registry
 * (lib/rules/) so it can be reviewed/updated in one vetted place and optionally
 * overlaid by a synced rules document. The functions below accept an explicit
 * `holidays` map — server callers pass the *effective* calendar via
 * `lib/rules/deadlines-server.ts`; when omitted, the bundled calendar is used,
 * which keeps this module pure and client/test-safe.
 */
const DEFAULT_HOLIDAYS: Record<string, string> = BUNDLED_RULES.holidays;

export interface DeadlineSpec {
  kind: string;
  label: string;
  statutoryDate: Date;
  effectiveDate: Date; // rolled to next business day if weekend/holiday, or overridden via RMC
  taxableYear: number;
  quarter?: 1 | 2 | 3 | 4;
  form?: "1701Q" | "1701A";
  /** Last day of the tax period this deadline covers (UTC midnight). */
  periodEnd: Date;
  /** Set when a BIR extension (RMC) overrides the computed date. */
  overrideReason?: string;
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isPhHoliday(
  d: Date,
  holidays: Record<string, string> = DEFAULT_HOLIDAYS,
): boolean {
  return ymd(d) in holidays;
}

export function isWeekend(d: Date): boolean {
  const day = d.getUTCDay();
  return day === 0 || day === 6;
}

/** Roll forward to the next business day if the date is weekend/holiday. */
export function rollToBusinessDay(
  d: Date,
  holidays: Record<string, string> = DEFAULT_HOLIDAYS,
): Date {
  const out = new Date(d);
  while (isWeekend(out) || isPhHoliday(out, holidays)) {
    out.setUTCDate(out.getUTCDate() + 1);
  }
  return out;
}

function utcDate(year: number, monthIdx: number, day: number): Date {
  return new Date(Date.UTC(year, monthIdx, day));
}

/**
 * Generate the standard income-tax deadlines for a given taxable year.
 * Includes the four quarterly 1701Qs and the annual 1701A (filed in the *next* calendar year).
 */
export function generateIncomeTaxDeadlines(
  taxableYear: number,
  holidays: Record<string, string> = DEFAULT_HOLIDAYS,
): DeadlineSpec[] {
  const specs: DeadlineSpec[] = [];

  // Q1 1701Q: May 15 of taxable year — period Jan 1 – Mar 31
  specs.push(buildSpec("FILING_1701Q_Q1", "1701Q Q1", taxableYear, 4, 15, taxableYear, 1, "1701Q",
    utcDate(taxableYear, 2, 31), holidays));
  // Q2 1701Q: August 15 of taxable year — period Apr 1 – Jun 30
  specs.push(buildSpec("FILING_1701Q_Q2", "1701Q Q2", taxableYear, 7, 15, taxableYear, 2, "1701Q",
    utcDate(taxableYear, 5, 30), holidays));
  // Q3 1701Q: November 15 of taxable year — period Jul 1 – Sep 30
  specs.push(buildSpec("FILING_1701Q_Q3", "1701Q Q3", taxableYear, 10, 15, taxableYear, 3, "1701Q",
    utcDate(taxableYear, 8, 30), holidays));
  // 1701A: April 15 of next year, for preceding TY — period Jan 1 – Dec 31
  specs.push(buildSpec("FILING_1701A", "1701A Annual", taxableYear + 1, 3, 15, taxableYear, undefined, "1701A",
    utcDate(taxableYear, 11, 31), holidays));

  return specs;
}

/**
 * Remove deadlines whose tax period ended before the taxpayer's registration date.
 * Prevents showing Q1/Q2 2025 deadlines for a taxpayer who registered mid-year.
 */
export function filterByRegistration(
  deadlines: DeadlineSpec[],
  registrationDate: Date
): DeadlineSpec[] {
  const regUtc = new Date(Date.UTC(
    registrationDate.getUTCFullYear(),
    registrationDate.getUTCMonth(),
    registrationDate.getUTCDate()
  ));
  return deadlines.filter((d) => d.periodEnd >= regUtc);
}

/**
 * Remove deadlines whose underlying tax period has not yet ended on `today`.
 * Filing is only meaningful AFTER the period closes — you can't file Q2 1701Q
 * (period Apr 1 – Jun 30) while it's still May. This excludes future-period
 * deadlines from "what to file next" surfaces; the Calendar page keeps showing
 * them as informational.
 */
export function filterByPeriodEnded(
  deadlines: DeadlineSpec[],
  today: Date = new Date()
): DeadlineSpec[] {
  const todayUtc = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  return deadlines.filter((d) => d.periodEnd < todayUtc);
}

function buildSpec(
  kind: string,
  label: string,
  year: number,
  monthIdx: number,
  day: number,
  taxableYear: number,
  quarter?: 1 | 2 | 3 | 4,
  form?: "1701Q" | "1701A",
  periodEnd?: Date,
  holidays: Record<string, string> = DEFAULT_HOLIDAYS,
): DeadlineSpec {
  const statutoryDate = utcDate(year, monthIdx, day);
  return {
    kind,
    label,
    statutoryDate,
    effectiveDate: rollToBusinessDay(statutoryDate, holidays),
    taxableYear,
    quarter,
    form,
    periodEnd: periodEnd ?? statutoryDate,
  };
}

export interface DeadlineStatus {
  daysUntil: number;
  bucket: "OVERDUE" | "TODAY" | "T_3" | "T_14" | "T_30" | "FUTURE";
  effectiveDateLabel: string;
}

export function classifyDeadline(deadline: DeadlineSpec, today: Date = new Date()): DeadlineStatus {
  // Anchor "today" to the Philippine calendar day. Deadlines are stored as UTC
  // midnight of the PH calendar date (e.g. May 15 → 2026-05-15T00:00Z), so we
  // shift `today` by +8h before extracting the date parts. This keeps
  // daysUntil stable across the UTC midnight ↔ 8 AM PHT window, where the
  // raw UTC date would lag the PH date by one day.
  const phNow = new Date(today.getTime() + 8 * 60 * 60 * 1000);
  const todayUtc = new Date(Date.UTC(phNow.getUTCFullYear(), phNow.getUTCMonth(), phNow.getUTCDate()));
  const daysUntil = Math.round(
    (deadline.effectiveDate.getTime() - todayUtc.getTime()) / (1000 * 60 * 60 * 24)
  );

  let bucket: DeadlineStatus["bucket"] = "FUTURE";
  if (daysUntil < 0) bucket = "OVERDUE";
  else if (daysUntil === 0) bucket = "TODAY";
  else if (daysUntil <= 3) bucket = "T_3";
  else if (daysUntil <= 14) bucket = "T_14";
  else if (daysUntil <= 30) bucket = "T_30";

  return {
    daysUntil,
    bucket,
    effectiveDateLabel: ymd(deadline.effectiveDate),
  };
}

/**
 * Apply BIR deadline overrides (from RMC extensions) to a list of computed deadlines.
 * Overrides are stored in the DeadlineOverride DB table. Quarter 0 = annual (1701A).
 */
export function applyOverrides(
  deadlines: DeadlineSpec[],
  overrides: Array<{
    form: string;
    taxableYear: number;
    quarter: number;
    overrideDate: Date;
    reason: string;
  }>
): DeadlineSpec[] {
  if (overrides.length === 0) return deadlines;
  const map = new Map(
    overrides.map((o) => [`${o.form}-${o.taxableYear}-${o.quarter}`, o])
  );
  return deadlines.map((d) => {
    const key = `${d.form}-${d.taxableYear}-${d.quarter ?? 0}`;
    const ov = map.get(key);
    if (!ov) return d;
    return { ...d, effectiveDate: ov.overrideDate, overrideReason: ov.reason };
  });
}
