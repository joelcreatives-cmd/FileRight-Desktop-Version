import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import React from "react";
import { prisma } from "@/lib/db";
import { MonthlyPackDocument, type MonthlyPackData } from "@/lib/pdf/monthly-pack";
import { getPdfPrefix } from "@/lib/profile-utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");   // YYYY-MM-DD
  const to = searchParams.get("to");       // YYYY-MM-DD
  const label = searchParams.get("label"); // "November 2025"

  if (!from || !to) {
    return new Response("Missing from/to params", { status: 400 });
  }

  const fromDate = new Date(from + "T00:00:00.000Z");
  const toDate = new Date(to + "T23:59:59.999Z");

  const [profile, payments, expenses] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({
      where: { receivedAt: { gte: fromDate, lte: toDate } },
      include: { client: true, invoice: true },
      orderBy: { receivedAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { occurredAt: { gte: fromDate, lte: toDate } },
      orderBy: { occurredAt: "asc" },
    }),
  ]);

  // Compute beginning cash = all receipts minus all expenses strictly before fromDate
  const [priorReceipts, priorExpenses] = await Promise.all([
    prisma.payment.aggregate({ _sum: { grossPHP: true }, where: { receivedAt: { lt: fromDate } } }),
    prisma.expense.aggregate({ _sum: { amountPHP: true }, where: { occurredAt: { lt: fromDate } } }),
  ]);
  const beginningCash = (priorReceipts._sum.grossPHP ?? 0) - (priorExpenses._sum.amountPHP ?? 0);

  // Period label
  const toDateObj = new Date(to + "T00:00:00.000Z");
  const defaultLabel = toDateObj.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const periodLabel = label ?? defaultLabel;

  const periodEndDate = toDateObj.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  // periodRefDate = last day of period formatted as MM/DD/YY
  const prd = new Date(to + "T00:00:00.000Z");
  const periodRefDate = [
    String(prd.getUTCMonth() + 1).padStart(2, "0"),
    String(prd.getUTCDate()).padStart(2, "0"),
    String(prd.getUTCFullYear()).slice(-2),
  ].join("/");

  // Unique categories ordered by first appearance
  const seenCats: string[] = [];
  for (const e of expenses) {
    if (!seenCats.includes(e.category)) seenCats.push(e.category);
  }

  // Assign DV references sequentially per period
  const dvRefs = expenses.map((_, i) => `DV#${String(i + 1).padStart(4, "0")}`);

  const data: MonthlyPackData = {
    fullName: profile?.fullName ?? "",
    tin: profile?.tin ?? "",
    address: profile?.registeredAddress ?? "",
    lineOfBusiness: profile?.lineOfBusiness ?? "Professional - In General",
    periodLabel,
    periodEndDate,
    periodRefDate,
    payments: payments.map((p) => ({
      receivedAt: p.receivedAt,
      invoiceSerial: p.invoiceSerial,
      clientName: p.client.name,
      clientCountry: p.client.country,
      description: p.invoice?.description ?? p.notes ?? "Web development",
      grossPHP: p.grossPHP,
    })),
    expenses: expenses.map((e, i) => ({
      occurredAt: e.occurredAt,
      dvRef: dvRefs[i],
      orInvoiceNo: e.orInvoiceNo,
      payee: e.payee,
      payeeAddress: e.payeeAddress,
      payeeTin: e.payeeTin,
      description: e.description,
      category: e.category,
      amountPHP: e.amountPHP,
    })),
    uniqueCategories: seenCats,
    beginningCash,
  };

  try {
    const buffer = await renderToBuffer(
      React.createElement(MonthlyPackDocument, { data }) as unknown as React.ReactElement<DocumentProps>
    );

    const rawPrefix = profile?.fullName ? getPdfPrefix(profile.fullName) : "statements";
    const prefix = rawPrefix.replace(/[^A-Za-z0-9._-]/g, "_");
    const filename = `${prefix}-BS-IS-${to.replace(/-/g, "")}.pdf`;

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("PDF render error:", err);
    return new Response("PDF generation failed", { status: 500 });
  }
}
