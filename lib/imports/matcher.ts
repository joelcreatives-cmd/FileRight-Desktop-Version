/**
 * Match parsed records to existing DB records (clients and service invoices).
 * Run server-side after parsing, before returning to the review UI.
 */

import { prisma } from "@/lib/db";
import type { ParsedRecord } from "./types";

const STOPWORDS = new Set([
  "the", "and", "of", "for", "co", "inc", "ltd", "llc", "pte", "corp",
  "company", "limited", "incorporated", "corporation", "philippines", "ph",
]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

function findClientByTokens(
  suggested: string,
  clients: Array<{ id: string; name: string }>
): { id: string; name: string } | null {
  const suggTokens = tokens(suggested);
  if (suggTokens.length === 0) return null;
  let best: { id: string; name: string; score: number } | null = null;
  for (const c of clients) {
    const cTokens = tokens(c.name);
    if (cTokens.length === 0) continue;
    const shared = cTokens.filter((t) => suggTokens.includes(t)).length;
    if (shared === 0) continue;
    const score = shared / Math.min(cTokens.length, suggTokens.length);
    // Require at least one strong token overlap (≥ 50% of the shorter side).
    if (score >= 0.5 && (!best || score > best.score)) {
      best = { id: c.id, name: c.name, score };
    }
  }
  return best ? { id: best.id, name: best.name } : null;
}

export async function matchRecordsToDb(records: ParsedRecord[]): Promise<ParsedRecord[]> {
  if (records.length === 0) return [];

  // Fetch all clients and unlinked unused/issued invoices once
  const [clients, invoices] = await Promise.all([
    prisma.client.findMany({ select: { id: true, name: true } }),
    prisma.serviceInvoice.findMany({
      where: {
        status: { in: ["unused", "issued"] },
        amountPHP: { not: null },
        // Only show invoices not already linked to a payment
        payments: { none: {} },
      },
      select: { serial: true, amountPHP: true, issuedAt: true, clientId: true },
    }),
  ]);

  return records.map((record) => {
    let suggestedClientId = record.suggestedClientId;
    let suggestedClientName = record.suggestedClientName;
    let suggestedInvoiceSerial = record.suggestedInvoiceSerial;

    // ── Client matching ──────────────────────────────────────────────────────
    // Use word-boundary matches to avoid substring false-positives.
    // "Co" must not match "Coca-Cola" — require shared word tokens of ≥ 3 chars.
    if (suggestedClientName && !suggestedClientId) {
      const matched = findClientByTokens(suggestedClientName, clients);
      if (matched) {
        suggestedClientId = matched.id;
        suggestedClientName = matched.name; // use canonical spelling
      }
    }

    // ── Invoice matching ─────────────────────────────────────────────────────
    // Only try to match income records with a known PHP amount
    if (record.type === "income" && record.grossPHP > 0 && !suggestedInvoiceSerial) {
      const recordDate = new Date(record.date);

      const matchedInv = invoices.find((inv) => {
        if (!inv.amountPHP) return false;

        // Amount within 0.5% tolerance (covers minor rounding)
        const amtDiff = Math.abs(inv.amountPHP - record.grossPHP) / record.grossPHP;
        if (amtDiff > 0.005) return false;

        // Date within 5 days (Wise settlement vs issuance can differ slightly)
        if (inv.issuedAt) {
          const daysDiff =
            Math.abs(inv.issuedAt.getTime() - recordDate.getTime()) /
            (1000 * 60 * 60 * 24);
          return daysDiff <= 5;
        }

        return true;
      });

      if (matchedInv) {
        suggestedInvoiceSerial = matchedInv.serial;
        // Prefer the client linked to the invoice if we didn't find one already
        if (!suggestedClientId && matchedInv.clientId) {
          const invClient = clients.find((c) => c.id === matchedInv.clientId);
          if (invClient) {
            suggestedClientId = invClient.id;
            suggestedClientName = invClient.name;
          }
        }
      }
    }

    return {
      ...record,
      suggestedClientId,
      suggestedClientName,
      suggestedInvoiceSerial,
    };
  });
}
