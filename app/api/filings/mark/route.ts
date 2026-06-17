/**
 * POST /api/filings/mark
 * Upserts a Filing record as "filed" (or "amended" if one already exists).
 * Called from the 1701Q and 1701A filing wizards on the confirm step.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { estimatePenalty } from "@/lib/bir/penalties";
import { incomeTaxDeadlines } from "@/lib/rules/deadlines-server";
import { z } from "zod/v4";

const schema = z.object({
  form: z.enum(["1701Q", "1701A"]),
  taxableYear: z.number().int().min(2020).max(2040),
  // Only Q1–Q3 1701Q exist; the 4th-quarter income tax return is the annual 1701A.
  quarter: z.number().int().min(1).max(3).optional(),
  taxDuePHP: z.number().min(0),
  filedAt: z.string().min(1),
  paymentRef: z.string().optional(),
  trrc: z.string().optional(),
  status: z.enum(["filed", "amended"]).default("filed"),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: result.error.issues[0]?.message ?? "Invalid data" }, { status: 422 });
  }

  const { form, taxableYear, quarter, taxDuePHP, filedAt, paymentRef, trrc, status } = result.data;
  const filedAtDate = new Date(filedAt);

  // Quarter period boundaries
  const Q_START_MONTH = [0, 3, 6, 9]; // 0-indexed months
  const Q_END_MONTH   = [2, 5, 8, 11];
  const qIdx = (quarter ?? 1) - 1;

  const periodStart = quarter
    ? new Date(Date.UTC(taxableYear, Q_START_MONTH[qIdx], 1))
    : new Date(Date.UTC(taxableYear, 0, 1));
  const periodEnd = quarter
    ? new Date(Date.UTC(taxableYear, Q_END_MONTH[qIdx] + 1, 0)) // last day of end month
    : new Date(Date.UTC(taxableYear, 11, 31));

  // Find the statutory deadline
  const deadlines = incomeTaxDeadlines(taxableYear);
  const deadline = deadlines.find((d) => {
    if (form === "1701Q" && quarter) return d.kind === `FILING_1701Q_Q${quarter}`;
    if (form === "1701A") return d.kind === "FILING_1701A";
    return false;
  });

  // Fallback when the statutory deadline lookup fails (defensive). Must be form-aware:
  // 1701Q is due within the taxable year (Q1 May 15, Q2 Aug 15, Q3 Nov 15), while
  // 1701A is due Apr 15 of the following year. Using the annual date for a quarterly
  // return would badly understate lateness.
  const Q_FALLBACK_DUE = [
    Date.UTC(taxableYear, 4, 15), // Q1 — May 15
    Date.UTC(taxableYear, 7, 15), // Q2 — Aug 15
    Date.UTC(taxableYear, 10, 15), // Q3 — Nov 15
  ];
  const fallbackDue =
    form === "1701Q" && quarter
      ? new Date(Q_FALLBACK_DUE[quarter - 1])
      : new Date(Date.UTC(taxableYear + 1, 3, 15));
  const dueDate = deadline?.effectiveDate ?? fallbackDue;
  const penalty = estimatePenalty(taxDuePHP, dueDate, filedAtDate);

  // Check if already exists
  const existing = await prisma.filing.findFirst({
    where: { form, taxableYear, quarter: quarter ?? null },
  });

  let filing;
  if (existing) {
    filing = await prisma.filing.update({
      where: { id: existing.id },
      data: {
        taxDuePHP,
        filedAt: filedAtDate,
        paymentRef: paymentRef || undefined,
        notes: trrc ? `TRRC: ${trrc}` : undefined,
        status,
        surchargePHP: penalty.surcharge,
        interestPHP: penalty.interest,
        compromisePHP: penalty.compromise,
      },
    });
  } else {
    filing = await prisma.filing.create({
      data: {
        form,
        taxableYear,
        quarter: quarter ?? null,
        periodStart,
        periodEnd,
        taxDuePHP,
        dueDate,
        filedAt: filedAtDate,
        paymentRef: paymentRef || undefined,
        notes: trrc ? `TRRC: ${trrc}` : undefined,
        status,
        surchargePHP: penalty.surcharge,
        interestPHP: penalty.interest,
        compromisePHP: penalty.compromise,
      },
    });
  }

  // Lock the 8% election for the taxable year once Q1 1701Q is filed
  // (RMO 23-2018 — election is irrevocable for the year).
  if (form === "1701Q" && quarter === 1 && status === "filed") {
    const profile = await prisma.taxpayerProfile.findFirst();
    if (profile && profile.regime === "EIGHT_PERCENT" && profile.regimeLockedYear !== taxableYear) {
      await prisma.taxpayerProfile.update({
        where: { id: profile.id },
        data: { regimeLockedYear: taxableYear },
      });
    }
  }

  return NextResponse.json({ id: filing.id, status: filing.status });
}
