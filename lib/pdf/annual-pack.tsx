/**
 * Annual financial statements pack: IS → BS → Cash Flows → Changes in Equity (4 pages).
 */
import React from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { IS_CAT_LABEL } from "./monthly-pack";
import { getSignatureName } from "@/lib/profile-utils";

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface AnnualExpenseLine {
  category: string;
  amount: number;
}

export interface AnnualPackData {
  fullName: string;
  tin: string;
  address: string;
  lineOfBusiness: string;
  year: number;
  grossRevenue: number;
  expenseLines: AnnualExpenseLine[];  // ordered by category
  totalExpenses: number;
  netIncome: number;
  beginningCash: number;  // prior year ending cash (0 for first year)
  // Total Creditable Withholding Tax (sum of 2307 amounts received in the year).
  // Shown in Cash Flows as a current-asset reduction (credit against tax due).
  totalCwt: number;
}

// ─── Constants ──────────────────────────────────────────────────────────────────

const BLACK = "#000000";
const BOLD = "Helvetica-Bold";
const REG = "Helvetica";
const ITALIC = "Helvetica-Oblique";

function fmtN(n: number): string {
  return n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

// ─── StyleSheet ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  cWrap: {
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: BLACK,
    paddingBottom: 6,
  },
  cName: { fontFamily: BOLD, fontSize: 11, textAlign: "center" },
  cLine: { fontFamily: REG, fontSize: 8, textAlign: "center", marginTop: 1 },
  cItalic: { fontFamily: ITALIC, fontSize: 8, textAlign: "center", marginTop: 1 },
  docTitle: { fontFamily: BOLD, fontSize: 12, textAlign: "center", marginTop: 12 },
  docSub: { fontFamily: BOLD, fontSize: 9, textAlign: "center", marginTop: 4, marginBottom: 16 },

  // Left-aligned header variants
  lName: { fontFamily: BOLD, fontSize: 9, marginBottom: 1 },
  lItalic: { fontFamily: ITALIC, fontSize: 8, marginBottom: 1 },
  lTitle: { fontFamily: BOLD, fontSize: 8, marginBottom: 1 },
  lSub: { fontFamily: REG, fontSize: 8, marginBottom: 10 },
  lSubBold: { fontFamily: BOLD, fontSize: 8 },

  abWrap: { marginTop: 24 },
  abLabel: { fontFamily: REG, fontSize: 8, marginBottom: 20 },
  abLine: { borderTopWidth: 1, borderTopColor: BLACK, width: 200 },
  abName: { fontFamily: REG, fontSize: 8, textAlign: "center", width: 200 },
});

// ─── Shared components ──────────────────────────────────────────────────────────

function CenterHeader({ d, title, period }: {
  d: AnnualPackData;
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

function LeftHeader2({ d, title, period }: {
  d: AnnualPackData;
  title: string;
  period: string;
}) {
  return (
    <View style={{ marginBottom: 0 }}>
      <Text style={s.lName}>{d.fullName}</Text>
      <Text style={s.lItalic}>{d.lineOfBusiness}</Text>
      <Text style={s.lTitle}>{title}</Text>
      <Text style={s.lSub}>
        {"For the Year Ended "}
        <Text style={s.lSubBold}>{period}</Text>
      </Text>
    </View>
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

// ─── PAGE 1: Annual Income Statement ───────────────────────────────────────────

function ISRow({ label, amount, bold, indent, lw, rw }: {
  label: string; amount?: number; bold?: boolean; indent?: boolean; lw: number; rw: number;
}) {
  return (
    <View style={{ flexDirection: "row", marginBottom: 1 }}>
      <Text style={{ fontFamily: bold ? BOLD : REG, fontSize: 9, width: lw, paddingLeft: indent ? 16 : 0 }}>
        {label}
      </Text>
      <Text style={{ fontFamily: bold ? BOLD : REG, fontSize: 9, textAlign: "right", width: rw }}>
        {amount != null ? fmtN(amount) : ""}
      </Text>
    </View>
  );
}

function AnnualISPage({ d }: { d: AnnualPackData }) {
  const LW = 340;
  const RW = 140;

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 9, padding: 50 }}>
      <CenterHeader
        d={d}
        title="INCOME STATEMENT"
        period={`For the Year Ended December 31, ${d.year}`}
      />

      {/* Amount column header */}
      <View style={{ flexDirection: "row", marginBottom: 6 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "center" }}>Amount</Text>
        </View>
      </View>

      <View style={{ marginBottom: 8 }}>
        <ISRow label="GROSS REVENUE" amount={d.grossRevenue} bold lw={LW} rw={RW} />
      </View>

      <View style={{ flexDirection: "row", marginBottom: 10 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontSize: 9, textAlign: "right" }}>{fmtN(d.grossRevenue)}</Text>
        </View>
      </View>

      <View style={{ marginBottom: 2 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9 }}>EXPENSES</Text>
      </View>

      {d.expenseLines.map((e) => (
        <ISRow
          key={e.category}
          label={IS_CAT_LABEL[e.category] ?? e.category}
          amount={e.amount}
          bold
          indent
          lw={LW}
          rw={RW}
        />
      ))}

      <View style={{ flexDirection: "row", marginBottom: 10, marginTop: 4 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderTopWidth: 1, borderBottomWidth: 1, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>{fmtN(d.totalExpenses)}</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row" }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9, width: LW }}>NET INCOME</Text>
        <View style={{ width: RW, borderTopWidth: 2, borderBottomWidth: 2, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>{fmtN(d.netIncome)}</Text>
        </View>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 2: Annual Balance Sheet (single column) ──────────────────────────────

function BSRow({ label, value, bold, indent, borderTop, borderBottom, lw, vw }: {
  label: string; value?: number; bold?: boolean; indent?: boolean;
  borderTop?: boolean; borderBottom?: boolean; lw: number; vw: number;
}) {
  const ff = bold ? BOLD : REG;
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
      <Text style={{ fontFamily: ff, fontSize: 9, width: lw, paddingLeft: indent ? 16 : 0 }}>
        {label}
      </Text>
      <Text style={{ fontFamily: ff, fontSize: 9, textAlign: "right", width: vw }}>
        {value != null && value !== 0 ? fmtN(value) : "-"}
      </Text>
    </View>
  );
}

function BSSectionRow({ label, center }: { label: string; center?: boolean }) {
  return (
    <View style={{ marginTop: 8, marginBottom: 2 }}>
      <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: center ? "center" : "left" }}>
        {label}
      </Text>
    </View>
  );
}

function AnnualBSPage({ d }: { d: AnnualPackData }) {
  const endingCash = d.beginningCash + d.netIncome;
  const LW = 300;
  const VW = 160;

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 9, padding: 50 }}>
      <CenterHeader
        d={d}
        title="BALANCE SHEET"
        period=""
      />

      {/* Column header */}
      <View style={{ flexDirection: "row", marginBottom: 8 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: VW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "center" }}>
            {`As of\nDecember 31, ${d.year}`}
          </Text>
        </View>
      </View>

      <BSSectionRow label="ASSETS" />
      <BSSectionRow label="CURRENT ASSETS" />
      <BSRow label="Cash" indent value={endingCash} lw={LW} vw={VW} />
      <BSRow label="Other Current Assets" indent lw={LW} vw={VW} />
      <BSRow label="Total Current Assets" value={endingCash} bold borderTop borderBottom lw={LW} vw={VW} />

      <BSSectionRow label="NON-CURRENT ASSETS" />
      <BSRow label="Furniture, Fixture & Equipments" indent lw={LW} vw={VW} />
      <BSRow label="Total Non-current Assets" bold borderTop borderBottom lw={LW} vw={VW} />

      <BSRow label="TOTAL ASSETS" value={endingCash} bold borderTop borderBottom lw={LW} vw={VW} />

      <BSSectionRow label="LIABILITIES AND FUND BALANCE" center />
      <BSSectionRow label="CURRENT LIABILITIES" />
      <BSRow label="Accounts Payables" indent lw={LW} vw={VW} />
      <BSRow label="Total Current Liabilities" bold borderTop borderBottom lw={LW} vw={VW} />

      <BSSectionRow label="FUND BALANCE" />
      <BSRow label="Capital" indent lw={LW} vw={VW} />
      {/* Prior-year accumulated earnings are Retained Earnings; only this year's net
          is Current Year Earnings. Together they equal endingCash (Total Fund Balance). */}
      <BSRow label="Retained Earnings" indent value={d.beginningCash || undefined} lw={LW} vw={VW} />
      <BSRow label="Current Year Earnings" indent value={d.netIncome} lw={LW} vw={VW} />
      <BSRow label="Drawings" indent lw={LW} vw={VW} />
      <BSRow label="Total Fund Balance" value={endingCash} bold borderTop borderBottom lw={LW} vw={VW} />

      <BSRow label="TOTAL LIABILITIES &amp; FUND BALANCE" value={endingCash} bold borderTop borderBottom lw={LW} vw={VW} />

      {/* Balance check */}
      <View style={{ flexDirection: "row", marginTop: 2 }}>
        <Text style={{ width: LW }}> </Text>
        <Text style={{ fontSize: 9, textAlign: "right", width: VW }}>-</Text>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 3: Statements of Cash Flows ──────────────────────────────────────────

function CFRow({ label, amount, bold, indent, borderTop, borderBottom, lw, rw }: {
  label: string; amount?: number | null; bold?: boolean; indent?: boolean;
  borderTop?: boolean; borderBottom?: boolean; lw: number; rw: number;
}) {
  const ff = bold ? BOLD : REG;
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
      <Text style={{ fontFamily: ff, fontSize: 9, width: lw, paddingLeft: indent ? 16 : 0 }}>
        {label}
      </Text>
      <Text style={{ fontFamily: ff, fontSize: 9, textAlign: "right", width: rw }}>
        {amount != null && amount !== 0 ? fmtN(amount) : ""}
      </Text>
    </View>
  );
}

function CashFlowsPage({ d }: { d: AnnualPackData }) {
  const LW = 350;
  const RW = 130;

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 9, padding: 50 }}>
      <LeftHeader2
        d={d}
        title="STATEMENTS OF CASH FLOWS"
        period={`December 31, ${d.year}`}
      />

      {/* AMOUNT column header */}
      <View style={{ flexDirection: "row", marginBottom: 8 }}>
        <Text style={{ width: LW }}> </Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "center" }}>AMOUNT</Text>
        </View>
      </View>

      <View style={{ marginBottom: 4 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9 }}>CASH FLOWS FROM OPERATING ACTIVITIES</Text>
        <Text style={{ fontFamily: BOLD, fontSize: 9 }}>Excess of receipts over expenses</Text>
        <Text style={{ fontFamily: REG, fontSize: 9, marginTop: 1 }}>
          Adjustments to reconcile increase in net assets to net cash provided by operating activities:
        </Text>
      </View>

      <View style={{ flexDirection: "row", marginBottom: 2 }}>
        <Text style={{ width: LW }}> </Text>
        <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right", width: RW }}>{fmtN(d.netIncome)}</Text>
      </View>

      <CFRow
        label="Creditable Withholding Tax (BIR 2307)"
        amount={d.totalCwt > 0 ? d.totalCwt : undefined}
        indent
        lw={LW}
        rw={RW}
      />
      <CFRow label="Prepayments" indent lw={LW} rw={RW} />
      <CFRow label="Payables" indent lw={LW} rw={RW} />
      <CFRow label="Payments for property and equipment" indent lw={LW} rw={RW} />

      <View style={{ flexDirection: "row", marginBottom: 8, marginTop: 4 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9, width: LW }}>NET INCREASE (DECREASE) IN CASH</Text>
        <View style={{ width: RW, borderTopWidth: 1, borderBottomWidth: 1, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>{fmtN(d.netIncome)}</Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", marginBottom: 8 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9, width: LW }}>CASH AT BEGINNING OF YEAR</Text>
        <View style={{ width: RW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>
            {d.beginningCash > 0 ? fmtN(d.beginningCash) : ""}
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", marginBottom: 2 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 9, width: LW }}>CASH AT END OF THE PERIOD</Text>
        <View style={{ width: RW, borderTopWidth: 1, borderBottomWidth: 2, borderColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 9, textAlign: "right" }}>
            {fmtN(d.beginningCash + d.netIncome)}
          </Text>
        </View>
      </View>

      {/* Balance check */}
      <View style={{ flexDirection: "row", marginTop: 2 }}>
        <Text style={{ width: LW }}> </Text>
        <Text style={{ fontSize: 9, textAlign: "right", width: RW }}>-</Text>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── PAGE 4: Statements of Changes in Equity ───────────────────────────────────

function CERow({ label, prefix, value, bold, borderBottom, lw, labelW, vw }: {
  label: string; prefix?: string; value?: number; bold?: boolean; borderBottom?: boolean;
  lw: number; labelW: number; vw: number;
}) {
  const ff = bold ? BOLD : REG;
  return (
    <View style={{
      flexDirection: "row",
      borderBottomWidth: borderBottom ? 2 : 0,
      borderBottomColor: BLACK,
      marginBottom: 8,
      paddingBottom: borderBottom ? 2 : 0,
    }}>
      <Text style={{ fontFamily: ff, fontSize: 9.5, width: lw }}>{label}</Text>
      <Text style={{ fontFamily: ff, fontSize: 9.5, width: labelW }}>{prefix ?? ""}</Text>
      <Text style={{ fontFamily: ff, fontSize: 9.5, textAlign: "right", width: vw }}>
        {value != null && value !== 0 ? fmtN(value) : (value === 0 ? "-" : "")}
      </Text>
    </View>
  );
}

function ChangesInEquityPage({ d }: { d: AnnualPackData }) {
  const LW = 280;
  const LBL_W = 60;
  const VW = 120;
  const endingEquity = d.beginningCash + d.netIncome;

  return (
    <Page size="LETTER" style={{ fontFamily: REG, fontSize: 9, padding: 50 }}>
      {/* Header — matches reference: centered name, italic profession, address, TIN */}
      <View style={{ alignItems: "center", borderBottomWidth: 1, borderBottomColor: BLACK, paddingBottom: 6, marginBottom: 0 }}>
        <Text style={{ fontFamily: BOLD, fontSize: 11, textAlign: "center" }}>{d.fullName}</Text>
        <Text style={{ fontFamily: ITALIC, fontSize: 8, textAlign: "center", marginTop: 1 }}>{d.lineOfBusiness}</Text>
        <Text style={{ fontFamily: REG, fontSize: 8, textAlign: "center", marginTop: 1 }}>{d.address}</Text>
        <Text style={{ fontFamily: REG, fontSize: 8, textAlign: "center", marginTop: 1 }}>TIN No.{d.tin}  NON-VAT</Text>
      </View>
      <Text style={{ fontFamily: BOLD, fontSize: 11, textAlign: "center", marginTop: 12 }}>
        STATEMENTS OF CHANGES IN EQUITY
      </Text>
      <Text style={{ fontFamily: REG, fontSize: 9, textAlign: "center", marginTop: 4, marginBottom: 24 }}>
        {`For the Calendar Year Ended December 31, ${d.year}`}
      </Text>

      {/* Year column header */}
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        <Text style={{ width: LW + LBL_W }}> </Text>
        <View style={{ width: VW, borderBottomWidth: 1, borderBottomColor: BLACK }}>
          <Text style={{ fontFamily: BOLD, fontSize: 10, textAlign: "center" }}>{d.year}</Text>
        </View>
      </View>

      <CERow label="Member's Equity, Beginning" prefix="P" value={d.beginningCash > 0 ? d.beginningCash : 0} lw={LW} labelW={LBL_W} vw={VW} />
      <CERow label="Surplus for the Period" value={Math.round(d.netIncome)} lw={LW} labelW={LBL_W} vw={VW} />
      <CERow label="Prior Year's Adjustment" value={0} lw={LW} labelW={LBL_W} vw={VW} />
      <CERow label="Member's Equity, Ending" prefix="P" value={Math.round(endingEquity)} bold borderBottom lw={LW} labelW={LBL_W} vw={VW} />

      {/* Balance check */}
      <View style={{ flexDirection: "row" }}>
        <Text style={{ width: LW + LBL_W }}> </Text>
        <Text style={{ fontSize: 9, textAlign: "right", width: VW }}>-</Text>
      </View>

      <ApprovedBy fullName={d.fullName} />
    </Page>
  );
}

// ─── Combined Document ──────────────────────────────────────────────────────────

export function AnnualPackDocument({ data }: { data: AnnualPackData }) {
  return (
    <Document>
      <AnnualISPage d={data} />
      <AnnualBSPage d={data} />
      <CashFlowsPage d={data} />
      <ChangesInEquityPage d={data} />
    </Document>
  );
}
