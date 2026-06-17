/**
 * Regex-based field extractors for OCR text from receipt photos.
 * Optimised for Philippine receipts (BIR Official Receipts, delivery receipts, etc.).
 */

const MONTH_MAP: Record<string, string> = {
  january: "01", jan: "01",
  february: "02", feb: "02",
  march: "03", mar: "03",
  april: "04", apr: "04",
  may: "05",
  june: "06", jun: "06",
  july: "07", jul: "07",
  august: "08", aug: "08",
  september: "09", sep: "09", sept: "09",
  october: "10", oct: "10",
  november: "11", nov: "11",
  december: "12", dec: "12",
};

/**
 * Extract PHP amount from OCR text.
 * Returns the largest amount found — that is usually the TOTAL line.
 */
export function extractAmount(text: string): number | null {
  // Patterns ordered from most to least specific
  const patterns = [
    /TOTAL[:\s]*[₱P]?\s*([\d,]+\.?\d*)/gi,
    /AMOUNT[:\s]*[₱P]?\s*([\d,]+\.?\d*)/gi,
    /GRAND\s*TOTAL[:\s]*[₱P]?\s*([\d,]+\.?\d*)/gi,
    /[₱]\s*([\d,]+\.?\d*)/g,
    /PHP\s*([\d,]+\.?\d*)/gi,
    /\bP\s+([\d,]+\.\d{2})\b/g, // "P 1,500.00"
  ];

  const amounts: number[] = [];

  for (const pattern of patterns) {
    const matches = [...text.matchAll(pattern)];
    for (const m of matches) {
      const val = parseFloat(m[1].replace(/,/g, ""));
      if (!isNaN(val) && val > 0) amounts.push(val);
    }
  }

  if (amounts.length === 0) return null;
  return Math.max(...amounts);
}

/**
 * Extract a date from OCR text. Returns "YYYY-MM-DD" or null.
 * PH receipts commonly use: "Jan 15, 2025" / "01/15/2025" / "15-01-2025".
 */
export function extractDate(text: string): string | null {
  // ISO: 2025-01-15
  let m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // Month-name formats: "January 15, 2025" or "15 January 2025"
  // "Month DD, YYYY"
  m = text.match(
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2}),?\s+(\d{4})\b/i
  );
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    const day = m[2].padStart(2, "0");
    return `${m[3]}-${month}-${day}`;
  }

  // "DD Month YYYY"
  m = text.match(
    /\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{4})\b/i
  );
  if (m) {
    const day = m[1].padStart(2, "0");
    const month = MONTH_MAP[m[2].toLowerCase()];
    return `${m[3]}-${month}-${day}`;
  }

  // Numeric: MM/DD/YYYY or DD/MM/YYYY (ambiguous — prefer MM/DD)
  m = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) {
    const a = parseInt(m[1]);
    const b = parseInt(m[2]);
    const year = m[3];
    if (a > 12) {
      // definitely DD/MM
      return `${year}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    }
    // Assume MM/DD (common in PH)
    return `${year}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
  }

  // DD-MM-YYYY
  m = text.match(/\b(\d{2})-(\d{2})-(\d{4})\b/);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;

  return null;
}

/**
 * Extract vendor/business name from OCR text.
 * Usually appears on the first 1–3 non-blank, non-numeric lines.
 */
export function extractVendor(text: string): string | null {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => {
      if (l.length < 3) return false;
      if (/^\d/.test(l)) return false; // starts with a digit
      if (/^[^a-zA-Z]/.test(l)) return false; // starts with symbol
      return true;
    });

  // Skip common receipt header labels
  const skip = /^(official receipt|sales invoice|cash receipt|receipt|invoice|bill|or no|tin|address|date|tel|fax|email)/i;
  const vendor = lines.find((l) => !skip.test(l));
  return vendor ?? null;
}

/**
 * Extract PH TIN (format: XXX-XXX-XXX-XXXXX or XXX-XXX-XXX-000).
 */
export function extractTin(text: string): string | null {
  // Standard TIN
  let m = text.match(/\b(\d{3}-\d{3}-\d{3}-\d{5})\b/);
  if (m) return m[1];

  // Old 3-digit branch: XXX-XXX-XXX-000
  m = text.match(/\b(\d{3}-\d{3}-\d{3}-\d{3})\b/);
  if (m) return m[1];

  return null;
}

/**
 * Extract OR / Invoice number from OCR text.
 */
export function extractOrNo(text: string): string | null {
  const patterns = [
    /O\.?R\.?\s*(?:No\.?|Number|#)\s*[:\-]?\s*(\w[\w-]*)/i,
    /Invoice\s*(?:No\.?|Number|#)\s*[:\-]?\s*(\w[\w-]*)/i,
    /Receipt\s*(?:No\.?|Number|#)\s*[:\-]?\s*(\w[\w-]*)/i,
    /Ref(?:erence)?\s*(?:No\.?|Number|#)\s*[:\-]?\s*(\w[\w-]*)/i,
    /No\.\s*[:\-]?\s*(\d{4,})/i,
    /#\s*(\d{4,})/,
  ];

  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return null;
}
