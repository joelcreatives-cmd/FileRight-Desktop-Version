/** Formatting helpers for currency, dates, etc. */

/**
 * UI currency formatter. Rounds to whole pesos — every display surface in the
 * app shows integer ₱ amounts so figures are easy to scan, easy to type into
 * eBIRForms, and easy to reconcile against rounded bank/eOR receipts.
 *
 * Underlying math (tax engine, FX conversion, penalty calc) still uses full
 * precision; only the *display* rounds. If you ever need centavo precision
 * for a specific surface (e.g. the bookkeeper-style PDF books), use
 * `phpFormat2` instead.
 */
const PHP = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const PHP_PRECISE = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const PHP_COMPACT = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** ₱419,636 — rounded to whole pesos (default display formatter). */
export function phpFormat(amount: number): string {
  return PHP.format(amount);
}

/** ₱419,635.69 — exact centavos. Use only for bookkeeping PDFs / audit trail. */
export function phpFormat2(amount: number): string {
  return PHP_PRECISE.format(amount);
}

/** ₱419.6K */
export function phpCompact(amount: number): string {
  return PHP_COMPACT.format(amount);
}

/** Apr 15, 2026 */
export function dateLong(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** 2026-04-15 */
export function dateIso(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toISOString().slice(0, 10);
}

/**
 * "Today" in Philippine time (UTC+8, no DST), as a YYYY-MM-DD string.
 *
 * The Philippines never observes DST, so the offset is a fixed +8h. Using
 * `new Date().toISOString().slice(0, 10)` is wrong for users opening the app
 * after ~4pm PH (= midnight UTC) because it returns yesterday's UTC date.
 *
 * Use this for any "default to today" form value — it always matches what the
 * user sees on their wall clock.
 */
export function todayIsoPh(): string {
  const now = new Date();
  // Shift by +8h to get the wall-clock instant in Manila, then format as UTC.
  const ph = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return ph.toISOString().slice(0, 10);
}

/**
 * "Today" in Philippine time as a Date pinned to UTC midnight of that day.
 * Useful for filtering Prisma date columns (we store dates at UTC midnight).
 */
export function todayUtcMidnightPh(): Date {
  const iso = todayIsoPh(); // YYYY-MM-DD
  return new Date(`${iso}T00:00:00.000Z`);
}

/**
 * Strip a Date to UTC midnight (00:00:00.000Z) of the same calendar day.
 * Use when storing/looking up date-only columns (e.g. FxRate.date) so
 * different times-of-day don't fragment the cache.
 */
export function utcMidnight(d: Date | string): Date {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

/**
 * The current taxable year in Philippine time. Used by dashboard/income pages
 * so the boundary between Dec 31 and Jan 1 follows PH wall time, not UTC.
 */
export function currentTaxableYearPh(): number {
  return Number(todayIsoPh().slice(0, 4));
}

/** Used by tables and tabular figures so columns line up. */
export const monoNumber = "font-mono tabular-nums";
