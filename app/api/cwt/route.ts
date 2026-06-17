/**
 * POST /api/cwt
 * Create or update a Creditable Withholding Tax certificate (BIR Form 2307).
 *
 * DELETE /api/cwt?id=xxx
 * Remove a 2307 record.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { z } from "zod/v4";

const schema = z.object({
  id: z.string().optional(),
  payorName: z.string().min(1),
  payorTin: z.string().min(1).max(20),
  payorAddress: z.string().optional(),
  periodFrom: z.string().min(1),
  periodTo: z.string().min(1),
  atc: z.string().min(1).max(10),
  incomePaymentPHP: z.number().nonnegative(),
  taxWithheldPHP: z.number().nonnegative(),
  certificateRef: z.string().optional(),
  receivedAt: z.string().optional(),
  clientId: z.string().optional(),
  notes: z.string().optional(),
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
    return NextResponse.json(
      { error: result.error.issues[0]?.message ?? "Invalid data" },
      { status: 422 }
    );
  }

  const {
    id,
    payorName,
    payorTin,
    payorAddress,
    periodFrom,
    periodTo,
    atc,
    incomePaymentPHP,
    taxWithheldPHP,
    certificateRef,
    receivedAt,
    clientId,
    notes,
  } = result.data;

  const data = {
    payorName,
    payorTin,
    payorAddress: payorAddress || null,
    periodFrom: new Date(periodFrom),
    periodTo: new Date(periodTo),
    atc,
    incomePaymentPHP,
    taxWithheldPHP,
    certificateRef: certificateRef || null,
    receivedAt: receivedAt ? new Date(receivedAt) : null,
    clientId: clientId || null,
    notes: notes || null,
  };

  try {
    const cert = id
      ? await prisma.withholdingCertificate.update({ where: { id }, data })
      : await prisma.withholdingCertificate.create({ data });
    return NextResponse.json(cert);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  try {
    await prisma.withholdingCertificate.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
