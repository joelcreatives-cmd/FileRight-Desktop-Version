/**
 * Server-side deadline generation that honors the *effective* holiday calendar
 * (bundled, or overlaid by a synced rules document).
 *
 * Server components should import `incomeTaxDeadlines` from here instead of
 * calling `generateIncomeTaxDeadlines` directly, so a synced holiday update
 * actually changes how deadlines roll past weekends/holidays.
 *
 * The underlying `lib/bir/deadlines.ts` stays pure (bundled holidays by default)
 * so it remains client/test-safe.
 */
import "server-only";
import {
  generateIncomeTaxDeadlines,
  rollToBusinessDay,
  isPhHoliday,
  type DeadlineSpec,
} from "@/lib/bir/deadlines";
import { getEffectiveHolidays } from "./effective";

/** Standard income-tax deadlines for a taxable year, using effective holidays. */
export function incomeTaxDeadlines(taxableYear: number): DeadlineSpec[] {
  return generateIncomeTaxDeadlines(taxableYear, getEffectiveHolidays());
}

/** Roll a date past weekends/holidays using the effective holiday calendar. */
export function rollToBusinessDayEffective(d: Date): Date {
  return rollToBusinessDay(d, getEffectiveHolidays());
}

/** Whether a date is a PH holiday in the effective calendar. */
export function isPhHolidayEffective(d: Date): boolean {
  return isPhHoliday(d, getEffectiveHolidays());
}
