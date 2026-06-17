import { prisma } from "@/lib/db";
import { NextResponse } from "next/server";
import { z } from "zod/v4";

export const dynamic = "force-dynamic";

const upsertSchema = z.object({
  form: z.enum(["1701Q", "1701A"]),
  taxableYear: z.number().int().min(2020).max(2040),
  quarter: z.number().int().min(0).max(4), // 0 = annual (1701A)
  overrideDate: z.string().min(1),
  reason: z.string().min(1).max(500),
});

const deleteSchema = z.object({
  form: z.enum(["1701Q", "1701A"]),
  taxableYear: z.number().int().min(2020).max(2040),
  quarter: z.number().int().min(0).max(4),
});

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = upsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid data" },
      { status: 422 }
    );
  }
  const { form, taxableYear, quarter, overrideDate, reason } = parsed.data;

  await prisma.deadlineOverride.upsert({
    where: { form_taxableYear_quarter: { form, taxableYear, quarter } },
    create: {
      form,
      taxableYear,
      quarter,
      overrideDate: new Date(overrideDate),
      reason,
    },
    update: {
      overrideDate: new Date(overrideDate),
      reason,
    },
  });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid data" },
      { status: 422 }
    );
  }
  const { form, taxableYear, quarter } = parsed.data;

  const result = await prisma.deadlineOverride.deleteMany({
    where: { form, taxableYear, quarter },
  });

  return NextResponse.json({ ok: true, deleted: result.count });
}
