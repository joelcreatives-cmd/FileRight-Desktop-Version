"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { utcMidnight } from "@/lib/format";

/**
 * Service Invoice status reflects on dashboard (book remaining), income (unpaid
 * serial dropdown), books (CRJ/CDJ), and vault completeness. Revalidate them all.
 */
function revalidateInvoiceSurfaces() {
  revalidatePath("/");
  revalidatePath("/invoices");
  revalidatePath("/income");
  revalidatePath("/books");
}

export async function issueInvoice(data: {
  serial: string;
  issuedAt: string;
  clientId: string;
  description: string;
  amountPHP: number;
  notes?: string;
}) {
  if (!Number.isFinite(data.amountPHP) || data.amountPHP <= 0) {
    throw new Error("Invoice amount must be a positive number.");
  }
  if (!data.description?.trim()) {
    throw new Error("Description is required.");
  }

  const invoice = await prisma.serviceInvoice.findUnique({ where: { serial: data.serial } });
  if (!invoice || invoice.status !== "unused") {
    throw new Error(`Invoice ${data.serial} is not available (status: ${invoice?.status ?? "not found"})`);
  }

  await prisma.serviceInvoice.update({
    where: { serial: data.serial },
    data: {
      status: "issued",
      issuedAt: utcMidnight(data.issuedAt),
      clientId: data.clientId,
      description: data.description.trim(),
      amountPHP: data.amountPHP,
      notes: data.notes?.trim() || null,
    },
  });

  revalidateInvoiceSurfaces();
}

export async function voidInvoice(serial: string, reason: string) {
  if (!reason?.trim()) {
    throw new Error("Void reason is required (BIR audit trail).");
  }

  const invoice = await prisma.serviceInvoice.findUnique({ where: { serial } });
  if (!invoice || invoice.status === "void") {
    throw new Error(`Invoice ${serial} cannot be voided (status: ${invoice?.status ?? "not found"})`);
  }
  // Guard against voiding an invoice that has a recorded payment — that breaks
  // the cash receipts journal tie-out. The user must delete the payment first.
  const linkedPayments = await prisma.payment.count({ where: { invoiceSerial: serial } });
  if (linkedPayments > 0) {
    throw new Error(
      `Invoice ${serial} is linked to ${linkedPayments} payment(s). Delete or unlink the payment(s) before voiding.`
    );
  }

  await prisma.serviceInvoice.update({
    where: { serial },
    data: {
      status: "void",
      voidReason: reason.trim(),
    },
  });

  revalidateInvoiceSurfaces();
}
