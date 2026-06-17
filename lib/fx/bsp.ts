/**
 * BSP Reference Exchange Rate fetcher.
 *
 * Attempts to scrape the BSP reference rate for a given date and currency from
 * https://www.bsp.gov.ph/statistics/bbe/refrate.asp (POST with dateref=MM/DD/YYYY).
 *
 * Returns null if the rate cannot be determined (BSP unavailable, no data for
 * the date, or HTML structure changed). The caller should fall back to manual
 * entry or opening the BSP website.
 *
 * This module is server-only — it must not be imported from client components.
 */
import "server-only";

const BSP_URL = "https://www.bsp.gov.ph/statistics/bbe/refrate.asp";

/**
 * How BSP labels each currency in their HTML table.
 * The list covers the currencies supported by the Add Payment dialog.
 */
const BSP_LABELS: Record<string, string[]> = {
  USD: ["US DOLLAR", "U.S. DOLLAR", "UNITED STATES DOLLAR"],
  GBP: ["POUND STERLING", "UK POUND STERLING", "BRITISH POUND"],
  EUR: ["EURO"],
  JPY: ["JAPANESE YEN"],
  AUD: ["AUSTRALIAN DOLLAR"],
  SGD: ["SINGAPORE DOLLAR"],
  HKD: ["HONG KONG DOLLAR"],
  CAD: ["CANADIAN DOLLAR"],
  CHF: ["SWISS FRANC"],
  CNY: ["CHINESE YUAN RENMINBI", "CHINESE YUAN", "RENMINBI"],
};

/**
 * Attempt to scrape the BSP reference exchange rate for a given date and currency.
 *
 * @param date     UTC date for the rate lookup (time component ignored).
 * @param currency ISO 4217 currency code (e.g. "USD", "GBP").
 * @returns The PHP equivalent of 1 unit of the foreign currency, or null.
 */
export async function scrapeBspRate(
  date: Date,
  currency: string
): Promise<number | null> {
  const upper = currency.toUpperCase();
  if (upper === "PHP") return 1;

  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const y = date.getUTCFullYear();
  const dateStr = `${m}/${d}/${y}`;

  let html: string;
  try {
    const res = await fetch(BSP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent":
          "Mozilla/5.0 (compatible; FileRight/1.0; +https://github.com/joelcreatives-cmd/FileRight)",
        Referer: BSP_URL,
        Accept: "text/html,application/xhtml+xml",
      },
      body: `dateref=${encodeURIComponent(dateStr)}`,
      // 12-second timeout; BSP can be slow
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }

  const labels = BSP_LABELS[upper] ?? [upper];
  for (const label of labels) {
    const rate = parseRateFromHtml(html, label);
    if (rate !== null) return rate;
  }
  return null;
}

/**
 * Extract the rate for a given currency label from the BSP HTML page.
 *
 * BSP's table typically looks like:
 *   <td>US DOLLAR</td><td>57.50</td><td>57.70</td><td>57.60</td>
 * where the last column (or sometimes the first numeric column) is the
 * reference rate. We take the last PHP-plausible number in the same <tr>
 * as the currency label.
 */
function parseRateFromHtml(html: string, currencyLabel: string): number | null {
  const escaped = currencyLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Find the <tr> that contains the currency label
  const rowPattern = new RegExp(
    `<tr[^>]*>[\\s\\S]*?${escaped}[\\s\\S]*?</tr>`,
    "i"
  );
  const rowMatch = html.match(rowPattern);
  if (!rowMatch) return null;

  const row = rowMatch[0];

  // Extract all numeric cell values from the row (strip commas, e.g. "1,234.56")
  const cellPattern = /<td[^>]*>\s*([\d,]+\.?\d*)\s*<\/td>/gi;
  const numbers: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = cellPattern.exec(row)) !== null) {
    const n = parseFloat(m[1].replace(/,/g, ""));
    if (!isNaN(n) && n > 0) numbers.push(n);
  }

  if (numbers.length === 0) return null;

  // The reference rate is usually the last column; validate it's in a plausible
  // PHP-to-foreign range (PHP weakens to ~120 vs USD at most historically).
  const candidate = numbers[numbers.length - 1];
  if (candidate < 0.5 || candidate > 120_000) return null;

  return Math.round(candidate * 10000) / 10000; // 4 decimal places
}
