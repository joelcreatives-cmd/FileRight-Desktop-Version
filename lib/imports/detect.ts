/**
 * Detect what kind of document was uploaded so we can route it to the right parser.
 * Detection is based on file extension + the first ~1 KB of content (for CSVs).
 */

export type DocType =
  | "WISE_CSV"
  | "BDO_CSV"
  | "BPI_CSV"
  | "GENERIC_CSV"
  | "PDF_STATEMENT"
  | "RECEIPT_IMAGE"
  | "ZIP_ARCHIVE";

export interface DetectResult {
  docType: DocType;
  /** Stored in ImportBatch.source */
  source: string;
}

export function detectDocType(filename: string, firstBytes: string): DetectResult {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const fn = filename.toLowerCase();

  // ZIP archive
  if (ext === "zip") {
    return { docType: "ZIP_ARCHIVE", source: "ZIP" };
  }

  // Images → OCR
  if (["jpg", "jpeg", "png", "webp", "heic", "heif", "bmp", "tiff"].includes(ext)) {
    return { docType: "RECEIPT_IMAGE", source: "RECEIPT_OCR" };
  }

  // PDF → bank statement text extraction
  if (ext === "pdf") {
    return { docType: "PDF_STATEMENT", source: detectPdfSource(fn) };
  }

  // CSV / TXT → check header row
  if (["csv", "txt"].includes(ext)) {
    const firstLine = firstBytes.split("\n")[0].toLowerCase();

    // Wise: header starts with "transferwise id" or "id" column + "amount" + "currency"
    if (
      firstLine.includes("transferwise") ||
      firstLine.includes("wise") ||
      fn.includes("wise") ||
      (firstLine.includes("exchange rate") && firstLine.includes("payer name"))
    ) {
      return { docType: "WISE_CSV", source: "WISE" };
    }

    // BDO: "ref. no." is distinctive
    if (fn.includes("bdo") || firstLine.includes("ref. no.")) {
      return { docType: "BDO_CSV", source: "BDO" };
    }

    // BPI
    if (fn.includes("bpi") || firstLine.includes("bpi")) {
      return { docType: "BPI_CSV", source: "BPI" };
    }

    // Maya / GCash / generic
    if (fn.includes("maya") || firstLine.includes("maya")) {
      return { docType: "GENERIC_CSV", source: "MAYA" };
    }
    if (fn.includes("gcash") || firstLine.includes("gcash")) {
      return { docType: "GENERIC_CSV", source: "GCASH" };
    }
    if (fn.includes("payoneer") || firstLine.includes("payoneer")) {
      return { docType: "GENERIC_CSV", source: "PAYONEER" };
    }

    return { docType: "GENERIC_CSV", source: "GENERIC_CSV" };
  }

  // Unknown extension — try as generic CSV
  return { docType: "GENERIC_CSV", source: "GENERIC_CSV" };
}

function detectPdfSource(filename: string): string {
  if (filename.includes("wise")) return "WISE";
  if (filename.includes("bdo")) return "BDO";
  if (filename.includes("bpi")) return "BPI";
  if (filename.includes("maya")) return "MAYA";
  if (filename.includes("gcash")) return "GCASH";
  return "PDF_STATEMENT";
}
