/**
 * Shared types for the document import pipeline.
 * Safe to import from both server (parsers, API routes) and client (upload page).
 */

export interface ParsedRecord {
  /** Temporary UUID used to track the row in the review table. */
  id: string;
  type: "income" | "expense" | "fee";
  /** ISO date string "YYYY-MM-DD" */
  date: string;
  description: string;
  /** Original foreign-currency amount (null if the source is already PHP). */
  grossForeign: number | null;
  /** "USD" | "GBP" | null */
  foreignCurrency: string | null;
  /** Exchange rate: 1 unit foreign = X PHP. */
  fxRate: number | null;
  /** Where the rate came from: "WISE" | "BDO" | "BPI" | "BSP" | "MANUAL" */
  fxRateSource: string;
  /** PHP amount. May be 0 if fxRate is unknown — flagged by needsFxRate. */
  grossPHP: number;
  /** Transaction reference from the source statement. */
  reference: string;
  /** Best-guess client name from statement description. */
  suggestedClientName: string | null;
  /** Populated by matcher: existing Client.id if a match was found in the DB. */
  suggestedClientId: string | null;
  /** Populated by matcher: ServiceInvoice.serial if amount+date matched an unused invoice. */
  suggestedInvoiceSerial: string | null;
  /** BIR expense category for expense rows. */
  suggestedCategory: string | null;
  /** 0–1 parser confidence. */
  confidence: number;
  /** Whether this row is selected for import (user can toggle). */
  include: boolean;
  /** True when grossPHP is 0 because no FX rate was available. */
  needsFxRate: boolean;
}

/**
 * A file that should be saved to the Vault (document archival).
 * Returned alongside ParsedRecord[] so the unified upload page can handle both.
 */
export interface VaultItem {
  /** Temp ID — client uses this to look up the original File object by filename. */
  id: string;
  /** Original filename as uploaded. */
  filename: string;
  /**
   * Detected vault doc type (e.g. "SERVICE_INVOICE", "COR", "ATP").
   * null = app could not detect; user must pick from the selector.
   */
  vaultDocType: string | null;
  /** Human-readable label shown in the review table. */
  label: string;
  /** Whether to include in the save. */
  include: boolean;
  /**
   * If this vault item was auto-detected as a service invoice,
   * the serial number extracted from the image (for auto-payment linking).
   */
  invoiceSerial?: string | null;
}

export interface ParseResult {
  docType: string;
  source: string;
  filename: string;
  records: ParsedRecord[];
  /** Documents detected that should go to the Vault. */
  vaultItems: VaultItem[];
  warnings: string[];
  totalIncome: number;
  totalExpenses: number;
}

export interface CommitPayload {
  source: string;
  filename: string;
  records: ParsedRecord[];
}

export interface CommitResult {
  paymentsCreated: number;
  expensesCreated: number;
  batchId: string;
  warnings: string[];
}
