/**
 * Utilities for deriving display values from TaxpayerProfile.fullName.
 * BIR stores names as "LAST, FIRST [SUFFIX] MIDDLE" (e.g. "DELA CRUZ, JUAN P. SANTOS").
 * Falls back gracefully to plain "FIRST LAST" format.
 */

const SUFFIXES = new Set(["JR.", "SR.", "II", "III", "IV", "V"]);

function splitBirName(fullName: string): { last: string; given: string[] } {
  const upper = fullName.trim().toUpperCase();
  if (upper.includes(",")) {
    const comma = upper.indexOf(",");
    const last = upper.slice(0, comma).trim();
    const givenRaw = upper.slice(comma + 1).trim();
    const given = givenRaw.split(/\s+/).filter((w) => !SUFFIXES.has(w));
    return { last, given };
  }
  const parts = upper.split(/\s+/);
  return { last: parts[parts.length - 1] ?? "", given: parts.slice(0, -1) };
}

/** "JD" from "DELA CRUZ, JUAN P. SANTOS" */
export function getInitials(fullName: string): string {
  const { last, given } = splitBirName(fullName);
  const f = given[0]?.charAt(0) ?? "";
  const l = last.charAt(0);
  return (f + l).toUpperCase() || "?";
}

/** "Juan" from "DELA CRUZ, JUAN P. SANTOS" */
export function getFirstName(fullName: string): string {
  const { given } = splitBirName(fullName);
  const word = given[0] ?? fullName.split(/\s+/)[0] ?? fullName;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Short prefix for PDF filenames.
 * "JPDela cruz" from "DELA CRUZ, JUAN P. SANTOS"
 * (first-initial + middle-initial + TitleCased-last-name)
 */
export function getPdfPrefix(fullName: string): string {
  const { last, given } = splitBirName(fullName);
  const fi = given[0]?.charAt(0) ?? "";
  const mi = given[1]?.charAt(0) ?? "";
  const lastName = last.charAt(0).toUpperCase() + last.slice(1).toLowerCase();
  return `${fi}${mi}${lastName}`;
}

/**
 * Uppercased hyphenated first+last for annual filename.
 * "JUAN-DELA CRUZ" from "DELA CRUZ, JUAN P. SANTOS"
 */
export function getAnnualFileSuffix(fullName: string): string {
  const { last, given } = splitBirName(fullName);
  const firstName = given[0] ?? "UNKNOWN";
  return `${firstName}-${last}`;
}

/**
 * Human-readable "First Last" for UI display.
 * "Juan Dela cruz" from "DELA CRUZ, JUAN P. SANTOS"
 */
export function getDisplayName(fullName: string): string {
  const { last, given } = splitBirName(fullName);
  const firstName = given[0] ?? "";
  const titleFirst = firstName.charAt(0).toUpperCase() + firstName.slice(1).toLowerCase();
  const titleLast = last.charAt(0).toUpperCase() + last.slice(1).toLowerCase();
  return `${titleFirst} ${titleLast}`.trim();
}

/**
 * Full name in title case for signatures/footers — preserves suffixes and middle name.
 * "Juan P. Santos Dela cruz" from "DELA CRUZ, JUAN P. SANTOS"
 */
export function getSignatureName(fullName: string): string {
  const upper = fullName.trim().toUpperCase();
  if (!upper.includes(",")) {
    // Plain "FIRST MIDDLE LAST" — just title-case each word
    return upper
      .split(/\s+/)
      .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
      .join(" ");
  }
  const comma = upper.indexOf(",");
  const last = upper.slice(0, comma).trim();
  const given = upper.slice(comma + 1).trim();

  const titleCase = (w: string) =>
    SUFFIXES.has(w)
      ? w.charAt(0) + w.slice(1).toLowerCase() // "Jr.", "Sr."
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

  const titleLast = titleCase(last);
  const titleGiven = given.split(/\s+/).map(titleCase).join(" ");
  return `${titleGiven} ${titleLast}`.trim();
}

/**
 * Convert an ALL-CAPS BIR string to title case for display.
 * "SAN FERNANDO LA UNION" → "San Fernando La Union"
 * Leaves numbers, TINs, and already-mixed-case strings untouched.
 */
export function titleCase(str: string): string {
  if (!str) return str;
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Convert the stored regime code to a short human-readable label.
 * "EIGHT_PERCENT" → "8% Flat Rate"
 * "GRADUATED"     → "Graduated"
 */
export function getRegimeLabel(regime: string): string {
  switch (regime) {
    case "EIGHT_PERCENT": return "8% Flat Rate";
    case "GRADUATED":     return "Graduated";
    default:              return regime;
  }
}

/**
 * Convert the stored taxpayer type code to the BIR label shown on the COR.
 * "PROFESSIONAL_IN_GENERAL" → "Professional - In General"
 */
export function getTaxpayerTypeLabel(taxpayerType: string): string {
  switch (taxpayerType) {
    case "PROFESSIONAL_IN_GENERAL":       return "Professional - In General";
    case "SELF_EMPLOYED":                 return "Self-Employed";
    case "MIXED_INCOME":                  return "Mixed Income Earner";
    case "CORPORATION":                   return "Corporation";
    case "PARTNERSHIP":                   return "Partnership";
    case "NON_INDIVIDUAL":                return "Non-Individual";
    default:
      // Fallback: underscores → spaces, title-case each word
      return taxpayerType
        .replace(/_/g, " ")
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
  }
}
