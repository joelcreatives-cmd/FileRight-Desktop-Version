/**
 * Generic bank CSV parser — handles BDO, BPI, Maya, GCash, and any
 * debit/credit columnar CSV format.
 *
 * BDO statement CSV:
 *   Date, Description, Ref. No., Debit, Credit, Balance
 *
 * BPI statement CSV:
 *   Transaction Date, Reference Number, Description, Debit Amount, Credit Amount, Balance
 *
 * Maya / GCash / generic:
 *   Various — we auto-detect date, debit, credit, and description columns.
 *
 * Many bank CSVs include a preamble (account name, date range, etc.) before
 * the actual column headers. We skip forward to find the header row.
 */

import Papa from "papaparse";
import type { ParsedRecord } from "../types";

// Column name candidates (all lowercase for matching)
const DATE_COLS = [
  "date", "transaction date", "transactiondate", "value date",
  "posting date", "trans date", "txn date",
];
const DESC_COLS = [
  "description", "particulars", "remarks", "memo", "details",
  "transaction description", "narrative", "purpose",
];
const REF_COLS = [
  "ref. no.", "ref no", "refno", "reference number", "reference",
  "transaction id", "txn id", "check number",
];
const DEBIT_COLS = [
  "debit", "debit amount", "withdrawal", "dr", "withdrawal amount",
  "debit (php)", "withdrawals",
];
const CREDIT_COLS = [
  "credit", "credit amount", "deposit", "cr", "deposit amount",
  "credit (php)", "deposits",
];

function findCol(headers: string[], candidates: string[]): string | null {
  for (const h of headers) {
    if (candidates.includes(h.toLowerCase().trim())) return h;
  }
  return null;
}

/**
 * Scan the first 25 lines to find the row that looks like a column header
 * (contains both a date-like word and a debit/credit-like word).
 */
function findHeaderLine(lines: string[]): number {
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const lower = lines[i].toLowerCase();
    const hasDate = DATE_COLS.some((c) => lower.includes(c));
    const hasMoney = DEBIT_COLS.some((c) => lower.includes(c)) ||
                     CREDIT_COLS.some((c) => lower.includes(c));
    if (hasDate && hasMoney) return i;
  }
  return 0;
}

export function parseBankCsv(csvText: string, source: string): ParsedRecord[] {
  const lines = csvText.split("\n");
  const headerLine = findHeaderLine(lines);
  const csvData = lines.slice(headerLine).join("\n");

  const result = Papa.parse<Record<string, string>>(csvData, {
    header: true,
    skipEmptyLines: true,
  });

  if (!result.data || result.data.length === 0) return [];

  const headers = Object.keys(result.data[0] ?? {});
  const dateCol = findCol(headers, DATE_COLS);
  const descCol = findCol(headers, DESC_COLS);
  const refCol = findCol(headers, REF_COLS);
  const debitCol = findCol(headers, DEBIT_COLS);
  const creditCol = findCol(headers, CREDIT_COLS);

  // Need at least date and description to do anything useful
  if (!dateCol || !descCol) return [];

  // Scan all date strings to decide whether /-separated dates are DD/MM or MM/DD.
  // BDO/BPI Philippine statements vary; if any row has a first component > 12 it
  // proves the format is DD/MM, otherwise we default to MM/DD (US-style export).
  const dateOrder = detectDateOrder(
    dateCol ? result.data.map((r) => r[dateCol] ?? "") : []
  );

  const records: ParsedRecord[] = [];

  for (const row of result.data) {
    const date = parseBankDate(row[dateCol] ?? "", dateOrder);
    if (!date) continue;

    const description = (row[descCol] ?? "").trim();
    const reference = refCol ? (row[refCol] ?? "").trim() : "";

    const creditStr = creditCol ? (row[creditCol] ?? "").replace(/[,\s₱]/g, "").trim() : "";
    const debitStr = debitCol ? (row[debitCol] ?? "").replace(/[,\s₱]/g, "").trim() : "";

    const credit = parseFloat(creditStr) || 0;
    const debit = parseFloat(debitStr) || 0;

    if (credit > 0) {
      records.push({
        id: crypto.randomUUID(),
        type: "income",
        date,
        description: description || "Bank deposit",
        grossForeign: null,
        foreignCurrency: null,
        fxRate: null,
        fxRateSource: source,
        grossPHP: credit,
        reference,
        suggestedClientName: guessClientFromDescription(description),
        suggestedClientId: null,
        suggestedInvoiceSerial: null,
        suggestedCategory: null,
        confidence: 0.8,
        include: true,
        needsFxRate: false,
      });
    }

    if (debit > 0) {
      records.push({
        id: crypto.randomUUID(),
        type: "expense",
        date,
        description: description || "Bank debit",
        grossForeign: null,
        foreignCurrency: null,
        fxRate: null,
        fxRateSource: source,
        grossPHP: debit,
        reference,
        suggestedClientName: null,
        suggestedClientId: null,
        suggestedInvoiceSerial: null,
        suggestedCategory: guessExpenseCategory(description),
        confidence: 0.7,
        include: false,
        needsFxRate: false,
      });
    }
  }

  return records;
}

export type DateOrder = "MDY" | "DMY";

/**
 * Inspect every date string in a column to decide MDY vs DMY.
 * Any sample with a first part > 12 proves DMY (e.g. "13/06/2025").
 * Any sample with a second part > 12 proves MDY (e.g. "06/13/2025").
 * Falls back to MDY if all samples are ambiguous (both parts ≤ 12).
 */
export function detectDateOrder(samples: string[]): DateOrder {
  let mdyEvidence = 0;
  let dmyEvidence = 0;
  for (const raw of samples) {
    const m = raw.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-]\d{2,4}/);
    if (!m) continue;
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    if (a > 12 && b <= 12) dmyEvidence++;
    else if (b > 12 && a <= 12) mdyEvidence++;
  }
  if (dmyEvidence > mdyEvidence) return "DMY";
  return "MDY";
}

function parseBankDate(s: string, order: DateOrder = "MDY"): string | null {
  s = s.trim();
  if (!s) return null;

  // ISO: 2025-10-06
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // Either MM/DD/YYYY or DD/MM/YYYY — disambiguated by `order` from column scan.
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    // Self-disambiguate when one part can't be a month
    if (a > 12 && b <= 12) {
      return `${yyyy}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    }
    if (b > 12 && a <= 12) {
      return `${yyyy}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
    }
    // Both ≤ 12 → use detected order
    const month = order === "DMY" ? b : a;
    const day = order === "DMY" ? a : b;
    return `${yyyy}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  // Hyphen-separated: same MDY/DMY ambiguity
  m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{2,4})/);
  if (m) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
    if (a > 12 && b <= 12) {
      return `${yyyy}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    }
    if (b > 12 && a <= 12) {
      return `${yyyy}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
    }
    const month = order === "DMY" ? b : a;
    const day = order === "DMY" ? a : b;
    return `${yyyy}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  return null;
}

function guessClientFromDescription(desc: string): string | null {
  if (!desc) return null;
  const d = desc.toUpperCase();
  if (d.includes("PADDLE")) return "Paddle";
  if (d.includes("BEAR NORTH")) return "Bear North Digital";

  // "INCOMING WIRE TRANSFER [CLIENT]"
  const wireMatch = desc.match(/(?:wire transfer|incoming transfer|telegraphic transfer)\s+(.+)/i);
  if (wireMatch) return wireMatch[1].trim().split(/\s+/).slice(0, 3).join(" ");

  return null;
}

function guessExpenseCategory(description: string): string {
  const d = description.toLowerCase();
  if (d.includes("fee") || d.includes("charge") || d.includes("service"))
    return "OTHER_SERVICES";
  if (d.includes("delivery") || d.includes("transport") || d.includes("lbc") || d.includes("courier"))
    return "TRANSPORTATION";
  if (d.includes("electric") || d.includes("meralco") || d.includes("water"))
    return "UTILITY";
  if (d.includes("internet") || d.includes("phone") || d.includes("mobile") || d.includes("pldt") || d.includes("globe"))
    return "COMMUNICATION";
  if (d.includes("accounting") || d.includes("bookkeep") || d.includes("professional"))
    return "PROFESSIONAL_FEES";
  return "OTHER";
}
