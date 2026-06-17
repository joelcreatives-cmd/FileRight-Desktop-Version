/**
 * PATCH /api/profile
 * Update tax-election flags on the single TaxpayerProfile row.
 *
 * Enforces RMO 23-2018 irrevocability: once `regimeLockedYear` matches the
 * current taxable year, the `regime` field cannot be changed via this endpoint.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { currentTaxableYearPh } from "@/lib/format";
import { z } from "zod/v4";

const schema = z.object({
  regime: z.enum(["EIGHT_PERCENT", "GRADUATED"]).optional(),
  vatRegistered: z.boolean().optional(),
  mixedIncomeEarner: z.boolean().optional(),
  isGppPartner: z.boolean().optional(),
  subjectToOptNon116: z.boolean().optional(),
  displayMode: z.enum(["FULL", "STREAMLINED"]).optional(),
});

export async function PATCH(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid data" },
      { status: 422 }
    );
  }

  const profile = await prisma.taxpayerProfile.findFirst();
  if (!profile) {
    return NextResponse.json({ error: "No taxpayer profile exists" }, { status: 404 });
  }

  const data = parsed.data;

  // Enforce 8% election irrevocability for the taxable year (RMO 23-2018).
  if (
    data.regime !== undefined &&
    data.regime !== profile.regime &&
    profile.regimeLockedYear === currentTaxableYearPh()
  ) {
    return NextResponse.json(
      {
        error:
          "Regime is locked for the current taxable year (Q1 1701Q already filed under the current regime). Per RMO 23-2018 the election is irrevocable until next year.",
      },
      { status: 409 }
    );
  }

  const updated = await prisma.taxpayerProfile.update({
    where: { id: profile.id },
    data,
  });

  return NextResponse.json({
    id: updated.id,
    regime: updated.regime,
    vatRegistered: updated.vatRegistered,
    mixedIncomeEarner: updated.mixedIncomeEarner,
    isGppPartner: updated.isGppPartner,
    subjectToOptNon116: updated.subjectToOptNon116,
    displayMode: updated.displayMode,
  });
}
