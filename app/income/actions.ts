"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { utcMidnight } from "@/lib/format";

/**
 * Revalidate every page that displays payment data, so a write in one place
 * (Add / Edit / Delete / Import) refreshes the dashboard, books, invoices, etc.
 */
function revalidatePaymentSurfaces() {
  revalidatePath("/");
  revalidatePath("/income");
  revalidatePath("/invoices");
  revalidatePath("/books");
  revalidatePath("/filings");
  revalidatePath("/filings/1701q");
  revalidatePath("/filings/1701a");
}

export async function addPayment(data: {
  receivedAt: string;
  clientId: string;
  grossForeign: number;
  currency: string;
  fxRate: number;
  fxRateSource: string;
  bankFeesPHP: number;
  invoiceSerial?: string;
  notes?: string;
}) {
  // Input guards. The dialog already validates with Zod, but server actions are
  // a public surface — defense in depth.
  if (!Number.isFinite(data.grossForeign) || data.grossForeign <= 0) {
    throw new Error("Gross amount must be a positive number.");
  }
  if (!Number.isFinite(data.fxRate) || data.fxRate <= 0) {
    throw new Error("FX rate must be a positive number.");
  }
  if (data.currency === "PHP" && data.fxRate !== 1) {
    // Force consistency for PHP-denominated receipts.
    data.fxRate = 1;
  }

  const grossPHP = Math.round(data.grossForeign * data.fxRate * 100) / 100;
  const receivedAt = utcMidnight(data.receivedAt);

  // If an invoice serial is provided, verify it exists and is in a linkable state.
  if (data.invoiceSerial) {
    const inv = await prisma.serviceInvoice.findUnique({
      where: { serial: data.invoiceSerial },
    });
    if (!inv) throw new Error(`Invoice serial ${data.invoiceSerial} not found`);
    if (inv.status === "void" || inv.status === "cancelled") {
      throw new Error(`Invoice serial ${data.invoiceSerial} is ${inv.status}; cannot link a payment.`);
    }
  }

  await prisma.payment.create({
    data: {
      receivedAt,
      clientId: data.clientId,
      grossForeign: data.grossForeign,
      currency: data.currency,
      fxRate: data.fxRate,
      fxRateSource: data.fxRateSource,
      fxRateDate: receivedAt,
      grossPHP,
      bankFeesPHP: data.bankFeesPHP,
      invoiceSerial: data.invoiceSerial || null,
      notes: data.notes || null,
    },
  });

  // Cache only the authoritative BSP reference rate. The shared date-keyed cache is
  // read back via getCachedFxRate (source: "BSP"); per-transaction Wise/Payoneer/manual
  // rates are tx-specific and would otherwise be written but never read (dead rows).
  if (data.currency !== "PHP" && data.fxRateSource === "BSP") {
    await prisma.fxRate.upsert({
      where: {
        date_currency_source: {
          date: receivedAt,
          currency: data.currency,
          source: "BSP",
        },
      },
      create: {
        date: receivedAt,
        currency: data.currency,
        rate: data.fxRate,
        source: "BSP",
      },
      update: { rate: data.fxRate },
    });
  }

  revalidatePaymentSurfaces();
}

export async function updatePayment(
  id: string,
  data: {
    receivedAt: string;
    clientId: string;
    grossForeign: number;
    currency: string;
    fxRate: number;
    fxRateSource: string;
    notes?: string;
  }
) {
  if (!Number.isFinite(data.grossForeign) || data.grossForeign <= 0) {
    throw new Error("Gross amount must be a positive number.");
  }
  if (!Number.isFinite(data.fxRate) || data.fxRate <= 0) {
    throw new Error("FX rate must be a positive number.");
  }
  if (data.currency === "PHP" && data.fxRate !== 1) {
    data.fxRate = 1;
  }

  const grossPHP = Math.round(data.grossForeign * data.fxRate * 100) / 100;
  const receivedAt = utcMidnight(data.receivedAt);

  await prisma.payment.update({
    where: { id },
    data: {
      receivedAt,
      clientId: data.clientId,
      grossForeign: data.grossForeign,
      currency: data.currency,
      fxRate: data.fxRate,
      fxRateSource: data.fxRateSource,
      fxRateDate: receivedAt,
      grossPHP,
      notes: data.notes || null,
    },
  });

  revalidatePaymentSurfaces();
}

export async function deletePayment(id: string) {
  await prisma.payment.delete({ where: { id } });
  revalidatePaymentSurfaces();
}

/** Look up a cached BSP rate from the DB for a given date + currency. */
export async function getCachedFxRate(
  dateStr: string,
  currency: string
): Promise<number | null> {
  if (currency === "PHP") return 1;
  const date = utcMidnight(dateStr);
  // Range query in case some legacy row was stored with a non-midnight timestamp.
  const next = new Date(date.getTime() + 24 * 60 * 60 * 1000);
  const rate = await prisma.fxRate.findFirst({
    where: { date: { gte: date, lt: next }, currency, source: "BSP" },
    orderBy: { fetchedAt: "desc" },
  });
  return rate?.rate ?? null;
}

/**
 * Look up the BSP reference rate for a date + currency.
 * Checks the DB cache first; if not found, attempts to scrape BSP and caches
 * the result. Returns null if unavailable (caller should open BSP manually).
 */
export async function lookupBspRate(
  dateStr: string,
  currency: string
): Promise<number | null> {
  if (currency === "PHP") return 1;

  // 1. DB cache check
  const cached = await getCachedFxRate(dateStr, currency);
  if (cached !== null) return cached;

  // 2. Live BSP scrape (server-only)
  const { scrapeBspRate } = await import("@/lib/fx/bsp");
  const date = utcMidnight(dateStr);
  const rate = await scrapeBspRate(date, currency);
  if (rate === null) return null;

  // 3. Cache for future lookups (normalized date so cache hits are deterministic)
  await prisma.fxRate.upsert({
    where: {
      date_currency_source: { date, currency, source: "BSP" },
    },
    create: { date, currency, rate, source: "BSP" },
    update: { rate },
  });

  return rate;
}
