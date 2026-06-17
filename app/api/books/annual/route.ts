import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import React from "react";
import { prisma } from "@/lib/db";
import { AnnualPackDocument, type AnnualPackData } from "@/lib/pdf/annual-pack";
import { getAnnualFileSuffix } from "@/lib/profile-utils";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const yearStr = searchParams.get("year");

  if (!yearStr) {
    return new Response("Missing year param", { status: 400 });
  }

  const year = parseInt(yearStr, 10);
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));

  const [profile, payments, expenses, certs] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.payment.findMany({
      where: { receivedAt: { gte: yearStart, lt: yearEnd } },
      orderBy: { receivedAt: "asc" },
    }),
    prisma.expense.findMany({
      where: { occurredAt: { gte: yearStart, lt: yearEnd } },
      orderBy: { category: "asc" },
    }),
    prisma.withholdingCertificate.findMany({
      where: { periodTo: { gte: yearStart, lt: yearEnd } },
    }),
  ]);

  const totalCwt = certs.reduce((s, c) => s + c.taxWithheldPHP, 0);

  // Beginning cash = net income from prior years
  const [priorReceipts, priorExpenses] = await Promise.all([
    prisma.payment.aggregate({ _sum: { grossPHP: true }, where: { receivedAt: { lt: yearStart } } }),
    prisma.expense.aggregate({ _sum: { amountPHP: true }, where: { occurredAt: { lt: yearStart } } }),
  ]);
  const beginningCash = (priorReceipts._sum.grossPHP ?? 0) - (priorExpenses._sum.amountPHP ?? 0);

  const grossRevenue = payments.reduce((s, p) => s + p.grossPHP, 0);

  // Aggregate expenses by category
  const catMap: Record<string, number> = {};
  for (const e of expenses) {
    catMap[e.category] = (catMap[e.category] ?? 0) + e.amountPHP;
  }
  const expenseLines = Object.entries(catMap)
    .filter(([, v]) => v > 0)
    .map(([category, amount]) => ({ category, amount }));

  const totalExpenses = expenseLines.reduce((s, e) => s + e.amount, 0);

  const data: AnnualPackData = {
    fullName: profile?.fullName ?? "",
    tin: profile?.tin ?? "",
    address: profile?.registeredAddress ?? "",
    lineOfBusiness: profile?.lineOfBusiness ?? "Professional - In General",
    year,
    grossRevenue,
    expenseLines,
    totalExpenses,
    netIncome: grossRevenue - totalExpenses,
    beginningCash,
    totalCwt,
  };

  try {
    const buffer = await renderToBuffer(
      React.createElement(AnnualPackDocument, { data }) as unknown as React.ReactElement<DocumentProps>
    );

    const rawSuffix = profile?.fullName ? getAnnualFileSuffix(profile.fullName) : "TAXPAYER";
    // Strip anything that could break the Content-Disposition header.
    const suffix = rawSuffix.replace(/[^A-Za-z0-9._-]/g, "_");
    const filename = `${year}-FINANCIAL-STATEMENT-${suffix}.pdf`;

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
