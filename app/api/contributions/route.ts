/**
 * POST /api/contributions
 * Log a government contribution payment (SSS, PhilHealth, Pag-IBIG).
 *
 * DELETE /api/contributions?id=xxx
 * Remove a contribution record.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { z } from "zod/v4";

const schema = z.object({
  program: z.enum(["SSS", "PHILHEALTH", "PAGIBIG"]),
  periodYear: z.number().int().min(2020).max(2040),
  periodMonth: z.number().int().min(1).max(12),
  amountPHP: z.number().positive(),
  msc: z.number().optional(),
  paidAt: z.string().optional(),
  paymentRef: z.string().optional(),
  prn: z.string().optional(),
  status: z.enum(["upcoming", "paid", "overdue"]).default("paid"),
});

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return NextResponse.json({ error: result.error.issues[0]?.message ?? "Invalid data" }, { status: 422 });
  }

  const { program, periodYear, periodMonth, amountPHP, msc, paidAt, paymentRef, prn, status } = result.data;

  try {
    const contribution = await prisma.contribution.upsert({
      where: { program_periodYear_periodMonth: { program, periodYear, periodMonth } },
      create: {
        program,
        periodYear,
        periodMonth,
        amountPHP,
        msc: msc ?? null,
        paidAt: paidAt ? new Date(paidAt) : null,
        paymentRef: paymentRef || null,
        prn: prn || null,
        status,
      },
      update: {
        amountPHP,
        msc: msc ?? null,
        paidAt: paidAt ? new Date(paidAt) : null,
        paymentRef: paymentRef || null,
        prn: prn || null,
        status,
      },
    });
    return NextResponse.json(contribution);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  try {
    await prisma.contribution.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
