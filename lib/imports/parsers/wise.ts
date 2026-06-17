/**
 * Wise (TransferWise) CSV statement parser.
 *
 * Wise exports two CSV formats depending on account type:
 *   Personal/Borderless:
 *     TransferWise ID, Date, Amount, Currency, Description, Payment Reference,
 *     Running Balance, Exchange From, Exchange To, Exchange Rate, Payer Name,
 *     Payee Name, Payee Account Number, Merchant, Card Last Four Digits,
 *     Card Holder Full Name, Attachment
 *
 *   Business (bulk transfers):
 *     ID, Status, Direction, Created on, Finished on, Source fee amount,
 *     Source fee currency, Source name, Source amount (after fees),
 *     Source currency, Target name, Target amount (after fees),
 *     Target currency, Exchange rate, Reference, Batch
 *
 * We normalize both formats to a common set of field names.
 */

import Papa from "papaparse";
import type { ParsedRecord } from "../types";

const HEADER_MAP: Record<string, string> = {
  "transferwise id": "id",
  "id": "id",
  "date": "date",
  "created on": "date",
  "finished on": "date",
  "amount": "amount",
  "source amount (after fees)": "amount",
  "currency": "currency",
  "source currency": "currency",
  "description": "description",
  "payment reference": "reference",
  "reference": "reference",
  "running balance": "balance",
  "exchange from": "exchangeFrom",
  "exchange to": "exchangeTo",
  "exchange rate": "exchangeRate",
  "payer name": "payerName",
  "source name": "payerName",
  "payee name": "payeeName",
  "target name": "payeeName",
  "merchant": "merchant",
  "status": "status",
  "direction": "direction",
  "batch": "batch",
};

function normalizeHeader(h: string): string {
  const lower = h.toLowerCase().trim();
  return HEADER_MAP[lower] ?? lower.replace(/\s+/g, "_");
}

export function parseWiseCsv(csvText: string): ParsedRecord[] {
  const result = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: normalizeHeader,
  });

  if (!result.data || result.data.length === 0) return [];

  const records: ParsedRecord[] = [];

  for (const row of result.data) {
    // Business format: skip non-completed rows
    const status = (row.status ?? "").toUpperCase();
    if (status && !["COMPLETED", "FUNDS_CONVERTED", ""].includes(status)) continue;

    const amountRaw = (row.amount ?? "0").replace(/,/g, "").trim();
    const amount = parseFloat(amountRaw);
    if (isNaN(amount) || amount === 0) continue;

    const currency = (row.currency ?? "PHP").toUpperCase().trim();
    const date = parseWiseDate(row.date ?? "");
    if (!date) continue;

    const description = [row.description, row.merchant, row.payerName]
      .filter(Boolean)
      .join(" — ")
      .trim();
    const reference = (row.reference ?? row.id ?? "").trim();
    const exchangeRate = parseFloat((row.exchangeRate ?? "0").replace(/,/g, ""));

    // Skip internal Wise currency conversion rows — they appear as negative in the
    // source currency and positive in the target currency. We only want the
    // original income credit, not the conversion bookkeeping entry.
    const descLower = description.toLowerCase();
    if (
      descLower.includes("currency conversion") ||
      descLower.includes("balance transfer") ||
      descLower.includes("auto-conversion") ||
      (descLower.includes("exchange") && descLower.includes("rate"))
    ) {
      continue;
    }

    if (amount > 0) {
      // Credit: this is income
      let grossPHP = 0;
      let grossForeign: number | null = null;
      let foreignCurrency: string | null = null;
      let fxRate: number | null = null;
      let fxRateSource = "WISE";
      let needsFxRate = false;

      if (currency === "PHP") {
        grossPHP = amount;
      } else {
        grossForeign = amount;
        foreignCurrency = currency;
        if (exchangeRate > 0) {
          fxRate = exchangeRate;
          grossPHP = amount * exchangeRate;
        } else {
          // Need to look up BSP rate — flag for user review
          needsFxRate = true;
          grossPHP = 0;
          fxRateSource = "BSP";
        }
      }

      records.push({
        id: crypto.randomUUID(),
        type: "income",
        date,
        description: description || "Incoming transfer",
        grossForeign,
        foreignCurrency,
        fxRate,
        fxRateSource,
        grossPHP,
        reference,
        suggestedClientName: guessClientName(description),
        suggestedClientId: null,
        suggestedInvoiceSerial: null,
        suggestedCategory: null,
        confidence: 0.9,
        include: true,
        needsFxRate,
      });
    } else {
      // Debit: fee or expense
      const absAmount = Math.abs(amount);
      const isFee = descLower.includes("fee") || descLower.includes("service charge");

      let grossPHP = 0;
      if (currency === "PHP") {
        grossPHP = absAmount;
      } else if (exchangeRate > 0) {
        grossPHP = absAmount * exchangeRate;
      } else {
        grossPHP = absAmount; // approximate; flag for review
      }

      records.push({
        id: crypto.randomUUID(),
        type: isFee ? "fee" : "expense",
        date,
        description: description || "Debit",
        grossForeign: currency !== "PHP" ? absAmount : null,
        foreignCurrency: currency !== "PHP" ? currency : null,
        fxRate: exchangeRate > 0 ? exchangeRate : null,
        fxRateSource: "WISE",
        grossPHP,
        reference,
        suggestedClientName: null,
        suggestedClientId: null,
        suggestedInvoiceSerial: null,
        suggestedCategory: guessExpenseCategory(description),
        confidence: 0.7,
        include: false, // fees/debits start unchecked for safety
        needsFxRate: false,
      });
    }
  }

  return records;
}

/** Parse the various date formats Wise uses. Returns "YYYY-MM-DD" or null. */
function parseWiseDate(s: string): string | null {
  s = s.trim();
  if (!s) return null;

  // ISO: "2025-10-06" or "2025-10-06 14:30:00 UTC"
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // US/Wise business: "10-06-2025" (MM-DD-YYYY) or "10/06/2025"
  m = s.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})/);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;

  return null;
}

function guessClientName(description: string): string | null {
  if (!description) return null;
  const d = description.toUpperCase();

  if (d.includes("PADDLE")) return "Paddle";
  if (d.includes("BEAR NORTH")) return "Bear North Digital";

  // "Transfer from [NAME]", "Payment from [NAME]"
  const fromMatch = description.match(/(?:from|sender|by)[:\s]+(.+)/i);
  if (fromMatch) return fromMatch[1].trim().split(/\s+/).slice(0, 3).join(" ");

  // First 3 meaningful words
  return description.split(/\s+/).slice(0, 3).join(" ") || null;
}

function guessExpenseCategory(description: string): string {
  const d = description.toLowerCase();
  if (d.includes("accounting") || d.includes("bookkeep") || d.includes("professional"))
    return "PROFESSIONAL_FEES";
  if (d.includes("delivery") || d.includes("courier") || d.includes("lbc") || d.includes("transport"))
    return "TRANSPORTATION";
  if (d.includes("electric") || d.includes("meralco") || d.includes("water") || d.includes("utility"))
    return "UTILITY";
  if (d.includes("internet") || d.includes("phone") || d.includes("mobile") || d.includes("pldt") || d.includes("globe"))
    return "COMMUNICATION";
  if (d.includes("office") || d.includes("supplies"))
    return "OFFICE_SUPPLIES";
  if (d.includes("fee") || d.includes("charge") || d.includes("service"))
    return "OTHER_SERVICES";
  return "OTHER";
}
