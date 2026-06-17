/**
 * Helpers for distributing Creditable Withholding Tax across calendar quarters.
 *
 * A single 2307 typically covers one calendar quarter and is fully assigned to
 * that quarter. When a certificate spans quarter boundaries (rare but valid for
 * monthly or odd-period reporting), the amount is split prorata by the number
 * of days the period overlaps each quarter.
 */

export interface CwtCertLike {
  periodFrom: Date;
  periodTo: Date;
  taxWithheldPHP: number;
}

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Normalise a date to UTC midnight of the same calendar day. */
function utcMidnight(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Days, inclusive of both endpoints, between two UTC-midnight dates. Floors at 1. */
function inclusiveDays(from: Date, to: Date): number {
  const a = utcMidnight(from).getTime();
  const b = utcMidnight(to).getTime();
  const diff = Math.round((b - a) / MS_PER_DAY) + 1;
  return Math.max(1, diff);
}

/** Last day of a calendar quarter (UTC midnight). */
function quarterEnd(year: number, q: 1 | 2 | 3 | 4): Date {
  return new Date(Date.UTC(year, q * 3, 0));
}

/** First day of a calendar quarter (UTC midnight). */
function quarterStart(year: number, q: 1 | 2 | 3 | 4): Date {
  return new Date(Date.UTC(year, (q - 1) * 3, 1));
}

/**
 * Bucket a list of CWT certificates into 4 quarterly totals for a given
 * taxable year. Certificates whose period spans multiple quarters within the
 * year are split prorata by overlapping days. Certificate days that fall
 * outside the taxable year are ignored.
 */
export function bucketCwtByQuarter(
  certs: CwtCertLike[],
  year: number
): [number, number, number, number] {
  const buckets: [number, number, number, number] = [0, 0, 0, 0];

  for (const c of certs) {
    const totalDays = inclusiveDays(c.periodFrom, c.periodTo);

    for (const q of [1, 2, 3, 4] as const) {
      const qStart = quarterStart(year, q);
      const qEnd = quarterEnd(year, q);

      // Compute overlap with this quarter
      const overlapFrom = c.periodFrom > qStart ? c.periodFrom : qStart;
      const overlapTo = c.periodTo < qEnd ? c.periodTo : qEnd;
      if (overlapTo < overlapFrom) continue;

      const overlapDays = inclusiveDays(overlapFrom, overlapTo);
      const share = overlapDays / totalDays;
      buckets[q - 1] += c.taxWithheldPHP * share;
    }
  }

  // Round each bucket to 2 decimals to avoid float drift in display.
  return buckets.map((v) => Math.round(v * 100) / 100) as [number, number, number, number];
}
