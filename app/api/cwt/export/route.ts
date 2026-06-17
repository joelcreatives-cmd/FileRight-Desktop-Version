/**
 * GET /api/cwt/export?from=YYYY-MM-DD&to=YYYY-MM-DD&format=csv
 *
 * Export Creditable Withholding Tax certificates as CSV in a SAWT-shaped layout.
 * The Summary Alphalist of Withholding Taxes (SAWT) is required as an attachment
 * to the 1701Q / 1701A when the taxpayer claims 2307 credits.
 *
 * Real BIR submission uses a DAT/ESubmission format; this CSV mirrors the same
 * columns so it can be opened in eFPS Alphalist Data Entry Module or attached
 * to a 1701Q as a supporting schedule.
 */

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

function csvCell(v: string | number | null | undefined): string {
  if (v == null) return "";
  const s = String(v);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest): Promise<Response> {
  const url = new URL(req.url);
  const fromStr = url.searchParams.get("from");
  const toStr = url.searchParams.get("to");
  if (!fromStr || !toStr) {
    return new Response("Missing from/to params (YYYY-MM-DD)", { status: 400 });
  }
  const from = new Date(`${fromStr}T00:00:00.000Z`);
  const to = new Date(`${toStr}T23:59:59.999Z`);
  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    return new Response("Invalid date format — expected YYYY-MM-DD", { status: 400 });
  }

  const [profile, certs] = await Promise.all([
    prisma.taxpayerProfile.findFirst(),
    prisma.withholdingCertificate.findMany({
      where: { periodTo: { gte: from, lte: to } },
      orderBy: [{ periodFrom: "asc" }, { payorName: "asc" }],
    }),
  ]);

  // SAWT columns mirror BIR Alphalist Data Entry Module
  const headers = [
    "Payee TIN",
    "Payee Name",
    "Payor TIN",
    "Payor Name",
    "Payor Address",
    "Period From",
    "Period To",
    "ATC",
    "Income Payment (PHP)",
    "Tax Withheld (PHP)",
    "Certificate Ref",
  ];

  const totalIncome = certs.reduce((s, c) => s + c.incomePaymentPHP, 0);
  const totalWithheld = certs.reduce((s, c) => s + c.taxWithheldPHP, 0);

  const lines: string[] = [];
  lines.push(headers.map(csvCell).join(","));

  for (const c of certs) {
    lines.push(
      [
        profile?.tin ?? "",
        profile?.fullName ?? "",
        c.payorTin,
        c.payorName,
        c.payorAddress ?? "",
        ymd(c.periodFrom),
        ymd(c.periodTo),
        c.atc,
        c.incomePaymentPHP.toFixed(2),
        c.taxWithheldPHP.toFixed(2),
        c.certificateRef ?? "",
      ]
        .map(csvCell)
        .join(",")
    );
  }

  // Trailer row with totals
  lines.push(
    [
      "",
      "",
      "",
      "",
      `TOTAL (${certs.length} certificate${certs.length === 1 ? "" : "s"})`,
      "",
      "",
      "",
      totalIncome.toFixed(2),
      totalWithheld.toFixed(2),
      "",
    ]
      .map(csvCell)
      .join(",")
  );

  const csv = lines.join("\r\n") + "\r\n";
  const filename = `SAWT-${fromStr}-to-${toStr}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
