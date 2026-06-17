/**
 * POST /api/upload/parse
 *
 * Accepts a multipart upload (field name: "file"), runs the appropriate
 * parser (Wise CSV, generic bank CSV, PDF statement, or receipt OCR),
 * matches the results against existing DB records, and returns
 * a ParseResult JSON — nothing is written to the DB at this point.
 */

import { NextRequest, NextResponse } from "next/server";
import { unzipSync } from "fflate";
import { detectDocType } from "@/lib/imports/detect";
import { parseWiseCsv } from "@/lib/imports/parsers/wise";
import { parseBankCsv, detectDateOrder, type DateOrder } from "@/lib/imports/parsers/generic-csv";
import { matchRecordsToDb } from "@/lib/imports/matcher";
import { ocrReceipt } from "@/lib/ocr/receipt";
import type { ParsedRecord, ParseResult, VaultItem } from "@/lib/imports/types";
import crypto from "crypto";

export async function POST(req: NextRequest): Promise<NextResponse> {
  let file: File | null = null;

  try {
    const formData = await req.formData();
    file = formData.get("file") as File | null;
  } catch {
    return NextResponse.json({ error: "Could not read multipart form" }, { status: 400 });
  }

  if (!file) {
    return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const filename = file.name;
  const firstBytes = buffer.slice(0, 2048).toString("utf-8");

  const { docType, source } = detectDocType(filename, firstBytes);

  let records: ParsedRecord[] = [];
  const vaultItems: VaultItem[] = [];
  const warnings: string[] = [];

  try {
    switch (docType) {
      case "WISE_CSV":
        records = parseWiseCsv(buffer.toString("utf-8"));
        break;

      case "BDO_CSV":
      case "BPI_CSV":
      case "GENERIC_CSV":
        records = parseBankCsv(buffer.toString("utf-8"), source);
        break;

      case "RECEIPT_IMAGE": {
        records = await ocrReceipt(buffer);
        if (records.length > 0 && records[0].fxRateSource === "SERVICE_INVOICE") {
          // Recognised as a BIR Service Invoice → also queue it for the vault
          vaultItems.push({
            id: crypto.randomUUID(),
            filename,
            vaultDocType: "SERVICE_INVOICE",
            label: records[0].description,
            include: true,
            invoiceSerial: records[0].suggestedInvoiceSerial ?? null,
          });
        } else if (records.length === 0) {
          // Could not extract any transaction — treat as an unclassified vault document
          vaultItems.push({
            id: crypto.randomUUID(),
            filename,
            vaultDocType: null,
            label: filename,
            include: true,
            invoiceSerial: null,
          });
        }
        break;
      }

      case "PDF_STATEMENT":
        records = await parsePdfStatement(buffer, filename, warnings);
        if (records.length === 0) {
          // PDF had no parseable transactions — treat as vault document
          vaultItems.push({
            id: crypto.randomUUID(),
            filename,
            vaultDocType: null,
            label: filename,
            include: true,
            invoiceSerial: null,
          });
        }
        break;

      case "ZIP_ARCHIVE":
        records = await parseZipArchive(buffer, warnings);
        break;

      default:
        warnings.push(`Unrecognised file type — tried generic CSV parser`);
        records = parseBankCsv(buffer.toString("utf-8"), source);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    warnings.push(`Parser error: ${msg}`);
  }

  // Match parsed records to existing clients and invoices in the DB
  let matched: ParsedRecord[] = [];
  try {
    matched = await matchRecordsToDb(records);
  } catch {
    matched = records;
    warnings.push("Could not match records to existing DB entries — check DB connection");
  }

  const totalIncome = matched
    .filter((r) => r.type === "income" && r.include)
    .reduce((s, r) => s + r.grossPHP, 0);

  const totalExpenses = matched
    .filter((r) => r.type === "expense" && r.include)
    .reduce((s, r) => s + r.grossPHP, 0);

  const result: ParseResult = {
    docType,
    source,
    filename,
    records: matched,
    vaultItems,
    warnings,
    totalIncome,
    totalExpenses,
  };

  return NextResponse.json(result);
}

// ── ZIP archive extraction ────────────────────────────────────────────────────

async function parseZipArchive(
  buffer: Buffer,
  warnings: string[]
): Promise<ParsedRecord[]> {
  let entries: ReturnType<typeof unzipSync>;
  try {
    entries = unzipSync(new Uint8Array(buffer));
  } catch (err) {
    throw new Error(`Could not open ZIP: ${err instanceof Error ? err.message : String(err)}`);
  }

  const allRecords: ParsedRecord[] = [];
  const entryNames = Object.keys(entries);

  if (entryNames.length === 0) {
    warnings.push("ZIP archive is empty.");
    return [];
  }

  for (const entryName of entryNames) {
    // Skip directories and Mac metadata
    if (entryName.endsWith("/") || entryName.includes("__MACOSX") || entryName.startsWith(".")) {
      continue;
    }

    const baseName = entryName.split("/").pop() ?? entryName;
    if (baseName.startsWith(".")) continue;

    const entryData = entries[entryName];
    const entryBuffer = Buffer.from(entryData);
    if (entryBuffer.length === 0) continue;

    const firstBytes = entryBuffer.slice(0, 2048).toString("utf-8");
    const { docType: entryType, source: entrySource } = detectDocType(baseName, firstBytes);

    // Skip nested ZIPs to avoid recursion
    if (entryType === "ZIP_ARCHIVE") {
      warnings.push(`Skipped nested ZIP: ${baseName}`);
      continue;
    }

    try {
      let entryRecords: ParsedRecord[] = [];
      switch (entryType) {
        case "WISE_CSV":
          entryRecords = parseWiseCsv(entryBuffer.toString("utf-8"));
          break;
        case "BDO_CSV":
        case "BPI_CSV":
        case "GENERIC_CSV":
          entryRecords = parseBankCsv(entryBuffer.toString("utf-8"), entrySource);
          break;
        case "RECEIPT_IMAGE":
          entryRecords = await ocrReceipt(entryBuffer);
          break;
        case "PDF_STATEMENT":
          entryRecords = await parsePdfStatement(entryBuffer, baseName, warnings);
          break;
        default:
          // Try as generic CSV — might be a .txt export
          entryRecords = parseBankCsv(entryBuffer.toString("utf-8"), entrySource);
      }
      allRecords.push(...entryRecords);
    } catch (err) {
      warnings.push(
        `Skipped ${baseName}: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  return allRecords;
}

// ── PDF statement text extraction ────────────────────────────────────────────

async function parsePdfStatement(
  buffer: Buffer,
  filename: string,
  warnings: string[]
): Promise<ParsedRecord[]> {
  let text = "";

  try {
    // pdf-parse is in serverExternalPackages — import at call-time to avoid
    // bundling issues. The `require` is intentional here (no ESM default export
    // in v2 when imported this way).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse");
    const data = await pdfParse(buffer);
    text = data.text ?? "";
  } catch (err) {
    throw new Error(
      `PDF text extraction failed — ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!text.trim()) {
    warnings.push("PDF appears to be image-only (scanned). Export as CSV instead, or photograph each page as a receipt.");
    return [];
  }

  // Detect bank from content
  const textLower = text.toLowerCase();
  const pdfSource = textLower.includes("banco de oro") || textLower.includes("bdo")
    ? "BDO"
    : textLower.includes("bank of the philippine islands") || textLower.includes("bpi")
    ? "BPI"
    : textLower.includes("wise") || textLower.includes("transferwise")
    ? "WISE"
    : "PDF_STATEMENT";

  // Try to parse as a line-by-line bank statement
  const records = parseBankTextLines(text, pdfSource);

  if (records.length === 0) {
    warnings.push(
      `Could not extract transactions from ${filename}. ` +
      `Try downloading the CSV version of your statement instead.`
    );
  }

  return records;
}

/**
 * Parse bank statement text (extracted from a PDF) line by line.
 * Matches lines that start with a date followed by description and an amount.
 *
 * BDO PDF line example:
 *   "10/06/2025  INCOMING WIRE TRANSFER PADDLE.COM  112,793.28"
 */
function parseBankTextLines(text: string, source: string): ParsedRecord[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const records: ParsedRecord[] = [];

  // Match: date  [description]  amount
  const lineRe = /^(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\s+(.+?)\s+([\d,]+\.\d{2})$/;

  // First pass: scan dates to detect MDY vs DMY across the whole PDF.
  const dateSamples: string[] = [];
  for (const line of lines) {
    const m = line.match(lineRe);
    if (m) dateSamples.push(m[1]);
  }
  const dateOrder = detectDateOrder(dateSamples);

  for (const line of lines) {
    const m = line.match(lineRe);
    if (!m) continue;

    const date = parseStatementDate(m[1], dateOrder);
    if (!date) continue;

    const description = m[2].trim();
    const amount = parseFloat(m[3].replace(/,/g, ""));
    if (!amount || amount <= 0) continue;

    const descLower = description.toLowerCase();
    // A plain text statement has no debit/credit column, so direction must be
    // inferred from wording. Guard against booking OUTGOING money as income: an
    // explicit outflow phrase overrides any inflow keyword. Bare "wire transfer"
    // with no direction is treated as NOT income (left unchecked for review)
    // rather than guessed as taxable revenue.
    const looksOutflow =
      descLower.includes("withdrawal") ||
      descLower.includes("transfer to") ||
      descLower.includes("payment to") ||
      descLower.includes("wire transfer to") ||
      descLower.includes("debit") ||
      descLower.includes("purchase") ||
      descLower.includes("bill") ||
      descLower.includes(" fee");
    const looksInflow =
      descLower.includes("incoming") ||
      descLower.includes("deposit") ||
      descLower.includes("transfer in") ||
      descLower.includes("credit");
    const isIncome = looksInflow && !looksOutflow;

    records.push({
      id: crypto.randomUUID(),
      type: isIncome ? "income" : "expense",
      date,
      description,
      grossForeign: null,
      foreignCurrency: null,
      fxRate: null,
      fxRateSource: source,
      grossPHP: amount,
      reference: "",
      suggestedClientName: isIncome ? guessClient(description) : null,
      suggestedClientId: null,
      suggestedInvoiceSerial: null,
      suggestedCategory: isIncome ? null : guessCategory(description),
      confidence: 0.75,
      include: isIncome,
      needsFxRate: false,
    });
  }

  return records;
}

function parseStatementDate(s: string, order: DateOrder = "MDY"): string | null {
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  const a = parseInt(m[1], 10);
  const b = parseInt(m[2], 10);
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  // Self-disambiguate when one part can't be a month
  if (a > 12 && b <= 12) {
    return `${year}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
  }
  if (b > 12 && a <= 12) {
    return `${year}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
  }
  const month = order === "DMY" ? b : a;
  const day = order === "DMY" ? a : b;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function guessClient(desc: string): string | null {
  const d = desc.toUpperCase();
  if (d.includes("PADDLE")) return "Paddle";
  if (d.includes("BEAR NORTH")) return "Bear North Digital";
  const m = desc.match(/(?:wire transfer|incoming)\s+(.+)/i);
  return m ? m[1].trim().split(/\s+/).slice(0, 3).join(" ") : null;
}

function guessCategory(desc: string): string {
  const d = desc.toLowerCase();
  if (d.includes("fee") || d.includes("charge")) return "OTHER_SERVICES";
  if (d.includes("delivery") || d.includes("lbc")) return "TRANSPORTATION";
  if (d.includes("electric") || d.includes("water")) return "UTILITY";
  if (d.includes("internet") || d.includes("phone")) return "COMMUNICATION";
  return "OTHER";
}
