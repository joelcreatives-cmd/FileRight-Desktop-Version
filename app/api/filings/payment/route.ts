/**
 * POST /api/filings/payment
 * Attach a payment reference + channel to an already-filed Filing.
 * Called from /advisor/pay-with-myeg after the user pays via MyEG (or any other channel).
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { z } from "zod/v4";

const schema = z.object({
  filingId: z.string().min(1),
  paymentRef: z.string().min(1).max(200),
  paymentChannel: z.enum([
    "MYEG",
    "GCASH",
    "MAYA",
    "LANDBANK",
    "UNIONBANK",
    "OVER_THE_COUNTER",
    "OTHER",
  ]),
  paidAt: z.string().min(1),
  /**
   * The actual amount the taxpayer paid, in PHP. When provided and greater than
   * the Filing's existing total (basic + surcharge + interest + compromise),
   * the difference is recorded as additional compromise so the Filing reflects
   * what BIR actually demanded — useful when the BIR officer's manual
   * computation differs from the app's estimate.
   */
  amountPaidPHP: z.number().nonnegative().optional(),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json(
      { error: result.error.issues[0]?.message ?? "Invalid data" },
      { status: 422 }
    );
  }

  const { filingId, paymentRef, paymentChannel, paidAt, amountPaidPHP } = result.data;

  const existing = await prisma.filing.findUnique({ where: { id: filingId } });
  if (!existing) {
    return NextResponse.json({ error: "Filing not found" }, { status: 404 });
  }

  // If the user supplied an actual paid amount, reconcile the Filing's penalty
  // breakdown so the stored total matches reality. The difference between the
  // amount paid and the basic tax (after preserving any existing surcharge +
  // interest) is recorded as compromise.
  let compromiseOverride: number | undefined;
  let amountNote = "";
  if (amountPaidPHP != null) {
    const surcharge = existing.surchargePHP ?? 0;
    const interest = existing.interestPHP ?? 0;
    const basic = existing.taxDuePHP ?? 0;
    const recordedTotal = basic + surcharge + interest + (existing.compromisePHP ?? 0);
    if (Math.abs(amountPaidPHP - recordedTotal) > 0.01) {
      // Difference attributed to compromise (catch-all for BIR officer's manual
      // adjustments). Floored at 0 so an overpaid filing doesn't go negative.
      compromiseOverride = Math.max(0, Math.round((amountPaidPHP - basic - surcharge - interest) * 100) / 100);
      amountNote = ` (actual paid ₱${amountPaidPHP.toFixed(2)}; compromise adjusted to match)`;
    }
  }

  const updated = await prisma.filing.update({
    where: { id: filingId },
    data: {
      paymentRef,
      paymentChannel,
      ...(compromiseOverride != null ? { compromisePHP: compromiseOverride } : {}),
      // Append a payment note while preserving any TRRC line.
      notes: existing.notes
        ? `${existing.notes}\nPaid via ${paymentChannel} on ${paidAt} — ref ${paymentRef}${amountNote}`
        : `Paid via ${paymentChannel} on ${paidAt} — ref ${paymentRef}${amountNote}`,
    },
  });

  return NextResponse.json({
    id: updated.id,
    paymentRef: updated.paymentRef,
    paymentChannel: updated.paymentChannel,
    taxDuePHP: updated.taxDuePHP,
    surchargePHP: updated.surchargePHP,
    interestPHP: updated.interestPHP,
    compromisePHP: updated.compromisePHP,
  });
}
