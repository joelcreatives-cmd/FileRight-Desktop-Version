/**
 * Monthly financial statements pack: CRJ → CDJ → GL → IS → BS (5 pages, landscape+portrait mix).
 */
import React from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { getSignatureName } from "@/lib/profile-utils";

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface MPayment {
  receivedAt: Date;
  invoiceSerial: string | null;
  clientName: string;
  clientCountry: string;
  description: string | null;
  grossPHP: number;
}

export interface MExpense {
  occurredAt: Date;
  dvRef: string;       // DV#0001
  orInvoiceNo: string | null;
  payee: string;
  payeeAddress: string | null;
  payeeTin: string | null;
  description: string | null;
  category: string;    // DB code e.g. OTHER_SERVICES
  amountPHP: number;
}

export interface MonthlyPackData {
  fullName: string;
  tin: string;
  address: string;
  lineOfBusiness: string;
  periodLabel: string;    // "November 2025"
  periodEndDate: string;  // "November 30, 2025"
  periodRefDate: string;  // "11/30/25" — used as GL posting date for CRJ/CDJ totals
  payments: MPayment[];
  expenses: MExpense[];
  uniqueCategories: string[];  // ordered unique expense categories present in period
  beginningCash: number;       // cumulative net income before this period
}

// ─── Category label maps ────────────────────────────────────────────────────────

export const CDJ_CAT_LABEL: Record<string, string> = {
  OTHER_SERVICES: "Other\nServices",
  TRANSPORTATION: "Transportation\nExpense",
  COMMUNICATION: "Communication\nExpense",
  UTILITY: "Utility\nExpense",
  OFFICE_SUPPLIES: "Office\nSupplies",
  TAXES_LICENSES: "Taxes &\nLicenses",
  PROFESSIONAL_FEES: "Professional\nFees",
  DEPRECIATION: "Depreciation",
  INTERNET: "Internet\nExpense",
  OTHER: "Other\nExpense",
};

// Fixed 6 debit categories for the 14-column physical CDJ book (in column order)
export const FIXED_CDJ_CATS = [
  "OTHER_SERVICES",
  "TRANSPORTATION",
  "TAXES_LICENSES",
  "COMMUNICATION",
  "OFFICE_SUPPLIES",
  "UTILITY",
] as const;
type FixedCDJCat = typeof FIXED_CDJ_CATS[number];

// Short header labels for the 6 fixed debit columns (fit in narrow column at small font)
const CDJ_FIXED_LABEL: Record<FixedCDJCat, string> = {
  OTHER_SERVICES: "Other\nServices",
  TRANSPORTATION: "Transport.\n& Delivery",
  TAXES_LICENSES: "Taxes &\nLicenses",
  COMMUNICATION: "Communic.\nExpense",
  OFFICE_SUPPLIES: "Office\nSupplies",
  UTILITY: "Utilities /\nOthers",
};

// Map non-standard DB categories to the nearest fixed CDJ column
const CDJ_CAT_REMAP: Record<string, FixedCDJCat> = {
  INTERNET: "COMMUNICATION",
  PROFESSIONAL_FEES: "OTHER_SERVICES",
  DEPRECIATION: "UTILITY",
  OTHER: "UTILITY",
};

function resolvedCDJCat(cat: string): FixedCDJCat {
  if ((FIXED_CDJ_CATS as readonly string[]).includes(cat)) return cat as FixedCDJCat;
  return CDJ_CAT_REMAP[cat] ?? "UTILITY";
}

export const IS_CAT_LABEL: Record<string, string> = {
  OTHER_SERVICES: "Other Services",
  TRANSPORTATION: "Transportation and Delivery Expense",
  COMMUNICATION: "Telephone/Communication Expense",
  UTILITY: "Utility Expense",
  OFFICE_SUPPLIES: "Office Supplies",
  TAXES_LICENSES: "Taxes and Licenses",
  PROFESSIONAL_FEES: "Professional Fees",
  DEPRECIATION: "Depreciation Expense",
  INTERNET: "Internet Expense",
  OTHER: "Other Expense",
};

// ─── Formatters ─────────────────────────────────────────────────────────────────

function fmtN(n: number): string {
  return n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function dmy(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${mm}/${dd}/${yy}`;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const GRAY = "#C8C8C8";
const BLACK = "#000000";
const FS = 7.5;
const FS_SM = 7;
const BOLD = "Helvetica-Bold";
const REG = "Helvetica";
const ITALIC = "Helvetica-Oblique";
const CP = { paddingTop: 2, paddingBottom: 2, paddingLeft: 3, paddingRight: 3 };

// ─── StyleSheet ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // Left-aligned block header (CRJ/CDJ/GL)
  lName: { fontFamily: BOLD, fontSize: 9, marginBottom: 1 },
  lLine: { fontFamily: REG, fontSize: 7.5, marginBottom: 1 },
  lItalic: { fontFamily: ITALIC, fontSize: 7.5, marginBottom: 1 },
  lTitle: { fontFamily: BOLD, fontSize: 8, marginBottom: 1 },
  lPeriod: { fontFamily: REG, fontSize: 7.5, marginBottom: 8 },
  lPBold: { fontFamily: BOLD, fontSize: 7.5 },

  // Centered block header (IS/BS)
  cWrap: { alignItems: "center", borderBottomWidth: 1, borderBottomColor: BLACK, paddingBottom: 6 },
  cName: { fontFamily: BOLD, fontSize: 11, textAlign: "center" },
  cLine: { fontFamily: REG, fontSize: 8, textAlign: "center", marginTop: 1 },
  cItalic: { fontFamily: ITALIC, fontSize: 8, textAlign: "center", marginTop: 1 },
  docTitle: { fontFamily: BOLD, fontSize: 12, textAlign: "center", marginTop: 12 },
  docSub: { fontFamily: BOLD, fontSize: 9, textAlign: "center", marginTop: 4, marginBottom: 16 },

  // Table cells
  row: { flexDirection: "row", borderLeftWidth: 1, borderLeftColor: BLACK },
  cell: {
    borderRightWidth: 1, borderRightColor: BLACK,
    borderBottomWidth: 1, borderBottomColor: BLACK,
    fontFamily: REG, fontSize: FS, ...CP,
  },
  gCell: {
    borderRightWidth: 1, borderRightColor: BLACK,
    borderBottomWidth: 1, borderBottomColor: BLACK,
    fontFamily: BOLD, fontSize: FS, backgroundColor: GRAY,
    textAlign: "center", ...CP,
  },
  nCell: {
    borderRightWidth: 1, borderRightColor: BLACK,
    borderBottomWidth: 1, borderBottomColor: BLACK,
    fontFamily: REG, fontSize: FS, textAlign: "right", ...CP,
  },
  nGCell: {
    borderRightWidth: 1, borderRightColor: BLACK,
    borderBottomWidth: 1, borderBottomColor: BLACK,
    fontFamily: BOLD, fontSize: FS, backgroundColor: GRAY,
    textAlign: "center", ...CP,
  },

  // Approved by
  abWrap: { marginTop: 24 },
  abLabel: { fontFamily: REG, fontSize: 8, marginBottom: 20 },
  abLine: { borderTopWidth: 1, borderTopColor: BLACK, width: 200 },
  abName: { fontFamily: REG, fontSize: 8, textAlign: "center", width: 200 },
});

// ─── Shared components ──────────────────────────────────────────────────────────

function LHeader({ d, title, period }: {
  d: MonthlyPackData;
  title: string;
  period: string;
}) {
  return (
    <View style={{ marginBottom: 0 }}>
      <Text style={s.lName}>{d.fullName}</Text>
      <Text style={s.lLine}>TIN No. {d.tin} NON-VAT</Text>
      <Text style={s.lLine}>{d.address}</Text>
      <Text style={s.lItalic}>{d.lineOfBusiness}</Text>
      <Text style={s.lTitle}>{title}</Text>
      <Text style={s.lPeriod}>
        {"For the month of "}
        <Text style={s.lPBold}>{period}</Text>
      </Text>
    </View>
  );
}

function CHeader({ d, title, period }: {
  d: MonthlyPackData;
  title: string;
  period: string;
}) {
  return (
    <>
      <View style={s.cWrap}>
        <Text style={s.cName}>{d.fullName}</Text>
        <Text style={s.cLine}>{d.address}</Text>
        <Text style={s.cLine}>TIN No. {d.tin} NON-VAT</Text>
        <Text style={s.cItalic}>{d.lineOfBusiness}</Text>
      </View>
      <Text style={s.docTitle}>{title}</Text>
      <Text style={s.docSub}>{period}</Text>
    </>
  );
}

function ApprovedBy({ fullName }: { fullName: string }) {
  return (
    <View style={s.abWrap}>
      <Text style={s.abLabel}>Approved by:</Text>
      <View style={s.abLine} />
      <Text style={s.abName}>{getSignatureName(fullName)}</Text>
    </View>
  );
}

// ─── PAGE 1: Cash Receipt Journal (12-column) ──────────────────────────────────
// Matches the 12-column physical stamped CRJ columnar book.
// Layout: 6 descriptive + 1 debit (Cash) + 5 credit (Revenue, Other Income, 3 blank)
// Widths sum to 720pt (landscape Letter usable).

function CRJPage({ d }: { d: MonthlyPackData }) {
  const total = d.payments.reduce((s, p) => s + p.grossPHP, 0);

  const DT = 44, SI = 42, PAY = 108, ADDR = 76, TIN = 74, DESC = 72;
  const D_CASH = 72, C_REV = 72, C_OTHER = 52, C_B1 = 36, C_B2 = 36, C_B3 = 36;
  // 44+42+108+76+74+72 + 72+72+52+36+36+36 = 720 ✓
  const CREDIT_TOTAL = C_REV + C_OTHER + C_B1 + C_B2 + C_B3;

  return (
    <Page size="LETTER" orientation="landscape" style={{ fontFamily: REG, fontSize: FS, padding: 36 }}>
      <LHeader d={d} title="Cash Receipt Journal" period={d.periodLabel} />

      <View style={{ borderTopWidth: 1, borderTopColor: BLACK }}>
        {/* Header row 1: DEBIT / CREDIT group labels */}
        <View style={s.row}>
          {[DT, SI, PAY, ADDR, TIN, DESC].map((w, i) => (
            <View key={i} style={[s.gCell, { width: w, borderBottomWidth: 0 }]}><Text> </Text></View>
          ))}
          <View style={[s.nGCell, { width: D_CASH }]}><Text>DEBIT</Text></View>
          <View style={[s.nGCell, { width: CREDIT_TOTAL }]}><Text>CREDIT</Text></View>
        </View>
        {/* Header row 2: column names */}
        <View style={s.row}>
          <View style={[s.gCell, { width: DT }]}><Text>DATE</Text></View>
          <View style={[s.gCell, { width: SI }]}>
            <Text style={{ fontSize: FS_SM }}>{"SERVICE\nINVOICE NO."}</Text>
          </View>
          <View style={[s.gCell, { width: PAY }]}><Text>PAYOR</Text></View>
          <View style={[s.gCell, { width: ADDR }]}><Text>ADDRESS</Text></View>
          <View style={[s.gCell, { width: TIN }]}><Text>TIN NO.</Text></View>
          <View style={[s.gCell, { width: DESC }]}><Text>DESCRIPTION</Text></View>
          <View style={[s.nGCell, { width: D_CASH }]}><Text>Cash</Text></View>
          <View style={[s.nGCell, { width: C_REV }]}><Text>Revenue</Text></View>
          <View style={[s.nGCell, { width: C_OTHER }]}>
            <Text style={{ fontSize: 6 }}>{"Other\nIncome"}</Text>
          </View>
          <View style={[s.nGCell, { width: C_B1 }]}><Text> </Text></View>
          <View style={[s.nGCell, { width: C_B2 }]}><Text> </Text></View>
          <View style={[s.nGCell, { width: C_B3 }]}><Text> </Text></View>
        </View>
      </View>

      {/* Data rows */}
      {d.payments.map((p, i) => (
        <View key={i} style={s.row}>
          <View style={[s.cell, { width: DT }]}><Text>{dmy(p.receivedAt)}</Text></View>
          <View style={[s.cell, { width: SI }]}><Text>{p.invoiceSerial ?? ""}</Text></View>
          <View style={[s.cell, { width: PAY }]}><Text>{p.clientName}</Text></View>
          <View style={[s.cell, { width: ADDR }]}><Text>{p.clientCountry}</Text></View>
          <View style={[s.cell, { width: TIN }]}><Text>None</Text></View>
          <View style={[s.cell, { width: DESC }]}>
            <Text>{p.description ?? "Web development"}</Text>
          </View>
          <View style={[s.nCell, { width: D_CASH }]}><Text>{fmtN(p.grossPHP)}</Text></View>
          <View style={[s.nCell, { width: C_REV }]}><Text>{fmtN(p.grossPHP)}</Text></View>
          <View style={[s.nCell, { width: C_OTHER }]}><Text></Text></View>
          <View style={[s.nCell, { width: C_B1 }]}><Text></Text></View>
          <View style={[s.nCell, { width: C_B2 }]}><Text></Text></View>
          <View style={[s.nCell, { width: C_B3 }]}><Text></Text></View>
        </View>
      ))}

      {/* Total row */}
      <View style={s.row}>
        <View style={[s.cell, { width: DT + SI + PAY + ADDR + TIN + DESC, fontFamily: BOLD }]}>
          <Text>TOTAL</Text>
        </View>
        <View style={[s.nCell, { width: D_CASH, fontFamily: BOLD }]}><Text>{fmtN(total)}</Text></View>
        <View style={[s.nCell, { width: C_REV, fontFamily: BOLD }]}><Text>{fmtN(total)}</Text></View>
        <View style={[s.nCell, { width: C_OTHER, fontFamily: BOLD }]}><Text></Text></View>
        <View style={[s.nCell, { width: C_B1, fontFamily: BOLD }]}><Text></Text></View>
        <View style={[s.nCell, { width: C_B2, fontFamily: BOLD }]}><Text></Text></View>
        <View style={[s.nCell, { width: C_B3, fontFamily: BOLD }]}><Text></Text></View>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 2: Cash Disbursement Journal (14-column) ─────────────────────────────
// Matches the 14-column physical stamped CDJ columnar book.
// Layout: 7 descriptive + 1 credit (Cash) + 6 fixed debit categories = 14 columns.
// Uses 7pt font to fit on landscape Letter. Widths sum to 720pt.

function CDJPage({ d }: { d: MonthlyPackData }) {
  const FS_CDJ = 7;

  // Column widths — 720pt usable
  const DT = 38, REF = 42, INV = 40, PAY = 76, ADDR = 60, TIN = 62, DESC = 68;
  const CASH = 50;
  const CAT_W: Record<FixedCDJCat, number> = {
    OTHER_SERVICES: 52,
    TRANSPORTATION: 48,
    TAXES_LICENSES: 46,
    COMMUNICATION: 46,
    OFFICE_SUPPLIES: 46,
    UTILITY: 46,
  };
  // Desc total: 38+42+40+76+60+62+68 = 386
  // Financial:  50+52+48+46+46+46+46 = 334  →  386+334 = 720 ✓

  const DEBIT_TOTAL = FIXED_CDJ_CATS.reduce((s, cat) => s + CAT_W[cat], 0);

  // Compute per-column totals (with category remapping for non-standard codes)
  const colTotals: Record<FixedCDJCat, number> = {
    OTHER_SERVICES: 0, TRANSPORTATION: 0, TAXES_LICENSES: 0,
    COMMUNICATION: 0, OFFICE_SUPPLIES: 0, UTILITY: 0,
  };
  for (const e of d.expenses) {
    const col = resolvedCDJCat(e.category);
    colTotals[col] += e.amountPHP;
  }
  const totalCash = d.expenses.reduce((s, e) => s + e.amountPHP, 0);

  return (
    <Page size="LETTER" orientation="landscape" style={{ fontFamily: REG, fontSize: FS_CDJ, padding: 36 }}>
      <LHeader d={d} title="Cash Disbursement Journal" period={d.periodLabel} />

      <View style={{ borderTopWidth: 1, borderTopColor: BLACK }}>
        {/* Header row 1: Credit / Debit group labels */}
        <View style={s.row}>
          {[DT, REF, INV, PAY, ADDR, TIN, DESC].map((w, i) => (
            <View key={i} style={[s.gCell, { width: w, borderBottomWidth: 0 }]}><Text> </Text></View>
          ))}
          <View style={[s.nGCell, { width: CASH }]}>
            <Text style={{ fontSize: FS_CDJ }}>Credit</Text>
          </View>
          <View style={[s.nGCell, { width: DEBIT_TOTAL }]}>
            <Text style={{ fontSize: FS_CDJ }}>Debit</Text>
          </View>
        </View>
        {/* Header row 2: column names */}
        <View style={s.row}>
          {([
            [DT, "Date"], [REF, "Reference"], [INV, "Invoice No."],
            [PAY, "Payee"], [ADDR, "Address"], [TIN, "TIN No."], [DESC, "Description"],
          ] as [number, string][]).map(([w, label]) => (
            <View key={label} style={[s.gCell, { width: w }]}>
              <Text style={{ fontSize: FS_CDJ }}>{label}</Text>
            </View>
          ))}
          <View style={[s.nGCell, { width: CASH }]}>
            <Text style={{ fontSize: FS_CDJ }}>Cash</Text>
          </View>
          {FIXED_CDJ_CATS.map((cat) => (
            <View key={cat} style={[s.nGCell, { width: CAT_W[cat] }]}>
              <Text style={{ fontSize: 5.5 }}>{CDJ_FIXED_LABEL[cat]}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Data rows */}
      {d.expenses.map((e, i) => {
        const col = resolvedCDJCat(e.category);
        return (
          <View key={i} style={s.row}>
            <View style={[s.cell, { width: DT }]}><Text style={{ fontSize: FS_CDJ }}>{dmy(e.occurredAt)}</Text></View>
            <View style={[s.cell, { width: REF }]}><Text style={{ fontSize: FS_CDJ }}>{e.dvRef}</Text></View>
            <View style={[s.cell, { width: INV }]}><Text style={{ fontSize: FS_CDJ }}>{e.orInvoiceNo ?? ""}</Text></View>
            <View style={[s.cell, { width: PAY }]}><Text style={{ fontSize: FS_CDJ }}>{e.payee}</Text></View>
            <View style={[s.cell, { width: ADDR }]}><Text style={{ fontSize: FS_CDJ }}>{e.payeeAddress ?? ""}</Text></View>
            <View style={[s.cell, { width: TIN }]}><Text style={{ fontSize: FS_CDJ }}>{e.payeeTin ?? ""}</Text></View>
            <View style={[s.cell, { width: DESC }]}><Text style={{ fontSize: FS_CDJ }}>{e.description ?? ""}</Text></View>
            <View style={[s.nCell, { width: CASH }]}><Text style={{ fontSize: FS_CDJ }}>{fmtN(e.amountPHP)}</Text></View>
            {FIXED_CDJ_CATS.map((cat) => (
              <View key={cat} style={[s.nCell, { width: CAT_W[cat] }]}>
                <Text style={{ fontSize: FS_CDJ }}>{col === cat ? fmtN(e.amountPHP) : ""}</Text>
              </View>
            ))}
          </View>
        );
      })}

      {/* Total row */}
      <View style={s.row}>
        <View style={[s.cell, { width: DT + REF + INV + PAY + ADDR + TIN + DESC, fontFamily: BOLD }]}>
          <Text style={{ fontSize: FS_CDJ }}>TOTAL</Text>
        </View>
        <View style={[s.nCell, { width: CASH, fontFamily: BOLD }]}>
          <Text style={{ fontSize: FS_CDJ }}>{totalCash > 0 ? fmtN(totalCash) : ""}</Text>
        </View>
        {FIXED_CDJ_CATS.map((cat) => (
          <View key={cat} style={[s.nCell, { width: CAT_W[cat], fontFamily: BOLD }]}>
            <Text style={{ fontSize: FS_CDJ }}>{colTotals[cat] > 0 ? fmtN(colTotals[cat]) : ""}</Text>
          </View>
        ))}
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 3: General Ledger ─────────────────────────────────────────────────────

interface GLWidths {
  acct: number; rd: number; rno: number; part: number;
  dr: number; cr: number; bd: number; bc: number;
}

function GLHeaderRow({ GW }: { GW: GLWidths }) {
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: BLACK }}>
      <View style={s.row}>
        <View style={[s.gCell, { width: GW.acct }]}><Text>Account Description</Text></View>
        <View style={[s.gCell, { width: GW.rd }]}><Text>Ref. Date</Text></View>
        <View style={[s.gCell, { width: GW.rno }]}><Text>Ref. No.</Text></View>
        <View style={[s.gCell, { width: GW.part }]}><Text>Particular</Text></View>
        <View style={[s.nGCell, { width: GW.dr }]}><Text>Debit</Text></View>
        <View style={[s.nGCell, { width: GW.cr }]}><Text>Credit</Text></View>
        <View style={[s.nGCell, { width: GW.bd + GW.bc }]}><Text>Balance</Text></View>
      </View>
      <View style={s.row}>
        <View style={[s.gCell, { width: GW.acct + GW.rd + GW.rno + GW.part + GW.dr + GW.cr, borderRightWidth: 0 }]}>
          <Text> </Text>
        </View>
        <View style={[s.nGCell, { width: GW.bd }]}><Text>Debit</Text></View>
        <View style={[s.nGCell, { width: GW.bc }]}><Text>Credit</Text></View>
      </View>
    </View>
  );
}

function GLDataRow({ acct, refDate, refNo, particular, dr, cr, balD, balC, bold, GW }: {
  acct: string; refDate: string; refNo: string; particular: string;
  dr?: number; cr?: number; balD?: number; balC?: number; bold?: boolean;
  GW: GLWidths;
}) {
  const ff = bold ? BOLD : REG;
  return (
    <View style={s.row}>
      <View style={[s.cell, { width: GW.acct, fontFamily: ff }]}><Text>{acct}</Text></View>
      <View style={[s.cell, { width: GW.rd, fontFamily: ff }]}><Text>{refDate}</Text></View>
      <View style={[s.cell, { width: GW.rno, fontFamily: ff }]}><Text>{refNo}</Text></View>
      <View style={[s.cell, { width: GW.part, fontFamily: ff }]}><Text>{particular}</Text></View>
      <View style={[s.nCell, { width: GW.dr, fontFamily: ff }]}><Text>{dr != null && dr > 0 ? fmtN(dr) : ""}</Text></View>
      <View style={[s.nCell, { width: GW.cr, fontFamily: ff }]}><Text>{cr != null && cr > 0 ? fmtN(cr) : ""}</Text></View>
      <View style={[s.nCell, { width: GW.bd, fontFamily: ff }]}><Text>{balD != null && balD > 0 ? fmtN(balD) : ""}</Text></View>
      <View style={[s.nCell, { width: GW.bc, fontFamily: ff }]}><Text>{balC != null && balC > 0 ? fmtN(balC) : ""}</Text></View>
    </View>
  );
}

function GLSpacerRow({ GW }: { GW: GLWidths }) {
  return (
    <View style={s.row}>
      <View style={[s.cell, { width: GW.acct + GW.rd + GW.rno + GW.part }]}><Text> </Text></View>
      <View style={[s.nCell, { width: GW.dr }]}><Text> </Text></View>
      <View style={[s.nCell, { width: GW.cr }]}><Text> </Text></View>
      <View style={[s.nCell, { width: GW.bd }]}><Text> </Text></View>
      <View style={[s.nCell, { width: GW.bc }]}><Text> </Text></View>
    </View>
  );
}

function GLPage({ d }: { d: MonthlyPackData }) {
  const totalReceipts = d.payments.reduce((s, p) => s + p.grossPHP, 0);
  const totalDisb = d.expenses.reduce((s, e) => s + e.amountPHP, 0);
  const cashBalance = d.beginningCash + totalReceipts - totalDisb;

  // Column widths — landscape 720pt usable
  const ACCT = 140, RDATE = 54, RNO = 54, DR = 76, CR = 76, BALD = 76, BALC = 76;
  const PART_W = 720 - ACCT - RDATE - RNO - DR - CR - BALD - BALC; // ~188

  // Build GL rows: Cash DR, Cash CR, each expense, Revenue CR
  // Expense group rows: per-expense row with balance (shown on last row of group)
  const catTotals: Record<string, number> = {};
  const catExpenses: Record<string, MExpense[]> = {};
  for (const e of d.expenses) {
    catTotals[e.category] = (catTotals[e.category] ?? 0) + e.amountPHP;
    if (!catExpenses[e.category]) catExpenses[e.category] = [];
    catExpenses[e.category].push(e);
  }

  // Carried-in cash from prior periods has an offsetting opening Fund Balance
  // (equity) credit. Without booking it, the trial balance is off by exactly
  // beginningCash (it would only tie for the very first period). We record an
  // opening Cash DR and an opening Fund Balance CR so the transaction columns AND
  // the running-balance columns both tie out.
  const opening = d.beginningCash; // accumulated net income carried into this period

  // Grand totals for the footer
  const grandDr = opening + totalReceipts + totalDisb;  // Opening cash + receipts (Cash DR) + expense DRs
  const grandCr = opening + totalDisb + totalReceipts;  // Opening fund balance + disbursements (Cash CR) + Revenue CR
  // Balance totals = sum of ending account balances on each side
  const balDrTotal = cashBalance + Object.values(catTotals).reduce((s, v) => s + v, 0);
  const balCrTotal = totalReceipts + opening; // Revenue CR balance + opening Fund Balance CR

  const GW: GLWidths = { acct: ACCT, rd: RDATE, rno: RNO, part: PART_W, dr: DR, cr: CR, bd: BALD, bc: BALC };

  return (
    <Page size="LETTER" orientation="landscape" style={{ fontFamily: REG, fontSize: FS, padding: 36 }}>
      <View>
        <Text style={s.lName}>{d.fullName}</Text>
        <Text style={[s.lLine, { fontFamily: REG }]}>General Ledger</Text>
        <Text style={s.lPeriod}>
          {"For the month of "}
          <Text style={s.lPBold}>{d.periodLabel}</Text>
        </Text>
      </View>

      <GLHeaderRow GW={GW} />

      {/* Cash group — opening balance (carried in), DR (receipts), then CR (disbursements) */}
      {opening !== 0 && (
        <GLDataRow
          GW={GW}
          acct="Cash" refDate={d.periodRefDate} refNo=""
          particular="Balance, beginning"
          dr={opening} balD={opening}
        />
      )}
      <GLDataRow
        GW={GW}
        acct={opening !== 0 ? "" : "Cash"} refDate={d.periodRefDate} refNo="CRJ"
        particular={`Total receipts for the month of ${d.periodLabel}`}
        dr={totalReceipts}
      />
      <GLDataRow
        GW={GW}
        acct="Cash" refDate={d.periodRefDate} refNo="CDJ"
        particular={`Total disbursement for the month of ${d.periodLabel}`}
        cr={totalDisb} balD={cashBalance}
      />
      <GLSpacerRow GW={GW} />

      {/* Expense groups */}
      {d.uniqueCategories.map((cat) => {
        const exps = catExpenses[cat] ?? [];
        return (
          <React.Fragment key={cat}>
            {exps.map((e, i) => {
              const runBal = (catTotals[cat] ?? 0); // for single entries this is just the amount
              const isLast = i === exps.length - 1;
              return (
                <GLDataRow
                  key={i}
                  GW={GW}
                  acct={i === 0 ? (IS_CAT_LABEL[cat] ?? cat) : ""}
                  refDate={dmy(e.occurredAt)}
                  refNo={e.dvRef}
                  particular={e.description ?? ""}
                  dr={e.amountPHP}
                  balD={isLast ? runBal : undefined}
                />
              );
            })}
            <GLSpacerRow GW={GW} />
          </React.Fragment>
        );
      })}

      {/* Opening Fund Balance (equity) — offsets the cash carried in from prior periods */}
      {opening !== 0 && (
        <>
          <GLDataRow
            GW={GW}
            acct="Fund balance" refDate={d.periodRefDate} refNo=""
            particular="Balance, beginning"
            cr={opening} balC={opening}
          />
          <GLSpacerRow GW={GW} />
        </>
      )}

      {/* Revenue group */}
      <GLDataRow
        GW={GW}
        acct="Revenue" refDate={d.periodRefDate} refNo="CRJ"
        particular={`Total receipts for the month of ${d.periodLabel}`}
        cr={totalReceipts} balC={totalReceipts}
      />
      <GLSpacerRow GW={GW} />

      {/* Grand total row */}
      <View style={s.row}>
        <View style={[s.cell, { width: GW.acct + GW.rd + GW.rno + GW.part, fontFamily: BOLD }]}><Text> </Text></View>
        <View style={[s.nCell, { width: GW.dr, fontFamily: BOLD }]}><Text>{fmtN(grandDr)}</Text></View>
        <View style={[s.nCell, { width: GW.cr, fontFamily: BOLD }]}><Text>{fmtN(grandCr)}</Text></View>
        <View style={[s.nCell, { width: GW.bd, fontFamily: BOLD }]}><Text>{fmtN(balDrTotal)}</Text></View>
        <View style={[s.nCell, { width: GW.bc, fontFamily: BOLD }]}><Text>{fmtN(balCrTotal)}</Text></View>
      </View>
      {/* Balance check row — should be zeros/dashes */}
      <View style={s.row}>
        <View style={[s.cell, { width: GW.acct + GW.rd + GW.rno + GW.part }]}><Text> </Text></View>
        <View style={[s.nCell, { width: GW.dr }]}><Text>-</Text></View>
        <View style={[s.nCell, { width: GW.cr }]}><Text>-</Text></View>
        <View style={[s.nCell, { width: GW.bd }]}><Text> </Text></View>
        <View style={[s.nCell, { width: GW.bc }]}><Text> </Text></View>
      </View>
    </Page>
  );
}

// ─── PAGE 4: Income Statement ───────────────────────────────────────────────────

function MonthlyISRow({ label, amount, bold, underline, lw, rw }: {
  label: string; amount?: number | string; bold?: boolean; underline?: boolean; lw: number; rw: number;
}) {
  const ff = bold ? BOLD : REG;
  const amtStr = typeof amount === "string" ? amount : (amount != null ? fmtN(amount) : "");
  return (
    <View style={{ flexDirection: "row", marginBottom: 0 }}>
      <Text style={{ fontFamily: ff, fontSize: 9, width: lw }}>{label}</Text>
      <View style={{ width: rw, borderBottomWidth: underline ? 1 : 0, borderBottomColor: BLACK }}>
        <Text style={{ fontFamily: ff, fontSize: 9, textAlign: "right" }}>{amtStr}</Text>
      </View>
    </View>
  );
}

function ISPage({ d }: { d: MonthlyPackData }) {
  const gross = d.payments.reduce((s, p) => s + p.grossPHP, 0);
  const catTotals: Record<string, number> = {};
  for (const e of d.expenses) {
    catTotals[e.category] = (catTotals[e.category] ?? 0) + e.amountPHP;
  }
  const totalExp = d.expenses.reduce((s, e) => s + e.amountPHP, 0);
  const netIncome = gross - totalExp;

  const LW = 340; // left label column
  const RW = 140; // right amount column

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 9, padding: 50 }}>
      <CHeader
        d={d}
        title="INCOME STATEMENT"
        period={`For the Month of ${d.periodLabel}`}
      />

      {/* Amount column header */}
      <View style={{ flexDirection: "row", marginBottom: 6 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "center" }}>Amount</Text>
        </View>
      </View>

      <View style={{ marginBottom: 8 }}>
        <MonthlyISRow label="GROSS REVENUE" amount={gross} bold lw={LW} rw={RW} />
      </View>

      {/* Subtotal line */}
      <View style={{ flexDirection: "row", marginBottom: 10 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontSize: 9, textAlign: "right" }}>{fmtN(gross)}</Text>
        </View>
      </View>

      {/* Expenses */}
      <View style={{ marginBottom: 2 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9 }}>EXPENSES</Text>
      </View>
      {d.uniqueCategories.map((cat) => (
        <View key={cat} style={{ flexDirection: "row", marginBottom: 1 }}>
          <Text style={{ fontFamily: REG, fontSize: 9, width: LW, paddingLeft: 16 }}>
            {IS_CAT_LABEL[cat] ?? cat}
          </Text>
          <Text style={{ fontFamily: REG, fontSize: 9, textAlign: "right", width: RW }}>
            {fmtN(catTotals[cat] ?? 0)}
          </Text>
        </View>
      ))}

      {/* Total expenses line */}
      <View style={{ flexDirection: "row", marginBottom: 10, marginTop: 2 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderTopWidth: 1, borderBottomWidth: 1, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>{fmtN(totalExp)}</Text>
        </View>
      </View>

      {/* NET INCOME */}
      <View style={{ flexDirection: "row" }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9, width: LW }}>NET INCOME</Text>
        <View style={{ width: RW, borderTopWidth: 2, borderBottomWidth: 2, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>{fmtN(netIncome)}</Text>
        </View>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 5: Balance Sheet (3-column: Beginning | Period | As of) ────────────────

function MonthlyBSRow({ label, beg, period, end, bold, indent, borderTop, borderBottom, lw, cw }: {
  label: string;
  beg?: number; period?: number; end?: number;
  bold?: boolean; indent?: boolean; borderTop?: boolean; borderBottom?: boolean;
  lw: number; cw: number;
}) {
  const ff = bold ? BOLD : REG;
  const labelStyle = { fontFamily: ff, fontSize: 8.5, paddingLeft: indent ? 16 : 0 };
  const numStyle = { fontFamily: ff, fontSize: 8.5, textAlign: "right" as const, width: cw };
  return (
    <View style={{
      flexDirection: "row",
      borderTopWidth: borderTop ? 1 : 0,
      borderBottomWidth: borderBottom ? 1 : 0,
      borderColor: BLACK,
      marginBottom: 2,
      paddingTop: borderTop ? 2 : 0,
      paddingBottom: borderBottom ? 2 : 0,
    }}>
      <Text style={[labelStyle, { width: lw }]}>{label}</Text>
      <Text style={numStyle}>{beg != null && beg !== 0 ? fmtN(beg) : "-"}</Text>
      <Text style={numStyle}>{period != null && period !== 0 ? fmtN(period) : ""}</Text>
      <Text style={numStyle}>{end != null && end !== 0 ? fmtN(end) : "-"}</Text>
    </View>
  );
}

function MonthlyBSSectionRow({ label }: { label: string }) {
  return (
    <View style={{ marginTop: 8, marginBottom: 2 }}>
      <Text style={{ fontFamily: BOLD, fontSize: 8.5 }}>{label}</Text>
    </View>
  );
}

function BSPage({ d }: { d: MonthlyPackData }) {
  const gross = d.payments.reduce((s, p) => s + p.grossPHP, 0);
  const totalExp = d.expenses.reduce((s, e) => s + e.amountPHP, 0);
  const periodNet = gross - totalExp;
  const endingCash = d.beginningCash + periodNet;

  const LW = 220; // label column
  const CW = 100; // each of the 3 value columns

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 8.5, padding: 50 }}>
      <CHeader d={d} title="BALANCE SHEET" period="" />

      {/* Column headers */}
      <View style={{ flexDirection: "row", marginBottom: 8, marginTop: 4 }}>
        <Text style={{ width: LW }}> </Text>
        <Text style={{ fontFamily: BOLD, fontSize: 8.5, textAlign: "center", width: CW }}>
          {"Beginning\nBalance"}
        </Text>
        <Text style={{ fontFamily: BOLD, fontSize: 8.5, textAlign: "center", width: CW }}>
          {d.periodLabel}
        </Text>
        <Text style={{ fontFamily: BOLD, fontSize: 8.5, textAlign: "center", width: CW }}>
          {"As of\n" + d.periodEndDate}
        </Text>
      </View>

      {/* ASSETS */}
      <MonthlyBSSectionRow label="ASSETS" />
      <MonthlyBSSectionRow label="CURRENT ASSETS" />
      <MonthlyBSRow label="Cash" indent beg={d.beginningCash || undefined} period={periodNet} end={endingCash} lw={LW} cw={CW} />
      <MonthlyBSRow label="Receivables" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Other Current Assets" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Total Current Assets" beg={d.beginningCash || undefined} period={periodNet} end={endingCash} bold borderTop borderBottom lw={LW} cw={CW} />

      <MonthlyBSSectionRow label="NON-CURRENT ASSETS" />
      <MonthlyBSRow label="Furniture, Fixture & Equipments" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Total Non-current Assets" bold borderTop borderBottom lw={LW} cw={CW} />

      <MonthlyBSRow label="TOTAL ASSETS" beg={d.beginningCash || undefined} period={periodNet} end={endingCash} bold borderTop borderBottom lw={LW} cw={CW} />

      {/* LIABILITIES */}
      <View style={{ marginTop: 12, marginBottom: 2 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 8.5, textAlign: "center" }}>LIABILITIES AND FUND BALANCE</Text>
      </View>
      <MonthlyBSSectionRow label="CURRENT LIABILITIES" />
      <MonthlyBSRow label="Accounts Payables" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Accrued Liabilities" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Total Current Liabilities" bold borderTop borderBottom lw={LW} cw={CW} />

      <MonthlyBSSectionRow label="FUND BALANCE" />
      <MonthlyBSRow label="Capital" indent lw={LW} cw={CW} />
      {/* Earnings carried in from prior periods belong to Retained Earnings; only
          this period's net is Current Year Earnings. Together they equal endingCash. */}
      <MonthlyBSRow label="Retained Earnings" indent beg={d.beginningCash || undefined} end={d.beginningCash || undefined} lw={LW} cw={CW} />
      <MonthlyBSRow label="Current Year Earnings" indent period={periodNet} end={periodNet} lw={LW} cw={CW} />
      <MonthlyBSRow label="Drawings" indent lw={LW} cw={CW} />
      <MonthlyBSRow label="Total Fund Balance" beg={d.beginningCash || undefined} period={periodNet} end={endingCash} bold borderTop borderBottom lw={LW} cw={CW} />

      <MonthlyBSRow label="TOTAL LIABILITIES &amp; FUND BALANCE" beg={d.beginningCash || undefined} period={periodNet} end={endingCash} bold borderTop borderBottom lw={LW} cw={CW} />

      {/* Balance check */}
      <View style={{ flexDirection: "row", marginTop: 2 }}>
        <Text style={{ width: LW }}> </Text>
        {["-", "-", "-"].map((v, i) => (
          <Text key={i} style={{ fontSize: 8.5, textAlign: "right", width: CW }}>{v}</Text>
        ))}
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── Combined Document ──────────────────────────────────────────────────────────

export function MonthlyPackDocument({ data }: { data: MonthlyPackData }) {
  return (
    <Document>
      <CRJPage d={data} />
      <CDJPage d={data} />
      <GLPage d={data} />
      <ISPage d={data} />
      <BSPage d={data} />
    </Document>
  );
}
