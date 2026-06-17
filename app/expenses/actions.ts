"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";

/**
 * Expenses feed the dashboard, the books (CRJ/CDJ, FS PDFs, cash flow) and the
 * graduated-regime comparison in the filing wizards — revalidate them all so a
 * write here doesn't leave those surfaces showing stale totals.
 */
function revalidateExpenseSurfaces() {
  revalidatePath("/");
  revalidatePath("/expenses");
  revalidatePath("/books");
  revalidatePath("/filings");
  revalidatePath("/filings/1701a");
  revalidatePath("/filings/1701q");
}

export async function addExpense(data: {
  occurredAt: string;
  payee: string;
  payeeAddress?: string;
  payeeTin?: string;
  category: string;
  description?: string;
  amountPHP: number;
  orInvoiceNo?: string;
  notes?: string;
}) {
  // Defense in depth — server actions are a public surface (the dialog also validates).
  if (!Number.isFinite(data.amountPHP) || data.amountPHP <= 0) {
    throw new Error("Expense amount must be a positive number.");
  }
  if (!data.payee?.trim()) {
    throw new Error("Payee is required.");
  }
  if (!data.category?.trim()) {
    throw new Error("Category is required.");
  }

  await prisma.expense.create({
    data: {
      occurredAt: new Date(data.occurredAt),
      payee: data.payee.trim(),
      payeeAddress: data.payeeAddress || null,
      payeeTin: data.payeeTin || null,
      category: data.category,
      description: data.description || null,
      amountPHP: data.amountPHP,
      orInvoiceNo: data.orInvoiceNo || null,
      deductibleFlag: false, // Under 8%, expenses are not deductible — informational only
    },
  });

  revalidateExpenseSurfaces();
}

export async function deleteExpense(id: string) {
  await prisma.expense.delete({ where: { id } });
  revalidateExpenseSurfaces();
}
