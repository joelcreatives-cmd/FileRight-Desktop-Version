/**
 * Vault document type registry — shared between server and client components.
 * Must NOT be in a "use client" file.
 */

export const VAULT_DOC_TYPES: Array<[string, string]> = [
  ["SERVICE_INVOICE", "Service Invoice — physical BIR bound book (logs payment automatically)"],
  ["BIR_1901", "BIR Form 1901 — Original registration (stamped)"],
  ["COR", "COR — Certificate of Registration (current, with 8% error)"],
  ["COR_CORRECTED", "COR — Corrected (after 1905 is processed)"],
  ["BIR_1905", "BIR Form 1905 — 8% election correction (stamped acknowledgment)"],
  ["ATP", "ATP — Authority to Print invoices"],
  ["BOA_STAMP", "Books of Accounts — RDO stamp page"],
  ["FILING_RECEIPT", "Filing receipt — eBIRForms Tax Return Receipt Confirmation"],
  ["PAYMENT_REF", "Payment reference — BIR payment confirmation"],
  ["W8BEN", "W-8BEN — Foreign-client tax form"],
  ["CONTRACT", "Client contract"],
  ["BANK_STATEMENT", "Bank statement"],
  ["FS", "Financial statements"],
  ["OTHER", "Other document"],
];

/** Lookup map: type → human label */
export const VAULT_TYPE_LABEL = new Map<string, string>(VAULT_DOC_TYPES);
