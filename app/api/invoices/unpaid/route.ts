/**
 * GET /api/invoices/unpaid
 * Returns issued ServiceInvoice records that have no linked Payment.
 * Used by the vault upload dialog to populate the serial picker.
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function GET(): Promise<NextResponse> {
  const invoices = await prisma.serviceInvoice.findMany({
    where: {
      status: "issued",
      payments: { none: {} },
    },
    include: {
      client: { select: { name: true } },
    },
    orderBy: { serial: "asc" },
  });

  return NextResponse.json(
    invoices.map((inv) => ({
      serial: inv.serial,
      amountPHP: inv.amountPHP,
      clientName: inv.client?.name ?? null,
      issuedAt: inv.issuedAt ? inv.issuedAt.toISOString().slice(0, 10) : null,
      clientId: inv.clientId,
    }))
  );
}
