/**
 * POST /api/upload/commit
 *
 * Takes the user-reviewed ParsedRecord array and writes the selected rows
 * to the database as Payment and Expense records under one ImportBatch.
 *
 * For income records: finds or creates a Client, then creates a Payment
 * and optionally links it to a ServiceInvoice.
 *
 * For expense records: creates an Expense with the suggested category.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import crypto from "crypto";
import type { CommitPayload, CommitResult } from "@/lib/imports/types";

/**
 * Best-effort currency → country for newly created clients. Unambiguous currencies
 * map to their country; multi-country currencies (EUR) and unknowns are left blank
 * for the user to fill rather than mislabelled (previously everything that wasn't
 * USD/GBP was tagged "PH", turning foreign clients into domestic ones).
 */
const CURRENCY_COUNTRY: Record<string, string> = {
  PHP: "PH",
  USD: "USA",
  GBP: "UK",
  AUD: "Australia",
  SGD: "Singapore",
  HKD: "Hong Kong",
  CAD: "Canada",
  CHF: "Switzerland",
  JPY: "Japan",
  CNY: "China",
  EUR: "", // shared across many countries — don't guess
};

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: CommitPayload;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { source, filename, records } = body;

  const selectedRecords = records.filter((r) => r.include && r.type !== "fee");
  if (selectedRecords.length === 0) {
    return NextResponse.json({ error: "No records selected for import" }, { status: 400 });
  }

  const warnings: string[] = [];
  let paymentsCreated = 0;
  let expensesCreated = 0;

  // Deterministic fingerprint of the parsed rows. Lets us detect duplicate
  // imports of the same statement and gives the audit trail real content.
  const recordsFingerprint = records
    .map((r) => `${r.type}|${r.date}|${r.grossPHP}|${r.description}|${r.reference}`)
    .sort()
    .join("\n");
  const sha256 = crypto
    .createHash("sha256")
    .update(`${source}\n${filename}\n${recordsFingerprint}`)
    .digest("hex");

  // Duplicate-import guard: if the exact same statement (same parsed rows) was
  // already committed, refuse rather than silently double-booking revenue.
  const priorBatch = await prisma.importBatch.findFirst({ where: { sha256 } });
  if (priorBatch) {
    return NextResponse.json(
      {
        error:
          "This statement appears to have already been imported (identical rows detected). No records were added.",
      },
      { status: 409 }
    );
  }

  // Preload existing clients once for case-insensitive matching. SQLite/Prisma
  // can't do `mode: "insensitive"` on `equals`, so a raw query would be
  // case-sensitive and create "Paddle" vs "paddle" duplicates. Match in JS.
  const existingClients = await prisma.client.findMany({ select: { id: true, name: true } });
  const clientIdByName = new Map(
    existingClients.map((c) => [c.name.trim().toLowerCase(), c.id])
  );

  // Create the ImportBatch row first (audit trail). sha256 is @unique, so a
  // concurrent identical upload that slipped past the findFirst check above hits a
  // P2002 constraint error here — treat that as the same duplicate (409) rather
  // than a 500, closing the check-then-create race.
  let batch;
  try {
    batch = await prisma.importBatch.create({
      data: {
        source,
        filename,
        // We don't store the file again — it's already in memory. Use a placeholder path.
        filePath: `imports/${source}/${filename}`,
        sha256,
        rowCount: records.length,
        matchedCount: selectedRecords.filter((r) => r.suggestedClientId).length,
      },
    });
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "This statement appears to have already been imported (identical rows detected). No records were added.",
        },
        { status: 409 }
      );
    }
    throw err;
  }

  for (const record of selectedRecords) {
    try {
      if (record.type === "income") {
        let clientId = record.suggestedClientId;

        // Find or create client
        if (!clientId) {
          if (record.suggestedClientName) {
            // Case-insensitive exact match against the preloaded map (an exact
            // match avoids misattributing payments the way a `contains` match on a
            // short token like "Co" would). Falls through to create when no match.
            const nameKey = record.suggestedClientName.trim().toLowerCase();
            const existingId = clientIdByName.get(nameKey);
            if (existingId) {
              clientId = existingId;
            } else {
              const newClient = await prisma.client.create({
                data: {
                  name: record.suggestedClientName.trim(),
                  country: record.foreignCurrency
                    ? (CURRENCY_COUNTRY[record.foreignCurrency] ?? "")
                    : "PH",
                  defaultCurrency: record.foreignCurrency ?? "PHP",
                },
              });
              clientId = newClient.id;
              // Keep the map current so later rows in this batch reuse the new client.
              clientIdByName.set(nameKey, newClient.id);
            }
          } else {
            warnings.push(
              `Skipped income "${record.description}" (${record.date}) — no client identified`
            );
            continue;
          }
        }

        await prisma.payment.create({
          data: {
            receivedAt: new Date(record.date),
            clientId,
            grossForeign: record.grossForeign ?? record.grossPHP,
            currency: record.foreignCurrency ?? "PHP",
            fxRate: record.fxRate ?? 1,
            fxRateSource: record.fxRateSource,
            fxRateDate: new Date(record.date),
            grossPHP: record.grossPHP,
            bankFeesPHP: 0,
            invoiceSerial: record.suggestedInvoiceSerial ?? undefined,
            importBatchId: batch.id,
            notes: record.reference
              ? `Ref: ${record.reference}`
              : record.description,
          },
        });

        // Mark linked invoice as issued if it was still unused
        if (record.suggestedInvoiceSerial) {
          await prisma.serviceInvoice.updateMany({
            where: {
              serial: record.suggestedInvoiceSerial,
              status: "unused",
            },
            data: { status: "issued", clientId },
          });
        }

        paymentsCreated++;
      } else if (record.type === "expense") {
        await prisma.expense.create({
          data: {
            occurredAt: new Date(record.date),
            payee: record.suggestedClientName ?? record.description,
            category: record.suggestedCategory ?? "OTHER",
            description: record.description,
            amountPHP: record.grossPHP,
            orInvoiceNo: record.reference || undefined,
            importBatchId: batch.id,
          },
        });

        expensesCreated++;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      warnings.push(`Failed to save "${record.description}": ${msg}`);
    }
  }

  const result: CommitResult = {
    paymentsCreated,
    expensesCreated,
    batchId: batch.id,
    warnings,
  };

  return NextResponse.json(result);
}
