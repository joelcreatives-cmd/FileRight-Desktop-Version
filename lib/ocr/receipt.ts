/**
 * Tesseract.js OCR wrapper for receipt photos.
 * Runs server-side in Node.js (route handler) — never in the browser.
 *
 * First run: downloads ~22 MB of English training data to a local cache
 * directory. Subsequent runs are fast.
 */

import fs from "node:fs";
import path from "node:path";
import type { ParsedRecord } from "@/lib/imports/types";
import { todayIsoPh } from "@/lib/format";
import { dataDir } from "@/lib/app-paths";
import {
  extractAmount,
  extractDate,
  extractVendor,
  extractTin,
  extractOrNo,
} from "./extractors";

/**
 * Detect if OCR text is a BIR Service Invoice (as opposed to a regular expense receipt).
 * Key signals: "SERVICE INVOICE", "NON-VAT", known TIN, serial "Nº" pattern.
 */
function isServiceInvoice(text: string): boolean {
  const t = text.toUpperCase();
  return (
    t.includes("SERVICE INVOICE") ||
    (t.includes("NON-VAT") && t.includes("TIN")) ||
    /N[Oº°]\s*[\.\:]?\s*\d{4}/.test(text) // serial pattern: Nº 0005
  );
}

/**
 * Extract serial number from BIR Service Invoice OCR text.
 * Looks for patterns like "Nº 0005", "No. 0005", "N° 0005".
 */
function extractSerial(text: string): string | null {
  const m = text.match(/N[Oo°º]\s*[\.\:]?\s*0*(\d{1,4})/);
  if (!m) return null;
  return m[1].padStart(4, "0");
}

/**
 * Extract client (Registered Name) from BIR Service Invoice OCR text.
 */
function extractClientFromInvoice(text: string): string | null {
  // "Registered Name : Paddle.com Market Ltd"
  const m = text.match(/Registered\s+Name\s*[:\-]\s*(.+)/i);
  if (m) return m[1].trim().split("\n")[0].trim();
  // "SOLD TO" section — grab next non-empty line
  const soldTo = text.match(/SOLD\s+TO\s*[:\-]?\s*\n(.+)/i);
  if (soldTo) return soldTo[1].trim();
  return null;
}

/**
 * Extract "Total Amount Due" from a BIR Service Invoice — this is the income amount.
 */
function extractInvoiceAmount(text: string): number | null {
  // "TOTAL AMOUNT DUE 6,081.28" or "Total Sales 6,081.28"
  const patterns = [
    /TOTAL\s+AMOUNT\s+DUE\s+([\d,]+\.\d{2})/i,
    /TOTAL\s+SALES\s+([\d,]+\.\d{2})/i,
    /AMOUNT\s+DUE\s+([\d,]+\.\d{2})/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return parseFloat(m[1].replace(/,/g, ""));
  }
  return null;
}

function guessCategory(vendor: string): string {
  const v = vendor.toLowerCase();
  if (v.includes("lbc") || v.includes("courier") || v.includes("delivery") || v.includes("jrs"))
    return "TRANSPORTATION";
  if (v.includes("meralco") || v.includes("electric") || v.includes("water") || v.includes("maynilad"))
    return "UTILITY";
  if (v.includes("pldt") || v.includes("globe") || v.includes("smart") || v.includes("internet"))
    return "COMMUNICATION";
  if (v.includes("accounting") || v.includes("bookkeep") || v.includes("marvelous grace"))
    return "PROFESSIONAL_FEES";
  if (v.includes("office") || v.includes("national bookstore") || v.includes("supplies"))
    return "OFFICE_SUPPLIES";
  return "OTHER";
}

export async function ocrReceipt(
  imageBuffer: Buffer,
): Promise<ParsedRecord[]> {
  let text = "";

  try {
    // Dynamic import keeps tesseract.js out of the build graph entirely.
    // It is loaded only when this function is actually called.
    const { createWorker } = await import("tesseract.js");

    // Offline OCR: when the desktop shell points us at a bundled model
    // (FILERIGHT_TESSDATA_DIR), pre-seed Tesseract's cache with it and read from
    // there — no CDN download. Falls back to the default CDN fetch otherwise
    // (e.g. plain web dev), so behaviour is unchanged outside the desktop app.
    const tessDir = process.env.FILERIGHT_TESSDATA_DIR;
    let options: Record<string, unknown> = { logger: () => {} };
    if (tessDir && fs.existsSync(path.join(tessDir, "eng.traineddata"))) {
      const cacheDir = path.join(dataDir(), "tessdata");
      fs.mkdirSync(cacheDir, { recursive: true });
      const cached = path.join(cacheDir, "eng.traineddata");
      if (!fs.existsSync(cached)) {
        fs.copyFileSync(path.join(tessDir, "eng.traineddata"), cached);
      }
      // cacheMethod "readOnly" + a pre-seeded cache file = read locally, never fetch.
      options = {
        logger: () => {},
        cachePath: cacheDir,
        cacheMethod: "readOnly",
        langPath: tessDir,
        gzip: false,
      };
    }

    const worker = await createWorker(
      "eng",
      1,
      options as unknown as Parameters<typeof createWorker>[2],
    );

    const { data } = await worker.recognize(imageBuffer);
    text = data.text ?? "";
    await worker.terminate();
  } catch (err) {
    throw new Error(
      `OCR failed — ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!text.trim()) return [];

  // ── BIR Service Invoice (income) ─────────────────────────────────────────
  if (isServiceInvoice(text)) {
    const amount = extractInvoiceAmount(text) ?? extractAmount(text);
    if (!amount) return [];

    const date = extractDate(text) ?? todayIsoPh();
    const serial = extractSerial(text);
    const clientName = extractClientFromInvoice(text);

    return [
      {
        id: crypto.randomUUID(),
        type: "income",
        date,
        description: [
          "Service Invoice",
          serial ? `#${serial}` : null,
          clientName ?? null,
        ].filter(Boolean).join(" · "),
        grossForeign: null,
        foreignCurrency: null,
        fxRate: null,
        fxRateSource: "SERVICE_INVOICE",
        grossPHP: amount,
        reference: serial ?? "",
        suggestedClientName: clientName,
        suggestedClientId: null,
        suggestedInvoiceSerial: serial,
        suggestedCategory: null,
        confidence: 0.85,
        include: true,
        needsFxRate: false,
      },
    ];
  }

  // ── Regular expense receipt ───────────────────────────────────────────────
  const amount = extractAmount(text);
  if (!amount) return []; // Cannot create a meaningful record without an amount

  const date = extractDate(text) ?? todayIsoPh();
  const vendor = extractVendor(text);
  const tin = extractTin(text);
  const orNo = extractOrNo(text);

  return [
    {
      id: crypto.randomUUID(),
      type: "expense",
      date,
      description: [vendor, tin ? `TIN ${tin}` : null].filter(Boolean).join(" · ") || "Receipt",
      grossForeign: null,
      foreignCurrency: null,
      fxRate: null,
      fxRateSource: "MANUAL",
      grossPHP: amount,
      reference: orNo ?? "",
      suggestedClientName: vendor,
      suggestedClientId: null,
      suggestedInvoiceSerial: null,
      suggestedCategory: guessCategory(vendor ?? ""),
      confidence: 0.75,
      include: true,
      needsFxRate: false,
    },
  ];
}
